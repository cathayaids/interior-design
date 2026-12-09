// AD-090 (F-061-7): when to remind the owner to download a backup of a home kept only in this browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BACKUP_PREFIX, BACKUP_REMIND_MS, isSafariStorage, needsBackup, noteBackup, noteDesignChange, readBackup,
  requestPersistence, unbackedSince } from '../lib/backup-reminder.js';

const memory = () => { const map = new Map(); return {getItem:k => map.get(k) ?? null, setItem:(k, v) => map.set(k, String(v)), map}; };
const DAY = 24 * 60 * 60 * 1000, T = Date.UTC(2026, 11, 4);

test('three days of changes without a backup ask for one; a backup stops it until three days after the next change', () => {
  const store = memory();
  noteDesignChange(store, 'h', T);
  noteDesignChange(store, 'h', T + DAY);
  assert.equal(readBackup(store, 'h').pendingSince, T, 'the oldest change without a backup counts');
  assert.equal(needsBackup(readBackup(store, 'h'), T + DAY, T + BACKUP_REMIND_MS - 1), false);
  assert.equal(needsBackup(readBackup(store, 'h'), T + DAY, T + BACKUP_REMIND_MS), true);
  noteBackup(store, 'h', T + 4 * DAY);
  assert.deepEqual(readBackup(store, 'h'), {backedUpAt:T + 4 * DAY, pendingSince:null});
  assert.equal(needsBackup(readBackup(store, 'h'), T + DAY, T + 30 * DAY), false, 'nothing changed since the backup');
  noteDesignChange(store, 'h', T + 5 * DAY);
  assert.equal(needsBackup(readBackup(store, 'h'), T + 5 * DAY, T + 5 * DAY + 1000), false, 'just backed up, edited again: not yet');
  assert.equal(needsBackup(readBackup(store, 'h'), T + 5 * DAY, T + 8 * DAY), true);
});

test('a home edited before AD-090 has no record: its last edit counts', () => {
  assert.equal(unbackedSince({}, T), T);
  assert.equal(unbackedSince({}, null), null, 'never edited');
  assert.equal(needsBackup({}, T - 4 * DAY, T), true);
  assert.equal(needsBackup({backedUpAt:T - DAY}, T - 4 * DAY, T), false, 'a backup after the last edit');
});

test('a broken or foreign record reads as none', () => {
  const store = memory();
  store.setItem(BACKUP_PREFIX + 'h', '{oops');
  assert.deepEqual(readBackup(store, 'h'), {});
  store.setItem(BACKUP_PREFIX + 'h', JSON.stringify({backedUpAt:'x', pendingSince:-5}));
  assert.deepEqual(readBackup(store, 'h'), {backedUpAt:undefined, pendingSince:undefined});
  const full = {getItem:() => null, setItem:() => { throw new Error('QuotaExceededError'); }};
  assert.doesNotThrow(() => { noteDesignChange(full, 'h', T); noteBackup(full, 'h', T); });
});

test('Safari on a Mac and every iOS browser are told about Safari clearing data; other browsers are not', () => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15';
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/128.0 Mobile/15E148 Safari/604.1';
  const chrome = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36';
  const android = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Mobile Safari/537.36';
  const firefox = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.6; rv:130.0) Gecko/20100101 Firefox/130.0';
  assert.equal(isSafariStorage({userAgent:mac}), true);
  assert.equal(isSafariStorage({userAgent:iphone}), true, 'Chrome on iOS is WebKit too');
  assert.equal(isSafariStorage({userAgent:mac, platform:'MacIntel', maxTouchPoints:5}), true, 'an iPad asking for the desktop site');
  for (const userAgent of [chrome, android, firefox]) assert.equal(isSafariStorage({userAgent, platform:'MacIntel'}), false, userAgent);
  assert.equal(isSafariStorage(), false);
});

test('persistence is asked for quietly, never on Firefox, and never throws', async () => {
  let asked = 0;
  const storage = {persisted:async () => false, persist:async () => { asked++; return true; }};
  assert.equal(await requestPersistence({userAgent:'Chrome/128.0', storage}), true);
  assert.equal(await requestPersistence({userAgent:'Firefox/130.0', storage}), null);
  assert.equal(asked, 1);
  assert.equal(await requestPersistence({userAgent:'Chrome/128.0', storage:{persisted:async () => true, persist:async () => { asked++; }}}), true);
  assert.equal(asked, 1, 'already persistent: not asked again');
  assert.equal(await requestPersistence({userAgent:'Safari/605', storage:{}}), null, 'no persist()');
  assert.equal(await requestPersistence({}), null, 'no navigator.storage');
  assert.equal(await requestPersistence({userAgent:'x', storage:{persist:async () => { throw new Error('denied'); }}}), null);
});
