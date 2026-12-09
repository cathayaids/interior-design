// 流年五黃、二黑對照本戶格局（lib/fengshui/plan-annual.js）。「現在」一律注入固定時刻，
// 不隨執行當天改答案；裝置時區用子程序切換。
//   node --test prototype/fast-route/test/fengshui-plan-annual.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { ANNUAL_SOURCE, annualFindings, fengshuiYear } from '../lib/fengshui/plan-annual.js';
import { planGridPrerequisites } from '../lib/fengshui/plan-grid.js';
import { REVIEW_STATUS } from '../lib/fengshui/plan-liqi.js';
import { layoutAnalysis } from '../lib/entry-presets.js';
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

/**
 * The L-shaped home of the plan-grid tests (box 9 × 6 m, the north-east corner empty, front door in the bottom wall).
 * At F = 180°: 主臥 north 50% + north-west 50%; 書房 centre 80% + south 20% (main palace: centre);
 * 客廳 south-west, west, south; 廚房 east; 衛浴 south-east; nothing in the north-east.
 */
const L_HOME = deepFreeze({schema:'homemodel/1', units:'m', north:null, status:'confirmed', edits:[], beams:[], columns:[], warnings:[],
  scale:{method:'dimension'}, source:{kind:'plan'}, storeys:[{id:'s1', elevation:0, height:2.8}],
  rooms:[room('r1', '主臥', '臥室', rect(0, 0, 6, 2)), room('r2', '書房', '書房', rect(3, 2, 6, 4.5)),
    room('r3', '客廳', '客廳', [[0, 2], [3, 2], [3, 4.5], [6, 4.5], [6, 6], [0, 6]]),
    room('r4', '廚房', '廚房', rect(6, 2, 9, 4)), room('r5', '衛浴', '衛浴', rect(6, 4, 9, 6))],
  walls:[wall('w1', [0, 6], [6, 6], 'r3', null), wall('w2', [0, 0], [6, 0], null, 'r1'), wall('w3', [9, 2], [9, 4], null, 'r4'),
    wall('w4', [9, 4], [9, 6], null, 'r5'), wall('w5', [0, 2], [6, 2], 'r1', 'r3'), wall('w6', [6, 4.5], [6, 6], 'r5', 'r3'),
    wall('w7', [3, 2], [3, 4.5], 'r3', 'r2')],
  openings:[door('d1', 'w1', 1.5), door('d2', 'w5', 1.5, .8), door('d3', 'w6', .75, .8), door('d4', 'w7', 1.2, .8)]});

function gridOf(home, facing, approx = false) {
  const result = planGridPrerequisites({homeModel:home, facing, approx});
  assert.equal(result.status, 'ok', JSON.stringify(result));
  return result.grid;
}
/** A Taiwan wall-clock time as an instant. */
const taipei = text => new Date(`${text}:00+08:00`);
const summary = items => items.map(item => [item.rule, item.where, item.rooms.map(room => room.name)]);

/* ---------- 「現在」與立春換年 ---------- */

test('annual: the feng shui year turns at 立春, Taiwan time (2026-02-04 04:02)', () => {
  assert.equal(fengshuiYear(taipei('2026-02-04T04:01')), 2025);
  assert.equal(fengshuiYear(taipei('2026-02-04T04:02')), 2026);
  // Milliseconds work the same; the same instants written in UTC.
  assert.equal(fengshuiYear(Date.UTC(2026, 1, 3, 20, 1)), 2025);
  assert.equal(fengshuiYear(Date.UTC(2026, 1, 3, 20, 2)), 2026);
  // New Year's Day is not the turn.
  assert.equal(fengshuiYear(taipei('2026-01-01T00:00')), 2025);
  assert.throws(() => fengshuiYear(Number.NaN), RangeError);
});

test('annual: the items use the injected now, so crossing 立春 changes the year', () => {
  const grid = gridOf(L_HOME, 180);
  const before = annualFindings(grid, {now:taipei('2026-02-04T04:01')}), after = annualFindings(grid, {now:taipei('2026-02-04T04:02')});
  assert.deepEqual(before.map(item => item.year), [2025, 2025]);
  assert.deepEqual(after.map(item => item.year), [2026, 2026]);
  // Called without now, it uses the clock: the same answer as now injected a moment later (unless 立春 falls between).
  assert.equal(annualFindings(grid)[0].year, fengshuiYear(Date.now()));
});

/* ---------- 宮位與房間 ---------- */

test('annual: 2026 — 二黑 in the north-west, 五黃 in the south, with the rooms whose palaces include them', () => {
  const items = annualFindings(gridOf(L_HOME, 180), {now:taipei('2026-06-01T12:00')});
  // 書房 has 20% in the south but its palace is the centre, so it is not listed; 客廳 crosses into the south.
  assert.deepEqual(summary(items), [['ln-five', '南', ['客廳']], ['ln-two', '西北', ['主臥']]]);
  assert.equal(items[0].detail, '2026年（立春換年）五黃在南，涉及客廳。通行說法這一年此方位忌動土、裝修。依推定的大門（大門 180°）。');
  assert.equal(items[1].detail, '2026年二黑在西北，涉及主臥。通行說法此方位主病符，這一年少動工。依推定的大門（大門 180°）。');
  assert.deepEqual(items[0].palaces, [{key:'south', direction:'南'}]);
  assert.deepEqual(items[1].rooms, [{roomId:'r1', name:'主臥'}]);
  for (const item of items) {
    assert.equal(item.status, REVIEW_STATUS);
    assert.equal(item.source, ANNUAL_SOURCE);
    assert.equal(item.verdict, '不論');
  }
});

test('annual: 2022 — 五黃 in the centre is written as the middle of the home', () => {
  const [five] = annualFindings(gridOf(L_HOME, 180), {now:taipei('2022-06-01T12:00')});
  assert.deepEqual(summary([five]), [['ln-five', '中', ['書房']]]);
  assert.equal(five.detail, '2022年（立春換年）五黃落在全屋中心（中宮），涉及書房。通行說法這一年此方位忌動土、裝修。依推定的大門（大門 180°）。');
});

test('annual: a palace with no room lists none', () => {
  // 2028: 二黑 in the north-east, the L-shaped home's empty corner.
  const items = annualFindings(gridOf(L_HOME, 180), {now:taipei('2028-06-01T12:00')});
  assert.deepEqual(summary(items)[1], ['ln-two', '東北', []]);
  assert.equal(items[1].detail, '2028年二黑在東北。通行說法此方位主病符，這一年少動工。依推定的大門（大門 180°）。');
});

test('annual: a room spread over many palaces is listed by its 5% fallback palaces', () => {
  const home = planResponseFromAnalysis(layoutAnalysis('studio', 8)).homeModel;
  home.source = {...home.source, kind:'preset'};
  const grid = gridOf(deepFreeze(home), 180), bed = grid.rooms.find(item => item.type === '臥室');
  assert.equal(bed.spread, true);
  // 2026: 五黃 south and 二黑 north-west are both among the bedroom's palaces (each under 20%).
  assert.deepEqual(summary(annualFindings(grid, {now:taipei('2026-06-01T12:00')})), [['ln-five', '南', ['臥室']], ['ln-two', '西北', ['臥室']]]);
  // 2025: 五黃 north-east, where only the bathroom is.
  assert.deepEqual(summary(annualFindings(grid, {now:taipei('2025-06-01T12:00')}))[0], ['ln-five', '東北', ['衛浴']]);
});

test('annual: with only a rough direction the items say they are an estimate', () => {
  const items = annualFindings(gridOf(L_HOME, 180, true), {now:taipei('2026-06-01T12:00')});
  assert.deepEqual(summary(items), [['ln-five', '南', ['客廳']], ['ln-two', '西北', ['主臥']]]);
  for (const item of items) assert.match(item.detail, /依推定的大門，依大約方位估算（大門朝南）。$/);
});

/* ---------- 裝置時區 ---------- */

test('annual: the same instants give the same answer whatever the device time zone is', () => {
  const moduleUrl = new URL('../lib/fengshui/plan-annual.js', import.meta.url).href;
  const gridUrl = new URL('../lib/fengshui/plan-grid.js', import.meta.url).href;
  const script = `
    const {annualFindings, fengshuiYear} = await import(${JSON.stringify(moduleUrl)});
    const {planGridPrerequisites} = await import(${JSON.stringify(gridUrl)});
    const home = JSON.parse(process.argv[1]);
    const grid = planGridPrerequisites({homeModel:home, facing:180}).grid;
    const at = text => new Date(text + ':00+08:00');
    const out = ['2026-02-04T04:01', '2026-02-04T04:02', '2026-01-01T00:30', '2022-06-01T12:00'].map(text =>
      [fengshuiYear(at(text)), annualFindings(grid, {now:at(text)}).map(item => item.detail)]);
    console.log(JSON.stringify({offset:new Date(Date.UTC(2026, 1, 4)).getTimezoneOffset(), out}));`;
  const run = zone => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script, JSON.stringify(L_HOME)],
    {env:{...process.env, TZ:zone}, encoding:'utf8'}));
  const zones = ['Asia/Taipei', 'UTC', 'America/Los_Angeles', 'Pacific/Kiritimati'];
  const results = zones.map(run);
  // The zones really differ (Taipei −480 min, UTC 0, Los Angeles +480, Kiritimati −840) …
  assert.deepEqual(results.map(item => item.offset), [-480, 0, 480, -840]);
  // … and the answers do not.
  for (const item of results.slice(1)) assert.deepEqual(item.out, results[0].out);
  assert.deepEqual(results[0].out.map(([year]) => year), [2025, 2026, 2025, 2022]);
});
