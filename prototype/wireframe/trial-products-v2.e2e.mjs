// AD-102: trial products on a RoomState v2 room give the same result as on v1, at 1440 and 390 px.
//   The same living room twice: as v1 (the switch off in that browser, so it stays v1) and converted to v2.
//   1. Materials page (D1) 換一款 on the sofa: the same card, note, quote; in the editor the same plan and 「你改過的」.
//   2. Editor 換一件 on the sofa, coffee table and chair: the same plan (each product's footprint and angle), quote and
//      「你改過的」; back to the room's own piece (換回這件 or one of its shapes): the same again, also after a reload.
//   3. The sofa in 霧灰布, a trial product, 換回這件: the sofa comes back in 霧灰布 on both.
// Usage: node prototype/wireframe/trial-products-v2.e2e.mjs <preview URL> [screenshot dir]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { createCatalogResolver } from '../fast-route/lib/catalog-resolver.js';
import { convertV1ToV2 } from '../fast-route/lib/room-convert.js';
import { emptyRoomState } from '../fast-route/lib/edit-commands.js';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
const shots = process.argv[3];
if (shots) mkdirSync(shots, {recursive:true});
const catalog = createCatalogResolver(await (await fetch(new URL('/api/catalog-document', base))).json());
const living = {w:5.6, d:4.7, h:2.8, space:'客廳'};
const home = {spaces:[{id:'s-living', name:'客廳', kind:'客廳', room:0, defaults:[5.6, 4.7], w:'5.6', d:'4.7', h:'2.8'}], activeSpace:0, livingRoomId:'s-living'};
const v1 = {signedIn:true, seen3D:true, unlocked:true, editMode:'plan', ...home, style:0, edits:emptyRoomState(), changedRooms:{$set:[]},
  chairChanged:false, history:[], future:[]};
const converted = convertV1ToV2(living, emptyRoomState(), catalog).state;
const v2 = {...v1, edits:converted, editsBaseline:structuredClone(converted)};
const browser = await chromium.launch();

async function open(width, id, draft, route, kind) {
  const context = await browser.newContext({viewport:{width, height:900}, reducedMotion:'reduce'});
  await context.addInitScript(([key, id, draft, kind]) => {
    // The v1 room stays v1: its first change would make it v2 otherwise (AD-102).
    if (kind === 'v1') localStorage.setItem('interior-design.roomstate-v2.convert-on-open', 'off');
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem(key, JSON.stringify({v:2, id, name:'試用商品', rev:1, draft}));
      sessionStorage.setItem('seeded', '1');
    }
  }, ['interior-design.project.v2:' + id, id, draft, kind]);
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(new URL(route, base).href);
  return {context, page, errors, main:page.locator('main')};
}
const stored = async (page, id) => page.evaluate(async id => { await window.draftStore.idle(); return (await window.draftStore.read(id)).draft; }, id);
/** The editor's plan (every piece's box, angle and product), quote and 「你改過的」. Numbers rounded as drawn. */
async function editorView(main) {
  await main.locator('.panel-tab-body').waitFor();
  return {
    quote:(await main.locator('.quote-fold .stage-quote strong').first().textContent())?.trim(),
    edited:await main.locator('.edited-rows li').allTextContents(),
    plan:await main.locator('svg[aria-label="可編輯的平面配置"]').evaluate(svg => [...svg.querySelectorAll('[data-piece]')].map(node => {
      const data = Object.fromEntries(Object.entries(node.dataset).map(([key, value]) => [key, value !== '' && Number.isFinite(Number(value)) ? Number(Number(value).toFixed(4)) : value]));
      return JSON.stringify([data, node.getAttribute('transform'), [...node.querySelectorAll('rect')].map(rect => ['x', 'y', 'width', 'height'].map(name => Number(rect.getAttribute(name)).toFixed(1)).join(','))]);
    }).sort()),
  };
}
async function pick(main, label) {
  await main.locator('.panel-tab-body').waitFor();
  const tools = main.locator('.edit-advanced');
  if (await tools.count() && !(await tools.evaluate(node => node.open))) await tools.locator('summary').click();
  await main.getByRole('tab', {name:'選中', exact:true}).click();
  await main.getByRole('combobox', {name:'正在編輯', exact:true}).selectOption({label});
}
/** Runs the same steps on the v1 and the v2 room and returns what each showed. */
async function both(width, name, steps) {
  const out = {};
  for (const [kind, draft] of [['v1', v1], ['v2', v2]]) {
    const id = `ad102-${width}-${name}-${kind}`;
    const s = await open(width, id, draft, '#edit?project=' + id, kind);
    out[kind] = await steps(s, id, kind);
    out[kind].v = (await stored(s.page, id)).edits.v;
    assert.deepEqual(s.errors, [], `${width}px ${name} ${kind}: no page errors`);
    await s.context.close();
  }
  assert.equal(out.v1.v, 1, 'the v1 room stayed v1');
  assert.equal(out.v2.v, 2, 'the v2 room stayed v2');
  return out;
}

try {
  for (const width of [1440, 390]) {
    // 1. D1 換一款 on the sofa.
    const d1 = await both(width, 'd1', async ({page, main}, id, kind) => {
      await page.goto(new URL('#materials?project=' + id, base).href);
      await main.getByRole('heading', {level:1}).waitFor();
      const views = main.getByRole('group', {name:'房間檢視'});
      if (await views.count()) await views.getByRole('button', {name:'等角', exact:true}).click();
      await main.getByRole('group', {name:'選擇客廳家具'}).getByRole('button', {name:'沙發', exact:true}).click();
      await main.getByRole('heading', {level:1, name:'沙發的規格示例'}).waitFor();
      const options = main.getByRole('group', {name:'換一款'});
      const offered = await options.getByRole('button').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')));
      await options.getByRole('button', {name:/^好一點：換成/}).waitFor({timeout:15000});
      await options.getByRole('button', {name:/^好一點：換成/}).click();
      await main.locator('.materials-note').waitFor();
      const result = {offered, note:await main.locator('.materials-note').textContent(), card:await main.locator('.product-spotlight .spot-meta').innerText(),
        current:await options.getByRole('button', {pressed:true}).getAttribute('aria-label')};
      if (shots) await page.screenshot({path:`${shots}/${width}-${kind}-d1-sofa.png`});
      await page.goto(new URL('#edit?project=' + id, base).href);
      result.editor = await editorView(main);
      return result;
    });
    assert.deepEqual(d1.v2, {...d1.v1, v:2}, `${width}px D1 換一款: v2 shows what v1 shows`);
    assert.match(d1.v2.editor.edited.join('|'), /^沙發 換成試用商品 /, 'one row: the product');
    assert.equal(d1.v2.editor.edited.length, 1);

    // 2. Editor 換一件 on each piece, then back to the room's own piece, then a reload.
    for (const label of ['沙發', '茶几', '單椅']) {
      const swap = await both(width, 'swap-' + label.charCodeAt(0), async ({page, main}, id, kind) => {
        await pick(main, label);
        const product = main.getByRole('group', {name:'試用商品'}).locator('.catalog-product:enabled').first();
        await product.waitFor({timeout:30000});
        const picked = (await product.innerText()).replace(/\s+/g, ' ');
        await product.click();
        await main.locator('.edit-message').filter({hasText:'已換成'}).waitFor();
        const after = await editorView(main);
        if (shots && label !== '沙發') await page.screenshot({path:`${shots}/${width}-${kind}-swap-${label}.png`});
        // The room's own piece: 換回這件 (sofa, chair) or the shape it had (coffee table).
        const own = main.getByRole('group', {name:label + '的款式'}).locator('.option-card').first();
        const ownText = (await own.innerText()).replace(/\s+/g, ' ');
        await own.click();
        await main.locator('.edit-message').filter({hasText:/換成|換回|已換/}).waitFor();
        const back = await editorView(main);
        await page.reload();
        const reloaded = await editorView(main);
        return {picked, after, ownText, back, reloaded};
      });
      assert.deepEqual(swap.v2, {...swap.v1, v:2}, `${width}px 換一件 ${label}: v2 shows what v1 shows`);
      assert.equal(swap.v2.after.edited.length, 1, `${label}: one row, the product (not also a turn)`);
      assert.deepEqual(swap.v2.back.edited, [], `${label}: back to the room's own piece, nothing changed`);
    }

    // 3. The sofa's fabric survives a trial product.
    const fabric = await both(width, 'fabric', async ({main}) => {
      await pick(main, '沙發');
      await main.getByRole('group', {name:'沙發的材質'}).getByRole('button', {name:/^霧灰布/}).click();
      const product = main.getByRole('group', {name:'試用商品'}).locator('.catalog-product:enabled').first();
      await product.waitFor({timeout:30000});
      await product.click();
      await main.locator('.edit-message').filter({hasText:'已換成'}).waitFor();
      await main.getByRole('group', {name:'沙發的款式'}).locator('.option-card').first().click();
      await main.getByRole('group', {name:'沙發的材質'}).getByRole('button', {name:/^霧灰布/, pressed:true}).waitFor();
      return editorView(main);
    });
    assert.deepEqual(fabric.v2, {...fabric.v1, v:2}, `${width}px the sofa back in 霧灰布 on both`);
    console.log(`${width}px trial products on RoomState v2 match v1 (D1 換一款, 換一件 ×3 and back, fabric kept): PASS`);
  }
} finally {
  await browser.close();
}
