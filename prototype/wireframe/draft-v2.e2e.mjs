// AD-089 (F-061-4): local drafts become RoomState v2 when opened, at 1440 and 390 px.
//   1. An old v1 draft with undo steps opens converted: it draws and prices as the same room converted by the shared
//      converter, v1Backup is saved, 「之前的復原步驟已清除」 shows once, undo stops at the conversion, and reopening
//      converts nothing again.
//   2. A v2 draft file whose rug was edited past the catalogue is imported with the size cut back, and says so.
//   3. A draft file whose v2 room is not valid is refused.
//   4. AD-091: one v2 room open in two tabs of one browser, both edited and saved. The tab that saves second (it read the
//      same version and heard nothing of the first) does not overwrite: its design becomes a copy, it says so, and both
//      designs open whole from 「我的空間」.
// Usage: node prototype/wireframe/draft-v2.e2e.mjs <preview URL> [screenshot dir]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { createCatalogResolver } from '../fast-route/lib/catalog-resolver.js';
import { convertV1ToV2 } from '../fast-route/lib/room-convert.js';
import { emptyRoomState } from '../fast-route/lib/edit-commands.js';
import { placementKeys } from '../fast-route/lib/placements-layout.js';
import { foldColourways } from '../fast-route/lib/editor-v2.js';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
const shots = process.argv[3];
if (shots) mkdirSync(shots, {recursive:true});
const doc = await (await fetch(new URL('/api/catalog-document', base))).json();
const catalog = createCatalogResolver(doc);
const living = {w:5.6, d:4.7, h:2.8, space:'客廳'};
const key = id => 'interior-design.project.v2:' + id;
const home = {spaces:[{id:'s-living', name:'客廳', kind:'客廳', room:0, defaults:[5.6, 4.7], w:'5.6', d:'4.7', h:'2.8'}],
  activeSpace:0, livingRoomId:'s-living'};
const at = (state, name) => state.placements.find(p => placementKeys(state, catalog)[p.instanceId] === name);

// The owner's v1 room: the chair moved and the sofa in its second colourway, with the two steps in the undo history.
const system = convertV1ToV2(living, emptyRoomState(), catalog).state;
const chair = at(system, 'chair').position;
const moved = {...emptyRoomState(), positions:{chair:{x:Math.round((chair.x + 0.05) * 1000) / 1000, z:chair.z}}};
const snap = (edits, sofa) => ({edits, sofa, chair:false, tier:'base'});
const EDITED_AT = Date.UTC(2026, 10, 20);
const v1Draft = {signedIn:true, seen3D:true, unlocked:true, editMode:'plan', ...home, style:0, edits:moved,
  changedRooms:{$set:[0]}, chairChanged:false, editedAt:EDITED_AT,
  history:[
    {space:0, spaceId:'s-living', before:snap(emptyRoomState(), false), after:snap(emptyRoomState(), true), label:'沙發換成霧灰布', source:'user', at:EDITED_AT - 60000},
    {space:0, spaceId:'s-living', before:snap(emptyRoomState(), true), after:snap(moved, true), label:'單椅已移動', source:'user', at:EDITED_AT},
  ], future:[]};
// The same room converted here: what the page must draw and price after converting on its own.
const expected = foldColourways(convertV1ToV2(living, moved, catalog).state, {sofa:true, chair:false}, 0, catalog);
const browser = await chromium.launch();

// The conversion on opening is on by default since AD-102; `convert` false turns it off for that browser ('off').
async function open(width, id, draft, route = '#edit?project=' + id, convert = true) {
  const context = await browser.newContext({viewport:{width, height:900}, reducedMotion:'reduce'});
  await context.addInitScript(([key, id, draft, convert]) => {
    if (!convert) localStorage.setItem('interior-design.roomstate-v2.convert-on-open', 'off');
    if (draft && !sessionStorage.getItem('seeded')) {
      localStorage.setItem(key, JSON.stringify({v:2, id, name:'舊的客廳', rev:1, draft}));
      sessionStorage.setItem('seeded', '1');
    }
  }, [key(id), id, draft, convert]);
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(new URL(route, base).href);
  return {context, page, errors, main:page.locator('main')};
}
const view = async main => {
  await main.locator('.panel-tab-body').waitFor();
  return {
    quote:(await main.locator('.quote-fold .stage-quote strong').first().textContent())?.trim(),
    plan:await main.locator('svg[aria-label="可編輯的平面配置"]').evaluate(svg => [...svg.querySelectorAll('[data-piece]')]
      .map(node => [node.dataset.piece, node.getAttribute('transform'), ...[...node.querySelectorAll('rect')].map(rect =>
        ['x', 'y', 'width', 'height'].map(name => Number(rect.getAttribute(name)).toFixed(1)).join(',') + ',' + (rect.style.fill || rect.getAttribute('fill')))].join('|'))
      .sort()),
  };
};
const stored = async (page, id) => page.evaluate(async id => { await window.draftStore.idle(); return window.draftStore.read(id); }, id);
const undo = main => main.getByRole('button', {name:'復原上一步', exact:true});

try {
  for (const width of [1440, 390]) {
    // 0. Switched off in this browser: the same old draft opens as v1, exactly as before.
    const off = await open(width, 'demo-90', v1Draft, undefined, false);
    await off.main.locator('.panel-tab-body').waitFor();
    await off.page.evaluate(() => window.draftStore.idle());
    assert.equal(await off.page.locator('.history-cleared').count(), 0);
    assert.equal(await undo(off.main).isDisabled(), false, 'its undo steps are still there');
    const kept = await stored(off.page, 'demo-90');
    assert.deepEqual([kept.draft.edits.v, kept.draft.history.length, kept.draft.v1Backup, kept.draft.catalogRevisionSeen], [1, 2, undefined, undefined]);
    assert.deepEqual(off.errors, []);
    await off.context.close();

    // 1. Opening an old v1 draft converts it.
    const old = await open(width, 'demo-91', v1Draft);
    const notice = old.page.locator('.history-cleared');
    await notice.getByText('之前的復原步驟已清除').waitFor();
    // The storage notices are redrawn once the save settles: measure the one that stays.
    await old.page.evaluate(() => window.draftStore.idle());
    await notice.waitFor();
    assert.ok((await notice.boundingBox()).height < 120, `${width}px the notice is one short line`);
    const shown = await view(old.main);
    const reference = await open(width, 'demo-92', {...v1Draft, edits:expected, history:[]});
    assert.deepEqual(shown, await view(reference.main), `${width}px the converted room draws and prices as the converter's`);
    await reference.context.close();
    assert.equal(await undo(old.main).isDisabled(), true, 'the steps before the conversion are gone');
    assert.deepEqual(await old.main.locator('.edited-rows li').allTextContents(), [], 'D9 (a): nothing changed since the conversion');
    if (shots) await old.page.screenshot({path:`${shots}/${width}-after-open-converted.png`});
    let saved = await stored(old.page, 'demo-91');
    assert.equal(saved.draft.edits.v, 2, 'the room is saved as v2');
    assert.deepEqual(saved.draft.edits.placements, expected.placements);
    assert.deepEqual(saved.draft.v1Backup.rooms, [{spaceId:'s-living', edits:moved, colourways:{sofa:true, chair:false}}]);
    assert.ok(saved.draft.v1Backup.keepUntil - saved.draft.v1Backup.at >= 30 * 86400000 - 1000, 'kept for 30 days');
    assert.deepEqual([saved.draft.history, saved.draft.future], [[], []]);
    assert.equal(saved.draft.catalogRevisionCreated, catalog.revision);
    assert.equal(saved.draft.catalogRevisionSeen, catalog.revision);
    assert.equal(saved.draft.editedAt, EDITED_AT, 'a conversion is not the owner\'s edit');
    assert.equal(saved.draft.historyNotice, undefined, 'the notice is not saved');

    // Undo goes back as far as the conversion and no further.
    const tools = old.main.locator('.edit-advanced');
    if (await tools.count() && !(await tools.evaluate(node => node.open))) await tools.locator('summary').click();
    await old.main.getByRole('tab', {name:'選中', exact:true}).click();
    await old.main.getByRole('combobox', {name:'正在編輯', exact:true}).selectOption({label:'茶几'});
    await old.main.getByRole('button', {name:'位置', exact:true}).click();
    await old.main.getByRole('button', {name:'往右移 5 公分', exact:true}).click();
    assert.equal(await notice.count(), 0, 'told once: gone after the next edit');
    await undo(old.main).click();
    assert.deepEqual(await view(old.main), shown, 'undo returns to the converted room');
    assert.equal(await undo(old.main).isDisabled(), true, 'and stops there');
    assert.deepEqual(old.errors, []);

    // Reopening: already v2, nothing converted again, nothing said.
    await old.page.reload();
    await old.main.locator('.panel-tab-body').waitFor();
    assert.equal(await old.page.locator('.history-cleared').count(), 0);
    saved = await stored(old.page, 'demo-91');
    assert.equal(saved.draft.v1Backup.rooms.length, 1);
    assert.deepEqual(old.errors, []);
    await old.context.close();

    // 2. A v2 draft file with a rug edited past the catalogue's range.
    const rugState = structuredClone(expected);
    Object.assign(at(rugState, 'rug'), {sizeMm:{w:3700, d:1950}, origin:'user'});
    const fileDraft = {...v1Draft, edits:rugState, history:[]};
    const importer = await open(width, 'demo-93', null, '#homes');
    const upload = async (id, draft) => {
      await importer.main.locator('.dash-topbar .dash-more summary').click();
      await importer.page.locator('input[type=file][aria-label="選擇草稿檔"]').setInputFiles({name:'draft.json', mimeType:'application/json',
        buffer:Buffer.from(JSON.stringify({format:'interior-design.draft', v:1, id, name:'匯入的客廳', number:0, draft}))});
    };
    await upload('demo-94', fileDraft);
    const said = importer.page.getByRole('status').filter({hasText:'已匯入'});
    await said.filter({hasText:'地毯已調成可用的最大尺寸 3.5 公尺'}).waitFor();
    if (shots) await importer.page.screenshot({path:`${shots}/${width}-after-import-v2.png`});
    const imported = await stored(importer.page, 'demo-94');
    assert.deepEqual(at(imported.draft.edits, 'rug').sizeMm, {w:3500, d:1900}, 'the size is back in range');

    // 3. A v2 room that is not valid stops the import.
    const broken = structuredClone(expected);
    broken.placements.push(structuredClone(broken.placements[0]));
    await upload('demo-95', {...v1Draft, edits:broken, history:[]});
    await importer.page.getByText('房間資料不正確，沒有匯入').waitFor();
    assert.ok(!(await stored(importer.page, 'demo-95')), 'nothing was saved');
    assert.deepEqual(importer.errors, []);
    await importer.context.close();

    // 4. Two tabs, one v2 room, both edited and saved (AD-091).
    const tabs = await browser.newContext({viewport:{width, height:900}, reducedMotion:'reduce'});
    await tabs.addInitScript(([key, draft]) => {
      localStorage.removeItem('interior-design.roomstate-v2.convert-on-open');
      // Seeded once for the browser (both tabs share its storage), not once per tab.
      if (!localStorage.getItem('ad091-seeded')) {
        localStorage.setItem(key, JSON.stringify({v:2, id:'demo-96', name:'兩個分頁的客廳', rev:1, draft}));
        localStorage.setItem('ad091-seeded', '1');
      }
    }, [key('demo-96'), v1Draft]);
    const tabErrors = [];
    const openTab = async deaf => {
      const page = await tabs.newPage();
      page.on('pageerror', error => tabErrors.push(error.message));
      // Tab B hears nothing from tab A, as when both read the same version a moment apart: no BroadcastChannel and no
      // storage events reach the page. Its own saves still go through the store and its version check.
      if (deaf) await page.addInitScript(() => {
        window.BroadcastChannel = undefined;
        window.addEventListener('storage', event => event.stopImmediatePropagation(), true);
      });
      await page.goto(new URL('#edit?project=demo-96', base).href);
      const main = page.locator('main');
      await main.locator('.panel-tab-body').waitFor();
      await page.evaluate(() => window.draftStore.idle());
      return {page, main};
    };
    const pickIn = async (main, name) => {
      const tools = main.locator('.edit-advanced');
      if (await tools.count() && !(await tools.evaluate(node => node.open))) await tools.locator('summary').click();
      await main.getByRole('tab', {name:'選中', exact:true}).click();
      await main.getByRole('combobox', {name:'正在編輯', exact:true}).selectOption({label:name});
    };
    const tabA = await openTab(false);
    const start = await stored(tabA.page, 'demo-96');
    assert.equal(start.draft.edits.v, 2, 'the room is v2 before either tab edits');
    const tableAt = at(start.draft.edits, 'table').position;
    const chairId = at(start.draft.edits, 'chair').instanceId;
    const tabB = await openTab(true);
    assert.equal((await stored(tabB.page, 'demo-96')).rev, start.rev, 'both tabs read the same version');
    // A moves the coffee table and saves.
    await pickIn(tabA.main, '茶几');
    await tabA.main.getByRole('button', {name:'位置', exact:true}).click();
    await tabA.main.getByRole('button', {name:'往右移 5 公分', exact:true}).click();
    await tabA.page.evaluate(() => window.draftStore.idle());
    const first = await stored(tabA.page, 'demo-96');
    assert.equal(first.rev, start.rev + 1);
    assert.notDeepEqual(at(first.draft.edits, 'table').position, tableAt, 'tab A saved its move');
    assert.equal(new URL(tabB.page.url()).hash, '#edit?project=demo-96', 'tab B has not caught up');
    // B, still on the version both read, takes the chair out and saves.
    await pickIn(tabB.main, '單椅');
    await tabB.main.getByRole('button', {name:'拿掉', exact:true}).click();
    await tabB.main.getByRole('button', {name:'拿掉單椅', exact:true}).click();
    await tabB.page.waitForFunction(() => !location.hash.endsWith('project=demo-96'));
    const copyId = new URLSearchParams(new URL(tabB.page.url()).hash.split('?')[1]).get('project');
    const note = tabB.page.locator('.split-note');
    await note.getByText('另一個分頁先存了不同的修改。這一頁的版本已另存成「兩個分頁的客廳（另一個分頁的版本）」，兩份都在「我的空間」。', {exact:true}).waitFor();
    if (shots) await tabB.page.screenshot({path:`${shots}/${width}-after-two-tabs-conflict.png`});
    await tabB.page.evaluate(() => window.draftStore.idle());
    // Neither design is lost: A's is the project, B's is the copy, each whole and still v2.
    const original = await stored(tabB.page, 'demo-96'), copy = await stored(tabB.page, copyId);
    assert.ok(original && copy, 'both designs are stored');
    assert.equal(original.rev, first.rev, 'the second writer did not write over the first');
    assert.deepEqual(original.draft.edits, first.draft.edits, "tab A's design is whole");
    assert.ok(!original.draft.edits.removedDefaults.some(row => row.instanceId === chairId), "tab B's change is not in tab A's design");
    assert.equal(copy.draft.edits.v, 2);
    assert.ok(copy.draft.edits.removedDefaults.some(row => row.instanceId === chairId), "tab B's design has its change");
    assert.deepEqual(at(copy.draft.edits, 'table').position, tableAt, "tab A's move is not in tab B's design");
    assert.deepEqual([copy.name, copy.origin], ['兩個分頁的客廳（另一個分頁的版本）', {kind:'conflict', of:'demo-96'}]);
    // Both open from 「我的空間」 as they were saved.
    const homes = await tabs.newPage();
    homes.on('pageerror', error => tabErrors.push(error.message));
    await homes.goto(new URL('#homes', base).href);
    for (const id of ['demo-96', copyId]) await homes.locator('main a[href*="project=' + id + '"]').first().waitFor({state:'attached'});
    for (const [id, removedChair] of [['demo-96', false], [copyId, true]]) {
      await homes.goto(new URL('#edit?project=' + id, base).href);
      await homes.locator('main .panel-tab-body').waitFor();
      await homes.waitForFunction(want => Boolean(document.querySelector('.edited-rows')?.textContent.includes('已拿掉')) === want, removedChair);
    }
    assert.deepEqual(tabErrors, []);
    await tabs.close();

    // 5. AD-102: a new room. Untouched it stays v1 (it follows the style and room size); its first change makes it v2 in
    // that same step, so a reload keeps 「你改過的」 and undo, and nothing is converted or cleared again.
    const fresh = {...v1Draft, edits:emptyRoomState(), changedRooms:{$set:[]}, history:[], future:[]};
    const made = await open(width, 'demo-97', fresh);
    await made.page.evaluate(() => window.draftStore.idle());
    assert.equal((await stored(made.page, 'demo-97')).draft.edits.v, 1, 'an untouched room stays v1');
    if (shots) await made.page.screenshot({path:`${shots}/${width}-new-room-before-edit.png`});
    const madeTools = made.main.locator('.edit-advanced');
    if (await madeTools.count() && !(await madeTools.evaluate(node => node.open))) await madeTools.locator('summary').click();
    await made.main.getByRole('tab', {name:'選中', exact:true}).click();
    await made.main.getByRole('combobox', {name:'正在編輯', exact:true}).selectOption({label:'茶几'});
    await made.main.getByRole('button', {name:'位置', exact:true}).click();
    await made.main.getByRole('button', {name:'往右移 5 公分', exact:true}).click();
    const edited = await view(made.main);
    const rows = await made.main.locator('.edited-rows li').allTextContents();
    assert.equal(rows.length, 1, 'one row: ' + rows);
    assert.match(rows[0], /^茶几 已移動配置/);
    saved = await stored(made.page, 'demo-97');
    assert.deepEqual([saved.draft.edits.v, saved.draft.history.length, saved.draft.v1Backup], [2, 1, undefined], 'v2 in the same step, its undo step kept');
    assert.equal(saved.draft.catalogRevisionCreated, catalog.revision);
    // The same room converted as the shared converter does it, then the same move: what this step must have drawn.
    const moved2 = {...emptyRoomState(), positions:{table:{x:Math.round((at(system, 'table').position.x + 0.05) * 1000) / 1000, z:at(system, 'table').position.z}}};
    assert.deepEqual(saved.draft.edits.placements.map(({origin, ...p}) => p), convertV1ToV2(living, moved2, catalog).state.placements.map(({origin, ...p}) => p),
      'the step drew the room the converter would have');
    await made.page.reload();
    await made.main.locator('.panel-tab-body').waitFor();
    await made.page.evaluate(() => window.draftStore.idle());
    assert.equal(await made.page.locator('.history-cleared').count(), 0, 'nothing to tell: no undo step was dropped');
    assert.deepEqual(await made.main.locator('.edited-rows li').allTextContents(), rows, '「你改過的」 after the reload');
    assert.deepEqual(await view(made.main), edited, 'the same plan and quote after the reload');
    assert.equal(await undo(made.main).isDisabled(), false, 'its undo step is still there');
    if (shots) await made.page.screenshot({path:`${shots}/${width}-new-room-after-reload.png`});
    saved = await stored(made.page, 'demo-97');
    assert.deepEqual([saved.draft.edits.v, saved.draft.history.length, saved.draft.v1Backup], [2, 1, undefined]);
    // Undo puts the untouched room back (v1 again); redo the edited v2 room.
    await undo(made.main).click();
    assert.deepEqual(await made.main.locator('.edited-rows li').allTextContents(), []);
    assert.equal((await stored(made.page, 'demo-97')).draft.edits.v, 1);
    await made.main.getByRole('button', {name:'重做', exact:true}).click();
    assert.deepEqual(await view(made.main), edited, 'redo: the edited room again');
    assert.deepEqual(await made.main.locator('.edited-rows li').allTextContents(), rows);
    assert.deepEqual(made.errors, []);
    await made.context.close();
    // Switched off in this browser: the first change leaves the room v1, as before AD-102.
    const off98 = await open(width, 'demo-98', fresh, undefined, false);
    await off98.main.locator('.panel-tab-body').waitFor();
    const off98Tools = off98.main.locator('.edit-advanced');
    if (await off98Tools.count() && !(await off98Tools.evaluate(node => node.open))) await off98Tools.locator('summary').click();
    await off98.main.getByRole('tab', {name:'選中', exact:true}).click();
    await off98.main.getByRole('combobox', {name:'正在編輯', exact:true}).selectOption({label:'茶几'});
    await off98.main.getByRole('button', {name:'位置', exact:true}).click();
    await off98.main.getByRole('button', {name:'往右移 5 公分', exact:true}).click();
    assert.equal((await stored(off98.page, 'demo-98')).draft.edits.v, 1);
    await off98.context.close();
    console.log(`${width}px RoomState v2 draft conversion: open, undo stop, import check, two tabs, new room: PASS`);
  }
} finally {
  await browser.close();
}
