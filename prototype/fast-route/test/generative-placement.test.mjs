import test from 'node:test';
import assert from 'node:assert/strict';
import { compileGenerativeHome } from '../lib/generative-home.js';
import { placeGenerativeRooms } from '../lib/generative-placement.js';
import { checkHome, signedArea, usableHomePlan } from '../lib/home-model.js';

const room = (id, name, kind, x, z, w, d, h = 2.8) => ({id, name, kind, x, z, w, d, h});
const link = (from, to, kind = 'door') => ({from, to, kind});
const roster = rooms => rooms.map(({id, name, kind}) => ({id, name, kind}));

function assess(proposal, context) {
  const saved = structuredClone({proposal, context});
  const adjusted = placeGenerativeRooms(proposal, context);
  assert.ok(adjusted, 'find a coherent arrangement without guessing more rooms');
  assert.deepEqual({proposal, context}, saved, 'leave input untouched');
  const result = compileGenerativeHome(adjusted, context);
  assert.ok(result.ok, result.message);
  assert.deepEqual(checkHome(result.home).errors, []);
  assert.ok(usableHomePlan(result.home));
  return {adjusted, home:result.home};
}

test('repairs two model designs with the same room count and different uses and links', () => {
  const couple = {
    rooms:[
      room('living', '客餐廳', '客廳', 0, 0, 4.8, 4.1),
      room('kitchen', '開放廚房', '廚房', 4.75, 0.2, 3.2, 3.4),
      room('study', '在家工作', '書房', -3.5, .4, 3.4, 2.8),
      room('bed', '主臥', '臥室', .1, 4.21, 3.5, 3.3),
    ],
    doors:[link('living','kitchen'),link('living','study'),link('living','bed')],
    finishes:[{id:'study', desk:'window'}], notes:['書房保留窗邊桌。'],
  };
  const family = {
    rooms:[
      room('living', '客廳遊戲區', '客廳', 0, 0, 4.4, 4.2),
      room('dining', '六人餐廳', '餐廳', -3.9, .2, 3.8, 3.4),
      room('kids', '小孩房', '臥室', 4.5, .4, 3.3, 3.2),
      room('bed', '主臥', '臥室', -3.5, 3.55, 3.5, 3.4),
    ],
    doors:[link('living','dining','opening'),link('living','kids'),link('dining','bed')],
  };
  const familyContext = {rooms:roster(family.rooms), allowCorridor:false};
  const coupleContext = {rooms:roster(couple.rooms), allowCorridor:false,
    requiredDoors:[link('living','kitchen','opening')]};
  Object.assign(coupleContext.rooms[0], {w:'4.83', d:4.1, h:3.05});
  assert.equal(compileGenerativeHome(couple,coupleContext).ok, false);
  assert.equal(compileGenerativeHome(family,familyContext).ok, false);

  const a = assess(couple,coupleContext), b = assess(family,familyContext);
  assert.deepEqual(a.adjusted.rooms.map(item => item.kind), ['客廳','廚房','書房','臥室']);
  assert.deepEqual(b.adjusted.rooms.map(item => item.kind), ['客廳','餐廳','臥室','臥室']);
  assert.deepEqual(a.adjusted.doors, [link('living','kitchen','opening'),...couple.doors.slice(1)]);
  assert.deepEqual(b.adjusted.doors, family.doors);
  assert.deepEqual(a.adjusted.finishes, couple.finishes);
  assert.deepEqual(a.adjusted.notes, couple.notes);
  assert.notDeepEqual(a.home.rooms.map(item => item.polygon), b.home.rooms.map(item => item.polygon));
  assert.deepEqual(a.home.rooms[0].dimensions, {w:'stated',d:'stated',h:'stated'});
  const [living, kitchen, study, bed] = a.adjusted.rooms;
  assert.equal(living.w, 4.83);
  assert.equal(living.d, 4.1);
  assert.equal(living.h, 3.05);
  assert.equal(kitchen.x, living.x + living.w, 'keep the kitchen to the right of the living space');
  assert.ok(study.x < living.x && bed.z > living.z, 'keep distinct model zones where feasible');
  assert.ok(a.home.openings.some(opening => opening.kind === 'opening' && opening.width === 1.2));
});

test('fits an omitted mandatory opening without discarding the model links', () => {
  const rooms = [
    room('living','客廳','客廳',0,0,4,4),
    room('kitchen','廚房','廚房',4.02,0,3,4),
    room('study','書房','書房',1.1,4.05,4.5,3.2),
  ];
  const doors = [link('living','kitchen'),link('living','study')];
  const opening = link('study','kitchen','opening');
  const {adjusted, home} = assess({rooms,doors},{rooms,requiredDoors:[opening]});
  assert.deepEqual(adjusted.doors,[...doors, opening]);
  assert.equal(home.openings.length,3);
  assert.equal(home.openings.find(item => item.kind === 'opening').width,1.2);
});

test('adjusts only estimated floor axes toward the target area', () => {
  const proposal = {
    rooms:[room('living','客廳','客廳',0,0,3,3),room('study','書房','書房',3,0,3,3)],
    doors:[link('living','study')],
  };
  const rooms = roster(proposal.rooms);
  rooms[0].w = '3';
  rooms[0].d = 3;
  rooms[1].d = 3;
  const areaPing = 10;
  const {adjusted, home} = assess(proposal, {rooms, areaPing});
  assert.equal(adjusted.rooms[0].w, 3);
  assert.equal(adjusted.rooms[0].d, 3);
  assert.equal(adjusted.rooms[1].d, 3);
  assert.ok(adjusted.rooms[1].w > 7);
  const area = home.rooms.reduce((total, room) => total + signedArea(room.polygon), 0);
  assert.ok(Math.abs(area / 3.3058 - areaPing) < 0.01);
  rooms[1].w = 3;
  assert.equal(placeGenerativeRooms(proposal,{rooms, areaPing}), null, 'all fixed dimensions preclude the target');
});

test('preserves an extra modeled corridor only when the brief permits one', () => {
  const rooms = [
    room('living','客廳','客廳',0,0,5,4),room('bed','主臥','臥室',4.99,1,3.5,3.4),
    room('study','書房','書房',-3.32,0.08,3.3,3.2),room('hall','走道','走道',0,4.01,8.8,1.2),
  ];
  const proposal = {rooms, doors:[link('hall','living'),link('hall','bed'),link('hall','study')]};
  const requested = roster(rooms.slice(0,3));
  const result = assess(proposal,{rooms:requested});
  const hall = result.adjusted.rooms.find(room => room.id === 'hall');
  assert.equal(hall.kind,'走道');
  assert.equal(result.home.openings.length,3);
  assert.equal(placeGenerativeRooms(proposal,{rooms:requested,allowCorridor:false}), null);
});

test('declines missing rooms, disconnected or impossible graphs and unbounded inputs', () => {
  const rooms = Array.from({length:5}, (_, index) => room('r' + index,'房間 ' + index,'臥室',index * 2.2,0,2,2));
  const doors = rooms.flatMap((a, index) => rooms.slice(index + 1).map(b => link(a.id,b.id,'opening')));
  assert.equal(placeGenerativeRooms({rooms,doors},{rooms:roster(rooms)}),null,'five mutually adjacent rectangles are impossible');
  assert.equal(placeGenerativeRooms({rooms,doors:doors.slice(0,1)},{rooms:roster(rooms)}),null,'do not invent a graph');
  assert.equal(placeGenerativeRooms({rooms:rooms.slice(0,-1),doors},{rooms:roster(rooms)}),null,'do not invent missing rooms');
  assert.equal(placeGenerativeRooms({rooms,doors:[...doors,link('r0','r1')]},{rooms:roster(rooms)}),null,'duplicate pair');
  assert.equal(placeGenerativeRooms({rooms:Array(14).fill(rooms[0]),doors},{rooms:roster(rooms)}),null);
  assert.equal(placeGenerativeRooms({rooms,doors:Array(79).fill(doors[0])},{rooms:roster(rooms)}),null);
  assert.equal(placeGenerativeRooms({rooms,doors},{rooms:[...roster(rooms).slice(0,-1),{...rooms.at(-1),w:'?' }]}),null);
});

test('a maximum-size connected proposal completes the bounded placement search', () => {
  const hall = room('hall','走道','走道',0,0,21,1.4);
  const rooms = Array.from({length:12}, (_, index) => room('r' + index,'房間 ' + index,'臥室',
    (index % 6) * 3.5, index < 6 ? -3.099 : 1.399, 3, 3.1));
  const proposal = {rooms:[...rooms,hall],doors:rooms.map(item => link('hall',item.id))};
  const {home} = assess(proposal,{rooms:roster(rooms)});
  assert.equal(home.rooms.length,13);
  assert.equal(home.openings.length,12);
});
