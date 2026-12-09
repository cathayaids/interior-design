// AD-072: change sets, revisions and the catalogue's own rules (migration 0004, server/catalog-admin.js,
// api/catalog-admin.js). Every test works on a copy imported into a temporary folder, never on the master copy.
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, describe, test } from 'node:test';
import { importCatalog } from '../../scripts/catalog-import.mjs';
import { migrationFiles } from '../../scripts/catalog-migrate.mjs';
import { LOGGED_TABLES, keyFrozenSql, logTriggerSql } from '../../scripts/catalog/log-triggers.mjs';
import { AdminError, admin, openCatalogWriter } from '../../server/catalog-admin.js';
import { placementRecords } from '../../server/catalog-placement.js';
import { openCatalog } from '../../server/catalog-db.js';
import { listFurniture } from '../../api/curate-space.js';
import { adminKeys, createCatalogAdminHandler } from '../../api/catalog-admin.js';

const NOW = '2026-12-02T12:00:00.000Z';
let dir, dbPath, db;
const one = (sql, ...args) => Object.values(db.prepare(sql).get(...args) ?? {})[0];
const as = (actor) => ({ actor, now: NOW });
/** create → submit → approve → publish; returns the publish result. */
function publishSet(ops, title = 'test') {
  const { id } = admin.create(db, { ...as('3D'), title, ops });
  admin.submit(db, { ...as('3D'), id });
  admin.approve(db, { ...as('PO'), id });
  return admin.publish(db, { ...as('PO'), id });
}
const rejects = (fn, code, pattern) => assert.throws(fn, (e) => e instanceof AdminError && e.code === code &&
  (!pattern || pattern.test([e.message, ...(e.problems ?? [])].join('\n'))));

// A stool on an approved, measured model (asset:woodTable, box 916 × 440 × 533 mm).
const stool = (id, { w = 920, d = 440, h = 530, wall = 'none', status = 'active', asset = 'asset:woodTable', mode = 'fixed', resize = null } = {}) => [
  { op: 'insert', table: 'item', key: { id }, values: { kind: 'furniture', name: '測試凳', category_id: 'table', status, wall, wall_source: 'stated',
    rooms_source: 'stated', size_mode: mode, resize_json: resize, asset_id: asset, price_json: { twd: 3000 }, data_json: { source: 'test' } } },
  { op: 'insert', table: 'variant', key: { item_id: id, idx: 0 }, values: { name: '原木', w_mm: w, d_mm: d, h_mm: h, size_source: 'stated' } },
  { op: 'insert', table: 'item_room', key: { item_id: id, space: '客廳' } },
];

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'catalog-admin-'));
  dbPath = join(dir, 'catalog.sqlite');
  await importCatalog({ db: dbPath, now: '2026-12-02T00:00:00.000Z' });
  db = openCatalogWriter({ dbPath });
});
after(() => {
  db?.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('the database rules (migration 0004)', () => {
  test('catalogue rows are never deleted; ids, published geometry, approved assets and aliases never change', () => {
    assert.throws(() => db.exec("DELETE FROM item WHERE id = 'lib:coffee'"), /never deleted/);
    assert.throws(() => db.exec("DELETE FROM asset WHERE id = 'asset:coffee'"), /never deleted/);
    assert.throws(() => db.exec("DELETE FROM finish WHERE id = 'ceiling/暖白平頂'"), /never deleted/);
    assert.throws(() => db.exec("DELETE FROM offer WHERE item_id = 'mock-sofa-01'"), /in_stock = 0/);
    assert.throws(() => db.exec("UPDATE item SET id = 'lib:coffee2' WHERE id = 'lib:coffee'"), /ids never change/);
    assert.throws(() => db.exec("UPDATE item SET asset_id = 'asset:woodTable' WHERE id = 'lib:coffee'"), /geometry is immutable/);
    assert.throws(() => db.exec("UPDATE item SET size_mode = 'variants' WHERE id = 'lib:coffee'"), /geometry is immutable/);
    assert.throws(() => db.exec("UPDATE variant SET w_mm = 1300 WHERE item_id = 'lib:coffee'"), /immutable/);
    assert.throws(() => db.exec("UPDATE asset SET bbox_w_mm = 1 WHERE id = 'asset:coffee'"), /approved asset never changes/);
    assert.throws(() => db.exec("UPDATE alias SET target_id = 'x' WHERE rowid = 1"), /alias never changes/);
  });

  test('the history is append-only; a change outside a publish is logged without a revision', () => {
    assert.throws(() => db.exec('DELETE FROM catalog_change WHERE id = 1'), /append-only/);
    assert.throws(() => db.exec("UPDATE catalog_change SET tbl = 'x' WHERE id = 1"), /append-only/);
    assert.throws(() => db.exec('UPDATE catalog_revision SET published_by = 1'), /never change/);
    assert.throws(() => db.exec('DELETE FROM change_set'), /kept/);
    assert.throws(() => db.exec("UPDATE change_set SET title = 'x' WHERE id = 1"), /published change set never changes/);
    const before = one('SELECT max(id) FROM catalog_change');
    db.exec("INSERT INTO item_tag VALUES ('lib:coffee', 'test-tag'); DELETE FROM item_tag WHERE item_id = 'lib:coffee' AND tag = 'test-tag'");
    const rows = db.prepare('SELECT revision, op, row_key, before_json, after_json FROM catalog_change WHERE id > ? ORDER BY id').all(before);
    assert.deepEqual(rows.map((r) => [r.revision, r.op, r.row_key]), [[null, 'insert', 'lib:coffee#test-tag'], [null, 'delete', 'lib:coffee#test-tag']]);
    assert.equal(rows[1].after_json, null);
  });

  test('the import logged every row it wrote as r1', () => {
    assert.equal(one('SELECT count(*) FROM catalog_change WHERE revision = 1 AND op = ?', 'insert') > 9000, true);
    assert.equal(one("SELECT count(*) FROM catalog_change WHERE revision = 1 AND tbl = 'item' AND op = 'insert'"), one('SELECT count(*) FROM item'));
    assert.equal(one('SELECT revision FROM catalog_writer'), null);
  });

  test('the log triggers list every column of their table (regenerate them when a migration adds one)', () => {
    const norm = (sql) => sql.replace(/\s+/g, ' ').trim();
    for (const table of LOGGED_TABLES) {
      for (const sql of [...logTriggerSql(db, table), keyFrozenSql(db, table)]) {
        const name = /^CREATE TRIGGER (\S+)/.exec(sql)[1];
        const live = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = ?").get(name)?.sql;
        assert.equal(norm(live ?? `missing ${name}`), norm(sql.replace(/;$/, '')), name);
      }
    }
  });

  test('a catalogue whose schema is behind refuses to be written', () => {
    const old = join(dir, 'v3.sqlite');
    const v3 = new DatabaseSync(old);
    for (const f of migrationFiles().slice(0, 3)) v3.exec(readFileSync(new URL(`../../catalog/migrations/${f}`, import.meta.url), 'utf8'));
    v3.close();
    assert.throws(() => openCatalogWriter({ dbPath: old }), (e) => e.code === 'schema-not-current');
  });
});

describe('change sets: draft → review → approve → publish', () => {
  test('publishing adds one revision, logs every change under it, and the old item still resolves', () => {
    const r1Coffee = placementRecords(db, 'lib:coffee');
    const result = publishSet([
      ...stool('lib:testStool'),
      // a different size needs a new id; the old one is retired and points to it
      ...stool('lib:coffeeLong', { w: 1220, d: 600, h: 390, asset: 'asset:coffee' }),
      { op: 'update', table: 'item', key: { id: 'lib:coffee' }, values: { status: 'discontinued', replaced_by: 'lib:coffeeLong' } },
      { op: 'insert', table: 'item_tag', key: { item_id: 'lib:testStool', tag: '原木' } },
    ], 'stool and a longer coffee table');
    assert.equal(result.state, 'published');
    assert.equal(result.revision, 'r2');
    assert.equal(one('SELECT max(revision) FROM catalog_revision'), 2);
    assert.equal(one("SELECT introduced_in FROM item WHERE id = 'lib:testStool'"), 2);
    // the old item is still there with its geometry: an old room drawn today looks the same
    assert.equal(one("SELECT status FROM item WHERE id = 'lib:coffee'"), 'discontinued');
    assert.deepEqual(placementRecords(db, 'lib:coffee').variant, r1Coffee.variant);
    const log = admin.changes(db, { revision: 'r2' });
    assert.equal(log.publishedBy, 'PO');
    assert.deepEqual(log.changes.map((c) => `${c.op} ${c.table} ${c.key}`), [
      'insert item lib:testStool', 'insert variant lib:testStool#0', 'insert item_room lib:testStool#客廳',
      'insert item lib:coffeeLong', 'insert variant lib:coffeeLong#0', 'insert item_room lib:coffeeLong#客廳',
      'update item lib:coffee', 'insert item_tag lib:testStool#原木',
    ]);
    assert.equal(log.changes[6].before.status, 'active');
    assert.equal(log.changes[6].after.replaced_by, 'lib:coffeeLong');
    assert.equal(one('SELECT revision FROM catalog_writer'), null);
  });

  test('a published change is visible to readers at once; the public read path is unaffected', () => {
    const reader = openCatalog({ dbPath });
    try {
      assert.equal(reader.prepare("SELECT name FROM item WHERE id = 'lib:testStool'").get().name, '測試凳');
    } finally { reader.close(); }
    assert.ok(listFurniture(dbPath, 'sofa').length > 0);
  });

  test('only the author edits and submits; someone else approves or rejects, with a note', () => {
    const { id } = admin.create(db, { ...as('3D'), title: 'rename', ops: [{ op: 'update', table: 'item', key: { id: 'lib:testStool' }, values: { name: '小凳' } }] });
    rejects(() => admin.submit(db, { ...as('PO'), id }), 'not-author');
    admin.submit(db, { ...as('3D'), id });
    rejects(() => admin.update(db, { ...as('3D'), id, ops: [] }), 'wrong-state');
    rejects(() => admin.approve(db, { ...as('3D'), id }), 'same-reviewer');
    rejects(() => admin.reject(db, { ...as('PO'), id }), 'invalid-input');
    assert.equal(admin.reject(db, { ...as('PO'), id, note: '名稱要和型錄一致' }).state, 'rejected');
    rejects(() => admin.publish(db, { ...as('PO'), id }), 'wrong-state');
    const edited = admin.update(db, { ...as('3D'), id, ops: [{ op: 'update', table: 'item', key: { id: 'lib:testStool' }, values: { name: '原木小凳' } }] });
    assert.equal(edited.state, 'draft');
    admin.submit(db, { ...as('3D'), id });
    admin.approve(db, { ...as('PO'), id, note: 'ok' });
    assert.equal(admin.publish(db, { ...as('PO'), id }).revision, 'r3');
    rejects(() => admin.update(db, { ...as('3D'), id, ops: [] }), 'wrong-state');
    assert.equal(admin.list(db, { state: 'published' })[0].id, id);
  });

  test('operations are checked for shape before they are stored', () => {
    const create = (ops) => () => admin.create(db, { ...as('3D'), title: 't', ops });
    rejects(create([{ op: 'delete', table: 'item', key: { id: 'lib:coffee' } }]), 'invalid-ops', /never deleted/);
    rejects(create([{ op: 'update', table: 'sqlite_master', key: { name: 'x' }, values: { sql: '' } }]), 'invalid-ops', /not a catalogue table/);
    rejects(create([{ op: 'update', table: 'item', key: { id: 'lib:coffee' }, values: { 'name" = 1; --': 'x' } }]), 'invalid-ops', /no column/);
    rejects(create([{ op: 'update', table: 'item', key: { id: 'lib:coffee' }, values: { id: 'x' } }]), 'invalid-ops', /never change/);
    rejects(create([{ op: 'update', table: 'variant', key: { item_id: 'lib:coffee' }, values: { name: 'x' } }]), 'invalid-ops', /exactly item_id, idx/);
  });
});

describe('the checks on submit and publish', () => {
  const failsWith = (ops, pattern) => {
    const { id } = admin.create(db, { ...as('3D'), title: 'should fail', ops });
    rejects(() => admin.submit(db, { ...as('3D'), id }), 'checks-failed', pattern);
    assert.equal(admin.get(db, { id }).state, 'draft');
  };
  const passes = (ops) => {
    const { id } = admin.create(db, { ...as('3D'), title: 'should pass', ops });
    const r = admin.check(db, { ...as('3D'), id });
    assert.deepEqual(r.problems, []);
  };

  test('nothing is written by a check or a failed submit', () => {
    const before = [one('SELECT count(*) FROM catalog_change'), one('SELECT max(revision) FROM catalog_revision'), one('SELECT count(*) FROM item')];
    failsWith(stool('lib:wideStool', { w: 1000 }), /measured model box/);
    passes(stool('lib:okStool'));
    assert.deepEqual([one('SELECT count(*) FROM catalog_change'), one('SELECT max(revision) FROM catalog_revision'), one('SELECT count(*) FROM item')], before);
  });

  test('size against the measured model: ±30 mm, ±10 mm for pieces that stand against or hang on a wall', () => {
    failsWith(stool('lib:s1', { w: 951 }), /w 951 vs 916 mm/);        // 35 mm off
    passes(stool('lib:s2', { w: 945 }));                               // 29 mm off
    failsWith(stool('lib:s3', { w: 935, wall: 'require' }), /±10 mm/); // 19 mm off on a fixed piece
    passes(stool('lib:s4', { w: 925, wall: 'mounted' }));              // 9 mm off
  });

  test("the supplier's stated size must be within the same tolerance", () => {
    failsWith([{ op: 'insert', table: 'offer', key: { item_id: 'lib:testStool', variant_idx: 0, supplier_id: 'mock', sku: 'T-1' },
      values: { price_twd: 3000, illustrative: 1, stated_w_mm: 980, stated_d_mm: 440, stated_h_mm: 530, updated_utc: NOW } }], /offer mock\/T-1 states a size w 920 vs 980/);
  });

  test('only approved assets can be on sale; hidden or retired items may keep one under review', () => {
    const chair = { asset: 'asset:mock-chair-01', w: 600, d: 650, h: 830 };   // its measured box
    failsWith(stool('lib:s5', chair), /normalised; only approved/);
    passes(stool('lib:s6', { ...chair, status: 'hidden' }));
  });

  test('variant indexes are only appended, and every item has variant 0', () => {
    failsWith([{ op: 'insert', table: 'variant', key: { item_id: 'lib:testStool', idx: 2 }, values: { name: '黑', w_mm: 920, d_mm: 440, h_mm: 530, size_source: 'stated' } }],
      /only appended/);
    failsWith(stool('lib:s7').filter((o) => o.table !== 'variant'), /needs variant 0/);
  });

  test('range sizes need a generated or stretchable model; aliases and references must resolve', () => {
    failsWith(stool('lib:s8', { mode: 'range', resize: { w: { min_mm: 800, max_mm: 1200, step_mm: 100 }, d: null, h: null } }), /procedural.*stretchable/);
    failsWith([{ op: 'insert', table: 'alias', key: { scope: 'test', legacy: 'old' }, values: { target_kind: 'item', target_id: 'lib:nothing' } }], /does not exist/);
    failsWith([{ op: 'insert', table: 'item_tag', key: { item_id: 'lib:nothing', tag: 'x' } }], /FOREIGN KEY|foreign key/);
  });

  test('changing published geometry through a change set is refused by the database', () => {
    failsWith([{ op: 'update', table: 'variant', key: { item_id: 'lib:testStool', idx: 0 }, values: { w_mm: 930 } }], /immutable/);
  });

  test('publish checks again against the catalogue as it is then: the second of two clashing sets fails and stays approved', () => {
    const approved = () => {
      const { id } = admin.create(db, { ...as('3D'), title: 'clash', ops: stool('lib:clashStool') });
      admin.submit(db, { ...as('3D'), id });
      admin.approve(db, { ...as('PO'), id });
      return id;
    };
    const [a, b] = [approved(), approved()];
    const revision = admin.publish(db, { ...as('PO'), id: a }).revision;
    rejects(() => admin.publish(db, { ...as('PO'), id: b }), 'checks-failed', /UNIQUE|constraint/i);
    assert.equal(admin.get(db, { id: b }).state, 'approved');
    assert.equal(`r${one('SELECT max(revision) FROM catalog_revision')}`, revision);
  });
});

describe('two publishes at the same time (WAL, BEGIN IMMEDIATE)', () => {
  test('both succeed one after the other with their own revisions; the file stays intact and readable throughout', async () => {
    const approvedSet = (n) => {
      const ops = Array.from({ length: 800 }, (_, i) => ({ op: 'insert', table: 'item_tag', key: { item_id: 'lib:coffee', tag: `bulk-${n}-${i}` } }));
      const { id } = admin.create(db, { ...as('3D'), title: `bulk ${n}`, ops });
      admin.submit(db, { ...as('3D'), id });
      admin.approve(db, { ...as('PO'), id });
      return id;
    };
    const ids = [approvedSet(1), approvedSet(2)];
    const base = one('SELECT max(revision) FROM catalog_revision');
    const startAt = Date.now() + 400;
    const worker = new URL('./fixtures/catalog-publish-worker.mjs', import.meta.url);
    const run = (id) => new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['--no-warnings', worker.pathname, dbPath, String(id), String(startAt)], { encoding: 'utf8' });
      let out = '';
      child.stdout.on('data', (d) => { out += d; });
      child.on('error', reject);
      child.on('close', () => resolve(JSON.parse(out.trim())));
    });
    const reads = [];
    const reader = openCatalog({ dbPath });
    const results = await Promise.all([...ids.map(run), (async () => {
      while (Date.now() < startAt + 300) {   // a reader keeps reading while both write
        reads.push(reader.prepare('SELECT count(*) AS n FROM item').get().n);
        await new Promise((r) => setTimeout(r, 5));
      }
    })()]);
    reader.close();
    const revisions = results.slice(0, 2).map((r) => r.revision ?? r.error).sort();
    assert.deepEqual(revisions, [`r${base + 1}`, `r${base + 2}`]);
    assert.ok(reads.length > 10 && reads.every((n) => n === reads[0]));
    assert.equal(one('PRAGMA integrity_check'), 'ok');
    for (const [n, id] of ids.entries()) {
      const rev = one('SELECT revision FROM catalog_revision WHERE change_set_id = ?', id);
      assert.equal(one('SELECT count(*) FROM catalog_change WHERE revision = ?', rev), 800);
      assert.equal(one("SELECT count(*) FROM item_tag WHERE tag GLOB ?", `bulk-${n + 1}-*`), 800);
    }
  });
});

describe('POST /api/catalog-admin', () => {
  let server, base;
  const keyOf = (name) => `${name}-${randomBytes(24).toString('base64url')}`;
  const keys = { '3D': keyOf('3D'), PO: keyOf('PO') };
  const setting = JSON.stringify(Object.fromEntries(Object.entries(keys).map(([n, k]) => [n, createHash('sha256').update(k).digest('hex')])));
  let current = setting;
  before(async () => {
    const handler = createCatalogAdminHandler({ keys: () => adminKeys(current), config: () => ({ dbPath }), now: () => NOW });
    server = createServer((req, res) => handler(req, res));
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${server.address().port}/api/catalog-admin`;
  });
  after(() => new Promise((r) => server.close(r)));
  const call = (body, key, method = 'POST') => fetch(base, {
    method, headers: { 'content-type': 'application/json', ...(key && { authorization: `Bearer ${key}` }) }, ...(method === 'POST' && { body: JSON.stringify(body) }),
  }).then(async (r) => ({ status: r.status, body: await r.json() }));

  test('no key or a wrong key: 401; no keys on the server: 503 (the API is off); GET: 405', async () => {
    assert.equal((await call({ action: 'list' })).status, 401);
    assert.equal((await call({ action: 'list' }, keyOf('PO'))).status, 401);
    assert.equal((await call({ action: 'list' }, 'short')).status, 401);
    current = '';
    assert.deepEqual(await call({ action: 'list' }, keys.PO), { status: 503, body: { error: { code: 'admin-disabled', message: 'the management API is off on this server' } } });
    current = setting;
    assert.equal((await call(null, keys.PO, 'GET')).status, 405);
  });

  test('the key decides who acts: 3D drafts and submits, PO approves and publishes', async () => {
    const created = await call({ action: 'create', title: 'via http', ops: stool('lib:httpStool') }, keys['3D']);
    assert.equal(created.status, 200);
    const { id, createdBy } = created.body.result;
    assert.equal(createdBy, '3D');
    assert.equal((await call({ action: 'submit', id }, keys['3D'])).status, 200);
    const self = await call({ action: 'approve', id }, keys['3D']);
    assert.deepEqual([self.status, self.body.error.code], [409, 'same-reviewer']);
    assert.equal((await call({ action: 'approve', id }, keys.PO)).body.result.reviewedBy, 'PO');
    const published = await call({ action: 'publish', id }, keys.PO);
    assert.equal(published.status, 200);
    assert.match(published.body.result.revision, /^r\d+$/);
    const bad = await call({ action: 'create', title: 'x', ops: [{ op: 'delete', table: 'item', key: { id: 'lib:coffee' } }] }, keys['3D']);
    assert.equal(bad.status, 400);
    assert.match(bad.body.problems[0], /never deleted/);
    assert.equal((await call({ action: 'drop' }, keys.PO)).status, 400);
  });
});
