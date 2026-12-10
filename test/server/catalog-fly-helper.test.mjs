// AD-119: scripts/catalog-fly-helper.mjs, the read and backup steps the deploy workflow runs on the Fly machine.
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, describe, test } from 'node:test';
import { backup, inventory } from '../../scripts/catalog-fly-helper.mjs';

const dirs = [];
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
function catalogue({ schema = 5, titles = [] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ad119-helper-'));
  dirs.push(dir);
  const path = join(dir, 'catalog.sqlite');
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE change_set (id INTEGER PRIMARY KEY, title TEXT, state TEXT);
           CREATE TABLE catalog_revision (revision INTEGER PRIMARY KEY);
           INSERT INTO catalog_revision VALUES (1), (2), (7);
           PRAGMA user_version = ${schema};`);
  const add = db.prepare('INSERT INTO change_set (title, state) VALUES (?, ?)');
  for (const [title, state] of titles) add.run(title, state);
  db.close();
  return { dir, path };
}

describe('catalog-fly-helper inventory', () => {
  test('reads schema, revision and the published change files only', () => {
    const { path } = catalogue({
      schema: 6,
      titles: [
        ['0003-sofa-prices-dec.json sha256:abcdef123456 #41 @1234567 AD-121', 'published'],
        ['0001-first.json sha256:000000000000 #12 @abcdef0 AD-121', 'published'],
        ['0001-first.json sha256:000000000000 #12 @abcdef0 AD-121', 'published'],
        ['0004-not-yet.json sha256:111111111111 #42 @7654321 AD-121', 'in_review'],
        ['AD-110: independent sofa and pendant style names', 'published'],
        ['0005_Bad.json something', 'published'],
      ],
    });
    const r = inventory(path);
    assert.equal(r.schema, 6);
    assert.equal(r.revision, 7);
    assert.deepEqual(r.published, ['0001-first.json', '0003-sofa-prices-dec.json']);
    assert.ok(r.dbBytes > 0 && r.freeBytes > 0);
  });

  test('a missing database is an error', () => {
    assert.throws(() => inventory('/nonexistent/catalog.sqlite'), /no database/);
  });
});

describe('catalog-fly-helper backup', () => {
  test('writes a checked copy with the same schema into a new folder', () => {
    const { dir, path } = catalogue({ schema: 5 });
    const r = backup(path, join(dir, 'backups', 'before-migrate'), 'schema5', new Date('2026-12-10T04:30:00.123Z'));
    assert.equal(r.path, join(dir, 'backups', 'before-migrate', '20261210T043000Z-schema5.sqlite'));
    const copy = new DatabaseSync(r.path, { readOnly: true });
    assert.equal(Object.values(copy.prepare('PRAGMA user_version').get())[0], 5);
    copy.close();
  });

  test('refuses an unsafe label and an existing file', () => {
    const { dir, path } = catalogue();
    assert.throws(() => backup(path, dir, '../x'), /label/);
    const when = new Date('2026-12-10T00:00:00Z');
    backup(path, join(dir, 'b'), 'one', when);
    assert.throws(() => backup(path, join(dir, 'b'), 'one', when), /already exists/);
    assert.ok(existsSync(join(dir, 'b', '20261210T000000Z-one.sqlite')));
  });
});

describe('catalog-fly-helper on the machine', () => {
  test('runs as one file copied alone (no repo imports), also through a symlinked path', () => {
    const { path } = catalogue({ schema: 5 });
    const dir = mkdtempSync(join(tmpdir(), 'ad119-helper-alone-'));
    dirs.push(dir);
    const copy = join(dir, 'catalog-fly-helper-run1-1-inventory.mjs');
    copyFileSync(resolve('scripts/catalog-fly-helper.mjs'), copy);
    symlinkSync(copy, join(dir, 'linked.mjs'));
    for (const file of [copy, join(dir, 'linked.mjs')]) {
      const r = spawnSync(process.execPath, ['--no-warnings', file, 'inventory', '--db', path], { cwd: dir, encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, /^CATALOG_INVENTORY \{"schema":5,/m, file);
    }
  });
});
