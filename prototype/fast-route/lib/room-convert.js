// AD-083 (B-061-4): RoomState v1 → v2, with a loss report. A pure function shared by the browser (local drafts) and
// the server (saved rooms). Every placement is computed with today's roomLayout(), so a converted room draws where v1
// drew it; from then on v2 keeps the placements and the layout engine no longer moves them (D12).
//
//   const { state, losses, keyMap, sketches } = convertV1ToV2(room, stateV1, catalog);
//
//   room      the room as roomLayout() takes it without `edits` ({ w, d, h, space, openKitchen, windowType, roomRef, … })
//   stateV1   the room's v1 RoomState (edit-commands.js); a v2 state comes back normalised and unchanged
//   catalog   createCatalogResolver(doc) of the revision the room is converted to
//
//   state     RoomState v2, already through normalizeRoomStateV2(…, { catalog })
//   losses    [{ kind, key, … }]: everything of v1 that v2 does not keep as it was. Nothing disappears silently:
//               unresolved        the piece's item (or variant) is not in the catalogue: not placed
//               finish_unresolved the finish is not one of the item's: placed without it
//               size_changed      a fixed-size item whose v1 size differs from the catalogue's: the catalogue wins
//               size_snapped      a range item (the rug) outside its range, or one the homeowner edited off the
//                                 catalogue's step: the nearest allowed size below
//               not_drawn         a piece v1 did not draw: one this kind of room has but this room is too small for
//                                 (reason room_size), one the room's shell does not fit (reason shell), or a v1
//                                 edit for a piece the layout no longer had room for: not placed
//               edit_dropped      a v1 edit that belongs to no piece (a material or move for something not in the room)
//   keyMap    { v1 key → instanceId } for placements and removed defaults; re-keys room_sketches (own:<id>) and
//             anything else that named v1 keys
//   sketches  { instanceId → data URL } for own pieces that carried their sketch inline
import { normAngle, quarter, roomLayout } from './layout.js';
import { placementFromLayout } from './catalog-frame.js';
import { emptyRoomState, normalizeRoomState } from './edit-commands.js';
import { STATE_V2, normalizeRoomStateV2 } from './room-state-v2.js';

/** The layout version a v1 room's placements come from (D12): today's roomLayout(). */
export const V1_LAYOUT_REV = 'layout-v1';

/** A room big enough for every piece of its kind (layout.js stops adding pieces well below 12 m). */
const ROOMY = 12;
const KEYED = ['sofa', 'table', 'chair', 'rug', 'sideboard', 'lamp', 'sidetable', 'plant', 'pendant', 'bed', 'nightA', 'nightB'];
const SURFACE = /^(wall|floor|ceiling|cabinet|curtain)(:[a-z0-9_-]{1,16})?$/;
const HEX = /^#[0-9a-f]{6}$/i;
const COLOR = /^color\/#[0-9a-f]{6}$/i;
const mm = (m) => Math.round(m * 1000);
const metres = (v) => Math.round(v * 1e6) / 1e6;   // micrometres: the same JSON on every run, far below drawing precision
const odd = (turn) => quarter(turn ?? 0) % 2 === 1;

/**
 * @param {object} room roomLayout()'s input without edits
 * @param {object} stateV1 RoomState v1 (or v2: returned normalised)
 * @param {ReturnType<import('./catalog-resolver.js').createCatalogResolver>} catalog
 * @param {{ layoutRev?: string }} [options]
 */
export function convertV1ToV2(room, stateV1, catalog, { layoutRev = V1_LAYOUT_REV } = {}) {
  if (!catalog || typeof catalog.item !== 'function') throw new TypeError('convertV1ToV2 needs a catalogue resolver');
  if (stateV1?.v === STATE_V2) return { state: normalizeRoomStateV2(stateV1, { catalog }), losses: [], keyMap: {}, sketches: {} };

  const st = normalizeRoomState(stateV1 ?? {});
  const { edits: _ignored, ...bare } = room ?? {};
  const curatedRows = bare.curatedItems ?? st.curatedItems;
  const now = roomLayout({ ...bare, edits: st }).layout;
  const losses = [];
  const lose = (kind, key, extra = {}) => losses.push({ kind, key, ...extra });

  // v1 edits are consumed piece by piece; whatever is left belongs to nothing and is reported (edit_dropped).
  const consumed = { positions: new Set(), rotations: new Set(), variants: new Set(), materials: new Set(), sizes: new Set(),
    locked: new Set(), hidden: new Set(), removed: new Set() };
  const take = (key) => { for (const set of Object.values(consumed)) set.add(key); };
  const edited = (key) => [st.positions, st.rotations, st.variants, st.materials, st.sizes].some((o) => Object.hasOwn(o, key));

  let next = 1;
  const keyMap = {};
  const sketches = {};
  const idOf = (key) => (keyMap[key] ??= `p${next++}`);

  /** Catalogue size in mm and rotationY of a layout box; point pieces (no sx) have no size. */
  const geometryOf = (frameKey, p) => {
    const editTurn = p.turn ?? 0;
    if (p.sx == null) return { rotationY: normAngle(editTurn), size: null };
    // sx/sz are the box as it stands: undo the edit's quarter turns to get the drawing's own box.
    const base = odd(editTurn) ? { sx: p.sz, sz: p.sx } : { sx: p.sx, sz: p.sz };
    let turn, size;
    try {
      ({ turn, size } = placementFromLayout(frameKey, { x: p.x, z: p.z, ...base, ry: p.ry }));
    } catch {   // a drawing turned by less than a quarter: keep its angle, size by the nearest quarter
      const t = (p.ry ?? 0) + placementFromLayout(frameKey, { x: p.x, z: p.z, ...base }).turn;
      turn = t; size = odd(t) ? { w: base.sz, d: base.sx } : { w: base.sx, d: base.sz };
    }
    return { rotationY: normAngle(turn + editTurn), size: { w: mm(size.w), d: mm(size.d) } };
  };

  /** sizeMm of a range or room item; the loss when a fixed-size item's v1 size is not the catalogue's. */
  const sizeFor = (key, found, size, origin) => {
    if (!size) return undefined;
    if (found.sizeMode === 'room') return size;
    if (found.sizeMode === 'range') {
      // Inside the range always; on the step only when the homeowner edited the piece (a default keeps the size the
      // layout computed, so the room draws like v1: PO 2026-12-03). Down, never bigger than v1 drew it.
      const snapped = { ...size };
      for (const side of ['w', 'd']) {
        const axis = found.resize?.[side];
        if (!axis) continue;
        const v = Math.min(axis.maxMm, Math.max(axis.minMm, size[side]));
        snapped[side] = origin === 'user' ? axis.minMm + Math.floor((v - axis.minMm) / axis.stepMm) * axis.stepMm : v;
      }
      if (snapped.w !== size.w || snapped.d !== size.d) lose('size_snapped', key, { itemId: found.itemId, from: size, to: snapped });
      return snapped;
    }
    // Heights count where v1 had its own (a catalogue product's dimensionsMm): a taller or lower piece is a change too.
    const cat = found.sizeMm ?? found.footprintMm;
    const sides = ['w', 'd', ...(size.h !== undefined ? ['h'] : [])];
    if (cat && sides.some((s) => cat[s] !== undefined && Math.abs(cat[s] - size[s]) > 1)) {
      lose('size_changed', key, { itemId: found.itemId, from: size, to: Object.fromEntries(sides.filter((s) => cat[s] !== undefined).map((s) => [s, cat[s]])) });
    }
    return undefined;
  };

  /** Selection with the v1 finish; null (and a loss) when the item is not in the catalogue. */
  const selectionFor = (key, itemId, variantIndex, finishId) => {
    const found = catalog.item({ itemId, variantIndex });
    if (!found) { lose('unresolved', key, { itemId, variantIndex }); return null; }
    const selection = { itemId: found.itemId, variantIndex };
    if (finishId != null) {
      const withFinish = catalog.item({ itemId, variantIndex, finishOptionId: finishId });
      if (withFinish.finish) selection.finishOptionId = withFinish.finish.id;
      else lose('finish_unresolved', key, { itemId: found.itemId, finishOptionId: finishId });
    }
    return { selection, found };
  };

  const sameSize = (cat, size) => Boolean(cat) && Math.abs(cat.w - size.w) <= 1 && Math.abs(cat.d - size.d) <= 1;
  const variantsOf = (itemId) => {
    const out = [];
    for (let i = 0, v; (v = catalog.item({ itemId, variantIndex: i })); i++) out.push(v);
    return out;
  };

  const flags = (key) => ({ ...(st.locked.includes(key) && { locked: true }), ...(st.hidden.includes(key) && { hidden: true }) });

  /** Every piece a layout draws: [key, piece, kind]. */
  const piecesOf = (layout) => [
    ...KEYED.filter((k) => layout[k]).map((k) => [k, layout[k], 'system']),
    ...(layout.fixtures ?? []).map((f) => [f.key, f, 'fixture']),
    ...(layout.own ?? []).map((o) => [o.key, o, 'own']),
    ...(layout.added ?? []).map((a) => [a.key, a, 'added']),
  ];

  /** A system piece or fixture as a placement (without instanceId/attachedTo), or null. */
  const systemPlacement = (key, p, kind, removing = false) => {
    const curated = p.curated ? curatedRows.find((row) => row.slotId === key) : null;
    const itemKey = kind === 'fixture' ? p.t : key;
    const resolved = curated
      ? selectionFor(key, curated.productId, 0, undefined)
      : selectionFor(key, `piece:${itemKey}`, st.variants[key] ?? 0, st.materials[key]);
    if (!resolved) return null;
    let { selection, found } = resolved;
    const { rotationY, size } = geometryOf(curated ? 'product' : itemKey, p);
    // v1 sized some pieces by the room (the bed: a single bed in a narrow room) where the catalogue has variants:
    // the variant of that size draws the same piece.
    if (!curated && found.sizeMode === 'variants' && size && !sameSize(found.sizeMm, size)) {
      const match = variantsOf(found.itemId).find((v) => sameSize(v.sizeMm, size));
      if (match) {
        if (Object.hasOwn(st.variants, key)) lose('variant_changed', key, { itemId: found.itemId, from: selection.variantIndex, to: match.variantIndex });
        selection = { ...selection, variantIndex: match.variantIndex };
        found = match;
      }
    }
    const origin = curated || edited(key) ? 'user' : 'default';
    const v1Size = curated && size ? { ...size, h: curated.dimensionsMm.height } : size;
    const sizeMm = sizeFor(key, found, v1Size, removing ? 'default' : origin);
    return {
      selection, position: { x: metres(p.x), z: metres(p.z) }, rotationY, ...(sizeMm && { sizeMm }),
      ...(curated && { quote: { unitPriceTwd: curated.unitPriceTwd, name: curated.name, variant: curated.variant } }),
      origin,
    };
  };

  const ownPlacement = (key, p) => {
    const row = st.own.find((o) => `own:${o.id}` === key);
    const custom = { kind: 'own', sizeMm: { w: Math.round(row.w * 10), d: Math.round(row.d * 10), h: Math.round(row.h * 10) } };
    if (row.label) {
      if ([...row.label].length <= 40) custom.label = row.label;
      else { custom.label = [...row.label].slice(0, 40).join(''); lose('label_shortened', key, { from: row.label, to: custom.label }); }
    }
    const material = st.materials[key];
    if (material != null) {
      if (COLOR.test(material)) custom.color = material.toLowerCase();
      else lose('finish_unresolved', key, { finishOptionId: material });
    }
    return { custom, position: { x: metres(p.x), z: metres(p.z) }, rotationY: normAngle(p.turn ?? 0), origin: 'user', sketch: row.sketch };
  };

  const addedPlacement = (key, p) => {
    const row = st.added.find((a) => `added:${a.id}` === key);
    let finishId = st.materials[key] ?? row.material;
    if (finishId == null && row.tint != null) {
      if (HEX.test(row.tint)) finishId = `color/${row.tint.toLowerCase()}`;
      else lose('finish_unresolved', key, { tint: row.tint });
    }
    const resolved = selectionFor(key, row.item, 0, finishId);
    if (!resolved) return null;
    const { selection, found } = resolved;
    const v1 = { w: mm(row.sx), d: mm(row.sz) };
    const cat = found.sizeMm;
    if (cat && (Math.abs(cat.w - v1.w) > 1 || Math.abs(cat.d - v1.d) > 1 || (row.h != null && Math.abs(cat.h - mm(row.h)) > 1))) {
      lose('size_changed', key, { itemId: found.itemId, from: { ...v1, ...(row.h != null && { h: mm(row.h) }) }, to: { ...cat } });
    }
    return { selection, position: { x: metres(p.x), z: metres(p.z) }, rotationY: normAngle(p.turn ?? 0), origin: 'user' };
  };

  const placementOf = (key, p, kind) => (kind === 'own' ? ownPlacement(key, p) : kind === 'added' ? addedPlacement(key, p) : systemPlacement(key, p, kind));

  // Companions (D4): the bedside tables follow the bed unless moved on their own, the lamp and side table follow the
  // sofa, dining chairs follow the table or desk they stand at (edit-commands.js solidPieces).
  const leaderOf = (key, p, layout) => {
    if ((key === 'nightA' || key === 'nightB') && !p.detached) return 'bed';
    if ((key === 'lamp' || key === 'sidetable') && layout.sofa) return 'sofa';
    if (p.t === 'dchair' && layout.anchor?.key) return layout.anchor.key;
    return null;
  };

  // 1. What v1 draws.
  const placements = [];
  const drawn = new Set();
  for (const [key, p, kind] of piecesOf(now)) {
    if (drawn.has(key)) continue;
    drawn.add(key);
    take(key);
    const out = placementOf(key, p, kind);
    if (!out) continue;
    const { sketch, ...placement } = out;
    const instanceId = idOf(key);
    if (sketch) sketches[instanceId] = sketch;
    placements.push({ key, leader: leaderOf(key, p, now), placement: { instanceId, ...placement, ...flags(key) } });
  }

  // 2. Removed system pieces (D5 a): where they would stand if put back, with whom they followed.
  const removedDefaults = [];
  if (st.removed.length) {
    const back = roomLayout({ ...bare, edits: { ...st, removed: [] } }).layout;
    const removed = new Set(st.removed);
    for (const [key, p, kind] of piecesOf(back)) {
      if (drawn.has(key) || (kind !== 'system' && kind !== 'fixture')) continue;
      const leader = leaderOf(key, p, back);
      // a removed piece, or a companion that left with its removed main piece
      if (!removed.has(key) && !(leader && removed.has(leader))) continue;
      drawn.add(key);
      take(key);
      const out = systemPlacement(key, p, kind, true);
      if (!out) continue;
      const { selection, position, rotationY, sizeMm } = out;
      removedDefaults.push({ key, leader, placement: { instanceId: idOf(key), selection, position, rotationY, ...(sizeMm && { sizeMm }) } });
    }
  }

  // Companions point at their main piece's instance id; a placed one only at a placed main piece.
  const placedIds = new Map(placements.map(({ key, placement }) => [key, placement.instanceId]));
  for (const { leader, placement } of placements) if (leader && placedIds.has(leader)) placement.attachedTo = placedIds.get(leader);
  for (const { leader, placement } of removedDefaults) if (leader && keyMap[leader]) placement.attachedTo = keyMap[leader];

  // 3. Pieces in v1's data that v1 did not draw.
  if (bare.roomRef) {
    const open = roomLayout({ ...bare, roomRef: undefined, edits: st }).layout;
    for (const [key] of piecesOf(open)) if (!drawn.has(key)) { lose('not_drawn', key, { reason: 'shell' }); take(key); drawn.add(key); }
  }

  // A piece this kind of room has (what it draws when nothing is short of space) that v1 left out because this room
  // is too small for it: not placed now either, and reported. The room kind, window and options stay; only the size
  // and the shell go.
  const roomy = roomLayout({ ...bare, roomRef: undefined, w: ROOMY, d: ROOMY, edits: emptyRoomState() }).layout;
  const drawnTypes = new Set(piecesOf(now).map(([key, p, kind]) => (kind === 'fixture' ? p.t : key)));
  for (const [key, p, kind] of piecesOf(roomy)) {
    const type = kind === 'fixture' ? p.t : key;
    if (drawnTypes.has(type) || drawn.has(type) || drawn.has(key) || st.removed.includes(type)) continue;
    drawnTypes.add(type);
    lose('not_drawn', type, { reason: 'room_size' });
  }

  // 4. Room surfaces: walls, floor, ceiling, cabinet and curtain finishes.
  const surfaceFinishes = {};
  for (const [key, id] of Object.entries(st.materials)) {
    if (consumed.materials.has(key) || !SURFACE.test(key)) continue;
    consumed.materials.add(key);
    const finish = catalog.finish(`materials.${key.split(':')[0]}`, id);
    if (finish) surfaceFinishes[key] = finish.id;
    else lose('finish_unresolved', key, { finishOptionId: id });
  }

  const surfaceFlags = {};
  for (const [field, keys] of [['locked', st.locked], ['hidden', st.hidden]]) {
    for (const key of keys) if (!consumed[field].has(key) && SURFACE.test(key)) {
      (surfaceFlags[key] ??= {})[field] = true;
      consumed[field].add(key);
    }
  }

  // 5. Edits that belong to nothing in the room.
  const fields = { positions: Object.keys(st.positions), rotations: Object.keys(st.rotations), variants: Object.keys(st.variants),
    materials: Object.keys(st.materials), sizes: Object.keys(st.sizes), locked: st.locked, hidden: st.hidden, removed: st.removed };
  for (const [field, keys] of Object.entries(fields)) {
    for (const key of keys) if (!consumed[field].has(key)) lose(field === 'removed' ? 'not_drawn' : 'edit_dropped', key, { field });
  }
  for (const row of curatedRows) if (!drawn.has(row.slotId)) lose('not_drawn', row.slotId, { itemId: row.productId, field: 'curatedItems' });

  const state = normalizeRoomStateV2({
    v: STATE_V2, catalogRevision: catalog.revision, layoutRev, nextInstance: next,
    placements: placements.map(({ placement }) => placement),
    removedDefaults: removedDefaults.map(({ placement }) => placement),
    surfaceFinishes, ...(Object.keys(surfaceFlags).length && {surfaceFlags}), style: st.style ?? null,
  }, { catalog });
  return { state, losses, keyMap, sketches };
}
