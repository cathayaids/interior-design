// A piece the homeowner turned to a free angle can still be replaced by a catalogue product at that angle.
import assert from 'node:assert/strict';
import test from 'node:test';
import { curationRequest } from '../lib/curation.js';
import { catalogPlacement, replacementAngle } from '../lib/furniture-catalog.js';
import { replacementVerdict, normalizeRoomState, emptyRoomState } from '../lib/edit-commands.js';
import { roomLayout } from '../lib/layout.js';

const size = { w: 5.6, d: 4.7, h: 2.8 };
const chair = { id: 'mock-chair-05', category: 'armchair', name: '無扶手休閒椅', variant: '米白細織布', priceTwd: 3900,
  dimensionsMm: { width: 520, depth: 590, height: 740 } };
const request = curationRequest({ ...size, style: 'nordic', budgetTwd: Number.MAX_SAFE_INTEGER, wall: '自然搭配' });
const { layout } = roomLayout(size);
const others = [layout.sofa, layout.table, layout.sideboard].filter(Boolean);
const at = rotationDegrees => catalogPlacement(chair, 'chair', { ...layout.chair, rotationDegrees }, others, request);

test('轉了 15 度的單椅仍可換成型錄商品，角度保留', () => {
  const row = at(285);   // the chair's own 270° plus a 15° turn in the editor
  assert.ok(row, 'a product is offered at a free angle');
  assert.equal(row.placement.rotationDegrees, 285);
  // The footprint is the one of the nearest quarter turn (270°: sideways), as the room layout expects.
  assert.deepEqual([row.placement.sx, row.placement.sz], [0.59, 0.52]);
  assert.deepEqual([at(15).placement.sx, at(15).placement.sz], [0.52, 0.59]);
  // The editor's collision test accepts it on the turned outline.
  const edits = normalizeRoomState({ ...emptyRoomState(), curatedItems: [{ ...row, dimensionsMm: chair.dimensionsMm }] });
  assert.equal(replacementVerdict({ ...size, space: '客廳', edits: emptyRoomState() }, edits, 'chair').ok, true);
});

test('四個正向仍照整套選物的規則，結果和原本相同', () => {
  for (const degrees of [0, 90, 180, 270]) {
    const row = at(degrees);
    assert.ok(row, degrees + '° fits');
    assert.deepEqual([row.placement.sx, row.placement.sz], degrees % 180 ? [0.59, 0.52] : [0.52, 0.59]);
  }
});

test('轉過角度後輪廓超出牆面或壓到保留區時不提供', () => {
  const wall = { ...layout.chair, x: size.w / 2 - 0.27, rotationDegrees: 285 };   // the turned outline is wider than the gap to the wall
  assert.equal(catalogPlacement(chair, 'chair', wall, others, request), null);
  const zone = request.reserved[0];
  assert.equal(catalogPlacement(chair, 'chair', { ...layout.chair, x: zone.x, z: zone.z, rotationDegrees: 285 }, others, request), null);
  assert.equal(catalogPlacement({ ...chair, dimensionsMm: { ...chair.dimensionsMm, height: 3000 } }, 'chair', { ...layout.chair, rotationDegrees: 285 }, others, request), null);
});

test('換上的商品接手原本那件的朝向：示意款的轉角加在商品的預設角度上，商品則沿用自己的角度', () => {
  const turn = degrees => degrees * Math.PI / 180;
  // The illustrative chair faces the sofa at turn 0, as a chair product does at its default 270°.
  assert.equal(replacementAngle('chair', {}), 270);
  assert.equal(replacementAngle('chair', { turn: turn(15) }), 285);
  assert.equal(replacementAngle('sofa', { turn: turn(90) }), 180);
  assert.equal(replacementAngle('table', { turn: turn(350) }), 80);
  // A product already stands at its own angle.
  assert.equal(replacementAngle('chair', { curated: true, turn: turn(195) }), 195);
  assert.equal(replacementAngle('sofa', { curated: true, turn: turn(90) }), 90);
  // The footprint the product gets is the one the illustrative piece had: same side along the wall.
  const turned = roomLayout({ ...size, edits: normalizeRoomState({ ...emptyRoomState(), rotations: { chair: turn(15) } }) }).layout.chair;
  const row = catalogPlacement(chair, 'chair', { ...turned, rotationDegrees: replacementAngle('chair', turned) }, others, request);
  assert.equal(row.placement.rotationDegrees, 285);
  assert.deepEqual([row.placement.sx, row.placement.sz], [0.59, 0.52]);
});
