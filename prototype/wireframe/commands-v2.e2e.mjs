// AD-087: browser module contract; actual editor command/persistence wiring is AD-088/089.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base=new URL(process.argv[2] ?? 'http://127.0.0.1:5186/');
const browser=await chromium.launch();
try {
  for (const width of [1440,390]) {
    const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
    await context.addInitScript(()=>{
      localStorage.setItem('interior-design.project.v2:demo-91',JSON.stringify({v:2,id:'demo-91',name:'v2 command test',rev:1,draft:{signedIn:true,seen3D:true,unlocked:true,editMode:'plan'}}));
    });
    const page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(new URL('#edit?project=demo-91',base).href);
    await page.locator('.panel-tab-body').waitFor();
    const result=await page.evaluate(async()=>{
      const {apply,validate,emptyRoomState,dragValidator}=await import('./fast-route/lib/edit-commands.js');
      const {convertV1ToV2}=await import('./fast-route/lib/room-convert.js');
      const {roomLayout}=await import('./fast-route/lib/layout.js');
      const {placementCatalog}=await import('./fast-route/lib/placements-layout.js');
      const {placementTarget,restorePlacementSnapshot}=await import('./fast-route/lib/placement-actions.js');
      const {normalizeRoomStateV2}=await import('./fast-route/lib/room-state-v2.js');
      const {fitPlacements}=await import('./fast-route/lib/placement-fit.js');
      const catalog=placementCatalog(),bare={w:5.6,d:4.7,h:2.8,space:'客廳',catalog};
      let room={...bare,edits:convertV1ToV2(bare,emptyRoomState(),catalog).state};
      room.edits.catalogRevision='r1'; // an older draft must record the revision used by its next write
      const original=JSON.stringify(room.edits),checks=[];
      const run=cmd=>{
        const before=JSON.stringify(room.edits),v=validate(room,cmd);
        if (before!==JSON.stringify(room.edits)) throw new Error('Validation mutated state');
        if (!v.ok) throw new Error(JSON.stringify(cmd)+': '+v.reason);
        room={...room,edits:apply(room.edits,cmd,room)};
        normalizeRoomStateV2(room.edits,{catalog});
        if (room.edits.catalogRevision!==catalog.revision) throw new Error('Write did not update catalogue revision');
        checks.push(cmd.op);
      };
      run({op:'lock',target:'floor'});run({op:'hide',target:'floor'});
      const blocked=validate(room,{op:'material',target:'floor',color:'#FFFFFF'});
      run({op:'lock',target:'floor',locked:false});run({op:'material',target:'floor',color:'#AABBCC'});
      const p=placementTarget(room.edits,'sofa'),at={...p.position};
      const cached=dragValidator(room),cmd={op:'move',target:p.instanceId,...at};
      if (JSON.stringify(cached(cmd))!==JSON.stringify(validate(room,cmd))) throw new Error('Drag verdict differs');
      run(cmd);run({op:'remove',target:p.instanceId});run({op:'restore',target:p.instanceId});
      const restored=placementTarget(room.edits,p.instanceId);
      if (JSON.stringify(restored.position)!==JSON.stringify(at)) throw new Error('Restore moved sofa');
      // AD-084: the served modules run catalogue commands and import reconciliation in both viewports.
      const free={w:8,d:8,h:3,space:'自訂空間',catalog};
      let draft={v:2,catalogRevision:catalog.revision,layoutRev:'layout-v1',nextInstance:1,placements:[],removedDefaults:[],surfaceFinishes:{}};
      for (const command of [
        {op:'addCatalogFurniture',selection:{itemId:'addable:lamp',variantIndex:0},position:{x:0,z:0}},
        {op:'replaceCatalogFurniture',target:'p1',selection:{itemId:'addable:lamp',variantIndex:0}}
      ]) {
        const verdict=validate({...free,edits:draft},command);
        if(!verdict.ok)throw new Error('Catalogue command: '+JSON.stringify(verdict));
        draft=apply(draft,command,{...free,edits:draft});
      }
      draft.placements=[{instanceId:'p1',selection:{itemId:'piece:rug',variantIndex:0},sizeMm:{w:3700,d:1950},position:{x:0,z:0},rotationY:0,origin:'user'}];
      const reconciled=fitPlacements({...free,state:draft});
      if(!reconciled.ok || reconciled.sizeAdjusted.length!==1 || reconciled.state.placements[0].sizeMm.w!==3500 || reconciled.state.placements[0].sizeMm.d!==1900)throw new Error('Catalogue size reconciliation');
      const bed={...reconciled.state,placements:[{instanceId:'p1',selection:{itemId:'piece:bed',variantIndex:0},position:{x:0,z:0},rotationY:0,origin:'user'}]};
      const finishOptionId=catalog.item(bed.placements[0].selection).finishes[0];
      const finishCmd={op:'setFurnitureFinish',target:'p1',finishOptionId};
      if(!validate({...free,edits:bed},finishCmd).ok)throw new Error('Catalogue finish');
      normalizeRoomStateV2(apply(bed,finishCmd,{...free,edits:bed}),{catalog});
      const current=room.edits,undone=restorePlacementSnapshot(current,JSON.parse(original));
      return {checks,blocked:blocked.ok,flags:room.edits.surfaceFlags,floor:room.edits.surfaceFinishes.floor,
        restored:Boolean(roomLayout(room).layout.sofa),counter:undone.nextInstance>=current.nextInstance};
    });
    assert.deepEqual(errors,[]);
    assert.equal(result.blocked,false);assert.equal(result.restored,true);assert.equal(result.counter,true);
    assert.equal(result.flags.floor.hidden,true);assert.equal(result.floor,'color/#aabbcc');
    assert.ok(result.checks.includes('restore'));
    await context.close();
    console.log(`${width}px v2 command browser contract: PASS`);
  }
} finally {await browser.close();}
