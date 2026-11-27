// Room GLB extras use metres, X/Z floor coordinates and Y up.
export const polygonArea = points => Math.abs(points.reduce((sum, [x, z], i) => {
  const [a, b] = points[(i + 1) % points.length];
  return sum + x * b - a * z;
}, 0)) / 2;

function clip(points, axis, edge, direction) {
  if (!points.length) return [];
  const output = [];
  let previous = points.at(-1);
  for (const current of points) {
    const a = (previous[axis] - edge) * direction;
    const b = (current[axis] - edge) * direction;
    if ((a >= 0) !== (b >= 0)) {
      const t = a / (a - b);
      output.push(previous.map((n, i) => n + (current[i] - n) * t));
    }
    if (b >= 0) output.push(current);
    previous = current;
  }
  return output;
}

function overlapArea(points, { x, z, sx, sz }) {
  for (const [axis, edge, direction] of [[0, x - sx / 2, 1], [0, x + sx / 2, -1],
    [1, z - sz / 2, 1], [1, z + sz / 2, -1]]) points = clip(points, axis, edge, direction);
  return polygonArea(points);
}

export function fitsRoomShell(shell, box, allowedUnderFurniture = false) {
  if (overlapArea(shell.floor, box) < box.sx * box.sz - 1e-8) return false;
  return !shell.obstacles.some(({ polygon, kind }) =>
    (!allowedUnderFurniture || kind !== 'door-swing') && overlapArea(polygon, box) > 1e-8);
}

export function shellSize(shell) {
  const extent = axis => 2 * Math.max(...shell.floor.map(point => Math.abs(point[axis])));
  return { w: extent(0), d: extent(1), h: shell.height };
}

export function shellArea(shell) {
  return polygonArea(shell.floor) - shell.obstacles
    .filter(item => item.kind === 'column').reduce((sum, item) => sum + polygonArea(item.polygon), 0);
}

const idPattern = /^[a-z0-9][a-z0-9-]{0,39}$/;
const point = value => Array.isArray(value) && value.length === 2 &&
  value.every(n => Number.isFinite(n) && Math.abs(n) <= 10);
function polygon(value) {
  if (!Array.isArray(value) || value.length < 3 || value.length > 128 ||
      !value.every(point) || polygonArea(value) < 1e-6) return false;
  const orient = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const intersects = (a, b, c, d) => {
    for (const i of [0, 1]) {
      if (Math.max(a[i], b[i]) < Math.min(c[i], d[i]) ||
          Math.max(c[i], d[i]) < Math.min(a[i], b[i])) return false;
    }
    return orient(a, b, c) * orient(a, b, d) <= 0 && orient(c, d, a) * orient(c, d, b) <= 0;
  };
  return value.every((a, i) => {
    const b = value[(i + 1) % value.length];
    return (a[0] !== b[0] || a[1] !== b[1]) &&
      value.every((c, j) => j <= i + 1 || (i === 0 && j === value.length - 1) ||
        !intersects(a, b, c, value[(j + 1) % value.length]));
  });
}

export function isRoomShell(value) {
  if (value?.schemaVersion !== 1 || value.units !== 'm' || typeof value.roomId !== 'string' || !idPattern.test(value.roomId) ||
      !Number.isSafeInteger(value.version) || value.version < 1 ||
      typeof value.label !== 'string' || !value.label.length || value.label.length > 80 ||
      !Number.isFinite(value.height) || value.height < 2 || value.height > 6 ||
      !polygon(value.floor) || !Array.isArray(value.walls) || !Array.isArray(value.obstacles) ||
      value.walls.length !== value.floor.length || value.obstacles.length > 64) return false;
  const ids = new Set();
  const unique = id => typeof id === 'string' && idPattern.test(id) && !ids.has(id) && Boolean(ids.add(id));
  if (!value.walls.every((wall, i) => wall && unique(wall.id) &&
      Number.isFinite(wall.thickness) && wall.thickness > 0 && wall.thickness <= 1 &&
      Array.isArray(wall.openings) && wall.openings.length <= 16 &&
      wall.openings.every((opening, j) => opening && unique(opening.id) &&
        (j === 0 || opening.from >= wall.openings[j - 1].to) &&
        ['door', 'window'].includes(opening.kind) &&
        [opening.from, opening.to, opening.sill, opening.head].every(Number.isFinite) &&
        opening.from >= 0 && opening.from < opening.to && opening.to <= 1 &&
        opening.sill >= 0 && opening.sill < opening.head && opening.head <= value.height &&
        value.floor[i]))) return false;
  const doors = new Set(value.walls.flatMap(wall => wall.openings.filter(o => o.kind === 'door').map(o => o.id)));
  return value.obstacles.every(item => item && unique(item.id) && polygon(item.polygon) &&
    (item.kind === 'column' || (item.kind === 'door-swing' && doors.delete(item.openingId)))) && !doors.size;
}
