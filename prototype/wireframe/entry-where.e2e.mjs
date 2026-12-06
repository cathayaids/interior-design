// 12/06 B0 首頁 → B1 選格局 (boards NH0_Home／NMH0_Home, NE_Entry／NM01_Entry, NE_Local／NMS1_Local, NMS1_Mine).
// Every way in ends on the style step with the same home holding its rooms, size and house condition. The AI services
// are answered here; nothing is sent anywhere. Synthetic homes only, in a fresh browser profile.
//   node prototype/wireframe/entry-where.e2e.mjs http://127.0.0.1:5173/ [desktop|phone|both]
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { planResponseFromAnalysis } from '../fast-route/lib/plan.js';
import { SAMPLE_PLAN_ANALYSIS } from '../fast-route/lib/quick-plan.js';
import { fakeUnderstand } from './fixtures/generate-fixture.mjs';

const base = process.argv[2] ?? 'http://127.0.0.1:5173/';
const which = process.argv[3] ?? 'both';
const at = (path, hash) => base + path + hash;
const stored = (page, id) => page.evaluate(async id => { await window.draftStore.idle(); return window.draftStore.read(id); }, id);
const projectOf = page => new URLSearchParams(new URL(page.url()).hash.split('?')[1] ?? '').get('project');
const picture = readFileSync(new URL('./imagery/hq-study.jpg', import.meta.url));

async function run(mode) {
  const phone = mode === 'phone';
  const browser = await chromium.launch();
  const context = await browser.newContext({viewport:phone ? {width:390, height:844} : {width:1440, height:900}, hasTouch:phone, reducedMotion:'reduce'});
  const reads = [];
  await context.route('**/api/read-plan', route => { reads.push(1); return route.fulfill({json:planResponseFromAnalysis(SAMPLE_PLAN_ANALYSIS)}); });
  await context.route('**/api/generate-space', route => {
    const body = route.request().postDataJSON();
    return body.step === 'understand' ? route.fulfill({json:fakeUnderstand(body.idea)}) : route.fulfill({status:503, json:{error:'unavailable'}});
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && !/503/.test(message.text())) errors.push('console: ' + message.text()); });
  const main = page.locator('main');
  const pressed = async locator => (await locator.getAttribute('aria-pressed')) === 'true';
  const layoutCard = name => main.getByRole('group', {name:'整層格局'}).getByRole('button', {name, exact:true});
  const roomCard = name => main.getByRole('group', {name:'只做一間'}).getByRole('button', {name, exact:true});
  const chip = name => main.locator('.where-chips').getByRole('button', {name, exact:true});
  const age = name => main.locator('.where-age').getByRole('button', {name, exact:true});
  const tab = name => main.locator('.where-tabs').getByRole('button', {name, exact:true});
  const next = () => main.getByRole('button', {name:'下一步：挑風格'});
  const facts = () => main.locator('.quick-read-facts').innerText();
  const step = async (name, body) => {
    try { await body(); console.log('PASS', mode, name); }
    catch (error) { console.log('FAIL', mode, name); throw error; }
  };
  try {
    await step('B0：一句話、一個開始設計、我的家；風格帶用原創風格圖', async () => {
      await page.goto(at('?flow=quick', '#entry'));
      await main.getByRole('heading', {level:1, name:/^一分鐘，\s*看見你家\s*裝好的樣子。$/}).waitFor();
      const start = main.getByRole('link', {name:'開始設計'});
      assert.equal(await start.getAttribute('href'), '#where');
      assert.equal(await main.getByRole('link', {name:'我的家', exact:true}).getAttribute('href'), '#homes');
      assert.equal(await main.getByText('免費・不用登入').count(), 1);
      if (!phone) {
        assert.equal(await main.getByRole('link', {name:'方案', exact:true}).getAttribute('href'), '#pricing');
        const how = main.getByRole('button', {name:'怎麼運作'});
        await how.click();
        await main.getByRole('dialog', {name:'要生成 3D，只需要三件事'}).waitFor();
        assert.equal(await how.getAttribute('aria-expanded'), 'true');
        await page.keyboard.press('Escape');
        await main.getByRole('dialog').waitFor({state:'hidden'});
        assert.equal(await how.evaluate(node => document.activeElement === node), true, 'focus goes back to 怎麼運作');
      }
      const tiles = main.getByRole('list', {name:'風格'}).getByRole('listitem');
      assert.equal(await tiles.count(), 12, 'the looks the style page offers');
      assert.match(await main.locator('.home0-styles > p').innerText(), /^12 種風格/);
      assert.ok(await main.locator('.home0-tile img').first().evaluate(img => img.decode().then(() => img.naturalWidth > 0)), 'the pictures load');
      assert.equal(await main.locator('.home0-model svg').count(), 2, 'the white model and its painted copy');
      await start.click();
      await page.waitForFunction(() => location.hash.startsWith('#where'));
    });

    let floorHome;
    await step('B1 整層：六種格局、大約幾坪、屋況；下一步到挑風格，格局與坪數接進同一案', async () => {
      await main.getByRole('heading', {level:1, name:'你要設計哪裡？'}).waitFor();
      if (phone) assert.equal(await pressed(tab('整層')), true);
      assert.deepEqual(await main.getByRole('group', {name:'整層格局'}).getByRole('button').allInnerTexts(), ['套房', '1房1廳', '2房1廳', '2房2廳', '3房2廳', '4房以上']);
      assert.equal(await pressed(layoutCard('2房1廳')), true, 'the board\'s first pick');
      assert.equal(await pressed(chip('25 坪')), true);
      assert.equal(await pressed(age('中古屋')), true);
      assert.deepEqual(await main.locator('.where-chips button').allInnerTexts(), ['20 坪', '25 坪', '30 坪', '35+']);
      if (!phone) assert.match(await main.locator('.where-plan svg').getAttribute('aria-label'), /2房1廳的常見格局：客廳、廚房、衛浴、主臥、次臥/);
      await layoutCard('3房2廳').click();
      assert.equal(await pressed(chip('35 坪')), true, 'another layout starts at its own second size');
      await chip('40 坪').click();
      await age('新成屋').click();
      assert.equal(await pressed(age('新成屋')), true);
      await next().click();
      await page.waitForFunction(() => location.hash.startsWith('#pick?'));
      floorHome = projectOf(page);
      assert.match(await facts(), /選了：3 房 2 廳・約 40 坪/);
      assert.deepEqual(await main.locator('.quick-room span').allTextContents(), ['主臥', '次臥', '小臥室', '客廳', '餐廳', '廚房', '衛浴']);
      assert.equal(await main.getByRole('button', {name:'變成 3D'}).getAttribute('aria-disabled'), null, 'ready for the style step');
      const record = await stored(page, floorHome);
      assert.deepEqual(record.draft.entry, {path:'preset', layout:'3r2l', ping:40});
      assert.equal(record.draft.houseAge, '新成屋');
      assert.equal(record.draft.quickDesign, true);
      assert.equal(record.draft.homeModel?.source?.kind, 'plan', 'the layout is a measured plan');
    });

    await step('返回 B1 改選：原選擇保留，改坪數仍是同一案', async () => {
      await main.getByRole('link', {name:'改選格局'}).click();
      await page.waitForFunction(id => location.hash === '#where?project=' + id, floorHome);
      assert.equal(await pressed(layoutCard('3房2廳')), true);
      assert.equal(await pressed(chip('40 坪')), true);
      assert.equal(await pressed(age('新成屋')), true);
      await chip('45+').focus();
      await page.keyboard.press('Enter');
      assert.equal(await pressed(chip('45+')), true);
      assert.equal(await chip('45+').evaluate(node => document.activeElement === node), true, 'the keyboard stays on the chip pressed');
      await next().click();
      await page.waitForFunction(() => location.hash.startsWith('#pick?'));
      assert.equal(projectOf(page), floorHome, 'the same home');
      assert.match(await facts(), /約 45 坪/);
      assert.deepEqual((await stored(page, floorHome)).draft.entry, {path:'preset', layout:'3r2l', ping:45});
      // The browser's back button comes to this home's B1, so 下一步 again does not start a second home.
      await page.goBack();
      await page.waitForFunction(id => location.hash === '#where?project=' + id, floorHome);
      await next().click();
      await page.waitForFunction(() => location.hash.startsWith('#pick?'));
      assert.equal(projectOf(page), floorHome);
      await page.evaluate(() => window.draftStore.idle());
      const presets = await page.evaluate(() => new Promise((done, fail) => {
        const open = indexedDB.open('interior-design.drafts');
        open.onerror = () => fail(open.error);
        open.onsuccess = () => {
          const all = open.result.transaction('projects').objectStore('projects').getAll();
          all.onsuccess = () => { open.result.close(); done(all.result.filter(record => record.draft?.entry?.path === 'preset').length); };
        };
      }));
      assert.equal(presets, 1, 'one home from B1');
    });

    await step('B1′ 只做一間：選空間與多大，下一步到挑風格', async () => {
      await page.goto(at('?flow=quick', '#where'));
      if (phone) await tab('一間').click();
      await roomCard('衛浴').click();
      assert.equal(await pressed(roomCard('衛浴')), true);
      assert.deepEqual(await main.locator('.where-chips button').allInnerTexts(), ['1.5 坪', '2 坪', '3+']);
      assert.equal(await pressed(chip('2 坪')), true);
      if (!phone) await main.locator('.where-panel').getByText('只做這一間').waitFor();
      assert.equal(await pressed(age('新成屋')), true, 'the house condition picked on this visit stays');
      await age('中古屋').click();
      await chip('3+').click();
      await next().click();
      await page.waitForFunction(() => location.hash.startsWith('#pick?'));
      const id = projectOf(page);
      assert.notEqual(id, floorHome, 'a new home');
      assert.deepEqual(await main.locator('.quick-room span').allTextContents(), ['衛浴']);
      assert.match(await main.locator('.quick-room small').innerText(), /約 3(\.\d)? 坪/);
      await main.getByText('依你選的大小排這一間。').waitFor();
      const record = await stored(page, id);
      assert.deepEqual(record.draft.entry, {path:'room', room:'衛浴', ping:3});
      assert.equal(record.draft.houseAge, '中古屋');
      // The owner's own plan replaces the room picked: it is no longer a B1 pick, so 改選格局 cannot overwrite it.
      await main.getByLabel('換成我家的平面圖').setInputFiles({name:'my-plan.jpg', mimeType:'image/jpeg', buffer:picture});
      await page.waitForFunction(() => /讀到：/.test(document.querySelector('.quick-read-facts')?.textContent ?? ''));
      assert.equal(await main.getByRole('link', {name:'改選格局'}).count(), 0);
      await page.waitForFunction(async id => (await window.draftStore.read(id))?.draft.entry?.path === 'plan', id);
      reads.length = 0;
    });

    await step('B1″ 我有圖：上傳平面圖照舊讀圖，接進同一案', async () => {
      await page.goto(at('?flow=quick', '#where'));
      if (phone) { await tab('我有圖').click(); assert.equal(await next().count(), 0, 'no 下一步 for my own plan'); }
      await main.getByLabel('上傳平面圖').setInputFiles({name:'plan.jpg', mimeType:'image/jpeg', buffer:picture});
      await page.waitForFunction(() => location.hash.startsWith('#pick?'));
      await main.locator('.quick-read-facts').waitFor();
      assert.match(await facts(), /讀到：2 房 1 廳/);
      assert.equal(reads.length, 1);
      const record = await stored(page, projectOf(page));
      assert.deepEqual(record.draft.entry, {path:'plan'});
      assert.equal(record.draft.houseAge ?? null, null, 'not asked on this way, so the home keeps its default');
    });

    await step('B1″ 說一句：讀句子後到 B′ 挑風格', async () => {
      await page.goto(at('?flow=quick', '#where'));
      if (phone) await tab('我有圖').click();
      await main.getByRole('button', {name:'說一句'}).click();
      const field = main.getByRole('textbox', {name:'想設計什麼空間？', exact:true});
      await field.fill('我想設計兩房一廳的房子');
      await field.press('Enter');
      await page.waitForFunction(() => location.hash.startsWith('#heard?'));
      await main.locator('.quick-text-said').getByText('要設計：主臥、次臥、客廳、廚房、衛浴。').waitFor();
      const record = await stored(page, projectOf(page));
      assert.equal(record.draft.quickDesign, true);
      assert.deepEqual(record.draft.entry, {path:'say'});
    });

    await step('舊路徑入口：範例平面圖、逛風格範例、?flow=generative 的舊首頁', async () => {
      await page.goto(at('?flow=quick', '#where'));
      if (phone) await tab('我有圖').click();
      assert.equal(await main.getByRole('link', {name:'逛風格範例'}).getAttribute('href'), '#browse');
      await main.getByRole('button', {name:'先用範例平面圖試試'}).click();
      await page.waitForFunction(() => location.hash.startsWith('#pick?'));
      assert.match(await facts(), /讀到：2 房 1 廳.*範例平面圖/s);
      await page.goto(at('?flow=generative', '#entry'));
      await main.getByRole('heading', {level:1, name:/^把家的想像，\s*變成真的。$/}).waitFor();
    });

    await step('回首頁：B1 的圖示回 B0', async () => {
      await page.goto(at('?flow=quick', '#where'));
      await main.getByRole('link', {name:'回首頁'}).click();
      await main.getByRole('heading', {level:1, name:/^一分鐘/}).waitFor();
    });

    for (const viewport of phone ? [{width:320, height:640}] : [{width:768, height:1024}, {width:1920, height:1080}]) {
      await step('沒有水平捲動 ' + viewport.width, async () => {
        await page.setViewportSize(viewport);
        for (const hash of ['#entry', '#where']) {
          await page.goto('about:blank');
          await page.goto(at('?flow=quick', hash));
          await main.locator(hash === '#entry' ? '.home0' : '.where').waitFor();
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
          assert.ok(overflow <= 1, hash + ' 有水平捲動 ' + overflow + 'px');
        }
      });
    }
    await step('沒有程式錯誤', async () => assert.deepEqual(errors, []));
  } finally {
    await page.evaluate(() => sessionStorage.removeItem('interior-design.flow')).catch(() => {});
    await browser.close();
  }
}

for (const mode of which === 'both' ? ['desktop', 'phone'] : [which]) await run(mode);
