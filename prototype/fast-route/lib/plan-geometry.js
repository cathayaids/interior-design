import { checkHome, inscribedRect, SCHEMA, signedArea } from './home-model.js';

const record = properties => ({
  type:'object', additionalProperties:false, required:Object.keys(properties), properties,
});
const number = description => ({type:'number', description});
const point = record({
  x:number('由原圖左上向右，原圖長邊等於 1000'),
  z:number('由原圖左上向下，原圖長邊等於 1000'),
});

export const PLAN_GEOMETRY_SCHEMA = {
  anyOf:[
    {type:'null'},
    record({
      canvas:record({width:number('原圖寬，原圖長邊等於 1000'), height:number('原圖高，原圖長邊等於 1000')}),
      scale:record({
        kind:{type:'string', enum:['dimension', 'scale-bar']},
        a:{...point, description:'標註尺寸的第一個對應端點，可用寫著室內尺寸的房間邊界角點'},
        b:{...point, description:'標註尺寸的第二個對應端點，與 a 沿同一條有標註的邊'},
        label:{type:'string', description:'圖上用來定比例的一個實際長度數字，例如房內寫 4.0 × 3.0 可取 4.0，並用對應邊的兩端'},
        unit:{type:'string', enum:['mm', 'cm', 'm'], description:'從該標註或圖上的單位說明讀到的單位'},
      }),
      rooms:{type:'array', items:record({
        room_number:{type:['integer','null'], description:'上面 rooms 的順序，第一筆是 1。走道填 null。'},
        polygon:{type:'array', items:point},
      })},
      walls:{type:'array', items:record({a:point, b:point})},
      openings:{type:'array', items:record({
        kind:{type:'string', enum:['door', 'window', 'opening']},
        wall_number:{type:'integer', description:'walls 的順序，從 1 起算'},
        start:number('沿牆 a 到 b 的比例，範圍 0 到 1'),
        end:number('沿牆 a 到 b 的比例，範圍 0 到 1，必須大於 start'),
      })},
    }),
  ],
};

export const PLAN_GEOMETRY_PROMPT = `能看清楚同一層室內格局、牆線和圖上標註的實際尺寸或有單位的比例尺時，再另填 geometry 供屋主核對。
geometry 的 scale、rooms、walls 都用同一張原圖、同一個等比例座標，左上為 (0,0)，長邊為 1000，短邊等比例換算，不要把圖片壓成正方形，也不要為各房間另起座標。共用的角、同一直線上的邊，重用同一個 x 或 z 值。
標註尺寸可以印在房內，不一定附尺寸線。例：「客廳 4.0 × 3.0」，圖首寫「尺寸單位 m」，可用客廳 4.0 那一邊的兩個角在原圖上的座標作 scale.a、b，填 label「4.0」、unit「m」和 kind「dimension」。優先選這種可和房間邊界互相核對的標註。比例尺只有實際標明長度的刻度兩端才可用，說明文字旁的裝飾線、圖例符號、單獨的「1:100」、室內坪數或常見門寬都不能用。
rooms 依實際邊界描房間，不規則就保留轉角，沿邊界列出不重複的頂點。每個上方房名索引對應一個區域。走道也描邊界，room_number 填 null。讓同一面牆兩側的區域沿用同一組牆線座標。
walls 只描圖上看得清楚的真實牆線，一面牆不要重複。能辨認房間分界時可在 T 字交點分段，沿同一直線的共牆也可只填一段。相鄰區域沒隔間時不要加牆。牆遇明確的門窗或門洞時，仍用整段牆，另在 openings 填開口所屬的牆及起訖比例。不要從空白處、家具或房名推測門窗。
如果圖面不完整、PDF 有多頁、多樓層、比例缺失或牆線畫不準，geometry 填 null，照常把可讀的房名與尺寸整理到上面的 rooms。房間照片或無關圖片一律填 null。不要記錄地址、姓名及其他個資。`;

const MAX_ROOMS = 36;
const MAX_WALLS = 180;
const MAX_CORNERS = 16;
const MAX_SPAN_M = 25;
const WALL_THICKNESS = 0.12;
const WALL_TOLERANCE = WALL_THICKNESS / 2 + 0.08;
const JUNCTION_TOLERANCE = 0.035;
const EPSILON = 1e-5;
const STOREY_ID = 's1';

const inRange = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const bounded = (list, min, max) => Array.isArray(list) && inRange(list.length, min, max);
const subtract = ([ax, az], [bx, bz]) => [ax - bx, az - bz];
const length = ([x, z]) => Math.hypot(x, z);
const dot = ([ax, az], [bx, bz]) => ax * bx + az * bz;
const cross = ([ax, az], [bx, bz]) => ax * bz - az * bx;
const samePoint = (a, b) => length(subtract(a, b)) <= EPSILON;
const r4 = value => Math.round(value * 10_000) / 10_000;

function edgeVectors(a, b) {
  const delta = subtract(b, a);
  const span = length(delta);
  return {span, unit:delta.map(value => value / span)};
}

function bounds(points) {
  const xs = points.map(p => p[0]), zs = points.map(p => p[1]);
  return {minX:Math.min(...xs), maxX:Math.max(...xs), minZ:Math.min(...zs), maxZ:Math.max(...zs)};
}

function numericLabel(label, unit) {
  const factors = {mm:0.001, cm:0.01, m:1};
  if (typeof label !== 'string' || label.length > 16 || typeof unit !== 'string' || !Object.hasOwn(factors, unit)) return null;
  const value = label.normalize('NFKC').trim();
  const match = /^(\d+|\d{1,3}(?:,\d{3})+)(\.\d+)?\s*(mm|cm|m)?$/i.exec(value);
  if (!match || (match[3] && match[3].toLowerCase() !== unit)) return null;
  return Number(match[1].replaceAll(',', '') + (match[2] ?? '')) * factors[unit];
}

/** Decode one printed dimension or marked scale bar. The image-position coordinates also support a two-point overlay. */
function imageCalibration(canvas, rawScale) {
  const {width, height} = canvas ?? {};
  if (!inRange(width, 1, 1000) || !inRange(height, 1, 1000) || Math.max(width, height) !== 1000) return null;
  const pointInImage = p => p && inRange(p.x, 0, width) && inRange(p.z, 0, height) ? [p.x, p.z] : null;
  const {a, b, kind, label, unit} = rawScale ?? {};
  if (kind !== 'dimension' && kind !== 'scale-bar') return null;
  const start = pointInImage(a), end = pointInImage(b);
  const metres = numericLabel(label, unit);
  if (!start || !end || !inRange(metres, 0.3, MAX_SPAN_M)) return null;
  const pixels = length(subtract(end, start));
  if (pixels < 15) return null;
  const factor = metres / pixels;
  const printed = label.normalize('NFKC').trim();
  const detail = printed.toLowerCase().endsWith(unit) ? printed : printed + ' ' + unit;
  return {
    project(p) { return pointInImage(p)?.map(n => r4(n * factor)) ?? null; },
    imageBox:{width, height},
    scale:{method:kind, detail, metres, a:start, b:end},
  };
}

const knownTypes = [
  [/客廳|起居室/, '客廳'], [/餐廳|餐室/, '餐廳'], [/廚房/, '廚房'], [/臥|睡房/, '臥室'],
  [/衛|浴|廁/, '衛浴'], [/書房|辦公|工作室/, '書房'], [/儲藏|儲物|收納間/, '儲藏室'],
];

function pointOnSegment(a, b, point) {
  return Math.abs(cross(subtract(b, a), subtract(point, a))) <= EPSILON
    && dot(subtract(point, a), subtract(point, b)) <= EPSILON;
}

// The common checks catch proper edge crossings. A model-produced polygon can also double back along an edge or
// touch itself at a non-neighbouring vertex. Reject both before the room frame calculation.
function hasFold(polygon) {
  return polygon.some((a, i) => {
    const b = polygon[(i + 1) % polygon.length];
    const prev = polygon[(i + polygon.length - 1) % polygon.length];
    const delta = subtract(b, a), back = subtract(prev, a);
    if (Math.abs(cross(delta, back)) <= EPSILON && dot(delta, back) > EPSILON) return true;
    return polygon.some((point, j) => j !== i && j !== (i + 1) % polygon.length && pointOnSegment(a, b, point));
  });
}

function consistentLabeledSize(polygon, design) {
  if (!design || design.unsure || polygon.length !== 4) return true;
  const edges = polygon.map((p, i) => edgeVectors(p, polygon[(i + 1) % 4]));
  // The dimensions in the fallback room list may describe an area-equivalent rectangle for irregular rooms.
  // Compare only genuinely rectangular shapes, accounting for approximate tracing and display rounding.
  if (!edges.every((edge, i) => Math.abs(dot(edge.unit, edges[(i + 1) % 4].unit)) < 0.02)) return true;
  const read = [Number(design.len), Number(design.wid)].sort((a, b) => a - b);
  const traced = [edges[0].span, edges[1].span].sort((a, b) => a - b);
  return read.every((value, i) => Math.abs(value - traced[i]) <= Math.max(0.25, value * 0.12));
}

function roomFromGeometry(rawRoom, sourceRooms, project, corridorNumber) {
  const {room_number:roomNumber, polygon:trace} = rawRoom ?? {};
  const design = sourceRooms.get(roomNumber);
  if (roomNumber !== null && !design) return null;
  if (!bounded(trace, 3, MAX_CORNERS + 1)) return null;
  const polygon = trace.map(project);
  if (polygon.some(p => !p)) return null;
  if (samePoint(polygon[0], polygon.at(-1))) polygon.pop();
  if (!bounded(polygon, 3, MAX_CORNERS) || hasFold(polygon)) return null;
  if (signedArea(polygon) < 0) polygon.reverse();
  const id = design?.id ?? 'circulation-' + corridorNumber;
  const type = design ? knownTypes.find(([pattern]) => pattern.test(design.name))?.[1] ?? '自訂空間' : '走道';
  return {
    id, ...(design ? {roomRef:design.id} : {}), name:design?.name ?? '走道', type,
    polygon, storey:STOREY_ID, source:'plan', confidence:'derived',
  };
}

// checkHome samples overlapping room bounds every 5 cm. Bound the sum before trying candidate geometry.
function withinOverlapBudget(boxes) {
  let area = 0;
  for (const [index, first] of boxes.entries()) {
    for (const second of boxes.slice(index + 1)) {
      const w = Math.min(first.maxX, second.maxX) - Math.max(first.minX, second.minX);
      const d = Math.min(first.maxZ, second.maxZ) - Math.max(first.minZ, second.minZ);
      area += Math.max(w, 0) * Math.max(d, 0);
      if (area > 100) return false;
    }
  }
  return true;
}

function fitsFrame(room) {
  const {minX, maxX, minZ, maxZ} = bounds(room.polygon);
  const axisAligned = room.polygon.every(([x, z], i) => {
    const [nextX, nextZ] = room.polygon[(i + 1) % room.polygon.length];
    return x === nextX || z === nextZ;
  });
  // Slanted rooms use a grid search in inscribedRect. Reject large ambiguous outlines before it does that work.
  if (!axisAligned && (maxX - minX) * (maxZ - minZ) > 45) return false;
  return Boolean(inscribedRect(room.polygon));
}

function wallInterval(origin, wall, edgeA, edgeB) {
  const {span, unit} = wall;
  const edge = edgeVectors(edgeA, edgeB);
  if (edge.span <= EPSILON || Math.abs(cross(unit, edge.unit)) > 0.02) return null;
  const from = subtract(edgeA, origin), to = subtract(edgeB, origin);
  if (Math.max(Math.abs(cross(unit, from)), Math.abs(cross(unit, to))) > WALL_TOLERANCE) return null;
  const t0 = dot(unit, from), t1 = dot(unit, to);
  const lo = Math.max(0, Math.min(t0, t1)), hi = Math.min(span, Math.max(t0, t1));
  if (hi - lo <= EPSILON) return null;
  const side = t1 > t0 ? 'right' : 'left';
  return {lo, hi, side};
}

// Two approximate traces may round a shared junction differently. Combine only neighbouring cuts within a
// small tolerance and keep the ends of the recognized wall fixed.
function wallCuts(span, supports) {
  const points = [0, span, ...supports.flatMap(({lo, hi}) => [lo, hi])].sort((a, b) => a - b);
  const ranges = [];
  for (const point of points) {
    const last = ranges.at(-1);
    if (last && point - last.first <= JUNCTION_TOLERANCE) last.end = point;
    else ranges.push({first:point, end:point});
  }
  return ranges.map(({first, end}, i) =>
    i === 0 ? 0 : i === ranges.length - 1 ? span : (first + end) / 2);
}

function wallFromGeometry(rawWall, index, rooms, walls, project) {
  const a = project(rawWall?.a), b = project(rawWall?.b);
  if (!a || !b) return null;
  const wall = edgeVectors(a, b);
  if (!inRange(wall.span, 0.2, MAX_SPAN_M)) return null;
  const duplicate = walls.some(existing => {
    const overlap = wallInterval(a, wall, existing.a, existing.b);
    return overlap && overlap.hi - overlap.lo > 0.1
      && [existing.a, existing.b].every(p => Math.abs(cross(wall.unit, subtract(p, a))) < 0.03);
  });
  if (duplicate) return null;

  const supports = [];
  for (const room of rooms) {
    for (const [i, edgeA] of room.polygon.entries()) {
      const edgeB = room.polygon[(i + 1) % room.polygon.length];
      const hit = wallInterval(a, wall, edgeA, edgeB);
      if (!hit || hit.hi - hit.lo <= 0.15) continue;
      supports.push({
        ...hit,
        lo:hit.lo <= WALL_TOLERANCE ? 0 : hit.lo,
        hi:wall.span - hit.hi <= WALL_TOLERANCE ? wall.span : hit.hi,
        room:room.id,
      });
    }
  }

  const spans = [];
  const cuts = wallCuts(wall.span, supports);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const lo = cuts[i], hi = cuts[i + 1], midpoint = (lo + hi) / 2;
    const sides = {left:null, right:null};
    for (const support of supports) {
      if (midpoint < support.lo || midpoint > support.hi) continue;
      const {room, side} = support;
      if (sides[side] && sides[side] !== room) return null;
      sides[side] = room;
    }
    if ((!sides.left && !sides.right) || sides.left === sides.right) return null;
    const last = spans.at(-1);
    if (last && last.left === sides.left && last.right === sides.right) last.hi = hi;
    else spans.push({lo, hi, ...sides});
  }

  const sourceWall = 'plan-wall-' + (index + 1);
  const at = t => [a[0] + wall.unit[0] * t, a[1] + wall.unit[1] * t];
  const segments = spans.map(({lo, hi, left, right}, i) => ({
    lo, hi,
    wall:{
      id:spans.length === 1 ? sourceWall : sourceWall + '-part-' + (i + 1),
      a:lo === 0 ? a : at(lo), b:hi === wall.span ? b : at(hi),
      left, right, thickness:WALL_THICKNESS, source:'plan', confidence:'derived', sourceWall,
    },
  }));
  return {a, b, span:wall.span, segments};
}

function openingFromGeometry(raw, index, walls) {
  const {kind, wall_number:wallNumber, start, end} = raw ?? {};
  const wall = Number.isInteger(wallNumber) ? walls[wallNumber - 1] : undefined;
  if (!wall || !['door', 'window', 'opening'].includes(kind) || !inRange(start, 0, 1) || !inRange(end, 0, 1) || start >= end) return null;
  const from = start * wall.span, to = end * wall.span;
  const segment = wall.segments.find(({lo, hi}) => from >= lo - EPSILON && to <= hi + EPSILON);
  if (!segment) return null;
  const localStart = Math.max(0, from - segment.lo);
  const localEnd = Math.min(segment.hi - segment.lo, to - segment.lo);
  const width = localEnd - localStart;
  if (!inRange(width, 0.2, 8)) return null;
  return {
    id:'plan-opening-' + (index + 1), kind, wall:segment.wall.id,
    offset:(localStart + localEnd) / 2, width,
    height:kind === 'window' ? 1.2 : 2.1, sill:kind === 'window' ? 0.9 : 0, door:null,
    source:'plan', confidence:'derived',
  };
}

/**
 * Turns bounded, coherently scaled image coordinates into a HomeModel draft. sourceRooms maps one-based model
 * room numbers to the normalized response room records, including records whose labels were duplicated.
 * Returns null if scale or topology cannot be used; callers keep the room list in that case.
 * onReject receives one of no-trace, scale, rooms, walls, openings, or topology.
 */
export function homeModelFromPlan(raw, sourceRooms, onReject = () => {}) {
  const reject = reason => {
    onReject(reason);
    return null;
  };
  if (!raw) return reject('no-trace');
  const calibration = imageCalibration(raw.canvas, raw.scale);
  if (!calibration) return reject('scale');
  if (!bounded(raw.rooms, 2, MAX_ROOMS)) return reject('rooms');
  if (!bounded(raw.walls, 1, MAX_WALLS)) return reject('walls');
  if (!bounded(raw.openings, 0, MAX_WALLS)) return reject('openings');
  const {project, scale, imageBox} = calibration;
  let corridorNumber = 0;
  const rooms = raw.rooms.map(room => roomFromGeometry(room, sourceRooms, project,
    room?.room_number === null ? ++corridorNumber : corridorNumber));
  if (rooms.some(room => !room)) return reject('rooms');
  if (sourceRooms.size < 2 || rooms.length !== sourceRooms.size + corridorNumber
    || new Set(rooms.map(room => room.id)).size !== rooms.length) return reject('rooms');
  if (rooms.some((room, index) => !consistentLabeledSize(room.polygon, sourceRooms.get(raw.rooms[index].room_number)))) return reject('scale');
  const all = bounds(rooms.flatMap(room => room.polygon));
  if (Math.max(all.maxX - all.minX, all.maxZ - all.minZ) > MAX_SPAN_M) return reject('scale');
  if (!withinOverlapBudget(rooms.map(room => bounds(room.polygon)))) return reject('topology');

  const sourceWalls = [];
  for (const [index, rawWall] of raw.walls.entries()) {
    const wall = wallFromGeometry(rawWall, index, rooms, sourceWalls, project);
    if (!wall) return reject('walls');
    sourceWalls.push(wall);
  }
  const walls = sourceWalls.flatMap(({segments}) => segments.map(segment => segment.wall));
  if (!bounded(walls, 1, MAX_WALLS)) return reject('walls');
  const openings = raw.openings.map((opening, index) => openingFromGeometry(opening, index, sourceWalls));
  if (openings.some(opening => !opening)) return reject('openings');
  const home = {
    schema:SCHEMA, units:'m', north:null, status:'draft', scale, edits:[],
    source:{kind:'plan', imageBox},
    storeys:[{id:STOREY_ID, elevation:0, height:2.8}],
    rooms, walls, openings, columns:[], beams:[],
  };
  const {errors, warnings} = checkHome(home);
  if (errors.some(error => ['H3', 'H4'].includes(error.code))) return reject('openings');
  if (errors.length || rooms.some(room => !fitsFrame(room))) return reject('topology');
  home.warnings = [
    {code:'plan-review', target:null, message:'平面位置與比例由上傳圖讀取，請對照原圖確認。'},
    {code:'plan-vertical-unknown', target:null, message:'牆厚、天花高度、門窗高度與窗台暫以展示值呈現。'},
    ...warnings,
  ];
  return home;
}
