// AD-071 (B5): the one place that decides which furniture catalogue database the server reads.
//
//   CATALOG_DB_PATH      the catalogue SQLite file (the master copy, or a copy of it)
//   CATALOG_MODELS_DIR   its model folder; default: `models` next to the database file
//   APP_ENV=production   production. The path must be set; without it the server refuses to start. It never falls
//                        back to the repo's seed file. (NODE_ENV is not used: build tools set it on their own.)
//   CATALOG_PROD_DIR     where the master copy lives; default ~/.local/share/interior-design/prod
//                        (local-catalog-sqlite.md). Only production may point inside it; a preview (5181) or a
//                        development server pointed there refuses to start, so it cannot change the master copy.
// Without CATALOG_DB_PATH outside production, the repo seed (catalog/asset-catalog.sqlite, made by
// scripts/seed-demo-catalog.mjs) is used, for local development only.
// Paths are compared after resolving symbolic links. Every reader opens the database read-only.
import { existsSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export const REPO_SEED = fileURLToPath(new URL('../catalog/asset-catalog.sqlite', import.meta.url));
// AD-073: the test catalogue (catalog/fixtures/catalog.sql) as SQLite, written by `npm run catalog:generate`, so by
// build-site (CI, Vercel) and test:server. The public read API reads it when CATALOG_DB_PATH is not set.
export const TEST_CATALOG = fileURLToPath(new URL('../catalog/test-catalog.sqlite', import.meta.url));

export class CatalogConfigError extends Error {}

const inside = (dir, path) => {
  const rel = relative(dir, path);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
};
const real = (path) => (existsSync(path) ? realpathSync(path) : path);
const MASTER_PATTERN = /\/interior-design\/prod(\/|$)/;

/** Where the master copy lives: CATALOG_PROD_DIR, default ~/.local/share/interior-design/prod (symbolic links resolved). */
export const prodDir = (env = process.env) => real(env.CATALOG_PROD_DIR || join(homedir(), '.local/share/interior-design/prod'));

/**
 * Is this path (a database file or a folder) the master copy or inside it? The one test used everywhere: the
 * server's start-up check, catalog:import and catalog:migrate. Inside CATALOG_PROD_DIR after resolving symbolic links,
 * or any …/interior-design/prod/… path (the layout of local-catalog-sqlite.md and backend-design 9.5), so a master
 * copy is recognised even where CATALOG_PROD_DIR is not set.
 */
export function isMasterPath(path, env = process.env) {
  const resolved = real(resolve(path));
  return inside(prodDir(env), resolved) || MASTER_PATTERN.test(resolved) || MASTER_PATTERN.test(resolve(path));
}

/**
 * { dbPath, modelsDir, source: 'env' | 'repo-seed', production } — or throws CatalogConfigError with the reason the
 * server must not start. Call it at startup so a wrong setting stops the server instead of failing later.
 */
export function catalogConfig(env = process.env) {
  const production = env.APP_ENV === 'production';
  const configured = env.CATALOG_DB_PATH?.trim();
  if (!configured) {
    if (production) throw new CatalogConfigError('APP_ENV=production needs CATALOG_DB_PATH; refusing to start (no fallback to the repo seed)');
    return { dbPath: REPO_SEED, modelsDir: null, source: 'repo-seed', production };
  }
  if (!isAbsolute(configured)) throw new CatalogConfigError(`CATALOG_DB_PATH must be an absolute path: ${configured}`);
  if (!existsSync(configured)) throw new CatalogConfigError(`CATALOG_DB_PATH does not exist: ${configured}`);
  const dbPath = realpathSync(configured);
  const modelsDir = real(env.CATALOG_MODELS_DIR?.trim() || join(dirname(dbPath), 'models'));
  if (!production && (isMasterPath(dbPath, env) || isMasterPath(modelsDir, env))) {
    throw new CatalogConfigError(`only APP_ENV=production may read the master copy in ${prodDir(env)}; use a copy (preview/) instead`);
  }
  if (production && env.CATALOG_MODELS_DIR && !existsSync(modelsDir)) {
    throw new CatalogConfigError(`CATALOG_MODELS_DIR does not exist: ${modelsDir}`);
  }
  return { dbPath, modelsDir, source: 'env', production };
}

let cached;
/** The configuration of this process, checked once. */
export function catalogDb() {
  cached ??= catalogConfig();
  return cached;
}

/**
 * The catalogue the public read API serves: the configured one, or the test catalogue when none is configured (the
 * old demo seed has no revisions). Model files come from its models folder when it has one, else from the repo.
 */
export function catalogReadConfig(config = catalogDb()) {
  return config.source === 'repo-seed' ? { ...config, dbPath: TEST_CATALOG, modelsDir: null, source: 'test-catalogue' } : config;
}

/** A read-only connection to the configured catalogue. The caller closes it. */
export function openCatalog(config = catalogDb()) {
  const db = new DatabaseSync(config.dbPath, { readOnly: true });
  try {
    // WAL checkpoint/cleanup and other processes can briefly lock even a read-only connection.
    // Use PRAGMA for Node 22 compatibility; keep the wait bounded for HTTP/health requests.
    db.exec('PRAGMA busy_timeout = 2000');
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

/** Startup check for a server: print the reason and exit when the configuration is not allowed. */
export function assertCatalogConfig(log = console) {
  try {
    const config = catalogDb();
    log.info?.(`catalogue: ${config.dbPath} (${config.source})`);
    return config;
  } catch (error) {
    if (!(error instanceof CatalogConfigError)) throw error;
    log.error(`catalogue: ${error.message}`);
    process.exit(78);   // EX_CONFIG
  }
}
