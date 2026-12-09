// AD-085: the parts of a room's quote that follow the homeowner's edits, as pure functions. Moved out of
// wireframe/oak.js unchanged so the golden tests (and later RoomState v2, AD-061) price a room without the page.
// Prices are illustrative, in 萬元 ranges [low, high].
import { placementEdits } from './placements-layout.js';
import { roomLayout } from './layout.js';
import { designEstimate } from './estimate.js';
import { ADDABLE, FINISHES, piecesFor } from './edit-furniture-catalog.js';
import { materialCost } from './style-library.js';

export const addPrices = ([low, high], [extraLow, extraHigh]) => [low + extraLow, high + extraHigh];

/** A resized rug is priced by area against this room's own rug: {rugArea, rugScale} for designEstimate, {} when not resized. */
export function rugPricing(room) {
  if (room?.edits?.v === 2) {
    const p = room.edits.placements.find(p => p.selection?.itemId === 'piece:rug');
    if (!p || p.origin !== 'user') return {};
    const now = roomLayout(room).layout.rug;
    const plain = roomLayout({ ...room, edits: null }).layout.rug;
    return now && plain ? { rugArea: now.sx * now.sz, rugScale: now.sx * now.sz / (plain.sx * plain.sz) } : {};
  }
  if (!room?.edits?.sizes?.rug) return {};
  const now = roomLayout(room).layout.rug, plain = roomLayout({ ...room, edits: { ...room.edits, sizes: {} } }).layout.rug;
  return now && plain ? { rugArea: now.sx * now.sz, rugScale: (now.sx * now.sz) / (plain.sx * plain.sz) } : {};
}

/** Estimate item and illustrative price of one added piece: phase-1 add list, or an object-library piece by its size. */
export function addedCost(piece) {
  if (ADDABLE[piece.item]) return [ADDABLE[piece.item].cost, ADDABLE[piece.item].delta];
  const big = (piece.sx ?? 0) * (piece.sz ?? 0) > 0.5 || (piece.h ?? 0) > 1.5;
  return [String(piece.item).startsWith('lib:') && /櫃|架|條案|斗櫃|桌/.test(piece.label ?? '') ? 'cabinet' : 'furniture', big ? [1.5, 3] : [0.5, 1.2]];
}

/**
 * Price deltas of the catalogue edits (styles, sizes, materials, removed and added pieces), all illustrative.
 * `catalog` is window.HB_CATALOG on the page; without it the style and material costs are left out, as before.
 */
export function editAdjustments(kind, edits, add, ping = 8, catalog = globalThis.window?.HB_CATALOG) {
  if (catalog) for (const [key, values] of materialCost(catalog, edits, ping)) add(key, values);
  const pieces = piecesFor(kind);
  const legacy = key => kind === '客廳' && pieces[key]?.legacy;   // the living room's sofa and chair keep their photo-backed pricing
  for (const key of edits.removed) {
    const info = pieces[key];
    if (info?.cut && !legacy(key)) add(info.cost, info.cut.map(value => -value));
  }
  for (const [key, index] of Object.entries(edits.variants)) {
    const variant = pieces[key]?.variants?.[index];
    if (variant?.delta && !legacy(key)) add(pieces[key].cost, variant.delta);
  }
  for (const [key, id] of Object.entries(edits.materials)) {
    const options = FINISHES[key]?.options ?? pieces[key]?.materials;
    const material = options?.find(option => option.id === id);
    if (material?.delta && !legacy(key)) add(FINISHES[key]?.cost ?? pieces[key].cost, material.delta);
  }
  for (const piece of edits.added) add(...addedCost(piece));
}

/**
 * The living room's catalogue products (curatedItems): each replaces its piece's illustrative allowance with the
 * selected price. `extra(key)` lets the page take back its own per-piece extras (photo-backed sofa and chair).
 */
export function curatedAdjustments(edits, add, extra = () => null) {
  for (const selected of edits.curatedItems ?? []) {
    const key = selected.slotId, info = piecesFor('客廳')[key];
    if (!info || !Number.isSafeInteger(selected.unitPriceTwd)) continue;
    if (edits.removed.includes(key)) continue;   // a removed piece is already deducted once above
    add('furniture', [selected.unitPriceTwd / 10000 - info.cut[1], selected.unitPriceTwd / 10000 - info.cut[0]]);
    const back = extra(key);
    if (back) add('furniture', back.map(value => -value));
    if (!info.legacy) {
      const variantDelta = info.variants?.[edits.variants[key]]?.delta;
      if (variantDelta) add('furniture', variantDelta.map(value => -value));
      const materialDelta = info.materials?.find(option => option.id === edits.materials[key])?.delta;
      if (materialDelta) add('furniture', materialDelta.map(value => -value));
    }
  }
}

/**
 * The edit-driven quote of one room, without the page's project-level extras (photo-backed living-room baseline,
 * quiz changes, material tier, unticked items): the estimate items for what the layout holds, plus every edit's delta.
 * Used by the golden tests to prove a v1 room and its v2 conversion price the same.
 */
export function roomQuote(room, look, { ping = 8, age = '新成屋', catalog } = {}) {
  const { layout, window } = roomLayout(room);
  const hasCurtains = !layout.noCurtain && !window.none && !window.passage;
  const adjustments = new Map();
  const add = (key, values) => adjustments.set(key, addPrices(adjustments.get(key) ?? [0, 0], values));
  const edits = room.edits?.v === 2 ? placementEdits(room.edits, roomLayout(room).instanceKeys, room.catalog) : room.edits;
  if (edits) {
    editAdjustments(room.space, edits, add, ping, catalog);
    if (room.space === '客廳') curatedAdjustments(edits, add);
  }
  const conditions = { space: room.space, ping, age, hasSideboard: Boolean(layout.sideboard), hasCurtains };
  const items = designEstimate(conditions, { ...look, rug: layout.rug && look.rug, ...rugPricing(room) }).items
    .filter(item => item.key !== 'cabinet' || room.space !== '書房' || !layout.noCabinet)
    .map(({ key, basis, low, high }) => ({ key, basis, values: addPrices([Math.round(low), Math.round(high)], adjustments.get(key) ?? [0, 0]) }));
  const listed = new Set(items.map(item => item.key));
  const extra = [...adjustments].filter(([key]) => !listed.has(key)).map(([key, values]) => ({ key, basis: 'edits', values }));
  return [...items, ...extra];
}
