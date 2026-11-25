// Whole-sentence guards every provider passes: missing things and undo, the sentence filter, kept pieces, one style,
// typo-tolerant names, and the wall facts in the room brief. The rules are a fast lane for explicit commands only.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from './catalog-env.mjs';
import { emptyRoomState, setCatalog, validate } from '../lib/edit-commands.js';
import { mockPlan, normalizeModelPlan, planEdits, roomBrief } from '../lib/edit-ai.js';

const { cat } = loadCatalog();
before(() => setCatalog(cat));
const living = { w: 5, d: 4.2, h: 2.8, space: '客廳', edits: emptyRoomState(), baseStyle: '無印日式' };
const strip = ({ said, via, ...c }) => c;
const plan = (t) => mockPlan(t, living);
const model = (reply, asked = []) => async (_url, init) => { asked.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ ...reply, provider: 'ollama:test' }) }; };

test('a thing the room does not have is never replaced by the nearest piece, for every provider', async () => {
  const tv = plan('把電視櫃往右推');
  assert.equal(tv.commands.length, 0);
  assert.match(tv.unknown[0].reason, /房間裡沒有電視櫃，你是指窗下低櫃嗎？/);
  assert.equal(tv.choices[0].options[0].cmd.target, 'sideboard', 'the nearest piece is offered, not applied');
  for (const t of ['幫我把流理台移到另一邊', '餐桌上面加一盞吊燈']) assert.equal(plan(t).commands.length, 0, t);
  const asked = [];
  for (const provider of ['hybrid', 'live']) {
    const r = await planEdits('把電視櫃往右推', living, { provider, fetchImpl: model({ commands: [{ op: 'move', target: 'sideboard', dx: 50 }], unknown: [] }, asked) });
    assert.equal(r.commands.length, 0, provider);
  }
  assert.equal(asked.length, 0, 'the model is not asked');
  const undo = await planEdits('把剛剛那個改回來', living, { provider: 'hybrid', fetchImpl: model({ commands: [{ op: 'restore', target: 'rug' }], unknown: [] }, asked) });
  assert.equal(undo.commands.length, 0);
  assert.match(undo.unknown[0].reason, /復原上一步/);
});

test('model edits the sentence did not ask for are dropped; names tolerate one wrong character', () => {
  const extra = normalizeModelPlan({ commands: [{ op: 'remove', target: 'rug' }, { op: 'move', target: 'sofa', dx: 30 }, { op: 'material', target: 'floor', material: '胡桃木' }], unknown: [] }, living, '地毯先收起來');
  assert.deepEqual(extra.commands.map((c) => [c.op, c.target]), [['remove', 'rug']]);
  const typo = normalizeModelPlan({ commands: [{ op: 'material', target: 'wall', material: '灰錄' }], unknown: [] }, living, '牆壁換成灰錄色').commands;
  assert.deepEqual(typo.map((c) => [c.target, c.material]), [['wall:all', 'wall/灰綠']]);
  assert.equal(validate(living, typo[0]).ok, true);
  assert.deepEqual(plan('牆壁換成灰錄色').commands.map(strip), [{ op: 'material', target: 'wall:all', material: 'wall/灰綠' }], 'the rules use the same name matching');
  const copied = normalizeModelPlan({ commands: [{ op: 'material', target: 'wall:north/west/east/south/all', material: '灰綠' }], unknown: [] }, living, '牆壁換成灰綠');
  assert.deepEqual(copied.commands.map((c) => c.target), ['wall:all'], 'a list of sides copied from the brief means every wall');
});

test('the room brief says where each wall is and what stands against it; the rules do not parse described walls', () => {
  const { walls } = roomBrief(living, '沙發後面那面牆換橄欖綠');
  assert.match(walls['wall:north'], /有窗戶/);
  assert.match(walls['wall:east'], /有門/);
  assert.match(walls['wall:west'], /沙發（背靠這面牆）/);
  for (const t of ['沙發後面那面牆換橄欖綠', '窗戶那面牆改成清水模', '門那面牆換奶茶色']) {
    const r = plan(t);
    assert.equal(r.commands.length, 0, t);
    assert.ok(r.unknown.length, `${t}: left to the model`);
  }
  assert.deepEqual(plan('右邊那面牆刷成霧藍，其他牆不要動').commands.map(strip), [{ op: 'material', target: 'wall:east', material: 'wall/霧藍' }], 'sides by name still work');
  assert.deepEqual(plan('左牆跟右牆換奶茶色，前面那面不用').commands.map((c) => c.target), ['wall:west', 'wall:east']);
});

test('negation fixes in the rules: 「不要」 is not removal, a kept piece gets no edit, facing is not guessed', async () => {
  const nordic = plan('整間改北歐風，可是沙發不要換').commands.map(strip);
  assert.deepEqual(nordic.find((c) => c.op === 'style'), { op: 'style', style: '日光北歐', mode: 'untouched' });
  assert.ok(!nordic.some((c) => c.op === 'remove'));
  assert.equal(plan('單椅轉過來對著沙發').commands.length, 0, 'no piece is turned by a guess');
  // after a negation word the rules' reading is not sent; the model's answer is used as it is
  const asked = [];
  await planEdits('地毯先拿掉，不過立燈留著', living, { provider: 'hybrid', fetchImpl: model({ commands: [{ op: 'remove', target: 'rug' }], unknown: [] }, asked) });
  assert.equal(asked[0].handled, undefined);
  // shared on the model path too: a kept piece gets no edit (a new style keeps its material), one style per sentence
  const kept = await planEdits('整間改北歐風，可是沙發不要換', living, { provider: 'hybrid', fetchImpl: model({ commands: [{ op: 'style', style: '日光北歐', mode: 'all' }, { op: 'style', style: '日式北歐', mode: 'all' }, { op: 'remove', target: 'sofa' }], unknown: [] }) });
  assert.ok(!kept.commands.some((c) => c.op === 'remove'));
  assert.deepEqual(kept.commands.filter((c) => c.op === 'style').map((c) => [c.style, c.mode]), [['日光北歐', 'untouched']]);
  assert.ok(kept.commands.some((c) => c.op === 'material' && c.target === 'sofa'));
});
