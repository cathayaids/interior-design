#!/usr/bin/env node
// AD-077: the change set that approves the trial products' models after 3D looked at each one
// (catalog/reviews/AD-077-trial-models.json: size against the supplier's stated size, front +z, materials, triangles).
// Only models with verdict "approve" are approved, and only the exact file that was reviewed (file and sha256 must
// still match the catalogue). reviewed_by is the reviewer in the file; the change set still needs a different approver.
//
//   node scripts/catalog/approve-trial-models.mjs --db <catalogue copy>                                   print the operations
//   node scripts/catalog/approve-trial-models.mjs --db <catalogue copy> --apply --by <name> --reviewer <name>
//
// On the master only with CATALOG_ALLOW_MASTER=1 (SRE); the publish backs it up first.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const REVIEW = new URL('../../catalog/reviews/AD-077-trial-models.json', import.meta.url);
export const loadReview = (url = REVIEW) => JSON.parse(readFileSync(url, 'utf8'));

/** Update operations approving each reviewed model that is not approved yet. Throws when the catalogue's file differs. */
export function approvalOps(db, review = loadReview()) {
  const ops = [];
  for (const m of review.models) {
    if (m.verdict !== 'approve') continue;
    const asset = db.prepare('SELECT review_state, file, file_sha256 FROM asset WHERE id = ?').get(m.asset);
    if (!asset) throw new Error(`${m.asset} is not in this catalogue`);
    if (asset.review_state === 'approved') continue;
    if (asset.file !== m.file || asset.file_sha256 !== m.sha256) {
      throw new Error(`${m.asset}: the catalogue has ${asset.file}, but ${m.file} was reviewed; review the new file first`);
    }
    ops.push({ op: 'update', table: 'asset', key: { id: m.asset },
      values: { review_state: 'approved', reviewed_by: review.reviewedBy, reviewed_at: review.reviewedAt } });
  }
  return ops;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const arg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
  const { openCatalogWriter, admin } = await import('../../server/catalog-admin.js');
  const { isMasterPath } = await import('../../server/catalog-db.js');
  try {
    const dbPath = arg('--db');
    if (!dbPath) throw new Error('usage: approve-trial-models.mjs --db <catalogue copy> [--apply --by <name> --reviewer <name>]');
    if (args.includes('--apply') && isMasterPath(resolve(dbPath)) && process.env.CATALOG_ALLOW_MASTER !== '1') {
      throw new Error('this is the master catalogue: SRE applies it there after a backup (CATALOG_ALLOW_MASTER=1)');
    }
    const db = openCatalogWriter({ dbPath });
    try {
      const ops = approvalOps(db);
      if (!args.includes('--apply')) { console.log(JSON.stringify(ops, null, 1)); process.exit(0); }
      if (!ops.length) { console.log('nothing to approve: every reviewed model is approved already'); process.exit(0); }
      const by = arg('--by'), reviewer = arg('--reviewer');
      if (!by || !reviewer) throw new Error('--apply needs --by and --reviewer (two different people)');
      const now = new Date().toISOString();
      const { id } = admin.create(db, { actor: by, now, title: `AD-077: 核准 ${ops.length} 件試用商品的模型`, ops });
      admin.submit(db, { actor: by, now, id });
      admin.approve(db, { actor: reviewer, now, id });
      const published = admin.publish(db, { actor: reviewer, now, id });
      console.log(`published change set ${id} as ${published.revision}`);
    } finally { db.close(); }
  } catch (error) {
    console.error(`approve trial models: ${error.message}`);
    process.exit(1);
  }
}
