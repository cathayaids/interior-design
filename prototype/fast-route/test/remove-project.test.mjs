// G3: the homeowner deletes one home from 「我的家」. Only that home goes, with what only it used, and no change still on
// its way from any tab (or a pending record) brings it back.
//   node --test prototype/fast-route/test/remove-project.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { createDraftStore, planReadKey, PENDING_PREFIX, REMOVED_PREFIX } from '../lib/draft-store.js';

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
    setItem:(key, value) => map.set(key, String(value)), removeItem:key => map.delete(key), map};
}

const clock = 1000;
const photo = (id, name) => ({id, name:'客廳', photos:[{mediaId:id, name}]});
async function twoHomes({claimed = false} = {}) {
  const backend = memoryBackend(), local = memoryStorage();
  const store = () => createDraftStore({backend, local, now:() => clock, isTabAlive:async () => false, orphanAfterMs:10});
  const a = store();
  for (const media of ['shared', 'only-h1']) backend.state.media.set(media, {id:media, at:clock, mime:'image/jpeg', blob:new Blob([new Uint8Array([1])])});
  a.submit({opId:'make-h1', tab:'a', at:clock, projectId:'h1', parent:null, baseRev:0, name:'新家', number:1, page:'result',
    draft:{spaces:[photo('only-h1', 'a.jpg'), {...photo('shared', 'b.jpg'), id:'r2', name:'主臥'}]}});
  a.submit({opId:'make-h2', tab:'a', at:clock, projectId:'h2', parent:null, baseRev:0, name:'爸媽家', number:2, page:'result',
    draft:{spaces:[photo('shared', 'b.jpg')]}});
  await a.idle();
  const h1 = backend.state.projects.get('h1');
  if (claimed) backend.state.projects.set('h1', {...h1, claimed:true});
  backend.state.meta.set('photo-render|h1|' + h1.gen, {key:'photo-render|h1|' + h1.gen, secret:'s'});
  backend.state.meta.set(['job', 'h1', h1.gen, 'compose', 1, 'd'].join('|'), {key:['job', 'h1', h1.gen, 'compose', 1, 'd'].join('|'), projectId:'h1', gen:h1.gen});
  backend.state.meta.set(planReadKey('h1'), {key:planReadKey('h1'), projectId:'h1', gen:h1.gen, token:'pick-h1'});
  backend.state.media.set('pick-h1', {id:'pick-h1', at:clock});
  return {backend, local, store, a, b:store(), gen:h1.gen};
}

test('deleting one home removes it and what only it used; the other home and shared files stay', async () => {
  const {backend, a} = await twoHomes();
  const h1 = backend.state.projects.get('h1');
  backend.state.projects.set('h1', {...h1, modelStills:[{id:'still-only-h1'}]});
  backend.state.media.set('still-only-h1', {id:'still-only-h1', at:clock});
  backend.state.meta.set('home-cover|h1', {key:'home-cover|h1', gen:h1.gen});
  assert.equal(await a.removeProject('h1'), 'done');
  const {projects, meta, media} = backend.state;
  assert.deepEqual([...projects.keys()], ['h2']);
  assert.equal(media.has('only-h1'), false);
  assert.equal(media.has('still-only-h1'), false);
  assert.equal(meta.has('home-cover|h1'), false);
  assert.equal(media.has('pick-h1'), false, 'the waiting plan pick goes with its home');
  assert.equal(media.has('shared'), true, 'a file another home uses stays');
  assert.deepEqual([...meta.keys()].filter(key => key.includes('h1')), [REMOVED_PREFIX + 'h1'],
    'photo-render identity, design jobs and the plan pick are gone; only the removal record stays');
  assert.equal(projects.get('h2').name, '爸媽家');
});

test('a change still on its way from another tab never brings the home back', async () => {
  const {backend, b, gen} = await twoHomes();
  const tabA = createDraftStore({backend, local:memoryStorage(), now:() => clock});
  assert.equal(await tabA.removeProject('h1'), 'done');
  // Tab b still shows 新家 and saves one more change on the version it has.
  b.submit({opId:'late', tab:'b', at:clock + 5, projectId:'h1', gen, parent:null, baseRev:1, name:'新家', number:1, page:'result',
    draft:{spaces:[{id:'x', name:'客廳'}]}});
  await b.idle();
  assert.equal(backend.state.projects.has('h1'), false);
  assert.equal([...backend.state.projects.keys()].some(id => id.startsWith('h1')), false, 'no conflict copy either');
  assert.deepEqual(backend.state.ops.get('late'), {opId:'late', projectId:'h1', rev:0, gen:null, removed:true});
  assert.equal(await b.resultOf('late'), null);
});

test('a pending record of the home (a closed or reloaded tab) is dropped and cannot be replayed into it', async () => {
  const {backend, local, store, a, gen} = await twoHomes();
  const waiting = {opId:'waiting', tab:'gone-tab', at:clock, projectId:'h1', gen, parent:'make-h1', baseRev:1, name:'新家', number:1, page:'result',
    draft:{spaces:[{id:'y', name:'客廳'}]}};
  local.setItem(PENDING_PREFIX + 'waiting', JSON.stringify(waiting));
  assert.equal(await a.removeProject('h1'), 'done');
  assert.equal(local.getItem(PENDING_PREFIX + 'waiting'), null);
  // Written again by a tab that had not heard yet: replay refuses it as well.
  local.setItem(PENDING_PREFIX + 'waiting', JSON.stringify(waiting));
  const replayed = await store().replay();
  assert.equal(replayed[0].result.removed, true);
  assert.equal(backend.state.projects.has('h1'), false);
  assert.equal(local.getItem(PENDING_PREFIX + 'waiting'), null);
});

test('this tab\'s own change made just before the press is committed first, then removed with the home', async () => {
  const {backend, a, gen} = await twoHomes();
  a.submit({opId:'just-before', tab:'a', at:clock + 1, projectId:'h1', gen, parent:'make-h1', baseRev:1, name:'新家', number:1, page:'result',
    draft:{spaces:[{id:'z', name:'客廳'}]}});
  assert.equal(await a.removeProject('h1'), 'done');
  assert.equal(backend.state.projects.has('h1'), false);
  assert.equal(a.isOpen('just-before'), false);
  assert.deepEqual(a.unsaved(), []);
});

test('a home kept after a sign-in (claimed) is deleted the same way: it lives on this device only', async () => {
  const {backend, a} = await twoHomes({claimed:true});
  assert.equal(await a.removeProject('h1'), 'done');
  assert.equal(backend.state.projects.has('h1'), false);
});

test('a home that was never stored is refused afterwards too; a store that fails says so', async () => {
  const {backend, a} = await twoHomes();
  assert.equal(await a.removeProject('only-in-memory'), 'gone');
  a.submit({opId:'first-save', tab:'a', at:clock, projectId:'only-in-memory', parent:null, baseRev:0, name:'草稿', number:3, draft:{}});
  await a.idle();
  assert.equal(backend.state.projects.has('only-in-memory'), false);
  const broken = createDraftStore({backend:{tx:async () => { throw new Error('closed'); }}, local:memoryStorage(), now:() => clock});
  assert.equal(await broken.removeProject('h2'), null);
});
