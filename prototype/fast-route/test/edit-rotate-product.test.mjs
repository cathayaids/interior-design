// Turning a catalogue product in the editor: the command says where the piece should face, as for every other piece.
import assert from 'node:assert/strict';
import test from 'node:test';
import { curationRequest } from '../lib/curation.js';
import { catalogPlacement } from '../lib/furniture-catalog.js';
import { apply, emptyRoomState, normalizeRoomState } from '../lib/edit-commands.js';
import { roomLayout } from '../lib/layout.js';

const size = { w: 5.6, d: 4.7, h: 2.8, space: '客廳' };
const chair = { id: 'mock-chair-05', category: 'armchair', name: '無扶手休閒椅', variant: '米白細織布', priceTwd: 3900,
  dimensionsMm: { width: 520, depth: 590, height: 740 } };
const request = curationRequest({ ...size, style: 'nordic', budgetTwd: Number.MAX_SAFE_INTEGER, wall: '自然搭配' });
const row = catalogPlacement(chair, 'chair', roomLayout(size).layout.chair, [], request);
const withChair = normalizeRoomState({ ...emptyRoomState(), curatedItems: [{ ...row, dimensionsMm: chair.dimensionsMm }] });
const standing = edits => roomLayout({ ...size, edits }).layout.chair;
const degrees = turn => Math.round((turn ?? 0) * 180 / Math.PI * 100) / 100 % 360;
/** What the editor's buttons, the R key, the 3D ring and a sentence all send: the piece's angle plus the turn asked for. */
const turnBy = (edits, by) => apply(edits, { op: 'rotate', target: 'chair', ry: (standing(edits).turn ?? 0) + by * Math.PI / 180 }, { ...size, edits });

test('試用單椅本來朝 270°：再轉 15° 是 285°，不是 195°', () => {
  assert.equal(degrees(standing(withChair).turn), 270);
  const next = turnBy(withChair, 15);
  assert.equal(degrees(standing(next).turn), 285);
  assert.deepEqual([standing(next).sx, standing(next).sz], [0.59, 0.52], 'still nearest to 270°: sideways');
  assert.equal(degrees(next.rotations.chair), 15, 'kept as the turn away from the product\'s own angle');
});

test('試用單椅按四次「旋轉 90°」：0°、90°、180°，再回到 270°', () => {
  let edits = withChair;
  for (const want of [0, 90, 180, 270]) {
    edits = turnBy(edits, 90);
    const piece = standing(edits);
    assert.equal(degrees(piece.turn), want);
    assert.deepEqual([piece.sx, piece.sz], want % 180 ? [0.59, 0.52] : [0.52, 0.59], want + '°');
  }
  assert.equal(edits.rotations.chair, undefined, 'back at its own angle: nothing is stored');
});

test('示意款（沒有商品）照舊：轉到幾度就存幾度', () => {
  const plain = emptyRoomState();
  const next = apply(plain, { op: 'rotate', target: 'chair', ry: Math.PI / 4 }, { ...size, edits: plain });
  assert.equal(degrees(next.rotations.chair), 45);
  assert.equal(degrees(roomLayout({ ...size, edits: next }).layout.chair.turn), 45);
});
