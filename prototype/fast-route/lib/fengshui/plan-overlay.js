// 「九宮線只畫在平面圖範圍內，八方字貼著平面圖外緣」：風水頁整戶平面圖上的九宮分界、八方名稱、推定大門。
// 九宮與八方在正北朝上的座標裡算（grid.bounds），再反向旋轉回平面圖座標；外框與分界線裁到平面圖的外接矩形，
// 八方字放在「中心往該宮方向」的射線上、剛好離開平面圖外接矩形的位置。大門用同一份 HomeModel 的開口中點與朝外方向。
import { COORD_EPSILON, frontDoor, palaceGrid } from './plan-grid.js';
import { DIRECTION_NAMES } from './liqi.js';

const EXACT = 1e-9;
/** 方位字字級＝整張圖寬的 1/28（390 寬的圖約 318px，換算約 11.4px）；同一份比例在各種格局的畫面字高相同。 */
export const FONT_SHARE = 1 / 28;
/** 可讀的下限：390 寬的圖 318px，方位字至少 11px（AESTHETIC-BAR 的手機字級下限），換成整張圖寬的比例。字級迴圈的結果低於這個比例就不採用。 */
export const READABLE_SHARE = 11 / 318;
/** 字級迴圈的上限（次數）；到上限還不合格時，字級每次放大 5%，最多 FONT_BOOSTS 次。 */
const FONT_ROUNDS = 20, FONT_BOOSTS = 20;
/** 放大也不合格時，在 11px 和目標字高之間細找：分幾格、找到的格子再二分幾次（見 fitFont 的 within）。 */
const FINE_STEPS = 128, FINE_HALVINGS = 20;
/** 細找也排不出時的例外（見 fitFont 的 shrink）：字級從 11px 往上到兩倍分幾格，找到的格子再二分 FINE_HALVINGS 次。 */
const SHRINK_STEPS = 128;
/** 標字避讓的步數上限：每步 .25 字高，400 步＝100 字高，遠超過平面圖旁所有標示的範圍。 */
const PUSH_LIMIT = 400;
/** 大門字樣離箭頭尖端最遠幾個字高（字框到尖端的距離），讓人看得出字樣指的是哪個箭頭。 */
const LABEL_REACH = 3;
/** 方位字互相避讓時，每個方向最多試幾步（每步 .25 字高，40 步＝10 字高）。 */
const CROWD_REACH = 40;
/** 細找時方位字沿平面圖外側找位置，往外最多幾步（每步 .25 字高）。 */
const TIGHT_OUT = 8;
/** wholeHomePlan 的 viewBox 留白（公尺），字級要用同一個寬度換算。 */
const VIEW_PAD = .55;
export const DOOR_LABEL = '大門（推定）';
export const DIRECTION_SLOTS = Object.freeze({
  north:[0, -1], northeast:[1, -1], east:[1, 0], southeast:[1, 1], south:[0, 1], southwest:[-1, 1], west:[-1, 0], northwest:[-1, -1],
});
const COLORS = {line:'#6f7f68', text:'#302b24', door:'#8f6944'};
/** 方位字自帶字型，不跟平面圖根 <svg> 的字型走：textHalfSize 的估計框是照這幾套中文字型量的，換根字型也不會擠出框。 */
export const OVERLAY_FONT = "'PingFang TC','Noto Sans TC','Noto Sans CJK TC','Microsoft JhengHei',sans-serif";

const escape = value => String(value).replace(/[&<>"']/g, char =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[char]);
const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance;

/** 字框估計（半寬、半高）。瀏覽器量到的中文字框寬 1.0 字高／字、高 1.23 字高（Chromium＋預設字型）；
 *  估計取寬 1.1、高 1.5（涵蓋行高較大的字型，例如 Noto Sans CJK 約 1.45），所以估計框一定比實際字框大。 */
export const textHalfSize = (text, font) => [[...text].length * font * .55, font * .75];

export class LayoutMismatchError extends Error {
  constructor(what) { super(`方位標示的分宮結果與平面圖不是同一份格局（${what}）`); this.name = 'LayoutMismatchError'; }
}

function assertSameLayout(grid, home) {
  const fail = what => { throw new LayoutMismatchError(what); };
  const found = frontDoor(home);
  if (!found.found) fail('找不到大門');
  const check = palaceGrid(home, found.door, {facing:grid.facing, approx:grid.approx});
  if (!check.ok) fail('大門對不上房間範圍');
  if (!near(check.rotation, grid.rotation, EXACT) || !near(check.door.planBearing, grid.door.planBearing, EXACT)) fail('方向');
  for (const key of ['openingId', 'wallId', 'palace']) if (check.door[key] !== grid.door[key]) fail(`大門 ${key}`);
  for (const key of ['x0', 'x1', 'z0', 'z1']) if (!near(check.bounds[key], grid.bounds[key], COORD_EPSILON)) fail(`外框 ${key}`);
  if (check.rooms.length !== grid.rooms.length) fail('房間數');
  check.rooms.forEach((room, i) => {
    if (room.roomId !== grid.rooms[i].roomId || !near(room.area, grid.rooms[i].area, EXACT)) fail(`房間 ${room.roomId}`);
  });
  return found.door;
}

/* ---------- 幾何小工具（平面圖座標，box 是 {x0,x1,z0,z1}） ---------- */
export const boxAt = (text, [x, z], font) => { const [hw, hh] = textHalfSize(text, font); return {x0:x - hw, x1:x + hw, z0:z - hh, z1:z + hh}; };
export const boxesOverlap = (a, b, gap = 0) => a.x0 - gap < b.x1 && b.x0 - gap < a.x1 && a.z0 - gap < b.z1 && b.z0 - gap < a.z1;
/** 線段 a–b 裁進 box，回 [a', b'] 或 null（Liang–Barsky）。 */
export function clipSegment([a, b], box) {
  let t0 = 0, t1 = 1;
  const d = [b[0] - a[0], b[1] - a[1]];
  for (const [p, q] of [[-d[0], a[0] - box.x0], [d[0], box.x1 - a[0]], [-d[1], a[1] - box.z0], [d[1], box.z1 - a[1]]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  return [[a[0] + d[0] * t0, a[1] + d[1] * t0], [a[0] + d[0] * t1, a[1] + d[1] * t1]];
}
const grow = (box, by) => ({x0:box.x0 - by, x1:box.x1 + by, z0:box.z0 - by, z1:box.z1 + by});
const corners = box => [[box.x0, box.z0], [box.x1, box.z0], [box.x1, box.z1], [box.x0, box.z1]];

/** 版面（不含 markup）：給定字級，排出外框、分界線、八方字、大門圈、箭頭、大門字樣。tight 只在細找（fitFont 的 within）時開。 */
function layout(grid, home, door, font, tight = false) {
  const r = grid.rotation * Math.PI / 180, cos = Math.cos(r), sin = Math.sin(r);
  const fromNorthUp = ([x, z]) => [x * cos + z * sin, -x * sin + z * cos];
  const toNorthUp = ([x, z]) => [x * cos - z * sin, x * sin + z * cos];
  const {x0, x1, z0, z1} = grid.bounds;
  const planPoints = [...home.rooms.flatMap(room => room.polygon), ...home.walls.flatMap(wall => [wall.a, wall.b])];
  const xs = planPoints.map(p => p[0]), zs = planPoints.map(p => p[1]);
  const plan = {x0:Math.min(...xs), x1:Math.max(...xs), z0:Math.min(...zs), z1:Math.max(...zs)};
  // 畫出來的牆有厚度（wholeHomePlan 的 wallDiagram 以 wall.thickness 為線寬）。標字避讓、搬移與最後的合格判斷都用
  // 「看得到的平面圖」：房間＋每道牆兩端各往四周擴半個牆厚（涵蓋平頭線端的整條牆線）。九宮線與外框仍裁到 plan。
  const seen = visiblePlan(home);
  const onWall = box => home.walls.some(wall => clipSegment([wall.a, wall.b], grow(box, wall.thickness / 2)));

  // 外框與兩直兩橫：正北朝上算好，轉回平面圖，再裁到平面圖外接矩形。
  const third = (lo, hi, k) => lo + (hi - lo) * k / 3;
  const frameEdges = [[[x0, z0], [x1, z0]], [[x1, z0], [x1, z1]], [[x1, z1], [x0, z1]], [[x0, z1], [x0, z0]]];
  const dividers = [1, 2].flatMap(k => [[[third(x0, x1, k), z0], [third(x0, x1, k), z1]], [[x0, third(z0, z1, k)], [x1, third(z0, z1, k)]]]);
  const clip = segments => segments.map(([a, b]) => clipSegment([fromNorthUp(a), fromNorthUp(b)], plan)).filter(Boolean)
    .filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > EXACT);
  const frame = clip(frameEdges), lines = clip(dividers);

  // 大門：開口中點畫圈，往朝外方向畫短箭頭。
  const [mx, mz] = door.midpoint, [ox, oz] = door.outward;
  const radius = font * .6, length = font * 1.2, head = font * .45;
  const tip = [mx + ox * length, mz + oz * length];
  const wings = [1, -1].map(side => [tip[0] - ox * head - oz * head * .6 * side, tip[1] - oz * head + ox * head * .6 * side]);
  const arrow = [[[mx, mz], tip], [wings[0], tip], [wings[1], tip]];
  const doorBox = {x0:mx - radius, x1:mx + radius, z0:mz - radius, z1:mz + radius};
  const arrowHits = box => arrow.some(segment => clipSegment(segment, box));

  // 八方：中心往該宮（外框角或邊中點）的射線上，字框剛好離開看得到的平面圖（seen）＋間距；字的中心還沒進到自己那一宮
  // （正北朝上的九宮，外框以外照同一欄同一列延伸）就再往外移，碰到箭頭或大門圈也再往外移。
  const column = (v, lo, hi) => v < lo + (hi - lo) / 3 ? -1 : v > lo + (hi - lo) * 2 / 3 ? 1 : 0;
  const inPalace = (point, [sx, sz]) => { const [x, z] = toNorthUp(point); return column(x, x0, x1) === sx && column(z, z0, z1) === sz; };
  const gap = font * .3, step = font * .25;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, center = fromNorthUp([cx, cz]);
  const nearDoor = (name, point) => arrowHits(grow(boxAt(name, point, font), gap)) || boxesOverlap(boxAt(name, point, font), doorBox, gap);
  const directions = Object.entries(DIRECTION_SLOTS).map(([key, [sx, sz]]) => {
    const name = DIRECTION_NAMES[key];
    const target = fromNorthUp([sx < 0 ? x0 : sx > 0 ? x1 : cx, sz < 0 ? z0 : sz > 0 ? z1 : cz]);
    let dx = target[0] - center[0], dz = target[1] - center[1];
    const n = Math.hypot(dx, dz); dx /= n; dz /= n;
    const [hw, hh] = textHalfSize(name, font);
    const exit = (d, c, lo, hi, half) => d > EXACT ? (hi + half + gap - c) / d : d < -EXACT ? (lo - half - gap - c) / d : Infinity;
    let t = Math.min(exit(dx, center[0], seen.x0, seen.x1, hw), exit(dz, center[1], seen.z0, seen.z1, hh));
    let at = [center[0] + dx * t, center[1] + dz * t];
    for (let i = 0; i < PUSH_LIMIT && !inPalace(at, [sx, sz]); i++) { t += step; at = [center[0] + dx * t, center[1] + dz * t]; }
    for (let i = 0; i < PUSH_LIMIT && nearDoor(name, at); i++) { t += step; at = [center[0] + dx * t, center[1] + dz * t]; }
    return {key, name, at, dir:[dx, dz], slot:[sx, sz], clear:!nearDoor(name, at) && inPalace(at, [sx, sz])};
  });
  // 相鄰兩個字撞在一起時，先移四個角的字，再移邊上的字。每個字在「沿自己的射線往外」「沿 x 往外」「沿 z 往外」三個方向、
  // 各 CROWD_REACH 步內，找不碰其他字、仍在該宮、不碰看得到的平面圖（seen）與大門標示的位置，挑整張圖最不變寬的（同寬取步數少的）。
  // 細長的家短邊放不下三個字時，角落的字因此改往長邊外側移，圖不會變寬。都找不到才照舊沿射線一直往外推。
  const crowded = (d, i, at = d.at) => directions.some((o, j) => j !== i && boxesOverlap(boxAt(d.name, at, font), boxAt(o.name, o.at, font), gap));
  const planGap = grow(seen, gap);
  const fits = (d, i, at) => !crowded(d, i, at) && inPalace(at, d.slot) && !nearDoor(d.name, at) && !boxesOverlap(boxAt(d.name, at, font), planGap);
  const order = directions.map((d, i) => i).sort((a, b) => (directions[b].slot[0] && directions[b].slot[1] ? 1 : 0) - (directions[a].slot[0] && directions[a].slot[1] ? 1 : 0));
  for (const i of order) {
    const d = directions[i];
    if (!crowded(d, i)) continue;
    const others = [...planPoints.map(p => p[0]), ...directions.flatMap((o, j) => j === i ? [] : [boxAt(o.name, o.at, font).x0, boxAt(o.name, o.at, font).x1])];
    const lo = Math.min(...others), hi = Math.max(...others);
    const out = [Math.sign(d.at[0] - center[0]), Math.sign(d.at[1] - center[1])];
    let best = null, score = Infinity;
    for (let k = 1; k <= CROWD_REACH; k++) for (const [ux, uz] of [d.dir, [out[0], 0], [0, out[1]]]) {
      if (!ux && !uz) continue;
      const at = [d.at[0] + ux * step * k, d.at[1] + uz * step * k];
      if (!fits(d, i, at)) continue;
      const box = boxAt(d.name, at, font), width = Math.max(hi, box.x1) - Math.min(lo, box.x0) + k * 1e-6;
      if (width < score) { score = width; best = at; }
    }
    if (best) d.at = best;
    else for (let k = 0; k < PUSH_LIMIT && crowded(d, i); k++) d.at = [d.at[0] + d.dir[0] * step, d.at[1] + d.dir[1] * step];
  }
  // 大門字樣：在箭頭尖端附近（字框離尖端不超過 LABEL_REACH 字高，含貼著平面圖外緣、箭頭兩側的位置），
  // 不碰方位字、房間、線、箭頭與大門圈的位置裡，挑讓整張圖最不變寬的；同寬時挑離尖端近的。
  // 附近都被擋住，才沿朝外方向往外找，最多 PUSH_LIMIT 步。withDirections 為 false 時不看方位字（細找時預留位置用）。
  const [lw, lh] = textHalfSize(DOOR_LABEL, font), reach = Math.abs(ox) * lw + Math.abs(oz) * lh + font * .25;
  const back = Math.ceil(reach / step) + Math.ceil(lw * 2 / step);
  function findLabel(withDirections) {
    const shown = withDirections ? directions : [];
    const blocked = box => shown.some(d => boxesOverlap(box, boxAt(d.name, d.at, font), gap))
      || [...frame, ...lines].some(segment => clipSegment(segment, box)) || arrowHits(box) || boxesOverlap(box, doorBox)
      || home.rooms.some(room => polygonHitsBox(room.polygon, box)) || onWall(box);
    const othersX = [...planPoints, ...frame.flat(), ...lines.flat(), ...corners(doorBox), tip, ...wings,
      ...shown.flatMap(d => corners(boxAt(d.name, d.at, font)))].map(p => p[0]);
    const lo = Math.min(...othersX), hi = Math.max(...othersX);
    let label = null, best = Infinity;
    for (let out = -back; out < 12; out++) for (let side = -8; side <= 8; side++) {
      const along = side * font * .8, away = reach + out * step;
      const at = [tip[0] + ox * away - oz * along, tip[1] + oz * away + ox * along];
      const box = grow(boxAt(DOOR_LABEL, at, font), gap / 2);
      const far = Math.hypot(Math.max(box.x0 - tip[0], 0, tip[0] - box.x1), Math.max(box.z0 - tip[1], 0, tip[1] - box.z1));
      if (far > font * LABEL_REACH || blocked(box)) continue;
      const score = Math.max(hi, box.x1) - Math.min(lo, box.x0) + Math.hypot(at[0] - tip[0], at[1] - tip[1]) * 1e-3;
      if (score < best) { best = score; label = at; }
    }
    if (!label) for (let out = 12; out < PUSH_LIMIT && !label; out++) {
      const at = [tip[0] + ox * (reach + out * step), tip[1] + oz * (reach + out * step)];
      if (!blocked(grow(boxAt(DOOR_LABEL, at, font), gap / 2))) label = at;
    }
    return label;
  }

  // 只有細找（tight）才做：字超出平面圖左右範圍時，沿看得到的平面圖（seen）四邊的外側（每步 .25 字高、往外最多 TIGHT_OUT 步）
  // 找仍在該宮、不碰其他字、平面圖、大門標示，也不佔大門字樣預留位置的地方，挑自己超出左右範圍最少的（一樣少時離原位置最近）。
  // 細長的家，角落的字這樣可以改放在長邊外側，不必放在短邊外面把圖撐寬；大門字樣先預留（不看方位字時它會放的位置），
  // 免得方位字搬過去後把它擠到短邊外面。一般的排法不走這一步，所以合格的格局結果不變。
  // 另外在原高度試「字框＋間距剛好離開大門圈或箭頭」的左右兩個位置：大門在短邊時，那一端的方位字只能放在箭頭外面，
  // .25 字高一格的位置會多佔最多一格寬，圖就超過 5bb7783 的寬度。
  if (tight) {
    const spot = findLabel(false), reserved = spot && grow(boxAt(DOOR_LABEL, spot, font), gap / 2);
    for (const i of order) {
      const d = directions[i], [hw, hh] = textHalfSize(d.name, font);
      const spill = at => Math.max(0, at[0] + hw - plan.x1) + Math.max(0, plan.x0 - at[0] + hw);
      if (spill(d.at) <= EXACT) continue;
      const candidates = [];
      for (let k = 0; k <= TIGHT_OUT; k++) {
        const out = gap + k * step + EXACT;
        for (let x = seen.x0 - hw - out; x <= seen.x1 + hw + out; x += step) candidates.push([x, seen.z0 - hh - out], [x, seen.z1 + hh + out]);
        for (let z = seen.z0 - hh - out; z <= seen.z1 + hh + out; z += step) candidates.push([seen.x0 - hw - out, z], [seen.x1 + hw + out, z]);
      }
      for (const x of [tip[0], ...wings.map(wing => wing[0]), doorBox.x0, doorBox.x1]) {
        candidates.push([x - gap - hw - EXACT, d.at[1]], [x + gap + hw + EXACT, d.at[1]]);
      }
      const far = at => Math.hypot(at[0] - d.at[0], at[1] - d.at[1]);
      const better = candidates.filter(at => inPalace(at, d.slot) && spill(at) < spill(d.at) - EXACT)
        .sort((a, b) => spill(a) - spill(b) || far(a) - far(b));
      const found = better.find(at => fits(d, i, at) && !(reserved && boxesOverlap(boxAt(d.name, at, font), reserved, gap)));
      if (found) { d.at = found; d.clear = true; }
    }
  }
  const directionsClear = directions.every((d, i) => d.clear && !crowded(d, i) && inPalace(d.at, d.slot) && !nearDoor(d.name, d.at)
    && !boxesOverlap(boxAt(d.name, d.at, font), seen) && !onWall(boxAt(d.name, d.at, font)));

  let label = findLabel(true);
  // 找不到時 clear 為 false，planOverlay 不採用這個字級的排法。
  const labelClear = label !== null && !onWall(boxAt(DOOR_LABEL, label, font));
  label ??= [tip[0] + ox * reach, tip[1] + oz * reach];

  const points = [...frame.flat(), ...lines.flat(), ...corners(doorBox), tip, ...wings, ...corners(boxAt(DOOR_LABEL, label, font)),
    ...directions.flatMap(d => corners(boxAt(d.name, d.at, font)))];
  return {frame, lines, directions, circle:{center:[mx, mz], radius}, tip, wings, label, points, planPoints, clear:directionsClear && labelClear};
}

/** 看得到的平面圖外接矩形：房間頂點，以及每道牆兩端往 x、z 各擴半個牆厚（平頭的牆線整條都在裡面）。 */
function visiblePlan(home) {
  const xs = [], zs = [];
  for (const room of home.rooms) for (const [x, z] of room.polygon) { xs.push(x); zs.push(z); }
  for (const wall of home.walls) for (const [x, z] of [wall.a, wall.b]) {
    const half = wall.thickness / 2;
    xs.push(x - half, x + half); zs.push(z - half, z + half);
  }
  return {x0:Math.min(...xs), x1:Math.max(...xs), z0:Math.min(...zs), z1:Math.max(...zs)};
}

/** 方框與多邊形是否相交（任一邊相交，或一方的頂點在另一方內）。 */
function polygonHitsBox(polygon, box) {
  const inside = ([x, z]) => x > box.x0 && x < box.x1 && z > box.z0 && z < box.z1;
  if (polygon.some(inside)) return true;
  if (polygon.some((p, i) => clipSegment([p, polygon[(i + 1) % polygon.length]], box))) return true;
  const [px, pz] = [(box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2];
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i], [xj, zj] = polygon[j];
    if ((zi > pz) !== (zj > pz) && px < (xj - xi) * (pz - zi) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

/**
 * 5bb7783 畫法（完整旋轉九宮框＋框外八方字＋大門圈、箭頭、字樣）排出來的整張圖寬，算法與常數照抄 5bb7783 的
 * plan-overlay.js（字級夾在 .36–1 公尺、外框長邊＋1.1 公尺的 1/18；字框半寬 .55、半高 .6 字高）。
 * 新排法的圖寬不超過它，390 寬平面圖的比例就不會低於 5bb7783。
 */
function legacyWidthFloor(grid, planPoints, door) {
  const r = grid.rotation * Math.PI / 180, cos = Math.cos(r), sin = Math.sin(r);
  const fromNorthUp = ([x, z]) => [x * cos + z * sin, -x * sin + z * cos];
  const {x0, x1, z0, z1} = grid.bounds, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const font = Math.min(1, Math.max(.36, (Math.max(x1 - x0, z1 - z0) + 1.1) / 18));
  const half = text => [[...text].length * font * .55, font * .6];
  const gap = Math.hypot(...half('東北')) + font * .3;
  const xs = [...planPoints, ...[[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(fromNorthUp)].map(p => p[0]);
  for (const [key, [sx, sz]] of Object.entries(DIRECTION_SLOTS)) {
    const [x] = fromNorthUp([sx < 0 ? x0 - gap : sx > 0 ? x1 + gap : cx, sz < 0 ? z0 - gap : sz > 0 ? z1 + gap : cz]);
    const [hw] = half(DIRECTION_NAMES[key]);
    xs.push(x - hw, x + hw);
  }
  const [mx, mz] = door.midpoint, [ox, oz] = door.outward, length = font * 1.6, head = font * .5;
  const tip = [mx + ox * length, mz + oz * length];
  const wings = [1, -1].map(side => tip[0] - ox * head - oz * head * .6 * side);
  const [lw, lh] = half(DOOR_LABEL), reach = Math.abs(ox) * lw + Math.abs(oz) * lh + font * .25, lx = tip[0] + ox * reach;
  xs.push(mx - font * .6, mx + font * .6, tip[0], ...wings, lx - lw, lx + lw);
  return Math.max(...xs) - Math.min(...xs) + VIEW_PAD * 2;
}

/** 排出來的整張圖寬（同 wholeHomePlan 的 viewBox：平面圖與全部標示，再加兩側留白）。 */
const viewWidth = view => {
  const xs = [...view.planPoints, ...view.points].map(p => p[0]);
  return Math.max(...xs) - Math.min(...xs) + VIEW_PAD * 2;
};

/**
 * 字級：從下限（只有平面圖時的圖寬 × FONT_SHARE）只往上調，直到字級與「排出來的圖寬 × FONT_SHARE」相差不到百萬分之一，
 * 停下來時字高約 11.4px（390 寬），是由下往上第一個合格的字級（圖最大）。到 FONT_ROUNDS 次還沒停：
 * 可讀（≥ READABLE_SHARE）又排得開就用；否則每次放大 5%，最多 FONT_BOOSTS 次；再不合格就在 11px 與目標字高之間細找（within）。
 * 「合格」在這幾條路上都一樣：標字互不重疊也不碰線（clear）、字高 ≥ READABLE_SHARE、圖寬 ≤ legacyWidthFloor。
 * 細找也不合格時，不分是證明排不下還是沒找到，一律走同一個例外（shrink）：只放寬「圖寬 ≤ legacyWidthFloor」，
 * 平面圖因此比 5bb7783 小，回傳值帶 shrunk:true。例外也排不出才回 null（不畫標示）。
 * 分界線是整條線裁到平面圖外接矩形，與字級無關，不會因為字級不同而少畫。
 * @returns {{font:number, view:object, shrunk?:true}|null}
 */
function fitFont(grid, home, door) {
  const planXs = layout(grid, home, door, 1).planPoints.map(p => p[0]);
  let font = (Math.max(...planXs) - Math.min(...planXs) + VIEW_PAD * 2) * FONT_SHARE;
  const floor = legacyWidthFloor(grid, layout(grid, home, door, 1).planPoints, door);
  const ok = (view, f) => view.clear && f >= viewWidth(view) * READABLE_SHARE && viewWidth(view) <= floor * (1 + 1e-9);
  for (let i = 0; i < FONT_ROUNDS; i++) {
    const view = layout(grid, home, door, font), wanted = viewWidth(view) * FONT_SHARE;
    if (wanted <= font * (1 + 1e-6)) return ok(view, font) ? {font, view} : boost(font);
    font = wanted;
  }
  return boost(font);

  function boost(start) {
    let f = start;
    for (let i = 0; i <= FONT_BOOSTS; i++, f *= 1.05) {
      const view = layout(grid, home, door, f);
      if (ok(view, f)) return {font:f, view};
    }
    return within();
  }

  /**
   * 目標字高（約 11.4px）排不進 5bb7783 的圖寬時，在「可讀下限 11px」和目標之間找：字級範圍從「只有平面圖時的圖寬 ×
   * READABLE_SHARE」（再小一定不到 11px）到「5bb7783 圖寬 × FONT_SHARE」（目標字高），由大往小分 FINE_STEPS 格，
   * 第一個合格的字級再和上一格（不合格）之間二分 FINE_HALVINGS 次往上逼近，取字最大的合格排法。
   * 合格＝ok()，而且字不超過目標字高（字級 ≤ 圖寬 × FONT_SHARE）：排緊以後圖變窄，字不會因此比一般格局的字大。
   */
  function within() {
    const good = (view, f) => ok(view, f) && f <= viewWidth(view) * FONT_SHARE * (1 + 1e-6);
    const lo = (Math.max(...planXs) - Math.min(...planXs) + VIEW_PAD * 2) * READABLE_SHARE, hi = floor * FONT_SHARE;
    let above = null;
    for (let k = 0; k <= FINE_STEPS; k++) {
      const f = hi - (hi - lo) * k / FINE_STEPS, view = layout(grid, home, door, f, true);
      if (!good(view, f)) { above = f; continue; }
      let found = {font:f, view}, low = f;
      for (let i = 0; above !== null && i < FINE_HALVINGS; i++) {
        const mid = (low + above) / 2, v = layout(grid, home, door, mid, true);
        if (good(v, mid)) { found = {font:mid, view:v}; low = mid; } else above = mid;
      }
      return found;
    }
    return shrink();
  }

  /**
   * 例外：字維持 ≥ 11px、標字互不重疊、方位字在該宮、九宮與大門照畫，只放寬「圖寬 ≤ 5bb7783」。
   * 字級從可讀下限（只有平面圖時的圖寬 × READABLE_SHARE）往上到兩倍，由小往大分 SHRINK_STEPS 格，第一個「排得開、
   * 字 ≥ 11px」的字級再和前一格（不合格）之間二分 FINE_HALVINGS 次往下逼近：字級越小，標示佔的寬度越少，平面圖縮得越少。
   * 用細找的排法（tight），細長的家角落的字才放得到長邊外側。
   */
  function shrink() {
    const good = (view, f) => view.clear && f >= viewWidth(view) * READABLE_SHARE;
    const lo = (Math.max(...planXs) - Math.min(...planXs) + VIEW_PAD * 2) * READABLE_SHARE, hi = lo * 2;
    let below = null;
    for (let k = 0; k <= SHRINK_STEPS; k++) {
      const f = lo + (hi - lo) * k / SHRINK_STEPS, view = layout(grid, home, door, f, true);
      if (!good(view, f)) { below = f; continue; }
      let found = {font:f, view, shrunk:true}, high = f;
      for (let i = 0; below !== null && i < FINE_HALVINGS; i++) {
        const mid = (high + below) / 2, v = layout(grid, home, door, mid, true);
        if (good(v, mid)) { found = {font:mid, view:v, shrunk:true}; high = mid; } else below = mid;
      }
      return found;
    }
    return null;
  }
}

/**
 * @param grid planGridPrerequisites 回 ok 的分宮結果
 * @param home 算出這份 grid 的同一份 HomeModel
 * @returns {{markup:string, points:number[][], font:number, family:string, shrunk?:true}|null} font：方位字的字級（平面圖單位），wholeHomePlan
 *   讓房名不小於它，擴框後房名在手機上仍 ≥ 11px。family：方位字的字型，wholeHomePlan 讓房名與釘號用同一套無襯線字。shrunk：走了例外，平面圖比 5bb7783 小（見 fitFont）。
 *   連例外都排不出時回 null，頁面只畫平面圖（同對不上格局時）。
 */
export function planOverlay(grid, home) {
  const door = assertSameLayout(grid, home);
  const fitted = fitFont(grid, home, door);
  if (!fitted) return null;
  const {font, view, shrunk} = fitted;
  const xy = ([x, z]) => `x="${x}" y="${z}"`;
  const text = (attr, label, at, color) =>
    `<text ${attr} ${xy(at)} font-size="${font}" text-anchor="middle" dominant-baseline="central" fill="${color}">${escape(label)}</text>`;
  const line = (attr, [a, b], width, dash = '') =>
    `<line ${attr} x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${COLORS.line}" stroke-width="${width}"${dash}/>`;
  const {circle, tip, wings} = view, [mx, mz] = circle.center;
  return {
    markup:`<g class="feng-plan-overlay" data-feng-overlay="" font-family="${OVERLAY_FONT}">`
      + view.frame.map(segment => line('data-feng-frame=""', segment, font / 12)).join('')
      + view.lines.map(segment => line('data-feng-line=""', segment, font / 18, ` stroke-dasharray="${font / 2} ${font / 3}"`)).join('')
      + view.directions.map(d => text(`data-feng-direction="${d.key}"`, d.name, d.at, COLORS.text)).join('')
      + `<circle data-feng-door="" cx="${mx}" cy="${mz}" r="${circle.radius}" fill="none" stroke="${COLORS.door}" stroke-width="${font / 8}"/>`
      + `<path data-feng-arrow="" d="M${mx} ${mz} L${tip[0]} ${tip[1]} M${wings[0][0]} ${wings[0][1]} L${tip[0]} ${tip[1]} L${wings[1][0]} ${wings[1][1]}" fill="none" stroke="${COLORS.door}" stroke-width="${font / 8}" stroke-linecap="round" stroke-linejoin="round"/>`
      + text('data-feng-door-label=""', DOOR_LABEL, view.label, COLORS.door)
      + '</g>',
    points:view.points,
    font,
    family:OVERLAY_FONT,
    ...(shrunk ? {shrunk} : {}),
  };
}
