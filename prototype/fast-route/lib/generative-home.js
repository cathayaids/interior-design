// Compile model-proposed rectangles into the same geometry used by the plan, 3D and saved drafts.
// The proposal cannot declare its own requirements, measurements or source of truth.
import { checkHome, fixedHomePlan, SCHEMA, usableHomePlan } from './home-model.js';
import { KINDS } from './home.js';
import { LIMITS } from './layout.js';
import { buildPartitions } from './whole-home-brief.js';

export const GENERATIVE_ROOM_KINDS = Object.freeze([...KINDS, '儲藏室', '走道']);
const inRange = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
const list = (v, min, max) => Array.isArray(v) && inRange(v.length, min, max);
const label = v => typeof v === 'string' && v.trim().length > 0 && v.length <= 200;
const validId = v => typeof v === 'string' && /^[\p{L}\p{N}_-]{1,100}$/u.test(v);
const knownRoom = room => validId(room?.id) && label(room.name) && GENERATIVE_ROOM_KINDS.includes(room.kind);
const reject = (code, message) => ({ok:false, code, message});
const mm = value => Math.round(value * 1000);
const onGrid = value => Math.abs(value * 1000 - mm(value)) < 1e-7;
const pair = (a, b) => JSON.stringify([a, b].sort());
const dimensions = ['w', 'd', 'h'];

export function generativeDimensionLimits(field, kind) {
  if (field === 'h') return LIMITS.h;
  if (kind === '走道') return [0.8, 60];
  if (kind === '衛浴' || kind === '儲藏室') return [1, 60];
  return LIMITS[field];
}

// Form controls store decimal numbers as strings. A supplied but invalid hard dimension must fail closed.
function hardSize(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') return value;
  return typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : NaN;
}

function compileRooms(proposed, requested, allowCorridor) {
  if (!list(requested, 1, 36) || !list(proposed, 1, 36)) return reject('rooms', '請確認這次要設計的房間。');
  const expected = new Map();
  for (const room of requested) {
    if (!knownRoom(room) || expected.has(room.id)) return reject('rooms', '已確認清單有重複編號或不支援的房型。');
    expected.set(room.id, room);
  }
  if (requested.every(room => room.kind === '走道')) return reject('rooms', '整戶至少需要一個可設計的房間。');
  const seen = new Set(), rooms = [];
  let canAddCorridor = allowCorridor && requested.length > 1 && !requested.some(room => room.kind === '走道');
  for (const r of proposed) {
    if (!knownRoom(r) || seen.has(r.id)) return reject('rooms', '提案包含重複編號或不支援的房型。');
    seen.add(r.id);
    const spec = expected.get(r.id);
    if (spec) {
      if (r.kind !== spec.kind) return reject('rooms', spec.name + '的房型與確認清單不符。');
    } else {
      if (r.kind !== '走道' || !canAddCorridor) return reject('rooms', '提案新增了未確認的房間。');
      canAddCorridor = false;
    }
    if (![r.x, r.z].every(v => inRange(v, -60, 2000) && onGrid(v))) return reject('geometry', '房間座標須為以公尺表示的有效數字，最多三位小數。');
    const provenance = {};
    for (const field of dimensions) {
      if (!inRange(r[field], ...generativeDimensionLimits(field, r.kind)) || !onGrid(r[field])) return reject('geometry', r.name + '的尺寸超出支援範圍。');
      const required = hardSize(spec?.[field]);
      if (required !== null && required !== r[field]) return reject('dimension', (spec?.name ?? r.name) + '的尺寸與已確認值不符（' + field + '）。');
      provenance[field] = required === null ? 'estimated' : 'stated';
    }
    const x1 = (mm(r.x) + mm(r.w)) / 1000, z1 = (mm(r.z) + mm(r.d)) / 1000;
    const x = mm(r.x) / 1000, z = mm(r.z) / 1000;
    const polygon = [[x,z], [x1,z], [x1,z1], [x,z1]];
    for (const room of rooms) {
      const [a,,b] = room.polygon;
      if (x < b[0] && x1 > a[0] && z < b[1] && z1 > a[1]) return reject('overlap', r.name + '與' + room.name + '的範圍重疊。');
    }
    rooms.push({id:r.id, name:spec?.name ?? '走道', type:r.kind, storey:'s1', polygon, ceiling:r.h,
      dimensions:provenance, confidence:'estimated', source:'brief'});
  }
  if (requested.some(room => !seen.has(room.id))) return reject('rooms', '提案缺少已確認的房間。');
  return {ok:true, rooms};
}

/** A confirmed opening type can be drawn at a proposed position. It is still pending survey. */
function applyOpeningTypes(requested, walls, rooms) {
  const openings = [], warnings = [];
  const ceiling = new Map(rooms.map(room => [room.id, room.ceiling]));
  for (const room of requested) {
    if (!['半窗','落地窗','開放通道'].includes(room.window)) continue;
    const candidates = walls.filter(wall => (wall.left === room.id && !wall.right) || (wall.right === room.id && !wall.left))
      .map(wall => ({wall, length:Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1])}))
      .sort((a,b) => b.length - a.length || a.wall.a[1] - b.wall.a[1]);
    const edge = candidates[0];
    if (!edge || edge.length < 1.2) return reject('window', room.name + '沒有適合容納指定開口的外牆。');
    const sill = room.window === '半窗' ? .95 : 0;
    openings.push({id:'ai-exterior-' + room.id, kind:room.window === '開放通道' ? 'opening' : 'window', wall:edge.wall.id,
      offset:edge.length / 2, width:Math.min(2.4, edge.length * .7), sill,
      height:Math.min(2.2, ceiling.get(room.id) - .15) - sill, door:null, source:'brief', confidence:'estimated'});
    warnings.push({code:'estimated-opening', target:room.id, message:room.name + '的' + room.window + '位置及大小為暫估，請核對現場。'});
  }
  return {ok:true, openings, warnings};
}

function compileDoors(doors, requiredDoors, rooms, walls) {
  if (!list(doors, 0, 180) || !list(requiredDoors, 0, 180)) return reject('doors', '房間連通需求格式不正確。');
  const neighbors = new Map(rooms.map(room => [room.id, []]));
  const ceiling = new Map(rooms.map(room => [room.id, room.ceiling]));
  const shared = new Map(walls.filter(w => w.left && w.right).map(w => [pair(w.left, w.right), w]));
  const kinds = new Map(), openings = [];
  const validPair = d => d && neighbors.has(d.from) && neighbors.has(d.to) && d.from !== d.to;
  for (const d of doors) {
    if (!validPair(d) || (d.kind !== undefined && !['door','opening'].includes(d.kind))) return reject('doors', '門洞必須連接兩個不同的已知房間。');
    const key = pair(d.from, d.to), wall = shared.get(key);
    if (!wall) return reject('shared-wall', '提案的門洞沒有對應共牆。');
    if (kinds.has(key)) return reject('doors', '同一對房間重複指定了門洞。');
    const span = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
    const kind = d.kind ?? 'door';
    const width = kind === 'opening' ? 1.2 : 0.9;
    if (mm(span) < mm(width)) return reject('shared-wall', '共牆過短，放不下提案的門洞。');
    openings.push({id:'ai-opening-' + (openings.length + 1), kind, wall:wall.id, offset:span / 2, width,
      height:Math.min(2.1, ceiling.get(d.from), ceiling.get(d.to)), sill:0, door:null, source:'brief', confidence:'estimated'});
    kinds.set(key, kind);
    neighbors.get(d.from).push(d.to);
    neighbors.get(d.to).push(d.from);
  }
  for (const d of requiredDoors) {
    if (!validPair(d)) return reject('adjacency', '已確認的相鄰需求含未知房間。');
    const kind = kinds.get(pair(d.from, d.to));
    if (!kind || (d.kind !== undefined && kind !== d.kind)) return reject('adjacency', '提案沒有保留已確認的直通需求。');
  }
  const reachable = new Set([rooms[0].id]);
  for (const id of reachable) for (const next of neighbors.get(id)) reachable.add(next);
  if (reachable.size !== rooms.length) return reject('unreachable', '部分房間無法經提案的門洞抵達。');
  return {ok:true, openings};
}

/**
 * proposal = {rooms:[{id,name,kind,x,z,w,d,h}], doors:[{from,to,kind?}], notes?:string|string[]}.
 * context.rooms = the application's confirmed roster, with optional hard w/d/h in plan axes (metres).
 * context.requiredDoors = mandatory direct links; kind omitted accepts either a door or a passage.
 * context.allowCorridor defaults to true and allows one additional circulation zone.
 * context.confirmedHome, if supplied, must be the accepted plan from the project. Keep it exactly,
 * including its scale, actual openings, columns, room identifiers and the absence of unobserved walls.
 * Result: {ok:true,home} or {ok:false,code,message}. Failures never return partial geometry.
 */
export function compileGenerativeHome(proposal, context = {}) {
  if (context?.confirmedHome != null) {
    const home = context.confirmedHome;
    if (!fixedHomePlan(home) || !usableHomePlan(home)) return reject('confirmed-plan', '選定的格局資料無法讀取，請先核對格局。');
    return {ok:true, home};
  }
  const result = compileRooms(proposal?.rooms, context?.rooms, context?.allowCorridor !== false);
  if (!result.ok) return result;
  const {rooms} = result;
  const {walls} = buildPartitions(rooms);
  const links = compileDoors(proposal?.doors, context?.requiredDoors ?? [], rooms, walls);
  if (!links.ok) return links;
  const exterior = applyOpeningTypes(context.rooms, walls, rooms);
  if (!exterior.ok) return exterior;
  const notes = typeof proposal.notes === 'string' ? [proposal.notes] : proposal.notes ?? [];
  if (!list(notes, 0, 12) || !notes.every(note => typeof note === 'string' && note.length <= 200)) return reject('notes', '提案說明過長或格式不正確。');
  const home = {
    schema:SCHEMA, units:'m', north:null, status:'draft', edits:[],
    source:{kind:'brief', converter:'generative-home/1', notes:notes.slice()},
    scale:{method:'dimensions', detail:'依已確認尺寸與 AI 暫估值繪製'},
    storeys:[{id:'s1', elevation:0, height:Math.max(...rooms.map(room => room.ceiling))}],
    rooms, walls, openings:[...links.openings,...exterior.openings], columns:[], beams:[],
    warnings:[{code:'ai-layout', target:null, message:'AI 格局提案，房間位置、隔間及門洞待核對。未提供的外窗與大門位置待補。'}, ...exterior.warnings],
  };
  if (!usableHomePlan(home)) return reject('geometry', '提案超出可儲存或繪製的幾何範圍。');
  const {errors, warnings} = checkHome(home);
  if (errors.length) return reject('geometry', errors[0].message);
  home.warnings.push(...warnings);
  return {ok:true, home};
}
