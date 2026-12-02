import test from 'node:test';
import assert from 'node:assert/strict';
import { checkHome, roomGeometry, signedArea, usableHomePlan } from '../lib/home-model.js';
import { roomReferencePlan, wireframeDrawingSet } from '../lib/drawings.js';
import { planResponseFromAnalysis, PLAN_SCHEMA, roomsFromPlan, SPACE_IMAGE_SCHEMA } from '../lib/plan.js';
import { homeModelFromPlan } from '../lib/plan-geometry.js';
import { houseAAnalysis } from './fixtures/plan/house-a.mjs';

const tolerance = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.001, `${actual} ≈ ${expected}`);

test('rejects untyped and incomplete persisted geometry before any drawing is generated', () => {
  const {homeModel} = planResponseFromAnalysis(houseAAnalysis);
  assert.ok(usableHomePlan(homeModel));
  const coordinate = structuredClone(homeModel);
  coordinate.rooms[0].polygon[0][0] = '0';
  assert.equal(usableHomePlan(coordinate), false);
  const thickness = structuredClone(homeModel);
  thickness.walls[0].thickness = '0.12';
  assert.equal(usableHomePlan(thickness), false);
  assert.equal(usableHomePlan({...homeModel, openings:undefined}), false);
  const thinDiagonal = structuredClone(homeModel);
  thinDiagonal.rooms[0].polygon = [[0,0],[6.4,6.4],[6.4,6.6],[0,0.2]];
  assert.equal(usableHomePlan(thinDiagonal), false);
});

test('the room plan and its handover drawing use the same opening on the same shared wall', () => {
  const {homeModel} = planResponseFromAnalysis(houseAAnalysis);
  const room = {...roomGeometry(homeModel, 'r2'), name:'書房'};
  const look = {name:'靜謐橡木'};
  const reference = roomReferencePlan(room, look);
  const sheet = wireframeDrawingSet(room, look, '2026-12-01').find(item => item.no === 'A-01').svg;
  for (const svg of [reference, sheet]) {
    assert.match(svg, /data-opening="plan-opening-3"/);
    assert.doesNotMatch(svg, /門（示意）|data-opening="plan-opening-4"/);
  }
});

test('scaled whole-home response preserves the room list, corridor, shared walls and openings', () => {
  const {rooms, homeModel:home} = planResponseFromAnalysis(houseAAnalysis);
  assert.deepEqual(rooms, roomsFromPlan(houseAAnalysis));
  assert.equal(home.schema, 'homemodel/1');
  assert.equal(home.status, 'draft');
  assert.equal(home.units, 'm');
  assert.equal(home.north, null);
  assert.equal(home.scale.metres, 4);
  assert.equal(home.source.kind, 'plan');
  assert.deepEqual(home.source.imageBox, houseAAnalysis.geometry.canvas);
  assert.deepEqual(checkHome(home).errors, []);
  assert.deepEqual(home.rooms.map(({id, roomRef, name, type}) => [id, roomRef, name, type]), [
    ['r1', 'r1', '客廳', '客廳'], ['r2', 'r2', '書房', '書房'], ['r3', 'r3', '廚房', '廚房'],
    ['circulation-1', undefined, '走道', '走道'],
  ]);
  tolerance(home.rooms.slice(0, 3).reduce((sum, room) => sum + signedArea(room.polygon), 0), 30);
  tolerance(home.rooms.reduce((sum, room) => sum + signedArea(room.polygon), 0), 40);
  const links = home.openings.map(item => {
    const wall = home.walls.find(wall => wall.id === item.wall);
    return [item.kind, wall.left, wall.right];
  });
  assert.deepEqual(links, [
    ['window', null, 'r1'],
    ['door', 'r1', 'circulation-1'],
    ['door', 'r2', 'circulation-1'],
    ['door', 'r3', 'circulation-1'],
  ]);
  assert.equal(home.walls.filter(wall => wall.left === 'r3' && wall.right === 'r2').length, 1);
  assert.ok(home.openings.every(opening => !opening.door?.main));
  const study = roomGeometry(home, 'r2');
  const hall = roomGeometry(home, 'circulation-1');
  assert.equal(study.space, '書房');
  assert.deepEqual(study.shape.openings.map(opening => opening.id), ['plan-opening-3']);
  assert.deepEqual(hall.shape.openings.map(opening => opening.id), ['plan-opening-2', 'plan-opening-3', 'plan-opening-4']);
  tolerance(study.shape.openings[0].offset, 1.07);
  assert.ok(home.warnings.some(warning => warning.code === 'plan-vertical-unknown'));
});

function mergedWallTrace() {
  const candidate = structuredClone(houseAAnalysis);
  const {walls, openings} = candidate.geometry;
  const top = {a:walls[0].a, b:walls[4].b};
  const hall = {a:walls[1].a, b:walls[5].b};
  candidate.geometry.walls = [top, hall, ...walls.slice(6)];
  openings[0] = {...openings[0], start:0.1, end:0.23};
  for (const [index, base] of [0, 4, 7].entries()) {
    const door = openings[index + 1];
    const originalSpan = index === 0 ? 4 : 3;
    door.start = (base + door.start * originalSpan) / 10;
    door.end = (base + door.end * originalSpan) / 10;
    door.wall_number = 2;
  }
  return candidate;
}

test('a long recognized wall is split at its actual junctions and openings stay at their source positions', () => {
  const candidate = mergedWallTrace();
  const {homeModel:home} = planResponseFromAnalysis(candidate);
  assert.ok(home);
  assert.deepEqual(checkHome(home).errors, []);
  const hall = home.walls.filter(wall => wall.sourceWall === 'plan-wall-2');
  assert.deepEqual(hall.map(wall => [wall.left, wall.right]), [
    ['r1', 'circulation-1'], ['r2', 'circulation-1'], ['r3', 'circulation-1'],
  ]);
  assert.deepEqual(hall.slice(1).map(wall => wall.a), hall.slice(0, -1).map(wall => wall.b));
  assert.deepEqual(home.openings.map(opening => opening.wall), [
    'plan-wall-1-part-1', 'plan-wall-2-part-1', 'plan-wall-2-part-2', 'plan-wall-2-part-3',
  ]);
  const studies = roomGeometry(home, 'r2').shape.openings;
  assert.deepEqual(studies.map(opening => opening.id), ['plan-opening-3']);
  tolerance(studies[0].offset, 1.07);
  for (const [index, absoluteX] of [2.25, 1.47, 5.67, 8.82].entries()) {
    const opening = home.openings[index];
    const nextWall = home.walls.find(wall => wall.id === opening.wall);
    tolerance(nextWall.a[0] + opening.offset, absoluteX);
  }
});

test('small junction rounding is tolerated only on a recognized wall', () => {
  const candidate = mergedWallTrace();
  const sourceStudy = candidate.geometry.rooms[1];
  sourceStudy.polygon[0].x += 1;
  sourceStudy.polygon[3].x += 1;
  const {homeModel:home} = planResponseFromAnalysis(candidate);
  assert.ok(home);
  assert.deepEqual(home.walls.filter(wall => wall.sourceWall === 'plan-wall-2').map(wall => wall.left), ['r1','r2','r3']);
  const opening = home.openings[2], wall = home.walls.find(item => item.id === opening.wall);
  tolerance(wall.a[0] + opening.offset, 5.67);
  assert.equal(home.walls.length, 13);
});

test('reports reasons without moving an opening that spans a wall junction', () => {
  const sources = new Map(roomsFromPlan(houseAAnalysis).map((room, index) => [index + 1, room]));
  const reasonFor = geometry => {
    const reasons = [];
    assert.equal(homeModelFromPlan(geometry, sources, reason => reasons.push(reason)), null);
    return reasons;
  };
  assert.deepEqual(reasonFor(null), ['no-trace']);
  for (const [reason, mutate] of [
    ['scale', trace => { trace.scale.label = '5.0'; }],
    ['rooms', trace => { trace.rooms[0].room_number = 9; }],
    ['walls', trace => { trace.walls = []; }],
    ['openings', trace => { Object.assign(trace.openings[1], {start:0.37,end:0.43}); }],
    ['topology', trace => {
      trace.rooms[2].polygon = trace.rooms[1].polygon;
      trace.walls = trace.walls.slice(-1);
      trace.openings = [];
    }],
  ]) {
    const {geometry:trace} = mergedWallTrace();
    mutate(trace);
    assert.deepEqual(reasonFor(trace), [reason]);
  }
  const reasons = [];
  assert.ok(homeModelFromPlan(houseAAnalysis.geometry, sources, reason => reasons.push(reason)));
  assert.deepEqual(reasons, []);
});

test('normalized room IDs follow source positions through filtering, renumbered duplicates and order changes', () => {
  const candidate = structuredClone(houseAAnalysis);
  candidate.rooms = [null, {...candidate.rooms[1], name:'臥室'}, {...candidate.rooms[2], name:'臥室'}, candidate.rooms[0]];
  const positions = new Map([[1,4], [2,2], [3,3]]);
  candidate.geometry.rooms.forEach(room => { if (room.room_number !== null) room.room_number = positions.get(room.room_number); });
  const {rooms, homeModel:home} = planResponseFromAnalysis(candidate);
  assert.deepEqual(rooms.map(room => [room.id, room.name, room.identityAmbiguous ?? false]), [
    ['r1', '臥室', true], ['r2', '臥室 2', true], ['r3', '客廳', false],
  ]);
  assert.deepEqual(home.rooms.map(room => [room.id, room.name]), [
    ['r3', '客廳'], ['r1', '臥室'], ['r2', '臥室 2'], ['circulation-1', '走道'],
  ]);
  assert.deepEqual(roomGeometry(home, 'r1').shape.openings.map(opening => opening.id), ['plan-opening-3']);
});

test('partitionless adjacent areas remain partitionless and reversed room outlines are normalized', () => {
  const candidate = structuredClone(houseAAnalysis);
  candidate.geometry.rooms[1].polygon.reverse();
  candidate.geometry.walls.splice(8, 1); // no visible partition between study and kitchen in this variant
  const home = planResponseFromAnalysis(candidate).homeModel;
  assert.ok(home);
  assert.ok(home.rooms.every(room => signedArea(room.polygon) > 0));
  assert.ok(!home.walls.some(wall => wall.left === 'r3' && wall.right === 'r2'));
});

test('an L-shaped room keeps its corners and does not expand into the missing area', () => {
  const candidate = structuredClone(houseAAnalysis);
  const {geometry} = candidate;
  const [topLeft, topRight, bottomRight, bottomLeft] = geometry.rooms[0].polygon;
  const notchX = topLeft.x + (topRight.x - topLeft.x) / 4;
  const notchZ = topLeft.z + (bottomLeft.z - topLeft.z) * 2 / 3;
  const notchBottom = {x:notchX,z:bottomLeft.z};
  const notchCorner = {x:notchX,z:notchZ};
  const notchLeft = {x:topLeft.x,z:notchZ};
  geometry.rooms[0].polygon = [topLeft, topRight, bottomRight, notchBottom, notchCorner, notchLeft];
  geometry.walls[1].a = notchBottom;
  geometry.walls[6].b = notchLeft;
  geometry.walls.push({a:bottomLeft,b:notchBottom}, {a:notchLeft,b:notchCorner}, {a:notchCorner,b:notchBottom});
  geometry.openings[1].start = 0.42 / 3;
  geometry.openings[1].end = 1.32 / 3;
  const home = planResponseFromAnalysis(candidate).homeModel;
  assert.ok(home);
  const living = roomGeometry(home, 'r1');
  assert.equal(living.shape.polygon.length, 6);
  tolerance(signedArea(living.shape.polygon), 11);
  assert.ok(living.w * living.d < 11);
  assert.deepEqual(living.shape.openings.map(opening => opening.id), ['plan-opening-1', 'plan-opening-2']);
});

test('labels with known units yield consistent scale without stretching the image', () => {
  for (const [label, unit] of [['400', 'cm'], ['4,000 mm', 'mm'], ['４.０ m', 'm']]) {
    const candidate = structuredClone(houseAAnalysis);
    Object.assign(candidate.geometry.scale, {label, unit});
    const home = planResponseFromAnalysis(candidate).homeModel;
    assert.ok(home, label);
    assert.equal(home.scale.metres, 4);
    tolerance(signedArea(home.rooms[0].polygon), 12);
  }
});

test('invalid or unscaled geometry degrades to the same room list', () => {
  const invalid = [
    draft => { delete draft.geometry; },
    draft => { draft.geometry = null; },
    draft => { draft.geometry.scale.kind = 'guessed'; },
    draft => { draft.geometry.scale.label = '1:100'; },
    draft => { draft.geometry.scale.label = '5.0'; }, // conflicts with the room's printed length
    draft => { draft.geometry.scale.label = '400 cm'; }, // label and declared units disagree
    draft => { draft.geometry.scale.a = draft.geometry.scale.b; },
    draft => { draft.geometry.scale.unit = 'unknown'; },
    draft => { draft.geometry.scale.unit = {toString:null, valueOf:null}; },
    draft => { draft.geometry.canvas.height = 0; },
    draft => { draft.geometry.rooms[0].polygon[0].x = -0.05; },
    draft => { draft.geometry.rooms[0].polygon[0].z = NaN; },
    draft => { draft.geometry.rooms[0].polygon[1] = draft.geometry.rooms[0].polygon[0]; },
    draft => { draft.geometry.rooms[0].polygon.push(draft.geometry.rooms[0].polygon[1]); },
    draft => { draft.geometry.rooms[0].polygon = draft.geometry.rooms[1].polygon; },
    draft => { draft.geometry.rooms[0].room_number = 2; },
    draft => { draft.geometry.rooms[0].room_number = 16; },
    draft => { draft.geometry.rooms.splice(0, 1); },
    draft => { draft.geometry.walls.push(draft.geometry.walls[1]); },
    draft => { draft.geometry.walls.push({a:draft.geometry.walls[1].a, b:draft.geometry.walls[5].b}); },
    draft => { draft.geometry.openings[0].wall_number = 99; },
    draft => { draft.geometry.openings[0].end = 1.01; },
    draft => { draft.geometry.openings.push({...draft.geometry.openings[0]}); },
    draft => { draft.geometry.openings = Array(181).fill(draft.geometry.openings[0]); },
  ];
  const rooms = roomsFromPlan(houseAAnalysis);
  for (const mutate of invalid) {
    const candidate = structuredClone(houseAAnalysis);
    mutate(candidate);
    assert.deepEqual(planResponseFromAnalysis(candidate), {rooms}, String(mutate));
  }
  assert.equal(planResponseFromAnalysis({...houseAAnalysis, is_floor_plan:false}), null);
  assert.equal(planResponseFromAnalysis(null), null);
});

test('both structured-output schemas allow geometry to be omitted semantically', () => {
  function strictObjects(schema) {
    if (schema.type === 'object') {
      assert.equal(schema.additionalProperties, false);
      assert.deepEqual([...schema.required].sort(), Object.keys(schema.properties).sort());
      Object.values(schema.properties).forEach(strictObjects);
    }
    if (schema.items) strictObjects(schema.items);
    schema.anyOf?.forEach(strictObjects);
  }
  for (const schema of [PLAN_SCHEMA, SPACE_IMAGE_SCHEMA]) {
    strictObjects(schema);
    assert.ok(schema.properties.geometry.anyOf.some(choice => choice.type === 'null'));
  }
});
