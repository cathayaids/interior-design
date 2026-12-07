// 12/07 手機 3D 房間頁（畫板 NM05_Result／NMQ4_Home）：元素不重疊。控制列最多兩排、模型可視區不被控制列、時段滑桿、縮放、
// 報價和設計檢查蓋住，操作提示在模型裡、不碰任何控制，卡片文字沒有孤字換行；直放、橫放都一樣，桌機不變。
// 12/07 第二輪：房間填滿模型框（直放占框寬 85–93%，橫放以限制的那一邊為準），旋轉和頁內轉向都不裁切、不報錯；觸控說「雙指縮放」。
// 12/07 第四輪：挑高 4.2 m、6 m 的房間一開和往兩側轉到底都不裁切。
// 12/07 風格要美 round 2：360° 環景按鈕在房間檢視工具列裡，不蓋模型、控制列、卡片或提示。
// node prototype/wireframe/room-view-phone.e2e.mjs http://127.0.0.1:5173/
import {strict as assert} from 'node:assert';
import {chromium, webkit} from 'playwright';
import {wholeHomeFromBrief} from '../fast-route/lib/whole-home-brief.js';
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
const PORTRAIT = [[393, 659], [393, 740], [375, 553], [390, 844], [430, 932], [390, 664], [375, 667], [320, 568]];
const LANDSCAPE = [[844, 390], [932, 430], [667, 375], [659, 393]];

async function open(browser, [width, height], {room = 2, view = 'orbit', unlocked = false, big = false, tall = 0} = {}) {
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
  await context.addInitScript(({id, spaces, homeModel, room, unlocked}) => {
    if (sessionStorage.getItem('seeded')) return;
    const draft = {quickDesign:true, designStyles:[{index:1, weight:100}], designStylesFrom:'picked', spaces, homeModel, room:4, style:0,
      activeSpace:room, unlocked, seen3D:true, sceneMode:'orbit'};
    localStorage.setItem('interior-design.project.v2:' + id, JSON.stringify({v:2, id, name:'手機 3D', page:'result', rev:1, activeAt:Date.now(), draft}));
    localStorage.setItem('interior-design.opened.v1:' + id, String(Date.now()));
    sessionStorage.setItem('seeded', '1');
  }, {id, unlocked, room, ...big ? {spaces:bigSpaces, homeModel:bigHome}
    : tall ? {spaces:tallSpaces(tall), homeModel:wholeHomeFromBrief(tallSpaces(tall), '三房兩廳，房間都接到走道')} : {spaces, homeModel}});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${site.origin}${site.pathname}?flow=quick#result?project=${id}&view=${view}`);
  await page.locator(view === 'orbit' ? 'main .focus-scene-stage[data-ready]' : 'main .focus-scene-stage').waitFor({timeout:30000})
    .catch(error => { throw new Error(`${width}×${height} ${view} 房間 ${room}：3D 沒有出現（${error.message.split('\n')[0]}）`); });
  // The tip shows for four seconds once the model is in; it is checked where it shows.
  await page.evaluate(() => { const help = document.querySelector('main .focus-walk-help'); if (help) help.hidden = false; });
  return {context, page, errors};
}

// Boxes of everything a person reads or presses over the room view, the model's box, and text whose last line is one character.
const layout = page => page.evaluate(() => {
  const shown = node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden';
  const all = selector => [...document.querySelectorAll(selector)].filter(shown);
  const rect = node => node.getBoundingClientRect().toJSON();
  const named = (kind, node) => ({kind, name:(node.getAttribute('aria-label') || node.textContent).trim().replace(/\s+/g, ' ').slice(0, 16), ...rect(node)});
  const view = document.querySelector('main .focused-result');
  const header = all('main .quick-result-header :is(a.return-home, .focus-style>summary, .quick-result-top-actions>.button, .quick-result-top-actions>a, .focus-modes, .focus-rooms>summary)')
    .map(node => named('control', node));
  const parts = [...header,
    ...all('main :is(.focus-time, .focus-zoom)').map(node => named('tool', node)),
    ...all('main :is(.quick-quote-card, .result-assessment-preview)').map(node => named('card', node)),
    ...all('main .focus-walk-help').map(node => named('hint', node))];
  const orphans = all('main .result-assessment-preview :is(h2, li strong, li small, .result-assessment-state), main .quick-quote-card :is(small, strong), main .walk-time-ticks span').flatMap(node => {
    const range = document.createRange(), tops = [];
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let text; (text = walker.nextNode());) for (let i = 0; i < text.length; i++) {
      if (!text.data[i].trim()) continue;
      range.setStart(text, i); range.setEnd(text, i + 1);
      const box = [...range.getClientRects()].filter(item => item.width > 0.5).at(-1);
      if (box) tops.push(Math.round(box.top));
    }
    const last = Math.max(...tops);
    return new Set(tops).size > 1 && tops.filter(top => top === last).length === 1 ? [node.textContent.trim()] : [];
  });
  const title = document.querySelector('main .quick-result-title .focus-style h1');
  return {parts, orphans, titleCut:title ? title.scrollWidth - title.clientWidth : 0, model:rect(view.querySelector('.focus-orbit-frame') ?? view.querySelector('.focus-scene-stage')),
    rows:new Set(header.map(part => Math.round(part.top + part.height / 2))).size, scrollWidth:document.documentElement.scrollWidth};
});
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
// Upright frames: the room spans 85–94 % of the frame's width; wider frames: 75–94 % of the side that limits it. (The room's
// corners may reach 98 % of the half-height, under 1 so a tall room is never cut; on its side that leaves 77–79 %.)
const filled = (room, label) => {
  const share = room.upright ? room.width : Math.max(room.width, room.height);
  assert.ok(!room.cut, `${label} 房間被框切到`);
  assert.ok(share >= (room.upright ? .85 : .75) && share <= .94, `${label} 房間占框${room.upright ? '寬' : '（限制的那一邊）'} ${Math.round(share * 100)}%`);
};
const meet = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
// QA 5a23149：360° 環景 is in the room's view toolbar, never over the model frame (#131 had it at 0 px) nor over a tool, a
// card or the tip. Its box is clipped to the toolbar, which may scroll sideways on the narrowest phones.
async function panoClear(page, label, model, parts) {
  await page.locator('main .focus-pano-open').waitFor({state:'attached', timeout:10000});
  const button = await page.locator('main .focus-pano-open').evaluate(node => {
    const own = node.getBoundingClientRect(), bar = node.closest('.focus-modes[aria-label="房間檢視"]')?.getBoundingClientRect();
    return bar && {left:Math.max(own.left, bar.left), right:Math.min(own.right, bar.right), top:Math.max(own.top, bar.top), bottom:Math.min(own.bottom, bar.bottom)};
  });
  assert.ok(button, `${label} 360° 在房間檢視工具列裡`);
  assert.ok(!meet(button, model), `${label} 360° 蓋住模型`);
  for (const part of parts.filter(part => part.kind !== 'control')) assert.ok(!meet(button, part), `${label} 360° 和${part.name}重疊`);
  // Whole on screen on a phone held upright from 375 px; at 320 px and on its side, where the views share the row with
  // the room's name, the toolbar scrolls sideways to it.
  const {width, height} = page.viewportSize();
  if (width >= 375 && width < height) assert.ok(button.right - button.left >= 43, `${label} 360° 整顆看得到（${Math.round(button.right - button.left)} px）`);
  else {
    await page.locator('main .focus-pano-open').evaluate(node => node.scrollIntoView({block:'nearest', inline:'nearest'}));
    const shown = await page.locator('main .focus-pano-open').evaluate(node => { const own = node.getBoundingClientRect(), bar = node.parentElement.getBoundingClientRect(); return Math.min(own.right, bar.right) - Math.max(own.left, bar.left); });
    assert.ok(shown >= 43, `${label} 工具列捲過去看得到 360°（${Math.round(shown)} px）`);
    await page.locator('main .focus-modes[aria-label="房間檢視"]').evaluate(node => { node.scrollLeft = 0; });
  }
}

async function run(browser) {
  const name = browser.browserType().name();
  for (const size of [...PORTRAIT, ...LANDSCAPE]) {
    const [width, height] = size;
    const label = `${name} ${width}×${height}`;
    const {context, page, errors} = await open(browser, size);
    try {
      const {parts, orphans, model, rows, scrollWidth, titleCut} = await layout(page);
      for (const [i, a] of parts.entries()) for (const b of parts.slice(i + 1)) assert.ok(!meet(a, b), `${label} ${a.name}和${b.name}重疊`);
      for (const part of parts.filter(part => part.kind !== 'hint')) assert.ok(!meet(part, model), `${label} ${part.name}蓋住模型`);
      await panoClear(page, label, model, parts);
      const hint = parts.find(part => part.kind === 'hint');
      assert.ok(hint, `${label} 有操作提示`);
      assert.ok(hint.top >= model.top && hint.bottom <= model.bottom && hint.left >= model.left && hint.right <= model.right, `${label} 操作提示在模型裡`);
      assert.ok(Math.abs(hint.left + hint.right - model.left - model.right) / 2 <= 2, `${label} 操作提示置中於模型`);
      assert.ok(rows <= 2, `${label} 控制列 ${rows} 排`);
      assert.ok(titleCut <= 0, `${label} 房間・風格名稱被截掉 ${titleCut} px`);
      assert.deepEqual(orphans, [], `${label} 卡片沒有孤字`);
      assert.ok(scrollWidth <= width, `${label} 沒有橫向捲動（${scrollWidth}）`);
      // The model, the light and zoom row and the quote are all on the first screen; 設計檢查 may follow below on a phone held upright.
      const quote = parts.find(part => part.name.startsWith('初步報價'));
      for (const part of [model, quote, ...parts.filter(part => part.kind === 'tool')]) assert.ok(part.top >= 0 && part.bottom <= height + 0.5, `${label} 首屏看得到 ${part.name ?? '模型'}`);
      assert.ok(model.height >= (width > height ? 220 : 280) && model.width >= width * (width > height ? .45 : .8), `${label} 模型 ${Math.round(model.width)}×${Math.round(model.height)}`);
      const tip = await page.locator('main .focus-walk-help').textContent();
      assert.equal(tip, '拖曳旋轉・雙指縮放', `${label} 觸控提示`);
      const room = await drawn(page);
      filled(room, label);
      // The tip shows over the frame for four seconds on arrival: it must not lie on a single pixel of the room.
      assert.ok(!meet(hint, room.page), `${label} 操作提示壓到模型（提示 ${Math.round(hint.top)}–${Math.round(hint.bottom)}，房間從 ${Math.round(room.page.top)}）`);
      console.log('INFO', label, '房間占框', Math.round(room.width * 100) + '% × ' + Math.round(room.height * 100) + '%', '提示底', Math.round(hint.bottom), '房間頂', Math.round(room.page.top));
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  // Turning the phone in the page: the canvas follows with no "ResizeObserver loop" error and comes back to the first framing.
  {
    const {context, page, errors} = await open(browser, [393, 659]);
    try {
      const first = await drawn(page);
      for (const [width, height] of [[659, 393], [393, 659], [659, 393], [393, 659]]) {
        await page.setViewportSize({width, height});
        await page.waitForTimeout(700);
        filled(await drawn(page), `${name} 轉到 ${width}×${height}`);
      }
      const last = await drawn(page);
      assert.ok(first.box.every((v, i) => Math.abs(v - last.box[i]) <= 3), `${name} 轉回來取景相同 ${first.box} / ${last.box}`);
      assert.deepEqual(errors, [], `${name} 轉向沒有頁面錯誤`);
    } finally {
      await context.close();
    }
  }
  // 四房兩廳's large living room, turned both ways by dragging: refitted at every angle, never cut. (Seen from the front,
  // its box corners include the hidden near walls, so on its side it fills about 70 % of the height, not 85 %.)
  for (const size of [[393, 659], [844, 390]]) {
    const {context, page, errors} = await open(browser, size, {big:true, room:0});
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
        assert.ok(room.upright ? room.width >= .84 : Math.max(room.width, room.height) >= .6, `${label} 房間占框 ${Math.round(room.width * 100)}% × ${Math.round(room.height * 100)}%`);
      }
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  // 挑高 rooms (4.2 m is common, 6 m a double-height loft): the far wall tops are the highest points, so they are the first
  // to be cut. Never cut when the room opens, nor dragged to the far left and the far right (the camera's limits).
  for (const tall of [4.2, 6]) for (const size of [[393, 659], [375, 553], [844, 390], [667, 375]]) {
    const {context, page, errors} = await open(browser, size, {tall});
    const label = `${name} ${size.join('×')} 挑高 ${tall} m`;
    try {
      const {parts, model} = await layout(page);
      await panoClear(page, label, model, parts);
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
  // The other rooms (longer findings such as 門窗正對) and 平面 keep their cards whole on the smallest phone.
  for (const [options, size] of [[{room:0}, [320, 568]], [{room:1}, [375, 553]], [{view:'plan'}, [375, 553]], [{view:'plan'}, [390, 844]]]) {
    const {context, page} = await open(browser, size, options);
    try {
      const {parts, orphans, scrollWidth} = await layout(page);
      const label = `${name} ${size.join('×')} ${JSON.stringify(options)}`;
      for (const [i, a] of parts.entries()) for (const b of parts.slice(i + 1)) assert.ok(!meet(a, b), `${label} ${a.name}和${b.name}重疊`);
      assert.deepEqual(orphans, [], `${label} 卡片沒有孤字`);
      assert.ok(scrollWidth <= size[0], `${label} 沒有橫向捲動`);
    } finally {
      await context.close();
    }
  }
  // An unlocked draft (編輯空間 joins the top row as a pen) keeps two rows and the whole name; a quote with its
  // 工作桌需要更多空間 line still ends on the first screen; a 3D that fails shows its plan across the frame.
  for (const size of [[375, 667], [375, 553], [844, 390]]) {
    const label = `${name} ${size.join('×')} 已解鎖`;
    const {context, page} = await open(browser, size, {unlocked:true});
    try {
      const {parts, rows, titleCut, scrollWidth, model} = await layout(page);
      assert.ok(await page.getByRole('link', {name:'編輯空間'}).isVisible(), `${label} 看得到編輯空間`);
      for (const [i, a] of parts.entries()) for (const b of parts.slice(i + 1)) assert.ok(!meet(a, b), `${label} ${a.name}和${b.name}重疊`);
      for (const part of parts.filter(part => part.kind !== 'hint')) assert.ok(!meet(part, model), `${label} ${part.name}蓋住模型`);
      await panoClear(page, label, model, parts);
      assert.ok(rows <= 2 && titleCut <= 0 && scrollWidth <= size[0], `${label} 控制列 ${rows} 排、名稱截掉 ${titleCut} px、寬 ${scrollWidth}`);
    } finally {
      await context.close();
    }
  }
  for (const size of [[390, 844], [375, 553]]) {
    const label = `${name} ${size.join('×')}`;
    const {context, page} = await open(browser, size);
    try {
      await page.evaluate(() => {
        const card = document.querySelector('main .quick-quote-card');
        card.querySelector('strong').after(Object.assign(document.createElement('small'), {textContent:'工作桌需要更多空間'}));
      });
      const quote = await page.locator('main .quick-quote-card').evaluate(node => node.getBoundingClientRect().toJSON());
      const frame = await page.locator('main .focus-orbit-frame').evaluate(node => node.getBoundingClientRect().toJSON());
      assert.ok(quote.bottom <= size[1] + 0.5 && quote.top >= frame.bottom, `${label} 多一行的報價仍在首屏（底 ${Math.round(quote.bottom)}）`);
      await page.evaluate(() => {
        const stage = document.querySelector('main .focus-scene-stage');
        delete stage.dataset.ready;
        stage.dataset.sceneState = 'failed';
      });
      const plan = await page.locator('main .focus-scene-plan').evaluate(node => node.getBoundingClientRect().toJSON());
      // It fills the 3D's own area (the frame less the tip's strip at its top).
      const after = await page.locator('main .focus-scene-stage').evaluate(node => node.getBoundingClientRect().toJSON());
      assert.ok(plan.height >= after.height * .8 && plan.top >= after.top && plan.bottom <= after.bottom, `${label} 3D 失敗時平面圖填滿 3D 區（高 ${Math.round(plan.height)}／${Math.round(after.height)}）`);
    } finally {
      await context.close();
    }
  }
  // Desktop keeps its full-screen scene with the controls over it, and nothing meets.
  for (const size of [[1440, 900], [1920, 1080]]) {
    const {context, page, errors} = await open(browser, size);
    try {
      const {parts, model} = await layout(page);
      assert.deepEqual([model.left, model.top, model.width, model.height], [0, 0, ...size], `${name} ${size.join('×')} 模型滿版`);
      assert.equal(await page.locator('main .focus-walk-help').textContent(), '拖曳旋轉・滾輪縮放', `${name} ${size.join('×')} 桌機提示`);
      for (const [i, a] of parts.entries()) for (const b of parts.slice(i + 1)) assert.ok(!meet(a, b), `${name} ${size.join('×')} ${a.name}和${b.name}重疊`);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  console.log('PASS', name, '手機 3D 房間頁：控制列 ≤ 2 排、模型不被蓋住且填滿框、提示在模型裡、卡片無孤字，直放與橫放、頁內轉向、旋轉；桌機不變');
}

for (const type of [webkit, chromium]) {
  const browser = await type.launch();
  try { await run(browser); } finally { await browser.close(); }
}
