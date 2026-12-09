#!/usr/bin/env node
// AD-110: display-only names; apply to the preview catalogue after a separate naming review.
//
//   node scripts/catalog/name-style-models.mjs --db <catalogue copy>                                   print the operations
//   node scripts/catalog/name-style-models.mjs --db <catalogue copy> --apply --by <name> --reviewer <name>
//
// AD-117: on the master only with CATALOG_ALLOW_MASTER=1 (SRE), like approve-trial-models.mjs; the publish backs the
// master up first (backups/before-publish/, see catalog-admin.js) and publishes nothing when that backup fails.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const names = JSON.parse(readFileSync(new URL('../../catalog/model-style-names.json', import.meta.url), 'utf8'));
export function styleNameOps(db) {
  const ops = [];
  for (const model of ['glam', 'globe']) {
    const id = `model:${model}`, name = names[model];
    for (const table of ['item', 'variant']) {
      const key = table === 'item' ? { id } : { item_id: id, idx: 0 };
      const where = Object.keys(key).map(k => `${k} = ?`).join(' AND ');
      const row = db.prepare(`SELECT name FROM ${table} WHERE ${where}`).get(...Object.values(key));
      if (!row) throw new Error(`${table} ${id} is missing`);
      if (row.name !== name) ops.push({ op: 'update', table, key, values: { name } });
    }
  }
  return ops;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const arg = name => args[args.indexOf(name) + 1];
  const dbPath = args.includes('--db') && arg('--db');
  const { openCatalogWriter, admin } = await import('../../server/catalog-admin.js');
  const { isMasterPath } = await import('../../server/catalog-db.js');
  const master = dbPath && isMasterPath(resolve(dbPath));
  if (!dbPath || (master && process.env.CATALOG_ALLOW_MASTER !== '1')) throw new Error('Use --db <preview copy>; the master is never changed by this script');
  const db = openCatalogWriter({ dbPath });
  try {
    const ops = styleNameOps(db);
    if (!args.includes('--apply')) console.log(JSON.stringify(ops, null, 2));
    else if (!ops.length) console.log('Names are already current');
    else {
      if (!args.includes('--by') || !args.includes('--reviewer')) throw new Error('--apply requires the author and the actual naming reviewer');
      const actor = arg('--by'), reviewer = arg('--reviewer'), now = new Date().toISOString();
      const { id } = admin.create(db, { actor, now, title: 'AD-110: independent sofa and pendant style names', ops });
      admin.submit(db, { actor, now, id });
      admin.approve(db, { actor: reviewer, now, id });
      console.log(JSON.stringify(admin.publish(db, { actor: reviewer, now, id })));
    }
  } finally { db.close(); }
}
