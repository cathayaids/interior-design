// 風水方位對照：八宅與玄空飛星對照本戶格局（spec「做什麼」第 1、2 項與判讀規則表）。
// 輸入是 plan-grid.js 的分宮結果（planGridPrerequisites 回 ok 的 grid）和同一份 HomeModel；
// 只讀 rooms、walls、openings，不寫入。資料組合表第 1～5 列與「納入風水」由組清單的呼叫端先判斷。
// 判讀採通行說法，結論一律「待覆核」。
import { DIRECTION_NAMES, eightMansions, flyingStars } from './liqi.js';
import { COORD_EPSILON, palaceAt } from './plan-grid.js';

export const BAZHAI_SOURCE = '八宅派・通行說法（待覆核）';
export const FLYING_SOURCE = '玄空飛星・沈氏玄空・通行說法（待覆核）';
/** 資料足夠時的狀態。理氣項目不使用「要處理」「沒問題」。 */
export const REVIEW_STATUS = '待覆核';
/** 山星宮要有這麼長的連續實牆才算合，公尺，用未取整的長度比較。 */
export const SOLID_WALL = 1.5;
/** 同一直線上的實牆段，端點間距不超過這個值就接成一段，公尺。 */
export const JOIN_GAP = 0.01;
export const ON_SITE_NOTE = '依平面圖判讀，現場若有門窗請以現場為準。';
/** 八宅列一條的房型。 */
export const BAZHAI_TYPES = Object.freeze(['臥室', '廚房', '衛浴']);

const OPENING_KINDS = new Set(['door', 'window', 'opening']);
const KEY_OF = Object.fromEntries(Object.entries(DIRECTION_NAMES).map(([key, name]) => [name, key]));
const percent = ratio => `${Math.round(ratio * 100)}%`;
const palaceText = palaces => palaces.map(item => `${item.direction} ${percent(item.ratio)}`).join('、');
const onlyPalace = key => [{key, direction:DIRECTION_NAMES[key]}];

/** 每條項目最後一句：依推定的大門，以及所用的大門度數或大約方位。 */
export function basisText(grid) {
  if (grid.approx) return `依推定的大門，依大約方位估算（大門朝${eightMansions(grid.facing).orientation.facing.direction}）。`;
  return `依推定的大門（大門 ${+(((grid.facing % 360) + 360) % 360).toFixed(1)}°）。`;
}

/* ---------- 1. 八宅對照房間 ---------- */

// [規則 ID, verdict]：依對象種類與在吉方（true）或凶方（false）。
const BAZHAI_RULES = {
  door: {true:['bz-door-good', '合'], false:['bz-door-bad', '不合']},
  bed: {true:['bz-bed-good', '合'], false:['bz-bed-bad', '不合']},
  wet: {true:['bz-wet-good', '不合'], false:['bz-wet-bad', '合']},
};
const bazhaiText = {
  door: (name, at) => `大門在${at}，通行說法認為大門宜開在吉方。`,
  bed: (name, at) => `${name}在${at}，通行說法認為臥室宜在吉方。`,
  'bz-wet-bad': (name, at) => `${name}在${at}，通行說法認為廚房、衛浴宜「壓」在凶方。`,
  'bz-wet-good': (name, at) => `${name}在${at}，通行說法認為廚房、衛浴佔吉方不宜。`,
};

function bazhaiFinding(grid, house, subject) {
  const {kind, name, type, place} = subject;
  const base = {id:`bazhai-${subject.id}`, name:'八宅對照', where:name, subject:{kind:subject.kind === 'door' ? 'door' : 'room', id:subject.id},
    source:BAZHAI_SOURCE, status:REVIEW_STATUS};
  const tail = basisText(grid);
  if (place.crossing) {
    const list = palaceText(place.palaces);
    return {...base, rule:'bz-cross', verdict:'不論', palaces:place.palaces,
      detail:(place.spread ? `${name}跨多宮（${list}），各宮都不足 20%，不下結論。` : `${name}跨${list}，不下結論。`) + tail};
  }
  if (place.palace === 'center') {
    return {...base, rule:'bz-center', verdict:'不論', palaces:place.palaces,
      detail:`${name}在全屋中心，八宅不論吉凶。${type === '衛浴' ? '衛浴另見「廁所居中」。' : ''}` + tail};
  }
  const direction = DIRECTION_NAMES[place.palace];
  const star = house.directions.find(item => item.direction === direction);
  const [rule, verdict] = BAZHAI_RULES[kind][star.good];
  const at = `${direction}（${star.star}）`;
  return {...base, rule, verdict, palaces:place.palaces, star:star.star, good:star.good,
    detail:(bazhaiText[rule] ?? bazhaiText[kind])(name, at) + tail};
}

/**
 * 大門，以及每間 type 為臥室、廚房、衛浴的房間，各一條八宅項目（大門在前，房間依格局順序）。
 * 宮位吉凶取 eightMansions() 的八方遊年；中宮、跨宮不論。
 */
export function eightMansionFindings(grid) {
  const house = eightMansions(grid.facing);
  const door = {kind:'door', id:grid.door.openingId, name:'大門', type:null,
    place:{palace:grid.door.palace, crossing:false, spread:false, palaces:onlyPalace(grid.door.palace)}};
  const rooms = grid.rooms.filter(room => BAZHAI_TYPES.includes(room.type)).map(room => ({
    kind:room.type === '臥室' ? 'bed' : 'wet', id:room.roomId, name:room.name, type:room.type, place:room}));
  return [door, ...rooms].map(subject => bazhaiFinding(grid, house, subject));
}

/* ---------- 2. 飛星對照格局：牆、門、窗 ---------- */

const isExterior = wall => Boolean(wall.left) !== Boolean(wall.right);
const openingsOf = (home, wallId) => home.openings.filter(opening => opening.wall === wallId && OPENING_KINDS.has(opening.kind));

/** 一面牆轉正後的起點、單位方向與長度。 */
function wallLine(grid, wall) {
  const a = grid.toNorthUp(wall.a), b = grid.toNorthUp(wall.b);
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return {a, u:[(b[0] - a[0]) / length, (b[1] - a[1]) / length], length};
}
const along = ({a, u}, t) => [a[0] + u[0] * t, a[1] + u[1] * t];

/** 落在這一宮的開口（door、window、opening，以中點計）。exterior 為 true 時只看外牆。 */
export function openingsIn(grid, home, key, {exterior = false} = {}) {
  const walls = new Map(home.walls.map(wall => [wall.id, wall]));
  return home.openings.filter(opening => {
    const wall = walls.get(opening.wall);
    if (!wall || !OPENING_KINDS.has(opening.kind) || (exterior && !isExterior(wall))) return false;
    return palaceAt(grid, along(wallLine(grid, wall), opening.offset)) === key;
  });
}

/** [s, e] 扣掉 [lo, hi]。 */
const subtract = ([s, e], lo, hi) => [[s, Math.min(e, lo)], [Math.max(s, hi), e]].filter(([p, q]) => q - p > COORD_EPSILON);

/**
 * 這一宮內的實牆段（轉正後的座標）：所有牆的中心線扣掉牆上的開口（offset ± width/2），
 * 在九宮格線處切開，以每段中點所在的宮歸屬（宮界規則同 palaceAt）。
 */
export function solidWallPieces(grid, home, key) {
  const xs = [...new Set(grid.cells.flatMap(cell => [cell.x0, cell.x1]))], zs = [...new Set(grid.cells.flatMap(cell => [cell.z0, cell.z1]))];
  const pieces = [];
  for (const wall of home.walls) {
    const line = wallLine(grid, wall);
    if (!(line.length > COORD_EPSILON)) continue;
    let solid = [[0, line.length]];
    for (const opening of openingsOf(home, wall.id)) {
      solid = solid.flatMap(span => subtract(span, opening.offset - opening.width / 2, opening.offset + opening.width / 2));
    }
    const cuts = [
      ...(Math.abs(line.u[0]) > COORD_EPSILON ? xs.map(x => (x - line.a[0]) / line.u[0]) : []),
      ...(Math.abs(line.u[1]) > COORD_EPSILON ? zs.map(z => (z - line.a[1]) / line.u[1]) : []),
    ];
    for (const [s, e] of solid) {
      const stops = [s, ...cuts.filter(t => t > s && t < e), e].sort((p, q) => p - q);
      for (let i = 0; i + 1 < stops.length; i++) {
        const [p, q] = [stops[i], stops[i + 1]];
        if (q - p <= COORD_EPSILON || palaceAt(grid, along(line, (p + q) / 2)) !== key) continue;
        pieces.push({wallId:wall.id, a:along(line, p), b:along(line, q)});
      }
    }
  }
  return pieces;
}

/**
 * 這一宮最長的連續實牆，公尺：同一直線（誤差 COORD_EPSILON）、端點間距 ≤ JOIN_GAP 的實牆段接成一段。
 */
export function solidWallRun(grid, home, key) {
  const lines = [];
  for (const piece of solidWallPieces(grid, home, key)) {
    const length = Math.hypot(piece.b[0] - piece.a[0], piece.b[1] - piece.a[1]);
    let d = [(piece.b[0] - piece.a[0]) / length, (piece.b[1] - piece.a[1]) / length];
    if (d[0] < -COORD_EPSILON || (Math.abs(d[0]) <= COORD_EPSILON && d[1] < 0)) d = [-d[0], -d[1]];
    const offset = d[0] * piece.a[1] - d[1] * piece.a[0];
    let line = lines.find(item => Math.abs(item.d[0] * d[1] - item.d[1] * d[0]) <= COORD_EPSILON && Math.abs(item.offset - offset) <= COORD_EPSILON);
    if (!line) lines.push(line = {d, offset, spans:[]});
    const t = point => line.d[0] * point[0] + line.d[1] * point[1];
    line.spans.push([Math.min(t(piece.a), t(piece.b)), Math.max(t(piece.a), t(piece.b))]);
  }
  let longest = 0;
  for (const {spans} of lines) {
    spans.sort((p, q) => p[0] - q[0]);
    let [start, end] = spans[0];
    for (const [s, e] of spans.slice(1)) {
      if (s - end <= JOIN_GAP + COORD_EPSILON) end = Math.max(end, e);
      else { longest = Math.max(longest, end - start); [start, end] = [s, e]; }
    }
    longest = Math.max(longest, end - start);
  }
  return longest;
}

/** 當令星所在宮的 key；清單為空（飛到中宮）時是 center。 */
const starPalace = list => (list.length ? KEY_OF[list[0]] : 'center');

/**
 * 向星、山星各一條飛星項目。只有大約方位或沒有入住年份時回 []（資料組合表第 6、7 列，既有飛星項目已提示）。
 * chart 預設 flyingStars(grid.facing, {year})；測試可以注入合成星盤（只讀 period、prosperousFacing、prosperousMountain）。
 */
export function flyingStarFindings(grid, home, {year = null, chart} = {}) {
  if (grid.approx || year == null) return [];
  const c = chart ?? flyingStars(grid.facing, {year});
  const period = `入住時為${c.period}運`, tail = basisText(grid);
  const item = (id, rule, key) => ({id, rule, name:'飛星對照', where:DIRECTION_NAMES[key], source:FLYING_SOURCE, status:REVIEW_STATUS,
    palaces:onlyPalace(key), period:c.period});
  const note = key => (openingsIn(grid, home, key).length ? '' : ON_SITE_NOTE);

  const facingKey = starPalace(c.prosperousFacing);
  let facing;
  if (facingKey === 'center') {
    facing = {...item('flying-facing', 'fs-facing', facingKey), verdict:'不論', detail:`當令向星（${period}，傳統上管財）飛到中宮，不對照門窗。` + tail};
  } else {
    const found = openingsIn(grid, home, facingKey, {exterior:true});
    facing = {...item('flying-facing', 'fs-facing', facingKey), verdict:found.length ? '合' : '不合', openings:found.map(opening => opening.id),
      detail:`當令向星（${period}，傳統上管財）在${DIRECTION_NAMES[facingKey]}，通行說法宜有門窗等開口；` +
        `這一宮${found.length ? '有' : '沒有'}外牆開口（門、窗或通道）。${note(facingKey)}` + tail};
  }

  const mountainKey = starPalace(c.prosperousMountain);
  let mountain;
  if (mountainKey === 'center') {
    mountain = {...item('flying-mountain', 'fs-mountain', mountainKey), verdict:'不論', detail:`當令山星（${period}，傳統上管人丁）飛到中宮，不對照門窗。` + tail};
  } else {
    const run = solidWallRun(grid, home, mountainKey), solid = run >= SOLID_WALL - COORD_EPSILON;
    mountain = {...item('flying-mountain', 'fs-mountain', mountainKey), verdict:solid ? '合' : '不合', solidWall:run,
      detail:`當令山星（${period}，傳統上管人丁）在${DIRECTION_NAMES[mountainKey]}，通行說法宜有實牆；` +
        `這一宮${solid ? '有' : '沒有'}完整的牆面。${note(mountainKey)}` + tail};
  }
  return [facing, mountain];
}
