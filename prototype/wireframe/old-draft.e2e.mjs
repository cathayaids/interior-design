// 12/07 風格要美 B（技術計畫測試 c）：舊作品只換外觀，不動存檔。舊的雙風格草稿（第二風格不是主風格、0–11 號、
// 有 edits.materials）走一遍：開 3D → 整間 → 單間 → 編輯頁 → 回我的家。草稿 JSON 逐位元相同、修訂號不變、沒有送出任何生成。
// 打開編輯頁只允許 1 次唯讀的 POST /api/curate-space（素材庫卡片），其他非 GET 請求一律失敗。
// node prototype/wireframe/old-draft.e2e.mjs http://127.0.0.1:5173/ [截圖資料夾]
import {strict as assert} from 'node:assert';
import {mkdirSync} from 'node:fs';
import {chromium, webkit} from 'playwright';
import {wholeHomeFromBrief} from '../fast-route/lib/whole-home-brief.js';

const site = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
const shots = process.argv[3];
if (shots) mkdirSync(shots, {recursive:true});
const edits = materials => ({positions:{}, rotations:{}, removed:[], variants:{}, materials, added:[], own:[], nextId:1, style:null,
  locked:[], hidden:[], sizes:{}, curatedItems:[]});
// The first room keeps its edits on the draft, the others on their room.
const spaces = [{id:'living', name:'客廳', room:0, kind:'客廳', w:5.4, d:4.6, h:2.8, defaults:[5.4, 4.6], window:'落地窗'},
  {id:'bed', name:'主臥', room:4, kind:'臥室', w:3.6, d:3.2, h:2.8, defaults:[3.6, 3.2], window:'半窗', edits:edits({floor:'dark'})}];
const homeModel = wholeHomeFromBrief(spaces, '兩房一廳，房間都接到走道');
// Saved before this round: 暖光木質 (3) leads, 現代黑白 (9) second; nothing about colours is stored.
const cases = [
  {id:'demo-old-mix', name:'舊案雙風格', designStyles:[{index:3, weight:55}, {index:9, weight:45}]},
  {id:'demo-old-case', name:'舊案原創', designStyles:[{index:6, weight:100}]},
];

// The project's record in the browser's draft store (IndexedDB), and how many design operations it holds.
const storedRecord = (page, projectId) => page.evaluate(projectId => new Promise((resolve, reject) => {
  const request = indexedDB.open('interior-design.drafts');
  request.onerror = () => reject(request.error);
  request.onsuccess = () => {
    const db = request.result, tx = db.transaction(['projects', 'ops'], 'readonly');
    const record = tx.objectStore('projects').get(projectId), ops = tx.objectStore('ops').count();
    // The draft and its revision; the record's last-opened time changes on every visit and is not design data.
    tx.oncomplete = () => { db.close(); const r = record.result; resolve({record:r ? JSON.stringify({draft:r.draft, rev:r.rev}) : null, ops:ops.result}); };
    tx.onerror = () => reject(tx.error);
  };
}), projectId);

async function check(engine, size) {
  const browser = await engine.launch();
  const label = `${engine.name()} ${size.join('×')}`;
  try {
    for (const project of cases) {
      const context = await browser.newContext({viewport:{width:size[0], height:size[1]}, hasTouch:size[0] < 1024, reducedMotion:'reduce', serviceWorkers:'block'});
      const posts = [];
      await context.route(/^https?:\/\//, route => {
        const request = route.request(), address = new URL(request.url());
        if (address.origin !== site.origin) return route.abort();
        if (request.method() !== 'GET' && request.method() !== 'HEAD') posts.push(request.method() + ' ' + address.pathname);
        if (address.pathname.startsWith('/api/')) return route.fulfill({status:503, json:{enabled:false}});
        return route.continue();
      });
      await context.addInitScript(({project, spaces, homeModel, draftEdits}) => {
        if (sessionStorage.getItem('seeded')) return;
        const draft = {quickDesign:true, designStyles:project.designStyles, designStylesFrom:'picked', designStylesMode:'mix', spaces, homeModel,
          room:0, style:0, activeSpace:0, unlocked:true, seen3D:true, sceneMode:'orbit', resultSaved:true,
          generatedFinishes:{palette:'sage', floor:'tile'}, edits:draftEdits};
        localStorage.setItem('interior-design.project.v2:' + project.id, JSON.stringify({v:2, id:project.id, name:project.name, page:'result', rev:7, activeAt:Date.now(), draft}));
        localStorage.setItem('interior-design.opened.v1:' + project.id, String(Date.now()));
        sessionStorage.setItem('seeded', '1');
      }, {project, spaces, homeModel, draftEdits:edits({wall:'clay'})});
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const key = 'interior-design.project.v2:' + project.id;
      await page.goto(`${site.origin}${site.pathname}?flow=quick#result?project=${project.id}&view=orbit`);
      const main = page.locator('main');
      await main.locator('.focus-scene-stage[data-ready]').waitFor({timeout:30000});
      await page.waitForTimeout(800);
      const before = await storedRecord(page, project.id);
      assert.ok(before.record, `${label} ${project.name}：舊案已讀進草稿庫`);
      const savedDraft = JSON.parse(before.record).draft;
      assert.deepEqual(savedDraft.designStyles, project.designStyles, `${label} ${project.name}：風格編號照舊`);
      assert.equal(JSON.stringify(savedDraft).match(/"(wallTex|floorTex|sofaTex|paletteVersion)"/g), null, `${label} ${project.name}：草稿裡沒有顏色或材質`);
      const legacy = await page.evaluate(key => localStorage.getItem(key), key);
      if (shots) await page.screenshot({path:`${shots}/old-${project.id}-room-${size.join('x')}.png`});

      // 12/08 D1: the room view is the board, whose 平面 opens the whole home.
      await main.locator('.board-modes').getByRole('button', {name:'平面', exact:true}).click();
      await main.locator('.result-home canvas').waitFor({timeout:30000});
      await page.waitForTimeout(1500);
      if (shots) await page.screenshot({path:`${shots}/old-${project.id}-home-${size.join('x')}.png`});
      await main.locator('.focus-modes button', {hasText:'房間'}).first().click();
      await main.locator('.focus-scene-stage[data-ready]').waitFor({timeout:30000});
      assert.deepEqual(posts, [], `${label} ${project.name}：3D、整間、單間 0 個非 GET 請求`);
      // Opening the editor (E3 board) may read the catalogue once (SPEC「重開舊草稿 0 POST」的例外: one read-only
      // POST /api/curate-space so the cards match the board); any other non-GET request still fails.
      await page.goto(`${site.origin}${site.pathname}?flow=quick#edit?project=${project.id}`);
      await main.locator('.board-sheet #editor-title').waitFor({timeout:30000});
      await page.waitForTimeout(1500);
      const catalogueReads = posts.filter(entry => entry === 'POST /api/curate-space');
      assert.ok(catalogueReads.length <= 1, `${label} ${project.name}：打開編輯頁最多 1 次素材庫讀取（實際 ${catalogueReads.length}）`);
      assert.deepEqual(posts.filter(entry => entry !== 'POST /api/curate-space'), [], `${label} ${project.name}：打開編輯頁沒有其他非 GET 請求`);
      const opened = await storedRecord(page, project.id);
      assert.equal(opened.record, before.record, `${label} ${project.name}：打開編輯頁後草稿與修訂號不變`);
      const openPosts = posts.length;
      if (shots) await page.screenshot({path:`${shots}/old-${project.id}-edit-${size.join('x')}.png`});
      await page.goto(`${site.origin}${site.pathname}?flow=quick#homes`);
      await main.locator('.home-project', {hasText:project.name}).waitFor();
      await page.waitForTimeout(500);

      const after = await storedRecord(page, project.id);
      assert.equal(after.record, before.record, `${label} ${project.name}：草稿 JSON 逐位元相同`);
      assert.equal(JSON.parse(after.record).rev, JSON.parse(before.record).rev, `${label} ${project.name}：修訂號不變`);
      assert.equal(after.ops, before.ops, `${label} ${project.name}：沒有新的設計操作`);
      assert.equal(await page.evaluate(key => localStorage.getItem(key), key), legacy, `${label} ${project.name}：舊版存檔沒被改寫`);
      assert.equal(posts.length, openPosts, `${label} ${project.name}：之後沒有再送任何非 GET 請求（沒有送出生成）`);
      assert.deepEqual(errors, [], `${label} ${project.name}：沒有頁面錯誤`);
      await context.close();
    }
    console.log(`PASS ${label}`);
  } finally {
    await browser.close();
  }
}

await check(webkit, [390, 844]);
await check(chromium, [1440, 900]);
console.log('old-draft e2e passed');
