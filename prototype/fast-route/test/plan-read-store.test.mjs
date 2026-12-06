// #120 ①: a plan reading is committed only while its pick is the project's latest, in one transaction with the rooms,
// the plan and its file, on top of the stored design (looks picked meanwhile stay).
//   node --test prototype/fast-route/test/plan-read-store.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { createDraftStore, planReadKey } from '../lib/draft-store.js';

const KEY = {projects:'id', ops:'opId', imports:'key', meta:'key', media:'id'};
const copy = value => value === undefined ? undefined : structuredClone(value);
function memoryBackend() {
  let state = {projects:new Map(), ops:new Map(), imports:new Map(), meta:new Map(), media:new Map()};
  let last = Promise.resolve();
  return {
    get state() { return state; },
    tx(mode, fn) {
      const run = async () => {
        const work = Object.fromEntries(Object.entries(state).map(([name, map]) => [name, new Map([...map].map(([k, v]) => [k, copy(v)]))]));
        const out = await fn({
          get: async (store, key) => copy(work[store].get(key)),
          put: async (store, value) => { work[store].set(value[KEY[store]], copy(value)); },
          all: async store => [...work[store].values()].map(copy),
          keys: async store => [...work[store].keys()],
          delete: async (store, key) => { work[store].delete(key); },
        });
        if (mode === 'readwrite') state = work;
        return out;
      };
      const result = last.then(run);
      last = result.catch(() => {});
      return result;
    },
  };
}
function memoryStorage() {
  const map = new Map();
  return {get length() { return map.size; }, key:i => [...map.keys()][i] ?? null, getItem:key => map.get(key) ?? null,
    setItem:(key, value) => map.set(key, String(value)), removeItem:key => map.delete(key)};
}

let clock = 1000;
async function home() {
  const backend = memoryBackend(), local = memoryStorage();
  const store = (name) => createDraftStore({backend, local, now:() => clock, isTabAlive:async () => false, orphanAfterMs:10});
  const a = store('a');
  a.submit({opId:'seed', tab:'a', at:clock, projectId:'p1', parent:null, baseRev:0, name:'家', number:1, page:'pick',
    draft:{quickDesign:true, designStyles:[{index:0, weight:100}], spaces:[{id:'old', name:'客廳', source:'plan'}]}});
  await a.idle();
  const gen = backend.state.projects.get('p1').gen;
  return {backend, local, store, a, b:store('b'), gen};
}
const file = name => new File([new Uint8Array([1, 2, 3])], name, {type:'image/png'});
/** The rooms of a read file on the stored design, as the page does it; the plan's file is kept for a whole home. */
const applyRooms = (names, token) => project => ({draft:{...project.draft,
  spaces:names.map(name => ({id:'r-' + name, name, source:'plan'})), ...(names.length > 1 ? {wholePlan:{name:'plan', mediaId:token}} : {wholePlan:undefined})}});

test('switching source or opening a local layout requires the same version and no pending plan', async () => {
  const {a, b, gen} = await home();
  const at = {projectId:'p1', gen, rev:1};
  const finish = project => ({...project.draft, manualLayout:'ready'});
  assert.equal(await b.beginPlanRead({projectId:'p1', gen, token:'new-plan', tab:'b', file:file('new.png')}), true);
  assert.deepEqual(await a.updateQuickDesign(at, finish), {status:'plan-reading'});
  assert.equal((await a.read('p1')).draft.manualLayout, undefined);
  assert.equal((await b.commitPlanRead({...at, token:'new-plan'}, applyRooms(['書房']))).status, 'done');
  assert.deepEqual(await a.updateQuickDesign(at, finish), {status:'stale'});
  assert.equal((await a.read('p1')).draft.spaces[0].name, '書房');
  const fresh = await a.updateQuickDesign({...at, rev:2}, finish);
  assert.equal(fresh.status, 'done');
  assert.equal(fresh.record.draft.manualLayout, 'ready');
});

test('another tab reading a newer plan blocks the old confirmed request before claim and dispatch', async () => {
  const {a, b, gen} = await home();
  const request = {projectId:'p1', gen, stage:'confirmed', digest:'older-plan', owner:'a'};
  const older = await a.claimJob(request);
  assert.equal(older.status, 'own');
  assert.equal(await b.beginPlanRead({projectId:'p1', gen, token:'tokenB', tab:'b', file:file('new.png')}), true);
  assert.equal((await a.claimJob(request)).status, 'plan-reading');
  assert.equal(await a.dispatchJob({key:older.key, attemptId:older.job.attemptId, owner:'a'}, 'p1'), 'plan-reading');
  await b.commitPlanRead({projectId:'p1', gen, token:'tokenB'}, applyRooms(['書房','衛浴'], 'tokenB'));
  const next = await a.claimJob({...request, digest:'newer-plan'});
  assert.equal(next.status, 'own');
  assert.equal(await a.dispatchJob({key:next.key, attemptId:next.job.attemptId, owner:'a'}, 'p1'), true);
});

test('a confirmed response waits while a new plan is being read in another tab', async () => {
  const {a, b, gen} = await home();
  const older = await a.claimJob({projectId:'p1', gen, stage:'confirmed', digest:'older-plan', owner:'a'});
  assert.equal(await a.dispatchJob({key:older.key, attemptId:older.job.attemptId, owner:'a'}, 'p1'), true);
  await b.beginPlanRead({projectId:'p1', gen, token:'tokenB', tab:'b', file:file('new.png')});
  const out = await a.settleJob({key:older.key, attemptId:older.job.attemptId, outcome:{ok:true,result:{}},
    merge:project => ({...project.draft, generated:'older-plan'})}, 'p1');
  assert.equal(out.merged,false);
  assert.equal((await b.read('p1')).draft.generated,undefined);
});

test('the answer of an earlier pick never replaces a later pick, even from another tab', async () => {
  const {backend, a, b, gen} = await home();
  assert.equal(await a.beginPlanRead({projectId:'p1', gen, token:'tokenA', tab:'a', file:file('A-slow.png')}), true);
  assert.equal(await b.beginPlanRead({projectId:'p1', gen, token:'tokenB', tab:'b', file:file('B-latest.png')}), true);
  assert.equal(backend.state.media.has('tokenA'), false, 'the earlier pick\'s file goes once it is replaced');
  const late = await b.commitPlanRead({projectId:'p1', gen, token:'tokenB'}, applyRooms(['客廳', '廚房', '衛浴', '主臥', '次臥'], 'tokenB'));
  assert.equal(late.status, 'done');
  assert.equal(late.record.rev, 2);
  const stale = await a.commitPlanRead({projectId:'p1', gen, token:'tokenA'}, applyRooms(['客廳', '書房', '廚房'], 'tokenA'));
  assert.equal(stale.status, 'stale');
  const stored = backend.state.projects.get('p1');
  assert.equal(stored.rev, 2);
  assert.deepEqual(stored.draft.spaces.map(room => room.name), ['客廳', '廚房', '衛浴', '主臥', '次臥']);
  assert.equal(stored.draft.wholePlan.mediaId, 'tokenB');
  assert.equal(backend.state.media.has('tokenB'), true, 'the whole-home plan keeps its file');
  assert.equal(backend.state.meta.has(planReadKey('p1')), false);
});

test('the reading lands on the stored design, so looks picked meanwhile in any tab stay', async () => {
  const {backend, a, b, gen} = await home();
  await a.beginPlanRead({projectId:'p1', gen, token:'tokenA', tab:'a', file:file('A.png')});
  b.submit({opId:'pick-looks', tab:'b', at:clock, projectId:'p1', gen, parent:null, baseRev:1, name:'家', number:1, page:'pick',
    draft:{...backend.state.projects.get('p1').draft, designStyles:[{index:3, weight:70}, {index:1, weight:30}]}});
  await b.idle();
  const out = await a.commitPlanRead({projectId:'p1', gen, token:'tokenA'}, applyRooms(['客廳', '主臥'], 'tokenA'));
  assert.equal(out.status, 'done');
  assert.deepEqual(out.record.draft.designStyles, [{index:3, weight:70}, {index:1, weight:30}]);
  assert.deepEqual(out.record.draft.spaces.map(room => room.name), ['客廳', '主臥']);
  assert.equal(out.record.rev, 3);
});

test('this tab\'s own change made before the answer is committed first; one made after waits for it', async () => {
  const {backend, a, gen} = await home();
  await a.beginPlanRead({projectId:'p1', gen, token:'tokenA', tab:'a', file:file('A.png')});
  a.submit({opId:'before', tab:'a', at:clock, projectId:'p1', gen, parent:'seed', baseRev:1, name:'家', number:1, page:'pick',
    draft:{...backend.state.projects.get('p1').draft, designStyles:[{index:5, weight:100}]}});
  const out = await a.commitPlanRead({projectId:'p1', gen, token:'tokenA'}, applyRooms(['書房'], 'tokenA'));
  assert.equal(out.status, 'done');
  assert.deepEqual(out.record.draft.designStyles, [{index:5, weight:100}]);
  assert.equal(backend.state.media.has('tokenA'), false, 'a one-room plan keeps only its name (unchanged behaviour)');
  assert.equal(backend.state.projects.size, 1, 'no conflict copy');
});

test('after a reload the waiting pick can be read again from its stored file, or given up', async () => {
  const {backend, store, a, gen} = await home();
  await a.beginPlanRead({projectId:'p1', gen, token:'tokenA', tab:'a', file:file('A-slow.png')});
  const reopened = store('after-reload');
  const waiting = await reopened.readPlanRead('p1');
  assert.equal(waiting.token, 'tokenA');
  assert.equal(waiting.name, 'A-slow.png');
  const media = await reopened.readPlanReadFile('p1', 'tokenA');
  assert.equal(media.size, 3);
  assert.equal(await reopened.readPlanReadFile('p1', 'other'), undefined);
  clock += 60_000;
  await reopened.expire();
  assert.equal(backend.state.media.has('tokenA'), true, 'the waiting file is not an orphan');
  assert.equal(await reopened.clearPlanRead('p1', 'other'), false);
  assert.equal(await reopened.clearPlanRead('p1', 'tokenA'), true);
  assert.equal(await reopened.readPlanRead('p1'), null);
  assert.equal(backend.state.media.has('tokenA'), false);
  assert.equal(backend.state.projects.get('p1').rev, 1, 'the earlier reading stays as it was');
});

test('a pick for a project made anew under the same id is refused', async () => {
  const {a} = await home();
  assert.equal(await a.beginPlanRead({projectId:'p1', gen:'another-generation', token:'tokenA', file:file('A.png')}), false);
  assert.equal(await a.beginPlanRead({projectId:'missing', gen:'x', token:'tokenA', file:file('A.png')}), false);
});

test('a retry can replace only the exact pending pick, even when another tab has already saved its replacement', async () => {
  const {backend, a, b, gen} = await home();
  const pick = (store, token, retryToken) => store.beginPlanRead({projectId:'p1', gen, token, retryToken, file:file(token + '.png')});
  assert.equal(await pick(a, 'first'), true);
  assert.equal(await pick(a, 'currentRetry', 'first'), true);
  assert.equal(await pick(b, 'replacement'), true);
  assert.equal(await pick(a, 'staleRetry', 'currentRetry'), false);
  assert.equal((await b.readPlanRead('p1')).token, 'replacement');
  const committed = await b.commitPlanRead({projectId:'p1', gen, token:'replacement'},
    applyRooms(['客廳', '主臥'], 'replacement'));
  assert.equal(committed.status, 'done');
  assert.equal(await pick(a, 'lateRetry', 'currentRetry'), false);
  assert.equal(backend.state.media.has('staleRetry'), false);
  assert.equal(backend.state.media.has('lateRetry'), false);
  assert.deepEqual((await a.read('p1')).draft.spaces.map(room => room.name), ['客廳', '主臥']);
});
