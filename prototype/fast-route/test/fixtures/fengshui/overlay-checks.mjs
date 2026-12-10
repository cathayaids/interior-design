// Reads a plan overlay back from its SVG markup and lists every layout problem a reader would see: overlapping labels,
// labels on lines, the arrow or door circle over a label, labels on rooms or walls, direction names inside the plan's
// box or outside their palace, labels clipped by the view, and nine-palace lines or frame lines missing or drawn in the
// wrong place. Only the markup is read; the geometry here is written separately from plan-overlay.js (it shares only
// textHalfSize, the label size estimate both sides must agree on).
import { DOOR_LABEL, planOverlay, textHalfSize } from '../../../lib/fengshui/plan-overlay.js';
import { planGridPrerequisites } from '../../../lib/fengshui/plan-grid.js';
import { wholeHomePlan } from '../../../lib/home-plan-svg.js';
import { presetHome } from '../home-plan-svg/cases.mjs';
import { LAYOUTS } from '../../../lib/entry-presets.js';
import { IRREGULAR_HOMES, longHome } from './irregular-homes.mjs';

/** Width of the plan image on the feng-shui page at 390 px (width-limited), in px. */
export const IMAGE_PX = 318;
const EXACT = 1e-9;

const attrs = tag => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v]));
const nums = s => s.trim().split(/[\s,]+/).map(Number);
const box = (text, [x, z], f) => { const [hw, hh] = textHalfSize(text, f); return {x0:x - hw, x1:x + hw, z0:z - hh, z1:z + hh}; };
const grow = (b, d) => ({x0:b.x0 - d, x1:b.x1 + d, z0:b.z0 - d, z1:b.z1 + d});
const hit = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;
const cross = (p, q, r, s) => {
  const d = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const d1 = d(r, s, p), d2 = d(r, s, q), d3 = d(p, q, r), d4 = d(p, q, s);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0)) && d1 !== 0 && d2 !== 0 && d3 !== 0 && d4 !== 0;
};
const inBox = ([x, z], b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1;
function segHitsBox([a, b], bx) {
  if (inBox(a, bx) || inBox(b, bx)) return true;
  const c = [[bx.x0, bx.z0], [bx.x1, bx.z0], [bx.x1, bx.z1], [bx.x0, bx.z1]];
  return c.some((p, i) => cross(a, b, p, c[(i + 1) % 4]));
}
function inPoly([px, pz], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > pz) !== (zj > pz) && px < (xj - xi) * (pz - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
const polyHitsBox = (poly, bx) => poly.some(p => inBox(p, bx)) || poly.some((p, i) => segHitsBox([p, poly[(i + 1) % poly.length]], bx))
  || inPoly([(bx.x0 + bx.x1) / 2, (bx.z0 + bx.z1) / 2], poly);
const distToSeg = ([px, pz], [[ax, az], [bx, bz]]) => {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
};
/** The palace a north-up point falls in (thirds of the grid bounds). */
function sector([x, z], {x0, x1, z0, z1}) {
  const col = x < x0 + (x1 - x0) / 3 ? -1 : x > x0 + 2 * (x1 - x0) / 3 ? 1 : 0;
  const row = z < z0 + (z1 - z0) / 3 ? -1 : z > z0 + 2 * (z1 - z0) / 3 ? 1 : 0;
  return {'0,-1':'north', '1,-1':'northeast', '1,0':'east', '1,1':'southeast', '0,1':'south', '-1,1':'southwest', '-1,0':'west', '-1,-1':'northwest', '0,0':'center'}[col + ',' + row];
}

/** The plan's bounding box (rooms and walls), in plan coordinates. */
export function planBox(home) {
  const pts = [...home.rooms.flatMap(room => room.polygon), ...home.walls.flatMap(w => [w.a, w.b])];
  return {x0:Math.min(...pts.map(p => p[0])), x1:Math.max(...pts.map(p => p[0])), z0:Math.min(...pts.map(p => p[1])), z1:Math.max(...pts.map(p => p[1]))};
}

/**
 * Line coverage, independent of how the overlay clips: sample each full north-up line (two vertical and two
 * horizontal thirds, or the four frame edges), keep the samples strictly inside the plan's box, and require each to
 * lie on a drawn segment. Drawn segments must stay in the plan's box and on one of the expected lines.
 */
function coverage(grid, home, drawn, kind) {
  const r = grid.rotation * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  const back = ([x, z]) => [x * c + z * s, -x * s + z * c];   // inverse of grid.toNorthUp
  const pb = planBox(home);
  const {x0, x1, z0, z1} = grid.bounds, t = (lo, hi, k) => lo + (hi - lo) * k / 3;
  const lines = kind === 'line'
    ? [1, 2].flatMap(k => [[[t(x0, x1, k), z0], [t(x0, x1, k), z1]], [[x0, t(z0, z1, k)], [x1, t(z0, z1, k)]]])
    : [[[x0, z0], [x1, z0]], [[x1, z0], [x1, z1]], [[x1, z1], [x0, z1]], [[x0, z1], [x0, z0]]];
  const m = 1e-6, strict = p => p[0] > pb.x0 + m && p[0] < pb.x1 - m && p[1] > pb.z0 + m && p[1] < pb.z1 - m;
  let missing = 0;
  for (const [a, b] of lines) {
    let miss = 0;
    for (let i = 0; i <= 600; i++) {
      const p = back([a[0] + (b[0] - a[0]) * i / 600, a[1] + (b[1] - a[1]) * i / 600]);
      if (strict(p) && !drawn.some(seg => distToSeg(p, seg) <= 1e-6)) miss++;
    }
    if (miss) missing++;
  }
  const onLine = p => lines.some(seg => distToSeg(grid.toNorthUp(p), seg) <= 1e-6);
  const wrong = drawn.filter(([a, b]) => ![a, b].every(p => p[0] >= pb.x0 - m && p[0] <= pb.x1 + m && p[1] >= pb.z0 - m && p[1] <= pb.z1 + m && onLine(p))).length;
  return {missing, wrong, planBox:pb};
}

/** The feng-shui overlay of a home at one facing, drawn into the whole-home plan. Null when the grid is not ok. */
export function draw(home, facing) {
  const r = planGridPrerequisites({homeModel:home, facing, approx:false});
  if (r.status !== 'ok') return null;
  const overlay = planOverlay(r.grid, home);
  return {grid:r.grid, overlay, svg:wholeHomePlan({...home, overlay:overlay ?? undefined}, null, [])};
}

export const viewWidthOf = svg => nums(svg.match(/viewBox="([^"]+)"/)[1])[2];

/**
 * Every layout problem in one drawn overlay, plus the direction-label height in px on the 318 px image and the view
 * width. `clashes` is empty when the labels are all there and nothing collides, clips or is missing.
 */
export function measure(home, facing) {
  const drawn = draw(home, facing);
  if (!drawn) return null;
  const {grid, overlay, svg} = drawn;
  if (!overlay) return {overlay, clashes:['沒有標示'], svg};
  const m = overlay.markup;
  const [vx, vz, vw, vh] = nums(svg.match(/viewBox="([^"]+)"/)[1]);
  const dirs = [...m.matchAll(/<text data-feng-direction="(\w+)"([^>]*)>([^<]*)</g)].map(([, key, rest, name]) => {
    const a = attrs(rest); return {key, name, at:[+a.x, +a.y], f:+a['font-size'], b:box(name, [+a.x, +a.y], +a['font-size'])};
  });
  const labels = [...m.matchAll(/<text data-feng-door-label=""([^>]*)>([^<]*)</g)].map(([, rest, name]) => {
    const a = attrs(rest); return {name, at:[+a.x, +a.y], f:+a['font-size'], b:box(name, [+a.x, +a.y], +a['font-size'])};
  });
  const segsOf = marker => [...m.matchAll(new RegExp(`<line ${marker}=""([^>]*)>`, 'g'))].map(t => { const a = attrs(t[1]); return [[+a.x1, +a.y1], [+a.x2, +a.y2]]; });
  const frame = segsOf('data-feng-frame'), lines = segsOf('data-feng-line');
  const ap = nums(m.match(/data-feng-arrow="" d="([^"]+)"/)[1].replace(/[ML]/g, ' '));
  const arrow = [[[ap[0], ap[1]], [ap[2], ap[3]]], [[ap[4], ap[5]], [ap[6], ap[7]]], [[ap[6], ap[7]], [ap[8], ap[9]]]];
  const c = attrs(m.match(/<circle data-feng-door=""([^>]*)>/)[1]);
  const circle = {x0:+c.cx - +c.r, x1:+c.cx + +c.r, z0:+c.cy - +c.r, z1:+c.cy + +c.r};
  const texts = [...dirs, ...labels], font = dirs[0]?.f ?? NaN;
  const clashes = [];
  const keys = dirs.map(d => d.key).sort().join();
  if (keys !== 'east,north,northeast,northwest,south,southeast,southwest,west') clashes.push(`八方不齊 ${keys}`);
  if (labels.length !== 1 || labels[0].name !== DOOR_LABEL) clashes.push(`大門字樣不對 ${labels.map(l => l.name)}`);
  if (texts.some(t => t.f !== font)) clashes.push('字級不一致');
  texts.forEach((a, i) => texts.slice(i + 1).forEach(b => { if (hit(a.b, b.b)) clashes.push(`字疊字 ${a.name}/${b.name}`); }));
  texts.forEach(t => {
    if ([...frame, ...lines].some(s => segHitsBox(s, t.b))) clashes.push(`字壓線 ${t.name}`);
    if (arrow.some(s => segHitsBox(s, grow(t.b, font / 16)))) clashes.push(`箭頭穿字 ${t.name}`);
    if (hit(circle, t.b)) clashes.push(`大門圈壓字 ${t.name}`);
    if (home.rooms.some(room => polyHitsBox(room.polygon, t.b))) clashes.push(`字壓房間 ${t.name}`);
    if (home.walls.some(w => segHitsBox([w.a, w.b], grow(t.b, w.thickness / 2)))) clashes.push(`字壓牆 ${t.name}`);
  });
  const cov = coverage(grid, home, lines, 'line'), fcov = coverage(grid, home, frame, 'frame');
  dirs.forEach(d => { if (hit(d.b, cov.planBox)) clashes.push(`方位字進平面圖框 ${d.name}`); });
  dirs.forEach(d => { const s = sector(grid.toNorthUp(d.at), grid.bounds); if (s !== d.key) clashes.push(`方位字不在該宮 ${d.name}→${s}`); });
  const inView = b => b.x0 >= vx - EXACT && b.x1 <= vx + vw + EXACT && b.z0 >= vz - EXACT && b.z1 <= vz + vh + EXACT;
  texts.forEach(t => { if (!inView(t.b)) clashes.push(`被裁切 ${t.name}`); });
  if (cov.missing) clashes.push(`分界漏畫 ${cov.missing}`);
  if (cov.wrong) clashes.push(`分界畫錯 ${cov.wrong}`);
  if (fcov.missing) clashes.push(`外框漏畫 ${fcov.missing}`);
  if (fcov.wrong) clashes.push(`外框畫錯 ${fcov.wrong}`);
  const dirPx = font * IMAGE_PX / vw;
  if (!(dirPx >= 11 - EXACT)) clashes.push(`字小於 11px ${dirPx}`);
  return {overlay, clashes, dirPx, viewWidth:vw, svg};
}

/** The preset layouts at every ping, then the irregular test homes and a few long narrow ones. */
export function presetCases() {
  return LAYOUTS.flatMap(layout => layout.pings.map(ping => ({key:`${layout.id}|${ping}`, home:presetHome(layout.id, ping)})));
}
export const irregularCases = () => Object.entries(IRREGULAR_HOMES).map(([id, make]) => ({key:id, home:make()}));
export const longCase = (length, depth) => ({key:`long-${length}x${depth}`, home:longHome(length, depth)});
export const FACINGS = Array.from({length:24}, (_, i) => i * 15);

/** Long homes [length, depth, facing] whose labels fit at the 5bb7783 scale only after the fine search. */
export const LONG_FITTED = [[48, 4, 0], [48, 4, 15], [48, 4, 90], [56, 3, 180], [64, 2.5, 270], [128, 4, 45]];
/** Long homes [length, depth, facing] that cannot keep the 5bb7783 scale: the plan shrinks a little (the exception).
 *  76 m: the labels clear the drawn walls (half a wall's thickness beyond the wall's line), so they no longer fit.
 *  72 m: since the labels went from 10 to 11 px (PR #205 review), these two shrink by under 1%. */
export const LONG_SHRUNK = [[72, 4, 0], [72, 2.5, 90], [76, 4, 0], [76, 2.5, 90], ...[80, 96, 128].flatMap(length => [0, 90, 180, 270].map(facing => [length, 4, facing]))];

/** A preset home redrawn as an uploaded plan whose outer walls are `thickness` m thick (rooms, doors and facing unchanged). */
export function thickWallCase(presetKey, thickness) {
  const home = structuredClone(presetCases().find(c => c.key === presetKey).home);
  home.source.kind = 'plan';
  for (const wall of home.walls) if (Boolean(wall.left) !== Boolean(wall.right)) wall.thickness = thickness;
  return {key:`${presetKey}|walls-${thickness}`, home};
}
/** Every [length, depth, facing] the layout test draws, beyond the presets and the irregular homes. */
export const LONG_SAMPLES = [...[4, 3, 2.5].flatMap(depth => FACINGS.map(facing => [40, depth, facing])), ...LONG_FITTED, ...LONG_SHRUNK];
