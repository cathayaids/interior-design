// AD-073: the public catalogue read API's documents (editor-openapi-v2.yaml v2.2: CatalogInfo, CatalogDocument),
// built from the furniture catalogue database. Read-only; the caller opens and closes the connection.
//
// Everything the team edits is served, including hidden and discontinued rows: old projects must still render them
// (the page hides them from pickers). Page constants (designX, lookX, axesOf, lookItems, AX_*, LOOK_LIGHT, LOOK_CAMS,
// the two-letter style shortcuts) stay in the front end and are not served.
// Model files and finish textures are served by GET /api/catalog-asset on the same host (server/catalog-asset.js). Their
// URLs are root paths, "/api/catalog-asset?model=<content-addressed name>" and
// "/api/catalog-asset?texture=<id>&map=diff|nor|rough", so they resolve the same against "/api/catalog-document" and
// "/api/catalog-document/". A deployment with trailing slashes (Vercel, trailingSlash: true) gets its own canonical
// form "/api/catalog-asset/?…" and no redirect; CATALOG_ASSET_PATH overrides.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const TEXTURES_DIR = fileURLToPath(new URL('../docs/proposal/product-design/prototype/textures/', import.meta.url));
export const TEXTURE_MAPS = ['diff', 'nor', 'rough'];
export const assetPath = (env = process.env) => env.CATALOG_ASSET_PATH?.trim() || (env.VERCEL === '1' ? '/api/catalog-asset/' : '/api/catalog-asset');
export const modelUrl = (file, env) => `${assetPath(env)}?model=${encodeURIComponent(file)}`;
export const textureUrl = (id, map, env) => `${assetPath(env)}?texture=${encodeURIComponent(id)}&map=${map}`;
const hasTexture = (id) => typeof id === 'string' && /^[a-z0-9_]+$/.test(id) && existsSync(`${TEXTURES_DIR}${id}/diff.webp`);

const rev = (n) => `r${n}`;
const json = (text) => (text == null ? null : JSON.parse(text));
/** variant.footprint_json { w_mm?, d_mm? } → { w?, d? } (AD-078). */
const footprintMm = ({ w_mm, d_mm }) => ({ ...(w_mm != null && { w: w_mm }), ...(d_mm != null && { d: d_mm }) });
const group = (rows, key, value) => {
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r[key])) map.set(r[key], []);
    map.get(r[key]).push(value(r));
  }
  return map;
};
const axis = (a) => (a ? { minMm: a.min_mm, maxMm: a.max_mm, stepMm: a.step_mm } : null);

/**
 * row key → the revision that first inserted the row (from the revision log). Rows written before the log existed, or
 * outside a publish, count as 0: they are older than anything published since. New rows sort by this, then by id, so
 * a row added later never moves in front of an existing one (editor-openapi-v2.yaml CatalogStyle.looks).
 */
export function firstRevisions(db, table) {
  const rows = db.prepare(`SELECT row_key, min(revision) AS revision FROM catalog_change WHERE tbl = ? AND op = 'insert' GROUP BY row_key`).all(table);
  return new Map(rows.map((r) => [r.row_key, r.revision ?? 0]));
}
/** Compare ids by first revision, then id. */
export const byFirstRevision = (first) => (a, b) => (first.get(a) ?? 0) - (first.get(b) ?? 0) || (a < b ? -1 : a > b ? 1 : 0);

/** { revision, publishedAt, schemaVersion } of the newest published revision, or null when there is none. */
export function catalogRevision(db) {
  const r = db.prepare('SELECT revision, published_utc FROM catalog_revision ORDER BY revision DESC LIMIT 1').get();
  if (!r) return null;
  return { revision: rev(r.revision), publishedAt: r.published_utc, schemaVersion: Object.values(db.prepare('PRAGMA user_version').get())[0] };
}

/** CatalogInfo: the current revision and how many rows of each kind. */
export function catalogInfo(db) {
  const head = catalogRevision(db);
  if (!head) return null;
  const count = (sql) => Object.values(db.prepare(sql).get())[0];
  return {
    revision: head.revision, publishedAt: head.publishedAt, schemaVersion: head.schemaVersion,
    counts: {
      items: count('SELECT count(*) FROM item'), variants: count('SELECT count(*) FROM variant'),
      finishes: count('SELECT count(*) FROM finish'), styles: count('SELECT count(*) FROM style'),
      looks: count('SELECT count(*) FROM look'),
      assets: count("SELECT count(*) FROM asset WHERE kind = 'procedural' OR (kind = 'model' AND file IS NOT NULL)"),
      aliases: count('SELECT count(*) FROM alias'),
    },
  };
}

/** CatalogDocument: the whole catalogue in one document. */
export function catalogDocument(db) {
  const head = catalogRevision(db);
  if (!head) return null;
  const all = (sql) => db.prepare(sql).all();
  const legacy = group(all('SELECT scope, legacy, target_kind, target_id FROM alias ORDER BY scope, legacy'), 'target_id', (r) => r.legacy);
  const rooms = group(all('SELECT item_id, space FROM item_room ORDER BY item_id, rowid'), 'item_id', (r) => r.space);
  const styles = group(all('SELECT item_id, style_id FROM item_style ORDER BY item_id, rowid'), 'item_id', (r) => r.style_id);
  const tags = group(all('SELECT item_id, tag FROM item_tag ORDER BY item_id, rowid'), 'item_id', (r) => r.tag);
  const itemFinishes = group(all('SELECT item_id, finish_id FROM item_finish ORDER BY item_id, finish_id'), 'item_id', (r) => r.finish_id);
  const variants = group(all('SELECT * FROM variant ORDER BY item_id, idx'), 'item_id', (v) => ({
    index: v.idx, name: v.name, sizeMm: v.w_mm == null ? null : { w: v.w_mm, d: v.d_mm, h: v.h_mm }, status: v.status,
    ...(v.asset_id && { assetId: v.asset_id }), ...(v.price_json && { price: json(v.price_json) }),
    // AD-078: room-sized and range items state a variant's footprint without a height (catalogue frame).
    ...(v.footprint_json && { footprintMm: footprintMm(json(v.footprint_json)) }),
  }));

  const items = all('SELECT * FROM item ORDER BY id').map((i) => {
    const data = json(i.data_json) ?? {};
    const resize = json(i.resize_json);
    return {
      id: i.id, kind: i.kind, name: i.name, category: i.category_id, status: i.status, replacedBy: i.replaced_by,
      sizeMode: i.size_mode,
      ...(i.size_mode === 'range' && { resize: { w: axis(resize.w), d: axis(resize.d), h: axis(resize.h) } }),
      ...(i.size_mode === 'room' && { roomRule: { rule: resize.rule, ...(resize.min_mm && { minMm: resize.min_mm }) } }),
      ...(typeof data.fixed === 'boolean' && { fixed: data.fixed }),
      rooms: rooms.get(i.id) ?? [], wall: i.wall, styles: styles.get(i.id) ?? [],
      ...(data.allStyles === true && { allStyles: true }),
      tags: tags.get(i.id) ?? [], ...(itemFinishes.has(i.id) && { finishIds: itemFinishes.get(i.id) }), assetId: i.asset_id, price: json(i.price_json),
      legacyIds: legacy.get(i.id) ?? [], introducedIn: rev(i.introduced_in), variants: variants.get(i.id) ?? [],
    };
  });

  const materialAssets = new Set(all("SELECT id FROM asset WHERE kind = 'material'").map((r) => r.id));
  const surfaces = group(all('SELECT finish_id, applies_to FROM finish_surface ORDER BY finish_id, rowid'), 'finish_id', (r) => r.applies_to);
  const finishes = all('SELECT * FROM finish ORDER BY id').map((f) => {
    const data = json(f.data_json) ?? {};
    const texture = data.texture?.id, appearance = {};
    if (f.color) appearance.baseColor = f.color;
    if (hasTexture(texture)) {
      Object.assign(appearance, { baseColorTexture: textureUrl(texture, 'diff'), normalTexture: textureUrl(texture, 'nor'), roughnessTexture: textureUrl(texture, 'rough') });
      if (data.texture.repeat != null) appearance.textureRepeat = data.texture.repeat;
    } else if (hasTexture(data.fabric)) {
      // A fabric: its weave (normal and roughness) over the finish colour.
      Object.assign(appearance, { normalTexture: textureUrl(data.fabric, 'nor'), roughnessTexture: textureUrl(data.fabric, 'rough') });
    }
    const textureAsset = f.texture_asset_id ?? (texture && materialAssets.has(`polyhaven:${texture}`) ? `polyhaven:${texture}` : null);
    return {
      id: f.id, name: f.name, appliesTo: surfaces.get(f.id) ?? [], color: f.color, textureAssetId: textureAsset,
      modelAssetId: f.model_asset_id, styles: data.styles ?? [], tags: data.tags ?? [], price: json(f.price_json),
      status: f.status, replacedBy: f.replaced_by, legacyIds: legacy.get(f.id) ?? [],
      ...(Object.keys(appearance).length && { appearance }),
    };
  });

  const lookFirst = firstRevisions(db, 'look');
  const lookRows = all('SELECT * FROM look').sort((a, b) => (a.style_id < b.style_id ? -1 : a.style_id > b.style_id ? 1 : 0) || byFirstRevision(lookFirst)(a.id, b.id));
  const looks = group(lookRows, 'style_id', (l) => {
    const data = json(l.data_json) ?? {};
    return { id: l.id, name: l.name, picks: data.picks ?? {}, camera: data.camera, ...(data.furniture && { furniture: data.furniture }),
      ...(data.light && { light: data.light }) };
  });
  const stylesDoc = all('SELECT * FROM style ORDER BY id').map((s) => {
    const data = json(s.data_json) ?? {};
    return { id: s.id, name: s.name, legacyName: s.legacy_name, ...(data.axes && { axes: data.axes }),
      ...(data.defaults && { defaults: data.defaults }), note: data.note ?? null, looks: looks.get(s.id) ?? [] };
  });

  // Assets the page can use: generated ones and models with a stored file. Index entries of public sources that were
  // never downloaded (source_indexed) and material textures are not part of the document.
  const assets = all(`SELECT * FROM asset WHERE kind = 'procedural' OR (kind = 'model' AND file IS NOT NULL) ORDER BY id`).map((a) => {
    const transform = json(a.transform_json), fit = json(a.fit_json);
    return {
      id: a.id, kind: a.kind, ...(a.file && { file: modelUrl(a.file) }),
      ...(transform && { transform }),
      ...(fit && { fit: Object.fromEntries([['maxWMm', fit.maxW_mm], ['maxHMm', fit.maxH_mm]].filter(([, v]) => v != null)) }),
      ...(a.bbox_w_mm != null && { bboxMm: { w: a.bbox_w_mm, d: a.bbox_d_mm, h: a.bbox_h_mm } }),
      stretchable: a.stretchable === 1, licence: a.licence_id, attributionRequired: licenceNeedsCredit(db, a.licence_id),
      sourceUrl: a.source_url, reviewState: a.review_state,
    };
  });

  const settings = Object.fromEntries(all('SELECT key, value_json FROM catalog_setting').map((r) => [r.key, json(r.value_json)]));
  return {
    revision: head.revision, publishedAt: head.publishedAt, items, finishes, styles: stylesDoc, assets,
    aliases: all('SELECT scope, legacy, target_id FROM alias ORDER BY scope, legacy').map((a) => ({ scope: a.scope, legacy: a.legacy, target: a.target_id })),
    tagGroups: settings.tagGroups ?? {}, clashes: settings.clashes ?? [], priceTiers: settings.priceTiers ?? {},
    parts: settings.parts ?? [], slots: settings.slots ?? [],
  };
}

const creditCache = new WeakMap();
function licenceNeedsCredit(db, id) {
  let map = creditCache.get(db);
  if (!map) {
    map = new Map(db.prepare('SELECT id, attribution_required FROM licence').all().map((l) => [l.id, l.attribution_required === 1]));
    creditCache.set(db, map);
  }
  return map.get(id) ?? false;
}
