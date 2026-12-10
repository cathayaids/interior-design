// The board and the full editor (#189 #194 #176 #175), as the homeowner sees them:
//   1. #194 The board's 換一款 cards at 390 and 1440 px: each piece fills 74–86% of its picture's limiting side, and
//      neither side is a near-empty strip (the piece covers at least 35% of the width and of the height, the thin
//      shower glass included); names stay inside their cards and the page never scrolls sideways.
//   2. #189 The full editor's 換一款 row at 390×844 and 375×667: once scrolled to, every card's picture and name are
//      whole on screen and nothing covers them (not the 3D view's hint, not the 看報價 row); a row with more cards
//      than fit scrolls sideways, the page does not.
//   3. #176 Board → 所有工具 → browser back shows the board again with the same piece selected, and forward reopens
//      the full editor; back from 施工圖, 整戶報價, 法規 and 風水 also returns to the board (390 WebKit, 1440 Chromium).
//   4. #175 原創案例 (#browse) and the style wall: each shows its own room's photo or its look's board, never the living
//      room's photo (the wall for a single 儲藏室 shows boards, as the screens after it do).
// Nothing is sent: every /api request is answered here (the catalogue is off, so the board shows the 示意款).
// Usage: [ONLY=#175] node prototype/wireframe/board-editor.e2e.mjs <preview URL> [screenshot dir]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium, webkit } from 'playwright';
import { STYLE_CASES } from '../fast-route/lib/style-cases.js';
import { stylePhotoKey } from '../fast-route/lib/style-specs.js';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
const shots = process.argv[3];
if (shots) mkdirSync(shots, {recursive:true});
const edits = () => ({positions:{}, rotations:{}, removed:[], variants:{}, materials:{}, added:[], own:[], nextId:1, style:null,
  locked:[], hidden:[], sizes:{}, curatedItems:[]});
const SPACES = {
  客廳:{id:'living', name:'客廳', room:0, kind:'客廳', w:5.4, d:4.6, h:2.8, defaults:[5.4, 4.6], window:'落地窗'},
  餐廳:{id:'dining', name:'餐廳', room:1, kind:'餐廳', w:3.6, d:3.4, h:2.8, defaults:[3.6, 3.4], window:'半窗'},
  廚房:{id:'kitchen', name:'廚房', room:2, kind:'廚房', w:3, d:3.2, h:2.8, defaults:[3, 3.2], window:'半窗'},
  衛浴:{id:'bath', name:'衛浴', room:3, kind:'衛浴', w:2.2, d:2.4, h:2.8, defaults:[2.2, 2.4], window:'無窗'},
  臥室:{id:'bed', name:'主臥', room:4, kind:'臥室', w:4.2, d:3.8, h:2.8, defaults:[4.2, 3.8], window:'半窗'},
  書房:{id:'study', name:'書房', room:6, kind:'書房', w:3.4, d:3, h:2.8, defaults:[3.4, 3], window:'半窗'},
};
// [room, piece, label]: every piece with built-in variants (the #179 cards).
const PIECES = [['客廳', 'rug', '地毯'], ['餐廳', 'dtable', '餐桌'], ['廚房', 'counter', '流理台'], ['衛浴', 'vanity', '洗手台'],
  ['衛浴', 'toilet', '馬桶'], ['衛浴', 'shower', '淋浴間'], ['臥室', 'bed', '床'], ['書房', 'desk', '書桌']];
const projectDraft = (room, key) => ({quickDesign:true, designStyles:[{index:6, weight:100}], designStylesFrom:'picked', spaces:[{...SPACES[room], edits:edits()}],
  room:SPACES[room].room, style:0, activeSpace:0, unlocked:true, seen3D:true, sceneMode:'orbit', resultSaved:true, edits:edits(), editItem:key});

/** How much of each picture's box the piece fills as shown (object-fit: contain inside the picture's padding). */
const fills = scope => scope.evaluateAll(images => images.map(image => {
  const box = image.getBoundingClientRect(), width = image.naturalWidth, height = image.naturalHeight;
  const canvas = Object.assign(document.createElement('canvas'), {width, height}), g = canvas.getContext('2d', {willReadFrequently:true});
  g.drawImage(image, 0, 0);
  const data = g.getImageData(0, 0, width, height).data;
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let i = 0; i < data.length; i += 4) {
    if (Math.max(Math.abs(data[i] - data[0]), Math.abs(data[i + 1] - data[1]), Math.abs(data[i + 2] - data[2])) <= 10) continue;
    const x = (i / 4) % width, y = Math.floor(i / 4 / width);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const style = getComputedStyle(image);
  const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight), padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
  const shown = Math.min((box.width - padX) / width, (box.height - padY) / height);
  return {src:image.getAttribute('src').split('/').pop(), w:(x1 - x0 + 1) * shown / box.width, h:(y1 - y0 + 1) * shown / box.height};
}));
/** Elements over `nodes` (sampled at the centre and near each corner) that are not inside the same card. */
const covered = nodes => nodes.evaluateAll(list => list.flatMap(node => {
  const card = node.closest('.option-card, .board-card'), box = node.getBoundingClientRect();
  return [[0.5, 0.5], [0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]].flatMap(([fx, fy]) => {
    const x = box.left + box.width * fx, y = box.top + box.height * fy;
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return [`${node.tagName} ${node.textContent.trim().slice(0, 12)} 在畫面外`];
    const top = document.elementFromPoint(x, y);
    return top && card.contains(top) ? [] : [`${node.tagName} ${node.textContent.trim().slice(0, 12)} 被 ${top?.tagName}.${top?.className} 蓋住`];
  });
}));
const sidewaysOverflow = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

const engines = {chromium:await chromium.launch()};
try { engines.webkit = await webkit.launch(); } catch (error) { console.warn('WebKit 無法啟動，390 改用 Chromium：' + error.message.split('\n')[0]); }
const failures = [];
async function open(width, height, draft, hash, engine = 'chromium') {
  const browser = engines[engine] ?? engines.chromium;
  const context = await browser.newContext({viewport:{width, height}, hasTouch:width < 600, reducedMotion:'reduce', serviceWorkers:'block'});
  await context.route(/^https?:\/\//, route => {
    const address = new URL(route.request().url());
    if (address.origin !== base.origin) return route.abort();
    if (address.pathname.startsWith('/api/')) return route.fulfill({status:503, json:{enabled:false}});
    return route.continue();
  });
  const id = 'demo-board-' + Math.random().toString(36).slice(2, 8);
  if (draft) await context.addInitScript(({id, draft}) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('interior-design.project.v2:' + id, JSON.stringify({v:2, id, name:'看板與編輯', page:'result', rev:1, activeAt:Date.now(), draft}));
    sessionStorage.setItem('seeded', '1');
  }, {id, draft});
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(new URL((hash.startsWith('browse') ? '' : '?flow=quick') + '#' + hash.replace('{id}', id), base).href);
  return {context, page, errors, id};
}
// ONLY=<text> runs just the checks whose name contains it (e.g. ONLY=#175).
const step = async (name, run) => {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  try { await run(); console.log(name + ' 通過'); } catch (error) { failures.push(name); console.error(name + ' 失敗：' + error.message); }
};
const boardCards = (page, key) => page.locator('main .board-sheet .board-cards[data-catalog-slot="' + key + '"] .board-card');

try {
  // 1. #194: the board's cards are framed on their pieces.
  for (const width of [390, 1440]) {
    await step(width + ' px：看板換一款卡片裡，家具撐滿卡片（#194）', async () => {
      for (const [room, key, label] of PIECES) {
        const {context, page, errors} = await open(width, width < 600 ? 844 : 900, projectDraft(room, key), 'edit?project={id}');
        try {
          const cards = boardCards(page, key);
          await cards.first().waitFor({timeout:30000});
          await page.waitForFunction(() => [...document.querySelectorAll('main .board-card .lib-thumb img')].every(image => image.complete && image.naturalWidth), null, {timeout:15000});
          for (const {src, w, h} of await fills(cards.locator('.lib-thumb img'))) {
            const text = `${room}${label} ${src}：寬 ${Math.round(w * 100)}%、高 ${Math.round(h * 100)}%`;
            assert.ok(Math.max(w, h) >= 0.74 && Math.max(w, h) <= 0.86, text + '（較滿的一邊要 74–86%）');
            assert.ok(Math.min(w, h) >= 0.35, text + '（另一邊不能只是一條窄縫）');
          }
          // Names stay inside their cards and are not shrunk below 12 px.
          const names = await cards.evaluateAll(nodes => nodes.map(node => {
            const name = node.querySelector('b'), card = node.getBoundingClientRect(), box = name.getBoundingClientRect();
            return {text:name.textContent, inside:box.left >= card.left - 1 && box.right <= card.right + 1 && box.bottom <= card.bottom + 1,
              size:parseFloat(getComputedStyle(name).fontSize)};
          }));
          for (const name of names) assert.ok(name.inside && name.size >= 12, `${room}${label}：「${name.text}」超出卡片或字太小`);
          // The size mark (寬 80) tells the cards apart: ≥ 11 px and inside its picture (AESTHETIC-BAR, #194 post-merge nit).
          const marks = await cards.locator('.size-mark').evaluateAll(nodes => nodes.map(node => {
            const box = node.getBoundingClientRect(), picture = node.closest('.piece-thumb').getBoundingClientRect();
            return {text:node.textContent, size:parseFloat(getComputedStyle(node).fontSize), inside:box.left >= picture.left - 1 && box.right <= picture.right + 1};
          }));
          for (const mark of marks) assert.ok(mark.size >= 11 && mark.inside, `${room}${label}：「${mark.text}」${mark.size} px${mark.inside ? '' : '、超出圖片'}`);
          assert.ok(await sidewaysOverflow(page) <= 0, `${room}${label}：頁面可以左右捲動`);
          assert.deepEqual(errors, [], room + label + '：沒有程式錯誤');
          if (shots && ['shower', 'bed'].includes(key)) await page.screenshot({path:`${shots}/board-${key}-${width}.png`});
        } finally {
          await context.close();
        }
      }
    });
  }

  // 2. #189: the full editor's 換一款 row on a phone.
  for (const [width, height] of [[390, 844], [375, 667]]) {
    await step(`${width}×${height}：完整編輯的換一款卡片整張看得到，沒有被蓋住（#189）`, async () => {
      for (const [room, key, label] of [['衛浴', 'vanity', '洗手台'], ['臥室', 'bed', '床']]) {
        const {context, page, errors} = await open(width, height, projectDraft(room, key), 'edit?project={id}&tools=all');
        try {
          const main = page.locator('main');
          await main.getByRole('heading', {level:1, name:/^編輯/}).waitFor({timeout:30000});
          const group = main.getByRole('group', {name:label + '的款式', exact:true});
          if (!(await group.count())) {
            const tools = main.locator('.edit-advanced');
            if (await tools.count() && !(await tools.evaluate(node => node.open))) await tools.locator('summary').click();
            await main.getByRole('tab', {name:'選中', exact:true}).click();
          }
          await group.waitFor({timeout:15000});
          await page.waitForFunction(() => [...document.querySelectorAll('main .option-card .lib-thumb img')].every(image => image.complete), null, {timeout:15000});
          await group.evaluate(node => node.scrollIntoView({block:'nearest'}));
          const cards = group.locator('.option-card:not(.own-card)');
          const count = await cards.count();
          assert.ok(count >= 3, room + label + '：至少三張卡片');
          for (let index = 0; index < count; index++) {
            await cards.nth(index).evaluate(node => node.scrollIntoView({block:'nearest', inline:'nearest'}));
            const card = cards.nth(index);
            const problems = await covered(card.locator('.lib-thumb img, strong'));
            assert.deepEqual(problems, [], `${room}${label} 第 ${index + 1} 張`);
          }
          const row = await group.evaluate(node => ({scroll:node.scrollWidth, client:node.clientWidth, overflow:getComputedStyle(node).overflowX}));
          if (row.scroll > row.client + 1) assert.match(row.overflow, /auto|scroll/, room + label + '：放不下的卡片要能左右捲');
          if (key === 'bed') assert.ok(row.scroll > row.client + 1, '床有五張卡片，一列放不下要能左右捲');
          assert.ok(await sidewaysOverflow(page) <= 0, room + label + '：頁面可以左右捲動');
          assert.deepEqual(errors, [], room + label + '：沒有程式錯誤');
          if (shots) {
            await cards.first().evaluate(node => node.scrollIntoView({block:'nearest', inline:'nearest'}));
            await page.screenshot({path:`${shots}/editor-${key}-${width}x${height}.png`});
          }
        } finally {
          await context.close();
        }
      }
    });
  }

  // 3. #176: back and forward between the board and the pages it opens.
  for (const [width, height, engine] of [[390, 844, 'webkit'], [1440, 900, 'chromium']]) {
    await step(`${width} px（${engines[engine] ? engine : 'chromium'}）：所有工具、施工圖、整戶報價、法規、風水按上一頁都回到看板（#176）`, async () => {
      const {context, page, errors} = await open(width, height, projectDraft('臥室', 'bed'), 'edit?project={id}', engine);
      try {
        const main = page.locator('main');
        const title = main.locator('.board-sheet .board-title h1');
        await title.waitFor({timeout:30000});
        const selected = await title.textContent();
        const more = main.getByRole('navigation', {name:'更多'});
        const backToBoard = async label => {
          await page.goBack();
          await title.waitFor({timeout:15000});
          assert.equal(await title.textContent(), selected, label + '：回到看板後選的家具不一樣');
          assert.equal(await main.getByRole('heading', {level:1, name:/^編輯/}).count(), 0, label + '：上一頁後還是完整編輯');
        };
        // 所有工具: back to the board, forward to the full editor, back again.
        await more.getByRole('link', {name:'所有工具'}).click();
        await main.getByRole('heading', {level:1, name:/^編輯/}).waitFor({timeout:15000});
        await backToBoard('所有工具');
        await page.goForward();
        await main.getByRole('heading', {level:1, name:/^編輯/}).waitFor({timeout:15000});
        assert.equal(await main.locator('.board-sheet').count(), 0, '下一頁：應該是完整編輯');
        await backToBoard('所有工具（再上一頁）');
        // The other links of the 更多 row (施工圖 is in the row on a phone only).
        const links = await more.getByRole('link').evaluateAll(nodes => nodes.filter(node => node.offsetParent).map(node => node.innerText.trim()));
        for (const name of ['整戶報價', width < 900 ? '法規' : '法規細評', width < 900 ? '風水' : '風水評估', ...width < 900 ? ['施工圖'] : []]) {
          assert.ok(links.includes(name), '更多裡沒有「' + name + '」：' + links.join('、'));
          const before = page.url();
          // Linux WebKit (CI) leaves the board 99 px short after 上一頁 from 整戶報價 until the next touch re-lays it out,
          // so a pointer tap lands beside the link; Mac WebKit and Chromium do not. Send the link's click directly there.
          const link = more.getByRole('link', {name, exact:true});
          await (engine === 'webkit' && process.platform === 'linux' ? link.dispatchEvent('click') : link.click());
          await page.waitForFunction(url => location.href !== url, before, {timeout:15000});
          await main.locator('.board-sheet').waitFor({state:'detached', timeout:15000});
          await backToBoard(name);
        }
        assert.deepEqual(errors, [], '沒有程式錯誤');
      } finally {
        await context.close();
      }
    });
  }

  // 4. #175: 原創案例 shows each case's own room's photo, else its look's board.
  await step('原創案例：每張案例是自己那個房間的照片，沒有就是材質板，不會拿客廳的照片（#175）', async () => {
    const {context, page, errors} = await open(1440, 900, null, 'browse');
    try {
      const cards = page.locator('main .style-case-card');
      await cards.first().waitFor({timeout:30000});
      assert.equal(await cards.count(), STYLE_CASES.length, '案例數');
      const shown = await cards.evaluateAll(nodes => nodes.map(node => ({title:node.querySelector('h3').textContent,
        src:node.querySelector('img:not(.style-board img)')?.getAttribute('src') ?? null, board:Boolean(node.querySelector('.style-board'))})));
      STYLE_CASES.forEach((item, index) => {
        const key = stylePhotoKey(item.index, item.space);
        const {title, src, board} = shown[index];
        assert.ok(title.startsWith(item.title), '第 ' + (index + 1) + ' 張是「' + title + '」');
        if (key) assert.ok(src?.includes('/rooms/' + key + '-'), item.title + '（' + item.space + '）要是 ' + key + ' 的照片，畫面是 ' + src);
        else assert.ok(board && !src, item.title + '（' + item.space + '）沒有這個房間的照片，要顯示材質板');
      });
      // The one 書房 case shows a study, not the living room.
      assert.ok(shown.some(({src}) => src?.includes('/rooms/study/')), '書房案例沒有書房的照片');
      assert.deepEqual(errors, [], '沒有程式錯誤');
    } finally {
      await context.close();
    }
  });
  // The style wall uses the photos of the room asked for, as the screens after it do: a 書房 shows studies, a 儲藏室
  // (no photos) its boards, never the living room's photos.
  for (const [kind, folder] of [['書房', 'study'], ['儲藏室', null], ['走道', null]]) {
    await step(`風格牆：只做一間${kind}，卡片是${folder ? kind + '的照片' : '材質板'}、標題不寫客廳（#175、#199）`, async () => {
      const space = {id:'one', name:kind, room:6, kind, w:3, d:2.4, h:2.8, defaults:[3, 2.4], window:'半窗', edits:edits()};
      const draft = {quickDesign:true, quickStylePicker:true, spaces:[space], activeSpace:0, edits:edits()};
      const {context, page, errors} = await open(1440, 900, draft, 'styles?project={id}');
      try {
        const tiles = page.locator('main .category-look');
        await tiles.first().waitFor({timeout:30000});
        const srcs = await tiles.locator('.category-look-photo img, img.category-look-photo').evaluateAll(nodes => nodes.map(node => node.getAttribute('src') ?? node.dataset.src ?? ''));
        if (folder) {
          assert.ok(srcs.length > 0, kind + '：沒有照片');
          assert.deepEqual(srcs.filter(src => !src.includes('/rooms/' + folder + '/')), [], kind + '：有別的房間的照片');
        } else assert.deepEqual(srcs, [], kind + '：沒有照片可用，卻顯示了照片');
        // #199: a heading names the room only when the wall is ranked for it; it never says 客廳 for another room.
        const headings = await page.locator('main .category-look-tier h2').evaluateAll(nodes => nodes.map(node => node.firstChild.textContent));
        assert.ok(headings.length > 0 && headings.every(text => !text.includes('客廳')), kind + '：標題是 ' + headings.join('／'));
        if (folder) assert.equal(headings[0], '最適合' + kind, kind + '：第一個標題');
        assert.deepEqual(errors, [], '沒有程式錯誤');
      } finally {
        await context.close();
      }
    });
  }
} finally {
  for (const browser of Object.values(engines)) await browser.close();
}
if (failures.length) { console.error('\n沒通過：' + failures.join('、')); process.exit(1); }
console.log('\n全部通過');
