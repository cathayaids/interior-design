import { createServer } from 'node:http';
import { createHash, createPublicKey, scryptSync, timingSafeEqual, verify } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import curate from '../api/curate-space.js';
import readPlan from '../api/read-plan.js';
import { createModelApi } from './product-model-api.mjs';
import { assertCatalogConfig } from '../server/catalog-db.js';

const app = resolve(import.meta.dirname, '..');
assertCatalogConfig();   // AD-071: refuse to start on a wrong catalogue setting
const root = resolve(app, 'dist');
const issuer = process.env.ACCESS_ISSUER;
const audience = process.env.ACCESS_AUDIENCE;
const passwordFile = process.env.TRIAL_PASSWORD_FILE;
const local = process.env.LOCAL_SMOKE === '1';
if (local && (process.env.OPENAI_API_KEY || process.env.OPENAI_KEY_FILE || process.env.ANTHROPIC_API_KEY)) throw new Error('Local smoke requires an unconfigured model');
const routes = new Map([['/api/curate-space', [curate, 16384]], ['/api/read-plan', [readPlan, 16 * 1024 ** 2]]]);
const port = Number(process.env.PORT ?? 18860);
const modelApi = await createModelApi({ app, local, port });
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.pdf': 'application/pdf' };

if (!local && !passwordFile && (!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer ?? '') || !audience)) {
  throw new Error('Cloudflare Access issuer and audience are required');
}
if (process.env.OPENAI_KEY_FILE) {
  process.env.OPENAI_API_KEY = (await readFile(process.env.OPENAI_KEY_FILE, 'utf8')).trim();
}

const password = passwordFile && JSON.parse(await readFile(passwordFile, 'utf8'));
if (password && (!/^[a-f0-9]{32}$/.test(password.salt) || !/^[a-f0-9]{64}$/.test(password.hash))) {
  throw new Error('Invalid trial password verifier');
}
let validCredential;
let failed = 0;
let failureWindow = 0;
function trialIdentity(req) {
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith('Basic ') || authorization.length > 2048) return null;
  const digest = createHash('sha256').update(authorization).digest();
  if (validCredential && timingSafeEqual(digest, validCredential)) return 'trial-owner';
  if (Date.now() >= failureWindow) { failed = 0; failureWindow = Date.now() + 60000; }
  if (failed >= 5) return null;
  const credentials = Buffer.from(authorization.slice(6), 'base64').toString('utf8');
  if (credentials.startsWith('trial:') && timingSafeEqual(
    scryptSync(credentials.slice(6), password.salt, 32), Buffer.from(password.hash, 'hex'))) {
    validCredential = digest;
    return 'trial-owner';
  }
  failed++;
  return null;
}

let keys, keyExpires = 0;
async function identity(req) {
  if (local) return 'local-smoke';
  if (password) return trialIdentity(req);
  try {
    const [header, payload, signature, ...extra] = (req.headers['cf-access-jwt-assertion'] ?? '').split('.');
    if (extra.length || !signature) return null;
    const meta = JSON.parse(Buffer.from(header, 'base64url'));
    const claims = JSON.parse(Buffer.from(payload, 'base64url'));
    const now = Date.now() / 1000;
    if (meta.alg !== 'RS256' || claims.iss !== issuer || !Array.isArray(claims.aud) ||
      !claims.aud.includes(audience) || !Number.isFinite(claims.exp) || now >= claims.exp ||
      (claims.nbf !== undefined && (!Number.isFinite(claims.nbf) || now < claims.nbf)) ||
      typeof claims.sub !== 'string' || !claims.sub) return null;
    if (Date.now() >= keyExpires) {
      const response = await fetch(issuer + '/cdn-cgi/access/certs', { signal: AbortSignal.timeout(5000) });
      if (!response.ok) return null;
      keys = (await response.json()).keys;
      keyExpires = Date.now() + 600000;
    }
    const jwk = keys.find(key => key.kid === meta.kid && key.kty === 'RSA');
    if (!jwk) return null;
    return verify('RSA-SHA256', Buffer.from(header + '.' + payload),
      createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(signature, 'base64url')) ? claims.sub : null;
  } catch {
    return null;
  }
}

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

let day = '';
const calls = new Map();
const active = new Set();
async function handle(req, res) {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'same-origin');
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;
  if (path === '/healthz' && req.method === 'GET') return send(res, 200, { ok: true });
  if (path.startsWith('/api/v1/products/')) return modelApi.lookup(req, res, path, identity);
  if (path.startsWith('/api/v1/model-files/')) return modelApi.download(req, res, path, url);
  const subject = await identity(req);
  if (!subject && password) {
    res.setHeader('www-authenticate', 'Basic realm="Space Selection Trial", charset="UTF-8"');
    return send(res, 401, { error: 'login_required' });
  }
  if (!subject) return send(res, 403, { error: 'access_required' });
  if (routes.has(path)) {
    if (req.method !== 'POST') return send(res, 405, { error: 'method' });
    if (req.headers.origin && req.headers.origin !== 'https://' + req.headers.host &&
      !(local && req.headers.origin === 'http://' + req.headers.host)) return send(res, 403, { error: 'origin' });
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) return send(res, 415, { error: 'media' });
    const [handler, maxBytes] = routes.get(path);
    if (Number(req.headers['content-length']) > maxBytes) return send(res, 413, { error: 'size' });
    const chunks = [];
    let size = 0;
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > maxBytes) return send(res, 413, { error: 'size' });
      chunks.push(chunk);
    }
    try { req.body = JSON.parse(Buffer.concat(chunks).toString()); }
    catch { return send(res, 400, { error: 'json' }); }
    const today = new Date().toISOString().slice(0, 10);
    if (today !== day) { calls.clear(); day = today; }
    const count = calls.get(subject) ?? 0;
    if (count >= 20 || active.has(subject) || active.size >= 4) return send(res, 429, { error: 'quota' });
    calls.set(subject, count + 1);
    active.add(subject);
    try { await handler(req, res); }
    finally { active.delete(subject); }
    return;
  }
  if (!['GET', 'HEAD'].includes(req.method)) return send(res, 405, { error: 'method' });
  if (path === '/') {
    res.writeHead(302, { location: '/fast-route/?space-selection=1' });
    return res.end();
  }
  const relative = decodeURIComponent(path).replace(/^\/+/, '');
  const file = resolve(root, relative.endsWith('/') ? relative + 'index.html' : relative);
  if (!file.startsWith(root + sep)) return send(res, 404, { error: 'not_found' });
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return send(res, 404, { error: 'not_found' });
  res.writeHead(200, { 'content-type': mime[extname(file)] ?? 'application/octet-stream', 'content-length': info.size });
  if (req.method === 'HEAD') return res.end();
  const stream = createReadStream(file);
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

createServer({ requestTimeout: 30000 }, (req, res) => {
  handle(req, res).catch(() => {
    if (!res.headersSent) send(res, 500, { error: 'failed' });
    else res.destroy();
  });
}).listen(port, '127.0.0.1');
