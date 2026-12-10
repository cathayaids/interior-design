// #174 B2 我聽懂的: what was heard, drawn as a designer's concept plan. The rooms of the brief are laid on the closest
// common layout (entry-presets.js, the same geometry as 選格局), with real wall thickness, shared walls, an entrance,
// door swings and windows, room names with estimated 坪, and the work spot when the owner asked for one. Sizes are
// estimates: the caption says so once. Pure functions returning an SVG string; colours come from oak.css classes.
import { layoutAnalysis, layoutById, singleRoom } from './entry-presets.js';
import { PING } from './quick-plan.js';
import { PLAN_FONT } from './plan-font.js';

const EXT = .2, INT = .1;
const r2 = n => Math.round(n * 100) / 100;
const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[char]);

const WORK = /在家工作|居家辦公|遠距|工作(?:的)?(?:位置|區|角|桌|空間)|書桌|辦公|WFH/i;
/** The owner asked for a place to work from home. */
export const wantsWorkspace = texts => texts.some(text => WORK.test(String(text ?? '')));

const KINDS = [['living', /客廳|起居/], ['dining', /餐廳|餐室/], ['kitchen', /廚/], ['bath', /衛|浴|廁/],
  ['study', /書房|工作室|辦公室/], ['bed', /臥|房間|睡房|客房|孩房|長輩房|套房/]];
const kindOf = room => KINDS.find(([, pattern]) => pattern.test(room.name ?? ''))?.[0]
  ?? KINDS.find(([, pattern]) => pattern.test(room.kind ?? ''))?.[0] ?? 'other';
const slotKind = name => kindOf({name});
const WET = new Set(['bath', 'kitchen']);

/** The common layout closest to the rooms heard: by bedrooms (a 書房 counts as one) and whether there is a 餐廳. */
export function planTemplate(rooms) {
  const kinds = rooms.map(kindOf);
  const beds = kinds.filter(kind => kind === 'bed' || kind === 'study').length;
  const living = kinds.includes('living');
  if (rooms.length === 1) return null;
  if (beds === 0) return living ? '1r1l' : 'studio';
  if (beds === 1) return living ? '1r1l' : 'studio';
  if (beds === 2) return kinds.includes('dining') ? '2r2l' : '2r1l';
  return beds === 3 ? '3r2l' : '4r+';
}

// The brief's rooms on the layout's rooms: bedrooms in order (主臥 first, a 書房 last), one room per other kind.
// A kitchen or dining room the layout has no room for joins the living room's name; other extras are listed.
function assign(layout, rooms) {
  const slots = layout.rooms.map(([name]) => ({name, kind:slotKind(name), room:null}));
  const left = rooms.map((room, index) => ({...room, k:kindOf(room), index}));
  const take = (slot, room) => { slot.room = room; left.splice(left.indexOf(room), 1); };
  const sleeping = left.filter(room => room.k === 'bed' || room.k === 'study')
    .sort((a, b) => (/主臥/.test(b.name) - /主臥/.test(a.name)) || ((a.k === 'study') - (b.k === 'study')));
  slots.filter(slot => slot.kind === 'bed').forEach((slot, index) => sleeping[index] && take(slot, sleeping[index]));
  for (const slot of slots.filter(slot => slot.kind !== 'bed')) {
    const room = left.find(room => room.k === slot.kind);
    if (room) take(slot, room);
  }
  const host = slots.find(slot => slot.kind === 'living') ?? slots[0];
  const joined = left.filter(room => room.k === 'kitchen' || room.k === 'dining' || room.k === 'living');
  const extra = left.filter(room => !joined.includes(room));
  return {slots:slots.map(slot => ({...slot, label:slot.room?.name ?? slot.name,
    k:slot.room?.k ?? slot.kind})), joined, host, extra:extra.map(room => room.name)};
}

/** A size the owner said for the room (both sides, in metres), else null. */
const said = room => room?.w > 0 && room?.d > 0 ? [Number(room.w), Number(room.d)] : null;
const onBox = (wall, box) => wall.a[0] === wall.b[0] ? [box.x0, box.x1].includes(wall.a[0]) : [box.z0, box.z1].includes(wall.a[1]);

/** The plan in metres: rooms, wall pieces (with thickness) and openings, for a whole home or one room. */
/** The brief's rooms, each with a name to show (a room without one goes by its kind). */
const named = rooms => (rooms ?? []).map(room => ({...room, name:String(room?.name || room?.kind || '空間')}));

export function conceptPlan(input, {areaPing} = {}) {
  const rooms = named(input);
  if (!rooms.length) return null;
  const id = planTemplate(rooms);
  if (!id) {
    const [room] = rooms, k = kindOf(room);
    const ping = Number(areaPing) > 0 ? Number(areaPing) : singleRoom(room.name)?.pings[1] ?? (k === 'bath' ? 2 : k === 'living' ? 8 : 4);
    const area = ping * PING, long = r2(Math.sqrt(area * 4 / 3)), short = r2(area / long);
    const box = {x0:0, z0:0, x1:long, z1:short};
    const walls = [[[0, 0], [long, 0]], [[long, 0], [long, short]], [[0, short], [long, short]], [[0, 0], [0, short]]]
      .map(([a, b]) => ({a, b, t:EXT}));
    // A 90 cm door, kept inside the wall even in a small bathroom.
    const door = .9 / long, start = Math.min(.72, .95 - door);
    return {template:'single', box, extra:[], joined:[], rooms:[{label:room.name, k, x0:0, z0:0, x1:long, z1:short, said:said(room), from:[0]}],
      walls, openings:[{wall:0, kind:'window', s:.3, e:.7}, {wall:2, kind:'door', s:start, e:start + door, entrance:true}]};
  }
  const layout = layoutById(id);
  const wanted = Number(areaPing) > 0 ? Math.min(layout.pings.at(-1) * 1.5, Math.max(layout.pings[0] * .7, Number(areaPing))) : layout.pings[1];
  const near = [...layout.pings].sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted))[0];
  const analysis = layoutAnalysis(id, near);
  const {scale} = analysis.geometry;
  const k = (scale.b.x - scale.a.x) / Number(scale.label), grow = Math.sqrt(wanted / near);
  const metre = point => [r2((point.x - 20) / k * grow), r2((point.z - 20) / k * grow)];
  const {slots, joined, host, extra} = assign(layout, rooms);
  const planned = analysis.geometry.rooms.map((room, index) => {
    const [[x0, z0], , [x1, z1]] = room.polygon.map(metre);
    const slot = slots[index];
    // `from`: the brief's rooms drawn here, by their index in `rooms`.
    const from = [slot.room?.index, ...(slot.name === host.name ? joined.map(room => room.index) : [])].filter(i => i !== undefined);
    const label = slot.name === host.name && joined.length ? [...new Set([slot.label, ...joined.map(room => room.name)])].join('・') : slot.label;
    return {label, k:slot.k, x0, z0, x1, z1, said:said(slot.room), from};
  });
  const box = {x0:0, z0:0, x1:Math.max(...planned.map(room => room.x1)), z1:Math.max(...planned.map(room => room.z1))};
  const walls = analysis.geometry.walls.map(({a, b}) => ({a:metre(a), b:metre(b)})).map(wall => ({...wall, t:onBox(wall, box) ? EXT : INT}));
  const entrance = analysis.geometry.openings.find(opening => opening.kind === 'door' && walls[opening.wall_number - 1].t === EXT);
  const openings = analysis.geometry.openings.map(opening => ({wall:opening.wall_number - 1, kind:opening.kind,
    s:opening.start, e:opening.end, entrance:opening === entrance}));
  return {template:id, box, rooms:planned, walls, openings, extra, joined:joined.map(room => room.name)};
}

// ---- geometry helpers -------------------------------------------------------------------------------------------
const along = (wall, f) => [r2(wall.a[0] + (wall.b[0] - wall.a[0]) * f), r2(wall.a[1] + (wall.b[1] - wall.a[1]) * f)];
const flat = wall => wall.a[1] === wall.b[1];
const inside = ([x, z], room) => x > room.x0 && x < room.x1 && z > room.z0 && z < room.z1;
const areaOf = room => (room.x1 - room.x0) * (room.z1 - room.z0);
const overlaps = (p, q, gap = 0) => p.x < q.x + q.w + gap && q.x < p.x + p.w + gap && p.z < q.z + q.h + gap && q.z < p.z + p.h + gap;
const rect = (x, z, w, h) => ({x:r2(x), z:r2(z), w:r2(w), h:r2(h)});
const shared = kind => kind === 'living' || kind === 'dining';

/** Each door with its hinge, swing side and leaf, plus the room it opens into and the square it sweeps. */
function doorsOf(plan) {
  return plan.openings.filter(opening => opening.kind === 'door').map(opening => {
    const wall = plan.walls[opening.wall];
    const p = along(wall, opening.s), q = along(wall, opening.e), mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const normal = flat(wall) ? [0, 1] : [1, 0];
    const sides = [1, -1].map(sign => ({sign, room:plan.rooms.find(room => inside([mid[0] + normal[0] * sign * .3, mid[1] + normal[1] * sign * .3], room))}));
    const rooms = sides.filter(side => side.room);
    const into = opening.entrance ? rooms[0]
      : rooms.find(side => !shared(side.room.k) && rooms.some(other => other !== side && shared(other.room.k)))
        ?? [...rooms].sort((a, b) => areaOf(a.room) - areaOf(b.room))[0];
    const sign = into?.sign ?? 1;
    // Hinge at the jamb nearer the wall's end, so the door folds back against the corner.
    const fromA = Math.min(opening.s, opening.e), fromB = 1 - Math.max(opening.s, opening.e);
    const [hinge, other] = fromA <= fromB ? [p, q] : [q, p];
    const width = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const leaf = [r2(hinge[0] + normal[0] * sign * width), r2(hinge[1] + normal[1] * sign * width)];
    const xs = [hinge[0], other[0], leaf[0]], zs = [hinge[1], other[1], leaf[1]];
    const sweep = rect(Math.min(...xs), Math.min(...zs), Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
    // The other side keeps a clear landing in front of the door.
    const back = [-normal[0] * sign * .6, -normal[1] * sign * .6];
    const landing = rect(Math.min(p[0], q[0], p[0] + back[0]), Math.min(p[1], q[1], p[1] + back[1]),
      Math.abs(q[0] - p[0]) || .6, Math.abs(q[1] - p[1]) || .6);
    return {opening, wall, hinge, other, leaf, width, normal, sign, into:into?.room, mid, sweep, landing};
  });
}

/** The room's floor inside its walls. */
function innerOf(room, box) {
  const half = (value, edge) => (value === edge ? EXT : INT) / 2;
  return {x0:room.x0 + half(room.x0, box.x0), z0:room.z0 + half(room.z0, box.z0), x1:room.x1 - half(room.x1, box.x1), z1:room.z1 - half(room.z1, box.z1)};
}

/** The windows of a room: the side each is on and its span along that side. */
function windowsOf(plan, room) {
  return plan.openings.filter(opening => opening.kind === 'window').flatMap(opening => {
    const wall = plan.walls[opening.wall], p = along(wall, opening.s), q = along(wall, opening.e);
    const onRoom = flat(wall) ? (p[1] === room.z0 || p[1] === room.z1) && Math.min(p[0], q[0]) >= room.x0 - .01 && Math.max(p[0], q[0]) <= room.x1 + .01
      : (p[0] === room.x0 || p[0] === room.x1) && Math.min(p[1], q[1]) >= room.z0 - .01 && Math.max(p[1], q[1]) <= room.z1 + .01;
    if (!onRoom) return [];
    const side = flat(wall) ? (p[1] === room.z0 ? 'top' : 'bottom') : (p[0] === room.x0 ? 'left' : 'right'), axis = flat(wall) ? 0 : 1;
    return [{side, lo:Math.min(p[axis], q[axis]), hi:Math.max(p[axis], q[axis])}];
  });
}

/**
 * A piece `w` wide along a wall and `d` deep, against any side of the room's floor and clear of `blocked`, where
 * `score(rect, side)` is lowest. Null when it fits nowhere.
 */
function place(inner, w, d, blocked, score) {
  let best = null;
  for (const side of ['top', 'right', 'bottom', 'left']) {
    const horizontal = side === 'top' || side === 'bottom';
    const [lo, hi] = horizontal ? [inner.x0, inner.x1 - w] : [inner.z0, inner.z1 - w];
    if (hi < lo - 1e-6 || (horizontal ? inner.z1 - inner.z0 : inner.x1 - inner.x0) < d) continue;
    for (let at = lo; at <= hi + 1e-6; at += .05) {
      const candidate = horizontal ? rect(at, side === 'top' ? inner.z0 : inner.z1 - d, w, d) : rect(side === 'left' ? inner.x0 : inner.x1 - d, at, d, w);
      if (blocked.some(other => overlaps(candidate, other, .05))) continue;
      const value = score(candidate, side);
      if (!best || value < best.value) best = {value, ...candidate, side};
    }
  }
  return best;
}
const centreOf = r => [r.x + r.w / 2, r.z + r.h / 2];
const distance = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
/** A piece in front of `base` (the side it stands against), `d` further into the room. */
const inFront = (base, w, d, offset = 0) => base.side === 'top' ? rect(base.x + (base.w - w) / 2, base.z + base.h + offset, w, d)
  : base.side === 'bottom' ? rect(base.x + (base.w - w) / 2, base.z - offset - d, w, d)
  : base.side === 'left' ? rect(base.x + base.w + offset, base.z + (base.h - d) / 2, w, d)
  : rect(base.x - offset - w, base.z + (base.h - d) / 2, w, d);
/** Rotate a w×d footprint for a piece standing against a left or right wall. */
const turned = (side, w, d) => side === 'left' || side === 'right' ? [d, w] : [w, d];

// ---- work spot ----------------------------------------------------------------------------------------------------
/**
 * The work desk (1.2 × 0.6 m and a chair): in the study if there is one, else in the living room; under a window if
 * one has room, and away from the entrance.
 */
function workSpot(plan, doors) {
  const room = plan.rooms.find(room => room.k === 'study') ?? plan.rooms.find(room => room.k === 'living') ?? plan.rooms[0];
  if (WET.has(room.k)) return null;
  const inner = innerOf(room, plan.box), blocked = doors.flatMap(door => [door.sweep, door.landing]);
  const windows = windowsOf(plan, room);
  const entrance = doors.find(door => door.opening.entrance);
  const near = entrance && inside(entrance.mid, {x0:room.x0 - .3, z0:room.z0 - .3, x1:room.x1 + .3, z1:room.z1 + .3});
  const daylight = (r, side) => Math.max(0, ...windows.filter(w => w.side === side).map(w => {
    const [lo, hi] = side === 'top' || side === 'bottom' ? [r.x, r.x + r.w] : [r.z, r.z + r.h];
    return Math.min(hi, w.hi) - Math.max(lo, w.lo);
  }));
  const desk = place(inner, 1.2, .6, blocked, (r, side) => -daylight(r, side) * 10 - (near ? distance(centreOf(r), entrance.mid) : 0));
  if (!desk) return null;
  const [cw, ch] = turned(desk.side, .45, .45);
  // The chair is pulled in: its front edge tucks under the desk.
  return {room, desk, chair:inFront(desk, cw, ch, -.12)};
}

/** The plan turned a quarter turn (clockwise), so a wide home stands upright on a narrow phone. */
function upright(plan) {
  const h = plan.box.z1, turn = ([x, z]) => [r2(h - z), x];
  return {...plan, box:{x0:0, z0:0, x1:h, z1:plan.box.x1},
    rooms:plan.rooms.map(room => ({...room, x0:r2(h - room.z1), x1:r2(h - room.z0), z0:room.x0, z1:room.x1})),
    walls:plan.walls.map(wall => ({...wall, a:turn(wall.a), b:turn(wall.b)}))};
}

// ---- drawing ----------------------------------------------------------------------------------------------------
const n = value => String(r2(value));
/** A font size, rounded up to a thousandth so it never shows smaller than its floor. */
const em = value => String(Math.ceil(value * 1000 - 1e-6) / 1000);
const rectSvg = (r, cls, extra = '') => `<rect class="${cls}" x="${n(r.x)}" y="${n(r.z)}" width="${n(r.w)}" height="${n(r.h)}"${extra}/>`;
const line = (a, b, cls) => `<line class="${cls}" x1="${n(a[0])}" y1="${n(a[1])}" x2="${n(b[0])}" y2="${n(b[1])}"/>`;

function wallsSvg(plan) {
  const parts = [];
  plan.walls.forEach((wall, index) => {
    const horizontal = flat(wall), axis = horizontal ? 0 : 1;
    const lo = Math.min(wall.a[axis], wall.b[axis]), hi = Math.max(wall.a[axis], wall.b[axis]);
    const gaps = plan.openings.filter(opening => opening.wall === index)
      .map(opening => [along(wall, opening.s)[axis], along(wall, opening.e)[axis]].sort((p, q) => p - q)).sort((p, q) => p[0] - q[0]);
    let from = lo;
    const pieces = [];
    for (const [g0, g1] of gaps) { if (g0 > from) pieces.push([from, g0]); from = Math.max(from, g1); }
    if (from < hi) pieces.push([from, hi]);
    for (const [p, q] of pieces) {
      const start = p === lo ? p - wall.t / 2 : p, end = q === hi ? q + wall.t / 2 : q, across = wall.a[1 - axis] - wall.t / 2;
      parts.push(horizontal ? rectSvg(rect(start, across, end - start, wall.t), 'cp-wall') : rectSvg(rect(across, start, wall.t, end - start), 'cp-wall'));
    }
  });
  return parts.join('');
}

function windowsSvg(plan) {
  return plan.openings.filter(opening => opening.kind === 'window').map(opening => {
    const wall = plan.walls[opening.wall], p = along(wall, opening.s), q = along(wall, opening.e), t = wall.t;
    const frame = flat(wall) ? rect(Math.min(p[0], q[0]), p[1] - t / 2, Math.abs(q[0] - p[0]), t) : rect(p[0] - t / 2, Math.min(p[1], q[1]), t, Math.abs(q[1] - p[1]));
    return rectSvg(frame, 'cp-window') + line(p, q, 'cp-glass');
  }).join('');
}

function doorsSvg(doors) {
  return doors.map(door => {
    const u = [door.leaf[0] - door.hinge[0], door.leaf[1] - door.hinge[1]], v = [door.other[0] - door.hinge[0], door.other[1] - door.hinge[1]];
    const sweep = u[0] * v[1] - u[1] * v[0] > 0 ? 1 : 0, w = n(door.width);
    return line(door.hinge, door.leaf, 'cp-leaf')
      + `<path class="cp-swing" d="M${n(door.leaf[0])} ${n(door.leaf[1])}A${w} ${w} 0 0 ${sweep} ${n(door.other[0])} ${n(door.other[1])}"/>`;
  }).join('');
}

function entranceSvg(door, fs, font = fs * .85) {
  if (!door) return '';
  const out = [-door.normal[0] * door.sign, -door.normal[1] * door.sign], t = door.wall.t;
  const tip = [door.mid[0] + out[0] * (t / 2 + .12), door.mid[1] + out[1] * (t / 2 + .12)];
  const tail = [door.mid[0] + out[0] * (t / 2 + .5), door.mid[1] + out[1] * (t / 2 + .5)];
  const side = [out[1] * .1, -out[0] * .1];
  const head = [tip[0] + out[0] * .16 + side[0], tip[1] + out[1] * .16 + side[1]], head2 = [tip[0] + out[0] * .16 - side[0], tip[1] + out[1] * .16 - side[1]];
  const label = [door.mid[0] + out[0] * (t / 2 + .5 + fs * 1.1), door.mid[1] + out[1] * (t / 2 + .5 + fs * 1.1)];
  return line(tail, tip, 'cp-arrow') + `<path class="cp-arrow-head" d="M${n(tip[0])} ${n(tip[1])}L${n(head[0])} ${n(head[1])}L${n(head2[0])} ${n(head2[1])}Z"/>`
    + `<text class="cp-entry" x="${n(label[0])}" y="${n(label[1])}" font-size="${em(font)}" text-anchor="middle" dominant-baseline="central">入口</text>`;
}

/**
 * Two blocks of `step` metres with 0, step and 2·step 公尺 under them. The digits hang a third of their size below the
 * bar (their tops about .72 em above the baseline) and each is centred under its mark, so neighbours keep at least
 * half a block apart; a font so large that they would not (a very large home) doubles the step.
 */
function scaleBarSvg(x, z, fs, font = fs * .58) {
  const step = 1 - .6 * font < .5 ? 2 : 1;
  const blocks = [0, 1].map(i => rectSvg(rect(x + i * step, z, step, .08), i ? 'cp-scale cp-scale-blank' : 'cp-scale')).join('');
  const label = (value, at, anchor = 'middle') => `<text class="cp-dim-text" x="${n(at)}" y="${n(z + .08 + font * 1.05)}" font-size="${em(font)}" text-anchor="${anchor}">${value}</text>`;
  return `<g class="cp-scalebar">${blocks}${label('0', x)}${label(String(step), x + step)}${label(2 * step + ' 公尺', x + 2 * step - .3 * font, 'start')}</g>`;
}

/** About how many em a label takes: CJK characters are one em, digits and dots about half, spaces a third. */
const ems = text => [...text].reduce((sum, char) => sum + (/[\u3000-\u9fff\uff00-\uffef]/.test(char) ? 1 : char === ' ' ? .35 : .6), 0);
const AREA = .82;
/** A label spot clear of what is drawn beats one that touches it; then the lower score (covered box, size, distance). */
const better = (p, q) => (p.touched > 0) !== (q.touched > 0) ? q.touched > 0 : p.value < q.value;
/** The second line of a room's label: the size the owner said, else the 坪 the plan estimates (to half a 坪). */
const sizeText = room => {
  if (room.said) return room.said.join(' × ') + ' 公尺';
  const ping = Math.round(areaOf(room) / PING * 2) / 2;
  return '約 ' + (ping < 1 ? '1' : String(ping)) + ' 坪';
};

/** The work desk seen from above: the chair (seat and back) tucked under the desk, a laptop on the desk. */
function deskSvg({desk, chair}) {
  const {side} = desk, back = .08;
  const backRest = side === 'top' ? rect(chair.x, chair.z + chair.h - back, chair.w, back) : side === 'bottom' ? rect(chair.x, chair.z, chair.w, back)
    : side === 'left' ? rect(chair.x + chair.w - back, chair.z, back, chair.h) : rect(chair.x, chair.z, back, chair.h);
  const [lw, lh] = turned(side, .34, .24);
  const toward = .1;
  const [cx, cz] = centreOf(desk);
  const laptop = rect(cx - lw / 2 + (side === 'left' ? toward : side === 'right' ? -toward : 0),
    cz - lh / 2 + (side === 'top' ? toward : side === 'bottom' ? -toward : 0), lw, lh);
  return `<g class="cp-desk">${rectSvg(chair, 'cp-furn', ' rx=".08"')}${rectSvg(backRest, 'cp-furn', ' rx=".03"')}`
    + `${rectSvg(desk, 'cp-furn')}${rectSvg(laptop, 'cp-furn cp-fine', ' rx=".02"')}</g>`;
}

/**
 * The plan's width on screen in the narrowest column of each drawing (oak.css takes the panel's and the figure's
 * padding off): PHONE_PLAN_PX on a 320 px phone, and on tablets up to 1023 px, whose plan column is as narrow;
 * DESK_PLAN_PX in the desktop column at 1024 px. PHONE_TEXT_PX and DESK_TEXT_PX are the smallest text each may show
 * there (the aesthetic bar: ≥ 11 px; the desktop margin is thin so every 坪 there still fits).
 */
export const PHONE_PLAN_PX = 248, DESK_PLAN_PX = 422, PHONE_TEXT_PX = 11.5, DESK_TEXT_PX = 11.05;

/**
 * The concept plan as an SVG string: walls, doors and windows over light floors by use (wet rooms tiled), room names
 * with estimated 坪, the entrance, and with `work` the desk and chair on a marked 工作區.
 * No text is smaller than DESK_TEXT_PX when the plan is DESK_PLAN_PX wide, or with `phone` PHONE_TEXT_PX at PHONE_PLAN_PX, where
 * a wide home also turns upright; a 坪 line that cannot fit at that size is left out (the screen-reader list keeps it).
 */
export function conceptPlanSvg(rooms, {areaPing, work = false, phone = false} = {}) {
  let plan = conceptPlan(rooms, {areaPing});
  if (!plan) return '';
  if (phone && plan.box.x1 > plan.box.z1 * 1.1) plan = upright(plan);
  const {box} = plan, span = Math.max(box.x1, box.z1);
  let fs = Math.min(.6, Math.max(.2, (span + 2) / 23));
  const doors = doorsOf(plan);
  const entrance = doors.find(door => door.opening.entrance);
  const spot = work ? workSpot(plan, doors) : null;
  const entranceSide = entrance ? (flat(entrance.wall) ? (entrance.mid[1] <= box.z0 ? 'top' : 'bottom') : (entrance.mid[0] <= box.x0 ? 'left' : 'right')) : null;
  const frame = fs => {
    const pad = {top:.45, right:.45, bottom:.45, left:.45};
    if (entranceSide) pad[entranceSide] += .55 + fs * 1.6;
    pad.bottom += .45 + fs;
    return [box.x0 - EXT / 2 - pad.left, box.z0 - EXT / 2 - pad.top, box.x1 - box.x0 + EXT + pad.left + pad.right, box.z1 - box.z0 + EXT + pad.top + pad.bottom];
  };
  // `floor`: the smallest text, in metres: PHONE_TEXT_PX on screen in the narrowest column. The frame grows with the
  // text, so settle the two together.
  let floor = 0;
  for (let i = 0; i < 4; i++) { floor = (phone ? PHONE_TEXT_PX / PHONE_PLAN_PX : DESK_TEXT_PX / DESK_PLAN_PX) * frame(fs)[2]; fs = Math.max(fs, floor); }
  const text = size => Math.max(size, floor);
  const vb = frame(fs);
  const floors = plan.rooms.map(room => rectSvg(rect(room.x0, room.z0, room.x1 - room.x0, room.z1 - room.z0), 'cp-floor cp-floor-' + (WET.has(room.k) ? 'wet' : 'dry'))).join('');
  const tiles = plan.rooms.filter(room => WET.has(room.k)).map(room => {
    const lines = [];
    for (let x = room.x0 + .3; x < room.x1 - .05; x += .3) lines.push(line([x, room.z0], [x, room.z1], 'cp-tile'));
    for (let z = room.z0 + .3; z < room.z1 - .05; z += .3) lines.push(line([room.x0, z], [room.x1, z], 'cp-tile'));
    return lines.join('');
  }).join('');
  let zone = '', workLabel = '', workBox = null;
  if (spot) {
    const {desk: d, chair: c} = spot, horizontal = d.side === 'top' || d.side === 'bottom';
    const x0 = Math.min(d.x, c.x), z0 = Math.min(d.z, c.z);
    zone = rectSvg(rect(x0 - .15, z0 - .15, Math.max(d.x + d.w, c.x + c.w) - x0 + .3, Math.max(d.z + d.h, c.z + c.h) - z0 + .3), 'cp-zone', ' rx=".1"');
    // The work label sits beside the chair, inside the room.
    const lx = horizontal ? d.x + d.w / 2 : d.side === 'left' ? c.x + c.w + .3 : c.x - .3;
    const lz = horizontal ? (d.side === 'top' ? c.z + c.h + .15 + fs * .6 : c.z - .15 - fs * .5) : d.z + d.h / 2;
    const wf = text(fs * .78);
    workLabel = `<text class="cp-work" x="${n(lx)}" y="${n(lz)}" font-size="${em(wf)}" text-anchor="${horizontal ? 'middle' : d.side === 'left' ? 'start' : 'end'}" dominant-baseline="central">工作區</text>`;
    const lw = wf * 3 + .1, lh = wf * 1.15;
    workBox = rect(horizontal ? lx - lw / 2 : d.side === 'left' ? lx : lx - lw, lz - lh / 2, lw, lh);
  }
  // Each room's name and 坪 go on clear floor: the free spot nearest the room's centre, a margin inside the walls. When
  // the room is too narrow, or the label would cover a door swing or the desk, the 坪 drops its 約 (the caption already
  // says sizes are estimates) and the text shrinks until it is clear, but not below 70% (nor below `floor`). If it still
  // is not clear (#186: a small bathroom behind its door), the 坪 line is left out before a label may touch a swing.
  const taken = [...(spot ? [spot.desk, spot.chair, workBox] : []), ...doors.map(door => ({...door.sweep, hinge:door.hinge, radius:door.width}))];
  // How much of a label box lies on something drawn: the box a door sweeps, the desk. `touched` counts only what the
  // eye sees: for a door, the quarter circle of its swing (the corner past the arc is free floor).
  const overlap = (label, other) => {
    const x0 = Math.max(label.x, other.x), x1 = Math.min(label.x + label.w, other.x + other.w);
    const z0 = Math.max(label.z, other.z), z1 = Math.min(label.z + label.h, other.z + other.h);
    return x1 > x0 && z1 > z0 ? {x0, x1, z0, z1, area:(x1 - x0) * (z1 - z0)} : null;
  };
  const onSwing = (part, other) => !other.hinge || distance(other.hinge,
    [Math.min(Math.max(other.hinge[0], part.x0), part.x1), Math.min(Math.max(other.hinge[1], part.z0), part.z1)]) < other.radius;
  const clashes = label => taken.reduce(([covered, touched], other) => {
    const part = overlap(label, other);
    return part ? [covered + part.area, touched + (onSwing(part, other) ? part.area : 0)] : [covered, touched];
  }, [0, 0]);
  const labels = plan.rooms.map(room => {
    const inner = innerOf(room, box), margin = .1, centre = [(inner.x0 + inner.x1) / 2, (inner.z0 + inner.z1) / 2];
    const roomWidth = inner.x1 - inner.x0 - margin * 2;
    // The label box at a name size: the 坪 line is AREA of it, and never below `floor`. `tight`: a name alone, with no
    // room kept for a second line.
    const measure = (area, size, tight) => {
      const small = area ? text(size * AREA) : 0;
      return {small, wide:Math.max(ems(room.label) * size, ems(area) * small), extra:area ? small - size * AREA : tight ? -size * AREA : 0};
    };
    const bestAt = (area, size, tight) => {
      const {small, wide, extra} = measure(area, size, tight), tall = size * 2.2 + extra;
      let found = {area, size, small, x:centre[0], z:centre[1], covered:Infinity, touched:Infinity, value:Infinity};
      for (let x = inner.x0 + margin + wide / 2; x <= inner.x1 - margin - wide / 2 + 1e-6; x += .05) {
        // `z` is the label's middle; the name's glyphs reach 1.2 em above it (1 em over its baseline at z − .2 em).
        for (let z = inner.z0 + margin + size * 1.2; z <= inner.z1 - margin - tall + size * 1.1 + 1e-6; z += .05) {
          const label = rect(x - wide / 2 - .05, z - size * 1.2 - .05, wide + .1, tall + size * .1 + .1);
          const [covered, touched] = clashes(label);
          const value = covered * 100 + (fs - size) * 10 + distance([x, z], centre);
          if (better({touched, value}, found)) found = {area, size, small, x, z, covered, touched, value};
        }
      }
      return found;
    };
    // The largest size that fits the room's width; smaller only while the label still covers a door swing or the desk.
    const spotFor = (area, tight = false) => {
      const lo = text(fs * .7);
      let size = Math.min(fs, roomWidth / Math.max(ems(room.label), ems(area) * AREA));
      if (measure(area, size).wide > roomWidth) size = Math.min(fs, roomWidth / ems(room.label));
      size = Math.max(lo, size);
      let best = bestAt(area, size, tight);
      for (let next = size - .02; best.touched > 0 && next >= lo - 1e-6; next -= .02) {
        const tried = bestAt(area, next, tight);
        if (tried.touched < best.touched) best = tried;
      }
      return {...best, fits:measure(area, best.size).wide <= roomWidth + 1e-6};
    };
    const wet = WET.has(room.k) ? ' cp-on-wet' : '';
    // A room of the layout the owner did not mention keeps its usual name, muted and without a size.
    if (!room.from.length) {
      const {size, x:cx, z:cz} = spotFor('');
      return `<text class="cp-name cp-unheard${wet}" x="${n(cx)}" y="${n(cz + size * .35)}" font-size="${em(size)}" text-anchor="middle">${escape(room.label)}</text>`;
    }
    const full = spotFor(sizeText(room)), fitsFull = full.size === fs && full.covered === 0;
    const compact = fitsFull ? full : spotFor(sizeText(room).replace('約 ', ''));
    let chosen = fitsFull || !better(compact, full) ? full : compact;
    if (chosen.touched > 0 || !chosen.fits) {
      const bare = spotFor('', true);
      if (bare.touched < chosen.touched || (!chosen.fits && bare.touched <= chosen.touched)) chosen = bare;
    }
    const {area, size, small, x:cx, z:cz} = chosen;
    const name = `<text class="cp-name${wet}" x="${n(cx)}" y="${n(cz - size * .2)}" font-size="${em(size)}" text-anchor="middle">${escape(room.label)}</text>`;
    return name + (area ? `<text class="cp-area${wet}" x="${n(cx)}" y="${n(cz + size * .9 + (small - size * AREA))}" font-size="${em(small)}" text-anchor="middle">${area}</text>` : '');
  }).join('');
  const aria = '示意平面圖' + (spot ? '，含工作區' : '') + '。尺寸為估算。';
  return `<svg class="concept-plan" viewBox="${vb.map(n).join(' ')}" role="img" aria-label="${escape(aria)}" font-family="${PLAN_FONT}" preserveAspectRatio="xMidYMid meet">`
    + `<g class="cp-floors">${floors}${tiles}${zone}</g>${spot ? deskSvg(spot) : ''}`
    + `<g class="cp-walls">${wallsSvg(plan)}</g>` + windowsSvg(plan) + doorsSvg(doors) + entranceSvg(entrance, fs, text(fs * .85))
    + scaleBarSvg(box.x0, box.z1 + EXT / 2 + .3 + (entranceSide === 'bottom' ? .55 + fs * 1.6 : 0), fs, text(fs * .58))
    + `<g class="cp-labels">${labels}${workLabel}</g></svg>`;
}

/** The one line under the plan: sizes are estimates, and any room the layout has no place for yet. */
export function conceptPlanNote(rooms) {
  const plan = conceptPlan(rooms);
  const extra = plan?.extra ?? [];
  return '尺寸依常見格局估算，看到初稿後可以改。' + (extra.length ? '另有' + extra.join('、') + '，初稿再排。' : '');
}

/**
 * The brief's rooms in its order, each with the size line the plan shows for it: what screen readers get in place of
 * the drawing. A room drawn together with another says so; a room the layout has no place for waits for the draft.
 */
export function conceptPlanRooms(rooms, {areaPing} = {}) {
  const plan = conceptPlan(rooms, {areaPing});
  return named(rooms).map((room, index) => {
    const drawn = plan?.rooms.find(planned => planned.from.includes(index));
    return {name:room.name, size:!drawn ? '初稿再排' : drawn.from.length > 1 ? drawn.label + ' ' + sizeText(drawn) : sizeText(drawn)};
  });
}
