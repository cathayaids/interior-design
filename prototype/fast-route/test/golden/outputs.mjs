// AD-085 (F-061-5): golden outputs of one room — what the homeowner sees and what the reports say — so a change of
// storage (RoomState v1 → v2, AD-061) can be proven not to change the screen. Each output is reduced to plain JSON:
//   layout       every drawn piece: position, size and turn in whole millimetres / milliradians (names the piece)
//   scene        sceneSpec (3D) grouped by piece, one digest per piece
//   drawings     the construction drawing set, one digest per sheet
//   quote        the edit-driven quote (lib/room-quote.js), exact values
//   compliance   layoutFindings (walkway, rug, sprinkler…)
//   fengshui     evaluate()'s feng-shui findings
// diffGolden(expected, actual) lists every difference with the room, output and piece it belongs to.
import '../three-env.mjs';
import { createHash } from 'node:crypto';

const { roomLayout } = await import('../../lib/layout.js');
const { sceneSpec } = await import('../../lib/scene.js');
const { wireframeDrawingSet } = await import('../../lib/drawings.js');
const { layoutFindings } = await import('../../lib/rules.js');
const { evaluate } = await import('../../lib/evaluate.js');
const { aisleWidth } = await import('../../lib/edit-commands.js');
const { roomQuote } = await import('../../lib/room-quote.js');

export const DRAWING_DATE = '2026-11-19';
const digest = (value) => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex').slice(0, 16);
const mm = (v) => (Number.isFinite(v) ? Math.round(v * 1000) : v ?? null);
const mrad = (v) => (Number.isFinite(v) ? Math.round(v * 1000) : 0);
const sortObject = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));

/** Every drawn piece of the layout, keyed by its edit key. */
function layoutPieces(layout) {
  const out = {};
  const put = (key, p) => {
    if (!p || typeof p !== 'object' || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return;
    out[key] = { x: mm(p.x), z: mm(p.z), sx: mm(p.sx), sz: mm(p.sz), h: mm(p.h), ry: mrad(p.ry), t: p.t ?? null,
      variant: p.variant ?? null, material: p.material ?? null, ...(p.locked && { locked: true }), ...(p.hidden && { hidden: true }) };
  };
  for (const [key, value] of Object.entries(layout)) if (!Array.isArray(value)) put(value?.key ?? key, value);
  for (const list of ['fixtures', 'own', 'added']) (layout[list] ?? []).forEach((p, i) => put(p.key ?? `${list}:${i}`, p));
  return sortObject(out);
}

function scenePieces(spec) {
  const groups = {};
  for (const node of spec) (groups[node.piece ?? '(room)'] ??= []).push(node);
  return sortObject(Object.fromEntries(Object.entries(groups).map(([piece, nodes]) => [piece, `${nodes.length}:${digest(nodes)}`])));
}

const findings = (list) => list.map(({ id, module, severity, state, title, detail }) =>
  ({ id: id ?? null, ...(module && { module }), ...(severity && { severity }), ...(state && { state }), title: title ?? null, detail: detail ?? null }));

/** The golden outputs of one room (a roomLayout input with `edits`), in the given look. */
export function goldenOutputs(room, look, { catalog, canonicalize = value => value } = {}) {
  const geometry = roomLayout(room);
  const aisle = aisleWidth(geometry, room.openKitchen);
  return {
    layout: canonicalize(layoutPieces(geometry.layout)),
    scene: scenePieces(canonicalize(sceneSpec(room, look))),
    drawings: Object.fromEntries(wireframeDrawingSet(room, look, DRAWING_DATE).map((sheet) => [sheet.no, digest(canonicalize(sheet))])),
    quote: roomQuote(room, look, { catalog }),
    compliance: findings(layoutFindings(geometry, { space: room.space, aisle })),
    fengshui: findings(evaluate(geometry, { on: { budget: false, compliance: false, fengshui: true }, openKitchen: room.openKitchen })),
  };
}

/** Differences between two golden sets ({roomId: outputs}), each naming the room, the output and the piece. */
export function diffGolden(expected, actual) {
  const out = [];
  for (const id of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
    const a = expected[id], b = actual[id];
    if (!a || !b) { out.push(`${id}: ${a ? 'missing now' : 'new room, not in the golden file'}`); continue; }
    for (const output of ['layout', 'scene', 'drawings']) {
      for (const key of new Set([...Object.keys(a[output] ?? {}), ...Object.keys(b[output] ?? {})])) {
        const was = JSON.stringify(a[output]?.[key]), now = JSON.stringify(b[output]?.[key]);
        if (was !== now) out.push(`${id}: ${output} ${output === 'drawings' ? 'sheet' : 'piece'} "${key}" ${was ?? '(none)'} → ${now ?? '(none)'}`);
      }
    }
    for (const output of ['quote', 'compliance', 'fengshui']) {
      if (JSON.stringify(a[output]) !== JSON.stringify(b[output])) out.push(`${id}: ${output} ${JSON.stringify(a[output])} → ${JSON.stringify(b[output])}`);
    }
  }
  return out;
}
