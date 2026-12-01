import { normalizeRoomState, STATE_VERSION } from '../prototype/fast-route/lib/edit-commands.js';
import { ADDABLE } from '../prototype/fast-route/lib/edit-furniture-catalog.js';
import { checkHome, homeFromLegacy } from '../prototype/fast-route/lib/home-model.js';
import { LIMITS } from '../prototype/fast-route/lib/layout.js';
import { fitRoomState } from './furniture-fit.js';
import { OWNER_KEY } from './rooms-sql.js';
import { projectCatalog } from './project-catalog.js';

export const BODY_BYTES = 256 * 1024;
const ROOM_BYTES = 64 * 1024;
const SKETCH_BYTES = 200 * 1024;
const ROOM_KEY = /^[a-z0-9-]{1,16}(?![\s\S])/;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const SPACES = ['客廳', '臥室', '餐廳', '廚房', '衛浴', '書房'];
const WINDOWS = ['落地窗', '半窗', '無窗', '開放通道', null];
const STATE_MAPS = {
  positions: (p) => record(p) && Number.isFinite(p.x) && Number.isFinite(p.z),
  rotations: Number.isFinite,
  variants: (n) => Number.isInteger(n) && n >= 0,
  materials: (s) => typeof s === 'string',
  sizes: (size) => record(size) && [size.w, size.d].every((n) => numeric(n) && Number(n) > 0),
};

export class ProjectInputError extends Error {
  constructor(status = 400, issues, { code, extra } = {}) {
    super('Invalid project input');
    this.status = status;
    this.issues = issues;
    this.code = code;       // overrides the status's default error code (e.g. 422 furniture_outside)
    this.extra = extra;     // more top-level response fields (e.g. pieces)
  }
}

function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function string(value, max, min = 0) {
  if (typeof value !== 'string') return false;
  const length = [...value].length;
  return length >= min && length <= max;
}
const nonempty = (value) => typeof value === 'string' && value.length > 0;
const numeric = (value) => ['number', 'string'].includes(typeof value) && value !== '' && Number.isFinite(Number(value));
const point = (p) => Array.isArray(p) && p.length === 2 && p.every((n) => Number.isFinite(n) && Math.abs(n) <= 1e6);
const dataUrl = (value) => typeof value === 'string' && /^\s*data:/i.test(value);
const requireInput = (condition) => { if (!condition) throw new ProjectInputError(); };
const limit = (condition) => { if (!condition) throw new ProjectInputError(413); };
const jsonBytes = (value) => Buffer.byteLength(JSON.stringify(value));

// Match PostgreSQL's JSON text encoding requirements before opening a connection.
// Use a stack so unusually deep JSON cannot overflow the request validator.
export function validateJson(value) {
  const stack = [{ value, depth: 0 }];
  while (stack.length) {
    const { value: entry, depth } = stack.pop();
    limit(depth <= 100);
    if (typeof entry === 'string') requireInput(!entry.includes('\u0000') && entry.isWellFormed());
    if (typeof entry === 'number') requireInput(Number.isFinite(entry));
    if (record(entry)) {
      for (const [key, child] of Object.entries(entry)) {
        requireInput(!key.includes('\u0000') && key.isWellFormed());
        stack.push({ value: child, depth: depth + 1 });
      }
    } else if (Array.isArray(entry)) {
      for (const child of entry) stack.push({ value: child, depth: depth + 1 });
    }
  }
}

function cleanMeta(value) {
  if (Array.isArray(value)) return value.filter((item) => !dataUrl(item)).map(cleanMeta);
  if (!record(value)) return value;
  return Object.fromEntries(Object.entries(value).filter(([, item]) => !dataUrl(item)).map(([key, item]) => [key, cleanMeta(item)]));
}

function validateHome(home) {
  requireInput(record(home) && home.schema === 'homemodel/1' && home.units === 'm');
  limit(jsonBytes(home) <= 512 * 1024);
  for (const field of ['storeys', 'rooms', 'walls', 'openings']) {
    requireInput(Array.isArray(home[field]) && home[field].every(record));
  }
  limit(home.rooms.length <= 60);
  requireInput(home.storeys.every((s) => nonempty(s.id) && (s.height === undefined || Number.isFinite(s.height))));
  requireInput(home.rooms.every((r) => nonempty(r.id) && nonempty(r.storey) &&
    Array.isArray(r.polygon) && r.polygon.every(point) &&
    (r.name == null || typeof r.name === 'string') && (r.ceiling == null || Number.isFinite(r.ceiling))));
  requireInput(home.walls.every((w) => nonempty(w.id) && point(w.a) && point(w.b) &&
    Number.isFinite(w.thickness) && (w.height == null || Number.isFinite(w.height))));
  requireInput(home.openings.every((o) => nonempty(o.id) && nonempty(o.wall) &&
    ['door', 'window', 'opening'].includes(o.kind) && [o.width, o.height].every((n) => Number.isFinite(n) && n > 0) &&
    Number.isFinite(o.offset) && (o.sill == null || Number.isFinite(o.sill))));
  for (const field of ['columns', 'beams', 'edits', 'warnings']) {
    if (home[field] !== undefined) requireInput(Array.isArray(home[field]) && home[field].every(record));
  }
  requireInput((home.columns ?? []).every((c) => Array.isArray(c.polygon) && c.polygon.every(point)));
  requireInput(home.north == null || Number.isFinite(home.north));
  requireInput(home.status === undefined || ['draft', 'confirmed'].includes(home.status));
  requireInput(home.scale === undefined || record(home.scale));
  if (home.source !== undefined) {
    requireInput(record(home.source));
    const { kind, sha256 } = home.source;
    requireInput(kind === undefined || ['legacy', 'manual', 'image', 'pdf', 'dxf', 'roomplan', 'ifc', 'glb', 'obj'].includes(kind));
    requireInput(sha256 == null || (typeof sha256 === 'string' && /^[a-f0-9]{64}$/i.test(sha256)));
  }
  // Bound the work of checkHome's pairwise polygon and 5 cm overlap checks.
  const boxes = home.rooms.map(({ polygon, storey }) => {
    limit(polygon.length <= 1000);
    const xs = polygon.map(([x]) => x), zs = polygon.map(([, z]) => z);
    return { storey, vertices: polygon.length, left: Math.min(...xs), right: Math.max(...xs),
      front: Math.min(...zs), back: Math.max(...zs) };
  });
  let work = 0;
  for (const [index, a] of boxes.entries()) {
    work += a.vertices ** 2;
    for (const b of boxes.slice(0, index)) {
      if (a.storey !== b.storey || a.vertices < 3 || b.vertices < 3) continue;
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const d = Math.min(a.back, b.back) - Math.max(a.front, b.front);
      if (w > 0 && d > 0) work += Math.ceil(w / 0.05) * Math.ceil(d / 0.05) * (a.vertices + b.vertices);
    }
  }
  const roomVertices = boxes.reduce((sum, box) => sum + box.vertices, 0);
  const columnVertices = (home.columns ?? []).reduce((sum, column) => sum + column.polygon.length, 0);
  work += roomVertices * columnVertices + home.rooms.length * home.walls.length;
  limit(work <= 20_000_000);
  const { errors } = checkHome(home);
  if (errors.length) throw new ProjectInputError(422, errors.map(({ code, target }) =>
    ({ code, target, message: '房屋格局資料未通過檢查。' })));
  return { ...home, status: 'confirmed' };
}

/** Room geometry as stored in rooms.geometry: w, d, h within LIMITS and the optional layout flags. */
export function validateGeometry(geometry) {
  requireInput(record(geometry));
  for (const [field, [min, max]] of Object.entries(LIMITS)) {
    requireInput(Number.isFinite(geometry[field]) && geometry[field] >= min && geometry[field] <= max);
  }
  requireInput(geometry.windowType === undefined || WINDOWS.includes(geometry.windowType));
  for (const field of ['openKitchen', 'deskByWindow']) {
    requireInput(geometry[field] === undefined || typeof geometry[field] === 'boolean');
  }
  requireInput(geometry.proposalDesk == null || typeof geometry.proposalDesk === 'string');
  limit(jsonBytes(geometry) <= ROOM_BYTES);
}

/**
 * removeOutside / clampOutside from a request body (backend-api.md「Furniture outside the room」).
 * @returns {{ remove: Map<string, Set<string>>, clampAll: boolean }}
 */
export function parseOutsideOptions({ removeOutside = [], clampOutside = false }, roomKeys) {
  requireInput(typeof clampOutside === 'boolean' && Array.isArray(removeOutside));
  limit(removeOutside.length <= 500);
  const remove = new Map();
  for (const entry of removeOutside) {
    requireInput(record(entry) && Object.keys(entry).every((field) => field === 'room' || field === 'id') &&
      string(entry.room, 16, 1) && string(entry.id, 40, 1));
    requireInput(roomKeys.includes(entry.room));
    if (!remove.has(entry.room)) remove.set(entry.room, new Set());
    remove.get(entry.room).add(entry.id);
  }
  return { remove, clampAll: clampOutside };
}

export const ROOM_STATE_BYTES = ROOM_BYTES;
export const SKETCH_LIMIT = SKETCH_BYTES;
export const SKETCH_URL = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/i;

function parseRoom(room, furnitureIds, dropped, fit) {
  requireInput(record(room) && typeof room.key === 'string' && ROOM_KEY.test(room.key) && SPACES.includes(room.space));
  const { key, space, name, geometry, state } = room;
  requireInput(name === undefined || string(name, 16));
  validateGeometry(geometry);
  requireInput(record(state) && state.v === STATE_VERSION);
  for (const [field, valid] of Object.entries(STATE_MAPS)) {
    requireInput(state[field] === undefined || (record(state[field]) && Object.values(state[field]).every(valid)));
  }
  for (const [fields, valid] of [
    [['removed', 'locked', 'hidden'], (item) => typeof item === 'string'],
    [['added', 'own'], record],
  ]) {
    for (const field of fields) requireInput(state[field] === undefined || (Array.isArray(state[field]) && state[field].every(valid)));
  }
  requireInput(state.style == null || record(state.style));
  requireInput(state.nextId === undefined || (Number.isInteger(state.nextId) && state.nextId >= 1));

  requireInput(room.sketches === undefined || record(room.sketches));
  const sketches = new Map(Object.entries(room.sketches ?? {}));
  const own = (state.own ?? []).map(({ sketch, ...piece }) => {
    requireInput([piece.w, piece.d, piece.h].every((n) => numeric(n) && Number(n) > 0));
    requireInput(piece.id === undefined || typeof piece.id === 'string' || Number.isSafeInteger(piece.id));
    requireInput(piece.label === undefined || typeof piece.label === 'string');
    const positioned = piece.x !== undefined || piece.z !== undefined;
    requireInput(!positioned || [piece.x, piece.z].every(numeric));
    if (sketch !== undefined) {
      requireInput(string(String(piece.id ?? ''), 16, 1) && typeof sketch === 'string');
      const id = String(piece.id);
      requireInput(!sketches.has(id) || sketches.get(id) === sketch);
      sketches.set(id, sketch);
    }
    return piece;
  });
  limit(jsonBytes({ ...state, ...(state.own !== undefined && { own }) }) <= ROOM_BYTES);
  for (const [pieceId, sketch] of sketches) {
    requireInput(string(pieceId, 16, 1) && typeof sketch === 'string');
    limit(Buffer.byteLength(sketch) <= SKETCH_BYTES);
    requireInput(/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(sketch));
  }

  const added = (state.added ?? []).filter((piece) => {
    requireInput((typeof piece.id === 'string' || Number.isSafeInteger(piece.id)) && string(piece.item, 80, 1));
    const positioned = piece.x !== undefined || piece.z !== undefined;
    requireInput(!positioned || [piece.x, piece.z].every(numeric));
    if (Object.hasOwn(ADDABLE, piece.item)) return true;
    if (furnitureIds.has(piece.item)) {
      requireInput([piece.sx, piece.sz].every((n) => numeric(n) && Number(n) > 0));
      requireInput(piece.h === undefined || numeric(piece.h));
      for (const field of ['model', 'label', 'tint', 'material']) {
        requireInput(piece[field] === undefined || typeof piece[field] === 'string');
      }
      return true;
    }
    dropped.push({ room: key, id: piece.item });
    return false;
  });
  const normalized = normalizeRoomState({ ...state, added, own });
  limit(jsonBytes(normalized) <= ROOM_BYTES);
  const fitted = fitRoomState({ key, space, geometry, state: normalized },
    { remove: fit.remove.get(key) ?? new Set(), clampAll: fit.clampAll });
  requireInput(!fitted.unknownRemovals.length);
  fit.adjusted.push(...fitted.adjusted);
  fit.outside.push(...fitted.outside);
  for (const removed of fitted.removed) if (removed.startsWith('own:')) sketches.delete(removed.slice(4));
  return { key, space, name, geometry, state: fitted.state, sketches: Object.fromEntries(sketches) };
}

export function parseProject(body) {
  requireInput(record(body));
  const { action, ownerKey, importId, name, clientBuild, catalogVersion, meta = {}, rooms, home, removeOutside = [], clampOutside = false } = body;
  const fields = new Set(['action', 'ownerKey', 'importId', 'name', 'clientBuild', 'catalogVersion', 'meta', 'rooms', 'home',
    'removeOutside', 'clampOutside']);
  requireInput(Object.keys(body).every((field) => fields.has(field)) && (action === undefined || action === 'create'));
  requireInput(typeof ownerKey === 'string' && ownerKey.length === 43 && OWNER_KEY.test(ownerKey));
  requireInput(importId === undefined || (typeof importId === 'string' && importId.length === 36 && UUID.test(importId)));
  requireInput(string(name, 60, 1) && (clientBuild === undefined || string(clientBuild, 40)));
  requireInput(record(meta) && Array.isArray(rooms));
  limit(Object.keys(meta).length <= 200 && rooms.length <= 30);

  const { version, furnitureIds } = projectCatalog();
  requireInput(catalogVersion === undefined || catalogVersion === version);
  // Furniture outside its room: removeOutside lists pieces the homeowner agreed to delete, clampOutside pulls every
  // other piece that is more than half outside back in.
  const roomKeys = rooms.filter(record).map((room) => room.key);
  const fit = { ...parseOutsideOptions({ removeOutside, clampOutside }, roomKeys), adjusted: [], outside: [] };
  const dropped = [];
  const parsedRooms = rooms.map((room) => parseRoom(room, furnitureIds, dropped, fit));
  requireInput(new Set(parsedRooms.map((room) => room.key)).size === parsedRooms.length);
  if (fit.outside.length) throw new ProjectInputError(422, undefined, { code: 'furniture_outside', extra: { pieces: fit.outside } });
  return {
    name, ownerKey, importId, meta: cleanMeta(meta), catalogVersion: version, rooms: parsedRooms, dropped, adjusted: fit.adjusted,
    home: home === undefined
      ? homeFromLegacy(parsedRooms.map(({ key, space, name, geometry }) => ({ ...geometry, id: key, space, name })))
      : validateHome(home),
  };
}
