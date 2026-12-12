// 12/07 B0 首頁（畫板 NH0_Home／NMH0_Home），#223：同一個佈置好的家，15 秒換北歐、木質、侘寂，標籤同步；JS 載入前後不位移。
// #233：load 之後每換一種風格就疊一次：家具升起、空屋、牆地、大件落下、軟裝落下，各層與完成圖像素對齊。
// node prototype/wireframe/home.e2e.mjs http://127.0.0.1:5173/
import {strict as assert} from 'node:assert';
import {chromium, webkit} from 'playwright';
import sharp from 'sharp';

const url = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
url.searchParams.set('flow', 'quick');
url.hash = '#entry';
const phone = {width:390, height:844};
const desktop = {width:1440, height:900};
const LAYERS = ['nord', 'oak', 'wabi'];
const LOOKS = ['oak', 'nord', 'wabi'];
const start = page => page.getByRole('link', {name:'開始設計', exact:true});
const scripted = page => page.locator('.home0:not([data-entry-preview])').waitFor();
const near = (actual, expected, label, tolerance = 4) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}：${Math.round(actual)}，畫板 ${expected}`);
const box = (page, selector) => page.locator(selector).first().evaluate(node => node.getBoundingClientRect().toJSON());
// Every animation of B0 at one moment of the loop (they share one clock).
const at = (page, seconds) => page.evaluate(ms => {
  for (const animation of document.querySelector('.home0').getAnimations({subtree:true})) { animation.pause(); animation.currentTime = ms; }
}, seconds * 1000);
// The build-up has started (after load, once oak.js runs and every part has decoded): times below count from then.
const stacked = page => page.locator('.home0-house[data-stack]').waitFor({state:'attached', timeout:15000});
// Opacity of one part of a look: the finished picture (null), or its shell, big pieces or soft things.
const part = (page, look, kind) => page.evaluate(([look, kind]) => Number(getComputedStyle(document.querySelector('.home0-' + look
  + (kind ? '[data-part=' + kind + ']' : ':not([data-part])'))).opacity), [look, kind]);
const shown = page => page.evaluate(([layers, looks]) => ({
  opacity:Object.fromEntries(layers.map(name => [name, Number(getComputedStyle(document.querySelector('.home0-' + name)).opacity)])),
  layers:layers.filter(name => Number(getComputedStyle(document.querySelector('.home0-' + name)).opacity) > .5),
  full:layers.filter(name => Number(getComputedStyle(document.querySelector('.home0-' + name)).opacity) > .99),
  look:looks.find(name => Number(getComputedStyle(document.querySelector('.home0-look-' + name)).opacity) > .9
    && new DOMMatrix(getComputedStyle(document.querySelector('.home0-look-' + name), '::after').transform).a > .9) ?? null,
}), [LAYERS, LOOKS]);
// 木質 and 侘寂 get their files when the page has loaded.
const layersIn = page => page.waitForFunction(() => document.readyState === 'complete' && document.querySelectorAll('img.home0-layer:not([data-part])[srcset]').length === 3)
  .then(() => page.evaluate(() => Promise.all([...document.querySelectorAll('img.home0-layer:not([data-part])')].map(img => img.decode().then(() => img.naturalWidth > 0, () => false)))));

async function delayedScript(browser, action, size = phone) {
  const context = await browser.newContext({viewport:size, deviceScaleFactor:2, hasTouch:size.width < 768});
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await context.route('**/oak.js*', async route => { await gate; await route.continue(); });
  try {
    const page = await context.newPage();
    await page.goto(url.href, {waitUntil:'commit'});
    await page.locator('[data-entry-preview]').waitFor();
    assert.ok((await start(page).boundingBox()).y + 40 < size.height, '開始設計在首屏');
    assert.equal(await page.evaluate(() => Boolean(window.draftStore)), false);
    await action(page, release);
  } finally {
    release();
    await context.close();
  }
}

async function run(browser) {
  const name = browser.browserType().name();
  // Before the script: CTA, house and labels already in place; after it nothing moves and the loop goes on.
  // Phones upright and on their side, tablets, and wide windows that are short (browser bars on a laptop).
  for (const size of [{width:320, height:568}, phone, {width:568, height:320}, {width:844, height:390}, {width:768, height:1024},
    {width:1280, height:720}, {width:1366, height:768}, {width:1440, height:790}, {width:1536, height:730}, desktop, {width:1920, height:1080}]) {
    await delayedScript(browser, async (page, release) => {
      await start(page).focus();
      const before = {start:await box(page, '.home0-start'), scene:await box(page, '.home0-scene'), looks:await box(page, '.home0-looks')};
      // The build-up waits for the script (QA PR #234): its files never share the line with 北歐 or with oak.js.
      await page.waitForLoadState('load');
      await page.waitForTimeout(300);
      assert.equal(await page.locator('[data-part]').count(), 0, '程式到之前不疊加');
      await page.evaluate(() => { window.__homeScene = document.querySelector('.home0-scene'); });
      release();
      await scripted(page);
      assert.equal(await start(page).evaluate(link => link === document.activeElement), true, '焦點留在開始設計');
      // The script takes over the very nodes on screen and builds up on them, on one clock.
      await stacked(page);
      const clock = await page.evaluate(async () => {
        const animation = document.querySelector('.home0-oak').getAnimations()[0];
        await animation?.ready;
        return animation?.startTime ?? null;
      });
      assert.notEqual(clock, null, '疊加的動畫已經開始');
      await page.waitForTimeout(500);
      for (const key of ['start', 'scene', 'looks']) {
        const after = await box(page, '.home0-' + key);
        near(after.x, before[key].x, `${size.width} ${key} x`, 0.5);
        near(after.y, before[key].y, `${size.width} ${key} y`, 0.5);
      }
      assert.equal(await page.evaluate(() => document.querySelector('.home0-scene') === window.__homeScene), true, '同一個場景節點');
      assert.equal(await page.evaluate(() => document.querySelector('.home0-oak').getAnimations()[0]?.startTime ?? null), clock, '動畫沒有重新開始');
      const page0 = await page.evaluate(() => {
        const rect = selector => document.querySelector(selector).getBoundingClientRect();
        const cta = rect('.home0-start'), looks = rect('.home0-looks'), house = rect('.home0-house');
        return {overflow:document.documentElement.scrollWidth - innerWidth, cta:cta.bottom, looks:looks.bottom, house:house.height,
          apart:cta.bottom <= looks.top || looks.bottom <= cta.top || cta.right <= looks.left || looks.right <= cta.left};
      });
      const label = size.width + '×' + size.height;
      assert.ok(page0.overflow <= 0, label + ' 沒有水平捲動');
      assert.ok(page0.cta <= size.height, label + ' 開始設計在首屏');
      assert.ok(page0.looks <= size.height, label + ' 風格標籤在首屏');
      assert.ok(page0.house >= 150, label + ' 看得到房子');
      assert.ok(page0.apart, label + ' 開始設計不壓到風格標籤');
    }, size);
  }
  // #228: B0 paints from the CSS in the page, before oak.css and oak.js; when oak.css arrives nothing moves or changes colour.
  for (const size of [{width:320, height:568}, phone, {width:844, height:390}, {width:768, height:1024}, desktop, {width:1920, height:1080}]) {
    const context = await browser.newContext({viewport:size, hasTouch:size.width < 768});
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await context.route('**/oak.css*', async route => { await gate; await route.continue(); });
    await context.route('**/oak.js*', route => route.abort());
    await context.route(/-(shell-\d+|big-mask|soft-mask)\.avif/, route => route.abort());   // no build-up between the two reads
    const page = await context.newPage();
    // Every visible element on the screen: its box and the properties that change how it looks.
    const look = () => page.evaluate(() => {
      const props = ['display', 'position', 'color', 'backgroundColor', 'backgroundImage', 'opacity', 'visibility', 'fontFamily', 'fontSize',
        'fontWeight', 'lineHeight', 'letterSpacing', 'textAlign', 'textDecorationLine', 'textTransform', 'borderTopWidth', 'borderTopColor',
        'borderRadius', 'boxShadow', 'outlineStyle', 'paddingTop', 'paddingLeft', 'marginTop', 'objectFit', 'objectPosition', 'transform', 'zIndex'];
      return [...document.querySelectorAll('#screen *')].filter(node => node.checkVisibility() && !node.closest('picture:has([data-part]), [data-part]')).map(node => {
        const rect = node.getBoundingClientRect(), style = getComputedStyle(node);
        return [node.tagName + '.' + node.className, ...[rect.x, rect.y, rect.width, rect.height].map(Math.round), ...props.map(prop => style[prop])];
      });
    });
    await page.goto(url.href, {waitUntil:'commit'});
    await page.locator('[data-entry-preview]').waitFor();
    await page.waitForFunction(() => document.querySelector('img.home0-nord')?.complete);
    // One moment of the loop, so the cross-fade (from 4 s) cannot fall between the two reads.
    await at(page, 0);
    const before = await look();
    assert.ok(before.length >= 30, size.width + ' 首頁元素都在：' + before.length);
    release();
    await page.waitForFunction(() => [...document.styleSheets].some(sheet => sheet.href?.includes('oak.css') && sheet.media.mediaText === 'all'));
    assert.deepEqual(await look(), before, size.width + '×' + size.height + ' oak.css 到之前與之後一樣');
    await context.close();
  }
  // #228: on B0 the app starts after the page's load event (so 北歐 and the first paint do not wait for it); other pages start it at once.
  for (const [hash, afterLoad] of [['#entry', true], ['#where', false]]) {
    const context = await browser.newContext({viewport:phone});
    // A slow style sheet, so "side by side" does not pass just because it arrived in a few ms.
    await context.route('**/oak.css*', async route => { await new Promise(done => setTimeout(done, 400)); await route.continue(); });
    const page = await context.newPage();
    await page.goto(url.href.replace('#entry', hash));
    await page.waitForFunction(() => window.draftStore);
    const timing = await page.evaluate(() => ({
      app:performance.getEntriesByType('resource').find(entry => entry.name.includes('/oak.js')).startTime,
      css:performance.getEntriesByType('resource').find(entry => entry.name.includes('/oak.css')).responseEnd,
      load:performance.getEntriesByType('navigation')[0].loadEventStart,
      paint:performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
      waiting:[...document.querySelectorAll('link[rel=stylesheet]')].filter(link => link.href.includes('oak.css') && link.media && link.media !== 'all').length,
    }));
    if (afterLoad) assert.ok(timing.app >= timing.load && timing.app >= timing.paint, hash + ' oak.js 在 load 與第一次繪製之後才抓：' + JSON.stringify(timing));
    // Elsewhere oak.js and oak.css load side by side (the app does not wait for the whole style sheet first).
    else assert.ok(timing.app < timing.css, hash + ' oak.js 與 oak.css 同時抓：' + JSON.stringify(timing));
    assert.equal(timing.waiting, 0, hash + ' oak.css 已套用');
    await context.close();
  }
  // A press before the script goes on once it arrives.
  await delayedScript(browser, async (page, release) => {
    await start(page).click();
    assert.equal(new URL(page.url()).hash, '#where');
    await page.getByRole('status').filter({hasText:'正在開啟設計…'}).waitFor();
    release();
    await page.getByRole('heading', {name:'你要設計哪裡？'}).waitFor();
    assert.equal(await page.locator('main').evaluate(main => document.activeElement === main), true);
  });
  // 我的家 and 方案 say so at once too (方案 shows from 768 px).
  for (const [label, hash, text, size] of [['我的家', '#homes', '正在開啟我的家…', phone], ['方案', '#pricing', '正在開啟方案…', desktop]]) {
    await delayedScript(browser, async (page, release) => {
      await page.getByRole('link', {name:label, exact:true}).click();
      assert.equal(new URL(page.url()).hash, hash);
      await page.getByRole('status').filter({hasText:text}).waitFor({timeout:1000});
      release();
      await page.waitForFunction(() => window.draftStore && !document.querySelector('[data-entry-preview]'));
      assert.equal(new URL(page.url()).hash, hash, label + ' 程式到了仍在這頁');
    }, size);
  }
  for (const [label, destination] of [['開始設計', '你要設計哪裡？'], ['我的家', '我的家']]) {
    await delayedScript(browser, async (page, release) => {
      const target = await page.getByRole('link', {name:label, exact:true}).boundingBox();
      await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2);
      await page.mouse.down();
      release();
      await scripted(page);
      await page.mouse.up();
      await page.getByRole('heading', {name:destination, level:1, exact:true}).waitFor();
    });
  }

  // The board's numbers (NH0 1440×900, NMH0 390×844), with every animation at the start of the loop.
  for (const [size, board] of [[desktop, {h1:[96, 210], start:[96, 571, 160, 60], scene:[568, 154, 840, 560], looksTop:726}],
    [phone, {h1:[22, 76], start:[16, 735, 358, 58], scene:[16, 317, 358, 239], looksTop:571}]]) {
    const context = await browser.newContext({viewport:size, hasTouch:size === phone});
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(url.href);
      await scripted(page);
      assert.ok((await layersIn(page)).every(Boolean), '三張圖都載入');
      await at(page, 0);
      const h1 = await box(page, '.home0 h1'), cta = await box(page, '.home0-start'), house = await box(page, '.home0-house'), looks = await box(page, '.home0-looks');
      near(h1.x, board.h1[0], size.width + ' 標題 x'); near(h1.y, board.h1[1], size.width + ' 標題 y');
      near(cta.x, board.start[0], size.width + ' 開始設計 x'); near(cta.y, board.start[1], size.width + ' 開始設計 y');
      near(cta.height, board.start[3], size.width + ' 開始設計高');
      if (size === phone) near(cta.width, board.start[2], '390 開始設計寬');
      near(house.x, board.scene[0], size.width + ' 房屋 x'); near(house.y, board.scene[1], size.width + ' 房屋 y');
      near(house.width, board.scene[2], size.width + ' 房屋寬'); near(house.height, board.scene[3], size.width + ' 房屋高');
      near(looks.y, board.looksTop, size.width + ' 風格標籤 y');
      const links = await page.locator('.home0 a:visible').evaluateAll(items => items.map(item => [item.textContent.trim(), item.getAttribute('href')]));
      assert.deepEqual(links, size === phone ? [['', '#entry'], ['我的家', '#homes'], ['開始設計', '#where']]
        : [['', '#entry'], ['方案', '#pricing'], ['我的家', '#homes'], ['開始設計', '#where']]);
      for (const gone of ['.home0-build', '.home0-styles', '.home0-steps', '.home0-how', 'video']) assert.equal(await page.locator(gone).count(), 0, gone + ' 已拿掉');
      // #233, 15 s from when the build-up starts: each look is finished for a while, then its pieces lift off, its next
      // look's bare shell comes, the big pieces drop in, then the soft things, then the finished picture. Some layer of the
      // home is always fully there; the label lit and underlined is the look being built or shown; the same over two loops.
      await stacked(page);
      const seen = [];
      for (let t = 0; t < 30; t += 0.25) {
        await at(page, t);
        const now = await shown(page);
        const shells = await Promise.all(LAYERS.map(look => part(page, look, 'shell')));
        assert.ok(Math.max(...Object.values(now.opacity), ...shells) > .99, `t=${t} 一直看得到家（完成圖或空屋）`);
        const top = now.full.at(-1);
        if (top && seen.at(-1) !== top) seen.push(top);
        if (top) assert.equal(now.look, top, `t=${t} 標籤跟著 ${top}`);
        if (t === 0) assert.equal(top, 'nord', '第一格就是佈置好的北歐');
        if (t === 5.5) assert.equal(top, 'oak', '5.5 秒是佈置好的木質');
      }
      assert.deepEqual(seen, [...LAYERS, ...LAYERS, 'nord'], '兩輪都依序北歐、木質、侘寂');
      // The stack-up of 木質 (北歐 lifts off at 2 s): [time, finished, shell, big, soft] opacities, and the label.
      for (const [t, done, shell, big, soft, label] of [[2.3, 0, 1, '<1', '<1', 'nord'], [3.1, 0, 1, 0, 0, 'oak'], [3.8, 0, 1, 1, '<1', 'oak'],
        [4.4, 0, 1, 1, 1, 'oak'], [5.5, 1, 0, 0, 0, 'oak']]) {
        await at(page, t);
        const look = t < 2.6 ? 'nord' : 'oak';
        const values = [await part(page, look), await part(page, look, 'shell'), await part(page, look, 'big'), await part(page, look, 'soft')];
        for (const [i, want] of [done, shell, big, soft].entries()) {
          if (want === '<1') assert.ok(values[i] < .99 && values[i] > .01, `t=${t} ${look} 第 ${i} 層在動：${values}`);
          else near(values[i], want, `t=${t} ${look} 第 ${i} 層`, .01);
        }
        assert.equal((await shown(page)).look, label, `t=${t} 標籤是 ${label}`);
      }
      // Lifting off moves the pieces up; landing, they sit where the finished picture has them.
      await at(page, 2.3);
      assert.ok(await page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector('.home0-nord[data-part=big]')).transform).f < -1), '北歐的大件往上升');
      const clocks = await page.evaluate(() => document.querySelector('.home0').getAnimations({subtree:true})
        .map(animation => [animation.effect.getComputedTiming().duration, animation.effect.getComputedTiming().iterations]));
      assert.ok(clocks.every(([duration, iterations]) => duration === 15000 && iterations === Infinity), '同一個 15 秒循環、不停');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }

  // 元素不重疊 (12/07, a real iPhone): at every phone size, with Safari's bars (svh) or without, upright and on its side,
  // the title, line, house, style labels and 開始設計 never meet, the labels keep at least 12 px above 開始設計 and share
  // one baseline, through the whole float of the house.
  for (const size of [{width:393, height:659}, {width:393, height:740}, {width:375, height:553}, phone, {width:430, height:932},
    {width:390, height:664}, {width:375, height:667}, {width:320, height:568}, {width:844, height:390}, {width:932, height:430}, {width:667, height:375}, {width:768, height:1024}]) {
    const context = await browser.newContext({viewport:size, hasTouch:true});
    try {
      const page = await context.newPage();
      await page.goto(url.href);
      await scripted(page);
      for (const t of [0, 1.75, 3.5, 5.25]) {
        await at(page, t);
        const parts = await page.evaluate(() => Object.fromEntries([['標題', '.home0 h1'], ['說明', '.home0-copy>p'], ['房屋', '.home0-house'],
          ['風格標籤', '.home0-looks'], ['開始設計', '.home0-start'], ['示意', '.home0-tag']].map(([label, selector]) => [label, document.querySelector(selector).getBoundingClientRect().toJSON()])));
        const label = `${size.width}×${size.height} t=${t}`;
        const names = Object.keys(parts);
        for (const [i, a] of names.entries()) for (const b of names.slice(i + 1)) {
          const [p, q] = [parts[a], parts[b]];
          // 示意 sits on the home's edge, beside the short line's text rather than under the full-width title boxes.
          if (b === '示意' && ['房屋', '標題', '說明'].includes(a)) continue;
          const overlap = Math.min(p.right, q.right) - Math.max(p.left, q.left) > 0.5 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 0.5;
          assert.ok(!overlap, `${label} ${a}和${b}重疊`);
        }
        for (const [name, part] of Object.entries(parts)) assert.ok(part.left >= -60 && part.bottom <= size.height + 0.5, `${label} ${name}在畫面內`);
        // The whole home inside the width with a margin, and 示意 off the picture (#227).
        assert.ok(parts['房屋'].left >= 12 && parts['房屋'].right <= size.width - 12, `${label} 房屋左右留邊：${Math.round(parts['房屋'].left)}–${Math.round(parts['房屋'].right)}`);
        // Upright, 示意 sits above the home; on its side the header is right above, so it sits in the picture's empty top-left.
        if (size.width < size.height) assert.ok(parts['示意'].bottom <= parts['房屋'].top && parts['示意'].right <= size.width - 12, `${label} 示意不壓在圖上`);
        else assert.ok(parts['示意'].top >= parts['房屋'].top && parts['示意'].right <= parts['房屋'].left + parts['房屋'].width * 0.25, `${label} 示意在圖左上的空白`);
        const links = await page.evaluate(() => [...document.querySelectorAll('.home0-header :is(a, button)')].map(node => node.getBoundingClientRect().toJSON()).filter(rect => rect.width > 0));
        assert.ok(links.length && links.every(link => Math.min(link.right, parts['示意'].right) - Math.max(link.left, parts['示意'].left) <= 0.5
          || Math.min(link.bottom, parts['示意'].bottom) - Math.max(link.top, parts['示意'].top) <= 0.5), `${label} 示意不碰到頁首連結`);
        const words = await page.evaluate(() => [...document.querySelectorAll('.home0 h1, .home0-copy>p')].flatMap(node => {
          const range = document.createRange();
          range.selectNodeContents(node);
          return [...range.getClientRects()].filter(rect => rect.width > 0).map(rect => rect.toJSON());
        }));
        const tag = parts['示意'];
        assert.ok(words.every(word => Math.min(word.right, tag.right) - Math.max(word.left, tag.left) <= 0.5
          || Math.min(word.bottom, tag.bottom) - Math.max(word.top, tag.top) <= 0.5), `${label} 示意不碰到標題和說明的字`);
        if (size.width < Math.min(size.height, 768)) assert.ok(parts['開始設計'].top - parts['風格標籤'].bottom >= 12, `${label} 風格標籤離開始設計 ≥ 12 px`);
      }
      const baselines = await page.locator('.home0-looks :is(.home0-look, .home0-more)').evaluateAll(items => items.map(item => {
        const range = document.createRange();
        range.selectNodeContents(item);
        return Math.round([...range.getClientRects()].filter(rect => rect.width > 0).at(-1).bottom * 2) / 2;
      }));
      assert.equal(new Set(baselines).size, 1, `${size.width}×${size.height} 風格標籤同一基線：${baselines}`);
    } finally {
      await context.close();
    }
  }

  // Runs on its own, and pauses while the page is hidden.
  {
    const context = await browser.newContext({viewport:phone});
    const page = await context.newPage();
    await page.goto(url.href);
    await scripted(page);
    await stacked(page);
    const t0 = await page.evaluate(() => document.querySelector('.home0-oak').getAnimations()[0].currentTime);
    await page.waitForTimeout(700);
    assert.ok(await page.evaluate(() => document.querySelector('.home0-oak').getAnimations()[0].currentTime) > t0 + 300, '動畫在跑');
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', {value:true, configurable:true}); document.dispatchEvent(new Event('visibilitychange')); });
    assert.deepEqual(await page.evaluate(() => [...new Set(document.querySelector('.home0').getAnimations({subtree:true}).map(animation => animation.playState))]), ['paused'], '隱藏時全部暫停，含底線');
    await context.close();
  }

  // Reduced motion: still, on 北歐, 北歐 lit.
  {
    const context = await browser.newContext({viewport:phone, reducedMotion:'reduce'});
    const page = await context.newPage();
    const asked = [];
    page.on('request', request => { if (/-(shell-\d+|big-mask|soft-mask)\./.test(request.url())) asked.push(request.url()); });
    await page.goto(url.href);
    await scripted(page);
    await layersIn(page);
    await page.waitForTimeout(500);
    assert.deepEqual(asked, [], '減少動態不抓疊加的圖');
    assert.equal(await page.locator('[data-part]').count(), 0, '減少動態沒有疊加層');
    assert.equal(await page.evaluate(() => document.querySelector('.home0').getAnimations({subtree:true}).length), 0, '減少動態不動');
    const still = await shown(page);
    assert.deepEqual([still.layers, still.look], [['nord'], 'nord']);
    await context.close();
  }

  // Slow pictures (+3 s) and blocked ones: the page and 開始設計 work, nothing moves when they arrive.
  for (const [label, handle] of [['慢圖', async route => { await new Promise(done => setTimeout(done, 3000)); await route.continue(); }], ['圖被擋', route => route.abort()]]) {
    const context = await browser.newContext({viewport:phone, hasTouch:true});
    await context.route(/\/home-looks\//, handle);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url.href);
    await scripted(page);
    const early = await box(page, '.home0-start');
    await page.waitForTimeout(label === '慢圖' ? 3800 : 800);
    const late = await box(page, '.home0-start');
    near(late.y, early.y, label + ' 開始設計不位移', 0.5);
    if (label === '慢圖') assert.ok((await layersIn(page)).every(Boolean), '慢圖到了就顯示');
    await start(page).click();
    await page.getByRole('heading', {name:'你要設計哪裡？'}).waitFor();
    assert.deepEqual(errors, [], label);
    await context.close();
  }

  // A deep link does not ask for the home pictures.
  {
    const context = await browser.newContext({viewport:phone});
    const page = await context.newPage();
    const asked = [];
    page.on('request', request => { if (request.url().includes('/home-looks/')) asked.push(request.url()); });
    await page.goto(url.href.replace('#entry', '#where'));
    await page.getByRole('heading', {name:'你要設計哪裡？'}).waitFor();
    await page.waitForTimeout(500);
    assert.deepEqual(asked, [], '深連結不抓首頁圖');
    await context.close();
  }
  // The page shell's copy (shown before the script) and the script's own B0 are the same markup, so taking over never changes it.
  {
    const context = await browser.newContext({viewport:phone});
    const page = await context.newPage();
    await page.goto(url.href);
    await scripted(page);
    await page.evaluate(() => { location.hash = '#where'; });
    await page.getByRole('heading', {name:'你要設計哪裡？'}).waitFor();
    await page.evaluate(() => { location.hash = '#entry'; });
    await scripted(page);
    const markup = await page.evaluate(() => {
      // 木質 and 侘寂 gain srcset and src on load (from data-srcset／data-src); the rest must match as written.
      const clean = node => {
        const copy = node.cloneNode(true);
        for (const node of copy.querySelectorAll('[data-srcset]')) { node.removeAttribute('srcset'); node.removeAttribute('src'); }
        // The build-up (#233) adds its parts after load.
        for (const node of copy.querySelectorAll('picture:has([data-part]), [data-part]')) node.remove();
        for (const node of copy.querySelectorAll('[data-stack]')) node.removeAttribute('data-stack');
        return copy.outerHTML.replace(/>\s+</g, '><').trim();
      };
      const shell = document.getElementById('quick-entry-preview').content;
      return {shell:clean(shell.querySelector('.home0-scene')), script:clean(document.querySelector('.home0-scene')),
        shellLinks:[...shell.querySelectorAll('.home0 a')].map(clean), scriptLinks:[...document.querySelectorAll('.home0 a')].map(clean)};
    });
    assert.equal(markup.script, markup.shell, '首頁場景：頁殼與程式一致');
    assert.deepEqual(markup.scriptLinks, markup.shellLinks, '首頁連結：頁殼與程式一致');
    await context.close();
  }
  // The browser takes the file that covers the shown width at the screen's pixel ratio (sharp on 2×), and only that one:
  // the three looks once each on the first load (the shell's markup, then the script takes over), and nothing of another
  // size when B0 is built again by the script.
  for (const [size, dpr] of [[phone, 2], [phone, 3], [{width:844, height:390}, 2], [{width:844, height:390}, 3], [desktop, 2], [{width:1920, height:1080}, 2]]) {
    const context = await browser.newContext({viewport:size, deviceScaleFactor:dpr, hasTouch:size.width < 1024});
    const page = await context.newPage();
    let asked = [];
    const nordDone = [], extra = [];
    const stackFile = name => /-(shell-\d+|big-mask|soft-mask)\./.test(name);
    page.on('request', request => { if (request.url().includes('/home-looks/')) asked.push(new URL(request.url()).pathname.split('/').pop()); });
    // #233: what the build-up adds, in bytes.
    page.on('response', async response => { if (stackFile(response.url())) extra.push((await response.body().catch(() => Buffer.alloc(0))).length); });
    page.on('requestfinished', request => { if (request.url().includes('/home-looks/nord-')) nordDone.push(asked.length); });
    await page.goto(url.href);
    await scripted(page);
    await page.waitForFunction(() => window.draftStore);
    await layersIn(page);
    await stacked(page);
    await page.waitForTimeout(800);
    // naturalWidth is in CSS px once srcset picks a file (file width ÷ its density), so read the file's width from its name.
    const pictures = await page.locator('img.home0-layer:not([data-part])').evaluateAll(items => items.map(item => ({file:item.currentSrc.split('/').pop(),
      natural:Number(item.currentSrc.match(/-(\d+)\.(?:avif|webp)$/)[1]), shown:item.getBoundingClientRect().width})));
    const file = pictures[0].file.match(/-(\d+\.(?:avif|webp))$/)[1];
    assert.deepEqual(pictures.map(picture => picture.file), LAYERS.map(layer => layer + '-' + file), size.width + ' 三張同一尺寸、同一格式');
    assert.ok(pictures.every(picture => picture.natural >= Math.min(2560, picture.shown * dpr) - 1), size.width + ' ' + dpr + '× 不放大：' + JSON.stringify(pictures));
    // A phone on its side shows the home at half the width less the margin, so it needs neither 2560 nor, at 3×, 1800 (#228).
    if (size.width === 844) assert.ok(pictures[0].natural <= 1280, '844×390@' + dpr + ' 不抓 1800 或 2560：' + pictures[0].file);
    assert.deepEqual(asked.filter(name => !stackFile(name)).sort(), pictures.map(picture => picture.file).sort(), size.width + ' 第一次只抓 3 張');
    // The build-up: each look's shell at the same width (AVIF), and its two masks, asked only after the load event.
    const width = file.match(/^\d+/)[0];
    assert.deepEqual(asked.filter(stackFile).sort(), LAYERS.flatMap(look => [look + '-big-mask.avif', look + '-shell-' + width + '.avif', look + '-soft-mask.avif']).sort(),
      size.width + ' 疊加：空屋同一尺寸與兩張遮罩');
    assert.ok(await page.evaluate(() => {
      const load = performance.getEntriesByType('navigation')[0].loadEventStart;
      const app = performance.getEntriesByType('resource').find(entry => /\/oak\.js/.test(entry.name))?.responseEnd ?? Infinity;
      return performance.getEntriesByType('resource').filter(entry => /-(shell-\d+|big-mask|soft-mask)\./.test(entry.name))
        .every(entry => entry.startTime >= load && entry.startTime >= app);
    }), size.width + ' 疊加的圖在 load 與 oak.js 之後才抓');
    if (size === phone && dpr === 3) assert.ok(extra.reduce((sum, bytes) => sum + bytes, 0) <= 300 * 1024, '390@3 疊加多抓 ≤ 300 KB：' + extra);
    // Every layer, finished or part, fills the same box: they line up to the pixel.
    await at(page, 4.4);
    const boxes = await page.locator('img.home0-layer').evaluateAll(items => items.map(item => JSON.stringify([item.offsetLeft, item.offsetTop, item.offsetWidth, item.offsetHeight])));
    assert.equal(boxes.length, 12, size.width + ' 12 層');
    assert.equal(new Set(boxes).size, 1, size.width + ' 各層同一個框');
    assert.deepEqual(await page.locator('img.home0-layer').evaluateAll(items => items.filter(item => getComputedStyle(item).opacity > 0)
      .map(item => getComputedStyle(item).transform)), ['none', 'none', 'none'], size.width + ' 看得到的三層（木質空屋、大件、軟裝）都落定');
    assert.equal(nordDone[0], 1, size.width + ' 北歐先單獨載完，木質和侘寂之後才抓');
    asked = [];
    await start(page).click();
    await page.getByRole('heading', {name:'你要設計哪裡？'}).waitFor();
    await page.goBack();
    await scripted(page);
    await layersIn(page);
    await page.waitForTimeout(800);
    asked = asked.filter(name => !name.includes('-mask.'));
    assert.ok(asked.every(name => name.endsWith('-' + file) || name.endsWith('-' + width + '.avif')) && asked.length <= 6, size.width + ' 回首頁不抓別的尺寸：' + asked.join(','));
    await context.close();
  }
  // #233 the stack at rest lines up with the finished picture: where 木質's big pieces and soft things stand (their masks),
  // the pieces at rest and the finished picture are the same pixels, at five screens. A shift of one screen pixel is the
  // yardstick: lined up must be far closer than that.
  for (const size of [{width:1920, height:1080}, {width:1440, height:900}, phone, {width:844, height:390}, {width:768, height:1024}]) {
    const context = await browser.newContext({viewport:size, deviceScaleFactor:2});
    const page = await context.newPage();
    await page.goto(url.href);
    await scripted(page);
    await stacked(page);
    const clip = await box(page, '.home0-house');
    const shot = async t => { await at(page, t); await page.waitForTimeout(100); return sharp(await page.screenshot({clip})).raw().toBuffer({resolveWithObject:true}); };
    const [rest, done] = [await shot(4.4), await shot(5.5)];
    const {width, height} = rest.info;
    const masks = await Promise.all(['big', 'soft'].map(kind => sharp(new URL('./imagery/home-looks/oak-' + kind + '-mask.avif', import.meta.url).pathname)
      .resize(width, height, {fit:'fill'}).extractChannel(3).raw().toBuffer()));
    const diff = shift => {
      let sum = 0, count = 0;
      for (let y = 0; y < height; y++) for (let x = 1; x < width - 1; x++) {
        const at = y * width + x;
        if (Math.max(masks[0][at], masks[1][at]) < 250) continue;
        const i = at * rest.info.channels, j = (at + shift) * rest.info.channels;
        sum += Math.max(...[0, 1, 2].map(c => Math.abs(rest.data[i + c] - done.data[j + c]))); count++;
      }
      return sum / count;
    };
    const [lined, off] = [diff(0), diff(1)];
    console.log('stack vs finished', size.width + '×' + size.height, lined.toFixed(2), 'one px off', off.toFixed(2));
    assert.ok(lined < off / 3, `${size.width}×${size.height} 疊好的家具與完成圖對齊：差 ${lined.toFixed(2)}，偏 1 px 是 ${off.toFixed(2)}`);
    await context.close();
  }
  console.log('PASS', name, '首頁：版位、15 秒三種風格與標籤同步、疊加對齊、2× 清晰、JS 前後不位移、減少動態、隱藏暫停、慢圖與擋圖、深連結');
}

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try { await run(browser); } finally { await browser.close(); }
}
