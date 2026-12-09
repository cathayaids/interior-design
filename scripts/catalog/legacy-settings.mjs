#!/usr/bin/env node
// AD-073: the two catalogue settings the transitional catalog.js and library.json need beyond the catalogue's own
// columns, taken once from the files as they were before the switch (catalog/legacy/baseline/).
//
//   legacyCatalog  order and page-only fields of catalog.js: the style shortcut order, each part's option order and
//                  label position, the rug's `round`, the order of FURN, MODELS and LOOKS, each piece's style order,
//                  and the slot of models drawn in code. Removed when the page reads GET /api/catalog-document (AD-075).
//   libraryAtlas   library.json as baked by 3D (thumbnail atlas cells, display sizes in metres), plus atlasSha256 of
//                  library-thumbs.webp so the generator can tell that the atlas and its metadata are from one bake.
//                  Owned by 3D; a new bake changes both together.
//
//   node scripts/catalog/legacy-settings.mjs --db <catalogue copy>                         print the change set
//   node scripts/catalog/legacy-settings.mjs --db <copy> --apply --by <name> --reviewer <name>   publish it there
//
// Never point --apply at the master: SRE applies it there after a backup, with the user's approval.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const BASELINE = join(REPO, 'catalog/legacy/baseline');
export const ATLAS = join(REPO, 'prototype/fast-route/assets/library/library-thumbs.webp');

/** HB_CATALOG of a catalog.js text, run as the page runs it. */
export function runCatalogScript(text, { strict = true } = {}) {
  const window = {};
  const context = vm.createContext({ window, console: { assert: (ok, msg) => { if (!ok && strict) throw new Error(msg); }, log() {} } });
  vm.runInContext(text, context);
  return { cat: window.HB_CATALOG, context, window };
}

export const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

/** { legacyCatalog, libraryAtlas } from the baseline files. */
export function legacySettings({ baseline = BASELINE, atlas = ATLAS } = {}) {
  const { cat } = runCatalogScript(readFileSync(join(baseline, 'catalog.js'), 'utf8'));
  const library = JSON.parse(readFileSync(join(baseline, 'library.json'), 'utf8'));
  const codes = Object.entries(cat).filter(([k, v]) => /^[A-Z]{2}$/.test(k) && typeof v === 'string');
  const codeOf = new Map(codes.map(([k, v]) => [v, k]));
  const extras = {};
  for (const p of cat.PARTS) for (const o of p.list) if (o.round !== undefined) extras[`${p.k}/${o.n}`] = { round: o.round };
  const legacyCatalog = {
    styles: codes.map(([k]) => k),
    parts: Object.fromEntries(cat.PARTS.map((p) => [p.k, { pin: p.pin, options: p.list.map((o) => `${p.k}/${o.n}`) }])),
    optionExtras: extras,
    furniture: Object.fromEntries(Object.values(cat.FURN).map((f) => [f.k, f.s.map((name) => codeOf.get(name))])),
    models: Object.fromEntries(Object.entries(cat.MODELS).map(([k, m]) => [k, library.items[k] ? {} : { slot: m.slot }])),
    looks: cat.LOOKS.map((lk) => `look:${codeOf.get(lk.style)}/${lk.name}`),
  };
  const { items, ...head } = library;
  const libraryAtlas = { ...head, atlasSha256: sha256(atlas), items };
  return { legacyCatalog, libraryAtlas };
}

/** Change-set operations that store both settings (insert, or update when the key is there). */
export function legacySettingOps(db, settings = legacySettings()) {
  return Object.entries(settings).map(([key, value]) => {
    const exists = db.prepare('SELECT 1 FROM catalog_setting WHERE key = ?').get(key);
    return { op: exists ? 'update' : 'insert', table: 'catalog_setting', key: { key }, values: { value_json: value } };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const arg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
  const { openCatalogWriter, admin } = await import('../../server/catalog-admin.js');
  const { isMasterPath } = await import('../../server/catalog-db.js');
  try {
    const dbPath = arg('--db');
    if (!dbPath) throw new Error('usage: legacy-settings.mjs --db <catalogue copy> [--apply --by <name> --reviewer <name>]');
    if (args.includes('--apply') && isMasterPath(resolve(dbPath)) && process.env.CATALOG_ALLOW_MASTER !== '1') {
      throw new Error('this is the master catalogue: SRE applies it there after a backup (CATALOG_ALLOW_MASTER=1)');
    }
    const db = openCatalogWriter({ dbPath });
    try {
      const ops = legacySettingOps(db);
      if (!args.includes('--apply')) { console.log(JSON.stringify(ops, null, 1)); process.exit(0); }
      const by = arg('--by'), reviewer = arg('--reviewer');
      if (!by || !reviewer) throw new Error('--apply needs --by and --reviewer (two different people)');
      const now = new Date().toISOString();
      const { id } = admin.create(db, { actor: by, now, title: 'AD-073: legacyCatalog and libraryAtlas for the transitional catalog.js and library.json', ops });
      admin.submit(db, { actor: by, now, id });
      admin.approve(db, { actor: reviewer, now, id });
      const published = admin.publish(db, { actor: reviewer, now, id });
      console.log(`published change set ${id} as ${published.revision}`);
    } finally { db.close(); }
  } catch (error) {
    console.error(`legacy settings: ${error.message}`);
    process.exit(1);
  }
}
