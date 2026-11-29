import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomLayout } from '../lib/layout.js';
import { AISLE, aisleWidth, apply, describe, editableItems, emptyRoomState, findFreeSpot, findPiece, normalizeRoomState, solidPieces, validate } from '../lib/edit-commands.js';

const living = (edits = emptyRoomState()) => ({ w: 5, d: 4.2, h: 2.8, space: '客廳', edits });
const bedroom = (edits = emptyRoomState()) => ({ w: 4.2, d: 3.8, h: 2.7, space: '臥室', edits });
const run = (room, cmd) => {
  const verdict = validate(room, cmd);
  return { verdict, room: verdict.ok ? { ...room, edits: apply(room.edits, cmd, room) } : room };
};
const layoutOf = (room) => roomLayout(room).layout;

test('every piece in the layout carries its edit key', () => {
  const l = layoutOf(living());
  for (const key of ['sofa', 'table', 'chair', 'rug', 'pendant']) assert.equal(l[key].key, key);
  const dining = layoutOf({ w: 3.4, d: 3, h: 2.8, space: '餐廳', edits: emptyRoomState() });
  assert.equal(dining.anchor.key, 'dtable');
  assert.deepEqual(dining.fixtures.filter((f) => f.t === 'dchair').map((f) => f.key), ['dchair:0', 'dchair:1', 'dchair:2', 'dchair:3']);
});

test('move: inside the walls passes, overlapping is blocked, the wall clamps with a warning', () => {
  const room = living();
  const sofa = layoutOf(room).sofa;
  const ok = run(room, { op: 'move', target: 'sofa', x: sofa.x, z: sofa.z + 0.1 });
  assert.equal(ok.verdict.ok, true, ok.verdict.reason);
  assert.ok(Math.abs(layoutOf(ok.room).sofa.z - (sofa.z + 0.1)) < 1e-6);
  const table = layoutOf(room).table;
  const hit = validate(room, { op: 'move', target: 'sofa', x: table.x, z: table.z });
  assert.equal(hit.ok, false);
  assert.match(hit.reason, /重疊/);
  const wall = validate(room, { op: 'move', target: 'sofa', x: -9, z: sofa.z });
  assert.equal(wall.ok, false, 'already against the wall: nothing to move');
  assert.match(wall.reason, /邊界/);
  const far = validate(room, { op: 'move', target: 'chair', x: 9, z: layoutOf(room).chair.z });
  assert.equal(far.ok, true, far.reason);
  assert.ok(far.clamped && far.warnings.some((w) => /邊界/.test(w)));
});

test('move keeps the walkway: below 60 cm is blocked, 60–75 cm is a warning', () => {
  const room = bedroom();
  const l = layoutOf(room);
  const before = aisleWidth(roomLayout(room));
  assert.ok(before >= AISLE.min, 'the generated bedroom has a walkway');
  // Push the armchair-free bedroom's bed into the middle of the room so it blocks the way to the wardrobe.
  let blocked = null, tight = null;
  for (let x = l.bed.x; x <= 2.1 && !(blocked && tight); x += 0.05) {
    const v = validate(room, { op: 'move', target: 'bed', x, z: l.bed.z });
    if (!v.ok && /走道不足/.test(v.reason)) blocked ??= v;
    if (v.ok && v.warnings.some((w) => /有點擠/.test(w))) tight ??= v;
  }
  assert.ok(blocked, 'some bed position leaves less than 60 cm');
  assert.match(blocked.reason, /至少需要 60 公分/);
  assert.ok(tight, 'some bed position leaves 60–75 cm');
});

test('rotate: 90° steps, footprint swaps, the bedside tables turn with the bed', () => {
  const room = bedroom();
  const l = layoutOf(room);
  const { verdict, room: turned } = run(room, { op: 'rotate', target: 'chair', ry: Math.PI / 2 });
  assert.equal(verdict.ok, true, verdict.reason);
  assert.equal(layoutOf(turned).chair.turn, Math.PI / 2);
  const wide = { w: 6, d: 5, h: 2.8, space: '臥室', edits: emptyRoomState() };
  const moved = run(wide, { op: 'move', target: 'bed', x: 0, z: 0.3 });
  const bedTurn = run(moved.room, { op: 'rotate', target: 'bed', ry: Math.PI / 2 });
  assert.equal(bedTurn.verdict.ok, true, bedTurn.verdict.reason);
  const bed = layoutOf(bedTurn.room).bed, base = layoutOf(moved.room).bed;
  assert.ok(Math.abs(bed.sx - base.sz) < 1e-9 && Math.abs(bed.sz - base.sx) < 1e-9, 'footprint swapped');
  const night = layoutOf(bedTurn.room).nightA;
  assert.ok(Math.abs(night.x - bed.x) > 0.5, 'bedside table moved round to the new head side');
  assert.equal(normalizeRoomState(bedTurn.room.edits).rotations.bed, Math.PI / 2);
  assert.equal(validate(room, { op: 'rotate', target: 'rug', ry: Math.PI / 2 }).ok, false, 'rugs do not rotate');
  assert.ok(l.bed);
});

test('kitchen and bathroom fixtures can change style but never move, turn or go', () => {
  const bath = { w: 2.2, d: 2.3, h: 2.6, space: '衛浴', edits: emptyRoomState() };
  for (const cmd of [{ op: 'move', target: 'toilet', x: 0, z: 0 }, { op: 'rotate', target: 'vanity', ry: Math.PI / 2 }, { op: 'remove', target: 'shower' }]) {
    const v = validate(bath, cmd);
    assert.equal(v.ok, false, cmd.op);
    assert.match(v.reason, /給排水，需專業評估/);
  }
  const swap = run(bath, { op: 'swap', target: 'vanity', variant: 2 });
  assert.equal(swap.verdict.ok, true, swap.verdict.reason);
  assert.equal(layoutOf(swap.room).anchor.sz, 1.0);
  assert.equal(validate(bath, { op: 'material', target: 'vanity', material: 'stone' }).ok, true);
  const kitchen = { w: 3, d: 3, h: 2.6, space: '廚房', edits: emptyRoomState() };
  assert.equal(validate(kitchen, { op: 'material', target: 'counter', material: 'veneer' }).ok, true);
  assert.equal(validate(kitchen, { op: 'move', target: 'counter', x: 0, z: 0 }).ok, false);
});

test('remove and restore work in every room; removed pieces leave the geometry', () => {
  for (const [space, key] of [['客廳', 'rug'], ['臥室', 'chair'], ['餐廳', 'plant'], ['書房', 'rug']]) {
    const room = { w: 4.4, d: 3.8, h: 2.8, space, edits: emptyRoomState() };
    assert.ok(findPiece(layoutOf(room), key), `${space} has a ${key}`);
    const gone = run(room, { op: 'remove', target: key });
    assert.equal(gone.verdict.ok, true);
    assert.equal(findPiece(layoutOf(gone.room), key), null, `${space} ${key} removed`);
    const back = run(gone.room, { op: 'restore', target: key });
    assert.equal(back.verdict.ok, true, back.verdict.reason);
    assert.ok(findPiece(layoutOf(back.room), key));
  }
  // Every piece the panel offers to remove really leaves the geometry the plan, the 3D view and the drawings draw
  // (QA: the living room's 盆栽 read 「已拿掉」 and left the quote, but stayed in 3D and on the plan).
  for (const space of ['客廳', '臥室', '書房', '餐廳']) {
    const room = { w: 5.6, d: 4.7, h: 2.8, space, edits: emptyRoomState() };
    for (const item of editableItems(room).filter((i) => i.piece && i.removable)) {
      const gone = run(room, { op: 'remove', target: item.key });
      assert.equal(gone.verdict.ok, true, `${space} ${item.key}: ${gone.verdict.reason}`);
      assert.equal(findPiece(layoutOf(gone.room), item.key), null, `${space} ${item.label} removed from the geometry`);
      assert.ok(findPiece(layoutOf(run(gone.room, { op: 'restore', target: item.key }).room), item.key), `${space} ${item.label} comes back`);
    }
  }
  assert.equal(validate(bedroom(), { op: 'restore', target: 'chair' }).ok, false, 'nothing to put back');
  assert.equal(validate(bedroom(), { op: 'remove', target: 'nothing' }).ok, false);
});

test('add finds a free spot by a wall; own pieces enter the geometry and can move', () => {
  const room = living();
  const added = run(room, { op: 'add', item: 'bookshelf' });
  assert.equal(added.verdict.ok, true, added.verdict.reason);
  const shelf = layoutOf(added.room).added[0];
  assert.equal(shelf.key, 'added:1');
  const others = solidPieces(roomLayout(room));
  const hit = (a, b) => Math.abs(a.x - b.x) < (a.sx + b.sx) / 2 - 1e-3 && Math.abs(a.z - b.z) < (a.sz + b.sz) / 2 - 1e-3;
  assert.ok(!others.some((o) => hit(o, shelf)), 'the new shelf does not overlap anything');
  const own = run(added.room, { op: 'own', w: 68, d: 72, h: 76 });
  assert.equal(own.verdict.ok, true, own.verdict.reason);
  const mine = layoutOf(own.room).own[0];
  assert.equal(mine.key, 'own:2');
  assert.ok(Math.abs(mine.sx - 0.68) < 1e-9 && mine.own);
  assert.equal(validate(own.room, { op: 'own', w: 60, d: 60, h: 400 }).ok, false, 'taller than the ceiling');
  assert.equal(validate(room, { op: 'add', item: 'piano' }).ok, false);
  assert.equal(findFreeSpot({ w: 2, d: 2, h: 2.4, space: '衛浴', edits: emptyRoomState() }, 1.8, 1.8), null, 'nothing that big fits a small bathroom');
});

test('swap changes size and is checked like a move; materials and finishes are recorded', () => {
  const room = bedroom();
  const king = run(room, { op: 'swap', target: 'bed', variant: 2 });
  assert.equal(king.verdict.ok, true, king.verdict.reason);
  assert.equal(layoutOf(king.room).bed.sz, 1.8);
  assert.ok(Math.abs(layoutOf(king.room).bed.x - layoutOf(king.room).bed.sx / 2 + 2.1) < 1e-9, 'the bed head stays on the wall');
  assert.equal(validate(room, { op: 'swap', target: 'bed', variant: 9 }).ok, false);
  const wall = run(room, { op: 'material', target: 'wall', material: 'sage' });
  assert.equal(wall.verdict.ok, true);
  assert.equal(wall.room.edits.materials.wall, 'sage');
  assert.equal(validate(room, { op: 'material', target: 'floor', material: 'gold' }).ok, false);
});

test('reset clears the room or just the positions', () => {
  let room = living();
  room = run(room, { op: 'move', target: 'chair', x: 1.5, z: 0.6 }).room;
  room = run(room, { op: 'material', target: 'wall', material: 'warm' }).room;
  const positions = apply(room.edits, { op: 'reset', scope: 'positions' });
  assert.deepEqual(positions.positions, {});
  assert.equal(positions.materials.wall, 'warm');
  assert.deepEqual(apply(room.edits, { op: 'reset', scope: 'room' }), emptyRoomState());
});

test('old drafts open: legacy positions, removed Set and own pieces are folded in; junk is dropped', () => {
  const st = normalizeRoomState(undefined, { positions: { sofa: { x: -2, z: 0.5 } }, removed: new Set(['chair']), own: [{ w: 68, d: 72, h: 76 }] });
  assert.deepEqual(st.positions.sofa, { x: -2, z: 0.5 });
  assert.deepEqual(st.removed, ['chair']);
  assert.equal(st.own.length, 1);
  const junk = normalizeRoomState({ positions: { a: { x: 'no' } }, rotations: { b: 'x' }, variants: { c: -1 }, added: [{ item: 'piano', id: 1 }] });
  assert.deepEqual([junk.positions, junk.rotations, junk.variants, junk.added], [{}, {}, {}, []]);
  const round = normalizeRoomState(JSON.parse(JSON.stringify(apply(emptyRoomState(), { op: 'add', item: 'lamp', x: 1, z: 1 }))));
  assert.equal(round.added[0].label, '立燈');
  assert.equal(round.nextId, 2);
});

test('editableItems lists every room\'s furniture and finishes, fixed ones marked', () => {
  const keys = (space) => editableItems({ w: 3.6, d: 3.4, h: 2.8, space, edits: emptyRoomState() });
  assert.deepEqual(keys('衛浴').filter((i) => !i.finish).map((i) => [i.key, i.fixed]), [['vanity', true], ['toilet', true], ['shower', true]]);
  assert.ok(keys('餐廳').some((i) => i.key === 'dtable' && i.movable));
  assert.deepEqual(keys('臥室').filter((i) => i.finish).map((i) => i.key), ['wall', 'floor', 'cabinet']);
  const gone = { w: 4.4, d: 3.8, h: 2.8, space: '臥室', edits: { ...emptyRoomState(), removed: ['rug'] } };
  assert.equal(editableItems(gone).find((i) => i.key === 'rug').removed, true, 'removed pieces stay listed so they can come back');
  assert.match(describe({ op: 'swap', target: 'bed', variant: 2 }, { space: '臥室' }), /加大雙人床/);
});
