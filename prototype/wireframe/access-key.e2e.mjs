// AD-107: the access key for a shared API on another server (API_BASE), at 1440 and 390 px, against a fake backend that
// answers like AD-106 (27aaf2b): `Authorization: Bearer <access key>` or 401; an API's own credential (the owner key) in
// X-Project-Owner-Key.
//   1. API_BASE set, no key: the page asks for one (what it is for, who gives it, kept in this browser) and still works.
//   2. A key saved: the catalogue, the catalogue document and every other request to that server carry it; the editor's
//      3D draws the furniture. The key never shows in a URL or the console.
//   3. The server answers 401 (revoked): 「金鑰無效或已撤銷」, asked again, nothing retried; a new key works.
//   4. The key can be cleared (account menu).
//   5. No API_BASE (this site's own API): no field, no Authorization on any request.
// Usage: node prototype/wireframe/access-key.e2e.mjs <preview URL> [screenshot dir]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
const shots = process.argv[3];
if (shots) mkdirSync(shots, {recursive:true});
const FAKE = 'https://api.access-key.test';
const FIRST = 'ak_e2e_first_0123456789abcdef', SECOND = 'ak_e2e_second_0123456789abcd';
const HELP = '這個網站的資料放在共用伺服器，要有存取金鑰才能讀取和儲存。金鑰在自己的電腦上產生，再請 SRE 開通，只存在這台瀏覽器。';
const REFUSED = '金鑰無效或已撤銷，請重新輸入。';
const DAY = 24 * 60 * 60 * 1000;
const draft = {signedIn:true, seen3D:true, unlocked:true, editMode:'3d', style:0, editedAt:Date.now() - DAY,
  spaces:[{id:'s-living', name:'客廳', kind:'客廳', room:0, defaults:[5.6, 4.7], w:'5.6', d:'4.7', h:'2.8'}], activeSpace:0, livingRoomId:'s-living',
  edits:{v:1, positions:{}, rotations:{}, removed:[], variants:{}, materials:{}, added:[], own:[], nextId:1, style:null, locked:[], hidden:[],
    sizes:{}, curatedItems:[]}, history:[], future:[]};
const browser = await chromium.launch();

/** The fake shared API: knows the keys in `server.keys`, records every request it gets. */
async function fakeServer(context) {
  const server = {keys:new Set([FIRST]), seen:[]};
  const cors = {'access-control-allow-origin':base.origin, 'access-control-allow-headers':'authorization, content-type, if-none-match, x-project-owner-key, x-catalog-admin-key',
    'access-control-allow-methods':'GET, POST, OPTIONS', vary:'Origin'};
  await context.route(FAKE + '/**', async route => {
    const request = route.request(), url = new URL(request.url());
    if (request.method() === 'OPTIONS') return route.fulfill({status:204, headers:cors});
    const auth = await request.headerValue('authorization');
    const key = /^Bearer (.+)$/.exec(auth ?? '')?.[1] ?? null;
    const ok = server.keys.has(key);
    server.seen.push({path:url.pathname, url:request.url(), key, owner:await request.headerValue('x-project-owner-key'), status:ok ? 200 : 401});
    if (!ok) return route.fulfill({status:401, headers:cors, contentType:'application/json', body:JSON.stringify({error:{code:'unauthorized', message:'API access is required.'}})});
    // A handler behind the gate refusing its own credential (a wrong owner key): 401 too, but not the gate's.
    if (url.pathname === '/api/room-history') return route.fulfill({status:401, headers:cors, contentType:'application/json', body:JSON.stringify({error:{code:'unauthorized', message:'請提供專案存取憑證。'}})});
    if (url.pathname === '/api/ai-status') return route.fulfill({status:200, headers:cors, contentType:'application/json', body:JSON.stringify({projects:false})});
    if (['/api/catalog', '/api/catalog-document', '/api/catalog-asset'].includes(url.pathname)) {
      const real = await route.fetch({url:new URL(url.pathname + url.search, base).href, headers:{}});
      return route.fulfill({response:real, headers:{...real.headers(), ...cors}});
    }
    return route.fulfill({status:404, headers:cors, contentType:'application/json', body:'{"error":{"code":"not_found"}}'});
  });
  return server;
}

async function open(width, {remote = true, route = '#homes'} = {}) {
  const context = await browser.newContext({viewport:{width, height:900}, reducedMotion:'reduce'});
  const server = await fakeServer(context);
  await context.addInitScript(([remote, fake, draft]) => {
    if (remote) localStorage.setItem('interior-design.api-base', fake);
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('interior-design.project.v2:demo-81', JSON.stringify({v:2, id:'demo-81', name:'舊的客廳', rev:1, draft}));
      sessionStorage.setItem('seeded', '1');
    }
  }, [remote, FAKE, draft]);
  const page = await context.newPage(), console = [], own = [];
  page.on('console', message => console.push(message.text()));
  page.on('pageerror', error => console.push(error.message));
  page.on('request', request => { if (request.url().startsWith(base.origin + '/api/')) own.push(request); });
  await page.goto(new URL(route, base).href);
  return {context, page, server, console, own, panel:page.locator('section.access-key')};
}
const card = page => page.locator('.home-project').filter({hasText:'舊的客廳'});
const typeKey = async (tab, key) => {
  await tab.panel.getByLabel('存取金鑰', {exact:true}).fill(key);
  await Promise.all([tab.page.waitForEvent('load'), tab.panel.getByRole('button', {name:'儲存並重新載入', exact:true}).click()]);
};
const settled = page => page.evaluate(() => window.draftStore.idle());

try {
  for (const width of [1440, 390]) {
    // 1. No key yet: asked, and the page still works on this device.
    const tab = await open(width);
    await tab.panel.getByRole('heading', {name:'輸入存取金鑰', exact:true}).waitFor();
    await tab.panel.getByText(HELP, {exact:true}).waitFor();
    await card(tab.page).waitFor();
    assert.equal(await tab.panel.getByLabel('存取金鑰', {exact:true}).getAttribute('type'), 'password');
    assert.equal(await tab.panel.getByRole('button', {name:'清除金鑰', exact:true}).count(), 0, 'nothing to clear yet');
    assert.ok(tab.server.seen.length > 0 && tab.server.seen.every(r => r.key === null), 'no key, no Authorization');
    if (shots) await tab.page.screenshot({path:`${shots}/${width}-after-no-key.png`});
    await tab.panel.getByLabel('存取金鑰', {exact:true}).fill('abc');
    await tab.panel.getByRole('button', {name:'儲存並重新載入', exact:true}).click();
    await tab.panel.getByText('金鑰格式不對，請確認有完整貼上。', {exact:true}).waitFor();

    // 2. A key: every request to the shared API carries it; the editor's 3D draws the furniture.
    await typeKey(tab, FIRST);
    const from = tab.server.seen.length;
    await card(tab.page).waitFor();
    await settled(tab.page);
    assert.equal(await tab.panel.count(), 0, 'a saved key: no field');
    await tab.page.goto(new URL('#edit?project=demo-81', base).href);
    await tab.page.waitForFunction(() => window.roomEditor3D?.stats()?.pieces > 0, null, {timeout:30000});
    const after = tab.server.seen.slice(from);
    for (const path of ['/api/catalog', '/api/catalog-document', '/api/ai-status']) {
      assert.ok(after.some(r => r.path === path && r.status === 200), `${path} reached the server with the key`);
    }
    assert.ok(after.every(r => r.key === FIRST), 'every request carries the key: ' + JSON.stringify(after.map(r => [r.path, r.status])));
    assert.equal(await tab.page.evaluate(() => localStorage.getItem('interior-design.access-key.v1')), FIRST);
    // A project request's own credential (the owner key in Authorization) goes out in X-Project-Owner-Key.
    const owner = 'o'.repeat(43);
    await tab.page.evaluate(([fake, owner]) => fetch(fake + '/api/projects?id=p1', {headers:{authorization:'Bearer ' + owner}}), [FAKE, owner]);
    assert.deepEqual((({key, owner}) => ({key, owner}))(tab.server.seen.at(-1)), {key:FIRST, owner});
    // A wrong owner key is the project's 401, not the access key's: the key is not asked for again.
    assert.equal(await tab.page.evaluate(([fake, owner]) => fetch(fake + '/api/room-history?id=p1', {headers:{authorization:'Bearer ' + owner}}).then(r => r.status), [FAKE, owner]), 401);
    await tab.page.goto(new URL('#homes', base).href);
    await card(tab.page).waitFor();
    assert.equal(await tab.panel.count(), 0, "a handler's own 401 does not ask for the access key");
    if (shots) await tab.page.screenshot({path:`${shots}/${width}-after-key-editor.png`});

    // 3. Revoked: said once, asked again, nothing retried; a new key works.
    tab.server.keys.clear();
    const before = tab.server.seen.length;
    await tab.page.goto(new URL('#homes', base).href);
    await tab.page.reload();
    await tab.panel.getByText(REFUSED, {exact:true}).waitFor();
    await card(tab.page).waitFor();
    await tab.page.waitForTimeout(3000);
    const refused = tab.server.seen.slice(before);
    const counts = refused.reduce((n, r) => ({...n, [r.path]:(n[r.path] ?? 0) + 1}), {});
    assert.ok(refused.every(r => r.status === 401) && Object.values(counts).every(n => n === 1), 'one request each, no retry: ' + JSON.stringify(counts));
    await tab.panel.getByRole('button', {name:'清除金鑰', exact:true}).waitFor();
    if (shots) await tab.page.screenshot({path:`${shots}/${width}-after-revoked.png`});
    tab.server.keys.add(SECOND);
    await typeKey(tab, SECOND);
    await card(tab.page).waitFor();
    await settled(tab.page);
    assert.equal(await tab.panel.count(), 0);
    assert.equal(tab.server.seen.at(-1).key, SECOND);

    // 4. Cleared from the account menu: asked again, without an error. Since main #120 the 「我的家」 page has a side
    //    navigation instead of the account menu, so the menu is opened from the home page.
    await tab.page.goto(new URL('#entry', base).href);
    await tab.page.locator('.account-menu-btn:visible').first().click();
    await Promise.all([tab.page.waitForEvent('load'), tab.page.getByRole('menuitem', {name:'清除存取金鑰', exact:true}).click()]);
    await tab.panel.getByRole('heading', {name:'輸入存取金鑰', exact:true}).waitFor();
    assert.equal(await tab.panel.locator('.access-key-error').isVisible(), false);
    assert.equal(await tab.page.evaluate(() => localStorage.getItem('interior-design.access-key.v1')), null);

    // The key never shows in a URL or the console.
    for (const key of [FIRST, SECOND]) {
      assert.ok(tab.server.seen.every(r => !r.url.includes(key)), 'not in a URL');
      assert.ok(tab.console.every(text => !text.includes(key)), 'not in the console');
    }
    await tab.context.close();

    // 5. This site's own API: no field, no Authorization, nothing sent to another server.
    const local = await open(width, {remote:false});
    await card(local.page).waitFor();
    await settled(local.page);
    assert.equal(await local.panel.count(), 0);
    assert.equal(local.server.seen.length, 0);
    assert.ok(local.own.length > 0, 'the page called its own API');
    for (const request of local.own) assert.equal(await request.headerValue('authorization'), null, request.url());
    if (shots) await local.page.screenshot({path:`${shots}/${width}-after-same-origin.png`});
    await local.context.close();
    console.log(`${width}px access key: asked, carried, refused, cleared, same origin unchanged: PASS`);
  }
} finally {
  await browser.close();
}
