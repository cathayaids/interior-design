// Optional standalone-server gate. Vercel handlers and the development entry never install it.
import { createHash, timingSafeEqual } from 'node:crypto';
import { allowedOrigins } from './api-http.js';

const gatedRequests = new WeakMap();

const BEARER = /^Bearer ([A-Za-z0-9_-]{32,128})$/i;
const CONFIG_ERROR = 'API_ACCESS_KEYS must be a non-empty JSON object of names to SHA-256 hex hashes or {"hash","expires":"YYYY-MM-DD"} entries';
const METHODS = 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS';
const HEADERS = new Set(['authorization', 'content-type', 'if-none-match', 'x-project-owner-key', 'x-catalog-admin-key']);
const NAME = /^[\w .-]{1,40}$/;
const HASH = /^[0-9a-f]{64}$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

/**
 * AD-123: `expires` is the last valid day in Taiwan time (UTC+8). The key works until 23:59:59.999 that day and is
 * refused from 00:00 the next day. Returns that first refused instant in epoch ms, or NaN for anything that is not a
 * real calendar date.
 */
export function expiryInstant(date) {
  const m = typeof date === 'string' ? DATE.exec(date) : null;
  if (!m) return NaN;
  const [y, mo, d] = m.slice(1).map(Number);
  const day = new Date(Date.UTC(y, mo - 1, d));
  if (y < 2000 || day.getUTCFullYear() !== y || day.getUTCMonth() !== mo - 1 || day.getUTCDate() !== d) return NaN;
  return day.getTime() + DAY_MS - 8 * 3_600_000;
}

/**
 * Unset disables the gate; a present but invalid setting must never open the API.
 * Each value is a legacy hash string (no expiry, AD-106) or {"hash": "<hex>", "expires": "YYYY-MM-DD"} (AD-123).
 * Returns [{ name, hash: Buffer, expires: 'YYYY-MM-DD' | null, notAfter: epoch ms | null }].
 */
export function accessKeys(value) {
  if (value === undefined) return null;
  let parsed;
  try { parsed = JSON.parse(value); } catch { throw new Error(CONFIG_ERROR); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(CONFIG_ERROR);
  const entries = Object.entries(parsed).map(([name, entry]) => {
    if (!NAME.test(name) || name === '__proto__') throw new Error(CONFIG_ERROR);
    if (typeof entry === 'string') {
      if (!HASH.test(entry)) throw new Error(CONFIG_ERROR);
      return { name, hex: entry, expires: null, notAfter: null };
    }
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error(CONFIG_ERROR);
    const fields = Object.keys(entry).sort().join();
    if (fields !== 'expires,hash' || typeof entry.hash !== 'string' || !HASH.test(entry.hash)) throw new Error(CONFIG_ERROR);
    const notAfter = expiryInstant(entry.expires);
    if (Number.isNaN(notAfter)) throw new Error(CONFIG_ERROR);
    return { name, hex: entry.hash, expires: entry.expires, notAfter };
  });
  if (!entries.length) throw new Error(CONFIG_ERROR);
  if (new Set(entries.map(e => e.hex)).size !== entries.length) throw new Error(CONFIG_ERROR);
  return entries.map(({ hex, ...rest }) => ({ ...rest, hash: Buffer.from(hex, 'hex') }));
}

/** Longest allowed lifetime of a key: `new` and `update --set` refuse more; the server only warns (AD-123 QA). */
export const MAX_DAYS = 366;

/** Today's date in Taiwan (UTC+8), as YYYY-MM-DD. */
export function taiwanDate(now = Date.now()) {
  return new Date(now + 8 * 3_600_000).toISOString().slice(0, 10);
}

/** The date `days` after `date` (both YYYY-MM-DD). */
export function addDays(date, days) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The latest last-valid-day allowed today: Taiwan today + MAX_DAYS. */
export const latestExpiry = (now = Date.now()) => addDays(taiwanDate(now), MAX_DAYS);

/**
 * Counts for the startup log: never names, keys or hashes. `tooFar` keys expire more than MAX_DAYS from today
 * (for example 9999-12-31): they still work, so a mistyped date cannot stop the whole site, but they are as good as
 * keys without expiry and are reported the same way.
 */
export function keySummary(keys, now = Date.now(), soonDays = 14) {
  const summary = { total: keys.length, noExpiry: 0, tooFar: 0, expired: 0, expiringSoon: 0 };
  const farLimit = expiryInstant(latestExpiry(now));
  for (const { notAfter } of keys) {
    if (notAfter === null) summary.noExpiry++;
    else if (notAfter <= now) summary.expired++;
    else if (notAfter > farLimit) summary.tooFar++;
    else if (notAfter - now <= soonDays * DAY_MS) summary.expiringSoon++;
  }
  return summary;
}

const digestOf = token => createHash('sha256').update(token ?? '').digest();

/**
 * Compare the digest with every configured digest, without stopping at a matching person.
 * With `ignoreExpiry`, an expired key still counts as configured (used to refuse it as an inner credential).
 */
export function hasAccess(req, keys, now = Date.now(), { ignoreExpiry = false } = {}) {
  const value = req.headers.authorization;
  const token = typeof value === 'string' ? BEARER.exec(value)?.[1] : null;
  const digest = digestOf(token);
  let matched = 0;
  for (const { hash, notAfter } of keys) {
    const current = ignoreExpiry || notAfter === null || now < notAfter;
    matched |= Number(timingSafeEqual(digest, hash)) & Number(current);
  }
  return Boolean(token && matched);
}

/** A configured gate key, expired or not: it must never double as a project/admin credential. */
const isConfiguredKey = (key, keys) => hasAccess({ headers: { authorization: `Bearer ${key}` } }, keys, 0, { ignoreExpiry: true });

/** Used by project creation, whose owner credential lives in the body instead of a header. */
export function isGateCredential(req, key) {
  const keys = gatedRequests.get(req);
  return keys ? isConfiguredKey(key, keys) : false;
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
export function createApiAccess({ keys = process.env.API_ACCESS_KEYS, origins, now = Date.now, warn = console.warn } = {}) {
  const configured = accessKeys(keys);
  if (configured === null) return null;
  // AD-123: counts only. Names, keys and hashes stay out of the logs.
  const { total, noExpiry, tooFar, expired, expiringSoon } = keySummary(configured, now());
  if (noExpiry) warn(`API access gate: ${noExpiry} of ${total} key(s) have no expiry date (legacy format); reissue them with one.`);
  if (tooFar) warn(`API access gate: ${tooFar} of ${total} key(s) expire more than ${MAX_DAYS} days from today; reissue them with a nearer date.`);
  if (expired) warn(`API access gate: ${expired} of ${total} key(s) have expired and are refused.`);
  if (expiringSoon) warn(`API access gate: ${expiringSoon} of ${total} key(s) expire within 14 days.`);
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
    if (!hasAccess(req, configured, now())) return deny(res);
    if (req.headers.origin !== undefined && !origin) return deny(res, 403);
    gatedRequests.set(req, configured);
    // Authorization belongs only to the outer gate. Preserve each handler's original credential contract.
    const route = path.replace(/\/+$/, '').split('/').pop();
    const credentialHeader = route === 'catalog-admin' ? 'x-catalog-admin-key'
      : ['projects', 'room-edit', 'room-history', 'photo-render'].includes(route) ? 'x-project-owner-key' : null;
    const inner = credentialHeader && req.headers[credentialHeader];
    delete req.headers.authorization;
    delete req.headers['x-project-owner-key'];
    delete req.headers['x-catalog-admin-key'];
    if (typeof inner === 'string') {
      // Even another person's gate key, expired or not, must never double as a project/admin credential.
      if (isConfiguredKey(inner, configured)) return deny(res);
      req.headers.authorization = `Bearer ${inner}`;
    }
    return false;
  };
}
