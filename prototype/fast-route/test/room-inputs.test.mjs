import { fixture } from './home-fixtures.mjs';
import { roomGeometry } from '../lib/home-model.js';
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRoomInputs, spaceKey } from '../lib/room-inputs.js';
import { emptyRoomState, setCatalog } from '../lib/edit-commands.js';
import { normalizeRoomStateV2 } from '../lib/room-state-v2.js';
import { roomSize } from '../lib/layout.js';
import { loadCatalog } from './catalog-env.mjs';

const { cat } = loadCatalog();
before(() => setCatalog(cat));
const space = (id, kind = '客廳') => ({id, name:kind, kind, defaults:[5, 4.2], w:'', d:'', h:''});
const state = () => ({style:0, activeSpace:0, changedRooms:new Set(), chairChanged:false, own:[], removed:new Set()});

test('room ownership stays with the first living room through renames and another living room', () => {
  const draft = {...state(), spaces:[space('a'), space('b')]}, inputs = createRoomInputs(draft);
  assert.equal(inputs.draftRoomId(), 'a');
  draft.spaces[0].name = 'Renamed';
  draft.spaces.reverse();
  assert.equal(inputs.editsTarget(draft.spaces[1]), draft);
  assert.equal(inputs.editsTarget(draft.spaces[0]), draft.spaces[0]);
  const unnamed = {};
  assert.equal(spaceKey(unnamed), spaceKey(unnamed));
});

test('legacy own pieces, positions and removed sets migrate once without leaking to the next room', () => {
  const a = space('a'), b = space('b', '臥室');
  const draft = {...state(), spaces:[a,b], positions:{chair:{x:1,z:2}}, removed:new Set(['table']),
    own:[{w:40,d:50,h:60,sketch:'first'}, {space:b,w:30,d:40,h:50,sketch:'second'}]};
  const inputs = createRoomInputs(draft), first = inputs.roomEdits(a);
  assert.deepEqual(first.positions.chair, {x:1,z:2});
  assert.deepEqual(first.removed, ['table']);
  assert.equal(first.own[0].sketch, 'first');
  const second = inputs.roomEdits(b);
  assert.equal(second.own[0].sketch, 'second');
  assert.deepEqual(second.removed, []);
  assert.deepEqual(draft.own, []);
  assert.deepEqual(inputs.roomEdits(a), first);
});

test('space presets preserve roomRef and the exact layout size rules', () => {
  const inputs = createRoomInputs(state()), s = {...space('a'),w:'3.7',d:'2.9',h:'2.6',roomRef:{roomId:'source'}};
  assert.deepEqual(inputs.spaceSize(s), {...roomSize({len:'3.7',wid:'2.9',height:'2.6'},5),roomRef:s.roomRef});
});

test('manual rooms retain millimetre dimensions and ignore non-plan home outlines', () => {
  const s = {...space('a','書房'),w:'2.431',d:'2.763',h:'2.651', window:'無窗',
    generatedFinishes:{desk:'window'}};
  const draft = {...state(),spaces:[s],manualLayout:'ready',homeModel:{source:{kind:'manual'},rooms:[]}};
  const room = createRoomInputs(draft).focusedRoomGeometry(s);
  assert.deepEqual([room.w,room.d,room.h], [2.431,2.763,2.651]);
  assert.equal(room.windowType,'無窗');
  assert.equal(room.deskByWindow,true);
  assert.equal(room.designFurniture,s.generatedFinishes);
});

test('generated finishes and an explicit AI proposal retain their precedence', () => {
  const s = {...space('a'),source:'photo',generatedFinishes:{desk:'window'},aiProposal:{desk:'none'}};
  const inputs = createRoomInputs({...state(),spaces:[s]});
  assert.equal(inputs.focusedRoomGeometry(s).proposalDesk,'none');
  assert.equal(inputs.focusedRoomGeometry(s,{desk:'wall'}).proposalDesk,'wall');
  assert.equal(inputs.focusedRoomGeometry(s).photoReference,true);
  const kitchen = {...space('k','廚房'),generatedFinishes:{kitchenIsland:false}};
  assert.equal(inputs.focusedRoomGeometry(kitchen).openKitchen,false);
});

test('legacy reference rooms use the supplied condition; active rooms need none', () => {
  const draft = {...state(),appliedLayout:true}, inputs = createRoomInputs(draft);
  const condition = {space:'廚房',ping:5,len:4,wid:3,height:2.8,edits:emptyRoomState()};
  const room = inputs.referenceRoom(condition);
  assert.equal(room.openKitchen,true);
  assert.equal(room.reference,true);
  assert.equal(room.space,'廚房');
  draft.spaces = [space('a')];
  assert.deepEqual(inputs.referenceRoom(), inputs.focusedRoomGeometry(draft.spaces[0]));
});

test('loose furniture gets one free position and keeps existing positions', () => {
  const inputs = createRoomInputs(state());
  const room = {w:5,d:4.2,h:2.8,space:'客廳',edits:{...emptyRoomState(),own:[{id:'own-1',w:40,d:40,h:60}],added:[]}};
  assert.equal(inputs.placeLoose(room),room);
  assert.ok(Number.isFinite(room.edits.own[0].x));
  assert.ok(Number.isFinite(room.edits.own[0].z));
  const saved = structuredClone(room);
  inputs.placeLoose(room);
  assert.deepEqual(room,saved);
});

test('edit room retains base style and v2 baseline, sketches and colourway mirrors', () => {
  const s = space('a');
  const edits = normalizeRoomStateV2({v:2,catalogRevision:'r5',layoutRev:'layout-v1',nextInstance:2,placements:[{
    instanceId:'i1',custom:{kind:'own',sizeMm:{w:400,d:500,h:600}},position:{x:1,z:1},rotationY:0,origin:'user',
  }]});
  const draft = {...state(),spaces:[s],edits,ownSketches:{i1:'saved-sketch'}};
  const inputs = createRoomInputs(draft);
  assert.equal(inputs.roomEdits(s).own[0].sketch,'saved-sketch');
  assert.deepEqual(draft.editsBaseline,edits);
  assert.notEqual(draft.editsBaseline,edits);
  const room = inputs.editRoom(s);
  assert.equal(room.baseStyle,'無印日式');
  assert.ok(room.baselineState);
  assert.equal(draft.changedRooms.has(0),false);
});


test('an uploaded plan keeps its polygon and openings even when manual sizes are ready', () => {
  const home = fixture('l-shape');
  home.source.kind = 'plan';
  const s = {...space('living'),w:'9',d:'8'};
  const draft = {...state(),spaces:[s],homeModel:home,manualLayout:'ready'};
  const inputs = createRoomInputs(draft), room = inputs.focusedRoomGeometry(s);
  const expected = roomGeometry(home,'living',{space:'客廳'});
  assert.deepEqual(room.shape,expected.shape);
  assert.deepEqual([room.w,room.d,room.windowType], [expected.w,expected.d,expected.windowType]);
  assert.deepEqual(inputs.referenceRoom(),room);
  assert.deepEqual(inputs.editRoom().shape,room.shape);
});

test('v1 colourway changes stay on their owning room and retain the style defaults', () => {
  const a = space('a'), b = space('b');
  const draft = {...state(),spaces:[a,b],style:1}, inputs = createRoomInputs(draft);
  assert.deepEqual(inputs.colourways(b),{sofa:true,chair:false});
  inputs.setColourway(a,'sofa',true);
  inputs.setColourway(b,'chair',true);
  assert.equal(draft.changedRooms.has(0),true);
  assert.equal(draft.chairChanged,false);
  assert.deepEqual(draft.pickedColourways,['sofa']);
  // #76: a room keeps only its picks; what was not picked follows the style.
  assert.deepEqual(b.colourways,{chair:true});
  assert.deepEqual(inputs.colourways(b),{sofa:true,chair:true});
  assert.deepEqual(inputs.pickedColourways(b),['chair']);
  inputs.setColourway(b,'chair',null);
  assert.equal(b.colourways,undefined);
  assert.deepEqual(inputs.colourways(b),{sofa:true,chair:false});
});


test('reading another draft with an undefined space keeps the current draft default, not the saved active room', () => {
  const current = state(), bedroom = space('b','臥室');
  const other = {...state(),spaces:[bedroom],edits:{...emptyRoomState(),removed:['chair']}};
  const inputs = createRoomInputs(current);
  assert.deepEqual(inputs.roomEdits(undefined,other).removed,['chair']);
  assert.equal(bedroom.edits,undefined);
});
