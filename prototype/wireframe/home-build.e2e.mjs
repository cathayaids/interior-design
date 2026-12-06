// B0 整間 3D 建模示範（imagery/home-build: build.mp4／build.webm、final-768／1440.webp）。
// node prototype/wireframe/home-build.e2e.mjs http://127.0.0.1:5173/
import {strict as assert} from 'node:assert';
import {chromium, webkit} from 'playwright';

const url = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
url.searchParams.set('flow', 'quick');
url.hash = '#entry';
const viewport = {width:390, height:844};
const poster = page => page.locator('.home0-build-final');
const start = page => page.getByRole('link', {name:'開始設計', exact:true});
const buildState = (page, state, timeout = 10000) => page.locator('.home0-build[data-build="' + state + '"]').waitFor({timeout});
const state = page => page.locator('.home0-build').getAttribute('data-build');
const STEPS = ['讀取格局', '建立牆面', '鋪上材質與家具', '整間 3D'];
const checkPoster = page => poster(page).evaluate(async image => {
  await image.decode();
  if (image.naturalWidth <= 0 || !image.getBoundingClientRect().width) throw new Error('完成的 3D 沒有出現');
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

  const oldShell = await browser.newContext({viewport, reducedMotion:'reduce'});
  try {
    await oldShell.route(target => target.pathname === url.pathname, async route => {
      const response = await route.fetch();
      const body = (await response.text()).replace('home0-build-final', 'home0-tour-after');
      await route.fulfill({response, body});
    });
    const page = await oldShell.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url.href);
    await page.getByRole('list', {name:'風格'}).waitFor();
    await checkPoster(page);
    assert.deepEqual(errors, []);
  } finally {
    await oldShell.close();
  }

  const slowPoster = await browser.newContext({viewport});
  let releasePoster;
  const posterGate = new Promise(resolve => { releasePoster = resolve; });
  try {
    await slowPoster.route(/\/home-build\/final-\d+\.webp$/, async route => {
      await posterGate;
      await route.continue();
    });
    const page = await slowPoster.newPage();
    const videoRequests = [];
    page.on('request', request => {
      if (/\/home-build\/build\.(mp4|webm)$/.test(new URL(request.url()).pathname)) videoRequests.push(request.url());
    });
    await page.goto(url.href, {waitUntil:'commit'});
    await page.getByRole('list', {name:'風格'}).waitFor();
    const pendingImage = poster(page).evaluate(image => new Promise(resolve => {
      if (image.complete) resolve();
      else for (const event of ['load', 'error']) image.addEventListener(event, resolve, {once:true});
    }));
    await start(page).click();
    await page.getByRole('heading', {name:'你要設計哪裡？'}).waitFor();
    releasePoster();
    await pendingImage;
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.deepEqual(videoRequests, [], '離開首頁後才載好的圖片不會接著開影片');
    await page.goBack();
    await checkPoster(page);
    await buildState(page, 'still');
  } finally {
    releasePoster();
    await slowPoster.close();
  }

  // The video can play here: H.264, or the WebM next to it.
  const probe = await browser.newContext({viewport});
  const playable = await probe.newPage().then(async page => {
    await page.goto(url.href);
    return page.evaluate(async () => {
      const video = document.createElement('video');
      if (video.canPlayType('video/mp4; codecs="avc1.640028"')) return true;
      return Boolean(video.canPlayType('video/webm; codecs="vp9"')) && (await fetch('./imagery/home-build/build.webm', {method:'HEAD'})).ok;
    });
  });
  await probe.close();

  for (const size of [{width:320, height:568}, viewport, {width:390, height:664}, {width:1440, height:900}, {width:1440, height:768}]) {
    const context = await browser.newContext({viewport:size, hasTouch:size.width < 768});
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(url.href);
      await checkPoster(page);
      // 開始設計 in the first screen, not covered by the picture or its controls.
      const cta = await start(page).evaluate(link => {
        const box = link.getBoundingClientRect();
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return {bottom:box.bottom, free:Boolean(hit?.closest('.home0-start'))};
      });
      assert.ok(cta.bottom <= size.height && cta.free, size.width + '×' + size.height + ' 開始設計在首屏且沒被蓋住');
      if (size.width < 768) {
        const picture = await poster(page).boundingBox();
        const badge = await page.locator('.home0-build-badge').boundingBox();
        assert.ok(badge.y + badge.height <= picture.y + 1, '手機步驟文字移到圖外');
      }
      if (!playable) {
        await buildState(page, 'single');
        assert.equal(await page.locator('.home0-build-toggle').isVisible(), false);
        console.log('NOTE', browser.browserType().name(), '不能播 H.264，也沒有 build.webm：驗證降級為完成靜圖');
        continue;
      }
      // Watch the corner label: one at a time, in order; the video starts at its first frame and ends on its last.
      await page.evaluate(() => {
        window.buildSeen = [];
        window.buildMost = 0;
        const note = () => {
          const shown = [...document.querySelectorAll('.home0-build-step')].filter(item => item.getBoundingClientRect().width);
          window.buildMost = Math.max(window.buildMost, shown.length);
          const text = shown[0]?.textContent;
          if (document.querySelector('.home0-build')?.dataset.build === 'playing' && text && window.buildSeen.at(-1) !== text) window.buildSeen.push(text);
          requestAnimationFrame(note);
        };
        note();
      });
      await buildState(page, 'playing');
      await page.waitForFunction(() => document.querySelector('.home0-build').hasAttribute('data-video'));
      await buildState(page, 'done', 15000);
      const end = await page.evaluate(() => {
        const video = document.querySelector('.home0-build-video'), step = document.querySelector('.home0-build-badge').getBoundingClientRect();
        const scene = document.querySelector('.home0-build').getBoundingClientRect();
        return {seen:window.buildSeen, most:window.buildMost, ended:video.ended, muted:video.muted, inline:video.playsInline, controls:video.controls,
          left:Math.abs(video.duration - video.currentTime), shown:document.querySelector('.home0-build').hasAttribute('data-video'),
          stepWithin:(step.right - scene.left) / scene.width < .6 && (step.bottom - scene.top) / scene.height < .25,
          overflow:document.documentElement.scrollWidth - innerWidth, step:document.querySelector('.home0-build-step').textContent};
      });
      assert.deepEqual(end.seen, STEPS, '四個階段依序出現');
      assert.equal(end.most, 1, '同時只有一個階段文字');
      assert.ok(end.ended && end.left < .05 && end.shown, '播完停在最後一格');
      assert.ok(end.muted && end.inline && !end.controls, '無聲、行內播放、沒有原生控制列');
      assert.ok(end.stepWithin, '階段文字在角落');
      assert.equal(end.step, STEPS.at(-1));
      if (size === viewport) console.log('INFO', browser.browserType().name(), '播放', await page.locator('.home0-build-video').evaluate(video => video.currentSrc.split('/').pop()));
      assert.ok(end.overflow <= 0, '沒有水平捲動');
      await page.waitForTimeout(1200);
      assert.equal(await state(page), 'done', '只播一次');
      if (size.height === 844) {
        // Keyboard: replay, pause, resume; leaving B0 stops it, coming back does not play it again.
        await page.getByRole('button', {name:'重播示範'}).press('Enter');
        await buildState(page, 'playing');
        await page.waitForTimeout(400);
        await page.getByRole('button', {name:'暫停示範'}).press('Enter');
        await buildState(page, 'paused');
        const at = await page.locator('.home0-build-video').evaluate(video => video.currentTime);
        await page.waitForTimeout(500);
        assert.equal(await page.locator('.home0-build-video').evaluate(video => video.currentTime), at, '暫停');
        await page.getByRole('button', {name:'播放示範'}).press('Space');
        await buildState(page, 'playing');
        const strip = page.getByRole('region', {name:/風格.*滑動/});
        await strip.press('ArrowRight');
        await page.waitForFunction(() => document.querySelector('.home0-strip').scrollLeft > 0);
        await page.evaluate(() => { window.buildVideo = document.querySelector('.home0-build-video'); });
        await start(page).click();
        await page.getByRole('heading', {name:'你要設計哪裡？'}).waitFor();
        assert.equal(await page.evaluate(() => window.buildVideo.paused), true, '離開首頁就停');
        await page.goBack();
        await buildState(page, 'done');
        await page.waitForTimeout(600);
        assert.equal(await state(page), 'done', '回首頁不重播');
        // Hidden while playing: stops on the finished home.
        await page.getByRole('button', {name:'重播示範'}).click();
        await buildState(page, 'playing');
        await page.evaluate(() => { Object.defineProperty(document, 'hidden', {value:true, configurable:true}); document.dispatchEvent(new Event('visibilitychange')); });
        await buildState(page, 'done');
        assert.equal(await page.evaluate(() => document.querySelector('.home0-build-video').paused), true, '隱藏時停');
      }
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }

  // Reduced motion: the finished home, nothing plays until 播放示範.
  const reduced = await browser.newContext({viewport, reducedMotion:'reduce'});
  try {
    const page = await reduced.newPage();
    await page.goto(url.href);
    await checkPoster(page);
    await page.getByRole('list', {name:'風格'}).waitFor();
    await page.waitForTimeout(2000);
    assert.equal(await state(page), 'still');
    assert.equal(await page.evaluate(() => document.querySelector('.home0-build-video')?.paused ?? true), true, '減少動態不自動播');
    assert.equal(await page.locator('.home0-build-step').innerText(), STEPS.at(-1));
    if (playable) {
      await page.getByRole('button', {name:'播放示範'}).click();
      await buildState(page, 'playing');
    }
  } finally {
    await reduced.close();
  }

  // Left at once, before the video was ready: it does not start in the background, nor on coming back.
  const early = await browser.newContext({viewport});
  try {
    await early.route(/\/home-build\/build\.(mp4|webm)/, async route => { await new Promise(done => setTimeout(done, 1500)); await route.continue(); });
    const page = await early.newPage();
    await page.goto(url.href);
    await page.locator('.home0-build').waitFor();
    await page.evaluate(() => { window.buildNode = document.querySelector('.home0-build'); });
    await start(page).click();
    await page.getByRole('heading', {name:'你要設計哪裡？'}).waitFor();
    await page.waitForTimeout(3000);
    const away = await page.evaluate(() => ({state:window.buildNode.dataset.build, playing:window.buildNode.querySelector('video') ? !window.buildNode.querySelector('video').paused : false}));
    assert.equal(away.playing, false, '離頁後不在背景播放');
    assert.notEqual(away.state, 'playing');
    await page.goBack();
    await page.locator('.home0-build').waitFor();
    await page.waitForTimeout(1500);
    assert.notEqual(await state(page), 'playing', '回首頁也不自動播');
  } finally {
    await early.close();
  }

  // Only the MP4 plays (the WebM missing or refused, as on a Safari without VP9): the build still plays.
  const mp4 = await browser.newContext({viewport});
  try {
    await mp4.route(/\/home-build\/build\.webm/, route => route.abort());
    const page = await mp4.newPage();
    await page.goto(url.href);
    if (await page.evaluate(() => Boolean(document.createElement('video').canPlayType('video/mp4; codecs="avc1.640028"')))) {
      await buildState(page, 'playing');
      assert.match(await page.locator('.home0-build-video').evaluate(video => video.currentSrc), /build\.mp4$/);
      await buildState(page, 'done', 15000);
    } else await buildState(page, 'single');
  } finally {
    await mp4.close();
  }

  // A broken video: the finished home stays, no control, 開始設計 works. A slow one: no late autoplay.
  for (const [label, handle] of [['壞檔', route => route.abort()], ['慢檔', async route => { await new Promise(done => setTimeout(done, 6000)); await route.continue(); }]]) {
    const context = await browser.newContext({viewport});
    try {
      await context.route(/\/home-build\/build\.(mp4|webm)/, handle);
      const page = await context.newPage();
      await page.goto(url.href);
      await checkPoster(page);
      if (label === '壞檔') {
        await buildState(page, 'single');
        assert.equal(await page.locator('.home0-build-toggle').isVisible(), false);
        await start(page).click();
        await page.getByRole('heading', {name:'你要設計哪裡？'}).waitFor();
      } else {
        assert.ok(await start(page).isVisible(), '等影片時可以先開始設計');
        await page.waitForTimeout(7500);
        assert.notEqual(await state(page), 'playing', '晚到的影片不自動播');
        if (playable) {
          await page.getByRole('button', {name:'播放示範'}).click();
          await buildState(page, 'playing');
        }
      }
    } finally {
      await context.close();
    }
  }
}

const engines = [['chromium', chromium, {}], ['webkit', webkit, {}]];
if (process.env.HOME_BUILD_CHROME) engines.push(['chrome', chromium, {channel:'chrome'}]);
for (const [name, engine, options] of engines) {
  const browser = await engine.launch(options);
  try {
    await run(browser);
    console.log('PASS', name, '首頁整間 3D 建模影片、弱網、減少動態、壞檔、離頁及開始設計');
  } finally {
    await browser.close();
  }
}
