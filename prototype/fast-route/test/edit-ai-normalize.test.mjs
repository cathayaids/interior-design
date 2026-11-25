import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from './catalog-env.mjs';
import { roomLayout } from '../lib/layout.js';
import { emptyRoomState, setCatalog, validate } from '../lib/edit-commands.js';
import { normalizeModelPlan, planEdits } from '../lib/edit-ai.js';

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

test('hybrid: rules handle what they understand; only the rest goes to the model, tagged', async () => {
  const asked = [];
  const fetchImpl = async (_url, init) => { const body = JSON.parse(init.body); asked.push(body.text);
    return { ok: true, status: 200, json: async () => ({ commands: [{ op: 'material', target: 'wall:west', material: '灰綠色' }], explanation: '左牆換灰綠', unknown: [], provider: 'ollama:qwen3:1.7b' }) }; };
  const plan = await planEdits('拿掉地毯，幫我把左邊那面牆弄成淺藍', living, { provider: 'hybrid', fetchImpl });
  assert.deepEqual(asked, ['幫我把左邊那面牆弄成淺藍'], 'only the part the rules did not understand');
  assert.deepEqual(plan.commands.map((c) => [c.op, c.via]), [['remove', 'rule'], ['material', 'model']]);
  assert.equal(plan.model, 'ollama:qwen3:1.7b');
  const all = await planEdits('拿掉地毯', living, { provider: 'hybrid', fetchImpl });
  assert.equal(asked.length, 1, 'no model call when the rules understand everything');
  assert.equal(all.commands[0].via, 'rule');
  const down = await planEdits('幫我把左邊那面牆弄成淺藍', living, { provider: 'hybrid', fetchImpl: async () => ({ ok: false, status: 504, json: async () => ({ error: 'timeout' }) }) });
  assert.equal(down.fallback, 'timeout');
});
