// End-to-end walk of the idea-first design flow:
//   free   入口 → 你的想像／收斂風格 → 你家的空間 → 生成 3D → 成品與初步報價
//   paid   方案與價格 → 模擬升級 → 編輯你的家 → 施工圖 → 團隊交接 → LINE 通知
//   add-ons entered from 這個家; dashboard (我的家) & free tool (免費小工具) also verified.
import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://127.0.0.1:5173/';
const shots = process.env.WIREFRAME_SCREENSHOTS;
const browser = await chromium.launch();
const failures = [];

for (const viewport of [{width:1440,height:900}, {width:390,height:844}]) {
  const {width} = viewport;
  const mobile = width < 600;
  const context = await browser.newContext({viewport, hasTouch:mobile, reducedMotion:'reduce'});
  context.setDefaultTimeout(8000);
  const page = await context.newPage();
  const touch = mobile ? await context.newCDPSession(page) : null;
  const drag = async (x, y, dx, dy) => {
    if (touch) {
      await touch.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x,y}]});
      for (const part of [.5,1]) {
        await touch.send('Input.dispatchTouchEvent', {type:'touchMove',touchPoints:[{x:x + dx * part,y:y + dy * part}]});
      }
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await touch.send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
    } else {
      await page.mouse.move(x,y);
      await page.mouse.down();
      await page.mouse.move(x + dx,y + dy,{steps:5});
      await page.mouse.up();
    }
  };
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });

  const main = page.locator('main');
  const title = (name, timeout = 5000) => main.getByRole('heading', {level:1, name, exact:typeof name === 'string'}).waitFor({timeout});
  const link = name => main.getByRole('link', {name, exact:typeof name === 'string'});
  const button = name => main.getByRole('button', {name, exact:typeof name === 'string'});
  const viewMode = name => main.getByRole('group', {name:'房間檢視'}).getByRole('button', {name, exact:true});
  const route = async () => new URL(page.url()).hash.slice(1).split('?')[0];
  const firstScreen = async name => {
    if (!mobile) return;
    const rect = await link(name).boundingBox();
    assert.ok(rect && rect.y >= 0 && rect.y + rect.height <= viewport.height, '下一步須在第一屏');
  };

  // The opening needs a look before it starts. The choice stays selected while this page stays open.
  const pickLook = async (name = '靜謐橡木') => {
    if (await button(name).getAttribute('aria-pressed') !== 'true') await button(name).click();
  };
  const begin = () => button('先畫一版').click();
  const toSpaceStep = () => link('放進我家的真實空間').click();
  const askTitle = () => title('你手上有這個空間的資料嗎？');
  // Step 2, "I have something", typing the sizes by hand.
  const toSizes = async () => {
    await toSpaceStep();
    await askTitle();
    await button('有，平面圖、照片或尺寸').click();
    await button('直接填尺寸').click();
  };
  // A new project taken to step 2 with only a look.
  const toSpaceQuestion = async (look = '靜謐橡木') => {
    await page.goto(base);
    await page.locator('#entry-title').waitFor();
    await main.getByRole('textbox', {name:'描述想設計的空間'}).fill('');
    await pickLook(look);
    await begin();
    await title('照你說的，先畫一版感覺', 12000);
    await toSpaceStep();
    await askTitle();
  };
  const noVoiceOrLookQuestion = async where => {
    assert.equal(await button('用語音輸入').count(), 0, where + '不提供語音');
    assert.equal(await main.getByRole('group', {name:'選一個喜歡的風格'}).count(), 0, where + '不再問風格');
    assert.doesNotMatch(await main.innerText(), /喜歡哪種|undefined/, where);
  };

  const snap = async name => {
    if (shots) await page.screenshot({path:shots + '/' + name + '-' + width + '.png', fullPage:true});
  };
  const settle = async name => {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, name + ' 有水平捲動 ' + overflow + 'px');
    if (mobile) {
      const small = await main.locator('button, a.button, a.addon-card, a.back-link').evaluateAll(nodes => nodes
        .filter(node => node.getClientRects().length)
        .map(node => ({text:node.textContent.trim().slice(0, 12), height:Math.round(node.getBoundingClientRect().height)}))
        .filter(node => node.height < 44));
      assert.equal(JSON.stringify(small), '[]', name + ' 有小於 44px 的觸控目標');
    }
    await snap(name);
  };
  const step = async (name, run) => {
    try {
      await run();
      await settle(name);
      console.log(width + ' px：' + name + ' 通過');
    } catch (error) {
      failures.push(width + ' px：' + name + '　' + error.message.split('\n').slice(0, 4).join(' | '));
      if (shots) await page.screenshot({path:shots + '/FAIL-' + name + '-' + width + '.png', fullPage:true}).catch(() => {});
    }
  };

  const upload = name => main.locator('.start-upload input[type=file]').setInputFiles({
    name, mimeType:name.endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream', buffer:Buffer.from('demo'),
  });
  const rowsChanged = () => main.locator('.edited-rows li').count();

  await step('01 入口', async () => {
    await page.goto(base);
    await page.locator('#entry-title').waitFor();
    await main.getByRole('navigation', {name:'首頁導覽'}).getByRole('link', {name:'我的家'}).waitFor();
    await main.getByRole('textbox', {name:'描述想設計的空間'}).waitFor();
    // Step 1 is only about the look: three cards, one optional sentence with the only voice button, no upload.
    assert.deepEqual(await main.getByRole('group', {name:'選一個喜歡的風格'}).getByRole('button').allTextContents(), ['靜謐橡木', '霧灰', '墨綠']);
    assert.equal(await button('用語音輸入').count(), 1);
    assert.equal(await main.locator('input[type=file]').count(), 0, '首頁不放上傳');
    assert.equal(await main.getByText('先看幾張圖', {exact:false}).count(), 0, '選風格只留一個入口');
    // Design NE_Entry: everything under the title starts on its left line.
    const lefts = await page.evaluate(() => ['#entry-title', '#entry-description', '.entry-styles', '.entry-form .idea-input-box', '.entry-start']
      .map(selector => Math.round(document.querySelector(selector).getBoundingClientRect().left)));
    assert.deepEqual(lefts, Array(lefts.length).fill(lefts[0]), '開頭各區塊須對齊同一條左邊線');
    const start = await button('先畫一版').boundingBox();
    assert.ok(start.y >= 0 && start.y + start.height <= viewport.height, '開始按鈕須在第一屏');
    await main.getByRole('textbox', {name:'描述想設計的空間'}).fill('只有一句話');
    await begin();
    await main.getByText('先選一個風格。').waitFor();
    assert.doesNotMatch(page.url(), /project=/, '沒選風格時不建立專案');
    await main.getByRole('textbox', {name:'描述想設計的空間'}).fill('');
  });

  await step('01b 看設計範例', async () => {
    await link('我的家').click();
    await link(/逛風格範本/).click();
    await title(/先逛幾個家/);
    await snap('page-browse');
    assert.deepEqual(await main.locator('.browse-card strong').allTextContents(), ['靜謐橡木', '霧灰', '暖光木質', '床頭木牆', '整面書牆']);
    for (const [index, sampleTitle] of ['客廳・靜謐橡木', '客廳・霧灰', '餐廳・暖光木質', '主臥・床頭木牆', '書房・整面書牆'].entries()) {
      await main.locator('.browse-card').nth(index).click();
      await title(sampleTitle);
      await main.getByText('範例的家 · 示意').waitFor();
      await page.goto(base + '#browse');
    }
    await link('‹ 回首頁').click();
    await page.locator('#entry-title').waitFor();
  });

  await step('01c 我的家總覽', async () => {
    await link('我的家').click();
    await title('歡迎回家');
    await snap('page-homes');
    const search = main.getByRole('textbox', {name:'搜尋專案或房間'});
    await search.pressSequentially('爸媽家');
    assert.equal(await search.inputValue(), '爸媽家');
    assert.equal(await search.evaluate(node => node === document.activeElement), true);
    assert.equal(await main.locator('.recent-homes .home-project').count(), 1);
    await search.fill('');
    await main.getByText('同一個家，三種看法').waitFor();
    assert.equal(await main.locator('.dash-view-tile img').count(), 3);
    const previewImages = main.locator('.home-project-visual img, .dash-view-tile img');
    assert.ok((await previewImages.evaluateAll(images => images.map(image =>
      getComputedStyle(image).objectFit))).every(fit => fit === 'contain'), '照片與圖面預覽應完整顯示');
    await main.getByText('你家用到的家具').waitFor();
    await link('＋ 新的家').click();
    await page.locator('#entry-title').waitFor();
  });

  await step('新版從想像、單間尺寸到全螢幕 3D', async () => {
    await page.locator('#entry-title').waitFor();
    assert.equal(await main.locator('.idea-rooms, .hero-rooms').count(), 0);
    assert.equal(await main.locator('.plan-stage').count(), 0);
    const mic = await button('用語音輸入').boundingBox();
    const prompt = main.getByRole('textbox', {name:'描述想設計的空間'});
    const entryField = await prompt.boundingBox();
    assert.equal(entryField.y, mic.y);
    assert.equal(entryField.height, mic.height);
    await prompt.fill('我想做安靜的辦公室，長4.6公尺、寬3.8公尺，桌子靠窗，另外也想做儲藏室。');
    await button('霧灰').click();
    assert.match(await main.locator('.hero-photo').getAttribute('src'), /fog/, '選風格後主視覺換成該風格');
    await button('靜謐橡木').click();
    assert.equal(await button('靜謐橡木').getAttribute('aria-pressed'), 'true');
    assert.equal(await button('霧灰').getAttribute('aria-pressed'), 'false');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await begin();
    await title('正在畫你說的空間');
    await title('照你說的，先畫一版感覺', 12000);
    await main.getByRole('heading', {name:'我聽到的'}).waitFor();
    await main.getByText('風格：靜謐橡木').waitFor();
    await noVoiceOrLookQuestion('風格草案');
    const visual = await main.locator('.impression .focus-flow-visual').boundingBox();
    const panel = await main.locator('.impression .focus-flow-panel').boundingBox();
    if (mobile) {
      assert.equal(visual.x, 12);
      assert.equal(visual.height, 300);
      assert.equal(panel.y, visual.y + visual.height + 12);
    } else {
      assert.equal(panel.width, 480);
    }
    const supplement = main.getByRole('textbox',{name:'補充你的想法'});
    assert.equal(await supplement.inputValue(), '');
    await supplement.fill('保留自然光');
    await button('送出補充想法').click();
    await main.locator('.focus-brief-message').getByText(/辦公室.*保留自然光/).waitFor();
    assert.equal(await route(), 'impression');
    assert.equal(await supplement.inputValue(), '');
    // Changing the look is the user's move, on the same cards; the draft never asks.
    await page.emulateMedia({reducedMotion:'reduce'});
    await link('換風格或改描述').click();
    await title('換個風格，或改一下描述');
    assert.equal(await button('靜謐橡木').getAttribute('aria-pressed'), 'true');
    assert.equal(await button('用語音輸入').count(), 0);
    await button('墨綠').click();
    await begin();
    await main.getByText('風格：墨綠').waitFor();
    await link('換風格或改描述').click();
    await button('靜謐橡木').click();
    await begin();
    await main.getByText('風格：靜謐橡木').waitFor();
    await page.emulateMedia({reducedMotion:'no-preference'});
    // Step 2: the sentence already gave sizes, so this user has something and types the rest.
    await toSpaceStep();
    await askTitle();
    await noVoiceOrLookQuestion('空間資料');
    assert.equal(await main.locator('input[type=file]').count(), 0, '回答前不顯示上傳');
    const handed = main.getByLabel('開頭帶來的資料');
    assert.match(await handed.innerText(), /風格\s*靜謐橡木/);
    assert.match(await handed.innerText(), /需求\s*我想做安靜的辦公室.*保留自然光/s);
    await button('有，平面圖、照片或尺寸').click();
    await main.getByText('選檔後會送至 AI 讀圖服務。').waitFor();
    await button('直接填尺寸').click();
    await title('辦公室有多大？');
    assert.equal(await main.locator('.plan-stage').count(), 0);
    await noVoiceOrLookQuestion('尺寸確認');
    assert.deepEqual(await main.getByRole('group', {name:'資料來源'}).getByRole('button').allTextContents(), ['拍照', '平面圖', '填尺寸']);
    assert.equal(await main.getByText('整戶', {exact:false}).count(), 0, '沒有圖面時不提整戶');
    const spaces = main.getByRole('group', {name:'本案空間'});
    assert.deepEqual((await spaces.getByRole('button').allTextContents()).slice(0, 2), ['辦公室', '儲藏室']);
    assert.equal(await main.getByLabel('長（公尺）').inputValue(), '4.6');
    assert.equal(await main.getByLabel('寬（公尺）').inputValue(), '3.8');
    await main.getByLabel('高度（公尺）').fill('2.65');
    await main.getByLabel('窗戶').selectOption('半窗');
    await button('畫出空間配置').click();
    await title('辦公室的平面配置');
    const confirmedPlan = await main.getByRole('img', {name:'辦公室平面配置・4600 × 3800 × 2650 mm'}).getAttribute('src');
    const planRooms = main.getByRole('group', {name:'本案平面'});
    await planRooms.getByRole('button', {name:/儲藏室/}).click();
    await title('儲藏室的平面配置');
    await planRooms.getByRole('button', {name:/辦公室/}).click();
    await title('辦公室的平面配置');
    if (mobile) {
      const figure = await main.locator('.focused-layout-drawing').boundingBox();
      const drawing = await main.locator('.focused-layout-drawing img').boundingBox();
      const phases = await main.locator('.focus-flow-header').boundingBox();
      const details = await main.locator('.focus-flow-panel').boundingBox();
      assert.ok(drawing.y >= figure.y && drawing.y + drawing.height <= figure.y + figure.height);
      assert.ok(phases.y + phases.height <= figure.y && figure.y + figure.height <= details.y, '平面圖須有獨立的版面空間');
    }
    assert.equal(await main.locator('canvas').count(), 0);
    assert.match(await link('看 3D').getAttribute('href'), /^#generating\?/);
    await link('看 3D').click();
    await title('正在把空間蓋出來');
    assert.equal(await main.locator('.progress-reveal').count(), 0, '首次準備 3D 只顯示平面');
    await title('辦公室・靜謐橡木', 12000);
    const canvas = main.locator('.focus-scene-stage[data-ready] canvas');
    await canvas.waitFor({timeout:30000});
    const orbitBounds = await canvas.boundingBox();
    assert.ok(orbitBounds.height >= (mobile ? 320 : 480), '3D 畫布高度須符合排版規格');
    if (mobile) {
      assert.equal(orbitBounds.width, width - 32);
      assert.equal(orbitBounds.x, 16);
    } else {
      assert.ok(orbitBounds.width <= 1200 && Math.abs(orbitBounds.width / orbitBounds.height - 16 / 9) < 0.01);
    }
    const before = await canvas.screenshot();
    const light = main.getByRole('slider',{name:'光影時間'});
    const estimate = main.locator('.focus-result-info');
    await estimate.locator('summary').first().click();
    await estimate.locator('summary').first().press('Escape');
    assert.equal(await estimate.evaluate(details => details.open), false);
    await estimate.locator('summary').first().click();
    await canvas.click({position:{x:100,y:24}});
    assert.equal(await estimate.evaluate(details => details.open), false);
    await light.fill('3');
    await button('室內燈光').click();
    assert.equal(await light.getAttribute('aria-valuetext'), '夜晚');
    assert.equal(await button('室內燈光').getAttribute('aria-pressed'), 'true');
    assert.notDeepEqual(await canvas.screenshot(), before);
    const header = main.locator('.focus-scene-header');
    const headerControls = header.locator('.focus-view-nav, .focus-modes button');
    const controlBounds = () => Promise.all([header, ...(Array.from({length:4}, (_, index) => headerControls.nth(index)))].map(node => node.boundingBox()));
    const orbitControls = await controlBounds();
    const roomHeading = header.getByRole('heading', {level:1});
    assert.ok((await roomHeading.boundingBox()).width > 44, '成果頁看得到目前的房名');
    await viewMode('走進去').click();
    await canvas.waitFor({timeout:30000});
    const walkLight = main.getByRole('slider',{name:'光影時間'});
    await walkLight.waitFor();
    assert.equal(await walkLight.getAttribute('aria-valuetext'), '夜晚');
    assert.equal(await button('室內燈光').getAttribute('aria-pressed'), 'true');
    assert.equal(await link('解鎖完整設計').count(), 0);
    assert.equal(await main.locator('.focus-result-info').count(), 0);
    await main.getByText('視點 160 公分').waitFor();
    assert.equal(await main.locator('.focus-time button').count(), 1);
    assert.deepEqual(await controlBounds(), orbitControls, '環繞與走進去共用相同頁首位置');
    assert.equal((await header.boundingBox()).height, mobile ? 48 : 52);
    assert.equal((await button('離開').boundingBox()).height, mobile ? 44 : 52);
    if (mobile) assert.equal((await button('離開').boundingBox()).width, 44);
    const sceneBounds = await canvas.boundingBox();
    assert.equal(sceneBounds.x, mobile ? 0 : 16);
    assert.equal(sceneBounds.width, viewport.width - (mobile ? 0 : 32));
    assert.equal((await main.getByRole('img',{name:'第一人稱位置平面圖'}).locator('..').boundingBox()).width, mobile ? 112 : 200);
    assert.equal((await main.getByRole('group',{name:'光影'}).boundingBox()).height, mobile ? 48 : 56);
    const target = await main.locator('.focus-walk-target').boundingBox();
    assert.equal(target.width, mobile ? 18 : 20);
    assert.equal(await header.locator('.focus-modes button svg').count(), 3);
    for (const name of ['環繞','平面','走進去']) {
      const tab = await viewMode(name).boundingBox();
      assert.ok(tab.x >= 0 && tab.x + tab.width <= width, name + ' 須完整顯示');
    }
    assert.doesNotMatch(await main.locator('.focus-time').innerText(), /false|undefined/);
    const walkStart = await canvas.screenshot();
    const viewer = main.locator('[data-viewpoint]');
    const startPosition = await viewer.getAttribute('transform');
    const stick = button('移動搖桿');
    if (mobile) {
      const box = await stick.boundingBox();
      assert.equal(box.width, 88);
      assert.equal(box.height, 88);
      await drag(box.x + 44, box.y + 44, 0, -28);
    } else {
      await stick.waitFor({state:'hidden'});
      await viewMode('走進去').press('w');
    }
    assert.notEqual(await viewer.getAttribute('transform'), startPosition);
    assert.notDeepEqual(await canvas.screenshot(), walkStart);
    await walkLight.fill('0');
    assert.equal(await walkLight.getAttribute('aria-valuetext'), '早上');
    await main.locator('.focus-walk-help').waitFor({state:'hidden',timeout:5000});
    await button('離開').click();
    if (mobile) {
      const orbitHeader = await header.boundingBox();
      const views = await header.locator('.focus-modes').boundingBox();
      assert.equal(orbitHeader.height, 48, '多空間的環繞頁首維持單列');
      assert.ok(views.x + views.width <= width, '三個檢視鍵都在畫面內');
    }
    await viewMode('平面').click();
    assert.deepEqual(await controlBounds(), orbitControls, '切到平面時頁首與視角按鈕留在同一位置');
    if (mobile) {
      const headingBox = await roomHeading.boundingBox();
      const planBox = await main.locator('.focus-scene-stage').boundingBox();
      assert.ok(headingBox.y + headingBox.height <= planBox.y, '房名要留在平面圖上方');
    }
    await main.locator('.focus-result-info > summary').click();
    await main.getByText('查看示意報價明細').click();
    await main.getByText(/書桌、布面工作椅/).waitFor();
    assert.equal(await main.getByText(/床架|床頭燈|地毯/).count(), 0);
    await main.locator('.focus-result-info > summary').click();
    const plan = main.getByRole('img', {name:'辦公室平面配置・4600 × 3800 × 2650 mm'});
    await plan.waitFor();
    assert.equal(await plan.getAttribute('src'), confirmedPlan);
    if (mobile) {
      const footer = await main.locator('.focus-scene-footer').boundingBox();
      const designInfo = await main.locator('.focus-result-info > summary').boundingBox();
      const unlock = await link('解鎖完整設計').boundingBox();
      assert.ok(designInfo.width >= 130 && designInfo.height <= 52);
      assert.equal(designInfo.y, unlock.y);
      assert.ok(unlock.x + unlock.width <= footer.x + footer.width);
    }
    const roomMenu = header.locator('.focus-rooms > summary');
    assert.equal(await roomMenu.textContent(), '切換空間');
    await roomMenu.click();
    await button('儲藏室').click();
    await title('儲藏室・靜謐橡木');
    await main.getByRole('img', {name:/儲藏室平面配置/}).waitFor();
    await link('‹ 平面配置').click();
    await link('修改空間條件').click();
    await button('＋ 加一個空間').click();
    await main.getByLabel('空間名稱').fill('瑜伽教室');
    await button('畫出空間配置').click();
    await title('瑜伽教室的平面配置');
    await main.getByRole('img', {name:/瑜伽教室平面配置/}).waitFor();
    await page.emulateMedia({reducedMotion:'reduce'});
  });

  await step('臥室解鎖後可以移床並查看完整設計', async () => {
    await page.goto(base);
    await main.getByRole('textbox',{name:'描述想設計的空間'}).fill('房間與辦公室');
    await pickLook();
    await button('先畫一版').click();
    await main.getByText('毛胚屋・設計前',{exact:true}).waitFor();
    await toSizes();
    await button('畫出空間配置').click();
    const planImage = main.locator('.focused-layout-drawing img');
    const original = await planImage.getAttribute('src');
    await link('看完整設計方案').click();
    await link('看方案').click();
    await button('試玩進階').click();
    await link('開始編輯').click();
    await title('編輯房間');
    const picker = main.getByLabel('換房間');
    const bedroom = await picker.inputValue();
    await picker.selectOption({label:'辦公室'});
    await title('編輯辦公室');
    await picker.selectOption(bedroom);
    await title('編輯房間');
    const bed = button('移動床');
    const originalX = await bed.getAttribute('data-x');
    const originalZ = Number(await bed.getAttribute('data-z'));
    await bed.press('ArrowRight');
    assert.notEqual(await bed.getAttribute('data-x'), originalX);
    await bed.press('ArrowDown');
    await bed.press('ArrowDown');
    assert.ok(Number(await bed.getAttribute('data-z')) - originalZ > 0.09);
    await link('查看平面').click();
    const updated = await planImage.getAttribute('src');
    assert.notEqual(updated, original);
    await link('查看示意施工圖').click();
    await title('房間示意施工圖');
    const drawingPicker = main.getByLabel('換房間');
    await drawingPicker.selectOption({label:'辦公室'});
    await title('辦公室示意施工圖');
    await button('立面 1 張').click();
    assert.doesNotMatch(await main.locator('.sheet-rows').innerText(), /主臥|玄關|電視牆/);
    await drawingPicker.selectOption(bedroom);
    await title('房間示意施工圖');
    await link('交給團隊做出來').click();
    if (mobile) await button(/交接包預覽/).click();
    assert.match(await main.locator('.handover-grid').innerText(), /2 個空間/);
    assert.equal(await main.getByRole('img', {name:'辦公室平面配置',exact:true}).count(), 1);
    assert.equal(await main.getByText('客衛',{exact:true}).count(), 0);
    const enlarge = button('放大平面配置');
    await enlarge.click();
    const enlargedPlans = main.getByRole('dialog', {name:'平面配置'});
    await enlargedPlans.getByRole('img', {name:'辦公室平面配置',exact:true}).waitFor();
    assert.equal(await enlargedPlans.getByRole('img').count(), 2);
    await page.keyboard.press('Escape');
    await enlargedPlans.waitFor({state:'hidden'});
    assert.ok(await enlarge.evaluate(node => node === document.activeElement));
    await button('放大風格參考照').click();
    const enlargedPhoto = main.getByRole('dialog', {name:'風格參考照'});
    await enlargedPhoto.getByRole('img', {name:'風格參考照',exact:true}).waitFor();
    await enlargedPhoto.getByRole('button', {name:'關閉預覽'}).click();
    await page.goBack();
    await link('回編輯').click();
    assert.notEqual(await bed.getAttribute('data-x'), originalX);
    await link('看更新後的 3D').click();
    await title('房間・靜謐橡木');
    assert.equal(await route(), 'result');
    assert.equal(await viewMode('環繞').getAttribute('aria-pressed'), 'true');
    await viewMode('平面').click();
    assert.equal(await main.locator('.focus-scene-plan').getAttribute('src'), updated);
    await link('‹ 平面配置').click();
    await link('看 3D').click();
    assert.equal(await viewMode('環繞').getAttribute('aria-pressed'), 'true');
    await viewMode('平面').click();
    await link('‹ 平面配置').click();
    await main.getByRole('group',{name:'本案平面'}).getByRole('button',{name:/辦公室/}).click();
    await link('編輯空間').click();
    const desk = button('移動書桌');
    const originalDesk = Number(await desk.getAttribute('data-x'));
    await desk.press('ArrowRight');
    await desk.press('ArrowRight');
    assert.ok(Number(await desk.getAttribute('data-x')) - originalDesk > 0.09);
  });

  await step('自建案的加值、空間清單和通知保留原案房間', async () => {
    await page.goto(base);
    await main.getByRole('textbox',{name:'描述想設計的空間'}).fill('想設計辦公室與儲藏室');
    await pickLook();
    await button('先畫一版').click();
    await toSizes();
    await button('畫出空間配置').click();
    await link('看完整設計方案').click();
    await link('看方案').click();
    await button('試玩進階').click();
    assert.equal(await link('查看示意施工圖').count(), 0, '試玩完成頁只留開始編輯這條路');
    assert.equal(await main.locator('.feature-list a').count(), 0, '已開啟的項目是說明，不是第二組入口');
    await link('開始編輯').click();
    await main.getByRole('navigation', {name:'加值功能'}).getByRole('link', {name:/^施工圖 \d+ 張$/}).click();
    await main.getByLabel('換房間').selectOption({label:'辦公室'});
    await link(/消防與裝修法規/).click();
    await link('回這個家').click();
    await title('你家・辦公室');
    await link(/^家具與材質/).click();
    await title('辦公室用到的');
    assert.match(await main.locator('.scoped-materials-list').innerText(), /書桌/);
    assert.doesNotMatch(await main.innerText(), /次臥|三房兩廳/);
    await link('看本案空間清單').click();
    await title('本案空間清單');
    assert.deepEqual(await main.locator('.whole-room-row b').allTextContents(), ['辦公室', '儲藏室']);
    await button(/^儲藏室/).click();
    await main.getByRole('img', {name:'儲藏室平面配置', exact:true}).waitFor();
    await link('回家具與材質').click();
    await title('儲藏室用到的');
    await main.getByText('這個空間的家具、材料與估價待補。', {exact:true}).waitFor();
    assert.equal(await main.locator('.product-spotlight').count(), 0);
    await link('‹ 回這個家').click();
    await link(/^毛胚到完成/).click();
    await main.getByText('儲藏室目前沒有施工階段參考照。', {exact:true}).waitFor();
    await main.getByLabel('換房間').selectOption({label:'辦公室'});
    await main.getByText(/辦公室・施工階段示意/).waitFor();
    await link('‹ 回這個家').click();
    await link(/^生活測驗/).click();
    await main.getByRole('img', {name:'辦公室平面配置',exact:true}).waitFor();
    assert.equal(await main.locator('.plan-room').count(), 0);
    for (const label of ['下一關：怎麼煮','下一關：怎麼收','下一關：怎麼睡','下一關：誰會來']) {
      await main.locator('.quiz-radio-btn').first().click();
      await button(label).click();
    }
    await main.locator('.quiz-radio-btn').first().click();
    await link('看測驗結果').click();
    await main.getByRole('img', {name:'辦公室平面配置',exact:true}).waitFor();
    const project = new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('project');
    await page.goto(base + '#notices?project=' + project);
    await title('LINE 通知長這樣');
    assert.equal(await page.locator('body > .site-header').isVisible(), false);
    const notes = main.locator('.notice-list');
    assert.match(await notes.innerText(), /辦公室・靜謐橡木/);
    assert.doesNotMatch(await notes.innerText(), /客廳|次臥/);
    await notes.getByRole('link', {name:'去選團隊',exact:true}).click();
    await button(/^示意團隊 A/).click();
    await button('送出交接包，約現場丈量').click();
    await link('看 LINE 通知長什麼樣').click();
    assert.match(await notes.innerText(), /辦公室・靜謐橡木/);
    await main.getByRole('link',{name:'回這個家',exact:true}).last().click();
    await title('你家・辦公室');
  });

  await step('單間報價在 3D 與施工圖一致', async () => {
    await page.goto(base);
    await main.getByRole('textbox',{name:'描述想設計的空間'}).fill('想設計主臥，雙人床和衣櫃');
    await pickLook();
    await button('先畫一版').click();
    await toSizes();
    await main.getByLabel('長（公尺）').fill('5.4');
    await main.getByLabel('寬（公尺）').fill('4.6');
    await main.getByLabel('窗戶').selectOption('半窗');
    await button('畫出空間配置').click();
    await link('看 3D').click();
    const quote = main.locator('.focus-result-info summary strong');
    await quote.waitFor();
    const expected = await quote.textContent();
    assert.equal(expected, '25–47 萬');
    await viewMode('平面').click();
    await link('‹ 平面配置').click();
    await link('看完整設計方案').click();
    await link('看方案').click();
    await button('試玩進階').click();
    assert.equal(await link('查看示意施工圖').count(), 0, '試玩完成頁只留開始編輯這條路');
    assert.equal(await main.locator('.feature-list a').count(), 0, '已開啟的項目是說明，不是第二組入口');
    await link('開始編輯').click();
    await main.getByRole('navigation', {name:'加值功能'}).getByRole('link', {name:/^施工圖 \d+ 張$/}).click();
    await title('主臥示意施工圖');
    const billedRoom = main.locator('.drawing-controls li').filter({hasText:'主臥初步報價'});
    assert.equal(await billedRoom.locator('strong').textContent(), expected);
    assert.equal(await main.getByText('整戶初步報價（示意）',{exact:true}).count(), 0);
    await button('估價明細').click();
    await main.getByRole('heading',{name:'主臥估價明細（示意）'}).waitFor();
    assert.equal(await main.locator('.whole-total-box strong').textContent(), expected);
    assert.doesNotMatch(await main.locator('.cad-sheet-wrap').innerText(), /整戶|餐廳|廚房|衛浴/);
    await link('回編輯').click();
    await link('看更新後的 3D').click();
    assert.equal(await quote.textContent(), expected);
  });

  await step('客廳換家具前後，編輯、3D 和施工圖報價一致', async () => {
    await page.goto(base);
    await main.getByRole('textbox',{name:'描述想設計的空間'}).fill(mobile ? '客廳和主臥，橡木與米白' : '想設計客廳，白色與木頭');
    await pickLook();
    await button('先畫一版').click();
    await toSizes();
    if (!mobile) {
      await main.getByLabel('長（公尺）').fill('7.2');
      await main.getByLabel('寬（公尺）').fill('4.1');
      await main.getByLabel('窗戶').selectOption('無窗');
    }
    await button('畫出空間配置').click();
    await link('看 3D').click();
    const resultQuote = main.locator('.focus-result-info summary strong');
    const original = await resultQuote.textContent();
    assert.equal(original, mobile ? '26–46 萬' : '24–44 萬');
    if (!mobile) {
      const resultInfo = main.locator('.focus-result-info');
      await resultInfo.locator(':scope > summary').click();
      await main.getByText('查看示意報價明細').click();
      assert.doesNotMatch(await resultInfo.locator('.cost-breakdown').innerText(), /窗下|窗簾/);
      await resultInfo.locator(':scope > summary').click();
    }
    await link('解鎖完整設計').click();
    await title('喜歡的話，把它變成你的');
    await main.getByText(/示意施工圖 .* 張，還鎖著/).waitFor();
    await link('看方案').click();
    await button('試玩進階').click();
    assert.equal(await main.locator('.feature-list li').count(), 3);
    await link('開始編輯').click();
    if (mobile) await firstScreen('改好了，出施工圖');
    const editQuote = main.locator('.edit-stage .stage-quote strong');
    assert.equal(await editQuote.textContent(), original);
    await button('換材質').click();
    await button(/^墨綠絨布/).click();
    const updated = await editQuote.textContent();
    assert.equal(updated, mobile ? '27–47 萬' : '25–45 萬');
    await link('改好了，出施工圖').click();
    const row = main.locator('.drawing-controls li').filter({hasText:'客廳初步報價'});
    assert.equal(await row.locator('strong').textContent(), updated);
    await link('回編輯').click();
    await link('看更新後的 3D').click();
    assert.equal(await resultQuote.textContent(), updated);
  });

  await step('依整戶上傳結果列房間，失敗保留原案', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    await toSpaceQuestion();
    await button('有，平面圖、照片或尺寸').click();
    const pdf = {name:'我家的平面圖.pdf',mimeType:'application/pdf',buffer:Buffer.from('example-pdf')};
    await page.route('**/api/read-plan', async route => {
      assert.equal(route.request().postDataJSON().media, 'application/pdf');
      await route.fulfill({json:{rooms:[
        {name:'客廳',len:'5.2',wid:'4.4'},
        {name:'廚房',len:'3.2',wid:'2.8',unsure:true},
      ]}});
    },{times:1});
    await main.getByLabel('上傳平面圖或現場照片').setInputFiles(pdf);
    // A drawing with several rooms: nothing is chosen for the user.
    await main.getByText('讀到 2 個空間，這次要設計哪幾間？').waitFor();
    const read = main.getByRole('group', {name:'讀到的空間'});
    assert.deepEqual(await read.getByRole('button').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-pressed'))), ['false', 'false']);
    assert.equal(await button('先選至少一間').isDisabled(), true);
    await button('全選').click();
    await button('用這 2 間繼續').click();
    await title('客廳有多大？');
    await main.getByText('換一張平面圖？',{exact:true}).waitFor();
    assert.equal(await main.locator('.whole-plan-source').getAttribute('open'), '', '已有圖面時直接展開重讀');
    assert.doesNotMatch(await main.locator('.whole-plan-source').innerText(), /false|undefined/);
    const file = main.getByLabel('選擇要重讀的平面圖');
    await page.route('**/api/read-plan', route => route.fulfill({json:{error:'notplan'}}), {times:1});
    await file.setInputFiles(pdf);
    await button('重新讀取平面圖').click();
    await main.getByRole('alert').filter({hasText:'原本輸入的空間仍在'}).waitFor();
    await button('畫出空間配置').click();
    await title('整戶的平面配置');
    await main.getByText(/2 間・約/).waitFor();
    await main.getByRole('button', {name:/廚房 3.2 × 2.8/}).click();
    await main.getByText('查看廚房平面',{exact:true}).click();
    await main.getByRole('img',{name:/廚房平面配置/}).last().waitFor();
    await link('看各空間 3D').click();
    await title('廚房・靜謐橡木');
  });

  await step('01d 既有範例的風格與資料流程', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.goto(base + '#idea?project=floorplan');
    await title('你心中的家，長什麼樣？');
    await button('主臥').click();
    assert.equal(await button('主臥').getAttribute('aria-pressed'), 'true');
    await button('客廳').click();
    await main.getByRole('textbox', {name:'說說你想要的家'}).fill('米白橡木，客廳要很安靜');
    await link(/沒什麼想法？看幾張參考/).click();
    await title(mobile ? '喜歡這個嗎？' : '喜歡哪幾張？');
    await snap('page-refine');
    const firstPhoto = await main.locator('.reference-card img').first().getAttribute('src');
    if (mobile) {
      const card = await main.locator('.reference-stack').boundingBox();
      await drag(card.x + 35, card.y + 60, 95, 0);
      assert.notEqual(await main.locator('.reference-card img').first().getAttribute('src'), firstPhoto);
      await button('不喜歡').click();
    } else {
      await button('喜歡 淺木與米白').click();
      assert.equal(await button('喜歡 淺木與米白').getAttribute('aria-pressed'), 'true');
    }
    await main.getByText('最接近：靜謐橡木').waitFor();
    await button('換一組').click();
    await main.getByText('第 2 輪／3').waitFor();
    await button('換一組').click();
    await main.getByText('第 3 輪／3').waitFor();
    await link('就是這個感覺，下一步').click();
    await title('你家的空間');
    await main.getByText('米白橡木，客廳要很安靜').waitFor();
  });

  await step('02 解析中＋問屋型', async () => {
    await upload('建商平面圖.pdf');
    await title('準備範例空間條件');
    assert.equal(await route(), 'scanning');
    await main.getByText('已選平面圖：建商平面圖.pdf').waitFor();
    assert.equal(await main.locator('.scan-step[data-state="已完成"]').count(), 5);
    await main.getByText('只影響報價怎麼算，不答也能繼續。').waitFor();
    await button(/^中古屋/).click();
    assert.equal(await button(/^中古屋/).getAttribute('aria-pressed'), 'true');
  });

  await step('03 空間條件（讀圖）與拍照引導', async () => {
    await link('確認範例空間').click();
    await title('確認範例空間條件');
    await firstScreen('看 3D 與初步報價');
    await main.getByText('範例平面・8 個空間・約 32.5 坪').waitFor();
    await main.getByText('空間條件 72%').waitFor();
    assert.equal(await main.locator('.plan-float-pin').count(), 4, '平面圖須有 4 個狀態標記');
    await button('待補 2').click();
    assert.equal(await main.locator('.detail-rows li').count(), 2);
    await button('全部 6').click();
    assert.equal(await main.locator('.detail-rows li').count(), 6);
    await link('＋ 再拍幾張').click();
    await main.locator('.camera-shell').waitFor();
    await main.locator('.camera-shutter').click();
    await main.locator('.camera-shutter').click();
    await main.getByText('手機往上抬一點，把天花板和樑拍進來。').waitFor();
    await link('拍完了').click();
    await title('準備範例空間條件');
    await link('確認範例空間').click();
    await title('確認範例空間條件');
    await main.getByText(/補充照片（僅記錄檔名）/).waitFor();
    await main.locator('details.cost-details summary').click();
    await main.getByText('目前來源：平面圖（建商平面圖.pdf）').waitFor();
  });

  await step('04 推薦風格', async () => {
    const id = new URL(page.url()).hash.split('project=')[1];
    await page.goto(base + '#style?project=' + id);
    await title('我先推薦三個方向');
    const options = main.getByRole('group', {name:'風格方向'}).locator('button strong');
    assert.deepEqual(await options.allTextContents(), ['A 靜謐橡木', 'B 霧灰', 'C 墨綠']);
    await button(/^B 霧灰/).click();
    await link('用 B 預覽成品與報價').waitFor();
    await button(/^C 墨綠/).click();
    await link('用 C 預覽成品與報價').waitFor();
    await button(/^A 靜謐橡木/).click();
    await link('用 A 預覽成品與報價').waitFor();
    await firstScreen('用 A 預覽成品與報價');
  });

  await step('04b 一句話微調', async () => {
    await link('都不像').click();
    await title('都不像？說一句話，或丟幾張你喜歡的圖。');
    await button('淺色地板').click();
    assert.equal(await button('淺色地板').getAttribute('aria-pressed'), 'true');
    await link('看成品與示意報價').waitFor();
    await link('回到三個推薦').click();
    await title('我先推薦三個方向');
  });

  await step('05 生成 3D', async () => {
    await page.emulateMedia({reducedMotion:'no-preference'});
    const id = new URL(page.url()).hash.split('project=')[1];
    await page.goto(base + '#read?project=' + id);
    await link('看 3D 與初步報價').click();
    await title('正在準備範例預覽');
    await title('範例預覽已準備好');
    assert.equal(await route(), 'generating');
    assert.equal(await main.locator('.gen-pop').count(), 3, '生成頁須有 3 張浮動驗證卡');
    assert.equal(await main.locator('.scan-step[data-state="已完成"]').count(), 4);
    const fill = main.locator('.anim-bar span');
    assert.equal(await main.getByRole('progressbar').getAttribute('aria-valuenow'), '100');
    await main.locator('.gen-after').evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)));
    assert.equal(await fill.evaluate(node => node.getAnimations().some(animation => animation.effect.getTiming().iterations === Infinity)), false);
    assert.equal(await main.locator('.gen-after').evaluate(node => getComputedStyle(node).clipPath), 'inset(0px)');
    await main.locator('.gen-beam').waitFor({state:'hidden'});
    await page.emulateMedia({reducedMotion:'reduce'});
  });

  await step('06 你家的樣子＋報價', async () => {
    await link('看成品與報價').click();
    await title('客廳・靜謐橡木');
    const quote = await main.locator('.price').first().textContent();
    assert.match(quote, /^\d+–\d+ 萬$/);
    assert.notEqual(quote, '26–48 萬', '中古屋的報價要含基礎工程');
    await button('平面').click();
    await main.locator('.room-preview img.reference-plan').waitFor();
    await button('實景').click();
    await button('剖面').click();
    await main.getByRole('img', {name:/窗牆剖面/}).waitFor();
    await button('3D').click();
    await main.locator('.reference-stage canvas').waitFor({timeout:30000});
    if (mobile) {
      const tabs = await main.locator('.view-modes').boundingBox();
      const dimensions = await main.locator('.reference-meta').boundingBox();
      assert.ok(tabs.y >= dimensions.y + dimensions.height, '手機 3D 選單不能遮住尺寸');
    }
    const roomPicker = main.getByRole('combobox', {name:'換房間'});
    await roomPicker.selectOption('2');
    await title('廚房・靜謐橡木');
    await roomPicker.selectOption('0');
    await title('客廳・靜謐橡木');
    await link(/消防法規/).waitFor();
    await link(/建築法規/).waitFor();
    await link(/風水/).waitFor();
    await link('訂閱，解鎖完整設計').waitFor();
    await main.locator('details.cost-details summary').click();
    await firstScreen('進到這個家');
    await firstScreen('訂閱，解鎖完整設計');
    await link(/消防法規/).click();
    await title('選一個方案');
    await main.getByRole('link', {name:'關閉方案與價格'}).click();
    await title('客廳・靜謐橡木');
  });

  await step('07 這個家（未解鎖）', async () => {
    await link('進到這個家').click();
    await title('你家・客廳');
    const photoFit = await main.locator('.hub-stage [data-view="實景"] .media > img').evaluate(async image => {
      await image.decode();
      const rect = image.getBoundingClientRect();
      const frame = image.parentElement.getBoundingClientRect();
      return {loaded:image.naturalWidth > 0, fit:getComputedStyle(image).objectFit, height:rect.height, frame:frame.height};
    });
    assert.equal(photoFit.loaded, true);
    assert.equal(photoFit.fit, 'contain');
    assert.equal(photoFit.height, photoFit.frame);
    await firstScreen('升級進階');
    const cards = main.locator('.addon-card');
    assert.deepEqual((await cards.locator('strong').allTextContents()), ['家具與材質', '毛胚到完成', '法規細評', '風水評估', '生活測驗', '升級進階']);
    const targets = await cards.evaluateAll(nodes => nodes.map(node => new URL(node.href).hash.slice(1).split('?')[0]));
    assert.deepEqual(targets, ['materials', 'compare', 'unlock', 'unlock', 'unlock', 'unlock']);
    if (!mobile) assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 2), '桌機「這個家」須完全一屏看完');
  });

  await step('加值 家具與材質', async () => {
    await link(/^家具與材質/).click();
    await title('單椅的規格示例');
    await snap('page-materials');
    const before = await main.locator('.price').first().textContent();
    const chair = await main.locator('.spot-meta b').textContent();
    const baselineQuote = before.match(/\d+/g).map(Number);
    await button(/^省一點/).click();
    assert.deepEqual((await main.locator('.price').first().textContent()).match(/\d+/g).map(Number), baselineQuote.map(value => value - 1));
    await button(/^好一點/).click();
    assert.deepEqual((await main.locator('.price').first().textContent()).match(/\d+/g).map(Number), baselineQuote.map(value => value + 2));
    assert.equal(await main.locator('.spot-meta b').textContent(), chair, '切換預算不得更換單椅顏色');
    await button(/^現在這款/).click();
    await button('收藏這件家具').click();
    assert.equal(await button('收藏這件家具').getAttribute('aria-pressed'), 'true');
    await page.goto(base + '#homes?section=favorites');
    await main.locator('#dash-favorites').getByText(chair, {exact:true}).waitFor();
    await page.goBack();
    await title('單椅的規格示例');
    await link('‹ 回這個家').click();
    await title('你家・客廳');
  });

  await step('加值 毛胚到完成', async () => {
    await link(/^毛胚到完成/).click();
    await title('從毛胚到完成');
    await main.locator('.compare-handle').waitFor();
    await snap('page-compare');
    await button(/^2.*地坪與牆面/).click();
    assert.equal(await button(/^2.*地坪與牆面/).getAttribute('aria-pressed'), 'true');
    await button(/^5.*燈光/).click();
    const downloadPromise = page.waitForEvent('download');
    await button('存成對比圖').click();
    const download = await downloadPromise;
    const png = await readFile(await download.path());
    assert.ok(png.readUInt32BE(16) >= 1264, '匯出須保留原始像素寬度');
    const comparison = await main.locator('.compare-stage').boundingBox();
    assert.ok(Math.abs(png.readUInt32BE(16) / png.readUInt32BE(20) - comparison.width / comparison.height) < 0.01);
    await link('回這個家').click();
    await title('你家・客廳');
  });

  await step('各房間五個施工階段與比較拖曳', async () => {
    const roomNames = ['客廳', '餐廳', '廚房', '客衛', '主臥', '主衛', '次臥 1', '次臥 2'];
    for (const room of roomNames) {
      await main.getByRole('group', {name:'房間', exact:true}).getByRole('button', {name:room, exact:true}).click();
      await link(/^毛胚到完成/).click();
      const slider = main.getByRole('slider', {name:'毛胚與完成比較拉桿'});
      const frame = main.locator('.compare-stage');
      const stageButtons = main.getByRole('group', {name:'施工階段'}).getByRole('button');
      const roomImages = new Set();
      for (const [index, stageButton] of (await stageButtons.all()).entries()) {
        await stageButton.click();
        assert.equal(await stageButton.getAttribute('aria-pressed'), 'true');
        assert.equal(await stageButton.evaluate(node => node === document.activeElement), true, '切換階段應保留按鈕焦點');
        const image = await frame.locator('img').evaluateAll(async images => {
          await Promise.all(images.map(image => image.decode()));
          return images.map(({naturalWidth, naturalHeight, currentSrc}) => [naturalWidth, naturalHeight, currentSrc]);
        });
        for (const [width, height] of image) assert.ok(width >= 1250 && height >= 1024, room + ' 施工圖解析度不足');
        if (index === 0) assert.equal(image[0][2], image[1][2], room + ' 毛胚應相同');
        roomImages.add(image[1][2]);
      }
      assert.equal(roomImages.size, 5, room + ' 應有五個不同階段');
      await slider.scrollIntoViewIfNeeded();
      const box = await slider.boundingBox();
      const start = Number(await slider.inputValue());
      const from = {x:Math.round(box.x + box.width * start / 100), y:Math.round(box.y + box.height / 2)};
      const toX = Math.round(box.x + box.width * (start < 50 ? 0.75 : 0.25));
      if (mobile) {
        const session = await context.newCDPSession(page);
        await session.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[from]});
        await session.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x:toX, y:from.y}]});
        await session.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
        await session.detach();
      } else {
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(toX, from.y, {steps:5});
        await page.mouse.up();
      }
      assert.ok(Math.abs(Number(await slider.inputValue()) - start) > 15, room + ' 拉桿應隨拖曳移動');
      await link('回這個家').click();
    }
    await main.getByRole('group', {name:'房間', exact:true}).getByRole('button', {name:'客廳', exact:true}).click();

    // The current wireframe has no layout toggle. Check the retained alternate asset paths in the built site.
    const alternate = await page.evaluate(async () => {
      const {roomScene, stages} = await import('/room-scenes.js');
      return Promise.all(stages.map(async (_, index) => {
        const img = new Image();
        img.src = roomScene(2, index, true);
        await img.decode();
        return {url:img.src, width:img.naturalWidth, height:img.naturalHeight};
      }));
    });
    assert.equal(new Set(alternate.map(({url}) => url)).size, 5);
    assert.ok(alternate.every(({url, width, height}) => url.includes('hq-open-kitchen-') && width >= 1250 && height >= 1250));
  });

  await step('補充 整戶', async () => {
    await link('整戶').click();
    await title('一間一間看，整戶一起算');
    await snap('page-whole');
    await button('下一間：餐廳').click();
    await button('下一間：廚房').waitFor();
    await button('客廳').click();
    await link('‹ 回這個家').click();
    await title('你家・客廳');
  });

  await step('八房的等角、單室平面、尺寸與照片標示一致', async () => {
    const roomNames = ['客廳', '餐廳', '廚房', '客衛', '主臥', '主衛', '次臥 1', '次臥 2'];
    for (const room of roomNames) {
      await main.getByRole('group', {name:'房間', exact:true}).getByRole('button', {name:room, exact:true}).click();
      await viewMode('平面').click();
      const plan = main.getByRole('group', {name:room + '空間參考'});
      const planImage = plan.locator('img.reference-plan');
      const planSource = await planImage.getAttribute('src');
      const dimensions = await plan.locator('.reference-dimensions').textContent();
      assert.match(dimensions, /^\d+ × \d+ × \d+ mm$/);
      await planImage.evaluate(image => image.decode());
      const tabs = await main.getByRole('group', {name:'房間檢視'}).boundingBox();
      assert.ok(tabs.height <= 56 && tabs.width <= 250, room + ' 檢視選單不可擋住平面');
      await viewMode('等角').click();
      await plan.and(main.locator('[data-ready="true"]')).locator('canvas').waitFor({timeout:30000});
      assert.equal(await plan.locator('.reference-dimensions').textContent(), dimensions);
      assert.equal(await planImage.getAttribute('src'), planSource);
      await viewMode('實景').click();
      await main.getByRole('img', {name:room + '・風格參考照', exact:true}).waitFor();
    }
    await main.getByRole('group', {name:'房間', exact:true}).getByRole('button', {name:'客廳', exact:true}).click();
  });

  await step('未解鎖不能直接進付費頁', async () => {
    const id = new URL(page.url()).hash.split('project=')[1];
    for (const name of ['edit', 'own', 'quiz', 'compliance', 'feng', 'drawings', 'team', 'sent', 'notices', 'unlocked']) {
      await page.goto(base + '#' + name + '?project=' + id);
      await title('選一個方案');
    }
  });

  await step('08 解鎖與解鎖完成', async () => {
    await main.getByText(/試玩不收費，也不會建立訂閱/).waitFor();
    if (mobile) {
      await button('專業').click();
      await button('試玩專業').waitFor();
      await button('進階').click();
    }
    await button('年繳').click();
    await main.locator('.pricing-card.featured').getByText('定價中').waitFor();
    await button('月繳').click();
    await main.getByText('NT$200–300').waitFor();
    await snap('page-pricing');
    await button('試玩進階').click();
    await title('升級完成。現在可以把它變成你的。');
    assert.equal(await route(), 'unlocked');
    await link('開始編輯').waitFor();
  });

  await step('09 這個家（已解鎖）', async () => {
    await link('回這個家').click();
    await title('你家・客廳');
    assert.equal(await main.locator('.addon-card .new-dot').count(), 3);
    assert.equal(await link(/^解鎖施工圖/).count(), 0);
    await link(/^繼續編輯/).waitFor();
    await firstScreen('繼續編輯');
  });

  await step('10 編輯你的家：換、加、拿掉、復原', async () => {
    await link(/^繼續編輯/).click();
    await title('單椅');
    assert.equal(await route(), 'edit');
    assert.equal(await main.locator('.edit-spot').count(), 4, '編輯頁須有 4 個熱點');
    await button('點看茶几與地毯').click({timeout:2000});
    await main.getByText(/茶几與地毯於示意版固定/).waitFor();
    const quote = main.getByRole('status', {name:'改完的報價'});
    const before = await quote.textContent();
    assert.equal(await rowsChanged(), 0);
    await button(/^墨綠絨布/).click();
    assert.equal(await rowsChanged(), 1);
    assert.notEqual(await quote.textContent(), before, '換款後報價要變');
    await button('選沙發').click();
    await title('沙發');
    await button(/^霧灰布/).click();
    assert.equal(await rowsChanged(), 2);
    await button('復原：沙發').click();
    assert.equal(await rowsChanged(), 1);
    await button('拿掉').click();
    await button('拿掉沙發').click();
    assert.equal(await rowsChanged(), 2);
    const verBeforeUndo = await main.locator('.edit-panel h2 small').textContent();
    await button('復原：沙發').click();
    assert.equal(await rowsChanged(), 1);
    assert.notEqual(await main.locator('.edit-panel h2 small').textContent(), verBeforeUndo, '復原拿掉要進新版');
    await button('換材質').click();
    await main.locator('.swatch-btn').nth(1).click();
    await button('復原：沙發').click();
    await main.getByLabel('或說一句話').fill('單椅換磚紅');
    await button('套用這句話').click();
    assert.equal(await rowsChanged(), 0);
    await main.locator('.add-menu summary').click();
    await button('＋ 落地燈').click();
    assert.equal(await rowsChanged(), 1);
  });

  await step('10b 放你自己的家具（寬深高檢查）', async () => {
    await button('換一款').click();
    await link(/^放你自己的/).click();
    await title('放你自己的家具');
    const fitStatus = main.locator('.own-fit');
    await fitStatus.filter({hasText:/^放得下/}).waitFor();
    await main.getByLabel('高（公分）').fill('300');
    await fitStatus.filter({hasText:/^放不下：高度超過天花板高度/}).waitFor();
    assert.equal(await button('放進我家').isDisabled(), true);
    await main.getByLabel('高（公分）').fill('76');
    await main.getByLabel('深（公分）').fill('250');
    await fitStatus.filter({hasText:/^放不下：走道不足/}).waitFor();
    assert.equal(await button('放進我家').isDisabled(), true);
    await main.getByLabel('深（公分）').fill('72');
    await fitStatus.filter({hasText:/^放得下/}).waitFor();
    await main.locator('.furniture-sketch summary').click();
    const canvasBox = await main.locator('.furniture-sketch canvas').boundingBox();
    await page.mouse.move(canvasBox.x + 25, canvasBox.y + 25);
    await page.mouse.down();
    await page.mouse.move(canvasBox.x + 70, canvasBox.y + 50, {steps:4});
    await page.mouse.up();
    await button('放進我家').click();
    await main.getByText(/屋主自備・附手繪/).waitFor();
    await main.locator('.edited-rows').getByText('你自己的家具').waitFor();
  });

  await step('加值 法規細評', async () => {
    await main.locator('.check-links a').first().click();
    await title('逐條檢核，附來源');
    assert.equal(await main.locator('.plan-float-pin').count(), 3, '法規平面圖須有 1、2、3 標記');
    await button('採納，回編輯套用：不動天花板，減少申請需求').click();
    assert.equal(await route(), 'edit');
    await main.locator('.check-links a').first().click();
    await main.getByLabel('你家在第幾樓？').fill('8');
    await button('儲存樓層並重查').click();
    await main.getByText('要處理 0・待補 0・待覆核 1・沒問題 3').waitFor();
    await link('回編輯').click();
  });

  await step('加值 風水評估', async () => {
    await main.locator('.check-links a').nth(1).click();
    await title('逐項檢查與建議');
    assert.equal(await main.getByText('是否需要申請', {exact:false}).count(), 0);
    await button('採納，回編輯套用：玄關加屏風櫃').click();
    assert.equal(await route(), 'edit');
    await main.locator('.check-links a').nth(1).click();
    await button('不處理：床頭靠窗').click();
    await button('改回要處理：床頭靠窗').click();
    await button('是：站在大門口，看得到廁所門嗎？').click();
    await button('採納，回編輯套用：廁所門加門簾，平時關門').click();
    assert.equal(await route(), 'edit');
    await main.locator('.check-links a').nth(1).click();
    await main.getByText('已加門簾擋住廁所門。').waitFor();
    await main.getByLabel('大門朝向（度）').fill('180');
    await main.getByLabel('入住或大修年份').fill('2018');
    await button('儲存並重算').click();
    await main.getByText('坐子向午', {exact:false}).first().waitFor();
    await main.getByRole('table', {name:'8運飛星盤，上南下北'}).waitFor();
    await main.getByLabel('或選大約方位').selectOption({label:'東'});
    await main.getByText('依大約方位（大門朝東）估算', {exact:false}).waitFor();
    await main.getByText('大約方位只能確定宅卦', {exact:false}).waitFor();
    // 模擬手機指南針：拿穩朝 187°（Android 的 alpha 逆時針）。
    await button('用手機量').click();
    await page.evaluate(async () => {
      for (let i = 0; i < 25; i++) {
        window.dispatchEvent(new DeviceOrientationEvent('deviceorientationabsolute', {alpha:173, beta:0, gamma:0, absolute:true}));
        await new Promise(done => setTimeout(done, 100));
      }
    });
    await main.getByText('已量到 187°（磁北，同羅盤）。').waitFor();
    await main.getByRole('table', {name:'8運飛星盤，上南下北'}).waitFor();
    await main.getByLabel('納入風水').click();
    await main.getByText('已略過風水，這一版不檢查。').waitFor();
    await main.getByLabel('納入風水').click();
    await link('回編輯').click();
  });

  await step('加值 生活測驗與人格結果', async () => {
    const rows = await rowsChanged();
    await link('回這個家').click();
    await link(/^生活測驗/).click();
    await title('回到家第一件事？');
    assert.equal(await button('下一關：怎麼煮').isDisabled(), true);
    await button(/^東西先放好/).click();
    await button('下一關：怎麼煮').click();
    await button(/^天天煮，還會一起煮/).click();
    await button('下一關：怎麼收').click();
    await button(/^都藏起來/).click();
    await button('下一關：怎麼睡').click();
    await button(/^怕光也怕吵/).click();
    await button('下一關：誰會來').click();
    await button(/^以家人為主/).click();
    await link('看測驗結果').click();
    await main.getByRole('heading', {name:'窩居料理派'}).waitFor();
    assert.equal(await main.locator('.trait-bar').count(), 4);
    await button('把偏好帶去編輯').click();
    assert.equal(await route(), 'edit');
    assert.equal(await rowsChanged(), rows);
  });

  await step('12 施工圖與估價明細', async () => {
    await link('改好了，出施工圖').click();
    await title('客廳示意施工圖');
    await main.locator('img.drawing').waitFor();
    if (mobile) await firstScreen('交給團隊做出來');
    assert.equal(await main.locator('.review-bars li[aria-current]').textContent(), 'AI 初稿');
    await button('估價明細').click();
    await main.getByRole('heading', {name:'整戶估價明細（示意）'}).waitFor();
    await button('平面 3 張').click();
    await button('列印或存成 PDF').waitFor();
  });

  await step('13 交給團隊', async () => {
    await link('交給團隊做出來').click();
    await title('選擇要交接的團隊');
    if (mobile) {
      const firstTeam = await button(/^示意團隊 A/).boundingBox();
      assert.ok(firstTeam && firstTeam.y + firstTeam.height <= viewport.height, '選團隊須在首屏');
      const send = await button('送出交接包，約現場丈量').boundingBox();
      assert.ok(send && send.y + send.height <= viewport.height, '送件須在首屏');
      const preview = button(/交接包預覽/);
      await preview.click();
      await main.locator('.handover-card').first().waitFor();
      await preview.click();
    }
    assert.equal(await main.locator('.handover-card').count(), 4);
    await main.getByText('已選 0／3 組', {exact:true}).waitFor();
    assert.equal(await button('送出交接包，約現場丈量').isDisabled(), true);
    await button(/^示意團隊 B/).click();
    await main.getByText('已選 1／3 組', {exact:true}).waitFor();
  });

  await step('14 送出完成、快照鎖定與 LINE 通知', async () => {
    await button('送出交接包，約現場丈量').click();
    await title('送出了。接下來等團隊回覆。');
    await snap('page-sent');
    const sentQuote = await main.locator('.stage-quote').textContent();
    await page.goBack();
    assert.equal(await button(/^示意團隊 C/).isDisabled(), true);
    const id = new URL(page.url()).hash.split('project=')[1];
    await page.goto(base + '#edit?project=' + id);
    if (!(await main.locator('.add-drawer').evaluate(node => node.open))) {
      await (mobile ? main.locator('.add-drawer summary') : main.locator('.edit-stage-add')).click();
    }
    await button('＋ 地毯').click();
    await page.goto(base + '#sent?project=' + id);
    assert.equal(await main.locator('.stage-quote').textContent(), sentQuote);
    await main.getByText('你之後已編輯到第', {exact:false}).waitFor();
    await link('看 LINE 通知長什麼樣').click();
    await title('LINE 通知長這樣');
    await snap('page-notices');
    assert.equal(await main.locator('.notice-list li').count(), 3);
    await link(/^打開看（目前第 \d+ 版）$/).waitFor();
    await button('選時段：本週六 10:00').click();
    await main.getByText('已選 本週六 10:00。這是示意，不會發送預約。').waitFor();
    await page.goto(base + '#team?project=' + id);
    await button('重設示意送件').click();
    await page.goto(base + '#sent?project=' + id);
    await title('尚未送出交接包');
  });

  await step('移動家具同步到平面、3D 與圖面', async () => {
    const id = new URL(page.url()).hash.split('project=')[1];
    await page.goto(base + '#project?project=' + id);
    await viewMode('平面').click();
    const plan = main.locator('.reference-plan');
    const before = await plan.getAttribute('src');
    await page.goto(base + '#drawings?project=' + id);
    const beforeSheet = await main.locator('.cad-stage img').first().getAttribute('src');
    await page.goto(base + '#edit?project=' + id);
    await button('移動').click();
    const piece = main.locator('[data-piece="sofa"]');
    const original = Number(await piece.getAttribute('data-z'));
    await piece.scrollIntoViewIfNeeded();
    const rect = await piece.boundingBox();
    await drag(rect.x + rect.width / 2, rect.y + rect.height / 2, 0, 22);
    await main.getByText('沙發已移動。').first().waitFor();
    assert.ok(Number(await piece.getAttribute('data-z')) > original);
    await piece.press('ArrowDown');
    const afterKeyboard = Number(await piece.getAttribute('data-z'));
    await main.getByLabel('或說一句話').fill('沙發往窗邊移 15 公分');
    await button('套用這句話').click();
    assert.ok(Math.abs(Number(await piece.getAttribute('data-z')) - afterKeyboard + .15) < .001);
    await main.getByText('已移動配置').waitFor();
    await page.goto(base + '#project?project=' + id);
    assert.notEqual(await plan.getAttribute('src'), before);
    const moved = await plan.getAttribute('src');
    await viewMode('等角').click();
    await main.locator('.reference-stage canvas').waitFor({timeout:30000});
    assert.equal(await plan.getAttribute('src'), moved);
    await page.goto(base + '#drawings?project=' + id);
    assert.notEqual(await main.locator('.cad-stage img').first().getAttribute('src'), beforeSheet);
  });

  await step('03b 空間條件（掃描檔）', async () => {
    await page.goto(base + '#browse');
    await main.getByLabel('用我家試試看').setInputFiles({
      name:'living-room.usdz', mimeType:'application/octet-stream', buffer:Buffer.from('demo'),
    });
    await title('準備範例空間條件');
    const id = new URL(page.url()).hash.split('project=')[1];
    await page.goto(base + '#read?project=' + id);
    await title('確認範例掃描尺寸');
    await main.getByText('空間條件 96%').waitFor();
    assert.equal(await main.getByText('範例尺寸').count() >= 4, true);
    assert.equal(await main.getByLabel('客廳 長（公分）').inputValue(), '562');
    await button('半窗').click();
    assert.equal(await button('半窗').getAttribute('aria-pressed'), 'true');
    await main.getByLabel('＋ 上傳機電圖').setInputFiles({name:'mep.pdf', mimeType:'application/pdf', buffer:Buffer.from('demo')});
    await title('確認範例掃描尺寸');
    await main.getByText('已選機電圖：mep.pdf（僅記錄檔名）').waitFor();
    await main.getByLabel('天花板高度（公分）').fill('265');
    await link('看 3D 與初步報價').click();
    await title('範例預覽已準備好');
    await page.goto(base + '#project?project=' + id);
    await viewMode('平面').click();
    const currentLayout = main.locator('.reference-stage');
    await currentLayout.getByText('5620 × 4710 × 2650 mm').waitFor();
    await currentLayout.getByText('半窗・待現場丈量').waitFor();
    const halfWindowPlan = await currentLayout.locator('.reference-plan').getAttribute('src');
    await viewMode('等角').click();
    await currentLayout.locator('canvas').waitFor({timeout:30000});
    await currentLayout.getByText('5620 × 4710 × 2650 mm').waitFor();
    await page.goto(base + '#read?project=' + id);
    await button('開放通道').click();
    await page.goto(base + '#project?project=' + id);
    await viewMode('平面').click();
    await currentLayout.getByText('開放通道・待現場丈量').waitFor();
    const openingPlan = await currentLayout.locator('.reference-plan').getAttribute('src');
    assert.notEqual(openingPlan, halfWindowPlan);
    assert.match(decodeURIComponent(openingPlan), /通道（示意）/);
  });

  await step('側門 免費小工具', async () => {
    await page.goto(base + '#tool');
    await title(/比較毛胚和完工/);
    await main.locator('.compare-handle').waitFor();
    await snap('page-tool');
    await main.locator('.picker input[type=file]').setInputFiles({name:'empty-room.jpg', mimeType:'image/jpeg', buffer:Buffer.from('demo')});
    await main.getByText('已選「empty-room.jpg」', {exact:false}).waitFor();
    await link('想看整個家和報價？上傳平面圖').click();
    await page.locator('#entry-title').waitFor();
  });

  await step('手填寬深後，單室平面和 3D 一起更新', async () => {
    await page.goto(base + '#read?project=oak');
    await main.getByRole('button', {name:/^客廳 \d/}).click();
    await main.getByLabel('長度（公尺）').fill('5.4');
    await main.getByLabel('寬度（公尺）').fill('3.8');
    await button('儲存客廳尺寸').click();
    await main.getByText('已儲存手改尺寸', {exact:false}).waitFor();
    await page.goto(base + '#project?project=oak');
    await viewMode('平面').click();
    await main.locator('.reference-dimensions').getByText('5400 × 3800 × 2800 mm').waitFor();
    const plan = main.locator('img.reference-plan');
    const manualPlan = await plan.getAttribute('src');
    assert.match(decodeURIComponent(manualPlan), />5400<.*>3800</s);
    await viewMode('等角').click();
    await main.locator('.reference-stage[data-ready="true"] canvas').waitFor({timeout:30000});
    await main.locator('.reference-dimensions').getByText('5400 × 3800 × 2800 mm').waitFor();
    assert.equal(await plan.getAttribute('src'), manualPlan);
  });

  await step('第二步上傳照片與平面圖，先確認結果', async () => {
    const toUpload = async () => {
      await toSpaceQuestion();
      await button('有，平面圖、照片或尺寸').click();
    };
    await toUpload();
    const upload = main.getByLabel('上傳平面圖或現場照片');
    const uploadControl = main.locator('.space-upload .start-upload');
    await uploadControl.waitFor();
    assert.equal((await uploadControl.boundingBox()).height, 52, '上傳與其他主要動作同高');
    await snap('p0-entry');
    const photo = {name:'客廳.jpg', mimeType:'image/jpeg',
      buffer:await readFile(new URL('./imagery/iso-living.jpg', import.meta.url))};
    await page.route('**/api/read-plan', async route => {
      const request = route.request().postDataJSON();
      assert.equal(request.allowPhoto, true);
      assert.equal(request.media, 'image/jpeg');
      assert.ok(request.data.length > 1000);
      await route.fulfill({json:{photo:{room:'客廳', observations:['圖中可見一面落地窗'], windowType:'落地窗'}}});
    }, {times:1});
    await upload.setInputFiles(photo);
    await title('客廳有多大？');
    await main.getByText('圖中可見一面落地窗', {exact:true}).waitFor();
    assert.equal(await main.getByLabel('長（公尺）', {exact:true}).inputValue(), '');
    const windowChoice = main.locator('#focused-space-form select');
    assert.equal(await windowChoice.inputValue(), '');
    assert.equal(await button('採用落地窗').count(), 1, '可辨識的窗型應提供確認操作');
    await snap('p0-confirm');
    await button('採用落地窗').click();
    assert.equal(await windowChoice.inputValue(), '落地窗');
    await button('畫出空間配置').click();
    await link('看 3D').click();
    const canvas = main.locator('.focus-scene-stage[data-ready="true"] canvas');
    await canvas.waitFor({timeout:30000});
    assert.equal(await main.getByLabel('3D 縮放比例').textContent(), '100%');
    await button('放大 3D').click();
    assert.equal(await main.getByLabel('3D 縮放比例').textContent(), '125%');
    const existingCanvas = await canvas.elementHandle();
    const plan = main.locator('.focus-scene-plan');
    const originalPlan = await plan.getAttribute('src');
    assert.match(decodeURIComponent(originalPlan), /窗（示意）/);
    const bounds = await canvas.boundingBox();
    const frame = () => page.screenshot({clip:{x:bounds.x + bounds.width * 0.15, y:bounds.y + bounds.height * 0.28,
      width:bounds.width * 0.7, height:bounds.height * 0.44}});
    const before = await frame();
    await snap('confirmed-window');
    const resultInfo = main.locator('.focus-result-info');
    await resultInfo.locator(':scope > summary').click();
    const curtain = resultInfo.getByText('窗簾', {exact:true});
    await resultInfo.getByText('查看示意報價明細').click();
    await curtain.waitFor();
    await snap('p0-single-quote');
    const liveChoice = main.getByLabel('空間窗型（即時預覽）');
    assert.equal(await liveChoice.inputValue(), '落地窗');
    await liveChoice.focus();
    await liveChoice.selectOption('無窗');
    assert.ok(await liveChoice.evaluate(el => el === document.activeElement));
    await curtain.waitFor({state:'detached'});
    assert.equal(await resultInfo.locator('.cost-details').getAttribute('open'), '');
    await resultInfo.locator(':scope > summary').click();
    assert.ok(await canvas.evaluate((current, previous) => current === previous, existingCanvas));
    const after = await frame();
    assert.notDeepEqual(after, before, '窗型異動應重繪同一個畫布');
    await snap('live-no-window');
    await viewMode('平面').click();
    await resultInfo.locator(':scope > summary').click();
    assert.equal(await liveChoice.inputValue(), '無窗');
    assert.doesNotMatch(decodeURIComponent(await plan.getAttribute('src')), /窗（示意）/);
    await viewMode('環繞').click();
    await canvas.waitFor({timeout:30000});
    const zoomGroup = main.getByRole('group',{name:'3D 縮放'});
    const bar = await zoomGroup.boundingBox();
    const stage = await canvas.boundingBox();
    assert.equal(bar.height, 56);
    assert.ok(Math.abs(bar.y - stage.y - stage.height) <= 1);
    for (const name of ['放大 3D','縮小 3D']) {
      const target = await button(name).boundingBox();
      assert.ok(target.width >= 44 && target.height >= 44);
    }
    await snap('qa-bottom-zoom-bar');
    await button('放大 3D').focus();
    await canvas.dispatchEvent('webglcontextlost', {cancelable:true});
    await button('重試 3D').waitFor();
    assert.ok(await button('重試 3D').evaluate(node => node === document.activeElement));
    await plan.waitFor();
    const fallbackPlan = await plan.boundingBox();
    const retryCard = await main.locator('.focus-scene-status').boundingBox();
    assert.ok(fallbackPlan.height >= 160 && fallbackPlan.y + fallbackPlan.height <= retryCard.y,
      '重試卡片不得遮住替代平面圖');
    assert.equal(await button('放大 3D').isDisabled(), true);
    await snap('p0-3d-retry');
    await button('重試 3D').press('Enter');
    await canvas.waitFor({timeout:30000});
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '放大 3D');
    await snap('qa-zoom-focus-restored');
    assert.equal(await main.getByLabel('3D 縮放比例').textContent(), '125%');

    await toUpload();
    await page.route('**/api/read-plan', route => route.fulfill({json:{error:'notplan'}}), {times:1});
    await upload.setInputFiles(photo);
    await main.getByRole('alert').filter({hasText:'讀不出'}).waitFor();
    await main.getByText('客廳.jpg',{exact:true}).waitFor();
    await page.route('**/api/read-plan', route => route.fulfill({json:{error:'busy'}}), {times:1});
    await upload.setInputFiles(photo);
    await button('重試解析').waitFor();
    await snap('p0-failed');
    await page.route('**/api/read-plan', route => route.fulfill({json:{error:'notplan'}}), {times:1});
    await button('重試解析').click();
    await main.getByRole('alert').filter({hasText:'讀不出'}).waitFor();

    let releaseResult;
    const delayed = new Promise(resolve => { releaseResult = resolve; });
    await page.route('**/api/read-plan', async route => {
      await delayed;
      await route.fulfill({json:{photo:{room:'客廳', observations:['過期的結果']}}}).catch(() => {});
    }, {times:1});
    const request = page.waitForRequest(req => new URL(req.url()).pathname === '/api/read-plan');
    await upload.setInputFiles(photo);
    await request;
    await main.getByText('正在解析檔案…').waitFor();
    assert.equal(await upload.isDisabled(), true);
    await snap('p0-parsing');
    await button('取消解析').click();
    releaseResult();
    await askTitle();
    assert.equal(await upload.isDisabled(), false);

    await page.route('**/api/read-plan', async route => {
      assert.equal(route.request().postDataJSON().media, 'application/pdf');
      await route.fulfill({json:{rooms:[{name:'廚房',len:'3.4',wid:'2.8',unsure:true},{name:'客廳',len:'4.1',wid:'3.2'}]}});
    }, {times:1});
    await upload.setInputFiles({name:'新家.pdf',mimeType:'application/pdf',buffer:Buffer.from('example-pdf')});
    await button('全選').click();
    await button('用這 2 間繼續').click();
    await title('廚房有多大？');
    assert.equal(await main.getByLabel('長（公尺）', {exact:true}).inputValue(), '3.4');
    await main.getByText('這間的長寬由圖面估算，請核對。', {exact:true}).waitFor();
    const fixture = {name:'新家.pdf', mimeType:'application/pdf', buffer:Buffer.from('example-pdf')};
    const values = () => Promise.all(['長（公尺）','寬（公尺）','高度（公尺）','窗戶'].map(name =>
      main.getByLabel(name,{exact:true}).inputValue()));
    await button('客廳').click();
    await main.getByLabel('長（公尺）',{exact:true}).fill('5.4');
    await main.getByLabel('寬（公尺）',{exact:true}).fill('3.8');
    await main.getByLabel('高度（公尺）',{exact:true}).fill('2.65');
    await main.getByLabel('窗戶',{exact:true}).selectOption('半窗');
    await main.getByRole('group',{name:'資料來源'}).getByRole('button',{name:'平面圖',exact:true}).click();
    await main.getByLabel('選擇平面圖',{exact:true}).setInputFiles(fixture);
    assert.deepEqual(await values(), ['5.4','3.8','2.65','半窗']);
    const reloadPlan = async rooms => {
      await page.route('**/api/read-plan', route => route.fulfill({json:{rooms}}), {times:1});
      await main.getByLabel('選擇要重讀的平面圖').setInputFiles(fixture);
      await button('重新讀取平面圖').click();
      await main.getByText('正在重讀平面圖…').waitFor({state:'hidden'});
    };
    await reloadPlan([
      {name:'廚房',len:'3.4',wid:'2.8',unsure:true},{name:'客廳',len:'4.1',wid:'3.2'},
    ]);
    const roomList = main.getByRole('group',{name:'本案空間'});
    await roomList.getByRole('button',{name:'客廳',exact:true}).click();
    assert.deepEqual(await values(), ['5.4','3.8','2.65','半窗']);
    await snap('qa-room-edits-kept');
    await reloadPlan([{name:'客廳',len:'4.5',wid:'3.6'},{name:'書房',len:'3.3',wid:'2.7'}]);
    assert.deepEqual(await values(), ['5.4','3.8','2.65','半窗']);
    await roomList.getByRole('button',{name:'書房',exact:true}).click();
    assert.deepEqual(await values(), ['3.3','2.7','','']);
    await snap('qa-new-room-no-edit-leak');
    await reloadPlan([{name:'客廳',len:'4.1',wid:'3.2'},{name:'客廳',len:'5',wid:'3'}]);
    assert.deepEqual(await values(), ['4.1','3.2','','']);
    await roomList.getByRole('button',{name:'客廳 2',exact:true}).click();
    assert.deepEqual(await values(), ['5','3','','']);
    await snap('qa-ambiguous-no-edit-leak');
    await reloadPlan([{name:'廚房',len:'3.4',wid:'2.8',unsure:true},{name:'客廳',len:'4.1',wid:'3.2'}]);
    await roomList.getByRole('button',{name:'廚房',exact:true}).click();
    await button('畫出空間配置').click();
    await link('看各空間 3D').click();
    await title('廚房・靜謐橡木',12000);
    await main.locator('.focus-result-info > summary').click();
    await link('看整戶報價').click();
    await title('本案空間清單');
    assert.equal(await main.locator('.whole-room-row').count(), 2);
    await main.locator('[data-panel=whole] .cost-details > summary').click();
    await main.locator('.whole-total-box').waitFor();
    assert.match(await main.locator('.whole-total-box strong').textContent(), /萬/);
    const total = await main.locator('.whole-total-box').boundingBox();
    assert.ok(total.y >= 0 && total.y + total.height <= viewport.height, '明細展開後總價須留在可見範圍');
    await snap('p0-whole-quote');
    await page.goto(base + '#refine?project=oak');
    await title(mobile ? '喜歡這個嗎？' : '喜歡哪幾張？');
    await main.getByRole('textbox', {name:'還想補充？'}).waitFor();
    assert.equal(await button('用語音輸入').count(), 0, '參考圖頁不提供語音');
    if (mobile) assert.equal(await main.locator('.reference-deck .reference-card').count(), 1);
    else assert.equal((await main.locator('.reference-grid').evaluate(grid =>
      getComputedStyle(grid).gridTemplateColumns.split(' '))).length, 3);
    await snap('p0-refine');
  });

  await step('驗收 a：選風格、上傳平面圖、出 3D', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.goto(base);
    await page.locator('#entry-title').waitFor();
    const brief = '客廳要安靜，白色和木頭';
    await main.getByRole('textbox', {name:'描述想設計的空間'}).fill(brief);
    await pickLook('霧灰');
    await snap('opening-look');
    await begin();
    await title('照你說的，先畫一版感覺', 12000);
    await main.getByText('風格：霧灰').waitFor();
    await noVoiceOrLookQuestion('風格草案');
    await toSpaceStep();
    await askTitle();
    await snap('opening-ask');
    await button('有，平面圖、照片或尺寸').click();
    await page.route('**/api/read-plan', async route => {
      assert.equal(route.request().postDataJSON().media, 'image/jpeg');
      await route.fulfill({json:{rooms:[{name:'客廳',len:'5.2',wid:'4.4'},{name:'主臥',len:'4',wid:'3.6'},{name:'廚房',len:'3.2',wid:'2.8'}]}});
    }, {times:1});
    await main.getByLabel('上傳平面圖或現場照片').setInputFiles({name:'我家平面圖.jpg', mimeType:'image/jpeg',
      buffer:await readFile(new URL('./imagery/iso-living.jpg', import.meta.url))});
    // Three rooms on the drawing; only the one the sentence names is preselected, and the user decides.
    await main.getByText('讀到 3 個空間，這次要設計哪幾間？').waitFor();
    const read = main.getByRole('group', {name:'讀到的空間'});
    assert.deepEqual(await read.getByRole('button', {pressed:true}).allTextContents(), ['客廳5.2 × 4.4 m']);
    await read.getByRole('button', {name:/^主臥/}).click();
    await snap('opening-rooms');
    await button('用這 2 間繼續').click();
    await title('客廳有多大？');
    assert.deepEqual((await main.getByLabel('開頭帶來的資料').locator('dd').allTextContents()), ['霧灰', brief, '我家平面圖.jpg']);
    assert.equal(await main.getByLabel('長（公尺）', {exact:true}).inputValue(), '5.2');
    assert.deepEqual((await main.getByRole('group', {name:'本案空間'}).getByRole('button').allTextContents()).slice(0, 2), ['客廳', '主臥']);
    await noVoiceOrLookQuestion('尺寸確認');
    await button('畫出空間配置').click();
    await title('選定空間的平面配置');
    await main.getByRole('img', {name:'上傳的整戶原始平面圖'}).waitFor();
    assert.deepEqual(await main.getByRole('group', {name:'本案平面'}).getByRole('button').allTextContents(), ['客廳 5.2 × 4.4 m', '主臥 4 × 3.6 m']);
    await noVoiceOrLookQuestion('平面配置');
    await link('看各空間 3D').click();
    await title('客廳・霧灰', 12000);
    await main.locator('.focus-scene-stage[data-ready] canvas').waitFor({timeout:30000});
    await noVoiceOrLookQuestion('成品');
    await snap('opening-a-result');
  });

  await step('驗收 b：選風格、沒有資料、只選客廳、出 3D', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    await toSpaceQuestion('墨綠');
    await button('還沒有，先選大概的配置').click();
    const wanted = main.getByRole('group', {name:'要設計的空間'});
    assert.deepEqual(await wanted.getByRole('button').allTextContents(), ['客廳', '臥室', '餐廳', '廚房', '衛浴', '書房']);
    assert.equal(await wanted.getByRole('button', {pressed:true}).count(), 0, '不預選任何空間');
    assert.equal(await button('先選至少一個空間').isDisabled(), true);
    assert.equal(await main.locator('input[type=file]').count(), 0);
    await wanted.getByRole('button', {name:'臥室', exact:true}).click();
    await wanted.getByRole('button', {name:'客廳', exact:true}).click();
    await wanted.getByRole('button', {name:'臥室', exact:true}).click();
    assert.deepEqual(await main.locator('.rough-list strong').allTextContents(), ['客廳']);
    await main.getByText('約 5.5 × 4.8 公尺・8 坪').waitFor();
    await main.getByRole('group', {name:'客廳大小'}).getByRole('button', {name:'大', exact:true}).click();
    await main.getByRole('group', {name:'客廳形狀'}).getByRole('button', {name:'長形', exact:true}).click();
    await main.getByText('約 7.9 × 4.7 公尺・11.2 坪').waitFor();
    await noVoiceOrLookQuestion('大概配置');
    await snap('opening-rough');
    await button('畫出空間配置').click();
    await title('客廳的平面配置');
    await main.getByText('7.9 × 4.7 公尺・大概的大小，可再修改').waitFor();
    assert.equal(await main.getByRole('group', {name:'本案平面'}).count(), 0, '只選一間時不列其他房間');
    await noVoiceOrLookQuestion('平面配置');
    await link('看 3D').click();
    await title('客廳・墨綠', 12000);
    await main.locator('.focus-scene-stage[data-ready] canvas').waitFor({timeout:30000});
    assert.equal(await main.locator('.focus-rooms').count(), 0, '成品不出現其他房間');
    await noVoiceOrLookQuestion('成品');
    await snap('opening-b-result');
    // The rough size is a starting point: the size check shows it, and rooms can still be added or removed one by one.
    await viewMode('平面').click();
    await link('‹ 平面配置').click();
    await link('修改空間條件').click();
    await title('客廳有多大？');
    assert.equal(await main.getByLabel('長（公尺）', {exact:true}).inputValue(), '7.9');
    await main.getByText('這是你選的大概大小，知道實際尺寸可以直接改。').waitFor();
    assert.deepEqual(await main.getByRole('group', {name:'本案空間'}).getByRole('button').allTextContents(), ['＋ 加一個空間']);
    await button('上一步').click();
    await askTitle();
  });

  await step('全站按鈕與元件規格、免費與加值說明', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    const INK = 'rgb(31, 29, 26)', WHITE = 'rgb(255, 255, 255)', OFF = 'rgb(231, 227, 219)';
    // One spec on every page: black primary, outlined secondary, flat grey only when disabled, black selection,
    // no browser-native file control in sight, and a footer's actions on one line at one height.
    const spec = async where => {
      await page.mouse.move(0, 0);
      const found = await main.evaluate(root => {
        const shown = node => { const box = node.getBoundingClientRect(); return box.width > 0 && box.height > 0; };
        const look = node => { const style = getComputedStyle(node), box = node.getBoundingClientRect(); return {
          text:(node.getAttribute('aria-label') || node.textContent).trim().slice(0, 16), bg:style.backgroundColor, color:style.color,
          border:style.borderTopColor, radius:style.borderTopLeftRadius, weight:style.fontWeight, height:Math.round(box.height), top:Math.round(box.top),
          disabled:node.disabled === true || node.getAttribute('aria-disabled') === 'true'}; };
        const compact = '.idea-composer, .reference-votes, .edit-form, .room-edit-tools, .space-custom, .focused-space-actions, .space-tabs';
        const actions = [...root.querySelectorAll('.primary, .premium-action, .secondary, .start-upload')].filter(shown);
        return {
          primary:actions.filter(node => node.matches('.primary, .premium-action, .start-upload') && !node.closest(compact)).map(look),
          secondary:actions.filter(node => node.matches('.secondary:not([aria-pressed="true"])') && !node.closest(compact)).map(look),
          selected:[...root.querySelectorAll(':is(.seg-btn, .pill-btn, .space-chip, .space-tabs button, .view-modes button, .focus-modes button)[aria-pressed="true"]')].filter(shown).map(look),
          nativeFiles:[...root.querySelectorAll('input[type=file]')].filter(node => shown(node) && getComputedStyle(node).opacity !== '0').length,
          footers:[...root.querySelectorAll('.panel-footer, .focus-flow-footer, .unlock-actions')].filter(shown).map(footer =>
            [...footer.querySelectorAll(':scope > .button, :scope > button, :scope > .unlock-actions > .button')].filter(shown).map(look)),
        };
      });
      for (const item of found.primary) {
        const want = item.disabled ? [OFF, '16px', '700'] : [INK, '16px', '700'];
        assert.deepEqual([item.bg, item.radius, item.weight], want, where + ' 主要動作「' + item.text + '」');
        assert.ok(item.height >= 52, where + ' 主要動作「' + item.text + '」高度 ' + item.height);
      }
      for (const item of found.secondary) {
        const want = item.disabled ? [OFF, OFF, '16px'] : [WHITE, INK, '16px'];
        assert.deepEqual([item.bg, item.border, item.radius], want, where + ' 次要動作「' + item.text + '」');
        assert.ok(item.height >= 52, where + ' 次要動作「' + item.text + '」高度 ' + item.height);
      }
      for (const item of found.selected) assert.deepEqual([item.bg, item.color], [INK, WHITE], where + ' 選取中的「' + item.text + '」');
      assert.equal(found.nativeFiles, 0, where + ' 不應露出瀏覽器原生選檔鈕');
      for (const row of found.footers) {
        const tops = new Set(row.map(item => item.top));
        if (row.length > 1 && tops.size === 1) assert.equal(new Set(row.map(item => item.height)).size, 1, where + ' 頁腳按鈕須同高');
      }
      return found;
    };
    await page.goto(base);
    await page.locator('#entry-title').waitFor();
    await main.getByRole('textbox', {name:'描述想設計的空間'}).fill('客廳要安靜');
    await pickLook();
    await spec('首頁');
    await begin();
    await title('照你說的，先畫一版感覺', 12000);
    await spec('風格草案');
    await toSpaceStep();
    await askTitle();
    await button('有，平面圖、照片或尺寸').click();
    await spec('空間資料');
    await button('直接填尺寸').click();
    await title('客廳有多大？');
    await spec('尺寸確認');
    // The left side draws the room as it stands and follows the fields.
    const preview = main.getByRole('img', {name:'客廳目前的平面配置'});
    const drawn = await preview.getAttribute('src');
    await main.getByLabel('長（公尺）', {exact:true}).fill('6.4');
    assert.notEqual(await preview.getAttribute('src'), drawn, '預覽須跟著尺寸更新');
    await main.getByText('目前的空間配置・6.4 × 4.7 公尺', {exact:false}).waitFor();
    await button('畫出空間配置').click();
    await title('客廳的平面配置');
    await spec('平面配置');
    await link('看 3D').click();
    await title('客廳・靜謐橡木', 12000);
    await main.locator('.focus-scene-stage[data-ready] canvas').waitFor({timeout:30000});
    await spec('成品');
    // What is free is said next to the action.
    if (mobile) await main.locator('.focus-result-actions .action-sub').getByText('免費試玩：改家具、出初稿').waitFor();
    else await main.locator('.focus-header-action').getByText('免費：成品、平面、3D、示意報價').waitFor();
    await main.getByText('免費・初步報價').waitFor();
    await link('解鎖完整設計').first().click();
    await title('喜歡的話，把它變成你的');
    await main.getByText('免費就有：').waitFor();
    await main.getByText('進階另外開啟：').waitFor();
    const unlockSpec = await spec('解鎖說明');
    assert.deepEqual([...new Set(unlockSpec.footers.flat().map(item => item.text))], ['先不要', '看方案']);
    await link('看方案').click();
    await title('選一個方案');
    await spec('方案');
    // Each card keeps its button on the same row, with the trial note right under it.
    if (!mobile) {
      const tops = await main.locator('.pricing-card > button').evaluateAll(nodes => nodes.map(node => Math.round(node.getBoundingClientRect().top)));
      assert.equal(new Set(tops).size, 1, '三張方案卡的按鈕須同一列：' + tops);
    }
    if (mobile) {
      const tiers = main.getByRole('group', {name:'查看方案'}).getByRole('button', {pressed:true});
      assert.deepEqual(await tiers.allTextContents(), ['進階']);
      assert.equal(await tiers.evaluate(node => getComputedStyle(node).backgroundColor), INK, '選取中的方案分頁須是黑色');
    }
    const featured = main.locator('.pricing-card.featured');
    assert.equal(await featured.locator('button + small').textContent(), '免費試玩，不建立訂閱');
    await button('試玩進階').click();
    await title('打開了。現在可以把它變成你的。');
    const openedSpec = await spec('試玩完成');
    assert.deepEqual(openedSpec.primary.map(item => item.text), ['開始編輯'], '試玩完成頁只有一個主要動作');
    assert.equal(await main.locator('.feature-list a').count(), 0);
    await link('開始編輯').click();
    await title('編輯客廳');
    await spec('編輯');
    // The paid entries are fixed at the top of the edit panel under one label.
    const paid = main.getByRole('navigation', {name:'加值功能'});
    assert.deepEqual(await paid.getByRole('link').evaluateAll(nodes => nodes.map(node => node.querySelector('span').textContent)), ['法規', '風水', '施工圖']);
    await paid.getByText('加值', {exact:true}).waitFor();
    const paidBox = await paid.boundingBox(), field = await main.locator('.edit-form').boundingBox();
    assert.ok(paidBox.y < field.y, '加值入口須在編輯欄位之前');
    if (mobile) assert.ok(paidBox.y + paidBox.height <= viewport.height, '手機第一屏須看得到加值入口');
    await paid.getByRole('link', {name:/^風水/}).click();
    await title('逐項檢查與建議');
    await spec('風水');
    await link('回編輯').click();
    await main.getByRole('navigation', {name:'加值功能'}).getByRole('link', {name:/^施工圖/}).click();
    await title('客廳示意施工圖');
    await spec('施工圖');
    await link('交給團隊做出來').click();
    const handover = await spec('交接');
    const send = handover.primary.find(item => item.text.startsWith('送出交接包'));
    assert.ok(send?.disabled, '未選團隊時送出是停用樣式');
    // Sample homes say what they are.
    await page.goto(base + '#browse');
    await title(/先逛幾個家/);
    assert.equal(await main.locator('.browse-card .sample-tag').count(), 5);
    await main.locator('.browse-card').first().click();
    await main.getByText('固定的八個空間，不是你的專案。').waitFor();
    await link('用我的空間開始').waitFor();
    await spec('範例成品');
  });

  await step('範例讀圖更換附件保留原房間手改', async () => {
    await page.goto(base + '#read?project=floorplan');
    await title('確認範例空間條件');
    await main.getByRole('button',{name:/^客廳 \d/}).click();
    const details = main.locator('details.cost-details').first();
    if (!(await details.evaluate(node => node.open))) await details.locator('summary').click();
    await main.getByLabel('長度（公尺）').fill('5.4');
    await main.getByLabel('寬度（公尺）').fill('3.8');
    await button('儲存客廳尺寸').click();
    await main.getByLabel('重選平面圖',{exact:true}).setInputFiles({
      name:'範例重選.pdf', mimeType:'application/pdf', buffer:Buffer.from('example-pdf'),
    });
    await link('確認範例空間').click();
    await title('確認範例空間條件');
    if (!(await details.evaluate(node => node.open))) await details.locator('summary').click();
    assert.equal(await main.getByLabel('長度（公尺）').inputValue(), '5.4');
    assert.equal(await main.getByLabel('寬度（公尺）').inputValue(), '3.8');
    await snap('qa-sample-manual-kept');
  });

  await step('AI 提案等待、失敗重試與同畫布確認', async () => {
    await page.goto(base);
    await main.getByRole('textbox',{name:'描述想設計的空間'}).fill('想設計客廳，暖米牆，保留沙發，窗邊加書桌');
    await pickLook();
    await button('先畫一版').click();
    await title('照你說的，先畫一版感覺',12000);
    await toSizes();
    await main.getByLabel('長（公尺）',{exact:true}).fill('5.6');
    await main.getByLabel('寬（公尺）',{exact:true}).fill('4.7');
    await main.getByLabel('窗戶',{exact:true}).selectOption('半窗');
    await button('畫出空間配置').click();
    let release;
    const wait = new Promise(resolve => { release = resolve; });
    await page.route('**/api/design-proposal',async route => {
      const request = route.request().postDataJSON();
      assert.equal(request.hasSofa,true);
      assert.equal(request.window,'半窗');
      await wait;
      await route.fulfill({json:{error:'timeout'}});
    },{times:1});
    const started = Date.now();
    await link('看 3D 並產生 AI 提案').click();
    const canvas = main.locator('.focus-scene-stage[data-ready="true"] canvas');
    await canvas.waitFor({timeout:30000});
    console.log(width + ' px AI 基本場景可見（單次 ms）', Date.now()-started);
    const original = await canvas.elementHandle();
    const plan = main.locator('.focus-scene-plan');
    const planMarkup = async () => decodeURIComponent(await plan.getAttribute('src'));
    assert.doesNotMatch(await planMarkup(), /書桌/);
    await button('放大 3D').click();
    await main.locator('.focus-result-info > summary').click();
    await main.getByText('正在產生 AI 提案…').waitFor();
    release();
    await button('重試 AI 提案').waitFor();
    await page.route('**/api/design-proposal', route => route.fulfill({
      json:{proposal:{palette:'warm',floor:'oak',desk:'window'}},
    }),{times:1});
    await button('重試 AI 提案').click();
    await button('預覽 AI 提案').waitFor();
    assert.doesNotMatch(await planMarkup(), /書桌/);
    await button('預覽 AI 提案').click();
    assert.match(await planMarkup(), /沙發/);
    assert.match(await planMarkup(), /書桌/);
    assert.ok(await canvas.evaluate((node,before) => node === before,original));
    assert.equal(await main.getByLabel('3D 縮放比例').textContent(),'125%');
    await snap('ai-living-preview');
    await button('取消預覽').click();
    assert.doesNotMatch(await planMarkup(), /書桌/);
    await button('預覽 AI 提案').click();
    await button('套用 AI 提案').click();
    await main.getByText('已套用 AI 提案。',{exact:true}).waitFor();
    await viewMode('平面').click();
    assert.match(await planMarkup(), /書桌/);
    assert.match(await planMarkup(), /沙發/);
    await snap('ai-living-applied');
  });

  await step('沒有程式錯誤', async () => {
    assert.equal(errors.length, 0, errors.join(' | '));
  });
  await context.close();
}

for (const viewport of [{width:320,height:720}, {width:375,height:812}, {width:768,height:1024}, {width:1024,height:768}, {width:1920,height:1080}]) {
  const page = await browser.newPage({viewport, reducedMotion:'reduce'});
  try {
    for (const route of ['entry', 'idea', 'refine', 'space', 'result', 'pricing', 'whole']) {
      await page.goto(base + '#' + route + '?project=oak');
      await page.locator('body[data-page="' + route + '"]').waitFor();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 1, route + ' 有水平捲動 ' + overflow + 'px');
    }
    console.log(viewport.width + ' px：主要頁面沒有水平溢位 通過');
  } catch (error) {
    failures.push(viewport.width + ' px：' + error.message);
  } finally {
    await page.close();
  }
}

await browser.close();
if (failures.length) {
  console.error('\n' + failures.length + ' 項失敗：\n' + failures.join('\n'));
  process.exit(1);
}
console.log('\n全部通過');
