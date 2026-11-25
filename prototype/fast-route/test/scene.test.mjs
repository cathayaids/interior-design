import './three-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const T = await import('three');
const { buildScene, pieceItems, fixtureKeys } = await import('../lib/scene.js');
const { roomLayout, ROOM } = await import('../lib/layout.js');

const LOOK = { name: '測試', floor: '#c9a77c', wall: '#f2efe9', sofa: '#d5c7af', accent: '#a2562d', cabinet: '#d8c3a5', rug: '#e8e0d2' };
const build = (size) => buildScene(LOOK, { size });
const near = (a, b, tol) => Math.abs(a - b) <= tol;

test('客廳每件家具都是一個有 key 的群組，放在佔地中心', () => {
  const size = { ...ROOM, space: '客廳' };
  const room = build(size);
  const items = pieceItems(roomLayout(size));
  for (const key of ['sofa', 'table', 'chair', 'rug', 'sideboard', 'lamp', 'sidetable', 'plant', 'pendant', 'art']) {
    const pivot = room.pieces.get(key);
    assert.ok(pivot, `missing ${key}`);
    assert.equal(pivot.userData.key, key);
    assert.equal(pivot.name, key);
    assert.equal(pivot.parent, room.scene);
    assert.ok(pivot.children.length > 0, `${key} is empty`);
    assert.equal(pivot.position.x, items[key].x);
    assert.equal(pivot.position.z, items[key].z);
  }
  room.dispose();
});

test('落地家具的實際外框和佔地一致（之後拖曳、碰撞、影子都用佔地）', () => {
  const size = { ...ROOM, space: '客廳' };
  const room = build(size);
  const items = pieceItems(roomLayout(size));
  for (const key of ['sofa', 'rug', 'sideboard']) {
    const box = new T.Box3().setFromObject(room.pieces.get(key));
    const centre = box.getCenter(new T.Vector3()), extent = box.getSize(new T.Vector3());
    assert.ok(near(centre.x, items[key].x, 0.12) && near(centre.z, items[key].z, 0.12), `${key} centre ${centre.x},${centre.z}`);
    assert.ok(near(extent.x, items[key].sx, 0.15) && near(extent.z, items[key].sz, 0.15), `${key} extent ${extent.x}×${extent.z}`);
  }
  room.dispose();
});

test('臥室：床、兩個床頭櫃各自有 key，床頭燈跟著床頭櫃', () => {
  const size = { w: 4.2, d: 3.8, h: 2.8, space: '臥室' };
  const room = build(size);
  for (const key of ['bed', 'nightA', 'nightB']) assert.ok(room.pieces.get(key), key);
  const lights = [];
  room.pieces.get('nightA').traverse((o) => { if (o.isPointLight) lights.push(o); });
  assert.equal(lights.length, 1);
  room.dispose();
});

test('餐廳、廚房、衛浴的固定設備與餐椅都有 key', () => {
  const dining = build({ w: 4, d: 3.6, h: 2.8, space: '餐廳' });
  assert.ok(dining.pieces.get('dtable'));
  assert.ok(dining.pieces.get('dchair:0') && dining.pieces.get('dchair:3'));
  const kitchen = build({ w: 3.2, d: 3, h: 2.8, space: '廚房' });
  for (const key of ['counter', 'upper', 'fridge']) assert.ok(kitchen.pieces.get(key), key);
  const bath = build({ w: 2.4, d: 2.4, h: 2.6, space: '衛浴' });
  for (const key of ['vanity', 'toilet', 'shower']) assert.ok(bath.pieces.get(key), key);
  [dining, kitchen, bath].forEach((r) => r.dispose());
});

test('fixtureKeys 和 roomLayout 的命名一致；已有 key 時沿用', () => {
  assert.deepEqual(fixtureKeys([{ t: 'dtable' }, { t: 'dchair' }, { t: 'dchair' }, { t: 'upper' }, { t: 'upper' }]),
    ['dtable', 'dchair:0', 'dchair:1', 'upper', 'upper:1']);
  assert.deepEqual(fixtureKeys([{ t: 'desk', key: 'desk' }, { t: 'dchair', key: 'seat' }]), ['desk', 'seat']);
});

test('pieceItems：轉過的家具保留轉角；吊燈、掛畫不能點選；自備與新增家具也列入', () => {
  const layout = {
    sofa: { key: 'sofa', x: 0, z: 0, sx: 2.3, sz: 0.96, turn: Math.PI / 2 },
    pendant: { x: 0, z: 0 }, lamp: { x: 1, z: 1 },
    fixtures: [], own: [{ key: 'own:a', t: 'own', x: 1, z: 0, sx: 0.5, sz: 0.4, h: 0.8, own: true }],
    added: [{ key: 'added:b', t: 'lamp', x: -1, z: 0, sx: 0.4, sz: 0.4 }],
  };
  const items = pieceItems({ layout, room: { w: 5, d: 4, h: 2.8 } });
  assert.equal(items.sofa.turn, Math.PI / 2);
  assert.equal(items.pendant.hanging, true);
  assert.equal(items.art.wall, true);
  assert.equal(items.lamp.sx, 0.44);
  assert.ok(items['own:a'] && items['added:b']);
});

test('自備家具畫成斜線方塊並掛上「屋主自備」標籤；新增的立燈、書櫃、單椅有各自的造型', () => {
  const size = { ...ROOM, space: '客廳' };
  const geometry = roomLayout(size);
  geometry.layout = { ...geometry.layout,
    own: [{ key: 'own:1', t: 'own', x: 1.5, z: 1.2, sx: 0.6, sz: 0.4, h: 0.9, own: true }],
    added: [{ key: 'added:1', t: 'lamp', x: 1.8, z: -0.4, sx: 0.44, sz: 0.44 },
      { key: 'added:2', t: 'bookshelf', x: 2.2, z: 1.5, sx: 0.8, sz: 0.35, h: 2.4 },
      { key: 'added:3', t: 'armchair', x: 0.6, z: 1.4, sx: 0.8, sz: 0.8, h: 0.8 }] };
  const room = buildScene(LOOK, { size, geometry });
  const own = room.pieces.get('own:1');
  const block = own.children.find((o) => o.isMesh);
  const extent = new T.Box3().setFromObject(block).getSize(new T.Vector3());
  assert.ok(near(extent.y, 0.9, 0.01) && near(extent.x, 0.6, 0.01), `own block ${extent.x}×${extent.y}`);
  let sprites = 0; own.traverse((o) => { if (o.isSprite) sprites++; });
  assert.equal(sprites, 1);
  let light = 0; room.pieces.get('added:1').traverse((o) => { if (o.isPointLight) light++; });
  assert.equal(light, 1);
  const shelf = new T.Box3().setFromObject(room.pieces.get('added:2')).getSize(new T.Vector3());
  assert.ok(near(shelf.y, 2.4, 0.02) && near(shelf.x, 0.8, 0.02), `bookshelf ${shelf.x}×${shelf.y}`);
  const chair = new T.Box3().setFromObject(room.pieces.get('added:3')).getSize(new T.Vector3());
  assert.ok(near(chair.x, 0.8, 0.1) && near(chair.z, 0.8, 0.1), `armchair ${chair.x}×${chair.z}`);
  room.dispose();
});

test('轉了 90° 的沙發：照原方向蓋好再轉群組，外框和轉過的佔地一致', () => {
  const size = { ...ROOM, space: '客廳' };
  const geometry = roomLayout(size);
  const s = geometry.layout.sofa;
  geometry.layout = { ...geometry.layout, sofa: { ...s, x: 0, z: 0, sx: s.sz, sz: s.sx, turn: Math.PI / 2, key: 'sofa' } };
  const room = buildScene(LOOK, { size, geometry });
  const pivot = room.pieces.get('sofa');
  assert.equal(pivot.rotation.y, Math.PI / 2);
  const extent = new T.Box3().setFromObject(pivot).getSize(new T.Vector3());
  assert.ok(near(extent.x, s.sz, 0.15) && near(extent.z, s.sx, 0.15), `turned sofa ${extent.x}×${extent.z}`);
  room.dispose();
});

test('dispose 會清掉巢狀群組裡的幾何與材質', () => {
  const room = build({ ...ROOM, space: '客廳' });
  let disposed = 0;
  room.pieces.get('sofa').traverse((o) => { if (o.isMesh) o.geometry.addEventListener('dispose', () => { disposed++; }); });
  room.dispose();
  assert.ok(disposed > 5);
});

const surfaces = (room) => {
  const out = {};
  room.scene.traverse((o) => { if (o.isMesh && o.userData.surface) (out[o.userData.surface] ??= []).push(o); });
  return out;
};

test('牆、地板、天花板（切面時是天花板邊）、系統櫃門片都能被點到，各面牆有自己的材質', () => {
  const room = build({ ...ROOM, space: '客廳' });
  const s = surfaces(room);
  for (const key of ['wall:north', 'wall:west', 'floor', 'ceiling', 'cabinet:door', 'cabinet:top']) assert.ok(s[key]?.length, key);
  const mats = new Set(['wall:north', 'wall:west'].map((k) => s[k][0].material));
  assert.equal(mats.size, 2, 'each wall has its own material');
  assert.equal(new Set(s['wall:north'].map((m) => m.material)).size, 1, 'the pieces of one wall share one material');
  assert.equal(s.floor[0].material.userData.role, 'floor');
  room.dispose();
});

test('廚房：流理台門片、檯面、把手分開可點；四面牆在封閉房間（走進去）都有', () => {
  const kitchen = build({ w: 3.2, d: 3, h: 2.8, space: '廚房' });
  const s = surfaces(kitchen);
  for (const key of ['cabinet:door', 'cabinet:top', 'cabinet:handle']) assert.ok(s[key]?.length, key);
  // the counter is still one keyed piece for moving rules; its parts are surfaces for materials
  let inCounter = 0; kitchen.pieces.get('counter').traverse((o) => { if (o.userData.surface) inCounter++; });
  assert.ok(inCounter >= 3);
  kitchen.dispose();
  const closed = buildScene(LOOK, { size: { ...ROOM, space: '客廳' }, closed: true });
  const c = surfaces(closed);
  for (const key of ['wall:north', 'wall:west', 'wall:east', 'wall:south', 'ceiling']) assert.ok(c[key]?.length, key);
  closed.dispose();
});

test('換過材質的掃描模型：共用的幾何不釋放，但這件自己的材質會釋放', () => {
  const room = build({ ...ROOM, space: '客廳' });
  const mesh = room.pieces.get('sofa').children[0].children[0];
  mesh.userData.shared = true; mesh.userData.ownMaterial = true;
  let geometry = 0, material = 0;
  mesh.geometry.addEventListener('dispose', () => { geometry++; });
  mesh.material.addEventListener('dispose', () => { material++; });
  room.dispose();
  assert.equal(geometry, 0);
  assert.ok(material >= 1);
});
