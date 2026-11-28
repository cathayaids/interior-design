// A catalogue product chosen in the editor (edits.curatedItems) belongs to the room everywhere, and ends when the
// piece is removed or given an illustrative variant or size.
import assert from 'node:assert/strict';
import test from 'node:test';
import { apply, emptyRoomState, normalizeRoomState } from '../lib/edit-commands.js';
import { roomLayout } from '../lib/layout.js';
import { wireframeDrawingSet } from '../lib/drawings.js';

const size = { w: 5.6, d: 4.7, h: 2.8 };
const product = (slotId, placement) => ({
  slotId, productId: `mock-${slotId}-03`, name: '測試商品', variant: '合成', unitPriceTwd: 23800,
  dimensionsMm: { width: Math.round(placement.sx * 1000), depth: Math.round(placement.sz * 1000), height: 800 },
  placement: { height: 0.8, rotationDegrees: 0, ...placement },
});
const withProducts = (...rows) => normalizeRoomState({ ...emptyRoomState(), curatedItems: rows });
const base = roomLayout(size).layout;
const sofa = product('sofa', { x: base.sofa.x, z: base.sofa.z, sx: 0.82, sz: 1.64 });
const table = product('table', { x: base.table.x, z: base.table.z, sx: 0.6, sz: 0.6 });

test('the room layout reads the chosen product from the room edits, not only from a top-level list', () => {
  const edits = withProducts(sofa);
  assert.equal(edits.curatedItems.length, 1, 'the fixture must pass normalizeRoomState');
  const placed = roomLayout({ ...size, edits }).layout.sofa;
  assert.equal(placed.productId, 'mock-sofa-03');
  assert.equal(placed.sx, 0.82);
  assert.equal(placed.sz, 1.64);
  assert.deepEqual(roomLayout({ ...size, edits }).layout.sofa, roomLayout({ ...size, edits, curatedItems: edits.curatedItems }).layout.sofa);
});

test('the construction drawings draw the chosen product when only the room edits carry it', () => {
  const plan = edits => wireframeDrawingSet({ ...size, space: '客廳', name: '客廳', edits }, { name: '測試' }, '2026-11-28')[0].svg;
  assert.notEqual(plan(withProducts(sofa)), plan(emptyRoomState()));
});

test('remove, an illustrative variant and a resize end the product on that piece only', () => {
  const edits = withProducts(sofa, table);
  for (const cmd of [{ op: 'remove', target: 'table' }, { op: 'swap', target: 'table', variant: 1 }, { op: 'resize', target: 'table', w: 0.8, d: 0.8 }]) {
    const next = apply(edits, cmd, { ...size, space: '客廳', edits });
    assert.deepEqual(next.curatedItems.map(row => row.slotId), ['sofa'], cmd.op);
  }
  assert.equal(apply(edits, { op: 'move', target: 'table', x: 0, z: 0 }).curatedItems.length, 2, 'moving keeps the product');
});

test('reset drops chosen products except on locked pieces', () => {
  const edits = withProducts(sofa, table);
  assert.deepEqual(apply(edits, { op: 'reset', scope: 'room' }).curatedItems, []);
  const locked = apply(edits, { op: 'lock', target: 'sofa', locked: true });
  assert.deepEqual(apply(locked, { op: 'reset', scope: 'room' }).curatedItems.map(row => row.slotId), ['sofa']);
  assert.equal(apply(edits, { op: 'reset', scope: 'positions' }).curatedItems.length, 2);
});
