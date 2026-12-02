import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { catalogDb } from '../server/catalog-db.js';

const ID = /^mock-(?:chair|sofa|table)-\d{2}$/;
const FIVE_MINUTES = 300;

function reply(res, code, body) {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

function equalHex(a, b) {
  if (!/^[a-f0-9]{64}$/.test(a) || !/^[a-f0-9]{64}$/.test(b)) return false;
  return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

export async function createModelApi({ app, local = false, port = 18860 }) {
  const keyPath = process.env.MODEL_URL_SIGNING_KEY_FILE;
  if (!local && !keyPath) throw new Error('MODEL_URL_SIGNING_KEY_FILE is required');
  const key = local ? randomBytes(32) : Buffer.from((await readFile(keyPath, 'utf8')).trim(), 'hex');
  if (key.length !== 32) throw new Error('Invalid model URL signing key');

  const partnersPath = process.env.MODEL_PARTNERS_FILE;
  const partners = partnersPath ? JSON.parse(await readFile(partnersPath, 'utf8')) : [];
  if (!Array.isArray(partners) || partners.some(p =>
    !p || typeof p.id !== 'string' || !/^[a-f0-9]{64}$/.test(p.sha256) ||
    p.scope !== 'catalog:model:read' || !Array.isArray(p.origins))) {
    throw new Error('Invalid model partners file');
  }
  const allowedOrigins = new Set(partners.flatMap(p => p.origins));
  if ([...allowedOrigins].some(origin => !/^https:\/\/[^/]+$/.test(origin))) {
    throw new Error('Invalid model CORS origin');
  }

  let catalog;
  try {
    catalog = catalogDb().dbPath;   // AD-071: CATALOG_DB_PATH (server/catalog-db.js)
  } catch (error) {
    throw new Error(`model API: catalogue setting: ${error.message}`, { cause: error });
  }
  const manifest = JSON.parse(await readFile(resolve(app, 'catalog/render-assets.json'), 'utf8'));
  const db = new DatabaseSync(catalog, { readOnly: true });
  const rows = db.prepare('SELECT id, name, category, width_mm, depth_mm, height_mm, available FROM mock_quote_product').all();
  db.close();
  const byId = new Map(rows.map(row => [row.id, row]));
  const modelsRoot = resolve(app, 'dist/fast-route/assets/models');
  const models = new Map();
  for (const entry of manifest.furniture ?? []) {
    if (!ID.test(entry.id) || entry.model !== `models/${entry.id}.glb` || models.has(entry.id)) {
      throw new Error('Invalid model manifest');
    }
    const row = byId.get(entry.id);
    if (!row) throw new Error('Model has no product');
    const file = resolve(modelsRoot, `${entry.id}.glb`);
    if (!file.startsWith(modelsRoot + sep)) throw new Error('Model path escaped root');
    const info = await stat(file);
    if (!info.isFile()) throw new Error('Model is not a file');
    const sha256 = createHash('sha256').update(await readFile(file)).digest('hex');
    models.set(entry.id, { row, file, size: info.size, sha256 });
  }
  if (models.size !== 24) throw new Error('Expected 24 deployed furniture models');

  const baseUrl = local ? `http://127.0.0.1:${port}` :
    (process.env.MODEL_PUBLIC_BASE_URL ?? 'https://space-selection.evenwang.co.uk');
  if (!/^https:\/\/[^/]+$/.test(baseUrl) && !local) throw new Error('Invalid model public base URL');
  allowedOrigins.add(baseUrl);
  const counters = new Map();
  function limit(subject) {
    const now = Date.now();
    const state = counters.get(subject);
    if (!state || now - state.start >= 60000) {
      counters.set(subject, { start: now, count: 1 });
      return false;
    }
    state.count++;
    return state.count > 60;
  }
  function cors(req, res) {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('access-control-allow-origin', origin);
      res.setHeader('vary', 'Origin');
      return true;
    }
    return !origin;
  }
  function partner(req) {
    const auth = req.headers.authorization ?? '';
    if (!auth.startsWith('Bearer ') || auth.length > 512) return null;
    const digest = createHash('sha256').update(auth.slice(7)).digest('hex');
    const match = partners.find(p => equalHex(digest, p.sha256));
    return match ? `partner:${match.id}` : null;
  }
  function signature(id, exp, hash) {
    return createHmac('sha256', key).update(`${id}\n${exp}\n${hash}`).digest('hex');
  }
  async function lookup(req, res, path, fallbackIdentity) {
    if (req.method === 'OPTIONS') {
      if (!cors(req, res)) return reply(res, 403, { error: 'origin' });
      res.writeHead(204, { 'access-control-allow-methods': 'GET, OPTIONS',
        'access-control-allow-headers': 'Authorization', 'access-control-max-age': '600' });
      return res.end();
    }
    if (req.method !== 'GET') return reply(res, 405, { error: 'method' });
    if (!cors(req, res)) return reply(res, 403, { error: 'origin' });
    const auth = req.headers.authorization ?? '';
    const subject = auth.startsWith('Bearer ') ? partner(req) : await fallbackIdentity(req);
    if (!subject) return reply(res, 401, { error: 'unauthorized' });
    if (limit(subject)) return reply(res, 429, { error: 'quota' });
    const match = /^\/api\/v1\/products\/([^/]+)\/model$/.exec(path);
    if (!match) return reply(res, 404, { error: 'not_found' });
    const id = match[1];
    if (!ID.test(id)) return reply(res, 400, { error: 'invalid_product_id' });
    const model = models.get(id);
    if (!model || !model.row.available) return reply(res, 404, { error: 'model_not_found' });
    const exp = Math.floor(Date.now() / 1000) + FIVE_MINUTES;
    const sig = signature(id, exp, model.sha256);
    const modelUrl = `${baseUrl}/api/v1/model-files/${id}.glb?exp=${exp}&sig=${sig}`;
    return reply(res, 200, { schemaVersion: 1, productId: id, name: model.row.name,
      category: model.row.category, dimensionsMm: { width: model.row.width_mm,
        depth: model.row.depth_mm, height: model.row.height_mm }, format: 'glb',
      mimeType: 'model/gltf-binary', modelUrl, expiresAt: new Date(exp * 1000).toISOString(),
      sha256: model.sha256, preview: 'illustrative' });
  }
  async function download(req, res, path, url) {
    if (!['GET', 'HEAD'].includes(req.method)) return reply(res, 405, { error: 'method' });
    if (!cors(req, res)) return reply(res, 403, { error: 'origin' });
    const match = /^\/api\/v1\/model-files\/([^/]+)\.glb$/.exec(path);
    if (!match) return reply(res, 404, { error: 'not_found' });
    const id = match[1];
    if (!ID.test(id)) return reply(res, 400, { error: 'invalid_product_id' });
    const model = models.get(id);
    if (!model || !model.row.available) return reply(res, 404, { error: 'model_not_found' });
    const expString = url.searchParams.get('exp') ?? '';
    const exp = Number(expString);
    const sig = url.searchParams.get('sig') ?? '';
    const now = Math.floor(Date.now() / 1000);
    if (!/^\d{10}$/.test(expString) || exp < now || exp > now + FIVE_MINUTES ||
      !equalHex(sig, signature(id, exp, model.sha256))) {
      return reply(res, 403, { error: 'invalid_model_url' });
    }
    res.writeHead(200, { 'content-type': 'model/gltf-binary', 'content-length': model.size,
      'cache-control': 'private, no-store', 'referrer-policy': 'no-referrer',
      etag: `"${model.sha256}"` });
    if (req.method === 'HEAD') return res.end();
    const stream = createReadStream(model.file);
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  }
  return { lookup, download };
}
