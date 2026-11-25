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

test('ollama: the small profile (default for Ollama) adds the examples and the rules\' reading; OLLAMA_PROFILE=standard is lean; fast uses OLLAMA_FAST_MODEL', async () => {
  const savedFetch = globalThis.fetch;
  const run = async (env) => {
    const saved = { ...process.env };
    Object.assign(process.env, { EDIT_AI_LIVE: '1', EDIT_AI_PROVIDER: 'ollama', OLLAMA_MODEL: 'qwen2.5-coder:7b', OLLAMA_FAST_MODEL: 'qwen3:1.7b', ...env });
    if (!env.OLLAMA_PROFILE) delete process.env.OLLAMA_PROFILE;
    const seen = [];
    globalThis.fetch = async (url, init) => { seen.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ message: { content: '{"commands":[],"explanation":"好","unknown":[]}' } }) }; };
    const res = { headers: {}, setHeader() {}, end(t) { this.body = JSON.parse(t); } };
    try { await handler({ method: 'POST', headers: { host: 'x' }, body: { text: '左邊的牆換成灰綠色', room: {}, handled: ['左牆換成灰綠'], fast: true } }, res); }
    finally { process.env = saved; globalThis.fetch = savedFetch; }
    return { prompt: seen[0].messages[0].content, model: seen[0].model, body: res.body };
  };
  const small = await run({});
  assert.equal(small.body.profile, 'small', 'Ollama without OLLAMA_PROFILE runs the small profile');
  assert.equal(small.model, 'qwen3:1.7b');
  assert.match(small.prompt, /本機規則對這句話的理解.*左牆換成灰綠/);
  assert.match(small.prompt, /例子：/);
  assert.deepEqual([small.body.provider, small.body.profile], ['ollama:qwen3:1.7b', 'small']);
  const lean = await run({ OLLAMA_PROFILE: 'standard' });
  assert.doesNotMatch(lean.prompt, /本機規則|例子：/, 'standard: schema and room brief only');
  assert.equal(lean.body.profile, 'standard');
  assert.ok(lean.prompt.length < small.prompt.length / 1.5);
});

test('provider choice: a paid provider without its key answers nokey and calls nothing; GET reports the profile', async () => {
  const saved = { ...process.env }, savedFetch = globalThis.fetch;
  let called = 0;
  globalThis.fetch = async () => { called++; throw new Error('no network in this test'); };
  const res = () => ({ headers: {}, setHeader() {}, end(t) { this.body = JSON.parse(t); } });
  try {
    for (const p of ['openai', 'anthropic']) {
      Object.assign(process.env, { EDIT_AI_LIVE: '1', EDIT_AI_PROVIDER: p });
      delete process.env.OPENAI_API_KEY; delete process.env.ANTHROPIC_API_KEY;
      const r = res();
      await handler({ method: 'POST', headers: { host: 'x' }, body: { text: '拿掉地毯', room: {} } }, r);
      assert.deepEqual([r.statusCode, r.body.error], [503, 'nokey'], p);
    }
    Object.assign(process.env, { EDIT_AI_PROVIDER: 'ollama' });
    delete process.env.OLLAMA_PROFILE;
    const g = res();
    await handler({ method: 'GET', headers: { host: 'x' } }, g);
    assert.deepEqual(g.body, { live: true, profile: 'small' });
    process.env.OLLAMA_PROFILE = 'standard';
    const off = res();
    await handler({ method: 'GET', headers: { host: 'x' } }, off);
    assert.equal(off.body.profile, 'standard');
  } finally { process.env = saved; globalThis.fetch = savedFetch; }
  assert.equal(called, 0);
});
