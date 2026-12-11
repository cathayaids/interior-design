// AD-062: the first import of today's catalogue into the furniture catalogue SQLite (catalog-schema-assessment.md §4).
//   node scripts/catalog-import.mjs --db <new file> [--models-dir <dir>] [--report <markdown file>] [--allow-master]
// --models-dir copies the model files under content-addressed names (never overwriting); --allow-master is for SRE only,
// after a backup, when the master copy (…/interior-design/prod/) is created.
// Writes one published change set (revision r1) into a NEW database built from catalog/migrations/*.sql:
//   - the editor catalogue (scripts/catalog/legacy-catalog.mjs: library, finishes, styles, looks, layout pieces, aliases);
//   - the trial products, curated sets and the CC0 asset index from catalog/snapshots/asset-catalog-20261126.sqlite.
// Decided by the user (2026-12-02): available = 0 → discontinued; mock-* models → licence self-made-illustrative;
// style_set.style muji → style:JP (無印日式). Everything else that needs a person is listed in the report, not guessed.
// It never writes the master copy: a --db under …/interior-design/prod/ is refused (local-catalog-sqlite.md).
import { createHash } from 'node:crypto';
import { constants, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { loadLegacyCatalog, SPACES } from './catalog/legacy-catalog.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SNAPSHOT = join(REPO, 'catalog/snapshots/asset-catalog-20261126.sqlite');
const MIGRATIONS = join(REPO, 'catalog/migrations');
const MOCK_CATEGORY = { sofa: 'sofa', coffee_table: 'table', armchair: 'chair' };
const MOCK_WALL = { sofa: 'prefer', coffee_table: 'none', armchair: 'none' };
const STYLE_ALIASES = { muji: 'style:JP' };   // user decision 2026-12-02
// PO decision 2026-12-02 (AD-062-judgment-proposals.md part 3): the trial products' style words map to styles by name;
// every other word (colours, materials, 自然, 小宅) stays a tag.
const MOCK_STYLE_WORDS = { 日式: '無印日式', 北歐: '日光北歐', 復古: '暖調復古', 現代: '現代簡約', 極簡: '現代簡約' };

// The master-copy test lives in server/catalog-db.js, shared with the server and catalog:migrate (AD-072).
import { isMasterPath } from '../server/catalog-db.js';
import { isMain } from './lib/is-main.mjs';
export { isMasterPath };

/** Model files are content-addressed and never overwritten (SRE rule, backend-design 9.5): <asset key>-<sha256 first 12>.glb. */
export const storedModelName = (assetId, sha256) => `${assetId.replace(/^asset:/, '')}-${sha256.slice(0, 12)}.glb`;

/**
 * Copy model files into a models directory under their content-addressed names. A file that is already there with the
 * same hash is kept; a different file under the same name is an error (never overwrite).
 */
export function copyModels(modelsDir, copies) {
  mkdirSync(modelsDir, { recursive: true });
  let copied = 0, kept = 0;
  for (const { src, name, sha256 } of copies) {
    const dest = join(modelsDir, name);
    if (existsSync(dest)) {
      const have = createHash('sha256').update(readFileSync(dest)).digest('hex');
      if (have !== sha256) throw new Error(`${dest} exists with different content; model files are never overwritten`);
      kept++;
      continue;
    }
    copyFileSync(src, dest, constants.COPYFILE_EXCL);
    copied++;
  }
  return { copied, kept };
}

export async function importCatalog({ db: dbPath, modelsDir = null, allowMaster = false, now = new Date().toISOString(), actor = 'dev-backend (AD-062 import)' }) {
  // The master copy (…/interior-design/prod/) is written only by SRE after a backup (local-catalog-sqlite.md rule 4).
  for (const path of [dbPath, modelsDir].filter(Boolean)) {
    if (isMasterPath(path) && !allowMaster) throw new Error(`refusing to write the master catalogue (${path}); import into a copy, or let SRE run it with --allow-master after a backup`);
  }
  const copies = [];
  if (existsSync(dbPath)) throw new Error(`${dbPath} exists; the first import only creates a new database`);
  const legacy = await loadLegacyCatalog(REPO);
  const notes = [...legacy.notes];
  const note = (level, what, detail) => notes.push({ level, what, detail });
  const snap = new DatabaseSync(SNAPSHOT, { readOnly: true });
  const db = new DatabaseSync(dbPath);
  let inTransaction = false;
  try {
    db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'));
    const j = (v) => JSON.stringify(v ?? null);
    const run = (sql, ...args) => db.prepare(sql).run(...args);
    db.exec('BEGIN IMMEDIATE');
    inTransaction = true;

    run(`INSERT INTO change_set (id, title, state, created_by, pending_json, created_utc, updated_utc)
         VALUES (1, 'First import of the existing catalogue (AD-062)', 'published', ?, '[]', ?, ?)`, actor, now, now);
    run('INSERT INTO catalog_revision (revision, change_set_id, published_by, published_utc) VALUES (1, 1, ?, ?)', actor, now);
    run('UPDATE catalog_writer SET revision = 1 WHERE id = 1');   // every row below is logged as part of r1 (0004)

    for (const l of Object.values(legacy.licences)) run('INSERT INTO licence VALUES (?, ?, ?, ?)', l.id, l.name, l.url, l.attribution);

    /* assets: editor models, procedural ones, then the trial models and the CC0 index (merged on source + source_id) */
    const insertAsset = db.prepare(`INSERT INTO asset (id, kind, name, review_state, reviewed_by, reviewed_at, file, file_sha256, bytes,
        transform_json, fit_json, tint_json, place_on, stretchable, bbox_w_mm, bbox_d_mm, bbox_h_mm, bbox_source, source, source_id, source_url,
        licence_id, author, version_ref, index_bounds_x_mm, index_bounds_y_mm, index_bounds_z_mm, repeat_x_mm, repeat_y_mm, repeat_source,
        preview_url, file_index_url, api_docs_url, source_tags_json, indexed_utc)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const grandfathered = 'in use before AD-062 (grandfathered)';
    for (const a of Object.values(legacy.assets)) {
      insertAsset.run(a.id, a.kind, a.name, a.reviewState, a.reviewState === 'approved' ? grandfathered : null, a.reviewState === 'approved' ? now : null,
        a.sha256 ? storedModelName(a.id, a.sha256) : null, a.sha256 ?? null, a.bytes ?? null, j(a.transform), j(a.fit), a.tint == null ? null : j(a.tint), a.placeOn ?? null, 0,
        a.bbox?.w ?? null, a.bbox?.d ?? null, a.bbox?.h ?? null, a.bboxSource ?? null, a.source, a.sourceId ?? null, a.sourceUrl ?? null,
        a.licence ?? 'project-owned', a.author ?? null, null, null, null, null, null, null, null, null, null, null, '[]', null);
    }
    const recordFile = (assetId, sha256, bytes, src) => {
      const name = storedModelName(assetId, sha256);
      run('INSERT INTO asset_file VALUES (?, ?, ?, ?, ?)', assetId, name, 'GLB', sha256, bytes);
      copies.push({ src, name, sha256 });
    };
    for (const a of Object.values(legacy.assets)) if (a.sha256) recordFile(a.id, a.sha256, a.bytes, a.sourcePath);
    // AD-063: bbox measured after normalisation (catalog/measured-assets.json); file hashes must agree with the files we read
    const measuredPath = join(REPO, 'catalog/measured-assets.json');
    const measured = existsSync(measuredPath) ? new Map(JSON.parse(readFileSync(measuredPath, 'utf8')).assets.map((a) => [a.id, a])) : new Map();
    if (!measured.size) note('missing', 'measured-assets', 'catalog/measured-assets.json 不在，資產外框用 library.json 的值');
    const applyMeasured = (id) => {
      const m = measured.get(id);
      if (!m?.bbox) return;
      const row = db.prepare('SELECT file_sha256 FROM asset WHERE id = ?').get(id);
      if (row?.file_sha256 && m.sha256 && row.file_sha256 !== m.sha256) note('manual', id, `檔案雜湊和 measured-assets.json 不同（${row.file_sha256.slice(0, 12)} vs ${m.sha256.slice(0, 12)}），外框沒有採用，請 3D 重量`);
      else run("UPDATE asset SET bbox_w_mm = ?, bbox_d_mm = ?, bbox_h_mm = ?, bbox_source = 'measured-normalised' WHERE id = ?", m.bbox.w_mm, m.bbox.d_mm, m.bbox.h_mm, id);
    };
    for (const id of Object.keys(legacy.assets)) applyMeasured(id);
    const renders = new Map(JSON.parse(readFileSync(join(REPO, 'catalog/render-assets.json'), 'utf8')).furniture.map((r) => [r.id, r]));
    const mockFile = (id) => join(REPO, 'prototype/fast-route/assets/models', `${id}.glb`);
    const mocks = snap.prepare('SELECT * FROM mock_quote_product ORDER BY id').all();
    for (const p of mocks) {
      const r = renders.get(p.id);
      const path = mockFile(p.id), buf = existsSync(path) ? readFileSync(path) : null;
      if (!buf) note('missing', `asset:${p.id}`, `模型檔 ${p.id}.glb 不在 repo`);
      // normalised (not approved): 3D measures the bbox in AD-063; until then the size is the stated product size
      const sha = buf ? createHash('sha256').update(buf).digest('hex') : null;
      insertAsset.run(`asset:${p.id}`, 'model', p.name, buf ? 'normalised' : 'source_indexed', null, null,
        sha ? storedModelName(`asset:${p.id}`, sha) : null, sha, buf?.length ?? null,
        j(measured.get(`asset:${p.id}`)?.transform ?? { rotY: 0, scale: 1 }), j(measured.get(`asset:${p.id}`)?.fit ?? { maxW_mm: null, maxH_mm: null }), null, null, 0, r?.width_mm ?? p.width_mm, r?.depth_mm ?? p.depth_mm, r?.height_mm ?? p.height_mm, 'stated',
        'project', `mock:${p.id}`, null, 'self-made-illustrative', null, null, null, null, null, null, null, null, null, null, null, '[]', null);
    }
    for (const p of mocks) applyMeasured(`asset:${p.id}`);
    for (const p of mocks) {
      const row = db.prepare('SELECT file_sha256, bytes FROM asset WHERE id = ?').get(`asset:${p.id}`);
      if (row?.file_sha256) recordFile(`asset:${p.id}`, row.file_sha256, row.bytes, mockFile(p.id));
    }
    note('decided', 'model files', '模型檔名用內容雜湊（<品項>-<sha256 前 12 碼>.glb），asset.file 和 asset_file 記檔名和 sha256，只新增不覆寫（SRE 規則，backend-design 9.5）');
    note('decided', 'asset:mock-*', `${mocks.length} 個試用商品模型授權記成 self-made-illustrative；外框用 AD-063 的實測值；review_state 先放 normalised，要有人看圖確認後才能 approved`);

    const index = snap.prepare('SELECT * FROM public_asset ORDER BY id').all();
    const tagsOf = snap.prepare('SELECT tag FROM public_asset_tag WHERE asset_id = ? ORDER BY tag');
    const surfacesOf = snap.prepare('SELECT surface FROM public_asset_surface WHERE asset_id = ? ORDER BY surface');
    const bySource = new Map(db.prepare("SELECT id, source, source_id FROM asset WHERE source_id IS NOT NULL").all().map((a) => [`${a.source}\u0000${a.source_id}`, a.id]));
    let merged = 0;
    const idOf = new Map();
    for (const a of index) {
      const existing = bySource.get(`${a.source}\u0000${a.source_id}`);
      const id = existing ?? a.id;
      idOf.set(a.id, id);
      if (existing) {
        // the editor already uses this model: keep its record, add what the index knows
        run(`UPDATE asset SET source_url = coalesce(source_url, ?), version_ref = ?, index_bounds_x_mm = ?, index_bounds_y_mm = ?, index_bounds_z_mm = ?,
               preview_url = ?, file_index_url = ?, api_docs_url = ?, source_tags_json = ?, indexed_utc = ? WHERE id = ?`,
          a.source_url, a.version_ref, a.bounds_x_mm, a.bounds_y_mm, a.bounds_z_mm, a.preview_url, a.file_index_url, a.api_docs_url, a.source_tags_json, a.indexed_utc, existing);
        merged++;
      } else {
        insertAsset.run(a.id, a.kind, a.name, 'source_indexed', null, null, null, null, null, null, null, null, null, 0,
          null, null, null, null, a.source, a.source_id, a.source_url, 'CC0-1.0', JSON.parse(a.authors_json).join('、') || null, a.version_ref,
          a.bounds_x_mm, a.bounds_y_mm, a.bounds_z_mm, a.repeat_x_mm, a.repeat_y_mm, a.repeat_x_mm == null ? null : 'source-index',
          a.preview_url, a.file_index_url, a.api_docs_url, a.source_tags_json, a.indexed_utc);
      }
      const tags = new Set([...tagsOf.all(a.id).map((t) => t.tag), `category:${a.category}`]);
      for (const tag of tags) run('INSERT OR IGNORE INTO asset_tag VALUES (?, ?)', id, tag);
      for (const { surface } of surfacesOf.all(a.id)) run('INSERT OR IGNORE INTO asset_surface VALUES (?, ?)', id, surface);
    }
    for (const f of snap.prepare('SELECT * FROM public_asset_file ORDER BY asset_id, path').all()) {
      run('INSERT INTO asset_file VALUES (?, ?, ?, ?, ?)', idOf.get(f.asset_id) ?? f.asset_id, f.path, f.format, f.sha256, f.size_bytes);
    }
    note('derived', 'asset:index', `CC0 索引 ${index.length} 筆：${merged} 筆和編輯器已用的模型是同一個來源，併進原資產；索引的分類存成 category:<分類> 標籤；索引外框是 Blender 軸向，存在 index_bounds_*，不當品項尺寸`);

    /* categories, styles, looks */
    const categories = new Set([...Object.values(legacy.items).map((i) => i.category), ...Object.values(MOCK_CATEGORY)]);
    const CATEGORY_NAMES = { sofa: '沙發', table: '桌几', chair: '椅子', cabinet: '櫃子', plant: '植栽', decor: '擺飾', lamp: '燈具' };
    for (const c of [...categories].sort()) run('INSERT INTO category VALUES (?, ?, NULL)', c, CATEGORY_NAMES[c] ?? legacy.items[`piece:${c}`]?.name ?? c);
    for (const s of Object.values(legacy.styles)) run('INSERT INTO style VALUES (?, ?, ?, ?)', s.id, s.name, s.legacyName, j(s.data));
    const styleByName = new Map(Object.values(legacy.styles).map((s) => [s.legacyName, s.id]));
    for (const l of Object.values(legacy.looks)) run('INSERT INTO look VALUES (?, ?, ?, ?)', l.id, l.style, l.name, j(l.data));
    for (const [key, value] of Object.entries(legacy.settings)) run('INSERT INTO catalog_setting VALUES (?, ?)', key, j(value));

    /* finishes */
    for (const f of Object.values(legacy.finishes)) {
      run(`INSERT INTO finish (id, name, color, texture_asset_id, model_asset_id, price_json, status, replaced_by, data_json)
           VALUES (?, ?, ?, NULL, ?, ?, 'active', NULL, ?)`, f.id, f.name, f.color, f.model, j(f.price),
        j({ ...f.data, texture: f.texture, styles: f.styles, tags: f.tags }));
      for (const a of f.appliesTo) run('INSERT INTO finish_surface VALUES (?, ?)', f.id, a);
    }

    /* items */
    const insertItem = db.prepare(`INSERT INTO item (id, kind, name, category_id, status, replaced_by, wall, wall_source, rooms_source,
        size_mode, resize_json, asset_id, price_json, introduced_in, data_json, placement_category)
        VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`);
    const insertVariant = db.prepare(`INSERT INTO variant (item_id, idx, name, w_mm, d_mm, h_mm, size_source, asset_id, price_json, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`);
    const addItem = (it) => {
      insertItem.run(it.id, it.kind, it.name, it.category, it.status ?? 'active', it.wall, it.wallSource, it.roomsSource,
        it.sizeMode, it.resize ? j(it.resize) : null, it.asset, j(it.price), j(it.data), it.placementCategory ?? null);
      for (const v of it.variants) {
        insertVariant.run(it.id, v.index, v.name, v.size?.w ?? null, v.size?.d ?? null, v.size?.h ?? null, v.size ? v.sizeSource : null, v.asset ?? null,
          v.price ? j(v.price) : null);
      }
      for (const space of it.rooms) run('INSERT INTO item_room VALUES (?, ?)', it.id, space);
      for (const s of new Set(it.styles)) run('INSERT INTO item_style VALUES (?, ?)', it.id, s);
      for (const t of new Set(it.tags)) run('INSERT INTO item_tag VALUES (?, ?)', it.id, t);
      for (const f of it.finishes ?? []) run('INSERT INTO item_finish VALUES (?, ?)', it.id, f);
    };
    for (const it of Object.values(legacy.items)) addItem(it);

    // trial products: one item, variant 0 at the stated size, the price as an illustrative offer
    run("INSERT INTO supplier VALUES ('mock', '試用商品（示意）', NULL)");
    for (const p of mocks) {
      const words = JSON.parse(p.style_tags);
      const styles = words.filter((w) => MOCK_STYLE_WORDS[w]).map((w) => styleByName.get(MOCK_STYLE_WORDS[w]));
      if (styles.some((s) => !s)) throw new Error(`${p.id}: a style word maps to no style`);
      const tags = words.filter((w) => !MOCK_STYLE_WORDS[w]);
      addItem({ id: p.id, kind: 'furniture', name: p.name, category: MOCK_CATEGORY[p.category],
        status: p.available === 1 ? 'active' : 'discontinued',   // user decision: available = 0 means 已下架
        wall: MOCK_WALL[p.category], wallSource: 'derived', roomsSource: 'derived', rooms: ['客廳'], styles, tags,
        sizeMode: 'fixed', resize: null, asset: `asset:${p.id}`, price: { currency: 'TWD', illustrative: true, kind: 'list', amount: p.price_twd },
        variants: [{ index: 0, name: p.variant, size: { w: p.width_mm, d: p.depth_mm, h: p.height_mm }, sizeSource: 'stated' }],
        data: { source: 'catalog/snapshots/asset-catalog-20261126.sqlite mock_quote_product', legacyCategory: p.category } });
      run(`INSERT INTO offer (item_id, variant_idx, supplier_id, sku, price_twd, illustrative, stated_w_mm, stated_d_mm, stated_h_mm, in_stock, url, updated_utc)
           VALUES (?, 0, 'mock', ?, ?, 1, ?, ?, ?, 1, NULL, ?)`, p.id, p.id, p.price_twd, p.width_mm, p.depth_mm, p.height_mm, now);
    }
    const discontinued = mocks.filter((p) => p.available !== 1).map((p) => p.id);
    note('decided', 'mock-* status', `available = 0 → discontinued：${discontinued.length ? discontinued.join('、') : '快照裡 24 件都是 available = 1，沒有要下架的'}`);
    note('derived', 'mock-*', '試用商品可放的房間（客廳）和靠牆方式由分類推算');
    const mockTags = [...new Set(mocks.flatMap((p) => JSON.parse(p.style_tags)))].sort();
    note('decided', 'mock-* tags', `原本的 ${mockTags.length} 個詞拆開（PO 2026-12-02）：風格詞 ${Object.entries(MOCK_STYLE_WORDS).map(([w, n]) => `${w}→${n}`).join('、')}；其餘存成標籤`);

    /* aliases (legacy ids, categories, the curated-set style code) */
    const insertAlias = db.prepare('INSERT INTO alias VALUES (?, ?, ?, ?)');
    for (const a of legacy.aliases) insertAlias.run(a.scope, a.legacy, a.kind, a.target);
    for (const [legacyCategory, id] of Object.entries(MOCK_CATEGORY)) insertAlias.run('category', legacyCategory, 'category', id);
    for (const [code, id] of Object.entries(STYLE_ALIASES)) insertAlias.run('style', code, 'style', id);
    note('decided', 'style muji', 'alias style: muji → style:JP（無印日式）');

    /* curated sets */
    for (const s of snap.prepare('SELECT * FROM style_set ORDER BY id, version').all()) {
      const styleId = STYLE_ALIASES[s.style];
      if (!styleId) note('manual', `curated_set ${s.id}`, `風格代碼 ${s.style} 沒有對應，請決定`);
      run('INSERT INTO curated_set VALUES (?, ?, ?, ?, ?, ?, ?, ?)', s.id, s.version, styleId ?? s.style, s.room_type, s.name, s.min_width_mm, s.min_depth_mm, s.published);
    }
    for (const i of snap.prepare('SELECT * FROM style_set_item ORDER BY set_id, set_version, slot').all()) {
      run('INSERT INTO curated_set_item VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)', i.set_id, i.set_version, i.slot, i.product_id, i.quantity, i.left_mm, i.center_z_mm, i.rotation);
    }

    run('UPDATE catalog_writer SET revision = NULL WHERE id = 1');
    db.exec('COMMIT');
    inTransaction = false;
    const models = modelsDir ? copyModels(modelsDir, copies) : null;
    const fk = db.prepare('PRAGMA foreign_key_check').all();
    if (fk.length) throw new Error(`foreign key check failed: ${JSON.stringify(fk.slice(0, 5))}`);
    const integrity = db.prepare('PRAGMA integrity_check').get();
    return { notes, counts: counts(db), legacyIds: legacy.legacyIds, integrity: Object.values(integrity)[0], models, modelFiles: copies.length };
  } catch (error) {
    if (inTransaction) db.exec('ROLLBACK');
    throw error;
  } finally {
    db.close();
    snap.close();
  }
}

export function counts(db) {
  const one = (sql) => Object.values(db.prepare(sql).get())[0];
  return {
    items: one('SELECT count(*) FROM item'), variants: one('SELECT count(*) FROM variant'), finishes: one('SELECT count(*) FROM finish'),
    styles: one('SELECT count(*) FROM style'), looks: one('SELECT count(*) FROM look'), aliases: one('SELECT count(*) FROM alias'),
    assets: one('SELECT count(*) FROM asset'), curatedSets: one('SELECT count(*) FROM curated_set'), offers: one('SELECT count(*) FROM offer'),
    revision: one('SELECT max(revision) FROM catalog_revision'),
  };
}

/** Resolve a legacy id the way readers will: a canonical id in item, finish, style or look, else an alias for the scope. */
export function resolveId(db, scope, legacy) {
  for (const table of ['item', 'finish', 'style', 'look']) if (db.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).get(legacy)) return legacy;
  const alias = db.prepare('SELECT target_id FROM alias WHERE scope = ? AND legacy = ?').get(scope, legacy);
  if (alias) return alias.target_id;
  if (/^color\/#[0-9a-f]{6}$/i.test(legacy)) return legacy;   // a custom colour is a value, not a catalogue row
  return null;
}

function report({ notes, counts: c, legacy, integrity }) {
  const by = (level) => notes.filter((n) => n.level === level);
  const list = (level) => by(level).map((n) => `- ${n.what}：${n.detail}`).join('\n') || '- 無';
  const derived = Object.entries(by('derived').reduce((m, n) => { (m[n.detail] ??= []).push(n.what); return m; }, {}));
  return `# 家具庫第一次匯入報告（AD-062）

由 \`scripts/catalog-import.mjs\` 產生。修訂號 r${c.revision}，integrity_check：${integrity}。

## 數量
| 類別 | 筆數 |
| --- | --- |
${Object.entries(c).map(([k, v]) => `| ${k} | ${v} |`).join('\n')}

## 舊 id
${legacy.total} 筆舊 id 查詢：${legacy.unresolved.length ? `${legacy.unresolved.length} 筆對不到：${legacy.unresolved.map(([s, i]) => `${s}=${i}`).join('、')}` : '全部解得回'}。

## 轉不進去（${by('cannot').length}）
${list('cannot')}

## 已決定的對應（使用者 2026-12-02）
${list('decided')}

## 需要人工判斷（不自己猜）
${list('manual')}

## 缺資料（${by('missing').length}）
${list('missing')}

## 推算值（要人工確認）
${derived.map(([detail, whats]) => `- ${detail}：${whats.length} 項${whats.length <= 6 ? `（${whats.join('、')}）` : ''}`).join('\n')}
`;
}

if (isMain(import.meta.url)) {
  const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
  const dbPath = arg('--db');
  if (!dbPath) { console.error('usage: node scripts/catalog-import.mjs --db <new file> [--models-dir <dir>] [--report <file>] [--allow-master]'); process.exit(2); }
  try {
    const result = await importCatalog({ db: dbPath, modelsDir: arg('--models-dir') ?? null, allowMaster: process.argv.includes('--allow-master') });
    const db = new DatabaseSync(dbPath, { readOnly: true });
    const unresolved = result.legacyIds.filter(([scope, id, expected]) => {
      const got = resolveId(db, scope, id);
      return got === null || (expected !== undefined && got !== expected);
    });
    db.close();
    const text = report({ ...result, legacy: { total: result.legacyIds.length, unresolved } });
    if (arg('--report')) writeFileSync(arg('--report'), text);
    console.log(text);
    if (unresolved.length || result.notes.some((n) => n.level === 'cannot')) process.exitCode = 1;
  } catch (error) {
    console.error(`import failed: ${error.message}`);
    process.exit(1);
  }
}
