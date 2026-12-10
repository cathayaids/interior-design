// 風水頁「方位對照」新項目的資料組合表（lib/fengshui/plan-findings.js）：8 列由上到下、命中即停。
// 每個案例同時斷言列號與項目 id 清單；重疊的案例證明順序。
//   node --test prototype/fast-route/test/fengshui-plan-findings.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planOrientationFindings, MISSING_STATUS } from '../lib/fengshui/plan-findings.js';
import { frontDoor, MESSAGES, planGridPrerequisites } from '../lib/fengshui/plan-grid.js';
import { BAZHAI_SOURCE, eightMansionFindings, flyingStarFindings, REVIEW_STATUS } from '../lib/fengshui/plan-liqi.js';
import { annualFindings } from '../lib/fengshui/plan-annual.js';
import { homeFromLegacy } from '../lib/home-model.js';
import { layoutAnalysis } from '../lib/entry-presets.js';
import { planResponseFromAnalysis } from '../lib/plan.js';
import { wholeHomeFromBrief } from '../lib/whole-home-brief.js';

/* ---------- fixtures ---------- */

const deepFreeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.freeze(value); Object.values(value).forEach(deepFreeze); }
  return value;
};
const NOW = new Date('2026-06-01T12:00:00+08:00');

/** A common layout as the page holds it: read like an upload, then marked as a preset (oak.js does the same). */
function presetHome(id, ping) {
  const home = planResponseFromAnalysis(layoutAnalysis(id, ping)).homeModel;
  home.source = {...home.source, kind:'preset'};
  return deepFreeze(home);
}
const variant = (edit, base) => { const home = structuredClone(base); edit(home); return deepFreeze(home); };

const PRESET = presetHome('2r1l', 25);
const ENTRANCE = frontDoor(PRESET).door;
const noDoor = variant(home => { home.openings.find(item => item.id === ENTRANCE.openingId).kind = 'opening'; }, PRESET);
/** A second door on another outside wall (plan-wall-15, 3.91 m, no openings): two candidates. */
const twoDoors = variant(home => {
  home.openings.push({id:'extra-door', kind:'door', wall:'plan-wall-15', offset:1.5, width:.8, height:2.1, sill:0});
}, PRESET);
/** IDA-1's case rebuilt here: the entrance wall drawn 0.13 m further out, so 0.1 m inside the door is outside the rooms. */
const doorOutside = variant(home => {
  const w = home.walls.find(item => item.id === ENTRANCE.wallId);
  w.a = [w.a[0] - .13, w.a[1]]; w.b = [w.b[0] - .13, w.b[1]];
}, PRESET);
const brief = deepFreeze(wholeHomeFromBrief([
  {id:'living', name:'客廳', kind:'客廳', w:'4', d:'3'}, {id:'study', name:'書房', kind:'書房', w:'3', d:'3'},
  {id:'kitchen', name:'廚房', kind:'廚房', w:'3', d:'3'},
], '我要設計整戶，客廳 4 × 3 公尺、書房 3 × 3 公尺、廚房 3 × 3 公尺，三間都連到同一條走道。'));
const briefTwoDoors = variant(home => { home.source.kind = 'brief'; }, twoDoors);
const legacy = deepFreeze(homeFromLegacy([{id:'a', name:'客廳', space:'客廳', w:4, d:3}, {id:'b', name:'臥室', space:'臥室', w:3, d:3}]));
const flagged = variant(home => { home.warnings = [{code:'layout-unknown', target:null, message:'房間相對位置未知，先分房顯示。'}]; }, PRESET);
const single = deepFreeze(homeFromLegacy([{id:'a', space:'臥室', w:3, d:3}]));

/* ---------- helpers ---------- */

const run = input => planOrientationFindings({now:NOW, ...input});
const ids = result => result.findings.map(item => item.id);
const BAZHAI_IDS = ['bazhai-plan-opening-5', 'bazhai-r2', 'bazhai-r3', 'bazhai-r4', 'bazhai-r5'];
const ANNUAL_IDS = ['annual-five', 'annual-two'];

function expectRow(input, row, expected, label) {
  const result = run(input);
  assert.equal(result.row, row, label);
  assert.deepEqual(ids(result), expected, label);
  for (const item of result.findings) assert.ok([REVIEW_STATUS, MISSING_STATUS].includes(item.status), `${label}: ${item.status}`);
  if (row < 6) { assert.equal(result.grid, null, label); assert.equal(result.home, null, label); }
  return result;
}
function expectPending(input, row, message, reason, label) {
  const [item] = expectRow(input, row, ['plan-orientation'], label).findings;
  assert.deepEqual(item, {id:'plan-orientation', name:'方位對照', where:'整戶', source:BAZHAI_SOURCE, status:'待補資料', detail:message, reason}, label);
}

/* ---------- each row ---------- */

test('第 1 列：沒有整戶格局或只有一個房間 → 沒有新項目；單房＋關閉＋沒方位仍是第 1 列', () => {
  expectRow({homeModel:null, facing:180, moveInYear:2024}, 1, [], 'no HomeModel');
  expectRow({homeModel:undefined}, 1, [], 'nothing at all');
  expectRow({homeModel:single, facing:180, moveInYear:2024}, 1, [], 'one room');
  expectRow({homeModel:single, fengOn:false, facing:null}, 1, [], 'one room, off, no facing');
  expectRow(undefined, 1, [], 'called without input');
});

test('第 2 列：關閉「納入風水」→ 沒有新項目，即使格局是文字配置或大門對不上（不是第 4、5 列）', () => {
  expectRow({homeModel:PRESET, facing:180, moveInYear:2024, fengOn:false}, 2, [], 'usable, exact, year, off');
  expectRow({homeModel:brief, facing:180, fengOn:false}, 2, [], 'off + brief');
  expectRow({homeModel:doorOutside, facing:180, fengOn:false}, 2, [], 'off + door-outside');
});

test('第 3 列：沒有大門度數 → 沒有新項目；沒方位＋文字配置也是第 3 列', () => {
  expectRow({homeModel:PRESET, facing:null, moveInYear:2024}, 3, [], 'no facing');
  expectRow({homeModel:PRESET, facing:Number.NaN}, 3, [], 'NaN facing');
  expectRow({homeModel:brief, facing:null}, 3, [], 'no facing + brief');
});

test('第 4 列：格局不能分宮 → 一條「方位對照」，說明用 plan-grid 的 message', () => {
  expectPending({homeModel:brief, facing:180}, 4, MESSAGES.brief, 'brief', 'brief');
  expectPending({homeModel:legacy, facing:180}, 4, MESSAGES.unknown, 'layout-unknown', 'legacy');
  expectPending({homeModel:flagged, facing:180}, 4, MESSAGES.unknown, 'layout-unknown', 'layout-unknown warning');
  expectPending({homeModel:PRESET, manualLayout:'ready', facing:180}, 4, MESSAGES.unknown, 'manual', 'preset left under manual sizes');
  assert.equal(MESSAGES.unknown, '房間相對位置未知，上傳平面圖後才能對照。');
  // 文字配置又有兩扇候選門：格局先不算，所以是第 4 列，不是第 5 列。
  expectPending({homeModel:briefTwoDoors, facing:180}, 4, MESSAGES.brief, 'brief', 'brief + two doors');
});

test('第 5 列：找不到唯一大門或大門對不上範圍 → 一條「方位對照」；大約方位也一樣', () => {
  assert.equal(planGridPrerequisites({homeModel:noDoor, facing:180}).candidates, 0);
  assert.equal(planGridPrerequisites({homeModel:twoDoors, facing:180}).candidates, 2);
  expectPending({homeModel:noDoor, facing:180}, 5, '平面圖上找不到唯一的大門。', 'no-unique-door', 'no door');
  expectPending({homeModel:twoDoors, facing:180, moveInYear:2024}, 5, '平面圖上找不到唯一的大門。', 'no-unique-door', 'two doors');
  expectPending({homeModel:doorOutside, facing:180}, 5, '平面圖上大門的位置對不上房間範圍，請確認平面圖。', 'door-outside', 'door outside');
  expectPending({homeModel:doorOutside, facing:180, approx:true}, 5, MESSAGES.doorOutside, 'door-outside', 'door outside + approx');
});

test('第 6 列：大約方位 → 八宅＋流年，有入住年份也不列飛星', () => {
  for (const moveInYear of [null, 2024]) {
    const result = expectRow({homeModel:PRESET, facing:90, approx:true, moveInYear}, 6, [...BAZHAI_IDS, ...ANNUAL_IDS], `approx, year ${moveInYear}`);
    assert.equal(result.grid.approx, true);
  }
});

test('第 7、8 列：同一個內建格局 180°；沒有年份八宅＋流年，有年份再加飛星', () => {
  expectRow({homeModel:PRESET, facing:180}, 7, [...BAZHAI_IDS, ...ANNUAL_IDS], 'exact, no year');
  const row8 = expectRow({homeModel:PRESET, facing:180, moveInYear:2024}, 8,
    [...BAZHAI_IDS, 'flying-facing', 'flying-mountain', ...ANNUAL_IDS], 'exact + year');
  // 項目原樣來自 IDA-2／IDA-3，where 不覆寫（八宅是大門與房名、飛星與流年是方位）。
  const {grid, home} = row8;
  assert.deepEqual(row8.findings, [...eightMansionFindings(grid), ...flyingStarFindings(grid, home, {year:2024}), ...annualFindings(grid, {now:NOW})]);
  assert.deepEqual(row8.findings.slice(0, 5).map(item => item.where), ['大門', '廚房', '衛浴', '主臥', '次臥']);
  assert.ok(row8.findings.every(item => item.status === REVIEW_STATUS));
});

test('第 6～8 列回傳的 grid 與 home 是同一份格局；now 注入決定流年', () => {
  const result = run({homeModel:PRESET, facing:37, moveInYear:2024});
  assert.equal(result.home, PRESET);
  assert.equal(result.grid.facing, 37);
  assert.equal(result.grid.rooms.length, PRESET.rooms.length);
  const before = run({homeModel:PRESET, facing:180, now:new Date('2026-02-04T04:01:00+08:00')});
  const after = run({homeModel:PRESET, facing:180, now:new Date('2026-02-04T04:02:00+08:00')});
  assert.equal(before.findings.find(item => item.id === 'annual-five').year, 2025);
  assert.equal(after.findings.find(item => item.id === 'annual-five').year, 2026);
});

test('只讀：輸入凍結也能算，不寫回草稿', () => {
  const draft = deepFreeze({homeModel:structuredClone(PRESET), manualLayout:undefined, facing:180, approx:false, moveInYear:2024, fengOn:true});
  const before = JSON.stringify(draft);
  assert.equal(planOrientationFindings({...draft, now:NOW}).row, 8);
  assert.equal(JSON.stringify(draft), before);
});
