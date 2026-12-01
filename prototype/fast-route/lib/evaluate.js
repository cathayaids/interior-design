// Evaluation modules behind the editor's 「檢查」 tab and the 3D pins. Each module turns the current room into findings
// of one shape, so budget, regulations and feng shui read the same way and a full feng-shui module can later replace
// the example one without touching the page.
//
// finding: { id, module:'budget'|'compliance'|'fengshui', severity:'要處理'|'提醒'|'待補資料'|'待覆核'|'沒問題',
//            target:<piece key | surface | 'room'>, pin:{x, z}|null (metres, room centre), message, detail, source,
//            suggestions: EditCommand[] (previewed and validated like any edit) }

import { quarter, roomEntry, toFrame } from './layout.js';
import { layoutFindings } from './rules.js';

export const MODULES = { budget: '預算', compliance: '法規', fengshui: '風水' };
export const SEVERITIES = ['要處理', '提醒', '待補資料', '待覆核', '沒問題'];

const piece = (layout, key) => layout[key] ?? [...(layout.fixtures ?? []), ...(layout.added ?? []), ...(layout.own ?? [])].find((p) => p.key === key) ?? null;
const at = (p) => (p ? { x: p.x, z: p.z } : null);
/** A point on a piece in its own frame (lx along its base length), placed in the room. */
const local = (p, lx, lz = 0) => {
  const t = p.turn ?? 0, c = Math.cos(t), s = Math.sin(t);
  return { x: p.x + lx * c + lz * s, z: p.z - lx * s + lz * c };
};
const baseLength = (p) => (quarter(p.turn ?? 0) % 2 ? p.sz : p.sx);

/** 預算：the design against the system layout. */
export function budgetFindings({ costs, baseline, expensive = [] }) {
  if (!costs || !baseline) return [];
  const [lo, hi] = costs, [blo, bhi] = baseline;
  const over = Math.round(((lo + hi) / 2 - (blo + bhi) / 2) * 10) / 10;
  const out = [];
  if (over > Math.max(1, ((blo + bhi) / 2) * 0.1)) {
    out.push({ id: 'budget-over', module: 'budget', severity: '提醒', target: 'room', pin: null,
      message: `比系統配置約多 ${over} 萬（示意）`, detail: `目前 ${lo}–${hi} 萬，系統配置 ${blo}–${bhi} 萬。下面是換成同風格、低一級的建議。`,
      source: '示意估價', suggestions: expensive.slice(0, 2).map((e) => e.command) });
  } else {
    out.push({ id: 'budget-ok', module: 'budget', severity: '沒問題', target: 'room', pin: null,
      message: over < -1 ? `比系統配置約省 ${-over} 萬（示意）` : '和系統配置的花費差不多（示意）', detail: `目前 ${lo}–${hi} 萬。`, source: '示意估價', suggestions: [] });
  }
  return out;
}

/** 法規：the layout-aware items (walkway, flame-retardant rug, sprinkler clearance), with pins. */
export function complianceFindings(geometry, { space, aisle, unitFloor } = {}) {
  const sev = { conflict: '要處理', action: '要處理', review: '待覆核', missing: '待補資料', ok: '沒問題', na: '沒問題' };
  const { layout } = geometry;
  return layoutFindings(geometry, { space, aisle, unitFloor }).map((f) => {
    const tall = f.id === 'sprinkler-tall' ? [...(layout.own ?? []), ...(layout.added ?? [])].find((p) => p.h >= geometry.room.h - 0.45) : null;
    const target = f.id === 'flame-rug' ? 'rug' : tall ? tall.key : 'room';
    return { id: f.id, module: 'compliance', severity: sev[f.state], target, pin: f.id === 'flame-rug' ? at(layout.rug) : tall ? at(tall) : null,
      message: f.title, detail: f.detail, source: '依目前家具配置檢查（示意）',
      suggestions: f.id === 'flame-rug' && f.state !== 'ok' ? [] : tall ? [{ op: 'remove', target: tall.key }] : [] };
  });
}

function templateFengshuiFindings(geometry, openKitchen, src) {
  const { layout, room, window } = geometry;
  const out = [];
  const B = -room.d / 2, L = -room.w / 2;
  const bed = layout.bed;
  if (bed) {
    // The headboard is at the bed's base -x end (see drawings bedShape); feet at +x.
    const half = baseLength(bed) / 2, head = local(bed, -half), feet = local(bed, half);
    const byWindow = !window.none && !window.passage && head.z - B < 0.35 && head.x > window.x0 - 0.3 && head.x < window.x1 + 0.3;
    out.push(byWindow
      ? { id: 'bed-window', module: 'fengshui', severity: '提醒', target: 'bed', pin: head, message: '床頭靠窗', detail: '床頭貼著窗，習俗上認為睡不安穩；可以讓床頭靠實牆。', source: src,
        suggestions: [{ op: 'rotate', target: 'bed', ry: 0 }] }
      : { id: 'bed-window', module: 'fengshui', severity: '沒問題', target: 'bed', pin: null, message: '床頭沒有靠窗', detail: '床頭靠實牆。', source: src, suggestions: [] });
    const { start, end } = roomEntry(room.d, openKitchen);
    const dir = { x: feet.x - head.x, z: feet.z - head.z };
    const toDoor = dir.x > 0.5 * Math.hypot(dir.x, dir.z) && feet.z > start - 0.2 && feet.z < end + 0.2;
    out.push(toDoor
      ? { id: 'bed-door', module: 'fengshui', severity: '提醒', target: 'bed', pin: feet, message: '床尾正對房門', detail: '習俗上不建議床尾直對門；轉個方向或用床尾櫃擋一下。', source: src,
        suggestions: [{ op: 'rotate', target: 'bed', ry: (bed.turn ?? 0) + Math.PI / 2 }] }
      : { id: 'bed-door', module: 'fengshui', severity: '沒問題', target: 'bed', pin: null, message: '床尾沒有正對房門', detail: '', source: src, suggestions: [] });
  }
  const sofa = layout.sofa;
  if (sofa) {
    // The sofa's back is its base -x side (against the left wall when untouched).
    const depth = quarter(sofa.turn ?? 0) % 2 ? sofa.sz : sofa.sx, back = local(sofa, -depth / 2);
    const gap = Math.min(back.x - L, room.w / 2 - back.x, back.z - B, room.d / 2 - back.z);
    out.push(gap > 0.3
      ? { id: 'sofa-back', module: 'fengshui', severity: '提醒', target: 'sofa', pin: back, message: '沙發背後沒有靠', detail: '習俗上沙發背後靠實牆比較安穩；可以把沙發推回牆邊。', source: src,
        suggestions: sofa.turn ? [{ op: 'rotate', target: 'sofa', ry: 0 }] : [{ op: 'move', target: 'sofa', x: L + sofa.sx / 2, z: sofa.z }] }
      : { id: 'sofa-back', module: 'fengshui', severity: '沒問題', target: 'sofa', pin: null, message: '沙發背後有靠牆', detail: '', source: src, suggestions: [] });
  }
  // The entrance is on the right wall and the window on the back wall: they never face each other straight here.
  out.push({ id: 'door-window', module: 'fengshui', severity: window.passage ? '待覆核' : '沒問題', target: 'room', pin: null,
    message: window.passage ? '開放通道與門的相對位置待現場確認' : '門沒有直對窗（不穿堂）', detail: '', source: src, suggestions: [] });
  return out;
}

const dot = ([x, z], [u, v]) => x * u + z * v;
const cross = ([x, z], [u, v]) => x * v - z * u;
const difference = ([x, z], [u, v]) => [x - u, z - v];
const along = ([x, z], [u, v], length) => [x + u * length, z + v * length];

function planOpening(opening, wall, roomId) {
  if (!wall || (wall.left === roomId) === (wall.right === roomId)) return null;
  const [dx, dz] = difference(wall.b, wall.a);
  const length = Math.hypot(dx, dz);
  if (!(length > 0) || !Number.isFinite(opening.offset) || !(opening.width > 0)) return null;
  const axis = [dx / length, dz / length];
  const [x, z] = axis;
  const halfWidth = opening.width / 2;
  if (opening.offset - halfWidth < -1e-6 || opening.offset + halfWidth > length + 1e-6) return null;
  return {axis, inward:wall.left === roomId ? [z, -x] : [-z, x],
    centre:along(wall.a, axis, opening.offset), halfWidth};
}

// Intersect the source's inward centre ray with the target's opening segment.
function centreRayHit(source, target) {
  const between = difference(target.centre, source.centre);
  const denominator = cross(source.inward, target.axis);
  const distance = cross(between, target.axis) / denominator;
  const offset = cross(between, source.inward) / denominator;
  return distance > 0 && Math.abs(offset) < target.halfWidth ? along(target.centre, target.axis, offset) : null;
}

function planDoorWindow(shape) {
  const walls = new Map(shape.walls.map(wall => [wall.id, wall]));
  const positions = kind => shape.openings.filter(opening => opening.kind === kind)
    .map(opening => planOpening(opening, walls.get(opening.wall), shape.roomId));
  const doors = positions('door');
  const windows = positions('window');
  const review = detail => ({severity:'待覆核', message:'門窗的相對位置待確認', detail});
  if (!doors.length || !windows.length || [...doors, ...windows].includes(null)) {
    return review('圖面未完整標出此空間的門窗位置，請對照原圖或現場確認。');
  }
  // The shared HomeModel stores clockwise polygons. In a concave room a partition may block an apparently
  // aligned pair, so this centreline check stays pending there.
  const polygon = shape.polygon;
  if (polygon.some((a, index) => {
    const b = polygon[(index + 1) % polygon.length], c = polygon[(index + 2) % polygon.length];
    return cross(difference(b, a), difference(c, b)) < -1e-6;
  })) return review('這間空間有轉折，請對照圖面確認門窗間是否有牆面遮擋。');

  let oblique = false;
  for (const door of doors) for (const window of windows) {
    // Each ray must approach the other wall from inside. Perpendicular walls have no such centre ray.
    const opposition = -dot(door.inward, window.inward);
    if (opposition <= 1e-9) continue;
    const windowHit = centreRayHit(door, window);
    const doorHit = windowHit ? null : centreRayHit(window, door);
    if (!windowHit && !doorHit) continue;
    // An oblique hit more nearly along the other wall than across it needs on-site review.
    if (opposition < Math.SQRT1_2) {
      oblique = true;
      continue;
    }
    const [x, z] = toFrame(windowHit ?? window.centre, shape.frame);
    const [fromX, fromZ] = toFrame(doorHit ?? door.centre, shape.frame);
    return {severity:'提醒', message:'門窗正對（穿堂）',
      detail:'依圖面，從其中一側開口中央往內可直通另一側開口。可在現場確認視線與氣流，再決定是否用窗簾或屏風緩衝。',
      pin:{x, z, from:{x:fromX, z:fromZ}}};
  }
  if (oblique) return review('圖面上的牆面斜交，請在現場確認門窗間的視線與氣流。');
  return {severity:'沒問題', message:'圖面未見門窗正對', detail:'以目前圖面標示的門窗位置判讀，實際情況請在現場覆核。'};
}

function planFengshuiFindings(layout, shape, source) {
  const finding = (id, target, fields) => ({id, module:'fengshui', target, source, pin:null, suggestions:[], ...fields});
  const review = (id, target, message) => finding(id, target, {severity:'待覆核', message,
    detail:'請對照此空間的實際牆和開口，以及家具擺放位置。'});
  return [
    ...(layout.bed ? [
      review('bed-window', 'bed', '床頭是否靠窗待確認'),
      review('bed-door', 'bed', '床尾是否正對房門待確認'),
    ] : []),
    ...(layout.sofa ? [review('sofa-back', 'sofa', '沙發背後是否靠實牆待確認')] : []),
    finding('door-window', 'room', planDoorWindow(shape)),
  ];
}

/**
 * 風水（規則示例）：use traced openings when the shared HomeModel supplies them. Other rooms keep their layout rules.
 */
export function fengshuiFindings(geometry, { openKitchen = false, facing = null, shape } = {}) {
  const src = '風水規則示例';
  const out = shape && !shape.legacy ? planFengshuiFindings(geometry.layout, shape, src)
    : templateFengshuiFindings(geometry, openKitchen, src);
  out.push(facing
    ? { id: 'facing', module: 'fengshui', severity: '待覆核', target: 'room', pin: null, message: `大門朝${facing}`, detail: '方位吉凶依流派不同，需專業判讀。', source: src, suggestions: [] }
    : { id: 'facing', module: 'fengshui', severity: '待補資料', target: 'room', pin: null, message: '大門方位', detail: '需要大門朝向才能判斷。', source: src, suggestions: [] });
  return out;
}

/**
 * Run the enabled modules. `on` switches modules off (e.g. {fengshui:false} when 風水 is not included).
 * @returns {object[]} findings, most urgent first
 */
export function evaluate(geometry, { costs, baseline, expensive, space, aisle, unitFloor, openKitchen, facing, shape, on = {} } = {}) {
  const enabled = (m) => on[m] !== false;
  const all = [
    ...(enabled('budget') ? budgetFindings({ costs, baseline, expensive }) : []),
    ...(enabled('compliance') ? complianceFindings(geometry, { space, aisle, unitFloor }) : []),
    ...(enabled('fengshui') ? fengshuiFindings(geometry, { openKitchen, facing, shape }) : []),
  ];
  return all.sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity));
}
/** Findings that deserve a 3D pin (open issues with a position). */
export const pinsOf = (findings) => findings.filter((f) => f.pin && f.severity !== '沒問題')
  .map((f) => ({ id: f.id, module: f.module, severity: f.severity, target: f.target, pin: f.pin, message: f.message }));
