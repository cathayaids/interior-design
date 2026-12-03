// Run against a loopback build. All API traffic is intercepted. The receiver only inspects multipart input.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';
import sharp from 'sharp';
import { fakeUnderstand, fakeGenerate } from './fixtures/generate-fixture.mjs';

const [base, engine = 'chromium', width = '1440', output, guideOption] = process.argv.slice(2);
assert.equal(new URL(base).hostname, '127.0.0.1');
const browser = await ({chromium, webkit})[engine].launch();
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const report = [];
const guides = guideOption === '--guides';
try {
  const height = Number(width) < 721 ? 844 : Number(width) === 1920 ? 1080 : 900;
  const context = await browser.newContext({viewport:{width:Number(width), height}, reducedMotion:'reduce'});
  if (guides) await context.addInitScript(()=>{
    window.guideTestGPU = {draws:0,readbacks:0};
    const proto=WebGL2RenderingContext.prototype;
    for (const key of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced','readPixels']) {
      const original=proto[key];
      proto[key]=function(...args) {
        window.guideTestGPU[key==='readPixels'?'readbacks':'draws']++;
        return original.apply(this,args);
      };
    }
  });
  const page = await context.newPage();
  const apiCalls = [];
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(base).origin) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    apiCalls.push(url.pathname);
    if (url.pathname === '/api/generate-space') {
      const body = route.request().postDataJSON();
      return route.fulfill({json:body.step === 'understand' ? fakeUnderstand(body.idea) : fakeGenerate(body)});
    }
    return route.fulfill({json:{enabled:false}});
  });
  if (output) await mkdir(output,{recursive:true});
  const button = name => page.getByRole('button',{name,exact:true});
  const snap = name => output && page.screenshot({path:join(output, name + '.png')});
  await page.goto(base);
  await page.getByRole('textbox',{name:'想設計什麼空間？'}).fill('兩房一廳，想要開放廚房');
  await button('送出').click();
  await page.getByRole('link',{name:'略過，直接挑風格'}).click();
  await button('照這些畫一版').click();
  await button('用我家的尺寸畫').click();
  await page.locator('.flow-rooms').getByRole('button',{name:/^客廳/}).click();
  await button('不知道，先用暫估尺寸').click();
  await page.waitForURL(/#(layout-preview|result)\?/);
  if (page.url().includes('#layout-preview')) await page.getByRole('link',{name:/^看客廳 3D/}).click();
  const id = new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('project');
  const stored = () => page.evaluate(async id => {await draftStore.idle(); return draftStore.read(id);}, id);
  const panel = page.getByRole('dialog',{name:'拍成照片'});
  const ready = async mode => {
    const control = button(mode === 'walk' ? '走進去' : '環繞');
    if (await control.getAttribute('aria-pressed') === 'false') await control.click();
    await page.locator('.focus-scene-stage[data-scene-state="ready"]').waitFor({timeout:12000}).catch(async e=>{
      throw Error(page.url()+' '+(await page.locator('main').innerText()).slice(0,900)+' '+errors.join(',')+' '+e.message);
    });
  };
  const close = () => panel.getByRole('button',{name:'關閉'}).click();
  const compare = async (label,mode='orbit') => {
    await ready(mode);
    if (label === 'day') {
      await snap('result-entry');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
      for (const control of [button('拍成照片'),button('報價與重點'),page.getByRole('link',{name:'解鎖完整設計',exact:true})]) {
        assert.ok(await control.evaluate(node=>{
          const r=node.getBoundingClientRect(), target=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
          return node.contains(target);
        }), 'result actions remain reachable');
      }
    }
    const before = await stored();
    const room = before.draft.spaces.find(s => pageRoom === s.name);
    const callCount = apiCalls.length;
    const previousReads=guides && await page.evaluate(()=>guideTestGPU.readbacks);
    await button('拍成照片').click();
    const image = panel.getByRole('link',{name:'下載模型畫面'});
    await image.waitFor({timeout:8000}).catch(async e => {throw Error((await panel.innerText())+' '+e.message);});
    let started;
    const legacy = await panel.getByRole('link',{name:'下載拍攝資料'}).evaluate(async a => (await fetch(a.href)).json());
    assert.equal(legacy.schema,'model-view/v1');
    let legacyPixels;
    if (guides) {
      assert.equal(await page.evaluate(()=>guideTestGPU.readbacks),previousReads,'RGB-only capture incurs no guide readback');
      legacyPixels = Buffer.from(await image.evaluate(async a=>Array.from(new Uint8Array(await (await fetch(a.href)).arrayBuffer()))));
      started=Date.now();
      await panel.getByRole('button',{name:'擷取同視角三份素材'}).click();
      await panel.getByRole('link',{name:'下載輪廓線稿'}).waitFor({timeout:20000}).catch(async e=>{throw Error((await panel.innerText())+' '+errors.join(',')+' '+e.message);});
    }
    const elapsedMs = guides ? Date.now()-started : undefined;
    const bundle = await panel.evaluate(async el => {
      const form = new FormData();
      for (const [i,link] of Array.from(el.querySelectorAll('a[download]')).entries()) {
        form.append((el.querySelectorAll('a[download]').length === 4 ? ['frame','depth','lines','manifest'] : ['frame','manifest'])[i], await (await fetch(link.href)).blob(), link.download);
      }
      const request = new Request('http://127.0.0.1/mock-model-view', {method:'POST', body:form});
      const parts = await request.formData(); // local stand-in for the render service
      const png = parts.get('frame'), manifest = JSON.parse(await parts.get('manifest').text());
      if (png.name !== manifest.image.file || parts.get('manifest').name !== manifest.captureId+'.json') throw Error('pair mismatch');
      const data = await new Promise(resolve => {const reader=new FileReader(); reader.onload=()=>resolve(reader.result);reader.readAsDataURL(png);});
      const layers = {};
      for (const key of ['depth','lines']) if (parts.has(key)) {
        const file = parts.get(key);
        if (file.name !== manifest[key].file) throw Error('guide filename mismatch');
        layers[key] = (await new Promise(resolve => {const r = new FileReader(); r.onload=()=>resolve(r.result); r.readAsDataURL(file);})).split(',')[1];
      }
      return {manifest, base64:data.split(',')[1], layers};
    });
    const m = bundle.manifest, bytes = Buffer.from(bundle.base64,'base64');
    assert.deepEqual([m.schema,m.projectId,m.projectGeneration,m.roomId,m.roomName,m.modelVersion],
      [guides ? 'model-view/v2' : 'model-view/v1',id,before.gen,room.id,room.name,before.draft.layoutVersion]);
    const meta = await sharp(bytes).metadata();
    assert.deepEqual([meta.format,meta.width,meta.height,bytes.length,sha(bytes)],['png',m.width,m.height,m.image.bytes,m.image.sha256]);
    assert.ok((await sharp(bytes).stats()).channels[0].stdev > 2,'actual geometry in frame');
    assert.equal(m.camera.world.length,16); assert.equal(m.camera.projection.length,16);
    assert.ok([...m.camera.world,...m.camera.projection].every(Number.isFinite));
    if (guides) {
      assert.equal(await page.evaluate(()=>guideTestGPU.readbacks),previousReads+1,'all guides use one geometry readback');
      const settled = await page.evaluate(()=>guideTestGPU.draws);
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(()=>guideTestGPU.draws),settled,'encoding leaves the renderer idle');
      for (const field of ['camera','modelInputSha256','modelVersion','roomId','lightTime','lightsOn','width','height'])
        assert.deepEqual(m[field],legacy[field],label+' '+field);
      if (m.image.sha256 !== legacy.image.sha256) {
        const prior=await sharp(legacyPixels).ensureAlpha().raw().toBuffer();
        const next=await sharp(bytes).ensureAlpha().raw().toBuffer();
        let changed=0,absolute=0;
        for(let i=0;i<prior.length;i++){absolute+=Math.abs(prior[i]-next[i]); changed+=prior[i]!==next[i];}
        console.log(JSON.stringify({label,changedChannels:changed,meanAbsoluteDelta:absolute/prior.length}));
        assert.ok(absolute/prior.length < .08, 'settled RGB samples agree within raster rounding');

      }
      for (const field of ['depth','lines']) {
        const content = Buffer.from(bundle.layers[field],'base64');
        const data = await sharp(content).metadata();
        assert.deepEqual([data.width,data.height,data.bitsPerSample,sha(content),content.length],
          [m.width,m.height,field === 'depth'?16:8,m[field].sha256,m[field].bytes]);
        assert.ok((await sharp(content).stats()).channels[0].stdev>1);
        if (output) await writeFile(join(output,m[field].file),content);
      }
    }
    await snap(label+'-dialog');
    if (output) {
      await writeFile(join(output,m.image.file),bytes);
      await writeFile(join(output,m.captureId+'.json'),JSON.stringify(m,null,2));
    }
    await close();
    const after = await stored();
    assert.deepEqual(after.draft,before.draft,'taking a picture preserves model, quote inputs and source photos');
    assert.equal(after.rev,before.rev);
    assert.equal(apiCalls.length,callCount);
    report.push({label,width:m.width,height:m.height,room:m.roomName,version:m.modelVersion,mode:m.mode,light:m.lightTime,rgb:m.image.sha256,depth:m.depth?.sha256,lines:m.lines?.sha256,elapsedMs});
    return m;
  };

  let pageRoom='客廳';
  await page.locator('.focus-rooms summary').click();
  await page.locator('.focus-rooms').getByRole('button',{name:pageRoom,exact:true}).click();
  const day = await compare('day');
  const stage = page.locator('.focus-scene-stage canvas').first();
  const box = await stage.boundingBox();
  const x = box.x+box.width*.44, y = box.y+box.height*.6;
  await page.mouse.move(x,y); await page.mouse.down();
  await page.mouse.move(x+70,y-12,{steps:8}); await page.mouse.up();
  await page.waitForTimeout(450); // the legacy orbit scheduler restores full detail 240 ms after dragging
  const angle = await compare('second-angle');
  assert.notDeepEqual(day.camera.world,angle.camera.world);
  assert.notEqual(day.image.sha256,angle.image.sha256);
  if (guides) for (const key of ['depth','lines']) assert.notEqual(day[key].sha256,angle[key].sha256);
  assert.equal(day.modelInputSha256,angle.modelInputSha256);
  await page.getByRole('slider',{name:'光影時間'}).press('End');
  await button('室內燈光').click();
  const night=await compare('night');
  assert.equal(night.lightTime,'night'); assert.equal(night.lightsOn,true);
  assert.notEqual(angle.image.sha256,night.image.sha256);
  if (guides) for (const key of ['depth','lines']) assert.equal(angle[key].sha256,night[key].sha256,'geometry is independent of lamp/time');

  // Delay only PNG encoding. Close and change rooms before the old pixels finish.
  await page.evaluate(() => {
    const original=HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob=function(callback,...args) {
      HTMLCanvasElement.prototype.toBlob=original;
      return original.call(this,blob=>{window.finishTestCapture=()=>callback(blob);},...args);
    };
  });
  await button('拍成照片').click();
  await page.waitForFunction(()=>typeof window.finishTestCapture==='function');
  await close();
  await page.locator('.focus-rooms summary').click();
  const other=page.locator('.focus-rooms button').filter({hasNotText:'客廳'}).first();
  pageRoom=await other.innerText(); await other.click();
  const secondRoom=await compare('other-room');
  if (guides) for (const key of ['depth','lines']) assert.notEqual(day[key].sha256,secondRoom[key].sha256);
  assert.notEqual(secondRoom.roomId,day.roomId);
  await page.evaluate(()=>window.finishTestCapture());
  assert.equal(await panel.count(),0);

  // Open a later saved version of this synthetic project under the same ID and room.
  await page.evaluate(async ({id,roomId})=>{
    const {indexedDbBackend}=await import('/fast-route/lib/draft-store.js');
    const db=indexedDbBackend();
    await draftStore.idle();
    await db.tx('readwrite',async tx=>{
      const r=await tx.get('projects',id);
      const changed = r.draft.spaces.find(s=>s.id===roomId);
      changed.h = Number(changed.h || 2.8) + 0.25;
      r.draft.layoutVersion++; r.rev++;
      await tx.put('projects',r);
    });
  },{id,roomId:secondRoom.roomId});
  await page.reload();
  const newer=await compare('new-version');
  assert.equal(newer.modelVersion,secondRoom.modelVersion+1);
  assert.equal(newer.roomId,secondRoom.roomId);
  assert.notEqual(newer.modelInputSha256,secondRoom.modelInputSha256);
  const walk=await compare('walk','walk');
  assert.equal(walk.mode,'walk');
  assert.notDeepEqual(walk.camera.world,newer.camera.world);
  await button('離開').filter({visible:true}).click();
  if (guides) {
    const otherId = await page.evaluate(async id=>{
      const {indexedDbBackend} = await import('/fast-route/lib/draft-store.js');
      const db = indexedDbBackend();
      const other = 'demo-cross-project-'+crypto.randomUUID();
      await draftStore.idle();
      await db.tx('readwrite',async tx=>{
        const copy = await tx.get('projects',id);
        copy.id=other; copy.gen=crypto.randomUUID(); copy.name='合成乙案';
        await tx.put('projects',copy);
      });
      return other;
    },id);
    await page.reload();
    await ready('orbit');
    await button('拍成照片').click();
    await panel.getByRole('button',{name:'擷取同視角三份素材'}).waitFor();
    await page.evaluate(()=>{
      const original=HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob=function(callback,...args){
        HTMLCanvasElement.prototype.toBlob=original;
        return original.call(this,blob=>{window.releaseA=()=>callback(blob);},...args);
      };
    });
    await panel.getByRole('button',{name:'擷取同視角三份素材'}).click();
    await page.waitForFunction(()=>typeof window.releaseA==='function');
    await page.evaluate(other=>{location.hash='result?project='+encodeURIComponent(other)+'&view=orbit';},otherId);
    await ready('orbit');
    await page.waitForFunction(()=>!document.querySelector('.model-view-dialog'));
    await button('拍成照片').click();
    await panel.getByRole('button',{name:'擷取同視角三份素材'}).click();
    const manifestLink=panel.getByRole('link',{name:'下載拍攝資料'});
    await panel.getByRole('link',{name:'下載輪廓線稿'}).waitFor();
    const b=await manifestLink.evaluate(async a=>(await fetch(a.href)).json());
    assert.equal(b.projectId,otherId);
    assert.notEqual(b.projectGeneration,day.projectGeneration);
    await page.evaluate(()=>window.releaseA());
    await page.waitForTimeout(100);
    assert.deepEqual(await manifestLink.evaluate(async a=>(await fetch(a.href)).json()),b);
    await close();
    await page.locator('.focus-scene-stage canvas').first().evaluate(canvas=>{
      canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext();
    });
    await page.locator('.focus-scene-stage[data-scene-state="failed"]').waitFor();
    await button('拍成照片').click();
    assert.match(await panel.innerText(),/3D 無法載入/);
    assert.equal(await panel.locator('a[download]').count(),0);
    await snap('context-lost'); await close();
    await page.evaluate(id=>{location.hash='result?project='+encodeURIComponent(id)+'&view=orbit';},id);
    await ready('orbit');
  }
  await button('平面').click();
  await button('拍成照片').click();
  assert.match(await panel.innerText(),/切到環繞或走進去/);
  assert.equal(await panel.locator('a[download]').count(),0);
  await close();
  await button('環繞').click();
  await page.addInitScript(()=>{
    const get=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(kind,...rest){
      return String(kind).includes('webgl') ? null : get.call(this,kind,...rest);
    };
  });
  await page.reload();
  await page.locator('.focus-scene-stage[data-scene-state="failed"]').waitFor();
  await button('拍成照片').click();
  assert.match(await panel.innerText(),/3D 無法載入，目前無法拍攝/);
  assert.equal(await panel.locator('a[download]').count(),0);
  await snap('webgl-unavailable');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({engine,width,report,unavailable:true,lateResultDiscarded:true,
    crossProjectLateResult:guides,actualContextLoss:guides,singleGuideReadbackAndIdle:guides},null,2));
} finally { await browser.close(); }
