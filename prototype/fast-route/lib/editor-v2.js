// AD-088 (F-061-3): editor-side helpers for rooms saved as RoomState v2.
// Pure functions: the page keeps history, baseline snapshots and notices; these decide what changed and how to undo it.
//
//   colourwaysOf / withColourway / withoutColourways   D11 (a): the living room's sofa and chair colourways are
//                                                      finishOptionId on their placements (absent = the style's default)
//   editedChanges / undoChange                         D9 (a): 「你改過的」 against the conversion/creation baseline
//   resetBaseline                                      creation poses for reset {scope:'positions'} (AD-087 contract)
//   sizeAdjustedNotice                                 6.1: one short sentence for catalogue size corrections
import { normalizeRoomStateV2 } from './room-state-v2.js';
import { placementCatalog, placementKeys, transformPlacementGroup, comparePlacementIds } from './placements-layout.js';
import { furnitureCategories, pieceRotation, productRotation } from './furniture-catalog.js';

/**
 * AD-102: a trial product on the sofa, coffee table or chair faces the way the piece did, but its rotationY is in the
 * product's own frame (replacementAngle). The way a placement faces, in the piece's frame, so the two compare.
 */
const isProductOn = (p, key) => Boolean(p?.quote) && Object.hasOwn(furnitureCategories, key ?? '');
const facing = (p, key) => isProductOn(p, key) ? pieceRotation(key, p.rotationY) : p.rotationY;
/** The rotationY that makes `p` face `angle` (in the piece's frame). */
const facingAs = (p, key, angle) => isProductOn(p, key) ? productRotation(key, angle) : angle;

/** The two photo-backed colourways of the living room: [the first style's, the alternate]. */
export const COLOURWAYS = Object.freeze({ sofa: ['linen', 'fog'], chair: ['brick', 'green'] });
/** The starter style whose default is the alternate colourway (newDraft / setStyle in the page). */
const ALTERNATE_STYLE = { sofa: 1, chair: 2 };
const tail = id => String(id ?? '').split('/').at(-1);
const rows = state => [...state.placements, ...state.removedDefaults];
const pieceRow = (state, key) => rows(state).find(p => p.selection?.itemId === `piece:${key}`) ?? null;
const sameJson = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const near = (a, b) => Math.abs(a - b) < 5e-4;
const samePose = (a, b) => near(a.position.x, b.position.x) && near(a.position.z, b.position.z);
const turn = a => { const t = 2 * Math.PI, n = ((a % t) + t) % t; return n < 1e-6 || t - n < 1e-6 ? 0 : n; };

export const isV2 = state => state?.v === 2;

/** {sofa, chair}: true when the alternate colourway shows, as the page's v1 colourway booleans. */
export function colourwaysOf(state, style, catalog = placementCatalog()) {
  const out = {};
  for (const key of ['sofa', 'chair']) {
    const p = pieceRow(state, key), id = p?.selection.finishOptionId;
    const found = id && catalog?.item(p.selection)?.finish?.id;
    out[key] = id ? tail(found ?? id) === COLOURWAYS[key][1] : style === ALTERNATE_STYLE[key];
  }
  return out;
}

/** Write one colourway as the placement's finish. A missing sofa/chair (replaced by a product) is left as it is. */
export function withColourway(state, key, changed, catalog = placementCatalog()) {
  const next = structuredClone(normalizeRoomStateV2(state));
  const p = pieceRow(next, key);
  if (!p) return next;
  const found = catalog?.item({ ...p.selection, finishOptionId: COLOURWAYS[key][Number(Boolean(changed))] });
  if (!found?.finish) throw new RangeError('Colourway finish unavailable');
  p.selection.finishOptionId = found.finish.id;
  return normalizeRoomStateV2(next);
}

/** The sofa and chair follow the style's default again (all, or only `keys`: a reset of one piece). */
export function withoutColourways(state, keys = ['sofa', 'chair']) {
  const next = structuredClone(normalizeRoomStateV2(state));
  for (const key of keys) { const p = pieceRow(next, key); if (p) delete p.selection.finishOptionId; }
  return normalizeRoomStateV2(next);
}

/** #76: the colourways the homeowner picked in a v2 room (a finishOptionId on the sofa or chair); they stay through a style change. */
export const pickedColourwaysOf = state => ['sofa', 'chair'].filter(key => pieceRow(state, key)?.selection?.finishOptionId);

/** Fold the page's v1 colourway booleans into a converted state (seeding/AD-089 conversion). */
export function foldColourways(state, { sofa, chair }, style, catalog = placementCatalog()) {
  let next = withoutColourways(state);
  for (const [key, changed] of [['sofa', sofa], ['chair', chair]]) {
    if (Boolean(changed) !== (style === ALTERNATE_STYLE[key])) next = withColourway(next, key, changed, catalog);
  }
  return next;
}

/**
 * D9 (a): every difference between the baseline (the state when the room was converted or created) and now.
 * One row per field so each can be undone on its own. Drawing keys are those of the current state.
 */
export function editedChanges(baseline, current, catalog = placementCatalog()) {
  const out = [], keys = placementKeys(current, catalog), baseKeys = placementKeys(baseline, catalog);
  const placed = new Map(current.placements.map(p => [p.instanceId, p]));
  const removed = new Map(current.removedDefaults.map(p => [p.instanceId, p]));
  const before = new Map(baseline.placements.map(p => [p.instanceId, p]));
  const beforeRemoved = new Map(baseline.removedDefaults.map(p => [p.instanceId, p]));
  const row = (kind, p, extra = {}) => out.push({ kind, instanceId: p.instanceId, key: keys[p.instanceId] ?? baseKeys[p.instanceId], ...extra });
  for (const p of [...current.placements].sort(comparePlacementIds)) {
    const b = before.get(p.instanceId);
    if (!b) {
      if (beforeRemoved.has(p.instanceId)) { if (!(p.attachedTo && beforeRemoved.has(p.attachedTo) && placed.has(p.attachedTo))) row('restored', p); }
      else row(p.custom ? 'own' : 'added', p);
      continue;
    }
    if (!sameJson(b.selection?.itemId, p.selection?.itemId)) row('product', p, { from: b.selection, to: p.selection });
    else {
      if ((b.selection?.variantIndex ?? 0) !== (p.selection?.variantIndex ?? 0)) row('variant', p, { from: b.selection.variantIndex ?? 0, to: p.selection.variantIndex ?? 0 });
      if (!sameJson(b.selection?.finishOptionId, p.selection?.finishOptionId) || !sameJson(b.custom?.color, p.custom?.color)) {
        row('finish', p, { from: b.selection?.finishOptionId ?? b.custom?.color ?? null, to: p.selection?.finishOptionId ?? p.custom?.color ?? null });
      }
    }
    if (!sameJson(b.sizeMm, p.sizeMm) && sameJson(b.selection?.itemId, p.selection?.itemId)) row('size', p, { from: b.sizeMm ?? null, to: p.sizeMm ?? null });
    // A companion carried by its main piece is not a change of its own; neither is the rug or pendant that follows a
    // bed, dining table or desk (AD-087 followLegacyDecor).
    const leaders = p.attachedTo && b.attachedTo === p.attachedTo ? [placed.get(p.attachedTo)]
      : ['rug', 'pendant'].includes(keys[p.instanceId]) ? current.placements.filter(q => ['bed', 'dtable', 'desk'].includes(keys[q.instanceId])) : [];
    const carried = leaders.some(leader => leader && before.has(leader.instanceId) && carriedWith(b, p, before.get(leader.instanceId), leader));
    if (!carried && !samePose(b, p)) row('moved', p);
    const key = keys[p.instanceId] ?? baseKeys[p.instanceId];
    if (!carried && turn(facing(b, key) - facing(p, key))) row('rotated', p, { by: turn(facing(p, key) - facing(b, key)) });
    for (const flag of ['locked', 'hidden']) if (Boolean(b[flag]) !== Boolean(p[flag])) row(flag, p, { to: Boolean(p[flag]) });
  }
  // A group removed together is one row, named by its main piece.
  for (const p of current.removedDefaults) if (before.has(p.instanceId) && !(p.attachedTo && removed.has(p.attachedTo))) row('removed', p);
  for (const b of baseline.placements) if (!placed.has(b.instanceId) && !removed.has(b.instanceId)) {
    out.push({ kind: 'deleted', instanceId: b.instanceId, key: baseKeys[b.instanceId], custom: Boolean(b.custom) });
  }
  const surfaces = new Set([...Object.keys(baseline.surfaceFinishes ?? {}), ...Object.keys(current.surfaceFinishes ?? {})]);
  for (const key of [...surfaces].sort()) {
    const from = baseline.surfaceFinishes?.[key], to = current.surfaceFinishes?.[key];
    if (from !== to) out.push({ kind: 'surface', key, from: from ?? null, to: to ?? null });
  }
  const flagged = new Set([...Object.keys(baseline.surfaceFlags ?? {}), ...Object.keys(current.surfaceFlags ?? {})]);
  for (const key of [...flagged].sort()) for (const flag of ['locked', 'hidden']) {
    const from = Boolean(baseline.surfaceFlags?.[key]?.[flag]), to = Boolean(current.surfaceFlags?.[key]?.[flag]);
    if (from !== to) out.push({ kind: `surface-${flag}`, key, to });
  }
  if (!sameJson(baseline.style, current.style)) out.push({ kind: 'style', from: baseline.style ?? null, to: current.style ?? null });
  return out;
}

/** True when `p` sits where its leader's rigid move/turn took it from `b`. */
function carriedWith(b, p, leaderBefore, leader) {
  const delta = leader.rotationY - leaderBefore.rotationY, c = Math.cos(delta), s = Math.sin(delta);
  const x = b.position.x - leaderBefore.position.x, z = b.position.z - leaderBefore.position.z;
  return near(p.position.x, leader.position.x + c * x + s * z) && near(p.position.z, leader.position.z - s * x + c * z)
    && !turn(p.rotationY - b.rotationY - delta);
}

/** Undo one row of editedChanges: that field goes back to the baseline; nothing else changes. */
export function undoChange(current, baseline, change) {
  let next = structuredClone(normalizeRoomStateV2(current));
  const b = rows(baseline).find(p => p.instanceId === change.instanceId);
  const p = next.placements.find(row => row.instanceId === change.instanceId);
  switch (change.kind) {
    case 'moved':
      next = transformPlacementGroup(next, p.instanceId, { position: { ...b.position } });
      break;
    case 'rotated':
      next = transformPlacementGroup(next, p.instanceId, { rotationY: facingAs(p, change.key, facing(b, change.key)) });
      break;
    case 'product':
    case 'variant':
    case 'finish':
    case 'size': {
      if (change.kind === 'product') {
        // The piece keeps facing the way it does now; only the frame of its rotationY follows the item (AD-102).
        const now = facing(p, change.key);
        p.rotationY = facingAs(b, change.key, now);
      }
      if (change.kind === 'product' || change.kind === 'variant') { p.selection = structuredClone(b.selection); if (b.quote) p.quote = { ...b.quote }; else delete p.quote; }
      if (change.kind === 'product' || change.kind === 'size') { if (b.sizeMm) p.sizeMm = { ...b.sizeMm }; else delete p.sizeMm; }
      if (change.kind === 'finish') {
        if (p.custom) { if (b.custom?.color) p.custom.color = b.custom.color; else delete p.custom.color; }
        else if (b.selection.finishOptionId) p.selection.finishOptionId = b.selection.finishOptionId;
        else delete p.selection.finishOptionId;
      }
      break;
    }
    case 'locked':
    case 'hidden':
      if (b[change.kind]) p[change.kind] = true; else delete p[change.kind];
      break;
    case 'removed': {
      // Back to the baseline record (pose, size and attachment) of every removed piece of its group.
      const group = new Set(next.removedDefaults.filter(r => r.instanceId === change.instanceId || r.attachedTo === change.instanceId).map(r => r.instanceId));
      next.removedDefaults = next.removedDefaults.filter(r => !group.has(r.instanceId));
      for (const id of group) {
        const was = baseline.placements.find(r => r.instanceId === id);
        if (was) next.placements.push(structuredClone(was));
      }
      next.placements.sort(comparePlacementIds);
      break;
    }
    case 'restored': {
      const group = new Set(next.placements.filter(r => r.instanceId === change.instanceId || r.attachedTo === change.instanceId).map(r => r.instanceId));
      next.placements = next.placements.filter(r => !group.has(r.instanceId));
      for (const id of group) {
        const was = baseline.removedDefaults.find(r => r.instanceId === id);
        if (was) next.removedDefaults.push(structuredClone(was));
      }
      break;
    }
    case 'added':
    case 'own':
      next.placements = next.placements.filter(r => r.instanceId !== change.instanceId && r.attachedTo !== change.instanceId);
      break;
    case 'deleted':
      next.placements.push(structuredClone(baseline.placements.find(r => r.instanceId === change.instanceId)));
      next.placements.sort(comparePlacementIds);
      break;
    case 'surface':
      if (change.from) next.surfaceFinishes[change.key] = change.from; else delete next.surfaceFinishes[change.key];
      break;
    case 'surface-locked':
    case 'surface-hidden': {
      const flag = change.kind.slice(8), was = Boolean(baseline.surfaceFlags?.[change.key]?.[flag]);
      next.surfaceFlags ??= {};
      const flags = next.surfaceFlags[change.key] ??= {};
      if (was) flags[flag] = true; else delete flags[flag];
      break;
    }
    case 'style':
      next.style = baseline.style ?? null;
      if (next.style === null) delete next.style;
      break;
    default:
      throw new RangeError('Unknown change');
  }
  return normalizeRoomStateV2(next);
}

/** room.baselineState for reset {scope:'positions'}: the baseline plus the creation pose of every piece added since. */
export function resetBaseline(baseline, created = {}) {
  const known = new Set(baseline.placements.map(p => p.instanceId));
  const later = Object.entries(created).filter(([id]) => !known.has(id))
    .map(([instanceId, pose]) => ({ instanceId, position: { ...pose.position }, rotationY: pose.rotationY }));
  return { placements: [...baseline.placements, ...later] };
}

/** Pieces of `next` that `before` did not have: their pose is their creation pose (kept by the page). */
export function newPlacementPoses(before, next) {
  const had = new Set(rows(before).map(p => p.instanceId));
  return Object.fromEntries(next.placements.filter(p => !had.has(p.instanceId))
    .map(p => [p.instanceId, { position: { ...p.position }, rotationY: p.rotationY }]));
}

const metres = mm => (Math.round(mm / 100) / 10).toString();
/**
 * 6.1: one short sentence for the owner when the catalogue check changed sizes. `name(instanceId)` names a piece.
 * A range item cut to its limit says so (「地毯已調成可用的最大尺寸 3.5 公尺」); other changes give the new size.
 */
export function sizeAdjustedNotice(sizeAdjusted, state, name, catalog = placementCatalog()) {
  const lines = [];
  for (const change of sizeAdjusted ?? []) {
    const p = rows(state).find(row => row.instanceId === change.instanceId);
    const found = p?.selection && catalog?.item(p.selection);
    const label = name(change.instanceId);
    const to = change.to, from = change.from;
    if (!to) continue;
    const limit = (bound) => ['w', 'd'].filter(axis => found?.resize?.[axis] && from?.[axis] != null
      && to[axis] === found.resize[axis][bound] && (bound === 'maxMm' ? from[axis] > to[axis] : from[axis] < to[axis]));
    const max = limit('maxMm'), min = limit('minMm');
    if (max.length) lines.push(`${label}已調成可用的最大尺寸 ${metres(Math.max(...max.map(axis => to[axis])))} 公尺`);
    else if (min.length) lines.push(`${label}已調成可用的最小尺寸 ${metres(Math.min(...min.map(axis => to[axis])))} 公尺`);
    else lines.push(`${label}已調成 ${Math.round(to.w / 10)} × ${Math.round(to.d / 10)} 公分`);
  }
  return lines.length ? lines.join('；') + '。' : null;
}
