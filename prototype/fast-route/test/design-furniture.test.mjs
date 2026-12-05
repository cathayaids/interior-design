import './three-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { compileGenerativeHome } from '../lib/generative-home.js';
import { fitToShape, roomGeometry } from '../lib/home-model.js';
import { roomLayout } from '../lib/layout.js';
import { roomReferencePlan } from '../lib/drawings.js';
import { apply, validate } from '../lib/edit-commands.js';

const { Box3, Vector3 } = await import('three');
const { buildScene } = await import('../lib/scene.js');
const { buildHomeOverview } = await import('../lib/home3d.js');
const look = {name:'測試',floor:'#c9a77c',wall:'#f2efe9',sofa:'#d5c7af',accent:'#a2562d',cabinet:'#d8c3a5',rug:'#e8e0d2'};
const seats = size => (roomLayout(size).layout.fixtures ?? []).filter(piece => piece.diningSeat);

test('the family plan fits six actual chairs away from its shared doorway and keeps the same pieces in 2D and 3D', () => {
  const rooms = [
    ['living','客廳遊戲區','客廳',3.8,0,4.4,4.2],
    ['dining','六人餐廳','餐廳',0,0.2,3.8,3.4],
    ['kids','小孩房','臥室',8.2,0.4,3.3,3.2],
    ['bed','主臥','臥室',0.3,3.6,3.5,3.4],
  ].map(([id,name,kind,x,z,w,d]) => ({id,name,kind,x,z,w,d,h:2.8}));
  const doors = [
    {from:'living',to:'dining',kind:'opening'},
    {from:'living',to:'kids',kind:'door'},
    {from:'dining',to:'bed',kind:'door'},
  ];
  const proposal = compileGenerativeHome({rooms,doors},{rooms,allowCorridor:false});
  assert.ok(proposal.ok, proposal.message);
  const size = {...roomGeometry(proposal.home,'dining'),designFurniture:{tableSeats:6}};
  const geometry = roomLayout(size);
  assert.deepEqual(fitToShape(size,geometry), []);
  assert.equal(seats(size).length,6);
  const plan = roomReferencePlan(size,look,false,true);
  assert.equal([...plan.matchAll(/data-dining-seat=/g)].length,6);
  const scene = buildScene(look,{size});
  try {
    for (const piece of seats(size)) {
      const chair = scene.pieces.get(piece.key);
      assert.ok(chair?.children[0].children.length > 1,piece.key);
      assert.equal(chair.position.x,piece.x);
      assert.equal(chair.position.z,piece.z);
    }
  } finally {
    scene.dispose();
  }
  assert.equal(seats({...size,shape:undefined,designFurniture:{tableSeats:4}}).length,4);
  assert.ok(seats({...size,shape:undefined,w:2.5,d:2.5}).length < 6);
  assert.ok(roomLayout({...roomGeometry(proposal.home,'kids'),designFurniture:{bunkBed:true}}).layout.bed?.bunk);
  assert.equal(roomLayout(roomGeometry(proposal.home,'bed')).layout.bed?.bunk,undefined);
});

test('bunk option draws two separate mattress levels, a ladder and a matching plan footprint', () => {
  const size = {space:'臥室',w:3.3,d:3.4,h:2.8,designFurniture:{bunkBed:true}};
  const {bed} = roomLayout(size).layout;
  assert.equal(bed.bunk,true);
  const plan = roomReferencePlan(size,look,false,true);
  assert.match(plan,/data-bed-layout="bunk"/);
  assert.match(plan,/上下舖/);
  const scene = buildScene(look,{size});
  try {
    const model = scene.pieces.get('bed'), mattressY = [], rungs = [];
    model.traverse(mesh => {
      if (mesh.userData.bunkLevel != null) mattressY[mesh.userData.bunkLevel] = mesh.getWorldPosition(new Vector3()).y;
      if (mesh.userData.bunkLadderRung) rungs.push(mesh);
    });
    assert.ok(mattressY[1] - mattressY[0] > 0.8);
    assert.equal(rungs.length,5);
    const extent = new Box3().setFromObject(model).getSize(new Vector3());
    assert.ok(extent.x <= bed.sx + 0.01 && extent.z <= bed.sz + 0.01);
    assert.ok(Math.abs(extent.y - bed.h) < 0.01);
    assert.equal(scene.pieces.has('art'),false);
  } finally {
    scene.dispose();
  }
  assert.equal(roomLayout({...size,h:2.4}).layout.bed.bunk,undefined);
  assert.doesNotMatch(roomReferencePlan({...size,h:2.4},look),/data-bed-layout="bunk"/);
});

test('open dining, pet perch and storage describe real fixtures and leave unchanged rooms in their default layouts', () => {
  const living = {space:'客廳',w:6,d:5,h:2.8,designFurniture:{tableSeats:6,petPerch:true}};
  const study = {space:'書房',w:3,d:3,h:2.8,designFurniture:{storageWall:true}};
  assert.equal(seats(living).length,6);
  assert.equal(roomLayout({...living,designFurniture:undefined}).layout.fixtures,undefined);
  for (const [size,key,name] of [[living,'petPerch','寵物跳台'],[study,'storageWall','高身收納櫃']]) {
    const fixture = roomLayout(size).layout.fixtures.find(piece => piece.key === key);
    assert.ok(fixture);
    const plan = roomReferencePlan(size,look,false,true);
    assert.ok(plan.includes(`data-fixture="${key}"`) && plan.includes(name));
    const scene = buildScene(look,{size});
    try {
      const mesh = scene.pieces.get(key);
      const extent = new Box3().setFromObject(mesh).getSize(new Vector3());
      assert.ok(mesh.children[0].children.length > 4);
      assert.ok(Math.abs(extent.y-fixture.h)<0.01);
      assert.ok(extent.x <= fixture.sx + 0.025 && extent.z <= fixture.sz + 0.025);
    } finally {
      scene.dispose();
    }
  }
});

test('moving AI furniture keeps its six seats or its two levels', () => {
  const dining = {space:'餐廳',w:3.5,d:3.5,h:2.8,designFurniture:{tableSeats:6}};
  const bedroom = {space:'臥室',w:3.3,d:3.4,h:2.8,designFurniture:{bunkBed:true}};
  const moveTable = {op:'move',target:'dtable',x:0,z:-0.4};
  const moveBed = {op:'move',target:'bed',x:-0.6,z:0.8};
  for (const [size,cmd] of [[dining,moveTable],[bedroom,moveBed]]) assert.ok(validate(size,cmd).ok);
  assert.equal(validate(dining,{...moveTable,z:0.5}).ok,false,'the six-chair group still checks the door');
  assert.equal(seats({...dining,edits:apply({},moveTable,dining)}).length,6);
  const after = roomLayout({...bedroom,edits:apply({},moveBed,bedroom)}).layout.bed;
  assert.equal(after.bunk,true);
  assert.ok(after.z + after.sz/2 + 0.55 <= bedroom.d/2 + 1e-6,'clamp with ladder access inside the room');
});


test('a generated workspace tries a narrower desk only when the standard one does not fit', () => {
  const room = {space:'客廳', h:2.8, windowType:'半窗', proposalDesk:'window'};
  const desk = (w, d, generated = true) => roomLayout({...room,w,d,
    ...(generated ? {designFurniture:{desk:'window'}} : {})}).layout.fixtures?.find(piece => piece.t === 'desk');
  assert.equal(desk(3, 3.5)?.sx, 1.1);
  assert.equal(desk(2.5, 3)?.sx, 0.8);
  assert.equal(desk(2, 2), undefined);
  assert.equal(desk(2.5, 3, false), undefined);
});

test('moving or rotating a generated desk keeps its fitted size through save and undo', () => {
  const living = {space:'客廳', h:2.8, windowType:'半窗', proposalDesk:'window', designFurniture:{desk:'window'}};
  const desk = room => roomLayout(room).layout.fixtures?.find(piece => piece.t === 'desk');
  for (const [w, d, width] of [[2.5, 3, 0.8], [3, 3.5, 1.1]]) {
    const room = {...living,w,d,edits:{}};
    const initial = desk(room);
    assert.equal(initial.sx, width);
    const move = {op:'move', target:'desk', x:initial.x, z:initial.z + 0.02};
    const verdict = validate(room, move);
    assert.ok(verdict.ok, verdict.reason);
    const moved = {...room, edits:apply(room.edits, move, room)};
    assert.equal(desk(moved).sx, width);
    assert.equal(desk(moved).z, move.z);
    assert.deepEqual(desk({...moved, edits:JSON.parse(JSON.stringify(moved.edits))}), desk(moved));
    assert.deepEqual(desk({...moved, edits:room.edits}), initial);

    const rotate = {op:'rotate', target:'desk', ry:Math.PI / 2};
    const turn = validate(moved, rotate);
    if (turn.ok) {
      const turned = desk({...moved, edits:apply(moved.edits, rotate, moved)});
      assert.equal(turned.turn, Math.PI / 2);
      assert.equal(turned.sz, width);
    } else {
      assert.match(turn.reason, /放不下|重疊|擋到/);
      assert.equal(desk(moved).sx, width);
    }
    const blocked = validate(moved, {...move, x:-w / 2 + 0.5, z:0});
    assert.equal(blocked.ok, false);
    assert.match(blocked.reason, /重疊|擋到|放不下/);
  }
});

function tracedBedroom(depth, doorFromLeft) {
  const id = 'main';
  const floorFront = 0.6667 + depth;
  const polygon = [[4.6667,0.6667],[8.2667,0.6667],[8.2667,floorFront],[4.6667,floorFront]];
  const walls = polygon.map((a, i) => ({id:'wall' + i, a, b:polygon[(i + 1) % polygon.length], height:2.8, thickness:0.12, left:null, right:id}));
  const openings = [
    {id:'window', wall:'wall0', kind:'window', offset:1.71, width:1.62, height:1.2, sill:0.9},
    {id:'door', wall:'wall2', kind:'door', offset:3.6 - doorFromLeft, width:0.85, height:2.1},
  ];
  const home = {rooms:[{id, name:'主臥', type:'臥室', polygon}], walls, openings};
  return {home, id, size:{...roomGeometry(home, id), designFurniture:{desk:'none'}}};
}

test('a generated double bed shifts along its wall to clear a traced bedroom door', () => {
  const {home, id, size} = tracedBedroom(3, 0.775);
  assert.deepEqual([size.w, size.d], [3.6, 3]);
  const fitted = roomLayout(size);
  assert.equal(fitted.layout.bed.sz, 1.5);
  assert.equal(fitToShape(size, fitted).some(issue => issue.key === 'bed'), false);
  const overview = buildHomeOverview(home, {sizeForRoom:() => size});
  try {
    const bed = overview.model.getObjectByName('furniture:' + id)?.getObjectByName('bed');
    assert.ok(bed, 'the actual whole-home scene contains the bed');
    assert.equal(bed.position.z, fitted.layout.bed.z);
  } finally {
    overview.dispose();
  }
  const edited = roomLayout({...size, edits:{positions:{bed:{x:-0.8,z:-0.25}}}});
  assert.equal(edited.layout.bed.z, -0.25);
  assert.equal(edited.layout.bed.sz, 1.5);

  const lock = {op:'lock', target:'bed', locked:true};
  assert.ok(validate(size, lock).ok);
  const locked = {...size, edits:apply({}, lock, size)};
  const saved = {...locked, edits:JSON.parse(JSON.stringify(locked.edits))};
  const savedBed = roomLayout(saved).layout.bed;
  assert.deepEqual(savedBed, {...fitted.layout.bed, locked:true});
  assert.equal(fitToShape(saved, roomLayout(saved)).some(issue => issue.key === 'bed'), false);
  assert.deepEqual(roomLayout({...saved, edits:apply(saved.edits, {...lock, locked:false}, saved)}).layout.bed, fitted.layout.bed);

  const box = {op:'own', w:15, d:15, h:15, x:-1.2, z:-1, label:'測試箱'};
  const obstructed = validate(saved, box);
  assert.equal(obstructed.ok, false);
  assert.match(obstructed.reason, /和床重疊/);
  const free = {...box,x:1.3,z:0.9};
  const freePlacement = validate(saved, free);
  assert.ok(freePlacement.ok, freePlacement.reason);
  const withBox = {...saved, edits:apply(saved.edits, free, saved)};
  assert.deepEqual(roomLayout(withBox).layout.bed, savedBed);
  const boxMove = validate(withBox, {op:'move', target:'own:1', x:box.x, z:box.z});
  assert.equal(boxMove.ok, false);
  assert.match(boxMove.reason, /和床重疊/);

  const rotate = {op:'rotate', target:'bed', ry:Math.PI};
  const turn = validate(size, rotate);
  assert.ok(turn.ok, turn.reason);
  const turned = roomLayout({...size, edits:apply({}, rotate, size)}).layout.bed;
  assert.equal(turned.turn, Math.PI);
  assert.equal(turned.z, fitted.layout.bed.z);
  const move = {op:'move', target:'bed', x:fitted.layout.bed.x, z:-0.25};
  const allowed = validate(size, move);
  assert.ok(allowed.ok, allowed.reason);
  const blocked = validate(size, {...move, z:0.18});
  assert.equal(blocked.ok, false);
  assert.match(blocked.reason, /擋到門或通道/);
});

test('moving a bedside table does not undo the fitted position of a locked bed', () => {
  const {size} = tracedBedroom(3.5, 0.6);
  const before = roomLayout(size).layout;
  assert.ok(before.nightA);
  assert.notEqual(before.bed.z, roomLayout({...size, designFurniture:undefined}).layout.bed.z);
  const locked = {...size, edits:apply({}, {op:'lock', target:'bed', locked:true}, size)};
  const move = {op:'move', target:'nightA', x:before.nightA.x + 0.03, z:before.nightA.z};
  const verdict = validate(locked, move);
  assert.ok(verdict.ok, verdict.reason);
  const saved = {...locked, edits:JSON.parse(JSON.stringify(apply(locked.edits, move, locked)))};
  const fitted = roomLayout(saved);
  assert.deepEqual(fitted.layout.bed, {...before.bed, locked:true});
  assert.equal(fitted.layout.nightA.x, move.x);
  assert.equal(fitted.layout.nightA.z, move.z);
  assert.deepEqual(fitToShape(saved, fitted), []);

  const shiftBed = {op:'move', target:'bed', x:before.bed.x + 0.25, z:before.bed.z};
  assert.ok(validate(size, shiftBed).ok);
  const shifted = {...size, edits:apply({}, shiftBed, size)};
  const shiftedTable = roomLayout(shifted).layout.nightA;
  const turnTable = {op:'rotate', target:'nightA', ry:Math.PI / 2};
  const turn = validate(shifted, turnTable);
  assert.ok(turn.ok, turn.reason);
  const turned = roomLayout({...shifted, edits:apply(shifted.edits, turnTable, shifted)}).layout.nightA;
  assert.equal(turned.x, shiftedTable.x);
  assert.equal(turned.z, shiftedTable.z);
  assert.equal(turned.turn, Math.PI / 2);
});

test('a generated study tries a compact desk and keeps its chair clear of a measured column', () => {
  const study = {space:'書房', w:4, d:4, h:2.8, windowType:'無窗', designFurniture:{desk:'side'}};
  const polygon = [[-2,-2],[2,-2],[2,2],[-2,2]];
  const walls = polygon.map((a, i) => ({id:'wall' + i, a, b:polygon[(i + 1) % polygon.length], thickness:0.12, left:null, right:'study'}));
  const measured = (near, far) => ({...study, shape:{roomId:'study', legacy:false,
    frame:{origin:[0,0], rotation:0, mirror:false}, polygon, walls, openings:[],
    columns:[{polygon:[[-1.9,near],[-1.4,near],[-1.4,far],[-1.9,far]]}]}});
  const compact = measured(0.9, 1.2);
  const layout = roomLayout(compact);
  assert.deepEqual(layout.layout.fixtures.map(piece => piece.t), ['desk', 'dchair']);
  assert.equal(layout.layout.anchor.sz, 0.8);
  assert.deepEqual(fitToShape(compact, layout), []);
  assert.equal(roomLayout(study).layout.anchor.sz, 1.5);
  assert.equal(roomLayout({...compact, designFurniture:undefined}).layout.anchor.sz, 1.5);
  const moved = roomLayout({...compact, edits:{positions:{desk:{x:-1.66, z:0.1}}}}).layout.anchor;
  assert.equal(moved.sz, 0.8);
  assert.equal(moved.z, 0.1);
  assert.deepEqual(roomLayout(measured(0.2, 1.2)).layout.fixtures, []);
});
