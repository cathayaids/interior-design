// G3: the homeowner deletes one home from 「我的家」. Only that home goes, with what only it used, and no change still on
// its way from any tab (or a pending record) brings it back.
//   node --test prototype/fast-route/test/remove-project.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { createDraftStore, planReadKey, readSources, OPENED_PREFIX, PENDING_PREFIX, REMOVED_PREFIX, V1_KEY, V2_PREFIX } from '../lib/draft-store.js';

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

test('a waiting edit already routed to a surviving copy keeps its record and any referenced media', async () => {
  const {backend, local, a, b, gen} = await twoHomes();
  const original = await a.read('h1');
  const op = (opId, draft, parent = null) => ({
    opId, projectId:'h1', gen, parent, baseRev:original.rev, tab:'other-tab', at:clock, name:'新家', draft,
  });
  a.submit(op('advance-h1', {...original.draft, idea:'更新原案'}));
  await a.idle();
  b.submit(op('fork-h1', {idea:'衝突副本'}));
  await b.idle();
  const copyId = (await b.resultOf('fork-h1')).projectId;
  assert.notEqual(copyId, 'h1');

  const waiting = op('continue-copy', {idea:'在副本繼續', spaces:[photo('only-h1', 'a.jpg')]}, 'fork-h1');
  const key = PENDING_PREFIX + waiting.opId;
  local.setItem(key, JSON.stringify(waiting));
  assert.equal(await a.removeProject('h1'), 'done');
  assert.ok(local.getItem(key), 'the parent already sent this edit to the copy');
  assert.ok(backend.state.media.has('only-h1'), 'the pending copy still needs the file');
  await b.replay();
  assert.equal((await a.read(copyId)).draft.idea, '在副本繼續');
  assert.equal(local.getItem(key), null);
});

test('deleting a home keeps a waiting edit that has not yet resolved its parent', async () => {
  const {backend, local, a, b, gen} = await twoHomes();
  const waiting = {opId:'unresolved', projectId:'h1', gen, parent:'parent-still-in-flight', baseRev:1,
    tab:'other-tab', at:clock, name:'爸媽家', draft:{idea:'接續另一份作品', spaces:[photo('only-h1','a.jpg')]}};
  const key = PENDING_PREFIX + waiting.opId;
  local.setItem(key, JSON.stringify(waiting));
  assert.equal(await a.removeProject('h1'), 'done');
  assert.ok(local.getItem(key));
  assert.ok(backend.state.media.has('only-h1'));
  b.submit({...waiting, opId:waiting.parent, projectId:'h2', gen:'make-h2', parent:null, draft:{idea:'已分流'}});
  await b.idle();
  await b.replay();
  assert.equal((await a.read('h2')).draft.idea, '接續另一份作品');
});

test('deletion removes just the selected legacy snapshot and refuses later old-tab writes', async () => {
  const {backend, local, a, b} = await twoHomes();
  const h1 = {id:'h1', name:'新家', draft:{idea:'舊頁內容'}};
  const h2 = {id:'h2', name:'爸媽家', draft:{idea:'另一案'}};
  const v1 = {count:2, projects:[h1,h2]};
  local.setItem(V1_KEY, JSON.stringify(v1));
  local.setItem(V2_PREFIX + 'h1', JSON.stringify(h1));
  local.setItem(V2_PREFIX + 'h2', JSON.stringify(h2));
  local.setItem(OPENED_PREFIX + 'h1', '1000');
  local.setItem(OPENED_PREFIX + 'h2', '1000');

  assert.equal(await a.removeProject('h1'), 'done');
  assert.deepEqual(JSON.parse(local.getItem(V1_KEY)), {...v1, projects:[h2]});
  assert.equal(local.getItem(V2_PREFIX + 'h1'), null);
  assert.equal(local.getItem(OPENED_PREFIX + 'h1'), null);
  assert.equal(local.getItem(V2_PREFIX + 'h2'), JSON.stringify(h2));
  assert.equal(local.getItem(OPENED_PREFIX + 'h2'), '1000');

  const late = {...h1, draft:{idea:'另一台舊分頁又存了一次'}};
  local.setItem(V1_KEY, JSON.stringify({...v1, projects:[late,h2]}));
  local.setItem(V2_PREFIX + 'h1', JSON.stringify(late));
  const carried = readSources(local).filter(source => source.id === 'h1');
  assert.equal(carried.length, 2);
  for (const {result} of await b.importSources(carried)) assert.equal(result.removed, true);
  assert.deepEqual([...backend.state.projects.keys()], ['h2']);

  const backup = {...late, kind:'file', explicit:true};
  const [{result}] = await a.importSources([backup]);
  assert.ok(result.projectId);
  assert.notEqual(result.projectId, 'h1', 'restoring a backup does not clear the old id’s removal record');
  assert.equal((await b.read(result.projectId)).draft.idea, late.draft.idea);
  const [again] = await a.importSources([backup]);
  assert.equal(again.result.projectId, result.projectId);
  assert.equal(again.result.repeated, true);
  assert.equal(await a.read('h1'), null);
  assert.ok(backend.state.meta.has(REMOVED_PREFIX + 'h1'));
});

test('a photo sent after its home is deleted is refused before its bytes are stored', async () => {
  const {backend, a, b, gen} = await twoHomes();
  const mediaId = 'late-bytes';
  assert.equal(await a.removeProject('h1'), 'done');
  b.submit({opId:'late-photo', projectId:'h1', gen, baseRev:1, at:clock, tab:'other-tab',
    draft:{spaces:[photo(mediaId,'late.jpg')]}}, {media:[{id:mediaId, at:clock, mime:'image/jpeg', blob:new Blob([new Uint8Array([1,2,3,4])])}]});
  await b.idle();
  assert.equal(backend.state.ops.get('late-photo').removed, true);
  assert.equal(backend.state.media.has(mediaId), false);
});

test('deletion and concurrent cover, plan, and photo identity writes leave no metadata for the deleted home', async () => {
  const {backend, a, b, gen} = await twoHomes();
  const remove = a.removeProject('h1');
  const writes = () => Promise.all([
    b.saveHomeCover({projectId:'h1', gen, openedAt:clock, picture:'data:image/jpeg;base64,eA=='}),
    b.beginPlanRead({projectId:'h1', gen, token:'late-plan', file:new Blob(['plan'], {type:'image/jpeg'})}),
    b.photoRenderIdentity('h1', () => ({secret:'late', importId:'late'}), gen),
  ]);
  const [status] = await Promise.all([remove, writes()]);
  assert.equal(status, 'done');
  assert.deepEqual(await writes(), [false,false,null]);
  assert.deepEqual([...backend.state.meta.keys()].filter(key => key.includes('h1')), [REMOVED_PREFIX + 'h1']);
  assert.equal(backend.state.media.has('late-plan'), false);
  assert.equal(backend.state.media.has('pick-h1'), false);
  assert.equal(backend.state.media.has('shared'), true);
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
