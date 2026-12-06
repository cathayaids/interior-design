// node prototype/wireframe/home-tour.e2e.mjs http://127.0.0.1:5173/
import {strict as assert} from 'node:assert';
import {chromium, webkit} from 'playwright';

const url = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
url.searchParams.set('flow', 'quick');
url.hash = '#entry';
const viewport = {width:390, height:844};
const poster = page => page.locator('.home0-tour-after');
const start = page => page.getByRole('link', {name:'開始設計', exact:true});
const tourState = (page, state) => page.locator('.home0-tour[data-tour="' + state + '"]').waitFor();
const checkPoster = page => poster(page).evaluate(async image => {
  await image.decode();
  if (image.naturalWidth <= 0 || !image.getBoundingClientRect().width) throw new Error('完工圖沒有出現');
});

async function delayedScript(browser, action, size = viewport) {
  const context = await browser.newContext({viewport:size, deviceScaleFactor:2, hasTouch:size.width < 768, reducedMotion:'reduce'});
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await context.route('**/oak.js*', async route => {
    await gate;
    await route.continue();
  });
  try {
    const page = await context.newPage();
    await page.goto(url.href, {waitUntil:'commit'});
    await page.locator('[data-entry-preview]').waitFor();
    await checkPoster(page);
    assert.ok((await start(page).boundingBox()).y < size.height);
    assert.equal(await page.evaluate(() => Boolean(window.draftStore)), false);
    await action(page, release);
  } finally {
    release();
    await context.close();
  }
}

async function run(browser) {
  for (const size of [viewport, {width:1280, height:720}, {width:1440, height:768}, {width:1440, height:900}, {width:1920, height:1080}]) {
    await delayedScript(browser, async (page, release) => {
      await start(page).focus();
      const initial = await start(page).boundingBox();
      const image = await poster(page).boundingBox();
      release();
      await page.getByRole('list', {name:'風格'}).waitFor();
      await checkPoster(page);
      assert.equal(await start(page).evaluate(link => link === document.activeElement), true);
      assert.ok(Math.abs((await start(page).boundingBox()).y - initial.y) <= 2, '首頁載入時按鈕位置維持');
      assert.ok(Math.abs((await poster(page).boundingBox()).y - image.y) <= 2, '首頁載入時圖片位置維持');
    }, size);
  }
  await delayedScript(browser, async (page, release) => {
    await start(page).click();
    assert.equal(new URL(page.url()).hash, '#where');
    await page.getByRole('status').filter({hasText:'正在開啟設計…'}).waitFor();
    release();
    await page.getByRole('heading', {name:'你要設計哪裡？'}).waitFor();
    assert.equal(await page.locator('main').evaluate(main => document.activeElement === main), true);
  });
  for (const [label, destination] of [['開始設計', '你要設計哪裡？'], ['我的家', '我的家']]) {
    await delayedScript(browser, async (page, release) => {
      const box = await page.getByRole('link', {name:label, exact:true}).boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      release();
      await page.getByRole('list', {name:'風格'}).waitFor();
      await page.mouse.up();
      await page.getByRole('heading', {name:destination, level:1, exact:true}).waitFor();
    });
  }

  const interactive = await browser.newContext({viewport});
  try {
    const page = await interactive.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url.href);
    await checkPoster(page);
    await tourState(page, 'playing');
    await page.getByRole('button', {name:'暫停示範'}).press('Enter');
    await tourState(page, 'paused');
    await page.getByRole('button', {name:'播放示範'}).press('Space');
    await page.waitForFunction(() => {
      const photo = document.querySelector('.home0-tour-after');
      return getComputedStyle(photo).clipPath.includes('100%');
    });
    await tourState(page, 'done');
    assert.equal(await poster(page).evaluate(photo => Number(getComputedStyle(photo).opacity)), 1);
    assert.equal(await page.locator('.home0-tour').evaluate(scene => scene.getAnimations({subtree:true}).length), 0);
    const strip = page.getByRole('region', {name:/風格.*滑動/});
    await strip.press('ArrowRight');
    await page.waitForFunction(() => document.querySelector('.home0-strip').scrollLeft > 0);
    await page.getByRole('button', {name:'重播示範'}).click();
    await tourState(page, 'playing');
    await start(page).click();
    await page.getByRole('heading', {name:'你要設計哪裡？'}).waitFor();
    await page.goBack();
    await tourState(page, 'done');
    assert.deepEqual(errors, []);
  } finally {
    await interactive.close();
  }

  const reduced = await browser.newContext({viewport, reducedMotion:'reduce'});
  try {
    const page = await reduced.newPage();
    await page.goto(url.href);
    await checkPoster(page);
    await page.getByRole('list', {name:'風格'}).waitFor();
    assert.equal(await page.locator('.home0-tour').evaluate(scene => scene.getAnimations({subtree:true}).length), 0);
    await reduced.route(/\/home-tour\/before-.*\.webp$/, route => route.abort());
    await page.reload();
    await checkPoster(page);
    await start(page).click();
    await page.getByRole('heading', {name:'你要設計哪裡？'}).waitFor();
  } finally {
    await reduced.close();
  }
}

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    await run(browser);
    console.log('PASS', engine.name(), '首頁寫實動畫、弱網、減少動態及開始設計');
  } finally {
    await browser.close();
  }
}
