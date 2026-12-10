// #179: every 換一款 card shows a picture of its piece, never an empty grey tile. The pictures are rendered from each
// piece's own 3D model at build time (scripts/render-piece-thumbnails.mjs), so this checks what the homeowner sees:
//   1. The board (看板式編輯), for the 8 pieces with built-in variants in 客廳, 餐廳, 廚房, 衛浴, 臥室 and 書房:
//      20 cards, each with a loaded picture that is not one flat colour, and a different picture per variant.
//      Each picture is framed on its piece: the piece covers at least 35% of the picture and fills at least 70% of the
//      card's shorter side, and a card that cannot be picked still shows its picture at no less than 60% opacity.
//      A size variant (地毯, 餐桌, 浴櫃, 床, 書桌) carries a width mark, and the mark of a sized style says the size its name
//      says (浴櫃 60 公分: 寬 60).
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

/**
 * Each picture under `scope`: loaded, its file, how many colours it has (a flat tile has one), the share of the picture
 * that is the piece (pixels that differ from the corner's background by more than 10 in a channel), how much of the
 * card the piece fills as shown (object-fit: contain), and the opacity it is drawn at.
 */
const pictures = (scope) => scope.evaluateAll(images => images.map(image => {
  let colours = 0, spread = 0, cover = 0, fill = 0;
  const box = image.getBoundingClientRect();
  if (image.complete && image.naturalWidth > 0) {
    const width = image.naturalWidth, height = image.naturalHeight;
    const canvas = Object.assign(document.createElement('canvas'), {width, height}), g = canvas.getContext('2d', {willReadFrequently:true});
    g.drawImage(image, 0, 0);
    const data = g.getImageData(0, 0, width, height).data, seen = new Set(), lum = [];
    let piece = 0, x0 = width, y0 = height, x1 = -1, y1 = -1;
    for (let i = 0; i < data.length; i += 4) {
      seen.add((data[i] >> 4) + ',' + (data[i + 1] >> 4) + ',' + (data[i + 2] >> 4));
      lum.push(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
      if (Math.max(Math.abs(data[i] - data[0]), Math.abs(data[i + 1] - data[1]), Math.abs(data[i + 2] - data[2])) <= 10) continue;
      const x = (i / 4) % width, y = Math.floor(i / 4 / width);
      piece++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const mean = lum.reduce((a, b) => a + b, 0) / lum.length;
    colours = seen.size;
    spread = Math.sqrt(lum.reduce((a, b) => a + (b - mean) ** 2, 0) / lum.length);
    cover = piece / (width * height);
    const shown = Math.min(box.width / width, box.height / height);
    // The piece's extent along each side of the card, as shown; it should fill the shorter side (or the width of a tall card).
    fill = piece ? Math.max((x1 - x0 + 1) * shown / box.width, (y1 - y0 + 1) * shown / box.height) : 0;
  }
  let opacity = 1;
  for (let node = image; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
  return {src:image.getAttribute('src'), loaded:image.complete && image.naturalWidth > 0, colours, spread, cover, fill, opacity,
    width:box.width, height:box.height};
}));
// 固定淋浴隔屏 is one glass panel with the way in left open: it is mostly air, so it covers less (#179, see the PR).
const COVER = {'shower-1.webp':0.2};
// Every card of a size variant carries a width mark (寬 105); a style named for its size shows that size.
const SIZED = new Set(['rug', 'dtable', 'vanity', 'bed', 'desk']);
const assertMarks = async (cards, variants, key, label) => {
  if (!SIZED.has(key)) return;
  const marks = await cards.evaluateAll(nodes => nodes.map(node => [node.querySelector('.lib-thumb .size-mark')?.textContent ?? '', node.textContent]));
  marks.forEach(([mark, text], index) => {
    assert.match(mark, /^[寬深] \d+$/, label + ' 第 ' + (index + 1) + ' 張：沒有寬度標示');
    const variant = variants.find(item => text.includes(item.name) && (item.size || item.depth));
    if (variant) assert.ok(variant.name.includes(mark.split(' ')[1]), label + '：「' + variant.name + '」標成「' + mark + '」');
  });
};
const assertPicture = (picture, label, {onCard = true} = {}) => {
  assert.ok(picture.loaded, label + '：圖片沒有載入 ' + picture.src);
  assert.ok(picture.colours >= 6 && picture.spread >= 3, label + '：圖片只有一個顏色（' + picture.colours + ' 色）' + picture.src);
  assert.ok(picture.width >= 30 && picture.height >= 30, label + '：圖片太小或沒顯示');
  assert.ok(picture.opacity >= 0.6, label + '：圖片太淡（不透明度 ' + picture.opacity.toFixed(2) + '）');
  const least = COVER[picture.src.split('/').pop()] ?? 0.35;
  assert.ok(picture.cover >= least, label + '：家具只占圖片的 ' + Math.round(picture.cover * 100) + '%（至少 ' + least * 100 + '%）' + picture.src);
  // The D1 spotlight shows its picture whole in a wide frame, so how much of the card the piece fills is checked on the cards only.
  if (onCard) assert.ok(picture.fill >= 0.7 && picture.fill <= 1, label + '：家具只占卡片短邊的 ' + Math.round(picture.fill * 100) + '%' + picture.src);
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
          await assertMarks(cards, variants, key, room + label);
          // 浴櫃 60 公分 does not fit this bathroom: its card cannot be picked, and its picture was checked above at full size.
          if (key === 'vanity') assert.ok(await page.locator('main .board-sheet .board-card:disabled .lib-thumb img').count() >= 1, room + label + '：沒有不能選的卡片可以檢查');
          assert.deepEqual(errors, [], room + label + '：沒有程式錯誤或缺圖');
          total += found.length;
          if (shots) await page.waitForTimeout(2500);   // let the 3D room draw behind the cards
          if (shots && ['vanity', 'toilet', 'shower', 'counter', 'bed'].includes(key)) await page.screenshot({path:`${shots}/board-${key}-${width}.png`});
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
          await assertMarks(cards, piecesFor(room)[key].variants, key, room + label + ' 換一款');
          if (key === 'vanity') assert.ok(await cards.and(page.locator('[disabled]')).count() >= 1, room + label + '：換一款沒有不能選的卡片可以檢查');
          assert.deepEqual(errors, [], room + label + '：沒有程式錯誤或缺圖');
          if (shots && ['toilet', 'vanity'].includes(key)) await page.screenshot({path:`${shots}/editor-${key}-${width}.png`});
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
          assertPicture(picture, '第 ' + room + ' 間 D1', {onCard:false});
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
