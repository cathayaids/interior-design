// HTTP plumbing shared by the editor API routes (api/projects.js, api/room-edit.js, and
// server/room-history.js, which api/room-edit.js serves):
// response headers, the error shape of backend-api.md, the same-origin check, bounded JSON bodies and DB error mapping.
import { BODY_BYTES, ProjectInputError, validateJson } from './project-input.js';

export const PROJECT_ID = /^p_[A-Za-z0-9_-]{22}$/;
const ERRORS = {
  400: ['invalid_request', '專案資料格式不正確。'],
  401: ['unauthorized', '請提供專案存取憑證。'],
  403: ['forbidden', '這個請求不允許存取專案。'],
  404: ['not_found', '找不到這個專案。'],
  405: ['invalid_request', '這個專案端點不支援此方法。'],
  409: ['already_imported', '這份專案已經匯入。'],
  413: ['too_large', '專案資料超過大小上限。'],
  422: ['invalid_home', '房屋格局資料未通過檢查。'],
  429: ['busy', '修改太頻繁，請稍後再試。'],
  500: ['internal', '目前無法處理專案，請稍後再試。'],
  503: ['db_unavailable', '目前無法連線至資料庫，請稍後再試。'],
};
// Codes that share an HTTP status with another code.
const CODED = {
  furniture_outside: '有家具超過一半在房間外，請選擇刪除或移回房間內。',
  version_conflict: '這個房間剛在別的分頁改過，請重新整理。',
  operation_id_reused: '這個操作編號已經用在另一個修改上。',
  nothing_to_undo: '沒有可以復原的修改。',
  nothing_to_redo: '沒有可以重做的修改。',
  no_valid_commands: '這些修改都無法套用。',
};
const DB_CONNECTION_CODES = new Set([
  'NO_DATABASE', 'ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH', 'ENETUNREACH', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN',
  '57P01', '57P02', '57P03', '53300', '3D000', '28000', '28P01',
]);
const DB_SIZE_CHECKS = new Set(['projects_meta_check', 'rooms_geometry_check', 'rooms_state_check', 'home_versions_model_check',
  'layout_events_receipt_check']);

/** An error answer: `code` picks a coded error (version_conflict, …); `extra` adds top-level fields. */
export class ApiError extends Error {
  constructor(status, { code, issues, extra } = {}) {
    super(code ?? String(status));
    this.status = status;
    this.code = code;
    this.issues = issues;
    this.extra = extra;
  }
}

export function startJson(res) {
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-api-version', '1');
}

export function send(res, status, body) {
  res.statusCode = status;
  res.end(JSON.stringify(body));
}

export function fail(res, status, { code: coded, issues, extra } = {}) {
  const [code, message] = coded && CODED[coded] ? [coded, CODED[coded]] : ERRORS[status];
  return send(res, status, { error: { code, message }, ...(issues && { issues }), ...extra });
}

/**
 * Origins outside this host that may call the project API (AD-004, shared API): ALLOWED_ORIGINS, a comma-separated list
 * of exact origins such as `http://127.0.0.1:5182`. No wildcards, paths or trailing slashes: an entry that is not
 * exactly an http(s) origin is ignored and logged. Empty (the default) keeps the strict same-host check.
 */
let parsedFrom, parsedOrigins = new Set();
export function allowedOrigins(value = process.env.ALLOWED_ORIGINS ?? '') {
  if (value === parsedFrom) return parsedOrigins;
  const origins = new Set();
  for (const entry of value.split(',').map((item) => item.trim()).filter(Boolean)) {
    let ok = false;
    try {
      const url = new URL(entry);
      ok = ['http:', 'https:'].includes(url.protocol) && url.origin === entry && !entry.includes('*');
    } catch { /* not a URL */ }
    if (ok) origins.add(entry);
    else console.error(`ALLOWED_ORIGINS: ignoring "${entry}" (use exact origins such as http://127.0.0.1:5182)`);
  }
  parsedFrom = value;
  parsedOrigins = origins;
  return origins;
}

/** True when the request's Origin is listed in ALLOWED_ORIGINS (and so is not same-host). */
export function listedOrigin(req) {
  const { origin } = req.headers;
  return typeof origin === 'string' && allowedOrigins().has(origin);
}

/**
 * Whether the project routes (api/projects.js, api/room-edit.js and its room history) may use the database. Off unless
 * PROJECT_STORAGE_ENABLED is exactly "1", even when DATABASE_URL is set: nothing limits how many projects a client creates
 * yet (docs/engineering/backend-api.md). Off, those routes answer 503 db_unavailable and /api/ai-status reports
 * projects:false, so the page keeps its drafts in this browser.
 */
export const projectStorageEnabled = () => process.env.PROJECT_STORAGE_ENABLED === '1';

export function sameOrigin(req) {
  const { origin, host, 'sec-fetch-site': fetchSite } = req.headers;
  if (listedOrigin(req)) return true;            // an explicitly allowed origin, even from another site
  if (fetchSite === 'cross-site') return false;
  if (origin === undefined) return req.method === 'GET';
  try {
    const url = new URL(origin);
    return ['http:', 'https:'].includes(url.protocol) && url.origin === origin && url.host === host;
  } catch {
    return false;
  }
}

/**
 * CORS for listed origins: every answer to one of them names it, and a preflight (OPTIONS) is answered here.
 * Returns true when the request was a preflight and has been answered. Other origins get no CORS headers, so browsers
 * keep blocking them; the same-origin check above still refuses them.
 */
export function cors(req, res, methods) {
  res.setHeader('vary', 'Origin');
  if (!listedOrigin(req)) {
    if (req.method !== 'OPTIONS') return false;
    res.statusCode = 403;
    res.end();
    return true;
  }
  res.setHeader('access-control-allow-origin', req.headers.origin);
  res.setHeader('access-control-expose-headers', 'x-api-version, x-catalog-version, retry-after');
  if (req.method !== 'OPTIONS') return false;
  res.setHeader('access-control-allow-methods', methods);
  res.setHeader('access-control-allow-headers', 'authorization, content-type');
  res.setHeader('access-control-max-age', '600');
  res.statusCode = 204;
  res.end();
  return true;
}

/** The owner key from `Authorization: Bearer <43 chars>`, null when malformed, undefined when absent. */
export function bearer(req) {
  const header = req.headers.authorization;
  if (header === undefined) return undefined;
  return /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(header)?.[1] ?? null;
}

export async function readBody(req) {
  if (Number(req.headers['content-length']) > BODY_BYTES) throw new ProjectInputError(413);
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > BODY_BYTES) throw new ProjectInputError(413);
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new ProjectInputError();
  }
  validateJson(body);
  return body;
}

/** Answer any error a route threw: input errors, coded API errors, DB size checks, DB outages, then 500. */
export function failFor(req, res, error, where) {
  if (error instanceof ProjectInputError) {
    if (error.status === 413 && !req.complete) res.setHeader('connection', 'close');
    return fail(res, error.status, { code: error.code, issues: error.issues, extra: error.extra });
  }
  if (error instanceof ApiError) return fail(res, error.status, error);
  if (error.code === '23514' && DB_SIZE_CHECKS.has(error.constraint)) return fail(res, 413);
  if (DB_CONNECTION_CODES.has(error.code) || /^08[0-9A-Z]{3}$/.test(error.code) ||
      /^Connection terminated|^timeout exceeded when trying to connect/.test(error.message)) return fail(res, 503);
  console.error(where, error.code ?? error.name, error.message);
  return fail(res, 500);
}
