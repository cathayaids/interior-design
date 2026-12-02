// POST /api/catalog-admin — the team's catalogue management API (AD-072; catalog-schema-assessment.md §4.2–4.3).
// Not part of the public contract (editor-openapi-v2.yaml): owners and share links never write the catalogue.
//
// Body: { "action": "create" | "get" | "list" | "update" | "check" | "submit" | "approve" | "reject" | "publish" | "changes", … }
// see server/catalog-admin.js for each action's fields and the change set format.
//
// Keys: every team member has their own key, so "the reviewer is not the author" means two people.
//   CATALOG_ADMIN_KEYS='{"3D":"<sha256 hex of the key>","PO":"<…>"}'   (only hashes on the server)
//   Authorization: Bearer <key>                                         (the key itself: 32–128 characters)
// Make a key and its hash:  node -e "const k=require('crypto').randomBytes(32).toString('base64url');console.log(k, require('crypto').createHash('sha256').update(k).digest('hex'))"
// Without CATALOG_ADMIN_KEYS the API is off (503): previews and the public site never get it.
// No key or a wrong key: 401. The catalogue it writes is the one server/catalog-db.js chose (never prod/ outside
// production).
// AD-073: after a publish the transitional catalog.js and library.json are generated again from that catalogue
// (server/catalog-legacy.js), so the pages show the new revision. A failure there is logged and does not undo the
// publish; `npm run catalog:generate -- --db <catalogue>` writes them again.
import { createHash, timingSafeEqual } from 'node:crypto';
import { AdminError, admin, openCatalogWriter } from '../server/catalog-admin.js';
import { catalogDb } from '../server/catalog-db.js';
import { writeLegacyFiles } from '../server/catalog-legacy.js';
import { readBody } from '../server/api-http.js';
import { ProjectInputError } from '../server/project-input.js';

export const readsRequestBody = true;

const ACTIONS = new Set(Object.keys(admin));
const KEY = /^Bearer ([A-Za-z0-9_-]{32,128})$/;

/** { name: hash } from CATALOG_ADMIN_KEYS, or null when the API is off. Throws on a malformed setting. */
export function adminKeys(value = process.env.CATALOG_ADMIN_KEYS) {
  if (!value?.trim()) return null;
  const parsed = JSON.parse(value);
  const entries = Object.entries(parsed ?? {});
  if (!entries.length || entries.some(([name, hash]) => !/^[\w .-]{1,40}$/.test(name) || !/^[0-9a-f]{64}$/.test(hash))) {
    throw new Error('CATALOG_ADMIN_KEYS must be {"<name>": "<sha256 hex>", …}');
  }
  return new Map(entries.map(([name, hash]) => [name, Buffer.from(hash, 'hex')]));
}

/** The name whose key this request carries, or null. Compares in constant time against every key. */
export function actorFor(req, keys) {
  const key = KEY.exec(req.headers.authorization ?? '')?.[1];
  if (!key) return null;
  const hash = createHash('sha256').update(key).digest();
  let actor = null;
  for (const [name, expected] of keys) if (timingSafeEqual(hash, expected)) actor = name;
  return actor;
}

function reply(res, status, body) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
}
const failure = (res, status, code, message, problems) => reply(res, status, { error: { code, message }, ...(problems && { problems }) });

/** The handler, with its settings passed in (tests); the default export reads them from the environment. */
export function createCatalogAdminHandler({ keys = () => adminKeys(), config = () => catalogDb(), now = () => new Date().toISOString(),
  afterPublish = () => {} } = {}) {
  return async function catalogAdmin(req, res) {
    if (req.method !== 'POST') {
      res.setHeader('allow', 'POST');
      return failure(res, 405, 'method', 'POST only');
    }
    let keyMap;
    try { keyMap = keys(); } catch (error) {
      console.error('catalog-admin:', error.message);
      return failure(res, 503, 'admin-misconfigured', 'the management API is not configured correctly');
    }
    if (!keyMap) return failure(res, 503, 'admin-disabled', 'the management API is off on this server');
    const actor = actorFor(req, keyMap);
    if (!actor) {
      res.setHeader('www-authenticate', 'Bearer');
      return failure(res, 401, 'unauthorized', 'a team management key is required');
    }
    let body;
    try { body = await readBody(req); } catch (error) {
      if (error instanceof ProjectInputError && error.status === 413) return failure(res, 413, 'too-large', 'request body too large');
      return failure(res, 400, 'invalid-input', 'the body must be a JSON object');
    }
    const { action, ...fields } = body ?? {};
    if (typeof action !== 'string' || !ACTIONS.has(action)) return failure(res, 400, 'invalid-input', `action is one of ${[...ACTIONS].join(', ')}`);
    let db;
    try {
      db = openCatalogWriter(config());
      const result = admin[action](db, { ...fields, actor, now: now() });
      if (action === 'publish') {
        try { afterPublish(db, result); } catch (error) { console.error(`catalog-admin: ${result.revision} published, but catalog.js/library.json were not generated:`, error.message); }
      }
      return reply(res, 200, { result });
    } catch (error) {
      if (error instanceof AdminError) return failure(res, error.status, error.code, error.message, error.problems);
      if (error.errcode === 5 || /database is locked|SQLITE_BUSY/.test(error.message)) return failure(res, 503, 'busy', 'another publish is running; try again');
      console.error('catalog-admin:', action, error.message);
      return failure(res, 500, 'internal', 'the catalogue could not be changed');
    } finally {
      db?.close();
    }
  };
}

/** After a publish: catalog.js and library.json from the catalogue just published. */
export const regenerateLegacyFiles = (db, result) => {
  const written = writeLegacyFiles(db);
  console.log(`catalog-admin: ${result.revision} published; wrote ${written.join(', ')}`);
};

export default createCatalogAdminHandler({ afterPublish: regenerateLegacyFiles });
