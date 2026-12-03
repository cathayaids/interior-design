// AD-081 (B-061-1): RoomState v2, the room as explicit placements (AD-061 plan §3, decisions §9).
// One shared pure function for the browser (local drafts) and, later, the server. The JSON Schema is RoomStateV2 in
// docs/engineering/editor-openapi-v2.yaml; this module enforces the same shape plus the rules a schema cannot say
// (unique instance ids, attachedTo targets, catalogue checks when a resolver is given).
//
//   normalizeRoomStateV2(raw)                         shape only
//   normalizeRoomStateV2(raw, { catalog })            and every selection against the catalogue (lib/catalog-resolver.js)
//
// Returns a new canonical document: fixed key order, defaults dropped, colours in lower case and, with a catalogue,
// legacy short ids rewritten to canonical ones, so normalising twice gives identical JSON.
// Throws RoomStateError: status 400 with every problem in `issues`, or 413 above 64 KiB.
//
// Units (D2): position in metres, rotationY in room-local radians, every size in whole millimetres (`sizeMm`).

export const STATE_V2 = 2;
export const ROOM_STATE_V2_BYTES = 64 * 1024;

const INSTANCE_ID = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,79}$/;
const REVISION = /^r[1-9][0-9]*$/;
const LAYOUT_REV = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,39}$/;
const COLOR = /^color\/#[0-9a-f]{6}$/i;
const SURFACE = /^[a-z]+(?::[a-z0-9_-]{1,16})?$/;
const USER_VARIANT = /^user:/;
const MAX_PLACEMENTS = 500;
const MAX_POSITION_M = 100;
const MAX_SIZE_MM = 60000;

/** Where each v1 field goes in v2 (plan §3 table). Every key of v1's emptyRoomState() is here; the test checks it. */
export const V1_FIELD_MAP = Object.freeze({
  v: 'v (2)',
  positions: 'placements[].position',
  rotations: 'placements[].rotationY',
  removed: 'removedDefaults[] (D5 a)',
  variants: 'placements[].selection.variantIndex',
  materials: 'placements[].selection.finishOptionId (furniture, color/#rrggbb included: D1 a); surfaceFinishes (floor, wall, cabinet)',
  added: 'placements[] (selection to the item, origin user)',
  own: 'placements[].custom { kind: own, sizeMm, label, color? } (D1 a); room_sketches re-keyed by instanceId',
  nextId: 'nextInstance (room counter; ids are never reused)',
  style: 'style',
  locked: 'placements[].locked; surfaceFlags[surface].locked',
  hidden: 'placements[].hidden; surfaceFlags[surface].hidden',
  sizes: 'placements[].sizeMm (range and room items: D3, D15 d)',
  curatedItems: 'placements[] (selection to mock-*) with quote { unitPriceTwd, name, variant } (D7 a)',
});

export class RoomStateError extends Error {
  constructor(status, issues) {
    super(status === 413 ? 'RoomState v2 is larger than 64 KiB' : `Invalid RoomState v2: ${issues.map((i) => `${i.path} ${i.message}`).join('; ')}`);
    this.status = status;
    this.code = status === 413 ? 'room_state_too_large' : 'invalid_room_state';
    this.issues = issues;
  }
}

const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const bytes = (value) => new TextEncoder().encode(JSON.stringify(value)).length;
const text = (v, max) => typeof v === 'string' && v.length >= 1 && [...v].length <= max;
const mmInt = (v) => Number.isSafeInteger(v) && v > 0 && v <= MAX_SIZE_MM;
const metres = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_POSITION_M;
// Angles are kept in [0, 2π) so the same turn is always written the same way.
const TURN = 2 * Math.PI;
const angle = (a) => { const r = ((a % TURN) + TURN) % TURN; return r < 1e-9 || TURN - r < 1e-9 ? 0 : r; };

/**
 * @param {unknown} raw a RoomState v2 document
 * @param {{ catalog?: ReturnType<import('./catalog-resolver.js').createCatalogResolver> }} [options]
 */
export function normalizeRoomStateV2(raw, { catalog = null } = {}) {
  let size;
  try { size = bytes(raw); } catch { throw new RoomStateError(400, [{ path: '', message: 'is not JSON' }]); }
  if (size > ROOM_STATE_V2_BYTES) throw new RoomStateError(413, [{ path: '', message: `${size} bytes` }]);
  const issues = [];
  const bad = (path, message) => { issues.push({ path, message }); return undefined; };
  const only = (obj, path, keys) => { for (const k of Object.keys(obj)) if (!keys.includes(k)) bad(`${path}.${k}`, 'is not a v2 field'); };

  if (!record(raw)) throw new RoomStateError(400, [{ path: '', message: 'must be an object' }]);
  only(raw, '', ['v', 'catalogRevision', 'layoutRev', 'nextInstance', 'placements', 'removedDefaults', 'surfaceFinishes', 'surfaceFlags', 'style']);
  if (raw.v !== STATE_V2) bad('.v', 'must be 2');
  if (typeof raw.catalogRevision !== 'string' || !REVISION.test(raw.catalogRevision)) bad('.catalogRevision', 'is required, r<N>');
  if (typeof raw.layoutRev !== 'string' || !LAYOUT_REV.test(raw.layoutRev)) bad('.layoutRev', 'is required: the layout version the default placements came from (D12)');

  const ids = new Map();   // instanceId → where it is used, across placements and removedDefaults
  const selectionOf = (s, path) => {
    if (!record(s)) return bad(path, 'is required');
    only(s, path, ['itemId', 'variantIndex', 'finishOptionId', 'variantRef']);
    if (!text(s.itemId, 80)) bad(`${path}.itemId`, 'is required');
    if (!Number.isSafeInteger(s.variantIndex) || s.variantIndex < 0) bad(`${path}.variantIndex`, 'must be an integer ≥ 0');
    if (s.finishOptionId !== undefined && !text(s.finishOptionId, 80)) bad(`${path}.finishOptionId`, 'must be a finish id or color/#rrggbb');
    if (s.variantRef !== undefined) bad(`${path}.variantRef`, typeof s.variantRef === 'string' && USER_VARIANT.test(s.variantRef)
      ? 'homeowner variants (user:) are not supported in v2\'s first version (D6)' : 'is reserved for homeowner variants');
    const finish = typeof s.finishOptionId === 'string' && COLOR.test(s.finishOptionId) ? s.finishOptionId.toLowerCase() : s.finishOptionId;
    return { itemId: s.itemId, variantIndex: s.variantIndex, ...(finish !== undefined && { finishOptionId: finish }) };
  };
  const sizeOf = (z, path, needHeight) => {
    if (!record(z)) return bad(path, 'must be { w, d, h } in whole millimetres');
    only(z, path, ['w', 'd', 'h']);
    if (!mmInt(z.w) || !mmInt(z.d)) bad(path, 'w and d must be whole millimetres > 0');
    if (z.h !== undefined && !mmInt(z.h)) bad(`${path}.h`, 'must be whole millimetres > 0');
    if (needHeight && z.h === undefined) bad(`${path}.h`, 'is required');
    return { w: z.w, d: z.d, ...(z.h !== undefined && { h: z.h }) };
  };
  const placementOf = (p, path, { removed = false } = {}) => {
    if (!record(p)) return bad(path, 'must be an object');
    only(p, path, removed
      ? ['instanceId', 'selection', 'position', 'rotationY', 'sizeMm', 'attachedTo']
      : ['instanceId', 'selection', 'custom', 'position', 'rotationY', 'sizeMm', 'attachedTo', 'quote', 'origin', 'locked', 'hidden']);
    if (typeof p.instanceId !== 'string' || !INSTANCE_ID.test(p.instanceId)) bad(`${path}.instanceId`, 'is required');
    else if (ids.has(p.instanceId)) bad(`${path}.instanceId`, `${p.instanceId} is already used by ${ids.get(p.instanceId)}`);
    else ids.set(p.instanceId, path);
    const out = { instanceId: p.instanceId };
    // A placement is a catalogue selection, or (D1 a) the homeowner's own piece, which has no catalogue row.
    if (!removed && p.custom !== undefined) {
      if (p.selection !== undefined) bad(`${path}.selection`, 'a custom piece has no catalogue selection');
      const c = p.custom;
      if (!record(c) || c.kind !== 'own') bad(`${path}.custom.kind`, 'must be own');
      else {
        only(c, `${path}.custom`, ['kind', 'sizeMm', 'label', 'color']);
        if (c.label !== undefined && !text(c.label, 40)) bad(`${path}.custom.label`, 'must be 1–40 characters');
        if (c.color !== undefined && !(typeof c.color === 'string' && COLOR.test(c.color))) bad(`${path}.custom.color`, 'must be color/#rrggbb');
        out.custom = { kind: 'own', sizeMm: sizeOf(c.sizeMm, `${path}.custom.sizeMm`, true),
          ...(c.label !== undefined && { label: c.label }), ...(c.color !== undefined && { color: c.color.toLowerCase() }) };
      }
      if (p.sizeMm !== undefined) bad(`${path}.sizeMm`, 'a custom piece keeps its size in custom.sizeMm');
    } else {
      out.selection = selectionOf(p.selection, `${path}.selection`);
    }
    const pos = p.position;
    if (!record(pos) || !metres(pos.x) || !metres(pos.z)) bad(`${path}.position`, 'must be { x, z } in metres');
    else only(pos, `${path}.position`, ['x', 'z']);
    out.position = record(pos) ? { x: pos.x, z: pos.z } : pos;
    if (typeof p.rotationY !== 'number' || !Number.isFinite(p.rotationY)) bad(`${path}.rotationY`, 'must be radians');
    out.rotationY = Number.isFinite(p.rotationY) ? angle(p.rotationY) : p.rotationY;
    if (p.sizeMm !== undefined && !out.custom) out.sizeMm = sizeOf(p.sizeMm, `${path}.sizeMm`, false);
    if (p.attachedTo !== undefined) {
      if (typeof p.attachedTo !== 'string' || !INSTANCE_ID.test(p.attachedTo)) bad(`${path}.attachedTo`, 'must be an instanceId');
      else out.attachedTo = p.attachedTo;
    }
    if (removed) return out;
    if (p.quote !== undefined) {
      const q = p.quote;
      if (!record(q)) bad(`${path}.quote`, 'must be an object');
      else {
        only(q, `${path}.quote`, ['unitPriceTwd', 'name', 'variant']);
        if (!Number.isSafeInteger(q.unitPriceTwd) || q.unitPriceTwd <= 0) bad(`${path}.quote.unitPriceTwd`, 'must be a whole TWD amount > 0');
        if (!text(q.name, 120)) bad(`${path}.quote.name`, 'must be 1–120 characters');
        if (q.variant !== undefined && !text(q.variant, 120)) bad(`${path}.quote.variant`, 'must be 1–120 characters');
        out.quote = { unitPriceTwd: q.unitPriceTwd, name: q.name, ...(q.variant !== undefined && { variant: q.variant }) };
      }
    }
    if (p.origin !== 'default' && p.origin !== 'user') bad(`${path}.origin`, 'must be default or user (D12)');
    out.origin = p.origin;
    for (const flag of ['locked', 'hidden']) {
      if (p[flag] !== undefined && typeof p[flag] !== 'boolean') bad(`${path}.${flag}`, 'must be a boolean');
      if (p[flag] === true) out[flag] = true;
    }
    return out;
  };

  const list = (value, path) => {
    if (!Array.isArray(value)) { bad(path, 'must be an array'); return []; }
    if (value.length > MAX_PLACEMENTS) bad(path, `at most ${MAX_PLACEMENTS}`);
    return value;
  };
  const placements = list(raw.placements, '.placements').map((p, i) => placementOf(p, `.placements[${i}]`));
  const removedDefaults = (raw.removedDefaults === undefined ? [] : list(raw.removedDefaults, '.removedDefaults'))
    .map((p, i) => placementOf(p, `.removedDefaults[${i}]`, { removed: true }));

  // D4 a: a companion follows one main piece in the room; the main piece follows nobody (no chains, no cycles).
  // A removed default keeps whom it followed (D5 a), so putting it back can follow again; its main piece may be placed
  // or removed itself. A placed companion must follow a placed piece.
  const byId = new Map();
  for (const p of [...placements, ...removedDefaults]) if (p && !byId.has(p.instanceId)) byId.set(p.instanceId, p);   // the first use owns the id
  const placed = new Set(placements);
  const follows = (list, name, mustBePlaced) => list.forEach((p, i) => {
    if (!p?.attachedTo) return;
    const main = byId.get(p.attachedTo);
    if (!main || main === p || (mustBePlaced && !placed.has(main))) bad(`.${name}[${i}].attachedTo`, `must name another ${mustBePlaced ? 'placement' : 'piece'} in this room`);
    else if (main.attachedTo) bad(`.${name}[${i}].attachedTo`, `${main.instanceId} follows another piece itself`);
  });
  follows(placements, 'placements', true);
  follows(removedDefaults, 'removedDefaults', false);

  const surfaceFinishes = {};
  if (raw.surfaceFinishes !== undefined) {
    if (!record(raw.surfaceFinishes)) bad('.surfaceFinishes', 'must be an object');
    else for (const key of Object.keys(raw.surfaceFinishes).sort()) {
      const v = raw.surfaceFinishes[key];
      if (!SURFACE.test(key)) bad(`.surfaceFinishes.${key}`, 'is not a surface (floor, wall, cabinet, wall:<side>)');
      else if (!text(v, 80)) bad(`.surfaceFinishes.${key}`, 'must be a finish id or color/#rrggbb');
      else surfaceFinishes[key] = COLOR.test(v) ? v.toLowerCase() : v;
    }
  }

  const surfaceFlags = {};
  if (raw.surfaceFlags !== undefined) {
    if (!record(raw.surfaceFlags)) bad('.surfaceFlags', 'must be an object');
    else for (const key of Object.keys(raw.surfaceFlags).sort()) {
      const flags = raw.surfaceFlags[key];
      if (!SURFACE.test(key)) { bad(`.surfaceFlags.${key}`, 'must name a surface'); continue; }
      if (!record(flags)) { bad(`.surfaceFlags.${key}`, 'must be { locked?, hidden? }'); continue; }
      only(flags, `.surfaceFlags.${key}`, ['locked', 'hidden']);
      for (const field of ['locked', 'hidden']) if (flags[field] !== undefined && typeof flags[field] !== 'boolean') bad(`.surfaceFlags.${key}.${field}`, 'must be boolean');
      const value = { ...(flags.locked === true && {locked:true}), ...(flags.hidden === true && {hidden:true}) };
      if (Object.keys(value).length) surfaceFlags[key] = value;
    }
  }
  let style = null;
  if (raw.style !== undefined && raw.style !== null) {
    if (!record(raw.style) || !text(raw.style.name, 40)) bad('.style', 'must be { name, look? } or null');
    else {
      only(raw.style, '.style', ['name', 'look']);
      if (raw.style.look !== undefined && !text(raw.style.look, 80)) bad('.style.look', 'must be a look name');
      style = { name: raw.style.name, ...(raw.style.look !== undefined && { look: raw.style.look }) };
    }
  }

  // Instance ids come from a room counter and are never reused (undo, receipts and sketches refer to them):
  // the counter is always above every p<N> id in use.
  if (raw.nextInstance !== undefined && (!Number.isSafeInteger(raw.nextInstance) || raw.nextInstance < 1)) bad('.nextInstance', 'must be an integer ≥ 1');
  const used = [...ids.keys()].map((id) => /^p([1-9][0-9]*)$/.exec(id)).filter(Boolean).map((m) => Number(m[1]));
  const nextInstance = Math.max(Number.isSafeInteger(raw.nextInstance) ? raw.nextInstance : 1, used.length ? Math.max(...used) + 1 : 1);

  if (catalog) checkAgainstCatalog(catalog, placements, removedDefaults, surfaceFinishes, bad);
  if (issues.length) throw new RoomStateError(400, issues);

  const out = { v: STATE_V2, catalogRevision: raw.catalogRevision, layoutRev: raw.layoutRev, nextInstance, placements,
    removedDefaults, surfaceFinishes, ...(Object.keys(surfaceFlags).length && {surfaceFlags}), style };
  const outSize = bytes(out);
  if (outSize > ROOM_STATE_V2_BYTES) throw new RoomStateError(413, [{ path: '', message: `${outSize} bytes` }]);
  return out;
}

/** Selections resolve; sizeMm only on range and room items (D3, D15 d), inside the range; finishes belong to the item. */
function checkAgainstCatalog(catalog, placements, removedDefaults, surfaceFinishes, bad) {
  const check = (p, path) => {
    if (!p?.selection) return;
    const { itemId, variantIndex, finishOptionId } = p.selection;
    const found = catalog.item({ itemId, variantIndex });
    if (!found) return bad(`${path}.selection`, `${itemId} #${variantIndex} is not in catalogue ${catalog.revision}`);
    // A saved room is compared selection by selection (D9 a): always the canonical ids, never a legacy short one.
    p.selection.itemId = found.itemId;
    if (finishOptionId !== undefined) {
      const withFinish = catalog.item({ itemId, variantIndex, finishOptionId });
      if (withFinish.unresolved.includes('finish')) bad(`${path}.selection.finishOptionId`, `${finishOptionId} is not a finish of ${found.itemId}`);
      else p.selection.finishOptionId = withFinish.finish.id;
    }
    if (p.sizeMm === undefined) return;
    if (found.sizeMode !== 'range' && found.sizeMode !== 'room') {
      return bad(`${path}.sizeMm`, `${found.itemId} has a catalogue size (${found.sizeMode}); only range and room items keep their own`);
    }
    if (found.sizeMode === 'range') {
      for (const side of ['w', 'd', 'h']) {
        const axis = found.resize?.[side], v = p.sizeMm[side];
        if (v === undefined) continue;
        if (!axis) bad(`${path}.sizeMm.${side}`, `${found.itemId} cannot change ${side}`);
        // A size the layout computed for the room (origin default, removed defaults too) only has to be in range;
        // the step applies to sizes the homeowner chose (PO 2026-12-03, AD-083: converted rooms draw like v1).
        else if (v < axis.minMm || v > axis.maxMm || (p.origin === 'user' && (v - axis.minMm) % axis.stepMm !== 0)) {
          bad(`${path}.sizeMm.${side}`, p.origin === 'user' ? `${v} is outside ${axis.minMm}–${axis.maxMm} in steps of ${axis.stepMm}`
            : `${v} is outside ${axis.minMm}–${axis.maxMm}`);
        }
      }
    }
  };
  placements.forEach((p, i) => check(p, `.placements[${i}]`));
  removedDefaults.forEach((p, i) => check(p, `.removedDefaults[${i}]`));
  for (const [surface, id] of Object.entries(surfaceFinishes)) {
    const finish = catalog.finish(`materials.${surface.split(':')[0]}`, id);
    if (!finish) bad(`.surfaceFinishes.${surface}`, `${id} is not in catalogue ${catalog.revision}`);
    else surfaceFinishes[surface] = finish.id;
  }
}

/** The response field for sizes the catalogue corrected: [{ room, instanceId, from, to }] (sizes in mm). */
export const sizeAdjusted = (room, instanceId, from, to) => ({ room, instanceId, from, to });
