// Production single-process entry. The API modules remain usable as independent Vercel functions.
import { dirname, isAbsolute, resolve } from 'node:path';
import { existsSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { catalogConfig, openCatalog } from '../server/catalog-db.js';
import { createAppServer } from '../server/http-server.js';
import { sqliteQuota } from '../server/sqlite-quota.js';
import { setQuotaBackend } from '../server/design-quota.js';
import { closeDb } from '../server/db.js';
import { createApiAccess } from '../server/api-access.js';

function integer(value, fallback, min, max, name) {
  const n = value === undefined ? fallback : Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`Invalid ${name}`);
  return n;
}

export function startServer() {
  // Reject preview-only AI bypasses and avoid mixing Vercel's lifecycle with this process.
  if (process.env.VERCEL || process.env.VERCEL_ENV) throw new Error('Unset VERCEL and VERCEL_ENV for the standalone server');
  const apiAccess = createApiAccess();
  if (!process.env.CATALOG_DB_PATH) throw new Error('CATALOG_DB_PATH is required');
  process.env.APP_ENV ||= 'production';
  const config = catalogConfig();
  const checkCatalog = () => { const db = openCatalog(config); try { db.prepare('SELECT 1').get(); } finally { db.close(); } };
  checkCatalog();
  const quotaPath = process.env.QUOTA_DB_PATH || resolve(dirname(config.dbPath), 'request-quota.sqlite');
  if (!isAbsolute(quotaPath)) throw new Error('QUOTA_DB_PATH must be absolute');
  if ((existsSync(quotaPath) ? realpathSync(quotaPath) : resolve(quotaPath)) === config.dbPath) throw new Error('Quota storage must not be the catalogue');
  const port = integer(process.env.PORT, 8080, 0, 65535, 'PORT');
  const grace = integer(process.env.SHUTDOWN_TIMEOUT_MS, 30000, 1, 300000, 'SHUTDOWN_TIMEOUT_MS');
  const maxBodyBytes = integer(process.env.MAX_BODY_BYTES, 20 * 1024 * 1024, 1, 100 * 1024 * 1024, 'MAX_BODY_BYTES');
  const quota = sqliteQuota(quotaPath);
  setQuotaBackend(quota.reserve);
  let stopping = false;
  const server = createAppServer({
    root: resolve(process.env.STATIC_DIR || 'dist'), maxBodyBytes, apiAccess,
    prepareRequest(req) {
      // Fly supplies this header. Ignore client-controlled X-Forwarded-For on direct connections.
      const ip = process.env.TRUST_FLY_PROXY === '1' ? req.headers['fly-client-ip'] : req.socket.remoteAddress;
      req.headers['x-forwarded-for'] = typeof ip === 'string' && ip.trim() ? ip.trim() : req.socket.remoteAddress;
    },
    health(req, res) {
      let ok = !stopping;
      try { checkCatalog(); } catch { ok = false; }
      res.statusCode = ok ? 200 : 503;
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.setHeader('cache-control', 'no-store');
      res.end(JSON.stringify({ ok }));
    },
  });
  // Stop accepting, drain in-flight responses, then close persistent stores. Bound stalled requests/pools.
  let shutdown;
  function stop() {
    if (shutdown) return shutdown;
    stopping = true;
    shutdown = new Promise((done) => {
      const deadline = setTimeout(() => {
        server.closeAllConnections();
        process.exitCode = 1;
        finish();
      }, grace);
      let finished = false;
      function finish() {
        if (finished) return;
        finished = true;
        clearTimeout(deadline);
        setQuotaBackend(null);
        quota.close();
        process.off('SIGTERM', onSignal);
        process.off('SIGINT', onSignal);
        done();
      }
      server.close(async () => { await closeDb().catch(() => {}); finish(); });
    });
    return shutdown;
  }
  function onSignal() { void stop().then(() => { process.exit(process.exitCode || 0); }); }
  process.on('SIGTERM', onSignal);
  process.on('SIGINT', onSignal);
  server.once('error', () => {
    console.error('Server listener failed.');
    process.exitCode = 1;
    void stop();
  });
  server.listen(port, process.env.HOST || '0.0.0.0', () => {
    console.log(`production server http://${process.env.HOST || '0.0.0.0'}:${server.address().port}/`);
  });
  return { server, stop };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { startServer(); }
  catch (error) { console.error('Server startup failed:', error.message); process.exitCode = 78; }
}
