// AD-115: db:migrate refuses duplicate migration numbers, and the renumbered 0005/0006 run cleanly on
//   - a fresh database,
//   - a database that ran our files under their old names 0003_project_import_receipt / 0004_room_edit_receipts,
//   - a database that has only main's 0001–0004 (like main's shared database before the merge).
// The database cases need the local test Postgres (docker compose up -d db) and are skipped without it, like rooms-sql.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, before, describe, test } from 'node:test';
import pg from 'pg';
import { assertUniqueNumbers, migrate, migrationFiles } from '../../scripts/db-migrate.mjs';
import { DEFAULT_TEST_URL, recreateTestDatabase } from '../../scripts/db-test-reset.mjs';

const MIGRATIONS = new URL('../../db/migrations/', import.meta.url);
const LEGACY = new URL('./fixtures/legacy-migrations/', import.meta.url);
const MAIN_FILES = ['0001_init.sql', '0002_room_state_shape.sql', '0003_photo_renders.sql', '0004_ai_request_quota.sql'];
const OURS = ['0005_project_import_receipt.sql', '0006_room_edit_receipts.sql'];
const quiet = { log() {} };

const tempDirs = [];
function migrationDir(files) {
  const dir = mkdtempSync(join(tmpdir(), 'ad115-migrations-'));
  tempDirs.push(dir);
  for (const [name, sql] of Object.entries(files)) writeFileSync(join(dir, name), sql);
  return pathToFileURL(`${dir}/`);
}
function mainOnlyDir() {
  const dir = mkdtempSync(join(tmpdir(), 'ad115-main-'));
  tempDirs.push(dir);
  for (const name of MAIN_FILES) copyFileSync(new URL(name, MIGRATIONS), join(dir, name));
  return pathToFileURL(`${dir}/`);
}
after(() => { for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true }); });

describe('duplicate migration numbers', () => {
  test('the repository has no duplicate numbers, and main\'s 0001–0004 come first', async () => {
    assert.deepEqual(await migrationFiles(), [...MAIN_FILES, ...OURS]);
  });

  test('two files with one number are refused, naming both', () => {
    assert.throws(() => assertUniqueNumbers(['0001_a.sql', '0003_b.sql', '0003_c.sql', '0004_d.sql']),
      /migration numbers must be unique: 0003_b\.sql and 0003_c\.sql/);
    assert.throws(() => assertUniqueNumbers(['0003_a.sql', '0003_b.sql', '0004_c.sql', '0004_d.sql']),
      /0003_a\.sql and 0003_b\.sql; 0004_c\.sql and 0004_d\.sql/);
    assert.doesNotThrow(() => assertUniqueNumbers(['0001_a.sql', '0002_b.sql', '0010_c.sql']));
  });

  test('migrate refuses a clash before it connects', async () => {
    const dir = migrationDir({ '0001_a.sql': 'select 1;', '0001_b.sql': 'select 1;' });
    // Port 1 has no server: reaching it would fail with a connection error, not the clash.
    await assert.rejects(migrate('postgres://interior@127.0.0.1:1/never_test', { ...quiet, dir }),
      /migration numbers must be unique: 0001_a\.sql and 0001_b\.sql/);
  });
});

const base = new URL(process.env.TEST_DATABASE_URL || DEFAULT_TEST_URL);
base.pathname = '/interior_migrate_test';
let url = null;
try { url = await recreateTestDatabase(base.href); } catch (error) {
  if (error.code === 'NON_LOCAL_DATABASE') throw error;   // never skip quietly past the guard
  console.log(`# skipped: no local test database (${error.code ?? error.message})`);
}

describe('renumbered migrations against Postgres', { skip: !url }, () => {
  async function withClient(fn) {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try { return await fn(client); } finally { await client.end(); }
  }
  const one = (client, sql, params) => client.query(sql, params).then((r) => r.rows[0]);
  const PROJECT_ID = `p_${'a'.repeat(22)}`;

  /** The schema our two migrations own, the same whichever way the database got there. */
  async function assertReceiptSchema(client) {
    const columns = (await client.query(`select table_name, column_name, data_type from information_schema.columns
      where (table_name, column_name) in (('projects', 'import_receipt'), ('layout_events', 'operation_id'),
        ('layout_events', 'request_sha256'), ('layout_events', 'receipt')) order by 1, 2`)).rows;
    assert.deepEqual(columns.map((c) => `${c.table_name}.${c.column_name}:${c.data_type}`), [
      'layout_events.operation_id:uuid', 'layout_events.receipt:jsonb', 'layout_events.request_sha256:bytea',
      'projects.import_receipt:jsonb',
    ]);
    const checks = await one(client, `select count(*)::int as n from pg_constraint where conrelid = 'layout_events'::regclass
      and contype = 'c' and (pg_get_constraintdef(oid) like '%request_sha256%' or pg_get_constraintdef(oid) like '%receipt%')`);
    assert.equal(checks.n, 2, 'one check each for request_sha256 and receipt, not doubled');
    const index = await one(client, `select indexdef from pg_indexes where indexname = 'layout_events_operation'`);
    assert.match(index.indexdef, /UNIQUE INDEX layout_events_operation .*\(project_id, operation_id\) WHERE \(operation_id IS NOT NULL\)/);
  }

  test('fresh database: all six run in number order, a second run applies nothing', async () => {
    await recreateTestDatabase(url);
    assert.deepEqual(await migrate(url, quiet), [...MAIN_FILES, ...OURS]);
    await withClient(async (client) => {
      const names = (await client.query('select name from schema_migrations order by name')).rows.map((r) => r.name);
      assert.deepEqual(names, [...MAIN_FILES, ...OURS]);
      await assertReceiptSchema(client);
    });
    assert.deepEqual(await migrate(url, quiet), []);
  });

  test('database that ran the old 0003/0004 names: 0005/0006 apply without error and keep the data', async () => {
    await recreateTestDatabase(url);
    assert.deepEqual(await migrate(url, { ...quiet, dir: mainOnlyDir() }), MAIN_FILES);
    await withClient(async (client) => {
      // What the old runner did with our files: run them and record their old names and hashes.
      for (const name of ['0003_project_import_receipt.sql', '0004_room_edit_receipts.sql']) {
        const sql = readFileSync(new URL(name, LEGACY), 'utf8');
        await client.query(sql);
        await client.query('insert into schema_migrations (name, sha256) values ($1, $2)',
          [name, createHash('sha256').update(sql).digest('hex')]);
      }
      await client.query(`insert into projects (id, name, owner_key_hash, catalog_version, import_receipt)
        values ($1, '舊資料庫', $2, 'c1', '{"kept": true}')`, [PROJECT_ID, Buffer.alloc(32, 1)]);
    });

    assert.deepEqual(await migrate(url, quiet), OURS);
    await withClient(async (client) => {
      const names = (await client.query('select name from schema_migrations order by name')).rows.map((r) => r.name);
      assert.deepEqual(names, ['0001_init.sql', '0002_room_state_shape.sql', '0003_photo_renders.sql',
        '0003_project_import_receipt.sql', '0004_ai_request_quota.sql', '0004_room_edit_receipts.sql', ...OURS]);
      await assertReceiptSchema(client);
      assert.deepEqual((await one(client, 'select import_receipt from projects where id = $1', [PROJECT_ID])).import_receipt, { kept: true });
    });
    assert.deepEqual(await migrate(url, quiet), []);
  });

  test('database with only main\'s 0001–0004 (main\'s shared database before the merge): 0005/0006 are added', async () => {
    await recreateTestDatabase(url);
    assert.deepEqual(await migrate(url, { ...quiet, dir: mainOnlyDir() }), MAIN_FILES);
    assert.deepEqual(await migrate(url, quiet), OURS);
    await withClient(assertReceiptSchema);
    assert.deepEqual(await migrate(url, quiet), []);
  });

  after(async () => {
    const admin = new URL(url);
    admin.pathname = '/postgres';
    const client = new pg.Client({ connectionString: admin.href });
    await client.connect();
    try { await client.query('drop database if exists interior_migrate_test with (force)'); } finally { await client.end(); }
  });
});
