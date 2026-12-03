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

// Product decisions D4/D5/D8 are explicit exceptions to v1 command parity.
test('D5 remove/restore preserves the saved sofa position, identity and attached group',()=>{
  let room=make();const sofa=placementTarget(room.edits,'sofa'), initial=structuredClone(sofa), before=sceneSpec(room,STYLES.muji);
  room=run(room,{op:'remove',target:sofa.instanceId});
  assert.equal(roomLayout(room).layout.sofa,null);
  assert.ok(room.edits.removedDefaults.some(p=>p.instanceId===sofa.instanceId));
  room=run(room,{op:'restore',target:sofa.instanceId});
  assert.deepEqual(placementTarget(room.edits,sofa.instanceId).position,initial.position);
  assert.equal(placementTarget(room.edits,sofa.instanceId).rotationY,initial.rotationY);
  assert.deepEqual(sceneSpec(room,STYLES.muji),before);
});

test('D4 moving/turning a main piece keeps companions rigid; an independent child move detaches',()=>{
  let room=make(rooms['bedroom-large']);const bed=placementTarget(room.edits,'bed');
  const child=room.edits.placements.find(p=>p.attachedTo===bed.instanceId), distance=Math.hypot(child.position.x-bed.position.x,child.position.z-bed.position.z);
  room=run(room,{op:'rotate',target:bed.instanceId,ry:Math.PI/2});
  const parentNow=placementTarget(room.edits,bed.instanceId),childNow=placementTarget(room.edits,child.instanceId);
  assert.ok(Math.abs(Math.hypot(childNow.position.x-parentNow.position.x,childNow.position.z-parentNow.position.z)-distance)<1e-8);
  // The same position is a valid independent drag and still detaches.
  room=run(room,{op:'move',target:child.instanceId,...childNow.position});
  assert.equal(placementTarget(room.edits,child.instanceId).attachedTo,undefined);
  const key=roomLayout(room).instanceKeys[child.instanceId];
  assert.equal(solidPieces(roomLayout(room)).find(p=>p.key===key).group,key);
});

test('D8 room shrink clamps the group but never changes frozen dimensions; oversized groups reject',()=>{
  const room=make(),sofa=placementTarget(room.edits,'sofa'),sizes=JSON.stringify(room.edits.placements.map(p=>p.sizeMm));
  const fit=clampPlacementGroup(room.edits,sofa.instanceId,{w:4.5,d:4.2},catalog);
  assert.equal(fit.ok,true);assert.ok(fit.adjusted.length);
  assert.equal(JSON.stringify(fit.state.placements.map(p=>p.sizeMm)),sizes);
  assert.ok(fit.adjusted.every(p=>p.instanceId && p.from && p.to));
  const impossible=clampPlacementGroup(room.edits,sofa.instanceId,{w:.5,d:.5},catalog);
  assert.equal(impossible.ok,false);assert.equal(impossible.state,room.edits);
});

test('surface locked/hidden flags survive conversion, normalization and JSON read views',()=>{
  const room=structuredClone(rooms['living-large']);room.edits.locked=['wall:north','floor'];room.edits.hidden=['cabinet:door'];
  const out=make(room);assert.deepEqual(out.edits.surfaceFlags,{'cabinet:door':{hidden:true},floor:{locked:true},'wall:north':{locked:true}});
  assert.deepEqual(normalizeRoomStateV2(out.edits),out.edits);
  const view=placementReadView(out.edits,catalog);assert.equal(JSON.stringify(view),JSON.stringify(out.edits));
  assert.ok(view.locked.includes('floor'));assert.ok(view.hidden.includes('cabinet:door'));
  const falseFlags=normalizeRoomStateV2({...out.edits,surfaceFlags:{floor:{locked:false,hidden:false}}});assert.equal(falseFlags.surfaceFlags,undefined);
  assert.throws(()=>normalizeRoomStateV2({...out.edits,surfaceFlags:{floor:{locked:'yes'}}}));
});

test('surface lock/hide/material/style share existing entry points and protect locked values',()=>{
  let room=make();room=run(room,{op:'material',target:'wall:north',color:'#AABBCC'});
  room=run(room,{op:'lock',target:'wall:north'});room=run(room,{op:'hide',target:'floor'});
  assert.equal(validate(room,{op:'material',target:'wall:all',color:'#FFFFFF'}).ok,false);
  room=run(room,{op:'style',style:Object.keys(adapted.catalogue.STYLES)[0],mode:'all'});
  assert.equal(room.edits.surfaceFinishes['wall:north'],'color/#aabbcc');
  assert.equal(room.edits.surfaceFlags.floor.hidden,true);
  room=run(room,{op:'lock',target:'wall:north',locked:false});
  assert.equal(room.edits.surfaceFlags['wall:north'],undefined);
});

test('interactive range sizing uses catalogue limits, min offset and nearest step',()=>{
  const rug=catalog.item({itemId:'piece:rug',variantIndex:0});
  assert.deepEqual(snapPlacementSize(rug,1.65,1.95),{w:1700,d:2000});
  assert.deepEqual(snapPlacementSize({...rug,resize:{w:{minMm:1250,maxMm:3450,stepMm:100},d:{minMm:1250,maxMm:3450,stepMm:100}}},1.3,1.3),{w:1350,d:1350});
  let room=make();room=run(room,{op:'resize',target:'rug',w:2.35,d:2.65});
  assert.deepEqual(placementTarget(room.edits,'rug').sizeMm,{w:2400,d:2700});
});

test('own/add allocation and undo never reuse an identity; no inline sketch enters v2 JSON',()=>{
  const room={w:8,d:8,h:2.8,space:'自訂空間',catalog,edits:emptyRoomState()},initial=make(room);
  let added=run(initial,{op:'own',w:60,d:40,h:45,label:'舊櫃',sketch:'data:image/png;base64,AAAA',x:0,z:0});
  const first=added.edits.placements.at(-1).instanceId;
  assert.equal(JSON.stringify(added.edits).includes('data:image'),false);
  const undone=restorePlacementSnapshot(added.edits,initial.edits);
  added=run({...initial,edits:undone},{op:'add',item:'lamp',x:-2,z:0});
  assert.notEqual(added.edits.placements.at(-1).instanceId,first);
  assert.ok(added.edits.nextInstance>Number(first.slice(1)));
});

test('missing or discontinued items refuse dependent new commands and never mutate saved data',()=>{
  const room=make(),p=placementTarget(room.edits,'sofa');p.selection.itemId='missing:item';const before=JSON.stringify(room.edits);
  assert.equal(validate(room,{op:'move',target:p.instanceId,x:0,z:0}).ok,false);
  assert.equal(JSON.stringify(room.edits),before);
  const altered=structuredClone(doc);altered.items.find(p=>p.id==='addable:lamp').status='discontinued';
  assert.equal(validate({...room,catalog:createCatalogResolver(altered)},{op:'add',item:'lamp'}).ok,false);
});

for (const [id,source] of Object.entries(rooms)) test(`${id}: same commands preserve v1 verdicts and descriptions`,()=>{
  let v1={...source,catalog},v2=make(source);
  const layout=roomLayout(source).layout;
  const target=layout.bed?'bed':layout.sofa?'sofa':layout.anchor?.key;
  const p=target && (layout[target] ?? layout.fixtures.find(p=>p.key===target));
  const cmds=[{op:'material',target:'floor',color:'#AABBCC'}, {op:'lock',target:'floor'}, {op:'hide',target:'floor'}, {op:'lock',target:'floor',locked:false}];
  if (target && p) cmds.push({op:'move',target,x:p.x,z:p.z},{op:'lock',target},{op:'hide',target},{op:'lock',target,locked:false});
  for (const cmd of cmds) {
    const a=validate(v1,cmd),b=validate(v2,cmd);
    assert.deepEqual(verdict(b),verdict(a),JSON.stringify(cmd));
    assert.equal(describe(cmd,v2),describe(cmd,v1));
    assert.equal(JSON.stringify(v2.edits),JSON.stringify(normalizeRoomStateV2(v2.edits)));
    if (a.ok) {v1={...v1,edits:apply(v1.edits,cmd,v1)};v2={...v2,edits:apply(v2.edits,cmd,v2)};}
  }
  const drag=dragValidator(v2),cmd=target && {op:'move',target,x:p.x,z:p.z};
  if (cmd) assert.deepEqual(drag(cmd),validate(v2,cmd));
});

for (const [id,source] of Object.entries(rooms)) test(`${id}: nontrivial command sequence matches converted v1 geometry after every accepted step`,()=>{
  let v1={...source,catalog},v2=make(source);
  const layout=roomLayout(source).layout,target=layout.bed?'bed':layout.sofa?'sofa':layout.anchor?.key;
  const at=target && (layout[target] ?? layout.fixtures.find(p=>p.key===target));
  const cmds=[{op:'material',target:'floor',color:'#AABBCC'}, {op:'style',style:Object.keys(adapted.catalogue.STYLES)[0],mode:'untouched'}];
  if (target) cmds.push({op:'move',target,x:at.x+.1,z:at.z+.1},{op:'rotate',target,ry:Math.PI/2},{op:'swap',target,variant:1});
  if (layout.rug) cmds.push({op:'resize',target:'rug',w:2.4,d:2.6});
  cmds.push({op:'add',item:'lamp'},{op:'own',w:30,d:30,h:45},{op:'reset',scope:'room'});
  for (const cmd of cmds) {
    // User-approved AD-087 exception: after a wall clamp, a smaller variant keeps the visible position.
    // The v1 reference starts this variant change at its actual drawn position, not its stale unclamped request.
    if (cmd.op==='swap') {
      const g=roomLayout(v1),visible=g.layout[cmd.target] ?? g.layout.fixtures?.find(p=>p.key===cmd.target);
      const requested=v1.edits.positions[cmd.target];
      if (visible && requested && Math.hypot(visible.x-requested.x,visible.z-requested.z)>1e-6) {
        v1={...v1,edits:{...v1.edits,positions:{...v1.edits.positions,[cmd.target]:{x:visible.x,z:visible.z}}}};
      }
    }
    const a=validate(v1,cmd),b=validate(v2,cmd);
    assert.deepEqual(verdict(b),verdict(a),id+' '+JSON.stringify(cmd));
    if (!a.ok) continue;
    v1={...v1,edits:apply(v1.edits,cmd,v1)};v2={...v2,edits:apply(v2.edits,cmd,v2)};
    const expected=make(v1);
    const canonical=room=>{
      // sceneSpec is a JSON contract: JSON encodes -0 and 0 identically, as the golden tool does.
      const list=JSON.parse(JSON.stringify(sceneSpec(room,STYLES.muji))),names=new Map();
      return list.map(node=>{
        if (!/^(own|added):/.test(node.piece ?? '')) return node;
        if (!names.has(node.piece)) names.set(node.piece,node.piece.split(':')[0]+':'+names.size);
        return {...node,piece:names.get(node.piece)};
      });
    };
    assert.deepEqual(canonical(v2),canonical(expected),id+' '+JSON.stringify(cmd));
  }
});


test('approved exception: a narrower bed keeps its actual wall-clamped position instead of jumping to the old request',()=>{
  const source=rooms['bedroom-medium'];
  let room=make(source),legacy=structuredClone(source);
  const bed=roomLayout(source).layout.bed;
  for (const cmd of [{op:'move',target:'bed',x:bed.x+.1,z:bed.z+.1},{op:'rotate',target:'bed',ry:Math.PI/2}]) {
    room=run(room,cmd);legacy={...legacy,edits:apply(legacy.edits,cmd,legacy)};
  }
  const before={...placementTarget(room.edits,'bed').position};
  assert.ok(Math.abs(before.x-legacy.edits.positions.bed.x)>.1,'the old request differs from the visible position');
  room=run(room,{op:'swap',target:'bed',variant:1});
  const after=placementTarget(room.edits,'bed');
  assert.deepEqual(after.position,before);
  assert.equal(after.selection.variantIndex,1);
  assert.notEqual(roomLayout({...legacy,edits:apply(legacy.edits,{op:'swap',target:'bed',variant:1},legacy)}).layout.bed.x,after.position.x);
});

for (const name of ['bedroom-small','bedroom-medium','bedroom-large']) test(`${name}: bed resize uses catalogue widths and matches existing verdicts`,()=>{
  const source=rooms[name],room=make(source);
  for (const width of [1.05,1.5,1.8,1.9]) {
    const cmd={op:'resize',target:'bed',w:width,d:2};
    assert.deepEqual(verdict(validate(room,cmd)),verdict(validate(source,cmd)),String(width));
    if (validate(room,cmd).ok) {
      const next=run(room,cmd), selected=catalog.item(placementTarget(next.edits,'bed').selection);
      assert.equal(selected.sizeMm.w,Math.round(width*1000));
    }
  }
});

test('non-geometric apply keeps its optional room argument; surfaces preserve their existing lock message',()=>{
  const room=make(),next=apply(room.edits,{op:'lock',target:'floor'});
  assert.equal(next.surfaceFlags.floor.locked,true);
  const legacy={...rooms['living-large'],edits:{...rooms['living-large'].edits,locked:['floor']}};
  const cmd={op:'material',target:'floor',color:'#FFFFFF'};
  assert.deepEqual(verdict(validate({...room,edits:next},cmd)),verdict(validate(legacy,cmd)));
});


test('every v2 write records the catalogue revision actually used without rewriting its input',()=>{
  const room=make(),before=JSON.stringify(room.edits),newer=createCatalogResolver({...doc,revision:'r99'});
  for (const cmd of [{op:'lock',target:'floor'},{op:'move',target:'sofa',...placementTarget(room.edits,'sofa').position}]) {
    const next=apply(room.edits,cmd,{...room,catalog:newer});
    assert.equal(next.catalogRevision,'r99');
    assert.equal(JSON.stringify(room.edits),before);
  }
});


test('positions reset uses the supplied creation baseline for free furniture without changing dimensions or identity',()=>{
  const bare={w:8,d:8,h:2.8,space:'自訂空間',edits:emptyRoomState()};
  let room=run(make(bare),{op:'own',w:60,d:40,h:45,x:0,z:0});
  const baselineState=structuredClone(room.edits),p=room.edits.placements.at(-1);
  room=run({...room,baselineState},{op:'move',target:p.instanceId,x:1,z:0});
  assert.notDeepEqual(placementTarget(room.edits,p.instanceId).position,p.position);
  room=run(room,{op:'reset',scope:'positions'});
  const restored=placementTarget(room.edits,p.instanceId);
  assert.deepEqual(restored.position,p.position);
  assert.deepEqual(restored.custom,p.custom);
  assert.equal(restored.instanceId,p.instanceId);
  assert.ok(room.edits.nextInstance>=baselineState.nextInstance);
});
