import './three-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const T = await import('three');
const { buildScene } = await import('../lib/scene.js');
const { ROOM } = await import('../lib/layout.js');
const { createPainter, normalizeSpec, paintableMeshes, isSurface } = await import('../lib/materials3d.js');

const LOOK = { name: '測試', floor: '#c9a77c', wall: '#f2efe9', sofa: '#d5c7af', accent: '#a2562d', cabinet: '#d8c3a5', rug: '#e8e0d2' };
const fakeLoader = { load: (url, onLoad) => { const t = new T.Texture(); t.userData.url = url; queueMicrotask(() => onLoad?.(t)); return t; } };
const living = () => buildScene(LOOK, { size: { ...ROOM, space: '客廳' } });
const hex = (m) => '#' + m.color.getHexString();

test('規格：家具庫條目、{color} 與 #hex 都吃；沒有顏色也沒有材質就不算', () => {
  assert.deepEqual(normalizeSpec({ n: '灰綠', c: '#c9d3c3', p: 2 }), { color: '#c9d3c3', tex: null, roughness: null, name: '灰綠' });
  assert.deepEqual(normalizeSpec('#123456'), { color: '#123456', tex: null, roughness: null, name: null });
  assert.equal(normalizeSpec({ n: '空的' }), null);
  assert.equal(normalizeSpec('red'), null);
  assert.equal(isSurface('wall:north') && isSurface('cabinet:handle') && !isSurface('sofa'), true);
});

test('即時預覽一面牆：只有那面變，清掉後換回原本的材質，不重建場景', () => {
  const room = living(), painter = createPainter({ loader: fakeLoader });
  const north = painter.meshesFor(room, 'wall:north'), west = painter.meshesFor(room, 'wall:west');
  const before = north[0].material, westBefore = hex(west[0].material);
  painter.preview(room, { 'wall:north': { n: '灰綠', c: '#c9d3c3' } });
  assert.notEqual(north[0].material, before);
  assert.equal(hex(north[0].material), '#c9d3c3');
  assert.ok(north.every((m) => m.material === north[0].material), 'every piece of the wall shows the preview');
  assert.equal(hex(west[0].material), westBefore);
  painter.clearPreview(room);
  assert.equal(north[0].material, before);
  room.dispose(); painter.dispose();
});

test('整組預覽（previewLook）：一次換多個目標；連續滑過 20 次，預覽材質數量不增加', () => {
  const room = living(), painter = createPainter({ loader: fakeLoader });
  const look = { 'wall:north': '#c9d3c3', 'wall:west': '#c9d3c3', floor: { n: '胡桃木', c: '#6b4430', tex: 'plank_flooring_04' }, 'cabinet:door': '#6b4a33' };
  painter.preview(room, look);
  assert.equal(painter.meshesFor(room, 'floor')[0].material.map.userData.url.endsWith('plank_flooring_04/diff.webp'), true);
  const held = painter.held().previewMaterials;
  for (let i = 0; i < 20; i++) painter.preview(room, i % 2 ? look : { ...look, 'wall:north': '#dcdcd8' });
  assert.equal(painter.held().previewMaterials, held);
  painter.clearPreview(room);
  assert.equal(painter.held().previewMaterials, 0);
  room.dispose(); painter.dispose();
});

test('套用：留下的材質一直在；拿掉後恢復原狀；家具換色只動這一件的布料，不影響共用布料的單椅', () => {
  const room = living(), painter = createPainter({ loader: fakeLoader });
  const floor = painter.meshesFor(room, 'floor')[0];
  const original = { color: hex(floor.material), map: floor.material.map };
  painter.set(room, { floor: { c: '#8b8278', n: '灰色超耐磨' }, sofa: '#4f6b58' });
  assert.equal(hex(floor.material), '#8b8278');
  const sofaFabric = painter.meshesFor(room, 'sofa');
  assert.ok(sofaFabric.length > 0 && sofaFabric.every((m) => m.material.userData.role === 'fabric' && hex(m.material) === '#4f6b58'));
  const chairFabric = painter.meshesFor(room, 'chair');
  assert.ok(chairFabric.every((m) => hex(m.material) !== '#4f6b58'), 'the chair keeps its fabric');
  // a preview on top, then the kept finish is still there underneath
  painter.preview(room, { floor: '#ffffff' }); painter.clearPreview(room);
  assert.equal(hex(floor.material), '#8b8278');
  painter.set(room, { sofa: '#4f6b58' });
  assert.equal(hex(floor.material), original.color);
  assert.equal(floor.material.map, original.map);
  room.dispose(); painter.dispose();
});

test('沒有標角色的掃描模型：換色的是三角形最多的那個材質', () => {
  const a = new T.MeshStandardMaterial(), b = new T.MeshStandardMaterial();
  const big = new T.Mesh(new T.SphereGeometry(1, 32, 16), a), small = new T.Mesh(new T.BoxGeometry(), b);
  assert.deepEqual(paintableMeshes([small, big]), [big]);
});

test('材質路徑：可以給材質 id，也可以給完整的資料夾網址', () => {
  const room = living(), painter = createPainter({ textures: '/studio/textures/', loader: fakeLoader });
  painter.set(room, { floor: { n: 'a', tex: 'oak_wood_planks' }, 'wall:north': { n: 'b', tex: 'https://site.example/library/textures/clay_plaster' } });
  assert.equal(painter.meshesFor(room, 'floor')[0].material.map.userData.url, '/studio/textures/oak_wood_planks/diff.webp');
  assert.equal(painter.meshesFor(room, 'wall:north')[0].material.normalMap.userData.url, 'https://site.example/library/textures/clay_plaster/nor.webp');
  room.dispose(); painter.dispose();
});
