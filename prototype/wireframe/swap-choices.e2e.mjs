// AD-040: the living room's sofa and chair, at 1440 and 390 px. 換一款 is for other shapes and 換材質 for fabrics: no
// fabric is listed in both.
//   1. 換一款 shows the room's own piece (no fabric names), says there is no other shape, and leads to the library.
//   2. 換材質 lists the two fabrics with their price difference, and choosing one changes the quote by exactly that.
//   3. A trial product on the sofa goes back to the room's own sofa from 換一款, keeping the chosen fabric.
//   4. 逐項建議 offers no library fabrics for the sofa (it cannot take them); asking the AI for 換一款 says why not.
// Usage: node prototype/wireframe/swap-choices.e2e.mjs <preview URL> [screenshot dir]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
const shots = process.argv[3];
if (shots) mkdirSync(shots, {recursive:true});
const FABRICS = {沙發:['米白布', '霧灰布'], 單椅:['磚紅絨布', '墨綠絨布']};
const DELTA = {沙發:[1, 2], 單椅:[1, 1]};
const draft = {signedIn:true, seen3D:true, unlocked:true, editMode:'plan', style:0,
  spaces:[{id:'s-living', name:'客廳', kind:'客廳', room:0, defaults:[5.6, 4.7], w:'5.6', d:'4.7', h:'2.8'}], activeSpace:0, livingRoomId:'s-living'};
const browser = await chromium.launch();

async function open(width) {
  const context = await browser.newContext({viewport:{width, height:900}, reducedMotion:'reduce'});
  await context.addInitScript(draft => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('interior-design.project.v2:demo-40', JSON.stringify({v:2, id:'demo-40', name:'換款與材質', rev:1, draft}));
      sessionStorage.setItem('seeded', '1');
    }
  }, draft);
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(new URL('#edit?project=demo-40', base).href);
  const main = page.locator('main');
  await main.locator('.panel-tab-body').waitFor();
  const pick = async name => {
    const tools = main.locator('.edit-advanced');
    if (await tools.count() && !(await tools.evaluate(node => node.open))) await tools.locator('summary').click();
    await main.getByRole('tab', {name:'選中', exact:true}).click();
    await main.getByRole('combobox', {name:'正在編輯', exact:true}).selectOption({label:name});
  };
  /** The quote as [low, high] 萬. */
  const quote = async () => (await main.locator('.quote-fold .stage-quote strong').first().textContent()).match(/[\d.]+/g).map(Number);
  return {context, page, main, pick, quote, errors};
}

try {
  for (const width of [1440, 390]) {
    const tab = await open(width);
    const {page, main} = tab;
    for (const name of ['沙發', '單椅']) {
      await tab.pick(name);
      // 1. 換一款: the room's own piece and your own, no fabric; it says why, and where other shapes are.
      const shapes = main.getByRole('group', {name:name + '的款式'});
      await shapes.waitFor();
      assert.deepEqual(await shapes.locator('.option-card strong').allTextContents(), ['原本的' + name]);
      assert.equal(await shapes.locator('.option-card').getAttribute('aria-pressed'), 'true');
      assert.equal(await shapes.locator('.own-card').count(), 1, '放你自己的 stays');
      const section = main.locator('.edit-section[data-section="換一款"]');
      for (const fabric of [...FABRICS.沙發, ...FABRICS.單椅]) assert.doesNotMatch(await section.innerText(), new RegExp(fabric), name + ' 換一款 lists no fabric: ' + fabric);
      // AD-110 AC7: the living room sofa cannot take a library sofa, so it is sent to 換一件 only.
      await section.getByText(name + '目前沒有其他款式。布料和顏色在「換材質」，別的造型可以在「換一件」挑試用商品' + (name === '沙發' ? '。' : '或到物件庫找。'), {exact:true}).waitFor();
      assert.equal(await section.getByRole('button', {name:/^到物件庫看/}).count(), name === '沙發' ? 0 : 1);
      // 2. 換材質: the two fabrics, the price difference, and the quote moves by exactly that.
      const fabrics = main.getByRole('group', {name:name + '的材質'});
      assert.deepEqual(await fabrics.locator('.swatch-btn strong').allTextContents(), FABRICS[name]);
      const range = DELTA[name][0] === DELTA[name][1] ? DELTA[name][0] + ' 萬' : DELTA[name].join('–') + ' 萬';
      assert.deepEqual(await fabrics.locator('.swatch-btn small').allTextContents(), ['原本的', '＋' + range]);
      if (shots && name === '沙發') await page.screenshot({path:`${shots}/${width}-after-sofa-swatches.png`});
      const before = await tab.quote();
      await fabrics.getByRole('button', {name:new RegExp('^' + FABRICS[name][1])}).click();
      await page.waitForFunction(text => document.querySelector('.quote-fold .stage-quote strong')?.textContent !== text, before.join('–') + ' 萬');
      const after = await tab.quote();
      assert.deepEqual(after.map((value, index) => Math.round((value - before[index]) * 10) / 10), DELTA[name], name + ' quote ' + before + ' → ' + after);
      assert.equal(await fabrics.getByRole('button', {name:new RegExp('^' + FABRICS[name][1])}).getAttribute('aria-pressed'), 'true');
      assert.equal(await shapes.locator('.option-card').getAttribute('aria-pressed'), 'true', 'a fabric is not another shape');
    }

    // 4. 逐項建議: no library fabric for the sofa (the walls and floor keep theirs).
    await tab.pick('沙發');
    const rows = main.locator('.alt-rows li > span:first-child strong');
    await rows.first().waitFor();
    assert.ok(!(await rows.allTextContents()).includes('沙發'), 'no library fabrics for the living room sofa');

    // 3. A trial product on the sofa, then back to the room's own sofa from 換一款, still in 霧灰布.
    const products = main.getByRole('group', {name:'試用商品'});
    const product = products.locator('.catalog-product:enabled').first();
    await product.waitFor({timeout:30000});
    await product.click();
    const plan = main.locator('.arrangement-stage [data-piece="sofa"]');
    await page.waitForFunction(() => document.querySelector('.arrangement-stage [data-piece="sofa"]')?.dataset.product);
    const own = main.getByRole('group', {name:'沙發的款式'}).locator('.option-card');
    assert.equal(await own.getAttribute('aria-pressed'), 'false');
    assert.match(await own.innerText(), /換回這件・示意/);
    await own.click();
    await page.waitForFunction(() => document.querySelector('.arrangement-stage [data-piece="sofa"]')?.dataset.product === '');
    assert.equal(await plan.getAttribute('data-product'), '');
    assert.equal(await main.getByRole('group', {name:'沙發的材質'}).getByRole('button', {name:/^霧灰布/}).getAttribute('aria-pressed'), 'true', 'the fabric stays');

    // 1. Another sofa shape: the trial products (AD-110 AC7), not the library.
    await main.getByRole('button', {name:'到「換一件」看試用商品', exact:true}).click();
    if (width < 700) {
      const sheet = main.getByRole('dialog', {name:'沙發換款'});
      await sheet.waitFor();
      assert.equal(await sheet.getByRole('button', {name:'整件商品'}).getAttribute('aria-pressed'), 'true');
      await sheet.getByRole('group', {name:'試用商品'}).locator('.catalog-product').first().waitFor();
      await sheet.getByRole('button', {name:'完成'}).click();
    } else {
      const trial = main.locator('.edit-section[data-section="換一件"]');
      await page.waitForFunction(() => { const r = document.querySelector('.edit-section[data-section="換一件"]')?.getBoundingClientRect(); return r && r.top >= 0 && r.top < innerHeight; });
      await trial.getByRole('group', {name:'試用商品'}).locator('.catalog-product').first().waitFor();
    }
    // The chair's other shapes are in the library: opened at its chairs.
    await tab.pick('單椅');
    await main.getByRole('button', {name:'到物件庫看椅子', exact:true}).click();
    if (width < 700) {
      const sheet = main.getByRole('dialog', {name:'加家具'});
      await sheet.waitFor();
      assert.equal(await sheet.getByLabel('物件分類').inputValue(), 'chair');
      if (shots) await page.screenshot({path:`${shots}/${width}-after-library.png`});
      await sheet.getByRole('button', {name:'完成'}).click();
    } else {
      const library = main.getByRole('region', {name:'物件庫'});
      await library.waitFor();
      assert.equal(await library.getByRole('group', {name:'物件分類'}).getByRole('button', {name:'椅子', exact:true}).getAttribute('aria-pressed'), 'true');
      if (shots) await page.screenshot({path:`${shots}/${width}-after-library.png`});
    }

    // 4. The AI: 換一款 on the sofa has nowhere to go, and says so.
    const box = main.getByRole('textbox', {name:'讓 AI 試試', exact:true});
    if (!(await box.isVisible())) await main.getByRole('button', {name:'用說的改'}).click();
    await box.fill('沙發換一款');
    await main.locator('.edit-form').getByRole('button', {name:'送出', exact:true}).click();
    await main.locator('.ai-unknown').getByText(/沙發目前沒有其他款式。可以換布料（米白布、霧灰布），或到物件庫挑別的沙發。/).waitFor();
    assert.deepEqual(tab.errors, []);
    await tab.context.close();
    console.log(`${width}px sofa and chair: shapes and fabrics apart, prices right, back from a product, library, AI: PASS`);
  }
} finally {
  await browser.close();
}
