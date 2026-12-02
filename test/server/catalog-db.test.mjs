// AD-071: the server reads the furniture catalogue through server/catalog-db.js. Old readers (curate-space,
// product-model-api) run on the catalogue through the compatibility views (migration 0003) with the same results.
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import { after, before, describe, test } from 'node:test';
import { importCatalog } from '../../scripts/catalog-import.mjs';
import { CatalogConfigError, REPO_SEED, catalogConfig, isMasterPath } from '../../server/catalog-db.js';
import { isMasterPath as importMasterTest } from '../../scripts/catalog-import.mjs';
import { migrateCatalog } from '../../scripts/catalog-migrate.mjs';
import { createDemoCatalog } from '../../catalog/demo-catalog.mjs';
import { curateSpace } from '../../catalog/space-curator.mjs';
import { listFurniture, parseCurationInput } from '../../api/curate-space.js';
import { STYLES } from '../../prototype/fast-route/lib/taste.js';
import { furnitureCategories } from '../../prototype/fast-route/lib/furniture-catalog.js';

const repo = new URL('../../', import.meta.url);

describe('catalogue database setting (CATALOG_DB_PATH)', () => {
  let dir, prod, preview;
  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'catalog-db-'));
    prod = join(dir, 'prod'); preview = join(dir, 'preview');
    for (const d of [prod, preview, join(prod, 'models')]) mkdirSync(d, { recursive: true });
    writeFileSync(join(prod, 'catalog.sqlite'), '');
    writeFileSync(join(preview, 'catalog.sqlite'), '');
    symlinkSync(join(prod, 'catalog.sqlite'), join(dir, 'sneaky.sqlite'));
  });
  after(() => rmSync(dir, { recursive: true, force: true }));
  const config = (env) => catalogConfig({ CATALOG_PROD_DIR: prod, ...env });

  test('development without a path uses the repo seed; production refuses to start', () => {
    assert.deepEqual(config({}), { dbPath: REPO_SEED, modelsDir: null, source: 'repo-seed', production: false });
    assert.throws(() => config({ APP_ENV: 'production' }), (e) => e instanceof CatalogConfigError && /refusing to start/.test(e.message));
    assert.throws(() => config({ APP_ENV: 'production', CATALOG_DB_PATH: '  ' }), CatalogConfigError);
    // NODE_ENV does not decide production
    assert.equal(config({ NODE_ENV: 'production' }).source, 'repo-seed');
  });

  test('a set path must be absolute and exist; the model folder defaults to models next to it', () => {
    assert.throws(() => config({ CATALOG_DB_PATH: 'catalog.sqlite' }), /absolute/);
    assert.throws(() => config({ CATALOG_DB_PATH: join(dir, 'none.sqlite') }), /does not exist/);
    const c = config({ CATALOG_DB_PATH: join(preview, 'catalog.sqlite') });
    assert.equal(c.source, 'env');
    assert.ok(c.dbPath.endsWith('/preview/catalog.sqlite') && c.modelsDir.endsWith('/preview/models'));
  });

  test('only production may read the master copy, also through a symbolic link or the model folder', () => {
    const master = join(prod, 'catalog.sqlite');
    assert.throws(() => config({ CATALOG_DB_PATH: master }), /only APP_ENV=production/);
    assert.throws(() => config({ CATALOG_DB_PATH: join(dir, 'sneaky.sqlite') }), /only APP_ENV=production/);
    assert.throws(() => config({ CATALOG_DB_PATH: join(preview, 'catalog.sqlite'), CATALOG_MODELS_DIR: join(prod, 'models') }), /only APP_ENV=production/);
    assert.equal(config({ APP_ENV: 'production', CATALOG_DB_PATH: master }).source, 'env');
  });

  test('one master-copy test for the server, catalog:import and catalog:migrate, also for a CATALOG_PROD_DIR elsewhere', () => {
    const env = { CATALOG_PROD_DIR: prod };
    assert.equal(isMasterPath(join(prod, 'catalog.sqlite'), env), true);
    assert.equal(isMasterPath(join(dir, 'sneaky.sqlite'), env), true);      // a symbolic link into it
    assert.equal(isMasterPath(join(preview, 'catalog.sqlite'), env), false);
    assert.equal(isMasterPath('/var/lib/interior-design/prod/catalog.sqlite', env), true);   // the usual layout, wherever
    assert.equal(importMasterTest, isMasterPath);
    assert.throws(() => migrateCatalog({ db: join(dir, 'sneaky.sqlite'), env }), /master copy/);
  });

  test('the local server refuses to start on a wrong setting (exit 78) instead of failing later', () => {
    const run = (env) => spawnSync(process.execPath, ['scripts/dev-server.mjs'], {
      cwd: repo, env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', CATALOG_PROD_DIR: prod, ...env }, encoding: 'utf8', timeout: 20000,
    });
    const noPath = run({ APP_ENV: 'production' });
    assert.equal(noPath.status, 78, noPath.stderr);
    assert.match(noPath.stderr, /needs CATALOG_DB_PATH/);
    const preview5181 = run({ CATALOG_DB_PATH: join(prod, 'catalog.sqlite') });
    assert.equal(preview5181.status, 78, preview5181.stderr);
    assert.match(preview5181.stderr, /only APP_ENV=production/);
  });

  test('no reader names a database file of its own: they all go through server/catalog-db.js', () => {
    const files = ['api', 'server', 'scripts', 'catalog'].flatMap((d) => readdirSync(new URL(d, repo), { recursive: true })
      .filter((f) => /\.(m?js)$/.test(f)).map((f) => `${d}/${f}`));
    const allowed = new Set(['server/catalog-db.js', 'scripts/seed-demo-catalog.mjs']);
    const named = files.filter((f) => !allowed.has(f) && readFileSync(new URL(f, repo), 'utf8').includes('asset-catalog.sqlite'));
    assert.deepEqual(named, []);
    for (const f of ['api/curate-space.js', 'scripts/product-model-api.mjs']) {
      assert.match(readFileSync(new URL(f, repo), 'utf8'), /from '\.\.\/server\/catalog-db\.js'/, f);
    }
  });
});

describe('curate-space on the catalogue (compatibility views)', () => {
  let dir, seed, catalogue;
  before(async () => {
    dir = mkdtempSync(join(tmpdir(), 'catalog-compat-'));
    seed = join(dir, 'seed.sqlite'); catalogue = join(dir, 'catalog.sqlite');
    createDemoCatalog(seed);
    await importCatalog({ db: catalogue, now: '2026-12-02T00:00:00.000Z' });
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  test('every style × wall × budget × room size gives the same sets, prices, placements and wall material', () => {
    let compared = 0, withOptions = 0;
    for (const style of Object.keys(STYLES)) for (const wall of ['自然搭配', '暖白', '灰色']) for (const budgetTwd of [20000, 40000, 1_000_000]) {
      for (const [w, d] of [[3, 3], [4, 3.4], [5, 4.2], [6, 5]]) {
        const request = parseCurationInput({ w, d, h: 2.8, style, wall, budgetTwd, reasons: [] });
        const before = curateSpace({ dbPath: seed, request }), after = curateSpace({ dbPath: catalogue, request });
        assert.deepEqual(after, before, JSON.stringify({ style, wall, budgetTwd, w, d }));
        compared++; if (after.options.length) withOptions++;
      }
    }
    assert.equal(compared, 216);
    assert.ok(withOptions >= 20, `only ${withOptions} requests found a set`);   // the comparison covers real results
  });

  test('list-furniture returns the same products for every slot', () => {
    for (const slot of Object.keys(furnitureCategories)) {
      assert.ok(isDeepStrictEqual(listFurniture(catalogue, slot), listFurniture(seed, slot)), slot);
      assert.ok(listFurniture(catalogue, slot).length > 0, slot);
    }
  });

  test("product-model-api's product query returns the same rows", () => {
    const rows = (path) => {
      const db = new DatabaseSync(path, { readOnly: true });
      try {
        return db.prepare('SELECT id, name, category, width_mm, depth_mm, height_mm, available FROM mock_quote_product ORDER BY id')
          .all().map((r) => ({ ...r }));
      } finally { db.close(); }
    };
    assert.equal(rows(catalogue).length, 24);
    assert.deepEqual(rows(catalogue), rows(seed));
  });
});
