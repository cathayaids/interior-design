// Round 4: whole-sentence guards. A = shared guards every provider passes (missing things, undo, the sentence filter,
// typo-tolerant names, wall facts in the room brief). B = the small-model profile (profile 'small' / OLLAMA_PROFILE=small),
// which a strong model switches off.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from './catalog-env.mjs';
import { roomLayout } from '../lib/layout.js';
import { emptyRoomState, setCatalog, validate } from '../lib/edit-commands.js';
import { mockPlan, normalizeModelPlan, planEdits, roomBrief } from '../lib/edit-ai.js';

const { cat } = loadCatalog();
before(() => setCatalog(cat));
const living = { w: 5, d: 4.2, h: 2.8, space: '客廳', edits: emptyRoomState(), baseStyle: '無印日式' };
const strip = ({ said, via, ...c }) => c;
const plan = (t) => mockPlan(t, living);
const small = (t) => mockPlan(t, living, { small: true });
const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };
const colorOf = (id) => { const [l, n] = id.split('/'); return { wall: cat.WALLS, floor: cat.FLOORS }[l].find((o) => o.n === n).c; };
const model = (reply, asked = []) => async (_url, init) => { asked.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ ...reply, provider: 'ollama:test' }) }; };
const sofa = () => roomLayout(living).layout.sofa;
const gapTo = (p, s) => Math.hypot(Math.max(0, Math.abs(p.x - s.x) - s.sx / 2), Math.max(0, Math.abs(p.z - s.z) - s.sz / 2));

/* ---------- A: shared guards ---------- */

test('A: a thing the room does not have is never replaced by the nearest piece, for every provider and profile', async () => {
  const tv = plan('把電視櫃往右推');
  assert.equal(tv.commands.length, 0);
  assert.match(tv.unknown[0].reason, /房間裡沒有電視櫃，你是指窗下低櫃嗎？/);
  assert.equal(tv.choices[0].options[0].cmd.target, 'sideboard', 'the nearest piece is offered, not applied');
  for (const t of ['幫我把流理台移到另一邊', '餐桌上面加一盞吊燈']) assert.equal(plan(t).commands.length, 0, t);
  const asked = [];
  for (const provider of ['hybrid', 'live']) for (const profile of ['standard', 'small']) {
    const r = await planEdits('把電視櫃往右推', living, { provider, profile, fetchImpl: model({ commands: [{ op: 'move', target: 'sideboard', dx: 50 }], unknown: [] }, asked) });
    assert.equal(r.commands.length, 0, `${provider} ${profile}`);
  }
  assert.equal(asked.length, 0, 'the model is not asked');
  const undo = await planEdits('把剛剛那個改回來', living, { provider: 'hybrid', fetchImpl: model({ commands: [{ op: 'restore', target: 'rug' }], unknown: [] }, asked) });
  assert.equal(undo.commands.length, 0);
  assert.match(undo.unknown[0].reason, /復原上一步/);
});

test('A: model edits the sentence did not ask for are dropped; names tolerate one wrong character', () => {
  const extra = normalizeModelPlan({ commands: [{ op: 'remove', target: 'rug' }, { op: 'move', target: 'sofa', dx: 30 }, { op: 'material', target: 'floor', material: '胡桃木' }], unknown: [] }, living, '地毯先收起來');
  assert.deepEqual(extra.commands.map((c) => [c.op, c.target]), [['remove', 'rug']]);
  const typo = normalizeModelPlan({ commands: [{ op: 'material', target: 'wall', material: '灰錄' }], unknown: [] }, living, '牆壁換成灰錄色').commands;
  assert.deepEqual(typo.map((c) => [c.target, c.material]), [['wall:all', 'wall/灰綠']]);
  assert.equal(validate(living, typo[0]).ok, true);
  assert.deepEqual(plan('牆壁換成灰錄色').commands.map(strip), [{ op: 'material', target: 'wall:all', material: 'wall/灰綠' }], 'the rules use the same name matching');
  const copied = normalizeModelPlan({ commands: [{ op: 'material', target: 'wall:north/west/east/south/all', material: '灰綠' }], unknown: [] }, living, '牆壁換成灰綠');
  assert.deepEqual(copied.commands.map((c) => c.target), ['wall:all'], 'a list of sides copied from the brief means every wall');
});

test('A: the room brief says where each wall is and what stands against it; the rules do not parse described walls', () => {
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

test('A: negation fixes in the rules: 「不要」 is not removal, a kept piece gets no edit, facing is not guessed', async () => {
  const nordic = plan('整間改北歐風，可是沙發不要換').commands.map(strip);
  assert.deepEqual(nordic.find((c) => c.op === 'style'), { op: 'style', style: '日光北歐', mode: 'untouched' });
  assert.ok(!nordic.some((c) => c.op === 'remove'));
  assert.equal(plan('單椅轉過來對著沙發').commands.length, 0, 'no piece is turned by a guess');
  // standard profile: no rules' reading is sent, and the model's answer is used as it is
  const asked = [];
  const r = await planEdits('左邊的牆換成灰綠色', living, { provider: 'hybrid', fetchImpl: model({ commands: [{ op: 'material', target: 'wall:north', material: '灰綠' }], unknown: [] }, asked) });
  assert.equal(asked[0].handled, undefined);
  assert.deepEqual(r.commands.map((c) => [c.target, c.via]), [['wall:north', 'model']], 'standard: no rule overrides the model');
  assert.equal(r.conflicts.length, 1);
  // shared on the model path too: a kept piece gets no edit (a new style keeps its material), one style per sentence
  const kept = await planEdits('整間改北歐風，可是沙發不要換', living, { provider: 'hybrid', fetchImpl: model({ commands: [{ op: 'style', style: '日光北歐', mode: 'all' }, { op: 'style', style: '日式北歐', mode: 'all' }, { op: 'remove', target: 'sofa' }], unknown: [] }) });
  assert.ok(!kept.commands.some((c) => c.op === 'remove'));
  assert.deepEqual(kept.commands.filter((c) => c.op === 'style').map((c) => [c.style, c.mode]), [['日光北歐', 'untouched']]);
  assert.ok(kept.commands.some((c) => c.op === 'material' && c.target === 'sofa'));
});

/* ---------- B: small-model profile ---------- */

test('B: colloquial helpers exist only in the small profile', () => {
  assert.equal(plan('我不喜歡那盆植物').commands.length, 0);
  assert.deepEqual(small('我不喜歡那盆植物').commands.map(strip), [{ op: 'remove', target: 'plant' }]);
  assert.deepEqual(small('地毯先收起來，不過立燈留著').commands.map(strip), [{ op: 'remove', target: 'rug' }]);
  const bright = small('感覺太暗了，牆跟地板都亮一點').commands.map(strip);
  assert.deepEqual(bright.map((c) => c.target).sort(), ['floor', 'wall:all']);
  assert.ok(lum(colorOf(bright.find((c) => c.target === 'wall:all').material)) > lum('#efe9dd'));
  assert.ok(lum(colorOf(bright.find((c) => c.target === 'floor').material)) > lum('#d9bf93'));
  const face = small('單椅轉過來對著沙發').commands.map(strip);
  assert.equal(face.length, 1);
  assert.ok(Math.abs(face[0].ry) < Math.PI / 6);
  const leather = small('沙發換成皮的');
  assert.deepEqual(leather.choices[0].options.map((o) => o.cmd.material).sort(), ['sofa/切斯特皮', 'sofa/雕花皮革']);
  assert.deepEqual(small('地版換成深一點的木頭').commands.map(strip), [{ op: 'material', target: 'floor', material: 'floor/胡桃木' }]);
  assert.ok(gapTo(small('沙發旁邊再加一張小邊桌').commands[0], sofa()) <= 1);
  // walls described by what is near them are worked out only in the small profile
  assert.deepEqual(small('沙發後面那面牆換橄欖綠').commands.map((c) => c.target), ['wall:west']);
  assert.deepEqual(small('窗戶那面牆改成清水模').commands.map((c) => c.target), ['wall:north']);
  assert.deepEqual(small('門那面牆換奶茶色').commands.map((c) => c.target), ['wall:east']);
  for (const c of [...bright, ...face]) assert.equal(validate(living, c).ok, true, JSON.stringify(c));
});

test('B: in the small profile the rules correct the model', async () => {
  const asked = [];
  await planEdits('左邊的牆換成灰綠色', living, { provider: 'hybrid', profile: 'small', fetchImpl: model({ commands: [{ op: 'material', target: 'wall:west', material: '灰綠' }], unknown: [] }, asked) });
  assert.deepEqual(asked[0].handled, ['左牆換成灰綠'], 'the rules\' reading as context');
  await planEdits('地毯先拿掉，不過立燈留著', living, { provider: 'hybrid', profile: 'small', fetchImpl: model({ commands: [{ op: 'remove', target: 'rug' }], unknown: [] }, asked) });
  assert.equal(asked.at(-1).handled, undefined, 'not after a negation word');
  const wall = await planEdits('左邊的牆換成灰綠色', living, { provider: 'hybrid', profile: 'small', fetchImpl: model({ commands: [{ op: 'material', target: 'wall:north', material: '灰綠' }], unknown: [] }) });
  assert.deepEqual(wall.commands.map((c) => c.target), ['wall:west']);
  const behind = await planEdits('沙發後面那面牆換橄欖綠', living, { provider: 'hybrid', profile: 'small', fetchImpl: model({ commands: [{ op: 'material', target: 'wall:south', material: '橄欖綠' }], unknown: [] }) });
  assert.deepEqual(behind.commands.map((c) => c.target), ['wall:west']);
  const kept = await planEdits('整間改北歐風，可是沙發不要換', living, { provider: 'hybrid', profile: 'small', fetchImpl: model({ commands: [{ op: 'style', style: '日光北歐', mode: 'all' }, { op: 'remove', target: 'sofa' }], unknown: [] }) });
  assert.ok(!kept.commands.some((c) => c.op === 'remove'));
  assert.equal(kept.commands.find((c) => c.op === 'style').mode, 'untouched');
  const twice = await planEdits('改成日式但保留沙發', living, { provider: 'hybrid', profile: 'small', fetchImpl: model({ commands: [{ op: 'style', style: '無印日式', mode: 'untouched' }, { op: 'style', style: '無印日式', mode: 'untouched' }], unknown: [] }) });
  assert.equal(twice.commands.filter((c) => c.op === 'style').length, 1);
  const back = await planEdits('沙發往後移20公分然後牆壁換成灰綠', living, { provider: 'hybrid', profile: 'small', fetchImpl: model({ commands: [{ op: 'move', target: 'sofa', dz: 20 }, { op: 'material', target: 'wall', material: '灰綠' }], unknown: [] }) });
  assert.ok(Math.abs(back.commands.find((c) => c.op === 'move').z - (sofa().z - 0.2)) < 1e-6);
  const chair = roomLayout(living).layout.chair;
  const about = await planEdits('單人椅子往右邊挪一點點，大概 30cm', living, { provider: 'hybrid', profile: 'small', fetchImpl: model({ commands: [{ op: 'move', target: 'chair', dx: 30 }], unknown: [] }) });
  assert.ok(Math.abs(about.commands[0].x - (chair.x + 0.3)) < 1e-6, 'the rules did not read all of it, so the model\'s 30 cm is used');
  const side = await planEdits('沙發旁邊再加一張小邊桌', living, { provider: 'hybrid', profile: 'small', fetchImpl: model({ commands: [{ op: 'add', item: 'sidetable', place: '窗邊' }], unknown: [] }) });
  assert.ok(gapTo(side.commands[0], sofa()) <= 1);
  const door = normalizeModelPlan({ commands: [{ op: 'material', target: 'cabinet:door', material: '白橡木皮' }], unknown: [] }, living, '系統櫃的門板換深一點的木頭', { small: true });
  assert.equal(door.commands[0].material, 'door/胡桃木皮');
  const silent = await planEdits('改成日式但保留沙發', living, { provider: 'hybrid', profile: 'small', fetchImpl: model({ commands: [], explanation: '', unknown: [] }) });
  assert.ok(silent.commands.some((c) => c.op === 'style' && c.via === 'rule'));
});
