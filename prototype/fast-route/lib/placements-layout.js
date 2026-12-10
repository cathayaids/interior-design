// AD-086: read-only rendering adapter. Placement positions and sizes are authoritative;
// the procedural shell supplies only walls/windows and the existing drawing's fixture frames.
import { frameTurn } from './catalog-frame.js';

const LOOSE = ['sofa', 'table', 'chair', 'rug', 'sideboard', 'lamp', 'sidetable', 'plant', 'pendant', 'bed', 'nightA', 'nightB'];
export const POINT_FOOTPRINT = Object.freeze({lamp:0.4,sidetable:0.44,plant:0.5});
const POINTS = new Set(['lamp', 'sidetable', 'plant', 'pendant']);
const tau = 2 * Math.PI;
const angle = a => { const n = ((a % tau) + tau) % tau; return n < 1e-9 || tau - n < 1e-9 ? 0 : n; };
const odd = a => Math.round(a / (Math.PI / 2)) % 2 !== 0;
let installedCatalog = null;
/** Fixtures drawn by style (scene.js reads `variant`); the same pieces as layout.js `styled`. */
const STYLED = new Set(['toilet', 'shower', 'counter']);
/** Install the resolver of the API/cached document before rendering a browser room. */
export function setPlacementCatalog(catalog) { installedCatalog = catalog; }
export const placementCatalog = () => installedCatalog;

/** Allocation order keeps drawing slots stable when a removed piece returns to the array. */
export function comparePlacementIds(a, b) {
  const pa = /^p([0-9]+)$/.exec(a.instanceId), pb = /^p([0-9]+)$/.exec(b.instanceId);
  if (pa && pb) return Number(pa[1]) - Number(pb[1]);
  return a.instanceId < b.instanceId ? -1 : a.instanceId > b.instanceId ? 1 : 0;
}

/** Stable drawing slots for system pieces, instance ids for free pieces. */
export function placementKeys(state, catalog = installedCatalog) {
  const instanceKeys = {}, counts = {};
  const nextKey = t => { const n = counts[t] ?? 0; counts[t] = n + 1; return t === 'dchair' || n ? `${t}:${n}` : t; };
  for (const p of [...state.placements, ...state.removedDefaults].sort(comparePlacementIds)) {
    const found = p.selection && catalog?.item(p.selection);
    let key;
    if (p.custom) key = `own:${p.instanceId}`;
    else if (found?.kind === 'layout-piece') key = nextKey(found.itemId.slice(6));
    else if (found?.kind === 'furniture') key = nextKey(found.category);
    else key = `added:${p.instanceId}`;
    instanceKeys[p.instanceId] = key;
  }
  return instanceKeys;
}

/** No v1 edits, conversion keyMap or previous geometry is required to draw a v2 state. */
export function placementsLayout(input, shell, catalog = installedCatalog) {
  const state = input.edits;
  const layout = { ...shell.layout, ...Object.fromEntries(LOOSE.map(k => [k, null])), fixtures: [], anchor: null };
  delete layout.own; delete layout.added;
  const unresolved = [], instanceKeys = {}, used = new Set();
  const defaults = shell.layout.fixtures ?? [];
  const frames = new Map(defaults.map(f => [f.key, f.ry ?? 0]));
  Object.assign(instanceKeys, placementKeys(state, catalog));
  for (const p of [...state.placements].sort(comparePlacementIds)) {
    const key = instanceKeys[p.instanceId];
    const found = p.selection && catalog?.item(p.selection);
    if (!p.custom && !found) { unresolved.push({ instanceId: p.instanceId, field: 'item', selection: p.selection }); continue; }
    for (const field of found?.unresolved ?? []) unresolved.push({ instanceId: p.instanceId, field, selection: p.selection });
    const t = found?.kind === 'layout-piece' ? found.itemId.slice(6) : null;
    const fixture = t && !LOOSE.includes(t);
    const ry = fixture ? frames.get(key) ?? 0 : 0;
    const frame = t ? frameTurn(t) : 0;
    const turn = angle(p.rotationY - frame - ry);
    const size = p.custom?.sizeMm ?? p.sizeMm ?? found?.sizeMm ?? found?.footprintMm;
    if (!size) { unresolved.push({ instanceId: p.instanceId, field: 'size' }); continue; }
    const [w, d] = odd(frame + ry) ? [size.d / 1000, size.w / 1000] : [size.w / 1000, size.d / 1000];
    const box = POINTS.has(t) ? {} : odd(turn) ? { sx: d, sz: w } : { sx: w, sz: d };
    const piece = { x: p.position.x, z: p.position.z, ...box, ...(turn && { turn }), key,
      ...(p.locked && { locked: true }), ...(p.hidden && { hidden: true }) };
    // Identity and attachment metadata do not change the downstream drawing's enumerable shape.
    Object.defineProperties(piece, { instanceId: { value: p.instanceId }, attachedTo: { value: p.attachedTo } });
    if (p.custom) {
      (layout.own ??= []).push({ ...piece, t: 'own', id: p.instanceId, h: size.h / 1000, own: true, label: p.custom.label ?? '屋主自備' });
    } else if (found.kind === 'furniture') {
      layout[key] = { ...piece, height: size.h / 1000, rotationDegrees: Math.round(turn * 180 / Math.PI) % 360, turn,
        productId: found.itemId, dimensionsMm: { width: size.w, depth: size.d, height: size.h }, curated: true };
    } else if (!t) {
      const lib = found.itemId.startsWith('lib:');
      (layout.added ??= []).push({ ...piece, t: lib ? 'lib' : found.itemId.slice(8), id: p.instanceId,
        h: size.h / 1000, label: found.name, ...(lib && { model: found.itemId.slice(4) }),
        ...(found.finish?.color && p.selection.finishOptionId?.startsWith('color/') && { tint: found.finish.color }) });
    } else {
      if (fixture) {
        // The style of a fixture whose variants change its look (壁掛馬桶, 固定淋浴隔屏, 石英石), as layout.js `styled`
        // gives it in v1 (#188). Size variants (浴櫃) already are the size; style 0 stays absent.
        Object.assign(piece, { t }, ry && { ry }, STYLED.has(t) && p.selection?.variantIndex && { variant: p.selection.variantIndex });
        layout.fixtures.push(piece);
      }
      else {
        if ((t === 'nightA' || t === 'nightB') && !p.attachedTo) piece.detached = true;
        if (!used.has(t)) layout[t] = piece;
        else { unresolved.push({ instanceId: p.instanceId, field: 'duplicate-slot' }); }
      }
    }
    used.add(t);
  }
  for (const piece of [...LOOSE.map(k => layout[k]), ...(layout.fixtures ?? []), ...(layout.own ?? []), ...(layout.added ?? [])].filter(Boolean)) {
    if (Object.hasOwn(piece, 'instanceId')) continue;
    const p = state.placements.find(p => instanceKeys[p.instanceId] === piece.key);
    if (p) Object.defineProperties(piece, {instanceId:{value:p.instanceId}, attachedTo:{value:p.attachedTo}});
  }
  if (shell.layout.anchor) layout.anchor = layout.fixtures.find(f => f.t === shell.layout.anchor.t) ?? null;
  for (const [key, id] of Object.entries(state.surfaceFinishes ?? {})) {
    if (!catalog?.finish(`materials.${key.split(':')[0]}`, id)) unresolved.push({ field: 'surface', key, finishOptionId: id });
  }
  return { ...shell, layout, unresolved, instanceKeys, placementGroups:Object.fromEntries(state.placements.filter(p=>p.attachedTo).map(p=>[instanceKeys[p.instanceId],instanceKeys[p.attachedTo]])) };
}

/** Read-only compatibility fields for existing material/quote consumers. Never persist this view. */
export function placementEdits(state, instanceKeys = null, catalog = installedCatalog) {
  instanceKeys ??= placementKeys(state, catalog);
  const out = { v: 1, positions: {}, rotations: {}, removed: [], variants: {}, materials: {}, sizes: {}, own: [], added: [],
    locked: [], hidden: [], curatedItems: [], style: state.style ?? null };
  for (const [key, flags] of Object.entries(state.surfaceFlags ?? {})) {
    if (flags.locked) out.locked.push(key);
    if (flags.hidden) out.hidden.push(key);
  }
  const finishId = (scope, id) => {
    const f = catalog?.finish(scope, id);
    return f?.legacyIds?.find(legacy => catalog.resolveId(scope, legacy) === f.id) ?? (id?.startsWith('phase1/') || id?.startsWith('piece/') ? id.split('/').at(-1) : id);
  };
  for (const [key, id] of Object.entries(state.surfaceFinishes ?? {})) out.materials[key] = finishId(`materials.${key.split(':')[0]}`, id);
  for (const p of [...state.placements, ...state.removedDefaults]) {
    const key = instanceKeys[p.instanceId];
    if (state.removedDefaults.includes(p)) { out.removed.push(key); continue; }
    const found = p.selection && catalog?.item(p.selection);
    if (p.custom) out.own.push({ id:p.instanceId, w:p.custom.sizeMm.w/10, d:p.custom.sizeMm.d/10, h:p.custom.sizeMm.h/10, ...p.position, ...(p.custom.label && {label:p.custom.label}) });
    if (p.selection?.finishOptionId) out.materials[key] = finishId(`materials.${found?.category}`, p.selection.finishOptionId);
    if (p.custom?.color) out.materials[key] = p.custom.color;
    if (p.selection && p.origin === 'user') out.variants[key] = p.selection.variantIndex ?? 0;
    if (p.locked) out.locked.push(key);
    if (p.hidden) out.hidden.push(key);
    if (found?.sizeMode === 'range' && p.origin === 'user' && p.sizeMm) out.sizes[key] = { w: p.sizeMm.w / 1000, d: p.sizeMm.d / 1000 };
    if (p.quote && found) {
      const size = found.sizeMm ?? found.footprintMm;
      out.curatedItems.push({ slotId: key, productId: found.itemId, ...p.quote,
        dimensionsMm: size && {width:size.w,depth:size.d,height:size.h},
        // As v1 stored the row (catalogPlacement): the footprint along the room's axes, the angle in degrees (AD-102).
        placement: { ...p.position, ...(odd(p.rotationY) ? { sx:size?.d/1000, sz:size?.w/1000 } : { sx:size?.w/1000, sz:size?.d/1000 }),
          height:size?.h/1000, rotationDegrees:Math.round(angle(p.rotationY)*180/Math.PI*1e6)/1e6 } });
    }
    if (found && !p.quote && found.kind !== 'layout-piece') {
      const size = found.sizeMm ?? found.footprintMm;
      out.added.push({ id: p.instanceId, item: found.itemId.startsWith('addable:') ? found.itemId.slice(8) : found.itemId,
        label: found.name, ...(size && { sx: size.w / 1000, sz: size.d / 1000, h: size.h / 1000 }) });
    }
  }
  return out;
}

/** Move/turn a main placement and its directly attached companions without changing the saved input.
 * AD-087 owns validation, detaching, history and persistence; rendering previews use this same rigid transform.
 */
export function transformPlacementGroup(state, instanceId, { position, rotationY } = {}) {
  const leader = state.placements.find(p => p.instanceId === instanceId);
  if (!leader) throw new RangeError('Unknown placement');
  const to = position ?? leader.position, rotation = rotationY ?? leader.rotationY;
  const delta = rotation - leader.rotationY, c = Math.cos(delta), s = Math.sin(delta);
  const point = p => {
    const x = p.position.x - leader.position.x, z = p.position.z - leader.position.z;
    return { ...p, position: { x: to.x + c*x + s*z, z: to.z - s*x + c*z }, rotationY: angle(p.rotationY + delta) };
  };
  return { ...state, placements: state.placements.map(p => p === leader || p.attachedTo === instanceId ? point(p) : p) };
}

/** Non-persisted legacy read fields for the existing page while v2 commands/storage land separately.
 * JSON serialization still writes exactly the v2 document; the saved object is never modified.
 */
export function placementReadView(state, catalog = installedCatalog) {
  if (state?.v !== 2) return state;
  const view = { ...state };
  for (const [key, value] of Object.entries(placementEdits(state, null, catalog))) {
    if (!Object.hasOwn(view, key)) Object.defineProperty(view, key, { value });
  }
  return view;
}
