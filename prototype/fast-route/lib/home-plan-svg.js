import { pointInPolygon } from './home-model.js';
import { PLAN_FONT } from './plan-font.js';

const escape = value => String(value).replace(/[&<>"']/g, char =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[char]);

export function planBounds(points, pad) {
  const xs = points.map(point => point[0]), zs = points.map(point => point[1]);
  const x = Math.min(...xs), z = Math.min(...zs);
  return [x - pad, z - pad, Math.max(...xs) - x + pad * 2, Math.max(...zs) - z + pad * 2];
}

/** Split the wall stroke using the same absolute distances that place openings in 3D. */
export function wallDiagram(wall, openings, project = point => point, scale = 1) {
  const [ax, az] = wall.a, [bx, bz] = wall.b;
  const length = Math.hypot(bx - ax, bz - az);
  if (!length) return '';
  const at = distance => project([ax + (bx - ax) * distance / length, az + (bz - az) * distance / length]).join(' ');
  const segment = (start, end, attrs) => end > start ? `<path d="M${escape(at(start))} L${escape(at(end))}" ${attrs}/>` : '';
  const wallAttrs = `class="home-plan-wall" style="fill:none;stroke:#3c362d;stroke-width:${wall.thickness * scale}"`;
  let cursor = 0;
  const parts = [];
  for (const opening of openings.filter(item => item.wall === wall.id).sort((a, b) => a.offset - b.offset)) {
    const start = Math.max(0, opening.offset - opening.width / 2);
    const end = Math.min(length, opening.offset + opening.width / 2);
    parts.push(segment(cursor, start, wallAttrs));
    // Mark the opening rather than picking a swing direction the plan did not establish.
    const color = opening.kind === 'window' ? '#537487' : '#8f6944';
    parts.push(segment(start, end, `class="home-plan-opening" data-opening="${escape(opening.id)}" data-kind="${escape(opening.kind)}" style="fill:none;stroke:${color};stroke-width:${0.035 * scale}"`));
    cursor = Math.max(cursor, end);
  }
  parts.push(segment(cursor, length, wallAttrs));
  return `<g data-wall="${escape(wall.id)}">${parts.join('')}</g>`;
}

function labelPosition(polygon) {
  const [x, z, w, d] = planBounds(polygon, 0);
  const center = [x + w / 2, z + d / 2];
  if (pointInPolygon(center, polygon)) return center;
  for (const fraction of [.25, .75]) {
    for (const position of [[center[0], z + d * fraction], [x + w * fraction, center[1]]]) {
      if (pointInPolygon(position, polygon)) return position;
    }
  }
  return polygon[0];
}

/** Interactive pointer targets reflect the room polygons. An adjacent HTML list provides all keyboard actions.
 *  `labelFloor`: the smallest room name, in metres, so names stay readable where the plan is shown small (a phone); a
 *  name never grows past what its room holds with a margin, and a corridor too narrow for its name there goes unnamed. */
export function wholeHomePlan(home, selected, notes = [], labelFloor = 0) {
  const roomPoints = home.rooms.flatMap(room => room.polygon);
  const bounds = planBounds([...roomPoints, ...home.walls.flatMap(wall => [wall.a, wall.b])], .55);
  const roomShapes = home.rooms.map(room => {
    const circulation = room.type === '走道';
    const tag = circulation ? ' class="home-plan-circulation"' : ` data-plan-room="${escape(room.id)}"`;
    const fill = room.id === selected ? '#d9dfcf' : circulation ? '#eee9df' : '#f8f3e8';
    return `<polygon${tag} points="${escape(room.polygon.map(point => point.join(',')).join(' '))}" fill="${fill}"/>`;
  });
  const base = Math.min(.44, Math.max(.27, bounds[2] / 27));
  const labels = home.rooms.flatMap(room => {
    const [x,z] = labelPosition(room.polygon);
    const xs = room.polygon.map(point => point[0]), zs = room.polygon.map(point => point[1]);
    const fits = Math.min((Math.max(...xs) - Math.min(...xs)) / ([...room.name].length + 1), (Math.max(...zs) - Math.min(...zs)) / 2);
    if (room.type === '走道' && labelFloor > base && fits < labelFloor) return [];
    const size = Math.max(base, Math.min(labelFloor, fits));
    return `<text x="${escape(x)}" y="${escape(z)}" font-size="${size}" text-anchor="middle" dominant-baseline="central" fill="#302b24">${escape(room.name)}</text>`;
  });
  const walls = home.walls.map(wall => wallDiagram(wall, home.openings));
  const radius = Math.max(bounds[2] / 45, labelFloor);
  const pins = notes.map(({point:[x,z], n, ok}) => `<g class="home-plan-review-pin"><circle cx="${x}" cy="${z}" r="${radius}" fill="${ok ? '#6f7f68' : '#a04937'}" stroke="#fff" stroke-width="${radius / 5}"/><text x="${x}" y="${z}" text-anchor="middle" dominant-baseline="central" font-size="${radius}" fill="#fff">${escape(n)}</text></g>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" class="whole-home-plan" viewBox="${bounds.join(' ')}" font-family="${PLAN_FONT}" aria-hidden="true">${roomShapes.join('')}<g pointer-events="none">${walls.join('')}${labels.join('')}${pins.join('')}</g></svg>`;
}
