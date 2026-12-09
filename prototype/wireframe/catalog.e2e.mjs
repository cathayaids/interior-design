// Exercise API selection, IndexedDB persistence and the bundled fallback through the editor's normal entry point.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createCatalogResolver } from '../fast-route/lib/catalog-resolver.js';
import { convertV1ToV2 } from '../fast-route/lib/room-convert.js';
import { emptyRoomState } from '../fast-route/lib/edit-commands.js';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
const response = await fetch(new URL('/api/catalog-document', base));
assert.equal(response.status, 200);
const fixture = await response.json();
const nextRevision = `r${BigInt(fixture.revision.slice(1)) + 1n}`;
const startUrl = new URL('#edit?project=demo-91', base).href;
const notice = '家具資料可能不是最新';
const browser = await chromium.launch();

async function openContext() {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    const key = 'interior-design.project.v2:demo-91';
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ v: 2, id: 'demo-91', name: '型錄測試', rev: 1,
      draft: { signedIn: true, seen3D: true, unlocked: true, editMode: 'plan' } }));
  });
  return context;
}

try {
  const context = await openContext();
  const page = await context.newPage();
  const calls = [];
  let release;
  const firstRequest = new Promise(resolve => { release = resolve; });
  let revision = fixture.revision;
  let offline = false;
  await context.route('**/api/catalog**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/catalog') {
      calls.push('info');
      await firstRequest;
      if (offline) return route.abort('internetdisconnected');
      return route.fulfill({ json: { revision } });
    }
    if (url.pathname === '/api/catalog-document') {
      calls.push(url.searchParams.get('rev'));
      assert.equal(url.searchParams.get('rev'), revision);
      const document = structuredClone(fixture);
      document.revision = revision;
      document.editor.FURN[Object.keys(document.editor.FURN)[0]].n = `Test catalogue ${revision}`;
      return route.fulfill({ json: document });
    }
    return route.continue();
  });
  const visibleCatalogue = tab => tab.evaluate(() => Object.values(window.HB_CATALOG.FURN)[0].n);
  const waitForEditor = tab => tab.locator('.panel-tab-body').waitFor();
  const assertV2Renderer = async tab => {
    const result = await tab.evaluate(async () => {
      const {roomLayout} = await import('./fast-route/lib/layout.js');
      const {placementCatalog} = await import('./fast-route/lib/placements-layout.js');
      const {convertV1ToV2} = await import('./fast-route/lib/room-convert.js');
      const {emptyRoomState} = await import('./fast-route/lib/edit-commands.js');
      const room = {w:5.6,d:4.7,h:2.8,space:'客廳'};
      const catalog = placementCatalog();
      const {state} = convertV1ToV2(room,emptyRoomState(),catalog);
      const geometry = roomLayout({...room,edits:state});
      const before = JSON.stringify(state);
      const missing = structuredClone(state);
      missing.placements.find(p=>p.selection.itemId==='piece:sofa').selection.itemId='future:sofa';
      const unresolved = roomLayout({...room,edits:missing}).unresolved;
      return {revision:catalog.revision,sofa:Boolean(geometry.layout.sofa),unresolved:geometry.unresolved,
        missing:unresolved.map(p=>p.field),unchanged:before===JSON.stringify(state)};
    });
    assert.equal(result.revision,revision);
    assert.ok(result.sofa,'v2 sofa renders with the installed API/cache resolver');
    assert.deepEqual(result.unresolved,[]);
    assert.deepEqual(result.missing,['item']);
    assert.ok(result.unchanged);
  };

  await page.goto(startUrl, { waitUntil: 'commit' });
  await page.getByText('家具資料載入中', { exact: true }).waitFor();
  release();
  await waitForEditor(page);
  assert.equal(await visibleCatalogue(page), `Test catalogue ${revision}`);
  await assertV2Renderer(page);
  assert.deepEqual(calls.splice(0), ['info', revision]);
  await page.reload();
  await waitForEditor(page);
  assert.equal(await visibleCatalogue(page), `Test catalogue ${revision}`);
  await assertV2Renderer(page);
  assert.deepEqual(calls.splice(0), ['info']);
  revision = nextRevision;
  await page.reload();
  await waitForEditor(page);
  assert.equal(await visibleCatalogue(page), `Test catalogue ${revision}`);
  await assertV2Renderer(page);
  assert.deepEqual(calls.splice(0), ['info', revision]);
  offline = true;
  await page.reload();
  await waitForEditor(page);
  assert.equal(await visibleCatalogue(page), `Test catalogue ${revision}`);
  await assertV2Renderer(page);
  assert.deepEqual(calls, ['info']);
  assert.equal(await page.getByText(notice, { exact: true }).count(), 0);
  await context.close();

  const cold = await openContext();
  await cold.route('**/api/catalog**', route => route.abort('internetdisconnected'));
  const fallback = await cold.newPage();
  await fallback.goto(startUrl);
  await waitForEditor(fallback);
  await fallback.getByText(notice, { exact: true }).waitFor();
  assert.equal(await visibleCatalogue(fallback), Object.values(fixture.editor.FURN)[0].n);
  await cold.close();
  // The notice is one short line, and the room editor below it keeps its footer on screen (1440 and 390).
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width, height } });
    await ctx.addInitScript(() => localStorage.setItem('interior-design.project.v2:demo-91', JSON.stringify({ v: 2, id: 'demo-91', name: '型錄測試', rev: 1,
      draft: { signedIn: true, seen3D: true, unlocked: true, editMode: 'plan', activeSpace: 0, livingRoomId: 's-living',
        spaces: [{ id: 's-living', name: '客廳', kind: '客廳', room: 0, defaults: [5.6, 4.7], w: '5.6', d: '4.7', h: '2.8' }] } })));
    await ctx.route('**/api/catalog**', route => route.abort('internetdisconnected'));
    const tab = await ctx.newPage();
    await tab.goto(startUrl);
    await waitForEditor(tab);
    const box = await tab.locator('.storage-notice').filter({ hasText: notice }).boundingBox();
    assert.ok(box.height < 60, `${width}px the catalogue notice is one line: ${box.height}px`);
    const done = await tab.getByRole('link', { name: '改好了，出施工平面圖', exact: true }).boundingBox();
    assert.ok(done.y + done.height <= height, `${width}px 改好了 stays on screen below the notice: bottom ${done.y + done.height}px`);
    await ctx.close();
  }
  // Phone, 3D view, notice showing, a quick-design home (two-row footer) and a piece selected: the selected piece's tool
  // row makes the 3D area taller, and 改好了 must still be whole on screen.
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await ctx.addInitScript(() => localStorage.setItem('interior-design.project.v2:demo-91', JSON.stringify({ v: 2, id: 'demo-91', name: '型錄測試', rev: 1,
      draft: { signedIn: true, seen3D: true, unlocked: true, editMode: '3d', quickDesign: true, activeSpace: 0, livingRoomId: 's-living',
        spaces: [{ id: 's-living', name: '客廳', kind: '客廳', room: 0, defaults: [5.6, 4.7], w: '5.6', d: '4.7', h: '2.8' }] } })));
    await ctx.route('**/api/catalog**', route => route.abort('internetdisconnected'));
    const tab = await ctx.newPage();
    await tab.goto(startUrl);
    await waitForEditor(tab);
    await tab.getByText(notice, { exact: true }).waitFor();
    await tab.waitForTimeout(1500);
    const tools = tab.locator('.float-tools:not([hidden])');
    const canvas = await tab.locator('.edit-3d canvas').boundingBox();
    for (const [fx, fy] of [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8].flatMap(x => [0.4, 0.5, 0.6, 0.7].map(y => [x, y]))) {
      await tab.touchscreen.tap(canvas.x + canvas.width * fx, canvas.y + canvas.height * fy);
      if (await tools.waitFor({ timeout: 500 }).then(() => true, () => false)) break;
    }
    assert.equal(await tools.count(), 1, '390px a tap in the 3D view selects a piece');
    const done = await tab.getByRole('link', { name: '改好了，出施工平面圖', exact: true }).boundingBox();
    assert.ok(done.y >= 0 && done.y + done.height <= 844, `390px 改好了 stays whole with a piece selected: ${done.y}–${done.y + done.height}px`);
    const panel = await tab.locator('.focus-room-edit .focus-flow-panel').boundingBox();
    assert.ok(done.y >= panel.y && done.y + done.height <= panel.y + panel.height, `390px 改好了 is not clipped by the panel: ${done.y}–${done.y + done.height}px, panel ${panel.y}–${panel.y + panel.height}px`);
    await ctx.close();
  }
  // An already-v2 draft opens without auto-converting unrelated drafts (AD-088 owns migration).
  const state = convertV1ToV2({w:5,d:4.2,h:2.8,space:'客廳'}, emptyRoomState(), createCatalogResolver(fixture)).state;
  for (const missing of [false,true]) {
    const v2 = structuredClone(state);
    if (missing) v2.placements.find(p=>p.selection.itemId==='piece:sofa').selection.itemId='future:sofa';
    const ctx=await browser.newContext();
    await ctx.addInitScript(state => {
      localStorage.setItem('interior-design.project.v2:demo-91',JSON.stringify({v:2,id:'demo-91',name:'v2 render test',rev:1,
        draft:{signedIn:true,seen3D:true,unlocked:true,editMode:'plan',edits:state}}));
    },v2);
    const tab=await ctx.newPage(), errors=[];
    tab.on('pageerror',error=>errors.push(error.message));
    await tab.goto(startUrl);
    await waitForEditor(tab);
    assert.deepEqual(errors,[],`v2 draft opens (missing=${missing})`);
    assert.equal(await tab.getByText('型錄需要更新',{exact:true}).count(),missing?1:0);
    if (!missing) {
      await ctx.route('**/api/catalog**',route=>route.abort('internetdisconnected'));
      await tab.reload();
      await waitForEditor(tab);
      assert.deepEqual(errors,[],'already-v2 draft opens from offline catalogue cache');
      assert.equal(await tab.getByText('型錄需要更新',{exact:true}).count(),0);
    }
    await ctx.close();
  }
  console.log('Catalogue editor: loading, current and new revisions, offline cache, bundled fallback, v2 drafts and missing-item notice.');
} finally {
  await browser.close();
}
