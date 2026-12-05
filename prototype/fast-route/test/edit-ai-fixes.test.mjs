// AD-017: five general guards for any model (no model-specific patches).
//   1. sentences placed by reference (「門那一面」「窗那邊」「X 旁邊／後面」) go to the model, the rules do not guess them
//   2. the sentence filter matches normalised names with one wrong character (沙法 → 沙發)
//   3. a move without a position (x / z null, a place word that gives none) is reported, never 「stay where it is」
//   4. the room brief lists every surface's current material and every piece and light (the pendant too), and does not
//      depend on the sentence (prompt caching)
//   5. add accepts near: <piece key>; the spot beside it is computed by the program
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from './catalog-env.mjs';
import { apply, emptyRoomState, findPiece, setCatalog, validate } from '../lib/edit-commands.js';
import { DEFER_WORDS, mockPlan, nearSpot, normalizeModelPlan, planEdits, roomBrief } from '../lib/edit-ai.js';
import { roomLayout } from '../lib/layout.js';
import { SURFACES } from '../lib/style-library.js';
import { EDIT_SCHEMA, EDIT_SCHEMA_STRICT, messagesFor } from '../../../api/edit-room.js';

const { cat } = loadCatalog();
before(() => setCatalog(cat));
const living = (edits = emptyRoomState()) => ({ w: 5, d: 4.2, h: 2.8, space: '客廳', edits, baseStyle: '無印日式' });
const strip = ({ said, via, ...c }) => c;
const model = (reply, asked = []) => async (_url, init) => { asked.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ unknown: [], ...reply, provider: 'ollama:test' }) }; };
const norm = (commands, text, room = living()) => normalizeModelPlan({ commands, unknown: [] }, room, text);

test('1. sentences placed by reference go to the model in hybrid mode; explicit commands stay in the fast lane', async () => {
  const referenced = ['門那一面的牆刷成米白', '窗那邊的牆換霧藍', '靠門這側的牆換奶茶色', '盆栽挪到門口那邊', '邊几放到沙發另一頭',
    '沙發旁邊加一盆盆栽', '單椅往茶几靠近一點', '茶几附近放一盞立燈', '盆栽放到沙發和單椅之間'];
  for (const text of referenced) {
    assert.ok(DEFER_WORDS.test(text), text);
    const asked = [];
    await planEdits(text, living(), { provider: 'hybrid', fetchImpl: model({ commands: [] }, asked) });
    assert.equal(asked.length, 1, `the model reads 「${text}」`);
  }
  for (const text of ['拿掉地毯', '茶几轉 90 度', '地板換水磨石', '整間換成工業風', '沙發往窗邊移 50 公分']) {
    const asked = [];
    await planEdits(text, living(), { provider: 'hybrid', fetchImpl: model({ commands: [] }, asked) });
    assert.equal(asked.length, 0, `the rules answer 「${text}」`);
  }
  // the rules alone do not turn 「X 那一面的牆」 into every wall
  for (const text of ['門那一面的牆刷成米白', '窗那邊的牆換霧藍']) {
    const plan = mockPlan(text, living());
    assert.deepEqual(plan.commands, [], text);
    assert.match(plan.unknown[0].reason, /哪一面牆/);
  }
});

test('2. the sentence filter matches names with one wrong character, never a different known piece', () => {
  // The living room's sofa has its own two fabrics (AD-040): 霧灰布 is one of them; 淺灰布 (the library's) is not.
  const sofa = norm([{ op: 'material', target: 'sofa', material: '霧灰布' }], '沙法換成霧灰布').commands;
  assert.deepEqual(sofa.map(strip), [{ op: 'material', target: 'sofa', material: 'fog' }]);
  assert.equal(validate(living(), sofa[0]).ok, true);
  assert.deepEqual(norm([{ op: 'move', target: 'table', dx: 40 }], '茶己往右移 40 公分').commands.map((c) => c.target), ['table'], '茶己 → 茶几');
  assert.deepEqual(norm([{ op: 'remove', target: 'rug' }], '地毬拿掉').commands.map((c) => c.target), ['rug'], 'full-width and typo');
  // 吊燈 is the pendant, not a typo of 立燈; 地毯 is not 地板
  assert.deepEqual(norm([{ op: 'move', target: 'lamp', dx: -50 }], '吊燈往左移 50 公分').commands, []);
  assert.deepEqual(norm([{ op: 'remove', target: 'rug' }], '地板拿掉').commands, []);
  // one-character names are never matched loosely
  const bedroom = { w: 4, d: 3.6, h: 2.8, space: '臥室', edits: emptyRoomState(), baseStyle: '無印日式' };
  assert.deepEqual(norm([{ op: 'move', target: 'bed', dx: 30 }], '窗往右移 30 公分', bedroom).commands, []);
});

test('3. a move without a position is reported, never turned into staying put', () => {
  for (const cmd of [{ op: 'move', target: 'plant' }, { op: 'move', target: 'plant', dx: null, dz: null, place: null }, { op: 'move', target: 'plant', x: null, z: null },
    { op: 'move', target: 'plant', dx: 0, dz: 0 }]) {
    const out = norm([cmd], '盆栽挪一下');
    assert.deepEqual(out.commands, [], JSON.stringify(cmd));
    assert.match(out.unknown[0].reason, /聽不出要移到哪裡/);
  }
  // round pieces (lamp, side table, plant) have no sx/sz of their own: a place word still gives a real position, so
  // validate answers with the real reason (they stand with the sofa) instead of 「移動需要位置」
  const room = living();
  const label = { plant: '盆栽', lamp: '立燈', sidetable: '邊几', chair: '單椅' };
  for (const [target, place] of [['plant', '門口'], ['lamp', '右邊'], ['sidetable', '窗邊'], ['plant', '靠牆'], ['chair', '門口']]) {
    const [c] = norm([{ op: 'move', target, place }], `${label[target]}移到${place}`, room).commands;
    assert.ok(c && Number.isFinite(c.x) && Number.isFinite(c.z), `${target} → ${place}: ${JSON.stringify(c)}`);
    const v = validate(room, c);
    if (target === 'chair') assert.equal(v.ok, true, v.reason);
    else assert.match(v.reason, /不能移動/, `${target} → ${place}`);
  }
  const rules = mockPlan('盆栽放到門口', room).commands.map(strip);
  assert.equal(rules.length, 1);
  assert.ok(Number.isFinite(rules[0].x) && Number.isFinite(rules[0].z), JSON.stringify(rules));
});

test('4. the room brief: every surface now, every piece and light (the pendant too), the same for every sentence', async () => {
  const brief = roomBrief(living());
  for (const t of SURFACES) assert.equal(typeof brief.current[t], 'string', t);
  assert.equal(brief.current.floor, '淺橡木');
  assert.equal(brief.current.pendant, '和紙吊燈');
  assert.deepEqual(brief.lights.map((l) => [l.key, l.label]), [['pendant', '吊燈']]);
  assert.ok(brief.surfaces.pendant.includes('黃銅吊燈'));
  assert.deepEqual(brief.items.map((i) => i.key), ['sofa', 'chair', 'table', 'sideboard', 'rug', 'lamp', 'sidetable', 'plant']);
  assert.equal(brief.items.find((i) => i.key === 'table').variant, 0);
  // edits show up: a library wall, a phase-1 floor finish, a custom colour, a variant and a piece material
  let edits = emptyRoomState();
  for (const c of [{ op: 'material', target: 'wall:west', material: 'wall/清水模' }, { op: 'material', target: 'floor', material: 'dark' },
    { op: 'material', target: 'ceiling', color: '#123456' }, { op: 'swap', target: 'table', variant: 1 }, { op: 'material', target: 'chair', material: 'green' }]) edits = apply(edits, c, living(edits));
  const after = roomBrief(living(edits));
  assert.deepEqual([after.current['wall:west'], after.current['wall:east'], after.current.floor, after.current.ceiling], ['清水模', '暖白', '深色木地板', '自訂顏色 #123456']);
  assert.equal(after.items.find((i) => i.key === 'table').variant, 1);
  assert.equal(after.items.find((i) => i.key === 'chair').material, '墨綠絨布');
  // not shaped by the sentence: the same brief, and so the same system message, for any sentence about this room
  const asked = [];
  for (const text of ['沙發旁邊加一盆盆栽', '門那一面的牆刷成米白', '吊燈換成黃銅吊燈']) await planEdits(text, living(), { provider: 'live', fetchImpl: model({ commands: [] }, asked) });
  assert.equal(new Set(asked.map((a) => JSON.stringify(a.room))).size, 1);
  assert.equal(new Set(asked.map((a) => messagesFor(a.text, a.room)[0].content)).size, 1, 'the system message is byte-identical');
  assert.ok(JSON.stringify(brief).length < 16 * 1024, 'within ROOM_MAX_BYTES');
  // the pendant's look by its brief key
  const [pendant] = norm([{ op: 'material', target: 'pendant', material: '黃銅吊燈' }], '吊燈換成黃銅吊燈').commands;
  assert.deepEqual(strip(pendant), { op: 'material', target: 'lamp', material: 'lamp/黃銅吊燈' });
  assert.equal(validate(living(), pendant).ok, true);
  assert.deepEqual(mockPlan('吊燈換一盞', living()).commands, [], 'the rules do not pick the current pendant again');
});

test('5. add near a piece: the program computes the spot beside it', () => {
  const room = living(), geometry = roomLayout(room);
  const chair = findPiece(geometry.layout, 'chair');
  const [lamp] = norm([{ op: 'add', item: 'lamp', near: 'chair' }], '單椅旁邊加一盞立燈').commands;
  assert.ok(Number.isFinite(lamp.x) && Number.isFinite(lamp.z));
  assert.ok(Math.hypot(lamp.x - chair.x, lamp.z - chair.z) < 1.2, `next to the chair: ${JSON.stringify(lamp)} vs ${JSON.stringify(chair)}`);
  assert.equal(validate(room, lamp).ok, true);
  const [plant] = norm([{ op: 'add', item: 'plant', near: '沙發' }], '沙發旁邊放一盆盆栽').commands;
  assert.equal(validate(room, plant).ok, true, 'a name works as well as a key');
  assert.match(norm([{ op: 'add', item: 'lamp', near: 'piano' }], '鋼琴旁邊加立燈').unknown[0].reason, /找不到「piano」/);
  // the rules do the same for 「X 旁邊加…」
  const rules = mockPlan('單椅旁邊再加一盞立燈', room).commands.map(strip);
  assert.deepEqual(rules, [{ op: 'add', item: 'lamp', x: lamp.x, z: lamp.z }]);
  assert.equal(nearSpot(geometry, 'bed', 0.4, 0.4), null, 'no such piece in a living room');
  // the schema offers near on add (strict: nullable)
  const add = (s) => s.properties.commands.items.anyOf.find((o) => o.properties.op.enum[0] === 'add');
  assert.deepEqual(add(EDIT_SCHEMA).properties.near, { type: 'string' });
  assert.deepEqual(add(EDIT_SCHEMA_STRICT).properties.near.type, ['string', 'null']);
});
