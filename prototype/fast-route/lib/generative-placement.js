import { compileGenerativeHome, GENERATIVE_ROOM_KINDS, generativeDimensionLimits } from './generative-home.js';

// The reviewed brief accepts up to twelve rooms. The proposal can also contain one circulation zone.
const MAX_ROOMS = 13;
const MAX_LINKS = MAX_ROOMS * (MAX_ROOMS - 1) / 2;
const BEAM_WIDTH = 20;
const SQUARE_METRES_PER_PING = 3.3058;
const AREA_TOLERANCE = 0.2;
const mm = metres => Math.round(metres * 1000);
const pair = (a, b) => JSON.stringify([a, b].sort());
const validId = value => typeof value === 'string' && /^[\p{L}\p{N}_-]{1,100}$/u.test(value);
const validName = name => typeof name === 'string' && name.trim().length > 0 && name.length <= 200;
const validRoom = room => validId(room?.id) && validName(room.name) && GENERATIVE_ROOM_KINDS.includes(room.kind);
const fields = ['w', 'd', 'h'];

function confirmedDimension(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'number') return value;
  return typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : NaN;
}

function readRooms(proposed, requested, allowCorridor, sizeHints) {
  if (!Array.isArray(proposed) || !Array.isArray(requested) || requested.length < 1 || requested.length >= MAX_ROOMS
      || proposed.length < requested.length || proposed.length > MAX_ROOMS || !requested.every(validRoom)
      || !proposed.every(validRoom)) return null;
  const specs = new Map(requested.map(room => [room.id, room]));
  const hints = new Map(sizeHints.map(hint => [hint.id, hint]));
  if (specs.size !== requested.length) return null;
  const seen = new Set();
  let spareCorridor = allowCorridor && requested.length > 1 && !requested.some(room => room.kind === '走道');
  const rooms = [];
  for (const room of proposed) {
    const spec = specs.get(room.id);
    if (seen.has(room.id) || spec && spec.kind !== room.kind || room.kind === '走道' && !allowCorridor) return null;
    if (!spec) {
      if (!spareCorridor || room.kind !== '走道') return null;
      spareCorridor = false;
    }
    seen.add(room.id);
    if (![room.x, room.z].every(value => Number.isFinite(value) && Math.abs(value) <= 2_000)) return null;
    const result = {id:room.id, name:spec?.name ?? '走道', kind:room.kind, x:mm(room.x), z:mm(room.z), locked:{}};
    for (const field of fields) {
      const [lower, upper] = generativeDimensionLimits(field, room.kind);
      const hard = confirmedDimension(spec?.[field]);
      const value = hard ?? hints.get(room.id)?.[field] ?? room[field];
      if (!Number.isFinite(value) || value < lower || value > upper ||
          hard !== null && Math.abs(value * 1000 - mm(value)) >= 1e-7) return null;
      result[field] = mm(value);
      result.locked[field] = hard !== null;
    }
    rooms.push(result);
  }
  return requested.every(room => seen.has(room.id)) ? rooms : null;
}

function readLinks(proposed, required, rooms) {
  if (!Array.isArray(proposed) || !Array.isArray(required) ||
      proposed.length > MAX_LINKS || required.length > MAX_LINKS) return null;
  const adjacency = new Map(rooms.map(room => [room.id, new Map()]));
  const valid = link => adjacency.has(link?.from) && adjacency.has(link?.to) &&
    link.from !== link.to && (link.kind === undefined || ['door','opening'].includes(link.kind));
  const doors = new Map();
  const add = ({from, to, kind}) => {
    doors.set(pair(from, to), {from, to, kind});
    const span = kind === 'opening' ? 1200 : 900;
    adjacency.get(from).set(to, span);
    adjacency.get(to).set(from, span);
  };
  for (const link of proposed) {
    if (!valid(link) || doors.has(pair(link.from, link.to))) return null;
    add({...link, kind:link.kind ?? 'door'});
  }
  // A model must already supply a connected arrangement. Confirmed links can constrain it further.
  const reached = new Set([rooms[0].id]);
  for (const id of reached) for (const next of adjacency.get(id).keys()) reached.add(next);
  if (reached.size !== rooms.length) return null;
  const lockedKinds = new Map();
  for (const link of required) {
    if (!valid(link)) return null;
    const key = pair(link.from, link.to), previous = lockedKinds.get(key);
    if (previous && link.kind && previous !== link.kind) return null;
    if (link.kind) lockedKinds.set(key, link.kind);
    add({...link, kind:link.kind ?? doors.get(key)?.kind ?? 'door'});
  }
  return {doors:[...doors.values()], adjacency};
}

function adjustEstimatedArea(rooms, areaPing) {
  if (areaPing === null || areaPing === undefined) return rooms;
  if (!Number.isFinite(areaPing) || areaPing <= 0) return null;
  const target = areaPing * SQUARE_METRES_PER_PING * 1_000_000;
  const area = plan => plan.reduce((total, room) => total + room.w * room.d, 0);
  const within = plan => Math.abs(area(plan) - target) <= target * AREA_TOLERANCE;
  if (within(rooms)) return rooms;
  const scaled = factor => rooms.map(room => {
    const fit = field => {
      if (room.locked[field]) return room[field];
      const [min, max] = generativeDimensionLimits(field, room.kind).map(mm);
      return Math.min(max, Math.max(min, Math.round(room[field] * factor)));
    };
    return {...room, w:fit('w'), d:fit('d')};
  });
  let lower = 0, upper = 100;
  for (let iteration = 0; iteration < 24; iteration++) {
    const factor = (lower + upper) / 2;
    if (area(scaled(factor)) < target) lower = factor;
    else upper = factor;
  }
  const result = scaled((lower + upper) / 2);
  return within(result) ? result : null;
}

function placementOrder(rooms, adjacency) {
  const selected = new Set();
  const order = [];
  while (selected.size < rooms.length) {
    const pending = rooms.filter(room => !selected.has(room.id));
    const attached = room => [...adjacency.get(room.id).keys()].filter(id => selected.has(id)).length;
    const preferredRoot = room => Number(room.kind === '走道' || room.kind === '客廳');
    pending.sort((a,b) => attached(b) - attached(a) || adjacency.get(b.id).size - adjacency.get(a.id).size ||
      preferredRoot(b) - preferredRoot(a));
    const next = pending[0];
    order.push(next);
    selected.add(next.id);
  }
  return order;
}

const overlap = (a, spanA, b, spanB) => Math.min(a + spanA, b + spanB) - Math.max(a, b);
function compatible(a, b, link) {
  const x = overlap(a.x, a.w, b.x, b.w), z = overlap(a.z, a.d, b.z, b.d);
  if (x > 0 && z > 0) return false;
  if (!link) return true;
  const sharesXWall = a.x + a.w === b.x || b.x + b.w === a.x;
  const sharesZWall = a.z + a.d === b.z || b.z + b.d === a.z;
  return sharesXWall && z >= link || sharesZWall && x >= link;
}

/** Slide on a shared edge. Candidate breakpoints come from both wall endpoints and all placed obstacles. */
function edgeOffsets(room, anchor, axis, span, placed, ideal) {
  const size = axis === 'x' ? 'w' : 'd';
  const min = anchor[axis] + span - room[size], max = anchor[axis] + anchor[size] - span;
  if (room[size] < span || anchor[size] < span) return [];
  const fit = value => Math.min(max, Math.max(min, Math.round(value)));
  const offsets = new Set([min, max, fit(ideal), fit(anchor[axis] + (anchor[size] - room[size]) / 2)]);
  for (const other of placed) {
    for (const edge of [other[axis], other[axis] + other[size]]) {
      offsets.add(fit(edge));
      offsets.add(fit(edge - room[size]));
    }
  }
  return offsets;
}

function candidates(room, placed, links, ideal) {
  const positions = new Map();
  const add = (x, z) => {
    const key = x + '/' + z;
    if (!positions.has(key)) positions.set(key, {...room, x, z});
  };
  for (const anchor of placed) {
    const span = links.get(anchor.id);
    if (!span) continue;
    for (const x of edgeOffsets(room, anchor, 'x', span, placed, ideal.x)) {
      add(x, anchor.z - room.d);
      add(x, anchor.z + anchor.d);
    }
    for (const z of edgeOffsets(room, anchor, 'z', span, placed, ideal.z)) {
      add(anchor.x - room.w, z);
      add(anchor.x + anchor.w, z);
    }
  }
  return positions.values();
}

function bounds(placed) {
  const left = Math.min(...placed.map(room => room.x)), top = Math.min(...placed.map(room => room.z));
  return {left, top, right:Math.max(...placed.map(room => room.x + room.w)),
    bottom:Math.max(...placed.map(room => room.z + room.d))};
}

function solvedProposal(proposal, placed, doors, context, translate = true) {
  const byId = new Map(placed.map(room => [room.id, room]));
  const {left, top} = translate ? bounds(placed) : {left:0, top:0};
  const rooms = proposal.rooms.map(({id}) => {
    const {name, kind, x, z, w, d, h} = byId.get(id);
    return {id, name, kind, x:(x - left) / 1000, z:(z - top) / 1000, w:w / 1000, d:d / 1000, h:h / 1000};
  });
  const corrected = {...proposal, rooms, doors};
  return compileGenerativeHome(corrected, context).ok ? corrected : null;
}

/** Realign a model's bounded room proposal onto a valid orthogonal plan. Returns null if the bounded search fails. */
export function placeGenerativeRooms(proposal, context = {}) {
  if (!proposal || !context || context.confirmedHome || context.homeModel) return null;
  const original = readRooms(proposal.rooms, context.rooms, context.allowCorridor !== false, context.sizeHints ?? []);
  if (!original) return null;
  const links = readLinks(proposal.doors, context.requiredDoors ?? [], original);
  if (!links) return null;
  const rooms = adjustEstimatedArea(original, context.areaPing);
  if (!rooms) return null;
  const direct = solvedProposal(proposal, rooms, links.doors, context, false);
  if (direct) return direct;

  const order = placementOrder(rooms, links.adjacency);
  const root = order[0];
  let beam = [{placed:[{...root, x:0, z:0}], displacement:0}];
  for (const room of order.slice(1)) {
    const ideal = {x:room.x - root.x, z:room.z - root.z};
    const neighbors = links.adjacency.get(room.id);
    const next = [];
    for (const state of beam) for (const candidate of candidates(room, state.placed, neighbors, ideal)) {
      if (!state.placed.every(other => compatible(candidate, other, neighbors.get(other.id)))) continue;
      const placed = [...state.placed, candidate];
      const box = bounds(placed);
      const displacement = state.displacement + Math.abs(candidate.x - ideal.x) + Math.abs(candidate.z - ideal.z);
      const score = displacement + (box.right - box.left + box.bottom - box.top) / 3;
      next.push({placed, displacement, score});
    }
    if (!next.length) return null;
    beam = next.sort((a,b) => a.score - b.score).slice(0, BEAM_WIDTH);
  }
  for (const {placed} of beam) {
    const result = solvedProposal(proposal, placed, links.doors, context);
    if (result) return result;
  }
  return null;
}
