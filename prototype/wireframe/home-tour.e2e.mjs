// #236 自動導覽: on the whole-home 3D the walk loads only on a tap, starts at the front door, names each room it
// pauses in, stops on a tap and hands the 3D back; reduced motion offers 下載影片 alone; 下載影片 saves a video.
//   node prototype/wireframe/home-tour.e2e.mjs http://127.0.0.1:5173/ [check|strips|download] [out-dir]
// strips: frame strips of the walk on 套房, 2房1廳 and 3房2廳 into out-dir (default /tmp/home-tour-strips).
import { strict as assert } from 'node:assert';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { fakeGenerate } from './fixtures/generate-fixture.mjs';
import { TOUR_PAUSE } from '../fast-route/lib/tour-path.js';

const base = process.argv[2] ?? 'http://127.0.0.1:5173/';
const mode = process.argv[3] ?? 'check';
const out = process.argv[4] ?? '/tmp/home-tour-strips';
let failed = 0;

async function open(browser, {width, height, layout, reducedMotion = 'no-preference', phone = width < 600}) {
  const context = await browser.newContext({viewport:{width, height}, hasTouch:phone, isMobile:phone, reducedMotion, acceptDownloads:true});
  await context.route('**/api/generate-space', route => {
    const body = route.request().postDataJSON();
    const result = fakeGenerate(body);
    return route.fulfill({json:{...result, homeModel:body.conditions?.homeModel ?? result.homeModel}});
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
  const main = page.locator('main');
  await page.goto(base + '?flow=quick#entry');
  await main.getByRole('link', {name:/開始設計/}).first().click();
  if (layout) await main.getByRole('group', {name:'整層格局'}).getByRole('button', {name:layout, exact:true}).click();
  await main.getByRole('button', {name:'下一步：挑風格'}).click();
  await page.waitForFunction(() => location.hash.startsWith('#styles?'));
  await main.getByRole('button', {name:'侘寂', exact:true}).click();
  await main.getByRole('button', {name:'變成 3D'}).click();
  await page.waitForFunction(() => location.hash.startsWith('#result?'), null, {timeout:30000});
  await page.locator('.result-home canvas').waitFor({timeout:20000});
  await page.waitForFunction(() => globalThis.home3D?.stats().ready, null, {timeout:20000});
  return {context, page, errors};
}

const tourLoaded = page => page.evaluate(() => performance.getEntriesByType('resource').some(entry => /\/home-tour\.js/.test(entry.name)));

async function step(name, body) {
  try { await body(); console.log('PASS', name); }
  catch (error) { failed++; console.log('FAIL', name, '\n ', error.message.split('\n').slice(0, 5).join('\n  ')); }
}

async function check(browser, [width, height]) {
  const {context, page, errors} = await open(browser, {width, height});
  const bar = page.getByRole('group', {name:'自動導覽'});
  await step(width + ' the tour waits for a tap: two buttons, no tour code yet', async () => {
    await bar.getByRole('button', {name:'自動導覽'}).waitFor();
    await bar.getByRole('button', {name:'下載影片'}).waitFor();
    assert.equal(await tourLoaded(page), false, 'home-tour.js is not fetched before the tap');
  });
  await step(width + ' 自動導覽 walks from the front door and names the rooms it pauses in', async () => {
    // a second tap while the code loads must not start a second walk (a second WebGL)
    // (both in one go: Playwright's own click waits for an idle page, so its second click lands after the walk began)
    await bar.getByRole('button', {name:'自動導覽'}).evaluate(button => { button.click(); button.click(); });
    await page.waitForFunction(() => globalThis.homeTour?.playing(), null, {timeout:20000});
    assert.equal(await tourLoaded(page), true);
    assert.equal(await page.locator('.home-tour-canvas').count(), 1, 'one walk');
    const first = await page.evaluate(() => globalThis.homeTour.stats());
    assert.ok(first.duration >= 10 && first.duration <= 45, 'a walk of a sensible length ' + first.duration);
    const door = await page.evaluate(() => { const {plan} = globalThis.homeTour; return Math.hypot(plan.start[0] - plan.door[0], plan.start[1] - plan.door[1]); });
    assert.ok(door < 0.8, 'starts just inside the front door ' + door.toFixed(2));
    // read the caption in the same moment it shows: a pause is only TOUR_PAUSE long
    const label = await (await page.waitForFunction(() => {
      const caption = document.querySelector('.home-tour-room');
      return caption && !caption.hidden && caption.textContent.trim();
    }, null, {timeout:12000})).jsonValue();
    assert.ok(first.stops.includes(label), `the caption names a stop (${label} in ${first.stops})`);
    const later = await page.evaluate(() => globalThis.homeTour.stats());
    assert.ok(later.clock > first.clock && later.frames > first.frames, 'the walk moves on');
    await bar.getByRole('button', {name:'停止導覽'}).waitFor();
  });
  await step(width + ' a tap on the walk stops it and hands the 3D back', async () => {
    const box = await page.locator('.home-tour-canvas').boundingBox();
    if (width < 600) await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    else await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.locator('.home-tour-canvas').waitFor({state:'detached', timeout:3000});
    assert.equal(await page.evaluate(() => globalThis.homeTour), undefined);
    await bar.getByRole('button', {name:'自動導覽'}).waitFor();
    assert.ok(await page.evaluate(() => globalThis.home3D?.stats().ready), 'the whole-home 3D is still there');
  });
  await step(width + ' no horizontal overflow and the buttons stay inside the 3D', async () => {
    const {scroll, inner} = await page.evaluate(() => ({scroll:document.documentElement.scrollWidth, inner:innerWidth}));
    assert.ok(scroll <= inner, `page ${scroll} > ${inner}`);
    const frame = await page.locator('.result-home .whole-home-3d').boundingBox();
    const box = await bar.boundingBox();
    assert.ok(box.x >= frame.x && box.x + box.width <= frame.x + frame.width && box.y + box.height <= frame.y + frame.height, 'bar inside the 3D');
  });
  await step(width + ' 0 console errors', async () => assert.deepEqual(errors, []));
  await context.close();
}

async function reduced(browser) {
  const {context, page, errors} = await open(browser, {width:1440, height:900, reducedMotion:'reduce'});
  await step('reduced motion: 下載影片 only, no autoplay', async () => {
    const bar = page.getByRole('group', {name:'自動導覽'});
    await bar.getByRole('button', {name:'下載影片'}).waitFor();
    assert.equal(await bar.getByRole('button', {name:'自動導覽'}).count(), 0);
    await page.waitForTimeout(800);
    assert.equal(await tourLoaded(page), false);
    assert.deepEqual(errors, []);
  });
  await context.close();
}

async function strips(browser) {
  mkdirSync(out, {recursive:true});
  for (const [layout, name] of [['套房', 'studio'], ['2房1廳', '2bed'], ['3房2廳', '3bed']]) {
    const {context, page, errors} = await open(browser, {width:1440, height:900, layout});
    await page.getByRole('group', {name:'自動導覽'}).getByRole('button', {name:'自動導覽'}).click();
    await page.waitForFunction(() => globalThis.homeTour?.playing(), null, {timeout:20000});
    await page.evaluate(() => globalThis.homeTour.ready);
    await page.evaluate(() => globalThis.homeTour.stop());
    const info = await page.evaluate(() => {
      const {plan} = globalThis.homeTour;
      return {duration:plan.duration, stops:plan.stops.map(stop => ({label:stop.label, t:stop.t})), skipped:plan.skipped};
    });
    // one frame a second, plus the middle of every pause
    const times = [...new Set([...Array.from({length:Math.floor(info.duration) + 1}, (_, i) => i), ...info.stops.map(stop => stop.t + TOUR_PAUSE / 2)]
      .map(t => Math.round(Math.min(t, info.duration) * 100) / 100))].sort((a, b) => a - b);
    const sheet = await page.evaluate(async times => {
      const cells = [];
      for (const t of times) {
        const url = globalThis.homeTour.still(t);
        const image = new Image();
        image.src = url;
        await image.decode();
        const at = globalThis.homeTour.plan.at(t);
        cells.push({image, t, label:at.label});
      }
      const w = 384, h = 216, columns = 6, rows = Math.ceil(cells.length / columns);
      const canvas = Object.assign(document.createElement('canvas'), {width:w * columns, height:h * rows});
      const context = canvas.getContext('2d');
      context.fillStyle = '#1F1D1A';
      context.fillRect(0, 0, canvas.width, canvas.height);
      cells.forEach(({image, t, label}, i) => {
        const x = (i % columns) * w, y = Math.floor(i / columns) * h;
        context.drawImage(image, x + 2, y + 2, w - 4, h - 4);
        context.fillStyle = 'rgba(31,29,26,.75)';
        context.fillRect(x + 2, y + 2, label ? 150 : 64, 26);
        context.fillStyle = '#FFFFFF';
        context.font = '600 15px system-ui, "PingFang TC", sans-serif';
        context.fillText(t.toFixed(1) + ' s' + (label ? '  ' + label : ''), x + 10, y + 20);
      });
      return canvas.toDataURL('image/jpeg', 0.86);
    }, times);
    writeFileSync(`${out}/tour-${name}.jpg`, Buffer.from(sheet.split(',')[1], 'base64'));
    console.log(name, JSON.stringify({duration:+info.duration.toFixed(1), stops:info.stops.map(stop => stop.label), skipped:info.skipped, frames:times.length, errors}));
    await context.close();
  }
}

async function download(browser) {
  const {context, page, errors} = await open(browser, {width:1440, height:900});
  await step('下載影片 records the walk on the device and saves a video', async () => {
    const uploads = [];
    page.on('request', request => { if (!request.url().startsWith(base) && !request.url().startsWith('data:') && !request.url().startsWith('blob:')) uploads.push(request.url()); });
    const saved = page.waitForEvent('download', {timeout:120000});
    await page.getByRole('group', {name:'自動導覽'}).getByRole('button', {name:'下載影片'}).click();
    await page.locator('.home-tour-status', {hasText:'正在錄影'}).waitFor({timeout:20000});
    const file = await saved;
    const path = `${out}/${file.suggestedFilename()}`;
    mkdirSync(out, {recursive:true});
    await file.saveAs(path);
    const {size} = await import('node:fs').then(fs => fs.statSync(path));
    assert.match(file.suggestedFilename(), /^整戶導覽\.(mp4|webm)$/);
    assert.ok(size > 200_000 && size <= 25_000_000, 'video size ' + size);
    await page.locator('.home-tour-status', {hasText:'影片已下載'}).waitFor({timeout:5000});
    assert.deepEqual(uploads, [], 'nothing leaves the device');
    assert.deepEqual(errors, []);
    console.log('video', path, size);
  });
  await context.close();
}

// a Mac draws with its GPU (the strips get shadows); elsewhere headless Chrome draws in software
const browser = await chromium.launch({args:process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : []});
try {
  if (mode === 'strips') await strips(browser);
  else if (mode === 'download') await download(browser);
  else {
    for (const screen of [[1440, 900], [390, 844]]) await check(browser, screen);
    await reduced(browser);
  }
} finally {
  await browser.close();
}
if (failed) { console.log(failed + ' failed'); process.exit(1); }
