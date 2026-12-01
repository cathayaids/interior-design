// Furniture outside its room (AD-004): the rule every room-state write runs. Pure, no database.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { normalizeRoomState } from '../../prototype/fast-route/lib/edit-commands.js';
import { fitRoomState, outsideRatio } from '../../server/furniture-fit.js';

// 客廳 5.6 × 4.7: walls at x = ±2.8, z = ±2.35. The coffee table is 0.62 × 1.05, the armchair 0.85 × 0.85.
const geometry = { w: 5.6, d: 4.7, h: 2.8 };
const living = (state, room = {}) => ({ key: 'living', space: '客廳', geometry, state: normalizeRoomState({ v: 1, ...state }), ...room });
const near = (a, b, eps = 1e-3) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

test('a piece inside the room is left alone', () => {
  const room = living({ positions: { table: { x: 0, z: 0 } } });
  const got = fitRoomState(room);
  assert.deepEqual(got.adjusted, []);
  assert.deepEqual(got.outside, []);
  assert.equal(got.state, room.state);
});

test('exactly half outside is pulled back in and listed in adjusted', () => {
  const got = fitRoomState(living({ positions: { table: { x: 2.8, z: 0 } } }));
  assert.deepEqual(got.outside, []);
  assert.deepEqual(got.adjusted, [{ room: 'living', id: 'table', from: { x: 2.8, z: 0 }, to: { x: 2.49, z: 0 } }]);
  assert.deepEqual(got.state.positions.table, { x: 2.49, z: 0 });
});

test('slightly more than half outside is reported, not written', () => {
  const got = fitRoomState(living({ positions: { table: { x: 2.81, z: 0 } } }));
  assert.deepEqual(got.adjusted, []);
  assert.equal(got.outside.length, 1);
  assert.deepEqual({ ...got.outside[0], outsideRatio: undefined },
    { room: 'living', id: 'table', label: '茶几', outsideRatio: undefined, removable: true });
  assert.ok(got.outside[0].outsideRatio > 0.5 && got.outside[0].outsideRatio < 0.53);
});

test('a piece completely outside reports ratio 1', () => {
  const got = fitRoomState(living({ positions: { table: { x: 999, z: -999 } } }));
  assert.equal(got.outside[0].outsideRatio, 1);
});

test('a quarter-turned piece uses its turned footprint', () => {
  // Turned 90°, the table is 1.05 along x: at x = 2.8 exactly half is outside, and it comes back to 2.8 − 0.525.
  const got = fitRoomState(living({ positions: { table: { x: 2.8, z: 0 } }, rotations: { table: Math.PI / 2 } }));
  assert.deepEqual(got.adjusted[0].to, { x: 2.275, z: 0 });
});

test('a piece turned 45° is measured by its real area, not its bounding box', () => {
  // The armchair turned 45° is a diamond with half-diagonal 0.601. At x = 2.6 its tip sticks out 0.401 past the wall:
  // 0.401² / 0.85² ≈ 22 % of its area (its bounding box would say 33 %). It is pulled back until the tip touches the wall.
  const got = fitRoomState(living({ positions: { chair: { x: 2.6, z: 0 } }, rotations: { chair: Math.PI / 4 } }));
  assert.deepEqual(got.outside, []);
  assert.deepEqual(got.adjusted[0].to, { x: 2.199, z: 0 });
  const diamond = { sx: 0.85, sz: 0.85, turn: Math.PI / 4 };
  near(outsideRatio(diamond, 2.6, 0, 5.6, 4.7), (0.85 / Math.SQRT2 - 0.2) ** 2 / 0.85 ** 2);
  near(outsideRatio(diamond, 2.8, 0, 5.6, 4.7), 0.5, 1e-9);
  assert.ok(outsideRatio(diamond, 2.9, 0, 5.6, 4.7) > 0.5);
});

test('own and added pieces are checked where they stand, in their own list', () => {
  const got = fitRoomState(living({
    own: [{ id: 'a', w: 100, d: 100, h: 50, x: 2.5, z: 0 }],       // 1 m box, 0.2 m past the wall: 20 %
    added: [{ id: 1, item: 'armchair', x: 3.0, z: 0 }],             // 0.8 m, 0.6 m past the wall: 75 %
  }));
  assert.deepEqual(got.adjusted, [{ room: 'living', id: 'own:a', from: { x: 2.5, z: 0 }, to: { x: 2.3, z: 0 } }]);
  assert.deepEqual(got.state.own[0], { id: 'a', w: 100, d: 100, h: 50, x: 2.3, z: 0 });
  assert.deepEqual(got.outside.map(({ id, outsideRatio: r }) => [id, r]), [['added:1', 0.75]]);
});

test('removal deletes the pieces the homeowner agreed to; clampAll pulls the rest back in', () => {
  const room = living({ positions: { table: { x: 999, z: 0 }, chair: { x: 0, z: 999 } }, own: [{ id: 'a', w: 100, d: 100, h: 50, x: 9, z: 0 }] });
  const got = fitRoomState(room, { remove: new Set(['table', 'own:a']), clampAll: true });
  assert.deepEqual(got.removed, ['table', 'own:a']);
  assert.ok(got.state.removed.includes('table'));
  assert.equal(got.state.positions.table, undefined);
  assert.deepEqual(got.state.own, []);
  assert.deepEqual(got.adjusted.map(({ id, to }) => [id, to]), [['chair', { x: 0, z: 1.925 }]]);
  assert.deepEqual(got.outside, []);
  assert.deepEqual(got.unknownRemovals, []);
});

test('a removal that names no such piece, a piece mostly inside, or a fixed piece is reported back', () => {
  const room = living({ positions: { table: { x: 2.7, z: 0 } } });
  assert.deepEqual(fitRoomState(room, { remove: new Set(['nope', 'table']) }).unknownRemovals, ['nope', 'table']);
  const dining = { key: 'dining', space: '餐廳', geometry: { w: 4, d: 3.5, h: 2.8 }, state: normalizeRoomState({ v: 1, positions: { dtable: { x: 99, z: 0 } } }) };
  const got = fitRoomState(dining, { remove: new Set(['dtable']) });
  assert.deepEqual(got.unknownRemovals, ['dtable']);
  assert.equal(got.outside[0].removable, false);
});

test('a room made smaller after placing furniture follows the same rule', () => {
  // The editor keeps positions when the room size changes (oak.js needsReplacing). Armchair placed at (2.2, 1.8) in
  // 5.6 × 4.7, then the room shrinks to 3.6 × 3.4: the chair is now almost entirely outside.
  const state = { positions: { chair: { x: 2.2, z: 1.8 } } };
  const shrunk = living(state, { geometry: { w: 3.6, d: 3.4, h: 2.8 } });
  assert.deepEqual(fitRoomState(living(state)).adjusted, []);
  const got = fitRoomState(shrunk);
  assert.equal(got.outside[0].id, 'chair');
  assert.ok(got.outside[0].outsideRatio > 0.9);
  assert.deepEqual(fitRoomState(shrunk, { clampAll: true }).state.positions.chair, { x: 1.375, z: 1.275 });
  assert.deepEqual(fitRoomState(shrunk, { remove: new Set(['chair']) }).state.removed, ['chair']);
});

test('stale keys (removed pieces, pieces this room does not have) are not checked', () => {
  const got = fitRoomState(living({ positions: { bed: { x: 99, z: 0 }, table: { x: 99, z: 0 } }, removed: ['table'] }));
  assert.deepEqual(got.outside, []);
  assert.deepEqual(got.adjusted, []);
});
