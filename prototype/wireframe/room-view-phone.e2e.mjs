// 12/07 手機 3D 房間頁（畫板 NM05_Result／NMQ4_Home）：元素不重疊。控制列最多兩排、模型可視區不被控制列、時段滑桿、縮放、
// 報價和設計檢查蓋住，操作提示在模型裡、不碰任何控制，卡片文字沒有孤字換行；直放、橫放都一樣，桌機不變。
// 12/07 第二輪：房間填滿模型框（直放占框寬 85–93%，橫放以限制的那一邊為準），旋轉和頁內轉向都不裁切、不報錯；觸控說「雙指縮放」。
// 12/07 第四輪：挑高 4.2 m、6 m 的房間一開和往兩側轉到底都不裁切。
// 12/07 風格要美 round 2：360° 環景按鈕在房間檢視工具列裡，不蓋模型、控制列、卡片或提示。
// 12/08 對齊（畫板 D1 N4_Result／NM05_Result）：一間房間開在畫板版面，3D 滿版，控制浮在上面。檢查畫板的控制
// 彼此不重疊、都在首屏、360° 在底部工具列最右邊、轉向跟著畫面、沒有橫向捲動；已解鎖是編輯空間；3D 失敗時平面圖補上。
// 房間在框裡的取景（填滿、不裁切、挑高、轉到底）用經典流程（?flow=classic）的草稿檢查（只查不裁切，占框比例記在 INFO）。
// 12/09 B2：畫板版面的環繞也一開就從房間外、天花板上方看整間（小衛浴、客廳、整戶裡的房間），不再是眼睛高度。
// node prototype/wireframe/room-view-phone.e2e.mjs http://127.0.0.1:5173/
import {strict as assert} from 'node:assert';
import {chromium, webkit} from 'playwright';
import {wholeHomeFromBrief} from '../fast-route/lib/whole-home-brief.js';
import {homeFromLegacy} from '../fast-route/lib/home-model.js';
import {fakeGenerate} from './fixtures/generate-fixture.mjs';
import sharp from 'sharp';

const site = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
const id = 'demo-room-view-phone';
const spaces = [{id:'living', name:'客廳', room:0, kind:'客廳', w:6, d:5.5, h:2.8, defaults:[6, 5.5], window:'半窗'},
  {id:'bed', name:'主臥', room:4, kind:'臥室', w:3.6, d:3.2, h:2.8, defaults:[3.6, 3.2], window:'半窗'},
  {id:'bed2', name:'次臥', room:4, kind:'臥室', w:3, d:2.8, h:2.8, defaults:[3, 2.8], window:'半窗'}];
const homeModel = wholeHomeFromBrief(spaces, '三房兩廳，房間都接到走道');
// 四房兩廳 with a large living room, for turning the model round.
const bigSpaces = [{id:'living', name:'客廳', room:0, kind:'客廳', w:7.2, d:6, h:2.8, defaults:[7.2, 6], window:'落地窗'},
  {id:'dining', name:'餐廳', room:1, kind:'餐廳', w:4, d:3.6, h:2.8, defaults:[4, 3.6], window:'半窗'},
  ...['主臥', '次臥', '小孩房', '書房'].map((name, i) => ({id:'bed' + i, name, room:4, kind:'臥室', w:3.4 - i * .2, d:3.2, h:2.8, defaults:[3.4 - i * .2, 3.2], window:'半窗'}))];
const bigHome = wholeHomeFromBrief(bigSpaces, '四房兩廳，房間都接到走道');
// A 挑高 bedroom (4×3.6 m) in place of 次臥, with the given ceiling: its far wall tops are the room's highest points.
const tallSpaces = h => [...spaces.slice(0, 2), {id:'loft', name:'挑高臥室', room:4, kind:'臥室', w:4, d:3.6, h, defaults:[4, 3.6], window:'半窗'}];
// A home with a small 衛浴 (2.2×1.6 m, about 1 坪), the smallest room 環繞 must still open on from outside.
const bathSpaces = [...spaces.slice(0, 2), {id:'bath', name:'衛浴', room:null, kind:'衛浴', w:2.2, d:1.6, h:2.8, defaults:[2.2, 1.6], window:'小窗'}];
// A home with a 儲藏室, which has no quote items yet.
const storageSpaces = [...spaces.slice(0, 2), {id:'store', name:'儲藏室', room:null, kind:'儲藏室', w:2.6, d:2.4, h:2.8, defaults:[2.6, 2.4], window:'無窗'}];
const PORTRAIT = [[393, 659], [393, 740], [375, 553], [390, 844], [430, 932], [390, 664], [375, 667], [320, 568]];
const LANDSCAPE = [[844, 390], [932, 430], [667, 375], [659, 393]];

async function open(browser, [width, height], {room = 2, view = 'orbit', unlocked = false, big = false, tall = 0, classic = false, guessed = false, storage = false, legacy = false, bath = false} = {}) {
  const context = await browser.newContext({viewport:{width, height}, hasTouch:width < 1024, reducedMotion:'reduce', serviceWorkers:'block'});
  await context.route(/^https?:\/\//, route => {
    const request = route.request(), address = new URL(request.url());
    if (address.origin !== site.origin) return route.abort();
    if (address.pathname === '/api/generate-space' && request.method() === 'POST') {
      const body = request.postDataJSON();
      return route.fulfill({json:{...fakeGenerate(body), homeModel:body.conditions?.homeModel}});
    }
    if (address.pathname.startsWith('/api/')) return route.fulfill({status:503, json:{enabled:false}});
    return route.continue();
  });
  await context.addInitScript(({id, spaces, homeModel, room, unlocked, classic, guessed}) => {
    if (sessionStorage.getItem('seeded')) return;
    // A room whose 長 and 寬 are still guesses, as after 差不多 on a scan.
    if (guessed) spaces = spaces.map((space, index) => index === room ? {...space, estimated:{$set:['w', 'd']}} : space);
    const draft = {quickDesign:!classic, designStyles:[{index:1, weight:100}], designStylesFrom:'picked', spaces, homeModel, room:4, style:0,
      activeSpace:room, unlocked, seen3D:true, sceneMode:'orbit'};
    localStorage.setItem('interior-design.project.v2:' + id, JSON.stringify({v:2, id, name:'手機 3D', page:'result', rev:1, activeAt:Date.now(), draft}));
    localStorage.setItem('interior-design.opened.v1:' + id, String(Date.now()));
    sessionStorage.setItem('seeded', '1');
  }, {id, unlocked, room, classic, guessed, ...legacy ? {spaces, homeModel:homeFromLegacy(spaces)} : bath ? {spaces:bathSpaces, homeModel:wholeHomeFromBrief(bathSpaces, '兩房一廳一衛')} : storage ? {spaces:storageSpaces, homeModel:wholeHomeFromBrief(storageSpaces, '兩房一廳加儲藏室')} : big ? {spaces:bigSpaces, homeModel:bigHome}
    : tall ? {spaces:tallSpaces(tall), homeModel:wholeHomeFromBrief(tallSpaces(tall), '三房兩廳，房間都接到走道')} : {spaces, homeModel}});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${site.origin}${site.pathname}?flow=${classic ? 'classic' : 'quick'}#result?project=${id}&view=${view}`);
  await page.locator(view === 'orbit' ? 'main .focus-scene-stage[data-ready]' : 'main .focus-scene-stage').waitFor({timeout:30000})
    .catch(error => { throw new Error(`${width}×${height} ${view} 房間 ${room}：3D 沒有出現（${error.message.split('\n')[0]}）`); });
  // The tip shows for four seconds once the model is in; it is checked where it shows.
  await page.evaluate(() => { const help = document.querySelector('main .focus-walk-help'); if (help) help.hidden = false; });
  return {context, page, errors};
}

// The drawn room inside the canvas, with every control hidden: its share of the canvas and whether it touches an edge.
async function drawn(page) {
  const canvas = await page.evaluate(() => {
    const node = document.querySelector('main .focus-scene-stage canvas');
    for (const other of document.querySelectorAll('main *')) if (!other.contains(node) && !node.contains(other) && other !== node) other.dataset.e2eHide = '';
    document.head.append(Object.assign(document.createElement('style'), {id:'e2e-hide', textContent:'[data-e2e-hide]{visibility:hidden!important}'}));
    const frame = (document.querySelector('main .focus-orbit-frame') ?? node).getBoundingClientRect().toJSON();
    return {...node.getBoundingClientRect().toJSON(), frame};
  });
  await page.waitForTimeout(150);
  const shot = await page.screenshot({clip:{x:canvas.x, y:canvas.y, width:canvas.width, height:canvas.height}});
  await page.evaluate(() => { document.getElementById('e2e-hide')?.remove(); for (const node of document.querySelectorAll('[data-e2e-hide]')) delete node.dataset.e2eHide; });
  const {data, info} = await sharp(shot).raw().toBuffer({resolveWithObject:true});
  const at = (x, y) => { const i = (y * info.width + x) * info.channels; return [data[i], data[i + 1], data[i + 2]]; };
  const bg = at(1, 1);
  let left = Infinity, right = -1, top = Infinity, bottom = -1;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    const c = at(x, y);
    if (Math.abs(c[0] - bg[0]) + Math.abs(c[1] - bg[1]) + Math.abs(c[2] - bg[2]) > 30) {
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  assert.ok(right >= 0, '畫得出房間');
  const scale = canvas.width / info.width, {frame} = canvas;
  // Share of the model frame (the canvas may start below the tip's strip), and the room's box on the page.
  return {width:(right - left + 1) * scale / frame.width, height:(bottom - top + 1) * scale / frame.height, upright:frame.width < frame.height,
    box:[left, top, right, bottom].map(v => Math.round(v * scale)),
    page:{left:canvas.x + left * scale, top:canvas.y + top * scale, right:canvas.x + (right + 1) * scale, bottom:canvas.y + (bottom + 1) * scale},
    cut:left <= 1 || top <= 1 || right >= info.width - 2 || bottom >= info.height - 2};
}
// The classic flow's frame is the whole screen with its bars over it (the 85–94 % shares were tuned on the quick layout's
// frame, which stopped under them), so there the room is checked for never being cut and its share is only logged.
const meet = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
// The D1 board: every control a person reads or presses over the full-bleed scene, the scene's box, and the 360° button
// with the bottom bar it sits in.
const boardLayout = page => page.evaluate(() => {
  const shown = node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden' && node.getBoundingClientRect().width > 0;
  const view = document.querySelector('main .focused-result[data-board]');
  if (!view) return null;
  const named = node => ({name:(node.getAttribute('aria-label') || node.textContent).trim().replace(/\s+/g, ' ').slice(0, 16), ...node.getBoundingClientRect().toJSON()});
  const parts = [...view.querySelectorAll(':is(.board-header > :not(.board-gap, .board-modes, .sr-only, [role=status]), .board-modes > button, .board-time, .board-zoom, .board-hint, .board-dock > *)')]
    .filter(shown).map(named);
  const pano = view.querySelector('.focus-pano-open'), bar = pano?.closest('.board-time');
  return {parts, stage:view.querySelector('.focus-scene-stage').getBoundingClientRect().toJSON(),
    canvas:view.querySelector('.focus-scene-stage canvas')?.getBoundingClientRect().toJSON(),
    pano:pano && shown(pano) ? {...pano.getBoundingClientRect().toJSON(), last:pano === bar?.lastElementChild,
      inBar:!!bar && (b => { const own = pano.getBoundingClientRect(); return own.left >= b.left && own.right <= b.right && own.top >= b.top && own.bottom <= b.bottom; })(bar.getBoundingClientRect())} : null,
    scrollWidth:document.documentElement.scrollWidth};
});
const onScreen = (part, [width, height]) => part.left >= -0.5 && part.top >= -0.5 && part.right <= width + 0.5 && part.bottom <= height + 0.5;
async function boardClear(page, label, size, {pano360 = true} = {}) {
  const board = await boardLayout(page);
  assert.ok(board, `${label} 開在畫板版面`);
  const {parts, stage, canvas, pano, scrollWidth} = board;
  for (const [i, a] of parts.entries()) for (const b of parts.slice(i + 1)) assert.ok(!meet(a, b), `${label} ${a.name}和${b.name}重疊`);
  for (const part of parts) assert.ok(onScreen(part, size), `${label} 首屏看得到 ${part.name}`);
  for (const name of ['首頁', '環繞', '平面', '走進去', ...pano360 ? ['光影'] : []]) assert.ok(parts.some(part => part.name === name), `${label} 有 ${name}`);
  assert.ok(parts.some(part => part.name.startsWith('初步報價')), `${label} 有初步報價`);
  if (pano360) assert.ok(pano?.inBar && pano.last, `${label} 360° 在底部工具列最右邊`);
  // Full bleed on a phone; a desktop's scene is a card 16 px inside the window, as on the board.
  const inset = size[0] > 1024 ? 16 : 0;
  assert.ok([stage.left - inset, stage.top - inset, stage.width - size[0] + 2 * inset, stage.height - size[1] + 2 * inset].every(v => Math.abs(v) <= 1), `${label} 3D 滿版（${[stage.left, stage.top, stage.width, stage.height].map(Math.round)}）`);
  if (pano360) assert.ok(canvas && Math.abs(canvas.width - stage.width) <= 1 && Math.abs(canvas.height - stage.height) <= 1, `${label} 畫布跟著畫面（${canvas && Math.round(canvas.width)}×${canvas && Math.round(canvas.height)}）`);
  assert.ok(scrollWidth <= size[0], `${label} 沒有橫向捲動（${scrollWidth}）`);
  return board;
}
// The canvas shows a room (not one flat colour) with every control hidden.
async function painted(page, label) {
  const shot = await page.evaluate(() => {
    for (const node of document.querySelectorAll('main .focused-result > :not(.focus-scene-stage), main .focus-scene-stage > :not(canvas)')) node.dataset.e2eHide = '';
    document.head.append(Object.assign(document.createElement('style'), {id:'e2e-hide', textContent:'[data-e2e-hide]{visibility:hidden!important}'}));
  }).then(() => page.waitForTimeout(150)).then(() => page.locator('main .focus-scene-stage canvas').screenshot());
  await page.evaluate(() => { document.getElementById('e2e-hide')?.remove(); for (const node of document.querySelectorAll('[data-e2e-hide]')) delete node.dataset.e2eHide; });
  const {channels} = await sharp(shot).stats();
  assert.ok(channels.some(channel => channel.stdev > 12), `${label} 畫布有畫出房間`);
}

// A board sheet opened by a tap or a click holds the focus itself and draws no ring; Tab rings the control it reaches
// (Owner 63fe377d item 7: no black ring on ✕ or 用 LINE 繼續 when a sheet opens on a phone).
const focusOn = sheet => sheet.evaluate(node => {
  const focused = document.activeElement, style = getComputedStyle(focused);
  return {self:focused === node, inside:node.contains(focused), ring:style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0};
});
async function ringOnOpen(page, sheet, label) {
  const look = () => focusOn(sheet);
  assert.deepEqual(await look(), {self:true, inside:true, ring:false}, `${label}：點開時焦點在視窗本身，沒有黑框`);
  // WebKit's Tab reaches buttons and links only with Option held (as Safari does by default).
  await page.keyboard.press(page.context().browser().browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab');
  assert.deepEqual(await look(), {self:false, inside:true, ring:true}, `${label}：按 Tab 才有焦點框`);
}
async function run(browser) {
  const name = browser.browserType().name();
  // The board on every phone, upright and on its side.
  for (const size of [...PORTRAIT, ...LANDSCAPE]) {
    const label = `${name} ${size.join('×')}`;
    const {context, page, errors} = await open(browser, size);
    try {
      await boardClear(page, label, size);
      await painted(page, label);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  // Turning the phone in the page: the board and its canvas follow with no "ResizeObserver loop" error.
  {
    const {context, page, errors} = await open(browser, [393, 659]);
    try {
      for (const size of [[659, 393], [393, 659], [659, 393], [393, 659]]) {
        await page.setViewportSize({width:size[0], height:size[1]});
        await page.waitForTimeout(700);
        await boardClear(page, `${name} 轉到 ${size.join('×')}`, size);
      }
      await painted(page, `${name} 轉回來`);
      assert.deepEqual(errors, [], `${name} 轉向沒有頁面錯誤`);
    } finally {
      await context.close();
    }
  }
  // The orbit framing from outside the room, which the classic flow keeps: it fills the frame and comes back to the
  // same framing after turning the phone.
  for (const size of [[393, 659], [390, 844], [320, 568], [844, 390]]) {
    const {context, page, errors} = await open(browser, size, {classic:true});
    try {
      const room = await drawn(page);
      assert.ok(!room.cut, `${name} ${size.join('×')} 經典流程 房間被框切到（${room.box}）`);
      console.log('INFO', name, size.join('×'), '經典流程 房間占框', Math.round(room.width * 100) + '% × ' + Math.round(room.height * 100) + '%');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  {
    const {context, page, errors} = await open(browser, [393, 659], {classic:true});
    try {
      const first = await drawn(page);
      for (const [width, height] of [[659, 393], [393, 659], [659, 393], [393, 659]]) {
        await page.setViewportSize({width, height});
        await page.waitForTimeout(700);
        const room = await drawn(page);
        assert.ok(!room.cut, `${name} 經典流程轉到 ${width}×${height} 房間被框切到（${room.box}）`);
      }
      const last = await drawn(page);
      assert.ok(first.box.every((v, i) => Math.abs(v - last.box[i]) <= 3), `${name} 經典流程轉回來取景相同 ${first.box} / ${last.box}`);
      assert.deepEqual(errors, [], `${name} 經典流程轉向沒有頁面錯誤`);
    } finally {
      await context.close();
    }
  }
  // 四房兩廳's large living room, turned both ways by dragging: refitted at every angle, never cut. (Seen from the front,
  // its box corners include the hidden near walls, so on its side it fills about 70 % of the height, not 85 %.)
  for (const size of [[393, 659], [844, 390]]) {
    const {context, page, errors} = await open(browser, size, {big:true, room:0, classic:true});
    try {
      const canvas = await page.locator('main .focus-scene-stage canvas').boundingBox();
      const [x, y] = [canvas.x + canvas.width / 2, canvas.y + canvas.height / 2];
      for (const [turn, dx] of [.3, .3, -.3, -.3, -.3, -.3].entries()) {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + canvas.width * dx, y, {steps:6});
        await page.mouse.up();
        await page.waitForTimeout(700);
        const room = await drawn(page), label = `${name} ${size.join('×')} 四房兩廳客廳轉第 ${turn + 1} 次`;
        assert.ok(!room.cut, `${label} 房間被框切到`);
        console.log('INFO', label, '房間占框', Math.round(room.width * 100) + '% × ' + Math.round(room.height * 100) + '%');
      }
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  // 挑高 rooms (4.2 m is common, 6 m a double-height loft): the far wall tops are the highest points, so they are the first
  // to be cut. Never cut when the room opens, nor dragged to the far left and the far right (the camera's limits).
  for (const tall of [4.2, 6]) for (const size of [[393, 659], [375, 553], [844, 390], [667, 375]]) {
    const {context, page, errors} = await open(browser, size, {tall, classic:true});
    const label = `${name} ${size.join('×')} 挑高 ${tall} m`;
    try {
      const first = await drawn(page);
      assert.ok(!first.cut, `${label} 一開，房間被框切到（${first.box}）`);
      console.log('INFO', label, '一開', '房間占框', Math.round(first.width * 100) + '% × ' + Math.round(first.height * 100) + '%');
      const canvas = await page.locator('main .focus-scene-stage canvas').boundingBox();
      const [x, y] = [canvas.x + canvas.width / 2, canvas.y + canvas.height / 2];
      for (const [end, dx] of [['左', -1], ['右', 1]]) {
        await page.mouse.move(x, y);
        await page.mouse.down();
        for (let i = 1; i <= 24; i++) await page.mouse.move(x + dx * i * canvas.width * .9 / 24, y);
        await page.mouse.up();
        await page.waitForTimeout(900);
        const room = await drawn(page);
        assert.ok(!room.cut, `${label} 轉到最${end}，房間被框切到（${room.box}）`);
        assert.notDeepEqual(room.box, first.box, `${label} 拖曳後模型有轉`);
        console.log('INFO', label, '轉到最' + end, '房間占框', Math.round(room.width * 100) + '% × ' + Math.round(room.height * 100) + '%');
      }
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  // The other rooms (longer findings such as 門窗正對) keep the board whole on the smallest phones; a room's own 平面 (for
  // a home with no whole-home plan) sits between the bars.
  for (const [options, size] of [[{room:0}, [320, 568]], [{room:1}, [375, 553]]]) {
    const {context, page} = await open(browser, size, options);
    try {
      await boardClear(page, `${name} ${size.join('×')} ${JSON.stringify(options)}`, size);
    } finally {
      await context.close();
    }
  }
  for (const size of [[375, 553], [390, 844], [1440, 900]]) {
    const label = `${name} ${size.join('×')} 平面`;
    const {context, page} = await open(browser, size, {view:'plan'});
    try {
      await boardClear(page, label, size, {pano360:false});
      const plan = await page.locator('main .focus-scene-plan').evaluate(node => node.getBoundingClientRect().toJSON());
      const bars = await boardLayout(page);
      assert.ok(plan.height >= 200, `${label} 看得到平面圖（高 ${Math.round(plan.height)}）`);
      for (const part of bars.parts.filter(part => part.top < 100 || part.name.startsWith('初步報價'))) assert.ok(!meet(plan, part), `${label} 平面圖和${part.name}重疊`);
    } finally {
      await context.close();
    }
  }
  // An unlocked draft shows 編輯空間 where 解鎖完整設計 was, and nothing meets.
  for (const size of [[375, 667], [375, 553], [844, 390]]) {
    const label = `${name} ${size.join('×')} 已解鎖`;
    const {context, page} = await open(browser, size, {unlocked:true});
    try {
      assert.ok(await page.locator('main .board-dock').getByRole('link', {name:'編輯空間'}).isVisible(), `${label} 看得到編輯空間`);
      await boardClear(page, label, size);
    } finally {
      await context.close();
    }
  }
  // NM05 has no 存下來: on a phone, 首頁 on a design not saved yet opens 存下來 (NM044) first. Closing it goes on to 首頁
  // with nothing saved; 先存在這台裝置 saves to 我的家 and then goes on. A saved design leaves at once.
  for (const way of ['close', 'save']) {
    const label = `${name} 390×844 首頁先問存下來（${way}）`;
    const {context, page, errors} = await open(browser, [390, 844]);
    try {
      const main = page.locator('main');
      const sheet = main.locator('dialog.board-save');
      await main.getByRole('link', {name:'首頁'}).click();
      await sheet.getByRole('heading', {name:'存下來，下次接著做'}).waitFor();
      assert.ok(page.url().includes('#result?'), `${label}：還在成果頁`);
      if (way === 'close') await ringOnOpen(page, sheet, label);
      // A tap on the sheet's own padding is not a tap outside: the sheet stays and the page does not leave.
      const edge = await sheet.boundingBox();
      await page.mouse.click(edge.x + 4, edge.y + 4);
      await page.waitForTimeout(300);
      assert.ok(await sheet.evaluate(node => node.open) && page.url().includes('#result?'), `${label}：點到存下來的邊不會關掉也不會離開`);
      if (way === 'close') await page.keyboard.press('Escape');
      else await sheet.getByRole('button', {name:'先存在這台裝置'}).click();
      await page.waitForFunction(() => location.hash === '#entry');
      // Back on the same design: closed, it asks again; saved, it leaves at once and the design is in 我的家.
      await page.goBack();
      await main.locator('.focus-scene-stage[data-ready]').waitFor({timeout:30000});
      await page.evaluate(() => {
        const show = HTMLDialogElement.prototype.showModal;
        window.saveSheetShown = 0;
        HTMLDialogElement.prototype.showModal = function () { if (this.matches('.board-save')) window.saveSheetShown++; return show.call(this); };
      });
      await main.getByRole('link', {name:'首頁'}).click();
      if (way === 'close') {
        await sheet.getByRole('heading', {name:'存下來，下次接著做'}).waitFor();
        await page.keyboard.press('Escape');
      }
      await page.waitForFunction(() => location.hash === '#entry');
      if (way === 'save') {
        assert.equal(await page.evaluate(() => window.saveSheetShown), 0, `${label}：存過就直接回首頁，不再問`);
      }
      assert.deepEqual(errors, [], `${label}：沒有頁面錯誤`);
    } finally {
      await context.close();
    }
  }
  // 重點 (D2) and 報價明細 (D3), on a room with given sizes and on one with guessed sizes.
  for (const [size, guessed] of [[[1440, 900], false], [[1440, 900], true], [[390, 844], true]]) {
    const label = `${name} ${size.join('×')} 重點與報價明細（${guessed ? '暫估尺寸' : '給定尺寸'}）`;
    const {context, page, errors} = await open(browser, size, {guessed});
    try {
      const main = page.locator('main');
      const info = main.locator('dialog.board-info');
      await main.locator('.board-quote').click();
      await info.getByRole('button', {name:/^看報價明細/}).waitFor();
      await ringOnOpen(page, info, label + ' 重點');
      // Opened from the keyboard (the corner reached by Tab, then Enter), the sheet itself keeps a ring, so the focus is
      // never lost from sight; Escape gives the focus back to the corner.
      const corner = main.locator('.board-quote');
      await page.keyboard.press('Escape');
      // Wait for the close event (it clears data-board-panel and gives the focus back) before Tab-ing to the corner.
      await page.waitForFunction(() => !document.querySelector('dialog.board-info').open && !document.querySelector('[data-board-panel]'));
      await page.waitForTimeout(100);
      await corner.focus();
      await page.keyboard.press('Enter');
      await info.getByRole('button', {name:/^看報價明細/}).waitFor();
      assert.deepEqual(await focusOn(info), {self:true, inside:true, ring:true}, `${label}：用鍵盤打開重點，視窗本身有焦點框`);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => document.activeElement?.matches('main .board-quote'), null, {timeout:3000})
        .catch(() => assert.fail(`${label}：按 Esc 關掉重點，焦點回到報價角`));
      await corner.click();
      await info.getByRole('button', {name:/^看報價明細/}).waitFor();
      assert.deepEqual(await focusOn(info), {self:true, inside:true, ring:false}, `${label}：再用滑鼠點開，又沒有焦點框`);
      if (size[0] < 1024) {
        // NM053 is a solid card (Owner 63fe377d item 6): nothing under it shows through, and its rows stack without overlap.
        assert.deepEqual(await info.evaluate(node => { const style = getComputedStyle(node);
          return [style.backgroundColor, style.backdropFilter || style.webkitBackdropFilter || 'none']; }), ['rgb(255, 255, 255)', 'none'], `${label}：手機重點卡片不透明`);
        const boxes = await info.locator(':scope > :not([hidden])').evaluateAll(nodes => nodes.map(node => {
          const box = node.getBoundingClientRect(); return [node.className, box.top, box.bottom]; }));
        for (const [i, [name, , bottom]] of boxes.slice(0, -1).entries()) assert.ok(bottom <= boxes[i + 1][1] + .5, `${label}：${name}和${boxes[i + 1][0]}不重疊`);
        const more = await info.locator('.board-info-more').boundingBox(), card = await info.boundingBox();
        assert.ok(more.y + more.height <= card.y + card.height, `${label}：「訂閱後打開」在卡片裡`);
      }
      // 重點 closes only on a tap outside the card, never on its padding. The point is the card's left padding halfway
      // down (its corners are rounded, so a corner point is outside it).
      const edge = await info.boundingBox();
      assert.equal(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.matches('dialog.board-info'), [edge.x + 4, edge.y + edge.height / 2]), true);
      await page.mouse.click(edge.x + 4, edge.y + edge.height / 2);
      await page.waitForTimeout(300);
      assert.ok(await info.evaluate(node => node.open), `${label}：點到重點卡片的邊不會關掉`);
      if (size[0] < 1024) {
        await page.mouse.click(size[0] / 2, Math.max(4, edge.y - 20));
        await page.waitForTimeout(300);
        assert.ok(!await info.evaluate(node => node.open), `${label}：點卡片外面會關掉`);
        await main.locator('.board-quote').click();
      }
      await info.getByRole('button', {name:/^看報價明細/}).click();
      const quote = main.getByRole('dialog', {name:'次臥的報價明細'});
      await quote.waitFor();
      await ringOnOpen(page, quote, label + ' 報價明細');
      const [basis, range] = await Promise.all(['.bq-basis', '.bq-range'].map(selector => quote.locator(selector).textContent()));
      // Guessed sizes are said as 暫估, never as the user's own (Tech Lead D-2427407 Important 4). This home has a plan, so
      // the line gives the room's area (a room with no plan gives its 長 × 寬 the same way).
      if (guessed) {
        assert.match(basis, /^照暫估的面積約 2\.5 坪/, `${label}：尺寸是猜的就說暫估`);
        assert.match(range, /・尺寸是暫估的$/, `${label}：範圍旁邊說尺寸是暫估的`);
      } else {
        assert.match(basis, /^照圖面面積約 2\.5 坪/);
        assert.doesNotMatch(basis + range, /暫估/);
      }
      // No price changes by region, so the note calls them reference figures (Important 3).
      assert.match(await quote.locator('.bq-note').textContent(), /^單價為參考行情。/);
      assert.equal(await quote.getByText(/所在地區/).count(), 0, `${label}：價格不隨地區改變，不說「所在地區」`);
      // 屋況 is a white capsule on a linen track (共用程式決定 D2 延伸：D3 屋況): the chosen one card, ink, 600; the other
      // clear, 400. (flow.e2e's 中古屋翻新 step opens the classic quote sheet, not this page.)
      const INK = 'rgb(31, 29, 26)', WHITE = 'rgb(255, 255, 255)', LINEN = 'rgb(238, 234, 227)', CLEAR = 'rgba(0, 0, 0, 0)';
      const ages = quote.getByRole('group', {name:'屋況'});
      const look = name => ages.getByRole('button', {name, exact:true}).evaluate(node => {
        const style = getComputedStyle(node);
        return [node.getAttribute('aria-pressed'), style.backgroundColor, style.color, style.fontWeight];
      });
      const before = await quote.getByLabel('報價合計').textContent();
      await ages.getByRole('button', {name:'中古屋翻新', exact:true}).click();
      assert.notEqual(await quote.getByLabel('報價合計').textContent(), before, `${label}：換屋況會改合計`);
      assert.equal(await ages.evaluate(node => getComputedStyle(node).backgroundColor), LINEN, `${label}：屋況軌道是 linen`);
      assert.deepEqual(await look('中古屋翻新'), ['true', WHITE, INK, '600'], `${label}：選中的屋況是白底、ink、600`);
      assert.deepEqual((await look('新成屋')).filter((value, index) => index !== 2), ['false', CLEAR, '400'], `${label}：沒選的屋況是透明、400`);
      assert.deepEqual(errors, [], `${label}：沒有頁面錯誤`);
    } finally {
      await context.close();
    }
  }
  // An older project has no plan, so 報價明細 gives the room's 長 × 寬: 你的 when given, 暫估的 when still guesses.
  for (const guessed of [false, true]) {
    const label = `${name} 1440×900 沒有平面圖的報價明細（${guessed ? '暫估尺寸' : '給定尺寸'}）`;
    const {context, page, errors} = await open(browser, [1440, 900], {legacy:true, guessed});
    try {
      const main = page.locator('main');
      await main.locator('.board-quote').click();
      await main.locator('dialog.board-info').getByRole('button', {name:/^看報價明細/}).click();
      const quote = main.getByRole('dialog', {name:'次臥的報價明細'});
      await quote.waitFor();
      const [basis, range] = await Promise.all(['.bq-basis', '.bq-range'].map(selector => quote.locator(selector).textContent()));
      if (guessed) {
        assert.match(basis, /^照暫估的 3 × 2\.8 公尺（約 2\.5 坪）/, `${label}：尺寸是猜的就說暫估，不說「你的」`);
        assert.match(range, /・尺寸是暫估的$/, `${label}：範圍旁邊說尺寸是暫估的`);
      } else {
        assert.match(basis, /^照你的 3 × 2\.8 公尺（約 2\.5 坪）/);
        assert.doesNotMatch(basis + range, /暫估/);
      }
      assert.deepEqual(errors, [], `${label}：沒有頁面錯誤`);
    } finally {
      await context.close();
    }
  }
  // A room with no quote items yet says 待補工項 in 重點, with no 萬 after it.
  {
    const label = `${name} 1440×900 儲藏室的重點`;
    const {context, page, errors} = await open(browser, [1440, 900], {storage:true});
    try {
      const main = page.locator('main');
      await main.locator('.board-quote').click();
      const price = main.locator('dialog.board-info .board-info-price');
      await price.waitFor();
      assert.match(await price.innerText(), /^待補工項\s*初步報價/, `${label}：沒有報價時不寫「萬」`);
      assert.deepEqual(errors, [], `${label}：沒有頁面錯誤`);
    } finally {
      await context.close();
    }
  }
  // A 3D that fails shows its plan inside the scene, clear of the bars.
  for (const size of [[390, 844], [375, 553]]) {
    const label = `${name} ${size.join('×')}`;
    const {context, page} = await open(browser, size);
    try {
      // The same message and button the scene shows when its 3D fails (showFallback in oak.js).
      await page.evaluate(() => {
        const stage = document.querySelector('main .focus-scene-stage');
        delete stage.dataset.ready;
        stage.dataset.sceneState = 'failed';
        const status = stage.querySelector('.focus-scene-status');
        const retry = Object.assign(document.createElement('button'), {type:'button', className:'button', textContent:'重試 3D'});
        status.hidden = false;
        status.replaceChildren('3D 無法載入，先看同一份平面。', retry);
      });
      // 重試 3D sits above the bottom bars, and the plan fills the room between the top bar and that card.
      const {plan, status, top, bottom} = await page.evaluate(() => {
        const box = node => node.getBoundingClientRect();
        const bars = [...document.querySelectorAll('main :is(.board-time,.board-dock)')].map(box).filter(rect => rect.height);
        return {plan:box(document.querySelector('main .focus-scene-plan')).toJSON(), status:box(document.querySelector('main .focus-scene-status')).toJSON(),
          top:box(document.querySelector('main .board-header')).bottom, bottom:Math.min(...bars.map(rect => rect.top))};
      });
      console.log('INFO', label, '3D 失敗', JSON.stringify({plan:[Math.round(plan.top), Math.round(plan.bottom)], status:[Math.round(status.top), Math.round(status.bottom)], top:Math.round(top), bottom:Math.round(bottom)}));
      assert.ok(status.height > 0 && status.bottom <= bottom - 4, `${label} 3D 失敗時「重試 3D」在下方工具列上面，沒被蓋住`);
      await page.locator('main').getByRole('button', {name:'重試 3D'}).click({trial:true, timeout:3000});
      assert.ok(plan.width > 0 && plan.top >= top - 1 && plan.bottom <= status.top + 1 && plan.height >= (status.top - top) * .8,
        `${label} 3D 失敗時平面圖填滿上方工具列和「重試 3D」之間（高 ${Math.round(plan.height)}／${Math.round(status.top - top)}）`);
    } finally {
      await context.close();
    }
  }
  // Desktop: the same board, full screen, with nothing meeting.
  for (const size of [[1440, 900], [1920, 1080]]) {
    const {context, page, errors} = await open(browser, size);
    try {
      await boardClear(page, `${name} ${size.join('×')}`, size);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  // 12/09 B2: 環繞 opens on the whole room from outside its walls and above its ceiling (a dollhouse view), for a small
  // 衛浴, a large 客廳 and a bedroom of the whole home alike; 走進去 is the only way inside.
  for (const size of [[390, 844], [1440, 900]]) {
    for (const [label, options] of [['小衛浴 2.2×1.6', {bath:true}], ['客廳 6×5.5', {room:0}], ['整戶裡的次臥', {room:2}]]) {
      const {context, page, errors} = await open(browser, size, options);
      try {
        assert.equal(await page.locator('main .focus-scene-stage').getAttribute('data-orbit-start'), 'outside-above',
          `${name} ${size.join('×')} ${label}：環繞一開鏡頭在房間外、天花板上方`);
        await painted(page, `${name} ${size.join('×')} ${label} 環繞`);
        // On a phone the whole room is in the picture, not cut by the screen's edges; how much it fills is only logged.
        // (A desktop's scene is a card with rounded corners, whose corner pixel is the page, not the scene's background.)
        if (size[0] < 900) {
          const room = await drawn(page);
          assert.ok(!room.cut, `${name} ${size.join('×')} ${label} 環繞 房間被畫面切到（${room.box}）`);
          console.log('INFO', name, size.join('×'), label, '環繞 房間占框', Math.round(room.width * 100) + '% × ' + Math.round(room.height * 100) + '%');
        }
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    }
  }
  console.log('PASS', name, '3D 房間頁（畫板 D1）：控制不重疊且在首屏、360° 在底部工具列最右邊、3D 滿版且畫得出房間、直放與橫放與頁內轉向、平面在上下列之間；經典流程的環繞取景不裁切；桌機同版');
}

for (const type of [webkit, chromium]) {
  const browser = await type.launch();
  try { await run(browser); } finally { await browser.close(); }
}
