// 12/06 NQ4_Home / NMQ4_Home: B4 整間 3D. The whole home fills the screen's model area with every corner and its
// shadow inside the frame and under no control; the controls sit where the boards put them; picking a room, orbiting,
// a device without WebGL and a saved home reopened all keep that.
//   node prototype/wireframe/whole-home-frame.e2e.mjs http://127.0.0.1:5173/ [all|1440|390|...]
import { strict as assert } from 'node:assert';
import { chromium, webkit } from 'playwright';
import { fakeGenerate } from './fixtures/generate-fixture.mjs';

const base = process.argv[2] ?? 'http://127.0.0.1:5173/';
const only = process.argv[3] ?? 'all';
const screens = [[1440, 900], [1920, 1080], [1280, 720], [768, 1024], [390, 844], [320, 667]]
  .filter(([width]) => only === 'all' || String(width) === only);
let failed = 0;

/** The drawn home (walls, floors, furniture, shadow) from a screenshot of the 3D with every control hidden: its box,
 *  its distance to the 3D frame's edges, and how many of its pixels each visible control covers. */
async function drawnHome(page) {
  const overlays = '.quick-result-header, .focus-scene-footer, .home-overview-rooms, .quick-overview-hint, .home-overview-note, .home-tour-bar';
  const controls = await page.evaluate(selector => [...document.querySelectorAll(selector)].flatMap(node =>
    (node.matches('.quick-result-header, .focus-scene-footer') ? [...node.querySelectorAll('a, button, summary, section, .quick-quote-card, h1')] : [node])
      .filter(part => part.getClientRects().length && !part.closest('details:not([open]) > :not(summary)'))
      .map(part => { const box = part.getBoundingClientRect();
        return {name:(part.getAttribute('aria-label') || part.textContent).trim().slice(0, 16), x:box.x, y:box.y, r:box.right, b:box.bottom}; })), overlays);
  const frame = await page.locator('.result-home .whole-home-3d').boundingBox();
  await page.addStyleTag({content:overlays + '{visibility:hidden!important}'}).then(tag => tag.evaluate(node => { node.id = 'frame-test-hide'; }));
  await page.waitForTimeout(150);
  const png = await page.screenshot({clip:frame});
  await page.evaluate(() => document.getElementById('frame-test-hide')?.remove());
  const found = await page.evaluate(async ({data, rects}) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), {width:image.width, height:image.height});
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const {data:px} = context.getImageData(0, 0, canvas.width, canvas.height);
    const scale = image.width / rects.frameWidth;
    // The card (linen), the page (paper) and their blend on the card's rounded corners are background.
    const linen = [238, 234, 227], paper = [246, 244, 239];
    const isHome = i => [0, 1, 2].some(k => px[i + k] < Math.min(linen[k], paper[k]) - 4 || px[i + k] > Math.max(linen[k], paper[k]) + 4);
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    const under = rects.list.map(() => 0);
    for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
      if (!isHome((y * canvas.width + x) * 4)) continue;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      rects.list.forEach((rect, k) => { if (x >= rect.x * scale && x < rect.r * scale && y >= rect.y * scale && y < rect.b * scale) under[k]++; });
    }
    return {x0:x0 / scale, y0:y0 / scale, x1:x1 / scale, y1:y1 / scale, w:canvas.width / scale, h:canvas.height / scale, under};
  }, {data:png.toString('base64'), rects:{frameWidth:frame.width, list:controls.map(c => ({x:c.x - frame.x, y:c.y - frame.y, r:c.r - frame.x, b:c.b - frame.y}))}});
  return {
    width:found.x1 - found.x0, height:found.y1 - found.y0,
    margins:[found.x0, found.y0, found.w - found.x1, found.h - found.y1].map(Math.round),
    covered:controls.map((control, k) => found.under[k] ? control.name : null).filter(Boolean),
  };
}

async function run([width, height], layout) {
  const phone = width < 600;
  const browser = await (width === 390 ? webkit : chromium).launch();
  const context = await browser.newContext({viewport:{width, height}, hasTouch:phone, reducedMotion:'reduce'});
  await context.route('**/api/generate-space', route => {
    const body = route.request().postDataJSON();
    const result = fakeGenerate(body);
    return route.fulfill({json:{...result, homeModel:body.conditions?.homeModel ?? result.homeModel}});
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const main = page.locator('main');
  const view = () => page.locator('.focused-result').getAttribute('data-view');
  const step = async (name, body) => {
    try { await body(); console.log('PASS', width, name); }
    catch (error) { failed++; console.log('FAIL', width, name, '\n ', error.message.split('\n').slice(0, 4).join('\n  ')); }
  };
  const wholeHomeShown = async () => {
    await page.locator('.result-home canvas').waitFor({timeout:20000});
    await page.waitForTimeout(1200);
  };
  const assertFramed = async (label, minShare) => {
    const home = await drawnHome(page);
    assert.ok(home.margins.every(margin => margin >= 4), label + ': every corner and the shadow inside the 3D frame ' + home.margins);
    assert.deepEqual(home.covered, [], label + ': no control over the home');
    if (minShare) {
      const share = Math.max(home.width / width, home.height / height);
      assert.ok(share >= minShare, label + `: the home fills the model area (${Math.round(home.width)}×${Math.round(home.height)}, ${share.toFixed(2)} < ${minShare})`);
    }
    return home;
  };
  try {
    await step('B0 → B1 → 挑風格 → 變成 3D：同一案到整間 3D', async () => {
      await page.goto(base + '?flow=quick#entry');
      await main.getByRole('link', {name:/開始設計/}).first().click();
      if (layout) await main.getByRole('group', {name:'整層格局'}).getByRole('button', {name:layout, exact:true}).click();
      await main.getByRole('button', {name:'下一步：挑風格'}).click();
      await page.waitForFunction(() => location.hash.startsWith('#styles?'));
      await main.getByRole('button', {name:'侘寂', exact:true}).click();
      await main.getByRole('button', {name:'變成 3D'}).click();
      await page.waitForFunction(() => location.hash.startsWith('#result?'), null, {timeout:30000});
      await wholeHomeShown();
      assert.equal(await view(), 'plan');
    });

    if (layout) {
      await step('四房兩廳：連續旋轉後避開左下設計檢查卡', async () => {
        assert.equal(await page.locator('.home-overview-rooms button').count(), 8);
        await assertFramed('before rotating the eight-space home');
        for (const vertical of [0, -.16]) {
          const frame = await page.locator('.result-home canvas').boundingBox();
          const x = frame.x + frame.width * .45, y = frame.y + frame.height / 2;
          await page.mouse.move(x, y);
          await page.mouse.down();
          await page.mouse.move(x + frame.height / 7, y + frame.height * vertical, {steps:8});
          await page.mouse.up();
          await page.waitForTimeout(300);
          await assertFramed('after rotating the eight-space home');
        }
        assert.deepEqual(errors, []);
      });
      return;
    }

    await step('整間取景：放大、牆角與外影完整、沒有被控制項蓋住', async () => {
      // Before 12/06 the home was 372×297 at 1440 × 900 and 279×221 at 390 × 844.
      await assertFramed('first view', {1440:.6, 1920:.6, 1280:.5, 768:.45, 390:.8, 320:.6}[width]);
    });

    await step('控制項照原稿：首屏三項檢查、報價、想更像你、高清照片、回首頁、存下來、解鎖', async () => {
      const box = async locator => locator.boundingBox();
      const checks = page.getByRole('region', {name:'設計檢查'});
      assert.equal(await checks.locator('li strong').count(), 3);
      const reminders = await checks.locator('li strong').evaluateAll(nodes => nodes.every(node => node.getBoundingClientRect().bottom <= innerHeight));
      assert.equal(reminders, true, 'the three checks on the first screen');
      const quote = await box(page.locator('.quick-quote-card'));
      assert.match(await page.locator('.quick-quote-card').innerText(), /整間初步報價[\s\S]*萬[\s\S]*看報價明細/);
      const tune = page.getByRole('button', {name:'想更像你？', exact:true});
      assert.match(await tune.innerText(), /個問題・可以不答/);
      const tuneBox = await box(tune);
      assert.ok(await page.getByRole('link', {name:'回首頁', exact:true}).getByText('回首頁', {exact:true}).isVisible());
      for (const name of ['回首頁', '存下來', '高清照片', '解鎖完整設計']) {
        const control = page.getByRole(name === '存下來' ? 'button' : 'link', {name, exact:true});
        assert.equal(await control.count(), 1, name);
        assert.ok(await control.isVisible(), name + ' visible');
        // A 320 × 667 phone scrolls a little for the last bar; everything else is on the first screen.
        if (name === '解鎖完整設計' && phone && height < 700) await control.scrollIntoViewIfNeeded();
        const at = await box(control);
        assert.ok(at.y >= 0 && at.y + at.height <= height && at.x >= 0 && at.x + at.width <= width, name + ' on screen');
      }
      if (!phone) {
        // NQ4: quote bottom left, 想更像你 bottom right, both on the bottom edge; the top bar in one row.
        assert.ok(quote.x < width * .3 && quote.y + quote.height > height - 60, 'quote bottom left');
        assert.ok(tuneBox.x + tuneBox.width > width - 60 && tuneBox.y + tuneBox.height > height - 60, '想更像你 bottom right');
        const tops = await page.locator('.quick-result-header').locator('a, button, summary').evaluateAll(nodes =>
          nodes.filter(node => node.getClientRects().length && !node.closest('details:not([open]) > :not(summary)'))
            .map(node => Math.round(node.getBoundingClientRect().top / 20)));
        if (width > 1100) assert.equal(new Set(tops).size, 1, 'one top row');
      } else {
        // NMQ4: rooms, then quote | 想更像你 side by side, then 解鎖完整設計 full width at the bottom.
        assert.ok(Math.abs(quote.y - tuneBox.y) < 4 && tuneBox.x > quote.x, 'quote and 想更像你 side by side');
        const unlock = await box(page.getByRole('link', {name:'解鎖完整設計', exact:true}));
        assert.ok(unlock.width > width - 40 && unlock.y > tuneBox.y, '解鎖完整設計 full width under them');
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, 'no horizontal overflow');
      assert.match(await page.getByRole('link', {name:'高清照片', exact:true}).getAttribute('href'), /feature=photos$/);
    });

    await step('想更像你：打開與關閉不換頁', async () => {
      await page.getByRole('button', {name:'想更像你？', exact:true}).click();
      const dialog = page.getByRole('dialog', {name:'想更像你？', exact:true});
      await dialog.waitFor();
      await dialog.getByRole('button', {name:'關閉', exact:true}).click();
      assert.equal(await page.locator('.focused-result').getAttribute('data-home'), '');
      assert.equal(await page.getByRole('button', {name:'想更像你？', exact:true}).evaluate(node => document.activeElement === node), true, 'focus back on the card');
    });

    if (width === 1440 || width === 390) {
      await step('環繞：拖曳旋轉後仍整間在框內、不被蓋住', async () => {
        const frame = await page.locator('.result-home canvas').boundingBox();
        const cx = frame.x + frame.width / 2, cy = frame.y + frame.height / 2;
        await page.mouse.move(cx, cy);
        await page.mouse.down();
        for (let i = 1; i <= 8; i++) await page.mouse.move(cx + i * 30, cy + i * 6);
        await page.mouse.up();
        await page.waitForTimeout(500);
        assert.equal(await view(), 'plan', 'a drag does not open a room');
        await assertFramed('after orbiting');
      });

      // A room opens on the 12/08 D1 board, whose 平面 goes back to the whole home.
      const backToHome = () => page.locator('main .board-modes').getByRole('button', {name:'平面', exact:true}).click();
      await step('選房：下方房間按鈕打開那一間，回整間仍完整取景', async () => {
        await page.locator('.home-overview-rooms').getByRole('button', {name:'主臥', exact:true}).click();
        await page.waitForFunction(() => document.querySelector('.focused-result')?.dataset.view === 'orbit');
        await backToHome();
        await wholeHomeShown();
        await assertFramed('back to 整間');
      });

      await step('選房：在 3D 上點一間也會打開那一間', async () => {
        const frame = await page.locator('.result-home canvas').boundingBox();
        // On desktop the framed centre may land on a wall. Tap inside the preset's living room.
        await page.mouse.click(frame.x + frame.width * .5, frame.y + frame.height * (phone ? .5 : .36));
        await page.waitForFunction(() => document.querySelector('.focused-result')?.dataset.view === 'orbit', null, {timeout:5000});
        await backToHome();
        await wholeHomeShown();
      });

      await step('既有作品：重新打開同一案仍是整間、完整取景', async () => {
        const url = page.url();
        const again = await context.newPage();
        again.on('pageerror', error => errors.push(error.message));
        await again.goto(url);
        await again.locator('.result-home canvas').waitFor({timeout:20000});
        await again.waitForTimeout(1200);
        const reopened = await drawnHome(again);
        assert.ok(reopened.margins.every(margin => margin >= 4), 'reopened: inside the frame ' + reopened.margins);
        assert.deepEqual(reopened.covered, []);
        assert.equal(await again.getByRole('region', {name:'設計檢查'}).locator('li strong').count(), 3);
        await again.close();
      });

      await step('F1 報價明細：沒有「本案工項明細」列；看報價明細才打開，收起後可以再打開', async () => {
        const quote = await context.newPage();
        quote.on('pageerror', error => errors.push(error.message));
        await quote.goto(page.url());
        await quote.locator('.quick-quote-card').getByRole('link', {name:'看報價明細', exact:true}).click();
        await quote.waitForURL(url => url.hash.startsWith('#whole?') && url.hash.includes('detail=1'));
        const details = quote.locator('[data-panel=whole] .cost-details');
        await details.waitFor();
        assert.equal(await details.evaluate(node => node.open), true, 'detail=1 opens the list');
        await details.locator('summary').click();
        await details.waitFor({state:'hidden'});
        // N45: the fold leaves 「看報價明細」 in its place; NM0453: the phone footer has it already.
        const again = quote.locator(phone ? '.whole-quote-details' : '.whole-quote-reopen');
        // Folding from the summary keeps the keyboard focus on 看報價明細 (the footer one on a phone), never on <body>.
        assert.equal(await again.evaluate(node => node === document.activeElement), true,
          'focus after folding: ' + await quote.evaluate(() => document.activeElement?.className || document.activeElement?.tagName));
        assert.equal(await quote.locator('main').getByRole('button', {name:'看報價明細', exact:true}).count(), 1, 'one way back to the list');
        assert.ok(await again.isVisible(), '看報價明細 shown after folding');
        await again.click();
        await details.waitFor();
        assert.equal(await details.evaluate(node => node.open), true, 'reopened');
        if (!phone) assert.equal(await again.isVisible(), false, 'the reopen control goes once the list is open');
        // Without detail=1 the page is the board: no 「本案工項明細 ▾」 row and no extra control.
        await quote.goto(quote.url().replace(/&detail=1/, ''));
        await quote.reload();
        await quote.locator('[data-panel=whole]').waitFor();
        assert.equal(await details.isVisible(), false, 'no 本案工項明細 row');
        assert.equal(await quote.locator('.whole-quote-reopen').isVisible(), false);
        assert.equal(await quote.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
        await quote.close();
      });

      await step('沒有 WebGL：顯示整戶平面，同樣不被蓋住、房間可選', async () => {
        const url = page.url();
        // The saved home is in this browser's storage: reopen it with WebGL turned off.
        await page.addInitScript(() => {
          const original = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return /webgl/i.test(type) ? null : original.call(this, type, ...rest); };
        });
        await page.goto(url);
        await page.reload();
        const holder = page.locator('.result-home .whole-home-3d[data-fallback="plan"]');
        await holder.waitFor({timeout:10000});
        const plan = await drawnHome(page);
        assert.ok(plan.width > width * (phone ? .7 : .3), 'the plan fills the model area: ' + Math.round(plan.width));
        assert.ok(plan.margins.every(margin => margin >= 0), 'the plan inside its frame');
        assert.deepEqual(plan.covered, [], 'no control over the plan ' + JSON.stringify(plan));
        await page.locator('.home-overview-rooms').getByRole('button', {name:'次臥', exact:true}).click();
        await page.waitForFunction(() => document.querySelector('.focused-result')?.dataset.view === 'orbit');
      });
    }
    // WebKit reports a request that a reload cut off as a page error. The no-WebGL step reloads while the editor
    // catalogue (AD-075, fetched from the API on load) may still be on its way; the page handles that (it falls back to
    // the bundled catalogue), so only that one message is left out.
    const cutOff = message => /\/api\/catalog due to access control checks\.?$/.test(message);
    await step('沒有程式錯誤', async () => assert.deepEqual(errors.filter(message => !cutOff(message)), []));
  } finally {
    await browser.close();
  }
}

for (const screen of screens) await run(screen);
if (only === 'all' || only === '1440') await run([1440, 900], '4房以上');
console.log(failed ? failed + ' 項失敗' : '全部通過');
process.exitCode = failed ? 1 : 0;
