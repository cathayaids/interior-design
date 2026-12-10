// #179: every 換一款 card shows a picture of its piece, never an empty grey tile. The pictures are rendered from each
// piece's own 3D model at build time (scripts/render-piece-thumbnails.mjs), so this checks what the homeowner sees:
//   1. The board (看板式編輯), for the 8 pieces with built-in variants in 客廳, 餐廳, 廚房, 衛浴, 臥室 and 書房:
//      20 cards, each with a loaded picture that is not one flat colour, and a different picture per variant.
//   2. The full editor's 換一款 cards for the same pieces.
//   3. 家具與材質 (D1) outside the living room shows the featured piece's picture, not 「沒有商品圖」.
// Nothing is sent: every /api request is answered here (the catalogue is off, so the board shows the 示意款).
// Usage: node prototype/wireframe/swap-pictures.e2e.mjs <preview URL> [screenshot dir]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { piecesFor } from '../fast-route/lib/edit-furniture-catalog.js';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
const shots = process.argv[3];
if (shots) mkdirSync(shots, {recursive:true});
const edits = () => ({positions:{}, rotations:{}, removed:[], variants:{}, materials:{}, added:[], own:[], nextId:1, style:null,
  locked:[], hidden:[], sizes:{}, curatedItems:[]});
const SPACES = {
  客廳:{id:'living', name:'客廳', room:0, kind:'客廳', w:5.4, d:4.6, h:2.8, defaults:[5.4, 4.6], window:'落地窗'},
  餐廳:{id:'dining', name:'餐廳', room:1, kind:'餐廳', w:3.6, d:3.4, h:2.8, defaults:[3.6, 3.4], window:'半窗'},
  廚房:{id:'kitchen', name:'廚房', room:2, kind:'廚房', w:3, d:3.2, h:2.8, defaults:[3, 3.2], window:'半窗'},
  衛浴:{id:'bath', name:'衛浴', room:3, kind:'衛浴', w:2.2, d:2.4, h:2.8, defaults:[2.2, 2.4], window:'無窗'},
  臥室:{id:'bed', name:'主臥', room:4, kind:'臥室', w:4.2, d:3.8, h:2.8, defaults:[4.2, 3.8], window:'半窗'},
  書房:{id:'study', name:'書房', room:6, kind:'書房', w:3.4, d:3, h:2.8, defaults:[3.4, 3], window:'半窗'},
};
// [room, piece, label, cards on the board]: the 20 cards of the #179 report.
const PIECES = [['客廳', 'rug', '地毯', 2], ['餐廳', 'dtable', '餐桌', 3], ['廚房', 'counter', '流理台', 2], ['衛浴', 'vanity', '洗手台', 3],
  ['衛浴', 'toilet', '馬桶', 2], ['衛浴', 'shower', '淋浴間', 2], ['臥室', 'bed', '床', 4], ['書房', 'desk', '書桌', 2]];

/** Each picture under `scope`: loaded, its file, and how many colours it has (a flat tile has one). */
const pictures = (scope) => scope.evaluateAll(images => images.map(image => {
  const canvas = Object.assign(document.createElement('canvas'), {width:48, height:36}), g = canvas.getContext('2d', {willReadFrequently:true});
  let colours = 0, spread = 0;
  if (image.complete && image.naturalWidth > 0) {
    g.drawImage(image, 0, 0, 48, 36);
    const data = g.getImageData(0, 0, 48, 36).data, seen = new Set(), lum = [];
    for (let i = 0; i < data.length; i += 4) {
      seen.add((data[i] >> 4) + ',' + (data[i + 1] >> 4) + ',' + (data[i + 2] >> 4));
      lum.push(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
    }
    const mean = lum.reduce((a, b) => a + b, 0) / lum.length;
    colours = seen.size;
    spread = Math.sqrt(lum.reduce((a, b) => a + (b - mean) ** 2, 0) / lum.length);
  }
  const box = image.getBoundingClientRect();
  return {src:image.getAttribute('src'), loaded:image.complete && image.naturalWidth > 0, colours, spread, width:box.width, height:box.height};
}));
const assertPicture = (picture, label) => {
  assert.ok(picture.loaded, label + '：圖片沒有載入 ' + picture.src);
  assert.ok(picture.colours >= 6 && picture.spread >= 3, label + '：圖片只有一個顏色（' + picture.colours + ' 色）' + picture.src);
  assert.ok(picture.width >= 30 && picture.height >= 30, label + '：圖片太小或沒顯示');
};

const browser = await chromium.launch();
const failures = [];
async function open(width, draft, hash) {
  const context = await browser.newContext({viewport:{width, height:width < 600 ? 844 : 900}, hasTouch:width < 600, reducedMotion:'reduce', serviceWorkers:'block'});
  await context.route(/^https?:\/\//, route => {
    const address = new URL(route.request().url());
    if (address.origin !== base.origin) return route.abort();
    if (address.pathname.startsWith('/api/')) return route.fulfill({status:503, json:{enabled:false}});
    return route.continue();
  });
  const id = 'demo-179-' + Math.random().toString(36).slice(2, 8);
  await context.addInitScript(({id, draft}) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('interior-design.project.v2:' + id, JSON.stringify({v:2, id, name:'換一款圖片', page:'result', rev:1, activeAt:Date.now(), draft}));
    sessionStorage.setItem('seeded', '1');
  }, {id, draft});
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.url().includes('/imagery/') && response.status() >= 400) errors.push(response.status() + ' ' + response.url()); });
  await page.goto(new URL((hash.startsWith('edit') ? '?flow=quick' : '') + '#' + hash.replace('{id}', id), base).href);
  return {context, page, errors};
}
const projectDraft = (room, key) => ({quickDesign:true, designStyles:[{index:6, weight:100}], designStylesFrom:'picked', spaces:[{...SPACES[room], edits:edits()}],
  room:SPACES[room].room, style:0, activeSpace:0, unlocked:true, seen3D:true, sceneMode:'orbit', resultSaved:true, edits:edits(), editItem:key});
const step = async (name, run) => {
  try { await run(); console.log(name + ' 通過'); } catch (error) { failures.push(name); console.error(name + ' 失敗：' + error.message); }
};

try {
  for (const width of [1440, 390]) {
    // 1. The board: 20 cards with pictures, one picture per variant.
    await step(width + ' px：看板 20 張示意款卡片都有自己的圖', async () => {
      let total = 0;
      for (const [room, key, label, count] of PIECES) {
        const {context, page, errors} = await open(width, projectDraft(room, key), 'edit?project={id}');
        try {
          const cards = page.locator('main .board-sheet .board-cards[data-catalog-slot="' + key + '"] .board-card');
          await cards.first().waitFor({timeout:30000});
          assert.equal(await cards.count(), count, room + label + '的卡片數');
          await page.waitForFunction(() => [...document.querySelectorAll('main .board-card .lib-thumb img')].every(image => image.complete), null, {timeout:15000});
          const found = await pictures(cards.locator('.lib-thumb img'));
          assert.equal(found.length, count, room + label + '：每張卡片都有圖（' + found.length + '/' + count + '）');
          found.forEach((picture, index) => assertPicture(picture, room + label + ' 第 ' + (index + 1) + ' 張'));
          assert.equal(new Set(found.map(picture => picture.src)).size, count, room + label + '：每一款一張自己的圖');
          // Each card shows its own style's picture: the card named after variant i loads <piece>-<i>.webp.
          const names = await cards.evaluateAll(nodes => nodes.map(node => node.textContent));
          const variants = piecesFor(room)[key].variants;
          names.forEach((text, index) => {
            // The longest name the card contains, so 雙人床 does not match a card for 加大雙人床.
            const variant = variants.reduce((best, item, at) => text.includes(item.name) && (best < 0 || item.name.length > variants[best].name.length) ? at : best, -1);
            assert.ok(variant >= 0 && found[index].src.endsWith('/imagery/pieces/' + key + '-' + variant + '.webp'),
              room + label + '：「' + text + '」的圖是 ' + found[index].src);
          });
          assert.deepEqual(errors, [], room + label + '：沒有程式錯誤或缺圖');
          total += found.length;
          if (shots && ['vanity', 'toilet', 'shower', 'counter'].includes(key)) await page.screenshot({path:`${shots}/board-${key}-${width}.png`});
        } finally {
          await context.close();
        }
      }
      assert.equal(total, 20, '看板一共 20 張示意款卡片有圖');
    });

    // 2. The full editor's 換一款 cards for the same pieces.
    await step(width + ' px：完整編輯的換一款卡片都有圖', async () => {
      for (const [room, key, label, count] of PIECES) {
        const {context, page, errors} = await open(width, projectDraft(room, key), 'edit?project={id}&tools=all');
        try {
          const main = page.locator('main');
          await main.getByRole('heading', {level:1, name:/^編輯/}).waitFor({timeout:30000});
          const group = main.getByRole('group', {name:label + '的款式', exact:true});
          if (!(await group.count())) {
            const tools = main.locator('.edit-advanced');
            if (await tools.count() && !(await tools.evaluate(node => node.open))) await tools.locator('summary').click();
            await main.getByRole('tab', {name:'選中', exact:true}).click();
          }
          await group.waitFor({timeout:15000});
          const cards = group.locator('.option-card:not(.own-card)');
          await page.waitForFunction(() => [...document.querySelectorAll('main .option-card .lib-thumb img')].every(image => image.complete), null, {timeout:15000});
          const found = await pictures(cards.locator('.lib-thumb img'));
          assert.ok(found.length >= Math.min(count, 2) && found.length === await cards.count(), room + label + '：每張換一款卡片都有圖');
          found.forEach((picture, index) => assertPicture(picture, room + label + ' 換一款第 ' + (index + 1) + ' 張'));
          assert.deepEqual(errors, [], room + label + '：沒有程式錯誤或缺圖');
          if (shots && key === 'toilet') await page.screenshot({path:`${shots}/editor-${key}-${width}.png`});
        } finally {
          await context.close();
        }
      }
    });

    // 3. D1 家具與材質 outside the living room: the featured piece has a picture.
    await step(width + ' px：家具與材質（D1）在客廳以外也有示意款的圖', async () => {
      for (const room of [1, 2, 3, 4, 6]) {
        const {context, page, errors} = await open(width, {signedIn:true, seen3D:true, unlocked:true, style:0, room}, 'materials?project={id}');
        try {
          const spot = page.locator('main .product-spotlight .spot-img');
          await spot.waitFor({timeout:30000});
          assert.equal(await spot.locator('.no-product-picture').count(), 0, '第 ' + room + ' 間：不寫沒有商品圖');
          await page.waitForFunction(() => document.querySelector('main .product-spotlight .spot-img img')?.complete, null, {timeout:15000});
          const [picture] = await pictures(spot.locator('img'));
          assertPicture(picture, '第 ' + room + ' 間 D1');
          assert.match(await spot.locator('img').getAttribute('alt'), /示意模型圖$/);
          assert.deepEqual(errors, [], '第 ' + room + ' 間：沒有程式錯誤或缺圖');
          if (shots && room === 3) await page.screenshot({path:`${shots}/materials-bath-${width}.png`});
        } finally {
          await context.close();
        }
      }
    });
  }
} finally {
  await browser.close();
}
if (failures.length) { console.error('\n沒通過：' + failures.join('、')); process.exit(1); }
console.log('\n全部通過');
