// AD-062: the first import of today's catalogue into the furniture catalogue SQLite. Pure files, no PostgreSQL.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, describe, test } from 'node:test';
import { copyModels, counts, importCatalog, isMasterPath, resolveId, storedModelName } from '../../scripts/catalog-import.mjs';

describe('catalogue first import', () => {
  let dir, dbPath, db, result;
  before(async () => {
    dir = mkdtempSync(join(tmpdir(), 'catalog-import-'));
    dbPath = join(dir, 'catalog.sqlite');
    result = await importCatalog({ db: dbPath, now: '2026-12-02T00:00:00.000Z' });
    db = new DatabaseSync(dbPath, { readOnly: true });
  });
  after(() => { db?.close(); rmSync(dir, { recursive: true, force: true }); });
  const rows = (sql, ...args) => db.prepare(sql).all(...args);
  const one = (sql, ...args) => Object.values(db.prepare(sql).get(...args))[0];

  test('everything converts: the AD-045 trial counts plus the trial products, curated sets and the CC0 index', () => {
    assert.equal(result.integrity, 'ok');
    assert.deepEqual(result.notes.filter((n) => n.level === 'cannot'), []);
    const c = counts(db);
    // 49 library + 15 part models + 5 addable + 22 layout pieces (19 + dchair, upper, pendant) + 24 trial products
    assert.equal(c.items, 115);
    assert.equal(one("SELECT count(*) FROM item WHERE kind = 'furniture' AND id GLOB 'lib:*'"), 49);
    assert.equal(one("SELECT count(*) FROM item WHERE id GLOB 'mock-*'"), 24);
    assert.equal(one("SELECT count(*) FROM item WHERE kind = 'layout-piece'"), 22);
    assert.deepEqual([c.finishes, c.styles, c.looks, c.curatedSets, c.offers, c.revision], [115, 20, 80, 2, 24, 1]);
    assert.equal(one("SELECT count(*) FROM asset WHERE kind = 'model' AND source_tags_json <> '[]' OR id GLOB 'polyhaven:*' OR id GLOB 'ambientcg:*'") > 0, true);
    // 64 editor models + 7 procedural + 24 trial models + the rug's procedural asset, and the index rows that were not
    // already editor models
    assert.equal(one("SELECT count(*) FROM asset WHERE id GLOB 'asset:*'"), 71 + 24 + 1);
    assert.equal(c.assets, 71 + 24 + 1 + 1611 - one("SELECT count(*) FROM asset WHERE id GLOB 'asset:*' AND indexed_utc IS NOT NULL"));
    assert.equal(one('PRAGMA user_version'), 5);   // 0001 catalogue, 0002 placement fields (AD-054), 0003 compatibility views (AD-071), 0004 rules (AD-072), 0005 variant footprints (AD-078)
  });

  test('every legacy id resolves (saved projects, AI prompts, e2e)', () => {
    assert.equal(result.legacyIds.length, 272);
    const unresolved = result.legacyIds.filter(([scope, id, expected]) => {
      const got = resolveId(db, scope, id);
      return got === null || (expected !== undefined && got !== expected);
    });
    assert.deepEqual(unresolved, []);
    for (const k of ['lamp', 'plant', 'sidetable', 'bookshelf', 'armchair']) assert.equal(resolveId(db, 'added.item', k), `addable:${k}`);
    assert.equal(resolveId(db, 'materials.chair', 'brick'), 'piece/chair/brick');
    assert.equal(resolveId(db, 'nowhere', 'nothing'), null);
  });

  test('sizes are integer millimetres', () => {
    for (const table of ['variant', 'offer']) {
      const cols = table === 'variant' ? ['w_mm', 'd_mm', 'h_mm'] : ['stated_w_mm', 'stated_d_mm', 'stated_h_mm'];
      for (const col of cols) assert.equal(one(`SELECT count(*) FROM ${table} WHERE ${col} IS NOT NULL AND typeof(${col}) <> 'integer'`), 0, `${table}.${col}`);
    }
    assert.equal(one("SELECT count(*) FROM asset WHERE bbox_w_mm IS NOT NULL AND typeof(bbox_w_mm) <> 'integer'"), 0);
    // mock-chair-04 keeps the sizes that are not whole centimetres (3D, catalog-schema-assessment 3.1)
    const chair = { ...rows("SELECT w_mm, d_mm, h_mm FROM variant WHERE item_id = 'mock-chair-04'")[0] };
    assert.deepEqual([chair.d_mm, chair.h_mm], [987, 1023]);
    assert.equal(chair.w_mm, one("SELECT stated_w_mm FROM offer WHERE item_id = 'mock-chair-04'"));
    // a library model: library.json metres × 1000 (rockChair 0.71 × 0.83 × 0.99)
    assert.deepEqual({ ...rows("SELECT w_mm, d_mm, h_mm FROM variant WHERE item_id = 'lib:rockChair'")[0] }, { w_mm: 710, d_mm: 830, h_mm: 990 });
  });

  test('the three decisions of 2026-12-02 are applied', () => {
    // available = 0 → discontinued (every trial product in the snapshot is available, so all are active)
    assert.equal(one("SELECT count(*) FROM item WHERE id GLOB 'mock-*' AND status = 'active'"), 24);
    // mock models are self-made and illustrative
    assert.deepEqual(rows("SELECT DISTINCT licence_id FROM asset WHERE id GLOB 'asset:mock-*'").map((r) => r.licence_id), ['self-made-illustrative']);
    // muji → style:JP, and the curated sets use it
    assert.equal(resolveId(db, 'style', 'muji'), 'style:JP');
    assert.equal(one("SELECT name FROM style WHERE id = 'style:JP'"), '無印日式');
    assert.deepEqual(rows('SELECT DISTINCT style_id FROM curated_set').map((r) => r.style_id), ['style:JP']);
  });

  test('size modes follow the inventory: only the rug resizes, the bed changes by variant, room-derived pieces are room', () => {
    const modes = Object.fromEntries(rows("SELECT id, size_mode FROM item WHERE kind = 'layout-piece'").map((r) => [r.id, r.size_mode]));
    assert.equal(modes['piece:rug'], 'range');
    assert.deepEqual(JSON.parse(one("SELECT resize_json FROM item WHERE id = 'piece:rug'")).w, { min_mm: 1200, max_mm: 3500, step_mm: 100 });
    assert.equal(modes['piece:bed'], 'variants');
    for (const key of ['sofa', 'dtable', 'desk', 'counter', 'upper', 'island', 'shower']) assert.equal(modes[`piece:${key}`], 'room', key);
    assert.equal(one("SELECT count(*) FROM item WHERE size_mode = 'range'"), 1);
    // 3D review: only the bed snaps to variants; the vanity is fixed per variant
    assert.equal(modes['piece:vanity'], 'fixed');
    assert.equal(one("SELECT count(*) FROM item WHERE size_mode = 'variants'"), 1);
    // a room-mode piece with a sized variant uses the variant's size
    assert.equal(JSON.parse(one("SELECT resize_json FROM item WHERE id = 'piece:dtable'")).variantSizeWins, true);
    // the resizable rug has a procedural asset, so the "range needs procedural or stretchable" rule can apply
    assert.deepEqual({ ...rows("SELECT a.kind FROM item i JOIN asset a ON a.id = i.asset_id WHERE i.id = 'piece:rug'")[0] }, { kind: 'procedural' });
  });

  test('PO judgments of 2026-12-02 are applied (AD-062-judgment-proposals.md)', () => {
    const roomsOf = (id) => rows('SELECT space FROM item_room WHERE item_id = ? ORDER BY space', id).map((r) => r.space).sort();
    const sorted = (a) => [...a].sort();
    // part 1: rooms adjusted for five groups; everything else as derived, now confirmed
    assert.deepEqual(roomsOf('lib:console'), sorted(['客廳', '餐廳']));
    assert.deepEqual(roomsOf('lib:cnConsole'), sorted(['客廳', '餐廳']));
    for (const id of ['lib:cnCabinet', 'lib:bust']) assert.equal(roomsOf(id).includes('廚房'), false, id);
    for (const id of ['lib:bigPlant', 'lib:planterBox']) assert.equal(roomsOf(id).includes('衛浴'), false, id);
    for (const id of ['lib:cnStool', 'lib:paintChair', 'lib:woodChair']) assert.equal(roomsOf(id).includes('餐廳'), true, id);
    assert.deepEqual(roomsOf('lib:coffee'), sorted(['客廳', '書房']));   // an unadjusted one keeps the slot rule
    assert.equal(one("SELECT count(*) FROM item WHERE id GLOB 'lib:*' AND (rooms_source <> 'stated' OR wall_source <> 'stated')"), 0);
    // tiers: the 10 decorations and the succulent are tier 1, tall cabinets 3, the rest 2
    const tier1 = rows("SELECT id FROM item WHERE id GLOB 'lib:*' AND json_extract(price_json, '$.tier') = 1 ORDER BY id").map((r) => r.id);
    assert.equal(tier1.length, 11);
    assert.ok(tier1.includes('lib:succulent') && tier1.includes('lib:teaSet'));
    assert.equal(one("SELECT count(*) FROM item WHERE id GLOB 'lib:*' AND json_extract(price_json, '$.tier') = 3"), 6);
    // part 2: the island only goes in the kitchen
    assert.deepEqual(roomsOf('piece:island'), ['廚房']);
    // part 3: one style per trial product, exactly as the proposal lists them; style words are no longer tags
    const expected = {
      'style:NO': ['sofa-01', 'table-03', 'table-08', 'chair-01', 'chair-05'],
      'style:JP': ['sofa-02', 'sofa-06', 'table-01', 'table-06', 'chair-02', 'chair-06'],
      'style:RE': ['sofa-04', 'sofa-08', 'table-02', 'table-05', 'chair-03', 'chair-08'],
      'style:MO': ['sofa-03', 'sofa-07', 'table-04', 'table-07', 'chair-04', 'chair-07', 'sofa-05'],
    };
    for (const [style, ids] of Object.entries(expected)) {
      const got = rows("SELECT item_id FROM item_style WHERE style_id = ? AND item_id GLOB 'mock-*' ORDER BY item_id", style).map((r) => r.item_id);
      assert.deepEqual(got, ids.map((id) => `mock-${id}`).sort(), style);
    }
    assert.equal(one("SELECT count(*) FROM (SELECT item_id FROM item_style WHERE item_id GLOB 'mock-*' GROUP BY item_id HAVING count(*) = 1)"), 24);
    assert.equal(one("SELECT count(*) FROM item_tag WHERE item_id GLOB 'mock-*' AND tag IN ('日式', '北歐', '復古', '現代', '極簡')"), 0);
    assert.ok(one("SELECT count(*) FROM item_tag WHERE item_id GLOB 'mock-*' AND tag IN ('自然', '小宅')") > 0);
  });

  test('the five ADDABLE pieces fit every style (PO 2026-12-02) and a style filter finds them', () => {
    const addable = ['addable:lamp', 'addable:plant', 'addable:sidetable', 'addable:bookshelf', 'addable:armchair'];
    const styles = rows('SELECT id FROM style ORDER BY id').map((r) => r.id);
    assert.equal(styles.length, 20);
    for (const style of styles) {
      const found = rows('SELECT item_id FROM item_style WHERE style_id = ? AND item_id GLOB ? ORDER BY item_id', style, 'addable:*').map((r) => r.item_id);
      assert.deepEqual(found, [...addable].sort(), style);
    }
    for (const id of addable) assert.equal(JSON.parse(one('SELECT data_json FROM item WHERE id = ?', id)).allStyles, true, id);
    // nothing else is marked universal; the library pieces keep their own styles
    assert.equal(one("SELECT count(*) FROM item WHERE json_extract(data_json, '$.allStyles') = 1"), 5);
    assert.deepEqual(result.notes.filter((n) => n.level === 'missing'), []);
  });

  test('system pieces take the AD-065 measured sizes by index and name, and keep the washbasin mounting height', () => {
    const measured = JSON.parse(readFileSync(new URL('../../catalog/measured-pieces.json', import.meta.url), 'utf8')).pieces;
    for (const p of measured) for (const m of p.variants) {
      const v = db.prepare('SELECT name, w_mm, d_mm, h_mm, size_source FROM variant WHERE item_id = ? AND idx = ?').get(p.id, m.idx ?? m.index);
      assert.ok(v, `${p.id}#${m.idx}`);
      assert.equal(v.name, m.name, `${p.id}#${m.idx} name`);
      assert.deepEqual([v.w_mm, v.d_mm, v.h_mm, v.size_source], [m.w_mm, m.d_mm, m.h_mm, 'measured'], `${p.id}#${m.idx}`);
    }
    assert.equal(JSON.parse(one("SELECT data_json FROM item WHERE id = 'piece:vanity'")).mountedAtMm, 300);
    // AD-070: room-sized pieces keep their measured height on the item; the wall cabinet also its mounting height.
    const roomSized = JSON.parse(readFileSync(new URL('../../catalog/measured-pieces.json', import.meta.url), 'utf8')).roomSized;
    assert.equal(roomSized.length, 7);
    for (const m of roomSized) {
      const data = JSON.parse(one('SELECT data_json FROM item WHERE id = ?', m.id));
      assert.deepEqual([data.heightMm, data.mountedAtMm ?? 0], [m.h_mm, m.mountedAt_mm], m.id);
    }
    assert.deepEqual(JSON.parse(one("SELECT data_json FROM item WHERE id = 'piece:sofa'")).heightPerLookMm, { muji: 851 });
    assert.equal(one("SELECT count(*) FROM item WHERE json_extract(data_json, '$.mountedAtMm') IS NOT NULL"), 2);   // vanity, upper
  });

  test('asset normalisation settings match the AD-063 measurement file, record by record', () => {
    const measured = JSON.parse(readFileSync(new URL('../../catalog/measured-assets.json', import.meta.url), 'utf8')).assets;
    assert.equal(measured.length, 90);
    for (const m of measured) {
      const a = db.prepare('SELECT transform_json, fit_json, bbox_w_mm, bbox_d_mm, bbox_h_mm, file_sha256 FROM asset WHERE id = ?').get(m.id);
      assert.ok(a, m.id);
      assert.deepEqual(JSON.parse(a.fit_json), m.fit, `${m.id} fit`);
      assert.deepEqual(JSON.parse(a.transform_json), m.transform, `${m.id} transform`);
      assert.deepEqual([a.bbox_w_mm, a.bbox_d_mm, a.bbox_h_mm], [m.bbox.w_mm, m.bbox.d_mm, m.bbox.h_mm], `${m.id} bbox`);
      if (m.sha256) assert.equal(a.file_sha256, m.sha256, `${m.id} sha256`);
    }
  });

  test('looks keep their thumbnail camera and the page data the editor reads today', () => {
    const cams = rows('SELECT data_json FROM look ORDER BY rowid').map((r) => JSON.parse(r.data_json).camera);
    assert.deepEqual(cams.slice(0, 6), [0, 1, 2, 0, 1, 2]);
    const keys = rows('SELECT key FROM catalog_setting ORDER BY key').map((r) => r.key);
    assert.deepEqual(keys, ['clashes', 'parts', 'priceTiers', 'slots', 'tagGroups']);
    assert.deepEqual(JSON.parse(one("SELECT value_json FROM catalog_setting WHERE key = 'priceTiers'")).floor, [24000, 40000, 64000]);
  });

  test('the database enforces the master-copy rules: no deletes, published geometry is frozen, changes are logged', () => {
    const rw = new DatabaseSync(dbPath);
    try {
      assert.throws(() => rw.exec("DELETE FROM variant WHERE item_id = 'lib:rockChair'"), /never deleted/);
      assert.throws(() => rw.exec("UPDATE variant SET w_mm = 711 WHERE item_id = 'lib:rockChair'"), /immutable/);
      const before = Object.values(rw.prepare('SELECT count(*) FROM catalog_change').get())[0];
      rw.exec("UPDATE variant SET name = '木搖椅（改名）' WHERE item_id = 'lib:rockChair'");
      assert.equal(Object.values(rw.prepare('SELECT count(*) FROM catalog_change').get())[0], before + 1);
    } finally { rw.close(); }
  });

  test('model files are content-addressed, recorded with their hash, copied without overwriting (SRE rules 1–2)', async () => {
    // 64 editor models + 24 trial models; procedural ones have no file. Rows under files/ are the CC0 index's original
    // downloads (one of them merged into an editor asset), not stored model files.
    const files = rows("SELECT asset_id, path, sha256, size_bytes FROM asset_file WHERE asset_id GLOB 'asset:*' AND path NOT GLOB 'files/*'");
    assert.equal(files.length, 88);
    for (const f of files) assert.equal(f.path, storedModelName(f.asset_id, f.sha256));
    assert.equal(one("SELECT count(*) FROM asset a WHERE id GLOB 'asset:*' AND file IS NOT NULL AND file <> (SELECT path FROM asset_file WHERE asset_id = a.id AND path = a.file)"), 0);
    const modelsDir = join(dir, 'models'), db2 = join(dir, 'second.sqlite');
    const res = await importCatalog({ db: db2, modelsDir });
    assert.deepEqual(res.models, { copied: 88, kept: 0 });
    for (const f of files) {
      const buf = readFileSync(join(modelsDir, f.path));
      assert.equal(createHash('sha256').update(buf).digest('hex'), f.sha256);
      assert.equal(buf.length, f.size_bytes);
    }
    // the same files again: kept; a different file under a stored name: refused, never overwritten
    assert.deepEqual(copyModels(modelsDir, files.slice(0, 2).map((f) => ({ src: join(modelsDir, f.path), name: f.path, sha256: f.sha256 }))), { copied: 0, kept: 2 });
    const victim = files[0].path, other = join(dir, 'other.glb');
    writeFileSync(other, 'not the same model');
    const before = readFileSync(join(modelsDir, victim));
    const otherSha = createHash('sha256').update(readFileSync(other)).digest('hex');
    assert.throws(() => copyModels(modelsDir, [{ src: other, name: victim, sha256: otherSha }]), /never overwritten/);
    assert.deepEqual(readFileSync(join(modelsDir, victim)), before);
    // the models directory of the master copy is refused like its database
    await assert.rejects(importCatalog({ db: join(dir, 'third.sqlite'), modelsDir: join(homedir(), '.local/share/interior-design/prod/models') }), /master/);
    assert.equal(existsSync(join(dir, 'third.sqlite')), false);
  });

  test('it never writes the master copy, and never overwrites an existing database', async () => {
    assert.equal(isMasterPath(join(homedir(), '.local/share/interior-design/prod/catalog.sqlite')), true);
    assert.equal(isMasterPath(join(homedir(), '.local/share/interior-design/preview/catalog.sqlite')), false);
    await assert.rejects(importCatalog({ db: join(homedir(), '.local/share/interior-design/prod/catalog.sqlite') }), /master/);
    await assert.rejects(importCatalog({ db: dbPath }), /exists/);
  });
});
