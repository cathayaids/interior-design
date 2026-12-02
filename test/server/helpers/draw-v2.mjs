// test-only: draw a RoomState v2 with today's scene, the way F-061-1 will (names from keyMap)
import { frameTurn } from '../../../prototype/fast-route/lib/catalog-frame.js';
import { emptyRoomState } from '../../../prototype/fast-route/lib/edit-commands.js';
import { normAngle, quarter, roomLayout } from '../../../prototype/fast-route/lib/layout.js';

const LOOSE = ['sofa', 'table', 'chair', 'rug', 'sideboard', 'lamp', 'sidetable', 'plant', 'pendant', 'bed', 'nightA', 'nightB'];
const odd = (a) => quarter(a ?? 0) % 2 === 1;
const m = (v) => v / 1000;

/**
 * The geometry sceneSpec draws for a v2 room: the room shell, window and cabinet from roomLayout() of the empty room,
 * every piece from its placement and the catalogue. `keyMap` only names the pieces (the scene groups by name).
 */
export function drawV2(room, { state, keyMap }, catalog) {
  const { edits: _e, ...bare } = room;
  const base = roomLayout({ ...bare, edits: emptyRoomState() });
  const defaults = new Map([...LOOSE.filter((k) => base.layout[k]).map((k) => [k, base.layout[k]]), ...(base.layout.fixtures ?? []).map((f) => [f.key, f])]);
  const name = Object.fromEntries(Object.entries(keyMap).map(([k, id]) => [id, k]));
  const layout = { ...base.layout, ...Object.fromEntries(LOOSE.map((k) => [k, null])), fixtures: [], anchor: null };
  delete layout.own; delete layout.added;
  const own = [], added = [];
  for (const p of state.placements) {
    const key = name[p.instanceId];
    const found = p.selection ? catalog.item(p.selection) : null;
    const curated = Boolean(p.quote);
    const fixture = !curated && found?.kind === 'layout-piece' && !LOOSE.includes(key);
    const t = found?.kind === 'layout-piece' ? found.itemId.slice('piece:'.length) : null;
    const ry = fixture ? defaults.get(key)?.ry ?? 0 : 0;
    const frame = curated || !t ? 0 : frameTurn(t);
    const turn = normAngle(p.rotationY - frame - ry);
    const size = p.custom?.sizeMm ?? p.sizeMm ?? found.sizeMm ?? found.footprintMm;
    const flags = { ...(p.locked && { locked: true }), ...(p.hidden && { hidden: true }) };
    const at = { x: p.position.x, z: p.position.z };
    // the box as it stands: catalogue w × d turned into the drawing's frame, then by the piece's own turn
    let box = null;
    if (size && !['lamp', 'sidetable', 'plant', 'pendant'].includes(key)) {
      const [sx, sz] = odd(frame + ry) ? [m(size.d), m(size.w)] : [m(size.w), m(size.d)];
      box = odd(turn) ? { sx: sz, sz: sx } : { sx, sz };
    }
    const turned = turn ? { turn } : {};
    if (p.custom) { own.push({ t: 'own', id: key.slice(4), ...at, ...box, h: m(size.h), own: true, label: p.custom.label ?? '屋主自備', ...turned, key, ...flags }); continue; }
    if (!t) {
      if (curated) {
        const rotationDegrees = Math.round(turn * 180 / Math.PI) % 360;
        layout[key] = { ...at, ...box, height: m(found.sizeMm.h), rotationDegrees, turn, productId: found.itemId,
          dimensionsMm: { width: found.sizeMm.w, depth: found.sizeMm.d, height: found.sizeMm.h }, curated: true };
        continue;
      }
      const lib = found.itemId.startsWith('lib:');
      const finish = p.selection.finishOptionId;
      added.push({ t: lib ? 'lib' : found.itemId.slice('addable:'.length), id: key.slice(6), ...at, ...box, h: m(found.sizeMm.h), label: found.name,
        ...(lib && { model: found.itemId.slice(4) }), ...(finish?.startsWith('color/') && { tint: finish.slice(6) }), ...turned, key, ...flags });
      continue;
    }
    const piece = { ...(fixture && { t }), ...at, ...box, ...(ry && { ry }), ...turned, key, ...flags };
    if ((key === 'nightA' || key === 'nightB') && !p.attachedTo) piece.detached = true;
    if (fixture) layout.fixtures.push(piece); else layout[key] = piece;
  }
  if (base.layout.anchor) layout.anchor = layout.fixtures.find((f) => f.t === base.layout.anchor.t) ?? null;
  if (own.length) layout.own = own;
  if (added.length) layout.added = added;
  return { ...base, layout };
}
