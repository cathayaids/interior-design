// GET /api/room-history?id=&room=&limit=&cursor=: one room's events, newest first (owner only).
// AD-097: served by api/room-edit.js (Vercel allows 12 functions). vercel.json rewrites /api/room-history to
// /api/room-edit?resource=history; scripts/dev-server.mjs applies the same rewrites. The handler below is unchanged.
import { ApiError, bearer, cors, fail, failFor, PROJECT_ID, projectStorageEnabled, sameOrigin, send, startJson } from './api-http.js';
import { roomForEdit, roomHistory } from './rooms-sql.js';

/** Whether a request to api/room-edit.js is a room-history request (the rewrite's ?resource=history, or the path). */
export function isRoomHistory(url) {
  return url.searchParams.get('resource') === 'history' || /\/room-history\/*$/.test(url.pathname);
}

/** The request URL without the rewrite's resource=history, so the handler sees the query as the client sent it. */
export function withoutRewriteMarker(req) {
  const url = new URL(req.url, 'http://localhost');
  const params = url.searchParams.getAll('resource');
  const i = params.indexOf('history');
  if (i === -1) return;
  params.splice(i, 1);
  url.searchParams.delete('resource');
  for (const value of params) url.searchParams.append('resource', value);
  req.url = `${url.pathname}${url.search}`;
}

const ROOM_KEY = /^[a-z0-9-]{1,16}$/;

async function get(req, res, params) {
  const known = new Set(['id', 'room', 'limit', 'cursor']);
  const keys = [...params.keys()];
  if (!keys.every((key) => known.has(key)) || new Set(keys).size !== keys.length) return fail(res, 400);
  const id = params.get('id'), room = params.get('room'), limitText = params.get('limit'), cursor = params.get('cursor');
  if (!id || !PROJECT_ID.test(id) || !room || !ROOM_KEY.test(room) ||
      (limitText !== null && !/^[1-9][0-9]{0,2}$/.test(limitText)) || (cursor !== null && !/^[1-9][0-9]{0,17}$/.test(cursor))) {
    return fail(res, 400);
  }
  const limit = limitText ? Number(limitText) : 50;
  if (limit > 100) return fail(res, 400);
  const owner = bearer(req);
  if (owner === undefined) return fail(res, 401);
  if (owner === null) throw new ApiError(404);
  const found = await roomForEdit(id, owner, room);
  if (!found) throw new ApiError(404);
  const { rows, more } = await roomHistory(id, room, limit, cursor ?? null);
  const items = rows.map((row) => ({
    eventId: Number(row.id), version: row.version, kind: row.kind, actor: row.actor, label: row.label,
    createdAt: row.created_at.toISOString(), aiSentence: row.sentence ?? null,
  }));
  return send(res, 200, { items, nextCursor: more ? String(items.at(-1).eventId) : null });
}

export async function roomHistoryHandler(req, res) {
  if (cors(req, res, 'GET')) return;
  startJson(res);
  if (req.method !== 'GET') {
    res.setHeader('allow', 'GET');
    return fail(res, 405);
  }
  if (!sameOrigin(req)) return fail(res, 403);
  if (!projectStorageEnabled()) return fail(res, 503);
  try {
    return await get(req, res, new URL(req.url, 'http://localhost').searchParams);
  } catch (error) {
    return failFor(req, res, error, 'room-history API');
  }
}
