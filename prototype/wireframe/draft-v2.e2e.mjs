// AD-089 (F-061-4): local drafts become RoomState v2 when opened, at 1440 and 390 px.
//   1. An old v1 draft with undo steps opens converted: it draws and prices as the same room converted by the shared
//      converter, v1Backup is saved, 「之前的復原步驟已清除」 shows once, undo stops at the conversion, and reopening
//      converts nothing again.
//   2. A v2 draft file whose rug was edited past the catalogue is imported with the size cut back, and says so.
//   3. A draft file whose v2 room is not valid is refused.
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

// The conversion on opening is off by default (AD-089, option A); these pages turn it on, except where `convert` is false.
async function open(width, id, draft, route = '#edit?project=' + id, convert = true) {
  const context = await browser.newContext({viewport:{width, height:900}, reducedMotion:'reduce'});
  await context.addInitScript(([key, id, draft, convert]) => {
    if (convert) localStorage.setItem('interior-design.roomstate-v2.convert-on-open', 'on');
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
    // 0. Switched off (the default): the same old draft opens as v1, exactly as before.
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
    console.log(`${width}px RoomState v2 draft conversion: open, undo stop, import check: PASS`);
  }
} finally {
  await browser.close();
}
