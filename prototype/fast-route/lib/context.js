// 掌握度：屋主補的條件越多，我們對這個家的掌握越高，估價區間就收得越窄。純函式。

export const PING_M2 = 3.3058;
const num = (v) => { const n = Number.parseFloat(v); return Number.isFinite(n) && n > 0 ? n : null; };

/** 長、寬（公尺）都有時回傳坪數（一位小數），否則 null。 */
export function pingFromDims(len, wid) {
  const l = num(len), w = num(wid);
  return l && w ? Math.round((l * w) / PING_M2 * 10) / 10 : null;
}

/**
 * @param {{ping?:string, len?:string, wid?:string, height?:string, ageSet?:boolean, floors?:string, partition?:string}} cond
 * @param {{plan?:number, mep?:number}} docs
 * @returns {{score:number, items:{key:string, label:string, done:boolean, weight:number}[]}} score 0–1
 */
export function contextScore(cond, docs = {}) {
  const dims = Boolean(num(cond.len) && num(cond.wid));
  // 只算「現在真的會改變 3D、草圖、估價或法規評估」的條件。上傳的圖目前不會被判讀，所以不計分。
  const items = [
    { key: 'size', label: dims ? '空間長寬' : '坪數', done: dims || Boolean(num(cond.ping)), weight: dims ? 0.4 : 0.25 },
    { key: 'height', label: '天花板高度', done: Boolean(num(cond.height)), weight: 0.15 },
    { key: 'age', label: '屋況', done: Boolean(cond.ageSet), weight: 0.15 },
    { key: 'building', label: '樓層與隔間', done: Boolean(num(cond.floors) && cond.partition), weight: 0.2 },
    // 消防條件：有沒有撒水頭，加上所在樓層（透天、或總樓層不到 11 層就不必再問所在樓層）
    { key: 'fire', label: '所在樓層與撒水頭', done: Boolean(cond.sprinkler && (num(cond.unitFloor) || cond.housing === 'house' || (num(cond.floors) && num(cond.floors) < 11))), weight: 0.1 },
  ];
  void docs;
  const score = Math.round(items.reduce((a, i) => a + (i.done ? i.weight : 0), 0) * 100) / 100;
  return { score, items };
}

/**
 * 掌握度越高，區間越窄：每一項以中點為準，寬度縮成原本的 (1 − 0.5 × score)。
 * 掌握度 0 時不變；滿分時寬度減半。合計由縮窄後的項目重新加總。
 * @template {{low:number, high:number, items:{low:number, high:number}[]}} E
 * @param {E} est @param {number} score @returns {E & {narrowed:number}} narrowed = 區間縮窄的比例 0–0.5
 */
export function tighten(est, score) {
  const narrowed = Math.max(0, Math.min(1, score)) * 0.5;
  const r1 = (v) => Math.round(v * 10) / 10;
  const items = est.items.map((i) => {
    if (i.low === i.high) return i;
    const mid = (i.low + i.high) / 2, half = ((i.high - i.low) / 2) * (1 - narrowed);
    return { ...i, low: r1(mid - half), high: r1(mid + half) };
  });
  const sum = (k) => Math.round(items.reduce((a, i) => a + i[k], 0));
  return { ...est, items, low: sum('low'), high: sum('high'), narrowed };
}

/**
 * 草圖是不是「這個家的」：要有手動填的長和寬。上傳的平面圖目前不會被判讀，所以不算。
 * 沒有長寬時，畫出來的只是範例空間，不該賣。
 * @param {{len?:string, wid?:string}} cond
 */
export function aboutThisHome(cond) {
  return Boolean(num(cond.len) && num(cond.wid));
}

/** 要產生這個家的草圖還缺什麼（給畫面列出來）。 */
export function missingForHome(cond) {
  return [['len', '長'], ['wid', '寬']].filter(([k]) => !num(cond[k])).map(([, label]) => label);
}

/* ---------- 欄位防呆：合理範圍與看得懂的錯誤原因 ---------- */
const RANGE = {
  ping: [1, 500, '坪'], len: [2, 60, '公尺'], wid: [2, 60, '公尺'], height: [2, 12, '公尺'], floors: [1, 120, '層'], unitFloor: [1, 120, '樓'],
};
const NAME = { ping: '坪數', len: '長', wid: '寬', height: '天花板高', floors: '建物總樓層', unitFloor: '所在樓層' };

/**
 * @param {'ping'|'len'|'wid'|'height'|'floors'|'unitFloor'} key @param {string} value 使用者輸入（空字串＝沒填，允許）
 * @returns {string} 錯誤原因；可以接受時回空字串
 */
export function fieldError(key, value) {
  const raw = String(value ?? '').trim();
  if (raw === '') return '';
  const n = Number(raw), [lo, hi, unit] = RANGE[key];
  if (!Number.isFinite(n)) return `${NAME[key]}請填數字`;
  if (n <= 0) return `${NAME[key]}要大於 0`;
  if ((key === 'floors' || key === 'unitFloor') && !Number.isInteger(n)) return '樓層請填整數';
  if (n < lo) return `${NAME[key]}至少 ${lo} ${unit}${key === 'len' || key === 'wid' ? '（再小放不下家具）' : ''}`;
  if (n > hi) return `${NAME[key]}最多 ${hi} ${unit}，請確認單位是${unit}`;
  return '';
}
