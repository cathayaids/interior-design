import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from './catalog-env.mjs';
import { roomLayout } from '../lib/layout.js';
import { emptyRoomState, setCatalog, validate } from '../lib/edit-commands.js';
import { mockPlan, normalizeModelPlan, planEdits } from '../lib/edit-ai.js';

const { cat } = loadCatalog();
before(() => setCatalog(cat));
const living = { w: 5, d: 4.2, h: 2.8, space: '客廳', edits: emptyRoomState(), baseStyle: '無印日式' };
const sofa = () => roomLayout(living).layout.sofa;

test('PO case: 「灰綠色」 on the left wall becomes the library option; an English explanation is rewritten in Chinese', () => {
  const n = normalizeModelPlan({ commands: [{ op: 'material', target: 'wall:west', material: '灰綠色' }], explanation: 'The left wall will be changed to a grey-green color.', unknown: [] }, living);
  assert.deepEqual(n.commands, [{ op: 'material', target: 'wall:west', material: 'wall/灰綠' }]);
  assert.equal(validate(living, n.commands[0]).ok, true);
  assert.match(n.explanation, /^我理解成：左牆換成灰綠/);
  const left = normalizeModelPlan({ commands: [{ op: 'material', target: '左邊的牆', material: 'wall/灰綠' }], explanation: '左牆換灰綠', unknown: [] }, living);
  assert.equal(left.commands[0].target, 'wall:west');
  assert.equal(left.explanation, '左牆換灰綠');
  const keys = normalizeModelPlan({ commands: [{ op: 'remove', target: 'rug' }], explanation: '把 rug 拿掉。wall:west 不變。', unknown: [] }, living);
  assert.match(keys.explanation, /^我理解成：拿掉地毯/, 'raw keys or English words are rewritten');
  const long = normalizeModelPlan({ commands: [{ op: 'remove', target: 'rug' }], explanation: '把地毯拿掉。這樣客廳會更寬敞，走動也比較方便，整體看起來會更清爽，也比較好打掃，視覺上更有層次感。', unknown: [] }, living);
  assert.equal(long.explanation, '把地毯拿掉。');
});

test('several close names become a choice; colours outside the library become custom colours', () => {
  const style = normalizeModelPlan({ commands: [{ op: 'style', style: '日式' }], explanation: '換成日式', unknown: [] }, living);
  assert.equal(style.commands.length, 0);
  assert.deepEqual(style.choices[0].options.map((o) => o.label).sort(), ['日式北歐', '無印日式']);
  const blue = normalizeModelPlan({ commands: [{ op: 'material', target: 'wall:east', color: '淺藍' }], explanation: '右牆淺藍', unknown: [] }, living);
  assert.match(blue.commands[0].color, /^#[0-9a-f]{6}$/);
  assert.equal(validate(living, blue.commands[0]).ok, true);
  const none = normalizeModelPlan({ commands: [{ op: 'material', target: 'floor', material: '金箔' }], explanation: '', unknown: [] }, living);
  assert.match(none.unknown[0].reason, /材質庫沒有「金箔」/, 'unknown names are said, not guessed');
});

test('relative moves (cm), place words and degrees become positions and angles', () => {
  const s = sofa();
  const n = normalizeModelPlan({ commands: [{ op: 'move', target: 'sofa', dz: -50 }, { op: 'rotate', target: 'chair', deg: 45 }, { op: 'move', target: 'table', place: '中間' }, { op: 'add', item: 'lamp', place: '窗邊' }], explanation: '好', unknown: [] }, living);
  assert.ok(Math.abs(n.commands[0].z - (s.z - 0.5)) < 1e-6 && n.commands[0].x === s.x);
  assert.ok(Math.abs(n.commands[1].ry - Math.PI / 4) < 1e-9);
  assert.deepEqual([n.commands[2].x, n.commands[2].z], [0, 0]);
  assert.ok(n.commands[3].z < -1, 'lamp by the window');
  assert.equal(normalizeModelPlan({ commands: [{ op: 'move', target: 'sofa', dz: -50 }], unknown: [] }, living).commands[0].z, Math.round((s.z - 0.5) * 1000) / 1000);
  // dx / dz are always centimetres: a small number is a small move, never metres (dx:3 moved the sofa 3 m before)
  const small = normalizeModelPlan({ commands: [{ op: 'move', target: 'sofa', dx: 3 }], unknown: [] }, living).commands[0];
  assert.ok(Math.abs(small.x - (s.x + 0.03)) < 1e-6, 'dx:3 is 3 cm');
});

test('hybrid: whole sentence to the model with the rules\' reading; the model\'s reading is used and conflicts are shown', async () => {
  const asked = [];
  const model = (reply) => async (_url, init) => { asked.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ ...reply, provider: 'openrouter:openai/gpt-6.1-terra' }) }; };
  // The rules read 「左邊的牆」 as the left wall; the sentence goes to the model with that reading as context; they agree.
  const po = await planEdits('左邊的牆換成灰綠色', living, { provider: 'hybrid', fetchImpl: model({ commands: [{ op: 'material', target: 'wall:west', material: '灰綠' }], explanation: '左牆換灰綠', unknown: [] }) });
  assert.equal(asked[0].text, '左邊的牆換成灰綠色', 'the whole sentence');
  assert.deepEqual(asked[0].handled, ['左牆換成灰綠'], 'with what the rules made of it');
  assert.deepEqual(po.commands.map((c) => [c.target, c.material, c.via]), [['wall:west', 'wall/灰綠', 'both']]);
  assert.deepEqual(po.conflicts, []);
  // A different reading from the model is used as it is; the rules' reading becomes a conflict.
  const wall = await planEdits('左邊的牆換成灰綠色', living, { provider: 'hybrid', fetchImpl: model({ commands: [{ op: 'material', target: 'wall:north', material: '灰綠' }], explanation: '換灰綠', unknown: [] }) });
  assert.deepEqual(wall.commands.map((c) => [c.target, c.via]), [['wall:north', 'model']]);
  assert.equal(wall.conflicts.length, 1);
  const rules = mockPlan('單椅放到右邊角落', living).commands[0];
  const corner = await planEdits('單椅放到右邊角落', living, { provider: 'hybrid', fetchImpl: model({ commands: [{ op: 'move', target: 'chair', x: 1.9, z: 1.5 }], explanation: '單椅往右', unknown: [] }) });
  assert.deepEqual(corner.commands.map((c) => [c.op, c.target, c.x, c.z]), [['move', 'chair', 1.9, 1.5]]);
  assert.notDeepEqual([rules.x, rules.z], [1.9, 1.5]);
  // A part the rules did not understand: whole sentence too; agreeing commands are marked 'both'.
  const mixed = await planEdits('拿掉地毯，幫我把左邊那面牆弄成淺藍', living, { provider: 'hybrid', fetchImpl: model({ commands: [{ op: 'remove', target: 'rug' }, { op: 'material', target: 'wall:west', color: '淺藍' }], explanation: '好', unknown: [] }) });
  assert.equal(asked.at(-1).text, '拿掉地毯，幫我把左邊那面牆弄成淺藍');
  assert.deepEqual(mixed.commands.map((c) => [c.op, c.via]), [['remove', 'both'], ['material', 'both']]);
  // After a negation word the rules' reading is not passed on.
  await planEdits('改成日式但保留沙發', living, { provider: 'hybrid', fetchImpl: model({ commands: [{ op: 'style', style: '無印日式', mode: 'untouched' }], unknown: [] }) });
  assert.equal(asked.at(-1).handled, undefined);
  // No defer words and nothing unknown: no model call. The fast flag reaches the server.
  const before = asked.length;
  const rulesOnly = await planEdits('拿掉地毯', living, { provider: 'hybrid', fetchImpl: model({ commands: [], unknown: [] }) });
  assert.equal(asked.length, before);
  assert.equal(rulesOnly.commands[0].via, 'rule');
  await planEdits('把手換黃銅', living, { provider: 'hybrid', fast: true, fetchImpl: model({ commands: [{ op: 'material', target: 'cabinet:handle', material: '黃銅把手' }], unknown: [] }) });
  assert.equal(asked.at(-1).fast, true);
  // A model that gives nothing: no edits, and it says so (the rules do not overrule the model).
  const silent = await planEdits('改成日式但保留沙發', living, { provider: 'hybrid', fetchImpl: model({ commands: [], explanation: '', unknown: [] }) });
  assert.equal(silent.commands.length, 0);
  assert.match(silent.unknown[0].reason, /模型沒有給出/);
  // The same op twice on the same thing: the first is kept.
  const twice = await planEdits('單椅放到右邊角落', living, { provider: 'hybrid', fetchImpl: model({ commands: [{ op: 'move', target: 'chair', place: '右邊' }, { op: 'move', target: 'chair', dz: 50 }], unknown: [] }) });
  assert.equal(twice.commands.filter((c) => c.target === 'chair').length, 1);
  // The model fails: the rules answer, and the page says why.
  const down = await planEdits('左邊的牆換成灰綠色', living, { provider: 'hybrid', fetchImpl: async () => ({ ok: false, status: 504, json: async () => ({ error: 'timeout' }) }) });
  assert.equal(down.fallback, 'timeout');
  assert.equal(down.commands[0].via, 'rule', 'the rules answer when the model cannot');
});
