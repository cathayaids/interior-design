import assert from 'node:assert/strict';
import test from 'node:test';
import { canDropObject, movableObjects, roomLayout } from '../lib/layout.js';
import { restore, serialize } from '../lib/persist.js';

const size = { w: 5.6, d: 4.7, h: 2.8, space: '客廳' };

test('a drop respects furniture, walls and the door, while a rug can sit under furniture', () => {
  const geometry = roomLayout(size);
  assert.equal(canDropObject(geometry, 'chair', { x: 0.04, z: 0.87 }), true);
  assert.equal(canDropObject(geometry, 'chair', geometry.layout.sofa), false);
  assert.equal(canDropObject(geometry, 'chair', { x: 2.7, z: 0 }), false);
  assert.equal(canDropObject(geometry, 'chair', { x: 2.3, z: 1.6 }), false);
  assert.equal(canDropObject(geometry, 'rug', { x: -0.9, z: 0.28 }), true);
  assert.equal(canDropObject(geometry, 'sideboard', { x: 0, z: 0 }), false);
});

test('individual catalogue models and movable fixtures retain their footprint and position', () => {
  const placement = { x: 0.85, z: -0.55, sx: 0.7, sz: 0.63, height: 0.81, rotationDegrees: 270 };
  const chair = roomLayout({ ...size, curatedItems: [{ slotId: 'chair', productId: 'mock-chair-06',
    placement, individual: true }], dragPositions: { chair: { x: 0.04, z: 0.87 } } }).layout.chair;
  assert.deepEqual(chair, { ...placement, x: 0.04, z: 0.87, turn: 270 * Math.PI / 180,
    productId: 'mock-chair-06', curated: true });
  const dining = roomLayout({ ...size, space: '餐廳', dragPositions: { 'fixture:0': { x: 0.22, z: 0.75 } } });
  assert.equal(movableObjects(dining.layout).get('fixture:0').label, '餐桌');
  assert.equal(dining.layout.anchor, dining.layout.fixtures[0]);
  assert.equal(dining.layout.anchor.z, 0.75);
});

test('room-specific coordinates survive a draft reload and a legacy draft loads without positions', () => {
  const blank = { docs: [], scores: {}, cond: {} };
  const draft = { ...blank, step: 1, reached: 1, swiped: 0, liked: 0, versions: [], view: 'A',
    objectPositions: {
      r1: { context: '客廳', positions: { chair: { x: 0.04, z: 0.87 } } },
      r2: { context: '餐廳', positions: { 'fixture:0': { x: 0.22, z: 0.75 }, plant: { x: 40, z: 0 } } },
    } };
  const saved = restore(serialize(draft), blank).objectPositions;
  assert.deepEqual(saved.r1.positions, draft.objectPositions.r1.positions);
  assert.deepEqual(saved.r2.positions, { 'fixture:0': { x: 0.22, z: 0.75 } });
  assert.deepEqual(restore(serialize({ ...draft, objectPositions: undefined }), blank).objectPositions, {});
});
