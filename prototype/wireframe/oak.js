import { designContext, designProposal, proposedLook, proposalLabels, styleSwatches } from './fast-route/lib/design-proposal.js';
import * as designProposalLib from './fast-route/lib/design-proposal.js';
import { finishFilter, roomScene, stages } from './room-scenes.js';
import { roomDims, roomNavigationPlan, roomReferencePlan, roomReferenceSection, wireframeDrawingSet } from './fast-route/lib/drawings.js';
import { fitToShape, fixedHomePlan, homeFromLegacy, roomGeometry, signedArea, usableHomePlan } from './fast-route/lib/home-model.js';
import { legacyStatedSizes, statedSizes } from './fast-route/lib/stated-sizes.js';
import { pingFromDims } from './fast-route/lib/context.js';
import { planBounds, wholeHomePlan } from './fast-route/lib/home-plan-svg.js';
import { PLAN_FONT } from './fast-route/lib/plan-font.js';
import { isWholeHomeBrief, wholeHomeFromBrief } from './fast-route/lib/whole-home-brief.js';
import { PLAN_ERRORS, MEDIA, planResponseFromAnalysis, savedPlanRoomSize } from './fast-route/lib/plan.js';
import { ALBUM_MAX, ALBUM_MIN, ALBUM_TYPES, photoDigest, readPlan, readRoomPhotos, readSpaceImage } from './fast-route/lib/plan-client.js';
import { planMismatches, readSummary, sourceImageFrame } from './fast-route/lib/plan-compare.js';
import { factsText, indoorPing, planFacts, planSvg, roomPing, SAMPLE_PLAN_ANALYSIS, sizeRoomsToTotal, swatchSvg, whiteModelSvg } from './fast-route/lib/quick-plan.js';
import { PHOTO_RENDER_LIMIT, createPhotoRenderClient, newProjectKey } from './fast-route/lib/photo-render-client.js';
import { parseHome } from './fast-route/lib/intake.js';
import { designEstimate } from './fast-route/lib/estimate.js';
import { STYLES } from './fast-route/lib/taste.js';
import { STILL_MARKUP, normalizeStillAnnotation } from './fast-route/lib/still-annotation.js';
import { STYLE_CATEGORIES, STYLE_CASES, STYLE_PRESETS, styleCase, stylePreset } from './fast-route/lib/style-cases.js';
import { ROOM_PHOTOS } from './fast-route/lib/room-photos.js';
import { cardSwatches, materialBoard, photoRoomOf, roomPhoto, roomPhotoSrc, STYLE_SPECS, stylePhotoKey, styleWall, wallRoomType } from './fast-route/lib/style-specs.js';
import { LAYOUTS, SINGLE_ROOMS, layoutAnalysis, layoutById, layoutSvg, pingLabel, singleRoom, singleRoomAnalysis } from './fast-route/lib/entry-presets.js';
import { fromFrame, LIMITS, movableObjects, movableRoomFurniture, normAngle, roomLayout, roomSize, setPlacementCatalog } from './fast-route/lib/layout.js';
import { catalogPlacement, isCatalogProduct, replacementAngle } from './fast-route/lib/furniture-catalog.js';
import { curationRequest } from './fast-route/lib/curation.js';
import { heardTags, guessMark } from './fast-route/lib/feel.js';
import { furnitureBounds } from './fast-route/lib/layout.js';
import { hasSpaceRules, homeFindings, orientationFindings, spaceFindings } from './fast-route/lib/fengshui.js';
import { headingFrom, ROUGH_DIRECTIONS, steadyReader } from './fast-route/lib/fengshui/compass.js';
import { planOrientationFindings } from './fast-route/lib/fengshui/plan-findings.js';
import { LayoutMismatchError, planOverlay } from './fast-route/lib/fengshui/plan-overlay.js';
import { aisleWidth, apply as applyEdit, describe as describeEdit, dragValidator, editableItems, emptyRoomState,
  findPiece, nameOf, normalizeRoomState, replacementVerdict, snapSize, validate as validateEdit } from './fast-route/lib/edit-commands.js';
import { ADDABLE, editedLook, FINISHES, installEditFurniture, PIECE_PICTURES, RESIZE, piecePicture, piecesFor } from './fast-route/lib/edit-furniture-catalog.js';
import { addPrices, addedCost, curatedAdjustments, editAdjustments, rugPricing } from './fast-route/lib/room-quote.js';
import { photoFinish, photoFinishFields, photoFinishLook } from './fast-route/lib/photo-finish.js';
import { layoutFindings } from './fast-route/lib/rules.js';
import { changeNote } from './fast-route/lib/summary.js';
import { GENERATIVE_CONVERTER, generateSpace, GenerateError, pruneBrief } from './fast-route/lib/generate-client.js';
import { MAX_BRIEF_ROOMS, ROOM_KINDS as GENERATION_ROOM_KINDS, normalizeDesignStyles } from './fast-route/lib/generative-design.js';
import { generativeDimensionLimits } from './fast-route/lib/generative-home.js';
import { conceptPlanNote, conceptPlanRooms, conceptPlanSvg, wantsWorkspace } from './fast-route/lib/concept-plan.js';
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
import { createTeamDemo, TEAM_DEMO_ROUTES } from './fast-route/lib/team-demo.js';
import { createDraftStore, indexedDbBackend, readSources, sourcesOfV1, sourceOfV2, waitingSourceId, sourceExpired, withOpened, remapMediaRefs, OPENED_PREFIX, PENDING_PREFIX, V1_KEY, V2_PREFIX, MAX_DRAFT_BACKUP_BYTES,
  CONFLICT_SUFFIX, SOURCE_SUFFIX, KEEP_MS, LEGACY_COVER_PREFIXES, canonical as canonicalJson, textHash } from './fast-route/lib/draft-store.js';

import { adaptCatalogDocument } from './fast-route/lib/catalog-adapter.js';
import { placementCatalog, placementKeys, placementReadView } from './fast-route/lib/placements-layout.js';
import { editedChanges, newPlacementPoses, sizeAdjustedNotice, undoChange,
  pickedColourwaysOf, withoutColourways } from './fast-route/lib/editor-v2.js';
import { fitPlacements, reconcilePlacementSizes } from './fast-route/lib/placement-fit.js';
import { convertV1ToV2 } from './fast-route/lib/room-convert.js';
import { placementTarget, restorePlacementSnapshot } from './fast-route/lib/placement-actions.js';
import { createCatalogResolver } from './fast-route/lib/catalog-resolver.js';
import { isSafariStorage, needsBackup, noteBackup, noteDesignChange, readBackup, requestPersistence }
  from './fast-route/lib/backup-reminder.js';
import { HISTORY_CLEARED, checkImportedRoom, convertDraftRooms, expireV1Backup, noteCatalogRevision } from './fast-route/lib/draft-v2.js';
import { catalogCache, loadEditorCatalogue } from './fast-route/lib/catalog-client.js';
import { clearAccessKey, installAccessKey, saveAccessKey, validAccessKey } from './fast-route/lib/access-key.js';
import { applyEditStep, checkEdit, convertFirstEdit, editLabel, recordStep, restoredEdits, snapshotOf, toV2Command, undoStep } from './fast-route/lib/edit-session.js';
import { actions, button, el, picker, pill, proseParts, stack, svg } from './ui/dom.js';
import { brandMark, IC, ic, liangBubble, liangSvg } from './ui/icons.js';
import { planZoom, readableLabels, readablePlan } from './ui/plan-zoom.js';
import { pickableRooms } from './ui/plan-rooms.js';
import { bumpDraft, changeDraft, draft, dropProject, nextProjectNumber, noteProjectNumber, projectCount, projectId, projects, putDraft, putProject,
  selectPiece, setDraft, setProjectId, showProject, startStore } from './app/state/store.js';
import { briefTags, newDraft } from './app/state/new-draft.js';
import { CHANGED_KEY, configurePersist, decodeDraft, draftParts, encodeDraft, lightHistory, projectFromRecord, projectText, readJson, saveViews,
  settleView, TRANSIENT, VIEW_DEFAULT, VIEW_FIELDS, VIEW_SESSION, viewText } from './app/state/persist-local.js';

import { createRoomInputs, newSpaceId, spaceKey, styleColourway } from './fast-route/lib/room-inputs.js';
// Page adapters supply the current store draft; the shared module never imports the page or store.
const draftRoomId = (state = draft) => createRoomInputs(state).draftRoomId();
const onDraft = (space, state = draft) => createRoomInputs(state).onDraft(space);
const colourways = (space, state = draft) => createRoomInputs(state).colourways(space);
const editsTarget = (space, state = draft) => createRoomInputs(state).editsTarget(space);
const keepProductColourways = (target, colours) => createRoomInputs(draft).keepProductColourways(target, colours);
const v2Colourways = (target, style) => createRoomInputs(draft).v2Colourways(target, style);
const mirrorColourways = (state = draft) => createRoomInputs(state).mirrorColourways();
const setColourway = (space, key, changed, state = draft) => createRoomInputs(state).setColourway(space, key, changed);
const pickedColourways = (space, state = draft) => createRoomInputs(state).pickedColourways(space);
const roomEdits = (space = activeSpace(), state = draft) => createRoomInputs(draft).roomEdits(space, state);
const referenceRoom = () => createRoomInputs(draft).referenceRoom(activeSpace() ? undefined : roomCondition());
const focusedRoomGeometry = (space, proposal = space.aiProposal) => createRoomInputs(draft).focusedRoomGeometry(space, proposal);
const editRoom = (space = activeSpace()) => createRoomInputs(draft).editRoom(space, space || activeSpace() ? undefined : roomCondition());
const spaceSize = space => createRoomInputs(draft).spaceSize(space);

const screen = document.querySelector('#screen');
// #217: a static-only host (Cloudflare, wrangler.jsonc) has no /api, and its build marks the page (build-site.sh). The page
// then offers only what runs in the browser: no plan, photo or sentence reading, and 變成 3D opens the basic layout.
const designServiceOff = document.documentElement.dataset.designService === 'off';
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
      // The home's older price step stays (#76): this room is priced by the product (roomCostAdjustments).
      target.edits = applyEdit(target.edits, cmd, room);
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
  // A product has its own price: the older 省一點／好一點 price step of this home no longer counts in this room (see
  // roomCostAdjustments). The step itself stays on the home, so every other room keeps its estimate (#76).
  const apply = () => commit(space, '將' + item.label + '換成' + product.name, 'user', () => {
    (onDraft(space) ? draft : space).edits = withProduct();
  });
  return {placement, isCurrent, verdict, apply};
}
/** The trial product standing in for one piece of a room, as saved with the room (null: the piece is the illustrative one). */
const catalogueRow = (space, slotId) => roomEdits(space || undefined).curatedItems?.find(row => row.slotId === slotId) ?? null;
/** A picture of a trial product, rendered from its own 3D model (scripts/render-catalog-thumbnails.mjs). */
const cataloguePicture = productId => './imagery/catalog/' + productId + '.webp';
/** The products that have such a picture (the same ids that have a model, see loadCatalogModels in scene.js). */
const hasCataloguePicture = productId => /^mock-(sofa|table|chair)-0[1-8]$/.test(productId);
/** #179: the picture of a built-in variant: its trial product's picture, else the one rendered from its own 3D model. */
const variantPicture = (key, variant, index) => variant?.picture ? {src:cataloguePicture(variant.picture)} : {piece:piecePicture(key, index)};
// #179: the card of a size variant carries a small width mark, so 浴櫃 60 / 80 / 100 公分 read apart at a glance. The size
// is the piece's footprint with that variant in this room, so 目前的床 shows the room's own bed. [word, which side]
const SIZE_MARKS = {rug:['寬', Math.min], dtable:['寬', Math.max], vanity:['寬', Math.max], bed:['寬', Math.min], desk:['深', Math.min]};
function sizeMark(room, key, index) {
  const mark = SIZE_MARKS[key];
  if (!mark) return null;
  // The room as the swap would leave it: v1 keeps the style in `variants`, v2 on the placement's selection (#188).
  let piece = null;
  try { piece = findPiece(roomLayout({...room, edits:applyEdit(room.edits, {op:'swap', target:key, variant:index}, room)}).layout, key); }
  catch (error) { console.warn('換一款尺寸標示：', key, index, error); return null; }   // a card without a mark, not a broken board
  return piece ? mark[0] + ' ' + Math.round(mark[1](piece.sx, piece.sz) * 100) : null;
}
const millimetres = size => size.width + ' × ' + size.depth + ' × ' + size.height + ' mm';
/** I1 (NQ_Review 04): the editor says once, in one small label, that its products and prices are demo data. */
const demoDataLabel = () => el('small', {class:'demo-data-label'}, '示範資料');
/** K1 (NL_Lib) 使用者看到的樣子: kind・room, the name, the model and its size in 公分, the price. Only what the catalogue
 *  gives is shown (style tags when it has them; no brand or delivery time). */
function catalogueCardLines(product, kind, roomName) {
  const size = product.dimensionsMm, cm = value => Math.round(value / 10);
  const price = Number.isFinite(Number(product.priceTwd)) && product.priceTwd != null;
  return [el('small', {class:'catalog-tags'}, [kind, roomName, product.styleTags?.join(' ')].filter(Boolean).join('・')),
    el('strong', {}, product.name || '未命名商品'),
    el('small', {}, [product.variant, size ? cm(size.width) + ' × ' + cm(size.depth) + ' × ' + cm(size.height) + ' 公分' : '尺寸未提供']
      .filter(Boolean).join('・')),
    el('small', {class:'catalog-price'}, price ? 'NT$ ' + Number(product.priceTwd).toLocaleString('zh-TW') : '價格未提供')];
}
/** ⑥ K3: none of the products fits this spot. They are listed below (none fits); or the owner's own piece. */
function noCatalogueMatch(products, fits, list) {
  if (products.some(fits)) return [];
  const count = products.length;
  return [stateCard({icon:'match', tone:'moss', role:'status', title:'沒有一模一樣的', body:'這一類的 ' + count + ' 款都放不下這個位置。可以看看尺寸，或放你自己的家具。',
    actions:[button('看這 ' + count + ' 款的尺寸', () => list.querySelector('.catalog-product')?.scrollIntoView({block:'nearest'}), null, 'button primary'),
      link('放我自己的', 'own', 'button secondary')]})];
}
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

const browseHomes = [
  ['example', 0, 0, '客廳・9 坪', '靜謐橡木', './imagery/living-4.webp'],
  ['example-fog', 0, 1, '客廳・9 坪', '霧灰', './imagery/hq-living-fog.jpg'],
  ['example-dining', 1, 0, '餐廳・4.5 坪', '暖光木質', roomScene(1)],
  ['example-bedroom', 4, 0, '主臥・5.5 坪', '床頭木牆', roomScene(4)],
  ['example-study', 6, 0, '書房・3.5 坪', '整面書牆', roomScene(6)],
];

startStore([
  ['oak', {name:'新家・客廳', page:'project', draft:newDraft()}],
  ['family', {name:'新家・等角', page:'whole', draft:newDraft()}],
  ['floorplan', {name:'新家・平面', page:'read', draft:newDraft()}],
  ['upload', {name:'爸媽家・客廳', page:'scanning', draft:{...newDraft(),
    pendingSource:{label:'現場照片', files:['爸媽家客廳.jpg']}}}],
  ...browseHomes.map(([id, room, style, label, name]) => [id, {
    name, page:'result', isExample:true, sample:{room, style, title:label.split('・')[0] + '・' + name},
    draft:{...newDraft(), room, style, changedRooms:new Set(style === 1 ? [0] : []), chairChanged:style === 2},
  }]),
], 'oak');

// A press in progress on C1 (see endPress, #113): redraws of that page wait until it ends.
const PRESS_PAGES = ['gather'];
let pressHold = null;
let pressedKept = null;   // the data-keep-node control under the finger or mouse button, see keptAnchor
const photo = roomScene(0);
const image = (n = draft.style) => [photo, './imagery/hq-living-fog.jpg', './imagery/hq-living-green.jpg'][n];
const premium = ['unlocked', 'edit', 'own', 'quiz', 'profile', 'compliance', 'feng', 'drawings', 'team', 'sent', 'notices', 'model-stills'];
const standalone = ['entry', 'where', 'capture-start', 'homes', 'home', 'browse', 'tool', 'camera', 'pricing', 'signup', 'checkout', 'impression', 'sketching', 'layout-preview', 'draft-recovery', 'heard', 'pick', 'styles', 'first-draft', 'gather', 'size-guess', 'photo-album', 'composing', 'plan-check', 'model-stills', 'members', 'billing', 'settings', ...TEAM_DEMO_ROUTES];

const scopedPages = ['own','drawings','team','sent','notices','compliance','feng','quiz','profile','materials','compare','project','whole'];
const phoneBoardPhase = new Map([['compare', 2], ['whole', 2], ['own', 3], ['quiz', 3], ['compliance', 3], ['feng', 3], ['drawings', 3], ['team', 3]]);
const workspaceGrid = (left, right, extra = '') => {
  const scoped = draft.spaces && scopedPages.includes(right.dataset.panel);
  const phase = phoneBoardPhase.get(right.dataset.panel);
  if (scoped) right.prepend(backToHome('workspace-home'));
  return el('div', {class:'workspace-grid ' + extra + (scoped ? ' scoped-workspace' : '')},
    scoped && focusedHeader(phase ?? 3, phase === undefined ? undefined : phaseDefs.map(([label]) => label)), left, right);
};
const href = (page, id = projectId) => '#' + page + '?project=' + id;
const room3DHref = () => draft.seen3D ? href('result') + '&view=orbit' : href('generating');
const room3DLink = (label, className) => el('a', {href:room3DHref(), class:className}, label);
// The plan of a room is a view of its 3D (平面); only a plan with several rooms keeps its own check page (B5′).
const wholePlanCheck = () => detachedManualRooms() ? homeOverviewAvailable()
  : Boolean(draft.homeModel) || isWholeHomeBrief(draft.idea) ||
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
// The saved form itself is app/state/persist-local.js; what it needs from the page's rooms and rules:
// Saved before picks were marked (#76): a first-room sofa or chair that is not on the style's colourway was picked.
// The other living rooms then saved both colourways at once: only the one off the style's colourway was picked.
// (A v2 room's picks are its finishOptionIds, already only those off the style's default.)
function migratePicks(restored, record) {
  if (Array.isArray(record.draft?.pickedColourways)) return;
  restored.pickedColourways = [['sofa', restored.changedRooms.has(0)], ['chair', Boolean(restored.chairChanged)]]
    .filter(([key, changed]) => changed !== styleColourway(key, restored)).map(([key]) => key);
  for (const space of restored.spaces ?? []) if (space?.colourways) {
    space.colourways = Object.fromEntries(Object.entries(space.colourways).filter(([key, changed]) => changed !== styleColourway(key, restored)));
    if (!Object.keys(space.colourways).length) delete space.colourways;
  }
}
configurePersist({
  foldEdits:state => {
    roomEdits(null, state);
    for (const space of state.spaces ?? []) if (space?.name && !onDraft(space, state)) roomEdits(space, state);
    migrateQuoteKeys(state);   // new and restored drafts must write the same quote keys before comparing designs
  },
  roomCount:() => rooms.length,
  lightTimes:() => LIGHT_TIMES.map(([key]) => key),
  keepHomeModel:usableHomePlan,
  afterRestore:(restored, record) => { migrateQuoteKeys(restored); migratePicks(restored, record); reviewSavedTextSizes(restored); restoreFirstDraftStyleMode(restored); },
});
const newId = () => globalThis.crypto?.randomUUID?.().replaceAll('-', '') ?? Math.random().toString(36).slice(2) + Date.now().toString(36);
const TAB_ID = newId();
const TAB_LOCK = 'interior-design.tab:';
// Design jobs (B2／B4) tell the other tabs that a job changed; only ids travel. See 'B2／B4 design jobs'.
const jobChannel = globalThis.BroadcastChannel ? new BroadcastChannel('interior-design.jobs') : null;
let syncing = false;        // a redraw caused by another tab's design only reads
let storeDown = false;      // the transaction store could not be read
let importWaiting = [];     // snapshots of older sources that are not imported yet
let splitNote = '';
const owners = new Map();   // operation id -> the project of this tab it was made on
let refreshResultSaveControl;
const newProjectId = number => 'demo-' + number + '-' + newId().slice(0, 10);
// #113 saved the main/secondary style mode on the project, before first drafts had their own snapshot of it.
function restoreFirstDraftStyleMode(state) {
  const first = state.firstDraft;
  if (!first || Object.hasOwn(first, 'designStylesMode')) return;
  const picked = normalizeDesignStyles(state.designStyles);
  const drawn = normalizeDesignStyles(first.styles);
  const sameStyles = drawn && picked && drawn.length === picked.length && drawn.every(
    (style, index) => style.index === picked[index].index && style.weight === picked[index].weight);
  first.designStylesMode = state.designStylesMode === 'lead' && sameStyles ? 'lead' : null;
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
  // The tabs alive now, for design jobs (who is still sending); null: the store goes by how old a job is.
  liveTabs:globalThis.navigator?.locks?.query
    ? async () => (await navigator.locks.query()).held.map(lock => lock.name).filter(name => name?.startsWith(TAB_LOCK)).map(name => name.slice(TAB_LOCK.length))
    : null,
  // A design job changed (after its transaction): the other tabs read it again. Only ids travel.
  onJob:id => jobChannel?.postMessage({projectId:id, from:TAB_ID}),
  onCommitted:(op, result) => {
    const project = owners.get(op.opId);
    owners.delete(op.opId);
    if (!project) return;
    if (result.removed) {
      // The homeowner deleted this home (in this tab or another): the change is not kept and the home leaves this tab too.
      const shown = projectId === project.id;
      dropHome(project.id, project);
      inBackground(async () => { await refreshFromStore(false); if (shown || ['homes', 'home'].includes(lastPage)) redrawFromOthers(); });
      return;
    }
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
  if (projects.get(from) === project) dropProject(from);
  project.id = copyId;
  project.origin = {kind:'conflict', of:from};
  if (!project.name.endsWith(CONFLICT_SUFFIX)) project.name += CONFLICT_SUFFIX;
  project.savedText = projectText(project);
  putProject(copyId, project);
  try { sessionStorage.setItem(VIEW_SESSION + copyId, viewText(project)); } catch { /* the view is a convenience */ }
  if (projectId === from) {
    setProjectId(copyId);
    splitNote = '另一個分頁先存了不同的修改。這一頁的版本已另存成「' + project.name + '」，兩份都在「我的家」。';
    setAddressProject(copyId);
  }
  inBackground(() => refreshFromStore(true));
}

function saveProjects(media = [], mediaProject = projects.get(projectId)) {
  saveViews(projects);
  if (syncing) return;
  for (const [id, project] of projects) {
    if (!project.isNew || project.planCommit) continue;   // a plan reading being committed comes first (#120 ①)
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
  planReadNotes.clear();   // another tab may have picked or read a plan (#120 ①)
  let changed = false;
  const records = await draftStore.readAll();
  storeDown = records === null;
  if (records) sweepSessionNotes(records);
  const busy = new Set(owners.values());
  for (const record of records ?? []) {
    noteProjectNumber(Number(record.number) || 0);
    const mine = projects.get(record.id);
    try {
      if (!mine || (mine.waitingCopy && !draftStore.pending().some(op => op.opId === mine.waitingCopy))) { putProject(record.id, projectFromRecord(record)); changed = true; continue; }
      if (mine.waitingCopy) continue;
      if (mine.isNew) { mine.claimed = Boolean(record.claimed); mine.activeAt = Number(record.activeAt) || mine.activeAt; }
      if (hasPendingAlbum(mine.draft)) continue;
      // A repair can change an attachment ID while this tab still has edits waiting to be saved.
      if (mine.gen === record.gen && updateDraftMediaReferences(mine, record.mediaAliases)) changed = true;
      if (!mine.isNew || busy.has(mine) || mine.planCommit || projectText(mine) !== mine.savedText) continue;   // this tab's own change comes first
      if ((Number(record.rev) || 0) === (mine.rev ?? 0) && !mine.fromSource) continue;
      // The design comes from the other tab; the room, page and selection stay this tab's own.
      // A home this tab only read in the background (never open here) still opens the room edited last (#76).
      const visited = projectId === record.id || readJson(sessionStorage, VIEW_SESSION + record.id);
      const taken = projectFromRecord(record, visited ? {page:mine.page, view:draftParts(mine).view} : undefined);
      taken.savedView = mine.savedView;   // what this tab last wrote to its session, not what it shows now
      carryRoomAlbums(mine, taken);
      putProject(record.id, taken);
      changed = true;
    } catch (error) {
      console.warn('saved project skipped', error?.name);
    }
  }
  // A project this tab read from the store and has not changed, and that is no longer stored, expired (SPEC G3).
  if (records) for (const [id, project] of [...projects]) {
    if (!project.isNew || !(project.rev > 0) || project.waitingCopy || project.fromSource || busy.has(project) || hasPendingAlbum(project.draft)) continue;
    if (records.some(record => record.id === id) || projectText(project) !== project.savedText) continue;
    dropProject(id);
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
    dropProject(id);
    changed = true;
    if (result && projectId === id && projects.has(result.projectId)) {
      setProjectId(result.projectId);
      setAddressProject(result.projectId);
    }
  }
  const parents = new Set(waiting.map(op => op.parent).filter(Boolean));
  for (const op of waiting) {
    if (parents.has(op.opId)) continue;   // a later change of the same tab is the one to show
    const mine = projects.get(op.projectId);
    const asRecord = {id:op.projectId, name:op.name, number:op.number, page:op.page, draft:op.draft, rev:op.baseRev};
    if (!mine) { putProject(op.projectId, {...projectFromRecord(asRecord), lastOp:op.opId, waitingCopy:op.opId}); changed = true; continue; }
    if (!mine.isNew || mine.waitingCopy || projectText(projectFromRecord(asRecord)) === projectText(mine)) continue;
    const copyId = op.projectId + '~w' + op.opId;   // the whole operation id: the address stays resolvable after it is committed
    if (!projects.has(copyId)) { putProject(copyId, {...projectFromRecord({...asRecord, id:copyId, name:op.name + '（待存的版本）'}), lastOp:op.opId, waitingCopy:op.opId}); changed = true; }
  }
  // Picking a new file in another tab updates the pending read without revising the saved design.
  if (lastPage === 'pick' && location.hash === lastHash && !quickReads.has(projectId)) loadPlanReadNote(projectId);
  if (!redraw) return changed;
  if (!projects.has(projectId)) setProjectId('oak');   // the shown project expired: the page says it cannot find the draft
  const current = projects.get(projectId);
  if (current !== shown || (changed && lastPage === 'homes')) redrawFromOthers();
  else showStorageNotice();
  return changed;
}
/** This tab's B2／B4 notes (typed taste, waiting press, expected job; see 'B2／B4 design jobs') go with their home:
 *  removed once the home has expired or was made anew under the same id. A home only this tab has (not stored yet) keeps them. */
function sweepSessionNotes(records) {
  try {
    const stored = new Map(records.map(record => [record.id, record.gen]));
    for (const key of Object.keys(sessionStorage)) {
      const note = /^interior-design\.(taste|intent|expect)\.(.+)$/.exec(key);
      if (!note) continue;
      let id = note[2], gen = null;
      if (note[1] === 'taste') { const cut = id.lastIndexOf('.'); gen = id.slice(cut + 1); id = id.slice(0, cut); if (gen === '0') gen = null; }
      else {
        const value = JSON.parse(sessionStorage.getItem(key) ?? 'null');
        gen = note[1] === 'intent' ? value?.gen ?? null : typeof value === 'string' ? value.split('|')[2] ?? null : null;
      }
      const gone = !stored.has(id) ? !projects.has(id) : gen !== null && stored.get(id) !== gen;
      if (gone) sessionStorage.removeItem(key);
    }
  } catch { /* session storage off or unreadable: nothing kept there */ }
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
    if (project.fromSource && !stillWaiting.has(project.fromSource) && projectText(project) === project.savedText) dropProject(id);
  }
  // Not imported yet: every different content of a source opens (and downloads) on its own, under an address of its
  // own ('<project>~i<content id>', never the id of a stored project), also when the id already has a stored project or another waiting snapshot.
  for (const source of failed) {
    try {
      const mark = waitingSourceId(source);
      if (projects.has(mark)) continue;
      const waitingName = (source.name ?? '草稿') + SOURCE_SUFFIX[source.kind] + '・待匯入';
      putProject(mark, projectFromRecord({...source, id:mark, name:waitingName, rev:0}, undefined, {fromSource:mark}));
    } catch (error) { console.warn('saved project skipped', error?.name); }
  }
  for (const source of sources) noteProjectNumber(source.number || 0);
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
const addressProject = () => {
  const [page, query] = location.hash.slice(1).split('?');
  return TEAM_DEMO_ROUTES.includes(page) ? null : new URLSearchParams(query).get('project');
};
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
        ? '這個網址以前是一份舊草稿的暫時連結，那份草稿現在是「' + moved.name + '」（在「我的家」可以打開）。這裡顯示的是另一份作品「' + shown.name + '」。'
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
  setProjectId(target);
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
  if (!projects.has(projectId)) setProjectId('oak');   // the shown project expired: the page says it cannot find the draft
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
  if (lastPage === 'edit' && roomEdits().v === 2 && roomLayout(editRoom()).unresolved.length) notes.push(el('div', {class:'storage-notice', role:'status'}, el('p', {}, '型錄需要更新')));
  // 6.1: the catalogue check changed a size in this room (one short sentence, until the next edit).
  if (lastPage === 'edit' && draft.sizeNotice) notes.push(el('div', {class:'storage-notice size-adjusted', role:'status'}, el('p', {}, draft.sizeNotice)));
  // D10 (a): the rooms were converted to v2 on opening and the earlier undo steps are gone (told once, until the next edit).
  if (lastPage === 'edit' && draft.historyNotice) notes.push(el('div', {class:'storage-notice size-adjusted history-cleared', role:'status'}, el('p', {}, draft.historyNotice)));
  if (!editorCatalogue && lastPage === 'edit') notes.push(el('div', {class:'storage-notice', role:'status'}, el('p', {}, '家具資料可能不是最新')));
  const unsaved = draftStore.unsaved();
  const backupActions = (label, matches) => {
    const status = el('p', {role:'status'});
    return [actions(retry(label), ...matches.map(project => button('下載「' + project.name + '」草稿檔',
      () => downloadDraft(project, status), null, 'pill-btn'))), status];
  };
  if (unsaved.length) {
    const lost = [...new Set(unsaved.map(op => owners.get(op.opId)).filter(Boolean))];
    notes.push(el('div', {class:'storage-notice save-failed', role:'alert'},
      el('p', {}, '這次的修改還沒有存到這台裝置：瀏覽器的儲存空間滿了，或不允許儲存。關掉或重新整理這一頁，剛才的修改會不見。可以先下載草稿檔，之後在「設定」匯入。'),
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
      el('p', {}, '還沒能把這台裝置的作品存進「我的家」（暫時存不進去）。沒存好之前，沒有動過的作品仍會在七天後移除。'),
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
  if (lastPage === 'homes' || lastPage === 'settings') {
    const input = el('input', {type:'file', accept:'.json,application/json', hidden:'', 'aria-label':'選擇草稿檔'});
    input.addEventListener('change', async () => {
      if (!input.files?.[0]) return;
      importMessage = await importDraftFile(input.files[0]);
      redrawFromOthers();
    });
    // NU7: 「匯入草稿檔」 is a row of 設定's 資料與隱私 list (no board has a 「⋯」 on 我的家). 我的家 keeps the file input,
    // without a button, so a file handed to it still lands there with its result.
    const said = importMessage ? [draftImportNotice(importMessage)] : [];
    const slot = screen.querySelector(lastPage === 'settings' ? '.account-import' : '.dash-tools');
    if (slot) slot.replaceChildren(input, ...said);
    else notes.push(el('div', {class:'storage-notice draft-import'}, input, ...said));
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
  const number = nextProjectNumber(), id = newProjectId(number);
  putProject(id, {id, name:'新家 ' + number, page, draft:newDraft(), isNew:true, number, rev:0, lastOp:null});
  return id;
}
const link = (name, page, className = 'button') => el('a', {href:href(page),class:className}, name);
const refresh = (change) => (event) => {
  const buttons = Array.from(screen.querySelectorAll('button'));
  const index = buttons.indexOf(event.currentTarget);
  change();
  render(false);
  if (index >= 0) screen.querySelectorAll('button')[index]?.focus({preventScroll:true});
};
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
  if (i !== draft.room) putDraft('zoomIndex', 1);
  putDraft('room', i);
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

const activeSpace = (state = draft) => state.spaces?.[state.activeSpace];
// Style → generated finishes (#98) → AI proposal → confirmed existing surfaces → the homeowner's explicit edits.
function roomLookBase(state = draft, space = activeSpace(state), proposal = space?.aiProposal) {
  const edits = roomEdits(space, state);
  const styled = baseRoomLook(state, space);
  // generatedRoomLook arrives with the design service (design-proposal.js); until then a room keeps its style.
  const generated = (space?.generatedFinishes || state.quickDesign && state.designStyles?.length) && typeof designProposalLib.generatedRoomLook === 'function'
    ? designProposalLib.generatedRoomLook(styled, space?.generatedFinishes, state.designStyles) : styled;
  // A sofa／chair colourway the homeowner picked is drawn over the generated style's own fabric (#76).
  const picked = livingTarget(space) ? pickedColourways(space, state) : [];
  const own = Object.fromEntries([['sofa', 'sofa'], ['chair', 'chairFabric']].filter(([key]) => picked.includes(key)).map(([, field]) => [field, styled[field]]));
  const look = proposedLook({...generated, ...own}, proposal);
  return editedLook({...look, ...photoFinishLook(space, edits)}, edits, space?.kind ?? '客廳');
}
// The whole-home 3D tiles kitchens, baths and balconies only by default: a floor the owner picked, or that a photo or
// an applied proposal set, is drawn as chosen, the same as the room's own 3D and the quote.
const homeRoomLook = (state, space) => {
  // Generated finishes also set proposalFloor, so only the owner's own sources count here.
  const edits = roomEdits(space, state);
  const picked = FINISHES.floor.options.find(option => option.id === edits?.materials?.floor)?.look
    || space?.aiProposal?.floor || photoFinishLook(space, edits).existingFloor;
  return {...roomLookBase(state, space), floorPicked: Boolean(picked)};
};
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
async function showModel(container, zoomOut, zoomIn, retry, notice, size, look, onCover) {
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
    if (onCover) scene.requestCover?.(onCover);
    const zoom = delta => {
      const {index, atMin, atMax} = scene.zoomBy(delta);
      putDraft('zoomIndex', index);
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
function modelControls(container, size, look, onCover) {
  const zoomOut = el('button', {type:'button','aria-label':'縮小 3D'}, '−');
  const zoomIn = el('button', {type:'button','aria-label':'放大 3D'}, '＋');
  const notice = el('small', {role:'status'});
  const restart = () => showModel(container, zoomOut, zoomIn, retry, notice, size, look, onCover);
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
  // The older price step of the home, for a room still priced by allowances: a room with a trial product is priced by it.
  if (index === 0 && projectDraft.materialTier !== 'base' && !roomEdits(null, projectDraft).curatedItems?.length) {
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
  bumpDraft('layoutVersion');
}
/** True when any space has furniture or finish edits that a new style would affect. */
/** A room's saved edits hold something of the homeowner's (v1 overrides, or v2 placements they changed). */
const filledEdits = edits => Boolean(edits?.v === 2 ? edits.removedDefaults.length || edits.placements.some(p => p.origin === 'user')
    || Object.keys(edits.surfaceFinishes ?? {}).length
  : edits && (Object.keys(edits.positions ?? {}).length || Object.keys(edits.rotations ?? {}).length
    || edits.removed?.length || Object.keys(edits.variants ?? {}).length || Object.keys(edits.materials ?? {}).length
    || edits.added?.length || edits.own?.length || edits.curatedItems?.length || Object.keys(edits.sizes ?? {}).length));
function hasRoomEdits(state = draft) {
  // A sofa／chair colourway the homeowner picked is an edit too: the question offers to keep it or take the new style's (#76).
  return Boolean(filledEdits(state.edits) || state.spaces?.some(space => filledEdits(space?.edits) || space?.colourways)
    || state.pickedColourways?.length || [state, ...(state.spaces ?? [])].some(target => target?.edits?.v === 2 && pickedColourwaysOf(target.edits).length));
}
/** Picking another style asks first when the homeowner has already edited the room. */
const chooseStyle = (style, before = () => {}, pending = 'pendingStyle') => refresh(() => {
  before();
  const selected = draft.quickDesign && pending === 'pendingResultStyle' ? designStylesOf(draft) : [{index:draft.style}];
  if ((selected.length !== 1 || selected[0].index !== style) && hasRoomEdits()) putDraft(pending, style);
  else applyChosenStyle(style, pending);
});
function applyChosenStyle(style, pending) {
  if (draft.quickDesign && pending === 'pendingResultStyle') {
    putDraft('designStylesMode', 'lead');
    pickLooks(draft, [{index:style, weight:100}]);
  } else setStyle(style);
}
function styleConfirm(pending = 'pendingStyle') {
  if (draft[pending] == null) return null;
  const finish = keep => refresh(() => {
    const style = draft[pending];
    putDraft(pending, null);
    if (!keep) {
      // A v2 room stays v2: back to the system layout as placements (its baseline is still the conversion point).
      const fresh = space => editsTarget(space ?? undefined).edits?.v === 2 ? systemPlacements(space) : null;
      putDraft('edits', fresh(draft.spaces?.find(space => space && onDraft(space)) ?? null));
      for (const space of draft.spaces ?? []) if (space && !onDraft(space)) { space.edits = fresh(space); space.positions = {}; delete space.colourways; }
      putDraft('pickedColourways', []);
      putDraft('removed', new Set());
      putDraft('positions', {});
      bumpDraft('layoutVersion');
    }
    applyChosenStyle(style, pending);
  });
  const label = draft.quickDesign && pending === 'pendingResultStyle' ? DESIGN_STYLES[draft[pending]][0] : looks[draft[pending]];
  return el('div', {class:'style-confirm', role:'alertdialog', 'aria-label':'換風格'},
    el('strong', {}, '換成「' + label + '」：目前的家具與裝潢要保留嗎？'),
    el('small', {}, '保留：位置、加減的東西、自備家具和你選的材質都留著，其他換成新風格。全部換：回到新風格的系統配置。'),
    actions(button('保留我的修改', finish(true), null, 'primary'), button('全部換成新風格', finish(false), null, 'secondary'),
      button('取消', refresh(() => { putDraft(pending, null); }), null, 'secondary')));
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
  // What was not picked follows the new style; picks stay (#76): the other living rooms keep theirs in space.colourways,
  // a v2 room as the sofa's and chair's finishOptionId (D11 a; absent: the style's default).
  const picked = state.pickedColourways ?? [];
  if (!picked.includes('sofa')) { if (style === 1) state.changedRooms.add(0); else state.changedRooms.delete(0); }
  if (!picked.includes('chair')) state.chairChanged = style === 2;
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
  ['你的想像', 'idea', ['entry','idea','refine','brief','sketching','impression','heard','pick','styles','first-draft']],
  ['你家的空間', 'space', ['space','camera','scanning','conditions','read','style','layout-preview','gather','size-guess','photo-album','composing','plan-check']],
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
function workPanel({page, addon = false, back = 'project', backLabel = '‹ 回你的家', backRoom, eyebrowText, titleText, titleId, headerRight, body = [], footer = [], extraClass = ''}) {
  return el('section', {class:'work-panel ' + extraClass, 'data-panel':page},
    addon
      ? el('div', {class:'addon-bar'},
          el('a', {href:href(back) + (backRoom ? '&room=' + encodeURIComponent(backRoom) : ''), class:'back-link'}, backLabel),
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
      putDraft('tuneMessage', item.label + '已更新為' + item.names[Number(alternate)] + '。');
      putDraft('view', '實景');
    } else {
      putDraft('tuneMessage', '示意版可以換沙發（米白／霧灰）或單椅（磚紅／墨綠）。');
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
  putDraft('editRoomSize', true);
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
  const img = el('img', {alt:space.name + '平面配置'});
  const size = focusedRoomGeometry(space), look = roomLook();
  readablePlan(img, floor => roomReferencePlan(size, look, false, true, notes, [], floor));
  return el('div', {class:'project-plan-preview'}, img);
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
/** `floor`: the smallest label, in drawing units (readablePlan's phone floor). */
function projectWholePlan(spaces, {current = null, shaded = null, notes = [], floor = 0} = {}) {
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
      const size = Math.max(11, floor, Math.min(17, w / (space.name.length + 1))), small = Math.max(size - 3, floor);
      const ping = pingFromDims(roomW, roomD);
      out.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${shade ? '#E8DFD3' : '#FFFFFF'}" stroke="#1F1D1A" stroke-width="${on ? 5 : 2.5}"/>`
        + `<text x="${(x + w / 2).toFixed(1)}" y="${(y + h / 2).toFixed(1)}" text-anchor="middle" font-size="${size.toFixed(1)}" font-weight="600" fill="#1F1D1A">${escape(space.name)}</text>`
        + (ping ? `<text x="${(x + w / 2).toFixed(1)}" y="${(y + h / 2 + size + 2).toFixed(1)}" text-anchor="middle" font-size="${small.toFixed(1)}" fill="#6B655C">${ping} 坪</text>` : ''));
      // A note is in metres from the room's centre: it keeps its place in the room's block.
      if (on) for (const note of notes) {
        const cx = x + w * Math.min(.92, Math.max(.08, .5 + note.x / roomW)), cy = y + h * Math.min(.9, Math.max(.1, .5 + note.z / roomD));
        const n = Math.max(14, floor);   // a pin's number keeps to the phone's label floor too
        marks.push(`<g><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(n + 1).toFixed(1)}" fill="${note.ok ? '#6F7F68' : '#A04937'}" stroke="#FFFFFF" stroke-width="3"/>`
          + `<text x="${cx.toFixed(1)}" y="${(cy + n * 0.36).toFixed(1)}" text-anchor="middle" font-size="${n.toFixed(1)}" font-weight="700" fill="#FFFFFF">${note.n}</text></g>`);
      }
      x += w;
    }
    y += h;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="${PLAN_FONT}">${out.join('')}${marks.join('')}</svg>`;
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
    // No home model: the sketch of blocks, drawn again with the phone's label floor like the real plan.
    const build = floor => projectWholePlan(spaces, {current, shaded, notes, floor});
    return {markup:build(0), build, label:'整戶示意平面（不是實際格局）',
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
  const overlay = document.body.dataset.page === 'feng' && draft.fengOn ? fengPlanOverlay() : null;
  const build = floor => wholeHomePlan({...home, rooms:floorRooms, walls, overlay:overlay ?? undefined}, shaded, pins, floor);
  return {markup:build(0), build, label:label + '・本案設計' + (overlay ? '・九宮分界、八方標示，大門為推定' : ''),
    description:unplaced.length ? '尚未在平面上定位：' + unplaced.join('、') : ''};
}

/** 風水頁平面圖的九宮、八方與推定大門；grid 與 home 取自同一次 fengPlan()，萬一不是同一份格局就不畫。 */
function fengPlanOverlay() {
  const plan = fengPlan();
  if (!plan.grid) return null;
  try { return planOverlay(plan.grid, plan.home); }
  catch (error) { if (error instanceof LayoutMismatchError) return null; throw error; }
}

function projectReviewPlan(options) {
  const spaces = draft.spaces?.filter(space => space.name) ?? [];
  // Only the pages that ask for it (風水, 生活測驗) show the whole home; the others keep the room on screen.
  if (options.whole && spaces.length > 1) {
    const current = activeSpace();
    const shaded = options.highlightRoom != null ? projectRoomLike(options.highlightRoom, spaces) : current.id;
    const plan = reviewHomePlan(spaces, {current:current.id, shaded, notes:options.notes});
    const img = el('img', {alt:plan.label + '・目前在看' + current.name});
    readablePlan(img, plan.build);
    return zoomableReviewPlan(el('div', {class:'plan-stage scoped-review-plan whole-review-plan'}, options.topPill && el('div', {class:'stage-pill'}, options.topPill),
      el('div', {class:'project-plan-preview'}, img),
      plan.description && el('small', {class:'whole-review-note'}, plan.description)), 'whole');
  }
  return activeSpace()
    ? zoomableReviewPlan(el('div', {class:'plan-stage scoped-review-plan'}, options.topPill && el('div', {class:'stage-pill'}, options.topPill),
      projectPlanPreview(activeSpace(), options.notes)), activeSpace().id ?? draft.activeSpace)
    : planStage({...options, fit:true});
}

// #178: a review page's plan zooms and pans inside its frame, with its controls at the stage's top right. The view is
// kept per page, project and room, so a page drawn again (a picked finding, a filter) stays where it was.
function zoomableReviewPlan(stage, room) {
  const preview = stage.querySelector('.project-plan-preview');
  stage.append(planZoom(preview, preview.querySelector('img'),
    {key:[location.hash.split('?')[0], projectId, room].join('|'), className:'review-plan-zoom'}));
  return stage;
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
function preview({topPill = '', hotspots = false, onSpot = null, activeSpot = 'chair', showQuote = false, viewKey = 'view', hubTitle = false, cover = hubTitle, extraOverlay = null, resultViews = false} = {}) {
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
      const model = modelControls(content, size, look, cover ? saveHomeCover(projectId, content) : undefined);
      cameraControls = model.controls;
      model.restart();
    }
  }
  return el('div', {class:'room-preview', 'data-view':currentView},
    el('div', {class:'view-modes', role:'group', 'aria-label':'房間檢視'},
      (resultViews ? ['等角','剖面','平面','實景'] : previewViews).map(v => button(resultViews && v === '等角' ? '3D' : v, refresh(() => { putDraft(viewKey, v); }), currentView === v))),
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
    putDraft('mepFile', file.name);
    render(false);
    screen.querySelector('[data-mep-file]')?.focus({preventScroll:true});
  }
}
function usePhotos() {
  const files = draft.photos.filter(Boolean);
  if (files.length) putDraft('pendingSource', {label:'現場照片', files, supplemental:Boolean(draft.source)});
  putDraft('photos', []);
  putDraft('shot', 0);
}
function confirmSource() {
  if (!draft.pendingSource) return;
  const pending = draft.pendingSource;
  if (pending.supplemental) {
    putDraft('supplementalPhotos', [...new Set([...draft.supplementalPhotos, ...pending.files])]);
  } else {
    putDraft('source', pending);
    putDraft('mepFile', '');
    putDraft('supplementalPhotos', []);
  }
  putDraft('pendingSource', null);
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
    changeDraft($draft => $draft.roomSizes.set(index, {w, d}));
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
  putDraft('edits', keep[3]);   // a v2 room's colourways are in its edits (setStyle replaced the object, never changed it)
  putDraft('style', keep[0]);
  if (keep[1]) changeDraft($draft => $draft.changedRooms.add(0)); else changeDraft($draft => $draft.changedRooms.delete(0));
  putDraft('chairChanged', keep[2]);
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
  putDraft('changes', on ? [...draft.changes, key] : draft.changes.filter(value => value !== key));
  bumpDraft('layoutVersion');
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
/** 整戶格局的方位對照（九宮、八宅、飛星、流年），依資料組合表決定列哪些；grid、home 給平面圖畫九宮。
 *  房名跟平面圖一樣用專案裡改過的名字（reviewHomePlan 的 names），清單才不會留著格局裡的舊名。 */
function fengPlan() {
  const names = new Map((namedProjectSpaces() ?? []).map(space => [space.id, space.name]));
  const homeModel = draft.homeModel && names.size
    ? {...draft.homeModel, rooms:draft.homeModel.rooms.map(room => names.has(room.id) ? {...room, name:names.get(room.id)} : room)}
    : draft.homeModel;
  return planOrientationFindings({homeModel, manualLayout:draft.manualLayout, facing:draft.facing,
    approx:draft.facingApprox, moveInYear:draft.moveInYear, fengOn:draft.fengOn, now:new Date()});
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
    // The plan items keep their own where (a room or a direction), not the shared-door label above.
    return [...layout, ...orientation, ...fengPlan().findings];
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
    ...fengPlan().findings,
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
        onclick:() => { if (draft.unlocked && group.finding) findingTarget = putDraft('reviewFollow', group.prefix + group.finding.id); }},
        draft.unlocked ? '看' + group.detail : group.detail + '（進階）', el('span', {'aria-hidden':'true'}, ' ›'))))));
}
function visibleAssessment() {
  const groups = assessmentGroups();
  return el('section', {class:'result-assessment-preview', 'aria-labelledby':'visible-assessment-title'},
    el('header', {},
      el('div', {}, el('h2', {id:'visible-assessment-title'}, '設計檢查'),
        el('small', {}, activeRoomName() + '・初步提醒')),
      !draft.unlocked && el('a', {href:href('pricing') + '&feature=checks', class:'button primary'}, '解鎖完整檢查')),
    el('ul', {}, groups.map(group => {
      const flagged = group.state in ASSESS_RANK;
      const title = group.key === 'fire' ? '消防法規' : group.name;
      const item = [el('strong', {}, group.icon(), title),
        el('small', {}, group.finding?.name ?? group.state),
        flagged && el('span', {class:'result-assessment-state'}, group.state)];
      return el('li', {}, draft.unlocked
        ? el('a', {href:href(group.page), 'aria-label':'看' + group.detail,
          onclick:() => { if (group.finding) findingTarget = putDraft('reviewFollow', group.prefix + group.finding.id); }}, item)
        : el('div', {}, item));
    })));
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
  putDraft('reviewFollow', null);
  if (followed) return followed.status === '要處理' ? 'open' : followed.status === '沒問題' ? 'ok' : 'missing';
  return groups.some(([key]) => key === picked) ? picked : (groups.find(([, , count]) => count > 0) ?? groups[0])[0];
}

/** Whether a finding is listed under a review's filter (要處理 keeps the ones set aside as 不處理, so they can be taken back). */
const findingShown = (item, filter) => filter === 'open' ? item.status === '要處理'
  : filter === 'missing' ? ['待補資料', '待覆核'].includes(item.status) : filter === 'ok' ? item.status === '沒問題' : true;
/** The listed findings, numbered 1, 2, 3… as on N65/N7, so a plan marker and its finding carry the same number. */
const shownFindings = (findings, filter) => findings.filter(item => findingShown(item, filter));

function findingList(findings, prefix, filter = 'all') {
  const adviceNote = prefix === 'c:'
    ? '（示意建議，是否需要申請由專業人員確認）'
    : '（傳統習俗參考，採納與否由你決定）';
  return shownFindings(findings, filter).map((item, index) => {
    const key = prefix + item.id;
    const dismissed = item.status === '要處理' && draft.dismissed.has(key);
    const open = item.status === '要處理' && !dismissed;
    const displayStatus = dismissed ? '不處理' : item.status;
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
                putDraft('fengAnswers', previous === value ? rest : {...rest, [q.key]:value});
              })}, label))))),
        item.chart && flyingStarGrid(item.chart),
        item.orientationForm && orientationForm(),
        item.id === 'flame' && el('form', {class:'inline-floor', onsubmit:event => {
          event.preventDefault();
          putDraft('floor', draft.floorInput);
          render(false);
        }},
        el('label', {style:'margin:0;font-size:13px'}, '你家在第幾樓？',
          el('input', {type:'number', min:'1', max:'200', step:'1', required:'', placeholder:'樓層',
            value:draft.floorInput, oninput:event => { putDraft('floorInput', event.target.value); }})),
        el('button', {type:'submit', style:'min-height:44px;border-radius:12px'}, '儲存樓層並重查')),
        open && actions(
          item.adopt && el('button', {type:'button', class:'primary', style:'min-height:44px;border-radius:16px;font-size:13px',
            'aria-label':'採納，回編輯套用：' + item.advice,
            onclick:() => {
              putDraft('editMessage', item.adopt() || '已採納「' + item.advice + '」。');
              reviewAdoption = {project:projectId, space:activeSpace()?.id, message:draft.editMessage};
              go('edit');
            }}, '採納，回編輯套用'),
          el('button', {type:'button', class:'review-dismiss', 'aria-label':'不處理：' + item.name, onclick:refresh(() => changeDraft($draft => $draft.dismissed.add(key)))}, '不處理')),
        dismissed && actions(el('button', {type:'button', 'aria-label':'改回要處理：' + item.name,
          onclick:refresh(() => changeDraft($draft => $draft.dismissed.delete(key)))}, '改回要處理'))),
      pill(displayStatus, tone));
    // Noted before the control's own handler redraws the page.
    const answering = event => { if (event.type !== 'click' || event.target.closest('.feng-question, form')) putDraft('reviewFollow', key); };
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
    if (typed !== '' || !draft.facingApprox) setDraft({facing:typed === '' ? null : Number(typed), facingApprox:false});
    setDraft({moveInYear:year(event.target), facingMessage:'已儲存，已更新方位評估。'});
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
        setDraft({facing:deg, facingApprox:true, moveInYear:year(event.target.form),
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

function cadFrame(sheet, {blurred = false, sharpen = false, stamp = '先畫好・等設計師檢查', showTitleblock = false, roomName, review = '檢查中'} = {}) {
  return el('div', {class:'cad-sheet-wrap' + (blurred ? ' blurred' : '') + (sharpen ? ' sharpen' : '')},
    el('div', {class:'cad-inner'},
      drawingImage(sheet, 'drawing'),
      stamp && el('span', {class:'cad-stamp'}, stamp)),
    showTitleblock && el('div', {class:'cad-titleblock'},
      el('span', {}, el('strong', {}, sheet.title), el('br'), roomName ?? '你家・三房兩廳'),
      el('span', {}, '圖號', el('br'), el('strong', {}, sheet.no)),
      el('span', {}, '檢查', el('br'), el('strong', {}, review)),
      el('span', {}, '版本', el('br'), el('strong', {}, '第 ' + draft.layoutVersion + ' 版'))));
}

// ===== MY HOMES (WP4, G3／G4): 我的家 and 收藏. The built-in examples live in 逛範例, not here. =====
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

/* A small picture of the home's own 3D, kept beside the design in IndexedDB. */
function saveHomeCover(id, container) {
  const project = projects.get(id);
  if (!project?.isNew) return undefined;
  const openedAt = performance.timeOrigin + performance.now();
  return async picture => {
    if (!container.isConnected || projectId !== id) return;
    // The first capture may arrive while the project is still being committed.
    await draftStore.idle();
    const gen = project.gen;
    const isCurrent = () => container.isConnected && projectId === id && project.id === id && projects.get(id)?.gen === gen;
    if (isCurrent()) await draftStore.saveHomeCover({projectId:id, gen, openedAt, picture}, isCurrent);
  };
}
/** A picture whose home is gone (expired after seven days, removed, or never stored) goes too; every stored home,
 * conflict copies and waiting imports included, keeps its own. Runs after the store was read. */
function pruneHomeThumbs() {
  if (storeDown) return;
  try {
    const keys = Array.from({length:localStorage.length}, (_, index) => localStorage.key(index));
    for (const key of keys) {
      const prefix = LEGACY_COVER_PREFIXES.find(prefix => key?.startsWith(prefix));
      if (prefix && !projects.get(key.slice(prefix.length))?.isNew) localStorage.removeItem(key);
    }
  } catch { /* nothing to clean when storage cannot be read */ }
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
// The words of the 12/05 boards (G3): a free home is a preview; an unlocked home is being edited; a sent home is with a team.
const homeStatus = state => state.sent ? '交接預覽' : state.unlocked ? '編輯中' : '免費預覽';
let homeFilter = '全部';   // NU3 has no status filters any more; kept for the result page's link, which resets it
let newSpaceOpen = false;   // G4: the form for one more room of an unlocked home
let homesSaid = '';         // what the last delete on 「我的家」 did, said once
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

/** G4 「＋ 加一個空間」: a named room straight away, added to this unlocked home; the next step asks its size. */
function newSpaceForm(close, intoId) {
  const kinds = ['客廳', '臥室', '書房', '餐廳', '廚房', '衛浴'];
  let kind = '客廳';
  const name = el('input', {type:'text', maxlength:20, value:'', placeholder:'客廳', 'aria-label':'空間名稱'});
  const kindButtons = kinds.map(item => el('button', {type:'button', class:'seg-btn', 'aria-pressed':String(item === kind), onclick:event => {
    kind = item;
    name.placeholder = item;
    for (const node of kindButtons) node.setAttribute('aria-pressed', String(node === event.currentTarget));
  }}, item));
  const create = event => {
    event.preventDefault();
    const state = projects.get(intoId)?.draft;
    newSpaceOpen = false;
    if (!state?.unlocked || !state.spaces) { render(false); return; }
    // The kind decides the room's geometry; the name is the homeowner's own (「小孩房」 stays a bedroom).
    const space = Object.assign(namedSpace(kind), {name:name.value.trim() || kind});
    state.spaces = [...state.spaces.filter(item => item.name), space];
    state.activeSpace = state.spaces.length - 1;
    go('space', intoId);
  };
  return el('form', {class:'dash-panel new-space-panel', 'aria-labelledby':'new-space-title', onsubmit:create},
    el('h2', {id:'new-space-title'}, '加一個空間'),
    el('div', {class:'segmented', role:'group', 'aria-label':'什麼空間'}, kindButtons),
    el('label', {class:'new-space-name'}, el('span', {}, '名稱'), name),
    el('small', {class:'muted'}, '下一步填大概的長寬（不知道就用常見值），接著就能看到它的 3D。'),
    actions(button('取消', close, null, 'button secondary'), el('button', {type:'submit', class:'button primary'}, '建立，填尺寸')));
}

// #78: one account menu (☰ + avatar, as on mainstream sites) at the top right of every page. The logo always goes home.
let accountMenuSeq = 0;
let closeOpenAccountMenu = null;
function accountMenu() {
  const selected = accountProject();
  const saved = selected?.claimed;
  const id = 'account-menu-' + (++accountMenuSeq);
  const item = (icon, label, target) => el('a', {href:target, role:'menuitem', class:'account-menu-item'}, icon, el('span', {}, label));
  const list = el('div', {class:'account-menu-list', id, role:'menu', 'aria-label':'我的帳號', hidden:''},
    el('div', {class:'account-menu-who'}, el('strong', {}, saved ? '本機保存' : '訪客'),
      el('small', {}, '作品存在這台裝置')),
    item(IC.home(), '我的家', '#homes'),
    item(IC.heart(), '收藏', '#homes?section=favorites'),
    ...accountDestinations.map(([page, label, icon]) => item(icon(), label, accountHref(page, selected))),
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

/* G3–G7 (NU3–NU7／NMU3–NMU7): one white column of four on a desktop, the same four as a bar at the bottom of a phone.
 * No board shows 收藏, 逛範例 or 說明 here, so they stay in the account menu of the pages outside this shell. */
const accountNav = () => [['homes', '我的家', IC.home], ['members', '家人與共用', IC.users], ['billing', '方案與帳單', IC.card], ['settings', '設定', IC.gear]];
// G0: a demo sign-in remembers only which way was pressed, on this device. Nothing is sent and no draft changes.
const DEMO_SIGN_IN_KEY = 'interior-design.demo-sign-in.v1';
const demoSignInWay = () => { try { return JSON.parse(localStorage.getItem(DEMO_SIGN_IN_KEY))?.way ?? null; } catch { return null; } };
const rememberDemoSignIn = way => { try { localStorage.setItem(DEMO_SIGN_IN_KEY, JSON.stringify({way})); } catch { /* the label is a convenience */ } };
/** Who is using the account pages: after the demo sign-in, the plan and the way in (NU3); before it, where the work is kept. */
function accountWho(project) {
  const way = project?.claimed && demoSignInWay();
  if (way) return ['你', (ownHomes().some(([, home]) => home.draft.unlocked) ? '進階方案' : '免費方案') + '・' + way + ' 登入'];
  return [project?.claimed ? '本機保存' : '訪客', '作品存在這台裝置'];
}
function accountShell(current, ...main) {
  const selected = accountProject();
  const [who, whoSub] = accountWho(selected);
  const items = cls => accountNav().map(([key, label, icon]) => el('a', {href:key === 'homes' ? '#homes' : accountHref(key, selected), class:cls,
    ...(current === key ? {'aria-current':'page'} : {})}, icon(), el('span', {}, label)));
  return el('div', {class:'dash-shell account-shell'},
    el('aside', {class:'dash-aside', 'aria-label':'我的家選單'},
      el('a', {href:'#entry', class:'dash-brand', 'aria-label':'空間設計・回首頁'}, brandMark(30), el('span', {}, '空間設計')),
      ...items('dash-nav-item'),
      el('div', {class:'account-who'}, el('span', {class:'home-avatar', 'aria-hidden':'true'}, '你'),
        el('span', {class:'account-who-text'}, el('b', {}, who), el('small', {}, whoSub)))),
    el('div', {class:'dash-main'}, ...main),
    el('nav', {class:'account-tabbar', 'aria-label':'我的家分頁'}, items('account-tab')));
}
/** The top of an account page: the title (and one line under it) on the left, the page's actions on the right.
 * On a phone the logo (home) sits before the title, as on NMU3. */
const accountTop = (title, sub, ...actionsRight) => el('div', {class:'dash-topbar'},
  el('a', {href:'#entry', class:'account-phone-brand', 'aria-label':'回首頁'}, brandMark(30)),
  el('div', {class:'dash-title'}, el('h1', {}, title), sub && el('p', {class:'dash-sub muted'}, sub)),
  el('div', {class:'dash-tools draft-import'}), ...actionsRight);
/** The people of a home. Only the person using this device: inviting family needs accounts (G5), not in this demo. */
const homePeople = () => el('span', {class:'home-people', role:'img', 'aria-label':'成員：你'}, el('span', {class:'home-avatar'}, '你'));
/** 「⋯」 on a card: 刪除空間. A home not stored yet (only in this tab, or waiting to be imported) cannot be deleted yet. */
function homeCardMenu(id, project) {
  const stored = project.rev > 0 && !project.waitingCopy && !project.fromSource;
  const menu = el('details', {class:'home-card-menu'},
    el('summary', {'aria-label':'「' + project.name + '」的更多操作', title:'更多操作'}, IC.more()),
    el('div', {class:'home-card-menu-list'}, stored
      ? el('button', {type:'button', class:'pill-btn home-delete-btn', onclick:() => { menu.open = false; confirmDeleteHome(id); }}, IC.trash(), '刪除空間')
      : el('small', {class:'muted'}, '這份還沒存進這台裝置，存好之後才能刪除。')));
  menu.addEventListener('toggle', () => {
    if (!menu.open) return;
    for (const other of screen.querySelectorAll('.home-card-menu[open]')) if (other !== menu) other.open = false;
  });
  return menu;
}
/** A home leaves this tab: its view, its place in 「上次的家」 and its cover go with it (the cover by the cover module's own sweep). */
function dropHome(id, project = projects.get(id)) {
  if (projects.get(id) === project) dropProject(id);
  if (project?.id === id) for (const [opId, owner] of [...owners]) if (owner === project) owners.delete(opId);
  try { sessionStorage.removeItem(VIEW_SESSION + id); localStorage.removeItem(VIEW_DEFAULT + id); } catch { /* the view is a convenience */ }
  for (const storage of [sessionStorage, localStorage]) {
    try { if (storage.getItem(LAST_HOME_KEY) === id) storage.removeItem(LAST_HOME_KEY); } catch { /* nothing remembered */ }
  }
  if (lastOpenedId === id) lastOpenedId = null;
  if (projectId === id) setProjectId('oak');
  pruneHomeThumbs();
}
/** Delete one home for good (the store refuses every later change of it, from any tab). Null: the store is unavailable. */
async function deleteHome(id) {
  const project = projects.get(id);
  const out = await draftStore.removeProject(id);
  if (out === null) return null;
  dropHome(id, project);
  announce();
  return out;
}
/** Ask first, with the home's name and what goes with it. Cancel (or Esc) changes nothing. */
function confirmDeleteHome(id) {
  const project = projects.get(id);
  if (!project) return;
  const state = project.draft;
  const rooms = (state.spaces ?? []).filter(space => space?.name);
  const versions = (state.history?.length ?? 0) + (state.future?.length ?? 0);   // undone steps (重做) go too
  const files = rooms.reduce((count, space) => count + (space.photos?.filter(item => item?.mediaId).length ?? 0)
    + (space.capturePhotos?.filter(item => item?.mediaId).length ?? 0), state.wholePlan?.mediaId ? 1 : 0);
  const what = [rooms.length ? rooms.length + ' 個空間（' + rooms.map(space => space.name).join('、') + '）' : '這個空間',
    versions ? versions + ' 次修改紀錄' : '', files ? files + ' 張照片或平面圖' : '', '3D 畫面和報價'].filter(Boolean).join('、');
  const status = el('p', {class:'home-delete-status', role:'status'});
  const cancel = el('button', {type:'button', class:'button secondary', onclick:() => dialog.close()}, '取消');
  const confirm = el('button', {type:'button', class:'button primary home-delete-confirm', onclick:async () => {
    confirm.disabled = cancel.disabled = true;
    status.textContent = '正在刪除…';
    const out = await deleteHome(id);
    if (out === null) {
      confirm.disabled = cancel.disabled = false;
      status.textContent = '現在刪不掉：這台裝置暫時存不進去。請再試一次。';
      return;
    }
    homesSaid = '已刪除「' + project.name + '」。';
    dialog.close();
  }}, '刪除');
  const dialog = el('dialog', {class:'home-delete-dialog', 'aria-labelledby':'home-delete-title', 'aria-describedby':'home-delete-body'},
    el('h2', {id:'home-delete-title'}, '刪除「' + project.name + '」？'),
    el('p', {id:'home-delete-body'}, what + '會從這台裝置刪除，不能復原。'),
    el('ul', {class:'home-delete-notes'},
      el('li', {}, '其他的家和收藏不受影響。'),
      el('li', {}, '作品只存在這台裝置，沒有雲端備份可以找回' + (project.claimed ? '（登入是示意）' : '') + '。'),
      state.unlocked && el('li', {}, '這個家的解鎖（示意，沒有實際付款）也會一起刪除。'),
      state.sent && el('li', {}, '示意送件的紀錄也會一起刪除；試玩版沒有真的寄給團隊。')),
    status,
    actions(cancel, confirm));
  dialog.addEventListener('cancel', event => { if (confirm.disabled) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (homesSaid) { render(false); screen.querySelector('.home-said')?.focus({preventScroll:true}); return; }
    screen.querySelector('.home-project[data-id="' + CSS.escape(id) + '"] .home-card-menu summary')?.focus({preventScroll:true});
  });
  screen.append(dialog);
  dialog.showModal();
  cancel.focus();
}

const accountDestinations = [
  ['members', '家人與共用', IC.user],
  ['billing', '方案與帳單', IC.list],
  ['settings', '設定', IC.shield],
];
const accountProject = () => {
  const homes = ownHomes();
  return (homes.find(([id]) => id === projectId) ?? homes[0])?.[1];
};
const accountHref = (page, project) => project ? href(page, project.id) : '#' + page;

/** G5–G7 sit in the same shell as 「我的家」 (NU5–NU7): the title and one line under it, then the page. */
function accountPage(page, project, sub, ...content) {
  const title = accountDestinations.find(([route]) => route === page)[1];
  // NMU5: on a phone 「家人與共用」 is titled 「<home>的成員」 and opens with 「‹」 back to 我的家 in place of the logo.
  const phoneTitle = page === 'members' && project && project.name + '的成員';
  const top = accountTop(phoneTitle ? [el('span', {class:'account-title-wide'}, title), el('span', {class:'account-title-phone'}, phoneTitle)] : title, sub);
  if (page === 'members') top.prepend(el('a', {href:'#homes', class:'account-phone-back', 'aria-label':'回我的家'}, '‹'));
  return accountShell(page, top,
    el('section', {class:'account-page-body account-' + page, 'aria-label':title}, content));
}

function accountCard(title, ...content) {
  return el('section', {class:'account-section'}, el('h2', {}, title), ...content);
}

function accountRow(title, detail, control) {
  return el('div', {class:'account-section-row'},
    el('div', {}, el('strong', {}, title), detail && el('small', {}, detail)), control);
}
/** A control the boards show whose service is not open in the demo: pressing it only says so, nothing is sent. */
const accountSoon = (label, said, text, className = 'account-link') => el('button', {type:'button', class:className,
  onclick:() => { said.textContent = '即將開放：' + text; }}, label);
const accountSaid = () => el('p', {class:'account-said muted', role:'status'});

let inviteRole = '可以改';   // G5: the role the next invite would give
function membersPage() {
  const project = accountProject();
  const said = accountSaid();
  const name = project ? project.name : '';
  return accountPage('members', project, '一起住的人一起決定。邀請的人不用付費，用你的方案。',
    el('div', {class:'account-members-grid'},
      el('section', {class:'account-member-list', 'aria-label':'成員'},
        el('div', {class:'account-member-head'}, el('h2', {}, project ? name + '的成員' : '作品成員'),
          el('small', {class:'muted'}, '人數上限待定')),
        project
          ? el('div', {class:'account-member'}, el('span', {class:'home-avatar', 'aria-hidden':'true'}, '你'),
              el('span', {class:'account-member-text'}, el('b', {}, '你'), el('small', {}, '擁有者，作品存在這台裝置')),
              el('span', {class:'account-member-role'}, '擁有者'))
          : [el('p', {class:'muted'}, '建立作品後即可在這裡查看。'), el('a', {href:'#entry', class:'button primary'}, '建立空間')]),
      el('section', {class:'account-invite', 'aria-labelledby':'account-invite-title'},
        el('h2', {id:'account-invite-title'}, '邀請一個人'),
        el('div', {class:'segmented account-invite-role', role:'group', 'aria-label':'邀請的權限'},
          ['可以改', '只能看'].map(role => button(role, refresh(() => { inviteRole = role; }), inviteRole === role, 'seg-btn'))),
        accountSoon('用 LINE 傳邀請', said, '試玩版還不能邀請家人，不會傳出任何訊息。', 'button primary account-line'),
        el('button', {type:'button', class:'button secondary account-copy', onclick:() => { said.textContent = '即將開放：試玩版還沒有邀請連結，沒有複製任何東西。'; }},
          IC.link(), '複製邀請連結'),
        said,
        el('small', {class:'muted account-invite-note'}, '「可以改」會動到設計、存成新版本；「只能看」能看 3D、報價和施工圖，不能改。連結 7 天後失效。'))));
}

function billingPage() {
  const project = accountProject();
  const trial = ownHomes().some(([, home]) => home.draft.unlocked);
  const planHref = href('pricing', project?.id ?? 'oak') + '&from=billing';
  const said = accountSaid();
  return accountPage('billing', project, null,
    el('div', {class:'account-billing-grid'},
      el('section', {class:'account-plan-card', 'aria-label':'目前方案'},
        el('div', {class:'account-plan-name'}, el('b', {}, trial ? '進階' : '免費'), pill(trial ? '試玩中' : '使用中', 'green')),
        el('p', {class:'muted'}, trial ? 'NT$200–300／月・預估・試玩不扣款' : '可以查看 3D 設計、平面圖與初步報價。'),
        el('div', {class:'account-plan-actions'}, el('a', {href:planHref, class:'button secondary account-pill'}, '換方案'),
          trial && accountSoon('取消訂閱', said, '試玩沒有訂閱，不用取消。', 'account-link muted'))),
      el('section', {class:'account-pay-card', 'aria-labelledby':'account-pay-title'},
        el('h2', {id:'account-pay-title'}, '付款方式'),
        el('p', {class:'account-pay-line'}, IC.card(), el('span', {}, '信用卡・末四碼 ••••（示意）')),
        el('small', {class:'muted'}, '發票：手機條碼載具（示意）'),
        accountSoon('更改', said, '試玩不收費，還不能設定付款方式。'))),
    said,
    el('section', {class:'account-records', 'aria-labelledby':'account-records-title'},
      el('h2', {id:'account-records-title'}, '付款紀錄'),
      trial
        ? el('div', {class:'account-record'}, el('span', {class:'muted'}, '試玩'), el('span', {}, '進階方案・試玩'), el('b', {}, 'NT$0'),
            accountSoon('電子發票', said, '試玩不收費，不會開發票。', 'account-link muted'))
        : el('p', {class:'muted'}, '目前沒有付款或發票')),
    el('small', {class:'muted account-billing-note'}, '價格待定。試玩不收費，也不會建立訂閱；作品和版本都會留在這台裝置。'));
}

const NOTIFICATION_PREVIEW_KEY = 'interior-design.notification-preview.v1';
function notificationPreviewSettings() {
  let settings;
  try { settings = JSON.parse(localStorage.getItem(NOTIFICATION_PREVIEW_KEY)); }
  catch { /* Use the defaults when preferences cannot be read. */ }
  return {design:settings?.design !== false, family:settings?.family !== false, team:settings?.team !== false};
}

function settingsPage() {
  const project = accountProject();
  const homes = ownHomes();
  const preferences = notificationPreviewSettings();
  const preferenceStatus = el('small', {role:'status'});
  const said = accountSaid();
  const way = project?.claimed && demoSignInWay();
  const option = (key, label, description) => {
    const input = el('input', {type:'checkbox', role:'switch', checked:preferences[key] ? '' : null, 'aria-label':label,
      onchange:event => {
        const input = event.currentTarget;
        const previous = notificationPreviewSettings();
        try {
          localStorage.setItem(NOTIFICATION_PREVIEW_KEY, JSON.stringify({...previous, [key]:input.checked}));
          preferenceStatus.textContent = '已儲存在此瀏覽器。';
        } catch {
          input.checked = previous[key];
          preferenceStatus.textContent = '無法儲存這項設定，請再試一次。';
        }
      }});
    return el('label', {class:'account-section-row account-preview-option'},
      el('span', {}, el('strong', {}, label), el('small', {}, description)), input);
  };
  const signIn = (provider, detail, action) => accountRow(provider, way === provider ? '示意登入' : detail,
    way === provider ? el('span', {class:'account-linked'}, '已連結') : accountSoon(action, said, '試玩版還不能連結 ' + provider + '，不會傳出任何資料。'));
  const backupStatus = el('small', {role:'status'});
  return accountPage('settings', project, null,
    el('div', {class:'account-settings-grid'},
      accountCard('登入方式',
        signIn('LINE', '用 LINE 登入', '連結'),
        signIn('Google', '多一種登入方式，換手機也找得回來', '連結'),
        signIn('Email', '收帳單和施工圖', '設定')),
      accountCard('通知',
        option('design', '3D、施工圖好了', '顯示設計與施工圖就緒的通知範例'),
        option('family', '家人改了設計', '有人存了新版本時通知我（共同編輯尚未開放）'),
        option('team', '團隊回覆', '丈量時間和正式報價的通知範例'), preferenceStatus),
      el('section', {class:'account-section account-privacy'}, el('h2', {}, '資料與隱私'),
        // 「我的資料」 is every home on this device: one draft file each (with its photos and plan).
        accountRow('下載我的資料', homes.length ? '照片、平面圖、每個版本和報價' : '建立作品後即可下載。',
          homes.length > 0 && el('button', {type:'button', class:'account-link', onclick:async event => {
            const control = event.currentTarget;
            control.disabled = true;
            // One file per home; each home's result is kept, so an earlier failure is not overwritten by a later success.
            const said = [];
            try {
              for (const [, home] of homes) {
                const one = el('span');
                backupStatus.textContent = '正在準備「' + home.name + '」的草稿檔。';
                await downloadDraft(home, one);
                said.push((homes.length > 1 ? '「' + home.name + '」：' : '') + one.textContent);
              }
            } finally { control.disabled = false; backupStatus.textContent = said.join(' '); }
          }}, '下載')),
        backupStatus,
        accountRow('匯入草稿檔', '把下載的草稿檔放回這台裝置',
          el('button', {type:'button', class:'account-link', onclick:() => screen.querySelector('.account-import input[type=file]')?.click()}, '匯入')),
        el('div', {class:'account-import draft-import'}),
        accountRow('刪除帳號', '所有家、照片和版本會一起刪除，無法復原',
          accountSoon('刪除', said, '試玩沒有帳號可刪；要刪一個家，到「我的家」卡片的「⋯」。', 'account-link account-danger')))),
    said);
}

function homesPage() {
  const section = new URLSearchParams(location.hash.split('?')[1] ?? '').get('section');
  const tab = section === 'favorites' ? 'favorites' : section === 'help' ? 'help' : 'spaces';
  const own = ownHomes();
  const said = homesSaid;
  homesSaid = '';

  const projectCard = ([id, project]) => {
    const state = project.draft;
    const status = homeStatus(state);
    const roomNames = state.spaces?.filter(space => space?.name).map(space => space.name) ?? [];
    const when = editedTime(state);
    const selectedPreset = state.quickDesign && stylePreset(mainStyle(state));
    const referencePhoto = (selectedPreset ? stylePictureSrc(selectedPreset.index, requestRoomType(state)) : null) ?? projectPhoto(stages.length - 1, {...state, room:activeSpace(state)?.room ?? state.room});
    // #117: the cover says where it comes from. The home's own 3D picture is shown whole (contain); without one (or when
    // it cannot be read), a style reference fills the same 3:2 frame, centred and never stretched, and is labelled so.
    const tag = el('span', {class:'home-project-tag', 'aria-hidden':'true'});
    const picture = el('img', {alt:'', decoding:'async', onerror:() => {
      if (visual.dataset.cover === '3d') showCover(null);
    }});
    const visual = el('div', {class:'home-project-visual'}, picture);
    function showCover(thumb) {
      visual.dataset.cover = thumb ? '3d' : 'reference';
      tag.textContent = thumb ? '你的 3D' : '風格參考圖';
      picture.alt = project.name + (thumb ? '・3D 畫面' : '・風格參考圖');
      picture.src = thumb || referencePhoto;
      if (!tag.parentNode) visual.append(tag);
    }
    draftStore.readHomeCover(id, project.gen).then(thumb => {
      if (!visual.isConnected || projects.get(id)?.gen !== project.gen) return;
      showCover(thumb);
    });
    return el('article', {class:'home-project', 'data-status':status, 'data-id':id},
      visual,
      el('div', {class:'home-project-info'},
        el('div', {class:'home-project-title'},
          el('a', {href:href('home', id), class:'home-project-link'}, project.name),
          pill(status, state.unlocked && !state.sent ? 'green' : 'linen')),
        el('small', {class:'home-project-time'}, (roomNames.length ? roomNames.join('、') : rooms[state.room] ?? looks[state.style] ?? looks[0])
          + '・' + (when ? editedAgo(when) + '改過' : '剛建立')),
        // AD-090: when this browser last downloaded the home's draft file.
        readBackup(localStorage, id).backedUpAt && el('small', {class:'home-project-backup'}, '上次備份 ' + editedAgo(readBackup(localStorage, id).backedUpAt)),
        el('div', {class:'home-project-foot'}, homePeople(), homeCardMenu(id, project))));
  };

  let top, body;
  if (tab === 'favorites') {
    const list = favoriteList();
    const lastOwn = [lastOpenedId, ...lastHomeRemembered()].find(id => id && projects.get(id)?.isNew) ?? own[0]?.[0];
    top = accountTop('收藏', '在「家具與材質」按過收藏的家具，存在這台裝置。');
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
    top = accountTop('說明');
    body = el('section', {id:'dash-help', class:'dash-panel home-section', tabindex:'-1'},
      el('h2', {}, '說明'),
      el('p', {class:'muted'}, '試玩使用固定格局、參考圖及示意價格。空間照片會送到 AI 讀圖服務判讀；自備家具的照片只記錄名稱，不會上傳。模擬送件不會聯絡團隊。試玩版尚未開放客服。'),
      el('p', {class:'muted'}, '還沒登入時，你做的空間存在這台裝置，最後一次使用後保留 ' + KEEP_MS / 86400000 + ' 天；收藏也只存在這台裝置。'),
      el('p', {class:'muted'}, '可查看方案和本機成員、設定通知範例及下載作品備份。正式帳號、家人邀請與付款尚未開放。'));
  } else {
    // NU3: every home at once, no status filters; the status is on each card.
    const note = deviceNote();
    top = accountTop('我的家', '每個家可以有好幾個空間，也可以邀家人一起看、一起改。',
      el('a', {href:'#entry', class:'dash-new-btn', 'aria-label':'新的家'}, IC.plus(), el('span', {class:'dash-new-label'}, '新的家')));
    body = el('section', {class:'stack home-section', 'aria-label':'我的家'},
      said && el('p', {class:'home-said', role:'status', tabindex:'-1'}, said),
      own.length > 0
        ? el('div', {class:'recent-homes'}, own.map(projectCard))
        : stateCard({icon:'home', tone:'plain', role:'note', className:'home-empty', title:'還沒有家',
            body:'點一下格局就能開始，大約 1 分鐘看到 3D。', actions:[el('a', {href:'#entry', class:'button secondary'}, '開始設計')]}),
      note && el('div', {class:'home-banner'}, IC.clock(), note));
  }
  return accountShell(tab === 'spaces' ? 'homes' : tab, top, body);
}

/* ===== G4 一個家 (NU4／NMU4): its rooms, the versions of one room, and the ways to family and a team =====
 * A room opens where it was left (its 3D or the editor). Versions are the room's own steps of the edit history: going
 * back is the editor's undo, so what comes after can still be taken back with 重做 there. */
let homeVersionAsk = null;   // {id, step, others}: going back would also undo later steps of other rooms
let homeVersionSaid = null;  // {id, text}: what going back did
function homePage() {
  const project = projects.get(projectId);
  const id = projectId;
  const state = draft;
  const spaces = (state.spaces ?? []).map((space, index) => [space, index]).filter(([space]) => space?.name);
  const space = activeSpace();
  const roomName = activeRoomName();
  const baseStyle = state.designStyles?.length ? DESIGN_STYLES[mainStyle(state)]?.[0] : null;
  const styleOf = room => roomEdits(room, state).style?.name ?? baseStyle ?? looks[state.style] ?? looks[0];
  const lastEdited = spaces.length > 1 && spaces.find(([item]) => item.id && item.id === state.lastEditedSpaceId)?.[1];
  const roomCard = (name, cost, index, scene) => el('a', {href:resumeHref(id, project), class:'home-room-card',
    onclick:() => { if (index != null) state.activeSpace = index; }},
    el('span', {class:'home-room-thumb'}, el('img', {src:scene, alt:'', loading:'lazy'})),
    el('span', {class:'home-room-text'}, el('b', {}, name), el('small', {},
      el('span', {class:'home-room-style'}, styleOf(state.spaces?.[index] ?? null) + '・'), cost),
      index != null && index === lastEdited && el('span', {class:'pill linen home-room-last'}, '上次編輯')));
  const roomCards = spaces.length
    ? spaces.map(([item, index]) => roomCard(item.name, estimateRange(quotedRoomCosts(item)), index, roomScene(item.room ?? state.room ?? 0)))
    : [roomCard(roomName, estimate(), null, projectPhoto(stages.length - 1, state))];
  const canAdd = state.unlocked && Boolean(state.spaces);
  const addRoom = canAdd
    ? el('button', {type:'button', class:'home-room-add', onclick:() => { newSpaceOpen = true; render(false); screen.querySelector('.new-space-panel input')?.focus({preventScroll:true}); }},
        IC.plus(), '加一個空間')
    : el('a', {href:href('unlock', id), class:'home-room-add'}, IC.plus(), el('span', {}, '加一個空間', el('small', {}, '解鎖後')));

  // The room's versions: v1 is the layout it started with, then each of its own steps; the newest is the current one.
  const key = space ? spaceKey(space) : null;
  const history = (state.history ?? []).filter(entry => !roomGone(entry, state));
  const inRoom = entry => !space || (entry.spaceId ? entry.spaceId === key : entry.space === state.activeSpace);
  const mine = history.map((entry, index) => ({...entry, step:index + 1})).filter(inRoom);
  const versions = [{step:mine.length ? mine[0].step - 1 : history.length, label:'第一版（' + (baseStyle ?? looks[state.style] ?? looks[0]) + '）', first:true}, ...mine];
  const backTo = version => {
    const others = history.slice(version.step).filter(entry => !inRoom(entry));
    if (others.length && !(homeVersionAsk?.id === id && homeVersionAsk.step === version.step)) {
      homeVersionAsk = {id, step:version.step, others};
      render(false);
      screen.querySelector('.home-version-ask button')?.focus({preventScroll:true});
      return;
    }
    homeVersionAsk = null;
    homeVersionSaid = {id, text:jumpToStep(version.step)};
    render(false);
    screen.querySelector('.home-versions [role=status]')?.focus({preventScroll:true});
  };
  const versionRow = (version, index) => {
    const current = index === versions.length - 1;
    const who = version.first ? '你' : version.source === 'ai' ? 'AI' : '你';
    return el('li', {class:'home-version' + (current ? ' current' : '')},
      el('b', {class:'home-version-n'}, 'v' + (index + 1)),
      el('span', {class:'home-avatar' + (who === 'AI' ? ' ai' : ''), 'aria-hidden':'true'}, who),
      el('span', {class:'home-version-text'}, el('span', {}, version.label),
        el('small', {}, who + '・' + (version.first ? '系統配置' : editedAgo(version.at) || '更早'))),
      current ? pill('目前版本', 'green')
        : el('button', {type:'button', class:'text-link home-version-back', 'aria-label':'回到 v' + (index + 1) + '：' + version.label, onclick:() => backTo(version)}, '回到這版'));
  };
  const ask = homeVersionAsk?.id === id && versions.some(version => version.step === homeVersionAsk.step) && el('div', {class:'home-version-ask', role:'alertdialog', 'aria-label':'回到舊版'},
    el('p', {}, '回到這版，也會一起復原之後在其他空間的 ' + homeVersionAsk.others.length + ' 個修改（例如「' + homeVersionAsk.others[0].label + '」）。之後都能在編輯頁按「重做」拿回來。'),
    actions(button('一起回到這版', () => backTo(versions.find(version => version.step === homeVersionAsk.step)), null, 'button primary'),
      button('取消', () => { homeVersionAsk = null; render(false); }, null, 'button secondary')));
  const saidVersion = homeVersionSaid?.id === id ? homeVersionSaid.text : '';

  // NU4: 邀請家人 opens 「家人與共用」 for this home, where the invite panel is (G5).
  const invite = () => el('a', {href:accountHref('members', project), class:'button secondary home-invite'}, IC.link(), '邀請家人');
  const team = () => el('a', {href:href('team-connect', id) + '&from=home', class:'button primary home-team'}, IC.chat(), '連結設計團隊');
  return accountShell('homes',
    el('div', {class:'dash-topbar home-top'},
      el('a', {href:'#homes', class:'home-back', 'aria-label':'回我的家'}, '‹', el('span', {}, '我的家')),
      el('div', {class:'dash-title'}, el('h1', {}, project.name)),
      homePeople(), invite(), team()),
    el('section', {class:'home-rooms', 'aria-labelledby':'home-rooms-title'},
      el('h2', {id:'home-rooms-title'}, '空間'),
      el('div', {class:'home-room-grid'}, roomCards, addRoom),
      newSpaceOpen && canAdd && newSpaceForm(() => { newSpaceOpen = false; render(false); screen.querySelector('.home-room-add')?.focus({preventScroll:true}); }, id)),
    el('section', {class:'home-versions', 'aria-labelledby':'home-versions-title'},
      el('div', {class:'home-versions-head'}, el('h2', {id:'home-versions-title'}, roomName + '的版本'),
        el('small', {class:'muted'}, state.unlocked ? '每次修改都會自動存一版，隨時可以回去' : '解鎖後，每次修改都會自動存一版，可以回到舊版')),
      el('ol', {class:'home-version-list', reversed:''}, [...versions.map(versionRow)].reverse()),
      ask,
      saidVersion && el('p', {class:'muted', role:'status', tabindex:'-1'}, saidVersion)),
    el('div', {class:'home-phone-actions'}, invite(), team()));
}

// ===== SCANNING PAGE (N15_Reading) =====
function scanningPage() {
  const cancelPage = draft.source || draft.roomSizes.size ? 'read' : 'space';
  const cancel = () => {
    putDraft('pendingSource', null);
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
      putDraft('houseAge', name);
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
    putDraft('roomOutside', null);
  } else if (fit.code === 'furniture_outside') {
    // A companion outside with its main piece is named once, by the main piece.
    const listed = new Set(fit.outside.map(p => p.instanceId));
    putDraft('roomOutside', {space:space ? spaceKey(space) : null, pieces:fit.outside
      .filter(p => !listed.has(placementTarget(target.edits, p.instanceId, catalog)?.attachedTo))
      .map(p => ({...p, name:name(p.instanceId)}))});
  }
  if (onDraft(space)) mirrorColourways();
  if (notes.length) putDraft('sizeNotice', notes.join(' '));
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
  const colours = colourways(space);
  const converted = convertFirstEdit({room, edits, beforeEdits:before.edits, colours, beforeColours:{sofa:Boolean(before.sofa), chair:Boolean(before.chair)},
    style:draft.style, catalog});
  if (!converted.ok) {
    console.warn(converted.reason === 'pieces differ' ? 'RoomState v2 conversion skipped: pieces differ' : 'RoomState v2 conversion skipped', converted.detail);
    return;
  }
  target.edits = converted.edits;
  if (room.space === '客廳') keepProductColourways(target, colours);
  target.editsBaseline = converted.baseline;
  delete target.editsCreated;
  if (Object.keys(converted.sketches).length) target.ownSketches = {...target.ownSketches, ...converted.sketches};
  if (space && !onDraft(space)) delete space.colourways;
  (draft.catalogRevisionCreated ?? putDraft('catalogRevisionCreated', catalog.revision));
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
  putDraft('roomOutside', null);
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
  return snapshotOf(roomEdits(space), colourways(space), draft.materialTier, pickedColourways(space));
}
function restoreSnapshot(space, snap) {
  const target = editsTarget(space);
  target.edits = restoredEdits(target.edits, snap);
  if (snap.edits?.v === 2) {
    // A step taken while a trial product stood in for the sofa or chair kept that piece's fabric (v2Colourways).
    if (snap.sofa !== undefined && livingTarget(space)) target.productColourways = {sofa:Boolean(snap.sofa), chair:Boolean(snap.chair)};
    if (onDraft(space)) mirrorColourways();
  } else if (livingTarget(space)) {
    // Snapshots taken before picks were part of them (no `picked`): as when such a draft is opened, a colourway off the
    // style's own was picked (#76).
    for (const key of ['sofa', 'chair']) {
      const picked = snap.picked ? snap.picked.includes(key) : Boolean(snap[key]) !== styleColourway(key, draft);
      setColourway(space, key, picked ? Boolean(snap[key]) : null);
    }
  }
  // Snapshots taken before the price step was part of them have no `tier`: the step stays as it is.
  if (snap.tier !== undefined) putDraft('materialTier', snap.tier);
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
  bumpDraft('layoutVersion');
  if (space) putDraft('lastEditedSpaceId', spaceKey(space));   // saved with the design: a new tab opens this room (#76)
  setDraft(recordStep(draft.history, {space:spaceIndexOf(space), spaceId:space ? spaceKey(space) : null, before, after:snapshot(space), label, source, at:Date.now()}));
  putDraft('confirmReset', false);
  putDraft('sizeNotice', null);   // the size-check sentence is told once, until the next edit
  putDraft('historyNotice', null);   // so is the conversion's 「之前的復原步驟已清除」 (D10 a)
  return changeNote({before:costBefore, after:sumCosts(currentCosts(space)), rulesBefore, rulesAfter:ruleTitles()});
}
/** The single write path for the panel, the plan, the keyboard, the 3D view and the AI. */
function runCommand(asked, {source = 'user', space = activeSpace()} = {}) {
  const room = editRoom(space);
  const cmd = toV2Command(asked, editsTarget(space).edits, placementCatalog());
  const legacy = Boolean(legacyPiece(space, cmd.target));
  const verdict = checkEdit(room, cmd, {legacy});
  if (!verdict.ok) return {ok:false, message:verdict.reason};
  const {final} = verdict;
  const label = editLabel(asked, cmd, room);
  const before = backendBefore(space);
  const note = commit(space, label, source, () => {
    const edits = roomEdits(space);
    const target = editsTarget(space);
    const step = applyEditStep({room, edits, cmd, final, legacy, living:livingTarget(space), locked:edits.locked, style:draft.style,
      baseline:target.editsBaseline});
    if (step.kind === 'colourway') {
      // v1: the living room's sofa and chair keep their photo-backed colourways (and pricing) on the draft.
      setColourway(space, step.key, step.changed);
      Object.assign(edits, step.patch);
      return;
    }
    for (const [key, changed] of Object.entries(step.colourways ?? {})) setColourway(space, key, changed);
    if (step.sketch) target.ownSketches = {...target.ownSketches, [step.sketch.id]:step.sketch.sketch};
    target.edits = step.edits;
  });
  // The same command goes to room-edit (AD-004 stage 2), in the background, right after it is applied here.
  backendPush(space, {action:'apply', commands:[final], source:source === 'ai' ? 'ai' : 'owner'}, before);
  return {ok:true, message:[label + '。', ...verdict.warnings, note].join(' ')};
}
// A step made in a room that is no longer in the home (a new floor plan replaced it, #76) has nothing to go back to:
// undo and redo skip it, so it never lands on another room that took its place.
const roomGone = (entry, state = draft) => Boolean(entry?.spaceId) && Array.isArray(state.spaces) && !state.spaces.some(item => item?.id === entry.spaceId);
function dropGoneRoomSteps() {
  if ([...(draft.history ?? []), ...(draft.future ?? [])].some(entry => roomGone(entry))) {
    setDraft({history:(draft.history ?? []).filter(entry => !roomGone(entry)), future:(draft.future ?? []).filter(entry => !roomGone(entry))});
  }
}
function undoEdit(redo = false) {
  dropGoneRoomSteps();
  const step = undoStep(draft.history, draft.future, redo);
  if (!step) return '';
  const {entry} = step;
  // The room the step was made in, found by its id when rooms were added or reordered since.
  const space = entry.spaceId ? draft.spaces?.find(item => item?.id === entry.spaceId) : spaceAt(entry.space);
  const before = backendBefore(space);
  restoreSnapshot(space, redo ? entry.after : entry.before);
  // Undo and redo are project-wide on the server too; a step that changed no furniture (a colourway) is not sent.
  backendPush(space, {action:redo ? 'redo' : 'undo'}, before);
  setDraft({history:step.history, future:step.future});
  bumpDraft('layoutVersion');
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
  selectPiece(key);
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
    putDraft('editPlanCentre', {x:cx, y:cy});
    plan.setAttribute('viewBox', `${cx - width / 2} ${cy - height / 2} ${width} ${height}`);
  };
  const applyZoom = (index, {keep = false} = {}) => {
    zoomIndex = Math.max(0, Math.min(zoomSteps.length - 1, index));
    putDraft('editZoomIndex', zoomIndex);
    const factor = zoomSteps[zoomIndex];
    level.textContent = Math.round(factor * 100) + '%';
    zoomButtons[0].disabled = zoomIndex >= zoomSteps.length - 1;
    zoomButtons[1].disabled = zoomIndex <= 0;
    // 100% is the whole room with its dimension labels; only a closer view centres on the selected piece.
    if (factor <= 1) {
      view = null;
      putDraft('editPlanCentre', null);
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
    putDraft('editMessage', result.message);
    if (result.ok) { putDraft('editItem', key); putDraft('pieceActive', true); }
    render(false);
    screen.querySelector('[data-piece="' + CSS.escape(key) + '"]')?.focus({preventScroll:true});
  };
  // A refused change is explained in the panel too (the plan's status line is hidden on phones).
  const refused = (key, message) => {
    putDraft('editMessage', message);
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
    onclick:() => { putDraft('hintOpen', hint.hidden); hint.hidden = !hint.hidden; help.setAttribute('aria-expanded', String(!hint.hidden)); }}, '?');
  const seen = () => { if (draft.hintSeen && !draft.hintOpen) return; putDraft('hintSeen', true); putDraft('hintOpen', false); hint.hidden = true; help.setAttribute('aria-expanded', 'false'); };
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
    putDraft('editMessage', result.ok ? result.message : result.message + '（可以點物件庫的項目，讓系統找空位）');
    if (result.ok) showToast(result.message);
    render(false);
  });
  const fallBack = () => {
    if (editScene !== own) return;
    disposeEditScene();
    putDraft('editMode', 'plan');
    putDraft('editMessage', '這台裝置無法顯示 3D，改用平面編輯；修改一樣會同步到 3D、施工圖與報價。');
    if (location.hash.startsWith('#edit')) render(false);
  };
  const onCover = saveHomeCover(projectId, container);
  queueMicrotask(async () => {
    try {
      const {mountRoom3D} = await loadModel();
      if (editScene !== own || !container.isConnected) return;
      own.api = mountRoom3D(container, look, 'A', room, fallBack, draft.zoomIndex, {
        mode:'orbit', editable:true,
        onZoom:result => {
          putDraft('zoomIndex', result.index);
          zoomLevel.textContent = Math.round(result.factor * 100) + '%';
          zoomOut.disabled = result.atMin;
          zoomIn.disabled = result.atMax;
        },
        validate:cmd => validateEdit(editScene?.room ?? room, cmd),
        dragValidate:() => dragValidator(editScene?.room ?? room),
        onCommand:cmd => {
          seen();
          const result = runCommand(cmd);
          putDraft('editMessage', result.message);
          if (result.ok && cmd.target) putDraft('editItem', cmd.target);
          render(false);
        },
        onSelect:selected => {
          if (!selected) { own.deselected = draft.editItem; putDraft('pieceActive', false); screen.querySelector('.float-tools')?.setAttribute('hidden', ''); return; }
          seen();
          own.deselected = null;
          selectEditorPiece(selected);
        },
        onContextMenu:(target, at) => {
          putDraft('editItem', target);
          putDraft('menu', {target, x:at?.x, y:at?.y});
          render(false);
          screen.querySelector('.ctx-menu [role=menuitem]')?.focus({preventScroll:true});
        },
        onPinClick:id => {
          putDraft('panelTab', '檢查');
          putDraft('focusFinding', id);
          render(false);
          screen.querySelector('#finding-' + CSS.escape(id))?.scrollIntoView({block:'nearest'});
        },
        onReject:(cmd, result) => {
          notice.textContent = result.reason;
          setTimeout(() => { if (notice.textContent === result.reason) notice.textContent = ''; }, 5000);
          putDraft('editMessage', result.reason);
          render(false);
        },
      });
      if (onCover) own.api.requestCover?.(onCover);
      const zoom = delta => {
        const {index, atMin, atMax} = own.api.zoomBy(delta);
        putDraft('zoomIndex', index);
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
  putDraft('aiText', text);
  putDraft('aiTextScope', text ? scope : null);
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
  putDraft('aiPlan', null);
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
    putDraft('aiApplied', {count, space:plan.space, version:draft.layoutVersion});
    if (lastTarget) putDraft('aiLastTarget', lastTarget);
  }
  putDraft('aiText', '');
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
    putDraft('editMessage', AI_DROPPED[outcome] ?? '');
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
    [[false, '準確'], [true, '快速']].map(([fast, name]) => button(name, () => { putDraft('aiFast', fast); render(false); }, Boolean(draft.aiFast) === fast, 'seg-btn')));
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
          putDraft('aiApplied', null);
          putDraft('editMessage', '已復原 AI 修改。');
          render(false);
          screen.querySelector('.edit-message')?.focus({preventScroll:true});
        }, null, 'secondary pill-btn')));
  }
  if (!plan) return stack(form, mode, speed);
  // U5: last-target context badge
  const lastTargetBadge = draft.aiLastTarget && el('div', {class:'ai-last-target'},
    el('small', {}, '沿用上一句的對象：' + (draft.aiLastTarget.name ?? draft.aiLastTarget)),
    el('button', {type:'button', class:'icon-btn', 'aria-label':'清除上一句對象', onclick:() => { putDraft('aiLastTarget', null); render(false); }}, '×'));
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
                  changeDraft($draft => ($draft.aiPlan.items[index] = {...item, cmd:alt.cmd, ok:true, pick:true, reason:'', warnings:[], label:describeEdit(alt.cmd, room)}));
                  if (editScene?.api) syncEditScene(editScene.room);
                  render(false);
                }, null, 'pill-btn secondary')
              : button('手動拖曳', () => {
                  if (item.cmd?.target) { putDraft('editItem', item.cmd.target); putDraft('panelTab', '選中'); }
                  putDraft('aiPlan', null);
                  render(false);
                }, null, 'pill-btn secondary')));
      }
      const delta = cmdPriceDelta(item.cmd);
      return el('li', {},
        el('label', {class:'ai-pick'},
          el('input', {type:'checkbox', ...(item.pick ? {checked:''} : {}),
            onchange:event => {
              changeDraft($draft => ($draft.aiPlan.items[index].pick = event.target.checked));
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
          putDraft('editItem', teach.shortcut.key);
          putDraft('panelTab', '選中');
          putDraft('editTab', '換材質');
          putDraft('pieceActive', true);
          putDraft('aiPlan', null);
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
      button('不要了', () => { putDraft('aiPlan', null); putDraft('aiText', ''); render(false); screen.querySelector('.edit-form input')?.focus({preventScroll:true}); }, null, 'secondary'),
      okCount > 0 && el('button', {type:'button', class:'primary', ...(pickCount === 0 ? {disabled:''} : {}), onclick:() => {
        putDraft('editMessage', applyAiPlan());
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
/** The result shows the leading project style. The editor and photo preview put a style applied to this room first. */
const shownStyleName = (space = activeSpace(), {applied = false} = {}) => (applied ? roomEdits(space).style?.name : null)
  ?? ((space?.generatedFinishes || draft.quickDesign) && draft.designStyles?.length ? DESIGN_STYLES[mainStyle(draft)][0] : null)
  ?? (applied ? roomStyleLabel(space) : looks[draft.style]);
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
  putDraft('toast', {message, undoable, at:Date.now()});
}
/** Go to step n of the edit history (0 = the system layout), back with undo or forward with redo. */
function jumpToStep(n) {
  dropGoneRoomSteps();   // n counts the steps as listed, without those of rooms that are gone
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
  if (key === 'd') { const result = duplicateSelected(); putDraft('editMessage', result.message); if (result.ok) showToast(result.message); }
  else putDraft('editMessage', undoEdit(event.shiftKey) || (event.shiftKey ? '沒有可以重做的。' : '沒有可以復原的。'));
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
    putDraft('moreOpen', false); putDraft('confirmReset', false);
    document.querySelector('.more-menu')?.remove();
    document.querySelector('.more-btn')?.setAttribute('aria-expanded', 'false');
  }
  if (draft.historyOpen && !event.target.closest?.('.history-pop, .history-toggle')) {
    putDraft('historyOpen', false);
    document.querySelector('.history-pop')?.remove();
    document.querySelector('.history-toggle')?.setAttribute('aria-expanded', 'false');
  }
  if (!draft.menu || event.target.closest?.('.ctx-menu')) return;
  putDraft('menu', null);
  document.querySelector('.ctx-menu')?.remove();
}, true);
// Escape closes the history list wherever the focus is.
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && draft.moreOpen) {
    putDraft('moreOpen', false); putDraft('confirmReset', false);
    document.querySelector('.more-menu')?.remove();
    const btn = document.querySelector('.more-btn');
    btn?.setAttribute('aria-expanded', 'false');
    btn?.focus();
    return;
  }
  if (event.key !== 'Escape' || !draft.historyOpen) return;
  putDraft('historyOpen', false);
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
    putDraft('aiPlan', null);
    putDraft('aiText', '');
    putDraft('aiApplied', null);
    putDraft('aiOpen', false);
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
  const styleLabel = shownStyleName(space, {applied:true});
  const items = editableItems(room);
  const surfaces = lib() ? SURFACES.filter(t => !t.startsWith('cabinet:') || !roomLayout(room).layout.noCabinet || ['廚房','衛浴'].includes(room.space))
    .map(key => ({key, label:SURFACE_NAMES[key], surface:true, piece:null, finish:true, variants:[], materials:[], movable:false, removable:false})) : [];
  const range = values => values[0] === values[1] ? values[0] + ' 萬' : price(values);
  const signed = values => (values[0] + values[1] >= 0 ? '＋' : '－') + range(values.map(Math.abs)) + '・示意';
  const all = [...items, ...surfaces];
  const item = all.find(entry => entry.key === draft.editItem) ?? items.find(entry => !entry.finish && entry.piece) ?? items[0];
  putDraft('editItem', item.key);
  if (!PANEL_TABS.includes(draft.panelTab)) putDraft('panelTab', PANEL_TABS[0]);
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
  // #217: the trial catalogue is read from /api/curate-space; without it the board offers the 示意款 only.
  const canSwapCatalog = !designServiceOff && living && Boolean(item.piece) && !removed && ['sofa','table','chair'].includes(item.key);
  const quickCatalog = draft.quickDesign && canSwapCatalog;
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
    putDraft('editMessage', result.message);
    if (result.ok) {
      showToast(result.message);
      if (lib() && cmd.op === 'material') putDraft('prefs', learnFromCommand(lib(), window.HB_RECO, draft.prefs, cmd));
    }
    rerender(selector);
    return result;
  };
  const pick = (key, tab = '選中') => { putDraft('editItem', key); putDraft('panelTab', tab); putDraft('editTab', ''); putDraft('menu', null); putDraft('editMessage', ''); putDraft('pieceActive', true); editScrolled = ''; };
  const baseVariant = key => (key === 'sofa' && draft.style === 1) || (key === 'chair' && draft.style === 2) ? 1 : 0;
  // Move the live controls into the top layer so catalogue updates and selection
  // keep using the same handlers. A successful edit redraws the room and closes it.
  function openSwapSheet(section = '換一款', selected = item) {
    pick(selected.key);
    putDraft('editTab', section);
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
  // E3 (NE1_Edit／NME1_Edit): the quick flow's editor is the board's one screen. The full tools below stay with older
  // drafts, and 更多 → 所有工具 (&tools=all) opens them for this project until the page reloads; nothing is saved.
  // The board marks its own history entry, so the browser's back from the full editor returns to the board (#176),
  // while a page that sends the full editor back to #edit (採納, 放自己的) adds a new entry and keeps every tool.
  if (new URLSearchParams(location.hash.split('?')[1] ?? '').get('tools') === 'all') fullEditorProject = projectId;
  else if (fullEditorProject === projectId && window.history.state?.board === projectId) fullEditorProject = null;
  if (draft.quickDesign && space && fullEditorProject !== projectId) {
    if (window.history.state?.board !== projectId) window.history.replaceState({...window.history.state, board:projectId}, '');
    return boardEditor();
  }

  /* ---------------- stage: top bar, view, floating tools, menu, toast, AI ---------------- */
  const views = [['3d','3D'], ['plan','平面'], ...(living ? [['photo','照片']] : []), ...(homeOverviewAvailable() ? [['home','整戶']] : [])];
  if (!views.some(([key]) => key === draft.editMode)) putDraft('editMode', '3d');
  // #112 整戶: the whole home with this room marked; a room picked there opens in the 3D view, ready to edit.
  const openHomeRoom = index => {
    if (index !== draft.activeSpace) {
      putDraft('activeSpace', index);
      useSelectedSpace();
      setDraft({editItem:undefined, pieceActive:false, menu:null, editTab:'', editMessage:''});
    }
    putDraft('editMode', '3d');
    rerender('.edit-views button[aria-pressed="true"]');
  };
  const spot = (entry, left, top, tagLeft = false) => el('button', {
    type:'button', class:'edit-spot' + (tagLeft ? ' tag-left' : ''), 'aria-label':'選' + entry.label,
    'aria-pressed':String(draft.editItem === entry.key), style:`left:${left};top:${top}`,
    onclick:() => { pick(entry.key); putDraft('editTab', '換一款'); rerender('.edit-spot[aria-pressed="true"]'); },
  }, el('span', {class:'spot-tag', 'aria-hidden':'true'}, entry.label));
  const photoStage = () => el('div', {class:'edit-photo-layer'},
    el('img', {src:projectPhoto(), alt:'客廳・風格參考照片'}),
    ...[['sofa','47%','80%'], ['cabinet','13%','62%'], ['table','30%','86%'], ['chair','82%','65%', true]]
      .filter(([key]) => items.some(entry => entry.key === key)).map(([key, left, top, tagLeft]) => spot(items.find(entry => entry.key === key), left, top, tagLeft)),
    el('div', {class:'stage-pill'}, '參考照片：沙發、單椅的款式會換照片；位置與加減請看平面或 3D'));
  const visual = draft.editMode === '3d' ? editModelStage(room, roomLookBase())
    : draft.editMode === 'home' ? homeOverview({className:'edit-home', onPick:openHomeRoom})
    : draft.editMode === 'photo' ? photoStage() : arrangementStage(draft.pieceActive && item.piece ? item.key : null);
  const history = (draft.history ?? []).filter(entry => !roomGone(entry)), future = (draft.future ?? []).filter(entry => !roomGone(entry));
  // One toolbar row: views · style · undo / redo (icons, what they do in the tooltip) · 紀錄 · checks · ⋯.
  const nextUndo = history.length ? '復原：' + history.at(-1).label : '沒有可以復原的';
  const nextRedo = future.length ? '重做：' + future.at(-1).label : '沒有可以重做的';
  const iconBtn = (icon, label, tip, act, cls = '') => el('button', {type:'button', class:'icon-btn ' + cls, 'aria-label':label, title:tip, onclick:act}, icon);
  const undoBar = el('div', {class:'edit-history undo-bar', role:'group', 'aria-label':'復原與重做'},
    iconBtn(IC.undo(), '復原上一步', nextUndo + '（⌘/Ctrl+Z）', () => { putDraft('editMessage', undoEdit()); rerender('.undo-bar button'); }),
    iconBtn(IC.redo(), '重做', nextRedo + '（⌘/Ctrl+Shift+Z）', () => { putDraft('editMessage', undoEdit(true)); rerender('.undo-bar button'); }),
    (history.length + future.length) > 0 && el('button', {type:'button', class:'history-toggle', 'aria-expanded':String(Boolean(draft.historyOpen)),
      'aria-controls':'history-pop', title:'修改紀錄', onclick:() => { putDraft('historyOpen', !draft.historyOpen); putDraft('moreOpen', false); rerender('.history-toggle'); }},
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
      if (target.finding) findingTarget = putDraft('reviewFollow', target.prefix + target.finding.id);
      go(target.page);
      return;
    }
    putDraft('panelTab', '檢查');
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
        putDraft('moreOpen', false); putDraft('confirmReset', false);
        document.querySelector('.more-menu')?.remove();
        document.querySelector('.more-btn')?.setAttribute('aria-expanded', 'false');
        openSpaceEditor(() => render(false));
      }},
      el('span', {class:'ctx-icon'}, IC.ruler()), el('span', {class:'ctx-label'}, '修改空間')),
    el('div', {class:'ctx-group', role:'group'},
      draft.confirmReset
        ? el('div', {class:'reset-confirm', role:'alert'}, el('small', {}, '確定全部回到系統配置？可以再按復原拿回來。' + (roomEdits().locked.length
            ? '鎖定的 ' + roomEdits().locked.length + ' 件會維持原樣；要一起重設，請先在「物件」清單解除鎖定。' : '')),
            button('確定全部重設', () => { putDraft('moreOpen', false); putDraft('editMessage', runCommand({op:'reset', scope:'room'}).message); rerender('.undo-bar button'); }, null, 'danger-btn'),
            button('取消', () => { putDraft('confirmReset', false); rerender('.more-btn'); }, null, 'secondary'))
        : el('button', {type:'button', role:'menuitem', class:'ctx-item danger', onclick:() => { putDraft('confirmReset', true); rerender('.reset-confirm button'); }},
            el('span', {class:'ctx-icon'}, IC.trash()), el('span', {class:'ctx-label'}, '全部重設'))),
  ];
  const more = el('div', {class:'more-wrap'},
    el('button', {type:'button', class:'icon-btn more-btn', 'aria-label':'更多', title:'更多', 'aria-haspopup':'menu', 'aria-expanded':String(Boolean(draft.moreOpen)),
      onclick:() => { putDraft('moreOpen', !draft.moreOpen); putDraft('historyOpen', false); if (!draft.moreOpen) putDraft('confirmReset', false); rerender('.more-btn'); }}, IC.more()),
    draft.moreOpen && el('div', {class:'ctx-menu more-menu', role:'menu', 'aria-label':'更多'}, ...moreItems.filter(Boolean)));
  const topBar = el('div', {class:'edit-topbar'},
    el('div', {class:'segmented edit-views', role:'group', 'aria-label':'編輯畫面'},
      views.map(([key, name]) => button(name, refresh(() => { putDraft('editMode', key); if (key === 'home') setDraft({pieceActive:false, menu:null}); }), draft.editMode === key, 'seg-btn'))),
    lib() && el('span', {class:'style-badge', title:fitText}, el('small', {}, '風格'), el('strong', {}, styleLabel)),
    undoBar, el('span', {class:'topbar-spacer'}), checkLight, more);
  const replace = room.edits.v === 2 ? [] : needsReplacing(room);
  // D8 (a): a v2 room keeps every position on a new room size; pieces more than half outside wait for the owner.
  const outside = room.edits.v === 2 && draft.roomOutside?.space === (space ? spaceKey(space) : null) ? draft.roomOutside.pieces : [];
  // Floating tools above the selected piece (projected from 3D); docked at the bottom centre near an edge, in plan view,
  // or when the piece cannot be located. Named, so it is clear what they act on. Hidden while nothing is selected.
  const floating = draft.editMode !== 'home' && draft.pieceActive && item.piece && !item.surface && !locked && el('div', {class:'float-tools docked', role:'toolbar', 'aria-label':'選中物件的工具：' + item.label},
    el('strong', {class:'float-name'}, item.label),
    item.movable && button('轉 90°', () => run({op:'rotate', target:item.key, ry:(item.piece.turn ?? 0) + Math.PI / 2}, '.float-tools button'), null, 'pill-btn'),
    (quickCatalog || shapes.length > 1 || oneShape(item)) && button(quickCatalog ? '換家具' : '換款', () => {
      if (phone()) return openSwapSheet(quickCatalog ? '換一件' : swapSection(item));
      if (quickCatalog) {
        pick(item.key);
        putDraft('editTab', '換一件');
        rerender('.catalog-product:enabled');
        return;
      }
      if (shapes.length > 1) return run({op:'swap', target:item.key, variant:(variantNow + 1) % shapes.length}, '.float-tools button');
      pick(item.key);
      putDraft('editTab', '換一款');
      rerender('.edit-section[data-section="換一款"] button, .edit-section[data-section="換一款"] a');
    }, null, 'pill-btn swap-trigger'),
    (item.key.startsWith('added:') || item.key.startsWith('own:')) && button('複製', () => { const r = duplicateSelected(space); putDraft('editMessage', r.message); if (r.ok) showToast(r.message); rerender('.float-tools button'); }, null, 'pill-btn'),
    button('更多…', () => { putDraft('menu', {target:item.key}); rerender('.ctx-menu [role=menuitem]'); }, null, 'pill-btn'),
    item.removable && el('button', {type:'button', class:'pill-btn float-remove', 'aria-label':'拿掉這件', title:'拿掉這件',
      onclick:() => run({op:'remove', target:item.key}, '.edit-views button')}, IC.trash()));
  if (floating && draft.editMode === '3d') followPiece(floating, item.key);
  const toast = draft.toast && Date.now() - draft.toast.at < 6000 && el('div', {class:'edit-toast', role:'status'},
    el('span', {}, draft.toast.message.split(' ')[0]),
    draft.toast.undoable && button('復原這一步', () => { putDraft('toast', null); putDraft('editMessage', undoEdit()); rerender('.undo-bar button'); }, null, 'pill-btn'));
  if (toast) setTimeout(() => { if (toast.isConnected) { toast.remove(); putDraft('toast', null); } }, Math.max(0, 6000 - (Date.now() - draft.toast.at)));
  const showReviewAdoption = reviewAdoption?.project === projectId && reviewAdoption.space === space?.id && reviewAdoption.message === draft.editMessage;
  if (!showReviewAdoption) reviewAdoption = null;
  const stage = el('div', {class:'media edit-stage edit-stage-' + draft.editMode},
    topBar, showReviewAdoption && el('p', {class:'edit-message edit-review-status', role:'status', tabindex:'-1'}, draft.editMessage), visual,
    replace.length > 0 && el('div', {class:'edit-replace', role:'alert'}, '房間尺寸變了，這幾件需要重新擺：' + replace.join('、'),
      button('還原家具位置', () => run({op:'reset', scope:'positions'}, '.edit-views button'), null, 'secondary')),
    outside.length > 0 && el('div', {class:'edit-replace', role:'alert'}, '房間尺寸變了，這幾件有一半以上在房間外：' + outside.map(p => p.name).join('、'),
      button('全部拉回房間內', () => { putDraft('editMessage', resolveOutside(space, false)); rerender('.edit-views button'); }, null, 'secondary'),
      outside.some(p => p.removable) && button('拿掉這幾件', () => { putDraft('editMessage', resolveOutside(space, true)); rerender('.edit-views button'); }, null, 'secondary')),
    floating, contextMenu(), historyPopover(), toast,
    !phone() && draft.editMode !== 'home' && editTools(),
    !phone() && draft.panelTab !== PANEL_TABS[0] && aiDock(styleLabel));
  // Give the mobile tools their own row so none of them cover a piece or a photo hotspot.
  if (phone() && draft.editMode !== 'home') stage.insertBefore(editTools(), visual);

  /* ---------------- C3 tools: 移動／加家具／上傳／拍照／手繪, and how far the chosen piece is from a wall ---------------- */
  function editTools() {
    const adding = draft.panelTab === '物件';
    const toOwn = start => () => { putDraft('ownStart', start); go('own'); };
    const piece = draft.pieceActive && item.movable && !item.surface ? item.piece : null;
    let gap = null;
    if (piece && room.w && room.d) {
      const box = furnitureBounds([piece]);
      gap = Math.max(0, Math.round(Math.min(box.minX + room.w / 2, room.w / 2 - box.maxX, box.minZ + room.d / 2, room.d / 2 - box.maxZ) * 100));
    }
    const coarse = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 || phone();
    return el('div', {class:'room-edit-tools edit-tools'},
      el('div', {class:'edit-tool-row', role:'toolbar', 'aria-label':'編輯工具'},
        button('移動', () => { putDraft('panelTab', PANEL_TABS[0]); putDraft('addOpen', false); rerender('.edit-tool-row button'); }, !adding, 'pill-btn'),
        button('加家具', event => { if (phone()) return openAddSheet(event.currentTarget); putDraft('panelTab', '物件'); putDraft('addOpen', true); rerender('.add-drawer summary'); }, adding, 'pill-btn'),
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
    const close = () => { putDraft('historyOpen', false); };
    const row = (n, label, extra = {}) => el('li', {class:'history-row' + (n === now ? ' current' : n > now ? ' undone' : '')},
      el('button', {type:'button', class:'history-jump', 'aria-current':n === now ? 'step' : null,
        'aria-label':(n === now ? '目前：' : n > now ? '重做到第 ' + n + ' 步：' : n === 0 ? '回到系統配置' : '回到第 ' + n + ' 步：') + label,
        disabled:n === now ? '' : null,
        onclick:() => { putDraft('editMessage', jumpToStep(n)); rerender('.history-pop [aria-current=step]'); }},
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
    return el('details', {class:'quote-fold', ...(draft.quoteOpen ? {open:''} : {}), ontoggle:event => { putDraft('quoteOpen', event.target.open); }},
      el('summary', {}, '看報價', demoDataLabel()),
      el('div', {class:'stage-quote', role:'status', 'aria-label':'改完的報價'},
        el('small', {}, '改完的報價'),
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
    const close = () => { putDraft('menu', null); editScene?.api?.clearPreview('material'); };
    const mi = (icon, label, act, {hint = '', danger = false} = {}) => el('button', {type:'button', role:'menuitem', class:'ctx-item' + (danger ? ' danger' : ''),
      onclick:() => { close(); act(); }}, el('span', {class:'ctx-icon'}, icon), el('span', {class:'ctx-label'}, label), hint && !sheet ? el('kbd', {}, hint) : null);
    const group = (...items) => { const list = items.filter(Boolean); return list.length ? el('div', {class:'ctx-group', role:'group'}, ...list) : null; };
    const options = target.surface || ['sofa','rug','lamp'].includes(target.key) && lib() ? surfaceOptions(lib(), target.key).slice(0, 13) : [];
    const current = lib() && effectiveMaterials(lib(), {...edits, style:{name:style}})[target.key];
    const now = lib() && material(lib(), current);
    const p = target.piece;
    const size = p ? Math.round((p.sx ?? 0) * 100) + ' × ' + Math.round((p.sz ?? 0) * 100) + ' 公分' + (p.h ? '・高 ' + Math.round(p.h * 100) : '') : null;
    const meta = [size, now && now.name, now && '$'.repeat(now.tier)].filter(Boolean).join('・');
    const header = el('div', {class:'ctx-head'},
      el('div', {}, el('strong', {}, target.label), isLocked ? el('span', {class:'ctx-badge'}, IC.lock(12), '已鎖定') : null,
        meta ? el('small', {}, meta) : null),
      el('button', {type:'button', class:'ctx-close', 'aria-label':'關閉選單', onclick:() => { close(); rerender('.edit-views button'); }}, IC.close()));
    const targetFor = () => (draft.menuAllWalls && target.key.startsWith('wall:') ? 'wall:all' : target.key);
    const label = el('small', {class:'ctx-swatch-name', 'aria-live':'polite'}, now ? '目前：' + now.name : '滑過顏色先預覽');
    const preview = option => {
      editScene?.api?.previewMaterial(target.key, {n:option.name, c:option.color, ...(option.tex ? {tex:option.tex, rep:option.rep, url:textureBase + option.tex + '/'} : {})});
      label.textContent = option.name + '・' + '$'.repeat(option.tier ?? 1);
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
          onchange:event => { putDraft('menuAllWalls', event.target.checked); }}), '套用到整間的牆'),
        el('label', {class:'ctx-color'}, el('input', {type:'color', value:'#d9cbb6', 'aria-label':'自訂' + target.label + '顏色',
          oninput:event => editScene?.api?.previewMaterial(target.key, event.target.value),
          onchange:event => { close(); run({op:'material', target:targetFor(), color:event.target.value}, '.edit-views button'); }}), '自訂顏色')));
    const groups = isLocked ? [
      group(mi(IC.unlock(), '解除鎖定', () => run({op:'lock', target:target.key, locked:false}, '.edit-views button'))),
    ] : [
      group(
        (shapesOf(target).length > 1 || oneShape(target)) && mi(IC.swap(), '換一款…', () => { if (phone()) return openSwapSheet(swapSection(target), target); pick(target.key); putDraft('editTab', '換一款'); rerender('.option-cards button'); }),
        RESIZE[target.key] && target.piece && mi(IC.resize(), '調整尺寸…', () => { pick(target.key); putDraft('editTab', '尺寸'); rerender('.size-row button'); }),
        (target.materials?.length > 0 || options.length > 0) && mi(IC.palette(), options.length ? '更多顏色與材質…' : '顏色與材質…', () => { pick(target.key); putDraft('editTab', '換材質'); rerender('.swatch-grid button'); })),
      group(
        target.movable && mi(IC.rotate(), '轉 90°', () => run({op:'rotate', target:target.key, ry:(target.piece?.turn ?? 0) + Math.PI / 2}, '.edit-views button'), {hint:'R'}),
        (target.key.startsWith('added:') || target.key.startsWith('own:')) && mi(IC.copy(), '複製', () => { putDraft('editItem', target.key); const r = duplicateSelected(space); putDraft('editMessage', r.message); rerender('.edit-message'); })),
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
      if (entry?.finish) putDraft('editTab', '換材質');
      rerender('.editing-select');
    }},
      el('optgroup', {label:'家具'}, items.filter(entry => !entry.finish).map(pickOption)),
      el('optgroup', {label:'裝潢'}, items.filter(entry => entry.finish).map(pickOption))));
  const tabBar = el('div', {class:'segmented panel-tabs', role:'tablist', 'aria-label':'編輯面板'},
    PANEL_TABS.map(name => el('button', {type:'button', role:'tab', class:'seg-btn', 'aria-selected':String(draft.panelTab === name),
      onclick:() => {
        putDraft('panelTab', name);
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
  /** Legacy shortcuts stay in the tool drawer. The quick editor shows checks and the quote beside the workspace. */
  function moreLinks() {
    return el('nav', {class:'edit-more', 'aria-label':draft.quickDesign ? '進階工具' : '更多'},
      !draft.quickDesign && el('a', {href:href('feng'), class:'pill-btn'}, '詳細風水規劃'),
      !draft.quickDesign && el('a', {href:href('compliance'), class:'pill-btn'}, '法規細評'),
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
        onchange:event => { putDraft('sliders', {...sliders, [key]:Number(event.target.value)}); rerender('.tune-range input[aria-label="' + label + '"]'); }}), el('small', {}, right));
    const choice = (label, key, opts) => el('div', {class:'segmented tune-choice', role:'group', 'aria-label':label},
      opts.map(([value, name]) => button(name, () => { putDraft('sliders', {...sliders, [key]:sliders[key] === value ? null : value}); rerender('.tune-choice button'); }, sliders[key] === value, 'seg-btn')));
    // AD-050: whole-room operations only — cards, the style select right next to them, then the sliders.
    // The apply-mode toggle sits with the apply entries, and per-item suggestions live in the 選中 tab.
    return stack(
      el('div', {class:'style-head'}, el('strong', {}, roomStyleLabel(space) + (edits.style?.look ? '・' + edits.style.look : '')), el('small', {}, fitText)),
      el('div', {class:'tab-h-row'}, el('h3', {class:'tab-h'}, '推薦造型'), el('small', {}, phone() ? '點卡片套用' : '滑過先預覽，點卡片套用')),
      el('div', {class:'style-cards'}, cards.map(card => {
        const liked = draft.lookVotes?.[card.id];
        const vote = (up) => () => {
          putDraft('prefs', learn(window.HB_RECO, draft.prefs, lookItemsOf(card), up));
          putDraft('lookVotes', {...(draft.lookVotes ?? {}), [card.id]:up ? 'up' : 'down'});
          putDraft('editMessage', up ? '記下了：多推薦像「' + card.look + '」的。' : '記下了：少推薦像「' + card.look + '」的。');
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
        [['untouched','只換沒改過的'], ['all','整間套用']].map(([key, name]) => button(name, () => { putDraft('styleMode', key); rerender('.style-mode button'); }, mode === key, 'seg-btn'))),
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
                putDraft('editMessage', '已套用微調：' + lines.join('、'));
                showToast('已套用風格微調（' + tuned.length + ' 項）');
                rerender('.tune-result button');
              }, null, 'primary')))
        : el('small', {}, '目前的配置已經最接近這個方向。'),
      clash.length > 0 && el('div', {class:'clash-note', role:'note'}, clash.map(c => el('p', {}, c.message))),
      el('button', {type:'button', class:'text-link alt-jump', onclick:() => { putDraft('panelTab', '選中'); rerender('.panel-tab-body .alt-rows button'); }},
        '逐項調整 →'),
      el('small', {}, '牆面、地板、沙發等單件修改都在「選中」分頁。'));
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
  function cardThumb({model, src, piece, photo, color, mark} = {}) {
    if (photo) return el('span', {class:'lib-thumb furniture-thumb ' + photo.key, 'aria-hidden':'true'}, el('img', {src:photo.src, alt:''}));
    const css = model && libraryData ? thumbnailStyle(libraryData, model, 64) : null;
    const tile = 'background:' + (color ?? '#e8e1d5');
    // #179: a picture rendered from the piece's 3D model is an <img> over the colour tile, so a file that fails to load
    // falls back to the tile.
    if (!css && piece) return el('span', {class:'lib-thumb piece-thumb', 'aria-hidden':'true', style:tile},
      el('img', {src:piece, alt:'', decoding:'async', onerror:event => event.currentTarget.remove()}),
      mark && el('span', {class:'size-mark'}, mark));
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
      ontoggle:event => { if (!refreshPicker && event.currentTarget.isConnected) putDraft('addOpen', event.currentTarget.open); }},
      el('summary', {}, '＋ 常用的：邊几、立燈…（自動找位置）'),
      stack(
        el('div', {class:'actions', style:'padding-top:6px'},
          ...Object.entries(ADDABLE).map(([key, entry]) => button('＋ ' + entry.label, () => run({op:'add', item:key}, '.add-drawer summary'), null, 'pill-btn')),
          ...items.filter(entry => entry.removed).map(entry => button('放回' + entry.label, () => run({op:'restore', target:entry.key}, '.add-drawer summary'), null, 'pill-btn')),
          ...(!space ? ['entry', ...(prefSuggestions().includes('bed') ? ['bed'] : [])].filter(key => !draft.changes.includes(key))
            .map(key => button('＋ ' + extraChanges[key].name + (key === 'bed' ? '（生活測驗）' : '') + '（' + extraChanges[key].detail + '・不在這個平面）', () => {
              setChange(key, true);
              putDraft('editMessage', '已加入' + extraChanges[key].name + '，報價與施工清單已更新。');
              rerender('.edit-form input');
            }, null, 'pill-btn')) : [])),
        el('a', {href:href('own'), class:'text-link'}, '帶入自備家具（屋主自備）'),
        el('small', {}, '加的東西會自動找放得下的位置（留 60 公分走道），平面、3D、施工圖和報價一起更新。')));
    // AD-001: search first, then categories, the style filter on one line, quick adds, and the cards.
    const library = lib() && el('section', {class:'library', 'aria-label':'物件庫'},
        el('input', {type:'search', 'aria-label':'搜尋物件庫', placeholder:'搜尋名稱或標籤，例如 黃銅', value:filter.text,
          onchange:event => { putDraft('libFilter', {...filter, text:event.target.value}); refresh('.library input[type=search]'); }}),
        refreshPicker ? el('label', {}, '分類 ', el('select', {'aria-label':'物件分類', onchange:event => {
          putDraft('libFilter', {...filter, category:event.target.value}); refresh('select[aria-label="物件分類"]');
        }}, CATEGORIES.map(([key, name]) => el('option', {value:key, selected:filter.category === key}, name)))) :
        el('div', {class:'pick-row', role:'group', 'aria-label':'物件分類'}, CATEGORIES.map(([key, name]) =>
          button(name, () => { putDraft('libFilter', {...filter, category:key}); refresh('.library .pick-row button'); }, filter.category === key, 'pick-chip'))),
        el('label', {class:'lib-style'}, '風格',
          el('select', {'aria-label':'依風格篩選', onchange:event => { putDraft('libFilter', {...filter, style:event.target.value || null}); refresh('.lib-style select'); }},
            el('option', {value:''}, '全部'), styleNames(lib()).map(name => el('option', {value:name, selected:filter.style === name}, name)))),
        !refreshPicker && quickAdd(),
        livingSofa && filter.category === 'sofa' && el('div', {class:'library-note'}, el('p', {class:'muted', role:'note'}, SOFA_BY_PRODUCT),
          items.some(entry => entry.key === 'sofa' && entry.piece) && button('到「換一件」', () => {
            putDraft('libFilter', {...filter});
            if (refreshPicker) screen.querySelector('dialog.add-sheet')?.close();
            pick('sofa'); putDraft('editTab', '換一件'); rerender('.edit-section[data-section="換一件"] button');
          }, null, 'pill-btn')),
        el('div', {class:'library-grid'}, shown.length ? shown.map(it => {
          const off = livingSofa && it.target === 'sofa';
          return el('button', {type:'button', class:'lib-item', draggable:it.kind === 'furniture' ? 'true' : 'false',
          'aria-label':(it.kind === 'furniture' ? '加入' : '套用') + it.name, ...(off ? {disabled:'', title:SOFA_BY_PRODUCT} : {}),
          ondragstart:event => { event.dataTransfer.setData('text/x-library', it.id); putDraft('dragItem', it.id); },
          onclick:() => { if (!off) addFromLibrary(it); }},
          thumb(it), el('strong', {}, it.name),
          el('small', {}, (it.kind === 'furniture' ? Math.round(it.sx * 100) + '×' + Math.round(it.sz * 100) + (it.sizeKnown ? '' : '（約）') + '・' : '') + '$'.repeat(it.tier)),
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
            el('span', {style:'display:flex;flex-direction:column;line-height:1.3'}, el('strong', {}, option.name), el('small', {}, '$'.repeat(option.tier)))))),
        item.key.startsWith('wall:') && !locked && actions(button('這面材質套到每一面牆', () => run({op:'material', target:'wall:all', material:now}, '.tab-body button'), null, 'secondary')),
        lib() && alternatives(lib(), edits, style, item.key, 3).length > 0 && el('small', {}, '符合「' + style + '」的建議：' + alternatives(lib(), edits, style, item.key, 3).map(a => a.name).join('、')),
        altSuggestions());
    }
    // Loaded once per piece; after a failure only 「重新載入商品」 asks again (a redraw must not start a request loop).
    if (canSwapCatalog && !furnitureCatalogState.has(item.key) && !furnitureCatalogPending.has(item.key)) loadFurnitureCatalog(item.key);
    const variantTab = (shapes.length > 1 || oneShape(item)) && '換一款';
    const catalogTab = canSwapCatalog && '換一件';
    const tabs = [
      ...(draft.quickDesign ? [catalogTab, variantTab] : [variantTab, catalogTab]),
      RESIZE[item.key] && item.piece && '尺寸', item.materials.length > 0 && '換材質', '位置', (item.removable || removed) && '拿掉',
    ].filter(Boolean);
    if (!tabs.includes(draft.editTab)) putDraft('editTab', tabs[0]);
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
        cardThumb({...variantPicture(item.key, variant, index), color:item.materials.find(m => m.id === materialNow)?.color, mark:sizeMark(room, item.key, index)}),
        // E's 示意款 wording: the piece's own name (霧灰模組沙發), 示意款, then the price change.
        el('strong', {}, variant.name),
        el('small', {}, '示意款'),
        el('small', {}, verdict.ok ? deltaText(variant.delta, !productNow && index === variantNow) : verdict.reason));
      }),
      ownCard())
      // One shape (AD-040): the room's own piece, so a trial product can be swapped back; its fabric stays as chosen.
      : el('div', {class:'option-cards', role:'group', 'aria-label':item.label + '的款式'},
        el('button', {
          type:'button', class:'lib-item option-card', 'aria-pressed':String(!removed && !productNow),
          onclick:() => { if (removed || productNow) run({op:'swap', target:item.key, variant:legacy ? variantNow : 0}, '.option-cards [aria-pressed="true"]'); },
        },
        cardThumb(legacy ? {photo:{key:item.key, src:variantPhoto(item.key, variantNow)}} : {...variantPicture(item.key, shapes[0], 0), color:item.materials.find(m => m.id === materialNow)?.color}),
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
        putDraft('libFilter', {category:item.key === 'sofa' ? 'sofa' : 'chair', text:'', style:null});
        if (phone()) return openAddSheet(event.currentTarget);
        putDraft('panelTab', '物件');
        putDraft('addOpen', false);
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
          : m.tier ? '$'.repeat(m.tier) : deltaText(m.delta, materialNow === m.id))))));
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
              putDraft('editMessage', '已還原' + item.label + '的位置。 ' + message);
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
          putDraft('editMessage', '已還原' + item.label + '的尺寸。 ' + message);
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
            putDraft('editMessage', '已換成' + product.name + '；尺寸 ' + millimetres(dimensions) + '，報價已更新。' + result);
            putDraft('editItem', item.key); putDraft('editTab', '換一件');
            showToast('已換成' + product.name);
            rerender('.catalog-product[aria-pressed="true"]');
          }},
          // What the catalogue does not give is said, not left blank; everything on the card is trial data. The picture is
          // rendered from the product's own model; a product without one shows the library's colour tile.
          cardThumb({src:hasCataloguePicture(product.id) ? cataloguePicture(product.id) : null}),
          ...catalogueCardLines(product, item.label, space?.name),
          !verdict.ok && el('small', {role:'note'}, verdict.reason));
      };
      const list = el('div', {class:'stack', 'data-catalog-slot':item.key, oncatalogready:refresh});
      const reload = button('重新載入商品', () => loadFurnitureCatalog(item.key, true), null, 'pill-btn');
      function refresh() {
        const focusedId = list.contains(document.activeElement) && document.activeElement.dataset.productId;
        const products = furnitureCatalogCache.get(item.key) ?? [];
        const status = furnitureCatalogState.get(item.key);
        list.replaceChildren();
        if (status) {
          const disabled = status.includes('SPACE_CURATION_ENABLED');
          list.append(el('p', {role:'status', class:'catalog-status'},
            draft.quickDesign && disabled ? '這裡還沒有可替換的商品。可以先調整款式或材質。' : status,
            !draft.quickDesign && disabled && el('small', {}, '請在預覽環境設定 SPACE_CURATION_ENABLED=1。')));
        }
        if (products.length) list.append(...noCatalogueMatch(products, product => catalogueSwap(space, item, product, room).verdict.ok, list),
          el('div', {class:'option-cards', role:'group', 'aria-label':'試用商品'}, products.map(cardFor)));
        else if (!status) list.append(el('small', {}, '目前沒有可選商品。'));
        if (focusedId) (list.querySelector('[data-product-id="' + CSS.escape(focusedId) + '"]:enabled') ?? reload).focus({preventScroll:true});
      }
      refresh();
      return stack(list, reload);
    };
    const sectionTitle = {換一款:'換一款', 換一件:draft.quickDesign ? '換一件' + item.label + '・試用素材庫' : '換一件・試用商品',
      尺寸:'尺寸', 換材質:'換材質', 位置:'位置與角度', 拿掉:removed ? '放回' : '拿掉'};
    const sectionBody = {換一款:() => stack(variantCards, noOtherShape),
      換一件:catalogCards, 尺寸:sizeTab, 換材質:() => swatches, 位置:() => positionTab, 拿掉:() => removeTab};
    const jump = name => {
      if (phone() && ['換一款', '換一件'].includes(name)) return openSwapSheet(name);
      putDraft('editTab', name);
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
    const done = () => { putDraft('panelTab', PANEL_TABS[0]); putDraft('editTab', ''); putDraft('pieceActive', false); putDraft('menu', null); rerender('.panel-tab-body input'); };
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
              putDraft('editMessage', '已復原「' + row.name + '」。 ' + message);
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
          onchange:() => { if (key === 'fengshui') { putDraft('fengOn', !draft.fengOn); rerender('.module-toggles input'); } }}), name))),
      el('ul', {class:'finding-cards'}, findings.map(f => el('li', {class:'finding-card sev-' + f.severity, id:'finding-' + f.id, ...(draft.focusFinding === f.id ? {'data-focus':'true'} : {})},
        el('span', {class:'pill ' + (f.severity === '沒問題' ? 'green' : f.severity === '要處理' ? 'red' : 'linen')}, MODULES[f.module] + '・' + f.severity),
        el('strong', {}, f.message), f.detail && el('small', {}, f.detail), el('small', {}, '來源：' + f.source),
        f.suggestions.length > 0 && button('預覽建議', () => {
          const plan = {text:f.message, project:projectId, space:spaceIndexOf(space), version:draft.layoutVersion, explanation:'檢查建議：先看預覽，按「套用」才會改。', unknown:[], provider:'mock',
            items:f.suggestions.map(cmd => { const v = validateEdit(room, cmd); return {cmd, label:describeEdit(cmd, room), ok:v.ok, reason:v.reason, warnings:v.warnings, pick:v.ok}; })};
          putDraft('aiPlan', plan);
          putDraft('aiOpen', true);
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
    draft.quickDesign && el('nav', {class:'edit-workspace-links', 'aria-label':'更多設計檢視'},
      el('span', {}, '更多'),
      el('a', {href:href('drawings'), class:'pill-btn edit-workspace-drawings'}, '施工圖'),
      el('a', {href:href('whole') + '&from=edit&room=' + encodeURIComponent(space.id), class:'pill-btn'}, '整戶報價'),
      el('a', {href:href('compliance'), class:'pill-btn'}, '法規細評'),
      el('a', {href:href('feng'), class:'pill-btn'}, '風水評估')),
    el('nav', {class:'edit-more-links', 'aria-label':'其他'},
      planLink('查看平面', 'text-link'), room3DLink('看成品頁（3D 與報價）', 'text-link')),
  ], [
    quoteFold(),
    draft.quickDesign && link('拍高清 3D 截圖', 'model-stills', 'button secondary'),
    link('改好了，出施工平面圖', 'drawings', 'button primary'),
  ]);
  if (wideEdit()) flow.querySelector('.focus-flow-header').append(heading);
  return flow;

  /**
   * E3: the room in 3D with its tabs, the chosen piece and the room's quote over it; beside it (below it on a phone)
   * four replacements for the chosen piece, 換材質／放自己的／拿掉, 更多, 或說一句, and 施工圖 + 拍成高清照片.
   */
  function boardEditor() {
    putDraft('editMode', '3d');
    if (!['', '換材質'].includes(draft.editTab ?? '')) putDraft('editTab', '');
    const piece = item.piece && !item.surface ? item : null;
    const visual = editModelStage(room, roomLookBase());
    const chip = (text, cls = '') => el('span', {class:'board-chip ' + cls}, text);
    const picked = piece && !removed && el('span', {class:'board-chip board-picked', role:'status', 'aria-live':'polite'}, '選中：' + item.label);
    if (picked) followBoardChip(picked, item.key);
    const rooms = draft.spaces.map((entry, index) => entry?.name && el('button', {type:'button', class:'board-room-tab',
      'aria-pressed':String(index === draft.activeSpace), onclick:() => {
        if (index === draft.activeSpace) return;
        putDraft('activeSpace', index);
        useSelectedSpace();
        putDraft('editItem', undefined); putDraft('pieceActive', false); putDraft('menu', null); putDraft('editTab', ''); putDraft('editMessage', '');
        rerender('.board-room-tab[aria-pressed="true"]');
      }}, entry.name)).filter(Boolean);
    const changed = editedRows(space, room, edits, range).length;
    const backHref = href('result') + '&view=' + (homeOverviewAvailable() ? 'home' : 'orbit');
    const toast = draft.toast && Date.now() - draft.toast.at < 6000 && el('div', {class:'edit-toast', role:'status'},
      el('span', {}, draft.toast.message.split(' ')[0]),
      draft.toast.undoable && button('復原這一步', () => { putDraft('toast', null); putDraft('editMessage', undoEdit()); rerender('.board-sheet h1'); }, null, 'pill-btn'));
    if (toast) setTimeout(() => { if (toast.isConnected) { toast.remove(); putDraft('toast', null); } }, Math.max(0, 6000 - (Date.now() - draft.toast.at)));
    const stage = el('div', {class:'edit-board-stage'}, visual, picked,
      el('header', {class:'board-stage-head'},
        el('a', {href:backHref, class:'board-chip board-back'}, '‹ 整間'),
        rooms.length > 0 && el('div', {class:'board-room-tabs', role:'group', 'aria-label':'換房間'}, rooms),
        el('span', {class:'board-spacer'}),
        chip('拖曳家具可以移動', 'board-wide-only')),
      el('a', {href:href('result') + '&quote=1', class:'board-chip board-quote board-wide-only', 'aria-label':'這間報價' + (changed ? '・已換 ' + changed + ' 件' : '') + '：' + estimate()},
        el('small', {}, '這間報價' + (changed ? '・已換 ' + changed + ' 件' : '')), el('b', {}, estimate())),
      toast);

    // Four replacements: catalogue products for the living room's sofa, table and chair, else the piece's own styles.
    const measure = mm => mm?.width ? Math.round(mm.width / 10) + ' 公分' : '尺寸待補';
    const cardOf = ({pressed, disabled, title, onclick, thumb, name, line, cost, data = {}}) => el('button', {type:'button',
      class:'board-card', 'aria-pressed':String(pressed), ...(disabled ? {disabled:''} : {}), ...(title ? {title} : {}), ...data, onclick},
      thumb, el('b', {}, name), el('small', {}, line), el('strong', {}, cost));
    let cards = [], status = '', samples = false;
    // The board shows catalogue cards on open, so the editor reads the catalogue (one read-only POST /api/curate-space).
    if (canSwapCatalog) {
      if (!furnitureCatalogState.has(item.key) && !furnitureCatalogPending.has(item.key)) loadFurnitureCatalog(item.key);
      const products = (furnitureCatalogCache.get(item.key) ?? []).slice(0, 4);
      const state = furnitureCatalogState.get(item.key);
      status = state ? (state.includes('SPACE_CURATION_ENABLED') ? '這裡還沒有可替換的商品。可以先換材質。' : state) : products.length ? '' : '目前沒有可選商品。';
      cards = products.map(product => {
        const {isCurrent, verdict, apply} = catalogueSwap(space, item, product, room);
        const money = Number(product.priceTwd);
        return cardOf({pressed:isCurrent, disabled:!verdict.ok, title:verdict.ok ? null : verdict.reason, data:{'data-product-id':product.id},
          thumb:cardThumb({src:hasCataloguePicture(product.id) ? cataloguePicture(product.id) : null}),
          name:product.name || '未命名商品', line:[product.variant, measure(product.dimensionsMm)].filter(Boolean).join('・'),
          cost:product.priceTwd != null && Number.isFinite(money) ? 'NT$' + money.toLocaleString('zh-TW') : '價格待補',
          onclick:() => {
            if (!verdict.ok || isCurrent) return;
            const message = apply();
            putDraft('editMessage', '已換成' + product.name + '，報價已更新。' + message);
            showToast('已換成' + product.name);
            rerender('.board-card[aria-pressed="true"]');
          }});
      });
    }
    // No catalogue here (service off or empty): the piece's own styles fill the grid instead of an empty panel.
    if (!cards.length && piece && item.variants.length > 1 && !furnitureCatalogPending.has(item.key)) {
      status = '';
      samples = true;
      cards = item.variants.slice(0, 4).map((variant, index) => {
        const verdict = legacy || index === variantNow ? {ok:true} : validateEdit(room, {op:'swap', target:item.key, variant:index});
        return cardOf({pressed:!removed && !productNow && variantNow === index, disabled:!verdict.ok, title:verdict.ok ? null : verdict.reason,
          thumb:cardThumb(legacy ? {photo:{key:item.key, src:variantPhoto(item.key, index)}}
            : {...variantPicture(item.key, variant, index), color:item.materials.find(m => m.id === materialNow)?.color, mark:sizeMark(room, item.key, index)}),
          // The piece's own name (霧灰模組沙發), the same one the toast and quote use, not its fabric (霧灰布).
          name:variant.name, line:'示意款',
          cost:index === variantNow ? '目前的' : variant.delta ? signed(variant.delta) : '同價・示意',
          onclick:() => run({op:'swap', target:item.key, variant:index}, '.board-card[aria-pressed="true"]')});
      });
    }
    if (!cards.length && !status) status = piece ? item.label + '沒有其他款式，可以換材質或放自己的。' : '在 3D 點一件家具，就能換。';
    // 示意款 cards are not catalogue products, so the subtitle says so instead of 都是素材庫裡買得到的.
    // An empty catalogue answer is not a failed read, so it gets its own words; no cards at all, no subtitle.
    const catalogueEmpty = canSwapCatalog && !furnitureCatalogState.get(item.key) && furnitureCatalogState.has(item.key);
    const subtitle = !cards.length ? null : samples
      ? el('small', {class:'board-subtitle-samples'}, !canSwapCatalog ? '示意款' : catalogueEmpty ? '素材庫還沒有這類商品，先用示意款' : '素材庫暫時讀不到，先用示意款')
      : el('small', {}, el('span', {class:'board-wide-only'}, '都是素材庫裡買得到的'), el('span', {class:'board-narrow-only'}, '買得到的'));
    const libSwatches = lib() && ['sofa','rug'].includes(item.key) && !legacy ? surfaceOptions(lib(), item.key) : [];
    const materials = item.surface && lib() ? surfaceOptions(lib(), item.key) : [...item.materials, ...libSwatches];
    const materialOpen = draft.editTab === '換材質' && materials.length > 0 && !removed;
    const swatchNow = item.surface && lib() ? effectiveMaterials(lib(), {...edits, style:{name:style}})[item.key] : materialNow;
    const swatchRow = materialOpen && el('div', {class:'board-swatches', role:'group', 'aria-label':item.label + '的材質'},
      materials.map(m => el('button', {type:'button', class:'board-swatch', 'aria-pressed':String(swatchNow === m.id),
        onclick:() => run({op:'material', target:item.key, material:m.id}, '.board-swatch[aria-pressed="true"]')},
        el('span', {class:'swatch-dot', style:'background:' + (m.color ?? m.look?.wall ?? m.look?.floor ?? m.look?.cabinet ?? '#E8E4DC')}), m.name)));
    const classifier = ['sofa','chair','table','bed','desk','rug','tv','dining'].some(key => item.key.startsWith(key)) ? '張' : '個';
    const title = piece ? '換一' + classifier + item.label : item.surface ? '換' + item.label : '換家具';
    const own = () => { putDraft('ownStart', 'link'); go('own'); };
    const toolRow = el('div', {class:'board-tools'},
      button('換材質', () => { putDraft('editTab', draft.editTab === '換材質' ? '' : '換材質'); rerender('.board-tools button'); }, materialOpen, 'board-tool'),
      button('放自己的', own, null, 'board-tool'),
      button(removed ? '放回' : '拿掉', () => run({op:removed ? 'restore' : 'remove', target:item.key}, '.board-tools button'), null, 'board-tool'));
    const [materialButton, , removeButton] = toolRow.querySelectorAll('button');
    if (!materials.length || removed || locked) materialButton.disabled = true;
    if (!(item.removable || removed) || locked) removeButton.disabled = true;
    const more = el('nav', {class:'board-more', 'aria-label':'更多'}, el('span', {}, '更多'),
      el('a', {href:href('drawings'), class:'board-more-link board-narrow-only'}, '施工圖'),
      el('a', {href:href('whole') + '&from=edit&room=' + encodeURIComponent(space.id), class:'board-more-link'}, '整戶報價'),
      el('a', {href:href('compliance'), class:'board-more-link'}, el('span', {class:'board-wide-only'}, '法規細評'), el('span', {class:'board-narrow-only'}, '法規')),
      el('a', {href:href('feng'), class:'board-more-link'}, el('span', {class:'board-wide-only'}, '風水評估'), el('span', {class:'board-narrow-only'}, '風水')),
      el('a', {href:href('edit') + '&tools=all', class:'board-more-link'}, '所有工具'));
    // 或說一句: the editor's own sentence box (same rules and preview), drawn as the board's pill with 語音 and 送出.
    const say = aiPanel();
    const field = say.querySelector('.edit-form input');
    if (field) field.placeholder = '例如：' + (piece ? item.label : '沙發') + '往窗邊 50 公分';
    const voice = say.querySelector('.edit-voice-trigger');
    if (voice) { voice.replaceChildren(IC.mic()); voice.setAttribute('aria-label', '語音'); voice.className = 'edit-voice-trigger board-say-icon'; }
    const send = say.querySelector('.edit-form button[type=submit]');
    if (send) { send.replaceChildren(IC.arrow()); send.setAttribute('aria-label', '送出'); send.className = 'board-say-send'; }
    const sheet = el('section', {class:'board-sheet edit-panel', 'aria-labelledby':'editor-title'},
      el('div', {class:'board-sheet-body'},
        el('div', {class:'board-title'}, el('h1', {id:'editor-title', tabindex:'-1'}, title),
          subtitle),
        cards.length > 0 && el('div', {class:'board-cards', role:'group', 'aria-label':item.label + '的替換選擇', 'data-catalog-slot':item.key,
          oncatalogready:() => rerender()}, cards),
        status && el('p', {class:'board-status', role:'status', 'data-catalog-slot':item.key, oncatalogready:() => rerender()}, status),
        toolRow, swatchRow,
        draft.editMessage && el('p', {class:'edit-message board-message', role:'status', tabindex:'-1'}, draft.editMessage),
        more,
        el('div', {class:'board-say board-wide-only'}, el('span', {}, '或說一句'), say)),
      el('footer', {class:'board-sheet-foot'},
        el('a', {href:href('drawings'), class:'button secondary board-wide-only'}, '施工圖'),
        el('a', {href:modelStillsHref(), class:'button primary'}, '拍成高清照片')));
    return el('section', {class:'edit-board'}, stage, sheet);
  }
}
/** Keeps the 「選中」 chip just above the chosen piece in the 3D view (hidden while the piece is off screen). */
function followBoardChip(node, key) {
  const step = () => {
    if (!node.isConnected) return;
    const stage = node.closest('.edit-board-stage'), box = editScene?.api?.bounds?.(key);
    const at = box && editScene?.api?.locate?.({x:(box.minX + box.maxX) / 2, y:box.height, z:(box.minZ + box.maxZ) / 2});
    if (stage && at && Number.isFinite(at.x)) {
      const r = stage.getBoundingClientRect();
      const left = Math.max(8, Math.min(r.width - node.offsetWidth - 8, at.x - r.left - node.offsetWidth / 2));
      const top = Math.max(64, Math.min(r.height - node.offsetHeight - 8, at.y - r.top - node.offsetHeight - 14));
      node.style.left = left + 'px';
      node.style.top = top + 'px';
      node.hidden = false;
    } else node.hidden = true;
    requestAnimationFrame(step);
  };
  node.hidden = true;
  requestAnimationFrame(step);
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
    putDraft('aiOpen', !open);
    if (open) { putDraft('aiPlan', null); putDraft('aiApplied', null); cancelAiRequest(); }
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
    putDraft('aiOpen', false); putDraft('aiPlan', null); putDraft('aiApplied', null); cancelAiRequest();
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
          putDraft('editMessage', AI_DROPPED[outcome] ?? '');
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
        putDraft('positions', {...next.positions});
        putDraft('removed', new Set(next.removed));
      }
    });
    putDraft('editMessage', '已回復家具設定。 ' + message);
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
        cost:(current ? '＋' : '－') + range(entry.extra), undo:() => selectItem(entry.key, null, space)});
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
    putDraft('editMessage', '已回復家具設定。 ' + message);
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
  const piece = draft.ownDraft;
  const room = editRoom(space);
  const availW = Math.max(0, Math.round(room.w * 100 - (space ? 0 : room.space === '客廳' ? 300 : 60)));
  const availD = Math.max(0, Math.round(room.d * 100 - (space ? 0 : room.space === '客廳' ? 240 : 60)));
  const availH = Math.round(room.h * 100);
  const look = roomLook(draft, space);
  const ownCommand = () => ({op:'own', w:piece.w, d:piece.d, h:piece.h, ...(piece.sketch ? {sketch:piece.sketch} : {})});
  const fit = () => {
    if (!(piece.w > 0 && piece.d > 0 && piece.h > 0)) return [false, '請填寬、深、高。', '請輸入有效尺寸'];
    if (piece.w > 400 || piece.d > 400 || piece.h > 400) return [false, '放不下：單件家具尺寸上限是 400 公分。', '超出輸入上限'];
    const gapW = availW - piece.w;
    const gapD = availD - piece.d;
    const gapH = availH - piece.h;
    if (gapH < 0) return [false, '放不下：高度超過天花板高度（' + availH + ' 公分）' + -gapH + ' 公分。', '超過天花板高度'];
    if (gapW < 0) return [false, '放不下：寬度超過可用寬度（' + availW + ' 公分）' + -gapW + ' 公分。', '寬度放不下'];
    if (gapD < 0) return [false, '放不下：深度超過可用進深（' + availD + ' 公分）' + -gapD + ' 公分。', '深度放不下'];
    const aisle = Math.min(gapW, gapD);
    if (!space && aisle < 60) return [false, '放不下：走道不足（只剩 ' + aisle + ' 公分，至少需要 60 公分才能通行）。', '走道不足・放不下'];
    const verdict = validateEdit(room, ownCommand());
    if (!verdict.ok) return [false, verdict.reason.startsWith('放不下') ? verdict.reason : '放不下：' + verdict.reason, '目前配置放不下'];
    const edits = applyEdit(room.edits, ownCommand(), room);
    const actualAisle = Math.round(aisleWidth(roomLayout({...room, edits}), room.openKitchen) * 100);
    const status = Number.isFinite(actualAisle) ? '走道還有 ' + actualAisle + ' 公分' : '照目前配置放得下';
    const summary = Number.isFinite(actualAisle) ? '旁邊' + status + '。' : '';
    return [true, '放得下。' + summary, status, edits];
  };
  const previewSource = edits => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    roomReferencePlan({...room, edits:edits ?? room.edits}, look, false, true));
  const initial = fit();
  const stageCaption = el('small', {class:'own-stage-status', 'aria-hidden':'true'}, initial[2]);
  const plan = el('img', {class:'own-plan', src:previewSource(initial[3]), alt:activeRoomName() + '・自備家具放置預覽'});
  const fitText = el('span', {class:'own-fit', role:'status'}, initial[1]);
  const fitCard = el('div', {class:'own-fit-card' + (initial[0] ? '' : ' bad')},
    el('span', {class:'fit-ic', 'aria-hidden':'true'}, initial[0] ? '✓' : '!'), fitText);
  const submit = el('button', {type:'submit', form:'own-form', class:'primary', ...(initial[0] ? {} : {disabled:''})}, '放進我家');
  const update = () => {
    const [ok, text, cap, edits] = fit();
    fitText.textContent = text;
    fitCard.classList.toggle('bad', !ok);
    fitCard.querySelector('.fit-ic').textContent = ok ? '✓' : '!';
    stageCaption.textContent = cap;
    plan.src = previewSource(edits);
    submit.disabled = !ok;
  };
  const dimension = (name, key) => el('label', {style:'font-size:12px;color:var(--muted);display:flex;flex-direction:column;gap:4px'},
    name + '（公分）',
    el('input', {type:'number', min:'1', max:'400', step:'1', required:'', value:String(piece[key]),
      oninput:event => { piece[key] = event.target.valueAsNumber; update(); }}));

  const photo = el('img', {class:'own-photo-preview', hidden:'', alt:'選取的自備家具照片'});
  const photoName = el('small', {class:'own-photo-name', role:'status'}, piece.photo && '已選取 ' + piece.photo);
  const selectPhoto = event => {
    const file = event.target.files[0];
    if (!file) return;
    piece.photo = file.name;
    photoName.textContent = '已選取 ' + file.name;
    const src = URL.createObjectURL(file);
    const done = () => URL.revokeObjectURL(src);
    photo.onload = () => { done(); photo.hidden = false; };
    photo.onerror = () => { done(); photo.hidden = true; photoName.textContent = '已選取 ' + file.name + '，無法預覽。'; };
    const previous = photo.src;
    if (previous.startsWith('blob:')) URL.revokeObjectURL(previous);
    photo.src = src;
  };
  const product = el('input', {type:'url', id:'own-product-link', placeholder:'https://', value:piece.link,
    oninput:event => { piece.link = event.target.value; }});
  const productField = el('label', {class:'own-product-field' + (piece.link ? ' open' : '')}, '商品連結（選填）', product);
  const enterLink = () => { productField.classList.add('open'); product.focus(); };
  if (draft.quickDesign === true) return ownBoard();
  return workspaceGrid(
    el('figure', {class:'own-placement-stage'},
      plan,
      el('figcaption', {}, el('strong', {}, '放在這裡，照真實尺寸'), stageCaption)),
    workPanel({
      page:'own', eyebrowText:'03 編輯你的家', titleText:'放你自己的家具',
      body:[
        liangBubble('給我一張照片或商品連結，再告訴我尺寸。我照真實大小檢查寬、深、高，放不下會跟你說。'),
        el('form', {id:'own-form', class:'stack', onsubmit:event => {
          event.preventDefault();
          if (!fit()[0]) return;
          const result = runCommand(ownCommand());
          if (!result.ok) {
            fitText.textContent = result.message;
            fitCard.classList.add('bad');
            return;
          }
          piece.sketch = '';
          const mine = roomEdits(space).own.at(-1);
          putDraft('editItem', 'own:' + mine.id);
          putDraft('editMessage', '你的家具放進來了（平面、3D、施工圖都看得到，標「屋主自備」，不計入報價）。 ' + result.message);
          go('edit');
        }},
        el('div', {class:'own-source-actions'},
          picker('拍一張照', {accept:'image/*', capture:'environment'}, selectPhoto, 'button secondary picker own-source-action'),
          button('貼商品連結', enterLink, null, 'button secondary own-source-action')),
        productField,
        picker('上傳照片（選填）', {accept:'image/*'}, selectPhoto, 'button picker text-link'),
        el('div', {class:'own-photo'}, photo, photoName),
        el('strong', {}, '寬 × 深 × 高'),
        el('div', {class:'own-size'}, dimension('寬', 'w'), dimension('深', 'd'), dimension('高', 'h')),
        fitCard,
        furnitureSketch(piece, draft.ownStart === 'sketch'),
        el('small', {}, '自己帶的家具不算進報價，施工清單會標「屋主自備」。')),
      ],
      footer:[link('取消', 'edit', 'button secondary'), submit],
    }));

  // The quick flow's board layout (N63 / NM063): the room in 3D with the piece in it, the photo or link, the size, one verdict.
  function ownBoard() {
    const size = edits => ({...room, edits:edits ?? room.edits});
    const media = el('div', {class:'media reference-stage model own-board-model', role:'group', 'aria-label':activeRoomName() + '・自備家具放置預覽'},
      el('img', {class:'reference-plan', src:previewSource(initial[3]), alt:activeRoomName() + '・自備家具放置預覽'}));
    let model = modelControls(media, size(initial[3]), look);
    queueMicrotask(() => model.restart());
    const placed = el('span', {class:'own-board-chip own-board-placed'}, initial[0] ? '你的家具放進來了' : '這個尺寸放不下');
    const aisle = el('span', {class:'own-board-chip own-board-aisle', 'aria-hidden':'true'}, initial[2]);
    const stage = el('figure', {class:'own-board-stage'}, media, model.controls, placed,
      el('span', {class:'own-board-chip own-board-hint'}, '放在這裡，照真實尺寸'), aisle);
    // The 3D follows a committed size (change), the words follow every keystroke (input).
    const reshape = () => {
      const [ok, , cap, edits] = fit();
      placed.textContent = ok ? '你的家具放進來了' : '這個尺寸放不下';
      aisle.textContent = cap;
      media.querySelector('.reference-plan').src = previewSource(edits);
      scene?.dispose();
      scene = undefined;
      model.controls.remove();
      media.querySelectorAll('canvas').forEach(node => node.remove());
      model = modelControls(media, size(edits), look);
      media.after(model.controls);
      model.restart();
    };
    const sizeLine = el('span', {class:'own-size-line'});
    const verdict = el('span', {class:'own-size-verdict'});
    const sync = () => {
      const ok = fit()[0];
      sizeLine.textContent = [piece.w, piece.d, piece.h].map(value => value > 0 ? value : '–').join(' × ') + ' 公分';
      verdict.textContent = ok ? '放得下' : '放不下';
      verdict.classList.toggle('bad', !ok);
      fitCard.classList.toggle('own-fit-ok', ok);
      aisle.textContent = fit()[2];
      placed.textContent = ok ? '你的家具放進來了' : '這個尺寸放不下';
    };
    const field = (name, key) => el('label', {class:'own-board-dim'}, el('span', {}, name),
      el('span', {class:'own-board-box'},
        el('input', {type:'number', min:'1', max:'400', step:'1', required:'', inputmode:'numeric', value:String(piece[key]), 'aria-label':name + '（公分）', 'data-dim':key,
          oninput:event => {
            piece[key] = event.target.valueAsNumber;
            // The wide and narrow layouts each hold a copy of this field; keep the hidden one in step.
            for (const twin of (event.target.form ?? document).querySelectorAll('[data-dim="' + key + '"]')) if (twin !== event.target) twin.value = event.target.value;
            update(); sync();
          },
          onchange:reshape}),
        el('span', {'aria-hidden':'true'}, '公分')));
    product.placeholder = '貼上連結';
    const choose = event => { selectPhoto(event); mediaRow.classList.toggle('has-photo', Boolean(piece.photo)); };
    const filePick = (cls, label, attrs, ...face) => el('label', {class:cls}, ...face,
      el('input', {type:'file', 'aria-label':label, accept:'image/*', ...attrs, onchange:choose}));
    const thumb = filePick('own-thumb', '選一張家具照片', {}, photo, el('span', {class:'own-thumb-empty', 'aria-hidden':'true'}, IC.camera(), '加照片'));
    photoName.textContent = piece.photo ? '照片已上傳' : '照片（選填）';
    photo.addEventListener('load', () => { photoName.textContent = '照片已上傳'; });
    const mediaRow = el('div', {class:'own-media' + (piece.photo ? ' has-photo' : '')}, thumb,
      el('div', {class:'own-media-fields'}, productField, photoName));
    productField.classList.add('own-board-field');
    const linkSource = el('button', {type:'button', class:'own-source-action', onclick:() => { mediaRow.classList.add('open'); enterLink(); }},
      ic('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>', 22), '貼商品連結');
    const photoSource = filePick('own-source-action', '拍一張照', {capture:'environment'}, ic('<path d="M4 8h4l2-3h4l2 3h4v11H4z"/><circle cx="12" cy="13" r="3.5"/>', 22), el('span', {}, '拍一張照'));
    submit.replaceChildren(el('span', {class:'own-wide-only'}, '放進我家'), el('span', {class:'own-narrow-only'}, '放進去'));
    sync();
    return workspaceGrid(stage,
      workPanel({
        page:'own', titleText:'放你自己的家具',
        body:[
          el('div', {class:'own-wide-only'}, liangBubble('給我一張照片或商品連結，再告訴我尺寸。我照真實大小放進去，放不下會跟你說。')),
          el('form', {id:'own-form', class:'own-board-form', onsubmit:placeOwn},
            el('div', {class:'own-source-actions own-narrow-only'}, photoSource, linkSource),
            mediaRow,
            el('div', {class:'own-board-dims own-wide-only'}, field('寬', 'w'), field('深', 'd'), field('高', 'h')),
            el('details', {class:'own-size-row own-narrow-only'},
              el('summary', {}, el('span', {class:'own-size-text'}, el('b', {}, '寬 × 深 × 高'), sizeLine), verdict),
              el('div', {class:'own-board-dims'}, field('寬', 'w'), field('深', 'd'), field('高', 'h'))),
            fitCard,
            el('small', {class:'own-board-note'}, '自己帶的家具不算進報價，施工清單會標「屋主自備」。')),
        ],
        footer:[link('取消', 'edit', 'button secondary own-wide-only'), submit],
      }), 'own-board');
  }
  function placeOwn(event) {
    event.preventDefault();
    if (!fit()[0]) return;
    const result = runCommand(ownCommand());
    if (!result.ok) {
      fitText.textContent = result.message;
      fitCard.classList.add('bad');
      return;
    }
    piece.sketch = '';
    const mine = roomEdits(space).own.at(-1);
    putDraft('editItem', 'own:' + mine.id);
    putDraft('editMessage', '你的家具放進來了（平面、3D、施工圖都看得到，標「屋主自備」，不計入報價）。 ' + result.message);
    go('edit');
  }
}

// ===== ONE HOME (WP5): opening a home is looking at its own 3D, with one main action =====
function projectPage() {
  const locked = !draft.unlocked;
  const space = activeSpace();
  const planOnly = space?.room === null;
  const status = homeStatus(draft);
  if (!previewViews.includes(draft.hubView)) putDraft('hubView', '等角');
  const stage = planOnly ? projectReviewPlan({}) : preview({hubTitle:true, viewKey:'hubView'});
  const primary = locked
    ? link('解鎖完整設計', 'unlock', 'button primary hub-primary')
    : link(draft.spaces || draft.room === 0 ? '繼續編輯' : '繼續編輯客廳', 'edit', 'button primary hub-primary');
  // The paid reviews: open once the home is unlocked; before that they wait under 更多 and lead to the plans.
  const reviews = [['法規細評', 'compliance'], ['風水評估', 'feng'], ['生活測驗', 'quiz']];
  const area = (space ? floorAreaPing(spaceSize(space)) : roomArea()) + ' 坪';
  return el('div', {class:'hub hub-home'},
    el('header', {class:'hub-head'},
      backToHome('brand hub-brand'),
      el('a', {href:'#homes', class:'hub-back', 'aria-label':'回我的家'}, '‹', el('span', {}, '我的家')),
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
    putDraft('quizStep', questions.findIndex((question, step) => answers[step] == null));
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
            putDraft('shareMessage', '已複製到剪貼簿。');
          } catch {
            putDraft('shareMessage', '無法複製，請手動選取文字。');
          }
          render(false);
        }, null, 'secondary'),
        button('把偏好帶去編輯', () => {
          putDraft('prefsShared', true);
          putDraft('addOpen', true);
          const picks = prefSuggestions();
          const labels = picks.map(key => extraChanges[key].name).join('、');
          putDraft('editMessage', picks.length
            ? '已帶入生活測驗的 ' + answered + ' 項偏好。有 ' + picks.length + ' 個可套用的建議（' + labels + '），已在下方「＋ 加一樣東西」標示。'
            : '已帶入生活測驗的 ' + answered + ' 項偏好，格局尚未變更。');
          go('edit');
        }, null, 'primary'),
      ],
    }));
}

// ===== BROWSE SAMPLES DATA (NS1_Samples) =====

let toolPhoto = '';

function changeQuizStep(offset) {
  bumpDraft('quizStep', offset);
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
function beginIdea(page, idea = '', extra = {}) {
  const id = createProject(page);
  Object.assign(projects.get(id).draft, {idea, spaces:[], activeSpace:0, sceneMode:'orbit', daylight:'noon', lightsOn:false}, extra);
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
      el('button', {type:'button', class:'button primary say-send', 'aria-label':'送出', 'data-focus-key':'entry-send', onclick:submit}, IC.arrow()))),
    status);
}

// Opening screen (B1): one sentence and nothing else. No room list, no look cards, no upload.
function entryForm() {
  const phone = matchMedia('(max-width: 720px)').matches;
  return el('div', {class:'hero-start entry-form', 'data-keep-node':'entry-form'},
    // v120 新作: one field only; the picture-first way stays for older addresses and projects.
    sayBox({label:'想設計什麼空間？', placeholder:generativeFlow() ? '例如：兩房一廳的房子' : phone ? '想設計什麼空間？' : '想設計什麼空間？說說看，或打字',
      state:entryBrief, empty:'先說一句想設計的空間。', send:idea => {
        if (generativeFlow() && !meaningfulIdea(idea)) return missingIdeaMessage;
        beginIdea(generativeFlow() ? 'heard' : 'sketching', idea);
      }}),
    !generativeFlow() && button(phone ? '還沒想法？先看幾張圖' : '還沒想法？先看幾張圖找感覺', () => beginIdea('refine'), null, 'hero-example text-link'));
}

/* ---- #119 B1 入口・丟平面圖 (the 12/05 boards B1／B1m) ----
   The plan is the way in. One sentence (B′), a walk-through on the phone and the bundled sample are small links under
   it. Every home started here is a quick design (draft.quickDesign): it goes B2 → B3 → its result and never through
   the first draft or C1. Homes saved before keep their own path. */
let entrySay = false;        // 「沒有平面圖？說一句也行」 was opened on this visit
/* projectId → this tab's reading of the plan chosen for it: {status:'waiting'|'reading'|'failed', file, url, controller,
   error}. Owned by B2: leaving B2 or that home cancels it, another file replaces it, and only the reading still in the
   map may write its rooms (TECH #119: 本案、這次選檔及取消訊號). */
const quickReads = new Map();
/** A pick stored but not read in this tab (a reload, another home opened meanwhile, or another tab's pick): id -> note. */
const planReadNotes = new Map();
const watchedPlanReaders = new Set();
let entryNote = '';
const planMedia = file => MEDIA.includes(file.type) || (!file.type && /\.pdf$/i.test(file.name));
const wrongPlanMedia = '請選擇 JPG、PNG、WebP、GIF 或 PDF。';
function beginQuickPlan(file, extra = {}) {
  openQuickPlan(newQuickHome(extra), file);
}
function openQuickPlan(id, file) {
  // Read on B2 (pickPage starts it), so the answer lands on the page that shows it.
  quickReads.set(id, {status:'waiting', file});
  go('pick', id);
}
/** 「先用範例平面圖試試」: the bundled sample, parsed like an upload; nothing is sent to the reading service. */
function beginQuickSample(caseIndex, extra = {}) {
  const id = newQuickHome(extra);
  const project = projects.get(id);
  const result = planResponseFromAnalysis(SAMPLE_PLAN_ANALYSIS);
  applySpaceFile(project.draft, {name:'範例平面圖'}, result, {preferReference:true, syncSelection:false});
  project.draft.activeSpace = 0;
  project.draft.samplePlan = true;
  if (Number.isInteger(caseIndex) && styleCase(caseIndex)) {
    project.draft.designStylesMode = 'lead';
    pickLooks(project.draft, [{index:caseIndex, weight:100}]);
  }
  project.name = '範例：' + project.draft.spaces.map(space => space.name).join('、');
  saveProjects([], project);
  go('pick', id);
}
/** The QR contains a public phone entry, with no desktop project's identifier or materials. */
function captureStartPage() {
  const handheld = matchMedia('(max-width: 767px)').matches;
  const status = el('p', {role:'status'});
  let options;
  if (handheld) {
    const start = button('在這支手機開始巡拍', async () => {
      start.disabled = true;
      const reuse = whereHome();
      if (whereSourceReady(reuse)) await beginQuickCapture(status, entryExtra('scan'), reuse);
      if (start.isConnected) start.disabled = false;
    }, null, 'button primary');
    options = [el('p', {}, '跟著畫面指引拍房間。照片會存在這支手機。'), start, status];
  } else return scanQrPage(status);
  return focusedFlow('flow-capture-start', null, null,
    [el('h1', {}, '用手機拍一圈'), ...options],
    el('a', {href:addressProject() && draft.entry ? href('where') : '#where', class:'button secondary'}, '‹ 換一種方式'));
}

/* 12/08 C2 (N17_Scan): the computer shows the QR beside a picture of what the phone shows. The phone keeps its own
   walk-through, so the computer does not follow it live: 手機連線 says 即將開放 and nothing is sent. */
function scanQrPage(status) {
  const url = new URL('/?flow=quick#capture-start', location.origin).href;
  const code = el('canvas', {role:'img', 'aria-label':'手機巡拍 QR Code', hidden:''});
  import('./capture-qr.js').then(async ({default:qr}) => {
    if (!code.isConnected) return;
    await qr.toCanvas(code, url, {width:104, margin:0});
    if (code.isConnected) code.hidden = false;
  }).catch(() => { status.textContent = '請在手機打開 ' + url; });
  const localRoom = draft.entry?.path === 'scan' && draft.spaces.find(space => space.capture?.phase === 'complete');
  // The phone's own screen (space-capture-panel): one segment per photo, six at most. It does not read doors, windows
  // or furniture, so the picture shows only the count.
  const arc = index => {
    const point = degrees => { const r = (degrees - 90) * Math.PI / 180; return (130 + 125 * Math.cos(r)).toFixed(1) + ' ' + (130 + 125 * Math.sin(r)).toFixed(1); };
    return `<path class="${index < 5 ? 'done' : 'now'}" d="M${point(index * 60 + 4)} A125 125 0 0 1 ${point(index * 60 + 56)}"/>`;
  };
  const ready = localRoom
    ? el('a', {class:'scan-board-ready', href:href('gather') + '&captureReview=' + encodeURIComponent(localRoom.id)}, '手機拍好了，挑風格 →')
    : el('button', {type:'button', class:'scan-board-ready', onclick:() => {
      status.textContent = '電腦接著做即將開放。請在拍攝的手機上接著挑風格。';
    }}, '手機拍好了，挑風格 →');
  return el('section', {class:'scan-board'},
    el('div', {class:'scan-board-stage', role:'img', 'aria-label':'手機上看到的畫面示意'},
      el('div', {class:'scan-board-chips'}, el('span', {class:'scan-board-chip'}, IC.check(), '已拍 5/6')),
      svg(`<svg class="scan-board-ring" width="260" height="260" viewBox="0 0 260 260" aria-hidden="true">${[0, 1, 2, 3, 4, 5].map(arc).join('')}</svg>`),
      el('div', {class:'scan-board-caption'}, '手機上看到的畫面：跟著圓圈轉，綠色就是拍好了')),
    el('section', {class:'scan-board-panel'},
      el('a', {class:'scan-board-back', href:addressProject() && draft.entry ? href('where') : '#where'}, '‹ 換一種方式'),
      el('h1', {}, '用手機拍一圈'),
      el('div', {class:'scan-board-qr'}, el('div', {class:'scan-board-code'}, code),
        el('span', {}, '手機相機掃這個 QR，', el('b', {}, '直接在瀏覽器打開'), '，在手機上開始拍。', el('br'), '不用下載任何 App。')),
      el('ol', {class:'scan-board-steps'},
        ['站在房間中間，跟著圓圈慢慢轉一圈', '穩住手機，畫面清楚就會自動拍', '家具不用搬，各個角度拍到就好', '照片存在手機，拍完再確認一個尺寸'].map(text => el('li', {}, text))),
      ready,
      el('div', {class:'scan-board-status'}, IC.lock(16), el('div', {},
        el('b', {}, '手機連線：即將開放'), el('span', {}, '現在請在拍攝的手機上接著挑風格'))),
      status,
      el('span', {class:'scan-board-note'}, '照片只存在拍攝的手機，不會公開。')));
}

async function beginQuickCapture(note, extra = {}, reuse = null) {
  if (!matchMedia('(max-width: 767px)').matches) {
    if (reuse) go('capture-start', reuse.id);
    else location.hash = '#capture-start';
    return;
  }
  const id = reuse?.id ?? newQuickHome(extra);
  const from = location.hash;
  if (reuse) {
    const status = await changeQuickSource(reuse, 'scan');
    if (from !== location.hash || !sourceChangeReady(id, status, note)) return;
  } else {
    saveProjects([], projects.get(id));
    await draftStore.idle();
  }
  const project = projects.get(id);
  if (from !== location.hash) return;
  if (!project?.gen || draftStore.isOpen(project.lastOp) || !project.draft.spaces[0]) {
    note.textContent = '草稿還沒存好。請確認這台裝置有可用空間，再開啟巡拍。';
    return;
  }
  location.assign('/capture/?' + new URLSearchParams({project:id, room:project.draft.spaces[0].id}));
}
/* ---- 12/06 B0 首頁 → B1 選格局 (boards 111/112 B0／B0m, 2/9 B1／B1m, 102/103 B1′／B1′m, 104 B1″m) ----
   B0 says what happens in one line and has one button. B1 asks 「你要設計哪裡？」: a common whole-floor layout (six) with
   its rough size, one room with its size, or the person's own plan, walk-through or sentence. The house condition is
   asked once, here. Every way ends in the same hand-over, toStylePage, with the home already holding its rooms.
   A layout or a room is turned into the plan reader's own answer (entry-presets.js) and parsed like an upload. */
function toStylePage(id) {
  go('styles', id);
}
/** The look pictures shown on B0, from the looks the style page offers. */
const HOUSE_AGES = [['新成屋', () => ic('<path d="M4 21V9l8-5 8 5v12"/><path d="M9 21v-6h6v6"/><path d="M16 3l1 1M19 5l1-1M18 2v1"/>', 18)],
  ['中古屋', () => ic('<path d="M3 21V10l6-5 6 5v11"/><path d="M15 21V13h6v8"/><path d="M7 21v-4h4v4"/><path d="M8 11h2"/>', 18)]];
const ROOM_ICONS = {
  客廳:'<path d="M4 11V9a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2"/><path d="M3 11h18v6H3z"/><path d="M5 17v2"/><path d="M19 17v2"/>',
  臥室:'<path d="M3 18V7"/><path d="M3 13h18v5"/><path d="M21 18v-5a3 3 0 0 0-3-3h-7v3"/><circle cx="7" cy="10.5" r="1.6"/>',
  廚房:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 10h16"/><circle cx="9" cy="6.5" r="1"/><circle cx="15" cy="6.5" r="1"/><path d="M9 14v3"/>',
  衛浴:'<path d="M4 12h16v3a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"/><path d="M6 12V6a2 2 0 0 1 4 0"/><path d="M7 19l-1 2"/><path d="M17 19l1 2"/>',
  書房:'<path d="M3 9h18"/><path d="M5 9v10"/><path d="M19 9v10"/><path d="M14 9v5h5"/><path d="M8 5h4v4H8z"/>',
  陽台:'<path d="M4 13h16"/><path d="M4 13v7"/><path d="M20 13v7"/><path d="M8 13v7M12 13v7M16 13v7"/><path d="M12 10c-2-1-2-4 0-6 2 2 2 5 0 6z"/>',
};
const roomIcon = (name, size = 32) => ic(ROOM_ICONS[name] ?? ROOM_ICONS.客廳, size);
const sayIcon = () => ic('<path d="M4 5h16v11H9l-5 4z"/>', 32);

/* ---- 12/07 B0 首頁 (boards NH0_Home／NMH0_Home), #223 hero ----
   One picture: a furnished two-bedroom home seen from above with the roof off, from the first frame (北歐, the largest paint).
   After load (#233) it changes look every 5 s with the same camera and layout, 北歐 → 木質 → 侘寂, built up in layers:
   the furniture lifts off, the next look's bare shell comes, its big pieces drop in, then its soft things; the label of
   the look being built lights up and is underlined. index.html (homeStack) adds the parts; it runs before the script
   arrives: index.html has the same markup in #quick-entry-preview and render keeps that scene (data-keep-node="home-scene"),
   so it never restarts or moves.
   Reduced motion: it stands still on 北歐. A hidden page pauses it (html[data-hidden], set in index.html).
   The pictures are ours (imagery/home-looks/SOURCES.md); 示意 says it is an example, not the user's home. */
const HOME_LAYERS = [['nord', 'high'], ['oak', 'low'], ['wabi', 'low']];
const HOME_LOOKS = [['oak', '木質'], ['nord', '北歐'], ['wabi', '侘寂']];
const HOME_SIZES = '(min-width: 560px) and (max-width: 1023px) and (max-height: 500px) calc(50vw - 32px), (min-width: 1880px) 1280px, (min-width: 1024px) calc(100vw - 600px), (min-width: 768px) 760px, 100vw';
function entryHomeScene() {
  // The browser picks the file for the shown width and pixel ratio. sizes comes before srcset and src comes last: WebKit
  // starts loading as soon as either is set, and without sizes it took the image as 100vw wide and fetched the 2560 files.
  // Each look is a <picture>: AVIF (about half the bytes) where the browser takes it, WebP otherwise.
  // 木質 and 侘寂 (low) hold their files in data-srcset／data-src until the page has loaded, as in index.html, so 北歐
  // (the largest paint) does not share the line with them; a scene built later wakes them at once.
  const layer = ([name, priority]) => {
    const files = type => [900, 1200, 1800, 2560].map(width => './imagery/home-looks/' + name + '-' + width + '.' + type + ' ' + width + 'w').join(', ');
    const src = './imagery/home-looks/' + name + '-1200.webp';
    const later = priority === 'low';
    const set = type => later ? {'data-srcset':files(type)} : {srcset:files(type)};
    const img = el('img', {class:'home0-layer home0-' + name, alt:'', width:1536, height:1024, decoding:'async', fetchpriority:priority, sizes:HOME_SIZES,
      ...(later ? {'data-srcset':files('webp'), 'data-src':src} : {})});
    const picture = el('picture', {}, el('source', {type:'image/avif', sizes:HOME_SIZES, ...set('avif')}), img);
    // Files only once the img is inside its <picture>: WebKit picks at once and would fetch the WebP as well.
    if (!later) { img.setAttribute('srcset', files('webp')); img.setAttribute('src', src); }
    return picture;
  };
  const house = el('div', {class:'home0-house'}, HOME_LAYERS.map(layer), el('span', {class:'home0-tag', 'aria-hidden':'true'}, '示意'));
  const wake = () => {
    if (!house.isConnected) return;
    for (const node of house.querySelectorAll('[data-srcset]:not([srcset])')) {
      node.srcset = node.dataset.srcset;
      if (node.dataset.src) node.src = node.dataset.src;
    }
    globalThis.homeStack?.(house.parentNode);   // the build-up (#233), from index.html
  };
  if (document.readyState === 'complete') requestAnimationFrame(wake); else addEventListener('load', wake, {once:true});
  return el('div', {class:'home0-scene', role:'img', 'aria-label':'示意：同一個兩房一廳的家，換成北歐、木質、侘寂風格', 'data-keep-node':'home-scene'},
    house,
    el('div', {class:'home0-looks'}, HOME_LOOKS.map(([key, name]) => el('span', {class:'home0-look home0-look-' + key}, name)),
      el('span', {class:'home0-more'}, '還有 ' + (STYLE_CATEGORIES.length - HOME_LOOKS.length) + ' 種')));
}
function entryHomePage() {
  return el('section', {class:'home0', 'aria-labelledby':'entry-title'},
    el('header', {class:'home0-header'},
      el('a', {href:'#entry', 'aria-label':'首頁', 'data-focus-key':'home-entry', 'data-keep-node':'home-entry'}, brandMark(30)),
      el('nav', {'aria-label':'首頁導覽'}, el('a', {href:'#pricing', class:'home0-nav-link home0-pricing'}, '方案'),
        el('a', {href:'#homes', class:'home0-nav-link home0-homes', 'data-focus-key':'home-homes', 'data-keep-node':'home-homes'}, '我的家'))),
    el('div', {class:'home0-copy'},
      el('h1', {id:'entry-title'}, '一分鐘，', el('br'), '看見你家', el('br'), '裝好的樣子。'),
      el('p', {id:'entry-description'}, el('span', {class:'home0-wide'}, '選你的格局、挑喜歡的風格，', el('br'), '馬上變成可以走進去的 3D。'),
        el('span', {class:'home0-narrow'}, '選格局、挑風格，馬上變成 3D。')),
      el('div', {class:'home0-go'}, el('a', {href:'#where', class:'home0-start', 'data-focus-key':'home-start', 'data-keep-node':'home-start'},
        '開始設計', ic('<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>', 18)), el('small', {}, '免費・不用登入'))),
    entryHomeScene());
}

/** B1's choices on this visit. `mode`: floor (整層), room (一間) or mine (我有圖). The first pick is the board's. */
const WHERE_START = Object.freeze({mode:'floor', layout:'2r1l', ping:25, room:'衛浴', roomPing:2, age:'中古屋', say:false, from:null});
const whereChoice = {...WHERE_START};
/** The home B1 was opened for (返回 from the style page): its choices are shown again and 下一步 changes it while no
 *  3D was made from it. */
function whereHome() {
  const params = new URLSearchParams(location.hash.split('?')[1] ?? '');
  const id = params.get('project');
  const project = id && projects.get(id);
  const entry = project?.draft.quickDesign && project.draft.entry;
  if (entry?.path === 'plan' && params.get('fallback') === 'layout' && !quickRooms(project.draft).length) {
    if (whereChoice.from !== id) Object.assign(whereChoice, {...WHERE_START, from:id});
    return project;
  }
  if (['say', 'scan'].includes(entry?.path) && !project.draft.generated && !project.draft.seen3D) {
    if (whereChoice.from !== id) Object.assign(whereChoice, {...WHERE_START, from:id, mode:'mine',
      age:project.draft.houseAge === '新成屋' ? '新成屋' : '中古屋'});
    return project;
  }
  if (!entry || !['preset', 'room'].includes(entry.path)) return null;
  if (whereChoice.from !== id) {
    Object.assign(whereChoice, {from:id, mode:entry.path === 'room' ? 'room' : 'floor', age:project.draft.houseAge === '新成屋' ? '新成屋' : '中古屋'},
      entry.path === 'room' ? {room:entry.room, roomPing:entry.ping} : {layout:entry.layout, ping:entry.ping});
  }
  return project.draft.generated || project.draft.seen3D ? null : project;
}
function whereSourceReady(reuse) {
  const id = addressProject();
  if (!id || reuse) return true;
  const current = projects.get(id)?.draft;
  if (!current) { location.hash = '#homes'; return false; }
  go(current.generated || current.seen3D || current.manualLayout === 'ready' ? 'result'
    : current.entry?.path === 'say' ? 'heard' : 'pick', id);
  return false;
}
function newQuickHome(extra = {}) {
  const id = createProject('pick');
  Object.assign(projects.get(id).draft, {quickDesign:true, idea:'', spaces:[Object.assign(namedSpace('客廳'), {assumed:true})], activeSpace:0,
    sceneMode:'orbit', daylight:'noon', lightsOn:false}, extra);
  entrySay = false;
  return id;
}
/** The own plan, walk-through and sentence do not ask the house condition on B1, so they keep the home's default. */
const entryExtra = path => ({entry:{path}});
async function updateQuickDesign(project, update) {
  await draftStore.idle();
  if (!project?.gen || projects.get(project.id) !== project || draftStore.isOpen(project.lastOp) || project.planCommit) return 'stale';
  project.planCommit = true;
  let result;
  try {
    result = await draftStore.updateQuickDesign({projectId:project.id, gen:project.gen, rev:project.rev}, record => {
      const current = projectFromRecord(record);
      if (!update(current.draft)) return null;
      current.draft.editedAt = Date.now();
      const {content} = draftParts(current);
      return {...content, history:lightHistory(content.history), future:lightHistory(content.future)};
    });
  } finally { delete project.planCommit; }
  if (result.status === 'done') {
    if (projects.get(project.id) === project) {
      const taken = projectFromRecord(result.record, {page:project.page, view:draftParts(project).view});
      putProject(project.id, taken);
      if (projectId === project.id) showProject(taken);
    }
    announce();
  } else if (result.status === 'stale') await refreshFromStore(false);
  return result.status;
}

function sourceChangeReady(id, status, note) {
  if (status === 'done') return true;
  if (status === 'plan-reading') go('pick', id);
  else if (note) note.textContent = status === 'stale' ? '作品已更新，請確認內容後再試一次。' : '草稿還沒存好，請重試。';
  return false;
}

function resetQuickLayout(state) {
  Object.assign(state, {homeModel:undefined, wholePlan:undefined, samplePlan:undefined, manualLayout:undefined,
    generated:undefined, composeRequested:false, brief:undefined, briefFor:undefined, briefJob:undefined});
}

function changeQuickSource(project, path, idea = '') {
  return updateQuickDesign(project, state => {
    if (state.generated || state.seen3D || !state.entry || state.entry.path === 'plan' && quickRooms(state).length) return false;
    if (path === 'scan' && state.entry.path === 'scan') return true;
    resetQuickLayout(state);
    state.entry = {path};
    state.idea = idea;
    state.spaces = path === 'scan' ? [Object.assign(namedSpace('客廳'), {assumed:true})] : [];
    return true;
  });
}
/** 下一步：挑風格 for a layout or a room: the home gets the rooms (and, for a layout, the floor plan), then the style page. */
async function finishWhere() {
  const from = location.hash;
  const reuse = whereHome();
  if (!whereSourceReady(reuse)) return;
  const age = whereChoice.age;
  const floor = whereChoice.mode === 'floor';
  const layout = layoutById(whereChoice.layout), room = singleRoom(whereChoice.room);
  const result = planResponseFromAnalysis(floor ? layoutAnalysis(layout.id, whereChoice.ping) : singleRoomAnalysis(room.name, whereChoice.roomPing));
  if (!result) return;
  const entry = floor ? {path:'preset', layout:layout.id, ping:whereChoice.ping} : {path:'room', room:room.name, ping:whereChoice.roomPing};
  const label = (floor ? layout.name : room.name) + '・約 ' + pingLabel(floor ? layout.pings : room.pings, entry.ping).replace(/\+$/, ' 坪以上');
  if (reuse) {
    const waiting = await draftStore.readPlanRead(reuse.id);
    if (location.hash !== from || projects.get(reuse.id) !== reuse) return;
    if (waiting) { go('pick', reuse.id); return; }
  }
  const id = reuse?.id ?? newQuickHome();
  const project = projects.get(id);
  const state = project.draft;
  const sameLayout = state.entry?.path === entry.path && state.entry?.layout === entry.layout && state.entry?.room === entry.room;
  if (!sameLayout || state.entry.ping !== entry.ping) {
    if (!sameLayout) state.spaces = [Object.assign(namedSpace('客廳'), {assumed:true})];
    Object.assign(state, {activeSpace:0, homeModel:undefined, wholePlan:undefined, samplePlan:undefined});
    applySpaceFile(state, {name:label}, result, {preferReference:true, syncSelection:false});
    if (state.homeModel) {
      state.homeModel.source = {...state.homeModel.source, kind:'preset'};
      state.homeModel.scale = {...state.homeModel.scale, detail:'常見格局的暫估尺寸'};
    }
    for (const space of state.spaces) {
      space.source = 'preset';
      delete space.planRoomName;
      for (const field of ['w', 'd']) if (!space.manualDimensions?.has(field)) (space.estimated ??= new Set()).add(field);
    }
    state.activeSpace = 0;
    project.name = state.spaces.filter(space => space.name).map(space => space.name).join('、');
  }
  Object.assign(state, {houseAge:age, entry:{...entry, label}});
  saveProjects([], project);
  whereChoice.from = null;
  // Back from the style page comes to this home's B1, so pressing 下一步 again does not start a second home.
  history.replaceState(history.state, '', href('where', id));
  toStylePage(id);
}
function wherePage() {
  const phone = matchMedia('(max-width: 767px)').matches;
  // Opened for a home and left without 下一步: a plain B1 starts from the board's first pick again.
  if (whereChoice.from && !new URLSearchParams(location.hash.split('?')[1] ?? '').get('project')) Object.assign(whereChoice, WHERE_START);
  whereHome();
  const choice = whereChoice;
  if (designServiceOff && choice.mode === 'mine') Object.assign(choice, {mode:'floor', say:false});
  const note = el('small', {class:'where-note', role:'status'}, entryNote);
  entryNote = '';
  const pick = change => () => { Object.assign(choice, change); render(false); };
  const keyed = (node, key) => { node.dataset.focusKey = key; return node; };
  const take = file => {
    if (!file) return;
    if (!planMedia(file)) { note.textContent = wrongPlanMedia; return; }
    const reuse = whereHome();
    if (!whereSourceReady(reuse)) return;
    if (reuse) openQuickPlan(reuse.id, file);
    else beginQuickPlan(file, entryExtra('plan'));
  };
  const layout = layoutById(choice.layout), room = singleRoom(choice.room);
  const card = (key, pressed, onclick, ...content) => el('button', {type:'button', class:'where-card', 'aria-pressed':String(pressed), 'data-focus-key':key, onclick}, ...content);
  const layouts = el('div', {class:'where-grid where-layouts', role:'group', 'aria-label':'整層格局'}, LAYOUTS.map(item =>
    card('layout:' + item.id, choice.mode === 'floor' && item.id === choice.layout, pick({mode:'floor', layout:item.id, say:false, ping:item.id === choice.layout ? choice.ping : item.pings[1]}),
      svg(layoutSvg(item)), el('b', {}, item.name))));
  const rooms = el('div', {class:'where-grid where-rooms', role:'group', 'aria-label':'只做一間'}, SINGLE_ROOMS.map(item =>
    card('room:' + item.name, choice.mode === 'room' && item.name === choice.room, pick({mode:'room', room:item.name, say:false, roomPing:item.name === choice.room ? choice.roomPing : item.pings[1]}),
      roomIcon(item.name), el('b', {}, item.name))));
  const upload = el('label', {class:'where-upload',
    ondragover:event => { event.preventDefault(); upload.dataset.over = 'true'; },
    ondragleave:() => { delete upload.dataset.over; },
    ondrop:event => { event.preventDefault(); delete upload.dataset.over; take(event.dataTransfer?.files?.[0]); }},
    el('input', {type:'file', accept:MEDIA.join(','), 'aria-label':'上傳平面圖', 'aria-describedby':'where-upload-hint where-upload-privacy',
      onchange:event => { const file = event.target.files[0]; event.target.value = ''; take(file); }}),
    el('span', {class:'where-upload-icon', 'aria-hidden':'true'}, IC.upload()),
    el('span', {class:'where-upload-text'}, el('b', {}, '上傳平面圖'),
      el('small', {id:'where-upload-hint'}, phone ? '建商圖、手繪、截圖、拍照都可以' : '建商圖、手繪、拍照都行')));
  const scan = el('button', {type:'button', class:'where-card where-mine-card', onclick:() => {
    const reuse = whereHome();
    if (whereSourceReady(reuse)) beginQuickCapture(note, entryExtra('scan'), reuse);
  }}, ic('<path d="M4 8h4l2-3h4l2 3h4v11H4z"/><circle cx="12" cy="13" r="3.5"/>', 32), el('b', {}, phone ? '人在現場：拍一圈' : '拍一圈'));
  const say = el('button', {type:'button', class:'where-card where-mine-card', 'aria-pressed':String(choice.say), 'aria-controls':choice.say ? 'where-say' : null, 'data-focus-key':'where-say',
    onclick:() => { choice.say = !choice.say; if (choice.say && !phone) choice.mode = 'mine'; render(false); if (choice.say) screen.querySelector('#where-say input')?.focus(); }},
    sayIcon(), el('b', {}, '說一句'));
  const sayPanel = choice.say && el('div', {class:'where-say entry-form', id:'where-say'},
    el('p', {}, '說說想設計的空間，會先用常見的格局排，之後可以換成你家的平面圖。'),
    sayBox({label:'想設計什麼空間？', placeholder:'例如：兩房一廳的房子', state:entryBrief, empty:'先說一句想設計的空間。', send:idea => {
      if (!meaningfulIdea(idea)) return missingIdeaMessage;
      const reuse = whereHome();
      if (!whereSourceReady(reuse)) return;
      if (!reuse) {
        choice.say = false;
        beginIdea('heard', idea, {quickDesign:true, ...entryExtra('say')});
        return;
      }
      const from = location.hash;
      inBackground(async () => {
        const status = await changeQuickSource(reuse, 'say', idea);
        if (from !== location.hash || !sourceChangeReady(reuse.id, status, note)) return;
        choice.say = false;
        entryBrief.idea = '';
        go('heard', reuse.id);
      });
    }}));
  const older = el('p', {class:'where-older'},
    button('先用範例平面圖試試', () => beginQuickSample(undefined, entryExtra('sample')), null, 'text-link link-button'),
    el('a', {href:'#browse', class:'text-link'}, '逛風格範例'));
  // #217: with no design service there is nothing to read a plan, photos or a sentence, so only the sample is offered.
  const mine = designServiceOff ? [note, older] : [el('div', {class:'where-grid where-mine'}, upload, scan, say),
    el('small', {id:'where-upload-privacy', class:'where-privacy'}, '選擇平面圖後會送至 AI 讀圖服務。'), note, older];
  const age = el('div', {class:'where-age'},
    el('span', {class:'where-label', id:'where-age-label'}, '屋況'),
    el('div', {class:'where-segment', role:'group', 'aria-labelledby':'where-age-label'}, HOUSE_AGES.map(([name, icon]) =>
      keyed(button([icon(), name], pick({age:name}), choice.age === name), 'age:' + name))),
    choice.age === '中古屋' && !phone && el('small', {class:'where-age-note'}, '中古屋會把拆除、水電更新算進報價'));
  const sizes = (label, pings, current, key) => el('div', {class:'where-size'},
    el('span', {class:'where-label', id:'where-size-label'}, label),
    el('div', {class:'where-chips', role:'group', 'aria-labelledby':'where-size-label'}, pings.map(ping =>
      keyed(button(pingLabel(pings, ping), pick({[key]:ping}), ping === current, 'where-chip'), key + ':' + ping))));
  const next = el('button', {type:'button', class:'where-next', onclick:finishWhere}, '下一步：挑風格', IC.arrow());
  const floorSettings = [sizes('大約幾坪', layout.pings, choice.ping, 'ping'), age];
  const roomSettings = [sizes('多大', room.pings, choice.roomPing, 'roomPing'), age];
  const header = el('header', {class:'where-header'},
    el('a', {href:'#entry', class:'where-home', 'aria-label':'回首頁'}, brandMark(30)),
    el('a', {href:'#homes', class:'where-homes'}, '我的家'));
  const title = el('div', {class:'where-title'}, el('h1', {id:'where-title-text', tabindex:'-1'}, '你要設計哪裡？'),
    el('p', {}, phone ? '點一下就好' : '點一下就好，接著挑風格，馬上看到 3D。'));
  if (phone) {
    const tabs = el('div', {class:'where-segment where-tabs', role:'group', 'aria-label':'要設計的範圍'},
      [['floor', IC.home(), '整層'], ['room', roomIcon('客廳', 20), '一間'], !designServiceOff && ['mine', IC.upload(), '我有圖']].filter(Boolean).map(([mode, icon, name]) =>
        keyed(button([icon, name], pick({mode}), choice.mode === mode), 'mode:' + mode)));
    const extra = designServiceOff ? mine : [];
    const body = choice.mode === 'floor' ? [layouts, ...floorSettings, ...extra] : choice.mode === 'room' ? [rooms, ...roomSettings, ...extra] : [...mine, sayPanel];
    return el('section', {class:'where where-phone', 'aria-labelledby':'where-title-text'},
      header, title, tabs, ...body,
      choice.mode !== 'mine' && el('div', {class:'where-bar'}, next));
  }
  const panel = choice.mode === 'mine' && choice.say ? [el('h2', {}, '說一句'), sayPanel]
    : choice.mode === 'room' ? [
      el('div', {class:'where-room-preview', 'aria-hidden':'true'}, roomIcon(room.name, 56)),
      el('div', {class:'where-panel-head'}, el('h2', {}, room.name), el('small', {}, '只做這一間')), ...roomSettings]
    : choice.mode === 'floor' ? [
      el('figure', {class:'where-plan'}, svg(layoutSvg(layout, {labels:true, label:layout.name + '的常見格局：' + layout.rooms.map(([name]) => name).join('、')}))),
      el('div', {class:'where-panel-head'}, el('h2', {}, layout.name), el('small', {}, '常見格局，之後可以拖改')), ...floorSettings]
    : [el('h2', {}, '我有自己的'), el('p', {class:'muted'}, '上傳平面圖最準；人在現場可以用手機拍一圈；沒有圖也可以說一句。')];
  return el('section', {class:'where', 'aria-labelledby':'where-title-text'},
    el('div', {class:'where-main'}, header, title,
      el('div', {class:'where-section'}, el('h2', {}, '整層', el('small', {}, '新成屋、中古屋都可以')), layouts),
      el('div', {class:'where-section'}, el('h2', {}, '只做一間'), rooms),
      el('div', {class:'where-section'}, !designServiceOff && el('h2', {}, '我有自己的', el('small', {}, '最準')), ...mine)),
    el('aside', {class:'where-panel', 'aria-label':'你選的'}, ...panel,
      (choice.mode === 'floor' || choice.mode === 'room') && el('div', {class:'where-panel-go'}, next)));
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
    // #217: a static-only host has no reading service; the upload entries left on later pages say so instead of failing.
    if (designServiceOff) {
      feedback.dataset.uploadState = 'failed';
      error.textContent = '這個版本不讀檔案，' + (fromStyleCard ? '可先用預設空間。' : '可直接改下面的尺寸。');
      return;
    }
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
      state.wholePlan.size = readPlanSize(state, result.printedPing);
      state.activeSpace = Math.max(0, state.spaces.indexOf(selected));
    }
  }
  if (syncSelection) useSelectedSpace();
}

/**
 * #222: the home's total size after a read. A total printed on the plan is used as read; without one, a size worked out
 * from guessed rooms is only 暫估 until the owner confirms it. A measured outline needs neither: its size is measured.
 * The guessed rooms are spread over a printed or confirmed total, so the quote follows that total. A printed total is
 * taken as 權狀 (basis 'deed') until the owner says it is indoor, so 公設 does not inflate the rooms.
 */
function readPlanSize(state, printed) {
  const measured = Boolean(measuredHome(state));
  for (const space of state.spaces) delete space.sizedToTotal;
  if (printed) {
    const size = {ping:printed, source:'printed', basis:'deed'};
    fitPlanRooms(state, size);
    return size;
  }
  if (measured || !state.spaces.some(space => space.unsure)) return undefined;
  const ping = planFacts(null, state.spaces.map(space => ({kind:space.kind, w:space.w, d:space.d}))).ping;
  return ping ? {ping, source:'guessed'} : undefined;
}
// Fitted sizes follow the owner's total: generation keeps them (sizeSource 'plan'), like sizes read from the plan.
// A measured outline keeps its sizes, so the list and the quote match the plan and 3D.
function fitPlanRooms(state, size) {
  sizeRoomsToTotal(state.spaces, size, {measured:Boolean(measuredHome(state))}).forEach((fitted, index) => {
    const space = state.spaces[index];
    if (fitted === space) return;
    Object.assign(space, {w:fitted.w, d:fitted.d, sizedToTotal:true});
    space.estimated?.delete('w');
    space.estimated?.delete('d');
  });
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
  const field = el('textarea', {maxlength:800, 'aria-label':label, placeholder, rows:3, oninput:() => { putDraft('idea', field.value); }}, draft.idea);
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
  putDraft('impressionStyle', style);
  finishFocusedSketch(style, proposedSpaces(draft.idea));
  putDraft('seenSketch', true);
  // #98 (behind the flag): after the look, the same conditions page as the text path, then the generated layout.
  if (generativeFlow()) putDraft('designStyles', [{index:style, weight:100}]);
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
    if (!draft.spaces[draft.activeSpace]?.name) putDraft('activeSpace', draft.spaces.indexOf(named[0]));
    useSelectedSpace();
    return 'result';
  }
  if (!named.length) {
    putDraft('spaces', [Object.assign(applySpaceBrief(namedSpace('客廳'), draft.idea), {assumed:true})]);
    putDraft('activeSpace', 0);
  } else if (!draft.spaces[draft.activeSpace]?.name) putDraft('activeSpace', draft.spaces.indexOf(named[0]));
  useSelectedSpace();
  putDraft('sceneMode', 'orbit');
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
    el('small', {id:'space-image-privacy', class:'muted'}, '沒有也沒關係，先用範例空間。' + (designServiceOff ? '這個版本不讀照片或平面圖。' : '選檔後會送至 AI 讀圖服務。')));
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


function useSelectedSpace() {
  const space = draft.spaces[draft.activeSpace];
  setRoom(space.room ?? 0);
  const named = projects.get(projectId);
  named.name = (draft.spaces.map(item => item.name).filter(Boolean).join('、') || '新空間') + (named.origin?.kind === 'conflict' ? CONFLICT_SUFFIX : '');
}

// The first visit has one progress bar: 選風格 → 你的空間 → 完成設計. It ends at the 3D; later pages (unlock, editor,
// drawings, the project page) have none.
function focusedPhases(active, labels = ['選風格','你的空間','完成設計']) {
  if (active == null || active >= labels.length) return null;
  return el('ol', {class:'focused-phases','aria-label':'設計階段'},
    labels.map((label,index) =>
      el('li', { ...(index === active ? {'aria-current':'step'} : {}), 'data-done':index < active }, label)));
}

function backToHome(className = '') {
  return el('a', {href:'#entry', class:['return-home', className].filter(Boolean).join(' '), 'aria-label':'回首頁'},
    brandMark(28), el('span', {}, '回首頁'));
}

function focusedHeader(step, labels) {
  return el('header', {class:'focus-flow-header'},
    backToHome(), focusedPhases(step, labels), accountMenu());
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
      putDraft('activeSpace', Number(event.target.value));
      useSelectedSpace();
      putDraft('editMessage', '');   // the last change's note (its quote) belongs to the room it was made in, as in 整戶 (#76)
      putDraft('drawing', 'A-01');
      putDraft('drawingTab', '平面');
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
  if (field !== 'h' && space.sizedToTotal) return 'plan';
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
  putDraft('homeModel', wholeHomeFromBrief(draft.spaces.filter(space => space.name && !space.assumed), draft.idea));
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
/* #119: 'quick' is the free path of the 12/05 boards (B1 drop a plan → B2 read it while picking looks → B3 the whole home).
   It is what the shipped generative default opens. An address that asks for ?flow=generative keeps the v120 opening
   (one sentence → B2 → first draft) for links and checks made before it. */
const FLOWS = ['generative', 'classic', 'quick'];
try {
  const asked = new URLSearchParams(location.search).get('flow');
  if (FLOWS.includes(asked)) sessionStorage.setItem(FLOW_KEY, asked);
} catch { /* storage may be off: the flag is then only read from the address */ }
function chosenFlow() {
  // #217: the other flows start from a sentence the design service reads; a static-only host keeps the quick flow.
  if (designServiceOff) return 'quick';
  const asked = new URLSearchParams(location.search).get('flow');
  if (FLOWS.includes(asked)) return asked;
  try {
    const stored = sessionStorage.getItem(FLOW_KEY);
    if (FLOWS.includes(stored)) return stored;
  } catch { /* The shipped default still works without storage. */ }
  return document.documentElement.dataset.defaultFlow === 'generative' ? 'quick' : 'classic';
}
function generativeFlow() {
  return chosenFlow() !== 'classic';
}
/** The opening of the 12/05 free path: a plan first (B1), then B2／B′. */
const quickFlow = () => chosenFlow() === 'quick';
/** A layout the design service made (kind 'brief', converter generative-home/1): kept as it is. */
const generatedHome = (state = draft) => state.homeModel?.source?.kind === 'brief' && state.homeModel.source.converter === GENERATIVE_CONVERTER;
/* One design job per project: {step, status:'pending'|'error', error, controller}. Keyed by the project id, not the draft
   object, because another tab's save replaces this tab's draft object (refreshFromStore) while the request runs. */
const jobsByKey = new Map();
const jobKey = state => { for (const [id, project] of projects) if (project.draft === state) return id; return state; };
const designJobs = {get:state => jobsByKey.get(jobKey(state)), set:(state, job) => jobsByKey.set(jobKey(state), job), delete:state => jobsByKey.delete(jobKey(state))};

// draft.style (0–2) stays for photos and older pages. designStyles stores the full choice.
/* #161 (user 12/09): no generated style picture anywhere, 原創案例 included. A style shows a real room photo
   of the room asked for (stylePhotoKey; requestRoomType when a page has no room of its own), else a board of its own
   3D finishes (styleVisual). Each entry: [name, roomType => photo address or null]. */
const stylePictureSrc = (index, roomType) => { const key = stylePhotoKey(index, roomType); return key ? roomPhotoSrc(key, 800) : null; };
const BASE_DESIGN_STYLES = ['靜謐橡木', '霧灰極簡', '墨綠復古', '暖光木質', '日式無印', '書牆收納']
  .map((name, index) => [name, roomType => stylePictureSrc(index, roomType)]);
/* The 挑風格 wall's real room photos (16:10, ROOM_PHOTOS). The first four load at once; the others when they come within 200 px of the screen (the
   browser's own lazy loading fetches the whole wall on a phone, past the 600 KB first-screen budget). A photo that has
   loaded is drawn at once on every later redraw, so picking a style does not fade the wall in again.
   A redraw keeps a tile's old photo when nothing in it changed (data-keep-node), so what is watched is chosen after
   the redraw, from the photos on screen, not from the ones just built. */
const wallPhotosLoaded = new Set();
const wallPhotoObserver = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
  for (const {isIntersecting, target} of entries) if (isIntersecting) {
    wallPhotoObserver.unobserve(target);
    if (target.dataset.srcset) target.srcset = target.dataset.srcset;
    target.src = target.dataset.src;
  }
}, {rootMargin:'200px 0px'}) : null;
function wallPhoto(key, order) {
  const loaded = wallPhotosLoaded.has(key), now = loaded || order < 4 || !wallPhotoObserver;
  const srcset = `${roomPhotoSrc(key, 800)} 800w, ${roomPhotoSrc(key, 1200)} 1200w`, src = roomPhotoSrc(key, 800);
  // sizes and srcset before src: WebKit starts loading when src is set, and would fetch both sizes.
  // Cards are 16:10, two across on a phone or a tablet, three on a desktop (.category-look-grid).
  const image = el('img', {class:'category-look-photo', sizes:'(max-width: 1050px) 50vw, 360px',
    width:800, height:500, alt:'',
    decoding:loaded ? 'sync' : 'async', 'data-loaded':loaded ? '' : null,
    onload:event => { wallPhotosLoaded.add(key); event.currentTarget.dataset.loaded = ''; },
    ...now ? {srcset, src} : {'data-srcset':srcset, 'data-src':src}});
  return image;
}
function watchWallPhotos() {
  if (!wallPhotoObserver) return;
  wallPhotoObserver.disconnect();
  for (const image of screen.querySelectorAll('.category-look img[data-src]:not([src])')) wallPhotoObserver.observe(image);
}
/* 12/09: a style with no real photo for the room shows a board of its own 3D finishes (style-specs.js). Each tile is
   drawn in its colour first; its texture loads like the wall's photos. */
function materialBoardView(id, order, cls = 'category-look-board', loading) {
  const board = materialBoard(id);
  if (!board) return null;
  return el('span', {class:cls, 'aria-hidden':'true'},
    board.tiles.map(({role, src, color}) => el('span', {class:'category-look-tile', 'data-role':role, style:`background-color:${color}`},
      el('img', {alt:'', decoding:'async', loading, width:256, height:256, onload:() => wallPhotosLoaded.add(src),
        ...order < 4 || !wallPhotoObserver || wallPhotosLoaded.has(src) ? {src} : {'data-src':src}}))),
    el('span', {class:'category-look-dots'}, [board.metal, board.ceramic].map(color => el('i', {style:`background-color:${color}`}))));
}
const DESIGN_STYLES = [...BASE_DESIGN_STYLES, ...STYLE_PRESETS.map(item => [item.name, roomType => stylePictureSrc(item.index, roomType)])];
/** A style's picture away from the wall: its real photo, else its material board (read out as `alt` when given). */
function styleVisual(index, {roomType, alt = '', ...attrs} = {}) {
  const src = stylePictureSrc(index, roomType);
  // No width/height: a height attribute would beat each spot's CSS aspect-ratio and stretch the photo.
  if (src) return el('img', {src, alt, decoding:'async', ...attrs});
  // loading:'lazy' (the 逛範例 cards) goes on the board's tiles: set before their src, so they wait too.
  const board = materialBoardView(index, 0, 'style-board', attrs.loading);
  if (board && alt) { board.removeAttribute('aria-hidden'); board.setAttribute('role', 'img'); board.setAttribute('aria-label', alt); }
  return board;
}
const pingText = label => label === '30 以上' ? '30 坪以上' : label + ' 坪';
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

/** The answer goes into the project's draft as it is when the answer arrives (onDone(result, latest)). */
function runDesignStep(state, step, body, onDone, onFail) {
  const key = jobKey(state);
  const current = jobsByKey.get(key);
  if (current?.status === 'pending' && current.step === step) return;
  const controller = new AbortController();
  const job = {step, status:'pending', controller};
  jobsByKey.set(key, job);
  const latest = () => (typeof key === 'string' && projects.get(key)?.draft) || state;
  generateSpace(body, {signal:controller.signal}).then(result => {
    if (jobsByKey.get(key) !== job) return;
    jobsByKey.delete(key);
    const target = latest();
    onDone(result, target);
    saveProjects();
    if (target === draft) render(false);
  }, error => {
    if (jobsByKey.get(key) !== job || error.kind === 'aborted') return;
    Object.assign(job, {status:'error', error});
    onFail?.();
    if (latest() === draft) render(false);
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
    setExpected(projectId, null);   // B4 no longer waits for a first draft in this tab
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
    readingFor.delete(projectId);   // the confirmed sentence is read (once for every tab), not held back by the failed one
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

/** The rooms that will be designed, with the second room's use applied (its name and kind). */
/** The brief already has a room for this use (a 書房 read from the sentence): the answer confirms it, nothing is renamed. */
function plannedUse(rooms, use) {
  return rooms.find(room => room.use === use || room.name.includes(use) || (use === '書房' && room.kind === '書房'));
}
function plannedRooms(state) {
  const rooms = (state.brief?.rooms ?? []).map(room => ({...room}));
  if (state.quickDesign && state.brief?.scope === 'home' && /[一二三四五六七八九兩1-9]\s*房\s*[一二三兩1-3]\s*廳/.test(state.idea)
    && !/只(?:想|做|要|設計|規劃)|部分空間/.test(state.idea)) {
    for (const [name, pattern, id] of [['廚房', '廚房|廚衛', 'quick-default-kitchen'], ['衛浴', '衛浴|浴室|廁所|廚衛', 'quick-default-bath']]) {
      const excluded = new RegExp('(?:不做|不要|不用|不含|不需要|無).{0,8}(?:' + pattern + ')').test(state.idea);
      if (!excluded && rooms.length < MAX_BRIEF_ROOMS && !rooms.some(room => room.kind === name || room.id === id)) {
        rooms.push({id, name, kind:name});
      }
    }
  }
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
/** The looks by name. Picked in the six-look picker (#112), two are mixed evenly with no share shown; a home whose
 *  looks were mixed with the earlier sliders (no designStylesMode) keeps showing its shares. */
const lookNames = (looks, state = draft) => state?.designStylesMode === 'lead' || looks.length < 2
  ? looks.map(item => DESIGN_STYLES[item.index][0]).join('＋') + (looks.length > 1 ? '（自動混合）' : '')
  : looks.map(item => DESIGN_STYLES[item.index][0] + ' ' + item.weight + '%').join('、');
function conditionList(state, rooms = plannedRooms(state), scopedPlan = false, draftPhase = true, looks = designStylesOf(state)) {
  const answers = state.answers ?? {};
  const styles = lookNames(looks, state);
  const uses = rooms.filter(room => room.use).map(room => room.name + (room.name === room.use ? '' : '→' + room.use));
  return el('dl', {class:'flow-conditions'}, [
    scopedPlan ? ['空間來源', '所選平面圖'] : state.idea && ['你說的', state.idea],
    ['空間', rooms.map(room => room.name + (room.w && room.d ? ' ' + room.w + '×' + room.d + (draftPhase ? '（暫估）' : '') : '')).join('、') || '待補'],
    uses.length > 0 && ['用途', uses.join('、')],
    // 精簡流程 (#112): these are no longer asked; a draft that still has them (saved before) says what it sends.
    answers.household && ['住幾人', answers.household],
    answers.area && ['約幾坪', answers.areaPing ? pingText(answers.area) : '不知道'],
    (answers.musts ?? []).length > 0 && ['一定要有', answers.musts.join('、')],
    ['風格', styles],
    ['想要的感覺', (state.stylePreferences ?? []).join('；') || '—'],
    !scopedPlan && (state.corrections ?? []).length > 0 && ['補充', state.corrections.join('；')],
  ].filter(Boolean).flatMap(([term, value]) => [el('dt', {}, term), el('dd', {}, value)]));
}

const handheldPlan = matchMedia('(max-width: 1023px)');   // oak.css: the narrow plan column (phone, tablet)
handheldPlan.addEventListener?.('change', () => { if (screen.querySelector('.flow-brief-diagram')) render(false); });
/** #174 B2's sketch of what was heard: a concept plan on the closest common layout, with the work spot when the owner
 *  asked for one, and one line saying the sizes are estimates. Screen readers get the rooms and their sizes as a list. */
function briefDiagramView(rooms, state) {
  const answers = state.answers ?? {};
  const areaPing = answers.areaPing ? Number(answers.areaPing) : undefined;
  const work = wantsWorkspace([state.idea, ...(state.brief?.needs ?? []), ...(answers.musts ?? []), ...(state.corrections ?? [])]);
  // #186: a narrow column draws the plan for itself (a wide home upright, text ≥ 11 px); crossing 1023 px redraws it.
  const drawing = conceptPlanSvg(rooms, {areaPing, work, phone:handheldPlan.matches});
  return drawing && el('figure', {class:'flow-brief-diagram'}, svg(drawing),
    el('ul', {class:'sr-only', 'aria-label':'要設計的空間'}, conceptPlanRooms(rooms, {areaPing}).map(room => el('li', {}, el('span', {}, room.name), el('small', {}, room.size)))),
    el('figcaption', {}, conceptPlanNote(rooms)));
}
/* B2 先看初稿（2026-12-03 前段少按鈕）: the sentence is read in the background. By default the page shows what was
   understood and the look recommended for it, with one main action, 先看初稿: the home's 送出 and this press are the two
   main actions before B4. 「再補幾個細節」 opens the earlier questions and the 1–3 look mix on the same page; whatever is
   filled in goes into the same draft request. A press made while the sentence is still being read is kept and goes on
   to B4 as soon as the reading is in; a failed reading keeps the sentence and the press, and 重試 continues from there.
   Who sends a request, and what a press means across tabs, is decided by the draft store's design jobs (#108,
   claimJob in fast-route/lib/draft-store.js): see 「B2／B4 design jobs」 below. */
/* A sentence of taste typed but not yet added (加上) is kept by home and generation for this tab's session: a reload
   shows it again, also after a crash. It is only text in a field: it never sends anything on its own. */
const TASTE_PREFIX = 'interior-design.taste.';
const tasteKey = (id, gen) => TASTE_PREFIX + id + '.' + (gen ?? '0');
const typedTastes = new Map();   // when sessionStorage is off
/** A taste as compared: the same words with other spacing, punctuation, case or full-width forms are the same taste. */
const tasteWords = text => String(text ?? '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}]+/gu, '');
/** The tastes with `text` added once: a sentence already there (as compared) is not added again, also by another tab. */
const withTaste = (list, text) => {
  const words = tasteWords(text);
  return !words || list.some(item => tasteWords(item) === words) ? list : [...list, String(text).trim()].slice(-6);
};
function typedTaste(id = projectId) {
  const gen = projects.get(id)?.gen ?? null;
  try { return sessionStorage.getItem(tasteKey(id, gen)) ?? sessionStorage.getItem(tasteKey(id, null)) ?? ''; }
  catch { return typedTastes.get(id) ?? ''; }
}
function setTypedTaste(id, value) {
  const gen = projects.get(id)?.gen ?? null;
  typedTastes.set(id, value ?? '');
  try {
    sessionStorage.removeItem(tasteKey(id, null));
    if (value) sessionStorage.setItem(tasteKey(id, gen), value); else sessionStorage.removeItem(tasteKey(id, gen));
  } catch { /* this tab's memory still holds it */ }
}
/* Builds of #108 before this one coordinated tabs with localStorage notes that held the sentence itself (reading),
   heartbeats (alive) and drawing notes, and kept B2 notes under a per-tab id. They are removed on start; a typed taste
   they kept moves to its home. Nothing of the homes themselves is touched. */
(function clearOldCoordination() {
  try { for (const key of Object.keys(localStorage)) if (/^interior-design\.(reading|drawing|alive)\./.test(key)) localStorage.removeItem(key); }
  catch { /* storage off */ }
  try {
    for (const key of Object.keys(sessionStorage)) {
      const old = /^interior-design\.b2\.(?:[0-9a-z]{16,}\.)?(taste|intent)\.(.+)$/.exec(key);
      if (key !== 'interior-design.tab' && !old) continue;
      if (old?.[1] === 'taste' && sessionStorage.getItem(tasteKey(old[2], null)) == null) {
        try { const text = JSON.parse(sessionStorage.getItem(key)); if (typeof text === 'string' && text) sessionStorage.setItem(tasteKey(old[2], null), text); }
        catch { /* not readable: dropped */ }
      }
      sessionStorage.removeItem(key);
    }
  } catch { /* storage off */ }
})();

/** The six looks ordered for this home by the design service's helper (design-proposal.js) when it is there. */
function recommendedLooks(state) {
  return typeof designProposalLib.recommendGenerativeStyles === 'function'
    ? designProposalLib.recommendGenerativeStyles({idea:state.idea, household:state.answers?.household, secondRoom:state.answers?.secondRoom,
      preferences:state.answers?.musts ?? [], needs:state.brief?.needs ?? []}) : BASE_DESIGN_STYLES.map((_, index) => index);
}
/** Until the owner picks, the looks follow the recommendation (recomputed as answers change) and are what is sent. */
const looksPicked = state => Boolean(state.designStyles?.length) && state.designStylesFrom !== 'recommended';
/** What B2／B3 show: worked out on each view, written to the draft only when the draft is asked for (a view saves nothing). */
const shownLooks = state => looksPicked(state) ? designStylesOf(state) : [{index:recommendedLooks(state)[0], weight:100}];
const shownMain = state => shownLooks(state).reduce((best, item) => item.weight > best.weight ? item : best).index;
function followRecommendation(state) {
  if (looksPicked(state)) return;
  const index = recommendedLooks(state)[0];
  if (state.designStylesFrom === 'recommended' && state.designStyles?.length === 1 && state.designStyles[0].index === index) return;
  setDesignStyles(state, [{index, weight:100}]);
  state.designStylesFrom = 'recommended';
}
function pickLooks(state, styles) {
  setDesignStyles(state, styles);
  state.designStylesFrom = 'picked';
}

const lookOrders = new Map();   // projectId → {idea, order}: the order the looks were first shown in (this tab)
/** The six looks, one option group shared by B2 and B3 (精簡流程 #112): the first tap picks a look in place of the
 *  recommended one, a second look tapped is mixed in evenly (at most two, no share to set), a third replaces the second. */
/** A look tapped on B2／B3. The cards are kept through redraws (data-keep-node) with the handler of their first
 *  drawing, so the home is read as it is at the tap. */
function toggleLook(index) {
  if (!/^#(heard|styles|pick)(\?|$)/.test(location.hash)) return;
  if (draft.quickDesign) { toggleQuickLook(draft, index); return; }
  const state = draft, chosen = shownLooks(state).map(item => item.index);
  const update = indexes => {
    // Picked here: the first look sets the walls and floors, the second the furniture and fabrics (#112). Saved only
    // by a tap, never by showing the page; it changes how rooms look, not what is sent (the request is the same).
    state.designStylesMode = 'lead';
    pickLooks(state, indexes.map(item => ({index:item, weight:100 / indexes.length})));
    saveProjects();
    render(false);
  };
  if (!looksPicked(state)) update([index]);
  else if (chosen.includes(index)) { if (chosen.length > 1) update(chosen.filter(item => item !== index)); }
  else update(chosen.length < 2 ? [...chosen, index] : [chosen[0], index]);
}
function lookPicker(state) {
  const chosen = shownLooks(state).map(item => item.index);
  const picked = looksPicked(state);
  // The looks keep the places they were first shown in for this sentence (#113): the reading coming back can change
  // the recommendation, which moves the 推薦 mark (and, before a pick, the look that is on), never the cards.
  const recommended = recommendedLooks(state);
  let shownOrder = lookOrders.get(projectId);
  if (!shownOrder || shownOrder.idea !== state.idea) lookOrders.set(projectId, shownOrder = {idea:state.idea, order:recommended});
  const names = chosen.map(index => DESIGN_STYLES[index][0]);
  const roomType = requestRoomType(state);
  return [
    el('div', {class:'flow-look-row', role:'group', 'aria-label':'風格'}, shownOrder.order.map(index => {
      const [name] = DESIGN_STYLES[index];
      // Kept in place through redraws (the reading coming back, another tab): a press that started on a card ends on it.
      return el('button', {type:'button', class:'flow-look', 'data-look':String(index), 'data-focus-key':'look:' + index,
        'data-keep-node':'look:' + index, 'aria-pressed':String(chosen.includes(index)), onclick:() => toggleLook(index)},
        styleVisual(index, {roomType}), el('span', {}, name, index === recommended[0] && el('small', {class:'flow-recommended'}, '推薦')));
    })),
    state.designStylesMode !== 'lead' && chosen.length > 1
      // An older home mixed with the sliders: its shares, as saved; a tap makes it a pick of at most two.
      ? el('p', {class:'flow-look-status', role:'status'}, '目前：', el('strong', {}, lookNames(shownLooks(state), state)), '。點一個就改成新的選法。')
      : el('p', {class:'flow-look-status', role:'status'}, picked ? '你選的：' : '推薦：', el('strong', {}, names.join('＋')),
        names.length > 1 ? '，兩種自動混合。' : picked ? '。想混搭，再點一個。' : '。照你說的挑的，點別的就換。'),
  ];
}
/** The sentence of taste and its chips (B2 details, B3). */
function tasteField(state, onChange) {
  const id = projectId;
  const taste = el('input', {type:'text', maxlength:'60', placeholder:'例如：再暖一點，不要太灰', 'aria-label':'想要的感覺',
    'data-focus-key':'taste', value:typedTaste(id), oninput:event => setTypedTaste(id, event.target.value)});
  const addTaste = () => {
    const text = taste.value.trim();
    if (!text) { taste.focus(); return; }
    state.stylePreferences = withTaste(state.stylePreferences ?? [], text);
    setTypedTaste(id, '');
    saveProjects();
    onChange();
  };
  taste.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); addTaste(); } });
  return [
    el('div', {class:'flow-taste'}, taste, el('button', {type:'button', class:'pill-btn', 'data-focus-key':'taste-add', onclick:addTaste}, '加上')),
    (state.stylePreferences ?? []).length > 0 && el('ul', {class:'flow-chips', 'aria-label':'想要的感覺'}, state.stylePreferences.map((text, index) => el('li', {},
      el('span', {}, text), el('button', {type:'button', 'aria-label':'拿掉：' + text, onclick:() => { state.stylePreferences.splice(index, 1); saveProjects(); onChange(); }}, '×')))),
  ];
}

/* ---- B2／B4 design jobs (#108) ----
 * Reading the sentence (stage 'understand') and drawing the first draft (stage 'draft') are jobs of the draft store
 * (claimJob in fast-route/lib/draft-store.js). A job is the project, its generation, the stage and a digest of the exact
 * request this tab would send. One read-write transaction decides who sends: this tab ('own'), another tab already
 * sending the same request ('follow'), a finished one ('done', its result read back, no request), or one that failed
 * (everyone sees 重試) or whose outcome is unknown (sent by a tab that is gone: never sent again without the person
 * choosing to). The sender sends only after a second transaction marks its attempt dispatched, and its answer is kept
 * only while it is still that attempt; it goes into the home only while the home still points at that job and asks
 * for the same thing. Other tabs hear of every change on a BroadcastChannel and read the job again (also when shown
 * again and every two seconds while someone else sends), so a missed message is not lost.
 * A press before the sentence is read is an intent owned by this page (the store checks it); a reload of this tab
 * takes it back (the page hands it over on pagehide), a copy or a restore cannot, and leaving B2 cancels it. */
const jobViews = new Map();     // projectId|stage → {keys:Set, pointer, jobs:{key → job}, alive, at}
const jobRuns = new Map();      // job key → this page's attempt: {attemptId, stage, body, idea, projectId, outcome?, unsaved?}
const claiming = new Set();     // projectId|stage: a claim of this page is on its way
const storageTrouble = new Map();   // projectId → what to try again when the store could not be written
const intents = new Map();      // projectId → 'creating' | 'mine' | 'checking'
const pressAgain = new Set();   // projectId: a press that a restored tab cannot prove was its own
const INTENT_PREFIX = 'interior-design.intent.';
const EXPECT_PREFIX = 'interior-design.expect.';
const HANDOFF_KEY = 'interior-design.handoff';
const sessionJson = key => { try { return JSON.parse(sessionStorage.getItem(key) ?? 'null'); } catch { return null; } };
const setSession = (key, value) => { try { if (value == null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* this page only */ } };
const intentRef = id => sessionJson(INTENT_PREFIX + id);
const expectedJob = id => sessionJson(EXPECT_PREFIX + id);
const setExpected = (id, key) => setSession(EXPECT_PREFIX + id, key);
/* The page that wrote this tab's waiting press hands it to its own reload: written on pagehide, read once on start.
   A copied or restored tab never has it (the old page is still open, or never got to hide). */
const handedFrom = (() => {
  const handoff = sessionJson(HANDOFF_KEY);
  setSession(HANDOFF_KEY, null);
  return handoff?.doc && Date.now() - handoff.at < 60000 ? handoff.doc : null;
})();
addEventListener('pagehide', () => setSession(HANDOFF_KEY, {doc:TAB_ID, at:Date.now()}));
addEventListener('pageshow', event => { if (event.persisted) setSession(HANDOFF_KEY, null); });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
/** Job work started from a render runs after it (never inside a render). */
const later = work => setTimeout(() => Promise.resolve().then(work).catch(error => console.warn('design job', error?.name)), 0);
const readingFor = new Map();   // projectId → {idea, key}: the reading this page claimed or follows for the sentence
const mergeTried = new Map();   // job key → 'trying' | 'in' | 'replaced': taking a finished job into the home
const pressedHere = new Set();  // first-draft job keys claimed by a press on this page
const unsentHere = new Set();   // attempts of this page whose dispatch the store could not write (nothing was sent)

/** SHA-256 of the request as sent (canonical JSON); a shorter digest where the browser offers no SubtleCrypto. */
async function requestDigest(body) {
  const text = canonicalJson(body);
  try {
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
    return [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
  } catch { return 'h' + textHash(text); }
}
/** The first-draft request for a draft (B4's 'draft' phase): what is sent, what its digest is made of. */
function firstDraftBody(state) {
  const preliminaryRooms = plannedRooms(state);
  const base = preliminaryRooms.map(({w, d, h, ...room}) => room);
  const conditions = {...designConditions(state, base, false)};
  const sizeHints = preliminaryRooms.flatMap(space => {
    const axes = textSizeValues(space);
    return Object.keys(axes).length ? [{id:space.id, ...axes}] : [];
  });
  if (sizeHints.length) conditions.sizeHints = sizeHints;
  const brief = state.brief ? {...state.brief, rooms:state.brief.rooms.map(({w, d, h, ...room}) => room)} : {scope:base.length > 1 ? 'home' : 'room',
    summary:'先選了' + designStylesOf(state).map(item => DESIGN_STYLES[item.index][0]).join('＋') + '風格，要設計' + base.map(room => room.name).join('、'),
    rooms:base.map(({id, name, kind}) => ({id, name, kind})), needs:[], questions:[]};
  return {step:'generate', phase:'draft', idea:state.idea ?? '', brief, styleIndex:mainStyle(state), styles:designStylesOf(state), conditions};
}
/** A copy of a project's draft with this press applied (a taste typed but not added, the recommended look, B4 asked for). */
function pressedDraft(project, typed) {
  const parts = draftParts(project);
  const next = projectFromRecord({id:project.id, name:project.name, draft:parts.content, rev:project.rev, gen:project.gen}, {page:project.page, view:parts.view}).draft;
  if (typed) next.stylePreferences = withTaste(next.stylePreferences ?? [], typed);
  followRecommendation(next);
  next.composePhase = 'draft';
  next.composeRequested = true;
  next.editedAt = Date.now();
  const {content} = draftParts({draft:next});
  return {next, content:{...content, history:lightHistory(content.history), future:lightHistory(content.future)}};
}
/** Into the home: a finished first draft (only fields of the draft; the rest of the latest home stays as it is). */
const mergeFirstDraft = (project, job) => project.draft?.firstDraft?.job === job.key && !project.draft.composeRequested ? null
  : {...project.draft, composeRequested:false,
    firstDraft:{at:job.settledAt ?? Date.now(), rooms:job.result.rooms, homeModel:job.result.homeModel, notes:job.result.notes,
      styles:job.result.styles, designStylesMode:project.draft.designStylesMode ?? null, job:job.key}};
/** Into the home: what was understood, only while the home is still about the sentence that was read. */
const mergeReading = idea => (project, job) => project.draft?.idea !== idea || (project.draft.briefFor === idea && project.draft.briefJob === job.key) ? null
  : {...project.draft, brief:job.result.brief, briefFor:idea, briefJob:job.key};
/** The first-draft merge, valid only while the stored home still asks for exactly what this job drew. */
async function draftMergeCheck(id) {
  const record = await draftStore.read(id);
  if (!record) return () => null;
  const digest = await requestDigest(firstDraftBody(projectFromRecord(record).draft));
  return (project, job) => project.rev === record.rev && job.digest === digest ? mergeFirstDraft(project, job) : null;
}

function jobStatus(job, alive) {
  if (!job) return 'none';
  if (['done', 'failed', 'unknown'].includes(job.state)) return job.state;
  // This page's own attempt with no run: one whose dispatch this page could not write is still unsent (stale), else unknown.
  if (job.owner === TAB_ID) return jobRuns.has(job.key) ? 'running' : unsentHere.has(job.attemptId) && job.state === 'reserved' ? 'stale' : 'unknown';
  const living = alive ? alive.includes(job.owner) : Date.now() - (job.dispatchedAt ?? job.at) < 100000;
  return living ? 'running' : job.state === 'reserved' ? 'stale' : 'unknown';
}
/** Read the jobs a page shows (the stage's current one, and `keys`); redraw when what it shows changed. */
async function refreshJobs(id, stage, keys = []) {
  const project = projects.get(id);
  if (!project?.gen) return;
  const slot = id + '|' + stage, known = jobViews.get(slot);
  const wanted = new Set([...(known?.keys ?? []), ...keys].filter(Boolean));
  const [read, alive] = await Promise.all([draftStore.readJobs({projectId:id, gen:project.gen, stage, keys:[...wanted]}), draftStore.liveTabs()]);
  if (read === undefined) return;
  // Keys this page started to watch meanwhile (a claim that committed while this read ran) stay watched, with what
  // their claim returned until a read includes them.
  const current = jobViews.get(slot);
  const jobs = {...(read?.jobs ?? {})};
  for (const key of current?.keys ?? []) { if (!wanted.has(key) && current.jobs[key]) jobs[key] ??= current.jobs[key]; wanted.add(key); }
  const view = {keys:wanted, pointer:read?.pointer ?? null, jobs, alive, at:Date.now()};
  const shown = value => value && JSON.stringify([value.pointer, [...value.keys].sort(), Object.values(value.jobs).map(job => [job.key, jobStatus(job, value.alive), job.attemptId])]);
  jobViews.set(slot, view);
  if (shown(view) !== shown(known) && projectId === id && location.hash.startsWith(stage === 'understand' ? '#heard' : '#composing')) render(false);
}
const viewOf = (id, stage) => jobViews.get(id + '|' + stage);
function rememberClaim(id, stage, claim) {
  const view = viewOf(id, stage) ?? {keys:new Set(), pointer:null, jobs:{}, alive:null, at:0};
  view.keys.add(claim.key);
  if (claim.job) view.jobs[claim.key] = claim.job;
  if (['own', 'follow', 'done'].includes(claim.status) && claim.explicit !== false) view.pointer = claim.key;
  jobViews.set(id + '|' + stage, view);
}
jobChannel?.addEventListener('message', ({data}) => {
  if (!data?.projectId || data.projectId !== projectId) return;
  if (location.hash.startsWith('#heard')) inBackground(() => refreshJobs(data.projectId, 'understand'));
  if (location.hash.startsWith('#composing') || location.hash.startsWith('#heard')) inBackground(() => refreshJobs(data.projectId, 'draft'));
  if (location.hash.startsWith('#composing')) inBackground(() => refreshJobs(data.projectId, 'confirmed'));
});
const watchJobs = () => {
  if (document.visibilityState === 'hidden' || !projects.get(projectId)?.gen) return;
  if (location.hash.startsWith('#heard')) refreshJobs(projectId, 'understand').catch(() => {});
  if (location.hash.startsWith('#composing')) { refreshJobs(projectId, 'draft').catch(() => {}); refreshJobs(projectId, 'confirmed').catch(() => {}); }
};
document.addEventListener('visibilitychange', watchJobs);
setInterval(() => {
  // Someone else sends: their page may close (its lock goes) without a word.
  const busy = stage => Object.values(viewOf(projectId, stage)?.jobs ?? {}).some(job => ['reserved', 'dispatched'].includes(job.state) && job.owner !== TAB_ID);
  if ((location.hash.startsWith('#heard') && busy('understand')) || (location.hash.startsWith('#composing') && (busy('draft') || busy('confirmed')))) watchJobs();
}, 2000);

/** This page sends one claimed attempt: dispatch first, then the request, then its answer (kept until it is stored). */
async function runJob(id, claim, body, stage, {idea = null, pending = null} = {}) {
  const key = claim.key, attemptId = claim.job.attemptId;
  jobRuns.set(key, {attemptId, stage, body, idea, projectId:id});
  const sent = await draftStore.dispatchJob({key, attemptId, owner:TAB_ID}, id);
  if (sent !== true) {
    jobRuns.delete(key);
    // The store could not mark it sent: nothing went out. Say so; 重試本機儲存 sends this same attempt's request then.
    if (sent === 'unavailable') { unsentHere.add(attemptId); storageTrouble.set(id, () => {}); }
    if (sent === 'plan-reading') reopenPendingPlan(id);
    if (sent === 'stale' && pending) {
      pressedHere.delete(key);
      await refreshFromStore(false);
      reopenOfflineConfirmation(id, pending);
    }
    await refreshJobs(id, stage, [key]);
    if (sent === 'unavailable' && projectId === id) render(false);
    return;
  }
  let outcome;
  try {
    const result = await generateSpace(body);
    outcome = {ok:true, result:stage !== 'understand' ? {rooms:result.rooms, homeModel:result.homeModel, notes:result.notes, styles:body.styles} : {brief:result}};
  } catch (error) {
    outcome = {ok:false, known:Boolean(error?.known), kind:error?.kind ?? 'network', message:error?.message ?? ''};
  }
  jobRuns.get(key).outcome = outcome;
  await storeOutcome(key);
}
/** Store an answer of this page (again, after the store could not take it: no new request). */
async function storeOutcome(key) {
  const run = jobRuns.get(key);
  if (!run?.outcome) return;
  const id = run.projectId;
  saveProjects();
  await draftStore.idle();
  let settled;
  for (let round = 0; round < 3; round++) {
    const merge = run.stage === 'draft' ? await draftMergeCheck(id) : run.stage === 'confirmed' ? await confirmedMergeCheck(id) : mergeReading(run.idea);
    settled = round === 0 ? await draftStore.settleJob({key, attemptId:run.attemptId, outcome:run.outcome, merge}, id)
      : {...settled, ...await draftStore.mergeJob({key, merge}, id)};
    // The home moved on between reading it and storing: check again on the new revision.
    if (settled.status !== 'done' || settled.merged || run.stage === 'understand') break;
    const record = await draftStore.read(id);
    if (!record || record.rev === settled.rev) break;
  }
  run.unsaved = settled.status === 'unavailable';
  if (!run.unsaved) jobRuns.delete(key);
  if (settled.merged) announce();
  await refreshFromStore(true);
  await refreshJobs(id, run.stage, [key]);
  if (projectId === id) render(false);
}

/** B2: the sentence is read once for every tab of this home (claim; the sender reads, the others wait for it). */
async function claimReading(id, {retryOf = null} = {}) {
  const slot = id + '|understand';
  if (claiming.has(slot)) return;
  claiming.add(slot);
  try {
    saveProjects();
    await draftStore.idle();
    const project = projects.get(id);
    if (!project?.gen) { storageTrouble.set(id, () => claimReading(id, {retryOf})); return; }
    const idea = project.draft.idea ?? '';
    const body = {step:'understand', idea};
    const claim = await draftStore.claimJob({projectId:id, gen:project.gen, stage:'understand', digest:await requestDigest(body), owner:TAB_ID,
      merge:mergeReading(idea), retryOf});
    if (claim.status === 'unavailable' || claim.status === 'gone') { storageTrouble.set(id, () => claimReading(id, {retryOf})); return; }
    storageTrouble.delete(id);
    readingFor.set(id, {idea, key:claim.key});
    rememberClaim(id, 'understand', claim);
    if (claim.status === 'own') runJob(id, claim, body, 'understand', {idea});
    if (claim.status === 'done') await refreshFromStore(true);
  } finally {
    claiming.delete(slot);
    if (projectId === id && location.hash.startsWith('#heard')) render(false);
  }
}
/** Whether this page may still act on the press it kept for this home (a reload of the page that pressed may). */
async function checkIntent(id) {
  const ref = intentRef(id), project = projects.get(id);
  if (intents.has(id) || !ref) return;
  if (!project?.gen || ref.gen !== project.gen) { setSession(INTENT_PREFIX + id, null); return; }
  intents.set(id, 'checking');
  let verdict = await draftStore.adoptIntent({projectId:id, gen:ref.gen, intentId:ref.id, owner:TAB_ID, from:handedFrom});
  // The page being reloaded may hold its lock a moment longer.
  for (let tries = 0; verdict === 'copy' && handedFrom && tries < 8; tries++) {
    await sleep(250);
    verdict = await draftStore.adoptIntent({projectId:id, gen:ref.gen, intentId:ref.id, owner:TAB_ID, from:handedFrom});
  }
  if (verdict === 'mine' || verdict === 'adopted') intents.set(id, 'mine');
  else {
    intents.delete(id);
    // The store cannot be read: keep the press's note and ask again from 重試本機儲存 (not on every redraw).
    if (verdict === 'unavailable') storageTrouble.set(id, () => {});
    else setSession(INTENT_PREFIX + id, null);
    if (verdict === 'orphan') pressAgain.add(id);
  }
  if (projectId === id && location.hash.startsWith('#heard')) render(false);
}
/** Leaving B2 (back, another home): a press that has not been sent yet does not go on by itself. */
function dropIntent(id) {
  const ref = intentRef(id), project = projects.get(id);
  intents.delete(id);
  setSession(INTENT_PREFIX + id, null);
  if (ref && project?.gen) draftStore.cancelIntent({projectId:id, gen:ref.gen, intentId:ref.id, owner:TAB_ID});
}

/** Into B4 with what is on the page: one claim; this press's own change is written only if this page is the sender. */
function startFirstDraft(state, options = {}) {
  const id = projectId, slot = id + '|draft';
  if (claiming.has(slot)) return;
  claiming.add(slot);
  claimFirstDraft(id, options).catch(error => console.warn('first draft', error?.name)).finally(() => claiming.delete(slot));
}
async function claimFirstDraft(id, {intent = false, retryOf = null, replace = false} = {}) {
  let claim, body, typed;
  for (let round = 0; round < 4; round++) {
    // The waiting press goes on only while it is still this page's and B2 is still open (leaving cancels it).
    if (intent && (!intentRef(id) || intents.get(id) !== 'mine' || projectId !== id || !location.hash.startsWith('#heard'))) return;
    saveProjects();
    await draftStore.idle();
    const project = projects.get(id);
    if (!project?.gen) { storageTrouble.set(id, () => startFirstDraft(project?.draft, {intent, retryOf, replace})); break; }
    typed = typedTaste(id).trim();
    const {next, content} = pressedDraft(project, typed);
    body = firstDraftBody(next);
    const ref = intent ? intentRef(id) : null;
    const digest = await requestDigest(body);
    // The press asks for more than the stored home does (a taste typed again): it goes in with the draft it meets.
    const carry = digest !== await requestDigest(firstDraftBody(project.draft));
    claim = await draftStore.claimJob({projectId:id, gen:project.gen, stage:'draft', digest, owner:TAB_ID,
      rev:project.rev, patch:() => content, carry, merge:mergeFirstDraft, retryOf, intent:ref?.id ?? null});
    if (claim.status !== 'stale') break;
    await refreshFromStore(false);   // another tab changed the home meanwhile: press again on what it is now
  }
  if (!claim || ['unavailable', 'gone'].includes(claim.status)) {
    storageTrouble.set(id, () => startFirstDraft(projects.get(id)?.draft, {intent, retryOf, replace}));
    if (projectId === id) render(false);
    return;
  }
  storageTrouble.delete(id);
  if (intent) {
    const ref = intentRef(id), project = projects.get(id);
    if (ref && project?.gen && !['own', 'follow', 'done'].includes(claim.status)) draftStore.cancelIntent({projectId:id, gen:ref.gen, intentId:ref.id, owner:TAB_ID});
    intents.delete(id);
    setSession(INTENT_PREFIX + id, null);
    if (claim.status === 'not-owner') { if (projectId === id) render(false); return; }
  }
  if (claim.status === 'stale') { if (projectId === id) render(false); return; }
  // The press is in the store: the taste it carried was sent (or is being drawn by the other tab) with it.
  if (['own', 'follow', 'done'].includes(claim.status) && typed) setTypedTaste(id, '');
  // The press's own change (or a finished draft taken in) is in the home now: the other tabs read it.
  if (claim.status === 'own' || claim.merged || claim.carried) announce();
  setExpected(id, claim.key);
  pressedHere.add(claim.key);
  rememberClaim(id, 'draft', claim);
  if (claim.status === 'own') runJob(id, claim, body, 'draft');
  await refreshFromStore(false);
  if (projectId !== id) return;
  const target = claim.status === 'done' && (claim.merged || projects.get(id)?.draft.firstDraft?.job === claim.key) ? 'first-draft' : 'composing';
  if (location.hash.startsWith('#' + target)) render(false);
  else if (replace || location.hash.startsWith('#composing')) location.replace(href(target));
  else go(target);
}

/* B2's two footer buttons read the page's state when pressed, so the same button can stay on screen through a redraw
   (render keeps nodes marked data-keep-node): a press whose button-down came before the reading returned and whose
   button-up came after it is still one click. */
function pressFirstDraft() {
  if (!location.hash.startsWith('#heard')) return;
  const state = draft, id = projectId;
  pressAgain.delete(id);
  if (!meaningfulIdea(state.idea)) return;
  if (state.briefFor === state.idea && state.brief) { if (plannedRooms(state).length) startFirstDraft(state); return; }
  if (intents.has(id)) return;
  // Pressed before the sentence is read: kept as this page's intent, and B4 follows once the reading is in.
  intents.set(id, 'creating');
  render(false);
  (async () => {
    await draftStore.idle();
    const gen = projects.get(id)?.gen;
    const made = gen ? await draftStore.createIntent({projectId:id, gen, owner:TAB_ID}) : undefined;
    // Left B2 (or another home) while it was being written: the press does not go on.
    if (made && intents.get(id) !== 'creating') { draftStore.cancelIntent({projectId:id, gen, intentId:made, owner:TAB_ID}); return; }
    if (made) { setSession(INTENT_PREFIX + id, {id:made, gen}); intents.set(id, 'mine'); storageTrouble.delete(id); }
    else { intents.delete(id); storageTrouble.set(id, () => pressFirstDraft()); }
    if (projectId === id) render(false);
  })().catch(() => intents.delete(id));
}
function heardPage() {
  const state = draft;
  const id = projectId;
  state.answers ??= {musts:[]};
  const hasIdea = meaningfulIdea(state.idea);
  const brief = state.briefFor === state.idea ? state.brief : null;
  const trouble = storageTrouble.get(id);
  if (intentRef(id) && !intents.has(id) && !trouble) later(() => checkIntent(id));
  const read = readingFor.get(id);
  const readView = viewOf(id, 'understand');
  const statusOf = key => jobRuns.get(key)?.unsaved ? 'unsaved' : readView?.jobs[key] ? jobStatus(readView.jobs[key], readView.alive) : 'none';
  // A reading that failed or went unanswered stays on screen while the sentence is edited: only 重試 sends the new one.
  const held = read && read.idea !== state.idea && ['failed', 'unknown'].includes(statusOf(read.key));
  const readKey = read?.idea === state.idea || held ? read.key : null;
  const readJob = readKey ? readView?.jobs[readKey] : null;
  const reading = brief ? 'done' : readKey ? statusOf(readKey) : 'none';
  if (hasIdea && !brief && !trouble && !claiming.has(id + '|understand')) {
    // Not asked yet for this sentence, or asked by a page that closed before sending it: ask (once for every tab).
    // One sent and never answered (its page closed or reloaded meanwhile) is not sent again by itself: 重新讀取.
    if (!readKey || reading === 'stale') later(() => claimReading(id, {retryOf:readJob?.owner === TAB_ID ? readJob.attemptId : null}));
    // Read already (here or elsewhere) but not in this home yet: take it in, only while the home still has this sentence.
    else if (reading === 'done' && !mergeTried.has(readKey)) {
      mergeTried.set(readKey, 'trying');
      const key = readKey, idea = state.idea;
      later(async () => {
        const merged = await draftStore.mergeJob({key, merge:mergeReading(idea)}, id);
        if (merged.unavailable) { mergeTried.delete(key); storageTrouble.set(id, () => {}); }
        else if (merged.merged) announce();
        await refreshFromStore(true);
        if (projectId === id) render(false);
      });
    }
  }
  const rooms = brief ? plannedRooms(state) : [];
  if (state.entry?.path === 'say' && rooms.length && !trouble) {
    later(() => {
      if (projectId !== id || draft !== state || !location.hash.startsWith('#heard')) return;
      assignBriefRooms(state, rooms);
      saveProjects();
      toStylePage(id);
    });
  }
  // #119 B′: a quick design started from one sentence picks its looks here and goes straight to B3 (no first draft).
  if (state.quickDesign) return quickTextView(state, {brief, rooms, reading, readJob, trouble, hasIdea});
  // 先看初稿 was pressed by this page (or the page it reloads) while the sentence was read: the same press goes on now (once),
  // unless the reading found no room to draw (then it is dropped and the page asks for one).
  if (brief && intents.get(id) === 'mine' && !trouble) later(() => rooms.length ? startFirstDraft(draft, {intent:true}) : dropIntent(id));
  const heard = el('aside', {class:'focus-flow-visual flow-heard-panel', 'aria-labelledby':'flow-heard-title'},
    el('h2', {id:'flow-heard-title'}, '我聽懂的'),
    flowBubble(state.idea),
    trouble ? storageCard(trouble)
    // Nothing to design yet (only punctuation, or a reading with no room): say so and ask for one sentence.
    : !hasIdea || (brief && !rooms.length) ? [el('p', {class:'flow-summary'}, '還不知道要設計哪個空間。'), clarifyDesignIdea(state)]
    : reading === 'failed'
      ? [designFailure(failureOf(readJob), readJob.failure?.kind !== 'input' && (() => claimReading(id, {retryOf:readJob.attemptId}))), clarifyDesignIdea(state)]
    : reading === 'unknown'
      ? el('div', {class:'flow-failure', role:'alert'}, el('strong', {}, '還不確定讀懂了沒有'),
        el('p', {}, '送出去之後沒有收到確定的結果（斷線、分頁關掉或服務中途出錯）。你填的內容都還在。'),
        el('div', {class:'flow-failure-actions'}, button('重新讀取', () => claimReading(id, {retryOf:readJob.attemptId}), null, 'button primary')))
    : reading === 'unsaved'
      ? el('div', {class:'flow-failure', role:'alert'}, el('strong', {}, '讀好了，但還沒存進這台裝置'),
        el('div', {class:'flow-failure-actions'}, button('再存一次', () => storeOutcome(readKey), null, 'button primary')))
      : !brief ? [progressList(['聽懂你要的空間', '整理房間與生活需求'], 0, true), el('small', {class:'muted'}, '可以先按「先看初稿」，讀懂就開始畫。')]
      : [el('p', {class:'flow-summary'}, brief.scope === 'home' ? '整戶・' + rooms.length + ' 個空間' : brief.scope === 'room' ? '單一空間' : '範圍還不確定'),
        // #174: the rooms as a concept plan with their names and sizes on it, in place of the visible list of rooms.
        briefDiagramView(rooms, state),
        brief.needs.length > 0 && el('ul', {class:'flow-heard-facts'}, brief.needs.map(text => el('li', {}, text))),
        el('small', {class:'muted'}, '想改房間或需求，看到初稿後說一句就好。')]);
  // A reload of the page that pressed shows its press as waiting while the store confirms it is still its own.
  const waiting = ['creating', 'mine'].includes(intents.get(id))
    || Boolean(handedFrom && intentRef(id) && (!intents.has(id) || intents.get(id) === 'checking'));
  // B2 選風格 (精簡流程 #112): one option group (the six looks, at most two mixed evenly) and one main action, 先看初稿.
  // The household, second room, musts, area, look shares and open questions are no longer asked: they come from the
  // sentence, and the first draft takes one sentence to change.
  return focusedFlow('flow-heard', 0, heard, [
    el('h1', {tabindex:'-1'}, '選一個風格'),
    el('p', {class:'space-hint'}, '點一個喜歡的風格，想混搭再點一個（最多兩個）。'),
    el('dl', {class:'flow-conditions flow-understood'}, [
      ['你說的', state.idea || '—'],
      ['要設計', brief ? (brief.scope === 'home' ? '整戶・' : '') + rooms.map(room => room.name).join('、') : ['failed', 'unknown'].includes(reading) || trouble ? '還沒讀懂這句話' : '正在讀你說的…'],
    ].flatMap(([term, value]) => [el('dt', {}, term), el('dd', {}, value)])),
    ...lookPicker(state),
  ], hasIdea && !(brief && !rooms.length) && el('div', {class:'space-actions flow-heard-actions'},
    el('button', {type:'button', class:'button primary', 'data-focus-key':'first-draft', 'data-keep-node':'first-draft',
      ...(waiting ? {'aria-disabled':'true', 'aria-describedby':'flow-intent-note'} : {}), onclick:pressFirstDraft}, '先看初稿'),
    waiting && el('small', {id:'flow-intent-note', class:'flow-intent-note', role:'status'},
      ['failed', 'unknown'].includes(reading) ? '重試成功後就開始畫，不用再按。' : '讀懂你說的就開始畫，不用再按。'),
    !waiting && pressAgain.has(id) && el('small', {id:'flow-intent-note', class:'flow-intent-note', role:'status'}, '上次按的「先看初稿」沒有接著畫，要畫請再按一次。')));
}

// B3 換風格: kept for drafts saved on it and for B4／B5's 「改風格」. The same picker as B2, with a sentence of taste.
function stylesPage() {
  const state = draft;
  if (state.quickDesign && quickRooms(state).length) return categoryStylePage(state);
  if (!state.brief) { location.replace(href('heard')); return el('div'); }
  const redraw = () => render(false);
  const main = shownMain(state);
  // A taste typed but not added still goes with the rooms to the manual layout (#110).
  const keepTaste = () => {
    const text = typedTaste(projectId).trim();
    if (!text) return false;
    state.stylePreferences = withTaste(state.stylePreferences ?? [], text);
    setTypedTaste(projectId, '');
    return true;
  };
  return focusedFlow('flow-styles', 0,
    el('div', {class:'focus-flow-visual flow-visual'}, styleVisual(main, {roomType:requestRoomType(state), alt:DESIGN_STYLES[main][0] + '風格參考'}),
      el('span', {class:'flow-visual-pill'}, '主風格：' + DESIGN_STYLES[main][0])),
    [
      el('h1', {tabindex:'-1'}, '換風格'),
      el('p', {class:'space-hint'}, '點一個喜歡的風格，想混搭再點一個（最多兩個）。'),
      ...lookPicker(state),
      ...tasteField(state, redraw),
      el('section', {class:'flow-sent', 'aria-labelledby':'flow-sent-title'}, el('h2', {id:'flow-sent-title'}, '會帶進設計的條件'), conditionList(state, undefined, false, true, shownLooks(state))),
    ],
    el('div', {class:'space-actions'}, link('‹ 改問題', 'heard', 'text-link'),
      plannedRooms(state).length
        ? button('照這些畫一版', () => startFirstDraft(state), null, 'button primary')
        : [link('先補要設計的空間', 'heard', 'button primary'), manualDesignOption(state, keepTaste)]));
}

/* ---- #119 B2 讀圖＋挑風格 (#pick) and B′ 說一句 → 挑風格 (#heard of a quick design) ----
   The plan is read while the looks are picked; what was read is said once (rooms, 坪, windows) and can be corrected in
   place. One to three looks: the first sets the walls and floors, the rest are mixed in by rank (70／30, 50／30／20).
   There is no size step and no progress bar: 變成 3D is C1's press (startConfirmedDesign) on the rooms just read. */
const QUICK_SHARES = [[100], [70, 30], [50, 30, 20]];
const LOOK_NOTES = ['淺木、米白、安靜', '灰階、俐落', '深綠、絨布', '溫暖、家的感覺', '原木、留白', '整面櫃、好收'];
const quickPicked = state => looksPicked(state) ? designStylesOf(state).map(item => item.index) : [];
function toggleQuickLook(state, index) {
  const chosen = quickPicked(state);
  const next = chosen.includes(index) ? chosen.filter(item => item !== index)
    : chosen.length < 3 ? [...chosen, index] : [...chosen.slice(0, 2), index];
  if (next.length) {
    state.designStylesMode = 'lead';
    pickLooks(state, next.map((item, rank) => ({index:item, weight:QUICK_SHARES[next.length - 1][rank]})));
  } else {
    // Nothing picked: back to the recommended look (what is shown and sent until a pick).
    delete state.designStyles;
    delete state.designStylesFrom;
  }
  saveProjects();
  render(false);
}
/** 「靜謐橡木 70%・霧灰極簡 30%」, or the recommended look before a pick. */
function quickMix(state) {
  const looks = designStylesOf(state);
  if (!looksPicked(state)) return '先用推薦的' + DESIGN_STYLES[shownMain(state)][0] + '，點別的就換';
  return [...looks].sort((a, b) => b.weight - a.weight)
    .map(item => DESIGN_STYLES[item.index][0] + (looks.length > 1 ? ' ' + item.weight + '%' : '')).join('・');
}

const categoryPhotoMatches = new Map();
const offlineQuickStart = new Map();

async function matchCategoryPhoto(id, file) {
  const request = {matches:[], message:'正在看照片的色調…'};
  categoryPhotoMatches.set(id, request);
  render(false);
  try {
    if (!ALBUM_TYPES.includes(file.type) || file.size > 12 * 1024 * 1024) throw new Error('bad reference');
    const bitmap = await createImageBitmap(file, {resizeWidth:24, resizeHeight:24});
    const sample = document.createElement('canvas');
    sample.width = sample.height = 24;
    const context = sample.getContext('2d', {willReadFrequently:true});
    try { context.drawImage(bitmap, 0, 0, 24, 24); } finally { bitmap.close(); }
    const image = context.getImageData(0, 0, 24, 24).data;
    const colors = new Map();
    for (let pixel = 0; pixel < image.length; pixel += 4) {
      if (image[pixel + 3] < 128) continue;
      const rgb = [image[pixel], image[pixel + 1], image[pixel + 2]].map(value => Math.min(255, Math.round(value / 32) * 32));
      const color = rgb.join(',');
      colors.set(color, (colors.get(color) ?? 0) + 1);
    }
    const dominant = [...colors].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([color]) => color.split(',').map(Number));
    if (!dominant.length) throw new Error('empty reference');
    const distance = style => {
      const palette = styleSwatches(style.index).map(({color}) => [1,3,5].map(i => parseInt(color.slice(i, i + 2), 16)));
      return dominant.reduce((total, color) => total + Math.min(...palette.map(rgb =>
        rgb.reduce((sum, value, channel) => sum + (value - color[channel]) ** 2, 0))), 0);
    };
    request.matches = STYLE_CATEGORIES.map(style => ({style, distance:distance(style)}))
      .sort((a, b) => a.distance - b.distance).slice(0, 3).map(({style}) => style);
    request.message = '依照片色調推薦';
  } catch {
    request.message = '照片無法讀取。請換一張 JPG、PNG 或 WebP（12 MB 以內）。';
  }
  if (categoryPhotoMatches.get(id) === request && projectId === id && /^#(styles|pick)(\?|$)/.test(location.hash)) render(false);
}

function stylePhotoReference(id, picked, choose, fromPlan = false) {
  const photo = categoryPhotoMatches.get(id);
  const label = fromPlan ? '照這張找' : '丟照片';
  return el('div', {class:'category-style-reference'},
    el('label', {class:'button secondary'},
      el('input', {type:'file', accept:ALBUM_TYPES.join(','), 'aria-label':label, onchange:event => {
        const file = event.target.files[0];
        if (file) matchCategoryPhoto(id, file);
      }}), fromPlan && el('span', {}, '丟一張喜歡的照片'), el('strong', {}, label)),
    photo && el('p', {role:'status'}, photo.message),
    photo?.matches.length && el('div', {class:'category-style-options', role:'group', 'aria-label':'照片色調推薦'},
      photo.matches.map(style => el('button', {type:'button', class:'button secondary',
        'aria-pressed':String(picked.includes(style.index)), onclick:() => choose(style.index)}, style.name))));
}

function quickOfflineStatus(id) {
  if (offlineQuickStart.has(id)) return offlineCard();
  return navigator.onLine === false && el('p', {class:'quick-go-note', role:'status'}, '目前離線。你可以先挑風格，連上後再生成。');
}

window.addEventListener('offline', () => {
  if (/^#(styles|pick|heard)(\?|$)/.test(location.hash) && draft.quickDesign) render(false);
});
window.addEventListener('hashchange', () => {
  for (const [id, pending] of offlineQuickStart) if (pending.hash !== location.hash) offlineQuickStart.delete(id);
});
window.addEventListener('online', () => {
  const id = projectId, pending = offlineQuickStart.get(id);
  offlineQuickStart.clear();
  if (!pending || pending.hash !== location.hash) {
    if (/^#(styles|pick|heard)(\?|$)/.test(location.hash) && draft.quickDesign) render(false);
    return;
  }
  inBackground(async () => {
    await draftStore.idle();
    await refreshFromStore(false);
    const planReading = await draftStore.readPlanRead(id);
    if (projectId !== id || location.hash !== pending.hash || !projects.has(id)) return;
    const project = projects.get(id);
    showProject(project);
    const route = location.hash.slice(1).split('?')[0];
    if (project.gen !== pending.gen || storeDown || planReading || !quickDesignReady(draft, route, id)) {
      render(false);
      return;
    }
    pressQuickDesign(pending);
  });
});

function categoryStylePage(state) {
  // Once this redraw is on screen (render is synchronous).
  queueMicrotask(watchWallPhotos);
  const id = projectId;
  const picked = quickPicked(state);
  const main = shownMain(state);
  const rooms = quickRooms(state);
  const swatches = styleSwatches(main);
  const home = usableHomePlan(state.homeModel) ? state.homeModel : null;
  const active = activeSpace(state);
  const title = state.entry?.label ?? (rooms.length === 1 ? rooms[0].name : '整層・' + rooms.length + ' 個空間');
  const fromLayout = state.entry && Object.hasOwn(pages, 'where');
  const choose = index => {
    const current = quickPicked(draft);
    if (!current.includes(index) && current.length >= 3) {
      const status = screen.querySelector('#category-style-status');
      if (status) status.textContent = '已選三個風格，請先取消一個。';
      return;
    }
    toggleLook(index);
  };
  // A style kept from another picker: a plain button.
  const select = style => {
    const key = 'category-look:' + style.index;
    return el('button', {type:'button', class:'button secondary', 'data-focus-key':key, 'data-keep-node':key,
      'aria-pressed':String(picked.includes(style.index)), onclick:() => choose(style.index)}, style.name);
  };
  // A card of the wall, as on IKEA's room pages (user 12/09): a 16:10 picture, then the name and one line under it, in
  // black on white. The picture is the style's real photo for this room, else its material board. The family is read out.
  const card = (style, order) => {
    const rank = picked.indexOf(style.index);
    const key = 'category-look:' + style.index;
    const spec = STYLE_SPECS[style.index];
    const photoKey = roomPhoto(style.index, photoRoom);
    const photo = photoKey && ROOM_PHOTOS[photoKey];
    const swatches = cardSwatches(style.index);
    return el('button', {
      type:'button', class:'category-look', 'data-style':String(style.index),
      'data-focus-key':key, 'data-keep-node':key, 'aria-pressed':String(rank >= 0),
      'aria-labelledby':'look-name-' + style.index, 'aria-describedby':`look-blurb-${style.index} look-family-${style.index}`,
      onclick:() => choose(style.index),
    },
    el('span', {class:'category-look-visual',
      style:photo ? `background-color:${photo.tone};background-image:url("${photo.blur}")` : `background-color:${swatches[1]?.color}`},
      photo ? wallPhoto(photoKey, order) : materialBoardView(style.index, order),
      rank >= 0 && el('span', {class:'category-look-check', 'aria-hidden':'true'}, ic('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 16), String(rank + 1))),
    el('span', {class:'category-look-text'},
      el('strong', {id:'look-name-' + style.index}, style.name),
      el('span', {class:'category-look-blurb', id:'look-blurb-' + style.index}, spec.blurb),
      el('small', {class:'sr-only', id:'look-family-' + style.index}, spec.family)));
  };
  // Ranked for the room being designed (a whole home: the living room, families dealt in turn): ◎ first, then ○, then the rest.
  const roomType = wallRoomType(rooms);
  // The cards' pictures: the photos of the room asked for, as on every later screen (a 儲藏室 shows boards, #175).
  const photoRoom = photoRoomOf(rooms);
  // #199: name the room only when it was ranked for itself; a 走道, 儲藏室, 自訂空間 or whole home borrows the living
  // room's ranking, so its headings stay neutral instead of saying 客廳.
  const ownRanking = rooms.length === 1 && rooms[0]?.kind === roomType;
  const tierTitle = ownRanking ? {2:'最適合' + roomType, 1:'也適合' + roomType, 0:'其他風格'} : {2:'最推薦', 1:'也推薦', 0:'其他風格'};
  let order = 0;
  const wall = styleWall(roomType, {mixed:rooms.length !== 1}).map(({fit, styles}) => el('section', {class:'category-look-tier', 'data-fit':String(fit)},
    el('h2', {}, tierTitle[fit], el('small', {}, String(styles.length))),
    el('div', {class:'category-look-grid'}, styles.map(index => card(stylePreset(index), order++)))));
  const selected = picked.map(index => {
    const [name, picture] = DESIGN_STYLES[index];
    // A wall style: the same real photo as its card, else its colours. Any other style: its real photo, else its colours.
    const photoKey = STYLE_SPECS[index] && roomPhoto(index, photoRoom);
    return {name, picture:STYLE_SPECS[index] ? photoKey && ROOM_PHOTOS[photoKey] && roomPhotoSrc(photoKey, 800) : picture(photoRoom),
      swatches:styleSwatches(index)};
  });
  const fromOtherPicker = picked.filter(index => index < STYLE_CATEGORIES[0].index);
  const basic = quickBasicReason(rooms);
  const ready = quickDesignReady(state, 'styles', id);
  return el('section', {class:'category-styles focus-flow'},
    el('header', {class:'category-styles-header'},
      (!state.generated && !state.seen3D) && link('‹ 改格局', fromLayout ? 'where' : 'entry', 'text-link'),
      el('span', {}, title, state.entry?.ping && !state.entry.label ? '・約 ' + state.entry.ping + ' 坪' : '',
        state.houseAge ? '・' + state.houseAge : ''), backToHome()),
    el('aside', {class:'category-styles-summary'},
      el('div', {class:'category-styles-layout'},
        home && svg(planSvg(home, {kinds:new Map(rooms.map(space => [space.id, space.kind])),
          names:new Map(rooms.map(space => [space.id, space.name])), floor:swatches[0]?.color, wall:swatches[1]?.color,
          selected:active?.id, label:'目前格局'})),
        el('ul', {'aria-label':'這次要設計的空間'}, rooms.map(space => el('li', {}, space.name))),
        ['preset', 'room'].includes(state.entry?.path) && [
          el('small', {}, '依選定坪數暫估'),
          !state.generated && !state.seen3D && quickPlanInput(id, '換成我家的平面圖', 'text-link quick-reupload'),
        ]),
      el('div', {class:'category-styles-selection'},
        el('h2', {}, '你選的'),
        selected.length ? el('ul', {}, selected.map(({name, picture, swatches}) => el('li', {},
          picture ? el('img', {src:picture, alt:'', decoding:'async'}) : svg(swatchSvg(swatches, 14)), el('span', {}, name))))
          : el('p', {}, '點右邊挑一個喜歡的風格。'),
        picked.length > 0 && el('p', {class:'quick-mix'}, el('strong', {}, quickMix(state))),
        picked.length === 2 && quickMixSlider(state),
        ...tasteField(state, () => render(false)))),
    el('div', {class:'category-styles-choices'},
      el('div', {class:'category-styles-title'}, el('h1', {tabindex:'-1'}, '挑 1–3 個喜歡的')),
      fromOtherPicker.length > 0 && el('div', {class:'category-style-options', role:'group', 'aria-label':'沿用已選風格'},
        fromOtherPicker.map(index => select({index, name:DESIGN_STYLES[index][0]}))),
      // All 21 on one wall of equal cards, in tiers of fit for the room (12/09, photo-audit.md §4).
      el('div', {class:'category-look-wall', role:'group', 'aria-label':'風格'}, wall),
      stylePhotoReference(id, picked, choose)),
    el('footer', {class:'category-styles-footer'},
      !basic && quickOfflineStatus(id),
      el('span', {id:'category-style-status', role:'status'}, '已選 ' + picked.length),
      el('button', {type:'button', class:'button primary', disabled:!ready, onclick:() => pressQuickDesign(),
        'data-focus-key':'quick-go', 'data-keep-node':'quick-go'}, basic ? '看基本 3D 配置' : '變成 3D')));
}

const quickLookCollection = new Map();
/** Keep the selected collection and order through redraws while a plan is being read. */
function quickLookCards(state) {
  const picked = quickPicked(state);
  const collection = quickLookCollection.get(projectId) ?? (picked.some(styleCase) ? 'original' : 'default');
  const selectCollection = key => {
    quickLookCollection.set(projectId, key);
    render(false);
  };
  const recommended = recommendedLooks(state);
  let shownOrder = lookOrders.get(projectId);
  if (!shownOrder || shownOrder.idea !== state.idea) lookOrders.set(projectId, shownOrder = {idea:state.idea, order:recommended});
  const shown = collection === 'original' ? STYLE_CASES.map(item => item.index) : shownOrder.order;
  const otherSelected = picked.filter(index => index >= STYLE_CATEGORIES[0].index && !shown.includes(index));
  const roomType = requestRoomType(state);
  const cards = el('div', {class:'quick-look-grid', role:'group', 'aria-label':'風格（最多三個）'}, shown.map(index => {
    const [name] = DESIGN_STYLES[index];
    const rank = picked.indexOf(index);
    return el('button', {type:'button', class:'flow-look quick-look', 'data-look':String(index), 'data-focus-key':'look:' + index,
      'data-keep-node':'look:' + index, 'aria-pressed':String(rank >= 0), onclick:() => toggleLook(index)},
      el('span', {class:'quick-look-picture'}, styleVisual(index, {roomType}),
        rank >= 0 && el('b', {class:'quick-look-rank', 'aria-label':'第 ' + (rank + 1) + ' 個'}, String(rank + 1))),
      el('span', {class:'quick-look-name'}, el('strong', {}, name),
        !picked.length && index === recommended[0] && el('small', {class:'flow-recommended'}, '推薦'), svg(swatchSvg(styleSwatches(index), 14))),
      el('small', {class:'quick-look-note'}, styleCase(index)?.note ?? LOOK_NOTES[index]));
  }));
  return el('div', {class:'quick-look-collections'},
    el('div', {class:'style-case-options', role:'group', 'aria-label':'風格系列'},
      [['default','精選風格'], ['original','原創案例']].map(([key, label]) => el('button', {type:'button',
        class:'button secondary', 'aria-pressed':String(collection === key), 'data-focus-key':'quick-collection:' + key,
        onclick:() => selectCollection(key)}, label))),
    cards,
    otherSelected.length > 0 && el('div', {class:'style-case-options', role:'group', 'aria-label':'沿用已選風格'},
      otherSelected.map(index => button(DESIGN_STYLES[index][0], () => toggleLook(index), true, 'button secondary'))));
}
const quickRooms = state => (state.spaces ?? []).filter(space => space.name && !space.assumed);
/** The room a request is for, for its style pictures: a single room's own type (陽台 has no photos: boards), else (a
    whole home) the living room. */
const requestRoomType = state => photoRoomOf(quickRooms(state));
const measuredHome = state => state.homeModel?.source?.kind === 'plan' ? state.homeModel : null;
const fixedPlanOf = state => fixedHomePlan(state.homeModel) ? state.homeModel : null;
const quickInputPage = state => state.quickStylePicker ? 'styles'
  : state.entry?.path === 'scan' || quickRooms(state).some(hasPlanRoom) ? 'pick' : 'heard';
function quickBasicReason(rooms) {
  if (designServiceOff) return '這個版本先看基本配置';
  if (rooms.length > MAX_BRIEF_ROOMS) return '這張圖超過 ' + MAX_BRIEF_ROOMS + ' 間，先看整戶基本配置';
  if (rooms.some(room => !GENERATION_ROOM_KINDS.includes(room.kind))) return '包含自訂房型，先看整戶基本配置';
  return '';
}
/** #120 ①: every pick has a token, stored with its file in the home's record before the answer can land. Only the
 *  latest pick of the home (in any tab) is committed, in one transaction on the stored design; see draftStore.commitPlanRead. */
async function startQuickRead(id, file, retryToken = null) {
  const before = quickReads.get(id);
  before?.controller?.abort();
  if (before?.url) URL.revokeObjectURL(before.url);
  const run = {status:'reading', file, url:URL.createObjectURL(file), controller:new AbortController(), token:newId()};
  quickReads.set(id, run);
  planReadNotes.delete(id);
  run.durable = await stagePlanRead(id, run, retryToken);
  if (quickReads.get(id) !== run) return;
  if (retryToken && !run.durable) return refreshPlanRead(id, run);
  await finishQuickRead(id, run, await readPlan(file, run.controller.signal));
}
async function stagePlanRead(id, run, retryToken) {
  const project = projects.get(id);
  if (!project) return false;
  saveProjects();   // a new home is stored first, so the pick has a record to belong to
  await draftStore.idle();
  if (quickReads.get(id) !== run || !project.gen || draftStore.isOpen(project.lastOp)) return false;
  const staged = await draftStore.beginPlanRead({projectId:project.id, gen:project.gen, token:run.token, tab:TAB_ID, file:run.file, retryToken});
  if (staged) announce();   // another tab showing this home stops offering the pick it replaced
  return staged;
}
function loadPlanReadNote(id) {
  const project = projects.get(id);
  if (!project?.gen || planReadNotes.has(id)) return;
  const loading = {loading:true};
  planReadNotes.set(id, loading);
  inBackground(async () => {
    const waiting = await draftStore.readPlanRead(project.id);
    const alive = waiting && waiting.tab !== TAB_ID && (await draftStore.liveTabs())?.includes(waiting.tab);
    if (planReadNotes.get(id) === loading) {
      planReadNotes.set(id, waiting ? {...waiting, elsewhere:Boolean(alive)} : null);
      if (alive) watchPlanReader(waiting.tab);
    }
    if (projectId === id && location.hash.startsWith('#pick')) render(false);
  });
}
function watchPlanReader(tab) {
  if (watchedPlanReaders.has(tab)) return;
  watchedPlanReaders.add(tab);
  // A reload can still see the old document's tab lock. When the reader goes away, offer the stored pick again.
  navigator.locks.request(TAB_LOCK + tab, {mode:'shared'}, () => {}).then(() => {
    watchedPlanReaders.delete(tab);
    let refresh = false;
    for (const [id, note] of planReadNotes) {
      if (!note?.elsewhere || note.tab !== tab) continue;
      planReadNotes.delete(id);
      if (id === projectId) refresh = true;
    }
    if (refresh && location.hash.startsWith('#pick')) render(false);
  }, () => watchedPlanReaders.delete(tab));
}
async function retryStoredPlanRead(id, note) {
  const project = projects.get(id);
  const media = project && await draftStore.readPlanReadFile(project.id, note.token);
  if (projectId !== id || !location.hash.startsWith('#pick')) return;
  if (!media?.blob) {
    planReadNotes.delete(id);
    await refreshFromStore(false);
    if (projectId === id) render(false);
    return;
  }
  const reading = startQuickRead(id, new File([media.blob], note.name || '平面圖', {type:media.mime || media.blob.type}), note.token);
  render(false);
  await reading;
}
async function keepEarlierPlan(id, token, toStyles = false) {
  const here = location.hash;
  const run = quickReads.get(id);
  const latest = await draftStore.readPlanRead(id);
  if (projectId !== id || here !== location.hash || quickReads.get(id) !== run) return;
  if (latest && (latest.token !== token || !await draftStore.clearPlanRead(id, token))) {
    await refreshPlanRead(id, run);
    return;
  }
  if (projectId !== id || here !== location.hash || quickReads.get(id) !== run) return;
  dropQuickRead(id);
  planReadNotes.set(id, null);
  announce();
  if (toStyles) toStylePage(id);
  else render(false);
}

async function chooseLayoutAfterReadFailure(id, run, direct = false) {
  const here = location.hash;
  if (run?.token) {
    const waiting = await draftStore.readPlanRead(id);
    if (here !== location.hash || quickReads.get(id) !== run) return;
    if (waiting && (waiting.token !== run.token || !await draftStore.clearPlanRead(id, run.token))) {
      await refreshPlanRead(id, run);
      return;
    }
  }
  if (here !== location.hash || quickReads.get(id) !== run) return;
  dropQuickRead(id);
  planReadNotes.delete(id);
  announce();
  if (!direct) { location.hash = href('where', id) + '&fallback=layout'; return; }
  // K3 用最像的格局繼續: B1's closest layout (WHERE_START) is put in at once, as 下一步 there would.
  history.replaceState(history.state, '', href('where', id) + '&fallback=layout');
  Object.assign(whereChoice, {...WHERE_START, from:id, age:projects.get(id)?.draft.houseAge === '新成屋' ? '新成屋' : '中古屋'});
  finishWhere();
}

function dropQuickRead(id) {
  const run = quickReads.get(id);
  if (!run) return;
  run.controller?.abort();
  if (run.url) URL.revokeObjectURL(run.url);
  quickReads.delete(id);
}
async function refreshPlanRead(id, run) {
  if (quickReads.get(id) !== run) return;
  dropQuickRead(id);
  planReadNotes.delete(id);
  await refreshFromStore(false);
  if (projectId === id && location.hash.startsWith('#pick')) render(false);
}
/** #120 ④: the rooms of a read file on a design. Rooms of the earlier plan that the new one names the same (uniquely) stay
 *  the same rooms: their ids and the owner's corrections (sizes, ceiling) carry over. Other earlier rooms go. */
function applyPlanRead(state, file, result) {
  const earlier = (state.spaces ?? []).filter(space => space.name && !space.assumed && hasPlanRoom(space));
  const shown = state.spaces?.[state.activeSpace];
  const fresh = () => Object.assign(namedSpace('客廳'), {assumed:true});
  if (result.rooms.length > 1) state.spaces = earlier.length ? earlier : [fresh()];
  else {
    const [same] = mergePlanSpaces(earlier, result.rooms);
    state.spaces = [earlier.includes(same) ? same : fresh()];
  }
  state.activeSpace = Math.max(0, state.spaces.indexOf(shown));
  if (state.entry?.path && state.entry.path !== 'plan') resetQuickLayout(state);
  else Object.assign(state, {homeModel:undefined, wholePlan:undefined, samplePlan:undefined});
  if (state.quickDesign && state.manualLayout === 'ready') delete state.manualLayout;
  if (state.entry) state.entry = {path:'plan'};   // the owner's own plan now, not a layout picked on B1
  applySpaceFile(state, file, result, {preferReference:true, syncSelection:false});
  if (!state.spaces[state.activeSpace]?.name) state.activeSpace = 0;
}
async function finishQuickRead(id, run, result) {
  if (quickReads.get(id) !== run || run.controller.signal.aborted) return;   // another file, or B2 was left
  const project = projects.get(id);
  if (!project) return;
  if (!result.rooms) {
    if (run.durable) {
      const latest = await draftStore.readPlanRead(project.id);
      if (quickReads.get(id) !== run) return;
      if (latest?.token !== run.token) return refreshPlanRead(id, run);
    }
    Object.assign(run, {status:'failed', error:result.error ?? 'failed'});
    // A file that cannot be read is not offered again after a reload; a reading that failed on the way can be.
    if (run.durable && ['notplan', 'toobig'].includes(run.error)) draftStore.clearPlanRead(project.id, run.token).then(announce);
    if (projectId === id) render(false);
    return;
  }
  if (!run.durable) {
    // No record to check against (storage unavailable): this tab's design takes the answer, as before.
    const state = project.draft;
    const media = result.rooms.length > 1 ? spaceUploadMedia(run.file) : null;
    if (media) result.mediaId = media.id;
    applyPlanRead(state, run.file, result);
    dropQuickRead(id);
    if (draft === state) useSelectedSpace();
    saveProjects(media ? [media] : [], project);
    if (projectId === id) render(false);
    return;
  }
  run.status = 'saving';
  project.planCommit = true;   // this tab's changes wait until the reading is in (saveProjects)
  if (result.rooms.length > 1) result.mediaId = run.token;   // the file stored with the pick is the plan's original
  const place = () => ({page:project.page, view:draftParts(project).view});
  const looks = JSON.stringify([project.draft.designStyles, project.draft.designStylesMode]);
  draftStore.commitPlanRead({projectId:project.id, gen:project.gen, token:run.token}, record => {
    const taken = projectFromRecord(record, place());
    applyPlanRead(taken.draft, run.file, result);
    taken.draft.editedAt = Date.now();
    const {content} = draftParts(taken);
    return {draft:{...content, history:lightHistory(content.history), future:lightHistory(content.future)}};
  }).then(out => {
    delete project.planCommit;
    if (out.status === 'unavailable') {
      if (quickReads.get(id) === run) {
        Object.assign(run, {status:'failed', error:'failed'});
        if (projectId === id) render(false);
      }
      return;
    }
    if (out.status === 'stale') return refreshPlanRead(id, run);
    if (quickReads.get(id) === run) dropQuickRead(id);
    const taken = projectFromRecord(out.record, place());
    taken.savedView = project.savedView;
    carryRoomAlbums(project, taken);
    // A look picked while the transaction ran is this tab's newer change: it stays and is saved next.
    const pickedMeanwhile = JSON.stringify([project.draft.designStyles, project.draft.designStylesMode]) !== looks;
    if (pickedMeanwhile) Object.assign(taken.draft, {designStyles:project.draft.designStyles, designStylesMode:project.draft.designStylesMode});
    putProject(taken.id, taken);
    planReadNotes.set(id, null);
    if (projectId === taken.id) { showProject(taken); useSelectedSpace(); }
    if (pickedMeanwhile) saveProjects();
    announce();
    if (projectId === taken.id) render(false);
  });
}
function quickPlanInput(id, label, className) {
  if (designServiceOff) return null;
  return el('label', {class:className}, el('input', {type:'file', accept:MEDIA.join(','), 'aria-label':label, onchange:event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    if (location.hash.startsWith('#styles')) {
      if (planMedia(file)) openQuickPlan(id, file);
      else { quickReads.set(id, {status:'failed', error:'media'}); go('pick', id); }
      return;
    }
    if (!planMedia(file)) { const run = quickReads.get(id); quickReads.set(id, {...run, status:'failed', error:'media'}); render(false); return; }
    startQuickRead(id, file);
    render(false);
  }}), label);
}
/* ===== K3 錯誤與空狀態 (NX_States): one card for every error and empty state — an icon, a title, one line, then
 * what to do (ink first, linen second). ===== */
const STATE_ICONS = {
  plan:'<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  redo:'<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>',
  offline:'<path d="M2 9a15 15 0 0 1 5-3"/><path d="M11 5a15 15 0 0 1 11 4"/><path d="M5 12.5a10 10 0 0 1 4-2"/><path d="M15 11a10 10 0 0 1 4 1.5"/><path d="M8.5 16a5 5 0 0 1 7 0"/><path d="M3 3l18 18"/>',
  photo:'<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M21 16l-5-5-9 8"/>',
  home:'<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/>',
  match:'<path d="M5 11V9a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v2"/><path d="M3 11h18v5H3z"/><path d="M5 16v2M19 16v2"/>',
};
function stateCard({icon, tone = 'warm', title, body, extra, actions = [], role = 'alert', className = ''}) {
  return el('div', {class:('state-card state-' + tone + ' ' + className).trim(), role},
    el('span', {class:'state-card-icon', 'aria-hidden':'true'}, ic(STATE_ICONS[icon], 22)),
    el('h2', {}, title), el('p', {}, body), extra,
    el('div', {class:'state-card-actions'}, ...actions));
}
/** ① B2 could not read the plan: the closest common layout is offered to go on with (the same home, its looks kept). */
function planReadFailureCard(state, id, run, earlier, fallback) {
  const retryable = !['notplan', 'toobig', 'media'].includes(run.error);
  const closest = !quickRooms(state).length && state.entry?.path === 'plan' && run.error !== 'media' && layoutById(WHERE_START.layout);
  const replace = quickPlanInput(id, '換一張圖', retryable || closest ? 'button secondary' : 'button primary');
  return stateCard({icon:'plan', className:'quick-read-failure state-sheet',
    title:run.error === 'notplan' ? '這張圖我看不太清楚' : run.error === 'media' ? '這個檔案不能用' : '讀圖沒有完成',
    body:run.error === 'notplan' ? PLAN_ERRORS.notplan + (closest ? '先用最像的格局做，之後再換。' : '')
      : run.error === 'media' ? wrongPlanMedia : PLAN_ERRORS[run.error] ?? PLAN_ERRORS.failed,
    extra:closest && el('div', {class:'state-card-closest'},
      svg(layoutSvg(closest)), el('span', {}, '最像的：', el('strong', {}, closest.name + '・約 ' + WHERE_START.ping + ' 坪'))),
    actions:[
      retryable && button('重試', () => { startQuickRead(id, run.file, run.durable ? run.token : null); render(false); }, null, 'button primary'),
      closest && button('用最像的格局繼續', () => chooseLayoutAfterReadFailure(id, run, true), null, retryable ? 'button secondary' : 'button primary'),
      !closest && fallback, replace, earlier]});
}
/** ② The design was not drawn (a quick design): try again, or another look. */
function quickDrawFailure(failure, retry, state, back) {
  const said = failure.error.message.trim();   // a Chinese sentence ends in 。 and needs no space before the next one
  return stateCard({icon:'redo', tone:'moss', className:'state-sheet', title:'這次沒畫好', body:said + (/[。！？]$/.test(said) ? '' : ' ') + '你選的都還在。',
    actions:[button('再試一次', retry, null, 'button primary'), link('換個風格', quickInputPage(state), 'button secondary'), state.generated && back]});
}
/** ③ 變成 3D was pressed offline: the press is kept here and goes on by itself once online. */
function offlineCard() {
  return stateCard({icon:'offline', tone:'plain', role:'status', className:'state-sheet', title:'網路斷了', body:'你選的都存在這台裝置，連上後自動繼續，不用重來。',
    actions:[button('重新連線', () => { if (navigator.onLine) window.dispatchEvent(new Event('online')); }, null, 'button primary')]});
}

/** What was read, said once: the summary, the plan in the look's colours, each room in 坪, and how to correct it. */
function quickReadPanel(state, id, run, note) {
  const rooms = quickRooms(state);
  const main = shownMain(state), swatches = styleSwatches(main);
  const fromPreset = ['preset', 'room'].includes(state.entry?.path) && rooms.length > 0;
  const earlier = (fromPreset || rooms.some(hasPlanRoom)) &&
    button(fromPreset ? '先用原本選的格局' : '先用剛才讀到的',
      () => keepEarlierPlan(id, run?.token ?? note?.token, fromPreset), null, 'button secondary');
  const fallback = !rooms.length && state.entry?.path === 'plan' &&
    button('先選最接近的格局', () => chooseLayoutAfterReadFailure(id, run), null, 'button secondary');
  if (run?.status === 'waiting' || run?.status === 'reading' || run?.status === 'saving') {
    return [el('div', {class:'quick-plan-reading', role:'status'},
      run.file.type.startsWith('image/') && el('img', {src:run.url, alt:'你放的平面圖'}),
      el('p', {}, el('span', {class:'quick-spinner', 'aria-hidden':'true'}), el('strong', {}, '正在讀你的平面圖…')),
      el('small', {}, '可以先挑風格。'), quickPlanInput(id, '換一張圖', 'text-link quick-reupload'))];
  }
  if (run?.status === 'failed') return [planReadFailureCard(state, id, run, earlier, fallback)];
  if (note?.token) {
    // The pick was stored but its answer did not land here (a reload, another home opened meanwhile, or another tab).
    return [el('div', {class:'flow-failure quick-read-failure quick-read-waiting', role:'status'},
      el('strong', {}, note.elsewhere ? '另一個分頁正在讀這張平面圖' : '上次選的平面圖還沒讀完'),
      note.name && el('p', {}, note.name),
      el('div', {class:'flow-failure-actions'},
        button(note.elsewhere ? '在這裡重讀' : '重試', () => retryStoredPlanRead(id, note), null, 'button primary'),
        quickPlanInput(id, '換一張圖', 'button secondary'), earlier))];
  }
  if (state.entry?.path === 'scan') {
    const room = rooms.find(space => space.capture?.phase === 'complete');
    if (room) return [
      el('p', {class:'quick-read-facts'}, IC.check(), el('strong', {}, room.name + '巡拍完成')),
      el('p', {}, (room.capture.frames?.length ?? 0) + ' 張照片存在這台裝置。'),
      // 長邊大約 saves to 長 (w) or 寬 (d), whichever is longer, so the note names the side that was measured.
      el('p', {}, room.manualDimensions?.has('w') ? '你量的長度 ' + room.w + ' 公尺，其餘先用暫估。'
        : room.manualDimensions?.has('d') ? '你量的寬度 ' + room.d + ' 公尺，其餘先用暫估。' : '房間尺寸先用暫估。'),
      el('a', {href:href('gather', id) + '&captureReview=' + encodeURIComponent(room.id), class:'text-link'}, '核對尺寸'),
    ];
  }
  if (!rooms.some(hasPlanRoom)) {
    return [el('div', {class:'quick-plan-empty'}, el('strong', {}, '還沒有平面圖'),
      el('p', {}, '剛才的讀圖沒有完成（重新整理或換了分頁）。再選一次平面圖，挑好的風格會留著。'),
      el('div', {class:'flow-failure-actions'}, quickPlanInput(id, '選平面圖', 'button primary'), fallback))];
  }
  const home = measuredHome(state);
  const facts = planFacts(home, rooms.map(space => ({id:space.id, kind:space.kind, w:space.w, d:space.d})));
  const active = state.spaces[state.activeSpace];
  // Picked on B1 (a common layout or one room), not read from a drawing.
  const picked = ['preset', 'room'].includes(state.entry?.path);
  const size = !picked && livePlanSize(state, facts);
  const printed = size?.source === 'printed';
  return [
    el('p', {class:'quick-read-facts'}, IC.check(), el('strong', {}, (picked ? '選了：' : '讀到：')
      + factsText({...facts, ping:size ? null : facts.ping}) + (printed ? '・圖上標 ' + size.ping + ' 坪' : '')),
      state.samplePlan && el('small', {}, '範例平面圖'), state.entry?.path === 'preset' && el('small', {}, '常見格局'),
      state.entry?.path === 'room' && el('small', {}, '只做這一間')),
    home ? el('figure', {class:'quick-plan-figure'}, svg(planSvg(home, {kinds:new Map(rooms.map(space => [space.id, space.kind])),
      names:new Map(rooms.map(space => [space.id, space.name])), floor:swatches[0].color, wall:swatches[1].color, selected:active?.id,
      label:'讀到的平面圖：' + rooms.map(space => space.name).join('、')})),
      el('figcaption', {}, svg(swatchSvg(swatches, 14)), '換風格，平面圖也會換色'))
      : el('p', {class:'quick-plan-note'}, picked ? '依你選的大小排這一間。' : '這張圖只讀到房名和大小，3D 會先用示意格局排。'),
    el('ul', {class:'quick-room-list', 'aria-label':'讀到的空間'}, rooms.map(space => {
      const ping = roomPing(home, space), index = state.spaces.indexOf(space);
      // A guessed room under a guessed or 權狀 total is 暫估 too, not read.
      const guess = !home && space.unsure && !space.manualDimensions?.size && (!size || size.source === 'guessed' || size.basis === 'deed');
      return el('li', {}, el('button', {type:'button', class:'quick-room', 'aria-pressed':String(index === state.activeSpace), 'data-focus-key':'room:' + space.id,
        onclick:() => { state.activeSpace = index; render(false); }}, el('span', {}, space.name), el('small', {}, ping ? (guess ? '暫估 ' : '約 ') + ping + ' 坪' : '大小待補')));
    })),
    size && !home && planSizeForm(state, size),
    leftOutNote(state, picked),
    el('div', {class:'quick-read-actions'},
      el('a', {href:href('plan-check', id), class:'text-link link-button quick-fix'}, '讀錯了？點這裡改'),
      picked && !state.generated && !state.seen3D && el('a', {href:href('where', id), class:'text-link'}, '改選格局'),
      !state.samplePlan && !picked && quickPlanInput(id, '換一張圖', 'text-link quick-reupload'),
      (state.samplePlan || picked) && quickPlanInput(id, '換成我家的平面圖', 'text-link quick-reupload')),
  ];
}
// Said only for a whole plan read, and only while the owner has not added a 陽台 or 玄關 of their own.
const leftOutNote = (state, picked) => !picked && state.wholePlan && !state.spaces.some(space => /陽台|露台|玄關/.test(space.name ?? ''))
  && el('p', {class:'quick-plan-note'}, '陽台、玄關不算在房間清單和報價裡。');
/** The stored size, except that a guess is worked out again from the rooms as they are now. */
const livePlanSize = (state, facts) => {
  const size = state.wholePlan?.size;
  return size?.source === 'guessed' ? (facts.ping ? {...size, ping:facts.ping} : undefined) : size;
};
/** #222: a total that was only estimated says so, and the owner confirms or corrects it here, before the quote. A total
 *  printed on the plan can be corrected the same way. #229: a new number typed over a 權狀/室內 total is not taken as
 *  the old basis (34 typed as indoor would become 23.8 under 權狀): the form asks which it is, and nothing changes
 *  until one is tapped. */
const planSizeAsks = new WeakMap();   // the plan read → the typed total waiting for 權狀 or 室內 (a new upload drops it)
function planSizeForm(state, size) {
  const asking = size.basis && planSizeAsks.get(state.wholePlan);
  const input = el('input', {type:'number', inputmode:'decimal', min:'3', max:'300', step:'0.1', value:String(asking ?? size.ping),
    'aria-label':'整戶坪數', 'data-focus-key':'plan-total', required:''});
  const apply = next => {
    planSizeAsks.delete(state.wholePlan);
    state.wholePlan.size = next;
    fitPlanRooms(state, next);
    saveProjects();
    render(false);
  };
  return el('form', {class:'quick-plan-size', onsubmit:event => {
    event.preventDefault();
    const ping = Math.round(Number(input.value) * 10) / 10;
    if (!(ping >= 3 && ping <= 300)) { input.reportValidity(); return; }
    if (size.basis && ping !== size.ping) { planSizeAsks.set(state.wholePlan, ping); render(false); return; }
    apply({ping, source:'confirmed', ...(size.basis ? {basis:size.basis} : {})});
  }},
  el('label', {}, el('span', {}, '整戶'), input, el('span', {}, '坪')),
  el('span', {class:'quick-plan-size-tag' + (size.source === 'guessed' ? '' : ' is-confirmed')},
    {printed:'圖上標', confirmed:'已確認', guessed:'暫估'}[size.source]),
  el('button', {type:'submit', class:'button secondary'}, size.source === 'printed' ? '改' : '確認'),
  // A printed total is usually the deed area (權狀), which counts 公設; one tap says it is indoor instead.
  size.basis && el('span', {class:'quick-plan-basis', role:'group', 'aria-label':asking ? asking + ' 坪是' : '圖上的坪數是'},
    [['deed', '權狀'], ['indoor', '室內']].map(([basis, label]) => el('button', {type:'button', 'aria-pressed':String(!asking && size.basis === basis),
      onclick:() => apply(asking ? {ping:asking, source:'confirmed', basis} : {...size, basis})}, label))),
  size.basis && el('small', {class:'quick-plan-size-note', ...(asking ? {role:'status'} : {})}, asking
    ? asking + ' 坪是權狀（含公設）還是室內？點一下，房間才照新坪數排。'
    : size.basis === 'deed'
    ? '權狀坪數含公設（大樓共用的地方），房間先用室內約 ' + indoorPing(size) + ' 坪暫估，可改。'
    : '室內坪數不含公設，房間照這個坪數排。'));
}
function assignBriefRooms(state, rooms) {
  if (!(state.spaces ?? []).every(space => space.fromBrief || space.assumed)) return;
  state.spaces = rooms.map(room => {
    const space = state.spaces.find(space => space.id === room.id) ??
      {...namedSpace(room.name), id:room.id, kind:namedSpace(room.kind || room.name).kind, fromBrief:true};
    applyTextSizeSuggestions(space, room);
    return space;
  });
  state.activeSpace = 0;
}

function quickDesignReady(state, route, id) {
  if (!state.quickDesign || quickReads.has(id)) return false;
  if (route === 'styles') return looksPicked(state) && quickRooms(state).length > 0;
  if (route === 'pick') return !planReadNotes.get(id) && quickRooms(state).some(space =>
    hasPlanRoom(space) || state.entry?.path === 'scan' && space.capture?.phase === 'complete');
  return route === 'heard' && state.briefFor === state.idea && Boolean(state.brief) &&
    plannedRooms(state).length > 0 && !storageTrouble.has(id);
}

function prepareQuickDesign(state, route, taste) {
  if (route === 'heard') assignBriefRooms(state, plannedRooms(state));
  if (taste) state.stylePreferences = withTaste(state.stylePreferences ?? [], taste);
  state.quickStylePicker = route === 'styles';
  followRecommendation(state);
}

/** B2 and B′'s main action: the rooms read (or heard) are designed as one confirmed job, then B3. */
function pressQuickDesign(pending = null) {
  const route = location.hash.slice(1).split('?')[0];
  if (!quickDesignReady(draft, route, projectId)) return;
  const offline = navigator.onLine === false;
  const taste = typedTaste(projectId).trim();
  if (offline || pending) {
    const preview = {...draft, spaces:structuredClone(draft.spaces ?? []), changedRooms:new Set(draft.changedRooms)};
    prepareQuickDesign(preview, route, taste);
    const basic = quickBasicReason(quickRooms(preview));
    const body = canonical(confirmedRequest(preview).body);
    const picked = looksPicked(preview);
    if (pending && (basic || body !== pending.body || picked !== pending.picked)) {
      render(false);
      return;
    }
    if (offline && !basic) {
      offlineQuickStart.set(projectId, {hash:location.hash, gen:projects.get(projectId)?.gen, body, picked});
      render(false);
      return;
    }
  }
  prepareQuickDesign(draft, route, taste);
  if (taste) setTypedTaste(projectId, '');
  useSelectedSpace();
  startConfirmedDesign(draft, pending);
}
function pickPage() {
  const state = draft, id = projectId;
  if (!state.quickDesign) { location.replace('#entry'); return el('div'); }
  const run = quickReads.get(id);
  if (run?.status === 'waiting') later(() => { if (quickReads.get(id) === run && run.status === 'waiting' && projectId === id) { startQuickRead(id, run.file); render(false); } });
  if (!run) loadPlanReadNote(id);
  const note = run ? null : planReadNotes.get(id);
  const rooms = quickRooms(state);
  const isScan = state.entry?.path === 'scan';
  const ready = quickDesignReady(state, 'pick', id);
  const basic = quickBasicReason(rooms);
  return focusedFlow('flow-pick', null,
    el('aside', {class:'focus-flow-visual quick-read-panel', 'aria-label':isScan ? '巡拍結果' : '你的平面圖'}, ...quickReadPanel(state, id, run, note)),
    [
      el('h1', {tabindex:'-1'}, '挑 1–3 個喜歡的'),
      el('p', {class:'space-hint'}, '每款都能看到搭配的材質和家具'),
      quickLookCards(state),
      state.entry && stylePhotoReference(id, quickPicked(state), toggleLook, true),
    ],
    el('div', {class:'quick-go'},
      el('p', {class:'quick-mix', role:'status'}, el('strong', {}, quickMix(state)), el('small', {}, '保留你的格局，依風格搭配各房的材質與家具')),
      !basic && quickOfflineStatus(id),
      basic && ready && el('p', {class:'quick-over', role:'note'}, basic),
      el('button', {type:'button', class:'button primary', 'data-focus-key':'quick-go', 'data-keep-node':'quick-go',
        ...(ready ? {} : {'aria-disabled':'true', 'aria-describedby':'quick-go-note'}), onclick:() => pressQuickDesign()}, basic ? '看整戶配置' : '變成 3D'),
      !ready && el('small', {id:'quick-go-note', class:'quick-go-note'}, run?.status === 'failed' ? '換一張讀得到的平面圖就能按。' : run || note ? '讀完平面圖就能按。' : '先放一張平面圖。')));
}
/* C1 讀到的格局 (boards N14_PlanUp, NM024_PlanUp), opened from B2's 「讀錯了？點這裡改」: what the reading found, said in
 * three rows, the plan with a ✓ on each room read clearly and a ? on each room to check. A room picked on the plan (or a
 * 請確認 row) shows its type, sizes and window here; this replaces the 修改空間 panel on this path. 要做哪裡 narrows the job
 * the way C3's scope choice does, only when 畫出平面配置 is pressed; until then nothing about it is stored. */
const planCheckScopes = new Map();   // project id → {mode:'whole'|'living'|'some', ids:[room ids]}
let planCheckAsked = null;           // #235: the address whose room (&room=, from 對照原圖) was opened already
let planCheckRoom = null;            // the room id shown in the size form, for this visit of C1
const CN_COUNT = ['零', '一', '兩', '三', '四', '五', '六', '七', '八', '九'];
function planCheckLayout(rooms) {
  const count = kinds => rooms.filter(space => kinds.includes(space.kind)).length;
  const word = n => n < 10 ? CN_COUNT[n] : String(n);
  const [beds, livings, baths] = [count(['臥室']), count(['客廳', '餐廳']), count(['衛浴'])];
  return beds ? word(beds) + '房' + word(livings) + '廳' + (baths ? word(baths) + '衛' : '') : rooms.length + ' 個空間';
}
// #222: a printed total says so, a guessed one says 暫估; only a measured or typed size is 約.
function planCheckSize(state, facts, picked) {
  const size = !picked && livePlanSize(state, facts);
  if (size) return '・' + {printed:'圖上標 ', guessed:'暫估 ', confirmed:'你確認 '}[size.source] + size.ping + ' 坪';
  return facts.ping && ['・', el('span', {class:'plan-check-wide'}, '室內'), '約 ' + facts.ping + ' 坪'];
}
function planCheckPage() {
  const state = draft, id = projectId;
  const rooms = quickRooms(state);
  if (!state.quickDesign || !rooms.length || state.entry?.path === 'scan') { location.replace(state.quickDesign ? href('pick', id) : '#entry'); return el('div'); }
  if (lastPage !== 'plan-check') { planCheckRoom = null; planCheckScopes.delete(id); }
  // #235: 對照原圖's 讀錯了？點這裡改 opens the room it flagged, once.
  // The room comes in the address (it survives a reload or a new tab), and opens once for that address.
  const roomAsked = new URLSearchParams(location.hash.split('?')[1]).get('room');
  const asked = roomAsked && planCheckAsked !== location.hash && rooms.find(space => space.id === roomAsked);
  if (roomAsked) planCheckAsked = location.hash;
  if (asked) {
    planCheckRoom = asked.id;
    state.activeSpace = state.spaces.indexOf(asked);
    later(() => screen.querySelector('.plan-check-editor h2')?.focus({preventScroll:false}));
  }
  const home = measuredHome(state);
  const facts = planFacts(home, rooms.map(space => ({id:space.id, kind:space.kind, w:space.w, d:space.d})));
  const picked = ['preset', 'room'].includes(state.entry?.path);
  const unsure = rooms.filter(space => space.unsure && !space.manualDimensions?.size);
  const noWindow = rooms.filter(space => !space.window);
  const editing = rooms.find(space => space.id === planCheckRoom);
  const edit = space => () => { planCheckRoom = space.id; state.activeSpace = state.spaces.indexOf(space); render(false);
    later(() => screen.querySelector('.plan-check-editor h2')?.focus({preventScroll:false})); };
  const living = rooms.find(space => space.kind === '客廳');
  const scope = planCheckScopes.get(id) ?? {mode:'whole', ids:rooms.map(space => space.id)};
  const setScope = next => () => { planCheckScopes.set(id, next); render(false); };
  const badge = (text, ok) => el('span', {class:'plan-check-badge', 'data-ok':String(ok)}, text);
  const row = ({title, note, status, ok, onclick, className = ''}) => el(onclick ? 'button' : 'div',
    {class:('plan-check-row ' + className).trim(), ...(onclick ? {type:'button', onclick} : {})},
    el('span', {}, el('b', {}, title), el('small', {}, note)), badge(status, ok));
  const doors = [facts.windows && '讀到 ' + facts.windows + ' 扇窗', facts.entrances && facts.entrances + ' 個大門'].filter(Boolean).join('、');
  const rows = [
    row({title:[el('span', {class:'plan-check-wide'}, '格局與'), '各間尺寸'],
      note:picked ? '照你選的格局' : unsure.length ? unsure.length + ' 間是估的' : ['從圖上', el('span', {class:'plan-check-wide'}, '的數字'), '讀到'],
      status:unsure.length ? '請確認' : picked ? '選好了' : '讀到了', ok:!unsure.length}),
    row({title:'門窗位置', note:doors || '圖上沒有標，先用常見的位置', status:doors ? '讀到了' : '先估', ok:Boolean(doors), className:'plan-check-wide'}),
    unsure.length
      ? row({title:unsure[0].name + '的尺寸', note:['圖上看不清楚', el('span', {class:'plan-check-wide'}, '，'), '點一下確認'], status:'請確認', ok:false, onclick:edit(unsure[0])})
      : noWindow.length
        ? row({title:'各間的窗型', note:['圖上看不出來', el('span', {class:'plan-check-wide'}, '，'), '點一下確認'], status:'請確認', ok:false, onclick:edit(noWindow[0])})
        : row({title:'各間的窗型', note:'你都確認了', status:'確認了', ok:true}),
  ];
  // The plan: each room's marker sits over its name; a room or its marker opens its sizes.
  let stage;
  if (home) {
    const points = [...home.rooms.flatMap(room => room.polygon), ...home.walls.flatMap(wall => [wall.a, wall.b])];
    const [bx, bz, bw, bd] = planBounds(points, .3);
    const swatches = styleSwatches(shownMain(state));
    const markers = rooms.map(space => {
      const room = home.rooms.find(item => item.id === space.id);
      if (!room?.polygon?.length) return null;
      const [x, z, w, d] = planBounds(room.polygon, 0);
      const ask = unsure.includes(space);
      return el('button', {type:'button', class:'plan-check-marker', 'data-ok':String(!ask), 'data-focus-key':'plan-room:' + space.id,
        style:'left:' + ((x + w / 2 - bx) / bw * 100).toFixed(2) + '%;top:' + ((z + d / 2 - bz) / bd * 100).toFixed(2) + '%',
        'aria-label':space.name + (ask ? '：請確認尺寸' : '：讀到了，點一下改尺寸'), 'aria-pressed':String(space === editing), onclick:edit(space)}, ask ? '?' : '✓');
    });
    stage = el('div', {class:'plan-check-plan', onclick:event => {
      const room = rooms.find(space => space.id === event.target.closest?.('[data-plan-room]')?.dataset.planRoom);
      if (room) edit(room)();
    }}, svg(planSvg(home, {kinds:new Map(rooms.map(space => [space.id, space.kind])), names:new Map(rooms.map(space => [space.id, space.name])),
      floor:swatches[0].color, wall:swatches[1].color, selected:editing?.id, label:'讀到的平面圖：' + rooms.map(space => space.name).join('、')})), markers);
  } else {
    stage = el('ul', {class:'plan-check-rooms', 'aria-label':'讀到的空間'}, rooms.map(space => el('li', {},
      button([el('span', {}, space.name), el('small', {}, roomPing(null, space) ? '約 ' + roomPing(null, space) + ' 坪' : '大小待補')], edit(space), space === editing, 'quick-room'))));
  }
  const source = picked ? '你選的格局' : state.samplePlan ? '範例平面圖' : '你上傳的平面圖';
  const draw = () => {
    const keep = scope.mode === 'whole' ? rooms : rooms.filter(space => scope.ids.includes(space.id));
    if (!keep.length) { screen.querySelector('.plan-check-scope-note')?.replaceChildren('至少選一間。'); return; }
    if (keep.length < rooms.length) {
      state.spaces = state.spaces.filter(space => !rooms.includes(space) || keep.includes(space));
      state.activeSpace = 0;
      useSelectedSpace();
      saveProjects();
    }
    planCheckScopes.delete(id);
    planCheckRoom = null;
    location.replace(href('pick', id));
  };
  return el('section', {class:'focus-flow flow-plan-check'},
    el('header', {class:'focus-flow-header plan-check-header'},
      el('a', {href:'#entry', 'aria-label':'首頁'}, brandMark(30)),
      el('ol', {class:'plan-check-phases', 'aria-label':'設計階段'}, phaseDefs.map(([label], index) =>
        el('li', {...(index === 1 ? {'aria-current':'step'} : {}), 'data-done':String(index < 1)},
          el('span', {class:'bar', 'aria-hidden':'true'}), el('span', {}, label, index === 3 && IC.lock(12))))),
      el('span', {class:'plan-check-menu'}, accountMenu())),
    el('aside', {class:'focus-flow-visual plan-check-stage', 'aria-label':'你的平面圖'},
      el('p', {class:'plan-check-source'}, el('span', {}, source + '・' + (picked ? '' : '讀到 ') + rooms.length + ' 間')), stage),
    el('section', {class:'focus-flow-panel'},
      el('div', {class:'focus-flow-content plan-check-content'},
        el('a', {href:href('pick', id), class:'plan-check-back'}, '‹ 換一種方式'),
        el('h1', {tabindex:'-1'}, '讀到的格局'),
        el('p', {class:'plan-check-summary'}, planCheckLayout(rooms), planCheckSize(state, facts, picked),
          el('span', {class:'plan-check-wide'}, '。點平面圖上的房間可以改尺寸。')),
        el('div', {class:'plan-check-rows'}, rows),
        bathNames(state, rooms),
        leftOutNote(state, picked),
        editing && planCheckEditor(state, editing, () => { planCheckRoom = null; render(false); }),
        el('div', {class:'plan-check-scope'},
          el('b', {class:'plan-check-wide'}, '要做哪裡？'),
          el('div', {class:'plan-check-segments', role:'radiogroup', 'aria-label':'要做哪裡'},
            [['whole', '整戶', rooms.map(space => space.id)], ['living', '只做' + (living?.name ?? '一間'), [(living ?? rooms[0]).id]], ['some', '選幾間', scope.ids]]
              .filter(([mode]) => rooms.length > 1 || mode === 'whole')
              .map(([mode, label, ids]) => el('button', {type:'button', role:'radio', 'aria-checked':String(scope.mode === mode), 'data-focus-key':'plan-scope:' + mode,
                onclick:setScope({mode, ids:mode === 'some' && scope.mode !== 'some' ? rooms.map(space => space.id) : ids})}, label))),
          scope.mode === 'some' && el('div', {class:'flow-room-tabs', role:'group', 'aria-label':'做哪幾間'}, rooms.map(space =>
            button(space.name, setScope({mode:'some', ids:scope.ids.includes(space.id) ? scope.ids.filter(item => item !== space.id) : [...scope.ids, space.id]}),
              scope.ids.includes(space.id), 'pill-btn'))),
          el('small', {class:'plan-check-scope-note', role:'status'}))),
      el('footer', {class:'focus-flow-footer'},
        el('button', {type:'button', class:'button primary', 'data-focus-key':'plan-check-go', onclick:draw}, '畫出平面配置'))));
}
/** #229: with two or more baths, each is 主衛 or 客衛 in one tap; at most one is 主衛, and the rest are 客衛, 客衛 2, …
 *  The name is what the plan, the room list, the 3D and the quote show, so renaming here is enough. */
const isMasterBath = space => /^主(衛|浴)/.test(space.name);
/** Only the baths whose role changes get a new 房型; guest baths still called 客衛 or 客衛 N are numbered again in
 *  order. A name the owner typed (浴室, 主浴 …) and the 房型 of a bath that keeps its role stay. */
function setMasterBath(state, masterId) {
  const baths = quickRooms(state).filter(space => space.kind === '衛浴');
  const changed = baths.filter(space => isMasterBath(space) !== (space.id === masterId));
  if (!changed.length) return;
  let guest = 0;
  for (const space of baths) {
    const master = space.id === masterId;
    if (!changed.includes(space) && (master || !/^客衛( \d+)?$/.test(space.name))) continue;
    const name = master ? '主衛' : ++guest > 1 ? '客衛 ' + guest : '客衛';
    Object.assign(space, {name}, changed.includes(space) ? {room:master ? 5 : 3, assumed:false, roomChosenByOwner:true} : {});
  }
  if (state.homeModel?.source.kind === 'brief') buildBriefPlan();
  useSelectedSpace();
  saveProjects();
  render(false);
}
function bathNames(state, rooms) {
  const baths = rooms.filter(space => space.kind === '衛浴');
  if (baths.length < 2) return null;
  const master = baths.find(isMasterBath);
  return el('div', {class:'plan-check-baths'},
    el('b', {}, '哪間是主衛？'),
    baths.map((space, index) => el('div', {class:'plan-check-bath', role:'radiogroup', 'aria-label':'第 ' + (index + 1) + ' 間衛浴'},
      el('span', {}, '第 ' + (index + 1) + ' 間', el('small', {}, roomPing(measuredHome(state), space) ? '約 ' + roomPing(measuredHome(state), space) + ' 坪' : '')),
      el('div', {class:'plan-check-segments'}, [['主衛', true], ['客衛', false]].map(([label, isMaster]) =>
        el('button', {type:'button', role:'radio', 'aria-checked':String((space === master) === isMaster), 'data-focus-key':'bath:' + space.id + ':' + label,
          onclick:() => setMasterBath(state, isMaster ? space.id : space === master ? null : master?.id)}, label))))),
    el('small', {}, '主衛是主臥裡面或門開在主臥的那間。'));
}
/** C1's size form for one room: what the 修改空間 panel asked (房型, 長 × 寬, 天花板高度, 窗型), saved as each field changes. */
function planCheckEditor(state, space, close) {
  const planSize = importedFloorSize(space, state);
  const kinds = SPACE_KINDS.includes(space.kind) ? SPACE_KINDS : [space.name, ...SPACE_KINDS];
  const current = SPACE_KINDS.includes(space.kind) ? space.kind : space.name;
  const note = el('small', {class:'space-edit-note', role:'alert'});
  const save = change => {
    change();
    if (state.homeModel?.source.kind === 'brief') buildBriefPlan();
    useSelectedSpace();
    saveProjects();
    render(false);
  };
  const number = (field, label, usual) => {
    const value = planSize?.[field] ?? (space.manualDimensions?.has(field) ? space[field] : space[field] || usual);
    return el('input', {type:'number', inputmode:'decimal', step:'0.01', min:LIMITS[field][0], max:LIMITS[field][1], 'aria-label':label, value,
      'data-focus-key':'plan-size:' + field, readonly:planSize && field !== 'h' ? '' : null, required:'', onchange:event => {
        const input = event.target;
        if (!input.validity.valid) { note.textContent = (field === 'h' ? '天花板高度' : field === 'w' ? '長' : '寬') + '要在 ' + LIMITS[field].join('–') + ' 公尺之間'; return; }
        save(() => { space[field] = input.value; space.approx = false; (space.manualDimensions ??= new Set()).add(field); });
      }});
  };
  const row = (label, ...value) => el('div', {class:'space-row'}, el('div', {}, el('strong', {}, label)), el('div', {class:'space-value'}, value));
  return el('section', {class:'plan-check-editor', 'aria-labelledby':'plan-check-editor-title'},
    el('header', {}, el('h2', {id:'plan-check-editor-title', tabindex:'-1'}, space.name),
      el('button', {type:'button', class:'space-edit-close', 'aria-label':'收起', onclick:close}, ic('<path d="m6 6 12 12M18 6 6 18"/>'))),
    row('房型', el('select', {'aria-label':'房型', 'data-focus-key':'plan-kind', onchange:event => save(() => {
      const {kind, room, defaults} = namedSpace(event.target.value);
      rejectAppliedPhotoField(space, 'room');
      const name = space.assumed || !space.name || space.name === space.kind ? kind : space.name;
      Object.assign(space, {name, kind, room, defaults, assumed:false, roomChosenByOwner:true});
    })}, kinds.map(kind => el('option', {value:kind, selected:kind === current}, kind)))),
    row('長 × 寬', number('w', '長（公尺）', space.defaults[0]), el('span', {'aria-hidden':'true'}, '×'), number('d', '寬（公尺）', space.defaults[1]), el('span', {}, '公尺')),
    planSize && el('small', {class:'muted'}, '長寬依整戶圖面，換平面圖可一併更新隔間。'),
    // #235: a room flagged by 對照原圖 says which two sizes disagree; its walls come from the drawing, so the fix is the
    // room type here or a clearer drawing.
    planSize && planMismatches(state.homeModel, [space]).map(flag => flag.kind === 'area' && el('p', {class:'plan-check-mismatch', role:'note'},
      (flag.from === 'owner' ? '你填的大小約 ' : '圖上寫的大小約 ') + flag.read + ' 坪，照牆線量是 ' + flag.model + ' 坪。模型照牆線畫；若房型讀錯，在上面改房型；若牆線不對，請換一張較清楚的平面圖。')),
    row('天花板高度', number('h', '天花板高度（公尺）', 2.8), el('span', {}, '公尺')),
    row('窗型', el('select', {'aria-label':'窗型', 'data-focus-key':'plan-window', onchange:event => save(() => {
      rejectAppliedPhotoField(space, 'windowType');
      Object.assign(space, {window:event.target.value, windowChosenByOwner:Boolean(event.target.value), suggestedWindow:undefined});
    })}, roomWindowTypes.map(type => el('option', {value:type, selected:(space.window ?? '') === type}, type || '尚未確認')))),
    modeledSpace(space, state) && el('small', {class:'muted'}, windowPlacementNote(space)),
    note);
}
/** B′: a quick design started from one sentence. The sentence is read as on B2 (#heard's design job); the looks, their
 *  mix and a sentence of taste are picked here, and 變成 3D builds the rooms heard, with sizes as estimates. */
function quickMixSlider(state) {
  const looks = designStylesOf(state);
  return el('div', {class:'quick-mix-slider'}, (() => {
    const [first, second] = looks;
    const names = el('p', {}, el('strong', {}, DESIGN_STYLES[first.index][0] + ' ' + first.weight + '%'), el('strong', {}, DESIGN_STYLES[second.index][0] + ' ' + second.weight + '%'));
    const range = el('input', {type:'range', min:'10', max:'90', step:'10', value:String(first.weight), 'data-focus-key':'mix',
      'aria-label':DESIGN_STYLES[first.index][0] + '的比例', 'aria-valuetext':DESIGN_STYLES[first.index][0] + ' ' + first.weight + '%',
      oninput:event => { const value = Number(event.target.value); names.replaceChildren(el('strong', {}, DESIGN_STYLES[first.index][0] + ' ' + value + '%'), el('strong', {}, DESIGN_STYLES[second.index][0] + ' ' + (100 - value) + '%')); },
      onchange:event => {
        const value = Number(event.target.value);
        pickLooks(state, [{index:first.index, weight:value}, {index:second.index, weight:100 - value}]);
        saveProjects();
        render(false);
      }});
    return [names, range, el('small', {}, '拉一下，決定哪個多一點')];
  })());
}

function quickTextView(state, {brief, rooms, reading, readJob, trouble, hasIdea}) {
  const id = projectId;
  const picked = quickPicked(state);
  const ready = quickDesignReady(state, 'heard', id);
  const mix = picked.length === 2 && quickMixSlider(state);
  const status = trouble ? storageCard(trouble)
    : !hasIdea || (brief && !rooms.length) ? [el('p', {class:'flow-summary'}, '還不知道要設計哪個空間。'), clarifyDesignIdea(state)]
    : reading === 'failed' ? [designFailure(failureOf(readJob), readJob.failure?.kind !== 'input' && (() => claimReading(id, {retryOf:readJob.attemptId}))), clarifyDesignIdea(state)]
    : reading === 'unknown' ? el('div', {class:'flow-failure', role:'alert'}, el('strong', {}, '還不確定讀懂了沒有'),
      el('p', {}, '送出去之後沒有收到確定的結果（斷線、分頁關掉或服務中途出錯）。你填的內容都還在。'),
      el('div', {class:'flow-failure-actions'}, button('重新讀取', () => claimReading(id, {retryOf:readJob.attemptId}), null, 'button primary')))
    : reading === 'unsaved' ? el('div', {class:'flow-failure', role:'alert'}, el('strong', {}, '讀好了，但還沒存進這台裝置'),
      el('div', {class:'flow-failure-actions'}, button('再存一次', () => storeOutcome(readJob.key), null, 'button primary')))
    : null;
  return focusedFlow('flow-heard flow-quick-text', null,
    el('section', {class:'focus-flow-visual quick-text-looks', 'aria-labelledby':'quick-text-title'},
      el('h1', {id:'quick-text-title', tabindex:'-1'}, '挑 1–3 個喜歡的風格', el('small', {}, '照你說的那句話推薦')),
      quickLookCards(state)),
    [
      el('h2', {class:'quick-text-mixed'}, '你選的會合在一起'),
      el('ul', {class:'quick-text-picked', 'aria-label':'你選的風格'}, (picked.length ? picked : [shownMain(state)]).map(index =>
        el('li', {}, styleVisual(index, {roomType:requestRoomType(state)}), el('span', {}, DESIGN_STYLES[index][0])))),
      !picked.length && el('p', {class:'quick-mix', role:'status'}, el('strong', {}, quickMix(state))),
      picked.length > 2 && el('p', {class:'quick-mix', role:'status'}, el('strong', {}, quickMix(state))),
      mix,
      el('h2', {class:'quick-text-taste'}, '都不太像？說一句話'),
      ...tasteField(state, () => render(false)),
      // status is one node or a [sentence, form] pair; a nested array would be printed as text (#171).
      ...[status].flat(),
      el('section', {class:'quick-text-said', 'aria-label':'你說的'},
        el('strong', {}, '你說的'), el('p', {}, state.idea || '—'),
        // No rooms read: the line above already says so, and 「要設計：。」 would be empty (#171).
        !(brief && !rooms.length) && el('p', {}, brief ? '要設計：' + rooms.map(room => room.name).join('、') + '。' : reading === 'none' || reading === 'running' || reading === 'stale' ? '正在讀你說的…' : ''),
        el('small', {}, '沒有平面圖，先用常見的尺寸排；之後可以換成你家的平面圖。')),
    ],
    hasIdea && !(brief && !rooms.length) && el('div', {class:'quick-go'},
      !quickBasicReason(rooms) && quickOfflineStatus(id),
      el('button', {type:'button', class:'button primary', 'data-focus-key':'quick-go', 'data-keep-node':'quick-go',
        ...(ready ? {} : {'aria-disabled':'true', 'aria-describedby':'quick-go-note'}), onclick:() => pressQuickDesign()}, '變成 3D'),
      !ready && el('small', {id:'quick-go-note', class:'quick-go-note', role:'status'}, '讀懂你說的就能按。')));
}

// B4 畫圖中: one request; each line says what really happened. phase 'draft' (from B3, B5) or 'confirmed' (from C).
function composingPage() {
  const state = draft;
  // The first draft is a design job (see 'B2／B4 design jobs'); this tab shows the one it expects.
  if (expectedJob(projectId) || state.composePhase === 'draft') return draftComposing(state, projectId);
  return confirmedComposing(state, projectId);
}

/* ---- C1 → B4 'confirmed' (#108 QA T6) ----
 * Building the home from the person's rooms and sizes is a design job too (stage 'confirmed', the same claim, dispatch
 * and settle as the first draft). The press in C1 claims it; once its dispatch is written, a reload or another tab never
 * sends it again by itself: an answer that never came back shows 「還不確定有沒有畫好」 with 重新生成, and the manual sizes
 * stay one tap away. The answer goes into the home inside the store, only while the home still asks for exactly that
 * (same request, still waiting, not switched to the manual sizes). */
/** What C1 sends: the home's named rooms with the sizes and photo readings the person gave. */
function confirmedRequest(state) {
  const named = (state.spaces ?? []).filter(space => space.name);
  const base = named.map(space => {
    const finishes = photoFinishLook(space, roomEdits(space, state));
    const shot = (space.photos ?? []).find(item => item.mediaId === space.activePhotoId) ?? space.photos?.at(-1);
    // Only the owner's sizes and plan readings can constrain the geometry.
    const hard = field => Boolean(space[field]) && (space.manualDimensions?.has(field)
      || sizeSource(space, field, state) === 'plan' || space.source === 'preset' && field !== 'h');
    return {id:space.id, name:space.name, kind:space.kind, ...(space.use ? {use:space.use} : {}),
      ...Object.fromEntries(dimensionFields.filter(hard).map(field => [field, Number(space[field])])), ...(space.window ? {window:space.window} : {}),
      ...(finishes.floor || finishes.wall ? {materials:{...(finishes.floor ? {floor:shot?.analysis?.floorMaterial} : {}), ...(finishes.wall ? {wall:shot?.analysis?.wallMaterial} : {})}} : {}),
      ...(shot?.analysis ? {observations:[...(shot.analysis.largeFurniture ?? []).map(piece => piece.label), ...(shot.analysis.observations ?? [])].slice(0, 12)} : {})};
  });
  const measuredPlan = Boolean(fixedPlanOf(state));
  const conditions = {...designConditions(state, base, measuredPlan), ...(measuredPlan ? {homeModel:state.homeModel} : {})};
  const sizeHints = measuredPlan ? [] : named.flatMap(space => {
    const planEstimate = field => field !== 'h' && hasPlanRoom(space) && space.unsure && sizeSource(space, field, state) === 'estimate';
    const axes = Object.fromEntries(dimensionFields.filter(field => pendingSizeReview(space, field) || sizeGuessApplies(space, field) || photoEstimateApplies(space, field) || planEstimate(field))
      .map(field => [field, Number(space[field])]));
    return Object.keys(axes).length ? [{id:space.id, ...axes}] : [];
  });
  if (sizeHints.length) conditions.sizeHints = sizeHints;
  // A measured plan scopes the brief to the selected rooms. The style-first entry may have no original brief.
  const brief = !measuredPlan && state.brief ? {...state.brief, rooms:state.brief.rooms.map(({w, d, h, ...room}) => room)} : {scope:base.length > 1 ? 'home' : 'room',
    summary:'先選了' + designStylesOf(state).map(item => DESIGN_STYLES[item.index][0]).join('＋') + '風格，要設計' + base.map(room => room.name).join('、'),
    rooms:base.map(({id, name, kind}) => ({id, name, kind})), needs:[], questions:[]};
  const styles = designStylesOf(state);
  return {base, measuredPlan, sizeHints, styles,
    body:{step:'generate', phase:'confirmed', ...(!measuredPlan ? {idea:state.idea ?? ''} : {}), brief, styleIndex:mainStyle(state), styles, conditions}};
}
/** The confirmed answer into a draft: generated sizes only where the person gave none, its finishes, its layout. */
function applyConfirmed(state, result, key, at) {
  const measuredPlan = Boolean(fixedPlanOf(state));
  state.composeRequested = false;
  delete state.manualLayout;
  // A plan with its own scale stays the layout; otherwise the generated home is the project's model.
  if (!measuredPlan && result.homeModel) state.homeModel = result.homeModel;
  const byId = new Map(state.spaces.map(space => [space.id, space]));
  for (const room of result.rooms ?? []) {
    const space = byId.get(room.id);
    if (!space) continue;
    for (const field of dimensionFields) {
      if (room[field] && !space.manualDimensions?.has(field) && (space.source !== 'preset' || field === 'h') &&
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
  state.generated = {at, styleIndex:state.style, styles:result.styles, notes:result.notes, job:key};
}
/** The confirmed merge, valid only while the stored home still asks for exactly what this job drew. */
async function confirmedMergeCheck(id) {
  const record = await draftStore.read(id);
  if (!record) return () => null;
  const digest = await requestDigest(confirmedRequest(projectFromRecord(record).draft).body);
  return (project, job) => {
    if (project.rev !== record.rev || job.digest !== digest) return null;
    const state = projectFromRecord(project, null).draft;
    // Switched to the manual sizes or left B4: a late answer does not overwrite the home.
    if (!state.composeRequested || state.manualLayout) return null;
    // Already in and pressed again unchanged: only stop waiting (the answer is not applied twice).
    if (state.generated?.job === job.key) {
      state.composeRequested = false;
      const {content} = draftParts({draft:state});
      return {...content, history:lightHistory(content.history), future:lightHistory(content.future)};
    }
    applyConfirmed(state, job.result, job.key, job.settledAt ?? Date.now());
    const {content} = draftParts({draft:state});
    return {...content, history:lightHistory(content.history), future:lightHistory(content.future)};
  };
}
const confirmedDigests = new Map();   // canonical request → its digest (worked out once, then the page redraws)
function confirmedDigest(body) {
  const text = canonicalJson(body);
  if (!confirmedDigests.has(text)) {
    confirmedDigests.set(text, null);
    requestDigest(body).then(digest => { confirmedDigests.set(text, digest); if (location.hash.startsWith('#composing')) render(false); });
  }
  return confirmedDigests.get(text);
}
function reopenPendingPlan(id) {
  if (projectId !== id || !location.hash.startsWith('#composing')) return;
  putDraft('composeRequested', false);
  go('pick', id);
}
function reopenOfflineConfirmation(id, pending) {
  if (projectId === id && location.hash.startsWith('#composing')) location.replace(pending.hash);
}
/** C1's press (and 重新生成): one claim for every tab of this home; the sender sends, the others wait for its answer. */
async function claimConfirmed(id, {retryOf = null, pending = null} = {}) {
  const slot = id + '|confirmed';
  if (claiming.has(slot)) return;
  claiming.add(slot);
  try {
    let claim, body;
    for (let round = 0; round < 4; round++) {
      saveProjects();
      await draftStore.idle();
      const project = projects.get(id);
      if (!project?.gen) { storageTrouble.set(id, () => claimConfirmed(id, {retryOf, pending})); return; }
      body = confirmedRequest(project.draft).body;
      if (pending && (project.gen !== pending.gen || canonical(body) !== pending.body || looksPicked(project.draft) !== pending.picked)) {
        reopenOfflineConfirmation(id, pending);
        return;
      }
      if (!project.draft.composeRequested) return;   // left B4 (or switched to the manual sizes) before the claim
      claim = await draftStore.claimJob({projectId:id, gen:project.gen, rev:project.rev, stage:'confirmed',
        checkRevision:Boolean(pending), digest:await requestDigest(body), owner:TAB_ID, merge:await confirmedMergeCheck(id), retryOf});
      if (claim.status !== 'stale') break;
      await refreshFromStore(false);   // another tab changed the home meanwhile: press again on what it is now
      if (pending) { reopenOfflineConfirmation(id, pending); return; }
    }
    if (claim?.status === 'plan-reading') { reopenPendingPlan(id); return; }
    if (!claim || ['unavailable', 'gone'].includes(claim.status)) { storageTrouble.set(id, () => claimConfirmed(id, {retryOf, pending})); return; }
    storageTrouble.delete(id);
    if (claim.merged) announce();
    pressedHere.add(claim.key);
    rememberClaim(id, 'confirmed', claim);
    if (claim.status === 'own') runJob(id, claim, body, 'confirmed', {pending});
    await refreshFromStore(false);
  } finally {
    claiming.delete(slot);
    if (projectId === id && location.hash.startsWith('#composing')) render(false);
  }
}
const confirmPressed = new Map();   // projectId → optional offline confirmation while its claim is still to be made
const confirmedOpened = new Set();  // confirmed job keys this page already opened the result of
async function openBasicQuickLayout(id, state) {
  const from = location.hash, project = projects.get(id);
  const status = await updateQuickDesign(project, current => {
    if (!quickBasicReason(quickRooms(current))) return false;
    current.quickStylePicker = state.quickStylePicker;
    current.stylePreferences = state.stylePreferences;
    current.composeRequested = false;
    current.manualLayout = 'ready';
    return true;
  });
  if (projectId !== id || from !== location.hash) return;
  if (!sourceChangeReady(id, status, screen.querySelector('#category-style-status, .quick-go-note, .quick-over'))) return;
  const current = projects.get(id).draft;
  current.sceneMode = quickRooms(current).length > 1 ? 'home' : 'orbit';
  if (!current.spaces[current.activeSpace]?.name) current.activeSpace = current.spaces.findIndex(space => space.name);
  location.hash = href('result', id) + '&view=' + current.sceneMode;
}

/** Open the same confirmed job from C1, B2, or a result's optional revision. */
function startConfirmedDesign(state, pending = null) {
  if (state !== draft || !state.spaces?.some(space => space.name)) return;
  setExpected(projectId, null);
  if (state.quickDesign && quickBasicReason(quickRooms(state))) {
    inBackground(() => openBasicQuickLayout(projectId, state));
    return;
  }
  designJobs.delete(state);
  if (state.quickDesign) delete state.manualLayout;
  state.composePhase = 'confirmed';
  state.composeRequested = true;
  confirmPressed.set(projectId, pending);
  if (state.generated?.job) confirmedOpened.delete(state.generated.job);
  go('composing');
}
/** B4 while the home is being built from C1: the job the latest press points at, as the store has it. */
function confirmedComposing(state, id) {
  const {base, measuredPlan, sizeHints, styles, body} = confirmedRequest(state);
  if (confirmPressed.has(id) && base.length) {
    const pending = confirmPressed.get(id);
    confirmPressed.delete(id);
    later(() => claimConfirmed(id, {pending}));
  }
  const view = viewOf(id, 'confirmed');
  if (!view) later(() => refreshJobs(id, 'confirmed'));
  const digest = confirmedDigest(body);
  const pointed = view?.pointer ? view.jobs[view.pointer] : null;
  // The latest press, if it asked for what the home asks now (a home changed since is a new request); else a press of
  // this page for exactly this request that did not move the pointer (an unknown or failed one claimed again).
  const job = !digest ? null : pointed?.digest === digest ? pointed
    : Object.values(view?.jobs ?? {}).find(item => item.stage === 'confirmed' && item.digest === digest) ?? null;
  const key = job?.key ?? null;
  const trouble = storageTrouble.get(id);
  const waiting = claiming.has(id + '|confirmed') || confirmPressed.has(id);
  const status = !view || !digest ? 'loading' : !job ? 'none' : jobRuns.get(key)?.unsaved ? 'unsaved' : jobStatus(job, view.alive);
  // In the home: open it once (the room checked in C, plan or whole-home view), as the answer used to on arrival. Matched
  // by the job the home points at: the answer itself changes the request (sizes, windows), so its digest moves on.
  // Only once the home stopped waiting: a new press keeps the earlier answer closed until its own one is in.
  const doneKey = state.generated?.job;
  const finishedPage = () => state.quickDesign
    ? href('result', id) + (quickRooms(state).length > 1 ? '&view=home' : '&view=orbit')
    : href(wholePlanChosen(state) ? 'layout-preview' : 'result', id);
  if (doneKey && doneKey === view?.pointer && !state.composeRequested && !waiting && !confirmedOpened.has(doneKey)) {
    confirmedOpened.add(doneKey);
    const wholePlan = wholePlanChosen(state);
    const checked = state.spaces.findIndex(space => space.source === 'photo' || space.manualDimensions?.size);
    state.activeSpace = Math.max(0, checked);
    state.sceneMode = state.quickDesign && quickRooms(state).length > 1 ? 'home' : state.quickDesign || wholePlan ? 'orbit' : 'plan';
    // The room's name goes into the home's name from the page that pressed only (one save, not one per open tab).
    if (pressedHere.has(doneKey) || view.jobs[doneKey]?.owner === handedFrom) useSelectedSpace(); else setRoom(state.spaces[state.activeSpace]?.room ?? 0);
    location.replace(finishedPage());
    return el('div');
  }
  // Opened again after it finished, or after switching to the manual sizes (#110): no request.
  if (!waiting && !state.composeRequested && state.manualLayout) {
    location.replace(state.quickDesign && state.manualLayout === 'ready' ? finishedPage()
      : href(state.manualLayout === 'ready' && state.generated ? (wholePlanChosen(state) ? 'layout-preview' : 'result') : 'gather'));
    return el('div');
  }
  if (!waiting && !state.composeRequested && state.generated) { location.replace(finishedPage()); return el('div'); }
  if (!waiting && state.composeRequested === false && base.length) {
    location.replace(href(state.quickDesign ? quickInputPage(state) : 'gather', id));
    return el('div');
  }
  // Finished but not in the home yet: take it in if the home still asks for it, else say the home moved on.
  if (status === 'done' && !mergeTried.has(key)) {
    mergeTried.set(key, 'trying');
    later(async () => {
      const merged = await draftStore.mergeJob({key, merge:await confirmedMergeCheck(id)}, id);
      if (merged.merged) announce();
      const record = await draftStore.read(id);
      mergeTried.set(key, record?.draft?.generated?.job === key ? 'in' : merged.unavailable ? 'retry' : 'replaced');
      if (mergeTried.get(key) === 'retry') { mergeTried.delete(key); storageTrouble.set(id, () => {}); }
      await refreshFromStore(true);
      if (projectId === id) render(false);
    });
  }
  // The page that pressed (or its reload) sends a claim whose dispatch never happened; a copy asks first.
  if (status === 'stale' && !trouble && (pressedHere.has(key) || job.owner === handedFrom)) {
    later(() => claimConfirmed(id, {retryOf:job.attemptId}));
  }
  const retry = () => claimConfirmed(id, {retryOf:job?.attemptId ?? null});
  // #119: a quick design goes back to where its rooms came from (B2's plan, B′'s sentence), not to C1.
  const back = !state.quickDesign ? link('回去改條件', 'gather', 'button secondary')
    : state.generated ? link('回到目前的設計', 'result', 'button secondary')
      : link(quickInputPage(state) === 'pick' ? '換一張圖' : '回去改風格', quickInputPage(state), 'button secondary');
  const card = (title, text, ...actions) => el('div', {class:'flow-failure', role:'alert'}, el('strong', {}, title), text && el('p', {}, text),
    el('div', {class:'flow-failure-actions'}, ...actions));
  const otherTab = job && job.owner !== TAB_ID && status === 'running';
  const failure = status === 'failed' ? failureOf(job) : null;
  const body2 = !base.length ? designFailure({error:new GenerateError('input', '先補上要設計的房間，或改用手填尺寸。')}, null, back, manualDesignOption(state))
    : trouble ? storageCard(trouble)
    : status === 'failed' && state.quickDesign && failure.error.kind !== 'input' ? quickDrawFailure(failure, retry, state, back)
    : status === 'failed' ? designFailure(failure, failure.error.kind !== 'input' && retry, back, manualDesignOption(state))
    : status === 'unknown' ? card('還不確定有沒有畫好', '送出去之後沒有收到確定的結果（斷線、分頁關掉或服務中途出錯）。重新生成可能會多算一次。',
      button('重新生成', retry, null, 'button primary'), back, manualDesignOption(state))
    : status === 'unsaved' ? card('畫好了，但還沒存進這台裝置', '', button('再存一次', () => storeOutcome(key), null, 'button primary'))
    : status === 'done' && mergeTried.get(key) === 'replaced' ? card('條件已經改過了', '這一版是照改之前的條件畫的。', back, manualDesignOption(state))
    : status === 'stale' && !(pressedHere.has(key) || job.owner === handedFrom) ? card('這次還沒開始畫', '按的那個分頁已經關了。',
      button('開始畫', retry, null, 'button primary'), back, manualDesignOption(state))
    : status === 'none' && !waiting ? card('還沒開始畫', '', button('開始畫', () => claimConfirmed(id), null, 'button primary'), back, manualDesignOption(state))
    : progressList(['整理你的尺寸與照片', '排出格局與門窗', '套上你選的風格', '檢查尺寸與動線'], 1, true);
  const busy = body2.tagName === 'OL';
  if (state.quickDesign) return quickBuilding(state, {base, busy, body2, otherTab, styles});
  return focusedFlow('flow-composing', 1,
    el('div', {class:'focus-flow-visual flow-visual flow-visual-wait'}, styleVisual(mainStyle(state), {roomType:requestRoomType(state)}),
      el('div', {class:'flow-wait-card', role:'status'}, el('strong', {}, busy ? '正在把空間蓋出來' : '還沒畫好'),
        busy && el('small', {}, otherTab ? '另一個分頁已經在畫' : base.length + ' 個空間・' + styles.map(item => DESIGN_STYLES[item.index][0]).join('＋')))),
    [
      el('h1', {class:'sr-only'}, '生成格局'),
      body2,
      el('section', {class:'flow-sent', 'aria-labelledby':'flow-sending-title'}, el('h2', {id:'flow-sending-title'}, '送去設計的條件'),
        conditionList(state, base, measuredPlan, false),
        sizeHints.length > 0 && el('p', {class:'muted'}, '暫估尺寸會用在排圖，可能隨格局與動線調整。')),
    ],
    [el('small', {class:'muted'}, !busy ? '問題的答案、風格和照片都還在。' : otherTab ? '畫好後這裡也會自動打開，不會多畫一份。' : '模型在雲端運算，好了會自動打開。'),
      busy && !otherTab && leaveAndNotify()]);
}

/** I3: 先離開，好了通知我 under each wait. Notices are not built yet: the press only says so and sends nothing. */
function leaveAndNotify() {
  const note = el('small', {class:'leave-notify-note', role:'status'});
  return el('div', {class:'leave-notify'},
    button('先離開，好了通知我', () => { note.textContent = '即將開放'; }, null, 'text-link link-button'), note);
}

/* B3 shows the measured walls while the confirmed request draws the whole home. */
const QUICK_FURNITURE = {客廳:'沙發・茶几', 餐廳:'餐桌椅', 廚房:'流理台・冰箱', 衛浴:'浴櫃・淋浴', 臥室:'床・衣櫃', 書房:'書桌・書櫃', 儲藏室:'層架'};
function quickBuilding(state, {base, busy, body2, otherTab, styles}) {
  const rooms = quickRooms(state);
  const measured = measuredHome(state);
  const home = fixedPlanOf(state) ?? wholeHomeFromBrief(rooms, state.idea) ?? homeFromLegacy(rooms.map(room =>
    ({...spaceSize(room), id:room.id, name:room.name, space:room.kind})));
  const swatches = styleSwatches(mainStyle(state));
  const visual = el('div', {class:'focus-flow-visual quick-build-visual'},
    rooms.length > 0 && svg(whiteModelSvg(home, {label:'整間的白模：' + rooms.map(space => space.name).join('、')})),
    el('p', {class:'quick-build-pill', role:'status'}, busy && el('span', {class:'quick-spinner','aria-hidden':'true'}),
      el('strong', {}, !busy ? '還沒配好' : otherTab ? '另一個分頁正在配' : measured ? '照你的平面圖，把整間配好'
        : fixedPlanOf(state) || state.entry?.path === 'room' ? '照你選的格局，把整間配好' : '照你說的，把整間配好')));
  const list = el('ul', {class:'quick-build-rooms', 'aria-label':'這次要規劃的空間'}, rooms.map(space =>
    el('li', {}, el('strong', {}, space.name),
      el('small', {}, QUICK_FURNITURE[space.kind] ?? '家具'))));
  return focusedFlow('flow-composing flow-quick-build', null, visual,
    [
      el('h1', {class:'sr-only'}, '整間配好中'),
      el('h2', {class:'quick-build-title'}, '這次要規劃的空間'),
      list,
      !busy && body2,
      el('section', {class:'quick-build-materials', 'aria-label':'用的材質'}, el('strong', {}, '用的材質'),
        el('ul', {}, swatches.map(item => el('li', {}, svg(swatchSvg([item], 22)), el('small', {}, item.label)))),
        el('small', {}, styles.map(item => DESIGN_STYLES[item.index][0]).join('＋') + '・' + base.length + ' 個空間')),
    ],
    [el('small', {class:'muted'}, !busy ? '風格和讀到的房間都還在。' : otherTab ? '配好後這裡也會自動打開，不會多做一份。' : '模型在雲端運算，好了會自動打開。'),
      busy && !otherTab && leaveAndNotify()]);
}

/** B4 for the first draft: the job this tab expects, as the store has it. Only an explicit press (or the press this page
 *  made, after a reload) sends; a copy of the tab only watches. */
function draftComposing(state, id) {
  let expected = expectedJob(id);
  const view = viewOf(id, 'draft');
  if (expected && !view?.keys.has(expected)) later(() => refreshJobs(id, 'draft', [expected]));
  const job = expected ? view?.jobs[expected] : null;
  if (expected && view?.keys.has(expected) && !job) { setExpected(id, null); expected = null; }   // gone with its home's generation
  const status = !expected ? 'none' : jobRuns.get(expected)?.unsaved ? 'unsaved' : !view?.keys.has(expected) ? 'loading' : jobStatus(job, view.alive);
  const trouble = storageTrouble.get(id);
  const toDraft = () => { setExpected(id, null); location.replace(href('first-draft')); return el('div'); };
  if (status === 'done' && state.firstDraft?.job === expected) return toDraft();
  if (status === 'none' && !trouble && !claiming.has(id + '|draft')) {
    // Switched to the manual sizes (#110): that way does not wait for the design service.
    if (state.manualLayout && !state.composeRequested) {
      location.replace(href(state.manualLayout === 'ready' && state.firstDraft ? (wholePlanChosen(state) ? 'layout-preview' : 'result') : 'gather'));
      return el('div');
    }
    if (!state.composeRequested && state.firstDraft) return toDraft();
  }
  // No room to draw (#110): nothing is sent; one sentence, or the manual sizes.
  const noRooms = status === 'none' && !plannedRooms(state).length;
  // Finished, but not in this tab's home yet: take it in if the home still asks for it, else say it was replaced.
  let superseded = status === 'done' && (view.pointer !== expected || mergeTried.get(expected) === 'replaced');
  if (status === 'done' && !superseded && !mergeTried.has(expected)) {
    mergeTried.set(expected, 'trying');
    const key = expected;
    later(async () => {
      const merged = await draftStore.mergeJob({key, merge:await draftMergeCheck(id)}, id);
      if (merged.merged) announce();
      const record = await draftStore.read(id);
      mergeTried.set(key, record?.draft?.firstDraft?.job === key ? 'in' : merged.unavailable ? 'retry' : 'replaced');
      // The store cannot be written: say so (重試本機儲存 tries the merge again), not a retry on every redraw.
      if (mergeTried.get(key) === 'retry') { mergeTried.delete(key); storageTrouble.set(id, () => {}); }
      await refreshFromStore(true);
      if (projectId === id) render(false);
    });
  }
  // A page that pressed (or its reload) takes over a claim whose page closed before sending; a copy asks first.
  if (status === 'stale' && !trouble && (pressedHere.has(expected) || job.owner === handedFrom)) {
    later(() => startFirstDraft(draft, {replace:true, retryOf:job.owner === TAB_ID ? job.attemptId : null}));
  }
  const otherTab = job && job.owner !== TAB_ID && status === 'running';
  const preliminaryRooms = plannedRooms(state);
  const styles = designStylesOf(state);
  const retry = () => startFirstDraft(state, {retryOf:job?.attemptId ?? null, replace:true});
  const card = (title, text, ...actions) => el('div', {class:'flow-failure', role:'alert'}, el('strong', {}, title), text && el('p', {}, text),
    el('div', {class:'flow-failure-actions'}, ...actions));
  const body = trouble ? storageCard(trouble)
    : noRooms ? el('div', {}, designFailure({error:new GenerateError('input', '先補上要設計的房間，或改用手填尺寸。')}, null), clarifyDesignIdea(state))
    : superseded ? card('條件在另一個分頁改過了', '這一版是照改之前的條件畫的。要照現在的條件畫，請再按一次。',
      button('看新條件的初稿', () => startFirstDraft(state, {replace:true}), null, 'button primary'), link('回去看條件', 'heard', 'button secondary'))
    // A rejected input (400, too much data) is not retried as it is: the sentence is checked, or the manual sizes used.
    : status === 'failed' && job.failure?.kind === 'input' ? el('div', {}, designFailure(failureOf(job), null), clarifyDesignIdea(state))
    : status === 'failed' ? designFailure(failureOf(job), retry, link('回去改風格', 'styles', 'button secondary'), manualDesignOption(state))
    : status === 'unknown' ? card('還不確定有沒有畫好', '送出去之後沒有收到確定的結果（斷線、分頁關掉或服務中途出錯）。重新生成可能會多算一次。',
      button('重新生成', retry, null, 'button primary'), link('回去看條件', 'heard', 'button secondary'), manualDesignOption(state))
    : status === 'unsaved' ? card('畫好了，但還沒存進這台裝置', '', button('再存一次', () => storeOutcome(expected), null, 'button primary'))
    : status === 'stale' && !(pressedHere.has(expected) || job.owner === handedFrom) ? card('這份初稿還沒開始畫', '按的那個分頁已經關了。',
      button('開始畫', retry, null, 'button primary'), link('回去看條件', 'heard', 'button secondary'))
    : status === 'none' && !claiming.has(id + '|draft') ? card('還沒開始畫初稿', '', button('先看初稿', () => startFirstDraft(state, {replace:true}), null, 'button primary'),
      link('回去看條件', 'heard', 'button secondary'))
    : progressList(['整理你說的與選的風格', '排出初稿格局', '放進家具與材質'], 1, true);
  const busy = body.tagName === 'OL';
  return focusedFlow('flow-composing', 0,
    el('div', {class:'focus-flow-visual flow-visual flow-visual-wait'}, styleVisual(mainStyle(state), {roomType:requestRoomType(state)}),
      el('div', {class:'flow-wait-card', role:'status'}, el('strong', {}, busy ? '正在畫你說的空間' : '還沒畫好'),
        busy && el('small', {}, otherTab ? '另一個分頁已經在畫這份初稿' : preliminaryRooms.length + ' 個空間・' + styles.map(item => DESIGN_STYLES[item.index][0]).join('＋')))),
    [
      el('h1', {class:'sr-only'}, '畫初稿'),
      body,
      el('section', {class:'flow-sent', 'aria-labelledby':'flow-sending-title'}, el('h2', {id:'flow-sending-title'}, '送去設計的條件'),
        conditionList(state, preliminaryRooms, false, true),
        preliminaryRooms.some(room => Object.keys(textSizeValues(room)).length) && el('p', {class:'muted'}, '暫估尺寸會用在排圖，可能隨格局與動線調整。')),
    ],
    [el('small', {class:'muted'}, !busy ? '問題的答案、風格和照片都還在。' : otherTab ? '畫好後這裡也會自動打開，不會多畫一份。' : '模型在雲端運算，好了會自動打開。'),
      busy && !otherTab && leaveAndNotify()]);
}
/** A failed job's reason in designFailure's shape. */
const failureOf = job => ({error:{kind:job?.failure?.kind ?? 'server', message:job?.failure?.message || '設計服務沒有回覆可用的結果。'}});
/** The store could not be written: nothing was sent; the page keeps what was typed. */
const storageCard = retry => el('div', {class:'flow-failure', role:'alert'}, el('strong', {}, '這台裝置現在存不進草稿'),
  el('p', {}, '沒有送出任何東西，你填的內容都還在這一頁。可能是瀏覽器的私密模式或儲存空間滿了。'),
  el('div', {class:'flow-failure-actions'}, button('重試本機儲存', () => {
    const id = projectId;
    storageTrouble.delete(id);
    render(false);
    // Open the store again and write what waits in this tab first; only then claim (the claim needs the stored generation).
    inBackground(async () => { await draftStore.retry(); await draftStore.replay(); await refreshFromStore(false); })
      .then(() => { if (projectId === id || !projects.has(id)) retry(); });
  }, null, 'button primary'),
    el('a', {href:'#browse', class:'button secondary'}, '逛範例')));

/** C7′ is for a plan read from an upload with more than one of its rooms chosen; one chosen room is C7. */
function wholePlanChosen(state) {
  return Boolean(fixedPlanOf(state) && state.homeModel.rooms.length > 1
    && state.spaces.filter(space => ['plan', 'preset'].includes(space.source)).length > 1);
}

function draftRoomSpecs(room, home) {
  const kind = namedSpace(room.kind || room.name).kind;
  const finishes = room.finishes ?? {};
  const modeled = home?.rooms.find(item => item.id === room.id && item.type !== '走道');
  const geometry = modeled ? roomGeometry(home, modeled.id, {space:kind}) : {w:Number(room.w) || 3.6, d:Number(room.d) || 3, h:2.8};
  return {...geometry, space:kind, h:Number(room.h) || geometry.h,
    ...(typeof finishes.kitchenIsland === 'boolean' ? {openKitchen:finishes.kitchenIsland} : {}),
    ...(kind === '客廳' ? {proposalDesk:finishes.desk} : {}),
    deskByWindow:finishes.desk === 'window', designFurniture:finishes};
}
/** A draft room laid out as the 3D draws it. */
function draftRoomLayout(room, home) {
  const geometry = draftRoomSpecs(room, home);
  const result = roomLayout(geometry);
  const misfit = new Set((geometry.shape ? fitToShape(geometry, result) : []).map(item => item?.key ?? item));
  const layout = result.layout;
  const pieces = [...(layout.fixtures ?? []), ...Object.values(layout).filter(value => value && typeof value === 'object' && !Array.isArray(value))]
    .filter(piece => !misfit.has(piece.key));
  return {kind:geometry.space, layout, pieces};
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
  const renderedStyles = draftDesign.styles ?? designStylesOf(state);
  const savedStyle = {...state, designStyles:renderedStyles, designStylesMode:draftDesign.designStylesMode};
  const leadStyle = mainStyle(savedStyle);
  savedStyle.style = leadStyle <= 2 ? leadStyle : 0;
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
      missed.length > 0 && el('section', {class:'flow-sent flow-missed'}, el('h2', {}, '空間說明'),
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
    saveProjects();
    // B4 takes this draft's place in the history at once (the claim shows its progress there) and gives it back to the
    // new draft: one 返回 reaches B2.
    startFirstDraft(state, {replace:true});
    location.replace(href('composing'));
  };
  // The draft in 3D (the shared whole-home component, lazily) with its plan one tap away; no WebGL, the plan stays.
  const plan = home ? el('div', {class:'flow-draft-plan', onclick:event => {
    const id = event.target.closest?.('[data-plan-room]')?.dataset.planRoom;
    if (id && rooms.some(room => room.id === id)) pick(id);
  }}, svg(wholeHomePlan(home, firstDraftRoom))) : el('ul', {class:'flow-draft-rooms'}, draftDesign.rooms.map(room => el('li', {}, el('strong', {}, room.name),
    room.w && room.d ? el('small', {}, '約 ' + room.w + ' × ' + room.d + ' 公尺') : el('small', {}, '尺寸待補'))));
  const holder = home && draftView === '3d' && el('div', {class:'whole-home-3d', role:'group', 'aria-label':'初稿 3D'}, el('p', {role:'status', class:'muted'}, '正在打開初稿 3D…'));
  const onCover = holder && !state.generated && state.manualLayout !== 'ready' ? saveHomeCover(projectId, holder) : undefined;
  // Back to the plan of the same draft with a short note; the keyboard returns to the room tab or view switch it was on.
  const back = message => {
    if (!holder?.isConnected) return;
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
      onCover,
      onSelectRoom:id => { if (id && id !== firstDraftRooms.get(draftDesign)) pick(id); },
      lookForRoom:room => {
        const drawn = byId.get(room.id);
        return roomLookBase(savedStyle, {...namedSpace(drawn?.name ?? room.name), generatedFinishes:drawn ? drawn.finishes ?? {} : undefined});
      },
      // The same geometry and furniture as the list on the right (draftRoomLayout), so the 3D shows what is counted.
      sizeForRoom:room => {
        const draftRoom = byId.get(room.id);
        if (!draftRoom) return null;
        return draftRoomSpecs(draftRoom, home);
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
      el('section', {class:'flow-sent'}, el('h2', {}, '風格'), el('p', {}, lookNames(renderedStyles, savedStyle))),
      el('details', {class:'flow-draft-options'},
        el('summary', {}, '調整初稿'),
        el('div', {class:'flow-taste'}, fix, button('改這一版', redraw, null, 'pill-btn')),
        link('改風格', 'styles', 'text-link'),
        (state.corrections ?? []).length > 0 && el('small', {class:'muted'}, '已說過：' + state.corrections.join('；'))),
    ],
    el('div', {class:'space-actions'},
      button('用我家的尺寸畫', () => {
        // Another tab drew a newer draft since this one was shown: show that one first.
        if (draft !== state || state.firstDraft !== draftDesign) { render(false); return; }
        setExpected(projectId, null);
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
  const scanReview = new URLSearchParams(location.hash.split('?')[1]).get('captureReview');
  const scannedSpace = state.spaces.findIndex(space => space.id === scanReview && space.capture?.phase === 'complete');
  if (scannedSpace >= 0) state.activeSpace = scannedSpace;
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
  // The one main action: what is missing is taken from the recommended sizes (said as 暫估, kept apart from the owner's).
  const primary = button('', () => {
    if (state.planChoice) { note.textContent = '先選要做整戶、一間或幾間。'; return; }
    for (const [space, field] of pendingSizes()) { space[field] = String(usual(space, field)); (space.estimated ??= new Set()).add(field); }
    proceed();
  }, null, 'button primary');
  primary.dataset.focusKey = 'gather-primary';   // a press held through a redraw goes on to this button drawn anew (#113)
  const updatePendingMessage = () => {
    const pending = pendingSizes();
    pendingMessage.hidden = !pending.length;
    pendingMessage.textContent = pending.length ? pending.length + ' 個尺寸先用推薦的暫估：' + [...new Set(pending.map(([space]) => space.name))].join('、') : '';
    primary.textContent = pending.length ? '用推薦尺寸繼續' : state.manualLayout ? '看示意配置' : '用這些尺寸繼續';
  };
  updatePendingMessage();
  const roomSizeText = space => space.w && space.d ? space.w + ' × ' + space.d + ' 公尺'
    : '先用推薦 ' + (space.w || usual(space, 'w')) + ' × ' + (space.d || usual(space, 'd')) + ' 公尺';
  const roomSizes = new Map(state.spaces.map(space => [space, el('small', {}, roomSizeText(space))]));
  const note = el('small', {class:'flow-gather-note', role:'status'}, gatherNotice);
  gatherNotice = '';
  const localCapture = selected.capture;
  const capturedFrames = Array.isArray(localCapture?.frames) ? localCapture.frames.length : 0;
  const openCapture = async () => {
    if (!handheld) {
      note.replaceChildren('同案跨裝置的掃碼巡拍還在準備中。', el('a', {class:'text-link', href:'#capture-start'}, '在手機另開巡拍'));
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
  if (scannedSpace >= 0) {
    // The one size asked is the room's longer side, whichever of 長 (w) or 寬 (d) that is.
    const [w, d, h] = ['w', 'd', 'h'].map(field => Number(selected[field] || usual(selected, field)));
    const longSide = d > w ? 'd' : 'w';
    const bounds = generativeDimensionLimits(longSide, selected.kind);
    const value = el('input', {type:'number', inputmode:'decimal', step:'0.001', min:bounds[0], max:bounds[1],
      value:selected[longSide] || '', required:'', placeholder:'暫估 ' + usual(selected, longSide), 'aria-label':'房間長邊（公尺）'});
    const done = () => {
      if (state.entry?.path !== 'scan') { location.replace(href('gather')); return; }
      selected.assumed = false;
      saveProjects();
      go('pick');
    };
    const photo = selected.capturePhotos?.at(-1);
    const picture = photo?.mediaId && el('img', {class:'capture-review-photo', alt:selected.name + '巡拍照片', hidden:''});
    if (picture) draftStore.readProjectMedia(photo.mediaId, projectMediaScope(projects.get(projectId))).then(record => {
      if (!picture.isConnected || !record?.blob) return;
      const url = URL.createObjectURL(record.blob);
      picture.onload = () => { picture.hidden = false; URL.revokeObjectURL(url); };
      picture.onerror = () => URL.revokeObjectURL(url);
      picture.src = url;
    });
    const form = el('form', {class:'flow-size capture-review-size', hidden:'', onsubmit:event => {
      event.preventDefault();
      recordSize(longSide, value.value);
      saveProjects();
      gatherNotice = '已記下' + selected.name + '的長邊。';
      done();
    }}, el('label', {class:'flow-size'}, '房間長邊（公尺）', value),
      el('button', {type:'submit', class:'button primary'}, state.entry?.path === 'scan' ? '確認長度，挑風格' : '確認長度'));
    /* 12/08 C2m2 (NMS13_ScanReview): the room card, what this walk-through holds and one size to confirm. The photos
       are not read for doors, windows or walls, so the four numbers are the ones the draft really has. */
    const stat = (value, label) => el('div', {}, el('b', {}, String(value)), el('span', {}, label));
    const measure = button('我量給你', () => {
      form.hidden = false;
      measure.setAttribute('aria-expanded', 'true');
      value.focus();
    }, null, 'button secondary');
    measure.setAttribute('aria-expanded', 'false');
    return focusedFlow('flow-capture-review', 1,
      el('div', {class:'focus-flow-visual capture-review-room'}, picture,
        el('span', {class:'capture-review-pill'}, selected.name + '・約 ' + w + ' × ' + d + ' × ' + h + ' m')),
      [el('h1', {}, selected.name + '估好了'),
        el('div', {class:'capture-review-stats'}, stat(capturedFrames, '張照片'), stat(w, '長（公尺）'), stat(d, '寬（公尺）'), stat(h, '高（公尺）')),
        el('div', {class:'capture-review-ask'},
          el('b', {}, '長邊大約 ' + Math.max(w, d) + ' 公尺，對嗎？'),
          el('span', {}, '確認一個尺寸，3D 和報價會更準'),
          el('div', {}, button(state.entry?.path === 'scan' ? '差不多' : '先略過', done, null, 'button primary'), measure),
          form)],
      el('a', {class:'text-link capture-review-more', href:href('gather')}, '再拍一間'));
  }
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
      setExpected(projectId, null);
      state.manualLayout = 'ready';
      state.sceneMode = 'plan';
      useSelectedSpace();
      go(wholePlanChosen(state) ? 'layout-preview' : 'result');
      return;
    }
    startConfirmedDesign(state);
  };
  const rooms = el('div', {class:'flow-rooms flow-source-rooms', 'aria-label':'你家的空間'},
      el('ul', {}, state.spaces.map((space, index) => el('li', {},
        el('button', {type:'button', 'aria-pressed':String(index === state.activeSpace), onclick:refresh(() => { state.activeSpace = index; })},
          el('strong', {}, space.name), roomSizes.get(space),
          el('small', {}, space.source === 'photo' ? '有照片' : space.source === 'plan' ? '平面圖' : space.assumed ? '先用客廳，可以改' : ''))))));
  const addRoom = !usesMeasuredPlan && !choice && el('div', {class:'flow-add-room'}, addKind, button('加一個空間', refresh(() => {
    state.spaces.push(namedSpace(addKind.value));
    state.activeSpace = state.spaces.length - 1;
  }), null, 'pill-btn'));
  const othersOpen = Boolean(state.gatherOther);
  const showSizes = state.gatherManual || Boolean(choice) || Boolean(state.manualLayout) || capturedFrames > 0
    || state.spaces.some(space => ['plan', 'photo'].includes(space.source) || space.w || space.d || space.photos?.length
      || Object.values(space.sizeText ?? {}).length > 0);
  // Open or closed is this tab's view (VIEW_FIELDS): it is not a design change and never part of a request.
  const toggleOthers = () => {
    state.gatherOther = !othersOpen;
    render(false);
    screen.querySelector('.flow-other-toggle')?.focus({preventScroll:true});
  };
  const typeSizes = () => {
    state.gatherManual = true;
    state.gatherOther = false;
    render(false);
    screen.querySelector('.flow-sizes input')?.focus();
  };
  const resumeCapture = handheld && capturedFrames > 0;
  const captureLabel = !handheld ? '人在現場：拍一圈' : !resumeCapture ? '拍一圈'
    : localCapture.phase === 'complete' ? '查看巡拍・' + capturedFrames + ' 張照片' : '繼續巡拍・已存 ' + capturedFrames + ' 張';
  const captureAction = el('button', {type:'button', class:'button secondary flow-source-card',
    'data-pending':handheld ? null : 'walkthrough', onclick:openCapture}, IC.resize(), captureLabel);
  const sizesButton = el('button', {type:'button', class:'button secondary flow-source-card', 'aria-expanded':String(Boolean(showSizes)),
    'aria-controls':showSizes ? 'flow-room-dimensions' : null, onclick:typeSizes}, IC.resize(), '手填尺寸');
  // #217: photos, the walk-around and plans are read by the design service; without it only typed sizes are offered.
  const otherWays = designServiceOff ? [!showSizes && sizesButton] : [
    el('button', {type:'button', class:'text-link link-button flow-other-toggle', 'aria-expanded':String(othersOpen), onclick:toggleOthers,
      ...(othersOpen ? {'aria-controls':'flow-other-ways'} : {})}, othersOpen ? '收起其他方式' : '其他方式'),
    othersOpen && el('div', {id:'flow-other-ways', class:'flow-sources', role:'group', 'aria-label':'其他方式'},
      el('button', {type:'button', class:'button secondary flow-source-card', onclick:() => go('photo-album')},
        IC.camera(), '照片'),
      !resumeCapture && captureAction,
      sizesButton),
    el('small', {id:'space-image-privacy', class:'muted'}, '選擇平面圖後會送至 AI 讀圖服務。')];
  return focusedFlow('flow-gather', 1, null,
    [
      el('h1', {tabindex:'-1'}, '用什麼尺寸畫？'),
      el('p', {class:'space-hint flow-source-intro'}, designServiceOff ? '先用暫估尺寸，知道的話可以自己填。' : '可以先用暫估尺寸，或上傳你家的平面圖。'),
      state.manualLayout && el('p', {class:'muted', role:'status'}, '先用手填或暫估的尺寸看示意配置，這一步不需要設計服務。'),
      choice && planScopeChoice(state, choice),
      resumeCapture && captureAction,
      !showSizes && el('p', {class:'flow-gather-summary'}, state.spaces.length + ' 個空間：' + state.spaces.map(space => space.name).join('、') + '。'),
      ...otherWays,
      reader.feedback,
      note,
      showSizes && rooms,
      showSizes && !choice && el('h2', {class:'flow-room-title'}, selected.name),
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
      ...(showSizes ? [
        el('h3', {class:'flow-q'}, '補尺寸（知道就填）'),
        el('div', {id:'flow-room-dimensions', class:'flow-sizes', role:'group', 'aria-label':selected.name + '的尺寸'}, sizeInput('w', '長'), sizeInput('d', '寬'), sizeInput('h', '天花板高度')),
        sizeReview,
        photoBasis && el('small', {class:'flow-photo-basis'}, '照片暫估依據：' + photoBasis.basis + '（照片 ' + photoBasis.sources.join('、') + '）；不是實際丈量，可以改。'),
        el('div', {class:'flow-size flow-window'}, roomWindowSelect('窗型', selected.window, value => {
          selected.window = value; selected.windowChosenByOwner = Boolean(value); saveProjects(); render(false);
        })),
        addRoom,
        state.spaces.length > 1 && button('拿掉這個空間', refresh(() => {
          state.spaces.splice(state.activeSpace, 1);
          state.activeSpace = 0;
        }), null, 'text-link link-button'),
        pendingMessage,
      ] : []),
    ],
    el('div', {class:'space-actions flow-gather-actions'},
      !designServiceOff && el('label', {class:'button secondary flow-upload-plan'}, reader.input('上傳平面圖', MEDIA.join(',')), '上傳平面圖'),
      primary));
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
      putDraft('idea', brief);
      applyBriefSpaces(proposed);
      buildBriefPlan();
      if (draft.homeModel) {
        const index = draft.spaces.findIndex(space => space.id === selectedId);
        if (index >= 0) putDraft('activeSpace', index);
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
/** #181: the room a tap on the whole-layout plan armed, for the plan drawn again right after it (read once). */
let armedPlanRoom = null;

/* #112 「整戶」 in the single-room 3D and the editor. The home's rooms are built from the same draft data the room
 * views use (focusedRoomGeometry with the room's edits, roomLookBase with its materials), so an edit made in a room
 * shows here, and switching back and forth keeps it (nothing is copied). The current room is highlighted; a room picked
 * in the 3D or in the room buttons below it opens that room. No WebGL, or a GPU failure: the whole-home plan instead. */
const detachedManualRooms = () => draft.manualLayout === 'ready' && draft.homeModel?.source?.kind !== 'plan';
const overviewSpaces = (home = draft.homeModel) => {
  const ids = new Set((home?.rooms ?? []).filter(room => room.type !== '走道').map(room => room.id));
  return (draft.spaces ?? []).filter(space => space.name && (detachedManualRooms() ? space.kind !== '走道' : ids.has(space.id)));
};
// Manual measurements give each room's size, not the relative positions. Keep measured plans intact; otherwise
// use the same rectangular rooms as their individual view, shown separately instead of using the earlier layout.
const manualOverviewNote = '依目前尺寸分房顯示，房間相對位置待確認。';
function homeForOverview() {
  if (!detachedManualRooms()) return draft.homeModel;
  const spaces = overviewSpaces();
  if (spaces.length < 2) return null;
  return homeFromLegacy(spaces.map(space => ({...focusedRoomGeometry(space), id:space.id, name:space.name})),
    {columns:Math.ceil(Math.sqrt(spaces.length))});
}
function overviewRoomSize(home, space) {
  const size = focusedRoomGeometry(space);
  return detachedManualRooms() ? {...size, shape:roomGeometry(home, space.id).shape} : size;
}
/** A home of two or more rooms (corridors aside) with at least one of them designed here: a plan read whole and only one
 *  room designed still shows the whole layout, the other rooms as outlines that cannot be opened. */
const homePlanOnly = new Set();   // projectId: the whole-home 3D failed here (no WebGL, GPU lost): the plan stays
const homeOverviewAvailable = () => detachedManualRooms() ? overviewSpaces().length > 1
  : (draft.homeModel?.rooms ?? []).filter(room => room.type !== '走道').length > 1 && overviewSpaces().length > 0;
/* #235 對照原圖: on a home read from an uploaded plan, the drawing under the room view's 平面, what was read, and the
 * rooms where model and drawing disagree. The drawing stays on this device (read from its own media store). */
const sourceCompareOn = new Set();   // projectId
let sourceOpacity = 0.5;
let sourceImage = null;   // {mediaId, url} for the drawing shown, or {mediaId, note} when it cannot be shown
const sourceCompareAvailable = () => Boolean(draft.wholePlan?.mediaId && sourceImageFrame(draft.homeModel));
async function showSourceImage(image) {
  const {mediaId} = draft.wholePlan;
  if (sourceImage?.mediaId !== mediaId) {
    if (sourceImage?.url) URL.revokeObjectURL(sourceImage.url);
    sourceImage = {mediaId, pending:true};
    const record = await draftStore.readProjectMedia(mediaId, projectMediaScope(projects.get(projectId))).catch(() => null);
    if (sourceImage?.mediaId !== mediaId || !sourceImage.pending) return;   // another plan was asked for meanwhile
    sourceImage = !record?.blob ? {mediaId, note:'這台裝置沒有存原圖，請重新上傳平面圖。'}
      : !record.blob.type.startsWith('image/') ? {mediaId, note:'PDF 原圖不能疊在平面上，可在平面配置頁下載核對。'}
        : {mediaId, url:URL.createObjectURL(record.blob)};
  }
  if (draft.wholePlan?.mediaId !== mediaId) return;
  for (const shown of image.isConnected ? [image] : document.querySelectorAll('.plan-compare-image')) {
    if (sourceImage.url) shown.setAttribute('href', sourceImage.url);
    shown.closest('.focus-home-plan')?.toggleAttribute('data-source-loaded', Boolean(sourceImage.url));
  }
  const note = document.querySelector('.plan-compare-note');
  if (note && !sourceImage.pending) note.textContent = sourceImage.note ?? '';
}
const SOURCE_TAG = {plan:'圖上', owner:'你改的', estimate:'暫估'};
/** The 對照原圖 switch, and while it is on: the drawing's strength, what was read, and the rooms to check. */
function sourceComparePanel(comparing, onToggle) {
  const toggle = el('button', {type:'button', class:'plan-compare-toggle', 'aria-pressed':String(comparing), onclick:onToggle}, '對照原圖');
  if (!comparing) return el('div', {class:'plan-compare'}, toggle);
  const rooms = quickRooms(draft);
  const facts = planFacts(measuredHome(draft), rooms);
  const summary = readSummary(rooms, livePlanSize(draft, facts), facts.ping);
  const value = (text, source) => el('span', {class:'plan-compare-value', 'data-source':source}, text, el('small', {}, SOURCE_TAG[source]));
  const counts = summary.counts.map(({n, label}) => n + ' ' + label).join(' ')
    + (summary.baths ? '（主衛 ' + summary.baths.master + '、客衛 ' + summary.baths.guest + '）' : '');
  const countSource = summary.counts.some(count => count.source === 'owner') ? 'owner' : 'plan';
  const flags = planMismatches(draft.homeModel, rooms);
  const fix = flag => el('a', {class:'text-link', href:href('plan-check') + '&room=' + encodeURIComponent(flag.id), 'aria-label':'讀錯了？改' + flag.name,
    onclick:() => { planCheckAsked = null; }}, '讀錯了？點這裡改');
  const slider = el('input', {type:'range', min:'10', max:'90', step:'5', value:String(Math.round(sourceOpacity * 100)), 'aria-label':'原圖濃淡',
    oninput:() => {
      sourceOpacity = Number(slider.value) / 100;
      document.querySelectorAll('.plan-compare-image').forEach(image => image.setAttribute('opacity', sourceOpacity));
    }});
  // On a phone the plan starts below the card, however many rooms it flags.
  later(() => {
    const card = screen.querySelector('.plan-compare[data-open]'), board = card?.closest('.focused-result');
    if (board) board.style.setProperty('--compare-top', Math.ceil(card.getBoundingClientRect().bottom - board.getBoundingClientRect().top + 12) + 'px');
  });
  return el('section', {class:'plan-compare', 'data-open':'', 'aria-label':'對照原圖'}, toggle,
    el('label', {class:'plan-compare-opacity'}, el('span', {}, '原圖濃淡'), slider),
    el('small', {class:'plan-compare-note', role:'status'}, sourceImage?.note ?? ''),
    el('p', {class:'plan-compare-read'}, el('b', {}, '讀到：'), value(counts, countSource),
      summary.deed ? [value('權狀 ' + summary.deed.ping + ' 坪', summary.deed.source), value('室內 ' + summary.indoor.ping + ' 坪', summary.indoor.source)]
        : value('坪數待補', 'estimate')),
    flags.length
      ? el('ul', {class:'plan-compare-flags', 'aria-label':'和原圖對不上的房間'}, flags.map(flag => el('li', {'data-flag':flag.kind, 'data-room':flag.id},
        el('span', {}, el('b', {}, flag.name), flag.kind === 'missing' ? '圖上有，模型裡沒有'
          : (flag.from === 'owner' ? '你填約 ' : '圖上約 ') + flag.read + ' 坪，模型約 ' + flag.model + ' 坪'), fix(flag))))
      : el('small', {class:'plan-compare-ok'}, '每間大小都和原圖對得上。'));
}
/** #222: the room view's 平面 on a home of two or more rooms: the home's plan with this room marked. Another room opens
 *  in the same 平面 (onPick gets its index); 環繞 goes back to the 3D. */
function homeRoomPlan(current, onPick, compare = false) {
  const home = homeForOverview();
  const byId = new Map(overviewSpaces(home).map(space => [space.id, space]));
  const rooms = home.rooms.map(room => ({...room, name:byId.get(room.id)?.name || room.name}));
  const draw = floor => wholeHomePlan({...home, rooms}, current?.id, [], floor);
  const plan = svg(draw());
  // #235: the uploaded drawing lies over the floors and under the walls (the label layer is redrawn, this is not),
  // and the plan zooms in its own frame so a phone can pinch into a corner.
  const frame = compare && el('div', {class:'plan-compare-frame'}, plan);
  if (compare) {
    const box = sourceImageFrame(home);
    const image = document.createElementNS('http://www.w3.org/2000/svg', 'image');
    for (const [name, value] of Object.entries({class:'plan-compare-image', x:box.x, y:box.z, width:box.width, height:box.height,
      preserveAspectRatio:'none', opacity:sourceOpacity, 'pointer-events':'none'})) image.setAttribute(name, value);
    plan.insertBefore(image, plan.querySelector(':scope > g[pointer-events]'));
    showSourceImage(image);
  }
  const holder = el('div', {class:'focus-home-plan', 'data-room':current?.id ?? ''}, frame || plan,
    frame && planZoom(frame, plan, {key:['compare', projectId].join('|'), className:'plan-compare-zoom'}));
  readableLabels(plan, draw);
  pickableRooms(plan, holder, {onOpen:id => {
    const index = draft.spaces.findIndex(space => space.id === id);
    if (index >= 0 && id !== current?.id) onPick(index);
  }, describe:id => {
    const room = rooms.find(item => item.id === id);
    return byId.has(id) && room && id !== current?.id ? {name:byId.get(id).name, ping:roomPingOf(room.polygon)} : null;
  }});
  plan.setAttribute('aria-label', '整戶平面：' + (current?.name ?? '') + ' 已標出，點別間看它的平面');
  return holder;
}
function homeOverview({onPick, className = '', compact = false}) {
  const home = homeForOverview();
  const current = activeSpace();
  const spaces = overviewSpaces(home);
  const byId = new Map(spaces.map(space => [space.id, space]));
  const pick = id => {
    const index = draft.spaces.findIndex(space => space.id === id);
    if (index >= 0 && byId.has(id)) onPick(index);
  };
  const note = el('small', {class:'home-overview-note', role:'status'});
  const holder = el('div', {class:'whole-home-3d home-overview-3d', role:'group', 'aria-label':'整戶 3D：' + (current?.name ?? '') + ' 已標出'},
    compact && el('div', {class:'quick-overview-placeholder','aria-hidden':'true'}, svg(wholeHomePlan(home, null))),
    el('p', {role:'status', class:'muted'}, '正在打開整戶 3D…'));
  const onCover = saveHomeCover(projectId, holder);
  const toPlan = message => {
    // A late answer for a page that is gone leaves the shared scene alone (it may be the new page's).
    if (!holder.isConnected) return;
    homeScene?.dispose?.();
    homeScene = undefined;
    const rooms = home.rooms.map(room => ({...room, name:byId.get(room.id)?.name || room.name}));
    const plan = svg(wholeHomePlan({...home, rooms}, current?.id));
    holder.replaceChildren(plan);
    readableLabels(plan, floor => wholeHomePlan({...home, rooms}, current?.id, [], floor));
    pickableRooms(plan, holder, {onOpen:pick, bar:action, describe:id => {
      const room = rooms.find(item => item.id === id);
      return byId.has(id) && room ? {name:byId.get(id).name, ping:roomPingOf(room.polygon)} : null;
    }});
    holder.dataset.fallback = 'plan';
    note.textContent = message;
    if (hint) hint.textContent = '點一間看平面配置';
    homePlanOnly.add(projectId);
  };
  const hint = compact && el('small', {class:'quick-overview-hint'}, '點一間看設計・拖曳旋轉');
  // #181: a tap's 進入… button on the plan fallback, in a row of its own under the plan.
  const action = el('div', {class:'home-overview-action'});
  if (homePlanOnly.has(projectId)) queueMicrotask(() => toPlan('這個裝置目前無法打開 3D，先看整戶平面。'));
  else import('./fast-route/lib/home3d.js').then(module => {
    if (!holder.isConnected) return;
    holder.replaceChildren();
    homeScene = module.mountHome3D(holder, home, {selectedRoomId:current?.id, selectableRoomIds:[...byId.keys()],
      framePadding:compact ? 1.09 : undefined,
      frameControls:compact ? holder.closest('.focused-result')?.querySelectorAll(
        '.focus-scene-footer :is(.result-assessment-preview, .quick-quote-card, .quick-tune-card)') : undefined,
      onCover,
      lookForRoom:room => { const space = byId.get(room.id); return space ? homeRoomLook(draft, space) : null; },
      sizeForRoom:room => { const space = byId.get(room.id); return space ? overviewRoomSize(home, space) : null; },
      // The library materials the room's edits chose, the map the single-room 3D gets (setMaterials).
      materialsForRoom:room => { const space = byId.get(room.id); return space ? libraryMaterials(space) : null; },
      // home3d.js reports a tap on pointerup: open the room on that tap's click, so the redraw does not hand the click
      // to whatever lands under the finger (the editor's tool row, for one).
      onSelectRoom:id => {
        let done = false;
        const open = () => {
          if (done) return;
          done = true;
          holder.removeEventListener('click', open, true);
          if (holder.isConnected) pick(id);
        };
        holder.addEventListener('click', open, {capture:true, once:true});
        setTimeout(open, 400);
      },
      onContextLost:() => toPlan('整戶 3D 停止了（顯示卡資源不足），先看整戶平面。')});
    if (!homeScene) toPlan('這個裝置目前無法打開 3D，先看整戶平面。');
  }).catch(() => toPlan('整戶 3D 現在打不開，先看整戶平面。'));
  return el('div', {class:'home-overview ' + className},
    holder,
    action,
    hint,
    el('div', {class:'home-overview-rooms', role:'group', 'aria-label':'整戶的房間'},
      spaces.map(space => el('button', {type:'button', class:'pill-btn', 'data-home-room':space.id,
        'aria-pressed':String(space === current), onclick:() => pick(space.id)}, space.name))),
    detachedManualRooms() && el('small', {class:'home-overview-note'}, manualOverviewNote),
    note);
}
/** A room's floor area in 坪, to a tenth, for the plan's room label (#181). */
const roomPingOf = polygon => Math.round(Math.abs(signedArea(polygon)) / 3.3058 * 10) / 10;
function wholeLayoutPage(home) {
  const detached = detachedManualRooms();
  const selected = activeSpace();
  const byId = new Map(draft.spaces.map(space => [space.id, space]));
  const rooms = home.rooms.map(room => ({...room, name:byId.get(room.id)?.name || room.name}));
  const drawn = svg(wholeHomePlan({...home, rooms}, selected?.id));
  const armed = armedPlanRoom;
  armedPlanRoom = null;
  readableLabels(drawn, floor => wholeHomePlan({...home, rooms}, selected?.id, [], floor));
  const proposed = home.source.kind === 'brief';
  const roomLink = selected && room3DLink('看' + selected.name + ' 3D','button primary');
  const editLink = selected && draft.unlocked && link('編輯' + selected.name,'edit','button secondary');
  const choose = id => {
    const index = draft.spaces.findIndex(space => space.id === id);
    if (index < 0) return;
    putDraft('activeSpace', index);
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
  // #181: a room on the plan opens that room's 3D (the list below still only picks one).
  const openRoom = id => {
    const index = draft.spaces.findIndex(space => space.id === id);
    if (index < 0) return;
    putDraft('activeSpace', index);
    useSelectedSpace();
    saveProjects();
    location.hash = room3DHref();
  };
  // The zoom buttons and a tap's 進入… button sit in the row under the plan, beside the legend, so neither covers a room.
  const planFrame = el('div', {class:'plan-room-frame'}, drawn);
  const planFoot = el('div', {class:'whole-layout-foot'}, el('p', {class:'home-plan-legend'}, '深色線是牆，棕色線是通道，藍色線是窗。'),
    planZoom(planFrame, drawn, {key:['layout', projectId].join('|'), className:'layout-plan-zoom'}));
  // A tap picks the room the way the list does (the fill, the list and 看○○ 3D follow), and the new plan keeps it armed.
  const armRoom = id => { armedPlanRoom = id; choose(id); armedPlanRoom = null; };
  pickableRooms(drawn, planFrame, {onOpen:openRoom, onArm:armRoom, armed, bar:planFoot, describe:id => {
    const room = rooms.find(item => item.id === id);
    return room && room.type !== '走道' && byId.has(id) ? {name:byId.get(id).name, ping:roomPingOf(room.polygon)} : null;
  }});
  const area = home.rooms.reduce((sum, room) => sum + signedArea(room.polygon), 0);
  const confirmedArea = !detached && !proposed && home.scale.method !== 'estimated';
  const hasHallway = rooms.some(room => room.type === '走道');
  const designRooms = rooms.filter(room => room.type !== '走道' && byId.has(room.id));
  const partial = Boolean(draft.generated || draft.manualLayout === 'ready') && home.source.kind === 'plan'
    && rooms.some(room => room.type !== '走道' && !byId.has(room.id));
  const areaLabel = value => Math.round(value / 3.3058 * 10) / 10 + ' 坪（' + Math.round(value * 10) / 10 + ' ㎡）';
  const designArea = partial ? designRooms.reduce((sum, room) => sum + signedArea(room.polygon), 0) : area;
  const holder = wholeView === '3d' && el('div', {class:'whole-home-3d', role:'group', 'aria-label':'整戶 3D'},
    el('p', {role:'status', class:'muted'}, '正在打開整戶 3D…'));
  const onCover = holder ? saveHomeCover(projectId, holder) : undefined;
  const focusView = () => screen.querySelector('.whole-view-toggle [aria-pressed="true"]')?.focus({preventScroll:true});
  const backToPlan = message => {
    if (!holder?.isConnected) return;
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
      onCover,
      lookForRoom:room => { const space = byId.get(room.id); return space ? homeRoomLook(draft, space) : null; },
      // The same room layout the single-room views use, so each room shows the furniture that really fits.
      sizeForRoom:room => { const space = byId.get(room.id); return space ? overviewRoomSize(home, space) : null; },
      materialsForRoom:room => { const space = byId.get(room.id); return space ? libraryMaterials(space) : null; },
      onSelectRoom:id => choose(id),
      onContextLost:() => backToPlan('整戶 3D 停止了（顯示卡資源不足），先看平面；房間清單一樣可以選。')});
    if (!homeScene) backToPlan('這個裝置目前無法打開整戶 3D，仍可看平面與房間清單。');
  }).catch(() => backToPlan('整戶 3D 現在打不開，先看平面；也可以選房看那一間的 3D。'));
  const visual = el('div', {class:'focused-layout-drawing focus-flow-visual whole-layout-visual'}, holder || planFrame,
    !holder && planFoot);
  return focusedFlow('focused-layout-review whole-layout-review', 1, visual, [
    el('h1', {}, detached ? '各房間的尺寸示意' : partial ? '所選空間的平面配置' : '整戶的平面配置'),
    el('strong', {}, detached ? manualOverviewNote : draft.manualLayout === 'ready' ? '現有平面配置・請核對尺寸' : generatedHome() ? '依你的需求與' + designStylesOf(draft).map(item => DESIGN_STYLES[item.index][0]).join('＋') + '生成・尺寸是暫估的，可以改'
      : proposed ? '依你的需求繪製・位置待確認' : '依上傳圖面繪製・請核對位置'),
    !detached && generatedHome() && draft.generated?.notes?.length > 0 && el('ul', {class:'flow-notes', 'aria-label':'這版格局的安排'},
      draft.generated.notes.map(text => el('li', {}, text))),
    el('p', {}, partial ? '本次設計 ' + designRooms.length + ' 間' + (confirmedArea ? '，所選面積約 ' + areaLabel(designArea) : '') + '。其他空間供定位。'
      : designRooms.length + ' 間空間' + (confirmedArea ? '，' + (hasHallway ? '含已讀到的走道' : '已讀到的總面積') + '約 ' + areaLabel(area) + '。' : '。')),
    el('div', {class:'segmented whole-view-toggle', role:'group', 'aria-label':'整戶檢視'},
      [['plan', '平面'], ['3d', '整戶 3D']].map(([key, label]) => button(label, () => { wholeView = key; render(false); focusView(); }, wholeView === key, 'seg-btn'))),
    el('small', {class:'whole-view-note', role:'status'}),
    el('p', {}, wholeView === '3d' ? '在 3D 或下方點一間，再看那一間的設計。' : '點圖面上的房間，進入那一間的設計；也可以從下方選房。'),
    el('div', {class:'home-plan-rooms', role:'group', 'aria-label':'選擇房間'}, designRooms.map(room => el('button', {
        type:'button', 'data-pick-room':room.id, 'aria-pressed':String(room.id === selected?.id), onclick:() => choose(room.id),
      }, byId.get(room.id).name))),
    ...(!detached ? home.warnings.slice(0, 4).map(warning => el('small', {class:'muted'}, warning.message)) : []),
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
  const home = homeForOverview();
  if (home?.rooms.length > 1) return wholeLayoutPage(home);
  if (!detachedManualRooms() && !draft.wholePlan && isWholeHomeBrief(draft.idea)) return wholeBriefPrompt();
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
  putDraft('feelBase', style);
  if (draft.feel !== 'warm') putDraft('feel', 'this');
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
function openSpaceEditor(onApplied, {focus, sources = !designServiceOff} = {}) {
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
    // #235: a room flagged by 對照原圖 says which two sizes disagree; its walls come from the drawing, so the fix is the
    // room type here or a clearer drawing.
    planSize && planMismatches(state.homeModel, [space]).map(flag => flag.kind === 'area' && el('p', {class:'plan-check-mismatch', role:'note'},
      (flag.from === 'owner' ? '你填的大小約 ' : '圖上寫的大小約 ') + flag.read + ' 坪，照牆線量是 ' + flag.model + ' 坪。模型照牆線畫；若房型讀錯，在上面改房型；若牆線不對，請換一張較清楚的平面圖。')),
        row('天花板高度', sizes.h, el('span', {}, '公尺')),
        row('窗型', windowSelect),
        modeledSpace(selected, working) && el('small', {class:'muted'}, windowPlacementNote(selected)),
        sources && el('div', {class:'space-sources', role:'group', 'aria-label':'換照片或平面圖'},
          el('label', {class:'space-source'}, reader.input('換照片', 'image/jpeg,image/png,image/webp'), IC.camera(), el('strong', {}, '換照片')),
          el('label', {class:'space-source'}, reader.input('換平面圖', MEDIA.join(',')), IC.upload(), el('strong', {}, '換平面圖'), el('small', {}, '一間或整戶'))),
        sources && el('small', {id:'space-image-privacy', class:'muted'}, '選檔後會送至 AI 讀圖服務。'),
        sources && reader.feedback,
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
    el('small', {id:'space-image-privacy', class:'muted'}, designServiceOff ? '這個版本不讀照片或平面圖，請直接填尺寸。' : '選檔後會送至 AI 讀圖服務。'),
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
// 360° 環景 lives only in the address (&view=pano): the saved view stays 環繞, so reopening never lands in it.
let panoView = false;
let panoHintShown = false;
// Once a room's 3D has failed or lost its context, its 360° button is not offered again (key: project and room).
const panoUnavailable = new Set();
// Whether this device draws the 3D on a GPU: unknown until a room's 3D has drawn (or failed).
let panoDevice = null;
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
    putDraft('houseAge', value);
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

/* 12/08 D3 (N47_Quote, NM047_Quote): a quick result's 報價明細 is its own full screen. The left column (a phone's
   top card) is the total, its three parts and the ring; the right column (a phone's lower sheet) lists the items by
   kind, each kind folding open, every item with its tick. Amounts are the middle of each range, in 元. */
const BOARD_QUOTE_KINDS = [['地面', ['floor']], ['牆面與天花', ['wall']], ['木作櫃體', ['cabinet']],
  ['水電', ['light', 'water', 'fixture']], ['窗簾', ['curtain']], ['基礎工程', ['base']], ['家具家電', ['furniture', 'extra']]];
const BOARD_QUOTE_COLOURS = ['#1F1D1A', '#C9A77C', '#A8482F'];
// A board sheet takes the focus itself when it opens, so a tap open puts no ring on its first button (✕, 用 LINE 繼續);
// Tab from there still rings the next control, as :focus-visible does everywhere else. Opened from the keyboard, the
// sheet rings itself until the focus moves on. The last input decides, because WebKit counts a script focus after a
// tap as :focus-visible.
let boardSheetByKey = false;
addEventListener('keydown', () => { boardSheetByKey = true; }, true);
addEventListener('pointerdown', () => { boardSheetByKey = false; }, true);
function openBoardSheet(dialog, modal = true) {
  dialog.tabIndex = -1;
  dialog.toggleAttribute('data-key-open', boardSheetByKey);
  if (modal) dialog.showModal(); else dialog.show();
  dialog.focus({preventScroll:true});
  dialog.addEventListener('blur', () => dialog.removeAttribute('data-key-open'), {once:true});
}
function boardQuote(space, size, look, onQuoteChange, onPickRoom) {
  const excluded = draft.excludedQuoteKeys;
  const quoteKey = item => resultQuoteKey(space, item);
  const amountOf = ([low, high]) => Math.round((low + high) * 5000);
  const yuan = value => Math.round(value).toLocaleString('zh-TW');
  const wan = value => (value / 10000).toFixed(1);
  const quantity = item => {
    const area = item.basis?.match(/× ([\d.]+) 坪$/)?.[1];
    return Number(area) > 0 ? [Number(area), area + ' 坪'] : [1, '1 式'];
  };
  const kindOf = item => BOARD_QUOTE_KINDS.find(([, keys]) => keys.includes(item.key))?.[0] ?? '其他';
  const isFurniture = item => ['furniture', 'extra'].includes(item.key);
  let items = [];
  const openKinds = new Set();
  const guessedSize = ['w', 'd'].some(field => sizeSource(space, field) === 'estimate');
  const sheet = el('dialog', {class:'board-quote-page', 'aria-labelledby':'board-quote-title'});
  const close = () => sheet.close();
  const ring = () => el('span', {class:'bq-ring', 'aria-hidden':'true'}, el('span', {}));
  const rings = [ring(), ring()];
  const total = el('output', {'aria-label':'報價合計'});
  const range = el('span', {class:'bq-range', role:'status'});
  const parts = BOARD_QUOTE_COLOURS.map(() => el('b', {}));
  const shares = BOARD_QUOTE_COLOURS.map(() => el('b', {}));
  const list = el('div', {class:'bq-rows'});
  const included = rows => rows.filter(item => !excluded.has(quoteKey(item)));
  const sum = rows => rows.reduce((value, item) => value + amountOf(item.values), 0);
  const updateTotals = () => {
    const active = included(items);
    const amount = sum(active);
    const build = sum(active.filter(item => !isFurniture(item)));
    const furniture = sum(active.filter(isFurniture));
    total.textContent = wan(amount);
    // A room on guessed sizes says so next to its range, as the older quote sheet did.
    range.textContent = '合計・範圍 ' + price(sumCosts(active).map(value => Math.round(value))) + (guessedSize ? '・尺寸是暫估的' : '');
    // 設計費 has no unit price yet: it says so instead of a number, and takes no share of the ring.
    [build, null, furniture].forEach((value, index) => parts[index].replaceChildren(...value === null ? ['待確認']
      : [wan(value), el('span', {}, ' 萬')]));
    const percent = value => amount ? Math.round(value / amount * 100) : 0;
    shares[0].textContent = percent(build) + '%';
    shares[1].textContent = '待確認';
    shares[2].textContent = (amount ? 100 - percent(build) : 0) + '%';
    const cut = percent(build);
    rings.forEach(node => node.style.setProperty('--bq-ring', `conic-gradient(#1F1D1A 0 ${cut}%, #A8482F ${cut}% 100%)`));
  };
  const drawRows = () => {
    list.replaceChildren(...BOARD_QUOTE_KINDS.map(([name]) => name).concat('其他').flatMap(name => {
      const rows = items.filter(item => kindOf(item) === name);
      if (!rows.length) return [];
      const open = openKinds.has(name);
      const head = el('button', {type:'button', class:'bq-kind', 'aria-expanded':String(open), onclick:() => {
        if (open) openKinds.delete(name); else openKinds.add(name);
        drawRows();
        list.querySelector(`.bq-kind[data-kind="${name}"]`)?.focus({preventScroll:true});
      }, 'data-kind':name},
      el('b', {}, name), el('span', {}, rows.length + ' 項'), el('b', {class:'bq-kind-total'}, yuan(sum(included(rows)))),
      el('span', {class:'bq-chevron', 'aria-hidden':'true'}, ic('<path d="m9 6 6 6-6 6"/>', 16)));
      return open ? [head, el('div', {class:'bq-items'},
        el('div', {class:'bq-item bq-item-head', 'aria-hidden':'true'}, el('span'), el('span', {}, '施工項目'),
          el('span', {}, '數量'), el('span', {class:'bq-unit'}, '單價'), el('span', {}, '小計')),
        rows.map(item => {
          const [count, label] = quantity(item);
          const on = !excluded.has(quoteKey(item));
          return el('label', {class:'bq-item', 'data-off':on ? null : ''},
            el('input', {type:'checkbox', checked:on, onchange:event => {
              const key = quoteKey(item);
              if (event.target.checked) excluded.delete(key); else excluded.add(key);
              event.target.closest('.bq-item').toggleAttribute('data-off', !event.target.checked);
              head.querySelector('.bq-kind-total').textContent = yuan(sum(included(rows)));
              updateTotals();
              onQuoteChange();
              saveProjects();
            }}),
            el('span', {}, item.name), el('span', {}, label),
            el('span', {class:'bq-unit'}, yuan(amountOf(item.values) / count)), el('b', {}, yuan(amountOf(item.values))));
        }))] : [head];
    }));
  };
  const load = () => {
    items = focusedRoomCosts(space, size, look);
    if (!openKinds.size && items.length) openKinds.add(kindOf(items[0]));
    drawRows();
    updateTotals();
  };
  const ages = ['新成屋', '中古屋'].map((value, index) => el('button', {type:'button',
    'aria-pressed':String(value === houseAge()), onclick:() => {
      putDraft('houseAge', value);
      ages.forEach((choice, i) => choice.setAttribute('aria-pressed', String(i === index)));
      load();
      onQuoteChange();
      saveProjects();
    }}, index ? '中古屋翻新' : value));
  load();
  const ping = floorAreaPing(size);
  // Sizes that are still guesses are said as 暫估, never as the user's own.
  const basis = size.shape && !size.shape.legacy ? (guessedSize ? '暫估的面積約 ' : '圖面面積約 ') + ping + ' 坪'
    : (guessedSize ? '暫估的 ' : '你的 ') + size.w + ' × ' + size.d + ' 公尺（約 ' + ping + ' 坪）';
  const description = '照' + basis + '、' + shownStyleName(space) + '估的';
  const download = () => {
    const rows = included(items);
    const columns = ['項目', '數量', '單價（元）', '小計（元）'];
    const csv = [[space.name, description, houseAge(), '示範資料・實際以現場丈量為準'], columns,
      ...rows.map(item => [item.name, quantity(item)[1], yuan(amountOf(item.values) / quantity(item)[0]), yuan(amountOf(item.values))]),
      ['設計費', '', '', '待確認'], ['合計', '', '', yuan(sum(rows))]]
      .map(row => row.map(value => '"' + String(value).replaceAll('"', '""') + '"').join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['﻿', csv], {type:'text/csv;charset=utf-8'}));
    el('a', {href:url, download:'初步報價單.csv'}).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const named = draft.spaces.filter(item => item.name);
  const roomPicker = el('details', {class:'bq-room'},
    el('summary', {}, '只看' + space.name + ' ▾'),
    el('div', {}, draft.spaces.map((item, index) => item.name && el('button', {type:'button',
      'aria-pressed':String(item === space), onclick:() => { roomPicker.open = false; if (item !== space) onPickRoom(index); }}, item.name))));
  if (named.length < 2) roomPicker.querySelector('div').hidden = true;
  const subscribe = (text, className) => el('a', {href:href('pricing') + '&feature=quote', class:className}, IC.lock(16), text);
  const empty = !items.length;
  sheet.append(el('div', {class:'bq'},
    el('section', {class:'bq-summary'},
      el('div', {class:'bq-head'},
        el('button', {type:'button', class:'bq-back', onclick:close}, '‹ 回 3D'),
        el('button', {type:'button', class:'bq-back-phone', 'aria-label':'返回', onclick:close}, '‹'),
        el('div', {class:'bq-title'}, el('h1', {id:'board-quote-title'}, space.name + '的報價明細'),
          el('span', {class:'bq-basis'}, description))),
      empty ? el('p', {class:'bq-empty'}, '這個空間的工項與報價待補。') : el('div', {class:'bq-card'},
        el('div', {class:'bq-age-row'}, el('div', {class:'bq-ages', role:'group', 'aria-label':'屋況'}, ages),
          el('span', {class:'bq-ping'}, '約 ' + ping + ' 坪')),
        el('div', {class:'bq-total'}, el('span', {class:'bq-ring-phone'}, rings[0]),
          el('div', {class:'bq-total-text'}, el('div', {class:'bq-number'}, total, el('b', {}, '萬')), range)),
        el('div', {class:'bq-parts'}, ['工程費用', '設計費用', '家具家電'].flatMap((label, index) => [index ? el('span', {class:'bq-plus'}, '＋') : null,
          el('div', {}, el('span', {}, el('i', {style:'background:' + BOARD_QUOTE_COLOURS[index]}), label), parts[index])])),
        el('div', {class:'bq-share'}, rings[1], el('div', {}, ['工程', '設計', '家具家電'].map((label, index) =>
          el('span', {}, el('i', {style:'background:' + BOARD_QUOTE_COLOURS[index]}), label, shares[index])))),
        el('span', {class:'bq-note'}, '單價為參考行情。這是初步報價，正式報價以現場丈量為準。'))),
    !empty && el('section', {class:'bq-list'},
      el('div', {class:'bq-list-head'}, el('b', {}, '完整報價單'), roomPicker),
      el('div', {class:'bq-scroll'}, list, el('span', {class:'bq-tip'}, '勾掉不要的項目，合計會馬上更新。')),
      el('footer', {},
        el('button', {type:'button', class:'bq-download', onclick:download}, '下載報價單'),
        subscribe('換材質看價差、整戶一起算', 'bq-subscribe'),
        subscribe('換材質看價差（訂閱）', 'bq-subscribe-phone')))));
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
  const styleId = shownStyleName(space, {applied:true});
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
// 12/08 D3: picking another room on a quick result's 報價明細 redraws the result and opens that room's 報價明細 again.
let boardQuoteAgain = false;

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

/** The second bedroom 想更像你 asks about, if the home has one (the dialog then asks three questions, else two). */
function tuneSecondRoom(state) {
  const beds = state.spaces.filter(room => room.kind === '臥室' || /次臥/.test(room.name));
  return state.spaces.find(room => room.id === state.answers?.secondRoomId) ?? beds.find(room => /次臥/.test(room.name)) ?? beds[1];
}
function quickDesignTune(state) {
  const initial = {...state.answers, musts:state.answers?.musts ?? []};
  const secondRoom = tuneSecondRoom(state);
  const answers = {...initial, musts:[...(initial.musts ?? [])]};
  const choice = (label, field, values) => el('fieldset', {class:'quick-tune-field'}, el('legend', {}, label),
    el('div', {class:'segmented'}, values.map(value => button(value, event => {
      const selected = field === 'musts' ? !answers.musts.includes(value) : answers[field] !== value;
      if (field === 'musts') answers.musts = selected ? [...answers.musts, value] : answers.musts.filter(item => item !== value);
      else answers[field] = selected ? value : undefined;
      for (const item of event.currentTarget.parentElement.children) {
        item.setAttribute('aria-pressed', String(field === 'musts' ? answers.musts.includes(item.textContent) : answers[field] === item.textContent));
      }
      apply.disabled = canonicalJson(initial) === canonicalJson(answers);
    }, field === 'musts' ? answers.musts.includes(value) : answers[field] === value, 'seg-btn'))));
  const apply = el('button', {type:'submit', class:'button primary', disabled:''}, '照這樣重排');
  const dialog = el('dialog', {class:'quick-tune-dialog','aria-labelledby':'quick-tune-title'},
    el('form', {onsubmit:event => {
      event.preventDefault();
      if (apply.disabled || state !== draft) return;
      state.answers = answers;
      if (secondRoom && answers.secondRoom !== initial.secondRoom) {
        answers.secondRoomId = secondRoom.id;
        secondRoom.use = answers.secondRoom === '先不決定' ? undefined : answers.secondRoom;
        secondRoom.kind = secondRoom.use === '書房' ? '書房' : '臥室';
      }
      dialog.close();
      startConfirmedDesign(state);
    }},
      el('header', {}, el('h2', {id:'quick-tune-title'}, '想更像你？'),
        el('button', {type:'button', class:'pill-btn','aria-label':'關閉',onclick:() => dialog.close()}, '×')),
      el('p', {}, '可以只答你在意的問題。關掉會保留目前的設計。'),
      choice('住幾個人？','household',['1 人','2 人','2 大 1 小','2 大 2 小','有長輩']),
      secondRoom && choice('次臥要做什麼？','secondRoom',['小孩房','書房','客房','先不決定']),
      choice('一定要有（可複選）','musts',['在家工作','大餐桌','很多收納','養寵物']), apply));
  return dialog;
}

function focusedResultPage() {
  if (!draft.spaces.some(space => space.name)) return focusedSpacePage();
  if (!draft.spaces[draft.activeSpace]?.name) putDraft('activeSpace', draft.spaces.findIndex(space => space.name));
  const space = draft.spaces[draft.activeSpace];
  let size = referenceRoom();
  let look = roomLook();
  let previewDesign;
  let previewPainted = false;
  // #112 整戶: the whole home with this room marked (only for a home of two or more rooms).
  if (draft.sceneMode === 'home' && !homeOverviewAvailable()) putDraft('sceneMode', 'orbit');
  const panoKey = projectId + '|' + (space.id ?? draft.activeSpace);
  const pano = panoView && draft.sceneMode === 'orbit' && !panoUnavailable.has(panoKey);
  const mode = pano ? 'pano' : draft.sceneMode;
  const wholeHome = mode === 'home';
  const quickResult = draft.quickDesign === true;
  const combinedReport = quickResult || (new URLSearchParams(location.search).get('flow') !== 'classic' &&
    Boolean(generativeFlow() || draft.generated || generatedHome()));
  // 12/08 D1, D2, D4, D5 (N4_Result, N43_Info, N44_Save, N41_Walk and the phone NM05, NM053, NM044, NM051): a quick
  // result's room is drawn to the boards. 360° (環景) keeps its own controls.
  const board = quickResult && !wholeHome && !pano;
  // #222: on the boards, a home's 平面 is the whole plan with this room marked, not the room alone.
  const homePlanReady = board && homeOverviewAvailable() && overviewSpaces(homeForOverview()).some(item => item.id === space.id);
  const homePlan = homePlanReady && mode === 'plan';
  // #235: 對照原圖 only on a home read from an uploaded drawing; turning it on shows the 平面.
  const compareOffered = homePlanReady && (mode === 'plan' || mode === 'orbit') && !pano && sourceCompareAvailable();
  const comparing = homePlan && compareOffered && sourceCompareOn.has(projectId);
  let map;
  let onPose;
  if (mode === 'walk') {
    const {markup, project:[cx,cz,scale]} = roomNavigationPlan(size, look);
    map = svg(markup);
    const marker = map.querySelector('[data-viewpoint]');
    onPose = (x,z,angle) => marker.setAttribute('transform',
      `translate(${cx + x * scale} ${cz + z * scale}) rotate(${angle})`);
  }
  const plan = el('img', {class:'focus-scene-plan',
    alt:quickResult ? space.name + '・約 ' + floorAreaPing(size) + ' 坪' : space.name + '平面配置・' + dimensionLabel(size)});
  const drawPlan = readablePlan(plan, floor => roomReferencePlan(size, look, false, true, null, [], floor));
  // 整戶 takes the plan view's place on the page; a room picked there opens in 環繞, the room's own 3D.
  const stage = wholeHome ? el('div', {class:'focus-scene-stage result-home-stage', 'data-mode':'plan', 'data-light':draft.daylight},
    homeOverview({className:'result-home', compact:quickResult, onPick:index => {
      putDraft('activeSpace', index);
      useSelectedSpace();
      switchMode('orbit');
    }}))
    : el('div', {class:'focus-scene-stage', 'data-mode':pano ? 'walk' : mode, 'data-light':draft.daylight},
      homePlan ? homeRoomPlan(space, index => { putDraft('activeSpace', index); useSelectedSpace(); render(false); }, comparing) : plan);
  // #178: the room's 平面 zooms and pans in its frame (the board keeps its controls with its other tools).
  const planControls = mode === 'plan' && !wholeHome && !pano && !homePlan
    && planZoom(stage, plan, {key:['result', projectId, space?.id ?? draft.activeSpace ?? '-'].join('|'), className:board ? 'board-plan-zoom' : 'focus-plan-zoom'});
  if (planControls && !board) stage.append(planControls);
  // 環景's direction and width, readable on the stage (the end-to-end test turns it a full circle).
  if (pano) onPose = (x, z, angle, {yaw, width, widest, aim}) => Object.assign(stage.dataset, {panoYaw:yaw.toFixed(4), panoWidth:width.toFixed(1), panoWidest:widest.toFixed(1), panoX:x.toFixed(2), panoZ:z.toFixed(2),
    ...(aim ? {panoHero:aim.kind, panoHeroYaw:aim.yaw.toFixed(4)} : {})});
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
  const onCover = mode === 'orbit' ? saveHomeCover(projectId, stage) : undefined;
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
        dropPano();
        // 環景 that fails goes back to the room's 3D view, which shows the plan if the 3D cannot come back.
        if (pano) { closePano(); return; }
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
        {mode,time:draft.daylight,lightsOn:draft.lightsOn,onPose,fullViewport:true,quickStart:designSessions.has(space),
          onExit:pano ? closePano : undefined});
      scene = sceneApi;
      if (onCover) sceneApi.requestCover?.(onCover);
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
        syncProposal();
        focusBeforeLoss = undefined;
        observer.disconnect();
        // A software renderer draws the room but too slowly to turn it: 360° is not offered on this device. Drawn on a
        // real GPU, the button is offered in every room view from now on.
        if (sceneApi?.software) { panoDevice = false; dropPano(); if (pano) { closePano(); return; } }
        else if (panoDevice == null) { panoDevice = true; if (!pano) offerPano(); }
        // In 環景 the keys turn and zoom at once: the canvas takes focus as soon as it has drawn. How far its first view
        // reaches is on the stage for the tests (it must open into the room, not at a curtain).
        if (pano && !status.contains(document.activeElement)) stage.querySelector('canvas')?.focus({preventScroll:true});
        if (pano) stage.dataset.panoSight = String(sceneApi?.centreDistance?.()?.toFixed(2) ?? '');
        // 環繞 opens on the whole room from outside and above, at every size; where it started is on the stage for the tests.
        if (mode === 'orbit') {
          const place = sceneApi?.cameraPlace?.();
          if (place) stage.dataset.orbitStart = place.outside && place.above ? 'outside-above' : place.outside ? 'outside' : place.above ? 'above' : 'inside';
        }
      };
      const observer = new MutationObserver(showWhenReady);
      observer.observe(stage, {attributes:true,attributeFilter:['data-ready']});
      showWhenReady();
    } catch {
      if (!stage.isConnected || generation !== current) return;
      // No renderer could be made: this device has no WebGL.
      panoDevice = false;
      dropPano();
      if (pano) { closePano(); return; }
      showFallback();
    }
  };
  if (mode !== 'plan' && !wholeHome) {
    stage.append(status);
    queueMicrotask(mount);
  }

  // 360° 環景 is the last button of the room's view toolbar (環繞／平面／走進去); it covers neither the model nor a card.
  // It joins the toolbar once a 3D has drawn on this device's GPU, and from then on is in every room view, so the
  // toolbar does not move between views. When a room's 3D fails or loses its context the button leaves that room; on a
  // device without WebGL, or drawing in software, it is never shown.
  function panoButton() {
    if (wholeHome || !panoDevice || panoUnavailable.has(panoKey)) return null;
    // On the boards' room view 360° is the last control of the bottom bar (the Owner's one extra), in walk not at all.
    if (board && mode !== 'orbit') return null;
    return el('button', {type:'button', class:board ? 'focus-pano-open board-tool' : 'focus-pano-open', 'aria-pressed':String(pano), 'aria-label':'360° 環景',
      'data-focus-key':'pano-open', onclick:() => pano ? closePano() : openPano()},
    ic('<circle cx="12" cy="12" r="9"/><path d="M3 12c0 2 4 3.5 9 3.5s9-1.5 9-3.5M12 3c-2 2.4-3 5.4-3 9s1 6.6 3 9"/>', 16), '360°');
  }
  function dropPano() {
    panoUnavailable.add(panoKey);
    const button = stage.closest('.focused-result')?.querySelector('.focus-pano-open');
    if (button?.contains(document.activeElement)) (button.closest('.focus-modes') ?? button.closest('.focused-result')?.querySelector('.board-modes'))?.querySelector('button[aria-pressed="true"]')?.focus({preventScroll:true});
    button?.remove();
  }
  // The first time a 3D draws on the GPU: the button joins this page's toolbar without a redraw.
  function offerPano() {
    const modesBar = board ? timeBar : stage.closest('.focused-result')?.querySelector('.focus-modes[aria-label="房間檢視"]');
    const button = panoButton();
    if (modesBar && button && !modesBar.querySelector('.focus-pano-open')) modesBar.append(button);
  }
  function openPano() {
    putDraft('sceneMode', 'orbit');
    window.history.replaceState(window.history.state, '', href('result') + '&view=pano');
    render(false);
  }
  function closePano() {
    window.history.replaceState(window.history.state, '', href('result') + '&view=orbit');
    render(false);
    const back = screen.querySelector('.focus-pano-open') ?? screen.querySelector(':is(.focus-modes,.board-modes) button[aria-pressed="true"]');
    back?.focus({preventScroll:true});
    // A toolbar that scrolls sideways on a narrow phone brings the button into view.
    back?.scrollIntoView({block:'nearest', inline:'nearest'});
  }
  const walking = mode === 'walk' || pano;
  const timeBar = el('div', {class:board ? 'board-time' : 'focus-time','aria-label':'光影',role:'group'});
  const timeOfDay = el('input', {type:'range',min:0,max:3,step:1,value:LIGHT_TIMES.findIndex(([key]) => key === draft.daylight),
    'aria-label':board && mode === 'orbit' ? '時間' : '光影時間','aria-valuetext':LIGHT_TIMES.find(([key]) => key === draft.daylight)[1],
    oninput:event => selectTime(Number(event.target.value))});
  const selectTime = index => {
    const [key,label] = LIGHT_TIMES[index];
    putDraft('daylight', key);
    timeOfDay.value = index;
    timeOfDay.setAttribute('aria-valuetext', label);
    timeTicks.forEach((tick, position) => tick.toggleAttribute('data-current', index === position));
    stage.dataset.light = key;
    sceneApi?.setLighting(key, draft.lightsOn);
  };
  // On the boards a label under the slider is also a place to press (the slider itself keeps the keyboard).
  const timeTicks = LIGHT_TIMES.map(([,label], index) =>
    el('span', {'data-current':label === timeOfDay.getAttribute('aria-valuetext'), onclick:board ? () => selectTime(index) : null}, label));
  // The boards' lamp says 燈關／燈開 in the room view and is a round 燈 button in walk.
  const lampLabel = board && mode === 'orbit' && document.createTextNode(draft.lightsOn ? '燈開' : '燈關');
  const lamp = el('button', {type:'button', class:board ? 'board-lamp board-tool' : 'focus-lamp',
    'aria-label':lampLabel ? null : board ? '燈' : '室內燈光', 'aria-pressed':String(draft.lightsOn),
    onclick:event => {
      putDraft('lightsOn', !draft.lightsOn);
      event.currentTarget.setAttribute('aria-pressed', String(draft.lightsOn));
      if (lampLabel) lampLabel.textContent = draft.lightsOn ? '燈開' : '燈關';
      sceneApi?.setLighting(draft.daylight, draft.lightsOn);
    }}, ic('<path d="M9 18h6m-5 3h4m-5-6v-1a6 6 0 1 1 6 0v1"/>', board ? 18 : undefined), lampLabel);
  timeBar.append(...[lampLabel && el('span', {class:'board-sun', 'aria-hidden':'true'},
    ic('<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', 18)),
  el('div', {class:board ? 'board-slider' : 'walk-time'}, timeOfDay, el('div', {class:'walk-time-ticks','aria-hidden':'true'}, timeTicks)),
  lampLabel && el('span', {class:'board-divider', 'aria-hidden':'true'}), lamp,
  // Once a 3D has drawn on this device, every later room view's bar has 360° from the start (offerPano adds the first).
  board && panoButton()].filter(Boolean));

  const showHint = board ? false : pano ? !panoHintShown : walking ? !walkthroughHintShown : mode === 'orbit' && !orbitHintShown;
  // Touch words wherever fingers are likely (as the editor's hint): a phone has no wheel, it pinches.
  const touchWords = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 || matchMedia('(max-width:720px)').matches;
  const help = showHint && el('p', {class:'focus-walk-help',hidden:true},
    pano ? (touchWords ? '拖曳環視・雙指縮放' : '拖曳環視・滾輪縮放')
    : walking ? (matchMedia('(max-width: 720px)').matches ? '拖曳看四周・點地板或用搖桿移動'
      : '拖曳看四周・點地板走過去・WASD 也可以') : touchWords ? '拖曳旋轉・雙指縮放' : '拖曳旋轉・滾輪縮放');
  // The boards keep their hint on screen (a desktop's; a phone shows none).
  const boardHint = board && mode !== 'plan' && el('span', {class:'board-hint'}, mode === 'walk' ? '拖曳看四周・點地板走過去・WASD 也可以'
    : touchWords ? '拖曳旋轉・雙指縮放' : '拖曳旋轉・滾輪縮放');
  if (help) {
    const ready = new MutationObserver(() => {
      if (!stage.dataset.ready && stage.isConnected) return;
      ready.disconnect();
      if (!stage.isConnected) return;
      if (pano) panoHintShown = true;
      else if (walking) walkthroughHintShown = true;
      else orbitHintShown = true;
      if (stick) stick.dataset.ready = '';
      help.hidden = false;
      setTimeout(() => { help.hidden = true; }, 4000);
    });
    ready.observe(status, {attributes:true,attributeFilter:['hidden']});
  }
  // The board's stick (NM051_Walk) is a touch shortcut with no name; keyboards move with the arrow keys on the scene.
  const stick = mode === 'walk' && el(board ? 'div' : 'button', board ? {class:'board-stick','aria-hidden':'true'}
    : {type:'button',class:'focus-walk','aria-label':'移動搖桿'},
    el('span', {class:board ? 'board-stick-knob' : 'focus-walk-knob','aria-hidden':'true'}));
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
      putDraft('zoomIndex', result.index);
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
  const quickEstimate = () => wholeHome ? estimateRange(projectCostItems()) : estimate();
  const quickTotal = quickResult && !walking && el('strong', {}, quickEstimate());
  const quoteHost = el('div', {class:'result-quote-host'});
  const openQuote = () => {
    if (board) {
      const page = boardQuote(space, size, look, syncCosts, index => {
        putDraft('activeSpace', index);
        useSelectedSpace();
        boardQuoteAgain = true;
        render(false);
      });
      page.addEventListener('close', () => {
        if (quoteCorner.isConnected) quoteCorner.focus({preventScroll:true});
      });
      quoteHost.replaceChildren(page);
      openBoardSheet(page);
      return;
    }
    const assessment = combinedReport && assessmentSummary();
    const sheet = resultQuote(space, size, look, syncCosts, assessment);
    if (combinedReport) sheet.addEventListener('close', () => {
      if (reportButton?.isConnected) reportButton.focus({preventScroll:true});
    });
    quoteHost.replaceChildren(sheet);
    sheet.showModal();
  };
  const reportButton = combinedReport && !walking && !board && el('button', {
    type:'button', class:'button secondary focus-report-button', 'aria-haspopup':'dialog', onclick:openQuote,
  }, quickResult && !draft.unlocked ? '看報價明細' : '報價與重點', IC.arrow());
  // Kept until a drawn page really opens it (the result may be drawn twice on arrival).
  if (quoteOnArrival && !walking && (!quickResult || draft.unlocked && !wholeHome) && (canEstimate || combinedReport)) queueMicrotask(() => {
    if (!quoteOnArrival || !quoteHost.isConnected) return;
    quoteOnArrival = false;
    openQuote();
  });
  else quoteOnArrival = false;
  if (boardQuoteAgain) {
    boardQuoteAgain = false;
    if (board) queueMicrotask(() => { if (quoteHost.isConnected) openQuote(); });
  }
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
    drawPlan();
    if (mode === 'orbit') sceneApi?.update(look, size, onFrame);
  };
  const syncCosts = () => {
    deskQuoteHint.hidden = !space.aiProposal?.desk || space.aiProposal.desk === 'none' || !hasDesk(size);
    if (quickTotal) quickTotal.textContent = quickEstimate();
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
  const detail = !quickResult && !combinedReport && !walking && el('details', {class:'focus-result-info'},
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
  const [assessHeadline, assessBody] = !quickResult && !walking && !combinedReport ? assessmentParts() : [];
  let visibleChecks = !walking && combinedReport && !board ? visibleAssessment() : null;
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
    if (board) syncBoardChecks();
    if (visibleChecks?.isConnected) {
      const updated = visibleAssessment();
      visibleChecks.replaceWith(updated);
      visibleChecks = updated;
    }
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
      item.name && button(item.name, refresh(() => { putDraft('activeSpace', index); useSelectedSpace(); }), index === draft.activeSpace))));
  const resultLooks = quickResult ? BASE_DESIGN_STYLES.map(([name]) => name) : looks;
  const resultStyle = quickResult ? mainStyle(draft) : draft.style;
  const canTune = quickResult && wholeHome && draft.manualLayout !== 'ready';
  const openTune = trigger => {
    styleMenu.open = false;
    const dialog = quickDesignTune(draft);
    dialog.addEventListener('close', () => {
      dialog.remove();
      if (trigger?.isConnected) trigger.focus({preventScroll:true});
    }, {once:true});
    resultView.append(dialog);
    dialog.showModal();
  };
  const styleMenu = el('details', {class:'focus-style'},
    el('summary', {'aria-label':'變更風格'}, quickResult && wholeHome ? el('span', {}, DESIGN_STYLES[resultStyle][0]) : el('h1', {}, space.name + '・' + shownStyleName(space)), ic('<path d="m7 10 5 5 5-5"/>', 16)),
    el('div', {},
      resultLooks.map((label, index) => button(label, chooseStyle(index, undefined, 'pendingResultStyle'), index === resultStyle, 'button secondary')),
      quickResult && el('details', {class:'focus-original-styles', open:styleCase(resultStyle) ? '' : null},
        el('summary', {}, '原創風格'),
        STYLE_CASES.map(({name,index}) => button(name, chooseStyle(index, undefined, 'pendingResultStyle'), index === resultStyle, 'button secondary')),
        el('a', {class:'button secondary', href:href('browse') + '&from=result&view=' + mode}, '逛原創案例')),
      canTune && button('調整空間需求', () => openTune(styleMenu.querySelector('summary')), null, 'button secondary')));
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
    ...(homeOverviewAvailable() ? [['home','整戶','<path d="M3 11 12 4l9 7v9H3zM9 20v-6h6v6M3 14h6m6 0h6"/>']] : []),
  ];
  const switchMode = key => {
    if (draft.sceneMode === key && !pano) return;
    putDraft('sceneMode', key);
    if (quickResult || pano) window.history.replaceState(window.history.state, '', href('result') + '&view=' + key);
    render(false);
    screen.querySelector(':is(.focus-modes,.board-modes) button[aria-pressed="true"]')?.focus({preventScroll:true});
  };

  // zoomButtons stays [放大, 縮小] for syncZoom; on screen the group reads − 100% +, the editor's order.
  const zoomControls = mode === 'orbit' && !board && el('div', {class:'focus-zoom', role:'group', 'aria-label':'3D 縮放'},
    ...[1,-1].map((change, index) => {
      const control = el('button', {type:'button', disabled:'', 'aria-label':index ? '縮小 3D' : '放大 3D', onclick:() => zoom(change)}, index ? '−' : '+');
      zoomButtons.push(control);
      return control;
    }).reverse().flatMap((control, index) => index ? [zoomLevel, control] : control));
  // A quick result's 編輯空間 carries a pen that a phone room view shows instead of the words (its top row is full).
  const action = draft.unlocked ? quickResult
      ? el('a', {href:href('edit'), class:'button primary quick-result-edit', 'aria-label':'編輯空間'},
        IC.pen(), el('span', {class:'quick-edit-label'}, '編輯空間'))
      : link('編輯空間', 'edit', 'button primary')
    : link('解鎖完整設計', quickResult ? 'pricing' : 'unlock',
      quickResult ? 'button primary quick-result-upgrade' : 'button primary');
  const saveStatus = el('span', {class:'sr-only',role:'status'});
  const project = projects.get(projectId);
  // #88: once saved, the same place says so and leads straight to 我的家, where the work is listed.
  const savedLink = el('a', {href:'#homes', class:'button secondary result-saved',
    onclick:() => { homeFilter = '全部'; }}, '已存到我的家',
    el('span', {'aria-hidden':'true'}, ' ›'));
  const isSaved = () => project.draft.resultSaved && !project.waitingCopy &&
    !savingResults.has(project) && !draftStore.isOpen(project.lastOp);
  const saveButton = button('存下來', () => {
    if (savingResults.has(project)) return;
    const alreadySignedIn = combinedReport ? project.claimed : [...projects.values()].some(project => project.draft.signedIn);
    if (alreadySignedIn) saveDesign();
    else openLogin();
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
    saveStatus.textContent = '正在存到「我的家」…';
    loginNote.hidden = false;
    loginNote.removeAttribute('role');
    loginNote.textContent = '正在存到「我的家」…';
    const stored = await persistResultSave(project, {deviceOnly:combinedReport}).finally(() => savingResults.delete(project));
    refreshResultSaveControl?.();
    if (!stored) {
      saveStatus.textContent = loginNote.textContent = '現在存不進這台裝置，還沒有存到「我的家」。請再按一次。';
      loginNote.setAttribute('role', 'alert');
      if (login.isConnected && !login.open) openLogin();
      return;
    }
    loginNote.hidden = true;
    saveStatus.textContent = '已存到「我的家」';
    if (login.open) login.close();
    if (savedLink.isConnected) savedLink.focus({preventScroll:true});
  };
  const loginNote = el('p', {class:'result-save-note', hidden:''});
  const login = quickResult ? boardLogin() : el('dialog', {class:'result-save-dialog','aria-labelledby':'result-save-title'},
    el('h2', {id:'result-save-title'}, '存下來'),
    combinedReport
      ? el('p', {}, '設計會放在這台裝置的「我的家」' + (project.claimed
        ? '。' : '，最後一次使用後保留 ' + KEEP_MS / 86400000 + ' 天。'))
      : [el('p', {}, '登入後，這個設計會放在「我的家」，生成好也能用 LINE 通知你'), el('small', {}, '示意登入')],
    loginNote,
    combinedReport
      ? button(project.claimed ? '再存一次' : '只存這台裝置', saveDesign, null, 'button primary')
      : [button('用 LINE 繼續', saveDesign, null, 'button primary'), button('用 Google 繼續', saveDesign, null, 'button secondary')],
    button(combinedReport ? '取消' : '之後再說', () => login.close(), null, 'button secondary'));
  const openLogin = () => quickResult ? openBoardSheet(login) : login.showModal();
  const missingDesk = quickResult && !walking && !wholeHome && space.generatedFinishes?.desk
    && designItemsOf({...space, finishes:space.generatedFinishes}, draft.homeModel)
      .some(item => item.label === '工作桌' && !item.placed);
  const wholeResultSpaces = quickResult && wholeHome ? overviewSpaces() : [];
  const bedrooms = wholeResultSpaces.filter(room => room.kind === '臥室').length;
  const livingRooms = wholeResultSpaces.filter(room => ['客廳', '餐廳'].includes(room.kind)).length;
  const houseLayout = bedrooms && livingRooms
    ? bedrooms + ' 房 ' + livingRooms + ' 廳'
    : wholeResultSpaces.length + ' 個空間';
  // 12/06 NQ4/NMQ4: on 整間 想更像你 is a card beside the quote (bottom right on a desktop), and a phone has
  // 解鎖完整設計 as the last full-width bar instead of in its crowded top row.
  const tuneCard = wholeHome && canTune && el('button', {type:'button', class:'quick-tune-entry quick-tune-card',
    'aria-haspopup':'dialog', 'aria-label':'想更像你？', 'aria-describedby':'quick-tune-note', onclick:event => openTune(event.currentTarget)},
    el('span', {class:'quick-tune-text'}, el('strong', {}, '想更像你？'),
      el('small', {id:'quick-tune-note'}, (tuneSecondRoom(draft) ? 3 : 2) + ' 個問題・可以不答')),
    el('span', {class:'quick-tune-go', 'aria-hidden':'true'}, IC.arrow()));
  const compactActions = quickResult && !walking && !board && el('div', {class:'quick-result-summary'},
    el('div', {class:'quick-quote-card'}, el('small', {}, wholeHome ? '整間初步報價' : '初步報價'),
      quickTotal,
      wholeHome && draft.manualLayout === 'ready' && el('small', {},
        detachedManualRooms() ? '依房間尺寸呈現基本配置' : '依平面圖呈現基本配置'),
      missingDesk && el('small', {}, '工作桌需要更多空間'),
      wholeHome ? el('a', {href:href('whole') + '&detail=1', class:'button secondary'}, '看報價明細') : reportButton),
    tuneCard,
    wholeHome && !draft.unlocked && el('a', {href:href('pricing'), class:'button primary quick-result-unlock-bar'}, IC.lock(), '解鎖完整設計'));
  const quickHeader = quickResult && !walking && !board && el('header', {class:'focus-scene-header quick-result-header'},
    el('div', {class:'quick-result-title'},
      backToHome(),
      wholeHome ? el('h1', {}, el('span', {}, '你的家・'), el('span', {}, houseLayout)) : styleMenu),
    el('div', {class:'quick-result-top-actions'}, save,
      el('a', {class:'button secondary quick-result-stills',
        href:href('pricing') + '&from=result&feature=photos', 'aria-label':'高清照片'},
      IC.camera(16), el('span', {class:'quick-stills-label'}, '高清照片'), el('span', {class:'quick-stills-compact'}, '照片')),
      action, saveStatus),
    el('div', {class:'quick-result-navigation'},
      homeOverviewAvailable() && el('div', {class:'focus-modes', role:'group', 'aria-label':'整間或房間'},
        button('整間', () => switchMode('home'), wholeHome), button('房間', () => switchMode('orbit'), !wholeHome)),
      wholeHome ? styleMenu : [roomsMenu,
        el('div', {class:'focus-modes', 'aria-label':'房間檢視', role:'group'},
          modes.filter(([key]) => key !== 'home').map(([key,label]) => button(label, () => switchMode(key), mode === key)), panoButton())]));
  // 12/08 D4 (N44_Save, NM044_Save): sign-in is not open yet. LINE, Google and Email say so and send nothing; the
  // secondary link keeps the save on this device (the Owner's 先存在這台裝置).
  function boardLogin() {
    const soon = el('p', {class:'board-save-soon', role:'status'});
    const provider = (name, className) => el('button', {type:'button', class:'board-save-provider ' + className,
      onclick:() => { soon.textContent = '用 ' + name + ' 登入即將開放，可以先存在這台裝置。'; }}, '用 ' + name + ' 繼續');
    // Only a tap outside the sheet closes it: on a phone a close also leaves the page, so a tap on its padding must not.
    const dialog = el('dialog', {class:'board-save', 'aria-labelledby':'result-save-title', onclick:event => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
    }},
    el('div', {class:'board-save-body'},
      el('h2', {id:'result-save-title'}, '存下來，下次接著做'),
      el('span', {class:'board-save-text board-desktop'}, '這是第一次需要登入。登入後，這個設計會放在「我的家」，生成好也能用 LINE 通知你。'),
      el('span', {class:'board-save-text board-phone'}, '登入後放進「我的家」，換裝置也看得到。'),
      loginNote,
      provider('LINE', 'board-save-line'), provider('Google', 'board-save-google'), provider('Email', 'board-save-email board-phone'),
      el('span', {class:'board-save-terms board-phone'}, '繼續即表示同意服務條款與隱私權政策'),
      soon),
    el('button', {type:'button', class:'board-save-local', onclick:saveDesign}, '先存在這台裝置'));
    dialog.addEventListener('close', () => {
      soon.textContent = '';
      if (!('leaving' in dialog.dataset)) return;
      delete dialog.dataset.leaving;
      if (dialog.isConnected) location.hash = '#entry';   // a sheet from a screen already left must not move the page
    });
    return dialog;
  }
  // 12/08 D1 and D5: the boards' header (logo or 離開, the style, the three views, the paid photos, save and unlock)
  // and their bottom corner (the quote with the checks' counts, opening the 重點 card D2).
  const boardModes = board && el('div', {class:'board-modes', role:'group', 'aria-label':'房間檢視'},
    modes.filter(([key]) => key !== 'home').map(([key, label, icon]) => el('button', {type:'button',
      'aria-pressed':String(key === mode),
      onclick:() => switchMode(key)}, ic(icon, 16), label)));
  const boardAction = () => draft.unlocked
    ? el('a', {href:href('edit'), class:'board-unlock'}, IC.pen(), '編輯空間')
    : el('a', {href:href('pricing'), class:'board-unlock'}, IC.lock(16), '解鎖完整設計');
  const boardMap = board && map && el('figure', {class:'board-map'}, el('div', {class:'board-map-plan'}, map),
    el('figcaption', {}, '視點 ' + Math.round(Math.min(1.6, size.h - 0.35) * 100) + ' 公分'));
  if (board) {
    // The board's pill is a button named by what it shows (客廳・靜謐橡木); the menu state is kept on it.
    const pill = styleMenu.querySelector('summary');
    pill.removeAttribute('aria-label');
    pill.setAttribute('role', 'button');
    pill.setAttribute('aria-description', '變更風格');
    pill.setAttribute('aria-expanded', 'false');
    styleMenu.addEventListener('toggle', () => pill.setAttribute('aria-expanded', String(styleMenu.open)));
  }
  const boardHeader = board && el('header', {class:'board-header', 'data-mode':mode},
    mode === 'walk'
      ? [el('button', {type:'button', class:'board-exit', 'aria-label':'離開', onclick:() => switchMode('orbit')},
        ic('<path d="m6 6 12 12M18 6 6 18"/>', 18), el('span', {class:'board-desktop', 'aria-hidden':'true'}, '離開')),
      boardModes, el('span', {class:'board-gap'}), boardMap]
      : [el('a', {href:'#entry', class:'board-home', 'aria-label':'首頁', onclick:event => {
        // NM05 has no 存下來 on a phone, so leaving a design that is not saved yet asks first (NM044); closing the
        // sheet, or saving, goes on to 首頁.
        if (!matchMedia('(max-width: 1024px)').matches || isSaved() || !login.isConnected) return;
        event.preventDefault();
        login.dataset.leaving = '';
        openLogin();
      }}, brandMark(30)),
        el('div', {class:'board-style board-desktop'}, styleMenu),
        el('span', {class:'board-gap board-desktop'}), boardModes, el('span', {class:'board-gap'}),
        el('a', {class:'board-stills board-desktop', href:href('pricing') + '&from=result&feature=photos', 'aria-label':'高清照片'},
          ic('<path d="M4 8h4l2-3h4l2 3h4v11H4z"/><circle cx="12" cy="13" r="3.5"/>', 18), el('span', {class:'board-stills-label'}, '高清照片'), IC.lock(14)),
        el('span', {class:'board-save-slot board-desktop'}, save),
        el('span', {class:'board-action board-desktop'}, boardAction()), saveStatus]);
  const groupCount = group => group.state in ASSESS_RANK ? group.more + 1 : 0;
  const groupBadge = group => groupCount(group) ? groupCount(group) + (group.key === 'feng' ? ' 個建議' : ' 項注意')
    : group.state === '關閉' ? '已關閉' : group.state;
  const quoteNotes = el('span', {class:'board-quote-notes board-desktop'});
  const infoRows = el('div', {class:'board-info-rows'});
  // The counts and rows follow the findings of the room on screen: example data, never a pass.
  function syncBoardChecks() {
    const groups = assessmentGroups();
    const fire = groups.find(group => group.key === 'fire'), feng = groups.find(group => group.key === 'feng');
    quoteNotes.replaceChildren('消防 ' + groupBadge(fire), el('br'), '風水 ' + groupBadge(feng));
    infoRows.replaceChildren(...groups.map(group => {
      const pending = group.state in ASSESS_RANK;
      return el('div', {class:'board-info-row', 'data-state':group.state},
        el('span', {class:'board-info-icon', 'aria-hidden':'true'}, group.icon()),
        el('span', {class:'board-info-name'}, el('b', {}, group.key === 'fire' ? '消防法規' : group.name),
          el('span', {}, pending ? group.finding.name : group.line)),
        el('span', {class:'board-info-badge', 'data-pending':pending ? '' : null}, groupBadge(group)));
    }));
  }
  const quoteCorner = el('button', {type:'button', class:'board-quote', 'aria-haspopup':'dialog', onclick:() => openInfo()},
    el('span', {class:'board-quote-total'}, el('span', {}, '初步報價'), (board && quickTotal) || el('strong', {}, board ? quickEstimate() : '')),
    el('span', {class:'board-divider board-desktop', 'aria-hidden':'true'}), quoteNotes,
    el('span', {class:'board-go', 'aria-hidden':'true'}, IC.arrow()));
  const infoRange = el('span', {class:'board-info-number'});
  const infoUnit = el('b', {}, '萬');
  // Only a tap outside the card closes it, as with 存下來: a tap on its padding or between its rows must not.
  const info = el('dialog', {class:'board-info', 'aria-labelledby':'board-info-title', onclick:event => {
    if (event.target !== info) return;
    const box = info.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) info.close();
  }},
  el('div', {class:'board-info-head'}, el('b', {id:'board-info-title'}, '這個' + space.name + '的重點'),
    el('button', {type:'button', class:'board-info-close', 'aria-label':'關閉', onclick:() => info.close()}, '✕')),
  el('div', {class:'board-info-price'}, infoRange, infoUnit, el('span', {}, '初步報價・實際以現場丈量為準')),
  el('button', {type:'button', class:'board-info-quote', onclick:() => { info.close(); openQuote(); }},
    el('span', {class:'board-desktop'}, '看報價明細：工程・設計・家具家電，每一項都列出來'),
    el('span', {class:'board-phone'}, '看報價明細，每一項都列出來'), IC.arrow()),
  infoRows,
  draft.unlocked
    ? el('a', {href:href('compliance'), class:'board-info-more'}, '看每一條的細節與怎麼改')
    : el('a', {href:href('pricing') + '&feature=checks', class:'board-info-more'}, IC.lock(14), el('span', {}, '每一條的細節與怎麼改，訂閱後打開')),
  // #102 keeps its entry here (hidden until this room has a photo to restyle); the chip by the header is the one shown.
  el('button', {type:'button', class:'photo-render-entry', 'aria-haspopup':'dialog', hidden:'',
    onclick:() => { info.close(); openPhotoRender(space); }}, IC.camera(), el('span', {}, '看我的照片換成這個風格')));
  // A desktop's card sits in the quote's corner and leaves the scene in reach; a phone's is a sheet over a dim scene.
  const openInfo = () => {
    // A room with no quote yet says 待補工項, with no 萬 after it.
    const estimate = quickEstimate();
    infoRange.textContent = estimate.replace(/\s*萬$/, '');
    infoUnit.hidden = !/萬$/.test(estimate);
    syncBoardChecks();
    resultView.dataset.boardPanel = 'info';
    openBoardSheet(info, matchMedia('(max-width: 1024px)').matches);
  };
  info.addEventListener('close', () => {
    delete resultView.dataset.boardPanel;
    if (!quoteHost.querySelector('dialog[open]') && (info.contains(document.activeElement) || document.activeElement === document.body)
      && quoteCorner.isConnected) quoteCorner.focus({preventScroll:true});
  });
  info.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !info.matches(':modal')) { event.preventDefault(); info.close(); }
  });
  if (board) syncBoardChecks();
  const boardDock = board && mode !== 'walk' && el('div', {class:'board-dock'}, quoteCorner,
    el('span', {class:'board-action board-phone'}, boardAction()));
  const boardZoom = board && mode === 'orbit' && el('div', {class:'board-zoom', role:'group', 'aria-label':'3D 縮放'},
    ...[[1, '放大', '+'], [-1, '縮小', '−']].flatMap(([change, name, sign], index) => {
      const control = el('button', {type:'button', disabled:'', 'aria-label':name, onclick:() => zoom(change)}, sign);
      zoomButtons.push(control);
      return index ? [el('span', {class:'board-zoom-line', 'aria-hidden':'true'}), control] : [control];
    }));
  const resultView = el('section', {class:'focused-result','data-light':draft.daylight,'data-view':wholeHome ? 'plan' : pano ? 'walk' : mode,
    'data-pano':pano ? '' : null,
    'data-quick-result':quickResult ? '' : null,
    'data-home':wholeHome ? '' : null,
    'data-combined-report':combinedReport ? '' : null,
    'data-board':board ? '' : null,
    onpointerdown:event => {
      if (board && info.open && !info.contains(event.target) && !quoteCorner.contains(event.target)) info.close();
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
    ...(board ? [
      el('div', {class:'board-scene'}, stage,
        mode === 'walk' && el('span', {class:'focus-walk-target','aria-hidden':'true'})),
      boardHeader, styleConfirm('pendingResultStyle'), quoteHost, login, info, stick,
      el('footer', {class:'board-footer', 'data-mode':mode}, mode === 'walk' && boardHint,
        mode === 'plan' ? el('span', {class:'board-caption'}, space.name + '・約 ' + floorAreaPing(size) + ' 坪') : timeBar),
      boardDock,
      boardZoom && el('div', {class:'board-tools'}, boardHint, boardZoom),
      planControls,
      compareOffered && sourceComparePanel(comparing, () => {
        if (comparing) sourceCompareOn.delete(projectId); else sourceCompareOn.add(projectId);
        if (mode === 'plan') render(false); else switchMode('plan');
        screen.querySelector('.plan-compare-toggle')?.focus({preventScroll:true});
      }),
    ] : [
    mode === 'orbit' ? el('div', {class:'focus-orbit-frame'}, stage, !visibleChecks && zoomControls) : stage,
    mode === 'walk' && el('span', {class:'focus-walk-target','aria-hidden':'true'}),
    quickHeader || el('header', {class:'focus-scene-header'},
      !walking && el('div', {class:'focus-room-heading'},
        backToHome('focus-result-home'), styleMenu, roomsMenu),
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
          }, ic(icon, 16), label)), panoButton())),
      walking && el('div', {class:'focus-walk-exit'}, pano
        ? el('button', {type:'button', class:'focus-pano-back', onclick:closePano}, '回 3D')
        : el('button', {type:'button','aria-label':'離開',title:'離開走進去',
          onclick:() => switchMode('orbit')}, ic('<path d="m6 6 12 12M18 6 6 18"/>'))),
      !walking && el('div', {class:'focus-header-action'}, save, !combinedReport && action, saveStatus, accountMenu())),
    !walking && styleConfirm('pendingResultStyle'), aiPanel && aiReview, !walking && quoteHost, login,
    map && el('figure', {class:'focus-walk-plan'}, el('div', {class:'focus-walk-map'}, map),
      el('small', {}, size.w + ' × ' + size.d + ' 公尺'),
      el('figcaption', {}, '視點 ' + Math.round(Math.min(1.6, size.h - 0.35) * 100) + ' 公分')),
    help, stick,
    el('footer', {class:'focus-scene-footer'},
      mode === 'plan' ? el('div', {class:'focus-scene-caption'}, quickResult ? space.name + '・約 ' + floorAreaPing(size) + ' 坪' : (draft.manualLayout === 'ready' ? '單間示意配置・' : '單間平面・') + dimensionLabel(size))
        : visibleChecks && zoomControls ? el('div', {class:'result-view-tools'}, timeBar, zoomControls) : timeBar,
      !walking && el('div', {class:'focus-result-actions'},
        // #102: only for a room whose own photo is kept; the chosen look carries over.
        el('button', {type:'button', class:'button secondary photo-render-entry', 'aria-haspopup':'dialog', hidden:'',
          onclick:() => openPhotoRender(space)}, IC.camera(), el('span', {}, '看我的照片換成這個風格')),
        quickResult && visibleChecks,
        quickResult ? compactActions : combinedReport ? [reportButton, action] : detail,
        !quickResult && visibleChecks))]));
  const summary = !walking && !board && photoSummary(space, updateWindow);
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
    (summary || resultView.querySelector('.focus-scene-header, .board-header')).after(chip);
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

const quickPlanFeatures = [
  ['丟平面圖，整間 3D', '挑風格，每間都配好', '換風格不限次數', '初步報價區間', '消防、建築、風水重點提醒'],
  ['換家具：素材庫裡的真實商品', '拖拉、移動，或用說的改', '高清照片：不同角度、高解析度', '放進你自己的家具', '完整施工平面圖', '詳細法規與風水', '交給團隊報價與施工'],
  ['無限個家、無限次編輯', 'CAD（DXF）與 PDF 匯出', '優先檢查', '和家人、設計師一起編輯', '整份資料加上你的品牌', '專人協助'],
];

const planOrigins = ['entry','idea','refine','impression','space','result','project','whole','layout-preview','materials','compare','edit','billing'];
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

const STILL_ANGLES = {A:'斜前方', B:'正面', C:'高視角'};
const STILL_LIGHTS = {noon:'白天', evening:'傍晚', night:'夜晚開燈'};
function modelStillsHref(fields = {}) {
  const [page, current] = location.hash.split('?');
  const from = page === '#model-stills' && new URLSearchParams(current).get('from') === 'result';
  const url = href('model-stills');
  const query = new URLSearchParams(from ? {from:'result', ...fields} : fields).toString();
  return query ? url + (url.includes('?') ? '&' : '?') + query : url;
}

function stillAnnotation(still, url, {caption, downloadName, reframeHref, saveMarkup, visible}) {
  const empty = {strokes:[], note:''};
  let saved = normalizeStillAnnotation(still.annotation) ?? empty;
  let revision = still.annotation?.revision ?? 0;
  let strokes = saved.strokes;
  let pen = null;
  let original = false;
  let pending = false;
  const history = [];
  const svgNS = 'http://www.w3.org/2000/svg';
  const markup = document.createElementNS(svgNS, 'svg');
  markup.classList.add('still-markup');
  markup.setAttribute('viewBox', '0 0 ' + STILL_MARKUP.width + ' ' + STILL_MARKUP.height);
  markup.setAttribute('aria-hidden', 'true');
  const photo = el('img', {src:url, class:'still-adjust-image', alt:caption, draggable:'false'});
  const stage = el('div', {class:'still-markup-stage'}, photo, markup);
  const message = el('p', {class:'still-save-markup-status', role:'status'});
  const count = el('small', {class:'still-markup-count'});
  const note = el('textarea', {id:'still-markup-note', maxlength:STILL_MARKUP.note, rows:3,
    placeholder:'例如：把右邊的抱枕拿掉', oninput:update}, saved.note);
  const undo = button('撤銷', () => {
    if (!history.length) return;
    strokes = history.pop();
    redraw();
  }, null, 'button secondary');
  const clear = button('清除圈選', () => mutate([]), null, 'button secondary');
  const draw = button('圈選', () => { original = false; update(); }, true, 'button secondary');
  const showOriginal = button('原圖', () => { original = true; cancel(); update(); }, false, 'button secondary');
  const suggestions = ['拿掉', '換成真實商品', '暖一點'].map(text => button(text, () => {
    note.value = [note.value.trim(),text].filter(Boolean).join('\n').slice(0, STILL_MARKUP.note);
    note.focus({preventScroll:true});
    update();
  }, null, 'button secondary'));
  const save = button('儲存標記', async () => {
    cancel();
    pending = true;
    update();
    message.textContent = '正在儲存標記…';
    const result = await saveMarkup({strokes, note:note.value}, revision);
    if (!visible()) return;
    pending = false;
    if (result.status === 'saved') {
      saved = result.annotation;
      revision = saved.revision;
      note.value = saved.note;
      message.textContent = '已存入這張截圖。';
    } else {
      message.textContent = result.status === 'changed' ? '另一個分頁已更新這張標記。請回原圖再開啟，讀取最新標記。'
        : result.status === 'missing' ? '這張截圖已無法使用，標記沒有儲存。'
          : '標記沒有儲存。請確認這台裝置的儲存空間，再試一次。';
    }
    update();
  }, null, 'button primary');

  function update() {
    draw.setAttribute('aria-pressed', String(!original));
    showOriginal.setAttribute('aria-pressed', String(original));
    stage.classList.toggle('drawing', !original);
    markup.style.display = original ? 'none' : '';
    undo.disabled = pending || original || !history.length;
    clear.disabled = pending || original || !strokes.length;
    note.disabled = pending;
    for (const suggestion of suggestions) suggestion.disabled = pending || note.value.length >= STILL_MARKUP.note;
    save.disabled = pending || note.value.length > STILL_MARKUP.note ||
      (note.value.trim() === saved.note && JSON.stringify(strokes) === JSON.stringify(saved.strokes));
    count.textContent = strokes.length + '／' + STILL_MARKUP.strokes + ' 處圈選';
  }
  function pathFor(points) {
    return 'M' + points.map(point => point.join(',')).join(' L') + ' Z';
  }
  function createPath(points) {
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', pathFor(points));
    path.setAttribute('vector-effect', 'non-scaling-stroke');
    markup.append(path);
    return path;
  }
  function redraw() {
    markup.replaceChildren();
    for (const stroke of strokes) createPath(stroke);
    update();
  }
  function mutate(next) {
    cancel();
    history.push(strokes);
    if (history.length > STILL_MARKUP.strokes + 1) history.shift();
    strokes = next;
    redraw();
  }
  function pointAt(event) {
    const rect = stage.getBoundingClientRect();
    const toPixel = (offset, length, pixels) => Math.round(Math.max(0,Math.min(1,offset / length)) * pixels);
    return [toPixel(event.clientX - rect.left, rect.width, STILL_MARKUP.width),
      toPixel(event.clientY - rect.top, rect.height, STILL_MARKUP.height)];
  }
  function track(event) {
    if (event.pointerId !== pen?.id) return;
    const point = pointAt(event);
    const [x,y] = pen.points.at(-1);
    if (Math.hypot(point[0] - x,point[1] - y) < 6) return;
    if (pen.points.length === STILL_MARKUP.points) {
      pen.points = pen.points.filter((point,index,points) => index % 2 === 0 || index === points.length - 1);
    }
    pen.points.push(point);
    pen.path.setAttribute('d',pathFor(pen.points));
  }
  function cancel() {
    pen?.path.remove();
    pen = null;
  }
  stage.addEventListener('pointerdown', event => {
    if (pending || original || pen || !event.isPrimary || event.button !== 0 || !photo.complete || !photo.naturalWidth) return;
    if (strokes.length === STILL_MARKUP.strokes) {
      message.textContent = '最多圈選 ' + STILL_MARKUP.strokes + ' 處，可撤銷或清除後再圈選。';
      return;
    }
    const points = [pointAt(event)];
    pen = {id:event.pointerId, points, path:createPath(points)};
    stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener('pointermove',track);
  stage.addEventListener('pointerup', event => {
    if (event.pointerId !== pen?.id) return;
    track(event);
    const points = pen.points;
    cancel();
    if (points.length >= 3) mutate([...strokes,points]);
  });
  for (const stopped of ['pointercancel','lostpointercapture']) {
    stage.addEventListener(stopped,event => { if (event.pointerId === pen?.id) cancel(); });
  }
  photo.addEventListener('error', () => { cancel(); message.textContent = '這張截圖無法顯示。'; });
  if (revision) message.textContent = '已載入這張截圖的標記。';
  redraw();
  return el('div', {class:'still-studio still-markup-studio'},
    el('div', {class:'still-markup-visual'}, stage,
      el('div', {class:'actions still-markup-tools', role:'group', 'aria-label':'圈選工具'}, draw, showOriginal, undo, clear),
      el('div', {class:'still-markup-meta'}, count, el('a', {href:reframeHref, class:'text-link'}, '另選角度與光線'))),
    el('aside', {class:'still-controls'}, el('h2', {}, '圈起來，說要怎麼改'),
      el('p', {}, '請用滑鼠或手指在截圖上圈選。標記僅存於這台裝置，AI 局部重繪尚未開放。'),
      el('label', {for:'still-markup-note'}, '要怎麼改'), note,
      el('div', {class:'actions still-markup-suggestions', 'aria-label':'建議文字'}, suggestions),
      el('div', {class:'actions still-markup-actions'}, save,
        el('a', {href:url, download:downloadName, class:'button secondary'}, '下載原圖 JPG')), message));
}

/* ===== K2 照片額度 (NP_Photo): under the angle picks, what the photo service last said is left for this room. Read
 * only: the answer this tab already has, or a status lookup for a room whose photos are already with the service.
 * Nothing is registered or sent. ===== */
function photoQuotaMeter(localId, gen, roomId) {
  const host = el('div', {class:'photo-quota-slot'});
  const scope = {localId, gen, roomId};
  const show = remaining => host.replaceChildren(...(remaining > 0 ? [photoQuota(remaining)] : photoQuotaUsedUp()));
  const known = roomId && photoRenderRooms.get(photoRenderScopeKey(scope))?.remaining;
  if (Number.isInteger(known)) show(known);
  else if (roomId && gen) photoRenderRoomRecord(scope).then(record => record?.images.length ? photoRenders().status(scope) : null)
    .then(answer => { if (host.isConnected && Number.isInteger(answer?.remaining)) show(answer.remaining); }).catch(() => {});
  return host;
}
function photoQuota(remaining) {
  const share = Math.min(1, remaining / PHOTO_RENDER_LIMIT), length = 2 * Math.PI * 16;
  return el('div', {class:'photo-quota', role:'status'},
    svg(`<svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="16" fill="none" stroke="#EEEAE3" stroke-width="5"/><circle cx="22" cy="22" r="16" fill="none" stroke="#1F1D1A" stroke-width="5" stroke-dasharray="${(share * length).toFixed(1)} ${length.toFixed(1)}" transform="rotate(-90 22 22)"/></svg>`),
    el('span', {}, el('strong', {}, '這個空間還有 ' + remaining + ' / ' + PHOTO_RENDER_LIMIT + ' 張'),
      el('small', {}, '照片換風格每個空間 ' + PHOTO_RENDER_LIMIT + ' 張・沒產生不扣')));
}
/** ④ None left: the photos taken are in the album; more can be added on the plans page (a demo, nothing is paid).
 * On phones it is a sheet that takes focus; the close button, a tap on the backdrop or Escape puts it back in the page
 * as a card and gives focus back to the control that opened it (加購 10 張 when that control is gone). */
function photoQuotaUsedUp() {
  const before = document.activeElement;
  const opener = before && before !== document.body && before !== screen ? before : null;
  const isSheet = () => card.classList.contains('state-sheet') && matchMedia('(max-width:720px)').matches;
  const onKey = event => {
    if (!card.isConnected) document.removeEventListener('keydown', onKey);
    else if (event.key === 'Escape' && isSheet()) { event.preventDefault(); dismiss(); }
    else if (event.key === 'Tab' && isSheet()) {
      // aria-modal: Tab and Shift+Tab go round 關閉, 加購 10 張, 看圖集 and never reach the page behind the backdrop.
      const stops = [close, ...card.querySelectorAll('a[href]')];
      const at = stops.indexOf(document.activeElement);
      const next = event.shiftKey ? (at <= 0 ? stops.length - 1 : at - 1) : (at < 0 || at === stops.length - 1 ? 0 : at + 1);
      event.preventDefault();
      stops[next].focus();
    }
  };
  const dismiss = event => {
    document.removeEventListener('keydown', onKey);
    card.classList.remove('state-sheet');
    card.setAttribute('role', 'status');
    card.removeAttribute('aria-modal');
    backdrop.remove();
    close.remove();
    const target = opener?.isConnected ? opener : card.querySelector('a');
    if (!target) return;
    // After a tap WebKit still matches :focus-visible on a scripted focus, so the ring is turned off for this one focus;
    // Escape or Enter on the close button keeps it.
    const tapped = event?.type === 'click' && event.detail > 0;
    if (tapped) {
      target.setAttribute('data-tap-focus', '');
      const clear = () => { target.removeAttribute('data-tap-focus'); target.removeEventListener('keydown', clear); };
      target.addEventListener('blur', clear, {once:true});
      target.addEventListener('keydown', clear);
    }
    target.focus({preventScroll:true, focusVisible:!tapped});
    // The card is back in the page, maybe below the fold: bring the focused control into view so its ring is seen.
    const box = target.getBoundingClientRect();
    if (box.top < 0 || box.bottom > innerHeight) target.scrollIntoView({block:'nearest'});
  };
  const backdrop = el('div', {class:'state-sheet-backdrop', 'aria-hidden':'true', onclick:dismiss});
  const close = el('button', {type:'button', class:'state-sheet-close', 'aria-label':'關閉', onclick:dismiss}, IC.close());
  const card = stateCard({icon:'photo', role:'status', className:'photo-quota-sheet state-sheet', title:'這個空間的照片用完了',
    body:'已拍的都在圖集。可以加購，或改拍 3D 截圖。', extra:close, actions:[
      el('a', {href:href('pricing') + '&feature=photos', class:'button primary'}, '加購 10 張'),
      el('a', {href:modelStillsHref({panel:'album'}), class:'button secondary'}, '看圖集')]});
  card.setAttribute('tabindex', '-1');
  // After the page has drawn (render focuses the page last): on a phone the sheet is a dialog and takes focus.
  requestAnimationFrame(() => {
    if (!card.isConnected || !isSheet()) return;
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-label', '這個空間的照片用完了');
    document.addEventListener('keydown', onKey);
    card.focus({preventScroll:true});
  });
  return [backdrop, card];
}

function modelStillsPage() {
  const hash = location.hash;
  const params = new URLSearchParams(hash.split('?')[1]);
  const panel = params.get('panel');
  const owner = projects.get(projectId);
  const body = el('div', {class:'still-body'});
  const status = el('p', {class:'still-status', role:'status'});
  const photoHref = id => modelStillsHref({panel:'result', photo:id});
  const adjusting = panel === 'adjust';
  const returnToResult = params.get('from') === 'result';
  // E′0–E′5 (NR0–NR5／NMR1–NMR4): one header of its own (the site header is hidden on this page). AI photos are
  // 即將開放: 拍成照片 and 局部修改 open a demo (示意) that sends nothing; the 3D screenshots stay on this device.
  const albumPanel = panel === 'album';
  const fixing = adjusting || panel === 'fix';
  const backTo = (url, text) => el('a', {href:url, class:'board-chip still-back', 'aria-label':text},
    '‹', el('span', {class:'still-wide-only'}, ' ' + text));
  const downloadAll = comingSoon('全部下載', 'button secondary still-download-all');
  const layout = el('section', {class:'model-stills photo-flow' + (adjusting ? ' still-markup-page' : '')},
    el('header', {class:'still-header'},
      fixing ? backTo(adjusting ? photoHref(params.get('photo')) : modelStillsHref({panel:'sample'}), '回結果')
        : albumPanel ? backTo(href('home'), '回我的家')
          : returnToResult ? backTo(href('result'), '回成品') : backTo(href('edit'), '回編輯'),
      el('h1', {}, fixing ? '局部修改' : albumPanel ? '新家的照片' : panel === 'how' ? '為什麼要拍成照片'
        : panel === 'sample' ? [el('span', {class:'still-wide-only'}, '拍成照片'), el('span', {class:'still-narrow-only'},
          photoSamples().label + '・' + (STILL_LIGHTS[params.get('light')] ?? STILL_LIGHTS.noon))] : '拍成照片'),
      el('nav', {'aria-label':'照片'},
        albumPanel && el('div', {class:'segmented still-tabs', role:'group', 'aria-label':'照片或施工圖'},
          button('完工照片', null, true, 'seg-btn'), link('施工圖', 'drawings', 'seg-btn')),
        albumPanel && comingSoon('分享連結'), albumPanel && downloadAll,
        !panel && el('a', {href:modelStillsHref({panel:'how'}), class:'text-link'}, '怎麼拍的？'),
        !panel && el('a', {href:modelStillsHref({panel:'album'}), class:'text-link'}, '看全部照片'),
        panel === 'rendering' && el('small', {class:'muted'}, '示意・不會送出任何東西'),
        ['result', 'sample'].includes(panel) && el('a', {href:modelStillsHref({panel:'album'}), class:'text-link'}, '看全部照片'))),
    status, body);
  if (['how', 'rendering', 'sample', 'fix'].includes(panel)) {
    body.append(photoDemo(panel, params));
    return layout;
  }
  const visible = () => layout.isConnected && location.hash === hash && projectId === owner.id;
  const urls = new Set();
  let roomApi;
  scene = {dispose() {
    roomApi?.dispose();
    roomApi = undefined;
    for (const url of urls) URL.revokeObjectURL(url);
  }};
  const urlOf = blob => {
    if (!blob || !visible()) return null;
    const url = URL.createObjectURL(blob);
    urls.add(url);
    return url;
  };
  const caption = still => [still.label, STILL_ANGLES[still.angle], STILL_LIGHTS[still.light]].join('・');
  const first = el('a', {href:modelStillsHref(), class:'button primary'}, '去選角度');
  const downloadName = still => caption(still).replace(/[\\/:*?"<>|]/g, '') + '.jpg';

  async function showAlbum() {
    status.textContent = '正在讀取這台裝置的截圖…';
    await draftStore.idle();
    const entries = await draftStore.readModelStills(owner.id, owner.gen);
    if (!visible()) return;
    status.textContent = entries === null ? '無法讀取這台裝置的圖集。' : '';
    if (!entries?.length) {
      if (entries) body.append(el('p', {}, albumPanel ? '還沒有照片。AI 照片即將開放，可以先看示意，或存 3D 截圖。' : '這個案子還沒有截圖。'), first);
      if (entries && albumPanel) body.append(photoSampleTile(), el('p', {class:'still-disclaimer'}, PHOTO_DISCLAIMER));
      return;
    }
    const still = entries.find(shot => shot.id === params.get('photo'));
    if (panel === 'result' && still) {
      const url = urlOf(await draftStore.readModelStill(owner.id, owner.gen, still.id));
      if (!visible()) return;
      if (!url) { status.textContent = '這張截圖無法讀取。'; body.append(first); return; }
      const output = el('img', {src:url, alt:caption(still) + '・1536 × 1024 高解析輸出'});
      const preview = el('canvas', {width:480, height:320, role:'img', 'aria-label':'構圖預覽'});
      const comparison = el('div', {class:'still-comparison'}, preview, output);
      output.addEventListener('load', () => preview.getContext('2d')?.drawImage(output, 0, 0, 480, 320));
      const slider = el('input', {type:'range', min:0, max:100, value:45, 'aria-label':'比較構圖預覽與高解析輸出',
        oninput:event => comparison.style.setProperty('--still-split', event.target.value + '%')});
      const i = entries.indexOf(still);
      body.append(el('div', {class:'still-studio'},
        el('div', {}, comparison, el('div', {class:'still-range'}, el('span', {}, '構圖預覽'), slider, el('span', {}, '高解析輸出'))),
        el('aside', {class:'still-controls'}, el('h2', {}, caption(still)),
          el('p', {}, '構圖與高清截圖使用同一個鏡頭。截圖已存於這台裝置。'),
          el('div', {class:'actions'}, el('a', {href:url, download:downloadName(still), class:'button primary'}, '下載 JPG'),
            el('a', {href:modelStillsHref({panel:'adjust', photo:still.id}), class:'button secondary'}, '局部修改'),
            entries.length > 1 && el('a', {href:photoHref(entries[(i + 1) % entries.length].id), class:'button secondary'}, '下一張')))));
      return;
    }
    if (panel === 'adjust' && still) {
      const url = urlOf(await draftStore.readModelStill(owner.id, owner.gen, still.id));
      if (!visible()) return;
      if (!url) { status.textContent = '這張截圖無法讀取。'; body.append(first); return; }
      body.append(stillAnnotation(still, url, {
        caption:caption(still), downloadName:downloadName(still), visible,
        reframeHref:modelStillsHref({angle:still.angle, light:still.light, ...(still.roomId ? {room:still.roomId} : {})}),
        saveMarkup:(markup, revision) => draftStore.saveModelStillAnnotation(owner.id, owner.gen, still.id, markup, revision),
      }));
      return;
    }
    const album = el('ul', {class:'still-album', 'aria-label':'本案圖集'});
    let offset = 0;
    const addPage = () => {
      const batch = entries.slice(offset, offset + 12);
      offset += batch.length;
      more.hidden = offset >= entries.length;
      for (const item of batch) {
        const frame = el('div', {class:'still-album-frame'});
        album.append(el('li', {}, el('a', {href:photoHref(item.id)}, frame, el('strong', {class:'still-tag'}, caption(item)))));
        draftStore.readModelStill(owner.id, owner.gen, item.id).then(blob => {
          const url = urlOf(blob);
          if (url) frame.append(el('img', {src:url, alt:'', loading:'lazy'}));
          else if (visible()) frame.textContent = '圖檔暫時無法讀取';
        });
      }
    };
    const more = button('載入更多', addPage, null, 'button secondary');
    body.append(album, el('div', {class:'actions'}, more, first),
      el('p', {class:'still-disclaimer'}, '目前是 3D 模型截圖，存在這台裝置。' + PHOTO_DISCLAIMER));
    addPage();
  }

  if (['album', 'result', 'adjust'].includes(panel)) {
    queueMicrotask(showAlbum);
    return layout;
  }

  const rooms = draft.spaces?.filter(space => space.name) ?? [];
  const room = rooms.find(space => space.id === params.get('room')) ?? activeSpace();
  const label = room?.name ?? activeRoomName();
  const initialAngle = Object.hasOwn(STILL_ANGLES, params.get('angle')) ? params.get('angle') : 'A';
  const selection = new Set([initialAngle]);
  let framing = initialAngle;
  let light = Object.hasOwn(STILL_LIGHTS, params.get('light')) ? params.get('light') : 'noon';
  const view = el('div', {class:'still-frame'}, el('span', {class:'still-frame-box', 'aria-hidden':'true'}),
    el('span', {class:'still-frame-label', 'aria-hidden':'true'}, '這一張會照這個框拍'),
    el('div', {class:'still-frame-chips', role:'group', 'aria-label':'視角高度', onpointerdown:event => event.stopPropagation()},
      el('span', {class:'still-frame-hint'}, '拖曳調角度'),
      ...[['站高 160', true], ['坐下 110', false]].map(([name, pressed]) => el('button', {type:'button', class:'still-chip',
        'aria-pressed':String(pressed), 'aria-disabled':'true', onclick:() => { notice.textContent = name + ' 即將開放'; }}, name))));
  const notice = el('small', {role:'status'});
  const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
  async function waitReady() {
    const expires = performance.now() + 15000;
    while (visible() && roomApi && !roomApi.stillReady() && performance.now() < expires) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return visible() && roomApi?.stillReady();
  }
  const update = () => {
    take.textContent = '先存 3D 截圖（' + selection.size + ' 張）';
    take.disabled = !selection.size || !roomApi;
    photoGo.textContent = '拍成照片（' + selection.size + ' 張）';
    photoGo.href = modelStillsHref({panel:'rendering', angles:[...selection].join(''), light});
    photoGo.setAttribute('aria-disabled', String(!selection.size));
    picked.textContent = '已選 ' + selection.size;
  };
  const photoGo = el('a', {class:'button primary still-photo-go', onclick:event => { if (!selection.size) event.preventDefault(); }});
  const picked = el('small', {class:'muted'});
  const take = button('', async () => {
    if (take.disabled) return;
    const batch = [...selection];
    take.disabled = controls.disabled = true;
    layout.dataset.phase = 'capture';
    progress.max = batch.length;
    progress.value = 0;
    status.textContent = '正在拍攝・0／' + batch.length;
    let saved = false;
    try {
      await nextFrame();
      await draftStore.idle();
      const generation = owner.gen;
      const shots = [];
      for (const angle of batch) {
        if (!await waitReady()) break;
        const image = roomApi.captureStill(angle === framing ? 'current' : angle);
        if (!image) break;
        const blob = await new Promise(resolve => image.toBlob(resolve, 'image/jpeg', 0.92));
        if (!blob || !visible()) break;
        shots.push({id:'still-' + newId(), roomId:room?.id ?? null, label, angle, light, blob});
        progress.value = shots.length;
        status.textContent = '正在拍攝・' + shots.length + '／' + batch.length;
        await nextFrame();
      }
      if (shots.length === batch.length && visible()) {
        status.textContent = '正在存到這台裝置…';
        saved = await draftStore.saveModelStills(owner.id, generation, shots, visible);
        if (saved && visible()) location.hash = photoHref(shots[0].id);
      }
    } catch { /* An unavailable renderer or encoder leaves the prior album intact. */ }
    if (!saved && visible()) {
      delete layout.dataset.phase;
      status.textContent = '這批截圖未存入。請確認 3D 與裝置空間後再試。';
      controls.disabled = !roomApi;
      update();
    }
  }, null, 'text-link still-take');
  const progress = el('progress', {class:'still-progress', value:0, 'aria-label':'已完成的截圖張數'});
  take.disabled = true;
  const angleCards = Object.entries(STILL_ANGLES).map(([angle, name]) => el('label', {class:'still-card'},
    el('input', {type:'checkbox', checked:selection.has(angle) ? '' : null, onchange:event => {
      if (event.currentTarget.checked) {
        selection.add(angle);
        framing = angle;
        roomApi?.setView(angle);
      } else selection.delete(angle);
      update();
    }}), el('span', {class:'still-card-check', 'aria-hidden':'true'}, IC.check()), el('b', {}, name), el('small', {}, label)));
  const roomCards = rooms.filter(space => space !== room).map(space =>
    el('a', {href:modelStillsHref({room:space.id}), class:'still-card'}, el('b', {}, space.name), el('small', {}, '換到這個空間')));
  const lightPicks = Object.entries(STILL_LIGHTS).map(([key, name]) => button(name, event => {
    light = key;
    roomApi?.setLighting(key, key === 'night');
    for (const other of event.currentTarget.parentElement.children) other.setAttribute('aria-pressed', String(other === event.currentTarget));
    update();
  }, key === light, 'seg-btn'));
  const controls = el('fieldset', {class:'still-controls still-shot-panel'},
    el('legend', {class:'still-sr'}, label),
    el('h2', {}, '要拍哪幾個角度 ', picked),
    el('div', {class:'still-cards'}, angleCards),
    roomCards.length > 0 && el('nav', {class:'still-cards still-rooms', 'aria-label':'換空間'}, roomCards),
    el('h3', {class:'still-wide-only'}, '什麼時候'),
    el('div', {class:'segmented still-tabs', role:'group', 'aria-label':'什麼時候'}, lightPicks),
    el('label', {class:'still-switch'}, el('span', {}, el('b', {}, '只換材質和光', el('span', {class:'still-wide-only'}, '，不加東西')),
      el('small', {}, el('span', {class:'still-wide-only'}, '不會多出你沒放的植栽、擺飾'), el('span', {class:'still-narrow-only'}, '不多加東西'))),
      el('input', {type:'checkbox', role:'switch', checked:''})),
    notice,
    photoQuotaMeter(owner.id, owner.gen, room?.id),
    el('div', {class:'still-shot-foot'},
      el('small', {class:'muted'}, '訂閱：每月張數待定・每張約 20 秒 ', pill('即將開放', 'linen')),
      photoGo, take));
  body.append(progress, el('p', {class:'still-progress-note'}, '離開這頁會停止本次拍攝。'),
    el('div', {class:'still-studio'}, view, controls));
  update();
  queueMicrotask(async () => {
    notice.textContent = '正在載入房間…';
    const fail = () => {
      if (!visible()) return;
      roomApi?.dispose();
      roomApi = undefined;
      controls.disabled = true;
      notice.textContent = '這台裝置目前無法拍攝 3D。可到圖集看之前的截圖。';
    };
    try {
      const {mountRoom3D} = await loadModel();
      if (!visible()) return;
      roomApi = mountRoom3D(view, roomLook(draft, room), framing, room ? focusedRoomGeometry(room) : referenceRoom(),
        fail, 1, {mode:'orbit', time:light, lightsOn:light === 'night', materials:libraryMaterials(room),
          libraryModels:lib()?.MODELS, textureBase});
      if (await waitReady()) { notice.textContent = ''; update(); }
      else fail();
    } catch { fail(); }
  });
  return layout;
}

const PHOTO_DISCLAIMER = 'AI 完工模擬供材質與氛圍討論；尺寸以模型、施工圖及現場丈量為準。';
/** A photo action that is not open yet (E′): shown, never pressed. */
function comingSoon(name, className = 'button secondary', action = '') {
  const control = button([name, el('small', {class:'still-soon'}, '即將開放')], null, null, className);
  control.disabled = true;
  // An icon-only control says which action is coming, not just 「即將開放」.
  if (action) control.setAttribute('aria-label', action + ' 即將開放');
  return control;
}
/** The E′ demo pictures (示意): one generated photo series, the model side is its furnished stage without colour. */
function photoSamples() {
  const space = activeSpace();
  const scene = space?.room ?? draft.room ?? 0;
  return {model:roomScene(scene, stages.length - 2), photo:roomScene(scene), label:space?.name ?? activeRoomName(),
    style:roomEdits(space ?? null, draft).style?.name ?? looks[draft.style] ?? looks[0]};
}
function photoSampleTile() {
  const {photo, label} = photoSamples();
  return el('a', {href:modelStillsHref({panel:'sample'}), class:'still-sample-tile'}, el('img', {src:photo, alt:''}),
    el('strong', {class:'still-tag'}, label + '・示意'));
}

/** E′0 為什麼拍成照片, E′2 拍照中, E′3 跟模型對照, E′4 局部修改: demos (示意) that send nothing. */
function photoDemo(panel, params) {
  const sample = photoSamples();
  const modelImg = cls => el('img', {src:sample.model, alt:'', class:'still-model-img ' + (cls ?? '')});
  const photoImg = cls => el('img', {src:sample.photo, alt:'', class:cls ?? ''});
  const tag = (text, cls = '') => el('span', {class:'still-tag ' + cls}, text);
  const light = STILL_LIGHTS[params.get('light')] ?? STILL_LIGHTS.noon;
  if (panel === 'how') {
    const card = (eyebrow, title, text) => el('li', {}, el('small', {}, eyebrow), el('b', {}, title), el('p', {}, text));
    return el('div', {class:'still-how'},
      el('h2', {}, '3D 看位置，照片看感覺。'),
      el('p', {class:'muted'}, '3D 再好，看起來還是像模型。格局確定後，用同一個角度「拍成照片」：牆、門窗、家具位置都照模型，只把材質、光線、質感補成真的。'),
      el('div', {class:'still-how-pair'},
        el('figure', {}, modelImg(), tag('1　模型（你確定的格局）')),
        el('span', {class:'still-how-arrow'}, IC.arrow(), el('small', {}, '約 20 秒')),
        el('figure', {}, photoImg(), tag('2　照片（AI 完工模擬・示意）'))),
      el('ul', {class:'still-how-cards'},
        card('不變的', '幾何鎖住', '用同一個角度拍模型畫面、深度和線稿，只准改材質和光。'),
        card('會變的', '材質、光線、質感', '照你選的風格、白天／傍晚／夜晚、真實商品的材質。'),
        card('自動檢查', '跟模型比一比', '比對輪廓與家具位置；多了東西（植栽、擺飾）就標出來，一鍵拿掉。'),
        card('說清楚', '標「AI 模擬」', '照片給你看氛圍；尺寸、施工以模型和施工圖為準。')),
      el('p', {class:'still-how-foot'}, el('span', {}, el('b', {}, '從哪裡進來　'), '編輯完按「拍成高清照片」'),
        el('span', {}, el('b', {class:'still-red'}, '訂閱　'), '才能用：每月張數待定、整套圖集、局部修改・即將開放')),
      el('div', {class:'actions'}, el('a', {href:modelStillsHref(), class:'button primary'}, '去選角度')));
  }
  if (panel === 'rendering') {
    const angles = [...(params.get('angles') ?? 'A')].filter(key => Object.hasOwn(STILL_ANGLES, key));
    const shots = angles.length ? angles : ['A'];
    return el('div', {class:'still-studio still-demo'},
      el('figure', {class:'still-demo-stage'}, photoImg(), tag('示意', 'still-tag-corner'),
        el('div', {class:'still-render-chip', role:'status'}, el('span', {class:'still-spinner', 'aria-hidden':'true'}),
          el('b', {}, '正在把模型拍成照片'), el('small', {}, sample.label + '・1／' + shots.length)),
        el('a', {href:modelStillsHref({panel:'sample', light:params.get('light') ?? 'noon'}), class:'button primary still-render-next'},
          '拍好了，看照片（示意）', IC.arrow())),
      el('aside', {class:'still-controls still-render-panel'}, el('h2', {}, '進度'),
        el('ul', {class:'still-render-list'}, shots.map((angle, index) => el('li', {},
          modelImg(), el('span', {}, el('b', {}, sample.label + '・' + STILL_ANGLES[angle]), el('small', {}, index ? '排隊中' : '補上材質與光線')),
          !index && el('span', {class:'still-spinner', 'aria-hidden':'true'})))),
        el('ul', {class:'still-render-steps'},
          el('li', {class:'done'}, IC.check(), '從模型輸出畫面、深度和線稿'),
          el('li', {class:'now'}, el('span', {class:'still-spinner', 'aria-hidden':'true'}), '補上材質與光線'),
          el('li', {}, el('span', {class:'still-dot', 'aria-hidden':'true'}), '和模型比對，有沒有多東西')),
        el('p', {class:'muted'}, 'AI 照片即將開放；這是示意，沒有送出任何東西。')));
  }
  if (panel === 'sample') {
    const compare = el('figure', {class:'still-demo-stage still-compare', 'data-view':'split', style:'--still-split:42%'},
      photoImg(), el('div', {class:'still-compare-model'}, modelImg()),
      tag('模型', 'still-tag-left'), tag('照片・AI 模擬（示意）', 'still-tag-right'),
      el('input', {type:'range', min:0, max:100, value:42, class:'still-compare-range', 'aria-label':'模型和照片對照',
        oninput:event => compare.style.setProperty('--still-split', event.target.value + '%')}));
    const views = [['split', '左右對照'], ['photo', '照片'], ['model', '模型']].map(([key, name]) => button(name, event => {
      compare.dataset.view = key;
      for (const other of event.currentTarget.parentElement.children) other.setAttribute('aria-pressed', String(other === event.currentTarget));
    }, key === 'split', 'seg-btn'));
    const check = (ok, title, note) => el('li', {class:ok ? 'ok' : 'warn'}, el('span', {class:'still-check-mark', 'aria-hidden':'true'}, ok ? IC.check() : '!'),
      el('span', {}, el('b', {}, title), note && el('small', {}, note)), !ok && comingSoon('拿掉', 'text-link'));
    return el('div', {class:'still-studio still-demo'},
      el('div', {class:'still-demo-visual'},
        el('div', {class:'segmented still-tabs still-view-tabs still-wide-only', role:'group', 'aria-label':'怎麼看'}, views), compare,
        el('p', {class:'still-narrow-only still-compare-legend'}, el('span', {}, '← 模型'), el('span', {}, '照片・AI 模擬 →')),
        el('div', {class:'still-thumbs still-wide-only'}, el('span', {class:'still-thumb current'}, photoImg()),
          el('a', {href:modelStillsHref(), class:'still-thumb-add'}, '＋ 再拍一個角度'))),
      el('aside', {class:'still-controls still-sample-panel'},
        el('h2', {class:'still-wide-only'}, sample.label + '・' + light),
        el('p', {class:'muted still-wide-only'}, '照' + sample.style + '・示意'),
        el('h3', {}, '跟模型比一比'),
        el('ul', {class:'still-checks'}, check(true, '牆、窗、樑的位置一致'), check(true, '家具位置一致'), check(false, '多了一個抱枕', '模型裡沒有')),
        el('p', {class:'still-disclaimer-box'}, '這是 AI 完工模擬（示意），給你看材質和氛圍。紋理、反光、軟裝可能和實品不同；尺寸以模型和施工圖為準。'),
        el('div', {class:'still-panel-foot'}, comingSoon('下載'),
          el('a', {href:modelStillsHref({panel:'fix'}), class:'button secondary'}, el('span', {class:'still-wide-only'}, '局部'), '修改'),
          el('a', {href:modelStillsHref({panel:'album'}), class:'button primary'}, el('span', {class:'still-wide-only'}, '好，'), '下一張'))));
  }
  // fix: 局部修改 (E′4); the circle and the versions show how it will work, the change itself is 即將開放.
  const say = el('input', {type:'text', class:'still-say', 'aria-label':'要怎麼改', placeholder:'把這個抱枕拿掉'});
  const hints = ['拿掉', '換成真實商品', '燈光暖一點', '地板顏色淺一點'].map((text, index) => button(text, () => {
    say.value = text;
    say.focus({preventScroll:true});
  }, null, 'still-chip' + (index > 2 ? ' still-wide-only' : '')));
  const sayRow = el('div', {class:'still-say-row'}, say,
    comingSoon(IC.mic(), 'still-say-icon', '語音'), comingSoon(IC.arrow(), 'still-say-icon still-say-send', '送出'));
  return el('div', {class:'still-studio still-demo'},
    el('figure', {class:'still-demo-stage still-fix-stage'}, photoImg(),
      el('span', {class:'still-fix-ring', 'aria-hidden':'true'}, tag('圈起來的地方', 'still-wide-only')),
      tag('用手指圈起來', 'still-tag-corner still-narrow-only'),
      el('div', {class:'still-fix-tools still-wide-only', role:'group', 'aria-label':'圈選工具'},
        button('圈選', null, true, 'seg-btn'), comingSoon('擦掉', 'seg-btn'), comingSoon('復原', 'seg-btn'))),
    el('aside', {class:'still-controls still-fix-panel'},
      el('h2', {}, el('span', {class:'still-wide-only'}, '圈起來，'), '說要怎麼改 ', pill('即將開放', 'linen')),
      el('p', {class:'muted still-wide-only'}, '只改圈起來的地方，其他不動'),
      sayRow, el('div', {class:'still-chips'}, hints),
      el('h3', {class:'still-wide-only'}, '版本'),
      el('div', {class:'still-versions still-wide-only'},
        el('figure', {class:'current'}, photoImg(), tag('v1 原本')),
        el('figure', {class:'still-version-next'}, el('small', {}, '改好的 v2 會出現在這裡'))),
      el('div', {class:'still-panel-foot'},
        el('a', {href:modelStillsHref({panel:'sample'}), class:'button secondary still-wide-only'}, '用 v1'),
        comingSoon('用這版', 'button primary still-wide-only'), comingSoon('改這裡', 'button primary still-narrow-only'))));
}

function pricingPage() {
  const quick = draft.quickDesign === true;
  const feature = new URLSearchParams(location.hash.split('?')[1]).get('feature');
  const fromPhoto = quick && feature === 'photos';
  const annual = draft.planCycle === 'year';
  const close = planOrigin();
  const needsProject = close === 'billing' && !projects.get(projectId)?.isNew;
  const selectTier = index => () => {
    if (index === 0) return go(close);
    if (needsProject) return go('entry');
    putDraft('previewTier', planOptions[index].name);
    putDraft('planTier', index);
    putDraft('paidFrom', null);   // a new run through the paid steps: H2 goes back to the plans unless H1 is part of it
    // H1 (an account first) unless this device already signed in; then H2 (checkout). Both are demos.
    go(signedInHere() ? 'checkout' : 'signup');
  };
  // E1 (NP1_Pricing／NMP1_Pricing): prices stay the quick flow's placeholders on both branches (預估／年繳／待定).
  return el('section', {class:'pricing-shell plan-picker', ...(quick ? {'data-quick-plans':''} : {})},
    el('header', {class:'pricing-header'}, backToHome('pricing-brand'), el('a', {href:href(close),'aria-label':'關閉方案與價格'}, '×'),
      el('h1', {}, '選一個方案'),
      el('div', {class:'segmented',role:'group','aria-label':'付款週期'},
        [['month','月繳'],['year','年繳']].map(([key,name]) =>
          button(name, refresh(() => { putDraft('planCycle', key); }), draft.planCycle === key, 'seg-btn')))),
    el('div', {class:'pricing-select',role:'group','aria-label':'查看方案'}, planOptions.map(({name}, index) =>
      button(quick && index === 2 ? '設計師' : name, refresh(() => { putDraft('planTier', index); }), draft.planTier === index, 'secondary'))),
    fromPhoto && el('div', {class:'pricing-note'},
      el('p', {}, 'AI 完工照片尚未開放。免費方案可查看方案資訊，無法試拍 AI 照片。'),
      el('p', {}, draft.unlocked
        ? el('a', {class:'text-link', href:modelStillsHref({from:close})}, '從 3D 模型另存 JPG 截圖')
        : '進階試玩可另存 3D 模型 JPG 截圖。')),
    feature === 'checks' && el('p', {class:'pricing-note'}, '免費試玩可看本案的消防、建築法規和風水檢查明細。'),
    el('div', {class:'pricing-grid'}, planOptions.map(({name,description,features}, index) => {
      const amount = index === 0 ? 'NT$0' : index === 1 && !annual ? 'NT$200–300' : '待定';
      const actionLabel = quick ? ['開始使用', '升級進階', '設計師請看這裡'][index]
        : index === 0 ? '繼續免費使用' : '試玩' + name;
      const included = quick ? quickPlanFeatures[index] : features;
      return el('article', {class:'pricing-card'+(index === 1 ? ' featured' : '') + (index === 2 ? ' later' : ''),'data-active':String(index === draft.planTier)},
        el('h2', {}, name, index === 1 && pill('最多人選', 'red')), el('p', {}, description),
        el('p', {class:'plan-price'}, el('strong', {}, amount),
          el('small', {}, index === 1 && !annual ? '／月・預估' : index === 0 ? (annual ? '／年' : '／月') : '\u00a0')),
        button(needsProject && index > 0 ? '先建立空間' : actionLabel, selectTier(index), null, index === 1 ? 'primary' : 'secondary'),
        !quick && el('small', {class:'plan-trial-note'}, index === 0 ? '不用付費，現在就在用' : '免費試玩，不建立訂閱'),
        quick && index > 0 && el('p', {class:'plan-includes'}, index === 1 ? '免費的全部，再加上：' : '進階的全部，再加上：'),
        el('ul', {}, included.map(feature => el('li', {}, IC.check(), feature))),
        // Signed in, there is nothing to sign in to: the link goes to the plan and bills instead of checkout.
        quick && index === 0 && (signedInHere()
          ? el('a', {class:'plan-foot-link', href:href('billing')}, '已經有方案了？方案與帳單')
          : el('a', {class:'plan-foot-link', href:href('signup')}, '已經有方案了？登入')),
        quick && index === 1 && el('details', {class:'plan-policy'},
          el('summary', {}, '取消規則'),
          el('small', {}, '試玩無須取消。正式收費與取消條款待定。')),
        quick && index === 2 && el('a', {class:'plan-foot-link', href:'#homes?section=help'}, '聯絡我們'),
        !quick && index === 2 && el('small', {}, '試玩可體驗進階功能。'));
    })),
    el('p', {class:'pricing-note'}, quick
      ? el('span', {}, el('span', {class:'plan-note-wide'}, '價格待成本試算後定案。初步報價不是正式報價；施工圖由設計師檢查，現場丈量後完成。隨時可以取消。'),
        el('span', {class:'plan-note-narrow'}, '價格待定。隨時可以取消。'))
      : '價格待定。試玩不收費，也不會建立訂閱。施工圖須經設計師覆核與現場丈量。'));
}

// What the furniture list (D1) just changed, said once on that page; not part of the design.
let materialsNote = {project:null, version:0, text:''};
/* ---- H1 account first, H2 checkout, C2 "opened" over the editor. All demos: no sign-in and no payment is sent. ---- */
// Signed in means the sign-in is stored: this home is claimed in the store (SPEC G3). The example is nobody's home
// and is never stored, so there the demo sign-in of this visit is all there is.
const signedInHere = () => { const project = projects.get(projectId); return project?.isNew ? Boolean(project.claimed) : Boolean(draft.signedIn); };
let justOpened = null;   // the project and deadline for its one-time C2 layer
let fullEditorProject = null;   // E3: the project whose quick-flow editor shows every tool (更多 → 所有工具)
let teamNote = '';   // said when a fourth team is tried (C5)
const paidTier = () => planOptions.find(option => option.name === draft.previewTier) ?? planOptions[1];
/** What the homeowner takes into the account (NU1): the room and its style, then its quote and its size, as they made it. */
function designCarry() {
  const space = activeSpace();
  const size = space ? focusedRoomGeometry(space) : referenceRoom();
  const metres = value => Math.round(value * 100) / 100;   // the size form takes centimetres
  return [activeRoomName() + '・' + roomStyleLabel(space), estimate() + '・' + metres(size.w) + ' × ' + metres(size.d) + ' 公尺'];
}
/** The way back from H1／H2 (NU1／NU2 「‹ 回方案」): the plans of this home, opened from where they were opened before. */
const backToPlans = (className, label = '回方案') => el('a', {href:href('pricing'), class:className, 'aria-label':label},
  el('span', {'aria-hidden':'true'}, '‹'), el('span', {class:'paid-back-label'}, ' ' + label));
const paidCount = step => paidTier().name + '方案・第 ' + step + ' 步／2';
// Said under the main action of both steps: this is a demo (the boards' terms and card-processor lines would not be true here).
const paidDemoNote = () => el('small', {class:'paid-demo-note'}, '示意流程：不會建立帳號，也不會扣款。');
let signupVisit = null;   // one stay on H1 for one home; render() ends it when another page or home is shown
/* ---- H1 (NU1／NMU1): a photo on the left (on top on a phone), the three ways in on the right. ---- */
function signupPage() {
  const visit = signupVisit ??= {project:projectId, state:'idle'};
  const waiting = visit.state === 'waiting';
  const slow = visit.state === 'slow';
  const failed = visit.state === 'failed';
  const status = el('p', {class:'paid-step-status', role:failed ? 'alert' : 'status'},
    slow ? '儲存比平常久。你可以繼續等，或重新載入這個設計再試。' : waiting ? '正在把這台裝置的作品帶進帳號…' : failed ? '現在存不進這台裝置，作品還沒帶進帳號。請再試一次。' : '');
  const signIn = way => async () => {
    if (visit !== signupVisit || visit.state === 'waiting') return;
    visit.state = 'waiting';
    visit.way = way ?? visit.way ?? 'LINE';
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
    putDraft('signedIn', true);
    putDraft('paidFrom', 'signup');
    rememberDemoSignIn(visit.way);
    saveProjects();
    go('checkout');
  };
  const [carryTitle, carryDetail] = designCarry();
  const photo = projectPhoto(stages.length - 1, draft);
  return el('div', {class:'paid-board paid-step paid-signup'},
    el('div', {class:'paid-photo', style:'background-image:url("' + photo + '")'}, backToPlans('paid-back')),
    el('section', {class:'paid-panel', 'aria-labelledby':'paid-step-title'},
      el('div', {class:'paid-brand'}, brandMark(30), el('span', {class:'paid-step-count'}, paidCount(1))),
      el('div', {class:'paid-main'},
        el('h1', {id:'paid-step-title'}, '先建立帳號，再升級'),
        el('p', {class:'paid-lead'}, '訂閱後的編輯、版本和施工圖，都要存在你的帳號裡。剛剛做的設計會一起帶進去。'),
        status,
        slow ? button('重新載入再試一次', () => location.reload(), null, 'button primary') : !waiting && el('div', {class:'paid-step-choices', role:'group', 'aria-label':failed ? '重試建立帳號' : '建立帳號的方式'},
          failed ? button('再試一次', signIn(), null, 'button primary') : [
            button('用 LINE 繼續', signIn('LINE'), null, 'button primary paid-line'),
            button('用 Google 繼續', signIn('Google'), null, 'button secondary'),
            button('用 Email 繼續', signIn('Email'), null, 'button secondary')]),
        paidDemoNote()),
      el('div', {class:'paid-step-carry'},
        el('img', {src:photo, alt:'', class:'paid-carry-thumb'}),
        el('span', {}, el('small', {}, '會一起帶進帳號'), el('strong', {}, carryTitle), el('small', {class:'paid-carry-detail'}, carryDetail)))));
}
const PAY_METHODS = ['信用卡', 'LINE Pay', 'Apple Pay'];
/* ---- H2 (NU2／NMU2): the plan and what it opens on the left, the payment on the right. A demo: no card is asked for. ---- */
function checkoutPage() {
  if (!signedInHere()) { location.replace(href('signup')); return el('section', {}); }
  const tier = paidTier(), annual = draft.planCycle === 'year';
  const quick = draft.quickDesign === true;
  const method = PAY_METHODS.includes(draft.payMethod) ? draft.payMethod : PAY_METHODS[0];
  const pay = () => {
    // A demo: nothing is sent anywhere. The plan opens for this home and the editor says so once (C2).
    putDraft('unlocked', true);
    justOpened = {project:projectId, until:null};   // the three seconds start once the layer is on screen
    go('edit');
  };
  // The prices are not decided: the quick flow's words (SPEC 12/08), 「待定」 for a year.
  const price = annual ? ['待定', ''] : ['NT$200–300', '／月・預估'];
  const way = demoSignInWay();
  const field = (label, shown, className = '') => el('div', {class:'paid-field ' + className},
    el('span', {class:'paid-field-label'}, label), el('span', {class:'paid-field-box', role:'img', 'aria-label':label + '：示意，不用填'}, shown));
  return el('div', {class:'paid-board paid-step paid-checkout'},
    el('section', {class:'paid-plan', 'aria-label':'方案'},
      backToPlans('paid-back'),
      el('span', {class:'paid-step-count'}, paidCount(2)),
      el('div', {class:'paid-plan-row'}, el('b', {}, tier.name), el('span', {class:'paid-cycle'}, annual ? '年繳' : '月繳'),
        el('b', {class:'paid-price'}, price[0]), price[1] && el('span', {class:'paid-unit'}, price[1])),
      el('ul', {class:'paid-features'}, (quick ? quickPlanFeatures[1] : tier.features).slice(0, 4).map(item => el('li', {}, IC.check(), el('span', {}, item)))),
      el('p', {class:'paid-step-demo'}, '這是進階試玩，無需付款，也不會寄發票。')),
    el('section', {class:'paid-panel', 'aria-labelledby':'paid-step-title'},
      el('div', {class:'paid-who'}, el('span', {class:'home-avatar', 'aria-hidden':'true'}, '你'),
        el('span', {}, way ? '已用 ' + way + ' 登入（示意）' : '已登入（示意）')),
      el('h1', {id:'paid-step-title'}, '付款'),
      el('fieldset', {class:'paid-step-methods'}, el('legend', {class:'paid-sr'}, '示意付款方式'),
        PAY_METHODS.map(name => el('label', {},
          el('input', {type:'radio', name:'pay-method', value:name, ...(name === method ? {checked:''} : {}),
            onchange:() => { putDraft('payMethod', name); saveProjects(); render(false); screen.querySelector('input[name=pay-method][value="' + name + '"]')?.focus({preventScroll:true}); }}), el('span', {}, name)))),
      method === '信用卡'
        ? [field('卡號', '•••• •••• •••• ••••'), el('div', {class:'paid-field-pair'}, field('到期日', '月／年'), field('安全碼', '•••'))]
        : el('p', {class:'paid-method-note'}, '示意：不會轉到 ' + method + '，按下面的按鈕直接開始試玩。'),
      el('label', {class:'paid-field paid-step-invoice'}, el('span', {class:'paid-field-label'}, '電子發票'),
        el('span', {class:'paid-field-box'},
          el('input', {type:'checkbox', 'aria-label':'電子發票（示意）', ...(draft.payInvoice !== false ? {checked:''} : {}),
            onchange:event => { putDraft('payInvoice', event.target.checked); saveProjects(); }}),
          el('span', {}, '手機條碼載具'))),
      el('div', {class:'paid-cta'}, button('開啟進階試玩，開始編輯', pay, null, 'button primary'), paidDemoNote())));
}
/** The older demo advances after three seconds. The quick flow waits for its main action. */
function openedLayer() {
  const quick = draft.quickDesign === true;
  const layer = el('dialog', {class:'opened-layer', 'aria-labelledby':'opened-layer-title', ...(quick ? {'data-quick-open':''} : {})});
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
  if (!quick && !justOpened.paused) {
    if (justOpened.until != null) countdown();
    else requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!layer.isConnected || !justOpened || justOpened.paused) return;
      justOpened.until = performance.now() + 3000;
      countdown();
    }));
  }
  if (!quick && phone()) layer.append(el('div', {class:'opened-layer-visual'},
    el('img', {src:projectPhoto(), alt:activeRoomName() + '風格參考照'}),
    pill('已打開', 'linen')));
  const features = quick
    // E2 (N49_Unlocked／NM085_Unlocked): the board's three rows, each name over its line.
    ? [['換家具', '點任何家具，換成素材庫裡的真實商品', true, IC.sofa], ['高清照片', '不同角度、高解析度', false, IC.camera], ['施工圖', '改好之後產出', true, IC.pen]]
    : ['自己動手改', '詳細風水規劃', '完整施工平面圖'].map(name => [name, '', true]);
  layer.append(el('div', {class:'opened-layer-card'},
    el('h2', {id:'opened-layer-title'}, quick ? '試玩開好了，開始變成你的。' : '已打開'),
    !quick && phone() && el('p', {}, '現在可以把它變成你的。'),
    el('ul', {class:'feature-list'}, features.map(([name, description, ready, icon]) =>
      el('li', {}, icon && el('span', {class:'feature-ic ink', 'aria-hidden':'true'}, icon()),
        el('span', {}, el('b', {}, name), description && el('small', {}, description)),
        pill(ready ? (quick ? '已打開' : '已開啟') : (quick ? '即將開放' : '準備中'), ready ? (quick ? 'green' : 'red') : 'linen')))),
    button(quick ? '開始換家具' : '開始編輯', close, null, 'button primary')));
  return layer;
}

function browsePage() {
  const params = new URLSearchParams(location.hash.split('?')[1]);
  const from = params.get('from') === 'result' && projects.get(params.get('project'));
  const home = from?.isNew && from.draft.quickDesign ? from : null;
  const view = params.get('view');
  const back = home ? href('result', home.id) + (['orbit','home','plan','walk'].includes(view) ? '&view=' + view : '') : '#entry';
  const grid = el('div', {class:'style-case-grid'});
  const status = el('p', {class:'style-case-count', role:'status'});
  const filters = {style:'', space:''};
  const readyFilters = [];
  const apply = index => {
    if (!home) return beginQuickSample(index);
    if (projects.get(home.id) !== home) return;
    home.draft.designStylesMode = 'lead';
    pickLooks(home.draft, [{index, weight:100}]);
    saveProjects([], home);
    location.hash = back;
  };
  const filterGroup = (key, label, all, values) => {
    const options = ['', ...new Set(values)].map(value => {
      const control = button(value || all, () => {
        filters[key] = value;
        updateCases();
      }, !value, 'button secondary');
      readyFilters.push({key,value,control});
      return control;
    });
    return el('div', {class:'style-case-filter'},
      el('strong', {}, label), el('div', {class:'style-case-options', role:'group', 'aria-label':label}, options));
  };
  function updateCases() {
    for (const {key,value,control} of readyFilters) control.setAttribute('aria-pressed', String(filters[key] === value));
    const visible = STYLE_CASES.filter(item => (!filters.style || item.tags.includes(filters.style)) &&
      (!filters.space || item.space === filters.space));
    status.textContent = visible.length ? visible.length + ' 款案例' : '這組條件目前沒有案例';
    grid.replaceChildren(...visible.map(item => el('article', {class:'style-case-card'},
      // The case's own room's photo of the look, else its board (never another room's photo: QA #161).
      styleVisual(item.index, {roomType:item.space, alt:item.name + '風格參考', loading:'lazy'}),
      el('div', {class:'style-case-info'},
        el('small', {}, item.space + '・' + item.tags.join('／')),
        el('h3', {}, item.title, '・', item.name),
        el('p', {}, item.note),
        el('div', {class:'style-case-card-footer'},
          svg(swatchSvg(styleSwatches(item.index), 14)),
          el('button', {type:'button', class:'button secondary',
            'aria-label':(home ? '套用' : '用') + item.name + (home ? '到目前空間' : '開始'), onclick:() => apply(item.index)},
          home ? '套用到目前空間' : '用這款開始'))))));
    if (!visible.length) grid.append(button('清除篩選', () => {
      filters.style = filters.space = '';
      updateCases();
      readyFilters[0].control.focus({preventScroll:true});
    }, null, 'button secondary'));
  }
  const original = el('section', {class:'style-case-gallery', 'aria-labelledby':'style-case-title'},
    el('h2', {id:'style-case-title'}, '原創風格案例'),
    el('p', {}, home ? '套用案例的材質與配色，沿用目前的格局。' : '選一款風格，先套用到範例平面圖。'),
    filterGroup('style', '風格', '全部風格', STYLE_CASES.flatMap(item => item.tags)),
    filterGroup('space', '空間', '全部空間', STYLE_CASES.map(item => item.space)),
    status, grid);
  updateCases();

  return el('div', {class:'browse-shell'},
    el('header', {class:'browse-top'},
      el('nav', {class:'browse-back', 'aria-label':'返回'},
        backToHome(), home && el('a', {href:back, class:'button secondary'}, '返回目前空間')),
      accountMenu()),
    el('div', {class:'browse-head'},
      el('h1', {}, '逛範例，找喜歡的風格。'),
      !home && el('label', {class:'browse-cta'},
        el('input', {type:'file', accept:uploadTypes, 'aria-label':'用我家試試看', onchange:event => {
          const file = event.target.files[0];
          if (file) stageSource(/\.(?:usdz|ply|obj|e57|las|glb)$/i.test(file.name) ? 'LiDAR 掃描檔' : '平面圖', file, true);
        }}),
        '用我家試試看', el('span', {class:'cta-icon', 'aria-hidden':'true'}, IC.upload()))),
    original,
    !home && el('section', {class:'browse-existing', 'aria-labelledby':'browse-existing-title'},
      el('h2', {id:'browse-existing-title'}, '實際操作範例'),
      el('div', {class:'browse-bento'}, browseHomes.map(([id, , , areaLabel, lookLabel, thumb]) =>
        el('a', {href:href('result', id), class:'browse-card'},
          el('img', {src:thumb, alt:'', loading:'lazy'}),
          el('em', {class:'sample-tag'}, '範例'),
          el('span', {}, areaLabel), el('strong', {}, lookLabel)))),
      el('small', {}, '房間配置與報價為示意。')));
}

const teamDemoSize = roomSize({len:5.6,wid:4.7,height:2.8}, 0);
const teamDemoPlan = () => el('img', {class:'team-demo-plan-view', alt:'試用客廳平面',
  src:'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(roomReferencePlan(teamDemoSize, STYLES.muji, false, true))});
function teamDemoModel() {
  const notice = el('small', {role:'status'}, '載入試用 3D');
  const host = el('div', {class:'team-demo-model reference-stage'}, teamDemoPlan(), notice);
  const fallback = () => {
    if (!host.isConnected) return;
    scene?.dispose();
    scene = undefined;
    delete host.dataset.ready;
    notice.textContent = '無法開啟 3D，目前顯示試用平面。';
  };
  queueMicrotask(async () => {
    try {
      const {mountRoom3D} = await loadModel();
      if (!host.isConnected) return;
      scene = mountRoom3D(host, STYLES.muji, 'A', teamDemoSize, fallback);
    } catch { fallback(); }
  });
  return host;
}
const renderTeamDemo = createTeamDemo({
  el, button, pill, mark:brandMark, redraw:() => render(false), model:teamDemoModel, plan:teamDemoPlan,
  account:() => ({name:accountProject()?.claimed ? '本機保存' : '訪客', detail:'此裝置'}), // same card as accountPage
});
function teamDemoPage(page) {
  const params = new URLSearchParams(location.hash.split('?')[1]);
  return renderTeamDemo(page, {
    projectId:params.get('project'), from:params.get('from') ?? 'homes', side:params.get('as'), code:params.get('code') ?? '',
  });
}

const pages = {
  ...Object.fromEntries(TEAM_DEMO_ROUTES.map(page => [page, () => teamDemoPage(page)])),
  'capture-start': captureStartPage,
  where: wherePage,
  entry: () => quickFlow() ? entryHomePage() : el('section', {class:'hero', 'aria-labelledby':'entry-title'},
    el('header', {class:'hero-header'},
      el('a', {href:'#entry', 'aria-label':'首頁'}, brandMark(30)),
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
  'model-stills': modelStillsPage,
  signup: signupPage,
  checkout: checkoutPage,
  sketching: () => focusedProgress(true),
  heard: heardPage,
  pick: pickPage,
  'plan-check': planCheckPage,
  styles: stylesPage,
  'first-draft': firstDraftPage,
  gather: gatherPage,
  'size-guess': sizeGuessPage,
  'photo-album': photoAlbumPage,
  composing: composingPage,
  impression: impressionPage,
  'layout-preview': layoutPreviewPage,

  homes: homesPage,
  home: homePage,
  members: membersPage,
  billing: billingPage,
  settings: settingsPage,

  browse: browsePage,

  tool: () => {
    const cmp = compareWidget(roomScene(0, 0), roomScene(0), '裝好', 46);
    return el('div', {class:'tool-shell tool-page'},
      el('div', {class:'tool-left'},
        backToHome(),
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
      if (!draft.photos[current]) changeDraft($draft => ($draft.photos[current] = shots[current] + '（示意拍攝）'));
      putDraft('shot', Math.min(shots.length - 1, current + 1));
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
            el('button', {type:'button', onclick:refresh(() => { putDraft('shot', i); })},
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
              changeDraft($draft => ($draft.photos[draft.shot] = file.name));
              putDraft('shot', Math.min(shots.length - 1, draft.shot + 1));
              render(false);
            }})),
          el('button', {type:'button', class:'camera-shutter', 'aria-label':'拍攝第 ' + (current + 1) + ' 張：' + shots[current], onclick:captureNext}),
          el('a', {href:href(!space && draft.photos.some(Boolean) ? 'scanning' : closeTarget), class:'camera-done',
            onclick:space ? () => { putDraft('photos', []); putDraft('shot', 0); } : usePhotos}, '拍完了'))));
  },

  scanning: scanningPage,

  read: () => {
    const supplementalPhotos = () => draft.supplementalPhotos.length > 0 && el('small', {role:'status'},
      '補充照片（僅記錄檔名）：' + draft.supplementalPhotos.join('、'));
    const mepNote = () => draft.mepFile && el('small', {role:'status', tabindex:'-1', 'data-mep-file':''}, '已選機電圖：' + draft.mepFile + '（僅記錄檔名）');
    const ageGroup = () => el('div', {class:'actions', role:'group', 'aria-label':'屋型（影響報價）'},
      ['預售屋', '新成屋', '中古屋'].map(name => button(name, refresh(() => { putDraft('houseAge', name); }), draft.houseAge === name, 'pill-btn')));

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
                ['落地窗', '半窗', '開放通道'].map(name => button(name, refresh(() => { putDraft('windowType', name); }), draft.windowType === name, 'seg-btn')))),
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
              button(text, refresh(() => { putDraft('filter', key); }), draft.filter === key, 'seg-btn'))),
          detailRows(fields.filter(([,, state]) => !draft.filter || state === draft.filter)),
          draft.conditions && el('small', {}, '已補備註：' + draft.conditions),
          mepNote(),
          supplementalPhotos(),
          actions(
            link('＋ 再拍幾張', 'camera', 'button pill-btn'),
            picker('＋ 上傳機電圖', {accept:'image/*,.pdf'}, event => upload(event, false)),
            link('直接填', 'conditions', 'button pill-btn')),
          el('details', {class:'cost-details', ...(draft.editRoomSize ? {open:''} : {}),
            ontoggle:event => { if (event.currentTarget.isConnected) putDraft('editRoomSize', event.currentTarget.open); }},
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
            oninput:event => { putDraft('conditions', event.target.value); }}, draft.conditions || '')),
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
            oninput:event => { putDraft('note', event.target.value); }}, draft.note),
          el('div', {class:'quick-box-foot'},
            picker('＋ 參考圖', {accept:'image/*', multiple:''}, event => {
              putDraft('refs', Array.from(event.target.files, f => f.name).join('、'));
              render(false);
            }))),
        el('b', {style:'font-size:14px'}, '參考圖' + (draft.refs ? '（已選：' + draft.refs + '）' : ' 3 張（示意）')),
        el('div', {class:'ref-grid'},
          el('div', {class:'ref-thumb'}, el('img', {src:'./imagery/hq-living-green.jpg', alt:''})),
          el('div', {class:'ref-thumb'}, el('img', {src:'./imagery/hq-living-fog.jpg', alt:''})),
          el('div', {class:'ref-thumb'}, el('img', {src:'./imagery/hq-dining.jpg', alt:''})),
          el('label', {class:'ref-add picker'}, '＋', el('input', {type:'file', accept:'image/*', multiple:'', 'aria-label':'加參考圖', onchange:event => {
            putDraft('refs', Array.from(event.target.files, f => f.name).join('、'));
            render(false);
          }}))),
        liangBubble('我聽到的是這樣，不對的點掉就好：'),
        el('div', {class:'actions', role:'group', 'aria-label':'聽到的偏好'}, briefTags.map(tag =>
          button(tag, refresh(() => {
            putDraft('tags', draft.tags.includes(tag) ? draft.tags.filter(v => v !== tag) : [...draft.tags, tag]);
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
        el('a', {href:href('result'),class:'button primary',onclick:() => { putDraft('resultView', '等角'); }}, '看成品與報價'),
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
    (draft.resultView ?? putDraft('resultView', '等角'));
    return workspaceGrid(
      preview({topPill:looks[draft.style], hotspots:draft.room === 0, viewKey:'resultView', resultViews:true, cover:true}),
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
      const spaces = namedProjectSpaces();
      const costs = projectCostItems();
      const select = index => {
        putDraft('activeSpace', index);
        useSelectedSpace();
        render(false);
      };
      const viewKey = 'wholeQuoteView';
      const quoteView = draft[viewKey] ?? putDraft(viewKey, draft.quickDesign ? '等角' : '平面');
      const showHome = quoteView === '等角' && homeOverviewAvailable();
      const previewStage = quoteView === '平面'
        ? projectReviewPlan({topPill:activeRoomName() + '・本案平面', whole:draft.quickDesign === true})
        : quoteView === '實景' ? preview({viewKey, topPill:activeRoomName()})
          : showHome ? homeOverview({onPick:select, className:'whole-quote-overview'})
            : activeSpace()?.room == null
              ? projectReviewPlan({topPill:activeRoomName() + '・本案平面', whole:true})
              : preview({viewKey, topPill:activeRoomName()});
      const details = costs.length ? costDetails('本案工項明細', costs) : null;
      const locationParams = new URLSearchParams(location.hash.split('?')[1]);
      const fromEditor = draft.unlocked && locationParams.get('from') === 'edit';
      if (details && locationParams.get('detail') === '1') details.open = true;
      // F1 (N45/NM0453) has no 「本案工項明細 ▾」 row: on the quick design the list shows only once asked for
      // (「看報價明細」 here or on the result page). Folding it leaves 「看報價明細」 in its place to open it again
      // (a phone has that button in the footer already).
      const reopen = details && draft.quickDesign
        && el('button', {type:'button', class:'text-link whole-quote-reopen', hidden:'', onclick:() => openDetails()}, '看報價明細');
      if (reopen) {
        details.hidden = !details.open;
        details.addEventListener('toggle', () => {
          if (details.open) return;
          // WebKit does not focus a clicked <summary>, so focus already on <body> moves too.
          const hadFocus = details.contains(document.activeElement) || document.activeElement === document.body;
          details.hidden = true;
          reopen.hidden = false;
          if (!hadFocus) return;
          // A phone hides the in-place link (the footer has 看報價明細), so focus goes there instead of falling to <body>.
          const footerDetails = details.closest('[data-panel="whole"]')?.querySelector('.panel-footer .whole-quote-details');
          (reopen.getClientRects().length || !footerDetails ? reopen : footerDetails).focus({preventScroll:true});
        });
      }
      const openDetails = () => {
        details.hidden = false;
        if (reopen) reopen.hidden = true;
        details.open = true;
        details.querySelector('summary').focus();
        details.scrollIntoView({block:'start'});
      };
      // F1 (N45/NM0453): the picture in a rounded card with the rooms along its foot, the rooms on one line each,
      // the total at the foot of the panel, then 「下一間」 and the next step. The work items sit under the rooms.
      const next = spaces[(spaces.indexOf(activeSpace()) + 1) % spaces.length] ?? spaces[0];
      const pickRoom = index => { if (showHome) putDraft(viewKey, '實景'); select(index); };
      const editHref = href('edit') + (fromEditor && locationParams.get('room') ? '&room=' + encodeURIComponent(locationParams.get('room')) : '');
      return workspaceGrid(el('div', {class:'hub-stage whole-stage whole-quote-stage'},
        el('div', {class:'segmented whole-quote-views', role:'group', 'aria-label':'整戶報價檢視'},
          previewViews.map(view => button(view, refresh(() => { putDraft(viewKey, view); }), quoteView === view, 'seg-btn'))),
        previewStage,
        spaces.length > 1 && el('div', {class:'whole-quote-tabs', role:'group', 'aria-label':'切換房間'},
          button('整戶', refresh(() => { putDraft(viewKey, '等角'); }), showHome, 'whole-quote-tab'),
          spaces.map(space => button(space.name, () => pickRoom(draft.spaces.indexOf(space)),
            !showHome && draft.spaces.indexOf(space) === draft.activeSpace, 'whole-quote-tab')))),
        workPanel({page:'whole', addon:!draft.quickDesign, back:fromEditor ? 'edit' : 'project',
          ...(fromEditor && {backLabel:'回編輯', backRoom:locationParams.get('room')}),
          extraClass:'whole-quote-panel',
          // NM0453 titles the phone sheet 「整戶報價」; N45 keeps the longer line.
          titleText:draft.quickDesign ? [el('span', {class:'whole-title-wide'}, '一間一間看，整戶一起算'), el('span', {class:'whole-title-phone'}, '整戶報價')] : '本案空間清單',
          body:[
            draft.quickDesign && spaces.length > 1 && liangBubble('點房間切換。整戶報價是每一間的暫估加總出來的。'),
            el('div', {class:'stack whole-quote-rooms'}, spaces.map(space => {
              const index = draft.spaces.indexOf(space);
              const size = focusedRoomGeometry(space);
              return el('button', {type:'button', class:'whole-room-row', 'aria-pressed':String(index === draft.activeSpace),
                onclick:() => select(index)},
                el('b', {}, space.name), el('small', {}, floorAreaPing(size) + ' 坪'),
                el('span', {}, estimateRange(quotedRoomCosts(space, size))));
            })),
            details, reopen,
            details && !draft.quickDesign && link('回家具與材質', 'materials', 'text-link'),
            el('div', {class:'whole-total-box'},
              el('small', {}, '本案已估價空間・示意總額'), el('strong', {}, estimateRange(costs))),
          ],
          footer:[spaces.length > 1
              ? button('下一間：' + next.name, () => pickRoom(draft.spaces.indexOf(next)), null, 'button secondary whole-quote-next-room')
              : details ? button('看報價明細', openDetails, null, 'button secondary whole-quote-more') : link('回家具與材質', 'materials', 'button secondary'),
            draft.unlocked ? el('a', {href:editHref, class:'button primary whole-quote-next'}, '繼續編輯') : link('解鎖精修與施工', 'unlock', 'button premium-action whole-quote-next'),
            // NM0453: on a phone the sheet ends with 「看報價明細」 alone (CSS shows it there and hides the two above).
            spaces.length > 1 && details && button('看報價明細', openDetails, null, 'button primary whole-quote-details')],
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
    // #179: outside the living room the featured piece (roomOptions) is a 示意款: its picture is rendered from its 3D model.
    const sampleKey = ['', 'dtable', 'counter', 'vanity', 'bed', 'vanity', 'desk', 'bed'][draft.room];
    // It shows the piece's first style, so its text names the piece, not the style picked; a file that fails to load
    // falls back to the plain note.
    const noPicture = () => el('span', {class:'no-product-picture'}, '示意款・沒有商品圖');
    const samplePicture = () => piecePicture(sampleKey, 0)
      ? el('img', {class:'piece-picture', src:piecePicture(sampleKey, 0), alt:piecesFor(PIECE_PICTURES[sampleKey])[sampleKey].label + '的示意模型圖',
        onerror:event => event.currentTarget.replaceWith(noPicture())})
      : noPicture();
    // A piece that was taken out of the room has nothing to show or to change here; a piece locked in the editor is shown
    // but not changed from here.
    const gone = isLiving && (!piece || piece.removed);
    const blocked = !isLiving ? '' : gone ? '房內沒有' + activeItem.label
      : roomEdits(space).locked.includes(piece.key) ? '這件家具在編輯頁鎖定了，解除鎖定後才能換。' : '';
    let options = [['省一點', undefined, blocked || '沒有更省的合適款'], ['好一點', undefined, blocked || '沒有更好的合適款']], catalogueNote = '';
    if (piece && !blocked) {
      // Asked once: a catalogue that does not answer is said on the page and tried again only with the button below.
      if (!designServiceOff && !furnitureCatalogCache.has(piece.key) && !furnitureCatalogState.get(piece.key)) loadFurnitureCatalog(piece.key);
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
      // A home saved with the older price step: the first product in this room ends it here, and the note says so, or the
      // difference would not add up.
      const oldStep = !roomEdits(space).curatedItems?.length && tierOptions.find(option => option.key === draft.materialTier && option.key !== 'base');
      const note = swap.apply();
      putDraft('view', '等角');   // the room itself with the product in it, not the style reference photo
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
        onSpot: key => { putDraft('libItem', key); render(false); },
      }),
      workPanel({
        page:'materials', addon:true, back:draft.materialsReturn === 'edit' ? 'edit' : 'project',
        // The pieces here are samples and trial products, so the title says so instead of the board's 「是真的買得到的」.
        titleText:isLiving ? activeItem.label + '的規格示例' : name + '用到的', headerRight:projectSpacePicker(),
        body:[
          // The dots on the picture exist only on the reference photo, and on a phone its controls cover the sofa's dot:
          // the pieces can also be picked here.
          isLiving && (phone() || draft.view !== '實景') && el('div', {class:'segmented', role:'group', 'aria-label':'選擇客廳家具'},
            livingFurniture.map(f => button(f.label, refresh(() => { putDraft('libItem', f.key); }), draft.libItem === f.key, 'seg-btn'))),
          gone && el('div', {class:'product-spotlight no-piece', role:'status'},
            el('div', {class:'spot-meta'}, el('b', {}, '房內沒有' + activeItem.label),
              el('small', {}, '這件家具已在編輯頁拿掉。放回之後，這裡才有它的規格和可以換的款。'))),
          !gone && el('div', {class:'product-spotlight'},
            el('span', {class:'spot-img product-picture'}, isLiving ? picture(row?.productId, row?.name) : samplePicture()),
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
                if (changedRoom()) changeDraft($draft => $draft.changedRooms.delete(draft.room));
                else changeDraft($draft => $draft.changedRooms.add(draft.room));
                bumpDraft('layoutVersion');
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
      val => { putDraft('compareSplit', val); },
    );
    const steps = stages.map((name, i) =>
      el('button', {type:'button', class:'stage-step-btn', 'aria-pressed':String(i === stageIdx), onclick:() => show(i)},
        el('span', {class:'stage-step-num'}, String(i + 1)),
        el('span', {style:'display:flex;flex-direction:column;line-height:1.4'}, el('b', {}, name), el('small', {}, (draft.room === 0 ? stageNotes : genericStageNotes)[i]))));
    // One step at a time on the same picture frame: only the finished side changes, the camera never does.
    const show = index => {
      if (index === draft.comparisonStage) return;
      putDraft('comparisonStage', index);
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
              onclick:refresh(() => { changeDraft($draft => ($draft.quizAnswers[step] = i)); })},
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
    const openN = openFindings(findings, 'c:');
    const missN = findings.filter(i => ['待補資料', '待覆核'].includes(i.status)).length;
    const okN = findings.filter(i => i.status === '沒問題').length;
    const groups = [['open', '要處理', openN], ['missing', '待補', missN], ['ok', '沒問題', okN]];
    const shown = putDraft('regFilter', reviewGroup(groups, draft.regFilter, findings, 'c:'));
    const pins = shownFindings(findings, shown).map((item, idx) => item.pin && [item.pin[0], item.pin[1], String(idx + 1),
      item.status === '沒問題' ? 'green' : item.status === '待補資料' ? 'linen' : 'red']).filter(Boolean).slice(0, 3);
    return workspaceGrid(
      projectReviewPlan({topPill:'檢核對象：目前的設計（第 ' + draft.layoutVersion + ' 版）', pins, marks:draft.changes, whole:draft.quickDesign === true}),
      workPanel({
        page:'compliance', addon:true, back:'edit', titleText:'逐條檢核，附來源',
        body:[
          el('div', {class:'panel-note'}, IC.shield(), '檢核對象是目前的設計。法規檢查會提出建議，由你決定是否回編輯採納。'),
          el('div', {class:'segmented', role:'group', 'aria-label':'法規篩選'}, groups.map(([k, t, n]) =>
            button(t + ' ' + n, refresh(() => { putDraft('regFilter', k); }), shown === k, 'seg-btn'))),
          el('small', {role:'status', class:/不處理|待覆核/.test(findingCounts(findings, 'c:')) ? null : 'review-counts'}, findingCounts(findings, 'c:')),
          ...findingList(findings, 'c:', shown),
          el('small', {}, '提醒，不是合格判定。以上皆為示意結果，交付前由專業人員複核。'),
        ],
        footer:[link('回你的家', 'edit', 'button secondary'), link('回編輯', 'edit', 'button primary')],
      }));
  },

  feng: () => {
    const findings = fengFindings();
    const openN = openFindings(findings, 'f:');
    const okN = findings.filter(i => i.status === '沒問題').length;
    const missN = findings.filter(i => ['待補資料', '待覆核'].includes(i.status)).length;
    const groups = [['open', '要處理', openN], ['ok', '沒問題', okN], ['missing', '待補', missN]];
    const shown = putDraft('fengFilter', reviewGroup(groups, draft.fengFilter, findings, 'f:'));
    const listed = shownFindings(findings, shown);
    const pins = draft.fengOn
      ? listed.map((item, idx) => Array.isArray(item.pin) && [item.pin[0], item.pin[1], String(idx + 1),
        item.status === '沒問題' ? 'green' : item.status === '要處理' && !draft.dismissed.has('f:' + item.id) ? 'red' : 'linen'])
        .filter(Boolean).slice(0, 3)
      : [];
    return workspaceGrid(
      projectReviewPlan({topPill:'檢核對象：目前的設計（第 ' + draft.layoutVersion + ' 版）', pins, marks:draft.changes, whole:true,
        // Single spaces: number each finding on the room plan, red while it still needs handling.
        notes:draft.fengOn ? listed.map((item, index) => item.pin && !Array.isArray(item.pin) && {...item.pin, n:index + 1,
          ok:item.status !== '要處理' || draft.dismissed.has('f:' + item.id)}).filter(Boolean) : []}),
      workPanel({
        page:'feng', addon:true, back:'edit', titleText:'逐項檢查與建議',
        headerRight: el('label', {class:'feng-toggle-label'},
          el('input', {type:'checkbox', ...(draft.fengOn ? {checked:''} : {}), onchange:() => { putDraft('fengOn', !draft.fengOn); render(false); }}),
          el('span', {}, '納入', el('span', {class:'feng-toggle-word'}, '風水'))),
        body:[
          el('div', {class:'panel-note'}, IC.compass(), '檢核對象：目前的設計（第 ' + draft.layoutVersion + ' 版）。只檢查，不改格局；採納的建議會交回編輯。'),
          draft.fengOn && el('div', {class:'segmented', role:'group', 'aria-label':'風水篩選'}, groups.map(([k, t, n]) =>
            button(t + ' ' + n, refresh(() => { putDraft('fengFilter', k); }), shown === k, 'seg-btn'))),
          // The counts repeat the filter (hidden on a phone, as on the board) unless they say more (不處理／待覆核); 已略過 stays.
          el('small', {role:'status', class:draft.fengOn && !/不處理|待覆核/.test(findingCounts(findings, 'f:')) ? 'review-counts' : null},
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
    const sheetStatus = sheet => /現場丈量/.test(sheet.status) ? '等現場量'
      : /待覆核|初稿/.test(sheet.status) ? (draft.quickDesign ? '待檢查' : '檢查中') : '設計師看過了';
    const roomName = activeRoomName();
    const sheets = drawingSheets();
    const selected = sheets.find(sheet => sheet.no === draft.drawing) ?? sheets[0];
    const types = [...new Set(sheets.map(sheet => sheet.type))];
    const activeTab = types.includes(draft.drawingTab) || draft.drawingTab === '估價明細' ? draft.drawingTab : selected.type;
    const showQuote = activeTab === '估價明細';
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
    const quick = draft.quickDesign === true;   // E5 (N8_Drawings／NM11_Draw): tabs, the sheet, its list and the stages only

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
      el('div', {class:'cad-tabs' + (quick ? ' cad-tabs-quick' : ''), role:'tablist', 'aria-label':'圖別'},
        ...types.map(type => button(type + ' ' + sheets.filter(s => s.type === type).length + ' 張',
          refresh(() => { putDraft('drawingTab', type); putDraft('drawing', sheets.find(s => s.type === type).no); }),
          activeTab === type, 'pill-btn')),
        button('估價明細', refresh(() => { putDraft('drawingTab', '估價明細'); }), showQuote, 'pill-btn')),
      showQuote
        ? el('div', {class:'cad-sheet-wrap', style:'display:flex;flex-direction:column;gap:10px;border:0;border-radius:16px'},
            el('h2', {}, costScope + '估價明細（示意）'),
            el('small', {}, '以下為各工項示意區間，實際單價與工法於現場丈量後由施工團隊確認。'),
            el('ul', {class:'rows'}, costs.map(({name, values}) => el('li', {}, el('span', {}, name), el('strong', {}, price(values))))),
            el('div', {class:'whole-total-box'}, el('small', {}, costScope + '初步報價・示意金額'), el('strong', {}, estimateRange(costs))))
        : cadFrame(selected, {stamp:'先畫好・等設計師檢查', showTitleblock:draft.quickDesign === true, roomName, review:sheetStatus(selected)}),
      !showQuote && !quick && wholeFigure && el('details', {class:'cad-overview'},
        el('summary', {}, '整戶平面一覽'), wholeFigure));

    return workspaceGrid(leftStage, workPanel({
      page:'drawings', extraClass:'drawing-controls', eyebrowText:quick ? null : '03 示意施工圖', titleText:quick ? '你家的施工圖' : roomName + '示意施工圖', headerRight:quick ? null : projectSpacePicker(),
      body:[
        el('ol', {class:'review-bars review-stages', 'aria-label':'圖面進度'},
          ['先畫好', '設計師檢查', '現場丈量', '完成'].map((name, i) =>
            el('li', i === (quick ? 1 : 0) ? {'aria-current':'step'} : quick && i === 0 ? {'data-done':'true'} : {}, el('span', {class:'seg'}), name))),
        !quick && liangBubble('這 ', el('span', {class:'text-unit'}, sheets.length + ' 張示意圖'), '用來示範交接。平面與等角', el('span', {class:'text-unit'}, '共用尺寸'), '和配置。另加、自備的家具以清單為準，現場仍須丈量，並由設計師檢查。'),
        // Every sheet of this home, by its own name and state; the one shown on the left is marked.
        el('ul', {class:'sheet-rows', 'aria-label':'圖面清單・共 ' + sheets.length + ' 張'}, sheets.map(sheet => el('li', {'data-type':sheet.type},
          el('button', {type:'button', class:'sheet-row-btn', 'aria-pressed':String(!showQuote && sheet.no === selected.no),
            onclick:refresh(() => { putDraft('drawing', sheet.no); putDraft('drawingTab', sheet.type); })},
            el('b', {}, sheet.title),
            pill(sheetStatus(sheet), quick ? ({'設計師看過了':'green', '等現場量':'ink'}[sheetStatus(sheet)] ?? 'linen') : 'linen'))))),
        ...(quick ? [] : [el('a', {href:href('compliance'), class:'reg-callout'},
          el('b', {}, '消防與裝修法規'), el('span', {}, compText), el('u', {}, '看細節')),
        el('ul', {class:'rows'}, [
          [roomName + '初步報價（示意）', estimate()],
          ...(!singleRoom ? [[costScope + '初步報價（示意）', estimateRange(costs)]] : []),
          ...(ownedCount ? [['屋主自備家具', ownedCount + ' 件・不計入報價']] : []),
        ].map(([k, v]) => el('li', {}, el('span', {}, k), el('strong', {}, v)))),
        link('回編輯', 'edit', 'text-link')]),
      ],
      footer:[
        quick ? button(['下載', el('span', {class:'cad-wide-only'}, ' PDF')], () => window.print(), null, 'button secondary') : button('下載 PDF', () => window.print(), null, 'button secondary'),
        link('交給團隊做出來', 'team', 'button primary'),
      ],
    }));
  },

  team: () => {
    if (lastPage !== 'team') teamNote = '';
    const quick = draft.quickDesign === true;   // E6 (N9_Team／NM12_Team): three teams, 送整份資料, the board's words
    const offered = quick ? teams.slice(0, 3) : teams;
    const locked = Boolean(draft.sent && draft.sentSnapshot);
    // Quick drafts offer three teams; a fourth chosen before stays in the draft but is neither counted nor sent.
    const liveTeams = quick ? new Set([...draft.teams].filter(i => i < offered.length)) : draft.teams;
    const shownTeams = locked ? new Set(draft.sentTeams) : liveTeams;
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
        el('strong', {}, (quick ? '整份資料：3D、施工圖 ' : '整份資料預覽：3D、施工圖 ') + drawingCount + ' 張、報價清單')),
      // v120 E7m: on a phone the finished room is the picture under the 整份資料 label.
      el('img', {class:'handover-hero', alt:activeRoomName() + '風格參考照', src:draft.room === 0 && !spaces ? './imagery/hq-living-lighting.jpg'
        : roomScene(draft.room, stages.length - 1, draft.appliedLayout)}),
      el('div', {class:'stack', style:'gap:4px'},
        el('h2', {}, '團隊一打開就看得懂你要什麼，', el('br'), '不用從頭再講一次。')),
      el('div', {id:'handover-grid', class:'handover-grid'},
        el('div', {class:'handover-card'},
          model,
          el('div', {class:'h-body'}, el('b', {}, quick ? '3D 成品' : '本案 3D 成品'),
            el('span', {}, quick ? (spaces?.length ?? rooms.length) + ' 個空間・' + roomStyleLabel(activeSpace())
              : activeRoomName() + '・' + roomStyleLabel(activeSpace()) + '・' + (spaces?.length ?? rooms.length) + ' 個空間'),
            products.length > 0 && el('ul', {class:'handover-products', 'aria-label':'畫面上的試用商品'},
              products.map(item => el('li', {}, [item.name, item.variant].filter(Boolean).join('・')))),
            !quick && viewer.controls, !quick && el('a', {href:href('result') + '&view=orbit', class:'text-link'}, '看本案成品'))),
        el('div', {class:'handover-card'},
          el('div', {class:'h-media plan-mini'}, el('div', {class:'handover-plans'}, planPreviews())),
          el('div', {class:'h-body'}, el('b', {}, '施工圖 ' + drawingCount + ' 張' + (quick ? '' : '（示意初稿）')), el('span', {}, '平面・立面・水電'),
            !quick && button('放大平面配置', () => openHandoverPreview('平面配置', labeledPlans()), null, 'text-link'))),
        el('div', {class:'handover-card'},
          el('div', {class:'h-body'}, el('b', {}, '報價與施工清單'), el('span', {}, (spaces ? projectCostItems().length : 13) + ' 類工項、材料與家具型號、數量'))),
        el('div', {class:'handover-card'},
          el('div', {class:'h-body'}, el('b', {}, '空間條件與法規'), el('span', {}, '尺寸、屋況、待補項目、要辦的許可')))));

    return workspaceGrid(handoverLeft, workPanel({
      page:'team', eyebrowText:quick ? null : '03 交給團隊', titleText:'找人把它做出來',
      body:[
        el('div', {class:'segmented' + (quick ? ' segmented-light' : ''), role:'group', 'aria-label':'合作方式'},
          ['設計師＋工班', '只找統包工班'].map(name => button(name, refresh(() => { putDraft('teamType', name); }), draft.teamType === name, 'seg-btn'))),
        liangBubble(...(locked
          ? ['這次的選擇已存在這台裝置。要改選團隊，請先重設交接預覽。']
          : quick ? ['最多選 3 組，只有你選的會聯絡你。', el('span', {class:'team-wide-only'}, '他們看得到整份資料，不用從頭再講。')] : ['選 1–3 組示意團隊。交接預覽只存在這台裝置。'])),
        el('div', {class:'team-list' + (quick ? ' team-list-quick' : ''), role:'group', 'aria-label':'團隊'}, offered.map(([name, note], i) => {
          const picked = shownTeams.has(i);
          return el('button', {type:'button', class:'team-card', 'aria-pressed':String(picked), ...(locked ? {disabled:''} : {}),
            onclick:refresh(() => {
              if (locked) return;
              teamNote = '';
              if (draft.teams.has(i)) changeDraft($draft => $draft.teams.delete(i));
              else if (liveTeams.size < 3) changeDraft($draft => $draft.teams.add(i));
              else teamNote = '最多選 3 組。要換的話，先取消一組。';   // a fourth one is not selected
            })},
            el('span', {class:'team-avatar', 'aria-hidden':'true'}, '照片'),
            el('span', {class:'team-meta'}, el('strong', {}, name), el('span', {}, note), el('small', {}, '服務區域・開工時間待確認')),
            el('span', {class:'team-check', 'aria-hidden':'true'}, picked ? '✓' : ''));
        })),
        el('ol', {class:'step-strip' + (quick ? ' step-strip-quick' : ''), 'aria-label':'接下來'},
          [quick ? '1 送整份資料' : '1 交接資料', '2 現場丈量', '3 正式報價', '4 簽約開工'].map((t, i) =>
            el('li', i === 0 ? {'aria-current':'step'} : {}, t))),
        !quick && el('a', {href:href('team-connect') + '&from=team',class:'text-link'}, '試用團隊協作'),
      ],
      footer:[
        el('b', {role:'status', class:quick ? 'team-wide-only' : null, style:'white-space:nowrap;font-size:14px'}, '已選 ' + shownTeams.size + '／3 組'),
        teamNote && el('small', {class:'team-limit', role:'alert'}, teamNote),
        ...(locked
          ? [link('看交接預覽', 'sent', 'button primary'),
             button('重設交接預覽', refresh(() => { putDraft('sent', false); putDraft('sentTeams', []); putDraft('sentSnapshot', null); putDraft('slotPicked', ''); }), null, 'secondary')]
          : [el('button', {type:'button', class:'primary', ...(liveTeams.size ? {} : {disabled:''}), onclick:() => {
              putDraft('sentTeams', [...liveTeams].sort());
              putDraft('sentSnapshot', {
                teams: [...draft.sentTeams], room: activeRoomName(), estimate: estimate(),
                style: roomStyleLabel(activeSpace()), drawingCount,
                wholeEstimate: estimateRange(projectCostItems()),
                layoutVersion: draft.layoutVersion, photo: projectPhoto(),
              });
              putDraft('sent', true);
              go('sent');
            }}, quick ? '送出整份資料，約現場丈量' : '建立本機交接預覽')]),
      ],
    }));
  },

  sent: () => {
    const snap = draft.sent ? draft.sentSnapshot : null;
    if (!snap) {
      return workspaceGrid(
        el('div', {class:'media sent-preview'},
          el('img', {src:projectPhoto(), alt:'目前設計的風格參考照'}),
          el('div', {class:'stage-pill'}, '目前設計・第 ' + draft.layoutVersion + ' 版')),
        workPanel({
          page:'sent', eyebrowText:'03 交給團隊', titleText:'尚未建立交接預覽',
          body:[
            liangBubble('選好示意團隊後，就可以在這裡查看同一版的交接資料。'),
          ],
          footer:[link('回這個家', 'project', 'button secondary'), link('去選團隊', 'team', 'button primary')],
        }));
    }
    const names = snap.teams.map(index => teams[index][0]).join('、');
    const sentVer = snap.layoutVersion;
    const drifted = draft.layoutVersion !== sentVer;
    // E7 (N95_Done／NM125_Done): the board's steps, the second one under way. A demo: nothing is sent anywhere.
    const quick = draft.quickDesign === true;
    const steps = quick ? [
      ['交接包送出了', names + ' 已收到 3D、施工圖和報價清單', '已完成'],
      ['團隊回覆丈量時段', '團隊回覆後，會用 LINE 通知你', '下一步'],
      ['現場丈量', '施工圖依實際尺寸定稿', '示意'],
      ['正式報價與簽約', '由你和團隊直接談', '示意'],
    ] : [
      ['這一版的交接資料', names + '・第 ' + sentVer + ' 版・施工圖 ' + snap.drawingCount + ' 張。', '已完成'],
      ['團隊回覆丈量時段', '可在 LINE 通知範例試選時段。', '示意'],
      ['現場丈量', '正式交接時，依現場尺寸更新圖面。', '示意'],
      ['正式報價與簽約', '正式交接時，由你和團隊直接確認。', '示意'],
    ];
    return workspaceGrid(
      el('div', {class:'media sent-preview'},
        el('img', {src:snap.photo, alt:'建立交接預覽時的風格參考照'}),
        el('div', {class:'stage-pill'}, '你家・' + snap.room + '・' + (quick ? snap.style : '第 ' + sentVer + ' 版')),
        el('div', {class:'stage-quote'},
          el('small', {}, quick ? '你家' + snap.room + '・初步報價' : '第 ' + sentVer + ' 版・' + snap.room + '初步報價'),
          el('strong', {}, snap.estimate))),
      workPanel({
        page:'sent', eyebrowText:quick ? null : '03 交給團隊', titleText:quick ? ['送出了。', el('br'), '接下來等團隊回覆。'] : '交接預覽已建立',
        body:[
          !quick && el('p', {class:'muted'}, '名單、圖面摘要與報價只存在這台裝置。'),
          el('ol', {class:'scan-steps', 'aria-label':'接下來'}, steps.map(([name, note, st], i) =>
            el('li', {class:'scan-step', 'data-state':st},
              el('span', {class:'scan-mark', 'aria-hidden':'true'}, i === 0 ? '✓' : String(i + 1)),
              el('span', {}, el('strong', {}, name), el('small', {}, note)),
              i === 0 && !quick && pill('已建立', 'green')))),
          drifted && el('div', {class:'panel-note', role:'status'},
            '你之後已編輯到第 ' + draft.layoutVersion + ' 版（目前' + activeRoomName() + '初步報價 ' + estimate() + '）。這裡保留第 ' + sentVer + ' 版的交接預覽。可回團隊頁重設，再建立新版。'),
          quick && el('p', {class:'sent-disclaimer'}, '最多只會有你選的團隊聯絡你。正式報價以團隊丈量後為準。'),
          !quick && el('a', {href:href('team-connect') + '&from=sent',class:'text-link'}, '試用團隊協作'),
        ],
        footer:quick ? [
          link('回你的家', 'project', 'button secondary'),
          link('看 LINE 通知長什麼樣', 'notices', 'button primary'),
        ] : [
          link('看 LINE 通知長什麼樣', 'notices', 'button secondary'),
          link('回你的家', 'project', 'button primary'),
        ],
      }));
  },

  notices: () => {
    const preferences = notificationPreviewSettings();
    const snap = draft.sent ? draft.sentSnapshot : null;
    const ver = snap ? snap.layoutVersion : draft.layoutVersion;
    const estText = snap?.estimate ?? estimate();
    const drifted = Boolean(snap && draft.layoutVersion !== snap.layoutVersion);
    const openLabel = drifted ? '打開看（目前第 ' + draft.layoutVersion + ' 版）' : '打開看（第 ' + ver + ' 版）';
    const drawLabel = drifted ? '看施工圖（目前第 ' + draft.layoutVersion + ' 版）' : '看施工圖（第 ' + ver + ' 版）';
    const thirdCard = snap
      ? ['團隊回覆時', teams[snap.teams[0]][0] + '・丈量時段範例', '可試選一個時段。這則範例對應第 ' + ver + ' 版。', '選時段', 'slot']
      : ['團隊回覆時', '丈量通知預覽', '建立交接預覽後，可在這裡試選丈量時段。', '去選團隊', 'team'];
    const designNotes = [
      ['生成完成時', '範例設計預覽已就緒', '第 ' + ver + ' 版・' + (snap?.room ?? activeRoomName()) + '・' + (snap?.style ?? looks[draft.style]) + '，初步報價 ' + estText + '。', openLabel, 'result'],
      ['設計師檢查完成時', '可查看 ' + (snap?.drawingCount ?? handoverDrawingCount()) + ' 張示意施工圖', '這是設計師檢查完成後的通知示意，實際施工前仍需現場丈量。', drawLabel, 'drawings'],
    ];
    // E7m2 (NM13_Line): the official account's three messages, without the demo labels; one 選時段.
    const quick = draft.quickDesign === true;
    if (quick) {
      designNotes.splice(0, 2,
        ['生成完成時', '你家的 3D 好了', (snap?.room ?? activeRoomName()) + '・' + (snap?.style ?? looks[draft.style]) + '，初步報價 ' + estText + '。', drifted ? openLabel : '打開看', 'result'],
        ['設計師覆核完成時', '施工圖 ' + (snap?.drawingCount ?? handoverDrawingCount()) + ' 張都覆核好了', '可以下載，或直接交給團隊。', drifted ? drawLabel : '看施工圖', 'drawings']);
      if (snap) thirdCard.splice(0, 5, '團隊回覆時', teams[snap.teams[0]][0] + ' 想約你丈量', '提了兩個時段。最多只會有 3 組團隊聯絡你。', '選時段', 'slot');
    }
    const notes = [...(preferences.design ? designNotes : []), ...(preferences.team ? [thirdCard] : [])];
    return el('div', {class:'line-wrap'},
      drifted && el('div', {class:'panel-note', role:'status'},
        '通知範例對應第 ' + ver + ' 版的交接預覽（' + estText + '）。下方連結會開啟你目前的第 ' + draft.layoutVersion + ' 版。'),
      el('div', {class:'line-phone'},
        el('header', {class:'line-chat-head'}, brandMark(30), el('h1', {}, quick ? '空間設計' : 'LINE 通知長這樣'), el('small', {}, quick ? 'LINE 官方帳號' : '通知示意')),
        el('ul', {class:'notice-list'}, notes.length === 0 && el('li', {}, '通知範例已隱藏。'), notes.map(([when, title, body, action, page]) =>
          el('li', {},
            el('span', {class:'notice-time'}, when, !quick && ' ', !quick && el('small', {}, '（示意）')),
            el('div', {class:'notice-bubble'},
              el('strong', {}, title), el('p', {}, body),
              page === 'slot' && quick
                ? button(draft.slotPicked ? '已選：' + draft.slotPicked : '選時段', refresh(() => { putDraft('slotPicked', draft.slotPicked ? '' : '本週六 10:00'); }), Boolean(draft.slotPicked))
                : page === 'slot'
                ? el('div', {class:'slot-row'}, ['本週六 10:00', '本週日 14:00'].map(slot =>
                    button(draft.slotPicked === slot ? '已選：' + slot : '選時段：' + slot, refresh(() => { putDraft('slotPicked', slot); }), draft.slotPicked === slot)))
                : link(action, page, 'button')))))),
      preferences.team && snap && draft.slotPicked && el('p', {role:'status', style:'font-size:13px;font-weight:600;text-align:center'}, '已選 ' + draft.slotPicked + '。這是示意，不會發送預約。'),
      !quick && actions(snap ? link('回交接預覽', 'sent', 'button secondary') : link('去選團隊', 'team', 'button secondary'),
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
    ['idea','refine','space','impression','sketching','layout-preview','generating','result','edit','unlock','unlocked','heard','pick','styles','first-draft','gather','size-guess','photo-album','composing','plan-check'].includes(page));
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
/** Bring `old` (on screen) to `fresh` (just built) while keeping, attached, every element that holds a node marked
 *  data-keep-node: those are updated in place; everything else is swapped for the new nodes. */
function keepInPlace(old, fresh) {
  for (const {name} of [...old.attributes]) if (!fresh.hasAttribute(name)) old.removeAttribute(name);
  for (const {name, value} of [...fresh.attributes]) if (old.getAttribute(name) !== value) old.setAttribute(name, value);
  if (fresh.hasAttribute('data-keep-node')) {
    // The entry form owns its input, caret and voice status. A draft saved elsewhere does not change those.
    // The home scene runs its animation from when it was shown; rebuilding it would start it again.
    if (!['entry-form', 'home-scene'].includes(fresh.dataset.keepNode) && old.innerHTML !== fresh.innerHTML) old.replaceChildren(...fresh.childNodes);
    return;
  }
  const keys = node => new Set([...(node.matches?.('[data-keep-node]') ? [node] : []), ...(node.querySelectorAll?.('[data-keep-node]') ?? [])]
    .map(item => item.dataset.keepNode));
  const next = [...fresh.childNodes].map(child => {
    if (child.nodeType !== 1) return child;
    const wanted = keys(child);
    if (!wanted.size) return child;
    const match = [...old.children].find(item => item.tagName === child.tagName && [...keys(item)].some(key => wanted.has(key)));
    if (!match) return child;
    keepInPlace(match, child);
    return match;
  });
  const kept = new Set(next);
  for (const child of [...old.childNodes]) if (!kept.has(child)) child.remove();
  next.forEach((child, index) => { if (old.childNodes[index] !== child) old.insertBefore(child, old.childNodes[index] ?? null); });
}

/** A redraw of the same page (an answer coming back, a chip pressed) keeps the keyboard on the control that has a
 *  data-focus-key, an input's caret, and where the panel was scrolled. */
function redrawPlace() {
  const active = document.activeElement;
  const key = active && screen.contains(active) ? active.closest('[data-focus-key]')?.dataset.focusKey : undefined;
  const caret = key && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null;
  const panel = screen.querySelector('.focus-flow-content');
  return {key, caret, panelScroll:panel?.scrollTop ?? 0, pageScroll:window.scrollY, anchor:keptAnchor(active)};
}
/** The kept control the user is pressing (else the focused one) and where it sits. #174: on a phone the 我聽懂的
 *  panel above the looks grows when the reading comes back; the look under the finger stays put. Nothing pressed or
 *  focused: the page keeps its scroll. */
function keptAnchor(active) {
  const node = [pressedKept, active?.closest?.('[data-keep-node]')].find(item => item?.isConnected && screen.contains(item));
  const box = node?.getBoundingClientRect();
  return box && box.height > 0 && box.bottom > 0 && box.top < innerHeight ? {node, key:node.dataset.keepNode, top:box.top} : null;
}
function holdAnchor(anchor) {
  const node = !anchor ? null : anchor.node.isConnected ? anchor.node : screen.querySelector('[data-keep-node="' + CSS.escape(anchor.key) + '"]');
  const box = node?.getBoundingClientRect();
  if (!box || box.height === 0 || Math.abs(box.top - anchor.top) < 1) return;
  let scroller = node.parentElement;
  while (scroller && scroller !== screen && !(/auto|scroll/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight)) scroller = scroller.parentElement;
  (scroller && scroller !== screen ? scroller : window).scrollBy(0, box.top - anchor.top);
}
function restorePlace(place) {
  const panel = screen.querySelector('.focus-flow-content');
  if (panel && place.panelScroll) panel.scrollTop = place.panelScroll;
  if (Math.abs(window.scrollY - place.pageScroll) > 1) window.scrollTo(window.scrollX, place.pageScroll);
  holdAnchor(place.anchor);
  if (!place.key) return;
  const target = screen.querySelector('[data-focus-key="' + CSS.escape(place.key) + '"]');
  if (!target) return;
  target.focus({preventScroll:true});
  if (place.caret && typeof target.setSelectionRange === 'function') try { target.setSelectionRange(...place.caret); } catch { /* not a text field */ }
}

/* A press (finger or mouse button down) on C1 or on the entry's 送出 holds redraws until it ends. Another tab's save
   arriving mid-press (its sizes open the size form above the main button) would otherwise move the button out from
   under the finger, and the release would land on the room list. The held redraw runs when the press ends; the click
   that ends it goes to the same control (data-focus-key) on the page drawn from the current draft. A press that turns
   into a scroll (pointercancel), or a release with no click, ends the hold at once. (B2／B3 keep their controls in
   place instead: data-keep-node, see keepInPlace.) */
function endPress(event) {
  const hold = pressHold;
  if (!hold) return;
  clearTimeout(hold.timer);
  pressHold = null;
  if (!hold.held || lastHash !== location.hash) return;
  const pressed = event?.target?.closest?.('[data-focus-key]');
  render(false);
  if (!pressed) return;
  const fresh = screen.querySelector('[data-focus-key="' + CSS.escape(pressed.dataset.focusKey) + '"]');
  if (fresh === pressed) return;   // kept in place (B2's 先看初稿): its own handler reads the current draft
  event.stopImmediatePropagation();
  event.preventDefault();
  if (fresh && !fresh.disabled) fresh.click();
}
document.addEventListener('pointerdown', event => {
  pressedKept = event.isPrimary && screen.contains(event.target) ? event.target.closest('[data-keep-node]') : null;
  endPress();   // a press whose release never reached the page (let go outside the window) gives back its redraw first
  const entrySubmit = ['entry', 'where'].includes(lastPage) && event.target.closest('[data-focus-key="entry-send"]');
  if (event.isPrimary && (entrySubmit || PRESS_PAGES.includes(lastPage)) && screen.contains(event.target)) pressHold = {held:false};
}, true);
window.addEventListener('blur', () => { pressedKept = null; endPress(); });
document.addEventListener('pointerup', event => {
  if (event.isPrimary) pressedKept = null;
  if (!pressHold || !event.isPrimary) return;
  clearTimeout(pressHold.timer);
  pressHold.timer = setTimeout(() => endPress(), 600);   // released where no click follows
}, true);
document.addEventListener('pointercancel', () => { pressedKept = null; endPress(); }, true);
document.addEventListener('click', event => endPress(event), true);

function render(focus = true) {
  if (!focus && pressHold && lastHash === location.hash) { pressHold.held = true; return; }
  const staticHome = screen.firstElementChild?.hasAttribute('data-entry-preview') && (!location.hash || location.hash === '#entry');
  const sameScreen = lastHash === location.hash && ['entry', 'heard', 'styles', 'pick', 'where', 'plan-check'].includes(lastPage);
  const place = !focus && (staticHome || sameScreen) ? redrawPlace() : null;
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
  const id = TEAM_DEMO_ROUTES.includes(route) ? null : params.get('project');
  // #119: a plan being read for B2 is dropped once B2 of that home is left (its answer would land nowhere).
  for (const readId of [...quickReads.keys()]) if (route !== 'pick' || (id ?? projectId) !== readId) dropQuickRead(readId);
  if (route !== 'pick') planReadNotes.clear();   // B2 asks the store again when it is opened
  if (lastPage === 'composing' && (route !== 'composing' || id !== lastProjectId)) {
    // Left B4 while the home was being built: its answer is no longer put in behind the person's back (#110). The request
    // already sent is not cut off (its outcome would become unknown); the store keeps the answer, and the same press
    // again reads it back without a new request.
    const previous = projects.get(lastProjectId)?.draft;
    const pressedHereNow = confirmPressed.has(lastProjectId) || pressedHere.has(viewOf(lastProjectId, 'confirmed')?.pointer);
    if (previous?.composePhase === 'confirmed' && previous.composeRequested && !expectedJob(lastProjectId) && pressedHereNow) {
      previous.composeRequested = false;
      confirmPressed.delete(lastProjectId);
      saveProjects();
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
      if (projects.has(now)) { setProjectId(now); render(false); return; }
      screen.querySelector('[role=alert]')?.focus();
    });
    closeEditorVoice();
    screen.replaceChildren(el('section', {class:'draft-recovery', role:'alert', tabindex:'-1'},
      el('h1', {}, '找不到這個草稿'),
      el('p', {}, '這個案子沒有從本機草稿中載入，所以沒有改開範例。你可以重試載入，或到「我的家」選擇已保存的案子。'),
      // Older drafts that are readable but not imported yet, and that this address means: the address an earlier build
      // gave the same snapshot ('~s' where it is '~i' now). Offered by name; nothing is opened on a guess.
      ...[...projects.values()].filter(project => project.fromSource && project.id === String(id).replace(/~s([0-9a-z]+)$/, '~i$1'))
        .map(project => el('p', {}, el('a', {href:href(route || 'project', project.id), class:'text-link'}, '開啟待匯入的舊稿「' + project.name + '」'))),
      actions(button('重試載入草稿', retry, null, 'secondary'), link('查看我的家', 'homes', 'button primary'))));
    screen.querySelector('[role=alert]')?.focus({preventScroll:true});
    lastHash = location.hash;
    return;
  }
  if (projects.has(id)) setProjectId(id);
  const project = projects.get(projectId);
  showProject(project);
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
      putDraft('impressionStyle', style);
      finishFocusedSketch(style, proposedSpaces(draft.idea));
      putDraft('seenSketch', true);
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
  if (page === 'edit' && roomParam && lastHash !== location.hash && draft.unlocked) {
    const index = draft.spaces?.findIndex(space => space.id === roomParam && space.name) ?? -1;
    if (index >= 0) { putDraft('activeSpace', index); useSelectedSpace(); }
  }
  const from = params.get('from');
  if (lastHash !== location.hash && ['pricing','unlock'].includes(page)) {
    if (planOrigins.includes(from)) putDraft('planReturn', from);
    else if (lastProjectId === projectId && planOrigins.includes(lastPage)) putDraft('planReturn', lastPage);
  }
  const view = params.get('view');
  if (lastHash !== location.hash && page === 'project' && previewViews.includes(view)) putDraft('hubView', view);
  if (lastHash !== location.hash && page === 'result' && ['orbit', 'plan', 'home', 'walk'].includes(view) && draft.spaces) putDraft('sceneMode', view);
  if (lastHash !== location.hash && page === 'result') {
    // Only the page's own button opens 環景; arriving with &view=pano (Back, reload, a shared link) shows the room's 3D.
    panoView = view === 'pano' && Boolean(draft.spaces) && lastPage === 'result' && lastProjectId === projectId;
    if (panoView) putDraft('sceneMode', 'orbit');
    else if (view === 'pano') window.history.replaceState(window.history.state, '', location.href.replace('view=pano', 'view=orbit'));
  }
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
  // Where 「我的家」 resumes this home: its 3D or the editor, never a drawing or a review page browsed after them.
  const resumeKind = {result:'result', project:'project', edit:'edit', own:'edit'}[page];
  if (resumeKind && draft.spaces && draft.resumeAt !== resumeKind) putDraft('resumeAt', resumeKind);
  // A press of 先看初稿 waits only while B2 is open: coming back later does not start a draft on its own.
  if (lastPage === 'heard' && lastProjectId && (page !== 'heard' || lastProjectId !== projectId)) dropIntent(lastProjectId);
  if (lastPage === 'edit' && page !== 'edit') { putDraft('editMessage', ''); putDraft('aiPlan', null); putDraft('menu', null); reviewAdoption = null; }
  // The furniture list goes back to where it was opened from: the editor, or this home.
  if (page === 'materials' && lastPage && lastPage !== 'materials' && lastProjectId === projectId) putDraft('materialsReturn', lastPage === 'edit' ? 'edit' : null);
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
  // Keep the entry form and marked B2／B3 controls attached while the rest of the page updates.
  const shown = page === 'entry' ? screen.querySelector(':scope > :is(.hero, .home0)') : screen.firstElementChild;
  if (place && (page === 'entry' || !project.isExample) && shown && shown.tagName === layout.tagName && shown.className === layout.className
      && layout.querySelector('[data-keep-node]')) {
    keepInPlace(shown, layout);
  } else if (project.isExample && !standalone.includes(page)) {
    screen.replaceChildren(el('aside', {class:'example-banner'},
      el('span', {}, el('strong', {}, '範例的家 · 示意'), el('small', {}, '固定的八個空間，不是你的專案。')),
      el('a', {href:'#entry'}, '用我的空間開始')), layout);
  } else {
    screen.replaceChildren(layout);
  }
  if (stageScroll) { const stage = screen.querySelector('.focus-room-edit .edit-stage'); if (stage) stage.scrollTop = stageScroll; }
  if (place && lastHash === location.hash) restorePlace(place);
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
    all:() => draftStore.readAll(), read:id => draftStore.read(id), readPlanRead:id => draftStore.readPlanRead(id), pending:() => draftStore.pending(), tab:TAB_ID,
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
  window.addEventListener('pagehide', () => saveViews(projects));   // the view only: design changes were written when they were made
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
  inBackground(() => catchUp(false)).then(() => {
    const followedPreviewLink = screen.firstElementChild?.hasAttribute('data-entry-preview')
      && Boolean(location.hash && location.hash !== '#entry');
    render(followedPreviewLink);
  });
}

matchMedia('(max-width: 720px)').addEventListener('change', () => {
  if (lastPage === 'refine') render(false);
});
