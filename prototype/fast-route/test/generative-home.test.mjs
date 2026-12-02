import './three-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { compileGenerativeHome } from '../lib/generative-home.js';
import { checkHome, roomGeometry, usableHomePlan } from '../lib/home-model.js';
import { wholeHomePlan } from '../lib/home-plan-svg.js';
import { roomReferencePlan } from '../lib/drawings.js';
import { planResponseFromAnalysis } from '../lib/plan.js';
import { houseAAnalysis } from './fixtures/plan/house-a.mjs';

function room(id, name, kind, x, z, w, d, h = 2.8) {
  return {id, name, kind, x, z, w, d, h};
}
const link = (from, to, kind) => kind ? {from, to, kind} : {from, to};
const roster = rooms => rooms.filter(r => r.kind !== '走道').map(({id, name, kind}) => ({id, name, kind}));

// Family A wants the three bedrooms to open independently onto one corridor.
function familyA() {
  const rooms = [
    room('living', '客廳', '客廳', 0, 4.2, 5, 4),
    room('dining', '餐廳', '餐廳', 5, 4.2, 4, 4),
    room('master', '主臥', '臥室', 0, 0, 4, 3),
    room('bed2', '次臥一', '臥室', 4, 0, 2.5, 3),
    room('bed3', '次臥二', '臥室', 6.5, 0, 2.5, 3),
    room('hall', '走道', '走道', 0, 3, 9, 1.2),
  ];
  const requiredDoors = rooms.slice(2, 5).map(r => link(r.id, 'hall'));
  const doors = [...requiredDoors, link('living','hall'), link('dining','living','opening')];
  const requested = roster(rooms);
  Object.assign(requested[2], {w:'4', d:3});
  return {proposal:{rooms, doors, notes:['三間臥室各自通往走道。']}, context:{rooms:requested, requiredDoors}};
}

// Family B shares the communal area with an open kitchen and wants a separate quiet study.
function familyB() {
  const rooms = [
    room('living', '客廳', '客廳', -4, 0, 4, 4),
    room('kitchen', '開放廚房', '廚房', 0, 0, 3, 4),
    room('study', '安靜書房', '書房', -4, 4, 4, 3, 3.1),
  ];
  const doors = [link('living','kitchen','opening'), link('study','living')];
  const requested = roster(rooms);
  requested[2].h = '3.1';
  return {proposal:{rooms, doors}, context:{rooms:requested, requiredDoors:[link('living','kitchen','opening')], allowCorridor:false}};
}

function success({proposal, context}) {
  const result = compileGenerativeHome(proposal, context);
  assert.equal(result.ok, true, result.message);
  assert.ok(usableHomePlan(JSON.parse(JSON.stringify(result.home))));
  assert.deepEqual(checkHome(result.home).errors, []);
  return result.home;
}

function fails(code, fixture, modify) {
  const {proposal, context} = fixture();
  modify(proposal, context);
  const result = compileGenerativeHome(proposal, context);
  assert.equal(result.ok, false);
  assert.equal(result.code, code, result.message);
  assert.ok(result.message);
  assert.equal(Object.hasOwn(result, 'home'), false);
}

test('三房兩廳 retains names, fixed dimensions, each bedroom door, and the split corridor partitions', () => {
  const home = success(familyA());
  assert.deepEqual(home.rooms.map(r => r.type), ['客廳','餐廳','臥室','臥室','臥室','走道']);
  assert.deepEqual(home.rooms[2].polygon, [[0,0],[4,0],[4,3],[0,3]]);
  assert.deepEqual(home.rooms[2].dimensions, {w:'stated', d:'stated', h:'estimated'});
  assert.equal(home.walls.filter(w => w.a[1] === 3 && w.b[1] === 3 && w.left && w.right).length, 3);
  for (const opening of home.openings) {
    const wall = home.walls.find(w => w.id === opening.wall);
    for (const id of [wall.left, wall.right]) {
      const geometry = roomGeometry(home, id);
      assert.ok(geometry.shape.openings.some(o => o.id === opening.id));
      assert.ok(geometry.shape.walls.some(w => w.id === wall.id));
      assert.ok(roomReferencePlan(geometry, {name:'橡木'}).includes('data-opening="' + opening.id + '"'));
    }
  }
  assert.equal(home.source.kind, 'brief');
  assert.equal(home.source.converter, 'generative-home/1');
  assert.equal(home.status, 'draft');
  assert.equal(home.north, null);
  assert.ok(home.warnings.some(w => w.code === 'ai-layout'));
  assert.ok(home.openings.every(o => o.kind !== 'window' && !o.door?.main));
});

test('different rooms, arrangement and open kitchen flow through the existing 2D and 3D inputs', () => {
  const home = success(familyB()), plan = wholeHomePlan(home, 'study');
  assert.notEqual(plan, wholeHomePlan(success(familyA()), 'master'));
  assert.deepEqual(home.rooms.map(r => r.type), ['客廳','廚房','書房']);
  assert.deepEqual(home.rooms[2].polygon, [[-4,4],[0,4],[0,7],[-4,7]]);
  assert.deepEqual(roomGeometry(home, 'study').shape.polygon, home.rooms[2].polygon);
  assert.equal(roomGeometry(home, 'study').h, 3.1);
  assert.ok(plan.includes('data-plan-room="study"'));
  assert.ok(plan.includes('data-kind="opening"'));
  assert.equal(roomGeometry(home, 'kitchen').shape.openings[0].kind, 'opening');
  assert.equal(home.openings.length, 2);
});

test('the plan and actual Three.js room shells cut the same shared doorway on both sides', async () => {
  const {buildScene} = await import('../lib/scene.js');
  const home = success(familyB());
  const open = home.openings.find(o => o.kind === 'opening');
  const wall = home.walls.find(w => w.id === open.wall);
  const svg = wholeHomePlan(home, 'living');
  assert.ok(svg.includes('data-opening="' + open.id + '"'));
  const look = {name:'橡木', floor:'#c9a77c', wall:'#f2efe9', sofa:'#d5c7af',
    accent:'#a2562d', cabinet:'#d8c3a5', rug:'#e8e0d2'};
  for (const id of [wall.left, wall.right]) {
    const scene = buildScene(look, {size:roomGeometry(home, id)});
    try {
      const mesh = scene.scene.getObjectByName('wall:' + wall.id).children[0];
      assert.ok(mesh.geometry.groups.reduce((total, group) => total + group.count, 0) > 36,
        'The shared wall has a cutout in the room mesh');
    } finally {
      scene.dispose();
    }
  }
});

test('original scaled plan wins intact over proposed rooms, partitions and doors', () => {
  const original = planResponseFromAnalysis(houseAAnalysis).homeModel;
  const snapshot = structuredClone(original);
  const {proposal, context} = familyB();
  const {home} = compileGenerativeHome(proposal, {...context, confirmedHome:original});
  assert.deepEqual(home, snapshot);
  assert.deepEqual(original, snapshot);
  assert.ok(home.openings.some(o => o.kind === 'window'));
  assert.equal(home.source.kind, 'plan');
  assert.equal(compileGenerativeHome(null, {confirmedHome:original}).ok, true);
  assert.equal(compileGenerativeHome(proposal, {...context, confirmedHome:{}}).code, 'confirmed-plan');
});

test('rejects hard dimension changes including axis swaps, and distinguishes estimates from confirmed dimensions', () => {
  for (const [w, d] of [[4.001,3],[3,4]]) {
    fails('dimension', familyA, p => Object.assign(p.rooms[2], {w,d}));
  }
  fails('dimension', familyB, p => { p.rooms[2].h = 3; });
  fails('dimension', familyB, (_, c) => { c.rooms[0].w = 'oops'; });
  const {proposal, context} = familyB();
  proposal.rooms[0].name = '模型擅改名稱';
  assert.equal(success({proposal, context}).rooms[0].name, '客廳');
});

test('rejects missing, surplus, duplicated or retyped requested rooms and unsupported kinds', () => {
  fails('rooms', familyA, p => p.rooms.splice(2, 1));
  fails('rooms', familyA, p => { p.rooms[2].id = 'bed2'; });
  fails('rooms', familyA, p => { p.rooms[2].kind = '廚房'; });
  fails('rooms', familyA, p => { p.rooms[2].kind = '舞廳'; });
  fails('rooms', familyA, p => p.rooms.push(room('extra','書房','書房',10,0,3,3)));
  fails('rooms', familyA, p => p.rooms.push(room('extra','走道','走道',10,0,3,1)));
  fails('rooms', familyB, p => p.rooms.push(room('extra','走道','走道',6,0,2,2)));
});

test('rejects even a 1 mm overlap, corner-only contact, gaps, and shared walls too short for a door', () => {
  fails('overlap', familyB, p => { p.rooms[1].x = -0.001; });
  for (const [x,z] of [[0,4],[0.001,0],[0,3.5]]) {
    fails('shared-wall', familyB, p => Object.assign(p.rooms[1], {x,z}));
  }
});

test('all rooms must be reachable through declared portals, including separately connected groups', () => {
  fails('unreachable', familyA, (p,c) => {
    p.doors = [link('master','hall'), link('bed2','hall'), link('bed3','hall'), link('living','dining')];
    c.requiredDoors = [];
  });
  fails('adjacency', familyB, p => { p.doors[0].kind = 'door'; });
  fails('adjacency', familyB, (_,c) => c.requiredDoors.push(link('study','kitchen')));
  fails('doors', familyB, p => p.doors.push(link('kitchen','living')));
  fails('doors', familyB, p => p.doors.push(link('study','unknown')));
});

test('rejects malformed or oversized model data without writing a partial home', () => {
  for (const value of [Infinity, null, '4', 2.0001]) fails('geometry', familyB, p => { p.rooms[0].w = value; });
  fails('notes', familyB, p => { p.notes = [42]; });
  fails('doors', familyB, p => { p.doors = Array(181).fill(null); });
  fails('rooms', familyB, p => { p.rooms = Array(37).fill(null); });
  assert.equal(compileGenerativeHome(null, null).code, 'rooms');
  const {proposal} = familyB();
  assert.equal(compileGenerativeHome({...proposal, confirmedHome:{}, requiredDoors:[]}).ok, false);
});
