import '../../prototype/fast-route/test/three-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { seedCatalog } from '../../scripts/catalog-fixture.mjs';
import { catalogDocument } from '../../server/catalog-document.js';
import { createCatalogResolver } from '../../prototype/fast-route/lib/catalog-resolver.js';
import { adaptCatalogDocument } from '../../prototype/fast-route/lib/catalog-adapter.js';
import { installEditFurniture } from '../../prototype/fast-route/lib/edit-furniture-catalog.js';
import { apply, validate, describe, setCatalog, emptyRoomState, dragValidator, solidPieces } from '../../prototype/fast-route/lib/edit-commands.js';
import { roomLayout } from '../../prototype/fast-route/lib/layout.js';
import { convertV1ToV2 } from '../../prototype/fast-route/lib/room-convert.js';
import { normalizeRoomStateV2 } from '../../prototype/fast-route/lib/room-state-v2.js';
import { placementReadView, setPlacementCatalog } from '../../prototype/fast-route/lib/placements-layout.js';
import { placementTarget, clampPlacementGroup, restorePlacementSnapshot } from '../../prototype/fast-route/lib/placement-actions.js';
import { fitPlacements, reconcilePlacementSizes, placementOutsideRatio } from '../../prototype/fast-route/lib/placement-fit.js';
import { fitRoomState } from '../../server/furniture-fit.js';
import { snapPlacementSize } from '../../prototype/fast-route/lib/edit-commands-v2.js';
import { goldenRooms } from '../../prototype/fast-route/test/golden/rooms.mjs';
const {sceneSpec}=await import('../../prototype/fast-route/lib/scene.js');
const {STYLES}=await import('../../prototype/fast-route/lib/taste.js');
const folder=mkdtempSync(join(tmpdir(),'ad087-'));
let doc;
try {seedCatalog({db:join(folder,'catalog.sqlite')});const db=new DatabaseSync(join(folder,'catalog.sqlite'));try{doc=catalogDocument(db);}finally{db.close();}}
finally{rmSync(folder,{recursive:true,force:true});}
const catalog=createCatalogResolver(doc), adapted=adaptCatalogDocument(doc);
installEditFurniture(adapted.furniture);setCatalog(adapted.catalogue,adapted.library.items);setPlacementCatalog(catalog);
const rooms=goldenRooms();
const make=(room=rooms['living-large'])=>({...room,catalog,edits:convertV1ToV2(room,room.edits,catalog).state});
const verdict=v=>({ok:v.ok,reason:v.reason,warnings:v.warnings});
const run=(room,cmd)=>{const v=validate(room,cmd);assert.equal(v.ok,true,JSON.stringify(cmd)+': '+v.reason);return {...room,edits:apply(room.edits,cmd,room)};};


const blank=()=>({v:2,catalogRevision:catalog.revision,layoutRev:'layout-v1',nextInstance:3,placements:[],removedDefaults:[],surfaceFinishes:{}});
const own=(x=0,z=0,w=1000,d=1000,rotationY=0)=>({instanceId:'p1',custom:{kind:'own',sizeMm:{w,d,h:500}},position:{x,z},rotationY,origin:'user'});
const selected=(itemId='piece:rug',sizeMm={w:1650,d:1950},origin='user')=>({instanceId:'p1',selection:{itemId,variantIndex:0},sizeMm,position:{x:0,z:0},rotationY:0,origin});
const fit=(p,opts={},r={w:8,d:8})=>fitPlacements({key:'r',...r,catalog,state:{...blank(),placements:[p]}},opts);
for (const origin of ['default','removed']) test(`S1/S2 ${origin} range keeps off-step sizes and is idempotent`,()=>{
  const state=blank(),p=selected();
  if(origin==='removed'){delete p.origin;state.removedDefaults=[p];}else{p.origin=origin;state.placements=[p];}
  const got=fitPlacements({w:8,d:8,catalog,state});assert.equal(got.ok,true);assert.deepEqual(got.sizeAdjusted,[]);
  assert.deepEqual(got.state[origin==='removed'?'removedDefaults':'placements'][0].sizeMm,{w:1650,d:1950});
  assert.deepEqual(fitPlacements({w:8,d:8,catalog,state:got.state}).state,got.state);
});
test('S3 user import floors while interactive resize rounds nearest, both anchored at min',()=>{
  const got=fit(selected());assert.equal(got.ok,true);assert.deepEqual(got.state.placements[0].sizeMm,{w:1600,d:1900});assert.equal(got.sizeAdjusted.length,1);
  assert.deepEqual(snapPlacementSize(catalog.item({itemId:'piece:rug'}),1.65,1.95),{w:1700,d:2000});
  const custom=structuredClone(doc),rug=custom.items.find(i=>i.id==='piece:rug');
  rug.resize.w={minMm:1250,maxMm:3450,stepMm:100};
  const cat=createCatalogResolver(custom);
  const corrected=reconcilePlacementSizes({...blank(),placements:[selected('piece:rug',{w:1300,d:1950})]},{w:8,d:8},cat);
  assert.equal(corrected.state.placements[0].sizeMm.w,1250);
  assert.equal(snapPlacementSize(cat.item({itemId:'piece:rug'}),1.3,1.95).w,1350);
});
for(const origin of ['user','default']) test(`S4/S5 ${origin} range clamps bounds and reports once`,()=>{
  for(const [w,expected] of [[3700,3500],[1100,1200],[1200,1200],[3500,3500]]){
    const got=fit(selected('piece:rug',{w,d:2300},origin));assert.equal(got.ok,true);assert.equal(got.state.placements[0].sizeMm.w,expected);
    assert.equal(got.sizeAdjusted.length,w===expected?0:1);
    assert.deepEqual(fitPlacements({w:8,d:8,catalog,state:got.state}).sizeAdjusted,[]);
  }
});
test('S6 fixed/variant size override is removed before strict catalogue normalization',()=>{
  const got=fit(selected('piece:bed',{w:1500,d:2000,h:800}));assert.equal(got.ok,true);assert.equal(got.state.placements[0].sizeMm,undefined);assert.equal(got.sizeAdjusted.length,1);
  normalizeRoomStateV2(got.state,{catalog});
});
test('S7 room resize never changes frozen room dimensions',()=>{
  const p=selected('piece:sofa',{w:2300,d:960});const got=fit(p,{context:'room-resize'},{w:1,d:1});
  assert.equal(got.ok,false);assert.deepEqual(got.state.placements[0].sizeMm,p.sizeMm);assert.deepEqual(got.sizeAdjusted,[]);
});
test('S8 import uses layout lower bound and rejects impossible minima',()=>{
  const p=selected('piece:sofa',{w:1000,d:960});const got=fit(p);assert.equal(got.ok,true);assert.equal(got.state.placements[0].sizeMm.w,1500);
  assert.equal(fit(p,{}, {w:1,d:1}).ok,false);
  const big=fit(selected('piece:sofa',{w:9000,d:960}),{}, {w:4,d:4});assert.equal(big.ok,true);assert.ok(big.state.placements[0].sizeMm.w<=4000);
});
for(const [name,x,expected] of [['F1',1.5,'unchanged'],['F2',1.75,'adjusted'],['F3 equal',2,'adjusted'],['F3 beyond',2.001,'outside']]) test(`${name} exact outside-area threshold`,()=>{
  const p=own(x),got=fit(p,{}, {w:4,d:4});
  assert.equal(got.ok,expected!=='outside');assert.equal(got.adjusted.length,expected==='adjusted'?1:0);
  if(expected==='adjusted')assert.equal(got.state.placements[0].position.x,1.5);
  assert.equal(got.outside.length,expected==='outside'?1:0);
});
test('F4 oversized rectangles reject even clampAll, without changing input',()=>{
  const p=own(0,0,5000,1000),before=JSON.stringify(p),got=fit(p,{clampAll:true},{w:4,d:4});assert.equal(got.ok,false);assert.equal(JSON.stringify(p),before);
});
test('F5 rotated footprint uses polygon area at edge and corner',()=>{
  const p=own(1.8,1.8,2000,500,Math.PI/4),room={w:4,d:4,catalog};
  const ratio=placementOutsideRatio(p,room);assert.ok(ratio>.5);assert.equal(fit(p,{},room).ok,false);
  const turned=own(1.5,0,2000,500,Math.PI/2);assert.equal(fit(turned,{},room).adjusted.length,0);
});
test('F6 size and position corrections are separate and idempotent',()=>{
  const p=selected('piece:rug',{w:1100,d:1200});p.position.x=1.45;
  const got=fit(p,{}, {w:4,d:4});assert.equal(got.ok,true);assert.equal(got.sizeAdjusted.length,1);assert.equal(got.adjusted.length,1);
  const again=fitPlacements({w:4,d:4,catalog,state:got.state});assert.deepEqual(again.sizeAdjusted,[]);assert.deepEqual(again.adjusted,[]);
});
test('F7 group clamp retains flags, quote, attachment and frozen size; removed rows do not affect fit',()=>{
  const a=own(1.75),b={...own(1.75,.7,200,200),instanceId:'p2',attachedTo:'p1',locked:true,hidden:true,quote:{unitPriceTwd:99,name:'own'}};
  const state={...blank(),placements:[a,b]},got=fitPlacements({w:4,d:4,catalog,state});assert.equal(got.ok,true);assert.equal(got.adjusted.length,2);
  const child=got.state.placements[1];assert.equal(child.attachedTo,'p1');assert.equal(child.locked,true);assert.equal(child.hidden,true);assert.deepEqual(child.quote,b.quote);
});
test('C1 discontinued add/replace reject but existing placements still draw',()=>{
  const custom=structuredClone(doc),item=custom.items.find(i=>i.id==='addable:lamp');item.status='discontinued';const cat=createCatalogResolver(custom);
  const room={w:8,d:8,h:3,space:'自訂空間',catalog:cat,edits:{...blank(),placements:[own()]}};
  for(const op of ['addCatalogFurniture','replaceCatalogFurniture']){
    const cmd={op,target:'p1',selection:{itemId:item.id,variantIndex:0},position:{x:0,z:0}};const before=JSON.stringify(room.edits);
    assert.equal(validate(room,cmd).code,'item_discontinued');assert.throws(()=>apply(room.edits,cmd,room));assert.equal(JSON.stringify(room.edits),before);
  }
  const p={instanceId:'p1',selection:{itemId:item.id,variantIndex:0},position:{x:0,z:0},rotationY:0,origin:'user'};
  assert.equal(roomLayout({...room,edits:{...blank(),placements:[p]}}).unresolved.length,0);
});
test('C2 new foreign/missing/unsupported custom finish rejected; old custom remains readable',()=>{
  const room={w:8,d:8,h:3,space:'自訂空間',catalog,edits:{...blank(),placements:[selected('piece:bed')]}};
  delete room.edits.placements[0].sizeMm;
  for(const finishOptionId of ['missing','piece/chair/brick'])assert.equal(validate(room,{op:'setFurnitureFinish',target:'p1',finishOptionId}).ok,false);
  const lamp={...room.edits.placements[0],selection:{itemId:'piece:pendant',variantIndex:0,finishOptionId:'color/#abcdef'}};
  room.edits.placements=[lamp];assert.equal(validate(room,{op:'setFurnitureFinish',target:'p1',finishOptionId:'color/#000000'}).ok,false);
  normalizeRoomStateV2(room.edits,{catalog});
});
test('C3 catalogue commands use same apply/validate contract and preserve identity on replace',()=>{
  let room={w:8,d:8,h:3,space:'自訂空間',catalog,edits:blank()};
  room=run(room,{op:'addCatalogFurniture',selection:{itemId:'addable:lamp',variantIndex:0},position:{x:0,z:0}});
  const id=room.edits.placements[0].instanceId;
  room=run(room,{op:'move',target:id,x:.5,z:0});room=run(room,{op:'rotate',target:id,ry:Math.PI/2});
  room=run(room,{op:'replaceCatalogFurniture',target:id,selection:{itemId:'addable:lamp',variantIndex:0}});
  assert.equal(room.edits.placements[0].instanceId,id);assert.deepEqual(room.edits.placements[0].position,{x:.5,z:0});
  normalizeRoomStateV2(room.edits,{catalog});room=run(room,{op:'remove',target:id});assert.equal(room.edits.placements.length,0);
});
test('C4 missing offline item preserves data and blocks dependent operations',()=>{
  const p=selected('missing');const state={...blank(),placements:[p]},before=JSON.stringify(state),got=fitPlacements({w:4,d:4,catalog,state});
  assert.equal(got.ok,true);assert.equal(got.unresolved[0].field,'item');assert.deepEqual(got.state.placements[0],p);assert.equal(JSON.stringify(state),before);
  assert.equal(validate({w:4,d:4,catalog,edits:state},{op:'replaceCatalogFurniture',target:'p1',selection:{itemId:'addable:lamp',variantIndex:0}}).ok,false);
});
test('server fitRoomState and browser fitPlacements return identical v2 reports',()=>{
  const room={key:'r',geometry:{w:4,d:4},catalog,state:{...blank(),placements:[own(1.75)]}};
  assert.deepEqual(fitRoomState(room),fitPlacements(room));
});
test('explicit outside removals and clampAll preserve atomic rejection of unknown removals',()=>{
  const p=own(2.1),state={...blank(),placements:[p]},room={w:4,d:4,catalog,state};
  assert.deepEqual(fitPlacements(room,{remove:new Set(['p1'])}).removed,['p1']);
  assert.equal(fitPlacements(room,{clampAll:true}).state.placements[0].position.x,1.5);
  const got=fitPlacements(room,{remove:new Set(['missing'])});assert.equal(got.ok,false);assert.deepEqual(got.state,state);
});

test('F4 catalogue replacement reports a clamp, rejects impossible size atomically',()=>{
  const custom=structuredClone(doc),item=custom.items.find(i=>i.id==='addable:lamp');
  item.sizeMode='fixed';item.variants[0].sizeMm={w:1000,d:1000,h:500};
  const cat=createCatalogResolver(custom),state={...blank(),placements:[{instanceId:'p1',selection:{itemId:item.id,variantIndex:0},position:{x:1.75,z:0},rotationY:0,origin:'user'}]};
  let room={w:4,d:4,h:3,space:'自訂空間',catalog:cat,edits:state};
  const cmd={op:'replaceCatalogFurniture',target:'p1',selection:{itemId:item.id,variantIndex:0}};
  const v=validate(room,cmd);assert.equal(v.ok,true);assert.equal(v.adjusted.length,1);assert.equal(apply(state,cmd,room).placements[0].position.x,1.5);
  item.variants[0].sizeMm.w=5000;room={...room,catalog:createCatalogResolver(custom)};
  assert.equal(validate(room,cmd).ok,false);assert.throws(()=>apply(state,cmd,room));assert.equal(state.placements[0].position.x,1.75);
});
test('valid finish write canonicalizes id and both new geometry commands reject new overlaps',()=>{
  const p=selected('piece:bed');delete p.sizeMm;const room={w:8,d:8,h:3,space:'自訂空間',catalog,edits:{...blank(),placements:[p]}};
  const finish=catalog.item(p.selection).finishes[0];const cmd={op:'setFurnitureFinish',target:'p1',finishOptionId:finish};
  assert.equal(validate(room,cmd).ok,true);assert.equal(apply(room.edits,cmd,room).placements[0].selection.finishOptionId,finish);
  assert.equal(validate(room,{op:'addCatalogFurniture',selection:{itemId:'addable:lamp',variantIndex:0},position:{x:0,z:0}}).ok,false);
});

test('removing an outside companion does not remove its in-room parent',()=>{
  const a=own(),b={...own(2.1),instanceId:'p2',attachedTo:'p1'};
  const got=fitPlacements({w:4,d:4,catalog,state:{...blank(),placements:[a,b]}},{remove:new Set(['p2'])});
  assert.equal(got.ok,true);assert.deepEqual(got.removed,['p2']);assert.equal(got.state.placements[0].instanceId,'p1');
});

test('catalogue writes report ignored fixed overrides; same room item keeps frozen size',()=>{
  const room={w:8,d:8,h:3,space:'自訂空間',catalog,edits:blank()};
  const cmd={op:'addCatalogFurniture',selection:{itemId:'addable:lamp',variantIndex:0},position:{x:0,z:0},sizeMm:{w:100,d:100}};
  const v=validate(room,cmd);assert.equal(v.ok,true);assert.equal(v.sizeAdjusted.length,1);assert.equal(apply(room.edits,cmd,room).placements[0].sizeMm,undefined);
  room.edits={...blank(),placements:[selected('piece:sofa',{w:2300,d:960})]};
  const next=apply(room.edits,{op:'replaceCatalogFurniture',target:'p1',selection:{itemId:'piece:sofa',variantIndex:1}},room);
  assert.deepEqual(next.placements[0].sizeMm,{w:2300,d:960});
});

test('replacement of an attached child clamps the complete group including siblings',()=>{
  const p=own(1.4,0,1000,1000),child={instanceId:'p2',selection:{itemId:'addable:lamp',variantIndex:0},position:{x:1.9,z:.7},rotationY:0,origin:'user',attachedTo:'p1'},sibling={...own(1.4,-.7,200,200),instanceId:'p3',attachedTo:'p1'};
  const state={...blank(),nextInstance:4,placements:[p,child,sibling]},room={w:4,d:4,h:3,space:'自訂空間',catalog,edits:state};
  const next=apply(state,{op:'replaceCatalogFurniture',target:'p2',selection:child.selection},room);
  const dx=next.placements[0].position.x-p.position.x;
  assert.ok(dx<0);assert.ok(Math.abs((next.placements[2].position.x-sibling.position.x)-dx)<1e-9);
  assert.equal(next.placements[1].attachedTo,'p1');
});

test('S7/D8 room resize preserves frozen sizes where import would repair them',()=>{
  const room={key:'resize',w:2,d:4,h:3,catalog};
  for (const [width,importWidth] of [[1000,1500],[2300,2000]]) {
    const state={...blank(),placements:[selected('piece:sofa',{w:width,d:960})]};
    const before=JSON.stringify(state);
    const imported=reconcilePlacementSizes(state,room,catalog,{context:'import'});
    const resized=reconcilePlacementSizes(state,room,catalog,{context:'room-resize'});
    assert.equal(imported.ok,true);
    assert.equal(imported.state.placements[0].sizeMm.w,importWidth);
    assert.equal(imported.sizeAdjusted.length,1);
    assert.equal(resized.ok,true);
    assert.equal(resized.state.placements[0].sizeMm.w,width);
    assert.deepEqual(resized.sizeAdjusted,[]);
    const fit=fitPlacements({...room,state},{context:'room-resize'});
    assert.equal(fit.ok,width<=2000);
    assert.equal(fit.state.placements[0].sizeMm.w,width);
    assert.deepEqual(fit.sizeAdjusted,[]);
    assert.equal(JSON.stringify(state),before);
  }
});
