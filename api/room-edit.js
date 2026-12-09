// POST /api/room-edit: apply, undo, redo, resize (docs/engineering/backend-api.md). Also serves
// GET /api/room-history (AD-097, server/room-history.js), which vercel.json rewrites here as ?resource=history. Every write is one version-checked
// statement; the result runs through fitRoomState (furniture outside the room) before it is written.
import { createHash } from 'node:crypto';
import { reserveWithCount } from '../server/design-quota.js';
import { fitRoomState } from '../server/furniture-fit.js';
import { ApiError, bearer, cors, fail, failFor, PROJECT_ID, projectStorageEnabled, readBody, sameOrigin, send, startJson } from '../server/api-http.js';
import { parseOutsideOptions, ProjectInputError, ROOM_STATE_BYTES, SKETCH_LIMIT, SKETCH_URL, validateGeometry } from '../server/project-input.js';
import { runCommands } from '../server/room-edits.js';
import { isRoomHistory, roomHistoryHandler, withoutRewriteMarker } from '../server/room-history.js';
import { operationReceipt, ownedProject, redoTarget, roomRow, trimSnapshots, undoTarget, writeRoomState } from '../server/rooms-sql.js';

export const readsRequestBody = true;

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const ROOM_KEY = /^[a-z0-9-]{1,16}$/;
const ACTIONS = ['apply', 'undo', 'redo', 'resize'];
const FIELDS = {
  apply: ['commands', 'source', 'proposalId'],
  undo: [], redo: [],
  resize: ['geometry'],
};
const COMMON = ['projectId', 'room', 'action', 'operationId', 'baseVersion', 'removeOutside', 'clampOutside'];
export const WRITE_LIMIT = { perMinute: 120 };

const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const requireInput = (condition) => { if (!condition) throw new ProjectInputError(); };
const bytes = (value) => Buffer.byteLength(JSON.stringify(value));

/** JSON with sorted keys, so a retried request hashes the same whatever its key order. */
function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (record(value)) return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stable(value[k])}`).join(',')}}`;
  return JSON.stringify(value);
}

function parseBody(body) {
  requireInput(record(body) && ACTIONS.includes(body.action));
  const allowed = new Set([...COMMON, ...FIELDS[body.action]]);
  requireInput(Object.keys(body).every((field) => allowed.has(field)));
  const { projectId, room, operationId, baseVersion } = body;
  requireInput(typeof projectId === 'string' && PROJECT_ID.test(projectId));
  requireInput(typeof operationId === 'string' && UUID.test(operationId));
  requireInput(Number.isSafeInteger(baseVersion) && baseVersion >= 1);
  const roomRequired = body.action === 'apply' || body.action === 'resize';
  requireInput(roomRequired ? typeof room === 'string' && ROOM_KEY.test(room) : room === undefined || (typeof room === 'string' && ROOM_KEY.test(room)));
  if (body.action === 'apply') {
    const { commands, source = 'owner', proposalId } = body;
    requireInput(Array.isArray(commands) && commands.length >= 1);
    if (commands.length > 20) throw new ProjectInputError(413);
    requireInput(commands.every((cmd) => record(cmd) && typeof cmd.op === 'string'));
    requireInput(source === 'owner' || source === 'ai');
    requireInput(proposalId === undefined || (source === 'ai' && typeof proposalId === 'string' && UUID.test(proposalId)));
  }
  if (body.action === 'resize') requireInput(record(body.geometry));
  return body;
}

/** Own pieces carry their sketch inline; RoomState is stored without it and the sketch goes to room_sketches. */
function splitSketches(state) {
  const sketches = {};
  const own = (state.own ?? []).map(({ sketch, ...piece }) => {
    if (sketch === undefined) return piece;
    requireInput(typeof sketch === 'string' && SKETCH_URL.test(sketch) && String(piece.id).length <= 16);
    if (Buffer.byteLength(sketch) > SKETCH_LIMIT) throw new ProjectInputError(413);
    sketches[String(piece.id)] = sketch;
    return piece;
  });
  return { state: { ...state, own }, sketches: Object.keys(sketches).length ? sketches : null };
}

/** fitRoomState for one room, answering 422 furniture_outside / 400 like POST /api/projects. */
function fit(room, state, body) {
  const options = parseOutsideOptions(body, [room.room_key]);
  const got = fitRoomState({ key: room.room_key, space: room.space, geometry: room.geometry, state },
    { remove: options.remove.get(room.room_key) ?? new Set(), clampAll: options.clampAll });
  requireInput(!got.unknownRemovals.length);
  if (got.outside.length) throw new ProjectInputError(422, undefined, { code: 'furniture_outside', extra: { pieces: got.outside } });
  return got;
}

function conflict(currentVersion, room) {
  return new ApiError(409, { code: 'version_conflict', extra: { currentVersion, ...(room && { room }) } });
}

async function current(projectId, roomKey, baseVersion) {
  const room = await roomRow(projectId, roomKey);
  if (!room) throw new ApiError(404);
  if (room.version !== baseVersion) throw conflict(room.version, roomKey);
  return room;
}

async function applyAction(body) {
  const room = await current(body.projectId, body.room, body.baseVersion);
  const run = runCommands(room, room.state, body.commands);
  if (!run.applied.length) throw new ApiError(422, { code: 'no_valid_commands', extra: { results: run.results } });
  const split = splitSketches(run.state);
  const fitted = fit(room, split.state, body);
  if (bytes(fitted.state) > ROOM_STATE_BYTES) throw new ProjectInputError(413);
  return {
    room, state: fitted.state, sketches: split.sketches, kind: 'apply', actor: body.source === 'ai' ? 'ai' : 'owner',
    commands: run.applied, label: run.labels.join('、').slice(0, 200), aiRequestId: body.proposalId ?? null,
    receipt: { results: run.results, adjusted: fitted.adjusted },
  };
}

async function undoRedoAction(body) {
  const redo = body.action === 'redo';
  const target = redo ? await redoTarget(body.projectId) : await undoTarget(body.projectId);
  const state = redo ? target?.state_redo : target?.state_before;
  if (!target || state == null || (redo && target.stale)) throw new ApiError(409, { code: redo ? 'nothing_to_redo' : 'nothing_to_undo' });
  // Undo is project-wide: the client names the room it expects, and a different room is a conflict to re-read.
  if (body.room !== undefined && body.room !== target.room_key) {
    throw conflict((await roomRow(body.projectId, target.room_key))?.version ?? null, target.room_key);
  }
  const room = await current(body.projectId, target.room_key, body.baseVersion);
  const fitted = fit(room, state, body);
  return {
    room, state: fitted.state, sketches: null, kind: body.action, actor: 'owner', commands: [], label: target.label,
    revertsEventId: target.id, receipt: { room: room.room_key, adjusted: fitted.adjusted },
  };
}

async function resizeAction(body) {
  const room = await current(body.projectId, body.room, body.baseVersion);
  const geometry = { ...room.geometry, ...body.geometry };
  validateGeometry(geometry);
  const fitted = fit({ ...room, geometry }, room.state, body);
  return {
    room, state: fitted.state, sketches: null, kind: 'resize', actor: 'owner', commands: [], geometry,
    label: `房間尺寸改為 ${geometry.w}×${geometry.d} 公尺`,
    receipt: { geometry, replaced: [...fitted.adjusted.map(({ id }) => id), ...fitted.removed], adjusted: fitted.adjusted },
  };
}

function receiptOf(body, action) {
  return { operationId: body.operationId, room: action.room.room_key, state: action.state, label: action.label, ...action.receipt };
}

function replay(row, operationId) {
  const { state, ...receipt } = row.receipt;
  return { operationId, ...receipt, version: row.version, eventId: Number(row.id), state: state ?? row.state_after ?? null };
}

async function post(req, res, owner) {
  const body = parseBody(await readBody(req));
  if (owner === null) throw new ApiError(404);
  const project = await ownedProject(body.projectId, owner);
  if (!project) throw new ApiError(404);
  res.setHeader('x-catalog-version', project.catalog_version);

  const requestHash = createHash('sha256').update(stable(body)).digest();
  const answerReplay = (row) => {
    if (!row.request_sha256.equals(requestHash) || !row.receipt) throw new ApiError(409, { code: 'operation_id_reused' });
    return send(res, 200, replay(row, body.operationId));
  };
  const earlier = await operationReceipt(body.projectId, body.operationId);
  if (earlier) return answerReplay(earlier);

  // Fail closed: without a counter backend nothing limits writes to the shared database, so nothing is written
  // (the dev and Fly servers have a local counter).
  const quota = await reserveWithCount(`room-write:${body.projectId}`, WRITE_LIMIT.perMinute, 60);
  if (quota.state === 'unavailable') return fail(res, 503);
  if (quota.state === 'limited') {
    res.setHeader('retry-after', '60');
    return send(res, 429, { error: { code: 'busy', message: '修改太頻繁，請稍後再試。', limit: 'project-write' } });
  }

  // A retry of this operation running at the same time may commit first. Then this request can fail anywhere after the
  // lookup above: reading the room (its version moved on), the write's version check, or the unique operation_id
  // (which also keeps a second event from ever being written). Whatever failed, if the operation is now committed,
  // answer its receipt (or operation_id_reused when the request differs); otherwise the error stands.
  let action, written;
  try {
    action = body.action === 'apply' ? await applyAction(body)
      : body.action === 'resize' ? await resizeAction(body) : await undoRedoAction(body);
    written = await writeRoomState({
      projectId: body.projectId, roomKey: action.room.room_key, baseVersion: body.baseVersion, state: action.state,
      kind: action.kind, actor: action.actor, commands: action.commands, label: action.label, aiRequestId: action.aiRequestId ?? null,
      revertsEventId: action.revertsEventId ?? null, geometry: action.geometry ?? null, sketches: action.sketches,
      operationId: body.operationId, requestHash, receipt: receiptOf(body, action),
    });
    if (written.conflict !== undefined) {
      throw written.conflict === null ? new ApiError(404) : conflict(written.conflict, action.room.room_key);
    }
  } catch (error) {
    const committed = await operationReceipt(body.projectId, body.operationId);
    if (committed) return answerReplay(committed);
    if (error.code === '23503' && error.constraint === 'layout_events_ai_request_id_fkey') throw new ProjectInputError();
    throw error;
  }
  await trimSnapshots(body.projectId, action.room.room_key).catch((error) => console.error('room-edit trim', error.code ?? error.name));
  return send(res, 200, { ...receiptOf(body, action), version: written.version, eventId: written.eventId });
}

export default async function handler(req, res) {
  if (isRoomHistory(new URL(req.url, 'http://localhost'))) {
    withoutRewriteMarker(req);
    return roomHistoryHandler(req, res);
  }
  if (cors(req, res, 'POST')) return;
  startJson(res);
  if (req.method !== 'POST') {
    res.setHeader('allow', 'POST');
    return fail(res, 405);
  }
  if (!sameOrigin(req)) return fail(res, 403);
  if (!projectStorageEnabled()) return fail(res, 503);
  if (new URL(req.url, 'http://localhost').searchParams.has('t')) return fail(res, 403);
  const owner = bearer(req);
  if (owner === undefined) return fail(res, 401);
  try {
    return await post(req, res, owner);
  } catch (error) {
    return failFor(req, res, error, 'room-edit API');
  }
}
