// AD-073: HTTP for the public catalogue read API (GET /api/catalog, GET /api/catalog-document; editor-openapi-v2.yaml
// v2.2). The page and the catalogue host can be different origins, so every answer — errors and 304 included — carries
// Access-Control-Allow-Origin: * (public data, no credentials) and exposes ETag, X-Catalog-Revision and X-Api-Version;
// a preflight OPTIONS answers 204 allowing GET and If-None-Match.
// The database is the one server/catalog-db.js chose (the test catalogue when none is set), opened read-only per request. The document of a revision never
// changes, so it is built once per revision and kept in memory.
import { catalogReadConfig, openCatalog } from './catalog-db.js';
import { catalogDocument, catalogInfo, catalogRevision } from './catalog-document.js';

const EXPOSE = 'ETag, X-Catalog-Revision, X-Api-Version';
const REV = /^r[1-9][0-9]*$/;

function common(res) {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-expose-headers', EXPOSE);
  res.setHeader('x-api-version', '1');
}
function answer(res, status, body, headers = {}) {
  common(res);
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.statusCode = status;
  if (body === undefined) return res.end();
  res.setHeader('content-type', 'application/json; charset=utf-8');
  return res.end(typeof body === 'string' ? body : JSON.stringify(body));
}
const fail = (res, status, code, message) => answer(res, status, { error: { code, message } }, { 'cache-control': 'no-store' });
const cacheHeaders = (revision) => ({ 'cache-control': 'public, max-age=60, stale-while-revalidate=600', 'x-catalog-revision': revision, etag: `"${revision}"` });

/** True when If-None-Match names this revision's ETag (or *). */
function notModified(req, revision) {
  const header = req.headers['if-none-match'];
  if (!header) return false;
  return header.split(',').map((t) => t.trim().replace(/^W\//, '')).some((t) => t === '*' || t === `"${revision}"`);
}

/**
 * A GET handler for one catalogue resource. `build(db)` makes the body; `withEtag` adds ETag and 304 handling
 * (the document); `query` validates the query string (returns an error message or null).
 */
export function catalogReadHandler({ build, withEtag = false, query = () => null, config = () => catalogReadConfig() }) {
  const cache = { revision: null, body: null };
  return async function catalogRead(req, res) {
    if (req.method === 'OPTIONS') {
      return answer(res, 204, undefined, { 'access-control-allow-methods': 'GET', 'access-control-allow-headers': 'If-None-Match',
        'access-control-max-age': '86400' });
    }
    if (req.method !== 'GET') return answer(res, 405, { error: { code: 'invalid_request', message: 'GET only' } }, { allow: 'GET, OPTIONS', 'cache-control': 'no-store' });
    const url = new URL(req.url, 'http://catalog.local');
    const problem = query(url.searchParams);
    if (problem) return fail(res, 400, 'invalid_request', problem);
    let db;
    try {
      db = openCatalog(config());
      const head = catalogRevision(db);
      if (!head) return fail(res, 503, 'catalog_unavailable', 'the catalogue has no published revision');
      const headers = cacheHeaders(head.revision);
      if (!withEtag) delete headers.etag;
      if (withEtag && notModified(req, head.revision)) return answer(res, 304, undefined, headers);
      if (cache.revision !== head.revision) Object.assign(cache, { revision: head.revision, body: JSON.stringify(build(db)) });
      return answer(res, 200, cache.body, headers);
    } catch (error) {
      console.error('catalogue read:', error.message);
      return fail(res, 503, 'catalog_unavailable', 'the catalogue cannot be read right now');
    } finally {
      db?.close();
    }
  };
}

/** GET /api/catalog: CatalogInfo. Small and cheap, so it is not cached per revision. */
export const catalogInfoHandler = (options = {}) => catalogReadHandler({ build: catalogInfo, ...options });

/** GET /api/catalog-document?rev=r<N>: CatalogDocument. `rev` only keys HTTP caches; the newest is always served. */
export const catalogDocumentHandler = (options = {}) => catalogReadHandler({
  build: catalogDocument, withEtag: true,
  query: (q) => {
    const unknown = [...q.keys()].filter((k) => k !== 'rev');
    if (unknown.length) return `unknown query parameter ${unknown[0]}`;
    const rev = q.get('rev');
    return rev !== null && !REV.test(rev) ? 'rev is r<N>' : null;
  },
  ...options,
});

/**
 * One function for the three public catalogue routes, so the Vercel deployment stays within its function limit (12 on
 * the Hobby plan; test/server/deploy-limits.test.mjs). The public paths stay: vercel.json rewrites /api/catalog-document
 * and /api/catalog-asset to /api/catalog?resource=document|asset, and scripts/dev-server.mjs applies the same rewrites.
 * The resource comes from `resource` (a rewrite) or from the path (with or without a trailing slash).
 */
export function catalogRouter({ info = catalogInfoHandler(), document = catalogDocumentHandler(), asset }) {
  const routes = { catalog: info, 'catalog-document': document, 'catalog-asset': asset, document, asset, info };
  return async function catalogRoute(req, res) {
    const url = new URL(req.url, 'http://catalog.local');
    const name = url.searchParams.get('resource') ?? url.pathname.replace(/\/+$/, '').split('/').pop();
    const handler = Object.hasOwn(routes, name) ? routes[name] : null;
    if (!handler) return answer(res, 404, { error: { code: 'not_found', message: 'no such catalogue resource' } }, { 'cache-control': 'no-store' });
    url.searchParams.delete('resource');
    // The handlers read only method, url and headers.
    return handler({ method: req.method, headers: req.headers, url: `${url.pathname}${url.search}` }, res);
  };
}
