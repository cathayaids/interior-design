// AD-038: the AI edit log must not skew the one-week "not understood" numbers.
//   1. a sentence sent back to the rules says which limit did it: the per-minute, per-hour or daily quota, or a busy
//      model service (not just 'busy')
//   2. days are Taiwan's: the AI edit daily quota resets at 00:00 Taiwan time and log files are named by Taiwan date
//   3. 「X 離 Y 近一點／遠一點」 (no centimetres) is a relative placement
// No network, no paid calls.
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import editRoom, { resetRateWindow } from '../../../api/edit-room.js';
import { dailyBucket, redisCall, reserveAiRequest, reserveWithCount, setQuotaBackend } from '../../../server/design-quota.js';
import { buildRecord, classifySentence, fileBackend, purgeOld } from '../../../server/ai-log.js';
import { secondsToTaipeiMidnight, taipeiDate, taipeiDateBefore } from '../../../server/taipei-day.js';
import { summarize } from '../../../scripts/ai-log-report.mjs';
import { buildEditReport } from '../lib/edit-log.js';
import { planEdits } from '../lib/edit-ai.js';
import { emptyRoomState, setCatalog } from '../lib/edit-commands.js';
import { loadCatalog } from './catalog-env.mjs';

const living = () => ({ w: 5, d: 4.2, h: 2.8, space: '客廳', edits: emptyRoomState(), baseStyle: '無印日式' });
const res = () => ({ headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(t) { this.body = t ? JSON.parse(t) : undefined; } });
const ENV = { EDIT_AI_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'sk-or-test', EDIT_AI_LIVE: '1' };
async function withEnv(env, fn) {
  const saved = { ...process.env };
  for (const k of ['EDIT_AI_PROVIDER', 'OPENROUTER_API_KEY', 'EDIT_AI_LIVE', 'EDIT_AI_DAILY_LIMIT', 'EDIT_AI_IP_HOURLY_LIMIT', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) delete process.env[k];
  Object.assign(process.env, env);
  try { return await fn(); } finally { process.env = saved; }
}
const quiet = async (fn) => { const l = console.log, e = console.error; console.log = () => {}; console.error = () => {}; try { return await fn(); } finally { console.log = l; console.error = e; } };
const ask = (headers = {}) => quiet(async () => { const r = res(); await editRoom({ method: 'POST', headers: { host: 'x', origin: 'http://x', ...headers }, body: { text: '沙發往左移 50 公分', room: { space: '客廳' } } }, r); return r; });

before(() => { const { cat } = loadCatalog(); setCatalog(cat); });
beforeEach(() => resetRateWindow());
after(() => setQuotaBackend(null));

test('1. a 429 names the limit that refused it, and the page and the log keep it', async () => {
  // the counter that answers 'limited' decides the limit; the rest allow
  const refuse = (which) => setQuotaBackend((key, limit, windowSeconds) => ((which === 'hour' && windowSeconds === 3600) || (which === 'day' && key === 'interior-design:ai-edit:v1') ? 'limited' : 'allowed'));
  for (const which of ['hour', 'day']) {
    refuse(which);
    const r = await withEnv(ENV, ask);
    assert.deepEqual([r.statusCode, r.body], [429, { error: 'busy', limit: which }], which);
  }
  // 12 a minute per instance
  setQuotaBackend(() => 'allowed');
  const saved = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: '{"commands":[],"explanation":"","unknown":[]}' } }], usage: {} }), { status: 200 });
  try {
    const codes = [];
    for (let i = 0; i < 13; i++) codes.push(await withEnv(ENV, ask));
    assert.deepEqual([codes[11].statusCode, codes[12].statusCode, codes[12].body], [200, 429, { error: 'busy', limit: 'minute' }]);
    resetRateWindow();
    // the model service itself is busy
    globalThis.fetch = async () => new Response(JSON.stringify({ error: { code: 429, message: 'Rate limited' } }), { status: 429 });
    const provider = await withEnv(ENV, ask);
    assert.deepEqual([provider.statusCode, provider.body.error, provider.body.limit], [429, 'busy', 'provider']);
  } finally { globalThis.fetch = saved; }
  // the page: the plan, the report and the record keep the limit
  const busy = (limit) => async () => ({ ok: false, status: 429, json: async () => ({ error: 'busy', limit }) });
  for (const limit of ['minute', 'hour', 'day', 'provider']) {
    const plan = await planEdits('沙發面向窗戶', living(), { provider: 'hybrid', fetchImpl: busy(limit) });
    assert.deepEqual([plan.fallback, plan.fallbackLimit], ['busy', limit]);
    const report = buildEditReport({ text: '沙發面向窗戶', plan, mode: 'hybrid' });
    assert.equal(report.limit, limit);
    assert.equal(buildRecord(report).limit, limit);
  }
  const unnamed = await planEdits('沙發面向窗戶', living(), { provider: 'hybrid', fetchImpl: busy('weird') });
  assert.equal(unnamed.fallbackLimit, undefined, 'only the four known limits');
  assert.equal(buildRecord({ text: 'x', outcome: 'unknown', limit: 'weird' }).limit, null, 'the server checks the value');
  // the report counts each limit on its own
  const records = ['day', 'day', 'minute', 'provider'].map((limit) => ({ outcome: 'unknown', reasons: [], kinds: ['move'], fallback: 'busy', limit }));
  assert.deepEqual(summarize([...records, { outcome: 'ok', reasons: [], kinds: ['move'], fallback: null }]).fallbacks, { 'busy:day': 2, 'busy:minute': 1, 'busy:provider': 1 });
});

test('2. Taiwan days: the AI edit daily quota resets at 00:00 Taiwan time; log files are named by Taiwan date', async (t) => {
  assert.equal(taipeiDate('2026-11-26T15:59:59Z'), '2026-11-26');
  assert.equal(taipeiDate('2026-11-26T16:00:00Z'), '2026-11-27', '00:00 in Taiwan is 16:00 UTC');
  assert.equal(secondsToTaipeiMidnight(Date.parse('2026-11-26T15:59:00Z')), 60);
  assert.equal(secondsToTaipeiMidnight(Date.parse('2026-11-26T16:00:00Z')), 86400);
  assert.equal(taipeiDateBefore(30, '2026-11-26T17:00:00Z'), '2026-10-28');
  // Redis: the edit counter's key carries the Taiwan date and lives an hour past that day; other counters are unchanged
  const before = redisCall('interior-design:ai-edit:v1', 200, 86400, { calendarDay: true }, Date.parse('2026-11-26T15:59:00Z'));
  const afterMidnight = redisCall('interior-design:ai-edit:v1', 200, 86400, { calendarDay: true }, Date.parse('2026-11-26T16:00:01Z'));
  assert.deepEqual(before.slice(2), [1, 'interior-design:ai-edit:v1:2026-11-26', 200, 60 + 3600]);
  assert.equal(afterMidnight[3], 'interior-design:ai-edit:v1:2026-11-27', 'a new counter after 00:00 Taiwan');
  assert.deepEqual(redisCall('interior-design:ai-proposal:v1', 200, 86400).slice(2), [1, 'interior-design:ai-proposal:v1', 200, 86400], 'the AI proposal counter is unchanged');
  assert.deepEqual(redisCall('interior-design:ai-edit:ip:abc', 20, 3600, {}).slice(2), [1, 'interior-design:ai-edit:ip:abc', 20, 3600]);
  assert.equal(dailyBucket({ calendarDay: true }, Date.parse('2026-11-26T16:30:00Z')), '2026-11-27');
  assert.equal(dailyBucket({}), null);
  // end to end through a fake Redis: the counter that was full before midnight is empty after it
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-26T15:58:00Z') });
  setQuotaBackend(null);
  const counts = new Map(), saved = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    const [, , , key, limit] = JSON.parse(init.body);
    const n = counts.get(key) ?? 0;
    if (n >= limit) return new Response('{"result":0}');
    counts.set(key, n + 1);
    return new Response(JSON.stringify({ result: n + 1 }));
  };
  try {
    await withEnv({ UPSTASH_REDIS_REST_URL: 'https://redis.example/', UPSTASH_REDIS_REST_TOKEN: 't' }, async () => {
      const take = () => reserveWithCount('interior-design:ai-edit:v1', 2, 86400, { calendarDay: true });
      assert.deepEqual([(await take()).state, (await take()).state, (await take()).state], ['allowed', 'allowed', 'limited'], 'full at 23:58 Taiwan');
      t.mock.timers.setTime(Date.parse('2026-11-26T16:00:30Z'));
      assert.deepEqual(await take(), { state: 'allowed', used: 1 }, 'back to zero at 00:00:30 Taiwan');
      assert.equal(await reserveAiRequest('interior-design:ai-proposal:v1', 200), 'allowed');
      assert.ok(counts.has('interior-design:ai-proposal:v1'), 'the proposal counter keeps its key');
    });
  } finally { globalThis.fetch = saved; t.mock.timers.reset(); }
  // log files: named by Taiwan date, purged by Taiwan date
  const dir = await mkdtemp(join(tmpdir(), 'ai-log-tw-'));
  try {
    const write = fileBackend(dir);
    await write({ at: '2026-11-26T15:30:00.000Z', sentence: 'a' });   // 23:30 Taiwan, 26th
    await write({ at: '2026-11-26T16:30:00.000Z', sentence: 'b' });   // 00:30 Taiwan, 27th
    const names = (await readdir(dir)).filter((n) => n.startsWith('ai-2026-11-2')).sort();
    assert.deepEqual(names, ['ai-2026-11-26.jsonl', 'ai-2026-11-27.jsonl']);
    await writeFile(join(dir, 'ai-2026-10-27.jsonl'), '');
    await writeFile(join(dir, 'ai-2026-10-28.jsonl'), '');
    assert.deepEqual(await purgeOld(dir, { days: 30, now: new Date('2026-11-26T17:00:00Z') }), ['ai-2026-10-27.jsonl'], 'cut-off is 30 days before the Taiwan date (27 Nov)');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('3. 「X 離 Y 近一點／遠一點」 without centimetres is a relative placement', () => {
  for (const text of ['書桌離窗戶近一點', '沙發離牆遠一點', '床離門口遠一些', '單椅離沙發近點']) assert.ok(classifySentence(text).includes('relative'), text);
  assert.ok(classifySentence('書桌離窗戶 30 公分').includes('relative'), 'with centimetres, as before');
  assert.deepEqual(classifySentence('距離感好一點'), ['other'], 'no reference piece, not a placement');
});
