// AD-113 step 2: the wireframe's state store and the saved form of a draft (prototype/wireframe/app/state/).
//   store.js       the only writer of the open draft, the open project's id and the project list
//   persist-local  what is saved, how it is written and read, reading drafts saved by earlier versions (v1 and v2 rooms)
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../../wireframe/app/state/store.js';
import { newDraft, briefTags } from '../../wireframe/app/state/new-draft.js';
import { configurePersist, decodeDraft, draftParts, encodeDraft, lightHistory, projectFromRecord, projectText, saveViews, settleView, TRANSIENT,
  VIEW_FIELDS, VIEW_SESSION, viewText } from '../../wireframe/app/state/persist-local.js';

const memoryStorage = () => { const items = new Map(); return { getItem:k => items.get(k) ?? null, setItem:(k, v) => items.set(k, String(v)), items }; };
globalThis.sessionStorage = memoryStorage();
globalThis.localStorage = memoryStorage();
configurePersist({roomCount:() => 8, lightTimes:() => ['morning', 'noon', 'evening', 'night'], keepHomeModel:model => model?.usable === true});

/* ---------- store ---------- */
beforeEach(() => store.startStore([['a', {id:'a', name:'A', draft:newDraft()}], ['b', {id:'b', name:'B', draft:newDraft()}]], 'a'));

test('the store starts on a project and its draft; importers see changes through live bindings', () => {
  assert.equal(store.projectId, 'a');
  assert.equal(store.draft, store.projects.get('a').draft);
  assert.equal(store.projectCount, 0);
  store.setProjectId('b');
  assert.equal(store.projectId, 'b');
  assert.equal(store.draft, store.projects.get('a').draft, 'the draft follows only on showProject, as `projectId = …` did');
  store.showProject(store.projects.get('b'));
  assert.equal(store.draft, store.projects.get('b').draft);
});

test('importers cannot assign the store\'s bindings: writes go through actions', () => {
  assert.throws(() => { store.draft = {}; }, TypeError);
  assert.throws(() => { store.projectId = 'x'; }, TypeError);
});

test('draft actions behave as the writes they replace', () => {
  assert.equal(store.putDraft('menu', 'open'), 'open', 'an assignment gives its value');
  assert.equal(store.draft.menu, 'open');
  const version = store.draft.layoutVersion;
  assert.equal(store.bumpDraft('layoutVersion'), version, 'a postfix ++ gives the value before');
  assert.equal(store.draft.layoutVersion, version + 1);
  store.bumpDraft('layoutVersion', -1);
  assert.equal(store.draft.layoutVersion, version);
  store.setDraft({facing:90, facingApprox:false});
  assert.deepEqual([store.draft.facing, store.draft.facingApprox], [90, false]);
  assert.equal(store.changeDraft(d => d.changedRooms.add(3)), store.draft.changedRooms);
  assert.ok(store.draft.changedRooms.has(3));
  store.putDraft('menu', null);
  assert.equal(store.draft.menu ?? store.putDraft('menu', 'kept'), 'kept', '??= sets a missing field');
});

test('selectPiece opens the same inspector the plan and the 3D view open', () => {
  store.setDraft({editTab:'換材質', editMessage:'已移動'});
  store.selectPiece('sofa');
  const {editItem, pieceActive, panelTab, editTab, editMessage} = store.draft;
  assert.deepEqual({editItem, pieceActive, panelTab, editTab, editMessage}, {editItem:'sofa', pieceActive:true, panelTab:'選中', editTab:'', editMessage:''});
});

test('projects are added and removed through the store; new homes are numbered after the highest seen', () => {
  store.putProject('c', {id:'c', draft:newDraft()});
  assert.ok(store.projects.has('c'));
  assert.equal(store.dropProject('c'), true);
  assert.equal(store.projects.has('c'), false);
  store.noteProjectNumber(4);
  store.noteProjectNumber(2);
  assert.equal(store.projectCount, 4);
  assert.equal(store.nextProjectNumber(), 5);
  assert.equal(store.projectCount, 5);
});

test('subscribers hear each change after it is made, until they stop', () => {
  const heard = [];
  const stop = store.subscribe((action, ...args) => heard.push([action, args[0], store.draft.menu]));
  store.putDraft('menu', 'x');
  store.selectPiece('chair');
  stop();
  store.putDraft('menu', 'y');
  assert.deepEqual(heard.map(([action, first, menu]) => [action, first, menu]), [['putDraft', 'menu', 'x'], ['setDraft', heard[1][1], 'x']]);
});

test('a fresh draft has the defaults the page starts from', () => {
  const draft = newDraft();
  assert.notEqual(draft, newDraft(), 'a new object each time');
  assert.ok(draft.changedRooms instanceof Set && draft.roomSizes instanceof Map);
  assert.deepEqual(draft.tags, briefTags.slice(0, 4));
  assert.deepEqual([draft.layoutVersion, draft.editTab, draft.history, draft.future], [1, '換一款', [], []]);
});

/* ---------- persist-local ---------- */
test('encodeDraft writes Sets and Maps, drops moments, photos too large to keep and blob addresses', () => {
  const folded = [];
  configurePersist({foldEdits:state => folded.push(state)});
  const state = {...newDraft(), aiPlan:{items:[]}, menu:{x:1}, toast:'hi', photo:'blob:abc', big:'x'.repeat(300001),
    spaces:[{name:'客廳', aiPlan:'kept below the top', space:{}}], roomSizes:new Map([[0, {w:5, d:4}]])};
  const text = encodeDraft(state);
  assert.deepEqual(folded, [state], 'the page folds legacy edits before saving');
  const saved = JSON.parse(text);
  for (const key of ['aiPlan', 'menu', 'toast']) assert.equal(key in saved, false, key + ' is a moment');
  assert.ok(TRANSIENT.includes('aiPlan'));
  assert.equal(saved.spaces[0].aiPlan, 'kept below the top', 'only top-level moments are dropped');
  assert.equal('space' in saved.spaces[0], false);
  assert.deepEqual([saved.photo, saved.big], ['', '']);
  assert.deepEqual(saved.roomSizes, {$map:[[0, {w:5, d:4}]]});
  const back = decodeDraft(text);
  assert.ok(back.roomSizes instanceof Map && back.changedRooms instanceof Set);
  assert.deepEqual(back.roomSizes.get(0), {w:5, d:4});
  configurePersist({foldEdits:() => {}});
});

test('draftParts splits the design from this tab\'s place in it', () => {
  const draft = {...newDraft(), editItem:'sofa', panelTab:'選中', spaces:[{id:'s1', name:'客廳'}, {id:'s2', name:'主臥'}], activeSpace:1, idea:'客廳'};
  const {content, view} = draftParts({draft});
  assert.equal(view.editItem, 'sofa');
  assert.equal(view.activeSpaceId, 's2');
  for (const key of VIEW_FIELDS) assert.equal(key in content, false, key);
  assert.equal(content.idea, '客廳');
  assert.notEqual(projectText({name:'A', draft}), projectText({name:'B', draft}), 'the name is part of the design');
  assert.equal(projectText({name:'A', draft:{...draft, editedAt:1}}), projectText({name:'A', draft:{...draft, editedAt:2}}), 'editedAt is not');
  assert.equal(JSON.parse(viewText({page:'edit', draft})).page, 'edit');
});

test('lightHistory keeps the last steps, leaves v1 sketch images out and keeps v2 snapshots exact', () => {
  const v1 = n => ({label:'step ' + n, before:{edits:{own:[{id:'o', sketch:'data:big'}]}}, after:{edits:{own:[]}}});
  const v2 = {label:'v2', before:{edits:{v:2, placements:[{instanceId:'p1'}]}, sofa:true}, after:{edits:{v:2, placements:[]}}};
  const light = lightHistory([...Array.from({length:25}, (_, n) => v1(n)), v2]);
  assert.equal(light.length, 20);
  assert.equal(light[0].label, 'step 6');
  assert.deepEqual(light[0].before.edits.own, [{id:'o'}]);
  assert.equal(light.at(-1).before, v2.before, 'a v2 snapshot is kept as it is');
  assert.deepEqual(lightHistory(undefined), []);
  assert.deepEqual(lightHistory([v2], 0), []);
});

test('settleView puts this tab in a room and at a time of day that exist', () => {
  const state = settleView({activeSpaceId:'s2', activeSpace:0, spaces:[{id:'s1', name:'客廳'}, {id:'s2', name:'主臥'}], room:12, daylight:'dusk'});
  assert.deepEqual([state.activeSpace, state.room, state.daylight], [1, 0, 'noon']);
  const removed = settleView({activeSpace:1, spaces:[{id:'s1', name:'客廳'}, {id:'s2'}], room:3, daylight:'night'});
  assert.deepEqual([removed.activeSpace, removed.room, removed.daylight], [0, 3, 'night']);
});

// Drafts as earlier versions saved them (the IndexedDB record's `draft`, Sets and Maps in their saved form).
const v1Record = {id:'demo-1-abc', name:'新家 1', number:1, rev:3, page:'edit', draft:{
  room:0, style:1, unlocked:true, seen3D:true, changedRooms:{$set:[0]}, roomSizes:{$map:[[0, {w:5.6, d:4.7}]]},
  edits:{removed:['lamp'], positions:{sofa:{x:0.2, z:-1}}, own:[], locked:[], hidden:[]},
  history:[{label:'沙發已移動', before:{edits:{removed:[], positions:{}}, sofa:false, chair:false}, after:{edits:{removed:[], positions:{sofa:{x:0.2, z:-1}}}}}],
  homeModel:{usable:false}, aiPlan:{items:[]},
}};
const v2Record = {id:'demo-2-def', name:'新家 2', number:2, rev:1, draft:{
  room:0, style:0, unlocked:true, changedRooms:{$set:[]}, catalogRevisionCreated:7,
  edits:{v:2, nextInstance:3, placements:[{instanceId:'p1', selection:{itemId:'piece:sofa', variantIndex:0}, position:{x:0, z:0}, rotationY:0}], removedDefaults:[]},
  editsBaseline:{v:2, nextInstance:3, placements:[{instanceId:'p1', selection:{itemId:'piece:sofa', variantIndex:0}, position:{x:0, z:-1}, rotationY:0}], removedDefaults:[]},
}};

test('reading a v1 draft: today\'s defaults fill what it lacks, Sets and Maps come back, moments are cleared', () => {
  const restored = [];
  configurePersist({afterRestore:draft => restored.push(draft.edits)});
  const project = projectFromRecord(v1Record, {page:'edit', view:{editItem:'sofa', panelTab:'選中'}});
  const {draft} = project;
  assert.deepEqual([project.id, project.name, project.number, project.rev, project.page, project.isNew], ['demo-1-abc', '新家 1', 1, 3, 'edit', true]);
  assert.ok(draft.changedRooms instanceof Set && draft.changedRooms.has(0));
  assert.ok(draft.roomSizes instanceof Map && draft.roomSizes.get(0).w === 5.6);
  for (const key of ['removed', 'referenceSeen', 'dismissed', 'teams', 'excludedQuoteKeys']) assert.ok(draft[key] instanceof Set, key);
  assert.equal(draft.homeModel, undefined, 'a whole-home plan this version cannot use is dropped');
  assert.deepEqual([draft.aiPlan, draft.menu, draft.confirmReset], [null, null, false]);
  assert.deepEqual([draft.editItem, draft.panelTab, draft.daylight], ['sofa', '選中', 'noon']);
  assert.equal(draft.drawingTab, '平面', 'a field the old version did not have comes from a fresh draft');
  assert.deepEqual(draft.edits, v1Record.draft.edits, 'the v1 room is read as it was saved (converted later, on opening)');
  assert.equal(draft.history[0].label, '沙發已移動');
  assert.deepEqual(restored, [draft.edits], 'the page\'s upgrades run once');
  assert.equal(project.savedText, projectText(project), 'reading is not an edit');
  configurePersist({afterRestore:() => {}});
});

test('reading a v2 draft keeps the v2 room, its baseline and the catalogue revision exactly', () => {
  const project = projectFromRecord(v2Record, null);
  assert.deepEqual(project.draft.edits, v2Record.draft.edits);
  assert.deepEqual(project.draft.editsBaseline, v2Record.draft.editsBaseline);
  assert.equal(project.draft.catalogRevisionCreated, 7);
  assert.equal(project.page, 'project');
  // Saved again, it reads back the same.
  const again = projectFromRecord({...v2Record, draft:JSON.parse(encodeDraft(project.draft))}, null);
  assert.deepEqual(again.draft.edits, project.draft.edits);
  assert.equal(projectText(again), projectText(project));
});

test('a saved view comes from this tab first, then from an earlier version\'s default', () => {
  localStorage.setItem('interior-design.view.v2:' + v2Record.id, JSON.stringify({page:'materials', view:{editItem:'chair'}}));
  assert.equal(projectFromRecord(v2Record).page, 'materials');
  sessionStorage.setItem(VIEW_SESSION + v2Record.id, JSON.stringify({page:'edit', view:{editItem:'table'}}));
  const project = projectFromRecord(v2Record);
  assert.deepEqual([project.page, project.draft.editItem], ['edit', 'table']);
});

test('saveViews writes the place of each own project whose view changed, once', () => {
  const own = projectFromRecord(v2Record, null), example = {id:'example', isNew:false, draft:newDraft(), page:'result'};
  own.draft.editItem = 'lamp';
  const projects = new Map([[own.id, own], ['example', example]]);
  sessionStorage.items.clear();
  saveViews(projects);
  assert.deepEqual([...sessionStorage.items.keys()], [VIEW_SESSION + own.id]);
  assert.equal(JSON.parse(sessionStorage.items.get(VIEW_SESSION + own.id)).view.editItem, 'lamp');
  sessionStorage.items.clear();
  saveViews(projects);
  assert.equal(sessionStorage.items.size, 0, 'nothing changed since');
});
