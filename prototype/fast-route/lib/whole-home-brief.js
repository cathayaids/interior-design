import { SCHEMA } from './home-model.js';
import { normalizeNumbers } from './intake.js';
import { LIMITS, ROOM } from './layout.js';

const WHOLE = /(?:整戶|全戶|全屋|全室|整(?:間|套|棟)?(?:房子|住宅)|整個家|全家(?:的)?(?:平面|格局))/u;
const PLAN_ACTION = /設計|規劃|改造|裝修|裝潢|翻新|布置|佈置|配置/u;
const ROOM_COUNT = /^(?:[二三四五六七八九兩2-9]房|一房[一二三兩1-3]廳)/u;
const CLAUSE = /[。！？；，,:;!?、\n]/u;
const SENTENCE = /[。！？；;!?\n]/u;
const ROOM_TARGET = /^(?:把|為|我家的|自己的|我的|另加|還有|另外)?\s*([一二三四五六七八九兩1-9]?)\s*(?:間|個)?\s*(?:主臥|次臥|客房|臥室|房間|睡房|客廳|起居室|餐廳|餐室|廚房|衛浴|浴室|主衛|主浴|客衛|客浴|廁所|書房|辦公室|工作室|儲藏室|儲物間|收納間|玄關|陽台)(?![的旁側內裡里隔])/u;
const NEGATED = /(?:不需要|不想|不用|不要|不做|不含|排除|省略|不(?:設計|規劃|連|接|通|共用)|既有).{0,16}$/u;
const CORRIDOR = /走道|走廊/u;
const CONNECTION = /(?:通往|通向|相連|相通|共用|共享|接到|接通|通到|連到|連通|連接|開向|相接|都接|都通)/u;
const MAX_ROOMS = 30;
const WALL_THICKNESS = 0.12;
const STOREY = 's1';
const round = value => Math.round(value * 1000) / 1000;
const normalize = value => typeof value === 'string' ? value.normalize('NFKC') : '';
const numeric = value => typeof value === 'string' || typeof value === 'number' ? Number(value) : NaN;

/** Accept whole-home requests or a coordinated room list directly following a design action. */
export function isWholeHomeBrief(text) {
  const brief = normalize(text);
  const standaloneCount = brief.trim().replace(/^(?:我)?(?:想要|需要|要|希望有)\s*/u, '');
  if (/^(?:[一二三四五六七八九兩1-9]房[一二三兩1-3]廳|[二三四五六七八九兩2-9]房)(?:\s*$|[，、。；,;])/u.test(standaloneCount)) return true;
  for (const clause of brief.split(CLAUSE)) {
    const whole = WHOLE.exec(clause);
    if (!whole) continue;
    const before = clause.slice(0, whole.index).trim(), after = clause.slice(whole.index + whole[0].length).trim();
    const contextOnly = /^(?:有|本來|原本|目前|現在|現有|由)/u.test(after);
    if (!contextOnly && !NEGATED.test(before) && (!before || /想|要|請|希望/u.test(before) || PLAN_ACTION.test(before + after))) return true;
  }
  for (const action of brief.matchAll(new RegExp(PLAN_ACTION, 'gu'))) {
    const prior = brief.slice(0, action.index).split(CLAUSE).at(-1);
    if (NEGATED.test(prior)) continue;
    const requested = brief.slice(action.index + action[0].length).split(SENTENCE)[0].trim();
    if (ROOM_COUNT.test(requested)) return true;
    const targets = requested.split(/\s*(?:、|，|,|以及|和|與|跟|及)\s*/u).map(part => ROOM_TARGET.exec(part.trim()));
    if (!targets[0]) continue;
    if (targets[0][1] && !'一1'.includes(targets[0][1])) return true;
    if (targets[1]) return true;
  }
  return false;
}

function measure(input, fallback, field) {
  const [low, high] = LIMITS[field];
  const stated = numeric(input), usual = numeric(fallback);
  if (stated >= low && stated <= high) return { value: round(stated), source: 'stated' };
  const estimate = Number.isFinite(usual) && usual > 0 ? Math.min(high, Math.max(low, usual)) : ROOM[field];
  return { value: round(estimate), source: 'estimated' };
}

function rectangle(x, z, width, depth) {
  const endX = round(x + width), endZ = round(z + depth);
  return [[x, z], [endX, z], [endX, endZ], [x, endZ]];
}

function corridorFromBrief(text, rooms) {
  const clauses = text.split(/[。！？；，,;!?\n]/u).filter(clause => {
    const corridor = CORRIDOR.exec(clause);
    return corridor && !NEGATED.test(clause.slice(0, corridor.index));
  });
  if (!clauses.length) return null;
  const sized = normalizeNumbers(clauses.join('，'));
  const depthMatch = sized.match(/(?:走道|走廊)(?:的)?\s*寬(?:度)?\s*(?:為|是|約|:)?\s*(\d+(?:\.\d+)?)/iu)
    ?? sized.match(/(\d+(?:\.\d+)?)\s*(?:公尺|米|m)\s*寬的?(?:走道|走廊)/iu);
  const suppliedDepth = Number(depthMatch?.[1]);
  const stated = suppliedDepth >= 0.3 && suppliedDepth <= 6;
  const linked = new Set();
  for (const clause of clauses.filter(clause => CONNECTION.test(clause))) {
    if (/(?:每間|各間|所有房間|全部|(?:\d+|[一二三四五六七八九十兩]+)間都|房間都)/u.test(clause)) {
      for (const room of rooms) linked.add(room.id);
      continue;
    }
    for (const room of rooms) {
      if (clause.includes(room.name)) linked.add(room.id);
    }
  }
  return { depth: stated ? round(suppliedDepth) : 1.2, depthSource: stated ? 'stated' : 'estimated', linked };
}

/** Split collinear rectangle edges at junctions so every shared partition has one wall record. */
export function buildPartitions(rooms, corridorId = null, linked = new Set()) {
  const lines = new Map();
  for (const room of rooms) {
    const [topLeft, topRight, bottomRight, bottomLeft] = room.polygon;
    for (const [axis, a, b, side] of [
      ['x', topLeft, topRight, 'right'], ['z', topRight, bottomRight, 'right'],
      ['x', bottomLeft, bottomRight, 'left'], ['z', topLeft, bottomLeft, 'left'],
    ]) {
      const i = axis === 'x' ? 0 : 1, line = a[1 - i], key = `${axis}/${line}`;
      if (!lines.has(key)) lines.set(key, { axis, line, spans: [] });
      lines.get(key).spans.push({ lo: a[i], hi: b[i], side, room });
    }
  }
  const walls = [], openings = [];
  for (const { axis, line, spans } of lines.values()) {
    const ends = [...new Set(spans.flatMap(({ lo, hi }) => [lo, hi]))].sort((a, b) => a - b);
    const point = along => axis === 'x' ? [along, line] : [line, along];
    for (let index = 1; index < ends.length; index++) {
      const lo = ends[index - 1], hi = ends[index];
      const covers = spans.filter(span => span.lo <= lo && span.hi >= hi);
      if (!covers.length) continue;
      const left = covers.find(span => span.side === 'left')?.room.id ?? null;
      const right = covers.find(span => span.side === 'right')?.room.id ?? null;
      const height = Math.max(...covers.map(span => span.room.ceiling));
      const id = 'brief-wall-' + (walls.length + 1);
      walls.push({ id, a: point(lo), b: point(hi), thickness: WALL_THICKNESS, height,
        left, right, confidence: 'estimated', source: 'brief' });
      if (corridorId !== null && (left === corridorId && linked.has(right) || right === corridorId && linked.has(left))) {
        openings.push({ id: 'brief-opening-' + (openings.length + 1), kind: 'opening', wall: id,
          offset: round((hi - lo) / 2), width: 0.9, height: Math.min(2.1, height), sill: 0,
          door: null, confidence: 'estimated', source: 'brief' });
      }
    }
  }
  return { walls, openings };
}

/**
 * Draw a single-storey proposal from the room list. Widths and depths are along the two plan axes.
 * Only explicit corridor links get a suggested passage. The room order, walls, and passage
 * locations are proposals; window type is a requirement to verify before placing a window.
 */
export function wholeHomeFromBrief(spaces, text) {
  if (!Array.isArray(spaces) || spaces.length < 2 || spaces.length > MAX_ROOMS || !isWholeHomeBrief(text)) return null;
  const ids = new Set(spaces.map(space => space?.id));
  if (ids.size !== spaces.length || spaces.some(space => typeof space?.id !== 'string' || !space.id.trim()
    || typeof space.name !== 'string' || !space.name.trim() || space.kind === '走道' || /^(?:走道|走廊)$/u.test(space.name.trim()))) return null;

  let end = 0;
  const rooms = spaces.map(space => {
    const { id, name, kind, defaults, window } = space;
    const width = measure(space.w, defaults?.[0], 'w');
    const depth = measure(space.d, defaults?.[1], 'd');
    const height = measure(space.h, ROOM.h, 'h');
    // Align the rooms along one common edge so a requested corridor can reach each room.
    const polygon = rectangle(end, -depth.value, width.value, depth.value);
    end = polygon[1][0];
    return {
      id, name, type: kind || '自訂空間', storey: STOREY, polygon, ceiling: height.value,
      dimensions: { w: width.source, d: depth.source, h: height.source },
      ...(window ? { requestedWindow: window } : {}),
      confidence: 'estimated', source: 'brief',
    };
  });
  const corridor = corridorFromBrief(normalize(text), rooms);
  let corridorId = null;
  if (corridor) {
    corridorId = 'brief-corridor';
    while (ids.has(corridorId)) corridorId += '-1';
    rooms.push({ id: corridorId, name: '走道', type: '走道', storey: STOREY, polygon: rectangle(0, 0, end, corridor.depth),
      ceiling: ROOM.h, dimensions: { w: 'estimated', d: corridor.depthSource, h: 'estimated' },
      confidence: 'estimated', source: 'brief' });
  }
  const { walls, openings } = buildPartitions(rooms, corridorId, corridor?.linked);
  const warnings = [
    { code: 'layout-estimated', target: null, message: '房間位置和隔間為文字配置草案，請核對相對位置。' },
    { code: 'openings-unknown', target: null, message: '大門、窗戶及通道的實際位置待確認。' },
  ];
  if (corridor) warnings.push({ code: 'corridor-estimated', target: corridorId, message: '走道長度及開口位置為示意，尚待確認。' });
  return {
    schema: SCHEMA, units: 'm', north: null, status: 'draft', edits: [],
    storeys: [{ id: STOREY, elevation: 0, height: Math.max(...rooms.map(room => room.ceiling)) }],
    rooms, walls, openings, columns: [], beams: [],
    scale: { method: 'dimensions', detail: '依文字尺寸及常見值繪製草案' },
    source: { kind: 'brief', converter: 'brief/1' }, warnings,
  };
}
