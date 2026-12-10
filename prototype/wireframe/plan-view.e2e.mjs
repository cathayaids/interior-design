// #178 / #180: the plan drawings as a person sees them. The result's 平面 and the 風水 page's whole home use the sans
// font, fit their frame before any zoom, zoom and pan (buttons, wheel, trackpad pinch, drag, two fingers) and go back
// with 適合畫面, keep the view when the page is drawn again, and read on paper: no near-uniform dark render, in 2D or
// in the 3D views at any light. Seeded projects, no AI calls.
//   node prototype/wireframe/plan-view.e2e.mjs http://127.0.0.1:5173/ [all|390|1440|1920|scroll|3d]
import { strict as assert } from 'node:assert';
import { chromium } from 'playwright';
import { wholeHomeFromBrief } from '../fast-route/lib/whole-home-brief.js';

const base = process.argv[2] ?? 'http://127.0.0.1:5173/';
const only = process.argv[3] ?? 'all';
const origin = new URL(base).origin;
const ROOM_TYPES = ['客廳', '臥室', '餐廳', '廚房', '衛浴', '書房'];
const LIGHTS = ['morning', 'noon', 'evening', 'night'];
let failed = 0;

const roomDraft = (kind, light = 'noon') => ({quickDesign:true, designStyles:[{index:7, weight:100}], designStylesFrom:'picked',
  spaces:[{id:'r1', name:kind, kind, w:3.4, d:3, h:2.8, defaults:[3.4, 3], window:'半窗'}], room:0, style:0, activeSpace:0,
  unlocked:true, seen3D:true, sceneMode:'orbit', daylight:light});
const homeSpaces = [['living', '客廳', '客廳', 5.4, 4.6, '落地窗'], ['kitchen', '廚房', '廚房', 3, 2.6, '半窗'],
  ['bath', '衛浴', '衛浴', 2.4, 1.8, '無窗'], ['bed', '主臥', '臥室', 3.6, 3.2, '半窗'], ['bed2', '次臥', '臥室', 3, 2.8, '半窗']]
  .map(([id, name, kind, w, d, window]) => ({id, name, kind, w, d, h:2.8, defaults:[w, d], window}));
const homeDraft = {quickDesign:true, designStyles:[{index:6, weight:100}], designStylesFrom:'picked', spaces:homeSpaces,
  homeModel:wholeHomeFromBrief(homeSpaces, '兩房一廳，房間都接到走道'), room:0, style:0, activeSpace:0, unlocked:true,
  seen3D:true, sceneMode:'orbit', resultSaved:true, fengOn:true};

async function open(browser, [width, height], seeds) {
  const phone = width < 600;
  const context = await browser.newContext({viewport:{width, height}, hasTouch:phone, isMobile:phone, reducedMotion:'reduce', serviceWorkers:'block'});
  await context.route(/^https?:\/\//, route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/api/curate-space') return route.continue();
    if (url.pathname.startsWith('/api/')) return route.fulfill({status:503, json:{enabled:false}});
    return route.continue();
  });
  await context.addInitScript(seeds => {
    for (const [id, draft] of Object.entries(seeds)) {
      if (localStorage.getItem('plan-view-seeded:' + id)) continue;
      localStorage.setItem('interior-design.project.v2:' + id, JSON.stringify({v:2, id, name:id, page:'edit', rev:1, activeAt:Date.now(), draft}));
      localStorage.setItem('interior-design.opened.v1:' + id, String(Date.now()));
      localStorage.setItem('plan-view-seeded:' + id, '1');
    }
  }, seeds);
  // Counts the screen-width listeners alive on the page, so a redraw that leaves its old ones behind shows.
  await context.addInitScript(() => {
    const proto = MediaQueryList.prototype, add = proto.addEventListener, remove = proto.removeEventListener;
    window.__widthListeners = 0;
    proto.addEventListener = function (type, ...rest) { if (type === 'change') window.__widthListeners++; return add.call(this, type, ...rest); };
    proto.removeEventListener = function (type, ...rest) { if (type === 'change') window.__widthListeners--; return remove.call(this, type, ...rest); };
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  return {context, page, errors, phone};
}

const step = async (label, body) => {
  try { await body(); console.log('PASS', label); }
  catch (error) { failed++; console.log('FAIL', label, '\n ', error.message.split('\n').slice(0, 6).join('\n  ')); }
};

/** The plan picture's own drawing, opened as the <img> shows it (no page fonts, no page CSS): its fonts, walls, labels
 *  and the drawn box inside its viewBox. */
async function drawing(context, img) {
  const src = await img.getAttribute('src');
  const doc = await context.newPage();
  await doc.goto(src);
  const found = await doc.evaluate(() => {
    const svg = document.querySelector('svg');
    const luminance = colour => {
      const [r, g, b] = colour.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => v / 255)
        .map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const paper = luminance('rgb(246,244,239)');
    const contrast = colour => (Math.max(paper, luminance(colour)) + 0.05) / (Math.min(paper, luminance(colour)) + 0.05);
    const texts = [...svg.querySelectorAll('text')].filter(text => text.textContent.trim() && text.getBBox().width > 0);
    const walls = [...svg.querySelectorAll('.wall, .whole-home-wall, [data-wall] path, path[stroke-width]')]
      .filter(wall => { const box = wall.getBBox(); return box.width + box.height > 0; });
    const wallInk = walls.map(wall => { const style = getComputedStyle(wall);
      return style.fill !== 'none' && !style.fill.startsWith('url') ? style.fill : style.stroke; }).filter(colour => /rgb/.test(colour));
    const box = svg.getBBox();
    return {
      fonts:[...new Set(texts.map(text => getComputedStyle(text).fontFamily))],
      labels:texts.length, walls:walls.length,
      fontSizes:texts.map(text => [text.textContent.trim(), parseFloat(getComputedStyle(text).fontSize)]),
      textContrast:Math.min(...texts.map(text => contrast(getComputedStyle(text).fill))),
      wallContrast:Math.max(0, ...wallInk.map(contrast)),
      viewBox:svg.viewBox.baseVal && [svg.viewBox.baseVal.x, svg.viewBox.baseVal.y, svg.viewBox.baseVal.width, svg.viewBox.baseVal.height],
      box:[box.x, box.y, box.width, box.height],
    };
  });
  await doc.close();
  return found;
}

/** Where the drawing lands on the page before any zoom: the viewBox fitted into the <img> box (object-fit: contain). */
async function drawnBox(img, {viewBox:[vx, vy, vw, vh], box:[bx, by, bw, bh]}) {
  const rect = await img.evaluate(node => { const r = node.getBoundingClientRect(); return {x:r.x, y:r.y, w:r.width, h:r.height}; });
  const scale = Math.min(rect.w / vw, rect.h / vh);
  const left = rect.x + (rect.w - vw * scale) / 2, top = rect.y + (rect.h - vh * scale) / 2;
  return {x:left + (bx - vx) * scale, y:top + (by - vy) * scale, r:left + (bx - vx + bw) * scale, b:top + (by - vy + bh) * scale};
}

/** The smallest label as drawn on the page before any zoom, in CSS px (the drawing's font size × the fit scale). */
async function smallestLabel(img, {viewBox:[, , vw, vh], fontSizes}) {
  const {w, h} = await img.evaluate(node => ({w:node.clientWidth, h:node.clientHeight}));
  const scale = Math.min(w / vw, h / vh);
  return fontSizes.map(([text, size]) => [text, Math.round(size * scale * 10) / 10]).sort((a, b) => a[1] - b[1])[0];
}

/** AESTHETIC-BAR: on a phone every label reads at 11 px or more before any zoom. */
async function assertReadable(img, found, phone, label) {
  const [text, size] = await smallestLabel(img, found);
  if (phone) assert.ok(size >= 11, `${label}: 「${text}」 is ${size} px on a phone`);
}

const boxOf = locator => locator.evaluate(node => { const r = node.getBoundingClientRect(); return {x:r.x, y:r.y, r:r.right, b:r.bottom}; });
const overlaps = (a, b) => a.x < b.r && b.x < a.r && a.y < b.b && b.y < a.b;
function assertInside(drawn, frame, margin, label) {
  assert.ok(drawn.x >= frame.x + margin && drawn.y >= frame.y + margin && drawn.r <= frame.r - margin && drawn.b <= frame.b - margin,
    `${label}: drawn ${JSON.stringify(round(drawn))} not inside ${JSON.stringify(round(frame))} with ${margin}px`);
}
const round = box => Object.fromEntries(Object.entries(box).map(([k, v]) => [k, Math.round(v)]));

/** Share of the clip's pixels that are dark (luminance under 60 of 255). */
async function darkShare(page, clip) {
  const png = await page.screenshot({clip});
  return page.evaluate(async data => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), {width:image.width, height:image.height});
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const {data:px} = context.getImageData(0, 0, canvas.width, canvas.height);
    let dark = 0;
    for (let i = 0; i < px.length; i += 4) if (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2] < 60) dark++;
    return dark / (px.length / 4);
  }, png.toString('base64'));
}

const assertSans = (fonts, label) => {
  assert.ok(fonts.length, label + ': no labels');
  for (const font of fonts) {
    assert.match(font, /PingFang TC/, `${label}: ${font}`);
    assert.match(font, /Noto Sans TC/, `${label}: ${font}`);
    assert.doesNotMatch(font.replace(/sans-serif/g, ''), /serif/i, `${label}: ${font}`);
  }
};
const zoomOf = viewport => viewport.getAttribute('data-plan-zoom').then(Number);
const shift = img => img.evaluate(node => {
  const match = node.style.transform.match(/translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([\d.]+)\)/);
  return match ? match.slice(1).map(Number) : [0, 0, 1];
});

/** Two fingers on the screen, moved apart (Chromium's touch input). */
async function pinch(page, centre, from, to) {
  const session = await page.context().newCDPSession(page);
  const points = d => [{x:centre.x - d, y:centre.y, id:1}, {x:centre.x + d, y:centre.y, id:2}];
  await session.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:points(from)});
  for (let k = 1; k <= 6; k++) {
    await session.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:points(from + (to - from) * k / 6)});
  }
  await session.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
  await session.detach();
}

async function zoomChecks(page, viewport, img, controls, phone, label) {
  const zoomIn = controls.getByRole('button', {name:'放大平面'});
  const zoomOut = controls.getByRole('button', {name:'縮小平面'});
  const fit = controls.getByRole('button', {name:'適合畫面'});
  assert.equal(await zoomOf(viewport), 1, label + ': opens at its first view');
  assert.ok(await zoomOut.isDisabled() && await fit.isDisabled(), label + ': nothing to undo at the first view');
  await zoomIn.click();
  assert.equal(await zoomOf(viewport), 1.5, label + ': + zooms in');
  assert.equal(await controls.locator('output').textContent(), '150%');
  await zoomOut.click();
  assert.equal(await zoomOf(viewport), 1, label + ': − zooms back out');
  const frame = await viewport.boundingBox();
  const centre = {x:frame.x + frame.width / 2, y:frame.y + frame.height / 2};
  if (phone) {
    await pinch(page, centre, 30, 110);
    const pinched = await zoomOf(viewport);
    assert.ok(pinched > 2, label + ': two fingers pinch it bigger, got ' + pinched);
    // The pinch moved the drawing; the next tap on + is still a tap.
    await zoomIn.tap();
    await page.waitForTimeout(250);
    assert.ok(await zoomOf(viewport) > pinched, `${label}: + right after a pinch zooms in (${pinched} → ${await zoomOf(viewport)})`);
  } else {
    // The wheel zooms at the pointer: the point under it stays put.
    const point = {x:centre.x + frame.width / 6, y:centre.y};
    await page.mouse.move(point.x, point.y);
    await page.mouse.wheel(0, -300);
    await page.waitForTimeout(100);
    const wheeled = await zoomOf(viewport);
    assert.ok(wheeled > 1.5, label + ': the wheel zooms in, got ' + wheeled);
    const [x] = await shift(img);
    assert.ok(x < 0, label + ': zoomed at the pointer (to its right), the drawing moves left');
    // A trackpad pinch is a wheel with ctrlKey.
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -40);
    await page.keyboard.up('Control');
    await page.waitForTimeout(100);
    assert.ok(await zoomOf(viewport) > wheeled, label + ': a trackpad pinch zooms in');
    // A drag pans the zoomed drawing.
    const before = await shift(img);
    await page.mouse.move(centre.x, centre.y);
    await page.mouse.down();
    await page.mouse.move(centre.x + 60, centre.y + 30, {steps:5});
    await page.mouse.up();
    const after = await shift(img);
    assert.ok(after[0] > before[0] + 30 && after[1] > before[1] + 10, `${label}: a drag pans it (${before} → ${after})`);
  }
  await fit.click();
  await page.waitForTimeout(250);
  assert.equal(await zoomOf(viewport), 1, label + ': 適合畫面 goes back');
  assert.equal(await img.evaluate(node => node.style.transform), '', label + ': 適合畫面 restores the first view');
}

async function resultPlan(browser, size) {
  const [width] = size;
  const {context, page, errors, phone} = await open(browser, size, {'plan-room':roomDraft('客廳')});
  const stage = page.locator('.focus-scene-stage[data-mode="plan"]');
  const img = stage.locator('img.focus-scene-plan');
  const controls = page.locator('.plan-zoom');
  await step(`${width} result 平面: sans labels${phone ? ' of 11 px or more' : ''}, walls and labels that read on paper`, async () => {
    await page.goto(base + '#result?project=plan-room&view=plan');
    await img.waitFor();
    await page.waitForTimeout(500);
    const found = await drawing(context, img);
    assertSans(found.fonts, 'result 平面');
    await assertReadable(img, found, phone, 'result 平面');
    assert.ok(found.walls > 0 && found.labels > 0, `walls ${found.walls}, labels ${found.labels}`);
    assert.ok(found.textContrast >= 4.5, 'label contrast ' + found.textContrast.toFixed(2));
    assert.ok(found.wallContrast >= 3, 'wall contrast ' + found.wallContrast.toFixed(2));
    const scene = page.locator('.board-scene');
    const background = await scene.evaluate(node => getComputedStyle(node).backgroundColor);
    assert.equal(background, 'rgb(246, 244, 239)', 'the 平面 is on paper');
    const box = await scene.boundingBox();
    const share = await darkShare(page, box);
    assert.ok(share <= 0.9 && share < 0.2, 'dark share ' + (share * 100).toFixed(1) + '%');
  });
  await step(`${width} result 平面: fits its frame with margin, under no control`, async () => {
    const found = await drawing(context, img);
    const drawn = await drawnBox(img, found);
    assertInside(drawn, await boxOf(page.locator('.board-scene')), 8, 'result 平面');
    for (const selector of ['.board-header', '.board-footer', '.board-dock', '.plan-zoom']) {
      for (const part of await page.locator(selector).all()) {
        if (!await part.isVisible()) continue;
        const parts = await part.locator(':scope > *').all();
        for (const piece of parts.length ? parts : [part]) {
          if (await piece.isVisible()) assert.ok(!overlaps(drawn, await boxOf(piece)), `${selector} covers the drawing`);
        }
      }
    }
  });
  await step(`${width} result 平面: zoom and pan, then 適合畫面`, async () => {
    await zoomChecks(page, stage, img, controls, phone, 'result 平面');
  });
  await step(`${width} result 平面: no page errors`, async () => assert.deepEqual(errors, []));
  await context.close();
}

async function fengPlan(browser, size) {
  const [width] = size;
  const {context, page, errors, phone} = await open(browser, size, {'plan-home':homeDraft});
  const stage = page.locator('.whole-review-plan');
  const viewport = stage.locator('.project-plan-preview');
  const img = viewport.locator('img');
  const controls = stage.locator('.plan-zoom');
  await step(`${width} 風水 整層平面: sans labels${phone ? ' of 11 px or more' : ''} and fits its frame before any zoom`, async () => {
    await page.goto(base + '#feng?project=plan-home');
    await img.waitFor();
    await page.waitForTimeout(500);
    const found = await drawing(context, img);
    assertSans(found.fonts, '整層平面');
    await assertReadable(img, found, phone, '整層平面');
    assert.ok(found.labels >= homeSpaces.length, 'every room is named');
    const drawn = await drawnBox(img, found);
    assertInside(drawn, await boxOf(viewport), 0, '整層平面 in its frame');
    assertInside(drawn, await boxOf(stage), 8, '整層平面 in its stage');
    for (const part of [controls, stage.locator('.stage-pill')]) {
      if (await part.isVisible()) assert.ok(!overlaps(drawn, await boxOf(part)), 'a control covers the plan');
    }
  });
  await step(`${width} 風水 整層平面: zoom and pan, then 適合畫面`, async () => {
    await zoomChecks(page, viewport, img, controls, phone, '整層平面');
  });
  await step(`${width} 風水 整層平面: picking a filter keeps the zoom and still lists the findings`, async () => {
    const fit = controls.getByRole('button', {name:'適合畫面'});
    if (await fit.isEnabled()) await fit.click();
    await controls.getByRole('button', {name:'放大平面'}).click();
    const filter = page.getByRole('group', {name:'風水篩選'}).getByRole('button', {name:/^沒問題/});
    // Mark the drawing in place, so the check below is about a plan drawn again, not the same one left alone.
    await page.locator('.whole-review-plan .project-plan-preview img').evaluate(node => { node.dataset.before = '1'; });
    await filter.click();
    await assert.doesNotReject(() => page.waitForFunction(() => document.querySelector('[aria-label="風水篩選"] [aria-pressed="true"]')?.textContent.startsWith('沒問題'), null, {timeout:3000}));
    assert.equal(await page.locator('.whole-review-plan .project-plan-preview img[data-before]').count(), 0, 'the plan is drawn again');
    assert.equal(await zoomOf(page.locator('.whole-review-plan .project-plan-preview')), 1.5, 'the zoom is kept');
    await page.getByRole('group', {name:'風水篩選'}).getByRole('button', {name:/^待補/}).click();
    assert.ok(await page.locator('.check-result').count() > 0, 'the findings are listed');
    await page.locator('.whole-review-plan .plan-zoom').getByRole('button', {name:'適合畫面'}).click();
  });
  await step(`${width} 風水 整層平面: redrawing the plan leaves no listeners behind`, async () => {
    const frames = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const count = () => page.evaluate(() => window.__widthListeners);
    const filters = page.getByRole('group', {name:'風水篩選'});
    await frames();
    const before = await count();
    for (let k = 0; k < 10; k++) {
      await filters.getByRole('button', {name:/^沒問題/}).click();
      await filters.getByRole('button', {name:/^待補/}).click();
    }
    await frames();
    assert.equal(await count(), before, `20 redraws: ${before} → ${await count()} listeners`);
  });
  await step(`${width} 風水: no page errors`, async () => assert.deepEqual(errors, []));
  await context.close();
}

/** A home of several rooms with no home model: the 風水 page draws the block sketch (整戶示意平面) with the same label
 *  floor, zoom and frame, and the page still opens. */
async function fengSketch(browser, size) {
  const [width] = size;
  const {homeModel, ...sketchDraft} = homeDraft;
  const {context, page, errors, phone} = await open(browser, size, {'plan-sketch':sketchDraft});
  const stage = page.locator('.whole-review-plan');
  const img = stage.locator('.project-plan-preview img');
  await step(`${width} 風水 without a home model: the page opens on the 整戶示意平面${phone ? ', labels of 11 px or more' : ''}`, async () => {
    await page.goto(base + '#feng?project=plan-sketch');
    await page.getByRole('heading', {name:'逐項檢查與建議', level:1}).waitFor({timeout:15000});
    await img.waitFor();
    await page.waitForTimeout(500);
    assert.match(await img.getAttribute('alt'), /^整戶示意平面/);
    const found = await drawing(context, img);
    assertSans(found.fonts, '整戶示意平面');
    await assertReadable(img, found, phone, '整戶示意平面');
    assertInside(await drawnBox(img, found), await boxOf(stage.locator('.project-plan-preview')), 0, '整戶示意平面 in its frame');
    assert.equal(await stage.locator('.plan-zoom').count(), 1, 'the sketch zooms like the plan');
    assert.deepEqual(errors, []);
  });
  await context.close();
}

/** How far the page and every panel around `node` have scrolled. */
const scrolled = locator => locator.evaluate(node => {
  let total = scrollY;
  for (let p = node.parentElement; p; p = p.parentElement) total += p.scrollTop;
  return total;
});

/** Where the 風水 page is longer than the screen (a phone, a narrow window), the plan at its first view lets the page
 *  scroll past it: the wheel with a mouse, one finger on a phone. A pinch still zooms. (At 1440×900 the page fits the
 *  screen, so there the wheel zooms.) */
async function scrollPast(browser, size) {
  const [width, height] = size;
  const {context, page, errors, phone} = await open(browser, size, {'plan-home':homeDraft});
  const viewport = page.locator('.whole-review-plan .project-plan-preview');
  const label = `${width}×${height} 風水 整層平面 at 100%`;
  await step(`${label}: ${phone ? 'one finger' : 'the wheel'} scrolls the page past the plan`, async () => {
    await page.goto(base + '#feng?project=plan-home');
    await viewport.locator('img').waitFor();
    await page.waitForTimeout(500);
    await viewport.evaluate(node => node.scrollIntoView({block:'start'}));
    const before = await scrolled(viewport);
    const frame = await viewport.boundingBox();
    const centre = {x:frame.x + frame.width / 2, y:frame.y + Math.min(frame.height, height - frame.y) / 2};
    if (phone) {
      const session = await context.newCDPSession(page);
      await session.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{...centre, id:1}]});
      for (let k = 1; k <= 8; k++) await session.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x:centre.x, y:centre.y - 20 * k, id:1}]});
      await session.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
      await session.detach();
    } else {
      await page.mouse.move(centre.x, centre.y);
      await page.mouse.wheel(0, 300);
    }
    await page.waitForTimeout(400);
    const after = await scrolled(viewport);
    assert.ok(after > before + 40, `${label}: the page scrolled ${before} → ${after}`);
    assert.equal(await zoomOf(viewport), 1, label + ': the plan did not zoom');
  });
  await step(`${label}: a pinch still zooms`, async () => {
    await viewport.evaluate(node => node.scrollIntoView({block:'center'}));
    await page.waitForTimeout(200);
    const frame = await viewport.boundingBox();
    const centre = {x:frame.x + frame.width / 2, y:frame.y + frame.height / 2};
    if (phone) await pinch(page, centre, 30, 90);
    else {
      await page.mouse.move(centre.x, centre.y);
      await page.keyboard.down('Control');
      await page.mouse.wheel(0, -40);
      await page.keyboard.up('Control');
    }
    await page.waitForTimeout(200);
    assert.ok(await zoomOf(viewport) > 1, label + ': zoom ' + await zoomOf(viewport));
  });
  await step(`${label}: no page errors`, async () => assert.deepEqual(errors, []));
  await context.close();
}

/** The 3D views at every light: never a near-uniform dark picture. */
async function scenes(browser) {
  const runs = [...LIGHTS.map(light => ['客廳', light]), ...ROOM_TYPES.slice(1).map(kind => [kind, 'night'])];
  for (const [kind, light] of runs) {
    const id = 'plan-3d-' + ROOM_TYPES.indexOf(kind) + '-' + light;
    const {context, page, errors} = await open(browser, [1440, 900], {[id]:roomDraft(kind, light)});
    for (const view of ['orbit', 'walk']) {
      await step(`1440 3D ${kind} ${light} ${view}: not a near-uniform dark render`, async () => {
        await page.goto(base + '#result?project=' + id + '&view=' + view);
        const stage = page.locator('.focus-scene-stage');
        await page.waitForFunction(() => ['ready', 'failed'].includes(document.querySelector('.focus-scene-stage')?.dataset.sceneState), null, {timeout:30000});
        assert.equal(await stage.getAttribute('data-scene-state'), 'ready', 'the 3D drew');
        await page.waitForTimeout(1500);
        const share = await darkShare(page, await page.locator('.board-scene').boundingBox());
        assert.ok(share <= 0.9, 'dark share ' + (share * 100).toFixed(1) + '%');
        assert.deepEqual(errors, []);
      });
    }
    await context.close();
  }
}

const browser = await chromium.launch();
const sizes = [[390, 844], [1440, 900], [1920, 1080]].filter(([width]) => only === 'all' || String(width) === only);
for (const size of sizes) {
  await resultPlan(browser, size);
  await fengPlan(browser, size);
  await fengSketch(browser, size);
}
if (only === 'all' || only === 'scroll') for (const size of [[390, 664], [900, 700]]) await scrollPast(browser, size);
if (only === 'all' || only === '3d') await scenes(browser);
await browser.close();
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
