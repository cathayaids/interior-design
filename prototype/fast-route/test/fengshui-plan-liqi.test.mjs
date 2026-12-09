// 八宅與飛星對照本戶格局（lib/fengshui/plan-liqi.js）。宮位來自 plan-grid.js 的分宮結果；
// 每個案例都寫出預期的規則、verdict，牆長以 1e-9 m 比較未取整的值。
//   node --test prototype/fast-route/test/fengshui-plan-liqi.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BAZHAI_SOURCE, eightMansionFindings, FLYING_SOURCE, flyingStarFindings, JOIN_GAP, ON_SITE_NOTE, openingsIn,
  REVIEW_STATUS, SOLID_WALL, solidWallRun } from '../lib/fengshui/plan-liqi.js';
import { palaceAt, planGridPrerequisites } from '../lib/fengshui/plan-grid.js';
import { flyingStars } from '../lib/fengshui/liqi.js';
import { LAYOUTS, layoutAnalysis } from '../lib/entry-presets.js';
import { planResponseFromAnalysis } from '../lib/plan.js';

/* ---------- fixtures ---------- */

const deepFreeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.freeze(value); Object.values(value).forEach(deepFreeze); }
  return value;
};
const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const room = (id, name, type, polygon) => ({id, name, type, storey:'s1', polygon});
const wall = (id, a, b, left, right) => ({id, a, b, left, right, thickness:.12});
const door = (id, wallId, offset, width = .9) => ({id, kind:'door', wall:wallId, offset, width, height:2.1, sill:0});
const opening = (id, kind, wallId, offset, width) => ({id, kind, wall:wallId, offset, width, height:kind === 'window' ? 1.2 : 2.1,
  sill:kind === 'window' ? .9 : 0});
const homeOf = (rooms, walls, openings, kind = 'plan') => deepFreeze({schema:'homemodel/1', units:'m', north:null, status:'confirmed',
  edits:[], beams:[], columns:[], warnings:[], scale:{method:'dimension'}, source:{kind}, storeys:[{id:'s1', elevation:0, height:2.8}],
  rooms, walls, openings});

/** The L-shaped home of the plan-grid tests (box 9 × 6 m, the north-east corner empty, front door d1 in the bottom wall). */
const L_HOME = homeOf(
  [room('r1', '主臥', '臥室', rect(0, 0, 6, 2)), room('r2', '書房', '書房', rect(3, 2, 6, 4.5)),
    room('r3', '客廳', '客廳', [[0, 2], [3, 2], [3, 4.5], [6, 4.5], [6, 6], [0, 6]]),
    room('r4', '廚房', '廚房', rect(6, 2, 9, 4)), room('r5', '衛浴', '衛浴', rect(6, 4, 9, 6))],
  [wall('w1', [0, 6], [6, 6], 'r3', null), wall('w2', [0, 0], [6, 0], null, 'r1'), wall('w3', [9, 2], [9, 4], null, 'r4'),
    wall('w4', [9, 4], [9, 6], null, 'r5'), wall('w5', [0, 2], [6, 2], 'r1', 'r3'), wall('w6', [6, 4.5], [6, 6], 'r5', 'r3'),
    wall('w7', [3, 2], [3, 4.5], 'r3', 'r2')],
  [door('d1', 'w1', 1.5), door('d2', 'w5', 1.5, .8), door('d3', 'w6', .75, .8), door('d4', 'w7', 1.2, .8),
    opening('n1', 'window', 'w2', 3, 1.8)]);

/**
 * Nine rooms, one per palace of a 9 × 9 m box (each cell 3 × 3 m), so every room sits in exactly one palace at F = 180°
 * (坎宅: 北伏位、東南生氣、東天醫、南延年 good; 西禍害、西北六煞、東北五鬼、西南絕命 bad).
 * The front door is in the bottom wall at `doorAt` (1.5 → south-west, 4.5 → south).
 */
function nineRooms({doorAt = 1.5, centre = '衛浴'} = {}) {
  const cell = (id, name, type, col, row) => room(id, name, type, rect(col * 3, row * 3, col * 3 + 3, row * 3 + 3));
  return homeOf([
    cell('nw', '次臥', '臥室', 0, 0), cell('n', '主臥', '臥室', 1, 0), cell('ne', '書房', '書房', 2, 0),
    cell('w', '廚房', '廚房', 0, 1), cell('c', centre === '衛浴' ? '衛浴' : '中廚', centre, 1, 1), cell('e', '客浴', '衛浴', 2, 1),
    cell('sw', '客廳', '客廳', 0, 2), cell('s', '餐廳', '餐廳', 1, 2), cell('se', '陽台', '客廳', 2, 2),
  ], [wall('wb', [0, 9], [9, 9], doorAt < 3 ? 'sw' : 's', null)], [door('d1', 'wb', doorAt)]);
}

/**
 * Wall lab: box 9 × 9 m (each cell 3 × 3 m; the north palace is x 3–6, z 0–3), front door in the bottom wall (south).
 * `walls` and `openings` are added to the north part; at F = 180° the plan is already north up (R = 0).
 */
function wallLab(walls = [], openings = []) {
  return homeOf([room('a', '臥室', '臥室', rect(0, 0, 9, 4.5)), room('b', '客廳', '客廳', rect(0, 4.5, 9, 9))],
    [wall('wb', [0, 9], [9, 9], 'b', null), ...walls], [door('db', 'wb', 4.5), ...openings]);
}
/** A free-standing interior wall along z = 1.5 (the middle of the north row), from x0 to x1. */
const innerWall = (id, x0, x1) => wall(id, [x0, 1.5], [x1, 1.5], 'a', 'a');
/** The top exterior wall (z = 0): the room is on its right side. */
const TOP = wall('wt', [0, 0], [9, 0], null, 'a');

function presetHome(id, ping) {
  const home = planResponseFromAnalysis(layoutAnalysis(id, ping)).homeModel;
  home.source = {...home.source, kind:'preset'};
  return deepFreeze(home);
}

/* ---------- helpers ---------- */

function gridOf(home, facing, approx = false) {
  const result = planGridPrerequisites({homeModel:home, facing, approx});
  assert.equal(result.status, 'ok', JSON.stringify(result));
  return result.grid;
}
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) <= 1e-9, `${label}: ${actual} vs ${expected}`);
const brief = items => items.map(item => [item.where, item.rule, item.verdict]);
/** A made-up chart: only period and where the prosperous stars are (empty list = the centre palace). */
const chartOf = (facing, mountain, period = 9) => ({period, prosperousFacing:facing, prosperousMountain:mountain});
const mountainOf = (home, chart = chartOf(['北'], ['北'])) =>
  flyingStarFindings(gridOf(home, 180), home, {year:2024, chart}).find(item => item.rule === 'fs-mountain');
const facingOf = (home, chart = chartOf(['北'], ['北'])) =>
  flyingStarFindings(gridOf(home, 180), home, {year:2024, chart}).find(item => item.rule === 'fs-facing');
/** Every new item: one of the two allowed statuses (data is complete here, so always 待覆核) and the spec's source text. */
function assertItems(items, source) {
  for (const item of items) {
    assert.equal(item.status, REVIEW_STATUS, item.id);
    assert.equal(item.source, source, item.id);
    assert.ok(['合', '不合', '不論'].includes(item.verdict), item.id);
    assert.ok(Array.isArray(item.palaces) && item.palaces.length > 0, `${item.id} palaces`);
    assert.match(item.detail, /依推定的大門/, item.id);
  }
}

/* ---------- 1. 八宅對照房間 ---------- */

test('eight mansions: the door and every bedroom, kitchen and bathroom get one item each, verdict by the rule table', () => {
  const items = eightMansionFindings(gridOf(nineRooms(), 180));
  assert.deepEqual(brief(items), [
    ['大門', 'bz-door-bad', '不合'],      // south-west 絕命
    ['次臥', 'bz-bed-bad', '不合'],       // north-west 六煞
    ['主臥', 'bz-bed-good', '合'],        // north 伏位
    ['廚房', 'bz-wet-bad', '合'],         // west 禍害: pressing an ill palace
    ['衛浴', 'bz-center', '不論'],        // centre
    ['客浴', 'bz-wet-good', '不合'],      // east 天醫: a good palace taken
  ]);
  assertItems(items, BAZHAI_SOURCE);
  const by = Object.fromEntries(items.map(item => [item.where, item]));
  assert.equal(by['大門'].detail, '大門在西南（絕命），通行說法認為大門宜開在吉方。依推定的大門（大門 180°）。');
  assert.equal(by['主臥'].detail, '主臥在北（伏位），通行說法認為臥室宜在吉方。依推定的大門（大門 180°）。');
  assert.equal(by['次臥'].detail, '次臥在西北（六煞），通行說法認為臥室宜在吉方。依推定的大門（大門 180°）。');
  assert.equal(by['廚房'].detail, '廚房在西（禍害），通行說法認為廚房、衛浴宜「壓」在凶方。依推定的大門（大門 180°）。');
  assert.equal(by['客浴'].detail, '客浴在東（天醫），通行說法認為廚房、衛浴佔吉方不宜。依推定的大門（大門 180°）。');
  assert.equal(by['衛浴'].detail, '衛浴在全屋中心，八宅不論吉凶。衛浴另見「廁所居中」。依推定的大門（大門 180°）。');
  assert.deepEqual(by['大門'].subject, {kind:'door', id:'d1'});
  assert.deepEqual(by['主臥'].subject, {kind:'room', id:'n'});
  assert.deepEqual(by['主臥'].palaces.map(item => [item.key, item.ratio]), [['north', 1]]);
});

test('eight mansions: a door in a good palace; a kitchen in the centre does not point to 廁所居中', () => {
  const items = eightMansionFindings(gridOf(nineRooms({doorAt:4.5, centre:'廚房'}), 180));
  const by = Object.fromEntries(items.map(item => [item.where, item]));
  assert.deepEqual([by['大門'].rule, by['大門'].verdict], ['bz-door-good', '合']);        // south 延年
  assert.equal(by['大門'].detail, '大門在南（延年），通行說法認為大門宜開在吉方。依推定的大門（大門 180°）。');
  assert.deepEqual([by['中廚'].rule, by['中廚'].verdict], ['bz-center', '不論']);
  assert.equal(by['中廚'].detail, '中廚在全屋中心，八宅不論吉凶。依推定的大門（大門 180°）。');
});

test('eight mansions: a room across palaces is not judged and lists its palaces with shares', () => {
  const items = eightMansionFindings(gridOf(L_HOME, 180));
  assert.deepEqual(brief(items), [['大門', 'bz-door-bad', '不合'], ['主臥', 'bz-cross', '不論'],
    ['廚房', 'bz-wet-good', '不合'], ['衛浴', 'bz-wet-good', '不合']]);
  const bed = items[1];
  assert.equal(bed.detail, '主臥跨北 50%、西北 50%，不下結論。依推定的大門（大門 180°）。');
  assert.deepEqual(bed.palaces.map(item => item.key), ['north', 'northwest']);
  // The study (書房) and the living room (客廳) are not listed.
  assert.ok(!items.some(item => item.where === '書房' || item.where === '客廳'));
});

test('eight mansions: the 8-ping studio bedroom spreads over many palaces, all under 20%', () => {
  const items = eightMansionFindings(gridOf(presetHome('studio', 8), 180));
  const bed = items.find(item => item.where === '臥室');
  assert.deepEqual([bed.rule, bed.verdict], ['bz-cross', '不論']);
  assert.match(bed.detail, /^臥室跨多宮（.+），各宮都不足 20%，不下結論。/);
  assert.ok(bed.palaces.length >= 2 && bed.palaces.every(item => item.ratio < .2));
});

test('eight mansions: a rough direction uses its middle bearing and says it is an estimate', () => {
  const exact = eightMansionFindings(gridOf(nineRooms(), 180));
  const rough = eightMansionFindings(gridOf(nineRooms(), 180, true));
  assert.deepEqual(brief(rough), brief(exact));
  for (const item of rough) assert.match(item.detail, /依推定的大門，依大約方位估算（大門朝南）。$/);
});

test('eight mansions and flying stars: all six built-in layouts at every size give reviewable items only', () => {
  for (const layout of LAYOUTS) for (const ping of layout.pings) {
    const home = presetHome(layout.id, ping), grid = gridOf(home, 37);
    const bazhai = eightMansionFindings(grid), flying = flyingStarFindings(grid, home, {year:2024});
    assert.equal(bazhai.length, 1 + home.rooms.filter(item => ['臥室', '廚房', '衛浴'].includes(item.type)).length, `${layout.id}/${ping}`);
    assertItems(bazhai, BAZHAI_SOURCE);
    assert.deepEqual(flying.map(item => item.rule), ['fs-facing', 'fs-mountain'], `${layout.id}/${ping}`);
    assertItems(flying, FLYING_SOURCE);
  }
});

/* ---------- 2. 飛星對照格局 ---------- */

test('flying stars: real charts give both 合 and 不合, and say the move-in period', () => {
  // F = 180°, moved in 2024 (period 9): both prosperous stars are in the north.
  const chart = flyingStars(180, {year:2024});
  assert.deepEqual([chart.prosperousFacing, chart.prosperousMountain], [['北'], ['北']]);
  const good = wallLab([innerWall('w1', 3.5, 5.5)], [opening('o1', 'opening', 'wt', 4.5, 1)]);
  const goodItems = flyingStarFindings(gridOf(withTop(good), 180), withTop(good), {year:2024});
  assert.deepEqual(brief(goodItems), [['北', 'fs-facing', '合'], ['北', 'fs-mountain', '合']]);
  assertItems(goodItems, FLYING_SOURCE);
  assert.equal(goodItems[0].detail, '當令向星（入住時為9運，傳統上管財）在北，通行說法宜有門窗等開口；' +
    '這一宮有外牆開口（門、窗或通道）。依推定的大門（大門 180°）。');
  assert.equal(goodItems[1].detail, '當令山星（入住時為9運，傳統上管人丁）在北，通行說法宜有實牆；這一宮有完整的牆面。依推定的大門（大門 180°）。');

  const bad = wallLab([innerWall('w1', 3.5, 4.99)]);
  const badItems = flyingStarFindings(gridOf(bad, 180), bad, {year:2024});
  assert.deepEqual(brief(badItems), [['北', 'fs-facing', '不合'], ['北', 'fs-mountain', '不合']]);
  assert.equal(badItems[0].detail, '當令向星（入住時為9運，傳統上管財）在北，通行說法宜有門窗等開口；' +
    `這一宮沒有外牆開口（門、窗或通道）。${ON_SITE_NOTE}依推定的大門（大門 180°）。`);

  // The L-shaped home, moved in 2010 (period 8): both stars in the south. The south palace (x 3–6, z 4–6) has no
  // opening at all (d1 is in the south-west, d3 on the south/south-east line goes east) and 3 m of the bottom wall.
  const lItems = flyingStarFindings(gridOf(L_HOME, 180), L_HOME, {year:2010});
  assert.deepEqual(brief(lItems), [['南', 'fs-facing', '不合'], ['南', 'fs-mountain', '合']]);
  near(lItems[1].solidWall, 3, 'L south wall');
  assert.match(lItems[0].detail, /入住時為8運/);
});
/** The wall lab with its top exterior wall, so that an exterior opening can sit in the north palace. */
function withTop(home) { return homeOf(home.rooms, [...home.walls, TOP], home.openings); }

test('flying stars: the facing palace counts exterior doors, windows and open passages, at their midpoints', () => {
  const base = withTop(wallLab());
  // Only an open passage on the exterior wall, no door or window: still 合, and the text says 開口 (門、窗或通道).
  const passage = homeOf(base.rooms, base.walls, [...base.openings, opening('o1', 'opening', 'wt', 4.5, 1)]);
  const item = facingOf(passage);
  assert.deepEqual([item.verdict, item.openings], ['合', ['o1']]);
  assert.match(item.detail, /這一宮有外牆開口（門、窗或通道）。依推定的大門/);
  assert.ok(!item.detail.includes(ON_SITE_NOTE));
  // A window whose midpoint is in the north-west (x 2.9) does not count for the north, even though it reaches x 3.4.
  const window = homeOf(base.rooms, base.walls, [...base.openings, opening('o2', 'window', 'wt', 2.9, 1)]);
  assert.equal(facingOf(window).verdict, '不合');
  // An interior door in the north is not an exterior opening (不合), but the plan did read an opening there: no note.
  const inner = homeOf(base.rooms, [...base.walls, innerWall('wi', 3.2, 5.8)], [...base.openings, door('o3', 'wi', 1.3, .8)]);
  const innerItem = facingOf(inner);
  assert.equal(innerItem.verdict, '不合');
  assert.ok(!innerItem.detail.includes(ON_SITE_NOTE));
  assert.deepEqual(openingsIn(gridOf(inner, 180), inner, 'north').map(item => item.id), ['o3']);
});

test('flying stars: continuous solid wall 1.50 m is 合 and 1.49 m is 不合', () => {
  const at150 = wallLab([innerWall('w1', 3.75, 5.25)]), at149 = wallLab([innerWall('w1', 3.755, 5.245)]);
  near(solidWallRun(gridOf(at150, 180), at150, 'north'), 1.5, '1.50');
  near(solidWallRun(gridOf(at149, 180), at149, 'north'), 1.49, '1.49');
  assert.equal(mountainOf(at150).verdict, '合');
  const item = mountainOf(at149);
  assert.equal(item.verdict, '不合');
  assert.match(item.detail, /這一宮沒有完整的牆面。依平面圖判讀，現場若有門窗請以現場為準。/);
  assert.equal(SOLID_WALL, 1.5);
});

test('flying stars: a wall across a palace line counts only its part inside the palace', () => {
  // 2.2 m from x 1.8 to 4.0: 1.2 m in the north-west, 1.0 m in the north.
  const home = wallLab([innerWall('w1', 1.8, 4)]), grid = gridOf(home, 180);
  near(solidWallRun(grid, home, 'north'), 1, 'north part');
  near(solidWallRun(grid, home, 'northwest'), 1.2, 'north-west part');
  assert.equal(mountainOf(home).verdict, '不合');
});

test('flying stars: one straight wall split into two records joins into one run', () => {
  // 0.8 m + 0.8 m on the same line; the second record runs the other way.
  const joined = wallLab([innerWall('w1', 3.5, 4.3), wall('w2', [5.1, 1.5], [4.3, 1.5], 'a', 'a')]);
  near(solidWallRun(gridOf(joined, 180), joined, 'north'), 1.6, 'joined');
  assert.equal(mountainOf(joined).verdict, '合');
  // A 0.01 m gap still joins (the run spans the gap); a 0.02 m gap does not.
  const gap1 = wallLab([innerWall('w1', 3.5, 4.3), innerWall('w2', 4.31, 5.11)]);
  near(solidWallRun(gridOf(gap1, 180), gap1, 'north'), 1.61, '0.01 m gap');
  const gap2 = wallLab([innerWall('w1', 3.5, 4.3), innerWall('w2', 4.32, 5.12)]);
  near(solidWallRun(gridOf(gap2, 180), gap2, 'north'), .8, '0.02 m gap');
  assert.equal(mountainOf(gap2).verdict, '不合');
  // Parallel records 0.1 m apart are two lines, not one.
  const parallel = wallLab([innerWall('w1', 3.5, 4.3), wall('w2', [4.3, 1.6], [5.1, 1.6], 'a', 'a')]);
  near(solidWallRun(gridOf(parallel, 180), parallel, 'north'), .8, 'parallel');
  assert.equal(JOIN_GAP, .01);
});

test('flying stars: a 3 m wall with a 2 m open passage in the middle is 不合', () => {
  const solid = wallLab([innerWall('w1', 3, 6)]);
  near(solidWallRun(gridOf(solid, 180), solid, 'north'), 3, 'no passage');
  assert.equal(mountainOf(solid).verdict, '合');
  const cut = wallLab([innerWall('w1', 3, 6)], [opening('p1', 'opening', 'w1', 1.5, 2)]);
  near(solidWallRun(gridOf(cut, 180), cut, 'north'), .5, 'with passage');
  assert.equal(mountainOf(cut).verdict, '不合');
  // Doors and windows cut the wall the same way.
  for (const kind of ['door', 'window']) {
    const home = wallLab([innerWall('w1', 3, 6)], [opening('p1', kind, 'w1', 1.5, 2)]);
    near(solidWallRun(gridOf(home, 180), home, 'north'), .5, kind);
  }
});

test('flying stars: a wall on a palace line goes to the palace north of it, like a point on the line', () => {
  // z = 3 is the line between the north and the centre rows.
  const home = wallLab([wall('w1', [3.5, 3], [5.5, 3], 'a', 'a')]), grid = gridOf(home, 180);
  assert.equal(palaceAt(grid, [4.5, 3]), 'north');
  near(solidWallRun(grid, home, 'north'), 2, 'north');
  near(solidWallRun(grid, home, 'center'), 0, 'center');
});

test('flying stars: a prosperous star in the centre is not judged (made-up chart)', () => {
  const home = withTop(wallLab([innerWall('w1', 3, 6)]));
  const items = flyingStarFindings(gridOf(home, 180), home, {year:2024, chart:chartOf([], [])});
  assert.deepEqual(brief(items), [['中', 'fs-facing', '不論'], ['中', 'fs-mountain', '不論']]);
  assertItems(items, FLYING_SOURCE);
  assert.equal(items[0].detail, '當令向星（入住時為9運，傳統上管財）飛到中宮，不對照門窗。依推定的大門（大門 180°）。');
  assert.equal(items[1].detail, '當令山星（入住時為9運，傳統上管人丁）飛到中宮，不對照門窗。依推定的大門（大門 180°）。');
  // Only one of them in the centre.
  const one = flyingStarFindings(gridOf(home, 180), home, {year:2024, chart:chartOf(['北'], [])});
  assert.deepEqual(brief(one), [['北', 'fs-facing', '不合'], ['中', 'fs-mountain', '不論']]);
});

test('flying stars: the stars follow the move-in period, not the current one', () => {
  // Same home and door, three move-in years: the palaces checked are where that period's stars are.
  const home = withTop(wallLab([innerWall('w1', 3, 6)]));
  for (const year of [2000, 2010, 2024]) {
    const chart = flyingStars(180, {year}), items = flyingStarFindings(gridOf(home, 180), home, {year});
    assert.equal(items[0].period, chart.period, `${year}`);
    assert.equal(items[0].where, chart.prosperousFacing[0], `${year} facing`);
    assert.equal(items[1].where, chart.prosperousMountain[0], `${year} mountain`);
    assert.match(items[0].detail, new RegExp(`入住時為${chart.period}運`));
  }
});

test('flying stars: no items with only a rough direction or without a move-in year', () => {
  const home = withTop(wallLab([innerWall('w1', 3, 6)]));
  assert.deepEqual(flyingStarFindings(gridOf(home, 180, true), home, {year:2024}), []);
  assert.deepEqual(flyingStarFindings(gridOf(home, 180), home, {year:null}), []);
  assert.deepEqual(flyingStarFindings(gridOf(home, 180), home), []);
});

test('flying stars: reading the plan does not change it', () => {
  const home = withTop(wallLab([innerWall('w1', 3, 6)], [opening('p1', 'opening', 'w1', 1.5, 2)]));
  const before = JSON.stringify(home), grid = gridOf(home, 37);
  flyingStarFindings(grid, home, {year:2024});
  eightMansionFindings(grid);
  assert.equal(JSON.stringify(home), before);
});
