// 風水頁的「方位對照」新項目：依資料組合表（8 列，由上到下，命中即停）決定要列哪些項目。
// 判讀都交給 plan-grid（分宮前提）、plan-liqi（八宅、飛星）、plan-annual（流年）；這裡只決定列哪些、
// 以及格局還不能對照時的一條「方位對照」待補項目。純函式，不讀寫草稿以外的狀態，也不寫回輸入。
import { fengshuiHome, planGridPrerequisites } from './plan-grid.js';
import { BAZHAI_SOURCE, eightMansionFindings, flyingStarFindings } from './plan-liqi.js';
import { annualFindings } from './plan-annual.js';

export const MISSING_STATUS = '待補資料';

/** 格局還不能對照時的唯一一條項目；說明用 plan-grid 回傳的 message，不寫吉凶。 */
function orientationPending({reason, message}) {
  return {id:'plan-orientation', name:'方位對照', where:'整戶', source:BAZHAI_SOURCE, status:MISSING_STATUS, detail:message, reason};
}

/**
 * 資料組合表：
 *   1 沒有整戶格局（或只有一個房間）→ 無　2 關閉「納入風水」→ 無　3 沒有大門度數 → 無
 *   4 格局不能分宮（文字配置、手填、位置未知、格式不符）→ 方位對照　5 找不到唯一大門、大門對不上範圍 → 方位對照
 *   6 大約方位 → 八宅＋流年　7 精確度數、沒有入住年份 → 八宅＋流年　8 精確度數＋入住年份 → 八宅＋飛星＋流年
 * @param input 草稿的 {homeModel, manualLayout, facing, approx, moveInYear, fengOn}；now 是換算流年用的時間
 * @returns {{row:number, findings:object[], grid:object|null, home:object|null}}
 *   grid 與 home 只在第 6～8 列有值，且是同一次分宮用的同一份格局（給平面圖畫九宮）
 */
export function planOrientationFindings({homeModel, manualLayout, facing, approx = false, moveInYear = null, fengOn = true, now = new Date()} = {}) {
  const none = row => ({row, findings:[], grid:null, home:null});
  const result = planGridPrerequisites({homeModel, manualLayout, facing, approx});
  if (result.status === 'no-home') return none(1);
  if (fengOn === false) return none(2);
  if (result.status === 'no-facing') return none(3);
  if (result.status === 'unusable') return {...none(4), findings:[orientationPending(result)]};
  if (result.status !== 'ok') return {...none(5), findings:[orientationPending(result)]};

  const {grid} = result, {home} = fengshuiHome({homeModel, manualLayout});
  const exact = !grid.approx, hasYear = moveInYear != null;
  const flying = exact && hasYear ? flyingStarFindings(grid, home, {year:moveInYear}) : [];
  return {row:!exact ? 6 : hasYear ? 8 : 7, findings:[...eightMansionFindings(grid), ...flying, ...annualFindings(grid, {now})], grid, home};
}
