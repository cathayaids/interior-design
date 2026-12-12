// 12/06 B0 首頁 → B1 選格局 (boards NH0_Home／NMH0_Home, NE_Entry／NM01_Entry, NE_Local／NMS1_Local, NMS1_Mine).
// Every way in ends on the style step with the same home holding its rooms, size and house condition. The AI services
// are answered here; nothing is sent anywhere. Synthetic homes only, in a fresh browser profile.
//   node prototype/wireframe/entry-where.e2e.mjs http://127.0.0.1:5173/ [desktop|phone|both]
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { chromium, webkit } from 'playwright';
import { generativeInput } from '../fast-route/lib/generative-design.js';
import { planResponseFromAnalysis } from '../fast-route/lib/plan.js';
import { SAMPLE_PLAN_ANALYSIS } from '../fast-route/lib/quick-plan.js';
import { STYLE_CATEGORIES } from '../fast-route/lib/style-cases.js';
import { fakeGenerate, fakeUnderstand } from './fixtures/generate-fixture.mjs';

// The old AI-generated wall photos (user 12/09: real photos only); real ones get other names in the same folder.
const generatedPhotos = 'imagery/styles/(' + STYLE_CATEGORIES.map(category => category.photo).join('|') + ')-';

const base = process.argv[2] ?? 'http://127.0.0.1:5173/';
const which = process.argv[3] ?? 'both';
const at = (path, hash) => base + path + hash;
const stored = (page, id) => page.evaluate(async id => { await window.draftStore.idle(); return window.draftStore.read(id); }, id);
const projectOf = page => new URLSearchParams(new URL(page.url()).hash.split('?')[1] ?? '').get('project');
const picture = readFileSync(new URL('./imagery/hq-study.jpg', import.meta.url));

async function run(mode) {
  const phone = mode === 'phone';
  const browser = await (phone ? webkit : chromium).launch();
  const context = await browser.newContext({viewport:phone ? {width:390, height:844} : {width:1440, height:900}, hasTouch:phone, reducedMotion:'reduce'});
  const reads = [];
  const drawings = [];
  let failRead = false;
  await context.route('**/api/read-plan', route => {
    reads.push(1);
    return failRead ? route.fulfill({status:503, json:{error:'unavailable'}})
      : route.fulfill({json:planResponseFromAnalysis(SAMPLE_PLAN_ANALYSIS)});
  });
  await context.route('**/api/generate-space', route => {
    const body = route.request().postDataJSON();
    if (body.step === 'understand') return route.fulfill({json:fakeUnderstand(body.idea)});
    drawings.push(body);
    if (!generativeInput(body)) return route.fulfill({status:400, json:{error:'input'}});
    const result = fakeGenerate(body);
    return route.fulfill({json:{...result, homeModel:body.conditions.homeModel ?? result.homeModel}});
  });
  const page = await context.newPage();
  const errors = [];
  let offlineCheck = false;
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (offlineCheck && /\.(?:jpe?g|webp)$/.test(message.location().url) &&
      /INTERNET_DISCONNECTED|Internet connection appears to be offline/i.test(message.text())) return;
    if (message.type() === 'error' && !/503/.test(message.text())) errors.push('console: ' + message.text() + ' ' + message.location().url);
  });
  const main = page.locator('main');
  const pressed = async locator => (await locator.getAttribute('aria-pressed')) === 'true';
  const layoutCard = name => main.getByRole('group', {name:'整層格局'}).getByRole('button', {name, exact:true});
  const roomCard = name => main.getByRole('group', {name:'只做一間'}).getByRole('button', {name, exact:true});
  const chip = name => main.locator('.where-chips').getByRole('button', {name, exact:true});
  const age = name => main.locator('.where-age').getByRole('button', {name, exact:true});
  const tab = name => main.locator('.where-tabs').getByRole('button', {name, exact:true});
  const next = () => main.getByRole('button', {name:'下一步：挑風格'});
  const facts = () => main.locator('.quick-read-facts').innerText();
  const styleRooms = async () => {
    const items = main.locator('.category-styles-layout li');
    await items.first().waitFor({state:'attached'});
    return items.allTextContents();
  };
  const step = async (name, body) => {
    try { await body(); console.log('PASS', mode, name); }
    catch (error) { console.log('FAIL', mode, name); throw error; }
  };
  try {
    await step('B1 不搶先下載其他流程的風格原圖', async () => {
      const photos = [];
      const track = request => {
        const path = new URL(request.url()).pathname;
        if (/\/imagery\/.*\.(?:jpe?g|webp)$/.test(path)) photos.push(path);
      };
      page.on('request', track);
      try {
        await page.goto(at('?flow=quick', '#where'), {waitUntil:'networkidle'});
        await next().waitFor();
        assert.deepEqual(photos, []);
      } finally {
        page.off('request', track);
      }
    });

    await step('B0：一句話、一個開始設計、我的家；示意的同一個家，木質、北歐、侘寂與還有 18 種', async () => {
      await page.goto(at('?flow=quick', '#entry'));
      await main.getByRole('heading', {level:1, name:/^一分鐘，\s*看見你家\s*裝好的樣子。$/}).waitFor();
      const start = main.getByRole('link', {name:'開始設計'});
      assert.equal(await start.getAttribute('href'), '#where');
      assert.equal(await main.getByRole('link', {name:'我的家', exact:true}).getAttribute('href'), '#homes');
      assert.equal(await main.getByText('免費・不用登入').count(), 1);
      const pricing = main.getByRole('link', {name:'方案', exact:true});
      if (phone) assert.equal(await pricing.isVisible(), false, 'the board has no 方案 on phones');
      else assert.equal(await pricing.getAttribute('href'), '#pricing');
      for (const gone of ['怎麼運作']) assert.equal(await main.getByText(gone).count(), 0, gone + ' is gone');
      assert.equal(await main.locator('video, .home0-styles, .home0-steps').count(), 0);
      const scene = main.getByRole('img', {name:/^示意：同一個兩房一廳的家/});
      assert.equal(await scene.locator('img.home0-layer').count(), 3);
      assert.equal(await scene.locator('.home0-tag').innerText(), '示意');
      assert.deepEqual((await scene.locator('.home0-looks > span').allInnerTexts()).map(text => text.trim()), ['木質', '北歐', '侘寂', '還有 18 種']);
      await page.waitForFunction(() => document.querySelectorAll('img.home0-layer[srcset]').length === 3);
      assert.ok(await scene.locator('img.home0-layer').evaluateAll(images => Promise.all(images.map(image => image.decode().then(() => image.naturalWidth > 0)))
        .then(loaded => loaded.every(Boolean))), 'the three pictures load');
      await start.click();
      await page.waitForFunction(() => location.hash.startsWith('#where'));
    });

    let floorHome;
    await step('B1 整層：六種格局、大約幾坪、屋況；下一步到挑風格，格局與坪數接進同一案', async () => {
      await main.getByRole('heading', {level:1, name:'你要設計哪裡？'}).waitFor();
      if (phone) assert.equal(await pressed(tab('整層')), true);
      assert.deepEqual((await main.getByRole('group', {name:'整層格局'}).getByRole('button').allInnerTexts()).map(text => text.trim()),
        ['套房', '1房1廳', '2房1廳', '2房2廳', '3房2廳', '4房以上']);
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
      await page.waitForFunction(() => location.hash.startsWith('#styles?'));
      floorHome = projectOf(page);
      await main.locator('.category-styles-header').getByText(/3房2廳・約 40 坪/).waitFor();
      assert.deepEqual(await styleRooms(), ['主臥', '次臥', '小臥室', '客廳', '餐廳', '廚房', '衛浴']);
      assert.ok(await main.getByRole('button', {name:'變成 3D'}).isDisabled(), 'first pick at least one style');
      const record = await stored(page, floorHome);
      assert.deepEqual(record.draft.entry, {path:'preset', layout:'3r2l', ping:40, label:'3房2廳・約 40 坪'});
      assert.equal(record.draft.houseAge, '新成屋');
      assert.equal(record.draft.quickDesign, true);
      assert.equal(record.draft.homeModel?.source?.kind, 'preset', 'the layout is an estimate');
    });

    await step('返回 B1 改選：原選擇保留，改坪數仍是同一案', async () => {
      await main.getByRole('link', {name:/改格局/}).click();
      await page.waitForFunction(id => location.hash === '#where?project=' + id, floorHome);
      assert.equal(await pressed(layoutCard('3房2廳')), true);
      assert.equal(await pressed(chip('40 坪')), true);
      assert.equal(await pressed(age('新成屋')), true);
      await chip('45+').focus();
      await page.keyboard.press('Enter');
      assert.equal(await pressed(chip('45+')), true);
      assert.equal(await chip('45+').evaluate(node => document.activeElement === node), true, 'the keyboard stays on the chip pressed');
      await next().click();
      await page.waitForFunction(() => location.hash.startsWith('#styles?'));
      assert.equal(projectOf(page), floorHome, 'the same home');
      await main.locator('.category-styles-header').getByText(/約 45 坪以上/).waitFor();
      assert.equal((await stored(page, floorHome)).draft.entry.ping, 45);
      // The browser's back button comes to this home's B1, so 下一步 again does not start a second home.
      await page.goBack();
      await page.waitForFunction(id => location.hash === '#where?project=' + id, floorHome);
      await next().click();
      await page.waitForFunction(() => location.hash.startsWith('#styles?'));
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

    await step('B3/B4：套用原創圖對應風格，同案保留七房格局', async () => {
      const before = await stored(page, floorHome);
      await main.getByRole('button', {name:'侘寂', exact:true}).click();
      await main.getByRole('button', {name:'北歐', exact:true}).click();
      await main.getByRole('button', {name:'變成 3D'}).click();
      await page.waitForFunction(() => location.hash.startsWith('#result?'));
      assert.equal(projectOf(page), floorHome);
      assert.equal(drawings.length, 1);
      assert.deepEqual(drawings[0].styles.map(style => style.index), [12,13]);
      assert.deepEqual(drawings[0].conditions.homeModel, before.draft.homeModel);
      assert.deepEqual((await stored(page, floorHome)).draft.homeModel, before.draft.homeModel);
    });

    await step('我的家：剛做好的家在清單裡，重新打開是同一案、同一份 3D，不再送生成', async () => {
      const result = page.url();
      const made = (await stored(page, floorHome)).draft;
      await page.goto(at('?flow=quick', '#homes'));
      const card = main.locator(`.home-project[data-id="${floorHome}"]`);
      await card.getByRole('link').first().click();
      await page.waitForFunction(id => location.hash.startsWith('#home?') && location.hash.includes('project=' + id), floorHome);
      await page.goto(result);
      await page.waitForFunction(() => location.hash.startsWith('#result?'));
      assert.equal(projectOf(page), floorHome);
      assert.equal(drawings.length, 1, 'reopening does not draw again');
      const reopened = (await stored(page, floorHome)).draft;
      assert.deepEqual([reopened.homeModel, reopened.styles], [made.homeModel, made.styles], 'the same 3D home and styles');
    });

    await step('短視窗挑風格保持捲動，途中斷線也接住同一次點擊', async () => {
      const viewport = page.viewportSize();
      if (!phone) await page.setViewportSize({...viewport, height:440});
      await page.goto(at('?flow=quick', '#where'));
      await next().click();
      await page.waitForFunction(() => location.hash.startsWith('#styles?'));
      if (!phone) {
        const choices = main.locator('.category-styles-choices');
        // Photos below the fold have no src until they come near (the tiles keep their size either way).
        await choices.locator('img[src]').evaluateAll(images => Promise.all(images.map(image => image.decode())));
        const end = await choices.evaluate(node => { node.scrollTop = node.scrollHeight; return node.scrollTop; });
        assert.ok(end > 0, 'there is a short-window scroller');
        const country = choices.getByRole('button', {name:'鄉村', exact:true});
        await country.click();
        assert.equal(await pressed(country), true);
        assert.equal(await choices.evaluate(node => node.scrollTop), end, 'selection stays in the same part of the list');
      }
      const look = main.getByRole('button', {name:'侘寂', exact:true});
      await look.scrollIntoViewIfNeeded();
      const box = await look.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.evaluate(() => window.dispatchEvent(new Event('offline')));
      await page.mouse.up();
      assert.equal(await pressed(look), true, 'redraw preserves the pressed card until the click arrives');
      await main.getByRole('button', {name:'北歐', exact:true}).click();
      const another = main.getByRole('button', {name:'日式', exact:true});
      if (phone) await another.click();
      const extra = main.getByRole('button', {name:'木質', exact:true});
      await extra.click();
      assert.equal(await pressed(extra), false);
      assert.equal(await main.locator('#category-style-status').textContent(), '已選三個風格，請先取消一個。');
      await page.setViewportSize(viewport);
    });

    await step('另一個分頁改變風格順序時仍能取消按住的風格', async () => {
      await page.goto(at('?flow=quick', '#where'));
      await next().click();
      await page.waitForFunction(() => location.hash.startsWith('#styles?'));
      const current = main.getByRole('button', {name:'北歐', exact:true});
      await main.getByRole('button', {name:'侘寂', exact:true}).click();
      await current.click();
      await page.evaluate(() => window.draftStore.idle());
      const other = await context.newPage();
      try {
        await other.goto(page.url());
        await other.locator('#category-style-status').filter({hasText:/^已選 2$/}).waitFor();
        await current.scrollIntoViewIfNeeded();
        const imageBox = await current.locator('.category-look-visual').boundingBox();
        await page.mouse.move(imageBox.x + imageBox.width / 2, imageBox.y + imageBox.height / 2);
        await page.mouse.down();
        await other.getByRole('button', {name:'侘寂', exact:true}).click();
        await current.locator('.category-look-check').filter({hasText:/^1$/}).waitFor();
        await page.mouse.up();
        assert.equal(await pressed(current), false);
      } finally {
        await other.close();
      }
    });

    // QA 5a23149：選了風格後重畫整面牆，之後滑到的照片停在模糊色塊（21 張只載入 9–12 張）。材質板的貼圖也一樣。
    await step('選了一個風格後往下滑，21 張照片都會載入', async () => {
      await page.goto(at('?flow=quick', '#where'));
      await next().click();
      await page.waitForFunction(() => location.hash.startsWith('#styles?'));
      const tiles = main.locator('.category-look');
      assert.equal(await tiles.count(), 21);
      await tiles.first().click();
      await main.locator('#category-style-status').filter({hasText:/^已選 1$/}).waitFor();
      // Down the wall the way a thumb or a wheel does: a screen at a time, over the wall (on a desktop the wall scrolls
      // in its own column, the page on a phone).
      const atBottom = () => page.evaluate(() => { const wall = document.querySelector('.category-styles-choices');
        const own = wall && wall.scrollHeight > wall.clientHeight + 2;
        return own ? wall.scrollTop + wall.clientHeight >= wall.scrollHeight - 2 : innerHeight + scrollY >= document.documentElement.scrollHeight - 2; });
      const box = await main.locator('.category-styles-choices').boundingBox();
      await page.mouse.move(box.x + box.width / 2, Math.min(box.y + box.height / 2, (phone ? 844 : 900) / 2));
      for (let i = 0; i < 30 && !(await atBottom()); i++) {
        await page.mouse.wheel(0, Math.round((phone ? 844 : 900) * 0.8));
        await page.waitForTimeout(150);
      }
      await page.waitForFunction(() => [...document.querySelectorAll('.category-look img')].every(image => image.complete && image.naturalWidth > 0),
        null, {timeout:15000}).catch(() => {});
      // A card is a real room photo, or a material board of five textures where the room has none.
      const [shown, all] = await tiles.locator('img').evaluateAll(images => [images.filter(image => image.complete && image.naturalWidth > 0).length, images.length]);
      const photos = await tiles.locator('.category-look-photo').count(), boards = await tiles.locator('.category-look-board').count();
      assert.ok(photos > 0 && photos + boards === 21 && all === photos + boards * 5, `照片 ${photos}、材質板 ${boards}、圖 ${all}`);
      assert.equal(shown, all, `選了一個後滑到底，載入 ${shown}／${all} 張`);
      await tiles.first().click();
    });

    // 12/09 (photo-audit.md §4, IKEA layout): equal cards, the name in one line under the picture, ranked for the room.
    await step('挑風格：每張卡一樣大、名稱在圖下面，衛浴先列最適合衛浴的', async () => {
      const wall = async room => {
        await page.goto(at('?flow=quick', '#where'));
        // The page does not reload between steps, so the choice is made each time: a room, or a whole-home layout.
        if (phone) await tab(room ? '一間' : '整層').click();
        await (room ? roomCard(room) : layoutCard('2房1廳')).click();
        await next().click();
        await page.waitForFunction(() => location.hash.startsWith('#styles?'));
        await main.locator('.category-look').first().waitFor();
        return main.locator('.category-look').evaluateAll((cards, oldPhotos) => cards.map(card => {
          const visual = card.querySelector('.category-look-visual').getBoundingClientRect();
          const name = card.querySelector('strong'), box = name.getBoundingClientRect(), outer = card.getBoundingClientRect();
          const blurb = card.querySelector('.category-look-blurb'), line = blurb?.getBoundingClientRect();
          return {name:name.textContent, size:visual.width.toFixed(1) + '×' + visual.height.toFixed(1), ratio:visual.width / visual.height, left:Math.round(visual.left),
            card:outer.width.toFixed(1) + '×' + outer.height.toFixed(1),
            // IKEA's room grid (user 12/09): the name in black under the picture, one line; one line of description under it.
            under:box.width > 0 && box.top >= visual.bottom && box.height < 30 && getComputedStyle(name).color === 'rgb(31, 29, 26)',
            blurb:blurb?.textContent ?? '', oneLine:Boolean(line) && line.height < 24 && blurb.scrollWidth <= blurb.clientWidth,
            family:card.querySelector('[id^="look-family-"]')?.textContent ?? '',
            generated:[...card.querySelectorAll('img')].some(image => new RegExp(oldPhotos).test(image.src || image.dataset.src || '')),
            photo:(card.querySelector('.category-look-photo')?.dataset.src ?? card.querySelector('.category-look-photo')?.src ?? '').replace(/^.*\/assets\/rooms\//, '')};
        }), generatedPhotos);
      };
      const bath = await wall('衛浴');
      assert.equal(bath.length, 21);
      assert.deepEqual([...new Set(bath.map(card => card.size))].length, 1, `圖框尺寸：${[...new Set(bath.map(card => card.size))].join('、')}`);
      assert.ok(Math.abs(bath[0].ratio - 1.6) < 0.01, `16:10，實際 ${bath[0].ratio}`);
      assert.deepEqual([...new Set(bath.map(card => card.card))].length, 1, `卡片尺寸：${[...new Set(bath.map(card => card.card))].join('、')}`);
      if (phone) assert.equal(new Set(bath.map(card => card.left)).size, 2, '手機兩欄');
      assert.deepEqual(bath.filter(card => !card.under).map(card => card.name), [], '名稱黑字一行，在圖下面');
      assert.deepEqual(bath.filter(card => !card.blurb || !card.oneLine).map(card => card.name), [], '每張一行說明，不被截斷');
      assert.ok(bath.every(card => card.family), '風格家族讀得到');
      // User 12/09: real photos only. The old AI-generated wall photos are not shown, on the cards or under 你選的.
      assert.deepEqual(bath.filter(card => card.generated).map(card => card.name), [], '卡片不用 AI 生成的舊照片');
      // 日式, the second card: 侘寂 is on a board in 衛浴 since Tech Lead's final pick.
      await main.locator('.category-look').nth(1).click();
      await main.locator('#category-style-status').filter({hasText:/^已選 1$/}).waitFor();
      assert.deepEqual(await main.locator('.category-styles-selection img').evaluateAll(images => images.map(image => image.src.replace(/^.*\/assets\/rooms\//, ''))),
        ['bath/japanese-800.webp'], '你選的用同一張衛浴照片，不用舊照片');
      await main.locator('.category-look').nth(1).click();
      assert.deepEqual(bath.slice(0, 8).map(card => card.name), ['侘寂', '日式', '簡約', '現代', '黑白', '輕奢', '度假', '粉色']);
      // Tech Lead's final pick (credits-ikea-v3, 12/10): 18 real 衛浴 photos (清新 cropped above a brand sticker); 3 on boards.
      assert.deepEqual(bath.filter(card => !card.photo).map(card => card.name), ['侘寂', '度假', '沈穩']);
      assert.ok(bath.every(card => !card.photo || card.photo.startsWith('bath/')), '衛浴的照片都是衛浴');
      assert.deepEqual(await main.locator('.category-look-tier h2').allInnerTexts().then(list => list.map(text => text.replace(/\s+/g, ''))),
        ['最適合衛浴8', '也適合衛浴6', '其他風格7']);
      const living = await wall('客廳');
      assert.deepEqual(living.slice(0, 3).map(card => card.name), ['侘寂', '日式', '北歐']);
      assert.equal(living.at(-1).name, '鄉村', '鄉村 is the one style not suited to a living room');
      // 客廳: 18 photos; 日式, 現代 (the Owner dropped it) and 黑白 are on boards.
      assert.deepEqual(living.filter(card => !card.photo).map(card => card.name).sort(), ['日式', '現代', '黑白'].sort());
      // A whole home (no single room): the first six mix the families, light, dark and colour (Owner 12/09, QA 52fbcdb P2).
      const home = await wall(null);
      assert.ok((await styleRooms()).length > 1, 'a whole home');
      const firstSix = home.slice(0, 6);
      // They are all ◎ (15 cards in that tier), so the mix is checked across families.
      assert.ok(new Set(firstSix.map(card => card.family)).size >= 3, `整戶前 6 張混到至少三個家族：${firstSix.map(card => card.name + '/' + card.family).join('、')}`);
      assert.equal(home.length, 21);
      assert.deepEqual(home.filter(card => card.generated).map(card => card.name), [], '整戶也不用舊照片');
      assert.ok(home.every(card => !card.photo || card.photo.startsWith('living/')), '整戶用客廳的照片');
      console.log(`  整戶前 6：${firstSix.map(card => card.name + '（' + card.family + '）').join('、')}`);
      console.log(`  衛浴前 8：${bath.slice(0, 8).map(card => card.name).join('、')}；圖框 ${bath[0].size}`);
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
      await chip('1.5 坪').click();
      await next().click();
      await page.waitForFunction(() => location.hash.startsWith('#styles?'));
      const id = projectOf(page);
      assert.notEqual(id, floorHome, 'a new home');
      assert.deepEqual(await styleRooms(), ['衛浴']);
      if (!phone) await main.getByText('依選定坪數暫估').waitFor();
      const record = await stored(page, id);
      assert.deepEqual(record.draft.entry, {path:'room', room:'衛浴', ping:1.5, label:'衛浴・約 1.5 坪'});
      assert.equal(record.draft.houseAge, '中古屋');
      const size = record.draft.spaces[0];
      assert.equal(Math.round(Number(size.w) * Number(size.d) / 3.305785 * 10) / 10, 1.5);
      // The owner's own plan replaces the room picked: it is no longer a B1 pick, so 改選格局 cannot overwrite it.
      if (!phone) await main.getByLabel('換成我家的平面圖').setInputFiles({name:'my-plan.jpg', mimeType:'image/jpeg', buffer:picture});
      else {
        await main.getByRole('link', {name:/改格局/}).click();
        await tab('我有圖').click();
        await main.getByLabel('上傳平面圖').setInputFiles({name:'my-plan.jpg', mimeType:'image/jpeg', buffer:picture});
      }
      await page.waitForFunction(() => /讀到：/.test(document.querySelector('.quick-read-facts')?.textContent ?? ''));
      assert.equal(await main.getByRole('link', {name:'改選格局'}).count(), 0);
      assert.equal(projectOf(page), id);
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
      const before = drawings.length;
      await main.getByLabel('照這張找').setInputFiles({name:'inspiration.jpg', mimeType:'image/jpeg', buffer:picture});
      const options = main.getByRole('group', {name:'照片色調推薦'}).getByRole('button');
      await options.first().waitFor();
      assert.equal(await options.count(),3);
      await options.first().click();
      assert.equal(await options.first().getAttribute('aria-pressed'),'true');
      assert.equal(drawings.length,before);
      assert.deepEqual((await stored(page, projectOf(page))).draft.homeModel,record.draft.homeModel);
    });

    await step('B1″ 說一句：讀句子後到 B′ 挑風格', async () => {
      await page.goto(at('?flow=quick', '#where'));
      if (phone) await tab('我有圖').click();
      await main.getByRole('button', {name:'說一句'}).click();
      const field = main.getByRole('textbox', {name:'想設計什麼空間？', exact:true});
      await field.fill('我想設計兩房一廳的房子');
      await field.press('Enter');
      await page.waitForFunction(() => location.hash.startsWith('#styles?'));
      assert.deepEqual(await styleRooms(), ['主臥','次臥','客廳','廚房','衛浴']);
      const record = await stored(page, projectOf(page));
      assert.equal(record.draft.quickDesign, true);
      assert.deepEqual(record.draft.entry, {path:'say'});
    });

    // #171: a sentence with no room the reader knows printed "[object HTMLParagraphElement],[object HTMLFormElement]".
    await step('B1″ 說一句沒讀到房間：顯示「還不知道要設計哪個空間」與補充表單，沒有 [object …]', async () => {
      await page.goto(at('?flow=quick', '#where'));
      if (phone) await tab('我有圖').click();
      await main.getByRole('button', {name:'說一句'}).click();
      const field = main.getByRole('textbox', {name:'想設計什麼空間？', exact:true});
      await field.fill('我想把臥室改成日式的感覺');
      await field.press('Enter');
      const view = main.locator('.flow-quick-text');
      await view.getByText('還不知道要設計哪個空間。', {exact:true}).waitFor();
      const text = await view.innerText();
      assert.doesNotMatch(text, /\[object /, 'no stringified element');
      assert.doesNotMatch(text, /要設計：。/, 'no empty room list');
      assert.equal(await view.locator('form.flow-edit-idea').count(), 1, 'the clarify form is shown');
    });

    // #186: QA measured the 我聽懂的 plan at 390 px: room labels 6–9 px, the scale bar 7.8 px, 工作區 10.4 px.
    await step('B2 我聽懂的：四房兩廳加工作區，平面圖上每個字（房名、坪數、比例尺、工作區、入口）都 ≥ 11 px', async () => {
      await page.goto(at('?flow=generative', '#entry'));
      const field = main.getByRole('textbox', {name:'想設計什麼空間？', exact:true});
      await field.fill('四房兩廳，要有在家工作的位置');
      await main.getByRole('button', {name:'送出', exact:true}).click();
      const plan = main.locator('.concept-plan');
      await plan.waitFor({timeout:20000});
      // Measure the laid-out plan: Linux WebKit (CI) can report a zero-width drawing right after it appears, and a redraw
      // can replace it. Read until the drawing has a width and two reads a frame apart agree.
      const read = () => plan.evaluate(async svg => {
        await new Promise(requestAnimationFrame);
        const scale = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
        return [...svg.querySelectorAll('text')].map(t => ({cls:t.getAttribute('class'), text:t.textContent, px:parseFloat(t.getAttribute('font-size')) * scale}));
      });
      let texts = await read();
      for (let tries = 0, last = ''; tries < 40; tries++) {
        const key = JSON.stringify(texts);
        if (key === last && texts.length && texts[0].px > 0) break;
        last = key;
        await page.waitForTimeout(100);
        texts = await read();
      }
      for (const cls of ['cp-name', 'cp-area', 'cp-dim-text', 'cp-work', 'cp-entry']) assert.ok(texts.some(t => t.cls?.split(' ').includes(cls)), cls + ' is drawn');
      const small = texts.filter(t => t.px < 11).map(t => `${t.text} ${t.px.toFixed(1)} px`);
      assert.deepEqual(small, [], 'every text on the plan is at least 11 px');
    });

    await step('K3：讀圖失敗可在同案用最像的格局繼續，保留已選風格', async () => {
      failRead = true;
      await page.goto(at('?flow=quick', '#where'));
      if (phone) await tab('我有圖').click();
      await main.getByLabel('上傳平面圖').setInputFiles({name:'unclear.jpg', mimeType:'image/jpeg', buffer:picture});
      const closest = main.getByRole('button', {name:'用最像的格局繼續'});
      await closest.waitFor();
      assert.match(await main.locator('.state-card-closest').innerText(), /最像的：2房1廳・約 25 坪/);
      const id = projectOf(page);
      const beforeDrawings = drawings.length;
      const look = main.locator('.quick-look').first();
      const index = Number(await look.getAttribute('data-look'));
      await look.click();
      await closest.click();
      await page.waitForFunction(() => location.hash.startsWith('#styles?'));
      assert.equal((await stored(page, id)).draft.entry.layout, '2r1l');
      assert.equal(projectOf(page), id);
      const kept = main.getByRole('group', {name:'沿用已選風格'}).getByRole('button');
      assert.equal(await kept.getAttribute('aria-pressed'), 'true');
      assert.equal((await stored(page, id)).draft.designStyles[0].index, index);
      assert.equal(drawings.length, beforeDrawings);
      await kept.click();
      assert.ok(await main.getByRole('button', {name:'變成 3D'}).isDisabled());
      failRead = false;
    });

    await step('K3：離線時保留這次確認，恢復連線只送一筆', async () => {
      await page.goto(at('?flow=quick', '#where'));
      await next().click();
      await page.waitForFunction(() => location.hash.startsWith('#styles?'));
      const id = projectOf(page);
      await main.getByRole('button', {name:'侘寂',exact:true}).click();
      offlineCheck = true;
      await context.setOffline(true);
      const before = drawings.length;
      await main.getByRole('button', {name:'變成 3D'}).click();
      await main.getByRole('heading', {name:'網路斷了'}).waitFor();
      assert.equal(drawings.length,before);
      await context.setOffline(false);
      await page.waitForFunction(() => location.hash.startsWith('#result?'));
      offlineCheck = false;
      assert.equal(drawings.length,before + 1);
      assert.equal(projectOf(page),id);
    });

    await step('C2：同機巡拍保存後才用量好的尺寸，桌機顯示交接狀態', async () => {
      await page.goto(at('?flow=quick', '#where'));
      if (!phone) {
        await main.getByRole('button', {name:'拍一圈', exact:true}).click();
        await main.getByRole('heading', {name:'用手機拍一圈'}).waitFor();
        assert.equal(await main.getByRole('link', {name:/手機拍好了，挑風格/}).count(), 0);
        await main.getByRole('button', {name:/手機拍好了，挑風格/}).click();
        await main.getByText(/電腦接著做即將開放/).waitFor();
        return;
      }
      await tab('我有圖').click();
      await main.getByRole('button', {name:'人在現場：拍一圈'}).click();
      await page.waitForURL('**/capture/?*');
      const id = new URL(page.url()).searchParams.get('project');
      await main.getByLabel('選擇空間照片').setInputFiles([1,2,3].map(view => ({
        name:'view-' + view + '.jpg', mimeType:'image/jpeg',
        buffer:readFileSync(new URL('./imagery/hq-living-' + view + '.jpg', import.meta.url)),
      })));
      await main.getByRole('button', {name:'拍好了'}).click();
      await main.getByRole('heading', {name:'客廳估好了'}).waitFor();
      await main.getByRole('button', {name:'我量給你'}).click();
      await main.getByRole('spinbutton', {name:'房間長邊（公尺）'}).fill('4.05');
      await main.getByRole('button', {name:'確認長度，挑風格'}).click();
      await main.getByText('客廳巡拍完成').waitFor();
      assert.equal(projectOf(page), id);
      assert.equal((await stored(page, id)).draft.spaces[0].w, '4.05');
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
        // the style wall (12/09 cards) after it
        await next().click();
        await page.waitForFunction(() => location.hash.startsWith('#styles?'));
        await main.locator('.category-look').first().waitFor();
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(overflow <= 1, '#styles 有水平捲動 ' + overflow + 'px');
      });
    }
    await step('沒有程式錯誤', async () => assert.deepEqual(errors, []));
  } finally {
    await page.evaluate(() => sessionStorage.removeItem('interior-design.flow')).catch(() => {});
    await browser.close();
  }
}

for (const mode of which === 'both' ? ['desktop', 'phone'] : [which]) await run(mode);
