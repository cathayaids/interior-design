// Edit commands: the one way to change a room's furniture and finishes.
// The 3D view, the side panel, the keyboard and the AI all produce the same EditCommand objects; every command goes
// through validate() before apply() writes it. Both are pure functions over plain JSON data, so drafts can be saved.
//
// EditCommand (metres, origin at the floor centre, x = left→right, z = back→front):
//   { op:'move',     target:'sofa', x:1.2, z:-0.4 }
//   { op:'rotate',   target:'chair', ry:Math.PI / 2 }      absolute angle, snapped to 90° steps (three.js rotation.y)
//   { op:'remove',   target:'rug' }
//   { op:'restore',  target:'rug' }
//   { op:'add',      item:'lamp', x?:0, z?:0 }             without x/z a free spot is found
//   { op:'own',      w:68, d:72, h:76, label?, sketch? }    the homeowner's own piece, centimetres
//   { op:'swap',     target:'sofa', variant:1 }             style or size
//   { op:'material', target:'sofa' | 'wall' | 'floor' | 'cabinet', material:'linen' }
//   { op:'reset',    scope:'room' | 'positions' }
//
// Room state (one per space, JSON):
//   { v, positions:{key:{x,z}}, rotations:{key:ry}, removed:[key], variants:{key:index}, materials:{key:id},
//     added:[{id,item,x,z,sx,sz,h,label}], own:[{id,w,d,h,x,z,label,sketch}], nextId }
//
// A "room" below is the roomLayout() argument: { w, d, h, space, windowType?, openKitchen?, deskByWindow?, edits }.

import { roomEntry, roomLayout, quarter } from './layout.js';
import { ADDABLE, FINISHES, pieceInfo, piecesFor } from './furniture-catalog.js';

export const STATE_VERSION = 1;
export const OPS = ['move', 'rotate', 'remove', 'restore', 'add', 'own', 'swap', 'material', 'reset'];
/** Main walkway rule shared with 「放你自己的家具」: below 60 cm is blocked, 60–75 cm is allowed with a warning. */
export const AISLE = { min: 0.6, comfy: 0.75 };

export function emptyRoomState() {
  return { v: STATE_VERSION, positions: {}, rotations: {}, removed: [], variants: {}, materials: {}, added: [], own: [], nextId: 1 };
}

/**
 * Read any saved or legacy state. Older drafts kept `positions` on the space and a `removed` Set on the draft;
 * pass them as `legacy` and they are folded in. Unknown fields are dropped; bad values are ignored.
 */
export function normalizeRoomState(raw, legacy = {}) {
  const st = emptyRoomState();
  const src = raw && typeof raw === 'object' ? raw : {};
  const num = (v) => Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null;
  const point = (p) => (p && num(p.x) !== null && num(p.z) !== null ? { x: num(p.x), z: num(p.z) } : null);
  for (const [k, p] of Object.entries({ ...(legacy.positions ?? {}), ...(src.positions ?? {}) })) { const v = point(p); if (v) st.positions[k] = v; }
  for (const [k, r] of Object.entries(src.rotations ?? {})) if (num(r) !== null && quarter(r)) st.rotations[k] = quarter(r) * Math.PI / 2;
  st.removed = [...new Set([...(legacy.removed ?? []), ...(Array.isArray(src.removed) ? src.removed : [])].map(String))];
  for (const [k, i] of Object.entries(src.variants ?? {})) if (Number.isInteger(i) && i >= 0) st.variants[k] = i;
  for (const [k, m] of Object.entries(src.materials ?? {})) if (typeof m === 'string') st.materials[k] = m;
  st.added = (Array.isArray(src.added) ? src.added : []).filter((a) => a && ADDABLE[a.item] && a.id != null)
    .map((a) => ({ ...addedPiece(a.item, a.id), ...(point(a) ?? {}) }));
  st.own = (Array.isArray(legacy.own) ? legacy.own : []).concat(Array.isArray(src.own) ? src.own : [])
    .filter((o) => o && num(o.w) > 0 && num(o.d) > 0 && num(o.h) > 0)
    .map((o, i) => ({ id: String(o.id ?? `legacy${i + 1}`), w: num(o.w), d: num(o.d), h: num(o.h), ...(point(o) ?? {}),
      ...(o.label ? { label: String(o.label) } : {}), ...(o.sketch ? { sketch: String(o.sketch) } : {}) }));
  const ids = [...st.added, ...st.own].map((p) => Number.parseInt(p.id, 10)).filter(Number.isFinite);
  st.nextId = Math.max(num(src.nextId) ?? 1, ids.length ? Math.max(...ids) + 1 : 1);
  return st;
}

const addedPiece = (item, id) => {
  const a = ADDABLE[item];
  return { id: String(id), item, sx: a.size[0], sz: a.size[1], h: a.h, label: a.label };
};
const clone = (st) => ({ ...st, positions: { ...st.positions }, rotations: { ...st.rotations }, removed: [...st.removed],
  variants: { ...st.variants }, materials: { ...st.materials }, added: st.added.map((a) => ({ ...a })), own: st.own.map((o) => ({ ...o })) });

/* ---------- what is in the room and what can be done with it ---------- */

const COMPANION_OF = { nightA: 'bed', nightB: 'bed' };
const POINT_SIZE = { lamp: 0.4, sidetable: 0.44, plant: 0.5 };

/** Every piece that stands on the floor, with its edit key and the group it moves with. */
export function solidPieces(geometry) {
  const { layout, cabinet, room } = geometry;
  const out = [];
  const push = (key, p, group = key) => p && out.push({ key, group, x: p.x, z: p.z, sx: p.sx, sz: p.sz, h: p.h });
  for (const key of ['sofa', 'table', 'chair', 'sideboard', 'bed', 'nightA', 'nightB']) push(key, layout[key], COMPANION_OF[key] ?? key);
  for (const key of ['lamp', 'sidetable', 'plant']) {
    if (layout[key]) push(key, { ...layout[key], sx: POINT_SIZE[key], sz: POINT_SIZE[key] }, key !== 'plant' && layout.sofa ? 'sofa' : key);
  }
  const anchor = layout.anchor?.key;
  for (const f of layout.fixtures ?? []) if (f.t !== 'upper') push(f.key, f, f.t === 'dchair' && anchor ? anchor : f.key);
  for (const p of [...(layout.own ?? []), ...(layout.added ?? [])]) push(p.key, p);
  if (!layout.noCabinet) push('cabinet', { x: (cabinet.x0 + cabinet.x1) / 2, z: -room.d / 2 + cabinet.depth / 2, sx: cabinet.x1 - cabinet.x0, sz: cabinet.depth, h: room.h });
  return out;
}

/** Find a piece in a layout by key, including own and added pieces. */
export function findPiece(layout, key) {
  if (!key) return null;
  if (layout[key] && typeof layout[key] === 'object' && !Array.isArray(layout[key])) return layout[key];
  return [...(layout.fixtures ?? []), ...(layout.own ?? []), ...(layout.added ?? [])].find((p) => p.key === key) ?? null;
}

/**
 * What the homeowner can pick in this room, in display order: furniture first, then finishes.
 * @returns {{key:string, label:string, piece:object|null, movable:boolean, rotatable:boolean, removable:boolean,
 *   removed:boolean, fixed:boolean, variants:{name:string, delta?:number[]}[], materials:{id:string,name:string,color?:string}[], finish?:boolean}[]}
 */
export function editableItems(room) {
  const geometry = roomLayout(room);
  const { layout } = geometry;
  const st = normalizeRoomState(room.edits);
  const catalogue = piecesFor(room.space ?? '客廳');
  const out = [];
  const entry = (key, piece, info) => ({
    key, label: info.label, piece, fixed: Boolean(info.fixed), removed: st.removed.includes(key),
    movable: Boolean(info.movable && !info.fixed), rotatable: Boolean(info.movable && !info.fixed),
    removable: Boolean(info.removable && !info.fixed), variants: info.variants ?? [], materials: info.materials ?? [],
  });
  const keys = ['sofa', 'bed', 'dtable', 'desk', 'counter', 'vanity', 'toilet', 'shower', 'fridge', 'island', 'chair', 'table', 'sideboard', 'rug', 'lamp', 'sidetable', 'plant'];
  // Pieces that are gone still appear (so they can be put back) when the unedited room would have them.
  const base = roomLayout({ ...room, edits: { ...st, removed: [], positions: {}, rotations: {} } }).layout;
  for (const key of keys) {
    const info = catalogue[key];
    const piece = findPiece(layout, key) ?? null;
    if (!info || (!piece && !findPiece(base, key))) continue;
    out.push(entry(key, piece, info));
  }
  for (const p of layout.own ?? []) out.push({ ...entry(p.key, p, pieceInfo(p.key)), label: p.label ?? '你自己的家具', own: true });
  for (const p of layout.added ?? []) out.push({ ...entry(p.key, p, pieceInfo(p.key)), label: `${p.label}（加的）` });
  for (const [key, f] of Object.entries(FINISHES)) {
    if (key === 'cabinet' && layout.noCabinet && !['廚房', '衛浴'].includes(room.space)) continue;
    out.push({ key, label: f.label, piece: null, finish: true, fixed: false, removed: false, movable: false, rotatable: false, removable: false, variants: [], materials: f.options });
  }
  return out;
}

/* ---------- apply ---------- */

/**
 * Write one command into a room state. Pure: returns a new state. Does not validate; call validate() first.
 * `room` is only needed for `add` / `own` without coordinates (to find a free spot).
 */
export function apply(state, cmd, room = null) {
  const st = clone(normalizeRoomState(state));
  const t = cmd.target;
  switch (cmd.op) {
    case 'move': st.positions[t] = { x: round(cmd.x), z: round(cmd.z) }; break;
    case 'rotate': { const q = quarter(cmd.ry); if (q) st.rotations[t] = q * Math.PI / 2; else delete st.rotations[t]; break; }
    case 'remove':
      if (t.startsWith('own:')) st.own = st.own.filter((o) => `own:${o.id}` !== t);
      else if (t.startsWith('added:')) st.added = st.added.filter((a) => `added:${a.id}` !== t);
      else if (!st.removed.includes(t)) st.removed.push(t);
      break;
    case 'restore': st.removed = st.removed.filter((k) => k !== t); break;
    case 'add': {
      const piece = addedPiece(cmd.item, st.nextId++);
      const spot = cmd.x != null && cmd.z != null ? { x: cmd.x, z: cmd.z } : room ? findFreeSpot({ ...room, edits: st }, piece.sx, piece.sz) : null;
      st.added.push({ ...piece, ...(spot ? { x: round(spot.x), z: round(spot.z) } : { x: 0, z: 0 }) });
      break;
    }
    case 'own': {
      const piece = { id: String(st.nextId++), w: Number(cmd.w), d: Number(cmd.d), h: Number(cmd.h), ...(cmd.label ? { label: cmd.label } : {}), ...(cmd.sketch ? { sketch: cmd.sketch } : {}) };
      const spot = cmd.x != null && cmd.z != null ? { x: cmd.x, z: cmd.z } : room ? findFreeSpot({ ...room, edits: st }, piece.w / 100, piece.d / 100) : null;
      st.own.push({ ...piece, ...(spot ? { x: round(spot.x), z: round(spot.z) } : { x: 0, z: 0 }) });
      break;
    }
    case 'swap': if (cmd.variant) st.variants[t] = cmd.variant; else delete st.variants[t]; break;
    case 'material': if (cmd.material && cmd.material !== 'style') st.materials[t] = cmd.material; else delete st.materials[t]; break;
    case 'reset':
      if (cmd.scope === 'positions') { st.positions = {}; st.rotations = {}; }
      else return emptyRoomState();
      break;
    default: throw new Error(`unknown edit op ${cmd.op}`);
  }
  return st;
}
const round = (v) => Math.round(Number(v) * 1000) / 1000;

/* ---------- validate ---------- */

const overlap = (a, b) => Math.max(0, Math.min(a.x + a.sx / 2, b.x + b.sx / 2) - Math.max(a.x - a.sx / 2, b.x - b.sx / 2))
  * Math.max(0, Math.min(a.z + a.sz / 2, b.z + b.sz / 2) - Math.max(a.z - a.sz / 2, b.z - b.sz / 2));
const cm = (m) => Math.round(m * 100);

/** The strip just inside the door that has to stay clear for the door to open. */
export function doorZone(geometry, openKitchen = false) {
  const { room } = geometry;
  if (openKitchen) return null;
  const { start, end } = roomEntry(room.d, openKitchen);
  return { x: room.w / 2 - 0.45, z: (start + end) / 2, sx: 0.9, sz: end - start };
}

/**
 * Narrowest walkway (metres, 5 cm steps) that still reaches every piece from the door. Returns Infinity when
 * nothing stands in the room. Pieces only need to be reachable from one side.
 */
export function aisleWidth(geometry, openKitchen = false) {
  const { room } = geometry;
  const solids = solidPieces(geometry);
  if (!solids.length) return Infinity;
  const L = -room.w / 2, B = -room.d / 2;
  const res = Math.min(0.25, Math.max(0.05, Math.max(room.w, room.d) / 160));
  const nx = Math.max(1, Math.round(room.w / res)), nz = Math.max(1, Math.round(room.d / res));
  const gx = room.w / nx, gz = room.d / nz;
  const rectDist = (px, pz, r) => Math.hypot(Math.max(0, Math.abs(px - r.x) - r.sx / 2), Math.max(0, Math.abs(pz - r.z) - r.sz / 2));
  const clearance = new Float32Array(nx * nz);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const px = L + (i + 0.5) * gx, pz = B + (j + 0.5) * gz;
    let c = Math.min(px - L, room.w / 2 - px, pz - B, room.d / 2 - pz);
    for (const s of solids) c = Math.min(c, rectDist(px, pz, s));
    clearance[i * nz + j] = c;
  }
  const { start, end } = roomEntry(room.d, openKitchen);
  const targets = [...new Map(solids.map((s) => [s.group, solids.filter((o) => o.group === s.group)])).values()];
  const passes = (width) => {
    const half = width / 2, seen = new Uint8Array(nx * nz), queue = [];
    for (let j = 0; j < nz; j++) {
      const pz = B + (j + 0.5) * gz;
      if (pz < start || pz > end) continue;
      for (let i = nx - 1; i >= 0 && room.w / 2 - (L + (i + 0.5) * gx) <= half + 2 * Math.max(gx, gz); i--) {
        const k = i * nz + j;
        if (clearance[k] >= half - 1e-6 && !seen[k]) { seen[k] = 1; queue.push(k); }
      }
    }
    for (let q = 0; q < queue.length; q++) {
      const k = queue[q], i = Math.floor(k / nz), j = k % nz;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
        const n = a * nz + b;
        if (!seen[n] && clearance[n] >= half - 1e-6) { seen[n] = 1; queue.push(n); }
      }
    }
    const reach = half + 1.5 * Math.max(gx, gz) + 0.1;
    return targets.every((group) => {
      for (const k of queue) {
        const px = L + (Math.floor(k / nz) + 0.5) * gx, pz = B + ((k % nz) + 0.5) * gz;
        if (group.some((s) => rectDist(px, pz, s) <= reach)) return true;
      }
      return false;
    });
  };
  let best = 0;
  for (let width = 0.3; width <= 1.5 + 1e-9; width += 0.05) { if (passes(width)) best = width; else break; }
  return Math.round(best * 100) / 100;
}

/** Find a spot for a new piece: against a wall first, clear of everything, keeping the walkway. */
export function findFreeSpot(room, sx, sz) {
  const geometry = roomLayout(room);
  const { w, d } = geometry.room;
  const solids = solidPieces(geometry), door = doorZone(geometry, room.openKitchen);
  const aisleBefore = aisleWidth(geometry, room.openKitchen);
  const fits = (p) => !solids.some((s) => overlap(p, s) > 1e-4) && !(door && overlap(p, door) > 1e-4);
  const candidates = [];
  for (let x = -w / 2 + sx / 2; x <= w / 2 - sx / 2 + 1e-9; x += 0.1) for (let z = -d / 2 + sz / 2; z <= d / 2 - sz / 2 + 1e-9; z += 0.1) {
    const wall = Math.min(x - sx / 2 + w / 2, w / 2 - x - sx / 2, z - sz / 2 + d / 2, d / 2 - z - sz / 2);
    candidates.push({ x, z, sx, sz, wall });
  }
  candidates.sort((a, b) => a.wall - b.wall || Math.abs(a.z) - Math.abs(b.z));
  let tried = 0;
  for (const c of candidates) {
    if (!fits(c)) continue;
    if (++tried > 40) break;
    const probe = { ...geometry, layout: { ...geometry.layout, added: [...(geometry.layout.added ?? []), { key: 'probe', ...c }] } };
    const after = aisleWidth(probe, room.openKitchen);
    if (after >= AISLE.min || after >= aisleBefore) return { x: c.x, z: c.z };
  }
  return null;
}

/**
 * Check one command against the room. Never throws for bad input; explains instead.
 * @returns {{ok:boolean, reason:string, warnings:string[], aisle?:number, clamped?:{x:number,z:number}}}
 */
export function validate(room, cmd) {
  const no = (reason) => ({ ok: false, reason, warnings: [] });
  if (!cmd || !OPS.includes(cmd.op)) return no('看不懂這個修改。');
  const space = room.space ?? '客廳';
  const st = normalizeRoomState(room.edits);
  const before = roomLayout({ ...room, edits: st });
  const info = cmd.target ? (piecesFor(space)[cmd.target.split(':')[0]] ?? pieceInfo(cmd.target)) : null;
  const label = info?.label ?? cmd.target;
  const piece = cmd.target ? findPiece(before.layout, cmd.target) : null;

  if (cmd.op === 'reset') return { ok: true, reason: '', warnings: [] };
  if (cmd.op === 'material') {
    const options = FINISHES[cmd.target]?.options ?? info?.materials;
    if (!options?.length) return no(`${label ?? '這一項'}目前沒有可換的材質。`);
    if (!options.some((m) => m.id === cmd.material)) return no(`${label}沒有「${cmd.material}」這個材質。`);
    if (!FINISHES[cmd.target] && !piece) return no(`目前配置沒有${label}。`);
    return { ok: true, reason: '', warnings: [] };
  }
  if (cmd.op === 'restore') {
    if (!st.removed.includes(cmd.target)) return no(`${label}沒有被拿掉。`);
  } else if (cmd.op === 'add') {
    if (!ADDABLE[cmd.item]) return no(`示意版還不能加「${cmd.item}」。`);
  } else if (cmd.op === 'own') {
    if (!(cmd.w > 0 && cmd.d > 0 && cmd.h > 0)) return no('請填寬、深、高。');
    if (cmd.h / 100 > before.room.h) return no(`放不下：高度超過天花板高度（${cm(before.room.h)} 公分）。`);
  } else {
    if (!info || !piece) return no(`目前配置沒有${label ?? '這件家具'}。`);
    if (info.fixed && cmd.op !== 'swap') return no(`${label}是固定設備：${cmd.op === 'remove' ? '拆掉' : '移動'}涉及給排水，需專業評估。`);
    if ((cmd.op === 'move' || cmd.op === 'rotate') && !info.movable) return no(`${label}目前只能拿掉或換款，不能${cmd.op === 'move' ? '移動' : '旋轉'}。`);
    if (cmd.op === 'remove' && !info.removable) return no(`${label}是這個空間的主要家具，不能拿掉；可以換款或移動。`);
    if (cmd.op === 'swap' && !(info.variants?.[cmd.variant])) return no(`${label}沒有第 ${cmd.variant + 1} 款。`);
    if (cmd.op === 'move' && !(Number.isFinite(cmd.x) && Number.isFinite(cmd.z))) return no('移動需要位置。');
  }
  if (cmd.op === 'remove') return { ok: true, reason: '', warnings: [] };   // taking something out never blocks anything

  const next = apply(st, cmd, room);
  if ((cmd.op === 'add' || cmd.op === 'own') && cmd.x == null) {
    const placed = (cmd.op === 'add' ? next.added : next.own).at(-1);
    if (placed.x === 0 && placed.z === 0 && !findFreeSpot({ ...room, edits: st }, cmd.op === 'add' ? placed.sx : placed.w / 100, cmd.op === 'add' ? placed.sz : placed.d / 100)) {
      return no(`房間裡找不到放得下${cmd.op === 'add' ? ADDABLE[cmd.item].label : '這件家具'}的位置（要留 60 公分走道）。`);
    }
  }
  const after = roomLayout({ ...room, edits: next });
  const movedKey = cmd.op === 'add' ? `added:${next.added.at(-1).id}` : cmd.op === 'own' ? `own:${next.own.at(-1).id}` : cmd.target;
  const group = (g) => solidPieces(g).filter((s) => s.group === movedKey || s.key === movedKey);
  const others = (g) => solidPieces(g).filter((s) => s.group !== movedKey && s.key !== movedKey);
  const warnings = [];
  let clamped;

  if (cmd.op === 'move') {
    const moved = findPiece(after.layout, movedKey);
    if (Math.abs(moved.x - cmd.x) > 0.01 || Math.abs(moved.z - cmd.z) > 0.01) {
      clamped = { x: moved.x, z: moved.z };
      if (Math.hypot(moved.x - piece.x, moved.z - piece.z) < 0.005) return no('已到這一側的房間邊界。');
      warnings.push('已到房間邊界，停在牆邊。');
    }
  }
  // Overlap: only new or bigger overlaps count, so a tight room that started cramped can still be edited.
  const beforeOthers = others(before), beforeGroup = group(before);
  for (const m of group(after)) for (const o of others(after)) {
    const now = overlap(m, o);
    if (now <= 1e-4) continue;
    const was = beforeGroup.reduce((sum, b) => sum + overlap(b, beforeOthers.find((x) => x.key === o.key) ?? o), 0);
    if (now > was + 1e-4) return no(`這個位置會和${nameOf(o.key, space)}重疊。`);
  }
  const door = doorZone(after, room.openKitchen);
  if (door) {
    const blocking = (g) => group(g).reduce((sum, m) => sum + overlap(m, door), 0);
    if (blocking(after) > blocking(before) + 1e-4) return no('這個位置會擋到門口。');
  }
  const aisleBefore = aisleWidth(before, room.openKitchen), aisleAfter = aisleWidth(after, room.openKitchen);
  if (aisleAfter < AISLE.min && aisleAfter < aisleBefore) {
    return { ok: false, reason: `放不下：走道不足（只剩 ${cm(aisleAfter)} 公分，至少需要 60 公分才能通行）。`, warnings, aisle: aisleAfter };
  }
  if (aisleAfter < AISLE.comfy && aisleAfter < aisleBefore) warnings.push(`走道只剩 ${cm(aisleAfter)} 公分，會有點擠。`);
  return { ok: true, reason: '', warnings, aisle: aisleAfter, ...(clamped ? { clamped } : {}) };
}

/** Chinese name for a layout key, for messages. */
export function nameOf(key, space = '客廳') {
  if (key === 'cabinet') return { 臥室: '衣櫃', 餐廳: '餐櫃', 書房: '書櫃' }[space] ?? '收納櫃';
  if (key === 'nightA' || key === 'nightB') return '床頭櫃';
  if (key?.startsWith('dchair')) return space === '書房' ? '工作椅' : '餐椅';
  const base = key?.split(':')[0];
  return piecesFor(space)[base]?.label ?? pieceInfo(key)?.label ?? key;
}

/** One line describing a command, for history rows and the AI preview list. */
export function describe(cmd, room = {}) {
  const space = room.space ?? '客廳';
  const name = cmd.target ? nameOf(cmd.target, space) : '';
  const info = cmd.target ? (piecesFor(space)[cmd.target.split(':')[0]] ?? pieceInfo(cmd.target)) : null;
  switch (cmd.op) {
    case 'move': return `${name}移到新位置`;
    case 'rotate': return `${name}轉到 ${quarter(cmd.ry) * 90}°`;
    case 'remove': return `拿掉${name}`;
    case 'restore': return `放回${name}`;
    case 'add': return `加一個${ADDABLE[cmd.item]?.label ?? cmd.item}`;
    case 'own': return `放進你自己的家具 ${cmd.w}×${cmd.d}×${cmd.h} 公分`;
    case 'swap': return `${name}換成${info?.variants?.[cmd.variant]?.name ?? '另一款'}`;
    case 'material': {
      const options = FINISHES[cmd.target]?.options ?? info?.materials ?? [];
      return `${name}換成${options.find((m) => m.id === cmd.material)?.name ?? cmd.material}`;
    }
    case 'reset': return cmd.scope === 'positions' ? '還原家具位置' : '全部回到系統配置';
    default: return '修改';
  }
}
