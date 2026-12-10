#!/usr/bin/env node
// AD-119: small read and backup steps that the deploy workflow runs ON the Fly machine. It depends on nothing but Node
// (node:sqlite), so CI can copy this one file to /tmp and run it against whatever image is deployed, old or new.
//
//   node catalog-fly-helper.mjs inventory --db /data/catalog.sqlite
//       prints one line: CATALOG_INVENTORY {"schema":5,"revision":5,"published":["0003-sofa-prices.json",…],
//                                            "dbBytes":…, "freeBytes":…}
//       schema = PRAGMA user_version (how many catalogue migrations ran); published = the change files (AD-121) whose
//       change set is published, read from the start of the change-set title. Opens the database read-only.
//   node catalog-fly-helper.mjs backup --db /data/catalog.sqlite --dir /data/backups/before-migrate --label <text>
//       VACUUM INTO <dir>/<UTC time>-<label>.sqlite, then integrity_check on the copy; prints
//       CATALOG_BACKUP {"path":…,"bytes":…}. Exit 1 when the copy is not "ok" (the copy is kept for a look).
// Run it as the user that owns /data (fly ssh console -u node), so the server can still write what it creates.
import { existsSync, mkdirSync, realpathSync, statSync, statfsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export const CHANGE_FILE = /^\d{4}-[a-z0-9-]{1,48}\.json$/;
const one = (db, sql) => Object.values(db.prepare(sql).get() ?? {})[0];
const hasTable = (db, name) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);

export function inventory(dbPath) {
  if (!existsSync(dbPath)) throw new Error(`no database at ${dbPath}`);
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const schema = one(db, 'PRAGMA user_version');
    const revision = hasTable(db, 'catalog_revision') ? (one(db, 'SELECT max(revision) FROM catalog_revision') ?? 0) : 0;
    const published = hasTable(db, 'change_set')
      ? [...new Set(db.prepare("SELECT title FROM change_set WHERE state = 'published'").all()
        .map((r) => String(r.title ?? '').split(' ')[0]).filter((f) => CHANGE_FILE.test(f)))].sort()
      : [];
    const fs = statfsSync(dirname(resolve(dbPath)));
    return { schema, revision, published, dbBytes: statSync(dbPath).size, freeBytes: fs.bavail * fs.bsize };
  } finally {
    db.close();
  }
}

export function backup(dbPath, dir, label, now = new Date()) {
  if (!existsSync(dbPath)) throw new Error(`no database at ${dbPath}`);
  if (!/^[A-Za-z0-9._-]{1,60}$/.test(label)) throw new Error('label: letters, digits, dot, dash, underscore (1–60)');
  mkdirSync(dir, { recursive: true });
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const path = join(dir, `${stamp}-${label}.sqlite`);
  if (existsSync(path)) throw new Error(`${path} already exists`);
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    db.prepare('VACUUM INTO ?').run(path);
  } finally {
    db.close();
  }
  const copy = new DatabaseSync(path, { readOnly: true });
  try {
    const check = one(copy, 'PRAGMA integrity_check');
    if (check !== 'ok') throw new Error(`integrity_check of ${path}: ${check}`);
  } finally {
    copy.close();
  }
  return { path, bytes: statSync(path).size };
}

// The same check as scripts/lib/is-main.mjs (real paths on both sides, so a symlinked path still runs), written out
// here because this file is copied to the machine alone and cannot import anything from the repo.
const real = (path) => { try { return realpathSync(path); } catch { return resolve(path); } };
const started = process.argv[1] && real(resolve(process.argv[1])) === real(fileURLToPath(import.meta.url));
if (started) {
  const [command, ...args] = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
  try {
    if (command === 'inventory' && opt('db')) {
      console.log(`CATALOG_INVENTORY ${JSON.stringify(inventory(opt('db')))}`);
    } else if (command === 'backup' && opt('db') && opt('dir') && opt('label')) {
      console.log(`CATALOG_BACKUP ${JSON.stringify(backup(opt('db'), opt('dir'), opt('label')))}`);
    } else {
      console.error('usage: catalog-fly-helper.mjs inventory --db <path> | backup --db <path> --dir <dir> --label <text>');
      process.exit(2);
    }
  } catch (error) {
    console.error(`catalog-fly-helper: ${error.message}`);
    process.exit(1);
  }
}
