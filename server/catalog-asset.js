// AD-073: GET /api/catalog-asset — the files CatalogDocument points to (editor-openapi-v2.yaml v2.2), on the same host:
//   ?model=<content-addressed name>          a model the catalogue lists (asset.file), checked against its sha256
//   ?texture=<id>&map=diff|nor|rough          a scanned finish texture a finish uses (textures/<id>/<map>.webp)
// three.js loads them with fetch from another origin, so every answer carries Access-Control-Allow-Origin: *.
// Models come from the catalogue's models folder (CATALOG_MODELS_DIR); a catalogue without one (the test catalogue)
// finds the same bytes in the repo by hash. Model names carry their hash, so they are cached for a year.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { catalogReadConfig, openCatalog } from './catalog-db.js';
import { TEXTURES_DIR, TEXTURE_MAPS } from './catalog-document.js';

const REPO_MODEL_DIRS = ['../docs/proposal/product-design/prototype/models/', '../prototype/fast-route/assets/models/']
  .map((p) => fileURLToPath(new URL(p, import.meta.url)));
const MODEL = /^[A-Za-z0-9_.-]+-[0-9a-f]{12}\.glb$/;
const TEXTURE = /^[a-z0-9_]+$/;
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

let repoIndex;
/** sha256 → path of every GLB in the repo's model folders (built once). */
function repoModels() {
  repoIndex ??= new Map(REPO_MODEL_DIRS.filter(existsSync).flatMap((dir) => readdirSync(dir).filter((f) => f.endsWith('.glb'))
    .map((f) => join(dir, f))).map((path) => [sha256(readFileSync(path)), path]));
  return repoIndex;
}

function common(res) {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-expose-headers', 'ETag, X-Catalog-Revision, X-Api-Version');
  res.setHeader('x-api-version', '1');
}
function fail(res, status, code, message) {
  common(res);
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify({ error: { code, message } }));
}
function send(res, bytes, type, cache, etag) {
  common(res);
  res.statusCode = 200;
  res.setHeader('content-type', type);
  res.setHeader('cache-control', cache);
  res.setHeader('etag', `"${etag}"`);
  res.end(bytes);
}

/** The bytes of a model the catalogue lists, or null. */
function modelBytes(db, config, name) {
  const row = db.prepare("SELECT file_sha256 FROM asset WHERE file = ? AND kind = 'model'").get(name);
  if (!row) return null;
  const candidates = [config.modelsDir && join(config.modelsDir, name), repoModels().get(row.file_sha256)].filter(Boolean);
  for (const path of candidates) {
    if (!existsSync(path)) continue;
    const bytes = readFileSync(path);
    if (sha256(bytes) === row.file_sha256) return { bytes, sha: row.file_sha256 };
    console.error(`catalog-asset: ${path} does not match the catalogue's sha256 for ${name}`);
  }
  return null;
}

/** True when a finish uses this texture (as its surface or its fabric). */
function textureInCatalogue(db, id) {
  return Boolean(db.prepare(`SELECT 1 FROM finish WHERE json_extract(data_json, '$.texture.id') = ? OR json_extract(data_json, '$.fabric') = ? LIMIT 1`).get(id, id));
}

export function catalogAssetHandler({ config = () => catalogReadConfig() } = {}) {
  return async function catalogAsset(req, res) {
    if (req.method === 'OPTIONS') {
      common(res);
      res.statusCode = 204;
      res.setHeader('access-control-allow-methods', 'GET');
      res.setHeader('access-control-allow-headers', 'If-None-Match');
      res.setHeader('access-control-max-age', '86400');
      return res.end();
    }
    if (req.method !== 'GET') { res.setHeader('allow', 'GET, OPTIONS'); return fail(res, 405, 'invalid_request', 'GET only'); }
    const q = new URL(req.url, 'http://catalog.local').searchParams;
    const model = q.get('model'), texture = q.get('texture'), map = q.get('map');
    const unknown = [...q.keys()].filter((k) => !['model', 'texture', 'map'].includes(k));
    if (unknown.length || (model === null) === (texture === null)) return fail(res, 400, 'invalid_request', 'give model=<file>, or texture=<id>&map=diff|nor|rough');
    if (model !== null && (!MODEL.test(model) || map !== null)) return fail(res, 400, 'invalid_request', 'model is <name>-<12 hex>.glb');
    if (texture !== null && (!TEXTURE.test(texture) || !TEXTURE_MAPS.includes(map))) return fail(res, 400, 'invalid_request', 'texture=<id>&map=diff|nor|rough');
    let db;
    try {
      const c = config();
      db = openCatalog(c);
      if (model !== null) {
        const found = modelBytes(db, c, model);
        if (!found) return fail(res, 404, 'not_found', 'no such model in the catalogue');
        if (req.headers['if-none-match'] === `"${found.sha}"`) { common(res); res.statusCode = 304; return res.end(); }
        return send(res, found.bytes, 'model/gltf-binary', 'public, max-age=31536000, immutable', found.sha);
      }
      const path = join(TEXTURES_DIR, texture, `${map}.webp`);
      if (!textureInCatalogue(db, texture) || !existsSync(path)) return fail(res, 404, 'not_found', 'no such texture in the catalogue');
      const bytes = readFileSync(path);
      return send(res, bytes, 'image/webp', 'public, max-age=86400', sha256(bytes));
    } catch (error) {
      console.error('catalog-asset:', error.message);
      return fail(res, 503, 'catalog_unavailable', 'the catalogue cannot be read right now');
    } finally {
      db?.close();
    }
  };
}
