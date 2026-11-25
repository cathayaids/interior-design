// 「用一句話改」：把屋主的一句話變成 EditCommand 清單。AI 只提議，不直接改資料；每一條都還要經過 validate() 才寫入。
// 預設用本機的規則解析（mock）。真實模型走 /api/edit-room，回傳同一種格式；沒有金鑰或沒開啟時退回 mock。

import { roomLayout, quarter } from './layout.js';
import { catalog, doorZone, editableItems, findPiece, solidPieces } from './edit-commands.js';
import { effectiveMaterials, styleNames, surfaceOptions } from './style-library.js';
import { tune } from './style-advisor.js';
import { ADDABLE, FINISHES } from './furniture-catalog.js';
import { roomEntry } from './layout.js';

/** Words people use for each piece, longest first when matched. */
const SYNONYMS = {
  sofa: ['沙發'], chair: ['單椅', '休閒椅', '閱讀椅', '椅子'], table: ['茶几', '咖啡桌'], bed: ['床鋪', '床'],
  dtable: ['餐桌'], desk: ['書桌', '工作桌'], rug: ['地毯'], lamp: ['立燈', '落地燈'], sidetable: ['邊几'], plant: ['盆栽', '植物'],
  sideboard: ['低櫃', '斗櫃', '備餐櫃', '矮櫃'], counter: ['流理台', '廚具'], vanity: ['洗手台', '浴櫃'], toilet: ['馬桶'], shower: ['淋浴間', '淋浴'],
  wall: ['牆面', '牆壁', '牆'], floor: ['地板', '地面', '地坪'], cabinet: ['櫃體', '系統櫃', '衣櫃', '書櫃門片', '櫃子'],
};
const ADD_WORDS = { lamp: ['立燈', '落地燈', '燈'], plant: ['盆栽', '植物'], sidetable: ['邊几'], bookshelf: ['高書櫃', '書櫃', '書架'], armchair: ['單椅', '椅子'] };
const DIRS = { 左: [-1, 0], 右: [1, 0], 窗邊: [0, -1], 窗戶: [0, -1], 後: [0, -1], 裡: [0, -1], 前: [0, 1], 門口: [0, 1], 外: [0, 1] };
const MAT_TRIM = /(乳膠漆|木地板|地板|地坪|門片|檯面|木皮|烤漆|絨布|布)$/;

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
function parseClause(text, room, items, geometry) {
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
  if (/拿掉|移除|不要|刪掉|去掉|撤掉/.test(text)) return target ? { op: 'remove', target } : { error: '要拿掉哪一件？' };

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
    const dist = distance(text);
    const dirWord = Object.keys(DIRS).find((k) => text.includes('往' + k) || text.includes('向' + k) || (dist && text.includes(k)));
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
const PLACE = (text, geometry, sx, sz) => {
  const { room: { w, d }, window } = geometry;
  const L = -w / 2 + sx / 2, R = w / 2 - sx / 2, B = -d / 2 + sz / 2, F = d / 2 - sz / 2;
  let xs, zs;
  const span = (a, b) => { const out = []; for (let v = a; a <= b ? v <= b + 1e-9 : v >= b - 1e-9; v += a <= b ? 0.1 : -0.1) out.push(v); return out; };
  if (/窗邊|窗前|靠窗/.test(text) && !window.none) {
    const mid = (window.x0 + window.x1) / 2;
    xs = span(mid, Math.min(R, window.x1)).flatMap((x, i) => [x, mid - (x - mid)]).filter((x, i, a) => x >= L && x <= R && a.indexOf(x) === i);
    zs = span(B + 0.02, Math.min(F, -d / 2 + 1.6));
  } else if (/左邊|左牆/.test(text)) { xs = [L, L + 0.1, L + 0.2]; zs = span(0, F).flatMap((z) => [z, -z]).filter((z) => z >= B); }
  else if (/右邊|右牆/.test(text)) { xs = [R, R - 0.1, R - 0.2]; zs = span(-d / 4, B).concat(span(-d / 4, F)); }
  else if (/角落/.test(text)) { xs = span(R, R - 0.6).concat(span(L, L + 0.6)); zs = span(B, B + 0.6); }
  else return {};
  const solids = solidPieces(geometry), door = doorZone(geometry);
  const hit = (a, b) => b && Math.abs(a.x - b.x) < (a.sx + b.sx) / 2 && Math.abs(a.z - b.z) < (a.sz + b.sz) / 2;
  for (const z of zs) for (const x of xs) {
    const p = { x, z, sx, sz };
    if (!solids.some((s) => hit(p, s)) && !hit(p, door)) return { x: Math.round(x * 1000) / 1000, z: Math.round(z * 1000) / 1000 };
  }
  return {};
};
/** Library-aware reading of one clause; null when it is not about the library (the phase-1 parser takes over). */
function libraryClause(text, room, geometry, items) {
  const cat = catalog();
  if (!cat) return null;
  const style = room.edits?.style?.name ?? room.baseStyle ?? '無印日式';
  // Style: 「換成侘寂風」「改成日式但保留沙發」「套用灰泥茶席」
  const look = cat.LOOKS.find((lk) => text.includes(lk.name));
  const named = styleNames(cat).find((n) => text.includes(n.replace(/風$/, ''))) ?? Object.entries(STYLE_ALIAS).find(([k]) => text.includes(k + '風') || text.includes('改成' + k) || text.includes('換成' + k))?.[1];
  if ((look || named) && /風|換成|改成|套用|整間/.test(text) && !SURFACE_WORDS.slice(0, 9).some(([re]) => re.test(text))) {
    const keep = /保留|只換沒改|不要動/.test(text);
    const cmds = [{ op: 'style', style: look?.style ?? named, ...(look ? { look: look.name } : {}), mode: keep ? 'untouched' : 'all' }];
    const kept = keep ? items.filter((i) => !i.finish && text.includes(i.label)).map((i) => i.key) : [];
    const now = effectiveMaterials(cat, { ...room.edits, style: room.edits?.style ?? { name: style } });
    for (const k of kept) if (now[k]) cmds.unshift({ op: 'material', target: k, material: now[k] });
    return cmds;
  }
  // Mood: 「再溫暖一點」「深一點」 → the tuning sliders
  const mood = MOODS.filter(([re]) => re.test(text)).reduce((a, [, v]) => ({ ...a, ...v }), null);
  if (mood) {
    const cmds = tune(cat, room.edits, style, mood);
    return cmds.length ? cmds : { error: '目前的配置已經最接近這個方向了。' };
  }
  // Surfaces: 「客廳牆換灰綠壁紙」「系統櫃門片換胡桃木」「左牆換清水模」
  const surface = SURFACE_WORDS.find(([re]) => re.test(text))?.[1];
  if (surface && /換|改|用|刷/.test(text)) {
    const options = surfaceOptions(cat, surface === 'wall:all' ? 'wall:north' : surface);
    const short = (n) => [n, n.replace(/(木皮|烤漆|平頂|把手|檯面|人造石)$/, ''), ...(n.length >= 4 && !/(木皮|烤漆|平頂|把手|檯面)$/.test(n) ? [n.slice(-2), n.slice(0, -1)] : [])].filter((x) => x.length >= 2);
    const matchLen = (o) => Math.max(0, ...short(o.name).filter((x) => text.includes(x)).map((x) => x.length));
    const hit = [...options].sort((a, b) => matchLen(b) - matchLen(a))[0];
    if (hit && !matchLen(hit)) return null;
    const specific = !['floor', 'wall:all'].includes(surface) || /清水模|灰泥|大理石|水磨石|人字拼|拼花|水泥|胡桃|壁紙/.test(text);
    if (hit && specific) return { op: 'material', target: surface, material: hit.id };
    const hex = text.match(/#[0-9a-f]{6}/i)?.[0];
    if (hex) return { op: 'material', target: surface, color: hex };
  }
  // Library pieces: 「窗邊加一張中古躺椅」
  if (/加|放/.test(text)) {
    const piece = Object.values(cat.FURN).sort((a, b) => b.n.length - a.n.length).find((f) => text.includes(f.n));
    if (piece) return { op: 'add', item: `lib:${piece.k}`, ...PLACE(text, geometry, 0.8, 0.8) };
  }
  return null;
}

export function mockPlan(text, room) {
  const geometry = roomLayout(room);
  const items = editableItems(room);
  const commands = [], unknown = [];
  for (const clause of clauses(text)) {
    const lib = libraryClause(clause, room, geometry, items);
    let out = lib ?? parseClause(clause, room, items, geometry);
    if (out && !Array.isArray(out) && out.op === 'add' && ADDABLE[out.item]) {
      const a = ADDABLE[out.item];
      out = { ...out, ...PLACE(clause, geometry, a.size[0], a.size[1]) };
    }
    if (Array.isArray(out)) commands.push(...out.map((c) => ({ ...c, said: clause })));
    else if (out.error) unknown.push({ text: clause, reason: out.error });
    else commands.push({ ...out, said: clause });
  }
  const explanation = commands.length
    ? `我聽懂 ${commands.length} 項${unknown.length ? `，有 ${unknown.length} 段聽不懂` : ''}。先看預覽，按「套用」才會改。`
    : '這句話我還聽不懂。';
  return { commands, explanation, unknown, provider: 'mock' };
}

/** A compact description of the room for a real model (keys, labels, sizes, what each piece allows). */
export function roomBrief(room) {
  const geometry = roomLayout(room);
  return {
    space: room.space, size: { w: geometry.room.w, d: geometry.room.d, h: geometry.room.h },
    window: 'back wall (z = -d/2)', door: 'right wall, front end',
    items: editableItems(room).map((i) => ({ key: i.key, label: i.label, at: i.piece ? { x: i.piece.x, z: i.piece.z, sx: i.piece.sx, sz: i.piece.sz } : null,
      movable: i.movable, removable: i.removable, removed: i.removed, fixed: i.fixed,
      variants: i.variants.map((v) => v.name), materials: i.materials.map((m) => m.id) })),
    addable: Object.keys(ADDABLE),
    ...libraryBrief(room),
  };
}
/** What the style library adds to the summary: surface options, styles, library pieces, locked keys. */
function libraryBrief(room) {
  const cat = catalog();
  if (!cat) return {};
  const ids = (target) => surfaceOptions(cat, target).map((o) => o.id);
  return {
    surfaces: { 'wall:north|wall:west|wall:east|wall:south|wall:all': ids('wall:north'), floor: ids('floor'), ceiling: ids('ceiling'),
      'cabinet:door': ids('cabinet:door'), 'cabinet:top': ids('cabinet:top'), 'cabinet:handle': ids('cabinet:handle'), sofa: ids('sofa') },
    styles: styleNames(cat), currentStyle: room.edits?.style?.name ?? room.baseStyle ?? null,
    library: Object.values(cat.FURN).map((f) => ({ item: `lib:${f.k}`, name: f.n })),
    locked: room.edits?.locked ?? [],
  };
}
/** Why the live model was not used, in the homeowner's words. */
export const FALLBACK_REASONS = { nokey: '模型沒有開啟', off: '模型沒有開啟', network: '連不到模型服務', unreachable: '連不到本機 Ollama',
  timeout: '本機模型回應逾時', badformat: '模型回傳的格式不對', failed: '模型暫時無法使用', busy: '模型忙碌中' };

/**
 * Plan edits with the chosen provider. 'mock' (default) stays local. 'live' asks /api/edit-room and falls back
 * to the mock when the server has no key, is switched off, or fails; `fallback` says so.
 */
export async function planEdits(text, room, { provider = 'mock', fetchImpl = globalThis.fetch, endpoint = '/api/edit-room' } = {}) {
  if (provider !== 'live' || !fetchImpl) return mockPlan(text, room);
  try {
    const res = await fetchImpl(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, room: roomBrief(room) }) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !Array.isArray(body.commands)) return { ...mockPlan(text, room), fallback: body.error ?? `http ${res.status}` };
    return { commands: body.commands, explanation: String(body.explanation ?? ''), unknown: Array.isArray(body.unknown) ? body.unknown : [], provider: 'live',
      model: typeof body.provider === 'string' ? body.provider : null };
  } catch {
    return { ...mockPlan(text, room), fallback: 'network' };
  }
}
