// AD-090 (F-061-7): the backup reminder for homes kept only in this browser, at 1440 and 390 px.
//   1. A home changed four days ago with no backup: 「我的家」 reminds; 下載草稿檔 downloads the draft file, the reminder
//      goes, the card says when it was backed up.
//   2. Edited again right after the backup: no reminder. Three days after that change the editor reminds too.
//   3. A browser without navigator.storage.persist(): no error and nothing extra on the page.
//   4. Safari (by its user agent) shows the short sentence about Safari clearing site data.
// Usage: node prototype/wireframe/backup-reminder.e2e.mjs <preview URL> [screenshot dir]
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
const shots = process.argv[3];
if (shots) mkdirSync(shots, {recursive:true});
const DAY = 24 * 60 * 60 * 1000;
const SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15';
const home = {spaces:[{id:'s-living', name:'客廳', kind:'客廳', room:0, defaults:[5.6, 4.7], w:'5.6', d:'4.7', h:'2.8'}],
  activeSpace:0, livingRoomId:'s-living'};
const draft = editedAt => ({signedIn:true, seen3D:true, unlocked:true, editMode:'plan', ...home, style:0, editedAt,
  edits:{v:1, positions:{}, rotations:{}, removed:['plant'], variants:{}, materials:{}, added:[], own:[], nextId:1,
    style:null, locked:[], hidden:[], sizes:{}, curatedItems:[]}, history:[], future:[]});
const browser = await chromium.launch();

async function open(width, {editedAt = Date.now() - 4 * DAY, route = '#homes', userAgent, noPersist = false} = {}) {
  const context = await browser.newContext({viewport:{width, height:900}, reducedMotion:'reduce', acceptDownloads:true, ...(userAgent && {userAgent})});
  await context.addInitScript(([draft, noPersist]) => {
    if (noPersist && globalThis.StorageManager) { delete StorageManager.prototype.persist; delete StorageManager.prototype.persisted; }
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('interior-design.project.v2:demo-81', JSON.stringify({v:2, id:'demo-81', name:'舊的客廳', rev:1, draft}));
      sessionStorage.setItem('seeded', '1');
    }
  }, [draft(editedAt), noPersist]);
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(new URL(route, base).href);
  return {context, page, errors, main:page.locator('main')};
}
const reminder = page => page.locator('.backup-reminder');
const card = page => page.locator('.home-project').filter({hasText:'舊的客廳'});

try {
  for (const width of [1440, 390]) {
    // 1. 「我的家」 reminds; the download clears it and the card says when.
    const tab = await open(width);
    await card(tab.page).waitFor();
    await reminder(tab.page).getByText('「舊的客廳」只存在這台裝置', {exact:false}).waitFor();
    assert.equal(await tab.page.locator('.backup-safari').count(), 0, 'Chromium is not told about Safari');
    assert.equal(await card(tab.page).locator('.home-project-backup').count(), 0, 'never backed up');
    if (shots) await tab.page.screenshot({path:`${shots}/${width}-after-homes-reminder.png`});
    const download = tab.page.waitForEvent('download');
    await reminder(tab.page).getByRole('button', {name:'下載「舊的客廳」草稿檔', exact:true}).click();
    const file = JSON.parse(readFileSync(await (await download).path(), 'utf8'));
    assert.equal(file.format, 'interior-design.draft');
    assert.equal(file.id, 'demo-81');
    await tab.page.locator('.backup-done').getByText('草稿備份已備妥').waitFor();
    assert.ok((await tab.page.locator('.backup-done').boundingBox()).height < 80, `${width}px the confirmation is one short line`);
    assert.equal(await reminder(tab.page).count(), 0, 'the reminder is gone');
    assert.equal((await card(tab.page).locator('.home-project-backup').textContent()).trim(), '上次備份 剛剛');
    if (shots) await tab.page.screenshot({path:`${shots}/${width}-after-homes-backed-up.png`});

    // 2. Edited again right after the backup: no reminder, on 「我的家」 or in the editor.
    await tab.page.goto(new URL('#edit?project=demo-81', base).href);
    const main = tab.main;
    await main.locator('.panel-tab-body').waitFor();
    const tools = main.locator('.edit-advanced');
    if (await tools.count() && !(await tools.evaluate(node => node.open))) await tools.locator('summary').click();
    await main.getByRole('tab', {name:'選中', exact:true}).click();
    await main.getByRole('combobox', {name:'正在編輯', exact:true}).selectOption({label:'茶几'});
    await main.getByRole('button', {name:'位置', exact:true}).click();
    await main.getByRole('button', {name:'往右移 5 公分', exact:true}).click();
    await main.locator('.edit-message').filter({hasText:'已移動'}).first().waitFor();
    await tab.page.evaluate(() => window.draftStore.idle());
    assert.equal(await reminder(tab.page).count(), 0, 'just backed up and edited again: not yet');
    const record = await tab.page.evaluate(() => JSON.parse(localStorage.getItem('interior-design.backup.v1:demo-81')));
    assert.ok(record.backedUpAt > 0 && record.pendingSince >= record.backedUpAt, 'the new change is counted from now: ' + JSON.stringify(record));
    await tab.page.goto(new URL('#homes', base).href);
    await card(tab.page).waitFor();
    assert.equal(await reminder(tab.page).count(), 0);
    // Three days after that change, the editor reminds as well.
    await tab.page.evaluate(day => {
      const key = 'interior-design.backup.v1:demo-81', record = JSON.parse(localStorage.getItem(key));
      localStorage.setItem(key, JSON.stringify({...record, pendingSince:record.pendingSince - 3 * day}));
    }, DAY);
    await tab.page.goto(new URL('#edit?project=demo-81', base).href);
    await main.locator('.panel-tab-body').waitFor();
    await reminder(tab.page).getByRole('button', {name:'下載「舊的客廳」草稿檔', exact:true}).waitFor();
    assert.ok((await reminder(tab.page).boundingBox()).height < 200, `${width}px the reminder stays short`);
    if (shots) await tab.page.screenshot({path:`${shots}/${width}-after-edit-reminder.png`});
    assert.deepEqual(tab.errors, []);
    await tab.context.close();

    // 3. No persist(): no error, and the page shows only the reminder it would show anyway.
    const plain = await open(width, {editedAt:Date.now() - DAY, noPersist:true});
    await card(plain.page).waitFor();
    await plain.page.evaluate(() => window.draftStore.idle());
    assert.equal(await plain.page.evaluate(() => typeof navigator.storage?.persist), 'undefined');
    assert.equal(await plain.page.locator('.storage-notice:not(.draft-import)').count(), 0, 'nothing extra: no reminder before three days');
    assert.deepEqual(plain.errors, []);
    await plain.context.close();

    // 4. Safari: the reminder says why, and a backed-up home still carries the one sentence on 「我的家」.
    const safari = await open(width, {userAgent:SAFARI});
    await reminder(safari.page).locator('.backup-safari').getByText('如果連續 7 天有開 Safari、卻沒打開這個網站，這台裝置上的資料可能會被清掉。', {exact:true}).waitFor();
    if (shots) await safari.page.screenshot({path:`${shots}/${width}-after-safari-reminder.png`});
    await safari.page.evaluate(() => localStorage.setItem('interior-design.backup.v1:demo-81', JSON.stringify({backedUpAt:Date.now(), pendingSince:null})));
    await safari.page.reload();
    await card(safari.page).waitFor();
    assert.equal(await reminder(safari.page).count(), 0);
    await safari.page.locator('div.backup-safari').getByText('可能會被清掉', {exact:false}).waitFor();
    // The sentence keeps the page's margins: not flush with the top or side edges of the screen.
    const note = await safari.page.locator('div.backup-safari').boundingBox();
    assert.ok(note.x >= 12 && note.y >= 12 && note.x + note.width <= width - 12, `${width}px the Safari note keeps the page margins: ${JSON.stringify(note)}`);
    if (shots) await safari.page.screenshot({path:`${shots}/${width}-after-safari-note.png`});
    assert.deepEqual(safari.errors, []);
    await safari.context.close();
    console.log(`${width}px backup reminder: 我的家, editor, no persist(), Safari: PASS`);
  }
} finally {
  await browser.close();
}
