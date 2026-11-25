import './three-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { planFrame, footprintCorners } = await import('../lib/minimap.js');

test('小地圖：房間平面放進畫布，點的位置換回房間座標', () => {
  const f = planFrame({ w: 5, d: 4 }, 220, 180, 10);
  assert.equal(f.scale, 40);
  assert.deepEqual(f.toPx(0, 0), [110, 90]);
  assert.deepEqual(f.toPx(-2.5, -2), [10, 10]);
  assert.deepEqual(f.toRoom(150, 130), { x: 1, z: 1 });
  assert.equal(f.inside(5, 5), false);
  assert.equal(f.inside(110, 90), true);
});

test('小地圖：90° 的家具畫成對調後的外框；45° 畫成斜的', () => {
  const quarter = footprintCorners({ x: 0, z: 0, sx: 0.9, sz: 2, turn: Math.PI / 2 }).map(([x, z]) => [Math.round(x * 100) / 100, Math.round(z * 100) / 100]);
  assert.deepEqual(quarter.map(([x]) => Math.abs(x)), [0.45, 0.45, 0.45, 0.45]);
  const tilted = footprintCorners({ x: 0, z: 0, sx: 1, sz: 1, turn: Math.PI / 4 });
  assert.ok(tilted.some(([x, z]) => Math.abs(x) < 1e-9 && Math.abs(Math.abs(z) - Math.SQRT1_2) < 1e-9));
});
