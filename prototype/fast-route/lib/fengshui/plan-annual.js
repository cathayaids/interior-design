// 風水方位對照：流年五黃、二黑落在本戶哪一宮、涉及哪些房間（spec「做什麼」第 3 項與判讀規則表）。
// 輸入是 plan-grid.js 的分宮結果；不需要入住年份。風水年以立春換年（台灣時間，lichun.js 的時刻表），
// 「現在」可以注入，不讀裝置時區。判讀採通行說法，結論一律「待覆核」。
import { annualStars, DIRECTION_NAMES, springYear } from './liqi.js';
import { basisText, REVIEW_STATUS } from './plan-liqi.js';

export const ANNUAL_SOURCE = '流年飛星・通行說法（待覆核）';
const TAIWAN_OFFSET_MS = 8 * 60 * 60 * 1000;
const KEY_OF = Object.fromEntries(Object.entries(DIRECTION_NAMES).map(([key, name]) => [name, key]));
const pad = number => String(number).padStart(2, '0');

/**
 * 「現在」（Date 或 epoch 毫秒）的風水年：換成台灣時間後，立春時刻之前算前一年。
 * 只用 epoch 毫秒計算，裝置在哪個時區結果都相同。
 */
export function fengshuiYear(now = new Date()) {
  const ms = now instanceof Date ? now.getTime() : now;
  if (typeof ms !== 'number' || !Number.isFinite(ms)) throw new RangeError('「現在」要是 Date 或毫秒');
  const t = new Date(ms + TAIWAN_OFFSET_MS);
  return springYear({date:`${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`,
    time:`${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`}).year;
}

const RULES = [
  {id:'annual-five', rule:'ln-five', name:'流年五黃', star:5,
    text:(year, at, rooms) => `${year}年（立春換年）五黃${at}${rooms}。通行說法這一年此方位忌動土、裝修。`},
  {id:'annual-two', rule:'ln-two', name:'流年二黑', star:2,
    text:(year, at, rooms) => `${year}年二黑${at}${rooms}。通行說法此方位主病符，這一年少動工。`},
];

/**
 * 今年（依 now 換算的風水年）五黃、二黑各一條項目，列出「涉及宮位」包含該宮的房間。
 * @param grid planGridPrerequisites 回 ok 的分宮結果（精確或大約方位都可以）
 */
export function annualFindings(grid, {now = new Date()} = {}) {
  const year = fengshuiYear(now), stars = annualStars(year);
  return RULES.map(({id, rule, name, star, text}) => {
    const key = KEY_OF[stars.palaces.find(item => item.star === star).direction];
    const rooms = grid.rooms.filter(room => room.palaces.some(item => item.key === key)).map(room => ({roomId:room.roomId, name:room.name}));
    const at = key === 'center' ? '落在全屋中心（中宮）' : `在${DIRECTION_NAMES[key]}`;
    return {id, rule, name, where:DIRECTION_NAMES[key], source:ANNUAL_SOURCE, status:REVIEW_STATUS, verdict:'不論',
      year, star, palaces:[{key, direction:DIRECTION_NAMES[key]}], rooms,
      detail:text(year, at, rooms.length ? `，涉及${rooms.map(room => room.name).join('、')}` : '') + basisText(grid)};
  });
}
