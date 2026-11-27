// UI for the 快速找風格 prototype: 滑卡（Pinterest 靈感圖）→ 3D 成品 → 估價與施工圖.
// Decision logic lives in ./lib (pure, unit-tested); this file owns state, rendering and browser APIs.
import { STYLES, SWIPE_ORDER, REASONS, emptyScores, applySwipe, undoSwipe, pickStyle, topStyles } from './lib/taste.js';
import { designEstimate, resolvePing } from './lib/estimate.js';
import { STATES, CERTAINTY, CHECKED, LAWS, lawUrl, ruleFindings, regSummary } from './lib/rules.js';
import { AGES, parseHome } from './lib/intake.js';
import { drawingSet, roomReferencePlan } from './lib/drawings.js';
import { roomRegistry } from './lib/room-registry.js';
import { canDropObject, movableObjects, roomSize, roomLayout } from './lib/layout.js';
import { MASCOT, roomSVG } from './lib/art.js';
import { PINS } from './lib/pins.js';
import { contextScore, pingFromDims, tighten, aboutThisHome, missingForHome, fieldError } from './lib/context.js';
import { GREETING, swipeReply, nextQuestion, designNotes, editReply, parseEdit } from './lib/voice.js';
import { summaryText } from './lib/summary.js';
import { PLAN_ERRORS } from './lib/plan.js';
import { curationRequest, moveCuration, readCuration } from './lib/curation.js';
import { catalogPlacement, isCatalogProduct } from './lib/furniture-catalog.js';
import { curationPanel, curationSummary } from './lib/curation-panel.js';
import { readPlan } from './lib/plan-client.js';
import { templateRooms, KINDS as ROOM_KINDS, kindOf, roomPing, homeTitle, planSVG, homeEstimate } from './lib/home.js';
import { KEY, serialize, restore, toShare, fromShare } from './lib/persist.js';
import { KINDS, ACCEPT, MAX_FILES, MAX_MB, guessKind, rejectReason, summarize } from './lib/docs.js';

// The 3D module (Three.js) is loaded on demand so the first screen stays light.
let room3d = null;
let moduleAttempt = 0;
const load3D = () => (room3d ??= import(moduleAttempt ? `./lib/room3d-retry.js?retry=${moduleAttempt}` : './lib/room3d.js').catch((error) => {
  room3d = null;
  moduleAttempt += 1;
  throw error;
}));
let live = null; // The mounted renderer is reused across screens until a failure.

/* ================= content ================= */
// 步驟名稱以「你家」為主詞
// 18 cards, three per style; PINS is already interleaved so neighbouring cards differ.
const DECK = PINS.slice(0, 18);
const EDITS = [
  ['沙發換淺色', (l) => ({ ...l, sofa: '#cfc8bd', fabric: 'linen', sofaTex: 'poly_wool_herringbone' })],
  ['牆換暖白', (l) => ({ ...l, wall: '#f3ece0', wallType: undefined, wallTex: 'plastered_wall' })],
  ['地毯拿掉', (l) => ({ ...l, rug: null })],
  ['地板換深色', (l) => ({ ...l, floor: '#6b4a32', floorType: 'wood', floorTex: 'wood_floor' })],
  ['低背模組沙發', (l) => ({ ...l, modularSofa: true })],
  ['低矮實木茶几', (l) => ({ ...l, tableModel: null, tableType: 'low-wood' })],
  ['白色橢圓茶几', (l) => ({ ...l, tableModel: null, tableType: 'oval-white' })],
  ['木框休閒椅', (l) => ({ ...l, chairVariant: 'wood' })],
  ['布面休閒椅', (l) => ({ ...l, chairVariant: 'upholstered' })],
];
const FURNITURE = [
  ['sofa', '沙發'], ['table', '茶几'], ['chair', '單椅'],
];
const VIEW_NAMES = { A: '斜角', B: '正面', C: '側面' };
// 紅筆只給「需辦理」；其餘狀態用墨線與鉛筆色
const STATE_COLOR = { ok: '#1e2428', conflict: '#d2402e', missing: '#6f797e', review: '#6f797e', action: '#d2402e', na: '#6f797e' };

/* ================= state ================= */
const fresh = () => ({
  step: 1, reached: 1, scores: emptyScores(), swiped: 0, liked: 0,
  cond: { space: '客廳', style: null, ping: '', len: '', wid: '', height: '', age: '新成屋', ageSet: false, floors: '', partition: '', unitFloor: '', sprinkler: '', housing: '', noFurniture: false },
  docs: [], docError: '', said: '', heard: null, history: [], reasons: [],
  versions: [], v: 0, view: 'A', generated: false, unlocked: false, regsOpen: false, started: false, note: '',
  catalogChoices: {}, objectPositions: {}, home: null, room: null, tab: 'room', costTab: 'room', editing: null,   // 整戶：home = { rooms }；room = 目前在看的房間 formOpen: false, docsOpen: false, whyOpen: false, regsMore: false,
  bad: {},   // 填錯的欄位：{ 欄位: { value, msg } }，不存檔
});
// 進度存在這台瀏覽器：重整頁面不會從頭來（上傳的檔案除外）
const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const save = () => { try { localStorage.setItem(KEY, serialize(S)); } catch { /* 私密模式或空間滿了：不存也能用 */ } };
let S = restore(stored(), fresh());
S.bad ??= {}; S.note ??= ''; S.regsOpen ??= false;

/* ================= dom helpers ================= */
const $ = (s) => document.querySelector(s);
const app = $('#app');
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(c));
  return el;
}
const fromHTML = (s) => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstChild; };
const cta = (label, onclick, cls = '', attrs = {}) => h('button', { class: 'cta ' + cls, onclick, ...attrs }, label);
// 右欄貼底的動作列：每個畫面把主要按鈕放這裡，內容區自己捲
const dock = (...nodes) => $('#actions').append(...nodes.filter(Boolean));
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Preview rollout is opt-in. Saved recommendations belong to this room and style.
const showCuration = new URLSearchParams(location.search).get('space-selection') === '1';
const curationContext = () => {
  if (!showCuration || S.home || S.cond.space !== '客廳') return null;
  const { w, d, h, roomRef } = roomSize(S.cond, resolvePing(S.cond));
  return { w, d, h, ...(roomRef ? { roomRef } : {}), style: S.cond.style, reasons: [...S.reasons] };
};
const savedCuration = context => {
  const saved = S.curation?.result;
  if (!context || !saved) return null;
  if (!saved.styleSet) return S.curation.context === JSON.stringify(context) ? saved : null;
  const request = curationRequest({ ...context, budgetTwd: saved.furnitureQuote.budgetTwd, wall: '自然搭配' });
  return readCuration(saved, request);
};
const adoptedSet = () => {
  const selection = savedCuration(curationContext());
  return selection?.styleSet ? selection : null;
};
const catalogRoomId = () => S.room ?? 'single';
const sizeKey = ({ w, d, h, roomRef }) => JSON.stringify(roomRef ? [w, d, h, roomRef] : [w, d, h]);
const positionsKey = size => JSON.stringify(size.roomRef ? [S.cond.space, size.w, size.d, size.h, size.roomRef] : [S.cond.space, size.w, size.d, size.h]);
const roomPositions = (size, id = catalogRoomId()) => {
  const record = S.objectPositions[id];
  return record?.context === positionsKey(size) ? record.positions : undefined;
};
const roomCatalogRows = (size, id = catalogRoomId()) => {
  const saved = S.catalogChoices[id];
  return saved?.sizeKey === sizeKey(size) ? saved.rows : [];
};
const priceLabel = price => `NT$ ${price.toLocaleString('zh-TW')}`;
const catalogRequest = (size, budgetTwd = 1_000_000) =>
  curationRequest({ ...size, style: S.cond.style, budgetTwd, wall: '自然搭配' });
const otherFurniture = (layout, key) =>
  [...movableObjects(layout)].filter(([id]) => id !== key && id !== 'rug').map(([, object]) => object.item);
function roomCatalogItems(size, id = catalogRoomId()) {
  const items = [];
  const request = catalogRequest(size);
  for (const { slotId, product } of roomCatalogRows(size, id)) {
    const dragPositions = roomPositions(size, id);
    const { layout } = roomLayout({ ...size, curatedItems: items, dragPositions });
    const others = FURNITURE.filter(([key]) => key !== slotId).map(([key]) => layout[key]).filter(Boolean);
    const item = catalogPlacement(product, slotId, layout[slotId], others, request);
    if (item) items.push({ ...item, individual: true });
  }
  return items;
}
const appliedRoom = () => {
  const size = roomSize(S.cond, resolvePing(S.cond));
  const suite = adoptedSet();
  const picks = showCuration && S.cond.space === '客廳' && !suite ? roomCatalogItems(size) : [];
  const saved = roomPositions(size);
  const dragPositions = saved && suite
    ? Object.fromEntries(Object.entries(saved).filter(([key]) => !suite.furnitureQuote.items.some(item => item.slotId === key)))
    : saved;
  return { ...S.cond, dragPositions, curatedItems: suite?.furnitureQuote.items ?? (picks.length ? picks : undefined) };
};
const sceneSize = ping => {
  const { space, curatedItems, dragPositions } = appliedRoom();
  return { ...roomSize(S.cond, ping), space,
    ...(curatedItems ? { curatedItems } : {}), ...(dragPositions ? { dragPositions } : {}) };
};

const catalogLoads = new Map();
function loadCatalog(slotId) {
  if (!catalogLoads.has(slotId)) {
    const response = fetch('/api/curate-space', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'list-furniture', slotId }), signal: AbortSignal.timeout(10000),
    }).then(async result => {
      if (!result.ok) throw new Error('Catalog unavailable');
      const { products } = await result.json();
      if (!Array.isArray(products) || !products.every(isCatalogProduct)) throw new Error('Invalid catalog');
      return products;
    }).catch(error => {
      catalogLoads.delete(slotId);
      throw error;
    });
    catalogLoads.set(slotId, response);
  }
  return catalogLoads.get(slotId);
}

const appliedLook = (base) => {
  const wall = adoptedSet()?.wallMaterial?.tags;
  if (wall?.includes('暖白')) return { ...base, wall: '#efe9dd', wallTex: 'plastered_wall' };
  if (wall?.includes('灰色')) return { ...base, wall: '#a8a39b', wallTex: 'plastered_wall' };
  return base;
};
const renderCuration = () => {
  const input = curationContext();
  if (!input) return null;
  const context = JSON.stringify(input);
  return curationPanel({ h, input, saved: savedCuration(input),
    onSave: result => { S.curation = { context, result }; render(); },
    onRemove: () => { S.curation = null; render(); },
  });
};

/* ================= 舞台：房間一直在場 =================
   同一個 canvas 從開場到最後一步都不卸載；屋主做的事（選空間、滑卡、填尺寸、改設計）只更新它。
   右下角是常駐的預估金額，左下角是房間的尺寸線。 */
const sceneEl = $('#scene');
const catalogPopover = $('#catalog-popover');
let furniturePress;
function openFurniture(key, side = 'left') {
  if (!document.getElementById(`furniture-${key}`)) return;
  S.furnitureSlot = key;
  catalogPopover.dataset.side = side;
  S.catalogFeedback = '';
  S.catalogFocus = null;
  render();
  $('#catalog-close')?.focus({ preventScroll: true });
}
function closeFurniture() {
  const key = S.furnitureSlot;
  S.furnitureSlot = null;
  S.catalogFeedback = '';
  S.catalogFocus = null;
  render();
  document.getElementById(`furniture-${key}`)?.focus({ preventScroll: true });
}
catalogPopover.addEventListener('keydown', event => {
  if (event.key === 'Escape') { event.preventDefault(); closeFurniture(); }
});
function catalogThumbnail(productId) {
  const match = /^mock-(sofa|table|chair)-0([1-8])$/.exec(productId);
  if (!match) return h('span', { class: 'catalog-thumb catalog-missing' }, '暫無圖片');
  const category = { sofa: 0, table: 1, chair: 2 }[match[1]];
  const index = Number(match[2]) - 1;
  const row = category * 2 + Math.floor(index / 4);
  const edges = [58, 270, 528, 790, 1045, 1310, 1536];
  const tileHeight = edges[row + 1] - edges[row];
  return h('span', { class: 'catalog-thumb', 'aria-hidden': 'true',
    style: `--tile-x:${index % 4 * 100 / 3}%;--tile-y:${edges[row] / (1536 - tileHeight) * 100}%;--atlas-h:${153600 / tileHeight}%`,
  });
}
function cancelFurniturePress() {
  furniturePress = null;
  live?.finishDrag?.();
}
function commitFurnitureDrop(key, position, size) {
  const geometry = roomLayout(size);
  const object = movableObjects(geometry.layout).get(key);
  if (!position || !object || !canDropObject(geometry, key, position)) return null;
  const suite = adoptedSet();
  if (suite?.furnitureQuote.items.some(item => item.slotId === key)) {
    const moved = moveCuration(suite, { ...size, style: S.cond.style }, key,
      position.x - object.item.x, position.z - object.item.z);
    if (!moved) return null;
    S.curation = { ...S.curation, result: { ...moved, customized: true } };
  } else {
    S.objectPositions[catalogRoomId()] = { context: positionsKey(size),
      positions: { ...roomPositions(size), [key]: position } };
  }
  return object.label;
}
sceneEl.addEventListener('pointerdown', event => {
  if (event.target.tagName !== 'CANVAS' || !event.isPrimary || event.button !== 0 || S.step !== 3) return;
  const key = event.pointerType === 'mouse' ? live?.beginDrag?.(event.clientX, event.clientY) : null;
  furniturePress = { id: event.pointerId, x: event.clientX, y: event.clientY, key, moved: false, room: stageRoom() };
  if (!key) return;
  event.target.setPointerCapture(event.pointerId);
  event.preventDefault();
  event.stopPropagation();
}, true);
sceneEl.addEventListener('pointermove', event => {
  const start = furniturePress;
  if (start?.id !== event.pointerId) return;
  if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) start.moved = true;
  if (start.key && start.moved) live?.previewDrag?.(event.clientX, event.clientY);
});
sceneEl.addEventListener('pointercancel', cancelFurniturePress);
sceneEl.addEventListener('lostpointercapture', event => {
  if (furniturePress?.id === event.pointerId) cancelFurniturePress();
});
sceneEl.addEventListener('pointerup', event => {
  const start = furniturePress;
  if (start?.id !== event.pointerId) return;
  furniturePress = null;
  const moved = start.moved || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6;
  if (start.key && moved && sameStageRoom(start.room, stageRoom())) {
    const point = live?.previewDrag?.(event.clientX, event.clientY);
    const label = commitFurnitureDrop(start.key, point, stageNow().size);
    live?.finishDrag?.(Boolean(label));
    if (label) render();
    const status = $('#scene-status');
    const message = label ? `已移動${label}。` : '無法放在這裡，物件已回到原位。';
    status.textContent = message;
    clearTimeout(dropNotice);
    dropNotice = setTimeout(() => { if (status.textContent === message) status.textContent = ''; }, 2200);
    return;
  }
  live?.finishDrag?.();
  if (moved || !$('#furniture-picker')) return;
  const key = start.key ?? live?.pickFurniture(event.clientX, event.clientY);
  if (key) {
    const { left, width } = sceneEl.getBoundingClientRect();
    openFurniture(key, event.clientX < left + width / 2 ? 'right' : 'left');
  }
});
let dropNotice;

let stageLoading = false, costsOpen = true;
let stageKey = '', stageFailed = false, shownPrice = null, rollTimer = 0;
let liveRoom = null, zoomRecovery = null;
// A deleted whole-home room's public ID can be reused. The room object survives in-place edits.
const stageRoom = () => ({ project: S, home: S.home, room: S.home ? curRoom() : S.cond.space });
const sameStageRoom = (previous, current) => previous?.project === current.project
  && previous.home === current.home && previous.room === current.room;
/* ---- 整戶：一串房間，一次看一間 ---- */
const multi = () => Boolean(S.home);
const curRoom = () => S.home?.rooms.find((r) => r.id === S.room) ?? null;
const styleOf = (r) => r?.style ?? S.home?.style ?? S.cond.style ?? pickStyle(S.scores);      // 這一間的風格：自己換過的優先，否則跟整個家
const lookWith = (edits, key = S.cond.style ?? pickStyle(S.scores)) => (edits ?? []).reduce((l, n) => EDITS[n][1]({ ...l }), { ...STYLES[key] });
const keepEdits = () => { const r = curRoom(); if (r && S.versions.length) r.edits = [...(S.versions[S.v].edits ?? [])]; };
function enterRoom(id) {
  const r = S.home.rooms.find((x) => x.id === id);
  if (!r) return;
  keepEdits(); S.furnitureSlot = null; S.catalogFeedback = ''; S.catalogFocus = null; S.room = id; S.tab = 'room'; S.note = '';
  const kind = kindOf(r.name);
  if (kind) Object.assign(S.cond, { space: kind, len: r.len, wid: r.wid, ping: String(roomPing(r) ?? '') });
  if (S.cond.style) { S.cond.style = styleOf(r); S.versions = [{ look: lookWith(r.edits, S.cond.style), edits: [...(r.edits ?? [])] }]; S.v = 0; }
}
const estimateRoom = (r) => { const cond = { ...S.cond, space: kindOf(r.name), len: r.len, wid: r.wid, ping: String(roomPing(r) ?? '') }; return tighten(designEstimate(cond, lookWith(r.edits, styleOf(r))), contextScore(cond, {}).score); };
const homeNow = () => { keepEdits(); return homeEstimate(S.home.rooms, estimateRoom); };
const roomLabel = () => (multi() ? curRoom()?.name ?? S.cond.space : S.cond.space);
// 舞台上現在該是哪個設計：還沒定風格時，用滑卡目前領先的那一種
const stageLook = () => (S.cond.style && S.versions.length ? look() : STYLES[pickStyle(S.scores)]);
function syncStage() {
  const room = stageRoom();
  if (zoomRecovery && !sameStageRoom(zoomRecovery.room, room)) zoomRecovery = null;
  const c = S.cond, cur = appliedLook(stageLook()), est = estimateNow(cur), size = sceneSize(est.ping);
  // 整戶時，舞台在「看整個家」的畫面改放示意平面圖；3D 留在底下不卸載
  const introMode = !S.started;
  const planMode = introMode || (multi() && (S.step !== 3 || S.tab === 'all'));
  const plan = $('#plan');
  plan.hidden = !planMode;
  plan.classList.toggle('sample-plan', introMode);
  sceneEl.setAttribute('aria-hidden', String(planMode));
  const pickRoom = (e) => { const g = e.target.closest('[data-room]'); if (!g || (e.type === 'keydown' && e.key !== 'Enter')) return; if (S.step < 3 && !S.cond.style) return; enterRoom(g.dataset.room); go(3); };
  if (planMode) {
    const rooms = introMode ? templateRooms() : S.home.rooms;
    plan.replaceChildren(fromHTML(planSVG(rooms, null, !introMode)),
      h('p', { class: 'note' }, introMode ? '整戶示意・三房兩廳範例' : '示意平面圖：只表示有哪些房間和大概的大小，不是你家的實際格局。'));
  }
  plan.onclick = plan.onkeydown = introMode ? null : pickRoom;
  const where = $('#where2'); where.hidden = !planMode || introMode; if (!where.hidden) where.textContent = `你家・${homeTitle(S.home.rooms)}`;
  // 房間列與小平面圖：只在一間一間看設計時出現
  const tabs = $('#roomtabs'); tabs.hidden = !(multi() && S.step === 3);
  if (!tabs.hidden) tabs.replaceChildren(h('button', { 'aria-pressed': String(S.tab === 'all'), onclick: () => { keepEdits(); S.tab = 'all'; render(); } }, '整戶'),
    ...S.home.rooms.filter((r) => r.on).map((r) => h('button', { 'aria-pressed': String(S.tab === 'room' && r.id === S.room), onclick: () => { enterRoom(r.id); render(); } }, r.name, h('i', { 'aria-hidden': 'true' }))));
  const mini = $('#minimap'); mini.hidden = !(multi() && S.step === 3 && !planMode);
  if (!mini.hidden) { mini.replaceChildren(fromHTML(planSVG(S.home.rooms, S.room)), h('small', {}, '點平面圖換房間')); mini.onclick = pickRoom; }
  // 金額卡：常駐；整戶是合計，還沒挑風格就先不給數字
  const whole = multi() && (S.step === 4 || (S.step === 3 && S.tab === 'all')), home = whole ? homeNow() : null;
  $('.pricecard').hidden = introMode;
  if (!introMode) $('#pricekind').textContent = multi() && S.step < 3 ? '挑完風格就有估算' : whole ? '整戶・範例估算' : est.assumedPing || !c.ageSet ? '範例估算' : '初步估算';
  if (introMode || (multi() && S.step < 3)) rollPrice(null); else if (whole) rollPrice(home.low, home.high); else rollPrice(est.low, est.high);
  // 尺寸卡
  const dims = $('#dims'); dims.hidden = planMode;
  if (!planMode) dims.replaceChildren(h('small', {}, `你家${roomLabel()}・${est.assumedPing ? '約 ' : ''}${est.ping} 坪`), h('b', {}, `${Math.round(size.w * 10) / 10} × ${Math.round(size.d * 10) / 10} 公尺`));
  // 視角：看單一房間的 3D 時才有用
  updateSceneControls();
  const views = $('#views');
  views.replaceChildren(...Object.entries(VIEW_NAMES).map(([v, label]) => h('button', { 'aria-pressed': String(S.view === v), 'aria-label': `視角 ${v}：${label}`, 'data-view': v,
    onclick: () => { S.view = v; live?.setView(v); views.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === v))); save(); } }, label)));
  if (planMode) return;
  if (live) liveRoom = room;
  const key = JSON.stringify([cur, size]);
  if (key === stageKey) return;
  stageKey = key;
  if (stageFailed) return flatStage({ look: cur, size });
  if (live) return live.update(cur, size);
  mountStage();
}

function updateSceneControls() {
  const planMode = !$('#plan').hidden;
  $('#views').hidden = $('#zoom').hidden = S.step !== 3 || planMode || !live;
  $('#retry3d').hidden = planMode || !stageFailed;
  $('#scene-status').hidden = planMode;
  $('#hint').hidden = planMode;
  if (live) $('#hint').textContent = S.step === 3 ? '拖曳家具移動，拖曳空白處旋轉' : '拖曳旋轉';
}

function showStageFallback() {
  const restoreFocus = document.activeElement.closest('#views, #zoom');
  if (live && sameStageRoom(liveRoom, stageRoom())) {
    zoomRecovery = { room: liveRoom, index: live.zoomBy(0).index };
  }
  live?.dispose();
  live = window.__room = null;
  liveRoom = null;
  delete sceneEl.dataset.ready;
  stageFailed = true;
  flatStage(stageNow());
  $('#scene-status').textContent = '3D 無法顯示，目前使用 2D 示意圖。';
  updateSceneControls();
  if (restoreFocus && !$('#retry3d').hidden) $('#retry3d').focus({ preventScroll: true });
}

async function mountStage() {
  if (stageLoading || live) return;
  stageLoading = true;
  const retry = $('#retry3d');
  retry.setAttribute('aria-disabled', 'true');
  const status = $('#scene-status');
  status.textContent = '正在載入 3D 預覽…';
  sceneEl.setAttribute('aria-busy', 'true');
  if (!stageFailed) $('#poster').hidden = !(stageLook() === STYLES.warm && S.cond.space === '客廳' && !S.cond.len);
  try {
    const m = await load3D();
    const now = stageNow(), room = stageRoom();
    const zoomIndex = zoomRecovery && sameStageRoom(zoomRecovery.room, room) ? zoomRecovery.index : undefined;
    live = window.__room = m.mountRoom3D(sceneEl, now.look, S.view, now.size, showStageFallback, zoomIndex);
    liveRoom = room;
    zoomRecovery = null;
    sceneEl.querySelector(':scope > svg')?.remove();
    sceneEl.classList.remove('flat');
    sceneEl.setAttribute('aria-label', '3D 空間，可拖曳旋轉');
    $('#hint').textContent = '拖曳旋轉';
    stageFailed = false;
    status.textContent = '';
    if (document.activeElement === retry) focusScreen();
    updateSceneControls();
    updateZoom();
  } catch {
    sceneEl.querySelector(':scope > canvas')?.remove();
    showStageFallback();
  } finally {
    stageLoading = false;
    retry.removeAttribute('aria-disabled');
    sceneEl.removeAttribute('aria-busy');
  }
}

function updateZoom(delta = 0) {
  if (!live) return;
  const { atMin, atMax } = live.zoomBy(delta);
  $('#zoomout').setAttribute('aria-disabled', String(atMin));
  $('#zoomin').setAttribute('aria-disabled', String(atMax));
}
$('#retry3d').addEventListener('click', mountStage);
$('#zoomout').addEventListener('click', () => updateZoom(-1));
$('#zoomin').addEventListener('click', () => updateZoom(1));
const stageNow = () => { const cur = appliedLook(stageLook()), est = estimateNow(cur); return { look: cur, size: sceneSize(est.ping) }; };
// 這台裝置或瀏覽器開不了 3D：同一個位置改放 2D 示意圖，收起沒有作用的視角與拖曳提示
function flatStage({ look, size }) {
  sceneEl.querySelector('svg')?.remove(); $('#poster').hidden = true;
  const plan = size.curatedItems || size.dragPositions || size.roomRef
    ? roomReferencePlan(size, look, false, true)
    : roomSVG(look, { label: '2D 示意圖' });
  sceneEl.append(fromHTML(plan));
  sceneEl.classList.add('flat'); sceneEl.setAttribute('aria-label', '2D 示意圖');
  $('#hint').textContent = '2D 示意圖（這台裝置無法顯示 3D）';
}
function rollPrice(low, high) {
  const el = $('#teaser'), text = (a, b) => `${Math.round(a)}–${Math.round(b)} 萬`, from = shownPrice;
  cancelAnimationFrame(rollTimer); el.classList.remove('flash');
  if (low === null) { shownPrice = null; el.textContent = '— 萬'; return; }
  shownPrice = [low, high];
  if (!from || reducedMotion() || (from[0] === low && from[1] === high)) { el.textContent = text(low, high); return; }
  el.classList.add('flash');
  const t0 = performance.now(), step = (now) => {
    const t = Math.min(1, (now - t0) / 400);
    el.textContent = text(from[0] + (low - from[0]) * t, from[1] + (high - from[1]) * t);
    if (t < 1) rollTimer = requestAnimationFrame(step); else el.classList.remove('flash');
  };
  rollTimer = requestAnimationFrame(step);
}

/* ================= navigation ================= */
let replacingPlan = false;
let planRequest = null;
function cancelPlanSelection() {
  replacingPlan = false;
  planRequest?.abort();
  planRequest = null;
  S.reading = false;
}

function go(step) {
  cancelPlanSelection();
  S.note = '';
  if (step !== 3) S.furnitureSlot = null;
  S.step = step; S.reached = Math.max(S.reached, step);
  render();
  window.scrollTo({ top: 0 }); app.scrollTop = 0;
  focusScreen();
}
function focusScreen() {
  const heading = app.querySelector('h1');
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

function render() {
  const stages = [
    { name: '需求', first: 1, last: 1 },
    { name: '3D 提案', first: 2, last: 3 },
    { name: '預算', first: 4, last: 4 },
  ];
  $('#steps').replaceChildren(...stages.map(({ name, first, last }, i) => {
    const current = S.step >= first && S.step <= last;
    const done = S.step > last;
    const target = current ? S.step : Math.min(last, S.reached);
    return h('li', {}, h('button', {
      class: current ? 'now' : done ? 'done' : '',
      disabled: first > S.reached,
      'aria-current': current ? 'step' : false,
      'aria-label': `第 ${i + 1} 步：${name}`,
      onclick: () => go(target),
    }, h('span', { class: 'n', 'aria-hidden': 'true' }, done ? '✓' : String(i + 1)),
    h('span', { class: 't' }, name)));
  }));
  $('#restart').hidden = S.reached === 1;
  // 重畫後把鍵盤焦點放回同一個位置（同一步內），用 Tab 操作的人不會被丟回頁首
  const FOCUSABLE = 'button:not(:disabled),input,textarea,a[href]';
  const sig = (el) => el && (el.id || `${el.tagName}:${el.textContent.trim().slice(0, 24)}`);
  const oldQuestion = app.querySelector('[data-question]')?.dataset.question;
  const at = Number(app.dataset.step) === S.step ? [...app.querySelectorAll(FOCUSABLE)].indexOf(document.activeElement) : -1, was = sig(document.activeElement);
  pending = false;
  costsOpen = app.querySelector('#cost-details')?.open ?? costsOpen;
  app.replaceChildren(); $('#actions').replaceChildren();
  catalogPopover.hidden = true;
  catalogPopover.replaceChildren();
  $('#shareslot').replaceChildren(...(S.step >= 3 && !multi() ? [shareBtn()] : []));
  app.dataset.step = S.step;
  SCREENS[S.step]();
  const newQuestion = app.querySelector('[data-question]')?.dataset.question;
  const previousControl = at >= 0 ? app.querySelectorAll(FOCUSABLE)[at] : null;
  if (oldQuestion && newQuestion && oldQuestion !== newQuestion) focusScreen();
  else if (previousControl && sig(previousControl) === was) previousControl.focus({ preventScroll: true });
  syncStage();
  save();
}
// 欄位改完會重畫整頁。如果這時手指或滑鼠正按在某個按鈕上，馬上重畫會把那顆按鈕換掉、那一下就落空，
// 所以等放開（click 送出）之後再畫。
let pressing = false, pending = false;
addEventListener('pointerdown', () => { pressing = true; }, true);
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => setTimeout(() => { pressing = false; if (pending) render(); }, 0), true);
const renderSoon = () => { pending = true; if (!pressing) setTimeout(() => { if (pending) render(); }, 0); };
$('#restart').addEventListener('click', () => {
  S.docs.forEach((d) => d.url && URL.revokeObjectURL(d.url));
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  cancelPlanSelection();
  live?.resetZoom();
  updateZoom();
  S = fresh();
  go(1);
});

const setStyle = (key) => { S.cond.style = key; const edits = multi() ? [...(curRoom()?.edits ?? [])] : []; S.versions = [{ look: edits.reduce((l, n) => EDITS[n][1]({ ...l }), { ...STYLES[key] }), edits }]; S.v = 0; };
const look = () => S.versions[S.v].look;
// 估價：依設計逐項估，再依掌握度收窄區間
const knowledge = () => contextScore(S.cond, summarize(S.docs));
const estimateNow = (current = look()) => {
  const set = adoptedSet();
  const cond = set ? { ...S.cond, styleSetName: set.styleSet.name, styleSetPrice: set.furnitureQuote.totalTwd } : S.cond;
  return tighten(designEstimate(cond, current), knowledge().score);
};
// 分享：把目前的風格、修改與條件編進網址，對方打開就看到同一個結果（不含上傳的檔案與解鎖）
const shareBtn = () => {
  const btn = h('button', { class: 'ghostbtn out', id: 'share', onclick: async () => {
    const url = `${location.origin}${location.pathname}#${toShare(S)}`;
    try { await navigator.clipboard.writeText(url); btn.textContent = '已複製連結'; }
    catch { prompt('複製這個連結', url); }
    setTimeout(() => { btn.textContent = '分享'; }, 2400);
  } }, '分享');
  return btn;
};
const backBtn = (n, label = '上一步', fn = null) => h('button', { class: 'back', onclick: fn ?? (() => go(n)) }, `‹ ${label}`);

/* ---- 設計師的對話框：每一步都有人在回應（話術在 lib/voice.js） ---- */
const agent = (content, attrs = {}) => h('div', { class: 'agent', ...attrs }, fromHTML(MASCOT),
  h('div', { class: 'bubble', 'aria-live': 'polite' }, ...(Array.isArray(content) ? content.map((t) => h('p', {}, t)) : [h('p', {}, content)])));

/* ---- 法規與施工條件：3D 頁和估價頁共用的清單 ---- */
const findingsNow = () => ruleFindings({ ...S.cond, ping: estimateNow().ping }, look(), summarize(S.docs));
// 差一個答案的項目，直接在那一項底下回答，不用回上一頁
function askInline(key) {
  const c = S.cond, set = (k, v) => { c[k] = v; render(); };
  const yesNo = (k, yes, no) => h('div', { class: 'inline ask', role: 'group' }, ...[['yes', yes], ['no', no]].map(([v, label]) => h('button', { class: 'chip', 'aria-pressed': String(c[k] === v), onclick: () => set(k, v) }, label)));
  const number = (k, label) => {
    const input = h('input', { type: 'number', inputmode: 'numeric', min: 1, step: 1, placeholder: '—', 'aria-label': label, id: 'ask-' + k });
    const err = h('span', { class: 'err', role: 'alert' });
    const ok = () => { const msg = fieldError(k, input.value) || (input.value ? '' : '請填數字'); err.textContent = msg; if (!msg) set(k, input.value.trim()); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
    return h('div', { class: 'inline ask' }, h('span', { class: 'note' }, label), input, h('button', { class: 'chip', onclick: ok }, '確定'), err);
  };
  return { sprinkler: () => yesNo('sprinkler', '有撒水頭', '沒有'), partition: () => yesNo('partition', '會動隔間或加廁所浴室', '不會'),
    unitFloor: () => number('unitFloor', '你家在第幾樓'), floors: () => number('floors', '建物總共幾層') }[key]?.() ?? null;
}
function regsList(findings) {
  const asked = new Set();
  // 每項只留一行「要做什麼」；說明與依據點開才看
  const item = (f) => h('li', {}, h('span', { class: 'state', style: `background:${STATE_COLOR[f.state]}` }, STATES[f.state]),
    h('div', {}, h('b', {}, f.title), h('p', { class: 'brief' }, f.brief),
      f.ask && !asked.has(f.ask) && asked.add(f.ask) ? askInline(f.ask) : null,   // 同一題只問一次
      f.law ? h('details', {}, h('summary', {}, '說明與依據'), h('p', {}, f.detail),
        h('small', {}, ...f.law.flatMap((k, i) => [i ? '、' : '', h('a', { href: lawUrl(k), target: '_blank', rel: 'noopener' }, `${LAWS[k].name}${LAWS[k].art}`)]),
          `（${[...new Set(f.law.map((k) => LAWS[k].amended))].join('、')} 修正）・${CERTAINTY[f.certainty]}`)) : null));
  const rank = { action: 0, conflict: 0, review: 1, missing: 2 };
  const shown = findings.filter((f) => f.state in rank && (f.source || f.state !== 'ok')).sort((x, y) => (x.source ? 0 : 1) - (y.source ? 0 : 1) || rank[x.state] - rank[y.state]);
  const quiet = findings.filter((f) => f.source && f.state === 'na');
  return h('div', {}, h('ul', { class: 'regs' }, ...shown.map(item), ...(S.regsMore ? quiet.map(item) : [])),
    quiet.length ? h('button', { class: 'link', id: 'regsmore', onclick: () => { S.regsMore = !S.regsMore; render(); } }, S.regsMore ? '收起不適用的項目' : `另有 ${quiet.length} 項不適用`) : null);
}
const REG_NOTE = `提醒，不是合格判定。條號由 AI 在 ${CHECKED} 對照全國法規資料庫，尚待專業人員複核。`;

/* ================= screens ================= */
const SCREENS = [];

/* ---- 開場：先講承諾、先給成果看、先問想弄哪裡 ---- */
function intro() {
  const pick = (name) => { S.started = true; S.home = null; S.cond.space = name; render(); focusScreen(); };
  // 丟平面圖：送去讀出房間與尺寸。讀不出來才退回三房兩廳的範本，並說明原因。
  const take = async (files) => {
    const f = files[0]; if (!f || S.reading) return;
    const why = rejectReason(f, S.docs.length);
    if (why) { S.docError = why; return render(); }
    const request = new AbortController();
    planRequest = request;
    S.docError = ''; S.reading = true; render();
    const got = await readPlan(f, request.signal);
    if (planRequest !== request) return;
    cancelPlanSelection();
    const keptRooms = !got.rooms && S.home;
    if (!keptRooms) {
      S.docs.push({ name: f.name, kind: 'plan', pdf: f.type === 'application/pdf', url: f.type.startsWith('image/') ? URL.createObjectURL(f) : null });
      S.home = got.rooms ? { rooms: got.rooms, style: null, read: true } : { rooms: templateRooms(), style: null };
      S.room = S.home.rooms[0].id;
      S.cond.space = kindOf(S.home.rooms[0].name);
    }
    S.planRetained = Boolean(keptRooms);
    S.planNote = got.rooms ? '' : PLAN_ERRORS[got.error] ?? PLAN_ERRORS.failed;
    S.started = true;
    render();
    focusScreen();
  };
  const file = h('input', { type: 'file', id: 'planFile', class: 'sr', accept: ACCEPT, onchange: (e) => take([...e.target.files]) });
  const zone = h('label', { for: 'planFile', class: 'upload', id: 'upload',
    ondragover: (e) => { e.preventDefault(); zone.classList.add('over'); }, ondragleave: () => zone.classList.remove('over'), ondrop: (e) => { e.preventDefault(); take([...e.dataTransfer.files]); } },
    h('i', { 'aria-hidden': 'true' }, fromHTML('<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V5M7 10l5-5 5 5M5 19h14"/></svg>')),
    ...(S.reading ? [h('b', { id: 'reading', role: 'status' }, '正在讀你的平面圖…'), h('span', {}, '找出每一間房間和尺寸，大約半分鐘')]
      : [h('b', {}, '上傳你家的平面圖'), h('span', {}, '建商給的平面圖、權狀附圖、手繪都可以'), h('span', {}, '拖進來，或點這裡選檔案（JPG／PNG／PDF）')]));
  if (S.reading) { zone.classList.add('busy'); file.disabled = true; }
  app.append(h('div', { class: 'intro' },
    h('p', { class: 'eyebrow' }, 'AI 室內設計師・亮亮'),
    h('h1', {}, '先從你家的空間開始，', h('br'), '看看生活的樣子。'),
    h('p', { class: 'lead', id: 'greeting' }, '整戶規劃或單一空間都能開始。挑好風格後，看 3D 提案與預算區間。'),
    file, zone,
    S.docError ? h('p', { class: 'err', role: 'alert' }, S.docError) : null,
    replacingPlan ? h('button', { class: 'soft', onclick: () => { S.docError = ''; go(1); } }, '返回原房間清單') : null,
    !replacingPlan ? h('button', { class: 'soft', id: 'start-whole-home', disabled: S.reading, onclick: () => {
      const rooms = templateRooms();
      S.home = { rooms, style: null };
      S.room = rooms[0].id;
      S.cond.space = kindOf(rooms[0].name);
      S.started = true;
      go(1);
    } }, '沒有平面圖，先規劃整戶') : null,
    h('p', { class: 'or' }, '只想設計一個空間？'),
    h('div', { class: 'chips', role: 'group', 'aria-label': '先挑一個空間', id: 'where', style: 'justify-content:center' },
      ...ROOM_KINDS.map((name) => h('button', { class: 'chip', disabled: S.reading, onclick: () => { cancelPlanSelection(); pick(name); } }, name)))),
    h('div', { class: 'how' }, ...[['1', '選規劃範圍', '整戶或單一空間'], ['2', '滑卡挑風格', '選你喜歡的設計'], ['3', '看設計與花費', '查看 3D 和預算區間']].map(([n, t, d]) => h('div', {}, h('i', {}, n), h('b', {}, t), h('span', {}, d)))));
}

/* ---- 1 你家（整戶）：確認有哪些房間 ---- */
function roomsScreen() {
  const rooms = S.home.rooms, on = rooms.filter((r) => r.on), c = S.cond;
  const row = (r) => {
    const editing = S.editing === r.id, ping = roomPing(r);
    const li = h('li', {},
      h('input', { type: 'checkbox', checked: r.on, 'aria-label': `做${r.name}`, onchange: (e) => { r.on = e.target.checked; renderSoon(); } }),
      h('b', {}, r.name), r.unsure ? h('span', { class: 'tag' }, '請確認') : null, h('span', { class: 'dim' }, `${r.len} × ${r.wid} 公尺${ping ? `・${ping} 坪` : ''}`),
      h('button', { class: 'mini', 'aria-label': `改${r.name}`, 'aria-expanded': String(editing), onclick: () => { S.editing = editing ? null : r.id; render(); } }, editing ? '收起' : '改'));
    if (editing) {
      const name = h('input', { class: 'name', value: r.name, maxlength: 8, 'aria-label': '房間名稱' }), len = h('input', { type: 'number', inputmode: 'decimal', step: 'any', value: r.len, 'aria-label': '長（公尺）' }), wid = h('input', { type: 'number', inputmode: 'decimal', step: 'any', value: r.wid, 'aria-label': '寬（公尺）' });
      const err = h('span', { class: 'err', role: 'alert' });
      const done = () => {
        const msg = fieldError('len', len.value) || fieldError('wid', wid.value) || (!len.value || !wid.value ? '長和寬都要填' : '') || (!name.value.trim() ? '房間要有名字' : '');
        if (msg) { err.textContent = msg; return; }
        Object.assign(r, { name: name.value.trim(), len: len.value.trim(), wid: wid.value.trim() }); delete r.unsure; S.editing = null; render();
      };
      li.append(h('div', { class: 'edit' }, name, len, h('span', { class: 'note' }, '×'), wid, h('span', { class: 'note' }, '公尺'),
        h('button', { class: 'mini', onclick: done }, '完成'), h('button', { class: 'mini', onclick: () => { S.home.rooms = rooms.filter((x) => x !== r); delete S.objectPositions[r.id]; S.editing = null; render(); } }, '刪除'), err));
    }
    return li;
  };
  app.append(h('div', { class: 'shead' }, backBtn(1, S.planNote ? '重新上傳平面圖' : '換一張圖', () => { replacingPlan = true; S.docError = ''; S.editing = null; render(); focusScreen(); }), h('h1', {}, '你家有這些房間，對嗎？')),
    agent(S.home.read && !S.planNote ? `我從平面圖讀到 ${rooms.length} 間。${rooms.some((r) => r.unsure) ? '標「請確認」的尺寸圖上沒直接寫，是我換算的，不對就點「改」。' : '尺寸照圖上的標註。'}`
      : `${S.planNote || '這份清單不是從圖上讀的。'}${S.planRetained ? '保留你原先確認或修改的房間。' : '先給你三房兩廳的範本，點「改」換成你家的。'}`, { id: 'asking', role: S.planNote ? 'alert' : false }),
    h('ul', { class: 'rooms', id: 'rooms' }, ...rooms.map(row)),
    h('div', { class: 'inline' },
      h('button', { class: 'soft', id: 'addroom', onclick: () => { const id = 'r' + (Math.max(0, ...rooms.map((x) => Number(x.id.slice(1)) || 0)) + 1); rooms.push({ id, name: '新房間', len: '3', wid: '3', on: true, edits: [] }); S.editing = id; render(); } }, '＋ 加一間'),
      ));
  dock(h('div', { class: 'segm', role: 'group', 'aria-label': '屋況' }, ...AGES.map((x) => h('button', { 'aria-pressed': String(c.age === x), onclick: () => { c.age = x; c.ageSet = true; render(); } }, x))),
    cta(`對，${on.length} 間都做`, () => { S.editing = null; if (!on.some((r) => r.id === S.room && kindOf(r.name))) S.room = (on.find((r) => kindOf(r.name)) ?? on[0]).id; go(2); }, '', { id: 'roomsok', disabled: !on.length }));
}

/* ---- 2 風格：一張一張看，右滑喜歡、左滑跳過 ---- */
SCREENS[2] = () => {
  const total = DECK.length;
  const deck = h('div', { class: 'deck', role: 'group', 'aria-label': '靈感卡片，右滑喜歡、左滑跳過' });
  const count = h('span', { class: 'count', 'aria-live': 'polite' });
  const talk = agent('', { id: 'talk' });
  const liked = h('b', { class: 'grow', id: 'likedcount' });
  const skip = cta('', () => finish(), 'dark', { id: 'skip' });
  const undo = h('button', { class: 'link', id: 'undo', onclick: () => {
    if (busy) return;
    const last = S.history.pop();
    if (!last) return;
    S.scores = undoSwipe(S.scores, last[0], last[1]); S.swiped -= 1; S.liked -= last[1] ? 1 : 0;
    save(); draw();
  } }, '↩ 撤回上一張');
  // 選填：喜歡它的什麼。留給設計師參考，不影響 3D。
  const why = h('div', { class: 'why', id: 'why' });
  const drawWhy = () => why.replaceChildren(...(S.history.at(-1)?.[1] ? [h('span', { class: 'note' }, '喜歡它的什麼？（選填）'),
    ...REASONS.map((r) => h('button', { class: 'chip', 'aria-pressed': String(S.reasons.includes(r)), onclick: () => { S.reasons = S.reasons.includes(r) ? S.reasons.filter((x) => x !== r) : [...S.reasons, r]; save(); drawWhy(); } }, r))] : []));
  let busy = false;
  const finish = () => { setStyle(pickStyle(S.scores)); S.generated = false; if (multi()) { S.home.style = S.cond.style; S.home.rooms.forEach((r) => { delete r.style; }); enterRoom(S.room ?? S.home.rooms[0].id); } go(3); };
  const makeCard = (p, depth) => {
    const st = STYLES[p.style];
    const card = h('div', { class: 'card', 'data-style': p.style, style: `transform:scale(${1 - depth * 0.04}) translateY(${depth * 12}px);z-index:${10 - depth}` },
      h('img', { src: p.src, srcset: `${p.src} 474w, ${p.src2x} 736w`, sizes: '(max-width: 520px) 92vw, 480px', alt: `${st.name}客廳`, draggable: 'false', referrerpolicy: 'no-referrer',
        fetchpriority: depth === 0 ? 'high' : 'low', decoding: 'async', onerror: () => card.classList.add('noimg') }),
      h('span', { class: 'stamp like' }, '喜歡'), h('span', { class: 'stamp nope' }, '跳過'),
      h('div', { class: 'meta' }, h('b', {}, st.name), h('div', { class: 'tags' }, ...st.tags.map((t) => h('span', {}, t)),
        h('a', { href: p.source, target: '_blank', rel: 'noopener noreferrer', onpointerdown: (e) => e.stopPropagation() }, '來源'))));
    return card;
  };
  const draw = () => {
    syncStage();   // 喜歡了什麼，房間就往那個風格變
    deck.replaceChildren(...DECK.slice(S.swiped, S.swiped + 3).map((p, i) => makeCard(p, i)).reverse());
    count.textContent = `${Math.min(S.swiped + 1, total)} / ${total}`;
    const reply = swipeReply({ space: S.cond.space, scores: S.scores, swiped: S.swiped, liked: S.liked, last: S.history.at(-1) });
    talk.querySelector('.bubble p').textContent = reply.text;
    skip.textContent = S.liked ? '夠了，看我家的設計' : '跳過，先用預設風格';
    liked.textContent = `已喜歡 ${S.liked} 張`;
    undo.hidden = !S.history.length;
    drawWhy();
    const top = deck.lastElementChild;
    if (top) drag(top);
  };
  const decide = (liked, card = deck.lastElementChild) => {
    if (busy || !card) return;
    busy = true;
    S.scores = applySwipe(S.scores, card.dataset.style, liked);
    S.history.push([card.dataset.style, liked]);
    S.swiped += 1; S.liked += liked ? 1 : 0;
    save();
    card.querySelector(liked ? '.like' : '.nope').style.opacity = 1;
    card.style.transition = 'transform .28s ease-in, opacity .28s';
    card.style.transform = `translateX(${liked ? 130 : -130}%) rotate(${liked ? 18 : -18}deg)`;
    card.style.opacity = 0;
    setTimeout(() => { busy = false; if (S.step !== 2) return; if (S.swiped >= total) finish(); else draw(); }, reducedMotion() ? 0 : 260);
  };
  function drag(card) {
    let x0 = null, dx = 0;
    card.addEventListener('pointerdown', (e) => { if (busy) return; x0 = e.clientX; dx = 0; card.setPointerCapture(e.pointerId); card.style.transition = 'none'; });
    card.addEventListener('pointermove', (e) => {
      if (x0 === null) return;
      dx = e.clientX - x0;
      card.style.transform = `translateX(${dx}px) rotate(${dx / 22}deg)`;
      card.querySelector('.like').style.opacity = Math.max(0, Math.min(1, dx / 90));
      card.querySelector('.nope').style.opacity = Math.max(0, Math.min(1, -dx / 90));
    });
    const up = () => {
      if (x0 === null) return;
      x0 = null;
      if (Math.abs(dx) > Math.min(110, card.clientWidth * 0.28)) return decide(dx > 0, card);
      card.style.transition = 'transform .2s'; card.style.transform = '';
      card.querySelectorAll('.stamp').forEach((s) => { s.style.opacity = 0; });
    };
    card.addEventListener('pointerup', up); card.addEventListener('pointercancel', up);
  }
  const onKey = (e) => { if (S.step !== 2) return document.removeEventListener('keydown', onKey); if (e.key === 'ArrowRight') decide(true); if (e.key === 'ArrowLeft') decide(false); };
  document.addEventListener('keydown', onKey);
  // warm the next few images so a swipe never reveals an empty card
  const preload = () => DECK.slice(S.swiped + 3, S.swiped + 6).forEach((p) => { const i = new Image(); i.referrerPolicy = 'no-referrer'; i.src = p.src2x; });
  draw();
  (window.requestIdleCallback ?? setTimeout)(preload);   // 等第一張顯示後才去暖後面幾張
  deck.addEventListener('transitionend', preload);
  dock(liked, skip);
  app.append(h('div', { class: 'shead' }, backBtn(1), h('h1', {}, '喜歡這種感覺嗎？')), talk, deck,
    h('div', { class: 'swipebar' },
      h('button', { class: 'round nope', 'aria-label': '不喜歡', onclick: () => decide(false) }, '✕'), count,
      h('button', { class: 'round like', 'aria-label': '喜歡', onclick: () => decide(true) }, '♥')),
    h('div', { class: 'inline', style: 'justify-content:center' }, undo));
};
// Fetch the 3D code and the chosen style's furniture. Called once the user reaches 我家的條件, so the
// swipe screen's own images are never competing with it for bandwidth.
const warm3D = () => load3D().then((m) => m.preload(STYLES[pickStyle(S.scores)])).catch(() => {});

/* ---- 1 你家：開場 → 整戶確認房間，或單一房間填尺寸 ---- */
SCREENS[1] = () => (!S.started || replacingPlan ? intro() : multi() ? roomsScreen() : sizeScreen());
function sizeScreen() {
  const add = (files) => {
    S.docError = '';
    for (const f of files) {
      const why = rejectReason(f, S.docs.length);
      if (why) { S.docError = why; continue; }
      S.docs.push({ name: f.name, kind: guessKind(f.name, f.type), pdf: f.type === 'application/pdf', url: f.type.startsWith('image/') ? URL.createObjectURL(f) : null });
    }
    S.lostDocs = false;
    render();
  };
  const input = h('input', { type: 'file', id: 'docFile', class: 'sr', accept: ACCEPT, multiple: true, onchange: (e) => { add([...e.target.files]); } });
  const drop = h('label', { for: 'docFile', class: 'drop', id: 'drop',
    ondragover: (e) => { e.preventDefault(); drop.classList.add('over'); }, ondragleave: () => drop.classList.remove('over'),
    ondrop: (e) => { e.preventDefault(); add([...e.dataTransfer.files]); } },
    h('b', {}, '＋ 選擇檔案，或拖曳到這裡'), h('span', {}, `格局圖、平面圖、機電圖、現況照片・圖片或 PDF・最多 ${MAX_FILES} 份、每份 ${MAX_MB}MB`));
  const list = h('ul', { class: 'docs' }, ...S.docs.map((d, i) => h('li', {},
    d.url ? h('img', { src: d.url, alt: '' }) : h('span', { class: 'pdf', 'aria-hidden': 'true' }, 'PDF'),
    h('div', { class: 'docmeta' }, h('b', {}, d.name),
      h('div', { class: 'chips' }, ...Object.entries(KINDS).map(([k, label]) => h('button', { class: 'chip', 'aria-pressed': String(d.kind === k), onclick: () => { d.kind = k; render(); } }, label)))),
    h('button', { class: 'rm', 'aria-label': `移除 ${d.name}`, onclick: () => { if (d.url) URL.revokeObjectURL(d.url); S.docs.splice(i, 1); render(); } }, '×'))));
  const c = S.cond, k = knowledge(), pct = Math.round(k.score * 100);
  if (!c.style) setStyle(pickStyle(S.scores));
  warm3D();
  // 用說的（或打一句話）：聽得出來的欄位直接填進下面，其餘不動
  const LABEL = { space: ['空間', ''], ping: ['坪數', '坪'], len: ['長', '公尺'], wid: ['寬', '公尺'], height: ['天花板高', '公尺'], age: ['屋況', ''], floors: ['建物總樓層', '層'], partition: ['隔間', ''], unitFloor: ['所在樓層', '樓'], sprinkler: ['撒水頭', ''], housing: ['房屋', ''] };
  const applySaid = (text) => {
    S.said = text.trim();
    if (!S.said) { S.heard = null; return renderSoon(); }
    const got = parseHome(S.said);
    S.heard = Object.entries(got).sort(([a], [b]) => (b === 'space') - (a === 'space')).map(([key, v]) => `${LABEL[key][0]} ${key === 'partition' ? (v === 'yes' ? '會動' : '不動') : key === 'sprinkler' ? (v === 'yes' ? '有' : '沒有') : key === 'housing' ? '透天' : v}${LABEL[key][1] ? ' ' + LABEL[key][1] : ''}`);
    const space = got.space; delete got.space;
    const ready = ROOM_KINDS.includes(space);
    if (ready && space !== c.space) { c.space = space; S.generated = false; }
    for (const key of NUMERIC) if (key in got) setField(key, got[key]);
    if (got.age) { c.age = got.age; c.ageSet = true; }
    if (got.partition) c.partition = got.partition;
    if (got.sprinkler) c.sprinkler = got.sprinkler;
    if (got.housing) c.housing = got.housing;
    const p = pingFromDims(c.len, c.wid);
    if (p && (got.len || got.wid)) {
      c.ping = String(p); delete S.bad.ping;
      if (got.ping && Number(got.ping) !== p) S.heard.push(`坪數依長寬換算為 ${p} 坪`);
    }
    if (space && !ready) S.heard.push('整戶規劃請回上一步，可上傳平面圖或用整戶範本開始');
    renderSoon();
  };
  // 一個欄位的值：合理就收下，不合理就留在欄位上並說明原因（不拿去算）
  const NUMERIC = ['ping', 'len', 'wid', 'height', 'floors', 'unitFloor'];
  const setField = (key, value) => {
    const other = key === 'unitFloor' ? c.floors : key === 'floors' ? c.unitFloor : '';
    const [unit, total] = key === 'unitFloor' ? [Number(value), Number(other)] : [Number(other), Number(value)];
    const msg = fieldError(key, value) || (String(value).trim() && other && unit > total ? '所在樓層不能高於建物總樓層' : '');
    if (msg) { S.bad[key] = { value: String(value), msg }; c[key] = ''; } else { delete S.bad[key]; c[key] = String(value).trim(); }
    return !msg;
  };
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const say = h('textarea', { id: 'say', rows: 2, placeholder: '或用一句話講', 'aria-label': '用一句話描述你家',
    onchange: (e) => { if (e.target.value.trim() !== S.said) applySaid(e.target.value); },
    // Enter 直接送出；Shift+Enter 換行；注音／拼音選字中的 Enter 不算
    onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); applySaid(say.value); } } }, S.said);
  const send = h('button', { class: 'send', id: 'saysend', 'aria-label': '送出這句話', onclick: () => applySaid(say.value) }, '→');
  const micLabel = h('span', { class: 'note', id: 'micnote', 'aria-live': 'polite' },
    S.heard === null ? ''
      : S.heard.length ? `聽到：${S.heard.join('、')}` : '沒聽出坪數或尺寸，可以再說一次，或直接填下面');
  let rec = null;
  const mic = h('button', { class: 'mic', id: 'mic', 'aria-label': '用說的', 'aria-pressed': 'false', disabled: !Recognition,
    onclick: () => {
      if (rec) return rec.stop();
      rec = new Recognition(); rec.lang = 'zh-TW'; rec.interimResults = true;
      mic.setAttribute('aria-pressed', 'true'); micLabel.textContent = '正在聽…說完再按一次（聲音由瀏覽器的語音服務處理）';
      rec.onresult = (e) => { say.value = [...e.results].map((r) => r[0].transcript).join(''); };
      rec.onerror = (e) => { rec = null; mic.setAttribute('aria-pressed', 'false'); micLabel.textContent = e.error === 'not-allowed' ? '沒有麥克風權限，請直接打一句話' : '沒聽清楚，再試一次或直接打字'; };
      rec.onend = () => { if (!rec) return; rec = null; if (S.step === 2) applySaid(say.value); };
      rec.start();
    } }, fromHTML('<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>'));
  const field = (key, label, unit, attrs = {}) => h('label', { class: 'field' }, h('span', {}, label),
    h('input', { type: 'number', inputmode: 'decimal', step: 'any', value: S.bad[key]?.value ?? c[key], id: 'f-' + key, placeholder: '—', ...attrs,
      'aria-invalid': S.bad[key] ? 'true' : false, 'aria-describedby': S.bad[key] ? 'e-' + key : false,
      oninput: (e) => { if (!S.bad[key]) return; e.target.removeAttribute('aria-invalid'); $('#e-' + key)?.remove(); },   // 一改就先收起舊的錯誤，改完再檢查
      onchange: (e) => {
        const ok = setField(key, e.target.value);
        const p = pingFromDims(c.len, c.wid);
        if (key !== 'ping' && p) { c.ping = String(p); delete S.bad.ping; }   // 有長寬就以長寬為準
        if (key === 'ping' && ok && c.ping) { c.len = ''; c.wid = ''; delete S.bad.len; delete S.bad.wid; }
        renderSoon();
      } }), h('em', {}, unit));
  const errors = (...keys) => keys.filter((key) => S.bad[key]).map((key) => h('p', { class: 'err', role: 'alert', id: 'e-' + key }, S.bad[key].msg));
  const dimsPing = pingFromDims(c.len, c.wid);
  const start = () => {
    const wrong = NUMERIC.find((key) => S.bad[key]);
    if (!wrong) { S.generated = false; return go(2); }
    render();                                   // 有填錯的欄位：不前進，帶到那一格並說明原因
    const el = $('#f-' + wrong); el.focus(); el.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
  };
  // 一個畫面只問一件事：設計師問一句，答案就在那句話下面；完整欄位與參考圖收起來，要的人再打開
  const q = nextQuestion(c);
  const questionTitle = {
    len: `你家${c.space}大概多大？`, floors: '建物總共幾層？', partition: '這次會動隔間嗎？',
    sprinkler: '天花板有撒水頭嗎？', unitFloor: '你家在第幾樓？',
    height: '天花板大概多高？', age: '你家是什麼屋況？',
  };
  const formOpen = S.formOpen || NUMERIC.some((key) => S.bad[key]);
  const chipsFor = (key, opts) => h('div', { class: 'inline ask', role: 'group' }, ...opts.map(([v, label]) => h('button', { class: 'chip', onclick: () => { c[key] = v; if (key === 'age') c.ageSet = true; render(); } }, label)));
  const quick = formOpen || !q.key ? null
    : q.key === 'len' ? h('div', { class: 'quick' }, h('div', { class: 'fields two' }, field('len', '長', '公尺'), field('wid', '寬', '公尺')), ...errors('len', 'wid'))
      : q.key === 'height' ? h('div', { class: 'quick' }, h('div', { class: 'fields two' }, field('height', '天花板高', '公尺')), ...errors('height'))
        : q.key === 'age' ? chipsFor('age', AGES.map((x) => [x, x]))
          : askInline(q.key);
  const form = !formOpen ? [] : [
    h('div', { class: 'meter', role: 'group', 'aria-label': '基本資料完整度' },
      h('div', { class: 'bar' }, h('i', { style: `width:${pct}%` })),
      h('div', { class: 'chips' }, ...k.items.map((i) => h('span', { class: 'tick' + (i.done ? ' done' : '') }, (i.done ? '✓ ' : '＋ ') + i.label))),
      h('p', { class: 'note', id: 'onsite' }, '填滿也只是基本資料：門窗、柱位、既有水電要現場確認。')),
    h('div', { class: 'cardbox' }, h('b', {}, '空間'),
      h('div', { class: 'fields' }, field('ping', '坪數', '坪'), field('len', '長', '公尺'), field('wid', '寬', '公尺'), field('height', '天花板高', '公尺')),
      ...errors('ping', 'len', 'wid', 'height'),
      dimsPing ? h('p', { class: 'note', id: 'pingnote' }, `依長 × 寬換算為 ${dimsPing} 坪。`) : null,
      h('div', { class: 'inline' }, h('span', { class: 'note' }, '屋況'), ...AGES.map((x) => h('button', { class: 'chip', 'aria-pressed': String(c.ageSet && c.age === x), onclick: () => { c.age = x; c.ageSet = true; render(); } }, x)))),
    h('div', { class: 'cardbox' }, h('b', {}, '建物'),
      h('div', { class: 'inline', role: 'group', 'aria-label': '房屋類型' }, h('span', { class: 'note' }, '房屋類型'),
        ...[['apt', '公寓／大樓'], ['house', '透天獨棟']].map(([v, label]) => h('button', { class: 'chip', id: 'house-' + v, 'aria-pressed': String((c.housing || 'apt') === v), onclick: () => { c.housing = v; render(); } }, label))),
      h('div', { class: 'fields' }, field('floors', '建物總樓層', '層', { step: 1 }), c.housing === 'house' ? null : field('unitFloor', '你家在第幾樓', '樓', { step: 1 })),
      ...errors('floors', 'unitFloor'),
      h('div', { class: 'inline', role: 'group', 'aria-label': '天花板有撒水頭嗎' }, h('span', { class: 'note' }, '天花板有撒水頭嗎'),
        ...[['yes', '有'], ['no', '沒有']].map(([v, label]) => h('button', { class: 'chip', id: 'spr-' + v, 'aria-pressed': String(c.sprinkler === v), onclick: () => { c.sprinkler = c.sprinkler === v ? '' : v; render(); } }, label))),
      h('div', { class: 'inline', role: 'group', 'aria-label': '會動隔間嗎' }, h('span', { class: 'note' }, '會動隔間或加廁所浴室嗎'),
        ...[['yes', '會'], ['no', '不會']].map(([v, label]) => h('button', { class: 'chip', id: 'part-' + v, 'aria-pressed': String(c.partition === v), onclick: () => { c.partition = c.partition === v ? '' : v; render(); } }, label))))];
  const docsCard = !(S.docsOpen || S.docs.length || S.docError) ? null : h('div', { class: 'cardbox' }, h('b', {}, '參考圖'),
    h('p', { class: 'note', id: 'docsrole' }, '留給專業團隊看；目前不會被自動判讀，不會改變 3D 或金額。檔案只留在你的瀏覽器。'),
    input, drop,
    S.docError ? h('p', { class: 'err', role: 'alert' }, S.docError) : h('span', { hidden: true }),
    S.docs.length ? list : h('span', { hidden: true }));
  dock(cta(pct ? '下一步：挑風格' : '先跳過，挑風格', start, '', { id: 'generate' }));
  app.append(...[h('div', { class: 'shead' }, backBtn(1, '上一步', () => { S.started = false; go(1); }), h('h1', { 'data-question': q.key ?? 'ready' }, questionTitle[q.key] ?? '你家的需求已整理好')),
    agent(q.text, { id: 'asking' }), quick,
    h('div', { class: 'voice' }, mic, h('div', { class: 'voicebody' }, say, micLabel), send),
    h('div', { class: 'inline more' },
      h('b', { id: 'score' }, `基本資料完整度 ${pct}%`),
      h('button', { class: 'link', id: 'openform', 'aria-expanded': String(formOpen), onclick: () => { S.formOpen = !formOpen; render(); } }, formOpen ? '收起欄位' : '自己填欄位'),
      docsCard ? null : h('button', { class: 'link', id: 'opendocs', onclick: () => { S.docsOpen = true; render(); } }, '附參考圖')),
    S.lostDocs && !S.docs.length ? h('p', { class: 'err', id: 'lostdocs' }, '重新整理後，先前附的圖要再附一次。') : null,
    ...form, docsCard,
    ].filter(Boolean));   // DOM 的 append 會把 null 印成字，先濾掉
};

/* ---- 3 3D 成品 ---- */
SCREENS[3] = () => {
  if (!S.cond.style) setStyle(pickStyle(S.scores));
  S.generated = true;
  // 整戶：下一間與整戶花費放在貼底的動作列
  const nextRoom = () => { const on = S.home.rooms.filter((r) => r.on), i = on.findIndex((r) => r.id === S.room); return on[(i + 1) % on.length]; };
  const dockHome = () => { const n = nextRoom(); dock(n && n.id !== S.room ? h('button', { class: 'soft', id: 'nextroom', onclick: () => { enterRoom(n.id); render(); app.scrollTop = 0; } }, `下一間：${n.name}`) : null, cta('看整戶要花多少', () => go(4), '', { id: 'tocost' })); };
  if (multi() && S.tab === 'all') {
    const home = homeNow();
    dockHome();
    return app.append(h('div', { class: 'shead' }, backBtn(2), h('h1', {}, '整個家')),
      agent('點平面圖或上面的房間，一間一間看。', { id: 'designer' }),
      h('ul', { class: 'rooms' }, ...home.rows.map((x) => h('li', {}, h('b', {}, x.name), h('span', { class: 'dim' }, x.ping ? `${x.ping} 坪` : ''),
        h('span', { class: 'amt' }, `${x.est.low}–${x.est.high} 萬`), h('button', { class: 'mini', onclick: () => { enterRoom(x.id); render(); } }, '看設計')))));
  }
  const c = S.cond, current = look(), est = estimateNow(), size = roomSize(c, est.ping);
  const findings = findingsNow(), summary = regSummary(findings);
  // 改細節是開關：再按一次就取消。每一步都留著，可以復原。
  const done = S.versions[S.v].edits ?? [];
  const editLabel = (i) => EDITS[i][0].replace('沙發', { 臥室: '床頭', 餐廳: '餐椅', 書房: '工作椅' }[c.space] ?? '沙發');
  // 廚房與衛浴沒有沙發和地毯，那兩項就不出現
  const editable = (i) => i < 4 && !(['廚房', '衛浴'].includes(c.space) && (i === 0 || i === 2));
  const actions = (fs) => fs.filter((f) => f.law && f.state === 'action').map((f) => f.title);
  const edit = (i) => {
    const on = !done.includes(i), edits = on ? [...done, i] : done.filter((x) => x !== i);
    S.versions = [...S.versions.slice(0, S.v + 1), { look: edits.reduce((l, n) => EDITS[n][1]({ ...l }), { ...STYLES[c.style] }), edits }];
    S.v = S.versions.length - 1;
    // 改完回一句：錢差多少、法規上多了或少了什麼
    S.note = editReply({ label: editLabel(i), on, before: est, after: estimateNow(), legalBefore: actions(findings), legalAfter: actions(findingsNow()) });
    render();
  };
  // 用說的改：聽得懂的就是上面那幾個修改和六種風格；聽不懂就照實說
  const told = (text) => {
    if (!text.trim()) return;
    const got = parseEdit(text, EDITS.slice(0, 4).map((_, i) => editLabel(i)));
    const todo = got.edits.filter((e) => done.includes(e.edit) !== e.on), said = [];
    if (got.style && got.style !== c.style) { setStyle(got.style); said.push(`好，換成${STYLES[got.style].name}。`); }
    else if (todo.length) {
      const edits = todo.reduce((list, e) => (e.on ? [...list, e.edit] : list.filter((x) => x !== e.edit)), done);
      S.versions = [...S.versions.slice(0, S.v + 1), { look: edits.reduce((l, n) => EDITS[n][1]({ ...l }), { ...STYLES[c.style] }), edits }];
      S.v = S.versions.length - 1;
      said.push(editReply({ label: todo.map((e) => (e.on ? editLabel(e.edit) : `取消「${editLabel(e.edit)}」`)).join('、'), on: true, before: est, after: estimateNow(), legalBefore: actions(findings), legalAfter: actions(findingsNow()) }));
    } else if (got.edits.length) said.push('這個已經是你要的樣子了。');
    // 聽不懂的每一段都說出來，不悄悄略過
    if (got.unknown.length) said.push(`${got.unknown.map((u) => `「${u}」`).join('、')}我還不會改，目前能改的是上面那幾項和風格。`);
    S.note = said.join(''); render();
  };
  const tell = h('input', { type: 'text', id: 'tell', class: 'tell', placeholder: editable(2) ? '或直接說：我不要地毯' : '或直接說：牆換成暖白', 'aria-label': '用說的改設計', enterkeyhint: 'send',
    onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) told(e.target.value); } });
  const adopted = adoptedSet();
  const applied = appliedRoom().curatedItems ?? [];
  const layout = roomLayout(sceneSize(est.ping)).layout;
  const furniture = showCuration && c.space === '客廳'
    ? FURNITURE.filter(([key]) => layout[key]) : [];
  const picked = furniture.find(([key]) => key === S.furnitureSlot);
  const feedback = h('p', { class: 'note', id: 'furniture-feedback', role: 'status' }, S.catalogFeedback ?? '');
  const options = picked ? h('div', { id: 'furniture-options', class: 'catalog-content', role: 'group',
    'aria-label': `挑選${picked[1]}` }, h('p', { role: 'status' }, '正在查詢單品庫…')) : null;
  if (picked) {
    const [key, label] = picked;
    catalogPopover.append(
      h('div', { class: 'catalog-top' }, h('h2', { id: 'catalog-title' }, `更換${label}`),
        h('button', { id: 'catalog-close', type: 'button', onclick: closeFurniture }, '關閉')),
      h('p', { class: 'note catalog-caption' }, '商品圖片為 AI 示意，3D 為尺寸與造型示意。'),
      feedback, options);
    catalogPopover.hidden = false;
    const selected = applied.find(row => row.slotId === key);
    const budget = adopted?.furnitureQuote.budgetTwd;
    const remaining = budget == null ? undefined : budget - adopted.furnitureQuote.totalTwd + (selected?.subtotalTwd ?? 0);
    const request = catalogRequest(size, budget);
    const rowFor = product => catalogPlacement(product, key, layout[key], otherFurniture(layout, key), request);
    const changeFurniture = (product, row) => {
      if (selected?.productId === product.id) {
        feedback.textContent = `${label}目前已選「${product.name}」。`;
        return;
      }
      if (adopted) {
        const items = adopted.furnitureQuote.items.map(item => item.slotId === key ? row : item);
        const totalTwd = items.reduce((sum, item) => sum + item.subtotalTwd, 0);
        const replacement = readCuration({ ...adopted, customized: true,
          furnitureQuote: { ...adopted.furnitureQuote, items, totalTwd },
        }, request);
        if (!replacement) {
          feedback.textContent = '這件商品不符合擺位或套組預算。';
          return;
        }
        S.curation = { ...S.curation, result: replacement };
      } else {
        S.catalogChoices[catalogRoomId()] = { sizeKey: sizeKey(size),
          rows: [...roomCatalogRows(size).filter(row => row.slotId !== key), { slotId: key, product }],
        };
      }
      S.catalogFocus = `catalog-${product.id}`;
      S.catalogFeedback = `已換成「${product.name}」。`;
      render();
    };
    loadCatalog(key).then(products => {
      if (!options.isConnected) return;
      const available = products.map(product => ({ product, row: rowFor(product) }))
        .filter(({ product, row }) => row && (remaining == null || product.priceTwd <= remaining));
      options.replaceChildren(...[
        h('p', {}, h('b', {}, `${label}目前款式`), `　${selected?.name ?? '原本款式'}`),
        available.length ? h('ul', { class: 'catalog-options' }, ...available.map(({ product, row }) => {
          const { width, depth, height } = product.dimensionsMm;
          return h('li', {}, h('button', { class: 'chip catalog-item', type: 'button',
            id: `catalog-${product.id}`, 'aria-pressed': String(product.id === selected?.productId),
            onclick: () => changeFurniture(product, row) },
          catalogThumbnail(product.id), h('strong', {}, product.name), h('small', {}, `${product.variant}・${width / 10} × ${depth / 10} × ${height / 10} cm`),
          h('small', {}, `${priceLabel(product.priceTwd)} 測試價`)));
        })) : h('p', { class: 'note' }, budget == null
          ? '單品庫目前沒有適合這個擺位的商品。' : '單品庫目前沒有符合擺位和套組預算的商品。'),
        !adopted && selected ? h('button', { class: 'chip', type: 'button', onclick: () => {
          S.catalogChoices[catalogRoomId()] = { sizeKey: sizeKey(size),
            rows: roomCatalogRows(size).filter(row => row.slotId !== key) };
          S.catalogFeedback = `已還原${label}。`;
          render();
        } }, '還原原本款式') : null,
      ].filter(Boolean));
      if (S.catalogFocus) {
        const current = document.getElementById(S.catalogFocus);
        current?.focus({ preventScroll: true });
        current?.scrollIntoView({ block: 'nearest' });
        S.catalogFocus = null;
      }
    }).catch(() => {
      if (options.isConnected) options.replaceChildren(h('p', { role: 'status' }, '暫時無法載入單品庫。'),
        h('button', { class: 'chip', type: 'button', onclick: render }, '重新載入'));
    });
  }
  const furniturePicker = furniture.length ? h('section', { class: 'tweak', id: 'furniture-picker',
    'aria-labelledby': 'furniture-heading' }, h('b', { id: 'furniture-heading' }, '更換單品'),
    h('p', { class: 'note' }, '點房間裡的家具，或在這裡選擇。3D 以商品尺寸外框示意。'),
    h('div', { class: 'chips', role: 'group', 'aria-label': '選家具' }, ...furniture.map(([key, label]) =>
      h('button', { class: 'chip', id: `furniture-${key}`, type: 'button',
        'aria-expanded': String(key === S.furnitureSlot), 'aria-controls': 'catalog-popover',
        onclick: () => openFurniture(key),
      }, label)))) : null;
  const notes = size.roomRef ? ['試擺與拖放使用房間 GLB 附帶的地板輪廓、柱位和門扇避讓區。']
    : designNotes(c, current, roomLayout(sceneSize(est.ping)), S.reasons);
  app.append(
    h('div', { class: 'panel' },
      h('div', { class: 'shead' }, backBtn(2), h('h1', {}, `${roomLabel()}・${STYLES[c.style].name}`)),
      agent(S.note || notes[0], { id: 'designer' }),
      h('details', { class: 'whyso', id: 'whyso', open: S.whyOpen, ontoggle: (e) => { S.whyOpen = e.target.open; } }, h('summary', {}, '為什麼這樣配'), h('ul', {}, ...notes.map((t) => h('li', {}, t)))),
      h('div', { class: 'tweak' }, h('div', { class: 'tweakhead' }, h('b', {}, '換風格'), multi() && S.home.rooms.length > 1 ? h('label', { class: 'check', id: 'styleall' }, h('input', { type: 'checkbox', checked: S.styleAll !== false, onchange: (e) => { S.styleAll = e.target.checked; } }), '整個家一起換') : null),
        // 三色色票（牆、地板、沙發）加名稱
        h('div', { class: 'styles' }, ...SWIPE_ORDER.map((k) => h('button', { class: 'styleopt', 'aria-pressed': String(c.style === k), onclick: () => {
            keepEdits();
            const all = multi() && S.styleAll !== false;
            if (multi()) { if (all) { S.home.style = k; S.home.rooms.forEach((r) => { delete r.style; }); } else curRoom().style = k; }
            setStyle(k); S.note = `好，${all ? '整個家' : multi() ? `只有${roomLabel()}` : ''}換成${STYLES[k].name}。`; render();
          } },
          h('span', { 'aria-hidden': 'true' }, h('i', { style: `background:${STYLES[k].wall}` }), h('i', { style: `background:${STYLES[k].floor}` }), h('i', { style: `background:${STYLES[k].sofa}` })), STYLES[k].name)))),
      showCuration && !S.home && c.space === '客廳'
        ? h('label', { class: 'tweak' }, '房間格局',
          h('select', { 'aria-label': '房間格局', onchange: event => {
            if (event.target.value) c.roomRef = event.target.value;
            else delete c.roomRef;
            S.furnitureSlot = null;
            S.note = '';
            render();
          } }, h('option', { value: '', selected: !size.roomRef }, '長寬高範本'),
          ...Object.entries(roomRegistry).map(([key, record]) =>
            h('option', { value:key, selected:key === size.roomRef }, record.layout.label))))
        : null,
      furniturePicker,
      renderCuration(),
      h('div', { class: 'tweak' }, h('b', {}, '改細節'),
        h('div', { class: 'chips' }, ...EDITS.map((_, i) => (editable(i) ? h('button', { class: 'chip', 'aria-pressed': String(done.includes(i)), onclick: () => edit(i) }, editLabel(i)) : null))),
        S.v > 0 ? h('p', { class: 'note', id: 'edits' }, done.length ? `已改 ${done.length} 項，再按一次可取消。` : '已回到原本的設計。', ' ',
          h('button', { class: 'link', id: 'undoedit', onclick: () => { S.versions = S.versions.slice(0, S.v); S.v -= 1; keepEdits(); S.note = '好，復原了上一步。'; render(); } }, '↩ 復原上一步')) : null,
        h('div', { class: 'tellrow' }, tell, h('button', { class: 'send', 'aria-label': '送出修改', onclick: () => told(tell.value) }, '→'))),
      multi() ? null : h('p', { class: 'note', id: 'ctx' }, `這個房間：${size.w} × ${size.d} 公尺、高 ${size.h} 公尺（${est.ping} 坪${est.assumedPing ? '，預設' : ''}）。${size.roomRef ? '門窗及柱位來自驗收範例模型。' : '門窗、柱位待現場確認。'}`,
        size.clamped ? '這個尺寸放不下一張沙發或超過 60 公尺，3D 取了最接近的大小。' : '', ' ', h('button', { class: 'link', onclick: () => go(1) }, c.len && c.wid ? '修改尺寸' : '填你家的尺寸')),
      multi() ? null : h('p', { class: 'note', id: 'assume' }, `以 ${est.ping} 坪${est.assumedPing ? '（預設）' : ''}、${c.age}${c.ageSet ? '' : '（預設）'}估算。`,
        est.assumedPing || !c.ageSet ? '坪數和屋況會讓金額差很多，' : '', h('button', { class: 'link', onclick: () => go(1) }, est.assumedPing || !c.ageSet ? '填我家的' : '修改')),
      h('div', { class: 'regbox' + (S.regsOpen ? ' open' : ''), id: 'regbox' },
        h('button', { class: 'regsum', id: 'regsum', 'aria-expanded': String(S.regsOpen), 'aria-controls': 'regdetail', onclick: () => { S.regsOpen = !S.regsOpen; render(); } },
          h('span', { class: 'dot ' + summary.permit, 'aria-hidden': 'true' }), h('span', {}, summary.text), h('span', { class: 'chev', 'aria-hidden': 'true' }, S.regsOpen ? '收起' : '看細節')),
        S.regsOpen ? h('div', { id: 'regdetail' }, regsList(findings), h('p', { class: 'note' }, REG_NOTE)) : null),
      ...findings.filter((f) => f.state === 'conflict').map((f) => h('p', { class: 'warn', role: 'status' }, h('b', {}, `${f.title}：`), f.detail)),
      ));
  if (multi()) dockHome(); else dock(cta('看要花多少', () => go(4), '', { id: 'tocost' }));
};

/* ---- 4 估價與施工圖 ---- */
const costDetails = (...content) => h('details', { class: 'cost-details', id: 'cost-details', open: costsOpen },
  h('summary', {}, '費用明細'), ...content);
SCREENS[4] = () => {
  const c = S.cond, current = look(), est = estimateNow(), k = knowledge();
  const max = Math.max(...est.items.map((i) => i.high));
  const setPing = (v) => { c.ping = String(Math.max(1, Math.round(v))); render(); };
  const money = h('div', { class: 'cardbox' },
    h('p', { class: 'note' }, `照這個設計做，預估花費`),
    h('p', { class: 'badge', id: 'estkind' }, est.assumedPing || !c.ageSet ? '範例估算，非正式報價' : '初步估算，非正式報價'),
    h('p', { class: 'note', id: 'know' }, `基本資料完整度 ${Math.round(k.score * 100)}%${est.narrowed ? `，區間已收窄 ${Math.round(est.narrowed * 100)}%` : ''}。`, ' ', h('button', { class: 'link', onclick: () => go(2) }, k.score < 1 ? '補條件讓它更準' : '修改條件')),
    h('p', { class: 'big', id: 'total' }, `${est.low}–${est.high} 萬`),
    h('p', { class: 'note', id: 'assume4' }, `假設：${est.ping} 坪${est.assumedPing ? '（預設，你還沒填）' : ''}、${c.age}${c.ageSet ? '' : '（預設，你還沒選）'}、中等建材、不動格局${c.noFurniture ? '、不含家具軟裝' : ''}。`),
    h('div', { class: 'inline' },
      // 有填長寬時坪數由長寬決定：顯示實際尺寸並連回去改，不提供會把長寬清掉的加減鈕
      c.len && c.wid ? h('span', { class: 'chip ghost', id: 'ping' }, `${est.ping} 坪・${c.len} × ${c.wid} 公尺 `, h('button', { class: 'link', onclick: () => go(1) }, '修改'))
        : h('div', { class: 'stepper', role: 'group', 'aria-label': '坪數' },
          h('button', { 'aria-label': '減少坪數', onclick: () => setPing(resolvePing(c) - 1) }, '−'),
          h('output', { id: 'ping' }, `${est.ping} 坪${est.assumedPing ? '（預設）' : ''}`),
          h('button', { 'aria-label': '增加坪數', onclick: () => setPing(resolvePing(c) + 1) }, '＋')),
      ...AGES.map((a) => h('button', { class: 'chip', 'aria-pressed': String(c.age === a), onclick: () => { c.age = a; c.ageSet = true; render(); } }, a))),
    h('label', { class: 'check', id: 'withfurniture' }, h('input', { type: 'checkbox', checked: !c.noFurniture, onchange: (e) => { c.noFurniture = !e.target.checked; renderSoon(); } }),
      c.noFurniture ? '把家具軟裝算進來（目前不含：沿用舊家具或自己買）' : '把家具軟裝算進來（沿用舊家具或自己買，可以取消）'),
    costDetails(h('ul', { class: 'items' }, ...est.items.map((i) => h('li', {}, h('b', {}, i.name), h('span', { class: 'amt' }, i.low === i.high ? `${i.low} 萬` : `${i.low}–${i.high} 萬`),
      h('small', {}, i.basis), h('span', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: `width:${(i.high / max) * 100}%` })))))),
    h('p', { class: 'note' }, '參考行情量級（尚未以實際單價表校正），中等建材、不動格局；不含家電與設計監工費。'));

  const selection = savedCuration(curationContext());
  if (selection) money.append(h('h2', {}, selection.customized ? '已調整單品的風格套組' : '已儲存的空間選物'), curationSummary(h, selection));

  const sheets = drawingSet(appliedRoom(), appliedLook(current), est, new Date().toISOString().slice(0, 10));
  const docs = summarize(S.docs);
  const findings = ruleFindings({ ...c, ping: est.ping }, current, docs);
  const registeredShell = roomSize(c, est.ping).roomRef;
  const mine = !registeredShell && (aboutThisHome(c) || S.unlocked);   // 沒有手動填的長寬，畫的只是範例空間：不賣。已解鎖的不收回。
  const missing = missingForHome(c);
  const view = (s) => {
    $('#viewerBody').replaceChildren(fromHTML(s.svg));
    const a = $('#viewerDownload');
    if (a.href.startsWith('blob:')) URL.revokeObjectURL(a.href);
    a.hidden = !S.unlocked;                     // 範例只能看，不提供下載
    if (S.unlocked) { a.href = URL.createObjectURL(new Blob([s.svg], { type: 'image/svg+xml' })); a.download = s.file; } else a.removeAttribute('href');
    $('#viewerNote').textContent = registeredShell ? '由房間 GLB 的格局資料繪製。' : mine ? '' : '這是範例空間（預設 8 坪）的 AI 初稿，不是你家的。';
    $('#viewerPrint').hidden = !S.unlocked;
    $('#viewerPrint').onclick = () => printSheet(s);
    $('#viewer').showModal();
  };
  // 存成 PDF：用瀏覽器的列印（另存為 PDF），紙張設成 A3 橫式，一張圖一頁
  const printSheet = (s) => {
    document.querySelector('iframe.printer')?.remove();
    const frame = h('iframe', { class: 'printer', title: '列印', 'aria-hidden': 'true' });
    document.body.append(frame);
    const d = frame.contentDocument;
    d.open(); d.write(`<!doctype html><title>${s.file.replace(/\.svg$/, '')}</title><style>@page{size:A3 landscape;margin:0}html,body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${s.svg}`); d.close();
    frame.contentWindow.focus(); frame.contentWindow.print();
  };
  const open = (s) => (!mine || S.unlocked ? view(s) : $('#unlock').showModal());   // 範例可以直接放大看；你家的要解鎖
  // 從 AI 初稿到可施工的圖：三個階段與各自的責任。後兩個階段的做法還在確認，不寫成已經具備。
  const stages = h('ol', { class: 'stages', id: 'stages' },
    h('li', { class: 'now' }, h('b', {}, '1　AI 初稿'), h('span', { class: 'pill' }, '現在'), h('p', {}, '依你填的長寬高、屋況、樓層自動配置空間、家具、燈位與插座。資料由你提供；圖上的門和窗位置是示意，還沒有你家實際的門窗、柱位、固定設備與既有機電。')),
    h('li', {}, h('b', {}, '2　專業團隊確認'), h('span', { class: 'pill tbd' }, '流程確認中'), h('p', {}, '由設計與施工團隊現場丈量、核對既有條件與法規。怎麼預約、由誰負責、費用與時程，還在確認，目前不包含在這個原型裡。')),
    h('li', {}, h('b', {}, '3　施工圖定稿'), h('span', { class: 'pill tbd' }, '標準確認中'), h('p', {}, '通過專業確認後才稱為可施工的圖。出圖標準還在確認。')));
  const drawings = h('div', { class: 'cardbox' + (mine && !S.unlocked ? ' locked' : ''), id: 'drawings' },
    h('div', { class: 'unlockrow' }, h('h2', {}, registeredShell ? '格局配置圖（驗收範例）' : multi() ? `${roomLabel()}的施工圖初稿${S.unlocked ? '（已解鎖）' : ''}` : !mine ? '施工圖初稿（範例）' : S.unlocked ? '你家尺寸的施工圖初稿（已解鎖）' : '你家尺寸的施工圖初稿'),
      !mine ? h('span', { class: 'note' }, `${sheets.length} 張・點擊放大`) : S.unlocked ? null : h('span', { class: 'note' }, '6 張・付費後清晰可放大、可下載')),
    h('p', { class: 'note', id: 'docsnote' }, registeredShell ? '依房間模型的地板輪廓、門窗及柱位繪製，供家具配置驗收。' : !mine ? `這是範例空間的圖，讓你先看會拿到什麼。要產生你家的，還缺：${missing.join('、')}。請手動補齊，或返回需求頁確認讀圖取得的資料。`
      : `依你填的 ${c.len || '—'} × ${c.wid || '—'} 公尺配置。${docs.total ? `已附 ${docs.text}，留給專業團隊確認時參考。` : ''}`),
    h('div', { class: 'sheets' }, ...sheets.map((s) => h('button', { class: 'sheetbtn', 'aria-label': `${s.title}${!mine ? '（範例），點擊放大' : S.unlocked ? '，點擊放大' : '（未解鎖）'}`, onclick: () => open(s) },
      fromHTML(s.svg), h('span', { class: 'tag' }, !mine ? `${s.title}・範例` : s.title), mine && !S.unlocked ? h('span', { class: 'lock', 'aria-hidden': 'true' }, '🔒') : null))),
    !mine && !registeredShell ? h('button', { class: 'chip', id: 'makemine', onclick: () => go(1) }, `產生我家的初稿（還缺${missing.join('、')}）`) : null,
    registeredShell ? null : h('b', {}, '從初稿到可以施工'), registeredShell ? null : stages);
  // 法規與施工條件評估：和 3D 頁同一份清單，這裡完整列出
  const regs = h('div', { class: 'cardbox', id: 'regs' },
    h('h2', {}, '法規與施工條件'),
    h('button', { class: 'regsum', id: 'regline', 'aria-expanded': String(S.regsOpen), onclick: () => { S.regsOpen = !S.regsOpen; render(); } },
      h('span', {}, regSummary(findings).text), h('span', { class: 'chev', 'aria-hidden': 'true' }, S.regsOpen ? '收起' : '看細節')),
    ...(S.regsOpen ? [regsList(findings), h('p', { class: 'note' }, REG_NOTE)] : []));
  // 下一步：把需求和方案帶走。存下來、和家人討論，或交給自己的設計師
  const summary = () => summaryText({ cond: c, look: current, edits: (S.versions[S.v].edits ?? []).map((i) => (c.space === '臥室' ? EDITS[i][0].replace('沙發', '床頭') : EDITS[i][0])),
    size: roomSize(c, est.ping), est, findings, reasons: S.reasons, score: k.score, link: `${location.origin}${location.pathname}#${toShare(S)}`, date: new Date().toISOString().slice(0, 10) });
  const copied = h('span', { class: 'note', 'aria-live': 'polite' });
  const takeaway = h('div', { class: 'cardbox', id: 'takeaway' },
    h('h2', {}, '把這個方案帶走'),
    h('p', { class: 'note' }, '需求、條件、估價和要辦的事整理成一份摘要，可以和家人討論，或交給你的設計師。'),
    h('div', { class: 'inline' },
      h('button', { class: 'btn', id: 'exportsum', onclick: () => {
        const a = h('a', { href: URL.createObjectURL(new Blob([summary()], { type: 'text/plain;charset=utf-8' })), download: 'home-design-summary.txt' });
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); copied.textContent = '已下載';
      } }, '下載方案摘要'),
      h('button', { class: 'btn ghost', id: 'copysum', onclick: async () => { try { await navigator.clipboard.writeText(summary()); copied.textContent = '已複製，可以直接貼到訊息裡'; } catch { copied.textContent = '複製不了，請用下載'; } } }, '複製文字'),
      copied));
  if (multi()) {
    // 整戶：合計、依房間／依工項，取消勾選就先不做那一間
    const home = homeNow(), rooms = S.home.rooms;
    const byRoom = h('ul', { class: 'rooms', id: 'byroom' }, ...home.rows.map((x) => h('li', {},
      h('input', { type: 'checkbox', checked: true, 'aria-label': `做${x.name}`, onchange: () => { rooms.find((r) => r.id === x.id).on = false; renderSoon(); } }),
      h('b', {}, x.name), h('small', { class: 'note' }, x.ping ? `${x.ping} 坪` : ''), h('span', { class: 'amt' }, `${x.est.low}–${x.est.high} 萬`))),
      ...rooms.filter((r) => !r.on).map((r) => h('li', {}, h('input', { type: 'checkbox', checked: false, 'aria-label': `做${r.name}`, onchange: () => { r.on = true; renderSoon(); } }), h('b', { style: 'color:var(--muted)' }, r.name), h('span', { class: 'dim' }, '先不做'))));
    const byItem = h('ul', { class: 'items', id: 'byitem' }, ...home.items.map((i) => h('li', {}, h('b', {}, i.name), h('span', { class: 'amt' }, i.low === i.high ? `${i.low} 萬` : `${i.low}–${i.high} 萬`))));
    app.append(h('div', { class: 'shead' }, backBtn(3, '回到設計'), h('p', { class: 'note' }, '整個家照這個設計做，大約要花'),
      h('div', { class: 'total' }, h('h1', { class: 'big', id: 'total' }, `${home.low}–${home.high}`, h('small', {}, '萬')), h('span', { class: 'badge', id: 'estkind' }, '範例估算，非正式報價')),
      h('p', { class: 'note', id: 'assume4' }, `${homeTitle(rooms)}・${c.age}${c.ageSet ? '' : '（預設）'}。`)),
      costDetails(h('div', { class: 'segm', role: 'group', 'aria-label': '怎麼看' }, ...[['room', '依房間'], ['item', '依工項']].map(([v, label]) => h('button', { 'aria-pressed': String(S.costTab === v), onclick: () => { S.costTab = v; render(); } }, label))),
      S.costTab === 'item' ? byItem : byRoom),
      h('p', { class: 'note' }, '取消勾選就先不做那一間，合計馬上更新。參考行情量級，不含家電與設計監工費。'),
      drawings, regs);
    return dock(h('p', { class: 'note' }, '整戶施工圖是 AI 初稿；專業團隊確認的流程還在確認中。'),
      S.unlocked ? null : cta('解鎖整戶施工圖', () => { $('#unlockprice').replaceChildren('價格待定 ', h('small', {}, '原型不會扣款')); $('#unlock').showModal(); }, '', { id: 'unlockhome' }));
  }
  app.append(h('div', { class: 'shead' }, backBtn(3), h('h1', {}, '估價與施工圖初稿')),
    h('div', { class: 'two' }, money, drawings),
    regs, takeaway);
  if (!S.unlocked) dock(mine ? cta('解鎖我家的施工圖初稿　NT$ 1,990', () => $('#unlock').showModal(), '', { id: 'unlockmine' }) : cta('填我家的長寬，產生我家的初稿', () => go(1), '', { id: 'needhome' }));
};
$('#payCancel').addEventListener('click', () => $('#unlock').close());
$('#payOk').addEventListener('click', () => { $('#unlock').close(); S.unlocked = true; if (S.step === 4) render(); });

// 從分享連結打開：直接帶到那個設計的 3D（不覆蓋對方沒給的欄位）
const shared = fromShare(location.hash, { styles: Object.keys(STYLES), edits: EDITS.length, ages: AGES });
if (shared) {
  S = fresh();
  Object.assign(S.cond, shared.cond);
  setStyle(shared.style);
  let cur = { ...STYLES[shared.style] };
  shared.edits.forEach((i, n) => { cur = EDITS[i][1]({ ...cur }); S.versions.push({ look: cur, edits: shared.edits.slice(0, n + 1) }); });
  S.v = S.versions.length - 1;
  S.step = 3; S.reached = 4; S.swiped = 0; S.started = true;
  history.replaceState(null, '', location.pathname + location.search);
}
render();
