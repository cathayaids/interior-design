// Exercise API selection, IndexedDB persistence and the bundled fallback through the editor's normal entry point.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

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
  await page.goto(startUrl, { waitUntil: 'commit' });
  await page.getByText('家具資料載入中', { exact: true }).waitFor();
  release();
  await waitForEditor(page);
  assert.equal(await visibleCatalogue(page), `Test catalogue ${revision}`);
  assert.deepEqual(calls.splice(0), ['info', revision]);
  await page.reload();
  await waitForEditor(page);
  assert.equal(await visibleCatalogue(page), `Test catalogue ${revision}`);
  assert.deepEqual(calls.splice(0), ['info']);
  revision = nextRevision;
  await page.reload();
  await waitForEditor(page);
  assert.equal(await visibleCatalogue(page), `Test catalogue ${revision}`);
  assert.deepEqual(calls.splice(0), ['info', revision]);
  offline = true;
  await page.reload();
  await waitForEditor(page);
  assert.equal(await visibleCatalogue(page), `Test catalogue ${revision}`);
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
  console.log('Catalogue editor: loading, current and new revisions, offline cache, bundled fallback.');
} finally {
  await browser.close();
}
