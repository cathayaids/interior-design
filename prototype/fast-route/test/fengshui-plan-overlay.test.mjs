// 風水頁平面圖的方位標示（lib/fengshui/plan-overlay.js）：九宮分界、八方名稱、推定大門，以及 grid／home 一致性檢查。
//   node --test prototype/fast-route/test/fengshui-plan-overlay.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOOR_LABEL, FONT_SHARE, LayoutMismatchError, OVERLAY_FONT, READABLE_SHARE, planOverlay, textHalfSize } from '../lib/fengshui/plan-overlay.js';
import { frontDoor, planBearing, planGridPrerequisites } from '../lib/fengshui/plan-grid.js';
import { wholeHomePlan } from '../lib/home-plan-svg.js';
import { presetHome } from './fixtures/home-plan-svg/cases.mjs';
import { planBox } from './fixtures/fengshui/overlay-checks.mjs';

const EXACT = 1e-9;
const HOME = presetHome('2r1l', 25);
const near = (actual, expected, tolerance, label) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} vs ${expected}`);
const nearPoint = (actual, expected, label) => { near(actual[0], expected[0], EXACT, `${label} x`); near(actual[1], expected[1], EXACT, `${label} z`); };
const angleNear = (actual, expected, label) => near(((actual - expected + 540) % 360) - 180, 0, EXACT, label);

function gridOf(home, facing, approx = false) {
  const result = planGridPrerequisites({homeModel:home, facing, approx});
  assert.equal(result.status, 'ok', JSON.stringify(result));
  return result.grid;
}

/* ---------- reading the markup back ---------- */

const attrs = tag => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value]));
const tags = (markup, marker) => [...markup.matchAll(new RegExp(`<\\w+ ${marker}[^>]*>`, 'g'))].map(([tag]) => attrs(tag));
const numbers = text => text.trim().split(/[\s,]+/).map(Number);

function read(overlay) {
  const {markup} = overlay;
  const segments = marker => tags(markup, marker).map(line => [[+line.x1, +line.y1], [+line.x2, +line.y2]]);
  const frame = segments('data-feng-frame'), lines = segments('data-feng-line');
  const directions = [...markup.matchAll(/<text data-feng-direction="(\w+)"([^>]*)>([^<]*)<\/text>/g)]
    .map(([, key, rest, name]) => ({key, name, at:[+attrs(rest).x, +attrs(rest).y], font:+attrs(rest)['font-size']}));
  const circle = tags(markup, 'data-feng-door')[0];
  const path = numbers(tags(markup, 'data-feng-arrow')[0].d.replace(/[ML]/g, ' '));
  const label = markup.match(/<text data-feng-door-label=""([^>]*)>([^<]*)<\/text>/);
  return {
    frame, lines, directions,
    circle:{center:[+circle.cx, +circle.cy], r:+circle.r},
    arrow:{start:[path[0], path[1]], tip:[path[2], path[3]], wings:[[path[4], path[5]], [path[8], path[9]]]},
    label:{text:label[2], at:[+attrs(label[1]).x, +attrs(label[1]).y], font:+attrs(label[1])['font-size']},
  };
}

const boxOf = (text, [x, z], font) => { const [hw, hh] = textHalfSize(text, font); return {x0:x - hw, x1:x + hw, z0:z - hh, z1:z + hh}; };
const overlaps = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;
/** Does the segment a–b cross or touch the box? (Liang–Barsky clip.) */
function segmentHitsBox([a, b], box) {
  let t0 = 0, t1 = 1;
  const d = [b[0] - a[0], b[1] - a[1]];
  for (const [p, q] of [[-d[0], a[0] - box.x0], [d[0], box.x1 - a[0]], [-d[1], a[1] - box.z0], [d[1], box.z1 - a[1]]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return true;
}
const viewBoxOf = svg => numbers(svg.match(/viewBox="([^"]+)"/)[1]);
const inView = ([x, z], [vx, vz, vw, vd]) => x >= vx - EXACT && x <= vx + vw + EXACT && z >= vz - EXACT && z <= vz + vd + EXACT;

/* ---------- the inferred door ---------- */

test('大門圈與箭頭：180°、37° 下圈心是開口中點，箭頭朝外，轉到正北後指向量到的度數', () => {
  const {door} = frontDoor(HOME);
  for (const facing of [180, 37]) {
    const grid = gridOf(HOME, facing), drawn = read(planOverlay(grid, HOME));
    nearPoint(drawn.circle.center, door.midpoint, `${facing} circle`);
    nearPoint(drawn.arrow.start, door.midpoint, `${facing} arrow start`);
    const length = Math.hypot(drawn.arrow.tip[0] - door.midpoint[0], drawn.arrow.tip[1] - door.midpoint[1]);
    assert.ok(length > drawn.circle.r, `${facing} the arrow leaves the circle`);
    nearPoint(drawn.arrow.tip, [door.midpoint[0] + door.outward[0] * length, door.midpoint[1] + door.outward[1] * length], `${facing} tip`);
    const [a, b] = [grid.toNorthUp(drawn.arrow.start), grid.toNorthUp(drawn.arrow.tip)];
    angleNear(planBearing([b[0] - a[0], b[1] - a[1]]), facing, `${facing} turned to north up`);
    assert.equal(drawn.label.text, DOOR_LABEL);
    assert.equal(drawn.label.text, '大門（推定）');
  }
});

/* ---------- the grid and the home must be the same layout ---------- */

test('一致性：25 坪的 grid 配 30 坪的 home → 丟 Error（大門編號相同，只比編號會漏掉）', () => {
  const small = presetHome('2r1l', 25), large = presetHome('2r1l', 30);
  const a = frontDoor(small).door, b = frontDoor(large).door;
  assert.equal(a.openingId, b.openingId);
  assert.equal(a.wallId, b.wallId);
  assert.equal(a.openingId, 'plan-opening-5');
  assert.throws(() => planOverlay(gridOf(small, 180), large), LayoutMismatchError);
});

test('一致性：不同格局（2房1廳 25 坪的 grid 配 3房2廳 30 坪）→ 丟 Error；同一份 home 在 180°、37° 都通過', () => {
  assert.throws(() => planOverlay(gridOf(HOME, 180), presetHome('3r2l', 30)), LayoutMismatchError);
  for (const facing of [180, 37]) assert.doesNotThrow(() => planOverlay(gridOf(HOME, facing), HOME), `${facing}`);
  // 檢查用 grid 自己的 facing 重算，不同度數的 grid 各自通過；大約方位也一樣。
  assert.doesNotThrow(() => planOverlay(gridOf(HOME, 90, true), HOME));
  // 結構相同的複本（不是同一個物件）也通過。
  assert.doesNotThrow(() => planOverlay(gridOf(HOME, 180), structuredClone(HOME)));
});

/* ---------- the nine palaces and the eight directions ---------- */

const insideBox = ([x, z], b) => x >= b.x0 - EXACT && x <= b.x1 + EXACT && z >= b.z0 - EXACT && z <= b.z1 + EXACT;

test('九宮分界與外框：只畫在平面圖範圍內；轉正後外框在 grid.bounds 的邊上，分界在 grid.cells 的三等分座標上，兩直兩橫都有畫', () => {
  for (const facing of [180, 37]) {
    const grid = gridOf(HOME, facing), drawn = read(planOverlay(grid, HOME)), plan = planBox(HOME);
    const {x0, x1, z0, z1} = grid.bounds;
    const cell = key => grid.cells.find(item => item.key === key);
    const xs = [cell('northwest').x1, cell('north').x1], zs = [cell('northwest').z1, cell('west').z1];
    const on = (value, target) => Math.abs(value - target) <= 1e-6;
    /** Which full north-up line a drawn segment lies on (both ends on it), or null. */
    const lineOf = (segment, lines) => lines.findIndex(([axis, value]) => segment.map(grid.toNorthUp).every(point => on(point[axis], value)));

    // 外框只留落在平面圖範圍內的部分：37° 時轉正的外框整圈在範圍外，一段都不畫；180° 時與範圍的邊重合。
    if (facing === 180) assert.ok(drawn.frame.length >= 1, `${facing} frame drawn`);
    for (const segment of drawn.frame) {
      assert.ok(segment.every(point => insideBox(point, plan)), `${facing} frame segment inside the plan`);
      assert.notEqual(lineOf(segment, [[0, x0], [0, x1], [1, z0], [1, z1]]), -1, `${facing} frame segment on grid.bounds`);
    }
    const thirds = [[0, xs[0]], [0, xs[1]], [1, zs[0]], [1, zs[1]]], seen = new Set();
    for (const segment of drawn.lines) {
      assert.ok(segment.every(point => insideBox(point, plan)), `${facing} divider inside the plan`);
      const index = lineOf(segment, thirds);
      assert.notEqual(index, -1, `${facing} divider on a third`);
      seen.add(index);
    }
    assert.equal(seen.size, 4, `${facing} two vertical and two horizontal dividers`);
  }
});

test('八方：8 個不同的完整名稱，轉正後各在自己的宮、在平面圖範圍外，字框互不重疊也不碰線；中宮不標', () => {
  const names = {north:'北', northeast:'東北', east:'東', southeast:'東南', south:'南', southwest:'西南', west:'西', northwest:'西北'};
  const palace = ([x, z], {x0, x1, z0, z1}) => {
    const col = x < x0 + (x1 - x0) / 3 ? 0 : x > x0 + (x1 - x0) * 2 / 3 ? 2 : 1;
    const row = z < z0 + (z1 - z0) / 3 ? 0 : z > z0 + (z1 - z0) * 2 / 3 ? 2 : 1;
    return [['northwest', 'north', 'northeast'], ['west', 'center', 'east'], ['southwest', 'south', 'southeast']][row][col];
  };
  for (const facing of [180, 37]) {
    const grid = gridOf(HOME, facing), drawn = read(planOverlay(grid, HOME)), plan = planBox(HOME);
    assert.equal(drawn.directions.length, 8);
    assert.deepEqual(Object.fromEntries(drawn.directions.map(item => [item.key, item.name])), names);
    assert.equal(new Set(drawn.directions.map(item => item.name)).size, 8);
    assert.ok(!drawn.directions.some(item => item.name === '中'));
    for (const item of drawn.directions) assert.equal(palace(grid.toNorthUp(item.at), grid.bounds), item.key, `${facing} ${item.key} palace`);

    const boxes = drawn.directions.map(item => ({key:item.key, box:boxOf(item.name, item.at, item.font)}));
    const segments = [...drawn.frame, ...drawn.lines];
    for (const [i, a] of boxes.entries()) {
      assert.ok(!overlaps(a.box, plan), `${facing} ${a.key} is on the plan`);
      for (const b of boxes.slice(i + 1)) assert.ok(!overlaps(a.box, b.box), `${facing} ${a.key} × ${b.key}`);
      for (const segment of segments) assert.ok(!segmentHitsBox(segment, a.box), `${facing} ${a.key} touches a line`);
    }
    // 大門字樣也不壓到八方字。
    const doorBox = boxOf(drawn.label.text, drawn.label.at, drawn.label.font);
    for (const item of boxes) assert.ok(!overlaps(doorBox, item.box), `${facing} door label × ${item.key}`);
  }
});

/* ---------- the view grows, names and pins keep their size ---------- */

test('points 涵蓋外框、分界、八方字框、大門字框、圈與箭頭；八方字在平面圖外，需要擴框，全部 points 都在 viewBox 內', () => {
  const plainView = viewBoxOf(wholeHomePlan(HOME, null, []));
  for (const facing of [180, 37]) {
    const grid = gridOf(HOME, facing), overlay = planOverlay(grid, HOME), drawn = read(overlay);
    const has = point => overlay.points.some(item => Math.hypot(item[0] - point[0], item[1] - point[1]) <= EXACT);
    const corners = box => [[box.x0, box.z0], [box.x1, box.z0], [box.x1, box.z1], [box.x0, box.z1]];
    for (const point of [...drawn.frame, ...drawn.lines].flat()) assert.ok(has(point), `${facing} line end`);
    for (const item of drawn.directions) for (const point of corners(boxOf(item.name, item.at, item.font))) assert.ok(has(point), `${facing} ${item.key} box`);
    for (const point of corners(boxOf(drawn.label.text, drawn.label.at, drawn.label.font))) assert.ok(has(point), `${facing} door label box`);
    const [cx, cz] = drawn.circle.center, r = drawn.circle.r;
    for (const point of [[cx - r, cz - r], [cx + r, cz + r]]) assert.ok(has(point), `${facing} circle box`);
    for (const point of [drawn.arrow.tip, ...drawn.arrow.wings]) assert.ok(has(point), `${facing} arrow`);

    const view = viewBoxOf(wholeHomePlan({...HOME, overlay}, null, []));
    for (const point of overlay.points) assert.ok(inView(point, view), `${facing} ${point} in ${view}`);
    const labelCorners = drawn.directions.flatMap(item => corners(boxOf(item.name, item.at, item.font)));
    assert.ok(labelCorners.some(point => !inView(point, plainView)), `${facing} the names leave the rooms-only view`);
  }
});

test('字級：八方與大門同一個字級，是擴框後圖寬的 1/28（在 318px 寬的圖上約 11.4px），不低於 11px；一般格局不走例外', () => {
  for (const [id, ping] of [['studio', 8], ['2r1l', 25], ['4r+', 50]]) {
    const home = presetHome(id, ping);
    for (const facing of [180, 37]) {
      const overlay = planOverlay(gridOf(home, facing), home), drawn = read(overlay);
      const fonts = new Set([...drawn.directions.map(item => item.font), drawn.label.font]);
      assert.equal(fonts.size, 1, `${id} ${facing}`);
      const [font] = fonts, width = viewBoxOf(wholeHomePlan({...home, overlay}, null, []))[2];
      near(font / width, FONT_SHARE, 1e-5 * FONT_SHARE, `${id} ${facing} share`);
      assert.ok(font >= width * READABLE_SHARE, `${id} ${facing} readable`);
      assert.equal(overlay.shrunk, undefined, `${id} ${facing}`);
    }
  }
});

test('字型：方位標示自帶字型，平面圖根 <svg> 另設字型時仍用自己的；座標都在 viewBox 單位裡，縮放或平移整張圖時一起跟著變', () => {
  const overlay = planOverlay(gridOf(HOME, 180), HOME);
  const group = overlay.markup.match(/^<g [^>]*>/)[0];
  assert.equal(attrs(group)['font-family'], OVERLAY_FONT);
  // A root font on the plan (#178 adds one) is overridden by the group's own attribute, which is closer to the text.
  const svg = wholeHomePlan({...HOME, overlay}, null, []).replace('<svg ', '<svg font-family="serif" ');
  assert.ok(svg.includes(group), 'the overlay group keeps its own font-family');
  // Nothing in the overlay is sized in screen units: no px, %, em, vw or CSS transform, so a wrapper that zooms or pans
  // the whole picture scales the marks with the rooms.
  assert.doesNotMatch(overlay.markup, /\d(px|%|em|vw|vh)\b|transform=|style=/);
});
