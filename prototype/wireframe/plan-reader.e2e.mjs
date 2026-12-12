// #222 plan reader: a guessed total is 暫估 and confirmed in one step before the quote, a printed total is taken as 權狀
// (rooms sized to about 70 %) until one tap says 室內, guessed rooms say 暫估 until the total is confirmed,
// 陽台 and 玄關 are said to be left out, a typed total over 權狀/室內 asks which it is and each bath is 主衛 or 客衛 (#229), and the room view's 平面 shows the home's plan with that room marked.
// The AI services are answered here with synthetic plans; nothing is sent anywhere.
//   node prototype/wireframe/plan-reader.e2e.mjs http://127.0.0.1:5173/ [1440|1920|390 ...]
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { chromium, webkit } from 'playwright';
import { fakeGenerate, fakeUnderstand } from './fixtures/generate-fixture.mjs';

const base = process.argv[2] ?? 'http://127.0.0.1:5173/';
const widths = (process.argv.slice(3).length ? process.argv.slice(3) : ['1440', '1920', '390']).map(Number);
const shots = process.env.SHOTS;   // a folder for screenshots, when set
const picture = readFileSync(new URL('./imagery/hq-study.jpg', import.meta.url));
const projectOf = page => new URLSearchParams(new URL(page.url()).hash.split('?')[1] ?? '').get('project');
const stored = (page, id) => page.evaluate(async id => { await window.draftStore.idle(); return window.draftStore.read(id); }, id);

// The same synthetic two-bedroom plan read twice: no printed total, every size guessed, and the guesses differ.
const guessed = sizes => ({rooms:[['客廳', ...sizes[0]], ['主臥', ...sizes[1]], ['次臥', ...sizes[2]], ['廚房', ...sizes[3]], ['衛浴', ...sizes[4]]]
  .map(([name, len, wid]) => ({name, len:String(len), wid:String(wid), unsure:true}))});
const READS = [
  guessed([[5, 4], [3.6, 3.2], [3, 2.8], [3, 2.4], [2.2, 1.6]]),
  guessed([[6.2, 4.4], [4, 3.4], [3.4, 3], [3.2, 2.6], [2.4, 1.8]]),
];
const TWO_BATHS = {rooms:[['客廳', 5, 4], ['主臥', 3.6, 3.2], ['次臥', 3, 2.8], ['廚房', 3, 2.4], ['客衛', 2.4, 1.8], ['客衛 2', 2.2, 1.6]]
  .map(([name, len, wid]) => ({name, len:String(len), wid:String(wid)}))};
// The drawing names the master bath 主臥衛浴 (as plan.js keeps it); the other is just 衛浴.
const NAMED_MASTER = {rooms:[['客廳', 5, 4], ['主臥', 3.6, 3.2], ['次臥', 3, 2.8], ['廚房', 3, 2.4], ['主臥衛浴', 2.4, 1.8], ['衛浴', 2.2, 1.6]]
  .map(([name, len, wid]) => ({name, len:String(len), wid:String(wid)}))};
const PRINTED = {...guessed([[5, 4], [3.6, 3.2], [3, 2.8], [3, 2.4], [2.2, 1.6]]), printedPing:30};

async function run(width) {
  const phone = width < 600;
  const browser = await (phone ? webkit : chromium).launch();
  const context = await browser.newContext({viewport:{width, height:phone ? 844 : width >= 1920 ? 1080 : 900}, hasTouch:phone, reducedMotion:'reduce'});
  let answer = READS[0];
  await context.route('**/api/read-plan', route => route.fulfill({json:answer}));
  await context.route('**/api/generate-space', route => {
    const body = route.request().postDataJSON();
    if (body.step === 'understand') return route.fulfill({json:fakeUnderstand(body.idea)});
    const result = fakeGenerate(body);
    // Like a real generator that could not use the hints: every room comes back larger than asked.
    const rooms = result.rooms?.map(room => ({...room, ...(room.w ? {w:Math.round(room.w * 12.5) / 10} : {}), ...(room.d ? {d:Math.round(room.d * 12.5) / 10} : {})}));
    return route.fulfill({json:{...result, rooms, homeModel:body.conditions?.homeModel ?? result.homeModel}});
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
  const main = page.locator('main');
  const shot = async name => shots && page.screenshot({path:`${shots}/${name}-${width}.png`});
  const upload = async () => {
    await page.goto(base + '?flow=quick#where');
    if (phone) await main.locator('.where-tabs').getByRole('button', {name:'我有圖', exact:true}).click();
    await main.getByLabel('上傳平面圖').setInputFiles({name:'plan.jpg', mimeType:'image/jpeg', buffer:picture});
    await page.waitForFunction(() => location.hash.startsWith('#pick?'));
    await main.locator('.quick-read-facts').waitFor();
  };
  const facts = () => main.locator('.quick-read-facts').innerText();
  const chips = () => main.locator('.quick-room small').allInnerTexts();
  const roomPing = async () => (await stored(page, projectOf(page))).draft.spaces.reduce((sum, space) => sum + space.w * space.d, 0) / 3.305785;
  const confirm = async ping => {
    const form = main.locator('.quick-plan-size');
    await form.getByLabel('整戶坪數').fill(String(ping));
    await form.getByRole('button', {name:/^(確認|改)$/}).click();
    await main.locator('.quick-plan-size-tag', {hasText:'已確認'}).waitFor();
  };
  const quote = async () => {
    await main.getByRole('button', {name:'變成 3D'}).click();
    await page.waitForFunction(() => location.hash.startsWith('#result?'), null, {timeout:30000});
    const card = main.locator('.quick-quote-card strong, .board-quote strong').first();
    await card.waitFor({timeout:20000});
    return card.innerText();
  };

  // 1. Guessed: the total is 暫估, never in the ✓ line; one step confirms it; the rooms come to the confirmed total.
  await upload();
  assert.doesNotMatch(await facts(), /坪/, 'a guessed total is not shown as read');
  await main.locator('.quick-plan-size-tag', {hasText:'暫估'}).waitFor();
  assert.ok((await chips()).every(text => /^暫估 [\d.]+ 坪$/.test(text)), 'guessed rooms under a guessed total say 暫估: ' + await chips());
  await main.getByText('陽台、玄關不算在房間清單和報價裡。', {exact:true}).waitFor();
  await shot('p222-read-guessed');
  await confirm(30);
  const first = await stored(page, projectOf(page));
  assert.deepEqual(first.draft.wholePlan.size, {ping:30, source:'confirmed'});
  const area = first.draft.spaces.reduce((sum, space) => sum + space.w * space.d, 0) / 3.305785;
  assert.ok(Math.abs(area - 30) < 0.6, 'rooms come to ' + area + ' 坪');
  assert.ok((await chips()).every(text => /^約 [\d.]+ 坪$/.test(text)), 'confirmed: ' + await chips());
  await shot('p222-read-confirmed');
  const firstQuote = await quote();
  const drawn = await stored(page, projectOf(page));
  assert.deepEqual(drawn.draft.spaces.map(space => [space.w, space.d]), first.draft.spaces.map(space => [space.w, space.d]),
    'the design keeps the sizes fitted to the confirmed total');

  // 2. The same plan read again, guessed differently: the same confirmed total gives the same quote.
  answer = READS[1];
  await upload();
  await confirm(30);
  assert.equal(await quote(), firstQuote, 'two reads, one confirmed size, one quote');

  // 3. The room view's 平面 is the home's plan with this room marked; another room opens in 平面; 環繞 is the 3D again.
  const modes = main.locator('.board-modes');
  await page.waitForTimeout(500);
  if (await main.locator('.result-home').count()) await page.getByRole('button', {name:'房間', exact:true}).first().click();
  await modes.getByRole('button', {name:'平面', exact:true}).click();
  const plan = main.locator('.focus-home-plan');
  await plan.locator('svg').waitFor();
  assert.match(page.url(), /view=plan/);
  const marked = await plan.getAttribute('data-room');
  assert.ok(marked);
  assert.ok(await plan.locator('[data-plan-pickable]').count() >= 4);
  await shot('p222-room-plan');
  const other = await plan.locator('[data-plan-pickable]').evaluateAll((rooms, marked) =>
    rooms.map(room => room.dataset.planRoom).find(id => id !== marked), marked);
  await plan.locator(`[data-plan-room="${other}"]`).focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(other => document.querySelector('.focus-home-plan')?.dataset.room === other, other);
  assert.match(page.url(), /view=plan/);
  await modes.getByRole('button', {name:'環繞', exact:true}).click();
  await page.waitForFunction(() => /view=orbit/.test(location.hash) && !document.querySelector('.focus-home-plan'));

  // 4. A total printed on the plan is read as 權狀 by default: it includes 公設, so the rooms get about 70 % (暫估).
  answer = PRINTED;
  await upload();
  assert.match(await facts(), /圖上標 30 坪/);
  await main.locator('.quick-plan-size-tag', {hasText:'圖上標'}).waitFor();
  const basis = main.getByRole('group', {name:'圖上的坪數是'});
  assert.equal(await basis.getByRole('button', {name:'權狀', exact:true}).getAttribute('aria-pressed'), 'true');
  await main.getByText('權狀坪數含公設（大樓共用的地方），房間先用室內約 21 坪暫估，可改。', {exact:true}).waitFor();
  assert.deepEqual((await stored(page, projectOf(page))).draft.wholePlan.size, {ping:30, source:'printed', basis:'deed'});
  assert.ok(Math.abs(await roomPing() - 21) < 0.6, 'rooms come to the indoor estimate, not the deed total');
  assert.ok((await chips()).every(text => text.startsWith('暫估 ')), 'rooms under a 權狀 total say 暫估: ' + await chips());
  await shot('p222-read-printed');
  // One tap says the number is indoor: the rooms use it as is.
  await basis.getByRole('button', {name:'室內', exact:true}).click();
  await main.getByText('室內坪數不含公設，房間照這個坪數排。', {exact:true}).waitFor();
  assert.ok(Math.abs(await roomPing() - 30) < 0.6);
  assert.ok((await chips()).every(text => text.startsWith('約 ')));
  await shot('p222-read-printed-indoor');
  // #229: a new number typed over a 權狀/室內 total is not taken as the old basis: the form asks, and nothing changes
  // until 權狀 or 室內 is tapped.
  const size = async () => (await stored(page, projectOf(page))).draft.wholePlan.size;
  const retype = async (ping, answer) => {
    const form = main.locator('.quick-plan-size');
    const before = await size();
    await form.getByLabel('整戶坪數').fill(String(ping));
    await form.getByRole('button', {name:/^(確認|改)$/}).click();
    const ask = main.getByRole('group', {name:ping + ' 坪是'});
    await ask.waitFor();
    await main.getByText(ping + ' 坪是權狀（含公設）還是室內？點一下，房間才照新坪數排。', {exact:true}).waitFor();
    assert.deepEqual(await ask.locator('[aria-pressed="true"]').count(), 0, 'neither basis is taken for the new number');
    assert.equal((await main.locator('.quick-plan-size-tag').textContent()).trim(), '待確認', 'the typed number is not 已確認 yet');
    assert.deepEqual(await size(), before, 'nothing is stored until a basis is tapped');
    if (answer === 'asked') await shot('p229-size-ask');
    await ask.getByRole('button', {name:answer === 'asked' ? '室內' : answer, exact:true}).click();
    await main.locator('.quick-plan-size-tag', {hasText:'已確認'}).waitFor();
  };
  await basis.getByRole('button', {name:'權狀', exact:true}).click();
  await main.getByText('權狀坪數含公設（大樓共用的地方），房間先用室內約 21 坪暫估，可改。', {exact:true}).waitFor();
  // The Tech Lead's case: 權狀 shown, the owner types their indoor 34 and taps 改.
  await retype(34, 'asked');
  assert.deepEqual(await size(), {ping:34, source:'confirmed', basis:'indoor'});
  assert.ok(Math.abs(await roomPing() - 34) < 0.6, 'indoor 34 is not cut to 23.8: ' + await roomPing());
  await retype(40, '權狀');
  assert.deepEqual(await size(), {ping:40, source:'confirmed', basis:'deed'});
  assert.ok(Math.abs(await roomPing() - 28) < 0.6, '權狀 40 is about 28 indoor: ' + await roomPing());
  // The same total and basis give the same sizes, however it was reached.
  const sizes = async () => (await stored(page, projectOf(page))).draft.spaces.map(space => [space.w, space.d]);
  const deedSizes = await sizes();
  await main.getByRole('group', {name:'圖上的坪數是'}).getByRole('button', {name:'室內', exact:true}).click();
  await main.getByText('室內坪數不含公設，房間照這個坪數排。', {exact:true}).waitFor();
  await main.getByRole('group', {name:'圖上的坪數是'}).getByRole('button', {name:'權狀', exact:true}).click();
  await main.getByText(/^權狀坪數含公設/).waitFor();
  // From the keyboard, 權狀's focus ring shows whole inside the rounded box (#229 QA: it was clipped), on the dark
  // pressed button too.
  // (A desktop check: the phone run's touch page leaves the keyboard's Tab no path into the form.)
  const keyFocus = async (group, name) => {
    if (phone) return;
    // Tab from the number box to 權狀: the ring a keyboard user sees.
    const button = group.getByRole('button', {name:'權狀', exact:true});
    await main.locator('.quick-plan-size').getByLabel('整戶坪數').focus();
    for (let step = 0; step < 6 && !await button.evaluate(node => node === document.activeElement); step++) await page.keyboard.press('Tab');
    assert.ok(await button.evaluate(node => node === document.activeElement && node.matches(':focus-visible')),
      name + ' has the keyboard ring: ' + await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80)));
    await shot(name);
  };
  await keyFocus(main.getByRole('group', {name:'圖上的坪數是'}), 'p229-focus-pressed');
  assert.deepEqual(await sizes(), deedSizes);
  // The same number again needs no question.
  await confirm(40);
  assert.deepEqual(await size(), {ping:40, source:'confirmed', basis:'deed'});
  assert.deepEqual(await sizes(), deedSizes);
  // A question left open: 變成 3D goes to it first and nothing goes on with the old number; the number in the box when
  // 權狀 or 室內 is tapped is the one stored, also when it changed after the question came up.
  const sizeForm = main.locator('.quick-plan-size');
  await sizeForm.getByLabel('整戶坪數').fill('36');
  await sizeForm.getByRole('button', {name:/^(確認|改)$/}).click();
  const open = main.getByRole('group', {name:'36 坪是'});
  await open.waitFor();
  await main.getByRole('button', {name:'變成 3D'}).click();
  await page.waitForFunction(() => document.activeElement?.closest('.quick-plan-basis[data-asking]'));
  await keyFocus(open, 'p229-focus-ask');
  assert.match(page.url(), /#pick\?/, '變成 3D waits for the answer');
  assert.deepEqual(await size(), {ping:40, source:'confirmed', basis:'deed'});
  await sizeForm.getByLabel('整戶坪數').fill('35');
  await open.getByRole('button', {name:'室內', exact:true}).click();
  await main.getByText('室內坪數不含公設，房間照這個坪數排。', {exact:true}).waitFor();
  assert.deepEqual(await size(), {ping:35, source:'confirmed', basis:'indoor'}, 'the number typed after the question is kept');
  assert.equal(await sizeForm.getByLabel('整戶坪數').inputValue(), '35');

  // 5. #229: two baths read as 客衛 and 客衛 2. On 讀到的格局 each is 主衛 or 客衛 in one tap, at most one 主衛, and the
  // room list, the plan, the 3D and the quote use the new names.
  answer = TWO_BATHS;
  await upload();
  await main.getByRole('link', {name:'讀錯了？點這裡改'}).click();
  await page.waitForFunction(() => location.hash.startsWith('#plan-check?'));
  const baths = main.locator('.plan-check-baths');
  await baths.waitFor();
  const bath = n => baths.getByRole('radiogroup', {name:'第 ' + n + ' 間衛浴'});
  const names = async () => (await stored(page, projectOf(page))).draft.spaces.filter(space => space.kind === '衛浴').map(space => space.name);
  assert.deepEqual(await names(), ['客衛', '客衛 2']);
  // What each bath's switch shows, in order.
  const shown = want => page.waitForFunction(want => [...document.querySelectorAll('.plan-check-baths [role=radio][aria-checked="true"]')]
    .map(radio => radio.textContent).join() === want.join(), want);
  await shown(['客衛', '客衛']);
  await bath(2).getByRole('radio', {name:'主衛'}).click();
  await shown(['客衛', '主衛']);
  assert.deepEqual(await names(), ['客衛', '主衛']);
  await shot('p229-baths');
  await bath(1).getByRole('radio', {name:'主衛'}).click();
  await shown(['主衛', '客衛']);
  assert.deepEqual(await names(), ['主衛', '客衛'], 'at most one 主衛');
  assert.equal(await bath(2).getByRole('radio', {name:'客衛'}).getAttribute('aria-checked'), 'true');
  await bath(1).getByRole('radio', {name:'客衛'}).click();
  await shown(['客衛', '客衛']);
  assert.deepEqual(await names(), ['客衛', '客衛 2'], 'both back to 客衛');
  await bath(2).getByRole('radio', {name:'主衛'}).click();
  await shown(['客衛', '主衛']);
  await main.getByRole('button', {name:'畫出平面配置'}).click();
  await page.waitForFunction(() => location.hash.startsWith('#pick?'));
  const listed = await main.locator('.quick-room span').allInnerTexts();
  assert.ok(listed.includes('主衛') && listed.includes('客衛'), 'room list: ' + listed);
  await quote();
  const designed = (await stored(page, projectOf(page))).draft;
  assert.deepEqual(designed.spaces.filter(space => space.kind === '衛浴').map(space => space.name), ['客衛', '主衛'], 'the design keeps the names');
  assert.ok(await main.getByText('主衛', {exact:true}).count() > 0, 'the result shows 主衛');

  // 6. A bath the drawing calls 主臥衛浴 is the 主衛 (the plan read's rule): the switch starts on it, and making the other
  // one 主衛 leaves one 主衛 only.
  answer = NAMED_MASTER;
  await upload();
  await main.getByRole('link', {name:'讀錯了？點這裡改'}).click();
  await page.waitForFunction(() => location.hash.startsWith('#plan-check?'));
  await baths.waitFor();
  assert.deepEqual(await names(), ['主臥衛浴', '衛浴']);
  await shown(['主衛', '客衛']);
  await bath(2).getByRole('radio', {name:'主衛'}).click();
  await shown(['客衛', '主衛']);
  const roles = await names();
  assert.equal(roles.filter(name => /主(?:衛|浴)|主臥.*(?:衛|浴|廁)/.test(name)).length, 1, 'one 主衛: ' + roles);
  assert.deepEqual(roles, ['客衛', '主衛']);

  assert.deepEqual(errors, []);
  await browser.close();
  console.log('ok', width);
}

for (const width of widths) await run(width);
