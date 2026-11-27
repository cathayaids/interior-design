// Y-up boxes, with local +Z facing front and rotation matching Layout/three.js.
// Contact within floating-point error is distinct from the rule's centimetre buffer.
export const EPSILON = 1e-7;

export const dot = ([ax, az], [bx, bz]) => ax * bx + az * bz;

export function footprint({ x, z, w, d, turn = 0 }) {
  const c = Math.cos(turn), s = Math.sin(turn);
  return { center: [x, z], axes: [[c, -s], [s, c]], half: [w / 2, d / 2] };
}

function extent(box, axis) {
  return box.half[0] * Math.abs(dot(box.axes[0], axis)) + box.half[1] * Math.abs(dot(box.axes[1], axis));
}

export function translatedBox(box, axisIndex, sign, depth) {
  const axis = box.axes[axisIndex], offset = sign * (box.half[axisIndex] + depth / 2);
  const half = [...box.half];
  half[axisIndex] = depth / 2;
  return { center: box.center.map((v, i) => v + axis[i] * offset), axes: box.axes, half };
}

/** Minimum translation along a separating axis; zero is touching and a negative value is separated. */
export function planarOverlap(a, b) {
  const offset = b.center.map((v, i) => v - a.center[i]);
  return Math.min(...[...a.axes, ...b.axes].map((axis) => extent(a, axis) + extent(b, axis) - Math.abs(dot(offset, axis))));
}

export function heightOverlap(a, b) {
  return Math.min(a[1] - b[0], b[1] - a[0]);
}

export function outsideRoom(box, room) {
  const offset = box.center.map((v, i) => v - room.center[i]);
  return Math.max(...room.axes.map((axis, i) => Math.abs(dot(offset, axis)) + extent(box, axis) - room.half[i]));
}

/** Measure back-edge alignment and fit on a single usable wall span. */
export function wallGap(box, [a, b]) {
  const delta = b.map((v, i) => v - a[i]), length = Math.hypot(...delta);
  if (length <= EPSILON) return Infinity;
  const axis = delta.map((v) => v / length), normal = [-axis[1], axis[0]];
  const back = box.center.map((v, i) => v - box.axes[1][i] * box.half[1] - a[i]);
  const along = dot(back, axis), alongHalf = Math.abs(dot(box.axes[0], axis)) * box.half[0];
  const perpendicular = Math.abs(dot(back, normal)) + Math.abs(dot(box.axes[0], normal)) * box.half[0];
  return Math.max(perpendicular, alongHalf - along, along + alongHalf - length, 0);
}

const minus = (a, b) => a.map((v, i) => v - b[i]);
const cross = ([ax, az], [bx, bz]) => ax * bz - az * bx;

function corners(box) {
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => box.center.map((v, i) =>
    v + x * box.half[0] * box.axes[0][i] + z * box.half[1] * box.axes[1][i]));
}

function outsideDistance(point, edges) {
  let inside = false;
  let distance = Infinity;
  for (const [a, b] of edges) {
    const edge = minus(b, a), relative = minus(point, a), length2 = dot(edge, edge);
    if (length2 <= EPSILON ** 2) continue;
    if ((a[1] > point[1]) !== (b[1] > point[1]) && point[0] < a[0] + edge[0] * relative[1] / edge[1]) inside = !inside;
    const t = Math.max(0, Math.min(1, dot(relative, edge) / length2));
    distance = Math.min(distance, Math.hypot(...relative.map((v, i) => v - edge[i] * t)));
  }
  return inside ? 0 : distance;
}

/** Check the edge between corners too, so an inside corner on each side of a notch does not pass. */
export function outsidePolygon(box, polygon) {
  const edges = polygon.map((point, i) => [point, polygon[(i + 1) % polygon.length]]);
  const points = corners(box);
  let outside = 0;
  for (const [index, a] of points.entries()) {
    const delta = minus(points[(index + 1) % points.length], a);
    const cuts = [0, 1];
    for (const [c, d] of edges) {
      const wall = minus(d, c), denominator = cross(delta, wall);
      if (Math.abs(denominator) <= EPSILON ** 2) continue;
      const offset = minus(c, a), t = cross(offset, wall) / denominator, u = cross(offset, delta) / denominator;
      if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
    }
    cuts.sort((a, b) => a - b);
    for (const [i, t] of cuts.entries()) {
      outside = Math.max(outside, outsideDistance(a.map((v, j) => v + delta[j] * t), edges));
      if (i === 0) continue;
      const middle = (cuts[i - 1] + t) / 2;
      outside = Math.max(outside, outsideDistance(a.map((v, j) => v + delta[j] * middle), edges));
    }
  }
  return outside;
}
