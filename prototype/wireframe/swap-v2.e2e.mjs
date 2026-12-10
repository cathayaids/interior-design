// #188: 換一款 in a room saved in the new format (v2), with the catalogue on, the way most homes are used. A new home's
// room becomes v2 on its first change (AD-102), so each check starts from an untouched room and makes that change here.
//   1. 衛浴: picking 壁掛馬桶, then 固定淋浴隔屏, turns the room into v2 and changes the 3D model each time.
//   2. 衛浴 (now v2): each 浴櫃 card shows its own width (60 / 80 / 100), also after the room's 浴櫃 changed.
//   3. 廚房: 人造石 and 石英石 look different on the cards and in 3D (more than 10× what #187 shipped).
//   4. A card that cannot be picked keeps its name readable: at least 3:1 against the card.
// Only the catalogue and its furniture list are read from the server under test; every other /api request is answered
// here, and other sites are blocked. Nothing paid, nothing sent out.
// Usage: node prototype/wireframe/swap-v2.e2e.mjs <base URL> [screenshot dir]
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { piecesFor } from '../fast-route/lib/edit-furniture-catalog.js';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
const shots = process.argv[3];
if (shots) mkdirSync(shots, {recursive:true});
const edits = () => ({positions:{}, rotations:{}, removed:[], variants:{}, materials:{}, added:[], own:[], nextId:1, style:null,
  locked:[], hidden:[], sizes:{}, curatedItems:[]});
const SPACES = {
  衛浴:{id:'bath', name:'衛浴', room:3, kind:'衛浴', w:2.2, d:2.4, h:2.8, defaults:[2.2, 2.4], window:'無窗'},
  廚房:{id:'kitchen', name:'廚房', room:2, kind:'廚房', w:3, d:3.2, h:2.8, defaults:[3, 3.2], window:'半窗'},
};
const projectDraft = (room, key) => ({quickDesign:true, designStyles:[{index:6, weight:100}], designStylesFrom:'picked', spaces:[{...SPACES[room], edits:edits()}],
  room:SPACES[room].room, style:0, activeSpace:0, unlocked:true, seen3D:true, sceneMode:'orbit', resultSaved:true, edits:edits(), editItem:key});
// How many pixels of the 3D room must change for a pick to count as a different model. On a phone the room is drawn
// above the panel at about a quarter of the size. For scale: in #187, picking 石英石 changed 26 px at 1440 and 128 px
// at 1920 (QA, 2026-12-10-187-qa), and on main (494fc8d), where a v2 room
// keeps the old toilet, picking 壁掛馬桶 changed 960 px at 1440 and none at 390. The glass shower is the smallest
// change: 244 px at 390 in CI (software 3D), so 390 asks for 150, three times the 50 px allowed when nothing changed.
const MIN_CHANGE = {1440:2000, 390:150};

const browser = await chromium.launch();
const failures = [];
async function open(width, room, key, draft = projectDraft(room, key)) {
  const context = await browser.newContext({viewport:{width, height:width < 600 ? 844 : 900}, hasTouch:width < 600, reducedMotion:'reduce', serviceWorkers:'block'});
  await context.route(/^https?:\/\//, route => {
    const request = route.request(), address = new URL(request.url());
    if (address.origin !== base.origin) return route.abort();
    // The catalogue (read-only) and its furniture list come from the server; nothing else does.
    if (/^\/api\/catalog(-document)?$/.test(address.pathname)) return route.continue();
    if (address.pathname === '/api/curate-space' && request.postDataJSON()?.action === 'list-furniture') return route.continue();
    if (address.pathname.startsWith('/api/')) return route.fulfill({status:503, json:{enabled:false}});
    return route.continue();
  });
  const id = 'demo-188-' + Math.random().toString(36).slice(2, 8);
  await context.addInitScript(({id, draft}) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('interior-design.project.v2:' + id, JSON.stringify({v:2, id, name:'換一款 v2', page:'edit', rev:1, activeAt:Date.now(), draft}));
    sessionStorage.setItem('seeded', '1');
  }, {id, draft});
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.url().includes('/imagery/') && response.status() >= 400) errors.push(response.status() + ' ' + response.url()); });
  await page.goto(new URL('?flow=quick#edit?project=' + id, base).href);
  await page.locator('main .board-sheet .board-cards .board-card').first().waitFor({timeout:30000});
  // The catalogue is on: no 「家具資料可能不是最新」.
  await page.waitForFunction(() => !document.querySelector('.storage-notice'), null, {timeout:15000}).catch(() => {});
  assert.equal(await page.locator('.storage-notice').count(), 0, '目錄沒有開：看到「家具資料可能不是最新」');
  return {context, page, errors, id};
}
const step = async (name, run) => {
  try { await run(); console.log(name + ' 通過'); } catch (error) { failures.push(name); console.error(name + ' 失敗：' + error.message); }
};
/** The home as this browser stored it (IndexedDB, see draft-store.js). */
const stored = (page, id) => page.evaluate(id => new Promise((resolve, reject) => {
  const request = indexedDB.open('interior-design.drafts');
  request.onerror = () => reject(request.error);
  request.onsuccess = () => {
    const db = request.result, get = db.transaction('projects').objectStore('projects').get(id);
    get.onsuccess = () => { db.close(); resolve(get.result ?? null); };
    get.onerror = () => reject(get.error);
  };
}), id);
/** The room as saved: its edits format (1 or 2) and the pieces' styles, once the stored home meets `ready`. */
async function saved(page, id, ready = () => true) {
  let state = null;
  for (const end = Date.now() + 10000; Date.now() < end; await page.waitForTimeout(200)) {
    const record = await stored(page, id);
    if (!record) continue;
    const edits = record.draft?.spaces?.[0]?.edits;
    state = {v:edits?.v === 2 ? 2 : 1, picks:edits?.v === 2 ? edits.placements.map(p => p.selection.itemId + ':' + (p.selection.variantIndex ?? 0)) : JSON.stringify(edits?.variants)};
    if (ready(state)) return state;
  }
  assert.ok(state, '瀏覽器裡沒有存這個家');
  return state;
}
const isV2 = state => state.v === 2;
const cards = (page, key) => page.locator('main .board-sheet .board-cards[data-catalog-slot="' + key + '"] .board-card');
/** The card of variant `index` of a piece (its name is the variant's; the longest match, so 雙人床 ≠ 加大雙人床). */
async function cardOf(page, room, key, index) {
  const name = piecesFor(room)[key].variants[index].name;
  const all = cards(page, key);
  const texts = await all.evaluateAll(nodes => nodes.map(node => node.textContent));
  const at = texts.findIndex(text => text.includes(name));
  assert.ok(at >= 0, '找不到「' + name + '」的卡片');
  return all.nth(at);
}
/**
 * The 3D room as the saved home draws it: the page is opened again first, so the short highlight a pick puts on the
 * piece is gone and only the model can differ. The panel and the toast are painted over.
 */
async function room3d(page, key) {
  await page.reload();
  await cards(page, key).first().waitFor({timeout:30000});
  const canvas = page.locator('main .edit-3d canvas').first();
  await canvas.waitFor({timeout:15000});
  const clip = await canvas.boundingBox();
  const shoot = async () => PNG.sync.read(await page.screenshot({clip, mask:[page.locator('main .board-sheet'), page.locator('.edit-toast'), page.locator('main .edit-board-stage > :not(.edit-3d)')], maskColor:'#FF00FF', animations:'disabled'}));
  // The room is drawn once two shots half a second apart match (pictures and textures load after the first frame).
  let last = await shoot();
  for (const end = Date.now() + 15000; Date.now() < end;) {
    await page.waitForTimeout(500);
    const next = await shoot();
    if (changed(last, next) < 50) return next;
    last = next;
  }
  throw new Error('3D 一直在變，等不到畫好');
}
/** Pixels that differ by more than 25 in a channel between two shots of the same size. */
function changed(a, b) {
  assert.equal(a.width, b.width); assert.equal(a.height, b.height);
  let count = 0;
  for (let i = 0; i < a.data.length; i += 4) if (Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2])) > 25) count++;
  return count;
}
/** Pick a card and wait for the board to show it pressed. */
async function pick(page, room, key, index) {
  const card = await cardOf(page, room, key, index);
  assert.ok(await card.isEnabled(), piecesFor(room)[key].variants[index].name + '：卡片不能選');
  await card.click();
  await page.waitForFunction(({key, name}) => [...document.querySelectorAll('main .board-cards[data-catalog-slot="' + key + '"] .board-card[aria-pressed="true"]')].some(node => node.textContent.includes(name)),
    {key, name:piecesFor(room)[key].variants[index].name}, {timeout:15000});
}
/** Each size card's mark against the size its name says (浴櫃 60 公分: 寬 60). */
async function marks(page, room, key) {
  const list = await cards(page, key).evaluateAll(nodes => nodes.map(node => [node.querySelector('.lib-thumb .size-mark')?.textContent ?? '', node.textContent]));
  const variants = piecesFor(room)[key].variants;
  return list.map(([mark, text]) => {
    const variant = variants.reduce((best, item) => text.includes(item.name) && (!best || item.name.length > best.name.length) ? item : best, null);
    return {name:variant?.name, mark};
  });
}
/** The contrast of each disabled card's name and price against the card (WCAG). */
const disabledContrast = page => page.locator('main .board-sheet .board-card:disabled').evaluateAll(nodes => {
  const rgba = value => { const [r, g, b, a = 1] = value.match(/[\d.]+/g).map(Number); return {r, g, b, a}; };
  const over = (top, under) => ({r:top.r * top.a + under.r * (1 - top.a), g:top.g * top.a + under.g * (1 - top.a), b:top.b * top.a + under.b * (1 - top.a), a:1});
  const lum = ({r, g, b}) => [r, g, b].map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  return nodes.flatMap(card => [...card.querySelectorAll('b, strong')].map(text => {
    let opacity = 1;
    for (let node = text; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
    const back = over(rgba(getComputedStyle(card).backgroundColor), {r:246, g:244, b:239, a:1});
    const ink = rgba(getComputedStyle(text).color);
    const fore = over({...ink, a:ink.a * opacity}, back);
    const [hi, lo] = [lum(fore), lum(back)].sort((x, y) => y - x);
    return {text:text.textContent, ratio:(hi + 0.05) / (lo + 0.05)};
  }));
});
/** How far apart two card pictures are as shown: the mean channel difference over the pixels that changed. */
const pictureGap = (page, a, b) => page.evaluate(async ({a, b}) => {
  const [first, second] = await Promise.all([a, b].map(src => new Promise((done, fail) => { const image = new Image(); image.onload = () => done(image); image.onerror = fail; image.src = src; })));
  const card = document.querySelector('main .board-card .lib-thumb img').getBoundingClientRect();
  const height = Math.round(card.height), draw = image => {
    const width = Math.round(image.naturalWidth * height / image.naturalHeight);
    const canvas = Object.assign(document.createElement('canvas'), {width, height}), g = canvas.getContext('2d', {willReadFrequently:true});
    g.drawImage(image, 0, 0, width, height);
    return g.getImageData(0, 0, width, height);
  };
  const [x, y] = [draw(first), draw(second)];
  let total = 0, count = 0;
  for (let i = 0; i < Math.min(x.data.length, y.data.length); i += 4) {
    const gap = Math.max(...[0, 1, 2].map(c => Math.abs(x.data[i + c] - y.data[i + c])));
    if (gap > 2) { total += gap; count++; }
  }
  return {height, mean:count ? total / count : 0, count};
}, {a, b});

try {
  for (const width of [1440, 390]) {
    await step(width + ' px：衛浴（v2）換馬桶、淋浴間，3D 跟著換', async () => {
      const {context, page, errors, id} = await open(width, '衛浴', 'toilet');
      try {
        assert.equal((await saved(page, id)).v, 1, '一開始還沒改過，應該是舊格式');
        const first = await room3d(page, 'toilet'), again = await room3d(page, 'toilet');
        const noise = changed(first, again);
        assert.ok(noise < 50, '什麼都沒改，3D 就變了 ' + noise + ' px');
        await pick(page, '衛浴', 'toilet', 1);
        const state = await saved(page, id, state => isV2(state) && state.picks.includes('piece:toilet:1'));
        assert.equal(state.v, 2, '第一次修改後房間應該變成新格式（v2）');
        assert.ok(state.picks.includes('piece:toilet:1'), '存的是壁掛馬桶：' + state.picks);
        const hung = await room3d(page, 'toilet');
        const toilet = changed(first, hung);
        assert.ok(toilet >= MIN_CHANGE[width], '換成壁掛馬桶，3D 只變了 ' + toilet + ' px');
        if (shots) await page.screenshot({path:`${shots}/v2-bath-toilet-${width}.png`});
        assert.deepEqual(errors, [], '沒有程式錯誤或缺圖');
        // The second change is on a room that is already v2: this home, as saved, opened on the shower.
        const home = (await stored(page, id)).draft;
        await context.close();
        const next = await open(width, '衛浴', 'shower', {...home, editItem:'shower'});
        try {
          assert.equal((await saved(next.page, next.id)).v, 2, '打開時房間已經是新格式（v2）');
          const sliding = await room3d(next.page, 'shower');
          await pick(next.page, '衛浴', 'shower', 1);
          const after = await saved(next.page, next.id, state => state.picks.includes('piece:shower:1'));
          assert.ok(after.picks.includes('piece:shower:1') && after.picks.includes('piece:toilet:1'), '存的是固定淋浴隔屏和壁掛馬桶：' + after.picks);
          const shower = changed(sliding, await room3d(next.page, 'shower'));
          assert.ok(shower >= MIN_CHANGE[width], '換成固定淋浴隔屏，3D 只變了 ' + shower + ' px');
          console.log('  3D 變化：馬桶 ' + toilet + ' px、淋浴間 ' + shower + ' px（沒改時 ' + noise + ' px）');
          if (shots) await next.page.screenshot({path:`${shots}/v2-bath-shower-${width}.png`});
          assert.deepEqual(next.errors, [], '沒有程式錯誤或缺圖');
        } finally { await next.context.close(); }
      } finally { await context.close(); }
    });

    await step(width + ' px：衛浴（v2）每張浴櫃卡片標自己的寬度，不能選的卡片字讀得到', async () => {
      const {context, page, errors, id} = await open(width, '衛浴', 'vanity');
      try {
        const room = '衛浴', variants = piecesFor(room).vanity.variants;
        const check = async when => {
          const found = await marks(page, room, 'vanity');
          assert.equal(found.length, 3, when + '：浴櫃卡片數');
          for (const {name, mark} of found) assert.ok(name && mark && name.includes(mark.split(' ')[1]), when + '：「' + name + '」標成「' + mark + '」');
          assert.equal(new Set(found.map(item => item.mark)).size, 3, when + '：三張的寬度應該都不一樣：' + found.map(item => item.mark));
          return found;
        };
        // Pick a 浴櫃 other than the current one: the room becomes v2 and its 浴櫃 is no longer the first card's.
        const other = (await cards(page, 'vanity').evaluateAll(nodes => nodes.map(node => !node.disabled && node.getAttribute('aria-pressed') !== 'true'))).indexOf(true);
        assert.ok(other >= 0, '沒有可以換的浴櫃');
        const name = (await cards(page, 'vanity').nth(other).textContent());
        await pick(page, room, 'vanity', variants.findIndex(variant => name.includes(variant.name)));
        assert.equal((await saved(page, id, isV2)).v, 2, '房間應該已經是新格式（v2）');
        const found = await check('換過浴櫃以後');
        console.log('  浴櫃：' + found.map(item => item.name + ' ' + item.mark).join('、'));
        const contrast = await disabledContrast(page);
        assert.ok(contrast.length >= 1, '沒有不能選的卡片可以檢查');
        for (const {text, ratio} of contrast) assert.ok(ratio >= 3, '不能選的卡片「' + text + '」對比只有 ' + ratio.toFixed(2) + ':1');
        console.log('  不能選的卡片對比：' + contrast.map(item => item.text + ' ' + item.ratio.toFixed(1) + ':1').join('、'));
        if (shots) await cards(page, 'vanity').first().locator('xpath=..').screenshot({path:`${shots}/v2-bath-vanity-cards-${width}.png`});
        assert.deepEqual(errors, [], '沒有程式錯誤或缺圖');
      } finally { await context.close(); }
    });

    await step(width + ' px：廚房（v2）人造石和石英石在卡片和 3D 都看得出差別', async () => {
      const {context, page, errors, id} = await open(width, '廚房', 'counter');
      try {
        const before = await room3d(page, 'counter');
        await pick(page, '廚房', 'counter', 1);
        const state = await saved(page, id, state => isV2(state) && state.picks.includes('piece:counter:1'));
        assert.equal(state.v, 2, '第一次修改後房間應該變成新格式（v2）');
        assert.ok(state.picks.includes('piece:counter:1'), '存的是石英石');
        const after = await room3d(page, 'counter');
        const counter = changed(before, after);
        assert.ok(counter >= MIN_CHANGE[width], '換成石英石，3D 只變了 ' + counter + ' px');
        const [solid, quartz] = await cards(page, 'counter').locator('.lib-thumb img').evaluateAll(nodes => nodes.map(node => node.src));
        const gap = await pictureGap(page, solid, quartz);
        // #187: about 3 of 255 at card size (QA). Ten times that at least.
        assert.ok(gap.mean >= 30, '卡片大小（' + gap.height + ' px 高）時兩張圖平均只差 ' + gap.mean.toFixed(1) + '/255');
        console.log('  石英石：卡片平均差 ' + gap.mean.toFixed(0) + '/255（' + gap.count + ' px），3D 變了 ' + counter + ' px');
        if (shots) {
          await page.screenshot({path:`${shots}/v2-kitchen-quartz-${width}.png`});
          await cards(page, 'counter').first().locator('xpath=..').screenshot({path:`${shots}/v2-kitchen-counter-cards-${width}.png`});
          writeFileSync(`${shots}/v2-kitchen-3d-before-${width}.png`, PNG.sync.write(before));
          writeFileSync(`${shots}/v2-kitchen-3d-after-${width}.png`, PNG.sync.write(after));
        }
        assert.deepEqual(errors, [], '沒有程式錯誤或缺圖');
      } finally { await context.close(); }
    });
  }
} finally {
  await browser.close();
}
if (failures.length) { console.error('\n沒通過：' + failures.join('、')); process.exit(1); }
console.log('\n全部通過');
