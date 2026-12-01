import { createProject, newProjectId, readProject, undoTarget } from '../server/rooms-sql.js';
import { BODY_BYTES, parseProject, ProjectInputError, validateJson } from '../server/project-input.js';

export const readsRequestBody = true;

const PROJECT_ID = /^p_[A-Za-z0-9_-]{22}$/;
const ERRORS = {
  400: ['invalid_request', '專案資料格式不正確。'],
  401: ['unauthorized', '請提供專案存取憑證。'],
  403: ['forbidden', '這個請求不允許存取專案。'],
  404: ['not_found', '找不到這個專案。'],
  405: ['invalid_request', '這個專案端點不支援此方法。'],
  409: ['already_imported', '這份專案已經匯入。'],
  413: ['too_large', '專案資料超過大小上限。'],
  422: ['invalid_home', '房屋格局資料未通過檢查。'],
  500: ['internal', '目前無法處理專案，請稍後再試。'],
  503: ['db_unavailable', '目前無法連線至資料庫，請稍後再試。'],
};
const DB_CONNECTION_CODES = new Set([
  'NO_DATABASE', 'ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH', 'ENETUNREACH', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN',
  '57P01', '57P02', '57P03', '53300', '3D000', '28000', '28P01',
]);
const DB_SIZE_CHECKS = new Set(['projects_meta_check', 'rooms_geometry_check', 'rooms_state_check', 'home_versions_model_check']);

function send(res, status, body) {
  res.statusCode = status;
  res.end(JSON.stringify(body));
}

const CODED_ERRORS = {
  furniture_outside: '有家具超過一半在房間外，請選擇刪除或移回房間內。',
};

function fail(res, status, issues, { code: coded, extra } = {}) {
  const [code, message] = coded ? [coded, CODED_ERRORS[coded]] : ERRORS[status];
  return send(res, status, { error: { code, message }, ...(issues && { issues }), ...extra });
}

function sameOrigin(req) {
  const { origin, host, 'sec-fetch-site': fetchSite } = req.headers;
  if (fetchSite === 'cross-site') return false;
  if (origin === undefined) return req.method === 'GET';
  try {
    const url = new URL(origin);
    return ['http:', 'https:'].includes(url.protocol) && url.origin === origin && url.host === host;
  } catch {
    return false;
  }
}

async function readBody(req) {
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

function postResponse(project, rooms, dropped = [], adjusted = []) {
  const { id, name, metaVersion, catalogVersion, homeVersion } = project;
  return { project: { id, name, metaVersion, catalogVersion, homeVersion }, rooms, dropped, adjusted };
}

async function post(req, res) {
  const { dropped, adjusted, ...input } = parseProject(await readBody(req));
  const id = newProjectId();
  const { name, catalogVersion } = input;
  const receipt = postResponse({ id, name, catalogVersion, metaVersion: 1, homeVersion: 1 },
    input.rooms.map(({ key }) => ({ key, version: 1 })), dropped, adjusted);
  const result = await createProject({ ...input, id, importReceipt: input.importId ? receipt : null });
  if (result.conflict) return fail(res, 409);

  // Projects imported before this route shipped do not have a saved receipt.
  let body = result.receipt ?? receipt;
  if (!result.created && !result.receipt) {
    const existing = await readProject(result.id, input.ownerKey, false);
    if (!existing) return fail(res, 404);
    body = postResponse(projectFields(existing.project), existing.rooms.map(({ room_key, version }) => ({ key: room_key, version })));
  }
  res.setHeader('x-catalog-version', body.project.catalogVersion);
  return send(res, result.created ? 201 : 200, body);
}

function projectFields(project) {
  return {
    id: project.id, name: project.name, metaVersion: project.meta_version,
    catalogVersion: project.catalog_version, homeVersion: project.home_version,
  };
}

async function get(req, res, params) {
  const id = params.get('id');
  if (params.getAll('id').length !== 1 || (id.length !== 24 || !PROJECT_ID.test(id)) || params.getAll('t').length > 1 || params.has('home')) {
    return fail(res, 400);
  }
  const authorization = req.headers.authorization;
  if (authorization === undefined && !params.has('t')) return fail(res, 401);
  const readOnly = authorization === undefined;
  const key = readOnly ? params.get('t') : /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(authorization)?.[1];
  const result = await readProject(id, key, readOnly);
  if (!result) return fail(res, 404);

  const { project, rooms } = result;
  const undo = readOnly ? null : await undoTarget(id);
  res.setHeader('x-catalog-version', project.catalog_version);
  return send(res, 200, {
    project: { ...projectFields(project), meta: project.meta, homeDraftVersion: project.home_draft_version, readOnly },
    rooms: rooms.map((room) => ({
      key: room.room_key, name: room.name, space: room.space, geometry: room.geometry, frame: room.frame,
      homeRoomId: room.home_room_id, state: room.state, version: room.version, updatedAt: room.updated_at,
    })),
    undo: undo?.state_before == null ? null : { eventId: Number(undo.id), room: undo.room_key, label: undo.label ?? '' },
    redo: null,
  });
}

export default async function handler(req, res) {
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-api-version', '1');
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('allow', 'GET, POST');
    return fail(res, 405);
  }
  if (!sameOrigin(req)) return fail(res, 403);

  const params = new URL(req.url, 'http://localhost').searchParams;
  try {
    if (req.method === 'GET') return await get(req, res, params);
    if (params.has('t')) return fail(res, 403);
    if (params.has('id') || params.has('action') || params.has('home')) return fail(res, 400);
    return await post(req, res);
  } catch (error) {
    if (error instanceof ProjectInputError) {
      if (error.status === 413 && !req.complete) res.setHeader('connection', 'close');
      return fail(res, error.status, error.issues, error);
    }
    if (error.code === '23514' && DB_SIZE_CHECKS.has(error.constraint)) return fail(res, 413);
    if (DB_CONNECTION_CODES.has(error.code) || /^08[0-9A-Z]{3}$/.test(error.code) ||
        /^Connection terminated|^timeout exceeded when trying to connect/.test(error.message)) return fail(res, 503);
    console.error('projects API', error.code ?? error.name);
    return fail(res, 500);
  }
}
