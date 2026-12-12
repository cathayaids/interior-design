/**
 * #236 自動導覽: the walk through a whole home, as plain numbers (no three.js), so it can be tested without a GPU.
 *
 * The camera starts just inside the front door, goes to the living room, then dining room and kitchen, each bedroom,
 * the study and the bathrooms, and comes back to just inside the door, looking into the home. A big turn out of a room
 * is made standing, the way that sees more, so the view never sweeps across the wall beside a door.
 * It walks on a 10 cm grid of spots where a body fits: inside a room, clear of every wall except through its doors, and clear of the furniture's footprints. The route is
 * the shortest walk on that grid that keeps to the middle of rooms and doorways, pulled straight and rounded off,
 * and every point of the rounded route is checked against the grid again.
 *
 * Coordinates are the home model's (metres, [x, z], see home-model.js). `obstacles` are floor footprints in the same
 * coordinates, {x0, x1, z0, z1}, for whatever stands on the floor (furniture); the 3D view measures them.
 */

const CELL = 0.1;
const BODY = 0.3;            // how far the eye stays from a wall face or a piece of furniture
export const TOUR_PAUSE = 1.3;   // seconds in each room
const SPEED = {min:0.7, max:2.0};   // metres a second while walking
const LENGTH = {target:22, min:15};    // seconds the whole tour aims at
const ORDER = {客廳:0, 餐廳:1, 廚房:2, 書房:3, 臥室:4, 衛浴:5};
const TURN_RATE = 2.4;        // radians a second: the fastest the view turns while walking
const TURN_STANDING = 1.35;   // radians: a turn bigger than this on leaving a stop is made before walking off
const TURN_EASE = 0.32;       // seconds a standing turn takes to get up to speed, and to slow to a stop
/** Seconds for a standing turn by `by` radians: TURN_EASE in, just under TURN_RATE, TURN_EASE out. */
const turnTime = by => Math.abs(by) / (TURN_RATE * 0.95) + TURN_EASE;
/** How far through a standing turn of `time` seconds the view is at f (0 to 1): even speed between the eases. */
const turnShare = (f, time) => {
  const r = Math.min(0.5, TURN_EASE / time), v = 1 / (1 - r);
  return f < r ? v * f * f / (2 * r) : f > 1 - r ? 1 - v * (1 - f) ** 2 / (2 * r) : v * (f - r / 2);
};

const inside = (polygon, x, z) => {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i], [xj, zj] = polygon[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
};
/** Distance from (x, z) to a wall drawn as a box: the line a→b, `half` its thickness either side, square ends. */
const wallDistance = (x, z, [ax, az], [bx, bz], half) => {
  const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz);
  if (!length) return Math.hypot(x - ax, z - az) - half;
  const along = ((x - ax) * dx + (z - az) * dz) / length, across = Math.abs((x - ax) * dz - (z - az) * dx) / length;
  const outside = Math.max(0, -along, along - length), aside = Math.max(0, across - half);
  return outside || aside ? Math.hypot(outside, aside) : -Math.min(half - across, along, length - along);
};
const centroid = polygon => {
  let area = 0, cx = 0, cz = 0;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i], [xj, zj] = polygon[j], f = xj * zi - xi * zj;
    area += f; cx += (xj + xi) * f; cz += (zj + zi) * f;
  }
  return area ? [cx / (3 * area), cz / (3 * area)] : polygon[0];
};
const angleTo = (from, to) => Math.atan2(to[0] - from[0], -(to[1] - from[1]));   // 0 looks towards −z (up the plan)
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = t => t * t * (3 - 2 * t);
const RAMP = 0.44;             // seconds to get up to walking speed from a stand, and to slow to a stop
/**
 * When each sample of a walk is reached: the walk goes at `speed`, slows only where the view would turn faster than
 * TURN_RATE, and never speeds up or slows down harder than one RAMP from a stand to full speed.
 */
function paceOf(yaws, length, speed) {
  const n = yaws.length - 1, ds = n ? length / n : 0, push = speed / RAMP;
  const cap = k => {   // the fastest it may go through sample k, by the turns on either side of it
    let v = speed;
    for (const j of [k - 1, k]) if (j >= 0 && j < n) { const turn = Math.abs(yaws[j + 1] - yaws[j]); if (turn > 1e-9) v = Math.min(v, TURN_RATE * ds / turn); }
    return v;
  };
  const v = Array.from({length:n + 1}, (_, k) => (k === 0 || k === n ? 0 : cap(k)));
  for (let k = 1; k <= n; k++) v[k] = Math.min(v[k], Math.sqrt(v[k - 1] ** 2 + 2 * push * ds));
  for (let k = n - 1; k >= 0; k--) v[k] = Math.min(v[k], Math.sqrt(v[k + 1] ** 2 + 2 * push * ds));
  const times = [0];
  for (let k = 0; k < n; k++) times.push(times[k] + (v[k] + v[k + 1] > 0 ? 2 * ds / (v[k] + v[k + 1]) : 0));
  return {times, speeds:v};
}

/** The solid stretches of each wall: a door or an open passage leaves a gap, a window does not. */
function solidWalls(home) {
  const gaps = new Map();
  for (const opening of home.openings ?? []) {
    if (opening.kind === 'window') continue;
    if (!gaps.has(opening.wall)) gaps.set(opening.wall, []);
    gaps.get(opening.wall).push([opening.offset - opening.width / 2, opening.offset + opening.width / 2]);
  }
  const parts = [];
  for (const wall of home.walls ?? []) {
    const length = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
    if (!(length > 0)) continue;
    const at = s => [wall.a[0] + (wall.b[0] - wall.a[0]) * s / length, wall.a[1] + (wall.b[1] - wall.a[1]) * s / length];
    let from = 0;
    for (const [start, end] of (gaps.get(wall.id) ?? []).sort((p, q) => p[0] - q[0])) {
      if (start > from) parts.push({a:at(from), b:at(start), half:(wall.thickness ?? 0.12) / 2});
      from = Math.max(from, end);
    }
    if (from < length) parts.push({a:at(from), b:at(length), half:(wall.thickness ?? 0.12) / 2});
  }
  for (const column of home.columns ?? []) {
    const p = column.polygon;
    for (let i = 0; i < p.length; i++) parts.push({a:p[i], b:p[(i + 1) % p.length], half:0});
  }
  return parts;
}

/** The grid of spots where the eye fits, with each spot's room and its distance to the nearest wall or piece. */
export function walkGrid(home, obstacles = [], body = BODY) {
  const rooms = home.rooms ?? [];
  const xs = rooms.flatMap(room => room.polygon.map(([x]) => x)), zs = rooms.flatMap(room => room.polygon.map(([, z]) => z));
  const x0 = Math.min(...xs) - CELL, z0 = Math.min(...zs) - CELL;
  const w = Math.ceil((Math.max(...xs) - x0) / CELL) + 2, h = Math.ceil((Math.max(...zs) - z0) / CELL) + 2;
  const walls = solidWalls(home);
  const room = new Int16Array(w * h).fill(-1), clear = new Float32Array(w * h), sight = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = x0 + (i + 0.5) * CELL, z = z0 + (j + 0.5) * CELL, k = j * w + i;
    const r = rooms.findIndex(candidate => inside(candidate.polygon, x, z));
    if (r < 0) continue;
    let near = Infinity;
    for (const wall of walls) near = Math.min(near, wallDistance(x, z, wall.a, wall.b, wall.half));
    sight[k] = near;
    for (const box of obstacles) {
      const dx = Math.max(box.x0 - x, 0, x - box.x1), dz = Math.max(box.z0 - z, 0, z - box.z1);
      const distance = Math.hypot(dx, dz);
      near = Math.min(near, distance);
      if (box.height >= 1.5) sight[k] = Math.min(sight[k], distance);
    }
    clear[k] = near;
    room[k] = r;
  }
  const free = k => room[k] >= 0 && clear[k] >= body;
  const at = k => [x0 + ((k % w) + 0.5) * CELL, z0 + (Math.floor(k / w) + 0.5) * CELL];
  const cell = ([x, z]) => {
    const i = Math.floor((x - x0) / CELL), j = Math.floor((z - z0) / CELL);
    return i >= 0 && j >= 0 && i < w && j < h ? j * w + i : -1;
  };
  return {w, h, room, clear, sight, free, at, cell, body};
}

/** How far the eye at p sees along yaw before a wall (or, given `room`, before leaving that room's floor). */
function depth(grid, [x, z], yaw, room = null, max = 6) {
  const dx = Math.sin(yaw), dz = -Math.cos(yaw);
  for (let s = 0.1; s < max; s += 0.1) {
    const k = grid.cell([x + dx * s, z + dz * s]);
    if (k < 0 || grid.room[k] < 0 || grid.sight[k] < 0.03 || (room !== null && grid.room[k] !== room)) return s;
  }
  return max;
}
/** How open the view along yaw is: the mean depth (up to 4 m) across most of the picture (±34°). */
function openness(grid, p, yaw, room = null) {
  let sum = 0;
  for (let o = -0.6; o <= 0.6001; o += 0.2) sum += Math.min(4, depth(grid, p, yaw + o, room));
  return sum / 7;
}

/** Every spot's walking cost from cell a (8 neighbours, dearer near walls so a walk keeps to the middle), and the way back. */
function walkFrom(grid, a) {
  const {w, h, clear, free} = grid;
  const cost = new Float64Array(w * h).fill(Infinity), from = new Int32Array(w * h).fill(-1);
  const heap = [[0, a]];
  cost[a] = 0;
  const push = item => {
    heap.push(item);
    for (let i = heap.length - 1; i > 0;) {
      const parent = (i - 1) >> 1;
      if (heap[parent][0] <= heap[i][0]) break;
      [heap[parent], heap[i]] = [heap[i], heap[parent]];
      i = parent;
    }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const steps = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  while (heap.length) {
    const [spent, k] = pop();
    if (spent > cost[k]) continue;
    const i = k % w, j = Math.floor(k / w);
    for (const [di, dj, length] of steps) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= w || nj >= h) continue;
      const n = nj * w + ni;
      if (!free(n) || (di && dj && (!free(j * w + ni) || !free(nj * w + i)))) continue;
      // Up to 0.9 m from a wall a step costs more, so the walk keeps to the middle of a room and of a doorway.
      const step = cost[k] + length * CELL * (1 + 1.5 * Math.max(0, 0.9 - clear[n]));
      if (step < cost[n]) { cost[n] = step; from[n] = k; push([step, n]); }
    }
  }
  const way = b => {
    if (!(cost[b] < Infinity)) return null;
    const cells = [b];
    while (cells[0] !== a) cells.unshift(from[cells[0]]);
    return cells.map(grid.at);
  };
  return {cost, way};
}

/** Every point of the straight line from p to q is a spot where the eye fits. */
function seesThrough(grid, p, q, margin = 0) {
  const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / (CELL / 2));
  for (let s = 0; s <= n; s++) {
    const t = n ? s / n : 0, k = grid.cell([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    if (k < 0 || !grid.free(k) || grid.clear[k] < grid.body + margin) return false;
  }
  return true;
}

/** Pull a grid walk straight between the corners it has to turn, then round each corner off (Chaikin) where it stays clear. */
function straighten(grid, cells) {
  const corners = [cells[0]];
  for (let i = 1; i < cells.length; i++) {
    if (!seesThrough(grid, corners.at(-1), cells[i], 0.02)) corners.push(cells[i - 1]);
  }
  if (corners.at(-1) !== cells.at(-1)) corners.push(cells.at(-1));
  let line = corners;
  for (let round = 0; round < 3; round++) {
    const next = [line[0]];
    for (let i = 0; i < line.length - 1; i++) {
      const p = line[i], q = line[i + 1];
      const a = [p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], b = [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75];
      if (i > 0) next.push(a);
      if (i < line.length - 2) next.push(b);
    }
    next.push(line.at(-1));
    const ok = next.every((point, i) => i === 0 || seesThrough(grid, next[i - 1], point));
    if (!ok) break;
    line = next;
  }
  return line;
}

/**
 * Where to stand in a room. In the living or dining room, the room the door opens into, or a room the tour starts in,
 * the clearest spot near the middle; elsewhere, just inside: the nearest spot (from where the walk is) that is clear
 * by the requested clearance (or as clear as that room gets), so the room is seen from its door. -1 when nothing fits or none is reachable.
 */
function standingSpot(grid, index, polygon, walk, middleOfRoom, clearance = 0.65) {
  const middle = centroid(polygon);
  let best = -1, score = -Infinity, clearest = 0;
  for (let k = 0; k < grid.room.length; k++) if (grid.room[k] === index && grid.free(k) && walk.cost[k] < Infinity) clearest = Math.max(clearest, grid.clear[k]);
  for (let k = 0; k < grid.room.length; k++) {
    if (grid.room[k] !== index || !grid.free(k) || !(walk.cost[k] < Infinity)) continue;
    const [x, z] = grid.at(k);
    const value = middleOfRoom ? Math.min(grid.clear[k], 1.2) - 0.35 * Math.hypot(x - middle[0], z - middle[1])
      : grid.clear[k] >= Math.min(clearance, clearest) - 1e-6 ? -walk.cost[k] : -Infinity;
    if (value > score) { score = value; best = k; }
  }
  return best;
}

/** The front door: one door on an outside wall (a wall with a room on one side only), preferring door.main. */
function entrance(home) {
  const walls = new Map((home.walls ?? []).map(wall => [wall.id, wall]));
  const outside = wall => wall && Boolean(wall.left) !== Boolean(wall.right);
  const doors = (home.openings ?? []).filter(opening => opening.kind === 'door' && outside(walls.get(opening.wall)));
  const opening = doors.find(door => door.door?.main) ?? doors[0];
  if (!opening) return null;
  const wall = walls.get(opening.wall);
  const length = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
  const ux = (wall.b[0] - wall.a[0]) / length, uz = (wall.b[1] - wall.a[1]) / length;
  const inward = wall.left ? [uz, -ux] : [-uz, ux];   // the room's side (left normal is (uz, −ux), see home-model.js)
  return {midpoint:[wall.a[0] + ux * opening.offset, wall.a[1] + uz * opening.offset], inward, roomId:wall.left ?? wall.right};
}

/**
 * The tour: {ok:true, start, stops, path, duration, at(t)} or {ok:false, reason}. `stops` lists each room visited in
 * order with where the eye stands; `at(t)` gives {x, z, yaw, roomId, label} for t seconds in (yaw 0 looks up the plan,
 * towards −z; positive turns to +x). `skipped` lists rooms the tour could not reach.
 */
export function planTour(home, {obstacles = [], body = BODY} = {}) {
  const rooms = home?.rooms ?? [];
  if (rooms.length === 0) return {ok:false, reason:'no-rooms'};
  const door = entrance(home);
  if (!door) return {ok:false, reason:'no-front-door'};
  const grid = walkGrid(home, obstacles, body + 0.05);   // planned with 5 cm to spare, so the rounded line keeps the full body clear
  // Step in from the door until the eye fits: that is where the tour starts, looking into the home.
  let startCell = -1;
  for (let d = body; d <= 2 && startCell < 0; d += CELL / 2) {
    const k = grid.cell([door.midpoint[0] + door.inward[0] * d, door.midpoint[1] + door.inward[1] * d]);
    if (k >= 0 && grid.free(k)) startCell = k;
  }
  if (startCell < 0) return {ok:false, reason:'door-blocked'};
  const start = grid.at(startCell);

  // The room the door opens into first, then the living room, dining room and kitchen, the bedrooms (主臥 first),
  // the study, the bathrooms; a hallway is only passed through.
  const entryIndex = rooms.findIndex(room => room.id === door.roomId);
  const rank = ({room, index}) => index === entryIndex && room.type !== '走道' ? -1 : ORDER[room.type] ?? 6;
  const ranked = rooms.map((room, index) => ({room, index})).filter(({room}) => room.type !== '走道')
    .sort((p, q) => rank(p) - rank(q) || /主/.test(q.room.name) - /主/.test(p.room.name) || p.index - q.index);
  const stops = [], skipped = [];
  let walk = walkFrom(grid, startCell), path = [start];
  const legs = [];
  const visit = (room, spot) => {
    legs.push(straighten(grid, walk.way(spot)));
    stops.push({roomId:room.id, label:room.name || room.type, at:grid.at(spot), look:centroid(room.polygon), leg:legs.length - 1});
    walk = walkFrom(grid, spot);
  };
  // The shared rooms in order, the dining room from just inside it.
  const shared = ranked.filter(entry => rank(entry) <= ORDER.餐廳), rest = ranked.filter(entry => rank(entry) > ORDER.餐廳);
  for (const {room, index} of shared) {
    const spot = standingSpot(grid, index, room.polygon, walk, room.type !== '餐廳');
    if (spot < 0) skipped.push(room.id); else visit(room, spot);
  }
  // The kitchen, then the other rooms seen from just inside their doors, in the order that walks least (every order
  // is tried up to 7 rooms, nearest next beyond that), ending back at the door.
  const spots = rest.map(({room, index}) => ({room, spot:standingSpot(grid, index, room.polygon, walk, false, room.type === '廚房' ? 0.55 : 0.65)}));
  for (const {room, spot} of spots) if (spot < 0) skipped.push(room.id);
  const reachable = spots.filter(({spot}) => spot >= 0);
  const kitchens = reachable.filter(({room}) => room.type === '廚房'), others = reachable.filter(({room}) => room.type !== '廚房');
  const walks = new Map(reachable.map(({spot}) => [spot, walkFrom(grid, spot)]));
  const cost = (a, b) => (a === null ? walk : walks.get(a)).cost[b];
  const tail = (first, list) => {
    if (list.length > 7) {
      const order = [], left = [...list];
      let here = first;
      while (left.length) {
        left.sort((p, q) => cost(here, p.spot) - cost(here, q.spot));
        here = left[0].spot;
        order.push(left.shift());
      }
      return order;
    }
    let best = null, bestCost = Infinity;
    const permute = (order, left, spent, here) => {
      if (spent >= bestCost) return;
      if (!left.length) {
        const total = spent + cost(here, startCell);
        if (total < bestCost) { bestCost = total; best = order; }
        return;
      }
      left.forEach((next, i) => permute([...order, next], left.filter((_, j) => j !== i), spent + cost(here, next.spot), next.spot));
    };
    permute([], list, 0, first);
    return best ?? list;
  };
  const kitchenFirst = tail(null, kitchens);
  const order = [...kitchenFirst, ...tail(kitchenFirst.at(-1)?.spot ?? null, others)];
  for (const {room, spot} of order) visit(room, spot);
  const lengthOf = line => line.slice(1).reduce((sum, point, i) => sum + Math.hypot(point[0] - line[i][0], point[1] - line[i][1]), 0);
  // The walk back ends 1.3 m short of the door, so the last steps do not walk into it.
  const back = walk.way(startCell);
  if (back) {
    const line = straighten(grid, back), off = p => Math.hypot(p[0] - door.midpoint[0], p[1] - door.midpoint[1]) - 1.3;
    const j = line.findIndex(p => off(p) < 0);
    if (j > 0) {
      // where the segment into 1.3 m crosses it (halved down to a centimetre)
      let lo = 0, hi = 1;
      const along = f => [line[j - 1][0] + (line[j][0] - line[j - 1][0]) * f, line[j - 1][1] + (line[j][1] - line[j - 1][1]) * f];
      while (hi - lo > 0.005) { const mid = (lo + hi) / 2; if (off(along(mid)) < 0) hi = mid; else lo = mid; }
      const cut = [...line.slice(0, j), along(lo)];
      legs.push(lengthOf(cut) > 0.5 ? cut : line);
    } else legs.push(line);
  }
  for (const leg of legs) path = path.concat(leg.slice(1));

  // Timing: turn towards the next room, walk there easing in and out, pause and pan.
  const walked = legs.reduce((sum, leg) => sum + lengthOf(leg), 0);
  const speedFor = fixed => Math.min(SPEED.max, Math.max(SPEED.min, walked / Math.max(LENGTH.target - fixed - legs.length * RAMP, LENGTH.min - fixed - legs.length * RAMP, 1)));
  const pointAlong = (line, s) => {
    for (let i = 1; i < line.length; i++) {
      const d = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
      if (s <= d || i === line.length - 1) {
        const f = d ? Math.min(1, s / d) : 0;
        return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * f, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * f];
      }
      s -= d;
    }
    return line.at(-1);
  };
  // On a walk the view leads the way 0.9 m ahead, so a corner is a smooth turn begun early, never a snap, and leans up to 0.6 rad
  // towards where the view opens (through a door, into the room) rather than at the wall beside the walk. The yaw is
  // sampled every 5 cm and unwrapped, so it never jumps a whole turn.
  const LEAD = 0.9, SAMPLE = 0.05;
  const walkYaws = (line, length, from) => {
    const yaws = [];
    let last = from, lean = 0;
    for (let n = Math.max(1, Math.ceil(length / SAMPLE)), i = 0; i <= n; i++) {
      const s = length * i / n, here = pointAlong(line, s), ahead = pointAlong(line, Math.min(length, s + LEAD));
      const way = Math.hypot(ahead[0] - here[0], ahead[1] - here[1]) > 0.02 ? angleTo(here, ahead) : last;
      if (i % 4 === 0) {
        let best = -Infinity;
        for (let o = -0.6; o <= 0.6001; o += 0.15) {
          const score = openness(grid, here, way + o) - 1.2 * Math.abs(o);
          if (score > best) { best = score; lean = o; }
        }
      }
      last = last + wrap(way + lean - last);
      yaws.push(last);
    }
    return yaws;
  };
  // In a room the view settles on its most open side (seen from where the eye stands, within that room), a little
  // off it, and pans across it (up to panLimit) while the walk pauses, towards the way the walk goes on.
  const SWEEP = 0.3;
  // On long walks start the exit turn during the pause. Keep the eased pan below TURN_RATE.
  const panLimit = speedFor(stops.length * TOUR_PAUSE) < SPEED.max ? 1.2 : (TOUR_PAUSE - TURN_EASE) * TURN_RATE * 0.95;
  const showOf = (stop, arrive) => {
    const index = stop.roomId === null ? null : rooms.findIndex(room => room.id === stop.roomId);
    let show = arrive, best = -Infinity;
    for (let c = -Math.PI; c < Math.PI; c += Math.PI / 18) {
      const score = openness(grid, stop.at, c, index) - 0.25 * Math.abs(wrap(c - arrive));
      if (score > best) { best = score; show = arrive + wrap(c - arrive); }
    }
    return show;
  };
  // A standing turn goes the way its view passes the more open side of the spot (a turn the long way round must see
  // clearly more), so it does not sweep across the wall beside a door.
  const standingTurn = (p, from, by) => {
    const other = by - Math.sign(by) * 2 * Math.PI;
    const seen = arc => {
      let sum = 0, worst = Infinity;
      for (let i = 0; i <= 24; i++) {
        const view = openness(grid, p, from + arc * i / 24);
        sum += view;
        worst = Math.min(worst, view);
      }
      return sum / 25 + Math.min(1.6, worst);
    };
    return seen(other) - 0.4 * (Math.abs(other) - Math.abs(by)) > seen(by) ? other : by;
  };
  const startYaw = angleTo(door.midpoint, start);
  const build = speed => {
  const timeline = [];
  let t = 0, yaw = startYaw;
  legs.forEach((leg, i) => {
    const length = lengthOf(leg);
    const stop = stops.find(candidate => candidate.leg === i);
    // The view turns from where it looked to the way ahead over the first metres of the walk, longer for a bigger turn,
    // so leaving a room is one smooth turn while the walk picks up speed.
    const ahead = walkYaws(leg, length, yaw);
    // A big turn (out of a room the walk came into, back the way it came) is made standing, before the first step:
    // turned while walking, the view would trail backwards and sweep across the wall beside the door.
    let turn = ahead[0] - yaw;
    if (Math.abs(turn) > TURN_STANDING) {
      // the view keeps TURN_STANDING / 2 of the turn, whichever way round, for the first steps
      const way = standingTurn(leg[0], yaw, turn), by = way - Math.sign(way) * TURN_STANDING / 2, time = turnTime(by);
      timeline.push({kind:'turn', t0:t, t1:t + time, from:yaw, to:yaw + by, at:leg[0]});
      t += time;
      yaw += by;
      // the long way round leaves the view a whole turn off the way ahead
      const whole = 2 * Math.PI * Math.round((yaw - ahead[0]) / (2 * Math.PI));
      for (let k = 0; k < ahead.length; k++) ahead[k] += whole;
      turn = ahead[0] - yaw;
    }
    const blend = Math.min(length * 0.6, 0.8 + 0.9 * Math.abs(turn));
    let yaws = ahead.map((value, k) => {
      const s = length * k / Math.max(1, ahead.length - 1);
      return value - turn * (1 - smooth(Math.min(1, blend ? s / blend : 1)));
    });
    // Coming into a room, the view turns to where the pause starts over the last metres, as it turned on leaving.
    // Back at the door the walk ends short of it, the view turned back into the home (not on the door).
    let show = null, sweep = 0, pan = 0;
    const last = !stop && i === legs.length - 1 && i > 0;
    if (stop || last) {
      const arrive = yaws.at(-1);
      show = showOf(stop ?? {roomId:null, at:leg.at(-1)}, arrive);
      const next = legs[i + 1], onward = next && next.length > 1 ? angleTo(next[0], pointAlong(next, Math.min(LEAD, lengthOf(next)))) : show;
      // a pan towards a way out behind the view takes some of the turn there, while the walk stands still
      if (stop) {
        const exit = standingTurn(stop.at, show, wrap(onward - show));
        sweep = Math.sign(exit) * Math.min(SWEEP, Math.abs(exit) / 2);
        pan = Math.sign(exit) * Math.min(panLimit, Math.abs(exit) + Math.abs(sweep));
      }
      const endTurn = show - sweep - arrive, endBlend = Math.min(length * 0.6, 0.8 + 0.9 * Math.abs(endTurn));
      yaws = yaws.map((value, k) => {
        const left = length - length * k / Math.max(1, yaws.length - 1);
        return value + endTurn * smooth(1 - Math.min(1, endBlend ? left / endBlend : 0));
      });
      if (stop) stop.yaw = show;
    }
    // Round the turns off further: each sample is the mean of the view over 1.2 m of walk around it.
    const reach = Math.round(0.6 / (length / Math.max(1, yaws.length - 1) || 1));
    const rounded = yaws.map((_, k) => {
      if (k === 0 || k === yaws.length - 1) return yaws[k];
      const r = Math.min(reach, k, yaws.length - 1 - k);
      let sum = 0;
      for (let j = k - r; j <= k + r; j++) sum += yaws[j];
      return sum / (2 * r + 1);
    });
    // No sharp turns: the walk slows where the view turns fast, and only there.
    const {times, speeds} = paceOf(rounded, length, speed);
    const duration = times.at(-1);
    timeline.push({kind:'walk', t0:t, t1:t + duration, line:leg, length, yaws:rounded, times, speeds, roomId:stop?.roomId ?? null});
    t += duration;
    yaw = rounded.at(-1);
    if (stop) {
      const turnTo = yaw + pan;
      timeline.push({kind:'pause', t0:t, t1:t + TOUR_PAUSE, from:yaw, to:turnTo, at:stop.at, roomId:stop.roomId, label:stop.label});
      stop.t = t;
      t += TOUR_PAUSE;
      yaw = turnTo;
    }
  });
  return timeline;
  };
  // The standing turns take time the walk gives back: plan once to time them, then again at the speed that keeps the
  // tour near its length (the turns do not depend on the speed).
  const standing = build(speedFor(0)).filter(step => step.kind === 'turn').reduce((sum, step) => sum + step.t1 - step.t0, 0);
  const speed = speedFor(stops.length * TOUR_PAUSE + standing);
  const timeline = build(speed);
  const duration = timeline.at(-1)?.t1 ?? 0;
  // Ease down towards the worktop or basin and back up before the next stop.
  const lowViews = timeline.filter(item => item.kind === 'pause' &&
    ['廚房', '衛浴'].includes(rooms.find(room => room.id === item.roomId)?.type));
  const roomAt = (x, z) => rooms.find(room => inside(room.polygon, x, z));
  /** The eye at t seconds. */
  function at(time) {
    const clamped = Math.max(0, Math.min(duration, time));
    const step = timeline.find(item => clamped <= item.t1) ?? timeline.at(-1);
    if (!step) return {x:start[0], z:start[1], yaw:startYaw, roomId:door.roomId, label:null};
    const f = step.t1 > step.t0 ? (clamped - step.t0) / (step.t1 - step.t0) : 1;
    let x, z, view;
    if (step.kind === 'walk') {
      const {times, speeds, yaws} = step, n = yaws.length - 1, local = clamped - step.t0;
      let lo = 0, hi = n;   // the sample interval this moment falls in
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (times[mid] <= local) lo = mid; else hi = mid; }
      const dt = times[lo + 1] - times[lo], tau = Math.max(0, Math.min(dt, local - times[lo]));
      const ds = n ? step.length / n : 0, accel = dt > 0 ? (speeds[lo + 1] - speeds[lo]) / dt : 0;
      const part = n && ds > 0 && dt > 0 ? Math.min(1, (speeds[lo] * tau + accel * tau * tau / 2) / ds) : n ? 1 : 0;
      const u = n ? Math.min(n, lo + part) : 0, k = Math.min(n - 1, Math.floor(u));
      [x, z] = pointAlong(step.line, step.length * (n ? u / n : 0));
      view = n ? yaws[k] + (yaws[k + 1] - yaws[k]) * (u - k) : yaws[0];
    } else if (step.kind === 'turn') {
      [x, z] = step.at;
      view = step.from + (step.to - step.from) * turnShare(f, step.t1 - step.t0);
    } else {
      [x, z] = step.at;
      view = step.from + (step.to - step.from) * turnShare(f, step.t1 - step.t0);
    }
    const room = roomAt(x, z);
    const tilt = lowViews.reduce((amount, item) => {
      const distance = Math.max(item.t0 - clamped, clamped - item.t1, 0);
      return Math.max(amount, smooth(Math.max(0, 1 - distance / 1.1)));
    }, 0);
    return {x, z, tilt, yaw:view, roomId:room?.id ?? null, label:step.kind === 'pause' ? step.label : null};
  }
  return {ok:true, start, startYaw, door:door.midpoint, stops, skipped, path, legs, timeline, duration, speed, grid, at};
}
