import { usableHomePlan, checkHome, fixedHomePlan, roomGeometry, signedArea } from './home-model.js';
import { GENERATIVE_ROOM_KINDS, generativeDimensionLimits } from './generative-home.js';
import { parseHome } from './intake.js';
import { STYLE_PRESETS } from './style-cases.js';

export const MAX_BRIEF_ROOMS = 12;
export const ROOM_KINDS = GENERATIVE_ROOM_KINDS;
export const STYLE_LABELS = Object.freeze(['靜謐橡木', '霧灰極簡', '墨綠復古', '暖光木質', '日式無印', '書牆收納', ...STYLE_PRESETS.map(item => item.name)]);
export const DESIGN_PRIORITIES = Object.freeze(['在家工作', '大餐桌', '很多收納', '養寵物', '開放式廚房']);
const WINDOWS = ['', '落地窗', '半窗', '無窗', '開放通道'];
const REQUESTED_ROOM_USES = ['小孩房', '書房', '客房'];
const MATERIAL_SLOTS = ['floor', 'wall'];
const PALETTES = ['style', 'warm', 'light', 'sage'];
const FLOOR_CHOICES = ['style', 'oak', 'walnut', 'tile', 'carpet'];
const DESK_CHOICES = ['none', 'window', 'side'];
const SCOPES = ['room', 'home', 'unknown'];
const string = {type:'string'};
const number = {type:'number'};
const optionalNumber = {type:['number', 'null']};
const optionalBoolean = {type:['boolean', 'null']};
const choice = values => ({type:'string', enum:values});
const array = items => ({type:'array', items});
const record = properties => ({type:'object', additionalProperties:false, required:Object.keys(properties), properties});
const roomName = {id:string, name:string, kind:choice(ROOM_KINDS)};
const dimensions = {w:optionalNumber,d:optionalNumber,h:optionalNumber};
const doors = array(record({from:string,to:string,kind:choice(['door','opening'])}));

export const UNDERSTAND_SCHEMA = record({scope:choice(SCOPES), summary:string,
  rooms:array(record({...roomName,...dimensions})), needs:array(string), questions:array(string),
  requiredDoors:doors, allowCorridor:optionalBoolean});

export const GENERATE_SCHEMA = record({
  rooms:array(record({...roomName,x:number,z:number,w:number,d:number,h:number})),
  doors,
  finishes:array(record({
    id:string,palette:choice(PALETTES),floor:choice(FLOOR_CHOICES),desk:choice(DESK_CHOICES),
    kitchenIsland:{type:'boolean'},
    tableSeats:{type:['number','null'],enum:[null,4,6]},bunkBed:{type:'boolean'},petPerch:{type:'boolean'},storageWall:{type:'boolean'},
  })),
  notes:array(string),
});

const clean = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const labels = (input, count, limit) => Array.isArray(input)
  ? [...new Set(input.slice(0, count).map(value => clean(value, limit)).filter(Boolean))] : [];
const idOf = id => typeof id === 'string' && /^[a-z0-9_-]{1,64}$/i.test(id) ? id : null;
const sized = (value, field, kind) => {
  const [low, high] = generativeDimensionLimits(field, kind);
  return Number.isFinite(value) && value >= low && value <= high && Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-7;
};

function roomInfo(raw, {conditions = false} = {}) {
  const id = idOf(raw?.id);
  const name = clean(raw?.name, 32);
  if (!id || !name || !ROOM_KINDS.includes(raw.kind)) return null;
  const room = {id,name,kind:raw.kind};
  for (const field of ['w','d','h']) {
    if (raw[field] === null || raw[field] === undefined || raw[field] === '') continue;
    const value = conditions && typeof raw[field] === 'string' ? Number(raw[field]) : raw[field];
    if (!sized(value, field, room.kind)) return null;
    room[field] = value;
  }
  if (!conditions) return room;
  if (REQUESTED_ROOM_USES.includes(raw.use)) room.use = raw.use;
  if (WINDOWS.includes(raw.window) && raw.window) room.window = raw.window;
  if (raw.materials && typeof raw.materials === 'object') {
    room.materials = Object.fromEntries(MATERIAL_SLOTS.map(slot => [slot,clean(raw.materials[slot],48)]).filter(([,value]) => value));
  }
  room.observations = labels(raw.observations, 12, 100);
  return room;
}

function roomList(raw, options) {
  if (!Array.isArray(raw) || raw.length > MAX_BRIEF_ROOMS) return null;
  const rooms = raw.map(room => roomInfo(room, options));
  return rooms.every(Boolean) && new Set(rooms.map(room => room.id)).size === rooms.length ? rooms : null;
}

function confirmedDoors(input, rooms) {
  if (input == null) return [];
  if (!Array.isArray(input) || input.length > 24) return null;
  const ids = new Set(rooms.map(room => room.id));
  const links = input.map(door => {
    if (!ids.has(door?.from) || !ids.has(door?.to) || door.from === door.to || !['door','opening'].includes(door.kind)) return null;
    return {from:door.from,to:door.to,kind:door.kind};
  });
  return links.every(Boolean) ? links : null;
}

/** The generator takes this same brief after the homeowner has reviewed and edited it. */
export function readGenerativeBrief(raw, idea = '') {
  if (!SCOPES.includes(raw?.scope)) return null;
  const rooms = roomList(raw.rooms);
  const summary = clean(raw.summary, 240);
  if (!rooms || !summary || (raw.scope === 'room' && rooms.length !== 1) ||
      (raw.scope === 'home' && rooms.length < 2) || (raw.scope === 'unknown' && rooms.length)) return null;
  const requiredDoors = confirmedDoors(raw.requiredDoors, rooms);
  if (!requiredDoors) return null;
  // Correct a reversed single-room length/width only when both numbers agree with the explicit input.
  if (raw.scope === 'room' && idea) {
    const {len,wid} = parseHome(idea);
    const room = rooms[0];
    if (len && wid && room.w === Number(wid) && room.d === Number(len)) {
      [room.w,room.d] = [room.d,room.w];
    }
  }
  const allowCorridor = typeof raw.allowCorridor === 'boolean' ? raw.allowCorridor : null;
  return {scope:raw.scope,summary,rooms,requiredDoors,allowCorridor,needs:labels(raw.needs, 16, 100),questions:labels(raw.questions, 8, 120)};
}

function recognizedPlan(home) {
  // Bound the input before running geometric checks. Full measured input is always kept as a single model.
  return fixedHomePlan(home) && usableHomePlan(home) && !checkHome(home).errors.length ? home : null;
}

export function normalizeDesignStyles(raw) {
  if (!Array.isArray(raw) || !raw.length || raw.length > 3) return null;
  const used = new Set();
  for (const style of raw) {
    if (!Number.isInteger(style?.index) || !STYLE_LABELS[style.index] || used.has(style.index) ||
        !Number.isFinite(style.weight) || style.weight <= 0 || style.weight > 100) return null;
    used.add(style.index);
  }
  const total = raw.reduce((sum, style) => sum + style.weight, 0);
  return raw.map(({index,weight}) => ({index,weight:weight / total})).sort((a,b) => b.weight - a.weight);
}

function sizeHintsFor(raw, rooms) {
  if (!Array.isArray(raw)) return [];
  const byId = new Map(rooms.map(room => [room.id, room]));
  const hints = new Map();
  for (const hint of raw.slice(0, MAX_BRIEF_ROOMS)) {
    const room = byId.get(hint?.id);
    if (!room || hints.has(room.id)) continue;
    const axes = ['w', 'd', 'h'].filter(field => room[field] === undefined && sized(hint[field], field, room.kind));
    if (axes.length) hints.set(room.id, {id:room.id, ...Object.fromEntries(axes.map(field => [field, hint[field]]))});
  }
  return [...hints.values()];
}

export function generativeInput(raw) {
  const idea = clean(raw?.idea, 800);
  if (raw?.step === 'understand') return idea ? {step:'understand',idea} : null;
  if (raw?.step !== 'generate') return null;
  const styles = normalizeDesignStyles(raw.styles ?? [{index:raw.styleIndex,weight:100}]);
  if (!styles) return null;
  const brief = readGenerativeBrief(raw.brief);
  if (!brief) return null;
  const suppliedPlan = raw.conditions?.homeModel;
  const homeModel = suppliedPlan ? recognizedPlan(suppliedPlan) : null;
  if (suppliedPlan && !homeModel) return null;
  const selected = raw.conditions?.rooms == null ? [] : roomList(raw.conditions.rooms, {conditions:true});
  if (!selected) return null;
  const fromBrief = new Map(brief.rooms.map(room => [room.id,room]));
  const rooms = selected.length ? selected.map(room => ({...fromBrief.get(room.id),...room})) : brief.rooms;
  const plannedIds = homeModel && new Set(homeModel.rooms.map(room => room.id));
  if (!rooms.length || plannedIds && !rooms.every(({id}) => plannedIds.has(id))) return null;
  const requiredDoors = confirmedDoors(raw.conditions?.requiredDoors ?? brief.requiredDoors, rooms);
  if (!requiredDoors) return null;
  const area = raw.conditions?.areaPing;
  const areaPing = Number.isFinite(area) && area >= 3 && area <= 300 ? area : null;
  const allowCorridor = raw.conditions?.allowCorridor ?? brief.allowCorridor ?? true;
  if (typeof allowCorridor !== 'boolean') return null;
  const preferences = labels(raw.conditions?.preferences,16,100);
  // The selected rooms and the explicit common priorities govern a measured plan. An older sentence or revision can
  // describe different rooms and must not become a requirement for whichever room the user chose on the plan.
  const sizeHints = homeModel ? [] : sizeHintsFor(raw.conditions?.sizeHints, rooms);
  return {step:'generate',idea:homeModel ? '' : idea,brief,styles,rooms,requiredDoors,homeModel,areaPing,allowCorridor,sizeHints,
    household:clean(raw.conditions?.household,60),preferences:homeModel ? preferences.filter(value => DESIGN_PRIORITIES.includes(value)) : preferences,
    stylePreferences:labels(raw.conditions?.stylePreferences, 12, 60)};
}

function finishesFor(raw, ids) {
  const finishes = new Map();
  for (const finish of (Array.isArray(raw) ? raw : []).slice(0, MAX_BRIEF_ROOMS + 1)) {
    if (!ids.has(finish?.id) || finishes.has(finish.id) || !PALETTES.includes(finish.palette) ||
      !FLOOR_CHOICES.includes(finish.floor) || !DESK_CHOICES.includes(finish.desk)) continue;
    const {palette,floor,desk,kitchenIsland,tableSeats,bunkBed,petPerch,storageWall} = finish;
    finishes.set(finish.id, {palette,floor,desk,kitchenIsland:kitchenIsland === true,tableSeats:[4,6].includes(tableSeats) ? tableSeats : null,
      bunkBed:bunkBed === true,petPerch:petPerch === true,storageWall:storageWall === true});
  }
  return finishes;
}

const doorPair = door => JSON.stringify([door.from,door.to].sort());

/** Keep the reviewed roster exactly; model names alone may only resolve an unambiguous match. */
export function expectedRooms(proposal, input) {
  if (!proposal || !Array.isArray(proposal.rooms) || proposal.rooms.length > MAX_BRIEF_ROOMS + 1) return proposal;
  const byId = new Map(input.rooms.map(room => [room.id,room]));
  const byName = new Map();
  for (const room of input.rooms) byName.set(room.name, byName.has(room.name) ? null : room);
  const aliases = new Map();
  const rooms = [];
  let corridor = input.allowCorridor && input.rooms.length > 1 && !input.rooms.some(room => room.kind === '走道');
  for (const proposed of proposal.rooms) {
    if (!proposed || typeof proposed.id !== 'string') continue;
    const expected = byId.get(proposed.id) ?? byName.get(proposed.name);
    if (expected) {
      aliases.set(proposed.id,expected.id);
      rooms.push({...proposed,id:expected.id,name:expected.name,kind:expected.kind});
    } else if (corridor && proposed.kind === '走道') {
      corridor = false;
      rooms.push(proposed);
    }
  }
  const translate = id => aliases.get(id) ?? id;
  return {...proposal,rooms,
    doors:Array.isArray(proposal.doors) ? proposal.doors.map(door => door && ({...door,from:translate(door.from),to:translate(door.to)})) : proposal.doors,
    finishes:Array.isArray(proposal.finishes) ? proposal.finishes.map(finish => finish && ({...finish,id:translate(finish.id)})) : proposal.finishes};
}

/** Normalize optional AI suggestions. Confirmed links take precedence and always survive. */
export function suggestedLinks(proposal, input, reduce = false) {
  if (!proposal || !Array.isArray(proposal.rooms) || !Array.isArray(proposal.doors) ||
      proposal.rooms.length > MAX_BRIEF_ROOMS + 1 || proposal.doors.length > 180) return proposal;
  const ids = new Set(proposal.rooms.map(room => room?.id));
  const parents = new Map([...ids].map(id => [id,id]));
  const find = id => {
    while (parents.get(id) !== id) id = parents.get(id);
    return id;
  };
  const checked = new Map();
  for (const door of input.requiredDoors ?? []) {
    if (!ids.has(door.from) || !ids.has(door.to)) return proposal;
    checked.set(doorPair(door),door);
    parents.set(find(door.from),find(door.to));
  }
  for (const door of proposal.doors) {
    if (!ids.has(door?.from) || !ids.has(door?.to) || door.from === door.to ||
        !['door','opening'].includes(door.kind)) continue;
    const key = doorPair(door);
    if (checked.has(key)) continue;
    const a = find(door.from), b = find(door.to);
    if (reduce && a === b) continue;
    checked.set(key,door);
    parents.set(a,b);
  }
  if (reduce && new Set([...ids].map(find)).size > 1) {
    const rooms = proposal.rooms;
    const common = new Set(['走道','客廳','餐廳']);
    const alternatives = [];
    for (let i = 0; i < rooms.length; i++) for (let j = i + 1; j < rooms.length; j++) {
      const a = rooms[i], b = rooms[j];
      if (!a || !b || ![a.x,a.z,b.x,b.z].every(Number.isFinite)) continue;
      // Prefer proposed neighbors that connect through a shared area rather than a bedroom or bathroom.
      const privacyCost = common.has(a.kind) || common.has(b.kind) ? 0 : 8;
      alternatives.push({from:a.id,to:b.id,kind:'door',score:Math.hypot(a.x-b.x,a.z-b.z) + privacyCost});
    }
    alternatives.sort((a,b) => a.score - b.score);
    for (const {from,to,kind} of alternatives) {
      const a = find(from), b = find(to);
      if (a === b) continue;
      checked.set(doorPair({from,to}),{from,to,kind});
      parents.set(a,b);
    }
  }
  return {...proposal,doors:[...checked.values()]};
}

function furniturePreference(requests, item, room, rooms) {
  const removal = /不想要|不需要|不要|不用|不放|不做|取消|移除|拿掉|別放/;
  const afterItem = /^\s*(?:先)?(?:不要|不用|移除|拿掉)/;
  for (const request of requests.toReversed()) {
    for (const clause of request.split(/[，。；,;\n]|但是|但|而是|改成|換成|另外|再加上|也想要|同時要|、(?=要|想要|希望|[^、，。；]*(?:不要|不用|不放|不做))/).reverse()) {
      const match = item.exec(clause);
      if (!match) continue;
      if (!clause.includes(room.name) && rooms.some(other => clause.includes(other.name))) continue;
      const before = clause.slice(0, match.index);
      const after = clause.slice(match.index + match[0].length);
      return !removal.test(before) && !afterItem.test(after);
    }
  }
  return null;
}

function explicitFurniture(input, room, suggested, size) {
  const requests = [input.idea,...input.preferences];
  const requested = requests.join(' ');
  const dining = input.rooms.find(item => item.kind === '餐廳') ?? input.rooms.find(item => item.kind === '客廳');
  const bedrooms = input.rooms.filter(item => item.kind === '臥室');
  const kids = bedrooms.find(item => /小孩|兒童|孩子/.test(item.name)) ?? bedrooms[1];
  const work = input.rooms.find(item => item.kind === '書房');
  const storage = input.rooms.find(item => item.kind === '儲藏室') ?? input.rooms.find(item => item.kind === '客廳');
  const noIsland = /(?:不要|不放|不用|不做|取消)[^，。\s]{0,4}中島/.test(requested);
  const noPets = /不(?:需要|要|用)[^，。\s]{0,4}(?:貓跳台|寵物空間)/.test(requested);
  const bunk = furniturePreference(requests, /雙層床|上下[鋪舖]/, room, input.rooms);
  const storageWall = furniturePreference(requests, /收納(?:牆|櫃)?|櫃牆/, room, input.rooms);
  const window = size.windowType && !['無窗','開放通道'].includes(size.windowType);
  const desk = room.id === work?.id && /書桌|工作|辦公/.test(requested) ? window ? 'window' : 'side' : suggested.desk;
  return {...suggested,desk,
    kitchenIsland:room.kind === '廚房' && size.w >= 3 && size.d >= 2.8 && !noIsland && (suggested.kitchenIsland || /中島/.test(requested)),
    tableSeats:room.id === dining?.id && /六人|6\s*人|大餐桌/.test(requested) ? 6 : suggested.tableSeats,
    bunkBed:bunk !== false && (suggested.bunkBed || bunk === true && room.id === kids?.id),
    petPerch:room.kind === '客廳' && !noPets && (suggested.petPerch || /養(?:一隻)?貓|一隻貓|貓跳台/.test(requested)),
    storageWall:storageWall !== false && (suggested.storageWall || storageWall === true && room.id === storage?.id),
  };
}

/** Combine trusted dimensions, checked geometry and the chosen style for the renderers. */
export function generatedDesign(raw, input, compile) {
  const result = compile(raw, {rooms:input.rooms,requiredDoors:input.requiredDoors,confirmedHome:input.homeModel,allowCorridor:input.allowCorridor});
  if (!result.ok) return result;
  const homeModel = result.home;
  const finishes = finishesFor(raw?.finishes, new Set(homeModel.rooms.map(room => room.id)));
  if (!input.homeModel && input.areaPing !== null) {
    const actual = homeModel.rooms.reduce((total, room) => total + signedArea(room.polygon), 0) / 3.3058;
    if (Math.abs(actual - input.areaPing) > input.areaPing * 0.2) {
      return {ok:false,code:'area',message:'面積目標約 ' + input.areaPing + ' 坪，目前提案 ' + actual.toFixed(1) + ' 坪，請依活動需求重排。'};
    }
  }
  const proposed = new Map((input.homeModel ? [] : raw.rooms).map(room => [room.id,room]));
  const rooms = input.rooms.map(room => {
    const size = roomGeometry(homeModel, room.id, {space:room.kind});
    const {w,d,h} = proposed.get(room.id) ?? size;
    const suggested = explicitFurniture(input,room,finishes.get(room.id) ?? {palette:'style',floor:'style',desk:'none'},size);
    const confirmed = room.materials ?? {};
    return {id:room.id,name:room.name,kind:room.kind,w,d,h,window:input.homeModel ? size.windowType || '' : room.window || '',
      finishes:{...suggested,
        kitchenIsland:suggested.kitchenIsland === true,
        tableSeats:room.kind === '餐廳' || room.kind === '客廳' ? suggested.tableSeats ?? null : null,
        bunkBed:room.kind === '臥室' && suggested.bunkBed === true,
        petPerch:room.kind === '客廳' && suggested.petPerch === true,
        storageWall:(room.kind === '客廳' || room.kind === '書房' || room.kind === '儲藏室') && suggested.storageWall === true,
        ...(confirmed.floor ? {floor:'style'} : {}),...(confirmed.wall ? {palette:'style'} : {})}};
  });
  return {ok:true,homeModel,rooms,notes:labels(raw?.notes, 12, 150)};
}
