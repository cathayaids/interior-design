// AD-007 alerts (server/ai-alerts.js) through api/edit-room.js with a fake fetch: the daily quota at 80 % and 100 %,
// provider credit errors, the throttle, the webhook body, and the Redis count the quota script answers. No network.
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import handler, { resetRateWindow } from '../../../api/edit-room.js';
import { setQuotaBackend, reserveWithCount, reserveAiRequest } from '../../../server/design-quota.js';
import { aiAlert, quotaAlert, resetAlerts, THROTTLE_MS } from '../../../server/ai-alerts.js';

const KEY = 'fake-openrouter-key-for-tests';
const SENTENCE = '拿掉地毯';
const ENV = { EDIT_AI_LIVE: '1', OPENROUTER_API_KEY: KEY, EDIT_AI_DAILY_LIMIT: '10' };
const ok = { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ commands: [{ op: 'remove', target: 'rug', said: null }], explanation: 'x', unknown: [] }) } }], usage: {} };
const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const HOOK = 'https://hooks.example.test/alert/secret-path';

beforeEach(() => { resetRateWindow(); resetAlerts(); });
after(() => setQuotaBackend(null));

/** Run fn with env, a fake fetch (model calls answer `model`, webhook calls are recorded) and captured stderr. */
async function capture(env, model, fn) {
  const saved = { ...process.env }, savedFetch = globalThis.fetch, savedError = console.error, savedLog = console.log;
  for (const k of ['ALERT_WEBHOOK_URL', 'EDIT_AI_PROVIDER', 'EDIT_AI_DAILY_LIMIT', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) delete process.env[k];
  Object.assign(process.env, env);
  const hooks = [], errors = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('https://openrouter.ai/')) return model();
    hooks.push({ url: String(url), init, body: JSON.parse(init.body) });
    return reply(200, {});
  };
  console.error = (...a) => errors.push(a.join(' '));
  console.log = () => {};
  try { return { result: await fn(), hooks, errors, alerts: () => errors.map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((r) => r?.event === 'ai-alert') }; }
  finally { process.env = saved; globalThis.fetch = savedFetch; console.error = savedError; console.log = savedLog; }
}

async function edit() {
  const res = { setHeader() {}, end(t) { this.body = JSON.parse(t); } };
  await handler({ method: 'POST', headers: { host: 'x', origin: 'http://x' }, body: { text: SENTENCE, room: { space: '客廳' } } }, res);
  return res;
}

test('daily quota: one alert when the counter reaches 80 % and one at 100 %, none for other counts', async () => {
  let n = 0;
  setQuotaBackend((key, limit) => {
    if (key.includes(':ip:')) return 'allowed';
    if (n >= limit) return 'limited';
    return { state: 'allowed', used: ++n };
  });
  const run = await capture(ENV, () => reply(200, ok), async () => {
    const codes = [];
    for (let i = 0; i < 11; i++) { resetRateWindow(); codes.push((await edit()).statusCode); }
    return codes;
  });
  assert.deepEqual(run.result, [...Array(10).fill(200), 429], 'the 11th request is refused by the counter');
  assert.deepEqual(run.alerts().map((a) => [a.kind, a.used, a.limit, a.feature]), [['daily-80', 8, 10, 'edit-room'], ['daily-100', 10, 10, 'edit-room']]);
  assert.equal(run.hooks.length, 0, 'no webhook without ALERT_WEBHOOK_URL');
});

test('quotaAlert: thresholds by ratio, unknown counts raise nothing', async () => {
  const run = await capture({}, () => reply(200, ok), async () => [
    await quotaAlert('f', 159, 200), await quotaAlert('f', 160, 200), await quotaAlert('f', 161, 200),
    await quotaAlert('f', 200, 200), await quotaAlert('f', undefined, 200), await quotaAlert('f', 1, 1),
  ]);
  assert.deepEqual(run.result, [false, true, false, true, false, true]);
  assert.deepEqual(run.alerts().map((a) => a.kind), ['daily-80', 'daily-100', 'daily-100'], 'a limit of 1 raises only the 100 % alert');
});

test('credit errors (402, key limit) raise an alert, throttled per instance; other errors raise none', async () => {
  setQuotaBackend(() => 'allowed');
  const credits = () => reply(402, { error: { code: 402, message: 'Insufficient credits' } });
  const run = await capture(ENV, credits, async () => [(await edit()).body.error, (await edit()).body.error]);
  assert.deepEqual(run.result, ['credits', 'credits'], 'the page still gets its normal answer');
  const alerts = run.alerts();
  assert.equal(alerts.length, 1, 'the second credit error inside THROTTLE_MS is not alerted again');
  assert.deepEqual([alerts[0].kind, alerts[0].feature, alerts[0].status], ['credits', 'edit-room', 402]);
  assert.match(alerts[0].provider, /^openrouter:/);

  resetAlerts();
  const keyLimit = await capture(ENV, () => reply(403, { error: { code: 403, message: 'Key limit exceeded', metadata: { limit_source: 'openrouter_key_limit' } } }), edit);
  assert.deepEqual(keyLimit.alerts().map((a) => [a.kind, a.status]), [['credits', 403]]);

  resetAlerts();
  const other = await capture(ENV, () => reply(429, { error: { code: 429, message: 'Rate limited' } }), edit);
  assert.equal(other.alerts().length, 0);
});

test('throttle window: a credit alert is raised again after THROTTLE_MS', async () => {
  const realNow = Date.now;
  let now = 1_000_000;
  Date.now = () => now;
  try {
    const run = await capture({}, () => reply(200, ok), async () => {
      const first = await aiAlert('credits', { feature: 'edit-room' });
      now += THROTTLE_MS - 1;
      const inside = await aiAlert('credits', { feature: 'edit-room' });
      const otherFeature = await aiAlert('credits', { feature: 'design-proposal' });
      now += 1;
      const after = await aiAlert('credits', { feature: 'edit-room' });
      return [first, inside, otherFeature, after];
    });
    assert.deepEqual(run.result, [true, false, true, true]);
  } finally { Date.now = realNow; }
});

test('webhook: https only (http just for localhost); body has text/content and the fields, never the key, sentence or URL', async () => {
  setQuotaBackend(() => 'allowed');
  const run = await capture({ ...ENV, ALERT_WEBHOOK_URL: HOOK }, () => reply(402, { error: { code: 402, message: 'Insufficient credits' } }), edit);
  assert.equal(run.hooks.length, 1);
  const [{ url, init, body }] = run.hooks;
  assert.equal(url, HOOK);
  assert.equal(init.method, 'POST');
  assert.equal(init.redirect, 'error');
  assert.ok(init.signal, 'a timeout signal');
  assert.equal(body.kind, 'credits');
  assert.equal(body.text, body.content);
  assert.match(body.text, /credits/);
  const everything = JSON.stringify(body) + run.errors.join('\n');
  for (const secret of [KEY, SENTENCE, 'secret-path']) assert.ok(!everything.includes(secret), `no ${secret} in the alert or the logs`);

  const refused = await capture({ ALERT_WEBHOOK_URL: 'http://hooks.example.test/x' }, () => reply(200, ok), () => aiAlert('daily-80', { feature: 'f', used: 8, limit: 10 }));
  assert.equal(refused.hooks.length, 0, 'plain http to another host is not sent');
  assert.equal(refused.alerts().length, 1, 'the log line is still written');
  const local = await capture({ ALERT_WEBHOOK_URL: 'http://127.0.0.1:9/hook' }, () => reply(200, ok), () => aiAlert('daily-80', { feature: 'f', used: 8, limit: 10 }));
  assert.equal(local.hooks.length, 1, 'http to 127.0.0.1 is allowed for local tests');
});

test('webhook failures are logged without the URL and do not change the answer', async () => {
  setQuotaBackend(() => 'allowed');
  const saved = { ...process.env }, savedFetch = globalThis.fetch, savedError = console.error, savedLog = console.log;
  const errors = [];
  Object.assign(process.env, ENV, { ALERT_WEBHOOK_URL: HOOK });
  globalThis.fetch = async (url) => {
    if (String(url).startsWith('https://openrouter.ai/')) return reply(402, { error: { code: 402, message: 'Insufficient credits' } });
    throw Object.assign(new Error('boom'), { name: 'TimeoutError' });
  };
  console.error = (...a) => errors.push(a.join(' '));
  console.log = () => {};
  let res;
  try { res = await edit(); } finally { process.env = saved; globalThis.fetch = savedFetch; console.error = savedError; console.log = savedLog; }
  assert.equal(res.body.error, 'credits');
  const delivery = errors.map((l) => JSON.parse(l)).find((r) => r.event === 'ai-alert-delivery');
  assert.deepEqual([delivery.ok, delivery.error], [false, 'TimeoutError']);
  assert.ok(!errors.join('\n').includes('secret-path'));
});

test('Redis path: the quota script answers the new count; 0 is limited; anything else fails closed', async () => {
  setQuotaBackend(null);
  const redis = (result) => capture({ UPSTASH_REDIS_REST_URL: 'https://redis.example.test', UPSTASH_REDIS_REST_TOKEN: 't' }, () => reply(200, ok), async () => {
    globalThis.fetch = async (_url, init) => { redis.sent = JSON.parse(init.body); return reply(200, { result }); };
    return [await reserveWithCount('k', 200), await reserveAiRequest('k', 200)];
  });
  assert.deepEqual((await redis(160)).result, [{ state: 'allowed', used: 160 }, 'allowed']);
  assert.match(redis.sent[1], /return now/, 'the script returns the count');
  assert.deepEqual((await redis(1)).result, [{ state: 'allowed', used: 1 }, 'allowed']);
  assert.deepEqual((await redis(0)).result, [{ state: 'limited' }, 'limited']);
  assert.deepEqual((await redis('x')).result, [{ state: 'unavailable' }, 'unavailable']);
  assert.deepEqual((await redis(null)).result, [{ state: 'unavailable' }, 'unavailable']);
});
