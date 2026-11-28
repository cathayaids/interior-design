import './three-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const T = await import('three');
const { buildScene } = await import('../lib/scene.js');
const { roomLayout, halfExtents } = await import('../lib/layout.js');
const { catalogPlacement, furnitureCategories } = await import('../lib/furniture-catalog.js');
const { curationRequest } = await import('../lib/curation.js');

const LOOK = { name: '測試', floor: '#c9a77c', wall: '#f2efe9', sofa: '#d5c7af', accent: '#a2562d', cabinet: '#d8c3a5', rug: '#e8e0d2' };
const ROOM = { w: 5.6, d: 4.7, h: 2.8, space: '客廳' };
const SOFA = { id: 'mock-sofa-05', category: furnitureCategories.sofa, name: '測試沙發', variant: '布', priceTwd: 1, dimensionsMm: { width: 1260, depth: 710, height: 780 } };
const CHAIR = { id: 'mock-chair-05', category: furnitureCategories.chair, name: '測試單椅', variant: '布', priceTwd: 1, dimensionsMm: { width: 520, depth: 590, height: 740 } };
// A model the size of the product, as the catalogue's files are: width along its own x, depth along its own z.
const model = ({ width, depth, height }) => {
  const mesh = new T.Mesh(new T.BoxGeometry(width / 1000, height / 1000, depth / 1000), new T.MeshBasicMaterial());
  mesh.position.y = height / 2000;
  return new T.Group().add(mesh);
};
const request = curationRequest({ ...ROOM, style: 'nordic', budgetTwd: Number.MAX_SAFE_INTEGER, wall: '自然搭配' });

/** The room with `product` standing in for `slot` at `degrees`, and the 3D piece built for it. */
function standing(product, slot, degrees, at) {
  const anchor = { ...(at ?? roomLayout(ROOM).layout[slot]), rotationDegrees: degrees };
  const row = catalogPlacement(product, slot, anchor, [], request);
  assert.ok(row, 'the product has a placement');
  const size = { ...ROOM, edits: { curatedItems: [{ ...row, dimensionsMm: product.dimensionsMm, individual: true }] } };
  const item = roomLayout(size).layout[slot];
  const room = buildScene(LOOK, { size, assets: { tex: {}, mean: {}, models: { [product.id]: model(product.dimensionsMm) } } });
  const box = new T.Box3().setFromObject(room.pieces.get(slot));
  const extent = box.getSize(new T.Vector3());
  room.dispose();
  return { item, extent, box };
}
const near = (a, b) => Math.abs(a - b) < 0.005;

test('試用沙發轉 90°：3D 模型的外框就是碰撞用的佔地，不會穿牆', () => {
  // Against the left wall as the room's own sofa stands: 710 mm out from the wall, 1260 mm along it.
  const { item, extent, box } = standing(SOFA, 'sofa', 90);
  assert.deepEqual([item.sx, item.sz], [0.71, 1.26]);
  assert.ok(near(extent.x, 0.71) && near(extent.z, 1.26), `model ${extent.x.toFixed(3)} × ${extent.z.toFixed(3)}`);
  assert.ok(box.min.x >= -ROOM.w / 2 - 1e-6, `left edge ${box.min.x.toFixed(3)} is inside the wall at ${-ROOM.w / 2}`);
});

test('試用商品在四個正向：模型外框都等於佔地', () => {
  for (const degrees of [0, 90, 180, 270]) {
    const { item, extent } = standing(CHAIR, 'chair', degrees);
    assert.ok(near(extent.x, item.sx) && near(extent.z, item.sz), `${degrees}°: model ${extent.x.toFixed(3)} × ${extent.z.toFixed(3)}, footprint ${item.sx} × ${item.sz}`);
  }
});

test('試用單椅轉 285°：模型維持原比例，外框是轉過之後的矩形', () => {
  const { item, extent } = standing(CHAIR, 'chair', 285);
  const [hx, hz] = halfExtents(item);
  assert.ok(near(extent.x, hx * 2) && near(extent.z, hz * 2), `model ${extent.x.toFixed(3)} × ${extent.z.toFixed(3)}, outline ${(hx * 2).toFixed(3)} × ${(hz * 2).toFixed(3)}`);
  assert.ok(near(extent.x, 0.704) && near(extent.z, 0.655), 'the 520 × 590 mm chair turned 285° spans 704 × 655 mm');
});
