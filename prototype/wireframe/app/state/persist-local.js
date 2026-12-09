// AD-113 (AD-047 §1.2, §6 step 2): the saved form of a draft (localStorage, sessionStorage) and reading older drafts.
// What is never saved (TRANSIENT), how a draft is written and read (Set, Map, large photos), and which fields are this
// tab's place in a project (VIEW_FIELDS). The IndexedDB operations, other tabs and the server stay in oak.js (step 9).
// The page passes what needs its rooms and rules with configurePersist (called lazily, so order of definition does not matter).
import { newDraft } from './new-draft.js';

const hooks = {
  foldEdits:() => {},          // fold legacy fields into the per-space edit state before saving (oak.js roomEdits)
  roomCount:() => Infinity,    // how many reference rooms there are (oak.js rooms)
  lightTimes:() => [],         // the times of day a draft may show (oak.js LIGHT_TIMES keys)
  keepHomeModel:() => true,    // a saved whole-home plan that this version can use (home-model.js usableHomePlan)
  afterRestore:() => {},       // upgrades on reading that are not a homeowner edit (quote keys, stated sizes, picks); gets (restored, record)
};
export function configurePersist(page) { Object.assign(hooks, page); }

export const TRANSIENT = ['aiPlan', 'aiOpen', 'aiLoading', 'aiProgress', 'aiApplied', 'aiLastTarget', 'aiText', 'aiTextScope', 'focusFinding', 'menu', 'toast', 'confirmReset', 'pendingStyle', 'pendingResultStyle', 'historyOpen', 'moreOpen', 'hintOpen', 'pieceActive', 'sizeNotice', 'roomOutside', 'historyNotice'];
export function encodeDraft(state) {
  hooks.foldEdits(state);   // fold legacy fields into the per-space edit state before saving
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
export const decodeDraft = text => JSON.parse(text, (key, value) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Array.isArray(value.$set) ? new Set(value.$set) : Array.isArray(value.$map) ? new Map(value.$map) : value
    : value);
/** History snapshots copy the room's edits; keep the last steps and leave sketch images out of them (they stay on the piece). */
export const lightHistory = (entries = [], keep = 20) => keep > 0 ? entries.slice(-keep).map(entry => {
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
export const VIEW_FIELDS = ['room', 'activeSpace', 'zoomIndex', 'editZoomIndex', 'editRoomSize', 'filter', 'regFilter', 'fengFilter', 'view', 'wholeView', 'wholeQuoteView',
  'libItem', 'editMode', 'editItem', 'editTab', 'panelTab', 'editMessage', 'addOpen', 'drawing', 'drawingTab', 'comparisonStage', 'compareSplit',
  'planReturn', 'hubView', 'resumeAt', 'sceneMode', 'payMethod', 'payInvoice', 'paidFrom', 'ownStart', 'materialsReturn', 'shot', 'tuneMessage', 'facingMessage', 'shareMessage', 'hintSeen', 'editPlanCentre', 'gatherOther', 'gatherManual'];
export const VIEW_SESSION = 'interior-design.view.v3:';
export const VIEW_DEFAULT = 'interior-design.view.v2:';     // written by an earlier version: only a default for a first visit
export const CHANGED_KEY = 'interior-design.changed.v3';
export const readJson = (storage, key) => { try { return JSON.parse(storage.getItem(key) ?? 'null'); } catch { return null; } };
/** The saved form of a draft, split into the design and this tab's place in it. */
export function draftParts(project) {
  const content = JSON.parse(encodeDraft(project.draft)), view = {};
  for (const key of VIEW_FIELDS) if (key in content) { view[key] = content[key]; delete content[key]; }
  delete content.activeSpaceId;
  const openRoomId = project.draft.spaces?.[project.draft.activeSpace]?.id;
  if (openRoomId) view.activeSpaceId = openRoomId;
  return {content, view};
}
// editedAt (when the design last changed, for 「上次編輯」) is saved with the design but is not part of what makes two designs differ.
export const projectText = project => { const {content} = draftParts(project); delete content.editedAt; return JSON.stringify([project.name, content]); };
export const viewText = project => JSON.stringify({page:project.page, view:draftParts(project).view});
/** A room or piece that another tab removed: this tab goes to one that exists. */
export function settleView(state) {
  if (state.activeSpaceId && state.spaces) {
    const index = state.spaces.findIndex(space => space?.id === state.activeSpaceId);
    if (index >= 0) state.activeSpace = index;
  }
  if (state.spaces?.length && !state.spaces[state.activeSpace]?.name) {
    const first = state.spaces.findIndex(space => space?.name);
    state.activeSpace = first < 0 ? 0 : first;
  }
  if (!(Number.isInteger(state.room) && state.room >= 0 && state.room < hooks.roomCount())) state.room = 0;
  // A draft saved without a time of day (or with one this version does not know) is shown at noon.
  if (!hooks.lightTimes().includes(state.daylight)) state.daylight = 'noon';
  return state;
}
export function projectFromRecord(record, place, flags = {}) {
  // A tab that has not been in this home yet (no place of its own) opens the room edited last, found by its id (#76).
  const ownPlace = place === undefined ? readJson(sessionStorage, VIEW_SESSION + record.id) : place;
  if (place === undefined) place = ownPlace ?? readJson(localStorage, VIEW_DEFAULT + record.id);
  // Missing fields come from a fresh draft, so drafts saved by older versions open with today's defaults.
  const restored = {...newDraft(), ...decodeDraft(JSON.stringify(record.draft ?? {})), ...decodeDraft(JSON.stringify(place?.view ?? {}))};
  if (!ownPlace && restored.lastEditedSpaceId) restored.activeSpaceId = restored.lastEditedSpaceId;
  if (restored.homeModel && !hooks.keepHomeModel(restored.homeModel)) delete restored.homeModel;
  for (const key of ['roomSizes', 'referenceVotes']) if (!(restored[key] instanceof Map)) restored[key] = new Map();
  for (const key of ['changedRooms', 'removed', 'referenceSeen', 'dismissed', 'teams', 'excludedQuoteKeys']) if (!(restored[key] instanceof Set)) restored[key] = new Set(restored[key] ?? []);
  Object.assign(restored, {menu:null, toast:null, aiPlan:null, aiOpen:false, confirmReset:false});
  const project = {id:record.id, name:record.name ?? '草稿', page:place?.page ?? record.page ?? 'project', draft:settleView(restored), isNew:true,
    number:Number(record.number) || 0, rev:Number(record.rev) || 0, lastOp:null, ...(record.origin ? {origin:record.origin} : {}),
    activeAt:Number(record.activeAt) || null, claimed:Boolean(record.claimed), gen:record.gen ?? null, ...flags};
  hooks.afterRestore(restored, record);  // Upgrading stored selections is not a homeowner edit.
  project.savedText = projectText(project);
  project.savedView = viewText(project);
  return project;
}
/** This tab's place in each project (sessionStorage). Also called when the page goes away: some view changes do not redraw. */
export function saveViews(projects) {
  for (const [id, project] of projects) {
    if (!project.isNew) continue;
    const place = viewText(project);
    if (place === project.savedView) continue;
    try { sessionStorage.setItem(VIEW_SESSION + id, place); } catch { /* the view is a convenience */ }
    project.savedView = place;
  }
}
