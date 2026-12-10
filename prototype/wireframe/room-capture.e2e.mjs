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
      Object.defineProperty(navigator, 'mediaDevices', {value:{getUserMedia:async () => {
        window.cameraRequests++;
        throw new DOMException('Test permission was denied', 'NotAllowedError');
      }}});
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
    const count = number => page.getByText('已拍 ' + number + '/6', {exact:true}).waitFor();
    const files = page.locator('.space-capture-controls input[type="file"]');
    await page.goto(new URL('?flow=generative#entry', base).href);
    await page.getByRole('textbox', {name:'想設計什麼空間？'}).fill('我想要設計一間安靜的書房');
    await button('送出').click();
    await button('先看初稿').click();
    await button('用我家的尺寸畫').click();
    await onGather();
    page.on('request', request => { if (request.method() !== 'GET') requests.push(request.url()); });
    const projectId = new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('project');
    await button('其他方式').click();   // #112: the walk-through is under 其他方式 (kept open for this home)
    await button(/^拍一圈/).click();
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
    await button(/^繼續巡拍.*已存 1 張/).click();
    await onCapture();
    await count(1);
    await files.setInputFiles(photos[0]);
    await page.getByText('這張和已存照片很相似，請換個角度', {exact:true}).waitFor();
    await count(1);
    await files.setInputFiles(photos.slice(1));
    await count(3);
    await button('拍好了').click();
    await onGather();
    await page.getByRole('heading', {name:'書房估好了',exact:true}).waitFor();
    await button('我量給你').click();
    const reviewLength = page.getByRole('spinbutton', {name:'房間長邊（公尺）',exact:true});
    await reviewLength.fill('4.05');
    await button('確認長度').click();
    await page.waitForURL(url => url.hash.startsWith('#gather?') && !url.hash.includes('captureReview'));
    assert.equal(new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('project'), projectId);
    const afterReview = await page.evaluate(async id => { await window.draftStore.idle(); return window.draftStore.read(id); },projectId);
    assert.equal(afterReview.draft.spaces[0].w, '4.05', '只確認一個長度，存回原作品');
    // C2m2 shows only numbers the draft has (no wall count) and asks for the longer side, whichever of 長 or 寬 it is.
    const width = page.getByRole('spinbutton', {name:'書房寬（公尺）',exact:true});
    await width.fill('5');
    await width.press('Tab');
    await page.goto(page.url() + '&captureReview=' + encodeURIComponent(afterReview.draft.spaces[0].id));
    await page.getByRole('heading', {name:'書房估好了',exact:true}).waitFor();
    const stats = page.locator('.capture-review-stats > div');
    assert.deepEqual(await stats.locator('span').allTextContents(), ['張照片', '長（公尺）', '寬（公尺）', '高（公尺）'], '不寫沒讀到的牆數');
    assert.deepEqual((await stats.locator('b').allTextContents()).slice(0, 3), ['3', '4.05', '5']);
    await page.getByText('長邊大約 5 公尺，對嗎？', {exact:true}).waitFor();
    await button('我量給你').click();
    assert.equal(await reviewLength.inputValue(), '5');
    await reviewLength.fill('5.2');
    await button('確認長度').click();
    await page.waitForURL(url => url.hash.startsWith('#gather?') && !url.hash.includes('captureReview'));
    const longer = (await page.evaluate(async id => { await window.draftStore.idle(); return window.draftStore.read(id); },projectId)).draft.spaces[0];
    assert.deepEqual([longer.w, longer.d], ['4.05', '5.2'], '長邊在寬那一邊時，量到的長邊記在寬');
    assert.equal(await page.locator('.flow-gather-note').textContent(), '已記下書房的長邊。', '提示說長邊，不說長度');
    await button(/^查看巡拍.*3 張照片/).click();
    await onCapture();
    const saved = page.getByRole('region', {name:'已保存的巡拍照片'}).getByRole('img');
    await saved.nth(2).waitFor();
    assert.equal(await saved.count(), 3);
    assert.deepEqual(requests, [], '相機和選檔的本機流程沒有外送資料');

    await button('離開').click();
    await onGather();
    const sourcesURL = page.url();
    const more = button('其他方式');
    if (await more.isVisible()) await more.click();
    await button('照片').click();
    await page.getByLabel('選書房的照片').setInputFiles(photos);
    const selected = page.getByText('3／6 張', {exact:true});
    await selected.waitFor();
    const editor = await context.newPage();
    await editor.goto(sourcesURL);
    await editor.getByRole('heading',{name:'用什麼尺寸畫？',exact:true}).waitFor();
    const method = editor.getByRole('button', {name:'其他方式',exact:true});
    if (await method.isVisible()) await method.click();
    await editor.getByRole('button', {name:'手填尺寸',exact:true}).click();
    const length = editor.getByLabel('書房長（公尺）');
    await length.fill('4.1');
    await length.press('Tab');
    await editor.evaluate(() => window.draftStore.idle());
    await page.bringToFront();
    await page.evaluate(() => window.draftStore.idle());
    assert.equal(await selected.count(), 1, '同案另一分頁儲存後，尚未送出的相簿選取仍在');
    assert.equal(await button('開始解析').isEnabled(), true);
    assert.deepEqual(requests, [], '照片仍待確認，尚未開始判讀');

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
