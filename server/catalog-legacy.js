// AD-073: the transitional catalog.js (window.HB_CATALOG) and library.json, generated from the furniture catalogue.
// Until the page reads GET /api/catalog-document (AD-075) these two files are build outputs, not sources: CI, builds
// and previews generate them from the test catalogue (catalog/fixtures/catalog.sql), and a publish regenerates them
// from the master. Neither is in git.
//
// Everything the team edits comes from the catalogue's columns: names, colours, price tiers, textures, models, styles,
// tags, model normalisation, style defaults, looks and their pieces, tag groups, clashes, price tiers, parts, slots.
// Two settings hold what the columns do not (scripts/catalog/legacy-settings.mjs): legacyCatalog (order and page-only
// fields) and libraryAtlas (3D's bake, checked against library-thumbs.webp by hash). Rows added after the switch that
// legacyCatalog does not list are appended by the revision that first published them, then id, so no index (looks,
// style defaults, saved projects) ever moves, not even across several publishes. Hidden and discontinued rows stay: old projects refer to them by index.
// The page's functions (designX, lookX, axesOf, lookItems, the checks) are copied unchanged from the file as it was,
// in catalog/legacy/catalog.template.js.
import { namedLibraryItems } from './catalog-model-names.js';
import { assetModule, renderAssetRecords } from './catalog-asset-records.js';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { byFirstRevision, firstRevisions } from './catalog-order.js';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const LEGACY_FILES = {
  catalogJs: 'docs/proposal/product-design/prototype/catalog.js',
  records: 'prototype/fast-route/lib/asset-records.generated.js',
  studioRecords: 'docs/proposal/product-design/prototype/asset-records.generated.js',
  libraryJson: 'prototype/fast-route/assets/library/library.json',
};
// Where a built site (scripts/build-site.sh) keeps the same two files.
const DIST_FILES = { records: 'dist/fast-route/lib/asset-records.generated.js', studioRecords: 'dist/style-studio/prototype/asset-records.generated.js', catalogJs: 'dist/style-studio/prototype/catalog.js', libraryJson: 'dist/fast-route/assets/library/library.json' };
const TEMPLATE = join(REPO, 'catalog/legacy/catalog.template.js');
const ATLAS_DIR = join(REPO, 'prototype/fast-route/assets/library');
const LIST_NAMES = { floor: 'FLOORS', wall: 'WALLS', sofa: 'SOFAS', rug: 'RUGS', curtain: 'CURTAINS', lamp: 'LAMPS' };
const PART_DEFAULT = { wall: 'wall:north' };   // a style's default wall paint is the north wall's

const json = (text) => (text == null ? null : JSON.parse(text));
const lit = (v) => JSON.stringify(v);
const byId = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
/**
 * `known` in its order (only those that exist), then the rest by the revision that first published them, then id.
 * `prefix` turns a key into its row id (e.g. 'lib:' + key) for the revision log.
 */
const orderedBy = (db) => (table, known, all, prefix = '') => {
  const set = new Set(all);
  const kept = known.filter((k) => set.has(k));
  const seen = new Set(kept);
  const later = byFirstRevision(firstRevisions(db, table));
  return [...kept, ...all.filter((k) => !seen.has(k)).sort((a, b) => later(prefix + a, prefix + b))];
};

function settings(db) {
  const s = Object.fromEntries(db.prepare('SELECT key, value_json FROM catalog_setting').all().map((r) => [r.key, json(r.value_json)]));
  for (const key of ['legacyCatalog', 'libraryAtlas', 'tagGroups', 'clashes', 'priceTiers', 'parts', 'slots']) {
    if (!s[key]) throw new Error(`catalog_setting ${key} is missing (legacyCatalog and libraryAtlas: scripts/catalog/legacy-settings.mjs)`);
  }
  return s;
}

/** The data of HB_CATALOG, as plain values (no functions). */
export function legacyCatalogData(db) {
  const s = settings(db);
  const L = s.legacyCatalog;
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const ordered = orderedBy(db);

  const styleRows = new Map(all('SELECT * FROM style').map((r) => [r.id, r]));
  const codes = ordered('style', L.styles.map((c) => `style:${c}`), [...styleRows.keys()]).map((id) => id.slice('style:'.length));
  const nameOf = (styleId) => { const r = styleRows.get(styleId); return r.legacy_name ?? r.name; };
  const strip = (id, prefix) => (id == null ? null : id.startsWith(prefix) ? id.slice(prefix.length) : id);

  // Options of the six style parts (FLOORS … LAMPS).
  const finishes = new Map(all('SELECT * FROM finish').map((r) => [r.id, r]));
  const lists = {}, indexOf = {};
  for (const { key } of s.parts) {
    if (!LIST_NAMES[key]) throw new Error(`part ${key} has no list in catalog.js`);
    const ids = ordered('finish', L.parts[key]?.options ?? [], [...finishes.keys()].filter((id) => id.startsWith(`${key}/`)));
    indexOf[key] = new Map(ids.map((id, i) => [id, i]));
    lists[key] = ids.map((id) => {
      const f = finishes.get(id), data = json(f.data_json) ?? {}, price = json(f.price_json) ?? {};
      return {
        n: f.name, c: f.color, p: price.tier,
        ...(data.texture && { tex: data.texture.id, ...(data.texture.repeat != null && { rep: data.texture.repeat }) }),
        ...L.optionExtras?.[id],
        ...(f.model_asset_id && { m: strip(f.model_asset_id, 'asset:') }),
        ...(data.fabric && { fab: data.fabric }),
        s: (data.styles ?? []).map(nameOf), tags: data.tags ?? [],
      };
    });
  }
  const pick = (part, finishId) => {
    const i = indexOf[part].get(finishId);
    if (i === undefined) throw new Error(`${finishId} is not a ${part} option`);
    return i;
  };

  // MODELS: library models (file and slot from 3D's bake) and models drawn in code (file proc:<name>).
  const atlas = s.libraryAtlas.items;
  const assets = new Map(all("SELECT * FROM asset WHERE id LIKE 'asset:%'").map((r) => [r.id.slice('asset:'.length), r]));
  const drawnInCode = [...assets].filter(([, a]) => a.kind === 'procedural' && a.source_id?.startsWith('proc:')).map(([k]) => k);
  const modelKeys = ordered('asset', Object.keys(L.models), [...Object.keys(atlas).filter((k) => assets.has(k)), ...drawnInCode], 'asset:');
  const MODELS = {};
  for (const k of modelKeys) {
    const a = assets.get(k);
    if (!a) throw new Error(`model ${k} has no asset:${k}`);
    const t = json(a.transform_json) ?? {}, fit = json(a.fit_json) ?? {}, tint = json(a.tint_json);
    MODELS[k] = {
      file: atlas[k]?.file ?? a.source_id, slot: atlas[k]?.slot ?? L.models[k]?.slot,
      ...(tint != null && { tint }), ...(a.place_on && { at: a.place_on }),
      ...(t.rotY && { rotY: t.rotY }),
      ...(fit.maxW_mm != null && { maxW: fit.maxW_mm / 1000 }), ...(fit.maxH_mm != null && { maxH: fit.maxH_mm / 1000 }),
      ...(t.scale != null && t.scale !== 1 && { scale: t.scale }),
    };
  }

  // Dressing pieces (FURN): the items that came from catalog.js, with their styles in the order they were written.
  const tagGroups = s.tagGroups;
  const tagRank = new Map(Object.values(tagGroups).flat().map((t, i) => [t, i]));
  const furnRows = new Map(all("SELECT * FROM item WHERE id LIKE 'lib:%'").map((r) => [r.id.slice('lib:'.length), r]));
  const itemStyles = new Map(), itemTags = new Map();
  for (const r of all('SELECT item_id, style_id FROM item_style')) (itemStyles.get(r.item_id) ?? itemStyles.set(r.item_id, []).get(r.item_id)).push(r.style_id.slice('style:'.length));
  for (const r of all('SELECT item_id, tag FROM item_tag')) (itemTags.get(r.item_id) ?? itemTags.set(r.item_id, []).get(r.item_id)).push(r.tag);
  const FURN = {};
  for (const k of ordered('item', Object.keys(L.furniture), [...furnRows.keys()], 'lib:')) {
    const r = furnRows.get(k), data = json(r.data_json) ?? {};
    const has = new Set(itemStyles.get(r.id) ?? []);
    const written = (L.furniture[k] ?? []).filter((c) => has.has(c));
    const styleCodes = [...written, ...[...has].filter((c) => !written.includes(c)).sort((a, b) => codes.indexOf(a) - codes.indexOf(b))];
    const tags = [...(itemTags.get(r.id) ?? [])].sort((a, b) => (tagRank.get(a) ?? 1e9) - (tagRank.get(b) ?? 1e9) || byId(a, b));
    FURN[k] = { k, slot: data.slot, n: r.name, s: styleCodes.map((c) => nameOf(`style:${c}`)), tags };
  }

  const STYLES = {};
  for (const code of codes) {
    const r = styleRows.get(`style:${code}`), data = json(r.data_json) ?? {}, d = data.defaults ?? {};
    const parts = Object.fromEntries(s.parts.map(({ key }) => [key, pick(key, d.parts?.[PART_DEFAULT[key] ?? key])]));
    STYLES[nameOf(r.id)] = {
      x: [data.axes.warmth, data.axes.ornament, ...(data.axes.third !== undefined ? [data.axes.third] : [])],
      ...parts, table: d.tableColor, deco: data.deco, plant: data.plant,
      furn: Object.fromEntries(Object.entries(d.furniture ?? {}).map(([slot, id]) => [slot, strip(id, 'lib:')])),
      note: data.note,
    };
  }

  const lookRows = new Map(all('SELECT * FROM look').map((r) => [r.id, r]));
  const LOOKS = [], LOOK_FURN = {};
  const lookIds = ordered('look', L.looks, [...lookRows.keys()]);
  for (const id of lookIds) {
    const r = lookRows.get(id), data = json(r.data_json) ?? {};
    const style = nameOf(r.style_id);
    LOOKS.push({ style, name: r.name, ...Object.fromEntries(s.parts.map(({ key }) => [key, pick(key, data.picks[key])])), light: data.light });
    if (data.furniture && Object.keys(data.furniture).length) {
      LOOK_FURN[`${style}·${r.name}`] = Object.fromEntries(Object.entries(data.furniture).map(([slot, v]) => [slot, strip(v, 'lib:')]));
    }
  }

  return {
    codes: codes.map((c) => [c, nameOf(`style:${c}`)]), lists,
    PARTS: s.parts.map(({ key, name }) => ({ k: key, n: name, pin: L.parts[key]?.pin ?? [50, 50] })),
    CLASH: s.clashes.map(({ a, b }) => [a.part, a.finishName, b.part, b.finishName]),
    COST: Object.fromEntries(Object.entries(s.priceTiers).map(([part, tiers]) => [part, tiers.map((v) => v / 10000)])),
    MODELS, STYLES, TAG_GROUPS: tagGroups, FURN,
    SLOT_N: Object.fromEntries(s.slots.map(({ key, name }) => [key, name])),
    LOOKS, LOOK_FURN,
  };
}

/** catalog.js text. */
export function legacyCatalogJs(db, { template = readFileSync(TEMPLATE, 'utf8') } = {}) {
  const d = legacyCatalogData(db);
  const revision = db.prepare('SELECT revision, published_utc FROM catalog_revision ORDER BY revision DESC LIMIT 1').get();
  const out = [
    `// Catalogue r${revision.revision} (published ${revision.published_utc}).`,
    ...d.codes.map(([code, name]) => `const ${code} = ${lit(name)};`),
    ...d.PARTS.map((p) => `const ${LIST_NAMES[p.k]} = ${lit(d.lists[p.k])};`),
    `const PARTS = [${d.PARTS.map((p) => `{ k: ${lit(p.k)}, n: ${lit(p.n)}, list: ${LIST_NAMES[p.k]}, pin: ${lit(p.pin)} }`).join(', ')}];`,
    ...['CLASH', 'COST', 'MODELS', 'STYLES', 'TAG_GROUPS', 'FURN', 'SLOT_N', 'LOOKS', 'LOOK_FURN'].map((k) => `const ${k} = ${lit(d[k])};`),
  ];
  // Lists the template exports but the catalogue has no part for (a part was removed) stay defined, empty.
  for (const [key, name] of Object.entries(LIST_NAMES)) if (!d.PARTS.some((p) => p.k === key)) out.push(`const ${name} = [];`);
  if (!d.codes.length) throw new Error('the catalogue has no styles');
  return template.replace('/*@catalog-data@*/', () => out.join('\n'));
}

/** library.json text; refuses when library-thumbs.webp is not the atlas the metadata was baked with. */
export function libraryJson(db, { atlasDir = ATLAS_DIR } = {}) {
  const { atlasSha256, items, ...head } = settings(db).libraryAtlas;
  const actual = createHash('sha256').update(readFileSync(join(atlasDir, head.atlas))).digest('hex');
  if (actual !== atlasSha256) {
    throw new Error(`${head.atlas} (sha256 ${actual.slice(0, 12)}…) is not the atlas libraryAtlas was baked with (${atlasSha256.slice(0, 12)}…): bake again and update both together`);
  }
  return `${JSON.stringify({ ...head, items: namedLibraryItems(db, items) }, null, 1)}\n`;
}

const writeAtomic = (path, text) => {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;   // the rename is atomic; two writers never share a temporary file
  writeFileSync(tmp, text);
  renameSync(tmp, path);
};

/**
 * Write both files into the repo (and into dist/ when a built site is there). Both texts are made before either file
 * is written, so a failure leaves the old pair in place.
 */
export function writeLegacyFiles(db, { root = REPO, dist = true } = {}) {
  const baked = libraryJson(db);
  const records = renderAssetRecords(db, JSON.parse(baked));
  const texts = {
    catalogJs: legacyCatalogJs(db), libraryJson: baked,
    records: assetModule(records), studioRecords: assetModule({ models: records.models }),
  };
  const written = [];
  for (const [kind, rel] of Object.entries(LEGACY_FILES)) { writeAtomic(join(root, rel), texts[kind]); written.push(rel); }
  if (dist) {
    for (const [kind, rel] of Object.entries(DIST_FILES)) {
      const dir = dirname(join(root, rel));
      const marker = { libraryJson: 'library-thumbs.webp', records: 'room3d.js' }[kind] ?? 'index.html';
      if (!existsSync(join(dir, marker))) continue;
      writeAtomic(join(root, rel), texts[kind]);
      written.push(rel);
    }
  }
  return written;
}
