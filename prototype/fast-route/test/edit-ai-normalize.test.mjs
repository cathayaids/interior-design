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
  assert.equal(normalizeModelPlan({ commands: [{ op: 'move', target: 'sofa', dz: -0.5 }], unknown: [] }, living).commands[0].z, Math.round((s.z - 0.5) * 1000) / 1000, 'metres are recognised');
});

test('hybrid (small-model profile): whole sentence to the model with the rules\' reading; the model wins and conflicts are shown', async () => {
  const asked = [];
  const model = (reply) => async (_url, init) => { asked.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ ...reply, provider: 'ollama:qwen2.5-coder:7b' }) }; };
  // PO's case: the rules now read 「左邊的牆」 as the left wall themselves; the model agrees.
  const po = await planEdits('左邊的牆換成灰綠色', living, { provider: 'hybrid', profile: 'small', fetchImpl: model({ commands: [{ op: 'material', target: 'wall:west', material: '灰綠' }], explanation: '左牆換灰綠', unknown: [] }) });
  assert.equal(asked[0].text, '左邊的牆換成灰綠色', 'the whole sentence');
  assert.deepEqual(asked[0].handled, ['左牆換成灰綠'], 'with what the rules made of it');
  assert.deepEqual(po.commands.map((c) => [c.target, c.material, c.via]), [['wall:west', 'wall/灰綠', 'both']]);
  assert.deepEqual(po.conflicts, []);
  // The wall the sentence names beats the model's wall.
  const wrongWall = await planEdits('左邊的牆換成灰綠色', living, { provider: 'hybrid', profile: 'small', fetchImpl: model({ commands: [{ op: 'material', target: 'wall:north', material: '灰綠' }], explanation: '換灰綠', unknown: [] }) });
  assert.deepEqual(wrongWall.commands.map((c) => c.target), ['wall:west']);
  // Standard profile: the model's different reading of the same request wins (its coordinates are used);
  // small profile: a move the rules read from explicit place words wins.
  const rules = mockPlan('單椅放到右邊角落', living).commands[0];
  const reply = { commands: [{ op: 'move', target: 'chair', x: 1.9, z: 1.5 }], explanation: '單椅往右', unknown: [] };
  const corner = await planEdits('單椅放到右邊角落', living, { provider: 'hybrid', fetchImpl: model(reply) });
  assert.deepEqual(corner.commands.map((c) => [c.op, c.target, c.x, c.z]), [['move', 'chair', 1.9, 1.5]]);
  assert.notDeepEqual([rules.x, rules.z], [1.9, 1.5]);
  const cornerSmall = await planEdits('單椅放到右邊角落', living, { provider: 'hybrid', profile: 'small', fetchImpl: model(reply) });
  assert.deepEqual(cornerSmall.commands.map((c) => [c.x, c.z]), [[rules.x, rules.z]]);
  // A part the rules did not understand: whole sentence too; agreeing commands are marked 'both'.
  const mixed = await planEdits('拿掉地毯，幫我把左邊那面牆弄成淺藍', living, { provider: 'hybrid', profile: 'small', fetchImpl: model({ commands: [{ op: 'remove', target: 'rug' }, { op: 'material', target: 'wall:west', color: '淺藍' }], explanation: '好', unknown: [] }) });
  assert.equal(asked.at(-1).text, '拿掉地毯，幫我把左邊那面牆弄成淺藍');
  assert.deepEqual(mixed.commands.map((c) => [c.op, c.via]), [['remove', 'both'], ['material', 'both']], 'the rules now read the left wall too');
  // The model only offers candidates and the rules picked one of them: the rules' pick is used.
  const pick = await planEdits('改成日式但保留沙發', living, { provider: 'hybrid', profile: 'small', fetchImpl: model({ commands: [{ op: 'style', style: '日式', mode: 'untouched' }], explanation: '改日式', unknown: [] }) });
  assert.ok(pick.commands.some((c) => c.op === 'style' && c.style === '無印日式' && c.mode === 'untouched' && c.via === 'rule'));
  assert.equal(pick.choices.length, 0);
  // No defer words and nothing unknown: no model call. The fast flag reaches the server.
  const before = asked.length;
  const rulesOnly = await planEdits('拿掉地毯', living, { provider: 'hybrid', profile: 'small', fetchImpl: model({ commands: [], unknown: [] }) });
  assert.equal(asked.length, before);
  assert.equal(rulesOnly.commands[0].via, 'rule');
  await planEdits('把手換黃銅', living, { provider: 'hybrid', profile: 'small', fast: true, fetchImpl: model({ commands: [{ op: 'material', target: 'cabinet:handle', material: '黃銅把手' }], unknown: [] }) });
  assert.equal(asked.at(-1).fast, true);
  // A silent model (nothing, no reason) does not override the rules; an explicit refusal does.
  const silent = await planEdits('改成日式但保留沙發', living, { provider: 'hybrid', profile: 'small', fetchImpl: model({ commands: [], explanation: '', unknown: [] }) });
  assert.ok(silent.commands.some((c) => c.op === 'style' && c.via === 'rule'));
  const refuse = await planEdits('改成日式但保留沙發', living, { provider: 'hybrid', profile: 'small', fetchImpl: model({ commands: [], explanation: '', unknown: [{ text: '改成日式但保留沙發', reason: '不確定是哪一種日式' }] }) });
  assert.equal(refuse.commands.length, 0);
  // Two moves of the same piece: keep the one that agrees with the rules.
  const twice = await planEdits('單椅放到右邊角落', living, { provider: 'hybrid', profile: 'small', fetchImpl: model({ commands: [{ op: 'move', target: 'chair', place: '右邊' }, { op: 'move', target: 'chair', dz: 50 }], unknown: [] }) });
  assert.equal(twice.commands.filter((c) => c.target === 'chair').length, 1);
  const down = await planEdits('左邊的牆換成灰綠色', living, { provider: 'hybrid', profile: 'small', fetchImpl: async () => ({ ok: false, status: 504, json: async () => ({ error: 'timeout' }) }) });
  assert.equal(down.fallback, 'timeout');
  assert.equal(down.commands[0].via, 'rule', 'the rules answer when the model cannot');
});
