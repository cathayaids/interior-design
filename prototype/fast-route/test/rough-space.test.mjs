import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roughRoomSize, ROUGH_SIZES, ROUGH_SHAPES } from '../lib/rough-space.js';
import { LIMITS, roomLayout } from '../lib/layout.js';

const usual = { 客廳: [5.6, 4.7], 臥室: [4, 3.7], 餐廳: [3.8, 3.8], 廚房: [3.2, 3.1], 衛浴: [2.2, 2.3], 書房: [3.6, 3.2] };

test('a medium square room keeps the usual floor area', () => {
  const { w, d } = roughRoomSize(usual.客廳, '中', '方正');
  assert.ok(Math.abs(w * d - 5.6 * 4.7) < 0.6, `${w} × ${d}`);
  assert.ok(w > d);
});

test('sizes order small < medium < large and a long room is longer and narrower', () => {
  for (const room of Object.values(usual)) {
    const [small, medium, large] = ['小', '中', '大'].map((size) => roughRoomSize(room, size, '方正'));
    assert.ok(small.w * small.d <= medium.w * medium.d && medium.w * medium.d < large.w * large.d);
    const long = roughRoomSize(room, '大', '長形'), square = roughRoomSize(room, '大', '方正');
    assert.ok(long.w > square.w && long.d < square.d, JSON.stringify({ long, square }));
  }
});

test('every combination stays inside the room limits, has one decimal, and gives a layout', () => {
  for (const [space, room] of Object.entries(usual)) {
    for (const size of Object.keys(ROUGH_SIZES)) for (const shape of Object.keys(ROUGH_SHAPES)) {
      const { w, d, ping } = roughRoomSize(room, size, shape);
      assert.ok(w >= LIMITS.w[0] && w <= LIMITS.w[1] && d >= LIMITS.d[0] && d <= LIMITS.d[1], `${space} ${size} ${shape}: ${w} × ${d}`);
      assert.equal(w, Math.round(w * 10) / 10);
      assert.equal(d, Math.round(d * 10) / 10);
      assert.ok(ping > 0);
      assert.ok(roomLayout({ w, d, h: 2.8, space }), `${space} ${size} ${shape}`);
    }
  }
});

test('a small bathroom is held at the smallest room the 3D view accepts', () => {
  assert.deepEqual(roughRoomSize(usual.衛浴, '小', '方正'), { w: 2, d: 2, ping: 1.2 });
});

test('unknown choices are rejected', () => {
  assert.throws(() => roughRoomSize(usual.客廳, '超大', '方正'), /unknown size/);
  assert.throws(() => roughRoomSize(usual.客廳, '中', 'L 形'), /unknown shape/);
});
