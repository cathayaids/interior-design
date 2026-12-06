// #108 design jobs: one sender per project generation, stage and input, decided in one transaction.
//   node --test prototype/fast-route/test/design-jobs.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { createDraftStore, jobKeyOf, KEEP_MS } from '../lib/draft-store.js';

const KEY = {projects:'id', ops:'opId', imports:'key', meta:'key', media:'id'};
const copy = value => value === undefined ? undefined : structuredClone(value);
function memoryBackend() {
  let state = {projects:new Map(), ops:new Map(), imports:new Map(), meta:new Map(), media:new Map()};
  let last = Promise.resolve();
  const backend = {
    fail:false, gate:null,
    get state() { return state; },
    tx(mode, fn) {
      const run = async () => {
        if (backend.fail) throw new Error('unavailable');
        const work = Object.fromEntries(Object.entries(state).map(([name, map]) => [name, new Map([...map].map(([k, v]) => [k, copy(v)]))]));
        const out = await fn({
          get:async (store, key) => copy(work[store].get(key)),
          put:async (store, value) => { work[store].set(value[KEY[store]], copy(value)); },
          all:async store => [...work[store].values()].map(copy),
          keys:async store => [...work[store].keys()],
          delete:async (store, key) => { work[store].delete(key); },
        });
        if (mode === 'readwrite') {
          await backend.gate?.('before-commit', out);   // throwing here: nothing is written
          state = work;
          await backend.gate?.('after-commit', out);    // throwing here: written, the caller never hears of it
        }
        return out;
      };
      const result = last.then(run);
      last = result.catch(() => {});
      return result;
    },
  };
  return backend;
}
function memoryStorage() {
  const map = new Map();
  return {get length() { return map.size; }, key:i => [...map.keys()][i] ?? null, getItem:key => map.get(key) ?? null,
    setItem:(key, value) => map.set(key, String(value)), removeItem:key => map.delete(key)};
}
let clock = 1000;
const world = () => ({backend:memoryBackend(), local:memoryStorage(), living:new Set()});
let ids = 0;
/** One browser tab: its draft store, its id, and whether the browser still has it (Web Locks). */
function tab(w, name) {
  w.living.add(name);
  const notes = [];
  const store = createDraftStore({backend:w.backend, local:w.local, now:() => clock, liveTabs:async () => [...w.living],
    onJob:id => notes.push(id), makeId:() => name + '-attempt-' + ++ids});
  return {name, store, notes, close() { w.living.delete(name); }};
}
async function seed(w, draft = {idea:'兩房一廳', stylePreferences:[]}) {
  const writer = tab(w, 'seed');
  writer.store.submit({opId:'seed-op-' + ++ids, tab:'seed', at:clock, projectId:'demo-1', parent:null, baseRev:0, name:'新家 1', number:1, page:'heard', draft});
  await writer.store.idle();
  writer.close();
  const project = await writer.store.read('demo-1');
  return {projectId:'demo-1', gen:project.gen, rev:project.rev};
}
// A claim carries the revision it was computed on only when it says so (rev), as the app's presses do.
const request = (home, stage, digest, owner, extra = {}) => ({projectId:home.projectId, gen:home.gen, stage, digest, owner, ...extra});
const meta = w => [...w.backend.state.meta.values()];
const jobs = w => meta(w).filter(record => record.kind === 'job');
const draftResult = (project, job) => ({...project.draft, firstDraft:{...job.result, job:job.key}});

test('two tabs asking at the same moment: one sender, one follower, one job', async () => {
  const w = world(), home = await seed(w), a = tab(w, 'A'), b = tab(w, 'B');
  const [first, second] = await Promise.all([a.store.claimJob(request(home, 'draft', 'x', 'A')), b.store.claimJob(request(home, 'draft', 'x', 'B'))]);
  assert.deepEqual([first.status, second.status], ['own', 'follow']);
  assert.equal(jobs(w).length, 1);
  assert.equal(first.key, jobKeyOf({...home, stage:'draft', digest:'x'}));
  assert.ok(!first.key.includes('兩房'), '協調鍵只有識別，不含原句');
  // Only the sender's own attempt can be sent, once.
  assert.equal(await b.store.dispatchJob({key:first.key, attemptId:first.job.attemptId, owner:'B'}, home.projectId), false);
  assert.equal(await a.store.dispatchJob({key:first.key, attemptId:first.job.attemptId, owner:'A'}, home.projectId), true);
  assert.equal(await a.store.dispatchJob({key:first.key, attemptId:first.job.attemptId, owner:'A'}, home.projectId), false);
  assert.ok(a.notes.length && b.notes.length, '每筆作業交易提交後通知其他分頁');
});

test('X and Y: the later press is adopted; X may finish but never overwrites Y', async () => {
  const w = world(), home = await seed(w), a = tab(w, 'A'), c = tab(w, 'C');
  const x = await a.store.claimJob(request(home, 'draft', 'x', 'A'));
  const y = await c.store.claimJob(request(home, 'draft', 'y', 'C'));
  assert.deepEqual([x.status, y.status], ['own', 'own']);
  for (const [t, claim] of [[a, x], [c, y]]) assert.ok(await t.store.dispatchJob({key:claim.key, attemptId:claim.job.attemptId, owner:t.name}, home.projectId));
  const settledY = await c.store.settleJob({key:y.key, attemptId:y.job.attemptId, outcome:{ok:true, result:{notes:['Y']}}, merge:draftResult}, home.projectId);
  assert.deepEqual([settledY.status, settledY.merged], ['done', true]);
  const settledX = await a.store.settleJob({key:x.key, attemptId:x.job.attemptId, outcome:{ok:true, result:{notes:['X']}}, merge:draftResult}, home.projectId);
  assert.deepEqual([settledX.status, settledX.merged], ['done', false]);
  const project = await a.store.read('demo-1');
  assert.deepEqual(project.draft.firstDraft.notes, ['Y']);
  assert.equal(project.draft.firstDraft.job, y.key);
  // X's own result stays readable for anyone who followed X.
  const read = await a.store.readJobs({...home, stage:'draft', keys:[x.key]});
  assert.deepEqual(read.jobs[x.key].result.notes, ['X']);
  assert.equal(read.pointer, y.key);
});

test('a replaced attempt cannot write its late answer', async () => {
  const w = world(), home = await seed(w), a = tab(w, 'A'), b = tab(w, 'B');
  const first = await a.store.claimJob(request(home, 'draft', 'x', 'A'));
  a.close();   // reserved, never sent, its tab gone: may be replaced
  const second = await b.store.claimJob(request(home, 'draft', 'x', 'B'));
  assert.equal(second.status, 'own');
  assert.notEqual(second.job.attemptId, first.job.attemptId);
  assert.equal(await a.store.dispatchJob({key:first.key, attemptId:first.job.attemptId, owner:'A'}, home.projectId), false, '舊持有人恢復也不能送出');
  const late = await a.store.settleJob({key:first.key, attemptId:first.job.attemptId, outcome:{ok:true, result:{notes:['old']}}, merge:draftResult}, home.projectId);
  assert.equal(late.status, 'superseded');
  assert.equal((await a.store.read('demo-1')).draft.firstDraft, undefined);
});

test('a known failure is retried once even when two tabs press 重試 together; an unknown one is never resent on its own', async () => {
  const w = world(), home = await seed(w), a = tab(w, 'A'), b = tab(w, 'B'), c = tab(w, 'C');
  const first = await a.store.claimJob(request(home, 'understand', 'u', 'A'));
  await a.store.dispatchJob({key:first.key, attemptId:first.job.attemptId, owner:'A'}, home.projectId);
  assert.equal((await a.store.settleJob({key:first.key, attemptId:first.job.attemptId, outcome:{ok:false, known:true, kind:'server', message:'忙碌'}}, home.projectId)).status, 'failed');
  assert.equal((await b.store.claimJob(request(home, 'understand', 'u', 'B'))).status, 'failed', '看到失敗不會自己重送');
  const seen = first.job.attemptId;
  const [retryB, retryC] = await Promise.all([b.store.claimJob(request(home, 'understand', 'u', 'B', {retryOf:seen})),
    c.store.claimJob(request(home, 'understand', 'u', 'C', {retryOf:seen}))]);
  assert.deepEqual([retryB.status, retryC.status].sort(), ['follow', 'own']);
  // The new sender is dispatched, then its tab goes away: the answer is unknown, not sent again by a waiting tab.
  const sender = retryB.status === 'own' ? [b, retryB] : [c, retryC];
  await sender[0].store.dispatchJob({key:sender[1].key, attemptId:sender[1].job.attemptId, owner:sender[0].name}, home.projectId);
  sender[0].close();
  const waiting = sender[0] === b ? c : b;
  assert.equal((await waiting.store.claimJob(request(home, 'understand', 'u', waiting.name))).status, 'unknown');
  const again = await waiting.store.claimJob(request(home, 'understand', 'u', waiting.name, {retryOf:sender[1].job.attemptId}));
  assert.equal(again.status, 'own', '使用者明確選擇重新生成才發新嘗試');
});

test('the same input after it finished is read back, 18 seconds later too; a changed input is a new job', async () => {
  const w = world(), home = await seed(w), a = tab(w, 'A'), b = tab(w, 'B');
  const first = await a.store.claimJob(request(home, 'draft', 'x', 'A'));
  await a.store.dispatchJob({key:first.key, attemptId:first.job.attemptId, owner:'A'}, home.projectId);
  await a.store.settleJob({key:first.key, attemptId:first.job.attemptId, outcome:{ok:true, result:{notes:['X']}}, merge:draftResult}, home.projectId);
  clock += 18000;
  const later = await b.store.claimJob(request(home, 'draft', 'x', 'B', {merge:draftResult}));
  assert.equal(later.status, 'done');
  assert.equal(jobs(w).length, 1);
  assert.equal((await b.store.claimJob(request(home, 'draft', 'x2', 'B'))).status, 'own');
});

test('this press writes its own change only as the sender, and only on the revision it read', async () => {
  const w = world(), home = await seed(w), a = tab(w, 'A'), b = tab(w, 'B');
  const patch = draft => ({...draft, stylePreferences:['偏暖'], composeRequested:true});
  const stale = await a.store.claimJob(request(home, 'draft', 'x', 'A', {rev:home.rev - 1, patch}));
  assert.equal(stale.status, 'stale');
  const own = await a.store.claimJob(request(home, 'draft', 'x', 'A', {rev:home.rev, patch}));
  assert.equal(own.rev, home.rev + 1);
  const follow = await b.store.claimJob(request(home, 'draft', 'x', 'B', {rev:own.rev, patch:() => { throw new Error('followers never write'); }}));
  assert.equal(follow.status, 'follow');
  const project = await a.store.read('demo-1');
  assert.deepEqual([project.rev, project.draft.stylePreferences], [home.rev + 1, ['偏暖']]);
  // Following and reading do not touch the design revision or its last activity.
  const before = await a.store.read('demo-1');
  await b.store.claimJob(request(home, 'draft', 'x', 'B'));
  await b.store.readJobs({...home, stage:'draft'});
  const after = await a.store.read('demo-1');
  assert.deepEqual([after.rev, after.activeAt], [before.rev, before.activeAt]);
});

test('a waiting press belongs to one living tab: copies only look, a reload takes it back, it is consumed once', async () => {
  const w = world(), home = await seed(w), a = tab(w, 'A'), copyTab = tab(w, 'copy');
  const intent = await a.store.createIntent({...home, owner:'A'});
  assert.ok(intent);
  assert.equal(await copyTab.store.adoptIntent({...home, intentId:intent, owner:'copy', from:'A'}), 'copy', '原頁還在：副本只看');
  assert.equal((await copyTab.store.claimJob(request(home, 'draft', 'x', 'copy', {intent}))).status, 'not-owner');
  a.close();   // the reload: the old page is gone, the new one was handed the press by it
  const reloaded = tab(w, 'A2');
  assert.equal(await reloaded.store.adoptIntent({...home, intentId:intent, owner:'A2', from:'A'}), 'adopted');
  const [one, two] = await Promise.all([reloaded.store.claimJob(request(home, 'draft', 'x', 'A2', {intent})),
    reloaded.store.claimJob(request(home, 'draft', 'x', 'A2', {intent}))]);
  assert.deepEqual([one.status, two.status], ['own', 'not-owner'], '同一意圖只轉移一次');
  // A crash restore cannot show who pressed: the press is dropped (the page asks to press again).
  const lost = await reloaded.store.createIntent({...home, owner:'A2'});
  reloaded.close();
  assert.equal(await tab(w, 'restored').store.adoptIntent({...home, intentId:lost, owner:'restored'}), 'orphan');
  assert.equal(meta(w).filter(record => record.kind === 'intent').length, 0);
});

test('stuck or failed transactions: no send without a committed claim and dispatch; a lost answer stays retryable', async () => {
  const w = world(), home = await seed(w), a = tab(w, 'A'), b = tab(w, 'B');
  w.backend.gate = async stage => { if (stage === 'before-commit') throw new Error('claim not committed'); };
  assert.equal((await a.store.claimJob(request(home, 'draft', 'x', 'A'))).status, 'unavailable');
  assert.equal(jobs(w).length, 0);
  // Committed, but its tab never heard back and is gone: never sent, so another tab may take it over.
  w.backend.gate = async stage => { if (stage === 'after-commit') throw new Error('lost reply'); };
  assert.equal((await a.store.claimJob(request(home, 'draft', 'x', 'A'))).status, 'unavailable');
  w.backend.gate = null;
  a.close();
  const taken = await b.store.claimJob(request(home, 'draft', 'x', 'B'));
  assert.equal(taken.status, 'own');
  // The dispatch transaction fails: nothing is sent and the reservation can still be replaced later.
  w.backend.gate = async stage => { if (stage === 'before-commit') throw new Error('dispatch not committed'); };
  assert.equal(await b.store.dispatchJob({key:taken.key, attemptId:taken.job.attemptId, owner:'B'}, home.projectId), 'unavailable');
  w.backend.gate = null;
  assert.equal(jobs(w)[0].state, 'reserved');
  // Sent; writing the answer fails: the page keeps it and stores it again later with the same attempt (no new request).
  assert.ok(await b.store.dispatchJob({key:taken.key, attemptId:taken.job.attemptId, owner:'B'}, home.projectId));
  w.backend.fail = true;
  assert.equal((await b.store.settleJob({key:taken.key, attemptId:taken.job.attemptId, outcome:{ok:true, result:{notes:['X']}}, merge:draftResult}, home.projectId)).status, 'unavailable');
  w.backend.fail = false;
  const saved = await b.store.settleJob({key:taken.key, attemptId:taken.job.attemptId, outcome:{ok:true, result:{notes:['X']}}, merge:draftResult}, home.projectId);
  assert.deepEqual([saved.status, saved.merged], ['done', true]);
});

test('expiry and a reused id: jobs, pointers and intents go with the work; an old answer cannot bring it back', async () => {
  const w = world(), home = await seed(w), a = tab(w, 'A');
  const claim = await a.store.claimJob(request(home, 'understand', 'u', 'A'));
  await a.store.dispatchJob({key:claim.key, attemptId:claim.job.attemptId, owner:'A'}, home.projectId);
  await a.store.createIntent({...home, owner:'A'});
  clock += KEEP_MS + 1;
  await a.store.expire();
  assert.equal(await a.store.read('demo-1'), null);
  assert.deepEqual(meta(w).filter(record => ['job', 'current', 'intent'].includes(record.kind)), []);
  const late = await a.store.settleJob({key:claim.key, attemptId:claim.job.attemptId, outcome:{ok:true, result:{brief:{}}}, merge:project => project.draft}, home.projectId);
  assert.equal(late.status, 'superseded');
  assert.equal(await a.store.read('demo-1'), null, '晚回不能重建過期案');
  // The same id made anew is another generation: an answer for the old one is refused.
  const again = await seed(w);
  assert.notEqual(again.gen, home.gen);
  assert.equal((await a.store.claimJob(request({...home, gen:home.gen}, 'draft', 'x', 'A'))).status, 'gone');
});

test('the sweep keeps results still in use and drops the rest a day after they ended', async () => {
  const w = world(), home = await seed(w), a = tab(w, 'A');
  const used = await a.store.claimJob(request(home, 'draft', 'x', 'A'));
  await a.store.dispatchJob({key:used.key, attemptId:used.job.attemptId, owner:'A'}, home.projectId);
  await a.store.settleJob({key:used.key, attemptId:used.job.attemptId, outcome:{ok:true, result:{notes:['X']}}, merge:draftResult}, home.projectId);
  const old = await a.store.claimJob(request(home, 'draft', 'y', 'A', {explicit:false}));
  await a.store.dispatchJob({key:old.key, attemptId:old.job.attemptId, owner:'A'}, home.projectId);
  await a.store.settleJob({key:old.key, attemptId:old.job.attemptId, outcome:{ok:false, known:true, kind:'server'}}, home.projectId);
  clock += 24 * 60 * 60 * 1000 + 1;
  await a.store.touch('demo-1');
  await a.store.expire();
  assert.deepEqual(jobs(w).map(job => job.key), [used.key]);
});

test('a claim whose dispatch never committed can be retried by its own living tab, once', async () => {
  const w = world(), home = await seed(w), a = tab(w, 'A'), b = tab(w, 'B');
  const first = await a.store.claimJob(request(home, 'draft', 'x', 'A'));
  w.backend.fail = true;
  assert.equal(await a.store.dispatchJob({key:first.key, attemptId:first.job.attemptId, owner:'A'}, home.projectId), 'unavailable', '派送交易失敗：沒有送出');
  w.backend.fail = false;
  assert.equal((await b.store.claimJob(request(home, 'draft', 'x', 'B'))).status, 'follow', '另一頁只跟著');
  const again = await a.store.claimJob(request(home, 'draft', 'x', 'A', {retryOf:first.job.attemptId}));
  assert.equal(again.status, 'own', '同一頁重試可以接手自己沒送出的認領');
  assert.notEqual(again.job.attemptId, first.job.attemptId);
  assert.equal(await a.store.dispatchJob({key:first.key, attemptId:first.job.attemptId, owner:'A'}, home.projectId), false, '舊的一次不能再送');
  assert.equal(await a.store.dispatchJob({key:again.key, attemptId:again.job.attemptId, owner:'A'}, home.projectId), true);
});

test('a press made on an older revision neither follows nor reads back over the newer home', async () => {
  const w = world(), home = await seed(w), a = tab(w, 'A'), b = tab(w, 'B');
  const x = await a.store.claimJob(request(home, 'draft', 'x', 'A', {rev:home.rev, patch:draft => ({...draft, composeRequested:true})}));
  assert.equal(x.status, 'own');
  // B still shows the home as it was before A's press: its press of the same input waits for the newer home first.
  assert.equal((await b.store.claimJob(request(home, 'draft', 'x', 'B', {rev:home.rev}))).status, 'stale');
  assert.equal((await b.store.claimJob(request(home, 'draft', 'x', 'B', {rev:x.rev}))).status, 'follow');
  await a.store.dispatchJob({key:x.key, attemptId:x.job.attemptId, owner:'A'}, home.projectId);
  const settled = await a.store.settleJob({key:x.key, attemptId:x.job.attemptId, outcome:{ok:true, result:{notes:['X']}}, merge:draftResult}, home.projectId);
  // C pressed Y meanwhile; a stale press of X cannot move the home back to X.
  const c = tab(w, 'C');
  const y = await c.store.claimJob(request(home, 'draft', 'y', 'C', {rev:settled.rev, patch:draft => ({...draft, answers:{secondRoom:'書房'}})}));
  assert.equal(y.status, 'own');
  assert.equal((await b.store.claimJob(request(home, 'draft', 'x', 'B', {rev:settled.rev, merge:draftResult}))).status, 'stale');
  const read = await b.store.readJobs({...home, stage:'draft'});
  assert.equal(read.pointer, y.key);
});

test('without Web Locks the reload of the page that pressed takes its press back; a copy does not', async () => {
  const w = world(), home = await seed(w);
  const make = name => createDraftStore({backend:w.backend, local:w.local, now:() => clock, liveTabs:null, onJob:() => {}, makeId:() => name + '-' + ++ids});
  const a = make('A'), copyTab = make('copy'), reload = make('reload');
  const intentId = await a.createIntent({...home, owner:'A'});
  assert.equal(await copyTab.adoptIntent({...home, intentId, owner:'copy', from:null}), 'copy');
  assert.equal(await reload.adoptIntent({...home, intentId, owner:'reload', from:'A'}), 'adopted');
});

test('#108 X → without X → X again: the finished X is read back with this press’s taste in the same transaction', async () => {
  const w = world(), home = await seed(w), a = tab(w, 'A'), b = tab(w, 'B');
  const withX = draft => ({...draft, stylePreferences:['偏暖 X'], composeRequested:true});
  const withoutX = draft => ({...draft, stylePreferences:[], composeRequested:true});
  const draw = async (digest, patch, rev) => {
    const claim = await a.store.claimJob(request(home, 'draft', digest, 'A', {rev, patch, carry:true, merge:draftResult}));
    if (claim.status !== 'own') return claim;
    await a.store.dispatchJob({key:claim.key, attemptId:claim.job.attemptId, owner:'A'}, home.projectId);
    return {...claim, ...await a.store.settleJob({key:claim.key, attemptId:claim.job.attemptId, outcome:{ok:true, result:{notes:['畫 ' + digest]}}, merge:draftResult}, home.projectId)};
  };
  const x = await draw('x', withX, home.rev);
  const plain = await draw('plain', withoutX, x.rev);
  assert.deepEqual((await a.store.read('demo-1')).draft.stylePreferences, []);
  // Another tab edits meanwhile: a press made on the older revision does not overwrite it (it reads the home again).
  const edited = await b.store.claimJob(request(home, 'draft', 'other', 'B', {rev:plain.rev, patch:draft => ({...draft, answers:{household:'兩人'}})}));
  assert.equal((await draw('x', withX, plain.rev)).status, 'stale');
  const again = await draw('x', withX, edited.rev);
  assert.deepEqual([again.status, again.merged, again.carried], ['done', true, true]);
  const project = await a.store.read('demo-1');
  assert.deepEqual(project.draft.stylePreferences, ['偏暖 X'], '這次確認的口味和取回的初稿一起存');
  assert.deepEqual(project.draft.firstDraft.notes, ['畫 x']);
  assert.equal(project.draft.answers.household, '兩人', '其他分頁較新的欄位留著');
  assert.equal(jobs(w).length, 3);
  assert.equal(jobs(w).filter(job => job.attempts > 1).length, 0, '取回不再送出');
});

test('#108 following the same request: the press is carried only when the home lacks its inputs, never by a stale press', async () => {
  const w = world(), home = await seed(w), a = tab(w, 'A'), b = tab(w, 'B');
  const patch = draft => ({...draft, stylePreferences:['偏暖'], composeRequested:true});
  const own = await a.store.claimJob(request(home, 'draft', 'x', 'A', {rev:home.rev, patch}));
  const same = await b.store.claimJob(request(home, 'draft', 'x', 'B', {rev:own.rev, patch:() => { throw new Error('no write'); }, carry:false}));
  assert.deepEqual([same.status, same.carried, same.rev], ['follow', undefined, own.rev], '輸入已在專案裡：不再寫');
  const carried = await b.store.claimJob(request(home, 'draft', 'x', 'B', {rev:own.rev, patch:draft => ({...draft, stylePreferences:['偏暖'], note:'B'}), carry:true}));
  assert.deepEqual([carried.status, carried.carried, carried.rev], ['follow', true, own.rev + 1]);
  assert.equal((await b.store.claimJob(request(home, 'draft', 'x', 'B', {rev:own.rev, patch, carry:true}))).status, 'stale');
  assert.equal(jobs(w).length, 1);
});

test('#108 a dispatch the store could not write says so (unavailable), unlike an attempt that is not this tab\'s to send', async () => {
  const w = world(), home = await seed(w), a = tab(w, 'A');
  const claim = await a.store.claimJob(request(home, 'draft', 'x', 'A'));
  w.backend.fail = true;
  assert.equal(await a.store.dispatchJob({key:claim.key, attemptId:claim.job.attemptId, owner:'A'}, home.projectId), 'unavailable');
  w.backend.fail = false;
  assert.equal(jobs(w)[0].state, 'reserved', '持久化狀態：尚未送出');
  assert.equal(await a.store.dispatchJob({key:claim.key, attemptId:'other', owner:'A'}, home.projectId), false);
  const retried = await a.store.claimJob(request(home, 'draft', 'x', 'A', {retryOf:claim.job.attemptId}));
  assert.equal(retried.status, 'own');
  assert.equal(await a.store.dispatchJob({key:retried.key, attemptId:retried.job.attemptId, owner:'A'}, home.projectId), true);
});

for (const before of ['claim', 'dispatch']) {
  test('an offline confirmation cannot send after another tab saves before ' + before, async () => {
    const w = world(), home = await seed(w), a = tab(w, 'A'), b = tab(w, 'B');
    const confirmation = request(home, 'confirmed', 'original-style', 'A', {rev:home.rev, checkRevision:true});
    const earlier = before === 'dispatch' ? await a.store.claimJob(confirmation) : null;
    if (earlier) assert.equal(earlier.status, 'own');
    const project = await b.store.read(home.projectId);
    b.store.submit({opId:'change-look', tab:'B', at:clock, projectId:home.projectId,
      gen:home.gen, baseRev:project.rev, name:project.name, page:'styles',
      draft:{...project.draft, stylePreferences:['較新的風格']}});
    await b.store.idle();

    const latest = await a.store.read(home.projectId);
    assert.equal(latest.rev, home.rev + 1);
    if (earlier) {
      const status = await a.store.dispatchJob({key:earlier.key, attemptId:earlier.job.attemptId, owner:'A'}, home.projectId);
      assert.equal(status, 'stale');
    } else {
      assert.equal((await a.store.claimJob(confirmation)).status, 'stale');
    }
    assert.equal(jobs(w).length, 0);
    assert.equal(meta(w).some(record => record.kind === 'current'), false);
    assert.deepEqual((await a.store.read(home.projectId)).draft.stylePreferences, ['較新的風格']);
  });
}
