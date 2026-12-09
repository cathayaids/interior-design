// AD-031: the default mode (rules first, the model when the server has one), the outcome report for each sentence, and
// the log it lands in (sentence kind, reasons, latency, cost; files deleted after 30 days). No network, no paid calls.
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import editRoom, { resetRateWindow } from '../../../api/edit-room.js';
import aiStatus from '../../../api/ai-status.js';
import editLog, { resetLogWindow } from '../../../api/edit-log.js';
import { setQuotaBackend } from '../../../server/design-quota.js';
import { buildRecord, classifySentence, consoleBackend, fileBackend, purgeOld, rememberCall, setAiLogBackend, takeCall } from '../../../server/ai-log.js';
import { summarize } from '../../../scripts/ai-log-report.mjs';
import { buildEditReport, chooseProvider, providerFromParam, sendEditReport } from '../lib/edit-log.js';
import { planEdits } from '../lib/edit-ai.js';
import { emptyRoomState, setCatalog } from '../lib/edit-commands.js';
import { loadCatalog } from './catalog-env.mjs';

// a real room (size and space), not just its edit state: moves need positions to move from
const living = () => ({ w: 5, d: 4.2, h: 2.8, space: '客廳', edits: emptyRoomState(), baseStyle: '無印日式' });
const res = () => ({ headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(t) { this.raw = t; this.body = t ? JSON.parse(t) : undefined; } });
const ENV_KEYS = ['DATABASE_URL', 'PROJECT_STORAGE_ENABLED', 'EDIT_AI_PROVIDER', 'OPENROUTER_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'EDIT_AI_LIVE', 'EDIT_AI_DAILY_LIMIT'];
async function withEnv(env, fn) {
  const saved = { ...process.env };
  for (const k of ENV_KEYS) delete process.env[k];
  Object.assign(process.env, env);
  try { return await fn(); } finally { process.env = saved; }
}
const quiet = async (fn) => { const l = console.log; console.log = () => {}; try { return await fn(); } finally { console.log = l; } };

let records = [];
before(() => { const { cat } = loadCatalog(); setCatalog(cat); });
beforeEach(() => { records = []; setAiLogBackend((r) => { records.push(r); }); resetLogWindow(); resetRateWindow(); setQuotaBackend(() => 'allowed'); });
after(() => { setAiLogBackend(null); setQuotaBackend(null); });

/* ---------- default mode ---------- */

test('mode: ?ai wins; without it the server decides; e2e browsers and failures stay on the rules', async () => {
  assert.deepEqual(['rules', 'off', 'live', 'model', 'x', null].map(providerFromParam), ['mock', 'mock', 'hybrid', 'live', null, null]);
  const server = (body, ok = true) => async () => ({ ok, status: ok ? 200 : 404, json: async () => body });
  let asked = 0;
  const counting = async () => { asked += 1; return { ok: true, status: 200, json: async () => ({ live: true }) }; };
  assert.deepEqual(await chooseProvider({ fetchImpl: server({ live: true }) }), { provider: 'hybrid', log: true }, 'no parameter + a model = hybrid');
  assert.deepEqual(await chooseProvider({ fetchImpl: server({ live: false }) }), { provider: 'mock', log: false });
  assert.deepEqual(await chooseProvider({ fetchImpl: server({}, false) }), { provider: 'mock', log: false }, 'a static preview (404)');
  assert.deepEqual(await chooseProvider({ fetchImpl: async () => { throw new TypeError('offline'); } }), { provider: 'mock', log: false });
  assert.deepEqual(await chooseProvider({ fetchImpl: async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('html'); } }) }), { provider: 'mock', log: false });
  assert.deepEqual(await chooseProvider({ webdriver: true, fetchImpl: counting }), { provider: 'mock', log: false }, 'e2e: rules, no question asked');
  assert.deepEqual(await chooseProvider({ param: 'rules', fetchImpl: counting }), { provider: 'mock', log: false });
  assert.deepEqual(await chooseProvider({ param: 'live', webdriver: true, fetchImpl: counting }), { provider: 'hybrid', log: true }, 'a parameter overrides the e2e default');
  assert.equal(asked, 0);
});

test('/api/ai-status: live only with a provider key and EDIT_AI_LIVE=1; nothing about the provider leaks', async () => {
  const ask = async (env, method = 'GET') => withEnv(env, async () => { const r = res(); await aiStatus({ method, headers: {} }, r); return r; });
  const on = await ask({ OPENROUTER_API_KEY: 'k', EDIT_AI_LIVE: '1' });
  assert.deepEqual([on.statusCode, on.body], [200, { live: true, projects: false }]);
  assert.equal(on.headers['cache-control'], 'no-store');
  assert.deepEqual((await ask({ OPENROUTER_API_KEY: 'k' })).body, { live: false, projects: false }, 'switch off');
  assert.deepEqual((await ask({ EDIT_AI_LIVE: '1' })).body, { live: false, projects: false }, 'no key');
  assert.deepEqual((await ask({ EDIT_AI_LIVE: '1', EDIT_AI_PROVIDER: 'ollama' })).body, { live: true, projects: false }, 'local Ollama needs no key');
  // AD-004: projects says whether project storage is on (the page then calls the project API); nothing about it leaks.
  // It needs both a database and PROJECT_STORAGE_ENABLED=1 (docs/engineering/backend-api.md).
  assert.deepEqual((await ask({ DATABASE_URL: 'postgres://u:secret@db/x' })).body, { live: false, projects: false }, 'database alone');
  assert.deepEqual((await ask({ PROJECT_STORAGE_ENABLED: '1' })).body, { live: false, projects: false }, 'switch alone');
  assert.deepEqual((await ask({ DATABASE_URL: 'postgres://u:secret@db/x', PROJECT_STORAGE_ENABLED: '1' })).body, { live: false, projects: true });
  assert.equal((await ask({ OPENROUTER_API_KEY: 'k', EDIT_AI_LIVE: '1' }, 'POST')).statusCode, 405);
});

/* ---------- the model call carries a requestId the report can name ---------- */

const completion = (answer, cost = 0.0021) => async () => ({ ok: true, status: 200, json: async () => ({
  choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(answer) } }], usage: { prompt_tokens: 1500, completion_tokens: 90, cost } }) });

async function roomCall(fake, body = { text: '沙發對著電視', room: { space: '客廳' } }) {
  return withEnv({ OPENROUTER_API_KEY: 'fake-key', EDIT_AI_LIVE: '1' }, async () => {
    const saved = globalThis.fetch; globalThis.fetch = fake;
    const r = res();
    try { await quiet(() => editRoom({ method: 'POST', headers: { host: 'x', origin: 'http://x' }, body }, r)); } finally { globalThis.fetch = saved; }
    return r;
  });
}

test('edit-room: every answer has a requestId; the server keeps latency and cost for that id (once)', async () => {
  const ok = await roomCall(completion({ commands: [], explanation: '', unknown: [{ text: '沙發對著電視', reason: '沒有「面向」的指令' }] }));
  assert.equal(ok.statusCode, 200);
  assert.match(ok.body.requestId, /^[0-9a-f-]{36}$/);
  const kept = takeCall(ok.body.requestId);
  assert.equal(kept.provider, 'openrouter:openai/gpt-6.1-terra');
  assert.equal(kept.outcome, 'ok');
  assert.equal(kept.usage.cost, 0.0021);
  assert.ok(Number.isFinite(kept.ms));
  assert.equal(takeCall(ok.body.requestId), null, 'taken once');
  setQuotaBackend(() => 'limited');
  const full = await roomCall(completion({ commands: [], unknown: [] }));
  assert.deepEqual([full.statusCode, full.body.error], [429, 'busy'], 'the daily quota is used up: no call');
  assert.equal(full.body.requestId, undefined, 'no model call, nothing to join');
  assert.ok(!JSON.stringify(ok.body).includes('fake-key'));
});

test('rememberCall forgets calls older than 10 minutes', () => {
  rememberCall('old', { provider: 'p' }, Date.now() - 11 * 60 * 1000);
  rememberCall('new', { provider: 'p' });
  assert.equal(takeCall('old'), null);
  assert.equal(takeCall('new').provider, 'p');
});

/* ---------- planEdits passes the id and what the sentence filter dropped ---------- */

const modelAnswer = (body, status = 200) => async () => ({ ok: status === 200, status, json: async () => body });

test('planEdits: requestId and dropped reach the page; a used-up quota falls back to the rules without an error', async () => {
  const room = living();
  const unknown = await planEdits('沙發面向窗戶', room, { provider: 'hybrid', fetchImpl: modelAnswer({ requestId: 'r-1', provider: 'openrouter:m', commands: [], explanation: '', unknown: [{ text: '沙發面向窗戶', reason: '沒有「面向」的指令' }] }) });
  assert.equal(unknown.requestId, 'r-1');
  assert.equal(unknown.model, 'openrouter:m');
  assert.equal(unknown.dropped, 0);
  assert.equal(unknown.commands.length, 0);
  // the model adds an edit the sentence did not ask for (a rug when only the sofa was named): dropped, counted
  const extra = await planEdits('沙發往左移 50 公分', room, { provider: 'hybrid', fetchImpl: modelAnswer({ requestId: 'r-2', provider: 'openrouter:m',
    commands: [{ op: 'move', target: 'sofa', dx: -50 }, { op: 'remove', target: 'rug' }], explanation: '好', unknown: [] }) });
  assert.equal(extra.dropped, 1);
  assert.deepEqual(extra.commands.map((c) => c.op), ['move']);
  const busy = await planEdits('沙發面向窗戶', room, { provider: 'hybrid', fetchImpl: modelAnswer({ error: 'busy', requestId: 'r-3' }, 429) });
  assert.equal(busy.fallback, 'busy');
  assert.equal(busy.requestId, 'r-3');
  assert.ok(Array.isArray(busy.unknown) && Array.isArray(busy.commands), 'a normal rules answer');
});

/* ---------- the report ---------- */

test('report: outcome and reasons (out of scope / failed validation / did not match the sentence)', () => {
  const plan = (p) => ({ commands: [], unknown: [], choices: [], ...p });
  const r = (p, items = [], extra = {}) => buildEditReport({ text: '一句話', plan: plan(p), items, mode: 'hybrid', latencyMs: 1234.6, ...extra });
  const ok = r({ model: 'm', requestId: 'id' }, [{ ok: true, label: '沙發往左' }]);
  assert.deepEqual([ok.outcome, ok.reasons, ok.answeredBy, ok.requestId, ok.latencyMs], ['ok', [], 'model', 'id', 1235]);
  const unknown = r({ unknown: [{ text: '沙發對著電視', reason: '沒有「面向」的指令' }] });
  assert.equal(unknown.outcome, 'unknown');
  assert.deepEqual(unknown.reasons, [{ kind: 'out_of_scope', text: '沙發對著電視', reason: '沒有「面向」的指令' }]);
  assert.equal(unknown.answeredBy, 'rules');
  const blocked = r({}, [{ ok: false, label: '床移到門口', reason: '會擋住門' }]);
  assert.deepEqual([blocked.outcome, blocked.reasons[0].kind, blocked.reasons[0].reason], ['blocked', 'invalid', '會擋住門']);
  const partial = r({ unknown: [{ text: '再溫馨一點', reason: '聽不懂' }] }, [{ ok: true, label: '拿掉地毯' }]);
  assert.equal(partial.outcome, 'partial');
  const mismatch = r({ dropped: 2, unknown: [{ text: '一句話', reason: '模型給的修改和這句話對不上，沒有採用。' }] });
  assert.deepEqual([mismatch.outcome, mismatch.reasons.map((x) => x.kind)], ['unknown', ['mismatch']]);
  const droppedSome = r({ dropped: 1 }, [{ ok: true, label: '沙發往左' }]);
  assert.deepEqual(droppedSome.reasons.map((x) => x.kind), ['mismatch']);
  assert.equal(droppedSome.counts.dropped, 1);
  assert.equal(r({ choices: [{ reason: '兩個灰' }] }).outcome, 'choice');
  assert.equal(r({ fallback: 'busy' }).fallback, 'busy');
});

test('sendEditReport posts JSON and never throws', async () => {
  const seen = [];
  assert.equal(await sendEditReport({ text: 'x', outcome: 'ok' }, { fetchImpl: async (url, init) => { seen.push([url, JSON.parse(init.body)]); return { status: 204 }; } }), true);
  assert.deepEqual(seen, [['/api/edit-log', { text: 'x', outcome: 'ok' }]]);
  assert.equal(await sendEditReport({ text: 'x' }, { fetchImpl: async () => { throw new TypeError('offline'); } }), false);
  assert.equal(await sendEditReport({ text: '' }, { fetchImpl: async () => ({ status: 204 }) }), false);
});

/* ---------- the server side of the report ---------- */

const post = async (body, headers = {}) => { const r = res(); await editLog({ method: 'POST', headers: { host: 'x', origin: 'http://x', ...headers }, body }, r); return r; };
const report = (extra = {}) => ({ text: '沙發對著電視', mode: 'hybrid', outcome: 'unknown', answeredBy: 'model', requestId: null,
  reasons: [{ kind: 'out_of_scope', text: '沙發對著電視', reason: '沒有「面向」的指令' }], counts: { commands: 0, unknown: 1 }, latencyMs: 2400, ...extra });

test('edit-log: stores kind, outcome, reasons; latency and cost come from the server call, not the page', async () => {
  rememberCall('call-1', { provider: 'openrouter:openai/gpt-6.1-terra', status: 200, outcome: 'ok', ms: 2100, usage: { promptTokens: 1500, completionTokens: 90, cost: 0.0021 } });
  const r = await post(report({ requestId: 'call-1', costUsd: 99 }));
  assert.equal(r.statusCode, 204);
  assert.equal(records.length, 1);
  const [rec] = records;
  assert.equal(rec.sentence, '沙發對著電視');
  assert.deepEqual(rec.kinds, ['relative']);
  assert.equal(rec.outcome, 'unknown');
  assert.deepEqual(rec.reasons, [{ kind: 'out_of_scope', text: '沙發對著電視', reason: '沒有「面向」的指令' }]);
  assert.equal(rec.model, 'openrouter:openai/gpt-6.1-terra');
  assert.equal(rec.answeredBy, 'model');
  assert.deepEqual([rec.latencyMs, rec.modelMs, rec.costUsd, rec.promptTokens], [2400, 2100, 0.0021, 1500], 'cost from the server, not 99');
  assert.match(rec.at, /^\d{4}-\d{2}-\d{2}T/);
  // a report without a known call: no model name, no cost, even if the page says the model answered
  await post(report({ requestId: 'nope' }));
  assert.deepEqual([records[1].model, records[1].costUsd, records[1].answeredBy], [null, null, 'model']);
});

test('edit-log: same origin only, bad reports refused, size and rate capped, unknown reason kinds dropped', async () => {
  assert.equal((await post(report(), { origin: 'http://evil' })).statusCode, 403);
  assert.equal((await post(report(), { 'sec-fetch-site': 'cross-site' })).statusCode, 403);
  const r = res(); await editLog({ method: 'GET', headers: { host: 'x', origin: 'http://x' } }, r);
  assert.equal(r.statusCode, 405);
  assert.equal((await post(report({ text: '' }))).statusCode, 400);
  assert.equal((await post(report({ outcome: 'great' }))).statusCode, 400);
  assert.equal((await post(['x'])).statusCode, 400);
  assert.equal((await post(report({ reasons: [{ kind: 'x'.repeat(9000) }] }))).statusCode, 413);
  await post(report({ text: '長'.repeat(800), reasons: [{ kind: 'hack', reason: 'x' }, { kind: 'invalid', reason: '會擋住門' }] }));
  const last = records.at(-1);
  assert.equal(last.sentence.length, 500);
  assert.deepEqual(last.reasons, [{ kind: 'invalid', reason: '會擋住門' }]);
  records = [];
  for (let i = 0; i < 70; i += 1) await post(report());
  assert.equal(records.length, 59, '60 a minute (one used above)');
  assert.equal((await post(report())).statusCode, 429);
});

test('edit-log: a storage failure answers 503 and does not throw', async () => {
  setAiLogBackend(() => { throw Object.assign(new Error('disk'), { code: 'ENOSPC' }); });
  const e = console.error; console.error = () => {};
  try { assert.equal((await post(report())).statusCode, 503); } finally { console.error = e; }
});

test('console backend (Vercel): no sentence and no reason text in the line', () => {
  const lines = [], l = console.log; console.log = (s) => lines.push(s);
  try { consoleBackend(buildRecord(report())); } finally { console.log = l; }
  assert.ok(!lines[0].includes('沙發對著電視'));
  assert.ok(!lines[0].includes('面向'));
  assert.deepEqual(JSON.parse(lines[0]).reasons, ['out_of_scope']);
});

test('sentence kinds group what the AI misses', () => {
  assert.deepEqual(classifySentence('沙發對著電視'), ['relative']);
  assert.deepEqual(classifySentence('讓房間看起來更寬敞一點'), ['abstract']);
  assert.deepEqual(classifySentence('床改成 180 寬'), ['resize']);
  assert.ok(classifySentence('沙發換成灰色').includes('material'));
  assert.deepEqual(classifySentence('牆換暖白'), ['material']);
  assert.deepEqual(classifySentence('拿掉地毯'), ['remove']);
  assert.deepEqual(classifySentence('嗯'), ['other']);
});

/* ---------- files: daily JSONL, 30 days ---------- */

test('file backend: one JSONL file a day; files older than 30 days are deleted', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ai-log-'));
  try {
    const now = new Date('2026-11-26T10:00:00Z');
    for (const day of ['2026-10-26', '2026-10-27', '2026-11-25']) await writeFile(join(dir, `ai-${day}.jsonl`), '{}\n');
    await writeFile(join(dir, 'notes.txt'), 'keep');
    assert.deepEqual(await purgeOld(dir, { now }), ['ai-2026-10-26.jsonl']);
    assert.deepEqual((await readdir(dir)).sort(), ['ai-2026-10-27.jsonl', 'ai-2026-11-25.jsonl', 'notes.txt']);
    const backend = fileBackend(dir);
    await backend(buildRecord(report(), { now }));
    await backend(buildRecord(report({ outcome: 'ok', reasons: [] }), { now }));
    const lines = (await readFile(join(dir, 'ai-2026-11-26.jsonl'), 'utf8')).trim().split('\n').map((s) => JSON.parse(s));
    assert.deepEqual(lines.map((x) => x.outcome), ['unknown', 'ok']);
    assert.ok(!JSON.stringify(lines).match(/key|ip|project/i), 'no key, IP or project fields');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('report script: not-understood rate, reasons, model calls, latency, cost', () => {
  const rec = (outcome, extra = {}) => ({ outcome, kinds: ['move'], reasons: [], answeredBy: 'rules', model: null, latencyMs: 100, costUsd: null, ...extra });
  const s = summarize([rec('ok'), rec('unknown', { kinds: ['relative'], reasons: [{ kind: 'out_of_scope' }], model: 'm', answeredBy: 'model', latencyMs: 2000, costUsd: 0.002 }),
    rec('blocked', { reasons: [{ kind: 'invalid' }] }), rec('choice')]);
  assert.equal(s.sentences, 4);
  assert.equal(s.notUnderstoodRate, 50);
  assert.equal(s.modelCalls, 1);
  assert.deepEqual(s.reasons, { out_of_scope: 1, invalid: 1 });
  assert.deepEqual(s.missedByKind, { relative: 1, move: 1 });
  assert.equal(s.costUsd, 0.002);
  assert.equal(s.latencyMs.p50, 100);
});
