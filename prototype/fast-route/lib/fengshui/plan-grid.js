// 風水方位對照的共同基礎：目前有效的格局、推定大門、定向、九宮分宮。
// 只讀 HomeModel（source.kind、rooms、walls、openings、warnings）與草稿的 manualLayout；
// 不讀 door.main、home.north，也不寫入任何欄位。純函式，座標單位公尺，平面座標 [x, z]：x 向右、z 向下。
// 八宅、飛星、流年的判讀建立在這裡的結果上，文字組裝不在這支檔案。
import { signedArea, usableHomePlan } from '../home-model.js';
import { DIRECTION_NAMES } from './liqi.js';

/** 比例（沒有單位）的數值容差：只吸收浮點誤差，不放寬門檻。 */
export const RATIO_EPSILON = 1e-9;
/** 座標的數值容差，公尺。 */
export const COORD_EPSILON = 1e-9;
/** 判斷大門所在宮時，從大門開口中點往屋內移的距離，公尺。 */
export const DOOR_INSET = 0.1;
/** 一間房最大比例達到這個值，就屬於該宮。 */
export const MAIN_SHARE = 0.6;
/** 跨宮房間列為「涉及宮位」的比例。 */
export const LISTED_SHARE = 0.2;
/** 沒有任何宮達到 LISTED_SHARE 時，改列達到這個比例的宮（跨多宮）。 */
export const SPREAD_SHARE = 0.05;

export const MESSAGES = Object.freeze({
  brief: '文字配置的房間位置還沒核對，上傳平面圖或選常見格局後才能對照。',
  unknown: '房間相對位置未知，上傳平面圖後才能對照。',
  noDoor: '平面圖上找不到唯一的大門。',
  doorOutside: '平面圖上大門的位置對不上房間範圍，請確認平面圖。',
});

/** 九宮的固定順序：比例相同時依這個順序排。 */
export const PALACES = Object.freeze(['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'center']);
// 轉正後的格子：第一列是北（z 小），第一欄是西（x 小）。
const GRID = [['northwest', 'north', 'northeast'], ['west', 'center', 'east'], ['southwest', 'south', 'southeast']];

const isObject = value => typeof value === 'object' && value !== null;
const palace = key => ({key, direction:DIRECTION_NAMES[key]});
const degrees = radians => radians * 180 / Math.PI;
/** 平面上的方向 → 方位角：圖面朝上（−z）為 0°，順時針增加，0～360°。 */
export function planBearing([x, z]) {
  const deg = degrees(Math.atan2(x, -z));
  return ((deg % 360) + 360) % 360;
}

/* ---------- 0-1 目前有效的格局 ---------- */

const unusable = (reason, message) => ({usable:false, reason, ...(message ? {message} : {})});
function passesFormat(home) {
  try { return usableHomePlan(home) === true; } catch { return false; }
}

/**
 * 判斷分宮的對象：目前畫面使用的格局。參數可以直接傳草稿（只讀 homeModel、manualLayout）。
 * 讀欄位前先檢查型別，壞資料不拋例外，回 reason:'invalid'。
 * @returns {{usable:true, home:object} | {usable:false, reason:'no-home'|'manual'|'brief'|'layout-unknown'|'invalid', message?:string}}
 *   no-home：沒有整戶格局或只有一個房間（不新增項目，所以沒有 message）
 */
export function fengshuiHome(draft) {
  const home = isObject(draft) ? draft.homeModel : undefined;
  if (home == null) return unusable('no-home');
  if (!isObject(home) || !Array.isArray(home.rooms)) return unusable('invalid', MESSAGES.unknown);
  if (home.rooms.length < 2) return unusable('no-home');
  const kind = isObject(home.source) ? home.source.kind : undefined;
  // 手填尺寸時畫面改用手填的房間，只有上傳的平面圖還保留實際輪廓（同 oak.js 的 focusedRoomGeometry）。
  if ((draft.manualLayout === 'editing' || draft.manualLayout === 'ready') && kind !== 'plan') return unusable('manual', MESSAGES.unknown);
  if (kind === 'brief') return unusable('brief', MESSAGES.brief);
  const warnings = Array.isArray(home.warnings) ? home.warnings : [];
  if (kind === 'legacy' || warnings.some(warning => isObject(warning) && warning.code === 'layout-unknown')) {
    return unusable('layout-unknown', MESSAGES.unknown);
  }
  if ((kind !== 'plan' && kind !== 'preset') || !passesFormat(home)) return unusable('invalid', MESSAGES.unknown);
  return {usable:true, home};
}

/* ---------- 0-2 推定大門、0-3 朝外方向 ---------- */

/**
 * 候選大門：kind 為 door、所在的牆恰好一側有房間。恰好一扇才採用；door.main 不作為判斷依據。
 * home 要先通過 fengshuiHome。
 * @returns {{found:true, door:{openingId, wallId, inferred:true, midpoint:number[], outward:number[], planBearing:number}}
 *   | {found:false, reason:'no-unique-door', candidates:number, message:string}}
 */
export function frontDoor(home) {
  const walls = new Map(home.walls.map(wall => [wall.id, wall]));
  const outside = wall => Boolean(wall.left) !== Boolean(wall.right);
  const candidates = home.openings.filter(opening => opening.kind === 'door' && walls.has(opening.wall) && outside(walls.get(opening.wall)));
  if (candidates.length !== 1) return {found:false, reason:'no-unique-door', candidates:candidates.length, message:MESSAGES.noDoor};
  const [opening] = candidates, wall = walls.get(opening.wall);
  const length = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
  const ux = (wall.b[0] - wall.a[0]) / length, uz = (wall.b[1] - wall.a[1]) / length;
  // 從 a 看向 b，左側法線 (uz, −ux)、右側 (−uz, ux)（同 home-model.js 的 roomWalls）。朝外是沒有房間的那一側。
  const outward = wall.left ? [-uz, ux] : [uz, -ux];
  return {found:true, door:{openingId:opening.id, wallId:wall.id, inferred:true,
    midpoint:[wall.a[0] + ux * opening.offset, wall.a[1] + uz * opening.offset], outward, planBearing:planBearing(outward)}};
}

/* ---------- 0-4 分宮 ---------- */

/** 多邊形（可凹）用軸對齊矩形裁切（Sutherland–Hodgman，四個半平面）。 */
function clipToRect(polygon, {x0, x1, z0, z1}) {
  const planes = [[0, x0, 1], [0, x1, -1], [1, z0, 1], [1, z1, -1]];
  let out = polygon;
  for (const [axis, at, sign] of planes) {
    if (!out.length) break;
    const inside = point => sign * (point[axis] - at) >= 0;
    const cross = (p, q) => { const t = (at - p[axis]) / (q[axis] - p[axis]); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; };
    const next = [];
    for (let i = 0; i < out.length; i++) {
      const p = out[i], q = out[(i + 1) % out.length];
      if (inside(p)) { next.push(p); if (!inside(q)) next.push(cross(p, q)); }
      else if (inside(q)) next.push(cross(p, q));
    }
    out = next;
  }
  return out;
}

const byShare = (a, b) => Math.abs(a.ratio - b.ratio) > RATIO_EPSILON ? b.ratio - a.ratio : PALACES.indexOf(a.key) - PALACES.indexOf(b.key);
const atLeast = (ratio, threshold) => ratio >= threshold - RATIO_EPSILON;

/**
 * 由各宮比例（未取整）判斷房間所在宮位與「涉及宮位」。
 * @param shares [{key, ratio}]，只列 ratio > 0 的宮
 * @returns {{palace:string|null, crossing:boolean, spread:boolean, palaces:{key, direction, ratio}[]}}
 */
export function roomPalaces(shares) {
  const sorted = shares.map(share => ({...palace(share.key), ratio:share.ratio})).sort(byShare);
  const [top] = sorted;
  if (top && atLeast(top.ratio, MAIN_SHARE)) return {palace:top.key, crossing:false, spread:false, palaces:[top]};
  const listed = sorted.filter(share => atLeast(share.ratio, LISTED_SHARE));
  if (listed.length) return {palace:null, crossing:true, spread:false, palaces:listed};
  return {palace:null, crossing:true, spread:true, palaces:sorted.filter(share => atLeast(share.ratio, SPREAD_SHARE))};
}

/** 點所在的格（列、欄）。剛好在宮界上時歸較北、再較東的那一格。點要在外框內。 */
function cellOf([x, z], {x0, x1, z0, z1}) {
  const index = (value, lo, hi, towardLow) => {
    const step = (hi - lo) / 3;
    for (const k of [1, 2]) if (Math.abs(value - (lo + step * k)) <= COORD_EPSILON) return towardLow ? k - 1 : k;
    return Math.min(2, Math.max(0, Math.floor((value - lo) / step)));
  };
  return [index(z, z0, z1, true), index(x, x0, x1, false)];
}

/**
 * 轉正後的點（grid.toNorthUp 的結果）所在的宮，宮界規則同大門（較北、再較東）。
 * 超出外框多於 COORD_EPSILON 時回 null。
 */
export function palaceAt(grid, point) {
  const {bounds} = grid;
  const dx = Math.max(bounds.x0 - point[0], point[0] - bounds.x1, 0), dz = Math.max(bounds.z0 - point[1], point[1] - bounds.z1, 0);
  if (Math.hypot(dx, dz) > COORD_EPSILON) return null;
  const [row, col] = cellOf([Math.min(bounds.x1, Math.max(bounds.x0, point[0])), Math.min(bounds.z1, Math.max(bounds.z0, point[1]))], bounds);
  return GRID[row][col];
}

/**
 * 依大門度數把平面圖轉到正北朝上，外框切三乘三九宮，算每間房落在各宮的比例。
 * @param home   通過 fengshuiHome 的格局
 * @param door   frontDoor(home).door
 * @param facing 屋主量到的大門朝向（度，磁北）；approx 為選大約方位得來的（只原樣帶出）
 * @returns {{ok:true, facing, approx, rotation, door, bounds, cells, rooms, toNorthUp}
 *   | {ok:false, reason:'door-outside', outside:number, message:string}}
 */
export function palaceGrid(home, door, {facing, approx = false} = {}) {
  if (!Number.isFinite(facing)) throw new RangeError('大門朝向要是度數');
  const rotation = facing - door.planBearing;
  const r = rotation * Math.PI / 180, cos = Math.cos(r), sin = Math.sin(r);
  const toNorthUp = ([x, z]) => [x * cos - z * sin, x * sin + z * cos];
  const rooms = home.rooms.map(room => ({room, polygon:room.polygon.map(toNorthUp)}));
  const xs = rooms.flatMap(({polygon}) => polygon.map(point => point[0])), zs = rooms.flatMap(({polygon}) => polygon.map(point => point[1]));
  const bounds = {x0:Math.min(...xs), x1:Math.max(...xs), z0:Math.min(...zs), z1:Math.max(...zs)};
  const lines = (lo, hi) => [lo, lo + (hi - lo) / 3, lo + (hi - lo) * 2 / 3, hi];
  const xl = lines(bounds.x0, bounds.x1), zl = lines(bounds.z0, bounds.z1);
  const cells = GRID.flatMap((row, i) => row.map((key, j) => ({...palace(key), x0:xl[j], x1:xl[j + 1], z0:zl[i], z1:zl[i + 1]})));

  // 大門所在宮：開口中點往屋內移 DOOR_INSET。超出外框多於數值誤差時不分宮，不換判斷點。
  const [mx, mz] = toNorthUp(door.midpoint), [ox, oz] = toNorthUp(door.outward);
  const point = [mx - ox * DOOR_INSET, mz - oz * DOOR_INSET];
  const dx = Math.max(bounds.x0 - point[0], point[0] - bounds.x1, 0), dz = Math.max(bounds.z0 - point[1], point[1] - bounds.z1, 0);
  const outside = Math.hypot(dx, dz);
  if (outside > COORD_EPSILON) return {ok:false, reason:'door-outside', outside, message:MESSAGES.doorOutside};
  const inside = [Math.min(bounds.x1, Math.max(bounds.x0, point[0])), Math.min(bounds.z1, Math.max(bounds.z0, point[1]))];
  const [row, col] = cellOf(inside, bounds);

  return {
    ok:true, facing, approx:Boolean(approx), rotation,
    door:{openingId:door.openingId, wallId:door.wallId, inferred:true, planBearing:door.planBearing, palace:GRID[row][col]},
    bounds, cells,
    rooms:rooms.map(({room, polygon}) => {
      const area = Math.abs(signedArea(polygon));
      const shares = cells.map(cell => ({key:cell.key, ratio:Math.abs(signedArea(clipToRect(polygon, cell))) / area}))
        .filter(share => share.ratio > RATIO_EPSILON);
      const placed = roomPalaces(shares);
      return {roomId:room.id, name:room.name, type:room.type, area,
        shares:shares.map(share => ({...palace(share.key), ratio:share.ratio})).sort(byShare), ...placed};
    }),
    toNorthUp,
  };
}

/* ---------- 給後續卡片的入口：幾何前提 ---------- */

/** planGridPrerequisites 的狀態，依資料組合表由上到下的順序。 */
export const PREREQUISITE_ORDER = Object.freeze(['no-home', 'no-facing', 'unusable', 'no-door', 'door-outside', 'ok']);

/**
 * 分宮需要的幾何前提，對應資料組合表第 1、3、4、5 列，命中就停。這不是完整的產品分流：
 * 第 2 列（關閉風水）要在第 3 列之前、第 6～8 列（大約方位、入住年份）要在 ok 之後，由組新項目的呼叫端判斷。
 * @param input 草稿的 {homeModel, manualLayout, facing, approx}
 * @returns {{status:'no-home'} | {status:'no-facing'} | {status:'unusable', reason, message}
 *   | {status:'no-door', reason, candidates, message} | {status:'door-outside', reason, outside, message} | {status:'ok', grid}}
 */
export function planGridPrerequisites(input) {
  const {homeModel, manualLayout, facing, approx} = isObject(input) ? input : {};
  const found = fengshuiHome({homeModel, manualLayout});
  if (found.reason === 'no-home') return {status:'no-home'};
  if (typeof facing !== 'number' || !Number.isFinite(facing)) return {status:'no-facing'};
  if (!found.usable) return {status:'unusable', reason:found.reason, message:found.message};
  const door = frontDoor(found.home);
  if (!door.found) return {status:'no-door', reason:door.reason, candidates:door.candidates, message:door.message};
  const grid = palaceGrid(found.home, door.door, {facing, approx});
  if (!grid.ok) return {status:'door-outside', reason:grid.reason, outside:grid.outside, message:grid.message};
  return {status:'ok', grid};
}
