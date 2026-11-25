import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomLayout } from '../lib/layout.js';
import { apply, emptyRoomState, validate } from '../lib/edit-commands.js';
import { mockPlan, planEdits, roomBrief } from '../lib/edit-ai.js';
import handler from '../../../api/edit-room.js';

const living = { w: 5, d: 4.2, h: 2.8, space: '客廳', edits: emptyRoomState() };
const bedroom = { w: 4.2, d: 3.8, h: 2.7, space: '臥室', edits: emptyRoomState() };
const one = (text, room = living) => {
  const plan = mockPlan(text, room);
  assert.equal(plan.unknown.length, 0, `${text}: ${JSON.stringify(plan.unknown)}`);
  assert.equal(plan.commands.length, 1, text);
  const { said, ...cmd } = plan.commands[0];
  assert.equal(said, text);
  return cmd;
};

test('the mock understands moves with distances and place words', () => {
  const sofa = roomLayout(living).layout.sofa;
  assert.deepEqual(one('沙發往窗邊移 50 公分'), { op: 'move', target: 'sofa', x: sofa.x, z: sofa.z - 0.5 });
  const corner = one('單椅放到右邊角落');
  const chair = roomLayout(living).layout.chair;
  assert.equal(corner.op, 'move');
  assert.ok(Math.abs(corner.x - (2.5 - chair.sx / 2)) < 1e-6 && corner.z < chair.z);
  assert.equal(one('茶几放中間').x, 0);
  assert.ok(Math.abs(one('單椅搬到對面').x + chair.x) < 1e-6);
  const wall = one('單椅靠牆');
  assert.ok(Math.abs(wall.x - (2.5 - chair.sx / 2)) < 1e-6 || Math.abs(wall.z - (-2.1 + chair.sz / 2)) < 1e-6);
  assert.ok(Math.abs(one('單椅往右移 0.3 公尺').x - chair.x - 0.3) < 1e-6);
});

test('the mock understands turns, removals, additions, styles and materials', () => {
  assert.deepEqual(one('床轉 90 度', bedroom), { op: 'rotate', target: 'bed', ry: Math.PI / 2 });
  assert.deepEqual(one('拿掉地毯'), { op: 'remove', target: 'rug' });
  const gone = { ...living, edits: apply(living.edits, { op: 'remove', target: 'rug' }) };
  assert.deepEqual(one('地毯放回來', gone), { op: 'restore', target: 'rug' });
  assert.deepEqual(one('加一盞立燈'), { op: 'add', item: 'lamp' });
  assert.deepEqual(one('床換加大雙人床', bedroom), { op: 'swap', target: 'bed', variant: 2 });
  assert.deepEqual(one('床換小一點', bedroom), { op: 'swap', target: 'bed', variant: 1 });
  assert.deepEqual(one('牆換暖白'), { op: 'material', target: 'wall', material: 'warm' });
  assert.deepEqual(one('地板換深色'), { op: 'material', target: 'floor', material: 'dark' });
  assert.deepEqual(one('沙發換霧灰'), { op: 'material', target: 'sofa', material: 'fog' });
  assert.deepEqual(one('單椅換磚紅'), { op: 'material', target: 'chair', material: 'brick' });
  assert.deepEqual(one('櫃體換白色烤漆', bedroom), { op: 'material', target: 'cabinet', material: 'white' });
});

test('several requests in one sentence; what is not understood is reported, not skipped', () => {
  const plan = mockPlan('沙發往窗邊移 20 公分，牆換灰綠，然後幫我變魔術', living);
  assert.deepEqual(plan.commands.map((c) => c.op), ['move', 'material']);
  assert.deepEqual(plan.unknown, [{ text: '幫我變魔術', reason: '聽不懂這一段。' }]);
  assert.match(plan.explanation, /聽懂 2 項，有 1 段聽不懂/);
  assert.equal(mockPlan('馬桶往左移 30 公分', { w: 2.2, d: 2.3, h: 2.6, space: '衛浴', edits: emptyRoomState() }).commands.length, 1,
    'the planner proposes; validate() is what refuses to move a toilet');
  const toilet = mockPlan('馬桶往左移 30 公分', { w: 2.2, d: 2.3, h: 2.6, space: '衛浴', edits: emptyRoomState() }).commands[0];
  assert.match(validate({ w: 2.2, d: 2.3, h: 2.6, space: '衛浴', edits: emptyRoomState() }, toilet).reason, /給排水/);
});

test('every mock command passes the same validation as the panel', () => {
  for (const text of ['沙發往窗邊移 10 公分', '單椅轉 90 度', '拿掉地毯', '加一盞立燈', '牆換陶土', '地板換礦物塗料', '茶几換小圓茶几']) {
    const plan = mockPlan(text, living);
    assert.equal(plan.commands.length, 1, text);
    const verdict = validate(living, plan.commands[0]);
    assert.equal(verdict.ok, true, `${text}: ${verdict.reason}`);
  }
});

test('live provider falls back to the mock when the server has no key or fails', async () => {
  const noKey = async () => ({ ok: false, status: 503, json: async () => ({ error: 'nokey' }) });
  const plan = await planEdits('牆換暖白', living, { provider: 'live', fetchImpl: noKey });
  assert.equal(plan.provider, 'mock');
  assert.equal(plan.fallback, 'nokey');
  assert.equal(plan.commands[0].material, 'warm');
  const down = await planEdits('牆換暖白', living, { provider: 'live', fetchImpl: async () => { throw new Error('offline'); } });
  assert.equal(down.fallback, 'network');
  const live = await planEdits('x', living, { provider: 'live', fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ commands: [{ op: 'remove', target: 'rug' }], explanation: 'ok' }) }) });
  assert.equal(live.provider, 'live');
  assert.equal((await planEdits('牆換暖白', living)).provider, 'mock', 'mock by default, no network');
  assert.ok(roomBrief(living).items.some((i) => i.key === 'sofa' && i.movable));
});

test('api/edit-room answers nokey without keys and never calls a model unless switched on', async () => {
  const call = async (env, body = { text: '牆換暖白', room: roomBrief(living) }) => {
    const saved = { ...process.env };
    for (const k of ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'OPENROUTER_API_KEY', 'EDIT_AI_PROVIDER', 'EDIT_AI_LIVE']) delete process.env[k];
    Object.assign(process.env, env);
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(text) { this.body = JSON.parse(text); } };
    try { await handler({ method: 'POST', headers: { host: 'x', origin: 'http://x' }, body }, res); } finally { process.env = saved; }
    return res;
  };
  assert.deepEqual([(await call({})).statusCode, (await call({})).body.error], [503, 'nokey']);
  const keyButOff = await call({ OPENROUTER_API_KEY: 'sk-or-test' });
  assert.deepEqual([keyButOff.statusCode, keyButOff.body.error], [503, 'off'], 'a key alone does not switch on paid calls');
  assert.equal((await call({ OPENROUTER_API_KEY: 'sk-or-test', EDIT_AI_LIVE: '1' }, { text: '' })).statusCode, 400);
  const direct = await call({ EDIT_AI_PROVIDER: 'openai', OPENAI_API_KEY: 'sk-test' });
  assert.deepEqual([direct.statusCode, direct.body.error], [503, 'off'], 'the direct OpenAI path is unchanged');
});
