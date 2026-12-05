import { designContext, designProposal, proposedLook, proposalLabels } from './fast-route/lib/design-proposal.js';
import * as designProposalLib from './fast-route/lib/design-proposal.js';
import { finishFilter, roomScene, stages } from './room-scenes.js';
import { roomDims, roomNavigationPlan, roomReferencePlan, roomReferenceSection, wireframeDrawingSet } from './fast-route/lib/drawings.js';
import { fitToShape, roomGeometry, signedArea, usableHomePlan } from './fast-route/lib/home-model.js';
import { legacyStatedSizes, statedSizes } from './fast-route/lib/stated-sizes.js';
import { DESIGN_PRIORITIES } from './fast-route/lib/generative-design.js';
import { pingFromDims } from './fast-route/lib/context.js';
import { planBounds, wholeHomePlan } from './fast-route/lib/home-plan-svg.js';
import { isWholeHomeBrief, wholeHomeFromBrief } from './fast-route/lib/whole-home-brief.js';
import { PLAN_ERRORS, MEDIA, savedPlanRoomSize } from './fast-route/lib/plan.js';
import { ALBUM_MAX, ALBUM_MIN, ALBUM_TYPES, photoDigest, readRoomPhotos, readSpaceImage } from './fast-route/lib/plan-client.js';
import { createPhotoRenderClient, newProjectKey } from './fast-route/lib/photo-render-client.js';
import { parseHome } from './fast-route/lib/intake.js';
import { designEstimate } from './fast-route/lib/estimate.js';
import { STYLES } from './fast-route/lib/taste.js';
import { fromFrame, LIMITS, movableObjects, movableRoomFurniture, normAngle, roomLayout, roomSize, setPlacementCatalog } from './fast-route/lib/layout.js';
import { catalogPlacement, isCatalogProduct, pieceRotation, replacementAngle } from './fast-route/lib/furniture-catalog.js';
import { curationRequest } from './fast-route/lib/curation.js';
import { heardTags, guessMark } from './fast-route/lib/feel.js';
import { furnitureBounds } from './fast-route/lib/layout.js';
import { hasSpaceRules, homeFindings, orientationFindings, spaceFindings } from './fast-route/lib/fengshui.js';
import { headingFrom, ROUGH_DIRECTIONS, steadyReader } from './fast-route/lib/fengshui/compass.js';
import { aisleWidth, apply as applyEdit, describe as describeEdit, dragValidator, editableItems, emptyRoomState, findFreeSpot,
  findPiece, nameOf, normalizeRoomState, replacementVerdict, snapSize, validate as validateEdit } from './fast-route/lib/edit-commands.js';
import { ADDABLE, editedLook, FINISHES, installEditFurniture, RESIZE, piecesFor } from './fast-route/lib/edit-furniture-catalog.js';
import { addPrices, addedCost, curatedAdjustments, editAdjustments, rugPricing } from './fast-route/lib/room-quote.js';
import { photoFinish, photoFinishFields, photoFinishLook } from './fast-route/lib/photo-finish.js';
import { layoutFindings } from './fast-route/lib/rules.js';
import { changeNote } from './fast-route/lib/summary.js';
import { GENERATIVE_CONVERTER, generateSpace, GenerateError, pruneBrief } from './fast-route/lib/generate-client.js';
import { generativeDimensionLimits } from './fast-route/lib/generative-home.js';
import { briefDiagram } from './fast-route/lib/brief-diagram.js';
import { FALLBACK_REASONS, planEdits } from './fast-route/lib/edit-ai.js';
import { buildEditReport, chooseProvider, providerFromParam, sendEditReport } from './fast-route/lib/edit-log.js';
import { setCatalog } from './fast-route/lib/edit-commands.js';
import { CATEGORIES, LICENCES, SURFACES, SURFACE_NAMES, effectiveMaterials, libraryItems, libraryLook, material, materialSpecs,
  searchLibrary, styleNames, surfaceOptions } from './fast-route/lib/style-library.js';
import { STARTER_STYLES, alternatives, clashes, learn, learnFromCommand, preferenceFit, recommendLooks, tune } from './fast-route/lib/style-advisor.js';
import { MODULES, evaluate, pinsOf } from './fast-route/lib/evaluate.js';
import { LIBRARY_DATA, loadLibraryData, thumbnailStyle } from './fast-route/lib/library-thumbnails.js';
import { mockPlan } from './fast-route/lib/edit-ai.js';
import { apiBase, backendReady as checkBackend, canonical, importBody, importProject, linkOf, ownerKey, readLinks, readProject, roomsForImport,
  roomsToApply, roomWrite, stateText, syncedRooms, withLocalSketches, writable, writeLink } from './fast-route/lib/project-sync.js';
import { createDraftStore, indexedDbBackend, readSources, sourcesOfV1, sourceOfV2, waitingSourceId, sourceExpired, withOpened, remapMediaRefs, OPENED_PREFIX, PENDING_PREFIX, V1_KEY, V2_PREFIX, MAX_DRAFT_BACKUP_BYTES,
  CONFLICT_SUFFIX, SOURCE_SUFFIX, KEEP_MS } from './fast-route/lib/draft-store.js';

import { adaptCatalogDocument } from './fast-route/lib/catalog-adapter.js';
import { comparePlacementIds, placementCatalog, placementKeys, placementReadView } from './fast-route/lib/placements-layout.js';
import { colourwaysOf, editedChanges, foldColourways, newPlacementPoses, resetBaseline, sizeAdjustedNotice, undoChange, withColourway,
  withoutColourways } from './fast-route/lib/editor-v2.js';
import { fitPlacements, reconcilePlacementSizes } from './fast-route/lib/placement-fit.js';
import { convertV1ToV2 } from './fast-route/lib/room-convert.js';
import { placementTarget, restorePlacementSnapshot } from './fast-route/lib/placement-actions.js';
import { createCatalogResolver } from './fast-route/lib/catalog-resolver.js';
import { isSafariStorage, needsBackup, noteBackup, noteDesignChange, readBackup, requestPersistence }
  from './fast-route/lib/backup-reminder.js';
import { HISTORY_CLEARED, checkImportedRoom, convertDraftRooms, expireV1Backup, noteCatalogRevision } from './fast-route/lib/draft-v2.js';
import { catalogCache, loadEditorCatalogue } from './fast-route/lib/catalog-client.js';
import { clearAccessKey, installAccessKey, saveAccessKey, validAccessKey } from './fast-route/lib/access-key.js';

const screen = document.querySelector('#screen');
const catalogueBackend = indexedDbBackend('interior-design.catalogue');
const catalogueOrigin = apiBase({meta:document.querySelector('meta[name="api-base"]')?.content, storage:localStorage});
// AD-107: a shared API on another server lets in only requests with an access key. Installed before the first request,
// so the catalogue, project sync and model loaders all carry it; a 401 asks for the key again (drawn once the page can).
let accessKeyAsk = null;
const accessKey = installAccessKey({origin:catalogueOrigin, storage:localStorage, onRejected:() => accessKeyAsk?.()});
const shareLink = /^#r=[A-Za-z0-9_-]+$/.test(location.hash);
const loadStudioScript = name => new Promise((resolve, reject) => {
  const script = document.createElement('script');
  script.src = './style-studio/prototype/' + name;
  script.onload = resolve;
  script.onerror = reject;
  document.head.append(script);
});
// The end-to-end hook exists before the catalogue loads, so a test can await it right after the page loads. Until the
// store is set up below, each call waits for the real hook and then forwards to it.
let storeHookReady;
if (!shareLink) {
  const ready = new Promise(resolve => { storeHookReady = resolve; });
  const later = name => async (...args) => (await ready)[name](...args);
  window.draftStore = {idle:later('idle'), all:later('all'), read:later('read'), pending:later('pending'), unclaimed:later('unclaimed')};
}
const editorCatalogue = shareLink ? null : await loadEditorCatalogue({origin:catalogueOrigin,
  cache:catalogCache(catalogueBackend, catalogueOrigin || location.origin), adapt:adaptCatalogDocument});
if (!shareLink) {
  if (editorCatalogue) {
    installEditFurniture(editorCatalogue.furniture);
    setPlacementCatalog(createCatalogResolver(editorCatalogue.document));
    window.HB_CATALOG = editorCatalogue.catalogue;
  } else {
    await loadStudioScript('catalog.js').catch(() => {});
  }
  if (window.HB_CATALOG) await loadStudioScript('reco.js').catch(() => {});
}

const furnitureCatalogCache = new Map(), furnitureCatalogState = new Map(), furnitureCatalogPending = new Set();
async function loadFurnitureCatalog(slotId, retry = false) {
  if (furnitureCatalogPending.has(slotId)) return;
  if (!retry && furnitureCatalogCache.has(slotId)) return;
  furnitureCatalogPending.add(slotId);
  furnitureCatalogState.set(slotId, '載入家具資料庫商品…');
  try {
    const response = await fetch('/api/curate-space', {method:'POST', headers:{'content-type':'application/json'},
      body:JSON.stringify({action:'list-furniture', slotId}), signal:AbortSignal.timeout(12000)});
    if (response.status === 503) throw new Error('選物服務未開啟（SPACE_CURATION_ENABLED=1）');
    if (!response.ok) throw new Error('家具資料庫暫時無法使用');
    const body = await response.json();
    if (!Array.isArray(body.products)) throw new Error('商品清單格式不正確');
    furnitureCatalogCache.set(slotId, body.products.filter(isCatalogProduct));
    furnitureCatalogState.set(slotId, '');
  } catch (error) {
    furnitureCatalogState.set(slotId, error?.message || '家具資料庫暫時無法使用');
  } finally {
    furnitureCatalogPending.delete(slotId);
    // Every section of the selected piece is on the page at once, so the list shows wherever the panel is scrolled.
    if (location.hash.startsWith('#edit')) {
      screen.querySelector('[data-catalog-slot="' + CSS.escape(slotId) + '"]')?.dispatchEvent(new Event('catalogready'));
    }
    // The furniture list (D1) offers the same products for the piece it shows.
    else if (location.hash.startsWith('#materials') && draft.libItem === slotId) render(false);
  }
}
/**
 * One trial product as the replacement for one piece of a room: whether it can stand there, and how to put it in.
 * The editor (換一件) and the furniture list (D1) both use this, so a product is chosen, checked and saved one way:
 * the catalogue's placement rule, the same collision test as every other edit, and one commit to the room's edits.
 * `item` is the piece from editableItems (key, label, piece).
 */
function catalogueSwap(space, item, product, room = editRoom(space)) {
  const geometry = roomLayout(room).layout;
  const current = room.edits?.curatedItems?.find(row => row.slotId === item.key);
  const request = curationRequest({...room, style:roomStyleName(space), budgetTwd:Number.MAX_SAFE_INTEGER, wall:'自然搭配'});
  const anchor = geometry[item.key] ?? item.piece;
  // Everything else that stands on the floor, the homeowner's own and added pieces included.
  const otherPieces = [...['sofa','table','chair','sideboard'].filter(key => key !== item.key && geometry[key]).map(key => geometry[key]),
    ...(geometry.own ?? []), ...(geometry.added ?? [])];
  const placement = catalogPlacement(product, item.key, {...anchor, rotationDegrees:replacementAngle(item.key, anchor)}, otherPieces, request);
  const isCurrent = current?.productId === product.id;
  const target = editsTarget(space);
  if (target.edits?.v === 2) {
    // v2: the product replaces the placement (same identity and pose) with its own receipt (D7 a), checked by the
    // shared catalogue command validator (collision, door, walkway) instead of a curatedItems row.
    const p = placementTarget(target.edits, item.key);
    // The product faces the way v1 put it (replacementAngle, carried by catalogPlacement): for the chair and the coffee
    // table that is not the illustrative piece's own turn (AD-102).
    const cmd = p && placement && {op:'replaceCatalogFurniture', target:p.instanceId, selection:{itemId:product.id, variantIndex:0},
      rotationY:normAngle(placement.placement.rotationDegrees * Math.PI / 180), quote:{unitPriceTwd:placement.unitPriceTwd, name:placement.name, ...(placement.variant && {variant:placement.variant})}};
    const verdict = !cmd ? {ok:false, reason:'放不下：請檢查尺寸、門口與走道'} : isCurrent ? {ok:true, reason:''} : validateEdit(room, cmd);
    const apply = () => commit(space, '將' + item.label + '換成' + product.name, 'user', () => {
      // The fabric of the room's own sofa or chair waits for 換回這件 (v2Colourways).
      if (legacyPiece(space, item.key)) target.productColourways = {...target.productColourways, [item.key]:colourways(space)[item.key]};
      target.edits = applyEdit(target.edits, cmd, room);
      draft.materialTier = 'base';
    });
    return {placement, isCurrent, verdict, apply};
  }
  const withProduct = () => {
    const next = cloneEdits(roomEdits(space));
    next.curatedItems = [...(next.curatedItems ?? []).filter(row => row.slotId !== item.key),
      {...placement, dimensionsMm:{...product.dimensionsMm}}];
    delete next.positions[item.key];
    delete next.rotations[item.key];
    delete next.variants[item.key];
    delete next.sizes[item.key];
    return normalizeRoomState(next);
  };
  // The same collision test as every other edit: turned outlines of all solid pieces, the door and the walkway.
  const verdict = !placement ? {ok:false, reason:'放不下：請檢查尺寸、門口與走道'}
    : isCurrent ? {ok:true, reason:''} : replacementVerdict(room, withProduct(), item.key);
  /** Puts the product in and returns the note about the quote and the rules. Call only when `verdict.ok` and not current. */
  // A product has its own price: the older 省一點／好一點 price step of this home ends with the same change, so the
  // note, the history and undo all see it (from the editor and from D1 alike).
  const apply = () => commit(space, '將' + item.label + '換成' + product.name, 'user', () => {
    (onDraft(space) ? draft : space).edits = withProduct();
    draft.materialTier = 'base';
  });
  return {placement, isCurrent, verdict, apply};
}
/** The trial product standing in for one piece of a room, as saved with the room (null: the piece is the illustrative one). */
const catalogueRow = (space, slotId) => roomEdits(space || undefined).curatedItems?.find(row => row.slotId === slotId) ?? null;
/** A picture of a trial product, rendered from its own 3D model (scripts/render-catalog-thumbnails.mjs). */
const cataloguePicture = productId => './imagery/catalog/' + productId + '.webp';
/** The products that have such a picture (the same ids that have a model, see loadCatalogModels in scene.js). */
const hasCataloguePicture = productId => /^mock-(sofa|table|chair)-0[1-8]$/.test(productId);
const millimetres = size => size.width + ' × ' + size.depth + ' × ' + size.height + ' mm';
const railLinks = document.querySelectorAll('[data-rail]');
const rail = document.querySelector('.rail');
const menu = document.querySelector('.project-menu');
const catalogue = window.HB_CATALOG;

const rooms = ['客廳', '餐廳', '廚房', '客衛', '主臥', '主衛', '次臥 1', '次臥 2'];
const areas = [9, 4.5, 3, 1.5, 5.5, 1.5, 3.5, 4];
const baseRoomCosts = [
  {floor:[4,7],wall:[2,4],cabinet:[5,10],light:[4,7],curtain:[2,3],furniture:[9,17]},
  {floor:[2,3],wall:[1,2],cabinet:[6,10],light:[2,4],curtain:[2,3],furniture:[5,8]},
  {floor:[3,5],wall:[3,5],cabinet:[14,23],water:[3,5],light:[5,8]},
  {floor:[1,2],wall:[2,3],cabinet:[1,2],fixture:[5,8],water:[4,6],light:[1,2]},
  {floor:[2,4],wall:[2,2],cabinet:[7,12],light:[3,5],curtain:[2,3],furniture:[8,13]},
  {floor:[1,2],wall:[2,3],cabinet:[2,3],fixture:[4,7],water:[4,7],light:[2,3]},
  {floor:[1,2],wall:[1,1],cabinet:[6,10],light:[3,5],curtain:[2,3],furniture:[7,12]},
  {floor:[2,3],wall:[1,2],cabinet:[7,11],light:[3,4],curtain:[2,3],furniture:[8,13]},
];
const looks = ['靜謐橡木', '霧灰', '墨綠'];
const lookNotes = ['橡木、米白、一張紅椅', '霧灰沙發、磚紅單椅', '米白沙發、墨綠單椅'];
const livingFurniture = [
  {key:'chair', label:'單椅', names:['磚紅休閒椅', '墨綠休閒椅'], materials:['磚紅絨布', '墨綠絨布'], colors:['#a64c42','#515936'], extra:[1,1], cut:[1,2], size:'寬 68 × 深 72 × 高 76 公分', materialSpec:'柚木＋絨布', lead:'交期 2–3 週', stock:'現貨示意'},
  {key:'sofa', label:'沙發', names:['米白模組沙發', '霧灰模組沙發'], materials:['米白布', '霧灰布'], colors:['#d5c7af','#919da4'], extra:[1,2], cut:[4,7], size:'寬 240 × 深 95 × 高 78 公分', materialSpec:'亞麻混紡布', lead:'交期 3–4 週', stock:'訂製示意'},
];
const tierOptions = [
  {key:'save', label:'省一點', sign:'−', adjust:[-1,-1], photo:'./imagery/hq-living-fog.jpg', note:'入門布面款（示意）'},
  {key:'base', label:'現在這款', sign:'', adjust:[0,0], photo:'./imagery/living-4.webp', note:'目前配置款（示意）'},
  {key:'plus', label:'好一點', sign:'+', adjust:[2,2], photo:'./imagery/hq-living-green.jpg', note:'實木旗艦款（示意）'},
];
const roomOptions = [
  livingFurniture[1].names, ['橡木圓餐桌', '胡桃木餐桌'],
  ['淺橡木廚櫃', '暖白廚櫃'], ['橡木浴櫃', '暖白浴櫃'],
  ['橡木床頭板', '亞麻床頭板'], ['懸浮橡木浴櫃', '石紋浴櫃'],
  ['橡木書桌櫃', '淺灰書桌櫃'], ['橡木床架', '胡桃木床架'],
];
const roomItemSpecs = [
  '寬 240 × 深 95 × 高 78 公分・布面', '直徑 120 × 高 75 公分・實木貼皮',
  '寬 260 × 深 60 × 高 85 公分・系統板材', '寬 90 × 深 48 × 高 80 公分・防潮木作',
  '寬 180 × 深 15 × 高 110 公分・木作繃布', '寬 120 × 深 50 × 高 80 公分・防潮木作',
  '寬 160 × 深 60 × 高 210 公分・系統木作', '寬 150 × 深 200 × 高 95 公分・實木框架',
];
const shots = ['站在門口往裡拍', '有窗戶的那一面', '天花板與樑', '插座、開關、冷氣孔'];
const shotTips = [
  ['站在門口往裡拍', '，讓牆角和地板都入鏡。'],
  ['對著有窗戶的那一面拍', '，確認採光方向。'],
  ['手機往上抬一點', '，把天花板和樑拍進來。'],
  ['近拍牆面的插座、開關', '和冷氣孔位置。'],
];
const stageNotes = [
  '範例毛胚空間',
  '淺橡木地板、白牆、柔光捲簾',
  '橡木牆板、懸浮櫃、白色高櫃',
  '模組沙發、黑鐵茶几、紅絨單椅',
  '嵌燈與日光一起看',
];
const genericStageNotes = ['範例毛胚空間', '鋪設地坪並整理牆面', '安裝固定設備或收納', '放入用品與軟裝', '查看完成後的照明'];
const fields = [
  ['格局：三房兩廳兩衛', '範例格局・固定資料', '範例'],
  ['各間尺寸與坪數', '8 個範例空間・點平面圖可改', '範例'],
  ['門窗與採光面', '範例為 6 扇窗、主要採光朝南', '範例'],
  ['範例樑位：主臥床頭上方', '確認你家的實際樑位', '請確認'],
  ['天花板高度', '拍一張地板到天花板的照片，或直接填', '待補'],
  ['給排水與瓦斯位置', '廚房、主衛、客衛・上傳機電圖最準', '待補'],
];
const quizStages = ['回家', '怎麼煮', '怎麼收', '怎麼睡', '誰會來'];
const quizRoomMap = [
  {room:0, hint:'玄關、客廳'},
  {room:2, hint:'廚房、餐廳'},
  {room:0, hint:'客廳、收納櫃'},
  {room:4, hint:'主臥'},
  {room:1, hint:'客廳、餐廳'},
];
const questions = [
  ['回到家第一件事？', ['東西先放好', '進門要有地方收鞋和包'], ['直接進客廳', '玄關越開闊越好']],
  ['平常在家煮飯嗎？', ['幾乎不煮', '外食為主'], ['週末才煮', '偶爾需要備餐的地方'], ['天天煮，還會一起煮', '需要大檯面，兩個人站得開']],
  ['東西怎麼收？', ['都藏起來', '櫃門關上看不到'], ['喜歡的擺出來', '留展示層架']],
  ['怎麼睡得好？', ['怕光也怕吵', '床不要對窗'], ['喜歡自然醒', '讓日光進來']],
  ['誰會來家裡？', ['常有朋友來', '客廳要坐得下'], ['以家人為主', '四個人以內']],
];
const extraChanges = {
  screen: {name:'玄關加屏風櫃', detail:'風水建議', room:0, item:'cabinet', extra:[1,2]},
  bed: {name:'主臥床轉 90 度靠牆', detail:'風水建議', room:4, item:'furniture', extra:[1,1]},
  ceiling: {name:'不動天花板', detail:'法規建議・是否免申請待專業確認', room:0, item:'light', extra:[0,0]},
  lamp: {name:'落地燈', detail:'加一樣東西', room:0, item:'furniture', extra:[1,1]},
  rug: {name:'地毯', detail:'加一樣東西', room:0, item:'furniture', extra:[1,2]},
  entry: {name:'玄關收納櫃', detail:'加一樣東西', room:0, item:'cabinet', extra:[3,5]},
  curtain: {name:'加門簾', detail:'風水建議', room:3, item:'fixture', extra:[0,1]},
  wealth: {name:'財位收納矮櫃', detail:'風水建議', room:0, item:'cabinet', extra:[1,2]},
};
const addable = ['lamp', 'rug', 'entry'];
const planMarks = {entry:[0, '玄關收納'], screen:[0, '屏風櫃'], bed:[4, '床轉向'], curtain:[3, '門簾'], wealth:[0, '財位矮櫃']};
const uploadTypes = 'image/*,.pdf,application/pdf,.usdz,.ply,.obj,.e57,.las,.glb';
const teams = [
  ['示意團隊 A', '擅長：木作收邊、新成屋'],
  ['示意團隊 B', '擅長：開放式廚房、系統櫃'],
  ['示意團隊 C', '擅長：老屋翻新、水電重拉'],
  ['示意團隊 D', '擅長：小坪數收納、輕裝修'],
];
const briefTags = ['靜謐橡木', '收納都藏起來', '米白為主', '一個重點色', '淺色地板'];
const scanSteps = [
  ['載入範例平面', '三房兩廳兩衛，共 8 個空間'],
  ['載入範例尺寸', '公尺與坪數可在下頁調整'],
  ['載入門窗與採光示例', '以下欄位都來自同一個範例'],
  ['標出可補充欄位', '樑位、天花板與管線可自行確認'],
  ['整理成空間條件', '缺的標待補'],
];
const buildSteps = [
  ['載入法規檢核示例', '示範警報器與逃生動線的檢查項目'],
  ['載入家具配置', '示例家具附尺寸與材質'],
  ['整理示意報價', '列出家具、材料與工項的範例金額'],
  ['準備完工示意圖', '套用所選的客廳風格'],
];

const newDraft = () => ({
  room: 0, style: 0, shot: 0, roomSizes: new Map(), zoomIndex: 1, editZoomIndex: 1, editRoomSize: false,
  filter: '', regFilter: 'all', fengFilter: 'all', view: '實景', wholeView: '等角', sceneMode:'orbit',
  changedRooms: new Set(), chairChanged: false, materialTier: 'base', libItem: 'chair',
  idea: '', referenceRound:0, referenceVotes:new Map(), referenceSeen:new Set(), planCycle:'month', planTier:1, planReturn:'result',
  tuneMessage: '', photos: [], supplementalPhotos: [], source: null, pendingSource: null, mepFile: '',
  houseAge: null, excludedQuoteKeys: new Set(), signedIn: false,
  windowType: '落地窗', scan: {len:562, wid:471, ceil:285, beam:242},
  appliedLayout: false, changes: [], layoutVersion: 1, removed: new Set(), positions:{}, editMode:'3d', own: [],
  edits: null, history: [], future: [], confirmReset: false, aiPlan: null,
  aiText: '', aiTextScope: null, aiLoading: false, aiApplied: null, aiLastTarget: null, aiProgress: 0,
  ownDraft: {w:68, d:72, h:76, link:'', photo:''},
  editItem: 'chair', editTab: '換一款', editMessage: '', addOpen: false,
  dismissed: new Set(), fengOn: true, fengAnswers: {stove:true, hall:false}, facing: null, facingApprox: false, facingMessage: '', moveInYear: null, quizStep: 0, quizAnswers: [], prefsShared: false, shareMessage: '',
  unlocked: false, drawing: 'A-01', drawingTab: '平面', comparisonStage: 4, compareSplit: 46,
  floor: '', floorInput: '', note: '', refs: '', tags: briefTags.slice(0, 4),
  teamType: '設計師＋工班', teams: new Set(), sentTeams: [], sentSnapshot: null, sent: false, slotPicked: '',
});

const browseHomes = [
  ['example', 0, 0, '客廳・9 坪', '靜謐橡木', './imagery/living-4.webp'],
  ['example-fog', 0, 1, '客廳・9 坪', '霧灰', './imagery/hq-living-fog.jpg'],
  ['example-dining', 1, 0, '餐廳・4.5 坪', '暖光木質', roomScene(1)],
  ['example-bedroom', 4, 0, '主臥・5.5 坪', '床頭木牆', roomScene(4)],
  ['example-study', 6, 0, '書房・3.5 坪', '整面書牆', roomScene(6)],
];

const projects = new Map([
  ['oak', {name:'新家・客廳', page:'project', draft:newDraft()}],
  ['family', {name:'新家・等角', page:'whole', draft:newDraft()}],
  ['floorplan', {name:'新家・平面', page:'read', draft:newDraft()}],
  ['upload', {name:'爸媽家・客廳', page:'scanning', draft:{...newDraft(),
    pendingSource:{label:'現場照片', files:['爸媽家客廳.jpg']}}}],
  ...browseHomes.map(([id, room, style, label, name]) => [id, {
    name, page:'result', isExample:true, sample:{room, style, title:label.split('・')[0] + '・' + name},
    draft:{...newDraft(), room, style, changedRooms:new Set(style === 1 ? [0] : []), chairChanged:style === 2},
  }]),
]);

let projectId = 'oak';
let draft = projects.get(projectId).draft;
let projectCount = 0;
const photo = roomScene(0);
const image = (n = draft.style) => [photo, './imagery/hq-living-fog.jpg', './imagery/hq-living-green.jpg'][n];
const premium = ['unlocked', 'edit', 'own', 'quiz', 'profile', 'compliance', 'feng', 'drawings', 'team', 'sent', 'notices'];
const standalone = ['entry', 'homes', 'browse', 'tool', 'camera', 'pricing', 'signup', 'checkout', 'impression', 'sketching', 'layout-preview', 'draft-recovery', 'heard', 'styles', 'first-draft', 'gather', 'size-guess', 'photo-album', 'composing'];

// Keep Chinese words and measurements together while preserving the original copy.
const proseSegmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('zh-Hant', {granularity:'word'}) : null;
function proseParts(text) {
  if (typeof text !== 'string' || !/[一-龥]/u.test(text)) return [text];
  const parts = text.split(/(\d+(?:[.,]\d+)*(?:\s*[×–～]\s*\d+(?:\.\d+)?)*\s*(?:公分|公尺|毫米|平方公尺|萬元|萬|坪|張|件|組|天|秒|mm|cm|%))/gu);
  return parts.flatMap((part, index) => {
    if (!part) return [];
    if (index % 2) return [el('span', {class:'text-unit'}, part)];
    if (!proseSegmenter) return [part];
    return Array.from(proseSegmenter.segment(part), ({segment, isWordLike}) =>
      isWordLike && segment.length > 1 ? el('span', {class:'text-unit'}, segment) : segment);
  });
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([key, value]) => {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value != null && value !== false) node.setAttribute(key, value);
  });
  const content = children.flat().filter(value => value != null && value !== false);
  node.append(...(tag === 'p' ? content.flatMap(proseParts) : content));
  return node;
}

function svg(html) {
  const wrap = document.createElement('span');
  wrap.innerHTML = html.trim();
  return wrap.firstElementChild;
}

const brandMark = (size = 30) => svg(`<svg width="${size}" height="${size}" viewBox="0 0 200 200" aria-hidden="true"><rect x="8" y="8" width="184" height="184" rx="40" fill="#1F1D1A"/><path d="M100 28v26" stroke="#D6D1C8" stroke-width="3"/><path d="M68 116a32 32 0 0 0 64 0Z" fill="#FFFBD6"/><path d="M100 52C66 52 44 80 41 116H159C156 80 134 52 100 52Z" fill="#F6F4EF"/></svg>`);
const liangSvg = (size = 30, dark = false) => svg(dark
  ? `<svg class="liang-icon" width="${size}" height="${size}" viewBox="-6 -6 212 212" aria-hidden="true"><circle cx="100" cy="118" r="84" fill="#FFFFFF" opacity="0.12"/><path d="M100 -6v46" stroke="#D6D1C8" stroke-width="3"/><path d="M62 113a38 38 0 0 0 76 0Z" fill="#FFFFFF"/><path d="M100 44C60 44 34 76 30 113H170C166 76 140 44 100 44Z" fill="#C9A77C"/></svg>`
  : `<svg class="liang-icon" width="${size}" height="${size}" viewBox="-6 -6 212 212" aria-hidden="true"><circle cx="100" cy="118" r="84" fill="#F6F4EF" opacity="0.7"/><path d="M100 -6v46" stroke="#1B2118" stroke-width="3"/><path d="M62 113a38 38 0 0 0 76 0Z" fill="#FFFBD6"/><path d="M100 44C60 44 34 76 30 113H170C166 76 140 44 100 44Z" fill="#1F1D1A"/><circle cx="85.5" cy="130" r="4" fill="#29251F"/><circle cx="114.5" cy="130" r="4" fill="#29251F"/></svg>`);

const ic = (paths, size = 18) => svg(`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`);
const IC = {
  upload: () => ic('<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M5 20h14"/>', 20),
  camera: () => ic('<path d="M4 8h4l2-3h4l2 3h4v11H4z"/><circle cx="12" cy="13" r="3.5"/>', 20),
  arrow: () => ic('<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>', 16),
  lock: (s = 16) => ic('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', s),
  shield: () => ic('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="m9 12 2 2 4-4"/>', 16),
  compass: () => ic('<circle cx="12" cy="12" r="9"/><path d="m15 9-2 5-4 1 2-5z"/>', 16),
  help: () => ic('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7"/><path d="M12 17h.01"/>', 16),
  list: () => ic('<path d="M5 6h14"/><path d="M5 12h14"/><path d="M5 18h9"/>', 18),
  compare: () => ic('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 3v18"/>', 18),
  plus: () => ic('<path d="M12 5v14M5 12h14"/>', 18),
  check: () => ic('<path d="m5 12 5 5 9-10"/>', 16),
  pen: () => ic('<path d="M4 20h4L19 9l-4-4L4 16z"/>', 20),
  folder: () => ic('<path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/>', 20),
  mic: () => ic('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/>', 19),
  home: () => ic('<path d="M4 11l8-7 8 7v9H4z"/><path d="M12 15v2"/>', 18),
  user: () => ic('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', 18),
  menu: () => ic('<path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/>', 18),
  grid: () => ic('<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>', 18),
  cube: () => ic('<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5"/><path d="M12 12v9"/>', 18),
  heart: () => ic('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>', 18),
  chat: () => ic('<path d="M4 5h16v11H9l-5 4z"/>', 18),
  bell: () => ic('<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>', 18),
  resize: () => ic('<path d="M4 9V4h5"/><path d="M20 15v5h-5"/><path d="M4 4l6 6"/><path d="M20 20l-6-6"/>', 18),
  swap: () => ic('<path d="M4 8h13"/><path d="m14 4 4 4-4 4"/><path d="M20 16H7"/><path d="m10 12-4 4 4 4"/>', 18),
  palette: () => ic('<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.1-.9-1.5-.9-2.5 0-1 .8-1.8 1.9-1.8H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7.5" r="1"/><circle cx="14.5" cy="7.5" r="1"/>', 18),
  rotate: () => ic('<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>', 18),
  copy: () => ic('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>', 18),
  eye: () => ic('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', 18),
  eyeOff: () => ic('<path d="M3 3l18 18"/><path d="M10.6 5.1A9.6 9.6 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1"/><path d="M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>', 18),
  unlock: () => ic('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/>', 18),
  trash: () => ic('<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/>', 18),
  close: () => ic('<path d="M6 6l12 12M18 6 6 18"/>', 18),
  undo: () => ic('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>', 18),
  redo: () => ic('<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>', 18),
  more: () => ic('<circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="19" cy="12" r="1.3" fill="currentColor"/>', 18),
  check: () => ic('<path d="m5 12 5 5 9-10"/>', 16),
  expand: () => ic('<path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/>', 18),
  ruler: () => ic('<path d="M3 17 17 3l4 4L7 21z"/><path d="m7 13 2 2M10 10l2 2M13 7l2 2"/>', 18),
};

const liangBubble = (...content) => el('div', {class:'liang-bubble'}, liangSvg(30), el('span', {}, ...content.flatMap(proseParts)));
const actions = (...children) => el('div', {class:'actions'}, ...children);
const stack = (...children) => el('div', {class:'stack'}, ...children);
const scopedPages = ['own','drawings','team','sent','notices','compliance','feng','quiz','profile','materials','compare','project','whole'];
const phoneBoardPhase = new Map([['compare', 2], ['quiz', 3], ['feng', 3], ['drawings', 3], ['team', 3]]);
const workspaceGrid = (left, right, extra = '') => {
  const scoped = draft.spaces && scopedPages.includes(right.dataset.panel);
  const phase = phoneBoardPhase.get(right.dataset.panel);
  return el('div', {class:'workspace-grid ' + extra + (scoped ? ' scoped-workspace' : '')},
    scoped && focusedHeader(phase ?? 3, phase === undefined ? undefined : phaseDefs.map(([label]) => label)), left, right);
};
const href = (page, id = projectId) => '#' + page + '?project=' + id;
const room3DLink = (label, className) => el('a', {
  href:draft.seen3D ? href('result') + '&view=orbit' : href('generating'), class:className,
}, label);
// The plan of a room is a view of its 3D (平面); only a plan with several rooms keeps its own check page (B5′).
const wholePlanCheck = () => Boolean(draft.homeModel) || isWholeHomeBrief(draft.idea) ||
  Boolean(draft.wholePlan) && (draft.spaces ?? []).filter(space => space.planRoomName !== undefined).length > 1;
const planLink = (label, className = 'button') => el('a', {
  href:!wholePlanCheck() && draft.seen3D ? href('result') + '&view=plan' : href('layout-preview'), class:className,
}, label);
const go = (page, id = projectId) => {
  const target = href(page, id);
  if (location.hash === target) render();
  else location.hash = target;
};
/* ---------- saving: the homeowner's own projects survive a reload (built-in examples always start fresh) ---------- */
const TRANSIENT = ['aiPlan', 'aiOpen', 'aiLoading', 'aiProgress', 'aiApplied', 'aiLastTarget', 'aiText', 'aiTextScope', 'focusFinding', 'menu', 'toast', 'confirmReset', 'pendingStyle', 'pendingResultStyle', 'historyOpen', 'moreOpen', 'hintOpen', 'pieceActive', 'sizeNotice', 'roomOutside', 'historyNotice'];
function encodeDraft(state) {
  roomEdits(null, state);   // fold legacy fields into the per-space edit state before saving
  for (const space of state.spaces ?? []) if (space?.name && !onDraft(space, state)) roomEdits(space, state);
  return JSON.stringify(state, function (key, value) {
    if (value instanceof Set) return {$set:[...value]};
    if (value instanceof Map) return {$map:[...value]};
    if (typeof value === 'function' || (typeof Blob !== 'undefined' && value instanceof Blob)) return undefined;
    if (typeof value === 'string' && (value.startsWith('blob:') || value.length > 300000)) return '';   // large photos do not fit the browser's storage
    if (key === 'space' && value && typeof value === 'object') return undefined;
    // Pending AI previews, menus and toasts are moments, not part of the design: never saved.
    if (this === state && TRANSIENT.includes(key)) return undefined;
    return value;
  });
}
const decodeDraft = text => JSON.parse(text, (key, value) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Array.isArray(value.$set) ? new Set(value.$set) : Array.isArray(value.$map) ? new Map(value.$map) : value
    : value);
/** History snapshots copy the room's edits; keep the last steps and leave sketch images out of them (they stay on the piece). */
const lightHistory = (entries = [], keep = 20) => keep > 0 ? entries.slice(-keep).map(entry => {
  // A v2 snapshot keeps no sketches (they are on the room, by instance id) and must keep its exact v2 shape.
  const strip = snap => snap && (snap.edits?.v === 2 ? snap : {...snap, edits:{...snap.edits, own:(snap.edits?.own ?? []).map(({sketch, ...piece}) => piece)}});
  return {...entry, before:strip(entry.before), after:strip(entry.after)};
}) : [];
/*
 * Saving (ARCHITECTURE.md §4; the storage rules themselves are in fast-route/lib/draft-store.js).
 *  - The design of a project is shared by every tab. Each accepted change is one operation: written at once to its own
 *    pending record, then committed in one IndexedDB transaction. Two tabs that change the same version both keep their
 *    design: the second becomes a second project in 「我的家」, and that tab continues on it.
 *  - Where a tab is in a project (room, page, selected piece, panel, zoom, plan/3D, drawing tab) belongs to the tab:
 *    it is kept in sessionStorage and never makes a design operation.
 *  - The stores of earlier versions are read-only sources.
 * Looking around, redrawing and taking in another tab's design never create an operation.
 */
const VIEW_FIELDS = ['room', 'activeSpace', 'zoomIndex', 'editZoomIndex', 'editRoomSize', 'filter', 'regFilter', 'fengFilter', 'view', 'wholeView',
  'libItem', 'editMode', 'editItem', 'editTab', 'panelTab', 'editMessage', 'addOpen', 'drawing', 'drawingTab', 'comparisonStage', 'compareSplit',
  'planReturn', 'hubView', 'resumeAt', 'sceneMode', 'payMethod', 'payInvoice', 'paidFrom', 'ownStart', 'materialsReturn', 'shot', 'tuneMessage', 'facingMessage', 'shareMessage', 'hintSeen', 'editPlanCentre'];
const VIEW_SESSION = 'interior-design.view.v3:';
const VIEW_DEFAULT = 'interior-design.view.v2:';     // written by an earlier version: only a default for a first visit
const CHANGED_KEY = 'interior-design.changed.v3';
const newId = () => globalThis.crypto?.randomUUID?.().replaceAll('-', '') ?? Math.random().toString(36).slice(2) + Date.now().toString(36);
const TAB_ID = newId();
const TAB_LOCK = 'interior-design.tab:';
let syncing = false;        // a redraw caused by another tab's design only reads
let storeDown = false;      // the transaction store could not be read
let importWaiting = [];     // snapshots of older sources that are not imported yet
let splitNote = '';
const owners = new Map();   // operation id -> the project of this tab it was made on
let refreshResultSaveControl;
const readJson = (storage, key) => { try { return JSON.parse(storage.getItem(key) ?? 'null'); } catch { return null; } };
/** The saved form of a draft, split into the design and this tab's place in it. */
function draftParts(project) {
  const content = JSON.parse(encodeDraft(project.draft)), view = {};
  for (const key of VIEW_FIELDS) if (key in content) { view[key] = content[key]; delete content[key]; }
  delete content.activeSpaceId;
  const openRoomId = project.draft.spaces?.[project.draft.activeSpace]?.id;
  if (openRoomId) view.activeSpaceId = openRoomId;
  return {content, view};
}
// editedAt (when the design last changed, for 「上次編輯」) is saved with the design but is not part of what makes two designs differ.
const projectText = project => { const {content} = draftParts(project); delete content.editedAt; return JSON.stringify([project.name, content]); };
const viewText = project => JSON.stringify({page:project.page, view:draftParts(project).view});
const newProjectId = number => 'demo-' + number + '-' + newId().slice(0, 10);
/** A room or piece that another tab removed: this tab goes to one that exists. */
function settleView(state) {
  if (state.activeSpaceId && state.spaces) {
    const index = state.spaces.findIndex(space => space?.id === state.activeSpaceId);
    if (index >= 0) state.activeSpace = index;
  }
  if (state.spaces?.length && !state.spaces[state.activeSpace]?.name) {
    const first = state.spaces.findIndex(space => space?.name);
    state.activeSpace = first < 0 ? 0 : first;
  }
  if (!(Number.isInteger(state.room) && state.room >= 0 && state.room < rooms.length)) state.room = 0;
  // A draft saved without a time of day (or with one this version does not know) is shown at noon.
  if (!LIGHT_TIMES.some(([key]) => key === state.daylight)) state.daylight = 'noon';
  return state;
}
function projectFromRecord(record, place = readJson(sessionStorage, VIEW_SESSION + record.id) ?? readJson(localStorage, VIEW_DEFAULT + record.id), flags = {}) {
  // Missing fields come from a fresh draft, so drafts saved by older versions open with today's defaults.
  const restored = {...newDraft(), ...decodeDraft(JSON.stringify(record.draft ?? {})), ...decodeDraft(JSON.stringify(place?.view ?? {}))};
  if (restored.homeModel && !usableHomePlan(restored.homeModel)) delete restored.homeModel;
  for (const key of ['roomSizes', 'referenceVotes']) if (!(restored[key] instanceof Map)) restored[key] = new Map();
  for (const key of ['changedRooms', 'removed', 'referenceSeen', 'dismissed', 'teams', 'excludedQuoteKeys']) if (!(restored[key] instanceof Set)) restored[key] = new Set(restored[key] ?? []);
  Object.assign(restored, {menu:null, toast:null, aiPlan:null, aiOpen:false, confirmReset:false});
  const project = {id:record.id, name:record.name ?? '草稿', page:place?.page ?? record.page ?? 'project', draft:settleView(restored), isNew:true,
    number:Number(record.number) || 0, rev:Number(record.rev) || 0, lastOp:null, ...(record.origin ? {origin:record.origin} : {}),
    activeAt:Number(record.activeAt) || null, claimed:Boolean(record.claimed), gen:record.gen ?? null, ...flags};
  migrateQuoteKeys(restored);  // Upgrading stored selections is not a homeowner edit.
  reviewSavedTextSizes(restored);
  project.savedText = projectText(project);
  project.savedView = viewText(project);
  return project;
}

function updateDraftMediaReferences(project, aliases) {
  if (!aliases?.length) return false;
  const updated = remapMediaRefs(project.draft, new Map(aliases));
  if (updated === project.draft) return false;
  const wasSaved = projectText(project) === project.savedText;
  Object.assign(project.draft, updated);
  if (wasSaved) project.savedText = projectText(project);
  return true;
}

function updateCommittedCaptures(project, result) {
  if (!result.roomCaptures?.length || result.projectId !== project.id || result.gen !== project.gen) return false;
  const wasSaved = projectText(project) === project.savedText;
  let changed = false;
  for (const {roomId, capture, capturePhotos} of result.roomCaptures) {
    const room = project.draft.spaces?.find(space => space.id === roomId);
    if (!room || (room.capture?.revision ?? 0) >= capture.revision) continue;
    Object.assign(room, {capture, capturePhotos});
    changed = true;
  }
  if (changed && wasSaved) project.savedText = projectText(project);
  return changed;
}

const draftStore = createDraftStore({
  backend:indexedDbBackend(),
  local:localStorage,
  // With Web Locks every tab holds a lock for as long as it lives, so others can tell; without them the store uses the record's age.
  isTabAlive:globalThis.navigator?.locks?.query
    ? async id => (await navigator.locks.query()).held.some(lock => lock.name === TAB_LOCK + id)
    : null,
  onCommitted:(op, result) => {
    const project = owners.get(op.opId);
    owners.delete(op.opId);
    if (!project) return;
    const aliasesChanged = updateDraftMediaReferences(project, result.mediaAliases);
    const capturesChanged = updateCommittedCaptures(project, result);
    if (aliasesChanged || capturesChanged) {
      inBackground(() => {
        if (projects.get(projectId) === project && !hasPendingAlbum(project.draft) && projectText(project) === project.savedText) redrawFromOthers();
      });
    }
    project.rev = result.rev;
    if (result.gen) project.gen = result.gen;
    if (result.projectId !== project.id) continueOnCopy(project, result.projectId);
    announce();
  },
  onChange:() => refreshResultSaveControl?.(),
});
globalThis.navigator?.locks?.request?.(TAB_LOCK + TAB_ID, () => new Promise(() => {}))?.catch?.(() => {});
const channel = globalThis.BroadcastChannel ? new BroadcastChannel('interior-design.drafts') : null;
function announce() {
  channel?.postMessage({from:TAB_ID});
  try { localStorage.setItem(CHANGED_KEY, TAB_ID + ':' + Date.now()); } catch { /* the channel, a reopen or a tab switch catch up */ }
}
let background = Promise.resolve();
const inBackground = work => { background = background.then(work).catch(error => console.warn('draft sync', error?.name)); return background; };

/** Keep the page, show another project id in the address (no navigation, no redraw). */
function setAddressProject(id) {
  const [route, query = ''] = location.hash.slice(1).split('?');
  const params = new URLSearchParams(query);
  if (!params.has('project')) return;
  params.set('project', id);
  history.replaceState(null, '', '#' + route + '?' + params.toString().replaceAll('%7E', '~'));
  lastHash = location.hash;
}
/** Another writer committed first: this tab's design is now a project of its own, and the tab stays with it. */
function continueOnCopy(project, copyId) {
  const from = project.id;
  if (projects.get(from) === project) projects.delete(from);
  project.id = copyId;
  project.origin = {kind:'conflict', of:from};
  if (!project.name.endsWith(CONFLICT_SUFFIX)) project.name += CONFLICT_SUFFIX;
  project.savedText = projectText(project);
  projects.set(copyId, project);
  try { sessionStorage.setItem(VIEW_SESSION + copyId, viewText(project)); } catch { /* the view is a convenience */ }
  if (projectId === from) {
    projectId = copyId;
    splitNote = '另一個分頁先存了不同的修改。這一頁的版本已另存成「' + project.name + '」，兩份都在「我的空間」。';
    setAddressProject(copyId);
  }
  inBackground(() => refreshFromStore(true));
}

/** This tab's place in each project (sessionStorage). Also called when the page goes away: some view changes do not redraw. */
function saveViews() {
  for (const [id, project] of projects) {
    if (!project.isNew) continue;
    const place = viewText(project);
    if (place === project.savedView) continue;
    try { sessionStorage.setItem(VIEW_SESSION + id, place); } catch { /* the view is a convenience */ }
    project.savedView = place;
  }
}
function saveProjects(media = [], mediaProject = projects.get(projectId)) {
  saveViews();
  if (syncing) return;
  for (const [id, project] of projects) {
    if (!project.isNew) continue;
    const text = projectText(project);
    if (text === project.savedText) continue;
    // A system change (AD-089: rooms converted to v2 on opening) is saved without counting as the owner's edit.
    if (!project.systemChange) {
      project.draft.editedAt = Date.now();
      noteDesignChange(localStorage, id, project.draft.editedAt);   // AD-090: a change no backup holds yet
    }
    delete project.systemChange;
    // One design change: bound to this project and to the version this tab actually edited.
    const {content} = draftParts(project);
    const op = {opId:newId(), tab:TAB_ID, at:Date.now(), projectId:id, gen:project.gen ?? null, parent:project.lastOp, baseRev:project.rev ?? 0,
      name:project.name, number:project.number ?? 0, page:project.page,
      draft:{...content, history:lightHistory(content.history), future:lightHistory(content.future)}};
    project.lastOp = op.opId;
    project.activeAt = op.at;
    project.savedText = text;
    delete project.fromSource;
    owners.set(op.opId, project);
    draftStore.submit(op, {media:project === mediaProject ? media : []});
  }
  refreshResultSaveControl?.();
  inBackground(() => draftStore.idle().then(showStorageNotice));
  if (projects.get(projectId)?.draft.seen3D) backendTask(() => { syncSizes(); return importShown(); });
}

/** Read what is committed (and what waits in pending records) into this tab. Never writes. */
async function refreshFromStore(redraw = false) {
  const shown = projects.get(projectId);
  let changed = false;
  const records = await draftStore.readAll();
  storeDown = records === null;
  const busy = new Set(owners.values());
  for (const record of records ?? []) {
    projectCount = Math.max(projectCount, Number(record.number) || 0);
    const mine = projects.get(record.id);
    try {
      if (!mine || (mine.waitingCopy && !draftStore.pending().some(op => op.opId === mine.waitingCopy))) { projects.set(record.id, projectFromRecord(record)); changed = true; continue; }
      if (mine.waitingCopy) continue;
      if (mine.isNew) { mine.claimed = Boolean(record.claimed); mine.activeAt = Number(record.activeAt) || mine.activeAt; }
      if (hasPendingAlbum(mine.draft)) continue;
      // A repair can change an attachment ID while this tab still has edits waiting to be saved.
      if (mine.gen === record.gen && updateDraftMediaReferences(mine, record.mediaAliases)) changed = true;
      if (!mine.isNew || busy.has(mine) || projectText(mine) !== mine.savedText) continue;   // this tab's own change comes first
      if ((Number(record.rev) || 0) === (mine.rev ?? 0) && !mine.fromSource) continue;
      // The design comes from the other tab; the room, page and selection stay this tab's own.
      const taken = projectFromRecord(record, {page:mine.page, view:draftParts(mine).view});
      taken.savedView = mine.savedView;   // what this tab last wrote to its session, not what it shows now
      carryRoomAlbums(mine, taken);
      projects.set(record.id, taken);
      changed = true;
    } catch (error) {
      console.warn('saved project skipped', error?.name);
    }
  }
  // A project this tab read from the store and has not changed, and that is no longer stored, expired (SPEC G3).
  if (records) for (const [id, project] of [...projects]) {
    if (!project.isNew || !(project.rev > 0) || project.waitingCopy || project.fromSource || busy.has(project) || hasPendingAlbum(project.draft)) continue;
    if (records.some(record => record.id === id) || projectText(project) !== project.savedText) continue;
    projects.delete(id);
    changed = true;
  }
  // Changes that reached a pending record but not the transaction store (it is unavailable) can still be opened.
  const waiting = draftStore.pending().filter(op => !draftStore.isOpen(op.opId));
  for (const [id, project] of [...projects]) {
    if (!project.waitingCopy) continue;
    if (waiting.some(op => op.opId === project.waitingCopy)) continue;   // still only in its pending record
    // Its operation is committed: the design now lives under the id the transaction gave it. A tab that is
    // showing the waiting version moves there, address included.
    const result = await draftStore.resultOf(project.waitingCopy);
    if (records?.some(record => record.id === id) && (!result || result.projectId === id)) { delete project.waitingCopy; continue; }
    projects.delete(id);
    changed = true;
    if (result && projectId === id && projects.has(result.projectId)) {
      projectId = result.projectId;
      setAddressProject(result.projectId);
    }
  }
  const parents = new Set(waiting.map(op => op.parent).filter(Boolean));
  for (const op of waiting) {
    if (parents.has(op.opId)) continue;   // a later change of the same tab is the one to show
    const mine = projects.get(op.projectId);
    const asRecord = {id:op.projectId, name:op.name, number:op.number, page:op.page, draft:op.draft, rev:op.baseRev};
    if (!mine) { projects.set(op.projectId, {...projectFromRecord(asRecord), lastOp:op.opId, waitingCopy:op.opId}); changed = true; continue; }
    if (!mine.isNew || mine.waitingCopy || projectText(projectFromRecord(asRecord)) === projectText(mine)) continue;
    const copyId = op.projectId + '~w' + op.opId;   // the whole operation id: the address stays resolvable after it is committed
    if (!projects.has(copyId)) { projects.set(copyId, {...projectFromRecord({...asRecord, id:copyId, name:op.name + '（待存的版本）'}), lastOp:op.opId, waitingCopy:op.opId}); changed = true; }
  }
  if (!redraw) return changed;
  if (!projects.has(projectId)) projectId = 'oak';   // the shown project expired: the page says it cannot find the draft
  const current = projects.get(projectId);
  if (current !== shown || (changed && lastPage === 'homes')) redrawFromOthers();
  else showStorageNotice();
  return changed;
}
function redrawFromOthers() {
  syncing = true;
  try { render(false); } finally { syncing = false; }
  // What drawing the page set on the draft is not a change of this tab: the next version from another tab is taken in too.
  const current = projects.get(projectId);
  if (current?.isNew && !new Set(owners.values()).has(current)) current.savedText = projectText(current);
}
/** Import what the stores of earlier versions hold. What cannot be imported yet still opens straight from its source. */
async function importOlder(sources = readSources(localStorage)) {
  const results = await draftStore.importSources(sources);
  // Not imported, and still worth waiting for: a dated draft whose seven days are over is neither listed nor counted.
  const failed = results.filter(entry => entry.failed && !sourceExpired(entry.source, Date.now())).map(entry => entry.source);
  importWaiting = [...importWaiting.filter(old => !sources.some(source => source.id === old.id && source.kind === old.kind)), ...failed];
  // Imported now: what this tab showed straight from the source gives way to the stored project (read next).
  const stillWaiting = new Set(importWaiting.map(source => waitingSourceId(source)));
  for (const [id, project] of [...projects]) {
    if (project.fromSource && !stillWaiting.has(project.fromSource) && projectText(project) === project.savedText) projects.delete(id);
  }
  // Not imported yet: every different content of a source opens (and downloads) on its own, under an address of its
  // own ('<project>~i<content id>', never the id of a stored project), also when the id already has a stored project or another waiting snapshot.
  for (const source of failed) {
    try {
      const mark = waitingSourceId(source);
      if (projects.has(mark)) continue;
      const waitingName = (source.name ?? '草稿') + SOURCE_SUFFIX[source.kind] + '・待匯入';
      projects.set(mark, projectFromRecord({...source, id:mark, name:waitingName, rev:0}, undefined, {fromSource:mark}));
    } catch (error) { console.warn('saved project skipped', error?.name); }
  }
  for (const source of sources) projectCount = Math.max(projectCount, source.number || 0);
  return results;
}
/** Everything that can bring this tab up to date: pending records of any tab, older sources, committed projects. */
/**
 * The address names a version that waited in a pending record ('<project>~w<operation id>') and this tab does not have
 * it: its operation may be committed by now. Show the project it became, under the same page.
 */
let addressNote = '';
let addressNoteFor = null;   // the project address the note was found for
let addressNoteLink = null;  // {id, name}: the older draft this address may also mean, when it can be opened
const addressProject = () => new URLSearchParams(location.hash.split('?')[1] ?? '').get('project');
/**
 * Runs for every address that names a project (a cold start, and every change of address in an open tab). What it
 * finds belongs to that address only: the note is cleared first, and nothing is applied when the address has changed
 * again while the store was being asked.
 */
async function resolveWaitingAddress() {
  const id = addressProject();
  addressNote = '';
  addressNoteLink = null;
  addressNoteFor = id;
  // The same snapshot under the address this version gives it while it waits ('~i'): the one comparison of project id
  // and content id that both branches below use.
  const waitingTwin = id ? projects.get(id.replace(/~s([0-9a-z]+)$/, '~i$1')) : null;
  if (id && projects.has(id) && /~s[0-9a-z]+$/.test(id)) {
    // An address of this form was, in earlier builds, also the address of an older draft that waited to be imported.
    // When that draft is another work than the one stored under this id, say so instead of silently showing the
    // other design: where the draft is now, or that it is gone.
    const record = await draftStore.importRecord(id);
    const shown = projects.get(id);
    if (addressProject() !== id || !shown) return;
    if (waitingTwin?.fromSource && waitingTwin !== shown) {
      // The older draft is readable but not imported yet, and this address is also the stored project shown here.
      addressNote = '目前顯示的是已存好的作品「' + shown.name + '」。這個網址以前也是一份舊草稿的暫時連結，那份舊草稿還沒匯入，可以另外打開：';
      addressNoteLink = {id:waitingTwin.id, name:waitingTwin.name};
      return;
    }
    if (record && !(record.projectId === id && shown.gen === record.gen)) {
      const moved = record.projectId && record.projectId !== id ? projects.get(record.projectId) : null;
      addressNote = moved && moved.gen === record.gen
        ? '這個網址以前是一份舊草稿的暫時連結，那份草稿現在是「' + moved.name + '」（在「我的空間」可以打開）。這裡顯示的是另一份作品「' + shown.name + '」。'
        : '這個網址以前是一份舊草稿的暫時連結，那份草稿已經不在了。這裡顯示的是另一份作品「' + shown.name + '」。';
    }
    return;
  }
  if (!id || projects.has(id)) return;
  const waiting = /^(.*)~w([0-9a-z]{8,})$/i.exec(id);   // eight characters in addresses of an earlier build
  const opId = waiting?.[2];
  // A version from a pending record -> where its operation was committed. A snapshot of an older source -> the
  // project it was imported as. The plain id of a project that only exists as waiting snapshots -> the first of them.
  const target = opId ? (await draftStore.resultOf(opId, waiting[1]))?.projectId
    : await draftStore.importedAs(id) ?? [...projects.values()].find(project => project.fromSource?.split('~i')[0] === id)?.id;
  if (!target || !projects.has(target) || addressProject() !== id) return;
  try { const place = sessionStorage.getItem(VIEW_SESSION + id); if (place) sessionStorage.setItem(VIEW_SESSION + target, place); } catch { /* the view is a convenience */ }
  projectId = target;
  setAddressProject(target);
}
async function catchUp(redraw = true) {
  const shown = projects.get(projectId), address = location.hash;
  await draftStore.retry();
  await draftStore.replay();   // a change that waits in a pending record counts before anything expires,
  await importOlder();         // and so does a later opening an older build recorded for the same work
  await draftStore.expire();
  const changed = await refreshFromStore(false);
  pruneHomeThumbs();
  await resolveWaitingAddress();
  if (!redraw) return;
  if (!projects.has(projectId)) projectId = 'oak';   // the shown project expired: the page says it cannot find the draft
  if (projects.get(projectId) !== shown || location.hash !== address || (changed && lastPage === 'homes')) redrawFromOthers();
  else showStorageNotice();
}

/* ---- SPEC G3: without signing in a home stays on this device for seven days after its last activity ----
 * Activity is opening the home in a tab (openedHome, called by render) and every design change (saveProjects).
 * The times, the sign-in and the expiry live in the store's transactions; pages only use these three functions. */
/** The user opened one of their homes. render() calls it whenever the shown home changes, a reload included. */
function openedHome(id = projectId) {
  const project = projects.get(id);
  if (!project?.isNew) return;
  inBackground(async () => {
    // Not stored any more (its seven days are over): read again, and the page says it cannot find the draft.
    if (await draftStore.touch(id) === false && project.rev > 0) await refreshFromStore(true);
    else project.activeAt = Date.now();
  });
  if (project) backendQueue(project.id, () => readBack(project));
}

/* ---------- AD-004: the local backend (fast-route/lib/project-sync.js, docs/engineering/backend-api.md) ---------- */
// This device stays the first place a project is saved (draftStore above). When the API has a database, a project is
// imported once, at the first save after its 3D was drawn (its rooms and sizes are chosen by then), and read back each
// time it is opened. After that every furniture change made with a command, and its undo and redo, is written to the room
// with room-edit (stage 2), and a room size change is a resize. A room whose change could not be written (the database
// was down, or a change made outside the commands) keeps its edits here and stops writing until the page is opened
// again in step with the server. Without a database no project request is sent, and nothing changes for the homeowner.
const backend = {ready:null, busy:new Set(), stop:new Set(), note:null, local:false, queues:new Map(), pending:new Map(), told:new Set(),
  // The API's origin: this site by default; a shared API set locally (build <meta name="api-base"> or this browser's storage).
  origin:apiBase({meta:document.querySelector('meta[name="api-base"]')?.content ?? '', storage:localStorage})};
const backendOn = () => backend.ready ??= checkBackend({fetchFn:fetch, origin:backend.origin}).catch(() => false)
  .then(ready => { if (ready) backend.configured = true; else if (backend.origin) localOnly(); return ready; });
// Network work runs beside the draft store's queue (inBackground), never in it: a slow server must not hold up saving here.
const backendTask = work => Promise.resolve().then(work).catch(error => console.warn('backend sync', error?.name));
const backendState = value => { document.body.dataset.backend = value; };
/** One queue per project: each write starts from the version the previous one left. */
function backendQueue(id, work) {
  const next = (backend.queues.get(id) ?? Promise.resolve()).then(work).catch(error => console.warn('backend sync', error?.name));
  backend.queues.set(id, next);
  return next;
}
/** The API was set up but cannot be reached (offline, 403, 503): say once that saves stay on this device. */
function localOnly() {
  backend.ready = Promise.resolve(false);
  backendState('off');
  if (backend.local || (!backend.origin && !backend.configured)) return;
  backend.local = true;
  showStorageNotice();
}

/** The rooms of a project as the server reads them (project-sync.js roomsForImport picks the ones it takes). */
function backendRooms(state) {
  // v2 rooms are not sent until room-edit stores v2 (AD-061 B-061-6b).
  return (state.spaces ?? []).filter(space => space?.name && editsTarget(space, state).edits?.v !== 2).map(space => {
    const {w, d, h} = spaceSize(space);
    return {id:spaceKey(space), name:space.name, space:space.kind, state:roomEdits(space, state),
      geometry:{w, d, h, windowType:space.window || undefined, deskByWindow:Boolean(space.deskByWindow),
        ...(space.kind === '客廳' && typeof space.aiProposal?.desk === 'string' ? {proposalDesk:space.aiProposal.desk} : {})}};
  });
}
/** Replace a room's edits, the living room's legacy copies on the draft included (as editedRows writes them). */
function setRoomEdits(space, next, state) {
  if (onDraft(space, state)) {
    state.edits = next;
    state.positions = {...next.positions};
    state.removed = new Set(next.removed);
  } else space.edits = next;
}
/** The shown project's link and the room entry of a space in it, or null. */
function linkedRoom(project, space) {
  const link = project && space && readLinks(localStorage)[project.id];
  if (!link?.serverId) return null;
  const localId = spaceKey(space);
  const entry = Object.entries(link.rooms ?? {}).find(([, room]) => room.localId === localId);
  return entry ? {link, key:entry[0], room:entry[1]} : null;
}
/** The room's state text before a change, when the shown project is linked (null: nothing will be sent). */
function backendBefore(space) {
  const project = projects.get(projectId);
  // A v2 room stays on this device until room-edit stores v2 (AD-061 B-061-6b).
  return space && editsTarget(space).edits?.v !== 2 && linkedRoom(project, space) ? stateText(roomEdits(space)) : null;
}
/** Names of {room, id} pieces for a note: the server's label when it gave one. */
function pieceNames(list, labels, roomKind) {
  return list.map(({room, id}) => labels?.get(room + '/' + id) ?? nameOf(id, roomKind(room) ?? '客廳')).join('、');
}

/** First save after the 3D: import the shown project once (the same importId on every retry and in every tab). */
async function importShown() {
  const project = projects.get(projectId);
  if (!project?.isNew || project.isExample || !project.draft.seen3D || backend.busy.has(project.id) || backend.stop.has(project.id)) return;
  if (readLinks(localStorage)[project.id]?.serverId || !(await backendOn())) return;
  const key = ownerKey(localStorage);
  const {rooms} = roomsForImport(backendRooms(project.draft));
  if (!key || !rooms.length || backend.busy.has(project.id)) return;
  const link = linkOf(localStorage, project.id);
  const labels = new Map();
  backend.busy.add(project.id);
  try {
    await backendQueue(project.id, async () => {
      const result = await importProject({fetchFn:fetch, origin:backend.origin,
        body:importBody({ownerKey:key, importId:link.importId, name:project.name, meta:{style:project.draft.style, page:project.page}, rooms}),
        decide:pieces => {
          for (const piece of pieces) labels.set(piece.room + '/' + piece.id, piece.label);
          return askOutside(pieces, new Map(rooms.map(room => [room.key, room.name])));
        }});
      if (result.kind === 'saved') {
        writeLink(localStorage, project.id, {importId:link.importId, serverId:result.project.id, rooms:syncedRooms(rooms, result.rooms), at:Date.now()});
        backendState('saved');
        await readBack(project, {...result, labels});
      } else if (result.kind === 'unavailable') {
        localOnly();
      } else {
        backend.stop.add(project.id);   // asked again next time the page is opened
        backendState(result.kind);
        showBackendNote(project, result.kind === 'declined' ? '這個家先存在這台裝置；有家具超出房間，下次打開時會再問一次。' : result.message);
      }
    });
  } finally {
    backend.busy.delete(project.id);
  }
}

/**
 * Read the server copy of a project. A room unchanged here since it was last in step with the server takes the server
 * copy (another tab may have changed it); a room changed here since then keeps its edits and stops writing.
 * `imported`: the import that just finished, whose removed and pulled-back pieces are told.
 */
async function readBack(project, imported = null) {
  const link = project && readLinks(localStorage)[project.id];
  const key = ownerKey(localStorage);
  if (!link?.serverId || !key || !(await backendOn())) return;
  const read = await readProject({fetchFn:fetch, origin:backend.origin, id:link.serverId, ownerKey:key});
  if (projects.get(project.id) !== project) return;   // reread from the store meanwhile: the next open reads again
  if (read.kind === 'error' && read.code === 'not_found') {
    writeLink(localStorage, project.id, {importId:link.importId});   // not in this database (reset, or another key): import again
    return;
  }
  if (read.kind === 'unavailable') return localOnly();
  if (read.kind !== 'read') return;
  const state = project.draft;
  const spaces = new Map((state.spaces ?? []).filter(space => space?.name).map(space => [spaceKey(space), space]));
  const local = {};
  for (const [roomKey, seen] of Object.entries(link.rooms ?? {})) {
    const space = spaces.get(seen.localId);
    if (space) local[roomKey] = stateText(roomEdits(space, state));
  }
  const apply = roomsToApply(read.rooms, link.rooms, local);
  const taken = new Set(apply.map(room => room.key));
  let changed = false;
  for (const room of apply) {
    const space = spaces.get(room.localId);
    const mine = roomEdits(space, state);
    const next = withLocalSketches(normalizeRoomState(room.state), mine);
    if (canonical(next) !== canonical(mine)) { setRoomEdits(space, next, state); changed = true; }
    link.rooms[room.key] = {...link.rooms[room.key], text:stateText(roomEdits(space, state)), version:room.version, diverged:false};
  }
  // Links written before stage 2 have no version or size: take them from the server copy.
  for (const room of read.rooms) {
    const seen = link.rooms?.[room.key];
    if (!seen || seen.geometry) continue;
    const sized = roomsForImport([{id:room.key, space:room.space, geometry:room.geometry, state:{v:1}}]).rooms[0];
    link.rooms[room.key] = {...seen, geometry:sized ? canonical(sized.geometry) : undefined, version:seen.version ?? room.version};
  }
  for (const room of read.rooms) {
    const seen = link.rooms?.[room.key];
    if (!seen || taken.has(room.key) || local[room.key] === undefined) continue;
    // Changed here and not written (offline, or outside the commands): the same as the server now, or kept here.
    const server = stateText(withLocalSketches(normalizeRoomState(room.state), roomEdits(spaces.get(seen.localId), state)));
    link.rooms[room.key] = server === local[room.key] ? {...seen, text:server, version:room.version, diverged:false} : {...seen, diverged:true};
  }
  writeLink(localStorage, project.id, link);
  const kind = roomKey => spaces.get(link.rooms?.[roomKey]?.localId)?.kind;
  const lines = [];
  if (imported?.removed?.length) lines.push('已刪除超出房間的家具：' + pieceNames(imported.removed, imported.labels, kind) + '。');
  if (imported?.adjusted?.length) lines.push('已把 ' + imported.adjusted.length + ' 件家具移回房間內：' + pieceNames(imported.adjusted, imported.labels, kind) + '。');
  if (!imported && apply.length) lines.push('已從資料庫載入這個家。');
  const kept = Object.values(link.rooms).filter(room => room.diverged).map(room => spaces.get(room.localId)?.name).filter(Boolean);
  if (kept.length) lines.push('「' + kept.join('」「') + '」有修改只存在這台裝置，沒有寫回資料庫。');
  if (!imported) backendState(apply.length ? 'restored' : 'local');
  if (lines.length) backend.note = {project:project.id, text:lines.join(' ')};
  if (projects.get(projectId) !== project) return;
  if (changed) render(false);
  else showStorageNotice();
}

/**
 * Write one change of the shown project's room to room-edit, after the ones before it. `before` is the room's state text
 * before the change (null: the project is not linked); the text after it is read now, right after the change.
 */
function backendPush(space, request, before) {
  if (before == null) return;
  const project = projects.get(projectId);
  const after = stateText(roomEdits(space));
  if (before === after) return;   // nothing in the room changed (a colourway, a refused command)
  const localId = spaceKey(space);
  backend.pending.set(localId, (backend.pending.get(localId) ?? 0) + 1);
  backendQueue(project.id, async () => {
    try {
      if (!(await backendOn())) return;
      const linked = linkedRoom(project, space);
      if (!linked || linked.room.diverged || !Number.isInteger(linked.room.version)) return;
      if (!writable(linked.room, before, after)) return diverge(project, linked, space);
      await writeRoom(project, space, linked, request, before, after);
    } finally {
      backend.pending.set(localId, backend.pending.get(localId) - 1);
    }
  });
}

async function writeRoom(project, space, {link, key, room}, request, before, after, retried = false) {
  const labels = new Map();
  const result = await roomWrite({fetchFn:fetch, origin:backend.origin, ownerKey:ownerKey(localStorage),
    body:{...request, projectId:link.serverId, room:key, baseVersion:room.version},
    decide:pieces => {
      for (const piece of pieces) labels.set(piece.room + '/' + piece.id, piece.label);
      return askOutside(pieces, new Map([[key, space.name]]));
    }});
  if (result.kind === 'unavailable') return localOnly();
  if (result.kind === 'conflict' && !retried) {
    // Another tab wrote first, or the answer to an earlier write was lost: read the room and decide.
    const read = await readProject({fetchFn:fetch, origin:backend.origin, id:link.serverId, ownerKey:ownerKey(localStorage)});
    const now = read.kind === 'read' && read.rooms.find(item => item.key === key);
    if (!now) return diverge(project, {link, key, room}, space);
    const text = stateText(withLocalSketches(normalizeRoomState(now.state), roomEdits(space)));
    if (text === after) return keepLink(project, key, {text, version:now.version});
    if (text === before && request.action === 'apply') return writeRoom(project, space, {link, key, room:{...room, version:now.version}}, request, before, after, true);
    return diverge(project, {link, key, room}, space);
  }
  if (result.kind !== 'ok') {
    if (result.kind === 'error' || result.kind === 'busy') showBackendNote(project, result.message ?? '資料庫太忙，這次的修改先存在這台裝置。');
    return diverge(project, {link, key, room}, space);
  }
  const {reply} = result;
  const mine = roomEdits(space);
  const server = withLocalSketches(normalizeRoomState(reply.state), mine);
  const text = stateText(server);
  const moved = result.removed.length || reply.adjusted?.length || reply.replaced?.length;
  if (text !== after && !(moved && stateText(mine) === after)) return diverge(project, {link, key, room}, space);
  if (text !== after) {
    // The server moved or removed furniture that was outside the room: show its result here too.
    setRoomEdits(space, server, project.draft);
    const kind = () => space.kind;
    const lines = [];
    if (result.removed.length) lines.push('已刪除超出房間的家具：' + pieceNames(result.removed, labels, kind) + '。');
    if (reply.adjusted?.length) lines.push('已把 ' + reply.adjusted.length + ' 件家具移回房間內：' + pieceNames(reply.adjusted, labels, kind) + '。');
    if (lines.length) backend.note = {project:project.id, text:lines.join(' ')};
    if (projects.get(projectId) === project) render(false);
  }
  keepLink(project, key, {text, version:reply.version, ...(request.action === 'resize' ? {geometry:canonical(request.geometry)} : {})});
  backendState('written');
}

function keepLink(project, key, fields) {
  const link = readLinks(localStorage)[project.id];
  if (!link?.rooms?.[key]) return;
  link.rooms[key] = {...link.rooms[key], ...fields, diverged:false};
  writeLink(localStorage, project.id, link);
}

/** This room keeps its edits here and stops writing until the page is opened again in step with the server. */
function diverge(project, {key}, space) {
  const link = readLinks(localStorage)[project.id];
  if (link?.rooms?.[key]) {
    link.rooms[key] = {...link.rooms[key], diverged:true};
    writeLink(localStorage, project.id, link);
  }
  backendState('diverged');
  if (backend.told.has(project.id + '/' + key)) return;
  backend.told.add(project.id + '/' + key);
  showBackendNote(project, '「' + (space.name ?? '這個房間') + '」有修改沒寫回資料庫，先存在這台裝置。');
}

/** A room size changed here: resize the server room once its earlier writes are done. */
function syncSizes() {
  const project = projects.get(projectId);
  const link = project && readLinks(localStorage)[project.id];
  if (!link?.serverId) return;
  for (const room of roomsForImport(backendRooms(project.draft)).rooms) {
    const entry = Object.entries(link.rooms ?? {}).find(([, item]) => item.localId === room.localId);
    if (!entry || entry[1].diverged || !entry[1].geometry || entry[1].geometry === canonical(room.geometry) || backend.pending.get(room.localId)) continue;
    const space = project.draft.spaces.find(item => item && spaceKey(item) === room.localId);
    const before = stateText(roomEdits(space, project.draft));
    backend.pending.set(room.localId, (backend.pending.get(room.localId) ?? 0) + 1);
    backendQueue(project.id, async () => {
      try {
        const linked = linkedRoom(project, space);
        if (!linked || linked.room.diverged || linked.room.geometry === canonical(room.geometry)) return;
        if (linked.room.text !== before) return diverge(project, linked, space);
        // A resize may move furniture (the server's outside rule); the text after it is whatever the server left.
        await writeRoom(project, space, linked, {action:'resize', geometry:room.geometry}, before, before);
      } finally {
        backend.pending.set(room.localId, backend.pending.get(room.localId) - 1);
      }
    });
  }
}

function showBackendNote(project, text) {
  backend.note = {project:project.id, text};
  if (projects.get(projectId) === project) showStorageNotice();
}

/** The 422 furniture_outside question. Resolves 'remove', 'clamp' or null (closed: nothing is written now). */
function askOutside(pieces, roomNames) {
  return new Promise(resolve => {
    let answer = null;
    const choose = value => () => { answer = value; dialog.close(); };
    const dialog = el('dialog', {class:'result-save-dialog outside-dialog', 'aria-labelledby':'outside-title', 'aria-describedby':'outside-note',
      onclose:() => { dialog.remove(); resolve(answer); }},
      el('h2', {id:'outside-title'}, '這些家具超過一半在房間外，要刪除嗎？'),
      el('ul', {class:'outside-list'}, pieces.map(piece => el('li', {},
        el('strong', {}, piece.label || '家具'),
        el('small', {}, [roomNames.get(piece.room), Math.round(Number(piece.outsideRatio) * 100) + '% 在房間外',
          piece.removable === false && '不能刪除，會移回房內'].filter(Boolean).join('・'))))),
      el('p', {id:'outside-note'}, '「移回房內」會把每一件放回房間裡最近的位置。'),
      actions(button('刪除', choose('remove'), null, 'primary'), button('移回房內', choose('clamp'), null, 'secondary')));
    // On the body, not in #screen: a redraw replaces #screen, and a dialog removed while open never closes.
    document.body.append(dialog);
    dialog.showModal();
  });
}
/** The user signed in (存下來／升級／交給團隊): every home on this device is theirs and no longer expires. */
/** Resolves to true once the claim is committed for the whole device, false when it could not be stored (try again). */
let claimFailed = false;   // a sign-in whose claim could not be stored yet: shown with a retry
function claimHomes({inline = false} = {}) {
  let committed = false;
  // Changes that wait in a pending record count as activity before the sign-in decides what is still valid.
  return inBackground(async () => {
    await draftStore.idle();
    await draftStore.retry();
    await draftStore.replay();
    committed = (await draftStore.claim()) !== null;
    claimFailed = !committed && !inline;
    if (!committed) { claimAsked.clear(); showStorageNotice(); return; }   // not stored: asked again on the next visit or by the retry
    announce();
    await refreshFromStore(true);
  }).then(() => committed);
}
/** For 「我的家」: how many homes nobody signed in for, and the days left for the one that goes first (null: none). */
function unclaimedHomes(now = Date.now()) {
  const open = [...projects.values()].filter(project => project.isNew && !project.claimed);
  const left = open.map(project => Math.max(0, Math.ceil(((project.activeAt ?? now) + KEEP_MS - now) / 86400000)));
  return {count:open.length, daysLeft:left.length ? Math.min(...left) : null};
}

/* ---- when storing fails: say so, retry, and offer the draft as a file ---- */
const DRAFT_FILE = 'interior-design.draft';
const projectMediaScope = project => ({projectId:project?.id, gen:project?.gen, rev:project?.rev});
const missingSourceNames = list => list.slice(0, 5).map(item => '「' + item.name + '」').join('、') + (list.length > 5 ? '等 ' + list.length + ' 份' : '');
async function downloadDraft(project, status) {
  status.textContent = '正在準備草稿及原始檔案。';
  const file = {format:DRAFT_FILE, v:2, id:project.id, name:project.name, number:project.number ?? 0, draft:draftParts(project).content};
  let backup;
  try {
    backup = await draftStore.backupMedia(file.draft, projectMediaScope(project));
  } catch {
    status.textContent = '無法準備草稿檔，請再試一次。';
    return;
  }
  const blob = new Blob([JSON.stringify({...file, draft:backup.draft, media:backup.media})], {type:'application/json'});
  if (blob.size > MAX_DRAFT_BACKUP_BYTES) {
    status.textContent = '草稿與原始檔案合計過大，無法下載這份備份。';
    return;
  }
  const url = URL.createObjectURL(blob);
  const anchor = el('a', {href:url, download:(project.name || '草稿').replace(/[\\/:*?"<>|]/g, '') + '.draft.json'});
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  noteBackup(localStorage, project.id, Date.now());   // AD-090: the reminder waits for the next change
  status.textContent = backup.missingMedia.length
    ? '草稿已備妥。這些原始檔未包含在備份中：' + missingSourceNames(backup.missingMedia) + '。' : '草稿備份已備妥。';
  return true;
}
/*
 * AD-090 (F-061-7): a home is kept only in this browser. A home with changes that no downloaded draft file holds for
 * three days gets a reminder on 「我的家」 and in the editor, with the existing 下載草稿檔 button; Safari users are told
 * why (it clears a site's data after seven days of Safari use without a visit). Copy reviewed by UX researcher.
 */
const safariStorage = isSafariStorage(globalThis.navigator ?? {});
const BACKUP_SAFARI_NOTE = '如果連續 7 天有開 Safari、卻沒打開這個網站，這台裝置上的資料可能會被清掉。';
/** What the last backup download said, kept on that page until another page is shown (notices redraw often). */
let backupSaid = null;
const homeBackup = (id, project, now = Date.now()) => needsBackup(readBackup(localStorage, id), editedTime(project.draft), now);
function backupReminder(list) {
  const status = el('p', {role:'status'});
  const names = list.map(([, project]) => '「' + project.name + '」').join('、');
  return el('div', {class:'storage-notice backup-reminder', role:'status'},
    // Copy reviewed by UX researcher (2026-12-04): several homes are downloaded one by one, so 「各下載一份備份」.
    el('p', {}, names + '只存在這台裝置。' + (list.length > 1 ? '各下載一份備份' : '下載一份備份') + '，換裝置或瀏覽器清除資料時可以匯回。'),
    safariStorage && el('small', {class:'backup-safari'}, BACKUP_SAFARI_NOTE),
    actions(...list.map(([, project]) => button('下載「' + project.name + '」草稿檔', async () => {
      if (!await downloadDraft(project, status)) return;
      backupSaid = {text:status.textContent, page:lastPage};
      if (lastPage === 'homes') render(false); else showStorageNotice();
    }, null, 'pill-btn'))), status);
}
async function importDraftFile(file) {
  if (file.size > MAX_DRAFT_BACKUP_BYTES) return '這份草稿檔超過可匯入的大小。';
  let data;
  try { data = JSON.parse(await file.text()); } catch { data = null; }
  if (data?.format !== DRAFT_FILE || ![1, 2].includes(data.v) || typeof data.id !== 'string' || !data.draft || typeof data.draft !== 'object' || Array.isArray(data.draft)) return '這個檔案不是可匯入的草稿檔。';
  if (data.draft.homeModel && !usableHomePlan(data.draft.homeModel)) return '這個草稿的整戶圖面格式有誤，沒有匯入。';
  const checked = checkDraftFileRooms(data.draft);
  if (!checked) return '這個草稿檔裡的房間資料不正確，沒有匯入。';
  const [entry] = await draftStore.importSources([{id:data.id.slice(0, 80), name:String(data.name ?? '草稿').slice(0, 120),
    number:Number(data.number) || 0, draft:data.draft, kind:'file', explicit:true, media:data.media}]);
  if (entry.invalidMedia) return '草稿內的原始檔資料有誤，沒有匯入。請重新下載原草稿檔。';
  if (entry.failed) return '現在存不進這台裝置，草稿檔沒有匯入。請清出空間後再試一次。';
  await refreshFromStore(false);
  announce();
  const name = projects.get(entry.result.projectId)?.name ?? '草稿';
  const message = (entry.result.repeated ? '這份草稿已經匯入過了：「' + name + '」。' : '已匯入「' + name + '」。和現有設計不同的內容會另存一份，不會蓋掉原本的。')
    + checked.notes.join('');
  const missing = entry.result.missingMedia ?? [];
  return missing.length ? {message, missing, id:entry.result.projectId, plan:Boolean(data.draft.wholePlan)} : message;
}
let importMessage = '';
function draftImportNotice(report) {
  if (typeof report === 'string') return el('p', {role:'status'}, report);
  const notices = {restored:'已補上原始檔。', present:'這份原始檔已經補上。', invalid:'請選擇支援的原始檔案，檔案須小於 32 MB。',
    unavailable:'目前無法儲存這份原始檔，請清出空間後再試。'};
  const sources = report.missing.map(item => {
    const label = '補上「' + item.name + '」';
    const input = el('input', {type:'file', hidden:'', 'aria-label':label,
      accept:MEDIA.filter(type => item.kind === 'plan' || type.startsWith('image/')).join(',')});
    const pick = button(label, () => input.click(), null, 'pill-btn');
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) return;
      pick.disabled = true;
      let result;
      try { result = await draftStore.repairMedia(report.id, item.id, file); }
      catch { result = 'unavailable'; }
      if (importMessage !== report) return;
      report.status = notices[result] ?? notices.unavailable;
      if (result === 'restored' || result === 'present') {
        await refreshFromStore(false);
        if (importMessage !== report) return;
        report.missing = report.missing.filter(missing => missing.id !== item.id);
        announce();
      }
      showStorageNotice();
    });
    return el('li', {}, pick, input);
  });
  return el('div', {class:'draft-import-status'}, el('p', {role:'status'}, report.message,
    report.status && ' ' + report.status,
    sources.length > 0 && ' 原始檔需要補上：' + missingSourceNames(report.missing) + '。'),
    sources.length > 0 && el('ul', {class:'draft-import-files'}, sources),
    el('a', {href:href(report.plan ? 'layout-preview' : 'space', encodeURIComponent(report.id)), class:'text-link'}, '開啟匯入的草稿'));
}
function showStorageNotice() {
  for (const old of screen.querySelectorAll(':scope > .storage-notice')) old.remove();
  const retry = text => button(text, () => inBackground(() => catchUp(true)), null, 'pill-btn');
  const notes = [];
  if (lastPage === 'edit' && roomEdits().v === 2 && roomLayout(editRoom()).unresolved.length) notes.push(el('p', {class:'storage-notice', role:'status'}, '型錄需要更新'));
  // 6.1: the catalogue check changed a size in this room (one short sentence, until the next edit).
  if (lastPage === 'edit' && draft.sizeNotice) notes.push(el('div', {class:'storage-notice size-adjusted', role:'status'}, el('p', {}, draft.sizeNotice)));
  // D10 (a): the rooms were converted to v2 on opening and the earlier undo steps are gone (told once, until the next edit).
  if (lastPage === 'edit' && draft.historyNotice) notes.push(el('div', {class:'storage-notice size-adjusted history-cleared', role:'status'}, el('p', {}, draft.historyNotice)));
  if (!editorCatalogue && lastPage === 'edit') notes.push(el('p', {class:'storage-notice', role:'status'}, '家具資料可能不是最新'));
  const unsaved = draftStore.unsaved();
  const backupActions = (label, matches) => {
    const status = el('p', {role:'status'});
    return [actions(retry(label), ...matches.map(project => button('下載「' + project.name + '」草稿檔',
      () => downloadDraft(project, status), null, 'pill-btn'))), status];
  };
  if (unsaved.length) {
    const lost = [...new Set(unsaved.map(op => owners.get(op.opId)).filter(Boolean))];
    notes.push(el('div', {class:'storage-notice save-failed', role:'alert'},
      el('p', {}, '這次的修改還沒有存到這台裝置：瀏覽器的儲存空間滿了，或不允許儲存。關掉或重新整理這一頁，剛才的修改會不見。可以先下載草稿檔，之後在「我的空間」匯入。'),
      backupActions('再存一次', lost)));
  }
  if (draftStore.waiting().length || (storeDown && draftStore.pending().length)) {
    notes.push(el('div', {class:'storage-notice save-waiting', role:'status'},
      el('p', {}, '修改已先存在這台裝置的暫存區，正式儲存暫時用不了。重新整理或下次打開時都還在，恢復後會自動補存。'), actions(retry('現在補存'))));
  }
  if (importWaiting.length) {
    notes.push(el('div', {class:'storage-notice move-failed', role:'status'},
      el('p', {}, '有 ' + importWaiting.length + ' 份舊版草稿還沒匯入（儲存空間不足或暫時不能儲存）。草稿都還在，可以照常打開，也可以先下載；清出空間後再匯入一次。'),
      backupActions('再匯入一次', [...projects.values()].filter(project => project.fromSource))));
  }
  if (claimFailed && lastPage !== 'signup') {
    notes.push(el('div', {class:'storage-notice claim-failed', role:'alert'},
      el('p', {}, '還沒能把這台裝置的作品存進「我的空間」（暫時存不進去）。沒存好之前，沒有動過的作品仍會在七天後移除。'),
      actions(button('再存一次', () => { claimHomes().then(() => showStorageNotice()); }, null, 'pill-btn'))));
  }
  if (addressNote && addressNoteFor === addressProject()) notes.push(el('div', {class:'storage-notice address-note', role:'status'},
    el('p', {}, addressNote, addressNoteLink && projects.has(addressNoteLink.id)
      && el('a', {href:href(lastPage && lastPage !== 'homes' ? lastPage : 'project', addressNoteLink.id), class:'text-link'}, '開啟「' + addressNoteLink.name + '」'))));
  if (splitNote) notes.push(el('div', {class:'storage-notice split-note', role:'status'}, el('p', {}, splitNote)));
  if (backend.local) notes.push(el('div', {class:'storage-notice backend-local', role:'status'}, el('p', {}, '目前用本機存檔（資料庫暫時連不上）。')));
  if (backend.note?.project === projectId) notes.push(el('div', {class:'storage-notice backend-note', role:'status'}, el('p', {}, backend.note.text)));
  // AD-090: homes with changes no backup holds for three days: all of them on 「我的家」, this one in the editor.
  const remind = lastPage === 'homes' ? ownHomes().filter(([id, project]) => homeBackup(id, project))
    : lastPage === 'edit' && projects.get(projectId)?.isNew && homeBackup(projectId, projects.get(projectId)) ? [[projectId, projects.get(projectId)]] : [];
  if (remind.length) notes.push(backupReminder(remind));
  else if (lastPage === 'homes' && safariStorage && ownHomes().length) notes.push(el('div', {class:'storage-notice backup-safari', role:'note'}, el('p', {}, BACKUP_SAFARI_NOTE)));
  if (backupSaid && backupSaid.page !== lastPage) backupSaid = null;
  if (backupSaid) notes.push(el('div', {class:'storage-notice backup-done', role:'status'}, el('p', {}, backupSaid.text)));
  if (lastPage === 'homes') {
    const input = el('input', {type:'file', accept:'.json,application/json', hidden:'', 'aria-label':'選擇草稿檔'});
    input.addEventListener('change', async () => {
      if (!input.files?.[0]) return;
      importMessage = await importDraftFile(input.files[0]);
      redrawFromOthers();
    });
    // On 「我的家」 the import sits in the 「⋯」 menu beside the title, not floating above the page.
    const menu = el('details', {class:'dash-more'}, el('summary', {'aria-label':'更多操作', title:'更多操作'}, IC.more()),
      el('div', {class:'dash-more-list'}, input, button('匯入草稿檔', () => { menu.open = false; input.click(); }, null, 'pill-btn')));
    const said = importMessage ? [draftImportNotice(importMessage)] : [];
    const tools = screen.querySelector('.dash-tools');
    if (tools) tools.replaceChildren(menu, ...said);
    else notes.push(el('div', {class:'storage-notice draft-import'}, menu, ...said));
  }
  screen.prepend(...notes);
  placeAccessKey();
}

/* ---------- AD-107: the access key for a shared API on another server (fast-route/lib/access-key.js) ---------- */
// Shown only when the API is on another server (API_BASE) and this browser has no key, or the server refused it. One
// node for the whole visit: redrawing the notices never clears what is being typed.
let accessKeyPanel = null, accessKeyError = '';
function accessKeyNeeded() {
  return Boolean(catalogueOrigin) && (!accessKey.key() || accessKey.rejected());
}
function placeAccessKey() {
  if (!accessKeyNeeded()) { accessKeyPanel?.remove(); return; }
  accessKeyPanel ??= drawAccessKey();
  if (accessKeyPanel.parentNode !== screen) screen.prepend(accessKeyPanel);
}
function drawAccessKey() {
  const input = el('input', {type:'password', id:'access-key-input', name:'access-key', autocomplete:'off', spellcheck:'false',
    autocapitalize:'off', 'aria-describedby':'access-key-help access-key-error'});
  const error = el('p', {class:'access-key-error', id:'access-key-error', role:'alert'});
  const say = () => {
    const text = accessKeyError || (accessKey.rejected() ? ACCESS_KEY_REFUSED : '');
    error.textContent = text;
    error.hidden = !text;
  };
  const form = el('form', {class:'access-key-form', novalidate:''},
    el('label', {for:'access-key-input'}, '存取金鑰'), input,
    el('div', {class:'actions'}, el('button', {type:'submit', class:'button'}, '儲存並重新載入'),
      accessKey.key() && button('清除金鑰', () => { clearAccessKey(localStorage); location.reload(); }, null, 'pill-btn')));
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!validAccessKey(input.value.trim())) { accessKeyError = '金鑰格式不對，請確認有完整貼上。'; say(); input.focus(); return; }
    if (!saveAccessKey(localStorage, input.value)) { accessKeyError = '這個瀏覽器不允許儲存，無法記住金鑰。'; say(); return; }
    input.value = '';
    location.reload();
  });
  const panel = el('section', {class:'access-key', 'aria-labelledby':'access-key-title'},
    el('h2', {id:'access-key-title'}, '輸入存取金鑰'),
    el('p', {id:'access-key-help'}, '這個網站的資料放在共用伺服器，要有存取金鑰才能讀取和儲存。金鑰在自己的電腦上產生，再請 SRE 開通，只存在這台瀏覽器。'),
    error, form);
  say();
  return panel;
}
const ACCESS_KEY_REFUSED = '金鑰無效或已撤銷，請重新輸入。';
// The server refused the key (a 401 after the page is up; one during the catalogue load shows on the first drawing):
// say so, keep the key until it is replaced or cleared. Nothing is sent again for it.
accessKeyAsk = () => {
  accessKeyPanel?.remove();
  accessKeyPanel = null;
  placeAccessKey();
};

function createProject(page) {
  // The number only names the new home; the id is unique on its own, so two tabs never make the same project.
  const number = ++projectCount, id = newProjectId(number);
  projects.set(id, {id, name:'新家 ' + number, page, draft:newDraft(), isNew:true, number, rev:0, lastOp:null});
  return id;
}
const link = (name, page, className = 'button') => el('a', {href:href(page),class:className}, name);
const button = (name, click, pressed, className = '') => el('button', {type:'button',class:className,onclick:click,
  ...(pressed == null ? {} : {'aria-pressed':String(Boolean(pressed))})}, name);
const refresh = (change) => (event) => {
  const buttons = Array.from(screen.querySelectorAll('button'));
  const index = buttons.indexOf(event.currentTarget);
  change();
  render(false);
  if (index >= 0) screen.querySelectorAll('button')[index]?.focus({preventScroll:true});
};
const pill = (text, tone = 'linen') => el('span', {class:'pill ' + tone}, text);
const picker = (label, attrs, fn, className = 'button picker pill-btn') => el('label', {class:className}, label,
  el('input', {type:'file','aria-label':label,...attrs,onchange:fn}));
const price = (values) => values.join('–') + ' 萬';
const roomArea = (i = draft.room, projectDraft = draft) => {
  const size = knownRoomSize(i, projectDraft);
  return size ? floorAreaPing(size) : areas[i];
};
function knownRoomSize(index, projectDraft = draft) {
  if (index === 0 && projectDraft.source?.label === 'LiDAR 掃描檔') {
    return {w:projectDraft.scan.len / 100, d:projectDraft.scan.wid / 100, h:projectDraft.scan.ceil / 100};
  }
  return projectDraft.roomSizes.get(index);
}
const roomKind = (i = draft.room) => ['客廳','餐廳','廚房','衛浴','臥室','衛浴','臥室','臥室'][i];
const setRoom = i => {
  if (i !== draft.room) draft.zoomIndex = 1;
  draft.room = i;
};
const baseRoomLook = (projectDraft = draft, space = null) => (projectDraft = roomView(space, projectDraft), {
  ...[STYLES.muji, STYLES.nordic, STYLES.warm][projectDraft.style],
  name: looks[projectDraft.style],
  sofa: livingFurniture[1].colors[Number(projectDraft.changedRooms.has(0))],
  chairFabric: livingFurniture[0].colors[Number(projectDraft.chairChanged)],
});
const houseAge = (projectDraft = draft) => projectDraft.houseAge === '中古屋' ? '中古屋' : '新成屋';
const roomCondition = () => {
  const size = knownRoomSize(draft.room);
  const living = draft.room === 0;
  return {
    space:draft.room === 6 ? '書房' : roomKind(), ping:roomArea(), age:houseAge(),
    len:size?.w, wid:size?.d, height:size?.h,
    windowType:living && draft.source?.label === 'LiDAR 掃描檔' ? draft.windowType : undefined,
    edits:living ? roomEdits(null) : emptyRoomState(),
  };
};

/* ---------- edit state: one per space (the original living room keeps its edits on the draft) ---------- */
const livingTarget = space => !space || space.kind === '客廳';
// Every room has an id that stays with it through renames, re-reads of a plan and reopening; edits and quote ticks
// are kept per id, so two rooms of the same kind or the same name never share them.
const newSpaceId = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const spaceKey = space => space.id ??= newSpaceId();
// The living room whose furniture edits and sofa／chair colourways live on the draft: the first living room of the
// project, fixed once chosen. Older projects kept one set of living-room edits for the whole project; it stays with
// that room. Every other room, a second living room included, has its own.
function draftRoomId(state = draft) {
  if (state.livingRoomId === undefined) {
    const first = state.spaces?.find(space => space?.name && space.kind === '客廳');
    if (first) state.livingRoomId = spaceKey(first);
  }
  return state.livingRoomId;
}
const onDraft = (space, state = draft) => !space || !state.spaces || spaceKey(space) === draftRoomId(state);
// The sofa and chair colourways of a living room: on the draft for that first room, on the room for any other
// (until changed there, they follow the style, as a fresh room does).
function colourways(space, state = draft) {
  // D11 (a): a v2 room keeps them as the sofa's and chair's finishOptionId (absent: the style's default).
  const target = editsTarget(space, state);
  if (target.edits?.v === 2) return v2Colourways(target, state.style);
  if (onDraft(space, state)) return {sofa:state.changedRooms.has(0), chair:state.chairChanged};
  return space.colourways ?? {sofa:state.style === 1, chair:state.style === 2};
}
/** The object that holds a space's edits: the draft for its first living room, the space for every other. */
const editsTarget = (space, state = draft) => onDraft(space, state) ? state : space;
/**
 * A v2 room's colourways. While a trial product stands in for the sofa or chair, the fabric chosen for the room's own
 * piece is kept beside the state (`productColourways`, AD-102): v1 kept it on the draft, so 換回這件 brings the piece
 * back in it.
 */
/** After a conversion: the fabrics of a sofa or chair that a trial product stands in for (folded nowhere else). */
function keepProductColourways(target, colours) {
  const kept = Object.fromEntries(['sofa', 'chair'].filter(key => placementTarget(target.edits, key)?.quote).map(key => [key, Boolean(colours[key])]));
  if (Object.keys(kept).length) target.productColourways = {...target.productColourways, ...kept};
}
function v2Colourways(target, style) {
  const out = colourwaysOf(target.edits, style);
  for (const key of ['sofa', 'chair']) {
    if (target.productColourways?.[key] !== undefined && placementTarget(target.edits, key)?.quote) out[key] = target.productColourways[key];
  }
  return out;
}
/** A v2 room on the draft: keep the draft's v1 colourway fields (read by quotes and photos) in step with its placements. */
function mirrorColourways(state = draft) {
  if (state.edits?.v !== 2 || !(state.changedRooms instanceof Set)) return;
  const {sofa, chair} = v2Colourways(state, state.style);
  if (sofa) state.changedRooms.add(0); else state.changedRooms.delete(0);
  state.chairChanged = chair;
}
function setColourway(space, key, changed, state = draft) {
  const target = editsTarget(space, state);
  if (target.edits?.v === 2) {
    target.edits = withColourway(target.edits, key === 'chair' ? 'chair' : 'sofa', changed);
    if (onDraft(space, state)) mirrorColourways(state);
    return;
  }
  if (onDraft(space, state)) {
    if (key === 'chair') state.chairChanged = changed;
    else if (changed) state.changedRooms.add(0);
    else state.changedRooms.delete(0);
  } else space.colourways = {...colourways(space, state), [key]:changed};
}
// The draft as the living-room code reads it for one room: that room's edits and colourways.
function roomView(space, state = draft) {
  if (onDraft(space, state)) return state;
  const {sofa, chair} = colourways(space, state);
  return {...state, edits:roomEdits(space, state), chairChanged:chair, changedRooms:new Set(sofa ? [0] : []),
    removed:new Set(roomEdits(space, state).removed), positions:{...roomEdits(space, state).positions}};
}
// Quote ticks are kept per room id and item. Ticks saved by name (older drafts) go to the first room of that name.
const quoteKey = (space, item) => JSON.stringify([spaceKey(space), item.key]);
function migrateQuoteKeys(state = draft) {
  if (state.quoteKeysById || !state.spaces) return;
  const named = state.spaces.filter(space => space?.name);
  const ids = new Set(named.map(spaceKey));
  state.excludedQuoteKeys = new Set([...(state.excludedQuoteKeys ?? [])].map(key => {
    try {
      const [room, item] = JSON.parse(key);
      if (ids.has(room)) return key;
      const first = named.find(space => space.name === room);
      return first ? JSON.stringify([spaceKey(first), item]) : key;
    } catch { return key; }
  }));
  state.quoteKeysById = true;
}
/** The saved edits of a space, migrating older drafts (positions on the space, removed Set and own pieces on the draft). */
function roomEdits(space = activeSpace(), state = draft) {
  const mineOnDraft = onDraft(space, state);
  const target = mineOnDraft ? state : space;
  if (!target.edits) {
    const mine = (state.own ?? []).filter(piece => piece.space ? piece.space === space || (mineOnDraft && onDraft(piece.space, state)) : mineOnDraft);
    target.edits = normalizeRoomState(null, {
      positions:target.positions, removed:mineOnDraft ? [...(state.removed ?? [])] : [],
      own:mine.map(({w, d, h, sketch}) => ({w, d, h, sketch})),
    });
    if (mine.length) state.own = state.own.filter(piece => !mine.includes(piece));
  } else if (target.edits.v !== 2 && !Array.isArray(target.edits.removed)) {
    target.edits = normalizeRoomState(target.edits);
  }
  if (target.edits.v === 2) {
    // D9 (a): 「你改過的」 compares with the room as converted or created. A v2 room without one starts its baseline now.
    target.editsBaseline ??= JSON.parse(JSON.stringify(target.edits));
    if (mineOnDraft) mirrorColourways(state);
    // Own pieces' sketches are kept on the room by instance id (AD-089), out of the v2 state and its snapshots.
    const view = placementReadView(target.edits);
    if (target.ownSketches) for (const piece of view.own) if (target.ownSketches[piece.id]) piece.sketch = target.ownSketches[piece.id];
    return view;
  }
  return placementReadView(target.edits);
}
/** Give older own pieces (saved without a position) a free spot once the room size is known. */
function placeLoose(room) {
  const edits = room.edits;
  for (const list of [edits.own, edits.added]) for (const piece of list) {
    if (piece.x != null && piece.z != null) continue;
    const spot = findFreeSpot({...room, edits:{...edits, own:edits.own.filter(p => p.x != null), added:edits.added.filter(p => p.x != null)}},
      (piece.sx ?? piece.w / 100), (piece.sz ?? piece.d / 100));
    Object.assign(piece, spot ?? {x:0, z:0});
  }
  return room;
}

const activeSpace = (state = draft) => state.spaces?.[state.activeSpace];
// Style → generated finishes (#98) → AI proposal → confirmed existing surfaces → the homeowner's explicit edits.
function roomLookBase(state = draft, space = activeSpace(state), proposal = space?.aiProposal) {
  const edits = roomEdits(space, state);
  const styled = baseRoomLook(state, space);
  // generatedRoomLook arrives with the design service (design-proposal.js); until then a room keeps its style.
  const generated = space?.generatedFinishes && typeof designProposalLib.generatedRoomLook === 'function'
    ? designProposalLib.generatedRoomLook(styled, space.generatedFinishes, state.designStyles) : styled;
  const look = proposedLook(generated, proposal);
  return editedLook({...look, ...photoFinishLook(space, edits)}, edits, space?.kind ?? '客廳');
}
// …then the style library's finishes (only once the homeowner picked a style or a library material).
const roomLook = (state = draft, space = activeSpace(state)) => ({...roomLookBase(state, space),
  ...(window.HB_CATALOG ? libraryLook(window.HB_CATALOG, roomEdits(space, state)) : {})});
const activeRoomName = (state = draft) => activeSpace(state)?.name || rooms[state.room];
const namedProjectSpaces = () => draft.spaces?.filter(space => space.name);
const handoverDrawingCount = (spaces = namedProjectSpaces()) => spaces
  ? spaces.reduce((count, space) => count + drawingSheets(space).length, 0)
  : drawingSheets().length;
const floorAreaPing = ({w,d,shape}) =>
  Math.round((shape && !shape.legacy ? signedArea(shape.polygon) : w * d) / 3.3058 * 10) / 10;

function referenceRoom() {
  const space = draft.spaces?.[draft.activeSpace];
  if (space) return focusedRoomGeometry(space);
  const condition = roomCondition();
  return placeLoose({...roomSize(condition, condition.ping), space:condition.space, windowType:condition.windowType,
    edits:condition.edits, openKitchen:condition.space === '廚房' && draft.appliedLayout, reference:true});
}

function focusedRoomGeometry(space, proposal = space.aiProposal) {
  const living = space.kind === '客廳';
  const home = draft.homeModel;
  // The manual preview uses the room's saved sizes. Only an uploaded plan still supplies its actual outline.
  const geometry = draft.manualLayout === 'ready' && home?.source?.kind !== 'plan' ? null : home;
  const modeled = geometry?.rooms.find(room => room.id === space.id && room.type !== '走道');
  const size = modeled ? roomGeometry(geometry, modeled.id, {space:space.kind}) : spaceSize(space);
  // C1 accepts millimetres and small rooms. A generic room preset may round or clamp those axes.
  if (draft.manualLayout === 'ready' && !modeled) {
    for (const axis of ['w', 'd', 'h']) {
      const value = Number(space[axis]);
      const [min, max] = generativeDimensionLimits(axis, space.kind);
      if (value >= min && value <= max) size[axis] = value;
    }
  }
  // #98: a generated room's own finishes choose its kitchen island and desk; other rooms keep their rules.
  const generated = space.generatedFinishes;
  return placeLoose({...size, space:space.kind, h:Number(space.h) || size.h,
    windowType:modeled ? size.windowType : space.window || undefined,
    deskByWindow:generated && space.kind === '書房' ? generated.desk === 'window' : space.deskByWindow,
    ...(generated && space.kind === '廚房' && typeof generated.kitchenIsland === 'boolean' ? {openKitchen:generated.kitchenIsland} : {}),
    ...(generated ? {designFurniture:generated} : {}),
    photoReference:space.source === 'photo',
    proposalDesk:living ? proposal?.desk ?? (generated?.desk && generated.desk !== 'none' ? generated.desk : undefined) : undefined, reference:true,
    // The catalogue products chosen in the editor are part of the edits (edits.curatedItems) and only there, so every
    // page, and every simulated edit that passes new edits, builds the room from the same list.
    edits:roomEdits(space)});
}

const dimensionLabel = size => {
  const {w, d, h} = roomDims(size);
  return w + ' × ' + d + ' × ' + h + ' mm';
};

// 3D WebGL viewer (kept for 等角 live 3D mode)
let scene;
let modelModule;
let modelAttempts = 0;
function loadModel() {
  if (!modelModule) {
    const url = new URL('./fast-route/lib/room3d.js', import.meta.url);
    if (modelAttempts) url.searchParams.set('retry', String(modelAttempts));
    modelModule = import(url.href).catch(error => {
      modelModule = undefined;
      modelAttempts++;
      throw error;
    });
  }
  return modelModule;
}
async function showModel(container, zoomOut, zoomIn, retry, notice, size, look) {
  retry.hidden = zoomOut.hidden = zoomIn.hidden = true;
  notice.textContent = '載入 3D';
  delete container.dataset.ready;
  const fail = () => {
    if (!container.isConnected) return;
    scene?.dispose();
    scene = undefined;
    zoomOut.hidden = zoomIn.hidden = true;
    retry.hidden = false;
    notice.textContent = '3D 無法載入，顯示同房間平面';
  };
  try {
    const { mountRoom3D } = await loadModel();
    if (!container.isConnected) return;
    scene = mountRoom3D(container, look, 'A', size, fail, draft.zoomIndex);
    const zoom = delta => {
      const {index, atMin, atMax} = scene.zoomBy(delta);
      draft.zoomIndex = index;
      zoomOut.disabled = atMin;
      zoomIn.disabled = atMax;
      notice.textContent = '縮放 ' + [0.8, 1, 1.25, 1.5][index] + '×';
    };
    zoomOut.onclick = () => zoom(-1);
    zoomIn.onclick = () => zoom(1);
    zoomOut.hidden = zoomIn.hidden = false;
    zoom(0);
  } catch {
    fail();
  }
}
function modelControls(container, size, look) {
  const zoomOut = el('button', {type:'button','aria-label':'縮小 3D'}, '−');
  const zoomIn = el('button', {type:'button','aria-label':'放大 3D'}, '＋');
  const notice = el('small', {role:'status'});
  const restart = () => showModel(container, zoomOut, zoomIn, retry, notice, size, look);
  const retry = button('重試 3D', async () => { await restart(); });
  const controls = el('div', {class:'model-controls'}, notice, zoomOut, zoomIn, retry);
  return {controls, restart};
}

const sumCosts = items => items.reduce((total, item) => addPrices(total, item.values), [0,0]);

function roomCostAdjustments(index, changeKeys = draft.changes, projectDraft = draft) {
  const adjustments = new Map();
  const add = (key, values) => adjustments.set(key, addPrices(adjustments.get(key) ?? [0,0], values));

  if (projectDraft.changedRooms.has(index)) {
    const materialExtra = index === 0 ? livingFurniture[1].extra : [1,2];
    add(baseRoomCosts[index].furniture ? 'furniture' : 'cabinet', materialExtra);
  }
  if (index === 0 && projectDraft.chairChanged) add('furniture', livingFurniture[0].extra);
  if (index === 0 && projectDraft.materialTier !== 'base') {
    const t = tierOptions.find(x => x.key === projectDraft.materialTier);
    if (t) add('furniture', t.adjust);
  }
  for (const key of changeKeys) {
    const change = extraChanges[key];
    if (change.room === index) add(change.item, change.extra);
  }
  if (index === 0) {
    const edits = roomEdits(null, projectDraft);
    for (const item of livingFurniture) if (edits.removed.includes(item.key)) add('furniture', item.cut.map(value => -value));
    editAdjustments('客廳', edits, add, roomArea(0, projectDraft));
    curatedAdjustments(edits, add, key => key === 'sofa' && projectDraft.changedRooms.has(0) ? livingFurniture[1].extra
      : key === 'chair' && projectDraft.chairChanged ? livingFurniture[0].extra : null);
  }
  return adjustments;
}

function roomCostItems(index = draft.room, changeKeys = draft.changes, projectDraft = draft) {
  const baseline = baseRoomCosts[index];
  const removedHere = index === 0 ? roomEdits(null, projectDraft).removed : [];
  const cond = {space:roomKind(index), ping:roomArea(index, projectDraft), age:houseAge(projectDraft),
    ...(removedHere.includes('sideboard') ? {hasSideboard:false} : {})};
  const look = {...roomLook(projectDraft, null), ...(removedHere.includes('rug') ? {rug:null} : {}),
    ...(index === 0 && projectDraft === draft ? rugPricing(referenceRoom()) : {})};
  const defaultTerms = designEstimate({...cond, ping:areas[index], hasSideboard:true}, roomLook(projectDraft, null)).items;
  const adjustments = roomCostAdjustments(index, changeKeys, projectDraft);
  return withExtraRows(designEstimate(cond, look).items.map(({key, name, basis, low, high}) => {
    const terms = defaultTerms.find(term => term.key === key) ?? {low, high};
    const areaDelta = [Math.round(low - terms.low), Math.round(high - terms.high)];
    const [min, max] = baseline[key] ? addPrices(baseline[key], areaDelta) : [Math.round(low), Math.round(high)];
    const sized = [Math.max(0, min), Math.max(0, min, max)];
    return {key, name, basis, values:addPrices(sized, adjustments.get(key) ?? [0,0])};
  }), adjustments);
}
/** Adjustments whose work item is not in this room's estimate (e.g. a lamp added to a kitchen) get their own row. */
function withExtraRows(items, adjustments) {
  const extra = [...adjustments].filter(([key]) => !items.some(item => item.key === key))
    .reduce((total, [, values]) => addPrices(total, values), [0,0]);
  const round = values => values.map(value => Math.round(value * 10) / 10);
  const rows = items.map(item => ({...item, values:round(item.values)}));
  return extra[0] || extra[1] ? [...rows, {key:'extra', name:'加的東西與換款', basis:'示意金額', values:round(extra)}] : rows;
}

function groupCosts(items) {
  const groups = new Map();
  for (const {name, values} of items) {
    groups.set(name, addPrices(groups.get(name) ?? [0,0], values));
  }
  return Array.from(groups, ([name, values]) => ({name, values}));
}
function homeCosts(changeKeys = draft.changes) {
  const byRoom = rooms.map((_, index) => roomCostItems(index, changeKeys));
  return {byRoom, wholeHome:groupCosts(byRoom.flat())};
}
function focusedRoomCosts(space, size = focusedRoomGeometry(space), look = roomLook(draft, space)) {
  if (space.room === null) return [];
  const {layout, window} = roomLayout(size);
  const hasCurtains = !layout.noCurtain && !window.none && !window.passage;
  const conditions = {space:space.kind, ping:floorAreaPing(size), age:houseAge(),
    hasSideboard:Boolean(layout.sideboard), hasCurtains};
  if (space.kind === '客廳' && layout.sideboard && hasCurtains) {
    const items = roomCostItems(0, draft.changes, {...roomView(space), roomSizes:new Map([[0,size]]), source:null});
    if (!look.existingFloor) return items;
    const floor = designEstimate(conditions, look).items.find(item => item.key === 'floor');
    return items.map(item => item.key === 'floor' ? {...item, basis:floor.basis, values:[floor.low, floor.high]} : item);
  }
  const adjustments = space.kind === '客廳' ? roomCostAdjustments(0, draft.changes, roomView(space)) : new Map();
  if (space.kind !== '客廳') editAdjustments(space.kind, roomEdits(space),
    (key, values) => adjustments.set(key, addPrices(adjustments.get(key) ?? [0,0], values)), floorAreaPing(size));
  return withExtraRows(designEstimate(conditions, {...look, rug:layout.rug && look.rug, ...rugPricing(size)}).items
    .filter(item => item.key !== 'cabinet' || space.kind !== '書房' || !layout.noCabinet)
    .map(({key,name,basis,low,high}) => ({key,name,basis,
      values:addPrices([Math.round(low),Math.round(high)], adjustments.get(key) ?? [0,0])})), adjustments);
}
/**
 * The room's cost items that make up "the current quote" on every page: the items the homeowner unticked in the
 * estimate sheet (draft.excludedQuoteKeys) are left out, so the result page, the editor, the materials page and the
 * drawings name the same amount. The estimate sheet itself lists every item (focusedRoomCosts) with its tick.
 */
function quotedRoomCosts(space, size = focusedRoomGeometry(space), look = roomLook(draft, space)) {
  migrateQuoteKeys();
  const excluded = draft.excludedQuoteKeys;
  const items = focusedRoomCosts(space, size, look);
  if (!excluded?.size) return items;
  const kept = items.filter(item => !excluded.has(quoteKey(space, item)));
  // Every item unticked is a quote of zero on every page, not a room whose items are still to be added.
  return kept.length || !items.length ? kept : [{key:'none', name:'未選任何工項', basis:'報價明細裡全部取消', values:[0, 0]}];
}
function projectCostItems() {
  if (!draft.spaces) return homeCosts().wholeHome;
  return groupCosts(draft.spaces.filter(space => space.name).flatMap(space => quotedRoomCosts(space)));
}
const estimateRange = items => items.length ? price(sumCosts(items)) : '待補工項';
function costDetails(label, items) {
  const entries = items.map(({name, values, basis}) => el('li', {},
    el('span', {}, el('strong', {}, name), basis && el('small', {}, basis)),
    el('strong', {}, price(values))));
  return el('details', {class:'cost-details'}, el('summary', {}, label, el('span', {'aria-hidden':'true'}, '▾')),
    el('div', {class:'cost-breakdown'},
      el('small', {}, '依工項列出示意區間，實際單價與工法在現場丈量後確認。'),
      el('ul', {class:'rows'}, entries)));
}
const estimate = () => {
  const space = draft.spaces?.[draft.activeSpace];
  return estimateRange(space ? quotedRoomCosts(space) : roomCostItems());
};
const itemChanged = (key, projectDraft = draft, space = activeSpace(projectDraft)) => colourways(space, projectDraft)[key === 'chair' ? 'chair' : 'sofa'];
function selectItem(key, changed, space = activeSpace()) {
  setColourway(space, key === 'chair' ? 'chair' : 'sofa', changed);
  draft.layoutVersion++;
}
/** True when any space has furniture or finish edits that a new style would affect. */
/** A room's saved edits hold something of the homeowner's (v1 overrides, or v2 placements they changed). */
const filledEdits = edits => Boolean(edits?.v === 2 ? edits.removedDefaults.length || edits.placements.some(p => p.origin === 'user')
    || Object.keys(edits.surfaceFinishes ?? {}).length
  : edits && (Object.keys(edits.positions ?? {}).length || Object.keys(edits.rotations ?? {}).length
    || edits.removed?.length || Object.keys(edits.variants ?? {}).length || Object.keys(edits.materials ?? {}).length
    || edits.added?.length || edits.own?.length || edits.curatedItems?.length || Object.keys(edits.sizes ?? {}).length));
function hasRoomEdits(state = draft) {
  return Boolean(filledEdits(state.edits) || state.spaces?.some(space => filledEdits(space?.edits)));
}
/** Picking another style asks first when the homeowner has already edited the room. */
const chooseStyle = (style, before = () => {}, pending = 'pendingStyle') => refresh(() => {
  before();
  if (style !== draft.style && hasRoomEdits()) draft[pending] = style;
  else setStyle(style);
});
function styleConfirm(pending = 'pendingStyle') {
  if (draft[pending] == null) return null;
  const finish = keep => refresh(() => {
    const style = draft[pending];
    draft[pending] = null;
    if (!keep) {
      // A v2 room stays v2: back to the system layout as placements (its baseline is still the conversion point).
      const fresh = space => editsTarget(space ?? undefined).edits?.v === 2 ? systemPlacements(space) : null;
      draft.edits = fresh(draft.spaces?.find(space => space && onDraft(space)) ?? null);
      for (const space of draft.spaces ?? []) if (space && !onDraft(space)) { space.edits = fresh(space); space.positions = {}; delete space.colourways; }
      draft.removed = new Set();
      draft.positions = {};
      draft.layoutVersion++;
    }
    setStyle(style);
  });
  return el('div', {class:'style-confirm', role:'alertdialog', 'aria-label':'換風格'},
    el('strong', {}, '換成「' + looks[draft[pending]] + '」：目前的家具與裝潢要保留嗎？'),
    el('small', {}, '保留：位置、加減的東西、自備家具和你選的材質都留著，其他換成新風格。全部換：回到新風格的系統配置。'),
    actions(button('保留我的修改', finish(true), null, 'primary'), button('全部換成新風格', finish(false), null, 'secondary'),
      button('取消', refresh(() => { draft[pending] = null; }), null, 'secondary')));
}
/** The system layout of a v2 room as placements, its instance counter never going back. */
function systemPlacements(space) {
  const target = editsTarget(space ?? undefined);
  const current = target.edits;
  const room = space ? {...spaceSize(space), space:space.kind} : {...roomSize(roomCondition(), roomCondition().ping), space:roomCondition().space};
  const fresh = convertV1ToV2(room, emptyRoomState(), placementCatalog()).state;
  return current?.v === 2 ? restorePlacementSnapshot(current, fresh) : fresh;
}
function setStyle(style, state = draft) {
  state.style = style;
  for (const space of state.spaces ?? []) if (space) delete space.colourways;   // the other living rooms follow the style too
  // v2 rooms (D11 a): the sofa and chair follow the new style's default again.
  for (const target of [state, ...(state.spaces ?? [])]) if (target?.edits?.v === 2) target.edits = withoutColourways(target.edits);
  if (style === 1) state.changedRooms.add(0);
  else state.changedRooms.delete(0);
  state.chairChanged = style === 2;
}
const hqLivingVariants = {
  'sofa': './imagery/hq-living-fog.jpg',
  'chair': './imagery/hq-living-green.jpg',
  'sofa-chair': './imagery/hq-living-fog-green.jpg',
};
function projectPhoto(stage = stages.length - 1, projectDraft = draft) {
  if (projectDraft.room === 0 && stage === stages.length - 1) {
    const variant = ['sofa', 'chair'].filter(key => itemChanged(key, projectDraft)).join('-');
    if (variant && hqLivingVariants[variant]) return hqLivingVariants[variant];
  }
  return roomScene(projectDraft.room, stage, projectDraft.appliedLayout);
}

const phaseDefs = [
  ['你的想像', 'idea', ['entry','idea','refine','brief','sketching','impression','heard','styles','first-draft']],
  ['你家的空間', 'space', ['space','camera','scanning','conditions','read','style','layout-preview','gather','size-guess','photo-album','composing']],
  ['看見成品', 'result', ['generating','result','project','whole','materials','compare']],
  ['完整設計', 'pricing', ['pricing','unlock', ...premium]],
];
function phaseNav(page, compact = false) {
  const activeIdx = phaseDefs.findIndex(([,,ids]) => ids.includes(page));
  return el('nav', {class:compact ? 'phase-compact' : 'panel-phase', 'aria-label':'設計階段'},
    phaseDefs.map(([name, target], i) => el('a', {
      href:href(target === 'pricing' ? (draft.unlocked ? 'edit' : draft.spaces ? 'unlock' : target) : target),
      ...(i === activeIdx ? {'aria-current':'step'} : {}),
      ...(i < activeIdx ? {'data-done':'true'} : {}),
    }, !compact && el('span', {class:'bar','aria-hidden':'true'}), el('span', {}, name))));
}

// Add-on pages (boards D1–D6′) open from 這個家 or the editor. Their header is 「‹ 回你的家」 and the 加值 tag;
// `back` is where that link goes (the reviews go back to the editor).
function workPanel({page, addon = false, back = 'project', eyebrowText, titleText, titleId, headerRight, body = [], footer = [], extraClass = ''}) {
  return el('section', {class:'work-panel ' + extraClass, 'data-panel':page},
    addon
      ? el('div', {class:'addon-bar'},
          el('a', {href:href(back), class:'back-link'}, '‹ 回你的家'),
          pill('加值', 'linen'))
      : phaseNav(page, false),
    el('div', {class:'panel-body'},
      eyebrowText && !addon && el('span', {class:'eyebrow'}, eyebrowText),
      titleText && (headerRight
        ? el('div', {style:'display:flex;align-items:center;justify-content:space-between;gap:12px'},
            el('h1', titleId ? {id:titleId, tabindex:'-1'} : {}, titleText), headerRight)
        : el('h1', titleId ? {id:titleId, tabindex:'-1'} : {}, titleText)),
      ...body),
    footer.length > 0 && el('footer', {class:'panel-footer'}, ...footer));
}

function tuneForm(hub = false) {
  const form = el('form', {class: hub ? 'hub-tune' : 'result-tune', onsubmit: event => {
    event.preventDefault();
    const request = event.currentTarget.querySelector('input').value.trim();
    const sofa = /沙發/.test(request);
    const chair = /單椅|休閒椅/.test(request);
    const alternate = sofa ? /灰/.test(request) : /綠/.test(request);
    const original = sofa ? /米白|米色|淺色/.test(request) : /紅/.test(request);
    if (sofa !== chair && alternate !== original) {
      const item = livingFurniture.find(item => item.key === (sofa ? 'sofa' : 'chair'));
      selectItem(item.key, alternate);
      draft.tuneMessage = item.label + '已更新為' + item.names[Number(alternate)] + '。';
      draft.view = '實景';
    } else {
      draft.tuneMessage = '示意版可以換沙發（米白／霧灰）或單椅（磚紅／墨綠）。';
    }
    render(false);
    screen.querySelector((hub ? '.hub-tune' : '.result-tune') + ' input')?.focus({preventScroll:true});
  }},
  hub && liangSvg(30),
  el('input', {
    type:'text', 'aria-label':'想改什麼？說一句話', required:'',
    placeholder: hub ? '想改什麼？說一句話，例如「沙發換霧灰」' : '想改什麼？說一句話（例：沙發換霧灰）',
  }),
  el('button', {type:'submit', class:'primary', 'aria-label':'套用微調'}, '套用'));
  return [form, draft.tuneMessage && el('p', {role:'status', class:'muted', style:'font-size:13px'}, draft.tuneMessage)];
}

const changedRoom = () => draft.changedRooms.has(draft.room);
const featuredItem = () => roomOptions[draft.room][changedRoom() ? 1 : 0];
const roomButtons = () => el('div', {class:'room-options', role:'group', 'aria-label':'房間'},
  rooms.map((name, i) => button(name, refresh(() => setRoom(i)), draft.room === i)));

function editPlanRoom(index) {
  setRoom(index);
  draft.editRoomSize = true;
  render(false);
  screen.querySelector('.room-size-fields input')?.focus();
}

function planDiagram(projectDraft, openKitchen, selectRoom, marks = []) {
  return el('div', {class:'plan', role:'group', 'aria-label':'平面圖示意', 'data-open-kitchen':String(Boolean(openKitchen))},
    rooms.map((name, index) => {
      const area = roomArea(index, projectDraft) + ' 坪';
      const attrs = {class:'plan-room'};
      if (selectRoom) Object.assign(attrs, {
        type:'button', 'aria-label': name + ' ' + area,
        'aria-pressed': String(projectDraft.room === index), onclick: selectRoom(index),
      });
      const roomMarks = marks.filter(key => planMarks[key]?.[0] === index);
      // The bathroom tiles are too short for name, area and a mark; the mark wins there.
      const tight = roomMarks.length && ['客衛', '主衛'].includes(name);
      return el(selectRoom ? 'button' : 'div', attrs,
        el('span', {}, name), !tight && el('small', {}, area),
        index === 2 && openKitchen && el('small', {class:'plan-island'}, '中島'),
        roomMarks.map(key => el('small', {class:'plan-mark'}, planMarks[key][1])));
    }),
    el('span', {class:'plan-hall'}, '走道'));
}

// Floating pins over plan (left%, top%, text, tone)
function projectPlanPreview(space = activeSpace(), notes = []) {
  return el('div', {class:'project-plan-preview'}, el('img', {
    src:'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(roomReferencePlan(focusedRoomGeometry(space), roomLook(), false, true, notes)),
    alt:space.name + '平面配置',
  }));
}

function openHandoverPreview(title, content) {
  const dialog = el('dialog', {class:'handover-preview', 'aria-labelledby':'handover-preview-title',
    onclose:event => event.currentTarget.remove()},
    el('header', {}, el('h2', {id:'handover-preview-title'}, title),
      el('button', {type:'button', class:'button secondary', autofocus:'', onclick:() => dialog.close()}, '關閉預覽')),
    el('div', {class:'handover-preview-content'}, content));
  screen.append(dialog);
  dialog.showModal();
}

/**
 * v120 F5 / F6 / E6: a home with several rooms is shown whole. The rooms of this project as blocks by their sizes
 * (a schematic: it says which rooms there are and about how big, not the real walls), the room on screen outlined,
 * a room to look at shaded, and numbered review notes placed in the room they belong to.
 */
function projectWholePlan(spaces, {current = null, shaded = null, notes = []} = {}) {
  const W = 600, H = 420, pad = 10;
  const list = spaces.map(space => {
    const w = Number(space.w) || space.defaults?.[0] || 3, d = Number(space.d) || space.defaults?.[1] || 3;
    return {space, w, d, a:Math.max(1, w * d)};
  });
  const total = list.reduce((sum, item) => sum + item.a, 0);
  let acc = 0, cut = list.length;
  for (let i = 0; i < list.length; i++) { acc += list[i].a; if (acc >= total / 2) { cut = i + 1; break; } }
  const rows = list.length < 3 ? [list] : [list.slice(0, cut), list.slice(cut)].filter(row => row.length);
  const escape = text => String(text).replace(/[&<>"]/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'})[char]);
  const out = [], marks = [];
  let y = pad;
  for (const row of rows) {
    const rowArea = row.reduce((sum, item) => sum + item.a, 0), h = (H - pad * 2) * (rowArea / total);
    let x = pad;
    for (const {space, w: roomW, d: roomD, a} of row) {
      const w = (W - pad * 2) * (a / rowArea), on = space.id === current, shade = space.id === shaded;
      const size = Math.max(11, Math.min(17, w / (space.name.length + 1)));
      const ping = pingFromDims(roomW, roomD);
      out.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${shade ? '#E8DFD3' : '#FFFFFF'}" stroke="#1F1D1A" stroke-width="${on ? 5 : 2.5}"/>`
        + `<text x="${(x + w / 2).toFixed(1)}" y="${(y + h / 2).toFixed(1)}" text-anchor="middle" font-size="${size.toFixed(1)}" font-weight="600" fill="#1F1D1A">${escape(space.name)}</text>`
        + (ping ? `<text x="${(x + w / 2).toFixed(1)}" y="${(y + h / 2 + size + 2).toFixed(1)}" text-anchor="middle" font-size="${(size - 3).toFixed(1)}" fill="#6B655C">${ping} 坪</text>` : ''));
      // A note is in metres from the room's centre: it keeps its place in the room's block.
      if (on) for (const note of notes) {
        const cx = x + w * Math.min(.92, Math.max(.08, .5 + note.x / roomW)), cy = y + h * Math.min(.9, Math.max(.1, .5 + note.z / roomD));
        marks.push(`<g><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="15" fill="${note.ok ? '#6F7F68' : '#A04937'}" stroke="#FFFFFF" stroke-width="3"/>`
          + `<text x="${cx.toFixed(1)}" y="${(cy + 5).toFixed(1)}" text-anchor="middle" font-size="14" font-weight="700" fill="#FFFFFF">${note.n}</text></g>`);
      }
      x += w;
    }
    y += h;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" style="font-family:-apple-system,'PingFang TC','Noto Sans TC',sans-serif">${out.join('')}${marks.join('')}</svg>`;
}

/** The room of this project that a question of the example's eight rooms is about (by kind: 廚房, 主臥…). */
function projectRoomLike(index, spaces) {
  const name = rooms[index];
  return spaces.find(space => space.name === name)?.id
    ?? spaces.find(space => namedSpace(name).kind === space.kind && (!/主/.test(name) || /主/.test(space.name)))?.id ?? null;
}

function reviewHomePlan(spaces, {current, shaded = current, notes = []}) {
  const home = draft.homeModel;
  const room = home?.rooms.find(item => item.id === current);
  if (!room) {
    return {markup:projectWholePlan(spaces, {current, shaded, notes}), label:'整戶示意平面（不是實際格局）',
      description:'整戶示意：只表示有哪些房間、大概多大。'};
  }
  const names = new Map(spaces.map(item => [item.id, item.name]));
  const placedIds = new Set(home.rooms.map(item => item.id));
  const unplaced = spaces.filter(item => !placedIds.has(item.id)).map(item => item.name);
  const floor = home.rooms.filter(item => item.storey === room.storey);
  const floorIds = new Set(floor.map(item => item.id));
  const walls = home.walls.filter(wall => floorIds.has(wall.left) || floorIds.has(wall.right) || !(wall.left || wall.right));
  const floorRooms = floor.map(item => ({...item, name:names.get(item.id) ?? item.name}));
  const frame = notes.length ? roomGeometry(home, current).shape.frame : null;
  const pins = notes.filter(note => Number.isFinite(note.x) && Number.isFinite(note.z))
    .map(note => ({...note, point:fromFrame([note.x,note.z], frame)}));
  const label = home.storeys.length > 1 ? '目前樓層平面' : '整戶平面';
  return {markup:wholeHomePlan({...home, rooms:floorRooms, walls}, shaded, pins), label:label + '・本案設計',
    description:unplaced.length ? '尚未在平面上定位：' + unplaced.join('、') : ''};
}

function projectReviewPlan(options) {
  const spaces = draft.spaces?.filter(space => space.name) ?? [];
  // Only the pages that ask for it (風水, 生活測驗) show the whole home; the others keep the room on screen.
  if (options.whole && spaces.length > 1) {
    const current = activeSpace();
    const shaded = options.highlightRoom != null ? projectRoomLike(options.highlightRoom, spaces) : current.id;
    const plan = reviewHomePlan(spaces, {current:current.id, shaded, notes:options.notes});
    return el('div', {class:'plan-stage scoped-review-plan whole-review-plan'}, options.topPill && el('div', {class:'stage-pill'}, options.topPill),
      el('div', {class:'project-plan-preview'}, el('img', {alt:plan.label + '・目前在看' + current.name,
        src:'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(plan.markup)})),
      plan.description && el('small', {class:'whole-review-note'}, plan.description));
  }
  return activeSpace()
    ? el('div', {class:'plan-stage scoped-review-plan'}, options.topPill && el('div', {class:'stage-pill'}, options.topPill),
      projectPlanPreview(activeSpace(), options.notes))
    : planStage({...options, fit:true});
}

function planStage({topPill, pins = [], legend = false, scanLine = false, editable = false, highlightRoom = null, marks = [], fit = false}) {
  const tempDraft = highlightRoom != null ? {...draft, room: highlightRoom} : draft;
  const wrap = el('div', {class:'plan-wrap'},
    planDiagram(tempDraft, draft.appliedLayout, editable ? index => () => editPlanRoom(index) : index => refresh(() => setRoom(index)), marks),
    scanLine && el('span', {class:'scan-line','aria-hidden':'true'}),
    ...pins.map(([left, top, text, tone]) =>
      el('span', {class:'plan-float-pin ' + tone, style:`left:${left}%;top:${top}%`, 'aria-hidden':'true'}, text)));
  return el('div', {class:'plan-stage' + (fit ? ' review-plan' : '')},
    topPill && el('div', {class:'stage-pill'}, topPill),
    wrap,
    legend && el('div', {class:'plan-legend'},
      el('span', {}, pill('✓', 'green'), '範例'),
      el('span', {}, pill('?', 'linen'), '待補'),
      el('span', {}, pill('!', 'ink'), '請確認')));
}

const previewViews = ['實景', '等角', '平面'];
function preview({topPill = '', hotspots = false, onSpot = null, activeSpot = 'chair', showQuote = false, viewKey = 'view', hubTitle = false, extraOverlay = null, resultViews = false} = {}) {
  const currentView = draft[viewKey];
  const scenePhoto = projectPhoto();
  let content;
  let cameraControls;
  if (currentView === '實景') {
    content = el('div', {class:'media' + (hubTitle ? ' hub-photo' : ''),
      ...(hubTitle ? {style:"--hub-photo:url('" + scenePhoto + "')"} : {})},
      el('img', {src:scenePhoto, alt:activeRoomName() + '・風格參考照', style:'filter:' + finishFilter(0)}),
      !hubTitle && el('div', {class:'stage-pill'}, topPill ? topPill + '・風格參考照' : '風格參考照'),
      hotspots && (onSpot
        ? [
            el('button', {type:'button', class:'hotspot' + (activeSpot === 'chair' ? ' white' : ''), style:'left:80%;top:62%', 'aria-label':'查看單椅', onclick:() => onSpot('chair')}),
            el('button', {type:'button', class:'hotspot' + (activeSpot === 'sofa' ? ' white' : ''), style:'left:47%;top:80%', 'aria-label':'查看沙發', onclick:() => onSpot('sofa')}),
          ]
        : [
            el('a', {class:'hotspot white', href:href('materials'), style:'left:80%;top:62%', 'aria-label':'查看單椅與材質'}),
            el('a', {class:'hotspot', href:href('materials'), style:'left:47%;top:80%', 'aria-label':'查看沙發與材質'}),
          ]),
      showQuote && el('div', {class:'stage-quote'},
        el('small', {}, activeRoomName() + '・初步報價（示意）'),
        el('strong', {}, estimate())));
  } else {
    const size = referenceRoom();
    const look = roomLook();
    const isModel = currentView === '等角';
    const name = activeRoomName();
    const dims = dimensionLabel(size);
    const section = currentView === '剖面';
    const plan = section ? roomReferenceSection(size) : roomReferencePlan(size, look);
    content = el('div', {class:'media reference-stage' + (isModel ? ' model' : ''), role:'group', 'aria-label':name + '空間參考'},
      el('img', {class:'reference-plan', src:'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(plan), alt:name + (section ? '窗牆剖面・' : '單室平面配置・') + dims}),
      el('div', {class:'reference-meta'},
        el('strong', {}, (hubTitle ? '' : name + '・') + (isModel ? '3D 配置參考' : section ? '窗牆剖面' : '單室平面')),
        el('small', {class:'reference-dimensions', 'aria-label':'配置尺寸（長、寬、高）'}, dims),
        el('small', {}, (size.windowType ?? '範例門窗') + '・待現場丈量')));
    if (isModel) {
      const model = modelControls(content, size, look);
      cameraControls = model.controls;
      model.restart();
    }
  }
  return el('div', {class:'room-preview', 'data-view':currentView},
    el('div', {class:'view-modes', role:'group', 'aria-label':'房間檢視'},
      (resultViews ? ['等角','剖面','平面','實景'] : previewViews).map(v => button(resultViews && v === '等角' ? '3D' : v, refresh(() => { draft[viewKey] = v; }), currentView === v))),
    content, currentView === '實景' && extraOverlay, cameraControls);
}

function stageSource(label, file, newProject = false) {
  const id = newProject ? createProject('entry') : projectId;
  projects.get(id).draft.pendingSource = {label, files:[file.name]};
  go('scanning', id);
}
function upload(event, isPlan = true) {
  const file = event.target.files[0];
  const scan = file && /\.(?:usdz|ply|obj|e57|las|glb)$/i.test(file.name);
  if (!file) return;
  if (isPlan) {
    stageSource(scan ? 'LiDAR 掃描檔' : '平面圖', file);
  } else {
    draft.mepFile = file.name;
    render(false);
    screen.querySelector('[data-mep-file]')?.focus({preventScroll:true});
  }
}
function usePhotos() {
  const files = draft.photos.filter(Boolean);
  if (files.length) draft.pendingSource = {label:'現場照片', files, supplemental:Boolean(draft.source)};
  draft.photos = [];
  draft.shot = 0;
}
function confirmSource() {
  if (!draft.pendingSource) return;
  const pending = draft.pendingSource;
  if (pending.supplemental) {
    draft.supplementalPhotos = [...new Set([...draft.supplementalPhotos, ...pending.files])];
  } else {
    draft.source = pending;
    draft.mepFile = '';
    draft.supplementalPhotos = [];
  }
  draft.pendingSource = null;
}

function roomSizeForm() {
  const index = draft.room;
  const size = draft.roomSizes.get(index);
  const dimension = (name, value, [min,max]) => el('label', {}, name, el('input', {
    type:'number', name, min, max, step:0.01, required:'', value:value ?? '',
  }));
  return el('form', {class:'stack', style:'padding-top:8px', onsubmit:event => {
    event.preventDefault();
    const [w, d] = [...event.currentTarget.querySelectorAll('input')].map(input => input.valueAsNumber);
    draft.roomSizes.set(index, {w, d});
    render(false);
  }},
  el('small', {role:'status'}, size ? '已儲存手改尺寸，重選平面圖會保留。' : '點左邊平面圖房間可切換並修改尺寸。'),
  el('div', {style:'display:grid;grid-template-columns:1fr 1fr;gap:8px', class:'room-size-fields'},
    dimension('長度（公尺）', size?.w, LIMITS.w), dimension('寬度（公尺）', size?.d, LIMITS.d)),
  el('button', {type:'submit'}, '儲存' + rooms[index] + '尺寸'));
}

function startUpload() {
  const error = el('p', {class:'upload-error', role:'status'});
  const input = el('input', {type:'file', accept:uploadTypes, 'aria-labelledby':'upload-label', 'aria-describedby':'space-privacy',
    onchange:event => {
      const file = event.currentTarget.files[0];
      if (!file) return;
      const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      const imageFile = file.type.startsWith('image/') || /\.(?:avif|bmp|gif|heic|heif|jpe?g|png|tiff?|webp)$/i.test(file.name);
      const scan = /\.(?:usdz|ply|obj|e57|las|glb)$/i.test(file.name);
      if (!pdf && !imageFile && !scan) {
        event.currentTarget.value = '';
        error.textContent = '請選圖片、PDF 或掃描檔，再試一次。';
        return;
      }
      error.textContent = '';
      stageSource(scan ? 'LiDAR 掃描檔' : pdf ? '平面圖' : '現場照片', file);
    }});
  return el('div', {class:'start-options'},
    el('label', {class:'start-upload'}, input,
      IC.upload(), el('span', {id:'upload-label'}, '選擇平面圖或照片')),
    error);
}

const badgeTone = (val) => {
  if (['讀到了', '含', '沒問題', '範例尺寸'].includes(val)) return 'green';
  if (['待補', '要處理', '付費', '已開啟'].includes(val)) return 'red';
  if (['待現場丈量'].includes(val)) return 'ink';
  return 'linen';
};
const detailRows = items => el('ul', {class:'detail-rows'}, items.map(([name, detail, value]) =>
  el('li', {},
    el('span', {}, el('strong', {}, name), detail && el('small', {}, detail)),
    value && pill(value, badgeTone(value)))));

function drawingSheets(space = activeSpace()) {
  const room = space ? {...focusedRoomGeometry(space), name:space.name} : referenceRoom();
  return wireframeDrawingSet(room, roomLook(draft, space), '2026-11-19');
}
function stylePrice(style) {
  const keep = [draft.style, draft.changedRooms.has(0), draft.chairChanged, draft.edits];
  setStyle(style);
  const value = price(sumCosts(roomCostItems(0)));
  draft.edits = keep[3];   // a v2 room's colourways are in its edits (setStyle replaced the object, never changed it)
  draft.style = keep[0];
  if (keep[1]) draft.changedRooms.add(0); else draft.changedRooms.delete(0);
  draft.chairChanged = keep[2];
  return value;
}

let ticker;
function stagedProgress(steps, label, onProgress) {
  const fill = el('span');
  const progress = el('div', {class:'anim-bar', role:'progressbar', 'aria-label':label, 'aria-valuemin':0, 'aria-valuemax':100}, fill);
  const items = steps.map(([title, detail]) => el('li', {class:'scan-step'},
    el('span', {class:'scan-mark','aria-hidden':'true'}),
    el('span', {}, el('strong', {}, title), el('small', {}, detail)),
    el('span', {class:'pill linen'})));
  const status = el('small', {role:'status'});
  let done = matchMedia('(prefers-reduced-motion: reduce)').matches ? steps.length : 0;
  const paint = () => {
    items.forEach((item, index) => {
      const state = index < done ? '已完成' : index === done ? '進行中' : '待處理';
      item.dataset.state = state;
      item.querySelector('.scan-mark').textContent = index < done ? '✓' : '';
      const b = item.querySelector('.pill');
      b.textContent = state;
      b.className = 'pill ' + (index < done ? 'green' : index === done ? 'ink' : 'linen');
      if (index === done) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
    const percent = Math.round(100 * done / steps.length);
    fill.style.width = percent + '%';
    progress.setAttribute('aria-valuenow', percent);
    status.textContent = percent === 100 ? '都好了。' : '';
    onProgress(percent, done);
  };
  paint();
  if (done < steps.length) ticker = setInterval(() => {
    done++;
    paint();
    if (done >= steps.length) clearInterval(ticker);
  }, 900);
  return [progress, el('ol', {class:'scan-steps', 'aria-label':label}, items), status];
}

function setChange(key, on) {
  if (draft.changes.includes(key) === on) return;
  draft.changes = on ? [...draft.changes, key] : draft.changes.filter(value => value !== key);
  draft.layoutVersion++;
}
function prefSuggestions() {
  if (!draft.prefsShared) return [];
  const answers = draft.quizAnswers;
  return [answers[0] === 0 && 'entry', answers[3] === 0 && 'bed'].filter(Boolean);
}
/** Findings that follow the furniture (walkway, flame-retardant rug, sprinkler clearance), in this page's wording. */
function layoutComplianceFindings(space = activeSpace()) {
  const room = space ? focusedRoomGeometry(space) : referenceRoom();
  const geometry = roomLayout(room);
  const status = {conflict:'要處理', action:'要處理', review:'待覆核', missing:'待補資料', ok:'沒問題', na:'沒問題'};
  return layoutFindings(geometry, {space:room.space, aisle:aisleWidth(geometry, room.openKitchen), unitFloor:draft.floor})
    .map(finding => ({id:finding.id, name:finding.title, where:space?.name ?? '客廳', source:'依目前家具配置檢查（示意）',
      detail:finding.detail, status:status[finding.state]}));
}
function complianceFindings() {
  return [...baseComplianceFindings(), ...layoutComplianceFindings()];
}
function baseComplianceFindings() {
  const keep = draft.changes.includes('ceiling');
  if (activeSpace()) return [
    {id:'permit', name:'室內裝修許可', where:activeRoomName(), source:'建築法規示例',
      detail:'是否須申請取決於實際工項，請由專業人員確認。', status:'待覆核'},
    {id:'alarm', name:'住宅用火災警報器', where:activeRoomName(), source:'消防法規示例',
      detail:'圖面未標記現有警報器，請核對現場。', status:'待補資料'},
  ];
  return [
    {id:'permit', name:'室內裝修許可', where:'客廳・餐廳', pin:[58, 30], source:'建築法規示例',
      detail:keep ? '這一版不動天花板，固定櫃以活動家具處理（是否免申請仍需專業確認）。' : '天花板和固定櫃要施工，開工前可能需要申請。',
      status:keep ? '沒問題' : '要處理', advice:!keep && '不動天花板，減少申請需求',
      adopt:!keep && (() => setChange('ceiling', true))},
    {id:'alarm', name:'住宅用火災警報器', where:'客廳', pin:[38, 14], source:'消防法規示例',
      detail:keep ? '天花板不動，警報器維持原位。' : '天花板重做時，警報器要保留或補裝。', status:keep ? '沒問題' : '要處理'},
    {id:'flame', name:'裝修材料耐燃等級', where:'全室', pin:[88, 15], source:'建築法規示例',
      detail:draft.floor ? '已補：' + draft.floor + ' 樓，交由專業人員確認。' : '要知道你家在第幾樓才能判斷。',
      status:draft.floor ? '待覆核' : '待補資料'},
    {id:'sprinkler', name:'撒水頭淨空', where:'全室', pin:[64, 62], source:'消防法規示例',
      detail:'依這個範例的空間資料，沒有撒水頭。', status:'沒問題'},
  ];
}
/**
 * 風水 findings. For a real room they come from evaluate()'s feng-shui module (geometry-based example rules) in the
 * shared findings format, plus the fields this page shows (name, where, status, advice, adopt).
 */
function fengFindings() {
  const space = activeSpace();
  if (space) {
    const room = editRoom(space);
    const status = {要處理:'要處理', 提醒:'要處理', 待補資料:'待補資料', 待覆核:'待覆核', 沒問題:'沒問題'};
    const layout = evaluate(roomLayout(room), {on:{budget:false, compliance:false, fengshui:true}, openKitchen:room.openKitchen, shape:room.shape})
      .filter(finding => finding.id !== 'facing').map(finding => ({
        ...finding, name:finding.message, where:space.name, status:status[finding.severity],
        ...(finding.suggestions.length && finding.severity !== '沒問題' ? {advice:describeEdit(finding.suggestions[0], room),
          adopt:() => runCommand(finding.suggestions[0], {space}).message} : {}),
      }));
    const orientation = orientationFindings(draft.facing, draft.moveInYear, {approx:draft.facingApprox}).map(finding => ({
      ...finding, where:space.name + '・本案共用大門',
      ...(finding.id === 'door' ? {id:'facing', name:'大門方位', orientationForm:true} : {}),
    }));
    return [...layout, ...orientation];
  }
  const pins = {stove:[80, 22], hall:[25, 12]};
  const [stove, ...layout] = homeFindings(draft.fengAnswers, draft.changes).map(({remedy, ...finding}) => ({...finding,
    pin:pins[finding.id], adopt:finding.status === '要處理' && remedy && (() => setChange(remedy, true))}));
  const bed = !draft.changes.includes('bed');
  return [
    stove,
    {id:'bed', name:'床頭靠窗', where:'主臥', pin:[14, 74], source:'風水規則示例',
      detail:bed ? '床頭貼著窗。' : '床頭已改靠實牆。',
      status:bed ? '要處理' : '沒問題', advice:bed && '床轉 90 度靠牆',
      adopt:bed && (() => setChange('bed', true))},
    ...layout,
    ...orientationFindings(draft.facing, draft.moveInYear, {approx:draft.facingApprox}).map(finding =>
      finding.id === 'door' ? {...finding, pin:[52, 10], orientationForm:true} : finding),
  ];
}
/* #92 空間評估: the same findings as 法規細評 and 風水評估, for the room on screen, read as one short line per kind
   (消防, 建築法規, 風水). The kind follows each finding's stable id; the layout checks share one source, so the source
   cannot tell them apart. All of it is example data, never a pass. */
const FIRE_FINDINGS = new Set(['alarm', 'sprinkler', 'sprinkler-tall', 'flame-rug', 'aisle']);
const ASSESS_RANK = {要處理:0, 待補資料:1, 待覆核:2};
function assessmentGroups() {
  const compliance = complianceFindings();
  return [
    {key:'fire', name:'消防', icon:() => ic('<path d="M12 3c1 3 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-4 2.5-5.5C10 10 11 11 12 11c0-2.5-1-5.5 0-8z"/>', 18),
      findings:compliance.filter(item => FIRE_FINDINGS.has(item.id)), prefix:'c:', page:'compliance', detail:'消防細節', note:'須由專業人員覆核'},
    {key:'building', name:'建築法規', icon:() => IC.home(), findings:compliance.filter(item => !FIRE_FINDINGS.has(item.id)),
      prefix:'c:', page:'compliance', detail:'建築法規細節', note:'須由專業人員覆核'},
    {key:'feng', name:'風水', icon:() => IC.compass(), findings:draft.fengOn ? fengFindings() : null, prefix:'f:', page:'feng', detail:'風水細節', note:'習俗參考'},
  ].map(group => {
    if (!group.findings) return {...group, state:'關閉', line:'已關閉，本案未納入風水。', more:0};
    if (!group.findings.length) return {...group, state:'沒有項目', line:'目前沒有可評估項目。', more:0};
    // Set aside (不處理) on the detail page: no longer the first thing to do.
    const pending = group.findings.filter(item => item.status in ASSESS_RANK && !(item.status === '要處理' && draft.dismissed.has(group.prefix + item.id)))
      .sort((a, b) => ASSESS_RANK[a.status] - ASSESS_RANK[b.status]);
    if (!pending.length) return {...group, state:'未見提醒', line:'目前配置未見此項提醒。', more:0};
    const [first] = pending;
    const sentence = text => /[。！？]$/.test(text) ? text : text + '。';
    const advice = first.status === '要處理' && first.advice ? '建議：' + sentence(first.advice) : '';
    const detail = String(first.detail ?? '').trim();
    return {...group, state:first.status, finding:first, line:(detail ? first.name + '：' + sentence(detail) : sentence(first.name)) + advice, more:pending.length - 1};
  });
}
// A visit from the summary (or a phone editor entry) to 法規細評 / 風水評估 that should land on one finding ('c:alarm').
let findingTarget = null;
let reviewAdoption = null;
const reviewHeadingId = key => 'review-' + key.replace(':', '-');
let assessOpenChoice = null;   // the 3D page's 空間評估 open / closed as last chosen in this visit (null: by screen width)
/** The summary everyone can read. Each row's detail is the existing 法規細評 / 風水評估 page, which asks to unlock first
 *  unless unlocked, and opens on that row's finding. */
function assessmentSummary(idPrefix = 'assess', groups = assessmentGroups()) {
  const room = activeRoomName();
  return el('div', {class:'assessment-body'},
    el('p', {class:'assessment-note'}, el('strong', {}, '示意評估・' + room), '提醒，不是合格判定。'),
    el('ul', {class:'assessment-rows'}, groups.map(group => el('li', {class:'assessment-row', id:idPrefix + '-' + group.key, 'data-state':group.state, tabindex:'-1'},
      el('h3', {}, el('span', {class:'assessment-icon', 'aria-hidden':'true'}, group.icon()), group.name,
        el('span', {class:'assessment-state'}, group.state)),
      el('p', {}, group.line, group.more ? '另有 ' + group.more + ' 項待看。' : '', el('small', {}, group.note + '。')),
      group.state !== '沒有項目' && el('a', {href:href(group.page), class:'assessment-link',
        // Unlocked, the detail page opens on this row's finding; locked, the unlock page comes first and nothing is kept.
        onclick:() => { if (draft.unlocked && group.finding) findingTarget = draft.reviewFollow = group.prefix + group.finding.id; }},
        draft.unlocked ? '看' + group.detail : group.detail + '（進階）', el('span', {'aria-hidden':'true'}, ' ›'))))));
}
// Until the person opens or closes it, the 3D page's 空間評估 follows the width: open beside the scene, a closed chip
// on a phone. Crossing 720 px updates it in place.
matchMedia('(max-width: 720px)').addEventListener?.('change', event => {
  const box = assessOpenChoice === null && screen.querySelector('.focused-result > .focus-assessment');
  if (!box || box.open === !event.matches) return;
  box.dataset.auto = '';
  box.open = !event.matches;
});
/** The closed line: which kinds need something, in words. */
function assessmentHeadline(groups = assessmentGroups()) {
  const flagged = groups.filter(group => group.state in ASSESS_RANK);
  return flagged.length ? flagged.map(group => group.name + ' ' + group.state).join('・') : '目前配置未見提醒';
}
const openFindings = (findings, prefix) =>
  findings.filter(item => item.status === '要處理' && !draft.dismissed.has(prefix + item.id)).length;
function findingBadgeLabel(label, findings, prefix) {
  const open = openFindings(findings, prefix);
  const missing = findings.filter(item => item.status === '待補資料').length;
  const review = findings.filter(item => item.status === '待覆核').length;
  if (open && missing) return label + ' ' + open + ' 要處理・' + missing + ' 待補';
  if (open) return label + ' ' + open + ' 要處理';
  if (missing) return label + ' 0 要處理・' + missing + ' 待補';
  if (review) return label + ' 待覆核 ' + review;
  return label + ' 沒問題';
}
function findingCounts(findings, prefix) {
  const count = status => findings.filter(item => item.status === status).length;
  const open = openFindings(findings, prefix);
  const skipped = count('要處理') - open;
  return '要處理 ' + open + '・待補 ' + count('待補資料') + (count('待覆核') ? '・待覆核 ' + count('待覆核') : '') +
    (skipped ? '・不處理 ' + skipped : '') + '・沒問題 ' + count('沒問題');
}
// The group a review shows: the one last picked, else the first that lists anything. It is remembered once shown,
// so setting a finding aside (不處理) does not switch the list away from it.
// A finding whose answer was just given (a question, the floor, the door's facing) is followed into its new group,
// so the form being filled in does not drop out of sight.
function reviewGroup(groups, picked, findings = [], prefix = '') {
  const followed = findings.find(item => prefix + item.id === draft.reviewFollow);
  draft.reviewFollow = null;
  if (followed) return followed.status === '要處理' ? 'open' : followed.status === '沒問題' ? 'ok' : 'missing';
  return groups.some(([key]) => key === picked) ? picked : (groups.find(([, , count]) => count > 0) ?? groups[0])[0];
}

function findingList(findings, prefix, filter = 'all') {
  const adviceNote = prefix === 'c:'
    ? '（示意建議，是否需要申請由專業人員確認）'
    : '（傳統習俗參考，採納與否由你決定）';
  return findings.map((item, index) => {
    const key = prefix + item.id;
    const dismissed = item.status === '要處理' && draft.dismissed.has(key);
    const open = item.status === '要處理' && !dismissed;
    const displayStatus = dismissed ? '不處理' : item.status;
    // 要處理 keeps the ones set aside (不處理), so they can be taken back.
    if (filter === 'open' && item.status !== '要處理') return null;
    if (filter === 'missing' && !['待補資料', '待覆核'].includes(item.status)) return null;
    if (filter === 'ok' && item.status !== '沒問題') return null;
    const tone = open ? 'red' : item.status === '沒問題' ? 'green' : 'linen';
    const article = el('article', {class:'check-result'},
      el('span', {class:'check-num' + (tone === 'green' ? ' ok' : tone === 'linen' ? ' linen' : '')}, String(index + 1)),
      el('div', {class:'check-body'},
        el('h3', {id:reviewHeadingId(key), tabindex:'-1'}, item.name, el('small', {}, item.where)),
        el('p', {}, item.detail),
        open && item.advice && el('p', {}, el('strong', {}, '建議：'), item.advice, el('small', {}, ' ' + adviceNote)),
        // The clause or item number is not in the data yet: its placeholder stays until it is.
        el('small', {}, '來源：' + item.source.replace(/示例$/, '') + '・' + (prefix === 'c:' ? '[條號]' : '[項目]')),
        item.questions && el('div', {class:'feng-questions'}, item.questions.map(q =>
          el('div', {class:'feng-question', role:'group', 'aria-label':q.text},
            el('span', {}, q.text),
            ...[[true, '是'], [false, '否']].map(([value, label]) => el('button', {type:'button',
              'aria-pressed':String(q.answer === value), 'aria-label':label + '：' + q.text,
              onclick:refresh(() => {
                // Pressing the chosen answer again takes it back to "not answered".
                const {[q.key]:previous, ...rest} = draft.fengAnswers;
                draft.fengAnswers = previous === value ? rest : {...rest, [q.key]:value};
              })}, label))))),
        item.chart && flyingStarGrid(item.chart),
        item.orientationForm && orientationForm(),
        item.id === 'flame' && el('form', {class:'inline-floor', onsubmit:event => {
          event.preventDefault();
          draft.floor = draft.floorInput;
          render(false);
        }},
        el('label', {style:'margin:0;font-size:13px'}, '你家在第幾樓？',
          el('input', {type:'number', min:'1', max:'200', step:'1', required:'', placeholder:'樓層',
            value:draft.floorInput, oninput:event => { draft.floorInput = event.target.value; }})),
        el('button', {type:'submit', style:'min-height:44px;border-radius:12px'}, '儲存樓層並重查')),
        open && actions(
          item.adopt && el('button', {type:'button', class:'primary', style:'min-height:44px;border-radius:16px;font-size:13px',
            'aria-label':'採納，回編輯套用：' + item.advice,
            onclick:() => {
              draft.editMessage = item.adopt() || '已採納「' + item.advice + '」。';
              reviewAdoption = {project:projectId, space:activeSpace()?.id, message:draft.editMessage};
              go('edit');
            }}, '採納，回編輯套用'),
          el('button', {type:'button', 'aria-label':'不處理：' + item.name, onclick:refresh(() => draft.dismissed.add(key))}, '不處理')),
        dismissed && actions(el('button', {type:'button', 'aria-label':'改回要處理：' + item.name,
          onclick:refresh(() => draft.dismissed.delete(key))}, '改回要處理'))),
      pill(displayStatus, tone));
    // Noted before the control's own handler redraws the page.
    const answering = event => { if (event.type !== 'click' || event.target.closest('.feng-question, form')) draft.reviewFollow = key; };
    for (const type of ['click', 'change', 'submit']) article.addEventListener(type, answering, true);
    return article;
  }).filter(Boolean);
}

// 大門朝向與入住年份：理氣（八宅、飛星）唯一需要的輸入，不收生日等個資。
// 朝向可以手動輸入、用手機指南針量，或選八個大約方位。
let stopCompass = () => {};
async function measureFacing(status) {
  stopCompass();
  const address = location.hash;
  const state = draft;
  const isCurrent = () => stopCompass === stop && status.isConnected && location.hash === address && draft === state;
  const say = message => { status.textContent = message; };
  let cleanup;
  const stop = () => { cleanup?.(); stopCompass = () => {}; };
  stopCompass = stop;
  const fallback = '請手動輸入度數，或選大約方位。';
  const Orientation = window.DeviceOrientationEvent;
  const unavailable = message => { stop(); say(message + fallback); };
  if (!Orientation) return unavailable('這個瀏覽器讀不到指南針。');
  if (typeof Orientation.requestPermission === 'function') {
    // iOS: must be asked from the tap itself.
    const answer = await Orientation.requestPermission().catch(() => 'denied');
    if (!isCurrent()) return;
    if (answer !== 'granted') return unavailable('沒有取得指南針權限，可以到瀏覽器設定允許。');
  }
  const type = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
  const push = steadyReader();
  let heard = false;
  const onReading = event => {
    if (!isCurrent()) return stop();
    const heading = headingFrom(event, window.screen.orientation?.angle ?? 0);
    if (heading === null) return;
    heard = true;
    const {current, value} = push(heading, event.timeStamp);
    if (value === null) return say(`目前 ${Math.round(current)}°，手機平放、上緣朝門外，請拿穩…`);
    stopCompass();
    Object.assign(state, {facing:value, facingApprox:false, facingMessage:`已量到 ${value}°（磁北，同羅盤）。`});
    render(false);
    screen.querySelector('.feng-orientation .compass-status')?.focus({preventScroll:true});
  };
  const timer = setTimeout(() => {
    if (isCurrent() && !heard) unavailable('這支手機讀不到指南針。');
  }, 3000);
  window.addEventListener(type, onReading);
  cleanup = () => { clearTimeout(timer); window.removeEventListener(type, onReading); };
  say('量測中：站在大門內往外看，手機平放、上緣朝門外。');
}
function orientationForm() {
  const field = (label, name, value, attrs) => el('label', {},
    label, el('input', {type:'number', name, inputmode:'decimal', value:value ?? '', ...attrs}));
  const status = el('small', {class:'compass-status', tabindex:'-1', 'aria-live':'polite'}, draft.facingMessage);
  const year = form => {
    const value = new FormData(form).get('year');
    return value === '' ? null : Number(value);
  };
  const rough = draft.facingApprox ? ROUGH_DIRECTIONS.find(([, deg]) => deg === draft.facing)?.[0] : '';
  return el('form', {class:'inline-floor feng-orientation', onsubmit:event => {
    event.preventDefault();
    stopCompass();
    const typed = new FormData(event.target).get('facing');
    // A blank field keeps a rough direction chosen from the list.
    if (typed !== '' || !draft.facingApprox) Object.assign(draft, {facing:typed === '' ? null : Number(typed), facingApprox:false});
    Object.assign(draft, {moveInYear:year(event.target), facingMessage:'已儲存，已更新方位評估。'});
    render(false);
    screen.querySelector('.feng-orientation .compass-status')?.focus({preventScroll:true});
  }},
  field('大門朝向（度）', 'facing', draft.facingApprox ? null : draft.facing,
    {min:'0', max:'359.9', step:'0.1', placeholder:rough ? '約朝' + rough : '例 180'}),
  field('入住或大修年份', 'year', draft.moveInYear, {min:'1900', max:'2100', step:'1', placeholder:'例 2025'}),
  el('div', {class:'compass-row'},
    el('button', {type:'button', onclick:() => measureFacing(status)}, '用手機量'),
    el('label', {}, '或選大約方位',
      el('select', {name:'rough', onchange:event => {
        if (!event.target.value) return;
        stopCompass();
        const [name, deg] = ROUGH_DIRECTIONS[Number(event.target.value)];
        Object.assign(draft, {facing:deg, facingApprox:true, moveInYear:year(event.target.form),
          facingMessage:`已選大約方位：${name}。飛星要量到度數。`});
        render(false);
        screen.querySelector('.feng-orientation select[name="rough"]')?.focus({preventScroll:true});
      }},
      el('option', {value:''}, '—'),
      ...ROUGH_DIRECTIONS.map(([name], i) => el('option', {value:String(i), ...(rough === name ? {selected:''} : {})}, name))))),
  status,
  el('small', {}, '站在大門內往外看，用手機指南針量：北 0、東 90、南 180、西 270。用磁北，和傳統羅盤一樣。年份以立春（約 2 月 4 日）換年。'),
  el('button', {type:'submit'}, '儲存並重算'));
}
// 九宮飛星盤，上南下北，同書上的畫法。
function flyingStarGrid(chart) {
  const palace = n => chart.palaces.find(p => p.palace === n);
  return el('table', {class:'feng-stars', 'aria-label':chart.periodName + '飛星盤，上南下北'},
    el('tbody', {}, chart.grid.map(row => el('tr', {}, row.map(n => {
      const p = palace(n);
      return el('td', {class:n === chart.facingPalace ? 'facing' : n === chart.sittingPalace ? 'sitting' : ''},
        el('small', {}, p.direction + (n === chart.facingPalace ? '（向）' : n === chart.sittingPalace ? '（坐）' : '')),
        el('span', {}, '山' + p.mountain + ' 向' + p.facing),
        el('small', {}, '運' + p.base));
    })))));
}

// Compare widget (shared by N46_Compare & NT1_Tool)
function compareWidget(beforeSrc, afterSrc, rightLabel = '完成', initialSplit = 46, onSplit) {
  let split = initialSplit;
  const before = el('img', {src:beforeSrc, alt:'毛胚空房間示意'});
  const after = el('img', {src:afterSrc, alt:rightLabel + '示意'});
  const divider = el('span', {class:'compare-divider', 'aria-hidden':'true'});
  const handle = el('span', {class:'compare-handle', 'aria-hidden':'true'}, IC.compare());
  const apply = value => {
    split = Math.max(0, Math.min(100, Number(value)));
    after.style.clipPath = `inset(0 0 0 ${split}%)`;
    divider.style.left = split + '%';
    handle.style.left = split + '%';
    if (onSplit) onSplit(split);
  };
  const range = el('input', {
    type:'range', min:'0', max:'100', value:String(split),
    class:'compare-range-overlay', 'aria-label':'毛胚與完成比較拉桿',
    oninput:event => apply(event.target.value),
  });
  apply(split);
  const rightTag = el('span', {class:'compare-tag-r'}, rightLabel);
  const stage = el('div', {class:'compare-stage media compare'},
    before, after, divider, handle, range,
    el('span', {class:'compare-tag-l'}, '毛胚'),
    rightTag);
  const setAfter = (src, label) => {
    after.src = src;
    after.alt = label + '示意';
    rightTag.textContent = label;
  };
  return {stage, before, after, getSplit: () => split, setAfter};
}

const drawingImage = (sheet, className = 'drawing') => el('img', {class:className,
  src:'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sheet.svg), 'data-sheet':sheet.no, alt:sheet.title + ' · 示意'});

function cadFrame(sheet, {blurred = false, sharpen = false, stamp = '先畫好・等設計師檢查', showTitleblock = false} = {}) {
  return el('div', {class:'cad-sheet-wrap' + (blurred ? ' blurred' : '') + (sharpen ? ' sharpen' : '')},
    el('div', {class:'cad-inner'},
      drawingImage(sheet, 'drawing'),
      stamp && el('span', {class:'cad-stamp'}, stamp)),
    showTitleblock && el('div', {class:'cad-titleblock'},
      el('span', {}, el('strong', {}, sheet.title), el('br'), '你家・三房兩廳'),
      el('span', {}, '圖號', el('br'), el('strong', {}, sheet.no)),
      el('span', {}, '檢查', el('br'), el('strong', {}, '檢查中')),
      el('span', {}, '版本', el('br'), el('strong', {}, '第 ' + draft.layoutVersion + ' 版'))));
}

// ===== MY HOMES (WP4): 我的空間 and 收藏. The built-in examples live in 逛範例, not here. =====
const resumePage = project => project.draft.pendingSource ? 'scanning' : project.page;
const projectProgress = {
  entry:'新建', idea:'想像', sketching:'草案中', impression:'風格草案', 'layout-preview':'平面草案', refine:'收斂風格', space:'待補', camera:'進行中', scanning:'解析中', read:'待補', conditions:'待補', brief:'進行中', style:'進行中',
  project:'初步報價', result:'初步報價', whole:'進行中', unlocked:'編輯中', edit:'編輯中', own:'編輯中', quiz:'編輯中', profile:'編輯中',
  compliance:'法規細評', feng:'編輯中', drawings:'施工圖', team:'團隊對接', sent:'團隊對接',
};

// SPEC G3 on 「我的家」: homes nobody signed in for are kept on this device for seven days after their last activity.
const claimAsked = new Set();
function deviceNote() {
  const {count, daysLeft} = unclaimedHomes();
  return count > 0 && el('small', {class:'muted device-note'},
    '還沒登入：你做的家存在這台裝置 ' + KEEP_MS / 86400000 + ' 天。' + (count > 1 ? '最快到期的還剩 ' : '還剩 ') + daysLeft + ' 天。');
}

/* 收藏 belongs to this device, not to a design: kept in localStorage, so a favourite never makes a design operation and
 * a favourite taken from an example never turns the example into a draft of the user's. */
const FAVORITES_KEY = 'interior-design.favorites.v1';
function favoriteList() {
  const list = readJson(localStorage, FAVORITES_KEY);
  return Array.isArray(list) ? list.filter(item => item && typeof item.id === 'string' && typeof item.name === 'string') : [];
}
const isFavorite = id => favoriteList().some(item => item.id === id);
/** Adds the item, or takes it out when it is there already. Resolves to the new state (true: in 收藏), null when it could not be stored. */
function toggleFavorite(item) {
  const list = favoriteList();
  const at = list.findIndex(entry => entry.id === item.id);
  if (at >= 0) list.splice(at, 1);
  else list.unshift({...item, at:Date.now()});
  try { localStorage.setItem(FAVORITES_KEY, JSON.stringify(list.slice(0, 200))); } catch { return null; }
  return at < 0;
}
/** The heart on a furniture card: pressed when the piece is in 收藏; a second press takes it out. */
function favoriteButton(item) {
  const status = el('small', {class:'favorite-status', role:'status'});
  const paint = (on, said = '') => {
    toggle.setAttribute('aria-pressed', String(on));
    toggle.setAttribute('aria-label', (on ? '取消收藏' : '收藏') + item.name);
    label.textContent = on ? '已收藏' : '收藏';
    status.replaceChildren(...(said ? [said, on ? el('a', {href:'#homes?section=favorites', class:'text-link'}, '看收藏') : ''] : []));
  };
  const label = el('span', {});
  const toggle = el('button', {type:'button', class:'pill-btn favorite-toggle', onclick:() => {
    const on = toggleFavorite(item);
    if (on === null) { status.textContent = '這台裝置存不進收藏，請清出儲存空間後再試。'; return; }
    paint(on, on ? '已加入收藏。' : '已從收藏拿掉。');
  }}, IC.heart(), label);
  paint(isFavorite(item.id));
  return el('div', {class:'favorite-wrap'}, toggle, status);
}

/* A small picture of the home's own 3D, taken from the scene the user looked at last (result or this home's page).
 * It is a view of the design, not part of it: kept beside the drafts in localStorage. */
const THUMB_PREFIX = 'interior-design.thumb.v1:';
const homeThumb = id => { try { return localStorage.getItem(THUMB_PREFIX + id); } catch { return null; } };
function keepHomeThumb(id, container, api) {
  if (!projects.get(id)?.isNew || !api?.zoomBy) return;
  const canvas = container.querySelector('canvas');
  if (!canvas) return;
  // The scene draws only when asked: ask for one frame (zoom out and back) and read the canvas right after it, in the same frame.
  const {atMax} = api.zoomBy(0);
  api.zoomBy(atMax ? -1 : 1);
  api.zoomBy(atMax ? 1 : -1);
  requestAnimationFrame(() => {
    if (!canvas.isConnected || !canvas.width || !canvas.height) return;
    // The card is 3:2: take the middle of the scene in that shape (a phone's tall scene would leave the room tiny).
    const out = document.createElement('canvas');
    out.width = 360;
    out.height = 240;
    const crop = canvas.width / canvas.height > 1.5
      ? {w:canvas.height * 1.5, h:canvas.height} : {w:canvas.width, h:canvas.width / 1.5};
    const paint = out.getContext('2d');
    paint.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--stage').trim();
    paint.fillRect(0, 0, out.width, out.height);
    try {
      paint.drawImage(canvas, (canvas.width - crop.w) / 2, (canvas.height - crop.h) / 2, crop.w, crop.h, 0, 0, out.width, out.height);
      localStorage.setItem(THUMB_PREFIX + id, out.toDataURL('image/jpeg', 0.72));
    } catch { /* a picture only: the card keeps its style photo */ }
  });
}
/** A picture whose home is gone (expired after seven days, removed, or never stored) goes too; every stored home,
 * conflict copies and waiting imports included, keeps its own. Runs after the store was read. */
function pruneHomeThumbs() {
  if (storeDown) return;
  try {
    const keys = Array.from({length:localStorage.length}, (_, index) => localStorage.key(index));
    for (const key of keys) if (key?.startsWith(THUMB_PREFIX) && !projects.get(key.slice(THUMB_PREFIX.length))?.isNew) localStorage.removeItem(key);
  } catch { /* nothing to clean when storage cannot be read */ }
}
/** Watch a 3D stage and keep its picture once it is drawn. */
function thumbWhenReady(id, container, api = () => scene) {
  const take = () => {
    if (!container.dataset.ready || !container.isConnected) return false;
    keepHomeThumb(id, container, api());
    return true;
  };
  const watch = new MutationObserver(() => { if (take()) watch.disconnect(); });
  watch.observe(container, {attributes:true, attributeFilter:['data-ready']});
}

/** One status per home, said in words. */
/** The card's way back: a home that reached its 3D (or was unlocked) opens on the 3D or the editor, whichever was used last;
 * a home still in its first steps opens where it was being filled in. */
function resumeHref(id, project) {
  const state = project.draft;
  if (state.pendingSource || !state.spaces || !(state.seen3D || state.unlocked)) return href(resumePage(project), id);
  // A fresh tab has no resumeAt. A saved edit still reopens the editor.
  const last = state.resumeAt ?? (project.page === 'edit' ? 'edit' : 'result');
  const at = last === 'edit' && !state.unlocked ? 'result' : last;
  return href(at, id) + (at === 'result' ? '&view=orbit' : '');
}
/** 「上次編輯」: when the design last changed, not when it was last opened (that time decides the seven days). */
const editedTime = state => state.editedAt ?? state.history?.at(-1)?.at ?? null;
const homeStatus = state => state.sent ? '已送出' : state.unlocked ? '已解鎖' : '進行中';
const homeFilters = ['全部', '進行中', '已解鎖', '已送出'];
let homeFilter = '全部';
let newSpaceOpen = false;
function editedAgo(at, now = Date.now()) {
  if (!at) return '';
  const minutes = Math.floor((now - at) / 60000);
  if (minutes < 1) return '剛剛';
  if (minutes < 60) return minutes + ' 分鐘前';
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + ' 小時前';
  const days = Math.floor(hours / 24);
  if (days < 7) return days + ' 天前';
  const date = new Date(at);
  return (date.getMonth() + 1) + ' 月 ' + date.getDate() + ' 日';
}
const ownHomes = () => [...projects].filter(([, project]) => project.isNew && !project.isExample)
  .sort(([, a], [, b]) => (b.activeAt ?? 0) - (a.activeAt ?? 0));

/** ＋建立新空間: a named space straight away. A paid home can take it as one more room; otherwise it is a new home. */
function newSpaceForm(close) {
  const paidHomes = ownHomes().filter(([, project]) => project.draft.unlocked && project.draft.spaces);
  const kinds = ['客廳', '臥室', '書房', '餐廳', '廚房', '衛浴'];
  let kind = '客廳';
  const name = el('input', {type:'text', maxlength:20, value:'', placeholder:'客廳', 'aria-label':'空間名稱'});
  const kindButtons = kinds.map(item => el('button', {type:'button', class:'seg-btn', 'aria-pressed':String(item === kind), onclick:event => {
    kind = item;
    name.placeholder = item;
    for (const node of kindButtons) node.setAttribute('aria-pressed', String(node === event.currentTarget));
  }}, item));
  const target = paidHomes.length > 0 && el('select', {'aria-label':'放在哪個家'},
    paidHomes.map(([id, project]) => el('option', {value:id}, '加到「' + project.name + '」（已解鎖）')),
    el('option', {value:''}, '另開一個新的家'));
  const create = event => {
    event.preventDefault();
    const label = name.value.trim() || kind;
    // The kind decides the room's geometry; the name is the homeowner's own (「小孩房」 stays a bedroom).
    const space = Object.assign(namedSpace(kind), {name:label});
    const into = target?.value;
    newSpaceOpen = false;
    if (into && projects.has(into)) {
      const state = projects.get(into).draft;
      state.spaces = [...state.spaces.filter(item => item.name), space];
      state.activeSpace = state.spaces.length - 1;
      go('space', into);
      return;
    }
    const id = createProject('space');
    const project = projects.get(id);
    Object.assign(project.draft, {idea:'', spaces:[space], activeSpace:0, sceneMode:'orbit', daylight:'noon', lightsOn:false});
    project.name = label;
    go('space', id);
  };
  return el('form', {class:'dash-panel new-space-panel', 'aria-labelledby':'new-space-title', onsubmit:create},
    el('h2', {id:'new-space-title'}, '建立新空間'),
    el('div', {class:'segmented', role:'group', 'aria-label':'什麼空間'}, kindButtons),
    el('label', {class:'new-space-name'}, el('span', {}, '名稱'), name),
    target && el('label', {class:'new-space-name'}, el('span', {}, '放在'), target),
    el('small', {class:'muted'}, '下一步填大概的長寬（不知道就用常見值），接著就能看到它的 3D。'),
    actions(button('取消', close, null, 'button secondary'), el('button', {type:'submit', class:'button primary'}, '建立，填尺寸')));
}

// #78: one account menu (☰ + avatar, as on mainstream sites) at the top right of every page. The logo always goes home.
let accountMenuSeq = 0;
let closeOpenAccountMenu = null;
function accountMenu() {
  const signed = [...projects.values()].some(project => project.claimed || project.draft?.signedIn);
  const id = 'account-menu-' + (++accountMenuSeq);
  const item = (icon, label, target) => el('a', {href:target, role:'menuitem', class:'account-menu-item'}, icon, el('span', {}, label));
  const list = el('div', {class:'account-menu-list', id, role:'menu', 'aria-label':'我的帳號', hidden:''},
    el('div', {class:'account-menu-who'}, el('strong', {}, signed ? '已登入' : '訪客'),
      el('small', {}, signed ? '作品跟著你的帳號' : '作品先存在這台裝置')),
    item(IC.home(), '我的空間', '#homes'),
    item(IC.heart(), '收藏', '#homes?section=favorites'),
    el('hr', {'aria-hidden':'true'}),
    item(IC.cube(), '逛範例', '#browse'),
    item(IC.help(), '說明', '#homes?section=help'),
    catalogueOrigin && accessKey.key() && el('button', {type:'button', role:'menuitem', class:'account-menu-item access-key-clear',
      onclick:() => { clearAccessKey(localStorage); location.reload(); }}, IC.user(), el('span', {}, '清除存取金鑰')));
  const toggle = el('button', {type:'button', class:'account-menu-btn', 'aria-haspopup':'menu', 'aria-expanded':'false',
    'aria-controls':id, 'aria-label':'我的帳號選單', title:'我的帳號'},
    el('span', {class:'account-menu-bars'}, IC.menu()), el('span', {class:'account-avatar'}, IC.user()));
  const wrap = el('div', {class:'account-menu'}, toggle, list);
  const outside = event => { if (!wrap.contains(event.target)) close(); };
  const key = event => { if (event.key === 'Escape') { close(); toggle.focus({preventScroll:true}); } };
  function close() {
    if (list.hidden) return;
    list.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', key, true);
    if (closeOpenAccountMenu === close) closeOpenAccountMenu = null;
  }
  const open = () => {
    closeOpenAccountMenu?.();
    list.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', key, true);
    closeOpenAccountMenu = close;
    list.querySelector('a')?.focus({preventScroll:true});
  };
  toggle.addEventListener('click', () => (list.hidden ? open() : close()));
  list.addEventListener('click', event => { if (event.target.closest('a')) close(); });
  return wrap;
}

function homesPage() {
  const section = new URLSearchParams(location.hash.split('?')[1] ?? '').get('section');
  const tab = section === 'favorites' ? 'favorites' : section === 'help' ? 'help' : 'spaces';
  const own = ownHomes();
  // On a phone the two tabs are shown once, in the page: the bar keeps only the brand, 逛範例 and 說明.
  const nav = (icon, label, target, current, extra = '') => el('a', {href:target, class:'dash-nav-item' + (extra ? ' ' + extra : ''), ...(current ? {'aria-current':'page'} : {})}, icon, label);
  const aside = el('aside', {class:'dash-aside', 'aria-label':'我的空間選單'},
    el('a', {href:'#entry', class:'dash-brand', title:'回首頁'}, brandMark(30), '空間設計'),
    nav(IC.home(), '我的空間', '#homes', tab === 'spaces', 'dash-nav-tab'),
    nav(IC.heart(), '收藏', '#homes?section=favorites', tab === 'favorites', 'dash-nav-tab'),
    nav(IC.cube(), '逛範例', '#browse', false),
    nav(IC.help(), '說明', '#homes?section=help', tab === 'help'));
  const tabs = el('nav', {class:'home-tabs', 'aria-label':'我的空間分頁'},
    el('a', {href:'#homes', class:'home-tab', ...(tab === 'spaces' ? {'aria-current':'page'} : {})}, '空間', el('small', {}, String(own.length))),
    el('a', {href:'#homes?section=favorites', class:'home-tab', ...(tab === 'favorites' ? {'aria-current':'page'} : {})}, '收藏', el('small', {}, String(favoriteList().length))));
  const openForm = () => { newSpaceOpen = true; render(false); screen.querySelector('.new-space-panel input')?.focus({preventScroll:true}); };
  const closeForm = () => { newSpaceOpen = false; render(false); screen.querySelector('.dash-new-btn')?.focus({preventScroll:true}); };
  const newButton = tab === 'spaces' && !newSpaceOpen && el('button', {type:'button', class:'dash-new-btn', onclick:openForm}, '＋ 建立新空間');

  const projectCard = ([id, project]) => {
    const state = project.draft;
    const status = homeStatus(state);
    const thumb = homeThumb(id);
    const rooms = state.spaces?.filter(space => space?.name).length ?? 0;
    return el('article', {class:'home-project', 'data-status':status},
      el('div', {class:'home-project-visual'},
        el('img', {src:thumb ?? projectPhoto(stages.length - 1, state), alt:project.name + (thumb ? '的 3D' : '的風格參考照'), ...(thumb ? {} : {'data-reference':''})}),
        !thumb && el('span', {class:'home-project-tag'}, '還沒看過 3D')),
      el('div', {class:'home-project-info'},
        el('div', {class:'home-project-meta'},
          el('a', {href:resumeHref(id, project), class:'home-project-link'}, project.name),
          el('small', {}, looks[state.style] ?? looks[0], rooms > 1 ? '・' + rooms + ' 個空間' : ''),
          editedTime(state) && el('small', {class:'home-project-time'}, '上次編輯 ' + editedAgo(editedTime(state))),
          // AD-090: when this browser last downloaded the home's draft file.
          readBackup(localStorage, id).backedUpAt && el('small', {class:'home-project-backup'}, '上次備份 ' + editedAgo(readBackup(localStorage, id).backedUpAt))),
        pill(status, state.unlocked ? 'red' : 'linen')));
  };

  let body;
  if (tab === 'favorites') {
    const list = favoriteList();
    const lastOwn = [lastOpenedId, ...lastHomeRemembered()].find(id => id && projects.get(id)?.isNew) ?? own[0]?.[0];
    body = el('section', {id:'dash-favorites', class:'stack home-section', tabindex:'-1', 'aria-label':'收藏'},
      list.length
        ? el('div', {class:'recent-homes favorite-grid'}, list.map(item => el('article', {class:'home-project favorite-card'},
            el('div', {class:'home-project-visual'}, item.picture ? el('img', {src:item.picture, alt:item.name}) : el('span', {class:'no-product-picture'}, '示意款')),
            el('div', {class:'home-project-info'},
              el('div', {class:'home-project-meta'},
                el('b', {}, item.name),
                item.detail && el('small', {}, item.detail),
                item.project && projects.has(item.project) && el('a', {href:href('materials', item.project), class:'text-link'}, '在「' + projects.get(item.project).name + '」')),
              el('button', {type:'button', class:'pill-btn favorite-toggle', 'aria-pressed':'true', 'aria-label':'取消收藏' + item.name, onclick:() => {
                toggleFavorite(item);
                render(false);
                screen.querySelector('#dash-favorites')?.focus({preventScroll:true});
              }}, IC.heart(), el('span', {}, '取消'))))))
        : el('div', {class:'dash-panel home-empty'},
            el('h2', {}, '還沒有收藏'),
            el('p', {class:'muted'}, '在空間的「家具與材質」，按家具卡片上的「收藏」就會出現在這裡。'),
            lastOwn ? el('a', {href:href('materials', lastOwn), class:'button secondary'}, '去「' + projects.get(lastOwn).name + '」挑家具')
              : el('a', {href:'#browse', class:'button secondary'}, '逛範例')));
  } else if (tab === 'help') {
    body = el('section', {id:'dash-help', class:'dash-panel home-section', tabindex:'-1'},
      el('h2', {}, '說明'),
      el('p', {class:'muted'}, '試玩使用固定格局、參考圖及示意價格。空間照片會送到 AI 讀圖服務判讀；自備家具的照片只記錄名稱，不會上傳。模擬送件不會聯絡團隊。試玩版尚未開放客服。'),
      el('p', {class:'muted'}, '還沒登入時，你做的空間存在這台裝置，最後一次使用後保留 ' + KEEP_MS / 86400000 + ' 天；收藏也只存在這台裝置。'));
  } else {
    const counts = Object.fromEntries(homeFilters.map(name => [name, name === '全部' ? own.length : own.filter(([, project]) => homeStatus(project.draft) === name).length]));
    if (!counts[homeFilter]) homeFilter = '全部';
    const shown = homeFilter === '全部' ? own : own.filter(([, project]) => homeStatus(project.draft) === homeFilter);
    body = el('section', {class:'stack home-section', 'aria-label':'我的空間'},
      newSpaceOpen && newSpaceForm(closeForm),
      deviceNote(),
      own.length > 0 && el('div', {class:'segmented home-filters', role:'group', 'aria-label':'依狀態篩選'},
        homeFilters.filter(name => name === '全部' || counts[name]).map(name =>
          button(name + ' ' + counts[name], refresh(() => { homeFilter = name; }), homeFilter === name, 'seg-btn'))),
      own.length > 0
        ? el('div', {class:'recent-homes'}, shown.map(projectCard))
        : !newSpaceOpen && el('div', {class:'dash-panel home-empty'},
            el('h2', {}, '還沒有自己的空間'),
            el('p', {class:'muted'}, '按「＋ 建立新空間」取個名字、填大概尺寸，就能看到它的 3D。想先看看別人的家，到「逛範例」。'),
            el('a', {href:'#browse', class:'text-link'}, '逛範例')));
  }
  return el('div', {class:'dash-shell'},
    aside,
    el('div', {class:'dash-main'},
      el('div', {class:'dash-topbar'}, el('h1', {}, '我的空間'), el('div', {class:'dash-tools draft-import'}), newButton, accountMenu()),
      tabs,
      body));
}

// ===== SCANNING PAGE (N15_Reading) =====
function scanningPage() {
  const cancelPage = draft.source || draft.roomSizes.size ? 'read' : 'space';
  const cancel = () => {
    draft.pendingSource = null;
    projects.get(projectId).page = cancelPage;
  };
  const kind = draft.pendingSource?.label;
  const fileName = draft.pendingSource?.files?.[0] ?? '建商平面圖.pdf';
  const title = '準備範例空間條件';
  const scanStage = planStage({topPill:'已選' + (kind ?? '檔案') + '：' + fileName, scanLine:true});
  const progress = stagedProgress(scanSteps, '示意解析進度', (_, done) => {
    scanStage.classList.toggle('scan-complete', done === scanSteps.length);
  });
  const ages = [['預售屋', '還沒交屋'], ['新成屋', '剛交屋'], ['中古屋', '住過、要翻新']].map(([name, note]) =>
    el('button', {type:'button', class:'choice-card', 'aria-pressed':String(draft.houseAge === name), onclick:event => {
      draft.houseAge = name;
      for (const node of event.currentTarget.parentElement.children) node.setAttribute('aria-pressed', String(node === event.currentTarget));
    }}, el('strong', {}, name), el('small', {}, note)));
  return workspaceGrid(
    scanStage,
    workPanel({
      page:'scanning', eyebrowText:'01 空間解析', titleText:title,
      body:[
        el('p', {class:'muted'}, '這是解析流程示意。下頁會顯示固定範例平面與尺寸。'),
        ...progress,
        el('div', {class:'stack', style:'margin-top:auto'},
          el('b', {id:'age-question', style:'font-size:15px'}, '等的時候問你一題：這間房子是？'),
          el('div', {class:'age-choices', role:'group', 'aria-labelledby':'age-question'}, ages),
          el('small', {}, '只影響報價怎麼算，不答也能繼續。')),
      ],
      footer:[
        el('a', {href:href(cancelPage), class:'button secondary', onclick:cancel}, '取消'),
        el('a', {href:href('read'), class:'button primary', onclick:confirmSource}, '確認範例空間'),
      ],
    }));
}

/* ===== EDITING: every change is an EditCommand → validate → write → history ===== */
const editRoom = (space = activeSpace()) => {
  const target = editsTarget(space);
  const room = {...(space ? focusedRoomGeometry(space) : referenceRoom()), baseStyle:roomEdits(space).style?.name ?? STARTER_STYLES[draft.style] ?? '無印日式'};
  // v2: reset {scope:'positions'} returns free pieces to their creation poses, which only the page knows.
  if (target.edits?.v === 2) room.baselineState = resetBaseline(target.editsBaseline ?? target.edits, target.editsCreated);
  return room;
};
/**
 * A v2 room against the catalogue and its own size, before the editor draws it. Not a history step (as v1 recomputed
 * the layout): runs again only when the saved state or the room size changed since it last ran.
 * - 6.1: catalogue size check (sizes floor to a legal step; frozen room-mode sizes are kept), with one short notice.
 * - D8 (a): a new room size moves and resizes nothing; only the outside-the-room rule runs. Groups at most half
 *   outside are pulled back; more than half outside waits for the owner (draft.roomOutside, the stage's banner).
 */
function syncV2Room(space = activeSpace()) {
  const target = editsTarget(space), catalog = placementCatalog();
  if (target.edits?.v !== 2 || !catalog) return;
  const {w, d} = space ? spaceSize(space) : referenceRoom();
  const kind = space?.kind ?? roomCondition().space;
  const seen = JSON.stringify(target.edits) + '|' + w + '|' + d;
  if (v2Synced.get(target) === seen) return;
  const room = {w, d, space:kind, key:space ? spaceKey(space) : 'room', catalog};
  const name = id => {
    const p = placementTarget(target.edits, id, catalog);
    return p?.custom ? '你自己的家具' : nameOf(placementKeys(target.edits, catalog)[id] ?? id, kind);
  };
  const checked = reconcilePlacementSizes(target.edits, room, catalog, {context:'room-resize'});
  const notes = [];
  if (checked.ok && checked.sizeAdjusted.length) {
    target.edits = checked.state;
    notes.push(sizeAdjustedNotice(checked.sizeAdjusted, checked.state, name, catalog));
    // The baseline gets the same correction: a system fix is not something the owner changed (D9 a).
    const base = target.editsBaseline && reconcilePlacementSizes(target.editsBaseline, room, catalog, {context:'room-resize'});
    if (base?.ok) target.editsBaseline = base.state;
  }
  const fit = fitPlacements({...room, state:target.edits}, {context:'room-resize'});
  if (fit.ok) {
    if (fit.adjusted.length) {
      target.edits = fit.state;
      const moved = [...new Set(fit.adjusted.filter(p => !placementTarget(fit.state, p.instanceId, catalog)?.attachedTo).map(p => name(p.instanceId)))];
      notes.push('房間尺寸變了，已把' + moved.join('、') + '移回房間內。');
    }
    draft.roomOutside = null;
  } else if (fit.code === 'furniture_outside') {
    // A companion outside with its main piece is named once, by the main piece.
    const listed = new Set(fit.outside.map(p => p.instanceId));
    draft.roomOutside = {space:space ? spaceKey(space) : null, pieces:fit.outside
      .filter(p => !listed.has(placementTarget(target.edits, p.instanceId, catalog)?.attachedTo))
      .map(p => ({...p, name:name(p.instanceId)}))};
  }
  if (onDraft(space)) mirrorColourways();
  if (notes.length) draft.sizeNotice = notes.join(' ');
  v2Synced.set(target, JSON.stringify(target.edits) + '|' + w + '|' + d);
}
/**
 * AD-089 (F-061-4): once per tab, the first time a saved home is shown, its edited rooms still in RoomState v1 become
 * v2 (draft-v2.js: v1Backup, undo stops here, catalogue revisions). A room nobody edited stays v1 and keeps following
 * the layout rules (style, room size, AI proposal) until it is edited and the home is opened again.
 * True when the draft changed: the caller saves it as a system change (「上次編輯」 does not move).
 *
 * On by default since AD-102 (AD-089 shipped it off, PO 2026-12-04 option A). One browser can keep v1 rooms with
 *   localStorage.setItem('interior-design.roomstate-v2.convert-on-open', 'off')
 * which also stops a new room from becoming v2 on its first change (convertOnFirstEdit).
 * The v1 backup's expiry and the catalogue revisions of rooms already in v2 apply either way.
 */
const CONVERT_ON_OPEN_KEY = 'interior-design.roomstate-v2.convert-on-open';
// On by default since AD-102; 'off' in this browser's localStorage keeps rooms v1 (for comparing with the old path).
const convertOnOpen = () => { try { return localStorage.getItem(CONVERT_ON_OPEN_KEY) !== 'off'; } catch { return true; } };
const openedAsV2 = new Set();
function openAsV2(project, now = Date.now()) {
  const catalog = placementCatalog();
  if (!project?.isNew || project.isExample || project.fromSource || project.draft !== draft || openedAsV2.has(project.id)) return false;
  // Without a catalogue (offline and nothing cached) the rooms stay v1 and are converted the next time.
  if (!catalog) return false;
  openedAsV2.add(project.id);
  const state = project.draft;
  let changed = expireV1Backup(state, now);
  const living = state.spaces?.find(space => space?.name && onDraft(space, state));
  const spaces = [...(!state.spaces || living ? [living ?? null] : []),
    ...(state.spaces ?? []).filter(space => space?.name && !onDraft(space, state))];
  const rooms = [];
  if (convertOnOpen()) for (const space of spaces) {
    const edits = roomEdits(space, state);
    if (edits.v === 2 || !(filledEdits(edits) || edits.locked?.length || edits.hidden?.length)) continue;
    const {edits:stateV1, ...room} = space ? focusedRoomGeometry(space) : referenceRoom();
    rooms.push({target:editsTarget(space, state), spaceId:space ? spaceKey(space) : null, room, edits:stateV1,
      ...(room.space === '客廳' ? {colourways:colourways(space, state)} : {})});
  }
  const result = convertDraftRooms(state, rooms, catalog, {now});
  if (result.converted) {
    changed = true;
    for (const {target, colourways:colours} of rooms) if (colours && target.edits?.v === 2) keepProductColourways(target, colours);
    for (const {spaceId} of rooms) { const space = state.spaces?.find(item => item?.id === spaceId); if (space && !onDraft(space, state)) delete space.colourways; }
    mirrorColourways(state);
    if (result.historyCleared) state.historyNotice = HISTORY_CLEARED;
    if (result.losses.length) console.warn('RoomState v2 conversion', result.losses);
  }
  const hasV2 = [state, ...(state.spaces ?? [])].some(target => target?.edits?.v === 2);
  if (noteCatalogRevision(state, catalog, hasV2)) changed = true;
  if (changed) project.systemChange = true;
  return changed;
}
/**
 * AD-102: a room nobody has changed yet is still v1 (it follows the style, the room size and the AI proposal). Its
 * first change makes it v2 inside that same step, so 「你改過的」 and undo survive a reload: nothing is converted (and
 * no undo step dropped) when the home is opened again.
 *   - `before` is the step's v1 snapshot: converted, it is the baseline (D9 a), so the change is the room's only row.
 *   - Undo of this step puts the untouched v1 room back; redo the v2 one.
 * Same homes as openAsV2 (the homeowner's own, not an example or an older draft waiting to be imported). Nothing is
 * converted without a catalogue, or when the converter would drop something of this change (the room stays v1 and is
 * converted with its v1 backup the next time the home is opened).
 */
function convertOnFirstEdit(space, before) {
  const target = editsTarget(space), project = projects.get(projectId), catalog = placementCatalog();
  if (!convertOnOpen() || !catalog || before.edits?.v === 2 || target.edits?.v === 2) return;
  if (!project?.isNew || project.isExample || project.fromSource || project.draft !== draft) return;
  const edits = roomEdits(space);
  if (!(filledEdits(edits) || edits.locked?.length || edits.hidden?.length)) return;
  const {edits:_, ...room} = space ? focusedRoomGeometry(space) : referenceRoom();
  const living = room.space === '客廳';
  const convert = (stateV1, colours) => {
    const result = convertV1ToV2(room, stateV1, catalog);
    return {...result, state:living ? foldColourways(result.state, colours, draft.style, catalog) : result.state};
  };
  let after, base;
  const colours = colourways(space);
  try {
    after = convert(edits, colours);
    base = convert(before.edits, {sofa:Boolean(before.sofa), chair:Boolean(before.chair)});
  } catch (error) { console.warn('RoomState v2 conversion skipped', error); return; }
  if (after.losses.length > base.losses.length) { console.warn('RoomState v2 conversion skipped', after.losses); return; }
  // Both conversions number pieces in the layout's order; the baseline takes the edited room's ids by v1 key.
  const ids = new Map(Object.entries(base.keyMap).map(([key, id]) => [id, after.keyMap[key]]));
  if ([...ids.values()].some(id => !id) || new Set(ids.values()).size !== ids.size) { console.warn('RoomState v2 conversion skipped: pieces differ'); return; }
  const rekey = row => ({...row, instanceId:ids.get(row.instanceId), ...(row.attachedTo && {attachedTo:ids.get(row.attachedTo)})});
  const baseline = {...base.state, nextInstance:after.state.nextInstance,
    placements:base.state.placements.map(rekey).sort(comparePlacementIds), removedDefaults:base.state.removedDefaults.map(rekey).sort(comparePlacementIds)};
  target.edits = after.state;
  if (living) keepProductColourways(target, colours);
  target.editsBaseline = baseline;
  delete target.editsCreated;
  if (Object.keys(after.sketches).length) target.ownSketches = {...target.ownSketches, ...after.sketches};
  if (space && !onDraft(space)) delete space.colourways;
  draft.catalogRevisionCreated ??= catalog.revision;
  noteCatalogRevision(draft, catalog, true);
}
/**
 * AD-089: a draft file may hold RoomState v2 rooms. Each gets the import check (B-061-6a): sizes back into the
 * catalogue's range, with one sentence per room. A room whose v2 state is not valid stops the import (null).
 * v1 rooms are imported as they are and converted when the home is opened.
 */
function checkDraftFileRooms(file) {
  const catalog = placementCatalog(), notes = [];
  const spaces = Array.isArray(file.spaces) ? file.spaces : null;
  // The room whose edits are on the draft, as draftRoomId() finds it.
  const living = spaces?.find(space => space?.name && (file.livingRoomId === undefined ? space.kind === '客廳' : space.id === file.livingRoomId));
  const rooms = [[file, spaces ? living : null], ...(spaces ?? []).filter(space => space && space !== living).map(space => [space, space])];
  for (const [target, space] of rooms) {
    if (target.edits?.v !== 2) continue;
    if (!catalog) return null;
    // A room the file does not size (an older single-room draft) is checked against its own frozen sizes only.
    let size = {w:Infinity, d:Infinity};
    try { if (space) size = spaceSize(space); } catch { /* the room's size is checked again when it is opened */ }
    const kind = space?.kind ?? '客廳';
    let result;
    try { result = checkImportedRoom(target.edits, {...size, space:kind, key:space?.id ?? 'room', catalog}, catalog); }
    catch { return null; }
    target.edits = result.state;
    if (target.editsBaseline?.v === 2) {
      try { target.editsBaseline = checkImportedRoom(target.editsBaseline, {...size, space:kind, catalog}, catalog).state; }
      catch { delete target.editsBaseline; }
    }
    const keys = placementKeys(result.state, catalog);
    const name = id => { const p = placementTarget(result.state, id, catalog); return p?.custom ? '你自己的家具' : nameOf(keys[id] ?? id, kind); };
    const note = sizeAdjustedNotice(result.sizeAdjusted, result.state, name, catalog);
    if (note) notes.push((space?.name ? space.name + '：' : '') + note);
  }
  return {notes};
}
/** The state and room size each v2 room was last synced at (not saved: a reload checks once more). */
const v2Synced = new WeakMap();
/** A v2 piece's own differences from its baseline (D9 a) of the given kinds; drawing key or instance id. */
function pieceChanges(space, key, kinds) {
  const target = editsTarget(space);
  if (target.edits?.v !== 2) return [];
  const p = placementTarget(target.edits, key);
  return editedChanges(target.editsBaseline ?? target.edits, target.edits)
    .filter(change => kinds.includes(change.kind) && change.instanceId === p?.instanceId);
}
/** Put those differences back (inside a commit). */
function undoPieceChanges(space, key, kinds) {
  const target = editsTarget(space);
  for (const change of pieceChanges(space, key, kinds)) target.edits = undoChange(target.edits, target.editsBaseline, change);
}
/** D8 (a) answer for pieces more than half outside the room: pull them all back, or take the removable ones out. */
function resolveOutside(space, removeThem) {
  const target = editsTarget(space), catalog = placementCatalog();
  const {w, d} = space ? spaceSize(space) : referenceRoom();
  const room = {w, d, space:space?.kind ?? roomCondition().space, key:space ? spaceKey(space) : 'room', catalog};
  const outside = draft.roomOutside?.pieces ?? [];
  const remove = new Set(removeThem ? outside.filter(p => p.removable && p.outsideRatio > 0.5).map(p => p.instanceId) : []);
  // Pieces that cannot be taken out (fixtures) are pulled back in either case.
  const fit = fitPlacements({...room, state:target.edits}, {context:'room-resize', remove, clampAll:true});
  if (!fit.ok) return '有家具比房間還大，拉不回來：請拿掉或換小一點的款式。';
  const label = removeThem ? '拿掉房間外的家具' : '把家具拉回房間內';
  const message = commit(space, label, 'user', () => { target.edits = fit.state; });
  draft.roomOutside = null;
  return label + '。 ' + message;
}
const spaceIndexOf = space => space ? draft.spaces.indexOf(space) : null;
const spaceAt = index => index == null ? null : draft.spaces?.[index] ?? null;
const cloneEdits = edits => JSON.parse(JSON.stringify(edits));
const currentCosts = (space = activeSpace()) => space ? quotedRoomCosts(space) : roomCostItems();
const legacyPiece = (space, key) => livingTarget(space) && piecesFor('客廳')[key]?.legacy;
/** AD-110 AC7: why a library sofa style is off in the living room, and where another sofa shape is. */
const SOFA_BY_PRODUCT = '客廳的沙發請用「換一件」換造型。';
function snapshot(space) {
  const {sofa, chair} = colourways(space);
  return {edits:cloneEdits(roomEdits(space)), sofa, chair, tier:draft.materialTier};
}
function restoreSnapshot(space, snap) {
  const target = editsTarget(space), current = target.edits;
  if (snap.edits?.v === 2) {
    // Content goes back; the instance counter never does (ids of own sketches and receipts are not reused).
    target.edits = current?.v === 2 ? restorePlacementSnapshot(current, snap.edits) : cloneEdits(snap.edits);
    // A step taken while a trial product stood in for the sofa or chair kept that piece's fabric (v2Colourways).
    if (snap.sofa !== undefined && livingTarget(space)) target.productColourways = {sofa:Boolean(snap.sofa), chair:Boolean(snap.chair)};
    if (onDraft(space)) mirrorColourways();
    if (snap.tier !== undefined) draft.materialTier = snap.tier;
    return;
  }
  target.edits = cloneEdits(snap.edits);
  if (livingTarget(space)) {
    setColourway(space, 'sofa', Boolean(snap.sofa));
    setColourway(space, 'chair', Boolean(snap.chair));
  }
  // Snapshots taken before the price step was part of them have no `tier`: the step stays as it is.
  if (snap.tier !== undefined) draft.materialTier = snap.tier;
}
/** Run one change with history, version bump and the money/rules sentence. */
const ruleTitles = () => complianceFindings().map(finding => ({title:finding.name, status:finding.status}));
function commit(space, label, source, change) {
  const before = snapshot(space), costBefore = sumCosts(currentCosts(space)), rulesBefore = ruleTitles();
  change();
  convertOnFirstEdit(space, before);
  const target = editsTarget(space);
  if (target.edits?.v === 2) {
    if (onDraft(space)) mirrorColourways();
    // Creation poses of pieces added by this step: reset {scope:'positions'} returns them there (AD-087 baselineState).
    if (before.edits?.v === 2) target.editsCreated = {...newPlacementPoses(before.edits, target.edits), ...target.editsCreated};
  }
  draft.layoutVersion++;
  draft.history = [...(draft.history ?? []), {space:spaceIndexOf(space), spaceId:space ? spaceKey(space) : null, before, after:snapshot(space), label, source, at:Date.now()}].slice(-60);
  draft.future = [];
  draft.confirmReset = false;
  draft.sizeNotice = null;   // the size-check sentence is told once, until the next edit
  draft.historyNotice = null;   // so is the conversion's 「之前的復原步驟已清除」 (D10 a)
  return changeNote({before:costBefore, after:sumCosts(currentCosts(space)), rulesBefore, rulesAfter:ruleTitles()});
}
/** The single write path for the panel, the plan, the keyboard, the 3D view and the AI. */
/**
 * AD-102: in a v2 room a library piece is a catalogue item, added with the catalogue command (AD-084): the same piece,
 * spot, turn and tint as v1's `add`. Other commands go as they are.
 */
function v2Command(space, cmd) {
  const catalog = placementCatalog();
  if (cmd.op !== 'add' || editsTarget(space).edits?.v !== 2 || !catalog) return cmd;
  const found = catalog.item({itemId:cmd.item, variantIndex:0});
  if (found?.kind !== 'furniture') return cmd;
  return {op:'addCatalogFurniture', selection:{itemId:found.itemId, variantIndex:0, ...(cmd.tint && {finishOptionId:'color/' + cmd.tint.toLowerCase()})},
    ...(Number.isFinite(cmd.x) && Number.isFinite(cmd.z) && {position:{x:cmd.x, z:cmd.z}}), rotationY:normAngle(cmd.ry ?? 0)};
}
function runCommand(asked, {source = 'user', space = activeSpace()} = {}) {
  const room = editRoom(space);
  const cmd = v2Command(space, asked);
  const verdict = validateEdit(room, cmd);
  if (!verdict.ok) return {ok:false, message:verdict.reason};
  // AD-040: the living room's sofa and chair come in their own two fabrics; a library fabric would be dropped silently.
  if (cmd.op === 'material' && legacyPiece(space, cmd.target)) {
    const fabrics = piecesFor('客廳')[cmd.target].materials;
    if (!fabrics.some(option => option.id === cmd.material)) return {ok:false, message:nameOf(cmd.target, room.space) + '可以換的布料只有' + fabrics.map(option => option.name).join('、') + '。'};
  }
  const final = cmd.op === 'move' && verdict.clamped ? {...cmd, ...verdict.clamped} : cmd;
  const label = cmd.op === 'move' ? nameOf(cmd.target, room.space) + '已移動' : describeEdit(asked, room);
  const before = backendBefore(space);
  const note = commit(space, label, source, () => {
    const edits = roomEdits(space);
    const target = editsTarget(space);
    if (target.edits.v === 2 && legacyPiece(space, cmd.target) && (cmd.op === 'swap' || cmd.op === 'material')) {
      // D11 (a): the colourway is the placement's finish. A removed piece comes back; a trial product on it goes back
      // to the illustrative piece (with its baseline size), as v1 dropped the curatedItems row.
      const options = piecesFor('客廳')[cmd.target].materials;
      const changed = cmd.op === 'swap' ? Boolean(cmd.variant) : options.findIndex(option => option.id === cmd.material) === 1;
      let next = target.edits;
      const p = placementTarget(next, cmd.target);
      if (p && next.removedDefaults.some(row => row.instanceId === p.instanceId)) next = applyEdit(next, {op:'restore', target:p.instanceId}, room);
      const now = placementTarget(next, p?.instanceId ?? cmd.target);
      if (cmd.op === 'swap' && now && now.selection?.itemId !== 'piece:' + cmd.target) {
        const was = target.editsBaseline && placementTarget(target.editsBaseline, now.instanceId);
        next = structuredClone(next);
        const row = next.placements.find(item => item.instanceId === now.instanceId);
        row.selection = {itemId:'piece:' + cmd.target, variantIndex:0};
        // Facing the way the product did (AD-102): the inverse of the angle the product took over.
        if (now.quote) row.rotationY = pieceRotation(cmd.target, row.rotationY);
        delete row.quote;
        if (was?.selection?.itemId === 'piece:' + cmd.target && was.sizeMm) row.sizeMm = {...was.sizeMm}; else delete row.sizeMm;
      }
      target.edits = withColourway(next, cmd.target, changed);
      return;
    }
    if (legacyPiece(space, cmd.target) && (cmd.op === 'swap' || cmd.op === 'material')) {
      // The living room's sofa and chair keep their photo-backed colourways (and pricing) on the draft.
      const options = piecesFor('客廳')[cmd.target].materials;
      selectItem(cmd.target, cmd.op === 'swap' ? Boolean(cmd.variant) : options.findIndex(option => option.id === cmd.material) === 1, space);
      draft.layoutVersion--;
      edits.removed = edits.removed.filter(key => key !== cmd.target);
      // Picking an illustrative colourway replaces the catalogue product on this piece.
      if (cmd.op === 'swap') edits.curatedItems = (edits.curatedItems ?? []).filter(row => row.slotId !== cmd.target);
      return;
    }
    if (cmd.op === 'reset' && cmd.scope !== 'positions' && livingTarget(space)) {
      // Locked pieces keep what they show: the sofa's and chair's photo colourways live on the draft.
      const kept = roomEdits(space).locked;
      if (!kept.includes('sofa')) setColourway(space, 'sofa', draft.style === 1);
      if (!kept.includes('chair')) setColourway(space, 'chair', draft.style === 2);
    }
    let next = applyEdit(edits, final, room);
    if (next.v !== 2 && (cmd.op === 'swap' || cmd.op === 'material') && next.removed.includes(cmd.target)) next = applyEdit(next, {op:'restore', target:cmd.target});
    if (next.v === 2 && cmd.op === 'own' && cmd.sketch) {
      // v2 keeps the sketch beside the state, under the new piece's instance id (never reused).
      const id = Object.keys(newPlacementPoses(edits, next))[0];
      if (id) target.ownSketches = {...target.ownSketches, [id]:cmd.sketch};
    }
    (onDraft(space) ? draft : space).edits = next;
  });
  // The same command goes to room-edit (AD-004 stage 2), in the background, right after it is applied here.
  backendPush(space, {action:'apply', commands:[final], source:source === 'ai' ? 'ai' : 'owner'}, before);
  return {ok:true, message:[label + '。', ...verdict.warnings, note].join(' ')};
}
function undoEdit(redo = false) {
  const from = redo ? draft.future : draft.history;
  const entry = from?.at(-1);
  if (!entry) return '';
  // The room the step was made in, found by its id when rooms were added or reordered since.
  const space = (entry.spaceId && draft.spaces?.find(item => item?.id === entry.spaceId)) || spaceAt(entry.space);
  const before = backendBefore(space);
  restoreSnapshot(space, redo ? entry.after : entry.before);
  // Undo and redo are project-wide on the server too; a step that changed no furniture (a colourway) is not sent.
  backendPush(space, {action:redo ? 'redo' : 'undo'}, before);
  if (redo) { draft.future = draft.future.slice(0, -1); draft.history = [...draft.history, entry]; }
  else { draft.history = draft.history.slice(0, -1); draft.future = [...(draft.future ?? []), entry]; }
  draft.layoutVersion++;
  return (redo ? '已重做：' : '已復原：') + entry.label + '。';
}

/** Pieces that a room-size change pushed against a wall or dropped: list them instead of letting them vanish. */
function needsReplacing(room) {
  const {layout} = roomLayout(room);
  const out = [];
  for (const [key, at] of Object.entries(room.edits.positions)) {
    const piece = findPiece(layout, key);
    if (!piece && !room.edits.removed.includes(key)) out.push(nameOf(key, room.space) + '（放不下）');
    else if (piece && Math.hypot(piece.x - at.x, piece.z - at.z) > 0.02) out.push(nameOf(key, room.space));
  }
  return out;
}

/** A direct pick opens the same inspector in the plan and the 3D view. */
function selectEditorPiece(key) {
  if (draft.pieceActive && draft.editItem === key && draft.panelTab === '選中') return;
  draft.editItem = key;
  draft.pieceActive = true;
  draft.panelTab = '選中';
  draft.editTab = '';
  draft.editMessage = '';
  render(false);
}

/** The editor canvas as last measured ({scale, width, height}): a redrawn zoomed plan starts from it instead of jumping. */
let lastPlanFrame = null;
/** 2D plan editor: click to pick, drag to move, keys for nudge / turn / remove. Same commands as everything else. */
function arrangementStage(selected) {
  const room = editRoom();
  const plan = svg(roomReferencePlan(room, roomLook(), true, false, selected));
  plan.setAttribute('aria-label', '可編輯的平面配置');
  const look = roomLook();
  for (const [key, color] of [['chair', look.chairFabric], ['sofa', look.sofa]]) {
    const marker = plan.querySelector('[data-piece="' + key + '"]');
    const frame = marker?.querySelector('rect');
    if (frame && !marker.dataset.product && color) frame.style.fill = color;
  }
  const rect = plan.viewBox.baseVal;
  // A margin around the drawing: its dimension labels reach the very edge of the drawn box and were cut by a pixel or two.
  const margin = 12;
  const initialBox = {x:rect.x - margin, y:rect.y - margin, width:rect.width + margin * 2, height:rect.height + margin * 2};
  const zoomSteps = [0.8, 1, 1.25, 1.5];
  let zoomIndex = Math.max(0, Math.min(zoomSteps.length - 1, Number(draft.editZoomIndex ?? 1)));
  const level = el('output', {'aria-label':'平面編輯縮放比例'});
  const controls = el('div', {class:'model-controls plan-zoom-controls', role:'group', 'aria-label':'平面縮放'});
  const zoomButtons = [];
  const viewport = el('div', {class:'plan-viewport'}, plan);
  const boxText = box => `${box.x} ${box.y} ${box.width} ${box.height}`;
  // A zoomed plan fills the whole canvas (the SVG at 100% is capped at 720 px and was cropping the room while the
  // canvas had room to spare). `view` is what is shown: the plan's pixels per unit at 100% and the zoomed SVG's size.
  let view = null;
  const measureFrame = () => {
    if (!plan.isConnected) return null;
    viewport.classList.remove('zoomed');
    plan.setAttribute('viewBox', boxText(initialBox));
    const whole = plan.getBoundingClientRect();
    viewport.classList.add('zoomed');
    const filled = plan.getBoundingClientRect();
    const scale = Math.min(whole.width / initialBox.width, whole.height / initialBox.height);
    return scale > 0 && filled.width > 0 && filled.height > 0 ? {scale, width:filled.width, height:filled.height} : null;
  };
  // Inside the room's box the view may move freely; a view wider (or taller) than the room keeps the room centred.
  const clampCentre = (c, size, from, span) => size >= span ? from + span / 2 : Math.max(from + size / 2, Math.min(from + span - size / 2, c));
  const showCentre = (x, y) => {
    const {width, height} = view;
    const cx = clampCentre(x, width, initialBox.x, initialBox.width), cy = clampCentre(y, height, initialBox.y, initialBox.height);
    draft.editPlanCentre = {x:cx, y:cy};
    plan.setAttribute('viewBox', `${cx - width / 2} ${cy - height / 2} ${width} ${height}`);
  };
  const applyZoom = (index, {keep = false} = {}) => {
    zoomIndex = Math.max(0, Math.min(zoomSteps.length - 1, index));
    draft.editZoomIndex = zoomIndex;
    const factor = zoomSteps[zoomIndex];
    level.textContent = Math.round(factor * 100) + '%';
    zoomButtons[0].disabled = zoomIndex >= zoomSteps.length - 1;
    zoomButtons[1].disabled = zoomIndex <= 0;
    // 100% is the whole room with its dimension labels; only a closer view centres on the selected piece.
    if (factor <= 1) {
      view = null;
      draft.editPlanCentre = null;
      viewport.classList.remove('zoomed', 'pannable');
      const width = initialBox.width / factor, height = initialBox.height / factor;
      plan.setAttribute('viewBox', `${initialBox.x + initialBox.width / 2 - width / 2} ${initialBox.y + initialBox.height / 2 - height / 2} ${width} ${height}`);
      return;
    }
    // The piece can only be measured while the plan is on the page. A plan that is being built (every redraw, a
    // reload) or re-fitted to a resized canvas keeps the centre it had, so a zoomed plan does not jump into a corner.
    const selected = !keep && plan.isConnected && draft.editItem && plan.querySelector(`[data-piece="${CSS.escape(draft.editItem)}"]`);
    const selectedRect = selected ? selected.getBoundingClientRect() : null;
    const measured = selectedRect && (selectedRect.width || selectedRect.height) && plan.getScreenCTM()
      ? new DOMPoint(selectedRect.x + selectedRect.width / 2, selectedRect.y + selectedRect.height / 2).matrixTransform(plan.getScreenCTM().inverse()) : null;
    const kept = draft.editPlanCentre;
    const centre = measured ? {x:measured.x, y:measured.y}
      : kept && Number.isFinite(kept.x) && Number.isFinite(kept.y) ? kept : {x:initialBox.x + initialBox.width / 2, y:initialBox.y + initialBox.height / 2};
    // Off the page the last measured canvas stands in (a redraw keeps its size); the first frame re-measures it.
    const frame = measureFrame() ?? lastPlanFrame;
    if (frame) lastPlanFrame = frame;
    viewport.classList.toggle('zoomed', Boolean(frame));
    view = frame ? {width:frame.width / (frame.scale * factor), height:frame.height / (frame.scale * factor), pixels:frame.scale * factor}
      : {width:initialBox.width / factor, height:initialBox.height / factor, pixels:0};
    showCentre(centre.x, centre.y);
    viewport.classList.toggle('pannable', view.width < initialBox.width - 0.5 || view.height < initialBox.height - 0.5);
  };
  const buttonFor = (label, text, delta) => {
    const button = el('button', {type:'button', 'aria-label':label, onclick:() => applyZoom(zoomIndex + delta)}, text);
    zoomButtons.push(button);
    return button;
  };
  const plus = buttonFor('放大平面', '+', 1), minus = buttonFor('縮小平面', '−', -1);
  const fit = el('button', {type:'button', 'aria-label':'符合畫面', onclick:() => applyZoom(1)}, '符合畫面');
  controls.append(minus, level, plus, fit);   // same order as the 3D view: − ／ 比例 ／ ＋ ／ 符合畫面
  applyZoom(zoomIndex);
  // Once the plan is on the page (and whenever the canvas changes size), fit the zoomed view to the canvas.
  queueMicrotask(() => { if (plan.isConnected && zoomSteps[zoomIndex] > 1) applyZoom(zoomIndex, {keep:true}); });
  let canvasSize = '';
  new ResizeObserver(([entry]) => {
    const size = Math.round(entry.contentRect.width) + 'x' + Math.round(entry.contentRect.height);
    if (size === canvasSize) return;
    canvasSize = size;
    if (plan.isConnected && zoomSteps[zoomIndex] > 1) applyZoom(zoomIndex, {keep:true});
  }).observe(viewport);
  viewport.addEventListener('wheel', event => {
    event.preventDefault();
    if (Math.abs(event.deltaY) >= 1) applyZoom(zoomIndex + (event.deltaY < 0 ? 1 : -1));
  }, {passive:false});
  const pointers = new Map();
  let multiTouch = false, endedMultiTouch = false, pinchDistance = 0;
  // A zoomed plan larger than the canvas pans: drag the empty plan (mouse, or one finger). Pieces keep their own drag.
  let pan = null;
  const endPan = () => { pan = null; viewport.classList.remove('panning'); };
  viewport.addEventListener('pointerdown', event => {
    if (multiTouch || endedMultiTouch || event.button !== 0 || event.target.closest?.('.move-piece')) return;
    if (!view?.pixels || !viewport.classList.contains('pannable')) return;
    const [x, y] = plan.getAttribute('viewBox').split(' ').map(Number);
    pan = {id:event.pointerId, clientX:event.clientX, clientY:event.clientY, cx:x + view.width / 2, cy:y + view.height / 2};
    viewport.setPointerCapture?.(event.pointerId);
    viewport.classList.add('panning');
  });
  viewport.addEventListener('pointermove', event => {
    if (!pan || event.pointerId !== pan.id) return;
    if (multiTouch) { endPan(); return; }
    showCentre(pan.cx - (event.clientX - pan.clientX) / view.pixels, pan.cy - (event.clientY - pan.clientY) / view.pixels);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) viewport.addEventListener(type, event => { if (pan?.id === event.pointerId) endPan(); });
  const pinchGap = () => {
    const points = [...pointers.values()];
    return points.length < 2 ? 0 : Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
  };
  viewport.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch') return;
    pointers.set(event.pointerId, {x:event.clientX, y:event.clientY});
    if (pointers.size >= 2) {
      multiTouch = true;
      endPan();
      pinchDistance = pinchGap();
      event.preventDefault();
      event.stopPropagation();
      plan.querySelectorAll('.move-piece').forEach(piece => piece.removeAttribute('style'));
    }
  }, {capture:true});
  viewport.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, {x:event.clientX, y:event.clientY});
    if (!multiTouch || pointers.size < 2) return;
    event.preventDefault();
    event.stopPropagation();
    const next = pinchGap();
    if (pinchDistance && Math.abs(next / pinchDistance - 1) > 0.18) {
      applyZoom(zoomIndex + (next > pinchDistance ? 1 : -1));
      pinchDistance = next;
    }
  }, {capture:true});
  viewport.addEventListener('pointerup', event => {
    if (event.pointerType !== 'touch') return;
    if (multiTouch) { event.preventDefault(); event.stopPropagation(); }
    pointers.delete(event.pointerId);
    if (multiTouch && pointers.size === 0) {
      endedMultiTouch = true;
      setTimeout(() => { multiTouch = false; endedMultiTouch = false; pinchDistance = 0; }, 0);
    }
  }, {capture:true});
  viewport.addEventListener('pointercancel', event => {
    pointers.delete(event.pointerId);
    if (pointers.size === 0) { multiTouch = false; endedMultiTouch = false; pinchDistance = 0; }
  }, {capture:true});
  const scale = Number(plan.dataset.scale);
  const status = el('p', {role:'status', class:'muted'}, draft.editMessage || (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 || matchMedia('(max-width:720px)').matches
    ? '點一件家具選取，用手指拖動；兩指縮放。' : '點一件家具選取；拖動或用方向鍵每次移動 5 公分，R 旋轉。'));
  const after = (key, result) => {
    draft.editMessage = result.message;
    if (result.ok) { draft.editItem = key; draft.pieceActive = true; }
    render(false);
    screen.querySelector('[data-piece="' + CSS.escape(key) + '"]')?.focus({preventScroll:true});
  };
  // A refused change is explained in the panel too (the plan's status line is hidden on phones).
  const refused = (key, message) => {
    draft.editMessage = message;
    render(false);
    screen.querySelector('[data-piece="' + CSS.escape(key) + '"]')?.focus({preventScroll:true});
  };
  for (const piece of plan.querySelectorAll('.move-piece')) {
    const key = piece.dataset.piece;
    const select = () => {
      selectEditorPiece(key);
      screen.querySelector('[data-piece="' + CSS.escape(key) + '"]')?.focus({preventScroll:true});
    };
    const x = Number(piece.dataset.x), z = Number(piece.dataset.z);
    const point = event => new DOMPoint(event.clientX,event.clientY).matrixTransform(plan.getScreenCTM().inverse());
    let origin;
    piece.addEventListener('pointerdown', event => {
      if (multiTouch || endedMultiTouch) return;
      if (event.button !== 0) return;
      origin = {point:point(event), clientX:event.clientX, clientY:event.clientY};
      piece.setPointerCapture(event.pointerId);
    });
    piece.addEventListener('pointermove', event => {
      if (multiTouch || endedMultiTouch) { origin = null; piece.removeAttribute('style'); return; }
      if (!origin) return;
      // The preview moves in the plan's own units: at any zoom one screen pixel is not one viewBox unit.
      const current = point(event);
      piece.style.translate = (current.x - origin.point.x) + 'px ' + (current.y - origin.point.y) + 'px';
    });
    piece.addEventListener('pointercancel', () => { origin = null; piece.removeAttribute('style'); });
    piece.addEventListener('pointerup', event => {
      if (multiTouch || endedMultiTouch) { origin = null; piece.removeAttribute('style'); return; }
      if (!origin) return;
      const current = point(event);
      const dx = (current.x - origin.point.x) / scale, dz = (current.y - origin.point.y) / scale;
      origin = null;
      if (Math.abs(dx) + Math.abs(dz) > 0.02) {
        const result = runCommand({op:'move', target:key, x:x + dx, z:z + dz});
        if (!result.ok) { refused(key, result.message); return; }
        after(key, result);
      } else {
        piece.removeAttribute('style');
        select();
      }
    });
    piece.addEventListener('keydown', event => {
      const delta = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
      let cmd = null;
      if (delta) cmd = {op:'move', target:key, x:x + delta[0] * .05, z:z + delta[1] * .05};
      else if (event.key === 'r' || event.key === 'R') cmd = {op:'rotate', target:key, ry:Number(piece.dataset.turn) + Math.PI / 2};
      else if (event.key === 'Delete' || event.key === 'Backspace') cmd = {op:'remove', target:key};
      else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(); return; }
      else if (event.key === 'Escape') { piece.blur(); return; }
      if (!cmd) return;
      event.preventDefault();
      const result = runCommand(cmd);
      if (!result.ok) { refused(key, result.message); return; }
      after(key, result);
    });
  }
  return el('div', {class:'arrangement-stage'}, viewport, controls, status);
}

// Keep compliance, feng shui and drawings reachable from the editor without leaving its workspace.
/**
 * A home made from the opening has no rail and no footer link back, so its editor names the two pages of the same
 * home that are not add-ons: its furniture list and its overview. Kept apart from the add-on entries above.
 */
function homeLinks() {
  if (!draft.spaces) return null;
  return el('nav', {class:'check-links home-links', 'aria-label':'這個家'},
    el('a', {href:href('materials'), class:'check-pill-link', 'aria-label':'這個家的家具與材質'}, IC.heart(), el('span', {}, '家具與材質')),
    el('a', {href:href('project'), class:'check-pill-link', 'aria-label':'這個家的總覽'}, IC.grid(), el('span', {}, '這個家')));
}

/**
 * Editable 3D of the room being edited. The scene stays mounted while the panel re-renders: after each command the
 * page calls setLayout() (only moved pieces change); a different look or another room remounts it.
 * Drag, turn (R) and remove (Delete) in 3D send the same EditCommands as the panel, through validate().
 */
let editScene = null;
function disposeEditScene() {
  editScene?.api?.dispose();
  editScene = null;
}
function aiPreviewGeometry(room) {
  let edits = room.edits;
  for (const item of draft.aiPlan?.items ?? []) if (item.pick && item.ok) edits = applyEdit(edits, item.cmd, {...room, edits});
  return roomLayout({...room, edits});
}
function syncEditScene(room) {
  const api = editScene?.api;
  if (!api) return;
  api.setLayout(roomLayout(room));
  // The 3D view shows a selection only for a piece the homeowner picked (in 3D, the plan, a chip or the menu). On opening,
  // draft.editItem is just the panel's default piece: selecting it silently made the first click on it do nothing (AD-042).
  // Esc or a click on empty floor clears the selection; keep it cleared until another piece is picked.
  api.select(draft.pieceActive && editScene.deselected !== draft.editItem ? draft.editItem : null);
  api.setMaterials?.(libraryMaterials());
  api.setPins?.(pinsOf(findingsFor()));
  if (draft.aiPlan) api.preview(draft.aiPlan.items.filter(item => item.pick).map(item => item.cmd), aiPreviewGeometry(room));
  else api.clearPreview('ai');
}
function editModelStage(room, look) {
  const key = projectId + ':' + (draft.activeSpace ?? '-');
  const lookKey = JSON.stringify(look) + '|' + room.w + 'x' + room.d + 'x' + room.h;
  if (editScene && editScene.key === key && editScene.lookKey === lookKey) {
    editScene.room = room;
    queueMicrotask(() => syncEditScene(room));
    return editScene.container;
  }
  disposeEditScene();
  const container = el('div', {class:'edit-3d model', role:'group', 'aria-label':'3D 編輯畫面'});
  const notice = el('small', {role:'status', class:'edit-3d-notice'}, '載入 3D');
  const zoomOut = el('button', {type:'button','aria-label':'縮小 3D'}, '−');
  const zoomIn = el('button', {type:'button','aria-label':'放大 3D'}, '＋');
  const zoomLevel = el('output', {'aria-label':'3D 編輯縮放比例'}, '100%');
  const fit = el('button', {type:'button','aria-label':'符合畫面'}, '符合畫面');
  // How to use the 3D view: shown once (until the first select or drag), then behind 「?」.
  // Touch words wherever fingers are likely: a coarse pointer, a touch screen, or a phone-width window.
  const coarse = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 || matchMedia('(max-width:720px)').matches;
  const hintText = coarse ? '點或長按選取、單指拖曳家具、雙指縮放' : '點家具選取、拖曳移動；滾輪縮放；R 旋轉、Delete 拿掉；右鍵看更多';
  const hint = el('p', {class:'edit-3d-hint', role:'note', hidden:draft.hintSeen && !draft.hintOpen ? '' : null}, hintText);
  const help = el('button', {type:'button', class:'edit-3d-help', 'aria-label':'3D 操作說明', 'aria-expanded':String(!hint.hidden), title:'3D 操作說明',
    onclick:() => { draft.hintOpen = hint.hidden; hint.hidden = !hint.hidden; help.setAttribute('aria-expanded', String(!hint.hidden)); }}, '?');
  const seen = () => { if (draft.hintSeen && !draft.hintOpen) return; draft.hintSeen = true; draft.hintOpen = false; hint.hidden = true; help.setAttribute('aria-expanded', 'false'); };
  container.append(el('div', {class:'model-controls'}, notice, help, zoomOut, zoomLevel, zoomIn, fit), hint);
  const own = editScene = {key, lookKey, container, room, api:null};
  // Drag from the object library onto the 3D floor: the drop point becomes the add position (still validated).
  container.addEventListener('dragover', event => { if (event.dataTransfer?.types.includes('text/x-library')) event.preventDefault(); });
  container.addEventListener('drop', event => {
    const id = event.dataTransfer?.getData('text/x-library');
    if (!id) return;
    event.preventDefault();
    const at = own.api?.floorAt?.(event.clientX, event.clientY);
    const result = runCommand({op:'add', item:id, ...(at ? {x:at.x, z:at.z} : {})});
    draft.editMessage = result.ok ? result.message : result.message + '（可以點物件庫的項目，讓系統找空位）';
    if (result.ok) showToast(result.message);
    render(false);
  });
  const fallBack = () => {
    if (editScene !== own) return;
    disposeEditScene();
    draft.editMode = 'plan';
    draft.editMessage = '這台裝置無法顯示 3D，改用平面編輯；修改一樣會同步到 3D、施工圖與報價。';
    if (location.hash.startsWith('#edit')) render(false);
  };
  queueMicrotask(async () => {
    try {
      const {mountRoom3D} = await loadModel();
      if (editScene !== own || !container.isConnected) return;
      own.api = mountRoom3D(container, look, 'A', room, fallBack, draft.zoomIndex, {
        mode:'orbit', editable:true,
        onZoom:result => {
          draft.zoomIndex = result.index;
          zoomLevel.textContent = Math.round(result.factor * 100) + '%';
          zoomOut.disabled = result.atMin;
          zoomIn.disabled = result.atMax;
        },
        validate:cmd => validateEdit(editScene?.room ?? room, cmd),
        dragValidate:() => dragValidator(editScene?.room ?? room),
        onCommand:cmd => {
          seen();
          const result = runCommand(cmd);
          draft.editMessage = result.message;
          if (result.ok && cmd.target) draft.editItem = cmd.target;
          render(false);
        },
        onSelect:selected => {
          if (!selected) { own.deselected = draft.editItem; draft.pieceActive = false; screen.querySelector('.float-tools')?.setAttribute('hidden', ''); return; }
          seen();
          own.deselected = null;
          selectEditorPiece(selected);
        },
        onContextMenu:(target, at) => {
          draft.editItem = target;
          draft.menu = {target, x:at?.x, y:at?.y};
          render(false);
          screen.querySelector('.ctx-menu [role=menuitem]')?.focus({preventScroll:true});
        },
        onPinClick:id => {
          draft.panelTab = '檢查';
          draft.focusFinding = id;
          render(false);
          screen.querySelector('#finding-' + CSS.escape(id))?.scrollIntoView({block:'nearest'});
        },
        onReject:(cmd, result) => {
          notice.textContent = result.reason;
          setTimeout(() => { if (notice.textContent === result.reason) notice.textContent = ''; }, 5000);
          draft.editMessage = result.reason;
          render(false);
        },
      });
      const zoom = delta => {
        const {index, atMin, atMax} = own.api.zoomBy(delta);
        draft.zoomIndex = index;
        zoomLevel.textContent = Math.round(own.api.zoomBy(0).factor * 100) + '%';
        zoomOut.disabled = atMin;
        zoomIn.disabled = atMax;
      };
      zoomOut.onclick = () => zoom(-1);
      zoomIn.onclick = () => zoom(1);
      fit.onclick = () => { own.api.resetZoom(); zoom(0); };
      zoom(0);
      container.addEventListener('wheel', event => {
        event.preventDefault();
        if (Math.abs(event.deltaY) >= 1) zoom(event.deltaY < 0 ? 1 : -1);
      }, {passive:false});
      notice.textContent = '';
      // Read-only hook for the end-to-end test (where a piece is on screen, render counters).
      window.roomEditor3D = {locate:target => own.api?.locate(target), stats:() => own.api?.stats(), selected:() => own.api?.selected(),
        bounds:key => own.api?.bounds(key),
        catalog:() => (own.room.edits?.curatedItems ?? []).map(({slotId,productId,dimensionsMm,unitPriceTwd}) => ({slotId,productId,dimensionsMm,unitPriceTwd})),
        locateGrip:i => own.api?.locateGrip(i),
        room:() => ({w:own.room.w, d:own.room.d, h:own.room.h})};
      syncEditScene(own.room);
    } catch {
      fallBack();
    }
  });
  return container;
}

// AD-031: without a parameter, hybrid (rules first, the model for what they do not understand) when the server has a
// model, else rules only; e2e browsers stay on the rules. ?ai=live: hybrid; ?ai=model: the model for everything;
// ?ai=rules: rules only. Each sentence's outcome is reported to /api/edit-log when a model can be involved.
const aiParam = new URLSearchParams(location.search).get('ai');
let aiProvider = providerFromParam(aiParam) ?? 'mock';
let aiLog = false;
const aiModeReady = chooseProvider({param:aiParam, webdriver:navigator.webdriver === true})
  .then(mode => { aiProvider = mode.provider; aiLog = mode.log; });
const aiDelay = Number(new URLSearchParams(location.search).get('delay')) || 0;
const aiFail = new URLSearchParams(location.search).get('aifail');
const AI_DROPPED = {moved:'你換了房間，剛剛那句的提議沒有套用。', changed:'房間有變動，剛剛那句的提議沒有套用，請再說一次。'};
let activeAiRequest = null;
let editorVoice = null;

// Unsent command text (typed or transcribed) belongs to one room of one project.
function aiTextScope() { return projectId + ':' + spaceIndexOf(activeSpace()); }
function setAiText(text, scope = aiTextScope()) {
  draft.aiText = text;
  draft.aiTextScope = text ? scope : null;
}

function closeEditorVoice() {
  const speech = editorVoice?.speech;
  editorVoice = null;
  if (speech) speech.abort();
}
window.addEventListener('pagehide', closeEditorVoice);

function editVoiceControls(field, trigger, submit) {
  const state = draft;
  const scope = {project:projectId, space:spaceIndexOf(activeSpace()), state};
  // A recording started in another room or project must not fill this room's field.
  if (editorVoice && (editorVoice.project !== scope.project || editorVoice.space !== scope.space)) closeEditorVoice();
  const message = el('p', {role:'status'});
  const details = el('div', {class:'edit-voice-details', id:'edit-voice-details', hidden:''});
  const start = button('開始錄音', () => {
    const voice = editorVoice;
    const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!voice || voice.speech || !Recognition) return;
    const speech = voice.speech = new Recognition();
    const current = () => editorVoice === voice && voice.speech === speech && location.hash === voice.hash;
    speech.lang = 'zh-TW';
    voice.message = '正在啟用語音…';
    voice.paint();
    stop.focus();
    let heard = false;
    speech.onstart = () => {
      if (!current() || voice.stopping) return;
      voice.message = '正在聆聽…';
      voice.paint();
    };
    speech.onresult = event => {
      if (!current()) return;
      const transcript = event.results[0]?.[0]?.transcript?.trim();
      if (!transcript) return;
      heard = true;
      state.aiText = transcript;
      state.aiTextScope = voice.project + ':' + voice.space;
      voice.hasTranscript = true;
      voice.message = '逐字稿已填入。可先修改，再按「送出」。';
      voice.paint(true);
    };
    const finish = () => {
      voice.speech = null;
      voice.stopping = false;
      voice.paint();
      voice.focusField();
    };
    speech.onerror = event => {
      if (!current()) return;
      voice.message = ['not-allowed', 'service-not-allowed'].includes(event?.error)
        ? '未開放麥克風權限，可以直接打字。'
        : '語音辨識未完成，可以重錄或直接打字。';
      finish();
    };
    speech.onend = () => {
      if (!current()) return;
      if (!heard) voice.message = '沒有聽到內容，可以重錄或直接打字。';
      finish();
    };
    try { speech.start(); } catch { speech.onerror(); }
  }, null, 'secondary');
  const stop = button('停止錄音', () => {
    const voice = editorVoice;
    if (!voice?.speech || voice.stopping) return;
    voice.stopping = true;
    voice.message = '正在整理逐字稿…';
    voice.paint();
    try { voice.speech.stop(); } catch { voice.speech.onerror(); }
  }, null, 'secondary');

  details.append(el('p', {}, '開始後會請求麥克風權限。瀏覽器可能透過網路辨識語音；重錄會取代輸入框的文字。'),
    el('div', {class:'edit-voice-actions'}, start, stop), message);
  trigger.onclick = () => {
    if (editorVoice) {
      closeEditorVoice();
      details.hidden = true;
      field.readOnly = submit.disabled = false;
      trigger.setAttribute('aria-expanded', 'false');
      return;
    }
    editorVoice = {...scope, hash:location.hash, message:'', speech:null, stopping:false, hasTranscript:false};
    bind();
    (start.disabled ? field : start).focus();
  };

  function bind() {
    const voice = editorVoice;
    if (!voice) return;
    voice.focusField = () => {
      if (document.activeElement === stop || document.activeElement === document.body) field.focus({preventScroll:true});
    };
    voice.paint = (fill = false) => {
      const supported = Boolean(window.SpeechRecognition ?? window.webkitSpeechRecognition);
      details.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      start.hidden = Boolean(voice.speech) || !supported;
      start.disabled = !supported;
      start.textContent = voice.hasTranscript ? '重錄' : '開始錄音';
      stop.hidden = !voice.speech;
      stop.disabled = voice.stopping;
      field.readOnly = submit.disabled = Boolean(voice.speech);
      if (fill) field.value = state.aiText;
      message.textContent = supported ? voice.message : '這個瀏覽器無法辨識語音，可以直接打字。';
    };
    voice.paint();
  }
  bind();
  return details;
}

function cancelAiRequest() {
  if (!activeAiRequest) return;
  const {state, timer} = activeAiRequest;
  clearTimeout(timer);
  state.aiLoading = false;
  state.aiProgress = 0;
  activeAiRequest = null;

}

async function askAi(text, space = activeSpace()) {
  closeEditorVoice();
  cancelAiRequest();
  const state = draft, project = projectId, spaceIndex = spaceIndexOf(space), version = state.layoutVersion;
  const room = editRoom(space);
  const request = {state, timer:null};
  activeAiRequest = request;
  state.aiText = text;
  state.aiTextScope = project + ':' + spaceIndex;
  state.aiLoading = true;
  state.aiPlan = null;
  state.aiApplied = null;
  state.aiProgress = 0;
  state.editMessage = '';
  render(false);

  const outcome = () => {
    if (activeAiRequest !== request || draft !== state || projectId !== project || state.aiPlan) return 'superseded';
    if (spaceIndexOf(activeSpace()) !== spaceIndex) return 'moved';
    return state.layoutVersion === version ? 'ok' : 'changed';
  };
  request.timer = setTimeout(() => {
    if (outcome() === 'ok') { state.aiProgress = 1; render(false); }
  }, 3000);

  try {
    if (aiDelay) await new Promise(resolve => setTimeout(resolve, aiDelay));
    const before = outcome();
    if (before !== 'ok') return before;
    if (aiFail === '503') throw new Error('Simulated AI service failure');
    await aiModeReady;
    const started = performance.now();
    const plan = await planEdits(text, room, {provider:aiProvider, fast:Boolean(state.aiFast)});
    const latencyMs = performance.now() - started;
    const after = outcome();
    if (after !== 'ok') return after;

    const item = ({via, said, ...cmd}, extra = {}) => {
      const verdict = validateEdit(room, cmd);
      return {cmd, via:via ?? extra.via, label:(extra.prefix ?? '') + describeEdit(cmd, room), ok:verdict.ok,
        reason:verdict.reason, warnings:verdict.warnings, pick:verdict.ok && !extra.prefix};
    };
    const candidates = (plan.choices ?? []).flatMap(choice => choice.options.map(option => item(option.cmd, {via:'model', prefix:'候選：'})));
    state.aiPlan = {text, project, space:spaceIndex, version, explanation:plan.explanation, unknown:plan.unknown,
      provider:plan.provider, fallback:plan.fallback, model:plan.model, conflicts:plan.conflicts ?? [],
      choiceNotes:(plan.choices ?? []).map(choice => choice.reason), items:[...plan.commands.map(cmd => item(cmd)), ...candidates]};
    if (aiLog) sendEditReport(buildEditReport({text, plan, mode:aiProvider, latencyMs,
      items:state.aiPlan.items.slice(0, plan.commands.length)}));
    return 'ok';
  } catch {
    const after = outcome();
    if (after !== 'ok') return after;
    // The model path failed: parse with the local rules so "basic understanding" is real, not just a label.
    let fallbackItems = [], fallbackUnknown = [];
    try {
      const basic = await planEdits(text, room, {provider:'mock'});
      const toItem = ({via, said, ...cmd}) => {
        const verdict = validateEdit(room, cmd);
        return {cmd, via:'rule', label:describeEdit(cmd, room), ok:verdict.ok, reason:verdict.reason, warnings:verdict.warnings, pick:verdict.ok};
      };
      fallbackItems = basic.commands.map(toItem);
      fallbackUnknown = basic.unknown ?? [];
    } catch { /* rules unavailable too: keep the empty plan */ }
    if (outcome() !== 'ok') return 'superseded';
    state.aiPlan = {text, project, space:spaceIndex, version, explanation:'AI 暫時沒回應，只用基本方式理解你的話',
      unknown:fallbackUnknown, provider:'mock', fallback:'service-unavailable', model:null, conflicts:[], choiceNotes:[], items:fallbackItems};
    return 'ok';
  } finally {
    if (activeAiRequest === request) cancelAiRequest();
  }
}

function applyAiPlan() {
  const plan = draft.aiPlan;
  draft.aiPlan = null;
  if (plan.project !== projectId || plan.space !== spaceIndexOf(activeSpace())) return AI_DROPPED.moved;
  if (plan.version !== draft.layoutVersion) return AI_DROPPED.changed;

  const space = plan.space != null ? spaceAt(plan.space) : activeSpace();
  const room = editRoom(space);
  const lines = [];
  let count = 0, lastTarget = null;
  for (const item of plan.items.filter(entry => entry.pick && entry.ok)) {
    const result = runCommand(item.cmd, {source:'ai', space});
    if (result.ok) {
      count++;
      if (item.cmd.target) lastTarget = {key:item.cmd.target, name:nameOf(item.cmd.target, room.space)};
    }
    lines.push(result.ok ? result.message : item.label + '：沒有套用，' + result.message);
  }
  if (count > 0) {
    draft.aiApplied = {count, space:plan.space, version:draft.layoutVersion};
    if (lastTarget) draft.aiLastTarget = lastTarget;
  }
  draft.aiText = '';
  return lines.join(' ') || '沒有選任何一項。';
}
/** `trailing`: an extra control at the end of the input row (the docked panel's 收起 button). */
function aiPanel(trailing = null) {
  const plan = draft.aiPlan;
  const room = editRoom();
  // Keep typed text and the editable transcript across redraws of the same room, but out of
  // saved projects. Text left in another room is dropped so it cannot be applied here.
  if (draft.aiText && draft.aiTextScope !== aiTextScope()) setAiText('');
  const field = el('input', {type:'text', 'aria-label':'讓 AI 試試', required:'',
    placeholder:'例如：沙發移 50 公分', value:draft.aiText, oninput:() => { setAiText(field.value); }});
  const ready = !plan && !draft.aiLoading;
  const trigger = el('button', {type:'button', class:'secondary edit-voice-trigger',
    'aria-expanded':'false', 'aria-controls':'edit-voice-details'}, '語音');
  const submit = el('button', {type:'submit', class:'primary'}, '送出');
  const form = el('form', {class:'result-tune edit-form', onsubmit:async event => {
    event.preventDefault();
    if (editorVoice?.speech) return;
    const text = field.value.trim();
    if (!text) return;
    const outcome = await askAi(text);
    if (outcome === 'superseded') return;
    draft.editMessage = AI_DROPPED[outcome] ?? '';
    render(false);
    screen.querySelector('.ai-preview button.primary, .edit-form input')?.focus({preventScroll:true});
  }}, field, ready && trigger, ready && submit, trailing);
  if (ready) form.append(editVoiceControls(field, trigger, submit));
  // P4: only show provider label in debug mode (?debug=ai)
  const debugAi = new URLSearchParams(location.search).get('debug') === 'ai';
  const mode = debugAi && el('small', {class:'ai-mode'}, aiProvider === 'hybrid'
    ? 'AI 混合模式：先用本機規則，聽不懂的才交給模型' + (plan?.model ? '（' + plan.model + '）' : '') + '；提議仍要經過檢查'
    : aiProvider === 'live' && plan?.provider === 'live' ? 'AI 模型' + (plan.model ? '：' + plan.model : '') + '（提議仍要經過檢查）'
    : 'AI 示意模式（本機規則，不呼叫付費模型）');
  // Accurate (default model) or fast (the server's fast model), for the hybrid and model-only modes.
  const speed = Boolean(aiParam) && aiProvider !== 'mock' && el('div', {class:'segmented ai-speed', role:'group', 'aria-label':'模型'},
    [[false, '準確'], [true, '快速']].map(([fast, name]) => button(name, () => { draft.aiFast = fast; render(false); }, Boolean(draft.aiFast) === fast, 'seg-btn')));
  // U6: loading state
  if (draft.aiLoading && !plan) {
    const progressMsgs = ['讀你家的配置…', '找可以放的位置…', '整理提議…'];
    const progress = draft.aiProgress > 0 && el('small', {class:'ai-progress'}, progressMsgs[(draft.aiProgress - 1) % progressMsgs.length]);
    return stack(form,
      el('div', {class:'ai-loading', role:'status'},
        el('span', {class:'ai-spinner', 'aria-hidden':'true'}),
        el('span', {}, '正在想…'),
        progress,
        button('取消', () => { cancelAiRequest(); render(false); screen.querySelector('.edit-form input')?.focus({preventScroll:true}); }, null, 'secondary')));
  }
  // U5: post-apply banner (panel stays open after apply)
  const applied = draft.aiApplied;
  if (applied && !plan && applied.space === spaceIndexOf(activeSpace()) && applied.version === draft.layoutVersion) {
    return stack(form, mode, speed,
      el('div', {class:'ai-applied-banner', role:'status'},
        el('span', {}, '已套用 ' + applied.count + ' 項・'),
        button('復原', () => {
          for (let i = 0; i < applied.count; i++) undoEdit();
          draft.aiApplied = null;
          draft.editMessage = '已復原 AI 修改。';
          render(false);
          screen.querySelector('.edit-message')?.focus({preventScroll:true});
        }, null, 'secondary pill-btn')));
  }
  if (!plan) return stack(form, mode, speed);
  // U5: last-target context badge
  const lastTargetBadge = draft.aiLastTarget && el('div', {class:'ai-last-target'},
    el('small', {}, '沿用上一句的對象：' + (draft.aiLastTarget.name ?? draft.aiLastTarget)),
    el('button', {type:'button', class:'icon-btn', 'aria-label':'清除上一句對象', onclick:() => { draft.aiLastTarget = null; render(false); }}, '×'));
  // P5 / U2b: show ok count + blocked count; pickCount = currently-picked ok items (syncs with checkboxes)
  const okCount = plan.items.filter(i => i.ok).length;
  const blockedCount = plan.items.filter(i => !i.ok).length;
  const pickCount = plan.items.filter(i => i.pick && i.ok).length;
  // AD-032: one summary, the same words on screen and for screen readers, so the numbers never disagree.
  const countLine = aiSummary(okCount, blockedCount, plan.unknown.length);
  const explanation = plan.provider !== 'mock' && plan.explanation && el('small', {class:'ai-explanation'}, plan.explanation);
  const fallbackNote = plan.fallback ? `（${FALLBACK_REASONS[plan.fallback] ?? '模型暫時無法使用'}，改用基本方式理解你的話）` : '';
  // U9: aria-live announcement
  const liveAnnounce = el('div', {'aria-live':'polite', 'aria-atomic':'true', class:'sr-only'}, countLine);
  // U4: estimate price delta per command type (UI layer only, no model calls)
  const pieces = piecesFor(room.space);
  const cmdPriceDelta = cmd => {
    if (!cmd || cmd.op === 'move' || cmd.op === 'rotate') return null;
    if (cmd.op === 'remove') { const cut = pieces[cmd.target]?.cut; return cut ? '－' + price([Math.min(...cut), Math.max(...cut)]) : null; }
    if (cmd.op === 'add') { const a = ADDABLE[cmd.item]; return a?.delta ? '＋' + price(a.delta) : '＋示意'; }
    if (cmd.op === 'swap') { const v = pieces[cmd.target]?.variants?.[cmd.variant]; return v?.delta ? (v.delta[0] >= 0 ? '＋' : '') + price(v.delta.map(Math.abs)) : null; }
    if (cmd.op === 'style' || cmd.op === 'material' || cmd.op === 'finish') return '依材質重算';
    return null;
  };
  // U3: find nearest valid alternative position for blocked move commands
  const findAlt = item => {
    if (item.cmd?.op !== 'move') return null;
    const offsets = [[0.3,0],[-0.3,0],[0,0.3],[0,-0.3],[0.42,0.42],[-0.42,0.42],[0.42,-0.42],[-0.42,-0.42]];
    for (const [dx, dz] of offsets) {
      const tryCmd = {...item.cmd, x:(item.cmd.x ?? 0) + dx, z:(item.cmd.z ?? 0) + dz};
      if (validateEdit(room, tryCmd).ok) return {cmd:tryCmd, dist:Math.round(Math.hypot(dx, dz) * 100)};
    }
    return null;
  };
  // Build item rows: ok items get checkboxes; U3b: blocked items get warning row without checkbox
  const itemsList = el('ul', {class:'rows'},
    plan.items.map((item, index) => {
      if (!item.ok) {
        const alt = findAlt(item);
        return el('li', {class:'blocked'},
          el('div', {class:'ai-blocked-row'},
            el('span', {class:'ai-blocked-label'}, item.label),
            el('small', {class:'ai-blocked'}, '放不下：' + item.reason),
            alt
              ? button('改放到旁邊 ' + alt.dist + ' 公分處', () => {
                  draft.aiPlan.items[index] = {...item, cmd:alt.cmd, ok:true, pick:true, reason:'', warnings:[], label:describeEdit(alt.cmd, room)};
                  if (editScene?.api) syncEditScene(editScene.room);
                  render(false);
                }, null, 'pill-btn secondary')
              : button('手動拖曳', () => {
                  if (item.cmd?.target) { draft.editItem = item.cmd.target; draft.panelTab = '選中'; }
                  draft.aiPlan = null;
                  render(false);
                }, null, 'pill-btn secondary')));
      }
      const delta = cmdPriceDelta(item.cmd);
      return el('li', {},
        el('label', {class:'ai-pick'},
          el('input', {type:'checkbox', ...(item.pick ? {checked:''} : {}),
            onchange:event => {
              draft.aiPlan.items[index].pick = event.target.checked;
              if (editScene?.api) syncEditScene(editScene.room);
              render(false);
            }}),
          el('span', {class:'ai-pick-body'},
            el('span', {class:'ai-pick-label'},
              item.via && el('small', {class:'via-tag via-' + item.via}, {model:'模型', both:'規則＋模型', rule:'規則'}[item.via] ?? '規則'),
              ' ', item.label),
            delta && el('small', {class:'ai-price'}, delta),
            item.warnings.length > 0 && el('small', {}, item.warnings.join(' ')))));
    }));
  // U10: for unrecognized parts, show rewrite suggestions instead of just the error
  // AD-032: for each part it did not understand, teach a way to say it (only sentences the rules really understand)
  // and, when the part is about colour or material, a shortcut to the same choice in the panel.
  const unknownSection = plan.unknown.length > 0 && el('div', {class:'ai-unknown'},
    el('small', {}, '沒聽懂的部分：'),
    el('ul', {}, plan.unknown.map(part => {
      const teach = aiTeach(part.text, room);
      return el('li', {class:'ai-unknown-item'},
        el('span', {}, '「' + part.text + '」'),
        el('small', {class:'ai-blocked'}, part.reason),
        teach.suggestions.length > 0 && el('div', {class:'ai-unknown-suggestions'},
          el('small', {}, '可以這樣說：'),
          teach.suggestions.map(sug => button(sug, () => {
            const input = screen.querySelector('.edit-form input');
            if (input) { input.value = sug; setAiText(sug); input.focus(); }
          }, null, 'pill-btn secondary'))),
        teach.shortcut && button('到「選中 → 換材質」挑' + teach.shortcut.label + '的材質', () => {
          draft.editItem = teach.shortcut.key;
          draft.panelTab = '選中';
          draft.editTab = '換材質';
          draft.pieceActive = true;
          draft.aiPlan = null;
          editScrolled = '';
          render(false);
          screen.querySelector('.swatch-grid button, .material-section button')?.focus({preventScroll:false});
        }, null, 'pill-btn ai-shortcut'));
    })),
    el('small', {class:'ai-can-do'}, '目前聽得懂：移動、旋轉、換款、換材質或顏色、拿掉、加一樣東西、換風格。'));
  // U4: projected quote range for the picked items (numeric deltas only; material swaps are re-estimated on apply)
  const numericDelta = cmd => {
    if (!cmd) return null;
    if (cmd.op === 'move' || cmd.op === 'rotate') return [0, 0];
    if (cmd.op === 'add') return ADDABLE[cmd.item]?.delta ?? [0, 0];
    if (cmd.op === 'remove') { const cut = pieces[cmd.target]?.cut; return cut ? [-Math.max(...cut), -Math.min(...cut)] : [0, 0]; }
    if (cmd.op === 'swap') return pieces[cmd.target]?.variants?.[cmd.variant]?.delta ?? [0, 0];
    return null;   // style / material: not summable here
  };
  const pickedItems = plan.items.filter(entry => entry.pick && entry.ok);
  const pickedDeltas = pickedItems.map(entry => numericDelta(entry.cmd));
  const baseQuote = sumCosts(currentCosts());
  const projected = pickedDeltas.reduce((total, delta) => delta ? [total[0] + delta[0], total[1] + delta[1]] : total, [...baseQuote]);
  const hasMaterialChange = pickedItems.some(entry => ['style', 'material', 'finish'].includes(entry.cmd?.op));
  const round1 = value => Math.round(value * 10) / 10;
  const quoteLine = pickCount > 0 && el('small', {class:'ai-quote-line'},
    '勾選後報價約 ' + price([round1(projected[0]), round1(projected[1])]) + '・示意' + (hasMaterialChange ? '（材質改變另計）' : ''));
  // U2: apply button shows dynamic count; with nothing to apply there is no apply button at all (AD-032)
  const applyLabel = `套用 ${pickCount} 項`;
  const preview = el('div', {class:'ai-preview', role:'group', 'aria-label':'AI 提議的修改'},
    liveAnnounce,
    el('strong', {}, '「' + plan.text + '」'),
    el('small', {class:'ai-summary'}, countLine + fallbackNote),
    explanation,
    lastTargetBadge,
    itemsList,
    plan.conflicts?.length > 0 && el('div', {class:'ai-conflicts', role:'note'}, el('small', {}, '規則原本理解為：' + plan.conflicts.join('、') + '；和模型不同，已改用模型的理解。')),
    plan.choiceNotes?.length > 0 && el('div', {class:'ai-choices'}, plan.choiceNotes.map(note => el('small', {}, note))),
    unknownSection,
    quoteLine,
    actions(
      button('不要了', () => { draft.aiPlan = null; draft.aiText = ''; render(false); screen.querySelector('.edit-form input')?.focus({preventScroll:true}); }, null, 'secondary'),
      okCount > 0 && el('button', {type:'button', class:'primary', ...(pickCount === 0 ? {disabled:''} : {}), onclick:() => {
        draft.editMessage = applyAiPlan();
        render(false);
        screen.querySelector('.edit-message')?.focus({preventScroll:true});
      }}, applyLabel)));
  return stack(form, mode, speed, preview);
}
/** The AI preview summary: what can be applied, what is blocked, what was not understood. Never 0 next to N. */
function aiSummary(ok, blocked, unknown) {
  const parts = [ok > 0 ? `可以套用 ${ok} 項` : '這句還沒有可以直接套用的修改',
    blocked > 0 && `${blocked} 項放不下`, unknown > 0 && `${unknown} 段聽不懂`].filter(Boolean);
  return parts.join('，') + '。';
}
const MATERIAL_WORDS = /色|灰|白|黑|綠|藍|紅|黃|棕|咖啡|木|布|皮|絨|漆|石|材質|顏色|深一點|淺一點|暖|冷/;
/**
 * Ways to say a part the AI did not understand, about the pieces it names (or the room's first pieces when it names
 * none). Every suggestion is checked against the local rules, so a suggestion is always understood. When the part is
 * about colour or material and the piece has materials, the shortcut opens 選中 → 換材質 for it.
 */
function aiTeach(text, room) {
  const items = editableItems(room).filter(i => !i.removed);
  const named = items.filter(i => text.includes(i.label) || (i.key === 'wall' && text.includes('牆')) || (i.key === 'cabinet' && text.includes('櫃')));
  const aboutMaterial = MATERIAL_WORDS.test(text);
  const pool = named.length ? named : items.filter(i => i.piece && i.movable !== false).slice(0, 1).concat(items.filter(i => i.key === 'wall'));
  const guesses = [];
  for (const i of pool) {
    const options = i.materials.filter(m => m.id !== 'style');
    // a material whose name shares a colour/material character with the sentence, else the first one
    const near = options.find(m => [...m.name].some(ch => MATERIAL_WORDS.test(ch) && text.includes(ch))) ?? options[0];
    const material = near && `${i.label}換${near.name}`;
    const moves = i.piece ? [`${i.label}往窗邊移 50 公分`, `${i.label}轉 90 度`] : [];
    guesses.push(...(aboutMaterial ? [material, ...moves] : [...moves, material]));
  }
  if (!named.length) guesses.push('加一盞立燈');
  const suggestions = [...new Set(guesses.filter(Boolean))].filter(s => {
    try { const p = mockPlan(s, room); return p.commands.length > 0 && !p.unknown.length; } catch { return false; }
  }).slice(0, 3);
  const target = aboutMaterial && (named.find(i => i.materials.length > 0));
  return {suggestions, shortcut:target ? {key:target.key, label:target.label} : null};
}

// ===== EDIT PAGE (phase 2): style-first panel, direct manipulation in 3D, same commands =====
// 「說一句」 is the panel with nothing chosen (C3): the say box and what was changed. The other tabs are the rest of the editor.
const PANEL_TABS = ['說一句', '風格', '物件', '選中', '檢查'];
let editScrolled = '';   // the 「選中」 section last scrolled to (piece|section), so a re-render does not jump again
const roomStyleName = (space = activeSpace()) => roomEdits(space).style?.name ?? STARTER_STYLES[draft.style] ?? '無印日式';
/** The style as the homeowner knows it: the look they chose (靜謐橡木…) until they apply a style of the library in the editor. */
const roomStyleLabel = (space = activeSpace()) => roomEdits(space).style?.name ?? looks[draft.style] ?? roomStyleName(space);
const lib = () => catalogue ?? null;
let libraryData = editorCatalogue ? {...editorCatalogue.library, atlasUrl:new URL(editorCatalogue.library.atlas, LIBRARY_DATA).href} : null;
if (catalogue) {
  setCatalog(catalogue, libraryData?.items ?? {});
  if (!libraryData) loadLibraryData().then(data => {
    if (!data) return;
    libraryData = data;
    setCatalog(catalogue, data.items ?? {});
    const picker = document.querySelector('.add-sheet[open]');
    if (picker) picker.dispatchEvent(new Event('catalogready'));
    else if (location.hash.startsWith('#edit') && document.querySelector('.library-grid')) render(false);
  });
}
const textureBase = new URL('./style-studio/prototype/textures/', location.href).href;
const libraryMaterials = (space = activeSpace()) => lib() ? materialSpecs(lib(), roomEdits(space), textureBase) : {};
const findingsFor = (space = activeSpace()) => {
  const room = editRoom(space);
  const geometry = roomLayout(room);
  const costs = sumCosts(currentCosts(space));
  const target = onDraft(space) ? draft : space;
  const saved = target.edits;
  target.edits = emptyRoomState();
  const baseline = sumCosts(currentCosts(space));
  target.edits = saved;
  const style = roomStyleName(space);
  const expensive = lib() ? Object.entries(effectiveMaterials(lib(), {...roomEdits(space), style:{name:style}}))
    .filter(([, id]) => material(lib(), id)?.tier === 3)
    .flatMap(([t]) => alternatives(lib(), roomEdits(space), style, t, 3).filter(a => a.tier < 3).slice(0, 1)
      .map(a => ({command:{...a.command, target:t.startsWith('wall:') ? 'wall:all' : t}}))) : [];
  return evaluate(geometry, {costs, baseline, expensive, space:room.space, aisle:aisleWidth(geometry, room.openKitchen),
    unitFloor:draft.floor, openKitchen:room.openKitchen, shape:room.shape, facing:draft.facing == null ? null : draft.facing + '°',
    on:{fengshui:draft.fengOn}});
};
function showToast(message, undoable = true) {
  draft.toast = {message, undoable, at:Date.now()};
}
/** Go to step n of the edit history (0 = the system layout), back with undo or forward with redo. */
function jumpToStep(n) {
  while ((draft.history?.length ?? 0) > n && undoEdit()) {}
  while ((draft.history?.length ?? 0) < n && (draft.future?.length ?? 0) && undoEdit(true)) {}
  return n === 0 ? '已回到系統配置（可以再按重做拿回來）。' : '已跳回第 ' + n + ' 步：' + (draft.history.at(-1)?.label ?? '') + '。';
}
const jumpTo = index => jumpToStep(index + 1);
/** 「剛剛」「3 分鐘前」「14:05」 for a history entry. */
const whenText = at => {
  if (!at) return '';
  const s = Math.round((Date.now() - at) / 1000);
  if (s < 45) return '剛剛';
  if (s < 3600) return Math.round(s / 60) + ' 分鐘前';
  const d = new Date(at);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
};
function duplicateSelected(space = activeSpace()) {
  const key = draft.editItem;
  const edits = roomEdits(space);
  if (key?.startsWith('added:')) {
    const piece = edits.added.find(entry => 'added:' + entry.id === key);
    return runCommand({op:'add', item:piece.item, ...(piece.tint ? {tint:piece.tint} : {})});
  }
  if (key?.startsWith('own:')) {
    const piece = edits.own.find(entry => 'own:' + entry.id === key);
    return runCommand({op:'own', w:piece.w, d:piece.d, h:piece.h, ...(piece.label ? {label:piece.label} : {})});
  }
  return {ok:false, message:'目前只能複製加進來的物件和自備家具。'};
}
// Shortcuts on the edit page: ⌘/Ctrl+Z undo, ⌘/Ctrl+Shift+Z redo, ⌘/Ctrl+D duplicate. Not while typing.
document.addEventListener('keydown', event => {
  if (!location.hash.startsWith('#edit') || !(event.metaKey || event.ctrlKey)) return;
  if (event.target.closest?.('input, textarea, select, [contenteditable]')) return;
  if (document.querySelector('dialog[open]')) return;   // not behind an open panel (修改空間 keeps its own undo: 取消)
  const key = event.key.toLowerCase();
  if (key !== 'z' && key !== 'd') return;
  event.preventDefault();
  if (key === 'd') { const result = duplicateSelected(); draft.editMessage = result.message; if (result.ok) showToast(result.message); }
  else draft.editMessage = undoEdit(event.shiftKey) || (event.shiftKey ? '沒有可以重做的。' : '沒有可以復原的。');
  render(false);
});
/**
 * Keep the floating tools above the selected piece while the camera moves (one locate per frame, only while mounted).
 * Near an edge, under the top bar, or when the piece cannot be located, they stay docked at the bottom centre.
 */
function followPiece(node, key) {
  const step = () => {
    if (!node.isConnected) return;
    const stage = node.closest('.edit-stage'), at = editScene?.api?.locate?.(key);
    if (stage && at && Number.isFinite(at.x)) {
      const r = stage.getBoundingClientRect(), bar = stage.querySelector('.edit-topbar')?.getBoundingClientRect();
      const w = node.offsetWidth, h = node.offsetHeight;
      const left = at.x - r.left, top = at.y - r.top - h - 28;
      // On a narrow stage (phones) the tools always dock along the bottom, full width, so no button is cut off (AD-001).
      const fits = r.width >= 600 && left - w / 2 > 8 && left + w / 2 < r.width - 8 && top > (bar ? bar.bottom - r.top + 8 : 8) && top + h < r.height - 72;
      node.classList.toggle('docked', !fits);
      node.style.left = fits ? left + 'px' : '';
      node.style.top = fits ? top + 'px' : '';
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
// A click or tap outside the context menu closes it. The node is removed directly (no re-render), so a press on the
// 3D view still reaches the view, and a right click there can open the next menu.
document.addEventListener('pointerdown', event => {
  if (draft.moreOpen && !event.target.closest?.('.more-wrap')) {
    draft.moreOpen = false; draft.confirmReset = false;
    document.querySelector('.more-menu')?.remove();
    document.querySelector('.more-btn')?.setAttribute('aria-expanded', 'false');
  }
  if (draft.historyOpen && !event.target.closest?.('.history-pop, .history-toggle')) {
    draft.historyOpen = false;
    document.querySelector('.history-pop')?.remove();
    document.querySelector('.history-toggle')?.setAttribute('aria-expanded', 'false');
  }
  if (!draft.menu || event.target.closest?.('.ctx-menu')) return;
  draft.menu = null;
  document.querySelector('.ctx-menu')?.remove();
}, true);
// Escape closes the history list wherever the focus is.
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && draft.moreOpen) {
    draft.moreOpen = false; draft.confirmReset = false;
    document.querySelector('.more-menu')?.remove();
    const btn = document.querySelector('.more-btn');
    btn?.setAttribute('aria-expanded', 'false');
    btn?.focus();
    return;
  }
  if (event.key !== 'Escape' || !draft.historyOpen) return;
  draft.historyOpen = false;
  document.querySelector('.history-pop')?.remove();
  const toggle = document.querySelector('.history-toggle');
  toggle?.setAttribute('aria-expanded', 'false');
  toggle?.focus();
});
// U9: Escape closes the AI panel and clears any preview
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  if (!draft.aiPlan && !draft.aiOpen && !draft.aiLoading) return;
  if (event.target.closest?.('.ai-dock') || document.activeElement?.closest?.('.ai-dock')) {
    event.stopPropagation();
    draft.aiPlan = null;
    draft.aiText = '';
    draft.aiApplied = null;
    draft.aiOpen = false;
    if (draft.aiLoading) cancelAiRequest();
    render(false);
    screen.querySelector('.ai-fab')?.focus({preventScroll:true});
  }
});

function editPage() {
  const space = activeSpace();
  if (!space) setRoom(0);
  syncV2Room(space);
  const room = editRoom(space);
  const living = livingTarget(space);
  const edits = roomEdits(space);
  const v2 = editsTarget(space).edits?.v === 2;
  const style = roomStyleName(space);
  const styleLabel = roomStyleLabel(space);
  const items = editableItems(room);
  const surfaces = lib() ? SURFACES.filter(t => !t.startsWith('cabinet:') || !roomLayout(room).layout.noCabinet || ['廚房','衛浴'].includes(room.space))
    .map(key => ({key, label:SURFACE_NAMES[key], surface:true, piece:null, finish:true, variants:[], materials:[], movable:false, removable:false})) : [];
  const range = values => values[0] === values[1] ? values[0] + ' 萬' : price(values);
  const signed = values => (values[0] + values[1] >= 0 ? '＋' : '－') + range(values.map(Math.abs)) + '・示意';
  const all = [...items, ...surfaces];
  const item = all.find(entry => entry.key === draft.editItem) ?? items.find(entry => !entry.finish && entry.piece) ?? items[0];
  draft.editItem = item.key;
  if (!PANEL_TABS.includes(draft.panelTab)) draft.panelTab = PANEL_TABS[0];
  const locked = edits.locked.includes(item.key), hidden = edits.hidden.includes(item.key);
  const legacy = legacyPiece(space, item.key);
  // AD-040: 換一款 lists other shapes only. The living room's sofa and chair have one shape each: their two "variants" are
  // the fabrics' photo colourways, which 換材質 lists. A sofa or chair with no other shape still has the 換一款 section,
  // saying so, with the way to the library (and back from a trial product to the room's own piece).
  const shapesOf = entry => legacyPiece(space, entry.key) ? [] : entry.variants ?? [];
  const oneShape = entry => ['sofa', 'chair'].includes(entry.key) && shapesOf(entry).length <= 1 && !entry.own && !entry.key.includes(':');
  const shapes = shapesOf(item);
  const swapSection = entry => oneShape(entry) && ['sofa', 'chair'].includes(entry.key) && living && entry.piece && !entry.removed ? '換一件' : '換一款';
  const removed = item.removed;
  const variantNow = legacy ? Number(itemChanged(item.key)) : edits.variants[item.key] ?? 0;
  // A trial catalogue product on this piece takes the place of every illustrative variant.
  const productNow = (edits.curatedItems ?? []).some(row => row.slotId === item.key);
  const materialNow = legacy ? item.materials[Number(itemChanged(item.key))]?.id : edits.materials[item.key] ?? item.materials[0]?.id;
  const rerender = selector => {
    render(false);
    if (selector) screen.querySelector(selector)?.focus({preventScroll:true});
  };
  const run = (cmd, selector, source = 'user') => {
    const result = runCommand(cmd, {source});
    draft.editMessage = result.message;
    if (result.ok) {
      showToast(result.message);
      if (lib() && cmd.op === 'material') draft.prefs = learnFromCommand(lib(), window.HB_RECO, draft.prefs, cmd);
    }
    rerender(selector);
    return result;
  };
  const pick = (key, tab = '選中') => { draft.editItem = key; draft.panelTab = tab; draft.editTab = ''; draft.menu = null; draft.editMessage = ''; draft.pieceActive = true; editScrolled = ''; };
  const baseVariant = key => (key === 'sofa' && draft.style === 1) || (key === 'chair' && draft.style === 2) ? 1 : 0;
  // Move the live controls into the top layer so catalogue updates and selection
  // keep using the same handlers. A successful edit redraws the room and closes it.
  function openSwapSheet(section = '換一款', selected = item) {
    pick(selected.key);
    draft.editTab = section;
    rerender();
    const choices = screen.querySelector('.edit-section[data-section="' + section + '"]');
    if (!choices) return;
    const sections = [['換一款','款式'], ['換一件','整件商品']]
      .filter(([key]) => screen.querySelector('.edit-section[data-section="' + key + '"]'));
    const anchor = document.createComment('swap options');
    choices.before(anchor);
    const sheet = el('dialog', {class:'swap-sheet', 'aria-label':selected.label + '換款'},
      el('header', {}, el('h2', {}, selected.label), button('完成', () => sheet.close(), null, 'pill-btn')),
      sections.length > 1 && el('div', {class:'actions', role:'group', 'aria-label':'換款選項'},
        sections.map(([key, label]) => button(label, () => {
          if (key !== section) openSwapSheet(key, selected);
        }, key === section, 'pill-btn'))),
      choices);
    screen.querySelector('.edit-panel').append(sheet);
    sheet.addEventListener('close', () => {
      anchor.replaceWith(choices);
      sheet.remove();
      screen.querySelector('.float-tools .swap-trigger, .piece-back')?.focus({preventScroll:true});
    }, {once:true});
    sheet.showModal();
    sheet.scrollTop = 0;
  }
  const variantPhoto = (key, variant) => {
    const sofa = key === 'sofa' ? Boolean(variant) : itemChanged('sofa');
    const chair = key === 'chair' ? Boolean(variant) : itemChanged('chair');
    const parts = [sofa && 'sofa', chair && 'chair'].filter(Boolean).join('-');
    return (parts && hqLivingVariants[parts]) || photo;
  };
  const findings = findingsFor(space);

  /* ---------------- stage: top bar, view, floating tools, menu, toast, AI ---------------- */
  const views = [['3d','3D'], ['plan','平面'], ...(living ? [['photo','照片']] : [])];
  if (!views.some(([key]) => key === draft.editMode)) draft.editMode = '3d';
  const spot = (entry, left, top, tagLeft = false) => el('button', {
    type:'button', class:'edit-spot' + (tagLeft ? ' tag-left' : ''), 'aria-label':'選' + entry.label,
    'aria-pressed':String(draft.editItem === entry.key), style:`left:${left};top:${top}`,
    onclick:() => { pick(entry.key); draft.editTab = '換一款'; rerender('.edit-spot[aria-pressed="true"]'); },
  }, el('span', {class:'spot-tag', 'aria-hidden':'true'}, entry.label));
  const photoStage = () => el('div', {class:'edit-photo-layer'},
    el('img', {src:projectPhoto(), alt:'客廳・風格參考照片'}),
    ...[['sofa','47%','80%'], ['cabinet','13%','62%'], ['table','30%','86%'], ['chair','82%','65%', true]]
      .filter(([key]) => items.some(entry => entry.key === key)).map(([key, left, top, tagLeft]) => spot(items.find(entry => entry.key === key), left, top, tagLeft)),
    el('div', {class:'stage-pill'}, '參考照片：沙發、單椅的款式會換照片；位置與加減請看平面或 3D'));
  const visual = draft.editMode === '3d' ? editModelStage(room, roomLookBase())
    : draft.editMode === 'photo' ? photoStage() : arrangementStage(draft.pieceActive && item.piece ? item.key : null);
  const history = draft.history ?? [], future = draft.future ?? [];
  // One toolbar row: views · style · undo / redo (icons, what they do in the tooltip) · 紀錄 · checks · ⋯.
  const nextUndo = history.length ? '復原：' + history.at(-1).label : '沒有可以復原的';
  const nextRedo = future.length ? '重做：' + future.at(-1).label : '沒有可以重做的';
  const iconBtn = (icon, label, tip, act, cls = '') => el('button', {type:'button', class:'icon-btn ' + cls, 'aria-label':label, title:tip, onclick:act}, icon);
  const undoBar = el('div', {class:'edit-history undo-bar', role:'group', 'aria-label':'復原與重做'},
    iconBtn(IC.undo(), '復原上一步', nextUndo + '（⌘/Ctrl+Z）', () => { draft.editMessage = undoEdit(); rerender('.undo-bar button'); }),
    iconBtn(IC.redo(), '重做', nextRedo + '（⌘/Ctrl+Shift+Z）', () => { draft.editMessage = undoEdit(true); rerender('.undo-bar button'); }),
    (history.length + future.length) > 0 && el('button', {type:'button', class:'history-toggle', 'aria-expanded':String(Boolean(draft.historyOpen)),
      'aria-controls':'history-pop', title:'修改紀錄', onclick:() => { draft.historyOpen = !draft.historyOpen; draft.moreOpen = false; rerender('.history-toggle'); }},
      IC.list(), '紀錄 ', el('span', {class:'history-count'}, history.length + (future.length ? '／' + (history.length + future.length) : ''))));
  const [undoButton, redoButton] = undoBar.querySelectorAll('button');
  if (!history.length) undoButton.disabled = true;
  if (!future.length) redoButton.disabled = true;
  const compList = complianceFindings();
  const fengList = fengFindings();
  const compLabel = findingBadgeLabel('法規', compList, 'c:');
  const fengLabel = draft.fengOn ? findingBadgeLabel('風水', fengList, 'f:') : '風水 未納入';
  // Fit to what the homeowner liked (reco.js); no number until there is something to go on.
  const prefFit = lib() && window.HB_RECO ? preferenceFit(lib(), window.HB_RECO, draft.prefs, edits, style) : null;
  const fitText = prefFit == null ? '多按幾次喜歡，推薦會更準' : '和你的偏好符合 ' + prefFit + '%';
  // One light for 法規 + 風水: what needs doing; it opens the 「檢查」 tab.
  const openCount = openFindings(compList, 'c:') + (draft.fengOn ? openFindings(fengList, 'f:') : 0);
  const missingCount = compList.filter(f => f.status === '待補資料').length + (draft.fengOn ? fengList.filter(f => f.status === '待補資料').length : 0);
  const checkText = openCount ? openCount + ' 項要處理' : missingCount ? missingCount + ' 項待補' : '檢查都沒問題';
  // #92: two named entries, 法規 (消防 and 建築法規) and 風水, each opening its own part of the 「檢查」 tab.
  const toCheck = key => {
    // A phone's edit panel is a short strip: the entry opens the full detail page on its most pressing finding.
    if (phone()) {
      const groups = assessmentGroups().filter(group => key === 'feng' ? group.key === 'feng' : group.key !== 'feng');
      const target = groups.filter(group => group.finding).sort((a, b) => ASSESS_RANK[a.state] - ASSESS_RANK[b.state])[0] ?? groups[0];
      if (target.finding) findingTarget = draft.reviewFollow = target.prefix + target.finding.id;
      go(target.page);
      return;
    }
    draft.panelTab = '檢查';
    render(false);
    const row = screen.querySelector('#check-' + key);
    row?.scrollIntoView({block:'nearest'});
    row?.focus({preventScroll:true});
  };
  const assessButton = (name, findings, prefix, key, off) => {
    const open = off ? 0 : openFindings(findings, prefix);
    const missing = off ? 0 : findings.filter(item => item.status === '待補資料').length;
    const review = off ? 0 : findings.filter(item => item.status === '待覆核').length;
    const state = off ? 'off' : open ? 'open' : missing ? 'missing' : review ? 'review' : 'clear';
    const short = off ? '關閉' : open ? open + ' 要處理' : missing ? missing + ' 待補資料' : review ? review + ' 待覆核' : '未見提醒';
    return el('button', {type:'button', class:'assess-btn', 'data-state':state, 'aria-label':name + '：' + (off ? '已關閉，這一版不看' : short) + '，看' + name + '評估',
      title:off ? name + ' 已關閉' : (prefix === 'c:' ? compLabel : fengLabel), onclick:() => toCheck(key)},
      el('span', {class:'assess-btn-name'}, name), name.includes('／') && el('span', {class:'assess-btn-short', 'aria-hidden':'true'}, '消防／法規'),
      el('span', {class:'assess-btn-state'}, short));
  };
  const checkLight = el('div', {class:'assess-entries', role:'group', 'aria-label':'空間評估：' + checkText},
    assessButton('消防／建築法規', compList, 'c:', 'fire', false),
    assessButton('風水', fengList, 'f:', 'feng', !draft.fengOn));
  // ⋯ : less frequent actions; 全部重設 last, in red, still confirmed.
  const moreItems = [
    space && el('button', {type:'button', role:'menuitem', class:'ctx-item ctx-edit-space', 'aria-haspopup':'dialog',
      onclick:() => {
        // Close the ⋯ menu the way its outside click does, so it is not left open behind or after the panel.
        draft.moreOpen = false; draft.confirmReset = false;
        document.querySelector('.more-menu')?.remove();
        document.querySelector('.more-btn')?.setAttribute('aria-expanded', 'false');
        openSpaceEditor(() => render(false));
      }},
      el('span', {class:'ctx-icon'}, IC.ruler()), el('span', {class:'ctx-label'}, '修改空間')),
    el('div', {class:'ctx-group', role:'group'},
      draft.confirmReset
        ? el('div', {class:'reset-confirm', role:'alert'}, el('small', {}, '確定全部回到系統配置？可以再按復原拿回來。' + (roomEdits().locked.length
            ? '鎖定的 ' + roomEdits().locked.length + ' 件會維持原樣；要一起重設，請先在「物件」清單解除鎖定。' : '')),
            button('確定全部重設', () => { draft.moreOpen = false; draft.editMessage = runCommand({op:'reset', scope:'room'}).message; rerender('.undo-bar button'); }, null, 'danger-btn'),
            button('取消', () => { draft.confirmReset = false; rerender('.more-btn'); }, null, 'secondary'))
        : el('button', {type:'button', role:'menuitem', class:'ctx-item danger', onclick:() => { draft.confirmReset = true; rerender('.reset-confirm button'); }},
            el('span', {class:'ctx-icon'}, IC.trash()), el('span', {class:'ctx-label'}, '全部重設'))),
  ];
  const more = el('div', {class:'more-wrap'},
    el('button', {type:'button', class:'icon-btn more-btn', 'aria-label':'更多', title:'更多', 'aria-haspopup':'menu', 'aria-expanded':String(Boolean(draft.moreOpen)),
      onclick:() => { draft.moreOpen = !draft.moreOpen; draft.historyOpen = false; if (!draft.moreOpen) draft.confirmReset = false; rerender('.more-btn'); }}, IC.more()),
    draft.moreOpen && el('div', {class:'ctx-menu more-menu', role:'menu', 'aria-label':'更多'}, ...moreItems.filter(Boolean)));
  const topBar = el('div', {class:'edit-topbar'},
    el('div', {class:'segmented edit-views', role:'group', 'aria-label':'編輯畫面'},
      views.map(([key, name]) => button(name, refresh(() => { draft.editMode = key; }), draft.editMode === key, 'seg-btn'))),
    lib() && el('span', {class:'style-badge', title:fitText}, el('small', {}, '風格'), el('strong', {}, styleLabel)),
    undoBar, el('span', {class:'topbar-spacer'}), checkLight, more);
  const replace = room.edits.v === 2 ? [] : needsReplacing(room);
  // D8 (a): a v2 room keeps every position on a new room size; pieces more than half outside wait for the owner.
  const outside = room.edits.v === 2 && draft.roomOutside?.space === (space ? spaceKey(space) : null) ? draft.roomOutside.pieces : [];
  // Floating tools above the selected piece (projected from 3D); docked at the bottom centre near an edge, in plan view,
  // or when the piece cannot be located. Named, so it is clear what they act on. Hidden while nothing is selected.
  const floating = draft.pieceActive && item.piece && !item.surface && !locked && el('div', {class:'float-tools docked', role:'toolbar', 'aria-label':'選中物件的工具：' + item.label},
    el('strong', {class:'float-name'}, item.label),
    item.movable && button('轉 90°', () => run({op:'rotate', target:item.key, ry:(item.piece.turn ?? 0) + Math.PI / 2}, '.float-tools button'), null, 'pill-btn'),
    (shapes.length > 1 || oneShape(item)) && button('換款', () => phone() ? openSwapSheet(swapSection(item))
      : shapes.length > 1 ? run({op:'swap', target:item.key, variant:(variantNow + 1) % shapes.length}, '.float-tools button')
      : (pick(item.key), draft.editTab = '換一款', rerender('.edit-section[data-section="換一款"] button, .edit-section[data-section="換一款"] a')), null, 'pill-btn swap-trigger'),
    (item.key.startsWith('added:') || item.key.startsWith('own:')) && button('複製', () => { const r = duplicateSelected(space); draft.editMessage = r.message; if (r.ok) showToast(r.message); rerender('.float-tools button'); }, null, 'pill-btn'),
    button('更多…', () => { draft.menu = {target:item.key}; rerender('.ctx-menu [role=menuitem]'); }, null, 'pill-btn'),
    item.removable && el('button', {type:'button', class:'pill-btn float-remove', 'aria-label':'拿掉這件', title:'拿掉這件',
      onclick:() => run({op:'remove', target:item.key}, '.edit-views button')}, IC.trash()));
  if (floating && draft.editMode === '3d') followPiece(floating, item.key);
  const toast = draft.toast && Date.now() - draft.toast.at < 6000 && el('div', {class:'edit-toast', role:'status'},
    el('span', {}, draft.toast.message.split(' ')[0]),
    draft.toast.undoable && button('復原這一步', () => { draft.toast = null; draft.editMessage = undoEdit(); rerender('.undo-bar button'); }, null, 'pill-btn'));
  if (toast) setTimeout(() => { if (toast.isConnected) { toast.remove(); draft.toast = null; } }, Math.max(0, 6000 - (Date.now() - draft.toast.at)));
  const showReviewAdoption = reviewAdoption?.project === projectId && reviewAdoption.space === space?.id && reviewAdoption.message === draft.editMessage;
  if (!showReviewAdoption) reviewAdoption = null;
  const stage = el('div', {class:'media edit-stage edit-stage-' + draft.editMode},
    topBar, showReviewAdoption && el('p', {class:'edit-message edit-review-status', role:'status', tabindex:'-1'}, draft.editMessage), visual,
    replace.length > 0 && el('div', {class:'edit-replace', role:'alert'}, '房間尺寸變了，這幾件需要重新擺：' + replace.join('、'),
      button('還原家具位置', () => run({op:'reset', scope:'positions'}, '.edit-views button'), null, 'secondary')),
    outside.length > 0 && el('div', {class:'edit-replace', role:'alert'}, '房間尺寸變了，這幾件有一半以上在房間外：' + outside.map(p => p.name).join('、'),
      button('全部拉回房間內', () => { draft.editMessage = resolveOutside(space, false); rerender('.edit-views button'); }, null, 'secondary'),
      outside.some(p => p.removable) && button('拿掉這幾件', () => { draft.editMessage = resolveOutside(space, true); rerender('.edit-views button'); }, null, 'secondary')),
    floating, contextMenu(), historyPopover(), toast,
    !phone() && editTools(),
    !phone() && draft.panelTab !== PANEL_TABS[0] && aiDock(styleLabel));
  // Give the mobile tools their own row so none of them cover a piece or a photo hotspot.
  if (phone()) stage.insertBefore(editTools(), visual);

  /* ---------------- C3 tools: 移動／加家具／上傳／拍照／手繪, and how far the chosen piece is from a wall ---------------- */
  function editTools() {
    const adding = draft.panelTab === '物件';
    const toOwn = start => () => { draft.ownStart = start; go('own'); };
    const piece = draft.pieceActive && item.movable && !item.surface ? item.piece : null;
    let gap = null;
    if (piece && room.w && room.d) {
      const box = furnitureBounds([piece]);
      gap = Math.max(0, Math.round(Math.min(box.minX + room.w / 2, room.w / 2 - box.maxX, box.minZ + room.d / 2, room.d / 2 - box.maxZ) * 100));
    }
    const coarse = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 || phone();
    return el('div', {class:'room-edit-tools edit-tools'},
      el('div', {class:'edit-tool-row', role:'toolbar', 'aria-label':'編輯工具'},
        button('移動', () => { draft.panelTab = PANEL_TABS[0]; draft.addOpen = false; rerender('.edit-tool-row button'); }, !adding, 'pill-btn'),
        button('加家具', event => { if (phone()) return openAddSheet(event.currentTarget); draft.panelTab = '物件'; draft.addOpen = true; rerender('.add-drawer summary'); }, adding, 'pill-btn'),
        button('上傳', toOwn('photo'), null, 'pill-btn'),
        button('拍照', toOwn('camera'), null, 'pill-btn'),
        button('手繪', toOwn('sketch'), null, 'pill-btn')),
      el('div', {class:'edit-tool-notes'},
        el('small', {class:'edit-tool-hint', role:'status'}, (coarse ? '按住拖曳' : '拖曳移動') + (gap == null ? '' : '・' + item.label + '離牆 ' + gap + ' 公分')),
        // The quote as it is after every change, in view while editing (the rows behind it are under 「看報價」).
        el('small', {class:'edit-tool-quote'}, '改完的報價', el('strong', {}, estimate()))));
  }

  /* ---------------- edit history (from the 「紀錄」 button in the undo bar) ---------------- */
  // Newest first. The current step is marked; undone steps stay listed (greyed) so you can go forward to them.
  // Clicking any row jumps there; 「系統配置」 at the bottom is the starting point.
  function historyPopover() {
    if (!draft.historyOpen) return null;
    const all = [...history, ...[...future].reverse()];
    const now = history.length;
    const close = () => { draft.historyOpen = false; };
    const row = (n, label, extra = {}) => el('li', {class:'history-row' + (n === now ? ' current' : n > now ? ' undone' : '')},
      el('button', {type:'button', class:'history-jump', 'aria-current':n === now ? 'step' : null,
        'aria-label':(n === now ? '目前：' : n > now ? '重做到第 ' + n + ' 步：' : n === 0 ? '回到系統配置' : '回到第 ' + n + ' 步：') + label,
        disabled:n === now ? '' : null,
        onclick:() => { draft.editMessage = jumpToStep(n); rerender('.history-pop [aria-current=step]'); }},
        el('span', {class:'history-n'}, n === 0 ? '●' : String(n)),
        el('span', {class:'history-label'}, extra.who ? el('small', {class:'who ' + (extra.who === 'AI' ? 'ai' : 'you')}, extra.who) : null, label),
        el('small', {class:'history-meta'}, n === now ? '目前' : n > now ? '已復原' : extra.when ?? '')));
    const node = el('div', {class:'history-pop' + (phone() ? ' sheet' : ''), id:'history-pop', role:'dialog', 'aria-label':'修改紀錄',
      onkeydown:event => { if (event.key === 'Escape') { close(); rerender('.history-toggle'); } }},
      el('div', {class:'history-pop-head'},
        el('div', {}, el('strong', {}, '修改紀錄'), el('small', {}, '第 ' + now + ' 步／共 ' + all.length + ' 步・點一列就回到那時候')),
        el('button', {type:'button', class:'ctx-close', 'aria-label':'關閉紀錄', onclick:() => { close(); rerender('.history-toggle'); }}, IC.close())),
      el('ol', {class:'history-list', reversed:''},
        all.map((entry, i) => row(i + 1, entry.label, {who:entry.source === 'ai' ? 'AI' : '你', when:whenText(entry.at)})).reverse(),
        row(0, '系統配置（開始）')));
    return node;
  }
  /** The quote, folded until the homeowner asks for it: the range and what changed it. */
  function quoteFold() {
    const rows = editedRows(space, room, edits, range).filter(r => r.cost && !/^未加價$/.test(r.cost));
    return el('details', {class:'quote-fold', ...(draft.quoteOpen ? {open:''} : {}), ontoggle:event => { draft.quoteOpen = event.target.open; }},
      el('summary', {}, '看報價', el('small', {}, '示意')),
      el('div', {class:'stage-quote', role:'status', 'aria-label':'改完的報價'},
        el('small', {}, '改完的報價・示意'),
        el('strong', {}, estimate())),
      rows.length ? el('ul', {class:'quote-rows', 'aria-label':'影響報價的修改'}, rows.map(r => el('li', {}, el('span', {}, r.name), el('span', {}, r.cost))))
        : el('small', {}, '還沒有影響報價的修改。'));
  }

  /* ---------------- context menu (right click / long press / Shift+F10 from the 3D view) ---------------- */
  // Layout: a header (name, size, current material, × close), quick colours with the current one ringed and the hovered
  // name shown, then actions in groups (change it / place it / its state) with icons and shortcut hints, and 拿掉 last.
  // It stays inside the window, closes on Escape or a click outside, and arrow keys move between items.
  function contextMenu() {
    const menu = draft.menu;
    if (!menu) return null;
    const target = all.find(entry => entry.key === menu.target);
    if (!target) return null;
    const isLocked = edits.locked.includes(target.key);
    const isHidden = edits.hidden.includes(target.key);
    const sheet = matchMedia('(max-width: 720px)').matches;
    const close = () => { draft.menu = null; editScene?.api?.clearPreview('material'); };
    const mi = (icon, label, act, {hint = '', danger = false} = {}) => el('button', {type:'button', role:'menuitem', class:'ctx-item' + (danger ? ' danger' : ''),
      onclick:() => { close(); act(); }}, el('span', {class:'ctx-icon'}, icon), el('span', {class:'ctx-label'}, label), hint && !sheet ? el('kbd', {}, hint) : null);
    const group = (...items) => { const list = items.filter(Boolean); return list.length ? el('div', {class:'ctx-group', role:'group'}, ...list) : null; };
    const options = target.surface || ['sofa','rug','lamp'].includes(target.key) && lib() ? surfaceOptions(lib(), target.key).slice(0, 13) : [];
    const current = lib() && effectiveMaterials(lib(), {...edits, style:{name:style}})[target.key];
    const now = lib() && material(lib(), current);
    const p = target.piece;
    const size = p ? Math.round((p.sx ?? 0) * 100) + ' × ' + Math.round((p.sz ?? 0) * 100) + ' 公分' + (p.h ? '・高 ' + Math.round(p.h * 100) : '') : null;
    const meta = [size, now && now.name, now && '$'.repeat(now.tier) + ' 示意'].filter(Boolean).join('・');
    const header = el('div', {class:'ctx-head'},
      el('div', {}, el('strong', {}, target.label), isLocked ? el('span', {class:'ctx-badge'}, IC.lock(12), '已鎖定') : null,
        meta ? el('small', {}, meta) : null),
      el('button', {type:'button', class:'ctx-close', 'aria-label':'關閉選單', onclick:() => { close(); rerender('.edit-views button'); }}, IC.close()));
    const targetFor = () => (draft.menuAllWalls && target.key.startsWith('wall:') ? 'wall:all' : target.key);
    const label = el('small', {class:'ctx-swatch-name', 'aria-live':'polite'}, now ? '目前：' + now.name : '滑過顏色先預覽');
    const preview = option => {
      editScene?.api?.previewMaterial(target.key, {n:option.name, c:option.color, ...(option.tex ? {tex:option.tex, rep:option.rep, url:textureBase + option.tex + '/'} : {})});
      label.textContent = option.name + '・' + '$'.repeat(option.tier ?? 1) + ' 示意';
    };
    const swatches = !isLocked && options.length > 0 && el('section', {class:'ctx-colors', 'aria-label':target.label + '的顏色與材質'},
      el('div', {class:'ctx-swatches', role:'group', 'aria-label':target.label + '的材質（滑過先預覽）'},
        options.map(option => el('button', {type:'button', role:'menuitemradio', class:'ctx-swatch', title:option.name, 'aria-label':option.name,
          'aria-checked':String(option.id === current), style:'background:' + option.color,
          onmouseenter:() => preview(option), onfocus:() => preview(option),
          onmouseleave:() => { editScene?.api?.clearPreview('material'); label.textContent = now ? '目前：' + now.name : '滑過顏色先預覽'; },
          onclick:() => { close(); run({op:'material', target:targetFor(), material:option.id}, '.edit-views button'); },
        }))),
      label,
      el('div', {class:'ctx-color-row'},
        target.key.startsWith('wall:') && el('label', {class:'ctx-allwalls'}, el('input', {type:'checkbox', ...(draft.menuAllWalls ? {checked:''} : {}),
          onchange:event => { draft.menuAllWalls = event.target.checked; }}), '套用到整間的牆'),
        el('label', {class:'ctx-color'}, el('input', {type:'color', value:'#d9cbb6', 'aria-label':'自訂' + target.label + '顏色',
          oninput:event => editScene?.api?.previewMaterial(target.key, event.target.value),
          onchange:event => { close(); run({op:'material', target:targetFor(), color:event.target.value}, '.edit-views button'); }}), '自訂顏色')));
    const groups = isLocked ? [
      group(mi(IC.unlock(), '解除鎖定', () => run({op:'lock', target:target.key, locked:false}, '.edit-views button'))),
    ] : [
      group(
        (shapesOf(target).length > 1 || oneShape(target)) && mi(IC.swap(), '換一款…', () => { if (phone()) return openSwapSheet(swapSection(target), target); pick(target.key); draft.editTab = '換一款'; rerender('.option-cards button'); }),
        RESIZE[target.key] && target.piece && mi(IC.resize(), '調整尺寸…', () => { pick(target.key); draft.editTab = '尺寸'; rerender('.size-row button'); }),
        (target.materials?.length > 0 || options.length > 0) && mi(IC.palette(), options.length ? '更多顏色與材質…' : '顏色與材質…', () => { pick(target.key); draft.editTab = '換材質'; rerender('.swatch-grid button'); })),
      group(
        target.movable && mi(IC.rotate(), '轉 90°', () => run({op:'rotate', target:target.key, ry:(target.piece?.turn ?? 0) + Math.PI / 2}, '.edit-views button'), {hint:'R'}),
        (target.key.startsWith('added:') || target.key.startsWith('own:')) && mi(IC.copy(), '複製', () => { draft.editItem = target.key; const r = duplicateSelected(space); draft.editMessage = r.message; rerender('.edit-message'); })),
      group(
        mi(IC.lock(18), '鎖定', () => run({op:'lock', target:target.key, locked:true}, '.edit-views button')),
        !target.surface && mi(isHidden ? IC.eye() : IC.eyeOff(), isHidden ? '顯示' : '隱藏', () => run({op:'hide', target:target.key, hidden:!isHidden}, '.edit-views button'))),
      target.removable && group(mi(IC.trash(), '拿掉', () => run({op:'remove', target:target.key}, '.edit-views button'), {hint:'Delete', danger:true})),
    ];
    const node = el('div', {class:'ctx-menu' + (sheet ? ' sheet' : ''), role:'menu', 'aria-label':target.label + '的選單',
      style:menu.x != null && !sheet ? `left:${menu.x}px;top:${menu.y}px` : '',
      onkeydown:event => {
        if (event.key === 'Escape') { close(); rerender('.edit-views button'); return; }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
        const list = [...node.querySelectorAll('[role^=menuitem]')];
        const at = list.indexOf(document.activeElement);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? list.length - 1 : (at + (event.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
        list[next]?.focus();
        event.preventDefault();
      }},
      sheet ? el('div', {class:'ctx-grabber', 'aria-hidden':'true'}) : null, header, swatches, ...groups.filter(Boolean));
    // Keep the menu inside the window: open up / left when there is no room below / right.
    if (!sheet && menu.x != null) requestAnimationFrame(() => {
      if (!node.isConnected) return;
      const r = node.getBoundingClientRect(), pad = 8;
      const left = Math.max(pad, Math.min(menu.x, innerWidth - r.width - pad));
      const top = menu.y + r.height > innerHeight - pad ? Math.max(pad, Math.min(menu.y - r.height, innerHeight - r.height - pad)) : menu.y;
      node.style.left = left + 'px'; node.style.top = top + 'px';
    });
    return node;
  }

  /* ---------------- panel tabs ---------------- */
  // AD-001: one 「正在編輯：床 ▾」 picker instead of two rows of chips; the full list stays in 「物件」 → 房間裡有什麼.
  const pickLabel = entry => entry.label + (entry.removed ? '（已拿掉）' : '') + (edits.locked.includes(entry.key) ? '（已鎖定）' : '') + (edits.hidden.includes(entry.key) ? '（隱藏）' : '');
  const pickOption = entry => el('option', {value:entry.key, ...(entry.key === item.key ? {selected:''} : {})}, pickLabel(entry));
  const picks = el('label', {class:'editing-pick'}, el('span', {}, '正在編輯'),
    el('select', {class:'editing-select', 'aria-label':'正在編輯', onchange:event => {
      const entry = items.find(e => e.key === event.target.value);
      pick(event.target.value);
      if (entry?.finish) draft.editTab = '換材質';
      rerender('.editing-select');
    }},
      el('optgroup', {label:'家具'}, items.filter(entry => !entry.finish).map(pickOption)),
      el('optgroup', {label:'裝潢'}, items.filter(entry => entry.finish).map(pickOption))));
  const tabBar = el('div', {class:'segmented panel-tabs', role:'tablist', 'aria-label':'編輯面板'},
    PANEL_TABS.map(name => el('button', {type:'button', role:'tab', class:'seg-btn', 'aria-selected':String(draft.panelTab === name),
      onclick:() => {
        draft.panelTab = name;
        render(false);
        screen.querySelector('.panel-tab-body')?.focus();
      }}, name)));
  const content = {說一句:sayTab, 風格:styleTab, 物件:objectTab, 選中:selectedTab, 檢查:checkTab}[draft.panelTab]();

  /** C3 with nothing chosen: say it, or point at something. No replacement of any piece is offered here. */
  function sayTab() {
    return stack(
      el('h2', {class:'say-title'}, '拖一下，或說一句'),
      aiDock(styleLabel, true, true),
      el('p', {class:'say-hint'}, '點畫面上任何一樣東西，就能換款、換材質'));
  }
  /** C3 「更多」: the three paid pages about this home. */
  function moreLinks() {
    return el('nav', {class:'edit-more', 'aria-label':'更多'},
      el('a', {href:href('feng'), class:'pill-btn'}, '詳細風水規劃'),
      el('a', {href:href('compliance'), class:'pill-btn'}, '法規細評'),
      el('a', {href:href('quiz'), class:'pill-btn'}, '生活測驗'));
  }

  function styleTab() {
    if (!lib()) return el('p', {class:'muted'}, '風格庫載入中。');
    const prefs = draft.prefs;
    const cards = window.HB_RECO ? recommendLooks(lib(), window.HB_RECO, prefs, edits, style, 4) : [];
    const mode = draft.styleMode ?? 'untouched';
    const looks = styleNames(lib());
    const previewLook = card => {
      if (!editScene?.api) return;
      const next = applyEdit(edits, card.commands[0]);
      editScene.api.previewLook(materialSpecs(lib(), next, textureBase));
    };
    const applyLook = card => run({...card.commands[0], mode}, '.style-cards button');
    const sliders = draft.sliders ?? {warmth:0, depth:0, era:null, shape:null};
    const tuned = tune(lib(), edits, style, sliders, {all:mode === 'all'});
    const clash = clashes(lib(), edits, style);
    const range = (label, key, left, right) => el('label', {class:'tune-range'}, el('span', {}, label),
      el('small', {}, left), el('input', {type:'range', min:'-1', max:'1', step:'1', value:String(sliders[key]), 'aria-label':label,
        onchange:event => { draft.sliders = {...sliders, [key]:Number(event.target.value)}; rerender('.tune-range input[aria-label="' + label + '"]'); }}), el('small', {}, right));
    const choice = (label, key, opts) => el('div', {class:'segmented tune-choice', role:'group', 'aria-label':label},
      opts.map(([value, name]) => button(name, () => { draft.sliders = {...sliders, [key]:sliders[key] === value ? null : value}; rerender('.tune-choice button'); }, sliders[key] === value, 'seg-btn')));
    // AD-050: whole-room operations only — cards, the style select right next to them, then the sliders.
    // The apply-mode toggle sits with the apply entries, and per-item suggestions live in the 選中 tab.
    return stack(
      el('div', {class:'style-head'}, el('strong', {}, roomStyleLabel(space) + (edits.style?.look ? '・' + edits.style.look : '')), el('small', {}, fitText)),
      el('div', {class:'tab-h-row'}, el('h3', {class:'tab-h'}, '推薦造型'), el('small', {}, phone() ? '點卡片套用' : '滑過先預覽，點卡片套用')),
      el('div', {class:'style-cards'}, cards.map(card => {
        const liked = draft.lookVotes?.[card.id];
        const vote = (up) => () => {
          draft.prefs = learn(window.HB_RECO, draft.prefs, lookItemsOf(card), up);
          draft.lookVotes = {...(draft.lookVotes ?? {}), [card.id]:up ? 'up' : 'down'};
          draft.editMessage = up ? '記下了：多推薦像「' + card.look + '」的。' : '記下了：少推薦像「' + card.look + '」的。';
          rerender('.style-cards button');
        };
        return el('div', {class:'style-card-v2' + (liked ? ' voted-' + liked : '')},
          el('button', {type:'button', class:'style-card-main', 'aria-label':'套用造型：' + card.style + '・' + card.look,
            title:card.items.slice(0, 6).join('、'),
            onmouseenter:() => previewLook(card), onfocus:() => previewLook(card), onmouseleave:() => editScene?.api?.clearPreview('material'),
            onclick:() => applyLook(card)},
            el('span', {class:'style-tile', 'aria-hidden':'true'}, card.colors.map(c => el('i', {style:'background:' + c}))),
            el('span', {class:'style-text'},
              el('strong', {}, card.look),
              el('small', {class:'style-of'}, card.style),
              el('small', {class:'style-why'}, card.why)),
            card.fit != null ? el('span', {class:'style-fit', title:'和你的偏好符合的程度'}, card.fit + '%') : null),
          el('span', {class:'style-feedback', role:'group', 'aria-label':'對「' + card.look + '」的看法'},
            el('button', {type:'button', class:'vote-btn', 'aria-label':'喜歡', title:'喜歡，多推薦這種', 'aria-pressed':String(liked === 'up'), onclick:vote(true)}, IC.heart()),
            el('button', {type:'button', class:'vote-btn', 'aria-label':'不要這個', title:'不要，少推薦這種', 'aria-pressed':String(liked === 'down'), onclick:vote(false)}, IC.close())));
      })),
      el('label', {class:'style-select'}, '換整個風格',
        el('select', {'aria-label':'換整個風格', onchange:event => run({op:'style', style:event.target.value, mode}, '.style-select select')},
          // Until a library style is applied the room keeps the look it was designed in; that is the current choice.
          !edits.style && el('option', {value:'', selected:'', disabled:''}, roomStyleLabel(space) + '（目前）'),
          looks.map(name => el('option', {value:name, selected:Boolean(edits.style) && name === style}, name)))),
      el('div', {class:'segmented style-mode', role:'group', 'aria-label':'套用方式'},
        [['untouched','只換沒改過的'], ['all','整間套用']].map(([key, name]) => button(name, () => { draft.styleMode = key; rerender('.style-mode button'); }, mode === key, 'seg-btn'))),
      el('small', {class:'style-mode-hint'}, '點造型卡、換整個風格或套用微調時，依這裡決定要不要保留你手動改過的。'),
      el('h3', {class:'tab-h'}, '微調風格'),
      range('色溫', 'warmth', '冷', '暖'), range('深淺', 'depth', '淺', '深'),
      choice('年代', 'era', [['modern','現代'], ['retro','復古'], ['nature','自然']]),
      choice('造型', 'shape', [['curve','圓弧'], ['straight','直線']]),
      tuned.length
        ? el('div', {class:'tune-result'}, el('small', {}, '會換 ' + tuned.length + ' 項：' + tuned.map(c => describeEdit(c, room).replace(/換成/, '→')).join('、')),
            actions(
              button('預覽調整', () => editScene?.api?.previewLook(materialSpecs(lib(), tuned.reduce((acc, c) => applyEdit(acc, c), edits), textureBase)), null, 'secondary'),
              button('套用調整', () => {
                const lines = tuned.map(c => runCommand(c).message.split(' ')[0]);
                draft.editMessage = '已套用微調：' + lines.join('、');
                showToast('已套用風格微調（' + tuned.length + ' 項）');
                rerender('.tune-result button');
              }, null, 'primary')))
        : el('small', {}, '目前的配置已經最接近這個方向。'),
      clash.length > 0 && el('div', {class:'clash-note', role:'note'}, clash.map(c => el('p', {}, c.message))),
      el('button', {type:'button', class:'text-link alt-jump', onclick:() => { draft.panelTab = '選中'; rerender('.panel-tab-body .alt-rows button'); }},
        '逐項調整 →'),
      el('small', {}, '牆面、地板、沙發等單件修改都在「選中」分頁。造型、材質與價格等級都是示意資料。'));
  }
  function lookItemsOf(card) {
    const lk = lib().LOOKS.find(entry => entry.style === card.style && entry.name === card.look);
    return lk ? lib().lookItems(lk) : [];
  }

  /**
   * The picture of every card that offers a piece (加家具, 換一款, 換一件), so they all look alike: a baked library
   * thumbnail (`model`), a picture (`src`, drawn over the colour tile so a missing file still shows the tile), the
   * living room's variant photo (`photo`), or, with none of them, the library's colour tile.
   */
  function cardThumb({model, src, photo, color} = {}) {
    if (photo) return el('span', {class:'lib-thumb furniture-thumb ' + photo.key, 'aria-hidden':'true'}, el('img', {src:photo.src, alt:''}));
    const css = model && libraryData ? thumbnailStyle(libraryData, model, 64) : null;
    const tile = 'background:' + (color ?? '#e8e1d5');
    return el('span', {class:'lib-thumb', 'aria-hidden':'true', style:css ? Object.entries(css).map(([k, v]) => k.replace(/[A-Z]/g, c => '-' + c.toLowerCase()) + ':' + v).join(';')
      : src ? tile + ' url("' + src + '") center / cover no-repeat' : tile});
  }

  function openAddSheet(trigger) {
    const sheet = el('dialog', {class:'swap-sheet add-sheet', 'aria-label':'加家具'});
    const refresh = selector => {
      sheet.replaceChildren(el('header', {}, el('h2', {}, '加家具'), button('完成', () => sheet.close(), null, 'pill-btn')), objectTab(refresh));
      if (selector) sheet.querySelector(selector)?.focus({preventScroll:true});
    };
    refresh();
    sheet.addEventListener('catalogready', () => refresh());
    sheet.addEventListener('close', () => { sheet.remove(); trigger?.focus({preventScroll:true}); }, {once:true});
    screen.querySelector('.edit-panel').append(sheet);
    sheet.showModal();
  }

  function objectTab(refreshPicker) {
    const refresh = refreshPicker || rerender;
    const libItems = lib() ? libraryItems(lib(), libraryData?.items ?? {}) : [];
    const filter = draft.libFilter ?? {category:'chair', text:'', style:null};
    const shown = searchLibrary(libItems, filter).slice(0, 24);
    // AD-110 AC7: in the living room the sofa's look is its photo colourway; a library sofa style cannot be applied.
    const livingSofa = Boolean(legacyPiece(space, 'sofa'));
    const thumb = it => cardThumb({model:it.model, color:it.color});
    const addFromLibrary = it => it.kind === 'furniture'
      ? run({op:'add', item:it.id}, '.library-grid button')
      : run({op:'material', target:it.target === 'wall:north' ? 'wall:all' : it.target, material:it.id}, '.library-grid button');
    const roomList = [...items.filter(entry => !entry.finish), ...surfaces];
    const quickAdd = () => el('details', {class:'add-drawer add-menu', ...(!refreshPicker && draft.addOpen ? {open:''} : {}),
      ontoggle:event => { if (!refreshPicker && event.currentTarget.isConnected) draft.addOpen = event.currentTarget.open; }},
      el('summary', {}, '＋ 常用的：邊几、立燈…（自動找位置）'),
      stack(
        el('div', {class:'actions', style:'padding-top:6px'},
          ...Object.entries(ADDABLE).map(([key, entry]) => button('＋ ' + entry.label, () => run({op:'add', item:key}, '.add-drawer summary'), null, 'pill-btn')),
          ...items.filter(entry => entry.removed).map(entry => button('放回' + entry.label, () => run({op:'restore', target:entry.key}, '.add-drawer summary'), null, 'pill-btn')),
          ...(!space ? ['entry', ...(prefSuggestions().includes('bed') ? ['bed'] : [])].filter(key => !draft.changes.includes(key))
            .map(key => button('＋ ' + extraChanges[key].name + (key === 'bed' ? '（生活測驗）' : '') + '（' + extraChanges[key].detail + '・不在這個平面）', () => {
              setChange(key, true);
              draft.editMessage = '已加入' + extraChanges[key].name + '，報價與施工清單已更新。';
              rerender('.edit-form input');
            }, null, 'pill-btn')) : [])),
        el('a', {href:href('own'), class:'text-link'}, '帶入自備家具（屋主自備）'),
        el('small', {}, '加的東西會自動找放得下的位置（留 60 公分走道），平面、3D、施工圖和報價一起更新；款式與金額為示意。')));
    // AD-001: search first, then categories, the style filter on one line, quick adds, and the cards.
    const library = lib() && el('section', {class:'library', 'aria-label':'物件庫'},
        el('input', {type:'search', 'aria-label':'搜尋物件庫', placeholder:'搜尋名稱或標籤，例如 黃銅', value:filter.text,
          onchange:event => { draft.libFilter = {...filter, text:event.target.value}; refresh('.library input[type=search]'); }}),
        refreshPicker ? el('label', {}, '分類 ', el('select', {'aria-label':'物件分類', onchange:event => {
          draft.libFilter = {...filter, category:event.target.value}; refresh('select[aria-label="物件分類"]');
        }}, CATEGORIES.map(([key, name]) => el('option', {value:key, selected:filter.category === key}, name)))) :
        el('div', {class:'pick-row', role:'group', 'aria-label':'物件分類'}, CATEGORIES.map(([key, name]) =>
          button(name, () => { draft.libFilter = {...filter, category:key}; refresh('.library .pick-row button'); }, filter.category === key, 'pick-chip'))),
        el('label', {class:'lib-style'}, '風格',
          el('select', {'aria-label':'依風格篩選', onchange:event => { draft.libFilter = {...filter, style:event.target.value || null}; refresh('.lib-style select'); }},
            el('option', {value:''}, '全部'), styleNames(lib()).map(name => el('option', {value:name, selected:filter.style === name}, name)))),
        !refreshPicker && quickAdd(),
        livingSofa && filter.category === 'sofa' && el('div', {class:'library-note'}, el('p', {class:'muted', role:'note'}, SOFA_BY_PRODUCT),
          items.some(entry => entry.key === 'sofa' && entry.piece) && button('到「換一件」', () => {
            draft.libFilter = {...filter};
            if (refreshPicker) screen.querySelector('dialog.add-sheet')?.close();
            pick('sofa'); draft.editTab = '換一件'; rerender('.edit-section[data-section="換一件"] button');
          }, null, 'pill-btn')),
        el('div', {class:'library-grid'}, shown.length ? shown.map(it => {
          const off = livingSofa && it.target === 'sofa';
          return el('button', {type:'button', class:'lib-item', draggable:it.kind === 'furniture' ? 'true' : 'false',
          'aria-label':(it.kind === 'furniture' ? '加入' : '套用') + it.name, ...(off ? {disabled:'', title:SOFA_BY_PRODUCT} : {}),
          ondragstart:event => { event.dataTransfer.setData('text/x-library', it.id); draft.dragItem = it.id; },
          onclick:() => { if (!off) addFromLibrary(it); }},
          thumb(it), el('strong', {}, it.name),
          el('small', {}, (it.kind === 'furniture' ? Math.round(it.sx * 100) + '×' + Math.round(it.sz * 100) + (it.sizeKnown ? '' : '（約）') + '・' : '') + '$'.repeat(it.tier) + '・示意'),
          el('small', {class:'lib-styles'}, it.styles.slice(0, 3).join('、')));
        })
          : el('small', {}, '沒有符合的物件。')));
    if (refreshPicker) return stack(quickAdd(), library);
    return stack(!lib() && quickAdd(), library,
      el('section', {class:'room-list', 'aria-label':'房間裡有什麼'},
        el('h3', {class:'tab-h'}, '房間裡有什麼'),
        el('ul', {class:'rows room-items'}, roomList.map(entry => el('li', {},
          el('button', {type:'button', class:'room-item-name', 'aria-pressed':String(entry.key === item.key),
            onclick:() => { pick(entry.key); rerender('.edit-views button'); }}, entry.label + (entry.removed ? '（已拿掉）' : '')),
          el('span', {class:'room-item-tools'},
            !entry.surface && !entry.removed && button(edits.hidden.includes(entry.key) ? '顯示' : '隱藏',
              () => run({op:'hide', target:entry.key, hidden:!edits.hidden.includes(entry.key)}, '.room-items button'), null, 'pill-btn'),
            !entry.removed && button(edits.locked.includes(entry.key) ? '解鎖' : '鎖定',
              () => run({op:'lock', target:entry.key, locked:!edits.locked.includes(entry.key)}, '.room-items button'), null, 'pill-btn'))))),
        el('small', {}, '鎖定的物件不能被拖動、改材質或拿掉，AI 也不能改；隱藏只影響畫面，報價與施工圖照算。')),
      el('details', {class:'licences'}, el('summary', {}, '素材來源與授權'),
        el('p', {}, '3D 模型與材質大多來自 Poly Haven（CC0）。以下兩件為 CC BY 4.0，需標示作者：'),
        el('ul', {}, LICENCES.map(l => el('li', {}, el('a', {href:l.url, target:'_blank', rel:'noopener'}, l.title), '（', l.file, '）— ', l.author, '・', l.licence, '・', l.changes))),
        el('small', {}, '完整清單見 style-studio/prototype/models/CREDITS.md。')));
  }

  function selectedTab() {
    // AD-050: the per-item suggestion rows moved here from the style tab (they edit single items, like this tab).
    const altSuggestions = () => {
      if (!lib()) return null;
      const altTargets = [['wall:north', '牆面'], ['floor', '地板'], ['sofa', '沙發'], ['cabinet:door', '系統櫃門片']];
      const nowMats = effectiveMaterials(lib(), {...edits, style:{name:style, ...(edits.style?.look ? {look:edits.style.look} : {})}});
      // AD-040: the living room's sofa takes only its own two fabrics (換材質), not the library's.
      const rows = altTargets.filter(([t]) => nowMats[t] && !legacyPiece(space, t));
      return rows.length > 0 && el('section', {class:'alt-fix', 'aria-label':'逐項建議'},
        el('h3', {class:'tab-h'}, '逐項建議'),
        el('ul', {class:'rows alt-rows'}, rows.map(([t, name]) => el('li', {},
          el('span', {}, el('strong', {}, name), el('small', {}, material(lib(), nowMats[t])?.name ?? '')),
          el('span', {class:'alt-options'}, alternatives(lib(), edits, style, t, 3).map(alt =>
            button(alt.name, () => run(t.startsWith('wall:') ? {...alt.command, target:'wall:all'} : alt.command, '.alt-rows button'), null, 'pill-btn alt-btn')))))),
        el('small', {}, '符合「' + style + '」的快速替換；上面選到該項目還有更多材質與款式。'));
    };
    if (item.surface) {
      const options = surfaceOptions(lib(), item.key);
      const now = effectiveMaterials(lib(), {...edits, style:{name:style}})[item.key];
      return stack(picks, el('h3', {class:'tab-h'}, item.label + (locked ? '（已鎖定）' : '')),
        locked ? actions(button('解除鎖定', () => run({op:'lock', target:item.key, locked:false}, '.tab-body button'), null, 'secondary'))
          : el('div', {class:'swatch-grid', role:'group', 'aria-label':item.label + '的材質'}, options.map(option => el('button', {
              type:'button', class:'swatch-btn', 'aria-pressed':String(now === option.id),
              onmouseenter:() => editScene?.api?.previewMaterial(item.key, {n:option.name, c:option.color, ...(option.tex ? {tex:option.tex, rep:option.rep, url:textureBase + option.tex + '/'} : {})}),
              onmouseleave:() => editScene?.api?.clearPreview('material'),
              onclick:() => run({op:'material', target:item.key, material:option.id}, '.swatch-grid [aria-pressed="true"]'),
            }, el('span', {class:'swatch-dot', style:'background:' + option.color}),
            el('span', {style:'display:flex;flex-direction:column;line-height:1.3'}, el('strong', {}, option.name), el('small', {}, '$'.repeat(option.tier) + '・示意'))))),
        item.key.startsWith('wall:') && !locked && actions(button('這面材質套到每一面牆', () => run({op:'material', target:'wall:all', material:now}, '.tab-body button'), null, 'secondary')),
        lib() && alternatives(lib(), edits, style, item.key, 3).length > 0 && el('small', {}, '符合「' + style + '」的建議：' + alternatives(lib(), edits, style, item.key, 3).map(a => a.name).join('、')),
        altSuggestions());
    }
    const canSwapCatalog = ['sofa','table','chair'].includes(item.key) && living && Boolean(item.piece) && !removed;
    // Loaded once per piece; after a failure only 「重新載入商品」 asks again (a redraw must not start a request loop).
    if (canSwapCatalog && !furnitureCatalogState.has(item.key) && !furnitureCatalogPending.has(item.key)) loadFurnitureCatalog(item.key);
    const tabs = [
      (shapes.length > 1 || oneShape(item)) && '換一款', canSwapCatalog && '換一件', RESIZE[item.key] && item.piece && '尺寸', item.materials.length > 0 && '換材質', '位置', (item.removable || removed) && '拿掉',
    ].filter(Boolean);
    if (!tabs.includes(draft.editTab)) draft.editTab = tabs[0];
    const verdictFor = cmd => validateEdit(room, cmd);
    const deltaText = (delta, current) => current ? '目前的' : delta ? signed(delta) : '同價・示意';
    const ownCard = () => !item.fixed && el('a', {href:href('own'), class:'lib-item own-card'},
      el('span', {class:'lib-thumb own-icon', 'aria-hidden':'true'}, IC.upload()),
      el('strong', {}, '放你自己的'),
      el('small', {}, '照片或連結'));
    const variantCards = shapes.length > 1 ? el('div', {class:'option-cards', role:'group', 'aria-label':item.label + '的款式'},
      shapes.map((variant, index) => {
        const verdict = index === variantNow ? {ok:true} : verdictFor({op:'swap', target:item.key, variant:index});
        return el('button', {
          type:'button', class:'lib-item option-card', 'aria-pressed':String(!removed && !productNow && variantNow === index), ...(verdict.ok ? {} : {disabled:''}),
          onclick:() => run({op:'swap', target:item.key, variant:index}, '.option-cards [aria-pressed="true"]'),
        },
        cardThumb({src:variant.picture && cataloguePicture(variant.picture), color:item.materials.find(m => m.id === materialNow)?.color}),
        el('strong', {}, variant.name),
        el('small', {}, verdict.ok ? deltaText(variant.delta, !productNow && index === variantNow) + '・示意款，不是商品' : verdict.reason));
      }),
      ownCard())
      // One shape (AD-040): the room's own piece, so a trial product can be swapped back; its fabric stays as chosen.
      : el('div', {class:'option-cards', role:'group', 'aria-label':item.label + '的款式'},
        el('button', {
          type:'button', class:'lib-item option-card', 'aria-pressed':String(!removed && !productNow),
          onclick:() => { if (removed || productNow) run({op:'swap', target:item.key, variant:legacy ? variantNow : 0}, '.option-cards [aria-pressed="true"]'); },
        },
        cardThumb(legacy ? {photo:{key:item.key, src:variantPhoto(item.key, variantNow)}} : {color:item.materials.find(m => m.id === materialNow)?.color}),
        el('strong', {}, '原本的' + item.label),
        el('small', {}, removed ? '放回來・示意' : productNow ? '換回這件・示意' : '目前的・示意')),
        ownCard());
    // AD-110 AC7: the living room's sofa cannot take a library sofa (its look is the photo colourway), so its way to
    // another shape is 換一件 (trial products), not the library.
    const sofaByProduct = legacy && item.key === 'sofa';
    const noOtherShape = shapes.length <= 1 && stack(
      el('p', {class:'muted no-other-shape'}, item.label + '目前沒有其他款式。布料和顏色在「換材質」' + (sofaByProduct ? '，別的造型可以在「換一件」挑試用商品。'
        : canSwapCatalog ? '，別的造型可以在「換一件」挑試用商品或到物件庫找。' : '，別的造型可以到物件庫找。')),
      sofaByProduct ? canSwapCatalog && actions(button('到「換一件」看試用商品', () => jump('換一件'), null, 'secondary'))
      : lib() && actions(button('到物件庫看' + (item.key === 'sofa' ? '沙發' : '椅子'), event => {
        draft.libFilter = {category:item.key === 'sofa' ? 'sofa' : 'chair', text:'', style:null};
        if (phone()) return openAddSheet(event.currentTarget);
        draft.panelTab = '物件';
        draft.addOpen = false;
        rerender('.library input[type=search]');
      }, null, 'secondary')));
    const libSwatches = lib() && ['sofa','rug'].includes(item.key) && !legacy ? surfaceOptions(lib(), item.key) : [];
    const swatches = el('div', {class:'swatch-grid', role:'group', 'aria-label':item.label + '的材質'},
      [...item.materials.map(m => ({...m, legacyIndex:item.materials.indexOf(m)})), ...libSwatches].map(m => el('button', {
        type:'button', class:'swatch-btn', 'aria-pressed':String(!removed && materialNow === m.id),
        onclick:() => run({op:'material', target:item.key, material:m.id}, '.swatch-grid [aria-pressed="true"]'),
      }, el('span', {class:'swatch-dot', style:'background:' + (m.color ?? m.look?.wall ?? m.look?.floor ?? m.look?.cabinet ?? '#e8e1d5')}),
      el('span', {style:'display:flex;flex-direction:column;line-height:1.3'},
        el('strong', {}, m.name),
        el('small', {}, legacy && m.legacyIndex != null && m.legacyIndex >= 0 ? (m.legacyIndex === baseVariant(item.key) ? '原本的' : (m.legacyIndex ? '＋' : '－') + range(livingFurniture.find(entry => entry.key === item.key).extra))
          : m.tier ? '$'.repeat(m.tier) + '・示意' : deltaText(m.delta, materialNow === m.id))))));
    const piece = item.piece;
    const nudge = (label, dx, dz) => el('button', {type:'button', class:'nudge-btn', 'aria-label':label,
      onclick:() => run({op:'move', target:item.key, x:piece.x + dx, z:piece.z + dz}, '.nudge-btn[aria-label="' + label + '"]')},
      {往左移:'←', 往右移:'→', 往窗邊移:'↑', 往門口方向移:'↓'}[label.split(' ')[0]]);
    const positionTab = item.fixed
      ? el('p', {class:'muted'}, item.label + '是固定設備：移動涉及給排水，需專業評估。可以換款或換材質。')
      : !item.movable ? el('p', {class:'muted'}, item.label + '跟著其他家具擺，可以拿掉或換款。')
      : !piece ? el('p', {class:'muted'}, item.label + '已拿掉，放回來才能移動。')
      : stack(
          el('div', {class:'nudge-pad', role:'group', 'aria-label':'移動' + item.label},
            nudge('往窗邊移 5 公分', 0, -.05), nudge('往左移 5 公分', -.05, 0), nudge('往右移 5 公分', .05, 0), nudge('往門口方向移 5 公分', 0, .05)),
          actions(
            button('旋轉 90°', () => run({op:'rotate', target:item.key, ry:(piece.turn ?? 0) + Math.PI / 2}, '.tab-body button'), null, 'secondary'),
            (v2 ? pieceChanges(space, item.key, ['moved', 'rotated']).length : edits.positions[item.key] || edits.rotations[item.key]) && button('還原這件的位置', () => {
              const message = commit(space, '還原' + item.label + '的位置', 'user', () => {
                if (v2) { undoPieceChanges(space, item.key, ['moved', 'rotated']); return; }
                const next = cloneEdits(edits);
                delete next.positions[item.key];
                delete next.rotations[item.key];
                (onDraft(space) ? draft : space).edits = next;
              });
              draft.editMessage = '已還原' + item.label + '的位置。 ' + message;
              rerender('.tab-body button');
            }, null, 'secondary')),
          el('small', {}, '在 3D 拖動或用旋轉環轉（每 15° 一格，Shift 自由）；鍵盤：方向鍵移動 5 公分、R 轉 90°、Delete 拿掉、Shift+F10 開選單。'));
    /** 尺寸: −／＋ buttons (the phone's way to resize; on a desktop the 3D view also has edge grips). */
    function sizeTab() {
      const spec = RESIZE[item.key], p = item.piece;
      if (!spec || !p) return null;
      const odd = Math.abs(Math.round((p.turn ?? 0) / (Math.PI / 2))) % 2 === 1;
      const now = {w:odd ? p.sz : p.sx, d:odd ? p.sx : p.sz};
      const cmOf = v => Math.round(v * 100);
      const step = (label, cmd, aria) => {
        const verdict = cmd ? validateEdit(room, cmd) : {ok:false, reason:''};
        return el('button', {type:'button', class:'nudge-btn size-btn', 'aria-label':aria, title:verdict.ok ? aria : verdict.reason || aria,
          ...(verdict.ok ? {} : {disabled:''}), onclick:() => run(cmd, '.size-row button[aria-label="' + aria + '"]')}, label);
      };
      if (spec.widths) {
        const widths = spec.widths.map(([w]) => w), width = Math.min(now.w, now.d);
        const standard = widths.some(w => Math.abs(w - width) < 0.01);
        const toWidth = w => w == null ? null : now.w <= now.d ? {op:'resize', target:item.key, w, d:spec.length} : {op:'resize', target:item.key, w:spec.length, d:w};
        const narrower = [...widths].reverse().find(w => w < width - 0.01), wider = widths.find(w => w > width + 0.01);
        return stack(
          el('div', {class:'size-row', role:'group', 'aria-label':item.label + '的寬度'},
            el('span', {}, '床寬'),
            step('−', toWidth(narrower), '床寬改小一級'),
            el('strong', {'aria-live':'polite'}, cmOf(width) + ' × ' + cmOf(spec.length) + ' 公分'),
            step('＋', toWidth(wider), '床寬改大一級')),
          el('small', {}, '只會跳到標準尺寸：單人 105、雙人 150、加大 180、特大 190 公分寬，長 200 公分' + (standard ? '' : '（目前是這個房間的配置尺寸）') + '；放不下的尺寸按鈕會停用。'));
      }
      const row = (axis, name) => {
        const value = now[axis];
        const next = delta => {
          const want = snapSize(item.key, axis === 'w' ? value + delta : now.w, axis === 'd' ? value + delta : now.d);
          return want && Math.abs(want[axis] - value) > 0.005 ? {op:'resize', target:item.key, ...want} : null;
        };
        return el('div', {class:'size-row', role:'group', 'aria-label':item.label + '的' + name},
          el('span', {}, name),
          step('−', next(-spec.step), name + '減 10 公分'),
          el('strong', {'aria-live':'polite'}, cmOf(value) + ' 公分'),
          step('＋', next(spec.step), name + '加 10 公分'));
      };
      return stack(row('w', '寬（左右）'), row('d', '深（前後）'),
        el('small', {}, '每次 10 公分，' + cmOf(spec.min) + '–' + cmOf(spec.max) + ' 公分；比房間大會擋下。桌機也可以在 3D 拖地毯邊上的方塊。'),
        (v2 ? pieceChanges(space, item.key, ['size']).length : (edits.sizes ?? {})[item.key]) && actions(button('還原原本的尺寸', () => {
          const message = commit(space, '還原' + item.label + '的尺寸', 'user', () => {
            if (v2) { undoPieceChanges(space, item.key, ['size']); return; }
            const next = cloneEdits(edits);
            delete next.sizes[item.key];
            (onDraft(space) ? draft : space).edits = next;
          });
          draft.editMessage = '已還原' + item.label + '的尺寸。 ' + message;
          rerender('.tab-body button');
        }, null, 'secondary')));
    }
    const removeTab = stack(
      el('p', {class:'muted'}, removed ? item.label + '已拿掉，平面、3D、施工圖和報價都已扣掉這一件。' : '拿掉後平面、3D、施工圖和報價會一起更新。'),
      actions(button(removed ? '放回' + item.label : '拿掉' + item.label,
        () => run({op:removed ? 'restore' : 'remove', target:item.key}, '.tab-body button'))));
    if (locked) return stack(picks, el('h3', {class:'tab-h'}, item.label + (hidden ? '（隱藏中）' : '')),
      el('div', {class:'tab-body'}, el('p', {class:'muted'}, item.label + '已鎖定：不能拖動、改材質或拿掉，AI 也不能改。'),
        actions(button('解除鎖定', () => run({op:'lock', target:item.key, locked:false}, '.tab-body button'), null, 'secondary'))),
      altSuggestions());
    // AD-001: no tabs inside the tab. Every way to change the piece is on one page, top to bottom (款式、尺寸、材質、
    // 位置), 拿掉 last; the small row on top only jumps to a section (same names as the headings).
    const catalogCards = () => {
      const cardFor = product => {
        const {isCurrent, verdict, apply} = catalogueSwap(space, item, product, room);
        const dimensions = product.dimensionsMm;
        return el('button', {type:'button', class:'lib-item option-card catalog-product', 'data-product-id':product.id, 'aria-pressed':String(isCurrent), ...(verdict.ok ? {} : {disabled:''}),
          title:verdict.ok ? '選用這件試用商品' : verdict.reason,
          onclick:() => {
            if (!verdict.ok) return;
            if (isCurrent) return;   // already this product: no new record, no new version
            const result = apply();
            draft.editMessage = '已換成' + product.name + '；尺寸 ' + millimetres(dimensions) + '，報價已更新。' + result;
            draft.editItem = item.key; draft.editTab = '換一件';
            showToast('已換成' + product.name);
            rerender('.catalog-product[aria-pressed="true"]');
          }},
          // What the catalogue does not give is said, not left blank; everything on the card is trial data. The picture is
          // rendered from the product's own model; a product without one shows the library's colour tile.
          cardThumb({src:hasCataloguePicture(product.id) ? cataloguePicture(product.id) : null}),
          el('strong', {}, product.name || '未命名商品（示意資料）'), el('small', {}, product.variant || '款式未提供（示意資料）'),
          el('small', {}, dimensions ? millimetres(dimensions) : '尺寸未提供（示意資料）'),
          el('small', {}, Number.isFinite(Number(product.priceTwd)) && product.priceTwd != null ? 'NT$ ' + Number(product.priceTwd).toLocaleString('zh-TW') + '・示意' : '價格未提供（示意資料）'),
          !verdict.ok && el('small', {role:'note'}, verdict.reason));
      };
      const list = el('div', {class:'stack', 'data-catalog-slot':item.key, oncatalogready:refresh});
      const reload = button('重新載入商品', () => loadFurnitureCatalog(item.key, true), null, 'pill-btn');
      function refresh() {
        const focusedId = list.contains(document.activeElement) && document.activeElement.dataset.productId;
        const products = furnitureCatalogCache.get(item.key) ?? [];
        const status = furnitureCatalogState.get(item.key);
        list.replaceChildren();
        if (status) list.append(el('p', {role:'status', class:'catalog-status'}, status,
          status.includes('SPACE_CURATION_ENABLED') && el('small', {}, '請在預覽環境設定 SPACE_CURATION_ENABLED=1。')));
        if (products.length) list.append(el('div', {class:'option-cards', role:'group', 'aria-label':'試用商品'}, products.map(cardFor)));
        else if (!status) list.append(el('small', {}, '目前沒有可選商品。'));
        if (focusedId) (list.querySelector('[data-product-id="' + CSS.escape(focusedId) + '"]:enabled') ?? reload).focus({preventScroll:true});
      }
      refresh();
      return stack(list, el('small', {role:'note'}, '試用商品是測試用的示意資料，名稱、尺寸與價格都不是可購買的實體商品。'), reload);
    };
    const sectionTitle = {換一款:'換一款（示意）', 換一件:'換一件・試用商品（示意）', 尺寸:'尺寸', 換材質:'換材質', 位置:'位置與角度', 拿掉:removed ? '放回' : '拿掉'};
    const sectionBody = {換一款:() => stack(variantCards, noOtherShape, el('small', {}, '這裡的款式與價格都是示意，不是可購買的實體商品。')),
      換一件:catalogCards, 尺寸:sizeTab, 換材質:() => swatches, 位置:() => positionTab, 拿掉:() => removeTab};
    const jump = name => {
      if (phone() && ['換一款', '換一件'].includes(name)) return openSwapSheet(name);
      draft.editTab = name;
      editScrolled = item.key + '|' + name;
      if (name === '換一件') {
        render(false);
        requestAnimationFrame(() => screen.querySelector('#edit-sec-' + tabs.indexOf(name))?.scrollIntoView({block:'start'}));
        return;
      }
      const section = screen.querySelector('#edit-sec-' + tabs.indexOf(name));
      section?.scrollIntoView({block:'start', behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
      section?.querySelector('button:not([disabled]), a')?.focus({preventScroll:true});
    };
    // Opened at a section (right-click menu 「顏色與材質…」, the AI's 「選中 → 換材質」): scroll there once, not on every render.
    if (draft.editTab !== tabs[0] && editScrolled !== item.key + '|' + draft.editTab) {
      editScrolled = item.key + '|' + draft.editTab;
      requestAnimationFrame(() => screen.querySelector('#edit-sec-' + tabs.indexOf(draft.editTab))?.scrollIntoView({block:'start'}));
    }
    const done = () => { draft.panelTab = PANEL_TABS[0]; draft.editTab = ''; draft.pieceActive = false; draft.menu = null; rerender('.panel-tab-body input'); };
    const cm = value => Math.round(value * 100);
    const odd = piece && Math.abs(Math.round((piece.turn ?? 0) / (Math.PI / 2))) % 2 === 1;
    // The catalogue product on this piece has its own measured size; otherwise the size of the piece as drawn.
    const product = (edits.curatedItems ?? []).find(row => row.slotId === item.key);
    const mm = product?.dimensionsMm;
    // The unturned model's width runs along z for sofas, armchairs and beds.
    const widthAlongZ = ['sofa', 'chair', 'bed'].includes(item.key) !== Boolean(odd);
    let sizeLine = '';
    if (mm) {
      sizeLine = '寬 ' + Math.round(mm.width / 10) + ' × 深 ' + Math.round(mm.depth / 10) + ' × 高 ' + Math.round(mm.height / 10) + ' 公分';
    } else if (piece?.sx && piece.sz) {
      sizeLine = '寬 ' + cm(widthAlongZ ? piece.sz : piece.sx) + ' × 深 ' + cm(widthAlongZ ? piece.sx : piece.sz);
      sizeLine += piece.h ? ' × 高 ' + cm(piece.h) + ' 公分' : ' 公分・高待補';
    }
    return stack(
      picks,
      el('h3', {class:'tab-h piece-head'},
        el('button', {type:'button', class:'piece-back', 'aria-label':'回到「說一句」，不再選' + item.label, onclick:done}, '‹ ' + item.label),
        hidden ? '（隱藏中）' : ''),
      tabs.length > 1 && el('div', {class:'section-jump', role:'group', 'aria-label':'跳到'},
        tabs.map(tab => button(tab, () => jump(tab), null, 'jump-btn'))),
      el('div', {class:'tab-body edit-sections'}, tabs.map((tab, index) => el('section', {
        id:'edit-sec-' + index, 'data-section':tab, class:'edit-section' + (tab === '拿掉' ? ' edit-section-danger' : ''), 'aria-labelledby':'edit-sec-h-' + index},
        el('h4', {id:'edit-sec-h-' + index}, sectionTitle[tab]), sectionBody[tab]()))),
      sizeLine && el('p', {class:'piece-size'}, sizeLine + '・換了之後報價會跟著更新'),
      altSuggestions(),
      // C3a: done with this piece. Back to the panel as it is with nothing selected.
      actions(button('好了', done, null, 'button secondary piece-done')));
  }

  function historyPanel() {
    const rows = editedRows(space, room, edits, range);
    return el('div', {class:'stack edited-summary', style:'gap:6px'},
      el('h2', {style:'font-size:13px'}, rows.length ? '剛剛改的・' + rows.length + ' 項' : '剛剛改的'),
      rows.length
        ? el('ul', {class:'rows edited-rows'}, rows.map(row => el('li', {},
            el('span', {}, el('strong', {}, row.name), ' ', el('small', {}, row.detail)),
            el('button', {type:'button', class:'undo-link', 'aria-label':'復原：' + row.name, onclick:() => {
              const message = commit(space, '復原' + row.name, 'user', row.undo);
              draft.editMessage = '已復原「' + row.name + '」。 ' + message;
              rerender('.edit-form input');
            }}, '復原'))))
        : el('small', {}, '還沒改過。在 3D 點家具，或從上面選。'));
  }

  function checkTab() {
    const modules = Object.entries(MODULES);
    return stack(
      // #92: first the same 空間評估 as the 3D page (消防、建築法規、風水, each with its detail page), then the checks
      // that follow this layout with their ready-to-preview suggestions.
      el('h2', {class:'check-title'}, '空間評估'),
      assessmentSummary('check'),
      el('h3', {class:'check-subtitle'}, '依目前配置的檢查與建議'),
      el('div', {class:'module-toggles', role:'group', 'aria-label':'評估模組'},
        modules.map(([key, name]) => el('label', {}, el('input', {type:'checkbox', ...(key !== 'fengshui' || draft.fengOn ? {checked:''} : {}), ...(key === 'fengshui' ? {} : {disabled:''}),
          onchange:() => { if (key === 'fengshui') { draft.fengOn = !draft.fengOn; rerender('.module-toggles input'); } }}), name))),
      el('ul', {class:'finding-cards'}, findings.map(f => el('li', {class:'finding-card sev-' + f.severity, id:'finding-' + f.id, ...(draft.focusFinding === f.id ? {'data-focus':'true'} : {})},
        el('span', {class:'pill ' + (f.severity === '沒問題' ? 'green' : f.severity === '要處理' ? 'red' : 'linen')}, MODULES[f.module] + '・' + f.severity),
        el('strong', {}, f.message), f.detail && el('small', {}, f.detail), el('small', {}, '來源：' + f.source),
        f.suggestions.length > 0 && button('預覽建議', () => {
          const plan = {text:f.message, project:projectId, space:spaceIndexOf(space), version:draft.layoutVersion, explanation:'檢查建議：先看預覽，按「套用」才會改。', unknown:[], provider:'mock',
            items:f.suggestions.map(cmd => { const v = validateEdit(room, cmd); return {cmd, label:describeEdit(cmd, room), ok:v.ok, reason:v.reason, warnings:v.warnings, pick:v.ok}; })};
          draft.aiPlan = plan;
          draft.aiOpen = true;
          rerender('.ai-preview button.primary');
        }, null, 'pill-btn')))),
      el('small', {}, '預算為示意估價；法規是提醒、不是合格判定；風水為規則示例，不代表專業判斷。'));
  }

  const previousTools = screen.querySelector('.edit-advanced');
  const keepOpen = previousTools?.open && previousTools.dataset.project === projectId;
  const advanced = el('details', {class:'edit-advanced', 'data-project':projectId, open:keepOpen ? '' : null},
    el('summary', {}, '更多／進階工具'), tabBar, moreLinks());
  const saying = draft.panelTab === PANEL_TABS[0];
  const body = [
    el('div', {class:'panel-tab-body', role:'tabpanel', tabindex:'-1', 'aria-label':draft.panelTab}, content),
    !showReviewAdoption && draft.editMessage && el('p', {role:'status', class:'edit-message', tabindex:'-1'}, draft.editMessage),
    phone() && !saying && aiDock(styleLabel, true),
    historyPanel(),
    advanced,
    homeLinks(),
  ];
  if (!space) return workspaceGrid(stage, workPanel({
    page:'edit', extraClass:'edit-panel', eyebrowText:'03 編輯你的家・' + activeRoomName(), titleText:item.label, titleId:'editor-title', body,
    footer:[quoteFold(), link('回這個家', 'project', 'button secondary'), link('改好了，出施工平面圖', 'drawings', 'button primary')],
  }));

  stage.classList.add('focus-flow-visual','focus-room-edit-visual');
  // AD-001: on a desktop the title and room picker share the step bar's row, and the footer keeps only 看報價 and the
  // main button; the other links move to the end of the panel (查看平面、成品頁). The room's conditions are changed in
  // the 修改空間 panel from ⋯ (#81 D4), not on another page.
  // #88: on a phone the style moves here from the toolbar, which then fits one row above the 3D view.
  const heading = el('div', {class:'room-edit-heading'}, el('h1', {id:'editor-title',tabindex:'-1'}, '編輯' + space.name),
    lib() && el('small', {class:'room-edit-style'}, '風格・' + styleLabel), projectSpacePicker());
  const flow = focusedFlow('focus-room-edit edit-panel', 3, stage, [
    ...(wideEdit() ? [] : [heading]),
    ...body,
    el('nav', {class:'edit-more-links', 'aria-label':'其他'},
      planLink('查看平面', 'text-link'), room3DLink('看成品頁（3D 與報價）', 'text-link')),
  ], [
    quoteFold(),
    link('改好了，出施工平面圖', 'drawings', 'button primary'),
  ]);
  if (wideEdit()) flow.querySelector('.focus-flow-header').append(heading);
  return flow;
}
const wideEditQuery = matchMedia('(min-width: 1024px)');
const wideEdit = () => wideEditQuery.matches;
// The heading moves between the header row (desktop) and the panel (narrow): render again when the width class changes.
wideEditQuery.addEventListener?.('change', () => { if (document.body.dataset.page === 'edit') render(false); });

const phone = () => matchMedia('(max-width: 720px)').matches;
/** The AI, docked bottom-right of the stage (inline above the panel on phones): a button that opens the one-sentence box and its preview. */
function aiDock(styleLabel, inline = false, always = false) {
  const open = always || draft.aiOpen || Boolean(draft.aiPlan) || draft.aiLoading;
  // Opening moves focus into the box; closing brings it back to this button (on the stage it is the only toggle left).
  const toggle = !always && el('button', {type:'button', class:'ai-fab', 'aria-expanded':String(open), onclick:() => {
    draft.aiOpen = !open;
    if (open) { draft.aiPlan = null; draft.aiApplied = null; cancelAiRequest(); }
    render(false);
    screen.querySelector(open ? '.ai-fab' : '.ai-dock .edit-form input')?.focus({preventScroll:true});
  }},
  open ? '收起' : '用說的改');
  if (!open) return el('div', {class:'ai-dock' + (inline ? ' inline' : '')}, toggle);
  // U8: context-aware hints based on selected furniture
  const selectedItem = draft.editItem ? nameOf(draft.editItem, editRoom().space) : null;
  const itemHints = selectedItem && draft.editItem !== 'chair'
    ? [`${selectedItem}往窗邊移 30 公分`, `換掉${selectedItem}`, `${selectedItem}轉 90 度`]
    : [];
  const styleHints = ['再溫暖一點', '改成日式但保留沙發', '客廳換成侘寂風', '左牆換清水模'];
  const hints = [...itemHints.slice(0, 2), ...styleHints].slice(0, 4);
  const hintLabel = itemHints.length > 0 ? `選中「${selectedItem}」，可以這樣說：` : `可以這樣說（目前風格：${styleLabel}）`;
  // AD-051 (AD-041 plan A): on the stage the dock is a 360 px corner panel — the input row carries its own 收起
  // button, the hints are one line, and only a preview or the loading state makes it taller (up to 50vh).
  const close = !inline && el('button', {type:'button', class:'ai-close', 'aria-label':'收起', title:'收起', onclick:() => {
    draft.aiOpen = false; draft.aiPlan = null; draft.aiApplied = null; cancelAiRequest();
    render(false);
    screen.querySelector('.ai-fab')?.focus({preventScroll:true});
  }}, IC.close());
  const busy = Boolean(draft.aiPlan) || draft.aiLoading;
  return el('div', {class:'ai-dock open' + (inline ? ' inline' : '') + (always ? ' say' : '') + (busy ? ' busy' : '')}, inline && toggle,
    el('div', {class:'ai-dock-panel'}, aiPanel(close),
      !draft.aiPlan && !draft.aiLoading && el('div', {class:'ai-hints', role:'group', 'aria-label':hintLabel},
        inline && el('small', {}, hintLabel),
        hints.map(text => button(text, async () => {
          const outcome = await askAi(text);
          if (outcome === 'superseded') return;
          draft.editMessage = AI_DROPPED[outcome] ?? '';
          render(false);
          screen.querySelector('.ai-preview button.primary, .ai-preview button')?.focus({preventScroll:true});
        }, null, 'pill-btn')))));
}

/** 「你改過的」: one row per difference from the system layout, each with its own undo. */
function editedRows(space, room, edits, range) {
  if (editsTarget(space).edits?.v === 2) return editedRowsV2(space, room, edits, range);
  const living = livingTarget(space);
  const list = [];
  const write = change => () => {
    const next = cloneEdits(roomEdits(space));
    const message = commit(space, '回復家具設定', 'user', () => {
      change(next);
      (onDraft(space) ? draft : space).edits = next;
      if (onDraft(space)) {
        draft.positions = {...next.positions};
        draft.removed = new Set(next.removed);
      }
    });
    draft.editMessage = '已回復家具設定。 ' + message;
  };
  const baseVariant = key => (key === 'sofa' && draft.style === 1) || (key === 'chair' && draft.style === 2) ? 1 : 0;
  const pieces = piecesFor(room.space);
  const name = key => nameOf(key, room.space);
  for (const key of Object.keys(edits.positions)) if (!key.startsWith('own:') && !key.startsWith('added:')) {
    list.push({name:name(key), detail:'已移動配置', cost:'未加價', undo:write(next => { delete next.positions[key]; })});
  }
  for (const key of Object.keys(edits.rotations)) if (!key.startsWith('own:') && !key.startsWith('added:')) {
    list.push({name:name(key), detail:'轉了 ' + Math.round(edits.rotations[key] * 180 / Math.PI) + '°', cost:'未加價', undo:write(next => { delete next.rotations[key]; })});
  }
  if (living) for (const entry of livingFurniture) {
    const base = baseVariant(entry.key);
    if (edits.removed.includes(entry.key)) continue;
    if (Number(itemChanged(entry.key, draft, space)) !== base) {
      const current = Number(itemChanged(entry.key, draft, space));
      list.push({name:entry.label, detail:entry.materials[base] + ' → ' + entry.materials[current],
        cost:(current ? '＋' : '－') + range(entry.extra), undo:() => selectItem(entry.key, Boolean(base), space)});
    }
  }
  for (const key of edits.removed) {
    const cut = living && livingFurniture.find(entry => entry.key === key)?.cut || pieces[key]?.cut;
    list.push({name:name(key), detail:'已拿掉', cost:cut ? '－' + range(cut) : '報價已扣除', undo:write(next => { next.removed = next.removed.filter(value => value !== key); })});
  }
  for (const [key, size] of Object.entries(edits.sizes ?? {})) {
    list.push({name:name(key), detail:'尺寸改成 ' + Math.round(size.w * 100) + ' × ' + Math.round(size.d * 100) + ' 公分', cost:'依面積重算・示意',
      undo:write(next => { delete next.sizes[key]; })});
  }
  for (const [key, index] of Object.entries(edits.variants)) {
    const variant = pieces[key]?.variants?.[index];
    if (variant) list.push({name:name(key), detail:'換成' + variant.name, cost:variant.delta ? '＋' + range(variant.delta) + '・示意' : '同價', undo:write(next => { delete next.variants[key]; })});
  }
  for (const item of edits.curatedItems ?? []) {
    if (edits.removed.includes(item.slotId)) continue;
    const size = item.dimensionsMm;
    list.push({name:name(item.slotId), detail:'換成試用商品 ' + item.name + '・' + size.width + ' × ' + size.depth + ' × ' + size.height + ' mm',
      cost:'NT$ ' + item.unitPriceTwd.toLocaleString('zh-TW'),
      undo:write(next => { next.curatedItems = (next.curatedItems ?? []).filter(row => row.slotId !== item.slotId); })});
  }
  if (edits.style?.name) list.push({name:'風格', detail:'套用' + edits.style.name + (edits.style.look ? '・' + edits.style.look : ''), cost:'依材質重算・示意',
    undo:write(next => { next.style = null; })});
  for (const [key, id] of Object.entries(edits.materials)) {
    const options = FINISHES[key]?.options ?? pieces[key]?.materials ?? [];
    const finish = options.find(option => option.id === id);
    const fromLibrary = !finish && window.HB_CATALOG ? material(window.HB_CATALOG, id) : null;
    const chosen = finish ?? fromLibrary;
    if (chosen) list.push({name:FINISHES[key]?.label ?? SURFACE_NAMES[key] ?? name(key), detail:'換成' + chosen.name,
      cost:finish?.delta ? '＋' + range(finish.delta) + '・示意' : fromLibrary ? '$'.repeat(fromLibrary.tier) + '・示意' : '依工項重算',
      undo:write(next => { delete next.materials[key]; })});
  }
  for (const key of edits.locked) list.push({name:SURFACE_NAMES[key] ?? name(key), detail:'已鎖定', cost:'—', undo:write(next => { next.locked = next.locked.filter(value => value !== key); })});
  for (const key of edits.hidden) list.push({name:name(key), detail:'隱藏中（報價照算）', cost:'—', undo:write(next => { next.hidden = next.hidden.filter(value => value !== key); })});
  for (const piece of edits.added) {
    list.push({name:piece.label, detail:String(piece.item).startsWith('lib:') ? '物件庫・示意' : '加的（示意）', cost:'＋' + range(addedCost(piece)[1]), undo:write(next => { next.added = next.added.filter(entry => entry.id !== piece.id); })});
  }
  for (const piece of edits.own) {
    list.push({name:'你自己的家具', detail:piece.w + ' × ' + piece.d + ' × ' + piece.h + ' 公分・屋主自備' + (piece.sketch ? '・附手繪' : ''),
      cost:'不計入報價', undo:write(next => { next.own = next.own.filter(entry => entry.id !== piece.id); })});
  }
  if (!space) for (const key of draft.changes) {
    const change = extraChanges[key];
    list.push({name:change.name, detail:change.detail, cost:change.extra[1] ? '＋' + range(change.extra) : '免加價', undo:() => setChange(key, false)});
  }
  return list;
}

/**
 * 「你改過的」 of a v2 room (D9 a): one row per difference from the room as converted or created (its baseline), not
 * from the system layout. Each row puts back only its own field. Wording and prices follow the v1 rows.
 */
function editedRowsV2(space, room, edits, range) {
  const target = editsTarget(space), state = target.edits, baseline = target.editsBaseline ?? state;
  const catalog = placementCatalog(), pieces = piecesFor(room.space);
  const keys = placementKeys(state, catalog), baseKeys = placementKeys(baseline, catalog);
  const row = id => placementTarget(state, id, catalog) ?? placementTarget(baseline, id, catalog);
  const name = change => {
    const p = row(change.instanceId);
    if (p?.custom) return '你自己的家具';
    const key = keys[change.instanceId] ?? baseKeys[change.instanceId] ?? change.key;
    return key?.startsWith('added:') ? catalog?.item(p.selection)?.name ?? nameOf(key, room.space) : nameOf(key, room.space);
  };
  const write = change => () => {
    const message = commit(space, '回復家具設定', 'user', () => { target.edits = undoChange(target.edits, baseline, change); });
    draft.editMessage = '已回復家具設定。 ' + message;
  };
  const finishName = (key, id) => {
    if (!id) return '風格預設';
    if (id.startsWith('color/')) return '自選顏色 ' + id.slice(6);
    const short = id.split('/').at(-1);
    const options = FINISHES[key]?.options ?? pieces[key]?.materials ?? [];
    return options.find(option => option.id === short)?.name ?? (window.HB_CATALOG && material(window.HB_CATALOG, short)?.name)
      ?? catalog?.finish('materials.' + key.split(':')[0], id)?.name ?? short;
  };
  const list = [];
  for (const change of editedChanges(baseline, state, catalog)) {
    const key = change.key ?? '';
    const base = key.split(':')[0];
    const p = row(change.instanceId);
    const undo = write(change);
    switch (change.kind) {
      case 'moved': list.push({name:name(change), detail:'已移動配置', cost:'未加價', undo}); break;
      case 'rotated': list.push({name:name(change), detail:'轉了 ' + Math.round(change.by * 180 / Math.PI) + '°', cost:'未加價', undo}); break;
      case 'removed': {
        const cut = livingTarget(space) && livingFurniture.find(entry => entry.key === key)?.cut || pieces[base]?.cut;
        list.push({name:name(change), detail:'已拿掉', cost:cut ? '－' + range(cut) : '報價已扣除', undo});
        break;
      }
      case 'deleted': list.push({name:name(change), detail:'已拿掉', cost:change.custom ? '不計入報價' : '報價已扣除', undo}); break;
      case 'restored': list.push({name:name(change), detail:'放回來了', cost:'依工項重算', undo}); break;
      case 'variant': {
        const variant = pieces[base]?.variants?.[change.to];
        list.push({name:name(change), detail:'換成' + (variant?.name ?? '第 ' + (change.to + 1) + ' 款'), cost:variant?.delta ? '＋' + range(variant.delta) + '・示意' : '同價', undo});
        break;
      }
      case 'finish': {
        const entry = livingTarget(space) && livingFurniture.find(item => item.key === key);
        if (entry) {
          // The photo-backed colourways: from → to, priced as v1 (the alternate costs the extra).
          const options = piecesFor('客廳')[key].materials;
          const index = id => id ? Number(options.findIndex(option => option.id === id.split('/').at(-1)) === 1)
            : Number((key === 'sofa' && draft.style === 1) || (key === 'chair' && draft.style === 2));
          const from = index(change.from), to = index(change.to);
          if (from === to) break;
          list.push({name:entry.label, detail:entry.materials[from] + ' → ' + entry.materials[to], cost:(to ? '＋' : '－') + range(entry.extra), undo});
        } else {
          const option = (FINISHES[base]?.options ?? pieces[base]?.materials ?? []).find(item => item.id === change.to?.split('/').at(-1));
          list.push({name:name(change), detail:'換成' + finishName(base, change.to), cost:option?.delta ? '＋' + range(option.delta) + '・示意' : '依工項重算', undo});
        }
        break;
      }
      case 'size': {
        const size = change.to ?? catalog?.item(p.selection)?.sizeMm;
        list.push({name:name(change), detail:size ? '尺寸改成 ' + Math.round(size.w / 10) + ' × ' + Math.round(size.d / 10) + ' 公分' : '尺寸回到型錄', cost:'依面積重算・示意', undo});
        break;
      }
      case 'product': {
        const found = catalog?.item(change.to);
        const size = found?.sizeMm ?? found?.footprintMm;
        list.push(p?.quote ? {name:name(change), detail:'換成試用商品 ' + p.quote.name + (size ? '・' + size.w + ' × ' + size.d + ' × ' + size.h + ' mm' : ''),
          cost:'NT$ ' + p.quote.unitPriceTwd.toLocaleString('zh-TW'), undo}
          : {name:name(change), detail:'換成' + (found?.name ?? '另一件'), cost:'依工項重算', undo});
        break;
      }
      case 'locked': list.push({name:name(change), detail:change.to ? '已鎖定' : '已解除鎖定', cost:'—', undo}); break;
      case 'hidden': list.push({name:name(change), detail:change.to ? '隱藏中（報價照算）' : '已取消隱藏', cost:'—', undo}); break;
      case 'added': {
        const legacy = edits.added.find(entry => entry.id === change.instanceId);
        const item = p?.selection?.itemId ?? '';
        list.push({name:name(change), detail:item.startsWith('lib:') ? '物件庫・示意' : '加的（示意）',
          cost:legacy ? '＋' + range(addedCost(legacy)[1]) : '依工項重算', undo});
        break;
      }
      case 'own': {
        const size = p.custom.sizeMm;
        list.push({name:'你自己的家具', detail:size.w / 10 + ' × ' + size.d / 10 + ' × ' + size.h / 10 + ' 公分・屋主自備'
            + (target.ownSketches?.[change.instanceId] ? '・附手繪' : ''),
          cost:'不計入報價', undo});
        break;
      }
      case 'surface': {
        const option = FINISHES[base]?.options?.find(item => item.id === change.to?.split('/').at(-1));
        const fromLibrary = !option && change.to && window.HB_CATALOG ? material(window.HB_CATALOG, change.to.split('/').at(-1)) : null;
        list.push({name:FINISHES[key]?.label ?? SURFACE_NAMES[key] ?? FINISHES[base]?.label ?? key, detail:'換成' + finishName(key, change.to),
          cost:option?.delta ? '＋' + range(option.delta) + '・示意' : fromLibrary ? '$'.repeat(fromLibrary.tier) + '・示意' : '依工項重算', undo});
        break;
      }
      case 'surface-locked': list.push({name:SURFACE_NAMES[key] ?? key, detail:change.to ? '已鎖定' : '已解除鎖定', cost:'—', undo}); break;
      case 'surface-hidden': list.push({name:SURFACE_NAMES[key] ?? key, detail:change.to ? '隱藏中（報價照算）' : '已取消隱藏', cost:'—', undo}); break;
      case 'style': if (change.to?.name) list.push({name:'風格', detail:'套用' + change.to.name + (change.to.look ? '・' + change.to.look : ''), cost:'依材質重算・示意', undo}); break;
    }
  }
  if (!space) for (const key of draft.changes) {
    const change = extraChanges[key];
    list.push({name:change.name, detail:change.detail, cost:change.extra[1] ? '＋' + range(change.extra) : '免加價', undo:() => setChange(key, false)});
  }
  return list;
}

function furnitureSketch(piece, open = false) {
  const canvas = el('canvas', {width:480,height:220,'aria-label':'手繪家具參考'});
  const ctx = canvas.getContext('2d');
  let active = false;
  let painted = Boolean(piece.sketch);
  if (painted) {
    const saved = new Image();
    saved.onload = () => { if (piece.sketch && !active) ctx.drawImage(saved, 0, 0); };
    saved.src = piece.sketch;
  }
  const point = event => {
    const frame = canvas.getBoundingClientRect();
    return [(event.clientX - frame.left) * canvas.width / frame.width, (event.clientY - frame.top) * canvas.height / frame.height];
  };
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    active = true;
    canvas.setPointerCapture(event.pointerId);
    ctx.beginPath();
    ctx.moveTo(...point(event));
  });
  canvas.addEventListener('pointermove', event => {
    if (!active) return;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineTo(...point(event));
    ctx.stroke();
    painted = true;
  });
  const finish = () => {
    active = false;
    if (painted) piece.sketch = canvas.toDataURL();
  };
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', finish);
  return el('details', {class:'furniture-sketch',open:Boolean(piece.sketch) || open},
    el('summary', {}, '手繪家具（選填）'), canvas,
    button('清除手繪', () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      painted = false;
      piece.sketch = '';
    }, null, 'secondary'));
}

// ===== OWN FURNITURE PAGE (N63_Upload) =====
function ownPage() {
  const space = activeSpace();
  if (!space) setRoom(0);
  const size = referenceRoom();
  const piece = draft.ownDraft;
  const availW = Math.max(0, Math.round(size.w * 100 - (size.space === '客廳' ? 300 : 60)));
  const availD = Math.max(0, Math.round(size.d * 100 - (size.space === '客廳' ? 240 : 60)));
  const availH = space ? Math.round(size.h * 100) : draft.source?.label === 'LiDAR 掃描檔' ? draft.scan.ceil : 285;
  const fit = () => {
    if (!(piece.w > 0 && piece.d > 0 && piece.h > 0)) return [false, '請填寬、深、高。', '請輸入有效尺寸'];
    if (piece.w > 400 || piece.d > 400 || piece.h > 400) return [false, '超出單件家具輸入上限（400 公分）。', '超出輸入上限'];
    const gapW = availW - piece.w;
    const gapD = availD - piece.d;
    const gapH = availH - piece.h;
    if (gapH < 0) return [false, '放不下：高度超過天花板高度（' + availH + ' 公分）' + -gapH + ' 公分。', '超過天花板高度'];
    if (gapW < 0) return [false, '放不下：寬度超過可用寬度（' + availW + ' 公分）' + -gapW + ' 公分。', '寬度放不下'];
    if (gapD < 0) return [false, '放不下：深度超過可用進深（' + availD + ' 公分）' + -gapD + ' 公分。', '深度放不下'];
    const aisle = Math.min(gapW, gapD);
    if (aisle < 60) return [false, '放不下：走道不足（只剩 ' + aisle + ' 公分，至少需要 60 公分才能通行）。', '走道不足・放不下'];
    if (aisle >= 75) return [true, '放得下。旁邊走道還有 ' + aisle + ' 公分（寬、深、高皆已檢查）。', '走道還有 ' + aisle + ' 公分'];
    return [true, '放得下，但走道只剩 ' + aisle + ' 公分，會有點擠（寬、深、高皆已檢查）。', '走道只剩 ' + aisle + ' 公分'];
  };
  const initial = fit();
  const stageCaption = el('div', {class:'floating', role:'status', style:'left:auto;right:16px;bottom:16px'}, initial[2]);
  const fitText = el('span', {class:'own-fit', role:'status'}, initial[1]);
  const fitCard = el('div', {class:'own-fit-card' + (initial[0] ? '' : ' bad')},
    el('span', {class:'fit-ic', 'aria-hidden':'true'}, initial[0] ? '✓' : '!'), fitText);
  const submit = el('button', {type:'submit', form:'own-form', class:'primary', ...(initial[0] ? {} : {disabled:''})}, '放進我家');
  const update = () => {
    const [ok, text, cap] = fit();
    fitText.textContent = text;
    fitCard.classList.toggle('bad', !ok);
    fitCard.querySelector('.fit-ic').textContent = ok ? '✓' : '!';
    stageCaption.textContent = cap;
    submit.disabled = !ok;
  };
  const dimension = (name, key) => el('label', {style:'font-size:12px;color:var(--muted);display:flex;flex-direction:column;gap:4px'},
    name + '（公分）',
    el('input', {type:'number', min:'1', max:'400', step:'1', required:'', value:String(piece[key]),
      oninput:event => { piece[key] = event.target.valueAsNumber; update(); }}));

  return workspaceGrid(
    el('div', {class:'media'},
      el('img', {src:projectPhoto(), alt:activeRoomName() + '・放置自備家具示意'}),
      el('div', {class:'stage-pill'}, '你的家具放置預覽（示意圖不會疊合實物）'),
      el('span', {class:'own-box-overlay', 'aria-hidden':'true'}),
      stageCaption),
    workPanel({
      page:'own', eyebrowText:'03 編輯你的家', titleText:'放你自己的家具',
      body:[
        liangBubble('給我一張照片或商品連結，再告訴我尺寸。我照真實大小檢查寬、深、高，放不下會跟你說。'),
        el('form', {id:'own-form', class:'stack', onsubmit:event => {
          event.preventDefault();
          if (!fit()[0]) return;
          const result = runCommand({op:'own', w:piece.w, d:piece.d, h:piece.h, ...(piece.sketch ? {sketch:piece.sketch} : {})});
          if (!result.ok) {
            fitText.textContent = result.message;
            fitCard.classList.add('bad');
            return;
          }
          piece.sketch = '';
          const mine = roomEdits(space).own.at(-1);
          draft.editItem = 'own:' + mine.id;
          draft.editMessage = '你的家具放進來了（平面、3D、施工圖都看得到，標「屋主自備」，不計入報價）。 ' + result.message;
          go('edit');
        }},
        el('div', {class:'own-top-row'},
          el('div', {class:'own-preview-thumb'}, el('img', {src:projectPhoto(), alt:''})),
          el('div', {class:'stack', style:'gap:8px'},
            el('label', {style:'font-size:12px;color:var(--muted);display:flex;flex-direction:column;gap:4px'},
              '商品連結（選填）',
              el('input', {type:'url', placeholder:'https://', value:piece.link, oninput:e => { piece.link = e.target.value; }})),
            picker('上傳照片（選填）', {accept:'image/*'}, event => {
              piece.photo = event.target.files[0]?.name ?? '';
              render(false);
            }),
            picker('拍一張（選填）', {accept:'image/*', capture:'environment'}, event => {
              piece.photo = event.target.files[0]?.name ?? '';
              render(false);
            }),
            piece.photo && el('small', {}, '照片：' + piece.photo + '（示意不實際上傳）'))),
        furnitureSketch(piece, draft.ownStart === 'sketch'),
        el('div', {class:'own-size'}, dimension('寬', 'w'), dimension('深', 'd'), dimension('高', 'h')),
        el('small', {}, activeRoomName() + '可用範圍示意：寬 ' + availW + ' × 深 ' + availD + ' × 高 ' + availH + ' 公分。'),
        fitCard,
        el('small', {}, '自己帶的家具不算進報價，施工清單會標「屋主自備」。')),
      ],
      footer:[link('取消', 'edit', 'button secondary'), submit],
    }));
}

// ===== ONE HOME (WP5): opening a home is looking at its own 3D, with one main action =====
function projectPage() {
  const locked = !draft.unlocked;
  const space = activeSpace();
  const planOnly = space?.room === null;
  const status = homeStatus(draft);
  if (!previewViews.includes(draft.hubView)) draft.hubView = '等角';
  const stage = planOnly ? projectReviewPlan({}) : preview({hubTitle:true, viewKey:'hubView'});
  const model = stage.querySelector?.('.reference-stage.model');
  if (model && projects.get(projectId)?.isNew) thumbWhenReady(projectId, model);
  const primary = locked
    ? link('解鎖完整設計', 'unlock', 'button primary hub-primary')
    : link(draft.spaces || draft.room === 0 ? '繼續編輯' : '繼續編輯客廳', 'edit', 'button primary hub-primary');
  // The paid reviews: open once the home is unlocked; before that they wait under 更多 and lead to the plans.
  const reviews = [['法規細評', 'compliance'], ['風水評估', 'feng'], ['生活測驗', 'quiz']];
  const area = (space ? floorAreaPing(spaceSize(space)) : roomArea()) + ' 坪';
  return el('div', {class:'hub hub-home'},
    el('header', {class:'hub-head'},
      el('a', {href:'#entry', class:'brand hub-brand', 'aria-label':'首頁', title:'回首頁'}, brandMark(30)),
      el('a', {href:'#homes', class:'hub-back', 'aria-label':'回我的空間'}, '‹', el('span', {}, '我的空間')),
      el('div', {class:'hub-head-title'},
        el('h1', {}, '你家・' + activeRoomName()),
        pill(status, locked ? 'linen' : 'red')),
      primary, accountMenu()),
    el('div', {class:'hub-stage'}, stage),
    el('div', {class:'hub-foot'},
      el('p', {class:'hub-meta'}, looks[draft.style] + '・' + area + '・初步報價 ', el('strong', {class:'price'}, estimate()), '（示意）'),
      el('nav', {class:'hub-links', 'aria-label':'這個空間的其他內容'},
        draft.spaces ? projectSpacePicker() : null,
        link('家具與材質', 'materials', 'text-link'),
        link('毛胚到完成', 'compare', 'text-link'),
        draft.spaces ? planLink('本案平面', 'text-link') : link('整戶', 'whole', 'text-link'),
        !locked && reviews.map(([name, page]) => link(name, page, 'text-link')),
        locked && el('details', {class:'hub-more'},
          el('summary', {}, '更多'),
          el('div', {class:'hub-more-list'},
            reviews.map(([name]) => el('a', {href:href('unlock'), class:'text-link'}, IC.lock(14), name + '・解鎖後'))))),
      !draft.spaces && el('div', {class:'hub-rooms'}, roomButtons())));
}

// ===== PROFILE PAGE (N6_Persona) =====
function profilePage() {
  const answers = draft.quizAnswers;
  const answered = answers.filter(value => value != null).length;
  // The result exists only once all five stages are answered.
  if (answered < questions.length) {
    draft.quizStep = questions.findIndex((question, step) => answers[step] == null);
    location.replace(href('quiz'));
    return pages.quiz();
  }
  const cook = answers[1] === 2;
  const neat = answers[2] === 0;
  const social = answers[4] === 0;
  const preference = (name, step) => answers[step] != null && [name, questions[step][answers[step] + 1].join('，')];
  const preferences = [preference('回家', 0), preference('下廚', 1), preference('收納', 2), preference('睡眠', 3), preference('待客', 4)].filter(Boolean);
  const personality = cook ? '窩居料理派' : '自然實用派';
  const traits = [
    ['下廚', cook ? 90 : answers[1] === 1 ? 55 : 25],
    ['收納', neat ? 82 : 45],
    ['待客', social ? 80 : 35],
    ['在家工作', answers[0] === 0 ? 40 : 25],
  ];
  return workspaceGrid(
    projectReviewPlan({topPill:'測驗完成・' + answered + '／5 關・格局還沒動', marks:draft.changes}),
    workPanel({
      page:'profile', addon:true, eyebrowText:'03 生活測驗・結果',
      body:[
        el('div', {class:'profile-personality'},
          liangSvg(54, true),
          el('div', {style:'display:flex;flex-direction:column;gap:2px'},
            el('h1', {id:'profile-title', tabindex:'-1', style:'font-size:12px;font-weight:600;color:rgba(255,255,255,.8)'}, '你的居家人格'),
            el('h2', {}, personality),
            el('p', {}, cook ? '家是用來煮飯和賴著的，東西要收得掉。' : '家要好整理、好放鬆，不用太多裝飾。'))),
        el('div', {class:'trait-bars', 'aria-label':'生活傾向'}, traits.map(([name, pct]) =>
          el('div', {class:'trait-bar'}, el('span', {}, name), el('span', {class:'trait-track'}, el('span', {style:`width:${pct}%`}))))),
        el('b', {style:'font-size:14px'}, '你的偏好（要不要套用，你決定）'),
        preferences.length
          ? el('ul', {class:'rows'}, preferences.map(([k, v]) =>
              el('li', {style:'justify-content:flex-start;gap:14px'}, el('span', {class:'muted', style:'width:56px;flex:none'}, k), el('strong', {style:'font-weight:600'}, v))))
          : el('p', {class:'muted'}, '還沒有答案，回測驗選一選。'),
        draft.shareMessage && el('small', {role:'status'}, draft.shareMessage),
      ],
      footer:[
        button('分享人格', async () => {
          try {
            await navigator.clipboard.writeText('我的居家人格：' + personality);
            draft.shareMessage = '已複製到剪貼簿。';
          } catch {
            draft.shareMessage = '無法複製，請手動選取文字。';
          }
          render(false);
        }, null, 'secondary'),
        button('把偏好帶去編輯', () => {
          draft.prefsShared = true;
          draft.addOpen = true;
          const picks = prefSuggestions();
          const labels = picks.map(key => extraChanges[key].name).join('、');
          draft.editMessage = picks.length
            ? '已帶入生活測驗的 ' + answered + ' 項偏好。有 ' + picks.length + ' 個可套用的建議（' + labels + '），已在下方「＋ 加一樣東西」標示。'
            : '已帶入生活測驗的 ' + answered + ' 項偏好，格局尚未變更。';
          go('edit');
        }, null, 'primary'),
      ],
    }));
}

// ===== BROWSE SAMPLES DATA (NS1_Samples) =====

let toolPhoto = '';

function changeQuizStep(offset) {
  draft.quizStep += offset;
  render(false);
  screen.querySelector('#layout-question')?.focus();
}

const ideaRooms = [0, 4, 2, 3, 1, 6];
const roomLabels = {3:'浴室', 6:'書房'};
const palette = [
  {tags:['淺橡木','米白牆'], keywords:/木頭|橡木|米白|暖白|木質|紅椅/},
  {tags:['霧灰','簡潔線條'], keywords:/霧灰|灰色|灰白|水泥|俐落/},
  {tags:['墨綠','沉穩色調'], keywords:/墨綠|綠色|植栽|深綠/},
];
// The three things that set each look apart, shown on the result card.
const lookFeatures = [
  ['淺橡木地板與木作', '米白牆、柔和日光', '線條簡單，收納藏起來'],
  ['灰泥牆與水泥感地坪', '黑鐵細腳家具', '低彩度，冷靜俐落'],
  ['深綠牆面與木作', '胡桃木與黃銅點綴', '植栽多，氛圍沉穩'],
];
// One deck to swipe: each card is a different room in a clearly different look (three of each look, mixed).
// The ids are strings so votes saved by the earlier three-round pictures (numbers) are not read as these.
const styleDeck = [
  [0, 0, '淺木地板、米白沙發，留白很多', roomScene(0)],
  [0, 1, '灰泥牆配深灰沙發，安靜俐落', './imagery/style-fog-living.jpg'],
  [1, 2, '深綠牆、胡桃木餐桌和黃銅吊燈', './imagery/style-green-dining.jpg'],
  [2, 1, '霧面灰櫃與水泥檯面', './imagery/style-fog-kitchen.jpg'],
  [4, 0, '整面橡木床頭牆，間接光很柔', roomScene(4)],
  [6, 2, '深綠書牆配皮革單椅', './imagery/style-green-study.jpg'],
  [4, 1, '灰色寢具與灰泥牆，低彩度', './imagery/style-fog-bedroom.jpg'],
  [1, 0, '圓木餐桌，窗外一片綠意', roomScene(1)],
  [4, 2, '絨布床頭與深綠牆面', './imagery/style-green-bedroom.jpg'],
].map(([room, style, title, src], index) => ({id:'s' + index, room, style, title, src}));
const allReferences = styleDeck;

// What the opening screen collects before a project exists: one sentence, typed or spoken.
const entryBrief = {idea:''};
const meaningfulIdea = idea => /[\p{L}\p{N}]/u.test(idea ?? '');
const missingIdeaMessage = '先寫想設計的空間，例如：我想設計一間書房。';
function beginIdea(page, idea = '') {
  const id = createProject(page);
  Object.assign(projects.get(id).draft, {idea, spaces:[], activeSpace:0, sceneMode:'orbit', daylight:'noon', lightsOn:false});
  entryBrief.idea = '';
  go(page, id);
}

// One line to say something: a field, the voice button and a round send button on the same centre line.
// `send` gets the trimmed sentence; what it returns is shown under the field.
function sayBox({label, placeholder, state, send, empty}) {
  const status = el('small', {role:'status', class:'muted'});
  const submit = () => {
    const text = state.idea.trim();
    if (!text) {
      status.textContent = empty;
      field.focus();
      return;
    }
    const reply = send(text);
    if (typeof reply === 'string') {
      status.textContent = reply;
      field.value = state.idea;
    }
  };
  const field = el('input', {type:'text', maxlength:800, 'aria-label':label, placeholder, value:state.idea,
    oninput:() => { state.idea = field.value; },
    onkeydown:event => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      submit();
    }});
  return el('div', {class:'idea-input idea-composer say-box'},
    el('div', {class:'idea-input-box'}, field, el('div', {class:'idea-input-tools'},
      voiceButton(field, state, status),
      el('button', {type:'button', class:'button primary say-send', 'aria-label':'送出', onclick:submit}, IC.arrow()))),
    status);
}

// Opening screen (B1): one sentence and nothing else. No room list, no look cards, no upload.
function entryForm() {
  const phone = matchMedia('(max-width: 720px)').matches;
  return el('div', {class:'hero-start entry-form'},
    // v120 新作: one field only; the picture-first way stays for older addresses and projects.
    sayBox({label:'想設計什麼空間？', placeholder:generativeFlow() ? '例如：兩房一廳的房子' : phone ? '想設計什麼空間？' : '想設計什麼空間？說說看，或打字',
      state:entryBrief, empty:'先說一句想設計的空間。', send:idea => {
        if (generativeFlow() && !meaningfulIdea(idea)) return missingIdeaMessage;
        beginIdea(generativeFlow() ? 'heard' : 'sketching', idea);
      }}),
    !generativeFlow() && button(phone ? '還沒想法？先看幾張圖' : '還沒想法？先看幾張圖找感覺', () => beginIdea('refine'), null, 'hero-example text-link'));
}

let entryImageRequest;
function abortSpaceRead(request = entryImageRequest) {
  if (!request || request !== entryImageRequest) return;
  request.controller.abort();
  entryImageRequest = undefined;
}

// Space step (B4): a photo or a plan is read by the image service as soon as it is chosen.
// `input` makes a file field wired to the reader; `feedback` shows the file name, progress, errors, cancel and retry.
// `onRead` stages a successful result for a screen that confirms before changing its project.
function spaceFileReader(state, {onRead, onPlan, fromStyleCard = false} = {}) {
  if (entryImageRequest && entryImageRequest.state === state && entryImageRequest.room === state.spaces[state.activeSpace]) {
    return entryImageRequest.reader;
  }
  const status = el('small', {role:'status'});
  const error = el('p', {class:'upload-error', role:'alert'});
  const name = el('small', {class:'upload-filename', hidden:''});
  const inputs = [];
  let selectedFile;
  let selectedMobilePhoto = false;
  let pendingPhoto;
  const retry = button('重試解析', () => submit(selectedFile, selectedMobilePhoto), null, 'button secondary');
  retry.hidden = true;
  const cancel = button('取消解析', () => {
    abortSpaceRead();
    setReading(false);
    name.hidden = true;
    selectedFile = undefined;
    pendingPhoto = undefined;
  }, null, 'button secondary');
  cancel.hidden = true;
  const feedback = el('div', {class:'space-reading', 'data-upload-state':'idle'}, name, status, error, cancel, retry);
  const setReading = reading => {
    inputs.forEach(input => { input.disabled = reading; });
    cancel.hidden = !reading;
    feedback.dataset.uploadState = reading ? 'reading' : 'idle';
    status.textContent = reading ? '正在解析檔案…' : '';
    reader.onReadingChange?.();
  };
  const submit = async (file, mobilePhoto = false) => {
    if (!file || entryImageRequest) return;
    error.textContent = '';
    retry.hidden = true;
    if (selectedFile !== file) pendingPhoto = undefined;
    selectedFile = file;
    selectedMobilePhoto = mobilePhoto;
    name.textContent = file.name;
    name.hidden = false;
    if (!MEDIA.includes(file.type) && !(!file.type && /\.pdf$/i.test(file.name))) {
      error.textContent = '請選擇 JPG、PNG、WebP、GIF 或 PDF。';
      return;
    }

    const room = state.spaces[state.activeSpace];
    const request = {controller:new AbortController(), hash:location.hash, state, room, reader};
    entryImageRequest = request;
    setReading(true);
    const result = pendingPhoto?.result ?? await readSpaceImage(file, request.controller.signal, {mobilePhoto});
    const current = () => entryImageRequest === request && draft === state && location.hash === request.hash
      && state.spaces[state.activeSpace] === room;
    if (!current()) { abortSpaceRead(request); return; }
    let media = null;
    if (result.photo && !onRead) {
      pendingPhoto ??= {result, id:newId()};
      const {id} = pendingPhoto;
      media = spaceUploadMedia(file, id);
      try {
        await draftStore.saveMedia(media);
      } catch {
        if (current()) {
          entryImageRequest = undefined;
          setReading(false);
          feedback.dataset.uploadState = 'failed';
          error.textContent = '照片已判讀，但原圖未存進此裝置。請重試或手填尺寸。';
          retry.hidden = false;
        } else abortSpaceRead(request);
        return;
      }
      if (!current()) {
        abortSpaceRead(request);
        await draftStore.discardMedia(id).catch(() => {});
        return;
      }
      result.mediaId = id;
      pendingPhoto = undefined;
    }
    entryImageRequest = undefined;
    setReading(false);
    if (!result.rooms && !result.photo) {
      feedback.dataset.uploadState = 'failed';
      retry.hidden = result.error === 'notplan' || result.error === 'toobig';
      error.textContent = (result.error === 'notplan' ? '這張圖讀不出室內空間。' : PLAN_ERRORS[result.error] ?? PLAN_ERRORS.failed)
        + (fromStyleCard ? ' 可重選檔案，或先用預設空間。' : ' 可重選檔案，或直接改下面的尺寸。');
      if (document.activeElement === document.body && !retry.hidden) retry.focus();
      return;
    }
    if (state.homeModel?.source.kind === 'plan' && result.rooms && !result.homeModel) {
      feedback.dataset.uploadState = 'failed';
      retry.hidden = false;
      error.textContent = '這次只讀到房名與尺寸，原有的整戶圖已保留。請選隔間和比例標註較清楚的平面圖。';
      return;
    }
    if (onRead) { onRead(file, result); return; }
    if (result.rooms?.length > 1) {
      media = spaceUploadMedia(file);
      result.mediaId = media.id;
    }
    applySpaceFile(state, file, result);
    if (media) saveProjects([media]);
    // A plan is drawn right away: one room goes to its layout, a whole home to the whole-home layout.
    if (result.rooms && onPlan) { onPlan(result); return; }
    if (result.rooms) {
      state.sceneMode = 'orbit';
      go('layout-preview');
      return;
    }
    render(false);
    screen.querySelector('.focus-flow-content h1')?.focus?.();
  };
  const input = (label, accept, {mobilePhoto = false, ...more} = {}) => {
    const node = el('input', {type:'file', accept, 'aria-label':label, 'aria-describedby':'space-image-privacy', ...more,
      onchange:() => {
        const file = node.files[0];
        if (!file) return;
        node.value = '';
        submit(file, mobilePhoto);
      }});
    node.disabled = feedback.dataset.uploadState === 'reading';
    inputs.push(node);
    return node;
  };
  const reader = {input, feedback};
  return reader;
}

const spaceUploadMedia = (file, id = newId()) => ({id, blob:file, mime:file.type || 'application/pdf', size:file.size, at:Date.now()});

function matchPlanToProject(model, sourceRooms, spaces) {
  if (!model) return undefined;
  const mapping = new Map(sourceRooms.map((room, index) => [room.id, spaces[index].id]));
  return {...model,
    rooms:model.rooms.map(room => ({...room, id:mapping.get(room.roomRef) ?? room.id})),
    walls:model.walls.map(wall => ({...wall, left:mapping.get(wall.left) ?? wall.left, right:mapping.get(wall.right) ?? wall.right})),
    warnings:model.warnings.map(warning => ({...warning, target:mapping.get(warning.target) ?? warning.target})),
  };
}

// What a read file means for this project. A photo shows the room being asked about. A plan with one room is that
// room, whatever the drawing calls it. A plan with several rooms is the whole home, and only then is the whole home laid out.
function applySpaceFile(state, file, result, {preferReference = false, syncSelection = true, confirmedPhoto, keepPlan = false} = {}) {
  const selected = state.spaces[state.activeSpace];
  const rename = name => {
    const {kind, room, defaults} = namedSpace(name);
    Object.assign(selected, {name, kind, room, defaults, assumed:false});
  };
  if (result.photo) {
    const {photo, mediaId} = result;
    const review = Object.fromEntries(['room','windowType','floorMaterial','wallMaterial'].filter(field => photo[field])
      .map(field => [field, 'suggested']));
    const analysis = {...photo, version:1, source:'photo', review};
    const applied = selected.photoApplied ??= {};
    const previousReview = field => applied[field] && selected.photos
      ?.find(shot => shot.mediaId === applied[field])?.analysis?.review?.[field];
    const canReplaceRoom = !keepPlan && !selected.roomChosenByOwner && !selected.fromBrief &&
      (!selected.name || selected.assumed || preferReference || previousReview('room') === 'suggested');
    if (canReplaceRoom && photo.room && photo.confidence.room === 'high') {
      rename(photo.room);
      applied.room = mediaId;
    }
    if (!keepPlan && !selected.windowChosenByOwner && (!selected.window || previousReview('windowType') === 'suggested')
      && photo.windowType && photo.confidence.windowType === 'high') {
      selected.window = photo.windowType;
      applied.windowType = mediaId;
    }
    (selected.photos ??= []).push({mediaId, name:file.name, analysis});
    Object.assign(selected, {source:'photo', activePhotoId:mediaId, file:file.name, observations:photo.observations});
    for (const field of Object.keys(photoFinishFields)) {
      if (previousReview(field) !== 'confirmed' && photo.confidence[field] === 'high' && photoFinish(field, photo[field])) {
        applied[field] = mediaId;
      }
    }
    for (const field of confirmedPhoto ?? []) confirmPhotoField(selected, analysis, field, mediaId);
  } else {
    const read = mergePlanSpaces(state.spaces, result.rooms);
    if (read.length === 1) {
      const [room] = read;
      if (room !== selected) {
        if (selected.assumed || preferReference) rename(room.name);
        // An estimate (暫估) is not the owner's size: the plan's value replaces it.
        const typed = ['w', 'd'].filter(field => selected.manualDimensions?.has(field)
          || (selected.planRoomName === undefined && Boolean(selected[field]) && !selected.estimated?.has(field)));
        if (!typed.includes('w')) { selected.w = room.w; selected.estimated?.delete('w'); }
        if (!typed.includes('d')) { selected.d = room.d; selected.estimated?.delete('d'); }
        if (selected.sizeText) for (const field of ['w', 'd']) delete selected.sizeText[field];
        selected.unsure = room.unsure && typed.length < 2;
        selected.planRoomName = room.planRoomName;
      }
      Object.assign(selected, {source:'plan', file:file.name, assumed:false});
      state.wholePlan = undefined;
      state.homeModel = matchPlanToProject(result.homeModel, result.rooms, [selected]);
    } else {
      // Rooms the user named that are not on the drawing stay in the project.
      const own = state.spaces.filter(space => space.name && !space.assumed && space.planRoomName === undefined
        && !read.includes(space) && !read.some(item => item.name === space.name));
      read.forEach(room => Object.assign(room, {source:'plan', assumed:false}));
      state.spaces = [...read, ...own];
      state.wholePlan = {name:file.name, rooms:read.length, mediaId:result.mediaId, layoutStatus:result.layoutStatus};
      state.homeModel = matchPlanToProject(result.homeModel, result.rooms, read);
      state.activeSpace = Math.max(0, state.spaces.indexOf(selected));
    }
  }
  if (syncSelection) useSelectedSpace();
}

function styleRequest(brief) {
  return brief.split(/[，。；、\n]/).filter(phrase => !/不要|不想|不喜歡|避免/.test(phrase)).join(' ');
}

// One score per look: what the sentence asks for, plus the picture votes.
function lookScores(state = draft) {
  const wanted = styleRequest(state.idea);
  const scores = palette.map(({keywords}) => keywords.test(wanted) ? 3 : 0);
  for (const {id, style} of allReferences) scores[style] += state.referenceVotes.get(id) ?? 0;
  return scores;
}

function recommendedStyles() {
  return lookScores().map((score, style) => ({style, score})).sort((a,b) => b.score - a.score || a.style - b.style);
}

// Each look's two tags with how sure the votes make us: [mark, tag], liked first.
function guessedTags(state = draft) {
  const counts = looks.map(() => [0, 0]);
  for (const {id, style} of allReferences) {
    const vote = state.referenceVotes.get(id);
    if (vote > 0) counts[style][0]++;
    else if (vote < 0) counts[style][1]++;
  }
  return palette.flatMap(({tags}, style) => {
    const mark = guessMark(...counts[style]);
    return mark ? tags.map(tag => [mark, tag]) : [];
  }).sort(([a], [b]) => '✓?✕'.indexOf(a) - '✓?✕'.indexOf(b));
}

// Voice input, wherever a sentence is asked for. The browser does the recognition.
function voiceButton(field, state, status, onChange = () => {}) {
  const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  const mic = el('button', {type:'button', 'aria-label':'用語音輸入', class:'idea-mic',
    title:'語音由瀏覽器辨識，可能透過網路處理',
    onclick:() => {
      if (!Recognition) { status.textContent = '這個瀏覽器無法辨識語音，可以直接打字。'; field.focus(); return; }
      const speech = new Recognition();
      speech.lang = 'zh-TW';
      mic.disabled = true;
      status.textContent = '正在聆聽…';
      speech.onresult = event => {
        field.value = [state.idea, event.results[0][0].transcript].filter(Boolean).join(' ').slice(0, 800);
        state.idea = field.value;
        if (field.isConnected) onChange();
      };
      speech.onerror = () => { status.textContent = '語音辨識未完成，可以直接打字。'; };
      speech.onend = () => {
        mic.disabled = false;
        if (status.textContent === '正在聆聽…') status.textContent = '';
      };
      try { speech.start(); } catch { speech.onerror(); speech.onend(); }
    }}, IC.mic());
  return mic;
}

function ideaInput(label, placeholder) {
  const field = el('textarea', {maxlength:800, 'aria-label':label, placeholder, rows:3, oninput:() => { draft.idea = field.value; }}, draft.idea);
  return el('div', {class:'idea-input'}, el('div', {class:'idea-input-box'}, field));
}

function ideaPage() {
  return el('section', {class:'idea-shell'},
    phaseNav('idea'),
    el('header', {class:'idea-heading'}, el('h1', {}, '你心中的家，長什麼樣？'),
      el('p', {class:'muted'}, '先從一個空間開始。')),
    el('div', {class:'idea-rooms', role:'group', 'aria-label':'選擇設計空間'}, ideaRooms.map(room =>
      button([el('img', {src:roomScene(room),alt:''}), roomLabels[room] ?? rooms[room]],
        refresh(() => setRoom(room)), room === draft.room))),
    el('div', {class:'idea-choices'},
      el('div', {class:'idea-talk'}, el('h2', {}, '我有想法，直接說'),
        el('div', {class:'idea-examples'}, el('span', {}, '「白色和木頭，要很安靜。」'),
          el('span', {}, '「浴室要有浴缸，乾濕分離。」')),
        ideaInput('說說你想要的家', '例如：白色和木頭，要很安靜'),
        link('下一步：你家的空間', 'space', 'button primary')),
      el('a', {href:href('refine'),class:'idea-reference'},
        el('div', {class:'idea-reference-tiles'}, [photo,'./imagery/reference-bath.jpg','./imagery/reference-kitchen.jpg'].map(src =>
          el('img', {src,alt:''}))),
        el('div', {class:'idea-reference-label'}, el('span', {}, el('h2', {}, '沒什麼想法？看幾張參考'),
          el('p', {}, '選出喜歡和不喜歡的空間。')), IC.arrow()))));
}

// A room is ready to build once it has a name the user gave (or a photo or plan gave) and both floor sizes.
const spaceReady = space => Boolean(space?.name && !space.assumed && space.w && space.d);

// After the look is chosen (swiped, or read from the opening sentence): build the 3D straight away when every named
// room has its sizes, otherwise ask once for what is missing (B4). Nothing is asked about the look again.
function designNext(style) {
  const reference = ownSpaceReferences.get(draft);
  if (reference) {
    prepareOwnSpace(draft);
    applySpaceFile(draft, reference.file, reference.result, {preferReference:!draft.seen3D, confirmedPhoto:reference.confirmed});
    ownSpaceReferences.delete(draft);
  }
  draft.impressionStyle = style;
  finishFocusedSketch(style, proposedSpaces(draft.idea));
  draft.seenSketch = true;
  // #98 (behind the flag): after the look, the same conditions page as the text path, then the generated layout.
  if (generativeFlow()) draft.designStyles = [{index:style, weight:100}];
  const next = generativeFlow() ? 'gather' : designNextPage({fromStyleCard:true});
  if (reference?.media) saveProjects([reference.media]);
  go(next);
}

// Where a project with a chosen look goes next (#80): straight to its 3D. Rooms without sizes use the usual ones and,
// with no room named by a sentence, photo or plan, the living room. Sizes, room type and window are changed on the 3D page.
function designNextPage({fromStyleCard = false} = {}) {
  if (draft.homeModel?.source.kind === 'brief' || !draft.homeModel && !draft.wholePlan && isWholeHomeBrief(draft.idea)) {
    buildBriefPlan();
    return 'layout-preview';
  }
  const named = draft.spaces.filter(space => space.name);
  // A project that has shown its 3D before goes back to it.
  if (named.length && draft.seen3D) {
    if (!draft.spaces[draft.activeSpace]?.name) draft.activeSpace = draft.spaces.indexOf(named[0]);
    useSelectedSpace();
    return 'result';
  }
  if (!named.length) {
    draft.spaces = [Object.assign(applySpaceBrief(namedSpace('客廳'), draft.idea), {assumed:true})];
    draft.activeSpace = 0;
  } else if (!draft.spaces[draft.activeSpace]?.name) draft.activeSpace = draft.spaces.indexOf(named[0]);
  useSelectedSpace();
  draft.sceneMode = 'orbit';
  return (draft.homeModel || !fromStyleCard && wholePlanCheck()) ? 'layout-preview' : 'generating';
}

// The style result card (#79): the look is applied to the user's own room. Before a photo or plan is read the project
// needs its look and one room to read it into: the room the sentence named, else the living room until a photo says otherwise.
function prepareOwnSpace(state) {
  applyBriefSpaces(proposedSpaces(state.idea), state);
  state.spaces = state.spaces.filter(space => space.name);
  if (!state.spaces.length) state.spaces.push(Object.assign(applySpaceBrief(namedSpace('客廳'), state.idea), {assumed:true}));
  if (!state.spaces[state.activeSpace]) state.activeSpace = 0;
}

const ownSpaceReferences = new WeakMap();

function ownSpaceUpload() {
  const state = draft;
  const stage = (file, result) => {
    const preview = {...state, spaces:structuredClone(state.spaces)};
    prepareOwnSpace(preview);
    const media = result.photo || result.rooms?.length > 1 ? spaceUploadMedia(file) : null;
    if (media) result.mediaId = media.id;
    applySpaceFile(preview, file, result, {preferReference:!state.seen3D, syncSelection:false});
    ownSpaceReferences.set(state, {file, result, preview, media, confirmed:new Set()});
    render(false);
  };
  const reference = ownSpaceReferences.get(state);
  const preview = reference?.preview ?? state;
  const selected = preview.spaces[preview.activeSpace];
  const reader = spaceFileReader(state, {fromStyleCard:true, onRead:stage});
  // Wait for the reader to apply the reference before the user starts their design.
  reader.onReadingChange = () => {
    const go = screen.querySelector('.own-space-go');
    if (!go) return;
    const reading = reader.feedback.dataset.uploadState === 'reading';
    go.disabled = reading;
    go.textContent = reading ? '讀檔案中…' : '幫我設計成我的空間';
  };
  const shots = selected?.photos ?? [];
  const active = selected?.source === 'photo'
    ? shots.find(shot => shot.mediaId && shot.mediaId === selected.activePhotoId) ?? shots.at(-1)
    : undefined;
  const planName = selected?.source === 'plan' && (preview.wholePlan?.name ?? selected.file);
  return el('section', {class:'own-space-upload', 'aria-labelledby':'own-space-title'},
    el('h2', {id:'own-space-title'}, '把這個風格放進你的空間'),
    el('div', {class:'own-space-options', role:'group', 'aria-label':'你的空間資料'},
      el('label', {class:'own-space-option', 'data-selected':String(selected?.source === 'photo')},
        reader.input('上傳空間照片', 'image/jpeg,image/png,image/webp'), IC.camera(), el('strong', {}, '上傳空間照片')),
      el('label', {class:'own-space-option', 'data-selected':String(selected?.source === 'plan')},
        reader.input('上傳平面圖', MEDIA.join(',')), IC.upload(), el('strong', {}, '上傳平面圖'))),
    // #95: the same photo check as the 修改空間 panel and the 3D page; sizes and positions are asked for there.
    active && photoCheck(selected, active, {state:preview, blob:reference?.media?.blob, title:photoReadTitle(selected, active),
      onAdopt:reference?.media ? field => {
        if (reader.feedback.dataset.uploadState === 'reading') return;
        reference.confirmed.add(field);
        confirmPhotoField(selected, active.analysis, field, active.mediaId);
        render(false);
      } : null}),
    planName && el('small', {class:'own-space-given'}, '已讀取平面圖：' + planName),
    reader.feedback,
    el('small', {id:'space-image-privacy', class:'muted'}, '沒有也沒關係，先用範例空間。選檔後會送至 AI 讀圖服務。'));
}

// ← and → swipe the top card wherever the focus is, except in a field.
let swipeKey = null;
document.addEventListener('keydown', event => {
  if (!swipeKey || !['ArrowLeft', 'ArrowRight'].includes(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.target.closest?.('input,textarea,select,[contenteditable=true]')) return;
  if (!swipeKey.card.isConnected) { swipeKey = null; return; }
  event.preventDefault();
  swipeKey.fly(event.key === 'ArrowRight' ? 'like' : 'skip');
});

const SWIPE_MIN = 3;   // cards swiped before the look can be chosen

// B3′: no idea yet. One deck of distinct rooms: the card follows the finger and tilts, and flies off when let go past
// the line (right = like, left = skip). The buttons and ←／→ do the same; 上一張 takes the last one back.
// When the deck is done, or after three cards on 「就選這個風格」, the result card offers 「幫我設計成我的空間」 (#79).
function refinePage() {
  const state = draft;
  const history = state.referenceHistory = (state.referenceHistory ?? []).filter(id => styleDeck.some(ref => ref.id === id));
  const swiped = history.length;
  const current = styleDeck.find(ref => !history.includes(ref.id));
  const below = current && styleDeck.find(ref => ref !== current && !history.includes(ref.id));
  const liked = styleDeck.filter(ref => state.referenceVotes.get(ref.id) > 0);
  const top = recommendedStyles()[0].style;
  const leaning = liked.length || state.idea.trim() ? top : null;
  const roomName = ref => roomLabels[ref.room] ?? rooms[ref.room];
  swipeKey = null;

  if (state.referenceChosen || !current) {
    const picture = liked.find(ref => ref.style === top) ?? styleDeck.find(ref => ref.style === top);
    return el('section', {class:'swipe-shell'},
      focusedHeader(0),
      el('div', {class:'swipe-body swipe-result'},
        el('figure', {class:'swipe-result-card'},
          el('img', {src:picture.src, alt:roomName(picture) + '・' + looks[top], draggable:'false'}),
          el('figcaption', {}, el('small', {}, liked.length ? '你的風格' : '還沒有喜歡的，先推薦這個'), el('h1', {tabindex:'-1'}, looks[top]))),
        el('ul', {class:'swipe-features', 'aria-label':looks[top] + '的特徵'}, lookFeatures[top].map(text => el('li', {}, text))),
        state.spaces && ownSpaceUpload(),
        el('div', {class:'swipe-result-actions'},
          button('幫我設計成我的空間', () => {
            // A sample home keeps its own steps.
            if (!state.spaces) { go('space'); return; }
            if (screen.querySelector('.own-space-upload .space-reading')?.dataset.uploadState === 'reading') return;
            designNext(top);
          }, null, 'button primary own-space-go'),
          button('再滑一次', refresh(() => {
            if (entryImageRequest?.state === state) abortSpaceRead();
            ownSpaceReferences.delete(state);
            state.referenceVotes.clear();
            state.referenceSeen.clear();
            state.referenceHistory = [];
            state.referenceChosen = false;
          }), null, 'button secondary'))));
  }

  const card = (ref, isTop) => el('article', {class:'swipe-card', ...(isTop ? {'data-top':'', 'aria-label':looks[ref.style] + '・' + roomName(ref)} : {'aria-hidden':'true'})},
    el('img', {src:ref.src, alt:'', draggable:'false'}),
    el('div', {class:'swipe-card-text'}, el('h2', {}, looks[ref.style]), el('p', {}, ref.title)),
    isTop && el('span', {class:'swipe-stamp', 'data-dir':'like', 'aria-hidden':'true'}, '喜歡'),
    isTop && el('span', {class:'swipe-stamp', 'data-dir':'skip', 'aria-hidden':'true'}, '略過'),
    isTop && !swiped && el('p', {class:'swipe-teach'}, el('span', {}, '‹ 左滑略過'), el('span', {}, '右滑喜歡 ›')));
  const topCard = card(current, true);
  const likeStamp = topCard.querySelector('[data-dir=like]');
  const skipStamp = topCard.querySelector('[data-dir=skip]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let flying = false;
  const focusResult = () => {
    window.scrollTo(0, 0);
    screen.querySelector('.swipe-result-card h1')?.focus({preventScroll:true});
  };
  const record = dir => {
    if (!topCard.isConnected || draft !== state) return;   // the page changed while the card was flying off
    state.referenceVotes.set(current.id, dir === 'like' ? 2 : -1);
    state.referenceSeen.add(current.id);
    history.push(current.id);
    const pressed = document.activeElement?.closest?.('.swipe-controls button')?.dataset.dir;
    render(false);
    // Keyboard and button users keep their place on the same control.
    if (history.length === styleDeck.length) focusResult();
    else if (pressed) screen.querySelector('.swipe-controls [data-dir=' + pressed + ']')?.focus({preventScroll:true});
  };
  const fly = (dir, dy = 0) => {
    if (flying || !topCard.isConnected) return;
    flying = true;
    const sign = dir === 'like' ? 1 : -1;
    (dir === 'like' ? likeStamp : skipStamp).style.opacity = '1';
    topCard.dataset.leaving = dir;
    if (reduced) { record(dir); return; }
    topCard.style.transition = 'transform .3s ease-in, opacity .3s ease-in';
    topCard.style.transform = 'translate(' + sign * (innerWidth * .9 + topCard.offsetWidth) + 'px,' + dy + 'px) rotate(' + sign * 24 + 'deg)';
    topCard.style.opacity = '0';
    setTimeout(() => record(dir), 300);
  };
  swipeKey = {card:topCard, fly};

  // The drag: the card moves with the pointer and tilts; the like／skip mark grows with the distance.
  let start = null;
  let dx = 0, dy = 0;
  const follow = () => {
    topCard.style.transform = 'translate(' + dx + 'px,' + dy * .3 + 'px) rotate(' + dx / 16 + 'deg)';
    const strength = Math.min(1, Math.abs(dx) / 90);
    likeStamp.style.opacity = String(dx > 0 ? strength : 0);
    skipStamp.style.opacity = String(dx < 0 ? strength : 0);
    topCard.dataset.drag = dx > 24 ? 'like' : dx < -24 ? 'skip' : 'none';
  };
  topCard.addEventListener('pointerdown', event => {
    if (flying || event.button > 0) return;
    start = {x:event.clientX, y:event.clientY, t:performance.now()};
    dx = dy = 0;
    topCard.setPointerCapture(event.pointerId);
    topCard.style.transition = 'none';
  });
  topCard.addEventListener('pointermove', event => {
    if (!start) return;
    dx = event.clientX - start.x;
    dy = event.clientY - start.y;
    follow();
  });
  const release = event => {
    if (!start) return;
    const speed = Math.abs(dx) / Math.max(1, performance.now() - start.t);
    start = null;
    const past = Math.abs(dx) > Math.min(110, topCard.offsetWidth * .3) || (speed > .6 && Math.abs(dx) > 40);
    if (event.type === 'pointerup' && past) { fly(dx > 0 ? 'like' : 'skip', dy * .3); return; }
    topCard.style.transition = 'transform .25s ease-out';
    dx = dy = 0;
    follow();
    topCard.style.transform = '';
  };
  topCard.addEventListener('pointerup', release);
  topCard.addEventListener('pointercancel', release);

  const control = (dir, name, icon) => el('button', {type:'button', class:'swipe-vote', 'data-dir':dir, 'aria-label':name, onclick:() => fly(dir)},
    el('span', {'aria-hidden':'true'}, icon()), name);
  const undo = el('button', {type:'button', class:'swipe-undo', 'data-dir':'undo', disabled:!swiped, onclick:refresh(() => {
    const id = history.pop();
    state.referenceVotes.delete(id);
    state.referenceSeen.delete(id);
  })}, IC.undo(), '上一張');
  const remaining = SWIPE_MIN - swiped;
  const hint = el('small', {role:'status', class:'swipe-hint'},
    remaining > 0 ? '再滑 ' + remaining + ' 張就能選風格' : leaning === null ? '還沒有喜歡的，再滑幾張看看' : '');
  const choose = el('button', {type:'button', class:'button primary', disabled:remaining > 0 || leaning === null,
    onclick:() => { state.referenceChosen = true; render(false); focusResult(); }}, '就選這個風格');
  return el('section', {class:'swipe-shell'},
    focusedHeader(0),
    el('div', {class:'swipe-body'},
      el('header', {class:'swipe-heading'},
        el('div', {}, el('h1', {}, '挑選室內風格'), el('p', {class:'swipe-purpose'}, '用參考圖找出你喜歡的風格。')),
        el('span', {class:'muted'}, (swiped + 1) + '／' + styleDeck.length)),
      el('div', {class:'swipe-deck'}, below && card(below, false), topCard),
      el('div', {class:'swipe-controls'}, undo, control('skip', '略過', IC.close), control('like', '喜歡', IC.heart)),
      el('footer', {class:'swipe-footer'},
        el('p', {class:'swipe-leaning', 'aria-live':'polite'}, leaning === null ? '還沒有喜歡的風格' : ['目前偏好：', el('strong', {}, looks[leaning])]),
        choose, hint)));
}

function spaceNext() {
  return el('a', {href:href('generating'),class:'button primary', onclick:() => {
    if (!draft.unlocked) setStyle(recommendedStyles()[0].style);
  }}, '看 3D 與初步報價');
}

function spacePage() {
  if (draft.spaces) return focusedSpacePage();
  return workspaceGrid(planStage({topPill:'範例平面・' + rooms[draft.room], highlightRoom:draft.room}),
    workPanel({page:'space', titleText:'你家的空間',
      body:[
        draft.idea.trim() && el('p', {class:'space-idea'}, draft.idea.trim()),
        el('p', {}, '選一份平面圖、幾張照片，或描述你掌握的空間條件。'),
        startUpload(),
        actions(link('拍幾張照片', 'camera', 'button secondary'), link('直接填空間條件', 'conditions', 'button secondary')),
        el('p', {id:'space-privacy',class:'muted'}, '試玩使用固定範例。選檔只記錄檔名。'),
        draft.source && el('small', {}, '目前來源：' + draft.source.files.join('、')),
      ],
      footer:[link('回到你的想像', 'idea', 'button secondary'), link('先用範例空間', 'read', 'button primary')],
    }));
}

const spaceKinds = [
  [/辦公室|工作室|書房|工作區/, '書房', 6, [3.6, 3.2]],
  [/儲藏室|儲物間|儲物室|倉庫|收納間/, '儲藏室', null, [2.6, 2.4]],
  [/主衛|主浴|客衛|客浴|浴室|衛浴|廁所/, '衛浴', 3, [2.2, 2.3]],
  [/廚房/, '廚房', 2, [3.2, 3.1]],
  [/餐廳|餐室/, '餐廳', 1, [3.8, 3.8]],
  [/主臥|次臥|臥室|房間|睡房/, '臥室', 4, [4, 3.7]],
  [/客廳|起居室/, '客廳', 0, [5.6, 4.7]],
];

function proposedSpaces(text) {
  const whole = isWholeHomeBrief(text);
  const countOf = value => value ? Number(value) || '一二三四五六七八九'.indexOf(value.replace('兩', '二')) + 1 : 0;
  const prefix = whole ? '(?:([1-9一二三四五六七八九兩])\\s*[間個]\\s*)?' : '()';
  const matches = spaceKinds.flatMap(([pattern]) => Array.from(
    text.matchAll(new RegExp(prefix + '(' + pattern.source + ')', 'g')), match => {
      const [, count, name] = match;
      return [match.index, name, countOf(count) || 1];
    }));
  matches.sort(([a], [b]) => a - b);
  const result = new Map();
  matches.forEach(([start, name, count], index) => {
    const before = text.slice(0, start).split(/[，。；、\n]/).at(-1);
    if (result.has(name) || /(?:不要|不想|不用|不做|不含|不需要|排除)[^，。；、\n]*$/.test(before)) return;
    const brief = text.slice(start, matches[index + 1]?.[0] ?? text.length);
    for (let number = 1; number <= count; number++) {
      const label = count === 1 ? name : name + ' ' + number;
      result.set(label, applySpaceBrief(namedSpace(label), brief));
    }
  });
  if (whole) {
    const shorthand = text.normalize('NFKC').match(/([1-9一二三四五六七八九兩])房(?:([1-2一二兩])廳)?/);
    if (shorthand) {
      const bedrooms = countOf(shorthand[1]);
      let available = [...result.values()].filter(space => space.kind === '臥室').length;
      for (let index = 1; available < bedrooms; index++) {
        const name = bedrooms === 1 ? '臥室' : '臥室 ' + index;
        if (result.has(name)) continue;
        result.set(name, namedSpace(name));
        available++;
      }
      if (shorthand[2] && ![...result.values()].some(space => space.kind === '客廳')) result.set('客廳', namedSpace('客廳'));
      if (countOf(shorthand[2]) > 1 && ![...result.values()].some(space => space.kind === '餐廳')) result.set('餐廳', namedSpace('餐廳'));
    }
  }
  if (!result.size && !matches.length) {
    const custom = text.match(/(?:想|要|需要)(?:先)?(?:設計|做|整理|改造)(?:一間|一個)?\s*([^，。；、\n]{1,20}?(?:教室|工作坊|展示間|遊戲區|工作間|門市|陽台|玄關))(?=$|[，。；、\s])/);
    if (custom) result.set(custom[1], applySpaceBrief(namedSpace(custom[1]), text));
  }
  return [...result.values()];
}

function namedSpace(name) {
  const [, kind, room, defaults] = spaceKinds.find(([pattern]) => pattern.test(name)) ?? [null, '自訂空間', null, [4, 3.4]];
  return {id:newSpaceId(), name, kind, room: name === '主衛' || name === '主浴' ? 5 : room, defaults, w:'', d:'', h:'', window:'', source:'manual', file:''};
}

function applySpaceBrief(space, brief) {
  const {len, wid, height} = parseHome(brief);
  for (const [field, value] of [['w',len],['d',wid],['h',height]]) {
    if (value && Number(value) >= LIMITS[field][0] && Number(value) <= LIMITS[field][1]) space[field] = value;
  }
  space.window = /沒(?:有)?窗|無窗/.test(brief) ? '無窗' : (brief.match(/落地窗|半窗|開放通道/)?.[0] ?? space.window);
  space.deskByWindow = /(?:靠窗|窗邊|窗前).{0,10}(?:書桌|長桌|辦公桌|桌子)|(?:書桌|長桌|辦公桌|桌子).{0,10}(?:靠窗|窗邊|窗前)/.test(brief);
  return space;
}

function spaceSize(space) {
  return {...roomSize({len:space.w || space.defaults[0], wid:space.d || space.defaults[1], height:space.h || 2.8}, 5),
    ...(space.roomRef ? {roomRef:space.roomRef} : {})};
}

function useSelectedSpace() {
  const space = draft.spaces[draft.activeSpace];
  setRoom(space.room ?? 0);
  const named = projects.get(projectId);
  named.name = (draft.spaces.map(item => item.name).filter(Boolean).join('、') || '新空間') + (named.origin?.kind === 'conflict' ? CONFLICT_SUFFIX : '');
}

// The first visit has one progress bar: 選風格 → 你的空間 → 完成設計. It ends at the 3D; later pages (unlock, editor,
// drawings, the project page) have none.
function focusedPhases(active, labels = ['選風格','你的空間','完成設計']) {
  if (active >= labels.length) return null;
  return el('ol', {class:'focused-phases','aria-label':'設計階段'},
    labels.map((label,index) =>
      el('li', { ...(index === active ? {'aria-current':'step'} : {}), 'data-done':index < active }, label)));
}

function focusedHeader(step, labels) {
  return el('header', {class:'focus-flow-header'},
    el('a', {href:'#entry','aria-label':'首頁', title:'回首頁'}, brandMark(30)), focusedPhases(step, labels), accountMenu());
}

function focusedFlow(name, step, visual, body, footer) {
  return el('section', {class:'focus-flow ' + name},
    focusedHeader(step, name === 'flow-gather' ? phaseDefs.map(([label]) => label) : undefined),
    visual,
    el('section', {class:'focus-flow-panel'},
      el('div', {class:'focus-flow-content'}, body),
      el('footer', {class:'focus-flow-footer'}, footer)));
}

function projectSpacePicker(label = '換房間') {
  const spaces = draft.spaces;
  if (!spaces || spaces.filter(space => space.name).length < 2) return null;
  return el('select', {class:'project-space-picker','aria-label':label,
    onchange:event => {
      draft.activeSpace = Number(event.target.value);
      useSelectedSpace();
      draft.drawing = 'A-01';
      draft.drawingTab = '平面';
      render(false);
      screen.querySelector('.project-space-picker')?.focus({preventScroll:true});
    }},
    spaces.map((space, index) => space.name && el('option', {
      value:index, selected:index === draft.activeSpace,
    }, space.name)));
}

const designSessions = new WeakMap();
function designInput(space) {
  if (space?.kind !== '客廳') return null;
  const size = focusedRoomGeometry(space);
  return designContext({idea:draft.idea,w:size.w,d:size.d,h:size.h,window:space.window || '',
    hasSofa:Boolean(roomLayout(size).layout.sofa)});
}

function designRoomLabel(space) {
  const size = spaceSize(space);
  const estimated = !space.w || !space.d || !space.h || space.unsure || size.clamped;
  return estimated ? '含估算尺寸 ' + dimensionLabel(size) + '。確認後可用此尺寸產生提案。' : '';
}

function designSnapshot(space, input) {
  return JSON.stringify([input,focusedRoomGeometry(space),baseRoomLook()]);
}

function requestDesign(space, input) {
  const snapshot = designSnapshot(space,input);
  const current = designSessions.get(space);
  if (current?.status === 'loading' && current.snapshot === snapshot) return current;
  const session = {status:'loading',snapshot};
  designSessions.set(space,session);
  session.done = fetch('/api/design-proposal', {
    method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify(input),signal:AbortSignal.timeout(5500),
  }).then(async response => {
    if (!response.ok) throw Error('proposal unavailable');
    const {proposal} = await response.json();
    session.proposal = designProposal(proposal);
    session.status = session.proposal ? 'ready' : 'failed';
  }).catch(() => { session.status = 'failed'; });
  return session;
}

// Where one size of a room comes from: typed or said by the user, read from a plan, or the usual value for that kind of room.
// #98: an estimate (taken on purpose, or a generated home's size the owner never gave) is 暫估, never 你給的.
const SIZE_SOURCES = {typed:'你給的', plan:'平面圖讀的', estimate:'暫估', usual:'常見值'};
const hasPlanRoom = space => space.source === 'plan' || space.planRoomName !== undefined;
function sizeSource(space, field, state = draft) {
  if (!space[field]) return 'usual';
  if (space.manualDimensions?.has(field)) return 'typed';
  if (space.estimated?.has(field)) return 'estimate';
  if (field !== 'h' && hasPlanRoom(space)) {
    return !space.unsure || savedPlanRoomSize(state.homeModel, space.id)?.[field] === Number(space[field])
      ? 'plan' : 'estimate';
  }
  if (space.fromBrief && generatedHome(state)) return 'estimate';
  return 'typed';
}

// B5 and B5′. One room is drawn from what the user gave. The whole home is drawn only from a plan with several rooms.
// The plan is a picture here: moving furniture opens with the subscription.
function buildBriefPlan() {
  // #98: a layout the design service generated is the project's own; the rule-based plan never replaces it.
  if (generatedHome()) return;
  draft.homeModel = wholeHomeFromBrief(draft.spaces.filter(space => space.name && !space.assumed), draft.idea);
}

/* ---------------- #98 新作流程（feature flag ?flow=generative） ----------------
   Board names follow the revised page 11 (2026-12-02): B1 入口 → B2 幾個問題（格局條件; #heard: the design service
   reads the sentence while a few skippable questions are answered, 「我聽懂的」 follows) → B3 挑風格（可合併; #styles:
   1–3 looks, their mix, a sentence of taste, every condition that goes in) → B4 畫圖中 (#composing) → B5 照你說的，
   先畫一版 (#first-draft: a labelled draft with estimated sizes; one sentence corrects it) → C 空間資料 (#gather: each
   room's sizes, photos or plan) → B4 again with the confirmed conditions → C7′ 整戶 / C7 單間 → 3D.
   The style-first entry (E1) joins at C. A failed answer keeps every input and offers 重試; nothing quietly becomes a
   living room. */
const FLOW_KEY = 'interior-design.flow';
try {
  const asked = new URLSearchParams(location.search).get('flow');
  if (asked === 'generative' || asked === 'classic') sessionStorage.setItem(FLOW_KEY, asked);
} catch { /* storage may be off: the flag is then only read from the address */ }
function generativeFlow() {
  const asked = new URLSearchParams(location.search).get('flow');
  if (asked === 'generative' || asked === 'classic') return asked === 'generative';
  try {
    const stored = sessionStorage.getItem(FLOW_KEY);
    if (stored === 'generative' || stored === 'classic') return stored === 'generative';
  } catch { /* The shipped default still works without storage. */ }
  return document.documentElement.dataset.defaultFlow === 'generative';
}
/** A layout the design service made (kind 'brief', converter generative-home/1): kept as it is. */
const generatedHome = (state = draft) => state.homeModel?.source?.kind === 'brief' && state.homeModel.source.converter === GENERATIVE_CONVERTER;
const designJobs = new WeakMap();   // state → {step, status:'pending'|'error', error, controller}

// The six looks of the revised boards. draft.style (0–2) stays for photos and older pages; 3–5 draw on look 0.
const DESIGN_STYLES = [
  ['靜謐橡木', () => image(0)], ['霧灰極簡', () => './imagery/hq-living-fog.jpg'], ['墨綠復古', () => './imagery/hq-living-green.jpg'],
  ['暖光木質', () => './imagery/hq-dining.jpg'], ['日式無印', () => './imagery/hq-living-2.jpg'], ['書牆收納', () => './imagery/hq-study.jpg'],
];
const HOUSEHOLD = ['1 人', '2 人', '2 大 1 小', '2 大 2 小', '有長輩'];
const SECOND_ROOM = ['小孩房', '書房', '客房', '先不決定'];
const MUSTS = DESIGN_PRIORITIES;
const pingText = label => label === '30 以上' ? '30 坪以上' : label + ' 坪';
const AREAS = [['不知道', undefined], ['20', '20'], ['25', '25'], ['30 以上', '30']];
const designStylesOf = state => state.designStyles?.length ? state.designStyles : [{index:state.style ?? 0, weight:100}];
const mainStyle = state => designStylesOf(state).reduce((best, item) => item.weight > best.weight ? item : best).index;
function setDesignStyles(state, styles) {
  const total = styles.reduce((sum, item) => sum + item.weight, 0) || 1;
  // The design service's own normaliser when it is there (design-proposal.js), the same rounding otherwise.
  state.designStyles = typeof designProposalLib.normalizeDesignStyles === 'function' ? designProposalLib.normalizeDesignStyles(styles)
    : styles.map(item => ({index:item.index, weight:Math.round(item.weight / total * 100)}));
  const main = mainStyle(state);
  setStyle(main <= 2 ? main : 0, state);
}

function runDesignStep(state, step, body, onDone) {
  const current = designJobs.get(state);
  if (current?.status === 'pending' && current.step === step) return;
  const controller = new AbortController();
  const job = {step, status:'pending', controller};
  designJobs.set(state, job);
  generateSpace(body, {signal:controller.signal}).then(result => {
    if (designJobs.get(state) !== job) return;
    designJobs.delete(state);
    onDone(result);
    saveProjects();
    if (state === draft) render(false);
  }, error => {
    if (designJobs.get(state) !== job || error.kind === 'aborted') return;
    Object.assign(job, {status:'error', error});
    if (state === draft) render(false);
  });
}

const flowBubble = text => text && el('p', {class:'flow-said'}, text);
const designFailure = (job, retry, ...alternatives) => {
  const {kind, message} = job.error;
  const title = {
    input:'設計條件需要確認', invalid:'這次的結果沒有通過檢查', timeout:'等太久了，還沒有結果', busy:'設計服務目前忙碌',
  }[kind] ?? '現在連不上設計服務';
  return el('div', {class:'flow-failure', role:'alert'},
    el('strong', {}, title),
    el('p', {}, message + ' 你填的內容都還在。'),
    el('div', {class:'flow-failure-actions'}, retry && button('重試', retry, null, 'button primary'), ...alternatives));
};

function manualDesignOption(state, preserveInput) {
  return button('改用手填尺寸', () => {
    preserveInput?.();
    if (!state.spaces?.length && state.briefFor === state.idea) {
      state.spaces = plannedRooms(state).map(room => {
        const space = {...namedSpace(room.name), id:room.id, kind:namedSpace(room.kind || room.name).kind, fromBrief:true};
        applyTextSizeSuggestions(space, room);
        return space;
      });
    }
    // The project's offline workflow survives bookmarks and new tabs; the tab still owns its selected view.
    state.manualLayout = 'editing';
    state.composeRequested = false;
    designJobs.delete(state);
    if (location.hash.startsWith('#composing?')) location.replace(href('gather'));
    else go('gather');
  }, null, 'button secondary');
}

function clarifyDesignIdea(state) {
  const field = el('textarea', {rows:'3', maxlength:'800', 'aria-label':'想設計什麼空間？',
    oninput:event => { state.idea = event.target.value; }}, state.idea);
  const status = el('small', {role:'status', class:'muted'});
  return el('form', {class:'flow-edit-idea', onsubmit:event => {
    event.preventDefault();
    if (!meaningfulIdea(field.value)) { status.textContent = missingIdeaMessage; field.focus(); return; }
    state.idea = field.value.trim();
    state.brief = null;
    designJobs.delete(state);
    saveProjects();
    go('heard');
  }},
  el('label', {}, '補一句想設計的空間', field), status,
  el('div', {class:'flow-failure-actions'},
    el('button', {type:'submit', class:'button primary'}, '確認需求'), manualDesignOption(state)));
}
function progressList(lines, done, busy) {
  return el('ol', {class:'flow-steps', 'aria-label':'進度'}, lines.map((label, index) =>
    el('li', {'data-state':index < done ? 'done' : index === done && busy ? 'busy' : 'todo'},
      el('span', {'aria-hidden':'true'}), label)));
}
const chipGroup = (label, options, isOn, toggle) => el('div', {class:'flow-choice', role:'group', 'aria-label':label},
  options.map(option => el('button', {type:'button', 'aria-pressed':String(isOn(option)), onclick:() => toggle(option)}, option)));

/** The rooms that will be designed, with the second room's use applied (its name and kind). */
/** The brief already has a room for this use (a 書房 read from the sentence): the answer confirms it, nothing is renamed. */
function plannedUse(rooms, use) {
  return rooms.find(room => room.use === use || room.name.includes(use) || (use === '書房' && room.kind === '書房'));
}
function plannedRooms(state) {
  const rooms = (state.brief?.rooms ?? []).map(room => ({...room}));
  const use = state.answers?.secondRoom;
  const existing = use && use !== '先不決定' && plannedUse(rooms, use);
  if (existing) existing.use = use;
  else if (use && use !== '先不決定') {
    const second = rooms.filter(room => /臥/.test(room.name) || room.kind === '臥室')[1];
    if (second) Object.assign(second, {name:use, kind:use === '書房' ? '書房' : '臥室', use});
  }
  // Use sizes found in the owner's words as suggestions. The model's interpretation alone cannot supply a size.
  const said = statedSizes([state.idea ?? '', ...(state.corrections ?? [])], rooms);
  return rooms.map(({w, d, h, ...room}) => ({...room, ...said.get(room.id)}));
}

const dimensionFields = ['w', 'd', 'h'];

function applyTextSizeSuggestions(space, suggestions) {
  space.sizeText ??= {};
  for (const field of dimensionFields) {
    if (hasPlanRoom(space) || measuredAxis(space, field) || sizeGuessApplies(space, field)) continue;
    if (suggestions?.[field] !== undefined) {
      space.sizeText[field] = suggestions[field];
      space[field] = String(suggestions[field]);
      (space.estimated ??= new Set()).add(field);
    } else if (pendingSizeReview(space, field) && space.sizeText[field] !== null) {
      space[field] = '';
      space.estimated.delete(field);
      delete space.sizeText[field];
    }
  }
}
const maxDesignCorrections = 6;
const pendingSizeReview = (space, field) => space.estimated?.has(field) && Boolean(space[field])
  && (space.sizeText?.[field] === null || space.sizeText?.[field] === Number(space[field]));
const textSizeValues = room => Object.fromEntries(dimensionFields.filter(field => room[field] !== undefined).map(field => [field, room[field]]));

// Earlier previews saved text suggestions as if they were hand-entered. Recheck matching values on returning to C.
function reviewSavedTextSizes(state) {
  const originalSpaces = (state.spaces ?? []).filter(space => space.fromBrief && space.draftSize);
  const legacySpaces = originalSpaces.filter(space => !space.sizeText);
  if (!legacySpaces.length) return;
  const suggestions = new Map(plannedRooms(state).map(room => [room.id, room]));
  const originalRooms = new Map(suggestions);
  for (const {id, name, kind} of originalSpaces) originalRooms.set(id, {id, name, kind});
  const corrections = (state.corrections ?? []).slice(-maxDesignCorrections);
  const texts = [state.idea ?? '', ...corrections];
  // The first visit to C could be after any of these revisions. Old B5 kept that first geometry on later visits.
  const roomHistory = [...originalRooms.values()];
  const legacy = texts.map((_, index) => legacyStatedSizes(texts.slice(0, index + 1), roomHistory));
  for (const space of legacySpaces) {
    space.sizeText = {};
    const fromPlan = hasPlanRoom(space);
    const planSizes = fromPlan ? savedPlanRoomSize(state.homeModel, space.id) : undefined;
    for (const field of dimensionFields) {
      if (!space.manualDimensions?.has(field) || !space[field]) continue;
      const saved = Number(space[field]);
      const initial = Number(space.draftSize[field]);
      const hasInitial = Number.isFinite(initial) && initial > 0;
      if (hasInitial && initial !== saved) continue; // An edit to the field, even if a later sentence repeats it.
      const previousValues = legacy.map(sizes => sizes.get(space.id)?.[field]);
      const found = previousValues.includes(saved);
      // Once the correction list is full, the sentence that supplied the first draft may have been dropped.
      const historyMayBeIncomplete = corrections.length === maxDesignCorrections;
      if (!found && !(hasInitial && historyMayBeIncomplete)) continue;
      const followsFirstText = previousValues[0] === saved && !historyMayBeIncomplete && previousValues.every(Number.isFinite);
      space.manualDimensions.delete(field);
      const planValue = planSizes?.[field];
      const [min, max] = generativeDimensionLimits(field, space.kind);
      if (followsFirstText && hasInitial && planValue >= min && planValue <= max) {
        space[field] = String(planValue);
        space.estimated?.delete(field);
        continue;
      }
      const suggestion = suggestions.get(space.id);
      const latest = suggestion?.[field];
      // A correction can repeat a model estimate the owner had already typed. Keep that older number if the order is unclear.
      const canRefreshText = !fromPlan && hasInitial && Boolean(suggestion)
        && (followsFirstText || found && latest === saved);
      const value = canRefreshText ? latest : saved;
      if (value !== undefined) {
        space[field] = String(value);
        (space.estimated ??= new Set()).add(field);
        // Null marks a retained old value whose source could not be recovered.
        space.sizeText[field] = canRefreshText ? value : null;
      } else {
        space[field] = '';
        space.estimated?.delete(field);
      }
    }
  }
}
/** Every condition the design service is given, in one place: shown on B3 and B5, sent with each generate. */
function designConditions(state, rooms, scopedPlan = false) {
  const answers = state.answers ?? {};
  const musts = answers.musts ?? [];
  const kitchen = rooms.find(room => room.kind === '廚房' || room.name === '廚房');
  const living = rooms.find(room => room.kind === '餐廳' || room.name === '餐廳') ?? rooms.find(room => room.kind === '客廳' || room.name === '客廳');
  return {
    rooms,
    ...(answers.areaPing ? {areaPing:Number(answers.areaPing)} : {}),
    ...(answers.household ? {household:answers.household} : {}),
    roomUses:rooms.filter(room => room.use).map(room => ({id:room.id, use:room.use})),
    preferences:scopedPlan ? musts : [...musts, ...(state.corrections ?? [])],
    stylePreferences:state.stylePreferences ?? [],
    // An open kitchen the owner asked for is a real opening, not a suggestion.
    ...(() => {
      const doors = [...(state.brief?.requiredDoors ?? []).filter(door => rooms.some(room => room.id === door.from) && rooms.some(room => room.id === door.to))];
      if (musts.includes('開放式廚房') && kitchen && living && !doors.some(door => [door.from, door.to].includes(kitchen.id) && [door.from, door.to].includes(living.id))) {
        doors.push({from:kitchen.id, to:living.id, kind:'opening'});
      }
      return doors.length ? {requiredDoors:doors} : {};
    })(),
    ...(typeof state.brief?.allowCorridor === 'boolean' ? {allowCorridor:state.brief.allowCorridor} : {}),
  };
}
function conditionList(state, rooms = plannedRooms(state), scopedPlan = false, draftPhase = true) {
  const answers = state.answers ?? {};
  const styles = designStylesOf(state).map(item => DESIGN_STYLES[item.index][0] + ' ' + item.weight + '%').join('、');
  const uses = rooms.filter(room => room.use).map(room => room.name + (room.name === room.use ? '' : '→' + room.use));
  return el('dl', {class:'flow-conditions'}, [
    scopedPlan ? ['空間來源', '所選平面圖'] : state.idea && ['你說的', state.idea],
    ['空間', rooms.map(room => room.name + (room.w && room.d ? ' ' + room.w + '×' + room.d + (draftPhase ? '（暫估）' : '') : '')).join('、') || '待補'],
    uses.length > 0 && ['用途', uses.join('、')],
    ['住幾人', answers.household || '略過'],
    ['約幾坪', answers.area ? (answers.areaPing ? pingText(answers.area) : '不知道') : '略過'],
    ['一定要有', (answers.musts ?? []).join('、') || '略過'],
    ['風格', styles],
    ['想要的感覺', (state.stylePreferences ?? []).join('；') || '—'],
    !scopedPlan && (state.corrections ?? []).length > 0 && ['補充', state.corrections.join('；')],
  ].filter(Boolean).flatMap(([term, value]) => [el('dt', {}, term), el('dd', {}, value)]));
}

/** B2's sketch of what was heard. Set `briefDiagram` (a pure function returning an SVG string) to draw it; it says
 *  plainly that the real layout comes later (B4). */
function briefDiagramView(rooms, answers = {}) {
  const drawing = briefDiagram(rooms, {household:answers.household, areaPing:answers.areaPing ? Number(answers.areaPing) : undefined, preferences:answers.musts ?? []});
  return drawing && el('figure', {class:'flow-brief-diagram'}, svg(drawing), el('figcaption', {}, '示意：格局在下一步才會畫出來'));
}
// B2 幾個問題: the sentence is read in the background while the questions are answered; every one can be skipped.
function heardPage() {
  const state = draft;
  state.answers ??= {musts:[]};
  const job = designJobs.get(state);
  const hasIdea = meaningfulIdea(state.idea);
  const ask = () => runDesignStep(state, 'understand', {step:'understand', idea:state.idea}, brief => { state.brief = brief; state.briefFor = state.idea; });
  if (hasIdea && (!state.brief || state.briefFor !== state.idea) && !job) ask();
  const pending = designJobs.get(state);
  const answer = change => { change(state.answers); saveProjects(); render(false); };
  const brief = state.briefFor === state.idea ? state.brief : null;
  const rooms = brief ? plannedRooms(state) : [];
  const heard = el('aside', {class:'focus-flow-visual flow-heard-panel', 'aria-labelledby':'flow-heard-title'},
    el('h2', {id:'flow-heard-title'}, '我聽懂的'),
    flowBubble(state.idea),
    !hasIdea || (brief && !rooms.length)
      ? [el('p', {class:'flow-summary'}, '還不知道要設計哪個空間。'), clarifyDesignIdea(state)]
      : pending?.status === 'error'
      ? [designFailure(pending, () => { designJobs.delete(state); render(false); }), clarifyDesignIdea(state)]
      : !brief ? [progressList(['聽懂你要的空間', '整理房間與生活需求'], 0, true), el('small', {class:'muted'}, '可以先回答右邊的問題。')]
      : [el('p', {class:'flow-summary'}, brief.scope === 'home' ? '整戶・' + rooms.length + ' 個空間' : brief.scope === 'room' ? '單一空間' : '範圍還不確定'),
        // Slot for the brief diagram (Owner: briefDiagram(rooms, {household, areaPing, preferences}) → SVG string).
        briefDiagramView(rooms, state.answers),
        el('ul', {class:'flow-chips', 'aria-label':'要設計的空間'}, rooms.map((room, index) => el('li', {}, el('span', {}, room.name),
          room.w && room.d ? el('small', {}, room.w + ' × ' + room.d + ' 公尺（到空間資料核對）') : el('small', {}, '尺寸待補'),
          brief.rooms.length > 1 && el('button', {type:'button', 'aria-label':'拿掉' + room.name, onclick:() => answer(() => {
            brief.rooms.splice(index, 1);
            state.brief = pruneBrief(brief);
          })}, '×')))),
        el('ul', {class:'flow-heard-facts'}, [state.answers.household && '住 ' + state.answers.household,
          state.answers.area && (state.answers.areaPing ? '約 ' + pingText(state.answers.area) : '坪數不知道'),
          ...(state.answers.musts ?? []), ...brief.needs].filter(Boolean).map(text => el('li', {}, text))),
        brief.questions.length > 0 && el('div', {class:'flow-questions'}, el('strong', {}, '還想確認'), el('ul', {}, brief.questions.map(question => el('li', {}, question))))]);
  return focusedFlow('flow-heard', 0, heard, [
    el('h1', {tabindex:'-1'}, '幾個問題，讓格局更準'),
    el('p', {class:'space-hint'}, '每一題都可以跳過。'),
    el('h2', {class:'flow-q'}, '住幾人？'), chipGroup('住幾人', HOUSEHOLD, option => state.answers.household === option,
      option => answer(answers => { answers.household = answers.household === option ? undefined : option; })),
    el('h2', {class:'flow-q'}, '第二間房做什麼？'), chipGroup('第二間房', SECOND_ROOM, option => state.answers.secondRoom === option,
      option => answer(answers => { answers.secondRoom = answers.secondRoom === option ? undefined : option; })),
    brief && state.answers.secondRoom && state.answers.secondRoom !== '先不決定' && plannedUse(brief.rooms, state.answers.secondRoom)
      && el('small', {class:'flow-q-note', role:'status'}, '已規劃' + state.answers.secondRoom + '，保留原本房數'),
    el('h2', {class:'flow-q'}, '一定要有（可複選）'), chipGroup('一定要有', MUSTS, option => (state.answers.musts ?? []).includes(option),
      option => answer(answers => { answers.musts = (answers.musts ?? []).includes(option) ? answers.musts.filter(item => item !== option) : [...(answers.musts ?? []), option]; })),
    el('h2', {class:'flow-q'}, '大約幾坪？'), chipGroup('大約幾坪', AREAS.map(([label]) => label), option => state.answers.area === option,
      option => answer(answers => {
        answers.area = answers.area === option ? undefined : option;
        answers.areaPing = answers.area ? AREAS.find(([label]) => label === answers.area)[1] : undefined;
      })),
  ], (rooms.length > 0 || (hasIdea && !brief && pending?.status !== 'error')) && el('div', {class:'space-actions'},
    link('略過，直接挑風格', 'styles', 'text-link'),
    button(rooms.length ? '下一步：挑風格' : '還在整理你說的…', () => { if (rooms.length) go('styles'); }, null, 'button primary')));
}

// B3 挑風格（可合併）: one to three looks, how much of each, a sentence of taste, and the whole list of what goes in.
function stylesPage() {
  const state = draft;
  if (!state.brief) { location.replace(href('heard')); return el('div'); }
  const chosen = designStylesOf(state);
  const update = styles => { setDesignStyles(state, styles); saveProjects(); render(false); };
  const toggle = index => {
    const on = chosen.find(item => item.index === index);
    if (on) { if (chosen.length > 1) update(chosen.filter(item => item !== on)); }
    else if (chosen.length < 3) {
      // A new look starts as an even share; the sliders then set the mix.
      const next = [...chosen, {index, weight:0}];
      update(next.map(item => ({...item, weight:100 / next.length})));
    }
    // The page is rebuilt: the keyboard stays on the card that was pressed.
    screen.querySelector('.flow-look[data-look="' + index + '"]')?.focus({preventScroll:true});
  };
  const taste = el('input', {type:'text', maxlength:'60', placeholder:'例如：再暖一點，不要太灰', 'aria-label':'想要的感覺'});
  const keepTaste = () => {
    const text = taste.value.trim();
    if (!text) return false;
    state.stylePreferences = [...(state.stylePreferences ?? []), text].slice(-6);
    return true;
  };
  const addTaste = () => {
    if (!keepTaste()) return;
    saveProjects();
    render(false);
  };
  const main = mainStyle(state);
  // Ordered for this home by the design service's helper when it is there (design-proposal.js); the first two say 推薦.
  const order = typeof designProposalLib.recommendGenerativeStyles === 'function'
    ? designProposalLib.recommendGenerativeStyles({idea:state.idea, household:state.answers?.household, secondRoom:state.answers?.secondRoom,
      preferences:state.answers?.musts ?? [], needs:state.brief?.needs ?? []}) : DESIGN_STYLES.map((_, index) => index);
  return focusedFlow('flow-styles', 0,
    el('div', {class:'focus-flow-visual flow-visual'}, el('img', {src:DESIGN_STYLES[main][1](), alt:DESIGN_STYLES[main][0] + '（示意）'}),
      el('span', {class:'flow-visual-pill'}, '主風格：' + DESIGN_STYLES[main][0])),
    [
      el('h1', {tabindex:'-1'}, '挑 1–3 個風格'),
      el('p', {class:'space-hint'}, '選了兩三個，可以調各佔多少。'),
      el('div', {class:'flow-look-row', role:'group', 'aria-label':'推薦風格'}, order.map((index, rank) => {
        const [name, picture] = DESIGN_STYLES[index];
        return el('button', {type:'button', class:'flow-look', 'data-look':String(index), 'aria-pressed':String(chosen.some(item => item.index === index)), onclick:() => toggle(index)},
          el('img', {src:picture(), alt:''}), el('span', {}, name, rank < 2 && el('small', {class:'flow-recommended'}, '推薦')));
      })),
      chosen.length > 1 && el('div', {class:'flow-mix', role:'group', 'aria-label':'風格比例'}, chosen.map(item => el('label', {},
        el('span', {}, DESIGN_STYLES[item.index][0]),
        el('input', {type:'range', min:'10', max:'90', step:'10', value:String(item.weight), 'aria-label':DESIGN_STYLES[item.index][0] + '比例',
          onchange:event => update(chosen.map(other => other === item ? {...other, weight:Number(event.target.value)}
            : {...other, weight:Math.max(10, (100 - Number(event.target.value)) / (chosen.length - 1))}))}),
        el('output', {}, item.weight + '%')))),
      el('div', {class:'flow-taste'}, taste, button('加上', addTaste, null, 'pill-btn')),
      (state.stylePreferences ?? []).length > 0 && el('ul', {class:'flow-chips', 'aria-label':'想要的感覺'}, state.stylePreferences.map((text, index) => el('li', {},
        el('span', {}, text), el('button', {type:'button', 'aria-label':'拿掉：' + text, onclick:() => { state.stylePreferences.splice(index, 1); saveProjects(); render(false); }}, '×')))),
      el('section', {class:'flow-sent', 'aria-labelledby':'flow-sent-title'}, el('h2', {id:'flow-sent-title'}, '會帶進設計的條件'), conditionList(state)),
    ],
    el('div', {class:'space-actions'}, link('‹ 改問題', 'heard', 'text-link'),
      plannedRooms(state).length
        ? button('照這些畫一版', () => { keepTaste(); state.composePhase = 'draft'; state.composeRequested = true; designJobs.delete(state); go('composing'); }, null, 'button primary')
        : [link('先補要設計的空間', 'heard', 'button primary'), manualDesignOption(state, keepTaste)]));
}

// B4 畫圖中: one request; each line says what really happened. phase 'draft' (from B3, B5) or 'confirmed' (from C).
function composingPage() {
  const state = draft;
  const phase = state.composePhase === 'draft' ? 'draft' : 'confirmed';
  const runningJob = designJobs.get(state);
  const preliminaryRooms = phase === 'draft' ? plannedRooms(state) : [];
  const base = phase === 'draft' ? preliminaryRooms.map(({w, d, h, ...room}) => room) : state.spaces.filter(space => space.name).map(space => {
    const finishes = photoFinishLook(space, roomEdits(space, state));
    const shot = (space.photos ?? []).find(item => item.mediaId === space.activePhotoId) ?? space.photos?.at(-1);
    // Only the owner's sizes and plan readings can constrain the geometry.
    const hard = field => Boolean(space[field]) && (space.manualDimensions?.has(field) || sizeSource(space, field, state) === 'plan');
    return {id:space.id, name:space.name, kind:space.kind, ...(space.use ? {use:space.use} : {}),
      ...Object.fromEntries(dimensionFields.filter(hard).map(field => [field, Number(space[field])])), ...(space.window ? {window:space.window} : {}),
      ...(finishes.floor || finishes.wall ? {materials:{...(finishes.floor ? {floor:shot?.analysis?.floorMaterial} : {}), ...(finishes.wall ? {wall:shot?.analysis?.wallMaterial} : {})}} : {}),
      ...(shot?.analysis ? {observations:[...(shot.analysis.largeFurniture ?? []).map(piece => piece.label), ...(shot.analysis.observations ?? [])].slice(0, 12)} : {})};
  });
  const job = runningJob ?? (base.length ? null : {
    status:'error', error:new GenerateError('input', '先補上要設計的房間，或改用手填尺寸。'),
  });
  const measuredPlan = phase === 'confirmed' && state.homeModel?.source?.kind === 'plan';
  const conditions = {...designConditions(state, base, measuredPlan), ...(measuredPlan ? {homeModel:state.homeModel} : {})};
  const sizeHints = measuredPlan ? [] : (phase === 'draft' ? preliminaryRooms : state.spaces.filter(space => space.name)).flatMap(space => {
    const planEstimate = field => field !== 'h' && hasPlanRoom(space) && space.unsure && sizeSource(space, field, state) === 'estimate';
    const axes = phase === 'draft' ? textSizeValues(space)
      : Object.fromEntries(dimensionFields.filter(field => pendingSizeReview(space, field) || sizeGuessApplies(space, field) || photoEstimateApplies(space, field) || planEstimate(field))
        .map(field => [field, Number(space[field])]));
    return Object.keys(axes).length ? [{id:space.id, ...axes}] : [];
  });
  if (sizeHints.length) conditions.sizeHints = sizeHints;
  // A measured plan scopes the brief to the selected rooms. The style-first entry may have no original brief.
  const brief = !measuredPlan && state.brief ? {...state.brief, rooms:state.brief.rooms.map(({w, d, h, ...room}) => room)} : {scope:base.length > 1 ? 'home' : 'room',
    summary:'先選了' + designStylesOf(state).map(item => DESIGN_STYLES[item.index][0]).join('＋') + '風格，要設計' + base.map(room => room.name).join('、'),
    rooms:base.map(({id, name, kind}) => ({id, name, kind})), needs:[], questions:[]};
  const styles = designStylesOf(state);
  const compositionAddress = location.hash;
  const ask = () => runDesignStep(state, 'generate', {step:'generate', phase, ...(!measuredPlan ? {idea:state.idea ?? ''} : {}), brief, styleIndex:mainStyle(state), styles, conditions}, result => {
    state.composeRequested = false;
    if (location.hash !== compositionAddress || draft !== state) return;
    delete state.manualLayout;
    if (phase === 'draft') {
      state.firstDraft = {at:Date.now(), rooms:result.rooms, homeModel:result.homeModel, notes:result.notes, styles};
      go('first-draft');
      return;
    }
    // A plan with its own scale stays the layout; otherwise the generated home is the project's model.
    if (state.homeModel?.source?.kind !== 'plan' && result.homeModel) state.homeModel = result.homeModel;
    const byId = new Map(state.spaces.map(space => [space.id, space]));
    for (const room of result.rooms) {
      const space = byId.get(room.id);
      if (!space) continue;
      for (const field of dimensionFields) {
        if (room[field] && !space.manualDimensions?.has(field) &&
            (!hasPlanRoom(space) || (!measuredPlan && sizeSource(space, field, state) === 'estimate'))) {
          // Once generation changes an axis, its number comes from the new design.
          if (Number(room[field]) !== Number(space[field])) {
            if (space.sizeGuessDimensions) delete space.sizeGuessDimensions[field];
            if (space.sizeText) delete space.sizeText[field];
          }
          space[field] = String(room[field]); (space.estimated ??= new Set()).add(field);
        }
      }
      // Its own finishes, kept apart from the editor's AI proposal (space.aiProposal).
      if (room.finishes) space.generatedFinishes = room.finishes;
      if (room.window && !space.window) space.window = room.window;
    }
    state.generated = {at:Date.now(), styleIndex:state.style, styles, notes:result.notes};
    // C7′ only for a whole home read from an uploaded plan; otherwise C7: the room checked in C (its photo or typed
    // sizes), in plan view, with the other concept rooms still a switch away.
    const wholePlan = wholePlanChosen(state);
    const checked = state.spaces.findIndex(space => space.source === 'photo' || space.manualDimensions?.size);
    state.activeSpace = Math.max(0, checked);
    state.sceneMode = wholePlan ? 'orbit' : 'plan';
    useSelectedSpace();
    go(wholePlan ? 'layout-preview' : 'result');
  });
  // Opened again after it finished (a reload, the back button): show the result instead of asking again.
  const done = phase === 'draft' ? state.firstDraft : state.generated;
  if (!runningJob && !state.composeRequested && state.manualLayout) {
    const next = state.manualLayout === 'ready' && done ? (wholePlanChosen(state) ? 'layout-preview' : 'result') : 'gather';
    location.replace(href(next));
    return el('div');
  }
  if (!runningJob && !state.composeRequested && done) { location.replace(href(phase === 'draft' ? 'first-draft' : wholePlanChosen(state) ? 'layout-preview' : 'result')); return el('div'); }
  if (!runningJob && state.composeRequested === false && base.length) {
    location.replace(href(phase === 'draft' ? 'styles' : 'gather'));
    return el('div');
  }
  if (!job) { ask(); return composingPage(); }
  const lines = phase === 'draft' ? ['整理你說的與選的風格', '排出初稿格局', '放進家具與材質'] : ['整理你的尺寸與照片', '排出格局與門窗', '套上你選的風格', '檢查尺寸與動線'];
  return focusedFlow('flow-composing', phase === 'draft' ? 0 : 1,
    el('div', {class:'focus-flow-visual flow-visual flow-visual-wait'}, el('img', {src:DESIGN_STYLES[mainStyle(state)][1](), alt:''}),
      el('div', {class:'flow-wait-card', role:'status'}, el('strong', {}, job.status === 'error' ? '還沒畫好' : phase === 'draft' ? '正在畫你說的空間' : '正在把空間蓋出來'),
        job.status !== 'error' && el('small', {}, base.length + ' 個空間・' + styles.map(item => DESIGN_STYLES[item.index][0]).join('＋')))),
    [
      el('h1', {class:'sr-only'}, phase === 'draft' ? '畫初稿' : '生成格局'),
      job.status === 'error'
        ? (job.error.kind === 'input' && phase === 'draft'
          ? el('div', {}, designFailure(job, null), clarifyDesignIdea(state))
          : designFailure(job, job.error.kind !== 'input' && (() => { designJobs.delete(state); render(false); }),
            link(phase === 'draft' ? '回去改風格' : '回去改條件', phase === 'draft' ? 'styles' : 'gather', 'button secondary'),
            manualDesignOption(state)))
        : progressList(lines, 1, true),
      el('section', {class:'flow-sent', 'aria-labelledby':'flow-sending-title'}, el('h2', {id:'flow-sending-title'}, '送去設計的條件'),
        conditionList(state, phase === 'draft' ? preliminaryRooms : base, measuredPlan, phase === 'draft'),
        sizeHints.length > 0 && el('p', {class:'muted'}, '暫估尺寸會用在排圖，可能隨格局與動線調整。')),
    ],
    el('small', {class:'muted'}, job.status === 'error' ? '問題的答案、風格和照片都還在。' : '模型在雲端運算，好了會自動打開。'));
}

/** C7′ is for a plan read from an upload with more than one of its rooms chosen; one chosen room is C7. */
function wholePlanChosen(state) {
  return state.homeModel?.source?.kind === 'plan' && state.homeModel.rooms.length > 1 && state.spaces.filter(space => space.source === 'plan').length > 1;
}

/** A draft room laid out as the 3D draws it: the home model's own geometry, the room's generated furniture, and
 *  only the pieces that fit the real outline (fitToShape lists the ones that do not). */
function draftRoomLayout(room, home) {
  const kind = namedSpace(room.kind || room.name).kind;
  const finishes = room.finishes ?? {};
  const modeled = home?.rooms.find(item => item.id === room.id && item.type !== '走道');
  const geometry = modeled ? roomGeometry(home, modeled.id, {space:kind}) : {w:Number(room.w) || 3.6, d:Number(room.d) || 3, h:2.8, space:kind};
  const result = roomLayout({...geometry, space:kind, h:Number(room.h) || geometry.h,
    ...(typeof finishes.kitchenIsland === 'boolean' ? {openKitchen:finishes.kitchenIsland} : {}),
    deskByWindow:finishes.desk === 'window', designFurniture:finishes});
  const misfit = new Set((geometry.shape ? fitToShape(geometry, result) : []).map(item => item?.key ?? item));
  const layout = result.layout;
  const pieces = [...(layout.fixtures ?? []), ...Object.values(layout).filter(value => value && typeof value === 'object' && !Array.isArray(value))]
    .filter(piece => !misfit.has(piece.key));
  return {kind, layout, pieces};
}
/** What a generated room asks for and whether it is really in the draft: placed pieces and the home's openings. */
function designItemsOf(room, home, rooms = []) {
  const finishes = room.finishes ?? {};
  const {kind, layout, pieces} = draftRoomLayout(room, home);
  const has = type => pieces.some(piece => piece.t === type);
  const seats = pieces.filter(piece => piece.diningSeat || piece.t === 'dchair').length;
  // An opening between the kitchen and the living or dining room, read from the home's walls.
  const openTo = other => (home?.openings ?? []).some(opening => opening.kind === 'opening' && (home.walls ?? []).some(wall => wall.id === opening.wall
    && [wall.left, wall.right].includes(room.id) && [wall.left, wall.right].includes(other.id)));
  const neighbours = rooms.filter(other => ['客廳', '餐廳'].includes(namedSpace(other.kind || other.name).kind));
  return [
    finishes.kitchenIsland && {must:'開放式廚房', label:'料理中島', placed:has('island')},
    finishes.kitchenIsland && kind === '廚房' && neighbours.length > 0 && {must:'開放式廚房', label:'通往客餐廳的開口', placed:neighbours.some(openTo)},
    // A work desk is wherever the layout put one: by the window, or at the side (layout.desk.side).
    finishes.desk && finishes.desk !== 'none' && {must:'在家工作', label:'工作桌', placed:has('desk') || Boolean(layout.desk && pieces.includes(layout.desk))},
    finishes.tableSeats && {must:'大餐桌', label:finishes.tableSeats + ' 人餐桌', placed:seats >= finishes.tableSeats},
    finishes.bunkBed && {label:'上下舖', placed:Boolean(layout.bed?.bunk)},
    finishes.petPerch && {must:'養寵物', label:'寵物跳台', placed:has('petPerch')},
    finishes.storageWall && {must:'很多收納', label:'收納牆', placed:has('storageWall')},
  ].filter(Boolean).map(item => ({...item, room:room.name}));
}

let draftView = '3d';
// The room on screen, per draft (room ids such as "study" repeat across projects).
const firstDraftRooms = new WeakMap();
// B5 照你說的，先畫一版: the draft says it is a draft; the rooms switch (客廳／書房／主臥…); one sentence corrects it;
// 「用我家的尺寸畫」 goes on to C.
function firstDraftPage() {
  const state = draft;
  const draftDesign = state.firstDraft;
  if (!draftDesign) { location.replace(href('styles')); return el('div'); }
  const home = draftDesign.homeModel;
  const musts = state.answers?.musts ?? [];
  const rooms = draftDesign.rooms.filter(room => namedSpace(room.kind || room.name).kind !== '走道');
  if (!rooms.some(room => room.id === firstDraftRooms.get(draftDesign))) firstDraftRooms.set(draftDesign, rooms[0]?.id ?? null);
  const firstDraftRoom = firstDraftRooms.get(draftDesign);
  const allItems = draftDesign.rooms.flatMap(room => designItemsOf(room, home, draftDesign.rooms));
  const mustPlaced = must => allItems.some(item => item.placed && item.must === must);
  // The lists speak for the room on screen; the musts are counted over the whole draft.
  const roomLists = id => {
    const current = rooms.find(room => room.id === id);
    const items = current ? designItemsOf(current, home, draftDesign.rooms) : allItems;
    const placed = items.filter(item => item.placed), missed = items.filter(item => !item.placed);
    return [
      current && placed.length + missed.length === 0 && el('p', {class:'muted'}, current.name + '照風格先放基本家具。'),
      placed.length > 0 && el('section', {class:'flow-sent'}, el('h2', {}, '這版放進了'),
        el('ul', {class:'flow-notes flow-placed'}, placed.map(item => el('li', {}, item.room + '：' + item.label)))),
      missed.length > 0 && el('section', {class:'flow-sent flow-missed'}, el('h2', {}, '需要調整'),
        el('ul', {class:'flow-notes'}, missed.map(item => el('li', {}, item.room + '：' + item.label + '（這個大小還放不下，或目前還畫不出來）')))),
    ].filter(Boolean);
  };
  const listHost = el('div', {class:'flow-room-lists', 'aria-live':'polite'}, ...roomLists(firstDraftRoom));
  // Switching moves the selection in place: the 3D stays mounted (its camera too), the plan and lists follow.
  const pick = id => {
    if (!rooms.some(room => room.id === id)) return;
    firstDraftRooms.set(draftDesign, id);
    homeScene?.setSelectedRoom?.(id);
    screen.querySelectorAll('.flow-room-tabs [data-room]').forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.room === id)));
    screen.querySelector('.flow-draft-plan')?.replaceChildren(svg(wholeHomePlan(home, id)));
    listHost.replaceChildren(...roomLists(id));
  };
  const fix = el('input', {type:'text', maxlength:'80', placeholder:'例如：書房要大一點，廚房加中島', 'aria-label':'想改什麼？'});
  const redraw = () => {
    const text = fix.value.trim();
    if (!text) { fix.focus(); return; }
    state.corrections = [...(state.corrections ?? []), text].slice(-maxDesignCorrections);
    state.composePhase = 'draft';
    state.composeRequested = true;
    designJobs.delete(state);
    go('composing');
  };
  // The draft in 3D (the shared whole-home component, lazily) with its plan one tap away; no WebGL, the plan stays.
  const plan = home ? el('div', {class:'flow-draft-plan', onclick:event => {
    const id = event.target.closest?.('[data-plan-room]')?.dataset.planRoom;
    if (id && rooms.some(room => room.id === id)) pick(id);
  }}, svg(wholeHomePlan(home, firstDraftRoom))) : el('ul', {class:'flow-draft-rooms'}, draftDesign.rooms.map(room => el('li', {}, el('strong', {}, room.name),
    room.w && room.d ? el('small', {}, '約 ' + room.w + ' × ' + room.d + ' 公尺') : el('small', {}, '尺寸待補'))));
  const holder = home && draftView === '3d' && el('div', {class:'whole-home-3d', role:'group', 'aria-label':'初稿 3D'}, el('p', {role:'status', class:'muted'}, '正在打開初稿 3D…'));
  // Back to the plan of the same draft with a short note; the keyboard returns to the room tab or view switch it was on.
  const back = message => {
    const active = document.activeElement;
    const hadFocus = active && active !== document.body && screen.contains(active);
    const room = active?.dataset?.room;
    homeScene?.dispose?.(); homeScene = undefined; draftView = 'plan'; render(false);
    if (message) screen.querySelector('.flow-draft-note')?.replaceChildren(message);
    if (!hadFocus) return;
    const target = room ? screen.querySelector('.flow-room-tabs [data-room="' + CSS.escape(room) + '"]') : null;
    (target ?? screen.querySelector('.flow-draft-toggle [aria-pressed="true"]'))?.focus({preventScroll:true});
  };
  if (holder) import('./fast-route/lib/home3d.js').then(module => {
    if (!holder.isConnected || draftView !== '3d') return;
    holder.replaceChildren();
    const byId = new Map(draftDesign.rooms.map(room => [room.id, room]));
    homeScene = module.mountHome3D(holder, home, {selectedRoomId:firstDraftRoom, selectableRoomIds:rooms.map(room => room.id),
      onSelectRoom:id => { if (id && id !== firstDraftRooms.get(draftDesign)) pick(id); },
      lookForRoom:room => roomLookBase(state, {...namedSpace(byId.get(room.id)?.name ?? room.name), generatedFinishes:byId.get(room.id)?.finishes}),
      // The same geometry and furniture as the list on the right (draftRoomLayout), so the 3D shows what is counted.
      sizeForRoom:room => {
        const draftRoom = byId.get(room.id);
        if (!draftRoom) return null;
        const kind = namedSpace(draftRoom.kind || draftRoom.name).kind, finishes = draftRoom.finishes ?? {};
        return {...roomGeometry(home, room.id, {space:kind}), space:kind, designFurniture:finishes, deskByWindow:finishes.desk === 'window',
          ...(typeof finishes.kitchenIsland === 'boolean' ? {openKitchen:finishes.kitchenIsland} : {})};
      },
      onContextLost:() => back('初稿 3D 停止了，先看平面。')});
    // No WebGL on this device: mountHome3D returns nothing instead of throwing.
    if (!homeScene) back('這個裝置目前無法打開 3D，先看平面，一樣可以換房間。');
  }).catch(() => back('初稿 3D 現在打不開，先看平面。'));
  return focusedFlow('flow-first-draft', 0,
    el('div', {class:'focus-flow-visual flow-visual flow-draft-visual'},
      el('span', {class:'flow-visual-pill'}, '初稿・尺寸是暫估的'),
      home && el('div', {class:'segmented flow-draft-toggle', role:'group', 'aria-label':'初稿檢視'},
        [['3d', '3D'], ['plan', '平面']].map(([key, label]) => button(label, () => {
          draftView = key;
          render(false);
          // The switch is rebuilt: the keyboard stays on it (back() then keeps it there if 3D cannot open).
          screen.querySelector('.flow-draft-toggle [aria-pressed="true"]')?.focus({preventScroll:true});
        }, draftView === key, 'seg-btn'))),
      holder || plan,
      el('small', {class:'flow-draft-note', role:'status'})),
    [
      el('h1', {tabindex:'-1'}, '照你說的，先畫一版'),
      el('p', {class:'space-hint'}, '這是初稿：房間大小是暫估的，下一步放進你家的尺寸。'),
      rooms.length > 1 && el('div', {class:'flow-room-tabs', role:'group', 'aria-label':'看哪一間'},
        rooms.map(room => el('button', {type:'button', class:'pill-btn', 'data-room':room.id, 'aria-pressed':String(room.id === firstDraftRoom),
          onclick:() => pick(room.id)}, room.name))),
      // Only what the room layout really placed counts as in; the rest is said plainly as needing a change.
      listHost,
      musts.length > 0 && el('section', {class:'flow-sent'}, el('h2', {}, '你說一定要有的'),
        el('ul', {class:'flow-musts'}, musts.map(must => el('li', {'data-found':String(mustPlaced(must))}, must,
          el('small', {}, mustPlaced(must) ? '初稿裡已經放進去' : '初稿裡還沒放進去，可以說一句補上'))))),
      el('section', {class:'flow-sent'}, el('h2', {}, '風格'), el('p', {}, draftDesign.styles.map(item => DESIGN_STYLES[item.index][0] + ' ' + item.weight + '%').join('、'))),
      el('div', {class:'flow-taste'}, fix, button('改這一版', redraw, null, 'pill-btn')),
      (state.corrections ?? []).length > 0 && el('small', {class:'muted'}, '已說過：' + state.corrections.join('；')),
    ],
    el('div', {class:'space-actions'}, link('‹ 改風格', 'styles', 'text-link'),
      button('用我家的尺寸畫', () => {
        // Reopening the same draft must not restore rooms the owner removed or discard rooms they added in C1.
        if (state.textSizeDraftAt === draftDesign.at || state.homeModel?.source?.kind === 'plan') { go('gather'); return; }
        const before = new Map((state.spaces ?? []).map(space => [space.id, space]));
        const stated = new Map(plannedRooms(state).map(room => [room.id, room]));
        for (const room of draftDesign.rooms) {
          const space = before.get(room.id) ?? {...namedSpace(room.name), id:room.id, kind:namedSpace(room.kind || room.name).kind,
            fromBrief:true, assumed:false, ...(room.use ? {use:room.use} : {})};
          space.draftSize = {w:room.w, d:room.d, h:room.h};
          applyTextSizeSuggestions(space, stated.get(room.id));
          before.set(room.id, space);
        }
        state.spaces = [...before.values()];
        state.textSizeDraftAt = draftDesign.at;
        go('gather');
      }, null, 'button primary')));
}

// C 空間資料: what the user has for each room. A size nobody gave says 待補 until it is typed or the usual one is chosen.
function gatherPage() {
  const state = draft;
  if (!state.spaces?.length) state.spaces = [Object.assign(namedSpace('客廳'), {assumed:true})];
  if (!state.spaces[state.activeSpace]) state.activeSpace = 0;
  const selected = state.spaces[state.activeSpace];
  // C3: a whole plan read here is not drawn at once; the owner first says 整戶, 只做一間 or 挑幾間.
  const reader = spaceFileReader(state, {onPlan:result => {
    if (result.rooms.length > 1) state.planChoice = {mode:'whole', ids:state.spaces.filter(space => space.source === 'plan').map(space => space.id)};
    saveProjects();
    render(false);
  }});
  const choice = state.planChoice;
  const usesMeasuredPlan = state.homeModel?.source?.kind === 'plan';
  // C1's fourth way: on a phone the walk-through starts here; on a computer a QR code hands it to the phone.
  const handheld = matchMedia('(max-width: 767px)').matches;
  const usual = (space, field) => space.draftSize?.[field] ?? (field === 'h' ? 2.8 : space.defaults[field === 'w' ? 0 : 1]);
  const pendingSizes = () => state.spaces.flatMap(space => ['w', 'd'].filter(field => !space[field]).map(field => [space, field]));
  const pendingMessage = el('p', {class:'flow-pending'});
  const updatePendingMessage = () => {
    const pending = pendingSizes();
    pendingMessage.hidden = !pending.length;
    pendingMessage.textContent = pending.length ? '還有 ' + pending.length + ' 個尺寸待補：' + [...new Set(pending.map(([space]) => space.name))].join('、') : '';
  };
  updatePendingMessage();
  const roomSizeText = space => space.w && space.d ? space.w + ' × ' + space.d + ' 公尺' : '尺寸待補';
  const roomSizes = new Map(state.spaces.map(space => [space, el('small', {}, roomSizeText(space))]));
  const note = el('small', {class:'flow-gather-note', role:'status'}, gatherNotice);
  gatherNotice = '';
  const localCapture = selected.capture;
  const capturedFrames = Array.isArray(localCapture?.frames) ? localCapture.frames.length : 0;
  const openCapture = async () => {
    if (!handheld) {
      note.textContent = '掃碼巡拍還在準備中。可以先用平面圖或照片。';
      note.scrollIntoView({block:'nearest'});
      return;
    }
    const project = projects.get(projectId);
    saveProjects();
    await draftStore.idle();
    if (draft !== state || !note.isConnected) return;
    if (!project?.gen || draftStore.isOpen(project.lastOp)) {
      note.textContent = '草稿還沒存好。請確認這台裝置有可用空間，再開啟巡拍。';
      return;
    }
    location.assign('/capture/?' + new URLSearchParams({project:project.id, room:selected.id}));
  };
  const recordSize = (field, value) => {
    selected[field] = value;
    (selected.manualDimensions ??= new Set())[value ? 'add' : 'delete'](field);
    selected.estimated?.delete(field);
    if (selected.sizeText) delete selected.sizeText[field];
    if (selected.photoEstimateDims) delete selected.photoEstimateDims[field];
  };
  const sourceLabel = field => {
    if (pendingSizeReview(selected, field)) return selected.sizeText[field] === null ? '舊草稿尺寸，待確認' : '文字讀到，待確認';
    return selected[field] ? sizeSourceLabel(selected, field) : '待補';
  };
  const sizeInput = (field, label) => {
    const bounds = generativeDimensionLimits(field, selected.kind);
    const source = el('small', {}, sourceLabel(field));
    return el('label', {class:'flow-size'}, el('span', {}, label),
    el('input', {type:'number', inputmode:'decimal', step:'0.001', min:bounds[0], max:bounds[1], value:selected[field] || '',
      'data-dimension':field,
      placeholder:'待補（暫估 ' + usual(selected, field) + '）', 'aria-label':selected.name + label + '（公尺）',
      onchange:event => {
        const value = event.target.value;
        if (!event.target.validity.valid) {
          event.target.value = selected[field] || '';
          note.textContent = label + '請填 ' + bounds.join('–') + ' 公尺，最多三位小數。';
          return;
        }
        recordSize(field, value);
        source.textContent = sourceLabel(field);
        updateSizeReview();
        updatePhotoSizes();
        roomSizes.get(selected).textContent = roomSizeText(selected);
        note.textContent = '';
        updatePendingMessage();
        saveProjects();
      }}),
    source);
  };
  const reviewAxes = () => dimensionFields.filter(field => pendingSizeReview(selected, field));
  const adoptSizes = () => {
    const axes = reviewAxes();
    for (const field of axes) recordSize(field, selected[field]);
    gatherNotice = '已採用' + selected.name + '的尺寸。';
    saveProjects();
    render(false);
    screen.querySelector('[data-dimension="' + axes[0] + '"]')?.focus({preventScroll:true});
  };
  const adopt = button('採用文字尺寸', adoptSizes, null, 'pill-btn');
  const sizeReview = el('div', {}, el('div', {class:'flow-size'},
    el('small', {}, '核對後可採用或改填。直接畫圖會先用暫估。'), adopt));
  const updateSizeReview = () => {
    const fields = reviewAxes();
    sizeReview.hidden = !fields.length;
    adopt.textContent = fields.some(field => selected.sizeText[field] === null) ? '採用待確認尺寸' : '採用文字尺寸';
  };
  updateSizeReview();
  const shots = selected.photos ?? [];
  // A plan-read room that also got an album keeps its plan as the source; its photo reading is still shown.
  const shot = selected.source === 'photo' || shots.some(item => item.album) ? shots.find(item => item.mediaId === selected.activePhotoId) ?? shots.at(-1) : null;
  const albumShots = shot?.album ? shots.filter(item => item.album === shot.album) : [];
  const readingShot = albumShots[0] ?? shot;
  const photoBasis = ['w', 'd'].some(field => photoEstimateApplies(selected, field)) && selected.photoSizeEstimate;
  const photoSizes = shot && el('span', {class:'photo-check-value', 'aria-live':'polite'});
  const updatePhotoSizes = () => {
    if (!photoSizes) return;
    const formSizes = Object.fromEntries(dimensionFields.map(field => [field, selected[field] || usual(selected, field)]));
    const {text, known, missing} = photoSizeInfo(selected, state, formSizes);
    photoSizes.textContent = [known, missing, '目前 ' + text].filter(Boolean).join('；');
  };
  updatePhotoSizes();
  const addKind = el('select', {'aria-label':'要加的空間'}, SPACE_KINDS.map(kind => el('option', {value:kind}, kind)));
  const proceed = () => {
    if (state.manualLayout) {
      state.manualLayout = 'ready';
      state.sceneMode = 'plan';
      useSelectedSpace();
      go(wholePlanChosen(state) ? 'layout-preview' : 'result');
      return;
    }
    designJobs.delete(state);
    state.composePhase = 'confirmed';
    state.composeRequested = true;
    go('composing');
  };
  const rooms = el('div', {class:'flow-rooms flow-source-rooms', 'aria-label':'你家的空間'},
      el('ul', {}, state.spaces.map((space, index) => el('li', {},
        el('button', {type:'button', 'aria-pressed':String(index === state.activeSpace), onclick:refresh(() => { state.activeSpace = index; })},
          el('strong', {}, space.name), roomSizes.get(space),
          el('small', {}, space.source === 'photo' ? '有照片' : space.source === 'plan' ? '平面圖' : space.assumed ? '先用客廳，可以改' : ''))))),
      !usesMeasuredPlan && !choice && el('div', {class:'flow-add-room'}, addKind, button('加一個空間', refresh(() => {
        state.spaces.push(namedSpace(addKind.value));
        state.activeSpace = state.spaces.length - 1;
      }), null, 'pill-btn')));
  const sourceCard = (title, icon, description, badge, imagePath, detail) => [
    el('span', {class:'flow-source-thumbnail', 'aria-hidden':'true'},
      imagePath ? el('img', {src:'./imagery/' + imagePath, alt:'', decoding:'async'}) : icon()),
    el('span', {class:'flow-source-copy'},
      el('strong', {}, icon(), title), el('small', {}, description),
      el('b', {}, badge), detail && el('small', {}, detail)),
  ];
  const quickSize = () => screen.querySelector('.flow-sizes input')?.focus();
  const emptySourceIcon = () => ic('<path d="M12 2v4m0 12v4M2 12h4m12 0h4M5 5l3 3m8 8 3 3m0-14-3 3m-8 8-3 3"/>', 18);
  return focusedFlow('flow-gather', 1, null,
    [
      el('h1', {tabindex:'-1'}, '你手上有什麼？'),
      el('p', {class:'space-hint flow-source-intro'}, handheld ? '什麼都沒有也沒關係，先用推薦的。'
        : '有什麼給什麼。什麼都沒有也沒關係，先用推薦的尺寸，之後隨時換成你家的。'),
      state.manualLayout && el('p', {class:'muted', role:'status'}, '先用手填或暫估的尺寸看示意配置，這一步不需要設計服務。'),
      choice && planScopeChoice(state, choice),
      // C1 four ways in: nothing yet (estimates, said as 暫估), a plan, a photo, or sizes the owner knows.
      el('div', {class:'flow-sources', role:'group', 'aria-label':'空間資料'},
        // C2: 什麼都沒有 opens the recommended sizes (a page of its own, so back returns here).
        el('button', {type:'button', class:'space-source flow-source-card', onclick:() => go('size-guess')},
          sourceCard('什麼都沒有', emptySourceIcon, handheld ? '用常見尺寸先做' : '用常見的尺寸和格局先做一版。', handheld ? '10 秒' : '最快・10 秒')),
        el('label', {class:'space-source flow-source-card'}, reader.input('上傳平面圖', MEDIA.join(',')),
          sourceCard('平面圖', IC.grid, handheld ? '一間或整戶' : '建商圖、手繪、截圖都可以。一間或整戶。', handheld ? '最準' : '最準的格局', 'top-living.jpg')),
        el('button', {type:'button', class:'space-source flow-source-card', onclick:() => go('photo-album')},
          sourceCard('照片', IC.camera, handheld ? '相簿裡的 3–6 張' : '相簿裡拍過的 3–6 張。我們估尺寸，你再確認。', '最方便', 'hq-living-bare.jpg')),
        el('button', {type:'button', class:'space-source flow-source-card', 'data-pending':handheld ? null : 'walkthrough', onclick:openCapture},
          sourceCard(handheld ? '拍一圈' : '人在現場：拍一圈', IC.resize,
            handheld && capturedFrames ? (localCapture.phase === 'complete' ? '查看已保存的 ' + capturedFrames + ' 張照片' : '繼續拍攝') : handheld ? '人在現場轉一圈' : '手機瀏覽器直接開相機，站在中間轉一圈。',
            handheld ? '最完整' : '最完整・約 1 分鐘', 'iso-living.jpg', handheld ? '不用裝 App' : '不用裝 App，有相機的手機都可以'))),
      button('我知道尺寸，直接打字', quickSize, null, 'text-link link-button flow-source-own-size'),
      el('small', {id:'space-image-privacy', class:'muted'}, '選擇平面圖後會送至 AI 讀圖服務。'),
      reader.feedback,
      note,
      rooms,
      !choice && el('h2', {class:'flow-room-title'}, selected.name),
      albumShots.length > 1 && el('div', {class:'flow-album-review', role:'group', 'aria-label':'這次判讀的照片'},
        albumShots.map((item, index) => button('照片 ' + (index + 1), () => {
          selected.activePhotoId = item.mediaId;
          saveProjects();
          render(false);
          screen.querySelector('.flow-album-review [aria-pressed="true"]')?.focus({preventScroll:true});
        }, item === shot, 'pill-btn'))),
      readingShot && photoCheck(selected, readingShot, {displayShot:shot, title:photoReadTitle(selected, readingShot), conditionSizes:photoSizes, onAdopt:field => {
        confirmPhotoField(selected, readingShot.analysis, field, readingShot.mediaId);
        useSelectedSpace();
        saveProjects();
        render(false);
      }}),
      el('h3', {class:'flow-q'}, '補尺寸（知道就填）'),
      el('div', {class:'flow-sizes', role:'group', 'aria-label':selected.name + '的尺寸'}, sizeInput('w', '長'), sizeInput('d', '寬'), sizeInput('h', '天花板高度')),
      sizeReview,
      photoBasis && el('small', {class:'flow-photo-basis'}, '照片暫估依據：' + photoBasis.basis + '（照片 ' + photoBasis.sources.join('、') + '）；不是實際丈量，可以改。'),
      el('div', {class:'flow-size flow-window'}, roomWindowSelect('窗型', selected.window, value => {
        selected.window = value; selected.windowChosenByOwner = Boolean(value); saveProjects(); render(false);
      })),
      state.spaces.length > 1 && button('拿掉這個空間', refresh(() => {
        state.spaces.splice(state.activeSpace, 1);
        state.activeSpace = 0;
      }), null, 'text-link link-button'),
      pendingMessage,
    ],
    el('div', {class:'space-actions'},
      button('不知道，先用暫估尺寸', () => {
        if (state.planChoice) { note.textContent = '先選要做整戶、一間或幾間。'; return; }
        // The estimates are taken on purpose: said as 暫估 and kept apart from the owner's own sizes.
        for (const [space, field] of pendingSizes()) { space[field] = String(usual(space, field)); (space.estimated ??= new Set()).add(field); }
        saveProjects();
        proceed();
      }, null, 'text-link link-button'),
      button(state.manualLayout ? '看示意配置' : '確認，畫出平面配置', () => {
        if (state.planChoice) { note.textContent = '先選要做整戶、一間或幾間。'; return; }
        if (pendingSizes().length) { note.textContent = '還有尺寸待補：填上，或按「不知道，先用暫估尺寸」。'; return; }
        proceed();
      }, null, 'button primary')));
}

/* ---------------- C2 什麼都沒有：推薦尺寸 ----------------
   Each choice is built from the common sizes already used by 「先用常見尺寸」 (spaceKinds). Its numbers are said as
   暫估 with where they came from; an axis that was measured (typed, or read from a plan) is never replaced. */
let gatherNotice = '';
const usualOf = kind => spaceKinds.find(([, name]) => name === kind)?.[3] ?? [4, 3.4];
const scaledSize = (size, factor) => size.map(value => Math.round(value * factor * 10) / 10);
const SIZE_GUESSES = [
  {id:'living-small', label:'小客廳', rooms:[{kind:'客廳', size:scaledSize(usualOf('客廳'), 0.8)}], from:'一般客廳的 0.8 倍'},
  {id:'living', label:'一般客廳', rooms:[{kind:'客廳', size:usualOf('客廳')}], from:'客廳常見尺寸（同「先用常見尺寸」）'},
  {id:'living-large', label:'大客廳', rooms:[{kind:'客廳', size:scaledSize(usualOf('客廳'), 1.2)}], from:'一般客廳的 1.2 倍'},
  {id:'suite', label:'套房', rooms:[{kind:'臥室', size:usualOf('臥室')}, {kind:'衛浴', size:usualOf('衛浴')}], from:'臥室與衛浴的常見尺寸'},
  {id:'home-3', label:'整戶三房', whole:true, from:'每間房的初稿暫估，沒有的用該類常見尺寸'},
];
// The concept rooms of 整戶三房, only for a project that has no rooms of its own yet (one assumed 客廳).
const HOME_3_ROOMS = ['主臥', '次臥 1', '次臥 2', '客廳', '餐廳', '廚房', '衛浴'];
const sizeGuessPicks = new WeakMap();

/** An axis the owner gave or a plan read (typed, said in the sentence, read from a plan): anything but an estimate. */
const measuredAxis = (space, field) => Boolean(space[field]) && !['usual', 'estimate'].includes(sizeSource(space, field));

function sizeGuessApplies(space, field) {
  return Boolean(space.sizeGuess) && sizeSource(space, field) === 'estimate'
    && space.sizeGuessDimensions?.[field] === space[field];
}

/** A size the album estimated from the photos (and not changed since): said as 照片暫估, never as measured. */
function photoEstimateApplies(space, field) {
  return space.source === 'photo' && sizeSource(space, field) === 'estimate'
    && space.photoEstimateDims?.[field] !== undefined && space.photoEstimateDims[field] === space[field];
}

function sizeSourceLabel(space, field) {
  if (photoEstimateApplies(space, field)) return '照片暫估';
  const source = sizeSource(space, field);
  const id = sizeGuessApplies(space, field) ? space.sizeGuess : '';
  const label = SIZE_GUESSES.find(item => item.id === id)?.label ?? (id.startsWith('kind-') ? '常見' + id.slice(5) : '');
  return SIZE_SOURCES[source] + (label ? '（' + label + '）' : '');
}

/** What one choice would do to this project: each room, the size it gets, and the axes it keeps. */
function sizeGuessPlan(state, guess) {
  const selected = state.spaces[state.activeSpace];
  // Replacing the room type is only possible while the default room has no information from the owner.
  const lone = state.spaces.length === 1 && state.spaces[0].assumed ? state.spaces[0] : null;
  const emptyAssumed = Boolean(lone) && !lone.photos?.length && !lone.file && !lone.window
    && !['w', 'd', 'h'].some(field => measuredAxis(lone, field));
  const draftUsual = space => [0, 1].map(index => space.draftSize?.[['w', 'd'][index]] ?? space.defaults[index]);
  if (guess.whole) {
    // Keep the initial living room and its choices when expanding a style-first project. Other projects keep their roster.
    if (lone && lone.kind === '客廳') return {add:true, rooms:HOME_3_ROOMS.map(name => ({space:name === '客廳' ? lone : null, name,
      size:usualOf(namedSpace(name).kind)}))};
    return {rooms:state.spaces.map(space => ({space, name:space.name, size:draftUsual(space)}))};
  }
  if (emptyAssumed && !guess.rooms.some(({kind}) => kind === lone.kind)) {
    return {add:true, rooms:guess.rooms.map(({kind, size}) => ({space:null, name:kind, size}))};
  }
  const used = new Set();
  const rooms = guess.rooms.map(({kind, size}) => {
    const fits = space => space.kind === kind && !used.has(space);
    const space = fits(selected) ? selected : state.spaces.find(item => fits(item) && !['w', 'd'].every(field => measuredAxis(item, field)))
      ?? state.spaces.find(fits);
    if (space) used.add(space);
    return space && {space, name:space.name, size};
  });
  return rooms.every(Boolean) ? {rooms} : {missing:guess.rooms.filter((_, index) => !rooms[index]).map(({kind}) => kind)};
}

function applySizeGuess(state, guess) {
  const plan = sizeGuessPlan(state, guess);
  if (!plan.rooms) return '';
  const fillable = plan.rooms.filter(({space}) => !space || ['w', 'd'].some(field => !measuredAxis(space, field)));
  if (!fillable.length) return '這些空間已有尺寸，已保留原值。';
  const estimate = (space, size) => {
    const filled = ['w', 'd'].filter(field => !measuredAxis(space, field));
    filled.forEach(field => {
      space[field] = String(size[field === 'w' ? 0 : 1]);
      (space.estimated ??= new Set()).add(field);
      if (space.sizeText) delete space.sizeText[field];
      if (space.photoEstimateDims) delete space.photoEstimateDims[field];
    });
    if (filled.length) {
      space.sizeGuess = guess.id;
      space.sizeGuessDimensions = Object.fromEntries(filled.map(field => [field, space[field]]));
    }
  };
  if (plan.add) {
    state.spaces = plan.rooms.map(({space: kept, name, size}) => {
      const space = kept ?? namedSpace(name);
      space.assumed = false;
      estimate(space, size);
      return space;
    });
    state.activeSpace = 0;
  } else fillable.forEach(({space, size}) => estimate(space, size));
  saveProjects();
  const kept = plan.rooms.filter(({space}) => space && ['w', 'd'].some(field => measuredAxis(space, field))).map(({name}) => name);
  return guess.label + '的暫估尺寸已放進' + (plan.add ? ' ' + fillable.length + ' 個空間' : fillable.map(({name}) => name).join('、'))
    + (kept.length ? '；' + kept.join('、') + '量過的尺寸保留' : '') + '，之後可以改。';
}

function sizeGuessPage() {
  const state = draft;
  if (!state.spaces?.length) state.spaces = [Object.assign(namedSpace('客廳'), {assumed:true})];
  if (!state.spaces[state.activeSpace]) state.activeSpace = 0;
  const selected = state.spaces[state.activeSpace];
  // Recommended: a project with several rooms of its own (from the sentence or a plan) gets 整戶三房, which only
  // fills those rooms; one bedroom or bathroom gets 套房; another single room its own common size; else 一般客廳.
  const ownRooms = state.spaces.filter(space => !space.assumed);
  // A room of another kind (書房, 臥室, 廚房…) gets its own common size as one more choice.
  const own = selected.kind !== '客廳' && {id:'kind-' + selected.kind, label:'常見' + selected.kind,
    rooms:[{kind:selected.kind, size:usualOf(selected.kind)}], from:selected.kind + '常見尺寸（同「先用常見尺寸」）'};
  const guesses = [...SIZE_GUESSES, ...(own ? [own] : [])];
  const plans = new Map(guesses.map(guess => [guess.id, sizeGuessPlan(state, guess)]));
  // Recommended is always one that can be used: several rooms → 整戶三房; a bedroom with a bathroom → 套房; another
  // single room → its own common size; else 一般客廳.
  const first = [ownRooms.length > 1 && 'home-3', ['臥室', '衛浴'].includes(selected.kind) && 'suite', own?.id, 'living']
    .find(id => id && plans.get(id)?.rooms) ?? guesses.find(guess => plans.get(guess.id).rooms)?.id;
  const picked = guesses.find(item => item.id === sizeGuessPicks.get(state) && plans.get(item.id).rooms) ?? guesses.find(item => item.id === first);
  const sizeText = size => size[0] + ' × ' + size[1] + ' 公尺・約 ' + pingFromDims(size[0], size[1]) + ' 坪';
  const pick = id => { sizeGuessPicks.set(state, id); render(false); screen.querySelector('.flow-guess[data-guess="' + id + '"]')?.focus({preventScroll:true}); };
  const plan = plans.get(picked.id);
  const preview = plan.rooms ? el('ul', {class:'flow-guess-preview'}, plan.rooms.map(({space, name, size}) => {
    const keep = space ? ['w', 'd'].filter(field => measuredAxis(space, field)) : [];
    const combined = [keep.includes('w') ? space.w : size[0], keep.includes('d') ? space.d : size[1]];
    return el('li', {}, el('strong', {}, name), el('span', {}, keep.length === 2 ? '量過的尺寸保留：' + space.w + ' × ' + space.d + ' 公尺'
      : '暫估 ' + sizeText(combined)), keep.length === 1 && el('small', {}, (keep[0] === 'w' ? '長' : '寬') + '保留量過的 ' + space[keep[0]] + ' 公尺'));
  })) : el('p', {class:'muted'}, '這個專案沒有' + plan.missing.join('、') + '，這個選項用不上。');
  return focusedFlow('flow-size-guess', 1,
    el('div', {class:'focus-flow-visual flow-visual flow-rooms', 'aria-label':'會放進的尺寸'},
      el('h2', {}, picked.label), preview, el('small', {class:'muted'}, '出處：' + picked.from)),
    [
      el('h1', {tabindex:'-1'}, '先用推薦尺寸'),
      el('p', {class:'space-hint'}, '不知道尺寸也沒關係。選最接近的，會標成「暫估」，之後可以改；量過的尺寸不會被換掉。'),
      el('div', {class:'flow-guesses', role:'group', 'aria-label':'推薦尺寸'}, guesses.map(guess => {
        const result = plans.get(guess.id);
        const sizes = guess.whole ? (result.add ? '加上 ' + result.rooms.length + ' 個概念空間' : '補上 ' + result.rooms.length + ' 個空間的暫估')
          : guess.rooms.map(({kind, size}) => (guess.rooms.length > 1 ? kind + ' ' : '') + sizeText(size)).join('；');
        return el('button', {type:'button', class:'flow-guess', 'data-guess':guess.id, 'aria-pressed':String(guess.id === picked.id),
          disabled:result.rooms ? null : '', onclick:() => pick(guess.id)},
          el('strong', {}, guess.label, guess.id === first && el('small', {class:'flow-recommended'}, '推薦')),
          el('span', {}, sizes), el('small', {}, result.rooms ? '出處：' + guess.from : '本案沒有' + result.missing.join('、')));
      })),
    ],
    el('div', {class:'space-actions'}, link('‹ 回空間資料', 'gather', 'text-link'),
      Object.assign(button('用這個尺寸', () => {
        if (!plan.rooms) return;
        gatherNotice = applySizeGuess(state, picked);
        sizeGuessPicks.delete(state);
        // Back to C in place of C2, so the browser's back does not reopen the choice just made.
        location.replace(href('gather'));
      }, null, 'button primary'), {disabled:!plan.rooms})));
}

/* ---------------- C4 相簿：同一間挑 3–6 張照片一起判讀 ----------------
   The photos stay in memory per project and room until they are read (two rooms never share an album). Reading
   starts only when asked; it can be cancelled or retried with the same photos. When it works, the originals are
   kept on this device, the reading joins the room's photos, and an estimate fills only axes nobody measured. */
const roomAlbums = new WeakMap();
function hasPendingAlbum(state) {
  return [...(roomAlbums.get(state)?.values() ?? [])].some(album => Boolean(album.job));
}
function carryRoomAlbums(previous, current) {
  const albums = roomAlbums.get(previous.draft);
  if (!albums) return;
  const sameDraft = previous.id === current.id && previous.gen === current.gen;
  const roomIds = new Set(current.draft.spaces?.map(space => space.id));
  const shownRoom = previous.draft.spaces?.[previous.draft.activeSpace];
  const kept = new Map();
  for (const [roomId, album] of albums) {
    if (sameDraft && roomIds.has(roomId)) {
      kept.set(roomId, album);
      continue;
    }
    for (const item of album.items) URL.revokeObjectURL(item.url);
    if (album.items.length && roomId === shownRoom?.id && previous.id === projectId && location.hash.startsWith('#photo-album')) {
      splitNote = '原本選照片的空間已在另一個分頁變更，請確認空間後重新選照片。';
    }
  }
  roomAlbums.delete(previous.draft);
  if (kept.size) roomAlbums.set(current.draft, kept);
}
const ALBUM_ERRORS = {...PLAN_ERRORS, notplan:'這些照片看起來不是同一間，或認不出是什麼空間。請換成同一間的照片。',
  toobig:'有照片壓縮後還是太大，請換一張。'};
function roomAlbum(state, space) {
  if (!roomAlbums.has(state)) roomAlbums.set(state, new Map());
  const albums = roomAlbums.get(state);
  if (!albums.has(space.id)) albums.set(space.id, {items:[], status:'idle', notice:'', error:''});
  return albums.get(space.id);
}

function applyRoomAlbum(state, space, items, mediaIds, {photo, estimate}) {
  const index = state.spaces.indexOf(space);
  if (index < 0) return '';
  const {activeSpace} = state;
  const planSource = space.source === 'plan';
  const {file: planFile, observations: planObservations} = space;
  state.activeSpace = index;
  applySpaceFile(state, items[0].file, {photo, mediaId:mediaIds[0]}, {syncSelection:draft === state && index === activeSpace,keepPlan:planSource});
  state.activeSpace = activeSpace;
  const album = newId();
  const first = space.photos.at(-1);
  first.album = album;
  items.slice(1).forEach((item, at) => space.photos.push({mediaId:mediaIds[at + 1], name:item.file.name, analysis:first.analysis, album}));
  // A room read from a plan stays a plan room (its geometry, sizes and file name are the plan's).
  if (planSource) Object.assign(space, {source:'plan', file:planFile, observations:planObservations});
  let filled = [];
  if (estimate) {
    // The service's estimate is kept as it came (space.photoSizeEstimate, read when the design is made); only axes
    // nobody typed and no plan read get its numbers, as 照片暫估 (photoEstimateDims says which, and what they were).
    filled = planSource ? [] : [['w', estimate.lengthM], ['d', estimate.widthM]]
      .filter(([field, value]) => !measuredAxis(space, field) && !pendingSizeReview(space, field)
        && value >= LIMITS[field][0] && value <= LIMITS[field][1]);
    for (const [field, value] of filled) {
      space[field] = String(value);
      (space.estimated ??= new Set()).add(field);
      if (space.sizeGuessDimensions) delete space.sizeGuessDimensions[field];
    }
    space.photoSizeEstimate = {lengthM:estimate.lengthM, widthM:estimate.widthM, basis:estimate.basis, sources:estimate.sources};
    space.photoEstimateDims = Object.fromEntries(filled.map(([field]) => [field, space[field]]));
  } else {
    // No estimate for these photos: an older photo estimate does not belong to them; its axes go back to 待補.
    for (const field of ['w', 'd']) if (photoEstimateApplies(space, field)) { space[field] = ''; space.estimated?.delete(field); }
    delete space.photoSizeEstimate;
    delete space.photoEstimateDims;
  }
  const kept = ['w', 'd'].filter(field => measuredAxis(space, field)).length;
  const missingSize = ['w','d'].some(field => !space[field]);
  return space.name + '的 ' + items.length + ' 張照片讀好了' + (!estimate ? (missingSize
    ? '；尺寸看不準，先標待補，可以手填。' : '；這組照片沒提供暫估，已有尺寸已保留。')
    : filled.length ? '，長寬先用照片暫估' + (kept ? '，量過的尺寸保留' : '') + '。' : '，量過的尺寸保留。');
}

function photoAlbumPage() {
  const state = draft;
  const project = projects.get(projectId);
  const space = state.spaces?.[state.activeSpace];
  if (!space) { location.replace(href('gather')); return el('div'); }
  const album = roomAlbum(state, space);
  const reading = album.status === 'reading';
  const update = change => {
    change();
    if (location.hash.startsWith('#photo-album') && roomAlbums.get(draft)?.get(draft.spaces?.[draft.activeSpace]?.id) === album) render(false);
  };
  const add = async files => {
    if (album.status === 'reading') return;
    const notes = [];
    const read = [];
    for (const file of files) {
      if (!ALBUM_TYPES.includes(file.type)) { notes.push('只能選 JPG、PNG 或 WebP'); continue; }
      read.push({file, digest:await photoDigest(file)});
    }
    // Checked against the album as it is now (another pick may have finished meanwhile).
    const current = projects.get(project?.id);
    if (album.status === 'reading' || roomAlbums.get(current?.draft)?.get(space.id) !== album) return;
    const fresh = [];
    for (const {file, digest} of read) {
      if ([...album.items, ...fresh].some(item => item.digest === digest)) { notes.push('重複的照片只算一張'); continue; }
      if (album.items.length + fresh.length >= ALBUM_MAX) { notes.push('最多 ' + ALBUM_MAX + ' 張，多的沒有加入'); continue; }
      fresh.push({id:newId(), file, digest, url:URL.createObjectURL(file)});
    }
    update(() => {
      album.items.push(...fresh);
      album.notice = [...new Set(notes)].join('；');
      album.error = '';
      if (album.status === 'error') album.status = 'idle';
    });
    (screen.querySelector('.flow-album-add input:not([disabled])') ?? screen.querySelector('.space-actions .button.primary'))?.focus({preventScroll:true});
  };
  const remove = item => {
    update(() => {
      URL.revokeObjectURL(item.url);
      album.items = album.items.filter(other => other !== item);
      album.notice = '';
    });
    (screen.querySelector('.flow-album-add input:not([disabled])') ?? screen.querySelector('.space-actions .button.primary'))?.focus({preventScroll:true});
  };
  const start = async () => {
    if (album.items.length < ALBUM_MIN || album.status === 'reading' || projects.get(project?.id) !== project) return;
    const items = [...album.items];
    const job = album.job = {controller:new AbortController(), cancelled:false};
    update(() => { album.status = 'reading'; album.error = ''; album.notice = ''; album.retryable = true; });
    const result = await readRoomPhotos(items.map(item => item.file), job.controller.signal);
    if (album.job !== job || job.cancelled) return;
    const here = () => draft === state && location.hash.startsWith('#photo-album') && state.spaces[state.activeSpace] === space;
    const fail = (message, retryable = true) => {
      album.job = undefined;
      album.status = 'error';
      album.error = message;
      album.retryable = retryable;
      if (here()) render(false);
    };
    if (result.error) {
      if (result.error === 'aborted') return;
      // Mixed rooms or nothing recognisable: the same photos would read the same, so the way on is other photos.
      return fail((ALBUM_ERRORS[result.error] ?? ALBUM_ERRORS.failed) + (result.error === 'notplan' ? '' : ' 照片都還在，可以重試。'), result.error !== 'notplan');
    }
    if (!project?.isNew || projects.get(project.id) !== project || project.draft !== state || !state.spaces.includes(space)) {
      items.forEach(item => URL.revokeObjectURL(item.url));
      roomAlbums.get(state)?.delete(space.id);
      return;
    }
    album.job = undefined;
    const media = items.map(item => spaceUploadMedia(item.file));
    const message = applyRoomAlbum(state, space, items, media.map(file => file.id), result);
    // Save the draft and originals together. Until then recovery and retry can use the owning draft's pending files.
    saveProjects(media, project);
    items.forEach(item => URL.revokeObjectURL(item.url));
    roomAlbums.get(state)?.delete(space.id);
    if (here()) { gatherNotice = message; location.replace(href('gather')); }
    else if (draft === state && location.hash.startsWith('#gather')) { gatherNotice = message; render(false); }
  };
  // Cancel answers at once (the request may take a moment to stop); a late answer is then ignored.
  const cancel = () => {
    const job = album.job;
    album.job = undefined;
    if (job) { job.cancelled = true; job.controller.abort(); }
    update(() => { album.status = 'idle'; album.error = ''; album.notice = '已取消解析，照片都還在。'; });
    screen.querySelector('.space-actions .button.primary')?.focus({preventScroll:true});
  };
  const count = album.items.length;
  const full = count >= ALBUM_MAX;
  const picker = el('input', {type:'file', accept:ALBUM_TYPES.join(','), multiple:'', class:'sr-only', 'aria-label':'選' + space.name + '的照片',
    'aria-describedby':'album-privacy', disabled:reading || full ? '' : null, onchange:event => {
      const files = [...event.target.files];
      event.target.value = '';
      if (files.length) add(files);
    }});
  const read = (space.photos ?? []).length;
  return focusedFlow('flow-album', 1,
    el('div', {class:'focus-flow-visual flow-visual flow-album-visual', 'aria-label':space.name + '已選的照片'},
      count ? el('ol', {class:'flow-album-grid'}, album.items.map((item, at) => el('li', {},
        el('img', {src:item.url, alt:space.name + '照片 ' + (at + 1)}),
        el('span', {class:'flow-album-number'}, String(at + 1)),
        !reading && el('button', {type:'button', class:'flow-album-remove', 'aria-label':'移除照片 ' + (at + 1), onclick:() => remove(item)}, '×'))))
        : el('p', {class:'flow-album-empty'}, '還沒有選照片')),
    [
      el('h1', {tabindex:'-1'}, space.name + '的照片'),
      el('p', {class:'space-hint'}, '挑 ' + ALBUM_MIN + '–' + ALBUM_MAX + ' 張這一間的照片，從不同角落拍，判讀會更準。'),
      read > 0 && el('small', {class:'muted'}, '這一間已有 ' + read + ' 張照片判讀過，原圖都還在；再選會加上新的判讀。'),
      el('label', {class:'button secondary flow-album-add', 'aria-disabled':reading || full ? 'true' : null}, picker, IC.camera(),
        full ? '已選滿 ' + ALBUM_MAX + ' 張' : count ? '再加照片' : '選照片'),
      el('p', {class:'flow-album-count', role:'status'}, count + '／' + ALBUM_MAX + ' 張'
        + (count < ALBUM_MIN ? '，再加 ' + (ALBUM_MIN - count) + ' 張就能開始解析' : '')),
      album.notice && el('p', {class:'flow-album-notice', role:'status'}, album.notice),
      reading && el('div', {class:'flow-album-reading', role:'status'}, progressList(['壓縮照片', '判讀 ' + count + ' 張照片', '整理材質與尺寸線索'], 1, true),
        button('取消解析', cancel, null, 'button secondary')),
      album.error && el('div', {class:'flow-failure', role:'alert'}, el('p', {}, album.error), album.retryable !== false && button('重試', start, null, 'button secondary')),
      el('small', {id:'album-privacy', class:'muted'}, '開始解析後，照片會壓縮再送至 AI 讀圖服務；判讀出的尺寸只是暫估。'),
    ],
    el('div', {class:'space-actions'}, link('‹ 回空間資料', 'gather', 'text-link'),
      Object.assign(button(reading ? '解析中…' : '開始解析', start, null, 'button primary'), {disabled:reading || count < ALBUM_MIN})));
}

function planScopeChoice(state, choice) {
  const planRooms = state.spaces.filter(space => space.source === 'plan');
  const fromPlan = planRooms.length;
  const set = change => () => { change(choice); saveProjects(); render(false); };
  const ids = new Set(choice.ids);
  const toggle = id => set(current => {
    if (current.mode === 'one') current.ids = [id];
    else current.ids = ids.has(id) ? current.ids.filter(item => item !== id) : [...current.ids, id];
  });
  const apply = () => {
    const keep = choice.mode === 'whole' ? planRooms : planRooms.filter(space => ids.has(space.id));
    if (!keep.length) { screen.querySelector('.flow-gather-note')?.replaceChildren('至少選一間。'); return; }
    state.spaces = keep;
    // Even when showing one room, the result uses its existing walls and openings from the measured plan.
    state.activeSpace = 0;
    state.planChoice = undefined;
    saveProjects();
    render(false);
  };
  return el('section', {class:'flow-plan-scope', 'aria-labelledby':'flow-plan-scope-title'},
    el('h2', {id:'flow-plan-scope-title'}, '平面圖讀到 ' + fromPlan + ' 個空間' + (state.spaces.length > fromPlan ? '（另有你說的 ' + (state.spaces.length - fromPlan) + ' 個）' : '') + '，要做哪些？'),
    state.spaces.length > fromPlan && el('p', {}, '這次先設計圖中讀到的空間。要一起設計其他房間，請上傳有標出它們的平面圖。'),
    el('div', {class:'segmented', role:'group', 'aria-label':'要做的範圍'},
      [['whole', '整戶'], ['one', '只做一間'], ['some', '挑幾間']].map(([mode, label]) => button(label, set(current => {
        current.mode = mode;
        current.ids = mode === 'whole' ? planRooms.map(space => space.id) : mode === 'one' ? [planRooms.find(space => ids.has(space.id))?.id ?? planRooms[0]?.id].filter(Boolean) : current.ids;
      }), choice.mode === mode, 'seg-btn'))),
    choice.mode !== 'whole' && el('div', {class:'flow-room-tabs', role:'group', 'aria-label':choice.mode === 'one' ? '做哪一間' : '做哪幾間'},
      planRooms.map(space => button(space.name, toggle(space.id), ids.has(space.id), 'pill-btn'))),
    button(choice.mode === 'whole' ? '整戶都做' : '就做' + (choice.mode === 'one' ? '這一間' : '這 ' + ids.size + ' 間'), apply, null, 'button secondary'));
}

function wholeBriefPrompt() {
  const field = el('textarea', {maxlength:'800', rows:'4', 'aria-label':'哪些空間要一起規劃？',
    placeholder:'例如：客廳、廚房、兩間臥室，共用一條走道'}, draft.idea);
  const feedback = el('p', {role:'status'});
  return focusedFlow('focused-layout-review', 1, el('div', {class:'focused-layout-drawing focus-flow-visual home-plan-empty'},
    el('span', {}, '整戶平面草案')), [
    el('h1', {}, '你想規劃哪些房間？'),
    el('p', {}, '列出要設計的房間。知道尺寸或哪些房間相通，也可以一起告訴我。'),
    el('form', {id:'whole-brief-form', onsubmit:event => {
      event.preventDefault();
      const input = field.value.trim();
      const brief = isWholeHomeBrief(input) ? input : '規劃整戶：' + input;
      const proposed = proposedSpaces(brief);
      if (new Set(proposed.map(space => space.name)).size < 2) {
        feedback.textContent = '先列出至少兩間房，例如客廳、書房。';
        return;
      }
      // This form is already scoped to a whole-home request.
      const selectedId = activeSpace()?.id;
      draft.idea = brief;
      applyBriefSpaces(proposed);
      buildBriefPlan();
      if (draft.homeModel) {
        const index = draft.spaces.findIndex(space => space.id === selectedId);
        if (index >= 0) draft.activeSpace = index;
        useSelectedSpace();
        go('layout-preview');
      }
      else feedback.textContent = '無法建立這份配置。請確認房間名稱及數量。';
    }}, field, feedback),
  ], [
    draft.homeModel ? link('返回現有平面', 'layout-preview', 'text-link') : link('上傳現有平面圖', 'space', 'text-link'),
    el('button', {type:'submit', form:'whole-brief-form', class:'button primary'}, '畫整戶平面'),
  ]);
}

// #98 整戶 3D: the shared component (fast-route/lib/home3d.js, built separately) is loaded only when asked for.
let homeScene;
let wholeView = 'plan';
function wholeLayoutPage() {
  const home = draft.homeModel;
  const selected = activeSpace();
  const byId = new Map(draft.spaces.map(space => [space.id, space]));
  const rooms = home.rooms.map(room => ({...room, name:byId.get(room.id)?.name || room.name}));
  const drawn = svg(wholeHomePlan({...home, rooms}, selected?.id));
  const proposed = home.source.kind === 'brief';
  const roomLink = selected && room3DLink('看' + selected.name + ' 3D','button primary');
  const editLink = selected && draft.unlocked && link('編輯' + selected.name,'edit','button secondary');
  const choose = id => {
    const index = draft.spaces.findIndex(space => space.id === id);
    if (index < 0) return;
    draft.activeSpace = index;
    useSelectedSpace();
    if (wholeView === '3d' && homeScene) {
      // The 3D stays mounted: only the selection moves, here and in the room list.
      homeScene.setSelectedRoom?.(id);
      screen.querySelectorAll('[data-pick-room]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.pickRoom === id)));
      if (roomLink) roomLink.textContent = '看' + activeSpace().name + ' 3D';
      if (editLink) editLink.textContent = '編輯' + activeSpace().name;
      saveProjects();
      return;
    }
    render(false);
    [...screen.querySelectorAll('[data-pick-room]')].find(button => button.dataset.pickRoom === id)?.focus({preventScroll:true});
  };
  drawn.addEventListener('click', event => {
    const id = event.target.closest('[data-plan-room]')?.dataset.planRoom;
    if (id) choose(id);
  });
  const area = home.rooms.reduce((sum, room) => sum + signedArea(room.polygon), 0);
  const confirmedArea = !proposed && home.scale.method !== 'estimated';
  const hasHallway = rooms.some(room => room.type === '走道');
  const designRooms = rooms.filter(room => room.type !== '走道' && byId.has(room.id));
  const partial = Boolean(draft.generated || draft.manualLayout === 'ready') && home.source.kind === 'plan'
    && rooms.some(room => room.type !== '走道' && !byId.has(room.id));
  const areaLabel = value => Math.round(value / 3.3058 * 10) / 10 + ' 坪（' + Math.round(value * 10) / 10 + ' ㎡）';
  const designArea = partial ? designRooms.reduce((sum, room) => sum + signedArea(room.polygon), 0) : area;
  const holder = wholeView === '3d' && el('div', {class:'whole-home-3d', role:'group', 'aria-label':'整戶 3D'},
    el('p', {role:'status', class:'muted'}, '正在打開整戶 3D…'));
  const focusView = () => screen.querySelector('.whole-view-toggle [aria-pressed="true"]')?.focus({preventScroll:true});
  const backToPlan = message => {
    const hadFocus = screen.contains(document.activeElement);
    const roomId = document.activeElement?.dataset?.pickRoom;
    homeScene?.dispose?.();
    homeScene = undefined;
    wholeView = 'plan';
    render(false);
    if (message) screen.querySelector('.whole-view-note')?.replaceChildren(message);
    if (!hadFocus) return;
    const room = roomId && [...screen.querySelectorAll('[data-pick-room]')].find(button => button.dataset.pickRoom === roomId);
    if (room) room.focus({preventScroll:true});
    else focusView();
  };
  if (holder) import('./fast-route/lib/home3d.js').then(module => {
    if (!holder.isConnected || wholeView !== '3d') return;
    holder.replaceChildren();
    homeScene = module.mountHome3D(holder, home, {selectedRoomId:selected?.id, selectableRoomIds:designRooms.map(room => room.id),
      lookForRoom:room => { const space = byId.get(room.id); return space ? roomLookBase(draft, space) : null; },
      // The same room layout the single-room views use, so each room shows the furniture that really fits.
      sizeForRoom:room => { const space = byId.get(room.id); return space ? focusedRoomGeometry(space) : null; },
      onSelectRoom:id => choose(id),
      onContextLost:() => backToPlan('整戶 3D 停止了（顯示卡資源不足），先看平面；房間清單一樣可以選。')});
    if (!homeScene) backToPlan('這個裝置目前無法打開整戶 3D，仍可看平面與房間清單。');
  }).catch(() => backToPlan('整戶 3D 現在打不開，先看平面；也可以選房看那一間的 3D。'));
  const visual = el('div', {class:'focused-layout-drawing focus-flow-visual whole-layout-visual'}, holder || drawn,
    !holder && el('p', {class:'home-plan-legend'}, '深色線是牆，棕色線是通道，藍色線是窗。'));
  return focusedFlow('focused-layout-review whole-layout-review', 1, visual, [
    el('h1', {}, partial ? '所選空間的平面配置' : '整戶的平面配置'),
    el('strong', {}, draft.manualLayout === 'ready' ? '現有平面配置・請核對尺寸' : generatedHome() ? '依你的需求與' + designStylesOf(draft).map(item => DESIGN_STYLES[item.index][0]).join('＋') + '生成・尺寸是暫估的，可以改'
      : proposed ? '依你的需求繪製・位置待確認' : '依上傳圖面繪製・請核對位置'),
    generatedHome() && draft.generated?.notes?.length > 0 && el('ul', {class:'flow-notes', 'aria-label':'這版格局的安排'},
      draft.generated.notes.map(text => el('li', {}, text))),
    el('p', {}, partial ? '本次設計 ' + designRooms.length + ' 間' + (confirmedArea ? '，所選面積約 ' + areaLabel(designArea) : '') + '。其他空間供定位。'
      : designRooms.length + ' 間空間' + (confirmedArea ? '，' + (hasHallway ? '含已讀到的走道' : '已讀到的總面積') + '約 ' + areaLabel(area) + '。' : '。')),
    el('div', {class:'segmented whole-view-toggle', role:'group', 'aria-label':'整戶檢視'},
      [['plan', '平面'], ['3d', '整戶 3D']].map(([key, label]) => button(label, () => { wholeView = key; render(false); focusView(); }, wholeView === key, 'seg-btn'))),
    el('small', {class:'whole-view-note', role:'status'}),
    el('p', {}, wholeView === '3d' ? '在 3D 或下方點一間，再看那一間的設計。' : '點圖面或從下方選房，再看那一間的設計。'),
    el('div', {class:'home-plan-rooms', role:'group', 'aria-label':'選擇房間'}, designRooms.map(room => el('button', {
        type:'button', 'data-pick-room':room.id, 'aria-pressed':String(room.id === selected?.id), onclick:() => choose(room.id),
      }, byId.get(room.id).name))),
    ...home.warnings.slice(0, 4).map(warning => el('small', {class:'muted'}, warning.message)),
    draft.wholePlan?.mediaId && planSourceReview(draft.wholePlan),
    // #98: a generated layout is changed by changing its conditions and generating again.
    ...(generatedHome() ? [link('修改空間條件，重新排', 'gather', 'text-link size-edit')] : [
      proposed && el('a', {class:'text-link', href:href('layout-preview') + '&brief=1'}, '修改房間或走道需求'),
      link('修改空間條件或換平面圖', 'space', 'text-link size-edit')]),
    !draft.unlocked && el('a', {class:'plan-upgrade', href:href('pricing') + '&from=layout-preview'},
      el('span', {class:'plan-upgrade-icon'}, IC.lock()),
      el('strong', {}, '解鎖完整設計'), el('b', {}, '看方案')),
  ], [
    roomLink, editLink,
  ]);
}

function planSourceReview(plan) {
  const status = el('small', {role:'status', class:'muted'});
  const preview = el('div', {class:'home-source-preview'});
  const source = el('details', {class:'home-plan-source'}, el('summary', {}, '核對原始平面圖'), preview);
  const owner = projects.get(projectId);
  const read = () => draftStore.readProjectMedia(plan.mediaId, projectMediaScope(owner));
  source.addEventListener('toggle', async () => {
    if (!source.open || preview.dataset.loaded) return;
    preview.dataset.loaded = 'true';
    const record = await read().catch(() => null);
    if (!source.isConnected) return;
    if (!record?.blob) { status.textContent = '此裝置未保存原圖，請重新上傳。'; return; }
    if (!record.blob.type.startsWith('image/')) { preview.append('PDF 可下載後核對。'); return; }
    const url = URL.createObjectURL(record.blob);
    const image = el('img', {src:url, alt:'你上傳的原始平面圖'});
    displayedPhotoUrls.set(image, url);
    preview.append(image);
  });
  const download = button('下載原始平面圖', async () => {
    try {
      const record = await read();
      if (!record?.blob) throw Error('missing media');
      const url = URL.createObjectURL(record.blob);
      el('a', {href:url, download:plan.name}).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { status.textContent = '此裝置未保存原圖，請重新上傳。'; }
  }, null, 'text-link');
  source.append(download, status);
  return source;
}

function layoutPreviewPage() {
  if (draft.homeModel?.source.kind === 'brief' && new URLSearchParams(location.hash.split('?')[1]).get('brief') === '1') return wholeBriefPrompt();
  if (draft.homeModel?.rooms.length > 1) return wholeLayoutPage();
  if (!draft.wholePlan && isWholeHomeBrief(draft.idea)) return wholeBriefPrompt();
  const selected = draft.spaces[draft.activeSpace];
  if (!selected?.name) return focusedSpacePage();
  const phone = matchMedia('(max-width: 720px)').matches;
  const planRooms = draft.spaces.filter(space => space.planRoomName !== undefined);
  const whole = Boolean(draft.wholePlan) && planRooms.length > 1;
  const drawn = (geometry, look) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(roomReferencePlan(geometry, look, false, true));
  const size = referenceRoom();
  let visual, about;
  if (whole) {
    const fallback = {
      'no-trace':'隔間與相對位置還未讀出。',
      scale:'格局缺少可核對的尺寸或比例。',
      rooms:'讀到的房間邊界需要再核對。',
      walls:'隔間與相鄰房間的位置需要再核對。',
      openings:'門窗與隔間的相對位置需要再核對。',
      topology:'整戶房間之間的連接需要再核對。',
    };
    const ping = Math.round(planRooms.reduce((sum, space) => {
      const {w, d} = spaceSize(space);
      return sum + w * d;
    }, 0) / 3.3058 * 10) / 10;
    const unsure = planRooms.filter(space => space.unsure).length;
    visual = el('div', {class:'focused-layout-drawing focus-flow-visual whole-plan-tiles'},
      el('small', {}, '照你上傳的平面圖畫的'),
      el('ul', {'aria-label':'整戶各空間的平面配置'}, planRooms.map(space => {
        const geometry = focusedRoomGeometry(space);
        return el('li', {},
          el('img', {alt:space.name + '平面配置・' + dimensionLabel(geometry), draggable:'false', src:drawn(geometry, roomLook(draft, space))}),
          el('strong', {}, space.name), el('span', {}, floorAreaPing(spaceSize(space)) + ' 坪'));
      })));
    about = [
      el('p', {}, phone ? '照你的平面圖，' + planRooms.length + ' 間、約 ' + ping + ' 坪'
        : '讀到 ' + planRooms.length + ' 間、室內約 ' + ping + ' 坪。每一間都照你的尺寸擺好了。'),
      el('small', {class:'muted'}, (fallback[draft.wholePlan.layoutStatus] || fallback['no-trace']) +
        '各間先按讀到的尺寸分開畫。' + (unsure ? '有 ' + unsure + ' 間的尺寸是估的。' : '')),
      draft.wholePlan?.mediaId && planSourceReview(draft.wholePlan),
    ];
  } else {
    // Each size says where it comes from: a length the user typed next to a usual width is not "the usual size".
    const [lengthFrom, widthFrom, heightFrom] = ['w', 'd', 'h'].map(field => sizeSource(selected, field));
    const fromPlan = selected.planRoomName !== undefined && !['w', 'd'].some(field => selected.manualDimensions?.has(field));
    const mixed = lengthFrom !== widthFrom;
    const said = {typed:'是你給的', plan:'是平面圖讀到的', estimate:'是暫估的', usual:'先用常見值'};
    const basis = mixed ? '長 ' + size.w + ' 公尺' + said[lengthFrom] + '、寬 ' + size.d + ' 公尺' + said[widthFrom]
      : {typed:'照你給的 ', plan:'照平面圖讀到的 ', estimate:'先用暫估尺寸 ', usual:'先用常見尺寸 '}[lengthFrom] + size.w + ' × ' + size.d + ' 公尺';
    const windows = ['落地窗', '半窗'].includes(selected.window) ? '、一面' + selected.window : selected.window === '無窗' ? '、沒有窗' : '';
    const aisle = aisleWidth(roomLayout(size), size.openKitchen);
    visual = el('div', {class:'focused-layout-drawing focus-flow-visual'},
      el('img', {alt:selected.name + '平面配置・' + dimensionLabel(size), draggable:'false', src:drawn(size, roomLook())}),
      el('small', {}, fromPlan ? '照你上傳的平面圖畫的' : generatedHome() ? '依你確認的條件生成' : '照你給的條件畫的'));
    about = [
      el('p', {}, phone ? basis + (mixed ? '。' : '畫的')
        : basis + (mixed ? (windows ? '，' + windows.slice(1) : '') + '。' : windows + '畫的。') + (Number.isFinite(aisle) && aisle >= 0.9 ? '走道都留了 90 公分以上。' : '')),
      // The sizes this drawing used, each with its source, and the way back to change them.
      el('div', {class:'spec-table size-summary', role:'group', 'aria-label':'這張圖用的尺寸'},
        [['長', size.w, lengthFrom], ['寬', size.d, widthFrom], ['天花板', Number(selected.h) || 2.8, heightFrom]].map(([name, value, from]) =>
          el('div', {class:'spec-row'}, el('b', {}, name), el('span', {}, value + ' 公尺'), el('span', {}, SIZE_SOURCES[from])))),
    ];
  }
  return focusedFlow('focused-layout-review', 1, visual, [
      el('h1', {}, whole ? '整戶的平面配置' : selected.name + '的平面配置'),
      ...[about].flat(),
      // Back to the sizes of this same home; what was filled in, and the look, are still there.
      link('修改尺寸', generatedHome() ? 'gather' : 'space', 'text-link size-edit'),
      !draft.unlocked && el('a', {class:'plan-upgrade', href:href('pricing') + '&from=layout-preview'},
        el('span', {class:'plan-upgrade-icon'}, IC.lock()),
        el('span', {}, el('strong', {}, whole ? '想改隔間、換擺法？' : '想換擺法、移家具？'),
          el('small', {}, phone ? '精修在訂閱後打開' : '格局精修在訂閱後打開')), el('b', {}, '訂閱')),
    ], [
      draft.unlocked && el('div', {class:'focus-footer-links'},
        room3DLink(whole ? '看整戶 3D' : '看 3D', 'text-link'), link('查看示意施工圖', 'drawings', 'text-link')),
      !draft.unlocked && room3DLink(whole ? '看整戶 3D' : '看 3D', 'button primary'),
      draft.unlocked && link('編輯空間', 'edit', 'button primary'),
    ]);
}

function planSpace(room) {
  return {...namedSpace(room.name), w:room.len, d:room.wid, unsure:room.unsure,
    planRoomName:room.identityAmbiguous ? null : room.name};
}

function uniquePlanSpaces(spaces) {
  const unique = new Map();
  for (const space of spaces) {
    const label = space.planRoomName !== undefined ? space.planRoomName : space.name;
    const key = label?.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
    if (key) unique.set(key, unique.has(key) ? null : space);
  }
  return unique;
}

// Rooms read from a drawing, each merged with the saved room of the same unique name so hand-typed sizes survive.
function mergePlanSpaces(spaces, recognized) {
  const previous = uniquePlanSpaces(spaces);
  const next = recognized.map(planSpace);
  const pairs = new Map();
  // The parser flags synthesized duplicates separately. Match only a unique label on both sides.
  for (const [key, incoming] of uniquePlanSpaces(next)) {
    const saved = previous.get(key);
    if (incoming && saved) pairs.set(incoming, saved);
  }
  return next.map(incoming => {
    const saved = pairs.get(incoming);
    if (!saved) return incoming;
    // An estimate (暫估, #98) is not a hand-typed value: the plan's size replaces it and the estimate mark goes.
    const hasManualValue = field => saved.manualDimensions?.has(field)
      || (saved.planRoomName === undefined && Boolean(saved[field]) && !saved.estimated?.has(field));
    const wEdited = hasManualValue('w');
    const dEdited = hasManualValue('d');
    if (wEdited) (saved.manualDimensions ??= new Set()).add('w');
    else { saved.w = incoming.w; saved.estimated?.delete('w'); }
    if (dEdited) (saved.manualDimensions ??= new Set()).add('d');
    else { saved.d = incoming.d; saved.estimated?.delete('d'); }
    if (saved.sizeText) for (const field of ['w', 'd']) delete saved.sizeText[field];
    saved.unsure = incoming.unsure && (!wEdited || !dEdited);
    saved.planRoomName = incoming.planRoomName;
    return saved;
  });
}

const impressionColors = [
  ['#d6b790','#f2eee4','#a7523d'],
  ['#bcb3a4','#e7e6e3','#72777a'],
  ['#c5a47d','#eee3d0','#636b50'],
];

// 「我聽到的」: the rooms and words from what the user said, then what the liked pictures have in common.
function heardSection(spaces = draft.spaces, text = draft.idea) {
  const said = heardTags(text, spaces.filter(space => space.name && !space.assumed).map(space => space.name));
  const liked = guessedTags().filter(([mark]) => mark === '✓').map(([, tag]) => tag);
  const tags = [...new Set([...said, ...liked])];
  return tags.length > 0 && el('section', {class:'impression-tags'},
    el('h2', {}, '我聽到的'), el('div', {}, tags.map(tag => el('span', {}, tag))));
}

const WARM_LIVING = './imagery/hq-living-lighting.jpg';
// The picture of a feel: a look, and optionally the same look under warm light.
function impressionPicture(room, style, className, warm = false) {
  const warmth = warm ? ' sepia(.22) saturate(1.12)' : '';
  if (room === null) {
    return el('div', {class:className + ' impression-palette','aria-hidden':'true', style:warm ? 'filter:' + warmth.trim() : ''},
      impressionColors[style].map(color => el('span', {style:'background:' + color})));
  }
  if (room === 0) {
    const lit = warm && style === 0;
    return el('img', {class:className, src:lit ? WARM_LIVING : image(style), alt:'', style:warm && !lit ? 'filter:' + warmth.trim() : ''});
  }
  return el('img', {class:className, src:roomScene(room), alt:'',
    style:'filter:' + ['none','saturate(.56) hue-rotate(-9deg)','sepia(.18) hue-rotate(18deg) saturate(.86)'][style].replace(/^none$/, warm ? '' : 'none') + warmth});
}

function finishFocusedSketch(style, proposed) {
  setStyle(style);
  // The picture just drawn is 「這個」. Warm light stays on once chosen; a grey choice is now the look itself.
  draft.feelBase = style;
  if (draft.feel !== 'warm') draft.feel = 'this';
  applyBriefSpaces(proposed);
  if (draft.spaces.length) useSelectedSpace();
}

function applyBriefSpaces(proposed, state = draft) {
  if (state.lastBrief !== state.idea) {
    const existing = state.spaces.filter(space => space.name);
    // A room that was only assumed gives way as soon as the user names one.
    const manual = existing.filter(space => !space.fromBrief && !(space.assumed && proposed.length));
    state.spaces = [...proposed.map(space => {
      const saved = existing.find(item => item.name === space.name);
      // A later sentence can add a size or a window; it never replaces one the room already has.
      const said = saved && Object.fromEntries(['w', 'd', 'h', 'window'].filter(field => !saved[field] && space[field]).map(field => [field, space[field]]));
      return {...(saved ?? space), ...said, deskByWindow:space.deskByWindow, fromBrief:true, assumed:false};
    }), ...manual.filter(space => !proposed.some(item => item.name === space.name))];
    state.lastBrief = state.idea;
    state.activeSpace = 0;
  }
}

// The room the feel picture shows: the first named room, a colour sample for a custom space, the living room when none is named.
function feelRoom(spaces) {
  const first = spaces.find(space => space.room != null) ?? spaces[0];
  return first?.room ?? (first ? null : 0);
}

// B2 (drawing the first picture) and B6 (building the 3D room). Both move on by themselves.
function focusedProgress(sketch) {
  const progress = el('progress', {max:100, value:0, 'aria-label':'準備進度'});
  const count = el('span', {class:'focus-progress-count'}, '0%');
  const remaining = el('small', {class:'progress-eta'});
  // Only what the next screen really does with this room: no rules check, no market prices.
  const lines = sketch ? ['聽懂你要的感覺','挑配色與材質','打光、算出畫面'] : ['照你的尺寸蓋出房間','放進真實尺寸的家具','套上你選的風格材質','用尺寸估初步報價'];
  const rows = lines.map(label => el('li', {}, el('span', {'aria-hidden':'true'}), label));
  const step = el('span', {role:'status',class:'sr-only'}, lines[0]);
  const frame = el('div', {class:'focus-grid-art focus-flow-visual'});
  const style = sketch ? draft.impressionStyle ?? recommendedStyles()[0].style : draft.style;
  const proposed = sketch ? proposedSpaces(draft.idea) : [];
  const room = activeSpace()?.room ?? null;
  if (!sketch) {
    frame.classList.add('focus-preparing-design');
    frame.append(impressionPicture(room, style, 'focus-generating-preview'));
  } else {
    // The picture is still being drawn: it shows through, out of focus.
    frame.append(el('div', {class:'sketch-blur','aria-hidden':'true'}, impressionPicture(feelRoom(proposed), style, 'sketch-picture')));
  }
  const state = draft;
  const id = projectId;
  const hash = location.hash;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duration = sketch ? (reducedMotion ? 900 : 4200) : 3200;
  remaining.textContent = sketch ? '大約 10 秒' : '約剩 ' + Math.ceil(duration / 1000) + ' 秒';
  const images = [...frame.querySelectorAll('img')];
  let running = false;
  const start = () => {
    if (draft !== state || location.hash !== hash || !frame.isConnected || running) return;
    running = true;
    let visibleTime = 0;
    let previous = performance.now();
    ticker = setInterval(() => {
      const now = performance.now();
      if (!document.hidden) visibleTime += Math.min(now - previous, 120);
      previous = now;
      const fraction = Math.min(1, visibleTime / duration);
      const percent = Math.floor(fraction * 100);
      progress.value = percent;
      count.textContent = percent + '%';
      if (!sketch) remaining.textContent = fraction >= 1 ? '完成' : '約剩 ' + Math.ceil((1 - fraction) * duration / 1000) + ' 秒';
      const active = Math.min(lines.length - 1, Math.floor(fraction * lines.length));
      rows.forEach((row, index) => {
        row.dataset.state = fraction === 1 || index < active ? 'done' : index === active ? 'active' : 'waiting';
      });
      const label = lines[active];
      if (label !== step.textContent) step.textContent = label;
      if (fraction < 1) return;
      clearInterval(ticker);
      if (draft !== state || location.hash !== hash) return;
      if (sketch) {
        finishFocusedSketch(style, proposed);
        state.seenSketch = true;
      } else {
        state.seen3D = true;
      }
      location.replace(sketch ? href('impression', id) : href('result', id) + '&view=orbit');
    }, 60);
  };
  if (images.length) {
    const loadDeadline = setTimeout(start, 2800);
    Promise.allSettled(images.map(img => img.decode())).then(() => {
      clearTimeout(loadDeadline);
      start();
    });
  } else queueMicrotask(start);
  if (sketch) {
    frame.append(el('div', {class:'sketch-status'},
      el('span', {class:'sketch-spinner','aria-hidden':'true'}), el('h1', {}, '正在畫你說的空間'), remaining));
    return focusedFlow('focus-progress focus-sketch', 0, frame, [
      draft.idea.trim() && el('blockquote', {class:'focus-brief-message'}, draft.idea.trim()),
      heardSection(proposed, draft.idea),
      step,
      el('ol', {class:'focus-progress-steps'}, rows),
    ], [el('small', {}, '示範預覽，畫好會自動出現。'), el('a', {href:'#entry', class:'text-link'}, '離開')]);
  }
  return focusedFlow('focus-progress focus-generating', 2, frame, [
    el('h1', {}, '正在把' + looks[draft.style] + '套進你的空間'),
    step, el('div', {class:'focus-progress-meta'}, count, remaining),
    el('div', {class:'progress-track'}, progress),
    el('ol', {class:'focus-progress-steps'}, rows),
  ], [el('small', {}, '示範資料')]);
}

// B3 reads the saved look; revisiting it must preserve changes to the room.
function impressionPage() {
  const picture = impressionPicture(feelRoom(draft.spaces), draft.style, 'impression-cover', draft.feel === 'warm');
  const visual = el('div', {class:'focused-idea-photo focus-flow-visual', role:'img',
    'aria-label':looks[draft.style] + '風格示意圖'}, picture);
  return el('section', {class:'impression'},
    focusedHeader(0),
    el('h1', {class:'sr-only'}, '照你說的，先畫一版感覺'),
    visual,
    el('footer', {class:'focus-flow-footer'}, link('用我家的尺寸畫', 'space', 'button primary')));
}

const roomWindowTypes = ['', '落地窗', '半窗', '無窗', '開放通道'];
function roomWindowSelect(label, value, change) {
  return el('label', {class:'stack'}, label,
    el('select', {'aria-label':label, onchange:event => change(event.target.value)},
      roomWindowTypes.map(type => el('option', {value:type, selected:value === type}, type || '尚未確認'))));
}

const modeledSpace = (space, state = draft) => state.homeModel?.rooms.some(room => room.id === space.id);
const windowPlacementNote = space => '窗位依整戶圖面。' + (space.window ? '已記錄 ' + space.window + ' 的需求，位置待核對。' : '未確認的窗戶位置不先標入。');

function importedFloorSize(space, state = draft) {
  if (state.homeModel?.source.kind !== 'plan') return null;
  const room = state.homeModel.rooms.find(room => room.id === space.id);
  if (!room) return null;
  const [, , width, depth] = planBounds(room.polygon, 0);
  const round = n => Math.round(n * 100) / 100;
  return {w:round(Math.max(width, depth)), d:round(Math.min(width, depth))};
}

// D3. The panel keeps room edits and files in memory until 「套用」, then redraws in place.
const SPACE_KINDS = ['客廳', '臥室', '廚房', '餐廳', '衛浴', '書房', '儲藏室'];
let closeOpenSpaceEditor = null;
function openSpaceEditor(onApplied, {focus} = {}) {
  const state = draft;
  const working = {...state, spaces:structuredClone(state.spaces)};
  const uploads = new Map();
  const dialog = el('dialog', {class:'space-edit-panel', 'aria-labelledby':'space-edit-title'});
  const build = () => {
    const selected = working.spaces[working.activeSpace];
    const reader = spaceFileReader(state, {onRead:(file, result) => {
      writeFields();
      if (result.photo || result.rooms?.length > 1) {
        const asset = spaceUploadMedia(file);
        result.mediaId = asset.id;
        uploads.set(asset.id, asset);
      }
      applySpaceFile(working, file, result, {syncSelection:false});
      build();
      dialog.querySelector('.space-edit-body h3')?.focus();
    }});
    const kinds = SPACE_KINDS.includes(selected.kind) ? SPACE_KINDS : [selected.name, ...SPACE_KINDS];
    const current = SPACE_KINDS.includes(selected.kind) ? selected.kind : selected.name;
    const planSize = importedFloorSize(selected, working);
    const kindSelect = el('select', {'aria-label':'房型'}, kinds.map(kind => el('option', {value:kind, selected:kind === current}, kind)));
    const number = (field, label, usual) => {
      const value = planSize?.[field] ?? (selected.manualDimensions?.has(field) ? selected[field] : selected[field] || usual);
      return el('input', {type:'number', inputmode:'decimal', step:'0.01', min:LIMITS[field][0], max:LIMITS[field][1],
        'aria-label':label, value, 'data-initial':String(value), readonly:planSize && field !== 'h' ? '' : null, required:''});
    };
    const sizes = {w:number('w', '長（公尺）', selected.defaults[0]), d:number('d', '寬（公尺）', selected.defaults[1]), h:number('h', '天花板高度（公尺）', 2.8)};
    // A box still showing the usual sizes follows the room type, so what is shown is what 套用 draws.
    kindSelect.addEventListener('change', () => {
      const usual = namedSpace(kindSelect.value).defaults;
      ['w', 'd'].forEach((field, index) => {
        const input = sizes[field];
        if (input.readOnly || selected[field] || input.value !== input.dataset.initial) return;
        input.value = input.dataset.initial = String(usual[index]);
      });
    });
    const windowSelect = el('select', {'aria-label':'窗型'}, roomWindowTypes.map(type => el('option', {value:type, selected:(selected.window ?? '') === type}, type || '尚未確認')));
    const note = el('small', {class:'space-edit-note', role:'alert'});
    const apply = el('button', {type:'submit', class:'button primary'}, '套用');
    const reading = () => reader.feedback.dataset.uploadState === 'reading';
    reader.onReadingChange = () => { apply.disabled = reading(); apply.textContent = reading() ? '讀檔中…' : '套用'; };
    reader.onReadingChange();
    const writeFields = () => {
      if (kindSelect.value !== current) {
        const {kind, room, defaults} = namedSpace(kindSelect.value);
        rejectAppliedPhotoField(selected, 'room');
        const name = selected.assumed || !selected.name || selected.name === selected.kind ? kind : selected.name;
        Object.assign(selected, {name, kind, room, defaults, assumed:false, roomChosenByOwner:true});
      }
      for (const [field, input] of Object.entries(sizes)) {
        if (input.value === input.dataset.initial) continue;
        selected[field] = input.value;
        selected.approx = false;
        (selected.manualDimensions ??= new Set()).add(field);
      }
      if (windowSelect.value !== (selected.window ?? '')) {
        rejectAppliedPhotoField(selected, 'windowType');
        Object.assign(selected, {window:windowSelect.value, windowChosenByOwner:Boolean(windowSelect.value), suggestedWindow:undefined});
      }
    };
    const commit = event => {
      event.preventDefault();
      if (reading()) return;
      const wrong = Object.entries(sizes).find(([, input]) => !input.validity.valid);
      if (wrong) {
        note.textContent = (wrong[0] === 'h' ? '天花板高度' : wrong[0] === 'w' ? '長' : '寬') + '要在 ' + LIMITS[wrong[0]].join('–') + ' 公尺之間';
        wrong[1].focus();
        return;
      }
      writeFields();
      Object.assign(state, {spaces:working.spaces, activeSpace:working.activeSpace, wholePlan:working.wholePlan, homeModel:working.homeModel});
      if (state.homeModel?.source.kind === 'brief') buildBriefPlan();
      const referenced = new Set(working.spaces.flatMap(space => (space.photos ?? []).map(photo => photo.mediaId)));
      if (working.wholePlan?.mediaId) referenced.add(working.wholePlan.mediaId);
      const media = [...uploads.values()].filter(record => referenced.has(record.id));
      useSelectedSpace();
      saveProjects(media);
      dialog.close();
      onApplied();
    };
    const row = (label, ...value) => el('div', {class:'space-row'}, el('div', {}, el('strong', {}, label)), el('div', {class:'space-value'}, value));
    const shot = selected.source === 'photo' && selected.photos?.find(photo => photo.mediaId === selected.activePhotoId);
    // The panel says what is wrong in its own words (note), so the browser's bubble is off.
    dialog.replaceChildren(el('form', {class:'space-edit-form', novalidate:'', onsubmit:commit},
      el('header', {class:'space-edit-head'}, el('h2', {id:'space-edit-title'}, '修改空間'),
        el('button', {type:'button', class:'space-edit-close', 'aria-label':'取消並關閉', onclick:() => dialog.close()}, ic('<path d="m6 6 12 12M18 6 6 18"/>'))),
      el('div', {class:'space-edit-body'},
        el('h3', {tabindex:'-1'}, selected.name),
        row('房型', kindSelect),
        row('長 × 寬', sizes.w, el('span', {'aria-hidden':'true'}, '×'), sizes.d, el('span', {}, '公尺')),
        planSize && el('small', {class:'muted'}, '長寬依整戶圖面，換平面圖可一併更新隔間。'),
        row('天花板高度', sizes.h, el('span', {}, '公尺')),
        row('窗型', windowSelect),
        modeledSpace(selected, working) && el('small', {class:'muted'}, windowPlacementNote(selected)),
        el('div', {class:'space-sources', role:'group', 'aria-label':'換照片或平面圖'},
          el('label', {class:'space-source'}, reader.input('換照片', 'image/jpeg,image/png,image/webp'), IC.camera(), el('strong', {}, '換照片')),
          el('label', {class:'space-source'}, reader.input('換平面圖', MEDIA.join(',')), IC.upload(), el('strong', {}, '換平面圖'), el('small', {}, '一間或整戶'))),
        el('small', {id:'space-image-privacy', class:'muted'}, '選檔後會送至 AI 讀圖服務。'),
        reader.feedback,
        !reading() && shot && photoCheck(selected, shot, {state:working, blob:uploads.get(shot.mediaId)?.blob, title:photoReadTitle(selected, shot),
          onAdopt:field => {
            if (reading()) return;
            writeFields();
            confirmPhotoField(selected, shot.analysis, field, shot.mediaId);
            build();
            dialog.querySelector('.space-edit-body h3')?.focus();
          },
          actions:{sizes:() => sizes.w.focus(), window:el('small', {}, '在上方「窗型」選擇')}}),
        note),
      el('footer', {class:'space-edit-actions'},
        el('button', {type:'button', class:'button secondary', onclick:() => dialog.close()}, '取消'), apply)));
  };
  build();
  const close = () => {
    if (closeOpenSpaceEditor !== close) return;
    closeOpenSpaceEditor = null;
    if (entryImageRequest?.state === state) abortSpaceRead();
    dialog.remove();
    screen.querySelector('.focus-edit-space, .more-btn')?.focus({preventScroll:true});
  };
  closeOpenSpaceEditor = close;
  dialog.addEventListener('close', close, {once:true});
  screen.append(dialog);
  dialog.showModal();
  dialog.querySelector(focus === 'sizes' ? 'input[aria-label="長（公尺）"]' : 'select')?.focus();
  return dialog;
}

// B4. How big is the room: a photo, a plan (one room or the whole home) or the sizes, whichever the user has.
// Whatever is left empty uses the usual size for that kind of room.
function focusedSpacePage() {
  const state = draft;
  // Nothing named a room yet: the living room the first picture showed is assumed until a sentence, photo or plan says otherwise.
  if (state.spaces.some(space => !space.name)) state.spaces = state.spaces.filter(space => space.name);
  if (!state.spaces.length) state.spaces.push(Object.assign(applySpaceBrief(namedSpace('客廳'), state.idea), {assumed:true}));
  const spaces = state.spaces;
  if (!spaces[state.activeSpace]) state.activeSpace = 0;
  const selected = spaces[state.activeSpace];
  const phone = matchMedia('(max-width: 720px)').matches;
  const unit = phone ? 'm' : '公尺';
  const reader = spaceFileReader(state);
  const sizeNote = el('small');
  const heightNote = el('small');
  const planSize = importedFloorSize(selected, state);
  // Under each row: where its numbers come from (typed, read from a plan, or the usual value), or what is wrong with them.
  const describe = () => {
    const range = field => LIMITS[field][0] + '–' + LIMITS[field][1] + ' 公尺之間';
    const [lengthFrom, widthFrom] = ['w', 'd'].map(field => sizeSource(selected, field));
    const wrong = [['w', '長', length], ['d', '寬', width]].find(([, , input]) => input && !input.validity.valid);
    const part = (from, usual) => ({typed:'是你給的', plan:'是平面圖讀的', estimate:'是暫估的', usual:'先用常見值 ' + usual})[from];
    const planEstimate = hasPlanRoom(selected) && selected.unsure && !['w', 'd'].some(field => selected.estimated?.has(field));
    sizeNote.dataset.invalid = String(Boolean(wrong));
    sizeNote.textContent = planSize ? '長寬依整戶圖面，換平面圖可一併更新隔間。'
      : wrong ? wrong[1] + '要在 ' + range(wrong[0]) + '，改好才能畫'
      : lengthFrom !== widthFrom ? '長' + part(lengthFrom, selected.defaults[0]) + '，寬' + part(widthFrom, selected.defaults[1]) + '，可以改'
      : lengthFrom === 'usual' ? (selected.source === 'photo' ? '照片看不出尺寸，先用常見值，可以改' : '常見尺寸，可以改')
      : lengthFrom === 'plan' ? (selected.unsure ? '從平面圖估的，可以改' : '從平面圖讀的，可以改')
      : lengthFrom === 'estimate' ? (planEstimate ? '從平面圖估的，可以改' : '暫估的尺寸，可以改')
      : '照你給的，可以改';
    const tall = height && !height.validity.valid;
    heightNote.dataset.invalid = String(Boolean(tall));
    heightNote.textContent = tall ? '高度要在 ' + range('h') + '，改好才能畫' : selected.h ? '照你給的，可以改' : '不知道就先這樣';
  };
  const number = (field, label, usual) => el('input', {type:'number', inputmode:'decimal', step:'0.01', min:LIMITS[field][0], max:LIMITS[field][1],
    // The usual size is already in the field, so 「下一步」 works as is; it stays the usual value until changed.
    'aria-label':label, placeholder:String(usual), value:planSize?.[field] ?? (selected[field] || usual),
    readonly:planSize && field !== 'h' ? '' : null, oninput:event => {
      selected[field] = event.target.value;
      selected.approx = false;
      // An emptied field is no longer a size the user gave: a plan read later may fill it.
      (selected.manualDimensions ??= new Set())[event.target.value ? 'add' : 'delete'](field);
      describe();
    }});
  let length, width, height;
  length = number('w', '長（公尺）', selected.defaults[0]);
  width = number('d', '寬（公尺）', selected.defaults[1]);
  height = number('h', '天花板高度（公尺）', 2.8);
  describe();
  const sources = el('div', {class:'space-sources', role:'group', 'aria-label':'資料來源'},
    el('label', {class:'space-source', 'data-selected':String(selected.source === 'photo')},
      reader.input('拍照', 'image/jpeg,image/png,image/webp', {capture:'environment'}), IC.camera(), el('strong', {}, '拍照')),
    el('label', {class:'space-source', 'data-selected':String(selected.source === 'plan')},
      reader.input('平面圖，一間或整戶', MEDIA.join(',')), IC.upload(), el('strong', {}, '平面圖'), el('small', {}, '一間或整戶')));
  const named = spaces.filter(space => space.name);
  // A plan with several rooms is checked room by room first (B5′); everything else goes straight to its 3D.
  const proceed = () => {
    useSelectedSpace();
    state.sceneMode = 'orbit';
    if (state.homeModel?.source.kind === 'brief' || !state.wholePlan && isWholeHomeBrief(state.idea)) buildBriefPlan();
    go(wholePlanCheck() ? 'layout-preview' : 'generating');
  };
  // While a photo is being read the main button waits; only 「先用常見尺寸」 goes on without it.
  const reading = () => reader.feedback.dataset.uploadState === 'reading';
  const submit = el('button', {type:'submit', form:'focused-space-form', class:'button primary'}, '幫我設計成我的空間');
  const showReading = () => {
    submit.disabled = reading();
    submit.textContent = reading() ? '讀照片中…' : '幫我設計成我的空間';
  };
  reader.onReadingChange = showReading;
  showReading();
  // Which room this is. Changing it renames a room nobody named yet and takes that room's usual sizes.
  const kinds = ['客廳', '臥室', '廚房', '餐廳', '衛浴', '書房', '儲藏室'];
  const kindSelect = el('select', {'aria-label':'房型', onchange:event => {
    const {kind, room, defaults} = namedSpace(event.target.value);
    rejectAppliedPhotoField(selected, 'room');
    const name = selected.assumed || !selected.name || selected.name === selected.kind ? kind : selected.name;
    Object.assign(selected, {name, kind, room, defaults, assumed:false, roomChosenByOwner:true});
    useSelectedSpace();
    render(false);
    screen.querySelector('.space-kind select')?.focus({preventScroll:true});
  }}, (kinds.includes(selected.kind) ? kinds : [selected.name, ...kinds]).map(kind =>
    el('option', {value:kind, selected:kind === (kinds.includes(selected.kind) ? selected.kind : selected.name)}, kind)));
  const form = el('form', {id:'focused-space-form', class:'focused-space-form', onsubmit:event => {
    event.preventDefault();
    if (reading()) return;
    proceed();
  }},
    el('div', {class:'space-row space-kind'}, el('div', {}, el('strong', {}, '房型')), el('div', {class:'space-value'}, kindSelect)),
    el('div', {class:'space-row'}, el('div', {}, el('strong', {}, '長 × 寬'), sizeNote),
      el('div', {class:'space-value'}, length, el('span', {'aria-hidden':'true'}, '×'), width, el('span', {}, unit))),
    el('div', {class:'space-row'}, el('div', {}, el('strong', {}, phone ? '天花板' : '天花板高度'), heightNote),
      el('div', {class:'space-value'}, height, el('span', {}, unit))));
  const shots = selected.photos ?? [];
  const active = shots.find(shot => shot.mediaId && shot.mediaId === selected.activePhotoId) ?? shots.at(-1);
  const hasPhoto = Boolean(active || selected.photo);
  const visual = el('div', {class:'focused-idea-photo focus-flow-visual focus-space-photo', 'data-preview':hasPhoto ? 'photo' : 'feel'},
    hasPhoto ? draftPhotoImage(active ?? {src:selected.photo})
      : impressionPicture(feelRoom(named), state.style, 'impression-cover', state.feel === 'warm'),
    el('span', {class:'space-photo-pill'}, hasPhoto ? '你拍的照片' : '你選的感覺・' + looks[state.style]),
    hasPhoto && selected.observations?.length > 0 && el('ul', {class:'space-photo-notes', 'aria-label':'照片上看到的'},
      (active?.analysis?.observations ?? selected.observations).slice(0, 2).map(text => el('li', {title:text}, text))),
    hasPhoto && el('div', {class:'space-photo-thumbs'},
      shots.map((shot, index) => el('button', {type:'button', 'aria-label':'照片 ' + (index + 1), 'aria-pressed':String(shot === active),
        onclick:refresh(() => { selected.activePhotoId = shot.mediaId; })}, draftPhotoImage(shot))),
      el('label', {class:'space-photo-add'}, reader.input('再加一張照片', 'image/jpeg,image/png,image/webp'), IC.plus())));
  return focusedFlow('focused-space-review', 1, visual, [
    el('h1', {tabindex:'-1'}, selected.name + '有多大？'),
    el('p', {class:'space-hint'}, '給你手上有的就好，不知道的我們先用常見值。'),
    // A sentence or a plan can name several rooms; each keeps its own sizes.
    named.length > 1 && el('div', {class:'space-tabs', 'aria-label':'本案空間', role:'group'}, spaces.map((space, index) =>
      space.name && button(space.name, refresh(() => { state.activeSpace = index; useSelectedSpace(); }), space === selected))),
    sources,
    el('small', {id:'space-image-privacy', class:'muted'}, '選檔後會送至 AI 讀圖服務。'),
    reader.feedback,
    selected.source === 'photo' && !reading() && photoAdoptionChoices(selected, active, field => {
      if (reading()) return;
      confirmPhotoField(selected, active.analysis, field, active.mediaId);
      useSelectedSpace();
      render(false);
    }),
    form,
  ], el('div', {class:'space-actions'},
    button(phone ? '先用常見尺寸' : '不知道，先用常見尺寸', () => {
      // Whatever is empty or out of range uses the usual size.
      for (const [field, input] of [['w', length], ['d', width], ['h', height]]) if (!input.validity.valid) selected[field] = '';
      proceed();
    }, null, 'text-link link-button'),
    submit));
}

let walkthroughHintShown = false;
let orbitHintShown = false;
const LIGHT_TIMES = [['morning','早上'],['noon','中午'],['evening','傍晚'],['night','夜晚']];

const resultQuoteKey = (space, item) => (migrateQuoteKeys(), quoteKey(space, item));   // the same key as in quotedRoomCosts
const selectedQuoteItems = (space, items) =>
  items.filter(item => !draft.excludedQuoteKeys.has(resultQuoteKey(space, item)));

function resultQuote(space, size, look, onQuoteChange, assessment) {
  let items;
  const excluded = draft.excludedQuoteKeys;
  const quoteKey = item => resultQuoteKey(space, item);
  const categories = [
    ['工程', item => !['furniture','extra'].includes(item.key)],
    ['設計', () => false],
    ['家具家電', item => ['furniture','extra'].includes(item.key)],
  ];
  const sections = categories.map(() => el('details', {open:''}));
  const total = el('output', {'aria-label':'報價合計'});
  const range = el('p', {role:'status', class:assessment ? 'result-report-range' : null});
  const breakdown = el('div', {class:'result-quote-totals'});
  const included = rows => selectedQuoteItems(space, rows);
  const amountOf = ([low, high]) => Math.round((low + high) * 5000);
  const sumAmounts = rows => rows.reduce((total, item) => total + amountOf(item.values), 0);
  const quoteRange = values => price(values.map(value => Number(value.toFixed(1))));
  const money = value => Math.round(value * 10000).toLocaleString('zh-TW');
  const quantity = item => {
    const area = item.basis?.match(/× ([\d.]+) 坪$/)?.[1];
    return Number(area) > 0 ? [Number(area), area + ' 坪'] : [1, '1 式'];
  };
  const rowValues = item => {
    const [count, label] = quantity(item);
    return [item.name, label, item.values.map(value => money(value / count)).join('–'), item.values.map(money).join('–')];
  };
  const updateTotals = () => {
    const activeItems = included(items);
    const values = sumCosts(activeItems);
    const amount = sumAmounts(activeItems);
    total.textContent = '約 ' + amount.toLocaleString('zh-TW') + ' 元';
    // #98 C2: a room on estimated sizes says so next to its range.
    range.textContent = quoteRange(values) + (['w', 'd'].some(field => sizeSource(space, field) === 'estimate') ? '・尺寸是暫估的' : '') + '・實際以現場丈量為準';
    breakdown.replaceChildren(...categories.map(([name, match]) => {
      const rows = items.filter(match);
      const subtotal = sumAmounts(included(rows));
      return el('div', {}, el('strong', {}, name),
        el('output', {'aria-label':name + '小計'}, rows.length ? subtotal.toLocaleString('zh-TW') + ' 元' : (assessment ? '待確認' : '[ ]')),
        el('small', {}, rows.length ? (amount ? Math.round(subtotal / amount * 100) : 0) + '%' : (assessment ? '' : '[ ]')));
    }));
  };
  const columns = ['項目','數量','單價（元）','小計（元）'];
  const updateRows = () => {
    items = focusedRoomCosts(space, size, look);
    sections.forEach((section, index) => {
      const [name, match] = categories[index];
      const rows = items.filter(match);
      section.replaceChildren(el('summary', {}, name), rows.length
        ? el('table', {}, el('thead', {}, el('tr', {}, columns.map(label => el('th', {scope:'col'}, label)))),
          el('tbody', {}, rows.map(item => el('tr', {},
            el('th', {scope:'row'}, el('label', {},
              el('input', {type:'checkbox', checked:!excluded.has(quoteKey(item)), onchange:event => {
                const key = quoteKey(item);
                if (event.target.checked) excluded.delete(key);
                else excluded.add(key);
                updateTotals();
                onQuoteChange();
                saveProjects();
              }}), item.name), item.basis && el('small', {}, item.basis)),
            rowValues(item).slice(1).map(value => el('td', {}, value))))))
        : el('p', {}, name === '設計' ? (assessment ? '設計費待確認。' : '設計費 [ ]') : '工項待補'));
    });
    updateTotals();
  };
  const choices = ['新成屋','中古屋'].map((value, index) => button(index ? '中古屋翻新' : value, () => {
    draft.houseAge = value;
    choices.forEach((choice, i) => choice.setAttribute('aria-pressed', String(i === index)));
    updateRows();
    onQuoteChange();
    saveProjects();
  }, value === houseAge(), 'button secondary'));
  updateRows();
  const basis = size.shape && !size.shape.legacy ? '圖面面積約 ' + floorAreaPing(size) + ' 坪'
    : '你的 ' + size.w + ' × ' + size.d + ' 公尺（約 ' + floorAreaPing(size) + ' 坪）';
  const description = '照' + basis + '、' + looks[draft.style] + ' 估的';
  const download = () => {
    const rows = included(items);
    const csv = [[space.name, description, houseAge(), '示範資料・實際以現場丈量為準'], columns,
      ...rows.map(rowValues), ['設計費','','','[ ]'], ['合計','','',sumCosts(rows).map(money).join('–')]]
      .map(row => row.map(value => '"' + value.replaceAll('"', '""') + '"').join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], {type:'text/csv;charset=utf-8'}));
    el('a', {href:url,download:'初步報價單.csv'}).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const title = el('h2', {id:'result-quote-title'}, assessment ? '報價與重點' : '報價明細');
  const close = button(assessment ? '收起' : '‹ 回 3D', () => sheet.close(), null, 'button secondary');
  const quoteHeading = assessment && el('h3', {id:'result-report-quote', tabindex:'-1'}, '報價明細');
  if (assessment) close.setAttribute('autofocus', '');
  const quote = items.length ? [el('p', {}, description),
    el('div', {class:'result-sheet-actions',role:'group','aria-label':'屋況'}, choices),
    el('div', {class:'result-quote-total'}, el('span', {}, '初步報價・示範資料'), total, !assessment && range, breakdown),
    el('p', {}, '勾掉不要的項目，合計會馬上更新'), ...sections,
    el('div', {class:'result-sheet-actions'}, button('下載報價單', download, null, 'button primary'),
      !assessment && el('span', {}, '換材質看價差、整戶一起算・訂閱'))]
    : [el('p', {}, '這個空間的工項與報價待補。')];
  const sheet = el('dialog', {class:'result-quote-sheet' + (assessment ? ' result-report-sheet' : ''),
    'aria-labelledby':'result-quote-title'},
    assessment ? [
      el('header', {class:'result-report-header'}, title,
        el('a', {class:'text-link', href:'#result-report-quote', onclick:event => {
          event.preventDefault();
          quoteHeading.scrollIntoView({block:'start'});
          quoteHeading.focus({preventScroll:true});
        }}, '看報價明細'), close),
      items.length > 0 && range,
      el('section', {'aria-labelledby':'result-report-assessment'},
        el('h3', {id:'result-report-assessment'}, '空間評估重點'), assessment),
      el('section', {'aria-labelledby':'result-report-quote'},
        quoteHeading, ...quote),
    ] : [close, title, ...quote]);
  if (assessment) {
    const onBackdrop = event => {
      if (event.target !== sheet) return false;
      const {left, top, right, bottom} = sheet.getBoundingClientRect();
      return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
    };
    let backdropPressed = false;
    sheet.addEventListener('pointerdown', event => {
      backdropPressed = event.isPrimary && event.button === 0 && onBackdrop(event);
    });
    sheet.addEventListener('pointercancel', () => { backdropPressed = false; });
    sheet.addEventListener('click', event => {
      // Wait for the click so the touch's compatibility mouse press cannot take back focus.
      // A gesture that began inside the report should only scroll or interact with the report.
      if (backdropPressed && onBackdrop(event)) sheet.close();
      backdropPressed = false;
    });
  }
  return sheet;
}

// Object URLs belong to the displayed image, never to a saved design.
const displayedPhotoUrls = new Map();
new MutationObserver(() => {
  for (const [image,url] of displayedPhotoUrls) if (!image.isConnected) {
    URL.revokeObjectURL(url);
    displayedPhotoUrls.delete(image);
  }
}).observe(screen, {childList:true, subtree:true});
function draftPhotoImage(shot, previewBlob) {
  const unavailable = () => el('small', {}, '請重新選取照片');
  if (previewBlob) {
    const url = URL.createObjectURL(previewBlob);
    const image = el('img', {src:url, alt:'你的照片', onerror:()=>image.replaceWith(unavailable())});
    displayedPhotoUrls.set(image, url);
    return image;
  }
  if (!shot?.mediaId) {
    return shot?.src?.startsWith('blob:') ? el('img', {src:shot.src, alt:'你的照片',
      onerror:event => event.target.replaceWith(unavailable())}) : unavailable();
  }
  const image = el('img', {alt:'你的照片'});
  draftStore.readProjectMedia(shot.mediaId, projectMediaScope(projects.get(projectId))).then(record => {
    if (!image.isConnected) return;
    if (!record?.blob) { image.replaceWith(unavailable()); return; }
    const url = URL.createObjectURL(record.blob);
    displayedPhotoUrls.set(image, url);
    image.src = url;
  }).catch(() => image.replaceWith(unavailable()));
  return image;
}

function rejectAppliedPhotoField(space, field) {
  const id = space.photoApplied?.[field];
  if (!id) return;
  const prior = space.photos?.find(shot => shot.mediaId === id);
  if (prior?.analysis?.review) prior.analysis.review[field] = 'rejected';
  delete space.photoApplied[field];
}

const photoFieldLabels = {room:'房型', windowType:'窗型', ...photoFinishFields};

/** 已讀取照片：<房型>・<窗型>, naming only what the photo has set in the design. */
function photoReadTitle(space, shot) {
  const adopted = field => Boolean(shot.mediaId && space.photoApplied?.[field] === shot.mediaId);
  if (shot.album) return '已讀取 ' + space.photos.filter(item => item.album === shot.album).length + ' 張照片';
  return '已讀取照片' + (adopted('room') ? '：' + space.kind + (!modeledSpace(space) && adopted('windowType') ? '・' + space.window : '') : '');
}

/* #95 照片核對: what one photo read, field by field, and what the design actually uses. The style card, the 修改空間
   panel and the 3D page's 「你的照片」 show this same projection. Only supported values with an explicit (or high
   confidence) adoption change the design; furniture and notes are listed as seen, and what a single photo cannot
   tell (sizes, where things stand, a glass enclosure's place) is asked for, never drawn as if known. */
const PHOTO_CONFIDENCE = {high:'信心高', medium:'信心中', low:'信心低'};
const confidenceText = level => PHOTO_CONFIDENCE[level] ?? '未提供信心';
function photoProjection(space, shot, state = draft) {
  const {analysis, mediaId} = shot;
  const shots = space.photos ?? [];
  const sourceOf = id => { const index = shots.findIndex(photo => photo.mediaId === id); return index < 0 ? '' : shots[index] === shot ? '這張照片' : '照片 ' + (index + 1); };
  const edits = roomEdits(space, state);
  const finishes = photoFinishLook(space, edits);
  const rows = {used:[], pending:[], seen:[], missing:[]};
  for (const field of ['room', 'windowType', 'floorMaterial', 'wallMaterial']) {
    const value = analysis?.[field] ?? null;
    const confidence = analysis?.confidence?.[field] ?? null;
    const appliedId = space.photoApplied?.[field];
    const label = photoFieldLabels[field];
    const surface = field === 'floorMaterial' ? 'floor' : field === 'wallMaterial' ? 'wall' : null;
    const handEdited = surface && (edits?.style?.name || edits?.materials?.[surface] != null || (surface === 'wall' && edits?.materials?.['wall:north'] != null));
    const inUse = surface ? Boolean(appliedId && finishes[surface]) : Boolean(appliedId);
    const effective = field === 'room' ? space.kind || space.name
      : field === 'windowType' ? space.window || '尚未確認'
      : handEdited ? '你改過的材質' : inUse ? shots.find(photo => photo.mediaId === appliedId)?.analysis?.[field] : '風格預設';
    const row = {field, label, value, confidence, effective, source:appliedId ? sourceOf(appliedId) : ''};
    if (shot.album && space.source === 'plan' && field !== 'windowType') {
      if (value) rows.seen.push({...row,note:field === 'room' ? '房型依原平面圖。' : '保留為照片參考。'});
      continue;
    }
    if (field === 'windowType' && modeledSpace(space, state)) {
      if (value) rows.seen.push({...row, note:'窗位依整戶圖面，窗台高度需再核對。'});
      else rows.missing.push({...row, text:'照片看不出窗型，窗位依整戶圖面。'});
      continue;
    }
    if (!value) {
      if (field === 'windowType') rows.missing.push({...row, text:'照片看不出窗型' + (space.window ? '；目前用' + space.window : '，平面先標「窗型待確認」'), action:'window'});
      continue;
    }
    if (appliedId === mediaId && inUse) rows.used.push({...row, status:'已用於設計'});
    else if (!canAdoptPhotoField(analysis, field)) rows.seen.push({...row, note:'材質庫沒有對應的材質，只記錄不套用'});
    else if (handEdited) rows.pending.push({...row, status:'手改優先'});
    else if ((field === 'room' && value === space.kind) || (field === 'windowType' && value === space.window)) rows.pending.push({...row, status:'與目前相同'});
    else rows.pending.push({...row, status:analysis.review?.[field] === 'rejected' ? '未採用' : '待確認', adopt:true});
  }
  const pieces = (analysis?.largeFurniture ?? []).filter(piece => piece?.label);
  rows.missing.push({field:'position', label:'家具與門的位置', action:'plan',
    text:modeledSpace(space, state) ? '門位依整戶圖面；照片裡的家具是配置參考。'
      : (shot.album ? '這組照片仍無法確認家具與門的位置。' : '一張照片定不出位置。') + '可上傳有比例的平面圖，補上隔間與門位。'});
  const enclosure = pieces.find(piece => /玻璃|隔間|淋浴間/.test(piece.label));
  if (enclosure) rows.missing.push({field:'enclosure', label:enclosure.label, text:'照片看得到，但不知道位置與尺寸，不會畫成隔間，也不列入報價'});
  return {rows, pieces, observations:analysis?.observations ?? []};
}

function photoSizeInfo(space, state, formSizes) {
  // The editor and result panel describe the drawing. C1 shows the values in the editable conditions below the photo.
  const planSize = formSizes ? null : importedFloorSize(space, state);
  const size = formSizes ?? {...spaceSize(space), ...planSize};
  const sourceFor = field => {
    if (planSize?.[field]) return 'plan';
    if (formSizes && !space[field] && space.draftSize?.[field] != null) return 'estimate';
    if (photoEstimateApplies(space, field)) return 'photo-estimate';
    return sizeSource(space, field, state);
  };
  const sources = Object.fromEntries(dimensionFields.map(field => [field, sourceFor(field)]));
  const names = source => dimensionFields.filter(field => sources[field] === source).map(field => ({w:'長', d:'寬', h:'高'})[field]).join('、');
  const known = ['typed', 'plan', 'photo-estimate'].filter(source => names(source))
    .map(source => names(source) + '是' + (source === 'photo-estimate' ? '照片暫估' : SIZE_SOURCES[source])).join('，');
  const estimated = names('estimate');
  const usual = names('usual');
  const missing = [estimated && estimated + '先用暫估', usual && '照片看不出尺寸，' + usual + '先用常見值'].filter(Boolean).join('；');
  const metres = value => formSizes ? Number(value) : Math.round(Number(value) * 100) / 100;
  const text = dimensionFields.map(field => metres(size[field])).join(' × ') + ' 公尺';
  return {text, known, missing};
}
/** The projection on screen. `onAdopt(field)` adopts a pending value; `actions` are where 補尺寸, 上傳平面圖 and the
 *  window choice lead on this page (left out where the page has no such control). */
function photoCheck(space, shot, {state = draft, blob, title, onAdopt, conditionSizes, actions = {}, displayShot = shot} = {}) {
  if (!shot?.analysis) return null;
  const {rows, pieces, observations} = photoProjection(space, shot, state);
  if (!conditionSizes) {
    const {text, known, missing} = photoSizeInfo(space, state);
    if (missing) rows.missing.splice(rows.missing.findIndex(row => row.field === 'position'), 0, {field:'size', label:'尺寸',
      text:[known, missing, '目前 ' + text].filter(Boolean).join('；'), action:'sizes'});
    else rows.used.push({field:'size', label:'尺寸', value:null, effective:text, status:known, source:''});
  }
  const read = row => row.value ? el('span', {class:'photo-check-read'}, '照片：' + row.value + '・' + confidenceText(row.confidence)) : null;
  const group = (name, hint, items) => items.length > 0 && el('section', {class:'photo-check-group', 'aria-label':name},
    el('h3', {}, name, hint && el('small', {}, hint)), el('ul', {}, items));
  const actionFor = row => row.action === 'window' ? actions.window ?? null
    : row.action === 'sizes' && actions.sizes ? button('補尺寸', actions.sizes, null, 'pill-btn')
    : row.action === 'plan' && actions.plan ? button('上傳平面圖', actions.plan, null, 'pill-btn') : null;
  return el('div', {class:'photo-check'},
    el('figure', {class:'photo-check-photo'}, draftPhotoImage(displayShot, blob),
      el('figcaption', {}, title && el('small', {}, title), el('small', {class:'own-space-file'}, displayShot.name))),
    el('div', {class:'photo-check-data'},
      conditionSizes && group('房間尺寸', null, [el('li', {'data-field':'size'}, conditionSizes)]),
      group('已用於設計', null, rows.used.map(row => el('li', {'data-field':row.field},
        el('strong', {}, row.label), el('span', {class:'photo-check-value'}, row.effective), read(row),
        // The group already says it is in use: only where it comes from when that is another photo, or who gave it.
        (row.field === 'size' || (row.source && row.source !== '這張照片')) && el('small', {}, row.field === 'size' ? row.status : '來自' + row.source)))),
      group('待確認', '採用後才會改設計', rows.pending.map(row => el('li', {'data-field':row.field},
        el('strong', {}, row.label), read(row), el('span', {class:'photo-check-value'}, '目前：' + row.effective + (row.source ? '（' + row.source + '）' : '')),
        row.adopt && onAdopt ? button('採用' + row.value + (rows.pending.some(other => other !== row && other.value === row.value) ? '（' + row.label + '）' : ''),
          () => onAdopt(row.field), null, 'button secondary') : el('small', {}, row.status)))),
      group('照片中看到', '只作參考，不改變配置', [
        ...pieces.map(piece => el('li', {'data-field':'piece'}, el('strong', {}, piece.label), el('small', {}, confidenceText(piece.confidence)))),
        ...rows.seen.map(row => el('li', {'data-field':row.field}, el('strong', {}, row.label), read(row), el('small', {}, row.note))),
        observations.length > 0 && el('li', {class:'photo-check-notes', 'data-field':'observations'}, el('strong', {}, '觀察'),
          el('span', {}, observations.join('；')), el('small', {}, '左右以拍攝方向為準；這些句子沒有個別信心')),
      ].filter(Boolean)),
      group('請補充', null, rows.missing.map(row => el('li', {'data-field':row.field},
        el('strong', {}, row.label), el('span', {}, row.text), actionFor(row))))));
}

function canAdoptPhotoField(analysis, field) {
  return Boolean(analysis[field] && (field === 'room' || field === 'windowType' || photoFinish(field, analysis[field])));
}

function photoAdoptionChoices(space, shot, onAdopt) {
  if (!shot?.mediaId || !shot.analysis) return null;
  const {analysis, mediaId} = shot;
  const fields = Object.keys(photoFieldLabels).filter(field =>
    canAdoptPhotoField(analysis, field) && space.photoApplied?.[field] !== mediaId);
  if (!fields.length) return null;
  return el('div', {class:'own-space-suggestions', role:'group', 'aria-label':'確認照片判讀'}, fields.map(field => {
    const value = analysis[field];
    const repeated = fields.some(other => other !== field && analysis[other] === value);
    return button('採用' + value + (repeated ? '（' + photoFieldLabels[field] + '）' : ''),
      () => onAdopt(field), null, 'button secondary');
  }));
}

function confirmPhotoField(space, analysis, field, mediaId) {
  const value = analysis[field];
  if (field === 'room') {
    const {kind,room,defaults} = namedSpace(value);
    if (space.assumed || !space.name || space.name === space.kind) space.name = value;
    Object.assign(space, {kind,room,defaults,assumed:false});
  } else if (field === 'windowType') {
    space.window = value;
    space.windowChosenByOwner = false;
  }
  (space.photoApplied ??= {})[field] = mediaId;
  (analysis.review ??= {})[field] = 'confirmed';
}

function photoSummary(space, onWindowChange) {
  const shots = space.photos ?? [];
  const shot = shots.find(p => p.mediaId && p.mediaId === space.activePhotoId) ?? shots.at(-1);
  if (!shot?.analysis) return null;
  const applied = space.photoApplied ?? {};
  const finishes = photoFinishLook(space, roomEdits(space));
  const used = [['room',space.kind], ['windowType',!modeledSpace(space) && space.window],
    ['floorMaterial',finishes.floor && photoFinishFields.floorMaterial],
    ['wallMaterial',finishes.wall && photoFinishFields.wallMaterial]].flatMap(([field,label]) => {
    if (!label || !applied[field]) return [];
    const index = shots.findIndex(photo => photo.mediaId === applied[field]);
    return index < 0 ? [] : [shots[index] === shot ? label : label + '（照片 ' + (index + 1) + '）'];
  });
  const dimensions = [['w','長'],['d','寬'],['h','高']];
  const sizes = Object.entries(SIZE_SOURCES).map(([source,label]) => {
    const fields = dimensions.filter(([field]) => sizeSource(space, field) === source);
    return fields.length && (source === 'usual' ? '採用常見值' : label) + '：' + fields.map(([,name]) => name).join('、');
  }).filter(Boolean);
  const observed = [
    shot.analysis.floorMaterial && '地板：' + shot.analysis.floorMaterial,
    shot.analysis.wallMaterial && '牆面：' + shot.analysis.wallMaterial,
    ...(shot.analysis.largeFurniture ?? []).map(entry => entry.label),
  ].filter(Boolean);
  // #95: the original and the same photo check as the style card and the 修改空間 panel.
  const openPhoto = () => {
    const leaveFor = act => () => { dialog.close(); act(); };
    const dialog = el('dialog', {class:'original-photo', 'aria-labelledby':'original-photo-title'}, el('h2', {id:'original-photo-title'}, '你的照片'),
      photoCheck(space, shot, {title:photoReadTitle(space, shot),
        onAdopt:field => {
          confirmPhotoField(space, shot.analysis, field, shot.mediaId);
          useSelectedSpace();
          saveProjects();   // an adoption here is a design change: written now, kept after a reload
          dialog.close();
          render(false);
        },
        actions:{sizes:leaveFor(() => openSpaceEditor(() => render(false), {focus:'sizes'})),
          plan:leaveFor(() => openSpaceEditor(() => render(false)).querySelector('input[aria-label="換平面圖"]')?.click()),
          window:el('small', {}, '在「空間窗型」選擇')}}),
      button('關閉', () => dialog.close(), null, 'button secondary'));
    screen.append(dialog);
    dialog.addEventListener('close', () => dialog.remove(), {once:true});
    dialog.showModal();
  };
  const ownerWindow = !applied.windowType && space.windowChosenByOwner && space.window ? '屋主指定窗型：' + space.window : '';
  // #88: a chip inside the 3D scene that opens into a card, instead of a band that pushed the scene's controls down.
  return el('details', {class:'photo-summary'},
    el('summary', {'aria-label':'照片判讀'}, IC.camera(), el('b', {}, '照片判讀'), ic('<path d="m7 10 5 5 5-5"/>', 16)),
    el('span', {class:'photo-summary-text'}, '依照片帶入：' + (used.join('、') || '尚無') + '。' + [...sizes, ownerWindow].filter(Boolean).join('；')),
    observed.length > 0 && el('small', {}, '照片中看到：' + observed.join('、')),
    roomWindowSelect(modeledSpace(space) ? '窗型需求（位置待核對）' : '空間窗型（即時預覽）', space.window, onWindowChange),
    button('你的照片', openPhoto, null, 'text-link'));
}

/* ---------------- #102 WP3-B 照片換風格示意圖 ----------------
   For a room with its own saved photo: a separate, labelled 2D sample made from that photo and the room's look. It
   never touches the 3D, the sizes or the quote. The allowance (3 per room) and the tickets are the service's
   (/api/photo-render, photo-render-client.js); the page shows only what the last answer said. A request in doubt
   is only looked up again (status), never sent twice. Finished images are kept on this device with the room. */
let photoRenderClient;
let photoRenderAvailability;
const photoRenders = () => photoRenderClient ??= createPhotoRenderClient({identity:{
  // One identity per project generation, made in one IndexedDB transaction (two tabs share it); none → nothing sent.
  get:async (localId, gen) => {
    await draftStore.idle();
    return draftStore.photoRenderIdentity(localId, () => ({secret:newProjectKey(), importId:crypto.randomUUID()}), gen);
  },
  update:(localId, gen, change) => draftStore.updatePhotoRenderIdentity(localId, gen, change),
}});
const photoRenderRooms = new Map();
const PHOTO_RENDER_CHANGED = 'interior-design.photo-render.changed';
// A design redraw can restore the dialog for the same generation and room.
let photoRenderOpen = null;
let photoRenderEntry = null;
const photoRenderImageWrites = new Map();
const photoRenderFollowups = new Map();
const pendingPhotoRender = request => ['dispatching', 'uncertain'].includes(request.state);
const photoRenderScopeKey = ({localId, gen, roomId}) => JSON.stringify([localId, gen, roomId]);
function renderRoom({localId, gen, roomId}) {
  const key = photoRenderScopeKey({localId, gen, roomId});
  if (!photoRenderRooms.has(key)) photoRenderRooms.set(key, {remaining:null, actionToken:null, requests:[], status:'idle', error:'', paused:false});
  return photoRenderRooms.get(key);
}
function announcePhotoRender(scope) {
  if (channel) channel.postMessage({from:TAB_ID, photoRender:scope});
  else try { localStorage.setItem(PHOTO_RENDER_CHANGED, JSON.stringify({...scope,at:Date.now()})); } catch { /* reopen also fetches status */ }
}
function refreshPhotoRender(scope) {
  if (!scope) return;
  photoRenderEntry?.(scope);
  const open = photoRenderOpen;
  if (open && open.projectId === scope.localId && open.gen === scope.gen && open.roomId === scope.roomId) open.refresh();
}
const savedPhotoOf = space => {
  const shots = space.photos ?? [];
  const shot = shots.find(item => item.mediaId && item.mediaId === space.activePhotoId) ?? shots.findLast(item => item.mediaId);
  return shot?.mediaId ? shot : null;
};
async function photoRenderRoomRecord({localId, gen, roomId}) {
  const project = await draftStore.read(localId);
  if (!project?.gen || (gen && project.gen !== gen)) return null;
  const space = project.draft?.spaces?.find(item => item.id === roomId);
  const images = (project.photoRenders ?? []).filter(item => item.roomId === roomId);
  return space ? {gen:project.gen, space, images} : null;
}

// A result belongs to its submitted project generation, even after changing
// rooms or closing the dialog. The attachment transaction rechecks the source.
function keepPhotoRender(scope, request) {
  const {localId, gen, roomId} = scope;
  const key = JSON.stringify([localId, gen, roomId, request.requestId]);
  if (photoRenderImageWrites.has(key)) return photoRenderImageWrites.get(key);
  const job = (async () => {
    const stored = await photoRenderRoomRecord(scope);
    if (!stored) return 'moved';
    const existing = stored.images.find(item => item.requestId === request.requestId);
    if (existing && (await draftStore.readMedia(existing.mediaId).catch(() => null))?.blob?.size) return;
    if (!stored.space.photos?.some(shot => shot.mediaId === request.mediaId)) return 'moved';
    const answer = await photoRenders().result({...scope, requestId:request.requestId});
    if (!answer.blob) return answer.error === 'expired' ? 'expired' : 'storage';
    const media = {id:newId(), blob:answer.blob, mime:answer.blob.type || 'image/jpeg', size:answer.blob.size, at:Date.now()};
    const attached = await draftStore.attachPhotoRender(localId, gen, roomId, {
      requestId:request.requestId, sourceMediaId:request.mediaId, styleId:request.styleId,
      createdAt:request.createdAt, mediaId:media.id,
    }, media);
    if (!attached) return 'moved';
    photoRenderEntry?.(scope);
    announcePhotoRender(scope);
  })().catch(() => 'storage').finally(() => photoRenderImageWrites.delete(key));
  photoRenderImageWrites.set(key, job);
  return job;
}

// Follow an already submitted request without starting a new generation.
// Once it succeeds, only download and local storage may need another try.
function followClosedPhotoRender(scope, mediaId, {requestId, image} = {}) {
  const key = JSON.stringify([photoRenderScopeKey(scope), mediaId, requestId]);
  const existing = photoRenderFollowups.get(key);
  if (existing) {
    if (image) existing.image = image;
    return;
  }
  const job = {image};
  photoRenderFollowups.set(key, job);
  const until = Date.now() + 120_000;
  const pollInterval = globalThis.__photoRenderPollMs ?? 4000;
  let retryDelay = pollInterval;
  const stop = () => photoRenderFollowups.delete(key);
  const check = async () => {
    const stored = await photoRenderRoomRecord(scope).catch(() => null);
    if (!stored?.space.photos?.some(shot => shot.mediaId === mediaId)) return stop();
    const status = job.image ? null : await photoRenders().status(scope);
    // Another view may have learned the result while this status lookup was in flight.
    const requests = job.image ? [job.image] : (status?.requests ?? []).filter(item =>
      item.mediaId === mediaId && (!requestId || item.requestId === requestId));
    if (!job.image && (status?.error === 'auth' || status?.error === 'identity')) return stop();
    const images = requests.filter(item => item.state === 'succeeded');
    if (requestId && images.length) job.image = images[0];
    const saved = await Promise.all(images.map(item => keepPhotoRender(scope, item)));
    const retry = (!job.image && status?.error) || saved.includes('storage');
    if (Date.now() < until && (retry || requests.some(pendingPhotoRender))) {
      retryDelay = retry ? Math.min(retryDelay * 2, 20_000) : pollInterval;
      setTimeout(check, retryDelay);
    } else {
      stop();
      refreshPhotoRender(scope);
    }
  };
  setTimeout(check, pollInterval);
}

const RENDER_ERRORS = {
  exhausted:'這個空間的效果圖已用完。',
  busy:'效果圖服務現在忙碌，稍後再試；次數以畫面上的剩餘為準。',
  off:'效果圖服務還沒開放。',
  paused:'效果圖服務暫停中，已產生的效果圖仍可查看。',
  changed:'這間的照片或狀態剛更新過，已重新讀取，請再按一次。',
  failed_no_image:'這次沒有產生效果圖，次數已退回，可以再試。',
  failed:'這次沒有完成，次數以畫面上的剩餘為準，可以再試。',
  network:'連線中斷，已改成查詢這間的結果，不會重送；次數以畫面上的剩餘為準。',
  interrupted:'回應中斷，已改成查詢這間的結果，不會重送；次數以畫面上的剩餘為準。',
  toobig:'這張原照太大，請在「修改空間」換一張較小的照片（原照不會被改動）。',
  type:'這張原照的格式不能用，請在「修改空間」換一張 JPG、PNG 或 WebP。',
  auth:'這台裝置的效果圖憑證不符，請重新整理後再試。',
  identity:'這份草稿還沒存好，存好後再試。',
  photo:'這間的原照讀不到，請在「修改空間」重新選一次照片。',
  storage:'效果圖已生成，但這台裝置還沒存好。可以重試存檔，次數不會再扣。',
  expired:'這張效果圖的線上保存期限已到。',
  moved:'這份草稿已在別處更新，請重新打開這間的效果圖。',
};

function openPhotoRender(space, expectedGen = projects.get(projectId)?.gen) {
  const shot = savedPhotoOf(space);
  const ids = {localId:projectId, roomId:space.id, gen:expectedGen ?? null};
  let room = renderRoom(ids);
  const styleId = roomStyleLabel(space);
  let poll, refreshing = false, refreshAgain = false, disposed = false;
  let kept = [];
  const pendingSaves = new Map();
  const urls = new Map();
  const status = el('p', {class:'photo-render-count', role:'status'});
  const progress = el('div', {class:'photo-render-progress', role:'status', hidden:''}, el('span', {'aria-hidden':'true'}), el('span', {}));
  const failure = el('div', {class:'flow-failure photo-render-error', role:'alert', hidden:''});
  const gallery = el('ul', {class:'photo-render-gallery', 'aria-label':space.name + '的效果圖'});
  const renderButton = el('button', {type:'button', class:'button primary photo-render-go', onclick:() => start()}, '產生效果圖');
  const open = () => room.requests.find(pendingPhotoRender);
  const done = () => room.requests.filter(item => item.state === 'succeeded').sort((a, b) => a.createdAt - b.createdAt);
  const unavailable = () => ['identity', 'moved', 'photo', 'off'].includes(room.error);
  const readRoom = async () => {
    const record = await photoRenderRoomRecord(ids);
    if (disposed || projectId !== ids.localId || !record) return null;
    if (!ids.gen) {
      ids.gen = record.gen;
      dialogScope.gen = record.gen;
      room = renderRoom(ids);
    }
    kept = record.images.sort((a, b) => a.createdAt - b.createdAt);
    return record.space;
  };
  const readSource = async () => {
    const stored = await readRoom();
    if (!stored) return {error:ids.gen ? 'moved' : 'identity'};
    if (!shot) return {error:'photo'};
    if (savedPhotoOf(stored)?.mediaId !== shot.mediaId) return {error:'moved'};
    const record = await draftStore.readProjectMedia(shot.mediaId, {projectId:ids.localId, gen:ids.gen}).catch(() => null);
    return record?.blob ? {blob:record.blob} : {error:'photo'};
  };
  const imageOf = request => {
    const image = el('img', {alt:space.name + '效果圖（示意）', loading:'lazy'});
    const currentUrl = urls.get(request.mediaId);
    if (currentUrl) image.src = currentUrl;
    else draftStore.readMedia(request.mediaId).then(record => {
      if (disposed || !image.isConnected) return;
      if (!record?.blob) { image.replaceWith(el('small', {}, '這張效果圖暫時讀不到')); return; }
      const url = urls.get(request.mediaId) ?? URL.createObjectURL(record.blob);
      urls.set(request.mediaId, url);
      image.src = url;
    }).catch(() => {});
    return image;
  };
  const paint = () => {
    if (!dialog.isConnected) return;
    const busy = room.status !== 'idle';
    const waiting = !unavailable() && (room.status === 'pending' || Boolean(open()));
    status.textContent = room.remaining === null ? (room.status === 'loading' ? '正在查這個空間還能產生幾張…' : '還不知道這個空間剩幾次。')
      : room.remaining === 0 ? '這個空間的效果圖已用完（每個空間 3 張）。' : '這個空間還能產生 ' + room.remaining + ' 張（每個空間 3 張）。';
    renderButton.disabled = !shot || busy || waiting || unavailable() || room.paused || room.error === 'storage' || !room.actionToken || !room.remaining;
    renderButton.textContent = waiting ? '產生中…' : '產生效果圖';
    progress.hidden = !waiting;
    progress.lastChild.textContent = open()?.state === 'uncertain' ? '這張效果圖的結果待確認，會繼續查詢。'
      : '正在用你的照片換成「' + (open()?.styleId || styleId) + '」…';
    const error = room.error || (room.paused ? 'paused' : '');
    failure.hidden = !error || waiting;
    failure.replaceChildren(...(error ? [el('p', {}, RENDER_ERRORS[error] ?? RENDER_ERRORS.failed),
      !['exhausted', 'off', 'paused', 'toobig', 'type', 'photo', 'moved', 'expired'].includes(error) && button('重試', () => refresh(), null, 'button secondary')] : []));
    // What this room keeps on the device shows even when the service cannot be reached.
    const finished = kept;
    gallery.replaceChildren(...finished.map((request, index) => el('li', {}, imageOf(request),
      el('small', {}, '示意・' + (request.styleId || '') + '・第 ' + (index + 1) + ' 張'))));
    gallery.hidden = !finished.length;
  };
  const retrySave = request => followClosedPhotoRender(ids, request.mediaId, {requestId:request.requestId, image:request});
  const saveResult = async request => {
    const error = await keepPhotoRender(ids, request);
    if (error === 'storage') {
      pendingSaves.set(request.requestId, request);
      if (disposed) retrySave(request);
    } else {
      pendingSaves.delete(request.requestId);
    }
    return error;
  };
  const answer = async (result, {full = false} = {}) => {
    if (result.remaining !== null && result.remaining !== undefined) room.remaining = result.remaining;
    if ('actionToken' in result) room.actionToken = result.actionToken;
    // A status answer is the room's whole list; a generate answer adds its own request to it.
    if (full) room.requests = result.requests ?? [];
    else if (result.requests?.length) {
      const known = new Map(room.requests.map(item => [item.requestId, item]));
      for (const item of result.requests) known.set(item.requestId, item);
      room.requests = [...known.values()];
    }
    paint();
    for (const request of done()) {
      const error = await saveResult(request);
      if (error && (error !== 'moved' || request.mediaId === shot?.mediaId)) room.error = error;
    }
    await readRoom();
    paint();
  };
  // A request in doubt is looked up every few seconds while this is open (status only; nothing is sent again).
  const watch = () => {
    clearTimeout(poll);
    if (!unavailable() && open() && dialog.isConnected) poll = setTimeout(() => refresh(), globalThis.__photoRenderPollMs ?? 4000);
  };
  const stop = error => {
    room.status = 'idle';
    room.error = error;
    room.actionToken = null;
    paint();
  };
  const refresh = async () => {
    if (disposed) return;
    if (room.status === 'pending') {
      await readRoom();
      paint();
      return;
    }
    if (refreshing) { refreshAgain = true; return; }
    refreshing = true;
    room.status = 'loading'; room.error = ''; paint();
    try {
      await draftStore.idle();
      const source = await readSource();
      if (disposed) return;
      if (source.error) return stop(source.error);
      room.status = 'loading'; paint();
      const client = photoRenders();
      const available = await client.availability();
      if (disposed) return;
      if (!available.enabled) return stop(available.error ? 'busy' : 'off');
      room.paused = Boolean(available.paused);
      const registered = await client.register({...ids, mediaId:shot.mediaId, blob:source.blob});
      if (disposed) return;
      if (registered.error) return stop(registered.error);
      if (registered.gen !== ids.gen) return stop('moved');
      const result = await client.status(ids);
      if (disposed) return;
      if (result.error) return stop(result.error);
      await answer(result, {full:true});
      room.status = 'idle';
      paint();
    } catch {
      if (!disposed) stop('storage');
    } finally {
      refreshing = false;
      if (!disposed && refreshAgain) { refreshAgain = false; queueMicrotask(refresh); }
      else if (!disposed) watch();
    }
  };
  const start = async () => {
    const client = photoRenders();
    if (!shot || room.status !== 'idle' || client.busy(ids) || !room.actionToken || room.paused) return;
    // Taken at once, so a second press cannot get past while the photo is read.
    room.status = 'pending'; room.error = ''; paint();
    const actionToken = room.actionToken;
    const source = await readSource().catch(() => ({error:'storage'}));
    if (disposed) { room.status = 'idle'; refreshPhotoRender(ids); return; }
    if (source.error) return stop(source.error);
    const result = await client.generate({...ids, actionToken, mediaId:shot.mediaId, styleId, blob:source.blob});
    if (disposed) {
      // A direct success can be saved immediately. A possibly accepted request
      // must only be looked up, including while this tab shows another room.
      if (result.request?.state === 'succeeded') await saveResult(result.request);
      else if (result.request && pendingPhotoRender(result.request)) followClosedPhotoRender(ids, shot.mediaId, {requestId:result.request.requestId});
      else if (['changed', 'network', 'interrupted', 'failed'].includes(result.error)) followClosedPhotoRender(ids, shot.mediaId);
      room.status = 'idle';
      room.actionToken = null;
      refreshPhotoRender(ids);
      announcePhotoRender(ids);
      return;
    }
    if (result.error) {
      // Only a fresh status answer permits another press.
      if (result.error === 'exhausted') room.remaining = 0;
      stop(result.error);
      // A used ticket or a broken answer: look the room up again (the next press uses the ticket that comes back).
      if (['changed', 'network', 'interrupted', 'failed'].includes(result.error)) { const error = result.error; await refresh(); if (!room.error) { room.error = error; paint(); } }
      return;
    }
    // The answer to this press (the room's list also keeps its latest earlier failure).
    if (result.request?.state === 'failed_no_image') room.error = 'failed_no_image';
    await answer(result);
    room.status = 'idle';
    if (disposed) refreshPhotoRender(ids);
    paint();
    announcePhotoRender(ids);
    watch();
  };
  const dialog = el('dialog', {class:'photo-render', 'aria-labelledby':'photo-render-title'},
    el('header', {}, el('h2', {id:'photo-render-title'}, space.name + '・照片換風格'),
      el('span', {class:'photo-render-tag'}, '2D 示意圖')),
    el('p', {class:'muted'}, shot ? '用這間的原照和目前的風格「' + styleId + '」產生一張示意圖。它和可以編輯的 3D 分開，不會改到尺寸和報價。' : '這裡顯示這個空間已存的效果圖。'),
    shot && el('figure', {class:'photo-render-original'}, draftPhotoImage(shot), el('figcaption', {}, '你的原照')),
    shot && status, shot && progress, shot && failure, shot && renderButton, gallery,
    button('關閉', () => { close(); dialog.close(); }, null, 'button secondary'));
  screen.append(dialog);
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    clearTimeout(poll);
    const pending = open();
    if (pending) followClosedPhotoRender(ids, pending.mediaId, {requestId:pending.requestId});
    for (const request of pendingSaves.values()) retrySave(request);
    for (const url of urls.values()) URL.revokeObjectURL(url);
  };
  const dialogScope = {projectId, roomId:space.id, gen:ids.gen, dispose, refresh};
  photoRenderOpen = dialogScope;
  const close = () => {
    if (!disposed && photoRenderOpen === dialogScope) photoRenderOpen = null;
    dispose();
  };
  dialog.addEventListener('cancel', close, {once:true});
  dialog.addEventListener('close', () => { close(); dialog.remove(); }, {once:true});
  paint();
  dialog.showModal();
  refresh();
}

const savingResults = new WeakSet();
// Set by #result?…&quote=1 (v120 F2 「看初步報價」): the result opens with its quote.
let quoteOnArrival = false;

async function persistResultSave(project, {deviceOnly = false} = {}) {
  const state = project.draft;
  if (deviceOnly) {
    await draftStore.idle();
    await draftStore.retry();
    await draftStore.replay();
  } else {
    state.signedIn = true;
    saveProjects();
    // The account claim can complete while this project's draft and photos are still blocked.
    if (!(await claimHomes())) return false;
  }
  if (draftStore.isOpen(project.lastOp) || projects.get(project.id) !== project) return false;

  const wasSaved = state.resultSaved;
  state.resultSaved = true;
  saveProjects();
  const opId = project.lastOp;
  await draftStore.idle();
  if (opId && await draftStore.resultOf(opId)) return true;

  state.resultSaved = wasSaved;
  saveProjects();
  return false;
}

function focusedResultPage() {
  if (!draft.spaces.some(space => space.name)) return focusedSpacePage();
  if (!draft.spaces[draft.activeSpace]?.name) draft.activeSpace = draft.spaces.findIndex(space => space.name);
  const space = draft.spaces[draft.activeSpace];
  let size = referenceRoom();
  let look = roomLook();
  let previewDesign;
  let previewPainted = false;
  const mode = draft.sceneMode;
  const combinedReport = new URLSearchParams(location.search).get('flow') !== 'classic' &&
    Boolean(generativeFlow() || draft.generated || generatedHome());
  let map;
  let onPose;
  if (mode === 'walk') {
    const {markup, project:[cx,cz,scale]} = roomNavigationPlan(size, look);
    map = svg(markup);
    const marker = map.querySelector('[data-viewpoint]');
    onPose = (x,z,angle) => marker.setAttribute('transform',
      `translate(${cx + x * scale} ${cz + z * scale}) rotate(${angle})`);
  }
  const planSource = () => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(roomReferencePlan(size, look, false, true));
  const plan = el('img', {class:'focus-scene-plan',src:planSource(),
    alt:space.name + '平面配置・' + dimensionLabel(size)});
  const stage = el('div', {class:'focus-scene-stage', 'data-mode':mode, 'data-light':draft.daylight}, plan);
  const status = el('div', {class:'focus-scene-status',role:'status',tabindex:'-1'}, '載入 3D…');
  const zoomLevel = el('output', {'aria-label':'3D 縮放比例'}, '—');
  const zoomButtons = [];
  const syncZoom = result => {
    zoomLevel.textContent = result ? Math.round(result.factor * 100) + '%' : '—';
    if (zoomButtons.length) {
      zoomButtons[0].disabled = !result || result.atMax;
      zoomButtons[1].disabled = !result || result.atMin;
    }
  };
  let focusBeforeLoss;
  const retry = button('重試 3D', () => mount(document.activeElement === retry));
  const showFallback = (moveFocus = document.activeElement === status) => {
    stage.dataset.sceneState = 'failed';
    syncZoom();
    status.hidden = false;
    status.replaceChildren('3D 無法載入，先看同一份平面。', retry);
    if (moveFocus) retry.focus({preventScroll:true});
  };
  let sceneApi;
  let generation = 0;
  const mount = async (moveFocus = false) => {
    const current = ++generation;
    stage.dataset.sceneState = 'loading';
    status.hidden = false;
    status.replaceChildren('載入 3D…');
    if (moveFocus) status.focus({preventScroll:true});
    try {
      const {mountRoom3D} = await loadModel();
      if (!stage.isConnected || generation !== current) return;
      const failure = () => {
        if (!stage.isConnected || generation !== current) return;
        const focused = document.activeElement;
        const focusLost = zoomButtons.includes(focused) || focused === stick || focused === stage.querySelector('canvas');
        if (focusLost) focusBeforeLoss = focused;
        const moveToRetry = focusLost || focused === status;
        sceneApi?.dispose();
        if (scene === sceneApi) scene = undefined;
        sceneApi = undefined;
        if (previewDesign) {
          previewDesign = undefined;
          detail.open = true;
          syncScene();
          syncProposal();
        }
        delete stage.dataset.ready;
        showFallback(moveToRetry);
      };
      sceneApi = mountRoom3D(stage, look, 'A', size, failure, draft.zoomIndex,
        {mode,time:draft.daylight,lightsOn:draft.lightsOn,onPose,fullViewport:true,quickStart:designSessions.has(space)});
      scene = sceneApi;
      const showWhenReady = () => {
        if (!stage.dataset.ready) return;
        stage.dataset.sceneState = 'ready';
        const moveFromStatus = document.activeElement === status;
        syncZoom(sceneApi?.zoomBy(0));
        if (moveFromStatus) {
          const formerZoom = zoomButtons.find(control => control === focusBeforeLoss);
          const target = formerZoom && !formerZoom.disabled ? formerZoom
            : formerZoom ? zoomButtons.find(control => !control.disabled)
              : focusBeforeLoss === stick ? stick : stage.querySelector('canvas');
          target?.focus({preventScroll:true});
        }
        status.hidden = true;
        if (mode === 'orbit') keepHomeThumb(projectId, stage, sceneApi);
        syncProposal();
        focusBeforeLoss = undefined;
        observer.disconnect();
      };
      const observer = new MutationObserver(showWhenReady);
      observer.observe(stage, {attributes:true,attributeFilter:['data-ready']});
      showWhenReady();
    } catch {
      if (!stage.isConnected || generation !== current) return;
      showFallback();
    }
  };
  if (mode !== 'plan') {
    stage.append(status);
    queueMicrotask(mount);
  }

  const walking = mode === 'walk';
  const timeBar = el('div', {class:'focus-time','aria-label':'光影',role:'group'});
  const timeOfDay = el('input', {type:'range',min:0,max:3,step:1,value:LIGHT_TIMES.findIndex(([key]) => key === draft.daylight),
    'aria-label':'光影時間','aria-valuetext':LIGHT_TIMES.find(([key]) => key === draft.daylight)[1],
    oninput:event => selectTime(Number(event.target.value))});
  const selectTime = index => {
    const [key,label] = LIGHT_TIMES[index];
    draft.daylight = key;
    timeOfDay.value = index;
    timeOfDay.setAttribute('aria-valuetext', label);
    timeTicks.forEach((tick, position) => tick.toggleAttribute('data-current', index === position));
    stage.dataset.light = key;
    sceneApi?.setLighting(key, draft.lightsOn);
  };
  const timeTicks = LIGHT_TIMES.map(([,label]) =>
    el('span', {'data-current':label === timeOfDay.getAttribute('aria-valuetext')}, label));
  const lamp = el('button', {type:'button', class:'focus-lamp', 'aria-label':'室內燈光', 'aria-pressed':String(draft.lightsOn),
    onclick:event => {
      draft.lightsOn = !draft.lightsOn;
      event.currentTarget.setAttribute('aria-pressed', String(draft.lightsOn));
      sceneApi?.setLighting(draft.daylight, draft.lightsOn);
    }}, ic('<path d="M9 18h6m-5 3h4m-5-6v-1a6 6 0 1 1 6 0v1"/>'));
  timeBar.append(el('div', {class:'walk-time'}, timeOfDay, el('div', {class:'walk-time-ticks','aria-hidden':'true'}, timeTicks)), lamp);

  const showHint = walking ? !walkthroughHintShown : mode === 'orbit' && !orbitHintShown;
  const help = showHint && el('p', {class:'focus-walk-help',hidden:true},
    walking ? (matchMedia('(max-width: 720px)').matches ? '拖曳看四周・點地板或用搖桿移動'
      : '拖曳看四周・點地板走過去・WASD 也可以') : '拖曳旋轉・滾輪縮放');
  if (help) {
    const ready = new MutationObserver(() => {
      if (!stage.dataset.ready && stage.isConnected) return;
      ready.disconnect();
      if (!stage.isConnected) return;
      if (walking) walkthroughHintShown = true;
      else orbitHintShown = true;
      if (stick) stick.dataset.ready = '';
      help.hidden = false;
      setTimeout(() => { help.hidden = true; }, 4000);
    });
    ready.observe(status, {attributes:true,attributeFilter:['hidden']});
  }
  const stick = walking && el('button', {type:'button',class:'focus-walk','aria-label':'移動搖桿'},
    el('span', {class:'focus-walk-knob','aria-hidden':'true'}));
  if (stick && !help) stick.dataset.idle = '';
  if (stick) {
    let frame, previous, x = 0, y = 0;
    const steer = event => {
      const bounds = stick.getBoundingClientRect();
      x = (event.clientX - bounds.left - bounds.width / 2) / 28;
      y = (event.clientY - bounds.top - bounds.height / 2) / 28;
      const magnitude = Math.max(1, Math.hypot(x, y));
      x /= magnitude;
      y /= magnitude;
      stick.style.setProperty('--stick-x', (x * 22) + 'px');
      stick.style.setProperty('--stick-y', (y * 22) + 'px');
    };
    const step = now => {
      if (!stick.isConnected) return;
      sceneApi?.steer(x, -y, Math.min(now - previous, 50) * 0.002);
      previous = now;
      frame = requestAnimationFrame(step);
    };
    stick.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      event.preventDefault();
      stick.setPointerCapture(event.pointerId);
      steer(event);
      previous = performance.now();
      frame = requestAnimationFrame(step);
    });
    stick.addEventListener('pointermove', event => {
      if (stick.hasPointerCapture(event.pointerId)) steer(event);
    });
    stick.addEventListener('lostpointercapture', () => {
      cancelAnimationFrame(frame);
      stick.style.removeProperty('--stick-x');
      stick.style.removeProperty('--stick-y');
    });
    stick.addEventListener('keydown', event => {
      const direction = {ArrowUp:'forward', ArrowDown:'back', ArrowLeft:'left', ArrowRight:'right'}[event.key];
      if (!direction) return;
      event.preventDefault();
      sceneApi?.walk(direction);
    });
  }

  const zoom = change => {
    const result = sceneApi?.zoomBy(change);
    if (result) {
      draft.zoomIndex = result.index;
      syncZoom(result);
    }
  };
  if (mode === 'orbit') stage.addEventListener('wheel', event => {
    if (!sceneApi) return;
    event.preventDefault();
    zoom(event.deltaY > 0 ? -1 : 1);
  }, {passive:false});

  const resultRange = items => price(sumCosts(selectedQuoteItems(space, items)).map(value => Number(value.toFixed(1))));
  const costs = walking || combinedReport ? [] : focusedRoomCosts(space, size, look);
  const canEstimate = costs.length > 0;
  const total = canEstimate && el('strong', {}, resultRange(costs));
  const detailTotal = canEstimate && el('strong', {}, total.textContent);
  const quoteHost = el('div', {class:'result-quote-host'});
  const openQuote = () => {
    const assessment = combinedReport && assessmentSummary();
    const sheet = resultQuote(space, size, look, syncCosts, assessment);
    if (combinedReport) sheet.addEventListener('close', () => {
      if (reportButton.isConnected) reportButton.focus({preventScroll:true});
    });
    quoteHost.replaceChildren(sheet);
    sheet.showModal();
  };
  const reportButton = combinedReport && !walking && el('button', {
    type:'button', class:'button secondary focus-report-button', 'aria-haspopup':'dialog', onclick:openQuote,
  }, '報價與重點', IC.arrow());
  // Kept until a drawn page really opens it (the result may be drawn twice on arrival).
  if (quoteOnArrival && !walking && (canEstimate || combinedReport)) queueMicrotask(() => {
    if (!quoteOnArrival || !quoteHost.isConnected) return;
    quoteOnArrival = false;
    openQuote();
  });
  else quoteOnArrival = false;
  const deskQuoteHint = el('small', {}, '新增書桌未計入示意報價。');
  const hasDesk = geometry => Boolean(roomLayout(geometry).layout.fixtures?.some(piece => piece.t === 'desk'));
  deskQuoteHint.hidden = !space.aiProposal?.desk || space.aiProposal.desk === 'none' || !hasDesk(size);
  const updateWindow = value => {
    if (space.window === value) return;
    rejectAppliedPhotoField(space, 'windowType');
    space.windowChosenByOwner = Boolean(value);
    space.window = value;
    space.suggestedWindow = undefined;
    saveProjects();
    if (summary) {
      const updated = photoSummary(space, updateWindow);
      summary.querySelector('.photo-summary-text').replaceWith(updated.querySelector('.photo-summary-text'));
    }
    previewDesign = undefined;
    syncScene();
    syncProposal();
    syncCosts();
    refreshAssessment();
  };
  const syncScene = onFrame => {
    size = focusedRoomGeometry(space, previewDesign ?? space.aiProposal);
    look = previewDesign ? roomLookBase(draft, space, previewDesign) : roomLook();
    plan.src = planSource();
    if (mode === 'orbit') sceneApi?.update(look, size, onFrame);
  };
  const syncCosts = () => {
    deskQuoteHint.hidden = !space.aiProposal?.desk || space.aiProposal.desk === 'none' || !hasDesk(size);
    if (canEstimate) {
      const updated = focusedRoomCosts(space, size, look);
      total.textContent = detailTotal.textContent = resultRange(updated);
    }
  };
  const aiPanel = !combinedReport && mode === 'orbit' && designInput(space)
    && el('section', {class:'focus-ai-proposal','aria-label':'AI 設計提案'});
  const aiStatus = el('p', {role:'status',tabindex:'-1'});
  const aiChoices = el('div', {class:'actions'});
  const aiReview = el('aside',{class:'focus-ai-review',hidden:'','aria-label':'AI 提案預覽'},
    el('strong',{},'AI 預覽中'));
  const generate = () => {
    const input = designInput(space);
    if (!input) return;
    const session = requestDesign(space,input);
    syncProposal();
    session.done.then(() => { if (stage.isConnected) syncProposal(); });
  };
  function syncProposal() {
    if (!aiPanel) return;
    const input = designInput(space);
    const session = designSessions.get(space);
    const latest = session?.snapshot === designSnapshot(space,input);
    const proposal = latest && session?.proposal;
    const moveFocus = aiChoices.contains(document.activeElement);
    aiChoices.replaceChildren();
    aiReview.hidden = !previewDesign;
    if (previewDesign) aiReview.append(aiChoices);
    else aiPanel.append(aiChoices);
    if (session?.applied) {
      aiStatus.textContent = '已套用 AI 提案。';
    } else if (proposal && session.status === 'ready') {
      const suggested = {
        palette:proposal.palette === 'keep' ? space.aiProposal?.palette ?? 'keep' : proposal.palette,
        floor:proposal.floor === 'keep' ? space.aiProposal?.floor ?? 'keep' : proposal.floor,
        desk:proposal.desk === 'none' ? space.aiProposal?.desk ?? 'none' : proposal.desk,
      };
      const deskFits = hasDesk(focusedRoomGeometry(space,suggested));
      aiStatus.textContent = proposalLabels(proposal,deskFits).join('・') || '提案沿用目前配置。';
      if (previewDesign) {
        aiStatus.textContent += '。預覽中，報價以已套用配置為準。';
        const apply = button('套用 AI 提案', () => {
          if (!previewPainted) return;
          if (session.snapshot !== designSnapshot(space,designInput(space))) {
            previewDesign = undefined;
            syncScene();
            syncProposal();
            return;
          }
          space.aiProposal = {...previewDesign,desk:deskFits ? previewDesign.desk : 'none'};
          session.applied = true;
          previewDesign = undefined;
          detail.open = true;
          syncScene();
          syncCosts();
          syncProposal();
          refreshAssessment();   // the proposal's furniture is what the walkway and sprinkler checks read
        },null,'button primary');
        if (!previewPainted) apply.setAttribute('aria-disabled','true');
        aiChoices.append(apply,button('取消預覽', () => {
          previewDesign = undefined;
          detail.open = true;
          syncScene();
          syncProposal();
        },null,'button secondary'));
      } else {
        const preview = button('預覽 AI 提案', () => {
          if (stage.dataset.sceneState === 'ready' && session.snapshot === designSnapshot(space,designInput(space))) {
            previewDesign = suggested;
            previewPainted = false;
            syncScene(() => {
              if (!stage.isConnected || previewDesign !== suggested) return;
              previewPainted = true;
              aiChoices.querySelector('[aria-disabled]')?.removeAttribute('aria-disabled');
            });
            detail.open = false;
          }
          syncProposal();
          if (previewDesign) aiChoices.querySelector('button')?.focus({preventScroll:true});
        },null,'button secondary');
        if (stage.dataset.sceneState !== 'ready') preview.setAttribute('aria-disabled','true');
        aiChoices.append(preview);
      }
    } else if (session?.status === 'loading' && latest) {
      aiStatus.textContent = '正在產生 AI 提案…';
    } else {
      aiStatus.textContent = session ? '提案暫時無法使用，或空間條件已更新。'
        : '依你的描述生成客廳設計提案。需求文字與房間條件會送至 AI 服務。' + designRoomLabel(space);
      aiChoices.append(button(session ? '重試 AI 提案' : '產生 AI 提案',generate,null,'button secondary'));
    }
    if (moveFocus) (aiChoices.querySelector('button') ?? aiStatus).focus({preventScroll:true});
  }
  if (aiPanel) {
    aiPanel.append(el('strong',{},'AI 設計提案'),aiStatus,aiChoices);
    syncProposal();
    designSessions.get(space)?.done.then(() => { if (stage.isConnected) syncProposal(); });
  }
  const detail = !combinedReport && !walking && el('details', {class:'focus-result-info'},
    el('summary', {}, el('span', {}, el('small', {}, canEstimate ? (designSessions.has(space) ? 'AI 提案・初步報價' : '免費・初步報價') : '設計資訊'),
      total),
      el('i', {'aria-hidden':'true'}, IC.arrow())),
    el('div', {class:'focus-info-panel'},
      // #92: the quote has its own panel; 消防、建築法規、風水 moved to the 空間評估 next to the scene.
      el('h2', {}, '這個' + space.name + '的報價'),
      canEstimate ? [el('div', {class:'result-review-price'}, el('span', {}, '初步報價'), detailTotal,
        el('small', {}, '實際以現場丈量為準')),
        button('看報價明細', openQuote, null, 'button secondary')]
        : el('p', {}, '這個空間的工項與報價待補。'),
      !space.photos?.some(shot => shot.analysis) && roomWindowSelect(modeledSpace(space) ? '窗型需求（位置待核對）' : '空間窗型（即時預覽）', space.window, updateWindow),
      aiPanel, deskQuoteHint,
      draft.spaces.length > 1 && link('看整戶報價', 'whole', 'text-link')));

  // #92 空間評估: open beside the scene on a desktop; on a phone a chip under the header that opens into a card.
  // The person's own open / close is kept for this visit.
  const assessmentParts = () => {
    const groups = assessmentGroups();
    return [el('small', {class:'assessment-headline'}, assessmentHeadline(groups)), assessmentSummary('assess', groups)];
  };
  const [assessHeadline, assessBody] = !walking && !combinedReport ? assessmentParts() : [];
  // Only a person's own open / close is kept: the toggle that the initial `open` fires is not a choice.
  const assessInitiallyOpen = assessOpenChoice ?? !phone();
  const assessment = assessHeadline && el('details', {class:'focus-assessment', open:assessInitiallyOpen ? '' : null,
    'data-auto':assessInitiallyOpen ? '' : null,
    ontoggle:event => {
      const box = event.currentTarget;
      if ('auto' in box.dataset) { delete box.dataset.auto; return; }
      assessOpenChoice = box.open;
    }},
    el('summary', {'aria-label':'空間評估：' + assessHeadline.textContent}, el('span', {class:'assessment-title'}, '空間評估'),
      assessHeadline, ic('<path d="m7 10 5 5 5-5"/>', 16)),
    // One card for the summary and its 收起: on a phone it hangs below the third row, so the chip and 存下來 stay.
    el('div', {class:'assessment-card'}, assessBody,
      el('button', {type:'button', class:'assessment-close', onclick:event => {
        const box = event.currentTarget.closest('details');
        box.open = false;
        box.querySelector('summary').focus({preventScroll:true});
      }}, '收起空間評估')));
  // A change made in place (the window type) re-reads the findings without redrawing the page.
  const refreshAssessment = () => {
    if (!assessment?.isConnected) return;
    const [headline, body] = assessmentParts();
    assessment.querySelector('.assessment-headline').replaceWith(headline);
    assessment.querySelector('.assessment-body').replaceWith(body);
    assessment.querySelector('summary').setAttribute('aria-label', '空間評估：' + headline.textContent);
  };
  const roomsMenu = draft.spaces.filter(item => item.name).length > 1 && el('details', {class:'focus-rooms'},
    el('summary', {},
      ic('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 12h18M11 4v8"/>', 18),
      el('span', {}, '切換空間')),
    el('div', {}, draft.spaces.map((item, index) =>
      item.name && button(item.name, refresh(() => { draft.activeSpace = index; useSelectedSpace(); }), index === draft.activeSpace))));
  const styleMenu = el('details', {class:'focus-style'},
    el('summary', {'aria-label':'變更風格'}, el('h1', {}, space.name + '・' + looks[draft.style]), ic('<path d="m7 10 5 5 5-5"/>', 16)),
    el('div', {}, looks.map((label, index) => button(label, chooseStyle(index, undefined, 'pendingResultStyle'), index === draft.style, 'button secondary'))));
  const resultMenus = [detail, roomsMenu, styleMenu].filter(Boolean);
  // An open menu that an outside press or Esc closes. The 空間評估 is one on a phone (a card); on a desktop it is a
  // panel that stays (checked at the moment, so turning a phone across 720 px still works).
  const menuActive = menu => menu.open && (menu !== assessment || phone());
  const isAssessmentBackdrop = target => assessment && menuActive(assessment) && !assessment.contains(target)
    && !target.closest('dialog, a, button, summary, input, select, textarea, [role="slider"]');
  const modes = [
    ['orbit','環繞','<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>'],
    ['plan','平面','<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 12h7v8m4-16v6h5"/>'],
    ['walk','走進去','<circle cx="13" cy="4" r="2"/><path d="m10 21 2-6 3 3v3m-8-9 3-4 4 1 2 4m-4 2-2-4"/>'],
  ];
  const switchMode = key => {
    if (draft.sceneMode === key) return;
    draft.sceneMode = key;
    render(false);
    screen.querySelector('.focus-modes button[aria-pressed="true"]')?.focus({preventScroll:true});
  };

  // zoomButtons stays [放大, 縮小] for syncZoom; on screen the group reads − 100% +, the editor's order.
  const zoomControls = mode === 'orbit' && el('div', {class:'focus-zoom', role:'group', 'aria-label':'3D 縮放'},
    ...[1,-1].map((change, index) => {
      const control = el('button', {type:'button', disabled:'', 'aria-label':index ? '縮小 3D' : '放大 3D', onclick:() => zoom(change)}, index ? '−' : '+');
      zoomButtons.push(control);
      return control;
    }).reverse().flatMap((control, index) => index ? [zoomLevel, control] : control));
  const action = draft.unlocked ? link('編輯空間', 'edit', 'button primary')
    : link('解鎖完整設計', 'unlock', 'button primary');
  const saveStatus = el('span', {class:'sr-only',role:'status'});
  const project = projects.get(projectId);
  // #88: once saved, the same place says so and leads straight to 我的空間, where the work is listed.
  const savedLink = el('a', {href:'#homes', class:'button secondary result-saved',
    onclick:() => { homeFilter = '全部'; }}, '已存到我的空間',
    el('span', {'aria-hidden':'true'}, ' ›'));
  const isSaved = () => project.draft.resultSaved && !project.waitingCopy &&
    !savingResults.has(project) && !draftStore.isOpen(project.lastOp);
  const saveButton = button('存下來', () => {
    if (savingResults.has(project)) return;
    const alreadySignedIn = combinedReport ? project.claimed : [...projects.values()].some(project => project.draft.signedIn);
    if (alreadySignedIn) saveDesign();
    else login.showModal();
  }, null, 'button secondary');
  let save = isSaved() ? savedLink : saveButton;
  // A render can queue changes after building the header. Keep its control in sync when writes
  // enter the queue and after they commit, including retries from the storage warning.
  refreshResultSaveControl = () => {
    const next = isSaved() ? savedLink : saveButton;
    if (save === next || !save.isConnected) return;
    const focused = document.activeElement === save;
    save.replaceWith(next);
    save = next;
    if (focused) save.focus({preventScroll:true});
  };
  const saveDesign = async () => {
    if (savingResults.has(project)) return;
    savingResults.add(project);
    saveStatus.textContent = '正在存到「我的空間」…';
    loginNote.hidden = false;
    loginNote.removeAttribute('role');
    loginNote.textContent = '正在存到「我的空間」…';
    const stored = await persistResultSave(project, {deviceOnly:combinedReport}).finally(() => savingResults.delete(project));
    refreshResultSaveControl?.();
    if (!stored) {
      saveStatus.textContent = loginNote.textContent = '現在存不進這台裝置，還沒有存到「我的空間」。請再按一次。';
      loginNote.setAttribute('role', 'alert');
      if (login.isConnected && !login.open) login.showModal();
      return;
    }
    loginNote.hidden = true;
    saveStatus.textContent = '已存到「我的空間」';
    if (login.open) login.close();
    if (savedLink.isConnected) savedLink.focus({preventScroll:true});
  };
  const loginNote = el('p', {class:'result-save-note', hidden:''});
  const login = el('dialog', {class:'result-save-dialog','aria-labelledby':'result-save-title'},
    el('h2', {id:'result-save-title'}, '存下來'),
    combinedReport
      ? el('p', {}, '設計會放在這台裝置的「我的空間」' + (project.claimed
        ? '。' : '，最後一次使用後保留 ' + KEEP_MS / 86400000 + ' 天。'))
      : [el('p', {}, '登入後，這個設計會放在「我的空間」，生成好也能用 LINE 通知你'), el('small', {}, '示意登入')],
    loginNote,
    combinedReport
      ? button(project.claimed ? '再存一次' : '只存這台裝置', saveDesign, null, 'button primary')
      : [button('用 LINE 繼續', saveDesign, null, 'button primary'), button('用 Google 繼續', saveDesign, null, 'button secondary')],
    button(combinedReport ? '取消' : '之後再說', () => login.close(), null, 'button secondary'));
  const resultView = el('section', {class:'focused-result','data-light':draft.daylight,'data-view':mode,
    'data-combined-report':combinedReport ? '' : null,
    onpointerdown:event => {
      if (event.target.closest('dialog')) return;
      const waitForBackdropClick = isAssessmentBackdrop(event.target);
      resultMenus.forEach(menu => {
        if (menuActive(menu) && !menu.contains(event.target) && !(menu === assessment && waitForBackdropClick)) menu.open = false;
      });
    },
    onkeydown:event => {
      if (event.target.closest('dialog')) return;
      if (event.key === 'Escape') {
        const openMenu = resultMenus.find(menuActive);
        if (openMenu) {
          event.preventDefault();
          resultMenus.forEach(menu => { if (menuActive(menu)) menu.open = false; });
          openMenu.querySelector('summary').focus({preventScroll:true});
        }
      }
      if (walking && event.target.closest('button') && !event.altKey && !event.metaKey && !event.ctrlKey) {
        const direction = {w:'forward',a:'left',s:'back',d:'right'}[event.key.toLowerCase()];
        if (direction) {
          event.preventDefault();
          sceneApi?.walk(direction);
        }
      }
    }},
    mode === 'orbit' ? el('div', {class:'focus-orbit-frame'}, stage, zoomControls) : stage,
    walking && el('span', {class:'focus-walk-target','aria-hidden':'true'}),
    el('header', {class:'focus-scene-header'},
      !walking && el('div', {class:'focus-room-heading'},
        el('a', {href:'#entry', class:'focus-result-home', 'aria-label':'首頁', title:'回首頁'}, brandMark(28)), styleMenu, roomsMenu),
      el('div', {class:'focus-view-controls'},
        !walking && (draft.generated && draft.homeModel?.source?.kind === 'plan' ? wholePlanChosen(draft) : wholePlanCheck())
          && el('a', {href:href('layout-preview'),class:'focus-view-nav','aria-label':mode === 'plan' ? '‹ 平面配置' : '離開',title:'回到平面配置'},
          ic('<path d="m6 6 12 12M18 6 6 18"/>')),
        combinedReport && (draft.manualLayout === 'ready' || draft.generated || generatedHome())
          ? !walking && el('a', {href:href('gather'),class:'focus-edit-space'}, IC.ruler(), el('span', {}, '更新空間資料'))
          : el('button', {type:'button', class:'focus-edit-space','aria-haspopup':'dialog',
            onclick:() => openSpaceEditor(() => render(false))}, IC.ruler(), el('span', {}, '修改空間')),
        el('div', {class:'focus-modes','aria-label':'房間檢視',role:'group'},
          modes.map(([key,label,icon]) => el('button', {
            type:'button','aria-pressed':String(key === mode),onclick:() => switchMode(key),
          }, ic(icon, 16), label)))),
      walking && el('div', {class:'focus-walk-exit'}, el('button', {type:'button','aria-label':'離開',title:'離開走進去',
        onclick:() => switchMode('orbit')}, ic('<path d="m6 6 12 12M18 6 6 18"/>'))),
      !walking && el('div', {class:'focus-header-action'}, save, action, saveStatus, accountMenu())),
    !walking && styleConfirm('pendingResultStyle'), aiPanel && aiReview, !walking && quoteHost, login,
    map && el('figure', {class:'focus-walk-plan'}, el('div', {class:'focus-walk-map'}, map),
      el('small', {}, size.w + ' × ' + size.d + ' 公尺'),
      el('figcaption', {}, '視點 ' + Math.round(Math.min(1.6, size.h - 0.35) * 100) + ' 公分')),
    help, stick,
    el('footer', {class:'focus-scene-footer'},
      mode === 'plan' ? el('div', {class:'focus-scene-caption'}, (draft.manualLayout === 'ready' ? '單間示意配置・' : '單間平面・') + dimensionLabel(size))
        : timeBar,
      !walking && el('div', {class:'focus-result-actions'},
        // #102: only for a room whose own photo is kept; the chosen look carries over.
        el('button', {type:'button', class:'button secondary photo-render-entry', 'aria-haspopup':'dialog', hidden:'',
          onclick:() => openPhotoRender(space)}, IC.camera(), el('span', {}, '看我的照片換成這個風格')),
        combinedReport ? reportButton : detail)));
  const summary = !walking && photoSummary(space, updateWindow);
  // #102: redrawn while its photo-render dialog was open (a sync from another tab): the same room's dialog comes back.
  if (photoRenderOpen?.projectId === projectId) {
    const previous = photoRenderOpen;
    const storedGen = projects.get(projectId)?.gen;
    if (previous.roomId === space.id && (!previous.gen || !storedGen || previous.gen === storedGen) && !walking) {
      queueMicrotask(() => {
        if (photoRenderOpen === previous && !screen.querySelector('dialog.photo-render')) openPhotoRender(space, previous.gen);
      });
    }
    else photoRenderOpen = null;
  }
  if (summary) {
    // Inside the scene, after the header, so it closes like the other result menus (outside press, Esc).
    resultView.querySelector('.focus-scene-header').after(summary);
    resultMenus.push(summary);
  }
  if (!walking) {
    const chip = el('button', {type:'button', class:'photo-render-chip', 'aria-haspopup':'dialog', hidden:'',
      onclick:() => openPhotoRender(space)}, IC.camera(), el('span', {}, '照片換風格'));
    (summary ?? resultView.querySelector('.focus-scene-header')).after(chip);
    if (summary) {
      // Keep the chip in the photo row as the scene or view changes size.
      const observer = new ResizeObserver(() => align());
      const align = () => {
        if (!chip.isConnected || !summary.isConnected) { if (chip.dataset.aligned !== undefined) observer.disconnect(); return; }
        const view = resultView.getBoundingClientRect(), row = summary.getBoundingClientRect();
        chip.style.setProperty('--photo-row-top', Math.round(row.top - view.top + resultView.scrollTop) + 'px');
        chip.dataset.aligned = '';
      };
      queueMicrotask(align);
      requestAnimationFrame(align);
      observer.observe(resultView);
    } else {
      chip.dataset.aligned = '';
    }
    const entry = resultView.querySelector('.photo-render-entry');
    const scope = {localId:projectId, gen:project?.gen, roomId:space.id};
    let canAdd = false;
    let canLoad = false;
    let hasGallery = false;
    const updateEntries = () => {
      const label = canAdd ? '看我的照片換成這個風格' : hasGallery ? '查看已存效果圖' : '查看效果圖';
      entry.lastChild.textContent = label;
      chip.lastChild.textContent = canAdd ? '照片換風格' : hasGallery ? '已存效果圖' : '效果圖';
      chip.setAttribute('aria-label', label);
      chip.hidden = entry.hidden = !canLoad && !hasGallery;
    };
    photoRenderEntry = async changed => {
      if (changed && (changed.localId !== scope.localId || changed.roomId !== scope.roomId || (scope.gen && changed.gen !== scope.gen))) return;
      const stored = await photoRenderRoomRecord(scope).catch(() => null);
      hasGallery = Boolean(stored?.images.length);
      updateEntries();
    };
    // Local images remain reachable even while the network request is hanging.
    photoRenderEntry();
    if (savedPhotoOf(space)) {
      photoRenderAvailability ??= photoRenders().availability();
      photoRenderAvailability.then(({enabled, paused, error}) => {
        if (error) photoRenderAvailability = null;
        canLoad = Boolean(enabled);
        canAdd = canLoad && !paused;
        updateEntries();
      });
    }
  }
  if (assessment) {
    // A tap on the scene may dispatch a mouse press after touch release. Return focus at click, after that press.
    // Other controls keep their native focus and close the panel through pointerdown.
    resultView.addEventListener('click', event => {
      if (!isAssessmentBackdrop(event.target)) return;
      assessment.open = false;
      assessment.querySelector('summary')?.focus({preventScroll:true});
    }, {capture:true});
    resultView.querySelector('.focus-scene-header').after(assessment);
    // A phone's card closes like the other menus; the desktop panel stays until its own summary closes it.
    resultMenus.push(assessment);
  }
  return resultView;
}

const planOptions = [
  {name:'免費', description:'先看見你家', features:['初步 3D、剖面與平面圖','說想法、選擇風格','逐項初步報價','消防、建築法規與風水摘要']},
  {name:'進階', description:'把它變成你的', features:['編輯家具、材質與配置','放進自己的家具','逐項法規與風水詳情（示例）','多房格局精修','施工圖初稿與團隊交接']},
  {name:'專業', description:'給設計師與多個案子', features:['多專案管理','CAD（DXF）與 PDF 匯出','協作與覆核','品牌交接包']},
];

const planOrigins = ['entry','idea','refine','impression','space','result','project','whole','layout-preview','materials','compare'];
const planOrigin = () => planOrigins.includes(draft.planReturn) ? draft.planReturn : 'result';

const unlockedFeatures = [
  ['自己動手改', '拖拉家具，或調整空間尺寸', IC.pen],
  ['風水與法規評估', '逐項檢查本案空間，附示意建議', IC.compass],
  ['示意施工圖', '平面、立面與水電圖面，交付前須覆核', IC.folder],
];

function focusedUnlockPage(unlocked) {
  const sheets = drawingSheets();
  const visual = el('div', {class:'cad-stage focus-flow-visual unlock-visual'},
    cadFrame(sheets[0], {blurred:!unlocked, stamp:unlocked ? '已解鎖' : '示意初稿'}),
    unlocked && el('img', {class:'unlocked-room-photo',src:projectPhoto(),alt:activeRoomName() + '・風格參考照'}),
    unlocked ? el('span', {class:'unlock-badge-top'}, IC.check(), '已解鎖')
      : el('div', {class:'unlock-cover'}, el('span', {}, IC.lock(28)), el('strong', {}, '示意施工圖 ' + sheets.length + ' 張，還鎖著'),
          el('small', {}, '平面・立面・水電')));
  const features = unlocked
    ? unlockedFeatures
    : [unlockedFeatures[0], unlockedFeatures[2]];
  const list = el('ul', {class:'feature-list'}, features.map(([title, detail, icon]) =>
    el('li', {}, el('span', {class:'feature-ic' + (unlocked ? ' ink' : '')}, icon()),
      el('span', {}, el('b', {}, title), el('small', {}, detail)),
      unlocked && pill('已開啟', 'red'))));
  const close = planOrigin();
  return focusedFlow('focus-entitlements', 3, visual, [
    el('h1', {}, unlocked ? '打開了。現在可以把它變成你的。' : '喜歡的話，把它變成你的'),
    !unlocked && el('h2', {class:'unlock-plan-name'}, '進階方案'),
    list,
    !unlocked && el('p', {class:'plan-scope'}, el('strong', {}, '免費就有：'), '看成品、平面與 3D、示意報價和空間評估摘要。',
      el('br'), el('strong', {}, '進階另外開啟：'), '改家具與材質、逐項法規與風水詳情、示意施工圖和交接初稿。'),
    unlocked && el('p', {class:'plan-scope'}, '這三項都從編輯頁進去：上方固定有風水、法規和施工圖的入口。'),
    el('small', {}, unlocked ? '試玩已開啟。這次沒有建立訂閱。' : '試玩不收費。實際圖面需現場丈量與專業覆核。'),
  ], unlocked ? [
    el('div', {class:'focus-footer-links'},
      el('a', {class:'text-link',href:href(close) + (close === 'result' ? '&view=orbit' : '')},
        close === 'layout-preview' ? '回到平面配置' : '回到空間設計')),
    link('開始編輯', 'edit', 'button primary'),
  ] : el('div', {class:'unlock-actions'}, link('先不要', close, 'button secondary'),
    link('看方案', 'pricing', 'button primary')));
}

function pricingPage() {
  const annual = draft.planCycle === 'year';
  const close = planOrigin();
  const selectTier = index => () => {
    if (index === 0) return go(close);
    draft.previewTier = planOptions[index].name;
    draft.planTier = index;
    draft.paidFrom = null;   // a new run through the paid steps: H2 goes back to the plans unless H1 is part of it
    // H1 (an account first) unless this device already signed in; then H2 (checkout). Both are demos.
    go(signedInHere() ? 'checkout' : 'signup');
  };
  return el('section', {class:'pricing-shell plan-picker'},
    el('header', {class:'pricing-header'}, el('a', {href:'#entry', class:'pricing-brand', 'aria-label':'首頁'}, brandMark(30)), el('a', {href:href(close),'aria-label':'關閉方案與價格'}, '×'),
      el('h1', {}, '選一個方案'),
      el('div', {class:'segmented',role:'group','aria-label':'付款週期'},
        [['month','月繳'],['year','年繳・省 [N]%']].map(([key,name]) =>
          button(name, refresh(() => { draft.planCycle = key; }), draft.planCycle === key, 'seg-btn')))),
    el('div', {class:'pricing-select',role:'group','aria-label':'查看方案'}, planOptions.map(({name}, index) =>
      button(name, refresh(() => { draft.planTier = index; }), draft.planTier === index, 'secondary'))),
    el('div', {class:'pricing-grid'}, planOptions.map(({name,description,features}, index) => {
      const amount = index === 0 ? 'NT$0' : index === 1 && !annual ? 'NT$[200–300]' : 'NT$[ ]';
      return el('article', {class:'pricing-card'+(index === 1 ? ' featured' : '') + (index === 2 ? ' later' : ''),'data-active':String(index === draft.planTier)},
        el('h2', {}, name, index === 1 && pill('最多人選', 'red')), el('p', {}, description),
        el('p', {class:'plan-price'}, el('strong', {}, amount),
          el('small', {}, index < 2 ? (annual ? '／年' : '／月') : '\u00a0')),
        button(index === 0 ? '繼續免費使用' : '試玩' + name, selectTier(index), null, index === 1 ? 'primary' : 'secondary'),
        el('small', {class:'plan-trial-note'}, index === 0 ? '不用付費，現在就在用' : '免費試玩，不建立訂閱'),
        el('ul', {}, features.map(feature => el('li', {}, IC.check(), feature))),
        index === 2 && el('small', {}, '專業功能規劃中。試玩可體驗完整設計流程。'));
    })),
    el('p', {class:'pricing-note'}, '價格待成本試算後定案。試玩不收費，也不會建立訂閱；正式訂閱後隨時可以取消。'));
}

// What the furniture list (D1) just changed, said once on that page; not part of the design.
let materialsNote = {project:null, version:0, text:''};
/* ---- H1 account first, H2 checkout, C2 "opened" over the editor. All demos: no sign-in and no payment is sent. ---- */
// Signed in means the sign-in is stored: this home is claimed in the store (SPEC G3). The example is nobody's home
// and is never stored, so there the demo sign-in of this visit is all there is.
const signedInHere = () => { const project = projects.get(projectId); return project?.isNew ? Boolean(project.claimed) : Boolean(draft.signedIn); };
let justOpened = null;   // the project and deadline for its one-time C2 layer
let teamNote = '';   // said when a fourth team is tried (C5)
const paidTier = () => planOptions.find(option => option.name === draft.previewTier) ?? planOptions[1];
/** What the homeowner takes into the account: the room, its style, its quote and its size, as they made it. */
function designSummary() {
  const space = activeSpace();
  const size = space ? focusedRoomGeometry(space) : referenceRoom();
  const metres = value => Math.round(value * 100) / 100;   // the size form takes centimetres
  return activeRoomName() + '・' + roomStyleLabel(space) + ' ' + estimate() + '・' + metres(size.w) + ' × ' + metres(size.d) + ' 公尺';
}
function paidStep(step, titleText, body, footer) {
  return el('section', {class:'pricing-shell paid-step', 'aria-labelledby':'paid-step-title'},
    el('header', {class:'pricing-header'},
      el('a', {href:href(planOrigin()), 'aria-label':'取消，回到設計'}, '×'),
      el('small', {class:'paid-step-count'}, paidTier().name + '方案・第 ' + step + ' 步／2'),
      el('h1', {id:'paid-step-title'}, titleText)),
    el('div', {class:'paid-step-body'}, body),
    el('footer', {class:'paid-step-footer'}, footer),
    el('p', {class:'pricing-note'}, '示意流程：不會建立帳號，也不會扣款。'));
}
let signupVisit = null;   // one stay on H1 for one home; render() ends it when another page or home is shown
function signupPage() {
  const visit = signupVisit ??= {project:projectId, state:'idle'};
  const waiting = visit.state === 'waiting';
  const slow = visit.state === 'slow';
  const failed = visit.state === 'failed';
  const status = el('p', {class:'paid-step-status', role:failed ? 'alert' : 'status'},
    slow ? '儲存比平常久。你可以繼續等，或重新載入這個設計再試。' : waiting ? '正在把這台裝置的作品帶進帳號…' : failed ? '現在存不進這台裝置，作品還沒帶進帳號。請再試一次。' : '');
  const signIn = async () => {
    if (visit !== signupVisit || visit.state === 'waiting') return;
    visit.state = 'waiting';
    render(false);
    const timer = setTimeout(() => {
      if (signupVisit !== visit || visit.state !== 'waiting') return;
      visit.state = 'slow';
      render(false);
    }, 8000);
    const stored = await claimHomes({inline:true}).finally(() => clearTimeout(timer));
    // Cancelled or left meanwhile: the claim may be stored, but this person is no longer on their way to checkout.
    if (signupVisit !== visit || projectId !== visit.project) return;
    if (!stored) {
      visit.state = 'failed';
      render(false);
      screen.querySelector('.paid-step-choices button')?.focus({preventScroll:true});
      return;
    }
    draft.signedIn = true;
    draft.paidFrom = 'signup';
    saveProjects();
    go('checkout');
  };
  return paidStep(1, '先建立帳號', [
    el('p', {}, '付款前先有帳號，設計才會跟著你。'),
    el('p', {class:'paid-step-carry'}, el('small', {}, '會一起帶進帳號：'), el('strong', {}, designSummary())),
    status,
    slow ? button('重新載入再試一次', () => location.reload(), null, 'button primary') : !waiting && el('div', {class:'paid-step-choices', role:'group', 'aria-label':failed ? '重試建立帳號' : '建立帳號的方式'},
      failed ? button('再試一次', signIn, null, 'button primary') : [
        button('用 LINE 繼續', signIn, null, 'button primary'),
        button('用 Google 繼續', signIn, null, 'button secondary'),
        button('用 Email 繼續', signIn, null, 'button secondary')]),

  ], [link('回上一步', 'pricing', 'button secondary')]);
}
const PAY_METHODS = ['信用卡', 'LINE Pay', 'Apple Pay'];
function checkoutPage() {
  if (!signedInHere()) { location.replace(href('signup')); return el('section', {}); }
  const tier = paidTier(), annual = draft.planCycle === 'year';
  const method = PAY_METHODS.includes(draft.payMethod) ? draft.payMethod : PAY_METHODS[0];
  const pay = () => {
    // A demo: nothing is sent anywhere. The plan opens for this home and the editor says so once (C2).
    draft.unlocked = true;
    justOpened = {project:projectId, until:null};   // the three seconds start once the layer is on screen
    go('edit');
  };
  return paidStep(2, '結帳', [
    el('p', {class:'paid-step-demo'}, '這是進階試玩，無需付款，也不會寄發票。'),
    el('dl', {class:'paid-step-summary'},
      el('dt', {}, '方案'), el('dd', {}, tier.name + '・' + (annual ? '年繳' : '月繳')),
      el('dt', {}, '金額'), el('dd', {}, '定價中（示意）'),
      el('dt', {}, '這個設計'), el('dd', {}, designSummary())),
    el('fieldset', {class:'paid-step-methods'}, el('legend', {}, '示意付款方式'),
      PAY_METHODS.map(name => el('label', {},
        el('input', {type:'radio', name:'pay-method', value:name, ...(name === method ? {checked:''} : {}),
          onchange:() => { draft.payMethod = name; saveProjects(); }}), name))),
    el('label', {class:'paid-step-invoice'},
      el('input', {type:'checkbox', ...(draft.payInvoice !== false ? {checked:''} : {}),
        onchange:event => { draft.payInvoice = event.target.checked; saveProjects(); }}),
      '電子發票（示意）'),
  ], [link('回上一步', draft.paidFrom === 'signup' ? 'signup' : 'pricing', 'button secondary'),
    button('開啟進階試玩，開始編輯', pay, null, 'button primary')]);
}
/** C2: advance after three seconds unless the user starts navigating the dialog. */
function openedLayer() {
  const layer = el('dialog', {class:'opened-layer', 'aria-labelledby':'opened-layer-title'});
  const close = () => {
    clearTimeout(timer);
    if (!layer.isConnected) return;
    justOpened = null;
    layer.close();
    layer.remove();
    screen.querySelector('#editor-title')?.focus();
  };
  layer.addEventListener('cancel', event => { event.preventDefault(); close(); });
  // Three seconds on screen, counted from the first frame that shows the layer: a slow editor setup (3D on a
  // weak device) must not use them up before the user sees it. Redraws keep the deadline once it is set.
  let timer;
  const countdown = () => { timer = setTimeout(close, Math.max(0, justOpened.until - performance.now())); };
  layer.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    justOpened.paused = true;
    clearTimeout(timer);
  });
  if (!justOpened.paused) {
    if (justOpened.until != null) countdown();
    else requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!layer.isConnected || !justOpened || justOpened.paused) return;
      justOpened.until = performance.now() + 3000;
      countdown();
    }));
  }
  if (phone()) layer.append(el('div', {class:'opened-layer-visual'},
    el('img', {src:projectPhoto(), alt:activeRoomName() + '風格參考照'}),
    pill('已打開', 'linen')));
  layer.append(el('div', {class:'opened-layer-card'},
    el('h2', {id:'opened-layer-title'}, '已打開'),
    phone() && el('p', {}, '現在可以把它變成你的。'),
    el('ul', {class:'feature-list'}, ['自己動手改', '詳細風水規劃', '完整施工平面圖'].map(name =>
      el('li', {}, el('span', {}, el('b', {}, name)), pill('已開啟', 'red')))),
    button('開始編輯', close, null, 'button primary')));
  return layer;
}

const pages = {
  entry: () => el('section', {class:'hero', 'aria-labelledby':'entry-title'},
    el('header', {class:'hero-header'},
      el('a', {href:'#entry', 'aria-label':'首頁', title:'回首頁'}, brandMark(30)),
      el('nav', {'aria-label':'首頁導覽'}, accountMenu())),
    el('div', {class:'hero-copy'},
      el('h1', {id:'entry-title'}, '把家的想像，', el('br'), '變成真的。'),
      el('p', {id:'entry-description'}, '說說你想要的空間，馬上畫給你看。')),
    el('div', {class:'hero-visual'},
      el('img', {class:'hero-photo', src:photo, alt:'靜謐橡木客廳示意', width:1536, height:1024, fetchpriority:'high'})),
    entryForm()),

  idea: ideaPage,
  refine: refinePage,
  space: spacePage,
  pricing: pricingPage,
  signup: signupPage,
  checkout: checkoutPage,
  sketching: () => focusedProgress(true),
  heard: heardPage,
  styles: stylesPage,
  'first-draft': firstDraftPage,
  gather: gatherPage,
  'size-guess': sizeGuessPage,
  'photo-album': photoAlbumPage,
  composing: composingPage,
  impression: impressionPage,
  'layout-preview': layoutPreviewPage,

  homes: homesPage,

  browse: () => el('div', {class:'browse-shell'},
    el('header', {class:'browse-top'},
      el('a', {href:'#entry', 'aria-label':'回首頁', title:'回首頁'}, brandMark(30)),
      accountMenu()),
    el('div', {class:'browse-head'},
      el('h1', {}, '還沒想法？', el('br'), '先逛幾個家，挑有感覺的。'),
      el('label', {class:'browse-cta'},
        el('input', {type:'file', accept:uploadTypes, 'aria-label':'用我家試試看', onchange:event => {
          const file = event.target.files[0];
          if (file) stageSource(/\.(?:usdz|ply|obj|e57|las|glb)$/i.test(file.name) ? 'LiDAR 掃描檔' : '平面圖', file, true);
        }}),
        '用我家試試看', el('span', {class:'cta-icon', 'aria-hidden':'true'}, IC.upload()))),
    el('div', {class:'browse-bento'}, browseHomes.map(([id, , , areaLabel, lookLabel, thumb]) =>
      el('a', {href:href('result', id), class:'browse-card'},
        el('img', {src:thumb, alt:'', loading:'lazy'}),
        el('em', {class:'sample-tag'}, '範例'),
        el('span', {}, areaLabel), el('strong', {}, lookLabel)))),
    el('small', {}, '這些都是範例的家：固定的八個空間，房間和報價是示意，不是你的專案。選檔可體驗空間條件流程，只記錄檔名。')),

  tool: () => {
    const cmp = compareWidget(roomScene(0, 0), roomScene(0), '裝好', 46);
    return el('div', {class:'tool-shell tool-page'},
      el('div', {class:'tool-left'},
        el('a', {href:'#entry', 'aria-label':'回首頁'}, brandMark(30)),
        el('span', {class:'eyebrow', style:'margin-top:24px;color:var(--muted)'}, '免費小工具'),
        el('h1', {}, '拍一張空房間，', el('br'), '看它裝好的樣子。'),
        el('p', {class:'tool-sub'}, '30 秒。不用登入，不用平面圖。'),
        el('label', {class:'tool-upload-btn picker'},
          el('input', {type:'file', accept:'image/*', 'aria-label':'上傳一張照片', onchange:event => {
            const file = event.target.files[0];
            if (!file) return;
            toolPhoto = file.name;
            render(false);
          }}),
          '上傳一張照片', el('span', {class:'cta-icon', 'aria-hidden':'true'}, IC.camera())),
        toolPhoto && el('p', {role:'status', style:'font-size:14px;font-weight:600'}, '已選「' + toolPhoto + '」。這裡是示範：右邊是固定的範例房間，選的照片只記錄檔名，不會上傳。'),
        el('p', {class:'tool-foot'}, '做完之後：', el('a', {href:'#entry', class:'text-link'}, '想看整個家和報價？上傳平面圖'))),
      el('div', {class:'tool-right'}, cmp.stage));
  },

  camera: () => {
    const space = activeSpace();
    const closeTarget = space || !draft.source && !draft.roomSizes.size ? 'space' : 'read';
    const current = draft.shot;
    const captureNext = () => {
      if (!draft.photos[current]) draft.photos[current] = shots[current] + '（示意拍攝）';
      draft.shot = Math.min(shots.length - 1, current + 1);
      render(false);
    };
    return el('section', {class:'camera-shell', 'aria-label':'拍照引導'},
      el('div', {class:'camera-view'},
        el('img', {src:photo, alt:'現場取景示意'}),
        el('div', {class:'camera-top'},
          el('a', {href:href(closeTarget), class:'camera-close', 'aria-label':'關閉拍照引導'}, '✕'),
          el('span', {class:'camera-counter'}, activeRoomName() + '・第 ' + (current + 1) + ' 張／' + shots.length),
          el('span', {'aria-hidden':'true'})),
        el('div', {class:'camera-frame', 'aria-hidden':'true'}),
        el('div', {class:'camera-tip', role:'status'}, liangSvg(30),
          el('span', {}, el('strong', {}, shotTips[current][0]), shotTips[current][1]))),
      el('div', {class:'camera-sheet'},
        el('ol', {class:'camera-list', 'aria-label':'拍攝清單'}, shots.map((name, i) => {
          const done = Boolean(draft.photos[i]) || i < current;
          return el('li', {'data-done':String(done), 'data-active':String(i === current)},
            el('button', {type:'button', onclick:refresh(() => { draft.shot = i; })},
              el('span', {class:'camera-check', 'aria-hidden':'true'}, done ? '✓' : ''),
              el('span', {}, name)));
        })),
        draft.photos.some(Boolean) && el('small', {}, '已選：' + draft.photos.filter(Boolean).join('、')),
        el('div', {class:'camera-bar'},
          el('label', {class:'picker button camera-album'}, '從相簿選',
            el('input', {type:'file', accept:'image/*', 'aria-label':'從相簿選', onchange:event => {
              const file = event.target.files[0];
              if (!file) return;
              if (space) {
                if (space.photo) URL.revokeObjectURL(space.photo);
                space.source = 'photo';
                space.file = file.name;
                space.observations = space.suggestedWindow = undefined;
                space.photo = URL.createObjectURL(file);
              }
              draft.photos[draft.shot] = file.name;
              draft.shot = Math.min(shots.length - 1, draft.shot + 1);
              render(false);
            }})),
          el('button', {type:'button', class:'camera-shutter', 'aria-label':'拍攝第 ' + (current + 1) + ' 張：' + shots[current], onclick:captureNext}),
          el('a', {href:href(!space && draft.photos.some(Boolean) ? 'scanning' : closeTarget), class:'camera-done',
            onclick:space ? () => { draft.photos = []; draft.shot = 0; } : usePhotos}, '拍完了'))));
  },

  scanning: scanningPage,

  read: () => {
    const supplementalPhotos = () => draft.supplementalPhotos.length > 0 && el('small', {role:'status'},
      '補充照片（僅記錄檔名）：' + draft.supplementalPhotos.join('、'));
    const mepNote = () => draft.mepFile && el('small', {role:'status', tabindex:'-1', 'data-mep-file':''}, '已選機電圖：' + draft.mepFile + '（僅記錄檔名）');
    const ageGroup = () => el('div', {class:'actions', role:'group', 'aria-label':'屋型（影響報價）'},
      ['預售屋', '新成屋', '中古屋'].map(name => button(name, refresh(() => { draft.houseAge = name; }), draft.houseAge === name, 'pill-btn')));

    if (draft.source?.label === 'LiDAR 掃描檔') {
      const scan = draft.scan;
      const plan = planStage({topPill:'範例平面與尺寸・8 個空間', highlightRoom:0, pins:[[40, 11, '✓', 'green'], [4, 30, '窗', 'ink']]});
      const scanRow = (name, key, room) => el('div', {class:'scan-edit-row'},
        el('span', {}, name),
        el('span', {class:'num-wrap'},
          el('input', {type:'number', 'aria-label':name + '（公分）', min:key === 'beam' ? 100 : 200, max:key === 'ceil' || key === 'beam' ? 1200 : 6000, step:'1', required:'', value:String(scan[key]),
            onchange:event => {
              const value = event.target.valueAsNumber;
              if (!event.target.validity.valid || !Number.isFinite(value)) {
                event.target.value = scan[key];
                return;
              }
              scan[key] = value;
              if (room) {
                const roomButton = plan.querySelector('.plan-room');
                roomButton.querySelector('small').textContent = roomArea(0) + ' 坪';
                roomButton.setAttribute('aria-label', rooms[0] + ' ' + roomArea(0) + ' 坪');
              }
            }}),
          el('small', {}, '公分')),
        pill('範例尺寸', 'green'));
      return workspaceGrid(
        plan,
        workPanel({
          page:'read', eyebrowText:'01 空間條件', titleText:'確認範例掃描尺寸',
          body:[
            liangBubble('示意：掃描檔還不會真的解析，以下先帶入範例尺寸。點數字就能改，門窗點一下可以換。'),
            draft.source?.files?.[0] && el('small', {role:'status'}, '檔案：' + draft.source.files[0]),
            el('div', {},
              scanRow('客廳 長', 'len', true),
              scanRow('客廳 寬', 'wid', true),
              scanRow('天花板高度', 'ceil'),
              scanRow('樑下淨高', 'beam'),
              el('div', {class:'scan-edit-row'}, el('span', {}, '給排水位置'), el('strong', {}, '待補'), pill('待補', 'linen'))),
            mepNote(),
            supplementalPhotos(),
            el('div', {class:'stack', style:'gap:6px'},
              el('b', {id:'window-title', style:'font-size:13px'}, '客廳這面窗'),
              el('div', {class:'segmented', role:'group', 'aria-labelledby':'window-title'},
                ['落地窗', '半窗', '開放通道'].map(name => button(name, refresh(() => { draft.windowType = name; }), draft.windowType === name, 'seg-btn')))),
            el('div', {class:'stack', style:'gap:6px'}, el('b', {style:'font-size:13px'}, '屋型（影響報價）'), ageGroup()),
            actions(picker('＋ 上傳機電圖', {accept:'image/*,.pdf'}, event => upload(event, false)),
              picker('重選檔案', {accept:uploadTypes}, upload)),
          ],
          footer:[
            el('div', {class:'footer-progress'}, el('b', {}, '空間條件 96%'), el('span', {class:'track'}, el('span', {style:'width:96%'}))),
            spaceNext(),
          ],
        }));
    }

    const progress = 72 + (draft.conditions ? 14 : 0) + (draft.mepFile ? 14 : 0);
    return workspaceGrid(
      planStage({
        topPill:'範例平面・8 個空間・約 ' + areas.reduce((total, area) => total + area, 0) + ' 坪',
        pins:[[40, 11, '✓', 'green'], [92, 11, '?', 'linen'], [48, 77, '?', 'linen'], [32, 60, '!', 'ink']],
        legend:true, editable:true,
      }),
      workPanel({
        page:'read', eyebrowText:'01 空間解析', titleText:'確認範例空間條件',
        body:[
          liangBubble('格局、採光與樑位均為固定範例。可修改尺寸或填入補充資料，也可以直接看範例成品。'),
          el('div', {class:'segmented', role:'group', 'aria-label':'篩選空間條件'},
            [['','全部 6'],['待補','待補 2'],['請確認','請確認 1']].map(([key, text]) =>
              button(text, refresh(() => { draft.filter = key; }), draft.filter === key, 'seg-btn'))),
          detailRows(fields.filter(([,, state]) => !draft.filter || state === draft.filter)),
          draft.conditions && el('small', {}, '已補備註：' + draft.conditions),
          mepNote(),
          supplementalPhotos(),
          actions(
            link('＋ 再拍幾張', 'camera', 'button pill-btn'),
            picker('＋ 上傳機電圖', {accept:'image/*,.pdf'}, event => upload(event, false)),
            link('直接填', 'conditions', 'button pill-btn')),
          el('details', {class:'cost-details', ...(draft.editRoomSize ? {open:''} : {}),
            ontoggle:event => { if (event.currentTarget.isConnected) draft.editRoomSize = event.currentTarget.open; }},
            el('summary', {}, '修改' + rooms[draft.room] + '尺寸、屋型或重選檔案', el('span', {'aria-hidden':'true'}, '▾')),
            el('div', {class:'cost-breakdown stack'},
              roomSizeForm(),
              el('div', {class:'stack', style:'gap:6px'}, el('small', {}, '屋型（影響報價）'), ageGroup()),
              draft.source?.files?.[0] && el('small', {}, '目前來源：' + draft.source.label + '（' + draft.source.files.join('、') + '）'),
              actions(picker('重選平面圖', {accept:uploadTypes}, upload)))),
        ],
        footer:[
          el('div', {class:'footer-progress'}, el('b', {}, '空間條件 ' + progress + '%'), el('span', {class:'track'}, el('span', {style:`width:${progress}%`}))),
          spaceNext(),
        ],
      }));
  },

  conditions: () => workspaceGrid(
    planStage({topPill:'補充空間條件'}),
    workPanel({
      page:'conditions', eyebrowText:'01 空間解析', titleText:'補充空間條件',
      body:[
        el('label', {class:'stack', style:'gap:6px'}, el('b', {}, '天花板高度及管線備註'),
          el('textarea', {placeholder:'例如：天花板淨高 285 公分、瓦斯管在廚房右上角…',
            oninput:event => { draft.conditions = event.target.value; }}, draft.conditions || '')),
      ],
      footer:[link('返回空間條件', 'read', 'button primary')],
    })),

  style: () => workspaceGrid(
    el('div', {class:'media'},
      el('img', {src:image(), alt:looks[draft.style] + '客廳示意'}),
      el('div', {class:'stage-pill'}, '方向 ' + 'ABC'[draft.style] + '・' + looks[draft.style])),
    workPanel({
      page:'style', eyebrowText:'02 初步推薦', titleText:'我先推薦三個方向',
      body:[
        liangBubble('以同一個範例客廳比較三種風格。選一張卡片會切換預覽，各卡金額為初步估價示例。'),
        el('div', {class:'style-options', role:'group', 'aria-label':'風格方向'}, looks.map((name, i) =>
          el('button', {type:'button', class:'style-card', 'aria-pressed':String(draft.style === i), onclick:chooseStyle(i)},
            el('img', {src:image(i), alt:'', loading:'lazy'}),
            el('span', {class:'meta'}, el('strong', {}, 'ABC'[i] + ' ' + name), el('small', {}, lookNotes[i])),
            el('span', {class:'tag-price'}, stylePrice(i))))),
        styleConfirm(),
        link('都不像？說一句話或丟參考圖', 'brief', 'text-link'),
      ],
      footer:[
        link('都不像', 'brief', 'button secondary'),
        link('用 ' + 'ABC'[draft.style] + ' 預覽成品與報價', 'generating', 'button primary'),
      ],
    })),

  brief: () => workspaceGrid(
    el('div', {class:'media'},
      el('img', {src:image(), alt:looks[draft.style] + '客廳預覽'}),
      el('div', {class:'stage-pill'}, '你家客廳・先用' + looks[draft.style] + '預覽')),
    workPanel({
      page:'brief', eyebrowText:'02 微調風格', titleText:'都不像？說一句話，或丟幾張你喜歡的圖。',
      body:[
        el('div', {class:'quick-box'},
          el('textarea', {'aria-label':'想要什麼樣的家', placeholder:'想要乾淨、安靜一點，木頭多、東西都收得起來',
            oninput:event => { draft.note = event.target.value; }}, draft.note),
          el('div', {class:'quick-box-foot'},
            picker('＋ 參考圖', {accept:'image/*', multiple:''}, event => {
              draft.refs = Array.from(event.target.files, f => f.name).join('、');
              render(false);
            }))),
        el('b', {style:'font-size:14px'}, '參考圖' + (draft.refs ? '（已選：' + draft.refs + '）' : ' 3 張（示意）')),
        el('div', {class:'ref-grid'},
          el('div', {class:'ref-thumb'}, el('img', {src:'./imagery/hq-living-green.jpg', alt:''})),
          el('div', {class:'ref-thumb'}, el('img', {src:'./imagery/hq-living-fog.jpg', alt:''})),
          el('div', {class:'ref-thumb'}, el('img', {src:'./imagery/hq-dining.jpg', alt:''})),
          el('label', {class:'ref-add picker'}, '＋', el('input', {type:'file', accept:'image/*', multiple:'', 'aria-label':'加參考圖', onchange:event => {
            draft.refs = Array.from(event.target.files, f => f.name).join('、');
            render(false);
          }}))),
        liangBubble('我聽到的是這樣，不對的點掉就好：'),
        el('div', {class:'actions', role:'group', 'aria-label':'聽到的偏好'}, briefTags.map(tag =>
          button(tag, refresh(() => {
            draft.tags = draft.tags.includes(tag) ? draft.tags.filter(v => v !== tag) : [...draft.tags, tag];
          }), draft.tags.includes(tag), 'pill-btn'))),
        link('回到三個推薦', 'style', 'text-link'),
      ],
      footer:[link('看成品與示意報價', 'generating', 'button primary')],
    })),

  generating: () => {
    if (draft.spaces) return focusedProgress(false);
    const heading = '正在準備範例預覽';
    const doneHeading = '範例預覽已準備好';
    const caption = el('span', {class:'eyebrow'}, '生成 3D');
    const cards = [
      [IC.shield(), '法規檢核示例', '警報器、逃生動線'],
      [IC.grid(), '家具尺寸示例', '沙發 240 × 95 公分'],
      [IC.list(), '報價試算示例', '木地板、木作、燈具'],
    ].map(([icon, name, detail], index) =>
      el('div', {class:'gen-pop p' + (index + 1)}, el('span', {class:'icon-sq'}, icon),
        el('span', {}, el('b', {}, name), el('small', {}, detail))));
    const stage = el('div', {class:'gen-stage'},
      el('img', {class:'gen-before', src:roomScene(draft.room, 0), alt:'毛胚示意'}),
      el('img', {class:'gen-after', src:projectPhoto(), alt:rooms[draft.room] + '完工示意'}),
      el('span', {class:'gen-beam', 'aria-hidden':'true'}),
      cards);
    let title = heading;
    let panel;
    const progress = stagedProgress(buildSteps, '範例預覽進度', (percent, done) => {
      stage.style.setProperty('--reveal', percent + '%');
      stage.classList.toggle('gen-complete', percent === 100);
      cards.forEach((card, index) => { card.hidden = done <= index; });
      title = percent === 100 ? doneHeading : heading;
      if (panel) panel.querySelector('h1').textContent = title;
      caption.textContent = percent === 100 ? '02 預覽就緒' : '02 生成示意';
    });
    panel = workPanel({
      page:'generating', titleText:title,
      body:[
        el('p', {class:'muted'}, '呈現所選風格的固定範例、家具與示意報價。'),
        ...progress,
      ],
      footer:[
        link('回空間條件', 'read', 'button secondary'),
        el('a', {href:href('result'),class:'button primary',onclick:() => { draft.resultView = '等角'; }}, '看成品與報價'),
      ],
    });
    panel.querySelector('h1').before(caption);
    return workspaceGrid(stage, panel);
  },

  result: () => {
    if (draft.spaces) return focusedResultPage();
    // The example's result (v120 F2 「看初步報價」): its cost details open and in view.
    if (quoteOnArrival) {
      queueMicrotask(() => {
        const details = screen.querySelector('[data-panel="result"] .cost-details');
        if (!quoteOnArrival || !details) return;
        quoteOnArrival = false;
        details.open = true;
        details.scrollIntoView({block:'center'});
        details.querySelector('summary')?.focus({preventScroll:true});
      });
    }
    const sample = projects.get(projectId).sample;
    const sampleTitle = sample?.room === draft.room && sample.style === draft.style ? sample.title : null;
    const costs = roomCostItems();
    const locked = !draft.unlocked;
    const checks = [
      ['消防法規', IC.shield(), complianceFindings().find(item => item.id === 'alarm').detail, 'compliance'],
      ['建築法規', IC.home(), complianceFindings().find(item => item.id === 'permit').detail, 'compliance'],
      ['風水', IC.compass(), fengFindings().find(item => item.id === 'stove').detail, 'feng'],
    ];
    const planLink = (label, page, className) => link(label, locked ? 'pricing' : page, className);
    const roomPicker = el('select', {class:'result-room-picker','aria-label':'換房間', onchange:event => {
      setRoom(Number(event.target.value));
      render(false);
      screen.querySelector('.result-room-picker').focus({preventScroll:true});
    }}, rooms.map((name, index) => el('option', {value:String(index), selected:draft.room === index}, name)));
    draft.resultView ??= '等角';
    return workspaceGrid(
      preview({topPill:looks[draft.style], hotspots:draft.room === 0, viewKey:'resultView', resultViews:true}),
      workPanel({
        page:'result', titleText:sampleTitle ?? (rooms[draft.room] + '・' + looks[draft.style]),
        headerRight:roomPicker,
        body:[
          el('div', {class:'price-hero'}, el('strong', {class:'price'}, price(sumCosts(costs))), el('small', {}, '初步報價・示意')),
          costDetails('看單室費用明細', costs),
          el('div', {class:'result-checks'}, checks.map(([name, icon, detail, destination]) =>
            planLink([icon, el('span', {}, el('strong', {}, name), el('small', {}, detail)), locked ? IC.lock() : IC.arrow()], destination, 'result-check'))),
          el('small', {class:'muted'}, '範例提醒，須以現場資料與專業覆核為準。'),
          el('nav', {class:'result-links', 'aria-label':'更多設計資訊'},
            link('家具清單', 'materials', 'text-link'), link('毛胚到完成', 'compare', 'text-link'), link('整戶報價', 'whole', 'text-link')),
        ],
        footer:[
          link('進到這個家', 'project', 'button secondary'),
          planLink(locked ? '訂閱，解鎖完整設計' : '繼續編輯', 'edit', 'button primary'),
        ],
      }));
  },

  project: projectPage,

  whole: () => {
    if (draft.spaces) {
      const costs = projectCostItems();
      return workspaceGrid(
        projectReviewPlan({topPill:activeRoomName() + '・本案平面'}),
        workPanel({page:'whole', addon:true, eyebrowText:'02 本案空間', titleText:'本案空間清單',
          body:[
            el('div', {class:'stack'}, draft.spaces.map((space, index) => {
              if (!space.name) return null;
              const size = focusedRoomGeometry(space);
              return el('button', {type:'button', class:'whole-room-row', 'aria-pressed':String(index === draft.activeSpace),
                onclick:refresh(() => { draft.activeSpace = index; useSelectedSpace(); })},
                el('b', {}, space.name), el('small', {}, floorAreaPing(size) + ' 坪'),
                el('span', {}, estimateRange(quotedRoomCosts(space, size))));
            })),
            costs.length > 0 && costDetails('查看本案工項明細', costs),
          ],
          footer:[el('div', {class:'whole-total-box'},
            el('small', {}, '本案已估價空間・示意總額'), el('strong', {}, estimateRange(costs))),
            link('回家具與材質', 'materials', 'button secondary'),
            draft.unlocked ? link('繼續編輯', 'edit', 'button primary') : link('解鎖精修與施工', 'unlock', 'button premium-action')],
        }));
    }
    const {byRoom:costsByRoom, wholeHome} = homeCosts();
    const next = (draft.room + 1) % rooms.length;
    return workspaceGrid(
      el('div', {class:'hub-stage whole-stage'},
        preview({
          topPill:'你家・三房兩廳・正在看：' + rooms[draft.room],
          viewKey:'wholeView',
        }),
        el('div', {class:'hub-rooms'}, link('整戶', 'whole'), roomButtons())),
      workPanel({
        page:'whole', addon:true, eyebrowText:'02 整個家', titleText:'一間一間看，整戶一起算',
        body:[
          liangBubble('點下面的房間切換。每一間的材質和家具都接同一份資料庫，報價是加總出來的。'),
          el('div', {class:'stack', style:'gap:2px'}, rooms.map((name, i) =>
            el('button', {type:'button', class:'whole-room-row', 'aria-pressed':String(draft.room === i), onclick:refresh(() => setRoom(i))},
              el('b', {}, name), el('small', {}, roomArea(i) + ' 坪'), el('span', {style:'font-weight:600'}, price(sumCosts(costsByRoom[i])))))),
          costDetails('看整戶工項明細', wholeHome),
        ],
        footer:[
          el('div', {class:'whole-total-box'}, el('small', {}, '整戶・初步報價（示意）'),
            el('strong', {}, price(sumCosts(wholeHome)))),
          button('下一間：' + rooms[next], refresh(() => setRoom(next)), null, 'secondary'),
          draft.unlocked ? link('繼續編輯', 'edit', 'button primary') : link('解鎖精修與施工', 'unlock', 'button premium-action'),
        ],
      }));
  },

  materials: () => {
    const space = activeSpace();
    const name = activeRoomName();
    if (space && space.kind !== '客廳') {
      const costs = quotedRoomCosts(space);
      return workspaceGrid(
        space.room === null ? projectReviewPlan({topPill:name + '・本案平面'}) : preview({showQuote:true}),
        workPanel({page:'materials', addon:true, back:draft.materialsReturn === 'edit' ? 'edit' : 'project', eyebrowText:'家具與材質', titleText:name + '用到的',
          headerRight:projectSpacePicker(),
          body:[costs.length ? [
            el('p', {}, name + '・家具與材料示例'),
            el('ul', {class:'rows scoped-materials-list'}, costs.map(item =>
              el('li', {}, el('span', {}, el('strong', {}, item.name), el('small', {}, item.basis))))),
            el('p', {class:'muted'}, '目前' + name + '初步報價（示意）：', el('strong', {class:'price'}, estimateRange(costs))),
          ] : liangBubble('這個空間的家具、材料與估價待補。')],
          footer:[link('看本案空間清單', 'whole', 'button secondary'),
            link('看初步報價', 'result', 'button primary')],
        }));
    }
    const isLiving = (space?.kind ?? roomKind()) === '客廳';
    const activeItem = livingFurniture.find(x => x.key === draft.libItem) ?? livingFurniture[0];
    const changed = isLiving ? itemChanged(activeItem.key) : changedRoom();
    const itemName = isLiving ? activeItem.names[Number(changed)] : featuredItem();
    // The living room's sofa and chair are the pieces the trial catalogue has products for. The card shows the product
    // that stands in the room (picture from its own model, name, material, size and price from the catalogue), and
    // 換一款 puts another product in through the editor's own check and save (catalogueSwap), so the result page, the
    // editor, the drawings and the quote all show the same piece. A piece without a product is the illustrative one:
    // its fields stay placeholders and no room photo stands in for it.
    const piece = isLiving ? editableItems(editRoom(space)).find(entry => entry.key === activeItem.key) : null;
    const row = piece ? catalogueRow(space, activeItem.key) : null;
    const twd = value => 'NT$ ' + Number(value).toLocaleString('zh-TW');
    const centimetres = size => '寬 ' + size.width / 10 + ' × 深 ' + size.depth / 10 + ' × 高 ' + size.height / 10 + ' 公分';
    const picture = (productId, name) => productId
      ? el('img', {src:cataloguePicture(productId), alt:name + '的模型圖'})
      : el('span', {class:'no-product-picture'}, '示意款・沒有商品圖');
    // A piece that was taken out of the room has nothing to show or to change here; a piece locked in the editor is shown
    // but not changed from here.
    const gone = isLiving && (!piece || piece.removed);
    const blocked = !isLiving ? '' : gone ? '房內沒有' + activeItem.label
      : roomEdits(space).locked.includes(piece.key) ? '這件家具在編輯頁鎖定了，解除鎖定後才能換。' : '';
    let options = [['省一點', undefined, blocked || '沒有更省的合適款'], ['好一點', undefined, blocked || '沒有更好的合適款']], catalogueNote = '';
    if (piece && !blocked) {
      // Asked once: a catalogue that does not answer is said on the page and tried again only with the button below.
      if (!furnitureCatalogCache.has(piece.key) && !furnitureCatalogState.get(piece.key)) loadFurnitureCatalog(piece.key);
      const products = furnitureCatalogCache.get(piece.key) ?? [];
      catalogueNote = furnitureCatalogState.get(piece.key) ?? '';
      // Only products that fit this room next to everything else in it are offered.
      const fitting = products.map(product => ({product, ...catalogueSwap(space, piece, product)}))
        .filter(swap => swap.verdict.ok && !swap.isCurrent).sort((a, b) => a.product.priceTwd - b.product.priceTwd);
      const cheaper = row ? fitting.filter(swap => swap.product.priceTwd < row.unitPriceTwd).at(-1) : fitting[0];
      const better = row ? fitting.find(swap => swap.product.priceTwd > row.unitPriceTwd) : fitting.length > 1 ? fitting.at(-1) : undefined;
      options = [['省一點', cheaper, '沒有更省的合適款'], ['好一點', better, '沒有更好的合適款']];
    }
    const choose = swap => {
      // A home saved with the older price step: the change ends it, and the note says so, or the difference would not add up.
      const oldStep = tierOptions.find(option => option.key === draft.materialTier && option.key !== 'base');
      const note = swap.apply();
      draft.view = '等角';   // the room itself with the product in it, not the style reference photo
      materialsNote = {project:projectId, version:draft.layoutVersion, text:'已換成' + swap.product.name + '（' + swap.product.variant + '）；' + millimetres(swap.product.dimensionsMm) + '，' + twd(swap.product.priceTwd) + '。' + note
        + (oldStep ? '原本「' + oldStep.label + '」的示意價差（' + oldStep.sign + Math.abs(oldStep.adjust[0]) + ' 萬）已改用這件商品的價格。' : '')};
      render(false);
      screen.querySelector('.tier-card[aria-pressed="true"]')?.focus({preventScroll:true});
    };
    const optionCard = ([label, swap, none]) => swap
      ? el('button', {type:'button', class:'tier-card', 'aria-pressed':'false', 'aria-label':label + '：換成' + swap.product.name, onclick:() => choose(swap)},
          el('span', {class:'tier-img product-picture'}, picture(swap.product.id, swap.product.name)),
          el('b', {}, label), el('small', {}, swap.product.name + '・' + swap.product.variant),
          el('small', {}, millimetres(swap.product.dimensionsMm)),
          el('small', {}, twd(swap.product.priceTwd) + (row ? '（' + (swap.product.priceTwd < row.unitPriceTwd ? '−' : '+') + Math.abs(swap.product.priceTwd - row.unitPriceTwd).toLocaleString('zh-TW') + '）' : '')))
      : el('button', {type:'button', class:'tier-card', disabled:'', 'aria-label':label + '：' + none},
          el('span', {class:'tier-img product-picture'}, el('span', {class:'no-product-picture'}, '—')),
          el('b', {}, label), el('small', {}, catalogueNote || none));
    const currentCard = el('button', {type:'button', class:'tier-card', 'aria-pressed':'true', 'aria-label':'現在這款：' + (row?.name ?? itemName)},
      el('span', {class:'tier-img product-picture'}, picture(row?.productId, row?.name)),
      el('b', {}, '現在這款'), el('small', {}, row ? row.name + '・' + row.variant : itemName + '・示意款'),
      row && el('small', {}, millimetres(row.dimensionsMm)), el('small', {}, row ? twd(row.unitPriceTwd) : '—'));
    const materialRows = isLiving
      ? [
          ['淺橡木地板', (space ? floorAreaPing(spaceSize(space)) : roomArea(0)) + ' 坪', '[型號]'],
          ['橡木牆板', '[面積]', '[板材]'],
          ['橡木懸浮櫃', '2.6 米', '[板材]'],
          ['嵌燈', '8 盞', '[型號]'],
        ]
      : [
          [featuredItem(), '1 件', '[型號]'],
          ['淺橡木地板', roomArea() + ' 坪', '[型號]'],
          ['暖白牆面', '全室', '[型號]'],
          ['嵌燈', '4 盞', '[型號]'],
        ];
    // Said while this is still the latest change of this home.
    const note = materialsNote.project === projectId && materialsNote.version === draft.layoutVersion ? materialsNote.text : '';
    return workspaceGrid(
      preview({
        topPill:'點任何家具或材質，看它是哪一款',
        hotspots:isLiving, showQuote:true, activeSpot:draft.libItem,
        onSpot: key => { draft.libItem = key; render(false); },
      }),
      workPanel({
        page:'materials', addon:true, back:draft.materialsReturn === 'edit' ? 'edit' : 'project',
        // The pieces here are samples and trial products, so the title says so instead of the board's 「是真的買得到的」.
        titleText:isLiving ? activeItem.label + '的規格示例' : name + '用到的', headerRight:projectSpacePicker(),
        body:[
          // The dots on the picture exist only on the reference photo, and on a phone its controls cover the sofa's dot:
          // the pieces can also be picked here.
          isLiving && (phone() || draft.view !== '實景') && el('div', {class:'segmented', role:'group', 'aria-label':'選擇客廳家具'},
            livingFurniture.map(f => button(f.label, refresh(() => { draft.libItem = f.key; }), draft.libItem === f.key, 'seg-btn'))),
          gone && el('div', {class:'product-spotlight no-piece', role:'status'},
            el('div', {class:'spot-meta'}, el('b', {}, '房內沒有' + activeItem.label),
              el('small', {}, '這件家具已在編輯頁拿掉。放回之後，這裡才有它的規格和可以換的款。'))),
          !gone && el('div', {class:'product-spotlight'},
            el('span', {class:'spot-img product-picture'}, isLiving ? picture(row?.productId, row?.name) : el('span', {class:'no-product-picture'}, '示意款・沒有商品圖')),
            el('div', {class:'spot-meta'},
              el('b', {}, (row ? '[品牌]・' + row.variant : '[品牌・型號]') + ' ' + (row?.name ?? itemName)),
              el('small', {}, row ? centimetres(row.dimensionsMm) : isLiving ? (activeItem.size + '・' + activeItem.materialSpec) : roomItemSpecs[draft.room]),
              el('small', {}, '交期 [天數]・庫存 [狀態]'),
              el('span', {class:'spot-price'}, row ? twd(row.unitPriceTwd) : 'NT$ [價格]'))),
          // Samples, trial products and the quote are demonstrations: the page says so and never offers them for sale.
          !gone && favoriteButton({id:row ? 'product:' + row.productId : 'sample:' + (isLiving ? activeItem.key + ':' : draft.room + ':') + (row?.name ?? itemName),
            name:row?.name ?? itemName, detail:row ? row.variant + '・' + twd(row.unitPriceTwd) : '示意款',
            picture:isLiving && row?.productId ? cataloguePicture(row.productId) : null, project:projectId}),
          !gone && el('small', {class:'muted sample-note'}, row ? '試用商品與示意價格，不是可購買的商品。報價也是示意。' : '樣品資料，不是可購買的商品。報價是示意。'),
          gone ? null : isLiving
            ? [
                el('b', {class:'panel-subtitle'}, '換一款'),
                el('div', {class:'tier-grid', role:'group', 'aria-label':'換一款'}, optionCard(options[0]), currentCard, optionCard(options[1])),
                el('small', {class:'muted'}, '只列出放得進這個房間的試用商品；換了之後，成品、編輯、施工圖和報價用的是同一件。'),
                catalogueNote && !furnitureCatalogPending.has(piece?.key) && !furnitureCatalogCache.has(piece?.key)
                  && button('重新載入商品', () => loadFurnitureCatalog(piece.key, true), null, 'pill-btn'),
                note && el('small', {role:'status', class:'materials-note'}, note),
                // The quote sits on the reference photo; in the other views it is said here.
                draft.view !== '實景' && el('p', {class:'muted materials-quote'}, '目前' + name + '初步報價（示意）：', el('strong', {}, estimate())),
              ]
            : actions(button('換一款：' + roomOptions[draft.room][changedRoom() ? 0 : 1], refresh(() => {
                if (changedRoom()) draft.changedRooms.delete(draft.room);
                else draft.changedRooms.add(draft.room);
                draft.layoutVersion++;
              }), changedRoom())),
          el('b', {class:'panel-subtitle'}, name + '用到的・同一份資料建 3D、算報價、列施工清單'),
          el('div', {class:'spec-table'}, materialRows.map(([n, qty, spec]) =>
            el('div', {class:'spec-row'}, el('b', {}, n), el('span', {}, qty), el('span', {}, spec)))),
        ],
        footer:[
          link(space ? '看本案空間清單' : '看整戶清單', 'whole', 'button secondary'),
          draft.materialsReturn === 'edit' ? link('換好了，回編輯', 'edit', 'button primary') : link('換好了，更新報價', 'result', 'button primary'),
        ],
      }));
  },

  compare: () => {
    const room = activeRoomName();
    if (activeSpace()?.room === null) {
      return workspaceGrid(projectReviewPlan({topPill:room + '・本案平面'}),
        workPanel({page:'compare', addon:true, titleText:'往下捲，家一步一步長出來',
          headerRight:projectSpacePicker(),
          body:[liangBubble(room + '目前沒有施工階段參考照。')],
          footer:[link('回你的家', 'project', 'button secondary')]}));
    }
    const stageIdx = draft.comparisonStage;
    const stagePhoto = index => draft.room === 0 && index === stages.length - 1
      ? './imagery/hq-living-lighting.jpg'
      : roomScene(draft.room, index, draft.appliedLayout);
    const stageLabel = index => index === stages.length - 1 ? '完成' : stages[index];
    const cmp = compareWidget(
      stagePhoto(0),
      stagePhoto(stageIdx),
      stageLabel(stageIdx),
      draft.compareSplit,
      val => { draft.compareSplit = val; },
    );
    const steps = stages.map((name, i) =>
      el('button', {type:'button', class:'stage-step-btn', 'aria-pressed':String(i === stageIdx), onclick:() => show(i)},
        el('span', {class:'stage-step-num'}, String(i + 1)),
        el('span', {style:'display:flex;flex-direction:column;line-height:1.4'}, el('b', {}, name), el('small', {}, (draft.room === 0 ? stageNotes : genericStageNotes)[i]))));
    // One step at a time on the same picture frame: only the finished side changes, the camera never does.
    const show = index => {
      if (index === draft.comparisonStage) return;
      draft.comparisonStage = index;
      steps.forEach((step, i) => step.setAttribute('aria-pressed', String(i === index)));
      cmp.setAfter(stagePhoto(index), stageLabel(index));
    };
    const page = workspaceGrid(
      cmp.stage,
      workPanel({
        page:'compare', addon:true, titleText:'往下捲，家一步一步長出來',
        headerRight:projectSpacePicker(), body:[
          liangBubble('同一個鏡位、同一道日光。拉中間的把手，或往下捲。'),
          el('ol', {class:'stage-steps', role:'group', 'aria-label':'施工階段'}, steps.map(step => el('li', {}, step))),
        ],
        footer:[
          link('回你的家', 'project', 'button secondary'),
          // v120 F2: lands on the result with its quote open, not just on the result.
          el('a', {href:href('result') + '&view=orbit&quote=1', class:'button primary'}, '看初步報價'),
        ],
      }));
    // Scrolling down walks through the five steps in order.
    // Where the page itself scrolls (a phone), the scroll position picks the step. Where it does not (a desktop window),
    // the wheel does: one step per turn, at most one every 350 ms so a trackpad swipe does not race through them,
    // and after the last step it starts again from the bare room.
    const pageRange = () => document.scrollingElement.scrollHeight - document.scrollingElement.clientHeight;
    let travelled = 0, stepped = 0;
    page.addEventListener('wheel', event => {
      if (pageRange() > 24) return;
      if (event.timeStamp - stepped < 350) { travelled = 0; return; }
      travelled += event.deltaY;
      if (Math.abs(travelled) < 60) return;
      const down = travelled > 0;
      travelled = 0;
      stepped = event.timeStamp;
      show(down ? (draft.comparisonStage + 1) % stages.length : Math.max(0, draft.comparisonStage - 1));
    }, {passive:true});
    const onScroll = () => {
      if (!page.isConnected) return document.removeEventListener('scroll', onScroll);
      if (pageRange() > 24) show(Math.round(document.scrollingElement.scrollTop / pageRange() * (stages.length - 1)));
    };
    document.addEventListener('scroll', onScroll, {passive:true});
    return page;
  },

  unlock: () => draft.spaces ? focusedUnlockPage(false) : pricingPage(),

  unlocked: () => {
    // The separate "opened" page is gone (C2): an opened home goes straight to its editor.
    if (draft.unlocked) { location.replace(href('edit')); return el('section', {}); }
    if (draft.spaces) return focusedUnlockPage(true);
    const sheets = drawingSheets();
    return workspaceGrid(
      el('div', {class:'cad-stage'},
        cadFrame(sheets[0], {sharpen:true, stamp:'已升級'}),
        el('span', {class:'unlock-lock-dissolve', 'aria-hidden':'true'}, IC.lock(32)),
        el('span', {class:'unlock-ring', 'aria-hidden':'true'}),
        el('span', {class:'unlock-badge-top'}, IC.check(), '已解鎖')),
      workPanel({
        page:'unlocked', eyebrowText:(draft.previewTier ?? '進階') + '方案試玩', titleText:'升級完成。現在可以把它變成你的。',
        body:[
          el('ol', {class:'feature-list anim-unlock'},
            el('li', {}, el('span', {class:'feature-ic ink'}, IC.pen()),
              el('span', {}, el('b', {style:'display:block;font-size:16px'}, '編輯你的家'), el('small', {}, '從這裡開始')),
              pill('已開啟', 'red')),
            el('li', {}, el('span', {class:'feature-ic ink'}, IC.folder()),
              el('span', {}, el('b', {style:'display:block;font-size:16px'}, '示意施工圖 ' + sheets.length + ' 張'), el('small', {}, '示意配置，待現場丈量與設計師覆核')),
              pill('已開啟', 'red'))),
          el('div', {class:'addon-chips anim-unlock'},
            el('span', {class:'addon-chip'}, IC.shield(), '法規細評'),
            el('span', {class:'addon-chip'}, IC.compass(), '風水評估'),
            el('span', {class:'addon-chip'}, IC.help(), '生活測驗')),
          el('small', {}, '這三樣是加值，想看的時候從「這個家」進去。'),
        ],
        footer:[
          link('回這個家', 'project', 'button secondary'),
          link('開始編輯', 'edit', 'button primary'),
        ],
      }));
  },

  edit: editPage,
  own: ownPage,

  quiz: () => {
    const step = draft.quizStep;
    const [prompt, ...choices] = questions[step];
    const answered = draft.quizAnswers[step] != null;
    const info = quizRoomMap[step];
    return workspaceGrid(
      projectReviewPlan({topPill:'生活測驗・第 ' + (step + 1) + ' 關／5・這一題跟' + info.hint + '有關', highlightRoom:info.room, marks:draft.changes, whole:true}),
      workPanel({
        page:'quiz', addon:true, eyebrowText:'03 生活測驗',
        body:[
          el('ol', {class:'quiz-circles', 'aria-label':'測驗進度'}, quizStages.map((name, i) => {
            const done = draft.quizAnswers[i] != null && i !== step;
            return el('li', {...(i === step ? {'aria-current':'step'} : {}), ...(done ? {'data-done':'true'} : {})},
              el('span', {class:'dot'}, done ? '✓' : String(i + 1)), name);
          })),
          // v120 F6m: on a phone the step reads as one line above the question (the circles are for wide screens).
          el('span', {class:'quiz-eyebrow'}, '生活測驗・第 ' + (step + 1) + ' 關 / 5'),
          el('h1', {id:'layout-question', tabindex:'-1'}, prompt),
          el('div', {class:'quiz-choices', role:'group', 'aria-label':prompt}, choices.map(([name, note], i) =>
            el('button', {type:'button', class:'quiz-radio-btn choice-card', 'aria-pressed':String(draft.quizAnswers[step] === i),
              onclick:refresh(() => { draft.quizAnswers[step] = i; })},
              el('span', {class:'quiz-radio-dot', 'aria-hidden':'true'}),
              el('span', {style:'display:flex;flex-direction:column;line-height:1.4'}, el('strong', {}, name), el('small', {}, note))))),
          liangBubble(answered
            ? '記下來了。測驗只問你怎麼生活，不會動格局；五關答完再一起交給精修。'
            : '測驗只問你怎麼生活，不會動格局。'),
        ],
        footer:[
          step > 0 && button('上一關', () => changeQuizStep(-1), null, 'secondary'),
          step < 4
            ? el('button', {type:'button', class:'primary', ...(answered ? {} : {disabled:''}), onclick:() => changeQuizStep(1)}, '下一關：' + quizStages[step + 1])
            : answered ? link('看測驗結果', 'profile', 'button primary')
              : el('button', {type:'button', class:'primary', disabled:''}, '看測驗結果'),
        ],
      }));
  },

  profile: profilePage,

  compliance: () => {
    const findings = complianceFindings();
    const pins = findings.filter(item => item.pin).slice(0, 3).map((item, idx) => [item.pin[0], item.pin[1], String(idx + 1),
      item.status === '沒問題' ? 'green' : item.status === '待補資料' ? 'linen' : 'red']);
    const openN = openFindings(findings, 'c:');
    const missN = findings.filter(i => ['待補資料', '待覆核'].includes(i.status)).length;
    const okN = findings.filter(i => i.status === '沒問題').length;
    const groups = [['open', '要處理', openN], ['missing', '待補', missN], ['ok', '沒問題', okN]];
    const shown = draft.regFilter = reviewGroup(groups, draft.regFilter, findings, 'c:');
    return workspaceGrid(
      projectReviewPlan({topPill:'檢核對象：目前的設計（第 ' + draft.layoutVersion + ' 版）', pins, marks:draft.changes}),
      workPanel({
        page:'compliance', addon:true, back:'edit', titleText:'逐條檢核，附來源',
        body:[
          el('div', {class:'panel-note'}, IC.shield(), '法規只檢查目前的設計、不改格局。採納的建議會交回編輯。'),
          el('div', {class:'segmented', role:'group', 'aria-label':'法規篩選'}, groups.map(([k, t, n]) =>
            button(t + ' ' + n, refresh(() => { draft.regFilter = k; }), shown === k, 'seg-btn'))),
          el('small', {role:'status'}, findingCounts(findings, 'c:')),
          ...findingList(findings, 'c:', shown),
          el('small', {}, '提醒，不是合格判定。以上皆為示意結果，交付前由專業人員複核。'),
        ],
        footer:[link('回你的家', 'edit', 'button secondary'), link('回編輯', 'edit', 'button primary')],
      }));
  },

  feng: () => {
    const findings = fengFindings();
    const pins = draft.fengOn
      ? findings.map((item, idx) => Array.isArray(item.pin) && [item.pin[0], item.pin[1], String(idx + 1),
        item.status === '沒問題' ? 'green' : item.status === '要處理' && !draft.dismissed.has('f:' + item.id) ? 'red' : 'linen'])
        .filter(Boolean).slice(0, 3)
      : [];
    const openN = openFindings(findings, 'f:');
    const okN = findings.filter(i => i.status === '沒問題').length;
    const missN = findings.filter(i => ['待補資料', '待覆核'].includes(i.status)).length;
    const groups = [['open', '要處理', openN], ['ok', '沒問題', okN], ['missing', activeSpace() ? '待補／覆核' : '待補', missN]];
    const shown = draft.fengFilter = reviewGroup(groups, draft.fengFilter, findings, 'f:');
    return workspaceGrid(
      projectReviewPlan({topPill:'檢核對象：目前的設計（第 ' + draft.layoutVersion + ' 版）', pins, marks:draft.changes, whole:true,
        // Single spaces: number each finding on the room plan, red while it still needs handling.
        notes:draft.fengOn ? findings.map((item, index) => item.pin && !Array.isArray(item.pin) && {...item.pin, n:index + 1,
          ok:item.status !== '要處理' || draft.dismissed.has('f:' + item.id)}).filter(Boolean) : []}),
      workPanel({
        page:'feng', addon:true, back:'edit', titleText:'逐項檢查與建議',
        headerRight: el('label', {class:'feng-toggle-label'},
          el('input', {type:'checkbox', ...(draft.fengOn ? {checked:''} : {}), onchange:() => { draft.fengOn = !draft.fengOn; render(false); }}),
          '納入風水'),
        body:[
          el('div', {class:'panel-note'}, IC.compass(), '檢核對象：目前的設計（第 ' + draft.layoutVersion + ' 版）。只檢查，不改格局；採納的建議會交回編輯。'),
          draft.fengOn && el('div', {class:'segmented', role:'group', 'aria-label':'風水篩選'}, groups.map(([k, t, n]) =>
            button(t + ' ' + n, refresh(() => { draft.fengFilter = k; }), shown === k, 'seg-btn'))),
          // The counts repeat the filter (hidden on a phone, as on the board) unless they say more (不處理／待覆核); 已略過 stays.
          el('small', {role:'status', class:draft.fengOn && !/不處理|待覆核/.test(findingCounts(findings, 'f:')) ? 'feng-counts' : null},
            draft.fengOn ? findingCounts(findings, 'f:') : '已略過風水，這一版不檢查。'),
          ...(draft.fengOn ? findingList(findings, 'f:', shown) : []),
          el('small', {}, '風水是傳統習俗的參考，不是安全或法規判定。採納後會出新的一版，法規會重查。'),
        ],
        footer:[link('回你的家', 'edit', 'button secondary'), link('回編輯', 'edit', 'button primary')],
      }));
  },

  drawings: () => {
    // The plain word for where each sheet really is (drawings.js gives every sheet its state). No designer has looked
    // at a demo sheet, so none says 設計師看過了 until a sheet carries that state.
    const sheetStatus = sheet => /現場丈量/.test(sheet.status) ? '等現場量' : /待覆核|初稿/.test(sheet.status) ? '檢查中' : '設計師看過了';
    const roomName = activeRoomName();
    const sheets = drawingSheets();
    const selected = sheets.find(sheet => sheet.no === draft.drawing) ?? sheets[0];
    const types = [...new Set(sheets.map(sheet => sheet.type))];
    const activeTab = types.includes(draft.drawingTab) || draft.drawingTab === '估價明細' ? draft.drawingTab : selected.type;
    const showQuote = activeTab === '估價明細';
    const current = sheets.filter(sheet => sheet.type === (showQuote ? selected.type : activeTab));
    const compList = complianceFindings();
    const openComp = openFindings(compList, 'c:');
    const missingComp = compList.filter(i => i.status === '待補資料').length;
    const reviewComp = compList.filter(i => i.status === '待覆核').length;
    const compText = openComp + ' 項要處理' + (missingComp ? '・' + missingComp + ' 項待補' : reviewComp ? '・' + reviewComp + ' 項待確認' : '');
    const spaces = draft.spaces?.filter(space => space.name);
    const singleRoom = spaces?.length === 1;
    const costScope = spaces ? (singleRoom ? roomName : '本案已估價空間') : '整戶';
    const costs = singleRoom ? quotedRoomCosts(spaces[0]) : projectCostItems();
    const ownedCount = roomEdits(spaces ? activeSpace() : null).own.length;

    // v120 E6: a home of several rooms opens on the whole home (the example's plan, or this project's rooms as a
    // schematic); the sheets of the room picked below follow.
    // The example's eight rooms by their own areas; a project's rooms by their sizes.
    const wholeRooms = spaces ?? rooms.map((name, index) => { const side = Math.sqrt(roomArea(index) * 3.3058); return {id:'example-' + index, name, w:side, d:side}; });
    const drawnHome = spaces?.length > 1 || !spaces
      ? reviewHomePlan(wholeRooms, {current:spaces ? activeSpace().id : 'example-' + draft.room}) : null;
    const wholeDrawing = drawnHome && svg(drawnHome.markup);
    wholeDrawing?.removeAttribute('aria-hidden');
    wholeDrawing?.setAttribute('role', 'img');
    if (wholeDrawing) wholeDrawing.setAttribute('aria-label', drawnHome.label);
    const wholeFigure = wholeDrawing && el('figure', {class:'cad-whole'}, wholeDrawing,
      el('figcaption', {},
        drawnHome.description && el('small', {class:'whole-review-note'}, drawnHome.description),
        el('span', {class:'cad-whole-stamp'}, '先畫好・等設計師檢查')));
    const leftStage = el('div', {class:'cad-stage'},
      wholeFigure,
      el('div', {class:'cad-tabs', role:'tablist', 'aria-label':'圖別'},
        ...types.map(type => button(type + ' ' + sheets.filter(s => s.type === type).length + ' 張',
          refresh(() => { draft.drawingTab = type; draft.drawing = sheets.find(s => s.type === type).no; }),
          activeTab === type, 'pill-btn')),
        button('估價明細', refresh(() => { draft.drawingTab = '估價明細'; }), showQuote, 'pill-btn')),
      showQuote
        ? el('div', {class:'cad-sheet-wrap', style:'display:flex;flex-direction:column;gap:10px;border:0;border-radius:16px'},
            el('h2', {}, costScope + '估價明細（示意）'),
            el('small', {}, '以下為各工項示意區間，實際單價與工法於現場丈量後由施工團隊確認。'),
            el('ul', {class:'rows'}, costs.map(({name, values}) => el('li', {}, el('span', {}, name), el('strong', {}, price(values))))),
            el('div', {class:'whole-total-box'}, el('small', {}, costScope + '初步報價・示意金額'), el('strong', {}, estimateRange(costs))))
        : cadFrame(selected, {stamp:'先畫好・等設計師檢查'}));

    return workspaceGrid(leftStage, workPanel({
      page:'drawings', extraClass:'drawing-controls', eyebrowText:'03 示意施工圖', titleText:roomName + '示意施工圖', headerRight:projectSpacePicker(),
      body:[
        el('ol', {class:'review-bars review-stages', 'aria-label':'圖面進度'},
          ['先畫好', '設計師檢查', '現場丈量', '完成'].map((name, i) =>
            el('li', i === 0 ? {'aria-current':'step'} : {}, el('span', {class:'seg'}), name))),
        liangBubble('這 ', el('span', {class:'text-unit'}, sheets.length + ' 張示意圖'), '用來示範交接。平面與等角', el('span', {class:'text-unit'}, '共用尺寸'), '和配置。另加、自備的家具以清單為準，現場仍須丈量，並由設計師檢查。'),
        // Every sheet of this home, by its own name and state; the one shown on the left is marked.
        el('ul', {class:'sheet-rows', 'aria-label':'圖面清單・共 ' + sheets.length + ' 張'}, sheets.map(sheet => el('li', {'data-type':sheet.type},
          el('button', {type:'button', class:'sheet-row-btn', 'aria-pressed':String(!showQuote && sheet.no === selected.no),
            onclick:refresh(() => { draft.drawing = sheet.no; draft.drawingTab = sheet.type; })},
            el('b', {}, sheet.title),
            pill(sheetStatus(sheet), 'linen'))))),
        el('a', {href:href('compliance'), class:'reg-callout'},
          el('b', {}, '消防與裝修法規'), el('span', {}, compText), el('u', {}, '看細節')),
        el('ul', {class:'rows'}, [
          [roomName + '初步報價（示意）', estimate()],
          ...(!singleRoom ? [[costScope + '初步報價（示意）', estimateRange(costs)]] : []),
          ...(ownedCount ? [['屋主自備家具', ownedCount + ' 件・不計入報價']] : []),
        ].map(([k, v]) => el('li', {}, el('span', {}, k), el('strong', {}, v)))),
        link('回編輯', 'edit', 'text-link'),
      ],
      footer:[
        button('下載 PDF', () => window.print(), null, 'button secondary'),
        link('交給團隊做出來', 'team', 'button primary'),
      ],
    }));
  },

  team: () => {
    if (lastPage !== 'team') teamNote = '';
    const locked = draft.sent;
    const shownTeams = locked ? new Set(draft.sentTeams) : draft.teams;
    const spaces = namedProjectSpaces();
    const drawingCount = handoverDrawingCount(spaces);
    const size = referenceRoom();
    const look = roomLook();
    const visiblePieces = roomLayout(size).layout;
    const products = (size.edits?.curatedItems ?? []).filter(item => {
      const piece = visiblePieces[item.slotId];
      return piece?.productId === item.productId && !piece.hidden && item.name;
    });
    const model = el('div', {class:'h-media reference-stage model', role:'group', 'aria-label':activeRoomName() + '・3D 成品'},
      el('img', {alt:activeRoomName() + '平面預覽', src:'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(roomReferencePlan(size, look))}));
    const viewer = modelControls(model, size, look);
    viewer.restart();
    const planPreviews = () => spaces
      ? spaces.map(space => projectPlanPreview(space))
      : [planDiagram(draft, draft.appliedLayout)];
    const labeledPlans = () => spaces
      ? spaces.map(space => el('figure', {}, el('figcaption', {}, space.name), projectPlanPreview(space)))
      : planPreviews();
    const handoverLeft = el('div', {class:'handover-stage', 'data-project':projectId},
      el('button', {type:'button', class:'handover-summary',
        'aria-expanded':screen.querySelector('.handover-stage[data-project="' + CSS.escape(projectId) + '"] .handover-summary')?.getAttribute('aria-expanded') ?? 'false',
        'aria-controls':'handover-grid',
        onclick:event => {
          const toggle = event.currentTarget;
          toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'));
        }},
        el('strong', {}, '整份資料預覽：3D、施工圖 ' + drawingCount + ' 張、報價清單')),
      // v120 E7m: on a phone the finished room is the picture under the 整份資料 label.
      el('img', {class:'handover-hero', alt:activeRoomName() + '完成示意', src:draft.room === 0 && !spaces ? './imagery/hq-living-lighting.jpg'
        : roomScene(draft.room, stages.length - 1, draft.appliedLayout)}),
      el('div', {class:'stack', style:'gap:4px'},
        el('span', {class:'eyebrow'}, '整份資料'),
        el('h2', {}, '團隊一打開就看得懂你要什麼，', el('br'), '不用從頭再講一次。')),
      el('div', {id:'handover-grid', class:'handover-grid'},
        el('div', {class:'handover-card'},
          model,
          el('div', {class:'h-body'}, el('b', {}, '本案 3D 成品'),
            el('span', {}, activeRoomName() + '・' + roomStyleLabel(activeSpace()) + '・' + (spaces?.length ?? rooms.length) + ' 個空間'),
            products.length > 0 && el('ul', {class:'handover-products', 'aria-label':'畫面上的試用商品'},
              products.map(item => el('li', {}, [item.name, item.variant].filter(Boolean).join('・')))),
            viewer.controls, el('a', {href:href('result') + '&view=orbit', class:'text-link'}, '看本案成品'))),
        el('div', {class:'handover-card'},
          el('div', {class:'h-media plan-mini'}, el('div', {class:'handover-plans'}, planPreviews())),
          el('div', {class:'h-body'}, el('b', {}, '施工圖 ' + drawingCount + ' 張（示意初稿）'), el('span', {}, '平面・立面・水電'),
            button('放大平面配置', () => openHandoverPreview('平面配置', labeledPlans()), null, 'text-link'))),
        el('div', {class:'handover-card'},
          el('div', {class:'h-body'}, el('b', {}, '報價與施工清單'), el('span', {}, (spaces ? projectCostItems().length : 13) + ' 類工項、材料與家具型號、數量'))),
        el('div', {class:'handover-card'},
          el('div', {class:'h-body'}, el('b', {}, '空間條件與法規'), el('span', {}, '尺寸、屋況、待補項目、要辦的許可')))));

    return workspaceGrid(handoverLeft, workPanel({
      page:'team', eyebrowText:'03 交給團隊', titleText:'找人把它做出來',
      body:[
        el('div', {class:'segmented', role:'group', 'aria-label':'合作方式'},
          ['設計師＋工班', '只找統包工班'].map(name => button(name, refresh(() => { draft.teamType = name; }), draft.teamType === name, 'seg-btn'))),
        liangBubble(locked
          ? '已保留本次示意送件名單。若要改選團隊，請先按下方「重設示意送件」。'
          : '選 1–3 組，再建立送件紀錄。這是試玩，資料留在本頁。'),
        el('div', {class:'team-list', role:'group', 'aria-label':'團隊'}, teams.map(([name, note], i) => {
          const picked = shownTeams.has(i);
          return el('button', {type:'button', class:'team-card', 'aria-pressed':String(picked), ...(locked ? {disabled:''} : {}),
            onclick:refresh(() => {
              if (locked) return;
              teamNote = '';
              if (draft.teams.has(i)) draft.teams.delete(i);
              else if (draft.teams.size < 3) draft.teams.add(i);
              else teamNote = '最多選 3 組。要換的話，先取消一組。';   // a fourth one is not selected
            })},
            el('span', {class:'team-avatar', 'aria-hidden':'true'}, '照片'),
            el('span', {class:'team-meta'}, el('strong', {}, name), el('span', {}, note), el('small', {}, '服務區域・開工時間待確認')),
            el('span', {class:'team-check', 'aria-hidden':'true'}, picked ? '✓' : ''));
        })),
        el('ol', {class:'step-strip', 'aria-label':'接下來'},
          ['1 送整份資料', '2 現場丈量', '3 正式報價', '4 簽約開工'].map((t, i) =>
            el('li', i === Number(draft.sent) ? {'aria-current':'step'} : {}, t))),
      ],
      footer:[
        el('b', {role:'status', style:'white-space:nowrap;font-size:14px'}, '已選 ' + shownTeams.size + '／3 組'),
        teamNote && el('small', {class:'team-limit', role:'alert'}, teamNote),
        ...(draft.sent
          ? [link('看送出紀錄', 'sent', 'button primary'),
             button('重設示意送件', refresh(() => { draft.sent = false; draft.sentTeams = []; draft.sentSnapshot = null; draft.slotPicked = ''; }), null, 'secondary')]
          : [el('button', {type:'button', class:'primary', ...(draft.teams.size ? {} : {disabled:''}), onclick:() => {
              draft.sentTeams = [...draft.teams].sort();
              draft.sentSnapshot = {
                teams: [...draft.sentTeams], room: activeRoomName(), estimate: estimate(),
                style: roomStyleLabel(activeSpace()), drawingCount,
                wholeEstimate: estimateRange(projectCostItems()),
                layoutVersion: draft.layoutVersion, photo: projectPhoto(),
              };
              draft.sent = true;
              go('sent');
            }}, '送出整份資料，約現場丈量')]),
      ],
    }));
  },

  sent: () => {
    const snap = draft.sent ? draft.sentSnapshot : null;
    if (!snap) {
      return workspaceGrid(
        el('div', {class:'media'},
          el('img', {src:projectPhoto(), alt:'目前設計示意'}),
          el('div', {class:'stage-pill'}, '目前設計（第 ' + draft.layoutVersion + ' 版）・尚未送出整份資料')),
        workPanel({
          page:'sent', eyebrowText:'03 交給團隊', titleText:'尚未送出整份資料',
          body:[
            liangBubble('目前沒有送出紀錄（尚未送出或已重設示意送件）。請回到「交給團隊」勾選要聯絡你的團隊並按送出，這裡才會保留該版本的送件快照。'),
          ],
          footer:[link('回這個家', 'project', 'button secondary'), link('去選團隊', 'team', 'button primary')],
        }));
    }
    const names = snap.teams.map(index => teams[index][0]).join('、');
    const sentVer = snap.layoutVersion;
    const drifted = draft.layoutVersion !== sentVer;
    const steps = [
      ['整份資料已送出（示意）', names + '・第 ' + sentVer + ' 版・施工圖 ' + snap.drawingCount + ' 張。', '已完成'],
      ['團隊回覆丈量時段', '回覆時間待確認；正式上線後會用 LINE 通知你（示意，這次不會傳訊息）', '下一步'],
      ['現場丈量', '依現場尺寸更新圖面', '待處理'],
      ['正式報價與簽約', '由你和團隊直接談', '待處理'],
    ];
    return workspaceGrid(
      el('div', {class:'media sent-preview'},
        el('img', {src:snap.photo, alt:'送件當時的風格參考照'}),
        el('div', {class:'stage-pill'}, '你家・' + snap.room + '・第 ' + sentVer + ' 版'),
        el('div', {class:'stage-quote'},
          el('small', {}, '送出當下（第 ' + sentVer + ' 版）・' + snap.room + '初步報價'),
          el('strong', {}, snap.estimate))),
      workPanel({
        page:'sent', eyebrowText:'03 交給團隊', titleText:'送出了。接下來等團隊回覆。',
        body:[
          el('small', {}, '示意送件・沒有發送任何資料'),
          el('ol', {class:'scan-steps', 'aria-label':'接下來'}, steps.map(([name, note, st], i) =>
            el('li', {class:'scan-step', 'data-state':st},
              el('span', {class:'scan-mark', 'aria-hidden':'true'}, i === 0 ? '✓' : String(i + 1)),
              el('span', {}, el('strong', {}, name), el('small', {}, note)),
              i === 0 && pill('已完成', 'green')))),
          drifted && el('div', {class:'panel-note', role:'status'},
            '你之後已編輯到第 ' + draft.layoutVersion + ' 版（目前' + activeRoomName() + '初步報價 ' + estimate() + '）；本頁維持第 ' + sentVer + ' 版送件紀錄，若要交付新版請回團隊頁按「重設示意送件」。'),
          el('small', {}, '正式報價以團隊丈量後為準。'),
        ],
        footer:[
          link('看 LINE 通知長什麼樣', 'notices', 'button secondary'),
          link('回你的家', 'project', 'button primary'),
        ],
      }));
  },

  notices: () => {
    const snap = draft.sent ? draft.sentSnapshot : null;
    const ver = snap ? snap.layoutVersion : draft.layoutVersion;
    const estText = snap?.estimate ?? estimate();
    const drifted = Boolean(snap && draft.layoutVersion !== snap.layoutVersion);
    const openLabel = drifted ? '打開看（目前第 ' + draft.layoutVersion + ' 版）' : '打開看（第 ' + ver + ' 版）';
    const drawLabel = drifted ? '看施工圖（目前第 ' + draft.layoutVersion + ' 版）' : '看施工圖（第 ' + ver + ' 版）';
    const thirdCard = snap
      ? ['團隊回覆時', teams[snap.teams[0]][0] + ' 想約你丈量', '對應第 ' + ver + ' 版整份資料，提了兩個現場丈量時段。（最多只會有 3 組團隊聯絡你）', '選時段', 'slot']
      : ['團隊回覆時', '送出後團隊會從這裡約丈量', '目前尚未送出整份資料；送出後，你選的團隊會在此提現場丈量時段。', '去選團隊', 'team'];
    const notes = [
      ['生成完成時', '範例設計預覽已就緒', '第 ' + ver + ' 版・' + (snap?.room ?? activeRoomName()) + '・' + (snap?.style ?? looks[draft.style]) + '，初步報價 ' + estText + '。', openLabel, 'result'],
      ['設計師檢查完成時', '可查看 ' + (snap?.drawingCount ?? handoverDrawingCount()) + ' 張示意施工圖', '這是設計師檢查完成後的通知示意，實際施工前仍需現場丈量。', drawLabel, 'drawings'],
      thirdCard,
    ];
    return el('div', {class:'line-wrap'},
      el('div', {style:'display:flex;align-items:center;justify-content:space-between'},
        el('h1', {style:'font-size:20px'}, 'LINE 通知長這樣'),
        link('回這個家', 'project', 'text-link')),
      drifted && el('div', {class:'panel-note', role:'status'},
        '以下通知對應已送出的第 ' + ver + ' 版（' + estText + '）。你目前已編輯到第 ' + draft.layoutVersion + ' 版（目前' + activeRoomName() + '初步報價 ' + estimate() + '），點下方按鈕會開啟目前最新的第 ' + draft.layoutVersion + ' 版。'),
      el('div', {class:'line-phone'},
        el('header', {class:'line-chat-head'}, brandMark(30), el('b', {}, '居家設計服務'), el('small', {}, 'LINE 官方帳號（示意）')),
        el('ul', {class:'notice-list'}, notes.map(([when, title, body, action, page]) =>
          el('li', {},
            el('span', {class:'notice-time'}, when, ' ', el('small', {}, '（示意）')),
            el('div', {class:'notice-bubble'},
              el('strong', {}, title), el('p', {}, body),
              page === 'slot'
                ? el('div', {class:'slot-row'}, ['本週六 10:00', '本週日 14:00'].map(slot =>
                    button(draft.slotPicked === slot ? '已選：' + slot : '選時段：' + slot, refresh(() => { draft.slotPicked = slot; }), draft.slotPicked === slot)))
                : link(action, page, 'button')))))),
      snap && draft.slotPicked && el('p', {role:'status', style:'font-size:13px;font-weight:600;text-align:center'}, '已選 ' + draft.slotPicked + '。這是示意，不會發送預約。'),
      actions(snap ? link('回送出完成', 'sent', 'button secondary') : link('去選團隊', 'team', 'button secondary'),
        link('回這個家', 'project', 'button primary')));
  },
};

const railSections = {
  project:['project','whole','materials','compare','compliance','feng','quiz','profile'],
  read:['space','read','conditions','camera','scanning'],
  result:['style','brief','generating','result'],
  drawings:['unlock','unlocked','edit','own','drawings','team','sent'],
  notices:['notices'],
};

function updateNavigation(page) {
  // A home's own page belongs to the account side (WP6): no rail and no progress of the first visit.
  const immersed = Boolean(draft.spaces) && page !== 'project' && (scopedPages.includes(page) ||
    ['idea','refine','space','impression','sketching','layout-preview','generating','result','edit','unlock','unlocked','heard','styles','first-draft','gather','size-guess','photo-album','composing'].includes(page));
  document.body.classList.toggle('focused-design', immersed);
  const work = !immersed && !standalone.includes(page) && page !== 'unlock' && page !== 'project';
  document.body.dataset.page = page;
  document.body.classList.toggle('workspace', work);
  rail.hidden = menu.hidden = !work;
  menu.open = false;
  for (const anchor of railLinks) {
    const target = anchor.dataset.rail;
    anchor.href = href(target);
    if (railSections[target]?.includes(page)) anchor.setAttribute('aria-current', 'location');
    else anchor.removeAttribute('aria-current');
  }
  document.querySelector('.site-header > .phase-compact')?.remove();
  if (work) rail.before(phaseNav(page, true));
  document.querySelector('.site-account').replaceChildren(accountMenu());
}

let lastPage;
let lastHash;
let lastProjectId;
let lastOpenedId;
// The own home opened last is remembered past a reload: for this tab first, then for the device (a new tab).
const LAST_HOME_KEY = 'interior-design.last-home.v3';
function lastHomeRemembered() {
  const read = storage => { try { return storage.getItem(LAST_HOME_KEY); } catch { return null; } };
  return [read(sessionStorage), read(localStorage)];
}
function rememberLastHome(id) {
  if (!projects.get(id)?.isNew) return;
  for (const storage of [sessionStorage, localStorage]) try { storage.setItem(LAST_HOME_KEY, id); } catch { /* remembered for this visit only */ }
}
function render(focus = true) {
  refreshResultSaveControl = undefined;
  photoRenderEntry = null;
  photoRenderOpen?.dispose();
  if (photoRenderOpen && (!location.hash.startsWith('#result') || photoRenderOpen.projectId !== projectId)) photoRenderOpen = null;
  stopCompass();
  clearInterval(ticker);
  closeOpenAccountMenu?.();
  closeOpenSpaceEditor?.();
  const currentDraft = projects.get(projectId)?.draft;
  if (entryImageRequest && (entryImageRequest.hash !== location.hash || entryImageRequest.state !== currentDraft
      || entryImageRequest.room !== currentDraft?.spaces?.[currentDraft.activeSpace])) abortSpaceRead();
  scene?.dispose();
  scene = undefined;
  homeScene?.dispose?.();
  homeScene = undefined;
  const [route, query] = location.hash.slice(1).split('?');
  if (route !== 'edit' || !editScene?.container.isConnected && editScene?.api) disposeEditScene();
  const params = new URLSearchParams(query);
  const id = params.get('project');
  if (lastPage === 'composing' && (route !== 'composing' || id !== lastProjectId)) {
    const previous = projects.get(lastProjectId)?.draft;
    const generation = previous && designJobs.get(previous);
    if (generation?.step === 'generate' && generation.status === 'pending') {
      designJobs.delete(previous);
      previous.composeRequested = false;
      generation.controller.abort();
    }
  }
  // A stay on H1 ends as soon as the address means another page or another home, before anything can return early
  // (an address whose draft is not found included). A redraw of the same H1 keeps it.
  if (signupVisit && (route !== 'signup' || (id ?? projectId) !== signupVisit.project)) signupVisit = null;
  if (id && !projects.has(id)) {
    updateNavigation('draft-recovery');
    const retry = () => inBackground(async () => {
      await catchUp(false);
      // The address may have been replaced by the project this draft was saved or imported as.
      const now = new URLSearchParams(location.hash.split('?')[1] ?? '').get('project');
      if (projects.has(now)) { projectId = now; render(false); return; }
      screen.querySelector('[role=alert]')?.focus();
    });
    closeEditorVoice();
    screen.replaceChildren(el('section', {class:'draft-recovery', role:'alert', tabindex:'-1'},
      el('h1', {}, '找不到這個草稿'),
      el('p', {}, '這個案子沒有從本機草稿中載入，所以沒有改開範例。你可以重試載入，或到「我的空間」選擇已保存的案子。'),
      // Older drafts that are readable but not imported yet, and that this address means: the address an earlier build
      // gave the same snapshot ('~s' where it is '~i' now). Offered by name; nothing is opened on a guess.
      ...[...projects.values()].filter(project => project.fromSource && project.id === String(id).replace(/~s([0-9a-z]+)$/, '~i$1'))
        .map(project => el('p', {}, el('a', {href:href(route || 'project', project.id), class:'text-link'}, '開啟待匯入的舊稿「' + project.name + '」'))),
      actions(button('重試載入草稿', retry, null, 'secondary'), link('查看我的空間', 'homes', 'button primary'))));
    screen.querySelector('[role=alert]')?.focus({preventScroll:true});
    lastHash = location.hash;
    return;
  }
  if (projects.has(id)) projectId = id;
  const project = projects.get(projectId);
  draft = project.draft;
  if (openAsV2(project)) saveProjects();
  const requiresBrief = ['impression','sketching','layout-preview'].includes(route);
  const requested = Object.hasOwn(pages, route) && (!requiresBrief || draft.spaces) ? route : 'entry';
  const page = premium.includes(requested) && !draft.unlocked ? 'unlock' : requested;
  // The first picture (B2／B3) and the single-room plan check (B5) are no longer steps of their own. The opening sentence
  // arrives at #sketching: its look comes from the sentence and it goes on to the 3D, or to the conditions page when sizes
  // are missing. Old addresses of these pages open the same project at its new place; nothing saved is cleared.
  if (draft.spaces && ['sketching', 'impression', 'idea'].includes(page)) {
    if (page === 'idea' && !draft.seenSketch) { location.replace(href('refine')); return; }
    if (!draft.seenSketch) {
      const style = draft.impressionStyle ?? recommendedStyles()[0].style;
      draft.impressionStyle = style;
      finishFocusedSketch(style, proposedSpaces(draft.idea));
      draft.seenSketch = true;
    }
    const next = designNextPage();
    location.replace(href(next) + (next === 'result' ? '&view=orbit' : ''));
    return;
  }
  if (draft.spaces && page === 'layout-preview' && !wholePlanCheck()) {
    const next = draft.seen3D ? 'result' : designNextPage();
    location.replace(href(next) + (next === 'result' ? '&view=plan' : ''));
    return;
  }
  if (draft.spaces && draft.seen3D && page === 'generating') {
    location.replace(href('result') + '&view=orbit');
    return;
  }
  const roomParam = params.get('room');
  if (page === 'idea' && lastHash !== location.hash && /^[0-7]$/.test(roomParam ?? '')) setRoom(Number(roomParam));
  const from = params.get('from');
  if (lastHash !== location.hash && ['pricing','unlock'].includes(page)) {
    if (planOrigins.includes(from)) draft.planReturn = from;
    else if (lastProjectId === projectId && planOrigins.includes(lastPage)) draft.planReturn = lastPage;
  }
  const view = params.get('view');
  if (lastHash !== location.hash && page === 'project' && previewViews.includes(view)) draft.hubView = view;
  if (lastHash !== location.hash && page === 'result' && ['orbit', 'plan'].includes(view) && draft.spaces) draft.sceneMode = view;
  if (lastHash !== location.hash && page === 'result' && params.get('quote') === '1') quoteOnArrival = true;
  lastHash = location.hash;
  if (draft.pendingSource && page === 'read') {
    confirmSource();
  }
  if (page === 'scanning' && resumePage(project) !== 'scanning') {
    location.replace(href(project.page));
    return;
  }
  if (page !== 'entry' && page !== 'scanning' && Object.hasOwn(projectProgress, page)) {
    project.page = page;
  }
  // Where 「我的空間」 resumes this home: its 3D or the editor, never a drawing or a review page browsed after them.
  const resumeKind = {result:'result', project:'project', edit:'edit', own:'edit'}[page];
  if (resumeKind && draft.spaces && draft.resumeAt !== resumeKind) draft.resumeAt = resumeKind;
  if (lastPage === 'edit' && page !== 'edit') { draft.editMessage = ''; draft.aiPlan = null; draft.menu = null; reviewAdoption = null; }
  // The furniture list goes back to where it was opened from: the editor, or this home.
  if (page === 'materials' && lastPage && lastPage !== 'materials' && lastProjectId === projectId) draft.materialsReturn = lastPage === 'edit' ? 'edit' : null;
  // Opening a home: another home than before, a reload, or going into a home from 「我的家」 (the same one included).
  // A redraw caused by another tab is not the user opening anything.
  // Only an address that names the home opens it: starting a new home from 「我的家」 does not renew the one shown before.
  if (!syncing && id && id === projectId && (lastOpenedId !== id || lastPage === 'homes') && page !== 'homes') {
    lastOpenedId = id;
    rememberLastHome(id);
    openedHome(id);
  }
  // SPEC G3: a sign-in (存下來／升級／交給團隊 set draft.signedIn) makes the homes on this device the user's own.
  // Asked once per home in this tab: the store decides what is still valid, and an expired home stays unclaimed.
  if (!syncing && project.isNew && draft.signedIn && !project.claimed && !claimAsked.has(projectId)) {
    claimAsked.add(projectId);
    claimHomes();
  }
  if (page !== 'signup' || signupVisit?.project !== projectId) signupVisit = null;
  lastPage = page;
  lastProjectId = projectId;
  updateNavigation(page);
  if (editorVoice && (page !== 'edit' || editorVoice.hash !== location.hash ||
      editorVoice.project !== projectId || editorVoice.state !== draft ||
      editorVoice.space !== spaceIndexOf(activeSpace()))) closeEditorVoice();
  // A redraw of the editor keeps the scene strip where the user scrolled it (short and landscape phones scroll it).
  // Otherwise a tap that selects a piece redraws the strip at its top, and the click that ends the tap lands on
  // whatever is now under the finger, such as 上傳.
  const stageScroll = !focus && page === 'edit' ? screen.querySelector('.focus-room-edit .edit-stage')?.scrollTop : 0;
  const layout = pages[page](projects.has(id));
  if (editorVoice && !layout.querySelector('.edit-voice-trigger')) closeEditorVoice();
  if (editScene && (page !== 'edit' || draft.editMode !== '3d' || !layout.contains(editScene.container))) disposeEditScene();
  if (project.isExample && !standalone.includes(page)) {
    screen.replaceChildren(el('aside', {class:'example-banner'},
      el('span', {}, el('strong', {}, '範例的家 · 示意'), el('small', {}, '固定的八個空間，不是你的專案。')),
      el('a', {href:'#entry'}, '用我的空間開始')), layout);
  } else {
    screen.replaceChildren(layout);
  }
  if (stageScroll) { const stage = screen.querySelector('.focus-room-edit .edit-stage'); if (stage) stage.scrollTop = stageScroll; }
  const opened = page === 'edit' && justOpened?.project === projectId ? openedLayer() : null;
  if (opened) { screen.append(opened); opened.showModal(); }
  else if (page !== 'checkout' || justOpened?.project !== projectId) justOpened = null;
  saveProjects();
  showStorageNotice();
  const section = page === 'homes' ? new URLSearchParams(query).get('section') : null;
  const dashTarget = ['favorites', 'help'].includes(section) ? screen.querySelector('#dash-' + section) : null;
  if (opened) {
    window.scrollTo(0, 0);
    opened.querySelector('button')?.focus({preventScroll:true});
  } else if (dashTarget) {
    dashTarget.focus();
  } else if (focus && page === 'profile') {
    screen.querySelector('#profile-title')?.focus();
  } else if (focus && page === 'edit' && reviewAdoption) {
    const status = screen.querySelector('.edit-review-status');
    status?.scrollIntoView({block:'nearest'});
    status?.focus({preventScroll:true});
  } else if (focus) {
    screen.focus({preventScroll:true});
    window.scrollTo(0, 0);
  }
  // #92: after the page is drawn and back at its top, a targeted visit goes to its finding's heading.
  if (findingTarget) {
    const heading = ['compliance', 'feng'].includes(page) && document.getElementById(reviewHeadingId(findingTarget));
    findingTarget = null;
    if (heading) {
      heading.scrollIntoView({block:'center'});
      heading.focus({preventScroll:true});
    }
  }
}

if (shareLink) {
  location.replace('./fast-route/' + location.hash);
} else {
  // Read-only hook for the end-to-end test: wait until storage is at rest, read what is committed.
  window.draftStore = {idle:async () => { let seen; do { seen = background; await draftStore.idle(); await background; } while (seen !== background); },
    all:() => draftStore.readAll(), read:id => draftStore.read(id), pending:() => draftStore.pending(), tab:TAB_ID,
    unclaimed:() => unclaimedHomes()};
  storeHookReady(window.draftStore);
  // AD-090: ask the browser to keep this site's data (silent where supported; Firefox would ask, so it is skipped).
  requestPersistence(globalThis.navigator).catch(() => {});
  const fromOthers = () => inBackground(async () => { await draftStore.replay(); await refreshFromStore(true); });
  channel?.addEventListener('message', ({data}) => {
    if (data?.from === TAB_ID) return;
    if (data?.photoRender) refreshPhotoRender(data.photoRender);
    else fromOthers();
  });
  window.addEventListener('storage', event => {
    if (event.key === PHOTO_RENDER_CHANGED) {
      refreshPhotoRender(readJson(localStorage, PHOTO_RENDER_CHANGED));
      return;
    }
    if (event.key === null || event.key === CHANGED_KEY || event.key.startsWith(PENDING_PREFIX)) { fromOthers(); return; }
    // A page of an earlier version saved: import the snapshot the event carries, then whatever is there now.
    // The snapshot the event carries and a scan go through the same reader: content, plus the last-opened time the
    // older build keeps for that project. An event that only changes that time is read the same way.
    const carried = event.key === V1_KEY ? sourcesOfV1(event.newValue) : event.key.startsWith(V2_PREFIX) ? sourceOfV2(event.newValue)
      : event.key.startsWith(OPENED_PREFIX) ? [] : null;
    if (carried) inBackground(async () => { await importOlder(carried.map(source => withOpened(localStorage, source))); await importOlder(); await catchUp(true); });
  });
  // A notice can be missed (a sleeping tab, a restored page): check again whenever this tab is looked at.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    inBackground(() => catchUp(true));
    photoRenderOpen?.refresh();
  });
  window.addEventListener('pagehide', saveViews);   // the view only: design changes were written when they were made
  window.addEventListener('pageshow', event => { if (event.persisted) inBackground(() => catchUp(true)); });
  let resolvedFor = addressProject();
  window.addEventListener('hashchange', () => {
    splitNote = ''; importMessage = ''; backend.note = null;
    const id = addressProject();
    if (id !== resolvedFor) { addressNote = ''; addressNoteLink = null; }   // a note belongs to the address it was found for
    render();
    if (id === resolvedFor) return;
    // Another project is addressed in this open tab: resolve that address too, exactly as a cold start would.
    resolvedFor = id;
    if (id) inBackground(async () => {
      const hash = location.hash;
      await resolveWaitingAddress();
      if (addressProject() !== id && location.hash === hash) return;
      if (location.hash !== hash) { resolvedFor = addressProject(); render(false); }   // led to the project it became
      else if (addressNote) showStorageNotice();
    });
  });
  // Another design tab may hold the store open even after this document reloads.
  if (location.hash.split('?')[0] === '#signup' && addressProject()) {
    screen.replaceChildren(el('section', {class:'pricing-shell'},
      el('h1', {}, '正在載入這個設計'),
      el('p', {role:'status'}, '若等候過久，請關閉其他設計分頁後重試。讀取完成後會自動繼續。'),
      button('重新載入再試一次', () => location.reload(), null, 'button secondary')));
  }
  inBackground(() => catchUp(false)).then(() => render(false));
}

matchMedia('(max-width: 720px)').addEventListener('change', () => {
  if (lastPage === 'refine') render(false);
});
