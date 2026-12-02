import assert from 'node:assert/strict';
import test from 'node:test';
import { checkHome, roomGeometry, signedArea } from '../lib/home-model.js';
import { isWholeHomeBrief, wholeHomeFromBrief } from '../lib/whole-home-brief.js';

const brief = '我要設計整戶，客廳 4 × 3 公尺、書房 3 × 3 公尺、廚房 3 × 3 公尺，三間都連到同一條走道。';
const spaces = [
  { id: 'living', name: '客廳', kind: '客廳', w: '4', d: '3' },
  { id: 'study', name: '書房', kind: '書房', w: '3', d: '3', h: '2.9', window: '落地窗' },
  { id: 'kitchen', name: '廚房', kind: '廚房', w: '3', d: '3' },
];

test('整戶範圍由明確意圖或待設計的多房列表判定', () => {
  for (const input of [brief, '整戶', '我要改造整個家', '我想規劃兩間臥室', '我想規劃兩房一廳', '幫我規劃客廳、書房和廚房', '三房兩廳', '我要三房兩廳，還有一間衛浴']) {
    assert.equal(isWholeHomeBrief(input), true, input);
  }
  for (const input of [
    '想佈置書房，客廳的燈先不要換', '我家客廳旁有書房但只想規劃客廳',
    '我家整戶有四間房，只想改造書房', '不要整戶，只想設計臥室',
    '改造書房。廚房下次再說！', '想整理臥室', '目前不設計整戶', '三房兩廳的客廳想換沙發',
  ]) {
    assert.equal(isWholeHomeBrief(input), false, input);
  }
});

test('三間房共用走道，單房幾何與總圖取用同一組牆和開口', () => {
  const home = wholeHomeFromBrief(spaces, brief);
  const corridor = home.rooms.find(room => room.type === '走道');
  assert.deepEqual(home.rooms.slice(0, 3).map(room => room.id), ['living', 'study', 'kitchen']);
  assert.deepEqual(home.rooms.slice(0, 3).map(room => signedArea(room.polygon)), [12, 9, 9]);
  assert.equal(home.openings.length, 3);
  assert.ok(home.openings.every(opening => opening.kind === 'opening' && opening.door === null && opening.confidence === 'estimated'));
  const connections = home.openings.map(opening => home.walls.find(wall => wall.id === opening.wall));
  assert.deepEqual(connections.map(wall => [wall.left, wall.right]), spaces.map(space => [space.id, corridor.id]));
  for (const [index, space] of spaces.entries()) {
    assert.deepEqual(roomGeometry(home, space.id).shape.openings.map(opening => opening.id), [home.openings[index].id]);
  }
  assert.deepEqual(roomGeometry(home, corridor.id).shape.openings.map(opening => opening.id), home.openings.map(opening => opening.id));
  const studyKitchen = home.walls.filter(wall => [wall.left, wall.right].includes('study') && [wall.left, wall.right].includes('kitchen'));
  assert.equal(studyKitchen.length, 1);
  assert.ok(!home.openings.some(opening => opening.wall === studyKitchen[0].id));
  assert.equal(home.rooms[1].requestedWindow, '落地窗');
  assert.deepEqual(home.rooms[1].dimensions, { w: 'stated', d: 'stated', h: 'stated' });
  assert.deepEqual(corridor.dimensions, { w: 'estimated', d: 'estimated', h: 'estimated' });
  assert.equal(home.source.kind, 'brief');
  assert.equal(home.status, 'draft');
  assert.equal(home.north, null);
  assert.deepEqual(checkHome(home).errors, []);
});

test('走道尺寸與哪些空間相通分開採用；缺少資料時保持待確認', () => {
  const home = wholeHomeFromBrief(spaces, '設計整戶，走道寬 110 公分，書房接到走道。');
  const corridor = home.rooms.find(room => room.type === '走道');
  assert.equal(corridor.dimensions.d, 'stated');
  assert.equal(signedArea(corridor.polygon), 11);
  assert.deepEqual(home.openings.map(opening => home.walls.find(wall => wall.id === opening.wall)?.left), ['study']);
  const inverseWidth = wholeHomeFromBrief(spaces, '設計整戶，只有書房共用一點五公尺寬的走廊。');
  assert.equal(signedArea(inverseWidth.rooms.find(room => room.type === '走道').polygon), 15);
  assert.equal(inverseWidth.openings.length, 1);
  const noCorridor = wholeHomeFromBrief(spaces, '規劃整戶，書房與廚房，不要走道。');
  assert.equal(noCorridor.rooms.length, 3);
  assert.deepEqual(noCorridor.openings, []);
});

test('兩間同名房保留獨立 ID 與尺寸，空清單及無效識別不產生草案', () => {
  const bedrooms = [
    { id: 'p1', name: '臥室', kind: '臥室', w: 'invalid', d: '2', defaults: [3, 3.7] },
    { id: 'p2', name: '臥室', kind: '臥室', w: '5', d: '3', h: '12.1' },
  ];
  const home = wholeHomeFromBrief(bedrooms, '我想規劃兩間臥室');
  assert.deepEqual(home.rooms.map(room => room.id), ['p1', 'p2']);
  assert.deepEqual(home.rooms.map(room => signedArea(room.polygon)), [6, 15]);
  assert.equal(home.rooms[0].dimensions.w, 'estimated');
  assert.equal(home.rooms[1].dimensions.h, 'estimated');
  assert.deepEqual(checkHome(home).errors, []);
  assert.equal(wholeHomeFromBrief([], brief), null);
  assert.equal(wholeHomeFromBrief(spaces.slice(0, 1), brief), null);
  assert.equal(wholeHomeFromBrief([bedrooms[0], bedrooms[0]], brief), null);
  assert.equal(wholeHomeFromBrief(spaces, '只想設計書房'), null);
});
