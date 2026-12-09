#!/usr/bin/env node
// AD-073: write the transitional catalog.js and library.json (server/catalog-legacy.js) from a furniture catalogue.
//
//   npm run catalog:generate                       from the test catalogue (catalog/fixtures/catalog.sql), seeded fresh;
//                                                  the SQLite is kept as catalog/test-catalog.sqlite for the read API
//   npm run catalog:generate -- --db <catalogue>   from that catalogue, read-only (a preview copy, or the master on publish)
//
// The source is always explicit: a CATALOG_DB_PATH left in a shell never changes what tests and builds generate.
// scripts/build-site.sh passes CATALOG_GENERATE_DB as --db when it is set (a preview server built from its copy).
//
// Runs first in scripts/build-site.sh (so the Vercel build and CI), the fast-route unit tests (pretest), the fast-route
// dev server (predev) and test:server. Writes into the repo, and into dist/ when a built site is there.
import { mkdtempSync, renameSync, rmSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { seedCatalog } from './catalog-fixture.mjs';
import { TEST_CATALOG } from '../server/catalog-db.js';
import { writeLegacyFiles } from '../server/catalog-legacy.js';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const arg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };

try {
  let dbPath = arg('--db');
  let source = dbPath ? relative(REPO, resolve(dbPath)) || dbPath : null;
  let scratch = null;
  if (!dbPath) {
    // One folder per run, next to its destination: two runs at once never share it, and the rename below is atomic.
    scratch = mkdtempSync(join(REPO, 'catalog/.seed-'));
    dbPath = join(scratch, 'catalog.sqlite');
    const { revision } = seedCatalog({ db: dbPath });
    source = `test catalogue r${revision} (catalog/fixtures/catalog.sql)`;
  }
  const db = new DatabaseSync(resolve(dbPath), { readOnly: true });
  let written;
  try { written = writeLegacyFiles(db, { dist: !args.includes('--no-dist') }); } finally {
    db.close();
    if (scratch) {
      renameSync(dbPath, TEST_CATALOG);   // readers holding the old file keep it until they close
      rmSync(scratch, { recursive: true, force: true });
    }
  }
  console.log(`catalog:generate from ${source}: ${written.join(', ')}`);
} catch (error) {
  console.error(`catalog:generate: ${error.message}`);
  process.exit(1);
}
