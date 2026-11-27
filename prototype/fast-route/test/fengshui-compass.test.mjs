import { test } from 'node:test';
import assert from 'node:assert/strict';
import { angleGap, headingFrom, ROUGH_DIRECTIONS, steadyReader } from '../lib/fengshui/compass.js';
import { orientationFindings } from '../lib/fengshui.js';

test('iOS 用 webkitCompassHeading，其他用絕對方向的 alpha（逆時針）', () => {
  assert.equal(headingFrom({ webkitCompassHeading: 187 }), 187);
  assert.equal(headingFrom({ absolute: true, alpha: 173 }), 187);
  assert.equal(headingFrom({ absolute: true, alpha: 0 }), 0);
  // 橫拿手機時加上螢幕旋轉角度。
  assert.equal(headingFrom({ webkitCompassHeading: 350 }, 90), 80);
  // 不是絕對方向（只是相對開機時）就不能當指南針。
  assert.equal(headingFrom({ absolute: false, alpha: 10 }), null);
  assert.equal(headingFrom({ alpha: null, absolute: true }), null);
});

test('角度差跨過北方也算對', () => {
  assert.equal(angleGap(359, 1), 2);
  assert.equal(angleGap(90, 270), 180);
});

test('讀數拿穩 1.5 秒才採用，取平均到 0.5°', () => {
  const push = steadyReader();
  assert.equal(push(186, 0).value, null);
  assert.equal(push(188, 700).value, null);
  const done = push(187.4, 1400);
  assert.equal(done.current, 187.4);
  assert.equal(done.value, 187);
});

test('晃動超過 3° 就重新等', () => {
  const push = steadyReader();
  push(180, 0);
  push(190, 700);
  assert.equal(push(180, 1400).value, null);
  push(181, 2200);
  assert.equal(push(180, 2900).value, 180.5);
});

test('在北方附近平均不會跑到 180°', () => {
  const push = steadyReader();
  push(358, 0);
  push(2, 700);
  assert.equal(push(0, 1400).value, 0);
});

test('選大約方位：八宅照算，飛星改回待補資料', () => {
  assert.deepEqual(ROUGH_DIRECTIONS.map(([, deg]) => deg), [0, 45, 90, 135, 180, 225, 270, 315]);
  const [door, stars] = orientationFindings(180, 2025, { approx: true });
  assert.equal(door.status, '待覆核');
  assert.match(door.detail, /^依大約方位（大門朝南）估算，坎宅/);
  assert.equal(stars.status, '待補資料');
  assert.equal(stars.chart, undefined);
});
