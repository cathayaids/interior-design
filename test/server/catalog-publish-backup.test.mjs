// AD-073 (user decision 2026-12-02): every publish to the master is backed up first; no backup, no publish.
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, describe, test } from 'node:test';
import { FIXTURE, fixtureHeader, seedCatalog } from '../../scripts/catalog-fixture.mjs';
import { admin, backupCatalogue, backupDirFor, openCatalogWriter } from '../../server/catalog-admin.js';

const BASE = fixtureHeader(readFileSync(FIXTURE, 'utf8')).revision;   // the test catalogue's revision
const NEXT = BASE + 1;
let dir;
before(() => { dir = realpathSync(mkdtempSync(join(tmpdir(), 'catalog-backup-'))); });
after(() => rmSync(dir, { recursive: true, force: true }));

const rename = (db, name) => {
  const { id } = admin.create(db, { actor: '3D', now: 'now', title: name, ops: [{ op: 'update', table: 'item', key: { id: 'lib:coffee' }, values: { name } }] });
  admin.submit(db, { actor: '3D', now: 'now', id });
  admin.approve(db, { actor: 'PO', now: 'now', id });
  return id;
};
const head = (path) => {
  const db = new DatabaseSync(path, { readOnly: true });
  try { return { revision: db.prepare('SELECT max(revision) AS r FROM catalog_revision').get().r, name: db.prepare("SELECT name FROM item WHERE id = 'lib:coffee'").get().name }; }
  finally { db.close(); }
};

describe('backup before publishing', () => {
  test('the master backs up into backups/before-publish/ next to prod/ (not where catalog-backup.sh looks for the newest); a copy does not, unless CATALOG_BACKUP_DIR says so', () => {
    const prod = join(dir, 'share/prod');
    mkdirSync(prod, { recursive: true });
    const env = { CATALOG_PROD_DIR: prod };
    assert.equal(backupDirFor(join(prod, 'catalog.sqlite'), env), join(dir, 'share/backups/before-publish'));
    assert.equal(backupDirFor(join(dir, 'share/preview/catalog.sqlite'), env), null);
    assert.equal(backupDirFor(join(dir, 'copy.sqlite'), { ...env, CATALOG_BACKUP_DIR: join(dir, 'b') }), join(dir, 'b'));
  });

  test('a publish leaves a checked copy of the catalogue as it was just before, named after the new revision', () => {
    const path = join(dir, 'one.sqlite'), backups = join(dir, 'backups-one');
    seedCatalog({ db: path });
    const db = openCatalogWriter({ dbPath: path });
    const quiet = console.log;
    console.log = () => {};
    try {
      const id = rename(db, '茶几 A');
      assert.equal(admin.publish(db, { actor: 'PO', now: '2026-12-02T15:00:00.000Z', id }, { backupDir: backups }).revision, `r${NEXT}`);
    } finally { db.close(); console.log = quiet; }
    const files = readdirSync(backups);
    assert.equal(files.length, 1);
    assert.match(files[0], new RegExp(`^catalog-\\d{8}-\\d{4}-publish-r${NEXT}\\.sqlite$`));
    assert.deepEqual(head(join(backups, files[0])), { revision: BASE, name: '木腳茶几' });
    assert.deepEqual(head(path), { revision: NEXT, name: '茶几 A' });
    assert.equal(statSync(join(backups, files[0])).mode & 0o777, 0o600);
  });

  test('when the backup fails nothing is published and the change set stays approved', () => {
    const path = join(dir, 'two.sqlite'), blocked = join(dir, 'not-a-folder');
    seedCatalog({ db: path });
    writeFileSync(blocked, 'a file where the backup folder should be');
    const db = openCatalogWriter({ dbPath: path });
    try {
      const id = rename(db, '茶几 B');
      assert.throws(() => admin.publish(db, { actor: 'PO', now: 'now', id }, { backupDir: blocked }), (e) => e.code === 'backup-failed' && e.status === 503);
      assert.equal(admin.get(db, { id }).state, 'approved');
    } finally { db.close(); }
    assert.deepEqual(head(path), { revision: BASE, name: '木腳茶几' });
  });

  test('a publish that fails its checks leaves no backup behind', () => {
    const path = join(dir, 'three.sqlite'), backups = join(dir, 'backups-three');
    seedCatalog({ db: path });
    const db = openCatalogWriter({ dbPath: path });
    try {
      const { id } = admin.create(db, { actor: '3D', now: 'now', title: 'twice', ops: [{ op: 'update', table: 'item', key: { id: 'lib:coffee' }, values: { name: 'x' } }] });
      admin.submit(db, { actor: '3D', now: 'now', id });
      admin.approve(db, { actor: 'PO', now: 'now', id });
      db.exec("UPDATE change_set SET pending_json = '[{\"op\":\"update\",\"table\":\"item\",\"key\":{\"id\":\"lib:nope\"},\"values\":{\"name\":\"x\"}}]' WHERE id = " + id);
      assert.throws(() => admin.publish(db, { actor: 'PO', now: 'now', id }, { backupDir: backups }), (e) => e.code === 'checks-failed');
    } finally { db.close(); }
    assert.deepEqual(readdirSync(backups), []);
  });

  test('two publishes in the same minute for the same revision: each backup is its own file, nothing overwritten', () => {
    const path = join(dir, 'four.sqlite'), backups = join(dir, 'backups-four');
    seedCatalog({ db: path });
    const db = openCatalogWriter({ dbPath: path });
    try {
      const when = new Date(2026, 11, 2, 15, 0);
      const a = backupCatalogue(db, { dir: backups, revision: NEXT, date: when });
      const b = backupCatalogue(db, { dir: backups, revision: NEXT, date: when });
      assert.notEqual(a, b);
      assert.deepEqual(readdirSync(backups).sort(), [`catalog-20261202-1500-publish-r${NEXT}-2.sqlite`, `catalog-20261202-1500-publish-r${NEXT}.sqlite`]);
    } finally { db.close(); }
  });

  test('a publish overtaken after its backup is refused and removes only its own backup; the winner\'s stays', () => {
    const path = join(dir, 'five.sqlite'), backups = join(dir, 'backups-five');
    seedCatalog({ db: path });
    const first = openCatalogWriter({ dbPath: path }), second = openCatalogWriter({ dbPath: path });
    const quiet = console.log;
    console.log = () => {};
    let mine, theirs;
    try {
      const late = rename(second, '茶几 late');
      const early = rename(first, '茶几 early');
      assert.throws(() => admin.publish(second, { actor: 'PO', now: 'now', id: late }, { backupDir: backups, afterBackup: (own) => {
        mine = own;
        // The other publish backs up (same minute, same target r3) and commits in between.
        assert.equal(admin.publish(first, { actor: 'PO', now: '2026-12-02T15:00:00.000Z', id: early }, { backupDir: backups }).revision, `r${NEXT}`);
        theirs = readdirSync(backups).map((f) => join(backups, f)).find((f) => f !== own);
      } }), (e) => e.code === 'busy');
      assert.equal(admin.get(second, { id: late }).state, 'approved');
    } finally { first.close(); second.close(); console.log = quiet; }
    assert.ok(mine && theirs && mine !== theirs);
    assert.deepEqual(readdirSync(backups).map((f) => join(backups, f)), [theirs]);
    assert.deepEqual(head(theirs), { revision: BASE, name: '木腳茶几' });
    assert.deepEqual(head(path), { revision: NEXT, name: '茶几 early' });
  });
});
