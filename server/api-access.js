// Optional standalone-server gate. Vercel handlers and the development entry never install it.
import { createHash, timingSafeEqual } from 'node:crypto';
import { allowedOrigins } from './api-http.js';

const gatedRequests = new WeakMap();

const BEARER = /^Bearer ([A-Za-z0-9_-]{32,128})$/i;
const CONFIG_ERROR = 'API_ACCESS_KEYS must be a non-empty JSON object of names to SHA-256 hex hashes';
const METHODS = 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS';
const HEADERS = new Set(['authorization', 'content-type', 'if-none-match', 'x-project-owner-key', 'x-catalog-admin-key']);

/** Unset disables the gate; a present but invalid setting must never open the API. */
export function accessKeys(value) {
  if (value === undefined) return null;
  let parsed;
  try { parsed = JSON.parse(value); } catch { throw new Error(CONFIG_ERROR); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(CONFIG_ERROR);
  const entries = Object.entries(parsed);
  if (!entries.length || entries.some(([name, hash]) => !/^[\w .-]{1,40}$/.test(name) || typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash))) {
    throw new Error(CONFIG_ERROR);
  }
  if (new Set(entries.map(([, hash]) => hash)).size !== entries.length) throw new Error(CONFIG_ERROR);
  return entries.map(([, hash]) => Buffer.from(hash, 'hex'));
}

/** Compare the digest with every configured digest, without stopping at a matching person. */
export function hasAccess(req, hashes) {
  const value = req.headers.authorization;
  const token = typeof value === 'string' ? BEARER.exec(value)?.[1] : null;
  const digest = createHash('sha256').update(token ?? '').digest();
  let matched = 0;
  for (const expected of hashes) matched |= Number(timingSafeEqual(digest, expected));
  return Boolean(token && matched);
}


/** Used by project creation, whose owner credential lives in the body instead of a header. */
export function isGateCredential(req, key) {
  const hashes = gatedRequests.get(req);
  return hashes ? hasAccess({ headers: { authorization: `Bearer ${key}` } }, hashes) : false;
}

const vary = value => [...new Set(['Origin', 'Authorization', ...String(value ?? '').split(',').map(x => x.trim()).filter(Boolean)])].join(', ');

/** Keep downstream catalogue handlers from restoring wildcard CORS or public/immutable caching. */
function protectHeaders(res, origin) {
  const setHeader = res.setHeader.bind(res);
  res.setHeader = (name, value) => {
    switch (name.toLowerCase()) {
      case 'access-control-allow-origin':
        if (origin) return setHeader(name, origin);
        res.removeHeader(name);
        return res;
      case 'access-control-allow-credentials': return res;
      case 'cache-control': return setHeader(name, 'private, no-store');
      case 'vary': return setHeader(name, vary(value));
      default: return setHeader(name, value);
    }
  };
  res.setHeader('cache-control', 'private, no-store');
  res.setHeader('vary', vary());
  if (origin) res.setHeader('access-control-allow-origin', origin);
}

function deny(res, status = 401) {
  if (status === 401) res.setHeader('www-authenticate', 'Bearer');
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error: { code: status === 401 ? 'unauthorized' : 'forbidden', message: status === 401 ? 'API access is required.' : 'Origin is not allowed.' } }));
  return true;
}

/** Returns true only when the gate has completed the response (401/403 or a valid CORS preflight). */
export function createApiAccess({ keys = process.env.API_ACCESS_KEYS, origins } = {}) {
  const hashes = accessKeys(keys);
  if (hashes === null) return null;
  const originSet = new Set(origins ?? allowedOrigins());
  return (req, res, path) => {
    const origin = typeof req.headers.origin === 'string' && originSet.has(req.headers.origin) ? req.headers.origin : null;
    protectHeaders(res, origin);
    // Browsers omit Authorization on preflight; this grants permission to send a header, never API data.
    if (req.method === 'OPTIONS' && req.headers.origin && req.headers['access-control-request-method']) {
      const method = req.headers['access-control-request-method'];
      const headers = String(req.headers['access-control-request-headers'] ?? '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean);
      if (!origin || !METHODS.split(', ').includes(method) || !headers.includes('authorization') || headers.some(h => !HEADERS.has(h))) return deny(res, 403);
      res.statusCode = 204;
      res.setHeader('access-control-allow-methods', METHODS);
      res.setHeader('access-control-allow-headers', [...HEADERS].join(', '));
      res.setHeader('access-control-max-age', '600');
      res.end();
      return true;
    }
    if (!hasAccess(req, hashes)) return deny(res);
    if (req.headers.origin !== undefined && !origin) return deny(res, 403);
    gatedRequests.set(req, hashes);
    // Authorization belongs only to the outer gate. Preserve each handler's original credential contract.
    const route = path.replace(/\/+$/, '').split('/').pop();
    const credentialHeader = route === 'catalog-admin' ? 'x-catalog-admin-key'
      : ['projects', 'room-edit', 'room-history', 'photo-render'].includes(route) ? 'x-project-owner-key' : null;
    const inner = credentialHeader && req.headers[credentialHeader];
    delete req.headers.authorization;
    delete req.headers['x-project-owner-key'];
    delete req.headers['x-catalog-admin-key'];
    if (typeof inner === 'string') {
      // Even another person's gate key must never double as a project/admin credential.
      if (hasAccess({ headers: { authorization: `Bearer ${inner}` } }, hashes)) return deny(res);
      req.headers.authorization = `Bearer ${inner}`;
    }
    return false;
  };
}
