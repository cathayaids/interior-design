// Width, depth and height of the system pieces (layout pieces) as the product draws them (AD-065).
//   node scripts/measure-pieces.mjs           write catalog/measured-pieces.json (whole millimetres)
//   node scripts/measure-pieces.mjs --check   exit 1 when the committed file differs from a fresh measurement
// The product (oak.js) builds rooms with `reference: true` and loads the style's models, so: chair, table, sideboard,
// nightstands, bed, fixtures and the floor lamp are drawn by scene.js's builders (measured here from sceneSpec), while
// the pendant, the side table and the plant are model files (measured with asset-measure.js).
// Width × depth is the piece's catalogue footprint (layout.js, the size collisions, walkways and quotes use) in the
// catalogue frame: front facing +z, w = width across the front, d = depth front to back (AD-069, the same convention
// as every model asset, AD-045 §3). Pieces that layout.js lays out facing +x are turned a quarter for this, and
// catalog-frame.js (FRONT_PLUS_X, frameTurn) and layoutTurnDeg say how to go back. Height is what is drawn, floor to top. Decorations on top (vases, books, lamps) are not
// part of the piece. Where the catalogue had no footprint, or the drawing disagrees with it, `decision` says what was
// chosen and by whom.
import '../prototype/fast-route/test/three-env.mjs';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { isMain } from './lib/is-main.mjs';

const root = new URL('../', import.meta.url);
const at = (p) => new URL(p, root);
const { sceneSpec } = await import('../prototype/fast-route/lib/scene.js');
const { ROOM, roomLayout } = await import('../prototype/fast-route/lib/layout.js');
const { STYLES } = await import('../prototype/fast-route/lib/taste.js');
const { pieceInfo, ADDABLE } = await import('../prototype/fast-route/lib/edit-furniture-catalog.js');
const { emptyRoomState } = await import('../prototype/fast-route/lib/edit-commands.js');
const { normalisedSize, glbJson } = await import('../prototype/fast-route/lib/asset-measure.js');
const { mToMm } = await import('../prototype/fast-route/lib/units.js');
const { FRONT_PLUS_X, catalogueFootprint, frameTurn } = await import('../prototype/fast-route/lib/catalog-frame.js');

const OUT = 'catalog/measured-pieces.json';
const LOOKS = Object.keys(STYLES);   // every look is measured; a piece whose drawing differs by look lists perLook

/** Program-drawn pieces: where they appear, and which meshes are the piece itself (not what stands on it). */
const DRAWN = {
  chair: { space: '客廳' }, table: { space: '客廳' },
  sideboard: { space: '客廳', body: 'largest' }, nightA: { space: '臥室', body: 'largest' }, nightB: { space: '臥室', body: 'largest' },
  bed: { space: '臥室' }, fridge: { space: '廚房', body: 'largestOnly' }, toilet: { space: '衛浴' },
  vanity: { space: '衛浴', body: 'cabinet' }, dchair: { space: '餐廳', key: 'dchair:0', single: '餐椅' }, lamp: { space: '客廳' },
};
/**
 * Room-sized pieces (size_mode room, AD-070): layout.js sizes their footprint from the room, so only the height (and,
 * for wall-hung ones, the underside) is measured. `body` says which meshes are the piece: the cabinet for counters and
 * the wall cabinet (not the faucet, sink or the light strip under it), the top and legs for tables and desks (not the
 * monitor, books or vase), the tray and glass for the shower (not the riser and head).
 */
const ROOM_SIZED = {
  sofa: { space: '客廳' },
  desk: { space: '書房', body: 'largest' },
  counter: { space: '廚房', body: 'cabinet' },
  upper: { space: '廚房', body: 'cabinet' },
  island: { space: '廚房', body: 'cabinet', extra: { openKitchen: true } },
  shower: { space: '衛浴', body: 'floor' },
  dtable: { space: '餐廳', body: 'largest' },
};
/** Model-drawn pieces: the file and scale scene.js places (pendant: per look). */
const MODEL = {
  sidetable: { file: 'side_table_01', scale: 0.85 },
  plant: { file: 'potted_plant_02', scale: 1.55 },
  pendant: { perLook: true, single: '吊燈' },
};
/**
 * Where the catalogue had no footprint, or the drawing is off by more than the tolerance: what the catalogue stores.
 * status 'decided' with who and when (PO, AD-065).
 */
const DECISIONS = {
  pendant: { status: 'decided', by: 'PO 2026-12-02', rule: 'the model 5 of 6 looks use (modern_ceiling_lamp_01); 工業風 hangs hanging_industrial_lamp (1355 mm) — listed in perLook', size: 'model:modern_ceiling_lamp_01' },
  plant: { status: 'decided', by: 'PO 2026-12-02', rule: 'footprint = the pot as ADDABLE.plant (500 × 500), leaves may overhang; height = drawn model', size: 'addable+drawn-height' },
  sidetable: { status: 'decided', by: 'PO 2026-12-02', rule: 'footprint = ADDABLE.sidetable (450 × 450); the model draws 467 × 383, a 3D card fits it; height = drawn model', size: 'addable+drawn-height' },
  lamp: { status: 'decided', by: 'PO 2026-12-02', rule: 'footprint = what is drawn (shade Ø 440); ADDABLE.lamp says 400 × 400', size: 'drawn' },
  chair: { status: 'decided', by: 'PO 2026-12-02', rule: 'the height most looks draw (921 mm); 無印日式 draws block legs (851 mm), listed in perLook', size: 'layout+drawn-height' },
  bed: { status: 'decided', by: 'PO 2026-12-02', rule: 'footprint = the standard mattress size of each variant; the drawing is 116 mm wider (duvet, headboard), a 3D card fixes it', size: 'layout+drawn-height' },
};

/**
 * Pieces with no front (round, square or symmetric). Everything else faces +z in the catalogue frame; the eight that
 * layout.js lays out facing +x (catalog-frame.js FRONT_PLUS_X, the one place that converts) are stored turned. The test
 * checks the drawing: their back (headboard, sofa back, tank, mirror, faucet, monitor) is at −x, handles at +x.
 */
export const NO_FRONT = new Set(['table', 'dtable', 'island', 'shower', 'rug', 'lamp', 'sidetable', 'plant', 'pendant', 'nightA', 'nightB']);
/** Catalogue turn = layout turn + layoutTurnDeg (degrees about +y, three.js sense), from catalog-frame.js frameTurn. */
export const layoutTurnDeg = (key) => Math.round(frameTurn(key) * 180 / Math.PI);

/** How each piece stands (AD-062 import, item.wall): wall-bound pieces get the strict tolerance. */
export const WALL = { bed: 'prefer', chair: 'none', dchair: 'none', fridge: 'require', lamp: 'none', nightA: 'none', nightB: 'none',
  pendant: 'ceiling', plant: 'none', sideboard: 'require', sidetable: 'none', table: 'none', toilet: 'require', vanity: 'require' };
/** Pieces drawn at a slant (scene.js turns the armchair by chairRy): their world box is not their footprint, so only h is compared. */
export const TURNED = new Set(['chair']);
/**
 * Known differences between the catalogue size and the drawing, over the tolerance. The tolerance itself is never
 * widened (PO, AD-065): each entry says by how much (catalogue − drawn, mm) and which card removes it; when that card
 * is done the entry goes, and the test fails if an entry is no longer needed. `look` limits an entry to one look.
 */
export const KNOWN_EXCEPTIONS = [
  { piece: 'sidetable', side: 'd', diff: 67, card: 'AD-066', why: 'side_table_01 is drawn 467 × 383; the catalogue (ADDABLE) is 450 × 450' },
  ...[0, 1, 2, 3, 4].map((idx) => ({ piece: 'bed', idx, side: 'w', diff: -116, card: 'AD-067', why: 'the bed is drawn 116 mm wider than its mattress (duvet, headboard)' })),
  ...['w', 'd'].map((side) => ({ piece: 'plant', side, diff: side === 'w' ? -586 : -519, card: 'decided', why: 'PO AD-065: footprint is the pot (500 × 500), leaves overhang' })),
  ...[['w', 118], ['d', 118], ['h', 404]].map(([side, d]) => ({ piece: 'pendant', look: 'indus', side, diff: -d, card: 'decided', why: 'PO AD-065: 工業風 hangs hanging_industrial_lamp; split per look later' })),
  { piece: 'chair', look: 'muji', side: 'h', diff: 70, card: 'decided', why: 'PO AD-065: 無印日式 draws the armchair on block legs (851 mm); the catalogue keeps the other five looks\' 921 mm' },
  { piece: 'toilet', idx: 0, side: 'w', diff: 20, card: 'AD-068', why: 'drawn 380 × 670 (w × d); the catalogue footprint is 400 × 700 (wall-bound, ±10 mm)' },
  { piece: 'toilet', idx: 0, side: 'd', diff: 30, card: 'AD-068', why: 'see above' },
  { piece: 'toilet', idx: 1, side: 'w', diff: 20, card: 'AD-068', why: 'see above' },
  { piece: 'toilet', idx: 1, side: 'd', diff: 30, card: 'AD-068', why: 'see above' },
];

const mmBox = (list) => {
  const b = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const m of list) for (let i = 0; i < 3; i++) { b.min[i] = Math.min(b.min[i], m.min[i]); b.max[i] = Math.max(b.max[i], m.max[i]); }
  return { x: b.max[0] - b.min[0], z: b.max[2] - b.min[2], top: b.max[1], bottom: b.min[1] };
};
const volume = (m) => (m.max[0] - m.min[0]) * (m.max[1] - m.min[1]) * (m.max[2] - m.min[2]);
const pickBody = (meshes, rule) => {
  // the carcass (doors, top) and its plinth on the floor; not handles, sink, faucet or the light strip under a wall cabinet
  if (rule === 'cabinet') return meshes.filter((m) => /^cabinet:(door|top)$/.test(String(m.surface ?? '')) || m.min[1] <= 5);
  if (rule === 'floor') return meshes.filter((m) => m.min[1] <= 50);   // stands on the floor: not the riser or head
  if (rule === 'largestOnly') return [meshes.reduce((a, b) => (volume(b) > volume(a) ? b : a))];   // the carcass, not the handle
  if (rule === 'largest') { const big = meshes.reduce((a, b) => (volume(b) > volume(a) ? b : a)); return meshes.filter((m) => m.max[1] <= big.max[1] + 5); }
  return meshes;
};
const footprintOf = (lp) => (lp?.sx > 0 && lp?.sz > 0 ? { w: mToMm(lp.sx), d: mToMm(lp.sz) } : null);
const modelSize = (file, scale = 1) => normalisedSize(glbJson(readFileSync(at(`prototype/fast-route/assets/models/${file}.glb`))), { scale }).bboxMm;

/** One program-drawn piece in one variant and look: catalogue footprint and the drawn box (whole millimetres). */
export function drawnPiece(key, idx = 0, look = 'muji') {
  const spec = DRAWN[key] ?? ROOM_SIZED[key], edits = { ...emptyRoomState(), variants: idx ? { [key]: idx } : {} };
  const size = { ...ROOM, space: spec.space, edits, reference: true, ...(spec.extra ?? {}) };
  const layout = roomLayout(size).layout, k = spec.key ?? key;
  const lp = layout[k] ?? (layout.fixtures ?? []).find((f) => (f.key ?? f.t) === k);
  const meshes = sceneSpec(size, STYLES[look]).filter((m) => m.min && m.piece === k);
  if (!meshes.length) throw new Error(`${key}: nothing drawn in ${spec.space}`);
  const body = mmBox(pickBody(meshes, spec.body)), all = mmBox(meshes);
  return { footprint: footprintOf(lp), body, all };
}

/** The look whose drawing most looks share (ties: the first in STYLES order): the catalogue stores that one. */
function majorityLook(byLook) {
  const sig = (m) => `${m.body.x}×${m.body.z}×${m.body.top}`, count = {};
  for (const m of Object.values(byLook)) count[sig(m)] = (count[sig(m)] ?? 0) + 1;
  return Object.keys(byLook).reduce((best, look) => (count[sig(byLook[look])] > count[sig(byLook[best])] ? look : best));
}

export function measurePieces() {
  const pieces = [];
  for (const key of [...Object.keys(DRAWN), ...Object.keys(MODEL)].sort()) {
    const info = pieceInfo(key), decision = DECISIONS[key] ?? null;
    const names = (DRAWN[key] ?? MODEL[key])?.single ? [(DRAWN[key] ?? MODEL[key]).single] : (info?.variants?.length ? info.variants : [{ name: info?.label ?? key }]).map((v) => v.name);
    const variants = names.map((name, idx) => {
      if (DRAWN[key]) {
        const byLook = Object.fromEntries(LOOKS.map((look) => [look, drawnPiece(key, idx, look)]));
        const { footprint, body, all } = byLook[majorityLook(byLook)];
        const fp = decision?.size === 'drawn' || !footprint ? { w: body.x, d: body.z } : footprint;
        // h is the piece itself: floor to top, or for a wall-hung piece its underside to its top (AD-070, the same as roomSized)
        const mount = (b) => (b.bottom > 50 ? b.bottom : 0), at = mount(body);
        const perLook = Object.fromEntries(Object.entries(byLook).filter(([, m]) => m.body.top !== body.top || m.body.x !== body.x || m.body.z !== body.z)
          .map(([look, m]) => [look, { w_mm: m.body.x, d_mm: m.body.z, h_mm: m.body.top - mount(m.body) }]));
        return { idx, name, w_mm: fp.w, d_mm: fp.d, h_mm: body.top - at, source: 'program', mountedAt_mm: at, top_mm: body.top,
          drawn: { w_mm: body.x, d_mm: body.z, h_mm: body.top - at, withDecor_h_mm: all.top }, ...(Object.keys(perLook).length ? { perLook } : {}) };
      }
      if (key === 'pendant') {
        const perLook = Object.fromEntries(Object.entries(STYLES).map(([look, l]) => { const s = modelSize(l.pendantModel); return [look, { model: l.pendantModel, w_mm: s.w, d_mm: s.d, h_mm: s.h }]; }));
        const s = modelSize('modern_ceiling_lamp_01');
        const differs = Object.fromEntries(Object.entries(perLook).filter(([, v]) => v.w_mm !== s.w || v.d_mm !== s.d || v.h_mm !== s.h));
        return { idx, name, w_mm: s.w, d_mm: s.d, h_mm: s.h, source: 'model:modern_ceiling_lamp_01', drawn: { w_mm: s.w, d_mm: s.d, h_mm: s.h }, perLook: differs };
      }
      const { file, scale } = MODEL[key], s = modelSize(file, scale), add = ADDABLE[key].size;
      return { idx, name, w_mm: mToMm(add[0]), d_mm: mToMm(add[1]), h_mm: s.h, source: `model:${file}×${scale}`, drawn: { w_mm: s.w, d_mm: s.d, h_mm: s.h } };
    });
    const turn = layoutTurnDeg(key);
    // the layout's unturned w × d into the catalogue frame, through catalog-frame.js only
    const swap = (o) => { if (!o) return o; const f = catalogueFootprint(key, { w: o.w_mm, d: o.d_mm }); return { ...o, w_mm: f.w, d_mm: f.d }; };
    const framed = FRONT_PLUS_X.includes(key) ? variants.map((v) => ({ ...swap(v), ...(v.drawn && { drawn: swap(v.drawn) }),
      ...(v.perLook && { perLook: Object.fromEntries(Object.entries(v.perLook).map(([l, x]) => [l, swap(x)])) }) })) : variants;
    pieces.push({ id: `piece:${key}`, key, label: info?.label ?? null, front: NO_FRONT.has(key) ? 'none' : '+z', layoutTurnDeg: turn, variants: framed, ...(decision ? { decision } : {}) });
  }
  // AD-070: room-sized pieces — height (and underside for wall-hung pieces), per look where the drawing differs
  const roomSized = Object.keys(ROOM_SIZED).sort().map((key) => {
    const byLook = Object.fromEntries(LOOKS.map((look) => [look, drawnPiece(key, 0, look)]));
    const mount = (m) => (m.body.bottom > 50 ? m.body.bottom : 0);   // on the floor, or hung with its underside this high
    const { body, all } = byLook[majorityLook(byLook)], mountedAt = mount(byLook[majorityLook(byLook)]);
    const perLook = Object.fromEntries(Object.entries(byLook).filter(([, m]) => m.body.top !== body.top || mount(m) !== mountedAt)
      .map(([look, m]) => [look, { h_mm: m.body.top - mount(m), mountedAt_mm: mount(m), top_mm: m.body.top }]));
    return { id: `piece:${key}`, key, front: NO_FRONT.has(key) ? 'none' : '+z', layoutTurnDeg: layoutTurnDeg(key),
      h_mm: body.top - mountedAt, mountedAt_mm: mountedAt, top_mm: body.top, withAccessories_top_mm: all.top, source: 'program',
      ...(Object.keys(perLook).length ? { perLook } : {}) };
  });
  return {
    schema: 'measured-pieces/2', units: 'mm',
    convention: 'catalogue frame: front +z, w = width across the front (x), d = depth front to back (z); h = height of the piece itself, decorations excluded (floor to top, or for a wall-hung piece underside to top); mountedAt_mm = height of the underside (0 on the floor); top_mm = mountedAt_mm + h_mm. layoutTurnDeg: catalogue turn = layout turn + this (a 90 piece has w and d exchanged against layout.js sx / sz)',
    frontPlusXInLayout: FRONT_PLUS_X,
    drawnAs: 'oak.js rooms: reference mode, style models loaded',
    generatedBy: 'node scripts/measure-pieces.mjs',
    pieces,
    roomSizedNote: 'size_mode room: layout.js sizes the footprint from the room; h_mm is the piece itself (mountedAt_mm to top_mm for wall-hung pieces), accessories on it excluded',
    roomSized,
  };
}

if (isMain(import.meta.url)) {
  const text = JSON.stringify(measurePieces(), null, 1) + '\n';
  if (process.argv.includes('--check')) {
    const now = existsSync(at(OUT)) ? readFileSync(at(OUT), 'utf8') : '';
    if (now !== text) { console.error(`${OUT} is out of date: run node scripts/measure-pieces.mjs`); process.exitCode = 1; }
    else console.log(`${OUT} is up to date`);
  } else { writeFileSync(at(OUT), text); console.log(`wrote ${OUT}`); }
}
