// Round 4: reading the whole sentence (missing things, negation and keeping, remove / brightness / facing words,
// one-character typos, walls by what stands against them) on both the rules and the model path.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from './catalog-env.mjs';
import { roomLayout } from '../lib/layout.js';
import { emptyRoomState, setCatalog, validate } from '../lib/edit-commands.js';
import { mockPlan, normalizeModelPlan, planEdits } from '../lib/edit-ai.js';

const { cat } = loadCatalog();
before(() => setCatalog(cat));
const living = { w: 5, d: 4.2, h: 2.8, space: '客廳', edits: emptyRoomState(), baseStyle: '無印日式' };
const strip = ({ said, via, ...c }) => c;
const plan = (t) => mockPlan(t, living);
const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };
const colorOf = (id) => { const [l, n] = id.split('/'); return { wall: cat.WALLS, floor: cat.FLOORS }[l].find((o) => o.n === n).c; };
const model = (reply, asked = []) => async (_url, init) => { asked.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ ...reply, provider: 'ollama:test' }) }; };

test('a thing the room does not have is never replaced by the nearest piece, on either path', async () => {
  const tv = plan('把電視櫃往右推');
  assert.equal(tv.commands.length, 0);
  assert.match(tv.unknown[0].reason, /房間裡沒有電視櫃，你是指窗下低櫃嗎？/);
  assert.equal(tv.choices[0].options[0].cmd.target, 'sideboard', 'the nearest piece is offered, not applied');
  for (const t of ['幫我把流理台移到另一邊', '餐桌上面加一盞吊燈']) assert.equal(plan(t).commands.length, 0, t);
  // the model is not asked, and an edit it would make on the nearest piece cannot appear
  const asked = [];
  for (const provider of ['hybrid', 'live']) {
    const r = await planEdits('把電視櫃往右推', living, { provider, fetchImpl: model({ commands: [{ op: 'move', target: 'sideboard', dx: 50 }], unknown: [] }, asked) });
    assert.equal(r.commands.length, 0, provider);
  }
  assert.equal(asked.length, 0);
  // undo is a button, not an edit
  const undo = await planEdits('把剛剛那個改回來', living, { provider: 'hybrid', fetchImpl: model({ commands: [{ op: 'restore', target: 'rug' }], unknown: [] }, asked) });
  assert.equal(undo.commands.length, 0);
  assert.match(undo.unknown[0].reason, /復原上一步/);
  // a piece the room has is still fine, and adding something new is not 「missing」
  assert.equal(plan('沙發旁邊再加一張小邊桌').commands[0].op, 'add');
});

test('negation: 「不要」 is not removal, 「X 不要換」 keeps X, and the rules\' reading is not passed on', async () => {
  assert.deepEqual(plan('右邊那面牆刷成霧藍，其他牆不要動').commands.map(strip), [{ op: 'material', target: 'wall:east', material: 'wall/霧藍' }]);
  const nordic = plan('整間改北歐風，可是沙發不要換').commands.map(strip);
  assert.deepEqual(nordic.find((c) => c.op === 'style'), { op: 'style', style: '日光北歐', mode: 'untouched' });
  assert.ok(nordic.some((c) => c.op === 'material' && c.target === 'sofa'), 'the sofa keeps its material');
  assert.ok(!nordic.some((c) => c.op === 'remove'));
  assert.deepEqual(plan('地毯先收起來，不過立燈留著').commands.map(strip), [{ op: 'remove', target: 'rug' }]);
  const asked = [];
  await planEdits('地毯先收起來，不過立燈留著', living, { provider: 'hybrid', fetchImpl: model({ commands: [{ op: 'remove', target: 'rug' }], unknown: [] }, asked) });
  assert.equal(asked[0].handled, undefined);
  // the model path keeps protected pieces too
  const kept = normalizeModelPlan({ commands: [{ op: 'style', style: '日光北歐', mode: 'all' }, { op: 'remove', target: 'sofa' }], unknown: [] }, living, '整間改北歐風，可是沙發不要換');
  assert.ok(!kept.commands.some((c) => c.op === 'remove'));
  assert.equal(kept.commands.find((c) => c.op === 'style').mode, 'untouched');
});

test('remove words, brightness and facing', () => {
  assert.deepEqual(plan('我不喜歡那盆植物').commands.map(strip), [{ op: 'remove', target: 'plant' }]);
  const bright = plan('感覺太暗了，牆跟地板都亮一點').commands.map(strip);
  assert.deepEqual(bright.map((c) => c.target).sort(), ['floor', 'wall:all']);
  assert.ok(lum(colorOf(bright.find((c) => c.target === 'wall:all').material)) > lum('#efe9dd'));
  assert.ok(lum(colorOf(bright.find((c) => c.target === 'floor').material)) > lum('#d9bf93'));
  const dark = plan('地板暗一點').commands.map(strip);
  assert.deepEqual(dark.map((c) => c.target), ['floor']);
  assert.ok(lum(colorOf(dark[0].material)) < lum('#d9bf93'));
  const face = plan('單椅轉過來對著沙發').commands.map(strip);
  assert.equal(face.length, 1);
  assert.equal(face[0].target, 'chair');
  assert.ok(Math.abs(face[0].ry) < Math.PI / 6, 'the armchair already faces the sofa, so the turn is small');
  for (const c of [...bright, ...dark, ...face]) assert.equal(validate(living, c).ok, true, JSON.stringify(c));
});

test('one-character typos, walls by position, and model edits the sentence did not ask for', () => {
  assert.deepEqual(plan('牆壁換成灰錄色').commands.map(strip), [{ op: 'material', target: 'wall:all', material: 'wall/灰綠' }]);
  const typo = normalizeModelPlan({ commands: [{ op: 'material', target: 'wall', material: '灰錄' }], unknown: [] }, living, '牆壁換成灰錄色').commands;
  assert.deepEqual(typo.map((c) => c.material), ['wall/灰綠']);
  assert.equal(validate(living, typo[0]).ok, true);
  assert.deepEqual(plan('沙發後面那面牆換橄欖綠').commands.map((c) => c.target), ['wall:west']);
  assert.deepEqual(plan('窗戶那面牆改成清水模').commands.map((c) => c.target), ['wall:north']);
  assert.deepEqual(plan('門那面牆換奶茶色').commands.map((c) => c.target), ['wall:east']);
  assert.deepEqual(plan('左牆跟右牆換奶茶色，前面那面不用').commands.map((c) => c.target), ['wall:west', 'wall:east']);
  // the model adds things nobody asked for: dropped
  const extra = normalizeModelPlan({ commands: [{ op: 'remove', target: 'rug' }, { op: 'move', target: 'sofa', dx: 30 }, { op: 'material', target: 'floor', material: '胡桃木' }], unknown: [] }, living, '地毯先收起來');
  assert.deepEqual(extra.commands.map((c) => [c.op, c.target]), [['remove', 'rug']]);
  // the sentence's own material word beats the model's
  const door = normalizeModelPlan({ commands: [{ op: 'material', target: 'cabinet:door', material: '白橡木皮' }], unknown: [] }, living, '系統櫃的門板換深一點的木頭');
  assert.equal(door.commands[0].material, 'door/胡桃木皮');
  // several options share the word: a choice, not a guess
  const leather = plan('沙發換成皮的');
  assert.equal(leather.commands.length, 0);
  assert.deepEqual(leather.choices[0].options.map((o) => o.cmd.material).sort(), ['sofa/切斯特皮', 'sofa/雕花皮革']);
  // 「沙發旁邊」 places the new side table next to the sofa
  const side = plan('沙發旁邊再加一張小邊桌').commands[0];
  const s = roomLayout(living).layout.sofa;
  assert.ok(Math.hypot(Math.max(0, Math.abs(side.x - s.x) - s.sx / 2), Math.max(0, Math.abs(side.z - s.z) - s.sz / 2)) <= 1);
});

test('hybrid merge: one style per sentence, explicit numbers from the rules win, adds stay by their anchor, homophone typos', async () => {
  const twice = await planEdits('改成日式但保留沙發', living, { provider: 'hybrid', fetchImpl: model({ commands: [{ op: 'style', style: '無印日式', mode: 'untouched' }, { op: 'style', style: '無印日式', mode: 'untouched' }], unknown: [] }) });
  assert.equal(twice.commands.filter((c) => c.op === 'style').length, 1);
  const s = roomLayout(living).layout.sofa;
  const back = await planEdits('沙發往後移20公分然後牆壁換成灰綠', living, { provider: 'hybrid', fetchImpl: model({ commands: [{ op: 'move', target: 'sofa', dz: 20 }, { op: 'material', target: 'wall', material: '灰綠' }], unknown: [] }) });
  const move = back.commands.find((c) => c.op === 'move');
  assert.ok(Math.abs(move.z - (s.z - 0.2)) < 1e-6, 'the rules\' 20 cm towards the window, not the model\'s');
  const side = await planEdits('沙發旁邊再加一張小邊桌', living, { provider: 'hybrid', fetchImpl: model({ commands: [{ op: 'add', item: 'sidetable', place: '窗邊' }], unknown: [] }) });
  const p = side.commands[0];
  assert.ok(Math.hypot(Math.max(0, Math.abs(p.x - s.x) - s.sx / 2), Math.max(0, Math.abs(p.z - s.z) - s.sz / 2)) <= 1);
  assert.deepEqual(plan('地版換成深一點的木頭').commands.map(strip), [{ op: 'material', target: 'floor', material: 'floor/胡桃木' }]);
  assert.deepEqual(plan('窗戶那面牆改成清水模').commands.map((c) => c.target), ['wall:north'], 'real words are not 「corrected」');
});
