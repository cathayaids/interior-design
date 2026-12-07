// 12/07 手機 3D 房間頁（畫板 NM05_Result／NMQ4_Home）：元素不重疊。控制列最多兩排、模型可視區不被控制列、時段滑桿、縮放、
// 報價和設計檢查蓋住，操作提示在模型裡、不碰任何控制，卡片文字沒有孤字換行；直放、橫放都一樣，桌機不變。
// node prototype/wireframe/room-view-phone.e2e.mjs http://127.0.0.1:5173/
import {strict as assert} from 'node:assert';
import {chromium, webkit} from 'playwright';
import {wholeHomeFromBrief} from '../fast-route/lib/whole-home-brief.js';
import {fakeGenerate} from './fixtures/generate-fixture.mjs';

const site = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
const id = 'demo-room-view-phone';
const spaces = [{id:'living', name:'客廳', room:0, kind:'客廳', w:6, d:5.5, h:2.8, defaults:[6, 5.5], window:'半窗'},
  {id:'bed', name:'主臥', room:4, kind:'臥室', w:3.6, d:3.2, h:2.8, defaults:[3.6, 3.2], window:'半窗'},
  {id:'bed2', name:'次臥', room:4, kind:'臥室', w:3, d:2.8, h:2.8, defaults:[3, 2.8], window:'半窗'}];
const homeModel = wholeHomeFromBrief(spaces, '三房兩廳，房間都接到走道');
const PORTRAIT = [[393, 659], [393, 740], [375, 553], [390, 844], [430, 932], [390, 664], [375, 667], [320, 568]];
const LANDSCAPE = [[844, 390], [932, 430], [667, 375]];

async function open(browser, [width, height], {room = 2, view = 'orbit', unlocked = false} = {}) {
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
  }, {id, spaces, homeModel, room, unlocked});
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
const meet = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;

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
      const after = await page.locator('main .focus-orbit-frame').evaluate(node => node.getBoundingClientRect().toJSON());
      assert.ok(plan.height >= after.height * .8 && plan.top >= after.top && plan.bottom <= after.bottom, `${label} 3D 失敗時平面圖填滿模型框（高 ${Math.round(plan.height)}）`);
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
      for (const [i, a] of parts.entries()) for (const b of parts.slice(i + 1)) assert.ok(!meet(a, b), `${name} ${size.join('×')} ${a.name}和${b.name}重疊`);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  console.log('PASS', name, '手機 3D 房間頁：控制列 ≤ 2 排、模型不被蓋住、提示在模型裡、卡片無孤字，直放與橫放；桌機不變');
}

for (const type of [webkit, chromium]) {
  const browser = await type.launch();
  try { await run(browser); } finally { await browser.close(); }
}
