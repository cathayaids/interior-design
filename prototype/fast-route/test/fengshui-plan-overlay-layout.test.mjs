// 風水頁平面圖方位標示的排版：每個預設格局×坪數×24 個座向、不規則與細長格局，標示都要畫出、至少 11px、互不重疊、
// 不壓線、九宮線與外框不漏、方位字在該宮；平面圖不比 5bb7783 小，只有排不出的例外才縮小。
//   node --test prototype/fast-route/test/fengshui-plan-overlay-layout.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FACINGS, LONG_FITTED, LONG_SAMPLES, LONG_SHRUNK, irregularCases, longCase, measure, presetCases, thickWallCase } from './fixtures/fengshui/overlay-checks.mjs';
import { usableHomePlan } from '../lib/home-model.js';
import { planGridPrerequisites } from '../lib/fengshui/plan-grid.js';

const BASE = JSON.parse(fs.readFileSync(new URL('./fixtures/fengshui/plan-scale-5bb7783.json', import.meta.url), 'utf8'));
const EXACT = 1e-9;

/** Draws one case and returns how much bigger (> 1) or smaller (< 1) the plan is than at 5bb7783. */
function check(key, home, facing, baseKey = key) {
  const result = measure(home, facing), name = `${key}|${facing}`;
  assert.ok(result, `${name}: grid not ok`);
  assert.deepEqual(result.clashes, [], name);
  const ratio = BASE[`${baseKey}|${facing}`] / result.viewWidth;
  assert.ok(Number.isFinite(ratio), `${name}: no 5bb7783 width`);
  assert.equal(Boolean(result.overlay.shrunk), ratio < 1 - EXACT, `${name}: shrunk=${result.overlay.shrunk} ratio=${ratio}`);
  return {ratio, shrunk:Boolean(result.overlay.shrunk), dirPx:result.dirPx};
}

test('預設格局 24 組×24 個座向：標示齊全不重疊，平面圖不比 5bb7783 小，沒有一組走例外', () => {
  let count = 0;
  for (const {key, home} of presetCases()) for (const facing of FACINGS) {
    const {shrunk} = check(key, home, facing);
    assert.equal(shrunk, false, `${key}|${facing}`);
    count++;
  }
  assert.equal(count, 576);
});

test('不規則格局（L 形、細長、斜牆）×24 個座向：同上，沒有一組走例外', () => {
  for (const {key, home} of irregularCases()) for (const facing of FACINGS) assert.equal(check(key, home, facing).shrunk, false, `${key}|${facing}`);
});

test('細長格局 40 m（寬 4、3、2.5 m）×24 個座向，以及需要細找才排得進的細長格局：同上，沒有一組走例外', () => {
  const shrunk = new Set(LONG_SHRUNK.map(item => item.join()));
  for (const [length, depth, facing] of LONG_SAMPLES.filter(item => !shrunk.has(item.join()))) {
    const {key, home} = longCase(length, depth);
    assert.equal(check(key, home, facing).shrunk, false, `${key}|${facing}`);
  }
  assert.equal(LONG_FITTED.length, 6);
});

test('上傳格局外牆厚 0.30、0.50 m（studio 8 坪輪廓，朝向 0°）：標示照常排出、字不壓到有厚度的牆，不走例外', () => {
  for (const thickness of [.3, .5]) {
    const {key, home} = thickWallCase('studio|8', thickness);
    assert.equal(usableHomePlan(home), true, key);
    assert.equal(planGridPrerequisites({homeModel:home, facing:0, approx:false}).status, 'ok', key);
    assert.ok(measure(home, 0).overlay, `${key}: no overlay`);
    // The 5bb7783 width does not depend on wall thickness (it read only the walls' lines), so the preset's width is the base.
    const {ratio, shrunk, dirPx} = check(key, home, 0, 'studio|8');
    assert.ok(dirPx >= 11 - EXACT, `${key}: ${dirPx}px`);
    assert.equal(shrunk, false, key);
    assert.ok(ratio >= 1 - EXACT, `${key}: ratio ${ratio}`);
  }
});

test('例外：76 m（細找也放不下的兩個座向）、72 m 的兩個座向與 80、96、128 m×4 m 正向四個座向，原比例排不出 → 標示照樣齊全不重疊、字 11px，平面圖只縮小一點（< 7%；字由 10px 加到 11px 後，128 m 長的家縮 6.5%）', () => {
  for (const [length, depth, facing] of LONG_SHRUNK) {
    const {key, home} = longCase(length, depth), {ratio, shrunk, dirPx} = check(key, home, facing);
    assert.equal(shrunk, true, `${key}|${facing}`);
    assert.ok(ratio < 1 && ratio > .93, `${key}|${facing}: ratio ${ratio}`);
    assert.ok(dirPx >= 11 - EXACT && dirPx < 11.01, `${key}|${facing}: ${dirPx}px`);
  }
});
