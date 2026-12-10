// What the homeowner can change in each kind of room: furniture styles and sizes, materials, and finishes.
// Pure data. Every name, size and price delta here is illustrative (示意): there is no real product catalogue yet.
// Sizes are metres in the piece's base orientation (sx along x, sz along z, h height).
// Price deltas are [low, high] in 萬 against the default design, added to the estimate item named by `cost`.

import { catalogueFootprint } from './catalog-frame.js';
import { mmToM } from './units.js';

const LIVING_FABRICS = [
  { id: 'linen', name: '米白布', color: '#d5c7af' },
  { id: 'fog', name: '霧灰布', color: '#919da4', delta: [1, 2] },
];
const CHAIR_FABRICS = [
  { id: 'brick', name: '磚紅絨布', color: '#a64c42' },
  { id: 'green', name: '墨綠絨布', color: '#515936', delta: [1, 1] },
];
const UPHOLSTERY = [
  { id: 'linen', name: '亞麻布', color: '#d8cdb9', fabric: 'linen' },
  { id: 'velvet', name: '絨布', color: '#7c5a4a', fabric: 'velvet', delta: [1, 2] },
  { id: 'leather', name: '皮革', color: '#6b4a33', fabric: 'leather', delta: [3, 5] },
];
const WOODS = [
  { id: 'oak', name: '橡木', color: '#c9a77c' },
  { id: 'walnut', name: '胡桃木', color: '#6b4a33', delta: [0.5, 1] },
  { id: 'white', name: '白色烤漆', color: '#f1eee8' },
];

/** One entry per editable piece. `fixed` pieces cannot be moved, rotated or removed (plumbing). */
const BUILTIN_PIECES = {
  sofa: { label: '沙發', cost: 'furniture', movable: true, removable: true, cut: [4, 7],
    variants: [{ name: '米白模組沙發' }, { name: '霧灰模組沙發', delta: [1, 2] }], materials: LIVING_FABRICS, legacy: true },
  chair: { label: '單椅', cost: 'furniture', movable: true, removable: true, cut: [1, 2],
    variants: [{ name: '磚紅休閒椅' }, { name: '墨綠休閒椅', delta: [1, 1] }], materials: CHAIR_FABRICS, legacy: true },
  // `picture`: a trial product (imagery/catalog/<id>.webp) of the same shape, shown on the 換一款 card as an illustration.
  table: { label: '茶几', cost: 'furniture', movable: true, removable: true, cut: [0.5, 1],
    variants: [{ name: '橢圓茶几', picture: 'mock-table-02' }, { name: '小圓茶几 50×80', size: [0.5, 0.8], delta: [-0.3, -0.3], picture: 'mock-table-03' },
      { name: '長茶几 60×120', size: [0.6, 1.2], delta: [0.3, 0.6], picture: 'mock-table-05' }], materials: WOODS },
  rug: { label: '地毯', cost: 'furniture', removable: true, floor: true,
    variants: [{ name: '原本的尺寸' }, { name: '小地毯 160×230', size: [1.6, 2.3], delta: [-0.2, -0.5] }] },
  sideboard: { label: '窗下低櫃', cost: 'cabinet', movable: true, removable: true, tall: false },
  lamp: { label: '立燈', cost: 'furniture', removable: true, cut: [0.3, 0.6] },
  sidetable: { label: '邊几', cost: 'furniture', removable: true, cut: [0.2, 0.4] },
  plant: { label: '盆栽', cost: 'furniture', removable: true, cut: [0.1, 0.2] },
  bed: { label: '床', cost: 'furniture', movable: true, removable: true, cut: [3, 6],
    // New sizes go at the end: saved drafts and AI answers refer to variants by index.
    variants: [{ name: '目前的床' }, { name: '單人床 105×200', size: [2.0, 1.05], delta: [-1, -2] }, { name: '加大雙人床 180×200', size: [2.0, 1.8], delta: [0.8, 1.5] },
      { name: '雙人床 150×200', size: [2.0, 1.5] }, { name: '特大雙人床 190×200', size: [2.0, 1.9], delta: [1, 2] }],
    materials: UPHOLSTERY },
  // Bedside tables stand against the bed and move with it until the homeowner moves or turns one on its own.
  nightA: { label: '床頭櫃（窗側）', cost: 'furniture', movable: true, removable: true, cut: [0.3, 0.6] },
  nightB: { label: '床頭櫃（門側）', cost: 'furniture', movable: true, removable: true, cut: [0.3, 0.6] },
  dtable: { label: '餐桌', cost: 'furniture', movable: true, removable: false,
    variants: [{ name: '目前的餐桌' }, { name: '小餐桌 100×70', size: [1.0, 0.7], delta: [-0.8, -1.5] }, { name: '六人餐桌 180×90', size: [1.8, 0.9], delta: [0.8, 1.6] }],
    materials: WOODS },
  desk: { label: '書桌', cost: 'furniture', movable: true, removable: false,
    variants: [{ name: '目前的書桌' }, { name: '加寬書桌 80 深', depth: 0.8, delta: [0.4, 0.8] }], materials: WOODS },
  counter: { label: '流理台', cost: 'cabinet', fixed: true,
    variants: [{ name: '人造石檯面' }, { name: '石英石檯面', delta: [1, 2] }],
    materials: [{ id: 'paint', name: '烤漆門片', color: '#f1eee8', cabinetWood: false }, { id: 'veneer', name: '木皮門片', color: '#c9a77c', cabinetWood: true, delta: [1, 2] }] },
  fridge: { label: '冰箱', cost: 'fixture', fixed: true, variants: [{ name: '單門冰箱（示意位置）' }] },
  island: { label: '中島', cost: 'cabinet', fixed: true, variants: [{ name: '中島' }] },
  vanity: { label: '洗手台', cost: 'cabinet', fixed: true,
    variants: [{ name: '浴櫃 80 公分' }, { name: '浴櫃 60 公分', size: [0.52, 0.6], delta: [-0.3, -0.5] }, { name: '浴櫃 100 公分', size: [0.52, 1.0], delta: [0.4, 0.8] }],
    materials: [{ id: 'foam', name: '防水發泡板', color: '#f1eee8' }, { id: 'stone', name: '石紋檯面', color: '#d9d6d0', delta: [0.5, 1] }] },
  toilet: { label: '馬桶', cost: 'fixture', fixed: true, variants: [{ name: '單體馬桶' }, { name: '壁掛馬桶', delta: [1, 2] }] },
  shower: { label: '淋浴間', cost: 'fixture', fixed: true, variants: [{ name: '淋浴拉門' }, { name: '固定淋浴隔屏', delta: [-0.5, -0.8] }] },
};

/**
 * Pieces whose size the homeowner can drag (`{op:'resize'}`), metres in the piece's base orientation.
 * The rug takes any size in `step`s between min and max; the bed only snaps to standard mattress widths
 * (it stays a variant swap underneath, so price and drawings follow the variant).
 */
const BUILTIN_RESIZE = {
  rug: { min: 1.2, max: 3.5, step: 0.1 },
  bed: { length: 2.0, widths: [[1.05, 1], [1.5, 3], [1.8, 2], [1.9, 4]] },   // [width, variant index]
};
/** Nearest standard bed width to `w` (metres) and its variant index. */
export function bedSize(w) {
  const widths = RESIZE.bed.widths;
  return widths.reduce((best, entry) => (Math.abs(entry[0] - w) < Math.abs(best[0] - w) ? entry : best), widths[0]);
}

/** Finishes: walls, floor and built-in cabinets. Each option is a partial look override. */
const BUILTIN_FINISHES = {
  wall: { label: '牆面', cost: 'wall', options: [
    { id: 'style', name: '風格原色' },
    { id: 'warm', name: '暖白乳膠漆', look: { wall: '#f3ece0', wallType: 'paint' } },
    { id: 'sage', name: '灰綠乳膠漆', look: { wall: '#c9d3c6', wallType: 'paint' } },
    { id: 'clay', name: '陶土乳膠漆', look: { wall: '#d9a083', wallType: 'paint' } },
    { id: 'grey', name: '淺灰乳膠漆', look: { wall: '#dedbd5', wallType: 'paint' } },
    { id: 'mineral', name: '礦物塗料', look: { wall: '#bdb6ab', wallType: 'concrete', wallTex: null } },
  ] },
  floor: { label: '地板', cost: 'floor', options: [
    { id: 'style', name: '風格原色' },
    { id: 'light', name: '淺色木地板', look: { floor: '#e6d7bd', floorType: 'wood' } },
    { id: 'dark', name: '深色木地板', look: { floor: '#7a5a40', floorType: 'wood' } },
    { id: 'mineral', name: '礦物塗料地坪', look: { floor: '#a7a29a', floorType: 'concrete', floorTex: null } },
  ] },
  cabinet: { label: '櫃體', cost: 'cabinet', options: [
    { id: 'style', name: '風格原色' },
    { id: 'oak', name: '橡木木皮', look: { cabinet: '#d8bd93', cabinetWood: true, cabinetTex: null } },
    { id: 'walnut', name: '胡桃木皮', look: { cabinet: '#6b4a33', cabinetWood: true, cabinetTex: null } },
    { id: 'white', name: '白色烤漆', look: { cabinet: '#f1eee8', cabinetWood: false, cabinetTex: null } },
    { id: 'charcoal', name: '炭灰烤漆', look: { cabinet: '#3a3836', cabinetWood: false, cabinetTex: null } },
  ] },
};

/** Things the homeowner can add with 「加一樣」. Size in metres; h for the sprinkler-clearance check. */
const BUILTIN_ADDABLE = {
  lamp: { label: '立燈', size: [0.4, 0.4], h: 1.6, delta: [0.3, 0.6], cost: 'furniture' },
  plant: { label: '盆栽', size: [0.5, 0.5], h: 1.4, delta: [0.1, 0.2], cost: 'furniture' },
  sidetable: { label: '邊几', size: [0.45, 0.45], h: 0.55, delta: [0.2, 0.4], cost: 'furniture' },
  bookshelf: { label: '高書櫃', size: [0.8, 0.35], h: 2.4, delta: [1, 2], cost: 'cabinet', tall: true },
  armchair: { label: '單椅', size: [0.8, 0.8], h: 0.8, delta: [1, 2], cost: 'furniture' },
};

let PIECES = BUILTIN_PIECES;
export let RESIZE = BUILTIN_RESIZE;
export let FINISHES = BUILTIN_FINISHES;
export let ADDABLE = BUILTIN_ADDABLE;

const isSize = value => Number.isSafeInteger(value) && value > 0;
const variantByIndex = (item, index) => item?.variants?.find(variant => variant.index === index);
const entriesOf = (values, map) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, map(key, value)]));

function applyVariant(key, original, variant) {
  if (!variant) return original;
  const next = { ...original, name: variant.name };
  const size = variant.footprintMm ?? (original.size ? variant.sizeMm : null);
  if (size && isSize(size.w) && isSize(size.d)) {
    const base = catalogueFootprint(key, size);
    return { ...next, size: [mmToM(base.w), mmToM(base.d)] };
  }
  if (size && isSize(size.d) && original.depth !== undefined) return { ...next, depth: mmToM(size.d) };
  return next;
}

/** Resolve the catalogue data that the v1 editor can apply without changing room-generated sizes. */
export function adaptEditFurniture(document) {
  const items = new Map(document.items.map(item => [item.id, item]));
  const finishes = new Map(document.finishes.map(finish => [finish.id, finish]));
  const requiredFootprints = [['dtable', 1], ['dtable', 2], ['desk', 1], ['rug', 1]];
  // AD-078: a document before these four footprints is not ready to drive the editor.
  for (const [key, index] of requiredFootprints) {
    const footprint = variantByIndex(items.get(`piece:${key}`), index)?.footprintMm;
    if (!isSize(footprint?.d) || (key !== 'desk' && !isSize(footprint?.w))) throw new TypeError('Missing variant footprint');
  }
  const pieces = entriesOf(BUILTIN_PIECES, (key, original) => {
    const row = items.get(`piece:${key}`);
    if (!row) return original;
    const variants = original.variants?.map((variant, index) => applyVariant(key, variant, variantByIndex(row, index)));
    return { ...original, label: row.name, ...(variants && { variants }) };
  });
  const addable = entriesOf(BUILTIN_ADDABLE, (key, original) => {
    const row = items.get(`addable:${key}`);
    const size = variantByIndex(row, 0)?.sizeMm;
    if (!size) return original;
    return { ...original, label: row.name, size: [mmToM(size.w), mmToM(size.d)], h: mmToM(size.h) };
  });
  const mappedFinishes = entriesOf(BUILTIN_FINISHES, (key, original) => ({ ...original, options: original.options.map(option => {
    const finish = finishes.get(`phase1/${key}/${option.id}`);
    if (!finish) return option;
    return { ...option, name: finish.name, look: { ...option.look, ...(finish.color && { [key]: finish.color }) } };
  }) }));
  const rug = items.get('piece:rug')?.resize;
  if (!rug?.w || !rug.d || ['minMm', 'maxMm', 'stepMm'].some(key => !isSize(rug.w[key]) || rug.w[key] !== rug.d[key])) {
    throw new TypeError('Unsupported rug resize range');
  }
  const bed = items.get('piece:bed');
  const bedSizes = BUILTIN_RESIZE.bed.widths.map(([, index]) => [variantByIndex(bed, index)?.sizeMm, index]);
  const length = bedSizes[0][0]?.d;
  if (!isSize(length) || bedSizes.some(([size]) => !isSize(size?.w) || size.d !== length)) throw new TypeError('Invalid bed sizes');
  const resize = {
    rug: { min: mmToM(rug.w.minMm), max: mmToM(rug.w.maxMm), step: mmToM(rug.w.stepMm) },
    bed: { length: mmToM(length), widths: bedSizes.map(([size, index]) => [mmToM(size.w), index]).sort(([a], [b]) => a - b) },
  };
  return { pieces, resize, addable, finishes: mappedFinishes };
}

export function installEditFurniture(data) {
  PIECES = data?.pieces ?? BUILTIN_PIECES;
  RESIZE = data?.resize ?? BUILTIN_RESIZE;
  ADDABLE = data?.addable ?? BUILTIN_ADDABLE;
  FINISHES = data?.finishes ?? BUILTIN_FINISHES;
}

const KEY_ALIAS = { 'dchair': 'dtable' };
/** Catalogue entry for a layout key such as 'sofa', 'dchair:0', 'own:abc' or 'added:3'. */
export function pieceInfo(key) {
  if (!key) return null;
  const [base] = String(key).split(':');
  if (base === 'own') return { label: '你自己的家具', movable: true, removable: true, own: true };
  if (base === 'added') return { label: '加的東西', movable: true, removable: true, added: true };
  if (FINISHES[base]) return { label: FINISHES[base].label, finish: true, materials: FINISHES[base].options };
  return PIECES[base] ?? PIECES[KEY_ALIAS[base]] ?? null;
}

/** Bedroom, study and other rooms reuse the living-room chair but not its photo-backed colourways. */
export function piecesFor(space) {
  const roomChair = { ...PIECES.chair, label: space === '書房' ? '閱讀椅' : '單椅', variants: [{ name: '目前的單椅' }], materials: UPHOLSTERY, legacy: false };
  const sideboard = { ...PIECES.sideboard, label: { 臥室: '窗下斗櫃', 餐廳: '窗下備餐櫃', 書房: '窗下低櫃' }[space] ?? '窗下低櫃' };
  return { ...PIECES, chair: space === '客廳' ? PIECES.chair : roomChair, sideboard };
}

/**
 * #179: the pieces whose built-in variants (示意款) have a picture rendered from their own 3D model, with the kind of
 * room it is rendered in (scripts/render-piece-thumbnails.mjs writes imagery/pieces/<key>-<index>.webp).
 */
export const PIECE_PICTURES = { rug: '客廳', dtable: '餐廳', counter: '廚房', vanity: '衛浴', toilet: '衛浴', shower: '衛浴', bed: '臥室', desk: '書房' };

/** The 示意款 picture of one variant (path from the site root), or null when that piece has none. */
export function piecePicture(key, index = 0) {
  if (!Object.hasOwn(PIECE_PICTURES, key) || !piecesFor(PIECE_PICTURES[key])[key].variants[index]) return null;
  return `./imagery/pieces/${key}-${index}.webp`;
}

/** Size override (metres, base orientation) for a variant, or null when the variant keeps the generated size. */
export function variantSize(space, key, index) {
  const info = piecesFor(space)[key];
  const variant = info?.variants?.[index];
  if (!variant) return null;
  if (variant.size) return { sx: variant.size[0], sz: variant.size[1] };
  if (variant.depth) return { depth: variant.depth };
  return null;
}

/**
 * The look after the homeowner's finish and material choices, for the 3D view, drawings and estimate.
 * Texture names are dropped when a colour or finish replaces them, so the new colour actually shows.
 */
export function editedLook(look, edits, space = '客廳') {
  const out = { ...look };
  const set = (patch) => { for (const [k, v] of Object.entries(patch)) { if (v === null) delete out[k]; else out[k] = v; } };
  for (const [key, finish] of Object.entries(FINISHES)) {
    const option = finish.options.find((o) => o.id === edits?.materials?.[key]);
    if (option?.look) set(option.look);
  }
  const pieces = piecesFor(space);
  for (const [key, id] of Object.entries(edits?.materials ?? {})) {
    const info = pieces[key];
    const m = info?.materials?.find((o) => o.id === id);
    if (!m || info.legacy && space === '客廳') continue;
    if (key === 'bed') set({ sofa: m.color, sofaTex: null, ...(m.fabric ? { fabric: m.fabric } : {}) });
    else if (key === 'chair') set({ chairFabric: m.color });
    else if (['table', 'dtable', 'desk'].includes(key)) set({ woodAccent: m.color, woodTex: null });
    else if (key === 'counter') set({ cabinet: m.color, cabinetWood: m.cabinetWood, cabinetTex: null });
    else if (key === 'vanity') set({ cabinet: m.color, cabinetTex: null });
  }
  return out;
}
