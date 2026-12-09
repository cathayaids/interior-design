import { strict as assert } from 'node:assert';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:5182/');
const screenshots = process.env.S5_SCREENSHOTS;
if (screenshots) await mkdir(screenshots, {recursive:true});

function speechFixture() {
  window.__speech = {starts:0, stops:0, aborts:0, result:'沙發往窗邊移 30 公分', error:null};
  window.SpeechRecognition = class {
    start() {
      window.__speech.starts++;
      if (window.__speech.error) this.onerror({error:window.__speech.error});
      else this.onstart();
      window.__speech.active = this;
    }
    stop() {
      window.__speech.stops++;
      this.onresult({results:[[{transcript:window.__speech.result}]]});
      this.onend();
    }
    abort() { window.__speech.aborts++; this.onend(); }
  };
}

const browser = await chromium.launch();
try {
  for (const viewport of [{width:1440,height:900}, {width:390,height:844}]) {
    const mobile = viewport.width === 390;
    const context = await browser.newContext({viewport, hasTouch:mobile, reducedMotion:'reduce'});
    await context.addInitScript(speechFixture);
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const main = page.locator('main');
    const title = name => main.getByRole('heading', {name, exact:true}).waitFor();
    const button = name => main.getByRole('button', {name, exact:typeof name === 'string'});
    const link = name => main.getByRole('link', {name, exact:true});
    const project = (tab = page) => new URLSearchParams(new URL(tab.url()).hash.split('?')[1]).get('project');
    const address = (route, id = project()) => new URL('#' + route + '?project=' + id, base).href;
    const stored = (tab, id) => tab.evaluate(async key => {
      await window.draftStore.idle();
      return window.draftStore.read(key);
    }, id);
    // The saved room's edits as the page reads them: v1 as stored, a RoomState v2 room through its read view (AD-102).
    const storedEdits = (tab, id) => tab.evaluate(async key => {
      await window.draftStore.idle();
      const edits = (await window.draftStore.read(key)).draft.edits;
      if (edits?.v !== 2) return edits;
      const {placementEdits} = await import('./fast-route/lib/placements-layout.js');
      return {...placementEdits(edits), v:2};
    }, id);
    const shot = async name => {
      if (screenshots && mobile) await page.screenshot({path:join(screenshots, name + '.png')});
    };
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    const card = main.locator('.pricing-card:visible');
    const tabs = main.getByRole('tablist', {name:'圖別'});
    const sheets = main.locator('.sheet-rows button');

    async function newPlan(brief, dimensions) {
      await page.goto(base.href);
      await main.getByRole('textbox', {name:'想設計什麼空間？', exact:true}).fill(brief);
      await button('送出').click();
      // A single room can go straight to 3D; a multi-room brief first opens the whole-home plan.
      await page.waitForFunction(() => /^#(space|generating|result|layout-preview)\?/.test(location.hash));
      // #80: the sentence goes straight to the 3D; given sizes are typed on the conditions page afterwards.
      if (dimensions && !page.url().includes('#space?')) {
        await page.waitForFunction(() => /^#(result|layout-preview)\?/.test(location.hash), null, {timeout:15000});
        await page.goto(address('space'));
        await main.getByLabel('長（公尺）').waitFor();
      }
      if (page.url().includes('#space?')) {
        if (dimensions) {
          await main.getByLabel('長（公尺）').fill(dimensions[0]);
          await main.getByLabel('寬（公尺）').fill(dimensions[1]);
        }
        await button('幫我設計成我的空間').click();
      }
      await page.waitForFunction(() => /^#(result|layout-preview)\?/.test(location.hash), null, {timeout:15000});
      if (page.url().includes('#layout-preview?')) await main.locator('a.plan-upgrade').click();
      else {
        await link('解鎖完整設計').click();
        await link('看方案').click();
      }
      await title('選一個方案');
    }

    async function upgrade({first = false} = {}) {
      await button('試玩進階').click();
      await page.waitForFunction(() => /^#(signup|checkout)\?/.test(location.hash));
      if (first) {
        await title('先建立帳號，再升級');
        await page.evaluate(() => {
          const write = IDBObjectStore.prototype.put;
          window.__restorePut = () => { IDBObjectStore.prototype.put = write; };
          IDBObjectStore.prototype.put = function (...args) {
            if (this.name === 'meta') throw new DOMException('full', 'QuotaExceededError');
            return write.apply(this, args);
          };
        });
        await button('用 LINE 繼續').click();
        await button('再試一次').waitFor();
        assert.match(await main.locator('.paid-step-status').innerText(), /作品還沒帶進帳號/);
        const rejected = await stored(page, project());
        assert.ok(rejected && !rejected.claimed);
        assert.doesNotMatch(await main.innerText(), /已登入/);
        assert.equal(await main.locator('.paid-step-choices button').count(), 1);
        await page.evaluate(() => window.__restorePut());
        await button('再試一次').click();
      } else if (new URL(page.url()).hash.startsWith('#signup?')) {
        await button('用 LINE 繼續').click();
      }
      await title('付款');
      const checkoutRequests = [];
      const collect = req => { if (req.method() !== 'GET' || new URL(req.url()).origin !== base.origin) checkoutRequests.push(req.url()); };
      page.on('request', collect);
      // C2 on a slow device (CI runs 3D in software): a 4 s stall while the editor is set up must not use up the
      // layer's three seconds before it is seen.
      if (first && !mobile) await page.evaluate(() => window.addEventListener('hashchange', () => {
        const start = performance.now();
        while (performance.now() - start < 4000) { /* stall */ }
      }, {once:true}));
      await button('開啟進階試玩，開始編輯').click();
      const layer = main.getByRole('dialog', {name:'已打開', exact:true});
      await layer.waitFor({timeout:8000}).catch(() => { throw new Error('「已打開」沒有出現（編輯頁準備較慢時）'); });
      const shownAt = Date.now();
      assert.equal(await layer.locator('.feature-list li').count(), 3);
      if (mobile && first) {
        const visual = await layer.locator('img').boundingBox();
        const panel = await layer.locator('.opened-layer-card').boundingBox();
        assert.ok(visual && panel && visual.y + visual.height <= panel.y);
        await shot('F10');
      }
      if (!first || mobile) await layer.getByRole('button', {name:'開始編輯'}).click();
      await layer.waitFor({state:'hidden', timeout:5000});
      if (first && !mobile) assert.ok(Date.now() - shownAt >= 2000, '「已打開」出現後約 3 秒才自動關閉（實際 ' + (Date.now() - shownAt) + ' ms）');
      page.off('request', collect);
      assert.deepEqual(checkoutRequests, [], '示意結帳不對外送出');
    }

    async function checkSheets(expected) {
      const typeLabels = await tabs.getByRole('button').allTextContents();
      assert.deepEqual(typeLabels, [...Object.entries(expected).map(([type, count]) => type + ' ' + count + ' 張'), '估價明細']);
      assert.equal(await sheets.count(), Object.values(expected).reduce((sum, count) => sum + count, 0));
      const initialImage = await main.locator('img.drawing').boundingBox();
      const progress = await main.locator('.review-stages').boundingBox();
      if (mobile) assert.ok(initialImage && progress && initialImage.y + initialImage.height < progress.y);
      for (let index = 0; index < await sheets.count(); index++) {
        const name = await sheets.nth(index).locator('b').textContent();
        await sheets.nth(index).click();
        const drawn = main.locator('img.drawing');
        assert.equal(await sheets.nth(index).getAttribute('aria-pressed'), 'true');
        assert.ok((await drawn.getAttribute('alt')).includes(name));
        const svg = decodeURIComponent((await drawn.getAttribute('src')).split(',')[1]);
        assert.ok(svg.includes(name));
        assert.doesNotMatch(svg, /A-0|覆核|定稿|交接包/);
      }
      assert.equal(await fits(), true);
    }

    async function handover(count, item) {
      await link('交給團隊做出來').click();
      await title('找人把它做出來');
      const id = project();
      if (mobile) {
        const summary = button(/整份資料預覽/);
        assert.match(await summary.innerText(), new RegExp('施工圖 ' + count + ' 張'));
        // v120 E7m: the finished room is the picture until the preview is opened.
        await main.locator('.handover-hero').waitFor();
        const previewBox = await summary.boundingBox(), firstTeam = await button(/^示意團隊 A/).boundingBox();
        assert.ok(previewBox && firstTeam && previewBox.y < firstTeam.y);
        if (item) await shot('F13');
        await summary.click();
        await main.locator('.handover-card .model[data-ready] canvas').waitFor({timeout:30000});
      }
      await main.getByText('施工圖 ' + count + ' 張（示意初稿）', {exact:true}).waitFor();
      if (item) {
        await main.getByRole('list', {name:'畫面上的試用商品'}).getByText(item.name + '・' + item.variant, {exact:true}).waitFor();
        const handoverUrl = page.url();
        const modelFetch = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/' + item.productId + '.glb') && r.ok());
        await page.reload();
        await modelFetch;
        if (mobile) await button(/整份資料預覽/).click();
        await main.locator('.handover-card .model[data-ready] canvas').waitFor({timeout:30000});
        await link('看本案成品').click();
        await main.locator('.focus-scene-stage[data-ready] canvas').waitFor({timeout:30000});
        assert.equal(project(), id);
        await page.goto(handoverUrl);
      }
      await button(/^示意團隊 A/).click();
      const sentRequests = [];
      const collect = req => { if (req.method() !== 'GET' || new URL(req.url()).origin !== base.origin) sentRequests.push(req.url()); };
      page.on('request', collect);
      await button('建立本機交接預覽').click();
      await title('交接預覽已建立');
      await main.getByText('名單、圖面摘要與報價只存在這台裝置。', {exact:true}).waitFor();
      const snapshot = (await stored(page, id)).draft.sentSnapshot;
      assert.equal(snapshot.drawingCount, count);
      assert.deepEqual(snapshot.teams, [0]);
      const sentUrl = page.url();
      const progress = main.locator('.scan-steps');
      assert.equal(await progress.locator('li').count(), 4);
      assert.match(await progress.locator('li').first().innerText(), new RegExp('示意團隊 A・第 ' + snapshot.layoutVersion + ' 版・施工圖 ' + count + ' 張'));
      await progress.getByText('依現場尺寸更新圖面').waitFor();
      if (item) await shot('F14');
      await link('看 LINE 通知長什麼樣').click();
      const noticeUrl = page.url();
      const notices = main.locator('.notice-list li');
      const inspectNotices = async list => {
        assert.equal(await list.count(), 3);
        assert.deepEqual(await list.locator('.notice-time small').allTextContents(), Array(3).fill('（示意）'));
        assert.match(await list.nth(0).innerText(), new RegExp('第 ' + snapshot.layoutVersion + ' 版・' + snapshot.room));
        assert.match(await list.nth(1).innerText(), new RegExp('可查看 ' + count + ' 張示意施工圖'));
        assert.doesNotMatch(await list.nth(1).innerText(), /還在檢查/);
        assert.match(await list.nth(2).innerText(), /示意團隊 A/);
      };
      await notices.last().waitFor();
      await inspectNotices(notices);
      if (item) await shot('LINE');
      page.off('request', collect);
      assert.deepEqual(sentRequests, [], '示意送出與 LINE 預覽沒有外送');
      const reopened = await context.newPage();
      await reopened.goto(sentUrl);
      await reopened.getByRole('heading', {name:'交接預覽已建立'}).waitFor();
      assert.equal(project(reopened), id);
      assert.deepEqual((await stored(reopened, id)).draft.sentSnapshot, snapshot);
      await reopened.goto(noticeUrl);
      const savedNotices = reopened.locator('.notice-list li');
      await savedNotices.last().waitFor();
      await inspectNotices(savedNotices);
      await reopened.close();
      assert.equal(await fits(), true);
    }

    await newPlan('客廳要安靜，白色和木頭', ['5.6','6.5']);
    if (mobile) {
      assert.equal(await card.count(), 1);
      await card.getByText('最多人選', {exact:true}).waitFor();
      await button('專業').click();
      await card.getByRole('button', {name:'試玩專業'}).waitFor();
      await button('進階').click();
    } else assert.equal(await card.count(), 3);
    // v120 E1: the advanced plan lists editing the layout across rooms as a paid feature.
    await main.locator('.pricing-card.featured').getByRole('listitem').filter({hasText:'多房格局精修'}).waitFor();
    await button('年繳・省 [N]%').click();
    await main.locator('.pricing-card.featured').getByText('NT$[ ]', {exact:true}).waitFor();
    await button('月繳').click();
    await main.locator('.pricing-card.featured').getByText('NT$[200–300]', {exact:true}).waitFor();
    assert.equal(await fits(), true);
    await shot('F9');
    await upgrade({first:true});
    await title('編輯客廳');
    await button('平面').click();
    const field = main.getByRole('textbox', {name:'讓 AI 試試', exact:true});
    const say = main.locator('.edit-form');
    const mic = say.getByRole('button', {name:'語音', exact:true});
    const submit = say.getByRole('button', {name:'送出', exact:true});
    if (mobile) {
      const toolbar = await main.getByRole('toolbar', {name:'編輯工具'}).boundingBox();
      const plan = await main.locator('.arrangement-stage').boundingBox();
      assert.ok(toolbar.y + toolbar.height <= plan.y);
      await field.scrollIntoViewIfNeeded();
      await shot('F11');
      await page.setViewportSize({width:320,height:720});
      const footer = await main.locator('.focus-flow-footer').evaluate(node => {
        const summary = node.querySelector('.quote-fold > summary');
        const range = document.createRange();
        range.selectNode(summary.firstChild);
        const bounds = element => {
          const {left,right,top,bottom} = element.getBoundingClientRect();
          return {left,right,top,bottom};
        };
        return {quote:bounds(summary), drawings:bounds(node.querySelector('a.primary')),
          lines:new Set([...range.getClientRects()].map(rect => rect.top)).size};
      });
      assert.equal(footer.lines, 1, '看報價要留在同一行');
      for (const box of [footer.quote, footer.drawings]) assert.ok(box.left >= 0 && box.right <= 320);
      assert.ok(footer.quote.bottom <= footer.drawings.top, '320 px 底部控制分兩列');
      await shot('F11-320');
      console.log('320 px footer:', JSON.stringify(footer));
      // With a piece selected, 好了 must stay tappable in short and landscape windows, where the
      // panel scrolls in a strip not much taller than the sticky 跳到 row.
      await main.locator('.arrangement-stage [data-piece="chair"]').tap();
      const done = main.getByRole('button', {name:'好了', exact:true});
      for (const [width, height] of [[320,568], [375,553], [375,640], [375,668], [390,668], [390,669], [375,740], [390,800],
        [568,320], [667,375], [740,360], [844,390], [390,844]]) {
        await page.setViewportSize({width, height});
        await done.click({trial:true, timeout:3000}).catch(() => {
          throw new Error(width + '×' + height + ' 選取家具後「好了」被擋住，點不到');
        });
        const actions = await main.locator('.focus-flow-footer>.quote-fold>summary,.focus-flow-footer>a.button')
          .evaluateAll(nodes => nodes.map(node => {
            const box = node.getBoundingClientRect();
            const center = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
            return box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth &&
              node.contains(center);
          }));
        assert.deepEqual(actions, [true, true], width + '×' + height + ' 選取家具後頁尾兩顆按鈕須完整可見可點');
      }
      await done.click();
      await done.waitFor({state:'detached'});
      // In landscape the scene strip scrolls. Selecting a piece redraws the page; the strip must stay where it was,
      // or the click that ends the tap lands on the tool now under the finger (上傳 opened #own).
      for (const [width, height] of [[568,320], [667,375], [720,375]]) {
        await page.setViewportSize({width, height});
        const chair = main.locator('.arrangement-stage [data-piece="chair"]');
        await chair.scrollIntoViewIfNeeded();
        const box = await chair.boundingBox();
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
        await done.waitFor({timeout:3000}).catch(() => {
          throw new Error(width + '×' + height + ' 橫向點單椅沒有選取，網址 ' + new URL(page.url()).hash.slice(0, 12));
        });
        assert.ok(new URL(page.url()).hash.startsWith('#edit?'), width + '×' + height + ' 點單椅後仍在編輯頁');
        await done.click();
        await done.waitFor({state:'detached'});
      }
      await page.setViewportSize(viewport);
    }
    await mic.click();
    await say.getByText(/請求麥克風權限/).waitFor();
    assert.equal(await page.evaluate(() => window.__speech.starts), 0, '說明先出現，麥克風等使用者開始');
    const start = say.getByRole('button', {name:'開始錄音'});
    await page.evaluate(() => { window.__speech.error = 'not-allowed'; });
    await start.click();
    await say.getByText(/未開放麥克風權限/).waitFor();
    await field.fill('保留手打');
    await page.evaluate(() => { window.__speech.error = null; });
    await start.click();
    assert.equal(await submit.isDisabled(), true);
    const stop = say.getByRole('button', {name:'停止錄音'});
    await stop.click();
    assert.equal(await field.inputValue(), '沙發往窗邊移 30 公分');
    assert.equal(await main.locator('.ai-preview').count(), 0, '收到逐字稿沒有自動送出');
    await say.getByRole('button', {name:'重錄'}).click();
    await page.evaluate(() => { window.__speech.result = '沙發往窗邊移 40 公分'; });
    await stop.click();
    assert.equal(await field.inputValue(), '沙發往窗邊移 40 公分');
    if (mobile) await shot('F11-逐字稿');
    await field.fill('沙發往窗邊移 50 公分');
    const sofa = main.locator('.arrangement-stage [data-piece="sofa"]');
    const before = Number(await sofa.getAttribute('data-z'));
    await submit.click();
    const confirm = main.locator('.ai-preview button.primary');
    await confirm.waitFor();
    assert.equal(Number(await sofa.getAttribute('data-z')), before, '預覽未改動家具');
    await confirm.click();
    await main.locator('.edited-rows').getByText('已移動配置').waitFor();
    await shot('F11-改動');
    assert.ok(Math.abs(before - Number(await sofa.getAttribute('data-z')) - 0.5) < 0.001);
    await button('復原：沙發').click();
    assert.equal(Number(await sofa.getAttribute('data-z')), before);
    await page.evaluate(() => { window.webkitSpeechRecognition = window.SpeechRecognition = undefined; });
    await mic.click();
    await say.getByText(/無法辨識語音/).waitFor();
    await field.fill('可以打字');
    assert.equal(await submit.isEnabled(), true);
    await mic.click();
    await page.evaluate(speechFixture);
    await mic.click();
    await start.click();
    await link('改好了，出施工平面圖').click();
    await title('客廳示意施工圖');
    assert.equal(await page.evaluate(() => window.__speech.aborts), 1, '離開編輯中斷辨識');
    await shot('F12');

    // Catalogue replacement is made in the real D1 and then read in the editor and handover.
    const id = project();
    await page.goto(address('materials'));
    await button(/^省一點：換成/).click();
    const item = (await storedEdits(page, id)).curatedItems.find(row => row.slotId === 'chair');
    assert.equal(item.productId, 'mock-chair-05');
    assert.equal(item.unitPriceTwd, 3900);
    await page.goto(address('edit'));
    await main.getByRole('group', {name:'編輯畫面'}).getByRole('button', {name:'3D', exact:true}).click();
    await page.waitForFunction(() => window.roomEditor3D?.catalog()?.some(item => item.productId === 'mock-chair-05'));
    // The catalogue lists the product before its model finishes loading; wait for the model itself.
    await page.waitForFunction(() => window.roomEditor3D.bounds('chair'), null, {timeout:30000});
    await link('改好了，出施工平面圖').click();
    await checkSheets({平面:3, 立面:4, 水電:3});
    await handover(10, item);
    console.log(viewport.width + ' F9–F14, H1 retry, speech transcript, 3/4/3 with catalogue model and same handover reopened: PASS');

    await newPlan('想設計一間辦公室');
    await upgrade();
    await link('改好了，出施工平面圖').click();
    await title('辦公室示意施工圖');
    await checkSheets({平面:3, 立面:1, 水電:2});
    await handover(6);
    console.log(viewport.width + ' single room, six sheets and same handover reopened: PASS');

    await newPlan('想設計辦公室與儲藏室');
    await upgrade();
    // Unsent text belongs to the room it was written in: switching rooms drops it, a redraw keeps it.
    {
      const heading = await main.getByRole('heading', {name:/^編輯(辦公室|儲藏室)$/}).textContent();
      const first = heading.replace('編輯', ''), other = first === '辦公室' ? '儲藏室' : '辦公室';
      const field = main.getByRole('textbox', {name:'讓 AI 試試', exact:true});
      const say = main.locator('.edit-form');
      await page.evaluate(() => { window.__speech.result = '加一盞立燈'; });
      await say.getByRole('button', {name:'語音', exact:true}).click();
      await say.getByRole('button', {name:'開始錄音'}).click();
      await say.getByRole('button', {name:'停止錄音'}).click();
      assert.equal(await field.inputValue(), '加一盞立燈');
      await main.getByLabel('換房間').selectOption({label:other});
      await title('編輯' + other);
      assert.equal(await field.inputValue(), '', '換房間後不帶著上一間未送出的逐字稿');
      await say.getByRole('button', {name:'送出', exact:true}).click();
      assert.equal(await main.locator('.ai-preview').count(), 0, '空白欄位送不出');
      assert.doesNotMatch(await main.locator('.edited-rows').innerText().catch(() => ''), /立燈/);
      await field.fill('加一盞立燈');
      const views = main.getByRole('group', {name:'編輯畫面'});
      await views.getByRole('button', {name:'3D', exact:true}).click();
      await views.getByRole('button', {name:'平面', exact:true}).click();
      assert.equal(await field.inputValue(), '加一盞立燈', '同一間重畫保留未送文字');
      await main.getByLabel('換房間').selectOption({label:first});
      await title('編輯' + first);
      assert.equal(await field.inputValue(), '', '回到原房間也不帶另一間的文字');
      await main.getByLabel('換房間').selectOption({label:other});
      await title('編輯' + other);
      assert.equal(await field.inputValue(), '');
    }
    await link('改好了，出施工平面圖').click();
    for (const room of ['辦公室','儲藏室']) {
      await main.getByLabel('換房間').selectOption({label:room});
      await title(room + '示意施工圖');
      await checkSheets({平面:3, 立面:1, 水電:2});
    }
    await handover(12);
    console.log(viewport.width + ' two rooms, six sheets each, 12-sheet handover and same record reopened: PASS');

    // The built-in whole-home example deliberately starts fresh on each visit.
    await page.goto(address('pricing', 'example'));
    await title('選一個方案');
    await upgrade();
    await link('改好了，出施工平面圖').click();
    await title('客廳示意施工圖');
    await checkSheets({平面:3, 立面:4, 水電:3});
    await link('交給團隊做出來').click();
    if (mobile) await button(/整份資料預覽/).click();
    await main.getByText('施工圖 10 張（示意初稿）', {exact:true}).waitFor();
    console.log(viewport.width + ' built-in whole-home example: ten actual sheets, 3/4/3 and ten in handover: PASS');
    assert.deepEqual(errors, [], '無未處理的頁面程式錯誤');
    await context.close();
  }
} finally {
  await browser.close();
}
