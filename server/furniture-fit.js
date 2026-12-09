// Furniture that a RoomState places outside its room (AD-004, PO decision 2026-12-01).
//
// Each placed piece's footprint comes from the same layout engine the editor draws with (catalogue size, variant,
// resize and rotation), compared with the room rectangle geometry.w × geometry.d (room-centred frame metres):
// - no part outside: unchanged;
// - at most half of its footprint outside: pulled back inside (the same clamp the editor applies when it draws) and
//   listed in `adjusted`;
// - more than half outside: listed in `outside`, unless the caller asked to remove it (`remove`) or to pull every
//   such piece back (`clampAll`).
// Every write of a room state must pass through fitRoomState (today POST /api/projects; room-edit resize and
// home-confirm when they land), so a stored state never keeps a piece outside its room.
import { findPiece, nameOf } from '../prototype/fast-route/lib/edit-commands.js';
import { pieceInfo, piecesFor } from '../prototype/fast-route/lib/edit-furniture-catalog.js';
import { halfExtents, roomLayout } from '../prototype/fast-route/lib/layout.js';

const EPS = 1e-9;
const round = (v) => Math.round(v * 1000) / 1000;
const clamp = (v, half, room) => (2 * half >= room ? 0 : Math.max(-room / 2 + half, Math.min(room / 2 - half, v)));

export { outsideRatio } from '../prototype/fast-route/lib/furniture-fit-geometry.js';
import { outsideRatio } from '../prototype/fast-route/lib/furniture-fit-geometry.js';
import { fitPlacements } from '../prototype/fast-route/lib/placement-fit.js';

function removable(key, space) {
  if (key.startsWith('own:') || key.startsWith('added:')) return true;
  const info = piecesFor(space)[key.split(':')[0]] ?? pieceInfo(key);
  return Boolean(info?.removable && !info.fixed);
}

/** Pieces placed by the state: [{ key, at: {x, z}, piece, source }]. Removed or stale keys have no piece and are skipped. */
function placedPieces(room, state) {
  // Footprints come from the layout without the requested positions: size and turn do not depend on where a piece stands.
  const { layout } = roomLayout({ ...room.geometry, space: room.space, edits: { ...state, positions: {} } });
  const out = [];
  for (const [key, at] of Object.entries(state.positions ?? {})) {
    const piece = findPiece(layout, key);
    if (piece?.sx > 0 && piece?.sz > 0) out.push({ key, at, piece, source: 'positions' });
  }
  for (const [field, list] of [['own', state.own], ['added', state.added]]) {
    for (const item of list ?? []) {
      const key = `${field}:${item.id}`;
      if (Object.hasOwn(state.positions ?? {}, key) || item.x === undefined || item.z === undefined) continue;
      const piece = findPiece(layout, key);
      if (piece?.sx > 0 && piece?.sz > 0) out.push({ key, at: { x: Number(item.x), z: Number(item.z) }, piece, source: field });
    }
  }
  return out;
}

function removePiece(state, key) {
  const drop = (map) => Object.fromEntries(Object.entries(map ?? {}).filter(([k]) => k !== key));
  const next = { ...state, positions: drop(state.positions), rotations: drop(state.rotations) };
  if (key.startsWith('own:')) next.own = state.own.filter((o) => `own:${o.id}` !== key);
  else if (key.startsWith('added:')) next.added = state.added.filter((a) => `added:${a.id}` !== key);
  else if (!state.removed.includes(key)) next.removed = [...state.removed, key];
  next.locked = (state.locked ?? []).filter((k) => k !== key);
  next.hidden = (state.hidden ?? []).filter((k) => k !== key);
  return next;
}

function movePiece(state, { key, source }, to) {
  if (source === 'positions') return { ...state, positions: { ...state.positions, [key]: to } };
  const id = key.slice(source.length + 1);
  return { ...state, [source]: state[source].map((p) => (String(p.id) === id ? { ...p, ...to } : p)) };
}

/**
 * Fit one room's normalised state to its room rectangle.
 * @param {{ key: string, space: string, geometry: { w: number, d: number }, state: object }} room
 * @param {{ remove?: Set<string>, clampAll?: boolean }} options  remove: piece keys the homeowner agreed to delete
 * @returns {{ state: object, adjusted: {room, id, from, to}[], removed: string[],
 *   outside: {room, id, label, outsideRatio, removable}[], unknownRemovals: string[] }}
 */
export function fitRoomState(room, options = {}) {
  if (room.state?.v === 2) return fitPlacements(room, options);
  const { remove = new Set(), clampAll = false } = options;
  const { w, d } = room.geometry;
  let state = room.state;
  const adjusted = [], removed = [], outside = [];
  for (const placed of placedPieces(room, state)) {
    const { key, at, piece } = placed;
    const ratio = outsideRatio(piece, at.x, at.z, w, d);
    if (ratio <= EPS) continue;
    if (ratio > 0.5 + EPS && remove.has(key) && removable(key, room.space)) {
      state = removePiece(state, key);
      removed.push(key);
      continue;
    }
    if (ratio > 0.5 + EPS && !clampAll) {
      outside.push({ room: room.key, id: key, label: placed.piece.label ?? nameOf(key, room.space),
        outsideRatio: Math.round(ratio * 1000) / 1000, removable: removable(key, room.space) });
      continue;
    }
    const [hx, hz] = halfExtents(piece);
    const to = { x: round(clamp(at.x, hx, w)), z: round(clamp(at.z, hz, d)) };
    state = movePiece(state, placed, to);
    adjusted.push({ room: room.key, id: key, from: { x: at.x, z: at.z }, to });
  }
  // A removal must name a piece of this room that is more than half outside and may be removed.
  const unknownRemovals = [...remove].filter((key) => !removed.includes(key));
  return { state, adjusted, removed, outside, unknownRemovals };
}
