import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomLayout } from '../lib/layout.js';
import { apply, describe, editableItems, emptyRoomState, normalizeRoomState, resizeAsSwap, snapSize, solidPieces, validate } from '../lib/edit-commands.js';
import { RESIZE, bedSize } from '../lib/edit-furniture-catalog.js';
import { designEstimate, RUG_BASE_M2 } from '../lib/estimate.js';
import { STYLES } from '../lib/taste.js';

const living = (edits = emptyRoomState()) => ({ w: 5, d: 4.2, h: 2.8, space: '客廳', edits });
const bedroom = (edits = emptyRoomState()) => ({ w: 4.2, d: 3.8, h: 2.7, space: '臥室', edits });
const run = (room, cmd) => {
  const verdict = validate(room, cmd);
  return { verdict, room: verdict.ok ? { ...room, edits: apply(room.edits, cmd, room) } : room };
};
const layoutOf = (room) => roomLayout(room).layout;
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg ?? ''} ${a} ≠ ${b}`);

test('resize: the rug takes a new size, keeps its centre and is saved in the room state', () => {
  const room = living();
  const before = layoutOf(room).rug;
  const { verdict, room: after } = run(room, { op: 'resize', target: 'rug', w: 2.4, d: 3.0 });
  assert.equal(verdict.ok, true, verdict.reason);
  assert.deepEqual(after.edits.sizes.rug, { w: 2.4, d: 3.0 });
  const rug = layoutOf(after).rug;
  near(rug.sx, 2.4); near(rug.sz, 3.0);
  // centre kept unless a wall pushes it back in
  assert.ok(rug.x - rug.sx / 2 >= -2.5 - 1e-9 && rug.x + rug.sx / 2 <= 2.5 + 1e-9);
  assert.ok(Math.abs(rug.z - before.z) < 0.5);
  assert.equal(describe({ op: 'resize', target: 'rug', w: 2.4, d: 3.0 }, room), '地毯改成 240 × 300 公分');
});

test('resize: the rug stays between 120 and 350 cm and never bigger than the room', () => {
  const room = living();
  assert.match(validate(room, { op: 'resize', target: 'rug', w: 1.1, d: 2 }).reason, /最小 120/);
  assert.match(validate(room, { op: 'resize', target: 'rug', w: 2, d: 3.6 }).reason, /最大 350/);
  const small = { ...living(), w: 3, d: 2.4 };
  const big = validate(small, { op: 'resize', target: 'rug', w: 3.2, d: 2.0 });
  assert.equal(big.ok, false);
  assert.match(big.reason, /放不下.*比房間/);
  // pieces without a resize rule refuse with a reason
  assert.match(validate(room, { op: 'resize', target: 'sofa', w: 1, d: 2 }).reason, /不能調整尺寸/);
  assert.equal(RESIZE.rug.step, 0.1);
});

test('snapSize: rug sizes go to 10 cm steps inside the limits, bed widths to standard sizes', () => {
  assert.deepEqual(snapSize('rug', 2.437, 0.9), { w: 2.4, d: 1.2 });
  assert.deepEqual(snapSize('rug', 9, 3.46), { w: 3.5, d: 3.5 });
  assert.deepEqual(snapSize('bed', 2.0, 1.62), { w: 2.0, d: 1.5 });
  assert.deepEqual(snapSize('bed', 2.0, 1.86), { w: 2.0, d: 1.9 });
  assert.equal(snapSize('sofa', 1, 1), null);
  assert.deepEqual(bedSize(1.2), [1.05, 1]);
});

test('resize: the bed snaps to a standard width and is stored as a variant swap', () => {
  const room = bedroom();
  const width = (r) => { const b = layoutOf(r).bed; return Math.min(b.sx, b.sz); };
  assert.equal(width(room), 1.5);
  const { verdict, room: king } = run(room, { op: 'resize', target: 'bed', w: 2.0, d: 1.86 });
  assert.equal(verdict.ok, true, verdict.reason);
  assert.equal(king.edits.variants.bed, 4);
  assert.deepEqual(king.edits.sizes, {});
  near(width(king), 1.9);
  // back to the room's own default width: the variant goes away instead of becoming 「雙人床 150」
  assert.deepEqual(resizeAsSwap({ op: 'resize', target: 'bed', w: 2, d: 1.5 }, king), { variant: 0, width: 1.5 });
  const back = run(king, { op: 'resize', target: 'bed', w: 2, d: 1.5 });
  assert.equal(back.verdict.ok, true, back.verdict.reason);
  assert.equal(back.room.edits.variants.bed, undefined);
  // asking for the size it already has says so
  assert.match(validate(room, { op: 'resize', target: 'bed', w: 2, d: 1.55 }).reason, /已經是 150/);
  assert.equal(describe({ op: 'resize', target: 'bed', w: 2, d: 1.05 }, room), '床換成單人床 105×200');
});

test('resize: a bed that would not fit is refused like a swap', () => {
  const tight = { w: 2.6, d: 2.4, h: 2.7, space: '臥室', edits: emptyRoomState() };
  const v = validate(tight, { op: 'resize', target: 'bed', w: 2, d: 1.9 });
  assert.equal(v.ok, false);
  assert.ok(v.reason.length > 0);
});

test('swap clears a custom size; resize clears a size variant', () => {
  const sized = apply(emptyRoomState(), { op: 'resize', target: 'rug', w: 2.2, d: 2.2 });
  assert.deepEqual(sized.sizes.rug, { w: 2.2, d: 2.2 });
  const swapped = apply(sized, { op: 'swap', target: 'rug', variant: 1 });
  assert.equal(swapped.sizes.rug, undefined);
  assert.equal(apply(swapped, { op: 'resize', target: 'rug', w: 2, d: 2 }).variants.rug, undefined);
});

test('old drafts without sizes still read; bad sizes are dropped', () => {
  const old = { v: 1, positions: {}, rotations: {}, removed: [], variants: {}, materials: {}, added: [], own: [], nextId: 1 };
  assert.deepEqual(normalizeRoomState(old).sizes, {});
  assert.deepEqual(normalizeRoomState({ sizes: { rug: { w: 2, d: 'x' }, bed: { w: 2, d: 1.5 } } }).sizes, { bed: { w: 2, d: 1.5 } });
  assert.doesNotThrow(() => layoutOf(living(old)));
});

test('nightstands: listed on their own, follow the bed until moved on their own', () => {
  const room = bedroom();
  const items = editableItems(room).map((i) => i.key);
  assert.ok(items.includes('nightA') && items.includes('nightB'));
  const a = editableItems(room).find((i) => i.key === 'nightA');
  assert.equal(a.movable, true);
  assert.equal(a.removable, true);
  const l0 = layoutOf(room);
  // move the bed: both follow
  const bedMoved = run(room, { op: 'move', target: 'bed', x: l0.bed.x, z: l0.bed.z + 0.2 });
  assert.equal(bedMoved.verdict.ok, true, bedMoved.verdict.reason);
  const l1 = layoutOf(bedMoved.room);
  near(l1.nightA.z - l0.nightA.z, l1.bed.z - l0.bed.z, 'nightA follows');
  // move nightA on its own: it detaches and stays when the bed moves again
  const spot = { x: l1.nightA.x + 0.5, z: l1.nightA.z };
  const own = run(bedMoved.room, { op: 'move', target: 'nightA', ...spot });
  assert.equal(own.verdict.ok, true, own.verdict.reason);
  const l2 = layoutOf(own.room);
  near(l2.nightA.x, spot.x); assert.equal(l2.nightA.detached, true);
  const again = run(own.room, { op: 'move', target: 'bed', x: l2.bed.x, z: l2.bed.z - 0.2 });
  const l3 = layoutOf(again.room);
  if (again.verdict.ok) {
    near(l3.nightA.x, spot.x, 'detached nightA stays'); near(l3.nightA.z, spot.z, 'detached nightA stays');
    near(l3.nightB.z - l2.nightB.z, l3.bed.z - l2.bed.z, 'nightB still follows');
  }
  // the bed's group no longer contains the detached one
  const groups = Object.fromEntries(solidPieces(roomLayout(own.room)).map((s) => [s.key, s.group]));
  assert.equal(groups.nightA, 'nightA');
  assert.equal(groups.nightB, 'bed');
});

test('nightstands: can be taken out and put back one at a time', () => {
  const room = bedroom();
  const out = run(room, { op: 'remove', target: 'nightB' });
  assert.equal(out.verdict.ok, true);
  const l = layoutOf(out.room);
  assert.equal(l.nightB, null);
  assert.ok(l.nightA);
  assert.equal(describe({ op: 'remove', target: 'nightB' }, room), '拿掉床頭櫃（門側）');
  const back = run(out.room, { op: 'restore', target: 'nightB' });
  assert.equal(back.verdict.ok, true);
  assert.ok(layoutOf(back.room).nightB);
});

test('estimate: a resized rug is priced by its area', () => {
  const look = { ...STYLES.warm, rug: '#c8b8a0' };
  const cond = { space: '客廳', ping: '8', age: '新成屋' };
  const furniture = (extra) => designEstimate(cond, { ...look, ...extra }).items.find((i) => i.key === 'furniture');
  const base = furniture({}), same = furniture({ rugArea: RUG_BASE_M2 }), big = furniture({ rugArea: RUG_BASE_M2 * 2 });
  near(same.low, base.low); near(same.high, base.high);
  near(big.low - base.low, 0.6); near(big.high - base.high, 1.8);
  assert.match(big.basis, /地毯 10\.4 m²/);
  // scale against this room's own rug wins over the 5.2 m² reference
  const scaled = furniture({ rugArea: 4, rugScale: 1.5 });
  near(scaled.low - base.low, 0.3); near(scaled.high - base.high, 0.9);
});
