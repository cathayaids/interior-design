// Run against a loopback build. All API traffic is intercepted. The receiver only inspects multipart input.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';
import sharp from 'sharp';
import { fakeUnderstand, fakeGenerate } from './fixtures/generate-fixture.mjs';

const [base, engine = 'chromium', width = '1440', output] = process.argv.slice(2);
assert.equal(new URL(base).hostname, '127.0.0.1');
const browser = await ({chromium, webkit})[engine].launch();
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const report = [];
try {
  const height = Number(width) < 721 ? 844 : Number(width) === 1920 ? 1080 : 900;
  const context = await browser.newContext({viewport:{width:Number(width), height}, reducedMotion:'reduce'});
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
    await button('拍成照片').click();
    const image = panel.getByRole('link',{name:'下載模型畫面'});
    await image.waitFor({timeout:8000}).catch(async e => {throw Error((await panel.innerText())+' '+e.message);});
    const bundle = await panel.evaluate(async el => {
      const form = new FormData();
      for (const [i,link] of Array.from(el.querySelectorAll('a[download]')).entries()) {
        form.append(i ? 'manifest' : 'frame', await (await fetch(link.href)).blob(), link.download);
      }
      const request = new Request('http://127.0.0.1/mock-model-view', {method:'POST', body:form});
      const parts = await request.formData(); // local stand-in for the render service
      const png = parts.get('frame'), manifest = JSON.parse(await parts.get('manifest').text());
      if (png.name !== manifest.image.file || parts.get('manifest').name !== manifest.captureId+'.json') throw Error('pair mismatch');
      const data = await new Promise(resolve => {const reader=new FileReader(); reader.onload=()=>resolve(reader.result);reader.readAsDataURL(png);});
      return {manifest, base64:data.split(',')[1]};
    });
    const m = bundle.manifest, bytes = Buffer.from(bundle.base64,'base64');
    assert.deepEqual([m.schema,m.projectId,m.projectGeneration,m.roomId,m.roomName,m.modelVersion],
      ['model-view/v1',id,before.gen,room.id,room.name,before.draft.layoutVersion]);
    const meta = await sharp(bytes).metadata();
    assert.deepEqual([meta.format,meta.width,meta.height,bytes.length,sha(bytes)],['png',m.width,m.height,m.image.bytes,m.image.sha256]);
    assert.ok((await sharp(bytes).stats()).channels[0].stdev > 2,'actual geometry in frame');
    assert.equal(m.camera.world.length,16); assert.equal(m.camera.projection.length,16);
    assert.ok([...m.camera.world,...m.camera.projection].every(Number.isFinite));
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
    report.push([label,m.roomName,m.modelVersion,m.mode,m.lightTime,m.image.sha256]);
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
  const angle = await compare('second-angle');
  assert.notDeepEqual(day.camera.world,angle.camera.world);
  assert.notEqual(day.image.sha256,angle.image.sha256);
  assert.equal(day.modelInputSha256,angle.modelInputSha256);
  await page.getByRole('slider',{name:'光影時間'}).press('End');
  await button('室內燈光').click();
  const night=await compare('night');
  assert.equal(night.lightTime,'night'); assert.equal(night.lightsOn,true);
  assert.notEqual(angle.image.sha256,night.image.sha256);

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
  console.log(JSON.stringify({engine,width,report,unavailable:true,lateResultDiscarded:true},null,2));
} finally { await browser.close(); }
