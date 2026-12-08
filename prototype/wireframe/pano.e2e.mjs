// 12/07 風格要美 C：單間 360° 環景。WebKit 390 與 Chromium 1440：按鈕在房間檢視工具列（round 2，不再浮在模型上），進環景後拖滿一圈回到原方向、
// 滾輪和 +/− 縮放（最寬 90°，直式螢幕依比例較窄；最窄 40°）、「回 3D」與 Esc 都回到單間；同時只有一個 3D 畫布；環景只寫在網址，不寫進存檔，
// 回我的家再開同一案是單間 3D。沒有 WebGL 時按鈕不在頁面上，直接開 &view=pano 也只看到平面，頁面其他功能照常。
// 技審 5a23149：小臥室（3.0×2.8、2.6×2.4）開環景時看進房間，不是整片窗簾：第一個畫面的中心至少 1.2 m 才碰到東西。
// node prototype/wireframe/pano.e2e.mjs http://127.0.0.1:5173/ [截圖資料夾]
import {strict as assert} from 'node:assert';
import {mkdirSync} from 'node:fs';
import {chromium, webkit} from 'playwright';
import {wholeHomeFromBrief} from '../fast-route/lib/whole-home-brief.js';
import {fakeGenerate} from './fixtures/generate-fixture.mjs';

const site = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
const shots = process.argv[3];
if (shots) mkdirSync(shots, {recursive:true});
const id = 'demo-pano';
const spaces = [{id:'living', name:'客廳', room:0, kind:'客廳', w:5.6, d:4.8, h:2.8, defaults:[5.6, 4.8], window:'落地窗'},
  {id:'bed', name:'主臥', room:4, kind:'臥室', w:3.6, d:3.4, h:2.8, defaults:[3.6, 3.4], window:'半窗'}];
const homeModel = wholeHomeFromBrief(spaces, '兩房一廳，房間都接到走道');
// 木質 (15) with 北歐 (13) fabrics.
const designStyles = [{index:15, weight:60}, {index:13, weight:40}];
const FULL_TURN = Math.round(2 * Math.PI / 0.006);   // pixels of drag for one turn at the widest view

async function open(browser, [width, height], {noWebGL = false, view = 'orbit', seed = true, rooms = spaces, home = homeModel, active = 0} = {}) {
  const context = await browser.newContext({viewport:{width, height}, hasTouch:width < 1024, reducedMotion:'reduce', serviceWorkers:'block'});
  const posts = [];
  await context.route(/^https?:\/\//, route => {
    const request = route.request(), address = new URL(request.url());
    if (address.origin !== site.origin) return route.abort();
    if (address.pathname === '/api/generate-space' && request.method() === 'POST') {
      posts.push(address.pathname);
      const body = request.postDataJSON();
      return route.fulfill({json:{...fakeGenerate(body), homeModel:body.conditions?.homeModel}});
    }
    if (address.pathname.startsWith('/api/')) return route.fulfill({status:503, json:{enabled:false}});
    return route.continue();
  });
  if (noWebGL) await context.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/i.test(kind) ? null : original.call(this, kind, ...rest); };
  });
  if (seed) await context.addInitScript(({id, spaces, homeModel, designStyles, active}) => {
    if (sessionStorage.getItem('seeded')) return;
    const draft = {quickDesign:true, designStyles, designStylesFrom:'picked', spaces, homeModel:homeModel ?? undefined, room:0, style:0,
      activeSpace:active, unlocked:false, seen3D:true, sceneMode:'orbit', resultSaved:true};
    localStorage.setItem('interior-design.project.v2:' + id, JSON.stringify({v:2, id, name:'環景測試', page:'result', rev:1, activeAt:Date.now(), draft}));
    localStorage.setItem('interior-design.opened.v1:' + id, String(Date.now()));
    sessionStorage.setItem('seeded', '1');
  }, {id, spaces:rooms, homeModel:home, designStyles, active});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  if (seed) await page.goto(`${site.origin}${site.pathname}?flow=quick#result?project=${id}&view=${view}`);
  return {context, page, errors, posts};
}

const pose = async page => {
  const data = await page.locator('main .focus-scene-stage').evaluate(stage => ({yaw:stage.dataset.panoYaw, width:stage.dataset.panoWidth, widest:stage.dataset.panoWidest}));
  return {yaw:Number(data.yaw), width:Number(data.width), widest:Number(data.widest)};
};
const turnDistance = (a, b) => { const d = Math.abs(a - b) % (2 * Math.PI); return Math.min(d, 2 * Math.PI - d); };

async function drag(page, pixels) {
  const box = await page.locator('main .focus-scene-stage canvas').boundingBox();
  const y = Math.round(box.y + box.height * 0.55), stroke = Math.min(320, Math.floor(box.width * 0.7));
  const left = Math.round(box.x + (box.width - stroke) / 2);
  for (let done = 0; done < pixels;) {
    const step = Math.min(stroke, pixels - done);
    await page.mouse.move(left, y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(left + Math.round(step * i / 8), y);
    await page.mouse.up();
    done += step;
  }
}

// The project's record in the browser's draft store (IndexedDB), and how many design operations it holds.
const storedRecord = (page, projectId) => page.evaluate(projectId => new Promise((resolve, reject) => {
  const request = indexedDB.open('interior-design.drafts');
  request.onerror = () => reject(request.error);
  request.onsuccess = () => {
    const db = request.result, tx = db.transaction(['projects', 'ops'], 'readonly');
    const record = tx.objectStore('projects').get(projectId), ops = tx.objectStore('ops').count();
    // The draft and its revision; the record's last-opened time changes on every visit and is not design data.
    tx.oncomplete = () => { db.close(); const r = record.result; resolve({record:r ? JSON.stringify({draft:r.draft, rev:r.rev}) : null, ops:ops.result}); };
    tx.onerror = () => reject(tx.error);
  };
}), projectId);

async function check(engine, size) {
  const browser = await engine.launch();
  const label = `${engine.name()} ${size.join('×')}`;
  try {
    const {context, page, errors, posts} = await open(browser, size);
    const main = page.locator('main');
    await main.locator('.focus-scene-stage[data-ready]').waitFor({timeout:30000});
    await page.waitForTimeout(800);
    const before = await storedRecord(page, id);
    assert.ok(before.record, `${label}：案子在草稿庫裡`);
    const openButton = main.locator('.focus-pano-open');
    await openButton.waitFor({timeout:10000});
    assert.equal(await openButton.textContent(), '360°');
    assert.equal(await openButton.getAttribute('aria-label'), '360° 環景');
    // QA 5a23149: it sits in the room's view toolbar, not over the model or a card. On the 12/08 board (D1) that is the
    // 光影 bar, where 360° is the last control.
    assert.equal(await openButton.evaluate(node => node.closest('.focused-result[data-board]')
      ? Boolean(node.closest('.board-time')) && node === node.closest('.board-time').lastElementChild
      : Boolean(node.closest('.focus-modes[aria-label="房間檢視"]'))), true, `${label}：360° 在房間檢視工具列裡`);
    if (shots) await page.screenshot({path:`${shots}/pano-button-${size.join('x')}.png`});

    // Into 環景: same page, one canvas, the address says pano and the saved view stays 環繞.
    await openButton.click();
    await page.waitForFunction(() => location.hash.includes('view=pano'));
    await main.locator('.focused-result[data-pano] .focus-scene-stage[data-ready]').waitFor({timeout:30000});
    await main.locator('.focus-scene-stage[data-pano-yaw]').waitFor();
    assert.equal(await page.locator('canvas').evaluateAll(list => list.filter(canvas => canvas.getContext && canvas.isConnected && canvas.closest('main')).length), 1, `${label}：只有一個 3D 畫布`);
    assert.equal(await main.locator('.focus-walk, .focus-walk-plan').count(), 0, `${label}：環景沒有搖桿或小地圖`);
    assert.equal(await main.locator('.focus-pano-open').getAttribute('aria-pressed'), 'true', `${label}：工具列的 360° 是按下的`);
    assert.equal(await main.locator('.focus-pano-back').textContent(), '回 3D');
    await page.waitForFunction(() => document.activeElement?.matches('main .focus-scene-stage canvas'));
    const label3d = await main.locator('.focus-scene-stage canvas').getAttribute('aria-label');
    assert.match(label3d, /360° 環景/);
    const view = await page.evaluate(() => Object.entries(sessionStorage).filter(([, value]) => value.includes('"sceneMode":"pano"')).length);
    assert.equal(view, 0, `${label}：環景不寫進分頁的檢視狀態`);

    // A full circle of dragging comes back to the same direction.
    const start = await pose(page);
    assert.ok(start.width === start.widest && start.widest <= 90 && start.widest > 40, `${label}：一開是最寬（${start.width}°，最寬 ${start.widest}°）`);
    if (size[0] >= 1024) assert.equal(start.width, 90, `${label}：桌機一開是 90° 寬`);
    await drag(page, Math.round(FULL_TURN / 2));
    const half = await pose(page);
    assert.ok(turnDistance(half.yaw, start.yaw) > 3, `${label}：拖半圈轉了半圈（${half.yaw - start.yaw}）`);
    if (shots) await page.screenshot({path:`${shots}/pano-half-${size.join('x')}.png`});
    await drag(page, FULL_TURN - Math.round(FULL_TURN / 2));
    const full = await pose(page);
    assert.ok(Math.abs(Math.abs(full.yaw - start.yaw) - 2 * Math.PI) <= 0.01, `${label}：拖滿一圈回到原方向（差 ${(Math.abs(full.yaw - start.yaw) - 2 * Math.PI).toFixed(4)}）`);

    // Wheel and keys zoom the view, within 90°–40°.
    await page.mouse.move(size[0] / 2, size[1] / 2);
    await page.mouse.wheel(0, -300);
    await page.waitForFunction(widest => Number(document.querySelector('main .focus-scene-stage').dataset.panoWidth) < widest, start.widest);
    await page.mouse.wheel(0, -4000);
    await page.waitForFunction(() => Number(document.querySelector('main .focus-scene-stage').dataset.panoWidth) === 40);
    if (shots) await page.screenshot({path:`${shots}/pano-zoom-${size.join('x')}.png`});
    await main.locator('.focus-scene-stage canvas').focus();
    await page.keyboard.press('-');
    const wider = await pose(page);
    assert.ok(wider.width > 40 && wider.width < start.widest, `${label}：− 拉遠（${wider.width}）`);
    await page.keyboard.press('ArrowLeft');
    assert.ok(Math.abs((await pose(page)).yaw - full.yaw + 0.15) < 0.001, `${label}：← 向左轉`);
    for (let i = 0; i < 12; i++) await page.keyboard.press('-');
    assert.equal((await pose(page)).width, start.widest, `${label}：拉遠到最寬為止`);
    if (shots) await page.screenshot({path:`${shots}/pano-${size.join('x')}.png`});

    // 回 3D brings the room's 3D back with the button focused; Esc does the same.
    await main.locator('.focus-pano-back').click();
    await page.waitForFunction(() => location.hash.includes('view=orbit'));
    await main.locator('.focused-result:not([data-pano]) .focus-scene-stage[data-ready]').waitFor({timeout:30000});
    await openButton.waitFor();
    assert.equal(await openButton.evaluate(node => node === document.activeElement), true, `${label}：回 3D 後焦點在環景按鈕`);
    await openButton.click();
    await main.locator('.focused-result[data-pano] .focus-scene-stage[data-ready]').waitFor({timeout:30000});
    await page.waitForFunction(() => document.activeElement?.matches('main .focus-scene-stage canvas'));
    await page.keyboard.press('Escape');
    await main.locator('.focused-result:not([data-pano]) .focus-scene-stage[data-ready]').waitFor({timeout:30000});

    // Back or reload with &view=pano in the address shows the room's 3D, not 環景.
    await openButton.click();
    await main.locator('.focused-result[data-pano] .focus-scene-stage[data-ready]').waitFor({timeout:30000});
    await page.reload();
    await main.locator('.focus-scene-stage[data-ready]').waitFor({timeout:30000});
    assert.equal(await main.locator('.focused-result[data-pano]').count(), 0, `${label}：重新整理不會停在環景`);
    assert.ok(page.url().includes('view=orbit'), `${label}：網址改回 orbit`);

    // Nothing was saved and nothing was generated; 我的家 → the same project opens in the room's 3D, not 環景.
    assert.deepEqual(await storedRecord(page, id), before, `${label}：草稿與設計操作一個位元都沒變`);
    await page.goto(`${site.origin}${site.pathname}?flow=quick#homes`);
    await main.locator('.home-project', {hasText:'環景測試'}).waitFor();
    await page.goto(`${site.origin}${site.pathname}?flow=quick#result?project=${id}`);
    await main.locator('.focus-scene-stage[data-ready]').waitFor({timeout:30000});
    assert.equal(await main.locator('.focused-result[data-pano]').count(), 0, `${label}：重開不是環景`);
    assert.deepEqual(await storedRecord(page, id), before, `${label}：重開後草稿沒變`);
    assert.deepEqual(posts, [], `${label}：沒有送出生成`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${label}：沒有水平捲動`);
    assert.deepEqual(errors, [], `${label}：沒有頁面錯誤`);
    await context.close();

    // No WebGL: no button in the page, &view=pano shows the plan, the page still works.
    const bare = await open(browser, size, {noWebGL:true, view:'pano'});
    const bareMain = bare.page.locator('main');
    await bareMain.locator('.focus-scene-stage[data-scene-state="failed"]').waitFor({timeout:30000});
    assert.equal(await bareMain.locator('.focused-result[data-pano]').count(), 0, `${label}：沒有 WebGL 就不進環景`);
    assert.equal(await bareMain.locator('.focus-pano-open').count(), 0, `${label}：沒有 WebGL 時按鈕不在頁面上`);
    assert.ok(await bareMain.locator('.focus-scene-plan').isVisible(), `${label}：看得到平面`);
    await bareMain.locator(':is(.focus-modes,.board-modes) button', {hasText:'平面'}).first().click();
    await bareMain.locator('.focus-scene-stage[data-mode="plan"]').waitFor();
    assert.deepEqual(bare.errors, [], `${label}：沒有 WebGL 也沒有頁面錯誤`);
    await bare.context.close();

    // SPEC 4: 首頁 → 選格局 → 挑風格 → 3D → 環景 → 我的家 → 同案重開（固定生成回應）.
    const trip = await open(browser, size, {seed:false});
    const tripMain = trip.page.locator('main');
    await trip.page.goto(`${site.origin}${site.pathname}?flow=quick#entry`);
    await tripMain.getByRole('link', {name:/開始設計/}).first().click();
    await tripMain.getByRole('button', {name:'下一步：挑風格'}).click();
    await trip.page.waitForFunction(() => location.hash.startsWith('#styles?'));
    await tripMain.getByRole('button', {name:'侘寂', exact:true}).click();
    await tripMain.getByRole('button', {name:'變成 3D'}).click();
    await trip.page.waitForFunction(() => location.hash.startsWith('#result?'), null, {timeout:30000});
    const project = new URLSearchParams(trip.page.url().split('#result?')[1]).get('project');
    if (await tripMain.locator('.focused-result[data-home]').count()) await tripMain.locator('.focus-modes button', {hasText:'房間'}).first().click();
    await tripMain.locator('.focus-scene-stage[data-ready]').waitFor({timeout:30000});
    await tripMain.locator('.focus-pano-open').click();
    await tripMain.locator('.focused-result[data-pano] .focus-scene-stage[data-pano-yaw]').waitFor({timeout:30000});
    await drag(trip.page, 200);
    await tripMain.locator('.focus-pano-back').click();
    await tripMain.locator('.focused-result:not([data-pano]) .focus-scene-stage[data-ready]').waitFor({timeout:30000});
    const saved = (await storedRecord(trip.page, project)).record;
    assert.ok(saved && !saved.includes('"sceneMode":"pano"') && !saved.includes('view=pano'), `${label}：一路走來的案子存了，而且沒有存成環景`);
    await trip.page.goto(`${site.origin}${site.pathname}?flow=quick#homes`);
    const card = tripMain.locator(`.home-project[data-id="${project}"]`);
    await card.waitFor({timeout:15000});
    await card.locator('.home-project-link').click();
    await trip.page.waitForFunction(id => location.hash.includes(id), project);
    if (!trip.page.url().includes('#result')) await trip.page.goto(`${site.origin}${site.pathname}?flow=quick#result?project=${project}`);
    await tripMain.locator('.focused-result').waitFor({timeout:30000});
    assert.equal(await tripMain.locator('.focused-result[data-pano]').count(), 0, `${label}：同案重開不是環景`);
    assert.deepEqual(trip.errors, [], `${label}：一路走來沒有頁面錯誤`);
    await trip.context.close();
    console.log(`PASS ${label}`);
  } finally {
    await browser.close();
  }
}

// Small bedrooms: the bed covers the centre, the window wall has curtains and a wardrobe. Both a lone room (the
// review's case) and the same room inside a whole home (its own walls and door).
async function bedrooms(engine, size) {
  const browser = await engine.launch();
  try {
    for (const [w, d] of [[3, 2.8], [2.6, 2.4]]) for (const inHome of [false, true]) {
      const label = `${engine.name()} ${size.join('×')} 臥室 ${w}×${d}${inHome ? '（整戶）' : '（單間）'}`;
      const bed = {id:'bed', name:'次臥', room:5, kind:'臥室', w, d, h:2.8, defaults:[w, d], window:'半窗'};
      const rooms = inHome ? [spaces[0], bed] : [bed];
      const {context, page, errors} = await open(browser, size, {rooms, active:inHome ? 1 : 0,
        home:inHome ? wholeHomeFromBrief(rooms, '兩房一廳，房間都接到走道') : null});
      const main = page.locator('main');
      await main.locator('.focus-scene-stage[data-ready]').waitFor({timeout:30000});
      await main.locator('.focus-pano-open').click();
      await main.locator('.focused-result[data-pano] .focus-scene-stage[data-pano-sight]').waitFor({timeout:30000});
      const start = await main.locator('.focus-scene-stage').evaluate(stage => ({sight:Number(stage.dataset.panoSight), x:stage.dataset.panoX, z:stage.dataset.panoZ}));
      const name = `pano-bed${Math.round(w * 10)}${inHome ? '-home' : ''}-${size.join('x')}`;
      if (shots) await page.screenshot({path:`${shots}/${name}-start.png`});
      assert.ok(start.sight >= 1.2, `${label}：一開的視線 ${start.sight} m 就碰到東西（站在 ${start.x}, ${start.z}）`);
      assert.deepEqual(errors, [], `${label}：沒有頁面錯誤`);
      // Half a turn: what is behind the start (checked by eye in the screenshots).
      if (shots) { await drag(page, Math.round(FULL_TURN / 2)); await page.waitForTimeout(300); await page.screenshot({path:`${shots}/${name}-behind.png`}); }
      console.log(`PASS ${label}：視線 ${start.sight} m，站在 ${start.x}, ${start.z}`);
      await context.close();
    }
  } finally {
    await browser.close();
  }
}

// QA 52fbcdb: rooms with no bed or sofa open on what the room is for, never inside a pendant or at a bare wall. The
// home is the one a visitor makes (整層 → 3房2廳); each style's kitchen and bathroom open with the first view reaching
// 1.2 m and turned at most 20° off the counter or island (kitchen) or the vanity (bathroom).
const HERO = {廚房:['counter', 'island'], 衛浴:['vanity'], 書房:['desk'], 客廳:['sofa'], 主臥:['bed'], 次臥:['bed'], 小臥室:['bed']};
const STYLE_NAMES = ['侘寂', '北歐', '日式', '木質', '現代', '簡約', '工業', '復古', '美式', '輕奢', '韓系', '黑白', '度假', '歐式', '沈穩', '波西米亞', '混搭', '清新', '粉色', '跳色', '鄉村'];
async function panoStart(page, label, roomName) {
  const main = page.locator('main');
  if (await main.locator('.focused-result[data-home]').count()) await main.locator('.focus-modes button', {hasText:'房間'}).first().click();
  await main.locator('.focus-scene-stage[data-ready]').waitFor({timeout:30000});
  await main.locator('.focus-pano-open').click();
  await main.locator('.focused-result[data-pano] .focus-scene-stage[data-pano-sight]').waitFor({timeout:30000});
  const start = await main.locator('.focus-scene-stage').evaluate(stage => ({sight:Number(stage.dataset.panoSight), yaw:Number(stage.dataset.panoYaw),
    hero:stage.dataset.panoHero, heroYaw:Number(stage.dataset.panoHeroYaw), x:stage.dataset.panoX, z:stage.dataset.panoZ}));
  const where = `站在 ${start.x}, ${start.z}`;
  assert.ok(start.sight >= 1.2, `${label}：一開的視線 ${start.sight} m 就碰到東西（${where}）`);
  assert.ok(HERO[roomName].includes(start.hero), `${label}：主體是 ${HERO[roomName].join('／')}，實際是 ${start.hero}（${where}）`);
  assert.ok(turnDistance(start.yaw, start.heroYaw) <= 0.36, `${label}：一開對著主體（偏 ${(turnDistance(start.yaw, start.heroYaw) * 180 / Math.PI).toFixed(0)}°，${where}）`);
  return start;
}
async function presetHome(browser, size) {
  const trip = await open(browser, size, {seed:false});
  const main = trip.page.locator('main');
  await trip.page.goto(`${site.origin}${site.pathname}?flow=quick#entry`);
  await main.getByRole('link', {name:/開始設計/}).first().click();
  await main.getByRole('heading', {name:'你要設計哪裡？'}).waitFor();
  if (await main.getByRole('button', {name:'整層', exact:true}).isVisible().catch(() => false)) await main.getByRole('button', {name:'整層', exact:true}).click();
  await main.getByRole('button', {name:'3房2廳', exact:true}).first().click();
  await main.getByRole('button', {name:'下一步：挑風格'}).click();
  await trip.page.waitForFunction(() => location.hash.startsWith('#styles?'));
  await main.getByRole('button', {name:'工業', exact:true}).click();
  await main.getByRole('button', {name:'變成 3D'}).click();
  await trip.page.waitForFunction(() => location.hash.startsWith('#result?'), null, {timeout:30000});
  const project = new URLSearchParams(trip.page.url().split('#result?')[1]).get('project');
  await main.locator('.focused-result').waitFor({timeout:30000});
  return {...trip, project};
}
// The visitor's own home in 工業 (QA's steps), then the same home in every style: copies of the project in the draft
// store, each with one style and the kitchen or bathroom active. 工業's big low cage lamp also hangs in the living room
// and bedrooms: those still open on the sofa or the bed.
async function kitchensAndBaths(engine, size, styles) {
  const browser = await engine.launch();
  const label = `${engine.name()} ${size.join('×')}`;
  try {
    const {context, page, errors, project} = await presetHome(browser, size);
    const results = [];
    for (const roomName of ['廚房', '衛浴']) {
      const main = page.locator('main');
      if (await main.locator('.focused-result[data-pano]').count()) await main.locator('.focus-pano-back').click();
      await main.locator('.focused-result:not([data-pano])').waitFor({timeout:30000});
      // A room opens on the 12/08 D1 board, which has no room menu: its 平面 goes back to the whole home, where the
      // room buttons open the next room.
      if (await main.locator('.focused-result[data-board]').count()) await main.locator('.board-modes').getByRole('button', {name:'平面', exact:true}).click();
      await main.locator('.focused-result[data-home]').waitFor({timeout:30000});
      await main.locator('.home-overview-rooms').getByRole('button', {name:roomName, exact:true}).click();
      await main.locator('.focus-scene-stage[data-ready]').waitFor({timeout:30000});
      const start = await panoStart(page, `${label} 3房2廳 工業 ${roomName}（照 QA 的步驟）`, roomName);
      if (shots) await page.screenshot({path:`${shots}/pano-industrial-${roomName === '廚房' ? 'kitchen' : 'bath'}-${size.join('x')}.png`});
      console.log(`PASS ${label} 3房2廳 工業 ${roomName}：視線 ${start.sight} m，對著 ${start.hero}`);
    }
    await page.evaluate(() => window.draftStore.idle());
    const copies = await page.evaluate(({project, pairs}) => new Promise((resolve, reject) => {
      const request = indexedDB.open('interior-design.drafts');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction('projects', 'readwrite'), store = tx.objectStore('projects'), ids = [];
        const read = store.get(project);
        read.onsuccess = () => {
          const record = read.result;
          if (!record) { tx.abort(); return; }
          for (const [index, room] of pairs) {
            const draft = structuredClone(record.draft), active = draft.spaces.findIndex(space => space.name === room);
            if (active < 0) { tx.abort(); return; }
            Object.assign(draft, {designStyles:[{index, weight:100}], activeSpace:active, sceneMode:'orbit'});
            delete draft.lastEditedSpaceId;
            const id = `pano-${index}-${active}`;
            store.put({...structuredClone(record), id, name:id, draft});
            ids.push({id, index, room});
          }
        };
        tx.oncomplete = () => { db.close(); resolve(ids); };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => { db.close(); reject(tx.error ?? new Error('the project or one of its rooms is missing')); };
      };
    }), {project, pairs:[...styles.flatMap(index => [[index, '廚房'], [index, '衛浴']]), ...['客廳', '主臥', '次臥', '小臥室'].map(room => [18, room])]});
    for (const [n, {id, index, room}] of copies.entries()) {
      await page.goto(`${site.origin}${site.pathname}?flow=quick&copy=${n}#result?project=${id}&view=orbit`);
      const name = `${label} ${STYLE_NAMES[index - 12]} ${room}`;
      const start = await panoStart(page, name, room);
      results.push({style:STYLE_NAMES[index - 12], room, ...start});
      if (shots) await page.screenshot({path:`${shots}/pano-${index}-${{廚房:'kitchen', 衛浴:'bath', 客廳:'living', 主臥:'master', 次臥:'second', 小臥室:'small'}[room]}-${size.join('x')}.png`});
    }
    for (const r of results) console.log(`PASS ${label} ${r.style} ${r.room}：視線 ${r.sight} m，對著 ${r.hero}（偏 ${(turnDistance(r.yaw, r.heroYaw) * 180 / Math.PI).toFixed(0)}°）`);
    assert.deepEqual(errors, [], `${label}：沒有頁面錯誤`);
    await context.close();
  } finally {
    await browser.close();
  }
}
// 技審 52fbcdb: a 2.4×2.2 study with a half window opens on the desk, not at a bare corner.
async function study(engine, size) {
  const browser = await engine.launch();
  const label = `${engine.name()} ${size.join('×')} 書房 2.4×2.2`;
  try {
    const room = {id:'study', name:'書房', room:6, kind:'書房', w:2.4, d:2.2, h:2.8, defaults:[2.4, 2.2], window:'半窗'};
    const {context, page, errors} = await open(browser, size, {rooms:[room], home:null});
    const start = await panoStart(page, label, '書房');
    if (shots) await page.screenshot({path:`${shots}/pano-study-${size.join('x')}.png`});
    assert.deepEqual(errors, [], `${label}：沒有頁面錯誤`);
    console.log(`PASS ${label}：視線 ${start.sight} m，對著 ${start.hero}`);
    await context.close();
  } finally {
    await browser.close();
  }
}

const only = process.env.PANO_ONLY;
const ALL_STYLES = STYLE_NAMES.map((_, i) => 12 + i);
if (!only || only === 'rooms') {
  await study(chromium, [1440, 900]);
  await study(webkit, [390, 844]);
  await kitchensAndBaths(webkit, [390, 844], [18]);
  await kitchensAndBaths(chromium, [1440, 900], ALL_STYLES);
}
if (!only || only === 'main') {
  await bedrooms(chromium, [1440, 900]);
  await bedrooms(webkit, [390, 844]);
  await check(webkit, [390, 844]);
  await check(chromium, [1440, 900]);
}
console.log('pano e2e passed');
