import { applyV2Command, validateV2Command, describeV2Command } from './edit-commands-v2.js';
import { placementReadView, POINT_FOOTPRINT as POINT_SIZE } from './placements-layout.js';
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
//   { op:'resize',   target:'rug', w:2.4, d:3.0 }          base-orientation size in metres (see RESIZE); the bed snaps to
//                                                          a standard width and is stored as a variant swap
// Phase 2 (style library, see style-library.js; call setCatalog(window.HB_CATALOG) first):
//   { op:'material', target:'wall:north'|'wall:west'|'wall:east'|'wall:south'|'floor'|'ceiling'|'cabinet:door'|'cabinet:top'|'cabinet:handle'|'sofa'|'rug'|'curtain'|'lamp',
//     material:'wall/灰綠' } or { …, color:'#rrggbb' }
//   { op:'style',    style:'侘寂', look?:'經典侘寂', mode:'all' | 'untouched' }   untouched keeps the hand-picked materials
//   { op:'lock',     target, locked:true|false }          locked pieces refuse every other command (panel, 3D and AI)
//   { op:'hide',     target, hidden:true|false }          view only: hidden pieces still count in drawings and the estimate
//   { op:'add',      item:'lib:<catalogue FURN key>', x?, z?, ry?, tint? }
//   rotate takes any angle (the 3D ring snaps to 15°, Shift is free).
//
// Room state (one per space, JSON):
//   { v, positions:{key:{x,z}}, rotations:{key:ry}, removed:[key], variants:{key:index}, materials:{key:id},
//     added:[{id,item,x,z,sx,sz,h,label}], own:[{id,w,d,h,x,z,label,sketch}], nextId, sizes:{key:{w,d}} }
//   `sizes` came later: older drafts have none and read as no resized pieces.
//
// A "room" below is the roomLayout() argument: { w, d, h, space, windowType?, openKitchen?, deskByWindow?, edits }.

import { halfExtents, isQuarter, normAngle, quarter, roomEntry, roomLayout } from './layout.js';
import { fitToShape } from './home-model.js';
import { ADDABLE, FINISHES, RESIZE, bedSize, pieceInfo, piecesFor } from './edit-furniture-catalog.js';
import { STYLE_PARTS, SURFACES, SURFACE_NAMES, effectiveMaterials, fits, libraryItems, material as libMaterial, surfaceOptions } from './style-library.js';

/** The style-studio catalogue (window.HB_CATALOG). Without it, phase-1 commands still work; library ones explain why not. */
let CATALOG = null;
let LIBRARY = new Map();
export function setCatalog(cat, measured = {}) {
  CATALOG = cat ?? null;
  LIBRARY = new Map(cat ? libraryItems(cat, measured).filter((i) => i.kind === 'furniture').map((i) => [i.id, i]) : []);
}
export const catalog = () => CATALOG;
const LIBRARY_TARGETS = new Set([...SURFACES, ...Object.keys(STYLE_PARTS).filter((k) => k !== 'wall' && k !== 'floor')]);

export const STATE_VERSION = 1;
export const OPS = ['move', 'rotate', 'remove', 'restore', 'add', 'own', 'swap', 'material', 'reset', 'style', 'lock', 'hide', 'resize'];
/** Main walkway rule shared with 「放你自己的家具」: below 60 cm is blocked, 60–75 cm is allowed with a warning. */
export const AISLE = { min: 0.6, comfy: 0.75 };

export function emptyRoomState() {
  return { v: STATE_VERSION, positions: {}, rotations: {}, removed: [], variants: {}, materials: {}, added: [], own: [], nextId: 1,
    style: null, locked: [], hidden: [], sizes: {}, curatedItems: [] };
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
  for (const [k, r] of Object.entries(src.rotations ?? {})) if (num(r) !== null && normAngle(r) > 1e-6) st.rotations[k] = normAngle(r);
  st.removed = [...new Set([...(legacy.removed ?? []), ...(Array.isArray(src.removed) ? src.removed : [])].map(String))];
  for (const [k, i] of Object.entries(src.variants ?? {})) if (Number.isInteger(i) && i >= 0) st.variants[k] = i;
  for (const [k, m] of Object.entries(src.materials ?? {})) if (typeof m === 'string') st.materials[k] = m;
  st.added = (Array.isArray(src.added) ? src.added : []).filter((a) => a && a.id != null && (ADDABLE[a.item] || (String(a.item).startsWith('lib:') && num(a.sx) > 0 && num(a.sz) > 0)))
    .map((a) => (ADDABLE[a.item] ? { ...addedPiece(a.item, a.id), ...(point(a) ?? {}) }
      : { id: String(a.id), item: a.item, model: String(a.model ?? a.item.slice(4)), sx: num(a.sx), sz: num(a.sz), h: num(a.h) ?? 0.8, label: String(a.label ?? '物件庫'),
        ...(a.tint ? { tint: String(a.tint) } : {}), ...(a.material ? { material: String(a.material) } : {}), ...(point(a) ?? {}) }));
  if (src.style && typeof src.style.name === 'string') st.style = { name: src.style.name, ...(typeof src.style.look === 'string' ? { look: src.style.look } : {}) };
  for (const [k, z] of Object.entries(src.sizes && typeof src.sizes === 'object' ? src.sizes : {})) {
    if (num(z?.w) > 0 && num(z?.d) > 0) st.sizes[k] = { w: num(z.w), d: num(z.d) };
  }
  st.curatedItems = (Array.isArray(src.curatedItems) ? src.curatedItems : []).filter(row =>
    ['sofa','table','chair'].includes(row?.slotId) && /^mock-(sofa|table|chair)-0[1-8]$/.test(row?.productId ?? '') &&
    typeof row.name === 'string' && row.name.length <= 120 && typeof row.variant === 'string' && row.variant.length <= 120 &&
    Number.isSafeInteger(row.unitPriceTwd) && row.unitPriceTwd > 0 &&
    ['width','depth','height'].every(key => Number.isSafeInteger(row.dimensionsMm?.[key]) && row.dimensionsMm[key] > 0) &&
    [row.placement?.x,row.placement?.z,row.placement?.sx,row.placement?.sz,row.placement?.height,row.placement?.rotationDegrees].every(Number.isFinite))
    .map(row => ({slotId:row.slotId, productId:row.productId, name:row.name, variant:row.variant,
      unitPriceTwd:row.unitPriceTwd, dimensionsMm:{...row.dimensionsMm}, placement:{...row.placement},
      // A product chosen in the editor replaces one piece; the lamp, side table and plant stay (a whole curated set hides them).
      individual:true}));
  // The product's own size is the piece's size: an illustrative variant or size saved before it no longer applies.
  for (const row of st.curatedItems) { delete st.variants[row.slotId]; delete st.sizes[row.slotId]; }
  st.locked = [...new Set((Array.isArray(src.locked) ? src.locked : []).map(String))];
  st.hidden = [...new Set((Array.isArray(src.hidden) ? src.hidden : []).map(String))];
  st.own = (Array.isArray(legacy.own) ? legacy.own : []).concat(Array.isArray(src.own) ? src.own : [])
    .filter((o) => o && num(o.w) > 0 && num(o.d) > 0 && num(o.h) > 0)
    .map((o, i) => ({ id: String(o.id ?? `legacy${i + 1}`), w: num(o.w), d: num(o.d), h: num(o.h), ...(point(o) ?? {}),
      ...(o.label ? { label: String(o.label) } : {}), ...(o.sketch ? { sketch: String(o.sketch) } : {}) }));
  const ids = [...st.added, ...st.own].map((p) => Number.parseInt(p.id, 10)).filter(Number.isFinite);
  st.nextId = Math.max(num(src.nextId) ?? 1, ids.length ? Math.max(...ids) + 1 : 1);
  return st;
}

const addedPiece = (item, id) => {
  if (String(item).startsWith('lib:')) {
    const it = LIBRARY.get(item);
    return { id: String(id), item, model: it.model, sx: it.sx, sz: it.sz, h: it.h, label: it.name };
  }
  const a = ADDABLE[item];
  return { id: String(id), item, sx: a.size[0], sz: a.size[1], h: a.h, label: a.label };
};
const clone = (st) => ({ ...st, positions: { ...st.positions }, rotations: { ...st.rotations }, removed: [...st.removed],
  variants: { ...st.variants }, materials: { ...st.materials }, added: st.added.map((a) => ({ ...a })), own: st.own.map((o) => ({ ...o })),
  style: st.style ? { ...st.style } : null, locked: [...st.locked], hidden: [...st.hidden],
  sizes: Object.fromEntries(Object.entries(st.sizes).map(([k, z]) => [k, { ...z }])),
  curatedItems: (st.curatedItems ?? []).map(row => ({...row, dimensionsMm:{...row.dimensionsMm}, placement:{...row.placement}})) });

/* ---------- what is in the room and what can be done with it ---------- */

const COMPANION_OF = { nightA: 'bed', nightB: 'bed' };

/** Every piece that stands on the floor, with its edit key and the group it moves with. */
export function solidPieces(geometry) {
  const { layout, cabinet, room } = geometry;
  const out = [];
  const push = (key, p, group = key) => p && out.push({ key, group:geometry.placementGroups ? (geometry.placementGroups[key] ?? key) : group, x: p.x, z: p.z, sx: p.sx, sz: p.sz, h: p.h, ...(p.turn ? { turn: p.turn } : {}) });
  // a bedside table moved on its own (detached) is its own group; otherwise it moves with the bed
  for (const key of ['sofa', 'table', 'chair', 'sideboard', 'bed', 'nightA', 'nightB']) push(key, layout[key], layout[key]?.detached ? key : COMPANION_OF[key] ?? key);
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
  if (room.edits?.v === 2) room = { ...room, edits:placementReadView(room.edits,room.catalog) };
  const geometry = roomLayout(room);
  const { layout } = geometry;
  const st = normalizeRoomState(room.edits);
  const catalogue = piecesFor(room.space ?? '客廳');
  const out = [];
  const entry = (key, piece, info) => ({
    key, label: info.label, piece, fixed: Boolean(info.fixed), removed: st.removed.includes(key),
    movable: Boolean(info.movable && !info.fixed), rotatable: Boolean(info.movable && !info.fixed),
    removable: Boolean(info.removable && !info.fixed), variants: info.variants ?? [], materials: info.materials ?? [],
    // The living room's sofa and chair (AD-040): one shape each, a choice of two fabrics. Their `variants` are those
    // fabrics' photo colourways, not other shapes, and the library's fabrics do not apply to them.
    ...(info.legacy && (room.space ?? '客廳') === '客廳' ? { legacy: true } : {}),
  });
  const keys = ['sofa', 'bed', 'nightA', 'nightB', 'dtable', 'desk', 'counter', 'vanity', 'toilet', 'shower', 'fridge', 'island', 'chair', 'table', 'sideboard', 'rug', 'lamp', 'sidetable', 'plant'];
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
  if (state?.v === 2) return applyV2Command(state, cmd, room, v2Helpers());
  const st = clone(normalizeRoomState(state));
  const t = cmd.target;
  // Taking a piece out, or giving it an illustrative variant or size, ends its catalogue product: one piece, one source.
  if (['remove', 'swap', 'resize'].includes(cmd.op)) st.curatedItems = st.curatedItems.filter((c) => c.slotId !== t);
  switch (cmd.op) {
    case 'move': st.positions[t] = { x: round(cmd.x), z: round(cmd.z) }; break;
    case 'rotate': {
      // `ry` is where the piece should face. A catalogue product already stands at its own angle and the layout adds
      // the stored turn to that, so only the difference is kept (none: the piece is back at its own angle).
      const own = (st.curatedItems ?? []).find((row) => row.slotId === t)?.placement?.rotationDegrees ?? 0;
      const a = normAngle(cmd.ry - own * Math.PI / 180);
      if (a > 1e-6) st.rotations[t] = a; else delete st.rotations[t];
      break;
    }
    case 'remove':
      if (t.startsWith('own:')) st.own = st.own.filter((o) => `own:${o.id}` !== t);
      else if (t.startsWith('added:')) st.added = st.added.filter((a) => `added:${a.id}` !== t);
      else if (!st.removed.includes(t)) st.removed.push(t);
      st.locked = st.locked.filter((k) => k !== t);
      st.hidden = st.hidden.filter((k) => k !== t);
      break;
    case 'restore': st.removed = st.removed.filter((k) => k !== t); break;
    case 'add': {
      const piece = { ...addedPiece(cmd.item, st.nextId++), ...(cmd.tint ? { tint: cmd.tint } : {}) };
      const spot = cmd.x != null && cmd.z != null ? { x: cmd.x, z: cmd.z } : room ? findFreeSpot({ ...room, edits: st }, piece.sx, piece.sz) : null;
      st.added.push({ ...piece, ...(spot ? { x: round(spot.x), z: round(spot.z) } : { x: 0, z: 0 }) });
      if (cmd.ry && normAngle(cmd.ry) > 1e-6) st.rotations[`added:${piece.id}`] = normAngle(cmd.ry);
      break;
    }
    case 'own': {
      const piece = { id: String(st.nextId++), w: Number(cmd.w), d: Number(cmd.d), h: Number(cmd.h), ...(cmd.label ? { label: cmd.label } : {}), ...(cmd.sketch ? { sketch: cmd.sketch } : {}) };
      const spot = cmd.x != null && cmd.z != null ? { x: cmd.x, z: cmd.z } : room ? findFreeSpot({ ...room, edits: st }, piece.w / 100, piece.d / 100) : null;
      st.own.push({ ...piece, ...(spot ? { x: round(spot.x), z: round(spot.z) } : { x: 0, z: 0 }) });
      break;
    }
    case 'swap': if (cmd.variant) st.variants[t] = cmd.variant; else delete st.variants[t]; delete st.sizes[t]; break;
    case 'resize': {
      const bed = resizeAsSwap(cmd, room, st);
      if (bed) { if (bed.variant) st.variants[t] = bed.variant; else delete st.variants[t]; break; }
      st.sizes[t] = { w: round(cmd.w), d: round(cmd.d) };
      delete st.variants[t];
      break;
    }
    case 'material': {
      const id = cmd.color ? `color/${String(cmd.color).toLowerCase()}` : cmd.material;
      if (t === 'wall:all') {
        for (const side of SURFACES.filter((x) => x.startsWith('wall:'))) st.materials[side] = id;
        delete st.materials.wall;
      } else if (id && id !== 'style') st.materials[t] = id; else delete st.materials[t];
      break;
    }
    case 'style': {
      // Locked surfaces keep what they show now, so a new style never changes them.
      const keepNow = CATALOG ? effectiveMaterials(CATALOG, st) : {};
      st.style = { name: cmd.style, ...(cmd.look ? { look: cmd.look } : {}) };
      if (cmd.mode !== 'untouched') for (const k of Object.keys(st.materials)) if (LIBRARY_TARGETS.has(k) || ['wall', 'floor', 'cabinet'].includes(k)) delete st.materials[k];
      for (const k of st.locked) if (keepNow[k]) st.materials[k] = keepNow[k];
      break;
    }
    case 'lock': st.locked = cmd.locked === false ? st.locked.filter((k) => k !== t) : [...new Set([...st.locked, t])]; break;
    case 'hide': st.hidden = cmd.hidden === false ? st.hidden.filter((k) => k !== t) : [...new Set([...st.hidden, t])]; break;
    case 'reset': return resetKeepingLocked(st, cmd.scope);
    default: throw new Error(`unknown edit op ${cmd.op}`);
  }
  return st;
}
const round = (v) => Math.round(Number(v) * 1000) / 1000;

/**
 * Reset a room but keep what is locked (locked pieces refuse every other command, reset included).
 * 'positions': only unlocked pieces go back to the system's places.
 * 'room': everything goes back to the system's design except locked pieces and surfaces, which keep their place, turn,
 * variant, size, material (as shown now, even if it came from the style) and lock; locked added or own pieces stay.
 */
function resetKeepingLocked(st, scope) {
  const locked = new Set(st.locked);
  const pick = (map) => Object.fromEntries(Object.entries(map).filter(([k]) => locked.has(k)));
  if (scope === 'positions') return { ...st, positions: pick(st.positions), rotations: pick(st.rotations) };
  const next = emptyRoomState();
  if (!locked.size) return next;
  const shown = CATALOG ? effectiveMaterials(CATALOG, st) : {};
  Object.assign(next, {
    positions: pick(st.positions), rotations: pick(st.rotations), variants: pick(st.variants), sizes: pick(st.sizes),
    materials: { ...pick(st.materials), ...Object.fromEntries([...locked].filter((k) => !st.materials[k] && shown[k]).map((k) => [k, shown[k]])) },
    added: st.added.filter((a) => locked.has(`added:${a.id}`)), own: st.own.filter((o) => locked.has(`own:${o.id}`)),
    curatedItems: st.curatedItems.filter((c) => locked.has(c.slotId)),
    locked: [...st.locked], hidden: st.hidden.filter((k) => locked.has(k)), nextId: st.nextId,
  });
  return next;
}
/** Phase-1 targets that cover several lockable surfaces: changing them would change a locked one too. */
const LOCK_GROUPS = { wall: 'wall:', 'wall:all': 'wall:', cabinet: 'cabinet:' };
const lockedBy = (target, locked) => locked.includes(target) || (LOCK_GROUPS[target] != null && locked.some((k) => k.startsWith(LOCK_GROUPS[target])));

/** The bed's width under its current variant, or under the room's own default (variant 0) with `base`. */
function bedWidth(room, st, base = false) {
  const edits = base ? { ...st, variants: { ...st.variants, bed: 0 } } : st;
  const bed = roomLayout({ ...room, edits }).layout.bed;
  return bed ? Math.min(bed.sx, bed.sz) : null;
}
/**
 * A bed resize is a variant swap: the narrower side snaps to the nearest standard width. Returns {variant, width}
 * (variant 0 when that width is the room's own default bed), or null for anything that is not a bed resize.
 */
export function resizeAsSwap(cmd, room = null, state = null) {
  if (cmd?.op !== 'resize' || cmd.target !== 'bed') return null;
  const [width, variant] = bedSize(Math.min(Number(cmd.w), Number(cmd.d)));
  if (room) {
    const base = bedWidth(room, normalizeRoomState(state ?? room.edits), true);
    if (base != null && Math.abs(base - width) < 0.01) return { variant: 0, width };
  }
  return { variant, width };
}
/** Clamp and snap a wanted size for `key` to what RESIZE allows ({w, d}, metres); null when the piece cannot be resized. */
export function snapSize(key, w, d) {
  const spec = RESIZE[key];
  if (!spec) return null;
  if (spec.widths) { const [width] = bedSize(Math.min(w, d)); return w <= d ? { w: width, d: spec.length } : { w: spec.length, d: width }; }
  const fit = (v) => Math.round(Math.min(spec.max, Math.max(spec.min, v)) / spec.step) * spec.step;
  return { w: Math.round(fit(w) * 100) / 100, d: Math.round(fit(d) * 100) / 100 };
}

/* ---------- validate ---------- */

const aabbOverlap = (a, b) => Math.max(0, Math.min(a.x + a.sx / 2, b.x + b.sx / 2) - Math.max(a.x - a.sx / 2, b.x - b.sx / 2))
  * Math.max(0, Math.min(a.z + a.sz / 2, b.z + b.sz / 2) - Math.max(a.z - a.sz / 2, b.z - b.sz / 2));
/** Corners of a piece's footprint as it stands (base size turned by `turn`, three.js rotation.y sense). */
export function corners(p) {
  const odd = quarter(p.turn ?? 0) % 2, bx = (odd ? p.sz : p.sx) / 2, bz = (odd ? p.sx : p.sz) / 2;
  const c = Math.cos(p.turn ?? 0), s = Math.sin(p.turn ?? 0);
  return [[-bx, -bz], [bx, -bz], [bx, bz], [-bx, bz]].map(([lx, lz]) => [p.x + lx * c + lz * s, p.z - lx * s + lz * c]);
}
const area = (poly) => Math.abs(poly.reduce((sum, [x, z], i) => { const [x2, z2] = poly[(i + 1) % poly.length]; return sum + x * z2 - x2 * z; }, 0)) / 2;
/** Area where two convex polygons overlap (Sutherland–Hodgman clipping). */
function clipArea(subject, clip) {
  let out = subject;
  const orient = Math.sign(clip.reduce((sum, [x, z], i) => { const [x2, z2] = clip[(i + 1) % clip.length]; return sum + x * z2 - x2 * z; }, 0)) || 1;
  for (let i = 0; i < clip.length && out.length; i++) {
    const [ax, az] = clip[i], [bx, bz] = clip[(i + 1) % clip.length];
    const inside = ([x, z]) => orient * ((bx - ax) * (z - az) - (bz - az) * (x - ax)) >= -1e-12;
    const cross = ([px, pz], [qx, qz]) => {
      const a1 = bz - az, b1 = ax - bx, c1 = a1 * ax + b1 * az, a2 = qz - pz, b2 = px - qx, c2 = a2 * px + b2 * pz, det = a1 * b2 - a2 * b1;
      return Math.abs(det) < 1e-12 ? [px, pz] : [(b2 * c1 - b1 * c2) / det, (a1 * c2 - a2 * c1) / det];
    };
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const cur = input[j], prev = input[(j + input.length - 1) % input.length];
      if (inside(cur)) { if (!inside(prev)) out.push(cross(prev, cur)); out.push(cur); }
      else if (inside(prev)) out.push(cross(prev, cur));
    }
  }
  return out.length >= 3 ? area(out) : 0;
}
/** Overlap area of two footprints; rotated pieces use their real (oriented) rectangle. */
const overlap = (a, b) => ((!a.turn || isQuarter(a.turn)) && (!b.turn || isQuarter(b.turn)) ? aabbOverlap(a, b) : clipArea(corners(a), corners(b)));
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
  const rectDist = (px, pz, r) => {
    if (!r.turn || isQuarter(r.turn)) return Math.hypot(Math.max(0, Math.abs(px - r.x) - r.sx / 2), Math.max(0, Math.abs(pz - r.z) - r.sz / 2));
    const odd = quarter(r.turn) % 2, bx = odd ? r.sz : r.sx, bz = odd ? r.sx : r.sz, c = Math.cos(r.turn), s = Math.sin(r.turn);
    const dx = px - r.x, dz = pz - r.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
    return Math.hypot(Math.max(0, Math.abs(lx) - bx / 2), Math.max(0, Math.abs(lz) - bz / 2));
  };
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
  const shaped = room.shape && !room.shape.legacy;
  const solids = solidPieces(geometry), door = shaped ? null : doorZone(geometry, room.openKitchen);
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
    if (shaped && fitToShape(room, probe).some(issue => issue.key === 'probe')) continue;
    const after = aisleWidth(probe, room.openKitchen);
    if (after >= AISLE.min || after >= aisleBefore) return { x: c.x, z: c.z };
  }
  return null;
}

const SHAPE_ERRORS = {outside:'會超出圖面上的房間', column:'會碰到柱子', door:'會擋到門或通道',
  'no-wall':'需要靠著可用的牆面', window:'會擋到窗'};

function shapeChangeProblem(room, before, after, key) {
  if (!room.shape || room.shape.legacy) return null;
  const affected = new Set([key, ...solidPieces(after).filter(piece => piece.group === key).map(piece => piece.key)]);
  const past = new Map(fitToShape(room, before).map(issue => [issue.key, issue.reason]));
  const issue = fitToShape(room, after).find(issue => affected.has(issue.key) && past.get(issue.key) !== issue.reason);
  return issue ? nameOf(issue.key, room.space) + SHAPE_ERRORS[issue.reason] + '。' : null;
}

/**
 * Check one command against the room. Never throws for bad input; explains instead.
 * `pre` is internal (dragValidator): an optional {aisle(geometry)} that stands in for aisleWidth with the
 * same openKitchen; everything else runs unchanged.
 * @returns {{ok:boolean, reason:string, warnings:string[], aisle?:number, clamped?:{x:number,z:number}}}
 */
export function validate(room, cmd, pre = null) {
  if (room.edits?.v === 2) return validateV2Command(room, cmd, pre, v2Helpers());
  const no = (reason) => ({ ok: false, reason, warnings: [] });
  if (!cmd || !OPS.includes(cmd.op)) return no('看不懂這個修改。');
  const space = room.space ?? '客廳';
  const st = normalizeRoomState(room.edits);
  const before = roomLayout({ ...room, edits: st });
  const info = cmd.target ? (piecesFor(space)[cmd.target.split(':')[0]] ?? pieceInfo(cmd.target)) : null;
  const label = info?.label ?? cmd.target;
  const piece = cmd.target ? findPiece(before.layout, cmd.target) : null;

  if (cmd.op === 'reset') return { ok: true, reason: '', warnings: st.locked.length ? [`鎖定的 ${st.locked.length} 件維持原樣。`] : [] };
  if (cmd.target && cmd.op !== 'lock' && cmd.op !== 'hide' && lockedBy(cmd.target, st.locked)) {
    if (!st.locked.includes(cmd.target)) return no(`${cmd.target.startsWith('wall') ? '有一面牆' : '櫃體有一部分'}已鎖定：先解除鎖定才能一起改。`);
    return no(`${SURFACE_NAMES[cmd.target] ?? label ?? '這一項'}已鎖定：先解除鎖定才能改。`);
  }
  if (cmd.op === 'lock' || cmd.op === 'hide') {
    if (!cmd.target || (!piece && !SURFACES.includes(cmd.target))) return no(`目前配置沒有${label ?? '這一項'}。`);
    return { ok: true, reason: '', warnings: [] };
  }
  if (cmd.op === 'style') {
    if (!CATALOG) return no('風格庫還沒載入。');
    if (!CATALOG.STYLES[cmd.style]) return no(`風格庫沒有「${cmd.style}」。`);
    if (cmd.look && !CATALOG.LOOKS.some((lk) => lk.style === cmd.style && lk.name === cmd.look)) return no(`「${cmd.style}」沒有「${cmd.look}」這組造型。`);
    return { ok: true, reason: '', warnings: st.locked.some((k) => LIBRARY_TARGETS.has(k)) ? ['鎖定的表面維持原樣。'] : [] };
  }
  // Library materials have '<list>/<name>' ids (or a custom colour); phase-1 finish ids ('warm', 'mineral', …) keep the old path.
  if (cmd.op === 'material' && (cmd.target === 'wall:all' || cmd.color || String(cmd.material ?? '').includes('/') || (SURFACES.includes(cmd.target) && !FINISHES[cmd.target]))) {
    if (!CATALOG) return no('材質庫還沒載入。');
    const target = cmd.target === 'wall:all' ? 'wall:north' : cmd.target;
    const id = cmd.color ? `color/${String(cmd.color).toLowerCase()}` : cmd.material;
    if (!LIBRARY_TARGETS.has(target) && !(cmd.color && piece)) return no(`${label ?? cmd.target}不能用材質庫換材質。`);
    if (!libMaterial(CATALOG, id) || (!cmd.color && !fits(CATALOG, target, id))) return no(`${SURFACE_NAMES[target] ?? label}沒有「${String(id).split('/').pop()}」這個選項。`);
    if (['sofa', 'rug', 'lamp'].includes(target) && !findPiece(before.layout, target) && target !== 'lamp') return no(`目前配置沒有${label}。`);
    return { ok: true, reason: '', warnings: [] };
  }
  if (cmd.op === 'material') {
    const options = FINISHES[cmd.target]?.options ?? info?.materials;
    if (!options?.length) return no(`${label ?? '這一項'}目前沒有可換的材質。`);
    if (!options.some((m) => m.id === cmd.material)) return no(`${label}沒有「${cmd.material}」這個材質。`);
    if (!FINISHES[cmd.target] && !piece) return no(`目前配置沒有${label}。`);
    return { ok: true, reason: '', warnings: [] };
  }
  if (cmd.op === 'resize') {
    const spec = RESIZE[cmd.target];
    if (!spec || !info) return no(`${label ?? '這一項'}不能調整尺寸。`);
    if (!piece) return no(`目前配置沒有${label}${st.removed.includes(cmd.target) ? '（已拿掉）' : ''}。`);
    if (!(Number.isFinite(cmd.w) && Number.isFinite(cmd.d) && cmd.w > 0 && cmd.d > 0)) return no('調整尺寸需要寬和深。');
    const bed = resizeAsSwap(cmd, room, st);
    if (bed) {
      const now = bedWidth(room, st);
      if (now != null && Math.abs(now - bed.width) < 0.01) return no(`床已經是 ${cm(bed.width)} 公分寬。`);
      const verdict = validate(room, { op: 'swap', target: 'bed', variant: bed.variant }, pre);
      return verdict.ok ? verdict : { ...verdict, reason: verdict.reason.replace(/^這個位置/, `${cm(bed.width)} 公分寬的床`) };
    }
    const lo = spec.min - 1e-6, hi = spec.max + 1e-6;
    if (cmd.w < lo || cmd.d < lo) return no(`${label}最小 ${cm(spec.min)} × ${cm(spec.min)} 公分。`);
    if (cmd.w > hi || cmd.d > hi) return no(`${label}最大 ${cm(spec.max)} × ${cm(spec.max)} 公分。`);
    const odd = quarter(piece.turn ?? 0) % 2, sx = odd ? cmd.d : cmd.w, sz = odd ? cmd.w : cmd.d;
    if (sx > before.room.w + 1e-6 || sz > before.room.d + 1e-6) {
      return no(`放不下：${label} ${cm(sx)} × ${cm(sz)} 公分，比房間的 ${cm(before.room.w)} × ${cm(before.room.d)} 公分還大。`);
    }
  } else if (cmd.op === 'restore') {
    if (!st.removed.includes(cmd.target)) return no(`${label}沒有被拿掉。`);
  } else if (cmd.op === 'add') {
    if (String(cmd.item).startsWith('lib:')) { if (!LIBRARY.has(cmd.item)) return no(`物件庫沒有「${cmd.item.slice(4)}」。`); }
    else if (!ADDABLE[cmd.item]) return no(`示意版還不能加「${cmd.item}」。`);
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
      return no(`房間裡找不到放得下${cmd.op === 'add' ? placed.label : '這件家具'}的位置（要留 60 公分走道）。`);
    }
  }
  const after = roomLayout({ ...room, edits: next });
  const movedKey = cmd.op === 'add' ? `added:${next.added.at(-1).id}` : cmd.op === 'own' ? `own:${next.own.at(-1).id}` : cmd.target;
  return geometryVerdict(room, cmd, before, after, movedKey, piece, pre);
}

/** The same geometry verdict for v1 and v2 commands. */
function geometryVerdict(room, cmd, before, after, movedKey, piece, pre) {
  const space = room.space ?? '客廳';
  const no = reason => ({ok:false,reason,warnings:[]});
  const group = (g) => solidPieces(g).filter((s) => s.group === movedKey || s.key === movedKey);
  const others = (g) => solidPieces(g).filter((s) => s.group !== movedKey && s.key !== movedKey);
  const warnings = [];
  let clamped;

  if (cmd.op === 'move' || cmd.op === 'rotate') {
    const moved = findPiece(after.layout, movedKey);
    if (!moved) return no(`放不下：${label ?? '這件家具'}無法放在修改後的位置。`);
    if (cmd.op === 'move' && (Math.abs(moved.x - cmd.x) > 0.01 || Math.abs(moved.z - cmd.z) > 0.01)) {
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
  const shapeProblem = shapeChangeProblem(room, before, after, movedKey);
  if (shapeProblem) return no('放不下：' + shapeProblem);
  const door = room.shape && !room.shape.legacy ? null : doorZone(after, room.openKitchen);
  if (door) {
    const blocking = (g) => group(g).reduce((sum, m) => sum + overlap(m, door), 0);
    if (blocking(after) > blocking(before) + 1e-4) return no('這個位置會擋到門口。');
  }
  const aisleOf = pre?.aisle ?? ((g) => aisleWidth(g, room.openKitchen));
  const aisleBefore = aisleOf(before), aisleAfter = aisleOf(after);
  if (aisleAfter < AISLE.min && aisleAfter < aisleBefore) {
    return { ok: false, reason: `放不下：走道不足（只剩 ${cm(aisleAfter)} 公分，至少需要 60 公分才能通行）。`, warnings, aisle: aisleAfter };
  }
  if (aisleAfter < AISLE.comfy && aisleAfter < aisleBefore) warnings.push(`走道只剩 ${cm(aisleAfter)} 公分，會有點擠。`);
  return { ok: true, reason: '', warnings, aisle: aisleAfter, ...(clamped ? { clamped } : {}) };
}

/**
 * May the piece `key` look like this after `nextEdits` (a catalogue product put in its place)? The same test as an
 * edit command: the turned outlines of every solid piece (own and added pieces, lamp, side table and plant included),
 * the door and the walkway. Only a new or bigger overlap counts, as in validate().
 * @returns {{ok:boolean, reason:string}}
 */
export function replacementVerdict(room, nextEdits, key) {
  const space = room.space ?? '客廳';
  const before = roomLayout(room), after = roomLayout({ ...room, edits: nextEdits });
  const group = (g) => solidPieces(g).filter((s) => s.group === key || s.key === key);
  const others = (g) => solidPieces(g).filter((s) => s.group !== key && s.key !== key);
  const beforeOthers = others(before), beforeGroup = group(before);
  for (const m of group(after)) for (const o of others(after)) {
    const now = overlap(m, o);
    if (now <= 1e-4) continue;
    const was = beforeGroup.reduce((sum, b) => sum + overlap(b, beforeOthers.find((x) => x.key === o.key) ?? o), 0);
    if (now > was + 1e-4) return { ok: false, reason: `放不下：會和${nameOf(o.key, space)}重疊。` };
  }
  const shapeProblem = shapeChangeProblem(room, before, after, key);
  if (shapeProblem) return { ok: false, reason: '放不下：' + shapeProblem };
  const door = room.shape && !room.shape.legacy ? null : doorZone(after, room.openKitchen);
  if (door) {
    const blocking = (g) => group(g).reduce((sum, m) => sum + overlap(m, door), 0);
    if (blocking(after) > blocking(before) + 1e-4) return { ok: false, reason: '放不下：會擋到門口。' };
  }
  const aisleBefore = aisleWidth(before, room.openKitchen), aisleAfter = aisleWidth(after, room.openKitchen);
  if (aisleAfter < AISLE.min && aisleAfter < aisleBefore) return { ok: false, reason: `放不下：走道只剩 ${cm(aisleAfter)} 公分，至少需要 60 公分。` };
  return { ok: true, reason: '' };
}

/**
 * Validator for drag previews. Same verdicts as validate(), but it remembers the walkway width of every layout it
 * has already measured — the unchanged starting room, and each distinct snapped candidate — and the verdict of each
 * candidate command, so hovering the same spots again skips the grid walk. The widths are keyed by everything
 * aisleWidth reads (room size, openKitchen, every solid piece), so a hit is exact, never approximate.
 * Only sound while `room` and its edits stay as they were: make one per drag and replace it whenever the room, its
 * pieces or the layout change. Releasing the piece must go through plain validate(), not through this.
 */
export function dragValidator(room) {
  const aisles = new Map(), verdicts = new Map();
  const sig = (g) => JSON.stringify([g.room.w, g.room.d, room.openKitchen === true,
    solidPieces(g).map((s) => [s.key, s.group, s.x, s.z, s.sx, s.sz, s.turn ?? 0])]);
  const aisle = (g) => {
    const k = sig(g);
    let width = aisles.get(k);
    if (width === undefined) { width = aisleWidth(g, room.openKitchen); aisles.set(k, width); }
    return width;
  };
  return (cmd) => {
    const k = JSON.stringify(cmd);
    let verdict = verdicts.get(k);
    if (verdict === undefined) { verdict = validate(room, cmd, { aisle }); verdicts.set(k, verdict); }
    return verdict;
  };
}

const PART_NAMES = { sofa: '沙發', rug: '地毯', curtain: '窗簾', lamp: '燈具', wall: '牆面', floor: '地板', ceiling: '天花板', cabinet: '系統櫃' };

/** Chinese name for a layout key, for messages. */
export function nameOf(key, space = '客廳') {
  if (key === 'cabinet') return { 臥室: '衣櫃', 餐廳: '餐櫃', 書房: '書櫃' }[space] ?? '收納櫃';
  if (key === 'nightA' || key === 'nightB') return piecesFor(space)[key].label;
  if (key?.startsWith('dchair')) return space === '書房' ? '工作椅' : '餐椅';
  const base = key?.split(':')[0];
  // Style parts that are not layout pieces in every room (a bedroom has no sofa, a living room no curtain piece) still
  // get a Chinese name, so no message shows a raw key such as 「curtain→亞麻」.
  return piecesFor(space)[base]?.label ?? pieceInfo(key)?.label ?? SURFACE_NAMES[key] ?? PART_NAMES[base] ?? key;
}

/** One line describing a command, for history rows and the AI preview list. */
export function describe(cmd, room = {}) {
  if (room.edits?.v === 2) return describeV2Command(cmd, room, v2Helpers());
  const space = room.space ?? '客廳';
  const name = cmd.target ? nameOf(cmd.target, space) : '';
  const info = cmd.target ? (piecesFor(space)[cmd.target.split(':')[0]] ?? pieceInfo(cmd.target)) : null;
  switch (cmd.op) {
    case 'move': return `${name}移到新位置`;
    case 'rotate': return `${name}轉到 ${Math.round(normAngle(cmd.ry) * 180 / Math.PI) % 360}°`;
    case 'remove': return `拿掉${name}`;
    case 'restore': return `放回${name}`;
    case 'add': return `加一個${ADDABLE[cmd.item]?.label ?? LIBRARY.get(cmd.item)?.name ?? cmd.item}`;
    case 'style': return `${cmd.mode === 'untouched' ? '只換沒改過的部分' : '整間套用'}「${cmd.style}${cmd.look ? '・' + cmd.look : ''}」`;
    case 'lock': return `${SURFACE_NAMES[cmd.target] ?? name}${cmd.locked === false ? '解除鎖定' : '鎖定'}`;
    case 'hide': return `${SURFACE_NAMES[cmd.target] ?? name}${cmd.hidden === false ? '顯示' : '隱藏'}`;
    case 'own': return `放進你自己的家具 ${cmd.w}×${cmd.d}×${cmd.h} 公分`;
    case 'swap': return `${name}換成${info?.variants?.[cmd.variant]?.name ?? '另一款'}`;
    case 'material': {
      const target = cmd.target === 'wall:all' ? '每一面牆' : SURFACE_NAMES[cmd.target] ?? name;
      if (cmd.color) return `${target}換成自訂顏色 ${cmd.color}`;
      if (CATALOG && String(cmd.material).includes('/')) return `${target}換成${libMaterial(CATALOG, cmd.material)?.name ?? cmd.material.split('/').pop()}`;
      const options = FINISHES[cmd.target]?.options ?? info?.materials ?? [];
      return `${name}換成${options.find((m) => m.id === cmd.material)?.name ?? cmd.material}`;
    }
    case 'reset': return cmd.scope === 'positions' ? '還原家具位置' : '全部回到系統配置';
    case 'resize': {
      const bed = resizeAsSwap(cmd, room.w ? room : null);
      if (bed) return `${name}換成${bed.variant ? info?.variants?.[bed.variant]?.name ?? `${cm(bed.width)} 公分寬` : '原本的尺寸'}`;
      return `${name}改成 ${cm(cmd.w)} × ${cm(cmd.d)} 公分`;
    }
    default: return '修改';
  }
}


function v2Helpers() {
  return { applyLegacy:apply, validateLegacy:validate, describeLegacy:describe, normalizeLegacy:normalizeRoomState,
    empty:emptyRoomState, findFreeSpot, findPiece, geometryVerdict, catalogue:CATALOG, library:LIBRARY, OPS, piecesFor, pieceInfo, nameOf };
}
