// 風水方位對照的共同基礎（lib/fengshui/plan-grid.js）：目前有效的格局、推定大門、定向、九宮分宮。
// 每個案例都寫出預期的宮位與比例，比例以 1e-6 比較未取整的值。
//   node --test prototype/fast-route/test/fengshui-plan-grid.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COORD_EPSILON, fengshuiHome, frontDoor, MESSAGES, palaceGrid, planBearing, planGridPrerequisites, PREREQUISITE_ORDER,
  RATIO_EPSILON } from '../lib/fengshui/plan-grid.js';
import { checkHome, homeFromLegacy, pointInPolygon, usableHomePlan } from '../lib/home-model.js';
import { LAYOUTS, layoutAnalysis } from '../lib/entry-presets.js';
import { planResponseFromAnalysis } from '../lib/plan.js';
import { SAMPLE_PLAN_ANALYSIS } from '../lib/quick-plan.js';
import { wholeHomeFromBrief } from '../lib/whole-home-brief.js';

const RATIO = 1e-6;

/* ---------- fixtures ---------- */

const deepFreeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.freeze(value); Object.values(value).forEach(deepFreeze); }
  return value;
};
const frozen = value => deepFreeze(structuredClone(value));
const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const room = (id, name, type, polygon) => ({id, name, type, storey:'s1', polygon});
const wall = (id, a, b, left, right) => ({id, a, b, left, right, thickness:.12});
const door = (id, wallId, offset, width = .9) => ({id, kind:'door', wall:wallId, offset, width, height:2.1, sill:0});
const homeOf = (rooms, walls, openings, kind = 'plan') => ({schema:'homemodel/1', units:'m', north:null, status:'confirmed', edits:[],
  beams:[], columns:[], warnings:[], scale:{method:'dimension'}, source:{kind}, storeys:[{id:'s1', elevation:0, height:2.8}], rooms, walls, openings});

/**
 * 非對稱的 L 形戶：外框 9 × 6 m（每格 3 × 2 m），東北角沒有房間。大門 d1 在客廳下方的外牆。
 * 同一份座標也寫在專案外的高精度產生器輸入裡（產生 F=37° 的預期值）。
 *   r1 主臥 x0–6 z0–2（跨北、西北各半）   r2 書房 x3–6 z2–4.5（八成在中宮）
 *   r3 客廳 L 形（凹多邊形）               r4 廚房、r5 衛浴：各在一格
 */
const L_HOME = deepFreeze(homeOf(
  [room('r1', '主臥', '臥室', rect(0, 0, 6, 2)), room('r2', '書房', '書房', rect(3, 2, 6, 4.5)),
    room('r3', '客廳', '客廳', [[0, 2], [3, 2], [3, 4.5], [6, 4.5], [6, 6], [0, 6]]),
    room('r4', '廚房', '廚房', rect(6, 2, 9, 4)), room('r5', '衛浴', '衛浴', rect(6, 4, 9, 6))],
  [wall('w1', [0, 6], [6, 6], 'r3', null), wall('w2', [0, 0], [6, 0], null, 'r1'), wall('w3', [9, 2], [9, 4], null, 'r4'),
    wall('w4', [9, 4], [9, 6], null, 'r5'), wall('w5', [0, 2], [6, 2], 'r1', 'r3'), wall('w6', [6, 4.5], [6, 6], 'r5', 'r3'),
    wall('w7', [3, 2], [3, 4.5], 'r3', 'r2')],
  [door('d1', 'w1', 1.5), door('d2', 'w5', 1.5, .8), door('d3', 'w6', .75, .8), door('d4', 'w7', 1.2, .8),
    {id:'n1', kind:'window', wall:'w2', offset:3, width:1.8, height:1.2, sill:.9}]));

/** A copy of L_HOME changed by `edit` (which may mutate the copy). */
const variant = (edit, base = L_HOME) => { const home = structuredClone(base); edit(home); return deepFreeze(home); };

/** A common layout as the page holds it: read like an upload, then marked as a preset (oak.js does the same). */
function presetHome(id, ping) {
  const home = planResponseFromAnalysis(layoutAnalysis(id, ping)).homeModel;
  home.source = {...home.source, kind:'preset'};
  return deepFreeze(home);
}

/** Box 0–6 × 0–6 m (each cell 2 × 2 m): the room under test, a filler room to its east, the one entrance in the filler. */
function frameHome(polygon, fillerX) {
  return deepFreeze(homeOf([room('a', '臥室', '臥室', polygon), room('b', '客廳', '客廳', rect(fillerX, 0, 6, 6))],
    [wall('wb', [fillerX, 6], [6, 6], 'b', null)], [door('db', 'wb', (6 - fillerX) / 2, .8)]));
}

/** The same wall written from b to a: ends swapped, sides swapped, its openings re-measured from the other end. */
function reversedWall(home, wallId) {
  return variant(copy => {
    const w = copy.walls.find(item => item.id === wallId), length = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    [w.a, w.b, w.left, w.right] = [w.b, w.a, w.right, w.left];
    for (const o of copy.openings) if (o.wall === wallId) o.offset = length - o.offset;
  }, home);
}

/* ---------- helpers ---------- */

function gridOf(home, facing, extra = {}) {
  const result = planGridPrerequisites(frozen({homeModel:home, facing, ...extra}));
  assert.equal(result.status, 'ok', JSON.stringify(result));
  return result.grid;
}
const roomOf = (grid, id) => grid.rooms.find(item => item.roomId === id);
const sharesOf = item => Object.fromEntries(item.shares.map(share => [share.key, share.ratio]));
const keys = list => list.map(item => item.key);
const near = (actual, expected, tolerance, label) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} vs ${expected}`);
const angleNear = (actual, expected, label) => near(((actual - expected + 540) % 360) - 180, 0, 1e-9, label);

/** Every room: the palaces listed (same set) and each ratio within 1e-6; `palaces` as listed; the main palace. */
function assertRooms(grid, expected, {every = true} = {}) {
  if (every) assert.deepEqual(grid.rooms.map(item => item.roomId), Object.keys(expected));
  for (const [id, want] of Object.entries(expected)) {
    const item = roomOf(grid, id), got = sharesOf(item);
    assert.deepEqual(Object.keys(got).sort(), Object.keys(want.shares).sort(), `${id} palaces`);
    for (const [key, ratio] of Object.entries(want.shares)) near(got[key], ratio, RATIO, `${id} ${key}`);
    assert.equal(item.palace, want.palace, `${id} main palace`);
    assert.equal(item.crossing, want.palace === null, `${id} crossing`);
    assert.equal(item.spread, Boolean(want.spread), `${id} spread`);
    assert.deepEqual(keys(item.palaces), want.palaces, `${id} 涉及宮位`);
    near(item.shares.reduce((sum, share) => sum + share.ratio, 0), 1, 1e-9, `${id} shares add up`);
  }
}
/** The door's outward direction, turned with the grid, points at the measured bearing. */
const turnedDoorBearing = (grid, home) => planBearing(grid.toNorthUp(frontDoor(home).door.outward));

/**
 * Helper check only (not the expected answer): share of each room in each palace by 1 cm point sampling, using only
 * pointInPolygon on the plan polygons and its own inverse rotation.
 */
function sampledShares(home, grid, step = .01) {
  const r = -grid.rotation * Math.PI / 180, cos = Math.cos(r), sin = Math.sin(r);
  const counts = new Map(home.rooms.map(item => [item.id, new Map()])), totals = new Map(home.rooms.map(item => [item.id, 0]));
  const {x0, x1, z0, z1} = grid.bounds;
  for (let x = x0 + step / 2; x < x1; x += step) for (let z = z0 + step / 2; z < z1; z += step) {
    const plan = [x * cos - z * sin, x * sin + z * cos];
    const hit = home.rooms.find(item => pointInPolygon(plan, item.polygon));
    if (!hit) continue;
    const cell = grid.cells.find(item => x >= item.x0 && x < item.x1 && z >= item.z0 && z < item.z1);
    counts.get(hit.id).set(cell.key, (counts.get(hit.id).get(cell.key) ?? 0) + 1);
    totals.set(hit.id, totals.get(hit.id) + 1);
  }
  return Object.fromEntries([...counts].map(([id, byCell]) => [id, Object.fromEntries([...byCell].map(([key, n]) => [key, n / totals.get(id)]))]));
}
function assertSampled(home, grid, expected) {
  const sampled = sampledShares(home, grid);
  for (const [id, want] of Object.entries(expected)) {
    for (const [key, ratio] of Object.entries(want.shares)) near(sampled[id][key] ?? 0, ratio, 5e-3, `sampled ${id} ${key}`);
  }
}

/* ---------- 0-3, 0-4: orientation and the nine palaces on the L-shaped home ---------- */

// F = 180°: the door already faces south, so the plan is north up as drawn (R = 0). Hand-computed.
const L_F180 = {
  r1:{shares:{north:1 / 2, northwest:1 / 2}, palace:null, palaces:['north', 'northwest']},
  r2:{shares:{center:4 / 5, south:1 / 5}, palace:'center', palaces:['center']},
  r3:{shares:{southwest:4 / 11, west:4 / 11, south:3 / 11}, palace:null, palaces:['southwest', 'west', 'south']},
  r4:{shares:{east:1}, palace:'east', palaces:['east']},
  r5:{shares:{southeast:1}, palace:'southeast', palaces:['southeast']},
};
// F = 90°: R = −90°. The plan's bottom becomes east and its left side south; the cells are the same, renamed. Hand-computed.
const L_F90 = {
  r1:{shares:{west:1 / 2, southwest:1 / 2}, palace:null, palaces:['southwest', 'west']},
  r2:{shares:{center:4 / 5, east:1 / 5}, palace:'center', palaces:['center']},
  r3:{shares:{south:4 / 11, southeast:4 / 11, east:3 / 11}, palace:null, palaces:['southeast', 'south', 'east']},
  r4:{shares:{north:1}, palace:'north', palaces:['north']},
  r5:{shares:{northeast:1}, palace:'northeast', palaces:['northeast']},
};
// F = 37°: R = −143°. Expected ratios computed offline with 50-digit decimal arithmetic (Python decimal: its own trig,
// rotation, Sutherland–Hodgman clipping and shoelace areas, independent of plan-grid.js), self-checked against the
// hand-computed F = 180° / 90° cases above to 1e-12.
const L_F37 = {
  r1:{shares:{south:0.572974793076302, west:0.199099868947283, southwest:0.093948928314914, center:0.079725994115982,
    southeast:0.054250415545519}, palace:null, palaces:['south']},
  r2:{shares:{center:0.888572476664514, west:0.089310109641813, north:0.022117413693674}, palace:'center', palaces:['center']},
  r3:{shares:{east:0.452461384526577, center:0.191223326624887, southeast:0.146703007144019, north:0.144478725457206,
    south:0.058811733793106, northeast:0.006321822454205}, palace:null, palaces:['east']},
  r4:{shares:{northwest:0.547543459380840, west:0.424547131356094, center:0.017801142517376, north:0.010108266745690},
    palace:null, palaces:['northwest', 'west']},
  r5:{shares:{northwest:0.581358861054003, north:0.418641138945997}, palace:null, palaces:['northwest', 'north']},
};

test('大門在下方牆、F=180°：不用轉，L 形戶各房的宮位與比例、大門在西南', () => {
  const grid = gridOf(L_HOME, 180);
  assert.equal(grid.rotation, 0);
  assert.deepEqual(grid.bounds, {x0:0, x1:9, z0:0, z1:6});
  assert.deepEqual(grid.door, {openingId:'d1', wallId:'w1', inferred:true, planBearing:180, palace:'southwest'});
  assertRooms(grid, L_F180);
  angleNear(turnedDoorBearing(grid, L_HOME), 180, 'door bearing');
});

test('同一戶 F=90°：轉 −90°，圖面下方成為東，大門在東南', () => {
  const grid = gridOf(L_HOME, 90);
  near(grid.rotation, -90, 1e-12, 'rotation');
  assert.equal(grid.door.palace, 'southeast');
  assertRooms(grid, L_F90);
  angleNear(turnedDoorBearing(grid, L_HOME), 90, 'door bearing');
});

test('同一戶 F=37°（非正向角度）：比例符合離線高精度答案，取樣只作輔助核對', () => {
  const grid = gridOf(L_HOME, 37);
  near(grid.rotation, -143, 1e-12, 'rotation');
  assert.equal(grid.door.palace, 'east');
  assertRooms(grid, L_F37);
  angleNear(turnedDoorBearing(grid, L_HOME), 37, 'door bearing');
  assertSampled(L_HOME, grid, L_F37);
});

test('內建 2房1廳 25 坪、F=37°：比例符合離線高精度答案', () => {
  const home = presetHome('2r1l', 25);
  const grid = gridOf(home, 37);
  angleNear(grid.rotation, 127, 'rotation (the door faces west on the plan: R = 37° − 270°)');
  assert.equal(grid.door.palace, 'east');
  const expected = {   // offline 50-digit computation, as for L_F37
    r1:{shares:{east:0.427138246794636, center:0.332794895472688, northeast:0.097188356738394, southeast:0.061831520964898,
      south:0.055999584597582, north:0.025047395431803}, palace:null, palaces:['east', 'center']},
    r2:{shares:{south:0.983975418991332, southeast:0.016024581008668}, palace:'south', palaces:['south']},
    r3:{shares:{south:0.657692084904025, southwest:0.181781293281693, center:0.159928273536583, west:0.000598348277700},
      palace:'south', palaces:['south']},
    r4:{shares:{north:0.653377409597837, center:0.206717387029688, northwest:0.100963447644237, west:0.032228453690311,
      northeast:0.006713302037927}, palace:'north', palaces:['north']},
    r5:{shares:{west:0.742763778804279, center:0.142435126538794, southwest:0.111874346228418, northwest:0.002926748428509},
      palace:'west', palaces:['west']},
  };
  assertRooms(grid, expected);
  angleNear(turnedDoorBearing(grid, home), 37, 'door bearing');
  assertSampled(home, grid, expected);
});

test('大門牆的端點反轉（同一扇門的等價寫法），結果相同', () => {
  const reversed = reversedWall(L_HOME, 'w1');
  for (const facing of [180, 90, 37]) {
    const a = gridOf(L_HOME, facing), b = gridOf(reversed, facing);
    near(b.door.planBearing, a.door.planBearing, 1e-9, `${facing} θ`);
    assert.equal(b.door.palace, a.door.palace);
    for (const item of a.rooms) {
      const other = roomOf(b, item.roomId);
      assert.deepEqual(keys(other.palaces), keys(item.palaces), `${facing} ${item.roomId}`);
      for (const share of item.shares) near(sharesOf(other)[share.key], share.ratio, 1e-9, `${facing} ${item.roomId} ${share.key}`);
    }
  }
  // The sample plan's entrance wall is already drawn from b to a (bottom to top on the left side).
  const sample = planResponseFromAnalysis(SAMPLE_PLAN_ANALYSIS).homeModel;
  const entrance = frontDoor(sample).door;
  assert.equal(entrance.planBearing, 270);
  const a = gridOf(sample, 123), b = gridOf(reversedWall(sample, entrance.wallId), 123);
  assert.equal(b.door.palace, a.door.palace);
  for (const item of a.rooms) for (const share of item.shares) near(sharesOf(roomOf(b, item.roomId))[share.key], share.ratio, 1e-9, item.roomId);
});

test('L 形格局：缺角那一格沒有房間；凹多邊形的客廳裁切面積正確', () => {
  const grid = gridOf(L_HOME, 180);
  assert.ok(grid.rooms.every(item => !sharesOf(item).northeast), 'no room in the missing north-east corner');
  near(roomOf(grid, 'r3').area, 16.5, 1e-12, 'L-shaped living room area');
});

test('跨宮（最大比例 < 60%）與主要在中宮的房間', () => {
  const grid = gridOf(L_HOME, 180);
  const bedroom = roomOf(grid, 'r1'), study = roomOf(grid, 'r2');
  assert.equal(bedroom.palace, null);
  assert.equal(bedroom.crossing, true);
  assert.deepEqual(bedroom.palaces.map(item => [item.key, item.direction]), [['north', '北'], ['northwest', '西北']]);
  assert.equal(study.palace, 'center');
  assert.deepEqual(study.palaces.map(item => item.direction), ['中']);
});

/* ---------- 0-1: the layout on screen ---------- */

test('不算的格局：文字配置、舊專案、layout-unknown、手填尺寸殘留內建格局；各附 spec 的說明', () => {
  const unknown = '房間相對位置未知，上傳平面圖後才能對照。';
  const brief = wholeHomeFromBrief([
    {id:'living', name:'客廳', kind:'客廳', w:'4', d:'3'}, {id:'study', name:'書房', kind:'書房', w:'3', d:'3'},
    {id:'kitchen', name:'廚房', kind:'廚房', w:'3', d:'3'},
  ], '我要設計整戶，客廳 4 × 3 公尺、書房 3 × 3 公尺、廚房 3 × 3 公尺，三間都連到同一條走道。');
  assert.equal(brief.source.kind, 'brief');
  assert.deepEqual(fengshuiHome(frozen({homeModel:brief})),
    {usable:false, reason:'brief', message:'文字配置的房間位置還沒核對，上傳平面圖或選常見格局後才能對照。'});

  const legacy = homeFromLegacy([{id:'a', name:'客廳', space:'客廳', w:4, d:3}, {id:'b', name:'臥室', space:'臥室', w:3, d:3}]);
  assert.deepEqual(fengshuiHome(frozen({homeModel:legacy})), {usable:false, reason:'layout-unknown', message:unknown});
  const flagged = variant(home => { home.warnings = [{code:'layout-unknown', target:null, message:'房間相對位置未知，先分房顯示。'}]; });
  assert.deepEqual(fengshuiHome(frozen({homeModel:flagged})), {usable:false, reason:'layout-unknown', message:unknown});

  const preset = presetHome('2r1l', 25);
  for (const manualLayout of ['ready', 'editing']) {
    assert.deepEqual(fengshuiHome(frozen({homeModel:preset, manualLayout})), {usable:false, reason:'manual', message:unknown}, manualLayout);
  }
  // 文字配置之後又改手填：顯示目前的手填狀態。
  assert.equal(fengshuiHome(frozen({homeModel:brief, manualLayout:'ready'})).reason, 'manual');
  // 上傳的平面圖在手填後仍保留實際輪廓，照算；內建格局沒有手填時照算。
  assert.equal(fengshuiHome(frozen({homeModel:L_HOME, manualLayout:'ready'})).usable, true);
  assert.equal(fengshuiHome(frozen({homeModel:preset})).usable, true);
  // 單房、沒有整戶格局：不新增項目。
  assert.deepEqual(fengshuiHome(frozen({homeModel:homeFromLegacy([{id:'a', space:'臥室', w:3, d:3}])})), {usable:false, reason:'no-home'});
  assert.deepEqual(fengshuiHome({}), {usable:false, reason:'no-home'});
  assert.deepEqual(fengshuiHome(null), {usable:false, reason:'no-home'});
});

test('壞資料不拋例外，回 invalid，不會被當成可用格局', () => {
  const broken = [
    'a plan', {}, {rooms:'r1,r2'}, {rooms:[null, null]},
    variant(home => { delete home.source; }), variant(home => { home.source = 'plan'; }), variant(home => { home.warnings = null; }),
    variant(home => { delete home.openings; }), variant(home => { delete home.walls; }), variant(home => { home.rooms[0].polygon = null; }),
    variant(home => { home.source.kind = 'ifc'; }), variant(home => { home.openings[0].wall = 'nowhere'; }),
  ];
  for (const homeModel of broken) {
    const label = JSON.stringify(homeModel).slice(0, 60);
    assert.deepEqual(fengshuiHome({homeModel}), {usable:false, reason:'invalid', message:MESSAGES.unknown}, label);
    assert.deepEqual(planGridPrerequisites({homeModel, facing:180}),
      {status:'unusable', reason:'invalid', message:MESSAGES.unknown}, label);
  }
  // 不認得的 manualLayout 值不影響判斷。
  assert.equal(fengshuiHome({homeModel:L_HOME, manualLayout:'later'}).usable, true);
  for (const input of [undefined, null, 'draft', {homeModel:undefined}, {homeModel:null}]) {
    assert.deepEqual(planGridPrerequisites(input), {status:'no-home'}, String(input));
  }
});

/* ---------- 0-2: the front door ---------- */

test('找不到唯一大門：零扇或兩扇外牆門；door.main 不影響判斷', () => {
  const none = variant(home => { home.openings[0].kind = 'opening'; });   // the entrance is only a passage
  assert.deepEqual(frontDoor(none), {found:false, reason:'no-unique-door', candidates:0, message:'平面圖上找不到唯一的大門。'});
  const two = variant(home => { home.openings.push(door('d5', 'w2', 1)); });   // a second door in an outside wall
  assert.deepEqual(frontDoor(two), {found:false, reason:'no-unique-door', candidates:2, message:'平面圖上找不到唯一的大門。'});
  // main marked on an inner door: the one outside door is still the front door.
  const innerMain = variant(home => { home.openings[1].door = {swing:'hinged', main:true}; });
  assert.equal(frontDoor(innerMain).door.openingId, 'd1');
  // main marked on one of two outside doors: still no unique front door.
  const twoMain = variant(home => { home.openings.push({...door('d5', 'w2', 1), door:{swing:'hinged', main:true}}); });
  assert.equal(frontDoor(twoMain).found, false);
  assert.deepEqual(planGridPrerequisites(frozen({homeModel:two, facing:180})),
    {status:'no-door', reason:'no-unique-door', candidates:2, message:'平面圖上找不到唯一的大門。'});
});

/* ---------- 0-4: thresholds (unrounded ratios; a 1e-9 numeric tolerance only) ---------- */

test('門檻 60%：恰好 60% 屬於該宮，60% − 1e-8 與 59.99% 是跨宮', () => {
  for (const [top, main] of [[0.8, true], [0.8 + 2e-8, false], [0.8002, false]]) {   // north-west share = (2 − top) / 2
    const grid = gridOf(frameHome(rect(0, top, 2, top + 2), 2), 180);
    const item = roomOf(grid, 'a'), share = (2 - top) / 2;
    near(sharesOf(item).northwest, share, RATIO, `share ${share}`);
    assert.equal(item.palace, main ? 'northwest' : null, `share ${share}`);
    assert.deepEqual(keys(item.palaces), main ? ['northwest'] : ['northwest', 'west'], `share ${share}`);
  }
});

test('門檻 20%（另有宮 ≥ 20%）：恰好 20% 列入，20% − 1e-8 與 19.99% 不列入', () => {
  for (const [q, listed] of [[0.4, true], [0.4 - 2e-8, false], [0.3998, false]]) {   // 2 × 2 cells: shares q/2 and (1 − q)/2
    const grid = gridOf(frameHome(rect(0, 2 - 2 * q, 4, 4 - 2 * q), 4), 180);
    const item = roomOf(grid, 'a');
    near(sharesOf(item).north, q / 2, RATIO, `north ${q / 2}`);
    assert.equal(item.spread, false);
    assert.deepEqual(keys(item.palaces), listed ? ['west', 'center', 'north', 'northwest'] : ['west', 'center'], `share ${q / 2}`);
  }
});

test('5% 退路（各宮都不足 20%）：19.99% 列入並標跨多宮；恰好 5% 列入，5% − 1e-8 與 4.99% 不列入', () => {
  const wide = roomOf(gridOf(frameHome(rect(0, 1, 5.0025, 3), 5.0025), 180), 'a');
  assert.equal(wide.spread, true);
  near(sharesOf(wide).northwest, 2 / 5.0025 / 2, RATIO, 'about 19.99%');
  assert.ok(sharesOf(wide).northwest < 0.2);
  assert.deepEqual(keys(wide.palaces), ['north', 'west', 'northwest', 'center', 'northeast', 'east']);

  // A room the full height of the box (each row a third) whose east part is the fraction c of its width.
  for (const [c, listed] of [[0.15, true], [0.15 - 3e-8, false], [0.1497, false]]) {
    const width = 4 / (1 - c);
    const item = roomOf(gridOf(frameHome(rect(0, 0, width, 6), width), 180), 'a');
    near(sharesOf(item).east, c / 3, RATIO, `east ${c / 3}`);
    assert.equal(item.spread, true);
    assert.equal(keys(item.palaces).includes('east'), listed, `share ${c / 3}`);
  }
});

test('內建「套房」8 坪、F=180° 的臥室：跨多宮、各宮都不足 20%，涉及宮位不是空的', () => {
  const grid = gridOf(presetHome('studio', 8), 180);
  // Bedroom 4.0 m wide in a 6.08 m wide outline cut in thirds, full height: shares 6.08/36 and 5.92/36. Hand-computed.
  const wide = 6.08 / 36, narrow = 5.92 / 36;
  assertRooms(grid, {
    r1:{shares:{southwest:wide, west:wide, northwest:wide, north:narrow, south:narrow, center:narrow}, palace:null, spread:true,
      palaces:['southwest', 'west', 'northwest', 'north', 'south', 'center']},
  }, {every:false});
  assert.equal(roomOf(grid, 'r1').type, '臥室');
  assert.equal(grid.door.palace, 'southwest');
});

test('六種內建格局的每個坪數：找到唯一大門並完成分宮', () => {
  let count = 0;
  for (const layout of LAYOUTS) for (const ping of layout.pings) {
    const home = presetHome(layout.id, ping), label = `${layout.id}/${ping}`;
    const grid = gridOf(home, 180);
    assert.ok(grid.door.palace, label);
    angleNear(turnedDoorBearing(grid, home), 180, label);
    assert.equal(grid.rooms.length, layout.rooms.length, label);
    for (const item of grid.rooms) {
      assert.ok(item.palaces.length > 0, `${label} ${item.name}`);
      near(item.shares.reduce((sum, share) => sum + share.ratio, 0), 1, 1e-9, `${label} ${item.name}`);
    }
    count++;
  }
  assert.equal(count, 24);
});

/* ---------- edge cases ---------- */

test('大門判斷點剛好在宮界上：歸較北、再較東的那一宮', () => {
  // On the line x = 3 between south-west and south: the east one.
  assert.equal(gridOf(variant(home => { home.openings[0].offset = 3; }), 180).door.palace, 'south');
  // On the line z = 4 between west and south-west: the north one. The entrance moves to the living room's west wall.
  const west = variant(home => {
    home.openings[0].kind = 'opening';
    home.walls.push(wall('w8', [0, 2], [0, 6], 'r3', null));
    home.openings.push(door('d6', 'w8', 2));
  });
  const grid = gridOf(west, 270);
  assert.equal(grid.rotation, 0);
  assert.equal(grid.door.palace, 'west');
});

test('斜牆上的大門：照法線定向，轉正後大門朝向等於量到的度數', () => {
  const home = deepFreeze(homeOf(
    [room('r1', '臥室', '臥室', [[0, 0], [4, 0], [4, 3], [3, 4], [0, 4]]), room('r2', '廚房', '廚房', rect(4, 0, 7, 3))],
    [wall('w1', [4, 3], [3, 4], null, 'r1')], [door('d1', 'w1', Math.SQRT2 / 2)]));
  assert.ok(usableHomePlan(home));
  assert.deepEqual(checkHome(home).errors, []);
  near(frontDoor(home).door.planBearing, 135, 1e-9, 'θ of the corner wall');
  const grid = gridOf(home, 200);
  near(grid.rotation, 65, 1e-9, 'rotation');
  angleNear(turnedDoorBearing(grid, home), 200, 'door bearing');
  for (const item of grid.rooms) near(item.shares.reduce((sum, share) => sum + share.ratio, 0), 1, 1e-9, item.roomId);
});

test('大門判斷點超出外框：真的超出時不分宮；只超出數值誤差時視為在框線上', () => {
  // The common 2房1廳 with its entrance wall drawn 0.13 m further out: still a valid plan, but 0.1 m inside the door
  // is 0.03 m outside the rooms' outline.
  const moved = variant(home => {
    const entrance = frontDoor(home).door.wallId, w = home.walls.find(item => item.id === entrance);
    w.a = [w.a[0] - .13, w.a[1]]; w.b = [w.b[0] - .13, w.b[1]];
  }, presetHome('2r1l', 25));
  assert.ok(usableHomePlan(moved));
  assert.deepEqual(checkHome(moved).errors, []);
  const result = planGridPrerequisites(frozen({homeModel:moved, facing:180}));
  assert.equal(result.status, 'door-outside');
  assert.equal(result.reason, 'door-outside');
  assert.equal(result.message, '平面圖上大門的位置對不上房間範圍，請確認平面圖。');
  near(result.outside, .03, 1e-9, 'how far outside');

  // Entrance on the living room's west wall at x = −0.1 − d: the point 0.1 m inside is d outside the outline.
  const westDoorAt = d => variant(home => {
    home.openings[0].kind = 'opening';
    home.walls.push(wall('w8', [-.1 - d, 2], [-.1 - d, 6], 'r3', null));
    home.openings.push(door('d6', 'w8', 1));
  });
  const onLine = gridOf(westDoorAt(1e-12), 270);
  assert.equal(onLine.door.palace, 'west');
  assert.ok(COORD_EPSILON >= 1e-12);
  assert.equal(planGridPrerequisites(frozen({homeModel:westDoorAt(1e-6), facing:270})).status, 'door-outside');
});

test('只讀：輸入凍結也能算，結果不寫回格局資料', () => {
  const draft = {homeModel:structuredClone(L_HOME), manualLayout:undefined, facing:37, approx:true};
  const before = JSON.stringify(draft);
  const result = planGridPrerequisites(draft);
  assert.equal(JSON.stringify(draft), before);
  assert.equal(result.grid.approx, true);
  assert.equal(result.grid.door.inferred, true);
  assert.ok(!draft.homeModel.openings.some(item => item.door?.main), 'no door.main written');
  assert.throws(() => palaceGrid(L_HOME, frontDoor(L_HOME).door, {facing:null}), RangeError);
});

/* ---------- the entry point: geometry prerequisites in the data-combination order ---------- */

test('planGridPrerequisites：依資料組合表第 1、3、4、5 列的順序，命中就停', () => {
  assert.deepEqual(PREREQUISITE_ORDER, ['no-home', 'no-facing', 'unusable', 'no-door', 'door-outside', 'ok']);
  assert.ok(RATIO_EPSILON === 1e-9 && COORD_EPSILON === 1e-9);
  const brief = variant(home => { home.source.kind = 'brief'; });
  const single = homeFromLegacy([{id:'a', space:'臥室', w:3, d:3}]);
  // 第 1 列先於第 3 列：單房又沒有方位 → no-home。
  assert.deepEqual(planGridPrerequisites(frozen({homeModel:single, facing:null})), {status:'no-home'});
  // 第 3 列先於第 4 列：沒有方位、格局也不算 → no-facing。
  assert.deepEqual(planGridPrerequisites(frozen({homeModel:brief, facing:null})), {status:'no-facing'});
  assert.deepEqual(planGridPrerequisites(frozen({homeModel:L_HOME, facing:Number.NaN})), {status:'no-facing'});
  assert.deepEqual(planGridPrerequisites(frozen({homeModel:brief, facing:180})), {status:'unusable', reason:'brief', message:MESSAGES.brief});
  assert.equal(planGridPrerequisites(frozen({homeModel:L_HOME, facing:180})).status, 'ok');
});
