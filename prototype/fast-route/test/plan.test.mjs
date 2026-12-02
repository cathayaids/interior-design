import test from 'node:test';
import assert from 'node:assert/strict';
import { roomsFromPlan, PLAN_SCHEMA, photoFromAnalysis, planResponseFromAnalysis, savedPlanRoomSize } from '../lib/plan.js';
import { serialize, restore } from '../lib/persist.js';
import { photoFinishLook } from '../lib/photo-finish.js';
import { houseAAnalysis } from './fixtures/plan/house-a.mjs';

const room = (name, length_m, width_m, size_source = 'labeled') => ({ name, length_m, width_m, size_source });

test('labeled sizes are taken as read; converted or guessed ones are marked for confirmation', () => {
  const rooms = roomsFromPlan({ is_floor_plan: true, rooms: [room('客廳', 5.62, 4.2), room('主臥', 3.9, 4.3, 'scaled'), room('書房', 3, 2.6, 'guessed')] });
  assert.deepEqual(rooms.map((r) => [r.id, r.name, r.len, r.wid, r.unsure ?? false]), [['r1', '客廳', '5.6', '4.2', false], ['r2', '主臥', '4.3', '3.9', true], ['r3', '書房', '3', '2.6', true]]);
  assert.ok(rooms.every((r) => r.on && Array.isArray(r.edits)));
});

test('sizes outside what a room can be are pulled into range and marked', () => {
  const [bath, hall] = roomsFromPlan({ is_floor_plan: true, rooms: [room('客衛', 1.8, 1.5), room('客廳', 420, 380)] });
  assert.deepEqual([bath.len, bath.wid, bath.unsure], ['2', '2', true]);
  assert.deepEqual([hall.len, hall.wid, hall.unsure], ['60', '60', true]);
});

test('a saved measured plan recovers long and short wall lengths by project room ID', () => {
  const {homeModel} = planResponseFromAnalysis(houseAAnalysis);
  const living = homeModel.rooms.find(room => room.name === '客廳');
  living.id = 'living-project-id';
  assert.deepEqual(savedPlanRoomSize(homeModel, living.id), {w:4,d:3});
  assert.equal(savedPlanRoomSize(homeModel, living.roomRef), undefined);
  living.polygon = living.polygon.map(([x,z]) => [(x-z) / Math.SQRT2, (x+z) / Math.SQRT2]).reverse();
  assert.deepEqual(savedPlanRoomSize(homeModel, living.id), {w:4,d:3});
});

test('a saved plan never recovers precise sizes from irregular outlines or an unknown scale', () => {
  const {homeModel} = planResponseFromAnalysis(houseAAnalysis);
  const living = homeModel.rooms.find(room => room.name === '客廳');
  assert.equal(savedPlanRoomSize({...homeModel, scale:{method:'dimension'}}, living.id), undefined);
  assert.equal(savedPlanRoomSize({...homeModel, scale:{method:'guess',metres:4}}, living.id), undefined);
  living.polygon = [[0,0],[4,0],[4,2],[2,2],[2,3],[0,3]];
  assert.equal(savedPlanRoomSize(homeModel, living.id), undefined);
  living.polygon = [[0,0],[4,0],[3.5,3],[0,3]];
  assert.equal(savedPlanRoomSize(homeModel, living.id), undefined);
});

test('bad rows are dropped, long names cut, repeated names numbered', () => {
  const rooms = roomsFromPlan({ is_floor_plan: true, rooms: [null, room('', 3, 3), room('臥室', 3, 3), room('臥室', 3.2, 3), room('一二三四五六七八九十', 3, 3), room('<b>廚房</b>', NaN, 2)] });
  assert.deepEqual(rooms.map((r) => r.name), ['臥室', '臥室 2', '一二三四五六七八', 'b 廚房 /b']);
  assert.equal(rooms[3].unsure, true);
  assert.deepEqual(rooms.map(room => room.identityAmbiguous ?? false), [true,true,false,false]);
  assert.ok(rooms.every((r) => r.name.length <= 8 && !/[<>&"']/.test(r.name)));
});

test('not a floor plan, or nothing readable, gives null', () => {
  assert.equal(roomsFromPlan({ is_floor_plan: false, rooms: [room('客廳', 5, 4)] }), null);
  assert.equal(roomsFromPlan({ is_floor_plan: true, rooms: [] }), null);
  assert.equal(roomsFromPlan(null), null);
  assert.equal(roomsFromPlan('客廳'), null);
});

test('the schema is strict enough for structured output', () => {
  assert.equal(PLAN_SCHEMA.additionalProperties, false);
  assert.equal(PLAN_SCHEMA.properties.rooms.items.additionalProperties, false);
  assert.deepEqual(PLAN_SCHEMA.properties.rooms.items.required, Object.keys(PLAN_SCHEMA.properties.rooms.items.properties));
});

test('rooms read from a plan survive a reload, with their 請確認 marks', () => {
  const blank = { step: 1, reached: 1, scores: { warm: 0 }, swiped: 0, liked: 0, docs: [], cond: { space: '客廳' }, versions: [], v: 0, view: 'A', history: [], reasons: [] };
  const rooms = roomsFromPlan({ is_floor_plan: true, rooms: [room('客廳', 5.6, 4.2), room('主臥', 4.3, 3.9, 'scaled')] });
  const back = restore(serialize({ ...blank, started: true, home: { rooms, style: null, read: true }, room: 'r2' }), blank);
  assert.equal(back.home.read, true);
  assert.deepEqual(back.home.rooms.map((r) => r.unsure ?? false), [false, true]);
  assert.equal(restore(JSON.stringify({ ...JSON.parse(serialize({ ...blank, started: true, home: { rooms: [{ ...rooms[0], unsure: 'x' }] }, room: 'r1' })) }), blank).home, null);
});

test('room photos only suggest visible facts and never yield measured dimensions', () => {
  const photo = photoFromAnalysis({room:'客廳',windowType:'無窗',observations:[],w:9,h:3,floorMaterial:'木紋',
    largeFurniture:[{label:'單椅',confidence:'high'},{label:'單椅',confidence:'high'}],confidence:{room:'high',floorMaterial:'unknown'}});
  assert.equal(photo.room, '客廳');
  assert.equal(photo.windowType, undefined);
  assert.equal(photo.confidence.room, 'high');
  assert.equal(photo.confidence.floorMaterial, null);
  assert.equal(photo.w, undefined);
  assert.deepEqual(photo.largeFurniture,[{label:'單椅',confidence:'high'}]);
  assert.equal(photoFromAnalysis({room:'空間',observations:[]}).confidence.room, null);
});

test('photo finishes use the adopted photo rather than the thumbnail being viewed, and explicit edits take precedence', () => {
  const office = {mediaId:'office', analysis:{floorMaterial:'灰色地毯', wallMaterial:'玻璃隔間、磚牆',
    confidence:{floorMaterial:'high',wallMaterial:'high'}}};
  const bedroom = {mediaId:'bedroom', analysis:{floorMaterial:'深色木地板', wallMaterial:'白色漆面牆',
    confidence:{floorMaterial:'medium',wallMaterial:'high'}, review:{floorMaterial:'confirmed'}}};
  const space = {source:'photo', activePhotoId:'office', photos:[office,bedroom],
    photoApplied:{floorMaterial:'office', wallMaterial:'office'}};
  assert.deepEqual(photoFinishLook(space), {floor:'#817e7a', floorTex:undefined, floorType:'carpet', proposalFloor:true, existingFloor:true});
  assert.deepEqual(photoFinishLook(space, {materials:{floor:'light'}}), {});
  assert.deepEqual(photoFinishLook({...space, source:'plan'}), {});
  assert.deepEqual(photoFinishLook({...space, activePhotoId:'bedroom'}), photoFinishLook(space));
  const alternate = {...space, photoApplied:{floorMaterial:'bedroom', wallMaterial:'bedroom'}};
  assert.equal(photoFinishLook(alternate).floor, '#7a5a40');
  assert.equal(photoFinishLook(alternate).wall, '#f3ece0');
  bedroom.analysis.review.floorMaterial = 'rejected';
  assert.equal(photoFinishLook(alternate).floor, undefined);
  assert.equal(photoFinishLook({source:'photo', photos:[{analysis:{observations:[]}}]}).floor, undefined);
});

test('clear office furnishings suggest a study for confirmation without asserting the room type', () => {
  const desk = {label:'辦公桌', confidence:'high'};
  const monitor = {label:'電腦螢幕', confidence:'high'};
  const photo = photoFromAnalysis({observations:[], largeFurniture:[desk,monitor]});
  assert.equal(photo.room, '書房');
  assert.equal(photo.confidence.room, 'medium');
  assert.deepEqual(photoFromAnalysis(photo), photo);
  assert.equal(photoFromAnalysis({observations:[], largeFurniture:[desk]}).room, null);
});
