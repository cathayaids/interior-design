// One Postgres pool per function instance (module scope), shared by every API handler.
// Production (AD-056): PostgreSQL on the same server, reached on 127.0.0.1 with the API's own role; no pooler in between.
// Every write is a single statement and no query uses a named prepared statement, so a transaction-mode pooler would
// also work if one is ever added. If the code runs on Vercel, the pool is handed to attachDatabasePool so idle clients
// are released before an instance is suspended (https://vercel.com/docs/functions/functions-api-reference/vercel-functions-package).
import pg from 'pg';

let pool = null;

/** Pool options: not max 1 (Vercel's guidance: it does not reduce connections and hurts concurrency), short idle timeout. */
export const POOL_OPTIONS = { max: 5, min: 1, idleTimeoutMillis: 5000, connectionTimeoutMillis: 5000 };

/** The shared pool. Throws when DATABASE_URL is not set, so a handler can answer 503 instead of crashing. */
export function db() {
  if (pool) return pool;
  const url = process.env.DATABASE_URL;
  if (!url) { const error = new Error('DATABASE_URL is not set'); error.code = 'NO_DATABASE'; throw error; }
  pool = new pg.Pool({ connectionString: url, ...POOL_OPTIONS });
  pool.on('error', (error) => console.error('db pool', error.code ?? error.name));   // an idle client failed; the pool replaces it
  if (process.env.VERCEL) {
    import('@vercel/functions').then(({ attachDatabasePool }) => attachDatabasePool(pool)).catch(() => {});
  }
  return pool;
}

/** Parameterised query; returns the rows. Never interpolate values into `text`. */
export async function query(text, params = []) {
  return (await db().query(text, params)).rows;
}

/** Tests and scripts: close the pool and forget it. */
export async function closeDb() {
  const p = pool;
  pool = null;
  if (p) await p.end();
}
