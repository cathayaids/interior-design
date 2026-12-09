// #76: what is done in one room stays with that room, checked in the saved draft and on the page.
//  1. A new floor plan replaced the rooms: undo／redo in a new room skip the steps of the rooms that are gone (handmade
//     rooms, kept by the new plan, keep their steps).
//  2. A sofa／chair colourway the homeowner picked survives 「選目前風格」 and 「換風格 → 保留我的修改」 on the result
//     page (quick and older homes); 全部重設 and 全部換成新風格 put it back on the style.
//  3. A trial product in one room of an older 好一點 home changes no other room's estimate (and undo neither).
//  4. A new tab opens the room edited last (by its id) and 我的家 marks it; a tab already open keeps its own room.
//   node prototype/wireframe/multi-room-edits.e2e.mjs http://127.0.0.1:5173/ [all|1440|390]
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { chromium, webkit } from 'playwright';
import { fakeGenerate } from './fixtures/generate-fixture.mjs';

const base = process.argv[2] ?? 'http://127.0.0.1:5173/';
const only = process.argv[3] ?? 'all';
const shots = process.env.SHOTS_DIR;   // optional: where to keep a screenshot of each checked screen
const origin = new URL(base).origin;
const engines = [[chromium, 1440, 900], [webkit, 390, 844]].filter(([, width]) => only === 'all' || String(width) === only);
const planA = readFileSync(new URL('../fast-route/test/fixtures/plan/house-a.png', import.meta.url));
const planB = readFileSync(new URL('./imagery/iso-living.jpg', import.meta.url));
let failed = 0;
const want = n => !process.env.CASES || process.env.CASES.split(',').includes(n);   // CASES=1,3 runs only those

const living = (id, name, w = 5, d = 4) => ({id, name, room:0, kind:'客廳', w, d, h:2.8, defaults:[w, d], window:'半窗'});
const twoLiving = prefix => [living(prefix + '-down', '客廳'), living(prefix + '-up', '樓上客廳', 4.6, 3.8)];

async function session(browser, width, height, seed) {
  const context = await browser.newContext({viewport:{width, height}, hasTouch:width < 768, reducedMotion:'reduce', serviceWorkers:'block'});
  const calls = {readPlan:null, posts:[]};
  await context.route(/^https?:\/\//, route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/api/generate-space' && request.method() === 'POST') {
      const body = request.postDataJSON(), result = fakeGenerate(body);
      return route.fulfill({json:{...result, homeModel:body.conditions?.homeModel ?? result.homeModel}});
    }
    if (url.pathname === '/api/curate-space') return route.continue();   // the local demo catalogue
    if (url.pathname === '/api/read-plan' && calls.readPlan) return route.fulfill({json:calls.readPlan});
    if (url.pathname.startsWith('/api/')) return route.fulfill({status:503, json:{enabled:false}});
    if (request.method() !== 'GET') { calls.posts.push(url.pathname); return route.abort(); }
    return route.continue();
  });
  // An unlocked demo home written the way an earlier version stored it; imported once.
  await context.addInitScript(({id, name, draft}) => {
    if (localStorage.getItem('seeded:' + id)) return;
    localStorage.setItem('interior-design.project.v2:' + id, JSON.stringify({v:2, id, name, page:'edit', rev:1, activeAt:Date.now(), draft}));
    localStorage.setItem('interior-design.opened.v1:' + id, String(Date.now()));
    localStorage.setItem('seeded:' + id, '1');
  }, seed);
  const errors = [];
  const open = async () => {
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const n = context.pages().length;
    page.on('pageerror', error => errors.push('tab ' + n + ' ' + page.url().split('#')[1] + ': ' + error.message));
    return page;
  };
  return {context, calls, errors, open};
}

function helpers(page, id) {
  const main = page.locator('main');
  const button = name => main.getByRole('button', {name, exact:true});
  const saved = async () => { await page.evaluate(() => window.draftStore.idle()); return (await page.evaluate(key => window.draftStore.read(key), id)).draft; };
  const openTools = async () => { const tools = main.locator('.edit-advanced'); if (!(await tools.evaluate(node => node.open))) await tools.locator('summary').click(); };
  const pickPiece = async name => { await openTools(); await main.getByRole('tab', {name:'選中', exact:true}).click(); await main.getByRole('combobox', {name:'正在編輯', exact:true}).selectOption({label:name}); };
  const editor = async () => { await page.goto(base + '#edit?project=' + id + '&tools=all'); await page.getByRole('heading', {name:/^編輯/}).waitFor(); };
  const room = async name => {
    await editor();
    const picker = main.getByLabel('換房間').first();
    const options = (await picker.locator('option').allTextContents()).map(text => text.trim());
    await picker.selectOption({index:options.indexOf(name)});
    await page.getByRole('heading', {name:'編輯' + name, exact:true}).waitFor();
    await page.waitForTimeout(500);
  };
  const chairFabrics = async () => main.getByRole('group', {name:'單椅的材質'}).getByRole('button').evaluateAll(list =>
    Object.fromEntries(list.map(node => [node.textContent.trim().slice(0, 4), node.getAttribute('aria-pressed') === 'true'])));
  const shot = async name => { if (shots) await page.screenshot({path:shots + '/' + name + '.png'}); };
  return {main, button, saved, openTools, pickPiece, editor, room, chairFabrics, shot};
}

/* 1. A new floor plan, then undo in a room of the new plan. */
async function planCase(browser, width, height, tag, handmade) {
  const id = 'demo-76-plan-' + (handmade ? 'own' : 'read');
  const spaces = handmade ? [living('p-living', '客廳'), {id:'p-study', name:'書房', room:3, kind:'書房', w:3, d:3, h:2.8, defaults:[3, 3], window:'半窗'}]
    : [{...living('p-start', '客廳'), assumed:true}];
  const s = await session(browser, width, height, {id, name:'#76 換平面圖', draft:{quickDesign:true, spaces, room:0, style:0, activeSpace:0, unlocked:true, seen3D:true}});
  const page = await s.open();
  const {main, button, saved, pickPiece, room, shot} = helpers(page, id);
  const uploadPlan = async (rooms, file) => {
    s.calls.readPlan = {rooms};
    await page.goto(base + '#space?project=' + id);
    await page.getByRole('heading', {name:/有多大？$/}).waitFor();
    await main.getByLabel('平面圖，一間或整戶', {exact:true}).setInputFiles(file);
    await page.waitForTimeout(2500);
    const go = button('幫我設計成我的空間');
    if (await go.count()) { await go.click(); await page.waitForFunction(() => /^#(result|layout-preview)\?/.test(location.hash), null, {timeout:20000}); }
    await page.waitForTimeout(1000);
  };
  try {
    if (!handmade) await uploadPlan([{name:'客廳', len:'5.2', wid:'4.2'}, {name:'書房', len:'3.2', wid:'3.0'}], {name:'plan-1.png', mimeType:'image/png', buffer:planA});
    await room('客廳');
    await pickPiece('單椅');
    await button('位置').click();
    await button('旋轉 90°').click();
    await button('旋轉 90°').click();
    const livingId = (await saved()).spaces.find(space => space.name === '客廳').id;
    await uploadPlan([{name:'餐廳', len:'4.2', wid:'3.6'}, {name:'臥室', len:'3.6', wid:'3.2'}], {name:'plan-2.jpg', mimeType:'image/jpeg', buffer:planB});
    let draft = await saved();
    const names = draft.spaces.filter(space => space.name).map(space => space.name);
    assert.deepEqual(names, handmade ? ['餐廳', '臥室', '客廳', '書房'] : ['餐廳', '臥室'], tag + ' 換圖後的房間（手動建的保留）');
    await room('餐廳');
    const undo = button('復原上一步'), redo = button('重做');
    const before = await saved();
    const dining = draft => draft.spaces.find(space => space.name === '餐廳');
    if (handmade) {
      // The living room is still here: undo in the dining room takes back the living room's own step, as before.
      assert.match(await undo.getAttribute('title'), /^復原：單椅轉到 180°/, tag + ' 手動房間的步驟還在');
      await undo.click();
      draft = await saved();
      assert.ok(Math.abs(draft.edits.rotations.chair - Math.PI / 2) < 1e-6, tag + ' 復原改的是客廳自己的單椅');
      assert.equal(draft.livingRoomId, livingId);
      assert.deepEqual(dining(draft).edits ?? null, dining(before).edits ?? null, tag + ' 餐廳不受影響');
      await shot(tag + '-1-handmade-dining-after-undo');
    } else {
      assert.equal(await undo.isDisabled(), true, tag + ' 餐廳沒有可以復原的步驟');
      assert.equal(await redo.isDisabled(), true, tag + ' 也沒有可以重做的');
      assert.doesNotMatch((await undo.getAttribute('title')) + (await main.locator('.undo-bar').innerText()), /單椅|180|客廳/, tag + ' 提示不提舊房間');
      await shot(tag + '-1-dining-undo');
      // The keyboard shortcut goes through the same undo.
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press('Control+z');
      await page.waitForTimeout(300);
      assert.match(await main.innerText(), /沒有可以復原的。/, tag + ' 快捷鍵也沒有可以復原的');
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press('Control+Shift+z');
      await page.waitForTimeout(300);
      draft = await saved();
      assert.deepEqual(dining(draft).edits ?? null, dining(before).edits ?? null, tag + ' 餐廳的存檔沒變');
      assert.deepEqual(draft.edits ?? null, before.edits ?? null, tag + ' 舊客廳的存檔也沒被動到');
      assert.ok(!draft.spaces.some(space => space.edits && Object.keys(space.edits.rotations ?? {}).length), tag + ' 沒有房間多了旋轉');
      assert.doesNotMatch(await main.innerText(), /已復原：單椅/, tag + ' 沒有復原舊房間的訊息');
    }
    assert.deepEqual(s.calls.posts, [], tag + ' 沒有送出其他請求');
    assert.deepEqual(s.errors, []);
    console.log('PASS', tag, handmade ? '手動房間換圖後，復原照舊改客廳自己的單椅' : '換圖後，餐廳的復原與重做不碰舊客廳的步驟');
  } catch (error) { failed++; console.log('FAIL', tag, handmade ? 'handmade' : 'plan', error.message.split('\n')[0]); await shot(tag + '-1-error').catch(() => {}); }
  await s.context.close();
}

/* 2. A picked chair colourway through a style change on the result page; then the resets. */
async function fabricCase(browser, width, height, tag, quick, path) {
  const id = 'demo-76-fabric-' + path + (quick ? '-quick' : '-legacy');
  const s = await session(browser, width, height, {id, name:'#76 布料', draft:{quickDesign:quick, spaces:twoLiving('f'), room:0, style:0, activeSpace:path === 'first' ? 0 : 1, unlocked:true, seen3D:true}});
  const page = await s.open();
  const {main, button, saved, pickPiece, room, chairFabrics, shot} = helpers(page, id);
  const upstairs = async () => (await saved()).spaces.find(space => space.id === 'f-up');
  const label = tag + (quick ? ' 新版' : ' 舊版') + ' ' + path;
  // A quick home's room opens on the 12/08 D1 board, whose phone layout (NM05_Result) has no style pill: the result
  // page's style change is reached on a desktop only.
  if (quick && width <= 1024 && path !== 'reset') { await s.context.close(); console.log('SKIP', label, '手機畫板沒有風格選單'); return; }
  const chairInEditor = async () => { await room(path === 'first' ? '客廳' : '樓上客廳'); await pickPiece('單椅'); return chairFabrics(); };
  const styleMenu = async () => {
    await main.getByRole('link', {name:'看成品頁（3D 與報價）'}).click();
    await page.waitForFunction(() => location.hash.startsWith('#result?'));
    await page.waitForTimeout(800);
    const menu = main.locator(quick ? '.board-style details.focus-style' : 'details.focus-style');
    await menu.locator(':scope > summary').click();
    return menu;
  };
  try {
    await chairInEditor();
    await main.getByRole('group', {name:'單椅的材質'}).getByRole('button', {name:/^墨綠絨布/}).click();
    if (path === 'first') assert.deepEqual([(await saved()).chairChanged, (await saved()).pickedColourways], [true, ['chair']], label + ' 第一間存下墨綠的選擇');
    else assert.equal((await upstairs()).colourways?.chair, true, label + ' 存下墨綠');
    if (path === 'keep' || path === 'all') {
      await main.getByRole('tab', {name:'物件', exact:true}).click();
      const add = main.locator('.add-menu'); if (!(await add.evaluate(node => node.open))) await add.locator('summary').click();
      await button('＋ 立燈').click();
      await page.waitForTimeout(300);
    }
    if (path === 'reset') {
      // 全部重設 in that room: the chair goes back to the style.
      await button('更多').click();
      await main.getByRole('menuitem', {name:'全部重設'}).click();
      await button('確定全部重設').click();
      await page.waitForTimeout(300);
      assert.equal((await chairFabrics())['磚紅絨布'], true, label + ' 重設後回到風格的磚紅');
      assert.equal((await upstairs()).colourways?.chair ?? null, null, label + ' 重設後不再是選擇（跟著風格）');
      await button('復原上一步').click();
      assert.equal((await upstairs()).colourways?.chair, true, label + ' 復原拿回墨綠的選擇');
      await shot(label.replaceAll(' ', '-') + '-after-undo');
    } else {
      const menu = await styleMenu();
      if (path === 'current') await menu.locator(':scope > div > button[aria-pressed="true"]').first().click();
      else await menu.locator(':scope > div > button:not([aria-pressed="true"])').first().click();
      await page.waitForTimeout(300);
      const confirm = main.getByRole('alertdialog', {name:'換風格'});
      // 'first' has no other edit than the pick: the question still comes, since the pick is an edit too.
      if (path !== 'current') {
        await confirm.waitFor();
        await confirm.getByRole('button', {name:path === 'all' ? '全部換成新風格' : '保留我的修改', exact:true}).click();
        await page.waitForTimeout(300);
      } else assert.equal(await confirm.count(), 0, label + ' 選目前風格不用問');
      await shot(label.replaceAll(' ', '-') + '-result');
      const up = await upstairs(), draft = await saved();
      if (path === 'all') {
        assert.equal(up.colourways ?? null, null, label + ' 全部換成新風格：回到風格');
        assert.equal(up.edits?.added?.length ?? 0, 0);
      } else if (path === 'first') {
        assert.deepEqual([draft.chairChanged, draft.pickedColourways], [true, ['chair']], label + ' 第一間的墨綠還在');
        assert.equal(draft.changedRooms?.$set?.includes?.(0) ?? false, draft.style === 1, label + ' 沒選過的沙發跟著風格');
      } else {
        assert.equal(up.colourways?.chair, true, label + ' 墨綠的選擇還在');
        assert.equal(up.colourways?.sofa, undefined, label + ' 沒選過的沙發跟著風格');
        if (path === 'keep') assert.ok(up.edits.added.length > 0, label + ' 立燈也保留');
      }
      const pressed = await chairInEditor();
      await shot(label.replaceAll(' ', '-') + '-editor');
      const styleChair = draft.style === 2;
      assert.equal(pressed['墨綠絨布'], path === 'all' ? styleChair : true, label + ' 編輯頁選中的布料');
      // The room that never picked follows the style.
      if (path === 'first') assert.equal(colourwaysOf((await saved()).spaces.find(space => space.id === 'f-up'), 'chair', draft), styleChair, label + ' 樓上單椅跟著風格');
      else assert.equal(draft.chairChanged, styleChair, label + ' 樓下單椅跟著風格');
    }
    assert.deepEqual(s.calls.posts, []);
    assert.deepEqual(s.errors, []);
    console.log('PASS', label, {current:'選目前風格保留墨綠', keep:'換風格＋保留我的修改保留墨綠', all:'全部換成新風格回到風格', reset:'全部重設回到風格、復原拿回墨綠',
      first:'第一間只改單椅：換風格會問，保留後墨綠還在'}[path]);
  } catch (error) { failed++; console.log('FAIL', label, error.message.split('\n')[0]); await shot(label.replaceAll(' ', '-') + '-error').catch(() => {}); }
  await s.context.close();
}

const colourwaysOf = (space, key, draft) => space.colourways?.[key] ?? (key === 'chair' ? draft.style === 2 : draft.style === 1);

/* 2b. A home saved before picks were marked: both colourways of the second living room on it, an undo step without them. */
async function oldDraftCase(browser, width, height, tag) {
  const id = 'demo-76-old-picks';
  const edits = rotations => ({positions:{}, rotations, removed:[], variants:{}, materials:{}, added:[], own:[], nextId:1, style:null, locked:[], hidden:[], sizes:{}, curatedItems:[]});
  const [down, up] = twoLiving('o');
  const step = {space:1, spaceId:'o-up', label:'單椅轉到 90°', source:'user', at:Date.now() - 60000,
    before:{edits:edits({}), sofa:true, chair:true}, after:{edits:edits({chair:Math.PI / 2}), sofa:true, chair:true}};
  const s = await session(browser, width, height, {id, name:'#76 舊的選擇', draft:{quickDesign:true, designStyles:[{index:1, weight:100}], designStylesMode:'lead',
    spaces:[down, {...up, colourways:{sofa:true, chair:true}, edits:edits({chair:Math.PI / 2})}], room:0, style:1, activeSpace:1, unlocked:true, seen3D:true,
    changedRooms:{$set:[0]}, chairChanged:false, history:[step], future:[]}});
  const page = await s.open();
  const {button, saved, room, pickPiece, chairFabrics, shot} = helpers(page, id);
  try {
    await room('樓上客廳');
    await button('復原上一步').click();
    await page.waitForTimeout(300);
    const draft = await saved();
    const upNow = draft.spaces.find(space => space.id === 'o-up');
    assert.equal(Object.keys(upNow.edits.rotations).length, 0, tag + ' 復原了舊的一步');
    // Style 1 has the grey sofa (sofa:true) and the red chair: only the 墨綠 chair, off the style, was the homeowner's.
    assert.deepEqual(upNow.colourways, {chair:true}, tag + ' 只有不是風格本色的單椅算選擇，沙發跟著風格');
    assert.deepEqual(draft.pickedColourways, [], tag + ' 第一間跟著風格（沒有選擇）');
    await pickPiece('單椅');
    assert.equal((await chairFabrics())['墨綠絨布'], true);
    await shot(tag + '-2b-old-draft-after-undo');
    assert.deepEqual(s.errors, []);
    console.log('PASS', tag, '舊稿：開啟與復原舊的一步時，只有不是風格本色的布料算選擇');
  } catch (error) { failed++; console.log('FAIL', tag, 'old draft', error.message.split('\n')[0]); await shot(tag + '-2b-error').catch(() => {}); }
  await s.context.close();
}

/* 3. A trial product upstairs in an older 好一點 home. */
async function tierCase(browser, width, height, tag) {
  const id = 'demo-76-tier';
  const spaces = twoLiving('t').map(({id, ...space}) => space);   // older rooms have no ids
  const s = await session(browser, width, height, {id, name:'#76 舊稿', draft:{spaces, room:0, style:0, activeSpace:0, unlocked:true, seen3D:true, materialTier:'plus'}});
  const page = await s.open();
  const {main, button, saved, pickPiece, room, shot} = helpers(page, id);
  const editorQuote = () => main.locator('.quote-fold .stage-quote strong').first().textContent();
  const resultQuote = async () => {
    await main.getByRole('link', {name:'看成品頁（3D 與報價）'}).click();
    await page.waitForFunction(() => location.hash.startsWith('#result?'));
    await page.waitForTimeout(1000);
    const title = (await main.locator('h1').first().textContent()).trim();
    const opener = main.getByText('報價與重點', {exact:true}).first();
    if (await opener.isVisible().catch(() => false)) { await opener.click(); await page.waitForTimeout(300); }
    return title.split('・')[0] + ' ' + (await main.innerText()).replace(/\s+/g, ' ').match(/\d+(?:\.\d+)?[–-]\d+(?:\.\d+)? ?萬/)?.[0];
  };
  const down = async () => { await room('客廳'); const editor = await editorQuote(); return {editor, result:await resultQuote()}; };
  try {
    const before = await down();
    await room('樓上客廳');
    const upBefore = await editorQuote();
    await pickPiece('單椅');
    const swap = button('換一件');
    if (await swap.isVisible().catch(() => false)) await swap.click();
    const product = main.locator('.catalog-product:enabled').first();
    await product.waitFor();
    await product.click();
    await page.waitForTimeout(500);
    assert.equal(await product.getAttribute('aria-pressed'), 'true');
    const upAfter = await editorQuote();
    assert.notEqual(upAfter, upBefore, tag + ' 樓上的報價換成商品價');
    let draft = await saved();
    assert.equal(draft.materialTier, 'plus', tag + ' 整份草稿的好一點不被改掉');
    assert.equal(draft.spaces[1].edits.curatedItems.length, 1);
    assert.equal(draft.edits?.curatedItems?.length ?? 0, 0, tag + ' 樓下沒有商品');
    await shot(tag + '-3-up-product');
    const after = await down();
    await shot(tag + '-3-down-result-after-swap');
    assert.deepEqual(after, before, tag + ' 換商品後樓下的報價（編輯頁與成品頁）不變');
    await room('樓上客廳');
    await button('復原上一步').click();
    await page.waitForTimeout(300);
    assert.equal(await editorQuote(), upBefore, tag + ' 復原後樓上回到原本的報價');
    draft = await saved();
    assert.equal(draft.materialTier, 'plus');
    assert.deepEqual(await down(), before, tag + ' 復原後樓下的報價不變');
    assert.deepEqual(s.calls.posts, []);
    assert.deepEqual(s.errors, []);
    console.log('PASS', tag, '舊稿好一點：只換樓上單椅，樓下報價在換商品與復原後都是', before.editor);
  } catch (error) { failed++; console.log('FAIL', tag, 'tier', error.message.split('\n')[0]); await shot(tag + '-3-error').catch(() => {}); }
  await s.context.close();
}

/* 4. A new tab after editing the upstairs room. */
async function resumeCase(browser, width, height, tag, quick) {
  const id = 'demo-76-resume' + (quick ? '-quick' : '-legacy');
  const s = await session(browser, width, height, {id, name:'#76 續開', draft:{quickDesign:quick, spaces:twoLiving('r'), room:0, style:0, activeSpace:0, unlocked:true, seen3D:true}});
  const label = tag + (quick ? ' 新版' : ' 舊版');
  const a = await s.open();
  const A = helpers(a, id);
  const roomOf = page => page.locator('main select[aria-label="換房間"]').first().evaluate(node => node.selectedOptions[0].textContent.trim());
  try {
    await A.editor();
    assert.equal(await roomOf(a), '客廳', label + ' 第一次打開在第一間');
    // Tab Z is open on 我的家 before the edit: it read this home in the background but has never been in it.
    const z = await s.open();
    await z.goto(base + '#homes');
    await z.locator('a.home-project-link[href*="project=' + id + '"]').first().waitFor();
    await a.bringToFront();   // the homeowner edits in the tab in front
    await A.room('樓上客廳');
    await A.pickPiece('單椅');
    await A.main.getByRole('group', {name:'單椅的材質'}).getByRole('button', {name:/^墨綠絨布/}).click();
    // Tab B: 我的家 → this home. The upstairs card says it was edited last.
    const b = await s.open();
    await b.goto(base + '#homes');
    await b.locator('a.home-project-link[href*="project=' + id + '"]').first().click();
    await b.locator('main .home-room-card').first().waitFor();
    const cards = await b.locator('main .home-room-card').evaluateAll(list => list.map(node => [node.querySelector('b').textContent, Boolean(node.querySelector('.home-room-last'))]));
    assert.deepEqual(cards, [['客廳', false], ['樓上客廳', true]], label + ' 作品頁標出上次編輯的房間');
    assert.equal(await b.locator('main .home-room-card .home-room-last').first().textContent(), '上次編輯');
    await z.waitForTimeout(800);
    await z.locator('a.home-project-link[href*="project=' + id + '"]').first().click();
    await z.locator('main .home-room-card').first().waitFor();
    await z.goto(base + '#edit?project=' + id + '&tools=all');
    await z.getByRole('heading', {name:'編輯樓上客廳', exact:true}).waitFor();
    if (shots) await b.screenshot({path:shots + '/' + label.replaceAll(' ', '-') + '-4-home-page.png'});
    // Tab C: the editor of this home, no room picked.
    const c = await s.open();
    await c.goto(base + '#edit?project=' + id + '&tools=all');
    await c.getByRole('heading', {name:'編輯樓上客廳', exact:true}).waitFor();
    if (shots) await c.screenshot({path:shots + '/' + label.replaceAll(' ', '-') + '-4-new-tab-editor.png'});
    assert.equal((await A.saved()).lastEditedSpaceId, 'r-up', label + ' 存檔記下最後編輯的房間 id');
    // Looking at another room is not an edit: tab A goes downstairs, a newer tab still opens upstairs.
    await a.bringToFront();
    await A.room('客廳');
    const d = await s.open();
    await d.goto(base + '#edit?project=' + id + '&tools=all');
    await d.getByRole('heading', {name:'編輯樓上客廳', exact:true}).waitFor();
    // An edit downstairs in tab A: tab C, already open on the upstairs room, keeps it; a new tab now opens downstairs.
    await a.bringToFront();
    await A.pickPiece('單椅');
    await A.button('位置').click();
    await A.button('旋轉 90°').click();
    assert.equal((await A.saved()).lastEditedSpaceId, 'r-down');
    await c.bringToFront();
    await c.waitForTimeout(800);
    assert.equal(await roomOf(c), '樓上客廳', label + ' 已開著的分頁維持自己的房間');
    await c.reload();
    await c.getByRole('heading', {name:/^編輯/}).waitFor();
    assert.equal(await roomOf(c), '樓上客廳', label + ' 已開著的分頁（重新整理後也是）維持自己的房間');
    const e = await s.open();
    await e.goto(base + '#edit?project=' + id + '&tools=all');
    await e.getByRole('heading', {name:'編輯客廳', exact:true}).waitFor();
    assert.equal(await roomOf(a), '客廳', label + ' 原分頁維持自己的房間');
    assert.deepEqual(s.calls.posts, []);
    // Known and older than #76 (0f18e01 too): with several tabs open, WebKit sometimes refuses the editor's 3D cover
    // capture (scene-cover.js reads its canvas blob). The cover is optional; nothing else may go wrong.
    assert.deepEqual(s.errors.filter(message => !/due to access control checks\.$/.test(message)), []);
    console.log('PASS', label, '新分頁回到最後編輯的房間、作品頁標出，已開著的分頁維持自己的房間');
  } catch (error) { failed++; console.log('FAIL', label, 'resume', error.message.split('\n').slice(0, 12).join(' | ')); for (const p of s.context.pages()) await p.screenshot({path:(shots ?? '/tmp') + '/' + label.replaceAll(' ', '-') + '-4-error-' + s.context.pages().indexOf(p) + '.png'}).catch(() => {}); }
  await s.context.close();
}

for (const [type, width, height] of engines) {
  const browser = await type.launch();
  const tag = type.name() + '-' + width;
  if (want('1')) { await planCase(browser, width, height, tag, false); await planCase(browser, width, height, tag, true); }
  if (want('2')) {
    for (const quick of [true, false]) for (const path of ['current', 'keep']) await fabricCase(browser, width, height, tag, quick, path);
    await fabricCase(browser, width, height, tag, true, 'all');
    await fabricCase(browser, width, height, tag, false, 'reset');
    for (const quick of [true, false]) await fabricCase(browser, width, height, tag, quick, 'first');
    await oldDraftCase(browser, width, height, tag);
  }
  if (want('3')) await tierCase(browser, width, height, tag);
  if (want('4')) for (const quick of [true, false]) await resumeCase(browser, width, height, tag, quick);
  await browser.close();
}
console.log(failed ? failed + ' failed' : 'all passed');
process.exit(failed ? 1 : 0);
