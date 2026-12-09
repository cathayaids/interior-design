#!/usr/bin/env node
// Check a furniture catalogue database and its model folder (after an import, a backup or a restore).
//
//   npm run catalog:check -- --db <catalog.sqlite> [--models-dir <dir>] [--json]
//
// What the product uses is asset.file + asset.file_sha256: every such file must exist in the model folder with that
// hash. asset_file is the record of every file known for an asset — the stored copies of asset.file and, from the
// 2026-11-26 snapshot, upstream source downloads (zip, original glb) that were never copied into models/. Those
// source records are listed for information and never fail the check (PO 2026-12-02).
//
// Exit code: 0 all good, 1 a check failed, 2 bad arguments. The database is opened read-only.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

const MIGRATIONS = new URL('../catalog/migrations/', import.meta.url);
const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

/** Returns { ok, checks: [{ name, ok, detail }], sourceRecords: [{ assetId, path }], outsidePublish: <changes without a revision> }. */
export function checkCatalog({ db: dbPath, modelsDir = null }) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  const checks = [];
  const add = (name, ok, detail = '') => checks.push({ name, ok, detail });
  try {
    const integrity = Object.values(db.prepare('PRAGMA integrity_check').get())[0];
    add('integrity_check', integrity === 'ok', integrity);
    const fk = db.prepare('PRAGMA foreign_key_check').all();
    add('foreign_key_check', fk.length === 0, fk.length ? `${fk.length} rows, first: ${JSON.stringify(fk[0])}` : '');
    const expected = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.*\.sql$/.test(f)).length;
    const version = Object.values(db.prepare('PRAGMA user_version').get())[0];
    add('schema version', version === expected, `user_version ${version}, migrations ${expected}`);
    const revision = db.prepare("SELECT max(revision) AS r FROM catalog_revision").get()?.r ?? null;
    add('published revision', Number.isInteger(revision), revision == null ? 'none' : `r${revision}`);

    const used = db.prepare('SELECT id, file, file_sha256 FROM asset WHERE file IS NOT NULL ORDER BY id').all();
    const bad = used.filter((a) => !/^[0-9a-f]{64}$/.test(a.file_sha256 ?? '') || !a.file.endsWith(`-${a.file_sha256.slice(0, 12)}.glb`));
    add('asset.file names carry their hash', bad.length === 0, bad.slice(0, 3).map((a) => a.id).join(', '));
    if (modelsDir) {
      const missing = [], wrong = [];
      for (const a of used) {
        const path = join(modelsDir, a.file);
        if (!existsSync(path)) missing.push(a.file);
        else if (sha256(path) !== a.file_sha256) wrong.push(a.file);
      }
      add('asset.file present in the model folder', missing.length === 0, missing.length ? `${missing.length} missing, first: ${missing[0]}` : `${used.length} files`);
      add('asset.file hash matches', wrong.length === 0, wrong.length ? `${wrong.length} differ, first: ${wrong[0]}` : '');
    }
    // asset_file rows that are not a stored copy of asset.file: source download records (information only).
    const sourceRecords = db.prepare(`SELECT f.asset_id AS assetId, f.path FROM asset_file f JOIN asset a ON a.id = f.asset_id
      WHERE a.file IS NULL OR f.path <> a.file ORDER BY f.asset_id, f.path`).all().map((r) => ({ ...r }));
    // Changes logged without a revision were made outside a publish (a manual fix, a migration): information for review.
    const outsidePublish = Object.values(db.prepare('SELECT count(*) FROM catalog_change WHERE revision IS NULL').get())[0];
    return { ok: checks.every((c) => c.ok), checks, sourceRecords, outsidePublish };
  } finally {
    db.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const arg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
  const dbPath = arg('--db');
  if (!dbPath || !existsSync(dbPath)) {
    console.error('usage: npm run catalog:check -- --db <catalog.sqlite> [--models-dir <dir>] [--json]');
    process.exit(2);
  }
  const modelsDir = arg('--models-dir') ?? null;
  if (modelsDir && !existsSync(modelsDir)) { console.error(`no model folder at ${modelsDir}`); process.exit(2); }
  const result = checkCatalog({ db: dbPath, modelsDir });
  if (args.includes('--json')) console.log(JSON.stringify(result, null, 2));
  else {
    for (const c of result.checks) console.log(`${c.ok ? 'ok  ' : 'FAIL'} ${c.name}${c.detail ? ` — ${c.detail}` : ''}`);
    if (!modelsDir) console.log('note: no --models-dir, model files not checked');
    console.log(`info: ${result.sourceRecords.length} asset_file rows are source download records, not product files`);
    console.log(`info: ${result.outsidePublish} logged changes were made outside a publish (catalog_change.revision is empty)`);
  }
  process.exit(result.ok ? 0 : 1);
}
