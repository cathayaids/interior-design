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
import { dirname, join, relative, isAbsolute } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export const REPO_SEED = fileURLToPath(new URL('../catalog/asset-catalog.sqlite', import.meta.url));

export class CatalogConfigError extends Error {}

const inside = (dir, path) => {
  const rel = relative(dir, path);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
};
const real = (path) => (existsSync(path) ? realpathSync(path) : path);

/**
 * { dbPath, modelsDir, source: 'env' | 'repo-seed', production } — or throws CatalogConfigError with the reason the
 * server must not start. Call it at startup so a wrong setting stops the server instead of failing later.
 */
export function catalogConfig(env = process.env) {
  const production = env.APP_ENV === 'production';
  const prodDir = real(env.CATALOG_PROD_DIR || join(homedir(), '.local/share/interior-design/prod'));
  const configured = env.CATALOG_DB_PATH?.trim();
  if (!configured) {
    if (production) throw new CatalogConfigError('APP_ENV=production needs CATALOG_DB_PATH; refusing to start (no fallback to the repo seed)');
    return { dbPath: REPO_SEED, modelsDir: null, source: 'repo-seed', production };
  }
  if (!isAbsolute(configured)) throw new CatalogConfigError(`CATALOG_DB_PATH must be an absolute path: ${configured}`);
  if (!existsSync(configured)) throw new CatalogConfigError(`CATALOG_DB_PATH does not exist: ${configured}`);
  const dbPath = realpathSync(configured);
  const modelsDir = real(env.CATALOG_MODELS_DIR?.trim() || join(dirname(dbPath), 'models'));
  if (!production && (inside(prodDir, dbPath) || inside(prodDir, modelsDir))) {
    throw new CatalogConfigError(`only APP_ENV=production may read the master copy in ${prodDir}; use a copy (preview/) instead`);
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

/** A read-only connection to the configured catalogue. The caller closes it. */
export function openCatalog(config = catalogDb()) {
  return new DatabaseSync(config.dbPath, { readOnly: true });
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
