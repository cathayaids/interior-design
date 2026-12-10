// 12/06 B1 選格局: the six common whole-floor layouts and the six single rooms, each turned into the plan reader's own
// answer format (as SAMPLE_PLAN_ANALYSIS in quick-plan.js), so a picked layout goes through the same parsing as an
// uploaded plan. Pure data and functions: no DOM, no storage.
import { PING } from './quick-plan.js';
import { PLAN_FONT } from './plan-font.js';

const r2 = n => Math.round(n * 100) / 100;

/**
 * Whole floors. `rooms` are rectangles [name, x0, z0, x1, z1] in metres at the layout's own size; `pings` are the
 * 「大約幾坪」 choices (indoor floor area), the second one picked first. The last choice means 「or more」.
 */
export const LAYOUTS = Object.freeze([
  {id:'studio', name:'套房', pings:[8, 10, 12, 15], rooms:[
    ['臥室', 0, 0, 4.6, 5], ['衛浴', 4.6, 0, 7, 2.4], ['廚房', 4.6, 2.4, 7, 5]]},
  {id:'1r1l', name:'1房1廳', pings:[12, 15, 18, 20], rooms:[
    ['客廳', 0, 0, 4.4, 5.6], ['臥室', 4.4, 0, 7.6, 3.2], ['衛浴', 4.4, 3.2, 7.6, 5.6]]},
  {id:'2r1l', name:'2房1廳', pings:[20, 25, 30, 35], rooms:[
    ['客廳', 0, 0, 5.6, 4.2], ['廚房', 5.6, 0, 8.2, 2.2], ['衛浴', 5.6, 2.2, 8.2, 4.2], ['主臥', 0, 4.2, 4.4, 7.6], ['次臥', 4.4, 4.2, 8.2, 7.6]]},
  {id:'2r2l', name:'2房2廳', pings:[25, 30, 35, 40], rooms:[
    ['客廳', 0, 0, 4.2, 4.4], ['餐廳', 4.2, 0, 7, 4.4], ['廚房', 7, 0, 9.4, 2.4], ['衛浴', 7, 2.4, 9.4, 4.4],
    ['主臥', 0, 4.4, 4.8, 8], ['次臥', 4.8, 4.4, 9.4, 8]]},
  {id:'3r2l', name:'3房2廳', pings:[30, 35, 40, 45], rooms:[
    ['主臥', 0, 0, 3.8, 3.8], ['次臥', 3.8, 0, 6.8, 3.8], ['小臥室', 6.8, 0, 10.4, 3.8],
    ['客廳', 0, 3.8, 5, 8.6], ['餐廳', 5, 3.8, 8.4, 8.6], ['廚房', 8.4, 3.8, 10.4, 6.4], ['衛浴', 8.4, 6.4, 10.4, 8.6]]},
  {id:'4r+', name:'4房以上', pings:[35, 40, 50, 60], rooms:[
    ['主臥', 0, 0, 3.8, 3.6], ['次臥', 3.8, 0, 6.8, 3.6], ['小臥室', 6.8, 0, 9.8, 3.6], ['臥室', 9.8, 0, 13.2, 3.6],
    ['客廳', 0, 3.6, 5.4, 8.4], ['餐廳', 5.4, 3.6, 11.2, 8.4], ['廚房', 11.2, 3.6, 13.2, 6], ['衛浴', 11.2, 6, 13.2, 8.4]]},
]);

/** Single rooms (只做一間): the 「多大」 choices in 坪, the middle one picked first; the last means 「or more」. */
export const SINGLE_ROOMS = Object.freeze([
  {name:'客廳', pings:[6, 8, 10]},
  {name:'臥室', pings:[3, 4, 5]},
  {name:'廚房', pings:[2, 3, 4]},
  {name:'衛浴', pings:[1.5, 2, 3]},
  {name:'書房', pings:[2, 3, 4]},
  {name:'陽台', pings:[1.5, 2, 3]},
]);

export const layoutById = id => LAYOUTS.find(layout => layout.id === id);
export const singleRoom = name => SINGLE_ROOMS.find(room => room.name === name);
/** 「20 坪」, and 「35+」 for the last choice. */
export const pingLabel = (pings, ping) => ping === pings.at(-1) ? ping + '+' : ping + ' 坪';

const areaOf = rooms => rooms.reduce((sum, [, x0, z0, x1, z1]) => sum + (x1 - x0) * (z1 - z0), 0);

/** The layout's rooms scaled evenly so their floor adds up to `ping` 坪 (corners rounded to the centimetre). */
export function scaledRooms(layout, ping) {
  const factor = Math.sqrt(ping * PING / areaOf(layout.rooms));
  return layout.rooms.map(([name, ...corners]) => [name, ...corners.map(n => r2(n * factor))]);
}

// Wall pieces: every room edge cut at the corners of the other rooms lying on it, each piece kept once.
function wallPieces(rooms) {
  const xs = new Set(), zs = new Set();
  for (const [, x0, z0, x1, z1] of rooms) { xs.add(x0); xs.add(x1); zs.add(z0); zs.add(z1); }
  const pieces = new Map();
  const add = (a, b) => { const key = [a, b].map(p => p.join(',')).sort().join('|'); if (!pieces.has(key)) pieces.set(key, {a, b}); };
  for (const [, x0, z0, x1, z1] of rooms) {
    for (const z of [z0, z1]) {
      const cuts = [...xs].filter(x => x >= x0 && x <= x1).sort((p, q) => p - q);
      cuts.slice(1).forEach((x, i) => add([cuts[i], z], [x, z]));
    }
    for (const x of [x0, x1]) {
      const cuts = [...zs].filter(z => z >= z0 && z <= z1).sort((p, q) => p - q);
      cuts.slice(1).forEach((z, i) => add([x, cuts[i]], [x, z]));
    }
  }
  // Only pieces that lie on some room's edge.
  const onEdge = ({a, b}, [, x0, z0, x1, z1]) => a[1] === b[1]
    ? (a[1] === z0 || a[1] === z1) && Math.min(a[0], b[0]) >= x0 && Math.max(a[0], b[0]) <= x1
    : (a[0] === x0 || a[0] === x1) && Math.min(a[1], b[1]) >= z0 && Math.max(a[1], b[1]) <= z1;
  return [...pieces.values()].map(piece => ({...piece, rooms:rooms.flatMap((room, i) => onEdge(piece, room) ? [i] : []),
    length:Math.hypot(piece.b[0] - piece.a[0], piece.b[1] - piece.a[1])})).filter(piece => piece.rooms.length);
}

/** The opening as fractions of its wall: `width` metres around `at`, kept 15 cm clear of each end. */
function centred(piece, width, at = .5) {
  const half = Math.min(width, piece.length - .3) / 2 / piece.length;
  const middle = Math.min(1 - .15 / piece.length - half, Math.max(.15 / piece.length + half, at));
  return {start:r2(middle - half), end:r2(middle + half)};
}

/**
 * A whole floor in the plan reader's format: rooms with labelled sizes, the traced outline, wall pieces, a window on
 * the longest outside wall of each living room, bedroom and kitchen, the entrance on the living room's outside, and
 * one inner door per room, reached from the living room through the longest shared wall.
 */
export function layoutAnalysis(layoutId, ping) {
  const layout = layoutById(layoutId);
  if (!layout || !layout.pings.includes(ping)) return null;
  const rooms = scaledRooms(layout, ping);
  const span = Math.max(...rooms.flatMap(([, , , x1, z1]) => [x1, z1]));
  const k = 960 / span;
  const at = (x, z) => ({x:20 + x * k, z:20 + z * k});
  const width = Math.max(...rooms.map(([, , , x1]) => x1)), depth = Math.max(...rooms.map(([, , , , z1]) => z1));
  const pieces = wallPieces(rooms);
  const openings = [];
  const wallNumber = piece => pieces.indexOf(piece) + 1;
  const outside = index => pieces.filter(piece => piece.rooms.length === 1 && piece.rooms[0] === index).sort((p, q) => q.length - p.length);
  const named = name => rooms.findIndex(([room]) => room === name);
  const living = named('客廳') >= 0 ? named('客廳') : 0;
  rooms.forEach(([name], index) => {
    if (!/客廳|餐廳|臥|廚房/.test(name)) return;
    const wall = outside(index)[0];
    if (wall) openings.push({kind:'window', wall_number:wallNumber(wall), ...centred(wall, Math.min(2.4, wall.length * .5), index === living ? .3 : .5)});
  });
  const front = outside(living);
  const entrance = front[1] ?? front[0];
  if (entrance) openings.push({kind:'door', wall_number:wallNumber(entrance), ...centred(entrance, 1, entrance === front[0] ? .78 : .5)});
  // Rooms open off the living and dining rooms where they can; only a room with no such wall opens off another.
  const reached = new Set([living]);
  const shared = /客廳|餐廳/;
  const fromShared = piece => shared.test(rooms[piece.rooms.find(i => reached.has(i))][0]) ? 0 : 1;
  while (reached.size < rooms.length) {
    const links = pieces.filter(piece => piece.rooms.length === 2 && piece.length >= 1.2 && piece.rooms.filter(i => reached.has(i)).length === 1)
      .sort((p, q) => fromShared(p) - fromShared(q) || q.length - p.length);
    if (!links.length) break;
    const [link] = links;
    reached.add(link.rooms.find(i => !reached.has(i)));
    openings.push({kind:'door', wall_number:wallNumber(link), ...centred(link, .9)});
  }
  const metres = n => r2(n);
  return {
    is_floor_plan:true,
    rooms:rooms.map(([name, x0, z0, x1, z1]) => ({name, length_m:metres(Math.max(x1 - x0, z1 - z0)), width_m:metres(Math.min(x1 - x0, z1 - z0)), size_source:'labeled'})),
    geometry:{
      canvas:{width:Math.round(40 + width * k), height:Math.round(40 + depth * k)},
      scale:{kind:'dimension', a:at(0, 0), b:at(span, 0), label:String(span), unit:'m'},
      rooms:rooms.map(([, x0, z0, x1, z1], i) => ({room_number:i + 1, polygon:[at(x0, z0), at(x1, z0), at(x1, z1), at(x0, z1)]})),
      walls:pieces.map(({a, b}) => ({a:at(...a), b:at(...b)})),
      openings,
    },
  };
}

/** One room on its own: a rectangle of `ping` 坪 (about 4:3), as the room list a plan reading gives for one room. */
export function singleRoomAnalysis(name, ping) {
  const room = singleRoom(name);
  if (!room || !room.pings.includes(ping)) return null;
  const area = ping * PING;
  // Sides to the decimetre (as a plan reading keeps them), about 4:3, whose floor is closest to the 坪 picked.
  let long = 0, short = 0, best = Infinity;
  for (let a = 20; a <= 80; a++) for (let b = 20; b <= a; b++) {
    const off = Math.abs(a * b / 100 / PING - ping);
    const miss = (off < .05 ? 0 : 10 + off) + Math.abs(a / b - 4 / 3);
    if (miss < best) [best, long, short] = [miss, a / 10, b / 10];
  }
  return {is_floor_plan:true, rooms:[{name, length_m:long, width_m:short, size_source:'labeled'}]};
}

const FILL = [[/客廳|餐廳/, '#E9DCC8'], [/衛|浴/, '#D9DEE2'], [/廚房|陽台/, '#E4E1DB']];
const fillOf = name => FILL.find(([pattern]) => pattern.test(name))?.[1] ?? '#F3ECE1';
const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[char]);

/**
 * The layout drawn flat as on the board's cards: rooms filled by kind, a thick outline. With `labels` each room
 * carries its name (the large preview); without, it is decorative (`aria-hidden`).
 */
export function layoutSvg(layout, {labels = false, label = layout.name} = {}) {
  const width = Math.max(...layout.rooms.map(([, , , x1]) => x1)), depth = Math.max(...layout.rooms.map(([, , , , z1]) => z1));
  const thin = Math.max(width, depth) / 90, thick = thin * 2.2;
  const rects = layout.rooms.map(([name, x0, z0, x1, z1]) =>
    `<rect x="${x0}" y="${z0}" width="${r2(x1 - x0)}" height="${r2(z1 - z0)}" fill="${fillOf(name)}" stroke="#1F1D1A" stroke-width="${r2(thin)}"/>`
    + (labels ? `<text x="${r2((x0 + x1) / 2)}" y="${r2((z0 + z1) / 2)}" font-size="${r2(Math.min(.42, (x1 - x0) / 5))}" font-weight="600" text-anchor="middle" dominant-baseline="central" fill="#1F1D1A">${escape(name)}</text>` : ''));
  const pad = thick / 2;
  return `<svg class="where-layout-svg" viewBox="${-pad} ${-pad} ${r2(width + thick)} ${r2(depth + thick)}" font-family="${PLAN_FONT}" preserveAspectRatio="xMidYMid meet"`
    + (labels ? ` role="img" aria-label="${escape(label)}"` : ' aria-hidden="true"') + '>'
    + rects.join('') + `<rect x="0" y="0" width="${width}" height="${depth}" fill="none" stroke="#1F1D1A" stroke-width="${r2(thick)}"/></svg>`;
}
