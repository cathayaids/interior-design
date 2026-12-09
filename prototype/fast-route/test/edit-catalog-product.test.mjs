// A catalogue product chosen in the editor (edits.curatedItems) belongs to the room everywhere, and ends when the
// piece is removed or given an illustrative variant or size.
import assert from 'node:assert/strict';
import test from 'node:test';
import { apply, emptyRoomState, normalizeRoomState, validate } from '../lib/edit-commands.js';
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

test('one product replaces one piece: the lamp, side table and plant stay', () => {
  const plain = roomLayout({ ...size, edits: emptyRoomState() }).layout;
  const edited = roomLayout({ ...size, edits: withProducts(table) }).layout;
  assert.ok(plain.lamp && plain.sidetable && plain.plant, 'the fixture room has all three');
  for (const key of ['lamp', 'sidetable', 'plant']) assert.deepEqual(edited[key], plain[key], key);
  assert.equal(withProducts(table).curatedItems[0].individual, true);
  // A draft saved before this rule has no flag: reading it adds the flag.
  const old = normalizeRoomState({ ...emptyRoomState(), curatedItems: [{ ...table, individual: undefined }] });
  assert.ok(roomLayout({ ...size, edits: old }).layout.lamp);
});

test('the product size wins over an illustrative variant or size saved for the same piece', () => {
  const saved = { ...emptyRoomState(), variants: { table: 2 }, sizes: { table: { w: 0.9, d: 0.9 } }, curatedItems: [table] };
  const edits = normalizeRoomState(saved);
  assert.equal(edits.variants.table, undefined);
  assert.equal(edits.sizes.table, undefined);
  for (const state of [edits, saved]) {
    const placed = roomLayout({ ...size, edits: state }).layout.table;
    assert.deepEqual([placed.sx, placed.sz], [0.6, 0.6], 'drawn at the product size');
  }
});

test('a simulated edit builds the room from the new edits, not from a product list left on the room', () => {
  // The table product stands away from its default place; the homeowner's own piece takes the default place.
  const moved = product('table', { x: base.table.x + 1.2, z: base.table.z + 1.0, sx: 0.6, sz: 0.6 });
  let edits = withProducts(moved);
  edits = apply(edits, { op: 'own', w: 60, d: 60, h: 45, x: base.table.x, z: base.table.z });
  const room = { ...size, space: '客廳', edits };
  const verdict = validate(room, { op: 'swap', target: 'table', variant: 1 });
  const after = roomLayout({ ...room, edits: apply(edits, { op: 'swap', target: 'table', variant: 1 }, room) }).layout;
  const own = after.own[0], t = after.table;
  const overlaps = Math.abs(t.x - own.x) < (t.sx + own.sx) / 2 && Math.abs(t.z - own.z) < (t.sz + own.sz) / 2;
  assert.equal(overlaps, true, 'the fixture must put the illustrative table back on the own piece');
  assert.equal(verdict.ok, false, 'going back to an illustrative table that lands on the own piece must be refused');
});

test('the wireframe keeps chosen products only in the room edits (no second list on the room)', async () => {
  const { readFileSync } = await import('node:fs');
  // AD-113: oak.js and the modules split out of it.
  const { wireframeScripts } = await import('../../../scripts/apply-visual-spec.mjs');
  const source = wireframeScripts().map(name => readFileSync(new URL('../../wireframe/' + name, import.meta.url), 'utf8')).join('\n');
  // A list copied onto the room goes stale as soon as an edit is simulated with new edits (validate, AI preview).
  assert.equal(/curatedItems:\s*(roomEdits\(|condition\.)/.test(source), false);
  assert.equal(/\broom\.curatedItems\b/.test(source), false);
});

test('a draft saved without the single-piece flag keeps the lamp, side table and plant, also from an undo snapshot', () => {
  // As an earlier version stored it: removed is already an array, so the wireframe does not normalise it on load.
  const { individual, ...row } = withProducts(table).curatedItems[0];
  const saved = JSON.parse(JSON.stringify({ ...emptyRoomState(), removed: [], curatedItems: [row] }));
  const plain = roomLayout({ ...size, edits: emptyRoomState() }).layout;
  for (const edits of [saved, JSON.parse(JSON.stringify(saved))]) {
    const layout = roomLayout({ ...size, edits }).layout;
    assert.equal(layout.table.productId, 'mock-table-03');
    for (const key of ['lamp', 'sidetable', 'plant']) assert.deepEqual(layout[key], plain[key], key);
  }
  // A whole curated set passed with the room (fast-route) still replaces the accessories.
  assert.equal(roomLayout({ ...size, curatedItems: [row] }).layout.lamp, null);
});

test('a product is refused when it would touch a turned own piece or the plant (the editor\'s collision test)', async () => {
  const { replacementVerdict } = await import('../lib/edit-commands.js');
  const small = product('table', { x: base.table.x, z: base.table.z, sx: 0.45, sz: 0.68 });
  const large = { ...product('table', { x: base.table.x, z: base.table.z, sx: 0.8, sz: 1.15 }), productId: 'mock-table-08' };
  const withTable = (edits, row) => normalizeRoomState({ ...edits, curatedItems: [row] });
  const room = (edits) => ({ ...size, space: '客廳', edits });
  // Alone, the large table fits.
  assert.equal(replacementVerdict(room(withProducts(small)), withTable(emptyRoomState(), large), 'table').ok, true);
  // A 120 × 30 cm own piece 10 cm to the side and 95 cm in front of the small table's centre, turned 30°.
  let edits = apply(withProducts(small), { op: 'own', w: 120, d: 30, h: 45, x: base.table.x + 0.10, z: base.table.z - 0.95 });
  const own = `own:${edits.own[0].id}`;
  edits = apply(edits, { op: 'rotate', target: own, ry: Math.PI / 6 });
  assert.equal(validate(room(withProducts(small)), { op: 'own', w: 120, d: 30, h: 45, x: base.table.x + 0.10, z: base.table.z - 0.95 }).ok, true, 'the own piece itself is a legal edit');
  const turned = replacementVerdict(room(edits), withTable(edits, large), 'table');
  assert.equal(turned.ok, false);
  assert.match(turned.reason, /重疊/);
  // Next to the plant: move the small table until the large one would reach it.
  const plant = roomLayout(room(withProducts(small))).layout.plant;
  const near = { ...small, placement: { ...small.placement, x: plant.x - 0.45, z: plant.z } }, nearLarge = { ...large, placement: { ...large.placement, x: plant.x - 0.45, z: plant.z } };
  const beside = withProducts(near);
  if (roomLayout(room(beside)).layout.table) {
    assert.equal(replacementVerdict(room(beside), withTable(beside, nearLarge), 'table').ok, false, 'the large table would stand in the plant');
  }
});
