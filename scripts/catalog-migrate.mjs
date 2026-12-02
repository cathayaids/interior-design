#!/usr/bin/env node
// Bring an existing furniture catalogue database up to the newest schema (catalog/migrations/NNNN_*.sql).
//
//   npm run catalog:migrate -- --db <catalog.sqlite> [--dry-run] [--allow-master]
//
// PRAGMA user_version is the number of migrations applied; each migration file sets it. Only the missing ones run, in
// order, in one transaction: either all of them are applied or none. A database newer than this code is refused.
// The master copy (…/interior-design/prod/) is refused unless --allow-master: that is for SRE only, after a backup
// (local-catalog-sqlite.md §7). Run catalog:check afterwards.
// Exit code: 0 done (or nothing to do), 1 failed, 2 bad arguments.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isMasterPath } from '../server/catalog-db.js';

const MIGRATIONS = fileURLToPath(new URL('../catalog/migrations/', import.meta.url));

export function migrationFiles() {
  return readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();
}

/** Returns { from, to, applied, pending } (file names; a dry run applies nothing). Throws for an unknown newer version or a master path without allowMaster. */
export function migrateCatalog({ db: dbPath, dryRun = false, allowMaster = false, env = process.env }) {
  if (isMasterPath(dbPath, env) && !allowMaster) throw new Error(`${dbPath} is the master copy; only SRE may migrate it, after a backup (--allow-master)`);
  if (!existsSync(dbPath)) throw new Error(`no database at ${dbPath}`);
  const files = migrationFiles();
  const db = new DatabaseSync(dbPath, { readOnly: dryRun });
  try {
    const from = Object.values(db.prepare('PRAGMA user_version').get())[0];
    if (from > files.length) throw new Error(`database is at schema ${from}, newer than this code (${files.length})`);
    files.forEach((f, i) => { if (Number(f.slice(0, 4)) !== i + 1) throw new Error(`migration ${f} is out of sequence`); });
    const pending = files.slice(from);
    if (dryRun || pending.length === 0) return { from, to: from, applied: [], pending };
    db.exec('PRAGMA foreign_keys = ON; BEGIN IMMEDIATE');
    try {
      for (const f of pending) db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
      const to = Object.values(db.prepare('PRAGMA user_version').get())[0];
      if (to !== files.length) throw new Error(`after the migrations user_version is ${to}, expected ${files.length}`);
      const fk = db.prepare('PRAGMA foreign_key_check').all();
      if (fk.length) throw new Error(`foreign key check failed: ${JSON.stringify(fk[0])}`);
      db.exec('COMMIT');
      return { from, to, applied: pending, pending: [] };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  } finally {
    db.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--db');
  const dbPath = i >= 0 ? args[i + 1] : undefined;
  if (!dbPath) { console.error('usage: npm run catalog:migrate -- --db <catalog.sqlite> [--dry-run] [--allow-master]'); process.exit(2); }
  try {
    const r = migrateCatalog({ db: dbPath, dryRun: args.includes('--dry-run'), allowMaster: args.includes('--allow-master') });
    if (args.includes('--dry-run')) console.log(`schema ${r.from}; would apply: ${r.pending.join(', ') || 'nothing'}`);
    else console.log(r.applied.length ? `schema ${r.from} → ${r.to}: applied ${r.applied.join(', ')}` : `schema ${r.from}: already current`);
  } catch (error) {
    console.error(`catalog:migrate: ${error.message}`);
    process.exit(1);
  }
}
