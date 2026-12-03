// Shared rotated-footprint area policy (AD-084).
// Match layout.quarter exactly, including wrapped and negative angles.
const quarter = ry => { const q=Math.round((Number(ry)||0)/(Math.PI/2));return ((q%4)+4)%4; };
/** Corners of a piece standing at (x, z), turned like the editor turns it (three.js rotation.y sense). */
function corners(piece, x, z) {
  // sx/sz already follow the nearest quarter turn (layout.js turnBy); turn the rest of the angle.
  const rest = (piece.turn ?? 0) - quarter(piece.turn ?? 0) * Math.PI / 2;
  const c = Math.cos(rest), s = Math.sin(rest), hx = piece.sx / 2, hz = piece.sz / 2;
  return [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([dx, dz]) => [x + dx * c + dz * s, z - dx * s + dz * c]);
}

function area(polygon) {
  let sum = 0;
  for (let i = 0; i < polygon.length; i++) {
    const [x0, z0] = polygon[i], [x1, z1] = polygon[(i + 1) % polygon.length];
    sum += x0 * z1 - x1 * z0;
  }
  return Math.abs(sum) / 2;
}

/** Sutherland–Hodgman clip of a convex polygon to the room rectangle. */
function clipToRoom(polygon, w, d) {
  const edges = [[0, -1, w / 2], [0, 1, w / 2], [1, -1, d / 2], [1, 1, d / 2]];   // [axis, sign, limit]: sign·p[axis] ≤ limit
  let out = polygon;
  for (const [axis, sign, lim] of edges) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const a = input[i], b = input[(i + 1) % input.length];
      const ina = sign * a[axis] <= lim, inb = sign * b[axis] <= lim;
      if (ina) out.push(a);
      if (ina !== inb) {
        const t = (lim - sign * a[axis]) / (sign * (b[axis] - a[axis]));
        out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
    }
    if (!out.length) return out;
  }
  return out;
}

/** Share (0–1) of a piece's footprint that lies outside a w × d room when it stands at (x, z). */
export function outsideRatio(piece, x, z, w, d) {
  const shape = corners(piece, x, z), full = area(shape);
  if (!(full > 0)) return 0;
  const inside = clipToRoom(shape, w, d);
  return Math.min(1, Math.max(0, 1 - (inside.length ? area(inside) : 0) / full));
}

