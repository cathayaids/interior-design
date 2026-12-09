import { isGateCredential } from '../server/api-access.js';
import { createProject, newProjectId, readProject, undoTarget } from '../server/rooms-sql.js';
import { parseProject } from '../server/project-input.js';
import { bearer, cors, fail, failFor, PROJECT_ID, projectStorageEnabled, readBody, sameOrigin, send, startJson } from '../server/api-http.js';

export const readsRequestBody = true;

function postResponse(project, rooms, dropped = [], adjusted = []) {
  const { id, name, metaVersion, catalogVersion, homeVersion } = project;
  return { project: { id, name, metaVersion, catalogVersion, homeVersion }, rooms, dropped, adjusted };
}

async function post(req, res) {
  const { dropped, adjusted, ...input } = parseProject(await readBody(req));
  if (isGateCredential(req, input.ownerKey)) return fail(res, 401);
  const id = newProjectId();
  const { name, catalogVersion } = input;
  const receipt = postResponse({ id, name, catalogVersion, metaVersion: 1, homeVersion: 1 },
    input.rooms.map(({ key }) => ({ key, version: 1 })), dropped, adjusted);
  const result = await createProject({ ...input, id, importReceipt: input.importId ? receipt : null });
  if (result.conflict) return fail(res, 409, { code: 'already_imported' });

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
  const owner = bearer(req);
  if (owner === undefined && !params.has('t')) return fail(res, 401);
  const readOnly = owner === undefined;
  const key = readOnly ? params.get('t') : owner;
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
  if (cors(req, res, 'GET, POST')) return;
  startJson(res);
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('allow', 'GET, POST');
    return fail(res, 405);
  }
  if (!sameOrigin(req)) return fail(res, 403);
  if (!projectStorageEnabled()) return fail(res, 503);

  const params = new URL(req.url, 'http://localhost').searchParams;
  try {
    if (req.method === 'GET') return await get(req, res, params);
    if (params.has('t')) return fail(res, 403);
    if (params.has('id') || params.has('action') || params.has('home')) return fail(res, 400);
    return await post(req, res);
  } catch (error) {
    return failFor(req, res, error, 'projects API');
  }
}
