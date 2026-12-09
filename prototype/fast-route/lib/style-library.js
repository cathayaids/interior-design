import { models as libraryAssets } from './asset-records.generated.js';
// The editor's view of the style-studio furniture library (docs/proposal/product-design/prototype/catalog.js, loaded in
// the page as window.HB_CATALOG). Pure functions over that catalogue: object-library items, surface options, what a
// style puts on each surface, which surfaces the homeowner changed by hand, and illustrative (示意) price deltas.
//
// Material ids are '<list>/<name>' (for example 'wall/灰綠', 'floor/淺橡木', 'sofa/焦糖絨') or 'color/#rrggbb'.
// Surface targets: 'wall:north' (back wall with the window, -z), 'wall:west' (-x), 'wall:east' (+x), 'wall:south' (+z),
// 'floor', 'ceiling', 'cabinet:door', 'cabinet:top', 'cabinet:handle'; furniture parts with library options: 'sofa', 'rug', 'curtain', 'lamp'.

export const WALL_SIDES = ['north', 'west', 'east', 'south'];
export const WALL_NAMES = { north: '窗牆（後）', west: '左牆', east: '右牆（門）', south: '前牆' };
export const SURFACES = [...WALL_SIDES.map((s) => `wall:${s}`), 'floor', 'ceiling', 'cabinet:door', 'cabinet:top', 'cabinet:handle'];
export const SURFACE_NAMES = { floor: '地板', ceiling: '天花板', 'cabinet:door': '系統櫃門片', 'cabinet:top': '系統櫃檯面', 'cabinet:handle': '系統櫃把手',
  ...Object.fromEntries(WALL_SIDES.map((s) => [`wall:${s}`, WALL_NAMES[s]])) };
/** Parts the catalogue styles choose for every room, and the catalogue list behind each. */
export const STYLE_PARTS = { floor: 'FLOORS', wall: 'WALLS', sofa: 'SOFAS', rug: 'RUGS', curtain: 'CURTAINS', lamp: 'LAMPS' };

// Surfaces the catalogue has no list for. Illustrative options (示意): no brand, no real price.
const CEILINGS = [
  { n: '白色平頂', c: '#f6f4ef', p: 1, s: [], tags: [] }, { n: '暖白平頂', c: '#f3ece0', p: 1, s: [], tags: [] },
  { n: '木格柵', c: '#c9a77c', p: 3, s: [], tags: [] }, { n: '深灰平頂', c: '#4a4a4c', p: 2, s: [], tags: [] },
];
const DOORS = [
  { n: '白色烤漆', c: '#f1eee8', p: 1, s: [], tags: [] }, { n: '橡木木皮', c: '#d8bd93', p: 2, s: [], tags: [] },
  { n: '胡桃木皮', c: '#6b4a33', p: 3, s: [], tags: [] }, { n: '灰綠烤漆', c: '#b8c2b2', p: 2, s: [], tags: [] },
  { n: '炭灰烤漆', c: '#3a3836', p: 2, s: [], tags: [] }, { n: '奶茶烤漆', c: '#e2d2bc', p: 1, s: [], tags: [] },
];
const TOPS = [
  { n: '白色人造石', c: '#eeebe4', p: 1, s: [], tags: [] }, { n: '石英石', c: '#d8d4cc', p: 2, s: [], tags: [] },
  { n: '大理石紋', c: '#e3ddd2', p: 3, s: [], tags: [] }, { n: '實木檯面', c: '#a77b4f', p: 2, s: [], tags: [] },
];
const HANDLES = [
  { n: '隱藏式', c: '#d9d4cb', p: 1, s: [], tags: [] }, { n: '黃銅把手', c: '#b48a4e', p: 2, s: [], tags: [] },
  { n: '黑鐵把手', c: '#2f3236', p: 1, s: [], tags: [] }, { n: '木把手', c: '#8a5a36', p: 1, s: [], tags: [] },
];
const EXTRA = { ceiling: CEILINGS, door: DOORS, top: TOPS, handle: HANDLES };
const EXTRA_COST = { ceiling: [0.3, 0.6, 2.4], door: [0, 1.5, 3], top: [0, 1, 2.5], handle: [0, 0.2, 0.4] };   // 萬, illustrative
const LIST_OF = (target) => (target.startsWith('wall') ? 'wall' : target === 'cabinet:door' ? 'door' : target === 'cabinet:top' ? 'top'
  : target === 'cabinet:handle' ? 'handle' : target);

/** All options for one target, with their material ids. */
export function surfaceOptions(cat, target) {
  const list = LIST_OF(target);
  const items = STYLE_PARTS[list] ? cat[STYLE_PARTS[list]] : EXTRA[list];
  return (items ?? []).map((o) => ({ id: `${list}/${o.n}`, name: o.n, color: o.c, tier: o.p, tex: o.tex ?? null, rep: o.rep ?? null,
    styles: o.s ?? [], tags: o.tags ?? [], ...(o.m ? { model: o.m } : {}), ...(o.fab ? { fabric: o.fab } : {}) }));
}

/** Look up a material id. 'color/#hex' is a custom paint. Unknown ids return null. */
export function material(cat, id) {
  if (typeof id !== 'string') return null;
  if (id.startsWith('color/')) return /^color\/#[0-9a-f]{6}$/i.test(id) ? { id, name: '自訂顏色 ' + id.slice(6), color: id.slice(6), tier: 1, tex: null, styles: [], tags: [] } : null;
  const [list, ...rest] = id.split('/');
  const name = rest.join('/');
  const items = STYLE_PARTS[list] ? cat[STYLE_PARTS[list]] : EXTRA[list];
  const o = items?.find((x) => x.n === name);
  return o ? surfaceOptions(cat, list === 'door' ? 'cabinet:door' : list === 'top' ? 'cabinet:top' : list === 'handle' ? 'cabinet:handle' : list)
    .find((x) => x.name === name) : null;
}
/** Is this material id allowed on this target? */
export const fits = (cat, target, id) => Boolean(id?.startsWith('color/') ? material(cat, id) : surfaceOptions(cat, target).some((o) => o.id === id));

/** Style names in catalogue order, and the curated looks of a style. */
export const styleNames = (cat) => Object.keys(cat.STYLES);
export const looksOf = (cat, style) => cat.LOOKS.filter((lk) => lk.style === style);

/** What a style (or one of its looks) puts on every target. Cabinet parts and the ceiling follow the style's warmth. */
export function styleDefaults(cat, style, lookName = null) {
  const st = cat.STYLES[style];
  if (!st) return {};
  const lk = lookName ? cat.LOOKS.find((l) => l.style === style && l.name === lookName) : null;
  const pick = (part) => cat[STYLE_PARTS[part]][(lk ?? st)[part]];
  const out = {};
  for (const part of Object.keys(STYLE_PARTS)) {
    const o = pick(part);
    if (part === 'wall') for (const side of WALL_SIDES) out[`wall:${side}`] = `wall/${o.n}`;
    else out[part] = `${part}/${o.n}`;
  }
  const [warm, ornament] = st.x;
  out.ceiling = `ceiling/${warm > 0.3 ? '暖白平頂' : '白色平頂'}`;
  out['cabinet:door'] = `door/${warm > 0.55 ? '胡桃木皮' : warm > 0.2 ? '橡木木皮' : warm < -0.4 ? '炭灰烤漆' : '白色烤漆'}`;
  out['cabinet:top'] = `top/${ornament > 0.4 ? '大理石紋' : warm > 0.5 ? '實木檯面' : '石英石'}`;
  out['cabinet:handle'] = `handle/${ornament > 0.4 ? '黃銅把手' : warm < -0.4 ? '黑鐵把手' : '隱藏式'}`;
  return out;
}

/**
 * The material on every target: the homeowner's choice where there is one, otherwise the room style's default.
 * Phase-1 keys still count: materials.wall (all walls) and materials.floor / materials.cabinet with their old ids.
 * @param {{style?:{name:string,look?:string}|null, materials?:object}} edits
 */
export function effectiveMaterials(cat, edits) {
  const base = edits?.style?.name ? styleDefaults(cat, edits.style.name, edits.style.look) : {};
  const own = edits?.materials ?? {};
  const out = { ...base };
  for (const t of Object.keys(base)) {
    const mine = own[t] ?? (t.startsWith('wall:') ? own.wall : null);
    if (mine && material(cat, mine)) out[t] = mine;
  }
  for (const [t, id] of Object.entries(own)) if (!(t in out) && material(cat, id)) out[t] = id;
  return out;
}

/** Targets whose material the homeowner set by hand (kept by 「只換沒改過的」). */
export const touchedTargets = (edits) => Object.keys(edits?.materials ?? {}).filter((t) => SURFACES.includes(t) || STYLE_PARTS[t] || t === 'wall');

/**
 * Illustrative price change of the library materials against the style defaults, per estimate item.
 * Catalogue COST tiers are for an 8-坪 living room; floor, wall and ceiling scale with the room.
 * @returns {Map<string, number[]>} estimate key → [low, high] in 萬
 */
export function materialCost(cat, edits, ping = 8) {
  const out = new Map();
  if (!edits?.style?.name && !Object.keys(edits?.materials ?? {}).some((t) => material(cat, edits.materials[t]))) return out;
  const base = edits?.style?.name ? styleDefaults(cat, edits.style.name, edits.style.look) : {};
  const now = effectiveMaterials(cat, edits);
  const item = { floor: 'floor', wall: 'wall', ceiling: 'wall', sofa: 'furniture', rug: 'furniture', lamp: 'light', curtain: 'curtain', door: 'cabinet', top: 'cabinet', handle: 'cabinet' };
  const priceOf = (list, tier) => (cat.COST[list] ?? EXTRA_COST[list] ?? [0, 0, 0])[Math.max(0, Math.min(2, tier - 1))];
  for (const [target, id] of Object.entries(now)) {
    const list = LIST_OF(target), m = material(cat, id), b = material(cat, base[target]);
    if (!m) continue;
    let delta = priceOf(list, m.tier) - (b ? priceOf(list, b.tier) : priceOf(list, 2));
    if (list === 'wall') delta /= WALL_SIDES.length;
    if (['floor', 'wall', 'ceiling'].includes(list)) delta *= ping / 8;
    if (Math.abs(delta) < 0.01) continue;
    const key = item[list];
    const [lo, hi] = out.get(key) ?? [0, 0];
    out.set(key, [Math.round((lo + delta * 0.8) * 10) / 10, Math.round((hi + delta * 1.2) * 10) / 10]);
  }
  return out;
}

/** The look fields the 3D view, drawings and estimate read, from the effective materials. Textures come from setMaterials. */
export function libraryLook(cat, edits) {
  const m = effectiveMaterials(cat, edits);
  const col = (t) => material(cat, m[t])?.color;
  const look = {};
  if (col('wall:north')) Object.assign(look, { wall: col('wall:north'), wallTex: null });
  if (col('floor')) Object.assign(look, { floor: col('floor'), floorTex: null });
  if (col('sofa')) Object.assign(look, { sofa: col('sofa'), sofaTex: null });
  if (col('rug')) look.rug = col('rug');
  if (col('cabinet:door')) Object.assign(look, { cabinet: col('cabinet:door'), cabinetTex: null, cabinetWood: /木皮/.test(material(cat, m['cabinet:door']).name) });
  if (edits?.style?.name) look.styleName = edits.style.name;
  return look;
}

/** Material specs for the 3D view's setMaterials(map): {n, c, tex?, rep?} with a full texture base URL. */
export function materialSpecs(cat, edits, textureBase) {
  const out = {};
  for (const [t, id] of Object.entries(effectiveMaterials(cat, edits))) {
    const m = material(cat, id);
    if (m) out[t] = { n: m.name, c: m.color, ...(m.tex ? { tex: m.tex, rep: m.rep ?? 2, url: `${textureBase}${m.tex}/` } : {}) };
  }
  return out;
}

/* ---------- object library ---------- */

export const CATEGORIES = [['sofa', '沙發'], ['chair', '椅子'], ['table', '桌几'], ['cabinet', '櫃子'], ['lamp', '燈具'], ['decor', '植栽擺飾'], ['floor', '地板'], ['wall', '牆面']];
const SLOT_CAT = { table: 'table', chair: 'chair', side: 'cabinet', plant: 'decor', accent: 'decor', screen: 'decor', sofa: 'sofa', lamp: 'lamp' };
// Footprint (metres) used for placement until the 3D view measures the model (library.json): illustrative.
const SLOT_SIZE = { table: [0.9, 0.55, 0.42], chair: [0.75, 0.75, 0.85], side: [1.0, 0.42, 0.9], plant: [0.5, 0.5, 1.2], accent: [0.3, 0.3, 0.4], screen: [1.6, 0.4, 1.7], sofa: [2.1, 0.92, 0.8] };
const TALL = { tallCab: 1.9, cnCabinet: 1.9, wornShelf: 1.9, steelShelf: 1.9, dispShelf: 1.6, lightShelf: 1.7 };

/**
 * Everything in the object library: furniture pieces (from FURN, with their 3D model) and surface materials.
 * `measured` (library.json from the 3D view) replaces the illustrative sizes: {model: {sx, sy, sz}}.
 */
export function libraryItems(cat, measured = {}) {
  const furniture = Object.values(cat.FURN).map((f) => {
    const [sx, sz, h] = SLOT_SIZE[f.slot] ?? [0.6, 0.6, 0.8];
    const size = measured[f.k] ? { sx: measured[f.k].sx, sz: measured[f.k].sz, h: measured[f.k].sy } : { sx, sz, h: TALL[f.k] ?? h };
    return { id: `lib:${f.k}`, kind: 'furniture', category: SLOT_CAT[f.slot] ?? 'decor', name: f.n, model: f.k, file: libraryAssets[f.k]?.file ?? null,
      styles: f.s, tags: f.tags, tier: TALL[f.k] ? 3 : 2, ...size, sizeKnown: Boolean(measured[f.k]), onTable: libraryAssets[f.k]?.at === 'table' };
  });
  const surfaces = [['floor', 'floor'], ['wall', 'wall:north']].flatMap(([category, target]) =>
    surfaceOptions(cat, target).map((o) => ({ ...o, kind: 'surface', category, target })));
  const sofas = byModel(surfaceOptions(cat, 'sofa'), measured).map((o) => ({ ...o, kind: 'surface', category: 'sofa', target: 'sofa' }));
  const lamps = byModel(surfaceOptions(cat, 'lamp'), measured).map((o) => ({ ...o, kind: 'surface', category: 'lamp', target: 'lamp' }));
  return [...furniture, ...sofas, ...lamps, ...surfaces];
}

/**
 * AD-110: one library card per model (a style), not one per finish. Several sofa fabrics (lamp shades) share one model:
 * the card takes the model's own name (library.json `items[model].name`, else the bundled asset record's), and stands
 * for the model's first finish in catalogue order: its id, colour and price tier, so picking the card applies exactly
 * what the first of those finish cards applied before. The model's other finishes are only in 換材質 (`finishes` and
 * `finishNames` list them all, in order; a search for a fabric finds its style). An option without a model is a style of its own.
 */
function byModel(options, measured = {}) {
  const out = [], cards = new Map();
  for (const o of options) {
    const card = o.model ? cards.get(o.model) : null;
    if (card) {
      card.finishes.push(o.id);
      card.finishNames.push(o.name);
      card.styles = [...new Set([...card.styles, ...o.styles])];
      card.tags = [...new Set([...card.tags, ...o.tags])];
      continue;
    }
    const next = { ...o, styles: [...o.styles], tags: [...o.tags], finishes: [o.id], finishNames: [o.name] };
    if (o.model) {
      next.name = measured[o.model]?.name ?? libraryAssets[o.model]?.name ?? o.name;
      cards.set(o.model, next);
    }
    out.push(next);
  }
  return out;
}

/** Filter the library: category, free text (name or tag), style fit, price tier. */
export function searchLibrary(items, { category = null, text = '', style = null, tier = null } = {}) {
  const q = text.trim();
  return items.filter((it) => (!category || it.category === category) && (!style || it.styles.includes(style)) && (!tier || it.tier === tier)
    && (!q || it.name.includes(q) || it.tags.some((t) => t.includes(q)) || (it.finishNames ?? []).some((n) => n.includes(q))));
}

/** Attribution rows for the 素材來源 page: CC BY models must name their authors. */
export const LICENCES = [
  { file: 'sofa.glb', title: 'GlamVelvetSofa', author: 'Eric Chadwick, © 2021 Wayfair, LLC', licence: 'CC BY 4.0',
    url: 'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/GlamVelvetSofa', changes: '材質重新編碼為 WebP；布料顏色與布紋在執行時更換' },
  { file: 'sheen-wood-leather-sofa.glb', title: 'SheenWoodLeatherSofa', author: 'Eric Chadwick, © Darmstadt Graphics Group GmbH', licence: 'CC BY 4.0',
    url: 'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/SheenWoodLeatherSofa', changes: '材質重新編碼為 WebP' },
];
