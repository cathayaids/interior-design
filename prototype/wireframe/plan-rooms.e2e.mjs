// #181: the rooms of the whole-home plan (整戶的平面配置) as a person uses them. The mouse tints and outlines each room's
// real shape (an L included) and names it with its size; the highlight goes straight from room to room over the walls;
// the hallway gets nothing; a click opens the room, also once zoomed. A finger's first tap only shows the highlight and a
// 進入… button, a second tap opens. Tab and Enter do the same as the mouse. Seeded project, no AI calls.
// The first tap also selects the room, so the plan, the list and the page's buttons name only that room. A tap off the
// plan lets it go. Runs in Chromium and WebKit, phones at 390 and 320.
//   node prototype/wireframe/plan-rooms.e2e.mjs http://127.0.0.1:5173/ [screenshot folder]
import { strict as assert } from 'node:assert';
import { chromium, webkit } from 'playwright';
import { wholeHomeFromBrief } from '../fast-route/lib/whole-home-brief.js';

const base = process.argv[2] ?? 'http://127.0.0.1:5173/';
const shots = process.argv[3];
const origin = new URL(base).origin;
let failed = 0, engine = '';

const spaces = [['living', '客廳', '客廳', 5.4, 4.6], ['kitchen', '廚房', '廚房', 3, 2.6], ['bath', '衛浴', '衛浴', 2.4, 1.8],
  ['bed', '主臥', '臥室', 3.6, 3.2], ['bed2', '次臥', '臥室', 3, 2.8]]
  .map(([id, name, kind, w, d]) => ({id, name, kind, w, d, h:2.8, defaults:[w, d], window:'半窗'}));
const home = wholeHomeFromBrief(spaces, '兩房一廳，房間都接到走道');
// The living room is an L: its corner by the hallway's far end is not part of it.
const L = [[0, -4.6], [5.4, -4.6], [5.4, 0], [2.4, 0], [2.4, -2], [0, -2]];
home.rooms = home.rooms.map(room => room.id === 'living' ? {...room, polygon:L} : room);
const draft = {quickDesign:true, designStyles:[{index:6, weight:100}], designStylesFrom:'picked', spaces, homeModel:home,
  room:0, style:0, activeSpace:0, unlocked:true, seen3D:true, sceneMode:'orbit', resultSaved:true};
const ping = polygon => {
  let sum = 0;
  polygon.forEach(([x, z], i) => { const [nx, nz] = polygon[(i + 1) % polygon.length]; sum += x * nz - nx * z; });
  return Math.round(Math.abs(sum) / 2 / 3.3058 * 10) / 10;
};
const rooms = home.rooms.filter(room => room.type !== '走道').map(room => ({id:room.id, name:room.name, ping:ping(room.polygon)}));

async function open(browser, [width, height]) {
  const phone = width < 600;
  const context = await browser.newContext({viewport:{width, height}, hasTouch:phone, isMobile:phone, reducedMotion:'reduce', serviceWorkers:'block'});
  await context.route(/^https?:\/\//, route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({status:503, json:{enabled:false}});
    return route.continue();
  });
  await context.addInitScript(draft => {
    if (localStorage.getItem('plan-rooms-seeded')) return;
    localStorage.setItem('interior-design.project.v2:home', JSON.stringify({v:2, id:'home', name:'home', page:'edit', rev:1, activeAt:Date.now(), draft}));
    localStorage.setItem('interior-design.opened.v1:home', String(Date.now()));
    localStorage.setItem('plan-rooms-seeded', '1');
  }, draft);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  return {context, page, errors, phone};
}

const step = async (label, body) => {
  try { await body(); console.log('PASS', engine, label); }
  catch (error) { failed++; console.log('FAIL', engine, label, '\n ', error.message.split('\n').slice(0, 6).join('\n  ')); }
};

const layout = async page => {
  await page.goto(base + '#layout-preview?project=home');
  await page.getByRole('heading', {level:1, name:'整戶的平面配置'}).waitFor();
  await page.locator('.whole-home-plan [data-plan-pickable]').first().waitFor();
};
const plan = page => page.locator('.whole-home-plan');
const shape = (page, id) => plan(page).locator(`[data-plan-room="${id}"]`);
// A point of a room on screen, as fractions of its box (the box follows the zoom); the middle by default.
const at = async (page, id, fx = .5, fz = .5) => {
  const box = await shape(page, id).boundingBox();
  return [box.x + box.width * fx, box.y + box.height * fz];
};
const hallway = page => plan(page).locator('.home-plan-circulation');
const state = page => page.evaluate(() => {
  const tip = document.querySelector('.plan-room-tip');
  const outline = document.querySelector('.plan-room-outline');
  const lit = [...document.querySelectorAll('.whole-home-plan [data-plan-hover]')];
  return {lit:lit.map(node => node.dataset.planRoom), tip:tip && !tip.hidden ? tip.textContent : null,
    outline:outline?.getAttribute('display') === 'none' ? null : outline?.getAttribute('points'),
    fill:lit[0] && getComputedStyle(lit[0]).fill, stroke:outline && getComputedStyle(outline).stroke,
    cursor:lit[0] && getComputedStyle(lit[0]).cursor, route:location.hash.split('?')[0]};
});
// Boxes of the plan's rooms (hallway included) that `selector` covers on screen: none, so a button never takes a tap meant for a room.
const covered = (page, selector) => page.evaluate(selector => {
  const a = document.querySelector(selector).getBoundingClientRect();
  return [...document.querySelectorAll('.whole-home-plan :is([data-plan-room], .home-plan-circulation)')].filter(room => {
    const b = room.getBoundingClientRect();
    return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  }).map(room => room.dataset.planRoom || 'hallway');
}, selector);
// What the page says is chosen: rooms drawn in a fill other than the floor's, the list's pressed room, and the dark
// buttons' words, so a tap that lights one room while another stays chosen shows up.
const chosen = page => page.evaluate(() => ({
  filled:[...document.querySelectorAll('.whole-home-plan [data-plan-room]')]
    .filter(room => getComputedStyle(room).fill !== 'rgb(248, 243, 232)').map(room => room.dataset.planRoom),
  list:[...document.querySelectorAll('[data-pick-room][aria-pressed="true"]')].map(button => button.textContent),
  primary:[...document.querySelectorAll('#screen :is(.primary, .plan-room-enter)')].filter(node => node.offsetParent)
    .map(node => node.textContent.trim()),
  labelsHidden:document.querySelector('.whole-home-plan > g[pointer-events]')?.getAttribute('aria-hidden'),
}));
const opened = async (page, name) => {
  await page.waitForFunction(() => location.hash.startsWith('#result?'), null, {timeout:15000});
  // A phone's board keeps the room's h1 out of sight (its name is in the view), so it is read from the page, not by role.
  await page.locator('h1', {hasText:new RegExp('^' + name + '・')}).waitFor({state:'attached', timeout:15000});
};

async function desktop(browser) {
  const {context, page, errors} = await open(browser, [1440, 900]);
  await layout(page);
  await step('1440: each room that opens has a tab stop and a name with its size; the hallway has neither', async () => {
    assert.equal(await plan(page).locator('[data-plan-pickable]').count(), rooms.length);
    for (const room of rooms) {
      await page.getByRole('button', {name:`進入${room.name}・約 ${room.ping} 坪`, exact:true}).waitFor();
      assert.equal(await shape(page, room.id).getAttribute('tabindex'), '0');
    }
    assert.equal(await hallway(page).getAttribute('tabindex'), null);
    assert.equal(await hallway(page).evaluate(node => getComputedStyle(node).cursor), 'auto');
  });
  await step('1440: the plan fills its panel and the zoom buttons sit under it, over no room', async () => {
    const frame = await page.locator('.plan-room-frame').boundingBox(), drawing = await plan(page).boundingBox();
    assert.ok(drawing.width >= frame.width - 2 || drawing.height >= frame.height - 2, 'the plan fits its frame');
    assert.ok(frame.width > 700, 'the frame fills the panel, ' + frame.width);
    assert.deepEqual(await covered(page, '.layout-plan-zoom'), []);
  });
  await step('1440: hovering each room tints it, outlines its own shape and names it with its size', async () => {
    for (const room of rooms) {
      const [x, y] = room.id === 'living' ? await at(page, room.id, .75, .5) : await at(page, room.id);
      await page.mouse.move(x, y);
      const now = await state(page);
      assert.deepEqual(now.lit, [room.id], room.name + ' is the one lit');
      assert.equal(now.tip, `${room.name}・約 ${room.ping} 坪 →`);
      assert.equal(now.outline, await shape(page, room.id).getAttribute('points'), room.name + ' outline');
      assert.equal(now.cursor, 'pointer');
      assert.notEqual(now.fill, 'rgb(248, 243, 232)', 'the room is tinted');
      assert.notEqual(now.stroke, 'none');
    }
  });
  await step('1440: the L-shaped room is outlined as an L, and its missing corner does not light it', async () => {
    await page.mouse.move(...await at(page, 'living', .2, .2));
    let now = await state(page);
    assert.deepEqual(now.lit, ['living']);
    assert.equal(now.outline.trim().split(/\s+/).length, 6, 'six corners');
    // The corner outside the L belongs to no room: the last room stays lit, as over a wall.
    await page.mouse.move(...await at(page, 'kitchen'));
    await page.mouse.move(...await at(page, 'living', .2, .85));
    now = await state(page);
    assert.deepEqual(now.lit, ['kitchen'], 'the gap keeps the last room');
  });
  await step('1440: moving across the wall between two rooms goes straight from one to the next, never blank', async () => {
    await page.mouse.move(...await at(page, 'bath'));
    await page.evaluate(() => {
      window.blank = 0;
      const tip = document.querySelector('.plan-room-tip');
      new MutationObserver(() => { if (tip.hidden) window.blank++; }).observe(tip, {attributes:true, attributeFilter:['hidden']});
    });
    await page.mouse.move(...await at(page, 'bed'), {steps:40});
    assert.deepEqual((await state(page)).lit, ['bed']);
    assert.equal(await page.evaluate(() => window.blank), 0);
  });
  await step('1440: the hallway shows no highlight and no pointer; leaving the plan clears it', async () => {
    await page.mouse.move(...await at(page, 'bed'));
    const box = await hallway(page).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    let now = await state(page);
    assert.deepEqual(now.lit, []);
    assert.equal(now.tip, null);
    await page.mouse.move(...await at(page, 'bed'));
    await page.mouse.move(5, 5);
    now = await state(page);
    assert.deepEqual(now.lit, []);
    assert.equal(now.tip, null);
  });
  if (shots && engine === 'chromium') {
    await page.mouse.move(...await at(page, 'bed'));
    await page.screenshot({path:`${shots}/after-181-hover-1440.png`});
  }
  await step('1440: Tab moves from room to room with the same highlight, Enter opens the room', async () => {
    await page.mouse.move(5, 5);
    await shape(page, rooms[0].id).focus();
    await page.keyboard.press('Tab');
    const now = await state(page);
    assert.deepEqual(now.lit, [rooms[1].id]);
    assert.equal(now.tip, `${rooms[1].name}・約 ${rooms[1].ping} 坪 →`);
    assert.ok(now.outline, 'the outline is the focus ring');
    await page.keyboard.press('Enter');
    await opened(page, rooms[1].name);
  });
  await step('1440: zoomed in, the room under the mouse still lights and a click opens it', async () => {
    await layout(page);
    const zoom = page.locator('.layout-plan-zoom');
    const width = () => page.evaluate(() => document.querySelector('.plan-room-frame svg').getBoundingClientRect().width);
    const before = await width();
    await zoom.getByRole('button', {name:'放大平面'}).click();
    await page.waitForFunction(() => document.querySelector('.plan-room-frame')?.dataset.planZoom === '1.50');
    // The drawing itself is larger, not just the number (#240 F1: an inline SVG plan never got its transform).
    await page.waitForFunction(before => document.querySelector('.plan-room-frame svg').getBoundingClientRect().width > before * 1.4, before);
    // A drag that pans the plan and lets go over a room stays on the page.
    await page.mouse.move(...await at(page, 'kitchen'));
    await page.mouse.down();
    await page.mouse.move(...await at(page, 'bath'), {steps:12});
    await page.mouse.up();
    assert.equal((await state(page)).route, '#layout-preview', 'a pan opens nothing');
    const [x, y] = await at(page, 'bath');
    await page.mouse.move(x, y);
    const now = await state(page);
    assert.deepEqual(now.lit, ['bath']);
    const tip = await page.locator('.plan-room-tip').boundingBox();
    assert.ok(Math.abs(tip.x + tip.width / 2 - x) < 4, 'the label sits over the zoomed room');
    await page.mouse.click(x, y);
    await opened(page, '衛浴');
  });
  await step('1440: Space on a focused room opens it too', async () => {
    await layout(page);
    await shape(page, 'bed').focus();
    await page.keyboard.press(' ');
    await opened(page, '主臥');
  });
  await step('1440: a click opens the room', async () => {
    await layout(page);
    await page.locator('.layout-plan-zoom').getByRole('button', {name:'適合畫面'}).click();
    await page.mouse.click(...await at(page, 'bed2'));
    await opened(page, '次臥');
    assert.deepEqual(errors, []);
  });
  await context.close();
}

async function phone(browser, [width, height]) {
  const {context, page, errors} = await open(browser, [width, height]);
  await layout(page);
  await step(width + ': a first tap on 主臥 makes it the one chosen room: one fill, the list on 主臥, no button for 客廳', async () => {
    assert.deepEqual((await chosen(page)).filled, ['living'], 'starts on 客廳');
    await page.touchscreen.tap(...await at(page, 'bed'));
    await page.getByRole('button', {name:'進入主臥 →', exact:true}).waitFor();
    // Past the frame where readableLabels draws the names again at the phone size.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const now = await chosen(page);
    assert.deepEqual(now.filled, ['bed'], 'one room has the chosen fill');
    assert.deepEqual(now.list, ['主臥']);
    assert.ok(now.primary.length > 0 && now.primary.every(text => !text.includes('客廳')), 'buttons: ' + now.primary.join(' / '));
    assert.equal((await state(page)).route, '#layout-preview');
    // The drawn names are for the eye; each room's own name is its button's.
    assert.equal(now.labelsHidden, 'true');
  });
  if (shots) await page.screenshot({path:`${shots}/after-208-tap-bed-${width}-${engine}.png`});
  await step(width + ': a tap off the plan lets the room go and hides its button', async () => {
    await page.getByRole('heading', {level:1, name:'整戶的平面配置'}).tap();
    assert.deepEqual((await state(page)).lit, []);
    assert.equal(await page.locator('.plan-room-enter').count(), 0);
    assert.deepEqual((await chosen(page)).list, ['主臥'], 'the chosen room stays');
  });
  if (width < 390) return context.close();
  await step('390: room names are at least 11 px, and the zoom buttons cover no room', async () => {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const sizes = await page.evaluate(() => {
      const svg = document.querySelector('.whole-home-plan'), box = svg.viewBox.baseVal;
      const k = Math.min(svg.clientWidth / box.width, svg.clientHeight / box.height);
      return [...svg.querySelectorAll('text')].map(text => [text.textContent, Number(text.getAttribute('font-size')) * k]);
    });
    for (const room of rooms) {
      const [, px] = sizes.find(([name]) => name === room.name) ?? [];
      assert.ok(px >= 11, `${room.name} at ${px?.toFixed(1)} px`);
    }
    assert.deepEqual(await covered(page, '.layout-plan-zoom'), []);
  });
  await step('390: a first tap lights the room and offers 進入主臥 without leaving the page', async () => {
    await page.touchscreen.tap(...await at(page, 'bed'));
    await page.getByRole('button', {name:'進入主臥 →', exact:true}).waitFor();
    const now = await state(page);
    assert.deepEqual(now.lit, ['bed']);
    assert.equal(now.route, '#layout-preview');
    await page.getByRole('button', {name:'進入主臥 →', exact:true}).waitFor();
    const box = await page.getByRole('button', {name:'進入主臥 →', exact:true}).boundingBox();
    assert.ok(box.height >= 44, 'a finger-sized button');
    assert.deepEqual(await covered(page, '.plan-room-action'), [], 'the button covers no room');
  });
  if (shots && engine === 'chromium') await page.screenshot({path:`${shots}/after-181-tap-390.png`});
  await step('390: tapping another room moves the highlight; the hallway clears it', async () => {
    await page.touchscreen.tap(...await at(page, 'kitchen'));
    await page.getByRole('button', {name:'進入廚房 →', exact:true}).waitFor();
    assert.deepEqual((await state(page)).lit, ['kitchen']);
    const box = await hallway(page).boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    const now = await state(page);
    assert.deepEqual(now.lit, []);
    assert.equal(now.tip, null);
    assert.equal(now.route, '#layout-preview');
  });
  await step('390: a second tap on the lit room opens it', async () => {
    await page.touchscreen.tap(...await at(page, 'kitchen'));
    // Apart, so the browser does not read the two taps as a double-tap.
    await page.waitForTimeout(400);
    await page.touchscreen.tap(...await at(page, 'kitchen'));
    await opened(page, '廚房');
  });
  await step('390: the 進入 button opens the room', async () => {
    await layout(page);
    await page.touchscreen.tap(...await at(page, 'bed'));
    await page.getByRole('button', {name:'進入主臥 →', exact:true}).tap();
    await opened(page, '主臥');
    assert.deepEqual(errors, []);
  });
  await context.close();
}

for (const type of [chromium, webkit]) {
  engine = type.name();
  const browser = await type.launch();
  try {
    await desktop(browser);
    await phone(browser, [390, 844]);
    await phone(browser, [320, 568]);
  } finally {
    await browser.close();
  }
}
if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('all passed');
