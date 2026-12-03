// Reuse one synthetic project with a retained original at every width. No network generation or checkout.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';
import { fakeUnderstand, fakeGenerate } from './fixtures/generate-fixture.mjs';
import { createPhotoRenderFixture, routePhotoRender } from './fixtures/photo-render-fixture.mjs';

const [base, engine='chromium', out, option] = process.argv.slice(2);
assert.equal(new URL(base).hostname,'127.0.0.1');
await mkdir(out,{recursive:true});
const browser = await ({chromium,webkit})[engine].launch();
try {
  const context = await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce',serviceWorkers:'block'});
  const page = await context.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(7000);
  await context.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.origin!==new URL(base).origin)return route.abort();
    if(u.pathname==='/api/generate-space'){
      const b=route.request().postDataJSON();
      return route.fulfill({json:b.step==='understand'?fakeUnderstand(b.idea):fakeGenerate(b)});
    }
    if(u.pathname.startsWith('/api/'))return route.abort();
    return route.continue();
  });
  const fixture=createPhotoRenderFixture();
  await routePhotoRender(page,fixture);
  const btn=name=>page.getByRole('button',{name,exact:true});
  await page.goto(base);
  await page.getByRole('textbox',{name:'想設計什麼空間？'}).fill('兩房一廳，想要開放廚房');
  await btn('送出').click();
  await page.getByRole('link',{name:'略過，直接挑風格'}).click();
  await btn('照這些畫一版').click();
  await btn('用我家的尺寸畫').click();
  await page.locator('.flow-rooms').getByRole('button',{name:/^客廳/}).click();
  await btn('不知道，先用暫估尺寸').click();
  await page.waitForURL(/#(layout-preview|result)\?/);
  if(page.url().includes('#layout-preview'))await page.getByRole('link',{name:/^看客廳 3D/}).click();
  const id=new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('project');
  await page.locator('.focus-rooms summary').click();
  await page.locator('.focus-rooms').getByRole('button',{name:'客廳',exact:true}).click();
  const jpeg=await readFile(new URL('./imagery/hq-living-bare.jpg',import.meta.url));
  await page.evaluate(async({id,data})=>{
    await draftStore.idle();
    const {indexedDbBackend}=await import('/fast-route/lib/draft-store.js');
    await indexedDbBackend().tx('readwrite',async tx=>{
      const project=await tx.get('projects',id), room=project.draft.spaces.find(s=>s.name==='客廳');
      const mediaId='fixture-living-original',bytes=Uint8Array.from(atob(data),x=>x.charCodeAt(0));
      room.photos=[{name:'living.jpg',mediaId,analysis:{room:room.name,version:1,source:'photo',observations:['合成測試'],confidence:{room:'low'}}}];
      room.activePhotoId=mediaId;
      await tx.put('media',{id:mediaId,at:Date.now(),bytes:bytes.buffer,mime:'image/jpeg',size:bytes.length});
      await tx.put('projects',project);
    });
  },{id,data:jpeg.toString('base64')});
  await page.reload();
  const results=[];
  async function probe(control,key,width,mode) {
    await control.waitFor();
    const point=await control.evaluate(node=>{
      const r=node.getBoundingClientRect(), x=r.x+r.width/2, y=r.y+r.height/2;
      const target=document.elementFromPoint(x,y);
      return {x,y,hit:node.contains(target),target:target?.closest('button,a,dialog,summary')?.textContent?.trim()??target?.tagName};
    });
    results.push({width,mode,key,...point});
    if(option==='--observe' || option==='--before-shutter') return;
    assert.ok(point.hit,JSON.stringify(results.at(-1)));
    return point;
  }
  for(const width of [390,721,768,900,1024,1440]) {
    await page.setViewportSize({width,height:width===390?844:900});
    for(const [mode,name] of [['orbit','環繞'],['plan','平面'],['walk','走進去']]){
      const modeButton=btn(name);
      if(await modeButton.getAttribute('aria-pressed')!=='true')await modeButton.click();
      if(mode!=='plan')await page.locator('.focus-scene-stage[data-scene-state="ready"]').waitFor({timeout:15000});
      const photo=page.locator('button.photo-render-chip:visible,button.photo-render-entry:visible');
      if(mode!=='walk')await photo.first().waitFor();
      await page.screenshot({path:join(out,width+'-'+mode+'.png')});
      const actions=option==='--before-shutter' ? [] : [['shutter',btn('拍成照片'),page.getByRole('dialog',{name:'拍成照片'})]];
      if(mode==='walk') {
        for(const control of [btn('報價與重點'),btn('存下來'),photo,page.getByRole('link',{name:'解鎖完整設計'})])assert.equal(await control.count(),0);
      } else {
        actions.push(['quote',btn('報價與重點'),page.locator('.result-report-sheet[open]')],
          ['style',photo,page.locator('dialog.photo-render[open]')],['save',btn('存下來'),page.getByRole('dialog',{name:'存下來'})]);
        await probe(page.getByRole('link',{name:'解鎖完整設計',exact:true}),'unlock',width,mode);
      }
      for(const [key,control,dialog] of actions){
        const point=await probe(control,key,width,mode);
        if(!point)continue;
        await page.mouse.click(point.x,point.y);
        await dialog.waitFor();
        if(key==='style')await dialog.getByText(/還能產生 3 張/).waitFor();
        if(key==='shutter'){
          if(mode==='plan')assert.match(await dialog.innerText(),/切到環繞或走進去/);
          else await dialog.getByRole('link',{name:'下載模型畫面'}).waitFor();
        }
        await page.keyboard.press('Escape'); await dialog.waitFor({state:'hidden'});
        results.at(-1).opened=true;
      }
    }
    await btn('離開').filter({visible:true}).click();
  }
  assert.deepEqual(errors,[]);
  assert.equal(fixture.calls.filter(c=>c.action==='generate').length,0);
  await writeFile(join(out,'hits.json'),JSON.stringify({engine,id,photo:'fixture-living-original',results,errors,imageGenerations:0},null,2));
  console.log(JSON.stringify({engine,id,hits:results.length,clicked:results.filter(r=>r.opened).length,misses:results.filter(r=>!r.hit)}));
} finally {await browser.close();}
