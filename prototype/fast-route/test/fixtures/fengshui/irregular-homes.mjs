// Uploaded-plan shapes the preset layouts do not cover, for the plan-label layout checks: an L shape, a long narrow
// home (4:1, past the spec's 3:1) and a home with a slanted wall. Test data only; the preset layouts stay as they are.
// Walls are derived from the room outlines: every room edge is cut where another room's corner sits on it, edges
// shared by two rooms become one inner wall, the rest are outer walls. The single front door sits on an outer wall.

const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const room = (id, name, type, polygon) => ({id, name, type, storey:'s1', polygon});
const EPS = 1e-9;

function inside([px, pz], polygon) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i], [xj, zj] = polygon[j];
    if ((zi > pz) !== (zj > pz) && px < (xj - xi) * (pz - zi) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

/** Room edges cut at other rooms' corners, merged into walls with the room on each side (left normal (uz, −ux)). */
function wallsOf(rooms) {
  const corners = rooms.flatMap(r => r.polygon);
  const pieces = new Map();
  for (const r of rooms) r.polygon.forEach((a, i) => {
    const b = r.polygon[(i + 1) % r.polygon.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ts = [0, 1, ...corners.map(([x, z]) => {
      const t = ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / length ** 2;
      const off = Math.abs((x - a[0]) * (b[1] - a[1]) - (z - a[1]) * (b[0] - a[0])) / length;
      return off < EPS && t > EPS && t < 1 - EPS ? t : null;
    }).filter(t => t !== null)].sort((p, q) => p - q);
    for (let k = 0; k + 1 < ts.length; k++) {
      if (ts[k + 1] - ts[k] < EPS) continue;
      const p = [a[0] + (b[0] - a[0]) * ts[k], a[1] + (b[1] - a[1]) * ts[k]], q = [a[0] + (b[0] - a[0]) * ts[k + 1], a[1] + (b[1] - a[1]) * ts[k + 1]];
      const round = v => v.map(n => +n.toFixed(6)).join(',');
      const key = [round(p), round(q)].sort().join('|');
      if (!pieces.has(key)) pieces.set(key, {a:p, b:q});
    }
  });
  return [...pieces.values()].map(({a, b}, i) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / length, uz = (b[1] - a[1]) / length;
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const side = ([nx, nz]) => rooms.find(r => inside([mid[0] + nx * .01, mid[1] + nz * .01], r.polygon))?.id ?? null;
    return {id:`w${i + 1}`, a, b, left:side([uz, -ux]), right:side([-uz, ux]), thickness:.12};
  });
}

/**
 * A plan home (source.kind 'plan'): the front door on the outer wall through `doorAt`, inner doors on the inner walls
 * through `innerAt`.
 */
function homeOf(rooms, doorAt, innerAt) {
  const walls = wallsOf(rooms);
  const offsetOn = (w, [x, z], outer) => {
    const length = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    const t = ((x - w.a[0]) * (w.b[0] - w.a[0]) + (z - w.a[1]) * (w.b[1] - w.a[1])) / length ** 2;
    const off = Math.abs((x - w.a[0]) * (w.b[1] - w.a[1]) - (z - w.a[1]) * (w.b[0] - w.a[0])) / length;
    return off < 1e-6 && t > 0 && t < 1 && (Boolean(w.left) !== Boolean(w.right)) === outer ? t * length : null;
  };
  const door = (id, at, outer, width) => {
    const wall = walls.find(w => offsetOn(w, at, outer) !== null);
    if (!wall) throw new Error(`door ${id} is not on ${outer ? 'an outer' : 'an inner'} wall`);
    return {id, kind:'door', wall:wall.id, offset:offsetOn(wall, at, outer), width, height:2.1, sill:0, ...(outer ? {door:{main:true}} : {})};
  };
  return {schema:'homemodel/1', units:'m', north:null, status:'confirmed', edits:[], beams:[], columns:[], warnings:[],
    scale:{method:'dimension'}, source:{kind:'plan'}, storeys:[{id:'s1', elevation:0, height:2.8}], rooms, walls,
    openings:[door('d1', doorAt, true, .9), ...innerAt.map((at, i) => door(`d${i + 2}`, at, false, .8))]};
}

/** name → HomeModel */
export const IRREGULAR_HOMES = {
  // 10 × 8 m with a 4 × 3 m corner missing (northeast in plan coordinates); front door on the living room's outer wall.
  'L-10x8': () => homeOf([room('r1', '臥室', '臥室', rect(0, 0, 6, 3)), room('r2', '客廳', '客廳', rect(0, 3, 6, 8)),
    room('r3', '廚房', '廚房', rect(6, 3, 10, 6)), room('r4', '衛浴', '衛浴', rect(6, 6, 10, 8))], [3, 8], [[3, 3], [6, 4.5], [8, 6]]),
  // 16 × 4 m (4 : 1), front door on the short end.
  'long-16x4': () => homeOf([room('r1', '客廳', '客廳', rect(0, 0, 6, 4)), room('r2', '餐廚', '廚房', rect(6, 0, 10, 4)),
    room('r3', '臥室', '臥室', rect(10, 0, 14, 4)), room('r4', '衛浴', '衛浴', rect(14, 0, 16, 4))], [0, 2], [[6, 2], [10, 2], [14, 2]]),
  // 32 × 4 m (8 : 1), front door on the short end: so long that labels at the ends set the picture's width.
  'long-32x4': () => homeOf([room('r1', '客廳', '客廳', rect(0, 0, 12, 4)), room('r2', '餐廚', '廚房', rect(12, 0, 20, 4)),
    room('r3', '臥室', '臥室', rect(20, 0, 28, 4)), room('r4', '衛浴', '衛浴', rect(28, 0, 32, 4))], [0, 2], [[12, 2], [20, 2], [28, 2]]),
  // Living room with a 45° corner wall; the front door is on that slanted wall.
  'slant-10x9': () => homeOf([room('r1', '客廳', '客廳', [[0, 0], [6, 0], [6, 4], [4, 6], [0, 6]]),
    room('r2', '臥室', '臥室', rect(6, 0, 10, 4)), room('r3', '廚房', '廚房', rect(0, 6, 4, 9))], [5, 5], [[6, 2], [2, 6]]),
};

/** A long narrow home `length` × `depth` m split into four rooms (4 : 2 : 2 : 1), front door on the short end. */
export function longHome(length, depth = 4) {
  const cut = [0, 4, 6, 8, 9].map(k => length * k / 9);
  const names = [['客廳', '客廳'], ['餐廚', '廚房'], ['臥室', '臥室'], ['衛浴', '衛浴']];
  return homeOf(names.map(([name, type], i) => room(`r${i + 1}`, name, type, rect(cut[i], 0, cut[i + 1], depth))),
    [0, depth / 2], cut.slice(1, 4).map(x => [x, depth / 2]));
}
