// AD-069: the one conversion from layout.js boxes to the catalogue frame (front +z, w = front width).
import test from 'node:test';
import assert from 'node:assert/strict';
import { FRONT_PLUS_X, catalogueFootprint, frameTurn, placementFromLayout } from '../lib/catalog-frame.js';
import { roomLayout } from '../lib/layout.js';

const SPACES = ['客廳', '臥室', '餐廳', '書房', '廚房', '衛浴'];
const keyOf = (piece) => String(piece.key ?? piece.t ?? '').split(':')[0];
function boxes(size) {
  const { layout } = roomLayout(size);
  const named = Object.entries(layout).filter(([, p]) => p && typeof p === 'object' && Number.isFinite(p.sx) && Number.isFinite(p.x))
    .map(([key, p]) => [key, p]);
  return [...named, ...(layout.fixtures ?? []).map((f) => [keyOf(f), f])];
}
// Front direction in the room for a turn about +Y (editor radians): local +z rotated by `turn`.
const front = (turn) => [Math.sin(turn), Math.cos(turn)].map((v) => Math.round(v));

test('every wall-bound piece of the default rooms ends up with its back on a wall and its front into the room', () => {
  const rooms = [...SPACES.map((space) => ({ w: 5, d: 4.2, h: 2.8, space })), { w: 5, d: 4.2, h: 2.8, space: '書房', deskByWindow: true }];
  const seen = new Set();
  for (const size of rooms) {
    const [L, R, B, F] = [-size.w / 2, size.w / 2, -size.d / 2, size.d / 2];
    for (const [key, box] of boxes(size)) {
      if (!FRONT_PLUS_X.includes(key) && key !== 'sideboard') continue;
      seen.add(key);
      const p = placementFromLayout(key, box);
      const [fx, fz] = front(p.turn);
      const back = [p.x - fx * p.size.d / 2, p.z - fz * p.size.d / 2];
      const wall = fx === 1 ? L : fx === -1 ? R : fz === 1 ? B : F;
      assert.ok(Math.abs((fx ? back[0] : back[1]) - wall) < 0.2, `${size.space} ${key}: back ${back} wall ${wall}`);
    }
  }
  assert.deepEqual([...seen].sort(), [...FRONT_PLUS_X, 'sideboard'].sort());
});

test('the bed: catalogue footprint is mattress width × length, its sides are the long sides', () => {
  const { layout } = roomLayout({ w: 5, d: 4.2, h: 2.8, space: '臥室' });
  const p = placementFromLayout('bed', layout.bed);
  assert.deepEqual(p.size, { w: layout.bed.sz, d: layout.bed.sx });
  assert.deepEqual(front(p.turn), [1, 0]);   // the foot points away from the headboard wall
  assert.deepEqual(catalogueFootprint('bed', { w: 2, d: 1.5 }), { w: 1.5, d: 2 });
  assert.deepEqual(catalogueFootprint('dchair', { w: 0.44, d: 0.46 }), { w: 0.44, d: 0.46 });
  assert.equal(frameTurn('table'), 0);
});

test('a dining chair keeps its own turn; layout turns must be quarters', () => {
  const p = placementFromLayout('dchair', { x: 0, z: 0, sx: 0.46, sz: 0.44, ry: Math.PI / 2 });
  assert.deepEqual(p.size, { w: 0.44, d: 0.46 });
  assert.throws(() => placementFromLayout('chair', { x: 0, z: 0, sx: 1, sz: 1, ry: 0.3 }), RangeError);
});
