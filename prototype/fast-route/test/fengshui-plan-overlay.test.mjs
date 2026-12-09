// 風水頁平面圖的方位標示（lib/fengshui/plan-overlay.js）：九宮分界、八方名稱、推定大門，以及 grid／home 一致性檢查。
//   node --test prototype/fast-route/test/fengshui-plan-overlay.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOOR_LABEL, FONT_MAX, FONT_MIN, LayoutMismatchError, planOverlay, textHalfSize } from '../lib/fengshui/plan-overlay.js';
import { frontDoor, planBearing, planGridPrerequisites } from '../lib/fengshui/plan-grid.js';
import { wholeHomePlan } from '../lib/home-plan-svg.js';
import { presetHome } from './fixtures/home-plan-svg/cases.mjs';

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
  const frame = numbers(tags(markup, 'data-feng-frame')[0].points);
  const lines = tags(markup, 'data-feng-line').map(line => [[+line.x1, +line.y1], [+line.x2, +line.y2]]);
  const directions = [...markup.matchAll(/<text data-feng-direction="(\w+)"([^>]*)>([^<]*)<\/text>/g)]
    .map(([, key, rest, name]) => ({key, name, at:[+attrs(rest).x, +attrs(rest).y], font:+attrs(rest)['font-size']}));
  const circle = tags(markup, 'data-feng-door')[0];
  const path = numbers(tags(markup, 'data-feng-arrow')[0].d.replace(/[ML]/g, ' '));
  const label = markup.match(/<text data-feng-door-label=""([^>]*)>([^<]*)<\/text>/);
  return {
    frame:[0, 2, 4, 6].map(i => [frame[i], frame[i + 1]]), lines, directions,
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

test('九宮分界：外框四角與兩直兩橫的線，轉正後等於 grid.cells 的三等分座標', () => {
  for (const facing of [180, 37]) {
    const grid = gridOf(HOME, facing), drawn = read(planOverlay(grid, HOME));
    const {x0, x1, z0, z1} = grid.bounds;
    drawn.frame.map(grid.toNorthUp).forEach((point, i) => nearPoint(point, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]][i], `${facing} corner ${i}`));
    const cell = key => grid.cells.find(item => item.key === key);
    const xs = [cell('northwest').x1, cell('north').x1], zs = [cell('northwest').z1, cell('west').z1];
    const expected = [
      [[xs[0], z0], [xs[0], z1]], [[x0, zs[0]], [x1, zs[0]]],
      [[xs[1], z0], [xs[1], z1]], [[x0, zs[1]], [x1, zs[1]]],
    ];
    assert.equal(drawn.lines.length, 4);
    drawn.lines.forEach(([a, b], i) => {
      nearPoint(grid.toNorthUp(a), expected[i][0], `${facing} line ${i} start`);
      nearPoint(grid.toNorthUp(b), expected[i][1], `${facing} line ${i} end`);
    });
  }
});

test('八方：8 個不同的完整名稱，各在外框外對應的區域，字框互不重疊也不碰框線；中宮不標', () => {
  const regions = {
    north:([x, z], b) => x >= b.x0 && x <= b.x1 && z < b.z0, northeast:([x, z], b) => x > b.x1 && z < b.z0,
    east:([x, z], b) => x > b.x1 && z >= b.z0 && z <= b.z1, southeast:([x, z], b) => x > b.x1 && z > b.z1,
    south:([x, z], b) => x >= b.x0 && x <= b.x1 && z > b.z1, southwest:([x, z], b) => x < b.x0 && z > b.z1,
    west:([x, z], b) => x < b.x0 && z >= b.z0 && z <= b.z1, northwest:([x, z], b) => x < b.x0 && z < b.z0,
  };
  const names = {north:'北', northeast:'東北', east:'東', southeast:'東南', south:'南', southwest:'西南', west:'西', northwest:'西北'};
  for (const facing of [180, 37]) {
    const grid = gridOf(HOME, facing), drawn = read(planOverlay(grid, HOME));
    assert.equal(drawn.directions.length, 8);
    assert.deepEqual(Object.fromEntries(drawn.directions.map(item => [item.key, item.name])), names);
    assert.equal(new Set(drawn.directions.map(item => item.name)).size, 8);
    assert.ok(!drawn.directions.some(item => item.name === '中'));
    for (const item of drawn.directions) assert.ok(regions[item.key](grid.toNorthUp(item.at), grid.bounds), `${facing} ${item.key}`);

    const boxes = drawn.directions.map(item => ({key:item.key, box:boxOf(item.name, item.at, item.font)}));
    const edges = drawn.frame.map((point, i) => [point, drawn.frame[(i + 1) % 4]]);
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) assert.ok(!overlaps(a.box, b.box), `${facing} ${a.key} × ${b.key}`);
      for (const edge of edges) assert.ok(!segmentHitsBox(edge, a.box), `${facing} ${a.key} touches the frame`);
    }
    // 大門字樣也不壓到八方字。
    const doorBox = boxOf(drawn.label.text, drawn.label.at, drawn.label.font);
    for (const item of boxes) assert.ok(!overlaps(doorBox, item.box), `${facing} door label × ${item.key}`);
  }
});

/* ---------- the view grows, names and pins keep their size ---------- */

test('points 涵蓋外框、八方字框、大門字框、圈與箭頭；37° 需要擴框，全部 points 都在 viewBox 內', () => {
  const plainView = viewBoxOf(wholeHomePlan(HOME, null, []));
  for (const facing of [180, 37]) {
    const grid = gridOf(HOME, facing), overlay = planOverlay(grid, HOME), drawn = read(overlay);
    const has = point => overlay.points.some(item => Math.hypot(item[0] - point[0], item[1] - point[1]) <= EXACT);
    const corners = box => [[box.x0, box.z0], [box.x1, box.z0], [box.x1, box.z1], [box.x0, box.z1]];
    for (const point of drawn.frame) assert.ok(has(point), `${facing} frame corner`);
    for (const item of drawn.directions) for (const point of corners(boxOf(item.name, item.at, item.font))) assert.ok(has(point), `${facing} ${item.key} box`);
    for (const point of corners(boxOf(drawn.label.text, drawn.label.at, drawn.label.font))) assert.ok(has(point), `${facing} door label box`);
    const [cx, cz] = drawn.circle.center, r = drawn.circle.r;
    for (const point of [[cx - r, cz - r], [cx + r, cz + r]]) assert.ok(has(point), `${facing} circle box`);
    for (const point of [drawn.arrow.tip, ...drawn.arrow.wings]) assert.ok(has(point), `${facing} arrow`);

    const view = viewBoxOf(wholeHomePlan(HOME, null, [], overlay));
    for (const point of overlay.points) assert.ok(inView(point, view), `${facing} ${point} in ${view}`);
    if (facing === 37) assert.ok(drawn.frame.some(point => !inView(point, plainView)), 'at 37° the frame leaves the rooms-only view');
  }
});

test('字級以公尺計，夾在上下限內；擴框後不變', () => {
  for (const [id, ping] of [['studio', 8], ['2r1l', 25], ['4r+', 50]]) {
    const home = presetHome(id, ping);
    for (const facing of [180, 37]) {
      const drawn = read(planOverlay(gridOf(home, facing), home));
      const fonts = new Set([...drawn.directions.map(item => item.font), drawn.label.font]);
      assert.equal(fonts.size, 1, `${id} ${facing}`);
      const [font] = fonts;
      assert.ok(font >= FONT_MIN && font <= FONT_MAX, `${id} ${facing}: ${font}`);
    }
  }
});
