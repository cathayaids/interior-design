// AD-099: several pieces moved together in the plan, at 1440 and 390 px.
//   1. Shift-click (1440) or the 「多選」 button (390) picks two pieces; dragging one carries both by the same shift.
//   2. The move is one history step: one 復原 puts both back.
//   3. A move that would push a piece through a wall is refused as a whole; nothing moves.
//   4. A locked piece cannot be added to the group; a plain drag of one piece still moves just that piece.
// Usage: node prototype/wireframe/multi-move.e2e.mjs <preview URL> [screenshot dir]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { convertV1ToV2 } from '../fast-route/lib/room-convert.js';
import { emptyRoomState } from '../fast-route/lib/edit-commands.js';
import { createCatalogResolver } from '../fast-route/lib/catalog-resolver.js';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
const shots = process.argv[3];
if (shots) mkdirSync(shots, {recursive:true});
const doc = await (await fetch(new URL('/api/catalog-document', base))).json();
const catalog = createCatalogResolver(doc);
const living = {w:5.6, d:4.7, h:2.8, space:'客廳'};
const key = 'interior-design.project.v2:demo-99';
const home = () => ({spaces:[{id:'s-living', name:'客廳', kind:'客廳', room:0, defaults:[5.6, 4.7], w:'5.6', d:'4.7', h:'2.8'}], activeSpace:0, livingRoomId:'s-living'});
const browser = await chromium.launch();

async function open(width, draft = {}) {
  const context = await browser.newContext({viewport:{width, height:900}, reducedMotion:'reduce', hasTouch:width < 500});
  await context.addInitScript(([key, draft]) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem(key, JSON.stringify({v:2, id:'demo-99', name:'多選', rev:1, draft}));
      sessionStorage.setItem('seeded', '1');
    }
  }, [key, {signedIn:true, seen3D:true, unlocked:true, editMode:'plan', ...home(), ...draft}]);
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(new URL('#edit?project=demo-99', base).href);
  const main = page.locator('main');
  await main.locator('.panel-tab-body').waitFor();
  const piece = name => main.locator(`svg[aria-label="可編輯的平面配置"] [data-piece="${name}"]`);
  const at = async name => { const node = piece(name); return {x:Number(await node.getAttribute('data-x')), z:Number(await node.getAttribute('data-z'))}; };
  const centre = async name => { const box = await piece(name).boundingBox(); return {x:box.x + box.width / 2, y:box.y + box.height / 2}; };
  const drag = async (name, dx, dy) => {
    const from = await centre(name);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + dx / 2, from.y + dy / 2, {steps:4});
    await page.mouse.move(from.x + dx, from.y + dy, {steps:4});
    await page.mouse.up();
  };
  const click = async (name, shift) => {
    const from = await centre(name);
    if (shift) await page.keyboard.down('Shift');
    await page.mouse.click(from.x, from.y);
    if (shift) await page.keyboard.up('Shift');
  };
  const status = async () => (await main.locator('.arrangement-stage [role=status]').first().textContent())?.trim();
  return {context, page, main, piece, at, drag, click, status, errors, button:name => main.getByRole('button', {name, exact:true})};
}

const near = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-3, `${label}: ${a} vs ${b}`);
const v2 = () => convertV1ToV2(living, emptyRoomState(), catalog).state;

try {
  for (const width of [1440, 390]) {
    for (const [kind, edits] of [['v1', undefined], ['v2', v2()]]) {
      const t = await open(width, edits ? {edits} : {});
      const label = `${width}px ${kind}`;
      const before = {sofa:await t.at('sofa'), table:await t.at('table'), chair:await t.at('chair')};
      if (width < 500) await t.button('多選').click();
      await t.click('sofa', width >= 500);
      await t.click('table', width >= 500);
      await t.page.waitForFunction(() => document.querySelectorAll('.move-piece.multi-picked').length === 2);
      assert.match(await t.status(), /已選 2 件/, label);
      if (shots && kind === 'v1') await t.page.screenshot({path:`${shots}/${width}-after-picked.png`});

      // 1. one drag carries both
      await t.drag('sofa', 25, 0);
      await t.page.waitForFunction(([sofa]) => Number(document.querySelector('[data-piece="sofa"]').dataset.x) !== sofa, [before.sofa.x]);
      const sofa = await t.at('sofa'), table = await t.at('table');
      near(sofa.z, before.sofa.z, label + ' sofa z');
      assert.ok(sofa.x > before.sofa.x, label + ' the sofa moved');
      near(table.x - before.table.x, sofa.x - before.sofa.x, label + ' same shift');
      near(table.z - sofa.z, before.table.z - before.sofa.z, label + ' same distance');
      const chair = await t.at('chair');
      near(chair.x, before.chair.x, label + ' the chair stays'); near(chair.z, before.chair.z, label + ' the chair stays');
      if (shots && kind === 'v1') await t.page.screenshot({path:`${shots}/${width}-after-group-moved.png`});

      // 2. one history step
      await t.button('復原上一步').click();
      await t.page.waitForFunction(([sofa]) => Math.abs(Number(document.querySelector('[data-piece="sofa"]').dataset.x) - sofa) < 1e-3, [before.sofa.x]);
      near((await t.at('table')).x, before.table.x, label + ' one undo puts the table back too');

      // 3. through the wall: refused as a whole
      await t.page.evaluate(() => {});
      const picked = await t.page.locator('.move-piece.multi-picked').count();
      if (picked < 2) { await t.click('sofa', width >= 500); await t.click('table', width >= 500); }
      await t.drag('sofa', -600, 0);
      const msg = await t.status();
      near((await t.at('sofa')).x, before.sofa.x, label + ' refused: sofa stays');
      near((await t.at('table')).x, before.table.x, label + ' refused: table stays');
      assert.match(msg, /放不下|超出|碰|邊界|重疊/, label + ' says why: ' + msg);
      if (shots && kind === 'v1') await t.page.screenshot({path:`${shots}/${width}-after-group-refused.png`});
      assert.deepEqual(t.errors, [], label);
      await t.context.close();
    }

    // 4. plain drag with no group still moves one piece (single path as before)
    const one = await open(width);
    const was = {sofa:await one.at('sofa'), table:await one.at('table')};
    await one.drag('table', 25, 0);
    await one.page.waitForFunction(([x]) => Number(document.querySelector('[data-piece="table"]').dataset.x) !== x, [was.table.x]);
    near((await one.at('sofa')).x, was.sofa.x, `${width}px a single drag moves one piece`);
    await one.context.close();

    // locked pieces do not join; the sofa is picked on its own and the group stays short
    const locked = await open(width, {edits:{...emptyRoomState(), locked:['sofa']}});
    if (width < 500) await locked.button('多選').click();
    await locked.click('table', width >= 500);
    await locked.click('sofa', width >= 500);
    await locked.page.waitForTimeout(300);
    assert.equal(await locked.page.locator('[data-piece="sofa"].multi-picked').count(), 0, `${width}px a locked sofa does not join`);
    assert.match(await locked.status(), /鎖定/, `${width}px says why`);
    await locked.context.close();

    // 3D: the same through the 3D view (Shift-click / 多選 button, one drag, one undo)
    const three = await open(width, {editMode:'3d'});
    await three.page.waitForFunction(() => window.roomEditor3D?.locate('sofa') && window.roomEditor3D?.locate('table'), null, {timeout:30000});
    const edge = name => three.page.evaluate(n => window.roomEditor3D.bounds(n), name);
    const spot = name => three.page.evaluate(n => window.roomEditor3D.locate(n), name);
    const tap = async (name, shift) => {
      const s = await spot(name);
      if (shift) await three.page.keyboard.down('Shift');
      await three.page.mouse.click(s.x, s.y);
      if (shift) await three.page.keyboard.up('Shift');
    };
    const was3 = {sofa:await edge('sofa'), table:await edge('table'), chair:await edge('chair')};
    if (width < 500) await three.main.getByRole('button', {name:'多選', exact:true}).click();
    await tap('sofa', width >= 500);
    await tap('table', width >= 500);
    await three.page.waitForFunction(() => window.roomEditor3D.group().length === 2);
    assert.deepEqual((await three.page.evaluate(() => window.roomEditor3D.group())).sort(), ['sofa', 'table'], `${width}px 3D group`);
    if (shots) await three.page.screenshot({path:`${shots}/${width}-after-3d-picked.png`});
    const from = await spot('sofa');
    await three.page.mouse.move(from.x, from.y);
    await three.page.mouse.down();
    await three.page.mouse.move(from.x + 20, from.y + 8, {steps:5});
    await three.page.mouse.move(from.x + 40, from.y + 16, {steps:5});
    await three.page.mouse.up();
    await three.page.waitForFunction(([minX]) => Math.abs(window.roomEditor3D.bounds('sofa').minX - minX) > 0.02, [was3.sofa.minX]).catch(async error => { throw new Error(error.message + ' | ' + (await three.page.locator('[role=status]').allTextContents()).join(' / ') + ' | group ' + (await three.page.evaluate(() => window.roomEditor3D.group()))); });
    const now3 = {sofa:await edge('sofa'), table:await edge('table'), chair:await edge('chair')};
    near(now3.table.minX - was3.table.minX, now3.sofa.minX - was3.sofa.minX, `${width}px 3D same shift in x`);
    near(now3.table.minZ - was3.table.minZ, now3.sofa.minZ - was3.sofa.minZ, `${width}px 3D same shift in z`);
    near(now3.chair.minX, was3.chair.minX, `${width}px 3D the chair stays`);
    if (shots) await three.page.screenshot({path:`${shots}/${width}-after-3d-group-moved.png`});
    await three.button('復原上一步').click();
    await three.page.waitForFunction(([minX]) => Math.abs(window.roomEditor3D.bounds('sofa').minX - minX) < 0.005, [was3.sofa.minX]);
    near((await edge('table')).minX, was3.table.minX, `${width}px 3D one undo puts both back`);
    assert.deepEqual(three.errors, [], `${width}px 3D`);
    await three.context.close();
  }
  console.log('PASS multi-move.e2e');
} finally {
  await browser.close();
}
