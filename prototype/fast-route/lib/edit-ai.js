// 「用一句話改」：把屋主的一句話變成 EditCommand 清單。AI 只提議，不直接改資料；每一條都還要經過 validate() 才寫入。
// 預設用本機的規則解析（mock）。真實模型走 /api/edit-room，回傳同一種格式；沒有金鑰或沒開啟時退回 mock。

import { roomLayout, quarter } from './layout.js';
import { editableItems, findPiece } from './edit-commands.js';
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
    const deg = Number(text.match(/(90|180|270)\s*度?/)?.[1] ?? 90) * (/逆時針|往左轉/.test(text) ? -1 : 1);
    return { op: 'rotate', target, ry: (quarter(piece?.turn ?? 0) * 90 + deg) * Math.PI / 180 };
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
export function mockPlan(text, room) {
  const geometry = roomLayout(room);
  const items = editableItems(room);
  const commands = [], unknown = [];
  for (const clause of clauses(text)) {
    const out = parseClause(clause, room, items, geometry);
    if (out.error) unknown.push({ text: clause, reason: out.error });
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
  };
}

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
    return { commands: body.commands, explanation: String(body.explanation ?? ''), unknown: Array.isArray(body.unknown) ? body.unknown : [], provider: 'live' };
  } catch {
    return { ...mockPlan(text, room), fallback: 'network' };
  }
}
