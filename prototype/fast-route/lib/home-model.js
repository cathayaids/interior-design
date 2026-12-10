// HomeModel v1 (import-design.md §1, §4, §5.2a): one model of the whole home, whatever it was read from. Pure functions:
//   checkHome(home)              the shared checks H1–H8 (errors block saving, warnings are flagged on 確認你家)
//   roomGeometry(home, roomId)   what the editor, layout and 3D take for one room: the frame rectangle the existing
//                                layout rules fill ({w, d, h, space, windowType, openKitchen}) plus `shape`
//   surfaceKeys(shape)           the material targets a shaped room offers (wall:<id>, wall:<id>:left|right, …)
//   homeFromLegacy(spaces)       an old rectangle project as a HomeModel; its rooms give back exactly the old inputs
//   fitToShape(geometry, result) the frame layout checked against the real room: which pieces do not fit, and why
// Coordinates: metres, plan [x, z] with x right and z down the plan (towards the front / door), y up. Polygons are
// open (the last point is not repeated) and have a positive signed (shoelace) area in (x, z).
import { roomLayout, roomEntry, toFrame, fromFrame } from './layout.js';

export const SCHEMA = 'homemodel/1';
const SPACES = ['客廳', '臥室', '餐廳', '廚房', '衛浴', '書房'];
const r3 = (v) => Math.round(v * 1000) / 1000;

export const fixedHomePlan = home => ['plan', 'preset'].includes(home?.source?.kind);

/** Bound and type-check plan data before hydrating a saved draft or reading a wire response. */
export function usableHomePlan(home) {
  const inRange = (number, min, max) => Number.isFinite(number) && number >= min && number <= max;
  const count = (value, min, max) => Array.isArray(value) && inRange(value.length, min, max);
  const label = value => typeof value === 'string' && value.length > 0 && value.length <= 200;
  const point = value => count(value, 2, 2) && inRange(value[0], -60, 2000) && inRange(value[1], -60, 2000);
  const polygon = value => count(value, 3, 16) && value.every(point) && signedArea(value) >= 1 && !selfIntersects(value);
  if (home?.schema !== SCHEMA || home.units !== 'm' || (home.source?.kind !== 'brief' && !fixedHomePlan(home)) ||
      !label(home.scale?.method) || !count(home.rooms, home.source.converter === 'generative-home/1' ? 1 : 2, 36) || !count(home.storeys, 1, 1) ||
      !count(home.walls, 0, 256) || !count(home.openings, 0, 180) || !count(home.columns, 0, 64) ||
      !count(home.warnings, 0, 256)) return false;
  const storey = home.storeys[0];
  if (!label(storey?.id) || !inRange(storey.height, 2, 12)) return false;
  if (!home.rooms.every(room => {
    if (!label(room?.id) || !label(room.name) || !label(room.type) || room.storey !== storey.id || !polygon(room.polygon) ||
      (room.ceiling != null && !inRange(room.ceiling, 2, 12))) return false;
    const {x0, x1, z0, z1} = bbox(room.polygon);
    const maxDepth = room.type === '走道' && home.source.kind === 'brief' ? 1800 : 60;
    const axisAligned = edges(room.polygon).every(([a,b]) => a[0] === b[0] || a[1] === b[1]);
    if (x1 - x0 > maxDepth || z1 - z0 > 60) return false;
    if (axisAligned || room.type === '走道') return true;
    return (x1 - x0) * (z1 - z0) <= 45 && Boolean(inscribedRect(room.polygon));
  })) return false;
  const rooms = new Set(home.rooms.map(room => room.id)), knowsRoom = value => value == null || rooms.has(value);
  if (rooms.size !== home.rooms.length || !home.walls.every(wall =>
    label(wall?.id) && point(wall.a) && point(wall.b) && len(wall.a,wall.b) >= .02 &&
    knowsRoom(wall.left) && knowsRoom(wall.right) && inRange(wall.thickness, .01, 1) &&
    (wall.height == null || inRange(wall.height, .1, 12)))) return false;
  const walls = new Map(home.walls.map(wall => [wall.id, wall]));
  if (walls.size !== home.walls.length) return false;
  if (!home.openings.every(opening => {
    const wall = walls.get(opening?.wall);
    return wall && label(opening.id) && ['door','window','opening'].includes(opening.kind) &&
      inRange(opening.width, .02, 60) && inRange(opening.height, .1, 6) && inRange(opening.sill ?? 0, 0, 6) &&
      inRange(opening.offset - opening.width / 2, -1e-5, len(wall.a,wall.b)) &&
      inRange(opening.offset + opening.width / 2, 0, len(wall.a,wall.b) + 1e-5) && Number.isFinite(opening.offset);
  }) || new Set(home.openings.map(opening => opening.id)).size !== home.openings.length) return false;
  if (!overlappingOpenings(home.openings).next().done) return false;
  return home.columns.every(column => label(column?.id) && count(column.polygon, 3, 16) && column.polygon.every(point)) &&
    home.warnings.every(warning => label(warning?.message));
}

/* ---------- geometry helpers ---------- */

export function signedArea(p) {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const [x0, z0] = p[i], [x1, z1] = p[(i + 1) % p.length]; a += x0 * z1 - x1 * z0; }
  return a / 2;
}
export function pointInPolygon([x, z], poly) {
  let s = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) s = !s; }
  return s;
}
const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
function segmentsCross(a, b, c, d) {
  const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
  return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9));
}
export function selfIntersects(p) {
  for (let i = 0; i < p.length; i++) for (let j = i + 2; j < p.length; j++) {
    if (i === 0 && j === p.length - 1) continue;   // neighbours through the closing edge
    if (segmentsCross(p[i], p[(i + 1) % p.length], p[j], p[(j + 1) % p.length])) return true;
  }
  return false;
}
const bbox = (p) => { const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]); return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }; };
const edges = (p) => p.map((q, i) => [q, p[(i + 1) % p.length]]);
const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** Distance from a point to a polygon's boundary. */
function distanceToPolygon([x, z], poly) {
  let best = Infinity;
  for (const [a, b] of edges(poly)) {
    const L2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, t = L2 ? Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / L2)) : 0;
    best = Math.min(best, Math.hypot(x - (a[0] + t * (b[0] - a[0])), z - (a[1] + t * (b[1] - a[1]))));
  }
  return best;
}
/** Overlap area of two polygons, by sampling on a `step` grid over the shared bounding box (good to ~1 % here). */
function overlapArea(p, q, step = 0.05) {
  const a = bbox(p), b = bbox(q), x0 = Math.max(a.x0, b.x0), x1 = Math.min(a.x1, b.x1), z0 = Math.max(a.z0, b.z0), z1 = Math.min(a.z1, b.z1);
  if (x1 <= x0 || z1 <= z0) return 0;
  let n = 0;
  for (let x = x0 + step / 2; x < x1; x += step) for (let z = z0 + step / 2; z < z1; z += step) if (pointInPolygon([x, z], p) && pointInPolygon([x, z], q)) n++;
  return n * step * step;
}

/**
 * Largest axis-aligned rectangle inside `poly`. Rooms are squared up first, so most are rectilinear: the rectangle's
 * sides then lie on the polygon's x / z values. Other shapes (a slanted wall) fall back to a 5 cm grid.
 */
export function inscribedRect(poly) {
  const fits = (x0, x1, z0, z1) => {
    const e = 1e-3, probes = [];
    for (let t = 0; t <= 8; t++) { const u = x0 + e + (x1 - x0 - 2 * e) * t / 8, v = z0 + e + (z1 - z0 - 2 * e) * t / 8; probes.push([u, z0 + e], [u, z1 - e], [x0 + e, v], [x1 - e, v]); }
    return probes.every((p) => pointInPolygon(p, poly)) && !poly.some(([x, z]) => x > x0 + e && x < x1 - e && z > z0 + e && z < z1 - e)
      && !edges(poly).some(([a, b]) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].some((c, i, r) => segmentsCross(a, b, c, r[(i + 1) % 4])));
  };
  const search = (xs, zs) => {
    let best = null;
    for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) for (let k = 0; k < zs.length; k++) for (let l = k + 1; l < zs.length; l++) {
      const [x0, x1, z0, z1] = [xs[i], xs[j], zs[k], zs[l]], area = (x1 - x0) * (z1 - z0);
      if ((!best || area > best.area + 1e-9) && fits(x0, x1, z0, z1)) best = { x0, x1, z0, z1, area };
    }
    return best;
  };
  // Rounding a traced edge can move it outside its own polygon and make a rectangle fail the crossing check.
  const uniq = (v) => [...new Set(v)].sort((a, b) => a - b);
  const exact = search(uniq(poly.map((p) => p[0])), uniq(poly.map((p) => p[1])));
  if (exact && poly.every((p, i) => { const q = poly[(i + 1) % poly.length]; return Math.abs(p[0] - q[0]) < 1e-6 || Math.abs(p[1] - q[1]) < 1e-6; })) return exact;
  const b = bbox(poly), grid = (lo, hi) => { const out = []; for (let v = lo; v <= hi + 1e-9; v += 0.05) out.push(Math.round(v * 1000) / 1000); return out; };
  const coarse = search(grid(b.x0, b.x1).filter((_, i, a) => i % 4 === 0 || i === a.length - 1), grid(b.z0, b.z1).filter((_, i, a) => i % 4 === 0 || i === a.length - 1));
  return [exact, coarse].filter(Boolean).sort((p, q) => q.area - p.area)[0] ?? null;
}

/* ---------- the walls and openings of one room ---------- */

/** v1 walls carry no storey: a wall is on the storey of the rooms it bounds (untagged walls could be on any). */
function sameStorey(home, wall, room) {
  const tagged = [wall.left, wall.right].filter(Boolean).map((id) => home.rooms.find((r) => r.id === id)?.storey).filter(Boolean);
  return !tagged.length || tagged.includes(room.storey);
}

/**
 * The wall pieces that bound room `roomId`, clipped to the room's edges (a long wall shared by two rooms is split, as
 * the pipeline splits walls at T junctions): { walls, openings }. A clipped piece keeps the wall id, or `<id>#<k>`
 * when the wall runs past the room; openings are re-based on their piece. `left` / `right` name this room on the side
 * its polygon lies (looking from a to b), whatever the source said.
 */
export function roomWalls(home, roomId) {
  const room = home.rooms.find((r) => r.id === roomId);
  const poly = room.polygon, walls = [], openings = [];
  for (const w of home.walls) {
    const L = len(w.a, w.b);
    if (L < 1e-6 || !sameStorey(home, w, room)) continue;
    const ux = (w.b[0] - w.a[0]) / L, uz = (w.b[1] - w.a[1]) / L;
    let k = 0;
    for (const [p, q] of edges(poly)) {
      const el = len(p, q);
      if (el < 0.05 || Math.abs((q[0] - p[0]) / el * uz - (q[1] - p[1]) / el * ux) > 0.02) continue;   // not parallel
      const dist = Math.abs((p[0] - w.a[0]) * -uz + (p[1] - w.a[1]) * ux);
      if (dist > w.thickness / 2 + 0.08) continue;                                                     // not this wall's face
      const t0 = (p[0] - w.a[0]) * ux + (p[1] - w.a[1]) * uz, t1 = (q[0] - w.a[0]) * ux + (q[1] - w.a[1]) * uz;
      const lo = Math.max(0, Math.min(t0, t1) - w.thickness / 2), hi = Math.min(L, Math.max(t0, t1) + w.thickness / 2);
      if (hi - lo < 0.2) continue;
      const id = lo < 0.01 && hi > L - 0.01 ? w.id : `${w.id}#${k++}`;
      const mid = [w.a[0] + ux * (lo + hi) / 2, w.a[1] + uz * (lo + hi) / 2];
      const probe = (sx) => pointInPolygon([mid[0] + sx * uz * (w.thickness / 2 + 0.1), mid[1] - sx * ux * (w.thickness / 2 + 0.1)], poly);
      const side = probe(1) ? 'left' : probe(-1) ? 'right' : null;
      walls.push({ ...w, id, a: [w.a[0] + ux * lo, w.a[1] + uz * lo], b: [w.a[0] + ux * hi, w.a[1] + uz * hi],
        left: side === 'left' ? roomId : w.left === roomId ? null : w.left, right: side === 'right' ? roomId : w.right === roomId ? null : w.right });
      for (const o of (home.openings ?? []).filter((o) => o.wall === w.id && o.offset >= lo && o.offset <= hi)) openings.push({ ...o, wall: id, offset: o.offset - lo });
    }
  }
  return { walls, openings };
}

/* ---------- the frame: which way the existing layout rules see the room ---------- */

/** The frame-space facts of a room's openings for one orientation: each opening's direction group and frame centre. */
function openingFacts(walls, openings, frame, roomId) {
  return openings.map((o) => {
    const w = walls.find((x) => x.id === o.wall);
    const a = toFrame(w.a, frame), b = toFrame(w.b, frame), L = len(a, b), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    const globalSide = w.left === roomId ? 'left' : 'right';
    const side = frame.mirror ? (globalSide === 'left' ? 'right' : 'left') : globalSide;
    const inward = side === 'left' ? [uz, -ux] : [-uz, ux];
    const group = Math.abs(inward[1]) >= Math.abs(inward[0]) ? (inward[1] > 0 ? 'north' : 'south') : (inward[0] > 0 ? 'west' : 'east');
    return { o, group, at: [a[0] + ux * o.offset, a[1] + uz * o.offset] };
  });
}
/** The main window (widest) and the main door (door.main, else the widest door or opening) of a room. */
function mainOpenings(openings) {
  const widest = (list) => list.slice().sort((p, q) => q.width - p.width || String(p.id).localeCompare(String(q.id)))[0] ?? null;
  return { window: widest(openings.filter((o) => o.kind === 'window')),
    door: openings.find((o) => o.kind === 'door' && o.door?.main) ?? widest(openings.filter((o) => o.kind === 'door')) ?? widest(openings.filter((o) => o.kind === 'opening')) };
}
/**
 * The orientation the layout rules expect: of the 4 turns × 2 mirrors, the one that puts the main window on the back
 * wall (north) and the main door on the right wall (east), front half. The window counts first; ties keep the first
 * candidate (no turn, no mirror), so the choice is stable.
 */
export function chooseFrame(walls, openings, rect, roomId) {
  const origin = [(rect.x0 + rect.x1) / 2, (rect.z0 + rect.z1) / 2];
  const main = mainOpenings(openings);
  let best = null;
  for (const mirror of [false, true]) for (const q of [0, 1, 2, 3]) {
    const frame = { origin, rotation: q * Math.PI / 2, mirror };
    const facts = openingFacts(walls, openings, frame, roomId), of = (o) => facts.find((f) => f.o === o);
    let score = 0;
    if (main.window && of(main.window).group === 'north') score += 4;
    if (main.door && of(main.door).group === 'east') score += 2 + (of(main.door).at[1] > 0 ? 1 : 0);
    if (!best || score > best.score) best = { frame, score };
  }
  return best.frame;
}
/** The layout's windowType from the window on the back wall: its sill picks 落地窗 / the default / 半窗. */
function windowTypeOf(win) {
  if (!win) return '無窗';
  if (win.kind === 'opening') return '開放通道';
  const sill = win.sill ?? 0.45;
  return sill < 0.225 ? '落地窗' : sill < 0.7 ? undefined : '半窗';   // nearest of the layout's sills 0 / 0.45 / 0.95
}

/* ---------- roomGeometry ---------- */

/**
 * What the editor, roomLayout and the 3D view take for room `roomId` (import-design.md §5.2a):
 *   { w, d, h, space, windowType, openKitchen, shape: { roomId, polygon, walls, openings, columns, frame, legacy } }
 * w × d is the frame rectangle (the largest axis-aligned rectangle in the room), in which the existing layout rules
 * place the furniture. `shape` is in HomeModel global coordinates. A legacy room (homeFromLegacy) gives back exactly its
 * old inputs and shape.legacy = true, so every old project takes the rectangle path unchanged.
 * `opts.frame` ({ rotation, mirror }) overrides the chosen orientation (tests); `opts.space` the room's use (a room the
 * source did not name, such as most IFC spaces, until the homeowner picks one).
 */
export function roomGeometry(home, roomId, opts = {}) {
  const room = home.rooms.find((r) => r.id === roomId);
  if (!room) throw new Error(`no room ${roomId}`);
  const h = room.ceiling ?? home.storeys?.find((s) => s.id === room.storey)?.height ?? 2.8;
  const kinds = [...SPACES, '儲藏室', '走道'];
  const space = kinds.includes(opts.space) ? opts.space : kinds.includes(room.type) ? room.type : '書房';
  const { walls, openings } = roomWalls(home, roomId);
  const columns = (home.columns ?? []).filter((c) => c.polygon.some((p) => pointInPolygon(p, room.polygon) || distanceToPolygon(p, room.polygon) < 0.05));
  if (room.legacy) {
    const { w, d, windowType, openKitchen } = room.legacy;
    const [x, z] = room.polygon[0];
    return { w, d, h, space, windowType, openKitchen,
      shape: { roomId, polygon: room.polygon, walls, openings, columns, frame: { origin: [x + w / 2, z + d / 2], rotation: 0, mirror: false }, legacy: true } };
  }
  const rect = inscribedRect(room.polygon);
  if (!rect) throw new Error(`room ${roomId} has no usable rectangle`);
  const chosen = chooseFrame(walls, openings, rect, roomId);
  const frame = { ...chosen, ...(opts.frame ?? {}) };
  const odd = Math.abs(Math.round(frame.rotation / (Math.PI / 2))) % 2 === 1;
  const rw = rect.x1 - rect.x0, rd = rect.z1 - rect.z0;
  const facts = openingFacts(walls, openings, frame, roomId);
  const backWindow = mainOpenings(facts.filter((f) => f.group === 'north').map((f) => f.o)).window
    ?? facts.find((f) => f.group === 'north' && f.o.kind === 'opening' && f.o.width >= 1.2)?.o ?? null;
  return {
    w: Math.round((odd ? rd : rw) * 100) / 100, d: Math.round((odd ? rw : rd) * 100) / 100, h, space,
    windowType: windowTypeOf(backWindow), openKitchen: false,
    shape: { roomId, polygon: room.polygon, walls, openings, columns, frame, legacy: false },
  };
}

/* ---------- fitToShape: the frame's furniture checked against the real room (import-design.md §5.2 step 2) ---------- */

// How each wall-bound piece needs its wall (AD-045 §3 `wall`: require = stands against a wall, mounted = hangs on one),
// and the height band it covers. Heights are what the layout and the 3D view assume until the catalogue carries them:
// the sideboard is laid out under a 0.45 m sill, the system cabinet is full height, the art hangs at 1.62 m.
const WALL_NEED = {
  cabinet: { need: 'require', y: (h) => [0, h] },
  art: { need: 'mounted', y: () => [1.26, 1.98] },
  upper: { need: 'mounted', y: () => [1.45, 2.2] },
  sideboard: { need: 'require', y: () => [0, 0.45] },
  counter: { need: 'require', y: () => [0, 0.9] },
  fridge: { need: 'require', y: () => [0, 1.8] },
  vanity: { need: 'require', y: () => [0, 0.85] },
  toilet: { need: 'require', y: () => [0, 0.8] },
  shower: { need: 'require', y: () => [0, 2.0] },
  wardrobe: { need: 'require', y: () => [0, 2.0] },
  tvunit: { need: 'require', y: () => [0, 1.15] },
  bookshelf: { need: 'require', y: () => [0, 2.0] },
};
// Floor pieces' heights for the window-sill rule (a piece taller than the sill may not stand in front of the window).
const PIECE_H = { sofa: 0.85, chair: 0.8, table: 0.45, bed: 1.0, nightA: 0.55, nightB: 0.55, lamp: 1.6, sidetable: 0.55, plant: 1.0,
  desk: 0.75, dchair: 0.9, dtable: 0.75, island: 0.9 };
const typeOf = (key) => String(key).split(':')[0];

/** The footprint corners of a frame piece ({x, z, sx, sz, turn}), in frame coordinates. */
function footprint(p) {
  const odd = Math.abs(Math.round((p.turn ?? 0) / (Math.PI / 2))) % 2 === 1, bx = (odd ? p.sz : p.sx) / 2, bz = (odd ? p.sx : p.sz) / 2;
  const c = Math.cos(p.turn ?? 0), s = Math.sin(p.turn ?? 0);
  return [[-bx, -bz], [bx, -bz], [bx, bz], [-bx, bz]].map(([lx, lz]) => [p.x + lx * c + lz * s, p.z - lx * s + lz * c]);
}
/** Points every ~5 cm along a segment, ends pulled in by `inset`. */
function samples(a, b, inset = 0.03) {
  const L = len(a, b), n = Math.max(2, Math.ceil((L - 2 * inset) / 0.05) + 1), out = [];
  for (let i = 0; i < n; i++) { const t = (inset + (L - 2 * inset) * i / (n - 1)) / L; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  return out;
}
/** Where point `p` falls on `wall` (global): its offset along the wall and its distance from the centre line. */
function onWall(p, w) {
  const L = len(w.a, w.b), ux = (w.b[0] - w.a[0]) / L, uz = (w.b[1] - w.a[1]) / L;
  return { t: (p[0] - w.a[0]) * ux + (p[1] - w.a[1]) * uz, n: Math.abs((p[0] - w.a[0]) * -uz + (p[1] - w.a[1]) * ux), L };
}
/** The frame room's pieces as fitToShape sees them: every floor piece, plus the system cabinet and the art. */
export function shapePieces({ layout, cabinet, room }) {
  const out = [];
  const push = (key, p, extra = {}) => p && p.sx != null && out.push({ key, x: p.x, z: p.z, sx: p.sx, sz: p.sz, turn: p.turn ?? 0, h: p.h, ...extra });
  for (const key of ['sofa', 'table', 'chair', 'sideboard', 'bed', 'nightA', 'nightB']) push(key, layout[key]);
  for (const [key, size] of [['lamp', 0.4], ['sidetable', 0.44], ['plant', 0.5]]) if (layout[key]) push(key, { ...layout[key], sx: size, sz: size });
  for (const f of layout.fixtures ?? []) push(f.key ?? f.t, f, f.t === 'upper' ? { hanging: true } : {});
  for (const p of [...(layout.own ?? []), ...(layout.added ?? [])]) push(p.key, p);
  if (!layout.noCabinet && cabinet) push('cabinet', { x: (cabinet.x0 + cabinet.x1) / 2, z: -room.d / 2 + cabinet.depth / 2, sx: cabinet.x1 - cabinet.x0, sz: cabinet.depth, h: room.h });
  const host = layout.sofa ?? (layout.bed?.bunk ? null : layout.bed);   // no wall art behind the upper bunk
  const flip = host && Math.abs(Math.abs(host.turn ?? 0) - Math.PI) < 0.01;   // sofa on the right-hand wall, facing the room
  if (host) push('art', { x: flip ? room.w / 2 - 0.03 : -room.w / 2 + 0.03, z: host.z, sx: 0.06, sz: 0.98 }, { hanging: true });
  return out;
}

/**
 * Check a shaped room's frame layout against the real room (import-design.md §5.2 step 2). Nothing is moved: a piece
 * that does not fit is listed, as 放不下, with the first reason found:
 *   outside   part of it is outside the room polygon
 *   column    it overlaps a column
 *   door      it stands in a door's swing (a door-wide square in front of it; sliding doors and openings: 0.6 m)
 *   no-wall   it must stand against or hang on a wall (require / mounted) but its back is not on a real wall piece, or
 *             crosses a door, an opening, or a window at its height (FZK: rooms open to the next space on one side)
 *   window    it stands in front of a window and is taller than the sill
 * A rectangle room (no shape, or shape.legacy) is not checked at all, so old projects are unchanged.
 * @param geometry roomGeometry(home, roomId)
 * @param result   roomLayout(geometry) (frame coordinates)
 * @returns {{ key: string, reason: 'outside'|'column'|'door'|'no-wall'|'window' }[]}
 */
export function fitToShape(geometry, result) {
  const shape = geometry.shape;
  if (!shape || shape.legacy) return [];
  const frame = shape.frame, { w, d, h } = result.room, toG = (p) => fromFrame(p, frame);
  const poly = shape.polygon, wallById = new Map(shape.walls.map((x) => [x.id, x]));
  const zones = shape.openings.filter((o) => o.kind === 'door' || o.kind === 'opening').map((o) => {
    const wall = wallById.get(o.wall), L = len(wall.a, wall.b), ux = (wall.b[0] - wall.a[0]) / L, uz = (wall.b[1] - wall.a[1]) / L;
    const inward = wall.left === shape.roomId ? [uz, -ux] : [-uz, ux], face = wall.thickness / 2;
    const depth = o.kind === 'door' && o.door?.swing !== 'sliding' ? o.width : 0.6;
    const at = (t, n) => [wall.a[0] + ux * t + inward[0] * n, wall.a[1] + uz * t + inward[1] * n];
    return [at(o.offset - o.width / 2, face), at(o.offset + o.width / 2, face), at(o.offset + o.width / 2, face + depth), at(o.offset - o.width / 2, face + depth)];
  });
  const overlaps = (p, q) => overlapArea(p, q, 0.02) > 0.01;
  // a back edge is on a real wall when every sample sits on a wall's face and is clear of that wall's openings at y
  const onRealWall = (a, b, [y0, y1]) => samples(a, b).every((p) => shape.walls.some((wall) => {
    const { t, n, L } = onWall(p, wall);
    if (t < -0.01 || t > L + 0.01 || n > wall.thickness / 2 + 0.1) return false;
    return !shape.openings.some((o) => o.wall === wall.id && Math.abs(t - o.offset) < o.width / 2 - 0.01
      && (o.kind !== 'window' || ((o.sill ?? 0) < y1 && (o.sill ?? 0) + o.height > y0)));
  }));
  const out = [];
  for (const p of shapePieces(result)) {
    const type = typeOf(p.key), corners = footprint(p), g = corners.map(toG), need = WALL_NEED[type];
    const reason = (() => {
      if (!g.every((c) => pointInPolygon(c, poly) || distanceToPolygon(c, poly) < 0.02)) return 'outside';
      if (!p.hanging && shape.columns.some((c) => overlaps(g, c.polygon))) return 'column';
      if (!p.hanging && zones.some((z) => overlaps(g, z))) return 'door';
      if (need) {
        // the back is the edge (or edges, in a corner) on the frame's boundary; any of them on a real wall will do
        const onFrame = corners.map((c, i) => [c, corners[(i + 1) % 4]]).filter(([a, b]) => [[0, -w / 2], [0, w / 2], [1, -d / 2], [1, d / 2]]
          .some(([axis, v]) => Math.abs(a[axis] - v) < 0.08 && Math.abs(b[axis] - v) < 0.08));
        if (!onFrame.some(([a, b]) => onRealWall(toG(a), toG(b), need.y(h)))) return 'no-wall';
        return null;
      }
      if (p.hanging) return null;
      const ph = p.h ?? PIECE_H[type] ?? 0.9;
      const blocks = shape.openings.some((o) => {
        if (o.kind !== 'window' || ph <= (o.sill ?? 0) + 0.02) return false;
        // the piece's span along the wall (from its corners near the wall) overlaps the window's
        const wall = wallById.get(o.wall), near = g.map((c) => onWall(c, wall)).filter(({ n }) => n < wall.thickness / 2 + 0.15);
        if (!near.length) return false;
        const t0 = Math.min(...g.map((c) => onWall(c, wall).t)), t1 = Math.max(...g.map((c) => onWall(c, wall).t));
        return t0 < o.offset + o.width / 2 && t1 > o.offset - o.width / 2;
      });
      return blocks ? 'window' : null;
    })();
    if (reason) out.push({ key: p.key, reason });
  }
  return out;
}

/* ---------- surface keys ---------- */

/**
 * The material targets of a shaped room (§5.2a): every wall whole (wall:<id>) and its room side (wall:<id>:left|right),
 * floor:<roomId>, ceiling:<roomId>, column:<id>, the direction groups wall:north|west|east|south (kept so old saves and
 * AI commands still work), the plain floor / ceiling, and the system cabinet's parts. Applied groups first, then single walls.
 */
export function surfaceKeys(shape) {
  const id = shape.roomId;
  return [
    'wall:north', 'wall:west', 'wall:east', 'wall:south', 'floor', 'ceiling', 'cabinet:door', 'cabinet:top', 'cabinet:handle',
    ...(id ? [`floor:${id}`, `ceiling:${id}`] : []),
    ...shape.walls.flatMap((w) => [`wall:${w.id}`, ...(w.left === id ? [`wall:${w.id}:left`] : w.right === id ? [`wall:${w.id}:right`] : [])]),
    ...(shape.columns ?? []).map((c) => `column:${c.id}`),
  ];
}

/* ---------- checkHome: H1–H8 ---------- */

function* overlappingOpenings(openings) {
  const byWall = new Map();
  for (const opening of openings) {
    if (!byWall.has(opening.wall)) byWall.set(opening.wall, []);
    byWall.get(opening.wall).push({
      opening,
      start: opening.offset - opening.width / 2,
      end: opening.offset + opening.width / 2,
    });
  }
  for (const intervals of byWall.values()) {
    intervals.sort((a, b) => a.start - b.start);
    let furthest = null;
    for (const interval of intervals) {
      if (furthest && interval.start < furthest.end - 1e-6) yield [furthest.opening, interval.opening];
      if (!furthest || interval.end > furthest.end) furthest = interval;
    }
  }
}

/**
 * The shared checks (import-design.md §1.3). Converters' output and every save on 確認你家 must have no errors.
 * @returns {{ errors: {code, target, message}[], warnings: {code, target, message}[] }}
 */
export function checkHome(home) {
  const errors = [], warnings = [];
  const err = (code, target, message) => errors.push({ code, target, message });
  const warn = (code, target, message) => warnings.push({ code, target, message });
  if (home?.schema !== SCHEMA) err('schema', null, `不是 ${SCHEMA} 格式。`);
  const storeyH = (id) => home.storeys?.find((s) => s.id === id)?.height ?? 2.8;
  for (const r of home.rooms ?? []) {
    const p = r.polygon ?? [], name = r.name || r.id;
    if (p.length < 3) { err('H1', r.id, `${name}少於 3 個角。`); continue; }
    if (selfIntersects(p)) err('H1', r.id, `${name}的牆線交叉。`);
    const area = signedArea(p);
    if (area <= 0) err('H1', r.id, `${name}的角順序反了（面積要為正）。`);
    if (Math.abs(area) < 1) err('H1', r.id, `${name}小於 1 平方公尺。`);
    if (edges(p).some(([a, b]) => len(a, b) < 0.2)) err('H1', r.id, `${name}有短於 20 公分的邊。`);
    const b = bbox(p), sides = [b.x1 - b.x0, b.z1 - b.z0], kind = r.type;
    if (sides.some((s) => s < 0.8 || s > 20) || (kind === '衛浴' && sides.some((s) => s > 4)) || (kind === '臥室' && sides.some((s) => s > 7))) {
      warn('H5', r.id, `${name}的尺寸（${sides.map((s) => s.toFixed(2)).join(' × ')} 公尺）看起來不太對，請確認。`);
    }
    const h = r.ceiling ?? storeyH(r.storey);
    if (h < 2 || h > 6) warn('H5', r.id, `${name}的天花高度 ${h} 公尺看起來不太對。`);
  }
  const rooms = home.rooms ?? [];
  for (let i = 0; i < rooms.length; i++) for (let j = i + 1; j < rooms.length; j++) {
    const a = rooms[i], b = rooms[j];
    if ((a.polygon?.length ?? 0) < 3 || (b.polygon?.length ?? 0) < 3 || a.storey !== b.storey) continue;   // rooms on different storeys may overlap in plan
    const ov = overlapArea(a.polygon, b.polygon), small = Math.min(Math.abs(signedArea(a.polygon)), Math.abs(signedArea(b.polygon)));
    if (ov > 0.02 * small) err('H2', `${a.id},${b.id}`, `${a.name || a.id}和${b.name || b.id}重疊 ${ov.toFixed(2)} 平方公尺。`);
  }
  const wallById = new Map((home.walls ?? []).map((w) => [w.id, w]));
  for (const w of home.walls ?? []) if (w.thickness < 0.05 || w.thickness > 0.6) warn('H5', w.id, `牆厚 ${w.thickness} 公尺看起來不太對。`);
  for (const o of home.openings ?? []) {
    const w = wallById.get(o.wall);
    if (!w) { err('H3', o.id, `開口 ${o.id} 掛在不存在的牆上。`); continue; }
    const L = len(w.a, w.b), wh = w.height ?? storeyH('s1');
    if (o.offset < o.width / 2 - 1e-6 || o.offset > L - o.width / 2 + 1e-6) err('H3', o.id, `開口 ${o.id} 超出牆的範圍。`);
    if ((o.sill ?? 0) + o.height > wh + 1e-6) err('H3', o.id, `開口 ${o.id} 比牆還高。`);
    if (o.kind === 'door' && (o.width < 0.6 || o.width > 2.4)) warn('H5', o.id, `門寬 ${o.width} 公尺看起來不太對。`);
  }
  for (const [first, second] of overlappingOpenings(home.openings ?? [])) {
    err('H4', `${first.id},${second.id}`, `牆 ${first.wall} 上的開口 ${first.id} 和 ${second.id} 重疊。`);
  }
  for (const r of rooms) {
    const mine = (home.walls ?? []).filter((w) => w.left === r.id || w.right === r.id).map((w) => w.id);
    if (!(home.openings ?? []).some((o) => mine.includes(o.wall) && (o.kind === 'door' || o.kind === 'opening'))) warn('H6', r.id, `${r.name || r.id}沒有門或通道，這間沒有入口？`);
  }
  if (!(home.openings ?? []).some((o) => o.kind === 'door' && o.door?.main)) warn('H7', null, '還沒標出大門。');
  for (const c of home.columns ?? []) {
    if (!rooms.some((r) => c.polygon.some((p) => pointInPolygon(p, r.polygon) || distanceToPolygon(p, r.polygon) < 0.05))) warn('H8', c.id, `柱子 ${c.id} 不在任何房間裡。`);
  }
  return { errors, warnings };
}

/* ---------- old rectangle projects ---------- */

/**
 * An old project's rooms as a HomeModel (import-design.md §4). `spaces`: [{ id, name, space, w, d, h, windowType,
 * openKitchen }] with the sizes the page already resolved. Each room is a w × d rectangle with the window in the back
 * wall and the door in the right wall where roomLayout puts them. Rooms stay 1 m apart; a visual overview can
 * request several rows. Their relative positions are unknown (warning layout-unknown). Every room keeps its old inputs in `legacy`, so roomGeometry gives
 * them back exactly. source.kind 'legacy', status 'confirmed'.
 */
export function homeFromLegacy(spaces, { importedAt = null, columns = spaces.length } = {}) {
  const rooms = [], walls = [], openings = [];
  let left = 0, top = 0, rowDepth = 0, n = 0;
  for (const s of spaces) {
    const { w, d, h = 2.8 } = s, id = s.id ?? `r${rooms.length + 1}`, x = left;
    const g = roomLayout({ w, d, h, space: s.space, windowType: s.windowType, openKitchen: s.openKitchen });
    rooms.push({ id, name: s.name ?? s.space, type: s.space, storey: 's1', polygon: [[x, top], [x + w, top], [x + w, top + d], [x, top + d]].map((p) => p.map(r3)), ceiling: h,
      confidence: 'stated', source: 'legacy', legacy: { w, d, windowType: s.windowType, openKitchen: Boolean(s.openKitchen) } });
    const t = 0.12, o = t / 2, wall = (a, b, side) => { const wid = `w${++n}`; walls.push({ id: wid, a: a.map(r3), b: b.map(r3), thickness: t, height: h, left: side === 'left' ? id : null, right: side === 'right' ? id : null, confidence: 'derived', source: 'legacy' }); return wid; };
    const north = wall([x, top - o], [x + w, top - o], 'right'), east = wall([x + w + o, top], [x + w + o, top + d], 'right');
    wall([x + w, top + d + o], [x, top + d + o], 'right'); wall([x - o, top + d], [x - o, top], 'right');
    const win = g.window;
    if (!win.none) {
      openings.push({ id: `o${openings.length + 1}`, kind: win.passage ? 'opening' : 'window', wall: north, offset: r3((win.x0 + win.x1) / 2 + w / 2), width: r3(win.x1 - win.x0),
        height: r3(win.y1 - win.y0), sill: r3(win.y0), door: null, confidence: 'derived', source: 'legacy' });
    }
    const e = roomEntry(d, Boolean(s.openKitchen));
    openings.push({ id: `o${openings.length + 1}`, kind: s.openKitchen ? 'opening' : 'door', wall: east, offset: r3((e.start + e.end) / 2 + d / 2), width: r3(e.end - e.start),
      height: r3(Math.min(s.openKitchen ? 2.4 : 2.1, h)), sill: 0, door: s.openKitchen ? null : { swing: 'hinged', hinge: 'b', side: 'right', main: rooms.length === 1 },
      confidence: 'derived', source: 'legacy' });
    rowDepth = Math.max(rowDepth, d);
    if (rooms.length % columns === 0) {
      left = 0;
      top += rowDepth + 1;
      rowDepth = 0;
    } else left += w + 1;
  }
  return { schema: SCHEMA, units: 'm', north: null, storeys: [{ id: 's1', elevation: 0, height: Math.max(2.8, ...spaces.map((s) => s.h ?? 2.8)) }],
    rooms, walls, openings, columns: [], beams: [], scale: { method: 'file-units', detail: 'legacy project' }, status: 'confirmed', edits: [],
    source: { kind: 'legacy', fileName: null, sha256: null, importedAt, converter: 'legacy/1', page: null },
    warnings: spaces.length > 1 ? [{ code: 'layout-unknown', target: null, message: '房間相對位置未知，先分房顯示。' }] : [] };
}
