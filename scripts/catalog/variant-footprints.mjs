#!/usr/bin/env node
// AD-078: the change set that fills variant.footprint_json (migration 0005) from the sizes the page keeps in
// prototype/fast-route/lib/edit-furniture-catalog.js, for variants that have neither w/d/h nor a footprint yet:
// 餐桌第 1、2 款、書桌第 1 款（只有深）、地毯第 1 款. Converted to the catalogue frame with catalogueFootprint().
//
//   node scripts/catalog/variant-footprints.mjs --db <catalogue copy>                                   print the operations
//   node scripts/catalog/variant-footprints.mjs --db <catalogue copy> --apply --by <name> --reviewer <name>
//
// On the master only with CATALOG_ALLOW_MASTER=1 (SRE, after migrating it to schema 5); the publish backs it up first.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { catalogueFootprint } from '../../prototype/fast-route/lib/catalog-frame.js';
import { piecesFor, variantSize } from '../../prototype/fast-route/lib/edit-furniture-catalog.js';

const SPACES = ['客廳', '臥室', '餐廳', '廚房', '衛浴', '書房'];
const mm = (m) => Math.round(m * 1000);

/** The footprint { w_mm?, d_mm? } of a page size override: { sx, sz } in the layout frame, or { depth }. */
export function footprintOf(key, size) {
  if (size.depth !== undefined) return { d_mm: mm(size.depth) };
  const { w, d } = catalogueFootprint(key, { w: mm(size.sx), d: mm(size.sz) });
  return { w_mm: w, d_mm: d };
}

/** Update operations for every variant the page sizes that the catalogue has no size for yet. */
export function variantFootprintOps(db) {
  const found = new Map();
  for (const space of SPACES) {
    for (const [key, piece] of Object.entries(piecesFor(space))) {
      (piece.variants ?? []).forEach((_, idx) => {
        const size = variantSize(space, key, idx);
        if (!size) return;
        const footprint = footprintOf(key, size), id = `${key} ${idx}`;
        if (found.has(id) && JSON.stringify(found.get(id).footprint) !== JSON.stringify(footprint)) {
          throw new Error(`${id}: the page sizes it differently by room`);
        }
        found.set(id, { item_id: `piece:${key}`, idx, footprint });
      });
    }
  }
  const ops = [];
  for (const { item_id, idx, footprint } of found.values()) {
    const v = db.prepare('SELECT w_mm, footprint_json FROM variant WHERE item_id = ? AND idx = ?').get(item_id, idx);
    if (!v || v.w_mm != null || v.footprint_json != null) continue;
    ops.push({ op: 'update', table: 'variant', key: { item_id, idx }, values: { footprint_json: footprint } });
  }
  return ops.sort((a, b) => a.key.item_id.localeCompare(b.key.item_id) || a.key.idx - b.key.idx);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const arg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
  const { openCatalogWriter, admin } = await import('../../server/catalog-admin.js');
  const { isMasterPath } = await import('../../server/catalog-db.js');
  try {
    const dbPath = arg('--db');
    if (!dbPath) throw new Error('usage: variant-footprints.mjs --db <catalogue copy> [--apply --by <name> --reviewer <name>]');
    if (args.includes('--apply') && isMasterPath(resolve(dbPath)) && process.env.CATALOG_ALLOW_MASTER !== '1') {
      throw new Error('this is the master catalogue: SRE applies it there after migrating it (CATALOG_ALLOW_MASTER=1)');
    }
    const db = openCatalogWriter({ dbPath });
    try {
      const ops = variantFootprintOps(db);
      if (!args.includes('--apply')) { console.log(JSON.stringify(ops, null, 1)); process.exit(0); }
      if (!ops.length) { console.log('nothing to fill: every variant the page sizes has its size in the catalogue'); process.exit(0); }
      const by = arg('--by'), reviewer = arg('--reviewer');
      if (!by || !reviewer) throw new Error('--apply needs --by and --reviewer (two different people)');
      const now = new Date().toISOString();
      const { id } = admin.create(db, { actor: by, now, title: 'AD-078: 餐桌 1、2、書桌 1、地毯 1 的款式尺寸（footprint_json）', ops });
      admin.submit(db, { actor: by, now, id });
      admin.approve(db, { actor: reviewer, now, id });
      const published = admin.publish(db, { actor: reviewer, now, id });
      console.log(`published change set ${id} as ${published.revision}`);
    } finally { db.close(); }
  } catch (error) {
    console.error(`variant footprints: ${error.message}`);
    process.exit(1);
  }
}
