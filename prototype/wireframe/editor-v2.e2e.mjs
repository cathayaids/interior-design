// AD-088 (F-061-3): the editor on a room saved as RoomState v2, at 1440 and 390 px.
//   1. The same steps (colourway, remove, undo, redo, move, variant) on a v1 draft and on its v2 conversion give the
//      same plan drawing and the same quote after every step.
//   2. After the conversion, moving one chair lists only that chair in 「你改過的」 (D9 a); its row puts it back.
//   3. A rug saved at 3700 mm is cut by the catalogue check, with the short notice (6.1).
//   4. A smaller room keeps every position (D8 a): pieces at most half outside come back in, with a notice.
// Usage: node prototype/wireframe/editor-v2.e2e.mjs <preview URL> [screenshot dir]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { createCatalogResolver } from '../fast-route/lib/catalog-resolver.js';
import { convertV1ToV2 } from '../fast-route/lib/room-convert.js';
import { emptyRoomState } from '../fast-route/lib/edit-commands.js';
import { placementKeys } from '../fast-route/lib/placements-layout.js';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
const shots = process.argv[3];
if (shots) mkdirSync(shots, {recursive:true});
const doc = await (await fetch(new URL('/api/catalog-document', base))).json();
const catalog = createCatalogResolver(doc);
const living = {w:5.6, d:4.7, h:2.8, space:'客廳'};
const converted = () => convertV1ToV2(living, emptyRoomState(), catalog).state;
const key = 'interior-design.project.v2:demo-91';
// One named living room of a known size, so the v1 page and the converted v2 state use the same room.
const home = (w = 5.6) => ({spaces:[{id:'s-living', name:'客廳', kind:'客廳', room:0, defaults:[5.6, 4.7], w:String(w), d:'4.7', h:'2.8'}],
  activeSpace:0, livingRoomId:'s-living'});
const browser = await chromium.launch();

async function open(width, draft) {
  const context = await browser.newContext({viewport:{width, height:900}, reducedMotion:'reduce'});
  await context.addInitScript(([key, draft]) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem(key, JSON.stringify({v:2, id:'demo-91', name:'v2 編輯器', rev:1, draft}));
      sessionStorage.setItem('seeded', '1');
    }
  }, [key, {signedIn:true, seen3D:true, unlocked:true, editMode:'plan', ...home(), ...draft}]);
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(new URL('#edit?project=demo-91', base).href);
  const main = page.locator('main');
  await main.locator('.panel-tab-body').waitFor();
  const button = name => main.getByRole('button', {name, exact:typeof name === 'string'});
  const openTools = async () => {
    const tools = main.locator('.edit-advanced');
    if (await tools.count() && !(await tools.evaluate(node => node.open))) await tools.locator('summary').click();
  };
  const pick = async name => {
    await openTools();
    await main.getByRole('tab', {name:'選中', exact:true}).click();
    await main.getByRole('combobox', {name:'正在編輯', exact:true}).selectOption({label:name});
  };
  // What the owner sees: the plan's pieces (where, how big, which colour) and the quote.
  const view = async () => ({
    quote:(await main.locator('.quote-fold .stage-quote strong').first().textContent())?.trim(),
    plan:await main.locator('svg[aria-label="可編輯的平面配置"]').evaluate(svg => [...svg.querySelectorAll('[data-piece]')]
      .map(node => [node.dataset.piece, node.getAttribute('transform'), ...[...node.querySelectorAll('rect')].map(rect =>
        ['x', 'y', 'width', 'height'].map(name => Number(rect.getAttribute(name)).toFixed(1)).join(',') + ',' + (rect.style.fill || rect.getAttribute('fill')))].join('|'))
      .sort()),
  });
  const rows = async () => (await main.locator('.edited-rows li').allTextContents()).map(text => text.replace(/\s+/g, ' ').trim());
  return {context, page, main, button, pick, view, rows, errors};
}

try {
  for (const width of [1440, 390]) {
    // 1. Parity, step by step.
    const v1 = await open(width, {});
    const v2 = await open(width, {edits:converted()});
    const steps = [
      ['開始', async () => {}],
      ['單椅換墨綠', async tab => { await tab.pick('單椅'); await tab.main.getByRole('group', {name:'單椅的材質'}).getByRole('button', {name:/^墨綠絨布/}).click(); }],
      ['沙發換霧灰', async tab => { await tab.pick('沙發'); await tab.main.getByRole('group', {name:'沙發的材質'}).getByRole('button', {name:/^霧灰布/}).click(); }],
      ['拿掉沙發', async tab => { await tab.button('拿掉').click(); await tab.button('拿掉沙發').click(); }],
      ['復原', async tab => { await tab.button('復原上一步').click(); }],
      ['重做', async tab => { await tab.button('重做').click(); }],
      ['再復原', async tab => { await tab.button('復原上一步').click(); }],
      ['移動茶几', async tab => { await tab.pick('茶几'); await tab.button('位置').click(); await tab.button('往右移 5 公分').click(); }],
      ['換茶几款式', async tab => { await tab.main.getByRole('group', {name:'茶几的款式'}).getByRole('button', {name:/^長茶几/}).click(); }],
      ['單椅換回磚紅', async tab => { await tab.pick('單椅'); await tab.main.getByRole('group', {name:'單椅的材質'}).getByRole('button', {name:/^磚紅絨布/}).click(); }],
    ];
    for (const [label, step] of steps) {
      await step(v1); await step(v2);
      assert.deepEqual(await v2.view(), await v1.view(), `${width}px ${label}: v2 draws and prices as v1`);
    }
    if (shots) {
      await v1.page.screenshot({path:`${shots}/${width}-before-v1-steps.png`, fullPage:false});
      await v2.page.screenshot({path:`${shots}/${width}-after-v2-steps.png`, fullPage:false});
    }
    assert.deepEqual(v1.errors, []); assert.deepEqual(v2.errors, []);
    const saved = await v2.page.evaluate(async () => { await window.draftStore.idle(); return window.draftStore.read('demo-91'); });
    assert.equal(saved.draft.edits.v, 2, 'the room stays v2 after editing');
    await v1.context.close(); await v2.context.close();

    // 2. D9 (a): after the conversion, one moved chair is the only row; its row puts it back.
    if (shots) {
      // Before: the v1 page lists the same move against the system layout.
      const old = await open(width, {});
      await old.pick("單椅"); await old.button("位置").click(); await old.button("往右移 5 公分").click();
      await old.main.locator(".edited-rows").first().screenshot({path:`${shots}/${width}-before-edited-rows.png`});
      await old.context.close();
      // Before: the v1 page redraws a smaller room from scratch.
      const oldRoom = await open(width, home(4.6));
      await oldRoom.page.screenshot({path:`${shots}/${width}-before-room-resize.png`});
      await oldRoom.context.close();
    }
    const chair = await open(width, {edits:converted()});
    assert.deepEqual(await chair.rows(), [], 'nothing changed since the conversion');
    await chair.pick('單椅');
    await chair.button('位置').click();
    await chair.button('往右移 5 公分').click();
    const listed = await chair.rows();
    assert.equal(listed.length, 1, `${width}px only the chair is listed: ${listed}`);
    assert.match(listed[0], /單椅.*已移動配置/);
    if (shots) await chair.main.locator('.edited-rows').first().screenshot({path:`${shots}/${width}-after-edited-rows.png`});
    await chair.main.locator('.edited-rows li').first().getByRole('button').first().click();
    assert.deepEqual(await chair.rows(), [], 'its row puts the chair back');
    assert.deepEqual(chair.errors, []);
    await chair.context.close();

    // 3. 6.1: a rug saved larger than the catalogue allows is cut, and the owner is told once.
    const rugState = converted(), keys = placementKeys(rugState, catalog);
    const rug = rugState.placements.find(p => keys[p.instanceId] === 'rug');
    Object.assign(rug, {sizeMm:{w:3700, d:1950}, origin:'user'});
    const sized = await open(width, {edits:rugState});
    await sized.page.getByText('地毯已調成可用的最大尺寸 3.5 公尺', {exact:false}).waitFor();
    // The storage notices are drawn again once the save settles (showStorageNotice after draftStore.idle): the notice
    // found above can be the one that is replaced. Measure the one that stays, once it is visible.
    await sized.page.evaluate(() => window.draftStore.idle());
    await sized.page.locator(".size-adjusted").waitFor();
    assert.ok((await sized.page.locator(".size-adjusted").boundingBox()).height < 120, "the notice reads as one short line, not a word per line");
    assert.deepEqual(await sized.rows(), [], "a catalogue correction is not something the owner changed");
    if (shots) await sized.page.screenshot({path:`${shots}/${width}-after-size-notice.png`});
    assert.deepEqual(sized.errors, []);
    await sized.context.close();

    // 4. D8 (a): converted at 5.6 × 4.7 m, opened in a 4.6 × 4.7 m room: nothing is recomputed, pieces come back in.
    const wide = convertV1ToV2({...living, w:5.6}, emptyRoomState(), catalog).state;
    const smaller = await open(width, {...home(4.6), edits:wide});
    await smaller.page.getByText(/房間尺寸變了，(已把.*移回房間內|這幾件有一半以上在房間外)/).first().waitFor();
    // The banner is in view and not under the toolbar.
    assert.ok(await smaller.page.locator(".edit-replace").first().evaluate(node => { const r = node.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 20, r.top + r.height / 2); return node.contains(hit); }), "the resize banner can be read");
    if (shots) await smaller.page.screenshot({path:`${shots}/${width}-after-room-resize.png`});
    assert.deepEqual(smaller.errors, []);
    await smaller.context.close();
    console.log(`${width}px RoomState v2 editor: parity, 你改過的, size notice and room resize: PASS`);
  }
} finally {
  await browser.close();
}
