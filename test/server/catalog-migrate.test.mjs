// AD-071: catalog:migrate brings an existing catalogue up to date (the master copy was built at schema 2).
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, test } from 'node:test';
import { migrateCatalog, migrationFiles } from '../../scripts/catalog-migrate.mjs';
import { checkCatalog } from '../../scripts/catalog-check.mjs';

let dir, path;
const VIEWS = ['mock_quote_product', 'style_set', 'style_set_item', 'public_asset', 'public_asset_tag', 'public_asset_surface'];
const read = (sql) => { const db = new DatabaseSync(path, { readOnly: true }); try { return db.prepare(sql).all(); } finally { db.close(); } };
const version = () => Object.values(read('PRAGMA user_version')[0])[0];

before(() => {
  dir = mkdtempSync(join(tmpdir(), 'catalog-migrate-'));
  path = join(dir, 'catalog.sqlite');
  // Like the master copy built on 2026-12-02: migrations 0001–0002 and some data.
  const db = new DatabaseSync(path);
  for (const f of migrationFiles().slice(0, 2)) db.exec(readFileSync(new URL(`../../catalog/migrations/${f}`, import.meta.url), 'utf8'));
  db.exec(`INSERT INTO licence VALUES ('CC0-1.0', 'CC0 1.0', 'https://creativecommons.org/publicdomain/zero/1.0/', 0);
    INSERT INTO change_set (id, title, state, created_by, created_utc, updated_utc) VALUES (1, 'import', 'published', 'test', 'now', 'now');
    INSERT INTO catalog_revision VALUES (1, 1, 'test', 'now');`);
  db.close();
});
after(() => rmSync(dir, { recursive: true, force: true }));

test('a dry run lists the missing migrations and changes nothing', () => {
  const r = migrateCatalog({ db: path, dryRun: true });
  assert.deepEqual(r, { from: 2, to: 2, applied: [], pending: migrationFiles().slice(2) });
  assert.ok(r.pending.includes('0003_compat_views.sql') && r.pending.includes('0004_catalog_rules.sql'));
  assert.equal(version(), 2);
});

test('only the missing migrations run, in one go; the data stays and catalog:check passes; a second run does nothing', () => {
  assert.deepEqual(migrateCatalog({ db: path }), { from: 2, to: migrationFiles().length, applied: migrationFiles().slice(2), pending: [] });
  assert.equal(version(), migrationFiles().length);
  assert.deepEqual(read('SELECT id FROM licence').map((r) => r.id), ['CC0-1.0']);
  assert.deepEqual(read("SELECT name FROM sqlite_master WHERE type = 'view' ORDER BY name").map((r) => r.name), [...VIEWS].sort());
  assert.deepEqual(read('SELECT * FROM catalog_writer').map((r) => ({ ...r })), [{ id: 1, revision: null }]);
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
