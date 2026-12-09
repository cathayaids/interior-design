// AD-110: the object library lists styles, not fabrics, at 1440 and 390 px.
//   1. 沙發 and 燈具: one card per model, named after it (弧形三人沙發, 球罩吊燈), no card named after a fabric of a
//      shared model; every picture is a different model's; a search for a fabric finds its style.
//   2. In a bedroom a style card applies the finish it stands for (球罩吊燈 → 和紙吊燈), and the pendant's fabrics are
//      colour swatches named as before (c colour, not the model's picture).
//   3. AC7: in the living room a sofa style cannot be applied (its look is the photo colourway): every sofa card is off,
//      says 「客廳的沙發請用「換一件」換造型。」, nothing changes when it is pressed, and 「到「換一件」」 goes there.
// Usage: node prototype/wireframe/library-styles.e2e.mjs <preview URL> [screenshot dir]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
const shots = process.argv[3];
if (shots) mkdirSync(shots, {recursive:true});
const SOFAS = ['弧形三人沙發', '切斯特皮', '雕花布面', '雕花皮革', '木框布墊', '羅漢床', '花布躺床', '木長凳', '方塊低沙發', '雲朵沙發'];
const LAMPS = ['球罩吊燈', '黃銅吊燈', '黑鐵吊燈', '水晶燈', '復古提燈', '古銅燭台吊燈', '中式宮燈'];
const FABRICS = ['米色布', '淺灰布', '焦糖絨', '墨綠絨', '深灰布', '燕麥色', '奶油毛圈', '香檳絨', '靛藍布', '和紙吊燈', '白色極簡'];
const BY_PRODUCT = '客廳的沙發請用「換一件」換造型。';
const room = (kind, name, w, d) => ({signedIn:true, seen3D:true, unlocked:true, editMode:'plan', style:0,
  spaces:[{id:'s-1', name, kind, room:0, defaults:[w, d], w:String(w), d:String(d), h:'2.8'}], activeSpace:0, livingRoomId:kind === '客廳' ? 's-1' : null});
const browser = await chromium.launch();

async function open(width, id, draft) {
  const context = await browser.newContext({viewport:{width, height:900}, reducedMotion:'reduce'});
  await context.addInitScript(([id, draft]) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('interior-design.project.v2:' + id, JSON.stringify({v:2, id, name:'物件庫款式', rev:1, draft}));
      sessionStorage.setItem('seeded', '1');
    }
  }, [id, draft]);
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(new URL('#edit?project=' + id, base).href);
  const main = page.locator('main');
  await main.locator('.panel-tab-body').waitFor();
  const tools = main.locator('.edit-advanced');
  if (await tools.count() && !(await tools.evaluate(node => node.open))) await tools.locator('summary').click();
  /** The library at one category: the 物件 tab on a desktop, the 加家具 sheet on a phone. */
  const library = async category => {
    if (width < 700) {
      const sheet = main.getByRole('dialog', {name:'加家具'});
      if (!(await sheet.isVisible())) await main.getByRole('button', {name:'加家具', exact:true}).click();
      await sheet.getByLabel('物件分類').selectOption(category);
      return sheet;
    }
    await main.getByRole('tab', {name:'物件', exact:true}).click();
    const region = main.getByRole('region', {name:'物件庫'});
    await region.getByRole('group', {name:'物件分類'}).getByRole('button', {name:{sofa:'沙發', lamp:'燈具'}[category], exact:true}).click();
    return region;
  };
  const cards = scope => scope.locator('.library-grid .lib-item');
  const quote = () => main.locator('.quote-fold .stage-quote strong').first().textContent();
  return {context, page, main, errors, library, cards, quote};
}

try {
  for (const width of [1440, 390]) {
    // 1 and 2: a bedroom, where a library sofa or pendant applies.
    const bed = await open(width, 'demo-111', room('臥室', '主臥', 4, 3.6));
    for (const [category, names] of [['sofa', SOFAS], ['lamp', LAMPS]]) {
      const scope = await bed.library(category);
      await bed.cards(scope).first().waitFor();
      assert.deepEqual(await bed.cards(scope).locator('strong').allTextContents(), names, `${width}px ${category}: one card per style`);
      for (const fabric of FABRICS) assert.equal(await bed.cards(scope).locator('strong').getByText(fabric, {exact:true}).count(), 0, fabric + ' is not a card');
      // Each model's picture is its own atlas cell: no two cards with a picture show the same one.
      const pictures = (await bed.cards(scope).locator('.lib-thumb').evaluateAll(nodes => nodes.map(node => node.style.backgroundImage.startsWith('url(') && node.style.backgroundPosition)))
        .filter(Boolean);
      assert.ok(pictures.length >= names.length - 2, 'the models have pictures');
      assert.equal(new Set(pictures).size, pictures.length, 'every picture is a different model: ' + pictures.join(' | '));
      if (shots) await bed.page.screenshot({path:`${shots}/${width}-after-library-${category}-bedroom.png`});
      if (width < 700) await scope.getByRole('button', {name:'完成'}).click();
    }
    // A fabric search finds its style.
    const sofas = await bed.library('sofa');
    await sofas.getByRole('searchbox', {name:'搜尋物件庫'}).fill('淺灰布');
    await sofas.getByRole('searchbox', {name:'搜尋物件庫'}).press('Enter');
    await bed.page.waitForFunction(() => [...document.querySelectorAll('.library-grid .lib-item strong')].map(n => n.textContent).join() === '弧形三人沙發');
    await sofas.getByRole('searchbox', {name:'搜尋物件庫'}).fill('');
    await sofas.getByRole('searchbox', {name:'搜尋物件庫'}).press('Enter');
    if (width < 700) await sofas.getByRole('button', {name:'完成'}).click();
    // 球罩吊燈 stands for 和紙吊燈: pressing it applies that finish, as the 和紙吊燈 card did.
    const lamps = await bed.library('lamp');
    const globe = lamps.getByRole('button', {name:'套用球罩吊燈', exact:true});
    assert.equal(await globe.isDisabled(), false, 'outside the living room a style applies');
    await globe.click();
    await bed.main.locator('.edit-message, .edit-toast').filter({hasText:'和紙吊燈'}).first().waitFor();
    if (width < 700 && await lamps.isVisible()) await lamps.getByRole('button', {name:'完成'}).click();
    // The pendant's finishes are colour swatches of their own colour, named as before.
    const lamp = bed.main.locator('.arrangement-stage [data-piece="lamp"]');
    if (await lamp.count()) {
      await lamp.click({button:'right'});
      const swatches = bed.main.getByRole('group', {name:'立燈的材質（滑過先預覽）'});
      await swatches.waitFor();
      const colours = await swatches.getByRole('menuitemradio').evaluateAll(nodes => Object.fromEntries(nodes.map(n => [n.getAttribute('aria-label'), getComputedStyle(n).backgroundColor])));
      assert.equal(colours['和紙吊燈'], 'rgb(242, 232, 213)', '#f2e8d5');
      assert.equal(colours['白色極簡'], 'rgb(233, 233, 230)', '#e9e9e6');
      await bed.page.keyboard.press('Escape');
    }
    assert.deepEqual(bed.errors, []);
    await bed.context.close();

    // 3. AC7: the living room's sofa takes no library style.
    const living = await open(width, 'demo-112', room('客廳', '客廳', 5.6, 4.7));
    const before = await living.quote();
    const scope = await living.library('sofa');
    await scope.getByText(BY_PRODUCT, {exact:true}).waitFor();
    await living.cards(scope).first().waitFor();
    assert.deepEqual(await living.cards(scope).locator('strong').allTextContents(), SOFAS);
    assert.deepEqual(await living.cards(scope).evaluateAll(nodes => nodes.map(n => n.disabled)), SOFAS.map(() => true), 'every sofa style is off here');
    assert.equal(await living.cards(scope).first().getAttribute('title'), BY_PRODUCT);
    await living.cards(scope).first().click({force:true});
    await living.page.waitForTimeout(300);
    assert.equal(await living.quote(), before, 'pressing an off card changes nothing');
    assert.equal(await living.main.locator('.edit-message').filter({hasText:'布料'}).count(), 0, 'and says nothing else');
    if (shots) await living.page.screenshot({path:`${shots}/${width}-after-library-sofa-living.png`});
    // The other categories still apply here.
    if (width < 700) await scope.getByLabel('物件分類').selectOption('lamp');
    else await scope.getByRole('group', {name:'物件分類'}).getByRole('button', {name:'燈具', exact:true}).click();
    assert.equal(await scope.getByRole('button', {name:'套用球罩吊燈', exact:true}).isDisabled(), false);
    assert.equal(await scope.getByText(BY_PRODUCT, {exact:true}).count(), 0);
    // 「到「換一件」」 opens the sofa's trial products.
    if (width < 700) await scope.getByLabel('物件分類').selectOption('sofa');
    else await scope.getByRole('group', {name:'物件分類'}).getByRole('button', {name:'沙發', exact:true}).click();
    await scope.getByRole('button', {name:'到「換一件」', exact:true}).click();
    await living.main.locator('.edit-section[data-section="換一件"]').getByRole('group', {name:'試用商品'}).locator('.catalog-product').first().waitFor({timeout:30000});
    assert.match(await living.main.getByRole('combobox', {name:'正在編輯', exact:true}).evaluate(n => n.selectedOptions[0].textContent), /^沙發/);
    assert.deepEqual(living.errors, []);
    await living.context.close();
    console.log(`${width}px library: one card per style, own names and pictures, swatches, living room sofa via 換一件: PASS`);
  }
} finally {
  await browser.close();
}
