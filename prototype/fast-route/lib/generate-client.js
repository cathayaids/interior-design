// #98 前端：POST /api/generate-space (contract from the Owner, 2026-12-02).
//   {step:'understand', idea}                               → {brief:{scope, summary, rooms, needs, questions}}
//   {step:'generate', idea, brief, styleIndex, conditions}  → {homeModel, rooms, notes}
// Answers are checked before the page uses them. A size the answer does not give, or gives out of range, stays
// unknown (待補) instead of being guessed here. Failures keep their kind so the page can say what to do next.
import { fixedHomePlan, usableHomePlan } from './home-model.js';
import { LIMITS } from './layout.js';

export const GENERATE_ENDPOINT = '/api/generate-space';
export const GENERATIVE_CONVERTER = 'generative-home/1';
const SCOPES = ['room', 'home', 'unknown'];

/** The design service's own failures (api/generate-space.js): status → its error code. Only these are known answers. */
const OWN_FAILURES = {400:'input', 403:'origin', 405:'method', 413:'input', 422:'layout', 429:'busy', 502:'unavailable', 503:'unavailable'};
export class GenerateError extends Error {
  /**
   * @param {'network'|'timeout'|'server'|'input'|'invalid'|'busy'|'aborted'} kind
   * known: the design service itself answered (its JSON error, a rejection before any work, or an answer that failed the
   * checks), so it is safe to say what happened and offer a retry. Otherwise (no answer, a timeout, a gateway page)
   * whether the work was done is unknown.
   */
  constructor(kind, message, {status = null, known = kind === 'invalid'} = {}) { super(message); this.kind = kind; this.status = status; this.known = known; }
}

const text = (value, max) => typeof value === 'string' ? value.normalize('NFKC').replace(/[<>]/g, '').trim().slice(0, max) : '';
// Sizes keep the answer's millimetre precision. Small rooms may be narrower than the usual 2 m: a bath or storeroom
// 1 m, a corridor 0.8 m (the height keeps its usual range).
const LOWEST = {衛浴:1, 儲藏室:1, 走道:0.8};
const size = (value, field, kind) => {
  const number = Number(value);
  const [usualLow, high] = LIMITS[field];
  const low = field === 'h' ? usualLow : LOWEST[kind] ?? usualLow;
  return Number.isFinite(number) && number >= low && number <= high ? Math.round(number * 1000) / 1000 : undefined;
};

/** One room as the page keeps it: id, name, kind and only the sizes that were really given. */
export function cleanRoom(room, index = 0) {
  if (!room || typeof room !== 'object') return null;
  const name = text(room.name, 12);
  if (!name) return null;
  const id = text(room.id, 40) || 'room-' + (index + 1);
  const clean = {id, name, kind:text(room.kind, 12) || name};
  for (const field of ['w', 'd', 'h']) {
    const value = size(room[field], field, clean.kind);
    if (value !== undefined) clean[field] = value;
  }
  const window = text(room.window, 8);
  if (['落地窗', '半窗', '無窗', '開放通道'].includes(window)) clean.window = window;
  // generate answers carry each room's finishes ({palette, floor, desk}); only short words are kept.
  if (room.finishes && typeof room.finishes === 'object') {
    const finishes = Object.fromEntries(['palette', 'floor', 'desk'].map(key => [key, text(room.finishes[key], 24)]).filter(([, value]) => value));
    for (const key of ['kitchenIsland', 'bunkBed', 'petPerch', 'storageWall']) if (typeof room.finishes[key] === 'boolean') finishes[key] = room.finishes[key];
    if ([4, 6].includes(room.finishes.tableSeats)) finishes.tableSeats = room.finishes.tableSeats;
    if (Object.keys(finishes).length) clean.finishes = finishes;
  }
  return clean;
}

export function cleanBrief(raw) {
  const brief = raw?.brief;
  if (!brief || typeof brief !== 'object' || !Array.isArray(brief.rooms)) throw new GenerateError('invalid', '回應裡沒有可用的需求整理。');
  const rooms = brief.rooms.slice(0, 30).map(cleanRoom).filter(Boolean);
  const ids = new Set();
  for (const room of rooms) { while (ids.has(room.id)) room.id += '-2'; ids.add(room.id); }
  const list = (value, max) => (Array.isArray(value) ? value : []).map(item => text(item, max)).filter(Boolean).slice(0, 12);
  // Links the answer gives between rooms (a required opening) stay only while both rooms are listed.
  const requiredDoors = (Array.isArray(brief.requiredDoors) ? brief.requiredDoors : [])
    .map(door => ({from:text(door?.from, 40), to:text(door?.to, 40), kind:text(door?.kind, 16) || 'opening'}))
    .filter(door => ids.has(door.from) && ids.has(door.to) && door.from !== door.to).slice(0, 24);
  return {scope:SCOPES.includes(brief.scope) ? brief.scope : 'unknown', summary:text(brief.summary, 200), rooms,
    needs:list(brief.needs, 40), questions:list(brief.questions, 120),
    ...(requiredDoors.length ? {requiredDoors} : {}), ...(typeof brief.allowCorridor === 'boolean' ? {allowCorridor:brief.allowCorridor} : {})};
}

/** After a room is taken out on B2: links to it go, and the scope follows the rooms left. */
export function pruneBrief(brief) {
  const ids = new Set(brief.rooms.map(room => room.id));
  const requiredDoors = (brief.requiredDoors ?? []).filter(door => ids.has(door.from) && ids.has(door.to));
  const {requiredDoors:_, ...rest} = brief;
  return {...rest, scope:brief.rooms.length > 1 ? 'home' : brief.rooms.length ? 'room' : 'unknown', ...(requiredDoors.length ? {requiredDoors} : {})};
}

export function cleanGenerated(raw, {requireHome = false, planHome = null} = {}) {
  const rooms = Array.isArray(raw?.rooms) ? raw.rooms.slice(0, 36).map(cleanRoom).filter(Boolean) : [];
  if (!rooms.length) throw new GenerateError('invalid', '回應裡沒有房間。');
  const home = raw.homeModel;
  // A verified plan that was sent comes back as the plan itself (source.kind 'plan') and is kept exactly as it is.
  if (planHome && home?.source?.kind === planHome.source?.kind && fixedHomePlan(home)) {
    if (!usableHomePlan(home)) throw new GenerateError('invalid', '格局沒有通過檢查。');
    const notes = (Array.isArray(raw.notes) ? raw.notes : []).map(note => text(note, 160)).filter(Boolean).slice(0, 12);
    return {rooms, homeModel:home, notes};
  }
  if (home != null || requireHome) {
    if (!usableHomePlan(home) || home.source?.kind !== 'brief') throw new GenerateError('invalid', '格局沒有通過檢查。');
    const modelIds = new Set(home.rooms.map(room => room.id));
    if (!rooms.every(room => modelIds.has(room.id))) throw new GenerateError('invalid', '房間和格局對不上。');
  }
  const notes = (Array.isArray(raw.notes) ? raw.notes : []).map(note => text(note, 160)).filter(Boolean).slice(0, 12);
  // The guard the rest of the page reads: a generated home is a brief model made by this converter.
  const homeModel = home ? {...home, source:{...home.source, kind:'brief', converter:GENERATIVE_CONVERTER}} : null;
  return {rooms, homeModel, notes};
}

/** POST one step. `fetchImpl` and `timeoutMs` are for tests. */
export async function generateSpace(body, {signal, timeoutMs = 90000, fetchImpl = globalThis.fetch} = {}) {
  const controller = new AbortController();
  const stop = () => controller.abort();
  signal?.addEventListener('abort', stop, {once:true});
  const timer = setTimeout(() => controller.abort('timeout'), timeoutMs);
  let response;
  try {
    response = await fetchImpl(GENERATE_ENDPOINT, {method:'POST', headers:{'content-type':'application/json'},
      body:JSON.stringify(body), signal:controller.signal});
  } catch (error) {
    if (signal?.aborted) throw new GenerateError('aborted', '已取消。');
    if (controller.signal.aborted) throw new GenerateError('timeout', '等太久了，伺服器沒有回應。');
    throw new GenerateError('network', '連不上設計服務。');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
  let data = null;
  try { data = await response.json(); } catch { /* handled below */ }
  if (!response.ok || !data || data.error) {
    const status = response.status ?? null;
    // Known only when it is this service's own answer: its status code with its own error code (api/generate-space.js).
    // Anything else (a proxy's 503 with some JSON, a gateway page, no body) may have done the work: unknown.
    const known = status !== null && OWN_FAILURES[status] !== undefined && OWN_FAILURES[status] === data?.error;
    if (status === 413) throw new GenerateError('input', '這次的資料太多。請縮短需求文字或減少同一次提交的資料。', {status, known});
    if (known && status === 400) throw new GenerateError('input', '請核對房間、尺寸或需求，再繼續。', {status, known});
    if (known && status === 422) throw new GenerateError('invalid', text(data.message, 120) || '這組條件還沒排出可用的格局。', {status, known});
    if (status === 429) throw new GenerateError('busy', '請稍後再試，或先用手填尺寸看配置。', {status, known});
    // A gateway that gave up waiting: the service may still have done the work.
    if (status === 504) throw new GenerateError('timeout', '等待設計服務回應逾時。', {status, known:false});
    throw new GenerateError('server', '設計服務暫時無法完成。', {status, known});
  }
  const planHome = body.conditions?.homeModel;
  return body.step === 'understand' ? cleanBrief(data) : cleanGenerated(data, {planHome:fixedHomePlan(planHome) ? planHome : null});
}
