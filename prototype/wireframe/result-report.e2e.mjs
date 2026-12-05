import { strict as assert } from 'node:assert';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
const shots = process.env.WIREFRAME_SCREENSHOTS;
const layout = (width, height) => ({width,height});
const sizes = [layout(320,480), layout(390,844), layout(767,800), layout(768,800), layout(1440,900)];

function address(flow, hash = 'entry') {
  const url = new URL(base);
  url.searchParams.set('flow', flow);
  url.hash = hash;
  return url.href;
}

function intersects(a,b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    for (const viewport of sizes) {
      const context = await browser.newContext({viewport, hasTouch:viewport.width < 768, reducedMotion:'reduce'});
      try {
        const page = await context.newPage();
        const main = page.locator('main');
        const result = main.locator('.focused-result');
        const mode = name => main.getByRole('group', {name:'房間檢視'}).getByRole('button', {name,exact:true});
        const reportButton = main.getByRole('button', {name:'報價與重點',exact:true});
        const report = main.getByRole('dialog', {name:'報價與重點',exact:true});
        const screenshot = async part => {
          if (shots) await page.screenshot({path:join(shots, engine.name() + '-' + viewport.width + '-' + part + '.png')});
        };

        // Start from a working legacy draft so this test is independent of AI and upstream B/C changes.
        await page.goto(address('classic'));
        await main.getByRole('textbox', {name:'想設計什麼空間？',exact:true}).fill('我要設計書房，長 4.6 公尺、寬 3.8 公尺、高 2.8 公尺。');
        await main.getByRole('button', {name:'送出',exact:true}).click();
        await result.waitFor({timeout:20000});
        await page.evaluate(() => window.draftStore.idle());
        const resultHash = new URL(page.url()).hash;
        const projectId = new URLSearchParams(resultHash.split('?')[1]).get('project');
        assert.ok(projectId);
        assert.equal(await reportButton.count(),0);
        assert.equal(await result.locator(':scope > .focus-assessment').count(),1);

        await page.goto(address('generative', resultHash));
        await reportButton.waitFor();
        assert.equal(await result.locator('.focus-assessment,.focus-result-info').count(),0);
        const stage = result.locator('.focus-scene-stage[data-mode="orbit"]');
        await stage.locator('canvas').waitFor({timeout:20000});
        const sceneBox = await stage.boundingBox();
        assert.ok(sceneBox.x <= 1 && sceneBox.width >= viewport.width - 1 && sceneBox.height >= viewport.height - 1,
          'the screen is the scene');
        const buttonBox = await reportButton.boundingBox();
        const timeBox = await result.locator('.focus-time').boundingBox();
        const unlock = main.getByRole('link', {name:'解鎖完整設計',exact:true});
        const unlockBox = await unlock.boundingBox();
        assert.ok(buttonBox.x >= 0 && buttonBox.y >= 0 && buttonBox.y + buttonBox.height <= viewport.height);
        assert.ok(!intersects(buttonBox,timeBox) && !intersects(buttonBox,unlockBox), 'the corner control stays clear');
        await screenshot('orbit');
        await reportButton.press('Enter');
        await report.waitFor();
        assert.deepEqual(await stage.boundingBox(), sceneBox, 'opening the report does not resize the scene');
        const panelRect = await report.boundingBox();
        assert.ok(panelRect.x >= 0 && panelRect.y >= 0 && panelRect.x + panelRect.width <= viewport.width
          && panelRect.y + panelRect.height <= viewport.height, 'the report stays on screen');
        assert.equal(await report.evaluate(node => node.scrollWidth <= node.clientWidth + 1),true);
        if (viewport.width < 768) assert.ok(panelRect.width >= viewport.width - 30, 'phone-width sheet: ' + panelRect.width);
        else assert.ok(panelRect.width <= 680, 'desktop-width corner panel');
        const range = report.locator('.result-report-range');
        assert.match(await range.innerText(), /萬.*實際以現場丈量為準/);
        assert.ok((await range.boundingBox()).y < (await report.locator('.assessment-note').boundingBox()).y);
        assert.match(await report.locator('.assessment-note').innerText(), /書房/);
        assert.deepEqual(await report.locator('.assessment-row').evaluateAll(rows => rows.map(row => row.dataset.state)), ['待補資料','待覆核','待補資料']);
        const quoteHeading = report.getByRole('heading', {name:'報價明細',exact:true});
        await report.getByRole('link', {name:'看報價明細',exact:true}).click();
        assert.equal(await quoteHeading.evaluate(heading => document.activeElement === heading),true);
        assert.ok((await quoteHeading.boundingBox()).y >= (await report.locator('header').boundingBox()).y
          + (await report.locator('header').boundingBox()).height, 'the jump reveals the heading below the sticky header');
        assert.ok(await report.getByRole('table').count() >= 1, 'itemised prices are free');
        const floor = report.getByRole('checkbox', {name:'地坪',exact:true});
        const total = report.getByLabel('報價合計');
        const before = await total.textContent();
        const beforeRange = await range.textContent();
        await floor.uncheck();
        assert.notEqual(await total.textContent(), before, 'item selection updates the estimate');
        assert.notEqual(await range.textContent(), beforeRange, 'the summary range follows the itemised estimate');
        await report.evaluate(panel => { panel.scrollTop = 0; });
        await screenshot('report');
        await page.keyboard.press('Escape');
        await report.waitFor({state:'hidden'});
        assert.equal(await reportButton.evaluate(button => document.activeElement === button),true);

        await mode('平面').click();
        await reportButton.click();
        assert.equal(await floor.isChecked(),false, 'the plan view has the same estimate selections');
        const fengDetails = report.getByRole('link', {name:/風水細節/});
        await fengDetails.click();
        await main.getByRole('heading', {name:'喜歡的話，把它變成你的',exact:true}).waitFor();
        await report.waitFor({state:'hidden'});

        await page.goto(address('generative', resultHash));
        await mode('走進去').click();
        assert.equal(await reportButton.count(),0);
        assert.equal(await unlock.count(),0);
        await result.locator('[data-mode="walk"] canvas').waitFor({timeout:20000});
        await mode('環繞').click();
        await reportButton.waitFor();
        await main.getByRole('button', {name:'存下來',exact:true}).click();
        const save = main.getByRole('dialog', {name:'存下來',exact:true});
        assert.match(await save.innerText(), /這台裝置的「我的家」[^]*7 天/);
        assert.doesNotMatch(await save.innerText(), /用 LINE|用 Google/);
        const saveLocal = save.getByRole('button', {name:'只存這台裝置',exact:true});
        const saved = main.getByRole('link', {name:'已存到我的家',exact:true});
        if (engine === chromium && viewport.width === 390) {
          await page.evaluate(() => {
            const put = IDBObjectStore.prototype.put;
            window.restoreDraftPut = () => { IDBObjectStore.prototype.put = put; };
            IDBObjectStore.prototype.put = function (record, ...keys) {
              if (this.name === 'projects' && record.draft?.resultSaved) throw new DOMException('Test quota failure', 'QuotaExceededError');
              return put.call(this, record, ...keys);
            };
          });
          await saveLocal.click();
          await save.getByRole('alert').waitFor();
          assert.equal(await saved.count(),0);
          const pending = await page.evaluate(id => window.draftStore.read(id), projectId);
          assert.ok(!pending.draft.resultSaved && !pending.claimed && !pending.draft.signedIn);
          await page.evaluate(() => window.restoreDraftPut());
        }
        await saveLocal.click();
        await saved.waitFor();
        await saved.click();
        await main.getByRole('heading', {name:'我的家',exact:true}).waitFor();
        const record = await page.evaluate(async id => {
          await window.draftStore.idle();
          return window.draftStore.read(id);
        },projectId);
        assert.ok(record.draft.resultSaved && !record.claimed && !record.draft.signedIn);
        const reopen = main.locator('a[href*="project="]').filter({hasText:'書房'}).first();
        await reopen.click();
        await main.locator('.home-room-card').filter({hasText:'書房'}).click();
        await reportButton.waitFor();
        assert.equal(new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('project'),projectId);
        if (engine === chromium && viewport.width === 390) {
          // Persist the marker saved by confirmed generation. Open through an address without the tab's preview flag.
          await page.evaluate(record => new Promise((resolve,reject) => {
            const request = indexedDB.open('interior-design.drafts');
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
              const db = request.result;
              const tx = db.transaction('projects','readwrite');
              tx.objectStore('projects').put({...record, draft:{...record.draft, generated:{at:Date.now(),styleIndex:0}}});
              tx.oncomplete = () => { db.close(); resolve(); };
              tx.onerror = () => reject(tx.error);
            };
          }),record);
          const plain = new URL(base);
          plain.searchParams.delete('flow');
          plain.hash = resultHash;
          const separate = await context.newPage();
          await separate.goto(plain.href);
          await separate.getByRole('button',{name:'報價與重點',exact:true}).waitFor();
          await separate.goto(address('classic',resultHash));
          await separate.locator('.focus-assessment').waitFor();
          assert.equal(await separate.getByRole('button',{name:'報價與重點',exact:true}).count(),0);
          await separate.close();

          await page.goto(address('classic'));
          await main.getByRole('textbox', {name:'想設計什麼空間？',exact:true}).fill('我想設計一間儲藏室');
          await main.getByRole('button', {name:'送出',exact:true}).click();
          await main.getByRole('heading', {level:1,name:/^儲藏室・/}).waitFor({timeout:20000});
          await page.evaluate(() => window.draftStore.idle());
          await page.goto(address('generative',new URL(page.url()).hash));
          await reportButton.click();
          await report.getByText('這個空間的工項與報價待補。').waitFor();
          assert.equal(await report.getByLabel('報價合計').count(),0);
          assert.equal(await report.getByRole('button', {name:'下載報價單'}).count(),0);
          assert.equal(await report.locator('.assessment-row').count(),3);
        }
        console.log(engine.name(), viewport.width, 'PASS');
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}
