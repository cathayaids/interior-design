// 「用一句話改」：把屋主的一句話變成 EditCommand 清單。AI 只提議，不直接改資料；每一條都還要經過 validate() 才寫入。
// 預設用本機的規則解析（mock）。真實模型走 /api/edit-room，回傳同一種格式；沒有金鑰或沒開啟時退回 mock。

import { roomLayout, quarter } from './layout.js';
import { catalog, describe, doorZone, editableItems, findPiece, solidPieces } from './edit-commands.js';
import { effectiveMaterials, styleNames, surfaceOptions } from './style-library.js';
import { tune } from './style-advisor.js';
import { ADDABLE, FINISHES } from './furniture-catalog.js';
import { STYLES as TASTE } from './taste.js';
import { roomEntry } from './layout.js';

/** Words people use for each piece, longest first when matched. */
const SYNONYMS = {
  sofa: ['沙發'], chair: ['單椅', '休閒椅', '閱讀椅', '椅子'], table: ['茶几', '咖啡桌'], bed: ['床鋪', '床'],
  dtable: ['餐桌'], desk: ['書桌', '工作桌'], rug: ['地毯'], lamp: ['立燈', '落地燈'], sidetable: ['邊几'], plant: ['盆栽', '植物'],
  sideboard: ['低櫃', '斗櫃', '備餐櫃', '矮櫃'], counter: ['流理台', '廚具'], vanity: ['洗手台', '浴櫃'], toilet: ['馬桶'], shower: ['淋浴間', '淋浴'],
  wall: ['牆面', '牆壁', '牆'], floor: ['地板', '地面', '地坪'], cabinet: ['櫃體', '系統櫃', '衣櫃', '書櫃門片', '櫃子'],
};
const ADD_WORDS = { lamp: ['立燈', '落地燈', '燈'], plant: ['盆栽', '植物'], sidetable: ['邊几', '邊桌', '小桌'], bookshelf: ['高書櫃', '書櫃', '書架'], armchair: ['單椅', '椅子'] };
const DIRS = { 左: [-1, 0], 右: [1, 0], 窗邊: [0, -1], 窗戶: [0, -1], 後: [0, -1], 裡: [0, -1], 前: [0, 1], 門口: [0, 1], 外: [0, 1] };
const MAT_TRIM = /(乳膠漆|木地板|地板|地坪|門片|檯面|木皮|烤漆|絨布|布)$/;

/* ---------- whole-sentence guards (shared by every provider) and small-model helpers ---------- */

/**
 * Things people name that a room may not have. A named thing that is not in the room is never swapped for the most
 * similar piece: the answer is 「房間裡沒有…」 (with the nearest piece as a candidate to pick), and no edit.
 */
const NOUNS = { 電視櫃: { keys: [], near: 'sideboard' }, 電視牆: { keys: [] }, 電視: { keys: [], near: 'sideboard' }, 流理台: { keys: ['counter'] }, 廚具: { keys: ['counter'] },
  餐桌: { keys: ['dtable'], near: 'table' }, 餐椅: { keys: ['dchair:0'] }, 書桌: { keys: ['desk'], near: 'table' }, 床頭櫃: { keys: ['nightA', 'nightB'], near: 'sidetable' },
  床: { keys: ['bed'] }, 冰箱: { keys: ['fridge'] }, 中島: { keys: ['island'] }, 洗手台: { keys: ['vanity'] }, 馬桶: { keys: ['toilet'] }, 淋浴間: { keys: ['shower'] },
  浴缸: { keys: [] }, 鞋櫃: { keys: [] }, 鋼琴: { keys: [] }, 衣櫃: { keys: [], wardrobe: true }, 吊燈: { keys: [], pendant: true } };
/** What the sentence names that this room does not have. 吊燈 exists (the pendant) but cannot be added. */
function missingThings(text, room, layout) {
  const out = [];
  let rest = text;
  for (const noun of Object.keys(NOUNS).sort((a, b) => b.length - a.length)) {
    if (!rest.includes(noun)) continue;
    rest = rest.split(noun).join('　');
    const n = NOUNS[noun];
    if (n.pendant) { if (/加|多一|再一|裝/.test(text)) out.push({ noun, reason: '目前沒辦法加吊燈，只能換現有吊燈的款式' }); continue; }
    if (n.wardrobe) { if (room.space === '臥室' && !layout.noCabinet) continue; }
    else if (n.keys.some((k) => findPiece(layout, k))) continue;
    if (/加|多放|再放|擺一/.test(text) && Object.values(ADD_WORDS).flat().some((w) => noun.includes(w))) continue;
    out.push({ noun, near: n.near && findPiece(layout, n.near) ? n.near : null });
  }
  return out;
}
const UNDO_WORDS = /剛剛|剛才|改回來|改回去|復原|上一步|還原剛/;
const PROTECT = /不要換|不要動|不要改|先別動|先別換|不用換|不用動|不用改|別動|別換|留著|保留|不變|維持|那面不用|不用了?$/;
const NEGATION = /不要|先別|可是|但|不過|不用|別/;
/** Removal: the explicit verbs only. 「不要」 alone is not removal (「沙發不要換」 keeps the sofa). */
const REMOVE_WORDS = /拿掉|移除|刪掉|去掉|撤掉|拿走|不要了/;
/** Small-model profile only: colloquial removal (「收起來」「我不喜歡…」). */
const REMOVE_SMALL = /收起來|收掉|不喜歡|不想要|不需要/;
/** Pieces the sentence asks to keep as they are (「沙發不要換」「立燈留著」). */
function protectedKeys(text, items) {
  return clauses(text).filter((c) => PROTECT.test(c)).flatMap((c) => items.filter((i) => !i.finish && [i.label, ...(SYNONYMS[i.key.split(':')[0]] ?? [])].some((w) => c.includes(w))).map((i) => i.key));
}
/**
 * Walls named explicitly by side (「左牆」「右邊那面牆」「左牆跟右牆」). Anything else (「沙發後面那面牆」「門那面牆」) is not
 * parsed here: the model decides from the walls described in the room brief (roomBrief → walls).
 */
const SIDE_START = '(?<=^|[，,、跟和與及把將也再\\s])';
function explicitWalls(text) {
  const out = new Set();
  for (const [word, side] of [['左', 'west'], ['右', 'east'], ['前', 'south'], ['後', 'north']]) {
    if (new RegExp(`${word}牆|${SIDE_START}${word}(邊|側|面|方)?的?那?一?面?牆`).test(text)) out.add(`wall:${side}`);
  }
  return [...out];
}
/**
 * Small-model profile only: walls described by what is near them (「沙發後面那面牆」「窗戶那面牆」「門那面牆」), worked out
 * from the layout. Without the profile the model decides from roomBrief.walls.
 */
function inferWalls(text, geometry, items) {
  const out = new Set(explicitWalls(text));
  const { w, d } = geometry.room;
  const nearestWall = (x, z, sx = 0.4, sz = 0.4) => [[x - sx / 2 + w / 2, 'wall:west'], [w / 2 - x - sx / 2, 'wall:east'], [z - sz / 2 + d / 2, 'wall:north'], [d / 2 - z - sz / 2, 'wall:south']].sort((a, b) => a[0] - b[0])[0][1];
  for (const item of items.filter((i) => !i.finish && i.piece)) {
    const names = [item.label, ...(SYNONYMS[item.key.split(':')[0]] ?? [])];
    if (names.some((n) => new RegExp(`${n}的?(後面|背後|後方|靠的|靠著的)的?那?一?面?牆`).test(text))) out.add(nearestWall(item.piece.x, item.piece.z, item.piece.sx, item.piece.sz));
  }
  if (/窗戶?的?那?一?面牆|有窗戶?的牆|窗牆/.test(text) && geometry.window && !geometry.window.none) out.add('wall:north');
  const door = doorZone(geometry);
  if (/門的?那?一?面牆|有門的牆/.test(text) && door) out.add(nearestWall(door.x, door.z, door.sx, door.sz));
  return [...out];
}
/** A wall described by what is near it; the rules leave those to the model (unless the small profile works it out). */
const QUALIFIED_WALL = /(那|這)一?面牆|(後面|背後|後方|旁邊|對面|上面)的?那?一?面?牆|靠的?牆|有[^，,]{1,4}的牆/;
/**
 * Same-sound typos of surface words (地版 → 地板). Only this explicit list: a free one-character rule would also turn real
 * words into surfaces (「牆改」 is not 「牆壁」). Material names get the free one-character rule (materialFromText).
 */
const SURFACE_TYPO = { 地版: '地板', 地闆: '地板', 牆避: '牆壁', 牆璧: '牆壁', 天花版: '天花板', 窗廉: '窗簾', 地談: '地毯', 沙法: '沙發', 茶機: '茶几' };
export const fixTypos = (text) => Object.entries(SURFACE_TYPO).reduce((t, [typo, word]) => t.split(typo).join(word), String(text ?? ''));
const lumOf = (hex) => { const n = parseInt(String(hex).slice(1), 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };
/** Edit distance (for one-character typos such as 灰錄 → 灰綠). */
function editDistance(a, b) {
  const m = a.length, n = b.length, dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[m][n];
}
/** The base colours of the room before any library choice (the wireframe's starter looks). */
const STARTER_LOOK = { 無印日式: TASTE.muji, 日光北歐: TASTE.nordic, 日式北歐: TASTE.warm };
/** The facing (three.js yaw) of a piece at turn 0: sofas and beds face +x, the living-room armchair faces the sofa side. */
const baseYaw = (key, layout) => (key === 'sofa' || key === 'bed' ? Math.PI / 2 : key === 'chair' ? (layout.bed ? -0.5 : -Math.PI / 2 + 0.35) : 0);

/** Split a sentence into separate requests: 「沙發往窗邊移 50 公分，牆換暖白」. */
const clauses = (text) => String(text ?? '').split(/[，,。；;、\n]|然後|並且|再來|接著|另外|還有/).map((s) => s.trim()).filter(Boolean);

function distance(text) {
  const m = text.match(/(\d+(?:\.\d+)?)\s*(公分|cm|釐米|公尺|米|m)/i);
  if (m) return Number(m[1]) / (/公分|cm|釐米/i.test(m[2]) ? 100 : 1);
  if (/半公尺|半米/.test(text)) return 0.5;
  return null;
}

/** Which piece a clause is about: the longest matching word wins; only pieces this room has (or had) count. */
function targetOf(text, items) {
  let best = null;
  for (const item of items) {
    const words = [...(SYNONYMS[item.key.split(':')[0]] ?? []), item.label].filter(Boolean);
    for (const w of words) if (text.includes(w) && (!best || w.length > best.len)) best = { key: item.key, len: w.length };
  }
  return best?.key ?? null;
}

function materialOf(text, options) {
  let best = null;
  for (const o of options) {
    const words = [o.name, o.name.replace(MAT_TRIM, ''), o.id === 'dark' ? '深色' : null, o.id === 'light' ? '淺色' : null].filter((w) => w && w.length >= 2);
    for (const w of words) if (text.includes(w) && (!best || w.length > best.len)) best = { id: o.id, len: w.length };
  }
  return best?.id ?? null;
}

/** Turn one clause into a command, or explain why not. */
function parseClause(text, room, items, geometry, small = false) {
  const { w, d } = geometry.room;
  const L = -w / 2, R = w / 2, B = -d / 2, F = d / 2;
  const target = targetOf(text, items);
  const item = items.find((i) => i.key === target);
  const piece = target ? findPiece(geometry.layout, target) : null;

  // 加一樣：「加一盞立燈」「加個盆栽」
  const add = text.match(/(?:加|多放|放一?[個張盞盆])(?:一)?[個張盞盆座]?(.+)/);
  if (add && !/加回|加大|加寬|加長/.test(text)) {
    const wanted = Object.entries(ADD_WORDS).find(([, words]) => words.some((x) => add[1].includes(x)));
    if (wanted) return { op: 'add', item: wanted[0] };
  }
  // 放回／加回
  if (/放回|加回|恢復|還原/.test(text) && target) return { op: 'restore', target };
  // 拿掉
  if (REMOVE_WORDS.test(text) || (small && REMOVE_SMALL.test(text))) return target ? { op: 'remove', target } : { error: '要拿掉哪一件？' };

  // 材質／顏色：「牆換暖白」「地板換深色」「沙發換霧灰」
  const finishKey = ['wall', 'floor', 'cabinet'].find((k) => (SYNONYMS[k]).some((x) => text.includes(x)) && (!target || target === k || !piece));
  const materialTarget = finishKey ?? target;
  const options = materialTarget ? (FINISHES[materialTarget]?.options ?? item?.materials ?? []) : [];
  const material = options.length ? materialOf(text, options) : null;
  if (material) return { op: 'material', target: materialTarget, material };

  // 換款／尺寸：「床換加大雙人床」「餐桌換小一點」「換一款」
  if (/換|改成|改用/.test(text) && item?.variants?.length > 1) {
    const current = room.edits?.variants?.[target] ?? 0;
    const keys = (v) => {
      const head = v.name.replace(/[（(].*$/, '').split(/\s/)[0];
      return [head, head.replace(/(床|餐桌|書桌|馬桶|檯面|沙發|休閒椅|浴櫃)$/, ''), ...(v.name.match(/\d{2,3}/g) ?? [])].filter((k) => k && k.length >= 2);
    };
    if (/原本|原來|換回/.test(text)) return { op: 'swap', target, variant: 0 };
    const named = item.variants.findIndex((v, i) => i && keys(v).some((k) => text.includes(k)));
    if (named > 0) return { op: 'swap', target, variant: named };
    const area = (v) => (v.size ? v.size[0] * v.size[1] : (piece?.sx ?? 1) * (piece?.sz ?? 1));
    const ranked = item.variants.map((v, i) => [i, area(v)]).sort((a, b) => a[1] - b[1]).map(([i]) => i);
    const at = ranked.indexOf(current);
    if (/大一點|大一些|加大|大一號|大的/.test(text)) return at < ranked.length - 1 ? { op: 'swap', target, variant: ranked[at + 1] } : { error: `${item.label}已經是最大的款式。` };
    if (/小一點|小一些|小一號|小的/.test(text)) return at > 0 ? { op: 'swap', target, variant: ranked[at - 1] } : { error: `${item.label}已經是最小的款式。` };
    if (/換一款|換別款|換另一款|換款|換個/.test(text)) return { op: 'swap', target, variant: (current + 1) % item.variants.length };
  }

  // 旋轉：「床轉 90 度」「單椅轉個方向」
  if (/轉|旋轉|轉向/.test(text)) {
    if (!target) return { error: '要轉哪一件？' };
    const deg = Number(text.match(/(\d{1,3})\s*度/)?.[1] ?? text.match(/(90|180|270)/)?.[1] ?? 90) * (/逆時針|往左轉/.test(text) ? -1 : 1);
    return { op: 'rotate', target, ry: (piece?.turn ?? 0) + deg * Math.PI / 180 };
  }

  // 移動：相對（往窗邊移 50 公分）或位置詞（放到右邊角落、靠牆、中間、對面、門口旁）
  if (/移|挪|放|靠|搬|往|推/.test(text)) {
    if (!target) return { error: '要移動哪一件？' };
    if (!piece) return { error: `目前配置沒有${item?.label ?? '這件家具'}。` };
    const dist = distance(text) ?? (small && /一點點|一點|一些|稍微/.test(text) ? 0.1 : null);
    const dirWord = Object.keys(DIRS).find((k) => text.includes('往' + k) || text.includes('向' + k) || text.includes(k + '邊') || (dist && text.includes(k)));
    if (dist && dirWord) {
      const [ux, uz] = DIRS[dirWord];
      return { op: 'move', target, x: piece.x + ux * dist, z: piece.z + uz * dist };
    }
    const hx = piece.sx / 2, hz = piece.sz / 2;
    let x = piece.x, z = piece.z, matched = false;
    if (/中間|正中|中央/.test(text)) { x = 0; z = 0; matched = true; }
    if (/對面/.test(text)) { x = -piece.x; matched = true; }
    if (/左/.test(text)) { x = L + hx; matched = true; }
    if (/右/.test(text)) { x = R - hx; matched = true; }
    if (/窗/.test(text)) { z = B + hz + 0.05; matched = true; }
    if (/門口|門邊|門旁/.test(text)) { const e = roomEntry(d); x = R - hx; z = e.start - hz - 0.05; matched = true; }
    if (/角落/.test(text) && !/窗|門/.test(text)) { z = B + hz + 0.05; matched = true; }
    if (/靠牆|貼牆/.test(text) && !matched) {
      const gaps = [[piece.x - hx - L, () => { x = L + hx; }], [R - piece.x - hx, () => { x = R - hx; }], [piece.z - hz - B, () => { z = B + hz; }], [F - piece.z - hz, () => { z = F - hz; }]];
      gaps.sort((a, b) => a[0] - b[0])[0][1]();
      matched = true;
    }
    if (matched) return { op: 'move', target, x: Math.round(x * 1000) / 1000, z: Math.round(z * 1000) / 1000 };
    return { error: '聽不出要移到哪裡（可以說「往窗邊移 50 公分」或「放到右邊角落」）。' };
  }
  if (target && !/[換改]/.test(text)) return { error: `要對${item?.label ?? '它'}做什麼？可以說移動、旋轉、拿掉、換款或換材質。` };
  return { error: '聽不懂這一段。' };
}

/**
 * Local rule-based planner. Never calls the network.
 * @returns {{commands:object[], explanation:string, unknown:{text:string, reason:string}[], provider:'mock'}}
 */
/* ---------- the style library (phase 2): surfaces, styles, mood words, library pieces ---------- */
const STYLE_ALIAS = { 日式: '無印日式', 無印: '無印日式', 北歐: '日光北歐', 復古: '暖調復古', 工業: '工業風', 簡約: '現代簡約', 法式: '法式古典', 奶油: '韓系奶油',
  中古: '中古世紀', 老宅: '台式老宅', 波希: '波希米亞', 酒店: '沉穩酒店', 美式: '美式經典', 中式: '新中式', 峇里: '南洋峇里', 鄉村: '鄉村農舍' };
const SURFACE_WORDS = [[/左牆/, 'wall:west'], [/右牆/, 'wall:east'], [/窗牆|後牆|有窗的牆/, 'wall:north'], [/前牆/, 'wall:south'], [/門片/, 'cabinet:door'],
  [/檯面|台面/, 'cabinet:top'], [/把手/, 'cabinet:handle'], [/天花/, 'ceiling'], [/地板|地面|地坪/, 'floor'], [/牆|壁紙|塗料/, 'wall:all']];
const MOODS = [[/(再|更)?(溫暖|暖)(一點|一些)/, { warmth: 1 }], [/(冷|清爽|冷調)(一點|一些)/, { warmth: -1 }], [/(深|暗|沉穩)(一點|一些)/, { depth: 1 }],
  [/(淺|亮|明亮)(一點|一些)/, { depth: -1 }], [/復古(一點|一些)|老派一點/, { era: 'retro' }], [/現代(一點|一些)|俐落(一點|一些)/, { era: 'modern' }],
  [/自然(一點|一些)/, { era: 'nature' }], [/圓(潤|弧)?(一點|一些)/, { shape: 'curve' }], [/直線(一點|一些)/, { shape: 'straight' }]];
/** A clear spot matching a place word (窗邊, 左邊, 右邊, 角落), searched outward from the wall; {} when none is clear. */
const PLACE = (text, geometry, sx, sz, items = []) => {
  const { room: { w, d }, window } = geometry;
  const L = -w / 2 + sx / 2, R = w / 2 - sx / 2, B = -d / 2 + sz / 2, F = d / 2 - sz / 2;
  let xs, zs;
  const span = (a, b) => { const out = []; for (let v = a; a <= b ? v <= b + 1e-9 : v >= b - 1e-9; v += a <= b ? 0.1 : -0.1) out.push(v); return out; };
  // 「沙發旁邊」: around that piece, nearest spots first
  const anchorKey = items.length && /旁邊|旁|附近|邊上/.test(text) ? targetOf(text.split(/旁邊|旁|附近|邊上/)[0], items) : null;
  const anchor = anchorKey ? findPiece(geometry.layout, anchorKey) : null;
  if (anchor) {
    const ring = [];
    for (let x = L; x <= R + 1e-9; x += 0.1) for (let z = B; z <= F + 1e-9; z += 0.1) {
      const gap = Math.hypot(Math.max(0, Math.abs(x - anchor.x) - (anchor.sx + sx) / 2), Math.max(0, Math.abs(z - anchor.z) - (anchor.sz + sz) / 2));
      if (gap <= 0.9) ring.push([gap, x, z]);
    }
    ring.sort((p, q) => p[0] - q[0]);
    xs = null; zs = ring;
  } else if (/窗邊|窗前|靠窗|窗戶旁|窗旁/.test(text) && !window.none) {
    const mid = (window.x0 + window.x1) / 2;
    xs = span(mid, Math.min(R, window.x1)).flatMap((x, i) => [x, mid - (x - mid)]).filter((x, i, a) => x >= L && x <= R && a.indexOf(x) === i);
    zs = span(B + 0.02, Math.min(F, -d / 2 + 1.6));
  } else if (/左邊|左牆/.test(text)) { xs = [L, L + 0.1, L + 0.2]; zs = span(0, F).flatMap((z) => [z, -z]).filter((z) => z >= B); }
  else if (/右邊|右牆/.test(text)) { xs = [R, R - 0.1, R - 0.2]; zs = span(-d / 4, B).concat(span(-d / 4, F)); }
  else if (/角落/.test(text)) { xs = span(R, R - 0.6).concat(span(L, L + 0.6)); zs = span(B, B + 0.6); }
  else return {};
  const solids = solidPieces(geometry), door = doorZone(geometry);
  const hit = (a, b) => b && Math.abs(a.x - b.x) < (a.sx + b.sx) / 2 && Math.abs(a.z - b.z) < (a.sz + b.sz) / 2;
  if (!xs) {
    for (const [, x, z] of zs) { const p = { x, z, sx, sz }; if (!solids.some((q) => hit(p, q)) && !hit(p, door)) return { x: Math.round(x * 1000) / 1000, z: Math.round(z * 1000) / 1000 }; }
    return {};
  }
  for (const z of zs) for (const x of xs) {
    const p = { x, z, sx, sz };
    if (!solids.some((s) => hit(p, s)) && !hit(p, door)) return { x: Math.round(x * 1000) / 1000, z: Math.round(z * 1000) / 1000 };
  }
  return {};
};
/**
 * The material a phrase asks for on one target, read from the text itself: an option name (longest match), a one-character
 * typo of one (灰錄 → 灰綠), 「深／淺一點的木頭」 (darkest / lightest option of that family), a colour word that starts an
 * option name (白 → 白色平頂), or a colour word outside the library (a custom colour). null when the text names no material.
 */
export function materialFromText(text, target, room, small = false) {
  const cat = catalog();
  if (!cat) return null;
  const options = surfaceOptions(cat, target === 'wall:all' ? 'wall:north' : target);
  if (!options.length) return null;
  const GENERIC = /^(地板|木地板|木皮|烤漆|平頂|把手|檯面|人造石|乳膠漆|壁紙|磁磚)$/;   // surface words, never a material by themselves
  const short = (n) => [n, n.replace(/(木皮|烤漆|平頂|把手|檯面|人造石|木地板|地板)$/, ''), ...(n.length >= 4 && !/(木皮|烤漆|平頂|把手|檯面)$/.test(n) ? [n.slice(-2), n.slice(0, -1)] : [])].filter((x) => x.length >= 2 && !GENERIC.test(x));
  const matchLen = (o) => Math.max(0, ...short(o.name).filter((x) => text.includes(x)).map((x) => x.length));
  const best = [...options].sort((x, y) => matchLen(y) - matchLen(x))[0];
  if (best && matchLen(best)) return { material: best.id };
  // the words after the verb: 「換成灰錄色」 → 灰錄
  const wanted = (text.match(/(?:換成|改成|刷成|漆成|弄成|換|改|刷|漆|弄|貼|鋪)(.+)$/)?.[1] ?? '').replace(/[的色了吧啊喔嗎]|顏色|那種|系/g, '').trim();
  if (wanted.length >= 2) {
    // typos are matched against whole names (and the name without its surface word), not fragments such as 灰泥 of 藝術灰泥
    const whole = (n) => [n, n.replace(/(木皮|烤漆|平頂|把手|檯面|人造石|木地板|地板)$/, '')];
    const typo = options.filter((o) => whole(o.name).some((n) => n.length === wanted.length && editDistance(n, wanted) === 1));
    if (typo.length === 1) return { material: typo[0].id };
  }
  const hex = text.match(/#[0-9a-f]{6}/i)?.[0];
  if (hex) return { color: hex.toLowerCase() };
  // a colour name outside the library becomes a custom colour on a surface (a lookup in COLOR_WORDS)
  const word = Object.keys(COLOR_WORDS).sort((x, y) => y.length - x.length).find((k) => text.includes(k));
  if (!small) return word && /^(wall|floor|ceiling|cabinet:)/.test(target) ? { color: COLOR_WORDS[word] } : null;
  // small-model profile: colloquial material words
  const family = /木/.test(text) ? options.filter((o) => /木|橡|胡桃|柚/.test(o.name)) : options;
  if (/深|暗/.test(text) && family.length && /木|色/.test(text)) return { material: [...family].sort((x, y) => lumOf(x.color) - lumOf(y.color))[0].id };
  if (/淺|亮|白/.test(text) && family.length && /木/.test(text)) return { material: [...family].sort((x, y) => lumOf(y.color) - lumOf(x.color))[0].id };
  if (word) {
    const starts = options.filter((o) => o.name.startsWith(word));
    if (starts.length) return { material: starts.sort((x, y) => x.name.length - y.name.length)[0].id };
    if (/^(wall|floor|ceiling|cabinet:)/.test(target)) return { color: COLOR_WORDS[word] };
  }
  return null;
}

/** 「亮一點／暗一點」: for each target, the nearest option that is lighter (or darker) than what is there now. */
function brightness(dir, targets, room) {
  const cat = catalog();
  const style = room.edits?.style?.name ?? room.baseStyle ?? '無印日式';
  const starter = !room.edits?.style && STARTER_LOOK[style];
  const now = effectiveMaterials(cat, starter ? (room.edits ?? {}) : { ...room.edits, style: room.edits?.style ?? { name: style } });
  const base = starter || {};
  const listOf = { wall: cat.WALLS, floor: cat.FLOORS, sofa: cat.SOFAS, rug: cat.RUGS };
  const out = [];
  for (const t of targets) {
    const part = t.startsWith('wall') ? 'wall' : t;
    const cur = now[t === 'wall:all' ? 'wall:north' : t];
    const curColor = cur ? cat[{ wall: 'WALLS', floor: 'FLOORS', sofa: 'SOFAS', rug: 'RUGS' }[part]]?.find((o) => `${part}/${o.n}` === cur)?.c : base[part];
    const list = listOf[part];
    if (!list || !curColor) continue;
    const L0 = lumOf(curColor);
    const ok = list.filter((o) => (dir < 0 ? lumOf(o.c) > L0 + 0.005 : lumOf(o.c) < L0 - 0.005));
    const pick = [...ok].sort((x, y) => (Number(y.s.includes(style)) - Number(x.s.includes(style))) || (Math.abs(lumOf(x.c) - L0) - Math.abs(lumOf(y.c) - L0)))[0];
    if (pick) out.push({ op: 'material', target: t, material: `${part}/${pick.n}` });
  }
  return out;
}
const MOOD_TARGETS = [[/牆/, 'wall:all'], [/地板|地面|地坪|地/, 'floor'], [/沙發/, 'sofa'], [/地毯/, 'rug']];
const BRIGHT = /亮一點|亮一些|明亮一點|太暗|淺一點|淺一些/, DARK = /暗一點|暗一些|太亮|深一點|深一些/;

/** Library-aware reading of one clause; null when it is not about the library (the phase-1 parser takes over). */
function libraryClause(text, room, geometry, items, ctx = {}) {
  const small = !!ctx.small;
  const cat = catalog();
  if (!cat) return null;
  const style = room.edits?.style?.name ?? room.baseStyle ?? '無印日式';
  // Style: 「換成侘寂風」「改成日式但保留沙發」「套用灰泥茶席」; the whole sentence decides what is kept.
  const look = cat.LOOKS.find((lk) => text.includes(lk.name));
  const named = styleNames(cat).find((n) => text.includes(n.replace(/風$/, ''))) ?? Object.entries(STYLE_ALIAS).find(([k]) => text.includes(k + '風') || text.includes('改成' + k) || text.includes('換成' + k))?.[1];
  if ((look || named) && /風|換成|改成|套用|整間/.test(text) && !SURFACE_WORDS.slice(0, 9).some(([re]) => re.test(text))) {
    const kept = [...new Set([...(ctx.protect ?? []), ...(PROTECT.test(text) || /只換沒改/.test(text) ? items.filter((i) => !i.finish && text.includes(i.label)).map((i) => i.key) : [])])];
    const keep = kept.length > 0 || /只換沒改/.test(text);
    const cmds = [{ op: 'style', style: look?.style ?? named, ...(look ? { look: look.name } : {}), mode: keep ? 'untouched' : 'all' }];
    const now = effectiveMaterials(cat, { ...room.edits, style: room.edits?.style ?? { name: style } });
    for (const k of kept) if (now[k]) cmds.unshift({ op: 'material', target: k, material: now[k] });
    return cmds;
  }
  // Mood: 「再溫暖一點」 → the tuning sliders (brightness is handled for the whole sentence in mockPlan)
  const mood = MOODS.filter(([re]) => re.test(text)).filter(([, v]) => !small || v.depth === undefined).reduce((a, [, v]) => ({ ...a, ...v }), null);
  const surfaceNamed = (small ? inferWalls(text, geometry, items) : explicitWalls(text)).length || SURFACE_WORDS.some(([re]) => re.test(text)) || /門板/.test(text);
  if (mood && !(surfaceNamed && /換|改|刷|漆/.test(text))) {
    const cmds = tune(cat, room.edits, style, mood);
    return cmds.length ? cmds : { error: '目前的配置已經最接近這個方向了。' };
  }
  // Surfaces: 「左牆換清水模」「窗戶那面牆改成清水模」「左牆跟右牆換奶茶色」「門板換深一點的木頭」「天花板漆白的」
  const walls = small ? inferWalls(text, geometry, items) : explicitWalls(text);
  if (!walls.length && /牆/.test(text) && /換|改|刷|漆|貼|鋪/.test(text) && QUALIFIED_WALL.test(text)) return { error: '聽不出是哪一面牆（可以說左牆、右牆、前牆或窗牆）。' };
  const surface = walls.length ? null : /門板/.test(text) ? 'cabinet:door' : SURFACE_WORDS.find(([re]) => re.test(text))?.[1];
  const targets = walls.length ? walls : surface ? [surface] : [];
  if (targets.length && /換|改|用|刷|漆|弄|貼|鋪/.test(text)) {
    // Plain 「牆換暖白」「地板換深色」 keep their phase-1 finish meaning when one matches.
    if (!walls.length && ['floor', 'wall:all'].includes(surface) && !/清水模|灰泥|大理石|水磨石|人字拼|拼花|水泥|胡桃|壁紙/.test(text)) {
      const phase1 = FINISHES[surface === 'wall:all' ? 'wall' : 'floor']?.options ?? [];
      if (materialOf(text, phase1)) return null;
    }
    const pick = materialFromText(text, targets[0], room, small);
    if (pick) return targets.map((t) => ({ op: 'material', target: t, ...pick }));
  }
  // Library pieces: 「窗邊加一張中古躺椅」
  if (/加|放/.test(text)) {
    const piece = Object.values(cat.FURN).sort((x, y) => y.n.length - x.n.length).find((f) => text.includes(f.n));
    if (piece) return { op: 'add', item: `lib:${piece.k}`, ...PLACE(text, geometry, 0.8, 0.8, small ? items : []) };
  }
  return null;
}

/** 「沙發換成皮的」: a material word several options share becomes a choice, never a guess. */
function chooseMaterial(clause, items) {
  const key = targetOf(clause, items), item = items.find((i) => i.key === key);
  const wanted = (clause.match(/(?:換成|改成|換|改)(.+)$/)?.[1] ?? '').replace(/[的了吧啊喔嗎]|材質|款式?|那種/g, '').trim();
  const cat = catalog();
  const options = [...(cat && /^(sofa|rug)$/.test(key ?? '') ? surfaceOptions(cat, key) : []), ...(item?.materials ?? [])];
  if (!options.length || !wanted) return null;
  const hits = options.filter((o) => o.name.includes(wanted));
  if (hits.length < 2) return null;
  return { text: clause, reason: `「${wanted}」有 ${hits.length} 種，請選一個。`, options: hits.slice(0, 4).map((o) => ({ label: o.name, cmd: { op: 'material', target: key, material: o.id } })) };
}

/** 「單椅轉過來對著沙發」: the first piece named turns to face the other. */
function faceClause(text, items, layout) {
  const m = text.match(/(.+?)(?:轉過來|轉過去|轉向|轉)?(?:對著|面向|朝向|面對)(.+)/);
  if (!m) return null;
  const subject = targetOf(m[1], items), object = targetOf(m[2], items);
  const s = subject && findPiece(layout, subject), o = object && findPiece(layout, object);
  if (!s || !o || subject === object) return null;
  const want = Math.atan2(o.x - s.x, o.z - s.z), turn = want - baseYaw(subject, layout);
  return { op: 'rotate', target: subject, ry: Math.atan2(Math.sin(turn), Math.cos(turn)) };
}

/**
 * Local rule-based planner: a fast lane for explicit commands (「拿掉地毯」「沙發往窗邊移 50 公分」「左牆換清水模」). It does
 * not try to understand colloquial speech: anything unclear is reported as unknown (in hybrid mode the model reads it).
 * `small` turns on the small-model helpers (OLLAMA_PROFILE=small): colloquial removal, brightness, facing, the anchor
 * of 「X旁邊」, same-sound typos, material families and candidate lists. Never calls the network.
 */
export function mockPlan(text, room, { small = false } = {}) {
  if (small) text = fixTypos(text);
  const geometry = roomLayout(room);
  const items = editableItems(room);
  const done = (commands, unknown, extra = {}) => ({ commands, unknown, choices: [], explanation: commands.length
    ? `我聽懂 ${commands.length} 項${unknown.length ? `，有 ${unknown.length} 段聽不懂` : ''}。先看預覽，按「套用」才會改。` : '這句話我還聽不懂。', provider: 'mock', ...extra });
  // Shared guards (any provider): undo is a button, not an edit; a thing the room does not have is never swapped for
  // the nearest piece.
  const stop = sentenceGuard(text, room, { small });
  if (stop) return { ...done([], stop.unknown), choices: stop.choices, stop: true };
  const protect = protectedKeys(text, items);
  const commands = [], unknown = [], choices = [];
  // small: 「感覺太暗了，牆跟地板都亮一點」 is about the whole sentence and the surfaces it names
  const dir = !small ? 0 : BRIGHT.test(text) ? -1 : DARK.test(text) && !/換|改|刷|漆/.test(text) ? 1 : 0;
  if (dir) {
    const named = MOOD_TARGETS.filter(([re]) => re.test(text)).map(([, t]) => t);
    const cmds = brightness(dir, named.length ? named : ['wall:all', 'floor'], room);
    if (cmds.length) commands.push(...cmds.map((c) => ({ ...c, said: text })));
    else unknown.push({ text, reason: dir < 0 ? '目前已經是最亮的選項了。' : '目前已經是最深的選項了。' });
  }
  for (const clause of clauses(text)) {
    if (dir && (BRIGHT.test(clause) || DARK.test(clause) || /太暗|太亮/.test(clause))) continue;
    // 「不過立燈留著」「其他牆不要動」: keeping something is not an edit (and 「不要」 is not removal).
    if (PROTECT.test(clause) && !/換成|改成|刷成|加|拿掉|移到|搬|轉/.test(clause.replace(PROTECT, ''))) continue;
    // 「A 轉過來對著 B」: the rules do not guess which piece turns; the small profile computes it, otherwise unknown.
    if (/對著|面向|朝向|面對/.test(clause)) {
      const facing = small ? faceClause(clause, items, geometry.layout) : null;
      if (facing) commands.push({ ...facing, said: clause });
      else unknown.push({ text: clause, reason: '聽不出要怎麼轉（可以說「單椅轉 45 度」）。' });
      continue;
    }
    let out = libraryClause(clause, room, geometry, items, { protect, small }) ?? parseClause(clause, room, items, geometry, small);
    if (out && !Array.isArray(out) && out.op === 'add' && ADDABLE[out.item]) {
      const a = ADDABLE[out.item];
      out = { ...out, ...PLACE(clause, geometry, a.size[0], a.size[1], small ? items : []) };
    }
    if (small && out.error && commands.at(-1)?.op === 'swap' && /^(再)?(小|大|圓|方|矮|高|長|短)(一點|一些|的)?$/.test(clause)) continue;   // 「茶几換小一點、圓的」
    if (small && out.error) { const pick = chooseMaterial(clause, items); if (pick) { choices.push(pick); continue; } }
    if (Array.isArray(out)) commands.push(...out.map((c) => ({ ...c, said: clause })));
    else if (out.error) unknown.push({ text: clause, reason: out.error });
    else commands.push({ ...out, said: clause });
  }
  // Nothing may touch a piece the sentence asked to keep (except keeping its material under a new style).
  const kept = commands.filter((c) => !protect.includes(c.target) || (c.op === 'material' && commands.some((x) => x.op === 'style')));
  return { ...done(kept, unknown), choices };
}

/**
 * Shared guard for every provider, before any rule or model: undo requests, and things the room does not have.
 * Returns null, or { unknown, choices } with no edit (candidates are offered, never applied).
 */
export function sentenceGuard(text, room, { small = false } = {}) {
  const geometry = roomLayout(room);
  const items = editableItems(room);
  if (UNDO_WORDS.test(text) && !targetOf(text, items)) return { unknown: [{ text, reason: '要復原剛剛的修改，請按上方的「復原上一步」。' }], choices: [] };
  const missing = missingThings(text, room, geometry.layout);
  if (!missing.length) return null;
  const label = (m) => items.find((i) => i.key === m.near)?.label;
  const choices = missing.filter((m) => m.near).map((m) => {
    const alt = mockPlan(text.split(m.noun).join(label(m)), room, { small });
    return { text, reason: `房間裡沒有${m.noun}，你是指${label(m)}嗎？`, options: alt.commands.map(({ said, ...cmd }) => ({ label: label(m), cmd })) };
  }).filter((c) => c.options.length);
  return { unknown: missing.map((m) => ({ text, reason: m.reason ?? (m.near ? `房間裡沒有${m.noun}，你是指${label(m)}嗎？` : `房間裡沒有${m.noun}，這句不會改任何東西。`) })), choices };
}

/**
 * A compact description of the room for a model. Lists only what the sentence can need (surface options when it
 * changes something, library pieces when it adds, styles when it talks about style), so small models stay fast.
 */
export function roomBrief(room, text = '') {
  const geometry = roomLayout(room);
  const r2 = (v) => Math.round(v * 100) / 100;
  return {
    space: room.space, size: { w: geometry.room.w, d: geometry.room.d },
    items: editableItems(room).filter((i) => !i.finish).map((i) => ({ key: i.key, label: i.label,
      ...(i.piece ? { x: r2(i.piece.x), z: r2(i.piece.z), turnDeg: Math.round((i.piece.turn ?? 0) * 180 / Math.PI) } : {}),
      ...(i.movable ? { movable: true } : {}), ...(i.fixed ? { fixed: true } : {}), ...(i.removed ? { removed: true } : {}),
      ...(i.variants.length > 1 ? { variants: i.variants.map((v) => v.name) } : {}), ...(i.materials.length ? { materials: i.materials.map((m) => m.name) } : {}) })),
    walls: wallFacts(room, geometry),
    addable: Object.fromEntries(Object.entries(ADDABLE).map(([k, a]) => [k, a.label])),
    ...libraryBrief(room, text),
  };
}
/**
 * Each wall's position and what is on it or against it, so a model can resolve 「沙發後面那面牆」「窗戶那面牆」「門那面牆」
 * itself: { 'wall:west': '左邊；靠牆：沙發（背靠這面牆）', ... }. Facts only, no instructions.
 */
export function wallFacts(room, geometry = roomLayout(room)) {
  const { w, d } = geometry.room;
  const facts = { 'wall:north': ['後方（離門最遠）'], 'wall:south': ['前方'], 'wall:west': ['左邊'], 'wall:east': ['右邊'] };
  if (geometry.window && !geometry.window.none) facts['wall:north'].push('有窗戶');
  const door = doorZone(geometry);
  const nearest = (x, z, sx = 0.4, sz = 0.4) => [[x - sx / 2 + w / 2, 'wall:west'], [w / 2 - x - sx / 2, 'wall:east'], [z - sz / 2 + d / 2, 'wall:north'], [d / 2 - z - sz / 2, 'wall:south']].sort((a, b) => a[0] - b[0])[0];
  if (door) facts[nearest(door.x, door.z, door.sx, door.sz)[1]].push('有門');
  const against = {};
  for (const i of editableItems(room).filter((x) => !x.finish && x.piece && !x.removed)) {
    const [gap, wall] = nearest(i.piece.x, i.piece.z, i.piece.sx ?? 0.4, i.piece.sz ?? 0.4);
    if (gap <= 0.35) (against[wall] ??= []).push(i.key === 'sofa' || i.key === 'bed' ? `${i.label}（背靠這面牆）` : i.label);
  }
  for (const [wall, list] of Object.entries(against)) facts[wall].push(`靠牆：${list.join('、')}`);
  return Object.fromEntries(Object.entries(facts).map(([k, v]) => [k, v.join('；')]));
}
function libraryBrief(room, text) {
  const cat = catalog();
  if (!cat) return {};
  const all = !text;
  const names = (target) => surfaceOptions(cat, target).map((o) => o.name);
  return {
    ...(all || /換|改|刷|弄|材|色|貼|鋪/.test(text) ? { surfaces: { wall: names('wall:north'), floor: names('floor'), ceiling: names('ceiling'),
      'cabinet:door': names('cabinet:door'), 'cabinet:top': names('cabinet:top'), 'cabinet:handle': names('cabinet:handle'), sofa: names('sofa') } } : {}),
    ...(all || /風|格|感覺|式|改成|換成/.test(text) ? { styles: styleNames(cat) } : {}),
    ...(all || /加|放|擺|多一/.test(text) ? { library: Object.values(cat.FURN).map((f) => f.n) } : {}),
    currentStyle: room.edits?.style?.name ?? room.baseStyle ?? null,
    locked: room.edits?.locked ?? [],
  };
}
/** Why the live model was not used, in the homeowner's words. */
export const FALLBACK_REASONS = { nokey: '模型沒有開啟', off: '模型沒有開啟', network: '連不到模型服務', unreachable: '連不到本機 Ollama',
  timeout: '本機模型回應逾時', badformat: '模型回傳的格式不對', failed: '模型暫時無法使用', busy: '模型忙碌中' };

/* ---------- turning a model's answer into valid commands ---------- */

// Common colour words → paint colours, for colours the library does not have (they become custom colours).
const COLOR_WORDS = { 暖白: '#f5ede0', 米白: '#efe6d6', 奶油白: '#f3e9d6', 白: '#f5f3ee', 米色: '#e2d6c2', 米: '#e2d6c2', 奶茶: '#e6d3bd', 淺灰: '#dcdcd8', 深灰: '#5d6168', 灰: '#9e9e9a',
  炭黑: '#3b3b3e', 黑: '#2b2b2b', 灰綠: '#c9d3c3', 墨綠: '#4f6b58', 橄欖綠: '#8d9068', 淺綠: '#cfe0c8', 綠: '#7f9a7a', 霧藍: '#c7d3db', 淺藍: '#c7dbe8', 天藍: '#a9cbe3',
  靛藍: '#39547a', 深藍: '#2f4a6b', 藍: '#5b7fa6', 磚紅: '#a64c42', 紅: '#b0463c', 粉紅: '#e8b4b8', 粉: '#e8c4c4', 橘: '#d98b4a', 芥末黃: '#c9a24a', 黃: '#e8cf7a',
  咖啡: '#6b4a33', 棕: '#7a5a40', 木色: '#c9a77c', 紫: '#8e7aa8', 陶土: '#d9a687' };
const NOISE = /(的|色|顏色|系|那種|一點|壁紙|塗料|油漆|乳膠漆|木皮|烤漆|平頂|檯面|把手|木地板|地板|門片|\s)/g;
const norm = (s) => String(s ?? '').replace(/^[a-z]+\//, '').replace(NOISE, '');
const WALL_ALIAS = { left: 'west', right: 'east', back: 'north', window: 'north', front: 'south', all: 'all', 左: 'west', 右: 'east', 後: 'north', 窗: 'north', 前: 'south' };
// Traditional Chinese only: no simplified characters and no English words or raw keys (wall:west).
const isTraditional = (s) => /[一-鿿]/.test(s) && !/[这个们为说没对应发换转让设样还么吗进运]/.test(s) && !/[A-Za-z]{3,}/.test(s);
/** One short sentence: models sometimes keep talking. */
const firstSentence = (s) => { const t = s.trim(); const cut = t.search(/[。！？]/); return cut > 0 && t.length > 40 ? t.slice(0, cut + 1) : t; };

/** Best option(s) for a name: exact, then normalised equal, then contains. Several equally good ones become a choice. */
function bestOptions(query, options) {
  const q = norm(query);
  if (!q) return [];
  const exact = options.filter((o) => o.id === query || o.name === query);
  if (exact.length) return exact;
  const eq = options.filter((o) => norm(o.name) === q);
  if (eq.length) return eq;
  return options.filter((o) => norm(o.name).includes(q) || (q.length >= 2 && q.includes(norm(o.name)) && norm(o.name).length >= 2));
}

/** Resolve a target the model wrote ('左牆', 'wall:left', '沙發', 'sofa') to a key of this room. */
function resolveTarget(raw, items) {
  if (!raw) return null;
  const t = String(raw).trim();
  if (items.some((i) => i.key === t)) return t;
  if (/^wall:\w+(\/\w+)+$/i.test(t)) return 'wall:all';   // a list of sides copied from the brief means every wall
  const wall = t.match(/^wall(?::|_|\s)?(\w+)?$/i);
  if (wall) return wall[1] ? `wall:${WALL_ALIAS[wall[1].toLowerCase()] ?? wall[1].toLowerCase()}` : 'wall:all';
  const surface = /左.*牆/.test(t) ? 'wall:west' : /右.*牆/.test(t) ? 'wall:east' : /(窗|後).*牆/.test(t) ? 'wall:north' : /前.*牆/.test(t) ? 'wall:south'
    : SURFACE_WORDS.find(([re]) => re.test(t))?.[1] ?? null;
  if (surface) return surface;
  if (/^(floor|ceiling)$/i.test(t)) return t.toLowerCase();
  if (/^cabinet:(door|top|handle)$/.test(t)) return t;
  return targetOf(t, items) ?? items.find((i) => i.label === t)?.key ?? null;
}

/**
 * Normalise a model's plan: relative moves (dx/dz in cm) and place words become positions, degrees become angles,
 * names are matched to the room's options (several matches become a choice), colours missing from the library become
 * custom colours, and an explanation that is not in Traditional Chinese is rewritten. Everything still goes through validate().
 * @returns {{commands:object[], unknown:{text,reason}[], choices:{text,reason,options:{label,cmd}[]}[], explanation:string}}
 */
export function normalizeModelPlan(body, room, text = '', { small = false } = {}) {
  const geometry = roomLayout(room);
  const items = editableItems(room);
  const cat = catalog();
  const commands = [], unknown = [...(Array.isArray(body?.unknown) ? body.unknown.filter((u) => u?.text) : [])], choices = [];
  const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  const cm = (v) => { const n = num(v); return n === null ? null : Math.abs(n) > 0 && Math.abs(n) < 5 ? n : n / 100; };   // < 5 means the model already wrote metres
  for (const c of Array.isArray(body?.commands) ? body.commands : []) {
    if (!c || !OPS_FOR_MODEL.includes(c.op)) continue;
    const said = c.said ?? text;
    const target = resolveTarget(c.target, items);
    const piece = target ? findPiece(geometry.layout, target) : null;
    const item = items.find((i) => i.key === target);
    const miss = (reason) => unknown.push({ text: said, reason });
    if (c.op === 'move') {
      if (!piece) { miss(`找不到要移動的家具（${c.target ?? '沒有指定'}）。`); continue; }
      if (c.place) {
        const placed = parseClause(`${item?.label ?? target}放到${c.place}`, room, items, geometry);
        if (placed.op === 'move') { commands.push({ ...placed, target }); continue; }
      }
      const dx = cm(c.dx), dz = cm(c.dz), x = num(c.x), z = num(c.z);
      if (dx !== null || dz !== null) commands.push({ op: 'move', target, x: Math.round((piece.x + (dx ?? 0)) * 1000) / 1000, z: Math.round((piece.z + (dz ?? 0)) * 1000) / 1000 });
      else if (x !== null || z !== null) commands.push({ op: 'move', target, x: x ?? piece.x, z: z ?? piece.z });
      else miss('聽不出要移到哪裡。');
    } else if (c.op === 'rotate') {
      if (!piece) { miss(`找不到要轉的家具（${c.target ?? '沒有指定'}）。`); continue; }
      const deg = num(c.deg), ry = num(c.ry);
      if (deg !== null) commands.push({ op: 'rotate', target, ry: (piece.turn ?? 0) + deg * Math.PI / 180 });
      else if (ry !== null) commands.push({ op: 'rotate', target, ry: ry > 2 * Math.PI + 0.1 ? ry * Math.PI / 180 : ry });
      else miss('聽不出要轉幾度。');
    } else if (c.op === 'remove' || c.op === 'restore') {
      if (!target) { miss(`找不到「${c.target ?? ''}」。`); continue; }
      commands.push({ op: c.op, target });
    } else if (c.op === 'add') {
      const name = String(c.item ?? c.target ?? '');
      const key = ADDABLE[name] ? name : Object.entries(ADDABLE).find(([, a]) => a.label === name || name.includes(a.label))?.[0]
        ?? Object.entries(ADD_WORDS).find(([, words]) => words.some((w) => name.includes(w)))?.[0];
      const lib = !key && cat ? (cat.FURN[name.replace(/^lib:/, '')] ? name.replace(/^lib:/, '') : Object.values(cat.FURN).find((f) => f.n === name || name.includes(f.n) || f.n.includes(name))?.k) : null;
      if (!key && !lib) { miss(`物件庫沒有「${name}」。`); continue; }
      const size = key ? ADDABLE[key].size : [0.8, 0.8];
      // 「沙發旁邊再加…」: the sentence's anchor decides where it goes, whatever place word the model chose
      const anchored = small && /旁邊|旁|附近|邊上/.test(text) && targetOf(text.split(/旁邊|旁|附近|邊上/)[0], items);
      const where = anchored ? PLACE(text, geometry, size[0], size[1], items) : c.place ? PLACE(String(c.place), geometry, size[0], size[1]) : {};
      commands.push({ op: 'add', item: key ?? `lib:${lib}`, ...where });
    } else if (c.op === 'swap') {
      if (!item) { miss(`找不到「${c.target ?? ''}」。`); continue; }
      const v = num(c.variant);
      const byName = typeof c.variant === 'string' ? item.variants.findIndex((x) => x.name.includes(c.variant) || c.variant.includes(x.name.split(' ')[0])) : -1;
      const index = v !== null && item.variants[v] ? v : byName;
      if (index >= 0) commands.push({ op: 'swap', target, variant: index });
      else miss(`${item.label}沒有這一款。`);
    } else if (c.op === 'material') {
      if (!target) { miss(`找不到要換材質的地方（${c.target ?? ''}）。`); continue; }
      const surfaceTarget = target === 'wall:all' ? 'wall:north' : target;
      const options = [...(cat && /^(wall|floor|ceiling|cabinet:|sofa|rug)/.test(surfaceTarget) ? surfaceOptions(cat, surfaceTarget) : []), ...(item?.materials ?? [])];
      const wanted = c.material ?? c.color ?? '';
      let hit = bestOptions(wanted, options);
      // the same name twice (library 灰綠 and the phase-1 灰綠乳膠漆) is one option: the library one, listed first
      hit = hit.filter((o, i) => hit.findIndex((x) => norm(x.name) === norm(o.name)) === i);
      const colorWord = /^#[0-9a-f]{6}$/i.test(String(c.color ?? '')) || COLOR_WORDS[norm(wanted)];
      if (!hit.length && !colorWord && norm(wanted).length >= 2) hit = options.filter((o) => norm(o.name).length === norm(wanted).length && editDistance(norm(o.name), norm(wanted)) === 1);
      hit = hit.filter((o, i) => hit.findIndex((x) => norm(x.name) === norm(o.name)) === i);
      const fromText = small && hit.length !== 1 && text && /^(wall|floor|ceiling|cabinet:)/.test(surfaceTarget) ? materialFromText(text, target, room, true) : null;
      if (fromText) commands.push({ op: 'material', target, ...fromText });
      else if (hit.length === 1) commands.push({ op: 'material', target, material: hit[0].id });
      else if (hit.length > 1) choices.push({ text: said, reason: `「${wanted}」有 ${hit.length} 個接近的選項，請選一個。`, options: hit.slice(0, 4).map((o) => ({ label: o.name, cmd: { op: 'material', target, material: o.id } })) });
      else {
        const hex = /^#[0-9a-f]{6}$/i.test(String(c.color ?? '')) ? c.color : COLOR_WORDS[norm(wanted)] ?? Object.entries(COLOR_WORDS).sort((a, b) => b[0].length - a[0].length).find(([k]) => norm(wanted).includes(k))?.[1];
        if (hex && /^(wall|floor|ceiling|cabinet:)/.test(surfaceTarget)) commands.push({ op: 'material', target, color: hex.toLowerCase() });
        else miss(`材質庫沒有「${wanted}」。`);
      }
    } else if (c.op === 'style') {
      if (!cat) { miss('風格庫還沒載入。'); continue; }
      const names = styleNames(cat), q = String(c.style ?? '').replace(/風$/, '').trim();
      const exact = names.filter((n) => n === c.style || n === q);
      const near = exact.length ? exact : names.filter((n) => n.includes(q) || (STYLE_ALIAS[q] && n === STYLE_ALIAS[q]));
      const mode = /untouched|keep|保留/.test(String(c.mode ?? '')) ? 'untouched' : 'all';
      const look = c.look && cat.LOOKS.some((lk) => lk.name === c.look) ? { look: c.look } : {};
      if (near.length === 1) commands.push({ op: 'style', style: near[0], ...look, mode });
      else if (near.length > 1) choices.push({ text: said, reason: `「${c.style}」可以是 ${near.join('、')}，請選一個。`, options: near.map((n) => ({ label: n, cmd: { op: 'style', style: n, mode } })) });
      else miss(`風格庫沒有「${c.style ?? ''}」。`);
    }
  }
  // the phase-1 'wall' finish only takes its own finishes; a library material or a colour goes on every wall
  for (const [i, c] of commands.entries()) if (c.op === 'material' && c.target === 'wall' && (c.color || String(c.material ?? '').startsWith('wall/'))) commands[i] = { ...c, target: 'wall:all' };
  const fitted = text ? fitToSentence(commands, text, room, items, geometry, small) : commands;
  const dropped = commands.length - fitted.length;
  commands.splice(0, commands.length, ...fitted);
  if (!commands.length && !choices.length && !unknown.length) unknown.push({ text, reason: dropped ? '模型給的修改和這句話對不上，沒有採用。' : '模型沒有給出可以用的修改。' });
  const explanation = isTraditional(String(body?.explanation ?? '')) ? firstSentence(String(body.explanation))
    : commands.length ? `我理解成：${commands.map((c) => describe(c, room)).join('、')}。` : '這句話我沒辦法轉成修改。';
  return { commands, unknown, choices, explanation };
}
const OPS_FOR_MODEL = ['move', 'rotate', 'remove', 'restore', 'add', 'swap', 'material', 'style'];

/** The words that must be in the sentence for each kind of edit (a model edit without them was not asked for). */
const OP_WORDS = { move: /移|搬|挪|推|拉|放到|放在|靠|往|擺到|擺在|對調|過去|過來/, rotate: /轉|對著|面向|朝|面對|度/, remove: new RegExp(`${REMOVE_WORDS.source}|${REMOVE_SMALL.source}|不要`),
  restore: /放回|加回|恢復|拿回|找回/, add: /加|放|添|多一|再一|擺|買/, swap: /換|改|小一|大一|圓|方|款/,
  material: /換|改|刷|漆|弄|貼|鋪|色|一點|一些|材質|太暗|太亮|木頭/, style: /風|套用|整間|換成|改成/ };
/**
 * Shared guard for any model: keep only what the sentence asked for. The kind of edit and the thing it is on must be in
 * the sentence (mood sentences such as 「再溫暖一點」 may touch any surface), one style per sentence, and pieces the
 * sentence keeps are left alone (a new style then keeps their material). With `small` (small-model profile) it also
 * corrects the model from the text: walls the sentence names or describes replace the model's walls, and the sentence's
 * own material word wins.
 */
function fitToSentence(commands, text, room, items, geometry, small = false) {
  const cat = catalog();
  const names = (i) => [i.label, ...(SYNONYMS[i.key.split(':')[0]] ?? [])].filter(Boolean);
  const mentioned = new Set(items.filter((i) => names(i).some((w) => text.includes(w))).map((i) => i.key));
  const mood = (MOODS.some(([re]) => re.test(text)) || BRIGHT.test(text) || DARK.test(text)) && !/換|改|刷|漆/.test(text);
  const named = (t) => t.startsWith('wall') ? /牆/.test(text) : t === 'floor' ? /地板|地面|地坪|地磚|地版/.test(text) : t === 'ceiling' ? /天花/.test(text)
    : t.startsWith('cabinet:') ? /櫃|門板|門片|把手|檯面/.test(text) : mentioned.has(t);
  const hasStyle = /風|套用|整間/.test(text) || (cat && styleNames(cat).some((n) => text.includes(n.replace(/風$/, '')))) || Object.keys(STYLE_ALIAS).some((k) => text.includes(k));
  let out = commands.filter((c) => {
    if (!OP_WORDS[c.op]?.test(text)) return false;
    if (c.op === 'style') return hasStyle;
    if (c.op === 'add') return true;
    if (c.op === 'material') return mood || named(c.target);
    return mentioned.has(c.target);
  });
  // One style per sentence (the first one the model gave).
  out = out.filter((c, i) => c.op !== 'style' || out.findIndex((d) => d.op === 'style') === i);
  // Pieces the sentence keeps (「沙發不要換」「立燈留著」) get no edit; a new style then only changes untouched parts and keeps their material.
  const protect = protectedKeys(text, items);
  if (protect.length) {
    const styled = out.some((c) => c.op === 'style');
    out = out.filter((c) => !protect.includes(c.target) || (styled && c.op === 'material'));
    if (styled && cat) {
      const now = effectiveMaterials(cat, { ...room.edits, style: room.edits?.style ?? { name: room.baseStyle ?? '無印日式' } });
      out = out.map((c) => (c.op === 'style' ? { ...c, mode: 'untouched' } : c));
      for (const k of protect) if (now[k] && !out.some((c) => c.op === 'material' && c.target === k)) out.unshift({ op: 'material', target: k, material: now[k] });
    }
  }
  if (!small) return out;
  // small-model profile: walls the sentence names or describes replace the model's walls (one command per wall)
  const walls = inferWalls(text, geometry, items);
  if (walls.length) {
    const wallCmds = out.filter((c) => c.op === 'material' && c.target.startsWith('wall'));
    if (wallCmds.length) out = [...out.filter((c) => !wallCmds.includes(c)), ...walls.map((w) => ({ ...wallCmds[0], target: w }))];
  }
  // small-model profile: the sentence's own material word first, per surface, from the clause that names it
  if (!mood) {
    const parts = clauses(text);
    out = out.map((c) => {
      if (c.op !== 'material' || !/^(wall|floor|ceiling|cabinet:)/.test(c.target)) return c;
      const clause = parts.find((p) => (c.target.startsWith('wall') ? /牆/.test(p) : named(c.target) && (c.target === 'floor' ? /地/.test(p) : c.target === 'ceiling' ? /天花/.test(p) : /櫃|門|把手|檯面/.test(p)))) ?? text;
      const pick = materialFromText(clause, c.target, room, true);
      if (!pick) return c;
      const { material, color, ...rest } = c;
      return { ...rest, ...pick };
    });
  }
  return out;
}

async function askModel(text, room, fetchImpl, endpoint, extra = {}) {
  const res = await fetchImpl(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, room: roomBrief(room, text), ...extra }) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !Array.isArray(body.commands)) return { error: body.error ?? `http ${res.status}` };
  return { body, model: typeof body.provider === 'string' ? body.provider : null };
}

/**
 * Words the rules do not really read (sides, nearness, cabinet parts, degree words, “but / don't / just now”). A sentence
 * with any of them goes to the model whole (in the small profile with the rules' reading as context) instead of trusting the rules.
 */
export const DEFER_WORDS = /[左右前後]|旁邊|對面|門板|把手|一點點|不過|可是|但|不要|先別|剛剛|剛才/;
const sameEdit = (a, b) => a.op === b.op && (a.target ?? a.item) === (b.target ?? b.item)
  && (a.op !== 'material' || (a.material ?? a.color) === (b.material ?? b.color)) && (a.op !== 'style' || a.style === b.style);

/**
 * Plan edits with the chosen provider:
 *   'mock'   local rules only (default; never calls the network)
 *   'live'   the model only (/api/edit-room), its answer normalised
 *   'hybrid' rules first, as a fast lane for explicit commands. The whole sentence goes to the model when the rules did not
 *            understand part of it or it has words the rules do not read (DEFER_WORDS); the model's reading is used and
 *            rule readings it replaced are listed in `conflicts`. Each command says `via`: 'rule', 'model' or 'both'.
 * Every provider passes the same guards: sentenceGuard (undo, things the room does not have) before, normalizeModelPlan
 * (names, one-character typos, the sentence filter) after.
 * `profile: 'small'` (OLLAMA_PROFILE=small, the server default for Ollama; OLLAMA_PROFILE=standard for a strong model) adds:
 *   the rules' reading as context for the model (not after negation words), the rules' colloquial helpers (mockPlan small),
 *   and rules over the model: the rules' pick among the model's candidates, the rules' answer when the model is silent,
 *   explicit numbers from the rules over the model's, duplicates resolved towards the rules, and the text corrections of
 *   fitToSentence.
 * `fast` asks the server for its fast model. Model failures fall back to the rules and `fallback` says why.
 */
export async function planEdits(text, room, { provider = 'mock', fetchImpl = globalThis.fetch, endpoint = '/api/edit-room', fast = false, profile = 'standard' } = {}) {
  const small = profile === 'small';
  if (small) text = fixTypos(text);
  const rules = mockPlan(text, room, { small });
  const tag = (list, via) => list.map((c) => ({ ...c, via }));
  const ruleOnly = (extra = {}) => ({ ...rules, commands: tag(rules.commands, 'rule'), choices: rules.choices ?? [], conflicts: [], profile, ...extra });
  if (provider === 'mock' || !fetchImpl) return ruleOnly();
  // Things the room does not have, and undo requests: answered here for every provider, the model is not asked.
  if (rules.stop) return ruleOnly({ provider: provider === 'hybrid' ? 'hybrid' : 'live' });
  const hybrid = provider === 'hybrid';
  const deferred = hybrid && DEFER_WORDS.test(text);
  if (hybrid && !rules.unknown.length && !deferred) return ruleOnly({ provider: 'hybrid' });
  const strip = ({ said, ...c }) => c;
  // small only: the rules' reading as context. Never after 「不要／先別／可是／但／不過」: it is easily wrong there.
  const handled = small && hybrid && !NEGATION.test(text) ? rules.commands.map((c) => describe(strip(c), room)) : [];
  try {
    const got = await askModel(text, room, fetchImpl, endpoint, { ...(handled.length ? { handled } : {}), ...(fast ? { fast: true } : {}) });
    if (got.error) return ruleOnly({ fallback: got.error });
    const n = normalizeModelPlan(got.body, room, text, { small });
    if (!hybrid) return { commands: tag(n.commands, 'model'), unknown: n.unknown, choices: n.choices, conflicts: [], explanation: n.explanation, provider: 'live', model: got.model, profile };
    const why = deferred ? '這句有規則不擅長的說法，整句交給模型。' : '有規則聽不懂的部分，整句交給模型。';
    const viaOf = (c) => (rules.commands.some((r) => sameEdit(strip(r), c)) ? 'both' : 'model');
    if (!small) {
      // The model's reading is used as it is; only an exact repeat (same op on the same thing) is dropped.
      const commands = n.commands.filter((c, i) => !n.commands.slice(0, i).some((d) => d.op === c.op && (d.target ?? d.item ?? d.style) === (c.target ?? c.item ?? c.style) && c.op !== 'add'))
        .map((c) => ({ ...c, via: viaOf(c) }));
      const conflicts = rules.commands.filter((r) => !commands.some((c) => sameEdit(strip(r), c))).map((r) => describe(strip(r), room));
      return { commands, unknown: n.unknown, choices: n.choices, conflicts, explanation: why + n.explanation, provider: 'hybrid', model: got.model, profile };
    }
    // ---- small-model profile: the rules correct the model ----
    // No edits, no candidates and no reason of its own: the model did not answer, it did not disagree. Keep the rules.
    const silent = !n.commands.length && !n.choices.length && !(Array.isArray(got.body.unknown) && got.body.unknown.some((u) => u?.text));
    if (silent && rules.commands.length) return ruleOnly({ provider: 'hybrid', model: got.model, explanation: '模型沒有給出修改，沿用規則的理解。' + rules.explanation });
    // The model is unsure between candidates and the rules chose one of them: take the rules' choice.
    const choices = [], picked = [];
    for (const choice of n.choices) {
      const hit = rules.commands.find((r) => choice.options.some((o) => sameEdit(strip(r), o.cmd)));
      if (hit) picked.push(hit); else choices.push(choice);
    }
    const fromRules = [...picked, ...(picked.length ? rules.commands.filter((r) => !picked.includes(r) && r.op === 'material' && r.target === 'sofa' && picked.some((p) => p.op === 'style')) : [])];
    const merged = [...tag(fromRules.map(strip), 'rule'), ...n.commands.map((c) => ({ ...c, via: viaOf(c) }))];
    // A move or turn the rules read (from explicit numbers, directions and place words) beats the model's for that piece,
    // when the rules understood the whole sentence (「往右挪一點點，大概 30cm」: the part they missed changes the distance).
    const sure = rules.unknown.length ? [] : rules.commands.filter((r) => r.op === 'move' || r.op === 'rotate');
    for (const [i, c] of merged.entries()) {
      const r = sure.find((x) => x.op === c.op && x.target === c.target);
      if (r) merged[i] = { ...strip(r), via: JSON.stringify(strip(r)) === JSON.stringify((({ via, ...x }) => x)(c)) ? 'both' : 'rule' };
    }
    // One move / turn / material per piece and one style per sentence: keep the version that agrees with the rules.
    const exact = (c) => rules.commands.some((r) => JSON.stringify(strip(r)) === JSON.stringify((({ via, ...x }) => x)(c)));
    const commands = merged.filter((c) => {
      if (!['move', 'rotate', 'material', 'swap', 'style'].includes(c.op)) return true;
      const same = merged.filter((d) => d.op === c.op && d.target === c.target);
      return same.length < 2 || (same.find(exact) ?? same[0]) === c;
    });
    const conflicts = rules.commands.filter((r) => !commands.some((c) => sameEdit(strip(r), c))).map((r) => describe(strip(r), room));
    return { commands, unknown: n.unknown, choices, conflicts, explanation: why + n.explanation, provider: 'hybrid', model: got.model, profile };
  } catch {
    return ruleOnly({ fallback: 'network' });
  }
}
