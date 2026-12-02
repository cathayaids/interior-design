import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';
import { fakeUnderstand, fakeGenerate } from './fixtures/generate-fixture.mjs';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
const photos = ['hq-study.jpg', 'hq-bath.jpg', 'hq-dining.jpg']
  .map(name => fileURLToPath(new URL('./imagery/' + name, import.meta.url)));

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext({viewport:{width:390,height:844}, hasTouch:true, isMobile:true, reducedMotion:'reduce'});
    await context.addInitScript(() => {
      window.cameraRequests = 0;
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {value:async () => {
        window.cameraRequests++;
        throw new DOMException('Test permission was denied', 'NotAllowedError');
      }});
    });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const requests = [];
    await page.route(/\/api\/generate-space\/?$/, route => {
      const body = route.request().postDataJSON();
      return route.fulfill({json:body.step === 'understand' ? fakeUnderstand(body.idea) : fakeGenerate(body)});
    });
    const button = name => page.getByRole('button', {name, exact:typeof name === 'string'});
    const onGather = () => page.waitForURL(url => url.hash.startsWith('#gather?'));
    const onCapture = () => page.waitForURL(url => url.pathname === '/capture/');
    const count = number => page.getByText('已拍 ' + number + ' / 6 張', {exact:true}).waitFor();
    const files = page.locator('.space-capture-controls input[type="file"]');
    await page.goto(new URL('?flow=generative#entry', base).href);
    await page.getByRole('textbox', {name:'想設計什麼空間？'}).fill('我想要設計一間安靜的書房');
    await button('送出').click();
    await button('下一步：挑風格').click();
    await button('照這些畫一版').click();
    await button('用我家的尺寸畫').click();
    await onGather();
    page.on('request', request => { if (request.method() !== 'GET') requests.push(request.url()); });
    const projectId = new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('project');
    await button(/^手機巡拍/).click();
    await onCapture();
    const captureURL = page.url();
    assert.equal(new URL(captureURL).searchParams.get('project'), projectId);
    await button('開啟相機').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '巡拍控制不超出手機寬度');
    assert.equal(await page.evaluate(() => window.cameraRequests), 0, '進頁不直接要求相機權限');
    await button('開啟相機').click();
    await page.getByText(/目前未能使用相機權限/).waitFor();
    assert.equal(await page.evaluate(() => window.cameraRequests), 1);
    await files.setInputFiles(photos[0]);
    await count(1);
    await button('離開').click();
    await onGather();
    await button(/手機巡拍.*繼續拍攝/).click();
    await onCapture();
    await count(1);
    await files.setInputFiles(photos[0]);
    await page.getByText('這張和已存照片很相似，請換個角度', {exact:true}).waitFor();
    await count(1);
    await files.setInputFiles(photos.slice(1));
    await count(3);
    await button('拍好了').click();
    await onGather();
    assert.equal(new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('project'), projectId);
    await button(/手機巡拍.*查看已保存的 3 張照片/).click();
    await onCapture();
    const saved = page.getByRole('region', {name:'已保存的巡拍照片'}).getByRole('img');
    await saved.nth(2).waitFor();
    assert.equal(await saved.count(), 3);
    assert.deepEqual(requests, [], '相機和選檔的本機流程沒有外送資料');

    const anotherDevice = await browser.newContext();
    const unrelated = await anotherDevice.newPage();
    await unrelated.goto(captureURL);
    await unrelated.getByText(/找不到這間房的草稿/).waitFor();
    assert.equal(await unrelated.getByRole('button', {name:'開啟相機'}).count(), 0);
    console.log(engine.name() + ' 390：相機拒絕、選檔、去重、續拍、同案重開及無外送 PASS');
  } finally {
    await browser.close();
  }
}
