import './three-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { snapToWalls, arrowStep, nextTurn, ownerOf, companionsOf, ghostPoses, diffPieces, STEP, WALL_SNAP, normAngle, snapAngle, degrees, rotateAbout, baseSize, RING_STEP } = await import('../lib/room3d.js');
const { pieceItems } = await import('../lib/scene.js');
const { roomLayout, ROOM } = await import('../lib/layout.js');

const living = (edits = {}) => roomLayout({ ...ROOM, space: '客廳', edits });
const bedroom = (edits = {}) => roomLayout({ w: 4.2, d: 3.8, h: 2.8, space: '臥室', edits });
const built = (g) => pieceItems(g);

test('拖到牆邊 12 公分內就貼牆；拖出房間會停在牆內；中間位置取到公分', () => {
  const room = { w: 5, d: 4.2 }, sofa = { sx: 0.96, sz: 2.3 };
  assert.deepEqual(snapToWalls({ x: -2.5 + 0.48 + WALL_SNAP - 0.01, z: 0.3333 }, sofa, room), { x: -2.02, z: 0.33 });
  assert.deepEqual(snapToWalls({ x: -9, z: 9 }, sofa, room), { x: -2.02, z: 2.1 - 1.15 });
  assert.deepEqual(snapToWalls({ x: 0.123456, z: -0.5 }, sofa, room), { x: 0.12, z: -0.5 });
});

test('方向鍵依鏡頭方向對到最接近的房間軸，每次 5 公分', () => {
  const fromViewA = { x: -0.69, z: -0.72 };             // camera at +x +z looking into the room
  assert.deepEqual(arrowStep('ArrowUp', fromViewA), { x: 0, z: -STEP });
  assert.deepEqual(arrowStep('ArrowDown', fromViewA), { x: 0, z: STEP });
  assert.deepEqual(arrowStep('ArrowRight', fromViewA), { x: STEP, z: 0 });
  assert.deepEqual(arrowStep('ArrowLeft', fromViewA), { x: -STEP, z: 0 });
  assert.deepEqual(arrowStep('ArrowUp', { x: -1, z: 0 }), { x: -STEP, z: 0 });
  assert.equal(arrowStep('a', fromViewA), null);
});

test('R 每次轉 90°，轉滿一圈回到 0', () => {
  assert.equal(nextTurn(0), Math.PI / 2);
  assert.equal(nextTurn(Math.PI), 3 * Math.PI / 2);
  assert.equal(nextTurn(3 * Math.PI / 2), 0);
  assert.equal(nextTurn(undefined), Math.PI / 2);
});

test('點到床頭櫃選到床、點到餐椅選到餐桌；沙發的立燈和邊几跟著沙發', () => {
  const dining = roomLayout({ w: 4, d: 3.6, h: 2.8, space: '餐廳' });
  assert.equal(ownerOf('nightA', bedroom().layout), 'nightA');   // bedside tables are picked on their own
  assert.equal(ownerOf('dchair:2', dining.layout), 'dtable');
  assert.equal(ownerOf('sofa', living().layout), 'sofa');
  assert.deepEqual(companionsOf('sofa', Object.keys(built(living()))), ['lamp', 'sidetable']);
  assert.deepEqual(companionsOf('dtable', Object.keys(built(dining))), ['dchair:0', 'dchair:1', 'dchair:2', 'dchair:3']);
});

test('影子位置：移動整組平移；旋轉時床頭櫃繞床中心轉', () => {
  const items = built(bedroom());
  const bed = items.bed;
  const moved = ghostPoses({ op: 'move', target: 'bed', x: bed.x + 0.3, z: bed.z - 0.1 }, items);
  assert.deepEqual(moved.map((p) => p.key), ['bed', 'nightA', 'nightB']);
  assert.ok(Math.abs(moved[1].x - (items.nightA.x + 0.3)) < 1e-9 && Math.abs(moved[1].z - (items.nightA.z - 0.1)) < 1e-9);
  const clamped = ghostPoses({ op: 'move', target: 'bed', x: 99, z: 0 }, items, { x: bed.x, z: bed.z });
  assert.equal(clamped[0].x, bed.x);
  const turned = ghostPoses({ op: 'rotate', target: 'bed', ry: Math.PI / 2 }, items, null, bedroom().room);
  assert.equal(turned[0].turn, Math.PI / 2);
  const free = ghostPoses({ op: 'rotate', target: 'bed', ry: Math.PI / 2 }, items);
  assert.ok(Math.abs(Math.hypot(free[1].x - bed.x, free[1].z - bed.z) - Math.hypot(items.nightA.x - bed.x, items.nightA.z - bed.z)) < 1e-9);
  // the rotated ghost matches what roomLayout itself does for the same command
  const after = built(bedroom({ rotations: { bed: Math.PI / 2 } }));
  for (const p of turned) assert.ok(Math.abs(p.x - after[p.key].x) < 1e-9 && Math.abs(p.z - after[p.key].z) < 1e-9, p.key);
  assert.equal(ghostPoses({ op: 'move', target: 'nope', x: 0, z: 0 }, items), null);
});

test('setLayout 比對：移動沙發只動有關的家具，不重建', () => {
  const before = living();
  const after = living({ positions: { sofa: { x: before.layout.sofa.x + 0.4, z: before.layout.sofa.z - 0.2 } } });
  const change = diffPieces(before, built(before), after);
  assert.equal(change.rebuild, false);
  assert.deepEqual(change.moved.sort(), ['art', 'lamp', 'sidetable', 'sofa']);
  assert.deepEqual(change.hidden, []);
});

test('setLayout 比對：轉床是轉場景裡的群組，不重建', () => {
  const before = bedroom();
  const change = diffPieces(before, built(before), bedroom({ rotations: { bed: Math.PI / 2 } }));
  assert.equal(change.rebuild, false);
  for (const key of ['bed', 'nightA', 'nightB']) assert.ok(change.moved.includes(key), key);
});

test('setLayout 比對：拿掉地毯是隱藏；加回來是顯示，都不重建', () => {
  const before = living();
  const removed = living({ removed: ['rug'] });
  const change = diffPieces(before, built(before), removed);
  assert.deepEqual(change, { rebuild: false, moved: [], hidden: ['rug'], shown: [] });
  const hidden = { ...built(before), rug: { ...built(before).rug, hidden: true } };
  const back = diffPieces(removed, hidden, living());
  assert.deepEqual(back, { rebuild: false, moved: [], hidden: [], shown: ['rug'] });
});

test('setLayout 比對：換尺寸、加新家具、房間尺寸變了才重建', () => {
  const before = living();
  assert.equal(diffPieces(before, built(before), living({ variants: { table: 2 } })).rebuild, true);
  assert.equal(diffPieces(before, built(before), living({ added: [{ id: '1', item: 'lamp', x: 1, z: 1, sx: 0.4, sz: 0.4, h: 1.6, label: '立燈' }] })).rebuild, true);
  assert.equal(diffPieces(before, built(before), roomLayout({ w: 5.4, d: 4.2, h: 2.8, space: '客廳' })).rebuild, true);
  assert.equal(diffPieces(before, built(before), living()).rebuild, false);
});

test('setLayout 比對：換成不同資料庫商品會重建對應模型', () => {
  const before = living();
  const placement = {...before.layout.sofa, height:0.78, rotationDegrees:90};
  const make = productId => roomLayout({...ROOM, space:'客廳', curatedItems:[{
    slotId:'sofa', productId, dimensionsMm:{width:2100,depth:920,height:780}, placement,
  }]});
  assert.equal(diffPieces(before, built(before), make('mock-sofa-01')).rebuild, true);
  const first = make('mock-sofa-01');
  assert.equal(diffPieces(first, built(first), make('mock-sofa-02')).rebuild, true);
});

const deg = (d) => d * Math.PI / 180;
test('旋轉環：預設每 15° 吸附，按住 Shift 自由；角度標示取整數度', () => {
  assert.equal(RING_STEP, deg(15));
  assert.ok(Math.abs(snapAngle(deg(37)) - deg(30)) < 1e-12);
  assert.ok(Math.abs(snapAngle(deg(38)) - deg(45)) < 1e-12);
  assert.ok(Math.abs(snapAngle(deg(37), true) - deg(37)) < 1e-12);
  assert.equal(snapAngle(deg(-7)), 0);
  assert.ok(Math.abs(snapAngle(deg(-10)) - deg(345)) < 1e-9);
  assert.equal(degrees(deg(359.6)), 0);
  assert.equal(degrees(deg(-90)), 270);
  assert.equal(normAngle(Math.PI * 2 - 1e-12), 0);
});

test('R 從任何角度都再轉 90°（30° → 120°），不會跳回 90° 的倍數', () => {
  assert.ok(Math.abs(nextTurn(deg(30)) - deg(120)) < 1e-12);
  assert.ok(Math.abs(nextTurn(deg(300)) - deg(30)) < 1e-12);
});

test('任意角度的影子：床頭櫃繞床中心轉 45°，和床距離不變；轉 90° 仍和 roomLayout 一致', () => {
  const items = built(bedroom()), bed = items.bed;
  const poses = ghostPoses({ op: 'rotate', target: 'bed', ry: deg(45) }, items);
  const night = poses.find((p) => p.key === 'nightA');
  const was = Math.hypot(items.nightA.x - bed.x, items.nightA.z - bed.z), now = Math.hypot(night.x - bed.x, night.z - bed.z);
  assert.ok(Math.abs(was - now) < 1e-9);
  assert.ok(Math.abs(night.turn - deg(45)) < 1e-12);
  const p = rotateAbout({ x: 1, z: 0 }, { x: 0, z: 0 }, Math.PI / 2);
  assert.ok(Math.abs(p.x) < 1e-12 && Math.abs(p.z + 1) < 1e-12, 'three.js rotation.y: +x turns to -z');
  assert.deepEqual(baseSize({ sx: 2, sz: 1, turn: Math.PI / 2 }), { bx: 1, bz: 2 });
});

test('setLayout 比對：只轉 15° 也算「移動」，就地轉，不重建', () => {
  const before = living();
  const items = built(before);
  const turned = { ...items, chair: { ...items.chair, turn: deg(15) } };
  const geometry = { ...before, layout: { ...before.layout, chair: { ...before.layout.chair, turn: deg(15) } } };
  const change = diffPieces(before, items, geometry);
  assert.equal(change.rebuild, false);
  assert.deepEqual(change.moved, ['chair']);
  assert.equal(diffPieces(geometry, turned, geometry).moved.length, 0);
});

test('setLayout 比對：「隱藏」的家具（房間清單）當成拿掉，不重建；取消隱藏就顯示', () => {
  const before = living();
  const hiddenGeo = { ...before, layout: { ...before.layout, plant: { ...before.layout.plant, hidden: true } } };
  assert.deepEqual(diffPieces(before, built(before), hiddenGeo), { rebuild: false, moved: [], hidden: ['plant'], shown: [] });
  const builtHidden = { ...built(before), plant: { ...built(before).plant, hidden: true } };
  assert.deepEqual(diffPieces(hiddenGeo, builtHidden, before).shown, ['plant']);
});

test('resize grips: the rug grows on both sides in 10 cm steps, the bed only across its width to standard sizes', async () => {
  const { resizeFromGrip, gripAxes } = await import('../lib/room3d.js');
  assert.deepEqual(gripAxes('rug', { bx: 2, bz: 2.6 }), ['x', 'z']);
  assert.deepEqual(gripAxes('bed', { bx: 2, bz: 1.5 }), ['z']);
  assert.deepEqual(gripAxes('sofa', { bx: 0.96, bz: 2.3 }), []);
  assert.deepEqual(resizeFromGrip('rug', { bx: 2, bz: 2.6 }, 'x', -1.234), { w: 2.5, d: 2.6 });
  assert.deepEqual(resizeFromGrip('rug', { bx: 2, bz: 2.6 }, 'z', 0.2), { w: 2, d: 1.2 });
  assert.deepEqual(resizeFromGrip('bed', { bx: 2, bz: 1.5 }, 'z', 0.93), { w: 2, d: 1.9 });
});

test('a bedside table moved on its own no longer rides along in the bed ghost', () => {
  const l = bedroom();
  const moved = bedroom({ positions: { nightA: { x: l.layout.nightA.x + 0.6, z: l.layout.nightA.z } } });
  const items = built(moved);
  assert.equal(items.nightA.detached, true);
  assert.deepEqual(companionsOf('bed', items), ['nightB']);
  const poses = ghostPoses({ op: 'move', target: 'bed', x: items.bed.x, z: items.bed.z + 0.1 }, items);
  assert.deepEqual(poses.map((p) => p.key), ['bed', 'nightB']);
});

test('AD-099: a group move draws every member and the companions that go along, once, by the same shift', () => {
  const items = {
    bed: { x: 0, z: 0, sx: 1.5, sz: 2, turn: 0 },
    nightA: { x: -1, z: -0.8, sx: 0.4, sz: 0.4, turn: 0 },
    table: { x: 2, z: 1, sx: 1, sz: 0.5, turn: 0 },
  };
  const poses = ghostPoses({ op: 'moveGroup', targets: ['bed', 'nightA', 'table'], dx: 0.5, dz: -0.25 }, items);
  assert.deepEqual(poses.map((p) => p.key).sort(), ['bed', 'nightA', 'table']);
  for (const p of poses) {
    assert.ok(Math.abs(p.x - (items[p.key].x + 0.5)) < 1e-9 && Math.abs(p.z - (items[p.key].z - 0.25)) < 1e-9, p.key);
  }
  assert.equal(ghostPoses({ op: 'moveGroup', targets: ['nothing'], dx: 1, dz: 0 }, items), null);
});
