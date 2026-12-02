// AD-071: catalog:migrate brings an existing catalogue (the master copy and its backups are at schema 2) up to date.
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, test } from 'node:test';
import { importCatalog } from '../../scripts/catalog-import.mjs';
import { migrateCatalog, migrationFiles } from '../../scripts/catalog-migrate.mjs';
import { checkCatalog } from '../../scripts/catalog-check.mjs';

let dir, path;
const VIEWS = ['mock_quote_product', 'style_set', 'style_set_item', 'public_asset', 'public_asset_tag', 'public_asset_surface'];
const read = (sql) => { const db = new DatabaseSync(path, { readOnly: true }); try { return db.prepare(sql).all(); } finally { db.close(); } };
const version = () => Object.values(read('PRAGMA user_version')[0])[0];

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'catalog-migrate-'));
  path = join(dir, 'catalog.sqlite');
  await importCatalog({ db: path, now: '2026-12-02T00:00:00.000Z' });
  // Make it look like the master copy built before 0003: no views, schema 2.
  const db = new DatabaseSync(path);
  for (const v of VIEWS) db.exec(`DROP VIEW ${v}`);
  db.exec('PRAGMA user_version = 2');
  db.close();
});
after(() => rmSync(dir, { recursive: true, force: true }));

test('a dry run lists the missing migrations and changes nothing', () => {
  const r = migrateCatalog({ db: path, dryRun: true });
  assert.deepEqual(r, { from: 2, to: 2, applied: [], pending: ['0003_compat_views.sql'] });
  assert.equal(version(), 2);
});

test('only the missing migrations run; the data stays and catalog:check passes; a second run does nothing', () => {
  const items = read('SELECT count(*) AS n FROM item')[0].n;
  assert.deepEqual(migrateCatalog({ db: path }), { from: 2, to: 3, applied: ['0003_compat_views.sql'], pending: [] });
  assert.equal(version(), migrationFiles().length);
  assert.equal(read('SELECT count(*) AS n FROM item')[0].n, items);
  assert.deepEqual(read("SELECT name FROM sqlite_master WHERE type = 'view' ORDER BY name").map((r) => r.name), [...VIEWS].sort());
  assert.ok(checkCatalog({ db: path }).ok);
  assert.deepEqual(migrateCatalog({ db: path }).applied, []);
});

test('the master copy is refused without --allow-master, and a newer database is refused', () => {
  const master = join(dir, 'interior-design', 'prod');
  mkdirSync(master, { recursive: true });
  assert.throws(() => migrateCatalog({ db: join(master, 'catalog.sqlite') }), /master copy/);
  const db = new DatabaseSync(path);
  db.exec('PRAGMA user_version = 99');
  db.close();
  assert.throws(() => migrateCatalog({ db: path }), /newer than this code/);
});
