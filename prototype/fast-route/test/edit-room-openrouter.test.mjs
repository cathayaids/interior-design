// OpenRouter provider (api/edit-room.js) with a fake fetch: request format, structured-output parsing, error mapping,
// the quota and rate limits that must pass before any paid call, and the page falling back to the rules. No network.
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import handler, { EDIT_SCHEMA, EDIT_SCHEMA_STRICT, OPENROUTER_URL, ROOM_MAX_BYTES, clientKey, resetRateWindow } from '../../../api/edit-room.js';
import { setQuotaBackend } from '../../../server/design-quota.js';
import { loadCatalog } from './catalog-env.mjs';
import { emptyRoomState, setCatalog } from '../lib/edit-commands.js';
import { planEdits } from '../lib/edit-ai.js';

const KEY = 'fake-openrouter-key-for-tests';
const ENV = { EDIT_AI_LIVE: '1', OPENROUTER_API_KEY: KEY };
const answer = { commands: [{ op: 'remove', target: 'rug', said: null }], explanation: '拿掉地毯', unknown: [] };
const completion = (content, extra = {}) => ({ id: 'gen-1', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content } }],
  usage: { prompt_tokens: 1200, completion_tokens: 80, completion_tokens_details: { reasoning_tokens: 30 }, prompt_tokens_details: { cached_tokens: 1000 }, cost: 0.0016 }, ...extra });
const reply = (status, body) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => body });

let quota = [];
before(() => { const { cat } = loadCatalog(); setCatalog(cat); });
beforeEach(() => { quota = []; resetRateWindow(); setQuotaBackend((key, limit, windowSeconds) => { quota.push([key, limit, windowSeconds]); return 'allowed'; }); });
const IP_KEY = `interior-design:ai-edit:ip:${clientKey({ headers: {} })}`;
after(() => setQuotaBackend(null));

/** Call the handler with env and a fake fetch; restores both. */
async function call(env, fake, body = { text: '拿掉地毯', room: { space: '客廳' } }, headers = {}) {
  const saved = { ...process.env }, savedFetch = globalThis.fetch;
  for (const k of ['EDIT_AI_PROVIDER', 'EDIT_AI_MODEL', 'EDIT_AI_MAX_TOKENS', 'EDIT_AI_TIMEOUT_MS', 'EDIT_AI_DAILY_LIMIT', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'OPENROUTER_API_KEY', 'EDIT_AI_LIVE']) delete process.env[k];
  Object.assign(process.env, env);
  const seen = [];
  globalThis.fetch = async (url, init) => { seen.push({ url, init, body: JSON.parse(init.body) }); return fake(); };
  const logged = [], lines = [], savedError = console.error, savedLog = console.log;
  console.error = (...a) => logged.push(a.join(' '));
  console.log = (...a) => lines.push(a.join(' '));
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(t) { this.raw = t; this.body = JSON.parse(t); } };
  try { await handler({ method: 'POST', headers: { host: 'x', origin: 'http://x', ...headers }, body }, res); }
  finally { process.env = saved; globalThis.fetch = savedFetch; console.error = savedError; console.log = savedLog; }
  return { res, seen, logged, lines };
}

test('request: chat completions URL, bearer key, strict JSON schema, output cap, low reasoning, no attribution headers', async () => {
  const { res, seen } = await call(ENV, reply(200, completion(JSON.stringify(answer))));
  assert.equal(seen.length, 1);
  const [{ url, init, body }] = seen;
  assert.equal(url, OPENROUTER_URL);
  assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(init.method, 'POST');
  assert.equal(init.headers.authorization, `Bearer ${KEY}`);
  assert.equal(init.headers['content-type'], 'application/json');
  assert.deepEqual(Object.keys(init.headers).sort(), ['authorization', 'content-type'], 'no HTTP-Referer / X-OpenRouter-Title');
  assert.ok(init.signal, 'a timeout signal');
  assert.equal(body.model, 'openai/gpt-6.1-terra');
  assert.deepEqual(body.response_format, { type: 'json_schema', json_schema: { name: 'room_edits', strict: true, schema: EDIT_SCHEMA_STRICT } });
  assert.equal(body.max_completion_tokens, 1000);
  assert.deepEqual(body.reasoning, { effort: 'low', exclude: true });
  assert.deepEqual(body.provider, { require_parameters: true });
  assert.deepEqual(body.messages.map((m) => m.role), ['system', 'user']);
  assert.equal(body.messages[1].content, '屋主說：拿掉地毯');
  // parsed, nulls dropped, token counts passed on; the cost stays on the server (AD-006)
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.commands, [{ op: 'remove', target: 'rug' }]);
  assert.equal(res.body.provider, 'openrouter:openai/gpt-6.1-terra');
  assert.deepEqual(res.body.usage, { promptTokens: 1200, completionTokens: 80, reasoningTokens: 30, cachedTokens: 1000 });
  assert.ok(!('cost' in res.body.usage) && !res.raw.includes('0.0016'), 'the browser never receives usage.cost');
  assert.ok(!res.raw.includes(KEY), 'the key never appears in the response');
  assert.deepEqual(quota, [[IP_KEY, 20, 3600], ['interior-design:ai-edit:v1', 200, 86400]], 'the client IP an hour, then the shared daily edit counter');
});

test('EDIT_AI_MODEL, EDIT_AI_MAX_TOKENS and EDIT_AI_DAILY_LIMIT are read', async () => {
  const { seen } = await call({ ...ENV, EDIT_AI_MODEL: '~openai/gpt-terra-latest', EDIT_AI_MAX_TOKENS: '600', EDIT_AI_DAILY_LIMIT: '50' }, reply(200, completion(JSON.stringify(answer))));
  assert.equal(seen[0].body.model, '~openai/gpt-terra-latest');
  assert.equal(seen[0].body.max_completion_tokens, 600);
  assert.deepEqual(quota.map(([k, l]) => [k, l]), [[IP_KEY, 20], ['interior-design:ai-edit:v1', 50]]);
});

test('the strict schema keeps the shape: every property required, optional ones nullable', () => {
  const move = EDIT_SCHEMA_STRICT.properties.commands.items.anyOf.find((o) => o.properties.op.enum[0] === 'move');
  assert.deepEqual(move.required.sort(), ['dx', 'dz', 'op', 'place', 'target']);
  assert.deepEqual(move.properties.dx.type, ['number', 'null']);
  assert.ok(move.properties.place.enum.includes(null));
  assert.deepEqual(move.properties.target, { type: 'string' });
  assert.equal(EDIT_SCHEMA.properties.commands.items.anyOf[0].required.length, 2, 'the Ollama schema is unchanged');
});

test('errors: an error body (even with 200), a cut-off answer, bad JSON, 401/402/403/408/429, a timeout', async () => {
  const cases = [
    [reply(200, { error: { code: 502, message: 'Provider returned error' } }), 502, 'failed'],
    [reply(200, completion('{"commands":[{"op":"remo', { choices: [{ finish_reason: 'length', message: { content: '{"commands":[{"op":"remo' } }] })), 502, 'badformat'],
    [reply(200, completion('not json')), 502, 'badformat'],
    [reply(401, { error: { code: 401, message: 'No auth credentials found' } }), 503, 'nokey'],
    [reply(402, { error: { code: 402, message: 'Insufficient credits. Add more using https://openrouter.ai/credits' } }), 503, 'credits'],
    [reply(403, { error: { code: 403, message: 'Key limit exceeded', metadata: { limit_source: 'openrouter_key_limit' } } }), 503, 'credits'],
    [reply(403, { error: { code: 403, message: 'Flagged by moderation' } }), 503, 'nokey'],
    [reply(408, { error: { code: 408, message: 'Timeout' } }), 504, 'timeout'],
    [reply(429, { error: { code: 429, message: 'Rate limited' } }), 429, 'busy'],
    [async () => { throw Object.assign(new Error('t'), { name: 'TimeoutError' }); }, 504, 'timeout'],
  ];
  for (const [fake, status, error] of cases) {
    const { res, logged } = await call(ENV, fake);
    assert.deepEqual([res.statusCode, res.body.error], [status, error], `${status} ${error}`);
    assert.ok(!res.raw.includes(KEY) && !logged.join(' ').includes(KEY), 'the key is never sent back or logged');
  }
});

test('no paid call without the quota: limited → 429, unavailable → 503; 12 a minute per instance; off and no key call nothing', async () => {
  setQuotaBackend(() => 'limited');
  const limited = await call(ENV, reply(200, completion(JSON.stringify(answer))));
  assert.deepEqual([limited.res.statusCode, limited.res.body.error, limited.seen.length], [429, 'busy', 0]);
  setQuotaBackend(() => 'unavailable');
  const closed = await call(ENV, reply(200, completion(JSON.stringify(answer))));
  assert.deepEqual([closed.res.statusCode, closed.res.body.error, closed.seen.length], [503, 'unavailable', 0]);
  setQuotaBackend(null);   // the real Redis path without UPSTASH_* is 'unavailable' (fail closed)
  const noRedis = await call(ENV, reply(200, completion(JSON.stringify(answer))));
  assert.deepEqual([noRedis.res.statusCode, noRedis.res.body.error, noRedis.seen.length], [503, 'unavailable', 0]);
  setQuotaBackend(() => 'allowed');
  resetRateWindow();
  const codes = [];
  for (let i = 0; i < 13; i++) codes.push((await call(ENV, reply(200, completion(JSON.stringify(answer))))).res.statusCode);
  assert.deepEqual([codes.filter((c) => c === 200).length, codes.at(-1)], [12, 429]);
  resetRateWindow();
  const off = await call({ OPENROUTER_API_KEY: KEY }, reply(200, completion(JSON.stringify(answer))));
  assert.deepEqual([off.res.statusCode, off.res.body.error, off.seen.length], [503, 'off', 0]);
  const nokey = await call({ EDIT_AI_LIVE: '1' }, reply(200, completion(JSON.stringify(answer))));
  assert.deepEqual([nokey.res.statusCode, nokey.res.body.error, nokey.seen.length], [503, 'nokey', 0]);
});

test('the page: a failed OpenRouter call falls back to the rules and says why; token usage reaches the plan, the cost does not', async () => {
  const living = { w: 5, d: 4.2, h: 2.8, space: '客廳', edits: emptyRoomState(), baseStyle: '無印日式' };
  const viaHandler = (fake, env = ENV) => async (_url, init) => {
    const { res } = await call(env, fake, JSON.parse(init.body));
    return { ok: res.statusCode === 200, status: res.statusCode, json: async () => res.body };
  };
  const credits = await planEdits('拿掉地毯，左邊的牆換灰綠', living, { provider: 'hybrid', fetchImpl: viaHandler(reply(402, { error: { code: 402, message: 'Insufficient credits' } })) });
  assert.equal(credits.fallback, 'credits');
  assert.ok(credits.commands.length > 0 && credits.commands.every((c) => c.via === 'rule'), 'the rules answer');
  const good = await planEdits('左邊的牆換成灰綠色', living, { provider: 'live', fetchImpl: viaHandler(reply(200, completion(JSON.stringify({ commands: [{ op: 'material', target: 'wall:west', material: '灰綠' }], explanation: '左牆換灰綠', unknown: [] })))) });
  assert.deepEqual(good.commands.map((c) => [c.target, c.material]), [['wall:west', 'wall/灰綠']]);
  assert.equal(good.usage.promptTokens, 1200);
  assert.equal(good.usage.cost, undefined, 'no usage.cost in the browser (AD-006)');
  const bad = await call(ENV, reply(200, completion('not json')));
  assert.deepEqual([bad.res.statusCode, 'cost' in (bad.res.body.usage ?? {})], [502, false], 'a bad answer does not send the cost either');
  assert.equal(good.model, 'openrouter:openai/gpt-6.1-terra');
});

test('hardening: Origin required, cross-site refused, oversized room and long hints refused before any paid call', async () => {
  const ok = reply(200, completion(JSON.stringify(answer)));
  const noOrigin = await call(ENV, ok, undefined, { origin: undefined });
  assert.deepEqual([noOrigin.res.statusCode, noOrigin.seen.length, quota.length], [403, 0, 0], 'no Origin (a script) is refused');
  const other = await call(ENV, ok, undefined, { origin: 'https://evil.example' });
  assert.deepEqual([other.res.statusCode, other.seen.length], [403, 0]);
  const crossSite = await call(ENV, ok, undefined, { 'sec-fetch-site': 'cross-site' });
  assert.deepEqual([crossSite.res.statusCode, crossSite.seen.length], [403, 0]);
  const big = await call(ENV, ok, { text: '拿掉地毯', room: { space: '客廳', pad: 'x'.repeat(ROOM_MAX_BYTES) } });
  assert.deepEqual([big.res.statusCode, big.seen.length, quota.length], [413, 0, 0], 'an oversized room costs nothing and uses no quota');
  const notObject = await call(ENV, ok, { text: '拿掉地毯', room: [] });
  assert.equal(notObject.res.statusCode, 400);
  const hints = await call(ENV, ok, { text: '拿掉地毯', room: { space: '客廳' }, handled: ['拿掉地毯', 'y'.repeat(500)] });
  assert.equal(hints.res.statusCode, 200);
  assert.ok(!hints.seen[0].body.messages[1].content.includes('yyyy'), 'an overlong hint is dropped');
});

test('per-IP hourly limit runs before the shared daily counter; the IP is stored hashed', async () => {
  setQuotaBackend((key, limit, windowSeconds) => { quota.push([key, limit, windowSeconds]); return key.includes(':ip:') ? 'limited' : 'allowed'; });
  const { res, seen } = await call({ ...ENV, EDIT_AI_IP_HOURLY_LIMIT: '5' }, reply(200, completion(JSON.stringify(answer))), undefined, { 'x-forwarded-for': '203.0.113.7' });
  assert.deepEqual([res.statusCode, res.body.error, seen.length], [429, 'busy', 0]);
  assert.equal(quota.length, 1, 'the daily counter is not touched when the client is over its limit');
  const [key, limit, windowSeconds] = quota[0];
  assert.deepEqual([limit, windowSeconds], [5, 3600]);
  assert.ok(!key.includes('203.0.113.7') && /^interior-design:ai-edit:ip:[0-9a-f]{16}$/.test(key));
  assert.notEqual(clientKey({ headers: { 'x-forwarded-for': '203.0.113.7' } }), clientKey({ headers: { 'x-forwarded-for': '203.0.113.8' } }));
  assert.equal(clientKey({ headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' } }), clientKey({ headers: { 'x-forwarded-for': '203.0.113.7' } }));
});

test('one JSON log line per model call: provider, outcome, latency, tokens, cost; never the sentence or the key', async () => {
  const done = await call(ENV, reply(200, completion(JSON.stringify(answer))));
  assert.equal(done.lines.length, 1);
  const line = JSON.parse(done.lines[0]);
  assert.deepEqual([line.event, line.provider, line.status, line.outcome, line.promptTokens, line.completionTokens, line.cost],
    ['edit-room', 'openrouter:openai/gpt-6.1-terra', 200, 'ok', 1200, 80, 0.0016]);
  assert.equal(typeof line.ms, 'number');
  assert.ok(!done.lines[0].includes('地毯') && !done.lines[0].includes(KEY));
  const failed = await call(ENV, reply(402, { error: { code: 402, message: 'Insufficient credits' } }));
  assert.equal(JSON.parse(failed.lines[0]).outcome, 'credits');
  const refused = await call(ENV, reply(200, completion(JSON.stringify(answer))), undefined, { origin: undefined });
  assert.equal(refused.lines.length, 0, 'no model call, no line');
});

test('refused calls do not take per-minute slots: one client over its IP limit cannot lock out others', async () => {
  const blocked = clientKey({ headers: { 'x-forwarded-for': '203.0.113.7' } });
  setQuotaBackend((key) => (key.endsWith(blocked) ? 'limited' : 'allowed'));
  for (let i = 0; i < 15; i++) {
    const { res } = await call(ENV, reply(200, completion(JSON.stringify(answer))), undefined, { 'x-forwarded-for': '203.0.113.7' });
    assert.equal(res.statusCode, 429);
  }
  const other = await call(ENV, reply(200, completion(JSON.stringify(answer))), undefined, { 'x-forwarded-for': '198.51.100.9' });
  assert.equal(other.res.statusCode, 200, 'another client on the same instance still gets through');
  setQuotaBackend(() => 'unavailable');
  for (let i = 0; i < 15; i++) await call(ENV, reply(200, completion(JSON.stringify(answer))));
  setQuotaBackend(() => 'allowed');
  assert.equal((await call(ENV, reply(200, completion(JSON.stringify(answer))))).res.statusCode, 200, 'a Redis outage does not fill the window either');
});

test('a timeout while reading the body stays a timeout (504), only a non-JSON body is badformat', async () => {
  const slowBody = async () => ({ ok: true, status: 200, json: async () => { throw Object.assign(new Error('t'), { name: 'TimeoutError' }); } });
  const slow = await call(ENV, slowBody);
  assert.deepEqual([slow.res.statusCode, slow.res.body.error], [504, 'timeout']);
  const notJson = async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token'); } });
  const bad = await call(ENV, notJson);
  assert.equal(bad.res.statusCode, 502);
});

test('the direct OpenAI path sends the strict schema (every property required)', async () => {
  const { res, seen } = await call({ EDIT_AI_LIVE: '1', EDIT_AI_PROVIDER: 'openai', OPENAI_API_KEY: 'fake-openai-key-for-tests' },
    async () => new Response(JSON.stringify({ id: 'r1', object: 'response', status: 'completed', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: JSON.stringify(answer) }] }] }), { status: 200, headers: { 'content-type': 'application/json' } }));
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0].body.text.format.schema, EDIT_SCHEMA_STRICT);
  assert.equal(res.statusCode, 200);
});
