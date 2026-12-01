// AD-004 stage 1: the editor's projects in the local backend (docs/engineering/backend-api.md, api/projects.js).
// The page keeps saving to this device first (draft-store.js). A project is also imported once with
// POST /api/projects and read back with GET /api/projects when it is opened. Writing edits back needs room-edit
// (stage 2), so until then the server copy is the state at import time: it is only applied to rooms not changed here
// since then. When the database is off or unreachable nothing changes for the homeowner.
// Pure functions plus thin fetch wrappers; the page passes in storage, fetch and the dialog.

export const OWNER_KEY_STORAGE = 'interior-design.owner-key.v1';
export const LINKS_STORAGE = 'interior-design.server-projects.v1';
const OWNER_KEY = /^[A-Za-z0-9_-]{43}$/;
const ROOM_KEY = /^[a-z0-9-]{1,16}$/;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const SERVER_ID = /^p_[A-Za-z0-9_-]{22}$/;
// What the server accepts (server/project-input.js); a room outside these stays on this device only.
export const SPACES = ['客廳', '臥室', '餐廳', '廚房', '衛浴', '書房'];
const WINDOWS = ['落地窗', '半窗', '無窗', '開放通道'];
const LIMITS = { w: [2, 60], d: [2, 60], h: [2, 12] };
const SKETCH = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/i;
const SKETCH_BYTES = 200 * 1024;
export const BODY_BYTES = 256 * 1024;

const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const chars = (text, max) => [...String(text)].slice(0, max).join('');

/** 32 random bytes as base64url without padding: 43 characters. */
export function newOwnerKey(random = globalThis.crypto) {
  const bytes = random.getRandomValues(new Uint8Array(32));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** This browser's owner key: read it, or make and keep one. Null when storage cannot keep it (nothing is sent then). */
export function ownerKey(storage, random = globalThis.crypto) {
  try {
    const saved = storage.getItem(OWNER_KEY_STORAGE);
    if (saved && OWNER_KEY.test(saved)) return saved;
    const key = newOwnerKey(random);
    storage.setItem(OWNER_KEY_STORAGE, key);
    return storage.getItem(OWNER_KEY_STORAGE) === key ? key : null;
  } catch {
    return null;
  }
}

/** JSON with object keys sorted, so a state read back from jsonb compares equal to the one sent. */
export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (record(value)) return '{' + Object.keys(value).sort().filter((key) => value[key] !== undefined)
    .map((key) => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  return JSON.stringify(value ?? null);
}

/* ---------- links: which server project each local project was imported as (kept apart from the drafts) ---------- */

export function readLinks(storage) {
  try {
    const links = JSON.parse(storage.getItem(LINKS_STORAGE) ?? '{}');
    return record(links) ? links : {};
  } catch {
    return {};
  }
}

/** The link of one local project; a new one gets its importId now, so a retry or a second tab reuses it. */
export function linkOf(storage, localId, newUuid = () => globalThis.crypto.randomUUID()) {
  const links = readLinks(storage);
  const link = links[localId];
  if (record(link) && UUID.test(link.importId ?? '')) return link;
  const fresh = { importId: newUuid() };
  writeLink(storage, localId, fresh);
  return readLinks(storage)[localId] ?? fresh;
}

export function writeLink(storage, localId, link) {
  try {
    const links = readLinks(storage);
    links[localId] = link;
    storage.setItem(LINKS_STORAGE, JSON.stringify(links));
  } catch { /* storage full or blocked: the import is repeated next time with a new id */ }
}

/* ---------- request body ---------- */

const keyOf = (id, index, used) => {
  let key = typeof id === 'string' && ROOM_KEY.test(id) ? id : 'room-' + index;
  while (used.has(key)) key = 'room-' + index + '-' + used.size;
  used.add(key);
  return key;
};

/** A sketch the server takes, else none (the piece stays, its drawing stays on this device). */
const sketchOk = (sketch) => typeof sketch === 'string' && SKETCH.test(sketch) && sketch.length <= SKETCH_BYTES;

/** The room's state as the server reads it: own pieces keep their sketch only when it is a small image data URL. */
export function stateForServer(state) {
  const own = (state.own ?? []).map(({ sketch, ...piece }) =>
    sketchOk(sketch) && piece.id != null && String(piece.id).length <= 16 ? { ...piece, sketch } : piece);
  return { ...structuredClone(state), own };
}

/**
 * The rooms to import. `rooms` are what the page knows: { id, name, space, geometry, state }.
 * Returns { rooms, skipped }: a room of a kind the server does not have (儲藏室, a custom name) or a size outside the
 * editor's limits is skipped and stays on this device only.
 */
export function roomsForImport(rooms) {
  const used = new Set();
  const out = [], skipped = [];
  rooms.forEach((room, index) => {
    const g = room.geometry ?? {};
    const sized = Object.entries(LIMITS).every(([field, [min, max]]) => Number.isFinite(g[field]) && g[field] >= min && g[field] <= max);
    if (!SPACES.includes(room.space) || !sized || !record(room.state) || room.state.v !== 1) { skipped.push(room.id); return; }
    const geometry = { w: g.w, d: g.d, h: g.h };
    if (WINDOWS.includes(g.windowType)) geometry.windowType = g.windowType;
    for (const field of ['openKitchen', 'deskByWindow']) if (typeof g[field] === 'boolean') geometry[field] = g[field];
    if (typeof g.proposalDesk === 'string') geometry.proposalDesk = g.proposalDesk;
    out.push({ key: keyOf(room.id, index, used), localId: room.id, space: room.space,
      name: chars(room.name || room.space, 16), geometry, state: stateForServer(room.state) });
  });
  return { rooms: out, skipped };
}

/** The POST body; `rooms` from roomsForImport (their localId stays on this side). */
export function importBody({ ownerKey: key, importId, name, meta = {}, rooms, clientBuild }) {
  return {
    ownerKey: key, importId, name: chars(name || '我的家', 60) || '我的家', meta,
    rooms: rooms.map(({ localId, ...room }) => room),
    ...(clientBuild ? { clientBuild: chars(clientBuild, 40) } : {}),
  };
}

/* ---------- requests ---------- */

export const API_BASE_STORAGE = 'interior-design.api-base';

/**
 * Where the API is: '' (this site, the default), or the origin of a shared API server set locally, never in the repo:
 * at build time (`API_BASE=… sh scripts/build-site.sh` writes <meta name="api-base">) or in this browser
 * (localStorage 'interior-design.api-base', which wins). Only an http(s) origin is taken; anything else means this site.
 */
export function apiBase({ meta = '', storage = null } = {}) {
  let local = '';
  try { local = storage?.getItem(API_BASE_STORAGE) ?? ''; } catch { /* blocked storage: the build setting */ }
  for (const value of [local, meta]) {
    if (!value) continue;
    try {
      const url = new URL(value);
      if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.origin;
    } catch { /* not a URL */ }
  }
  return '';
}

/**
 * One answer, read whatever happened: { status, body, retryAfter } with status 0 when the request never got an answer
 * (offline, or a cross-origin API that does not allow this page). No cookies are sent: the owner key is the credential.
 */
async function call(fetchFn, url, init) {
  try {
    const response = await fetchFn(url, { ...init, credentials: 'omit', cache: 'no-store' });
    let body = null;
    try { body = await response.json(); } catch { /* not JSON: the dev server without api/ answers HTML */ }
    return { status: response.status, body, retryAfter: Number(response.headers?.get?.('retry-after')) || 0 };
  } catch {
    return { status: 0, body: null, retryAfter: 0 };
  }
}

/**
 * Whether this server keeps projects: GET /api/ai-status answers 200 on every server and says `projects: true` when a
 * database is configured. Without it the page sends no project request at all, so a server without a database (CI,
 * a plain preview) logs no failed request in the console.
 */
export async function backendReady({ fetchFn, origin = '' }) {
  const { status, body } = await call(fetchFn, origin + '/api/ai-status', { method: 'GET' });
  return status === 200 && body?.projects === true;
}

/** True when the backend is simply not there (no database, no API on this server, offline): keep saving here only. */
export function unavailable({ status, body }) {
  return status === 0 || status === 404 && body?.error?.code !== 'not_found' || status === 503 || status === 502 || status === 504 ||
    status === 403 || (status >= 200 && status < 300 && !record(body));
}

/** The homeowner-facing message of an error answer (backend-api.md: `message` is safe to show). */
export function errorMessage({ body }, fallback = '目前無法存到資料庫，修改先存在這台裝置。') {
  const message = body?.error?.message;
  return typeof message === 'string' && message.length > 0 && message.length <= 200 ? message : fallback;
}

/**
 * Import a project. `decide(pieces)` is asked when furniture is more than half outside its room (422
 * furniture_outside) and answers 'remove', 'clamp' or null (not now). The same body is sent again with
 * removeOutside (pieces that can be removed; any that cannot are clamped) or clampOutside.
 * Returns { kind: 'saved', project, rooms, adjusted, dropped, removed } | { kind: 'unavailable' } |
 *   { kind: 'declined', pieces } | { kind: 'error', status, code, message }.
 */
export async function importProject({ fetchFn, body, decide, origin = '' }) {
  let request = body, removed = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    const answer = await call(fetchFn, origin + '/api/projects', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + body.ownerKey },
      body: JSON.stringify(request),
    });
    const { status, body: reply } = answer;
    if ((status === 200 || status === 201) && record(reply?.project) && SERVER_ID.test(reply.project.id ?? '')) {
      return { kind: 'saved', created: status === 201, project: reply.project, rooms: reply.rooms ?? [],
        adjusted: reply.adjusted ?? [], dropped: reply.dropped ?? [], removed };
    }
    if (unavailable(answer)) return { kind: 'unavailable' };
    if (status === 422 && reply?.error?.code === 'furniture_outside' && Array.isArray(reply.pieces) && attempt < 2) {
      const choice = await decide(reply.pieces);
      if (choice !== 'remove' && choice !== 'clamp') return { kind: 'declined', pieces: reply.pieces };
      const removable = choice === 'remove' ? reply.pieces.filter((piece) => piece.removable !== false) : [];
      removed = removable.map(({ room, id }) => ({ room, id }));
      request = { ...body, ...(removed.length ? { removeOutside: removed } : {}),
        ...(choice === 'clamp' || removable.length < reply.pieces.length ? { clampOutside: true } : {}) };
      continue;
    }
    return { kind: 'error', status, code: reply?.error?.code ?? 'internal', message: errorMessage(answer) };
  }
  return { kind: 'error', status: 422, code: 'furniture_outside', message: '家具位置還是超出房間，請在編輯器裡移回房間內。' };
}

/** Read a project as its owner: { kind: 'read', project, rooms } | { kind: 'unavailable' } | { kind: 'error', … }. */
export async function readProject({ fetchFn, id, ownerKey: key, origin = '' }) {
  if (!SERVER_ID.test(id ?? '') || !OWNER_KEY.test(key ?? '')) return { kind: 'error', status: 400, code: 'invalid_request', message: '' };
  const answer = await call(fetchFn, origin + '/api/projects?id=' + encodeURIComponent(id),
    { method: 'GET', headers: { authorization: 'Bearer ' + key } });
  const { status, body } = answer;
  if (status === 200 && record(body?.project) && Array.isArray(body.rooms)) return { kind: 'read', project: body.project, rooms: body.rooms };
  if (unavailable(answer)) return { kind: 'unavailable' };
  return { kind: 'error', status, code: body?.error?.code ?? 'internal', message: errorMessage(answer) };
}

/* ---------- reading back ---------- */

/** The text a room's state is compared by: what the server would be sent for it. */
export const stateText = (state) => canonical(stateForServer(state));

/**
 * What was sent for each room, so a later read knows which rooms are still as imported: the state text, the geometry
 * text (a size change is a resize) and the version from the import receipt.
 */
export function syncedRooms(rooms, receipt = []) {
  const versions = new Map(receipt.map(({ key, version }) => [key, version]));
  return Object.fromEntries(rooms.map(({ key, localId, state, geometry }) =>
    [key, { localId, text: canonical(state), geometry: canonical(geometry), version: versions.get(key) ?? 1 }]));
}

/* ---------- stage 2: room-edit ---------- */

/**
 * One room-edit write (apply, undo, redo or resize). Each attempt has its own operationId: a request that was not
 * written can be sent again changed (removeOutside, a later baseVersion) without `operation_id_reused`.
 * `body`: { action, projectId, room?, baseVersion, commands?, source?, geometry? }.
 * Returns { kind: 'ok', reply, removed } | { kind: 'unavailable' } | { kind: 'conflict', currentVersion, room } |
 *   { kind: 'rejected', results } | { kind: 'nothing' } | { kind: 'declined', pieces } | { kind: 'busy' } |
 *   { kind: 'error', status, code, message }.
 */
export async function roomWrite({ fetchFn, ownerKey: key, body, decide, origin = '', newId = () => globalThis.crypto.randomUUID(),
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
  let extra = {}, removed = [], waited = false;
  for (let attempt = 0; attempt < 4; attempt++) {
    const answer = await call(fetchFn, origin + '/api/room-edit', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
      body: JSON.stringify({ ...body, ...extra, operationId: newId() }),
    });
    const { status, body: reply } = answer;
    const code = reply?.error?.code;
    if (status === 200 && record(reply) && Number.isInteger(reply.version)) return { kind: 'ok', reply, removed };
    if (unavailable(answer)) return { kind: 'unavailable' };
    if (status === 422 && code === 'furniture_outside' && Array.isArray(reply.pieces)) {
      const choice = await decide(reply.pieces);
      if (choice !== 'remove' && choice !== 'clamp') return { kind: 'declined', pieces: reply.pieces };
      const removable = choice === 'remove' ? reply.pieces.filter((piece) => piece.removable !== false) : [];
      removed = removable.map(({ room, id }) => ({ room, id }));
      extra = { ...(removed.length ? { removeOutside: removed } : {}),
        ...(choice === 'clamp' || removable.length < reply.pieces.length ? { clampOutside: true } : {}) };
      continue;
    }
    if (status === 422 && code === 'no_valid_commands') return { kind: 'rejected', results: reply.results ?? [] };
    if (status === 409 && code === 'version_conflict') return { kind: 'conflict', currentVersion: reply.currentVersion ?? null, room: reply.room ?? null };
    if (status === 409 && (code === 'nothing_to_undo' || code === 'nothing_to_redo')) return { kind: 'nothing' };
    if (status === 429 && !waited) {
      waited = true;
      await wait(Math.min(Math.max(answer.retryAfter, 1), 60) * 1000);
      continue;
    }
    if (status === 429) return { kind: 'busy' };
    return { kind: 'error', status, code: code ?? 'internal', message: errorMessage(answer) };
  }
  return { kind: 'error', status: 422, code: 'furniture_outside', message: '家具位置還是超出房間，請在編輯器裡移回房間內。' };
}

/**
 * Whether a local change can go to the server, and how. `before`/`after` are the room's state texts around the change,
 * `synced` the room's link entry. A change that starts from a state the server does not have (an earlier change that
 * was not written) is not sent: that room keeps its edits here until it is in step again.
 */
export function writable(synced, before, after) {
  if (!synced || synced.diverged) return false;
  return synced.text === before && before !== after;
}

/**
 * The server state with this device's own-piece drawings put back: the server keeps sketches in their own table and
 * reads the state without them, and a drawing it did not take (too big, not an image) never left this device.
 */
export function withLocalSketches(serverState, localState) {
  const sketches = new Map((localState?.own ?? []).filter((piece) => piece.sketch != null).map((piece) => [String(piece.id), piece.sketch]));
  const state = structuredClone(serverState);
  if (Array.isArray(state.own)) {
    state.own = state.own.map((piece) => sketches.has(String(piece.id)) && piece.sketch == null ? { ...piece, sketch: sketches.get(String(piece.id)) } : piece);
  }
  return state;
}

/**
 * Which server rooms to apply. `local` maps each room key to the page's current state text (canonical) or is missing
 * when the room is gone here. A room is applied when its local state is still what was imported (or what was last
 * applied from the server); a room changed here since then keeps the local edits (stage 2 writes them back).
 * Returns [{ key, localId, state, version }].
 */
export function roomsToApply(serverRooms, synced, local) {
  const out = [];
  for (const room of serverRooms) {
    const seen = synced?.[room.key];
    if (!seen || !record(room.state)) continue;
    const here = local[room.key];
    if (here === undefined || here !== seen.text) continue;
    out.push({ key: room.key, localId: seen.localId, state: room.state, version: room.version });
  }
  return out;
}
