// AD-102: trial products (D1 換一款, 換一件) on RoomState v2 rooms draw, price and list like v1.
//   - A product takes the angle v1 gave it (replacementAngle), not the illustrative piece's own turn.
//   - Choosing one of the piece's variants on a product brings the illustrative piece back, as v1 dropped the row.
//   - 「你改過的」 lists the product only, not a turn; its undo puts the room back as it was.
import '../../prototype/fast-route/test/three-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { seedCatalog } from '../../scripts/catalog-fixture.mjs';
import { catalogDocument } from '../../server/catalog-document.js';
import { createCatalogResolver } from '../../prototype/fast-route/lib/catalog-resolver.js';
import { adaptCatalogDocument } from '../../prototype/fast-route/lib/catalog-adapter.js';
import { installEditFurniture } from '../../prototype/fast-route/lib/edit-furniture-catalog.js';
import { apply, validate, setCatalog, emptyRoomState, normalizeRoomState } from '../../prototype/fast-route/lib/edit-commands.js';
import { roomLayout } from '../../prototype/fast-route/lib/layout.js';
import { convertV1ToV2 } from '../../prototype/fast-route/lib/room-convert.js';
import { placementEdits, placementKeys, setPlacementCatalog } from '../../prototype/fast-route/lib/placements-layout.js';
import { editedChanges, undoChange } from '../../prototype/fast-route/lib/editor-v2.js';
import { pieceRotation, productRotation, replacementAngle } from '../../prototype/fast-route/lib/furniture-catalog.js';

const folder = mkdtempSync(join(tmpdir(), 'ad102-'));
let doc;
try { seedCatalog({db:join(folder, 'catalog.sqlite')}); const db = new DatabaseSync(join(folder, 'catalog.sqlite')); try { doc = catalogDocument(db); } finally { db.close(); } }
finally { rmSync(folder, {recursive:true, force:true}); }
const catalog = createCatalogResolver(doc), adapted = adaptCatalogDocument(doc);
installEditFurniture(adapted.furniture); setCatalog(adapted.catalogue, adapted.library.items); setPlacementCatalog(catalog);

const living = {w:5.6, d:4.7, h:2.8, space:'客廳', key:'room', catalog};
const products = {sofa:'mock-sofa-05', table:'mock-table-01', chair:'mock-chair-05'};
const start = () => convertV1ToV2(living, emptyRoomState(), catalog).state;
const at = (state, key) => state.placements.find(p => placementKeys(state, catalog)[p.instanceId] === key);
const box = (edits, key) => { const p = roomLayout({...living, edits}).layout[key]; return {x:p.x, z:p.z, sx:p.sx, sz:p.sz, turn:p.turn ?? 0, product:p.productId ?? null}; };
const near = (a, b) => assert.deepEqual(Object.fromEntries(Object.entries(a).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v])),
  Object.fromEntries(Object.entries(b).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v])));
const run = (state, cmd) => {
  const verdict = validate({...living, edits:state, baselineState:start()}, cmd);
  assert.ok(verdict.ok, JSON.stringify(cmd) + ': ' + verdict.reason);
  return apply(state, cmd, {...living, edits:state, baselineState:start()});
};
/** The product as v1 put it in (oak.js catalogueSwap): a curatedItems row at replacementAngle. */
function v1WithProduct(key) {
  const item = catalog.item({itemId:products[key], variantIndex:0});
  const anchor = roomLayout({...living, edits:emptyRoomState()}).layout[key];
  const rotationDegrees = replacementAngle(key, anchor), odd = Math.round(rotationDegrees / 90) % 2 === 1;
  return normalizeRoomState({...emptyRoomState(), curatedItems:[{slotId:key, productId:products[key], name:item.name, variant:'試用',
    unitPriceTwd:1000, quantity:1, subtotalTwd:1000, dimensionsMm:{width:item.sizeMm.w, depth:item.sizeMm.d, height:item.sizeMm.h},
    placement:{x:anchor.x, z:anchor.z, sx:(odd ? item.sizeMm.d : item.sizeMm.w) / 1000, sz:(odd ? item.sizeMm.w : item.sizeMm.d) / 1000,
      height:item.sizeMm.h / 1000, rotationDegrees}}]});
}
/** The same product on a v2 room, as the page now asks for it. */
function v2WithProduct(key, state = start()) {
  const anchor = roomLayout({...living, edits:state}).layout[key];
  const rotationY = replacementAngle(key, anchor) * Math.PI / 180;
  return run(state, {op:'replaceCatalogFurniture', target:at(state, key).instanceId, selection:{itemId:products[key], variantIndex:0},
    rotationY, quote:{unitPriceTwd:1000, name:'試用', variant:'試用'}});
}

test('pieceRotation and productRotation undo each other; the sofa keeps its own angle', () => {
  for (const key of ['sofa', 'table', 'chair']) for (const deg of [0, 15, 90, 270]) {
    const a = deg * Math.PI / 180;
    assert.ok(Math.abs(Math.cos(pieceRotation(key, productRotation(key, a)) - a) - 1) < 1e-9, key + ' ' + deg);
  }
  assert.equal(productRotation('sofa', Math.PI / 2), Math.PI / 2);
  assert.equal(Math.round(productRotation('chair', 0) * 180 / Math.PI), 270);
  assert.equal(Math.round(productRotation('table', 0) * 180 / Math.PI), 90);
});

test('a trial product on a v2 room stands where and as v1 drew it (sofa, coffee table, chair)', () => {
  for (const key of ['sofa', 'table', 'chair']) {
    const v1 = v1WithProduct(key);
    const converted = convertV1ToV2(living, v1, catalog).state;
    const v2 = v2WithProduct(key);
    near(box(v2, key), box(v1, key));
    near(box(v2, key), box(converted, key));
    assert.equal(at(v2, key).rotationY, at(converted, key).rotationY, key + ': the same rotationY as the converted v1 room');
  }
});

test('the read view lists a v2 product as v1 saved it: footprint along the room, angle in degrees', () => {
  for (const key of ['sofa', 'table', 'chair']) {
    const row = placementEdits(v2WithProduct(key)).curatedItems.find(item => item.slotId === key);
    const v1Row = v1WithProduct(key).curatedItems[0];
    for (const field of ['sx', 'sz', 'rotationDegrees']) assert.equal(Math.round(row.placement[field] * 1e6) / 1e6, v1Row.placement[field], key + ' ' + field);
    assert.deepEqual(row.dimensionsMm, v1Row.dimensionsMm, key);
  }
});

test('replaceCatalogFurniture: rotationY is optional and must be a number', () => {
  const state = start(), sofa = at(state, 'sofa');
  const kept = apply(state, {op:'replaceCatalogFurniture', target:sofa.instanceId, selection:{itemId:products.sofa, variantIndex:0}}, living);
  assert.equal(at(kept, 'sofa').rotationY, sofa.rotationY, 'without it the pose is kept');
  const verdict = validate({...living, edits:state}, {op:'replaceCatalogFurniture', target:sofa.instanceId, selection:{itemId:products.sofa, variantIndex:0}, rotationY:'north'});
  assert.equal(verdict.ok, false);
});

test('「你改過的」: the product is the only row, and its undo gives the room back', () => {
  for (const key of ['sofa', 'table', 'chair']) {
    const base = start(), next = v2WithProduct(key, base);
    const changes = editedChanges(base, next, catalog);
    assert.deepEqual(changes.map(change => change.kind + ':' + change.key), ['product:' + key], key);
    const undone = undoChange(next, base, changes[0]);
    assert.deepEqual(undone.placements.filter(p => !p.attachedTo).map(({origin, ...p}) => p),
      base.placements.filter(p => !p.attachedTo).map(({origin, ...p}) => p), key + ': back as it was');
    // A product turned 15° afterwards: one product row and one turn of 15° (the chair has room to turn).
    if (key !== 'chair') continue;
    const turn = roomLayout({...living, edits:next}).layout[key].turn ?? 0;
    const turned = run(next, {op:'rotate', target:key, ry:turn + 15 * Math.PI / 180});
    const rows = editedChanges(base, turned, catalog);
    assert.deepEqual(rows.map(change => change.kind), ['product', 'rotated'], key);
    assert.equal(Math.round(rows[1].by * 180 / Math.PI), 15, key);
  }
});

test('a variant chosen on a product brings the illustrative piece back, as v1 dropped the product', () => {
  // The coffee table has two shapes: picking either on a product ends the product (v1: the curatedItems row goes).
  for (const variant of [0, 1]) {
    const v2 = run(v2WithProduct('table'), {op:'swap', target:'table', variant});
    const v1 = apply(v1WithProduct('table'), {op:'swap', target:'table', variant}, {...living, edits:v1WithProduct('table')});
    assert.equal(v1.curatedItems.length, 0, 'v1 drops the product');
    const p = at(v2, 'table');
    assert.deepEqual(p.selection, {itemId:'piece:table', variantIndex:variant});
    assert.equal(p.quote, undefined);
    near(box(v2, 'table'), box(v1, 'table'));
  }
  // The sofa is sized by its room: it comes back at the size it was created with.
  const base = start(), sofa = run(v2WithProduct('sofa', base), {op:'swap', target:'sofa', variant:0});
  assert.deepEqual(at(sofa, 'sofa').sizeMm, at(base, 'sofa').sizeMm);
  assert.equal(at(sofa, 'sofa').rotationY, at(base, 'sofa').rotationY);
});
