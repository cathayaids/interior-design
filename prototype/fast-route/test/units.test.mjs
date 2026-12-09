// AD-063: the catalogue's unit conversions — whole millimetres stored, metres at runtime, centimetres on screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mmToM, mToMm, formatCm, isWholeMm } from '../lib/units.js';

test('毫米→公尺→毫米：0 到 20 公尺每一個整數毫米都來回不變（沒有累積誤差）', () => {
  for (let mm = 0; mm <= 20000; mm++) {
    assert.equal(mToMm(mmToM(mm)), mm);
    assert.equal(mToMm(mmToM(-mm)), -mm || 0);
  }
});

test('試用商品 mock-chair-04 的 987、1023 毫米：換成公尺再換回來不變，顯示成 98.7、102.3 公分', () => {
  for (const mm of [987, 1023]) assert.equal(mToMm(mmToM(mm)), mm);
  assert.equal(mmToM(987), 0.987);
  assert.equal(mmToM(1023), 1.023);
  assert.equal(formatCm(987), '98.7');
  assert.equal(formatCm(1023), '102.3');
});

test('公尺→毫米→公尺：今天 library.json 和 render-assets.json 的每一個尺寸都完全相同', () => {
  const lib = JSON.parse(readFileSync(new URL('../assets/library/library.json', import.meta.url), 'utf8')).items;
  const metres = Object.values(lib).flatMap((v) => [v.sx, v.sy, v.sz]);
  assert.equal(metres.length, 192);
  for (const m of metres) assert.equal(mmToM(mToMm(m)), m, String(m));
  const products = JSON.parse(readFileSync(new URL('../../../catalog/render-assets.json', import.meta.url), 'utf8')).furniture;
  for (const p of products) for (const mm of [p.width_mm, p.depth_mm, p.height_mm]) assert.equal(mToMm(mmToM(mm)), mm, `${p.id} ${mm}`);
});

test('公尺→毫米：四捨五入到整數毫米，正負對稱，沒有 −0；浮點小誤差不會差一毫米', () => {
  assert.equal(mToMm(0.0004), 0);
  assert.equal(mToMm(0.0005), 1);
  assert.equal(mToMm(-0.0005), -1);
  assert.ok(Object.is(mToMm(-0.0001), 0));
  assert.equal(mToMm(0.1 + 0.2), 300);           // 0.30000000000000004
  assert.equal(mToMm(2.19), 2190);
  assert.equal(mToMm(1.2 * 3), 3600);            // 3.5999999999999996
});

test('公分顯示：整公分不帶小數，不足 1 公分和負數也對', () => {
  assert.equal(formatCm(2140), '214');
  assert.equal(formatCm(0), '0');
  assert.equal(formatCm(5), '0.5');
  assert.equal(formatCm(-5), '-0.5');
  assert.equal(formatCm(-1235), '-123.5');
  assert.equal(formatCm(3500), '350');
});

test('不是數字一律丟錯，不讓 NaN 默默寫進型錄', () => {
  for (const fn of [mmToM, mToMm, formatCm]) for (const bad of [NaN, Infinity, undefined, '987']) assert.throws(() => fn(bad), TypeError);
  assert.equal(isWholeMm(987), true);
  assert.equal(isWholeMm(98.7), false);
  assert.equal(isWholeMm('987'), false);
});
