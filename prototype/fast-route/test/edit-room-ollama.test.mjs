import { test } from 'node:test';
import assert from 'node:assert/strict';
import handler, { EDIT_SCHEMA } from '../../../api/edit-room.js';

// No model is called: fetch is replaced for each case.
const call = async (env, reply) => {
  const saved = { ...process.env }, savedFetch = globalThis.fetch;
  for (const k of ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'EDIT_AI_LIVE', 'EDIT_AI_PROVIDER', 'OLLAMA_MODEL', 'OLLAMA_URL']) delete process.env[k];
  Object.assign(process.env, env);
  const seen = [];
  globalThis.fetch = async (url, init) => { seen.push({ url, body: JSON.parse(init.body) }); return reply(); };
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(text) { this.body = JSON.parse(text); } };
  try { await handler({ method: 'POST', headers: { host: 'x' }, body: { text: '牆換暖白', room: { space: '客廳' } } }, res); }
  finally { process.env = saved; globalThis.fetch = savedFetch; }
  return { res, seen };
};
const ok = (content) => () => ({ ok: true, status: 200, json: async () => ({ message: { content } }) });
const live = { EDIT_AI_LIVE: '1', EDIT_AI_PROVIDER: 'ollama', OLLAMA_MODEL: 'qwen2.5-coder:7b' };

test('ollama: structured output request, cleaned answer with the model name', async () => {
  const { res, seen } = await call(live, ok(JSON.stringify({ commands: [{ op: 'material', target: 'wall:all', material: 'wall/暖白', item: null, x: null, said: '牆換暖白' }], explanation: '好', unknown: [] })));
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.commands, [{ op: 'material', target: 'wall:all', material: 'wall/暖白', said: '牆換暖白' }]);
  assert.equal(res.body.provider, 'ollama:qwen2.5-coder:7b');
  assert.equal(seen[0].url, 'http://127.0.0.1:11434/api/chat');
  assert.deepEqual(seen[0].body.format, EDIT_SCHEMA, 'the JSON schema goes in `format`');
  assert.deepEqual([seen[0].body.stream, seen[0].body.think, seen[0].body.options.temperature], [false, false, 0]);
});

test('ollama still needs EDIT_AI_LIVE=1; bad answers, timeouts and a stopped server fall back', async () => {
  const off = await call({ EDIT_AI_PROVIDER: 'ollama' }, ok('{}'));
  assert.deepEqual([off.res.statusCode, off.res.body.error, off.seen.length], [503, 'off', 0]);
  const bad = await call(live, ok('not json'));
  assert.deepEqual([bad.res.statusCode, bad.res.body.error], [502, 'badformat']);
  const wrong = await call(live, ok(JSON.stringify({ commands: [{ op: 'teleport' }] })));
  assert.equal(wrong.res.body.error, 'badformat');
  const slow = await call(live, () => { throw Object.assign(new Error('t'), { name: 'TimeoutError' }); });
  assert.deepEqual([slow.res.statusCode, slow.res.body.error], [504, 'timeout']);
  const down = await call(live, () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); });
  assert.deepEqual([down.res.statusCode, down.res.body.error], [503, 'unreachable']);
});

test('ollama: the rules\' reading goes into the prompt; the fast option uses OLLAMA_FAST_MODEL', async () => {
  const saved = { ...process.env }, savedFetch = globalThis.fetch;
  Object.assign(process.env, { EDIT_AI_LIVE: '1', EDIT_AI_PROVIDER: 'ollama', OLLAMA_MODEL: 'qwen2.5-coder:7b', OLLAMA_FAST_MODEL: 'qwen3:1.7b' });
  const seen = [];
  globalThis.fetch = async (url, init) => { seen.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ message: { content: '{"commands":[],"explanation":"好","unknown":[]}' } }) }; };
  const res = { headers: {}, setHeader() {}, end(t) { this.body = JSON.parse(t); } };
  try {
    await handler({ method: 'POST', headers: { host: 'x' }, body: { text: '左邊的牆換成灰綠色', room: {}, handled: ['牆面換成灰綠乳膠漆'], fast: true } }, res);
  } finally { process.env = saved; globalThis.fetch = savedFetch; }
  assert.equal(seen[0].model, 'qwen3:1.7b');
  assert.match(seen[0].messages[0].content, /本機規則對這句話的理解.*牆面換成灰綠乳膠漆/);
  assert.equal(res.body.provider, 'ollama:qwen3:1.7b');
});
