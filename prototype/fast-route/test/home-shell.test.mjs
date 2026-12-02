import './three-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const T = await import('three');
const { buildScene, sceneSpec } = await import('../lib/scene.js');
const { toFrame, fromFrame, frameShape, usesShape, holesFor, cornerExtensions, cutAway } = await import('../lib/home-shell.js');
const { createPainter, specificity } = await import('../lib/materials3d.js');
const { roomLayout, ROOM } = await import('../lib/layout.js');
const { fixture, shapeSize, inscribedRect } = await import('./home-fixtures.mjs');

const LOOK = { name: '測試', floor: '#c9a77c', wall: '#f2efe9', sofa: '#d5c7af', accent: '#a2562d', cabinet: '#d8c3a5', rug: '#e8e0d2' };
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
const surfaceIndex = (room) => {
  const keys = new Set();
  room.scene.traverse((o) => { if (!o.isMesh) return; if (o.userData.surface) keys.add(o.userData.surface); for (const k of o.userData.faceSurfaces ?? []) if (k) keys.add(k); for (const a of [...(o.userData.aliases ?? []), ...(o.userData.faceAliases ?? []).flat()]) keys.add(a); });
  return keys;
};

test('框座標：toFrame／fromFrame 互為反函數，順序是 −origin → 旋轉 −rotation → 鏡射', () => {
  const frame = { origin: [3, -2], rotation: 0.7, mirror: true };
  for (const p of [[0, 0], [5.2, 1.1], [-3, 4]]) { const q = fromFrame(toFrame(p, frame), frame); assert.ok(near(q[0], p[0]) && near(q[1], p[1])); }
  // a quarter turn: global +x (rotated by +90° in three.js convention) lands on frame +x
  const turned = toFrame([3 + Math.cos(Math.PI / 2), -2 - Math.sin(Math.PI / 2)], { origin: [3, -2], rotation: Math.PI / 2 });
  assert.ok(near(turned[0], 1) && near(turned[1], 0));
  assert.deepEqual(toFrame([4, -2], { origin: [3, -2], mirror: true }), [-1, 0]);
});

test('黃金：沒有 shape、或 shape.legacy＝true 時，3D 場景和現在逐一相同（sceneSpec 深度相等）', () => {
  for (const size of [{ ...ROOM, space: '客廳' }, { w: 4.2, d: 3.8, h: 2.8, space: '臥室' }, { w: 3.2, d: 3, h: 2.8, space: '廚房' }]) {
    const legacy = { ...size, shape: { legacy: true, polygon: [[0, 0], [1, 0], [1, 1]], walls: [], openings: [], columns: [], frame: {} } };
    assert.equal(usesShape(legacy), false);
    assert.deepEqual(sceneSpec(legacy, LOOK), sceneSpec(size, LOOK), size.space);
  }
});

test('L 形客廳：牆、門窗洞、柱子、地板、天花板邊都在，表面 key 照 §5.2a', () => {
  const home = fixture('l-shape'), size = shapeSize(home, 'living');
  const room = buildScene(LOOK, { size, geometry: roomLayout(size) });
  assert.equal(room.shell.walls.length, 6);   // w1 w2 w5 w6 + the two walls shared with the bedroom
  const keys = surfaceIndex(room);
  for (const k of ['floor:living', 'floor', 'ceiling:living', 'column:c1', 'wall:w1', 'wall:w1:right', 'wall:w7:left', 'wall:w8:right', 'wall:north', 'wall:west'])
    assert.ok(keys.has(k), k);
  assert.ok(!keys.has('wall:w3'), "the bedroom's own walls are not in the living room");
  // the room face of w7 (living is on its left) is the face that answers to its direction group
  const w7 = room.scene.getObjectByName('wall:w7').children[0];
  assert.equal(w7.userData.surface, 'wall:w7:left');
  assert.ok(Array.isArray(w7.material) && w7.material.length === 3);
  // holes: the window on w1 and the passage on w6 are real
  let tris = 0; room.scene.getObjectByName('wall:w1').children[0].geometry.groups.forEach((g) => { tris += g.count; });
  assert.ok(tris > 36, 'a box is 12 triangles; a wall with a hole has more');
  room.dispose();
});

test('開放區域沒有牆時，快速與完整場景都保留多邊形地板且不補畫牆', async () => {
  const { basicRoom } = await import('../lib/room3d.js');
  const size = shapeSize(fixture('l-shape'), 'living');
  size.shape = {...size.shape, walls:[], openings:[]};
  const quick = basicRoom(LOOK, size);
  assert.equal(quick.shell.walls.length, 0);
  assert.deepEqual(quick.shape.polygon, frameShape(size.shape, 'living').polygon);
  assert.equal(quick.scene.children.find(part => part.isMesh).geometry.type, 'ExtrudeGeometry');
  quick.dispose();
  const full = buildScene(LOOK, {size, geometry:roomLayout(size)});
  assert.equal(full.shell.walls.length, 0);
  assert.ok(surfaceIndex(full).has('floor:living'));
  full.dispose();
});

test('鏡射的框：屋內那一面仍回傳全域的 left／right；門扇照樣長出來', () => {
  const home = fixture('l-shape');
  const plain = buildScene(LOOK, { size: shapeSize(home, 'living') }), mirrored = buildScene(LOOK, { size: shapeSize(home, 'living', { mirror: true }) });
  const face = (r, id) => r.scene.getObjectByName(`wall:${id}`).children[0].userData.surface;
  for (const id of ['w1', 'w7', 'w8']) assert.equal(face(mirrored, id), face(plain, id), id);
  // hinged doors get a leaf (a group holding one box) in both: door1 on w5, door2 on w8
  const leaves = (r) => { let n = 0; r.scene.traverse((o) => { if (o.isGroup && o.children.length === 1 && o.children[0].isMesh && Math.abs(o.rotation.y) > 1) n++; }); return n; };
  assert.equal(leaves(plain), 2); assert.equal(leaves(mirrored), 2);
  // the shell is mirrored in coordinates: x of every wall flips, no negative scale anywhere
  let negative = false; mirrored.scene.traverse((o) => { if (o.scale.x < 0 || o.scale.y < 0 || o.scale.z < 0) negative = true; });
  assert.equal(negative, false);
  plain.dispose(); mirrored.dispose();
});

test('旋轉 90° 的框：房間外框尺寸對調，牆仍包住地板', () => {
  const home = fixture('l-shape');
  const fsA = frameShape(shapeSize(home, 'living').shape, 'living'), fsB = frameShape(shapeSize(home, 'living', { rotation: Math.PI / 2 }).shape, 'living');
  const span = (b) => [b.x1 - b.x0, b.z1 - b.z0].map((v) => Math.round(v * 1000));
  assert.deepEqual(span(fsB.bounds), span(fsA.bounds).reverse());
});

test('換材質：wall:north 先套、wall:<id>:side 再蓋；只換隔間牆的一面', () => {
  const home = fixture('l-shape'), size = shapeSize(home, 'living');
  const room = buildScene(LOOK, { size }), painter = createPainter({ loader: { load: () => new T.Texture() } });
  const w1 = room.scene.getObjectByName('wall:w1').children[0], w7 = room.scene.getObjectByName('wall:w7').children[0];
  const groupOfW1 = w1.userData.faceAliases[w1.userData.roomFace].find((k) => /north|south|east|west/.test(k));
  painter.set(room, { 'wall:w1:right': '#6b4430', [groupOfW1]: '#c9d3c3' });   // given in the "wrong" order on purpose
  assert.equal('#' + w1.material[w1.userData.roomFace].color.getHexString(), '#6b4430', 'the single face wins over its group');
  painter.set(room, { 'wall:w7:left': '#8d9068' });
  assert.equal('#' + w7.material[0].color.getHexString(), '#8d9068');
  assert.notEqual('#' + w7.material[1].color.getHexString(), '#8d9068', 'the bedroom side keeps its paint');
  // dropping a finish puts the face back: w1's room face returns to its group colour once its own key is gone
  painter.set(room, { [groupOfW1]: '#c9d3c3' });
  assert.equal('#' + w1.material[w1.userData.roomFace].color.getHexString(), '#c9d3c3');
  painter.preview(room, { 'floor:living': '#ffffff' });
  const floor = painter.meshesFor(room, 'floor')[0];
  assert.equal('#' + floor.material.color.getHexString(), '#ffffff', "the legacy 'floor' key reaches the same floor");
  painter.clearPreview(room);
  assert.equal(specificity('wall:north') < specificity('wall:w1') && specificity('wall:w1') < specificity('wall:w1:left'), true);
  room.dispose(); painter.dispose();
});

test('依鏡頭切面：從前方看，藏起外側朝向鏡頭的牆；轉到另一邊換另一批', () => {
  const home = fixture('l-shape'), size = shapeSize(home, 'living');
  const room = buildScene(LOOK, { size });
  const cam = new T.PerspectiveCamera(); const target = new T.Vector3(0, 0, 0);
  cam.position.set(0, 5, 20); const front = cutAway(room.shell.walls, cam, target);
  const hiddenFront = room.shell.walls.filter((w) => !w.group.visible).map((w) => w.dirGroup);
  cam.position.set(0, 5, -20); cutAway(room.shell.walls, cam, target);
  const hiddenBack = room.shell.walls.filter((w) => !w.group.visible).map((w) => w.dirGroup);
  assert.ok(front > 0 && hiddenFront.every((g) => g === 'south'), JSON.stringify(hiddenFront));
  assert.ok(hiddenBack.length > 0 && hiddenBack.every((g) => g === 'north'), JSON.stringify(hiddenBack));
  room.dispose();
});

test('FZK-Haus 與 RoomPlan 的房間也建得起來；開口數＝掛在這些牆上的開口', () => {
  for (const [name, pick] of [['fzk-haus', (h) => h.rooms.find((r) => /Wohnen/.test(r.name)).id], ['roomplan-living', (h) => h.rooms[0].id]]) {
    const home = fixture(name), id = pick(home), size = shapeSize(home, id);
    assert.ok(inscribedRect(home.rooms.find((r) => r.id === id).polygon), name);
    const room = buildScene(LOOK, { size });
    assert.equal(room.shell.walls.length, size.shape.walls.length, name);
    room.dispose();
  }
});

test('洞與轉角的小工具', () => {
  assert.equal(holesFor([{ offset: 1, width: 1, height: 2, sill: 0 }, { offset: 1.6, width: 0.6, height: 1, sill: 0.5 }], 4, 2.8).length, 1);
  assert.deepEqual(cornerExtensions(fixture('l-shape').walls).get('w1'), [0.06, 0.06]);
});

test('快速起始畫面：多邊形房間也畫真實的牆、洞和柱子，並交出切面用的牆', async () => {
  const { basicRoom } = await import('../lib/room3d.js');
  const home = fixture('l-shape'), size = shapeSize(home, 'living');
  const room = basicRoom(LOOK, size);
  assert.equal(room.shell.walls.length, 6);
  assert.equal(room.shape.roomId, 'living');
  const cam = new T.PerspectiveCamera(); cam.position.set(0, 6, 12);
  assert.ok(cutAway(room.shell.walls, cam, new T.Vector3()) > 0, 'walls facing the camera hide in the stand-in too');
  room.dispose();
  const plain = basicRoom(LOOK, { ...ROOM, space: '客廳' });
  assert.equal(plain.shell, undefined, 'rectangles keep the old stand-in');
  plain.dispose();
});

test('選取外框：只框選到的那一面牆，wall:<id> 才框整面', async () => {
  const { faceGroupsFor, groupSubset } = await import('../lib/room3d.js');
  const home = fixture('l-shape'), size = shapeSize(home, 'living');
  const room = buildScene(LOOK, { size, geometry: roomLayout(size) });
  const w7 = room.scene.getObjectByName('wall:w7').children[0];
  assert.deepEqual(faceGroupsFor(w7, 'wall:w7:left'), [0]);
  assert.deepEqual(faceGroupsFor(w7, 'wall:w7:right'), [1]);
  assert.equal(faceGroupsFor(w7, 'wall:w7'), null, 'the whole wall');
  assert.deepEqual(faceGroupsFor(w7, w7.userData.faceAliases[0][0]), [0], 'the direction group outlines the room face');
  const face = groupSubset(w7.geometry, [0]);
  assert.equal(face.attributes.position.count, w7.geometry.groups.find((g) => g.materialIndex === 0).count);
  const box = new T.BoxGeometry(1, 1, 1);   // indexed, six groups of 6 indices
  assert.equal(groupSubset(box, [0, 1]).attributes.position.count, 12, 'an indexed source is expanded first');
  const edges = new T.EdgesGeometry(face, 30), all = new T.EdgesGeometry(w7.geometry, 30);
  assert.ok(edges.attributes.position.count < all.attributes.position.count, 'one face has fewer edges than the solid');
  room.dispose();
});
