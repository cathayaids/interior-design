// #235 對照原圖: on a home read from an uploaded plan, the room view's 平面 lays the drawing under the plan (its outer walls
// on the model's within 3 % of the plan's width), says what was read and where each number came from, flags a room
// drawn unlike its printed size with a link to that room on 讀到的格局, pinches on a phone, and sends nothing out.
// A template layout never offers it. The drawing is the project's own house-A; the AI services are answered here.
//   node prototype/wireframe/plan-compare.e2e.mjs http://127.0.0.1:5173/ [1440|1920|390|320 ...]
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { planResponseFromAnalysis } from '../fast-route/lib/plan.js';
import { wholeHomeFromBrief } from '../fast-route/lib/whole-home-brief.js';
import { houseAAnalysis } from '../fast-route/test/fixtures/plan/house-a.mjs';
import { fakeGenerate, fakeUnderstand } from './fixtures/generate-fixture.mjs';

const base = process.argv[2] ?? 'http://127.0.0.1:5173/';
const widths = (process.argv.slice(3).length ? process.argv.slice(3) : ['1440', '1920', '390', '320']).map(Number);
const shots = process.env.SHOTS;
const origin = new URL(base).origin;
const drawing = readFileSync(new URL('../fast-route/test/fixtures/plan/house-a.png', import.meta.url));
const EXACT = planResponseFromAnalysis(houseAAnalysis);
// The same drawing read wrong (made up here: the reader itself drops a printed size this far off a rectangle's walls):
// 書房 printed 3 × 3 but read as 4.5 × 3, so the model's 9 ㎡ is a third smaller.
const WRONG = {...EXACT, rooms:EXACT.rooms.map(room => room.name === '書房' ? {...room, len:'4.5'} : room)};
// House-A's outer walls in the image's pixels (1120 × 530, 100 px a metre, the house starts at 60 px).
const WALLS = {left:60, right:1060, top:60, bottom:460};
const projectOf = page => new URLSearchParams(new URL(page.url()).hash.split('?')[1] ?? '').get('project');
const stored = (page, id) => page.evaluate(async id => { await window.draftStore.idle(); return window.draftStore.read(id); }, id);
const templateSpaces = [['living', '客廳', '客廳', 5.4, 4.6], ['bed', '主臥', '臥室', 3.6, 3.2], ['bath', '衛浴', '衛浴', 2.4, 1.8]]
  .map(([id, name, kind, w, d]) => ({id, name, kind, w, d, h:2.8, defaults:[w, d], window:'半窗'}));
const template = {quickDesign:true, designStyles:[{index:6, weight:100}], designStylesFrom:'picked', spaces:templateSpaces,
  homeModel:wholeHomeFromBrief(templateSpaces, '一房一廳，房間都接到走道'), room:0, style:0, activeSpace:0, unlocked:true,
  seen3D:true, sceneMode:'plan', resultSaved:true};

/** Two fingers on the screen, moved apart (Chromium's touch input). */
async function pinch(page, centre, from, to) {
  const session = await page.context().newCDPSession(page);
  const points = d => [{x:centre.x - d, y:centre.y, id:1}, {x:centre.x + d, y:centre.y, id:2}];
  await session.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:points(from)});
  for (let k = 1; k <= 6; k++) await session.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:points(from + (to - from) * k / 6)});
  await session.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
  await session.detach();
}

async function run(width) {
  const phone = width < 600;
  const browser = await chromium.launch();
  const context = await browser.newContext({viewport:{width, height:phone ? 844 : width >= 1920 ? 1080 : 900}, hasTouch:phone, isMobile:phone, reducedMotion:'reduce'});
  let answer = EXACT;
  const sent = [];
  await context.route(/^https?:\/\//, route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/api/read-plan') return route.fulfill({json:answer});
    if (url.pathname === '/api/generate-space') {
      const body = route.request().postDataJSON();
      if (body.step === 'understand') return route.fulfill({json:fakeUnderstand(body.idea)});
      return route.fulfill({json:{...fakeGenerate(body), homeModel:body.conditions?.homeModel}});
    }
    return route.continue();
  });
  await context.addInitScript(draft => {
    if (localStorage.getItem('p235-seeded')) return;
    localStorage.setItem('interior-design.project.v2:p235-template', JSON.stringify({v:2, id:'p235-template', name:'p235', page:'result', rev:1, activeAt:Date.now(), draft}));
    localStorage.setItem('p235-seeded', '1');
  }, template);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
  page.on('request', request => sent.push(request));
  const main = page.locator('main');
  const shot = async name => shots && page.screenshot({path:`${shots}/${name}-${width}.png`});
  const toggle = main.getByRole('button', {name:'對照原圖', exact:true});

  // 1. A template layout never offers it, in 平面 or 環繞.
  await page.goto(base + '?flow=quick#result?project=p235-template&view=plan');
  await main.locator('.focus-home-plan svg').waitFor();
  assert.equal(await toggle.count(), 0, 'no 對照原圖 on a template, 平面');
  await main.locator('.board-modes').getByRole('button', {name:'環繞', exact:true}).click();
  await page.waitForFunction(() => /view=orbit/.test(location.hash));
  assert.equal(await toggle.count(), 0, 'no 對照原圖 on a template, 環繞');

  const upload = async () => {
    await page.goto(base + '?flow=quick#where');
    if (phone) await main.locator('.where-tabs').getByRole('button', {name:'我有圖', exact:true}).click();
    await main.getByLabel('上傳平面圖').setInputFiles({name:'house-a.png', mimeType:'image/png', buffer:drawing});
    await page.waitForFunction(() => location.hash.startsWith('#pick?'));
    await main.getByRole('button', {name:'變成 3D'}).click();
    await page.waitForFunction(() => location.hash.startsWith('#result?'), null, {timeout:30000});
    if (await main.locator('.result-home').count()) await page.getByRole('button', {name:'房間', exact:true}).first().click();
    await toggle.waitFor();
    assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
  };
  const compare = async () => {
    const before = sent.length;
    await toggle.click();
    await page.waitForFunction(() => /view=plan/.test(location.hash) && document.querySelector('.focus-home-plan[data-source-loaded]'));
    assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
    // The drawing comes from this device's own store: nothing is sent to show it.
    assert.deepEqual(sent.slice(before).filter(request => request.method() !== 'GET' || !request.url().startsWith(origin)).map(request => request.url()), []);
  };

  // 2. The exact read: the drawing sits on the model, the summary is what was stored, no room is flagged.
  await upload();
  await shot('p235-before');
  await compare();
  const plan = main.locator('.focus-home-plan');
  const fit = await plan.locator('svg.whole-home-plan').evaluate((svg, walls) => {
    const image = svg.querySelector('.plan-compare-image'), box = image.getBoundingClientRect();
    const scale = box.width / 1120;
    // The model's rooms run wall to wall, so their outer edge is the outer wall's line.
    const all = [...svg.querySelectorAll(':scope > polygon')].flatMap(shape => [...shape.points].map(point => [point.x, point.y]));
    const ctm = svg.getScreenCTM(), at = ([x, z]) => new DOMPoint(x, z).matrixTransform(ctm);
    const xs = all.map(p => at(p).x), ys = all.map(p => at(p).y);
    const model = {left:Math.min(...xs), right:Math.max(...xs), top:Math.min(...ys), bottom:Math.max(...ys)};
    const drawn = {left:box.left + walls.left * scale, right:box.left + walls.right * scale, top:box.top + walls.top * scale, bottom:box.top + walls.bottom * scale};
    const span = model.right - model.left;
    return {span, worst:Math.max(...Object.keys(walls).map(side => Math.abs(model[side] - drawn[side]))) / span, opacity:image.getAttribute('opacity')};
  }, WALLS);
  assert.ok(fit.span > 100, 'the plan is drawn: ' + fit.span);
  assert.ok(fit.worst <= 0.03, 'outer walls within 3 % of the plan width, off by ' + (fit.worst * 100).toFixed(2) + ' %');
  const draft = (await stored(page, projectOf(page))).draft;
  const named = draft.spaces.filter(space => space.name && !space.assumed && space.kind !== '走道');
  const count = kinds => named.filter(space => kinds.includes(space.kind)).length;
  const read = await main.locator('.plan-compare-read').innerText();
  assert.match(read.replace(/\s+/g, ' '), new RegExp(`讀到： ?${count(['臥室'])} 房 ${count(['客廳', '餐廳'])} 廳 ${count(['衛浴'])} 衛 ?圖上`), read);
  assert.match(read, /權狀 [\d.]+ 坪\s*(圖上|暫估|你改的)/);
  assert.match(read, /室內 [\d.]+ 坪\s*(圖上|暫估|你改的)/);
  await main.getByText('每間大小都和原圖對得上。', {exact:true}).waitFor();
  const slider = main.getByRole('slider', {name:'原圖濃淡'});
  await slider.fill('80');
  assert.equal(await plan.locator('.plan-compare-image').getAttribute('opacity'), '0.8');
  // Zoom: two fingers on a phone, + on a desktop.
  const frame = plan.locator('.plan-compare-frame');
  // The whole plan is on screen beside the card (#240 F4: a near-square plan ran past the bottom); a shorter window
  // makes house-A's run past it the same way.
  const fits = () => page.waitForFunction(() => {
    const svg = document.querySelector('.plan-compare-frame svg').getBoundingClientRect();
    const box = document.querySelector('.focus-home-plan').getBoundingClientRect();
    return svg.height > 100 && svg.top >= box.top - 1 && svg.bottom <= Math.min(innerHeight, box.bottom) + 1;
  }, null, {timeout:3000}).catch(async () => assert.fail('the plan is on screen: ' + JSON.stringify(await frame.locator('svg').boundingBox()) + ' in ' + JSON.stringify(page.viewportSize())));
  await fits();
  if (!phone) {
    const size = page.viewportSize();
    await page.setViewportSize({width:size.width, height:600});
    await fits();
    await page.setViewportSize(size);
    await fits();
  }
  const unzoomed = await frame.locator('svg').boundingBox();
  if (phone) {
    const box = await frame.boundingBox();
    await pinch(page, {x:box.x + box.width / 2, y:box.y + box.height / 2}, 30, 110);
  } else await plan.getByRole('button', {name:'放大平面'}).click();
  await page.waitForFunction(() => Number(document.querySelector('.plan-compare-frame')?.dataset.planZoom) > 1.4);
  // The drawing itself grows, not just the number (#240 F1: a pinch moved data-plan-zoom while the plan stayed put).
  await page.waitForFunction(before => {
    const now = document.querySelector('.plan-compare-frame svg').getBoundingClientRect().width;
    return now > before * Number(document.querySelector('.plan-compare-frame').dataset.planZoom) * 0.95;
  }, unzoomed.width, {timeout:3000}).catch(async () => assert.fail('the plan is drawn larger: ' + JSON.stringify(await frame.locator('svg').boundingBox()) + ' vs ' + JSON.stringify(unzoomed)));
  const overflow = await page.evaluate(() => document.scrollingElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 0, 'no sideways scroll: ' + overflow);
  await plan.getByRole('button', {name:'適合畫面'}).click();
  await shot('p235-compare');
  // Off again: the plan is plain, the switch stays, and the drawing's blob is let go; on again reads it afresh.
  const blob = await plan.locator('.plan-compare-image').getAttribute('href');
  const readable = url => page.evaluate(url => fetch(url).then(() => true, () => false), url);
  assert.ok(blob.startsWith('blob:') && await readable(blob), 'the drawing is a live blob while shown');
  await toggle.click();
  await page.waitForFunction(() => !document.querySelector('.plan-compare-image'));
  assert.equal(await readable(blob), false, 'turning 對照原圖 off revokes the blob');
  await toggle.click();
  await page.waitForFunction(() => document.querySelector('.focus-home-plan[data-source-loaded] .plan-compare-image')?.getAttribute('href')?.startsWith('blob:'));
  const again = await plan.locator('.plan-compare-image').getAttribute('href');
  assert.ok(again !== blob && await readable(again), 'on again shows a fresh blob');
  // Leaving the page lets it go too.
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide', {persisted:false})));
  assert.equal(await readable(again), false, 'pagehide revokes the blob');
  // Back from the back-forward cache, the overlay still showing reads the drawing again.
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', {persisted:true})));
  await page.waitForFunction(old => {
    const href = document.querySelector('.plan-compare-image')?.getAttribute('href');
    return href?.startsWith('blob:') && href !== old;
  }, again);
  assert.ok(await readable(await plan.locator('.plan-compare-image').getAttribute('href')), 'restored page shows a live blob');
  // The two probes of a revoked blob are the only failed loads the browser reports here.
  const probes = errors.filter(error => error === 'console: Failed to load resource: net::ERR_FILE_NOT_FOUND');
  assert.equal(probes.length, 2, errors.join('\n'));
  errors.splice(0, errors.length, ...errors.filter(error => !probes.includes(error)));

  // 3. The wrong read: 書房 is flagged red, and its link opens 書房 on 讀到的格局.
  answer = WRONG;
  await upload();
  await compare();
  const flag = main.locator('.plan-compare-flags li[data-flag="area"]');
  await flag.waitFor();
  assert.match(await flag.innerText(), /書房[\s\S]*圖上約 4.1 坪，模型約 2.7 坪/);
  assert.equal(await main.locator('.plan-compare-flags li').count(), 1);
  await shot('p235-flag');
  await flag.getByRole('link', {name:'讀錯了？改書房'}).click();
  await page.waitForFunction(() => location.hash.startsWith('#plan-check?') && /[?&]room=/.test(location.hash));
  await page.waitForFunction(() => document.activeElement?.id === 'plan-check-editor-title');
  assert.equal(await main.locator('#plan-check-editor-title').innerText(), '書房');
  // Its walls come from the drawing: the room says which two sizes disagree and what can fix it.
  // The first way out it names is the one that clears the flag (#240 F3: 改房型 changes no size).
  assert.match(await main.locator('.plan-check-mismatch').innerText(), /圖上寫的大小約 4.1 坪，照牆線量是 2.7 坪。要讓兩者對上，請換一張較清楚的平面圖/);
  await shot('p235-fix');

  assert.deepEqual(errors, []);
  await browser.close();
  console.log('ok', width);
}

for (const width of widths) await run(width);
