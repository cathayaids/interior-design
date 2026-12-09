// G3 「我的家」 and G4 一個家 (12/05 boards NU3／NU4, NMU3／NMU4), and deleting a home from its card.
// Synthetic homes only: they are written into a fresh browser profile's store. Nothing is sent anywhere.
//   node prototype/wireframe/homes-account.e2e.mjs http://127.0.0.1:5173/ [desktop|phone|both]
import { strict as assert } from 'node:assert';
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://127.0.0.1:5173/';
const which = process.argv[3] ?? 'both';
const H = 3600000, D = 24 * H;
const PENDING_PREFIX = 'interior-design.pending.v3:';
const THUMB_PREFIX = 'interior-design.thumb.v1:';

function room(id, name, kind, roomIndex, extra = {}) {
  return {id, name, kind, room:roomIndex, defaults:[4.2, 3.6], w:'', d:'', h:'', window:'', source:'manual', file:'', ...extra};
}
function homes(now) {
  const snap = {edits:{v:1, positions:{}, rotations:{}, removed:[], variants:{}, materials:{}, added:[], own:[], nextId:1, style:null, locked:[], hidden:[], sizes:{}, curatedItems:[]}, sofa:false, chair:false, tier:'base'};
  const step = (spaceId, space, label, source, at) => ({space, spaceId, before:snap, after:snap, label, source, at});
  const record = (id, number, name, draft, activeAt) => ({id, name, number, page:'result', rev:1, gen:'gen-' + id, activeAt, at:activeAt,
    draft:{style:0, seen3D:true, sceneMode:'orbit', daylight:'noon', editedAt:activeAt, ...draft}});
  return [
    record('e2e-home-a', 901, '新家', {unlocked:true, activeSpace:0,
      spaces:[room('ra-living', '客廳', '客廳', 0, {photos:[{mediaId:'e2e-photo-a', name:'客廳.jpg'}]}), room('ra-bed', '主臥', '臥室', 4)],
      history:[step('ra-living', 0, '套用風水建議：玄關加屏風櫃', 'user', now - 11 * D), step('ra-living', 0, '沙發已移動', 'user', now - D),
        step('ra-bed', 1, '床轉 90 度', 'user', now - 5 * H), step('ra-living', 0, '單椅換成墨綠絨布', 'ai', now - 2 * H)]}, now - 2 * H),
    record('e2e-home-b', 902, '爸媽家', {spaces:[room('rb-kitchen', '廚房', '廚房', 2)], style:1, history:[]}, now - 3 * D),
    record('e2e-home-c', 903, '工作室', {spaces:[room('rc-study', '辦公室', '書房', 6)], seen3D:false, history:[], editedAt:null}, now - 60000),
  ];
}
async function seed(page) {
  await page.goto(base + '#entry');
  await page.evaluate(() => window.draftStore.idle());
  const now = await page.evaluate(() => Date.now());
  await page.evaluate(({rows, thumb}) => new Promise((done, fail) => {
    const open = indexedDB.open('interior-design.drafts');
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const t = open.result.transaction(['projects', 'media'], 'readwrite');
      for (const row of rows) t.objectStore('projects').put(row);
      t.objectStore('media').put({id:'e2e-photo-a', at:Date.now(), mime:'image/jpeg', name:'客廳.jpg', blob:new Blob([new Uint8Array([255, 216, 255])], {type:'image/jpeg'})});
      t.oncomplete = () => { open.result.close(); localStorage.setItem(thumb, 'data:image/jpeg;base64,/9j/'); done(); };
      t.onerror = () => fail(t.error);
    };
  }), {rows:homes(now), thumb:THUMB_PREFIX + 'e2e-home-a'});
}
const stored = page => page.evaluate(() => new Promise((done, fail) => {
  const open = indexedDB.open('interior-design.drafts');
  open.onerror = () => fail(open.error);
  open.onsuccess = () => {
    const t = open.result.transaction(['projects', 'media', 'meta'], 'readonly');
    const projects = t.objectStore('projects').getAll(), media = t.objectStore('media').getAllKeys(), meta = t.objectStore('meta').getAllKeys();
    t.oncomplete = () => { open.result.close(); done({projects:projects.result, media:media.result, meta:meta.result}); };
  };
}));

async function run(mode) {
  const phone = mode === 'phone';
  const browser = await chromium.launch();
  const context = await browser.newContext({viewport:phone ? {width:390, height:844} : {width:1440, height:900}, hasTouch:phone, reducedMotion:'reduce'});
  await context.route('**/api/**', route => route.fulfill({json:{}}));
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const main = page.locator('main');
  const step = async (name, fn) => { await fn(); console.log('ok', mode, name); };
  try {
    await step('G3 空白：沒有家時說怎麼開始，主要動作是新的家', async () => {
      await page.goto(base + '#homes');
      await main.getByRole('heading', {name:'我的家', level:1}).waitFor();
      await main.getByRole('heading', {name:'還沒有自己的家'}).waitFor();
      assert.equal(await main.locator('.home-filters').count(), 0);
      assert.equal(await main.getByRole('link', {name:'新的家'}).getAttribute('href'), '#entry');
      // NU3/NMU3: the logo is the way home (the menu's brand on a computer, the logo before the title on a phone).
      const home = page.getByRole('link', {name:phone ? '回首頁' : '空間設計・回首頁', exact:true});
      assert.equal(await home.count(), 1, '一眼可見的回首頁 logo');
      assert.ok(await home.isVisible());
      assert.equal(await home.getAttribute('href'), '#entry');
    });

    await seed(page);
    await step('G3 列表：三個家，名字、狀態、空間與時間、成員與「⋯」', async () => {
      await page.goto(base + '#homes');
      await page.reload();
      await main.locator('.recent-homes .home-project').nth(2).waitFor();
      const cards = await main.locator('.recent-homes .home-project').evaluateAll(list => list.map(card => ({
        name:card.querySelector('.home-project-link').textContent, status:card.querySelector('.pill').textContent,
        meta:card.querySelector('.home-project-time').textContent, people:card.querySelector('.home-people').getAttribute('aria-label'),
        menu:Boolean(card.querySelector('.home-card-menu summary')?.offsetParent), link:card.querySelector('.home-project-link').getAttribute('href')})));
      assert.deepEqual(cards.map(card => card.name), ['工作室', '新家', '爸媽家'], '最近用過的在前');
      assert.deepEqual(cards.map(card => card.status), ['免費預覽', '編輯中', '免費預覽']);
      assert.deepEqual(cards.map(card => card.meta), ['辦公室・剛建立', '客廳、主臥・2 小時前改過', '廚房・3 天前改過']);
      assert.ok(cards.every(card => card.menu && card.people === '成員：你'));
      assert.equal(cards[1].link, '#home?project=e2e-home-a', '卡片進到這個家（G4）');
      assert.equal(await main.locator('.home-filters').count(), 0, 'NU3 沒有狀態篩選');
      const nav = phone ? page.getByRole('navigation', {name:'我的家分頁'}) : page.getByRole('complementary', {name:'我的家選單'});
      for (const name of ['我的家', '家人與共用', '方案與帳單', '設定']) assert.ok(await nav.getByRole('link', {name, exact:true}).isVisible(), name);
      assert.equal(await nav.getByRole('link', {name:'我的家', exact:true}).getAttribute('aria-current'), 'page');
      assert.ok(await page.getByRole('link', {name:phone ? '回首頁' : '空間設計・回首頁', exact:true}).isVisible());
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    });

    await step('收藏照原來的路進得去：帳號選單（NU3 沒有「⋯」）', async () => {
      assert.equal(await main.getByLabel('更多操作', {exact:true}).count(), 0);
      await page.goto(base + '#homes?section=favorites');
      await main.getByRole('heading', {name:'還沒有收藏'}).waitFor();
      await page.goto(base + '#browse');
      await page.getByRole('button', {name:'我的帳號選單'}).first().click();
      await page.getByRole('menuitem', {name:'收藏'}).click();
      await main.getByRole('heading', {name:'還沒有收藏'}).waitFor();
      await page.getByRole('button', {name:'我的帳號選單'}).first().click().catch(() => {});
      await page.goto(base + '#browse');
      await page.getByRole('button', {name:'我的帳號選單'}).first().click();
      await page.getByRole('menuitem', {name:'我的家'}).click();
      await main.getByRole('heading', {name:'我的家', level:1}).waitFor();
    });

    await step('G7 設定照 NU7：沒有作品選單和通知範例，資料與隱私有下載與匯入', async () => {
      await page.goto(base + '#settings?project=e2e-home-a');
      await main.getByRole('heading', {name:'設定',exact:true}).waitFor();
      assert.equal(await main.getByRole('combobox', {name:'選擇作品',exact:true}).count(), 0);
      assert.equal(await main.getByRole('link', {name:'看通知範例',exact:true}).count(), 0);
      const rows = await main.locator('.account-privacy .account-section-row strong').allTextContents();
      assert.deepEqual(rows, ['下載我的資料', '匯入草稿檔', '刪除帳號']);
      await page.goto(base + '#homes');
      await main.getByRole('heading',{name:'我的家',exact:true}).waitFor();
    });

    await step('G4 一個家：空間、這個空間的版本、邀請家人（如實說還不能）、連結設計團隊', async () => {
      await main.getByRole('link', {name:'新家', exact:true}).click();
      await main.getByRole('heading', {name:'新家', level:1}).waitFor();
      assert.equal(new URL(page.url()).hash, '#home?project=e2e-home-a');
      assert.deepEqual(await main.locator('.home-room-card b').allTextContents(), ['客廳', '主臥']);
      assert.match(await main.locator('.home-room-card').first().textContent(), /客廳.*萬/);
      await main.getByRole('heading', {name:'客廳的版本'}).waitFor();
      const rows = await main.locator('.home-version').evaluateAll(list => list.map(row => row.querySelector('.home-version-n').textContent + ' '
        + row.querySelector('.home-version-text > span').textContent + (row.classList.contains('current') ? ' 目前' : '')));
      assert.deepEqual(rows, ['v4 單椅換成墨綠絨布 目前', 'v3 沙發已移動', 'v2 套用風水建議：玄關加屏風櫃', 'v1 第一版（靜謐橡木）'],
        '只列客廳自己的步驟，主臥的不在');
      const visible = main.locator(phone ? '.home-phone-actions' : '.home-top');
      await visible.getByRole('link', {name:'連結設計團隊'}).click();
      await page.waitForURL(url => url.hash === '#team-connect?project=e2e-home-a&from=home');
      await page.getByRole('link', {name:phone ? '返回' : '‹ 新家', exact:true}).click();
      await page.waitForURL(url => url.hash === '#home?project=e2e-home-a');
      await visible.getByRole('link', {name:'邀請家人'}).click();
      await page.waitForURL(url => url.hash === '#members?project=e2e-home-a');
      // NMU5: the phone titles it 「新家的成員」 and opens with a 44px 「‹」 back to 我的家; the desktop keeps 家人與共用.
      await main.getByRole('heading', {name:phone ? '新家的成員' : '家人與共用', level:1}).waitFor();
      const back = main.locator('.account-phone-back');
      assert.equal(await back.isVisible(), phone, '‹ only on the phone');
      assert.equal(await main.getByRole('group', {name:'邀請的權限'}).isVisible(), !phone, 'the phone has no role switch, as on the board');
      if (phone) {
        const size = await back.boundingBox();
        assert.deepEqual([Math.round(size.width), Math.round(size.height)], [44, 44], '‹ is a 44px target');
        assert.equal(await back.getAttribute('href'), '#homes');
        assert.equal(await back.getAttribute('aria-label'), '回我的家');
        const invite = await main.locator('.account-invite .account-copy').boundingBox();
        const tabbar = await page.getByRole('navigation', {name:'我的家分頁'}).boundingBox();
        assert.ok(tabbar.y - (invite.y + invite.height) <= 32, 'the invite sits at the foot of the card: ' + (tabbar.y - invite.y - invite.height));
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      await main.getByRole('button', {name:'用 LINE 傳邀請'}).click();
      await main.getByText('即將開放：試玩版還不能邀請家人，不會傳出任何訊息。').waitFor();
      if (phone) {
        await main.locator('.account-phone-back').click();
        await page.waitForURL(url => url.hash === '#homes');
      }
      await page.goto(base + '#home?project=e2e-home-a');
      await main.getByRole('heading', {name:'新家', level:1}).waitFor();
      // NU4: the menu's logo goes home; NMU4: the round 「‹」 goes back to 我的家.
      if (phone) assert.equal(await main.locator('.home-back').getAttribute('href'), '#homes');
      else assert.ok(await page.getByRole('link', {name:'空間設計・回首頁', exact:true}).isVisible());
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      await main.locator('.home-room-add').click();
      await main.getByRole('heading', {name:'加一個空間'}).waitFor();
      await main.getByRole('button', {name:'取消'}).click();
      assert.equal(await main.getByRole('heading', {name:'加一個空間'}).count(), 0);
    });

    await step('G4 回到這版：會一起復原其他空間時先問，取消不變；確定後可在編輯頁重做', async () => {
      await main.getByRole('button', {name:'回到 v2：套用風水建議：玄關加屏風櫃'}).click();
      const ask = main.getByRole('alertdialog', {name:'回到舊版'});
      await ask.getByText(/其他空間的 1 個修改（例如「床轉 90 度」）/).waitFor();
      await ask.getByRole('button', {name:'取消'}).click();
      await page.evaluate(() => window.draftStore.idle());
      assert.equal((await page.evaluate(() => window.draftStore.read('e2e-home-a'))).draft.history.length, 4, '取消不改');
      await main.getByRole('button', {name:'回到 v3：沙發已移動'}).click();
      await main.getByRole('alertdialog', {name:'回到舊版'}).getByRole('button', {name:'一起回到這版'}).click();
      await main.getByText(/^已跳回第 2 步：沙發已移動。$/).waitFor();
      await page.evaluate(() => window.draftStore.idle());
      const saved = (await page.evaluate(() => window.draftStore.read('e2e-home-a'))).draft;
      assert.deepEqual([saved.history.length, saved.future.length], [2, 2], '之後的兩步留在重做');
      assert.equal(await main.locator('.home-version.current .home-version-text > span').textContent(), '沙發已移動');
    });

    await step('G4 空間卡打開那個空間上次的地方', async () => {
      await main.locator('.home-room-card', {hasText:'主臥'}).click();
      await page.waitForFunction(() => location.hash.startsWith('#result?project=e2e-home-a'));
      await page.goto(base + '#home?project=e2e-home-a');
      await main.getByRole('heading', {name:'主臥的版本'}).waitFor();
    });

    // A second tab shows the home that is about to be deleted.
    const other = await context.newPage();
    other.setDefaultTimeout(10000);
    await other.goto(base + '#home?project=e2e-home-a');
    await other.locator('main').getByRole('heading', {name:'新家', level:1}).waitFor();

    await step('刪除空間：先問（名字與影響），取消不刪', async () => {
      await page.goto(base + '#homes');
      const card = main.locator('.home-project', {hasText:'新家'});
      await card.getByRole('button', {name:'「新家」的更多操作'}).or(card.locator('summary')).first().click();
      await card.getByRole('button', {name:'刪除空間'}).click();
      const dialog = page.getByRole('dialog', {name:'刪除「新家」？'});
      await dialog.waitFor();
      assert.match(await dialog.textContent(), /2 個空間（客廳、主臥）、4 次修改紀錄、1 張照片或平面圖、3D 畫面和報價會從這台裝置刪除，不能復原。/);
      assert.match(await dialog.textContent(), /解鎖（示意，沒有實際付款）也會一起刪除/);
      assert.equal(await page.evaluate(() => document.activeElement?.textContent), '取消', '焦點先在取消');
      await dialog.getByRole('button', {name:'取消'}).click();
      await dialog.waitFor({state:'detached'});
      assert.equal(await main.locator('.recent-homes .home-project').count(), 3);
      await page.keyboard.press('Escape');
      assert.equal((await stored(page)).projects.some(row => row.id === 'e2e-home-a'), true);
    });

    await step('刪除空間：只刪選中的家，數量與照片／封面跟著更新，另一頁也不見', async () => {
      const card = main.locator('.home-project', {hasText:'新家'});
      await card.locator('summary').click();
      await card.getByRole('button', {name:'刪除空間'}).click();
      await page.getByRole('dialog', {name:'刪除「新家」？'}).getByRole('button', {name:'刪除', exact:true}).click();
      await main.getByRole('status').filter({hasText:'已刪除「新家」。'}).waitFor();
      assert.deepEqual((await main.locator('.home-project-link').allTextContents()).sort(), ['工作室', '爸媽家']);
      await page.evaluate(() => window.draftStore.idle());
      const after = await stored(page);
      assert.deepEqual(after.projects.map(row => row.id).sort(), ['e2e-home-b', 'e2e-home-c']);
      assert.equal(after.media.includes('e2e-photo-a'), false, '只有它用的照片一起刪');
      assert.ok(after.meta.includes('removed|e2e-home-a'));
      assert.equal(await page.evaluate(key => localStorage.getItem(key), THUMB_PREFIX + 'e2e-home-a'), null, '封面跟著它的家走');
      await other.locator('main').getByRole('heading', {name:'找不到這個草稿'}).waitFor();
    });

    await step('重整與舊的待存修改都不會讓它回來', async () => {
      // A change of the deleted home still waiting in a pending record (written by a tab that had not heard yet).
      await page.evaluate(([key, op]) => localStorage.setItem(key + op.opId, JSON.stringify(op)), [PENDING_PREFIX,
        {opId:'e2e-late', tab:'gone-tab', at:Date.now(), projectId:'e2e-home-a', gen:'gen-e2e-home-a', parent:null, baseRev:1, name:'新家', number:901, page:'result', draft:{spaces:[]}}]);
      await page.reload();
      await main.locator('.recent-homes .home-project').nth(1).waitFor();
      await page.evaluate(() => window.draftStore.idle());
      assert.deepEqual((await main.locator('.home-project-link').allTextContents()).sort(), ['工作室', '爸媽家']);
      assert.equal((await stored(page)).projects.some(row => row.id.startsWith('e2e-home-a')), false);
      await other.goto(base + '#homes');
      await other.locator('main .recent-homes .home-project').nth(1).waitFor();
      assert.deepEqual((await other.locator('main .home-project-link').allTextContents()).sort(), ['工作室', '爸媽家']);
    });

    await step('刪到一個都不剩：回到空白', async () => {
      for (const name of ['工作室', '爸媽家']) {
        const card = main.locator('.home-project', {hasText:name});
        await card.locator('summary').click();
        await card.getByRole('button', {name:'刪除空間'}).click();
        await page.getByRole('dialog', {name:'刪除「' + name + '」？'}).getByRole('button', {name:'刪除', exact:true}).click();
        await main.getByRole('status').filter({hasText:'已刪除「' + name + '」。'}).waitFor();
      }
      await main.getByRole('heading', {name:'還沒有自己的家'}).waitFor();
      assert.equal(await main.locator('.home-filters').count(), 0);
    });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
for (const mode of which === 'both' ? ['desktop', 'phone'] : [which]) await run(mode);
console.log('homes-account e2e passed');
