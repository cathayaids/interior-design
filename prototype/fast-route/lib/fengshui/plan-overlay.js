// 風水頁整戶平面圖上的方位標示：九宮分界、八方名稱、推定大門。輸出給 wholeHomePlan 的 overlay（{markup, points}）。
// 九宮與八方在正北朝上的座標裡排（grid.bounds、grid.cells），再反向旋轉回平面圖座標；大門用同一份 HomeModel 的開口中點與朝外方向。
// 純函式，座標單位公尺。不改 grid 格式，也不寫回 grid 或 home。
import { COORD_EPSILON, frontDoor, palaceGrid } from './plan-grid.js';
import { DIRECTION_NAMES } from './liqi.js';

/** 角度與面積的比對容差。 */
const EXACT = 1e-9;
/**
 * 方位字與大門字樣的字級（公尺），夾在上下限內。依「外框長邊＋圖框留白」換算：標字會把圖框撐大，
 * 字級跟著整張圖的寬度走，各種大小的格局在畫面上的字高才一樣（390 寬約 10.9px）。
 */
export const FONT_MIN = .36;
export const FONT_MAX = 1;
const FONT_PER_METRE = 1 / 18;
const FRAME_MARGIN = 1.1;
export const DOOR_LABEL = '大門（推定）';
/** 八方標示的位置：正北朝上時外框外側的哪一邊（-1 外框較小那側、0 中點、1 較大那側），中宮不標。 */
export const DIRECTION_SLOTS = Object.freeze({
  north:[0, -1], northeast:[1, -1], east:[1, 0], southeast:[1, 1], south:[0, 1], southwest:[-1, 1], west:[-1, 0], northwest:[-1, -1],
});
const COLORS = {line:'#6f7f68', text:'#302b24', door:'#8f6944'};

const escape = value => String(value).replace(/[&<>"']/g, char =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[char]);
const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance;

/** 估計的文字框半寬、半高（以字級計：中文字約一個字寬，加一點留白）。 */
export const textHalfSize = (text, font) => [[...text].length * font * .55, font * .6];

/** grid 與 home 不是同一份格局時丟的錯誤；呼叫端只接住這一種，其他錯誤照常拋出。 */
export class LayoutMismatchError extends Error {
  constructor(what) { super(`方位標示的分宮結果與平面圖不是同一份格局（${what}）`); this.name = 'LayoutMismatchError'; }
}

/**
 * grid 與 home 必須是同一份格局：用 home 重算一次分宮，逐欄比對；任一不同就丟 Error、不畫。
 * 只比大門編號不夠（同一種內建格局不同坪數的大門編號相同、座標不同）。
 */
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

/**
 * @param grid planGridPrerequisites 回 ok 的分宮結果
 * @param home 算出這份 grid 的同一份 HomeModel
 * @returns {{markup:string, points:number[][]}} points 是所有標示的外緣（平面圖座標），給 wholeHomePlan 擴大 viewBox
 */
export function planOverlay(grid, home) {
  const door = assertSameLayout(grid, home);
  const r = grid.rotation * Math.PI / 180, cos = Math.cos(r), sin = Math.sin(r);
  // grid.toNorthUp 的反函數：正北朝上 → 平面圖。
  const fromNorthUp = ([x, z]) => [x * cos + z * sin, -x * sin + z * cos];
  const {x0, x1, z0, z1} = grid.bounds;
  const font = Math.min(FONT_MAX, Math.max(FONT_MIN, (Math.max(x1 - x0, z1 - z0) + FRAME_MARGIN) * FONT_PER_METRE));
  const xy = ([x, z]) => `x="${x}" y="${z}"`;
  const points = [];
  const box = (text, [x, z]) => { const [hw, hh] = textHalfSize(text, font); points.push([x - hw, z - hh], [x + hw, z - hh], [x + hw, z + hh], [x - hw, z + hh]); };
  const text = (attr, label, at, color) => { box(label, at);
    return `<text ${attr} ${xy(at)} font-size="${font}" text-anchor="middle" dominant-baseline="central" fill="${color}">${escape(label)}</text>`; };

  // 外框與兩直兩橫的宮界線。
  const corners = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(fromNorthUp);
  points.push(...corners);
  const third = (lo, hi, k) => lo + (hi - lo) * k / 3;
  const lines = [1, 2].flatMap(k => [[[third(x0, x1, k), z0], [third(x0, x1, k), z1]], [[x0, third(z0, z1, k)], [x1, third(z0, z1, k)]]])
    .map(([a, b]) => [fromNorthUp(a), fromNorthUp(b)]);
  const frame = `<polygon data-feng-frame="" points="${corners.map(point => point.join(',')).join(' ')}" fill="none" stroke="${COLORS.line}" stroke-width="${font / 12}"/>`;
  const dividers = lines.map(([a, b]) => `<line data-feng-line="" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${COLORS.line}" stroke-width="${font / 18}" stroke-dasharray="${font / 2} ${font / 3}"/>`);

  // 八方：外框外側，距離外框至少一個字框外接圓半徑再留一點，字框不碰框線。
  const [hw2, hh2] = textHalfSize('東北', font), gap = Math.hypot(hw2, hh2) + font * .3;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const labels = Object.entries(DIRECTION_SLOTS).map(([key, [sx, sz]]) => {
    const at = [sx < 0 ? x0 - gap : sx > 0 ? x1 + gap : cx, sz < 0 ? z0 - gap : sz > 0 ? z1 + gap : cz];
    return text(`data-feng-direction="${key}"`, DIRECTION_NAMES[key], fromNorthUp(at), COLORS.text);
  });

  // 推定大門：開口中點畫圈，往朝外方向畫短箭頭，字樣放在箭頭尖端外側。
  const [mx, mz] = door.midpoint, [ox, oz] = door.outward;
  const radius = font * .6, length = font * 1.6, head = font * .5;
  const tip = [mx + ox * length, mz + oz * length];
  const wings = [1, -1].map(side => [tip[0] - ox * head - oz * head * .6 * side, tip[1] - oz * head + ox * head * .6 * side]);
  points.push([mx - radius, mz - radius], [mx + radius, mz + radius], tip, ...wings);
  const [lw, lh] = textHalfSize(DOOR_LABEL, font), reach = Math.abs(ox) * lw + Math.abs(oz) * lh + font * .25;
  const circle = `<circle data-feng-door="" cx="${mx}" cy="${mz}" r="${radius}" fill="none" stroke="${COLORS.door}" stroke-width="${font / 8}"/>`;
  const arrow = `<path data-feng-arrow="" d="M${mx} ${mz} L${tip[0]} ${tip[1]} M${wings[0][0]} ${wings[0][1]} L${tip[0]} ${tip[1]} L${wings[1][0]} ${wings[1][1]}" fill="none" stroke="${COLORS.door}" stroke-width="${font / 8}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const doorLabel = text('data-feng-door-label=""', DOOR_LABEL, [tip[0] + ox * reach, tip[1] + oz * reach], COLORS.door);

  return {markup:`<g class="feng-plan-overlay" data-feng-overlay="">${frame}${dividers.join('')}${labels.join('')}${circle}${arrow}${doorLabel}</g>`, points};
}
