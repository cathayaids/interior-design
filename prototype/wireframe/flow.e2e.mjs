// End-to-end walk of the idea-first design flow:
//   free   入口 → 你的想像／收斂風格 → 你家的空間 → 生成 3D → 成品與初步報價
//   paid   方案與價格 → 模擬升級 → 編輯你的家 → 施工圖 → 團隊交接 → LINE 通知
//   add-ons entered from 這個家; dashboard (我的家) & free tool (免費小工具) also verified.
import { strict as assert } from 'node:assert';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { listFurniture } from '../../api/curate-space.js';
import { createDemoCatalog } from '../../catalog/demo-catalog.mjs';
import { planResponseFromAnalysis } from '../fast-route/lib/plan.js';
import { generativeInput } from '../fast-route/lib/generative-design.js';
import { pieceRotation } from '../fast-route/lib/furniture-catalog.js';
import { houseAAnalysis } from '../fast-route/test/fixtures/plan/house-a.mjs';
import { wholeHomeFromBrief } from '../fast-route/lib/whole-home-brief.js';

const base = process.argv[2] ?? 'http://127.0.0.1:5173/';
// Without a shard argument, local callers run the original suite in order.
const shard = process.argv[3] ?? 'all';
const shards = ['all', 'overflow', 'desktop-journey', 'phone-journey', 'desktop-scenarios', 'phone-scenarios'];
assert.ok(shards.includes(shard), 'Unknown wireframe shard: ' + shard);
const shots = process.env.WIREFRAME_SCREENSHOTS;
const catalogDir = await mkdtemp(join(tmpdir(), 'interior-design-e2e-catalog-'));
const catalogPath = join(catalogDir, 'asset-catalog.sqlite');
createDemoCatalog(catalogPath);
const browser = await chromium.launch();
const failures = [];
// #161 (user 12/09): no page may load a generated style picture (imagery/styles/*, imagery/case-*), in any context a
// step opens, not only its main one.
const guardStylePictures = target => target.on('request', request => {
  if (/\/imagery\/(styles\/|case-)/.test(request.url())) failures.push('generated style picture: ' + request.url());
});
const [newContext, newPage] = [browser.newContext.bind(browser), browser.newPage.bind(browser)];
browser.newContext = async options => { const context = await newContext(options); guardStylePictures(context); return context; };
browser.newPage = async options => { const page = await newPage(options); guardStylePictures(page); return page; };

for (const viewport of [{width:1440,height:900}, {width:390,height:844}]) {
  const {width} = viewport;
  const mobile = width < 600;
  const device = mobile ? 'phone' : 'desktop';
  if (shard !== 'all' && !shard.startsWith(device + '-')) continue;
  let group = 'journey';
  const context = await browser.newContext({viewport, hasTouch:mobile, reducedMotion:'reduce'});
  context.setDefaultTimeout(8000);
  const page = await context.newPage();
  const touch = mobile ? await context.newCDPSession(page) : null;
  // Playwright 1.49 drops touch emulation after a full-page screenshot of a page taller than the viewport
  // (pointer:coarse turns false, maxTouchPoints 0), which hides the phone joystick. Turn it back on after each one.
  const fullShot = async path => {
    await page.screenshot({path, fullPage:true});
    if (touch) await touch.send('Emulation.setTouchEmulationEnabled', {enabled:true, maxTouchPoints:1});
  };
  const drag = async (x, y, dx, dy) => {
    if (touch) {
      await touch.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x,y}]});
      for (const part of [.5,1]) {
        await touch.send('Input.dispatchTouchEvent', {type:'touchMove',touchPoints:[{x:x + dx * part,y:y + dy * part}]});
      }
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await touch.send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
      await page.waitForTimeout(40);
    } else {
      await page.mouse.move(x,y);
      await page.mouse.down();
      await page.mouse.move(x + dx,y + dy,{steps:5});
      await page.mouse.up();
    }
  };
  const pinch = async (box, spread = 54) => {
    if (!touch) return;
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await touch.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[
      {x:x - 24,y,id:1}, {x:x + 24,y,id:2},
    ]});
    await touch.send('Input.dispatchTouchEvent', {type:'touchMove',touchPoints:[
      {x:x - spread,y,id:1}, {x:x + spread,y,id:2},
    ]});
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await touch.send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
    await page.waitForTimeout(40);   // let both pointer-up handlers release the pinch state before the next gesture
  };
  const errors = [];
  // The design service's own 503 that a step sends on purpose (#108: only that answer counts as a known failure); the
  // browser logs each as a failed resource. Exactly that many such lines are set aside, nothing else.
  let expectedServiceFailures = 0;
  // The one design request a step rejects on purpose as an input error (400): while a step holds it open, the browser's
  // failed-resource line for that very request (same URL as the stand-in answered) is set aside once; the step checks
  // that it was used exactly once and closes it. Any other 400, and any 400 while it is closed, still fails the run.
  let inputRejection = null;
  // A page that is going away (reload, page.goto) makes three.js give up textures it was still loading, and GLTFLoader
  // reports each as an error. Only that message, and only once the page has fired pagehide, is set aside as teardown;
  // every other error, and any error from a live or new page, still fails the run.
  const teardown = [];
  await page.addInitScript(() => {
    let leaving = false;
    addEventListener('pagehide', () => { leaving = true; });
    const report = console.error.bind(console);
    console.error = (...args) => {
      if (leaving && typeof args[0] === 'string' && args[0].startsWith("THREE.GLTFLoader: Couldn't load texture")) console.warn('[teardown] ' + args.join(' '));
      else report(...args);
    };
  });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && expectedServiceFailures > 0 && message.text().includes('the server responded with a status of 503')) expectedServiceFailures--;
    else if (message.type() === 'error' && inputRejection?.url && inputRejection.used === 0 && message.location().url === inputRejection.url
      && message.text().includes('the server responded with a status of 400')) inputRejection.used++;
    else if (message.type() === 'error') errors.push(message.text());
    else if (message.type() === 'warning' && message.text().startsWith('[teardown] ')) teardown.push(message.text().slice(11));
  });

  const main = page.locator('main');
  const title = (name, timeout = 5000) => main.getByRole('heading', {level:1, name, exact:typeof name === 'string'}).waitFor({timeout});
  const link = name => main.getByRole('link', {name, exact:typeof name === 'string'});
  const button = name => main.getByRole('button', {name, exact:typeof name === 'string'});
  // #78: 我的家, 收藏, 逛範例 and 說明 are in the account menu at the top right of every page.
  const accountGo = async name => {
    await main.locator('.account-menu-btn:visible').first().click();
    await main.getByRole('menuitem', {name, exact:true}).click();
  };
  const sendEdit = () => main.locator('.edit-form').getByRole('button', {name:'送出', exact:true}).click();
  const viewMode = name => main.getByRole('group', {name:'房間檢視'}).getByRole('button', {name, exact:true});
  const route = async () => new URL(page.url()).hash.slice(1).split('?')[0];
  const firstScreen = async name => {
    if (!mobile) return;
    const rect = await link(name).boundingBox();
    assert.ok(rect && rect.y >= 0 && rect.y + rect.height <= viewport.height, '下一步須在第一屏');
  };

  // The opening (B1) takes one sentence: typed here, then sent.
  const prompt = () => main.getByRole('textbox', {name:'想設計什麼空間？', exact:true});
  const send = () => button('送出').click();
  // A new project from one sentence. Its look comes from the sentence (WP2): it opens the conditions page (B4) when a
  // size is missing, or builds the 3D straight away when every named room has its sizes.
  const say = async (sentence, url = base) => {
    await page.goto(url);
    await page.locator('#entry-title').waitFor();
    await prompt().fill(sentence);
    await send();
    await page.waitForFunction(() => /^#(space|generating|result|layout-preview)\?/.test(location.hash));
  };
  // The conditions page itself (B4 → B6), for the steps about that page: its title, notes, photo and plan uploads.
  // The first-run flow no longer opens it (C1), so this goes there by address (a ?delay= stays).
  const toSpacePage = async () => {
    if (await route() !== 'space') await page.goto(new URL('#space?project=' + projectOf(page), page.url()).href);
    await title(/有多大？$/);
  };
  // The real flow (#81 D3): the sentence opens the 3D; its 「修改空間」 panel holds room type, sizes and window, and
  // 「套用」 redraws in place. A project still on the conditions page (or a plan check) keeps using that page.
  const editPanel = () => page.locator('.space-edit-panel[open]');
  const toSizes = async () => {
    await page.waitForFunction(() => /^#(space|result|layout-preview)\?/.test(location.hash), null, {timeout:15000});
    if (await route() !== 'result') return toSpacePage();
    await page.locator('.focus-edit-space').click();
    await editPanel().waitFor();
  };
  // Where the size boxes are: the open 修改空間 panel, else the conditions page.
  const sizeForm = async () => (await editPanel().count()) ? editPanel() : main;
  // The photo reading on the 3D page is a chip that opens into a card (#88); its window choice and 你的照片 are inside.
  const photoCard = async () => {
    const chip = main.locator('.focused-result > .photo-summary');
    // An open quote sheet hides the chip (they would cross on a phone); close it first.
    const quote = main.locator('.focus-result-info');
    if (await quote.count() && await quote.evaluate(node => node.open)) await quote.locator(':scope > summary').click();
    if (!(await chip.evaluate(node => node.open))) await chip.locator(':scope > summary').click();
  };
  const drawPlan = async () => {
    if (await editPanel().count()) {
      await editPanel().getByRole('button', {name:'套用', exact:true}).click();
      await page.locator('.space-edit-panel').waitFor({state:'detached'});
      assert.equal(await route(), 'result');
      return;
    }
    await button('幫我設計成我的空間').click();
    await page.waitForFunction(() => /^#(result|layout-preview)\?/.test(location.hash), null, {timeout:15000});
  };
  // To the plans (C1): from B5′ its subscription card, from the 3D 「解鎖完整設計」 → 「看方案」.
  const subscribe = async () => {
    if (await route() === 'layout-preview') { await main.locator('a.plan-upgrade').click(); return; }
    await link('解鎖完整設計').click();
    await link('看方案').click();
    await title('選一個方案');
  };
  // From the plan page to the editor: 試玩進階 → H1 account (skipped once this device signed in) → H2 checkout →
  // the editor with the C2 "opened" layer. All demos.
  // The quick plans (data-quick-plans) name the same trial 「升級進階」; its layer waits for 「開始換家具」.
  const openPaid = async ({closeLayer = true, trial = '試玩進階'} = {}) => {
    await button(trial).click();
    await page.waitForFunction(() => /^#(signup|checkout)\?/.test(location.hash));
    if (new URL(page.url()).hash.startsWith('#signup')) await button('用 LINE 繼續').click();
    await button('開啟進階試玩，開始編輯').click();
    await page.waitForFunction(() => location.hash.startsWith('#edit?'));
    const layer = page.locator('.opened-layer');
    if (closeLayer) {
      // Editor setup waits for the usable page. C2 tests separately cover its button and its three-second timer.
      await main.locator('.panel-tab-body').waitFor();
      await layer.waitFor({state:'detached'});
    } else {
      await layer.waitFor();
    }
  };
  const planFile = () => main.getByLabel('平面圖，一間或整戶', {exact:true});
  const photoFile = () => main.getByLabel('拍照', {exact:true});

  const snap = async name => {
    if (shots) await fullShot(shots + '/' + name + '-' + width + '.png');
  };
  const settle = async name => {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, name + ' 有水平捲動 ' + overflow + 'px');
    if (mobile) {
      const small = await main.locator('button, a.button, a.addon-card, a.back-link').evaluateAll(nodes => nodes
        .filter(node => node.getClientRects().length)
        .map(node => ({text:node.textContent.trim().slice(0, 12), height:Math.round(node.getBoundingClientRect().height)}))
        .filter(node => node.height < 44));
      assert.equal(JSON.stringify(small), '[]', name + ' 有小於 44px 的觸控目標');
    }
    await snap(name);
  };
  const step = async (name, run) => {
    if (group && shard !== 'all' && shard !== device + '-' + group) return;
    const errorsBefore = typeof errors === 'undefined' ? 0 : errors.length;
    try {
      await run();
      await settle(name);
      // A step that ends on a 3D view lets it finish loading: the next step navigates away, and three.js logs an error
      // for every texture still loading at that moment (it was counted against whichever step came next).
      await page.waitForFunction(() => {
        const scene = document.querySelector('.focus-scene-stage'), editor = document.querySelector('.edit-3d-notice');
        return (!scene || scene.dataset.mode === 'plan' || scene.hasAttribute('data-ready')) && (!editor || editor.textContent === '');
      }, null, {timeout:20000}).catch(() => {});
      // Which step a page error or console error came from (the last step only reports that there were some).
      const added = typeof errors === 'undefined' ? 0 : errors.length - errorsBefore;
      console.log(width + ' px：' + name + ' 通過' + (added ? '（本步驟新增 ' + added + ' 筆頁面錯誤訊息）' : ''));
    } catch (error) {
      failures.push(width + ' px：' + name + '　' + error.message.split('\n').slice(0, 4).join(' | '));
      if (shots) await fullShot(shots + '/FAIL-' + name + '-' + width + '.png').catch(() => {});
    }
  };

  const upload = name => main.locator('.start-upload input[type=file]').setInputFiles({
    name, mimeType:name.endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream', buffer:Buffer.from('demo'),
  });
  const rowsChanged = () => main.locator('.edited-rows li').count();
  // go('edit') sets the address at once; the editor draws on the hashchange that follows. Count its rows only after that.
  const editorShown = () => main.locator('.edited-summary').waitFor();
  // Phase 2 layout: the panel has tabs, 加一樣 lives in 「物件」, the AI sits behind a corner button.
  // Saving the design waits for a cross-tab lock: queue behind it before reading the storage.
  const settled = tab => tab.evaluate(() => window.draftStore.idle());
  /** What is committed in the transaction store (IndexedDB), read through the page's read-only hook. */
  const stored = async (tab, id) => { await settled(tab); return tab.evaluate(key => window.draftStore.read(key), id); };
  /** The record with each room's edits as the page reads them: v1 as stored, RoomState v2 through its read view (AD-102). */
  // v1's turns and sizes are the owner's overrides; for a v2 room they are its differences from the baseline (D9 a).
  const storedView = async (tab, id) => { await settled(tab); return tab.evaluate(async key => {
    const record = await window.draftStore.read(key);
    const {placementEdits, placementKeys} = await import('./fast-route/lib/placements-layout.js');
    const read = (edits, baseline) => {
      if (edits?.v !== 2) return edits;
      const view = {...placementEdits(edits), v:2, rotations:{}, sizes:{}}, keys = placementKeys(edits);
      const turn = a => { const n = ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); return n < 1e-6 || 2 * Math.PI - n < 1e-6 ? 0 : n; };
      for (const p of edits.placements) {
        const b = (baseline ?? edits).placements.find(row => row.instanceId === p.instanceId);
        if (!b || p.selection?.itemId !== b.selection?.itemId) continue;
        if (turn(p.rotationY - b.rotationY)) view.rotations[keys[p.instanceId]] = turn(p.rotationY - b.rotationY);
        if (p.sizeMm && JSON.stringify(p.sizeMm) !== JSON.stringify(b.sizeMm)) view.sizes[keys[p.instanceId]] = {w:p.sizeMm.w / 1000, d:p.sizeMm.d / 1000};
      }
      return view;
    };
    if (record?.draft) {
      record.draft.edits = read(record.draft.edits, record.draft.editsBaseline);
      for (const space of record.draft.spaces ?? []) if (space?.edits) space.edits = read(space.edits, space.editsBaseline);
    }
    return record;
  }, id); };
  const storedAll = async tab => { await settled(tab); return tab.evaluate(() => window.draftStore.all()); };
  /** Access the transaction store as a separate reader or writer, without notifying the page. */
  const rawStore = (tab, change, store = 'projects') => tab.evaluate(({change, store}) => new Promise((resolve, reject) => {
    const open = indexedDB.open('interior-design.drafts');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction(store, change.read ? 'readonly' : 'readwrite');
      const bucket = tx.objectStore(store);
      const req = change.read ? bucket.get(change.read) : change.remove ? bucket.delete(change.remove) : bucket.put(change.put);
      tx.oncomplete = () => { open.result.close(); resolve(req.result); };
      tx.onerror = tx.onabort = () => { open.result.close(); reject(tx.error); };
    };
  }), {change, store});
  const projectOf = tab => new URLSearchParams(new URL(tab.url()).hash.split('?')[1]).get('project');
  const openTools = async (root = main) => {
    const details = root.locator('.edit-advanced');
    if (!(await details.evaluate(node => node.open))) await details.locator('summary').click();
  };
  const panelTab = async (name, root = main) => {
    await openTools(root);
    await root.getByRole('tab', {name, exact:true}).click();
  };
  const roomViewOf = root => root.getByRole('group', {name:'編輯畫面', exact:true});
  // AD-001: 「選中」 picks the piece from one 「正在編輯」 list (家具 and 裝潢 groups) instead of two rows of chips.
  const editing = () => main.getByRole('combobox', {name:'正在編輯', exact:true});
  const pickPiece = async name => { await panelTab('選中'); await editing().selectOption({label:name}); };
  const openAdd = async () => {
    await panelTab('物件');
    if (!(await main.locator('.add-menu').evaluate(node => node.open))) await main.locator('.add-menu summary').click();
  };
  // 「全部重設」 lives in the toolbar's ⋯ menu; 法規／風水 links in the 「檢查」 tab.
  const openResetAll = async () => {
    const item = main.getByRole('menuitem', {name:'全部重設', exact:true});
    if (!(await item.isVisible().catch(() => false))) await main.getByRole('button', {name:'更多', exact:true}).click();
    await item.click();
  };
  const resetAll = async () => {
    await openResetAll();
    await button('確定全部重設').click();
  };
  const checkLink = async (n) => {
    await openTools();
    await link(n === 0 ? '法規細評' : '詳細風水規劃').click();
  };
  const askBox = async () => {
    const box = main.getByRole('textbox', {name:'讓 AI 試試', exact:true});
    if (!(await box.isVisible())) await button('用說的改').click();
    return box;
  };
  // How a review plan sits in its dotted canvas: the drawn size against the stage and its padded area.
  const planFit = () => main.locator('.workspace-grid>.plan-stage').evaluate(stage => {
    const style = getComputedStyle(stage), box = stage.getBoundingClientRect();
    const node = stage.querySelector('.project-plan-preview img, .plan-wrap');
    const rect = node.getBoundingClientRect();
    // An image is drawn with object-fit:contain, so its box is larger than the drawing.
    const scale = node.naturalWidth ? Math.min(rect.width / node.naturalWidth, rect.height / node.naturalHeight) : 0;
    const [width, height] = scale ? [node.naturalWidth * scale, node.naturalHeight * scale] : [rect.width, rect.height];
    return {
      canvas:width / box.width,
      across:width / (box.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)),
      down:height / (box.height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)),
      inside:rect.left >= box.left && rect.right <= box.right && rect.top >= box.top && rect.bottom <= box.bottom,
    };
  });

  await step('01 入口', async () => {
    await page.goto(base);
    await page.locator('#entry-title').waitFor();
    await main.getByRole('navigation', {name:'首頁導覽'}).getByRole('button', {name:'我的帳號選單'}).waitFor();
    assert.equal(await main.getByRole('button', {name:'我的家', exact:true}).count(), 0, '#78 不再有「我的家」按鈕');
    assert.equal(await main.locator('.hero-header a[aria-label="首頁"]').getAttribute('href'), '#entry', '#78 logo 回首頁');
    await button('我的帳號選單').click();
    assert.deepEqual(await main.getByRole('menuitem').allTextContents(), ['我的家', '收藏', '家人與共用', '方案與帳單', '設定', '逛範例', '說明']);
    await page.keyboard.press('Escape');
    assert.ok(await main.locator('.account-menu-list').first().isHidden(), '#78 Esc 關閉帳號選單');
    // B1: one field with voice and send on its centre line, and one link for people with no idea yet. Nothing else.
    await prompt().waitFor();
    assert.equal(await main.getByRole('textbox').count(), 1, '入口只有一個輸入框');
    assert.equal(await main.locator('select, input[type=file], [role=radio], [role=tab], [role=listbox]').count(), 0, '入口沒有房間類別選單，也沒有上傳');
    assert.equal(await main.locator('.impression-option, .entry-style').count(), 0, '入口沒有風格圖卡');
    assert.deepEqual(await main.getByRole('button').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label') ?? node.textContent.trim())),
      ['我的帳號選單', '用語音輸入', '送出', mobile ? '還沒想法？先看幾張圖' : '還沒想法？先看幾張圖找感覺']);
    const centres = await Promise.all([prompt(), button('用語音輸入'), button('送出')].map(async control => {
      const box = await control.boundingBox();
      return box.y + box.height / 2;
    }));
    assert.ok(Math.max(...centres) - Math.min(...centres) <= 1, '輸入框、語音鍵、送出鍵須在同一條中線：' + centres);
    const sendBox = await button('送出').boundingBox();
    assert.ok(sendBox.y >= 0 && sendBox.y + sendBox.height <= viewport.height, '送出鍵須在第一屏');
    const heroPhoto = main.getByRole('img', {name:'靜謐橡木客廳示意'});
    await heroPhoto.evaluate(img => img.decode());
    const image = await heroPhoto.boundingBox();
    const hero = await main.locator('.hero').boundingBox();
    if (mobile) {
      const frame = await main.locator('.hero-visual').boundingBox();
      const {aspect, fit, position} = await heroPhoto.evaluate(img => {
        const {objectFit:fit, objectPosition:position} = getComputedStyle(img);
        return {aspect:img.naturalWidth / img.naturalHeight, fit, position};
      });
      const copy = await main.locator('.hero-copy').boundingBox();
      const form = await main.locator('.entry-form').boundingBox();
      assert.ok(Math.abs(frame.x - hero.x) <= 1 && Math.abs(frame.width - hero.width) <= 1, '手機首頁照片須延伸到兩側邊緣');
      assert.ok(image.x === frame.x && image.width === frame.width && image.width / image.height < aspect, '手機首頁照片須填滿取景區寬度並裁切兩側');
      assert.equal(fit, 'cover', '手機首頁照片須填滿畫面');
      assert.equal(position, '50% 50%', '手機首頁照片須由中央向兩側平均裁切');
      assert.ok(copy.y + copy.height <= frame.y && frame.y + frame.height <= form.y, '手機首頁照片須位於文案和輸入區之間');
    } else {
      assert.deepEqual(image, hero, '桌機首頁照片仍填滿主視覺');
    }
    // Design B1: the title, the subtitle and the field start on one left line.
    const lefts = await page.evaluate(() => ['#entry-title', '#entry-description', '.entry-form .idea-input-box']
      .map(selector => Math.round(document.querySelector(selector).getBoundingClientRect().left)));
    assert.deepEqual(lefts, Array(lefts.length).fill(lefts[0]), '開頭各區塊須對齊同一條左邊線');
    // An empty send asks for a sentence and makes no project.
    await send();
    await main.getByText('先說一句想設計的空間。').waitFor();
    assert.doesNotMatch(page.url(), /project=/, '沒說話時不建立專案');
  });

  await step('01b 看設計範例', async () => {
    await accountGo('逛範例');
    await title(/逛範例，找喜歡的風格/);
    await snap('page-browse');
    assert.equal(await main.locator('.style-case-card').count(), 6, '原創案例和實際操作範例都可以從同一頁找到');
    assert.deepEqual(await main.locator('.browse-card strong').allTextContents(), ['靜謐橡木', '霧灰', '暖光木質', '床頭木牆', '整面書牆']);
    for (const [index, sampleTitle] of ['客廳・靜謐橡木', '客廳・霧灰', '餐廳・暖光木質', '主臥・床頭木牆', '書房・整面書牆'].entries()) {
      await main.locator('.browse-card').nth(index).click();
      await title(sampleTitle);
      await main.getByText('範例的家 · 示意').waitFor();
      await page.goto(base + '#browse');
    }
    await main.locator('.browse-top a[aria-label="回首頁"]').click();
    await page.locator('#entry-title').waitFor();
  });

  await step('01c 我的家（G3）：空間與收藏', async () => {
    await accountGo('我的家');
    await title('我的家');
    await snap('page-homes');
    // WP4: a first visit lists none of the built-in examples as the user's own; they are under 逛範例.
    assert.equal(await main.locator('.recent-homes .home-project').count(), 0);
    await main.getByRole('heading', {name:'還沒有家', exact:true}).waitFor();
    // G3 (12/05): the menu is a white column on a desktop and a bar of four at the bottom on a phone.
    const nav = mobile ? main.getByRole('navigation', {name:'我的家分頁'}) : main.getByRole('complementary', {name:'我的家選單'});
    // NU3/NMU3: the four account destinations; the logo goes home (收藏 stays in the account menu elsewhere).
    assert.deepEqual(await nav.getByRole('link').allTextContents(), mobile ? ['我的家', '家人與共用', '方案與帳單', '設定'] : ['空間設計', '我的家', '家人與共用', '方案與帳單', '設定']);
    const homeLogo = main.getByRole('link', {name:mobile ? '回首頁' : '空間設計・回首頁', exact:true});
    assert.ok(await homeLogo.isVisible(), '一眼可見的回首頁 logo');
    for (const gone of ['從哪裡開始', '同一個家，三種看法', '你家用到的家具', '說明與客服']) assert.equal(await main.getByText(gone, {exact:true}).count(), 0, gone + '已拿掉');
    assert.deepEqual(await main.locator('.primary:visible, .dash-new-btn').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label') ?? node.textContent)), ['新的家'], '一個主要動作');
    assert.equal(await main.locator('.dash-new-btn').getAttribute('href'), '#entry');
    assert.equal(await page.locator('main > .storage-notice.draft-import').count(), 0, '匯入草稿檔不浮在版面外');
    // NU3/NMU3 have no 「⋯」: 匯入草稿檔 is a row of 設定's 資料與隱私 list (NU7).
    assert.equal(await main.locator('.dash-more').count(), 0, '我的家沒有「⋯」選單');
    await nav.getByRole('link', {name:'設定', exact:true}).click();
    await main.getByRole('heading', {name:'設定', exact:true}).waitFor();
    const importRow = main.locator('.account-section-row').filter({hasText:'匯入草稿檔'});
    await importRow.getByRole('button', {name:'匯入', exact:true}).waitFor();
    if (mobile) {
      assert.ok(await importRow.getByRole('button', {name:'匯入', exact:true}).evaluate(node => {
        node.scrollIntoView({block:'center'});
        const r = node.getBoundingClientRect();
        return r.left >= 0 && r.right <= document.documentElement.clientWidth &&
          document.documentElement.scrollWidth <= innerWidth && node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }), '匯入按鈕須完整可點');
    }
    await nav.getByRole('link', {name:'我的家', exact:true}).click();
    await main.getByRole('heading', {name:'還沒有家', exact:true}).waitFor();
    await homeLogo.click();
    await page.locator('#entry-title').waitFor();
  });

  if (mobile) await step('#80 沒給尺寸的一句話直接進 3D，舊風格圖與空間條件網址仍開同案', async () => {
    await say('我想要霧灰的客廳');
    assert.notEqual(await route(), 'space', '#80 沒給尺寸也不停在空間條件頁');
    const projectId = projectOf(page);
    assert.ok(projectId);
    await title('客廳・霧灰', 15000);
    // The first picture (B3) is no longer a step: its old address opens the same project's 3D.
    await page.goto(base + '#impression?project=' + projectId);
    await page.waitForFunction(() => /^#result\?/.test(location.hash));
    assert.equal(projectOf(page), projectId);
    // The conditions page is not a step any more, but its address still opens.
    await page.goto(base + '#space?project=' + projectId);
    await title('客廳有多大？');
    assert.equal(projectOf(page), projectId);
    await page.goto(base);
    await page.locator('#entry-title').waitFor();
  });

  await step('新版從想像、單間尺寸到全螢幕 3D', async () => {
    await page.locator('#entry-title').waitFor();
    assert.equal(await main.locator('.idea-rooms, .hero-rooms').count(), 0);
    assert.equal(await main.locator('.plan-stage').count(), 0);
    // B1 → B4: the sample sentence is sent. 辦公室 has its sizes but 儲藏室 has none, so the one conditions page opens
    // straight away; there is no first-picture step (B2／B3) any more.
    const brief = '我想把辦公室弄得安靜一點，長4.6公尺、寬3.8公尺，半窗，桌子靠窗，另外也想做儲藏室，保留自然光';
    await prompt().fill(brief);
    await page.emulateMedia({reducedMotion:'no-preference'});
    await send();
    // #80: sizes for 辦公室 and none for 儲藏室 no longer stop at a conditions page; the 3D is built straight away.
    await title('正在把靜謐橡木套進你的空間');
    assert.equal(await route(), 'generating');
    const generating = main.locator('.focus-generating');
    // Only what is really done: no rules check and no market prices, and no extra button while it waits.
    assert.deepEqual(await generating.locator('.focus-progress-steps li').allTextContents(),
      ['照你的尺寸蓋出房間', '放進真實尺寸的家具', '套上你選的風格材質', '用尺寸估初步報價']);
    assert.doesNotMatch(await generating.innerText(), /法規|行情|LINE/);
    assert.equal(await generating.locator('button:not(.account-menu-btn)').count(), 0);
    const progress = generating.getByRole('progressbar', {name:'準備進度'});
    const firstProgress = await progress.evaluate(node => node.value);
    const firstSeconds = Number((await generating.locator('.progress-eta').textContent()).match(/\d+/)[0]);
    await page.waitForFunction(({firstProgress, firstSeconds}) => {
      const progressValue = document.querySelector('.focus-generating progress')?.value;
      const seconds = document.querySelector('.focus-generating .progress-eta')?.textContent.match(/\d+/)?.[0];
      return progressValue > firstProgress && seconds && Number(seconds) < firstSeconds;
    }, {firstProgress, firstSeconds});
    assert.equal((await generating.innerText()).match(/示範資料|範例|示意/g)?.length, 1);
    await page.emulateMedia({reducedMotion:'reduce'});
    await title('辦公室・靜謐橡木', 12000);
    // The conditions are still there to change (moving into the 3D page's 修改空間 panel, #81).
    await toSpacePage();
    await title('辦公室有多大？');
    assert.deepEqual(await main.locator('.focused-phases li').allTextContents(), ['選風格', '你的空間', '完成設計']);
    assert.equal(await main.locator('.focused-phases [aria-current=step]').textContent(), '你的空間');
    assert.equal(await main.locator('.plan-stage').count(), 0);
    await main.getByText('你選的感覺・靜謐橡木', {exact:true}).waitFor();
    const sources = main.getByRole('group', {name:'資料來源'});
    // Two ways in, no voice: the front steps have none (WP2).
    assert.deepEqual(await sources.locator('.space-source strong').allTextContents(), ['拍照', '平面圖']);
    assert.equal(await main.locator('.idea-mic, [aria-label="用語音輸入"]').count() + await main.getByText('說尺寸').count(), 0, '空間條件頁沒有語音');
    await sources.getByText('一間或整戶', {exact:true}).waitFor();
    assert.doesNotMatch(await main.innerText(), /有整戶平面圖|undefined/);
    assert.equal(await main.getByRole('link', {name:/整戶/}).count(), 0, '沒有獨立的整戶平面圖入口');
    await main.getByText('選檔後會送至 AI 讀圖服務。').waitFor();
    const spaces = main.getByRole('group', {name:'本案空間'});
    assert.deepEqual(await spaces.getByRole('button').allTextContents(), ['辦公室', '儲藏室']);
    assert.equal(await main.getByLabel('房型').inputValue(), '書房');
    assert.equal(await main.getByLabel('長（公尺）').inputValue(), '4.6');
    assert.equal(await main.getByLabel('寬（公尺）').inputValue(), '3.8');
    await main.getByText('照你給的，可以改', {exact:true}).waitFor();
    // The usual ceiling is already in the field; it stays the usual value until changed.
    const ceiling = main.getByLabel('天花板高度（公尺）');
    assert.equal(await ceiling.inputValue(), '2.8');
    assert.equal(await ceiling.getAttribute('placeholder'), '2.8', '天花板預設 2.8 公尺');
    await main.getByText('不知道就先這樣', {exact:true}).waitFor();
    // The other room the sentence named has its own sizes: the usual ones, already filled in.
    await spaces.getByRole('button', {name:'儲藏室'}).click();
    await title('儲藏室有多大？');
    await main.getByText('常見尺寸，可以改', {exact:true}).waitFor();
    assert.equal(await main.getByLabel('長（公尺）').inputValue(), '2.6');
    await spaces.getByRole('button', {name:'辦公室'}).click();
    await title('辦公室有多大？');
    await ceiling.fill('2.65');
    await drawPlan();
    await page.emulateMedia({reducedMotion:'reduce'});
    await title('辦公室・靜謐橡木', 12000);
    const canvas = main.locator('.focus-scene-stage[data-ready] canvas');
    await canvas.waitFor({timeout:30000});
    // On a desktop the 空間評估 opens beside the 3D (#93): the view ends left of it; closed, the 3D is the full screen.
    const assessPanel = main.locator('.focused-result > .focus-assessment');
    if (!mobile) {
      const besideRight = await assessPanel.evaluate(node => node.getBoundingClientRect().left);
      assert.ok((await canvas.boundingBox()).x + (await canvas.boundingBox()).width <= besideRight, '空間評估在 3D 旁邊');
      await assessPanel.locator(':scope > summary').click();
      await page.waitForFunction(w => Math.round(document.querySelector('.focus-scene-stage canvas').getBoundingClientRect().width) === w, viewport.width);
    }
    const orbitBounds = await canvas.boundingBox();
    assert.deepEqual(orbitBounds, {x:0,y:0,width:viewport.width,height:viewport.height});
    assert.equal(await main.getByRole('dialog').count(), 0);
    await button('存下來').click();
    await main.getByRole('dialog', {name:'存下來'}).waitFor();
    await button('之後再說').click();
    assert.deepEqual(await canvas.boundingBox(), orbitBounds);
    // The real demo sign-in claims every home on this device, not only the one on screen (SPEC G3).
    const shownId = projectOf(page);
    const shownHome = await stored(page, shownId);
    assert.ok(shownHome && !shownHome.claimed, 'before the sign-in the home is nobody\'s');
    await rawStore(page, {put:{...shownHome, id:'demo-other-home', name:'同一台裝置的另一個家', gen:'other'}});
    await button('存下來').click();
    await main.getByRole('dialog', {name:'存下來'}).getByRole('button', {name:'用 LINE 繼續', exact:true}).click();
    await main.getByRole('link', {name:/^已存到我的家/}).waitFor();
    assert.equal(await main.getByRole('dialog').count(), 0);
    for (const id of [shownId, 'demo-other-home']) assert.equal((await stored(page, id)).claimed, true, id + ' is claimed by the sign-in');
    // Eight days later the other home is still there, read back from another page.
    await rawStore(page, {put:{...await stored(page, 'demo-other-home'), activeAt:Date.now() - 8 * 86400000}});
    const afterWeek = await context.newPage();
    await afterWeek.goto(base + '#homes');
    assert.ok(await stored(afterWeek, 'demo-other-home'), 'a claimed home does not expire');
    assert.ok(await stored(afterWeek, shownId));
    await afterWeek.close();
    const before = await canvas.screenshot();
    const light = main.getByRole('slider',{name:'光影時間'});
    const estimate = main.locator('.focus-result-info');
    await estimate.locator('summary').first().click();
    await estimate.locator('summary').first().press('Escape');
    assert.equal(await estimate.evaluate(details => details.open), false);
    await estimate.locator('summary').first().click();
    await canvas.click({position:{x:40,y:150}});
    assert.equal(await estimate.evaluate(details => details.open), false);
    await light.fill('3');
    assert.equal(await canvas.locator('..').getAttribute('data-light'), 'night');
    const dark = await canvas.screenshot();
    await button('室內燈光').click();
    assert.equal(await light.getAttribute('aria-valuetext'), '夜晚');
    assert.equal(await button('室內燈光').getAttribute('aria-pressed'), 'true');
    assert.notDeepEqual(await canvas.screenshot(), dark);
    assert.notDeepEqual(await canvas.screenshot(), before);
    const header = main.locator('.focus-scene-header');
    // 「修改空間」 and the view tabs keep their exact place in every view (#81 D2); 「離開」 sits at the end while walking.
    const headerControls = header.locator('.focus-edit-space, .focus-modes button');
    const controlBounds = () => Promise.all([header, ...(Array.from({length:4}, (_, index) => headerControls.nth(index)))].map(node => node.boundingBox()));
    const orbitControls = await controlBounds();
    const roomHeading = header.getByRole('heading', {level:1});
    assert.ok((await roomHeading.boundingBox()).width > 44, '成果頁看得到目前的房名');
    await viewMode('走進去').click();
    await canvas.waitFor({timeout:30000});
    const walkLight = main.getByRole('slider',{name:'光影時間'});
    await walkLight.waitFor();
    assert.equal(await walkLight.getAttribute('aria-valuetext'), '夜晚');
    assert.equal(await button('室內燈光').getAttribute('aria-pressed'), 'true');
    assert.equal(await link('解鎖完整設計').count(), 0);
    assert.equal(await main.locator('.focus-result-info').count(), 0);
    await main.getByText('視點 160 公分').waitFor();
    assert.equal(await main.locator('.focus-time button').count(), 1);
    assert.deepEqual(await controlBounds(), orbitControls, '環繞與走進去共用相同頁首位置');
    assert.equal((await header.boundingBox()).height, mobile ? 44 : 52);
    assert.equal((await button('離開').boundingBox()).height, mobile ? 44 : 52);
    if (mobile) assert.equal((await button('離開').boundingBox()).width, 44);
    const sceneBounds = await canvas.boundingBox();
    assert.deepEqual(sceneBounds, orbitBounds);
    assert.equal((await main.getByRole('img',{name:'第一人稱位置平面圖'}).locator('..').boundingBox()).width, mobile ? 112 : 200);
    assert.equal((await main.getByRole('group',{name:'光影'}).boundingBox()).height, mobile ? 44 : 52);
    const target = await main.locator('.focus-walk-target').boundingBox();
    assert.equal(target.width, mobile ? 18 : 20);
    // The views' three icons; 360° 環景 (round 2) is the toolbar's last button.
    assert.equal(await header.locator('.focus-modes button:not(.focus-pano-open) svg').count(), 3);
    for (const name of ['環繞','平面','走進去']) {
      const tab = await viewMode(name).boundingBox();
      assert.ok(tab.x >= 0 && tab.x + tab.width <= width, name + ' 須完整顯示');
    }
    assert.doesNotMatch(await main.locator('.focus-time').innerText(), /false|undefined/);
    const walkStart = await canvas.screenshot();
    const viewer = main.locator('[data-viewpoint]');
    const startPosition = await viewer.getAttribute('transform');
    const stick = button('移動搖桿');
    if (mobile) {
      const box = await stick.boundingBox();
      assert.equal(box.width, 88);
      assert.equal(box.height, 88);
      await drag(box.x + 44, box.y + 44, 0, -28);
    } else {
      await stick.waitFor({state:'hidden'});
      await viewMode('走進去').press('w');
    }
    assert.notEqual(await viewer.getAttribute('transform'), startPosition);
    assert.notDeepEqual(await canvas.screenshot(), walkStart);
    await walkLight.fill('0');
    assert.equal(await walkLight.getAttribute('aria-valuetext'), '早上');
    await main.locator('.focus-walk-help').waitFor({state:'hidden',timeout:5000});
    await button('離開').click();
    assert.equal(await viewMode('環繞').getAttribute('aria-pressed'), 'true', '離開走進去回到環繞');
    if (mobile) {
      const orbitHeader = await header.boundingBox();
      const views = await header.locator('.focus-modes').boundingBox();
      assert.equal(orbitHeader.height, 44, '多空間的環繞頁首維持單列');
      assert.ok(views.x + views.width <= width, '三個檢視鍵都在畫面內');
    }
    await viewMode('平面').click();
    assert.deepEqual(await controlBounds(), orbitControls, '切到平面時頁首與視角按鈕留在同一位置');
    if (mobile) {
      for (const phoneWidth of [320,375,390,430]) {
        await page.setViewportSize({...viewport, width:phoneWidth});
        for (const control of [link('解鎖完整設計'), main.locator('.focus-result-info>summary')]) {
          const box = await control.boundingBox();
          assert.ok(box.x >= 15 && box.x + box.width <= phoneWidth - 15, phoneWidth + ' 平面控制超出安全邊距');
        }
      }
      await page.setViewportSize(viewport);
      const headingBox = await roomHeading.boundingBox();
      const planBox = await main.locator('.focus-scene-stage').boundingBox();
      assert.ok(headingBox.y + headingBox.height <= planBox.y, '房名要留在平面圖上方');
    }
    await main.locator('.focus-result-info > summary').click();
    await button('看報價明細').click();
    const quote = main.getByRole('dialog', {name:'報價明細'});
    await quote.getByText(/照你的 4.6 × 3.8 公尺/).waitFor();
    await quote.getByText(/書桌、布面工作椅/).waitFor();
    assert.equal(await quote.getByText(/床架|床頭燈|地毯/).count(), 0);
    const total = quote.getByLabel('報價合計');
    const initial = await total.textContent();
    const subtotal = quote.getByLabel('工程小計');
    const amount = value => Number(value.replace(/[^0-9]/g, ''));
    const initialSubtotal = amount(await subtotal.textContent());
    const floor = quote.getByRole('checkbox', {name:'地坪'});
    await floor.uncheck();
    const difference = amount(initial) - amount(await total.textContent());
    assert.ok(difference > 0);
    assert.equal(difference, initialSubtotal - amount(await subtotal.textContent()));
    await floor.check();
    assert.equal(await total.textContent(), initial);
    await button('中古屋翻新').click();
    assert.notEqual(await total.textContent(), initial);
    const downloaded = page.waitForEvent('download');
    await button('下載報價單').click();
    assert.equal((await downloaded).suggestedFilename(), '初步報價單.csv');
    await button('‹ 回 3D').click();
    assert.equal(await route(), 'result');
    await main.locator('.focus-result-info > summary').press('Escape');
    const plan = main.getByRole('img', {name:'辦公室平面配置・4600 × 3800 × 2650 mm'});
    await plan.waitFor();
    assert.match(decodeURIComponent(await plan.getAttribute('src')), /4\.6 公尺[^]*3\.8 公尺/);
    if (mobile) {
      const designInfo = await main.locator('.focus-result-info > summary').boundingBox();
      const unlock = await link('解鎖完整設計').boundingBox();
      assert.ok(designInfo.width >= 130 && designInfo.height <= 52);
      assert.ok(unlock.y + unlock.height <= viewport.height);
      assert.ok(unlock.x + unlock.width <= viewport.width);
    }
    const roomMenu = header.locator('.focus-rooms > summary');
    assert.equal(await roomMenu.textContent(), '切換空間');
    await roomMenu.click();
    await button('儲藏室').click();
    await title('儲藏室・靜謐橡木');
    await main.getByRole('img', {name:/儲藏室平面配置/}).waitFor();
    // The plan is a view of the 3D; this room's conditions open on the same page (D3), not on #space.
    await main.getByRole('button', {name:'修改空間'}).click();
    await page.locator('.space-edit-panel h3').getByText('儲藏室').waitFor();
    await page.locator('.space-edit-panel').getByRole('button', {name:'取消', exact:true}).click();
    assert.equal(await route(), 'result');
    // Any room can simply be said, also one that is not on a list.
    await say('想設計一間瑜伽教室');
    await toSpacePage();
    await title('瑜伽教室有多大？');
    await drawPlan();
    await title('瑜伽教室・靜謐橡木', 12000);
    await viewMode('平面').click();
    await main.getByRole('img', {name:/瑜伽教室平面配置/}).waitFor();
  });

  await step('臥室解鎖後可以移床並查看完整設計', async () => {
    await say('房間與辦公室');
    await toSizes();
    await drawPlan();
    await viewMode('平面').click();
    const planImage = main.locator('.focus-scene-plan');
    // A phone redraws the plan with its readable labels in the frame after the plan is laid out: read it after that.
    const planSource = async () => {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      return planImage.getAttribute('src');
    };
    const original = await planSource();
    await subscribe();
    await openPaid();
    await title('編輯房間');
    const picker = main.getByLabel('換房間');
    const bedroom = await picker.inputValue();
    await picker.selectOption({label:'辦公室'});
    await title('編輯辦公室');
    await picker.selectOption(bedroom);
    await title('編輯房間');
    await main.getByRole('group', {name:'編輯畫面'}).getByRole('button', {name:'平面', exact:true}).click();
    const bed = button('移動床');
    const originalX = await bed.getAttribute('data-x');
    const originalZ = Number(await bed.getAttribute('data-z'));
    await bed.press('ArrowRight');
    assert.notEqual(await bed.getAttribute('data-x'), originalX);
    await bed.press('ArrowDown');
    await bed.press('ArrowDown');
    assert.ok(Number(await bed.getAttribute('data-z')) - originalZ > 0.09);
    // 「查看平面」 opens the plan view of the same 3D.
    await link('查看平面').click();
    assert.equal(await route(), 'result');
    assert.equal(await viewMode('平面').getAttribute('aria-pressed'), 'true');
    const updated = await planSource();
    assert.notEqual(updated, original);
    await link('編輯空間').click();
    await link('改好了，出施工平面圖').click();
    await title('房間示意施工圖');
    const drawingPicker = main.getByLabel('換房間');
    await drawingPicker.selectOption({label:'辦公室'});
    await title('辦公室示意施工圖');
    await button('立面 1 張').click();
    assert.doesNotMatch(await main.locator('.sheet-rows').innerText(), /主臥|玄關|電視牆/);
    await drawingPicker.selectOption(bedroom);
    await title('房間示意施工圖');
    await link('交給團隊做出來').click();
    if (mobile) await button(/整份資料預覽/).click();
    assert.match(await main.locator('.handover-grid').innerText(), /2 個空間/);
    assert.equal(await main.getByRole('img', {name:'辦公室平面配置',exact:true}).count(), 1);
    assert.equal(await main.getByText('客衛',{exact:true}).count(), 0);
    const enlarge = button('放大平面配置');
    await enlarge.click();
    const enlargedPlans = main.getByRole('dialog', {name:'平面配置'});
    await enlargedPlans.getByRole('img', {name:'辦公室平面配置',exact:true}).waitFor();
    assert.equal(await enlargedPlans.getByRole('img').count(), 2);
    await page.keyboard.press('Escape');
    await enlargedPlans.waitFor({state:'hidden'});
    assert.ok(await enlarge.evaluate(node => node === document.activeElement));
    await main.locator('.handover-card .model[data-ready] canvas').waitFor({timeout:30000});
    assert.ok((await link('看本案成品').getAttribute('href')).includes('result'));
    await page.goBack();
    await link('回編輯').click();
    assert.notEqual(await bed.getAttribute('data-x'), originalX);
    await link('看成品頁（3D 與報價）').click();
    await title('房間・靜謐橡木', 12000);
    assert.equal(await route(), 'result');
    assert.equal(await viewMode('環繞').getAttribute('aria-pressed'), 'true');
    await viewMode('平面').click();
    assert.equal(await planSource(), updated);
    await viewMode('環繞').click();
    assert.equal(await viewMode('環繞').getAttribute('aria-pressed'), 'true');
    await viewMode('平面').click();
    await link('編輯空間').click();
    await main.getByLabel('換房間').selectOption({label:'辦公室'});
    await title('編輯辦公室');
    await main.getByRole('group', {name:'編輯畫面'}).getByRole('button', {name:'平面', exact:true}).click();
    const desk = button('移動書桌');
    const originalDesk = Number(await desk.getAttribute('data-x'));
    await desk.press('ArrowRight');
    await desk.press('ArrowRight');
    assert.ok(Number(await desk.getAttribute('data-x')) - originalDesk > 0.09);
  });

  await step('單一空間的風水平面圖隨畫布縮放', async () => {
    await checkLink(1);
    await title('逐項檢查與建議');
    await main.getByRole('img', {name:/^(辦公室平面配置|整戶示意平面（不是實際格局）・目前在看辦公室)$/}).waitFor();
    const fit = await planFit();
    assert.ok(fit.inside, '平面圖須留在畫布內');
    assert.ok(Math.max(fit.across, fit.down) > .98, '平面圖須縮放到畫布可用範圍的寬或高，實際 ' + JSON.stringify(fit));
    if (!mobile) assert.ok(fit.canvas >= .6, '桌機平面圖須至少佔畫布寬度 60%，實際 ' + fit.canvas.toFixed(2));
    await main.getByRole('group', {name:'風水篩選'}).getByRole('button', {name:/^待補 /}).click();
    await main.getByLabel('大門朝向（度）').fill('0');
    await main.getByLabel('入住或大修年份').fill('2025');
    await button('儲存並重算').click();
    await main.getByText(/大門朝北，0°/).waitFor();
    await page.evaluate(() => draftStore.idle());
    await page.reload();
    assert.equal(await main.getByLabel('大門朝向（度）').inputValue(), '0');
    await link('回編輯').click();
  });

  await step('自建案的加值、空間清單和通知保留原案房間', async () => {
    await say('想設計辦公室與儲藏室');
    await toSizes();
    await drawPlan();
    await subscribe();
    await openPaid({closeLayer:false});
    assert.equal(await page.locator('.opened-layer a').count(), 0, '已開啟的項目是說明，不是第二組入口');
    const start = page.locator('.opened-layer').getByRole('button', {name:'開始編輯', exact:true});
    assert.ok(await start.evaluate(node => node === document.activeElement), '解鎖後焦點進入開啟浮層');
    await page.keyboard.press('Shift+Tab');
    // Starting keyboard navigation pauses the three-second advance until the person is ready.
    await page.waitForTimeout(3100);
    assert.ok(await page.locator('.opened-layer').evaluate(node =>
      node.contains(document.activeElement) || document.activeElement === document.body), '浮層開啟時背景不能取得焦點');
    await start.focus();
    await page.keyboard.press('Enter');
    assert.ok(await main.locator('.room-edit-heading h1').evaluate(node => node === document.activeElement),
      '開始編輯後焦點移到編輯標題');
    await link('改好了，出施工平面圖').click();
    for (const label of ['儲藏室', '辦公室']) {
      await main.getByLabel('換房間').selectOption({label});
      assert.equal(await main.locator('.sheet-rows li').count(), 6, label + '有六張實際圖面');
    }
    await link(/消防與裝修法規/).click();
    // D4: every way back from a review goes to the editor.
    await title('逐條檢核，附來源');
    assert.deepEqual(await main.locator('[data-panel="compliance"] :is(.addon-bar, .panel-footer) a').evaluateAll(nodes =>
      nodes.map(node => node.textContent + ' ' + new URL(node.href).hash.slice(1).split('?')[0])), ['‹ 回你的家 edit', '回你的家 edit', '回編輯 edit']);
    await link(mobile ? '回編輯' : '回你的家').click();   // NM095: a phone keeps only 「回編輯」
    assert.equal(await route(), 'edit');
    await page.evaluate(() => { location.hash = location.hash.replace('#edit', '#project'); });
    await title('你家・辦公室');
    await link(/^家具與材質/).click();
    await title('辦公室用到的');
    assert.match(await main.locator('.scoped-materials-list').innerText(), /書桌/);
    assert.doesNotMatch(await main.innerText(), /次臥|三房兩廳/);
    await link('看本案空間清單').click();
    await title('本案空間清單');
    assert.deepEqual(await main.locator('.whole-room-row b').allTextContents(), ['辦公室', '儲藏室']);
    await button(/^儲藏室 /).click();   // the room's row; F1's tab along the picture is 「儲藏室」 alone
    await main.getByRole('img', {name:/^(儲藏室平面配置|整戶示意平面（不是實際格局）・目前在看儲藏室)$/}).waitFor();
    await link('回家具與材質').click();
    await title('儲藏室用到的');
    await main.getByText('這個空間的家具、材料與估價待補。', {exact:true}).waitFor();
    assert.equal(await main.locator('.product-spotlight').count(), 0);
    await link('‹ 回你的家').click();
    await link(/^毛胚到完成/).click();
    await main.getByText('儲藏室目前沒有施工階段參考照。', {exact:true}).waitFor();
    await main.getByLabel('換房間').selectOption({label:'辦公室'});
    await main.getByRole('slider', {name:'毛胚與完成比較拉桿'}).waitFor();
    await title('往下捲，家一步一步長出來');
    await link('‹ 回你的家').click();
    await link(/^生活測驗/).click();
    const homePlan = main.getByRole('img', {name:'整戶平面・本案設計・目前在看辦公室',exact:true});
    await homePlan.waitFor();
    const planMarkup = decodeURIComponent((await homePlan.getAttribute('src')).split(',')[1]);
    assert.match(planMarkup, /class="home-plan-wall"/, '測驗使用有牆線的本案圖面');
    assert.match(planMarkup, />辦公室<\/text>/);
    assert.match(planMarkup, />儲藏室<\/text>/);
    assert.equal(await main.locator('.plan-room').count(), 0);
    for (const label of ['下一關：怎麼煮','下一關：怎麼收','下一關：怎麼睡','下一關：誰會來']) {
      await main.locator('.quiz-radio-btn').first().click();
      await button(label).click();
    }
    await main.locator('.quiz-radio-btn').first().click();
    await link('看測驗結果').click();
    await main.getByRole('img', {name:'辦公室平面配置',exact:true}).waitFor();
    const project = new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('project');
    await page.goto(base + '#notices?project=' + project);
    await title('LINE 通知長這樣');
    assert.equal(await page.locator('body > .site-header').isVisible(), false);
    const notes = main.locator('.notice-list');
    assert.match(await notes.innerText(), /辦公室・靜謐橡木/);
    assert.doesNotMatch(await notes.innerText(), /客廳|次臥/);
    await notes.getByRole('link', {name:'去選團隊',exact:true}).click();
    if (mobile) await button(/整份資料預覽/).click();
    await main.getByText('施工圖 12 張（示意初稿）', {exact:true}).waitFor();
    const handoverUrl = page.url();
    await page.goto('about:blank');
    const sender = await context.newPage();
    await sender.goto(handoverUrl);
    await sender.getByRole('button', {name:/^示意團隊 A/}).click();
    await sender.getByRole('button', {name:'建立本機交接預覽'}).click();
    const notifications = sender.getByRole('link', {name:'看 LINE 通知長什麼樣'});
    await notifications.waitFor();
    const snapshot = (await stored(sender, project)).draft.sentSnapshot;
    assert.equal(snapshot.drawingCount, 12);
    assert.deepEqual(snapshot.teams, [0]);
    await notifications.click();
    const notice = '可查看 12 張示意施工圖';
    await sender.getByText(notice, {exact:true}).waitFor();
    const noticeUrl = sender.url();
    await sender.close();
    await page.goto(noticeUrl);
    await notes.getByText(notice, {exact:true}).waitFor();
    assert.equal(projectOf(page), project);
    assert.deepEqual((await stored(page, project)).draft.sentSnapshot, snapshot);
    assert.match(await notes.innerText(), /辦公室・靜謐橡木/);
    await main.getByRole('link',{name:'回這個家',exact:true}).last().click();
    await title('你家・辦公室');
  });

  await step('單間報價在 3D 與施工圖一致', async () => {
    await say('想設計主臥，雙人床和衣櫃，半窗');
    await toSizes();
    await (await sizeForm()).getByLabel('長（公尺）').fill('5.4');
    await (await sizeForm()).getByLabel('寬（公尺）').fill('4.6');
    await drawPlan();
    const quote = main.locator('.focus-result-info summary strong');
    await quote.waitFor();
    const expected = await quote.textContent();
    assert.equal(expected, '25–47 萬');
    await viewMode('平面').click();
    await subscribe();
    await openPaid({closeLayer:false});
    assert.equal(await page.locator('.opened-layer a').count(), 0, '已開啟的項目是說明，不是第二組入口');
    await page.locator('.opened-layer').getByRole('button', {name:'開始編輯', exact:true}).click();
    await link('改好了，出施工平面圖').click();
    await title('主臥示意施工圖');
    const billedRoom = main.locator('.drawing-controls li').filter({hasText:'主臥初步報價'});
    assert.equal(await billedRoom.locator('strong').textContent(), expected);
    assert.equal(await main.getByText('整戶初步報價（示意）',{exact:true}).count(), 0);
    await button('估價明細').click();
    await main.getByRole('heading',{name:'主臥估價明細（示意）'}).waitFor();
    assert.equal(await main.locator('.whole-total-box strong').textContent(), expected);
    assert.doesNotMatch(await main.locator('.cad-sheet-wrap').innerText(), /整戶|餐廳|廚房|衛浴/);
    await link('回編輯').click();
    await link('看成品頁（3D 與報價）').click();
    assert.equal(await quote.textContent(), expected);
  });

  await step('客廳換家具前後，編輯、3D 和施工圖報價一致', async () => {
    await say(mobile ? '客廳和主臥，橡木與米白' : '想設計客廳，白色與木頭，無窗');
    await toSizes();
    if (!mobile) {
      await (await sizeForm()).getByLabel('長（公尺）').fill('7.2');
      await (await sizeForm()).getByLabel('寬（公尺）').fill('4.1');
    }
    await drawPlan();
    const resultQuote = main.locator('.focus-result-info summary strong');
    const original = await resultQuote.textContent();
    assert.equal(original, mobile ? '26–46 萬' : '24–44 萬');
    if (!mobile) {
      const resultInfo = main.locator('.focus-result-info');
      await resultInfo.locator(':scope > summary').click();
      await button('看報價明細').click();
      assert.doesNotMatch(await main.getByRole('dialog', {name:'報價明細'}).innerText(), /窗下|窗簾/);
      await button('‹ 回 3D').click();
      await resultInfo.locator(':scope > summary').click();
    }
    await link('解鎖完整設計').click();
    await title('喜歡的話，把它變成你的');
    await main.getByText(/示意施工圖 .* 張，還鎖著/).waitFor();
    await link('看方案').click();
    await openPaid({closeLayer:false});
    assert.equal(await page.locator('.opened-layer .feature-list li').count(), 3);
    await page.locator('.opened-layer').getByRole('button', {name:'開始編輯', exact:true}).click();
    if (mobile) await firstScreen('改好了，出施工平面圖');
    const editQuote = main.locator('.quote-fold .stage-quote strong');   // folded under 「看報價」 until opened
    assert.equal(await editQuote.textContent(), original);
    await panelTab('選中');
    const chairMaterials = main.getByRole('group', {name:'單椅的材質'});
    await chairMaterials.scrollIntoViewIfNeeded();
    await main.getByRole('group', {name:'單椅的材質'}).getByRole('button', {name:/^墨綠絨布/}).click();   // 款式 and 材質 are on one page now
    const updated = await editQuote.textContent();
    assert.equal(updated, mobile ? '27–47 萬' : '25–45 萬');
    await link('改好了，出施工平面圖').click();
    const row = main.locator('.drawing-controls li').filter({hasText:'客廳初步報價'});
    assert.equal(await row.locator('strong').textContent(), updated);
    await link('回編輯').click();
    await link('看成品頁（3D 與報價）').click();
    assert.equal(await resultQuote.textContent(), updated);
  });

  await step('整戶平面圖直接畫整戶，讀不出來時保留原本的空間', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    await say('客廳要安靜');
    await toSpacePage();
    await title('客廳有多大？');
    const pdf = {name:'我家的平面圖.pdf',mimeType:'application/pdf',buffer:Buffer.from('example-pdf')};
    // A file that cannot be read leaves the room as it was.
    await page.route('**/api/read-plan', route => route.fulfill({json:{error:'notplan'}}), {times:1});
    await planFile().setInputFiles(pdf);
    await main.getByRole('alert').filter({hasText:'讀不出'}).waitFor();
    await title('客廳有多大？');
    assert.equal(await route(), 'space');
    // A plan with several rooms is the whole home: it goes straight to the whole-home layout (B5′).
    await page.route('**/api/read-plan', async route => {
      assert.equal(route.request().postDataJSON().media, 'application/pdf');
      await route.fulfill({json:{rooms:[
        {name:'客廳',len:'5.2',wid:'4.4'},
        {name:'廚房',len:'3.2',wid:'2.8',unsure:true},
      ]}});
    },{times:1});
    await planFile().setInputFiles(pdf);
    await title('整戶的平面配置');
    assert.equal(await route(), 'layout-preview');
    await main.getByText('照你上傳的平面圖畫的', {exact:true}).waitFor();
    await main.getByText(mobile ? '照你的平面圖，2 間、約 9.6 坪' : /^讀到 2 間、室內約 9\.6 坪。/).waitFor();
    await main.getByText('有 1 間的尺寸是估的。', {exact:false}).waitFor();
    const tiles = main.getByRole('list', {name:'整戶各空間的平面配置'});
    assert.deepEqual(await tiles.locator('strong').allTextContents(), ['客廳', '廚房']);
    await tiles.getByRole('img', {name:/廚房平面配置/}).waitFor();
    assert.match(await main.locator('a.plan-upgrade').innerText(), /想改隔間、換擺法？[^]*訂閱/);
    assert.doesNotMatch(await main.innerText(), /false|undefined/);
    // Back on the sizes, each room shows what the plan read for it.
    await page.goBack();
    await title('客廳有多大？');
    await main.getByText('從平面圖讀的，可以改', {exact:true}).waitFor();
    assert.equal(await main.getByLabel('長（公尺）').inputValue(), '5.2');
    await main.getByRole('group', {name:'本案空間'}).getByRole('button', {name:'廚房', exact:true}).click();
    await title('廚房有多大？');
    await main.getByText('從平面圖估的，可以改', {exact:true}).waitFor();
    await drawPlan();
    await title('整戶的平面配置');
    await link('看整戶 3D').click();
    await title('廚房・靜謐橡木');
  });

  await step('#95：文字規劃整戶或上傳圖，從共用隔間和走道選房，重開保留原圖', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    await say('我想規劃整戶：客廳 4 × 3 公尺、書房 3 × 3 公尺、廚房 3 × 3 公尺。三間都接走道。');
    await title('整戶的平面配置');
    const home = projectOf(page);
    const overview = main.locator('.whole-home-plan');
    const roomChoices = main.getByRole('group', {name:'選擇房間'});
    assert.equal(await overview.locator('[data-plan-room]').count(), 3);
    assert.equal(await overview.locator('[data-opening]').count(), 3);
    await main.getByText('依你的需求繪製・位置待確認', {exact:true}).waitFor();
    await roomChoices.getByRole('button', {name:'書房',exact:true}).click();
    await link('看書房 3D').click();
    await title(/^書房・/);
    assert.equal(projectOf(page), home);
    await viewMode('平面').click();
    const roomPlan = () => main.locator('img.focus-scene-plan').getAttribute('src').then(decodeURIComponent);
    assert.match(await roomPlan(), /data-opening="brief-opening-/);
    await main.getByRole('link', {name:'‹ 平面配置',exact:true}).click();
    assert.equal(await roomChoices.getByRole('button', {name:'書房',exact:true}).getAttribute('aria-pressed'), 'true');

    await link('修改空間條件或換平面圖').click();
    const buffer = await readFile(new URL('../fast-route/test/fixtures/plan/house-a.png', import.meta.url));
    await page.route('**/api/read-plan', route => route.fulfill({json:planResponseFromAnalysis(houseAAnalysis)}), {times:1});
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === 'media') throw new DOMException('模擬原圖無法儲存', 'QuotaExceededError');
        return put.apply(this, args);
      };
      window.restorePlanWrites = () => { IDBObjectStore.prototype.put = put; };
    });
    await planFile().setInputFiles({name:'house-a.png', mimeType:'image/png', buffer});
    await main.getByText('3 間空間，含已讀到的走道約 12.1 坪（40 ㎡）。', {exact:true}).waitFor();
    assert.equal(await overview.locator('[data-opening]').count(), 4);
    const backupButton = page.getByRole('button', {name:/下載「.+」草稿檔/});
    await backupButton.waitFor();
    const [download] = await Promise.all([page.waitForEvent('download'), backupButton.click()]);
    const backup = JSON.parse(await readFile(await download.path(), 'utf8'));
    const restored = await browser.newContext({viewport});
    try {
      const tab = await restored.newPage();
      const openHomes = () => tab.goto(base + '#homes');
      const upload = data => tab.getByLabel('選擇草稿檔').setInputFiles({
        name:'整戶草稿.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(data)),
      });
      await openHomes();
      await upload({...backup, v:1, id:'old-format-plan', media:undefined});
      await tab.getByText(/原始檔需要補上：「house-a\.png」/).waitFor();
      await tab.getByLabel('補上「house-a.png」', {exact:true}).setInputFiles({name:'house-a.png', mimeType:'image/png', buffer});
      await tab.getByRole('status').filter({hasText:'已補上原始檔。'}).waitFor();
      await tab.getByRole('link', {name:'開啟匯入的草稿'}).click();
      await tab.locator('.home-plan-source summary').click();
      await tab.getByRole('img', {name:'你上傳的原始平面圖', exact:true}).waitFor();
      assert.equal(await tab.locator('.whole-home-plan [data-opening]').count(), 4, '舊稿補圖後沿用原格局');
      await openHomes();
      await upload(backup);
      await tab.getByText(/已匯入「/).filter({hasNotText:'原始檔需要補上'}).waitFor();
      await tab.goto(base + '#layout-preview?project=' + backup.id);
      await tab.locator('.home-plan-source summary').click();
      const source = tab.getByRole('img', {name:'你上傳的原始平面圖', exact:true});
      await source.waitFor();
      const bytes = await source.evaluate(async image => Array.from(new Uint8Array(await fetch(image.src).then(response => response.arrayBuffer()))));
      assert.deepEqual(Buffer.from(bytes), buffer, '儲存失敗時下載的草稿可在另一個資料區還原原圖');
      const invalid = structuredClone(backup);
      invalid.id = 'overlapping-plan';
      const [first, second] = invalid.draft.homeModel.openings.filter(opening => opening.kind === 'door');
      Object.assign(second, {wall:first.wall, offset:first.offset, width:first.width});
      await openHomes();
      await upload(invalid);
      await tab.getByText('這個草稿的整戶圖面格式有誤，沒有匯入。', {exact:true}).waitFor();
      assert.equal(await tab.evaluate(async id => Boolean(await draftStore.read(id)), invalid.id), false);
    } finally {
      await restored.close();
      await page.evaluate(() => window.restorePlanWrites());
    }
    await page.getByRole('button', {name:'再存一次', exact:true}).click();
    await page.evaluate(() => draftStore.idle());
    await page.reload();
    await main.locator('.home-plan-source summary').click();
    await main.getByRole('img', {name:'你上傳的原始平面圖',exact:true}).waitFor();
    const original = await main.getByRole('img', {name:'你上傳的原始平面圖',exact:true}).evaluate(async image =>
      Array.from(new Uint8Array(await fetch(image.src).then(response => response.arrayBuffer()))));
    assert.deepEqual(Buffer.from(original), buffer);

    await say('我想規劃整戶');
    await title('你想規劃哪些房間？');
    await main.getByRole('textbox', {name:'哪些空間要一起規劃？',exact:true}).fill('兩間臥室、客廳');
    await button('畫整戶平面').click();
    await title('整戶的平面配置');
    assert.deepEqual(await roomChoices.getByRole('button').allTextContents(), ['臥室 1', '臥室 2', '客廳']);
  });

  await step('01d 既有範例的風格與資料流程', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.goto(base + '#idea?project=floorplan');
    await title('你心中的家，長什麼樣？');
    await button('主臥').click();
    assert.equal(await button('主臥').getAttribute('aria-pressed'), 'true');
    await button('客廳').click();
    await main.getByRole('textbox', {name:'說說你想要的家'}).fill('米白橡木，客廳要很安靜');
    await link(/沒什麼想法？看幾張參考/).click();
    await title('挑選室內風格');
    await main.getByText('用參考圖找出你喜歡的風格。', {exact:true}).waitFor();
    for (const name of ['略過', '喜歡']) {
      assert.equal((await button(name).innerText()).trim(), name, '投票按鈕顯示可讀標籤');
    }
    await snap('page-refine');
    // The same deck for a sample home: a drag moves to the next card, the buttons too, and the sentence counts.
    const firstPhoto = await main.locator('.swipe-card[data-top] img').getAttribute('src');
    const card = await main.locator('.swipe-card[data-top]').boundingBox();
    await drag(card.x + card.width / 2, card.y + card.height / 2, 150, 0);
    await main.locator('.swipe-heading').getByText('2／9', {exact:true}).waitFor();
    assert.notEqual(await main.locator('.swipe-card[data-top] img').getAttribute('src'), firstPhoto);
    await button('略過').click();
    await button('略過').click();
    assert.equal(await main.locator('.swipe-leaning').textContent(), '目前偏好：靜謐橡木');
    await button('就選這個風格').click();
    await title('靜謐橡木');
    assert.ok(await main.locator('.swipe-result-card h1').evaluate(node => node === document.activeElement),
      '選定後焦點移到結果的風格標題');
    await button('幫我設計成我的空間').click();
    await title('你家的空間');
    await main.getByText('米白橡木，客廳要很安靜').waitFor();
  });

  await step('02 解析中＋問屋型', async () => {
    await upload('建商平面圖.pdf');
    await title('準備範例空間條件');
    assert.equal(await route(), 'scanning');
    await main.getByText('已選平面圖：建商平面圖.pdf').waitFor();
    assert.equal(await main.locator('.scan-step[data-state="已完成"]').count(), 5);
    await main.getByText('只影響報價怎麼算，不答也能繼續。').waitFor();
    await button(/^中古屋/).click();
    assert.equal(await button(/^中古屋/).getAttribute('aria-pressed'), 'true');
  });

  await step('03 空間條件（讀圖）與拍照引導', async () => {
    await link('確認範例空間').click();
    await title('確認範例空間條件');
    await firstScreen('看 3D 與初步報價');
    await main.getByText('範例平面・8 個空間・約 32.5 坪').waitFor();
    await main.getByText('空間條件 72%').waitFor();
    assert.equal(await main.locator('.plan-float-pin').count(), 4, '平面圖須有 4 個狀態標記');
    await button('待補 2').click();
    assert.equal(await main.locator('.detail-rows li').count(), 2);
    await button('全部 6').click();
    assert.equal(await main.locator('.detail-rows li').count(), 6);
    await link('＋ 再拍幾張').click();
    await main.locator('.camera-shell').waitFor();
    await main.locator('.camera-shutter').click();
    await main.locator('.camera-shutter').click();
    await main.getByText('手機往上抬一點，把天花板和樑拍進來。').waitFor();
    await link('拍完了').click();
    await title('準備範例空間條件');
    await link('確認範例空間').click();
    await title('確認範例空間條件');
    await main.getByText(/補充照片（僅記錄檔名）/).waitFor();
    await main.locator('details.cost-details summary').click();
    await main.getByText('目前來源：平面圖（建商平面圖.pdf）').waitFor();
  });

  await step('04 推薦風格', async () => {
    const id = new URL(page.url()).hash.split('project=')[1];
    await page.goto(base + '#style?project=' + id);
    await title('我先推薦三個方向');
    const options = main.getByRole('group', {name:'風格方向'}).locator('button strong');
    assert.deepEqual(await options.allTextContents(), ['A 靜謐橡木', 'B 霧灰', 'C 墨綠']);
    await button(/^B 霧灰/).click();
    await link('用 B 預覽成品與報價').waitFor();
    await button(/^C 墨綠/).click();
    await link('用 C 預覽成品與報價').waitFor();
    await button(/^A 靜謐橡木/).click();
    await link('用 A 預覽成品與報價').waitFor();
    await firstScreen('用 A 預覽成品與報價');
  });

  await step('04b 一句話微調', async () => {
    await link('都不像').click();
    await title('都不像？說一句話，或丟幾張你喜歡的圖。');
    await button('淺色地板').click();
    assert.equal(await button('淺色地板').getAttribute('aria-pressed'), 'true');
    await link('看成品與示意報價').waitFor();
    await link('回到三個推薦').click();
    await title('我先推薦三個方向');
  });

  await step('05 生成 3D', async () => {
    await page.emulateMedia({reducedMotion:'no-preference'});
    const id = new URL(page.url()).hash.split('project=')[1];
    await page.goto(base + '#read?project=' + id);
    await link('看 3D 與初步報價').click();
    await title('正在準備範例預覽');
    await title('範例預覽已準備好');
    assert.equal(await route(), 'generating');
    assert.equal(await main.locator('.gen-pop').count(), 3, '生成頁須有 3 張浮動驗證卡');
    assert.equal(await main.locator('.scan-step[data-state="已完成"]').count(), 4);
    const fill = main.locator('.anim-bar span');
    assert.equal(await main.getByRole('progressbar').getAttribute('aria-valuenow'), '100');
    await main.locator('.gen-after').evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)));
    assert.equal(await fill.evaluate(node => node.getAnimations().some(animation => animation.effect.getTiming().iterations === Infinity)), false);
    assert.equal(await main.locator('.gen-after').evaluate(node => getComputedStyle(node).clipPath), 'inset(0px)');
    await main.locator('.gen-beam').waitFor({state:'hidden'});
    await page.emulateMedia({reducedMotion:'reduce'});
  });

  await step('06 你家的樣子＋報價', async () => {
    await link('看成品與報價').click();
    await title('客廳・靜謐橡木');
    const quote = await main.locator('.price').first().textContent();
    assert.match(quote, /^\d+–\d+ 萬$/);
    assert.notEqual(quote, '26–48 萬', '中古屋的報價要含基礎工程');
    await button('平面').click();
    await main.locator('.room-preview img.reference-plan').waitFor();
    await button('實景').click();
    await button('剖面').click();
    await main.getByRole('img', {name:/窗牆剖面/}).waitFor();
    await button('3D').click();
    await main.locator('.reference-stage canvas').waitFor({timeout:30000});
    if (mobile) {
      const tabs = await main.locator('.view-modes').boundingBox();
      const dimensions = await main.locator('.reference-meta').boundingBox();
      assert.ok(tabs.y >= dimensions.y + dimensions.height, '手機 3D 選單不能遮住尺寸');
    }
    const roomPicker = main.getByRole('combobox', {name:'換房間'});
    await roomPicker.selectOption('2');
    await title('廚房・靜謐橡木');
    await roomPicker.selectOption('0');
    await title('客廳・靜謐橡木');
    await link(/消防法規/).waitFor();
    await link(/建築法規/).waitFor();
    await link(/風水/).waitFor();
    await link('訂閱，解鎖完整設計').waitFor();
    await main.locator('details.cost-details summary').click();
    await firstScreen('進到這個家');
    await firstScreen('訂閱，解鎖完整設計');
    await link(/消防法規/).click();
    await title('選一個方案');
    await main.getByRole('link', {name:'關閉方案與價格'}).click();
    await title('客廳・靜謐橡木');
  });

  await step('07 這個家（未解鎖）', async () => {
    await link('進到這個家').click();
    await title('你家・客廳');
    // WP5: the home opens on its own 3D, with one main action; no progress of the first visit, no locked cards.
    await main.locator('.hub-stage .room-preview[data-view="等角"] .reference-stage.model').waitFor();
    await page.waitForFunction(() => document.querySelector('.hub-stage .reference-stage')?.dataset.ready, null, {timeout:20000});
    assert.equal(await main.locator('.hub-journey, .focused-phases, .addon-card, .hub-tune').count(), 0);
    assert.equal(await page.locator('.phase-compact, nav.rail:not([hidden])').count(), 0, '單案頁沒有前段進度條與側欄');
    assert.deepEqual(await main.locator('.primary').allTextContents(), ['解鎖完整設計']);
    await firstScreen('解鎖完整設計');
    assert.equal(new URL(await link('解鎖完整設計').evaluate(node => node.href)).hash.split('?')[0], '#unlock');
    assert.equal(new URL(await link('回我的家').evaluate(node => node.href)).hash, '#homes');
    assert.equal(await link('回首頁').getAttribute('href'), '#entry');
    await button('我的帳號選單').click();
    await main.getByRole('menuitem', {name:'我的家', exact:true}).waitFor();
    await page.keyboard.press('Escape');
    assert.deepEqual(await main.locator('.hub-links > a').allTextContents(), ['家具與材質', '毛胚到完成', '整戶']);
    await main.locator('.hub-more summary').click();
    const targets = await main.locator('.hub-more-list a').evaluateAll(nodes => nodes.map(node => node.textContent + ' ' + new URL(node.href).hash.slice(1).split('?')[0]));
    assert.deepEqual(targets, ['法規細評・解鎖後 unlock', '風水評估・解鎖後 unlock', '生活測驗・解鎖後 unlock']);
    await main.locator('.hub-more summary').click();
    if (!mobile) assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 2), '桌機「這個家」須完全一屏看完');
  });

  await step('加值 家具與材質', async () => {
    await link(/^家具與材質/).click();
    // D1: the header of every add-on page, then the product card. The title says these are samples.
    await title('單椅的規格示例');
    assert.doesNotMatch(await main.locator('[data-panel="materials"]').innerText(), /真的買得到/);
    assert.equal(await main.locator('.addon-bar .back-link').textContent(), '‹ 回你的家');
    assert.equal(await main.locator('.addon-bar .pill').textContent(), '加值');
    assert.equal(await main.locator('[data-panel="materials"] .eyebrow').count(), 0);
    await main.getByText('點任何家具或材質，看它是哪一款', {exact:false}).waitFor();
    await snap('page-materials');
    // The chair in the room is the illustrative one: no product stands in for it, so there is no product picture (and no
    // room photo in its place) and the catalogue's fields are placeholders.
    const card = main.locator('.product-spotlight');
    const meta = card.locator('.spot-meta');
    assert.equal(await card.locator('img').count(), 0, '示意款沒有商品圖，也不用房間照片代替');
    assert.equal(await card.locator('.no-product-picture').textContent(), '示意款・沒有商品圖');
    assert.match(await meta.locator('b').textContent(), /^\[品牌・型號\] /);
    assert.deepEqual(await meta.locator('small').allTextContents(), ['寬 68 × 深 72 × 高 76 公分・柚木＋絨布', '交期 [天數]・庫存 [狀態]']);
    assert.equal(await meta.locator('.spot-price').textContent(), 'NT$ [價格]');
    assert.equal(await main.locator('.sample-note').textContent(), '樣品資料，不是可購買的商品。報價是示意。');
    assert.match(await main.locator('.stage-quote').innerText(), /示意/, '圖上的報價標成示意');
    assert.deepEqual(await main.locator('.spec-row').evaluateAll(rows => rows.map(row => row.lastChild.textContent)), ['[型號]', '[板材]', '[板材]', '[型號]']);
    // 換一款 offers trial products that fit this room: each with the picture of its own model, its name, material, size and price.
    const options = main.getByRole('group', {name:'換一款'});
    const cheaper = options.getByRole('button', {name:/^省一點：換成/}), better = options.getByRole('button', {name:/^好一點：換成/});
    await cheaper.waitFor({timeout:15000});
    const amounts = text => text.match(/\d+(?:\.\d+)?/g).map(Number);
    const baselineQuote = amounts(await main.locator('.stage-quote strong').textContent());
    const offered = async option => ({picture:await option.locator('img').getAttribute('src'), lines:await option.locator('b, small').allTextContents()});
    const first = await offered(cheaper);
    assert.match(first.picture, /^\.\/imagery\/catalog\/mock-chair-0[1-8]\.webp$/, '商品圖來自該商品的模型');
    assert.equal(first.lines[0], '省一點');
    assert.match(first.lines[2], /^\d+ × \d+ × \d+ mm$/);
    assert.match(first.lines[3], /^NT\$ [\d,]+$/);
    assert.equal(await options.getByRole('button', {pressed:true}).getAttribute('aria-label'), '現在這款：磚紅休閒椅');
    // Putting one in is checked on a home of the user's own, in the step 「D1 換款連動…」: this sample home is used by the steps below.
    assert.equal(await link('換好了，更新報價').count(), 1);
    await link('‹ 回你的家').click();
    await title('你家・客廳');
  });

  await step('加值 毛胚到完成', async () => {
    await link(/^毛胚到完成/).click();
    await title('往下捲，家一步一步長出來');
    await main.locator('.compare-handle').waitFor();
    await main.getByText('同一個鏡位、同一道日光。拉中間的把手，或往下捲。', {exact:true}).waitFor();
    await snap('page-compare');
    const steps = main.getByRole('group', {name:'施工階段'}).getByRole('button');
    assert.deepEqual(await steps.locator('b').allTextContents(), ['毛胚', '地坪與牆面', '木作與櫃體', '家具與軟裝', '燈光']);
    const pressed = () => steps.evaluateAll(nodes => nodes.findIndex(node => node.getAttribute('aria-pressed') === 'true'));
    const pictures = () => main.locator('.compare-stage img').evaluateAll(images => images.map(image => image.getAttribute('src')));
    const frame = async () => { const {width, height} = await main.locator('.compare-stage').boundingBox(); return {width, height}; };
    assert.equal(await pressed(), 4, '打開時是完成的樣子');
    assert.equal(await main.locator('.compare-tag-r').textContent(), '完成');
    const [bare] = await pictures();
    const box = await frame();
    // Scrolling down walks through the five steps in order; the bare side and the frame (the camera) never change.
    const scrollDown = async () => {
      if (mobile) {
        const index = await pressed();
        await page.evaluate(next => {
          const list = document.querySelector('.stage-steps');
          let node = list;
          while (node && !(node.scrollHeight - node.clientHeight > 24 && /auto|scroll/.test(getComputedStyle(node).overflowY))) node = node.parentElement;
          const scroller = node ?? document.scrollingElement;
          // The first step sits just below the top, so that opening the page (finished, at the top) and scrolling starts the walk.
          scroller.scrollTop = Math.max(2, (scroller.scrollHeight - scroller.clientHeight) * next / 4);
        }, index === 4 ? 0 : index + 1);
      } else {
        await main.locator('.stage-steps').hover();
        await page.waitForTimeout(400);   // one step per turn of the wheel
        await page.mouse.wheel(0, 120);
      }
    };
    const seen = [];
    for (const expected of [0, 1, 2, 3, 4]) {
      await scrollDown();
      await page.waitForFunction(index => [...document.querySelectorAll('.stage-step-btn')].findIndex(node => node.getAttribute('aria-pressed') === 'true') === index, expected);
      const [before, after] = await pictures();
      assert.equal(before, bare, '毛胚那一側不變');
      assert.deepEqual(await frame(), box, '畫面框不變');
      seen.push(after);
    }
    assert.equal(new Set(seen).size, 5, '五步各有自己的畫面');
    assert.equal(seen[0], bare, '第一步是毛胚');
    await steps.nth(1).click();
    assert.equal(await pressed(), 1);
    assert.equal(await main.locator('.compare-tag-r').textContent(), '地坪與牆面');
    await steps.nth(4).click();
    // v120 F2: 看初步報價 lands on the result with its quote open.
    await link('看初步報價').click();
    // A project's result opens its quote sheet; the example's result opens its cost details.
    await page.locator('dialog[open]:has(#result-quote-title), [data-panel="result"] .cost-details[open]').first().waitFor();
    if (await page.getByRole('dialog', {name:'報價明細'}).count()) await button('‹ 回 3D').click();
    await page.goBack();
    await main.getByRole('group', {name:'施工階段'}).waitFor();
    await link(mobile ? '‹ 回你的家' : '回你的家').click();
    await title('你家・客廳');
  });

  await step('各房間五個施工階段與比較拖曳', async () => {
    const roomNames = ['客廳', '餐廳', '廚房', '客衛', '主臥', '主衛', '次臥 1', '次臥 2'];
    for (const room of roomNames) {
      await main.getByRole('group', {name:'房間', exact:true}).getByRole('button', {name:room, exact:true}).click();
      await link(/^毛胚到完成/).click();
      const slider = main.getByRole('slider', {name:'毛胚與完成比較拉桿'});
      const frame = main.locator('.compare-stage');
      const stageButtons = main.getByRole('group', {name:'施工階段'}).getByRole('button');
      await slider.waitFor();   // .all() does not wait for the hash-change render
      const roomImages = new Set();
      for (const [index, stageButton] of (await stageButtons.all()).entries()) {
        await stageButton.click();
        assert.equal(await stageButton.getAttribute('aria-pressed'), 'true');
        assert.equal(await stageButton.evaluate(node => node === document.activeElement), true, '切換階段應保留按鈕焦點');
        const image = await frame.locator('img').evaluateAll(async images => {
          await Promise.all(images.map(image => image.decode()));
          return images.map(({naturalWidth, naturalHeight, currentSrc}) => [naturalWidth, naturalHeight, currentSrc]);
        });
        for (const [width, height] of image) assert.ok(width >= 1250 && height >= 1024, room + ' 施工圖解析度不足');
        if (index === 0) assert.equal(image[0][2], image[1][2], room + ' 毛胚應相同');
        roomImages.add(image[1][2]);
      }
      assert.equal(roomImages.size, 5, room + ' 應有五個不同階段');
      await slider.scrollIntoViewIfNeeded();
      const box = await slider.boundingBox();
      const start = Number(await slider.inputValue());
      const from = {x:Math.round(box.x + box.width * start / 100), y:Math.round(box.y + box.height / 2)};
      const toX = Math.round(box.x + box.width * (start < 50 ? 0.75 : 0.25));
      if (mobile) {
        const session = await context.newCDPSession(page);
        await session.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[from]});
        await session.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x:toX, y:from.y}]});
        await session.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
        await session.detach();
      } else {
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(toX, from.y, {steps:5});
        await page.mouse.up();
      }
      assert.ok(Math.abs(Number(await slider.inputValue()) - start) > 15, room + ' 拉桿應隨拖曳移動');
      await link(mobile ? '‹ 回你的家' : '回你的家').click();
    }
    await main.getByRole('group', {name:'房間', exact:true}).getByRole('button', {name:'客廳', exact:true}).click();

    // The current wireframe has no layout toggle. Check the retained alternate asset paths in the built site.
    const alternate = await page.evaluate(async () => {
      const {roomScene, stages} = await import('/room-scenes.js');
      return Promise.all(stages.map(async (_, index) => {
        const img = new Image();
        img.src = roomScene(2, index, true);
        await img.decode();
        return {url:img.src, width:img.naturalWidth, height:img.naturalHeight};
      }));
    });
    assert.equal(new Set(alternate.map(({url}) => url)).size, 5);
    assert.ok(alternate.every(({url, width, height}) => url.includes('hq-open-kitchen-') && width >= 1250 && height >= 1250));
  });

  await step('補充 整戶', async () => {
    await link('整戶').click();
    await title('一間一間看，整戶一起算');
    await snap('page-whole');
    // D3: the whole-home range is the sum of the rooms' ranges.
    const ranges = await main.locator('.whole-room-row span').evaluateAll(nodes => nodes.map(node => node.textContent.match(/\d+/g).map(Number)));
    assert.equal(ranges.length, 8);
    assert.deepEqual((await main.locator('.whole-total-box strong').textContent()).match(/\d+/g).map(Number),
      [0, 1].map(side => ranges.reduce((sum, range) => sum + range[side], 0)), '整戶合計須等於各房報價加總');
    assert.equal(await link('解鎖精修與施工').count(), 1);
    await button('下一間：餐廳').click();
    await button('下一間：廚房').waitFor();
    await button('客廳').click();
    await link('‹ 回你的家').click();
    await title('你家・客廳');
  });

  await step('八房的等角、單室平面、尺寸與照片標示一致', async () => {
    const roomNames = ['客廳', '餐廳', '廚房', '客衛', '主臥', '主衛', '次臥 1', '次臥 2'];
    for (const room of roomNames) {
      await main.getByRole('group', {name:'房間', exact:true}).getByRole('button', {name:room, exact:true}).click();
      await viewMode('平面').click();
      const plan = main.getByRole('group', {name:room + '空間參考'});
      const planImage = plan.locator('img.reference-plan');
      const planSource = await planImage.getAttribute('src');
      const dimensions = await plan.locator('.reference-dimensions').textContent();
      assert.match(dimensions, /^\d+ × \d+ × \d+ mm$/);
      await planImage.evaluate(image => image.decode());
      const tabs = await main.getByRole('group', {name:'房間檢視'}).boundingBox();
      assert.ok(tabs.height <= 56 && tabs.width <= 250, room + ' 檢視選單不可擋住平面');
      await viewMode('等角').click();
      await plan.and(main.locator('[data-ready="true"]')).locator('canvas').waitFor({timeout:30000});
      assert.equal(await plan.locator('.reference-dimensions').textContent(), dimensions);
      assert.equal(await planImage.getAttribute('src'), planSource);
      await viewMode('實景').click();
      await main.getByRole('img', {name:room + '・風格參考照', exact:true}).waitFor();
    }
    await main.getByRole('group', {name:'房間', exact:true}).getByRole('button', {name:'客廳', exact:true}).click();
  });

  await step('未解鎖不能直接進付費頁', async () => {
    const id = new URL(page.url()).hash.split('project=')[1];
    for (const name of ['edit', 'own', 'quiz', 'compliance', 'feng', 'drawings', 'team', 'sent', 'notices', 'unlocked']) {
      await page.goto(base + '#' + name + '?project=' + id);
      await title('選一個方案');
    }
  });

  await step('08 解鎖與解鎖完成', async () => {
    await main.getByText(/試玩不收費，也不會建立訂閱/).waitFor();
    if (mobile) {
      await button('專業').click();
      await button('試玩專業').waitFor();
      await button('進階').click();
    }
    await button('年繳').click();
    await main.locator('.pricing-card.featured').getByText('待定', {exact:true}).waitFor();
    await button('月繳').click();
    await main.locator('.pricing-card.featured').getByText('NT$200–300', {exact:true}).waitFor();
    await snap('page-pricing');
    await openPaid({closeLayer:false});
    assert.equal(await route(), 'edit', 'C2: the plan opens straight into the editor');
    await page.locator('.opened-layer').getByRole('heading', {name:'已打開', exact:true}).waitFor();
    await page.locator('.opened-layer').getByRole('button', {name:'開始編輯', exact:true}).click();
  });

  await step('09 這個家（已解鎖）', async () => {
    await link('回這個家').click();
    await title('你家・客廳');
    // Unlocked: the paid reviews are open from this home, and the one main action is 繼續編輯.
    assert.deepEqual(await main.locator('.hub-links > a').allTextContents(), ['家具與材質', '毛胚到完成', '整戶', '法規細評', '風水評估', '生活測驗']);
    assert.equal(await main.locator('.hub-more').count(), 0);
    assert.equal(await link(/^解鎖施工圖/).count(), 0);
    assert.deepEqual(await main.locator('.primary').allTextContents(), ['繼續編輯']);
    await firstScreen('繼續編輯');
  });

  await step('10 編輯你的家：換、加、拿掉、復原', async () => {
    await link(/^繼續編輯/).click();
    await title('單椅');
    assert.equal(await route(), 'edit');
    assert.doesNotMatch(await main.innerText(), /示意圖不會更新|於示意版固定/);
    await main.getByRole('group', {name:'編輯畫面'}).getByRole('button', {name:'照片', exact:true}).click();
    assert.equal(await main.locator('.edit-spot').count(), 4, '參考照片須有 4 個熱點');
    await button('選茶几').click({timeout:2000});
    await title('茶几');
    await pickPiece('單椅');
    await title('單椅');
    const quote = main.locator('.quote-fold .stage-quote');
    const before = await quote.textContent();
    assert.equal(await rowsChanged(), 0);
    await main.getByRole('group', {name:'單椅的材質'}).getByRole('button', {name:/^墨綠絨布/}).click();
    assert.equal(await rowsChanged(), 1);
    assert.notEqual(await quote.textContent(), before, '換款後報價要變');
    await button('選沙發').click();
    await title('沙發');
    await main.getByRole('group', {name:'沙發的材質'}).getByRole('button', {name:/^霧灰布/}).click();
    assert.equal(await rowsChanged(), 2);
    await button('復原：沙發').click();
    assert.equal(await rowsChanged(), 1);
    await button('拿掉').click();
    await button('拿掉沙發').click();
    assert.equal(await rowsChanged(), 2);
    const stepsBeforeUndo = await main.locator('.history-count').textContent();   // 「紀錄」 shows the step count (was 「第 N 版」)
    await button('復原：沙發').click();
    assert.equal(await rowsChanged(), 1);
    assert.notEqual(await main.locator('.history-count').textContent(), stepsBeforeUndo, '復原拿掉要進新的一步');
    const sofaMaterials = main.getByRole('group', {name:'沙發的材質'});
    await sofaMaterials.scrollIntoViewIfNeeded();
    await sofaMaterials.locator('.swatch-btn').nth(1).click();
    await button('復原：沙發').click();
    await (await askBox()).fill('單椅換磚紅');
    await sendEdit();
    await main.locator('.ai-preview button.primary').click();
    assert.equal(await rowsChanged(), 0);
    await openAdd();
    await button('＋ 立燈').click();
    assert.equal(await rowsChanged(), 1);
    await main.getByText(/加一個立燈。.*報價 ＋/).waitFor();
    await button('復原上一步').click();
    assert.equal(await rowsChanged(), 0);
    await button('重做').click();
    assert.equal(await rowsChanged(), 1);
    await main.getByRole('group', {name:'編輯畫面'}).getByRole('button', {name:'平面', exact:true}).click();
  });

  await step('10b 放你自己的家具（寬深高檢查）', async () => {
    await panelTab('選中');
    await button('換一款').click();
    await link(/^放你自己的/).click();
    await title('放你自己的家具');
    const fitStatus = main.locator('.own-fit');
    await fitStatus.filter({hasText:/^放得下/}).waitFor();
    await main.getByLabel('高（公分）').fill('300');
    await fitStatus.filter({hasText:/^放不下：高度超過天花板高度/}).waitFor();
    assert.equal(await button('放進我家').isDisabled(), true);
    await main.getByLabel('高（公分）').fill('76');
    await main.getByLabel('深（公分）').fill('250');
    await fitStatus.filter({hasText:/^放不下：走道不足/}).waitFor();
    assert.equal(await button('放進我家').isDisabled(), true);
    await main.getByLabel('深（公分）').fill('72');
    await fitStatus.filter({hasText:/^放得下/}).waitFor();
    await main.locator('.furniture-sketch summary').click();
    const canvasBox = await main.locator('.furniture-sketch canvas').boundingBox();
    await page.mouse.move(canvasBox.x + 25, canvasBox.y + 25);
    await page.mouse.down();
    await page.mouse.move(canvasBox.x + 70, canvasBox.y + 50, {steps:4});
    await page.mouse.up();
    await button('放進我家').click();
    await main.getByText(/屋主自備・附手繪/).waitFor();
    await main.locator('.edited-rows').getByText('你自己的家具').waitFor();
  });

  await step('加值 法規細評', async () => {
    const rowsBeforeAdopt = await rowsChanged();
    await checkLink(0);
    await title('逐條檢核，附來源');
    // N65: the pins are the numbers of the list that is shown (at most three), so 1 on the plan is 1 in the list.
    const shownChecks = await main.locator('.check-result').count();
    assert.ok(shownChecks > 0);
    assert.equal(await main.locator('.plan-float-pin').count(), Math.min(3, shownChecks), '法規平面圖的標記對應清單編號');
    // D4: three groups, the first one with anything in it is open; every finding names its source with the clause placeholder.
    const groups = main.getByRole('group', {name:'法規篩選'}).getByRole('button');
    assert.deepEqual((await groups.allTextContents()).map(text => text.replace(/ \d+$/, '')), ['要處理', '待補', '沒問題']);
    assert.deepEqual(await main.getByRole('group', {name:'法規篩選'}).getByRole('button', {pressed:true}).allTextContents().then(list => list.map(text => text.replace(/ \d+$/, ''))), ['要處理']);
    const sources = await main.locator('.check-result .check-body > small').allTextContents();
    assert.ok(sources.length > 0 && sources.every(text => /^來源：.+・\[條號\]$/.test(text)), '每條附來源與 [條號] 佔位：' + sources);
    assert.deepEqual(await main.locator('[data-panel="compliance"] :is(.addon-bar, .panel-footer) a').evaluateAll(nodes =>
      nodes.map(node => new URL(node.href).hash.slice(1).split('?')[0])), ['edit', 'edit', 'edit'], '返回鍵都回編輯');
    await button('採納，回編輯套用：不動天花板，減少申請需求').click();
    assert.equal(await route(), 'edit');
    await editorShown();
    assert.equal(await rowsChanged(), rowsBeforeAdopt + 1, '採納後改動清單多一列');
    await checkLink(0);
    // The list stays on the group that was open; what is missing is under 待補.
    await button(/^待補 \d+$/).click();
    await main.getByLabel('你家在第幾樓？').fill('8');
    await button('儲存樓層並重查').click();
    // 範例資料的 4 項，加上依家具配置的走道（沒問題）與防焰地毯（缺建物總樓層，待補）
    await main.getByText(/^要處理 0・待補 1・待覆核 [12]・沒問題 [34]$/).waitFor();
    await main.locator('.check-result h3').filter({hasText:/^防焰地毯/}).waitFor();
    await link('回編輯').click();
  });

  await step('加值 風水評估', async () => {
    // The step before ends on 「回編輯」: count the editor's rows once it has drawn, not the page that was left.
    await editorShown();
    const rowsBeforeFeng = await rowsChanged();
    await checkLink(1);
    await title('逐項檢查與建議');
    const fit = await planFit();
    assert.ok(fit.inside, '整戶平面圖須留在畫布內');
    assert.ok(fit.canvas >= .6, '整戶平面圖須至少佔畫布寬度 60%，實際 ' + fit.canvas.toFixed(2));
    assert.equal(await main.getByText('是否需要申請', {exact:false}).count(), 0);
    // D5: the same three groups, sources with the item placeholder, the note on what feng shui is, and every way back to the editor.
    assert.deepEqual((await main.getByRole('group', {name:'風水篩選'}).getByRole('button').allTextContents()).map(text => text.replace(/ \d+$/, '')), ['要處理', '沒問題', '待補']);
    const fengSources = await main.locator('.check-result .check-body > small').allTextContents();
    assert.ok(fengSources.length > 0 && fengSources.every(text => /^來源：.+・\[項目\]$/.test(text)), '每條附來源與 [項目] 佔位：' + fengSources);
    await main.getByText('風水是傳統習俗的參考，不是安全或法規判定。', {exact:false}).waitFor();
    assert.deepEqual(await main.locator('[data-panel="feng"] :is(.addon-bar, .panel-footer) a').evaluateAll(nodes =>
      nodes.map(node => new URL(node.href).hash.slice(1).split('?')[0])), ['edit', 'edit', 'edit'], '返回鍵都回編輯');
    await button('採納，回編輯套用：玄關加屏風櫃').click();
    assert.equal(await route(), 'edit');
    await editorShown();
    const feedback = main.locator('.edit-review-status');
    await feedback.waitFor();
    assert.ok(await feedback.evaluate(node => {
      const rect = node.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(node);
      const text = [...range.getClientRects()];
      return document.activeElement === node && rect.top >= 0 && rect.bottom <= window.innerHeight &&
        text.length && text.every(line => [.1, .5, .9].every(offset =>
          node.contains(document.elementFromPoint(line.left + line.width * offset, line.top + line.height / 2))));
    }), '採納後首次回到編輯，工具不遮住結果，且結果取得焦點');
    assert.equal(await rowsChanged(), rowsBeforeFeng + 1, '採納後改動清單多一列');
    await checkLink(1);
    await button('不處理：床頭靠窗').click();
    await button('改回要處理：床頭靠窗').click();
    // The findings are in three groups; a finding moves to another group when its answer changes its result.
    const shownIn = async target => {
      for (const group of [null, '要處理', '待補', '沒問題']) {
        if (group) await main.getByRole('group', {name:'風水篩選'}).getByRole('button', {name:new RegExp('^' + group + ' \\d+$')}).click();
        if (await target.count()) return target;
      }
      return target;
    };
    await (await shownIn(button('是：站在大門口，看得到廁所門嗎？'))).click();
    await (await shownIn(button('採納，回編輯套用：廁所門加門簾，平時關門'))).click();
    assert.equal(await route(), 'edit');
    await checkLink(1);
    await (await shownIn(main.getByText('已加門簾擋住廁所門。'))).waitFor();
    await (await shownIn(main.getByLabel('大門朝向（度）'))).fill('180');
    await main.getByLabel('入住或大修年份').fill('2018');
    await button('儲存並重算').click();
    await (await shownIn(main.getByText('坐子向午', {exact:false}).first())).waitFor();
    await main.getByRole('table', {name:'8運飛星盤，上南下北'}).waitFor();
    await main.getByLabel('或選大約方位').selectOption({label:'東'});
    await main.getByText('依大約方位（大門朝東）估算', {exact:false}).waitFor();
    await main.getByText('大約方位只能確定宅卦', {exact:false}).waitFor();
    // 模擬手機指南針：拿穩朝 187°（Android 的 alpha 逆時針）。
    await button('用手機量').click();
    await page.evaluate(async () => {
      for (let i = 0; i < 25; i++) {
        window.dispatchEvent(new DeviceOrientationEvent('deviceorientationabsolute', {alpha:173, beta:0, gamma:0, absolute:true}));
        await new Promise(done => setTimeout(done, 100));
      }
    });
    await main.getByText('已量到 187°（磁北，同羅盤）。').waitFor();
    await main.getByRole('table', {name:'8運飛星盤，上南下北'}).waitFor();
    await main.getByLabel('納入風水').click();
    await main.getByText('已略過風水，這一版不檢查。').waitFor();
    await main.getByLabel('納入風水').click();
    await link('回編輯').click();
  });

  await step('加值 生活測驗與人格結果', async () => {
    // The step before ends on 「回編輯」: count the editor's rows once it has drawn, not the page that was left.
    await editorShown();
    const rows = await rowsChanged();
    await link('回這個家').click();
    await link(/^生活測驗/).click();
    await title('回到家第一件事？');
    assert.equal(await button('下一關：怎麼煮').isDisabled(), true);
    await button(/^東西先放好/).click();
    await button('下一關：怎麼煮').click();
    await button(/^天天煮，還會一起煮/).click();
    await button('下一關：怎麼收').click();
    await button(/^都藏起來/).click();
    await button('下一關：怎麼睡').click();
    await button(/^怕光也怕吵/).click();
    await button('下一關：誰會來').click();
    // D6: no result before the fifth stage is answered, also when the result page is opened directly.
    assert.equal(await button('看測驗結果').isDisabled(), true);
    await main.getByText('測驗只問你怎麼生活，不會動格局。', {exact:true}).waitFor();
    await page.goto(page.url().replace('#quiz', '#profile'));
    await title('誰會來家裡？');
    assert.equal(await route(), 'quiz');
    assert.equal(await main.locator('.profile-personality').count(), 0, '沒答完不出結果');
    await button(/^以家人為主/).click();
    await link('看測驗結果').click();
    await main.getByRole('heading', {name:'窩居料理派'}).waitFor();
    await main.getByText(/^測驗完成・5／5 關・格局還沒動/).waitFor();
    assert.equal(await button('分享人格').count(), 1);
    await main.locator('.trait-bar').first().waitFor();   // count() does not wait for the render
    assert.equal(await main.locator('.trait-bar').count(), 4);
    const cookingAnswer = main.getByText(/需要大檯面，兩個人站得開/);
    assert.ok(await cookingAnswer.evaluate(answer => {
      const row = answer.closest('li').getBoundingClientRect();
      const text = document.createRange();
      text.selectNodeContents(answer);
      return Array.from(text.getClientRects()).every(line => line.right <= Math.min(row.right, innerWidth) + 1);
    }), '長答案應完整留在結果卡內');
    await button('把偏好帶去編輯').click();
    assert.equal(await route(), 'edit');
    await editorShown();
    assert.equal(await rowsChanged(), rows);
  });

  await step('12 施工圖與估價明細', async () => {
    await link('改好了，出施工平面圖').click();
    await title('客廳示意施工圖');
    await main.locator('img.drawing').waitFor();
    if (mobile) await firstScreen('交給團隊做出來');
    assert.equal(await main.locator('.review-bars li[aria-current]').textContent(), '先畫好');
    await button('估價明細').click();
    await main.getByRole('heading', {name:'整戶估價明細（示意）'}).waitFor();
    await button('平面 3 張').click();
    await button('下載 PDF').waitFor();
  });

  await step('13 交給團隊', async () => {
    await link('交給團隊做出來').click();
    await title('找人把它做出來');
    if (mobile) {
      const firstTeam = await button(/^示意團隊 A/).boundingBox();
      assert.ok(firstTeam && firstTeam.y + firstTeam.height <= viewport.height, '選團隊須在首屏');
      const send = await button('建立本機交接預覽').boundingBox();
      assert.ok(send && send.y + send.height <= viewport.height, '送件須在首屏');
      const preview = button(/整份資料預覽/);
      await preview.click();
      await main.locator('.handover-card').first().waitFor();
      await preview.click();
    }
    assert.equal(await main.locator('.handover-card').count(), 4);
    await main.getByText('已選 0／3 組', {exact:true}).waitFor();
    assert.equal(await button('建立本機交接預覽').isDisabled(), true);
    await button(/^示意團隊 B/).click();
    await main.getByText('已選 1／3 組', {exact:true}).waitFor();
  });

  await step('14 送出完成、快照鎖定與 LINE 通知', async () => {
    await button('建立本機交接預覽').click();
    await title('交接預覽已建立');
    await snap('page-sent');
    const sentQuote = await main.locator('.stage-quote').textContent();
    await page.goBack();
    assert.equal(await button(/^示意團隊 C/).isDisabled(), true);
    const id = new URL(page.url()).hash.split('project=')[1];
    await page.goto(base + '#edit?project=' + id);
    await openAdd();
    await button('＋ 邊几').click();
    await page.goto(base + '#sent?project=' + id);
    assert.equal(await main.locator('.stage-quote').textContent(), sentQuote);
    await main.getByText('你之後已編輯到第', {exact:false}).waitFor();
    await link('看 LINE 通知長什麼樣').click();
    await title('LINE 通知長這樣');
    await snap('page-notices');
    assert.equal(await main.locator('.notice-list li').count(), 3);
    await link(/^打開看（目前第 \d+ 版）$/).waitFor();
    await button('選時段：本週六 10:00').click();
    await main.getByText('已選 本週六 10:00。這是示意，不會發送預約。').waitFor();
    await page.goto(base + '#team?project=' + id);
    await button('重設交接預覽').click();
    await page.goto(base + '#sent?project=' + id);
    await title('尚未建立交接預覽');
  });

  await step('移動家具同步到平面、3D 與圖面', async () => {
    const id = new URL(page.url()).hash.split('project=')[1];
    await page.goto(base + '#project?project=' + id);
    await viewMode('平面').click();
    const plan = main.locator('.reference-plan');
    const before = await plan.getAttribute('src');
    await page.goto(base + '#drawings?project=' + id);
    const beforeSheet = await main.locator('.cad-stage img').first().getAttribute('src');
    await page.goto(base + '#edit?project=' + id);
    await main.getByRole('group', {name:'編輯畫面'}).getByRole('button', {name:'平面', exact:true}).click();
    const piece = main.locator('[data-piece="sofa"]');
    await piece.focus();
    await piece.press('Enter');
    const planZoom = main.getByLabel('平面編輯縮放比例');
    await main.getByRole('button', {name:'放大平面', exact:true}).click();
    assert.equal(await planZoom.textContent(), '125%', 'the plan zoom button should enlarge the editor');
    if (mobile) {
      const viewport = main.locator('.plan-viewport');
      await viewport.scrollIntoViewIfNeeded();
    }
    {
      // QA: a zoomed plan stayed in the 720 px box of the 100% drawing, so it cropped the room while the canvas had room
      // to spare, and nothing could bring the cut-off part back. Zoomed, the plan fills the canvas; while the whole room
      // fits nothing is cut, and once it does not, dragging the empty plan pans it (and stops at the room's edge).
      const planViewport = main.locator('.plan-viewport');
      const viewBox = () => main.locator('.arrangement-stage svg').getAttribute('viewBox').then(text => text.split(' ').map(Number));
      const zoomedPlan = () => planViewport.evaluate(viewport => {
        const svg = viewport.querySelector('svg'), frame = viewport.getBoundingClientRect(), box = svg.getBoundingClientRect();
        const cut = [...svg.querySelectorAll('[data-piece], path, rect')].filter(node => {
          const r = node.getBoundingClientRect();
          return (r.width || r.height) && (r.left < frame.left - 1 || r.right > frame.right + 1 || r.top < frame.top - 1 || r.bottom > frame.bottom + 1);
        }).length;
        // An empty spot of the plan (not a piece, not a control laid over the canvas) to drag from.
        let spot = null;
        for (let y = frame.top + frame.height / 2; !spot && y < frame.bottom - 4; y += 6) for (let x = frame.left + frame.width / 2; !spot && x < frame.right - 4; x += 6) {
          const target = document.elementFromPoint(x, y);
          if (target && viewport.contains(target) && !target.closest('.move-piece')) spot = {x, y};
        }
        return {fills:Math.abs(frame.width - box.width) <= 1 && Math.abs(frame.height - box.height) <= 1, cut, pannable:viewport.classList.contains('pannable'), spot};
      });
      const at125 = await zoomedPlan();
      assert.ok(at125.fills, 'the zoomed plan must use the whole canvas, not the 100% drawing\'s box');
      if (!at125.pannable) assert.equal(at125.cut, 0, 'while the zoomed room fits the canvas, nothing of it is cut off');
      if (!at125.pannable) await main.getByRole('button', {name:'放大平面', exact:true}).click();
      const zoomed = await zoomedPlan();
      assert.ok(zoomed.pannable && zoomed.spot, 'at ' + await planZoom.textContent() + ' this room is larger than the canvas and can be panned');
      // Away from whichever room edges the view rests on: one of the two drags has room to move.
      const moved = [];
      for (const delta of [-30, 30]) {
        const {spot} = await zoomedPlan(), start = await viewBox();
        await drag(spot.x, spot.y, delta, delta);
        const panned = await viewBox();
        moved.push(Math.abs(panned[0] - start[0]) + Math.abs(panned[1] - start[1]));
      }
      assert.ok(Math.max(...moved) > 1, 'dragging the empty zoomed plan pans it');
      const {spot} = await zoomedPlan();
      await drag(spot.x, spot.y, 2 - spot.x, 2 - spot.y);   // far past the room's edge, to the corner of the screen
      const [x, y, w, h] = await viewBox();
      await button('符合畫面').click();
      const whole = await viewBox();
      // A pan stops at the whole-room view (the room and its dimension labels): it never drifts into empty canvas.
      const inside = (from, size, edge, span) => size >= span - 1 ? Math.abs(from + size / 2 - (edge + span / 2)) <= 1 : from >= edge - 1 && from + size <= edge + span + 1;
      assert.ok(inside(x, w, whole[0], whole[2]) && inside(y, h, whole[1], whole[3]),
        'a pan stops at the room: ' + [x, y, w, h].map(Math.round) + ' is outside ' + whole.map(Math.round));
      await main.getByRole('button', {name:'放大平面', exact:true}).click();
      assert.equal(await planZoom.textContent(), '125%');
    }
    // 前面步驟加的立燈、邊几會擋住沙發；先回到系統配置再測拖曳
    await resetAll();
    await piece.focus();
    await piece.press('Enter');
    await button('符合畫面').click();
    await button('放大平面').click();
    assert.equal(await planZoom.textContent(), '125%');
    // While it is dragged in a zoomed plan the piece stays under the pointer: 24 px of pointer travel is 24 px on screen.
    let planScale = await piece.evaluate(node => node.ownerSVGElement.getScreenCTM().a);
    if (Math.abs(planScale - 1) < .05) {
      await button('放大平面').click();
      planScale = await piece.evaluate(node => node.ownerSVGElement.getScreenCTM().a);
    }
    assert.ok(Math.abs(planScale - 1) >= .05, 'the drag preview check needs a plan scale other than 1 (got ' + planScale + ')');
    await piece.scrollIntoViewIfNeeded();
    {
      const rect = await piece.boundingBox(), frame = await main.locator('.plan-viewport').boundingBox();
      const x = (Math.max(rect.x, frame.x) + Math.min(rect.x + rect.width, frame.x + frame.width)) / 2;
      const y = (Math.max(rect.y, frame.y) + Math.min(rect.y + rect.height, frame.y + frame.height)) / 2;
      const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      if (touch) {
        await touch.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x,y}]});
        await touch.send('Input.dispatchTouchEvent', {type:'touchMove',touchPoints:[{x,y:y + 12}]});
        await touch.send('Input.dispatchTouchEvent', {type:'touchMove',touchPoints:[{x,y:y + 24}]});
      } else {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, y + 24, {steps:4});
      }
      await frames();
      const during = await piece.boundingBox();
      // Back to the start before letting go, so this check does not move the sofa.
      if (touch) {
        await touch.send('Input.dispatchTouchEvent', {type:'touchMove',touchPoints:[{x,y}]});
        await touch.send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
        await page.waitForTimeout(40);
      } else {
        await page.mouse.move(x, y, {steps:2});
        await page.mouse.up();
      }
      assert.ok(Math.abs(during.y - rect.y - 24) <= 1.5 && Math.abs(during.x - rect.x) <= 1.5,
        'at plan scale ' + planScale.toFixed(2) + ' the dragged sofa moved ' + (during.y - rect.y).toFixed(1) + ' px for 24 px of pointer travel');
    }
    await button('符合畫面').click();
    await button('放大平面').click();
    assert.equal(await planZoom.textContent(), '125%');
    const original = Number(await piece.getAttribute('data-z'));
    await piece.scrollIntoViewIfNeeded();
    const rect = await piece.boundingBox(), frame = await main.locator('.plan-viewport').boundingBox();
    const left = Math.max(rect.x, frame.x), right = Math.min(rect.x + rect.width, frame.x + frame.width);
    const top = Math.max(rect.y, frame.y), bottom = Math.min(rect.y + rect.height, frame.y + frame.height);
    assert.ok(right > left && bottom > top, 'the sofa must remain visible in the zoomed plan');
    await drag((left + right) / 2, (top + bottom) / 2, 0, 22);
    await main.locator('.edit-message').filter({hasText:'沙發已移動。'}).waitFor();
    assert.ok(Number(await piece.getAttribute('data-z')) > original);
    if (mobile) {
      const viewport = main.locator('.plan-viewport');
      const box = await viewport.boundingBox(), scroll = await page.evaluate(() => scrollY), beforePinch = await planZoom.textContent();
      await pinch(box);
      assert.notEqual(await planZoom.textContent(), beforePinch, 'pinching the plan must change its zoom');
      assert.equal(await page.evaluate(() => scrollY), scroll, 'pinching the plan must not scroll the page');
    }
    await piece.press('ArrowDown');
    const afterKeyboard = Number(await piece.getAttribute('data-z'));
    await (await askBox()).fill('沙發往窗邊移 15 公分');
    await sendEdit();
    await main.locator('.ai-preview button.primary').click();
    assert.ok(Math.abs(Number(await piece.getAttribute('data-z')) - afterKeyboard + .15) < .001);
    await main.getByText('已移動配置').waitFor();
    await page.goto(base + '#project?project=' + id);
    assert.notEqual(await plan.getAttribute('src'), before);
    const moved = await plan.getAttribute('src');
    await viewMode('等角').click();
    await main.locator('.reference-stage canvas').waitFor({timeout:30000});
    assert.equal(await plan.getAttribute('src'), moved);
    await page.goto(base + '#drawings?project=' + id);
    assert.notEqual(await main.locator('.cad-stage img').first().getAttribute('src'), beforeSheet);
  });


  await step('臥室完整編輯：旋轉、走道、換款、材質、拿掉、加、自備家具，連動施工圖與法規', async () => {
    await say('房間與辦公室');
    await toSizes();
    await drawPlan();
    await subscribe();
    await openPaid();
    await title('編輯房間');
    assert.doesNotMatch(await main.innerText(), /客廳示意|示意圖不會更新/);
    // 3D 是預設的編輯畫面：在 3D 裡拖床，放開後平面、報價一起更新；只移動群組，不重建場景
    await main.locator('.edit-3d canvas').waitFor({timeout:30000});
    await page.waitForFunction(() => window.roomEditor3D?.locate('bed'), null, {timeout:30000});
    const zoom3d = main.getByLabel('3D 編輯縮放比例');
    const pageScroll = await page.evaluate(() => scrollY);
    if (mobile) {
      const box = await main.locator('.edit-3d canvas').boundingBox(), beforePinch = await zoom3d.textContent();
      await pinch(box);
      assert.notEqual(await zoom3d.textContent(), beforePinch, 'pinching 3D must change its zoom');
      assert.equal(await page.evaluate(() => scrollY), pageScroll, 'pinching 3D must not scroll the page');
    } else {
      await main.getByRole('button', {name:'放大 3D', exact:true}).click();
      assert.equal(await zoom3d.textContent(), '125%');
    }
    const before3D = await page.evaluate(() => window.roomEditor3D.stats());
    const at = await page.evaluate(() => window.roomEditor3D.locate('bed'));
    if (mobile) {   // 手機：先點一下選取，再單指拖曳
      await page.touchscreen.tap(at.x, at.y);
      await page.waitForFunction(() => window.roomEditor3D.selected() === 'bed');
    }
    await drag(at.x, at.y, mobile ? 30 : 60, 0);
    await main.locator('.edit-message').filter({hasText:/床已移動|放不下|重疊|門口|邊界/}).waitFor();
    const after3D = await page.evaluate(() => window.roomEditor3D.stats());
    assert.equal(after3D.rebuilds, before3D.rebuilds, '在 3D 裡移動不重建場景');
    if (await main.locator('.edit-message').filter({hasText:/床已移動/}).count()) {
      assert.ok(after3D.layoutUpdates > before3D.layoutUpdates, '移動後 3D 用 setLayout 更新');
      await button('復原上一步').click();
    }
    await main.getByRole('group', {name:'編輯畫面'}).getByRole('button', {name:'平面', exact:true}).click();
    const finishes = () => editing().locator('optgroup[label="裝潢"] > option');
    await panelTab('選中');
    for (const name of ['牆面', '地板', '櫃體']) await finishes().filter({hasText:new RegExp('^' + name + '$')}).waitFor({state:'attached'});
    await pickPiece('床');
    const bed = main.locator('[data-piece="bed"]');
    await button('位置').click();
    await button('旋轉 90°').click();
    await main.locator('.edit-message').filter({hasText:/床轉到 90°/}).waitFor();
    assert.ok(Math.abs(Number(await bed.getAttribute('data-turn')) - Math.PI / 2) < 1e-6, '床轉了 90°');
    await bed.focus();
    await page.keyboard.press('r');
    // 轉 180° 時床頭櫃會轉到走道上：可能轉成，也可能因走道不足被擋下並說明
    await main.locator('.edit-message').filter({hasText:/床轉到 180°|放不下：走道不足/}).waitFor();
    while (await button('復原上一步').isEnabled()) await button('復原上一步').click();
    // AI 提議的修改也要過走道與重疊檢查；不通過的列出原因
    await (await askBox()).fill('床放中間，然後幫我變魔術');
    await sendEdit();
    await main.locator('.ai-blocked').filter({hasText:/放不下：(走道不足|這個位置會和)/}).waitFor();
    await main.locator('.ai-unknown').getByText(/幫我變魔術/).waitFor();
    await button('不要了').click();
    const quote = main.locator('.quote-fold .stage-quote');
    const before = await quote.textContent();
    await button('換一款').click();
    await button(/^加大雙人床 180×200/).click();
    assert.notEqual(await quote.textContent(), before, '換款後報價要變');
    await main.locator('.edited-rows').getByText('換成加大雙人床 180×200').waitFor();
    await pickPiece('牆面');
    await button(/^灰綠乳膠漆/).click();
    await main.locator('.edited-rows').getByText('換成灰綠乳膠漆').waitFor();
    // 法規跟著家具：拿掉地毯，防焰地毯那一項消失；加高書櫃，出現撒水頭淨空提醒
    const project = new URL(page.url()).hash.split('project=')[1];
    await page.goto(base + '#compliance?project=' + project);
    await main.locator('.check-result h3').filter({hasText:/^防焰地毯/}).waitFor();
    assert.equal(await main.locator('.check-result h3').filter({hasText:/^撒水頭淨空（高家具）/}).count(), 0);
    await page.goto(base + '#edit?project=' + project);
    await pickPiece('地毯');
    await button('拿掉').click();
    await button('拿掉地毯').click();
    await main.locator('.edit-message').filter({hasText:/少了「防焰地毯」/}).waitFor();
    await openAdd();
    await button('＋ 高書櫃').click();
    await main.locator('.edit-message').filter({hasText:/法規多了「撒水頭淨空（高家具）」/}).waitFor();
    await page.goto(base + '#compliance?project=' + project);
    await main.locator('.check-result h3').filter({hasText:/^撒水頭淨空（高家具）/}).waitFor();
    assert.equal(await main.locator('.check-result h3').filter({hasText:/^防焰地毯/}).count(), 0);
    // 自備家具進幾何：平面看得到、施工圖標「屋主自備」、報價不計
    await page.goto(base + '#edit?project=' + project);
    const quoteBeforeOwn = await quote.textContent();
    await openAdd();
    await link('帶入自備家具（屋主自備）').click();
    await title('放你自己的家具');
    await button('放進我家').click();
    await title('編輯房間');
    await main.getByRole('group', {name:'編輯畫面'}).getByRole('button', {name:'平面', exact:true}).click();
    await main.locator('[data-piece^="own:"]').waitFor();
    assert.equal(await quote.textContent(), quoteBeforeOwn, '自備家具不計入報價');
    await link('改好了，出施工平面圖').click();
    await title('房間示意施工圖');
    const sheet = decodeURIComponent((await main.locator('.cad-stage img').first().getAttribute('src')).split(',')[1]);
    assert.match(sheet, /屋主自備 68×72（不計入報價）/);
    assert.match(sheet, /高書櫃（加的・示意）/);
    assert.match(await main.locator('.drawing-controls').innerText(), /屋主自備家具\s*1 件・不計入報價/);
    // 重開風格圖只讀同案，不改動已編輯的家具。
    await page.goto(base + '#edit?project=' + project);
    // The drawing sheet was on screen: count the editor's rows once the editor has drawn.
    await editorShown();
    const rowsBeforeStyle = await rowsChanged();
    // The old address of the first picture now opens the same project's 3D; nothing saved is cleared.
    await page.goto(base + '#impression?project=' + project);
    await page.waitForFunction(() => location.hash.startsWith('#result?'));
    await page.goto(base + '#edit?project=' + project);
    assert.equal(await rowsChanged(), rowsBeforeStyle, '重開風格圖後，改過的都還在');
    await main.locator('[data-piece^="own:"]').waitFor();
    // 全部重設要二次確認，也能復原
    await resetAll();
    assert.equal(await rowsChanged(), 0);
    await button('復原上一步').click();
    assert.equal(await rowsChanged(), rowsBeforeStyle);
  });

  await step('鎖定的家具不會被全部重設', async () => {
    // Continues the bedroom above: the bed is the 180 cm variant and the walls are 灰綠.
    const edited = main.locator('.edited-rows');
    await edited.getByText('換成加大雙人床 180×200').waitFor();
    await edited.getByText('換成灰綠乳膠漆').waitFor();
    await panelTab('物件');
    const bedRow = main.locator('.room-items li').filter({has:page.getByRole('button', {name:'床', exact:true})});
    await bedRow.getByRole('button', {name:'鎖定', exact:true}).click();
    await openResetAll();
    await main.locator('.reset-confirm').getByText(/鎖定的 1 件會維持原樣；要一起重設，請先在「物件」清單解除鎖定/).waitFor();
    await button('確定全部重設').click();
    await main.locator('.edit-message').filter({hasText:/鎖定的 1 件維持原樣/}).waitFor();
    await edited.getByText('換成加大雙人床 180×200').waitFor();
    assert.equal(await edited.getByText('換成灰綠乳膠漆').count(), 0, '沒鎖定的牆回到系統配置');
    assert.equal(await main.locator('[data-piece^="own:"]').count(), 0, '沒鎖定的自備家具拿掉了');
    // Undo brings everything back; unlocking then resetting clears the bed too.
    await button('復原上一步').click();
    await edited.getByText('換成灰綠乳膠漆').waitFor();
    await panelTab('物件');
    await bedRow.getByRole('button', {name:'解鎖', exact:true}).click();
    await openResetAll();
    assert.equal(await main.locator('.reset-confirm').getByText(/鎖定的/).count(), 0, '沒有鎖定時不顯示那句');
    await button('確定全部重設').click();
    assert.equal(await rowsChanged(), 0);
  });

  await step('廚衛固定設備不能移動，可以換款與材質', async () => {
    await say('想設計廚房');
    await toSizes();
    await drawPlan();
    await subscribe();
    await openPaid();
    await title(/^編輯/);
    await pickPiece('流理台');
    await button('位置').click();
    await main.getByText(/移動涉及給排水，需專業評估/).waitFor();
    await (await askBox()).fill('流理台往右移 30 公分');
    await sendEdit();
    await main.locator('.ai-blocked').filter({hasText:/給排水/}).waitFor();
    await button('不要了').click();
    const fixtureMaterials = main.getByRole('group', {name:'流理台的材質'});
    await fixtureMaterials.scrollIntoViewIfNeeded();
    await button(/^木皮門片/).click();
    await main.locator('.edited-rows').getByText('換成木皮門片').waitFor();
    await main.getByRole('group', {name:'編輯畫面'}).getByRole('button', {name:'3D', exact:true}).click();
    await main.locator('.edit-3d canvas').waitFor({timeout:30000});
  });


  await step('第二階段：右鍵換牆面、套風格只換沒改過的、物件庫拖進 3D、任意角度、鎖定、Ctrl+Z、紀錄跳回', async () => {
    await say('想設計客廳，白色與木頭', base + '?delay=1200');
    await toSizes();
    await drawPlan();
    await link('解鎖完整設計').click();
    await link('看方案').click();
    await openPaid();
    await page.waitForFunction(() => window.roomEditor3D?.locate('sofa'), null, {timeout:30000});
    assert.equal(await main.getByRole('tabpanel', {name:'說一句', exact:true}).isVisible(), true, '預設打開「說一句」');
    assert.equal(await editing().count(), 0, '「正在編輯」清單收在「選中」分頁');
    // AD-042: The editor opens with no selection. The first chair click or tap shows its tools and selects its tab.
    assert.equal(await page.evaluate(() => window.roomEditor3D.selected()), null, '開啟時 3D 沒有選取');
    assert.equal(await main.locator('.float-tools').count(), 0, '開啟時沒有浮動工具列');
    {
      const at = await page.evaluate(() => window.roomEditor3D.locate('chair'));
      if (mobile) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
      await page.waitForFunction(() => window.roomEditor3D.selected() === 'chair');
      await main.getByRole('toolbar', {name:'選中物件的工具：單椅', exact:true}).waitFor();
      assert.equal(await main.getByRole('tabpanel', {name:'選中', exact:true}).isVisible(), true, '第一次點單椅就切到「選中」');
      await panelTab('風格');
    }
    await main.locator('.style-head').getByText('多按幾次喜歡，推薦會更準').waitFor();
    await main.locator('.style-feedback').first().getByRole('button', {name:'喜歡', exact:true}).click();
    await main.locator('.style-head').getByText(/^和你的偏好符合 \d+%$/).waitFor();
    await main.locator('.style-card-main').first().waitFor();
    // AD-001：桌機 3D 至少 900px 寬、面板可捲至少 750px 高；每種寬度下工具列的按鈕都在畫面內
    const geo = await page.evaluate(() => {
      const canvas = document.querySelector('.edit-3d canvas')?.getBoundingClientRect();
      const out = [...document.querySelectorAll('.edit-topbar button, .edit-topbar select')].filter(node => node.getClientRects().length)
        .filter(node => { const r = node.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth; }).map(node => node.getAttribute('aria-label') || node.textContent.trim());
      return {width:canvas?.width ?? 0, scroll:document.querySelector('.focus-flow-content')?.clientHeight ?? 0, out};
    });
    assert.deepEqual(geo.out, [], '工具列的按鈕都在畫面內');
    if (!mobile) {
      assert.ok(geo.width >= 900, '1440 寬時 3D 至少 900px（實際 ' + geo.width + '）');
      assert.ok(geo.scroll >= 750, '1440×900 時面板可捲至少 750px（實際 ' + geo.scroll + '）');
    }
    // AD-032：聽不懂時沒有「套用」、摘要只有一種數字、教怎麼說（每句都聽得懂），並能直接到「選中 → 換材質」
    await (await askBox()).fill('沙發換成灰色');
    await sendEdit();
    const aiPreview = main.locator('.ai-preview');
    await aiPreview.locator('.ai-unknown').getByText(/沙發換成灰色/).waitFor();
    assert.equal(await aiPreview.locator('button.primary').count(), 0, '0 項時不出現套用');
    assert.match(await aiPreview.locator('.ai-summary').textContent(), /^這句還沒有可以直接套用的修改，1 段聽不懂。$/);
    await aiPreview.locator('.ai-unknown-suggestions').getByRole('button', {name:'沙發換霧灰布', exact:true}).waitFor();
    await aiPreview.getByRole('button', {name:/^到「選中 → 換材質」/}).click();
    assert.equal(await main.getByRole('tabpanel', {name:'選中', exact:true}).isVisible(), true);
    assert.equal(await editing().inputValue(), 'sofa');
    await main.getByRole('group', {name:'沙發的材質'}).getByRole('button', {name:/^霧灰布/}).waitFor();
    assert.doesNotMatch(await main.innerText(), /undefined|curtain|→[a-z]/);
    await panelTab('風格');
    // 右鍵（手機長按）牆面 → 選單換材質，滑過先預覽，點了才算一次修改
    const sofa = await page.evaluate(() => window.roomEditor3D.locate('sofa'));
    let menu = main.locator('.ctx-menu');
    if (mobile) {
      await panelTab('物件');
      await main.locator('.room-items').getByRole('button', {name:'左牆', exact:true}).click();
      await button('更多…').waitFor({state:'detached'}).catch(() => {});
      await panelTab('選中');
      await main.locator('.swatch-grid').getByRole('button', {name:/^清水模/}).click();
    } else {
      const wall = await page.evaluate(() => { const r = window.roomEditor3D.room(); return window.roomEditor3D.locate({x:-r.w / 2 + 0.01, y:1.7, z:0.3}); });
      await page.mouse.click(wall.x, wall.y, {button:'right'});
      await menu.getByRole('menuitemradio', {name:'清水模'}).hover();
      assert.ok((await page.evaluate(() => window.roomEditor3D.stats().previewMaterials)) >= 1, '滑過就預覽');
      await menu.getByRole('menuitemradio', {name:'清水模'}).click();
    }
    await main.locator('.edit-message').filter({hasText:/牆換成清水模|左牆換成清水模/}).waitFor();
    if (!mobile) {
      await main.locator('.edit-toast').waitFor();
      await main.getByRole('button', {name:'復原上一步', exact:true}).click({trial:true});
    }
    // 套風格「只換沒改過的」：手動換過的那面牆保留
    await panelTab('風格');
    await button('只換沒改過的').click();
    await main.getByLabel('換整個風格').selectOption('工業風');
    await main.locator('.edit-message').filter({hasText:/只換沒改過的部分「工業風」/}).waitFor();
    await panelTab('物件');
    await main.locator('.room-items').getByRole('button', {name:'左牆', exact:true}).click();
    assert.equal(await main.locator('.swatch-grid [aria-pressed="true"]').innerText().then(t => t.split('\n')[0]), '清水模', '手動改過的牆被保留');
    // AD-050：風格分頁只留整間操作（捲動 ≤ 2 屏）；逐項建議移到選中分頁，風格分頁用「逐項調整 →」跳過去
    await panelTab('風格');
    assert.equal(await main.locator('.panel-tab-body .alt-rows').count(), 0, '風格分頁沒有逐項建議');
    assert.equal(await main.locator('.panel-tab-body .style-select').count(), 1, '換整個風格留在風格分頁');
    if (!mobile) {
      // How far down the panel the style tab ends; the history and links below it grow with every edit, so they do not count.
      const depth = await main.locator('.focus-room-edit .focus-flow-content').evaluate(el => {
        const end = el.querySelector('.panel-tab-body').getBoundingClientRect().bottom - el.getBoundingClientRect().top + el.scrollTop;
        return end / el.clientHeight;
      });
      assert.ok(depth <= 1.7, '風格分頁在 1.7 屏內結束（舊版 1.81），現在是 ' + depth.toFixed(2) + ' 屏');
    }
    await main.getByRole('button', {name:'逐項調整 →', exact:true}).click();
    assert.equal(await main.getByRole('tab', {name:'選中', exact:true}).getAttribute('aria-selected'), 'true', '「逐項調整 →」跳到選中分頁');
    await main.locator('.alt-rows').waitFor();
    await main.locator('.alt-rows li').filter({hasText:'牆面'}).getByRole('button').first().click();
    await main.locator('.edit-message').filter({hasText:/牆換成/}).waitFor();
    // 物件庫拖進 3D（桌機）／點一下放到系統找的空位（手機）
    await panelTab('物件');
    await main.getByRole('group', {name:'物件分類'}).getByRole('button', {name:'椅子', exact:true}).click();
    const item = main.locator('.library-grid .lib-item').first();
    const itemName = (await item.getAttribute('aria-label')).replace(/^加入/, '');
    if (mobile) await item.click();
    else {
      const canvas = main.locator('.edit-3d canvas');
      const box = await canvas.boundingBox();
      await item.dragTo(canvas, {targetPosition:{x:box.width * 0.42, y:box.height * 0.58}});
    }
    // The drop point is validated like any edit: it lands, or the refusal says why.
    await main.locator('.edit-message').filter({hasText:new RegExp('加一個' + itemName + '|找不到|重疊|走道|門口')}).waitFor();
    // 任意角度：一句話轉 45 度，平面上的角度跟著變
    await (await askBox()).fill('單椅轉 45 度');
    await sendEdit();
    await main.locator('.ai-preview button.primary').click();
    await main.getByRole('group', {name:'編輯畫面'}).getByRole('button', {name:'平面', exact:true}).click();
    const turn = Number(await main.locator('[data-piece="chair"]').getAttribute('data-turn'));
    assert.ok(Math.abs(turn - Math.PI / 4) < 1e-6, '單椅轉了 45°：' + turn);
    // 鎖定的物件，AI 不能改
    await panelTab('物件');
    await main.locator('.room-items li').filter({hasText:/^沙發/}).getByRole('button', {name:'鎖定', exact:true}).click();
    await (await askBox()).fill('沙發往窗邊移 20 公分');
    await sendEdit();
    await main.locator('.ai-blocked').filter({hasText:/已鎖定/}).waitFor();
    await button('不要了').click();
    // Ctrl+Z 復原；「紀錄」列出每一步（目前那步標出來、復原掉的還在），分得出你或 AI，可以跳回也可以跳回來
    const history = main.locator('.history-pop');
    await main.locator('.history-toggle').click();
    const steps = await history.locator('.history-row').count();   // the steps plus 「系統配置」
    assert.ok(await history.locator('.who.ai').count() >= 1, '紀錄標出 AI 的修改');
    assert.equal(await history.locator('[aria-current=step]').count(), 1, '標出目前這一步');
    await page.keyboard.press('Escape');
    await history.waitFor({state:'detached'});
    await page.locator('body').click({position:{x:2, y:2}});
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
    await main.locator('.edit-message').filter({hasText:/已復原/}).waitFor();
    await main.locator('.history-toggle').click();
    assert.equal(await history.locator('.history-row.undone').count(), 1, '復原掉的那步還在，灰色');
    assert.equal(await history.locator('.history-row').count(), steps, '復原不會刪掉紀錄');
    await history.getByRole('button', {name:/^回到第 1 步/}).click();
    await main.locator('.edit-message').filter({hasText:/已跳回第 1 步/}).waitFor();
    await history.getByRole('button', {name:/^重做到第 2 步/}).click();
    await main.locator('.edit-message').filter({hasText:/已跳回第 2 步/}).waitFor();
    await history.getByRole('button', {name:/^回到第 1 步/}).click();
    await main.locator('.edit-message').filter({hasText:/已跳回第 1 步/}).waitFor();
    await page.keyboard.press('Escape');
    await panelTab('物件');
    await panelTab('檢查');
    await main.locator('.finding-card').first().waitFor();
    assert.ok(await main.locator('.finding-card').filter({hasText:'風水'}).count() >= 1);
  });

  // AD-021 point 4: after a deselect, picking the same piece again must bring the floating tools back.
  await step('3D 取消選取後再選同一件，浮動工具列會回來', async () => {
    await main.getByRole('group', {name:'編輯畫面'}).getByRole('button', {name:'3D', exact:true}).click();
    await page.waitForFunction(() => window.roomEditor3D?.locate('chair'), null, {timeout:30000});
    const tools = main.locator('.float-tools');
    const tap = async (x, y) => mobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
    // Measured at each tap: scrolling a toast into view can move the 3D view on a phone.
    const empty = async () => { const canvas = await main.locator('.edit-3d canvas').boundingBox(); await tap(canvas.x + 8, canvas.y + 8); };   // background corner: no piece there
    const chair = async () => {
      const at = await page.evaluate(() => window.roomEditor3D.locate('chair'));
      await tap(at.x, at.y);
    };
    // AD-043: the toast is click-through now, so no waiting for it to go away.
    // Start from nothing selected: the editor may open with a piece already picked.
    await empty();
    await page.waitForFunction(() => window.roomEditor3D.selected() === null);
    await tools.waitFor({state:'hidden'});
    await chair();
    await tools.waitFor();
    assert.equal(await tools.getAttribute('aria-label'), '選中物件的工具：單椅');
    // AD-043: spawn a fresh toast (轉 90°), then deselect and pick the chair again while it is still up.
    await tools.getByRole('button', {name:'轉 90°', exact:true}).click();
    const toast = main.locator('.edit-toast');
    const message = toast.locator('span');
    await message.waitFor();
    await message.scrollIntoViewIfNeeded();
    const through = await message.evaluate(node => {
      const {x, y, width, height} = node.getBoundingClientRect();
      const target = document.elementFromPoint(x + width / 2, y + height / 2);
      return target !== null && target.closest('.edit-toast') === null;
    });
    assert.ok(through, 'The toast text must let pointer events reach the surface below');
    await empty();
    await page.waitForFunction(() => window.roomEditor3D.selected() === null);
    await tools.waitFor({state:'hidden'});
    await chair();
    await tools.waitFor();
    assert.equal(await tools.getAttribute('aria-label'), '選中物件的工具：單椅', '提示還在時取消選取、再點同一件，工具列要回來');
    assert.ok(await message.isVisible(), 'The toast must still be visible after reselecting');

    await askBox();
    const toastBox = await toast.boundingBox();
    const aiBox = await main.locator('.ai-dock-panel').boundingBox();
    assert.ok(toastBox && aiBox && toastBox.y + toastBox.height <= aiBox.y,
      'The edit toast must stay above the AI panel');
    if (shots) await snap('AD-043 AI 面板與修改提示同時出現');
    await toast.getByRole('button', {name:'復原這一步', exact:true}).click();
    await main.locator('.edit-message').filter({hasText:/已復原/}).waitFor();
    await button('重做').click();

    // QA: removing the living room's 盆栽 read 「盆栽（已拿掉）」 and left the quote, but the plant stayed in the 3D view.
    const plant3d = () => page.evaluate(() => Boolean(window.roomEditor3D.bounds('plant')));
    assert.ok(await plant3d(), 'this living room has a plant in 3D');
    await pickPiece('盆栽');
    await button('拿掉盆栽').click();
    await main.getByText(/拿掉盆栽。/).first().waitFor();
    await page.waitForFunction(() => !window.roomEditor3D.bounds('plant'), null, {timeout:5000})
      .catch(() => { throw new Error('the removed plant is still in the 3D view'); });
    await button('放回盆栽').click();
    await page.waitForFunction(() => Boolean(window.roomEditor3D.bounds('plant')), null, {timeout:5000})
      .catch(() => { throw new Error('放回盆栽 must bring the plant back to the 3D view'); });
  });

  // AD-051 (AD-041 plan A): on a desktop the AI panel is a 360 px corner dock. The input state is one input row (with
  // 收起 at its end) plus one line of hints; a preview grows it up to 50vh, never over the lower middle of the room,
  // and the undo toast above it stays fully clickable.
  // Only the stage dock: on 「說一句」 the box sits inside the panel (.ai-dock.say), so start from another tab.
  if (!mobile) await step('AD-051 AI 面板停靠 3D 右下角，不蓋房間中下部', async () => {
    await panelTab('風格');
    const box = await askBox();
    assert.equal(await main.locator('.ai-dock.say').count(), 0, '「風格」分頁時 AI 是 3D 上的停靠面板');
    await box.fill('');
    const dock = main.locator('.ai-dock');
    const stage = await main.locator('.edit-3d canvas').boundingBox();
    assert.equal(await dock.locator('.ai-fab').count(), 0, '開著時沒有另外一列「收起」鈕');
    const resting = await dock.boundingBox(), row = await dock.locator('.edit-form').boundingBox();
    const hintTops = await dock.locator('.ai-hints button').evaluateAll(list => [...new Set(list.map(b => Math.round(b.getBoundingClientRect().top)))]);
    assert.ok(resting.width <= 360.5, 'AI 面板寬 360px，現在是 ' + resting.width);
    assert.equal(hintTops.length, 1, '建議句只有一行');
    assert.ok(row.height <= 56 && resting.height <= row.height + 80, '輸入態只有一列輸入框加一行建議句，現在高 ' + resting.height);

    const tools = main.locator('.float-tools');
    const at = await page.evaluate(() => window.roomEditor3D.locate('chair'));
    await page.mouse.click(at.x, at.y);
    await tools.waitFor();
    await tools.getByRole('button', {name:'轉 90°', exact:true}).click();
    const toast = main.locator('.edit-toast');
    await toast.waitFor();
    await box.fill('單椅往窗邊移 30 公分');
    await sendEdit();
    await main.locator('.ai-preview').waitFor();
    const open = await dock.boundingBox();
    const centre = stage.x + stage.width / 2;
    assert.ok(open.x >= centre + stage.width * 0.1, 'AI 面板停在右側，不蓋 3D 底部中央：左緣 ' + open.x + '，中線 ' + centre);
    assert.ok(open.height <= 900 / 2 + 1, 'AI 面板高度上限 50vh，現在高 ' + open.height);
    const floor = await page.evaluate(() => {
      const r = window.roomEditor3D.room();
      return [window.roomEditor3D.locate({x:0, y:0, z:0}), window.roomEditor3D.locate({x:0, y:0, z:r.d / 2 - 0.4})];
    });
    for (const p of floor) {
      assert.ok(!(p.x >= open.x && p.x <= open.x + open.width && p.y >= open.y && p.y <= open.y + open.height),
        '房間中下部不被 AI 面板蓋住：' + Math.round(p.x) + ',' + Math.round(p.y));
    }
    const undo = toast.getByRole('button', {name:'復原這一步', exact:true});
    const u = await undo.boundingBox();
    assert.ok(u.y + u.height <= open.y, '復原提示在 AI 面板上方');
    const hit = await page.evaluate(({x, y}) => Boolean(document.elementFromPoint(x, y)?.closest('.edit-toast button')), {x:u.x + u.width / 2, y:u.y + u.height / 2});
    assert.ok(hit, '預覽時復原提示完整可按');
    if (shots) await snap('AD-051 AI 預覽與復原提示');
    await undo.click();
    await main.locator('.edit-message').filter({hasText:/已復原|房間有變動/}).waitFor();
    if (await main.locator('.ai-preview').count()) await button('不要了').click();
    await dock.getByRole('button', {name:'收起', exact:true}).click();
    await button('用說的改').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), '用說的改', '收起後焦點回到「用說的改」');
  });

  await step('AI 面板：取消和配置變更都會丟棄舊提議', async () => {
    const preview = main.locator('.ai-preview');
    const submit = async text => {
      await (await askBox()).fill(text);
      await sendEdit();
      await main.locator('.ai-loading').waitFor();
    };

    await submit('單椅轉 45 度');
    await main.locator('.ai-loading').getByRole('button', {name:'取消', exact:true}).click();
    await main.locator('.ai-loading').waitFor({state:'detached'});

    await submit('單椅轉 90 度');
    await button('復原上一步').click();
    await main.locator('.edit-message').filter({hasText:/房間有變動/}).waitFor();
    assert.equal(await preview.count(), 0);

    await submit('單椅轉 45 度');
    await preview.waitFor();
    await button('重做').click();
    await preview.locator('button.primary').click();
    await main.locator('.edit-message').filter({hasText:/房間有變動/}).waitFor();
    await preview.waitFor({state:'detached'});

    await submit('單椅轉 45 度');
    await preview.waitFor();
    await button('不要了').click();
    await preview.waitFor({state:'detached'});
  });

  await step('03b 空間條件（掃描檔）', async () => {
    await page.goto(base + '#browse');
    await main.getByLabel('用我家試試看').setInputFiles({
      name:'living-room.usdz', mimeType:'application/octet-stream', buffer:Buffer.from('demo'),
    });
    await title('準備範例空間條件');
    const id = new URL(page.url()).hash.split('project=')[1];
    await page.goto(base + '#read?project=' + id);
    await title('確認範例掃描尺寸');
    await main.getByText('空間條件 96%').waitFor();
    assert.equal(await main.getByText('範例尺寸').count() >= 4, true);
    assert.equal(await main.getByLabel('客廳 長（公分）').inputValue(), '562');
    await button('半窗').click();
    assert.equal(await button('半窗').getAttribute('aria-pressed'), 'true');
    await main.getByLabel('＋ 上傳機電圖').setInputFiles({name:'mep.pdf', mimeType:'application/pdf', buffer:Buffer.from('demo')});
    await title('確認範例掃描尺寸');
    await main.getByText('已選機電圖：mep.pdf（僅記錄檔名）').waitFor();
    await main.getByLabel('天花板高度（公分）').fill('265');
    await link('看 3D 與初步報價').click();
    await title('範例預覽已準備好');
    await page.goto(base + '#project?project=' + id);
    await viewMode('平面').click();
    const currentLayout = main.locator('.reference-stage');
    await currentLayout.getByText('5620 × 4710 × 2650 mm').waitFor();
    await currentLayout.getByText('半窗・待現場丈量').waitFor();
    const halfWindowPlan = await currentLayout.locator('.reference-plan').getAttribute('src');
    await viewMode('等角').click();
    await currentLayout.locator('canvas').waitFor({timeout:30000});
    await currentLayout.getByText('5620 × 4710 × 2650 mm').waitFor();
    await page.goto(base + '#read?project=' + id);
    await button('開放通道').click();
    await page.goto(base + '#project?project=' + id);
    await viewMode('平面').click();
    await currentLayout.getByText('開放通道・待現場丈量').waitFor();
    const openingPlan = await currentLayout.locator('.reference-plan').getAttribute('src');
    assert.notEqual(openingPlan, halfWindowPlan);
    assert.match(decodeURIComponent(openingPlan), /通道（示意）/);
  });

  await step('側門 免費小工具', async () => {
    await page.goto(base + '#tool');
    // E4: what the tool is, in the board's words; no sign-in and no plan asked for.
    await title(/^拍一張空房間，\s*看它裝好的樣子。$/);
    await main.getByText('30 秒。不用登入，不用平面圖。', {exact:true}).waitFor();
    assert.equal(await main.getByText(/登入|註冊/).count(), 1, '除了「不用登入」之外不提登入');
    await main.locator('.compare-handle').waitFor();
    await snap('page-tool');
    await main.locator('.picker input[type=file]').setInputFiles({name:'empty-room.jpg', mimeType:'image/jpeg', buffer:Buffer.from('demo')});
    await main.getByText('已選「empty-room.jpg」', {exact:false}).waitFor();
    await link('想看整個家和報價？上傳平面圖').click();
    await page.locator('#entry-title').waitFor();
  });

  await step('手填寬深後，單室平面和 3D 一起更新', async () => {
    await page.goto(base + '#read?project=oak');
    await main.getByRole('button', {name:/^客廳 \d/}).click();
    await main.getByLabel('長度（公尺）').fill('5.4');
    await main.getByLabel('寬度（公尺）').fill('3.8');
    await button('儲存客廳尺寸').click();
    await main.getByText('已儲存手改尺寸', {exact:false}).waitFor();
    await page.goto(base + '#project?project=oak');
    await viewMode('平面').click();
    await main.locator('.reference-dimensions').getByText('5400 × 3800 × 2800 mm').waitFor();
    const plan = main.locator('img.reference-plan');
    const manualPlan = await plan.getAttribute('src');
    assert.match(decodeURIComponent(manualPlan), />5400<.*>3800</s);
    await viewMode('等角').click();
    await main.locator('.reference-stage[data-ready="true"] canvas').waitFor({timeout:30000});
    await main.locator('.reference-dimensions').getByText('5400 × 3800 × 2800 mm').waitFor();
    assert.equal(await plan.getAttribute('src'), manualPlan);
  });

  await step('WP2：照片讀取中只有明確按「先用常見尺寸」才略過', async () => {
    await say('想把家弄得安靜一點');
    await toSpacePage();
    await title('客廳有多大？');
    // An answer that never comes: the page waits, and only the explicit choice goes on, with the usual sizes.
    await page.route('**/api/read-plan', () => {}, {times:1});
    await photoFile().setInputFiles({name:'客廳.jpg', mimeType:'image/jpeg',
      buffer:await readFile(new URL('./imagery/iso-living.jpg', import.meta.url))});
    await button('讀照片中…').waitFor();
    await main.getByLabel('房型', {exact:true}).selectOption('書房');
    assert.equal(await button('讀照片中…').isDisabled(), true);
    assert.equal(await photoFile().isDisabled(), true);
    await main.getByLabel('房型', {exact:true}).selectOption('客廳');
    await main.locator('#focused-space-form').evaluate(form => form.requestSubmit());
    assert.equal(await route(), 'space', '讀照片中送出表單也不會離開');
    await button(mobile ? '先用常見尺寸' : '不知道，先用常見尺寸').click();
    await title('客廳・靜謐橡木', 12000);
    assert.equal(await route(), 'result');
    await page.unrouteAll({behavior:'ignoreErrors'});
  });

  await step('空間條件上傳照片與平面圖：照片留在這頁，平面圖直接畫', async () => {
    // Nothing names a room here, so the living room of the first picture is assumed until a file says otherwise.
    const toUpload = async () => {
      await say('想把家弄得安靜一點');
      await toSpacePage();
      await title('客廳有多大？');
    };
    await toUpload();
    assert.deepEqual(await main.locator('.impression-tags span').allTextContents(), [], '這頁不重複「我聽到的」');
    const upload = photoFile();
    assert.equal(await main.locator('.space-source[data-selected="true"], .space-source[aria-pressed="true"]').count(), 0, '還沒給資料時三個來源都沒選');
    await snap('p0-entry');
    const photo = {name:'客廳.jpg', mimeType:'image/jpeg',
      buffer:await readFile(new URL('./imagery/iso-living.jpg', import.meta.url))};
    let answer;
    const answered = new Promise(resolve => { answer = resolve; });
    await page.route('**/api/read-plan', async route => {
      const request = route.request().postDataJSON();
      assert.equal(request.allowPhoto, true);
      assert.equal(request.media, 'image/jpeg');
      assert.ok(request.data.length > 1000);
      await answered;
      await route.fulfill({json:{photo:{room:'客廳', confidence:{room:'high',windowType:'high',floorMaterial:'high'},
        floorMaterial:'灰色地毯', observations:['圖中可見一面落地窗'], windowType:'落地窗'}}});
    }, {times:1});
    await upload.setInputFiles(photo);
    // While the photo is read, the main button waits in place and cannot be sent.
    const waiting = button('讀照片中…');
    await waiting.waitFor();
    assert.equal(await waiting.isDisabled(), true);
    assert.equal(await button('幫我設計成我的空間').count(), 0);
    answer();
    await main.getByText('你拍的照片', {exact:true}).waitFor();
    assert.equal(await button('幫我設計成我的空間').isDisabled(), false);
    await title('客廳有多大？');
    await main.getByText('圖中可見一面落地窗', {exact:true}).waitFor();
    assert.equal(await main.locator('.space-source[data-selected="true"] strong').textContent(), '拍照');
    assert.equal(await main.locator('.space-photo-thumbs button').count(), 1);
    // The service reads no sizes from a photo, and the page says so instead of showing a number as measured.
    assert.equal(await main.getByLabel('長（公尺）', {exact:true}).inputValue(), '5.6', '欄位裡是常見值');
    await main.getByText('照片看不出尺寸，先用常見值，可以改', {exact:true}).waitFor();
    assert.doesNotMatch(await main.innerText(), /undefined|有整戶平面圖/);
    await snap('p0-confirm');
    const kindSelector = main.getByLabel('房型', {exact:true});
    await kindSelector.selectOption('餐廳');
    const currentId = new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('project');
    const changedRoom = (await stored(page, currentId)).draft.spaces.find(room => room.photos?.length);
    assert.equal(changedRoom.kind, '餐廳');
    assert.equal(changedRoom.photoApplied?.room, undefined);
    assert.equal(changedRoom.photos.at(-1).analysis.review.room, 'rejected');
    await kindSelector.selectOption('客廳');
    // 不知道，先用常見尺寸: nothing typed, straight to the plan, which says what it used.
    await button(mobile ? '先用常見尺寸' : '不知道，先用常見尺寸').click();
    await title(/^客廳・/, 12000);
    const canvas = main.locator('.focus-scene-stage[data-ready="true"] canvas');
    await canvas.waitFor({timeout:30000});
    await page.evaluate(() => window.draftStore.idle());
    await page.reload();
    await canvas.waitFor({timeout:30000});
    await photoCard();
    await button('你的照片').click();
    const original = main.getByRole('dialog').getByRole('img', {name:'你的照片'});
    await page.waitForFunction(() => document.querySelector('.original-photo img')?.naturalWidth > 0);
    const bytes = await original.evaluate(async img => Array.from(new Uint8Array(await (await fetch(img.src)).arrayBuffer())));
    assert.ok(photo.buffer.equals(Buffer.from(bytes)), '重開後原照與使用者選的檔案相同');
    await button('關閉').click();
    assert.equal(await main.getByLabel('3D 縮放比例').textContent(), '100%');
    await button('放大 3D').click();
    assert.equal(await main.getByLabel('3D 縮放比例').textContent(), '125%');
    const existingCanvas = await canvas.elementHandle();
    const plan = main.locator('.focus-scene-plan');
    const originalPlan = await plan.getAttribute('src');
    assert.match(decodeURIComponent(originalPlan), /落地窗（位置示意）/);
    const bounds = await canvas.boundingBox();
    const frame = () => page.screenshot({clip:{x:bounds.x + bounds.width * 0.15, y:bounds.y + bounds.height * 0.28,
      width:bounds.width * 0.7, height:bounds.height * 0.44}});
    const before = await frame();
    await snap('confirmed-window');
    const resultInfo = main.locator('.focus-result-info');
    await resultInfo.locator(':scope > summary').click();
    await button('看報價明細').click();
    const curtain = main.getByRole('dialog', {name:'報價明細'}).getByText('窗簾', {exact:true});
    await curtain.waitFor();
    await main.getByRole('dialog', {name:'報價明細'}).getByText('保留既有地毯', {exact:true}).waitFor();
    await snap('p0-single-quote');
    await button('‹ 回 3D').click();
    const liveChoice = main.getByLabel('空間窗型（即時預覽）');
    assert.equal(await liveChoice.inputValue(), '落地窗');
    await photoCard();
    await liveChoice.focus();
    await liveChoice.selectOption('無窗');
    await main.locator('.photo-summary').getByText(/屋主指定窗型：無窗/).waitFor();
    const ownerProject = new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('project');
    const savedRoom = (await storedAll(page)).find(record => record.id === ownerProject).draft.spaces.find(room => room.photos?.length);
    assert.equal(savedRoom.window, '無窗');
    assert.equal(savedRoom.photoApplied?.windowType, undefined);
    assert.equal(savedRoom.photos.at(-1).analysis.review.windowType, 'rejected');
    assert.doesNotMatch(await main.locator('.photo-summary > span').innerText(), /落地窗/);
    assert.ok(await liveChoice.evaluate(el => el === document.activeElement));
    // The photo card and the quote are separate menus now (#88): opening one closed the other.
    await resultInfo.locator(':scope > summary').click();
    await button('看報價明細').click();
    await curtain.waitFor({state:'detached'});
    await button('‹ 回 3D').click();
    await resultInfo.locator(':scope > summary').click();
    assert.ok(await canvas.evaluate((current, previous) => current === previous, existingCanvas));
    const after = await frame();
    assert.notDeepEqual(after, before, '窗型異動應重繪同一個畫布');
    await snap('live-no-window');
    await viewMode('平面').click();
    await resultInfo.locator(':scope > summary').click();
    assert.equal(await liveChoice.inputValue(), '無窗');
    assert.doesNotMatch(decodeURIComponent(await plan.getAttribute('src')), /窗（(?:位置)?示意）/);
    await viewMode('環繞').click();
    await canvas.waitFor({timeout:30000});
    const zoomGroup = main.getByRole('group',{name:'3D 縮放'});
    const bar = await zoomGroup.boundingBox();
    const stage = await canvas.boundingBox();
    assert.equal(bar.height, mobile ? 44 : 52);
    assert.ok(bar.y + bar.height <= stage.y + stage.height);
    for (const name of ['放大 3D','縮小 3D']) {
      const target = await button(name).boundingBox();
      assert.ok(target.width >= 44 && target.height >= 44);
    }
    await snap('qa-bottom-zoom-bar');
    await button('放大 3D').focus();
    await canvas.dispatchEvent('webglcontextlost', {cancelable:true});
    await button('重試 3D').waitFor();
    assert.ok(await button('重試 3D').evaluate(node => node === document.activeElement));
    await plan.waitFor();
    const fallbackPlan = await plan.boundingBox();
    const retryCard = await main.locator('.focus-scene-status').boundingBox();
    assert.ok(fallbackPlan.height >= 160 && fallbackPlan.y + fallbackPlan.height <= retryCard.y,
      '重試卡片不得遮住替代平面圖');
    assert.equal(await button('放大 3D').isDisabled(), true);
    await snap('p0-3d-retry');
    await button('重試 3D').press('Enter');
    await canvas.waitFor({timeout:30000});
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '放大 3D');
    await snap('qa-zoom-focus-restored');
    assert.equal(await main.getByLabel('3D 縮放比例').textContent(), '125%');
    await page.evaluate(() => window.draftStore.idle());
    await page.reload();
    await canvas.waitFor({timeout:30000});
    assert.equal(await liveChoice.inputValue(), '無窗');
    assert.doesNotMatch(await main.locator('.photo-summary > span').innerText(), /落地窗/);

    // A past confirmation is attached to its photo. After adopting a second photo,
    // the first must offer its own window again, even after a page reload.
    await photoCard();
    await button('你的照片').click();
    await button('採用落地窗').click();
    const openRoomPage = async routeName => {
      await page.goto(base + '#' + routeName + '?project=' + encodeURIComponent(ownerProject));
    };
    await openRoomPage('space');
    await page.route('**/api/read-plan', route => route.fulfill({json:{photo:{
      room:'客廳', windowType:'半窗', confidence:{windowType:'medium',floorMaterial:'medium'},
      floorMaterial:'木地板', observations:['窗台高於地面'],
    }}}), {times:1});
    await main.getByLabel('再加一張照片').setInputFiles(photo);
    await button('照片 2').waitFor();
    await button('採用木地板').click();
    await openRoomPage('result');
    await photoCard();
    await button('你的照片').click();
    await button('採用半窗').click();
    assert.equal(await liveChoice.inputValue(), '半窗');
    await openRoomPage('space');
    await button('照片 1').click();
    await openRoomPage('result');
    await photoCard();
    assert.match(await main.locator('.photo-summary-text').innerText(), /地板材質（照片 2）/);
    await button('你的照片').click();
    await button('採用落地窗').click();
    assert.equal(await liveChoice.inputValue(), '落地窗');

    await toUpload();
    await page.route('**/api/read-plan', route => route.fulfill({json:{error:'notplan'}}), {times:1});
    await upload.setInputFiles(photo);
    await main.getByRole('alert').filter({hasText:'讀不出'}).waitFor();
    await main.getByText('客廳.jpg',{exact:true}).waitFor();
    await page.route('**/api/read-plan', route => route.fulfill({json:{error:'busy'}}), {times:1});
    await upload.setInputFiles(photo);
    await button('重試解析').waitFor();
    await snap('p0-failed');
    await page.route('**/api/read-plan', route => route.fulfill({json:{error:'notplan'}}), {times:1});
    await button('重試解析').click();
    await main.getByRole('alert').filter({hasText:'讀不出'}).waitFor();

    let releaseResult;
    const delayed = new Promise(resolve => { releaseResult = resolve; });
    await page.route('**/api/read-plan', async route => {
      await delayed;
      await route.fulfill({json:{photo:{room:'客廳', observations:['過期的結果']}}}).catch(() => {});
    }, {times:1});
    const request = page.waitForRequest(req => new URL(req.url()).pathname === '/api/read-plan');
    await upload.setInputFiles(photo);
    await request;
    await main.getByText('正在解析檔案…').waitFor();
    assert.equal(await upload.isDisabled(), true);
    await snap('p0-parsing');
    await button('取消解析').click();
    releaseResult();
    await title('客廳有多大？');
    assert.equal(await upload.isDisabled(), false);
    assert.equal(await main.getByText('過期的結果').count(), 0);

    // A plan is read each time it is chosen. What was typed for a room survives a new read of the same room.
    const fixture = {name:'新家.pdf', mimeType:'application/pdf', buffer:Buffer.from('example-pdf')};
    const readPlanAs = async rooms => {
      await page.route('**/api/read-plan', async route => {
        assert.equal(route.request().postDataJSON().media, 'application/pdf');
        await route.fulfill({json:{rooms}});
      }, {times:1});
      await planFile().setInputFiles(fixture);
      await title('整戶的平面配置');
      await page.goBack();
      await title(/有多大？$/);
    };
    const roomList = main.getByRole('group',{name:'本案空間'});
    const values = () => Promise.all(['長（公尺）','寬（公尺）','天花板高度（公尺）'].map(name =>
      main.getByLabel(name,{exact:true}).inputValue()));
    await readPlanAs([{name:'廚房',len:'3.4',wid:'2.8',unsure:true},{name:'客廳',len:'4.1',wid:'3.2'}]);
    await roomList.getByRole('button',{name:'廚房',exact:true}).click();
    await title('廚房有多大？');
    assert.deepEqual(await values(), ['3.4','2.8','2.8']);   // the usual ceiling is in the field
    await main.getByText('從平面圖估的，可以改', {exact:true}).waitFor();
    await roomList.getByRole('button',{name:'客廳',exact:true}).click();
    await main.getByLabel('長（公尺）',{exact:true}).fill('5.4');
    await main.getByLabel('寬（公尺）',{exact:true}).fill('3.8');
    await main.getByLabel('天花板高度（公尺）',{exact:true}).fill('2.65');
    await main.getByText('照你給的，可以改', {exact:true}).first().waitFor();
    await readPlanAs([
      {name:'廚房',len:'3.4',wid:'2.8',unsure:true},{name:'客廳',len:'4.1',wid:'3.2'},
    ]);
    await title('客廳有多大？');
    assert.deepEqual(await values(), ['5.4','3.8','2.65']);
    await snap('qa-room-edits-kept');
    await readPlanAs([{name:'客廳',len:'4.5',wid:'3.6'},{name:'書房',len:'3.3',wid:'2.7'}]);
    assert.deepEqual(await values(), ['5.4','3.8','2.65']);
    await roomList.getByRole('button',{name:'書房',exact:true}).click();
    assert.deepEqual(await values(), ['3.3','2.7','2.8']);   // the usual ceiling is in the field
    await snap('qa-new-room-no-edit-leak');
    await readPlanAs([{name:'客廳',len:'4.1',wid:'3.2'},{name:'客廳',len:'5',wid:'3'}]);
    assert.deepEqual(await values(), ['4.1','3.2','2.8']);   // the usual ceiling is in the field
    await roomList.getByRole('button',{name:'客廳 2',exact:true}).click();
    assert.deepEqual(await values(), ['5','3','2.8']);   // the usual ceiling is in the field
    await snap('qa-ambiguous-no-edit-leak');
    await readPlanAs([{name:'廚房',len:'3.4',wid:'2.8',unsure:true},{name:'客廳',len:'4.1',wid:'3.2'}]);
    await roomList.getByRole('button',{name:'廚房',exact:true}).click();
    await drawPlan();
    await link('看整戶 3D').click();
    await title('廚房・靜謐橡木',12000);
    await main.locator('.focus-result-info > summary').click();
    await link('看整戶報價').click();
    await title('本案空間清單');
    assert.equal(await main.locator('.whole-room-row').count(), 2);
    await main.locator('[data-panel=whole] .cost-details > summary').click();
    await main.locator('.whole-total-box').waitFor();
    assert.match(await main.locator('.whole-total-box strong').textContent(), /萬/);
    const total = await main.locator('.whole-total-box').boundingBox();
    assert.ok(total.y >= 0 && total.y + total.height <= viewport.height, '明細展開後總價須留在可見範圍');
    await snap('p0-whole-quote');
    await page.goto(base + '#refine?project=oak');
    // The same single deck on every width: no text box, no grid of pictures.
    await title('挑選室內風格');
    assert.equal(await main.getByRole('textbox').count(), 0);
    assert.equal(await main.locator('.swipe-card[data-top]').count(), 1);
    await snap('p0-refine');
  });

  // This scenario starts at the home page and creates its own project.
  group = 'scenarios';
  await step('S2 驗收（WP1）：滑卡選風格，零語音，左右投票、上一張、結果卡帶著風格直通 3D', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.goto(base);
    await page.locator('#entry-title').waitFor();
    await button(/^還沒想法？先看幾張圖/).click();
    await title('挑選室內風格');
    assert.equal(await route(), 'refine');
    const count = n => main.locator('.swipe-heading .muted').getByText(n + '／9', {exact:true}).waitFor();
    await count(1);
    // No half editor here: no voice, no text box, no tags to tick off, no rounds and no percentages.
    assert.equal(await main.locator('.idea-mic, .say-box, textarea, input, .guess-tags, .look-shares').count(), 0, '選風格頁沒有語音、輸入框或標籤');
    assert.equal(await button('用語音輸入').count(), 0);
    assert.doesNotMatch(await main.innerText(), /第 \d 輪|%|我們猜你喜歡|還想補充/);
    assert.deepEqual(await main.locator('.focused-phases li').allTextContents(), ['選風格', '你的空間', '完成設計']);
    // The first card teaches the gesture; the look can be chosen after three cards.
    await main.locator('.swipe-teach').getByText('右滑喜歡 ›').waitFor();
    const choose = button('就選這個風格');
    assert.equal(await choose.isDisabled(), true);
    await main.getByText('再滑 3 張就能選風格', {exact:true}).waitFor();
    const top = main.locator('.swipe-card[data-top]');
    const titles = async () => [await top.locator('h2').textContent(), await top.locator('p').first().textContent()];
    assert.deepEqual(await titles(), ['靜謐橡木', '淺木地板、米白沙發，留白很多']);
    // Every card is a different room and picture; no picture is repeated with another chair colour.
    const sources = await page.evaluate(() => [...new Set(Array.from(document.querySelectorAll('.swipe-card img'), img => img.src))]);
    assert.equal(sources.length, 2, '一次疊兩張不同的卡');
    if (mobile) {
      for (const node of [top, button('喜歡'), button('略過'), choose]) {
        const box = await node.boundingBox();
        assert.ok(box.y >= 0 && box.y + box.height <= viewport.height, '卡片、投票鍵與主按鈕都在第一屏');
      }
    }
    // A real drag: the card follows the pointer and tilts, the mark shows the direction, and past the line it is recorded.
    const hold = async (dx) => {
      const box = await top.boundingBox();
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      if (touch) {
        await touch.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x, y}]});
        for (const part of [.25, .5, .75, 1]) await touch.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x:x + dx * part, y:y + 4 * part}]});
      } else {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + dx, y + 4, {steps:6});
      }
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
      const seen = await top.evaluate(card => ({transform:card.style.transform, drag:card.dataset.drag,
        like:Number(card.querySelector('[data-dir=like]').style.opacity), skip:Number(card.querySelector('[data-dir=skip]').style.opacity),
        teach:card.querySelector('.swipe-teach') ? getComputedStyle(card.querySelector('.swipe-teach')).display : 'none'}));
      if (touch) await touch.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
      else await page.mouse.up();
      await page.waitForTimeout(60);
      return seen;
    };
    const right = await hold(150);
    assert.match(right.transform, /translate\(1[45]\d(\.\d+)?px, [\d.]+px\) rotate\(9\.\d+deg\)|translate\(150px/, '卡片跟著手指移動並傾斜：' + right.transform);
    assert.equal(right.drag, 'like');
    assert.ok(right.like === 1 && right.skip === 0, '右拖顯示「喜歡」');
    assert.equal(right.teach, 'none', '拖動中收起手勢教學');
    await count(2);
    assert.equal(await main.locator('.swipe-teach').count(), 0, '只有第一張教手勢');
    assert.deepEqual(await titles(), ['霧灰', '灰泥牆配深灰沙發，安靜俐落']);
    const short = await hold(30);
    assert.ok(short.like > 0 && short.like < 1, '短距離時標記較淡');
    await count(2);
    assert.equal(await top.evaluate(card => card.style.transform), '', '沒過門檻的卡片彈回原位');
    const left = await hold(-150);
    assert.ok(left.skip === 1 && left.like === 0 && left.drag === 'skip', '左拖顯示「略過」');
    await count(3);
    assert.deepEqual(await titles(), ['墨綠', '深綠牆、胡桃木餐桌和黃銅吊燈']);
    // The buttons do the same, and 上一張 takes the last card back.
    await button('略過').click();
    await count(4);
    await button('上一張').click();
    await count(3);
    assert.deepEqual(await titles(), ['墨綠', '深綠牆、胡桃木餐桌和黃銅吊燈']);
    if (mobile) await button('喜歡').click();
    else await page.keyboard.press('ArrowRight');
    await count(4);
    // Two looks liked once each: the summary names the current leaning, never a percentage.
    await main.locator('.swipe-leaning').getByText('靜謐橡木', {exact:true}).waitFor();
    assert.equal(await main.locator('.swipe-leaning').textContent(), '目前偏好：靜謐橡木');
    assert.equal(await choose.isDisabled(), false);
    const saved = await stored(page, projectOf(page));
    assert.deepEqual(saved.draft.referenceHistory, ['s0', 's1', 's2']);
    assert.deepEqual(saved.draft.referenceVotes.$map, [['s0', 2], ['s1', -1], ['s2', 2]]);
    await snap('s2-swipe');
    await choose.click();
    // The result card: the look, its picture, three features, the upload block, 「幫我設計成我的空間」 and 「再滑一次」.
    await title('靜謐橡木');
    assert.equal(await main.locator('.swipe-features li').count(), 3);
    assert.deepEqual(await main.locator('.button.primary').allTextContents(), ['幫我設計成我的空間'], '結果卡只有一個主要動作');
    await button('再滑一次').click();
    await count(1);
    assert.equal(await choose.isDisabled(), true);

    // Another look: only the fog cards are liked, and the deck runs out into the result card by itself.
    for (const dir of ['略過', '喜歡', '略過', '喜歡', '略過', '略過', '喜歡', '略過', '略過']) await button(dir).click();
    await title('霧灰');
    await main.getByText('你的風格', {exact:true}).waitFor();
    // #79: the card offers the user's own room photo or plan, and says it can go on without one.
    const upload = main.getByRole('region', {name:'把這個風格放進你的空間'});
    await upload.getByLabel('上傳空間照片', {exact:true}).waitFor({state:'attached'});
    await upload.getByLabel('上傳平面圖', {exact:true}).waitFor({state:'attached'});
    await upload.getByText(/沒有也沒關係，先用範例空間/).waitFor();
    assert.doesNotMatch(await main.innerText(), /畫出我的 3D|畫 3D|出 3D/, '#79 結果卡不說「畫 3D」');
    await button('幫我設計成我的空間').click();
    // #80: no sizes and no file: no conditions page, the living room with usual sizes in the chosen look.
    await title('正在把霧灰套進你的空間');
    await title('客廳・霧灰', 12000);
    assert.equal(await route(), 'result');
  });

  await step('#79 結果卡上傳空間照片：判讀中等待，送出後照片的房型套上選好的風格', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.goto(base);
    await page.locator('#entry-title').waitFor();
    await button(/^還沒想法？先看幾張圖/).click();
    await title('挑選室內風格');
    for (let i = 0; i < 9; i++) await button(i % 3 === 2 ? '略過' : '喜歡').click();
    await main.locator('.own-space-upload').waitFor();
    const sample = await readFile(new URL('./imagery/iso-living.jpg', import.meta.url));
    let releaseAbandoned;
    const abandoned = new Promise(resolve => { releaseAbandoned = resolve; });
    await page.route('**/api/read-plan', async route => {
      await abandoned;
      await route.fulfill({json:{photo:{room:'浴室', confidence:{room:'high'}, observations:[]}}}).catch(() => {});
    }, {times:1});
    const readingAbandoned = page.waitForRequest(request => request.url().endsWith('/api/read-plan'));
    await main.getByLabel('上傳空間照片', {exact:true}).setInputFiles({
      name:'已放棄.jpg', mimeType:'image/jpeg', buffer:sample,
    });
    await readingAbandoned;
    await button('再滑一次').click();
    releaseAbandoned();
    for (let i = 0; i < 3; i++) await button('喜歡').click();
    await button('就選這個風格').click();
    await main.locator('.own-space-upload').waitFor();
    assert.equal(await main.getByText('已放棄.jpg', {exact:true}).count(), 0);
    const look = (await main.locator('.swipe-result-card h1').textContent()).trim();
    await page.route('**/api/read-plan', route => route.fulfill({json:{rooms:[
      {name:'餐廳', len:'6', wid:'4'}, {name:'書房', len:'3', wid:'2.8'},
    ]}}), {times:1});
    await main.getByLabel('上傳平面圖', {exact:true}).setInputFiles({
      name:'先選的平面.pdf', mimeType:'application/pdf', buffer:Buffer.from('example-pdf'),
    });
    await main.getByText('已讀取平面圖：先選的平面.pdf', {exact:true}).waitFor();
    const staged = await page.evaluate(async id => {
      await window.draftStore.idle();
      return (await window.draftStore.read(id))?.draft.spaces.map(room => room.name);
    }, projectOf(page));
    assert.ok(!staged?.includes('餐廳'), '按確認前不上傳到草稿');
    let answer;
    const answered = new Promise(resolve => { answer = resolve; });
    await page.route('**/api/read-plan', async route => {
      assert.equal(route.request().postDataJSON().allowPhoto, true);
      await answered;
      await route.fulfill({json:{photo:{room:'臥室', confidence:{room:'high', windowType:'high'}, observations:['圖中可見一張雙人床'], windowType:'半窗'}}});
    }, {times:1});
    await main.getByLabel('上傳空間照片', {exact:true}).setInputFiles({name:'房間.jpg', mimeType:'image/jpeg',
      buffer:sample});
    const waiting = button('讀檔案中…');
    await waiting.waitFor();
    assert.equal(await waiting.isDisabled(), true, '判讀中主按鈕等待');
    answer();
    await main.getByText(/已讀取照片：臥室・半窗/).waitFor();
    assert.equal(await main.locator('.own-space-option[data-selected="true"] strong').textContent(), '上傳空間照片');
    await page.route('**/api/read-plan', route => route.fulfill({json:{photo:{
      room:'書房', confidence:{room:'medium', windowType:'high'}, windowType:'落地窗', observations:[],
    }}}), {times:1});
    await main.getByLabel('上傳空間照片', {exact:true}).setInputFiles({name:'部分確認.jpg', mimeType:'image/jpeg',
      buffer:sample});
    // #95: one row per field, grouped by what the design uses, what waits for 採用, what was seen and what is missing.
    const checkRow = (group, field) => main.locator('.photo-check-group[aria-label="' + group + '"] li[data-field="' + field + '"]');
    await checkRow('已用於設計', 'windowType').filter({hasText:'落地窗'}).waitFor();
    await checkRow('待確認', 'room').filter({hasText:'照片：書房・信心中'}).waitFor();
    await page.route('**/api/read-plan', route => route.fulfill({json:{photo:{
      room:'書房', confidence:{room:'medium', floorMaterial:'high'}, observations:['玻璃隔間'],
      floorMaterial:'灰色地毯', largeFurniture:[{label:'辦公桌', confidence:'high'}],
    }}}), {times:1});
    await main.getByLabel('上傳空間照片', {exact:true}).setInputFiles({name:'新空間.jpg', mimeType:'image/jpeg',
      buffer:sample});
    await checkRow('待確認', 'room').filter({hasText:'目前：客廳'}).waitFor();
    await checkRow('待確認', 'room').getByRole('button', {name:'採用書房', exact:true}).waitFor();
    await checkRow('請補充', 'windowType').filter({hasText:'照片看不出窗型'}).waitFor();
    await checkRow('已用於設計', 'floorMaterial').filter({hasText:'灰色地毯'}).waitFor();
    await checkRow('照片中看到', 'observations').filter({hasText:'玻璃隔間'}).waitFor();
    await checkRow('照片中看到', 'piece').filter({hasText:'辦公桌'}).filter({hasText:'信心高'}).waitFor();
    await button('採用書房').click();
    await main.getByText('已讀取照片：書房', {exact:true}).waitFor();
    await main.getByText('新空間.jpg', {exact:true}).waitFor();
    await button('幫我設計成我的空間').click();
    await title('正在把' + look + '套進你的空間');
    await title('書房・' + look, 15000);
    assert.equal(await route(), 'result');
    assert.equal(await main.locator('.focus-rooms').count(), 0, '上一張整戶圖的房間不會混進照片設計');
    const savedPhoto = await page.evaluate(async id => {
      const store = window.draftStore;
      await store.idle();
      const {draft} = await store.read(id);
      const [shot] = draft.spaces[0].photos;
      return {name:shot.name, count:draft.spaces[0].photos.length};
    }, projectOf(page));
    assert.deepEqual(savedPhoto, {name:'新空間.jpg', count:1});
    await photoCard();
    assert.match(await main.locator('.photo-summary-text').innerText(), /依照片帶入：書房、地板材質/);
    await button('平面').click();
    const photoPlan = await main.locator('.focus-scene-stage img').getAttribute('src');
    assert.match(decodeURIComponent(photoPlan), /書桌/);
    assert.match(decodeURIComponent(photoPlan), /窗型待確認/);
    await photoCard();
    await button('你的照片').click();
    await page.waitForFunction(() => document.querySelector('.original-photo img')?.naturalWidth > 0);
    await page.locator('.original-photo').getByRole('button', {name:'關閉', exact:true}).click();
    await page.unrouteAll({behavior:'ignoreErrors'});
  });

  await step('#95 照片核對：書房與衛浴（同一風格）逐欄列出已用於設計、待確認、照片中看到、請補充；採用中信心窗型才改平面；換照取消不變；手填尺寸重開仍在；免費守門', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    // The official read-plan answers for the repo's hq-study.jpg and hq-bath.jpg (TECH-DESIGN-95), replayed.
    const reads = {
      'hq-study':{photo:{room:'書房', floorMaterial:'淺色木地板', wallMaterial:'米白色塗裝牆面',
        largeFurniture:[{label:'書桌', confidence:'high'}, {label:'椅子', confidence:'high'}, {label:'書櫃', confidence:'high'}, {label:'收納櫃', confidence:'high'}],
        confidence:{room:'high', windowType:'medium', floorMaterial:'high', wallMaterial:'medium'}, windowType:'落地窗',
        observations:['右側有大面積窗戶並搭配透光簾。', '室內採光明亮。', '左側有整面木質開放書櫃與下方櫃體。', '天花板可見嵌燈。']}},
      'hq-bath':{photo:{room:'衛浴', floorMaterial:'米色石紋磁磚', wallMaterial:'米色石紋磁磚',
        largeFurniture:[{label:'浴櫃', confidence:'high'}, {label:'洗手台', confidence:'high'}, {label:'玻璃淋浴間', confidence:'high'}, {label:'鏡櫃', confidence:'medium'}],
        confidence:{room:'high', windowType:null, floorMaterial:'high', wallMaterial:'high'},
        observations:['可見乾濕分離玻璃淋浴間', '淋浴區後方有窗帶來採光', '有壁掛木質浴櫃與檯上盆', '天花與鏡櫃周邊有間接照明']}},
    };
    const picture = async name => ({name:name + '.jpg', mimeType:'image/jpeg', buffer:await readFile(new URL('./imagery/' + name + '.jpg', import.meta.url))});
    const read = async (name, label, root = main) => {
      await page.route('**/api/read-plan', route => route.fulfill({json:reads[name]}), {times:1});
      await root.getByLabel(label, {exact:true}).setInputFiles(await picture(name));
    };
    const row = (group, field, root = main) => root.locator('.photo-check-group[aria-label="' + group + '"] li[data-field="' + field + '"]');
    const toCard = async () => {
      await page.goto(base);
      await page.locator('#entry-title').waitFor();
      await button(/^還沒想法？先看幾張圖/).click();
      for (let i = 0; i < 3; i++) await button('喜歡').click();
      await button('就選這個風格').click();
      return (await main.locator('.swipe-result-card h1').textContent()).trim();
    };
    const stored = async id => page.evaluate(async key => { await window.draftStore.idle(); return (await window.draftStore.read(key))?.draft.spaces[0]; }, id);
    // 書房 on the style card: high-confidence room and floor are used, the medium-confidence window and wall wait.
    const look = await toCard();
    await read('hq-study', '上傳空間照片');
    await row('已用於設計', 'room').filter({hasText:'照片：書房・信心高'}).waitFor();
    await row('已用於設計', 'floorMaterial').filter({hasText:'淺色木地板'}).waitFor();
    await row('待確認', 'windowType').filter({hasText:'照片：落地窗・信心中'}).filter({hasText:'目前：尚未確認'}).waitFor();
    await row('待確認', 'wallMaterial').filter({hasText:'米白色塗裝牆面'}).waitFor();
    for (const piece of ['書桌', '椅子', '書櫃', '收納櫃']) await row('照片中看到', 'piece').filter({hasText:piece}).filter({hasText:'信心高'}).waitFor();
    await row('照片中看到', 'observations').filter({hasText:'左右以拍攝方向為準'}).waitFor();
    await row('請補充', 'size').filter({hasText:'先用常見值'}).waitFor();
    await row('請補充', 'position').waitFor();
    assert.equal(await main.locator('.photo-check-group li[data-field="enclosure"]').count(), 0, '書房沒有玻璃隔間項目');
    assert.ok(await main.locator('.photo-check-photo img').evaluate(img => img.complete && img.naturalWidth > 0), '原照在欄位旁');
    await button('採用落地窗').click();
    await row('已用於設計', 'windowType').filter({hasText:'落地窗'}).waitFor();
    await button('幫我設計成我的空間').click();
    await title('書房・' + look, 15000);
    const study = projectOf(page);
    assert.equal((await stored(study)).window, '落地窗');
    await viewMode('平面').click();
    const plan = decodeURIComponent(await main.locator('.focus-scene-plan').getAttribute('src'));
    assert.match(plan, /落地窗/, '採用後平面標出落地窗');
    assert.match(plan, /書桌/);
    await viewMode('環繞').click();
    // The 3D page's 「你的照片」: the same check, with its 補尺寸 leading to 修改空間.
    await photoCard();
    await button('你的照片').click();
    const dialog = page.locator('.original-photo');
    await row('已用於設計', 'windowType', dialog).filter({hasText:'落地窗'}).waitFor();
    await row('請補充', 'size', dialog).getByRole('button', {name:'補尺寸', exact:true}).click();
    const panel = page.locator('.space-edit-panel');
    await panel.waitFor();
    // Swapping in another photo shows its own check in the panel; 取消 leaves the room as it was.
    await read('hq-bath', '換照片', panel);
    await row('請補充', 'enclosure', panel).filter({hasText:'不會畫成隔間'}).waitFor();
    await row('請補充', 'windowType', panel).filter({hasText:'目前用落地窗'}).waitFor();
    await panel.getByRole('button', {name:'取消', exact:true}).click();
    await panel.waitFor({state:'detached'});
    assert.deepEqual(await stored(study).then(space => [space.kind, space.window, space.photos.length]), ['書房', '落地窗', 1]);
    // Typed sizes win and stay after a reload; the check says which ones are the owner's.
    await page.locator('.focus-edit-space').click();
    await panel.getByLabel('長（公尺）').fill('4.8');
    await panel.getByLabel('天花板高度（公尺）').fill('3.1');
    await panel.getByRole('button', {name:'套用', exact:true}).click();
    await panel.waitFor({state:'detached'});
    await page.reload();
    await title('書房・' + look, 15000);
    await photoCard();
    await button('你的照片').click();
    await row('請補充', 'size', dialog).filter({hasText:'長、高是你給的'}).filter({hasText:'4.8 × 3.2 × 3.1'}).waitFor();
    await row('已用於設計', 'windowType', dialog).filter({hasText:'落地窗'}).waitFor();
    // Adopting in 「你的照片」 is a design change that is kept after a reload.
    await row('待確認', 'wallMaterial', dialog).getByRole('button', {name:'採用米白色塗裝牆面', exact:true}).click();
    await page.reload();
    await title('書房・' + look, 15000);
    await photoCard();
    await button('你的照片').click();
    await row('已用於設計', 'wallMaterial', dialog).filter({hasText:'米白色塗裝牆面'}).waitFor();
    const planChooser = page.waitForEvent('filechooser');
    await row('請補充', 'position', dialog).getByRole('button', {name:'上傳平面圖', exact:true}).click();
    const fileInput = (await planChooser).element();
    assert.equal(await fileInput.getAttribute('aria-label'), '換平面圖');
    await editPanel().getByRole('button', {name:'取消', exact:true}).click();
    // Free: the check is for everyone; editing still asks to unlock.
    await page.goto(base + '#edit?project=' + study);
    await title('喜歡的話，把它變成你的');
    // 衛浴 with the same style: tiles used, the window and the glass shower are asked for, nothing is drawn as known.
    assert.equal(await toCard(), look, '同一個風格');
    await read('hq-bath', '上傳空間照片');
    await row('已用於設計', 'floorMaterial').filter({hasText:'米色石紋磁磚'}).waitFor();
    await row('已用於設計', 'wallMaterial').filter({hasText:'米色石紋磁磚'}).waitFor();
    await row('請補充', 'windowType').filter({hasText:'照片看不出窗型'}).waitFor();
    await row('請補充', 'enclosure').filter({hasText:'玻璃淋浴間'}).waitFor();
    await row('照片中看到', 'piece').filter({hasText:'洗手台'}).waitFor();
    await row('照片中看到', 'piece').filter({hasText:'鏡櫃'}).filter({hasText:'信心中'}).waitFor();
    await button('幫我設計成我的空間').click();
    await title('衛浴・' + look, 15000);
    await viewMode('平面').click();
    const bathPlan = decodeURIComponent(await main.locator('.focus-scene-plan').getAttribute('src'));
    assert.match(bathPlan, /洗手台/);
    assert.match(bathPlan, /窗型待確認/);
    await viewMode('環繞').click();
    await page.unrouteAll({behavior:'ignoreErrors'});
  });

  await step('#79 結果卡上傳整戶平面圖：留在推薦卡，送出後可切換原圖讀到的房間', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.goto(base);
    await page.locator('#entry-title').waitFor();
    await button(/^還沒想法？先看幾張圖/).click();
    for (let i = 0; i < 3; i++) await button('喜歡').click();
    await button('就選這個風格').click();
    const look = (await main.locator('.swipe-result-card h1').textContent()).trim();
    await page.route('**/api/read-plan', route => route.fulfill({json:{rooms:[
      {name:'臥室', len:'4.5', wid:'3.8'}, {name:'廚房', len:'3.2', wid:'2.8'},
    ]}}), {times:1});
    await main.getByLabel('上傳平面圖', {exact:true}).setInputFiles({
      name:'格局.pdf', mimeType:'application/pdf', buffer:Buffer.from('example-pdf'),
    });
    await main.getByText('已讀取平面圖：格局.pdf', {exact:true}).waitFor();
    assert.equal(await route(), 'refine');
    await button('幫我設計成我的空間').click();
    await title('臥室・' + look, 15000);
    assert.equal(await route(), 'result');
    await main.locator('.focus-rooms > summary').click();
    await button('廚房').click();
    await title('廚房・' + look);
  });

  await step('D1 換款連動：成品、編輯、報價、重開都是同一件試用商品', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    await say('想設計客廳，白色與木頭');
    await toSizes();
    await drawPlan();
    await title(/^客廳・/, 12000);
    const id = projectOf(page);
    await page.goto(base + '#materials?project=' + id);
    await title('單椅的規格示例');
    const card = main.locator('.product-spotlight'), meta = card.locator('.spot-meta');
    const options = main.getByRole('group', {name:'換一款'});
    const cheaper = options.getByRole('button', {name:/^省一點：換成/}), better = options.getByRole('button', {name:/^好一點：換成/});
    await cheaper.waitFor({timeout:15000});
    const amounts = text => text.match(/\d+(?:\.\d+)?/g).map(Number);
    const baselineQuote = amounts(await main.locator('.stage-quote strong').textContent());
    const offered = async option => ({picture:await option.locator('img').getAttribute('src'), lines:await option.locator('b, small').allTextContents()});
    const first = await offered(cheaper);
    const productId = first.picture.match(/mock-chair-0\d/)[0], [productName, productVariant] = first.lines[1].split('・'), productPrice = first.lines[3];
    await cheaper.click();
    // The room now has that product: the card, the picture, the price and the quote are the product's.
    await main.locator('.materials-note').getByText('已換成' + productName, {exact:false}).waitFor();
    assert.equal(await card.locator('img').getAttribute('src'), './imagery/catalog/' + productId + '.webp');
    assert.equal(await meta.locator('b').textContent(), '[品牌]・' + productVariant + ' ' + productName);
    assert.match(await meta.locator('small').first().textContent(), /^寬 [\d.]+ × 深 [\d.]+ × 高 [\d.]+ 公分$/);
    assert.equal(await meta.locator('small').nth(1).textContent(), '交期 [天數]・庫存 [狀態]');
    assert.equal(await meta.locator('.spot-price').textContent(), productPrice);
    assert.equal(await main.locator('.sample-note').textContent(), '試用商品與示意價格，不是可購買的商品。報價也是示意。');
    assert.equal(await options.getByRole('button', {pressed:true}).getAttribute('aria-label'), '現在這款：' + productName);
    const quote = async () => amounts(await main.locator('.materials-quote strong').textContent());
    const savedQuote = await quote();
    assert.ok(savedQuote.every((value, index) => value < baselineQuote[index]), '換成省一點後報價要變少：' + baselineQuote + ' → ' + savedQuote);
    assert.equal(await viewMode('等角').getAttribute('aria-pressed'), 'true', '換了之後看的是房間本身，不是風格參考照');
    // Nothing cheaper fits now; the next one up is offered with the difference to the current product.
    assert.equal(await options.getByRole('button', {name:/^省一點/}).isDisabled(), true);
    const next = await offered(better);
    assert.match(next.lines[3], /^NT\$ [\d,]+（\+[\d,]+）$/);
    await better.click();
    await main.locator('.materials-note').getByText('已換成' + next.lines[1].split('・')[0], {exact:false}).waitFor();
    assert.ok((await quote()).every((value, index) => value > savedQuote[index]), '換成好一點後報價變多');
    assert.equal(await options.getByRole('button', {name:/^省一點：換成/}).count(), 1, '換貴一點之後，可以再換回省的');
    assert.doesNotMatch(await main.locator('[data-panel="materials"]').innerText(), /示意價格$|現貨|2–3 週/m, '商品卡不放編出來的交期或庫存');
    // The pieces can be picked in the panel when the picture is not the reference photo.
    await main.getByRole('group', {name:'選擇客廳家具'}).getByRole('button', {name:'沙發', exact:true}).click();
    await title('沙發的規格示例', 15000);   // this page checks every product against the room when it redraws: slow on a busy runner
    await options.getByRole('button', {name:/^省一點：換成/}).waitFor({timeout:15000});
    assert.match(await options.getByRole('button', {name:/^省一點：換成/}).locator('img').getAttribute('src'), /mock-sofa-0[1-8]\.webp$/);
    await main.getByRole('group', {name:'選擇客廳家具'}).getByRole('button', {name:'單椅', exact:true}).click();
    await title('單椅的規格示例');
    const chair = async () => (await storedView(page, id)).draft.edits.curatedItems.filter(row => row.slotId === 'chair').map(row => [row.productId, row.name, row.unitPriceTwd]);
    const chosen = await offered(options.getByRole('button', {pressed:true}));
    const chosenId = chosen.picture.match(/mock-chair-0\d/)[0], chosenName = chosen.lines[1].split('・')[0], chosenPrice = Number(chosen.lines[3].replace(/\D/g, ''));
    assert.deepEqual(await chair(), [[chosenId, chosenName, chosenPrice]], '房間存的是這一件商品');
    const d1Quote = await main.locator('.materials-quote strong').textContent();
    await snap('d1-product-chosen');
    // Reloaded, and opened straight from its address: the same product, picture, price and quote.
    await page.reload();
    await title('單椅的規格示例');
    assert.equal(await card.locator('img').getAttribute('src'), './imagery/catalog/' + chosenId + '.webp');
    assert.ok((await meta.locator('b').textContent()).endsWith(' ' + chosenName));
    assert.equal(await meta.locator('.spot-price').textContent(), chosen.lines[3]);
    assert.equal(await main.locator('.materials-quote strong').textContent(), d1Quote);
    await options.getByRole('button', {name:/^好一點：換成|^省一點：換成/}).first().waitFor({timeout:15000});
    // The result page: the same quote, and its plan draws the product's size.
    await link('換好了，更新報價').click();
    await title('客廳・靜謐橡木', 12000);
    await main.locator('.focus-scene-stage[data-ready] canvas').waitFor({timeout:30000});
    const resultText = (await main.innerText()).replace(/\s+/g, ' ');
    assert.ok(resultText.includes(d1Quote), '成品頁的報價和 D1 相同：' + d1Quote);
    await page.waitForLoadState('networkidle');
    await snap('d1-product-result');
    // The editor: the same product is the chosen one under 換一件, the 3D view holds its model, and the quote is the same.
    await link('解鎖完整設計').first().click();
    await link('看方案').click();
    await openPaid();
    await page.waitForFunction(() => !document.querySelector('.edit-3d') || document.querySelector('.edit-3d-notice')?.textContent === '', null, {timeout:30000});
    await pickPiece('單椅');
    const trial = main.getByRole('group', {name:'試用商品'});
    await trial.waitFor({timeout:15000});
    assert.equal((await trial.getByRole('button', {pressed:true}).locator('strong').allTextContents()).join(), chosenName, '編輯頁選中的是同一件');
    const in3d = await page.evaluate(() => window.roomEditor3D?.catalog?.().filter(item => item.slotId === 'chair').map(item => [item.productId, item.unitPriceTwd]) ?? null);
    if (in3d) assert.deepEqual(in3d, [[chosenId, chosenPrice]], '3D 裡的單椅是同一件商品與價格');
    assert.equal(await main.locator('.quote-fold .stage-quote strong').textContent(), d1Quote, '編輯頁的報價相同');
    await main.locator('.edited-rows').getByText(chosenName, {exact:false}).first().waitFor();
    // Reopened: still the same.
    await page.reload();
    await page.waitForFunction(() => !document.querySelector('.edit-3d') || document.querySelector('.edit-3d-notice')?.textContent === '', null, {timeout:30000});
    assert.deepEqual(await chair(), [[chosenId, chosenName, chosenPrice]], '重開後還是同一件');
    assert.equal(await main.locator('.quote-fold .stage-quote strong').textContent(), d1Quote);
    // Back on D1 the editor's choice is what the card shows.
    await page.goto(base + '#materials?project=' + id);
    await title('單椅的規格示例');
    assert.equal(await card.locator('img').getAttribute('src'), './imagery/catalog/' + chosenId + '.webp');
    // The catalogue does not answer (another tab of the same home): the card still shows the saved product, nothing is
    // offered, and the catalogue is asked once, not over and over. 重新載入商品 asks again.
    const offline = await context.newPage(), offMain = offline.locator('main');
    let asked = 0;
    await offline.route('**/api/curate-space', route => { asked++; return route.fulfill({status:503, json:{error:'unavailable'}}); });
    await offline.goto(base + '#materials?project=' + id);
    await offMain.getByRole('heading', {level:1, name:'單椅的規格示例'}).waitFor();
    const retry = offMain.getByRole('button', {name:'重新載入商品', exact:true});
    await retry.waitFor();
    await offline.waitForTimeout(1200);
    assert.equal(asked, 1, '型錄沒有回應時只問一次，不會一直重試');
    assert.equal(await offMain.locator('.product-spotlight img').getAttribute('src'), './imagery/catalog/' + chosenId + '.webp');
    assert.equal(await offMain.getByRole('group', {name:'換一款'}).getByRole('button', {name:/^(省一點|好一點)/}).evaluateAll(nodes => nodes.every(node => node.disabled)), true,
      '沒有型錄時不提供切換');
    await offline.unroute('**/api/curate-space');
    await retry.click();
    await offMain.getByRole('group', {name:'換一款'}).getByRole('button', {name:/：換成/}).first().waitFor({timeout:15000});
    await offline.close();
  });

  await step('D1 換款的邊界：勾掉的工項、舊價階與復原、轉過角度、拿掉的家具', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    const amounts = text => text.match(/\d+(?:\.\d+)?/g).map(Number);
    const options = main.getByRole('group', {name:'換一款'});
    const d1 = async id => { await page.goto(base + '#materials?project=' + id); await title('單椅的規格示例'); };
    const d1Quote = async () => amounts(await main.locator('.materials-quote strong, .stage-quote strong').first().textContent());
    await say('想設計客廳，白色與木頭');
    await toSizes();
    await drawPlan();
    await title(/^客廳・/, 12000);
    const id = projectOf(page);
    // (1) A row unchecked in the result page's estimate is left out of "the quote" on every page of this home,
    // and of what a change of product says it adds or takes off.
    await title('客廳・靜謐橡木', 12000);
    await main.locator('.focus-scene-stage[data-ready] canvas').waitFor({timeout:30000});
    await main.locator('.focus-result-info > summary').click();
    await button('看報價明細').click();
    const sheet = main.getByRole('dialog', {name:'報價明細'});
    const summary = main.locator('.focus-result-info summary strong').first();
    const full = amounts(await summary.textContent());
    const total = async () => Number((await sheet.getByLabel('報價合計').textContent()).replace(/[^0-9]/g, ''));
    const totalBefore = await total();
    await sheet.getByRole('checkbox', {name:'地坪'}).uncheck();
    assert.ok(await total() < totalBefore, '勾掉地坪後明細合計變少');
    await button('‹ 回 3D').click();
    const withoutFloor = amounts(await summary.textContent());
    assert.ok(withoutFloor.every((value, index) => value < full[index]), '成品頁的報價跟著變少：' + full + ' → ' + withoutFloor);
    await page.waitForLoadState('networkidle');
    await d1(id);
    assert.deepEqual(await d1Quote(), withoutFloor, 'D1 的報價和成品頁勾掉地坪後相同');
    await options.getByRole('button', {name:/^省一點：換成/}).click();
    const note = await main.locator('.materials-note').textContent();
    const afterSwap = await d1Quote();
    assert.deepEqual(amounts(note.match(/（([^）]*萬)）/)[1]), afterSwap, '換款提示裡的合計就是現在的報價：' + note);
    await link('換好了，更新報價').click();
    await title('客廳・靜謐橡木', 12000);
    await main.locator('.focus-scene-stage[data-ready] canvas').waitFor({timeout:30000});
    assert.deepEqual(amounts(await main.locator('.focus-result-info summary strong').first().textContent()), afterSwap, '成品頁同一個數字');
    await page.waitForLoadState('networkidle');
    await link('解鎖完整設計').first().click();
    await link('看方案').click();
    await openPaid();
    const editorQuote = async () => amounts(await main.locator('.quote-fold .stage-quote strong').textContent());
    assert.deepEqual(await editorQuote(), afterSwap, '編輯頁同一個數字');
    await page.goto(base + '#drawings?project=' + id);
    await main.getByText(/客廳初步報價（示意）/).first().waitFor();
    assert.ok((await main.innerText()).replace(/\s+/g, ' ').includes(afterSwap.join('–') + ' 萬'), '施工圖頁同一個數字');

    // (2) A home saved with the older price step (好一點), before any product was chosen: choosing a product ends the
    // step in this room inside the same change, so the note, the total and undo agree. The step stays on the home for
    // its other rooms (#76).
    const withTier = async tier => {
      const record = await stored(page, id);
      // No product in the room yet: v1 keeps them as curatedItems; a v2 room (AD-102) as the piece's placement with a
      // quote, which goes back to the illustrative chair facing the same way.
      const edits = record.draft.edits;
      const noProduct = edits?.v === 2 ? {...edits, placements:edits.placements.map(p => !p.quote ? p
        : (({quote, sizeMm, ...rest}) => ({...rest, selection:{itemId:'piece:chair', variantIndex:0}, rotationY:pieceRotation('chair', p.rotationY)}))(p))} : {...edits, curatedItems:[]};
      await rawStore(page, {put:{...record, draft:{...record.draft, materialTier:tier, edits:noProduct}}});
      await page.reload();
    };
    await d1(id);
    await withTier('plus');
    await title('單椅的規格示例');
    const stepped = await d1Quote();
    assert.ok(stepped.every((value, index) => value > withoutFloor[index]), '舊價階讓報價多一截：' + withoutFloor + ' → ' + stepped);
    await options.getByRole('button', {name:/^好一點：換成/}).click();
    const tierNote = await main.locator('.materials-note').textContent();
    const afterTier = await d1Quote();
    assert.deepEqual(amounts(tierNote.match(/（([^）]*萬)）/)[1]), afterTier, '提示的合計和頁面上的報價一致：' + tierNote);
    assert.match(tierNote, /原本「好一點」的示意價差（\+2 萬）已改用這件商品的價格。$/, '提示說明舊價階結束，差額才對得上');
    assert.doesNotMatch(note, /示意價差/, '沒有舊價階時不提');
    assert.equal((await stored(page, id)).draft.materialTier, 'plus', '價階留在這個家，只是這間改用商品價（#76）');
    await page.goto(base + '#edit?project=' + id);
    assert.deepEqual(await editorQuote(), afterTier);
    await button('復原上一步').click();
    assert.deepEqual(await editorQuote(), stepped, '復原回到換之前的報價，含舊價階');
    assert.equal((await stored(page, id)).draft.materialTier, 'plus');

    // (3) The chair was turned 15° in the editor: products are still offered, and the one chosen keeps that angle.
    // The same edit in the room's own format: v1 overrides, or (AD-102: the room is v2 since its first change) placements.
    const withEdits = async (change, changeV2) => {
      const record = await stored(page, id), edits = structuredClone(record.draft.edits);
      const keys = edits.v === 2 ? await page.evaluate(async state => (await import('./fast-route/lib/placements-layout.js')).placementKeys(state), edits) : null;
      const idOf = key => Object.keys(keys).find(instanceId => keys[instanceId] === key);
      await rawStore(page, {put:{...record, draft:{...record.draft, materialTier:'base', edits:edits.v === 2 ? changeV2(edits, idOf) : change(edits)}}});
      await page.reload();
    };
    await d1(id);
    await withEdits(edits => ({...edits, rotations:{...edits.rotations, chair:15 * Math.PI / 180}}), (state, idOf) => {
      const chair = state.placements.find(p => p.instanceId === idOf('chair'));
      chair.rotationY = (chair.rotationY + 15 * Math.PI / 180) % (2 * Math.PI);
      chair.origin = 'user';
      return state;
    });
    await title('單椅的規格示例');
    const turned = options.getByRole('button', {name:/：換成/});
    await turned.first().waitFor({timeout:15000});
    await turned.first().click();
    await main.locator('.materials-note').waitFor();
    const row = (await storedView(page, id)).draft.edits.curatedItems.find(item => item.slotId === 'chair');
    assert.equal(row.placement.rotationDegrees, 285, '換上的商品保留轉過的角度');
    assert.equal((await storedView(page, id)).draft.edits.rotations?.chair, undefined);

    // (4) The chair was taken out in the editor: D1 says the room has none, with no specs and no current choice.
    await withEdits(edits => ({...edits, removed:[...(edits.removed ?? []), 'chair']}), (state, idOf) => {
      // As the shared remove does it (placement-actions.js): the chair has no companion that goes with it.
      const chair = state.placements.find(p => p.instanceId === idOf('chair'));
      const {instanceId, selection, position, rotationY, sizeMm} = chair;
      return {...state, placements:state.placements.filter(p => p !== chair),
        removedDefaults:[...state.removedDefaults, {instanceId, selection, position, rotationY, ...(sizeMm && {sizeMm})}]};
    });
    await title('單椅的規格示例');
    await main.locator('.product-spotlight.no-piece').getByText('房內沒有單椅', {exact:true}).waitFor();
    assert.equal(await main.locator('.spot-price, .sample-note').count(), 0, '沒有規格與價格');
    assert.equal(await options.count(), 0, '沒有現款與換款');
    assert.doesNotMatch(await main.locator('[data-panel="materials"]').innerText(), /磚紅休閒椅|現在這款/);
    // The sofa is still there.
    await main.getByRole('group', {name:'選擇客廳家具'}).getByRole('button', {name:'沙發', exact:true}).click();
    await title('沙發的規格示例', 15000);   // this page checks every product against the room when it redraws: slow on a busy runner
    await options.getByRole('button', {name:/^現在這款/}).waitFor();
  });

  await step('D1 換款的幾何：沙發模型不穿牆，轉過的商品在 3D、平面、選取框與 A-01 同一個角度，重開也一樣', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    const options = main.getByRole('group', {name:'換一款'});
    const editorViews = main.getByRole('group', {name:'編輯畫面'});
    // The piece chooser: the buttons above the card, or (desktop, photo view) the spot on the picture.
    const pick = async name => {
      const chooser = main.getByRole('group', {name:'選擇客廳家具'}).getByRole('button', {name, exact:true});
      if (await chooser.isVisible()) await chooser.click(); else await main.getByRole('button', {name:'查看' + name, exact:true}).click();
      await title(name + '的規格示例');
    };
    const view3d = async () => {
      await editorViews.getByRole('button', {name:'3D', exact:true}).click();
      await page.waitForFunction(() => document.querySelector('.edit-3d-notice')?.textContent === '' && window.roomEditor3D?.bounds?.('sofa'), null, {timeout:30000});
    };
    /** The model in the live 3D view, from its own vertices: spans along the room and the gap to each wall, in mm. */
    const model = key => page.evaluate(key => {
      const box = window.roomEditor3D.bounds(key), room = window.roomEditor3D.room(), mm = value => Math.round(value * 1000);
      return {spans:[mm(box.maxX - box.minX), mm(box.maxZ - box.minZ)],
        gaps:[mm(box.minX + room.w / 2), mm(room.w / 2 - box.maxX), mm(box.minZ + room.d / 2), mm(room.d / 2 - box.maxZ)]};
    }, key);
    /** The editor plan as drawn on screen: selection frame and outline of a piece (spans in mm), and whether its label is level. */
    const drawn = key => page.evaluate(key => {
      const svg = document.querySelector('main svg.room-reference-plan'), piece = svg.querySelector('[data-piece="' + key + '"]');
      const perMetre = svg.getScreenCTM().a * Number(svg.dataset.scale);
      const spans = node => { const box = node.getBoundingClientRect(); return [Math.round(box.width / perMetre * 1000), Math.round(box.height / perMetre * 1000)]; };
      const frame = piece.querySelector('rect'), outline = svg.querySelector('g[data-product="' + piece.dataset.product + '"]');
      return {turn:Math.round(Number(piece.dataset.turn) * 180 / Math.PI), frame:spans(frame), outline:spans(outline.querySelector('rect')),
        frameTurn:frame.getAttribute('transform') ?? '', outlineTurn:outline.getAttribute('transform') ?? '', labelTurn:piece.querySelector('text').getAttribute('transform') ?? ''};
    }, key);
    const close = (got, want, tolerance = 3) => got.every((value, index) => Math.abs(value - want[index]) <= tolerance);
    await say('想設計客廳，白色與木頭');
    await toSizes();
    await (await sizeForm()).getByLabel('長（公尺）').fill('5.6');
    await (await sizeForm()).getByLabel('寬（公尺）').fill('4.7');
    await drawPlan();
    await title(/^客廳・/, 12000);
    const id = projectOf(page);
    const row = async slot => (await storedView(page, id)).draft.edits.curatedItems.find(item => item.slotId === slot);

    // The sofa button on D1: the cheapest sofa that fits stands against the left wall, turned 90°.
    await page.goto(base + '#materials?project=' + id);
    await title('單椅的規格示例');
    await pick('沙發');
    await options.getByRole('button', {name:/^省一點：換成/}).click();
    await main.locator('.materials-note').waitFor();
    const sofa = await row('sofa');
    assert.equal(sofa.placement.rotationDegrees, 90);
    const sofaFootprint = [Math.round(sofa.placement.sx * 1000), Math.round(sofa.placement.sz * 1000)];
    assert.deepEqual(sofaFootprint, [sofa.dimensionsMm.depth, sofa.dimensionsMm.width], '佔地是深 × 寬：沙發背靠左牆');
    await pick('單椅');
    await options.getByRole('button', {name:/^省一點：換成/}).click();
    await main.locator('.materials-note').waitFor();
    const chair = await row('chair');

    await link('換好了，更新報價').click();
    await title('客廳・靜謐橡木', 12000);
    await link('解鎖完整設計').first().click();
    await link('看方案').click();
    await openPaid();
    await view3d();
    const sofaModel = await model('sofa');
    assert.ok(close(sofaModel.spans, sofaFootprint, 25), '沙發模型的外框就是碰撞用的佔地：' + sofaModel.spans + '，佔地 ' + sofaFootprint);
    assert.ok(sofaModel.gaps.every(gap => gap >= 0), '沙發模型在四面牆之內：' + sofaModel.gaps);
    const chairModel = await model('chair');
    assert.ok(close(chairModel.spans, [Math.round(chair.placement.sx * 1000), Math.round(chair.placement.sz * 1000)], 25), '單椅模型也是：' + chairModel.spans);

    // Turn the chair product 15° in the editor: it was at 270°, so it now faces 285°.
    await (await askBox()).fill('單椅轉 15 度');
    await sendEdit();
    await main.locator('.ai-preview button.primary').click();
    await editorViews.getByRole('button', {name:'平面', exact:true}).click();
    await main.locator('svg.room-reference-plan [data-piece="chair"]').waitFor();
    const {width, depth} = chair.dimensionsMm, lean = 15 * Math.PI / 180;
    // 285° is 15° past sideways: the product's depth lies mostly along the room's width.
    const turnedSpans = [Math.round(depth * Math.cos(lean) + width * Math.sin(lean)), Math.round(depth * Math.sin(lean) + width * Math.cos(lean))];
    const checkPlan = async when => {
      const plan = await drawn('chair');
      assert.equal(plan.turn, 285, when + '：單椅朝 285°');
      assert.ok(close(plan.frame, turnedSpans), when + '：選取框是轉過的矩形 ' + plan.frame + '，應為 ' + turnedSpans);
      assert.ok(close(plan.outline, turnedSpans), when + '：家具輪廓相同 ' + plan.outline);
      assert.match(plan.frameTurn, /^rotate\(-285\)$/, when);
      assert.match(plan.outlineTurn, /^rotate\(-285 /, when);
      assert.equal(plan.labelTurn, '', when + '：文字保持水平');
    };
    const check3d = async when => {
      await view3d();
      const turned = await model('chair');
      assert.ok(close(turned.spans, turnedSpans, 25), when + '：3D 模型的外框和平面一致 ' + turned.spans + '，應為 ' + turnedSpans);
      assert.ok(close((await model('sofa')).spans, sofaFootprint, 25), when + '：沙發不變');
    };
    await checkPlan('轉過之後');
    await check3d('轉過之後');
    const sheetOutline = () => page.evaluate(productId => {
      const image = [...document.querySelectorAll('main img')].find(node => node.dataset.sheet === 'A-01');
      const sheet = new DOMParser().parseFromString(decodeURIComponent(image.src.split(',')[1]), 'image/svg+xml');
      const group = sheet.querySelector('g[data-product="' + productId + '"]'), rect = group.querySelector('rect');
      return {turn:group.getAttribute('transform') ?? '', ratio:Number(rect.getAttribute('width')) / Number(rect.getAttribute('height'))};
    }, chair.productId);
    await page.goto(base + '#drawings?project=' + id);
    await main.getByText(/客廳初步報價（示意）/).first().waitFor();
    const onSheet = await sheetOutline();
    assert.match(onSheet.turn, /^rotate\(-285 /, 'A-01 的單椅轉同一個角度');
    assert.ok(Math.abs(onSheet.ratio - width / depth) < 0.01, 'A-01 畫的是商品自己的寬 × 深：' + onSheet.ratio);

    // The same home, opened again.
    await page.reload();
    await page.goto(base + '#edit?project=' + id);
    await editorViews.getByRole('button', {name:'平面', exact:true}).click();
    await main.locator('svg.room-reference-plan [data-piece="chair"]').waitFor();
    await checkPlan('重開之後');
    await check3d('重開之後');
    assert.ok((await model('sofa')).gaps.every(gap => gap >= 0), '重開之後沙發仍在牆內');
  });

  await step('S3 補驗：全不填、部分填、輸錯再修、全填都分得出來源，3D 可以回去改尺寸', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    await say('客廳要安靜，白色和木頭');
    const id = projectOf(page);
    await toSpacePage();
    await title('客廳有多大？');
    const lengthBox = main.getByLabel('長（公尺）'), widthBox = main.getByLabel('寬（公尺）'), heightBox = main.getByLabel('天花板高度（公尺）');
    const notes = () => main.locator('.space-row small').allTextContents();
    // The size the 3D was built with, read from its plan view.
    const built = async () => {
      await title(/^客廳・/, 12000);
      await viewMode('平面').click();
      return (await main.getByRole('img', {name:/^客廳平面配置・/}).getAttribute('alt')).split('・')[1];
    };
    const backToSizes = async () => {
      // The 3D page edits conditions in place (D3); this step checks the first-run size page itself, opened directly.
      await page.evaluate(home => { location.hash = '#space?project=' + home; }, id);
      await title('客廳有多大？');
      assert.equal(await route(), 'space');
      assert.equal(projectOf(page), id, '回到同一個案子');
      await main.getByText('你選的感覺・靜謐橡木', {exact:true}).waitFor();
    };
    // Nothing typed: the usual sizes are in the fields and both rows say so.
    assert.deepEqual(await notes(), ['常見尺寸，可以改', '不知道就先這樣']);
    assert.deepEqual([await lengthBox.inputValue(), await widthBox.inputValue(), await heightBox.inputValue()], ['5.6', '4.7', '2.8']);
    await drawPlan();
    assert.equal(await built(), '5600 × 4700 × 2800 mm');
    await backToSizes();
    // Only the length is changed: the page says which one is the user's and which is the usual value.
    await lengthBox.fill('6.2');
    assert.deepEqual(await notes(), ['長是你給的，寬先用常見值 4.7，可以改', '不知道就先這樣']);
    await snap('s3-partial-sizes');
    await drawPlan();
    assert.equal(await built(), '6200 × 4700 × 2800 mm');
    await backToSizes();
    assert.equal(await lengthBox.inputValue(), '6.2', '回來時填過的數值還在');
    assert.equal(await widthBox.inputValue(), '4.7', '沒填的仍是常見值');
    // A wrong number: the row says what is allowed, and the 3D is not built until it is fixed.
    await widthBox.fill('99');
    assert.deepEqual(await notes(), ['寬要在 2–60 公尺之間，改好才能畫', '不知道就先這樣']);
    await button('幫我設計成我的空間').click();
    await page.waitForTimeout(200);
    assert.equal(await route(), 'space', '輸錯時不往下走');
    await heightBox.fill('1');
    assert.equal((await notes())[1], '高度要在 2–12 公尺之間，改好才能畫');
    // Fixed, and now everything is filled in.
    await widthBox.fill('4.1');
    await heightBox.fill('2.6');
    assert.deepEqual(await notes(), ['照你給的，可以改', '照你給的，可以改']);
    await drawPlan();
    assert.equal(await built(), '6200 × 4100 × 2600 mm');
    // Back once more and forward again: still the same home with the same numbers.
    await backToSizes();
    assert.deepEqual([await lengthBox.inputValue(), await widthBox.inputValue(), await heightBox.inputValue()], ['6.2', '4.1', '2.6']);
    await drawPlan();
    await title(/^客廳・/, 12000);
    assert.equal(projectOf(page), id, '再往前仍是同一個案子');
    // Emptying a field gives it back to the usual value.
    await backToSizes();
    await lengthBox.fill('');
    assert.equal((await notes())[0], '長先用常見值 5.6，寬是你給的，可以改');
    // 「先用常見尺寸」 with a wrong number left in a field drops that number and keeps the rest.
    await lengthBox.fill('0.5');
    await button(mobile ? '先用常見尺寸' : '不知道，先用常見尺寸').click();
    assert.equal(await built(), '5600 × 4100 × 2600 mm');
  });

  await step('D：3D 頁上方有「平面」分頁與「修改空間」，同頁面板套用原地重畫、取消不變、報價面板沒有文字連結', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    await say('客廳要安靜，白色和木頭');
    const id = projectOf(page);
    await title(/^客廳・/, 12000);
    const heading = await main.getByRole('heading', {level:1}).textContent();
    const editButton = main.getByRole('button', {name:'修改空間'});
    const panel = page.locator('.space-edit-panel');
    // D5: both controls are on the first screen, no scrolling.
    for (const control of [editButton, viewMode('平面')]) {
      const box = await control.boundingBox();
      assert.ok(box && box.y >= 0 && box.y + box.height <= viewport.height && box.x >= 0 && box.x + box.width <= viewport.width, '首屏看得到控制項');
    }
    assert.equal(await page.evaluate(() => scrollY), 0);
    // D4: the quote panel holds only the quote and the checks.
    await main.locator('.focus-result-info > summary').click();
    const info = main.locator('.focus-info-panel');
    await info.waitFor();
    for (const text of ['查看平面配置', '修改空間條件', '查看平面']) assert.equal(await info.getByText(text).count(), 0, '報價面板不放 ' + text);
    // One quote line is unticked, to be kept through the edits below.
    await info.getByRole('button', {name:'看報價明細'}).click();
    const sheet = page.locator('.result-quote-sheet');
    const boxes = sheet.locator('input[type=checkbox]');
    await boxes.first().uncheck();
    const unticked = await boxes.evaluateAll(list => list.map(box => box.checked));
    await sheet.getByRole('button', {name:'‹ 回 3D'}).click();
    // D1: 平面 is a view tab; the plan is shown in the same viewer.
    await viewMode('平面').click();
    const plan = () => main.getByRole('img', {name:/^客廳平面配置・/});
    await plan().waitFor();
    assert.equal(await route(), 'result');
    const builtBefore = (await plan().getAttribute('alt')).split('・')[1];
    // D3 cancel: changes are thrown away, nothing is redrawn, the page stays.
    await editButton.click();
    await panel.waitFor();
    const panelBox = await panel.boundingBox();
    if (mobile) assert.ok(panelBox.height >= viewport.height - 1 && panelBox.width >= viewport.width - 1, '手機為全高底部面板');
    else assert.ok(panelBox.x > viewport.width / 2 && panelBox.height >= viewport.height - 1, '桌機為右側抽屜');
    await snap('d3-panel');
    await panel.getByLabel('長（公尺）').fill('7');
    await panel.getByLabel('房型').selectOption('書房');
    await panel.getByRole('button', {name:'取消', exact:true}).click();
    await panel.waitFor({state:'detached'});
    assert.equal(await main.getByRole('heading', {level:1}).textContent(), heading, '取消不改房型');
    assert.equal((await plan().getAttribute('alt')).split('・')[1], builtBefore, '取消不改尺寸');
    // Esc is a cancel too.
    await editButton.click();
    await panel.getByLabel('長（公尺）').fill('8');
    await page.keyboard.press('Escape');
    await panel.waitFor({state:'detached'});
    assert.equal((await plan().getAttribute('alt')).split('・')[1], builtBefore);
    // A replaced floor plan is read inside the panel (no size typed yet, so its sizes are used); 取消 puts everything back.
    const planImage = {name:'客廳平面圖.jpg', mimeType:'image/jpeg', buffer:await readFile(new URL('./imagery/iso-living.jpg', import.meta.url))};
    const readPlan = () => page.route('**/api/read-plan', route => route.fulfill({json:{rooms:[{name:'工作室',len:'3.9',wid:'3.1'}]}}), {times:1});
    await readPlan();
    await editButton.click();
    await panel.getByLabel('天花板高度（公尺）').fill('3.47');
    await panel.getByLabel('窗型').selectOption('落地窗');
    await panel.getByLabel('換平面圖').setInputFiles(planImage);
    await page.waitForFunction(() => document.querySelector('.space-edit-panel input[aria-label="長（公尺）"]')?.value === '3.9');
    assert.equal(await panel.getByLabel('天花板高度（公尺）').inputValue(), '3.47', '讀圖保留尚未套用的高度');
    assert.equal(await panel.getByLabel('窗型').inputValue(), '落地窗', '讀圖保留尚未套用的窗型');
    assert.equal(await route(), 'result', '讀平面圖時面板留在 3D 頁');
    await panel.getByRole('button', {name:'取消', exact:true}).click();
    await panel.waitFor({state:'detached'});
    assert.equal((await plan().getAttribute('alt')).split('・')[1], builtBefore, '取消後不採用新平面圖');
    await readPlan();
    await editButton.click();
    await panel.getByLabel('換平面圖').setInputFiles(planImage);
    await page.waitForFunction(() => document.querySelector('.space-edit-panel input[aria-label="長（公尺）"]')?.value === '3.9');
    await page.evaluate(project => { location.hash = '#result?project=' + project + '&view=plan'; }, id);
    await panel.waitFor({state:'detached'});
    assert.equal((await plan().getAttribute('alt')).split('・')[1], builtBefore, '離開未套用的面板也不採用新平面圖');
    await readPlan();
    await editButton.click();
    await panel.getByLabel('換平面圖').setInputFiles(planImage);
    await page.waitForFunction(() => document.querySelector('.space-edit-panel input[aria-label="長（公尺）"]')?.value === '3.9');
    await panel.getByRole('button', {name:'套用'}).click();
    await panel.waitFor({state:'detached'});
    await plan().waitFor();
    assert.match((await plan().getAttribute('alt')).split('・')[1], /^3900 × 3100 /, '套用新平面圖的尺寸');
    assert.equal(await route(), 'result');
    // A wrong number is said in the panel and nothing is applied.
    await editButton.click();
    await panel.getByLabel('寬（公尺）').fill('99');
    await panel.getByRole('button', {name:'套用'}).click();
    await panel.getByText('寬要在 2–60 公尺之間').waitFor();
    // D3 apply: the 3D is redrawn in place with the new size and window; style and quote ticks stay.
    await panel.getByLabel('寬（公尺）').fill('4.2');
    await panel.getByLabel('長（公尺）').fill('6.5');
    await panel.getByLabel('窗型').selectOption('落地窗');
    await panel.getByRole('button', {name:'套用'}).click();
    await panel.waitFor({state:'detached'});
    assert.equal(await route(), 'result', '套用後仍在 3D 頁，不到 #space');
    assert.equal(projectOf(page), id);
    await plan().waitFor();
    assert.match((await plan().getAttribute('alt')).split('・')[1], /^6500 × 4200 /);
    assert.equal(await main.getByRole('heading', {level:1}).textContent(), heading, '風格與房名不變');
    await main.locator('.focus-result-info > summary').click();
    await main.locator('.focus-info-panel').getByRole('button', {name:'看報價明細'}).click();
    assert.deepEqual(await page.locator('.result-quote-sheet input[type=checkbox]').evaluateAll(list => list.map(box => box.checked)), unticked, '報價勾選保留');
    await page.locator('.result-quote-sheet').getByRole('button', {name:'‹ 回 3D'}).click();
    // Changing the room type renames an assumed room and keeps the look.
    await editButton.click();
    await panel.getByLabel('房型').selectOption('書房');
    await panel.getByRole('button', {name:'套用'}).click();
    await title(/^書房・靜謐橡木/, 12000);
    assert.equal(await route(), 'result');
    await snap('d3-applied');
    // 取消 after a photo was read in the panel: the room is as it was, and the photo was never saved.
    const mediaKeys = () => page.evaluate(() => new Promise((resolve, reject) => {
      const open = indexedDB.open('interior-design.drafts');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const request = open.result.transaction(['media']).objectStore('media').getAllKeys();
        request.onsuccess = () => { open.result.close(); resolve(request.result.map(String).sort()); };
        request.onerror = () => reject(request.error);
      };
    }));
    const mediaBack = async (want, why) => {
      for (let tries = 0; tries < 50 && JSON.stringify(await mediaKeys()) !== JSON.stringify(want); tries++) await page.waitForTimeout(100);
      assert.deepEqual(await mediaKeys(), want, why);
    };
    const roomPlan = () => main.getByRole('img', {name:/^書房平面配置・/});
    const appliedHeading = await main.getByRole('heading', {level:1}).textContent();
    const appliedPlan = (await roomPlan().getAttribute('alt')).split('・')[1];
    await page.evaluate(() => window.draftStore.idle());
    const mediaBefore = await mediaKeys();
    const photo = {name:'房間.jpg', mimeType:'image/jpeg', buffer:await readFile(new URL('./imagery/iso-living.jpg', import.meta.url))};
    await page.route('**/api/read-plan', route => route.fulfill({json:{photo:{room:'餐廳', confidence:{room:'high',windowType:'high'},
      observations:['圖中可見一面半窗'], windowType:'半窗'}}}), {times:1});
    await editButton.click();
    await panel.getByLabel('換照片', {exact:true}).setInputFiles(photo);
    await page.waitForFunction(() => [...document.querySelectorAll('.space-edit-panel button')].some(node => node.textContent === '套用' && !node.disabled));
    await page.evaluate(() => window.draftStore.idle());
    assert.deepEqual(await mediaKeys(), mediaBefore, '套用前原圖不寫入儲存');
    await panel.getByRole('button', {name:'取消', exact:true}).click();
    await panel.waitFor({state:'detached'});
    assert.equal(await main.getByRole('heading', {level:1}).textContent(), appliedHeading, '讀過照片再取消，房型不變');
    assert.equal((await roomPlan().getAttribute('alt')).split('・')[1], appliedPlan, '讀過照片再取消，尺寸不變');
    await mediaBack(mediaBefore, '取消後讀進來的照片也刪掉');
    // 取消 while a photo is still being read: the read stops, nothing changes, nothing is left behind.
    await page.route('**/api/read-plan', () => {}, {times:1});
    await editButton.click();
    await panel.getByLabel('換照片', {exact:true}).setInputFiles(photo);
    const busy = panel.getByRole('button', {name:'讀檔中…', exact:true});
    await busy.waitFor();
    assert.equal(await busy.isDisabled(), true, '讀檔中不能套用');
    await panel.getByRole('button', {name:'取消', exact:true}).click();
    await panel.waitFor({state:'detached'});
    assert.equal(await route(), 'result');
    assert.equal(await main.getByRole('heading', {level:1}).textContent(), appliedHeading);
    assert.equal((await roomPlan().getAttribute('alt')).split('・')[1], appliedPlan);
    await mediaBack(mediaBefore, '讀到一半取消，也不留照片');
    await page.unrouteAll({behavior:'ignoreErrors'});
    await page.route('**/api/read-plan', route => route.fulfill({json:{photo:{room:'書房',
      confidence:{room:'high',windowType:'high'}, observations:[], windowType:'半窗'}}}), {times:1});
    await editButton.click();
    await panel.getByLabel('換照片', {exact:true}).setInputFiles(photo);
    await panel.getByRole('button', {name:'套用', exact:true}).waitFor();
    const otherTab = await context.newPage();
    await otherTab.goto(base);
    await otherTab.evaluate(() => window.draftStore.idle());
    await otherTab.close();
    assert.deepEqual(await mediaKeys(), mediaBefore, '另一個分頁開啟時仍無未套用照片');
    await panel.getByRole('button', {name:'套用', exact:true}).click();
    await panel.waitFor({state:'detached'});
    await page.evaluate(() => window.draftStore.idle());
    assert.equal((await mediaKeys()).length, mediaBefore.length + 1, '套用後才寫入原圖');
    // In photo layout, the original is available from the result.
    await photoCard();
    await button('你的照片').click();
    await page.waitForFunction(() => document.querySelector('.original-photo img')?.naturalWidth > 0);
    await page.locator('.original-photo').getByRole('button', {name:'關閉', exact:true}).click();
    // While walking, 「修改空間」 is in the same place and opens the same panel; 取消 stays in the walk.
    await viewMode('走進去').click();
    await editButton.click();
    await panel.waitFor();
    await panel.getByRole('button', {name:'取消', exact:true}).click();
    await panel.waitFor({state:'detached'});
    assert.equal(await viewMode('走進去').getAttribute('aria-pressed'), 'true');
    await button('離開').click();
    assert.equal(await viewMode('環繞').getAttribute('aria-pressed'), 'true');
    await main.getByRole('link', {name:'回首頁', exact:true}).click();
    await page.locator('#entry-title').waitFor();
  });

  await step('D4：編輯頁「更多」裡的「修改空間」開同一個面板，選單隨即收起，取消回到「更多」', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    await say('想設計書房，白色與木頭');
    await title(/^書房・/, 12000);
    await subscribe();
    await openPaid();
    const more = main.getByRole('button', {name:'更多', exact:true});
    const panel = page.locator('.space-edit-panel');
    await more.click();
    assert.equal(await main.getByRole('link', {name:/空間條件|修改空間/}).count(), 0, '編輯頁沒有回到空間條件頁的連結');
    await page.getByRole('menuitem', {name:'修改空間', exact:true}).click();
    await panel.waitFor();
    assert.equal(await page.locator('.more-menu').count(), 0, '開面板時「更多」選單已收起');
    assert.equal(await more.getAttribute('aria-expanded'), 'false');
    await panel.getByRole('button', {name:'取消', exact:true}).click();
    await panel.waitFor({state:'detached'});
    assert.equal(await route(), 'edit');
    assert.equal(await page.locator('.more-menu').count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('more-btn')), true, '取消後焦點回到「更多」');
    // 套用 stays in the editor with the new size.
    await more.click();
    await page.getByRole('menuitem', {name:'修改空間', exact:true}).click();
    await panel.getByLabel('長（公尺）').fill('4.4');
    await panel.getByRole('button', {name:'套用', exact:true}).click();
    await panel.waitFor({state:'detached'});
    assert.equal(await route(), 'edit');
    assert.equal((await stored(page, projectOf(page))).draft.spaces.find(space => space.kind === '書房').w, '4.4');
  });

  await step('#88：手機 320–430 與桌機，3D 頁的控制互不遮住、解鎖在環繞與平面同一位置；編輯頁畫布可見；施工圖報價「萬」不斷行', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    await say('想設計書房，白色與木頭');
    await title(/^書房・/, 12000);
    // A room read from a photo, as in the user's screenshots: the 3D page also carries the photo reading.
    await page.route('**/api/read-plan', route => route.fulfill({json:{photo:{room:'書房', confidence:{room:'high', windowType:'low'},
      floorMaterial:'灰色地毯', wallMaterial:'玻璃隔間', largeFurniture:[{label:'辦公桌'}, {label:'收納櫃'}], observations:['示意']}}}));
    const panel = page.locator('.space-edit-panel');
    const photoBuffer = await readFile(new URL('./imagery/iso-living.jpg', import.meta.url));
    const selectPhoto = async name => {
      await page.locator('.focus-edit-space').click();
      await panel.getByLabel('換照片', {exact:true}).setInputFiles({name, mimeType:'image/jpeg', buffer:photoBuffer});
      await panel.getByText(name, {exact:true}).waitFor();
    };
    await selectPhoto('書房.jpg');
    // Let account claiming succeed while the original photo or the final saved marker cannot be written.
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      window.resultSaveQuota = 'media';
      window.restoreResultSavePut = () => { IDBObjectStore.prototype.put = put; };
      IDBObjectStore.prototype.put = function (record, ...keys) {
        if ((window.resultSaveQuota === 'media' && this.name === 'media') ||
            (window.resultSaveQuota === 'marker' && this.name === 'projects' && record.draft?.resultSaved) ||
            (window.resultSaveQuota === 'style' && this.name === 'projects' && record.draft?.style === 1)) {
          throw new DOMException('Demo storage quota', 'QuotaExceededError');
        }
        return put.call(this, record, ...keys);
      };
    });
    await panel.getByRole('button', {name:'套用', exact:true}).click();
    await panel.waitFor({state:'detached'});
    const chip = main.locator('.focused-result > .photo-summary');
    await chip.waitFor();
    // Saving says where the work went, in place, and leads there; 我的家 lists it and opens the same work again.
    const home = projectOf(page);
    await button('存下來').click();
    const saveDialog = main.getByRole('dialog', {name:'存下來'});
    await saveDialog.waitFor();
    const retrySave = saveDialog.getByRole('button', {name:'用 LINE 繼續', exact:true});
    const failedSave = saveDialog.locator('.result-save-note[role="alert"]');
    if (await failedSave.count() === 0 && !await saveDialog.getByText(/正在存到/).isVisible()) await retrySave.click();
    const savedLink = main.getByRole('link', {name:/^已存到我的家/});
    await failedSave.waitFor();
    assert.equal(await savedLink.count(), 0);
    const incomplete = await stored(page, home);
    assert.ok(incomplete.claimed && !incomplete.draft.resultSaved, '帳號已認領，但原照未存時不顯示成功');
    assert.equal(incomplete.draft.spaces.flatMap(room => room.photos ?? []).length, 0);

    await page.evaluate(() => { window.resultSaveQuota = 'marker'; });
    await retrySave.click();
    await failedSave.waitFor();
    assert.equal(await savedLink.count(), 0);
    const withPhoto = await stored(page, home);
    assert.equal(withPhoto.draft.spaces.flatMap(room => room.photos ?? []).length, 1);
    assert.ok(!withPhoto.draft.resultSaved, '確認寫入失敗時仍可重試');

    await page.evaluate(() => { window.resultSaveQuota = null; });
    await retrySave.click();
    await savedLink.waitFor();
    assert.equal((await stored(page, home)).draft.resultSaved, true);
    assert.equal(await main.getByRole('dialog').count(), 0);

    await page.evaluate(() => { window.resultSaveQuota = 'media'; });
    await selectPhoto('補照.jpg');
    await panel.getByRole('button', {name:'套用', exact:true}).click();
    await panel.waitFor({state:'detached'});
    const failedWrite = main.locator('.storage-notice.save-failed');
    await failedWrite.waitFor();
    assert.equal(await savedLink.count(), 0, '已存作品的補照遇到配額時，暫不顯示已存');
    await page.evaluate(() => { window.resultSaveQuota = null; });
    await failedWrite.getByRole('button', {name:'再存一次', exact:true}).click();
    await savedLink.waitFor();
    assert.equal((await stored(page, home)).draft.spaces.flatMap(room => room.photos ?? []).length, 2);

    const oldStyle = (await stored(page, home)).draft.style;
    await page.evaluate(() => { window.resultSaveQuota = 'style'; });
    await main.locator('.focus-style > summary').click();
    await main.locator('.focus-style').getByRole('button', {name:'霧灰', exact:true}).click();
    await title('書房・霧灰');
    const waitingWrite = main.locator('.storage-notice.save-waiting');
    await waitingWrite.waitFor();
    assert.equal(await savedLink.count(), 0, '重繪後排入的風格修改還沒寫入');
    assert.equal((await stored(page, home)).draft.style, oldStyle);
    await page.evaluate(() => window.restoreResultSavePut());
    await waitingWrite.getByRole('button', {name:'現在補存', exact:true}).click();
    await savedLink.waitFor();
    assert.equal((await stored(page, home)).draft.style, 1);

    assert.equal(new URL(await savedLink.evaluate(node => node.href)).hash, '#homes');
    await savedLink.click();
    await page.waitForFunction(() => location.hash.startsWith('#homes'));
    await main.locator('.recent-homes a[href*="project=' + home + '"]').first().click();
    await page.waitForFunction(id => new URLSearchParams(location.hash.split('?')[1]).get('project') === id, home);
    assert.equal(projectOf(page), home, '從「我的家」重開同一個作品');
    await page.goto(base + '#result?project=' + home);
    await title(/^書房・/, 12000);
    await chip.waitFor();
    // Every visible control of the page, as cut by the panels that scroll it; any two that cross, and any cut off
    // at the screen edge, are named. The main button must be on screen and the top element at its centre.
    const layout = () => page.evaluate(() => {
      const pick = 'button, a[href], summary, select, input, [role=slider], .focus-scene-caption, .focus-info-panel, .photo-summary[open]';
      const shown = node => {
        const box = node.getBoundingClientRect(), style = getComputedStyle(node);
        return box.width > 0 && box.height > 0 && style.visibility !== 'hidden' && !node.closest('[hidden], details:not([open]) > :not(summary)')
          && box.bottom > 0 && box.top < innerHeight;
      };
      const cut = node => {
        const r = node.getBoundingClientRect();
        let box = {l:r.left, t:r.top, r:r.right, b:r.bottom};
        for (let up = node.parentElement; up && up !== document.body; up = up.parentElement) {
          if (!/auto|scroll|hidden/.test(getComputedStyle(up).overflowY)) continue;
          const u = up.getBoundingClientRect();
          box = {l:Math.max(box.l, u.left), t:Math.max(box.t, u.top), r:Math.min(box.r, u.right), b:Math.min(box.b, u.bottom)};
        }
        return box;
      };
      const name = node => (node.getAttribute('aria-label') || node.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 20);
      const nodes = [...document.querySelectorAll('#screen ' + pick.split(', ').join(', #screen '))].filter(shown);
      const problems = [];
      for (let i = 0; i < nodes.length; i++) {
        const p = cut(nodes[i]);
        if (p.l < -1 || p.r > innerWidth + 1) problems.push('超出畫面：' + name(nodes[i]));
        for (let j = i + 1; j < nodes.length; j++) {
          if (nodes[i].contains(nodes[j]) || nodes[j].contains(nodes[i])) continue;
          const q = cut(nodes[j]);
          if (Math.min(p.r, q.r) - Math.max(p.l, q.l) > 2 && Math.min(p.b, q.b) - Math.max(p.t, q.t) > 2) problems.push(name(nodes[i]) + ' ✕ ' + name(nodes[j]));
        }
      }
      const main = [...document.querySelectorAll('#screen .focus-header-action .primary')][0];
      const box = main?.getBoundingClientRect();
      const top = box && document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return {problems, scrollWidth:document.documentElement.scrollWidth, scrollY,
        main:box && {text:main.textContent.trim(), x:Math.round(box.x), y:Math.round(box.y), seen:box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth
          && Boolean(top && main.contains(top))}};
    });
    const clear = async (where, size) => {
      const got = await layout();
      assert.deepEqual(got.problems, [], size + ' ' + where + '：控制互不遮住');
      assert.ok(got.scrollWidth <= innerWidthOf(size) && got.scrollY === 0, size + ' ' + where + '：不需要捲動');
      return got;
    };
    const innerWidthOf = size => Number(size.split('×')[0]);
    const sizes = mobile ? [[viewport.width, viewport.height], [393, 706], [320, 480], [375, 667], [430, 932]] : [[viewport.width, viewport.height]];
    for (const [width, height] of sizes) {
      const size = width + '×' + height;
      await page.setViewportSize({width, height});
      await viewMode('環繞').click();
      const orbit = await clear('環繞', size);
      assert.equal(orbit.main?.text, '解鎖完整設計');
      assert.ok(orbit.main.seen, size + ' 環繞：看得到也按得到「解鎖完整設計」');
      // The photo card opens over the scene and leaves the controls alone; the quote sheet the same.
      await chip.locator(':scope > summary').click();
      await clear('照片判讀打開', size);
      await page.keyboard.press('Escape');
      assert.equal(await chip.evaluate(node => node.open), false, 'Esc 收起照片判讀');
      const quote = main.locator('.focus-result-info');
      await quote.locator(':scope > summary').click();
      await clear('報價打開', size);
      await quote.locator(':scope > summary').click();
      await viewMode('平面').click();
      const plan = await clear('平面', size);
      assert.ok(plan.main?.seen, size + ' 平面：看得到也按得到「解鎖完整設計」');
      if (mobile) assert.deepEqual([plan.main.x, plan.main.y], [orbit.main.x, orbit.main.y], size + ' 平面與環繞的解鎖在同一位置');
      await quote.locator(':scope > summary').click();
      await clear('平面＋報價打開', size);
      await quote.locator(':scope > summary').click();
      const modesAt = async () => { const box = await main.locator('.focus-view-controls').boundingBox(); return [Math.round(box.x), Math.round(box.y)]; };
      const modesOrbit = await modesAt();
      await viewMode('走進去').click();
      assert.deepEqual(await modesAt(), modesOrbit, size + ' 走進去時修改空間與檢視切換不移位');
      await clear('走進去', size);
      await button('離開').click();
      const back = await clear('走進去後回來', size);
      assert.ok(back.main?.seen, size + ' 走進去退出後仍看得到解鎖');
      if (mobile) assert.deepEqual([back.main.x, back.main.y], [orbit.main.x, orbit.main.y]);
      if (width === 393) await snap('i88-' + width + '-orbit');
    }
    await page.setViewportSize({width:viewport.width, height:viewport.height});
    // Unlocked: the editor's toolbar, tools, 3D view, zoom row and hint each have their own room, and the view shows.
    await subscribe();
    await openPaid();
    // The desktop editor keeps its floating tools over the large 3D view; the phone checks are about the stacked layout.
    for (const [width, height] of mobile ? sizes : []) {
      const size = width + '×' + height;
      await page.setViewportSize({width, height});
      await page.locator('.edit-3d canvas').waitFor();
      await page.waitForTimeout(300);
      const editor = await page.evaluate(() => {
        const rect = selector => { const node = document.querySelector(selector); if (!node || node.hidden) return null; const r = node.getBoundingClientRect(); return r.height ? r : null; };
        const canvas = document.querySelector('.edit-3d canvas'), stage = document.querySelector('.edit-stage');
        const c = canvas.getBoundingClientRect(), s = stage.getBoundingClientRect();
        const top = Math.max(c.top, s.top, 0), bottom = Math.min(c.bottom, s.bottom, innerHeight);
        let free = 0, total = 0;
        for (let x = c.left + 6; x < c.right - 6; x += 14) for (let y = top + 6; y < bottom - 6; y += 14) {
          total++; if (document.elementFromPoint(x, y) === canvas) free++;
        }
        const cross = (a, b) => a && b && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
        const parts = ['.edit-topbar', '.edit-tool-row', '.edit-3d canvas', '.edit-3d .model-controls', '.edit-3d-hint'].map(rect);
        const crossing = [];
        for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) if (cross(parts[i], parts[j])) crossing.push(i + '×' + j);
        return {seen:Math.round(bottom - top), free:total ? free / total : 0, crossing};
      });
      assert.deepEqual(editor.crossing, [], size + ' 編輯頁：工具列、工具、3D、縮放、說明不重疊');
      assert.ok(editor.seen >= (width <= 360 || height <= 700 ? 100 : 200), size + ' 編輯頁：不捲動就看得到 3D（' + editor.seen + 'px）');
      assert.ok(editor.free >= 0.95, size + ' 編輯頁：3D 上沒有東西蓋住（' + Math.round(editor.free * 100) + '%）');
    }
    await page.setViewportSize({width:viewport.width, height:viewport.height});
    // The drawings' quote: the amount keeps 「萬」 with it, and the bottom actions can be reached.
    await page.goto(base + '#drawings?project=' + projectOf(page));
    await main.getByRole('button', {name:'估價明細', exact:true}).click();
    for (const [width, height] of sizes) {
      const size = width + '×' + height;
      await page.setViewportSize({width, height});
      const total = main.locator('.whole-total-box strong');
      await total.scrollIntoViewIfNeeded();
      assert.match(await total.textContent(), /萬$/);
      assert.equal(await total.evaluate(node => new Set([...node.getClientRects()].map(r => Math.round(r.top))).size), 1, size + ' 施工圖報價與「萬」在同一行');
      for (const name of ['下載 PDF', '交給團隊做出來']) {
        const target = main.getByRole('button', {name, exact:true}).or(main.getByRole('link', {name, exact:true})).first();
        assert.ok(await target.evaluate(node => { const r = node.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return r.bottom <= innerHeight && r.top >= 0 && Boolean(top && node.contains(top)); }), size + ' 施工圖底部「' + name + '」按得到');
      }
    }
    // Two rooms and a long name: the first row shrinks the name, the account and 切換空間 stay on screen and work.
    await page.setViewportSize({width:viewport.width, height:viewport.height});
    await say('想設計辦公室和儲藏室，白色與木頭');
    await page.waitForFunction(() => /^#(result|layout-preview|space)\?/.test(location.hash), null, {timeout:15000});
    assert.equal(await route(), 'layout-preview', '先確認整戶範圍');
    await link('看辦公室 3D').click();
    await title(/^辦公室・/);
    for (const [width, height] of sizes) {
      const size = width + '×' + height + '（兩個空間）';
      await page.setViewportSize({width, height});
      for (const view of ['環繞', '平面']) {
        await viewMode(view).click();
        const got = await clear(view, size);
        assert.ok(got.main?.seen, size + ' ' + view + '：看得到也按得到「解鎖完整設計」');
        for (const control of [main.getByRole('button', {name:/帳號/}).first(), main.locator('.focus-rooms > summary')]) {
          assert.ok(await control.evaluate(node => { const r = node.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return r.left >= 0 && r.right <= innerWidth && Boolean(top && node.contains(top)); }), size + ' ' + view + '：' + (await control.getAttribute('aria-label') ?? '切換空間') + ' 在畫面內可按');
        }
      }
    }
    await page.setViewportSize({width:viewport.width, height:viewport.height});
    const secondHome = projectOf(page);
    await accountGo('我的家');
    // NU3 has no status filters: the card's own word says what the home is; this one is not 編輯中.
    const savedProject = main.locator('.recent-homes .home-project-link[href*="project=' + secondHome + '"]');
    assert.equal(await main.locator('.recent-homes .home-project', {hasText:'編輯中'}).locator('.home-project-link[href*="project=' + secondHome + '"]').count(), 0, '仍是免費預覽的作品不標編輯中');
    await page.goBack();
    await button('存下來').click();
    await savedLink.waitFor();
    if (!mobile) {
      for (const width of [721, 768, 900, 932, 1023, 1024, 1080, 1100, 1101]) {
        await page.setViewportSize({width, height:600});
        const [walkBox, savedBox] = await Promise.all([viewMode('走進去').boundingBox(), savedLink.boundingBox()]);
        assert.ok(walkBox.x + walkBox.width <= savedBox.x || walkBox.y + walkBox.height <= savedBox.y,
          width + 'px：「走進去」和儲存連結互不重疊');
        for (const control of [viewMode('走進去'), savedLink, main.locator('.focus-rooms > summary')]) {
          assert.ok(await control.evaluate(node => {
            const r = node.getBoundingClientRect();
            return r.left >= 0 && r.right <= innerWidth && node.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
          }), width + 'px：' + (await control.textContent()).trim() + ' 沒有被儲存連結擋住');
        }
      }
    }
    await page.setViewportSize({width:viewport.width, height:viewport.height});
    await savedLink.click();
    await savedProject.waitFor();
    await savedProject.click();
    assert.equal(projectOf(page), secondHome, '儲存入口會找到同一作品，即使上一個篩選不同');
    await page.unrouteAll({behavior:'ignoreErrors'});
  });

  await step('#94：設計流程頁首的帳號選單每列全寬、單行、可點，Esc 回帳號鈕；各入口到得了', async () => {
    await say('想設計臥室');
    await page.waitForFunction(() => location.hash.startsWith('#result?'), null, {timeout:15000});
    const id = projectOf(page);
    for (const hash of ['#space?project=' + id, '#refine?project=' + id]) {
      await page.goto(base + hash);
      const header = main.locator('.focus-flow-header');
      const toggle = header.getByRole('button', {name:'我的帳號選單', exact:true});
      await toggle.click();
      const rows = await header.locator('.account-menu-list').evaluate(list => {
        const menu = list.getBoundingClientRect();
        return {menu:{left:menu.left, right:menu.right}, items:[...list.querySelectorAll('.account-menu-item')].map(item => {
          const r = item.getBoundingClientRect(), label = item.querySelector('span'), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          const text = document.createRange();
          text.selectNodeContents(label);
          return {text:label.textContent, width:r.width, lines:new Set([...text.getClientRects()].map(rect => Math.round(rect.top))).size, hit:Boolean(top && item.contains(top))};
        })};
      });
      assert.deepEqual(rows.items.map(item => item.text), ['我的家', '收藏', '家人與共用', '方案與帳單', '設定', '逛範例', '說明']);
      assert.ok(rows.menu.left >= 0 && rows.menu.right <= viewport.width, hash + ' 選單在畫面內');
      for (const item of rows.items) {
        assert.ok(item.width >= rows.menu.right - rows.menu.left - 2, hash + ' ' + item.text + ' 是全寬一列（' + Math.round(item.width) + 'px）');
        assert.equal(item.lines, 1, hash + ' ' + item.text + ' 標籤在同一行');
        assert.ok(item.hit, hash + ' ' + item.text + ' 按得到');
      }
      const returnHome = header.getByRole('link', {name:'回首頁',exact:true});
      assert.equal(await returnHome.getAttribute('href'), '#entry');
      const homeBox = await returnHome.boundingBox();
      assert.ok(homeBox.width >= 44 && homeBox.height >= 44, '回首頁有足夠的點按範圍');
      await page.keyboard.press('Escape');
      assert.ok(await toggle.evaluate(node => node === document.activeElement && node.getAttribute('aria-expanded') === 'false'), 'Esc 關閉並回到帳號鈕');
    }
    const destinations = [['我的家', '#homes'], ['收藏', '#homes?section=favorites'],
      ['家人與共用', '#members?project=' + id], ['方案與帳單', '#billing?project=' + id], ['設定', '#settings?project=' + id]];
    for (const [name, hash] of destinations) {
      await page.goto(base + '#space?project=' + id);
      await main.locator('.focus-flow-header').getByRole('button', {name:'我的帳號選單', exact:true}).click();
      await main.locator('.focus-flow-header').getByRole('menuitem', {name, exact:true}).click();
      await page.waitForFunction(target => location.hash === target, hash);
    }
  });

  await step('#92：空間評估在成果頁首屏（桌機）或具名入口（手機），三類各一句、報價分開；免費走解鎖；編輯頁有消防／建築法規與風水入口', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    await say('想要一間書房');
    await title(/^書房・/, 12000);
    const home = projectOf(page);
    const box = main.locator('.focused-result > .focus-assessment');
    const summary = box.locator(':scope > summary');
    const rowsNow = () => box.locator('.assessment-row').evaluateAll(list => list.map(row => ({key:row.id.replace('assess-', ''), state:row.dataset.state, text:row.querySelector('p').textContent})));
    // Seen means: inside the screen and inside the panel's own scroll box, with no page scroll.
    const rowsSeen = () => box.evaluate(node => {
      const panel = node.getBoundingClientRect();
      return [...node.querySelectorAll('.assessment-row')].map(row => { const r = row.getBoundingClientRect();
        return node.open && r.top >= Math.max(0, panel.top) - 1 && r.bottom <= Math.min(innerHeight, panel.bottom) + 1 && r.left >= 0 && r.right <= innerWidth; });
    });
    const onTop = locator => locator.evaluate(node => { const r = node.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && Boolean(top && node.contains(top)); });
    // The same findings as the detail pages, the most pressing first; words for states, no green pass.
    const first = await rowsNow();
    assert.deepEqual(first.map(row => [row.key, row.state]), [['fire', '待補資料'], ['building', '待覆核'], ['feng', '待補資料']]);
    assert.match(first[0].text, /^住宅用火災警報器：/);
    assert.match(first[1].text, /^室內裝修許可：/);
    assert.match(first[2].text, /^大門方位：/);
    assert.doesNotMatch(await box.innerText(), /通過/);
    assert.match(await box.locator('.assessment-note').textContent(), /示意評估・書房/);
    // The first screen at each size, in its own browser (resizing this shared page upset later steps): a new user's
    // 書房 in 環繞 and 平面, the assessment readable (desktop) or one named chip away (phone), the quote separate.
    const readAt = async (tab, width, height) => {
      const m = tab.locator('main'), size = width + '×' + height;
      const panel = m.locator('.focused-result > .focus-assessment'), entry = panel.locator(':scope > summary');
      const priceBox = m.locator('.focus-result-info');
      // The scroll box that shows the rows: the panel on a desktop, the card that hangs below the chip on a phone.
      const seen = () => panel.evaluate(node => { const card = node.querySelector('.assessment-card');
        const p = (getComputedStyle(card).overflowY === 'auto' ? card : node).getBoundingClientRect();
        return [...node.querySelectorAll('.assessment-row')].map(row => { const r = row.getBoundingClientRect(), h = row.querySelector('h3').getBoundingClientRect();
          const inside = box => node.open && box.top >= Math.max(0, p.top) - 1 && box.bottom <= Math.min(innerHeight, p.bottom) + 1 && box.left >= 0 && box.right <= innerWidth;
          return {row:inside(r), heading:inside(h)}; }); });
      const hit = locator => locator.evaluate(node => { const r = node.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && Boolean(top && node.contains(top)); });
      for (const view of ['環繞', '平面']) {
        await m.getByRole('group', {name:'房間檢視'}).getByRole('button', {name:view, exact:true}).click();
        assert.equal(await priceBox.evaluate(node => node.open), false, size + ' ' + view + '：報價不預先展開');
        assert.equal(await tab.evaluate(() => scrollY), 0);
        if (width > 720) {
          assert.equal(await panel.evaluate(node => node.open), true, size + ' ' + view + '：桌機預設打開');
          assert.deepEqual((await seen()).map(entry => entry.row), [true, true, true], size + ' ' + view + '：首屏讀得到三類');
          if (view === '環繞') {
            // Beside the scene, not on it (#93): the 3D view ends left of the panel, and is full width once it is closed.
            const sceneBox = () => m.locator('.focus-scene-stage canvas').evaluate(node => { const r = node.getBoundingClientRect(); return {right:r.right, width:r.width}; });
            const panelLeft = await panel.evaluate(node => node.getBoundingClientRect().left);
            assert.ok((await sceneBox()).right <= panelLeft, size + ' 環繞：3D 在空間評估旁邊');
            await entry.click();
            await tab.waitForFunction(w => Math.round(document.querySelector('.focus-scene-stage canvas').getBoundingClientRect().width) >= w - 1, width);
            await entry.click();
            await tab.waitForFunction(() => document.querySelector('.focus-scene-stage canvas').getBoundingClientRect().right <= document.querySelector('.focus-assessment').getBoundingClientRect().left);
          }
        } else {
          assert.equal(await panel.evaluate(node => node.open), false, size + ' ' + view + '：手機先收著');
          assert.ok(await hit(entry), size + ' ' + view + '：「空間評估」入口看得到也按得到');
          await entry.click();
          const [firstRow] = await seen();
          assert.ok(height < 600 ? firstRow.heading : firstRow.row, size + ' ' + view + '：打開後讀得到第一類（矮螢幕可捲動）');
          for (const control of [m.locator('.focus-header-action .primary'), m.locator('.focus-header-action .secondary'), priceBox.locator(':scope > summary'), entry, m.locator('.focus-modes')])
            assert.ok(await hit(control), size + ' ' + view + '：解鎖、存下來、報價、入口與檢視切換仍按得到');
          // The card hangs below the third row and scrolls to its last line and 收起.
          assert.ok(await panel.evaluate(node => { const card = node.querySelector('.assessment-card'); card.scrollTop = card.scrollHeight;
            const c = card.getBoundingClientRect(), close = card.querySelector('.assessment-close').getBoundingClientRect(), row3 = node.querySelector('summary').getBoundingClientRect();
            return c.top >= row3.bottom && close.top >= c.top - 1 && close.bottom <= c.bottom + 1; }), size + ' ' + view + '：卡片在第三列下方，捲得到最底');
          await tab.keyboard.press('Escape');
          assert.equal(await panel.evaluate(node => node.open), false);
          assert.ok(await entry.evaluate(node => node === document.activeElement), size + ' Esc 後焦點回入口');
          await tab.keyboard.press('Enter');
          assert.equal(await panel.evaluate(node => node.open), true, '鍵盤可打開');
          await panel.getByRole('button', {name:'收起空間評估', exact:true}).click();
          assert.ok(await entry.evaluate(node => node === document.activeElement && !node.parentElement.open), '收起後焦點回入口');
          // Focus on a detail link, then a press on the empty scene: closed, focus back on the entry. A press on another
          // control instead lets that control take focus.
          await entry.click();
          await panel.locator('.assessment-link').first().focus();
          const below = await panel.evaluate(node => node.querySelector('.assessment-card').getBoundingClientRect().bottom);
          await tab.mouse.click(30, Math.round(below) + 12);
          await tab.waitForFunction(() => document.activeElement?.matches('.focus-assessment > summary'));
          assert.equal(await panel.evaluate(node => node.open), false, size + ' 點場景空白收起');
          // Hold briefly before lifting: a compatibility mouse press on release must not steal focus again.
          await entry.click();
          await panel.locator('.assessment-link').first().focus();
          const touchPoint = {x:30, y:Math.round(await panel.locator('.assessment-card').evaluate(node => node.getBoundingClientRect().bottom)) + 12};
          const tapSession = await tab.context().newCDPSession(tab);
          try {
            await tapSession.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[touchPoint]});
            await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            await tapSession.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
            await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          } finally {
            await tapSession.detach();
          }
          assert.ok(await entry.evaluate(node => !node.parentElement.open && node === document.activeElement),
            size + ' 觸控放開並處理後續滑鼠事件後，焦點仍在評估入口');
          await entry.click();
          await panel.locator('.assessment-link').first().focus();
          await priceBox.locator(':scope > summary').click();
          assert.ok(await priceBox.locator(':scope > summary').evaluate(node => node === document.activeElement), size + ' 點其他控制，焦點交給它');
          await priceBox.locator(':scope > summary').click();
        }
        await priceBox.locator(':scope > summary').click();
        assert.match(await priceBox.locator('.focus-info-panel').innerText(), /初步報價/);
        assert.doesNotMatch(await priceBox.locator('.focus-info-panel').innerText(), /消防|風水/, '報價面板只放報價');
        await priceBox.locator(':scope > summary').click();
      }
    };
    await readAt(page, viewport.width, viewport.height);
    await snap('i92-' + viewport.width + '-assessment');
    for (const [width, height] of mobile ? [[320, 480], [393, 706], [430, 932]] : [[1280, 800]]) {
      const device = await browser.newContext({viewport:{width, height}, hasTouch:mobile, reducedMotion:'reduce'});
      const tab = await device.newPage();
      await tab.goto(base);
      await tab.locator('#entry-title').waitFor();
      await tab.locator('main').getByRole('textbox', {name:'想設計什麼空間？', exact:true}).fill('想要一間書房');
      await tab.locator('main').getByRole('button', {name:'送出', exact:true}).click();
      await tab.locator('main').getByRole('heading', {level:1, name:/^書房・/}).waitFor({timeout:12000});
      await readAt(tab, width, height);
      await device.close();
    }
    // Free: the summary is readable; its detail (by the link or the address) asks to unlock first.
    if (mobile) await summary.click();
    // (The guard draws the unlock page at the detail's own address.)
    await box.getByRole('link', {name:/^消防細節（進階）/}).click();
    await title('喜歡的話，把它變成你的');
    await page.goto(base + '#result?project=' + home);
    await title(/^書房・/, 12000);
    await page.goto(base + '#compliance?project=' + home);
    await title('喜歡的話，把它變成你的');
    // A known floor (12F) makes the rug a 要處理, which comes first.
    const record = await stored(page, home);
    await rawStore(page, {put:{...record, draft:{...record.draft, floor:'12'}}});
    await page.goto(base + '#result?project=' + home);
    await page.reload();
    await title(/^書房・/, 12000);
    assert.deepEqual((await rowsNow())[0].state, '要處理');
    assert.match((await rowsNow())[0].text, /^防焰地毯：/);
    assert.match(await box.locator('.assessment-headline').innerText(), /消防 要處理/);
    // Unlocked: the editor's first screen names both entries, and each opens its content.
    await subscribe();
    await openPaid();
    const fireEntry = main.getByRole('button', {name:/^消防／建築法規：/});
    const fengEntry = main.getByRole('button', {name:/^風水：/});
    for (const entry of [fireEntry, fengEntry]) assert.ok(await onTop(entry), '編輯頁首屏看得到評估入口');
    if (!mobile) {
      await fireEntry.focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.activeElement?.id === 'check-fire');
      assert.ok(await onTop(main.locator('#check-fire')), '按入口後看得到消防');
      assert.match(await main.locator('#check-fire').innerText(), /防焰地毯/);
      // A narrower desktop keeps the toolbar on one row: both entries and ⋯ stay on the stage.
      await page.setViewportSize({width:1024, height:768});
      for (const control of [fireEntry, fengEntry, main.getByRole('button', {name:'更多', exact:true})]) assert.ok(await onTop(control), '1024 寬編輯頁入口與 ⋯ 按得到');
      await page.setViewportSize({width:viewport.width, height:viewport.height});
      await page.goto(base + '#compliance?project=' + home);
    } else {
      await fireEntry.click();
      await page.waitForFunction(() => location.hash.startsWith('#compliance?'));
    }
    // The detail page opens on the same finding; set aside there, it is no longer first in the summary.
    await title('逐條檢核，附來源');
    await main.locator('.check-result h3').filter({hasText:/^防焰地毯/}).waitFor();
    await button('不處理：防焰地毯').click();
    await page.goto(base + '#result?project=' + home);
    await title(/^書房・/, 12000);
    assert.deepEqual((await rowsNow())[0].state, '待補資料', '不處理的不再列為首要');
    assert.equal(await box.locator('.assessment-link', {hasText:'看消防細節'}).count(), 1, '已解鎖直接看詳情');
    // 風水 turned off reads as off, here and in the editor.
    await page.goto(base + '#feng?project=' + home);
    await main.getByLabel('納入風水').click();
    await main.getByText('已略過風水，這一版不檢查。').waitFor();
    await page.goto(base + '#result?project=' + home);
    await title(/^書房・/, 12000);
    const feng = (await rowsNow()).find(row => row.key === 'feng');
    assert.equal(feng.state, '關閉');
    assert.match(feng.text, /^已關閉，本案未納入風水。/);
    await page.goto(base + '#edit?project=' + home);
    assert.equal(await main.locator('.assess-btn').nth(1).getAttribute('data-state'), 'off');
    await page.goto(base + '#feng?project=' + home);
    await main.getByLabel('納入風水').click();
    await page.goto(base + '#result?project=' + home);
    await title(/^書房・/, 12000);
    // #93: from the summary, each kind lands on its own finding in the same room (廚房 of a five-room home): the
    // heading has focus, is on screen, and Tab goes on from it. The phone editor's entry does the same.
    const targetedVisits = async (tab, size) => {
      const m = tab.locator('main');
      const panel = m.locator('.focused-result > .focus-assessment');
      const say = m.getByRole('textbox', {name:'想設計什麼空間？', exact:true});
      await tab.goto(base);
      await say.fill('我想要書房、主臥、客廳、衛浴和廚房');
      await m.getByRole('button', {name:'送出', exact:true}).click();
      await tab.waitForFunction(() => location.hash.startsWith('#result?'), null, {timeout:20000});
      await m.locator('.focus-rooms > summary').click();
      await m.locator('.focus-rooms').getByRole('button', {name:'廚房', exact:true}).click();
      await m.getByRole('heading', {level:1, name:/^廚房・/}).waitFor({timeout:12000});
      const kitchen = new URLSearchParams(tab.url().split('?')[1]).get('project');
      await tab.evaluate(() => [...document.querySelectorAll('a')].find(a => a.textContent.trim() === '解鎖完整設計')?.click());
      await m.getByRole('link', {name:'看方案', exact:true}).click();
      await m.getByRole('button', {name:'試玩進階', exact:true}).click();
      await tab.waitForFunction(() => /^#(signup|checkout)\?/.test(location.hash));
      if (tab.url().includes('#signup')) await m.getByRole('button', {name:'用 LINE 繼續', exact:true}).click();
      await m.getByRole('button', {name:'開啟進階試玩，開始編輯', exact:true}).click();
      await tab.waitForFunction(() => location.hash.startsWith('#edit?'));
      const landed = async (match, why) => {
        await tab.waitForFunction(match => document.activeElement?.id?.startsWith(match), match, {timeout:8000});
        const at = await tab.evaluate(() => { const node = document.activeElement, r = node.getBoundingClientRect();
          return {id:node.id, text:node.textContent, seen:r.top >= 0 && r.bottom <= innerHeight}; });
        assert.ok(at.seen, size + ' ' + why + '：標題在畫面內');
        await tab.keyboard.press('Tab');
        assert.ok(await tab.evaluate(id => { const from = document.getElementById(id), now = document.activeElement;
          return now && now !== document.body && Boolean(from.compareDocumentPosition(now) & Node.DOCUMENT_POSITION_FOLLOWING); }, at.id), size + ' ' + why + '：Tab 從這裡繼續');
        return at;
      };
      for (const [name, match, text] of [[/^看消防細節/, 'review-c-alarm', /住宅用火災警報器/], [/^看建築法規細節/, 'review-c-permit', /室內裝修許可/], [/^看風水細節/, 'review-f-', /./]]) {
        await tab.goto(base + '#result?project=' + kitchen);
        await m.getByRole('heading', {level:1, name:/^廚房・/}).waitFor({timeout:12000});
        if (!(await panel.evaluate(node => node.open))) await panel.locator(':scope > summary').click();
        await panel.getByRole('link', {name}).click();
        const at = await landed(match, String(name));
        assert.match(at.text, text);
        assert.match(at.text, /廚房/, '同一個房間的項目');
      }
      if (size.startsWith('320') || size.startsWith('390')) {
        await tab.goto(base + '#edit?project=' + kitchen);
        await m.getByRole('button', {name:/^消防／建築法規：/}).click();
        await landed('review-c-alarm', '手機編輯入口');
      }
    };
    await targetedVisits(page, viewport.width + '×' + viewport.height);
    if (mobile) {
      const device = await browser.newContext({viewport:{width:320, height:480}, hasTouch:true, reducedMotion:'reduce'});
      await targetedVisits(await device.newPage(), '320×480');
      await device.close();
    }
  });

  await step('#102 WP3-B：有原照的房間能看照片換成所選風格的示意圖；每間 3 次、跨房不串、重開還原、連點只送一次，3D 與報價照常', async () => {
    // The service is the Owner's: a stand-in with the agreed contract answers /api/photo-render (no model is called).
    const {createPhotoRenderFixture, routePhotoRender} = await import('./fixtures/photo-render-fixture.mjs');
    const renderService = createPhotoRenderFixture({image:await readFile(new URL('./imagery/hq-living-fog.jpg', import.meta.url))});
    await routePhotoRender(page, renderService);
    await page.addInitScript(() => {
      const fetch = window.fetch.bind(window);
      window.fetch = (input, init) => {
        const url = new URL(typeof input === 'string' ? input : input.url ?? input, location.href);
        if (window.__failNextPhotoResult && url.pathname === '/api/photo-render' && url.searchParams.get('action') === 'result') {
          window.__failNextPhotoResult = false;
          return Promise.resolve(new Response(null, {status:503}));
        }
        return fetch(input, init);
      };
    });
    await say('想設計辦公室和儲藏室，白色與木頭');
    await link('看辦公室 3D').click();
    await page.waitForFunction(() => location.hash.startsWith('#result?'), null, {timeout:15000});
    await page.evaluate(() => { window.__photoRenderPollMs = 200; });
    const entry = () => main.getByRole('button', {name:'看我的照片換成這個風格'});
    assert.equal(await entry().count(), 0, '沒有原照的房間不顯示入口');
    const panel = page.locator('.space-edit-panel');
    const addPhoto = async name => {
      await page.route('**/api/read-plan', route => route.fulfill({json:{photo:{room:'書房', confidence:{room:'low'}, observations:['示意照片'],
        floorMaterial:'淺色木地板'}}}), {times:1});
      await page.locator('.focus-edit-space').click();
      await panel.getByLabel('換照片', {exact:true}).setInputFiles({name, mimeType:'image/jpeg',
        buffer:await readFile(new URL('./imagery/' + name, import.meta.url))});
      await page.waitForFunction(() => [...document.querySelectorAll('.space-edit-panel button')].some(node => node.textContent === '套用' && !node.disabled), null, {timeout:15000});
      await panel.getByRole('button', {name:'套用', exact:true}).click();
      await panel.waitFor({state:'detached'});
    };
    const toRoom = async (name, style = '靜謐橡木') => {
      await main.locator('.focus-rooms > summary').click();
      await button(name).click();
      await title(name + '・' + style);
    };
    await addPhoto('iso-living.jpg');
    await toRoom('儲藏室');
    assert.equal(await entry().count(), 0, '另一間沒有原照就沒有入口');
    await addPhoto('hq-study.jpg');
    const home = projectOf(page);
    const roomsOf = async () => (await stored(page, home)).draft.spaces;
    const dialog = () => page.getByRole('dialog', {name:/照片換風格/});
    const count = () => dialog().locator('.photo-render-count').innerText();
    const generates = () => renderService.calls.filter(call => call.action === 'generate');
    const go = () => dialog().locator('.photo-render-go');
    const left = n => dialog().getByText(n ? '這個空間還能產生 ' + n + ' 張（每個空間 3 張）。' : '這個空間的效果圖已用完（每個空間 3 張）。');
    // 儲藏室: a double press is one request; it waits while the service works, then shows the render.
    await entry().click();
    await dialog().getByRole('heading', {name:'儲藏室・照片換風格'}).waitFor();
    await left(3).waitFor();
    await dialog().getByText('2D 示意圖').waitFor();
    renderService.plan = () => 'dispatching';
    await go().dblclick();
    await dialog().getByText('正在用你的照片換成「靜謐橡木」…').waitFor();
    assert.equal(await go().isDisabled(), true, '產生中不能再按');
    await page.waitForTimeout(700);
    assert.equal(generates().length, 1, '連點只送同一個動作，等待中只查狀態');
    renderService.finish('succeeded');
    await left(2).waitFor();
    await dialog().locator('.photo-render-gallery img[src^="blob:"]').first().waitFor();
    const storeRoom = (await roomsOf()).find(room => room.name === '儲藏室');
    assert.deepEqual([generates()[0].body.roomId, generates()[0].body.styleId, generates()[0].body.mediaId],
      [storeRoom.id, '靜謐橡木', storeRoom.photos.at(-1).mediaId], '送的是這間的原照與目前風格');
    renderService.plan = () => 'succeeded';
    for (const n of [1, 0]) { await go().click(); await left(n).waitFor(); }
    assert.equal(await go().isDisabled(), true, '用完就停用');
    await dialog().locator('.photo-render-gallery img').nth(2).waitFor();
    assert.equal(await dialog().locator('.photo-render-gallery img').count(), 3);
    assert.equal(await dialog().locator('.photo-render-gallery small').first().innerText(), '示意・靜謐橡木・第 1 張');
    assert.equal(generates().length, 3, '服務端只被呼叫 3 次');
    await dialog().getByRole('button', {name:'關閉'}).click();
    // The 3D, the sizes and the quote are as they were.
    assert.equal(await main.getByLabel('3D 縮放比例').textContent(), '100%');
    // 辦公室 has its own three. A failure gives the try back; a request in doubt is only looked up until it settles.
    // (Busy, 409 and 503 answers are covered by test/photo-render.test.mjs: a non-2xx answer is a console error here.)
    await toRoom('辦公室');
    await main.locator('.focus-style > summary').click();
    await main.locator('.focus-style').getByRole('button', {name:'霧灰', exact:true}).click();
    await title('辦公室・霧灰');
    await main.locator('.focus-result-info > summary').click();
    await button('看報價明細').click();
    await page.getByRole('dialog', {name:'報價明細'}).waitFor();
    await button('‹ 回 3D').click();
    if (await main.locator('.focus-result-info[open]').count()) await main.locator('.focus-result-info > summary').click();
    await entry().click();
    await left(3).waitFor();
    renderService.plan = () => 'failed_no_image';
    await go().click();
    await dialog().getByRole('alert').getByText('這次沒有產生效果圖，次數已退回，可以再試。').waitFor();
    assert.equal(await count(), '這個空間還能產生 3 張（每個空間 3 張）。');
    renderService.plan = () => 'succeeded';
    const officeStart = generates().length;
    const {promise:delayed, resolve:finishResponse} = Promise.withResolvers();
    const {promise:ready, resolve:reachedResponse} = Promise.withResolvers();
    renderService.beforeRespond = action => {
      if (action !== 'generate') return;
      reachedResponse();
      return delayed;
    };
    const officeImages = async expected => {
      for (let attempt = 0; attempt < 100; attempt++) {
        const latest = await stored(page, home);
        const room = latest.draft.spaces.find(item => item.name === '辦公室');
        if ((latest.photoRenders ?? []).filter(item => item.roomId === room.id).length === expected) return;
        await page.waitForTimeout(100);
      }
      assert.fail('關閉視窗後，辦公室應保存 ' + expected + ' 張效果圖');
    };
    try {
      const sent = page.waitForRequest(request => new URL(request.url()).searchParams.get('action') === 'generate');
      await go().click();
      await sent;
      await ready;
      await dialog().getByRole('button', {name:'關閉'}).click();
      await dialog().waitFor({state:'detached'});
      assert.equal(generates().length, officeStart + 1);
      assert.equal((await stored(page, home)).photoRenders.length, 3, '回應未放行時只存了儲藏室的三張');
    } finally {
      finishResponse();
      delete renderService.beforeRespond;
    }
    await officeImages(1);
    assert.equal(await dialog().count(), 0, '成圖已存，使用者關閉的視窗不自行重開');
    await entry().click();
    await left(2).waitFor();
    const officePhoto = (await roomsOf()).find(room => room.name === '辦公室');
    assert.deepEqual([generates().at(-1).body.roomId, generates().at(-1).body.styleId, generates().at(-1).body.mediaId],
      [officePhoto.id, '霧灰', officePhoto.photos.at(-1).mediaId], '交給模型的是辦公室的原照及新風格');
    assert.equal(await dialog().locator('.photo-render-error').isHidden(), true, '成功後不再顯示上一次的失敗');
    renderService.plan = () => 'uncertain';
    const before = generates().length;
    await go().click();
    await dialog().getByText('這張效果圖的結果待確認，會繼續查詢。').waitFor();
    await page.waitForTimeout(800);
    assert.equal(generates().length, before + 1, '不明時不重送');
    // Let the first download fail while the dialog is still open. After the
    // warning appears, closing must retry the known image without another status or generation request.
    await page.evaluate(() => { window.__failNextPhotoResult = true; });
    renderService.finish('succeeded');
    await dialog().getByRole('alert').getByText(/這台裝置還沒存好/).waitFor();
    const statusReads = renderService.calls.filter(call => call.action === 'status').length;
    const imageReads = renderService.calls.filter(call => call.action === 'result').length;
    await dialog().getByRole('button', {name:'關閉'}).click();
    await officeImages(2);
    await dialog().waitFor({state:'detached'});
    assert.equal(await dialog().count(), 0, '關閉後在原房補存，視窗維持關閉');
    assert.equal(renderService.calls.filter(call => call.action === 'status').length, statusReads, '成圖已完成，只重取圖片');
    assert.equal(renderService.calls.filter(call => call.action === 'result').length, imageReads + 1, '只重取一次圖片');
    // With new generation disabled, the saved images still open without using an old action ticket.
    renderService.enabled = false;
    await page.reload();
    await title(/^辦公室・/, 15000);
    await main.getByRole('button', {name:'查看已存效果圖'}).click();
    await dialog().locator('.photo-render-gallery img[src^="blob:"]').nth(1).waitFor();
    await dialog().getByRole('alert').getByText('效果圖服務還沒開放。').waitFor();
    assert.equal(await go().isDisabled(), true);
    assert.equal(generates().length, before + 1, '關閉服務仍能看已存圖，沒有再扣一次');
    renderService.enabled = true;
    // Reopened: each room shows its own renders and the service's count.
    await page.evaluate(() => window.draftStore.idle());
    await page.reload();
    await title(/^辦公室・/, 15000);
    await entry().click();
    await left(1).waitFor();
    await dialog().locator('.photo-render-gallery img').nth(1).waitFor();
    assert.equal(await dialog().locator('.photo-render-gallery img').count(), 2);
    await dialog().getByRole('img', {name:'你的照片'}).waitFor();
    await dialog().getByRole('button', {name:'關閉'}).click();
    await toRoom('儲藏室', '霧灰');
    await entry().click();
    await left(0).waitFor();
    await dialog().locator('.photo-render-gallery img').nth(2).waitFor();
    assert.equal(await dialog().locator('.photo-render-gallery img').count(), 3);
    assert.equal(await dialog().locator('.photo-render-gallery small').first().innerText(), '示意・靜謐橡木・第 1 張');
    await dialog().getByRole('button', {name:'關閉'}).click();
    const countsByRoom = async () => {
      const storedHome = await stored(page, home);
      return storedHome.draft.spaces.map(room => [room.name, storedHome.photoRenders.filter(item => item.roomId === room.id).length]);
    };
    assert.deepEqual(await countsByRoom(), [['辦公室', 2], ['儲藏室', 3]]);
    // Two tabs on the same room: one press, one render, and both dialogs stay open and show it after the sync.
    await toRoom('辦公室', '霧灰');
    const other = await context.newPage();
    await routePhotoRender(other, renderService);
    await other.addInitScript(() => { window.__photoRenderPollMs = 200; });
    await other.goto(page.url());
    await other.getByRole('heading', {level:1, name:/^辦公室・/}).waitFor({timeout:15000});
    const otherDialog = () => other.getByRole('dialog', {name:/照片換風格/});
    await other.locator('main').getByRole('button', {name:'看我的照片換成這個風格'}).click();
    await otherDialog().getByText('這個空間還能產生 1 張（每個空間 3 張）。').waitFor();
    await entry().click();
    await left(1).waitFor();
    renderService.plan = () => 'dispatching';
    const beforeBoth = generates().length;
    await go().click();
    await dialog().getByText(/正在用你的照片換成/).waitFor();
    await left(0).waitFor();
    // Commit the other tab's size while the first tab has not received a
    // notification. The result must merge into that record without a new rev.
    const changedHome = await stored(other, home);
    const office = changedHome.draft.spaces.find(room => room.name === '辦公室');
    office.w = '5.91';
    changedHome.rev += 1;
    await rawStore(other, {put:changedHome});
    renderService.finish('succeeded');
    await left(0).waitFor();
    await otherDialog().getByText('這個空間的效果圖已用完（每個空間 3 張）。').waitFor({timeout:10000});
    await otherDialog().locator('.photo-render-gallery img').nth(2).waitFor({timeout:10000});
    assert.equal(generates().length, beforeBoth + 1, '兩頁同房只送一次');
    const afterBoth = await stored(page, home);
    assert.equal(afterBoth.rev, changedHome.rev, '成圖不能佔用設計版本');
    assert.equal(afterBoth.draft.spaces.find(room => room.id === office.id).w, '5.91', '保留另一頁剛存的尺寸');
    assert.deepEqual(await countsByRoom(), [['辦公室', 3], ['儲藏室', 3]]);
    assert.equal((await storedAll(page)).filter(record => record.origin?.of === home).length, 0, '成圖與並行設計存檔不產生副本');
    assert.equal(await dialog().isVisible(), true);
    await otherDialog().getByRole('button', {name:'關閉'}).click();
    await other.close();
    await dialog().getByRole('button', {name:'關閉'}).click();
    // Let the normal draft listener receive the intentionally delayed design update.
    await page.evaluate(async () => {
      window.dispatchEvent(new StorageEvent('storage', {key:'interior-design.changed.v3'}));
      await window.draftStore.idle();
    });
    await dialog().waitFor({state:'detached'});
    await snap('wp3b-result');
    // The demo checkout still opens the editor from this result page.
    await subscribe();
    await openPaid();
    await page.unroute(/\/api\/photo-render(\?|$)/);
  });

  await step('K2／I3：照片額度只讀（只 GET status，不 register）；用完的卡在手機可關；先離開只說即將開放、不送任何請求', async () => {
    // K2: the home from #102 has photos with the service. A fresh tab state (reload) has no cached count, so the
    // meter under the angle picks looks it up. It may only read: GET status, never register or generate.
    const home = projectOf(page);
    const renderCalls = [];
    await page.route(/\/api\/photo-render(\?|$)/, route => {
      const request = route.request(), action = new URL(request.url()).searchParams.get('action');
      renderCalls.push(request.method() + ' ' + action);
      if (action === 'availability') return route.fulfill({json:{enabled:true}});
      if (action === 'status') return route.fulfill({json:{remaining:0, actionToken:null, requests:[]}});
      return route.fulfill({json:{}});
    });
    try {
      await page.goto(base + '#model-stills?project=' + home);
      await page.reload();
      const used = main.locator('.photo-quota-sheet');
      await used.getByRole('heading', {name:'這個空間的照片用完了', exact:true}).waitFor();
      assert.ok(renderCalls.includes('GET status'), 'the meter looks the count up: ' + renderCalls.join(', '));
      assert.deepEqual(renderCalls.filter(call => !call.startsWith('GET ')), [], 'the meter only reads (no register, no generate)');
      assert.deepEqual(renderCalls.filter(call => !['GET status', 'GET availability'].includes(call)), [], 'only status and availability are read');
      if (mobile) {
        // On phones the used-up card is a bottom sheet; tapping the backdrop puts it back in the page as a card.
        assert.equal(await used.evaluate(node => getComputedStyle(node).position), 'fixed');
        await page.waitForFunction(() => document.activeElement?.matches('.photo-quota-sheet[role=dialog]'));
        assert.equal(await used.evaluate(node => getComputedStyle(node).borderRadius), '24px 24px 0px 0px');
        assert.equal(await used.locator('.state-sheet-close').evaluate(node => [getComputedStyle(node).borderRadius, getComputedStyle(node).clipPath].join(' ')), '24px none');
        const sent = renderCalls.length;
        await page.mouse.click(20, 40);
        await page.locator('.state-sheet-backdrop').waitFor({state:'detached'});
        assert.equal(await used.evaluate(node => getComputedStyle(node).position), 'static');
        assert.deepEqual(await page.evaluate(() => [document.activeElement?.textContent, getComputedStyle(document.activeElement).outlineStyle]),
          ['加購 10 張', 'none'], 'focus stays in the card, without a ring after a tap');
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Tab');
        assert.deepEqual(await page.evaluate(() => [document.activeElement?.textContent, getComputedStyle(document.activeElement).outlineStyle]),
          ['加購 10 張', 'solid'], 'keyboard focus keeps the ring');
        // Escape closes it too, and the ring stays for keyboard users.
        await page.reload();
        await page.waitForFunction(() => document.activeElement?.matches('.photo-quota-sheet[role=dialog]'));
        // aria-modal: Tab and Shift+Tab stay inside the sheet (never 拍成照片 or 先存 3D 截圖 behind the backdrop).
        const focusName = () => page.evaluate(() => document.activeElement?.closest('.photo-quota-sheet')
          ? document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent : 'outside: ' + document.activeElement?.textContent);
        const tabs = [];
        for (let i = 0; i < 4; i++) { await page.keyboard.press('Tab'); tabs.push(await focusName()); }
        assert.deepEqual(tabs, ['關閉', '加購 10 張', '看圖集', '關閉'], 'Tab goes round the sheet');
        const backTabs = [];
        for (let i = 0; i < 3; i++) { await page.keyboard.press('Shift+Tab'); backTabs.push(await focusName()); }
        assert.deepEqual(backTabs, ['看圖集', '加購 10 張', '關閉'], 'Shift+Tab goes round the sheet');
        await page.keyboard.press('Escape');
        await page.locator('.state-sheet-backdrop').waitFor({state:'detached'});
        assert.equal(await used.getAttribute('role'), 'status');
        assert.deepEqual(await page.evaluate(() => [document.activeElement?.textContent, getComputedStyle(document.activeElement).outlineStyle]),
          ['加購 10 張', 'solid']);
        assert.ok(await page.evaluate(() => { const box = document.activeElement.getBoundingClientRect(); return box.top >= 0 && box.bottom <= innerHeight; }),
          'the control that gets focus back is in view, so its ring is seen');
        assert.deepEqual(renderCalls.slice(sent).filter(call => call !== 'GET status' && call !== 'GET availability'), [], 'closing the sheet sends nothing');
      }
    } finally {
      await page.unroute(/\/api\/photo-render(\?|$)/);
    }
    // I3: while the model is drawn, 先離開，好了通知我 only says 即將開放. Notices are not built: nothing is sent.
    const {fakeGenerate} = await import('./fixtures/generate-fixture.mjs');
    const waiting = await browser.newContext({viewport, hasTouch:mobile, reducedMotion:'reduce'});
    const {promise:released, resolve:release} = Promise.withResolvers();
    await waiting.route('**/api/**', async route => {
      const request = route.request();
      if (new URL(request.url()).pathname === '/api/generate-space' && request.method() === 'POST') {
        await released;
        return route.fulfill({json:fakeGenerate(request.postDataJSON())}).catch(() => {});
      }
      return route.fulfill({status:503, json:{error:'unavailable'}});
    });
    try {
      const tab = await waiting.newPage();
      await tab.goto(base + '?flow=quick#where');
      await tab.getByRole('button', {name:'下一步：挑風格'}).click();
      await tab.getByRole('button', {name:'侘寂'}).first().click();
      // The drawing request is sent first (on phones a moment after the wait appears); only then is 先離開 pressed.
      const drawing = tab.waitForRequest(request => new URL(request.url()).pathname === '/api/generate-space' && request.method() === 'POST');
      await tab.getByRole('button', {name:'變成 3D'}).click();
      await drawing;
      const leave = tab.getByRole('button', {name:'先離開，好了通知我', exact:true});
      await leave.waitFor();
      const requests = [];
      tab.on('request', request => requests.push(request.method() + ' ' + request.url()));
      await leave.click();
      await tab.locator('.leave-notify-note').filter({hasText:'即將開放'}).waitFor();
      await tab.waitForTimeout(500);
      assert.deepEqual(requests, [], '先離開 sends nothing');
      assert.match(new URL(tab.url()).hash, /^#composing\?/, 'the wait stays where it is');
    } finally {
      release();
      await waiting.close();
    }
  });

  await step('#217 靜態站（沒有 /api）：新訪客不會看到讀圖入口，挑完風格直接看基本 3D 配置，不送任何 POST', async () => {
    const statik = await browser.newContext({viewport, hasTouch:mobile, reducedMotion:'reduce'});
    // The page as the Cloudflare build serves it (scripts/build-site.sh with DESIGN_SERVICE=off).
    await statik.route(url => url.pathname === '/', async route => {
      const response = await route.fetch();
      const body = (await response.text()).replace('<html lang="zh-Hant"', '<html lang="zh-Hant" data-design-service="off"');
      await route.fulfill({response, body});
    });
    try {
      const tab = await statik.newPage(), sent = [];
      tab.on('request', request => { if (request.method() !== 'GET' && new URL(request.url()).pathname.startsWith('/api/')) sent.push(request.method() + ' ' + request.url()); });
      await tab.goto(base + '?flow=quick#where');
      await tab.getByRole('button', {name:'先用範例平面圖試試'}).waitFor();
      for (const name of ['拍一圈', '人在現場：拍一圈', '說一句', '我有圖']) assert.equal(await tab.getByRole('button', {name, exact:true}).count(), 0, name + ' 需要設計服務，不顯示');
      assert.equal(await tab.getByLabel('上傳平面圖', {exact:true}).count(), 0, '上傳平面圖需要設計服務，不顯示');
      await tab.getByRole('button', {name:'下一步：挑風格'}).click();
      await tab.getByRole('button', {name:'侘寂'}).first().click();
      assert.equal(await tab.getByText('換成我家的平面圖').count(), 0, '換成我家的平面圖需要設計服務，不顯示');
      await tab.getByRole('button', {name:'看基本 3D 配置'}).click();
      await tab.waitForURL(/#result\?project=[^&]+&view=/);
      await tab.locator('.focus-scene-stage').waitFor();
      // An upload left on a later page (#space) says it is not read here, without calling the reading service.
      await tab.goto(base + '?flow=quick#space?project=' + new URL(tab.url()).hash.match(/project=([^&]+)/)[1]);
      await tab.locator('input[type=file]').first().setInputFiles({name:'plan.png', mimeType:'image/png', buffer:Buffer.from('iVBORw0KGgo=', 'base64')});
      await tab.getByText('這個版本不讀檔案').waitFor();
      assert.deepEqual(sent, [], '沒有設計服務時不呼叫 /api');
    } finally {
      await statik.close();
    }
  });

  await step('v120：點報價與重點外側收起，放開後回到入口', async () => {
    if (!touch) return;
    await say('想要一間書房', base + '?flow=classic#entry');
    await title(/^書房・/, 12000);
    const home = projectOf(page);
    try {
      for (const view of ['plan', 'orbit']) {
        await page.goto(base + '?flow=generative#result?project=' + home + '&view=' + view);
        const report = main.getByRole('dialog', {name:'報價與重點'});
        await button('報價與重點').tap();
        const {y} = await report.boundingBox();
        const point = {x:viewport.width / 2, y:Math.floor(y / 2)};
        assert.ok(point.y > 0, '報告上方留有可觸控的外側');
        await touch.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[point]});
        try {
          await page.waitForTimeout(160);
          assert.ok(await report.isVisible(), '尚未放開時維持展開');
        } finally {
          await touch.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
        }
        await report.waitFor({state:'hidden'});
        await page.waitForFunction(() => document.activeElement?.matches('.focus-report-button'));
      }
    } finally {
      await page.goto(base + '?flow=classic#entry');
    }
  });

  await step('#98 新作流程（flag）：一句話 → 幾個問題 → 挑風格可合併 → 初稿 → 空間資料 → 生成整戶；API 失敗保留輸入可重試；先挑風格也走同一套', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    const {fakeUnderstand, fakeGenerate} = await import('./fixtures/generate-fixture.mjs');
    const sent = [];
    let failNext = 0;
    let briefOverride = null;
    await page.route('**/api/generate-space', route => {
      const body = route.request().postDataJSON();
      sent.push(body);
      // A failed answer as the service sends it (its own 503 and error code).
      if (failNext > 0) { failNext--; expectedServiceFailures++; return route.fulfill({status:503, json:{error:'unavailable'}}); }
      if (body.conditions?.homeModel && !generativeInput(body)) return route.fulfill({json:{error:'input'}});
      return route.fulfill({json:body.step === 'understand' ? (briefOverride ?? fakeUnderstand)(body.idea) : fakeGenerate(body)});
    });
    // The whole-home 3D component is built separately: a stand-in records how the page mounts it.
    await page.route('**/fast-route/lib/home3d.js', route => route.fulfill({contentType:'text/javascript', body:`
      export function mountHome3D(container, home, options) {
        // A device without WebGL: the real component returns null.
        if (window.noWebGL) return null;
        window.home3dMounts = (window.home3dMounts ?? 0) + 1;
        window.home3dMount = {rooms:home.rooms.length, selected:options.selectedRoomId, selectable:options.selectableRoomIds,
          look:typeof options.lookForRoom, size:typeof options.sizeForRoom, sized:Boolean(options.sizeForRoom(home.rooms[0])), picks:[],
          materials:typeof options.materialsForRoom,
          geometry:home.rooms.map(room => {
            const size = options.sizeForRoom(room);
            return {id:room.id, name:room.name, polygon:room.polygon, size:size?.shape?.roomId === room.id ? [size.w, size.d] : null};
          }),
          roomLooks:home.rooms.map(room => options.lookForRoom(room)?.name ?? null),
          // What each room is built from: the pieces its edits took out (#112: an edit shows in 整戶).
          removed:Object.fromEntries(home.rooms.map(room => [room.id, options.sizeForRoom(room)?.edits?.removed ?? null]))};
        window.home3dOptions = options;
        container.append(Object.assign(document.createElement('p'), {textContent:'整戶 3D（測試替身）'}));
        return {setSelectedRoom:id => window.home3dMount.picks.push(id), dispose:() => { window.home3dMount.disposed = true; }};
      }`}));
    const flowBase = base + '?flow=generative';
    try {
    const at = async prefix => {
      const before = new URL(page.url()).hash;
      try {
        await page.waitForURL(url => url.hash.startsWith(prefix), {waitUntil:'commit', timeout:15000});
      } catch (error) {
        throw new Error(`等待進入 ${prefix} 逾時。起點 ${before}，目前 ${new URL(page.url()).hash}。`, {cause:error});
      }
    };
    const begin = async idea => {
      await page.goto(flowBase + '#entry');
      await page.locator('#entry-title').waitFor();
      await prompt().fill(idea);
      await send();
      try {
        await at('#heard?');
      } catch (error) {
        const submit = await main.locator('.entry-form [role="status"]').textContent({timeout:500}).catch(() => '');
        throw new Error(`首頁按下送出後未進入需求頁，已收到 ${sent.length} 筆設計請求。${error.message}${submit ? `輸入狀態：${submit}` : ''}`, {cause:error});
      }
    };
    // A punctuation-only entry or a brief with no rooms has no valid generation request.
    await page.goto(flowBase + '#entry');
    await prompt().fill('、');
    await send();
    await main.getByText('先寫想設計的空間，例如：我想設計一間書房。').waitFor();
    assert.equal(sent.length, 0);
    await begin('我想要自然一點');
    await main.getByText('還不知道要設計哪個空間。').waitFor();
    assert.deepEqual(sent.map(item => item.step), ['understand']);
    await main.getByRole('textbox', {name:'想設計什麼空間？'}).fill('想設計一間書房');
    await button('確認需求').click();
    // #108: B2 reads the confirmed sentence and 先看初稿 goes straight to the draft.
    await main.locator('[aria-label="要設計的空間"]').waitFor();
    assert.equal(await button('先看初稿').count(), 1, '有房間才出現先看初稿');
    failNext = 1;
    await button('先看初稿').click();
    await main.getByText('現在連不上設計服務').waitFor();
    const manualProject = projectOf(page);
    const interruptedDraftUrl = page.url();
    const beforeFallback = sent.length;
    await button('改用手填尺寸').click();
    await at('#gather?');
    await page.goBack();
    await at('#heard?');
    await page.goForward();
    await at('#gather?');
    assert.equal(sent.length, beforeFallback, '往返手填頁不重送生成');
    for (const [name, value] of [['書房長（公尺）', '4.2'], ['書房寬（公尺）', '3.6']]) {
      const field = main.getByRole('spinbutton', {name});
      await field.fill(value);
      await field.press('Tab');
    }
    await button('看示意配置').click();
    await at('#result?');
    await main.getByText(/單間示意配置.*4200.*3600/).waitFor();
    await page.reload();
    await main.getByText(/單間示意配置.*4200.*3600/).waitFor();
    assert.equal(projectOf(page), manualProject, '手填預覽留在原案');
    assert.equal(sent.length, beforeFallback, '手填預覽不重新請求設計服務');
    const manualResultUrl = page.url();
    await page.evaluate(() => window.draftStore.idle());
    const reopened = await page.context().newPage();
    let reopenedRequests = 0;
    try {
      await reopened.route('**/api/generate-space', route => {
        reopenedRequests++;
        return route.fulfill({json:{error:'unavailable'}});
      });
      await reopened.goto(interruptedDraftUrl);
      await reopened.getByRole('button', {name:'看示意配置', exact:true}).waitFor();
      await reopened.goto(manualResultUrl);
      const orbit = reopened.getByRole('button', {name:'環繞', exact:true});
      await orbit.waitFor();
      assert.equal(await orbit.getAttribute('aria-pressed'), 'true', '新分頁預設環繞模式');
      await reopened.getByRole('button', {name:'平面', exact:true}).click();
      await reopened.getByText(/單間示意配置.*4200.*3600/).waitFor();
      assert.equal(projectOf(reopened), manualProject);
      assert.equal(reopenedRequests, 0, '新分頁用已儲存的示意來源，不重新生成');
    } finally {
      await reopened.close();
    }
    // Replay (QA 0cda): a study read from the sentence is designed as it is, next to the three bedrooms.
    await begin('我想設計一個三房兩廳，要有安靜的書房，常做飯，希望廚房和餐廳相鄰');
    const heardRooms = () => main.locator('[aria-label="要設計的空間"] li > span').allTextContents();
    await main.locator('[aria-label="要設計的空間"]').waitFor();
    // #112 精簡流程: B2 asks nothing (household, second room, musts, area, shares, open questions): they come from the sentence.
    for (const name of ['住幾人', '第二間房', '一定要有', '大約幾坪', '風格比例']) assert.equal(await main.getByRole('group', {name}).count(), 0, 'B2 不再問：' + name);
    assert.equal(await main.getByRole('button', {name:'再補幾個細節'}).count(), 0);
    assert.equal(await main.getByText('還想確認').count(), 0, '不列「還想確認」');
    const readRooms = await heardRooms();
    assert.deepEqual([readRooms.filter(name => /臥/.test(name)).length, readRooms.filter(name => name === '書房').length], [3, 1], readRooms.join('、'));
    assert.match(await main.locator('.flow-understood').innerText(), /主臥、次臥 1、次臥 2、客廳、餐廳、廚房、書房/);
    // An API failure keeps the sentence and offers 重試; nothing becomes a living room.
    failNext = 1;
    await begin('我想設計一個三房兩廳');
    await main.getByText('現在連不上設計服務').waitFor();
    assert.match(await main.getByRole('textbox', {name:'想設計什麼空間？'}).last().inputValue(), /三房兩廳/);
    await button('重試').click();
    await main.locator('[aria-label="要設計的空間"]').waitFor();
    assert.deepEqual(await main.locator('[aria-label="要設計的空間"] li > span').allTextContents(), ['主臥', '次臥 1', '次臥 2', '客廳', '餐廳', '廚房']);
    // B2 選風格 (#112): the study and the open kitchen come from the sentence; one option group, the six looks.
    await begin('我想設計一個三房兩廳，要有書房，開放式廚房');
    await main.locator('[aria-label="要設計的空間"]').waitFor();
    assert.ok((await heardRooms()).includes('書房'));
    assert.deepEqual(await main.locator('[role="group"]').evaluateAll(nodes => nodes.filter(node => node.offsetParent).map(node => node.getAttribute('aria-label'))), ['風格']);
    assert.deepEqual(await main.locator('.button.primary').allTextContents(), ['先看初稿'], '一個主按鈕');
    // The recommended look is on until a tap; the first tap picks another in its place, a second one is mixed in
    // evenly (no share shown), a third replaces the second, and the last one cannot be taken off.
    const pressedLooks = () => main.locator('.flow-look[aria-pressed="true"]').evaluateAll(list => list.map(node => node.dataset.look));
    const recommended = await pressedLooks();
    assert.equal(recommended.length, 1);
    assert.match(await main.locator('.flow-look-status').innerText(), /^推薦：/);
    await main.getByRole('button', {name:/^靜謐橡木/}).click();
    assert.deepEqual(await pressedLooks(), ['0']);
    assert.match(await main.locator('.flow-look-status').innerText(), /^你選的：靜謐橡木。想混搭，再點一個。$/);
    await main.getByRole('button', {name:/^暖光木質/}).click();
    assert.deepEqual((await pressedLooks()).sort(), ['0', '3']);
    assert.match(await main.locator('.flow-look-status').innerText(), /^你選的：靜謐橡木＋暖光木質，兩種自動混合。$/);
    assert.equal(await main.locator('input[type="range"]').count(), 0, '不顯示比例');
    assert.doesNotMatch(await main.innerText(), /\d+%/, '畫面不顯示比例');
    await main.getByRole('button', {name:/^霧灰極簡/}).click();
    assert.deepEqual((await pressedLooks()).sort(), ['0', '1'], '第三個換掉第二個');
    // Pressing a card with the keyboard keeps the focus on it.
    await main.locator('.flow-look[data-look="1"]').focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.look), '1');
    assert.deepEqual(await pressedLooks(), ['0']);
    await main.locator('.flow-look[data-look="0"]').focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.look), '0');
    assert.deepEqual(await pressedLooks(), ['0'], '最後一個不能拿掉');
    await main.getByRole('button', {name:/^暖光木質/}).click();
    await page.evaluate(() => window.draftStore.idle());
    assert.equal((await stored(page, projectOf(page))).draft.designStylesMode, 'lead', '點過六選一才記下新模式');
    // 767 px is one column; from 768 px the picture and the panel sit side by side.
    if (!mobile) {
      const sideBySide = () => page.evaluate(() => {
        const visual = document.querySelector('.flow-heard>.focus-flow-visual').getBoundingClientRect();
        const panel = document.querySelector('.flow-heard>.focus-flow-panel').getBoundingClientRect();
        return visual.right <= panel.left && document.documentElement.scrollWidth <= innerWidth;
      });
      await page.setViewportSize({width:767, height:900});
      assert.equal(await sideBySide(), false, '767 單欄');
      await page.setViewportSize({width:768, height:900});
      assert.equal(await sideBySide(), true, '768 雙欄');
      await page.setViewportSize(viewport);
    }
    // Six looks, the first marked 推薦.
    assert.equal(await main.locator('.flow-look').count(), 6);
    assert.equal(await main.locator('.flow-look .flow-recommended').count(), 1);
    await button('先看初稿').click();
    // B4 lists everything that is sent.
    await main.getByText('送去設計的條件').waitFor({timeout:5000}).catch(() => {});
    await at('#first-draft?');
    // B5: a labelled draft; one sentence redraws it.
    await main.getByText('初稿・尺寸是暫估的').waitFor();
    // Counted from the draft's real geometry: the desk is placed; what does not fit yet is said under 需要調整.
    await main.getByText('整戶 3D（測試替身）').waitFor();
    const coverProject = projectOf(page);
    const testCover = 'data:image/jpeg;base64,dGVzdC1jb3Zlcg==';
    await page.evaluate(image => window.home3dOptions.onCover(image), testCover);
    const coverKey = 'home-cover|' + coverProject;
    const captured = await rawStore(page, {read:coverKey}, 'meta');
    assert.equal(captured?.picture, testCover, '初稿 3D 封面存到目前的作品');
    const newer = {...captured, openedAt:captured.openedAt + 60000, picture:'data:image/jpeg;base64,bmV3ZXI='};
    await rawStore(page, {put:newer}, 'meta');
    await page.evaluate(image => window.home3dOptions.onCover(image), testCover);
    assert.deepEqual(await rawStore(page, {read:coverKey}, 'meta'), newer, '晚完成的封面不蓋掉較晚開啟的 3D');
    await rawStore(page, {remove:coverKey}, 'meta');
    const initialRoomLooks = await page.evaluate(() => window.home3dMount.roomLooks);
    assert.ok(initialRoomLooks.includes('靜謐橡木'), '初稿使用已送出的主風格');
    // The 3D stage stays inside its frame (390 px included).
    assert.ok(await main.locator('.flow-draft-visual').evaluate(frame => {
      const stage = frame.querySelector('.whole-home-3d').getBoundingClientRect(), box = frame.getBoundingClientRect();
      return stage.bottom <= box.bottom + 1 && stage.top >= box.top - 1 && stage.height >= 200;
    }), '初稿 3D 不超出外框');
    // The rooms switch; each one lists what the layout placed in it.
    assert.deepEqual(await main.getByRole('group', {name:'看哪一間'}).getByRole('button').allTextContents(), ['主臥', '次臥 1', '次臥 2', '客廳', '餐廳', '廚房', '書房']);
    await main.getByRole('group', {name:'看哪一間'}).getByRole('button', {name:'書房'}).click();
    await main.getByRole('group', {name:'看哪一間'}).getByRole('button', {name:'書房', pressed:true}).waitFor();
    assert.deepEqual(await main.locator('.flow-placed li').allTextContents(), ['書房：工作桌']);
    // The 3D stays mounted; only its selection moves (and the keyboard stays on the tab).
    const studyMount = await page.evaluate(() => ({...window.home3dMount, mounts:window.home3dMounts, focused:document.activeElement?.textContent}));
    assert.equal(studyMount.mounts, 1, '換房不重建 3D');
    assert.ok(studyMount.selectable.includes(studyMount.picks.at(-1)), '3D 選中目前這間');
    assert.equal(studyMount.focused, '書房');
    await main.getByRole('group', {name:'看哪一間'}).getByRole('button', {name:'廚房'}).click();
    const kitchenItems = [...await main.locator('.flow-placed li').allTextContents(), ...await main.locator('.flow-missed li').allTextContents()];
    assert.ok(kitchenItems.some(text => /^廚房：料理中島/.test(text)), kitchenItems.join('|'));
    assert.ok((await main.locator('.flow-missed li').allTextContents()).every(text => /還放不下，或目前還畫不出來/.test(text)));
    const kitchenPlaced = (await main.locator('.flow-placed li').allTextContents()).some(text => /廚房/.test(text));
    assert.ok(kitchenPlaced || kitchenItems.length > 0);
    assert.equal(await main.locator('.flow-musts li').count(), 0, '不再問「一定要有」');
    await button('平面').click();
    await main.locator('.flow-draft-visual svg').waitFor();
    // A room picked on the plan switches the lists too.
    await main.getByRole('group', {name:'看哪一間'}).getByRole('button', {name:'主臥'}).click();
    const studyId = (await stored(page, projectOf(page))).draft.firstDraft.rooms.find(room => room.name === '書房').id;
    await main.locator(`.flow-draft-plan [data-plan-room="${studyId}"]`).dispatchEvent('click');
    await main.getByRole('group', {name:'看哪一間'}).getByRole('button', {name:'書房', pressed:true}).waitFor();
    assert.deepEqual(await main.locator('.flow-placed li').allTextContents(), ['書房：工作桌']);
    await main.locator('.flow-draft-options summary').click();
    await main.getByLabel('想改什麼？').fill('書房要大一點');
    await button('改這一版').click();
    await at('#first-draft?');
    const draftAsk = sent.filter(body => body.phase === 'draft').at(-1);
    assert.deepEqual(draftAsk.styles, [{index:0, weight:50}, {index:3, weight:50}], '兩個風格平均混合');
    assert.equal(draftAsk.conditions.areaPing, undefined, '不問坪數');
    assert.equal(draftAsk.conditions.household, undefined, '不問住幾人');
    assert.ok(draftAsk.conditions.preferences.includes('書房要大一點'));
    assert.ok(draftAsk.brief.needs.includes('開放廚房'), '開放式廚房由原句帶入');
    // C (#112): one main action (the recommended sizes), the plan upload beside it; photos, the walk-through and
    // typed sizes under 其他方式. Typed sizes win; the rest are estimates.
    await button('用我家的尺寸畫').click();
    await at('#gather?');
    assert.deepEqual(await main.locator('.button.primary').allTextContents(), ['用推薦尺寸繼續'], 'C1 一個主按鈕');
    assert.equal(await main.locator('.flow-upload-plan').innerText(), '上傳平面圖');
    assert.equal(await main.locator('.flow-source-card').count(), 0, '其他方式預設收起');
    assert.equal(await button('其他方式').getAttribute('aria-expanded'), 'false');
    await snap('C1-精簡');
    await button('其他方式').click();
    assert.equal(await button('收起其他方式').getAttribute('aria-expanded'), 'true');
    assert.ok(await button('收起其他方式').evaluate(node => node === document.activeElement), '展開後焦點留在切換鈕');
    const walk = mobile ? '拍一圈' : '人在現場：拍一圈';
    const others = main.getByRole('group', {name:'其他方式'});
    assert.deepEqual(await others.getByRole('button').allTextContents(), ['照片', walk, '手填尺寸']);
    assert.equal(await others.locator('img').count(), 0, '其他方式只有文字入口');
    assert.equal(await main.locator('.flow-sizes').count(), 0, '只展開其他方式還不顯示尺寸表單');
    const cardBoxes = await others.locator('.flow-source-card').evaluateAll(nodes => nodes.map(node => {
      const {top, left, height} = node.getBoundingClientRect();
      return {top, left, height};
    }));
    assert.ok(cardBoxes.every(({height}) => height >= 44 && height <= 64), '其他方式是簡短可點的入口');
    if (mobile) assert.ok(cardBoxes.every(box => box.left === cardBoxes[0].left) && cardBoxes[0].top < cardBoxes[1].top, 'C1 手機其他方式一欄');
    else assert.equal(new Set(cardBoxes.map(box => box.top)).size, 1, 'C1 桌面其他方式同一列');
    await snap('C1-其他方式');
    await others.getByRole('button', {name:/手填尺寸/}).click();
    assert.equal(await others.count(), 0, '開始手填時收起其他方式');
    assert.ok(await main.locator('.flow-sizes input').first().evaluate(input => input === document.activeElement), '點手填尺寸後聚焦在長度');
    await main.getByLabel('主臥長（公尺）').fill('4.5');
    await main.getByLabel('主臥長（公尺）').press('Tab');
    await main.getByLabel('主臥寬（公尺）').fill('3.8');
    await main.getByLabel('主臥寬（公尺）').press('Tab');
    // Entering mobile capture or opening the desktop QR placeholder does not assign a size.
    await main.locator('.flow-rooms').getByRole('button', {name:/^書房/}).click();
    await button('其他方式').click();
    await others.getByRole('button', {name:new RegExp(walk)}).click();
    if (mobile) {
      await page.waitForURL(url => url.pathname === '/capture/');
      await page.getByRole('button', {name:'開啟相機'}).waitFor();
      await page.getByRole('button', {name:'離開', exact:true}).click();
      await at('#gather?');
    } else await main.getByText(/掃碼巡拍還在準備中/).waitFor();
    assert.equal(await main.getByLabel('書房長（公尺）').inputValue(), '', '巡拍入口不改任何尺寸');
    // C2 (kept for saved links): the text home has several rooms, so 整戶三房 is recommended; it only fills this home's
    // own rooms and keeps what was measured (主臥 typed). Back returns to C unchanged.
    const toGuesses = async () => { await page.goto(page.url().replace('#gather?', '#size-guess?')); await at('#size-guess?'); };
    await toGuesses();
    const guesses = main.getByRole('group', {name:'推薦尺寸'});
    assert.deepEqual(await guesses.getByRole('button').evaluateAll(list => list.map(b => b.querySelector('strong').firstChild.textContent)),
      ['小客廳', '一般客廳', '大客廳', '套房', '整戶三房', '常見書房']);
    assert.match(await guesses.getByRole('button', {pressed:true}).locator('strong').innerText(), /^整戶三房\s*推薦$/);
    assert.match(await main.locator('.flow-guess-preview').innerText(), /主臥\s*量過的尺寸保留：4\.5 × 3\.8 公尺/);
    assert.equal(await main.locator('.flow-guess-preview li').count(), 7, '只補本案自己的 7 間，不換成樣板');
    await link('‹ 回空間資料').click();
    await at('#gather?');
    assert.equal(await main.getByLabel('書房長（公尺）').inputValue(), '', '返回不改尺寸');
    await toGuesses();
    await guesses.getByRole('button', {name:/^常見書房/}).click();
    assert.match(await main.locator('.flow-rooms').innerText(), /出處：書房常見尺寸/);
    await button('用這個尺寸').click();
    await at('#gather?');
    await main.getByText(/^常見書房的暫估尺寸已放進書房，之後可以改。$/).waitFor();
    assert.deepEqual((await main.getByLabel('書房的尺寸').locator('small').allTextContents()).slice(0, 2), ['暫估（常見書房）', '暫估（常見書房）']);
    assert.deepEqual([await main.getByLabel('書房長（公尺）').inputValue(), await main.getByLabel('書房寬（公尺）').inputValue()], ['3.6', '3.2']);
    assert.match(await main.locator('.flow-pending').innerText(), /個尺寸先用推薦的暫估/);
    await button('用推薦尺寸繼續').click();
    // A sentence-only home is a concept, not a read plan: C7 opens the room that was checked (主臥, typed), in plan.
    await at('#result?');
    const confirmedAsk = sent.filter(body => body.phase === 'confirmed').at(-1);
    const sentRoom = name => confirmedAsk.conditions.rooms.find(room => room.name === name);
    assert.deepEqual([sentRoom('主臥').w, sentRoom('主臥').d], [4.5, 3.8], '手填的尺寸照送');
    assert.deepEqual([sentRoom('書房').w, sentRoom('書房').d, sentRoom('客廳').w], [undefined, undefined, undefined], '暫估的尺寸不當成硬尺寸');
    assert.deepEqual(confirmedAsk.conditions.sizeHints, [{id:sentRoom('書房').id,w:3.6,d:3.2}], '只有主動選的推薦尺寸引導生成');
    const home = projectOf(page);
    const saved = (await stored(page, home)).draft;
    assert.equal(saved.homeModel.source.converter, 'generative-home/1');
    assert.deepEqual([saved.spaces.find(space => space.name === '主臥').w, saved.spaces.find(space => space.name === '主臥').d], ['4.5', '3.8']);
    assert.equal(saved.spaces.find(space => space.kind === '廚房').generatedFinishes.kitchenIsland, true);
    await title(/^主臥・/);
    assert.equal(await main.locator('.focus-scene-stage').getAttribute('data-mode'), 'plan', 'C7 先看平面');
    // Where each size came from: the typed ones say 你給的, the generated home's sizes say 暫估 (never 你給的).
    await page.goto(page.url().replace(/#result\?/, '#gather?'));
    const sizeFrom = async room => { await main.locator('.flow-rooms').getByRole('button', {name:new RegExp('^' + room)}).click();
      return main.getByRole('group', {name:room + '的尺寸'}).locator('small').allTextContents(); };
    assert.deepEqual((await sizeFrom('主臥')).slice(0, 2), ['你給的', '你給的']);
    assert.deepEqual((await sizeFrom('客廳')).slice(0, 2), ['暫估', '暫估']);
    // The other concept rooms are still there: the whole layout opens from its own address.
    await page.goto(page.url().replace(/#gather\?/, '#layout-preview?'));
    await main.locator('[data-pick-room]').first().waitFor();
    assert.deepEqual(await main.locator('[data-pick-room]').allTextContents(), ['主臥', '次臥 1', '次臥 2', '客廳', '餐廳', '廚房', '書房']);
    // Reopened, the generated layout is still the project's (the rule-based plan does not replace it).
    await page.reload();
    await main.locator('[data-pick-room]').first().waitFor();
    assert.equal((await stored(page, home)).draft.homeModel.source.converter, 'generative-home/1');
    // 整戶 3D: mounted with the agreed options; picking from the list moves the selection without a redraw.
    await button('整戶 3D').click();
    await main.getByText('整戶 3D（測試替身）').waitFor();
    const mount = await page.evaluate(() => window.home3dMount);
    assert.deepEqual([mount.look, mount.size, mount.sized, mount.materials], ['function', 'function', true, 'function']);
    assert.equal(mount.selectable.length, 7);
    await main.locator('[data-pick-room]').filter({hasText:'書房'}).click();
    assert.equal((await page.evaluate(() => window.home3dMount.picks)).length, 1);
    await button('平面').click();
    await link(/^看書房 3D/).click();
    await at('#result?');
    // #112 整戶 in the single-room 3D: the whole home with this room marked, from the same room data (look, geometry
    // with its edits, library materials). A room picked in the 3D or in the room buttons opens in 環繞.
    const roomModes = main.getByRole('group', {name:'房間檢視'});
    const homeRooms = main.getByRole('group', {name:'整戶的房間'});
    const roomId = async name => (await stored(page, home)).draft.spaces.find(space => space.name === name).id;
    await roomModes.getByRole('button', {name:'整戶'}).click();
    await main.getByText('整戶 3D（測試替身）').waitFor();
    const resultMount = await page.evaluate(() => window.home3dMount);
    assert.deepEqual([resultMount.look, resultMount.size, resultMount.materials, resultMount.selectable.length], ['function', 'function', 'function', 7]);
    assert.equal(resultMount.selected, await roomId('書房'), '整戶標出目前這間');
    assert.deepEqual(await homeRooms.getByRole('button', {pressed:true}).allTextContents(), ['書房']);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '整戶不溢出');
    const homeLivingId = await roomId('客廳');
    // The deferred room choice belongs to the overview that reported it.
    await page.evaluate(id => {
      window.home3dOptions.onSelectRoom(id);
      [...document.querySelectorAll('.focus-modes button')].find(control => control.textContent.trim() === '平面').click();
    }, homeLivingId);
    await page.waitForTimeout(450);
    await roomModes.getByRole('button', {name:'平面', pressed:true}).waitFor();
    await title(/^書房・/);
    await roomModes.getByRole('button', {name:'整戶'}).click();
    await main.getByText('整戶 3D（測試替身）').waitFor();
    await page.evaluate(id => window.home3dOptions.onSelectRoom(id), homeLivingId);   // a tap on 客廳 in the 3D
    await roomModes.getByRole('button', {name:'環繞', pressed:true}).waitFor();
    await title(/^客廳・/);
    await roomModes.getByRole('button', {name:'整戶'}).click();
    await homeRooms.getByRole('button', {name:'書房'}).focus();
    await page.keyboard.press('Enter');
    await title(/^書房・/);
    // The editor (demo unlock): change a piece in 主臥 → 整戶 is built with it → 客廳 by keyboard → back to 主臥, kept.
    await link('解鎖完整設計').click();
    await link('看方案').click();
    await button('試玩進階').click();
    await page.waitForFunction(() => /^#(signup|checkout)\?/.test(location.hash));
    if (new URL(page.url()).hash.startsWith('#signup')) await button('用 LINE 繼續').click();
    await button('開啟進階試玩，開始編輯').click();
    await at('#edit?');
    await main.locator('.panel-tab-body').waitFor();
    await page.locator('.opened-layer').waitFor({state:'detached'});
    const editViews = main.getByRole('group', {name:'編輯畫面'});
    const roomView = () => editViews.getByRole('button', {pressed:true}).filter({hasText:/^(3D|平面)$/}).waitFor();
    await editViews.getByRole('button', {name:'整戶'}).click();
    await main.getByText('整戶 3D（測試替身）').waitFor();
    await homeRooms.getByRole('button', {name:'主臥'}).click();
    await roomView();
    await main.getByRole('heading', {name:'編輯主臥'}).waitFor();
    const masterId = await roomId('主臥');
    await main.getByPlaceholder('例如：沙發移 50 公分').fill('拿掉床');
    await button('送出').click();
    await button('套用 1 項').click();
    await main.getByText(/^拿掉床。/).waitFor();
    await editViews.getByRole('button', {name:'整戶'}).click();
    await main.getByText('整戶 3D（測試替身）').waitFor();
    const edited = await page.evaluate(() => window.home3dMount);
    assert.equal(edited.selected, masterId);
    assert.ok(edited.removed[masterId]?.some(key => /^bed/.test(key)), '整戶用主臥改過的家具：' + JSON.stringify(edited.removed[masterId]));
    assert.equal(edited.materials, 'function');
    assert.equal(await main.locator('.edit-tools, .float-tools').count(), 0, '整戶時不顯示單房工具');
    await homeRooms.getByRole('button', {name:'客廳'}).focus();
    await page.keyboard.press('Enter');
    await roomView();
    await main.getByRole('heading', {name:'編輯客廳'}).waitFor();
    await editViews.getByRole('button', {name:'整戶'}).click();
    await page.evaluate(id => window.home3dOptions.onSelectRoom(id), masterId);
    await roomView();
    await main.getByRole('heading', {name:'編輯主臥'}).waitFor();
    assert.match(await main.locator('.edit-panel').innerText(), /床\s*已拿掉/, '回到主臥改動仍在');
    await editViews.getByRole('button', {name:'整戶'}).click();
    await main.getByText('整戶 3D（測試替身）').waitFor();
    assert.ok((await page.evaluate(() => window.home3dMount)).removed[masterId]?.some(key => /^bed/.test(key)), '來回切換不遺失');
    await editViews.getByRole('button', {name:'3D'}).click();
    await snap('E-整戶');
    // A failed update uses the current manual sizes in both views. The old generated shell can still be kept in storage.
    const roomUpdateUrl = page.url().replace('#edit?', '#gather?');
    await page.goto(roomUpdateUrl);
    await main.locator('.flow-rooms').getByRole('button', {name:/^主臥/}).click();
    const fallbackWidth = main.getByLabel('主臥長（公尺）');
    await fallbackWidth.fill('6.15');
    await fallbackWidth.press('Tab');
    failNext = 1;
    await main.getByRole('button', {name:/^用(?:推薦|這些)尺寸繼續$/}).click();
    await button('改用手填尺寸').click();
    const lastRequest = sent.length;
    await button('看示意配置').click();
    await at('#result?');
    await main.getByText(/單間示意配置.*6150.*3800/).waitFor();
    await roomModes.getByRole('button', {name:'整戶'}).click();
    await main.getByText('房間相對位置待確認。', {exact:false}).waitFor();
    await main.getByText('整戶 3D（測試替身）').waitFor();
    const manualGeometry = await page.evaluate(() => window.home3dMount.geometry);
    const manualMaster = manualGeometry.find(room => room.id === masterId);
    assert.deepEqual(manualMaster.size, [6.15, 3.8]);
    const xs = manualMaster.polygon.map(([x]) => x);
    assert.equal(Math.round((Math.max(...xs) - Math.min(...xs)) * 1000), 6150, '整戶畫的是手填的房間，不是前一版格局');
    assert.ok(manualGeometry.every(room => room.size), '房間都有可用家具尺寸');
    assert.equal(sent.length, lastRequest, '手填結果不重送');
    // The new home has no 看參考圖 link; the old style-first address still works and joins the same conditions page.
    await page.goto(flowBase + '#entry');
    await page.locator('#entry-title').waitFor();
    assert.equal(await button(/^還沒想法？先看幾張圖/).count(), 0);
    assert.equal(await prompt().getAttribute('placeholder'), '例如：兩房一廳的房子');
    await page.goto(base + '?flow=classic#entry');
    await page.locator('#entry-title').waitFor();
    await button(/^還沒想法？先看幾張圖/).click();
    await at('#refine?');
    await page.goto(flowBase + new URL(page.url()).hash);
    for (let i = 0; i < 3; i++) await button('喜歡').click();
    await button('就選這個風格').click();
    await button('幫我設計成我的空間').click();
    await at('#gather?');
    // C3: a whole plan read here asks first: 整戶, 只做一間 or 挑幾間 (the plan's own geometry is kept).
    const original = planResponseFromAnalysis(houseAAnalysis);
    const uploadPlanForScope = async () => {
      await page.route('**/api/read-plan', route => route.fulfill({json:original}), {times:1});
      await main.getByLabel('上傳平面圖', {exact:true}).setInputFiles({name:'house-a.png', mimeType:'image/png',
        buffer:await readFile(new URL('../fast-route/test/fixtures/plan/house-a.png', import.meta.url))});
      await main.getByRole('heading', {name:/^平面圖讀到 \d+ 個空間(?:（另有你說的 \d+ 個）)?，要做哪些？$/}).waitFor();
    };
    // Review 6241819 ①: the living room's width is typed, its length taken as an estimate; a plan with the same room
    // name then replaces the estimate (平面圖讀的, sent as the plan's value) and keeps the typed width.
    if (await main.locator('.flow-other-toggle').getAttribute('aria-expanded') === 'false') await main.locator('.flow-other-toggle').click();
    await button('手填尺寸').click();
    await main.getByLabel('客廳寬（公尺）').fill('3.2');
    await main.getByLabel('客廳寬（公尺）').press('Tab');
    await page.goto(page.url().replace('#gather?', '#size-guess?'));
    await at('#size-guess?');
    // One room of the style-first entry: 一般客廳 is recommended; the typed width is kept.
    assert.match(await main.getByRole('group', {name:'推薦尺寸'}).getByRole('button', {pressed:true}).innerText(), /^一般客廳/);
    assert.match(await main.locator('.flow-guess-preview').innerText(), /寬保留量過的 3\.2 公尺/);
    assert.match(await main.locator('.flow-guess-preview').innerText(), /暫估 5\.6 × 3\.2 公尺・約 5\.4 坪/);
    await button('用這個尺寸').click();
    await at('#gather?');
    assert.deepEqual((await main.getByRole('group', {name:'客廳的尺寸'}).locator('small').allTextContents()).slice(0, 2), ['暫估（一般客廳）', '你給的']);
    assert.equal(await main.getByLabel('客廳長（公尺）').inputValue(), '5.6');
    await uploadPlanForScope();
    assert.ok(page.url().includes('#gather?'), '讀完先留在空間資料');
    assert.deepEqual((await main.getByRole('group', {name:'客廳的尺寸'}).locator('small').allTextContents()).slice(0, 2), ['平面圖讀的', '你給的']);
    assert.deepEqual([await main.getByLabel('客廳長（公尺）').inputValue(), await main.getByLabel('客廳寬（公尺）').inputValue()],
      [String(original.rooms.find(room => room.name === '客廳').len), '3.2']);
    await main.locator('.button.primary').filter({hasText:/尺寸繼續$/}).click();
    await main.getByText('先選要做整戶、一間或幾間。').waitFor();
    await main.getByRole('group', {name:'要做的範圍'}).getByRole('button', {name:'只做一間'}).click();
    assert.equal(await main.getByRole('group', {name:'做哪一間'}).getByRole('button', {pressed:true}).count(), 1);
    await button('就做這一間').click();
    assert.equal(await button('加一個空間').count(), 0, '已讀平面圖不能選未畫在原圖上的房間');
    await main.locator('.button.primary').filter({hasText:/尺寸繼續$/}).click();
    await at('#result?');
    const single = sent.filter(body => body.phase === 'confirmed').at(-1);
    assert.ok(generativeInput(single), '單房請求符合實際 API 規則');
    assert.equal(single.conditions.rooms.length, 1, '只設計所選的一間');
    assert.deepEqual(single.brief.rooms.map(room => room.id), single.conditions.rooms.map(room => room.id));
    assert.deepEqual([single.conditions.rooms[0].name, single.conditions.rooms[0].w, single.conditions.rooms[0].d],
      ['客廳', Number(original.rooms.find(room => room.name === '客廳').len), 3.2], '原圖取代暫估，手填的寬保留');
    assert.equal(single.conditions.homeModel.source.kind, 'plan');
    assert.equal(single.conditions.sizeHints, undefined, '上傳原圖優先，不再送推薦尺寸');
    assert.equal(single.conditions.homeModel.openings.length, original.homeModel.openings.length, '仍讀到原圖門窗');
    assert.deepEqual((await stored(page, projectOf(page))).draft.homeModel, single.conditions.homeModel);
    assert.equal(await main.locator('.focus-scene-stage').getAttribute('data-mode'), 'plan');
    await main.getByRole('link', {name:'更新空間資料'}).click();
    await at('#gather?');
    await uploadPlanForScope();
    await main.getByRole('group', {name:'要做的範圍'}).getByRole('button', {name:'只做一間'}).click();
    await main.getByRole('group', {name:'要做的範圍'}).getByRole('button', {name:'挑幾間'}).click();
    const somePick = main.getByRole('group', {name:'做哪幾間'}).getByRole('button');
    const roomNames = await somePick.allTextContents();
    assert.ok(roomNames.length >= 3, roomNames.join('、'));
    // 挑幾間 starts from the one room picked; a second is added.
    await somePick.nth(1).click();
    assert.equal(await main.getByRole('group', {name:'做哪幾間'}).getByRole('button', {pressed:true}).count(), 2);
    await button('就做這 2 間').click();
    await main.getByRole('heading', {name:/要做哪些/}).waitFor({state:'detached'});
    await button(/^用(推薦|這些)尺寸繼續$/).click();
    // Two rooms of a read plan: C7′ with the plan's own geometry.
    await at('#layout-preview?');
    await title('所選空間的平面配置');
    await main.getByText(/^本次設計 2 間，所選面積約/).waitFor();
    const styleFirst = sent.filter(body => body.phase === 'confirmed').at(-1);
    assert.equal(styleFirst.styles.length, 1);
    assert.ok(generativeInput(styleFirst), '多房請求符合實際 API 規則');
    assert.deepEqual(styleFirst.conditions.rooms.map(room => room.name), [roomNames[0], roomNames[1]]);
    assert.deepEqual(styleFirst.brief.rooms.map(room => room.id), styleFirst.conditions.rooms.map(room => room.id));
    assert.equal(styleFirst.conditions.homeModel?.source?.kind, 'plan', '整戶原圖的幾何照送');
    assert.equal(styleFirst.idea, undefined, '確認原圖後不再用舊原句當本次已選房間的條件');
    await page.evaluate(() => { window.noWebGL = true; });
    await button('整戶 3D').click();
    await main.getByText(/這個裝置目前無法打開整戶 3D/).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), '平面', '整戶 3D 失敗時回到平面按鈕');
    await page.evaluate(() => { window.noWebGL = false; });
    // B previews use room-specific size hints. A number the reader assigned to the wrong room is dropped,
    // and a device without WebGL still shows the same draft's plan in B5.
    briefOverride = idea => {
      const answer = fakeUnderstand(idea);
      for (const room of answer.brief.rooms) {
        if (room.name === '主臥') room.w = 4;
        if (room.name === '書房') Object.assign(room, {w:4, d:3});
      }
      return answer;
    };
    await begin('兩房一廳，書房長四公尺、寬三公尺');
    await main.locator('[aria-label="要設計的空間"]').waitFor();
    briefOverride = null;
    const heardSizes = await main.locator('[aria-label="要設計的空間"] li').evaluateAll(list => list.map(li => li.querySelector('span').textContent + '：' + li.querySelector('small').textContent));
    // #174: one side alone (主臥 w=4) is not a size, so the plan estimates 坪; both sides (書房) show as said.
    assert.deepEqual(heardSizes.slice(0, 4).map(text => text.split('：')[0]), ['主臥', '次臥', '客廳', '廚房']);
    for (const text of heardSizes.slice(0, 4)) assert.match(text.split('：')[1], /^(約 )?[\d.]+ 坪$/, text);
    assert.equal(heardSizes[4], '書房：4 × 3 公尺');
    await main.locator('.concept-plan').waitFor({state:'visible'});
    assert.equal(await main.locator('.flow-heard-panel .flow-chips').count(), 0, '房間清單換成平面圖');
    const planText = await main.locator('.concept-plan').evaluate(svg => [...svg.querySelectorAll('.cp-name, .cp-area')].map(node => node.textContent));
    assert.ok(planText.includes('書房') && planText.includes('4 × 3 公尺'), '平面圖上看得到書房和說過的尺寸');
    await page.evaluate(() => { window.noWebGL = true; });
    await button('先看初稿').click();
    await at('#first-draft?');
    if (await main.getByRole('group', {name:'初稿檢視'}).getByRole('button', {name:'3D', pressed:true}).count() === 0) {
      await main.getByRole('group', {name:'初稿檢視'}).getByRole('button', {name:'3D'}).click();
    }
    await main.getByText('這個裝置目前無法打開 3D，先看平面，一樣可以換房間。').waitFor();
    if (await page.evaluate(() => document.activeElement !== document.body)) {
      assert.equal(await page.evaluate(() => document.activeElement?.textContent), '平面', '切 3D 失敗後焦點回到檢視切換');
    }
    assert.equal(await main.locator('.flow-draft-plan svg').count(), 1, '無 WebGL 時顯示同案平面');
    await main.getByRole('group', {name:'看哪一間'}).getByRole('button', {name:'書房'}).click();
    await main.getByRole('group', {name:'看哪一間'}).getByRole('button', {name:'書房', pressed:true}).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), '書房');
    await page.evaluate(() => { window.noWebGL = false; });
    const wordsAsk = sent.filter(body => body.phase === 'draft').at(-1);
    const draftStudy = wordsAsk.conditions.rooms.find(room => room.name === '書房');
    const hardAxes = room => [room.w, room.d, room.h];
    const unsetAxes = [undefined, undefined, undefined];
    for (const room of [...wordsAsk.brief.rooms, ...wordsAsk.conditions.rooms, ...generativeInput(wordsAsk).rooms]) {
      assert.deepEqual(hardAxes(room), unsetAxes, 'B 的初稿不鎖定任何文字尺寸：' + room.name);
    }
    assert.deepEqual(wordsAsk.conditions.sizeHints, [{id:draftStudy.id,w:4,d:3}], '只有能綁定的文字才作為暫估參考');
    await button('用我家的尺寸畫').click();
    await at('#gather?');
    await main.locator('.flow-rooms').getByRole('button', {name:/^書房/}).click();
    const sizeLabels = room => main.getByRole('group', {name:room + '的尺寸'}).locator('small').allTextContents();
    const sizeInput = (room, axis) => main.getByLabel(room + axis + '（公尺）', {exact:true});
    const dimensions = async room => [await sizeInput(room, '長').inputValue(), await sizeInput(room, '寬').inputValue()];
    const pendingSource = '文字讀到，待確認';
    assert.deepEqual((await sizeLabels('書房')).slice(0, 2), [pendingSource, pendingSource]);
    assert.deepEqual(await dimensions('書房'), ['4', '3']);
    await main.locator('.flow-rooms').getByRole('button', {name:/^主臥/}).click();
    assert.deepEqual((await sizeLabels('主臥')).slice(0, 2), ['待補', '待補']);
    assert.equal((await stored(page, projectOf(page))).draft.spaces.find(space => space.name === '主臥').photoSizeEstimate, undefined);

    const gatherFromWords = async idea => {
      await begin(idea);
      await main.locator('[aria-label="要設計的空間"]').waitFor();
      await button('先看初稿').click();
      await at('#first-draft?');
      await button('用我家的尺寸畫').click();
      await at('#gather?');
    };
    // Review c52dd98: provisional dimensions before the room name belong to that room without becoming measured.
    await gatherFromWords('想設計一間長四公尺、寬三公尺的書房，這是暫估，還沒量過。');
    assert.deepEqual((await sizeLabels('書房')).slice(0, 2), [pendingSource, pendingSource]);
    assert.deepEqual(await dimensions('書房'), ['4', '3']);
    await button(/^用(推薦|這些)尺寸繼續$/).click();
    await at('#result?');
    const skippedWords = sent.filter(body => body.phase === 'confirmed').at(-1);
    assert.deepEqual(hardAxes(generativeInput(skippedWords).rooms[0]), unsetAxes, '略過文字核對後，實際 API 仍沒有硬尺寸');
    assert.deepEqual(skippedWords.conditions.sizeHints, [{id:skippedWords.conditions.rooms[0].id,w:4,d:3}]);
    await button('報價與重點').click();
    await main.locator('.result-quote-sheet[open]').getByText(/尺寸是暫估的・實際以現場丈量為準/).waitFor();
    await page.keyboard.press('Escape');
    await main.getByRole('link', {name:'更新空間資料'}).click();
    await at('#gather?');
    assert.deepEqual((await sizeLabels('書房')).slice(0, 2), [pendingSource, pendingSource], '回 C 區還能採用這組未確認的尺寸');

    // An approximate desk in the following sentence does not affect the room's 4 × 3 suggestion.
    await gatherFromWords('書房長四公尺、寬三公尺，已經量過。另買一張大約兩公尺的桌子。');
    await settled(page);
    await page.reload();
    await main.getByRole('group', {name:'書房的尺寸'}).waitFor();
    assert.deepEqual((await sizeLabels('書房')).slice(0, 2), [pendingSource, pendingSource]);
    assert.deepEqual(await dimensions('書房'), ['4', '3']);
    await button('採用文字尺寸').click();
    assert.deepEqual((await sizeLabels('書房')).slice(0, 2), ['你給的', '你給的']);
    assert.deepEqual(await dimensions('書房'), ['4', '3']);
    await button(/^用(推薦|這些)尺寸繼續$/).click();
    await at('#result?');
    const adoptedWords = sent.filter(body => body.phase === 'confirmed').at(-1);
    assert.deepEqual(hardAxes(generativeInput(adoptedWords).rooms[0]), [4, 3, undefined], 'C 區採用後才鎖定文字尺寸');
    assert.equal(adoptedWords.conditions.sizeHints, undefined);

    // A subsequent B5 redraw updates a pending text axis, while keeping the width the owner entered in C.
    await gatherFromWords('書房長四公尺、寬三公尺');
    const redrawnProject = projectOf(page);
    assert.deepEqual(await dimensions('書房'), ['4', '3']);
    await sizeInput('書房', '寬').fill('3.2');
    await sizeInput('書房', '寬').press('Tab');
    await page.goBack();
    await at('#first-draft?');
    await main.locator('.flow-draft-options summary').click();
    await main.getByLabel('想改什麼？').fill('書房長四點八公尺、寬四公尺');
    await button('改這一版').click();
    await at('#first-draft?');
    await button('用我家的尺寸畫').click();
    await at('#gather?');
    assert.equal(projectOf(page), redrawnProject);
    assert.deepEqual(await dimensions('書房'), ['4.8', '3.2']);
    assert.deepEqual((await sizeLabels('書房')).slice(0, 2), [pendingSource, '你給的']);

    // The button must submit the just-edited field on the same click that blurs it.
    await sizeInput('書房', '長').fill('5.1');
    const beforeClick = sent.filter(body => body.phase === 'confirmed').length;
    await button(/^用(推薦|這些)尺寸繼續$/).click();
    await at('#result?');
    const afterClick = sent.filter(body => body.phase === 'confirmed');
    assert.equal(afterClick.length, beforeClick + 1, '改完尺寸直接按一次就畫圖');
    const directEdit = afterClick.at(-1);
    assert.deepEqual(hardAxes(generativeInput(directEdit).rooms[0]), [5.1, 3.2, undefined]);
    assert.equal(directEdit.conditions.sizeHints, undefined);

    // A 49b9d94 record uses the same flags for text-prefilled and hand-typed dimensions.
    const reopenLegacySizeDraft = async (room, values, corrected) => {
      const record = await stored(page, projectOf(page));
      const space = record.draft.spaces.find(item => item.name === room);
      if (corrected) {
        record.draft.corrections = corrected.texts;
        Object.assign(record.draft.firstDraft.rooms.find(item => item.id === space.id), corrected.dimensions);
      }
      delete record.draft.textSizeDraftAt;
      delete space.sizeText;
      delete space.estimated;
      Object.assign(space, values, {manualDimensions:{$set:['w', 'd']}});
      await rawStore(page, {put:record});
      await page.reload();
      await main.getByRole('group', {name:room + '的尺寸'}).waitFor();
      assert.equal((await stored(page, record.id)).rev, record.rev, '開啟舊稿不會當成新的編輯存檔');
      return space.id;
    };
    const legacyDrafts = [
      // The saved length came from the first B draft. The homeowner entered the width before requesting a redraw.
      {text:'書房長四點八公尺、寬四公尺', original:{w:4,d:3}, current:{w:4.8,d:4},
        recorded:{w:'4',d:'3.2'}, displayed:['4.8','3.2'], labels:[pendingSource,'你給的'], hard:[undefined,3.2,undefined], hint:{w:4.8}},
      // A later correction can repeat a width already entered in C. Its value differs from the first draft.
      {text:'書房寬三點二公尺', original:{w:4,d:3}, current:{w:4,d:3.2},
        recorded:{w:'4',d:'3.2'}, displayed:['4','3.2'], labels:[pendingSource,'你給的'], hard:[undefined,3.2,undefined], hint:{w:4}},
      // Here the redraw happened before ever entering C. The length was later typed to match the original sentence.
      {text:'書房長四點八公尺、寬四公尺', original:{w:4.8,d:4}, current:{w:4.8,d:4},
        recorded:{w:'4',d:'4'}, displayed:['4','4'], labels:['你給的',pendingSource], hard:[4,undefined,undefined], hint:{d:4}},
      // If the first draft did not preserve the length, keep the recorded value for review.
      {text:'書房長四點八公尺、寬四公尺', original:{d:3}, current:{w:4.8,d:4},
        recorded:{w:'4',d:'3.2'}, displayed:['4','3.2'], labels:['舊草稿尺寸，待確認','你給的'], hard:[undefined,3.2,undefined], hint:{w:4}},
      // The model's first guess may match a hand edit. Later wording cannot establish the original source.
      {idea:'想設計書房', text:'書房長四點八公尺', earlier:['書房長四公尺'], original:{w:4,d:3}, current:{w:4.8,d:3.2},
        recorded:{w:'4',d:'3.2'}, displayed:['4','3.2'], labels:['舊草稿尺寸，待確認','你給的'], hard:[undefined,3.2,undefined], hint:{w:4}},
    ];
    for (const test of legacyDrafts) {
      await gatherFromWords(test.idea ?? '書房長四公尺、寬三公尺');
      const id = await reopenLegacySizeDraft('書房', {...test.recorded, draftSize:{...test.original,h:2.8}},
        {texts:[...(test.earlier ?? []), test.text], dimensions:test.current});
      assert.deepEqual(await dimensions('書房'), test.displayed, test.text);
      assert.deepEqual((await sizeLabels('書房')).slice(0, 2), test.labels, test.text);
      await button(/^用(推薦|這些)尺寸繼續$/).click();
      await at('#result?');
      const request = generativeInput(sent.filter(body => body.phase === 'confirmed').at(-1));
      assert.deepEqual(hardAxes(request.rooms[0]), test.hard, test.text);
      assert.deepEqual(request.sizeHints, [{id,...test.hint}], test.text);
    }

    // Uploading a plan replaces a pending text axis, while typing the other axis preserves the owner's value.
    await gatherFromWords('想設計客廳，客廳長六公尺、寬五公尺');
    assert.deepEqual((await sizeLabels('客廳')).slice(0, 2), [pendingSource, pendingSource]);
    await sizeInput('客廳', '寬').fill('3.2');
    await sizeInput('客廳', '寬').press('Tab');
    assert.deepEqual((await sizeLabels('客廳')).slice(0, 2), [pendingSource, '你給的']);
    await uploadPlanForScope();
    assert.deepEqual((await sizeLabels('客廳')).slice(0, 2), ['平面圖讀的', '你給的']);
    assert.deepEqual(await dimensions('客廳'), [String(original.rooms.find(room => room.name === '客廳').len), '3.2']);
    assert.equal(await button('採用文字尺寸').count(), 0);
    // An old plan room can still have a text-prefilled length incorrectly marked as manual.
    const oldPlanRoom = await reopenLegacySizeDraft('客廳', {w:'6',d:'3.2'});
    const planLength = Number(original.rooms.find(room => room.name === '客廳').len);
    assert.deepEqual(await dimensions('客廳'), [String(planLength), '3.2']);
    assert.deepEqual((await sizeLabels('客廳')).slice(0, 2), ['平面圖讀的', '你給的']);
    assert.equal(await button('採用文字尺寸').count(), 0);
    await main.getByRole('group', {name:'要做的範圍'}).getByRole('button', {name:'只做一間'}).click();
    await main.getByRole('group', {name:'做哪一間'}).getByRole('button', {name:/客廳/}).click();
    await button('就做這一間').click();
    const drawRestoredPlan = async () => {
      await button(/^用(推薦|這些)尺寸繼續$/).click();
      await at('#result?');
      const request = generativeInput(sent.filter(body => body.phase === 'confirmed').at(-1));
      assert.deepEqual([request.rooms[0].id, ...hardAxes(request.rooms[0])], [oldPlanRoom, planLength, 3.2, undefined]);
      assert.equal(request.homeModel.source.kind, 'plan');
    };
    await drawRestoredPlan();
    // Adding a photo changes the room's source in an old record while its read plan remains linked.
    await main.getByRole('link', {name:'更新空間資料'}).click();
    await at('#gather?');
    await reopenLegacySizeDraft('客廳', {w:'6',d:'3.2',source:'photo'});
    assert.deepEqual(await dimensions('客廳'), [String(planLength), '3.2']);
    assert.deepEqual((await sizeLabels('客廳')).slice(0, 2), ['平面圖讀的', '你給的']);
    await drawRestoredPlan();

    const photoSummary = main.locator('.photo-check [data-field="size"]');
    const uploadLivingPhoto = async () => {
      await page.route(/\/api\/read-plan\/?$/, route => route.fulfill({json:{photo:{
        room:'客廳', confidence:{room:'high'}, observations:['照片中可見沙發'], largeFurniture:[],
      }, estimate:null}}), {times:1});
      if (await main.locator('.flow-other-toggle').getAttribute('aria-expanded') === 'false') await main.locator('.flow-other-toggle').click();
    await main.getByRole('group', {name:'其他方式'}).getByRole('button', {name:/^照片/}).click();
      await at('#photo-album?');
      const names = ['iso-living.jpg', 'hq-living-bare.jpg', 'hq-living-fog.jpg'];
      await main.getByLabel('選客廳的照片').setInputFiles(names.map(name => ({
        name, mimeType:'image/jpeg', buffer:readFileSync(new URL('./imagery/' + name, import.meta.url)),
      })));
      await button('開始解析').click();
      await at('#gather?');
      await photoSummary.waitFor();
    };
    // A photo explains the dimensions adopted in C. The imported walls still have their original geometry.
    await gatherFromWords('客廳長六公尺、寬五公尺');
    await sizeInput('客廳', '寬').fill('3.2');
    await sizeInput('客廳', '寬').press('Tab');
    await uploadPlanForScope();
    await main.getByRole('group', {name:'要做的範圍'}).getByRole('button', {name:'只做一間'}).click();
    await main.getByRole('group', {name:'做哪一間'}).getByRole('button', {name:/客廳/}).click();
    await button('就做這一間').click();
    await uploadLivingPhoto();
    await sizeInput('客廳', '寬').fill('3.4');
    await sizeInput('客廳', '寬').press('Tab');
    assert.match(await photoSummary.innerText(), /4 × 3\.4 ×/, '手填寬度後，照片摘要立即更新');
    await sizeInput('客廳', '寬').fill('3.2');
    await sizeInput('客廳', '寬').press('Tab');
    const checkCalibratedPhoto = async () => {
      assert.deepEqual(await dimensions('客廳'), ['4', '3.2']);
      assert.deepEqual((await sizeLabels('客廳')).slice(0, 2), ['平面圖讀的', '你給的']);
      const summary = await photoSummary.innerText();
      assert.match(summary, /長是平面圖讀的/);
      assert.match(summary, /寬是你給的/);
      assert.match(summary, /高先用暫估/);
      assert.match(summary, /4 × 3\.2 ×/);
      assert.doesNotMatch(summary, /長、寬是平面圖讀的/);
    };
    await checkCalibratedPhoto();
    await settled(page);
    await page.reload();
    await photoSummary.waitFor();
    await checkCalibratedPhoto();
    await button(/^用(推薦|這些)尺寸繼續$/).click();
    await at('#result?');
    const calibratedPhoto = generativeInput(sent.filter(body => body.phase === 'confirmed').at(-1));
    assert.deepEqual(hardAxes(calibratedPhoto.rooms[0]), [4, 3.2, undefined]);
    const livingInPlan = calibratedPhoto.homeModel.rooms.find(room => room.id === calibratedPhoto.rooms[0].id);
    assert.deepEqual(livingInPlan.polygon, original.homeModel.rooms.find(room => room.name === '客廳').polygon);

    // The same path must keep an uncalibrated read as an estimate, including alongside a hand-typed axis.
    const guessedPlan = planResponseFromAnalysis({is_floor_plan:true, geometry:null, rooms:[
      {name:'客廳', length_m:5.7, width_m:3.8, size_source:'guessed'},
    ]});
    assert.equal(guessedPlan.rooms[0].unsure, true);
    assert.equal(guessedPlan.homeModel, undefined);
    for (const typedWidth of [undefined, 3.2]) {
      await gatherFromWords('想設計客廳');
      if (typedWidth) {
        await button('其他方式').click();
        await button('手填尺寸').click();
        await sizeInput('客廳', '寬').fill(String(typedWidth));
        await sizeInput('客廳', '寬').press('Tab');
      }
      await page.route('**/api/read-plan', route => route.fulfill({json:guessedPlan}), {times:1});
      await main.getByLabel('上傳平面圖', {exact:true}).setInputFiles({
        name:'無比例尺.png', mimeType:'image/png',
        buffer:await readFile(new URL('../fast-route/test/fixtures/plan/house-a.png', import.meta.url)),
      });
      await main.locator('.flow-rooms').getByRole('button', {name:/平面圖/}).waitFor();
      await uploadLivingPhoto();
      assert.deepEqual(await dimensions('客廳'), ['5.7', String(typedWidth ?? 3.8)]);
      const [lenSource, widthSource] = (await sizeLabels('客廳')).slice(0, 2);
      assert.match(lenSource, /暫估/);
      if (typedWidth) assert.equal(widthSource, '你給的');
      else assert.match(widthSource, /暫估/);
      assert.doesNotMatch(await photoSummary.innerText(), /長(?:、寬)?是平面圖讀的/);
      await button(/^用(推薦|這些)尺寸繼續$/).click();
      await at('#result?');
      const uncalibratedPhoto = generativeInput(sent.filter(body => body.phase === 'confirmed').at(-1));
      assert.deepEqual(hardAxes(uncalibratedPhoto.rooms[0]), [undefined, typedWidth, undefined]);
      assert.deepEqual(uncalibratedPhoto.sizeHints,
        [{id:uncalibratedPhoto.rooms[0].id, w:5.7, ...(typedWidth ? {} : {d:3.8})}]);
      assert.equal(uncalibratedPhoto.homeModel, null);
    }

    // C2 can replace pending text dimensions with 小客廳, which stays an estimate in the price range.
    await gatherFromWords('客廳長四點五公尺、寬三點八公尺');
    assert.deepEqual((await sizeLabels('客廳')).slice(0, 2), [pendingSource, pendingSource]);
    await page.goto(page.url().replace('#gather?', '#size-guess?'));   // C2 (#112: no longer a C1 card)
    await at('#size-guess?');
    await main.getByRole('group', {name:'推薦尺寸'}).getByRole('button', {name:/^小客廳/}).click();
    assert.match(await main.locator('.flow-guess-preview').innerText(), /暫估 4\.5 × 3\.8 公尺/);
    await button('用這個尺寸').click();
    await at('#gather?');
    assert.deepEqual([await main.getByLabel('客廳長（公尺）').inputValue(), await main.getByLabel('客廳寬（公尺）').inputValue()], ['4.5', '3.8']);
    assert.deepEqual((await sizeLabels('客廳')).slice(0, 2), ['暫估（小客廳）', '暫估（小客廳）']);
    assert.equal(await button('採用文字尺寸').count(), 0, '即使數值相同，推薦尺寸也取代文字來源');
    await button(/^用(推薦|這些)尺寸繼續$/).click();
    await at('#result?');
    const guessAsk = sent.filter(body => body.phase === 'confirmed').at(-1);
    assert.deepEqual([guessAsk.conditions.rooms[0].w, guessAsk.conditions.rooms[0].d], [undefined, undefined], '推薦尺寸是暫估，不當成實測送出');
    assert.deepEqual(guessAsk.conditions.sizeHints, [{id:guessAsk.conditions.rooms[0].id,w:4.5,d:3.8}]);
    const guessedProject = projectOf(page);
    const planMarkup = async () => decodeURIComponent(await main.locator('.focus-scene-plan').getAttribute('src'));
    assert.match(await planMarkup(), /4\.5 公尺/);
    await button('報價與重點').click();
    await main.locator('.result-quote-sheet[open]').getByText(/尺寸是暫估的・實際以現場丈量為準/).waitFor();
    await page.keyboard.press('Escape');
    await main.getByRole('link', {name:'更新空間資料'}).click();
    await at('#gather?');
    await page.goto(page.url().replace('#gather?', '#size-guess?'));   // C2 (#112: no longer a C1 card)
    await main.getByRole('group', {name:'推薦尺寸'}).getByRole('button', {name:/^大客廳/}).click();
    await button('用這個尺寸').click();
    await at('#gather?');
    assert.equal(projectOf(page), guessedProject);
    await button(/^用(推薦|這些)尺寸繼續$/).click();
    await at('#result?');
    assert.deepEqual(sent.filter(body => body.phase === 'confirmed').at(-1).conditions.sizeHints,
      [{id:guessAsk.conditions.rooms[0].id,w:6.7,d:5.6}]);
    assert.match(await planMarkup(), /6\.7 公尺/);
    await main.getByRole('link', {name:'更新空間資料'}).click();
    await at('#gather?');
    for (const [axis, value] of [['長','5.1'],['寬','3.2']]) {
      const input = main.getByLabel('客廳' + axis + '（公尺）');
      await input.fill(value);
      await input.press('Tab');
    }
    await page.goto(page.url().replace('#gather?', '#size-guess?'));   // C2 (#112: no longer a C1 card)
    await main.getByRole('group', {name:'推薦尺寸'}).getByRole('button', {name:/^小客廳/}).click();
    await button('用這個尺寸').click();
    await at('#gather?');
    await main.getByText('這些空間已有尺寸，已保留原值。',{exact:true}).waitFor();
    assert.deepEqual([await main.getByLabel('客廳長（公尺）').inputValue(), await main.getByLabel('客廳寬（公尺）').inputValue()], ['5.1', '3.2']);
    // The three-bedroom estimate expands the default style-first project and keeps the living room's selected window.
    await page.goto(base + '?flow=classic#entry');
    await page.locator('#entry-title').waitFor();
    await button(/^還沒想法？先看幾張圖/).click();
    await at('#refine?');
    await page.goto(flowBase + new URL(page.url()).hash);
    for (let i = 0; i < 3; i++) await button('喜歡').click();
    await button('就選這個風格').click();
    await button('幫我設計成我的空間').click();
    await at('#gather?');
    await button('其他方式').click();
    await button('手填尺寸').click();
    await main.getByLabel('窗型').selectOption('落地窗');
    const conceptId = projectOf(page);
    const livingId = (await stored(page, conceptId)).draft.spaces[0].id;
    await page.goto(page.url().replace('#gather?', '#size-guess?'));   // C2 (#112: no longer a C1 card)
    const presets = main.getByRole('group', {name:'推薦尺寸'});
    assert.equal(await presets.getByRole('button', {name:/^套房/}).isEnabled(), false, '套房不能替換已有屋主選擇的客廳');
    await presets.getByRole('button', {name:/^整戶三房/}).click();
    await button('用這個尺寸').click();
    await at('#gather?');
    await main.getByText(/^整戶三房的暫估尺寸已放進 7 個空間/).waitFor();
    await settled(page);
    await page.reload();
    await main.locator('.flow-rooms').getByRole('button', {name:/^客廳/}).click();
    assert.equal(await main.getByLabel('窗型').inputValue(), '落地窗');
    const concept = (await stored(page, conceptId)).draft;
    assert.equal(concept.spaces.length, 7);
    assert.equal(concept.spaces.find(room => room.id === livingId).window, '落地窗');
    assert.equal(concept.homeModel?.source?.kind, undefined);
    await button(/^用(推薦|這些)尺寸繼續$/).click();
    await at('#result?');
    const conceptRoom = sent.filter(body => body.phase === 'confirmed').at(-1).conditions.rooms.find(room => room.id === livingId);
    assert.equal(conceptRoom.window, '落地窗');
    // #99 C4 相簿: 3–6 photos of one room, picked, previewed, removed and de-duplicated, read only when asked; cancel and
    // retry keep them; two rooms never share an album; an estimate is 照片暫估 and never replaces a typed size.
    const albumPhoto = {room:'客廳', floorMaterial:'淺色木地板', wallMaterial:'白色塗裝牆', largeFurniture:[{label:'沙發', confidence:'high'}],
      confidence:{room:'high', windowType:'medium', floorMaterial:'high', wallMaterial:'medium'}, observations:['右側有落地窗']};
    const albumAsks = [];
    let albumReply = null;
    // The endpoint may be reached with or without the trailing slash (Vercel redirects to it, keeping the POST).
    await page.route(/\/api\/read-plan\/?$/, async route => {
      const body = route.request().postDataJSON();
      if (body?.mode !== 'room-photos') return route.fallback();
      albumAsks.push(body);
      const reply = await albumReply(body);
      await route.fulfill({json:reply}).catch(() => {});
    });
    const albumFile = name => ({name, mimeType:'image/jpeg', buffer:readFileSync(new URL('./imagery/' + name, import.meta.url))});
    const shots = ['hq-dining.jpg', 'hq-dining-1.jpg', 'hq-dining-2.jpg', 'hq-dining-3.jpg', 'hq-kitchen.jpg', 'hq-kitchen-1.jpg', 'hq-kitchen-2.jpg'].map(albumFile);
    await begin('兩房一廳');
    await main.locator('[aria-label="要設計的空間"]').waitFor();
    await button('先看初稿').click();
    await at('#first-draft?');
    await button('用我家的尺寸畫').click();
    await at('#gather?');
    await button('其他方式').click();
    await button('手填尺寸').click();
    await main.locator('.flow-rooms').getByRole('button', {name:/^客廳/}).click();
    await main.getByLabel('客廳長（公尺）').fill('3.2');
    await main.getByLabel('客廳長（公尺）').press('Tab');
    if (await main.locator('.flow-other-toggle').getAttribute('aria-expanded') === 'false') await main.locator('.flow-other-toggle').click();
    await main.getByRole('group', {name:'其他方式'}).getByRole('button', {name:/^照片/}).click();
    await at('#photo-album?');
    await title('客廳的照片');
    const picker = main.getByLabel('選客廳的照片');
    const albumCount = () => main.locator('.flow-album-count').innerText();
    await picker.setInputFiles(shots.slice(0, 2));
    await main.getByText('2／6 張，再加 1 張就能開始解析').waitFor();
    assert.equal(await button('開始解析').isDisabled(), true, '少於 3 張不能開始');
    await picker.setInputFiles([shots[2], shots[0], shots[3], shots[4], shots[5], shots[6]]);
    await main.getByText('6／6 張').waitFor();
    assert.match(await main.locator('.flow-album-notice').innerText(), /重複的照片只算一張；最多 6 張，多的沒有加入/);
    assert.deepEqual(await main.locator('.flow-album-grid img').evaluateAll(list => list.map(img => img.alt)),
      ['客廳照片 1', '客廳照片 2', '客廳照片 3', '客廳照片 4', '客廳照片 5', '客廳照片 6']);
    await main.getByRole('button', {name:'移除照片 6'}).click();
    assert.equal(await albumCount(), '5／6 張');
    assert.equal(albumAsks.length, 0, '還沒按開始解析就不送出');
    // A failed read keeps the photos and offers 重試; a slow one can be cancelled.
    albumReply = async () => ({error:'busy'});
    await button('開始解析').click();
    await main.getByRole('alert').getByText(/現在太多人在用[^]*照片都還在，可以重試/).waitFor();
    let releaseAlbum;
    albumReply = () => new Promise(resolve => { releaseAlbum = () => resolve({error:'busy'}); });
    await main.getByRole('alert').getByRole('button', {name:'重試'}).click();
    await main.getByText('判讀 5 張照片').waitFor();
    await button('取消解析').click();
    await main.getByText('已取消解析，照片都還在。').waitFor();
    releaseAlbum?.();
    assert.equal(await albumCount(), '5／6 張');
    // Another room has its own, empty album; going back keeps this one.
    await link('‹ 回空間資料').click();
    await at('#gather?');
    await main.locator('.flow-rooms').getByRole('button', {name:/^主臥/}).click();
    if (await main.locator('.flow-other-toggle').getAttribute('aria-expanded') === 'false') await main.locator('.flow-other-toggle').click();
    await main.getByRole('group', {name:'其他方式'}).getByRole('button', {name:/^照片/}).click();
    await title('主臥的照片');
    assert.equal(await albumCount(), '0／6 張，再加 3 張就能開始解析');
    await page.goBack();
    await at('#gather?');
    await main.locator('.flow-rooms').getByRole('button', {name:/^客廳/}).click();
    if (await main.locator('.flow-other-toggle').getAttribute('aria-expanded') === 'false') await main.locator('.flow-other-toggle').click();
    await main.getByRole('group', {name:'其他方式'}).getByRole('button', {name:/^照片/}).click();
    assert.equal(await albumCount(), '5／6 張');
    albumReply = async () => ({photo:albumPhoto, estimate:{lengthM:3.2, widthM:5.1, basis:'參考照片中的門', sources:[1, 3]}});
    await settled(page);
    await page.evaluate(() => {
      const storePut = IDBObjectStore.prototype.put;
      const setItem = Storage.prototype.setItem;
      window.blockAlbumSave = true;
      IDBObjectStore.prototype.put = function (...args) {
        if (window.blockAlbumSave && this.name === 'projects') throw new DOMException('test disk full','QuotaExceededError');
        return storePut.apply(this,args);
      };
      Storage.prototype.setItem = function (key,value) {
        if (window.blockAlbumSave && key.startsWith('interior-design.pending.v3:')) throw new DOMException('test disk full','QuotaExceededError');
        return setItem.call(this,key,value);
      };
    });
    await button('開始解析').click();
    await at('#gather?');
    await main.getByText('客廳的 5 張照片讀好了，長寬先用照片暫估，量過的尺寸保留。').waitFor();
    const albumAsk = albumAsks.at(-1);
    assert.equal(albumAsk.photos.length, 5);
    assert.ok(albumAsk.photos.every(item => item.media === 'image/jpeg' && Buffer.from(item.data, 'base64').length <= 256000), '每張壓縮到 256000 bytes 內');
    const storageWarning = main.locator('.save-failed');
    await storageWarning.waitFor();
    const download = page.waitForEvent('download');
    await storageWarning.getByRole('button',{name:/^下載/}).click();
    const rescue = JSON.parse(await readFile(await (await download).path(),'utf8'));
    const mediaById = new Map(rescue.media.map(item => [item.id,Buffer.from(item.data,'base64')]));
    const rescueShots = rescue.draft.spaces.find(space => space.name === '客廳').photos;
    assert.equal(rescueShots.length, 5);
    assert.ok(rescueShots.every((shot,index) => mediaById.get(shot.mediaId)?.equals(shots[index].buffer)),
      '寫入草稿失敗時，救援檔內含完整原圖');
    const readsBeforeSaveRetry = albumAsks.length;
    await page.evaluate(() => { window.blockAlbumSave = false; });
    await storageWarning.getByRole('button',{name:'再存一次',exact:true}).click();
    await storageWarning.waitFor({state:'detached'});
    assert.equal(albumAsks.length,readsBeforeSaveRetry,'補存沿用同一份判讀');
    assert.deepEqual((await main.getByRole('group', {name:'客廳的尺寸'}).locator('small').allTextContents()).slice(0, 2), ['你給的', '照片暫估']);
    assert.deepEqual([await main.getByLabel('客廳長（公尺）').inputValue(), await main.getByLabel('客廳寬（公尺）').inputValue()], ['3.2', '5.1']);
    await main.getByText('照片暫估依據：參考照片中的門（照片 1、3）；不是實際丈量，可以改。').waitFor();
    const albumSaved = (await stored(page, projectOf(page))).draft.spaces.find(space => space.name === '客廳');
    assert.equal(albumSaved.photos.length, 5, '五張原圖都記在同一間');
    assert.deepEqual(albumSaved.photoSizeEstimate, {lengthM:3.2, widthM:5.1, basis:'參考照片中的門', sources:[1, 3]}, '保留 API 的估值');
    assert.deepEqual(albumSaved.photoEstimateDims, {d:'5.1'}, '只有沒手填的寬寫入暫估');
    assert.equal(new Set(albumSaved.photos.map(shot => shot.album)).size, 1);
    const albumProject = projectOf(page);
    await page.reload();
    await main.locator('.flow-rooms').getByRole('button', {name:/^客廳/}).click();
    assert.equal(await main.getByLabel('客廳寬（公尺）').inputValue(), '5.1');
    const albumReview = main.getByRole('group', {name:'這次判讀的照片'});
    const savedOriginalSizes = [];
    for (let index = 1; index <= 5; index++) {
      await albumReview.getByRole('button', {name:'照片 ' + index,exact:true}).click();
      const image = main.locator('.photo-check-photo img[src^="blob:"]');
      await image.waitFor();
      savedOriginalSizes.push(await image.evaluate(async item => (await (await fetch(item.src)).blob()).size));
    }
    assert.match(await main.locator('.photo-check [data-field="size"]').textContent(), /寬是照片暫估/);
    assert.deepEqual(savedOriginalSizes, [shots[0],shots[1],shots[2],shots[3],shots[4]].map(shot => shot.buffer.length), '重開同案仍可讀回原圖');
    // Too little to measure by: the clues stay, the sizes stay 待補.
    await main.locator('.flow-rooms').getByRole('button', {name:/^主臥/}).click();
    if (await main.locator('.flow-other-toggle').getAttribute('aria-expanded') === 'false') await main.locator('.flow-other-toggle').click();
    await main.getByRole('group', {name:'其他方式'}).getByRole('button', {name:/^照片/}).click();
    await main.getByLabel('選主臥的照片').setInputFiles(shots.slice(4, 7));
    // Mixed rooms or nothing recognisable: said plainly, with no 重試 for the same photos.
    albumReply = async () => ({error:'notplan'});
    await button('開始解析').click();
    await main.getByRole('alert').getByText(/不是同一間/).waitFor();
    assert.equal(await main.getByRole('alert').getByRole('button', {name:'重試'}).count(), 0);
    albumReply = async () => ({photo:{...albumPhoto, room:'臥室'}, estimate:null});
    await button('開始解析').click();
    await at('#gather?');
    await main.getByText('主臥的 3 張照片讀好了；尺寸看不準，先標待補，可以手填。').waitFor();
    assert.deepEqual((await main.getByRole('group', {name:'主臥的尺寸'}).locator('small').allTextContents()).slice(0, 2), ['待補', '待補']);
    assert.equal((await stored(page, projectOf(page))).draft.spaces.find(space => space.name === '主臥').photoSizeEstimate, undefined);
    await button(/^用(推薦|這些)尺寸繼續$/).click();
    await at('#result?');
    const albumDesign = sent.filter(body => body.phase === 'confirmed').at(-1).conditions;
    assert.deepEqual(albumDesign.sizeHints, [{id:albumSaved.id,d:5.1}], '相簿暫估引導平面圖');
    const designedLiving = albumDesign.rooms.find(room => room.id === albumSaved.id);
    assert.deepEqual([designedLiving.w,designedLiving.d],[3.2,undefined], '手填長度在原欄位，暫估寬只作參考');
    if (!(await main.locator('.focus-scene-plan').getAttribute('alt')).startsWith('客廳')) {
      await main.locator('.focus-rooms summary').click();
      await main.locator('.focus-rooms').getByRole('button',{name:'客廳',exact:true}).click();
    }
    const albumPlanLabel = await main.locator('.focus-scene-plan').getAttribute('alt');
    const [, planW, planD] = albumPlanLabel.match(/(\d+) × (\d+) × \d+ mm/);
    // The multi-room replay may rotate its room box. The request above checks the named axes.
    assert.deepEqual([Number(planW),Number(planD)].sort((a,b) => a - b),[3200,5100]);
    await main.getByRole('link', {name:'更新空間資料'}).click();
    await at('#gather?');
    // A re-shoot with no estimate drops the old one: its width goes back to 待補, the typed length stays.
    await main.locator('.flow-rooms').getByRole('button', {name:/^客廳/}).click();
    if (await main.locator('.flow-other-toggle').getAttribute('aria-expanded') === 'false') await main.locator('.flow-other-toggle').click();
    await main.getByRole('group', {name:'其他方式'}).getByRole('button', {name:/^照片/}).click();
    await main.getByLabel('選客廳的照片').setInputFiles(shots.slice(0, 3));
    albumReply = async () => ({photo:albumPhoto, estimate:null});
    await button('開始解析').click();
    await at('#gather?');
    assert.deepEqual((await main.getByRole('group', {name:'客廳的尺寸'}).locator('small').allTextContents()).slice(0, 2), ['你給的', '待補']);
    assert.equal((await stored(page, projectOf(page))).draft.spaces.find(space => space.name === '客廳').photoSizeEstimate, undefined, '過時的照片估值清掉');
    // The photo estimate is not a measurement: it is not sent as a size.
    await button(/^用(推薦|這些)尺寸繼續$/).click();
    await at('#result?');
    const albumConfirmed = sent.filter(body => body.phase === 'confirmed').at(-1);
    const albumRoom = albumConfirmed.conditions.rooms.find(room => room.name === '客廳');
    assert.deepEqual([albumRoom.w, albumRoom.d], [3.2, undefined], '照片暫估不當成實測送出，手填的長照送');
    assert.equal(albumConfirmed.conditions.sizeHints, undefined, '沒有把上次照片的寬度送回生成');
    // An album added to a room on a measured plan keeps that room's size, openings and original attachment.
    await main.getByRole('link', {name:'更新空間資料'}).click();
    await at('#gather?');
    await uploadPlanForScope();
    await main.getByRole('group', {name:'要做的範圍'}).getByRole('button', {name:'只做一間'}).click();
    await main.getByRole('group', {name:'做哪一間'}).getByRole('button', {name:'客廳',exact:true}).click();
    await button('就做這一間').click();
    await at('#gather?');
    const beforePlanAlbum = (await stored(page, albumProject)).draft;
    if (await main.locator('.flow-other-toggle').getAttribute('aria-expanded') === 'false') await main.locator('.flow-other-toggle').click();
    await main.getByRole('group', {name:'其他方式'}).getByRole('button', {name:/^照片/}).click();
    await main.getByLabel('選客廳的照片').setInputFiles(shots.slice(0, 3));
    albumReply = async () => ({photo:{...albumPhoto,room:'書房',windowType:'落地窗',
      confidence:{...albumPhoto.confidence,windowType:'high'}},estimate:{lengthM:5.3,widthM:6.1,basis:'參考照片中的門',sources:[1,3]}});
    await button('開始解析').click();
    await at('#gather?');
    await main.getByText('客廳的 3 張照片讀好了，量過的尺寸保留。').waitFor();
    const afterPlanAlbum = (await stored(page, albumProject)).draft;
    assert.deepEqual(afterPlanAlbum.homeModel,beforePlanAlbum.homeModel);
    const planLiving = beforePlanAlbum.spaces[0];
    const planWithAlbum = afterPlanAlbum.spaces.find(room => room.id === planLiving.id);
    for (const field of ['id','name','kind','w','d','window','file']) assert.equal(planWithAlbum[field],planLiving[field],field);
    assert.equal(planWithAlbum.source,'plan');
    assert.deepEqual(planWithAlbum.photoEstimateDims,{});
    await button(/^用(推薦|這些)尺寸繼續$/).click();
    await at('#result?');
    const albumPlanDesign = sent.filter(body => body.phase === 'confirmed').at(-1).conditions;
    assert.deepEqual(albumPlanDesign.homeModel,beforePlanAlbum.homeModel);
    assert.equal(albumPlanDesign.sizeHints,undefined);
    } finally {
      // Back to the classic flow for the steps after this one, whatever happened here.
      await page.unrouteAll({behavior:'ignoreErrors'});
      await page.goto(base + '?flow=classic#entry');
    }
  });

  await step('#98 首頁輸入與按住送出時，另一分頁存檔都不吞掉這次送出', async () => {
    const {fakeUnderstand} = await import('./fixtures/generate-fixture.mjs');
    const visit = await browser.newContext({viewport, reducedMotion:'reduce'});
    const originalIdea = '我想要自然一點';
    const correctedIdea = '原案改成一間客廳';
    const newIdea = '新案想設計一間書房';
    const ideas = [];
    try {
      await visit.route('**/api/generate-space', route => {
        const {idea} = route.request().postDataJSON();
        ideas.push(idea);
        return route.fulfill({json:fakeUnderstand(idea)});
      });
      const front = await visit.newPage(), other = await visit.newPage();
      const ideaBox = tab => tab.getByRole('textbox', {name:'想設計什麼空間？', exact:true});
      const submit = front.getByRole('button', {name:'送出', exact:true});
      await front.goto(base + '?flow=generative#entry');
      await ideaBox(front).fill(originalIdea);
      await submit.click();
      const noRoom = tab => tab.getByText('還不知道要設計哪個空間。', {exact:true}).waitFor();
      await noRoom(front);
      const id = projectOf(front);
      await other.goto(front.url());
      await noRoom(other);
      await front.bringToFront();
      await front.evaluate(() => { location.hash = '#entry'; });
      await ideaBox(front).focus();
      const header = await front.locator('.hero-header').elementHandle();
      const revision = (await stored(front, id)).rev;
      // A save while a browser is composing text must not detach the focused field before input is inserted.
      await ideaBox(other).fill('我想要再自然一點');
      await other.getByRole('button', {name:'確認需求', exact:true}).evaluate(button => button.click());
      await other.waitForFunction(({id, revision}) => window.draftStore.read(id).then(record => record?.rev > revision), {id, revision});
      await front.waitForFunction(node => !node.isConnected, header);
      await noRoom(other);
      await front.keyboard.insertText(newIdea);
      assert.equal(await ideaBox(front).inputValue(), newIdea);
      await settled(front);
      const rev = (await stored(front, id)).rev;
      await submit.hover();
      await front.mouse.down();
      try {
        // Let the second document save its edited draft while the front document still owns the real pointer press.
        await ideaBox(other).fill(correctedIdea);
        await other.getByRole('button', {name:'確認需求', exact:true}).evaluate(button => button.click());
        await other.waitForFunction(({id,rev}) => window.draftStore.read(id).then(record => record?.rev > rev), {id,rev});
        await settled(front);
      } finally { await front.mouse.up(); }
      await front.waitForURL(url => url.hash.startsWith('#heard?'), {waitUntil:'commit'});
      await front.locator('[aria-label="要設計的空間"]').waitFor();
      assert.notEqual(projectOf(front), id);
      assert.equal((await stored(front, id)).draft.idea, correctedIdea);
      assert.equal(ideas.filter(idea => idea === newIdea).length, 1);
    } finally { await visit.close(); }
  });

  await step('前段少按鈕：一句話送出 → 概要與推薦風格只有「先看初稿」→ B4；慢速時先按會接著畫、失敗重試保留、連點只送一次、返回與重整保留、舊草稿回原步驟', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    const {fakeUnderstand, fakeGenerate} = await import('./fixtures/generate-fixture.mjs');
    const sent = [];
    const control = {understandDelay:0, failUnderstand:0, generateDelay:0};
    await page.route('**/api/generate-space', async route => {
      const body = route.request().postDataJSON();
      sent.push(body);
      const wait = body.step === 'understand' ? control.understandDelay : control.generateDelay;
      if (wait) await new Promise(resolve => setTimeout(resolve, wait));
      if (body.step === 'understand' && control.failUnderstand > 0) {
        control.failUnderstand--;
        expectedServiceFailures++;
        return route.fulfill({status:503, json:{error:'unavailable'}}).catch(() => {});
      }
      return route.fulfill({json:body.step === 'understand' ? fakeUnderstand(body.idea) : fakeGenerate(body)}).catch(() => {});
    });
    await page.route('**/fast-route/lib/home3d.js', route => route.fulfill({contentType:'text/javascript', body:`
      export function mountHome3D(container) {
        container.append(Object.assign(document.createElement('p'), {textContent:'整戶 3D（測試替身）'}));
        return {setSelectedRoom() {}, dispose() {}};
      }`}));
    const at = prefix => page.waitForFunction(p => location.hash.startsWith(p), prefix, {timeout:15000});
    const count = step => sent.filter(body => body.step === step).length;
    const visiblePrimaries = () => main.locator('.button.primary:visible').allTextContents();
    const begin = async idea => {
      await page.goto(base + '?flow=generative#entry');
      await page.locator('#entry-title').waitFor();
      await prompt().fill(idea);
      await send();                                   // main action 1
      await at('#heard?');
    };
    try {
      // B2 選風格 (#112): what was understood, the six looks (the recommended one on), one main button.
      sent.length = 0;
      control.generateDelay = 600;
      await begin('我想設計兩房一廳的房子，要有在家工作的位置');
      await main.locator('[aria-label="要設計的空間"]').waitFor();
      assert.deepEqual(await visiblePrimaries(), ['先看初稿']);
      assert.equal(await main.locator('#flow-details').count(), 0);
      await title('選一個風格');
      assert.match(await main.locator('.flow-understood').innerText(), /要設計\s*整戶・主臥、次臥、客廳、廚房/);
      assert.match(await main.locator('.flow-look-status').innerText(), /^推薦：書牆收納/);
      assert.equal(await main.locator('.flow-look[aria-pressed="true"]').count(), 1);
      if (mobile) {
        const look = await main.locator('.flow-look').first().boundingBox();
        assert.ok(look && look.y < viewport.height, '手機第一屏看得到風格');
      }
      if (mobile) {
        const box = await button('先看初稿').boundingBox();
        assert.ok(box && box.y + box.height <= viewport.height, '「先看初稿」在手機第一屏');
        // QA 9850f40: 320×667 too, the whole button in the first screen.
        await page.setViewportSize({width:320, height:667});
        await page.evaluate(() => window.scrollTo(0, 0));
        const small = await button('先看初稿').boundingBox();
        assert.ok(small && small.y >= 0 && small.y + small.height <= 667, '320×667 主按鈕完整在首屏：' + JSON.stringify(small));
        await page.setViewportSize(viewport);
      }
      // Keyboard: Tab from the last look reaches 先看初稿 in the footer.
      await main.locator('.flow-look').last().focus();
      for (let i = 0; i < 3 && await page.evaluate(() => document.activeElement?.textContent) !== '先看初稿'; i++) await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement?.textContent), '先看初稿');
      // Main action 2, tapped twice in the same moment (before the page changes): one draft request.
      await page.evaluate(() => { const press = document.activeElement; press.click(); press.click(); });
      await at('#composing?');
      await main.getByText('送去設計的條件').waitFor();
      await at('#first-draft?');
      assert.deepEqual([count('understand'), count('generate')], [1, 1], '送出＋先看初稿，只問一次理解、只畫一次');
      const firstAsk = sent.find(body => body.step === 'generate');
      assert.deepEqual(firstAsk.styles, [{index:5, weight:100}], '沒點風格時照推薦風格畫');
      assert.equal((await stored(page, projectOf(page))).draft.designStylesMode, undefined, '只看沒點，不記新模式');
      assert.equal(firstAsk.idea, '我想設計兩房一廳的房子，要有在家工作的位置', '照原句畫');
      // 返回 from B5 is B2 with what was there; forward again shows the same draft without a new request.
      await page.goBack();
      await at('#heard?');
      await main.locator('.flow-look-status').waitFor();
      await page.goForward();
      await at('#first-draft?');
      await page.reload();
      await main.getByText('初稿・尺寸是暫估的').waitFor();
      assert.equal(count('generate'), 1, '返回、前進、重整都不重送');
      await button('用我家的尺寸畫').click();
      await at('#gather?');
      assert.deepEqual(await visiblePrimaries(), ['用推薦尺寸繼續'], 'B5 到 C1 一個主按鈕');
      assert.equal(await main.locator('.flow-upload-plan').count(), 1, '次要：上傳平面圖');

      // Two looks picked go into the one draft request, mixed evenly; reload keeps them. Three clicks: 送出, 選風格, 先看初稿.
      sent.length = 0;
      control.generateDelay = 0;
      await begin('我想設計一個三房兩廳');
      await main.locator('[aria-label="要設計的空間"]').waitFor();
      await main.getByRole('button', {name:/^霧灰極簡/}).click();
      assert.equal(await page.evaluate(() => document.activeElement?.dataset.look), '1', '按了風格焦點留在原處');
      await main.getByRole('button', {name:/^靜謐橡木/}).click();
      await page.reload();
      await main.locator('.flow-look-status').waitFor();
      assert.equal(await main.locator('.flow-look[aria-pressed="true"]').count(), 2);
      assert.match(await main.locator('.flow-look-status').innerText(), /霧灰極簡＋靜謐橡木，兩種自動混合/);
      await button('先看初稿').click();
      await at('#first-draft?');
      const mixed = sent.filter(body => body.step === 'generate');
      assert.equal(mixed.length, 1);
      assert.deepEqual(mixed[0].styles, [{index:1, weight:50}, {index:0, weight:50}], '混合的兩種風格平均一起送');
      assert.equal(mixed[0].conditions.household, undefined);
      assert.match(await main.locator('.flow-first-draft').innerText(), /霧灰極簡＋靜謐橡木（自動混合）/);

      // Slow reading: 先看初稿 pressed early waits and then goes on to B4 itself; pressing again sends nothing more.
      sent.length = 0;
      control.understandDelay = 1500;
      await begin('我想設計兩房一廳的房子');
      await button('先看初稿').click();
      await main.getByText('讀懂你說的就開始畫，不用再按。').waitFor();
      assert.equal(await button('先看初稿').getAttribute('aria-disabled'), 'true');
      await button('先看初稿').click({force:true});
      await at('#first-draft?');
      assert.deepEqual([count('understand'), count('generate')], [1, 1]);
      // Slow reading: a look picked while the sentence is read stays picked and keeps the keyboard where it was.
      await begin('我想設計兩房一廳的房子');
      await main.locator('.flow-look[data-look="4"]').focus();
      await page.keyboard.press('Enter');
      await main.locator('[aria-label="要設計的空間"]').waitFor();
      assert.equal(await page.evaluate(() => document.activeElement?.dataset.look), '4', '焦點不跳走');
      assert.deepEqual(await main.locator('.flow-look[aria-pressed="true"]').evaluateAll(list => list.map(node => node.dataset.look)), ['4']);
      sent.length = 0;
      await button('先看初稿').click();
      await at('#first-draft?');
      assert.deepEqual(sent.find(body => body.step === 'generate').styles, [{index:4, weight:100}]);
      // A press waiting on B2 is let go when the owner leaves: coming back later does not draw on its own.
      sent.length = 0;
      await begin('我想設計兩房一廳的房子');
      await button('先看初稿').click();
      await page.goBack();
      await page.locator('#entry-title').waitFor();
      await page.waitForTimeout(1800);
      await page.goForward();
      await at('#heard?');
      await main.locator('[aria-label="要設計的空間"]').waitFor();
      await page.waitForTimeout(300);
      assert.equal(await route(), 'heard', '回到 B2 停在原地');
      assert.equal(count('generate'), 0, '離開後不自己送出');
      assert.equal(await button('先看初稿').getAttribute('aria-disabled'), null);
      control.understandDelay = 0;
      // Back from B4 while the draft is drawing, an answer changed, 先看初稿 again: the new answers replace that request.
      sent.length = 0;
      control.generateDelay = 1500;
      await button('先看初稿').click();
      await at('#composing?');
      await page.goBack();
      await at('#heard?');
      await main.getByRole('button', {name:/^墨綠復古/}).click();
      await button('先看初稿').click();
      await at('#composing?');
      await at('#first-draft?');
      control.generateDelay = 0;
      const redrawn = sent.filter(body => body.step === 'generate');
      assert.equal(redrawn.length, 2);
      assert.deepEqual(redrawn.at(-1).styles, [{index:2, weight:100}]);
      assert.equal((await stored(page, projectOf(page))).draft.firstDraft.rooms.length > 0, true);

      // A failed reading keeps the sentence and the press; 重試 continues to B4 without another press.
      sent.length = 0;
      control.failUnderstand = 1;
      await begin('我想設計兩房一廳的房子');
      await button('先看初稿').click();
      await main.getByText('現在連不上設計服務').waitFor();
      await main.getByText('重試成功後就開始畫，不用再按。').waitFor();
      assert.match(await main.getByRole('textbox', {name:'想設計什麼空間？'}).last().inputValue(), /兩房一廳/);
      await button('重試').click();
      await at('#first-draft?');
      assert.deepEqual([count('understand'), count('generate')], [2, 1]);

      // A draft from before (read, no look chosen) opened on the old B3 page: viewing it saves nothing; it draws from there.
      sent.length = 0;
      await begin('我想設計兩房一廳的房子');
      await main.locator('[aria-label="要設計的空間"]').waitFor();
      const home = projectOf(page);
      await page.goto(base + '?flow=generative' + '#styles?project=' + home);
      await title('換風格');
      assert.equal((await stored(page, home)).draft.designStyles, undefined, '只是打開不寫入風格');
      await button('照這些畫一版').click();
      await at('#first-draft?');
      assert.equal(count('generate'), 1);
    } finally {
      await page.unrouteAll({behavior:'ignoreErrors'});
      await page.goto(base + '?flow=classic#entry');
    }
  });

  await step('#108 跨分頁：複製或帶 opener 的分頁只看不畫；讀取失敗各頁立即可重試、只重讀一次；另一頁改答案不重問；兩頁都按只畫一份、畫失敗各頁可重試且只畫一次；改了再按仍重畫', async () => {
    const {fakeUnderstand, fakeGenerate} = await import('./fixtures/generate-fixture.mjs');
    const idea = '我想設計兩房一廳的房子，要有在家工作的位置';
    const gate = () => { let open; const shut = new Promise(resolve => { open = resolve; }); return {shut, open}; };
    // One fresh browser per case: two tabs of the same home, every request answered here (context.route also reaches popups).
    const browse = async run => {
      const device = await browser.newContext({viewport, hasTouch:mobile, reducedMotion:'reduce'});
      const sent = [], tabs = [], hold = {}, fail = {}, tweak = {};
      await device.route('**/api/generate-space', async route => {
        const body = route.request().postDataJSON();
        const tab = route.request().frame().page();
        if (!tabs.includes(tab)) tabs.push(tab);
        sent.push({tab:tabs.indexOf(tab), step:body.step, phase:body.phase, look:(body.styles ?? []).map(item => item.index).join('+') || null});
        await hold[body.step]?.shut;
        if (fail[body.step] > 0) { fail[body.step]--; return route.fulfill({status:503, json:{error:'unavailable'}}).catch(() => {}); }
        const understood = body.step === 'understand' ? fakeUnderstand(body.idea) : null;
        if (understood && tweak.needs) understood.brief.needs = tweak.needs;
        return route.fulfill({json:understood ?? fakeGenerate(body)}).catch(() => {});
      });
      await device.route('**/fast-route/lib/home3d.js', route => route.fulfill({contentType:'text/javascript',
        body:'export function mountHome3D() { return {setSelectedRoom() {}, dispose() {}}; }'}));
      const open = async () => { const tab = await device.newPage(); tabs.push(tab); return tab; };
      try { await run({open, sent, hold, fail, tweak, steps:step => sent.filter(item => item.step === step).map(item => item.tab)}); }
      finally { for (const item of Object.values(hold)) item.open(); await device.close(); }
    };
    const firstDraft = tab => tab.getByRole('button', {name:'先看初稿', exact:true});
    const waitingNote = tab => tab.locator('#flow-intent-note');
    const reached = (tab, route) => tab.waitForFunction(prefix => location.hash.startsWith(prefix), '#' + route + '?', {timeout:15000});
    const routeOf = tab => new URL(tab.url()).hash.split('?')[0];
    const homeIds = tab => tab.evaluate(async () => { await window.draftStore.idle(); return (await window.draftStore.all()).map(record => record.id); });
    const begin = async tab => {
      await tab.goto(base + '?flow=generative#entry');
      await tab.getByRole('textbox', {name:'想設計什麼空間？', exact:true}).fill(idea);
      await tab.getByRole('button', {name:'送出', exact:true}).click();
      await reached(tab, 'heard');
    };
    const sameHome = async (a, b) => {
      await a.locator('#flow-heard-title').waitFor();
      await b.goto(a.url());
      await b.locator('#flow-heard-title').waitFor();
    };

    // A link opened from the waiting tab keeps its opener and starts with a copy of its session values; it never pressed:
    // it shows B2 and draws nothing. Only the first tab sends, and the home is not split.
    await browse(async ({open, hold, steps}) => {
      hold.understand = gate(); hold.generate = gate();
      const a = await open();
      await begin(a);
      await firstDraft(a).click();
      const [b] = await Promise.all([a.waitForEvent('popup'), a.evaluate(() => { window.open(location.href, '_blank'); })]);
      await b.locator('#flow-heard-title').waitFor();
      assert.equal(await firstDraft(b).getAttribute('aria-disabled'), null, '新分頁沒有承接等待');
      assert.equal(await waitingNote(b).count(), 0);
      hold.understand.open();
      await reached(a, 'composing');
      hold.generate.open();
      await reached(a, 'first-draft');
      await b.waitForTimeout(800);
      assert.deepEqual([steps('understand'), steps('generate'), routeOf(b)], [[0], [0], '#heard']);
      assert.deepEqual(await homeIds(a), [projectOf(a)], '只有一個案子');
    });

    // The reading fails with the service's answer: every tab shows why with 重試 at once (no time limit to sit out); one
    // 重試 reads again once, and the press waiting in that tab goes on to the draft.
    await browse(async ({open, hold, fail, steps}) => {
      hold.understand = gate(); fail.understand = 1;
      const a = await open(), b = await open();
      await begin(a);
      await sameHome(a, b);
      await firstDraft(b).click();
      await waitingNote(b).waitFor();
      const started = Date.now();
      hold.understand.open();
      await a.getByRole('button', {name:'重試', exact:true}).waitFor();
      await b.getByRole('button', {name:'重試', exact:true}).waitFor();
      assert.ok(Date.now() - started < 5000, '失敗立即顯示重試');
      assert.deepEqual(steps('understand'), [0], '失敗後不會自己重問');
      await b.getByRole('button', {name:'重試', exact:true}).click();
      await reached(b, 'first-draft');
      assert.deepEqual([steps('understand'), steps('generate')], [[0, 1], [1]]);
      assert.deepEqual(await homeIds(b), [projectOf(a)]);
    });

    // Another tab picks a look while the first reads: no second reading, the look is drawn.
    await browse(async ({open, hold, sent, steps}) => {
      hold.understand = gate();
      const a = await open(), b = await open();
      await begin(a);
      await firstDraft(a).click();
      await sameHome(a, b);
      await b.getByRole('button', {name:/^霧灰極簡/}).click();
      await b.evaluate(() => window.draftStore.idle());
      await b.waitForTimeout(400);
      hold.understand.open();
      await reached(a, 'first-draft');
      assert.deepEqual(steps('understand'), [0], '同一句話只問一次');
      assert.deepEqual(sent.filter(item => item.step === 'generate').map(item => [item.tab, item.look]), [[0, '1']]);
      assert.deepEqual(await homeIds(a), [projectOf(a)]);
    });

    // Both tabs press while the sentence is read: one draft, the other tab follows it to B5. Going back, picking another
    // look and pressing again draws again, in the same home.
    await browse(async ({open, hold, sent, steps}) => {
      hold.understand = gate();
      const a = await open(), b = await open();
      await begin(a);
      await sameHome(a, b);
      await firstDraft(a).click();
      await firstDraft(b).click();
      await waitingNote(a).waitFor();
      await waitingNote(b).waitFor();
      hold.understand.open();
      await reached(a, 'first-draft');
      await reached(b, 'first-draft');
      // Both tabs asked for the same draft. Either can acquire the shared job first.
      const firstSenders = steps('generate');
      assert.equal(firstSenders.length, 1, '兩頁都按，只畫一份');
      assert.equal(projectOf(a), projectOf(b), '兩頁打開同一個案子的初稿');
      assert.deepEqual(await homeIds(b), [projectOf(a)]);
      await b.goBack();
      await reached(b, 'heard');
      await b.getByRole('button', {name:/^霧灰極簡/}).click();
      await firstDraft(b).click();
      await reached(b, 'first-draft');
      assert.deepEqual(sent.filter(item => item.step === 'generate').map(item => [item.tab, item.look]), [[firstSenders[0], '5'], [1, '1']]);
      assert.deepEqual(await homeIds(b), [projectOf(a)]);
    });

    // Both pressed and the draw fails: both tabs offer 重試 at once (nothing written before it); one 重試 draws once and
    // the other tab follows that draft to B5 instead of drawing a third time.
    await browse(async ({open, hold, fail, steps}) => {
      hold.understand = gate(); fail.generate = 1;
      const a = await open(), b = await open();
      await begin(a);
      await sameHome(a, b);
      await firstDraft(a).click();
      await firstDraft(b).click();
      await waitingNote(b).waitFor();
      hold.understand.open();
      await a.getByRole('button', {name:'重試', exact:true}).waitFor();
      await b.getByRole('button', {name:'重試', exact:true}).waitFor();
      const firstSenders = steps('generate');
      assert.equal(firstSenders.length, 1, '兩頁共用一次失敗的生成');
      await b.getByRole('button', {name:'重試', exact:true}).click();
      await reached(b, 'first-draft');
      await reached(a, 'first-draft');
      assert.deepEqual(steps('generate'), [...firstSenders, 1], '按重試後只新增一筆生成');
      assert.equal(projectOf(a), projectOf(b), '重試後兩頁打開同一個案子的初稿');
      assert.deepEqual(await homeIds(a), [projectOf(a)]);
    });

    await browse(async ({open, hold, sent}) => {
      const a = await open(), b = await open();
      await begin(a);
      await firstDraft(a).click();
      await reached(a, 'first-draft');
      await a.getByRole('button', {name:'用我家的尺寸畫', exact:true}).click();
      await reached(a, 'gather');
      await a.evaluate(() => window.draftStore.idle());
      await b.goto(a.url());
      const useEstimates = tab => tab.getByRole('button', {name:/^用(推薦|這些)尺寸繼續$/});
      await useEstimates(b).waitFor();
      hold.generate = gate();
      await Promise.all([a, b].map(tab => useEstimates(tab).click()));
      await Promise.all([a, b].map(tab => reached(tab, 'composing')));
      hold.generate.open();
      await Promise.all([a, b].map(tab => reached(tab, 'result')));
      assert.equal(projectOf(a), projectOf(b), '兩頁確認同一組暫估尺寸後仍在原案');
      assert.deepEqual(await homeIds(b), [projectOf(a)]);
      await b.reload();
      await reached(b, 'result');
      assert.deepEqual(sent.filter(item => item.step === 'generate').map(item => item.phase), ['draft', 'confirmed']);
    });

    // #113 ① B2: a look held down while the reading comes back (its needs change the recommendation) is the look picked
    // and sent. The cards keep their places and nodes; only the 推薦 mark moves.
    await browse(async ({open, hold, sent, tweak}) => {
      hold.understand = gate();
      tweak.needs = ['很多收納', '在家工作'];
      const a = await open();
      await a.goto(base + '?flow=generative#entry');
      await a.getByRole('textbox', {name:'想設計什麼空間？', exact:true}).fill('我想設計一個三房兩廳，整家都要能放下珍藏的書');
      await a.getByRole('button', {name:'送出', exact:true}).click();
      await reached(a, 'heard');
      const warm = a.locator('.flow-look[data-look="3"]');
      const recommendedLook = () => a.locator('.flow-look:has(.flow-recommended)').getAttribute('data-look');
      await warm.scrollIntoViewIfNeeded();
      const pressedAt = await warm.boundingBox();
      const recommendedBefore = await recommendedLook();
      await a.mouse.move(pressedAt.x + pressedAt.width / 2, pressedAt.y + pressedAt.height / 2);
      await a.mouse.down();
      hold.understand.open();
      await a.locator('[aria-label="要設計的空間"]').waitFor();
      assert.notEqual(await recommendedLook(), recommendedBefore, '讀懂後推薦標記照常更新');
      const heldAt = await warm.boundingBox();
      assert.ok(Math.abs(heldAt.y - pressedAt.y) < 1 && Math.abs(heldAt.x - pressedAt.x) < 1, '按住的風格卡不移位：' + JSON.stringify([pressedAt, heldAt]));
      await a.mouse.up();
      assert.deepEqual(await a.locator('.flow-look[aria-pressed="true"]').evaluateAll(list => list.map(node => node.dataset.look)), ['3'], '放開選到按住的暖光木質');
      await firstDraft(a).click();
      await reached(a, 'first-draft');
      assert.deepEqual(sent.filter(item => item.step === 'generate').map(item => item.look), ['3'], '送出按住的風格');
    });

    // #113 ② C1: two tabs of the same home hold the main button; the first releases and sends. The sizes the second tab
    // receives meanwhile wait for its release (the button stays under the finger), which joins that request: one
    // confirmed request, both tabs at 成果. On mobile, a touch that starts just after the sync lands on the same
    // action as well. Expanding the form must not move the controls between the two taps.
    for (const holdSecond of mobile ? [true, false] : [true]) await browse(async ({open, hold, sent}) => {
      const a = await open(), b = await open();
      await begin(a);
      await firstDraft(a).click();
      await reached(a, 'first-draft');
      await a.getByRole('button', {name:'用我家的尺寸畫', exact:true}).click();
      await reached(a, 'gather');
      await a.evaluate(() => window.draftStore.idle());
      await b.goto(a.url());
      const useEstimates = tab => tab.getByRole('button', {name:/^用(推薦|這些)尺寸繼續$/});
      await useEstimates(b).waitFor();
      hold.generate = gate();
      const pressPoint = async tab => {
        const control = useEstimates(tab);
        await control.scrollIntoViewIfNeeded();
        const box = await control.boundingBox();
        return [box.x + box.width / 2, box.y + box.height / 2];
      };
      const secondPoint = await pressPoint(b);
      await a.mouse.move(...await pressPoint(a));
      await a.mouse.down();
      if (holdSecond) {
        await b.mouse.move(...secondPoint);
        await b.mouse.down();
      }
      await a.mouse.up();
      await reached(a, 'composing');
      for (let i = 0; i < 60 && !sent.some(item => item.phase === 'confirmed'); i++) await b.waitForTimeout(50);
      if (holdSecond) {
        await b.waitForTimeout(400);   // the other tab's save reaches this one while it is still held
        await b.mouse.up();
      } else {
        await b.getByRole('button', {name:'用這些尺寸繼續', exact:true}).waitFor();
        await b.touchscreen.tap(...secondPoint);
      }
      await reached(b, 'composing');
      hold.generate.open();
      await Promise.all([a, b].map(tab => reached(tab, 'result')));
      assert.deepEqual(sent.filter(item => item.step === 'generate').map(item => item.phase), ['draft', 'confirmed'], '一案一筆確認');
      assert.deepEqual(await homeIds(b), [projectOf(a)]);
    });
  });

  await step('S3 驗收：常見尺寸、手填尺寸、單間平面圖直通 3D、整戶平面圖仍核對、免費不能拖、訂閱進方案', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    await say('客廳要安靜，白色和木頭');
    await toSpacePage();
    await title('客廳有多大？');
    await main.getByText('常見尺寸，可以改', {exact:true}).waitFor();
    // Nothing typed: 「不知道，先用常見尺寸」 goes straight on to the 3D.
    await button(mobile ? '先用常見尺寸' : '不知道，先用常見尺寸').click();
    await title(/^客廳・/, 12000);
    await page.goBack();
    await title('客廳有多大？');
    // The sizes are typed into the fields; there is no voice entry on this page.
    assert.equal(await button('說尺寸').count(), 0);
    await main.getByLabel('長（公尺）').fill('5.6');
    await main.getByLabel('寬（公尺）').fill('4.7');
    await snap('s3-sizes');
    await drawPlan();
    await title(/^客廳・/, 12000);
    assert.equal(await link('看整戶 3D').count(), 0);
    await viewMode('平面').click();
    const drawing = main.locator('.focus-scene-plan');
    const markup = decodeURIComponent(await drawing.getAttribute('src'));
    for (const label of ['5.6 公尺', '4.7 公尺', '門（示意）', '沙發']) assert.ok(markup.includes(label), '平面圖須標示 ' + label);
    // Free: the plan is a picture. There is nothing to grab, and dragging on it changes nothing.
    assert.equal(await main.locator('[data-piece], [draggable=true]').count(), 0);
    const box = await drawing.boundingBox();
    await drag(box.x + box.width / 2, box.y + box.height / 2, 60, 30);
    assert.equal(decodeURIComponent(await drawing.getAttribute('src')), markup, '免費狀態下拖不動家具');
    assert.equal(await route(), 'result');
    // 解鎖完整設計 → 看方案 opens the plans (C1), and back comes back here.
    await snap('s3-plan');
    await subscribe();
    assert.equal(await route(), 'pricing');
    await page.goBack();
    await page.goBack();
    await title(/^客廳・/, 12000);

    // A plan with one room is the room being asked about: straight to its 3D, under the name the user gave.
    const image = {name:'書房平面圖.jpg', mimeType:'image/jpeg', buffer:await readFile(new URL('./imagery/iso-living.jpg', import.meta.url))};
    await say('想設計書房');
    await toSpacePage();
    await title('書房有多大？');
    await page.route('**/api/read-plan', async route => {
      assert.equal(route.request().postDataJSON().media, 'image/jpeg');
      await route.fulfill({json:{rooms:[{name:'工作室',len:'3.9',wid:'3.1'}]}});
    }, {times:1});
    await planFile().setInputFiles(image);
    await title(/^書房・/, 12000);
    assert.equal(await route(), 'result');
    await viewMode('平面').click();
    await main.getByRole('img', {name:/^書房平面配置・3900 × 3100/}).waitFor();
    assert.equal(await link('看整戶 3D').count(), 0);
    await page.goBack();
    await title('書房有多大？');
    assert.equal(await main.locator('.space-source[data-selected="true"] strong').textContent(), '平面圖');
    assert.equal(await main.getByRole('group', {name:'本案空間'}).count(), 0, '單間平面圖不會多出房間');

    // A plan with several rooms is the whole home (B5′): the rooms that were read, and their floor area.
    await page.route('**/api/read-plan', route => route.fulfill({json:{rooms:[
      {name:'客廳',len:'5.6',wid:'5.3'}, {name:'餐廳',len:'3.9',wid:'3.8'}, {name:'廚房',len:'3.3',wid:'3'}, {name:'客衛',len:'2.4',wid:'2.1'},
      {name:'主臥',len:'4.6',wid:'4'}, {name:'主衛',len:'2.4',wid:'2.1'}, {name:'次臥 1',len:'3.6',wid:'3.2'}, {name:'次臥 2',len:'3.8',wid:'3.5'}]}}), {times:1});
    await planFile().setInputFiles(image);
    await title('整戶的平面配置');
    await main.getByText(mobile ? '照你的平面圖，8 間、約 32.6 坪' : /^讀到 8 間、室內約 32\.6 坪。每一間都照你的尺寸擺好了。$/).waitFor();
    const tiles = main.getByRole('list', {name:'整戶各空間的平面配置'});
    assert.deepEqual(await tiles.locator('strong').allTextContents(), ['客廳', '餐廳', '廚房', '客衛', '主臥', '主衛', '次臥 1', '次臥 2']);
    assert.equal(await tiles.getByRole('img').count(), 8);
    assert.match((await main.locator('a.plan-upgrade').innerText()).replace(/\s+/g, ' '), /^想改隔間、換擺法？ (格局)?精修在訂閱後打開 訂閱$/);
    assert.doesNotMatch(await main.innerText(), /false|undefined/);
    assert.equal(await link('修改尺寸').count(), 1, '整戶平面也能回去改尺寸');
    await snap('s3-whole');
    await link('看整戶 3D').click();
    await title('客廳・靜謐橡木', 12000);
    await main.locator('.focus-scene-stage[data-ready] canvas').waitFor({timeout:30000});
  });

  await step('G3 驗收：免費流程不出現登入，重新整理後作品還在', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    const noSignIn = async where => assert.doesNotMatch(await main.innerText(), /登入|註冊|用 LINE 繼續|用 Google 繼續/, where + '不出現登入');
    await page.goto(base);
    await page.locator('#entry-title').waitFor();
    await noSignIn('入口');
    await prompt().fill('客廳要安靜，白色和木頭');
    await send();
    await toSizes();
    await noSignIn('修改空間面板');
    await drawPlan();
    await title(/^客廳・/, 12000);
    await noSignIn('平面配置');
    // A reload keeps the work: same project, same room, same page. (Reloaded here, not in 3D: three.js logs an error
    // for every texture that is still loading when the page goes away.)
    const address = page.url();
    await page.reload();
    await title('客廳・靜謐橡木', 12000);
    assert.equal(page.url(), address);
    await main.locator('.focus-scene-stage[data-ready] canvas').waitFor({timeout:30000});
    await noSignIn('3D 成品');
    await main.locator('.focus-result-info > summary').click();
    // S4: the free estimate opens as a sheet over the 3D page.
    await button('看報價明細').click();
    await main.locator('.result-quote-sheet[open]').getByRole('heading', {name:'報價明細', exact:true}).waitFor();
    await noSignIn('報價明細');
    await main.locator('.result-quote-sheet').getByRole('button', {name:'‹ 回 3D', exact:true}).click();
    await page.waitForLoadState('networkidle');   // leave 3D only after its models have loaded
    await page.goto(base);
    await page.locator('#entry-title').waitFor();

    // 「我的家」 says what is kept on this device and for how long. The time, the sign-in and the expiry are the draft
    // store's; this page only asks it. A fresh browser, so only this home is counted.
    const device = await browser.newContext({viewport, hasTouch:mobile, reducedMotion:'reduce'});
    const tab = await device.newPage(), home = tab.locator('main'), DAY = 86400000;
    const note = home.locator('.device-note');
    const homes = async () => {
      await tab.goto(base + '#homes');
      await tab.reload();
      await home.getByRole('heading', {level:1, name:'我的家'}).waitFor();
      await settled(tab);
    };
    await tab.goto(base);
    await home.getByRole('textbox', {name:'想設計什麼空間？', exact:true}).fill('這台裝置上的客廳');
    await home.getByRole('button', {name:'送出', exact:true}).click();
    await home.getByRole('heading', {level:1, name:/有多大？$|套進你的空間$|・/}).waitFor({timeout:12000});
    const id = projectOf(tab), homeAddress = tab.url();
    await homes();
    assert.equal(await note.textContent(), '還沒登入：你做的家存在這台裝置 7 天。還剩 7 天。');
    assert.equal(await home.locator('.recent-homes a[href*="project=' + id + '"]').count() > 0, true);
    // Six days after its last activity it is still listed, with one day left.
    const saved = await stored(tab, id);
    await rawStore(tab, {put:{...saved, activeAt:Date.now() - 6 * DAY}});
    await homes();
    assert.equal(await note.textContent(), '還沒登入：你做的家存在這台裝置 7 天。還剩 1 天。');
    assert.equal(await home.locator('.recent-homes a[href*="project=' + id + '"]').count() > 0, true, '六天還在');
    // Two minutes short of seven days it is still listed; a second home that is one second past seven days is gone from
    // the list and from its address. (The exact millisecond is checked on a fixed clock in draft-store.test.mjs.)
    await rawStore(tab, {put:{...saved, activeAt:Date.now() - 7 * DAY + 120000}});
    await rawStore(tab, {put:{...saved, id:'demo-s6-old', name:'剛滿七天的家', activeAt:Date.now() - 7 * DAY - 1000}});
    await homes();
    assert.equal(await home.locator('.recent-homes a[href*="project=' + id + '"]').count() > 0, true, '差兩分鐘滿七天還在');
    assert.equal(await home.locator('a[href*="project=demo-s6-old"]').count(), 0, '沒登入、剛滿七天的不在清單');
    assert.equal(await note.textContent(), '還沒登入：你做的家存在這台裝置 7 天。還剩 1 天。');
    await tab.goto(base + '#impression?project=demo-s6-old');
    await tab.locator('.draft-recovery').waitFor();
    // Signing in (the demos of 存下來／升級／交給團隊 set draft.signedIn) claims the home: it no longer expires and the note goes.
    await rawStore(tab, {put:{...saved, activeAt:Date.now() - 6 * DAY, draft:{...saved.draft, signedIn:true}}});
    await tab.goto(base + '#homes');
    await tab.reload();
    await tab.goto(homeAddress);
    await home.getByRole('heading', {level:1, name:/有多大？$|套進你的空間$|・/}).waitFor({timeout:12000});
    assert.equal((await stored(tab, id)).claimed, true, '登入後這個家被認領');
    await rawStore(tab, {put:{...await stored(tab, id), activeAt:Date.now() - 8 * DAY}});
    await homes();
    assert.equal(await home.locator('.recent-homes a[href*="project=' + id + '"]').count() > 0, true, '登入過的八天後還在');
    assert.equal(await note.count(), 0, '都登入了就不提期限');

    // Two tabs. An idle tab keeps a home open while it expires in the other tab: redrawing the idle tab does not bring
    // it back, and a real change made there afterwards is not lost.
    const idle = await device.newPage(), idleMain = idle.locator('main');
    await idle.goto(base);
    await idleMain.getByRole('textbox', {name:'想設計什麼空間？', exact:true}).fill('閒置分頁開著的書房');
    await idleMain.getByRole('button', {name:'送出', exact:true}).click();
    await idleMain.getByRole('heading', {level:1, name:/有多大？$|套進你的空間$|・/}).waitFor({timeout:12000});
    const idleId = projectOf(idle);
    assert.equal((await stored(idle, idleId)).claimed, true, '登入之後在這台裝置新建的家也算已登入');
    // The same two tabs without a sign-in: a second device.
    const other = await browser.newContext({viewport, hasTouch:mobile, reducedMotion:'reduce'});
    const first = await other.newPage(), second = await other.newPage(), firstMain = first.locator('main'), secondMain = second.locator('main');
    await first.goto(base);
    await firstMain.getByRole('textbox', {name:'想設計什麼空間？', exact:true}).fill('閒置分頁開著的書房');
    await firstMain.getByRole('button', {name:'送出', exact:true}).click();
    await firstMain.getByRole('heading', {level:1, name:/有多大？$|套進你的空間$|・/}).waitFor({timeout:12000});
    const stale = projectOf(first);
    // #80: the sentence goes straight to the 3D; this tab is left idle on the conditions page.
    await first.goto(base + '#space?project=' + stale);
    await firstMain.getByLabel('長（公尺）').waitFor();
    await rawStore(first, {put:{...await stored(first, stale), activeAt:Date.now() - 7 * DAY - 1000}});
    const listed = async () => {
      await second.goto(base + '#homes');
      await second.reload();
      await secondMain.getByRole('heading', {level:1, name:'我的家'}).waitFor();
      await settled(second);
      return secondMain.locator('.recent-homes a[href*="project=' + stale + '"]').count();
    };
    assert.equal(await listed(), 0, '另一個分頁看不到過期的家');
    await first.evaluate(() => dispatchEvent(new HashChangeEvent('hashchange')));   // the idle tab redraws
    await settled(first);
    assert.equal(await listed(), 0, '閒置分頁重畫不會讓過期的家回來');
    // A real change in the tab that still shows it: what the user typed is stored and can be found.
    await firstMain.getByLabel('長（公尺）').fill('5.73');
    await firstMain.getByRole('button', {name:'幫我設計成我的空間'}).click();
    await firstMain.getByRole('heading', {level:1, name:/^書房・/}).waitFor({timeout:12000});
    await settled(first);
    assert.ok((await storedAll(second)).some(record => record.draft?.spaces?.some(space => Number(space.w) === 5.73)), '過期後的新尺寸有存下來，可以取回');
    await other.close();
    await device.close();
  });

  await step('全站按鈕與元件規格、免費與加值說明', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    const INK = 'rgb(31, 29, 26)', WHITE = 'rgb(255, 255, 255)', LINEN = 'rgb(238, 234, 227)', FAINT = 'rgba(31, 29, 26, 0.4)';
    // Tech Lead D2: the same scope list as the white-capsule rule in oak.css.
    const CAPSULE_SELECTED_SCOPE = ':is(.work-panel:is([data-panel="compliance"],[data-panel="feng"]) .segmented, .plan-picker > .pricing-header > .segmented)';
    // Visual spec A3 on every page: ink primary, linen secondary, ink selection, weight 600; text, backgrounds and
    // borders only in the seven colours; corners only 24, 16 or 12; headings 600 and body text 400; three kinds of tag;
    // no browser-native file control in sight, and a footer's actions on one line at one height.
    const spec = async where => {
      await page.mouse.move(0, 0);
      const found = await main.evaluate((root, scope) => {
        const shown = node => { const box = node.getBoundingClientRect(); return box.width > 0 && box.height > 0; };
        const look = node => { const style = getComputedStyle(node), box = node.getBoundingClientRect(); return {
          text:(node.getAttribute('aria-label') || node.textContent).trim().slice(0, 16), bg:style.backgroundColor, color:style.color,
          border:style.borderTopColor, radius:style.borderTopLeftRadius, weight:style.fontWeight, height:Math.round(box.height), top:Math.round(box.top),
          disabled:node.disabled === true || node.getAttribute('aria-disabled') === 'true'}; };
        // Photos, 3D, drawings and material or look swatches show the product, not the interface.
        const content = 'svg, canvas, img, picture, video, .plan, .cad-frame, .cad-sheet, .impression-palette, .swatch, .swatch-btn, .style-swatch, i';
        const seven = ['31, 29, 26', '201, 167, 124', '168, 72, 47', '111, 127, 104', '238, 234, 227', '246, 244, 239', '255, 255, 255'];
        const offPalette = value => { const match = /rgba?\((\d+, \d+, \d+)(?:, ([\d.]+))?\)/.exec(value); return Boolean(match) && match[2] !== '0' && !seven.includes(match[1]); };
        const off = new Set();
        // Text against the solid colour behind it (the backgrounds of its ancestors, composited). Two palette colours
        // can still be the same colour: a heading in ink on the ink sidebar is on the spec and cannot be read.
        const parts = value => { const found = (value.match(/[\d.]+/g) ?? []).map(Number); return {rgb:found.slice(0, 3), alpha:found.length > 3 ? found[3] : 1}; };
        const over = (top, alpha, under) => top.map((part, at) => part * alpha + under[at] * (1 - alpha));
        const luminance = rgb => { const [r, g, b] = rgb.map(part => { part /= 255; return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const contrast = node => {
          const layers = [];
          for (let up = node; up; up = up.parentElement) {
            const style = getComputedStyle(up);
            if (style.backgroundImage !== 'none' || Number(style.opacity) < 1) return null;   // a picture or a fade: not a solid colour
            const background = parts(style.backgroundColor);
            if (background.alpha > 0) { layers.push(background); if (background.alpha >= 1) break; }
          }
          if (!layers.length || layers.at(-1).alpha < 1) layers.push({rgb:[255, 255, 255], alpha:1});
          let behind = layers.at(-1).rgb;
          for (const layer of layers.slice(0, -1).reverse()) behind = over(layer.rgb, layer.alpha, behind);
          const ink = parts(getComputedStyle(node).color), a = luminance(over(ink.rgb, ink.alpha, behind)), b = luminance(behind);
          return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        };
        for (const node of root.querySelectorAll('*')) {
          if (!shown(node) || node.closest(content)) continue;
          const style = getComputedStyle(node), name = node.tagName.toLowerCase() + '.' + String(node.className).split(' ')[0];
          const text = [...node.childNodes].some(child => child.nodeType === 3 && child.textContent.trim());
          if (text && offPalette(style.color)) off.add('文字顏色 ' + style.color + ' ' + name);
          // The 3D page's controls float over the scene, whose colour is not known here.
          if (text && style.visibility !== 'hidden' && !node.closest('.focused-result')) {
            const ratio = contrast(node);
            if (ratio !== null && ratio < 1.5) off.add('文字和底色幾乎同色（對比 ' + ratio.toFixed(2) + '）' + name);
          }
          // G2: the 3D overlays' shadow is 0 6px 24px black at 14%.
          if (node.closest('.focused-result') && /0px 6px 24px 0px/.test(style.boxShadow) && !style.boxShadow.startsWith('rgba(0, 0, 0, 0.14) 0px 6px 24px 0px'))
            off.add('G2 膠囊陰影 ' + style.boxShadow + ' ' + name);
          if (offPalette(style.backgroundColor)) off.add('背景 ' + style.backgroundColor + ' ' + name);
          if (parseFloat(style.borderTopWidth) > 0 && offPalette(style.borderTopColor)) off.add('邊框 ' + style.borderTopColor + ' ' + name);
          // The full-screen 3D overlays are capsules sized by table G2 of the spec.
          if (!node.closest('.focused-result') && !['0px', '12px', '16px', '24px'].includes(style.borderTopLeftRadius)) off.add('圓角 ' + style.borderTopLeftRadius + ' ' + name);
          if (text && !['400', '600'].includes(style.fontWeight)) off.add('字重 ' + style.fontWeight + ' ' + name);
          if (/^h[1-3]$/.test(node.tagName.toLowerCase()) && style.fontWeight !== '600') off.add('標題字重 ' + style.fontWeight + ' ' + name);
          if (node.tagName === 'P' && text && style.fontWeight !== '400' && !node.closest('button, a, label, summary')) off.add('內文字重 ' + style.fontWeight + ' ' + name);
        }
        const tags = [...root.querySelectorAll('.pill, .badge')].filter(shown).map(node => getComputedStyle(node).backgroundColor);
        const compact = '.idea-composer, .reference-votes, .edit-form, .room-edit-tools, .space-custom, .focused-space-actions, .space-tabs, .focused-result .focus-header-action';
        const actions = [...root.querySelectorAll('.primary, .premium-action, .secondary, .start-upload')].filter(shown);
        return {
          // The style wall's 下一步 is a black pill, as on IKEA's pages (user 12/09): radius 24 instead of 16.
          primary:actions.filter(node => node.matches('.primary, .premium-action, .start-upload') && !node.closest(compact))
            .map(node => ({...look(node), pill:Boolean(node.closest('.category-styles-footer'))})),
          secondary:actions.filter(node => node.matches('.secondary:not([aria-pressed="true"])') && !node.closest(compact)).map(look),
          selected:[...root.querySelectorAll(':is(.seg-btn, .pill-btn, .space-chip, .space-tabs button, .view-modes button, .focus-modes button)[aria-pressed="true"]')].filter(shown)
            // Tech Lead D2: the filters in CAPSULE_SELECTED_SCOPE are a white capsule; everything else stays ink.
            .map(node => ({...look(node), capsule:Boolean(node.closest(scope))})),
          // D2 nit: the others in a capsule track are transparent at 400, so the choice is not carried by the background alone.
          capsuleOff:[...root.querySelectorAll(scope + ' .seg-btn:not([aria-pressed="true"])')].filter(shown).map(look),
          nativeFiles:[...root.querySelectorAll('input[type=file]')].filter(node => shown(node) && getComputedStyle(node).opacity !== '0').length,
          off:[...off], tags,
          footers:[...root.querySelectorAll('.panel-footer, .focus-flow-footer, .unlock-actions')].filter(shown).map(footer =>
            [...footer.querySelectorAll(':scope > .button, :scope > button, :scope > .unlock-actions > .button')].filter(shown).map(look)),
        };
      }, CAPSULE_SELECTED_SCOPE);
      for (const item of found.primary) {
        const radius = item.pill ? '24px' : '16px';
        const want = item.disabled ? [LINEN, FAINT, radius, '600'] : [INK, WHITE, radius, '600'];
        assert.deepEqual([item.bg, item.color, item.radius, item.weight], want, where + ' 主要動作「' + item.text + '」');
        assert.ok(item.height >= 52, where + ' 主要動作「' + item.text + '」高度 ' + item.height);
      }
      for (const item of found.secondary) {
        const want = item.disabled ? [LINEN, FAINT, '16px', '600'] : [LINEN, INK, '16px', '600'];
        assert.deepEqual([item.bg, item.color, item.radius, item.weight], want, where + ' 次要動作「' + item.text + '」');
        assert.ok(item.height >= 52, where + ' 次要動作「' + item.text + '」高度 ' + item.height);
      }
      for (const item of found.selected.filter(item => item.capsule)) assert.deepEqual([item.bg, item.color, item.weight], [WHITE, INK, '600'], where + ' 選取中的「' + item.text + '」（白膠囊）');
      for (const item of found.capsuleOff) assert.deepEqual([item.bg, item.color, item.weight], ['rgba(0, 0, 0, 0)', INK, '400'], where + ' 沒選的「' + item.text + '」（白膠囊軌道）');
      for (const item of found.selected.filter(item => !item.capsule)) assert.deepEqual([item.bg, item.color], [INK, WHITE], where + ' 選取中的「' + item.text + '」');
      assert.equal(found.nativeFiles, 0, where + ' 不應露出瀏覽器原生選檔鈕');
      assert.deepEqual(found.off, [], where + ' 有不在視覺規格內的值');
      const tagLooks = ['rgb(111, 127, 104)', 'rgb(168, 72, 47)', LINEN];
      for (const tag of found.tags) assert.ok(tagLooks.includes(tag), where + ' 標籤底色 ' + tag + ' 不是免費、付費、待補三種之一');
      for (const row of found.footers) {
        const tops = new Set(row.map(item => item.top));
        if (row.length > 1 && tops.size === 1) assert.equal(new Set(row.map(item => item.height)).size, 1, where + ' 頁腳按鈕須同高');
      }
      return found;
    };
    await page.goto(base);
    await page.locator('#entry-title').waitFor();
    await button(/^還沒想法？先看幾張圖/).click();
    await title('挑選室內風格');
    await button('喜歡').click();
    await spec('先看幾張圖');
    for (let n = 0; n < 2; n++) await button('略過').click();
    await button('就選這個風格').click();
    await title('靜謐橡木');
    await spec('風格結果卡');
    await page.goto(base);
    await page.locator('#entry-title').waitFor();
    await prompt().fill('客廳要安靜');
    await spec('首頁');
    await button('送出').click();
    await toSpacePage();
    await title('客廳有多大？');
    await spec('空間條件');
    await main.getByLabel('長（公尺）', {exact:true}).fill('6.4');
    await drawPlan();
    await title('客廳・靜謐橡木', 12000);
    await main.locator('.focus-scene-stage[data-ready] canvas').waitFor({timeout:30000});
    await spec('成品');
    // G2: each capsule of the 3D page, by name, is on screen and has exactly the shadow of the table.
    const G2_SHADOW = 'rgba(0, 0, 0, 0.14) 0px 6px 24px 0px';
    const G2_CAPSULES = ['.focus-view-controls', '.focus-time', '.focus-zoom', '.focus-result-info > summary'];
    // :visible is the selector this Playwright (1.49) understands; it leaves out display:none and visibility:hidden.
    const onScreen = name => page.locator('.focused-result ' + name + ':visible').first();
    const offG2 = async () => {
      const wrong = [];
      for (const name of G2_CAPSULES) {
        if (!(await onScreen(name).count())) { wrong.push(name + ' 沒有顯示'); continue; }
        const shadow = await onScreen(name).evaluate(node => getComputedStyle(node).boxShadow);
        if (shadow !== G2_SHADOW) wrong.push(name + ' ' + shadow);
      }
      return wrong;
    };
    assert.deepEqual(await offG2(), [], '成品 的膠囊陰影須是 G2 的 ' + G2_SHADOW);
    // The check has to refuse a capsule that lost its shadow, or has one of another size: try both on the time capsule.
    for (const [value, seen] of [['none', 'none'], ['0 6px 12px rgba(0,0,0,.14)', 'rgba(0, 0, 0, 0.14) 0px 6px 12px 0px']]) {
      await onScreen('.focus-time').evaluate((node, shadow) => { node.style.boxShadow = shadow; }, value);
      assert.deepEqual(await offG2(), ['.focus-time ' + seen], '陰影是 ' + value + ' 時要被擋下');
    }
    await onScreen('.focus-time').evaluate(node => { node.style.boxShadow = ''; });
    assert.deepEqual(await offG2(), []);
    // A capsule that is not on screen is missing, even when its shadow is right: hide the time capsule both ways.
    const timeCapsule = page.locator('.focused-result .focus-time').first();
    for (const [property, value] of [['display', 'none'], ['visibility', 'hidden']]) {
      await timeCapsule.evaluate((node, [property, value]) => { node.style[property] = value; }, [property, value]);
      assert.equal(await timeCapsule.evaluate(node => getComputedStyle(node).boxShadow), G2_SHADOW, '隱藏時陰影值仍然正確');
      assert.deepEqual(await offG2(), ['.focus-time 沒有顯示'], property + ':' + value + ' 的時間膠囊要算缺件');
      await timeCapsule.evaluate((node, property) => { node.style[property] = ''; }, property);
    }
    assert.deepEqual(await offG2(), []);
    await main.locator('.focus-header-action').getByRole('button', {name:'存下來'}).waitFor();
    await main.getByText('免費・初步報價').waitFor();
    await link('解鎖完整設計').first().click();
    await title('喜歡的話，把它變成你的');
    await main.getByText('免費就有：').waitFor();
    await main.getByText('進階另外開啟：').waitFor();
    const unlockSpec = await spec('解鎖說明');
    assert.deepEqual([...new Set(unlockSpec.footers.flat().map(item => item.text))], ['先不要', '看方案']);
    await link('看方案').click();
    await title('選一個方案');
    await spec('方案');
    // Each card keeps its button on the same row, with the trial note right under it.
    if (!mobile) {
      const tops = await main.locator('.pricing-card > button').evaluateAll(nodes => nodes.map(node => Math.round(node.getBoundingClientRect().top)));
      assert.equal(new Set(tops).size, 1, '三張方案卡的按鈕須同一列：' + tops);
    }
    if (mobile) {
      const tiers = main.getByRole('group', {name:'查看方案'}).getByRole('button', {pressed:true});
      assert.deepEqual(await tiers.allTextContents(), ['進階']);
      assert.equal(await tiers.evaluate(node => getComputedStyle(node).backgroundColor), INK, '選取中的方案分頁須是黑色');
    }
    const featured = main.locator('.pricing-card.featured');
    assert.equal(await featured.locator('button + small').textContent(), '免費試玩，不建立訂閱');
    await openPaid({closeLayer:false});
    const opened = page.locator('.opened-layer');
    assert.deepEqual(await opened.locator('.primary').allTextContents(), ['開始編輯'], '「已打開」只有一個主要動作');
    assert.equal(await opened.locator('a').count(), 0);
    await opened.getByRole('button', {name:'開始編輯', exact:true}).click();
    await title('編輯客廳');
    await spec('編輯');
    assert.equal(await main.locator('.edit-advanced').evaluate(node => node.open), false);
    assert.equal(await main.getByRole('tablist', {name:'編輯面板'}).count(), 0);
    await openTools();
    for (const target of ['compliance','feng','drawings']) {
      assert.equal(await main.locator('a[href^="#' + target + '?"]').count(), 1);
    }
    await link('詳細風水規劃').click();
    await title('逐項檢查與建議');
    await spec('風水');
    await link('回編輯').click();
    await link('改好了，出施工平面圖').click();
    await title('客廳示意施工圖');
    await spec('施工圖');
    await link('交給團隊做出來').click();
    const handover = await spec('交接');
    const send = handover.primary.find(item => item.text === '建立本機交接預覽');
    assert.ok(send?.disabled, '未選團隊時送出是停用樣式');
    // Sample homes say what they are.
    await page.goto(base + '#browse');
    await title(/逛範例，找喜歡的風格/);
    assert.equal(await main.locator('.browse-card .sample-tag').count(), 5);
    await main.locator('.browse-card').first().click();
    await main.getByText('固定的八個空間，不是你的專案。').waitFor();
    await link('用我的空間開始').waitFor();
    await spec('範例成品');
    // 「我的家」 (G3, 12/05): a white menu on paper, the current place in ink with white text.
    await page.goto(base + '#homes');
    await title('我的家');
    await spec('我的家');
    if (!mobile) {
      assert.equal(await page.locator('a.dash-nav-item:not([aria-current])').first().evaluate(node => getComputedStyle(node).color), INK, '白色選單上的項目是墨色');
      assert.deepEqual(await page.locator('a.dash-nav-item[aria-current]').evaluate(node => [getComputedStyle(node).color, getComputedStyle(node).backgroundColor]), [WHITE, INK]);
    }
  });

  await step('範例讀圖更換附件保留原房間手改', async () => {
    await page.goto(base + '#read?project=floorplan');
    await title('確認範例空間條件');
    await main.getByRole('button',{name:/^客廳 \d/}).click();
    const details = main.locator('details.cost-details').first();
    if (!(await details.evaluate(node => node.open))) await details.locator('summary').click();
    await main.getByLabel('長度（公尺）').fill('5.4');
    await main.getByLabel('寬度（公尺）').fill('3.8');
    await button('儲存客廳尺寸').click();
    await main.getByLabel('重選平面圖',{exact:true}).setInputFiles({
      name:'範例重選.pdf', mimeType:'application/pdf', buffer:Buffer.from('example-pdf'),
    });
    await link('確認範例空間').click();
    await title('確認範例空間條件');
    if (!(await details.evaluate(node => node.open))) await details.locator('summary').click();
    assert.equal(await main.getByLabel('長度（公尺）').inputValue(), '5.4');
    assert.equal(await main.getByLabel('寬度（公尺）').inputValue(), '3.8');
    await snap('qa-sample-manual-kept');
  });

  await step('AI 提案等待、失敗重試與同畫布確認', async () => {
    await say('想設計客廳，暖米牆，保留沙發，窗邊加書桌，半窗');
    await toSizes();
    await (await sizeForm()).getByLabel('長（公尺）',{exact:true}).fill('5.6');
    await (await sizeForm()).getByLabel('寬（公尺）',{exact:true}).fill('4.7');
    let release;
    const wait = new Promise(resolve => { release = resolve; });
    await page.route('**/api/design-proposal',async route => {
      const request = route.request().postDataJSON();
      assert.equal(request.hasSofa,true);
      assert.equal(request.window,'半窗');
      await wait;
      await route.fulfill({json:{error:'timeout'}});
    },{times:1});
    const started = Date.now();
    await drawPlan();
    const canvas = main.locator('.focus-scene-stage[data-ready="true"] canvas');
    await canvas.waitFor({timeout:30000});
    console.log(width + ' px AI 基本場景可見（單次 ms）', Date.now()-started);
    const original = await canvas.elementHandle();
    const plan = main.locator('.focus-scene-plan');
    const planMarkup = async () => decodeURIComponent(await plan.getAttribute('src'));
    assert.doesNotMatch(await planMarkup(), /書桌/);
    await button('放大 3D').click();
    await main.locator('.focus-result-info > summary').click();
    // The proposal is asked for here, next to the note that says what is sent.
    await main.getByText('需求文字與房間條件會送至 AI 服務。', {exact:false}).waitFor();
    await button('產生 AI 提案').click();
    await main.getByText('正在產生 AI 提案…').waitFor();
    release();
    await button('重試 AI 提案').waitFor();
    await page.route('**/api/design-proposal', route => route.fulfill({
      json:{proposal:{palette:'warm',floor:'oak',desk:'window'}},
    }),{times:1});
    await button('重試 AI 提案').click();
    await button('預覽 AI 提案').waitFor();
    assert.doesNotMatch(await planMarkup(), /書桌/);
    await button('預覽 AI 提案').click();
    assert.match(await planMarkup(), /沙發/);
    assert.match(await planMarkup(), /書桌/);
    assert.ok(await canvas.evaluate((node,before) => node === before,original));
    assert.equal(await main.getByLabel('3D 縮放比例').textContent(),'125%');
    await snap('ai-living-preview');
    await button('取消預覽').click();
    assert.doesNotMatch(await planMarkup(), /書桌/);
    await button('預覽 AI 提案').click();
    await button('套用 AI 提案').click();
    await main.getByText('已套用 AI 提案。',{exact:true}).waitFor();
    await viewMode('平面').click();
    assert.match(await planMarkup(), /書桌/);
    assert.match(await planMarkup(), /沙發/);
    await snap('ai-living-applied');
  });

  await step('3D 載入中立即重整：新頁沒有錯誤，款式與報價保留', async () => {
    // Kept apart from the step below, which reloads only after 3D has loaded. Here the page is reloaded on purpose
    // while the editor's 3D is still loading, and what happens is recorded: what the page that goes away logs, whether
    // the new page logs anything, and whether the chosen material, the version and the quote are still there.
    await say('想設計客廳，白色與木頭');
    await toSizes();
    await drawPlan();
    await link('解鎖完整設計').click();
    await link('看方案').click();
    await openPaid();
    await panelTab('選中');
    const material = () => main.getByRole('group', {name:'單椅的材質'}).getByRole('button', {name:/^墨綠絨布/});
    await material().click();
    const id = projectOf(page), address = page.url();
    const quote = main.locator('.quote-fold .stage-quote strong');
    const loaded = () => page.waitForFunction(() => !document.querySelector('.edit-3d') || document.querySelector('.edit-3d-notice')?.textContent === '', null, {timeout:30000});
    await loaded();
    const before = {version:(await stored(page, id)).draft.layoutVersion, quote:await quote.textContent(), pressed:await material().getAttribute('aria-pressed')};
    assert.equal(before.pressed, 'true');
    // Five points of the load, 50 ms apart from the moment 3D says it is loading: the models and their textures arrive
    // within about a quarter of a second here, and the textures are what a page that goes away gives up.
    const rounds = [];
    for (const [index, wait] of [0, 50, 100, 150, 200].entries()) {
      const round = index + 1;
      await page.reload();   // a new page that starts loading 3D
      const loading = await page.waitForFunction(() => document.querySelector('.edit-3d-notice')?.textContent || !document.querySelector('.edit-3d'), null, {timeout:30000})
        .then(handle => handle.jsonValue());
      if (wait) await page.waitForTimeout(wait);
      const stillLoading = await page.evaluate(() => Boolean(document.querySelector('.edit-3d-notice')?.textContent));
      const from = errors.length;
      const tornFrom = teardown.length;
      let committed = null;
      const onCommit = frame => { if (frame === page.mainFrame() && committed === null) committed = errors.length; };
      page.on('framenavigated', onCommit);
      await page.reload();   // at once, while that 3D is loading
      page.off('framenavigated', onCommit);
      await material().waitFor();
      await loaded();
      const old = errors.slice(from, committed ?? errors.length), fresh = errors.slice(committed ?? errors.length);
      rounds.push({round, wait, loading:loading === true ? '沒有 3D' : stillLoading ? '載入中' : '已載完', old:old.length + teardown.length - tornFrom, fresh:fresh.length});
      assert.deepEqual(fresh, [], '重整後的新頁不能有錯誤');
      // What the page that went away logged is three.js giving up textures it was still loading. Anything else stays an error.
      const aborted = old.filter(text => /^THREE\.GLTFLoader: Couldn't load texture blob:/.test(text));
      assert.equal(aborted.length, old.length, '舊頁收尾時只會有貼圖載入中止的訊息：' + old.join(' | '));
      errors.splice(from, old.length);
      assert.equal(page.url(), address, '同一個案子、同一頁');
      assert.deepEqual({version:(await stored(page, id)).draft.layoutVersion, quote:await quote.textContent(), pressed:await material().getAttribute('aria-pressed')}, before,
        '款式、版本與報價都保留');
    }
    console.log(width + ' px 3D 載入中立即重整 ' + rounds.map(r => '第 ' + r.round + ' 次（開始載入後 ' + r.wait + ' ms，' + r.loading + '）：舊頁貼圖訊息 ' + r.old + ' 筆，新頁錯誤 ' + r.fresh + ' 筆').join('；'));
  });

  await step('改款後重新載入仍是第 2 版，保留專案、房間和家具修改', async () => {
    await say('想設計客廳，白色與木頭');
    await toSizes();
    await drawPlan();
    await link('解鎖完整設計').click();
    await link('看方案').click();
    await openPaid();
    await panelTab('選中');
    const chairMaterials = main.getByRole('group', {name:'單椅的材質'});
    await chairMaterials.scrollIntoViewIfNeeded();
    await main.getByRole('group', {name:'單椅的材質'}).getByRole('button', {name:/^墨綠絨布/}).click();
    const project = new URL(page.url()).hash;
    const id = new URL(page.url()).hash.split('project=')[1];
    const savedVersion = async () => (await stored(page, id))?.draft?.layoutVersion;
    assert.equal(await savedVersion(), 2, 'the furniture change should save version 2 before reload');
    // Reload only after 3D has loaded (three.js logs an error for every texture still loading at teardown).
    await page.waitForFunction(() => document.body.dataset.page === 'edit' && document.querySelector('.edit-views') && (!document.querySelector('.edit-3d') || document.querySelector('.edit-3d-notice')?.textContent === ''), null, {timeout:30000});
    await page.reload();
    await main.getByRole('group', {name:'單椅的材質'}).getByRole('button', {name:/^墨綠絨布/}).waitFor();
    assert.equal(new URL(page.url()).hash, project);
    assert.equal(await savedVersion(), 2, 'reload must restore the same customized project at version 2');
    await rawStore(page, {remove:id});
    await page.reload();
    await main.getByRole('alert').getByText('找不到這個草稿', {exact:true}).waitFor();
    assert.equal(await route(), 'edit', 'keep the requested route visible while explaining the missing draft');
    assert.doesNotMatch(await main.innerText(), /範例的家/);
    await link('查看我的家').waitFor();
  });

  await step('用試用商品換沙發：平面、3D、報價一致，擺不下會提示', async () => {
    let sofaLists = 0;
    await page.route('**/api/curate-space', async route => {
      const request = route.request().postDataJSON();
      if (request.slotId === 'sofa') sofaLists++;
      const products = listFurniture(catalogPath, request.slotId);
      if (!products) return route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({error:'invalid-category'})});
      if (request.slotId === 'sofa') products.push({id:'mock-sofa-oversize',category:'sofa',name:'測試用超大沙發',variant:'合成尺寸',priceTwd:999999,
        dimensionsMm:{width:12000,depth:1000,height:900}});
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({products})});
    });
    // The page keeps the product list of a piece once it has loaded it. An earlier step may already have loaded the
    // sofas (without the oversize one below), and going to another address of the same document keeps that list.
    // A fresh document asks again, through the route above.
    await page.goto(base);
    await page.reload();
    await say('想設計客廳，白色與木頭');
    await toSizes();
    await drawPlan();
    await link('解鎖完整設計').click();
    await link('看方案').click();
    await openPaid();
    // What the drawings and the feng shui plan show before the sofa becomes a catalogue product.
    const projectId = new URL(page.url()).hash.split('project=')[1];
    const sheet = main.locator('.cad-stage img').first(), fengPlan = main.locator('.scoped-review-plan .project-plan-preview img');
    await page.goto(base + '#drawings?project=' + projectId);
    const sheetBefore = await sheet.getAttribute('src');
    await page.goto(base + '#feng?project=' + projectId);
    const fengBefore = await fengPlan.getAttribute('src');
    await page.goto(base + '#edit?project=' + projectId);
    await panelTab('選中');
    await editing().selectOption({label:'沙發'});
    const roomView = main.getByRole('group',{name:'編輯畫面'});
    await roomView.getByRole('button',{name:'平面',exact:true}).click();
    const planZoom = main.getByLabel('平面編輯縮放比例');
    // 「符合畫面」 with a piece selected: the whole room and its dimension labels are inside the view, at every width.
    const planSvg = main.locator('.arrangement-stage svg');
    const wholeRoom = await planSvg.getAttribute('viewBox');
    await main.getByRole('button',{name:'放大平面',exact:true}).click();
    assert.equal(await planZoom.textContent(),'125%');
    assert.notEqual(await planSvg.getAttribute('viewBox'), wholeRoom);
    await button('符合畫面').click();
    assert.equal(await planZoom.textContent(),'100%');
    const fitted = await planSvg.evaluate(svg => {
      const view = svg.getBoundingClientRect(), frame = svg.closest('.plan-viewport').getBoundingClientRect();
      const top = Math.max(view.top, frame.top), bottom = Math.min(view.bottom, frame.bottom);
      const controls = svg.closest('.arrangement-stage').querySelector('.plan-zoom-controls').getBoundingClientRect();
      const cut = [...svg.querySelectorAll('path,rect,ellipse,circle,line,text')].filter(node => {
        const box = node.getBoundingClientRect();
        if (!box.width && !box.height) return false;
        const outside = box.left < view.left - 1 || box.right > view.right + 1 || box.top < top - 1 || box.bottom > bottom + 1;
        const covered = node.tagName === 'text' && box.bottom > controls.top && box.top < controls.bottom && box.right > controls.left && box.left < controls.right;
        return outside || covered;
      }).map(node => node.tagName + ':' + (node.textContent || node.getAttribute('class') || '').slice(0, 12));
      return {viewBox:svg.getAttribute('viewBox'), cut};
    });
    assert.equal(fitted.viewBox, wholeRoom, '「符合畫面」 must show the whole room, not centre on the selected piece');
    assert.equal(fitted.cut.join(', '), '', '「符合畫面」 must not crop walls, doors, furniture or dimension labels');
    assert.equal((await main.locator('.plan-zoom-controls').locator('button,output').evaluateAll(nodes => nodes.map(node => node.textContent))).join(' '),
      '− 100% + 符合畫面', 'the plan zoom buttons follow the 3D order');
    await main.getByRole('button',{name:'放大平面',exact:true}).click();
    assert.equal(await planZoom.textContent(),'125%');
    const products = main.getByRole('group',{name:'試用商品'});
    await products.waitFor();
    await products.locator('.catalog-product').first().waitFor();
    assert.ok(sofaLists > 0, 'the sofa list must come from this step\'s catalogue (with the oversize sofa), not from an earlier load');
    await products.getByRole('button',{name:/測試用超大沙發/}).waitFor();
    const quote = main.locator('.quote-fold .stage-quote strong'), beforeQuote = await quote.textContent();
    const plan = main.locator('.arrangement-stage [data-piece="sofa"]');
    const currentProduct = await plan.getAttribute('data-product');
    const realProduct = products.locator('.catalog-product').first();
    const realName = await realProduct.locator('strong').textContent();
    assert.match(await realProduct.innerText(), /\d+ × \d+ × \d+ 公分/);
    await realProduct.click();
    await main.locator('.edit-message').filter({hasText:'已換成' + realName}).waitFor();
    assert.equal(await planZoom.textContent(),'125%','changing a product must keep the plan zoom');
    const productId = await main.locator('.arrangement-stage [data-piece="sofa"]').getAttribute('data-product');
    assert.notEqual(productId, currentProduct, 'the plan must render the selected catalogue product');
    assert.notEqual(await quote.textContent(), beforeQuote, 'the quotation must change after choosing its listed price');
    // The catalogue is test data: the page calls it a trial product, never a real one.
    await main.getByRole('heading',{name:'換一件・試用商品',exact:true}).waitFor();
    assert.doesNotMatch(await main.locator('.panel-tab-body').innerText(), /實體商品(?!。)/, 'mock products must not be called real products');
    assert.deepEqual(await page.locator('.demo-data-label').allTextContents(), ['示範資料'], 'the edit page says once that the prices are demo data');
    assert.equal(await main.getByRole('group',{name:'沙發的款式'}).locator('.option-card[aria-pressed="true"]').count(), 0,
      'with a trial product on the sofa no illustrative variant is the current one');
    assert.doesNotMatch(await main.getByRole('group',{name:'沙發的款式'}).innerText(), /目前/, 'no illustrative variant may say it is the current one');
    // AD-040 (#132): the living-room sofa has one shape, so 款式 holds only the room's own piece; its two fabrics are 換材質.
    // Any 示意款 card that does show keeps E's wording: the piece's name (not its fabric), 示意款, and a 示意 price.
    const sampleCards = await main.getByRole('group',{name:'沙發的款式'}).locator('.option-card').evaluateAll(nodes => nodes.map(node =>
      [node.querySelector('strong').textContent, ...[...node.querySelectorAll('small')].map(small => small.textContent)]));
    assert.deepEqual(sampleCards.filter(([, line]) => line !== '示意款'), [['原本的沙發', '換回這件・示意']],
      '款式只有這個家原本的沙發（AD-040）：' + JSON.stringify(sampleCards));
    assert.ok(sampleCards.filter(([, line]) => line === '示意款').every(([name, , cost]) => !name.endsWith('布') && /^(同價・示意|原本的|[＋－].+・示意)$/.test(cost)),
      '示意款卡片用 E 的說法：' + JSON.stringify(sampleCards));
    assert.equal(await main.locator('.edited-rows').getByText('換成試用商品 ' + realName, {exact:false}).count(), 1,
      '「你改過的」 must list the product right after the first change');
    const tooLarge = products.getByRole('button',{name:/測試用超大沙發/});
    await tooLarge.scrollIntoViewIfNeeded();
    assert.equal(await tooLarge.isDisabled(), true);
    assert.match(await tooLarge.innerText(), /放不下/);
    assert.equal(await main.locator('.arrangement-stage [data-piece="sofa"]').getAttribute('data-product'), productId,
      'a blocked size must not replace the current product');
    await roomView.getByRole('button',{name:'3D',exact:true}).click();
    const zoom3d = main.getByLabel('3D 編輯縮放比例');
    const pageScroll = await page.evaluate(() => scrollY);
    if (mobile) {
      const box = await main.locator('.edit-3d canvas').boundingBox(), beforePinch = await zoom3d.textContent();
      await pinch(box);
      assert.notEqual(await zoom3d.textContent(),beforePinch,'pinching 3D must change its zoom');
      assert.equal(await page.evaluate(() => scrollY),pageScroll,'pinching 3D must not scroll the page');
    } else {
      await main.getByRole('button',{name:'放大 3D',exact:true}).click();
    }
    const preserved3dZoom = await zoom3d.textContent();
    await page.waitForFunction(id => window.roomEditor3D?.catalog().some(item => item.slotId === 'sofa' && item.productId === id), productId, {timeout:30000});
    assert.notEqual(await quote.textContent(), beforeQuote, 'the same catalogue price must remain in the quote after switching to 3D');
    await roomView.getByRole('button',{name:'平面',exact:true}).click();
    assert.equal(await planZoom.textContent(),'125%','switching views must preserve the plan zoom');
    await roomView.getByRole('button',{name:'3D',exact:true}).click();
    assert.equal(await zoom3d.textContent(),preserved3dZoom,'switching views must preserve the 3D zoom');
    // The chosen product is the room's sofa on every page, not only in the editor. Leave 3D only after it has loaded:
    // three.js logs an error for every texture that is still loading when its scene is torn down.
    await page.waitForFunction(() => document.querySelector('.edit-3d-notice')?.textContent === '', null, {timeout:30000});
    const errorsBeforeFit = errors.length;
    await button('符合畫面').click();
    await button('符合畫面').click();
    assert.equal(await zoom3d.textContent(), '100%', '「符合畫面」 resets the 3D zoom');
    assert.deepEqual(errors.slice(errorsBeforeFit), [], '「符合畫面」 in 3D must not throw');
    assert.equal((await main.locator('.edit-3d .model-controls').locator('button,output').evaluateAll(nodes => nodes.map(node => node.textContent.replace('＋', '+')))).join(' ').replace(/^\? /, ''),
      '− 100% + 符合畫面', 'after its help button the 3D view has the same order as the plan');
    await roomView.getByRole('button',{name:'平面',exact:true}).click();
    await main.locator('.edited-rows').getByText('換成試用商品 ' + realName, {exact:false}).waitFor();
    // D1: the product card shows what the catalogue has for the chosen sofa (name, size, price) and the placeholders for
    // what it does not have (brand, lead time, stock).
    await page.goto(base + '#materials?project=' + projectId);
    await title('單椅的規格示例');
    if (mobile) await main.getByRole('group', {name:'選擇客廳家具'}).getByRole('button', {name:'沙發', exact:true}).click();
    else await button('查看沙發').click();
    await title('沙發的規格示例', 15000);   // this page checks every product against the room when it redraws: slow on a busy runner
    const productCard = main.locator('.product-spotlight .spot-meta');
    assert.ok((await productCard.locator('b').textContent()).endsWith(' ' + realName), '商品卡顯示資料庫的商品名稱');
    assert.match(await productCard.locator('b').textContent(), /^\[品牌\]・/);
    assert.match(await productCard.locator('small').first().textContent(), /^寬 [\d.]+ × 深 [\d.]+ × 高 [\d.]+ 公分$/);
    assert.equal(await productCard.locator('small').nth(1).textContent(), '交期 [天數]・庫存 [狀態]');
    assert.match(await productCard.locator('.spot-price').textContent(), /^NT\$ [\d,]+$/);
    assert.equal(await main.locator('.sample-note').textContent(), '試用商品與示意價格，不是可購買的商品。報價也是示意。');
    await page.goto(base + '#drawings?project=' + projectId);
    const sheetAfter = await sheet.getAttribute('src');
    assert.notEqual(sheetAfter, sheetBefore, 'the drawings must show the catalogue sofa, not the default one');
    await page.goto(base + '#edit?project=' + projectId);
    await checkLink(1);
    const fengAfter = await fengPlan.getAttribute('src');
    assert.notEqual(fengAfter, fengBefore, 'the feng shui plan must show the catalogue sofa, not the default one');
    // D5: opened from the editor, every way back from feng shui returns to the editor (also after a reload).
    const backLinks = () => main.getByRole('link',{name:/回/}).and(main.locator('a:not(.return-home)'))
      .evaluateAll(nodes => nodes.map(node => node.getAttribute('href').split('?')[0]));
    assert.equal([...new Set(await backLinks())].join(' '), '#edit', 'feng shui opened from the editor must only lead back to the editor');
    await page.reload();
    await fengPlan.waitFor();
    assert.equal([...new Set(await backLinks())].join(' '), '#edit', 'a reload keeps the way back to the editor');
    await main.locator('.addon-bar .back-link').click();
    assert.equal(await route(), 'edit');
    await page.goto(base + '#feng?project=' + projectId);
    await link('回編輯').click();
    assert.equal(await main.locator('.arrangement-stage [data-piece="sofa"]').getAttribute('data-product'), productId,
      'the product must still be the sofa after visiting the drawings and feng shui');
    // An illustrative variant replaces the product: the pages go back to one source for this piece.
    await pickPiece('沙發');
    await main.getByRole('group',{name:'沙發的款式'}).locator('.option-card[aria-pressed="false"]').first().click();
    assert.equal(await main.locator('.arrangement-stage [data-piece="sofa"]').getAttribute('data-product'), '',
      'an illustrative variant must replace the catalogue product');
    assert.equal(await main.locator('.edited-rows').getByText('換成試用商品', {exact:false}).count(), 0);
    await page.goto(base + '#drawings?project=' + projectId);
    assert.notEqual(await sheet.getAttribute('src'), sheetAfter, 'the drawings must drop the replaced catalogue sofa');
  });

  await step('試用商品換試用商品：會撞到自備家具的擋下，重按目前商品不新增紀錄', async () => {
    const id = new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('project');
    await page.goto(base + '#edit?project=' + id);
    // Leave 3D only after it has loaded (three.js logs an error for every texture still loading at teardown).
    await roomViewOf(main).waitFor();
    await page.waitForFunction(() => document.body.dataset.page === 'edit' && document.querySelector('.edit-views') && (!document.querySelector('.edit-3d') || document.querySelector('.edit-3d-notice')?.textContent === ''), null, {timeout:30000});
    await roomViewOf(main).getByRole('button',{name:'平面',exact:true}).click();
    await pickPiece('茶几');
    const cards = main.getByRole('group',{name:'試用商品'});
    const small = cards.getByRole('button',{name:/矮方茶几/}), large = cards.getByRole('button',{name:/大方茶几/});
    await small.waitFor();
    // 換一款 and 換一件 are library cards: each one shows a picture first (the product's own render), then its name.
    const pictures = async group => group.locator(':scope > .lib-item').evaluateAll(nodes => nodes.map(node =>
      [node.firstElementChild?.classList.contains('lib-thumb'), getComputedStyle(node.firstElementChild).backgroundImage.match(/catalog\/([\w-]+)\.webp/)?.[1] ?? null, node.dataset.productId ?? null]));
    for (const [thumb, picture, id] of await pictures(cards)) assert.ok(thumb && picture === id, '試用商品卡要有自己的商品圖：' + id + ' → ' + picture);
    assert.deepEqual((await pictures(main.getByRole('group',{name:'茶几的款式'}))).map(([thumb, picture]) => thumb ? picture : 'no picture box'),
      ['mock-table-02', 'mock-table-03', 'mock-table-05', null], '換一款卡也有圖（放你自己的是上傳圖示）');
    await small.click();
    await main.locator('.edit-message').filter({hasText:'已換成矮方茶几'}).waitFor();
    const table = main.locator('.arrangement-stage [data-piece="table"]');
    const at = {x:Number(await table.getAttribute('data-x')), z:Number(await table.getAttribute('data-z'))};
    assert.equal(await large.isDisabled(), false, 'without the own piece the large table fits');
    // The homeowner's own 60 × 60 cm piece stands 64 cm to the right of the table's centre (clear of the small table).
    const seeded = await stored(page, id);
    const ownPiece = {w:60, d:60, h:45, x:at.x + .64, z:at.z};
    // v1: an own piece in the edits; v2 (the room is v2 since its first change, AD-102): a custom placement.
    if (seeded.draft.edits.v === 2) seeded.draft.edits.placements.push({instanceId:'p' + seeded.draft.edits.nextInstance++,
      custom:{kind:'own', sizeMm:{w:600, d:600, h:450}}, position:{x:ownPiece.x, z:ownPiece.z}, rotationY:0, origin:'user'});
    else seeded.draft.edits.own.push({id:'qa1', ...ownPiece});
    await rawStore(page, {put:seeded});
    await page.reload();
    await main.locator('.arrangement-stage [data-piece^="own:"]').waitFor();
    const state = async () => {
      const {draft, rev} = await storedView(page, id);
      return {rev, records:draft.history.length, version:draft.layoutVersion, product:draft.edits.curatedItems.find(row => row.slotId === 'table')?.productId};
    };
    const quote = main.locator('.quote-fold .stage-quote strong');
    const before = {...await state(), quote:await quote.textContent()};
    await large.scrollIntoViewIfNeeded();
    assert.equal(await large.isDisabled(), true, 'a product that would overlap the own piece must be refused');
    assert.match(await large.innerText(), /放不下/);
    await large.click({force:true});
    // Choosing the product that is already there changes nothing.
    await small.click();
    await page.waitForTimeout(200);
    assert.deepEqual({...await state(), quote:await quote.textContent()}, before, 'records, version, product and quote stay as they were');
    await page.reload();
    await main.getByRole('group',{name:'試用商品'}).getByRole('button',{name:/矮方茶几/}).click();
    await page.waitForTimeout(200);
    assert.deepEqual({...await state(), quote:await quote.textContent()}, before, 'also after a reload');
  });

  await step('草稿儲存：多分頁、衝突副本、舊草稿、儲存失敗都能開回', async () => {
    const fresh = () => browser.newContext({viewport, hasTouch:mobile, reducedMotion:'reduce', acceptDownloads:true});
    const start = async (tab, text) => {
      const root = tab.locator('main');
      await root.getByRole('textbox',{name:'想設計什麼空間？',exact:true}).fill(text);
      await root.getByRole('button',{name:'送出',exact:true}).click();
      // redesign/v1: the sentence first passes #sketching, which only picks the next page; the home is saved on that page.
      await tab.waitForFunction(() => /project=demo-\d+/.test(location.hash) && !location.hash.startsWith('#sketching'));
      await settled(tab);
      return projectOf(tab);
    };
    const editedRows = tab => tab.locator('main .edited-rows');
    const hasRemoved = (tab, yes) => tab.waitForFunction(want => Boolean(document.querySelector('.edited-rows')?.textContent.includes('已拿掉')) === want, yes);
    const ready3d = tab => tab.waitForFunction(() => document.body.dataset.page === 'edit' && document.querySelector('.edit-views') && (!document.querySelector('.edit-3d') || document.querySelector('.edit-3d-notice')?.textContent === ''), null, {timeout:30000});
    const tabErrors = [];

    /* -- two tabs, two projects: neither loses the other's project -- */
    const idA = projectOf(page);
    await page.goto(base + '#edit?project=' + idA);
    await ready3d(page);
    await roomViewOf(main).getByRole('button',{name:'平面',exact:true}).click();
    const tabB = await context.newPage();
    tabB.on('pageerror', error => tabErrors.push(error.message));
    const mainB = tabB.locator('main');
    await tabB.goto(base);
    const idB = await start(tabB, '分頁 B 的書房，要有整面書牆');
    assert.notEqual(idB, idA);
    await tabB.reload();
    assert.equal(await tabB.locator('.draft-recovery').count(), 0, 'tab B keeps its project after a reload');
    await pickPiece('茶几');
    await button('拿掉茶几').click();
    await editedRows(page).getByText('已拿掉').waitFor();
    await tabB.reload();
    await mainB.waitFor();
    assert.equal(await tabB.locator('.draft-recovery').count(), 0, 'an edit in the older tab must not drop the newer tab\'s project');
    const ids = async tab => (await storedAll(tab)).map(record => record.id);
    assert.ok((await ids(tabB)).includes(idA) && (await ids(tabB)).includes(idB), 'both projects are stored');

    /* -- an idle tab never writes -- */
    await tabB.goto(base + '#homes');
    const revA = (await stored(tabB, idA)).rev;
    assert.ok((await storedView(tabB, idA)).draft.edits.removed.includes('table'));
    await tabB.evaluate(() => dispatchEvent(new HashChangeEvent('hashchange')));
    await tabB.goto(base + '#homes?section=help');
    assert.equal((await stored(tabB, idA)).rev, revA, 'looking around and redrawing make no design operation');

    /* -- room and view belong to the tab: B in 3D on the chair, A in the plan on the table -- */
    await tabB.goto(base + '#edit?project=' + idA);
    await panelTab('選中', mainB);
    await mainB.getByRole('combobox',{name:'正在編輯',exact:true}).selectOption({label:'單椅'});
    await roomViewOf(mainB).getByRole('button',{name:'3D',exact:true}).click();
    await ready3d(tabB);
    await mainB.getByRole('button',{name:'放大 3D',exact:true}).click();
    const zoomB = await mainB.getByLabel('3D 編輯縮放比例').textContent();
    assert.equal((await stored(tabB, idA)).rev, revA, 'changing the view, the selection or the zoom is not a design change');
    const count = (await ids(tabB)).length;
    const viewOfB = async () => ({mode:await roomViewOf(mainB).getByRole('button',{name:'3D',exact:true}).getAttribute('aria-pressed'),
      piece:await mainB.getByRole('combobox',{name:'正在編輯',exact:true}).evaluate(node => node.selectedOptions[0].textContent),
      zoom:await mainB.getByLabel('3D 編輯縮放比例').textContent(), page:new URL(tabB.url()).hash});
    const beforeB = await viewOfB();
    assert.deepEqual([beforeB.mode, beforeB.piece, beforeB.zoom], ['true', '單椅', zoomB]);
    // A changes the design twice, with a visit to the drawings in between. B takes in both, where it is.
    await button('放回茶几').click();
    await hasRemoved(tabB, false);
    await settled(page);
    await page.goto(base + '#drawings?project=' + idA);
    await main.locator('.cad-stage img').first().waitFor();
    await page.goto(base + '#edit?project=' + idA);
    await button('拿掉茶几').click();
    await hasRemoved(tabB, true);
    assert.equal(JSON.stringify(await viewOfB()), JSON.stringify(beforeB), 'the other tab keeps its page, mode, selection and zoom');
    assert.equal((await stored(tabB, idA)).rev, revA + 2, 'two design changes, two revisions');
    assert.equal((await ids(tabB)).length, count, 'following another tab leaves no extra draft');
    await ready3d(tabB);
    await tabB.reload();
    await ready3d(tabB);
    assert.equal(JSON.stringify(await viewOfB()), JSON.stringify(beforeB), 'a reload returns this tab to its own view');
    await page.reload();
    assert.equal(await roomViewOf(main).getByRole('button',{name:'平面',exact:true}).getAttribute('aria-pressed'), 'true', 'tab A is still in the plan');
    // A zoomed plan keeps its place over a reload: the selected piece stays inside the view (QA: it jumped into a corner).
    await button('符合畫面').click();
    await button('放大平面').click();
    await button('放大平面').click();
    assert.equal(await main.getByLabel('平面編輯縮放比例').textContent(), '150%');
    const boxOf = () => main.locator('.arrangement-stage svg').getAttribute('viewBox');
    const zoomedBox = await boxOf();
    await page.reload();
    await main.locator('.arrangement-stage svg').waitFor();
    assert.equal(await main.getByLabel('平面編輯縮放比例').textContent(), '150%');
    assert.equal(await boxOf(), zoomedBox, 'the zoomed plan is where it was before the reload');
    const inView = await main.locator('.arrangement-stage svg').evaluate(svg => {
      const view = svg.closest('.plan-viewport').getBoundingClientRect(), wall = svg.querySelector('rect,path').ownerSVGElement.getBoundingClientRect();
      const [x, y, w, h] = svg.getAttribute('viewBox').split(' ').map(Number), base = svg.viewBox.baseVal;
      return {covered:Math.min(view.right, wall.right) - Math.max(view.left, wall.left) > view.width * .5, w, h, x, y, bw:base.width};
    });
    assert.ok(inView.covered, 'the plan fills the view, not one corner');
    await button('符合畫面').click();
    assert.match(await editing().evaluate(node => node.selectedOptions[0].textContent), /^茶几/);
    await hasRemoved(page, true);
    assert.equal((await stored(tabB, idA)).rev, revA + 2);

    /* -- two writers from the same version: both designs open from 「我的家」 -- */
    const base1 = await stored(tabB, idA);
    await roomViewOf(mainB).getByRole('button',{name:'平面',exact:true}).click();
    // Another writer commits first (straight into the store: tab B hears nothing, as if both read the same version).
    await rawStore(tabB, {put:{...base1, rev:base1.rev + 1, draft:{...base1.draft, idea:'另一個寫者先存的版本'}}});
    const pickerB = mainB.getByRole('combobox',{name:'正在編輯',exact:true});
    await pickerB.selectOption({index:await pickerB.evaluate(node => [...node.options].findIndex(option => option.textContent.startsWith('茶几')))});
    await mainB.getByRole('button',{name:'放回茶几',exact:true}).click();
    await tabB.waitForFunction(id => !location.hash.endsWith('project=' + id), idA);
    const idCopy = projectOf(tabB);
    await mainB.locator('.split-note').waitFor();
    const main1Stored = await stored(tabB, idA);
    const main1 = await storedView(tabB, idA), copy1 = await storedView(tabB, idCopy);
    assert.ok(main1 && copy1, 'both designs are stored: ' + tabB.url() + ' / ' + (await ids(tabB)).join(', '));
    assert.equal(main1.draft.idea, '另一個寫者先存的版本', 'the first writer\'s design is whole');
    assert.ok(main1.draft.edits.removed.includes('table'));
    assert.ok(copy1.name.endsWith('（另一個分頁的版本）') && copy1.origin.of === idA, 'the second design says what it is');
    assert.ok(!copy1.draft.edits.removed.includes('table'), 'the second writer\'s design is whole');
    // Each opens from 「我的家」, and a later change in one leaves the other alone.
    await mainB.getByRole('button',{name:'拿掉茶几',exact:true}).click();
    await mainB.getByRole('button',{name:'放回茶几',exact:true}).click();
    assert.deepEqual(await stored(tabB, idA), main1Stored, 'a change in the copy must not touch the original');
    assert.equal((await ids(tabB)).length, count + 1, 'exactly one more design');
    const homes = await context.newPage();
    await homes.goto(base + '#homes');
    for (const id of [idA, idCopy]) await homes.locator('main .home-project-link[href="#home?project=' + id + '"]').waitFor({state:'attached'});
    await homes.goto(base + '#edit?project=' + idCopy);
    await hasRemoved(homes, false);
    await homes.goto(base + '#edit?project=' + idA);
    await hasRemoved(homes, true);
    await homes.close();
    await tabB.close();
    await page.reload();   // tab A catches up with the first writer's version
    await hasRemoved(page, true);
    assert.deepEqual(tabErrors, []);

    /* -- tabs that start together -- */
    const together = await fresh();
    const first = await together.newPage(), second = await together.newPage();
    await first.goto(base);
    await second.goto(base);
    // Both pages are filled in and wait at the send button; then both are sent at the same moment.
    const sentences = ['第一頁的客廳', '第二頁的臥室'];
    const tabs = [first, second];
    for (const [index, tab] of tabs.entries()) {
      await tab.locator('main').getByRole('textbox',{name:'想設計什麼空間？',exact:true}).fill(sentences[index]);
      await tab.locator('main').getByRole('button',{name:'送出',exact:true}).waitFor();
    }
    assert.deepEqual(await ids(first), [], 'nothing is saved before either page is sent');
    await Promise.all(tabs.map(tab => tab.evaluate(() => {
      // Sent from inside each page, so neither waits for the other page's click to finish.
      [...document.querySelectorAll('main button')].find(node => node.textContent.trim() === '送出' || node.getAttribute('aria-label') === '送出').click();
    })));
    await Promise.all(tabs.map(tab => tab.waitForFunction(() => /project=demo-\d+/.test(location.hash))));
    const [idFirst, idSecond] = tabs.map(projectOf);
    assert.notEqual(idFirst, idSecond, 'two tabs that start together must not share a project id');
    // Reopen both pages: each still has its own project, with its own content.
    for (const [index, tab] of tabs.entries()) {
      await tab.reload();
      assert.equal(await tab.locator('.draft-recovery').count(), 0, sentences[index]);
      assert.equal(projectOf(tab), [idFirst, idSecond][index]);
      assert.equal((await stored(tab, projectOf(tab))).draft.idea, sentences[index], 'each project keeps what its own page said');
    }
    assert.deepEqual((await ids(first)).sort(), [idFirst, idSecond].sort(), 'exactly the two projects');
    await together.close();

    /* -- SPEC G3: seven days on this device without signing in -- */
    const week = await fresh();
    const keeper = await week.newPage();
    await keeper.goto(base);
    const idKept = await start(keeper, '六天前動過的家');
    const kept = await stored(keeper, idKept), DAY = 86400000, nowMs = Date.now();
    assert.ok(Math.abs(kept.activeAt - nowMs) < 60000 && !kept.claimed, 'a new home records its last activity and is not claimed');
    await rawStore(keeper, {put:{...kept, activeAt:nowMs - 6 * DAY}});
    await rawStore(keeper, {put:{...kept, id:'demo-8-days', name:'八天沒動的家', activeAt:nowMs - 8 * DAY}});
    await rawStore(keeper, {put:{...kept, id:'demo-8-signed', name:'登入過的家', activeAt:nowMs - 8 * DAY, claimed:true}});
    await keeper.evaluate(ids => { for (const id of ids) localStorage.setItem('interior-design.thumb.v1:' + id, 'data:image/jpeg;base64,AAAA'); }, ['demo-8-days', 'demo-8-signed']);
    await keeper.goto(base + '#homes');
    await keeper.reload();
    await settled(keeper);
    assert.deepEqual(await keeper.evaluate(() => ['demo-8-days', 'demo-8-signed'].map(id => Boolean(localStorage.getItem('interior-design.thumb.v1:' + id)))), [false, true],
      'an expired home loses its 3D picture; a signed-in home keeps it');
    assert.deepEqual((await ids(keeper)).sort(), ['demo-8-signed', idKept].sort(), 'six days and signed-in stay; eight days without signing in go');
    assert.deepEqual(await keeper.evaluate(() => window.draftStore.unclaimed()), {count:1, daysLeft:1}, '「我的家」 can ask what is not signed in for and how long it has');
    assert.equal(await keeper.locator('main a[href*="project=demo-8-days"]').count(), 0, 'an expired home is not in the list');
    await keeper.goto(base + '#idea?project=demo-8-days');
    await keeper.locator('.draft-recovery').waitFor();
    // Opening a home is activity: its seven days start again.
    await keeper.goto(base + '#idea?project=' + idKept);
    await settled(keeper);
    assert.ok(Math.abs((await stored(keeper, idKept)).activeAt - Date.now()) < 60000);
    // Back to 「我的家」 and into the same home again, in the same tab: that is opening it too.
    const sixDays = Date.now() - 6 * DAY;
    await rawStore(keeper, {put:{...await stored(keeper, idKept), activeAt:sixDays}});
    await keeper.goto(base + '#homes');
    await settled(keeper);
    assert.equal((await stored(keeper, idKept)).activeAt, sixDays, 'looking at the list is not opening a home');
    // Starting a new home from the list does not open the one shown before.
    await keeper.locator('main a.dash-new-btn').click();
    await keeper.locator('#entry-title').waitFor();
    await settled(keeper);
    assert.equal((await stored(keeper, idKept)).activeAt, sixDays, '「新的家」 must not renew the previous home');
    await keeper.goto(base + '#homes');
    await settled(keeper);
    await keeper.locator('main .home-project-link[href="#home?project=' + idKept + '"]').click();
    await keeper.waitForFunction(id => location.hash.includes('project=' + id) && !location.hash.startsWith('#homes'), idKept);
    // The address changes at once; the home is opened (its seven days renewed) by the redraw on the hashchange that
    // follows, which leaves 「我的家」 in the same step. Wait for that redraw, so settled() below covers the renewal.
    await keeper.waitForFunction(() => document.body.dataset.page !== 'homes');
    await settled(keeper);
    assert.ok((await stored(keeper, idKept)).activeAt > sixDays + 5 * DAY, 'going into the same home from the list renews its seven days');
    await week.close();

    /* -- a sign-in whose claim cannot be stored at first: it says so, and is tried again (by the button, and by coming
          back to the home), once -- */
    for (const path of ['button', 'return']) {
      const claimCtx = await fresh();
      const signer = await claimCtx.newPage();
      await signer.addInitScript(() => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (...args) {
          if (this.name === 'meta' && sessionStorage.getItem('claim-down')) throw new DOMException('full', 'QuotaExceededError');
          return put.apply(this, args);
        };
      });
      await signer.goto(base);
      const idSigned = await start(signer, '登入時暫時存不進去的家');
      const signedHome = await stored(signer, idSigned);
      await rawStore(signer, {put:{...signedHome, id:'demo-second-home', name:'同裝置的第二個家', gen:'second'}});
      await rawStore(signer, {put:{...signedHome, draft:{...signedHome.draft, signedIn:true}}});   // as the demo sign-in leaves it
      await signer.evaluate(() => sessionStorage.setItem('claim-down', '1'));
      await signer.goto(base + '#homes');
      await signer.reload();
      await signer.goto(base + '#idea?project=' + idSigned);
      await signer.locator('.claim-failed[role=alert]').waitFor();
      assert.ok(!(await stored(signer, 'demo-second-home')).claimed, path + ': the other home is not claimed while the device claim cannot be stored');
      await signer.evaluate(() => sessionStorage.removeItem('claim-down'));
      if (path === 'button') await signer.locator('.claim-failed').getByRole('button', {name:'再存一次', exact:true}).click();
      else { await signer.goto(base + '#homes'); await signer.goto(base + '#idea?project=' + idSigned); }
      await signer.waitForFunction(() => !document.querySelector('.claim-failed'), null, {timeout:15000});
      for (const id of [idSigned, 'demo-second-home']) assert.equal((await stored(signer, id)).claimed, true, path + ': ' + id + ' is claimed after the retry');
      await claimCtx.close();
    }

    /* -- the transaction store is unavailable: the change waits in its pending record and is replayed later -- */
    const noDatabase = () => { Object.defineProperty(window, 'indexedDB', {value:{open() { throw new DOMException('denied', 'SecurityError'); }}}); };
    const down = await fresh();
    const healthy = await down.newPage();
    await healthy.goto(base);
    const idDown = await start(healthy, '先存好的客廳');
    await settled(healthy);
    await healthy.close();   // the store is down for the whole browser: no tab with a working one is open meanwhile
    const broken = await down.newPage();
    await broken.addInitScript(noDatabase);
    await broken.goto(base);
    const idWaiting = await start(broken, '只進得了暫存區的案子');
    await broken.locator('.save-waiting').waitFor();
    assert.equal(await broken.locator('.save-failed').count(), 0, 'a pending record is a saved change');
    await broken.reload();   // no pagehide handler is needed: the record was written when the change was accepted
    assert.equal(await broken.locator('.draft-recovery').count(), 0, 'the waiting version opens after a reload');
    assert.equal(await broken.locator('main').getByRole('textbox',{name:'想設計什麼空間？',exact:true}).inputValue().catch(() => ''), '', 'not the empty start page');
    await broken.goto(base + '#homes');
    await broken.locator('main').getByText('只進得了暫存區的案子', {exact:false}).first().waitFor().catch(() => {});
    await broken.locator('main .home-project-link[href="#home?project=' + idWaiting + '"]').waitFor({state:'attached'});
    await broken.close();
    const later = await down.newPage();
    await later.goto(base + '#homes');
    for (const round of [1, 2]) {   // once the store works again any tab replays it, any number of times
      await later.reload();
      const healthy = later;
      const all = await storedAll(healthy);
      assert.deepEqual(all.map(record => record.id).sort(), [idDown, idWaiting].sort(), 'replay ' + round + ': both projects, no copy');
      assert.equal(await healthy.evaluate(() => window.draftStore.pending().length), 0, 'replay ' + round + ': no pending record left');
    }
    await down.close();

    /* -- nothing can be stored: warning, retry, and a draft file that imports elsewhere -- */
    const none = await fresh();
    const lost = await none.newPage();
    await lost.addInitScript(noDatabase);
    await lost.addInitScript(() => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (this === localStorage && window.storageOpen !== true) throw new DOMException('full', 'QuotaExceededError');
        return setItem.call(this, key, value);
      };
    });
    await lost.goto(base);
    const idLost = await start(lost, '兩邊都存不進去的案子');
    await lost.locator('.save-failed[role=alert]').waitFor();
    const download = lost.waitForEvent('download');
    await lost.locator('.save-failed').getByRole('button',{name:/^下載/}).click();
    const file = await (await download).path();
    // Space is freed: 「再存一次」 saves the change that was only in memory (twice is harmless).
    await lost.evaluate(() => { window.storageOpen = true; });
    await lost.locator('.save-failed').getByRole('button',{name:'再存一次',exact:true}).click();
    await lost.locator('.save-waiting').waitFor();
    assert.equal(await lost.locator('.save-failed').count(), 0);
    await lost.locator('.save-waiting').getByRole('button',{name:'現在補存',exact:true}).click();
    await lost.close();
    const elsewhere = await fresh();   // another browser: the downloaded file brings the draft back
    const importer = await elsewhere.newPage();
    await importer.goto(base + '#homes');
    await importer.locator('.draft-import input[type=file]').setInputFiles(file);
    await importer.locator('.draft-import [role=status]').filter({hasText:'已匯入'}).waitFor();
    assert.equal((await stored(importer, idLost)).draft.idea, '兩邊都存不進去的案子');
    await importer.locator('.draft-import input[type=file]').setInputFiles(file);
    await importer.locator('.draft-import [role=status]').filter({hasText:'已經匯入過'}).waitFor();
    assert.equal((await storedAll(importer)).length, 1, 'importing the same file again adds nothing');
    await importer.goto(base + '#idea?project=' + idLost);
    assert.equal(await importer.locator('.draft-recovery').count(), 0);
    await elsewhere.close();
    const healed = await none.newPage();   // back in the first browser, without the failures: the pending record is replayed
    await healed.goto(base + '#homes');
    assert.deepEqual((await storedAll(healed)).map(record => record.id), [idLost]);
    // Eight days later, before anything has cleaned up, the downloaded file is imported here for the FIRST time.
    await rawStore(healed, {put:{...await stored(healed, idLost), activeAt:Date.now() - 8 * 86400000}});
    await healed.goto(base + '#homes?section=help');
    await healed.goto(base + '#homes');
    await healed.locator('.draft-import input[type=file]').setInputFiles(file);
    await healed.locator('.draft-import [role=status]').filter({hasText:'已匯入'}).waitFor();
    assert.ok(Date.now() - (await stored(healed, idLost)).activeAt < 600000, 'its seven days start at the import');
    for (const reload of [1, 2]) {
      await healed.reload();
      assert.deepEqual((await storedAll(healed)).map(record => record.id), [idLost], 'reload ' + reload + ': the imported home is still there');
      await healed.locator('main .home-project-link[href="#home?project=' + idLost + '"]').waitFor({state:'attached'});
    }
    await none.close();

    /* -- draft files by hand: the id is free, taken by C, and the default copy id is taken by B too -- */
    const { sourceCopyId } = await import('../fast-route/lib/draft-store.js');
    const filesCtx = await fresh();
    const filer = await filesCtx.newPage();
    await filer.goto(base + '#homes');
    const draftFile = (id, idea) => ({id, name:'備份的家', draft:{idea}});
    const upload = async (file, expected) => {
      await filer.locator('.draft-import input[type=file]').setInputFiles({name:'draft.json', mimeType:'application/json',
        buffer:Buffer.from(JSON.stringify({format:'interior-design.draft', v:1, number:0, ...file}))});
      await filer.locator('.draft-import [role=status]').filter({hasText:expected}).waitFor();
    };
    const fileC = draftFile('demo-71', '主案 C'), fileA = draftFile('demo-71', '備份 A');
    const fileB = draftFile(sourceCopyId({...fileA, kind:'file'}), '占了副本號的 B');
    await upload(fileC, '已匯入');
    await upload(fileB, '已匯入');
    const ideasNow = async () => (await storedAll(filer)).map(record => record.draft.idea).sort();
    for (const round of [1, 2]) {
      await upload(fileA, round === 1 ? '已匯入' : '已經匯入過');
      assert.deepEqual(await ideasNow(), ['主案 C', '備份 A', '占了副本號的 B'].sort(), 'round ' + round + ': A, B and C, one each');
    }
    assert.equal((await stored(filer, 'demo-71')).draft.idea, '主案 C');
    assert.equal((await stored(filer, fileB.id)).draft.idea, '占了副本號的 B', 'the work on the copy id is untouched');
    // Each opens with its own content.
    for (const record of await storedAll(filer)) {
      await filer.goto(base + '#idea?project=' + record.id);
      assert.equal(await filer.locator('.draft-recovery').count(), 0, record.draft.idea + ' opens');
    }
    // B sits on the address an earlier build gave A while A waited. In one open tab: at B's address the page says
    // where A is now; at C's address that note is gone; back at B's it is there again. No reload in between.
    await filer.goto(base + '#homes');
    const addressNote = filer.locator('.address-note');
    for (const round of [1, 2]) {
      await filer.evaluate(id => { location.hash = '#idea?project=' + id; }, fileB.id);
      await addressNote.waitFor();
      assert.match(await addressNote.innerText(), /備份的家/, 'round ' + round + ': the note says where the older draft is now');
      await filer.evaluate(() => { location.hash = '#idea?project=demo-71'; });
      await filer.waitForFunction(() => !document.querySelector('.address-note'));
      assert.equal(projectOf(filer), 'demo-71');
    }
    // Eight days later, before anything has cleaned up: importing A again brings it back, and it survives reloads.
    const copyOfA = (await storedAll(filer)).find(record => record.draft.idea === '備份 A');
    await rawStore(filer, {put:{...copyOfA, activeAt:Date.now() - 8 * 86400000}});
    await filer.goto(base + '#homes?section=help');
    await filer.goto(base + '#homes');
    await upload(fileA, '已匯入');
    for (const reload of [1, 2]) {
      await filer.reload();
      assert.deepEqual(await ideasNow(), ['主案 C', '備份 A', '占了副本號的 B'].sort(), 'reload ' + reload + ': A is still there, once');
    }
    await filesCtx.close();

    /* -- an old bookmark that means two things: the stored project B and the older draft A that waits to be imported
          (the store can be read but refuses writes). The page shows B, says so, and links to A by name. -- */
    const twoCtx = await fresh();
    const twin = await twoCtx.newPage();
    await twin.addInitScript(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        if (sessionStorage.getItem('writes-down')) throw new DOMException('full', 'QuotaExceededError');
        return put.apply(this, args);
      };
    });
    const olderA = {id:'demo-72', name:'舊家 A', draft:{idea:'A 的書房'}, kind:'v2'};
    const bookmark = sourceCopyId(olderA);            // the address an earlier build gave A while it waited
    await twin.goto(base + '#homes');
    await twin.locator('.draft-import input[type=file]').setInputFiles({name:'b.json', mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify({format:'interior-design.draft', v:1, number:0, id:bookmark, name:'正式作品 B', draft:{idea:'B 的客廳'}}))});
    await twin.locator('.draft-import [role=status]').filter({hasText:'已匯入'}).waitFor();
    const sourceA = JSON.stringify({v:2, id:'demo-72', name:'舊家 A', rev:1, draft:{idea:'A 的書房'}});
    await twin.evaluate(text => { sessionStorage.setItem('writes-down', '1'); localStorage.setItem('interior-design.project.v2:demo-72', text); }, sourceA);
    await twin.reload();
    await twin.locator('.move-failed').waitFor();
    const shownText = () => twin.evaluate(() => [document.querySelector('main').innerText, ...[...document.querySelectorAll('main input, main textarea')].map(node => node.value)].join('\n'));
    const twinNote = twin.locator('.address-note');
    for (const entry of ['same tab', 'cold']) {
      if (entry === 'same tab') await twin.evaluate(id => { location.hash = '#idea?project=' + id; }, bookmark);
      else { await twin.goto(base + '#idea?project=' + bookmark); await twin.reload(); }
      await twinNote.waitFor();
      assert.match(await twinNote.innerText(), /正式作品 B/, entry + ': the page says it shows B');
      assert.match(await shownText(), /B 的客廳/, entry + ': and B is what it shows');
      assert.equal(projectOf(twin), bookmark);
      // The older draft is one click away, by name.
      await twinNote.getByRole('link', {name:/舊家 A/}).click();
      await twin.waitForFunction(() => /~i[0-9a-z]+$/.test(new URLSearchParams(location.hash.split('?')[1]).get('project')));
      await twin.waitForFunction(() => !document.querySelector('.address-note'));
      assert.match(await shownText(), /A 的書房/, entry + ': the link opens A');
      assert.doesNotMatch(await shownText(), /B 的客廳/, entry + ': not B');
      // Away from both: no note left behind.
      await twin.evaluate(() => { location.hash = '#homes'; });
      await twin.waitForFunction(() => document.body.dataset.page === 'homes' && !document.querySelector('.address-note'));
    }
    assert.equal(await twin.evaluate(() => localStorage.getItem('interior-design.project.v2:demo-72')), sourceA, 'the older source is unchanged, character for character');
    assert.equal((await stored(twin, bookmark)).draft.idea, 'B 的客廳', 'B is unchanged in the store');
    await twoCtx.close();

    /* -- drafts of earlier versions: read-only sources, one design per content -- */
    const old = await fresh();
    const legacy = await old.newPage();
    await legacy.goto(base + '#homes');
    const oldList = text => legacy.evaluate(idea => localStorage.setItem('interior-design.projects.v1', JSON.stringify({v:1, count:41,
      projects:[{id:'demo-41', name:'以前的案子', page:'idea', draft:{idea,
        // a complete older draft: a trial table without the single-piece flag, removed already an array
        edits:{positions:{}, rotations:{}, removed:[], variants:{}, materials:{}, added:[], own:[], nextId:1, style:null, locked:[], hidden:[], sizes:{},
          curatedItems:[{slotId:'table', productId:'mock-table-01', name:'矮方茶几', variant:'淺橡木', unitPriceTwd:3200,
            dimensionsMm:{width:680, depth:450, height:380}, placement:{x:-1.1, z:.29, sx:.45, sz:.68, height:.38, rotationDegrees:90}}]}}}]})), text);
    await oldList('舊版存的案子');
    await legacy.evaluate(() => localStorage.setItem('interior-design.project.v2:demo-41', JSON.stringify({v:2, id:'demo-41', name:'以前的案子', rev:4, draft:{idea:'v2 存的不同內容'}})));
    await legacy.goto(base + '#idea?project=demo-41');
    await legacy.reload();
    assert.equal(await legacy.locator('.draft-recovery').count(), 0, 'the original link opens');
    const oldVersions = async () => (await storedAll(legacy)).map(record => record.draft.idea).sort();
    assert.deepEqual(await oldVersions(), ['v2 存的不同內容', '舊版存的案子'].sort(), 'v1 and v2 hold different content: one design each');
    for (const round of [1, 2, 3]) {   // the old page saves again and again; the first content comes back in round 3 (A -> B -> A)
      await oldList(round === 3 ? '舊版存的案子' : '舊版分頁後來又改的內容');
      await legacy.reload();
      assert.deepEqual(await oldVersions(), ['v2 存的不同內容', '舊版存的案子', '舊版分頁後來又改的內容'].sort(), 'round ' + round + ': one design per version');
    }
    assert.equal(await legacy.evaluate(() => JSON.parse(localStorage.getItem('interior-design.projects.v1')).projects[0].draft.idea), '舊版存的案子', 'v1 is left as the old page wrote it');
    assert.ok(await legacy.evaluate(() => localStorage.getItem('interior-design.project.v2:demo-41')), 'v2 is left in place');
    // The older draft's trial table is one piece: lamp, side table and plant stay, at the product's size, also after undo.
    const withTable = (await storedAll(legacy)).find(record => record.draft.idea === '舊版存的案子');
    const olderEdit = legacy.locator('main');
    await legacy.goto(base + '#idea?project=' + withTable.id);
    assert.equal(await legacy.locator('.draft-recovery').count(), 0);
    // No room to import: the draft opens straight from the old list, and the page says it waits.
    const stuck = await old.newPage();
    await stuck.addInitScript(noDatabase);
    await stuck.goto(base + '#homes');
    await stuck.evaluate(() => localStorage.setItem('interior-design.projects.v1', JSON.stringify({v:1, count:77,
      projects:[{id:'demo-77', name:'搬不動的草稿', page:'idea', draft:{idea:'空間不足時也要能開'}}]})));
    await stuck.goto(base + '#idea?project=demo-77');
    await stuck.reload();
    await stuck.locator('.move-failed').waitFor();
    assert.equal(await stuck.locator('.draft-recovery').count(), 0, 'a draft that could not be imported must still open');
    await stuck.close();
    await legacy.reload();   // with the store back, a retry imports it once
    await legacy.reload();
    assert.equal((await storedAll(legacy)).filter(record => record.id.startsWith('demo-77')).length, 1);
    await old.close();

    /* -- storage full with three versions of one id: stored C, older A (v1) and B (v2). Each opens and downloads;
          the address of a waiting snapshot leads to the project it becomes, by retry and by reload. -- */
    for (const path of ['retry', 'reload']) {
      const three = await fresh();
      const tab = await three.newPage();
      // The transaction store refuses while the session flag is set (checked when a page opens the database).
      await tab.addInitScript(() => {
        const open = IDBFactory.prototype.open;
        IDBFactory.prototype.open = function (...args) {
          if (sessionStorage.getItem('store-down')) throw new DOMException('full', 'QuotaExceededError');
          return open.apply(this, args);
        };
      });
      await tab.goto(base);
      const made = await start(tab, '正式庫的 C');
      await rawStore(tab, {put:{...await stored(tab, made), id:'demo-90', name:'三個版本的家', draft:{...(await stored(tab, made)).draft, idea:'正式庫的 C'}}});
      const sources = await tab.evaluate(() => {
        sessionStorage.setItem('store-down', '1');
        localStorage.setItem('interior-design.projects.v1', JSON.stringify({v:1, count:90, projects:[{id:'demo-90', name:'三個版本的家', page:'idea', draft:{idea:'舊清單的 A'}}]}));
        localStorage.setItem('interior-design.project.v2:demo-90', JSON.stringify({v:2, id:'demo-90', name:'三個版本的家', rev:3, draft:{idea:'單案儲存的 B'}}));
        return [localStorage.getItem('interior-design.projects.v1'), localStorage.getItem('interior-design.project.v2:demo-90')];
      });
      await tab.goto(base + '#homes');
      await tab.reload();   // cold start with the store down: C cannot be read, A and B cannot be imported
      await tab.locator('.move-failed').waitFor();
      const waitingLinks = async () => [...new Set(await tab.locator('main a[href*="project=demo-90~i"]').evaluateAll(nodes => nodes.map(node => new URLSearchParams(node.getAttribute('href').split('?')[1]).get('project'))))];
      const waitingIds = await waitingLinks();
      assert.equal(waitingIds.length, 2, path + ': both older snapshots are listed on their own (' + waitingIds + ')');
      assert.equal(await tab.locator('.move-failed').getByRole('button', {name:/^下載/}).count(), 2, path + ': and both can be downloaded');
      const ideas = {};
      for (const id of waitingIds) {
        await tab.goto(base + '#idea?project=' + id);
        assert.equal(await tab.locator('.draft-recovery').count(), 0, path + ': a waiting snapshot opens');
        ideas[id] = await tab.evaluate(() => window.draftStore && document.querySelector('main')?.textContent.includes('單案儲存的 B'));
      }
      const idOfB = waitingIds.find(id => ideas[id]) ?? waitingIds[0];
      await tab.goto(base + '#idea?project=' + idOfB);
      // Writing works again while this tab sits on B's waiting address.
      await tab.evaluate(() => sessionStorage.removeItem('store-down'));
      if (path === 'retry') await tab.locator('.move-failed').getByRole('button', {name:'再匯入一次', exact:true}).click();
      else await tab.reload();
      await tab.waitForFunction(() => !document.querySelector('.move-failed') && window.draftStore, null, {timeout:15000});
      await settled(tab);
      assert.equal(await tab.locator('.draft-recovery').count(), 0, path + ': the page must not lose the draft it was showing');
      const landed = projectOf(tab);
      const all = await storedAll(tab);
      assert.deepEqual(all.filter(record => record.id.startsWith('demo-90')).map(record => record.draft.idea).sort(), ['正式庫的 C', '單案儲存的 B', '舊清單的 A'].sort(), path + ': one of each');
      assert.ok(all.some(record => record.id === landed), path + ': the address is now a stored project (' + landed + ')');
      assert.equal(all.find(record => record.id === 'demo-90').draft.idea, '正式庫的 C', path + ': the stored project keeps its id');
      await tab.reload();   // replay and import again: nothing doubles
      assert.equal((await storedAll(tab)).filter(record => record.id.startsWith('demo-90')).length, 3, path + ': a second pass adds nothing');
      assert.deepEqual(await tab.evaluate(() => [localStorage.getItem('interior-design.projects.v1'), localStorage.getItem('interior-design.project.v2:demo-90')]), sources,
        path + ': the older sources are unchanged, character for character');
      await three.close();
    }

    /* -- the address of a version that waited in a pending record ('<project>~w<operation id>'): after its operation
          is committed it leads to the project, from the "cannot find this draft" page by retry and by a cold reload -- */
    const waitingCtx = await fresh();
    const lostPage = await waitingCtx.newPage();
    await lostPage.addInitScript(() => {
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (...args) {
        if (sessionStorage.getItem('store-down')) throw new DOMException('full', 'QuotaExceededError');
        return open.apply(this, args);
      };
    });
    await lostPage.goto(base);
    const idCommitted = await start(lostPage, '待存後已經正式存好的家');
    await settled(lostPage);
    const committedOp = await lostPage.evaluate(id => new Promise((resolve, reject) => {
      const open = indexedDB.open('interior-design.drafts');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const all = open.result.transaction(['ops'], 'readonly').objectStore('ops').getAll();
        all.onsuccess = () => { open.result.close(); resolve(all.result.find(op => op.projectId === id).opId); };
      };
    }), idCommitted);
    const waitingAddress = base + '#idea?project=' + idCommitted + '~w' + committedOp;
    // (a) cold reload on the old address: straight to the project
    await lostPage.goto(base + '#homes');
    await lostPage.goto(waitingAddress);
    await lostPage.reload();
    await lostPage.waitForFunction(id => new URLSearchParams(location.hash.split('?')[1]).get('project') === id, idCommitted);
    assert.equal(await lostPage.locator('.draft-recovery').count(), 0, 'a cold reload on the waiting address opens the project');
    // (b) the store is down when the page opens: "cannot find"; it comes back; 「重試載入草稿」 opens the same project
    await lostPage.evaluate(() => sessionStorage.setItem('store-down', '1'));
    await lostPage.goto(base + '#homes');
    await lostPage.goto(waitingAddress);
    await lostPage.reload();
    await lostPage.locator('.draft-recovery').waitFor();
    await lostPage.evaluate(() => sessionStorage.removeItem('store-down'));
    await lostPage.getByRole('button', {name:'重試載入草稿', exact:true}).click();
    await lostPage.waitForFunction(() => !document.querySelector('.draft-recovery'));
    assert.equal(projectOf(lostPage), idCommitted, 'the address is the project the operation was committed to');
    // #idea of a project made from the opening leads on to its next step (WP2: the conditions page or its 3D); either
    // way it is a page of this project.
    assert.match(new URL(lostPage.url()).hash.split('?')[0], /^#(idea|refine|space|generating|result)$/, 'on the page that was asked for');
    assert.equal((await stored(lostPage, idCommitted)).draft.idea, '待存後已經正式存好的家');
    assert.equal(await lostPage.evaluate(() => Boolean(document.activeElement?.closest('.draft-recovery'))), false, 'focus is not left on the removed notice');
    await waitingCtx.close();

    /* -- nothing can be stored AND an older draft's seven days are over: it is neither listed nor opened -- */
    const goneCtx = await fresh();
    const goneTab = await goneCtx.newPage();
    await goneTab.addInitScript(noDatabase);
    await goneTab.goto(base + '#homes');
    await goneTab.evaluate(day => {
      localStorage.setItem('interior-design.opened.v1:demo-88', String(Date.now() - 8 * day));
      localStorage.setItem('interior-design.project.v2:demo-88', JSON.stringify({v:2, id:'demo-88', name:'額滿時的八天舊稿', rev:1, draft:{idea:'八天前，而且存不進去'}}));
      localStorage.setItem('interior-design.project.v2:demo-89', JSON.stringify({v:2, id:'demo-89', name:'額滿時沒有日期的舊稿', rev:1, draft:{idea:'沒有日期'}}));
    }, 86400000);
    await goneTab.reload();
    await goneTab.locator('.move-failed').waitFor();
    assert.equal(await goneTab.locator('main a[href*="project=demo-88"]').count(), 0, 'the expired older draft is not listed');
    assert.ok(await goneTab.locator('main a[href*="project=demo-89"]').count() > 0, 'an older draft without a date is listed while it waits');
    assert.equal(await goneTab.locator('.move-failed').getByRole('button', {name:/^下載/}).count(), 1, 'and only that one can be downloaded');
    await goneTab.goto(base + '#idea?project=demo-88');
    await goneTab.locator('.draft-recovery').waitFor();
    // A link an earlier build gave the readable draft ('~s'): the page offers the draft by name instead of a dead end.
    const { sourceCopyId: oldAddress } = await import('../fast-route/lib/draft-store.js');
    const oldLink = oldAddress({id:'demo-89', name:'額滿時沒有日期的舊稿', draft:{idea:'沒有日期'}, kind:'v2'});
    await goneTab.goto(base + '#homes');
    await goneTab.goto(base + '#idea?project=' + oldLink);
    await goneTab.reload();
    await goneTab.locator('.draft-recovery').getByRole('link', {name:/開啟待匯入的舊稿/}).click();
    await goneTab.waitForFunction(() => !document.querySelector('.draft-recovery'));
    assert.match(projectOf(goneTab), /^demo-89~i/, 'the readable older draft opens under its own waiting address');
    await goneCtx.close();

    /* -- another tab of an older build writes a dated draft: eight days old stays out, a day-six opening renews -- */
    const dated = await fresh();
    const watcher = await dated.newPage(), writer = await dated.newPage();
    await watcher.goto(base + '#homes');
    await writer.goto(base + '#homes');
    await settled(watcher);
    const dayMs = 86400000;
    await writer.evaluate(day => {
      localStorage.setItem('interior-design.opened.v1:demo-80', String(Date.now() - 8 * day));
      localStorage.setItem('interior-design.project.v2:demo-80', JSON.stringify({v:2, id:'demo-80', name:'八天前開過的舊稿', rev:1, draft:{idea:'八天前'}}));
      localStorage.setItem('interior-design.opened.v1:demo-81', String(Date.now() - 6 * day));
      localStorage.setItem('interior-design.project.v2:demo-81', JSON.stringify({v:2, id:'demo-81', name:'六天前開過的舊稿', rev:1, draft:{idea:'六天前'}}));
    }, dayMs);
    await watcher.waitForFunction(() => document.querySelector('main a[href*="project=demo-81"]'), null, {timeout:15000});
    for (const round of ['event', 'reload']) {
      if (round === 'reload') await watcher.reload();
      await settled(watcher);
      assert.equal(await stored(watcher, 'demo-80'), null, round + ': a draft last opened eight days ago is not imported');
      assert.equal(await watcher.locator('main a[href*="project=demo-80"]').count(), 0, round + ': and not listed');
      const six = (await stored(watcher, 'demo-81')).activeAt;
      assert.ok(Math.abs(Date.now() - 6 * dayMs - six) < 120000, round + ': the six-day-old draft keeps its own last activity, a scan does not renew it');
    }
    await watcher.goto(base + '#idea?project=demo-80');
    await watcher.locator('.draft-recovery').waitFor();
    // The older build really opens demo-81 now: only its time key changes.
    await watcher.goto(base + '#homes');
    await writer.evaluate(() => localStorage.setItem('interior-design.opened.v1:demo-81', String(Date.now() - 1000)));
    await watcher.waitForFunction(async () => (Date.now() - ((await window.draftStore.read('demo-81'))?.activeAt ?? 0)) < 600000, null, {timeout:15000});
    await dated.close();
  });

  await step('S5 付費示意：H1 帶進帳號的設計、H2 結帳不對外送出、C2 蓋在編輯頁上，返回與取消留在同案', async () => {
    // A browser profile nobody has signed in on: the steps before this one signed in on the shared one.
    const freshProfile = async () => {
    const profile = await browser.newContext({viewport, hasTouch:mobile, reducedMotion:'reduce'});
    const tab = await profile.newPage();
    const tabErrors = [];
    tab.on('pageerror', error => tabErrors.push(error.message));
    const m = tab.locator('main');
    const on = {
      title:(name, timeout = 12000) => m.getByRole('heading', {level:1, name, exact:typeof name === 'string'}).waitFor({timeout}),
      link:name => m.getByRole('link', {name, exact:typeof name === 'string'}),
      button:name => m.getByRole('button', {name, exact:typeof name === 'string'}),
      route:async () => new URL(tab.url()).hash.slice(1).split('?')[0],
      say:async sentence => {
        await tab.goto(base);
        await tab.locator('#entry-title').waitFor();
        await m.getByRole('textbox', {name:'想設計什麼空間？', exact:true}).fill(sentence);
        await on.button('送出').click();
        await tab.waitForFunction(() => /^#(space|generating|result)\?/.test(location.hash));
      },
      // The sentence opens the 3D; its 「修改空間」 panel takes the sizes and 「套用」 redraws in place (#81 D3).
      toSizes:async () => {
        await tab.waitForFunction(() => location.hash.startsWith('#result?'), null, {timeout:15000});
        await m.getByRole('button', {name:'修改空間', exact:true}).click();
        await tab.locator('.space-edit-panel[open]').waitFor();
      },
      drawPlan:async () => {
        await tab.locator('.space-edit-panel[open]').getByRole('button', {name:'套用', exact:true}).click();
        await tab.locator('.space-edit-panel').waitFor({state:'detached'});
        assert.ok((await tab.url()).includes('#result?'));
      },
      subscribe:async () => { await on.link('解鎖完整設計').click(); await on.link('看方案').click(); },
    };
    await on.say('客廳要安靜，白色和木頭');
    await on.toSizes();
    await tab.locator('.space-edit-panel').getByLabel('長（公尺）').fill('5.64');
    await tab.locator('.space-edit-panel').getByLabel('寬（公尺）').fill('4.74');
    await on.drawPlan();
    await on.title(/^客廳・/, 12000);
    const home = projectOf(tab);
    await on.subscribe();
    await on.title('選一個方案');
    return {profile, tab, tabErrors, m, on, home};
    };
    const {profile, tab, tabErrors, m, on, home} = await freshProfile();
    await on.button('年繳').click();
    await on.button('試玩進階').click();
    // H1: the account step names the design the person just made.
    await on.title('先建立帳號，再升級');
    assert.equal(await on.route(), 'signup');
    await m.getByText('進階方案・第 1 步／2', {exact:true}).waitFor();
    const carried = await m.locator('.paid-step-carry strong').textContent() + ' ' + await m.locator('.paid-carry-detail').textContent();
    assert.match(carried, /^客廳・靜謐橡木 .+萬・5\.64 × 4\.74 公尺$/, 'H1 帶進帳號的是剛做的設計：' + carried);
    for (const name of ['用 LINE 繼續', '用 Google 繼續', '用 Email 繼續']) await on.button(name).waitFor();
    // Back from H1 is the plan tab of the same home, with the billing cycle as it was left.
    await on.link('回方案').click();
    await on.title('選一個方案');
    assert.equal(projectOf(tab), home);
    assert.equal(await on.button('年繳').getAttribute('aria-pressed'), 'true', '回到方案頁時保留年繳');
    await on.button('試玩進階').click();
    await on.title('先建立帳號，再升級');
    // The sign-in cannot be stored: nothing says signed in, H1 stays for another try and H2 stays closed.
    await tab.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      window.__put = put;
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === 'meta') throw new DOMException('full', 'QuotaExceededError');
        return put.apply(this, args);
      };
    });
    await on.button('用 LINE 繼續').click();
    await m.locator('.paid-step-status[role=alert]').getByText('作品還沒帶進帳號').waitFor();
    assert.doesNotMatch(await m.innerText(), /已登入/);
    assert.equal(await m.locator('.claim-failed').count(), 0);
    assert.equal(await m.getByRole('alert').count(), 1);
    const retryClaim = on.button('再試一次');
    assert.equal(await m.locator('.paid-step-choices button').count(), 1);
    await retryClaim.click();
    await retryClaim.waitFor(); // still out of space, stays in H1 with one retry
    assert.equal(await on.route(), 'signup');
    await on.link('回方案').click();
    await on.title('選一個方案');
    await on.button('試玩進階').click();
    await on.title('先建立帳號，再升級');   // not H2: the claim was never stored
    await tab.goto(base + '#checkout?project=' + home);
    await on.title('先建立帳號，再升級');
    assert.equal((await tab.evaluate(id => window.draftStore.read(id), home))?.claimed ?? false, false, '認領沒存成時作品仍未認領');
    await on.button('用 LINE 繼續').click();
    await retryClaim.waitFor();
    await tab.evaluate(() => { IDBObjectStore.prototype.put = window.__put; });
    await retryClaim.click();
    // H2: checkout. The choices made here survive going back and forth.
    await on.title('付款');
    assert.equal(await on.route(), 'checkout');
    await m.getByText('進階方案・第 2 步／2', {exact:true}).waitFor();
    assert.match(await m.locator('.paid-plan-row').innerText(), /進階\s*年繳/);
    await m.getByRole('radio', {name:'LINE Pay'}).check();
    // 「D2 延伸：單選膠囊」: the chosen way to pay is the white capsule in ink at 600, the others transparent at 400.
    const methods = await m.locator('.paid-board .paid-step-methods label').evaluateAll(labels => labels.map(label => {
      const style = getComputedStyle(label);
      return {text:label.innerText.trim(), checked:label.querySelector('input').checked, look:[style.backgroundColor, style.color, style.fontWeight]};
    }));
    assert.ok(methods.length > 1, 'H2 有好幾種付款方式');
    for (const item of methods) assert.deepEqual(item.look, item.checked ? ['rgb(255, 255, 255)', 'rgb(31, 29, 26)', '600'] : ['rgba(0, 0, 0, 0)', 'rgb(31, 29, 26)', '400'],
      'H2 付款方式「' + item.text + '」' + (item.checked ? '（選中，白膠囊）' : '（沒選）'));
    assert.deepEqual(methods.filter(item => item.checked).map(item => item.text), ['LINE Pay']);
    await m.getByRole('checkbox', {name:'電子發票（示意）'}).uncheck();
    await on.link('回方案').click();   // NU2: back from H2 is the plans
    await on.title('選一個方案');
    assert.equal(projectOf(tab), home);
    await tab.goBack();
    await on.title('付款');
    assert.equal(await m.getByRole('radio', {name:'LINE Pay'}).isChecked(), true, '付款方式保留');
    assert.equal(await m.getByRole('checkbox', {name:'電子發票（示意）'}).isChecked(), false, '發票設定保留');
    await tab.reload();
    await on.title('付款');
    assert.equal(await m.getByRole('radio', {name:'LINE Pay'}).isChecked(), true, '重新整理後付款方式仍保留');
    // After the reload 「回方案」 still leads to the plans of this home.
    assert.equal(new URL(await on.link('回方案').evaluate(node => node.href)).hash, '#pricing?project=' + home, '重新整理後回方案仍是同案的方案');
    // Leaving H2 leaves the home as it was: not opened.
    await on.link('回方案').click();
    await on.title('選一個方案');
    assert.equal(projectOf(tab), home);
    await tab.goto(base + '#edit?project=' + home);
    await tab.waitForFunction(() => document.body.dataset.page);
    assert.equal(await tab.evaluate(() => document.body.dataset.page), 'unlock', '取消後沒有解鎖：編輯頁網址仍顯示解鎖說明');
    // Signed in already: the plans lead straight to H2. Confirming sends nothing outside this site.
    await tab.goto(base + '#pricing?project=' + home + '&from=layout-preview');
    await on.button('試玩進階').click();
    await on.title('付款');
    const outside = [];
    const watch = request => { if (!request.url().startsWith(base) && !request.url().startsWith('data:') && !request.url().startsWith('blob:')) outside.push(request.method() + ' ' + request.url()); };
    const posts = [];
    const watchPosts = request => { if (request.method() !== 'GET') posts.push(request.method() + ' ' + request.url()); };
    tab.on('request', watch); tab.on('request', watchPosts);
    await on.button('開啟進階試玩，開始編輯').click();
    // C2: the address is the editor of the same home, with the "opened" layer on top.
    await tab.waitForFunction(() => location.hash.startsWith('#edit?'));
    assert.equal(projectOf(tab), home);
    const layer = tab.locator('.opened-layer');
    await layer.getByRole('heading', {name:'已打開', exact:true}).waitFor();
    const shownAt = Date.now();   // timed from when the layer is seen, before the checks below take their time
    assert.deepEqual(await layer.locator('.feature-list b').allTextContents(), ['自己動手改', '詳細風水規劃', '完整施工平面圖']);
    assert.equal(await layer.locator('.feature-list').getByText('已開啟', {exact:true}).count(), 3);
    await on.title('編輯客廳');   // the editor is underneath, not a separate tab
    // It goes by itself after three seconds.
    await layer.waitFor({state:'detached', timeout:6000});
    const lasted = Date.now() - shownAt;
    assert.ok(lasted >= 1500 && lasted <= 5000, '「已打開」約 3 秒後自動關閉（實際 ' + lasted + ' ms）');
    tab.off('request', watch); tab.off('request', watchPosts);
    assert.deepEqual(outside, [], '示意付款不可對外送出任何請求');
    assert.deepEqual(posts.filter(entry => !/\/api\/(curate-space|edit-room|design-proposal)/.test(entry)), [], '示意付款不送出付款請求');
    // A reload of the editor does not show the layer again.
    await tab.reload();
    await on.title('編輯客廳');
    assert.equal(await tab.locator('.opened-layer').count(), 0);
    // The editor names the style the way every other tab does.
    assert.match(await m.locator('.style-badge strong').textContent(), /^靜謐橡木$/, '編輯頁的風格名稱和其他頁一致');
    // The style library's own names stay choices in the 風格 tab; what the room is called is the homeowner's look.
    await panelTab('風格', m);
    assert.match(await m.locator('.style-head strong').textContent(), /^靜謐橡木/, '風格分頁的目前風格也是同一個名稱');
    assert.equal(await m.getByLabel('換整個風格').evaluate(node => node.selectedOptions[0].textContent), '靜謐橡木（目前）');
    // On a phone the 3D hint speaks of fingers, not of a wheel or keys.
    if (mobile) {
      const hint = await m.locator('.edit-3d-hint').textContent();
      assert.doesNotMatch(hint, /滾輪|R 旋轉|Delete|右鍵/, '手機的 3D 說明用觸控手勢：' + hint);
      assert.match(hint, /雙指|單指|長按/);
    }
    assert.deepEqual(tabErrors, []);
    await profile.close();
    // Another transaction holds the store, so the claim waits behind it until window.__hold is cleared.
    const holdStore = tab => tab.evaluate(() => new Promise((resolve, reject) => {
      const open = indexedDB.open('interior-design.drafts');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result, tx = db.transaction(['projects', 'meta'], 'readwrite'), store = tx.objectStore('meta');
        window.__hold = true;
        const spin = () => { if (window.__hold) store.get('hold').onsuccess = spin; };
        spin();
        tx.oncomplete = () => db.close();
        resolve();
      };
    }));
    // An old bookmark of a home that is not on this device, opened in the same tab while the sign-in of another
    // home is still being stored: address, page and the ways to recover stay with the bookmark.
    {
      const {profile, tab, tabErrors, m, on, home} = await freshProfile();
      await on.button('試玩進階').click();
      await on.title('先建立帳號，再升級');
      await tab.evaluate(() => window.draftStore.idle());
      await holdStore(tab);
      await on.button('用 LINE 繼續').click();
      await m.getByText('正在把這台裝置的作品帶進帳號…', {exact:true}).waitFor();
      const missing = 'p-old-bookmark';
      await tab.evaluate(target => { location.hash = target; }, '#project?project=' + missing);
      await on.title('找不到這個草稿');
      await tab.evaluate(() => { window.__hold = false; });
      await tab.waitForFunction(id => window.draftStore.read(id).then(project => project?.claimed === true), home);
      await tab.evaluate(() => window.draftStore.idle());
      await tab.waitForTimeout(300);
      const stays = async when => {
        assert.equal(new URL(tab.url()).hash, '#project?project=' + missing, when + '網址留在舊書籤');
        await on.title('找不到這個草稿');
        assert.equal(await m.locator('.paid-step').count(), 0, when + '沒有被帶到另一個家的結帳');
      };
      await stays('登入存好後，');
      await on.button('重試載入草稿').click();
      await tab.evaluate(() => window.draftStore.idle());
      await stays('重試載入後，');
      assert.match(new URL(await on.link('查看我的家').evaluate(node => node.href)).hash, /^#homes\b/);
      assert.deepEqual(tabErrors, []);
      await profile.close();
    }
    // A blocked write can stay pending without rejecting. Reloading must recover the same signup.
    {
      const {profile, tab, m, on, home} = await freshProfile();
      await on.button('試玩進階').click();
      await on.title('先建立帳號，再升級');
      await tab.evaluate(() => window.draftStore.idle());
      await holdStore(tab);
      await on.button('用 Google 繼續').click();
      const retry = m.getByRole('button', {name:'重新載入再試一次'});
      await retry.waitFor({timeout:15000});
      await retry.click();
      await on.title('先建立帳號，再升級');
      assert.equal(projectOf(tab), home);
      await on.button('用 Google 繼續').click();
      await on.title('付款');
      assert.equal(projectOf(tab), home);
      await profile.close();
    }
    // A different tab can keep its transaction alive across a reload of the signup page.
    {
      const {profile, tab, m, on, home} = await freshProfile();
      await on.button('試玩進階').click();
      await on.title('先建立帳號，再升級');
      await tab.evaluate(() => window.draftStore.idle());
      const holder = await profile.newPage();
      await holder.goto(base + 'oak.css');
      await holdStore(holder);
      await on.button('用 Google 繼續').click();
      await m.getByRole('button', {name:'重新載入再試一次'}).click({timeout:15000});
      await on.title('正在載入這個設計');
      await m.getByRole('status').filter({hasText:'請關閉其他設計分頁後重試'}).waitFor();
      assert.ok(await m.getByRole('button', {name:'重新載入再試一次'}).isEnabled());
      assert.equal(projectOf(tab), home);
      await holder.close();
      await on.title('先建立帳號，再升級');
      await on.button('用 Google 繼續').click();
      await on.title('付款');
      assert.equal(projectOf(tab), home);
      await profile.close();
    }
    // Leaving while the sign-in is still being stored: the person stays where 「回方案」 took them.
    {
      const {profile, tab, tabErrors, m, on, home} = await freshProfile();
      await on.button('試玩進階').click();
      await on.title('先建立帳號，再升級');
      await tab.evaluate(() => window.draftStore.idle());
      await holdStore(tab);
      await on.button('用 LINE 繼續').click();
      await m.getByText('正在把這台裝置的作品帶進帳號…', {exact:true}).waitFor();
      await on.link('回方案').click();
      await on.title('選一個方案');
      await tab.evaluate(() => { window.__hold = false; });
      await tab.waitForFunction(id => window.draftStore.read(id).then(project => project?.claimed === true), home);
      await tab.evaluate(() => window.draftStore.idle());
      await tab.waitForTimeout(300);
      assert.equal(await tab.evaluate(() => document.body.dataset.page), 'pricing', '離開後，稍後存好的登入不會把人帶去付款');
      await on.title('選一個方案');
      assert.equal(projectOf(tab), home);
      assert.deepEqual(tabErrors, []);
      await profile.close();
    }
  });

  await step('S5 付費示意：按「開始編輯」立即關掉「已打開」', async () => {
    await say('書房要有整面書牆');
    await toSizes();
    await drawPlan();
    await subscribe();
    await openPaid({closeLayer:false});
    const layer = page.locator('.opened-layer');
    // Timed inside the page, from the click to the layer leaving the document: the time the test itself needs to
    // find and click the button (long on a busy runner) is not part of what the person sees.
    await page.evaluate(() => {
      const shown = document.querySelector('.opened-layer');
      window.openedLayerTimes = {};
      shown.addEventListener('click', () => { window.openedLayerTimes.clicked ??= performance.now(); }, true);
      new MutationObserver(() => { if (!shown.isConnected) window.openedLayerTimes.gone ??= performance.now(); }).observe(shown.parentNode, {childList:true});
    });
    await layer.getByRole('button', {name:'開始編輯', exact:true}).click();
    await layer.waitFor({state:'detached', timeout:5000});
    const times = await page.evaluate(() => window.openedLayerTimes);
    assert.ok(times.clicked != null && times.gone != null, '按鈕有被按到，覆蓋層有被移除');
    assert.ok(times.gone - times.clicked < 200, '按下後立即消失（頁面內量到 ' + Math.round(times.gone - times.clicked) + ' ms）');
    await title('編輯書房');   // the editor underneath is usable right away
  });

  await step('S5 同案入口：編輯頁可到這個家的家具與材質、換完回同案編輯，也可回這個家；「我的家」的家具連到自己的家', async () => {
    await say('客廳要安靜，白色和木頭');
    await toSizes();
    await drawPlan();
    await title(/^客廳・/, 12000);
    const home = projectOf(page);
    await subscribe();
    await openPaid();
    await title('編輯客廳');
    // From the editor, by a link on the page, to this home's furniture list.
    const homeLinks = main.getByRole('navigation', {name:'這個家', exact:true});
    await homeLinks.getByRole('link', {name:'這個家的家具與材質', exact:true}).click();
    await title('單椅的規格示例', 15000);
    assert.equal(await route(), 'materials');
    assert.equal(projectOf(page), home, '家具與材質是同一個家，不是範例');
    const swap = main.getByRole('group', {name:'換一款'}).getByRole('button', {name:/^省一點：換成/});
    await swap.waitFor({timeout:15000});
    await swap.click();
    await main.locator('.materials-note').waitFor();
    const chosen = (await storedView(page, home)).draft.edits.curatedItems.find(item => item.slotId === 'chair');
    assert.ok(chosen, '換的商品存在這個家');
    // Both ways back lead to the editor of the same home, with the product in it.
    assert.equal(new URL(await main.locator('.addon-bar .back-link').evaluate(node => node.href)).hash, '#edit?project=' + home);
    await link('換好了，回編輯').click();
    await title('編輯客廳');
    assert.equal(projectOf(page), home);
    await main.locator('.edited-rows').getByText('換成試用商品 ' + chosen.name, {exact:false}).waitFor();
    // And from the editor to this home's overview.
    await homeLinks.getByRole('link', {name:'這個家的總覽', exact:true}).click();
    assert.equal(await route(), 'project');
    assert.equal(projectOf(page), home);
    // The address changes at once; the overview draws on the hashchange that follows. Wait for it, or the furniture
    // list below still sees the editor as the page it came from and offers 「換好了，回編輯」.
    await page.waitForFunction(() => document.body.dataset.page === 'project');
    // Opened from this home (not from the editor), the furniture list goes back to the result, as before.
    await page.goto(base + '#materials?project=' + home);
    await title('單椅的規格示例', 15000);
    await link('換好了，更新報價').waitFor();
    // 「我的家」: the home's card leads back into this home, where it was left (not to an example).
    await page.goto(base + '#homes');
    const card = main.locator('.home-project').filter({has:page.locator('a[href*="project=' + home + '"]')}).first();
    assert.equal(await card.locator('.pill').textContent(), '編輯中');
    await card.locator('a.home-project-link').click();
    await page.waitForFunction(id => !location.hash.startsWith('#homes') && location.hash.includes('project=' + id), home);
    // A newer home exists, but the one opened last is listed first, also after a reload.
    await say('臥室要好睡');
    const newer = projectOf(page);
    assert.notEqual(newer, home);
    await page.goto(base + '#project?project=' + home);
    await page.waitForFunction(() => document.body.dataset.page === 'project');
    await settled(page);
    await page.goto(base + '#homes');
    const firstCard = async () => new URLSearchParams((await main.locator('.recent-homes a.home-project-link').first().getAttribute('href')).split('?')[1]).get('project');
    assert.equal(await firstCard(), home, '最後開的家排第一');
    await page.reload();
    await main.locator('.recent-homes a.home-project-link').first().waitFor();
    assert.equal(await firstCard(), home, '重新整理後仍是最後開的家排第一，不是最新建的家');
  });

  await step('WP4 我的家（G3／G4）：新的家從入口開始、已解鎖的家加一個空間、點卡進到這個家再回原處、收藏可加可取消且重開還在', async () => {
    await page.goto(base + '#homes');
    await title('我的家');
    assert.equal(await main.locator('a.dash-new-btn').getAttribute('href'), '#entry', '新的家從入口（平面圖或說一句）開始');
    const paidCard = main.locator('.recent-homes .home-project').filter({has:page.locator('.pill', {hasText:'編輯中'})}).first();
    const paidHome = await paidCard.count() ? new URLSearchParams((await paidCard.locator('a.home-project-link').getAttribute('href')).split('?')[1]).get('project') : null;
    assert.ok(paidHome, 'an unlocked home of the steps before is listed as 編輯中');
    // The card opens the home (G4); there 「＋ 加一個空間」 puts one more room into it, the old rooms kept.
    await paidCard.locator('a.home-project-link').click();
    await page.waitForFunction(id => location.hash === '#home?project=' + id, paidHome);
    const roomsBefore = (await stored(page, paidHome)).draft.spaces.map(space => space.name);
    assert.deepEqual(await main.locator('.home-room-card b').allTextContents(), roomsBefore.filter(Boolean));
    await main.locator('.home-room-add').click();
    await main.getByRole('group', {name:'什麼空間'}).getByRole('button', {name:'臥室', exact:true}).click();
    await main.getByLabel('空間名稱').fill('客房');
    await button('建立，填尺寸').click();
    await title(/有多大？$/);
    assert.equal(projectOf(page), paidHome);
    assert.deepEqual((await stored(page, paidHome)).draft.spaces.map(space => space.name), [...roomsBefore, '客房']);
    // Use a dedicated study for the free-home and reference-cover assertions, independent of the earlier scenarios.
    await say('我想設計一間書房', base + '?flow=classic#entry');
    await title(/^書房・/, 15000);
    const id = projectOf(page);
    const study = await stored(page, id);
    assert.equal(study.draft.spaces[0].room, 6, '明確建立書房測試案');
    // A free home: no room can be added before it is unlocked; the place says so and leads to unlocking.
    await page.goto(base + '#homes');
    const freeCard = main.locator('.recent-homes .home-project').filter({has:page.locator('a[href="#home?project=' + id + '"]')});
    assert.equal(await freeCard.locator('.pill').textContent(), '免費預覽');
    await freeCard.locator('a.home-project-link').click();
    await page.waitForFunction(home => location.hash === '#home?project=' + home, id);
    assert.equal(await main.locator('a.home-room-add').getAttribute('href'), '#unlock?project=' + id);
    if (!mobile) await main.locator('.home-versions').getByText(/解鎖後，每次修改都會自動存一版/).waitFor();
    await main.locator('.home-version.current').getByText('目前版本', {exact:true}).waitFor();
    await main.locator('.home-room-card').first().click();
    await page.waitForFunction(home => !location.hash.startsWith('#home?') && new URLSearchParams(location.hash.split('?')[1]).get('project') === home, id);
    assert.equal(projectOf(page), id, '空間卡回到同一個家上次的地方');
    // 收藏 is written on this device: it survives a reload and can be taken out again.
    await page.evaluate(() => localStorage.removeItem('interior-design.favorites.v1'));
    await page.goto(base + '#materials?project=oak');
    await title('單椅的規格示例', 15000);
    const heart = main.locator('.favorite-toggle');
    assert.equal(await heart.getAttribute('aria-pressed'), 'false');
    await heart.click();
    assert.equal(await heart.getAttribute('aria-pressed'), 'true');
    await page.reload();
    await title('單椅的規格示例', 15000);
    assert.equal(await main.locator('.favorite-toggle').getAttribute('aria-pressed'), 'true', '重開還在');
    assert.ok(!(await stored(page, 'oak')), '收藏範例不會變成自己的草稿');
    await page.goto(base + '#homes?section=favorites');
    const favorite = main.locator('#dash-favorites .favorite-card');
    assert.equal(await favorite.count(), 1);
    assert.match(await favorite.innerText(), /椅/);
    const favoritePicture = favorite.locator('.home-project-visual img');
    if (await favoritePicture.count()) assert.equal(await favoritePicture.evaluate(node => getComputedStyle(node).objectFit), 'contain', '收藏卡樣式不變');
    await favorite.getByRole('button', {name:/^取消收藏/}).click();
    await main.getByRole('heading', {name:'還沒有收藏', exact:true}).waitFor();
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('interior-design.favorites.v1'))), []);
    assert.ok(paidHome, 'the paid home of the step before is here');
    // The updated homes design uses a shorter frame on phones; the reference fills it and the 3D image stays whole.
    const coverRatio = mobile ? 2.4 : 2.06;   // NU3: cards of 290 with a 351×170 picture
    const cardOf = homeId => main.locator('.recent-homes .home-project').filter({has:page.locator('a[href*="project=' + homeId + '"]')});
    const coverOf = homeId => cardOf(homeId).locator('.home-project-visual');
    const coverFacts = homeId => coverOf(homeId).evaluate(visual => {
      const picture = visual.querySelector('img'), frame = visual.getBoundingClientRect(), box = picture.getBoundingClientRect();
      return {cover:visual.dataset.cover, fit:getComputedStyle(picture).objectFit, position:getComputedStyle(picture).objectPosition,
        tag:visual.querySelector('.home-project-tag')?.textContent, alt:picture.alt, ratio:Math.round(frame.width / frame.height * 100) / 100,
        fills:Math.abs(box.width - frame.width) < 1 && Math.abs(box.height - frame.height) < 1, loaded:picture.complete && picture.naturalWidth > 0};
    });
    const square3d = await page.evaluate(() => { const canvas = Object.assign(document.createElement('canvas'), {width:300, height:300});
      const context = canvas.getContext('2d'); context.fillStyle = '#5f7a6a'; context.fillRect(0, 0, 300, 300); return canvas.toDataURL('image/png'); });
    for (const homeId of [paidHome, id]) await rawStore(page, {remove:'home-cover|' + homeId}, 'meta');
    await page.evaluate(([withPicture, without, picture]) => {
      for (const id of [withPicture, without]) localStorage.removeItem('interior-design.thumb.v2:' + id);
      localStorage.setItem('interior-design.thumb.v1:' + withPicture, picture);
      localStorage.removeItem('interior-design.thumb.v1:' + without);
    }, [paidHome, id, square3d]);
    await page.goto(base + '#homes');
    await title('我的家');
    await coverOf(paidHome).getByText('你的 3D', {exact:true}).waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('.recent-homes img')].every(node => node.complete));
    assert.match(await coverOf(id).locator('img').getAttribute('src'), /study-bedroom-finished\.jpg$/, '先選的房型決定參考圖');
    const referenceCover = await coverFacts(id);
    assert.deepEqual([referenceCover.cover, referenceCover.fit, referenceCover.position, referenceCover.tag, referenceCover.alt, referenceCover.ratio, referenceCover.fills, referenceCover.loaded],
      ['reference', 'cover', '50% 50%', '風格參考圖', study.name + '・風格參考圖', coverRatio, true, true], '參考圖填滿圖框、置中不變形並標示：' + JSON.stringify(referenceCover));
    const ownCover = await coverFacts(paidHome);
    assert.deepEqual([ownCover.cover, ownCover.fit, ownCover.tag, ownCover.ratio, ownCover.loaded], ['3d', 'contain', '你的 3D', coverRatio, true], '3D 封面完整並標示來源：' + JSON.stringify(ownCover));
    assert.equal(await main.getByText('還沒看過 3D').count(), 0, '不再說還沒看過 3D');
    // A saved picture that cannot be read (an older, broken one) shows the reference with its label.
    await page.evaluate(withPicture => localStorage.setItem('interior-design.thumb.v1:' + withPicture, 'data:image/png;base64,AAAA'), paidHome);
    await page.reload();
    await title('我的家');
    await page.waitForFunction(id => document.querySelector('.recent-homes a[href*="project=' + id + '"]')?.closest('.home-project').querySelector('.home-project-visual').dataset.cover === 'reference', paidHome);
    assert.equal((await coverFacts(paidHome)).tag, '風格參考圖');
    // The card links still work with the new covers (NU3 lists every home; there are no status filters).
    assert.equal(await cardOf(paidHome).count(), 1);
    assert.equal(await cardOf(id).count(), 1);
    await page.evaluate(withPicture => localStorage.removeItem('interior-design.thumb.v1:' + withPicture), paidHome);
    const DAY = 86400000;
    // Review 6: a card resumes on the 3D or the editor, not on the drawings browsed after the editor.
    await page.goto(base + '#edit?project=' + paidHome);
    await page.waitForFunction(() => document.body.dataset.page === 'edit');
    await page.goto(base + '#drawings?project=' + paidHome);
    await page.waitForFunction(() => document.body.dataset.page === 'drawings');
    await page.goto(base + '#home?project=' + paidHome);
    assert.equal(new URL(await main.locator('.home-room-card').first().evaluate(node => node.href)).hash, '#edit?project=' + paidHome, '續開回編輯器，不是施工圖');
    await page.goto(base + '#project?project=' + paidHome);
    await page.waitForFunction(() => document.body.dataset.page === 'project');
    await page.goto(base + '#home?project=' + paidHome);
    assert.equal(new URL(await main.locator('.home-room-card').first().evaluate(node => node.href)).hash, '#project?project=' + paidHome, '最後看的是 3D 就回 3D');
    // Review 8: 「…改過」 is when the design changed; opening the home and looking around does not renew it.
    const record = await stored(page, paidHome);
    const older = {...record.draft, editedAt:Date.now() - 3 * DAY};
    delete older.quoteKeysById;
    delete older.livingRoomId;
    for (const room of older.spaces) delete room.id;
    await rawStore(page, {put:{...record, draft:older}});
    await page.goto(base + '#homes');
    await page.reload();
    await title('我的家');
    assert.match(await cardOf(paidHome).locator('.home-project-time').textContent(), /・3 天前改過$/);
    await page.goto(base + '#project?project=' + paidHome);
    await page.waitForFunction(() => document.body.dataset.page === 'project');
    await settled(page);
    await page.goto(base + '#homes');
    assert.match(await cardOf(paidHome).locator('.home-project-time').textContent(), /・3 天前改過$/, '只看沒改不算編輯');
    // Review 7: a picture whose home is gone is removed; the homes still stored keep theirs.
    await page.evaluate(([kept]) => {
      localStorage.setItem('interior-design.thumb.v1:demo-gone-0000000000', 'data:image/jpeg;base64,AAAA');
      localStorage.setItem('interior-design.thumb.v1:' + kept, 'data:image/jpeg;base64,AAAA');
    }, [id]);
    await page.reload();
    await title('我的家');
    await settled(page);
    assert.deepEqual(await page.evaluate(([kept]) => [localStorage.getItem('interior-design.thumb.v1:demo-gone-0000000000'), Boolean(localStorage.getItem('interior-design.thumb.v1:' + kept))], [id]), [null, true]);
  });

  await step('房間身分：同案第二個客廳與同名房各自的家具與報價勾選，改名、復原、重開與舊案都不串', async () => {
    await page.emulateMedia({reducedMotion:'reduce'});
    await say('客廳要安靜，白色和木頭');
    await toSizes();
    await (await sizeForm()).getByLabel('長（公尺）').fill('5.6');
    await (await sizeForm()).getByLabel('寬（公尺）').fill('4.7');
    await drawPlan();
    const home = projectOf(page);
    // The first living room: 地坪 unticked in its estimate, and (after unlocking) its chair changed to 墨綠.
    const floorTicked = async () => {
      await main.locator('.focus-result-info > summary').click();
      await button('看報價明細').click();
      const ticked = await main.getByRole('dialog', {name:'報價明細'}).getByRole('checkbox', {name:'地坪'}).isChecked();
      await button('‹ 回 3D').click();
      await main.locator('.focus-result-info > summary').press('Escape');
      return ticked;
    };
    await main.locator('.focus-result-info > summary').click();
    await button('看報價明細').click();
    await main.getByRole('dialog', {name:'報價明細'}).getByRole('checkbox', {name:'地坪'}).uncheck();
    await button('‹ 回 3D').click();
    await subscribe();
    await openPaid();
    await pickPiece('單椅');
    await main.getByRole('group', {name:'單椅的材質'}).getByRole('button', {name:/^墨綠絨布/}).click();
    let saved = (await stored(page, home)).draft;
    const firstId = saved.spaces[0].id;
    assert.ok(firstId, '每個房間有自己的 id');
    assert.equal(saved.livingRoomId, firstId);
    assert.equal(saved.chairChanged, true);
    // Two more living rooms in the same paid home: one under another name, one under the same name 「客廳」.
    for (const name of ['樓上客廳', '']) {
      // G4: 「＋ 加一個空間」 on the home's own page puts one more room into this unlocked home.
      await page.goto(base + '#home?project=' + home);
      await main.locator('.home-room-add').click();
      if (name) await main.getByLabel('空間名稱').fill(name);
      await button('建立，填尺寸').click();
      await title(/有多大？$/);
      assert.equal(projectOf(page), home);
    }
    saved = (await stored(page, home)).draft;
    assert.deepEqual(saved.spaces.map(space => space.name), ['客廳', '樓上客廳', '客廳']);
    assert.equal(new Set(saved.spaces.map(space => space.id)).size, 3, '同名房也有不同的 id');
    // Each room opened in the editor and on its 3D page: only the first one has the chair change and the unticked floor.
    const openRoom = async index => {
      await page.goto(base + '#edit?project=' + home);
      await title(/^編輯/);
      await main.getByLabel('換房間').selectOption(String(index));
      await title(/^編輯/);
      await settled(page);
    };
    const chairChanged = () => main.locator('.edited-rows li').filter({hasText:'單椅'}).count();
    const roomResult = async () => {
      await link('看成品頁（3D 與報價）').click();
      await page.waitForFunction(() => location.hash.startsWith('#result?'));
      await main.locator('.focus-result-info > summary').waitFor({timeout:15000});
    };
    for (const [index, chair, floor] of [[0, 1, false], [1, 0, true], [2, 0, true]]) {
      await openRoom(index);
      assert.equal(await chairChanged(), chair, '第 ' + (index + 1) + ' 間的單椅' + (chair ? '有' : '沒有') + '換款');
      await roomResult();
      assert.equal(await floorTicked(), floor, '第 ' + (index + 1) + ' 間的地坪' + (floor ? '仍勾選' : '已取消'));
    }
    // 復原 in the first room undoes its own step, also after rooms were added after it.
    await openRoom(0);
    await button('復原上一步').click();
    assert.equal(await chairChanged(), 0);
    saved = (await stored(page, home)).draft;
    assert.equal(saved.chairChanged, false, '復原回到第一間');
    assert.ok(saved.spaces.slice(1).every(space => !space.colourways), '其他客廳沒有被復原改到');
    await openAdd();
    await button('＋ 立燈').click();
    await openRoom(1);
    const downstairs = (await storedView(page, home)).draft.edits;
    assert.ok(downstairs.added.length > 0);
    await pickPiece('單椅');
    await button('位置').click();
    await button('旋轉 90°').click();
    await button('還原這件的位置').click();
    saved = (await storedView(page, home)).draft;
    assert.equal(saved.spaces[1].edits.rotations.chair, undefined);
    assert.deepEqual(saved.edits, downstairs);
    await button('旋轉 90°').click();
    await pickPiece('地毯');
    await button('尺寸').click();
    await button('寬（左右）減 10 公分').click();
    await button('還原原本的尺寸').click();
    saved = (await storedView(page, home)).draft;
    assert.equal(saved.spaces[1].edits.sizes.rug, undefined);
    assert.ok(saved.spaces[1].edits.rotations.chair);
    assert.deepEqual(saved.edits, downstairs);
    const freshTab = await context.newPage();
    try {
      await freshTab.goto(base + '#homes');
      await freshTab.locator('a.home-project-link[href*="project=' + home + '"]').first().click();
      await freshTab.locator('main .home-room-card').first().click();
      await freshTab.getByRole('heading', {name:/^編輯/}).waitFor();
      assert.equal(new URL(freshTab.url()).hash, '#edit?project=' + home);
    } finally { await freshTab.close(); }
    // Renamed and reopened: the edits and the tick stay with the room, not with its name.
    const record = await stored(page, home);
    await rawStore(page, {put:{...record, draft:{...record.draft, spaces:record.draft.spaces.map((space, index) =>
      index === 0 ? {...space, name:'一樓客廳'} : index === 2 ? {...space, name:'一樓客廳'} : space)}}});
    await page.goto(base + '#homes');
    await page.reload();
    await title('我的家');
    for (const [index, floor] of [[0, false], [2, true]]) {
      await openRoom(index);
      await roomResult();
      assert.equal(await floorTicked(), floor, '改名重開後第 ' + (index + 1) + ' 間的地坪');
    }

    // An older draft: rooms without ids, one set of living-room edits on the draft, ticks kept by name. They all go to the
    // first room of that name; the second 「客廳」 starts clean.
    // Older drafts are RoomState v1 (AD-102: this home's first room is v2 since its first change, so it is written back
    // as the v1 edits it reads as, without the v2 room's baseline and catalogue fields).
    const {editsBaseline, editsCreated, productColourways, ownSketches, catalogRevisionCreated, catalogRevisionSeen, v1Backup, ...older} = record.draft;
    const v1Edits = (await storedView(page, home)).draft.edits;
    delete v1Edits.v;
    const legacy = {...record, id:'demo-legacy-two-living', name:'舊的兩個客廳', draft:{...older, edits:{...v1Edits, v:1},
      spaces:record.draft.spaces.slice(0, 2).map(({id, colourways, edits, editsBaseline, editsCreated, productColourways, ...space}) => ({...space, name:'客廳'})),
      activeSpace:1, chairChanged:true, excludedQuoteKeys:{$set:[JSON.stringify(['客廳', 'floor'])]}, history:[], future:[]}};
    delete legacy.draft.livingRoomId;
    delete legacy.draft.quoteKeysById;
    await rawStore(page, {put:legacy});
    // First as before AD-102 (the conversion switched off): the v1 path draws the draft's edits in the first room.
    await page.evaluate(() => localStorage.setItem('interior-design.roomstate-v2.convert-on-open', 'off'));
    await page.goto(base + '#homes');
    await page.reload();
    await title('我的家');
    const legacyRoom = async index => {
      await page.goto(base + '#edit?project=demo-legacy-two-living');
      await title(/^編輯/);
      await main.getByLabel('換房間').selectOption(String(index));
      await title(/^編輯/);
    };
    for (const [index, chair, floor] of [[0, 1, false], [1, 0, true]]) {
      await legacyRoom(index);
      assert.equal(await chairChanged(), chair, '舊案第 ' + (index + 1) + ' 間的單椅');
      await roomResult();
      assert.equal(await floorTicked(), floor, '舊案第 ' + (index + 1) + ' 間的地坪');
    }
    // Then by default: opening converts the first room (its edits and the chair in 墨綠) and leaves the second clean.
    // 「你改過的」 starts from the converted room (D9 a), so the chair is checked in what was saved.
    await rawStore(page, {put:legacy});
    await page.evaluate(() => localStorage.removeItem('interior-design.roomstate-v2.convert-on-open'));
    await page.goto(base + '#homes');
    await page.reload();
    await title('我的家');
    for (const [index, floor] of [[0, false], [1, true]]) {
      await legacyRoom(index);
      assert.equal(await chairChanged(), 0, '舊案第 ' + (index + 1) + ' 間：轉換後「你改過的」從轉換後算起');
      await roomResult();
      assert.equal(await floorTicked(), floor, '舊案第 ' + (index + 1) + ' 間的地坪（轉換後）');
    }
    const converted = (await stored(page, 'demo-legacy-two-living')).draft;
    assert.equal(converted.edits.v, 2, '第 1 間轉成 v2');
    assert.deepEqual(converted.v1Backup.rooms.map(room => [room.spaceId, room.colourways?.chair]), [[converted.spaces[0].id, true]],
      '轉換的是第 1 間，單椅的墨綠跟著它');
    assert.ok(converted.edits.placements.some(p => p.selection?.finishOptionId?.endsWith('/green')), '第 1 間的單椅是墨綠');
    assert.ok(!converted.spaces[1].edits || converted.spaces[1].edits.v !== 2, '第 2 間沒有修改，維持 v1');
    await rawStore(page, {remove:'demo-legacy-two-living'});
  });

  await step('S5 說一句：放得下的房間，沙發真的往窗邊移 50 公分', async () => {
    await say('客廳要安靜，白色和木頭');
    await toSizes();
    await (await sizeForm()).getByLabel('長（公尺）').fill('5.6');
    await (await sizeForm()).getByLabel('寬（公尺）').fill('6.5');
    await drawPlan();
    await subscribe();
    await openPaid();
    await title('編輯客廳');
    await roomViewOf(main).getByRole('button', {name:'平面', exact:true}).click();
    const sofa = () => main.locator('.arrangement-stage [data-piece="sofa"]');
    const at = async () => [Number(await sofa().getAttribute('data-x')), Number(await sofa().getAttribute('data-z'))];
    const before = await at();
    await (await askBox()).fill('沙發往窗邊移 50 公分');
    await sendEdit();
    const preview = main.locator('.ai-preview');
    await preview.locator('button.primary').waitFor();
    assert.doesNotMatch(await preview.innerText(), /放不下/, '這個房間放得下，不用改放別處');
    await preview.locator('button.primary').click();
    const changes = main.locator('.edited-rows');
    await changes.getByText('已移動配置').waitFor();
    assert.match(await changes.locator('li').first().innerText(), /沙發/);
    const after = await at();
    assert.ok(Math.abs(after[0] - before[0]) < .001, '左右不動');
    assert.ok(Math.abs(before[1] - after[1] - .5) < .001, '沙發往窗邊移了 50 公分（實際 ' + Math.round((before[1] - after[1]) * 100) + ' 公分）');
    await changes.getByRole('button', {name:'復原：沙發', exact:true}).click();
    await page.waitForFunction(() => !document.querySelector('.edited-rows li'));
    assert.deepEqual(await at(), before, '復原回到原位');
  });

  if (mobile) await step('手機編輯 3D 縮放列及單椅款式副標', async () => {
    await say('我想設計霧灰客廳，霧灰沙發');
    await toSizes();
    await (await sizeForm()).getByLabel('長（公尺）').fill('7.2');
    await (await sizeForm()).getByLabel('寬（公尺）').fill('5.5');
    await drawPlan();
    await subscribe();
    await openPaid();
    const sizes = [{width:320,height:667}, {width:375,height:812}, viewport];
    try {
      const scene = main.locator('.edit-3d[data-ready]');
      await scene.waitFor({timeout:30000});
      const controls = scene.locator('.model-controls');
      for (const size of sizes) {
        await page.setViewportSize(size);
        const canvas = await scene.boundingBox();
        const bar = await controls.boundingBox();
        assert.ok(bar.x >= canvas.x + 7 && bar.x + bar.width <= canvas.x + canvas.width - 7,
          size.width + ' 縮放列左右保留畫布邊距');
        const help = controls.getByRole('button', {name:'3D 操作說明'});
        const expanded = await help.getAttribute('aria-expanded');
        await help.tap();
        assert.notEqual(await help.getAttribute('aria-expanded'), expanded);
      }
      const addFurniture = main.getByRole('button', {name:'加家具', exact:true});
      const picker = main.getByRole('dialog', {name:'加家具'});
      for (const size of sizes) {
        await page.setViewportSize(size);
        await addFurniture.tap();
        await picker.locator('.library-grid button').first().waitFor();
        assert.equal(await main.locator('.focus-flow-footer').isVisible(), false);
        const rows = await picker.locator('.library-grid button').evaluateAll(nodes => Array.from(new Set(nodes.filter(n => {
          const r = n.getBoundingClientRect();
          return r.top >= 0 && r.bottom <= innerHeight && n.contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height/2));
        }).map(n => Math.round(n.getBoundingClientRect().top)))));
        assert.ok(rows.length >= 2, size.width + ' 加家具首屏須有兩列完整可點品項');
        await picker.getByLabel('物件分類').selectOption({index:1});
        await picker.getByLabel('物件分類').selectOption('chair');
        await picker.getByRole('button', {name:'完成'}).tap();
      }
      await roomViewOf(main).getByRole('button', {name:'平面', exact:true}).click();
      const pieces = main.locator('.arrangement-stage [data-piece]');
      const initialPieces = await pieces.count();
      await addFurniture.tap();
      await picker.locator('.add-drawer summary').tap();
      await picker.getByRole('button', {name:'＋ 單椅', exact:true}).tap();
      await picker.waitFor({state:'detached'});
      assert.equal(await pieces.count(), initialPieces + 1);
      await main.getByRole('button', {name:'復原上一步'}).tap();
      assert.equal(await pieces.count(), initialPieces);
      await main.locator('.arrangement-stage [data-piece="chair"]').tap();
      const caption = main.locator('.option-card').getByText('目前的・示意', {exact:true}).first();
      for (const size of sizes) {
        await page.setViewportSize(size);
        const fits = await caption.evaluate(node => {
          const range = document.createRange();
          range.selectNodeContents(node);
          const lines = range.getClientRects();
          const card = node.closest('button').getBoundingClientRect();
          return lines.length === 1 && lines[0].left >= card.left && lines[0].right <= card.right;
        });
        assert.ok(fits, size.width + ' 款式副標須在卡片內完整顯示為一行');
      }
      await main.locator('.float-tools .swap-trigger').tap();
      const sheet = main.getByRole('dialog', {name:'單椅換款'});
      await sheet.waitFor();
      assert.equal(await main.locator('.focus-flow-footer').isVisible(), false);
      // AD-040: the chair has no other shape, so 換款 opens at the trial products (整件商品).
      assert.equal(await sheet.getByRole('button', {name:'整件商品'}).getAttribute('aria-pressed'), 'true');
      await sheet.getByRole('group', {name:'試用商品'}).locator('button').first().waitFor();
      const cards = await sheet.locator('.option-cards > *').evaluateAll(nodes => nodes.map(n => {
        const r = n.getBoundingClientRect();
        return {top:r.top,bottom:r.bottom,hit:n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
      }));
      const visibleRows = new Set(cards.filter(c => c.hit && c.top >= 0 && c.bottom <= viewport.height).map(c => Math.round(c.top)));
      assert.ok(visibleRows.size >= 2, '直接看得到至少兩列完整選項');
      await sheet.getByRole('button', {name:'整件商品'}).tap();
      await sheet.getByRole('group', {name:'試用商品'}).locator('button').first().waitFor();
      await sheet.getByRole('button', {name:'款式', exact:true}).tap();
      // AD-040: the chair has one shape; its 款式 says so and offers the library, never the fabrics (those are 換材質).
      await sheet.getByText('單椅目前沒有其他款式。', {exact:false}).waitFor();
      assert.equal(await sheet.getByRole('button', {name:/絨布/}).count(), 0, '換一款不列布料');
      await sheet.getByRole('button', {name:'完成'}).tap();
      await main.locator('.float-tools').getByRole('button', {name:'更多…'}).tap();
      await main.getByRole('menuitem', {name:'換一款…'}).tap();
      await sheet.waitFor();
      assert.equal(await main.locator('.focus-flow-footer').isVisible(), false);
      await sheet.locator('.option-card[aria-pressed="false"]:enabled').first().tap();
      await sheet.waitFor({state:'detached'});
      assert.ok(await main.locator('.focus-flow-footer').isVisible());
    } finally {
      await page.setViewportSize(viewport);
    }
  });

  await step('S5 商品清單載入後保留選中面板焦點', async () => {
    await page.goto('about:blank'); // Start without another project's in-memory product list.
    await say('我想設計霧灰客廳，霧灰沙發');
    await toSizes();
    await drawPlan();
    await subscribe();
    await openPaid();
    assert.equal(await main.locator('.style-badge strong').innerText(), '霧灰');
    assert.equal(await main.locator('.ai-hints small').innerText(), '可以這樣說（目前風格：霧灰）');
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const delayedList = async route => {
      await gate;
      await route.fulfill({json:{products:[]}});
    };
    await page.route('**/api/curate-space', delayedList);
    try {
      await panelTab('選中');
      const panel = main.getByRole('tabpanel', {name:'選中'});
      await panel.getByText('載入家具資料庫商品…').waitFor();
      assert.ok(await panel.evaluate(node => node === document.activeElement));
      release();
      await panel.getByText('目前沒有可選商品。').waitFor();
      await page.keyboard.press('Tab');
      assert.ok(await editing().evaluate(node => node === document.activeElement), 'Tab 應進入正在編輯');
    } finally {
      release();
      await page.unroute('**/api/curate-space', delayedList);
    }
  });

  await step('S5 平面點選、重選與配置尺寸', async () => {
    const openPlan = async (w, d) => {
      await say('我要設計客廳');
      await toSizes();
      await (await sizeForm()).getByLabel('長（公尺）').fill(w);
      await (await sizeForm()).getByLabel('寬（公尺）').fill(d);
      await drawPlan();
      await subscribe();
      await openPaid();
      await roomViewOf(main).getByRole('button', {name:'平面', exact:true}).click();
    };
    const pickInPlan = async (key, keyboard = false) => {
      assert.equal(await main.getByRole('tabpanel', {name:'說一句', exact:true}).isVisible(), true);
      const piece = main.locator('.arrangement-stage [data-piece="' + key + '"]');
      const dims = await piece.evaluate(node => [node.dataset.sx, node.dataset.sz].map(value => Math.round(value * 100)));
      if (key === 'sofa') dims.reverse(); // The sofa faces along x, so its width lies along z.
      if (keyboard) await piece.press('Enter');
      else if (mobile) await piece.tap();
      else await piece.click();
      const label = key === 'chair' ? '單椅' : '沙發';
      await main.getByRole('group', {name:label + '的款式'}).waitFor();
      const line = await main.locator('.piece-size').innerText();
      assert.ok(line.startsWith('寬 ' + dims[0] + ' × 深 ' + dims[1] + ' 公分・高待補'), line);
      await button('好了').click();
      return dims;
    };
    await openPlan('5.6','4.7');
    assert.deepEqual(await pickInPlan('chair'), [85,85]);
    await pickInPlan('chair');
    await pickInPlan('chair', true);
    await openPlan('7.2','5.5');
    assert.deepEqual(await pickInPlan('sofa'), [230,96]);
    const sofa = main.locator('.arrangement-stage [data-piece="sofa"]');
    await sofa.scrollIntoViewIfNeeded();
    const box = await sofa.boundingBox();
    const metres = await sofa.evaluate(node => node.ownerSVGElement.getScreenCTM().a * Number(node.ownerSVGElement.dataset.scale));
    // Move away from the wall and the other seats before turning the sofa.
    await drag(box.x + box.width / 2, box.y + box.height / 2, metres * 4.5, 0);
    await sofa.press('r');
    assert.ok(Math.abs(Number(await sofa.getAttribute('data-turn')) - Math.PI / 2) < .01, '沙發應實際轉 90 度');
    await sofa.press('Enter');
    assert.match(await main.locator('.piece-size').innerText(), /^寬 230 × 深 96 公分・高待補/);
    await openPlan('4.2','2.5');
    assert.deepEqual(await pickInPlan('sofa'), [200,96]);
  });

  await step('S5 驗收：C1 方案、C3 自己動手改、C3a 換款後「好了」、C3′ 自備家具、C4 施工圖用語、C5 最多三組、C6 送出不對外', async () => {
    await say('客廳要安靜，白色和木頭');
    await toSizes();
    await drawPlan();
    await title(/^客廳・/, 12000);
    const home = projectOf(page);
    await subscribe();
    // C1: three columns, their main buttons on one line, 進階 chosen and marked, 專業 quieter.
    await title('選一個方案');
    for (const name of ['月繳', '年繳']) await button(name).waitFor();
    const cards = main.locator('.pricing-card');
    assert.deepEqual(await cards.locator('h2').evaluateAll(nodes => nodes.map(node => node.firstChild.textContent)), ['免費', '進階', '專業']);
    assert.equal(await cards.nth(1).getAttribute('data-active'), 'true', '進階預設選中');
    await cards.nth(1).getByText('最多人選', {exact:true}).waitFor();
    if (!mobile) {
      const tops = await cards.locator(':scope > button').evaluateAll(nodes => nodes.map(node => Math.round(node.getBoundingClientRect().top)));
      assert.equal(new Set(tops).size, 1, '三欄的主按鈕在同一列：' + tops);
    }
    const dim = await cards.evaluateAll(nodes => nodes.map(node => Number(getComputedStyle(node).opacity)));
    assert.ok(dim[2] < dim[0] && dim[2] < dim[1], '專業欄比其他兩欄淡：' + dim);
    assert.match(await main.locator('.pricing-note').textContent(), /價格待定。試玩不收費，也不會建立訂閱/);
    await openPaid();
    await title('編輯客廳');
    const quote = main.locator('.quote-fold .stage-quote strong');
    const changes = main.locator('.edited-rows');
    // C3: nothing chosen yet. The right side offers no replacement of a piece.
    assert.equal(await main.locator('.catalog-product, [role=group][aria-label$="的款式"] .option-card').count(), 0, '沒選家具時右側看不到替換選項');
    await main.getByRole('heading', {name:'剛剛改的', exact:true}).waitFor();
    // C3 as on the board: the five tools, the drag hint, the say box that is always there, and 「更多」.
    const tools = main.getByRole('toolbar', {name:'編輯工具', exact:true});
    assert.deepEqual(await tools.getByRole('button').allTextContents(), ['移動', '加家具', '上傳', '拍照', '手繪']);
    assert.equal(await tools.getByRole('button', {name:'移動', exact:true}).getAttribute('aria-pressed'), 'true');
    assert.match(await main.locator('.edit-tool-hint').textContent(), mobile ? /^按住拖曳/ : /^拖曳移動/);
    assert.match(await main.locator('.edit-tool-quote').textContent(), /^改完的報價.+萬$/);
    await main.getByRole('heading', {name:'拖一下，或說一句', exact:true}).waitFor();
    const sayBox = main.getByRole('textbox', {name:'讓 AI 試試', exact:true});
    assert.equal(await sayBox.isVisible(), true, '說一句的輸入一直在，不用先按按鈕');
    assert.equal(await sayBox.getAttribute('placeholder'), '例如：沙發移 50 公分');
    await main.getByText('點畫面上任何一樣東西，就能換款、換材質', {exact:true}).waitFor();
    await openTools();
    const moreNav = main.getByRole('navigation', {name:'更多', exact:true});
    assert.deepEqual(await moreNav.getByRole('link').allTextContents(), ['詳細風水規劃', '法規細評', '生活測驗']);
    assert.deepEqual(await moreNav.getByRole('link').evaluateAll(nodes => nodes.map(node => new URL(node.href).hash.split('?')[0])), ['#feng', '#compliance', '#quiz']);
    // Drag the chair in the plan: a row appears under 「剛剛改的」, and its undo puts the chair back.
    await roomViewOf(main).getByRole('button', {name:'平面', exact:true}).click();
    const chair = main.locator('.arrangement-stage [data-piece="chair"]');
    const place = async piece => [Number(await piece.getAttribute('data-x')), Number(await piece.getAttribute('data-z'))];
    const chairAt = await place(chair);
    await chair.scrollIntoViewIfNeeded();
    const box = await chair.boundingBox();
    // Measure in the drawing's units so the smaller mobile stage still exercises the same legal move.
    const pixelsPerMetre = await chair.evaluate(node => node.ownerSVGElement.getScreenCTM().a * Number(node.ownerSVGElement.dataset.scale));
    await drag(box.x + box.width / 2, box.y + box.height / 2, -0.35 * pixelsPerMetre, 0);
    await changes.getByText('已移動配置').waitFor();
    assert.equal(await changes.locator('li').count(), 1, '拖動單椅後「剛剛改的」多一列');
    assert.match(await changes.locator('li').first().innerText(), /單椅/);
    assert.notDeepEqual(await place(chair), chairAt);
    await changes.getByRole('button', {name:'復原：單椅', exact:true}).click();
    await page.waitForFunction(() => !document.querySelector('.edited-rows li'));
    // The first change made the room v2 (AD-102): its pieces are stored to the micrometre (room-convert.js), where the
    // v1 layout drew 0.5500000000000003. Compared at that precision.
    const micrometres = at => at.map(value => Math.round(value * 1e6) / 1e6);
    assert.deepEqual(micrometres(await place(main.locator('.arrangement-stage [data-piece="chair"]'))), micrometres(chairAt), '按復原回到原位');
    // Say it: the sofa moves and the change is listed.
    const sofa = main.locator('.arrangement-stage [data-piece="sofa"]');
    const sofaAt = await place(sofa);
    await (await askBox()).fill('沙發往窗邊移 50 公分');
    await sendEdit();
    // In this 5.6 × 4.7 m room 50 cm would put the sofa into the storage cabinet: the editor says so and offers the
    // distance that fits. Either way the sofa moves by what was said or by the offered distance, and it is listed.
    const apply = main.locator('.ai-preview button.primary'), nearer = main.locator('.ai-preview').getByRole('button', {name:/^改放到旁邊 \d+ 公分處$/});
    await apply.or(nearer).first().waitFor();
    if (await apply.count()) await apply.click();
    else {
      await main.locator('.ai-preview').getByText(/放不下/).first().waitFor();
      await nearer.click();
      if (await apply.count()) await apply.click();
    }
    await changes.getByText('已移動配置').waitFor();
    assert.match(await changes.locator('li').first().innerText(), /沙發/, '說一句的改動出現在清單');
    assert.notDeepEqual(await place(main.locator('.arrangement-stage [data-piece="sofa"]')), sofaAt, '沙發移動了');
    // C3a: choose the chair, change its look: plan, 3D and the quote follow; 「好了」 returns to the plain panel.
    if (mobile) await chair.tap(); else await chair.click();
    for (const name of ['換一款', '換材質', '拿掉']) await main.getByRole('group', {name:'跳到'}).getByRole('button', {name, exact:true}).waitFor();
    if (mobile) {
      const sizes = [[320,568], [375,553], [375,640], [390,640], [375,667], [390,844], [320,667], [375,812]];
      for (const [width, height] of sizes) {
        await page.setViewportSize({width, height});
        const targets = main.locator('.focus-flow-footer>.quote-fold>summary,.focus-flow-footer>a.button');
        const measurements = await targets.evaluateAll(nodes => nodes.map(node => {
          const box = node.getBoundingClientRect();
          const center = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return {
            fullyVisible:box.width > 0 && box.height > 0 && box.left >= 0 && box.right <= innerWidth &&
              box.top >= 0 && box.bottom <= innerHeight,
            centerHit:node.contains(center),
          };
        }));
        assert.deepEqual(measurements.map(m => m.fullyVisible), [true,true], width + '×' + height + ' 頁尾須完整可見');
        assert.deepEqual(measurements.map(m => m.centerHit), [true,true], width + '×' + height + ' 頁尾中心須可點');
      }
      await page.setViewportSize(viewport);
    }
    assert.equal(await main.locator('.piece-back').textContent(), '‹ 單椅');
    assert.match(await main.locator('.piece-size').textContent(), /^寬 \d+ × 深 \d+(?: × 高 \d+)? 公分(?:・高待補)?・換了之後報價會跟著更新$/);
    assert.match(await main.locator('.edit-tool-hint').textContent(), /・單椅離牆 \d+ 公分$/, '選了單椅，提示說它離牆多遠');
    assert.match(await main.locator('.own-card').innerText(), /放你自己的\s*照片或連結/);
    const chairFill = () => chair.locator('rect').first().evaluate(node => getComputedStyle(node).fill);
    const captureChair = async () => {
      const views = roomViewOf(main);
      const planGeometry = await chair.evaluate(node => ['x','z','sx','sz','turn'].map(key => node.dataset[key]));
      await views.getByRole('button', {name:'3D', exact:true}).click();
      await page.waitForFunction(() => document.querySelector('.edit-3d[data-ready]') && window.roomEditor3D?.bounds('chair'), null, {timeout:30000});
      const bounds = await page.evaluate(() => window.roomEditor3D.bounds('chair'));
      const image = await main.locator('.edit-3d canvas').screenshot();
      await views.getByRole('button', {name:'平面', exact:true}).click();
      return {planGeometry, bounds, image};
    };
    const beforeFill = await chairFill();
    const beforeChair = await captureChair();
    const quoteBefore = await quote.textContent();
    // AD-040: the chair's look is its fabric (換材質); 換一款 has no other shape and lists no fabric.
    const looksOfChair = main.getByRole('group', {name:'單椅的款式'});
    assert.deepEqual(await looksOfChair.locator('.option-card strong').allTextContents(), ['原本的單椅']);
    const fabricsOfChair = main.getByRole('group', {name:'單椅的材質'});
    await fabricsOfChair.locator('.swatch-btn[aria-pressed="false"]').first().click();
    await page.waitForFunction(before => document.querySelector('.quote-fold .stage-quote strong')?.textContent !== before, quoteBefore);
    assert.equal(await fabricsOfChair.locator('.swatch-btn[aria-pressed="true"]').count(), 1);
    assert.notEqual(await chairFill(), beforeFill, '平面上的單椅必須換色');
    const afterChair = await captureChair();
    assert.deepEqual(afterChair.planGeometry, beforeChair.planGeometry);
    assert.deepEqual(afterChair.bounds, beforeChair.bounds);
    assert.notDeepEqual(afterChair.image, beforeChair.image, '換布後 3D 畫面更新');
    await looksOfChair.getByText(/放你自己的/).waitFor();
    await button('好了').click();
    assert.equal(await main.getByRole('tabpanel', {name:'說一句', exact:true}).isVisible(), true, '按「好了」回到預設右側');
    assert.equal(await main.locator('[role=group][aria-label$="的款式"] .option-card').count(), 0);
    // C3′: your own piece. Too big cannot be put in; a fitting one leaves the quote alone and is marked 屋主自備.
    await pickPiece('單椅');
    await link(/^放你自己的/).click();
    await title('放你自己的家具');
    const fit = main.locator('.own-fit');
    const height = main.getByLabel('高（公分）');
    const originalHeight = await height.inputValue();
    // A deep piece can fit after moving the sofa. This height stays within the form's range and exceeds the ceiling.
    await height.fill('400');
    await fit.filter({hasText:/^放不下：高度超過天花板高度/}).waitFor();
    assert.equal(await button('放進我家').isDisabled(), true, '放不下時不能按');
    await height.fill(originalHeight);
    await main.getByLabel('深（公分）').fill('60');
    await main.getByLabel('寬（公分）').fill('60');
    await fit.filter({hasText:/^放得下。旁邊走道還有 \d+ 公分/}).waitFor();
    await main.getByText('自己帶的家具不算進報價，施工清單會標「屋主自備」。', {exact:true}).waitFor();
    const quoteWithChair = await (async () => { await page.goBack(); await title('編輯客廳'); const text = await quote.textContent(); await page.goForward(); await title('放你自己的家具'); return text; })();
    await main.getByLabel('深（公分）').fill('60');
    await main.getByLabel('寬（公分）').fill('60');
    await fit.filter({hasText:/^放得下/}).waitFor();
    await button('放進我家').click();
    await title('編輯客廳');
    assert.equal(await quote.textContent(), quoteWithChair, '放進自己的家具後報價不變');
    // C4: the drawings page speaks plainly.
    await link('改好了，出施工平面圖').click();
    await title('客廳示意施工圖');
    const drawingsText = (await main.innerText()) + '\n' + (await main.locator('img').evaluateAll(nodes => nodes.map(node => node.alt).join('\n')));
    for (const word of ['A-0', '覆核', '定稿', '交接包']) assert.equal(drawingsText.includes(word), false, '施工圖頁不出現「' + word + '」');
    assert.deepEqual(await main.locator('.review-stages li').allTextContents(), ['先畫好', '設計師檢查', '現場丈量', '完成']);
    assert.ok((await main.locator('.sheet-rows .pill').allTextContents()).every(text => ['設計師看過了', '檢查中', '等現場量'].includes(text)), '每張圖有白話的狀態');
    // The counts on the tabs, the list and the sheets that can be shown are the same set.
    const sheetTabs = await main.getByRole('tablist', {name:'圖別'}).getByRole('button').allTextContents();
    const counted = Object.fromEntries(sheetTabs.filter(text => /張$/.test(text)).map(text => { const [, type, count] = text.match(/^(.+) (\d+) 張$/); return [type, Number(count)]; }));
    assert.deepEqual(counted, {平面:3, 立面:4, 水電:3});
    const rows = main.locator('.sheet-rows li');
    const listed = await rows.evaluateAll(nodes => nodes.map(node => ({type:node.dataset.type, title:node.querySelector('b').textContent, status:node.querySelector('.pill').textContent})));
    assert.equal(listed.length, Object.values(counted).reduce((sum, count) => sum + count, 0), '清單的張數等於各分頁張數的和');
    for (const [type, count] of Object.entries(counted)) assert.equal(listed.filter(row => row.type === type).length, count, type + '的張數和清單一致');
    assert.equal(new Set(listed.map(row => row.title)).size, listed.length, '每張圖的名稱不重複');
    assert.ok(listed.filter(row => row.type === '水電').every(row => row.status === '等現場量'), '水電圖等現場量');
    await main.getByText('這 ' + listed.length + ' 張示意圖', {exact:false}).waitFor();
    for (let index = 0; index < listed.length; index++) {
      await rows.nth(index).getByRole('button').click();
      assert.equal(await rows.nth(index).getByRole('button').getAttribute('aria-pressed'), 'true');
      assert.ok((await main.locator('.cad-inner img').getAttribute('alt')).includes(listed[index].title), '點「' + listed[index].title + '」左邊就是這張圖');
      // The sheet itself (an image the page search cannot read) carries the same name and none of the jargon.
      const drawn = decodeURIComponent((await main.locator('.cad-inner img').getAttribute('src')).split(',')[1]).replace(/<style>.*?<\/style>/s, '');
      assert.ok(drawn.includes(listed[index].title), '圖上的圖名是「' + listed[index].title + '」');
      for (const word of ['圖號', 'A-0', 'E-0', 'M-0', '覆核', '定稿', '交接包']) assert.equal(drawn.includes(word), false, '「' + listed[index].title + '」圖上不出現「' + word + '」');
      assert.equal(await main.getByRole('tablist', {name:'圖別'}).getByRole('button', {pressed:true}).textContent(), listed[index].type + ' ' + counted[listed[index].type] + ' 張');
    }
    await main.getByText(/屋主自備家具/).waitFor();
    await button('下載 PDF').waitFor();
    // C5: at most three teams; C6: sending leaves the site with nothing.
    await link('交給團隊做出來').click();
    await title('找人把它做出來');
    if (mobile) await button(/整份資料預覽/).click();
    const handover = main.locator('.handover-grid');
    await handover.getByText('施工圖 ' + listed.length + ' 張（示意初稿）', {exact:true}).waitFor();
    await handover.locator('.model[data-ready] canvas').waitFor({timeout:30000});
    const resultLink = new URL(await link('看本案成品').getAttribute('href'), page.url());
    assert.equal(resultLink.hash, '#result?project=' + home + '&view=orbit');
    for (const name of ['設計師＋工班', '只找統包工班']) await button(name).waitFor();
    assert.deepEqual(await main.locator('.step-strip li').allTextContents(), ['1 交接資料', '2 現場丈量', '3 正式報價', '4 簽約開工']);
    const team = name => main.getByRole('group', {name:'團隊'}).getByRole('button', {name:new RegExp('^(照片)?\\s*' + name)});
    for (const name of ['示意團隊 A', '示意團隊 B', '示意團隊 C']) await team(name).click();
    await main.getByText('已選 3／3 組', {exact:true}).waitFor();
    await team('示意團隊 D').click();
    assert.equal(await team('示意團隊 D').getAttribute('aria-pressed'), 'false', '第 4 組選不上');
    await main.locator('.team-limit').filter({hasText:'最多選 3 組'}).waitFor();
    await main.getByText('已選 3／3 組', {exact:true}).waitFor();
    const sentOut = [];
    const record = request => { if (!request.url().startsWith(base) || request.method() !== 'GET') sentOut.push(request.method() + ' ' + request.url()); };
    page.on('request', record);
    await button('建立本機交接預覽').click();
    await title('交接預覽已建立');
    assert.equal(await route(), 'sent');
    assert.equal(await main.locator('.rows li, .timeline li, ol li').count() >= 4, true, 'C6 有四步進度');
    await link('看 LINE 通知長什麼樣').click();
    await title('LINE 通知長這樣');
    assert.equal(await main.locator('.notice-list li').count(), 3, '三種通知預覽');
    assert.deepEqual(await main.locator('.notice-list .notice-time').allTextContents(), ['生成完成時 （示意）', '設計師檢查完成時 （示意）', '團隊回覆時 （示意）']);
    assert.doesNotMatch(await main.locator('.notice-list li').nth(1).innerText(), /還在檢查/);
    await link('回交接預覽').click();
    await title('交接預覽已建立');
    page.off('request', record);
    assert.deepEqual(sentOut, [], '送出與通知預覽沒有對外請求，也沒有非 GET 請求');
    await link('回你的家').click();
    assert.equal(await route(), 'project');
    assert.equal(projectOf(page), home, '回到同一個家');
  });

  // AD-004: the local backend, with its API stubbed (CI has no database). A tab of its own: the 422 and 503 answers it asks
  // for are logged by the browser as failed loads, which belong to this check and not to 「沒有程式錯誤」.
  if (!mobile) await step('AD-004 專案存到資料庫：匯入一次、家具超出房間先問、資料庫連不上時用本機存檔', async () => {
    const SERVER = 'p_' + 'e2eStubProject12345678'.slice(0, 22);
    const open = async (answer) => {
      const context = await browser.newContext({viewport, reducedMotion:'reduce'});
      const tab = await context.newPage();
      const posts = [], failures = [];
      tab.on('pageerror', error => failures.push(error.message));
      await tab.route('**/api/ai-status', route => route.fulfill({json:{live:false, projects:true}}));
      await tab.route('**/api/projects**', async route => {
        const request = route.request();
        if (request.method() === 'POST') {
          posts.push({auth:request.headers().authorization, body:request.postDataJSON()});
          return route.fulfill(answer(posts.at(-1).body, posts.length));
        }
        const rooms = posts.at(-1).body.rooms.map(room => ({...room, state:{...room.state, removed:[...(room.state.removed ?? []), 'sofa']}, version:1}));
        return route.fulfill({json:{project:{id:SERVER, name:'x', meta:{}, readOnly:false}, rooms, undo:null, redo:null}});
      });
      const root = tab.locator('main');
      await tab.goto(base);
      await root.getByRole('textbox', {name:'想設計什麼空間？', exact:true}).fill('想設計客廳，白色與木頭');
      await root.getByRole('button', {name:'送出', exact:true}).click();
      await tab.waitForFunction(() => /^#(space|generating|result)\?/.test(location.hash));
      if (!(await tab.evaluate(() => location.hash.startsWith('#result')))) {
        if (!(await tab.evaluate(() => location.hash.startsWith('#space')))) await tab.goto(base + '#space?project=' + projectOf(tab));
        await root.getByRole('button', {name:'幫我設計成我的空間', exact:true}).click();
      }
      await tab.waitForFunction(() => location.hash.startsWith('#result?'), null, {timeout:15000});
      return {context, tab, root, posts, failures};
    };

    // Import once, at the first save after the 3D: the sofa is outside its room, so the homeowner is asked first.
    const outside = {status:422, json:{error:{code:'furniture_outside', message:'有家具超過一半在房間外，請選擇刪除或移回房間內。'},
      pieces:[{room:'x', id:'sofa', label:'沙發', outsideRatio:0.75, removable:true}]}};
    const created = body => ({status:201, json:{project:{id:SERVER, name:body.name, metaVersion:1, catalogVersion:'c', homeVersion:1},
      rooms:body.rooms.map(room => ({key:room.key, version:1})), dropped:[], adjusted:[]}});
    const one = await open((body, n) => n === 1 ? {...outside, json:{...outside.json, pieces:[{...outside.json.pieces[0], room:body.rooms[0].key}]}} : created(body));
    const dialog = one.tab.locator('dialog.outside-dialog');
    await dialog.getByRole('heading', {name:'這些家具超過一半在房間外，要刪除嗎？'}).waitFor({timeout:15000});
    assert.match(await dialog.innerText(), /沙發[\s\S]*75% 在房間外/, '列出家具、房間和超出的比例');
    await dialog.getByRole('button', {name:'刪除', exact:true}).click();
    await one.root.locator('.backend-note').getByText('已刪除超出房間的家具：沙發。').waitFor();
    assert.equal(one.posts.length, 2, '問完只再送一次');
    const [first, second] = one.posts;
    assert.match(first.auth, /^Bearer [A-Za-z0-9_-]{43}$/, 'owner key 以 Bearer 送出');
    assert.equal(first.body.ownerKey, first.auth.slice(7));
    assert.match(first.body.importId, /^[0-9a-f-]{36}$/);
    assert.equal(second.body.importId, first.body.importId, '重送是同一次匯入');
    assert.deepEqual(second.body.removeOutside, [{room:first.body.rooms[0].key, id:'sofa'}]);
    assert.equal(second.body.rooms[0].space, '客廳');
    assert.ok(second.body.rooms[0].state.v === 1 && second.body.rooms[0].geometry.w >= 2, '房間狀態與尺寸照契約');
    // Pieces the server removed are gone here too, and later saves do not import again.
    await one.tab.waitForFunction(() => document.body.dataset.backend === 'saved');
    await one.tab.goto(base + '#edit?project=' + projectOf(one.tab)).catch(() => {});
    await one.tab.waitForTimeout(300);
    assert.equal(one.posts.length, 2, '已匯入的家不會再匯入');
    assert.deepEqual(one.failures, [], 'no page errors');
    await one.context.close();

    // The database is set up but down: the page keeps saving here and says so.
    const two = await open(() => ({status:503, json:{error:{code:'db_unavailable', message:'目前無法連線至資料庫，請稍後再試。'}}}));
    await two.root.locator('.backend-local').getByText('目前用本機存檔（資料庫暫時連不上）。').waitFor();
    assert.equal(two.posts.length, 1, '連不上就不再重試');
    await two.tab.reload();
    await two.tab.waitForFunction(() => location.hash.startsWith('#result?'));
    assert.equal(await two.root.locator('.draft-recovery').count(), 0, '本機存檔照常開回');
    assert.deepEqual(two.failures, [], 'no page errors');
    await two.context.close();
  });

  // Check the errors collected by every shard, including the first journey.
  await step('#119 免費入口：平面圖為主 → B2 讀圖時挑 1–3 個風格 → B3 白模與逐間 → 同案成果，不經初稿與 C1；B′ 一句話短路；舊入口照舊', async () => {
    const {fakeUnderstand, fakeGenerate} = await import('./fixtures/generate-fixture.mjs');
    const {SAMPLE_PLAN_ANALYSIS} = await import('../fast-route/lib/quick-plan.js');
    const planA = planResponseFromAnalysis(houseAAnalysis), planB = planResponseFromAnalysis(SAMPLE_PLAN_ANALYSIS);
    assert.ok(planA.homeModel && planB.homeModel, 'synthetic plans have geometry');
    const reads = [], generated = [];
    let held = null, readBusy = 0, genFail = 0;
    await page.route('**/api/read-plan', async route => {
      const body = route.request().postDataJSON();
      reads.push(body.media);
      if (readBusy > 0) { readBusy--; return route.fulfill({json:{error:'busy'}}); }
      // The first file's answer is held back until the test lets it go (it arrives after the second file's).
      if (reads.length === 2) { await new Promise(resolve => { held = resolve; }); return route.fulfill({json:planA}).catch(() => {}); }
      return route.fulfill({json:planB});
    });
    await page.route('**/api/generate-space', async route => {
      const body = route.request().postDataJSON();
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      if (body.step === 'understand') { await wait(500); return route.fulfill({json:fakeUnderstand(body.idea)}).catch(() => {}); }
      generated.push(body);
      await wait(1500);
      if (genFail > 0) { genFail--; expectedServiceFailures++; return route.fulfill({status:503, json:{error:'unavailable'}}).catch(() => {}); }
      return route.fulfill({json:fakeGenerate(body)}).catch(() => {});
    });
    const at = prefix => page.waitForFunction(p => location.hash.startsWith(p), prefix, {timeout:15000});
    const track = () => page.evaluate(() => { window.seenPages = []; addEventListener('hashchange', () => window.seenPages.push(location.hash.split('?')[0])); });
    // Any decodable picture: the reading service is answered by the routes above.
    const picture = readFileSync(new URL('./imagery/hq-study.jpg', import.meta.url));
    const plan = (name = 'plan-a.jpg') => ({name, mimeType:'image/jpeg', buffer:picture});
    const go3d = () => button('變成 3D');
    const look = index => main.locator('.quick-look[data-look="' + index + '"]');
    const mine = async () => { if (mobile) await main.locator('.where-tabs').getByRole('button', {name:'我有圖', exact:true}).click(); };
    try {
      // 12/06 B0 → B1 我有自己的: the plan, a walk-through and one sentence; the sample stays as a small link.
      await page.goto(base + '?flow=quick#entry');
      await title(/^一分鐘，\s*看見你家\s*裝好的樣子。$/);
      await link('開始設計').click();
      await title('你要設計哪裡？');
      await mine();
      assert.equal(await main.locator('.where-upload input[type=file]').getAttribute('aria-label'), '上傳平面圖');
      // The tab redraws B1, so a box read mid-redraw is detached and has no style (''): wait for the box on the page to have one.
      const uploadBorder = await page.waitForFunction(() => {
        const node = document.querySelector('main .where-upload');
        return node?.isConnected && getComputedStyle(node).borderTopStyle || false;
      }, null, {timeout:5000}).then(handle => handle.jsonValue());
      assert.equal(uploadBorder, 'dashed');
      assert.equal(await main.getByRole('textbox', {name:'想設計什麼空間？'}).count(), 0, 'the sentence opens on 說一句');
      for (const name of ['說一句', mobile ? '人在現場：拍一圈' : '拍一圈', '先用範例平面圖試試']) assert.equal(await button(name).count(), 1, name);
      // B2: the plan is read right away; the looks can be picked meanwhile and 變成 3D waits for the reading.
      readBusy = 1;
      await main.locator('.where-upload input[type=file]').setInputFiles(plan());
      await at('#pick?');
      const home = projectOf(page);
      await main.getByText('讀圖沒有完成', {exact:true}).waitFor();
      await button('重試').click();
      await main.locator('.quick-plan-reading').waitFor();
      await look(3).click();
      assert.equal(await look(3).getAttribute('aria-pressed'), 'true');
      assert.equal(await go3d().getAttribute('aria-disabled'), 'true', 'nothing to build before the plan is read');
      // A second file replaces the first; the first one's late answer does not come back over it.
      await main.locator('.quick-read-panel input[type=file]').setInputFiles(plan('plan-b.jpg'));
      await main.locator('.quick-read-facts').waitFor();
      assert.match(await main.locator('.quick-read-facts').innerText(), /讀到：2 房 1 廳・約 19 坪・6 扇窗・1 個大門/);
      while (!held) await page.waitForTimeout(50);
      held();
      await page.waitForTimeout(600);
      assert.deepEqual(await main.locator('.quick-room span').allTextContents(), ['客廳', '廚房', '衛浴', '主臥', '次臥'], 'the second file stays');
      assert.equal(await look(3).getAttribute('aria-pressed'), 'true', 'the look picked while reading stays');
      assert.match(await main.locator('.quick-room').nth(3).innerText(), /約 4\.5 坪/);
      assert.equal(await main.locator('.quick-plan-svg').getAttribute('role'), 'img');
      assert.equal(await main.locator('[role=progressbar], .flow-size, select').count(), 0, 'no size step and no progress bar on B2');
      // Up to three looks, numbered in the order picked; a fourth replaces the third.
      await look(1).click();
      await look(5).click();
      await look(0).click();
      assert.deepEqual(await Promise.all([3, 1, 0, 5].map(index => look(index).locator('.quick-look-rank').textContent().catch(() => null))), ['1', '2', '3', null]);
      assert.match(await main.locator('.quick-mix strong').innerText(), /^暖光木質 50%・霧灰極簡 30%・靜謐橡木 20%$/);
      // 讀錯了 opens C1 讀到的格局: the plan with a mark on each room, three rows of what was read, and 要做哪裡;
      // a room on the plan opens its sizes there. 畫出平面配置 with 整戶 goes back to B2 and keeps the reading as it was.
      await main.locator('.quick-room').nth(3).click();
      await main.getByRole('link', {name:'讀錯了？點這裡改', exact:true}).click();
      await at('#plan-check?');
      assert.equal(await main.locator('h1').innerText(), '讀到的格局');
      assert.equal(await main.locator('.plan-check-marker').count(), 5, 'a mark on each room read');
      assert.match(await main.locator('.plan-check-summary').innerText(), /^兩房一廳一衛/);
      assert.deepEqual(await main.locator('.plan-check-segments [role=radio]').allTextContents(), ['整戶', '只做客廳', '選幾間']);
      // ‹ 換一種方式 goes back to B2 (#pick) of this home, where a new file or look is kept; #where would bounce and lose it.
      // (The link is hidden on phones; its target is checked on both.)
      assert.deepEqual(await main.locator('a.plan-check-back').evaluate(node => [node.textContent, node.getAttribute('href').split('?')[0]]), ['‹ 換一種方式', '#pick']);
      // D2 radio capsule: the checked one is a white capsule in ink at 600; the others are transparent at 400.
      assert.deepEqual(await main.locator('.plan-check-segments [role=radio]').evaluateAll(nodes => nodes.map(node => {
        const css = getComputedStyle(node);
        return [node.getAttribute('aria-checked'), css.backgroundColor, css.color, css.fontWeight];
      })), [['true', 'rgb(255, 255, 255)', 'rgb(31, 29, 26)', '600'], ['false', 'rgba(0, 0, 0, 0)', 'rgb(31, 29, 26)', '400'], ['false', 'rgba(0, 0, 0, 0)', 'rgb(31, 29, 26)', '400']]);
      assert.equal(await page.getByRole('dialog').count(), 0, 'no 修改空間 panel on this path');
      await main.getByRole('button', {name:/^主臥：/}).click();
      assert.equal(await main.locator('.plan-check-editor h2').innerText(), '主臥');
      await button('畫出平面配置').click();
      await at('#pick?');
      await main.locator('.quick-read-facts').waitFor();
      const before = await stored(page, home);
      assert.equal(before.draft.quickDesign, true, 'a home started on B1 is a quick design');
      assert.equal(before.draft.quoteKeysById, true, 'the first plan save uses the same quote representation as a reopened plan');
      assert.deepEqual(before.draft.designStyles.map(item => item.index), [3, 1, 0]);
      // B3: one confirmed job; the white model and the rooms one by one; then the same home's result, never C1.
      await track();
      await go3d().click();
      await at('#composing?');
      await main.locator('.quick-model-svg').waitFor();
      assert.equal(await main.locator('.quick-build-rooms li').count(), 5);
      assert.equal(await main.locator('[role=progressbar]').count(), 0);
      await page.waitForFunction(() => !location.hash.startsWith('#composing'), null, {timeout:20000});
      assert.equal(projectOf(page), home, 'the same home');
      const seen = await page.evaluate(() => window.seenPages);
      assert.ok(!seen.some(name => ['#gather', '#first-draft', '#size-guess'].includes(name)), 'not through C1 or the first draft: ' + seen.join(' '));
      assert.equal(generated.length, 1);
      assert.equal(generated[0].phase, 'confirmed');
      assert.ok(generated[0].conditions.homeModel, 'the measured plan is sent');
      assert.deepEqual(generated[0].conditions.rooms.map(room => room.name), ['客廳', '廚房', '衛浴', '主臥', '次臥']);
      assert.deepEqual(generated[0].styles.map(item => item.index), [3, 1, 0]);
      assert.equal(reads.length, 3, 'the busy answer, the held first file and the second file');
      await main.locator('.quick-result-navigation .focus-style > summary').click();
      await main.locator('.focus-style').getByRole('button', {name:'霧灰極簡',exact:true}).click();
      await main.getByRole('group', {name:'整間或房間'}).getByRole('button', {name:'房間',exact:true}).click();
      // One room opens on the 12/08 D1 board: the style pill names the look (a phone's board leaves it out of view),
      // and the checks sit behind the quote corner.
      const pill = main.locator('.board-style .focus-style > summary');
      await pill.filter({hasText:'霧灰極簡'}).waitFor({state:mobile ? 'attached' : 'visible'});
      await main.locator('.board-quote').click();
      const checks = main.locator('dialog.board-info');
      for (const label of ['消防法規','建築法規','風水']) await checks.getByText(label, {exact:true}).waitFor();
      await checks.getByRole('button', {name:'關閉'}).click();
      await checks.waitFor({state:'hidden'});
      // A phone's board has no zoom buttons (NM05: pinch zooms), so only the desktop checks them.
      for (const control of mobile ? [] : ['放大','縮小']) {
        const zoom = main.getByRole('group', {name:'3D 縮放'}).getByRole('button', {name:control, exact:true});
        await zoom.waitFor();
        assert.equal(await zoom.evaluate(node => {
          const {x,y,width,height} = node.getBoundingClientRect();
          return node.contains(document.elementFromPoint(x + width / 2,y + height / 2));
        }), true, control + '可點，檢查摘要不遮住');
      }
      assert.equal(generated.length, 1, 'restyling does not send another confirmed job');
      // The bundled sample is read without the reading service.
      await page.goto(base + '?flow=quick#where');
      await mine();
      await button('先用範例平面圖試試').click();
      await at('#pick?');
      assert.match(await main.locator('.quick-read-facts').innerText(), /讀到：2 房 1 廳.*範例平面圖/s);
      assert.equal(reads.length, 3);
      // B′: once the sentence is read, the shared 21-category picker opens for the same home.
      await page.goto(base + '?flow=quick#where');
      await mine();
      await button('說一句').click();
      await main.getByRole('textbox', {name:'想設計什麼空間？', exact:true}).fill('我想設計兩房一廳的房子');
      await main.getByRole('textbox', {name:'想設計什麼空間？', exact:true}).press('Enter');
      await at('#styles?');
      await title('挑 1–3 個喜歡的');
      assert.ok(await go3d().isDisabled());
      assert.deepEqual(await main.locator('.category-styles-layout li').allTextContents(), ['主臥','次臥','客廳','廚房','衛浴']);
      await button('侘寂').click();
      await button('北歐').click();
      if (!mobile) await main.locator('.quick-mix-slider input').evaluate(node => {
        node.value = '60';
        node.dispatchEvent(new Event('input', {bubbles:true}));
        node.dispatchEvent(new Event('change', {bubbles:true}));
      });
      if (!mobile) await main.locator('.quick-mix-slider').getByText('侘寂 60%').waitFor();
      genFail = 1;
      await track();
      await go3d().click();
      await at('#composing?');
      // K3 ②: 這次沒畫好, with 再試一次 and 換個風格.
      await button('再試一次').waitFor({timeout:10000});
      assert.equal(await link('換個風格').count(), 1);
      await button('再試一次').click();
      await page.waitForFunction(() => location.hash.startsWith('#result'), null, {timeout:20000});
      assert.equal(generated.length, 3);
      assert.ok(generated.slice(1).every(body => body.phase === 'confirmed' && body.idea === '我想設計兩房一廳的房子' && !body.conditions.homeModel));
      assert.deepEqual(generated[2].styles, [{index:12, weight:mobile ? 70 : 60}, {index:13, weight:mobile ? 30 : 40}]);
      assert.ok(!(await page.evaluate(() => window.seenPages)).includes('#first-draft'));
      // Earlier addresses: ?flow=generative keeps the v120 sentence opening and its first draft.
      await page.goto(base + '?flow=generative#entry');
      await title(/^把家的想像，\s*變成真的。$/);
      await main.getByRole('textbox', {name:'想設計什麼空間？', exact:true}).fill('我想設計一間書房');
      await main.getByRole('textbox', {name:'想設計什麼空間？', exact:true}).press('Enter');
      await at('#heard?');
      await button('先看初稿').waitFor();
      assert.equal(await go3d().count(), 0);
      assert.equal((await stored(page, projectOf(page))).draft.quickDesign, undefined);
      // Leave once the sentence is read, so no request of this step outlives its routes.
      await main.locator('.flow-understood').getByText('書房', {exact:true}).waitFor();
      await page.goto(base + '?flow=classic#entry');
    } finally {
      held?.();
      await page.unroute('**/api/read-plan');
      await page.unroute('**/api/generate-space');
      await page.evaluate(() => sessionStorage.removeItem('interior-design.flow')).catch(() => {});
    }
  });

  await step('#120 讀圖：同案另一頁後選的圖不被先選的晚回覆蓋；同圖重傳保留房間與手動校正；重整或換頁後可重試或沿用原圖', async () => {
    const {SAMPLE_PLAN_ANALYSIS} = await import('../fast-route/lib/quick-plan.js');
    const planA = planResponseFromAnalysis(houseAAnalysis), planB = planResponseFromAnalysis(SAMPLE_PLAN_ANALYSIS);
    const answers = [], holds = [];
    let reads = 0;
    const answer = async route => {
      reads++;
      const next = answers.shift() ?? {json:planB};
      if (next.hold) await new Promise(resolve => holds.push(resolve));
      return route.fulfill({json:next.json}).catch(() => {});
    };
    await context.route('**/api/read-plan', answer);
    const picture = readFileSync(new URL('./imagery/hq-study.jpg', import.meta.url));
    const plan = name => ({name, mimeType:'image/jpeg', buffer:picture});
    const panelFile = tab => tab.locator('main .quick-read-panel input[type=file]').first();
    const names = tab => tab.locator('main .quick-room span').allTextContents();
    const waitReads = async count => { for (let i = 0; i < 200 && reads < count; i++) await page.waitForTimeout(50); assert.equal(reads, count); };
    const until = async (check, message) => { for (let i = 0; i < 100 && !await check(); i++) await page.waitForTimeout(50); assert.ok(await check(), message); };
    let other;
    try {
      await page.goto(base + '?flow=quick#where');
      if (mobile) await main.locator('.where-tabs').getByRole('button', {name:'我有圖', exact:true}).click();
      await button('先用範例平面圖試試').click();
      await main.locator('.quick-read-facts').waitFor();
      const home = projectOf(page), pick = page.url();
      // ④ The owner corrects a room; the same plan sent again keeps that room, its id and the correction.
      await main.locator('.quick-room').last().click();
      await main.getByRole('link', {name:'讀錯了？點這裡改', exact:true}).click();
      await main.getByRole('button', {name:/^次臥：/}).click();
      const ceiling = main.locator('.plan-check-editor').getByRole('spinbutton', {name:'天花板高度（公尺）', exact:true});
      await ceiling.fill('3.17');
      await ceiling.press('Tab');
      await button('畫出平面配置').click();
      await main.locator('.quick-read-facts').waitFor();
      const corrected = (await stored(page, home)).draft.spaces.find(space => space.name === '次臥');
      assert.equal(corrected.h, '3.17');
      // ① Two pages of the same home: this one picks A (slow), the other then picks B. A's late answer is dropped.
      other = await context.newPage();
      await other.goto(pick);
      await other.locator('main .quick-read-facts').waitFor();
      answers.push({hold:true, json:planA}, {json:planB});
      await panelFile(page).setInputFiles(plan('A-slow.jpg'));
      await waitReads(1);
      await panelFile(other).setInputFiles(plan('B-latest.jpg'));
      await waitReads(2);
      await until(async () => (await stored(page, home)).draft.wholePlan?.name === 'B-latest.jpg', 'B is stored');
      const afterB = await stored(page, home);
      const again = afterB.draft.spaces.find(space => space.name === '次臥');
      assert.equal(again.id, corrected.id, 'the same room keeps its id');
      assert.equal(again.h, '3.17', 'and the owner\'s ceiling height');
      holds.shift()();
      await page.waitForTimeout(800);
      const final = await stored(page, home);
      assert.equal(final.rev, afterB.rev, 'the late answer wrote nothing');
      assert.equal(final.draft.wholePlan.name, 'B-latest.jpg');
      assert.deepEqual(final.draft.spaces.map(space => space.name), ['客廳', '廚房', '衛浴', '主臥', '次臥']);
      await until(async () => (await names(page)).length === 5, 'the first page shows B');
      assert.deepEqual(await names(other), ['客廳', '廚房', '衛浴', '主臥', '次臥']);
      await other.close();
      other = null;
      // A reload while a pick is being read: the pick can be read again from the stored file.
      answers.push({hold:true, json:planA}, {json:planA});
      await panelFile(page).setInputFiles(plan('C-reload.jpg'));
      await waitReads(3);
      await settled(page);
      // The page before the reload may still hold its tab lock when the new one looks (the browser frees it a moment
      // later). Held here on purpose: the pick shows as read elsewhere, then, once freed, as this tab's unread pick.
      const lastTab = await page.evaluate(id => window.draftStore.readPlanRead(id).then(record => record.tab), home);
      other = await context.newPage();
      await other.goto(base + '?flow=classic#entry');
      await other.evaluate(name => new Promise(held => navigator.locks.request(name, {steal:true},
        () => { held(); return new Promise(free => { window.freeLastTab = free; }); })), 'interior-design.tab:' + lastTab);
      await page.reload();
      await main.getByText('另一個分頁正在讀這張平面圖', {exact:true}).waitFor();
      await other.evaluate(() => window.freeLastTab());
      await main.getByText('上次選的平面圖還沒讀完', {exact:true}).waitFor();
      await other.close();
      other = null;
      assert.equal(reads, 3, 'nothing was read again by itself');
      assert.equal(await button('變成 3D').getAttribute('aria-disabled'), 'true');
      await button('重試').click();
      await waitReads(4);
      await until(async () => (await stored(page, home)).draft.wholePlan?.name === 'C-reload.jpg', 'the retried pick is stored');
      await until(async () => (await names(page)).join() === '客廳,書房,廚房', 'its rooms are shown');
      // Another page opened meanwhile: back on B2 the pick is offered again, or the earlier reading is kept.
      answers.push({hold:true, json:planB});
      await panelFile(page).setInputFiles(plan('D-left.jpg'));
      await waitReads(5);
      await settled(page);
      await page.goto(base + '?flow=quick#entry');
      await page.locator('body[data-page="entry"]').waitFor();
      await page.goto(pick);
      await main.getByText('上次選的平面圖還沒讀完', {exact:true}).waitFor();
      await button('先用剛才讀到的').click();
      await main.locator('.quick-read-facts').waitFor();
      assert.deepEqual(await names(page), ['客廳', '書房', '廚房']);
      assert.equal(await button('變成 3D').getAttribute('aria-disabled'), null);
      assert.equal(await page.evaluate(id => window.draftStore.readPlanRead(id), home), null, 'the pick was given up');
      // A reader changes files without saving a new draft revision. Its observer needs the new name and retry target.
      other = await context.newPage();
      await other.goto(pick);
      await other.locator('main .quick-read-facts').waitFor();
      answers.push({hold:true, json:planA}, {hold:true, json:planB}, {json:planB});
      await panelFile(other).setInputFiles(plan('E-replaced.jpg'));
      await waitReads(6);
      await main.getByText('另一個分頁正在讀這張平面圖', {exact:true}).waitFor();
      await main.locator('.quick-read-panel').getByText('E-replaced.jpg', {exact:true}).waitFor();
      await panelFile(other).setInputFiles(plan('F-latest.jpg'));
      await waitReads(7);
      await main.locator('.quick-read-panel').getByText('F-latest.jpg', {exact:true}).waitFor();
      await other.close();
      other = null;
      await main.getByText('上次選的平面圖還沒讀完', {exact:true}).waitFor();
      assert.equal(reads, 7, 'a reader closing does not trigger an automatic retry');
      await button('重試').click();
      await waitReads(8);
      await until(async () => (await stored(page, home)).draft.wholePlan?.name === 'F-latest.jpg', 'retry uses the replacement pick');
      await page.goto(base + '?flow=classic#entry');
    } finally {
      holds.splice(0).forEach(release => release());
      await other?.close().catch(() => {});
      await context.unroute('**/api/read-plan', answer);
      await page.evaluate(() => sessionStorage.removeItem('interior-design.flow')).catch(() => {});
    }
  });

  group = 'scenarios';
  await step('E3 看板式編輯：打開就有 4 張素材庫卡片、換一款報價會變、復原回原值、焦點不掉；所有工具只在這次瀏覽有效，重新整理回看板，草稿不變；素材庫讀不到時副標照實說；E′ 各頁 0 個 photo-render 請求', async () => {
    const {fakeGenerate} = await import('./fixtures/generate-fixture.mjs');
    const device = await browser.newContext({viewport, hasTouch:mobile, reducedMotion:'reduce', serviceWorkers:'block'});
    const api = [];
    // Every request is answered here, nothing reaches the server: generate-space gets the fixed fake answer, the catalogue
    // list gets 4 fixed products from the test's own demo catalogue (until `catalogue` is turned off), every other /api is 503.
    let catalogue = true, catalogueEmpty = false;
    await device.route(/^https?:\/\//, route => {
      const request = route.request(), address = new URL(request.url());
      if (address.origin !== new URL(base).origin) return route.abort();
      if (!address.pathname.startsWith('/api/')) return route.continue();
      api.push(request.method() + ' ' + address.pathname + address.search);
      if (address.pathname === '/api/generate-space') return route.fulfill({json:fakeGenerate(request.postDataJSON())});
      const body = request.method() === 'POST' ? request.postDataJSON() : null;
      if (catalogue && address.pathname === '/api/curate-space' && body?.action === 'list-furniture') {
        return route.fulfill({json:{products:catalogueEmpty ? [] : (listFurniture(catalogPath, body.slotId) ?? []).slice(0, 4)}});
      }
      return route.fulfill({status:503, json:{enabled:false}});
    });
    // After a tap the keyboard focus stays on the page, never falling back to <body>.
    const focusKept = async (tab, label) => {
      await tab.waitForTimeout(200);
      assert.notEqual(await tab.evaluate(() => document.activeElement?.tagName ?? 'BODY'), 'BODY', label + '：焦點沒有掉到 body');
    };
    const id = 'demo-e3-board';
    const room = (materials = {}) => ({positions:{}, rotations:{}, removed:[], variants:{}, materials, added:[], own:[], nextId:1, style:null,
      locked:[], hidden:[], sizes:{}, curatedItems:[]});
    const spaces = [{id:'living', name:'客廳', room:0, kind:'客廳', w:5.4, d:4.6, h:2.8, defaults:[5.4, 4.6], window:'落地窗'},
      {id:'bed', name:'主臥', room:4, kind:'臥室', w:3.6, d:3.2, h:2.8, defaults:[3.6, 3.2], window:'半窗', edits:room()}];
    await device.addInitScript(({id, spaces, homeModel, edits}) => {
      if (sessionStorage.getItem('e3-seeded')) return;
      const draft = {quickDesign:true, designStyles:[{index:6, weight:100}], designStylesFrom:'picked', spaces, homeModel, room:0, style:0,
        activeSpace:0, unlocked:true, seen3D:true, sceneMode:'orbit', resultSaved:true, edits};
      localStorage.setItem('interior-design.project.v2:' + id, JSON.stringify({v:2, id, name:'看板編輯', page:'result', rev:3, activeAt:Date.now(), draft}));
      sessionStorage.setItem('e3-seeded', '1');
    }, {id, spaces, homeModel:wholeHomeFromBrief(spaces, '兩房一廳，房間都接到走道'), edits:room()});
    const tab = await device.newPage();
    const errorsHere = [];
    tab.on('pageerror', error => errorsHere.push(error.message));
    const sheet = tab.locator('main .board-sheet');
    // Three waits share this selector; each says which one timed out.
    const editorOpens = (scope, which) => scope.locator('#editor-title').waitFor({timeout:30000})
      .catch(error => { error.message = `E3 看板式編輯沒打開（${which}）：` + error.message; throw error; });
    const saved = async () => tab.evaluate(async id => {
      await window.draftStore.idle();
      const record = await window.draftStore.read(id);
      return JSON.stringify({draft:record.draft, rev:record.rev});
    }, id);
    try {
      // Opening the board reads the catalogue once (SPEC 例外: one read-only POST /api/curate-space) and sends nothing else;
      // its 4 cards are catalogue products on open, as on NE1/NME1.
      await tab.goto(base + '?flow=quick#edit?project=' + id);
      await editorOpens(sheet, '第一次打開');
      await sheet.locator('.board-cards .board-card[data-product-id]').first().waitFor({timeout:15000});
      await tab.waitForTimeout(800);
      const sent = api.filter(line => !line.startsWith('GET '));
      assert.ok(sent.filter(line => line === 'POST /api/curate-space').length <= 1, '打開看板式編輯最多讀 1 次素材庫：' + sent.join('、'));
      assert.deepEqual(sent.filter(line => line !== 'POST /api/curate-space'), [], '打開看板式編輯不送其他非 GET 請求');
      assert.equal(await sheet.locator('.board-cards .board-card[data-product-id]').count(), 4, '打開就是 4 張素材庫卡片');
      assert.doesNotMatch(await sheet.locator('.board-title small').innerText(), /示意款/, '素材庫卡片的副標不寫示意款');
      const opened = await saved();

      // 所有工具 opens the full editor for this visit only; a reload is the board again; the draft is never written.
      await tab.locator('main .board-more').getByRole('link', {name:'所有工具', exact:true}).click();
      await tab.locator('main').getByRole('heading', {level:1, name:/^編輯/}).waitFor({timeout:15000});
      assert.equal(await tab.locator('main .board-sheet').count(), 0, '所有工具是完整編輯');
      assert.match(new URL(tab.url()).hash, /&tools=all$/);
      await tab.goto(base + '?flow=quick#edit?project=' + id);
      await tab.locator('main').getByRole('heading', {level:1, name:/^編輯/}).waitFor({timeout:15000});
      assert.equal(await tab.locator('main .board-sheet').count(), 0, '同一次瀏覽不帶參數回來，還是完整編輯');
      await tab.reload();
      await editorOpens(sheet, '所有工具來回後重新整理');
      assert.equal(await saved(), opened, '所有工具來回、重新整理，草稿 {draft, rev} 不變');

      // A swap card changes the quote; 復原這一步 brings it back.
      const cards = sheet.locator('.board-cards .board-card');
      await cards.first().waitFor();
      const quote = () => tab.locator('main .board-quote').getAttribute('aria-label');
      const start = await quote();
      const other = sheet.locator('.board-cards .board-card[aria-pressed="false"]:not([disabled])').first();
      await other.click();
      await tab.waitForFunction(before => document.querySelector('main .board-quote')?.getAttribute('aria-label') !== before, start, {timeout:8000});
      assert.match(await quote(), /已換 1 件/, '換一款後報價標出已換');
      await focusKept(tab, '換一款');
      await tab.locator('main .edit-toast').getByRole('button', {name:'復原這一步', exact:true}).click();
      await tab.waitForFunction(before => document.querySelector('main .board-quote')?.getAttribute('aria-label') === before, start, {timeout:8000});
      await focusKept(tab, '復原這一步');

      // The catalogue unreadable (503): the piece's own styles fill the grid and the subtitle says so, instead of
      // 都是素材庫裡買得到的. A fresh tab, so nothing is cached from the first read.
      catalogue = false;
      const offline = await device.newPage();
      try {
        await offline.goto(base + '?flow=quick#edit?project=' + id);
        const offlineSheet = offline.locator('main .board-sheet');
        await offlineSheet.locator('.board-cards .board-card').first().waitFor({timeout:15000});
        assert.equal(await offlineSheet.locator('.board-card[data-product-id]').count(), 0, '素材庫讀不到時沒有商品卡片');
        assert.ok(await offlineSheet.locator('.board-card small', {hasText:'示意款'}).count() > 0, '素材庫讀不到時用示意款');
        assert.equal((await offlineSheet.locator('.board-title small').innerText()).trim(), '素材庫暫時讀不到，先用示意款', '副標照實說是示意款');
        // A 示意款 card is named like the piece the toast and quote name (霧灰模組沙發, 墨綠休閒椅), not by its fabric (霧灰布, 墨綠絨布).
        const sampleNames = await offlineSheet.locator('.board-card b').allTextContents();
        assert.ok(sampleNames.length > 0 && sampleNames.every(name => !name.endsWith('布')), '示意款卡片用家具的名字，不用布料：' + sampleNames.join('、'));
        const sample = offlineSheet.locator('.board-card[aria-pressed="false"]:not([disabled])').first();
        const sampleName = await sample.locator('b').innerText();
        await sample.click();
        await offline.locator('main .edit-toast').waitFor();
        assert.ok((await offline.locator('main .edit-toast').innerText()).includes(sampleName), '提示和卡片同一個名字：' + sampleName);
      } finally {
        await offline.close();
        catalogue = true;
      }
      // The catalogue answers but has nothing for this piece: not a failed read, so the subtitle says the library is empty.
      catalogueEmpty = true;
      const empty = await device.newPage();
      try {
        await empty.goto(base + '?flow=quick#edit?project=' + id);
        const emptySheet = empty.locator('main .board-sheet');
        await emptySheet.locator('.board-cards .board-card').first().waitFor({timeout:15000});
        assert.equal(await emptySheet.locator('.board-card[data-product-id]').count(), 0, '素材庫沒有商品時沒有商品卡片');
        assert.equal((await emptySheet.locator('.board-title small').innerText()).trim(), '素材庫還沒有這類商品，先用示意款', '素材庫空的副標');
      } finally {
        await empty.close();
        catalogueEmpty = false;
      }
      // A room with no piece to swap (儲藏室) has no cards, so no subtitle either (not 都是素材庫裡買得到的 over nothing).
      const bare = await device.newPage();
      try {
        // Seed before the page starts: a record written into an open page is only picked up by the start-up import
        // (or another tab's storage event), so writing it after #entry raced that import.
        await bare.addInitScript(({spaces, edits}) => {
          const draft = {quickDesign:true, designStyles:[{index:6, weight:100}], designStylesFrom:'picked', spaces, room:0, style:0,
            activeSpace:0, unlocked:true, seen3D:true, sceneMode:'orbit', resultSaved:true, edits};
          localStorage.setItem('interior-design.project.v2:demo-e3-bare', JSON.stringify({v:2, id:'demo-e3-bare', name:'儲藏室', page:'result', rev:1, activeAt:Date.now(), draft}));
        }, {spaces:[{id:'store', name:'儲藏室', room:0, kind:'儲藏室', w:2, d:1.8, h:2.8, defaults:[2, 1.8], window:'無窗'}], edits:room()});
        await bare.goto(base + '?flow=quick#edit?project=demo-e3-bare');
        const bareSheet = bare.locator('main .board-sheet');
        await editorOpens(bareSheet, '儲藏室');
        await bare.waitForTimeout(800);
        assert.equal(await bareSheet.locator('.board-card').count(), 0, '儲藏室沒有可換的卡片');
        assert.equal(await bareSheet.locator('.board-title small').count(), 0, '0 張卡片時不放副標');
      } finally {
        await bare.close();
      }

      // E′ is a demo: no panel asks /api/photo-render (register included); its 即將開放 controls are disabled.
      for (const panel of ['', 'how', 'rendering&angles=AB&light=noon', 'sample', 'fix', 'album']) {
        await tab.goto(base + '?flow=quick#model-stills?project=' + id + (panel ? '&panel=' + panel : ''));
        await tab.locator('main .photo-flow').waitFor({timeout:15000});
        await tab.waitForTimeout(1200);
        const soon = await tab.locator('main button:has(.still-soon)').evaluateAll(nodes => nodes.filter(node => !node.disabled).map(node => node.textContent.trim()));
        assert.deepEqual(soon, [], (panel || 'shots') + '：即將開放的按鈕都停用');
      }
      assert.deepEqual(api.filter(line => line.includes('/api/photo-render')), [], 'E′ 各頁 0 個 /api/photo-render 請求（含 register）');
      // E′1 視角高度 chips (desktop only): 即將開放 but drawn as the board (NR1) — pressed paper with ink text, the other clear.
      if (viewport.width >= 1024) {
        await tab.goto(base + '?flow=quick#model-stills?project=' + id);
        const chips = tab.locator('main .still-frame-chips .still-chip');
        await chips.first().waitFor({timeout:15000});
        const looks = await chips.evaluateAll(nodes => nodes.map(node => {
          const css = getComputedStyle(node);
          return {name:node.textContent.trim(), pressed:node.getAttribute('aria-pressed'), background:css.backgroundColor, color:css.color, weight:css.fontWeight, cursor:css.cursor};
        }));
        assert.deepEqual(looks, [
          {name:'站高 160', pressed:'true', background:'rgb(246, 244, 239)', color:'rgb(31, 29, 26)', weight:'400', cursor:'not-allowed'},
          {name:'坐下 110', pressed:'false', background:'rgba(0, 0, 0, 0)', color:'rgb(31, 29, 26)', weight:'400', cursor:'not-allowed'},
        ], '視角高度 chip 照 NR1：按下的是紙色底、墨色字，另一個透明');
        await chips.nth(1).click({force:true});
        await focusKept(tab, '坐下 110');
      }
      assert.deepEqual(errorsHere, [], '沒有頁面錯誤');
    } finally {
      await device.close();
    }
  });

  await step('風水方位：內建格局畫九宮、八方與推定大門並列方位對照；文字配置與改手填後只列一條待補', async () => {
    const {MESSAGES} = await import('../fast-route/lib/fengshui/plan-grid.js');
    const {fakeUnderstand, fakeGenerate} = await import('./fixtures/generate-fixture.mjs');
    let failNext = 0;
    // Every design request this step sends, as the stand-in answered it (no real AI).
    const answered = [];
    await page.route('**/api/generate-space', route => {
      const body = route.request().postDataJSON();
      if (failNext > 0) {
        // Only an open, unused exception takes this request's URL; otherwise its 400 line fails the run.
        if (inputRejection && !inputRejection.url) inputRejection.url = route.request().url();
        failNext--; answered.push({phase:body.phase, status:400});
        return route.fulfill({status:400, json:{error:'input'}});
      }
      answered.push({phase:body.phase, status:200});
      return route.fulfill({json:body.step === 'understand' ? fakeUnderstand(body.idea) : fakeGenerate(body)});
    });
    const at = prefix => page.waitForFunction(p => location.hash.startsWith(p), prefix, {timeout:15000});
    const filter = main.getByRole('group', {name:'風水篩選'});
    const GROUPS = [/^要處理 \d+$/, /^沒問題 \d+$/, /^待補(?:／覆核)? \d+$/];
    // A target in whichever group shows it (the list shows one group at a time).
    const shownIn = async target => {
      for (const group of [null, ...GROUPS]) {
        if (group) await filter.getByRole('button', {name:group}).click();
        if (await target.count()) return target;
      }
      return target;
    };
    // Every finding of the three groups: name, where, detail and status as shown.
    const fengItems = async () => {
      const items = [];
      for (const group of GROUPS) {
        await filter.getByRole('button', {name:group}).click();
        items.push(...await main.locator('article.check-result').evaluateAll(nodes => nodes.map(node => ({
          name:node.querySelector('h3').firstChild.textContent.trim(), where:node.querySelector('h3 > small')?.textContent.trim() ?? '',
          detail:node.querySelector('.check-body > p')?.textContent.trim() ?? '', status:node.lastElementChild.textContent.trim()}))));
      }
      return items;
    };
    const NEW_NAMES = ['八宅對照', '飛星對照', '流年五黃', '流年二黑', '方位對照'];
    const tally = items => Object.fromEntries(NEW_NAMES.map(name => [name, items.filter(item => item.name === name).length]));
    // The door and flying-star findings that were there before stay, once each.
    const kept = (items, label) => {
      assert.equal(items.filter(item => /^大門方位(（八宅）)?$/.test(item.name)).length, 1, label + '：大門方位恰好一條');
      assert.equal(items.filter(item => item.name === '玄空飛星').length, 1, label + '：玄空飛星恰好一條');
    };
    const planImg = main.locator('.whole-review-plan .project-plan-preview img');
    const planMarkup = async () => { const src = await planImg.getAttribute('src'); return decodeURIComponent(src.slice(src.indexOf(',') + 1)); };
    const MARK = '九宮分界、八方標示，大門為推定';
    const overlayShown = async (shown, label) => {
      assert.equal((await planMarkup()).includes('data-feng-overlay'), shown, label + (shown ? '：平面圖有方位標示' : '：平面圖沒有方位標示'));
      assert.equal((await planImg.getAttribute('alt')).includes(MARK), shown, label + '：替代文字' + (shown ? '' : '不') + '提方位標示');
    };
    const saveOrientation = async (facing, year) => {
      await (await shownIn(main.getByLabel('大門朝向（度）'))).fill(facing);
      await main.getByLabel('入住或大修年份').fill(year);
      await button('儲存並重算').click();
      await main.getByText('已儲存，已更新方位評估。', {exact:true}).waitFor();
    };
    const toggleFeng = () => main.getByLabel('納入風水').click();
    // 2房1廳 25 坪 on the quick B1, one look, its 3D, the demo unlock, then the home's feng shui page.
    // A quick home's 「解鎖完整設計」 opens the quick plans directly (no 「看方案」 step).
    const presetHome = async () => {
      await page.goto(base + '?flow=quick#where');
      await title('你要設計哪裡？');
      if (mobile) await main.locator('.where-tabs').getByRole('button', {name:'整層', exact:true}).click();
      const card = main.getByRole('group', {name:'整層格局'}).locator('.where-card').filter({hasText:'2房1廳'});
      await card.click();
      await main.getByRole('group', {name:'大約幾坪'}).getByRole('button', {name:'25 坪', exact:true}).click();
      assert.equal(await card.getAttribute('aria-pressed'), 'true');
      await button('下一步：挑風格').click();
      await at('#styles?');
      await button('侘寂').click();
      await button('變成 3D').click();
      await page.waitForFunction(() => location.hash.startsWith('#result'), null, {timeout:20000});
      const id = projectOf(page);
      const {draft} = await stored(page, id);
      assert.equal(draft.homeModel?.source?.kind, 'preset', 'the 3D keeps the preset plan');
      assert.deepEqual([draft.entry?.layout, draft.entry?.ping], ['2r1l', 25]);
      await link('解鎖完整設計').first().click();
      await title('選一個方案');
      // The quick layer waits for its main action instead of closing after three seconds.
      await openPaid({trial:'升級進階', closeLayer:false});
      await page.locator('.opened-layer').getByRole('button', {name:'開始換家具', exact:true}).click();
      await page.locator('.opened-layer').waitFor({state:'detached'});
      await page.goto(base + '#feng?project=' + id);
      await filter.waitFor();
      return id;
    };
    try {
      // B: a whole home from one sentence (a brief plan) has no checked room positions: one 方位對照, no marks.
      await say('我想規劃整戶：客廳 4 × 3 公尺、書房 3 × 3 公尺、廚房 3 × 3 公尺。三間都接走道。');
      await title('整戶的平面配置');
      const briefId = projectOf(page);
      await subscribe();
      await openPaid();
      await page.goto(base + '#feng?project=' + briefId);
      await filter.waitFor();
      await saveOrientation('180', '');
      let items = await fengItems();
      assert.deepEqual(tally(items), {八宅對照:0, 飛星對照:0, 流年五黃:0, 流年二黑:0, 方位對照:1}, 'B：' + JSON.stringify(tally(items)));
      assert.deepEqual(items.filter(item => item.name === '方位對照').map(item => [item.status, item.detail]), [['待補資料', MESSAGES.brief]]);
      kept(items, 'B');
      await overlayShown(false, 'B');
      await snap('feng-plan-brief');
      await toggleFeng();
      await main.getByText('已略過風水，這一版不檢查。').waitFor();
      assert.equal(await main.locator('article.check-result').count(), 0, 'B：關閉風水後不列方位對照');
      await toggleFeng();
      await filter.waitFor();

      // A: the 2房1廳 preset with the door facing 180° and a year: the plan's marks and every new finding.
      const id = await presetHome();
      await saveOrientation('180', '2024');
      items = await fengItems();
      assert.deepEqual(tally(items), {八宅對照:5, 飛星對照:2, 流年五黃:1, 流年二黑:1, 方位對照:0}, 'A 180°：' + JSON.stringify(tally(items)));
      const added = items.filter(item => NEW_NAMES.includes(item.name));
      assert.deepEqual([...new Set(added.map(item => item.status))], ['待覆核'], 'A：新項目都待覆核');
      assert.deepEqual(items.filter(item => item.name === '八宅對照').map(item => item.where).sort(), ['大門', '廚房', '衛浴', '主臥', '次臥'].sort());
      assert.ok(items.filter(item => item.name === '八宅對照').every(item => item.detail.includes('大門 180°')), 'A：八宅依 180° 的大門');
      kept(items, 'A');
      await overlayShown(true, 'A');
      const markup = await planMarkup();
      assert.equal(markup.match(/data-feng-line=/g)?.length, 4, '九宮兩直兩橫');
      const names = [...markup.matchAll(/data-feng-direction="[a-z]+"[^>]*>([^<]+)</g)].map(match => match[1]);
      assert.deepEqual([...names].sort(), ['北', '東北', '東', '東南', '南', '西南', '西', '西北'].sort(), '八方各一次、完整名稱');
      assert.equal(markup.match(/data-feng-door=/g)?.length, 1, '大門圈一個');
      assert.ok(markup.includes('>大門（推定）<'), '標「大門（推定）」');
      // The direction names as drawn: the img's size on screen over the viewBox, times each name's font size.
      // The same SVG laid over the img (hidden) gives each name's drawn box: inside the picture, no two overlapping.
      // Room names are the <text> right under the plan's drawing group (the marks and the pins sit in their own groups).
      const {heights, rooms, families, boxes, picture, viewport} = await planImg.evaluate(async img => {
        await img.decode();
        const svg = new DOMParser().parseFromString(decodeURIComponent(img.src.slice(img.src.indexOf(',') + 1)), 'image/svg+xml').documentElement;
        const [, , w, h] = svg.getAttribute('viewBox').trim().split(/[\s,]+/).map(Number);
        const rect = img.getBoundingClientRect(), scale = Math.min(rect.width / w, rect.height / h);
        const layer = document.body.appendChild(Object.assign(document.createElement('div'), {style:`position:fixed;visibility:hidden;left:${rect.left}px;top:${rect.top}px`}));
        const copy = layer.appendChild(document.importNode(svg, true));
        Object.assign(copy.style, {width:rect.width + 'px', height:rect.height + 'px', display:'block'});
        const box = node => { const {left, right, top, bottom} = node.getBoundingClientRect(); return {left, right, top, bottom}; };
        const named = [...copy.querySelectorAll('[data-feng-direction], [data-feng-door-label]')].map(node => ({name:node.textContent, ...box(node)}));
        // The font each label actually resolves to: room names and pin numbers take the marks' sans family.
        const families = {direction:getComputedStyle(copy.querySelector('[data-feng-direction]')).fontFamily,
          labels:[...copy.querySelectorAll(':scope > g > text, .home-plan-review-pin text')].map(node => getComputedStyle(node).fontFamily)};
        layer.remove();
        return {heights:[...svg.querySelectorAll('[data-feng-direction]')].map(node => Number(node.getAttribute('font-size')) * scale),
          rooms:[...svg.querySelectorAll(':scope > g > text')].map(node => ({name:node.textContent, px:Number(node.getAttribute('font-size')) * scale,
            halo:node.getAttribute('paint-order') === 'stroke' && Boolean(node.getAttribute('stroke'))})),
          families, boxes:named, picture:{left:rect.left, right:rect.right, top:rect.top, bottom:rect.bottom}, viewport:innerWidth};
      });
      assert.equal(heights.length, 8);
      if (mobile) assert.ok(heights.every(px => px >= 11), '390 寬方位字至少 11px：' + heights.map(px => px.toFixed(1)).join(','));
      assert.ok(['客廳', '廚房', '衛浴', '主臥', '次臥'].every(name => rooms.some(room => room.name === name)), '房名都畫出：' + rooms.map(room => room.name));
      if (mobile) assert.ok(rooms.every(room => room.px >= 11), '390 寬疊上方位標示後房名仍至少 11px：' + rooms.map(room => room.name + room.px.toFixed(1)).join(','));
      assert.ok(rooms.every(room => room.halo), '房名有底色描邊，九宮虛線不穿過字：' + JSON.stringify(rooms));
      assert.ok(/sans-serif/.test(families.direction) && families.labels.length >= rooms.length && families.labels.every(family => family === families.direction),
        '房名與釘號和方位字同一套無襯線字：' + JSON.stringify(families));
      assert.deepEqual(boxes.map(item => item.name).slice(0, 8).sort(), ['北', '東北', '東', '東南', '南', '西南', '西', '西北'].sort());
      assert.ok(picture.left >= 0 && picture.right <= viewport + .5, '平面圖不超出畫面：' + JSON.stringify(picture));
      for (const item of boxes) assert.ok(item.left >= picture.left - .5 && item.right <= picture.right + .5 && item.top >= picture.top - .5 && item.bottom <= picture.bottom + .5,
        item.name + ' 沒有被裁切：' + JSON.stringify(item));
      boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
        a.name + ' 與 ' + b.name + ' 不重疊')));
      await snap('feng-plan-180');
      // 90°: the findings follow the new door bearing and the plan is drawn again.
      const src180 = await planImg.getAttribute('src');
      await saveOrientation('90', '2024');
      await main.getByText('大門 90°', {exact:false}).first().waitFor();
      items = await fengItems();
      assert.deepEqual(tally(items), {八宅對照:5, 飛星對照:2, 流年五黃:1, 流年二黑:1, 方位對照:0}, 'A 90°：' + JSON.stringify(tally(items)));
      assert.ok(items.filter(item => item.name === '八宅對照').every(item => item.detail.includes('大門 90°')), 'A：八宅依 90° 的大門');
      assert.notEqual(await planImg.getAttribute('src'), src180, '改朝向後平面圖重畫');
      await snap('feng-plan-90');
      // A rough direction: no flying stars from the plan, 八宅 and the year's stars stay (approx row).
      await (await shownIn(main.getByLabel('或選大約方位'))).selectOption({label:'東'});
      await main.getByText('已選大約方位：東。飛星要量到度數。', {exact:true}).waitFor();
      items = await fengItems();
      assert.deepEqual(tally(items), {八宅對照:5, 飛星對照:0, 流年五黃:1, 流年二黑:1, 方位對照:0}, 'A 大約方位：' + JSON.stringify(tally(items)));
      kept(items, 'A 大約方位');
      await overlayShown(true, 'A 大約方位');
      // Off: the new findings and the marks go; on again: they come back.
      await toggleFeng();
      await main.getByText('已略過風水，這一版不檢查。').waitFor();
      assert.equal(await main.locator('article.check-result').count(), 0);
      await overlayShown(false, 'A 關閉風水');
      await toggleFeng();
      await filter.waitFor();
      items = await fengItems();
      assert.deepEqual(tally(items), {八宅對照:5, 飛星對照:0, 流年五黃:1, 流年二黑:1, 方位對照:0}, 'A 重開風水：' + JSON.stringify(tally(items)));
      await overlayShown(true, 'A 重開風水');
      // The life quiz shows the same whole plan without the marks.
      await page.goto(base + '#quiz?project=' + id);
      await planImg.waitFor();
      await overlayShown(false, 'A 生活測驗');

      // C: the preset, then sizes typed by hand after a failed design: the room positions are unknown, one 方位對照.
      const manualId = await presetHome();
      await saveOrientation('180', '');
      items = await fengItems();
      assert.deepEqual(tally(items), {八宅對照:5, 飛星對照:0, 流年五黃:1, 流年二黑:1, 方位對照:0}, 'C 180°：' + JSON.stringify(tally(items)));
      await overlayShown(true, 'C 180°');
      await settled(page);
      // Unchanged sizes reuse the finished design and send nothing, so the living room's length is changed first
      // (6.5 → 6.6): that is a new request, which the stand-in rejects as an input error (400). A quick design's
      // service failure (503) only offers 再試一次／換個風格; an input error still offers 改用手填尺寸.
      await page.goto(base + '#gather?project=' + manualId);
      await title('用什麼尺寸畫？');
      await button(/^客廳/).click();
      const length = main.getByLabel('長（公尺）');
      assert.equal(await length.inputValue(), '6.5', 'C：客廳長原本 6.5');
      await length.fill('6.6');
      await length.blur();
      assert.equal(String((await stored(page, manualId)).draft.spaces.find(space => space.name === '客廳')?.w), '6.6', 'C：客廳長已存成 6.6');
      const sent = answered.length;
      inputRejection = {url:null, used:0};
      failNext = 1;
      await button('用這些尺寸繼續').click();
      await button('改用手填尺寸').waitFor({timeout:15000});
      assert.deepEqual(answered.slice(sent), [{phase:'confirmed', status:400}], 'C：改尺寸後送出一次新請求，替身回 400');
      assert.equal(new URL(inputRejection.url).pathname, '/api/generate-space', 'C：例外綁在那次 generate-space 請求');
      // The browser reports the failed resource a moment after the answer: give that one line time to arrive.
      for (let i = 0; i < 100 && inputRejection.used === 0; i++) await page.waitForTimeout(50);
      await button('改用手填尺寸').click();
      await button('看示意配置').click();
      await at('#layout-preview?');
      await title('各房間的尺寸示意');
      await settled(page);
      await page.reload();
      await title('各房間的尺寸示意');
      await page.goto(base + '#feng?project=' + manualId);
      await filter.waitFor();
      const {draft} = await stored(page, manualId);
      assert.deepEqual([draft.facing, draft.facingApprox, draft.manualLayout, draft.homeModel?.source?.kind], [180, false, 'ready', 'preset'],
        'C：朝向、手填與內建格局都保留');
      assert.equal(String(draft.spaces.find(space => space.name === '客廳')?.w), '6.6', 'C：改過的客廳長保留');
      assert.equal(answered.length, sent + 1, 'C：之後沒有再送設計請求');
      assert.equal(await (await shownIn(main.getByLabel('大門朝向（度）'))).inputValue(), '180');
      items = await fengItems();
      assert.deepEqual(tally(items), {八宅對照:0, 飛星對照:0, 流年五黃:0, 流年二黑:0, 方位對照:1}, 'C 手填後：' + JSON.stringify(tally(items)));
      assert.deepEqual(items.filter(item => item.name === '方位對照').map(item => [item.status, item.detail]), [['待補資料', MESSAGES.unknown]]);
      kept(items, 'C');
      await overlayShown(false, 'C 手填後');
      await snap('feng-plan-manual');
      assert.equal(inputRejection.used, 1, 'C：那次 400 的瀏覽器錯誤訊息恰好排除一次');
    } finally {
      inputRejection = null;
      await page.unroute('**/api/generate-space');
      await page.evaluate(() => sessionStorage.removeItem('interior-design.flow')).catch(() => {});
    }
  });

  group = null;
  await step('沒有程式錯誤', async () => {
    if (teardown.length) console.log(width + ' px 離開中的頁面中止貼圖 ' + teardown.length + ' 筆（pagehide 之後，不算錯誤）');
    assert.equal(errors.length, 0, errors.join(' | '));
  });
  await context.close();
}

for (const viewport of [{width:320,height:720}, {width:375,height:812}, {width:768,height:1024}, {width:1024,height:768}, {width:1920,height:1080}]) {
  if (shard !== 'all' && shard !== 'overflow') continue;
  const page = await browser.newPage({viewport, reducedMotion:'reduce'});
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') pageErrors.push('console: ' + message.text()); });
  try {
    for (const route of ['entry', 'idea', 'refine', 'space', 'result', 'pricing', 'whole', 'members', 'billing', 'settings']) {
      // A fresh document for every route (AD-025): this step checks layout, not navigation. Changing only the hash kept
      // the previous page's timers and pending work alive, and on CI the target page sometimes never appeared.
      await page.goto('about:blank');
      await page.goto(base + '#' + route + '?project=oak');
      try {
        await page.locator('body[data-page="' + route + '"]').waitFor({timeout:10000});
      } catch (error) {
        const at = await page.evaluate(() => ({hash:location.hash, page:document.body?.dataset.page})).catch(() => ({}));
        throw new Error(route + ' 沒有出現：停在 ' + at.hash + '（data-page=' + at.page + '）'
          + (pageErrors.length ? '；頁面錯誤：' + pageErrors.join(' | ') : '；沒有頁面錯誤') + '；' + error.message.split('\n')[0]);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 1, route + ' 有水平捲動 ' + overflow + 'px');
    }
    if (viewport.width === 1920) {
      // Wide canvas: the whole-home plan grows past its 700px design size and its rooms stay clickable where drawn.
      await page.goto(base + '#pricing?project=oak');
      await page.getByRole('button', {name:'試玩進階', exact:true}).click();
      await page.waitForFunction(() => /^#(signup|checkout)\?/.test(location.hash));
      if (new URL(page.url()).hash.startsWith('#signup')) await page.getByRole('button', {name:'用 LINE 繼續', exact:true}).click();
      await page.getByRole('button', {name:'開啟進階試玩，開始編輯', exact:true}).click();
      await page.waitForFunction(() => location.hash.startsWith('#edit?'));
      await page.goto(base + '#feng?project=oak');
      const plan = page.locator('.workspace-grid>.plan-stage .plan');
      await plan.waitFor();
      const [planBox, stageBox] = [await plan.boundingBox(), await page.locator('.workspace-grid>.plan-stage').boundingBox()];
      assert.ok(planBox.width / stageBox.width >= .6, '1920 寬整戶平面圖只佔畫布 ' + Math.round(planBox.width / stageBox.width * 100) + '%');
      assert.ok(planBox.y >= stageBox.y && planBox.y + planBox.height <= stageBox.y + stageBox.height, '整戶平面圖超出畫布');
      const kitchen = await plan.getByRole('button', {name:/^廚房/}).boundingBox();
      await page.mouse.click(kitchen.x + kitchen.width / 2, kitchen.y + kitchen.height / 2);
      assert.equal(await plan.getByRole('button', {name:/^廚房/}).getAttribute('aria-pressed'), 'true');
      const pin = await page.locator('.plan-float-pin').first().boundingBox();
      const pinX = pin.x + pin.width / 2, pinY = pin.y + pin.height / 2;
      assert.ok(pinX > kitchen.x && pinX < kitchen.x + kitchen.width && pinY > kitchen.y && pinY < kitchen.y + kitchen.height,
        '「開門見灶」的編號須落在廚房內');
    }
    console.log(viewport.width + ' px：主要頁面沒有水平溢位 通過');
  } catch (error) {
    failures.push(viewport.width + ' px：' + error.message);
  } finally {
    await page.close();
  }
}

await browser.close();
await rm(catalogDir, { recursive:true, force:true });
if (failures.length) {
  console.error('\n' + failures.length + ' 項失敗：\n' + failures.join('\n'));
  process.exit(1);
}
console.log('\n全部通過');
