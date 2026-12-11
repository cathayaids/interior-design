// #119 free path (B1 → B2 → B3): what a read floor plan says in plain words, the plan recoloured by the picked look,
// the white model shown while the home is laid out, and the bundled sample plan. Pure functions: SVG strings and numbers.
import { signedArea } from './home-model.js';
import { planBounds } from './home-plan-svg.js';
import { PLAN_FONT } from './plan-font.js';

/** One 坪 in square metres. */
export const PING = 3.305785;
const WET = new Set(['廚房', '衛浴']);
const escape = value => String(value).replace(/[&<>"']/g, char =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[char]);
const pingOf = area => area / PING;
const roundPing = ping => ping >= 10 ? Math.round(ping) : Math.round(ping * 10) / 10;

/** Floor area of one room in 坪: its outline on the plan when there is one, else its long × short side. */
export function roomPing(home, room) {
  const modeled = home?.rooms?.find(item => item.id === room.id);
  if (modeled?.polygon?.length >= 3) return Math.round(pingOf(Math.abs(signedArea(modeled.polygon))) * 10) / 10;
  const w = Number(room.w), d = Number(room.d);
  return w > 0 && d > 0 ? Math.round(pingOf(w * d) * 10) / 10 : null;
}

/**
 * What the plan reading found. `rooms` are the project's rooms ({id, name, kind, w, d}); `home` the measured plan, if any.
 * An entrance is a door in a wall with a room on one side only.
 */
export function planFacts(home, rooms) {
  const bedrooms = rooms.filter(room => room.kind === '臥室').length;
  const livings = rooms.filter(room => room.kind === '客廳' || room.kind === '餐廳').length;
  const outline = home?.rooms?.filter(room => room.polygon?.length >= 3) ?? [];
  const area = outline.length ? outline.reduce((sum, room) => sum + Math.abs(signedArea(room.polygon)), 0)
    : rooms.reduce((sum, room) => sum + (Number(room.w) > 0 && Number(room.d) > 0 ? Number(room.w) * Number(room.d) : 0), 0);
  const walls = new Map((home?.walls ?? []).map(wall => [wall.id, wall]));
  const openings = home?.openings ?? [];
  const entrances = openings.filter(opening => {
    const wall = walls.get(opening.wall);
    return opening.kind === 'door' && wall && Boolean(wall.left) !== Boolean(wall.right);
  }).length;
  return {rooms:rooms.length, bedrooms, livings, ping:area > 0 ? roundPing(pingOf(area)) : null,
    windows:openings.filter(opening => opening.kind === 'window').length, entrances, measured:Boolean(home)};
}

/** 「2 房 1 廳・約 25 坪・6 扇窗・1 個大門」; a part that was not read is left out. */
export function factsText(facts) {
  const layout = facts.bedrooms ? facts.bedrooms + ' 房 ' + facts.livings + ' 廳' : facts.rooms + ' 個空間';
  return [layout, facts.ping && '約 ' + facts.ping + ' 坪', facts.windows && facts.windows + ' 扇窗', facts.entrances && facts.entrances + ' 個大門']
    .filter(Boolean).join('・');
}

// #222: a size that was guessed is spread over the rooms by kind. Weights are each kind's usual share of a home; the
// shape is its usual long ÷ short side. The numbers only need to be plausible and the same on every read.
const SHARE = {客廳:1, 餐廳:.6, 廚房:.45, 臥室:.6, 衛浴:.25, 書房:.5, 儲藏室:.2};
const ASPECT = {客廳:1.4, 餐廳:1.2, 廚房:1.6, 臥室:1.25, 衛浴:1.4};
const shareOf = space => /主臥/.test(space.name ?? '') ? .8 : SHARE[space.kind] ?? .4;
const tenth = value => Math.round(value * 10) / 10;

/**
 * Sizes the rooms whose size was only guessed so that all rooms together come to `ping` 坪. A room read from the plan or
 * typed in by hand keeps its size. Same rooms and same `ping` give the same sizes, so the quote does not change between
 * two reads of one plan. Returns new room objects; the others are returned as they were.
 */
export function fitPlanSizes(spaces, ping) {
  const fixed = space => !space.unsure || Boolean(space.manualDimensions?.size);
  const area = space => Number(space.w) > 0 && Number(space.d) > 0 ? Number(space.w) * Number(space.d) : 0;
  const open = spaces.filter(space => !fixed(space));
  if (!(ping > 0) || !open.length) return spaces;
  const left = Math.max(0, ping * PING - spaces.filter(fixed).reduce((sum, space) => sum + area(space), 0));
  const total = open.reduce((sum, space) => sum + shareOf(space), 0);
  return spaces.map(space => {
    if (fixed(space)) return space;
    const min = space.kind === '衛浴' ? 1.2 : 2;
    const aspect = ASPECT[space.kind] ?? 1.3;
    const target = left * shareOf(space) / total;
    const w = Math.max(min, tenth(Math.sqrt(target * aspect)));
    const d = Math.max(min, tenth(target / w));
    return {...space, w:String(Math.max(w, d)), d:String(Math.min(w, d))};
  });
}

// #222: a total printed on an ad is usually the deed area (權狀), which counts shared space (公設); indoors is about 70 %.
export const DEED_INDOOR = 0.7;
/** The 坪 the guessed rooms are spread over: the indoor part of a deed total, or the total itself. */
export const indoorPing = size => size?.basis === 'deed' ? tenth(size.ping * DEED_INDOOR) : size?.ping;
/**
 * Sizes the guessed rooms to the home's total (`size` is {ping, basis?}). A measured outline already has its sizes, so
 * its rooms are never resized: the list and the quote must stay the size the plan and 3D draw.
 */
export const sizeRoomsToTotal = (spaces, size, {measured}) => measured || !size ? spaces : fitPlanSizes(spaces, indoorPing(size));

function labelAt(polygon) {
  const [x, z, w, d] = planBounds(polygon, 0);
  return [x + w / 2, z + d / 2];
}

/**
 * The read plan, flat, coloured with a look: living spaces get its floor, kitchens and baths its wall colour, corridors
 * stay paper. `kinds` maps a room id to its kind; `names` to the name the project uses.
 */
export function planSvg(home, {kinds = new Map(), names = new Map(), floor = '#d9c6a4', wall = '#f4f1ea', selected = null, label = '讀到的平面圖'} = {}) {
  const points = [...home.rooms.flatMap(room => room.polygon), ...home.walls.flatMap(wall => [wall.a, wall.b])];
  const [x, z, w, d] = planBounds(points, .3);
  const size = Math.min(.42, Math.max(.26, w / 24));
  const rooms = home.rooms.map(room => {
    const kind = kinds.get(room.id);
    const fill = room.type === '走道' ? '#efece6' : WET.has(kind) ? wall : floor;
    return `<polygon data-plan-room="${escape(room.id)}" points="${escape(room.polygon.map(p => p.join(',')).join(' '))}" fill="${escape(fill)}" fill-opacity=".62"`
      + `${room.id === selected ? ' stroke="#6f7f68" stroke-width="0.08"' : ''}/>`;
  });
  const walls = home.walls.map(wall => `<line x1="${wall.a[0]}" y1="${wall.a[1]}" x2="${wall.b[0]}" y2="${wall.b[1]}" stroke="#1f1d1a" stroke-width="${Math.max(.1, wall.thickness ?? .12)}" stroke-linecap="square"/>`);
  const openings = (home.openings ?? []).map(opening => {
    const wall = home.walls.find(item => item.id === opening.wall);
    if (!wall) return '';
    const [ax, az] = wall.a, [bx, bz] = wall.b, length = Math.hypot(bx - ax, bz - az) || 1;
    const at = t => [ax + (bx - ax) * t / length, az + (bz - az) * t / length];
    const [s, e] = [at(Math.max(0, opening.offset - opening.width / 2)), at(Math.min(length, opening.offset + opening.width / 2))];
    const color = opening.kind === 'window' ? '#f6f4ef' : '#f6f4ef';
    return `<line data-kind="${escape(opening.kind)}" x1="${s[0]}" y1="${s[1]}" x2="${e[0]}" y2="${e[1]}" stroke="${color}" stroke-width="${Math.max(.06, (wall.thickness ?? .12) * .6)}"/>`;
  });
  const labels = home.rooms.filter(room => room.type !== '走道').map(room => {
    const [lx, lz] = labelAt(room.polygon);
    return `<text x="${lx}" y="${lz}" font-size="${size}" font-weight="600" text-anchor="middle" dominant-baseline="central" fill="#1f1d1a">${escape(names.get(room.id) ?? room.name)}</text>`;
  });
  return `<svg class="quick-plan-svg" viewBox="${x} ${z} ${w} ${d}" font-family="${PLAN_FONT}" role="img" aria-label="${escape(label)}" preserveAspectRatio="xMidYMid meet">`
    + rooms.join('') + walls.join('') + openings.join('') + labels.join('') + '</svg>';
}

/** The plan's walls and floors in an isometric cut while the design is prepared. `floors` (room id → colour) and
 *  `walls` ([facing, side] colours) paint it; without them it stays white. */
export function whiteModelSvg(home, {height = 1.1, label = '整間的白模', floors:floorColours = null, walls:wallColours = null} = {}) {
  const cos = Math.cos(Math.PI / 6), sin = Math.sin(Math.PI / 6);
  const iso = ([x, z], y = 0) => [(x - z) * cos, (x + z) * sin - y];
  const all = [...home.rooms.flatMap(room => room.polygon), ...home.walls.flatMap(wall => [wall.a, wall.b])];
  const projected = [...all.map(p => iso(p)), ...all.map(p => iso(p, height))];
  const [x, y, w, d] = planBounds(projected, .6);
  const pts = list => list.map(p => p.map(n => Math.round(n * 1000) / 1000).join(',')).join(' ');
  const floors = home.rooms.map(room => `<polygon data-model-room="${escape(room.id)}" points="${pts(room.polygon.map(p => iso(p)))}"`
    + ` fill="${escape(floorColours?.get(room.id) ?? '#f6f4ef')}" stroke="#e4e0d8" stroke-width="0.02"/>`);
  // Far walls first, so the near ones cover them.
  const depth = wall => (wall.a[0] + wall.a[1] + wall.b[0] + wall.b[1]) / 2;
  const walls = [...home.walls].sort((a, b) => depth(a) - depth(b)).map(wall => {
    const facing = Math.abs(wall.b[0] - wall.a[0]) >= Math.abs(wall.b[1] - wall.a[1]);
    const face = [iso(wall.a), iso(wall.b), iso(wall.b, height), iso(wall.a, height)];
    const [front, side] = wallColours ?? ['#ffffff', '#eeeae3'];
    return `<polygon points="${pts(face)}" fill="${escape(facing ? front : side)}" stroke="#d9d4ca" stroke-width="0.02"/>`
      + `<line x1="${face[3][0]}" y1="${face[3][1]}" x2="${face[2][0]}" y2="${face[2][1]}" stroke="#ffffff" stroke-width="${Math.max(.08, wall.thickness ?? .12)}" stroke-linecap="square"/>`;
  });
  return `<svg class="quick-model-svg" viewBox="${x} ${y} ${w} ${d}" role="img" aria-label="${escape(label)}" preserveAspectRatio="xMidYMid meet">`
    + floors.join('') + walls.join('') + '</svg>';
}

/** A row of round swatches, each with its name for screen readers. */
export function swatchSvg(swatches, size = 16) {
  const gap = 6, width = swatches.length * (size + gap) - gap;
  return `<svg class="quick-swatches" width="${width}" height="${size}" viewBox="0 0 ${width} ${size}" role="img" aria-label="${escape(swatches.map(item => item.label).join('、'))}">`
    + swatches.map((item, index) => `<circle cx="${index * (size + gap) + size / 2}" cy="${size / 2}" r="${size / 2 - .5}" fill="${escape(item.color)}" stroke="rgba(31,29,26,.14)"/>`).join('')
    + '</svg>';
}

// The bundled sample (「先用範例平面圖試試」): a two-bedroom flat of about 19 坪 (62 m²) in the plan reader's own answer format,
// so it goes through the same parsing as an upload and needs no reading service.
const px = metres => 40 + metres * 112;
const at = (x, z) => ({x:px(x), z:px(z)});
const box = (n, x0, z0, x1, z1) => ({room_number:n, polygon:[at(x0, z0), at(x1, z0), at(x1, z1), at(x0, z1)]});
const segment = (x0, z0, x1, z1) => ({a:at(x0, z0), b:at(x1, z1)});
export const SAMPLE_PLAN_ANALYSIS = Object.freeze({
  is_floor_plan:true,
  rooms:[
    {name:'客廳', length_m:5.6, width_m:4.2, size_source:'labeled'},
    {name:'廚房', length_m:2.6, width_m:2.2, size_source:'labeled'},
    {name:'衛浴', length_m:2.6, width_m:2, size_source:'labeled'},
    {name:'主臥', length_m:4.4, width_m:3.4, size_source:'labeled'},
    {name:'次臥', length_m:3.8, width_m:3.4, size_source:'labeled'},
  ],
  geometry:{
    canvas:{width:1000, height:px(7.6) + 40},
    scale:{kind:'dimension', a:at(0, 0), b:at(5.6, 0), label:'5.6', unit:'m'},
    rooms:[box(1, 0, 0, 5.6, 4.2), box(2, 5.6, 0, 8.2, 2.2), box(3, 5.6, 2.2, 8.2, 4.2), box(4, 0, 4.2, 4.4, 7.6), box(5, 4.4, 4.2, 8.2, 7.6)],
    walls:[
      segment(0, 0, 5.6, 0), segment(5.6, 0, 8.2, 0), segment(8.2, 0, 8.2, 2.2), segment(8.2, 2.2, 8.2, 4.2),
      segment(8.2, 4.2, 8.2, 7.6), segment(8.2, 7.6, 4.4, 7.6), segment(4.4, 7.6, 0, 7.6), segment(0, 7.6, 0, 4.2),
      segment(0, 4.2, 0, 0), segment(5.6, 0, 5.6, 2.2), segment(5.6, 2.2, 5.6, 4.2), segment(5.6, 2.2, 8.2, 2.2),
      segment(0, 4.2, 4.4, 4.2), segment(4.4, 4.2, 5.6, 4.2), segment(5.6, 4.2, 8.2, 4.2), segment(4.4, 4.2, 4.4, 7.6),
    ],
    openings:[
      {kind:'window', wall_number:1, start:.2, end:.8}, {kind:'window', wall_number:2, start:.3, end:.7},
      {kind:'window', wall_number:4, start:.3, end:.7}, {kind:'window', wall_number:5, start:.3, end:.7},
      {kind:'window', wall_number:6, start:.76, end:.95}, {kind:'window', wall_number:7, start:.3, end:.7},
      {kind:'door', wall_number:9, start:.72, end:.92}, {kind:'door', wall_number:10, start:.3, end:.7},
      {kind:'door', wall_number:11, start:.52, end:.95}, {kind:'door', wall_number:13, start:.35, end:.55},
      {kind:'door', wall_number:14, start:.15, end:.85},
    ],
  },
});
