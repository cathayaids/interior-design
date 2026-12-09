// AD-062: today's catalogue sources as one consistent set of records, sizes in integer millimetres.
// Based on the AD-045 trial conversion (Shared/interior-design/AD-045-trial/convert.mjs), updated for this branch:
// ADDABLE, PIECES and FINISHES now live in edit-furniture-catalog.js; units are millimetres (AD-045 v4).
// Sources (AD-073: catalog.js and library.json are now generated from the catalogue, so this first import reads the
// files as they were before the switch, catalog/legacy/baseline/):
//   catalog/legacy/baseline/catalog.js (window.HB_CATALOG), docs/proposal/product-design/prototype/models/CREDITS.md,
//   prototype/fast-route/lib/edit-furniture-catalog.js, prototype/fast-route/lib/style-library.js,
//   catalog/legacy/baseline/library.json (3D-measured sizes of the normalised models).
// Read-only: returns plain objects; scripts/catalog-import.mjs writes them to SQLite.
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { mToMm } from '../../prototype/fast-route/lib/units.js';

export const SPACES = ['客廳', '臥室', '餐廳', '廚房', '衛浴', '書房'];
export const mm = (m) => (Number.isFinite(m) ? mToMm(m) : null);   // shared conversion (AD-063 lib/units.js)
const wan = (pair) => (Array.isArray(pair) ? { min: Math.round(pair[0] * 10000), max: Math.round(pair[1] * 10000) } : null);   // 萬 → TWD

// Layout pieces whose size the layout computes from the room (AD-061 D15 (d), sizeMode room).
// A room-mode piece whose chosen variant has its own size (e.g. 六人餐桌 180×90) uses that size; a variant without a size
// (a colourway) keeps the size the rule computed from the room (3D review of AD-062; AD-045 8.2).
const ROOM_RULE = { sofa: 'living.sofa', dtable: 'dining.table', desk: 'study.desk', counter: 'kitchen.counter', upper: 'kitchen.upper',
  island: 'kitchen.island', shower: 'bath.shower' };
// The only homeowner-resizable piece today (edit-furniture-catalog.js RESIZE.rug, user decision 2026-12-02).
const RANGE = { rug: { w: { min_mm: 1200, max_mm: 3500, step_mm: 100 }, d: { min_mm: 1200, max_mm: 3500, step_mm: 100 }, h: null } };
// Pieces that only change size by switching variants (the bed; the vanity's three widths).
// (3D review: `variants` means a drag snaps to a variant's size; only the bed does that. The vanity is fixed per variant.)
const VARIANTS = new Set(['bed']);
// Pieces layout.js draws that are not in PIECES (AD-061 review): dining chairs, kitchen upper cabinets, the pendant light.
const EXTRA_PIECES = {
  dchair: { label: '餐椅', movable: true, removable: true, size: [0.44, 0.46] },
  upper: { label: '吊櫃', fixed: true },
  pendant: { label: '吊燈', removable: false },
};

export async function loadLegacyCatalog(repo) {
  const read = (p) => readFileSync(join(repo, p), 'utf8');
  const lib = (p) => import(pathToFileURL(join(repo, p)).href);
  const window = {};
  vm.runInContext(read('catalog/legacy/baseline/catalog.js'), vm.createContext({ window, console: { assert() {}, log() {} } }));
  const cat = window.HB_CATALOG;
  const measured = JSON.parse(read('catalog/legacy/baseline/library.json')).items;
  const modelNames = JSON.parse(read('catalog/model-style-names.json'));
  // AD-065: the system pieces as the product draws them (catalog/measured-pieces.json), whole millimetres per variant
  // AD-069: sizes are in the catalogue frame (front +z, w = front width); a file in the old layout frame is refused.
  const measuredPiecesFile = existsSync(join(repo, 'catalog/measured-pieces.json')) ? JSON.parse(read('catalog/measured-pieces.json')) : null;
  if (measuredPiecesFile && measuredPiecesFile.schema !== 'measured-pieces/2') {
    throw new Error(`catalog/measured-pieces.json is ${measuredPiecesFile.schema}; the import needs measured-pieces/2 (catalogue frame, AD-069)`);
  }
  const measuredPieces = new Map((measuredPiecesFile?.pieces ?? []).map((x) => [x.id, x]));
  // AD-070: room-sized pieces have no catalogue footprint, but their height and mounting height are fixed.
  const roomSized = new Map((measuredPiecesFile?.roomSized ?? []).map((x) => [x.id, x]));
  // AD-069: layout.js sizes are in its own frame; catalogue-frame.js is the one conversion.
  const { catalogueFootprint, placementFromLayout } = await lib('prototype/fast-route/lib/catalog-frame.js');
  const fc = await lib('prototype/fast-route/lib/edit-furniture-catalog.js');
  const sl = await lib('prototype/fast-route/lib/style-library.js');
  const { roomLayout } = await lib('prototype/fast-route/lib/layout.js');
  const PIECES = fc.piecesFor('客廳');
  const spacesWith = (key) => SPACES.filter((space) => {
    const g = roomLayout({ w: 5, d: 4.2, h: 2.8, space }).layout;
    return Boolean(g[key]) || (g.fixtures ?? []).some((f) => String(f.key).split(':')[0] === key || f.t === key);
  });

  const notes = [];   // { level: 'cannot' | 'missing' | 'derived' | 'decided', what, detail }
  const note = (level, what, detail) => notes.push({ level, what, detail });

  /* ---------- licences and assets ---------- */
  const licences = {
    'project-owned': { id: 'project-owned', name: '專案自製（程式產生）', url: 'about:project-owned', attribution: 0 },
    'self-made-illustrative': { id: 'self-made-illustrative', name: '自製示意（示意用、自製）', url: 'about:self-made-illustrative', attribution: 0 },
    'CC0-1.0': { id: 'CC0-1.0', name: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/', attribution: 0 },
    'CC-BY-4.0': { id: 'CC-BY-4.0', name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/', attribution: 1 },
  };
  const credits = read('docs/proposal/product-design/prototype/models/CREDITS.md');
  const creditOf = new Map();
  let section = '';
  for (const line of credits.split('\n')) {
    if (line.startsWith('## ')) section = line;
    const m = line.match(/^\| `([^`]+)` \|(.*)\|\s*$/);
    if (!m) continue;
    const cols = m[2].split('|').map((s) => s.trim());
    const link = cols[0].match(/\[([^\]]+)\]\(([^)]+)\)/);
    const lic = /CC BY 4\.0/.test(cols.at(-1)) ? 'CC-BY-4.0' : /CC0/.test(cols.at(-1)) || /CC0/.test(section) ? 'CC0-1.0' : null;
    creditOf.set(m[1], { title: link?.[1] ?? cols[0], sourceUrl: link?.[2] ?? null, author: cols[1] ?? null, licence: lic });
  }
  const sourceOf = (url) => {
    const ph = url?.match(/polyhaven\.com\/a\/([A-Za-z0-9_]+)/);
    if (ph) return { source: 'polyhaven', sourceId: ph[1] };
    if (url) return { source: new URL(url).hostname.replace(/^www\./, ''), sourceId: url };
    return { source: 'project', sourceId: null };
  };
  const fileHash = (path) => (existsSync(path) ? { sha256: createHash('sha256').update(readFileSync(path)).digest('hex'), bytes: readFileSync(path).length } : null);
  const assets = {};
  for (const [model, it] of Object.entries(measured)) {
    const c = creditOf.get(it.file);
    if (!c?.licence) note('cannot', `asset ${model}`, `${it.file} 在 CREDITS.md 找不到授權`);
    const m = cat.MODELS[model] ?? {};
    const sourcePath = join(repo, 'docs/proposal/product-design/prototype/models', it.file);
    const file = fileHash(sourcePath);
    if (!file) note('missing', `asset:${model}`, `模型檔 ${it.file} 不在 repo`);
    assets[`asset:${model}`] = { id: `asset:${model}`, kind: 'model', name: c?.title ?? model, file: it.file, sourcePath, ...file,
      transform: { rotY: m.rotY ?? 0, scale: m.scale ?? 1 }, fit: { maxW_mm: m.maxW ? mm(m.maxW) : null, maxH_mm: m.maxH ? mm(m.maxH) : null },   // same keys as catalog/measured-assets.json
      tint: m.tint ?? null, placeOn: m.at ?? null,
      bbox: { w: mm(it.sx), d: mm(it.sz), h: mm(it.sy) }, bboxSource: 'measured-normalised',
      licence: c?.licence ?? null, author: c?.author ?? null, sourceUrl: c?.sourceUrl ?? null, ...sourceOf(c?.sourceUrl),
      reviewState: 'approved', inUse: true };
  }
  const PROC_SIZE = { blockSofa: { w: 2140, d: 900, h: 660 }, cloudSofa: { w: 2200, d: 1000, h: 850 } };   // 3D measured (AD-045 review)
  for (const [model, m] of Object.entries(cat.MODELS)) {
    if (!String(m.file).startsWith('proc:') || assets[`asset:${model}`]) continue;
    assets[`asset:${model}`] = { id: `asset:${model}`, kind: 'procedural', name: model, file: null, transform: { rotY: 0, scale: 1 }, fit: { maxW_mm: null, maxH_mm: null },
      tint: m.tint ?? null, placeOn: null, bbox: PROC_SIZE[model] ?? null, bboxSource: PROC_SIZE[model] ? 'measured-normalised' : null,
      licence: 'project-owned', source: 'project', sourceId: `proc:${m.file.slice(5)}`, reviewState: 'approved', inUse: true };
    if (!PROC_SIZE[model]) note('missing', `asset:${model}`, '程式產生的模型，沒有量測尺寸');
  }

  /* ---------- styles and looks ---------- */
  const PARTS = sl.STYLE_PARTS;
  const finishId = (list, o) => `${list}/${o.n}`;
  const codeOf = Object.fromEntries(Object.entries(cat).filter(([k, v]) => /^[A-Z]{2}$/.test(k) && typeof v === 'string').map(([k, v]) => [v, k]));
  const styleId = (name) => `style:${codeOf[name] ?? name}`;
  const libId = (k) => (k ? `lib:${k}` : null);
  const styles = {}, looks = {};
  for (const [name, st] of Object.entries(cat.STYLES)) {
    const id = styleId(name);
    if (!codeOf[name]) note('derived', `style ${name}`, '沒有兩碼代號，用名稱當 id');
    styles[id] = { id, name, legacyName: name, data: {
      axes: { warmth: st.x[0], ornament: st.x[1], ...(st.x[2] !== undefined ? { third: st.x[2] } : {}) }, note: st.note ?? null,
      defaults: { parts: sl.styleDefaults(cat, name), furniture: Object.fromEntries(Object.entries(st.furn ?? {}).map(([slot, k]) => [slot, libId(k)])),
        tableColor: st.table ?? null }, deco: st.deco ?? null, plant: st.plant ?? null } };
  }
  cat.LOOKS.forEach((lk, index) => {
    const id = `look:${codeOf[lk.style] ?? lk.style}/${lk.name}`;
    const picks = {};
    for (const part of Object.keys(PARTS)) if (Number.isInteger(lk[part])) picks[part] = finishId(part, cat[PARTS[part]][lk[part]]);
    looks[id] = { id, style: styleId(lk.style), name: lk.name, data: { picks, light: lk.light ?? null,
      camera: index % 3,   // was LOOK_CAMS[i % 3]; stored so reordering looks never changes a thumbnail (API v2.2)
      furniture: Object.fromEntries(Object.entries(lk.furn ?? {}).map(([slot, k]) => [slot, libId(k)])), legacy: { style: lk.style, name: lk.name } } };
  });

  /* ---------- finishes ---------- */
  const finishes = {};
  const aliases = [];
  const hex = (c) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : null);
  const APPLIES = { floor: ['floor'], wall: ['wall'], sofa: ['sofa.upholstery'], rug: ['rug'], curtain: ['curtain'], lamp: ['pendant'],
    ceiling: ['ceiling'], door: ['cabinet.door'], top: ['cabinet.top'], handle: ['cabinet.handle'] };
  const SURFACE_TARGET = { floor: 'floor', wall: 'wall:north', sofa: 'sofa', rug: 'rug', curtain: 'curtain', lamp: 'lamp', ceiling: 'ceiling', door: 'cabinet:door', top: 'cabinet:top', handle: 'cabinet:handle' };
  for (const [list, target] of Object.entries(SURFACE_TARGET)) {
    const options = list === 'curtain' ? cat.CURTAINS.map((o) => ({ id: `curtain/${o.n}`, name: o.n, color: o.c, tier: o.p, tex: o.tex ?? null, styles: o.s ?? [], tags: o.tags ?? [] })) : sl.surfaceOptions(cat, target);
    for (const o of options) {
      if (o.color && !hex(o.color)) note('missing', `finish ${o.id}`, `顏色 ${o.color} 不是 #rrggbb，存成 null`);
      finishes[o.id] = { id: o.id, name: o.name, appliesTo: APPLIES[list], color: hex(o.color), texture: o.tex ? { id: o.tex, repeat: o.rep ?? null } : null,
        model: o.model ? `asset:${o.model}` : null, styles: (o.styles ?? []).map(styleId), tags: o.tags ?? [],
        price: { currency: 'TWD', illustrative: true, kind: 'tier', tier: o.tier ?? null }, data: { fabric: o.fabric ?? null, source: 'catalog.js' } };
      if (o.model && !assets[`asset:${o.model}`]) note('cannot', `finish ${o.id}`, `模型 ${o.model} 不在 library.json`);
    }
  }
  for (const [target, f] of Object.entries(fc.FINISHES)) for (const o of f.options) {
    if (o.id === 'style') continue;
    const id = `phase1/${target}/${o.id}`;
    finishes[id] = { id, name: o.name, appliesTo: [target === 'cabinet' ? 'cabinet.door' : target], color: hex(o.look?.[target] ?? o.look?.cabinet),
      texture: null, model: null, styles: [], tags: [], price: { currency: 'TWD', illustrative: true, kind: 'estimate-item', item: f.cost }, data: { look: o.look, source: 'edit-furniture-catalog.js FINISHES' } };
    aliases.push({ scope: `materials.${target}`, legacy: o.id, kind: 'finish', target: id });
  }
  const pieceMaterials = new Map();
  for (const [key, p] of SPACES.flatMap((space) => Object.entries(fc.piecesFor(space)))) for (const m of p.materials ?? []) {
    const id = `piece/${key}/${m.id}`;
    if (finishes[id]) continue;
    finishes[id] = { id, name: m.name, appliesTo: [`piece.${key}`], color: hex(m.color), texture: null, model: null, styles: [], tags: [],
      price: m.delta ? { currency: 'TWD', illustrative: true, kind: 'delta', range: wan(m.delta) } : { currency: 'TWD', illustrative: true, kind: 'included' },
      data: { fabric: m.fabric ?? null, source: 'edit-furniture-catalog.js PIECES' } };
    aliases.push({ scope: `materials.${key}`, legacy: m.id, kind: 'finish', target: id });
    pieceMaterials.set(key, [...(pieceMaterials.get(key) ?? []), id]);
  }

  /* ---------- items ---------- */
  const items = {};
  const SLOT_CATEGORY = { table: 'table', chair: 'chair', side: 'cabinet', plant: 'plant', accent: 'decor', screen: 'decor', sofa: 'sofa', lamp: 'lamp' };
  const ROOMS_BY_SLOT = { table: ['客廳', '書房'], chair: ['客廳', '臥室', '書房'], side: SPACES.filter((s) => s !== '衛浴'), plant: SPACES, accent: SPACES.filter((s) => s !== '衛浴'), screen: ['客廳', '臥室', '書房'], sofa: ['客廳'], lamp: SPACES };
  const WALL_BY_SLOT = { side: 'prefer', screen: 'none', table: 'none', chair: 'none', plant: 'none', accent: 'none', sofa: 'prefer', lamp: 'ceiling' };
  const PIECE_WALL = { sofa: 'prefer', chair: 'none', table: 'none', rug: 'none', sideboard: 'require', lamp: 'none', sidetable: 'none', plant: 'none', bed: 'prefer',
    nightA: 'none', nightB: 'none', dtable: 'none', desk: 'prefer', counter: 'require', fridge: 'require', island: 'none', vanity: 'require', toilet: 'require', shower: 'require',
    dchair: 'none', upper: 'mounted', pendant: 'ceiling' };
  const TALL = new Set(['tallCab', 'cnCabinet', 'wornShelf', 'steelShelf', 'dispShelf', 'lightShelf']);
  const variant0 = (name, size, sizeSource, asset = null) => ({ index: 0, name, size, sizeSource, asset, price: null });
  // PO decision 2026-12-02 (AD-062-judgment-proposals.md part 1): the slot-derived rooms and walls are approved as they
  // are, with these adjustments; small decorations price at tier 1. Prices stay illustrative.
  const ROOM_EDITS = {
    console: { only: ['客廳', '餐廳'] }, cnConsole: { only: ['客廳', '餐廳'] },   // entrance pieces; there is no 玄關 room
    cnCabinet: { drop: ['廚房'] }, bust: { drop: ['廚房'] },                    // display pieces stay out of the kitchen
    bigPlant: { drop: ['衛浴'] }, planterBox: { drop: ['衛浴'] },               // too big or damp-sensitive for a bathroom
    cnStool: { add: ['餐廳'] }, paintChair: { add: ['餐廳'] }, woodChair: { add: ['餐廳'] },   // can serve as dining chairs
  };
  const roomsFor = (f) => {
    const base = ROOMS_BY_SLOT[f.slot] ?? SPACES, e = ROOM_EDITS[f.k];
    if (!e) return base;
    const set = new Set(e.only ?? base);
    for (const s of e.drop ?? []) set.delete(s);
    for (const s of e.add ?? []) set.add(s);
    return SPACES.filter((s) => set.has(s));
  };
  // PO decision 2026-12-02 (AD-054): these are drawer cabinets (76 cm front access). Door cabinets stay unclassified.
  const PLACEMENT_CATEGORY = { drawer: 'drawer-cabinet', commode: 'drawer-cabinet', drawerCab: 'drawer-cabinet' };
  const tierFor = (f) => (TALL.has(f.k) ? 3 : f.slot === 'accent' || f.k === 'succulent' ? 1 : 2);
  for (const f of Object.values(cat.FURN)) {
    const a = assets[`asset:${f.k}`];
    if (!a) { note('cannot', `lib:${f.k}`, '沒有 3D 模型'); continue; }
    items[`lib:${f.k}`] = { id: `lib:${f.k}`, kind: 'furniture', name: f.n, category: SLOT_CATEGORY[f.slot] ?? 'decor',
      rooms: roomsFor(f), roomsSource: 'stated',
      wall: TALL.has(f.k) ? 'require' : cat.MODELS[f.k]?.at === 'table' ? 'on-surface' : WALL_BY_SLOT[f.slot] ?? 'none', wallSource: 'stated',
      styles: f.s.map(styleId), tags: f.tags ?? [], asset: a.id, sizeMode: 'fixed', resize: null,
      price: { currency: 'TWD', illustrative: true, kind: 'tier', tier: tierFor(f) },
      variants: [variant0(f.n, a.bbox, 'measured', null)], finishes: [], data: { slot: f.slot, source: 'catalog.js FURN' },
      placementCategory: PLACEMENT_CATEGORY[f.k] ?? null };
    note('decided', `lib:${f.k}`, 'PO 2026-12-02 核准房間、靠牆、價格等級（AD-062-judgment-proposals.md 第一部分）；價格是示意');
    if (PLACEMENT_CATEGORY[f.k]) note('decided', `lib:${f.k}`, `擺位分類 ${PLACEMENT_CATEGORY[f.k]}，櫃前通行 76 cm（PO 2026-12-02，AD-054）`);
  }
  for (const [k, it] of Object.entries(measured).filter(([k]) => !items[`lib:${k}`])) {
    const usedBy = Object.values(finishes).filter((f) => f.model === `asset:${k}`).map((f) => f.id);
    // A style is named independently of the number, order or names of its available finishes.
    const name = modelNames[k];
    if (typeof name !== 'string' || !name.trim()) throw new Error(`Missing independent style name for model:${k}`);
    items[`model:${k}`] = { id: `model:${k}`, kind: 'part-model', name, category: it.slot === 'sofa' ? 'sofa' : it.slot === 'lamp' ? 'lamp' : it.slot ?? 'decor',
      rooms: it.slot === 'sofa' ? ['客廳'] : SPACES, roomsSource: 'derived', wall: it.slot === 'lamp' ? 'ceiling' : 'prefer', wallSource: 'derived',
      styles: [], tags: [], asset: `asset:${k}`, sizeMode: 'fixed', resize: null, price: { currency: 'TWD', illustrative: true, kind: 'included' },
      variants: [variant0(name, assets[`asset:${k}`].bbox, 'measured')], finishes: [], data: { usedByFinishes: usedBy, source: 'library.json (style-part model)' } };
    if (!usedBy.length) note('missing', `model:${k}`, '沒有任何材質或品項用到這個模型');
  }
  for (const [k, a] of Object.entries(fc.ADDABLE)) {
    const id = `addable:${k}`;
    assets[`asset:addable-${k}`] = { id: `asset:addable-${k}`, kind: 'procedural', name: a.label, file: null, transform: { rotY: 0, scale: 1 }, fit: { maxW_mm: null, maxH_mm: null },
      tint: null, placeOn: null, bbox: null, bboxSource: null, licence: 'project-owned', source: 'project', sourceId: `addable:${k}`, reviewState: 'approved', inUse: true };
    const size = { w: mm(a.size[0]), d: mm(a.size[1]), h: mm(a.h) };
    items[id] = { id, kind: 'addable', name: a.label, category: k === 'bookshelf' ? 'cabinet' : k === 'armchair' ? 'chair' : k === 'sidetable' ? 'table' : k,
      rooms: SPACES, roomsSource: 'stated', wall: a.tall ? 'require' : 'none', wallSource: a.tall ? 'stated' : 'derived',
      // PO decision 2026-12-02: drawn by code, no per-style look, so it fits every style. Written explicitly: linked to all
      // styles (a style filter finds it with the ordinary join) and marked allStyles, so publishing a new style links it too.
      // An empty style list would read as "not tagged yet", not "all".
      styles: Object.keys(styles), tags: [], asset: `asset:addable-${k}`, sizeMode: 'fixed', resize: null,
      price: { currency: 'TWD', illustrative: true, kind: 'delta', range: wan(a.delta), estimateItem: a.cost },
      variants: [variant0(a.label, size, 'stated')], finishes: [], data: { source: 'edit-furniture-catalog.js ADDABLE', allStyles: true } };
    aliases.push({ scope: 'added.item', legacy: k, kind: 'item', target: id });
    note('decided', id, '通用：適用全部風格（PO 2026-12-02）。連到全部風格，並標 data.allStyles = true');
  }
  // Default-room footprint of a layout piece (5 × 4.2 m living room or the space that has it), for fixed pieces only.
  const footprint = (key) => {
    for (const space of SPACES) {
      const g = roomLayout({ w: 5, d: 4.2, h: 2.8, space }).layout;
      const p = g[key] ?? (g.fixtures ?? []).find((f) => String(f.key).split(':')[0] === key || f.t === key);
      if (p?.sx && p?.sz) {
        const { size } = placementFromLayout(key, p);
        return { w: mm(size.w), d: mm(size.d), h: Number.isFinite(p.h) ? mm(p.h) : null };
      }
    }
    return null;
  };
  const pieceEntries = [...Object.entries(PIECES), ...Object.entries(EXTRA_PIECES)];
  // A homeowner-resizable piece needs an asset that may stretch: the rug is drawn by code (3D review of AD-062).
  for (const key of Object.keys(RANGE)) {
    assets[`asset:piece-${key}`] = { id: `asset:piece-${key}`, kind: 'procedural', name: PIECES[key]?.label ?? key, file: null, transform: { rotY: 0, scale: 1 },
      fit: { maxW_mm: null, maxH_mm: null }, tint: null, placeOn: null, bbox: null, bboxSource: null, licence: 'project-owned', source: 'project',
      sourceId: `piece:${key}`, reviewState: 'approved', inUse: true };
  }
  for (const [key, p] of pieceEntries) {
    const sizeMode = RANGE[key] ? 'range' : ROOM_RULE[key] ? 'room' : VARIANTS.has(key) ? 'variants' : 'fixed';
    const resize = RANGE[key] ?? (ROOM_RULE[key] ? { rule: ROOM_RULE[key], variantSizeWins: true } : null);
    let variants = (p.variants ?? []).map((v, i) => ({ index: i, name: v.name, size: null, sizeSource: null, asset: null,
      price: v.delta ? { currency: 'TWD', illustrative: true, kind: 'delta', range: wan(v.delta) } : null,
      // v.size is [along x, along z] in the layout frame; v.depth is already front-to-back depth.
      partial: v.size ? catalogueFootprint(key, { w: mm(v.size[0]), d: mm(v.size[1]) }) : v.depth ? { d: mm(v.depth) } : null }));
    if (!variants.length) variants = [{ index: 0, name: p.label, size: null, sizeSource: null, asset: null, price: null, partial: p.size ? catalogueFootprint(key, { w: mm(p.size[0]), d: mm(p.size[1]) }) : null }];
    const drawn = measuredPieces.get(`piece:${key}`);
    // Match each variant by index AND name (AD-065 review): a reordered or renamed variant is reported, never given
    // another variant's size.
    const mountedAt = new Set();
    let roomHeight = null;
    if (drawn && (sizeMode === 'fixed' || sizeMode === 'variants')) for (const v of variants) {
      const m = drawn.variants.find((x) => (x.idx ?? x.index) === v.index);
      if (!m) note('missing', `piece:${key}`, `measured-pieces.json 沒有第 ${v.index} 款（${v.name}）`);
      else if (m.name !== undefined && m.name !== v.name) note('missing', `piece:${key}`, `measured-pieces.json 第 ${v.index} 款叫「${m.name}」，型錄是「${v.name}」，尺寸沒有採用`);
      else {
        v.size = { w: m.w_mm, d: m.d_mm, h: m.h_mm }; v.sizeSource = 'measured';
        mountedAt.add(Number.isFinite(m.mountedAt_mm) ? m.mountedAt_mm : 0);   // 0 = stands on the floor
      }
    }
    if (mountedAt.size > 1) note('missing', `piece:${key}`, `各款掛牆高度不同（${[...mountedAt].join('、')} mm），還沒有存放方式`);
    if (drawn?.decision) note('decided', `piece:${key}`, `尺寸依 AD-065 量測，PO 決定：${drawn.decision.rule}`);
    if (sizeMode === 'fixed' && variants.some((v) => !v.size)) {
      const fp = footprint(key);
      for (const v of variants) {
        const base = { ...(fp ?? {}), ...(v.partial ?? {}) };
        if (base.w && base.d && base.h) { v.size = base; v.sizeSource = 'derived'; }
      }
      if (variants.some((v) => !v.size)) note('missing', `piece:${key}`, `固定尺寸的系統家具缺${fp?.w ? '高度' : '寬深高'}（layout.js 只有平面外框${fp?.w ? `：${fp.w}×${fp.d} mm` : ''}），款式尺寸先存 null，要 3D 補`);
    } else if (sizeMode === 'variants' && variants.some((v) => !v.size)) {
      note('missing', `piece:${key}`, `只能換款的品項，款式的寬深已知（${variants.map((v) => v.partial ? `${v.name} ${v.partial.w ?? '?'}×${v.partial.d ?? '?'}` : v.name).join('、')}），高度不知道，款式尺寸先存 null，要 3D 補`);
    } else if (sizeMode === 'room') {
      note('decided', `piece:${key}`, `size_mode room（${ROOM_RULE[key]}）：尺寸由 layout 依房間算，擺放時凍結`);
      const m = roomSized.get(`piece:${key}`);
      if (!m) note('missing', `piece:${key}`, '依房間算尺寸的家具沒有量測高度（measured-pieces.json roomSized）');
      else {
        // Stored on the item (a variant's size is all three dimensions or none): height of the body, accessories excluded.
        roomHeight = { heightMm: m.h_mm, ...(m.mountedAt_mm > 0 && { mountedAtMm: m.mountedAt_mm }),
          ...(m.perLook && { heightPerLookMm: Object.fromEntries(Object.entries(m.perLook).map(([look, v]) => [look, v.h_mm])) }) };
        note('decided', `piece:${key}`, `高度依 AD-070 量測：${m.h_mm} mm${m.mountedAt_mm > 0 ? `，離地 ${m.mountedAt_mm} mm` : ''}`);
      }
    }
    items[`piece:${key}`] = { id: `piece:${key}`, kind: 'layout-piece', name: p.label, category: key,
      rooms: key === 'island' ? ['廚房'] : spacesWith(key), roomsSource: key === 'island' ? 'stated' : 'derived', wall: PIECE_WALL[key] ?? 'none', wallSource: 'derived',
      styles: [], tags: [], asset: sizeMode === 'range' ? `asset:piece-${key}` : null, sizeMode, resize,
      price: p.cut ? { currency: 'TWD', illustrative: true, kind: 'removal-credit', range: wan(p.cut), estimateItem: p.cost } : { currency: 'TWD', illustrative: true, kind: 'included' },
      variants, finishes: pieceMaterials.get(key) ?? [],
      data: { movable: Boolean(p.movable), removable: Boolean(p.removable), fixed: Boolean(p.fixed),
        ...(mountedAt.size === 1 && [...mountedAt][0] > 0 && { mountedAtMm: [...mountedAt][0] }),
        ...roomHeight,   // wall-hung: underside above the floor (AD-065)
        source: EXTRA_PIECES[key] ? 'layout.js (AD-061 review)' : 'edit-furniture-catalog.js PIECES' } };
    if (!items[`piece:${key}`].rooms.length) note('missing', `piece:${key}`, '在 5 × 4.2 公尺的預設配置裡沒有出現，可放的房間要人工寫');
    if (key === 'island') note('decided', 'piece:island', '可放的房間：只放廚房（PO 2026-12-02）');
  }
  note('derived', 'piece:*', '系統家具的靠牆方式由 AD-045 試算的對照表推算；可放的房間取自 layout.js 的 5 × 4.2 m 預設配置');

  /* ---------- catalogue-level settings (API v2.2 CatalogDocument) ---------- */
  const settings = {
    tagGroups: cat.TAG_GROUPS,
    clashes: cat.CLASH.map(([pa, na, pb, nb]) => ({ a: { part: pa, finishName: na }, b: { part: pb, finishName: nb } })),
    priceTiers: Object.fromEntries(Object.entries(cat.COST).map(([part, tiers]) => [part, tiers.map((v) => Math.round(v * 10000))])),
    parts: cat.PARTS.map((p) => ({ key: p.k, name: p.n })),
    slots: Object.entries(cat.SLOT_N).map(([key, name]) => ({ key, name })),
  };

  /* ---------- the legacy ids that saved projects, AI prompts and e2e use (AD-045 §5) ---------- */
  const legacyIds = [
    ...Object.values(cat.FURN).map((f) => ['added.item', `lib:${f.k}`]),
    ...Object.keys(fc.ADDABLE).map((k) => ['added.item', k, `addable:${k}`]),
    ...Object.values(finishes).filter((f) => f.data.source === 'catalog.js').map((f) => ['materials.*', f.id]),
    ...Object.entries(fc.FINISHES).flatMap(([t, f]) => f.options.filter((o) => o.id !== 'style').map((o) => [`materials.${t}`, o.id])),
    ...SPACES.flatMap((space) => Object.entries(fc.piecesFor(space)).flatMap(([key, p]) => (p.materials ?? []).map((m) => [`materials.${key}`, m.id]))),
    ['materials.wall:west', 'color/#c9d3c3'],
  ];

  return { licences, assets, styles, looks, finishes, items, aliases, settings, legacyIds, notes };
}
