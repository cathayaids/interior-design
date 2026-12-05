// Draft storage (ARCHITECTURE.md §4): the rerunnable cases for writers, replay, older sources and full storage.
// The backend below behaves like IndexedDB for these purposes: read-write transactions run one after another, a
// transaction applies all of its writes or none, and a test can pause or break it at a named point.
//   node --test prototype/fast-route/test/draft-store.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { createDraftStore, readSources, sourcesOfV1, PENDING_PREFIX, V1_KEY, V2_PREFIX, CONFLICT_SUFFIX, KEEP_MS, sourceCopyId, waitingSourceId, importKeyOf, remapMediaRefs } from '../lib/draft-store.js';

const KEY = { projects: 'id', ops: 'opId', imports: 'key', meta: 'key', media:'id' };
const copy = (value) => (value === undefined ? undefined : structuredClone(value));
function memoryBackend() {
  let state = { projects: new Map(), ops: new Map(), imports: new Map(), meta: new Map(), media:new Map() };
  let last = Promise.resolve();
  const backend = {
    fail: false, gate: null, committed: 0,
    get state() { return state; },
    projects: () => [...state.projects.values()].sort((a, b) => a.id.localeCompare(b.id)),
    tx(mode, fn) {
      const run = async () => {
        if (backend.fail) throw new Error('unavailable');
        const work = Object.fromEntries(Object.entries(state).map(([name, map]) => [name, new Map([...map].map(([k, v]) => [k, copy(v)]))]));
        const out = await fn({
          get: async (store, key) => copy(work[store].get(key)),
          put: async (store, value) => {
            if (backend.rejectBlobs && store === 'media' && value.blob) throw new DOMException('Could not store Blob', 'UnknownError');
            if (store === 'media' && backend.mediaQuotaFor?.has(value.id)) throw new DOMException('Media quota', 'QuotaExceededError');
            work[store].set(value[KEY[store]], copy(value));
          },
          all: async (store) => [...work[store].values()].map(copy),
          keys: async (store) => [...work[store].keys()],
          delete: async (store, key) => { work[store].delete(key); },
        });
        if (mode === 'readwrite') {
          await backend.gate?.('before-commit', out);      // throwing here aborts: nothing is written
          state = work; backend.committed++;
          await backend.gate?.('after-commit', out);       // throwing here: written, but the caller never hears of it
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
  const storage = {
    full: false,
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (key) => map.get(key) ?? null,
    setItem(key, value) { if (storage.full || storage.refuse?.(key, value)) throw new Error('QuotaExceededError'); map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
    keys: () => [...map.keys()],
  };
  return storage;
}
function deferred() { let release; const wait = new Promise((resolve) => { release = resolve; }); return { wait, release }; }
let counter = 0;
const world = () => ({ backend: memoryBackend(), local: memoryStorage() });
const tab = ({ backend, local }, name, extra = {}) => {
  const committed = [];
  const store = createDraftStore({ backend, local, isTabAlive: async () => false, onCommitted: (op, result) => committed.push({ op, result }), ...extra });
  let last = null;
  return { store, committed, name,
    /** A design change of this tab: `draft` on top of what it read (`base`) or of its own previous change. */
    edit(projectId, draft, base = 0, title = '客廳') {
      const op = { opId: name + '-' + ++counter, tab: name, at: counter, projectId, parent: last, baseRev: base, name: title, number: 1, page: 'edit', draft };
      last = op.opId;
      return { op, stored: store.submit(op) };
    } };
};
const livingRoom = (extra = {}) => ({ idea: '客廳', edits: { removed: [], curatedItems: [] }, history: [], future: [], ...extra });
async function seed(w) {   // revision R of project demo-1, read by every tab of a test
  const first = tab(w, 'seed');
  first.edit('demo-1', livingRoom());
  await first.store.idle();
  assert.equal(w.backend.state.projects.get('demo-1').rev, 1);
  return 1;
}
const pendingKeys = (local) => local.keys().filter((key) => key.startsWith(PENDING_PREFIX));

test('a model still batch is stored atomically for one generation without editing the design', async () => {
  const w = world(), id = 'demo-1';
  let at = 1000;
  const producer = tab(w, 'producer', {now:() => at});
  producer.edit(id, livingRoom({unlocked:true, spaces:[{id:'living', name:'客廳'}]}));
  await producer.store.idle();
  const before = await producer.store.read(id);
  const {gen} = before;
  const make = id => ({id, roomId:'living', label:'客廳', angle:'A', light:'noon', blob:new Blob([id], {type:'image/jpeg'})});
  const first = make('still-a'), second = make('still-b');
  w.backend.mediaQuotaFor = new Set([second.id]);
  assert.equal(await producer.store.saveModelStills(id, gen, [first, second], () => true), false);
  assert.deepEqual(await producer.store.readModelStills(id, gen), []);
  assert.equal(await producer.store.readMedia(first.id), undefined);
  w.backend.mediaQuotaFor.clear();
  assert.equal(await producer.store.saveModelStills(id, gen, [first], () => false), false);
  assert.equal(await producer.store.saveModelStills(id, 'stale-project', [first], () => true), false);
  assert.equal(await producer.store.saveModelStills(id, gen, [{...first,roomId:'another-room'}], () => true), false);
  w.backend.rejectBlobs = true;
  assert.equal(await producer.store.saveModelStills(id, gen, [first, second], () => true), true);
  const saved = await producer.store.read(id);
  assert.deepEqual(saved.draft, before.draft);
  assert.equal(saved.rev, before.rev);
  assert.deepEqual((await producer.store.readModelStills(id, gen)).map(({id}) => id), [first.id, second.id]);
  assert.equal(await (await producer.store.readModelStill(id, gen, first.id)).text(), first.id);
  assert.equal(await producer.store.readModelStill(id, 'stale-project', first.id), null);
  assert.equal(await producer.store.readModelStill('somewhere-else', gen, first.id), null);
  at = before.activeAt + KEEP_MS - 1;
  assert.deepEqual(await producer.store.expire(), []);
  assert.ok(await producer.store.readModelStill(id, gen, first.id));
  at += 1;
  assert.deepEqual(await producer.store.expire(), [id]);
  assert.equal(await producer.store.readModelStill(id, gen, first.id), null);
  assert.equal(await producer.store.readMedia(first.id), undefined);
});

test('still markup is bounded and scoped to its original JPEG, generation and revision', async () => {
  const w = world(), clock = {now:() => 1000};
  const writer = tab(w, 'photographer',clock), peer = tab(w, 'peer',clock);
  const projectId = 'demo-1';
  writer.edit(projectId, livingRoom({unlocked:true, spaces:[{id:'living', name:'客廳'}]}));
  await writer.store.idle();
  const before = await writer.store.read(projectId);
  const make = (id, angle) => ({id, roomId:'living', label:'客廳', angle, light:'noon', blob:new Blob([id], {type:'image/jpeg'})});
  const first = make('still-three', 'A'), second = make('still-four', 'C');
  const {gen} = before;
  await writer.store.saveModelStills(projectId, gen, [first, second], () => true);
  const markup = {strokes:[[[110,205],[1420,240],[1100,865],[94,850]]], note:'  拿掉深色抱枕  '};
  const save = (data = markup, revision = 0) => writer.store.saveModelStillAnnotation(projectId,gen,first.id,data,revision);
  for (const invalid of [{...markup,note:'字'.repeat(281)}, {...markup,strokes:new Array(13).fill(markup.strokes[0])},
    {...markup,strokes:[Array(129).fill([0,0])]}, {...markup,strokes:[Array(3)]}, {...markup,strokes:[[[0,0],[0,0],[1537,0]]]}]) {
    assert.equal((await save(invalid)).status, 'unavailable');
  }
  assert.equal((await writer.store.saveModelStillAnnotation(projectId,'old-id',first.id,markup,0)).status,'missing');
  assert.equal((await writer.store.saveModelStillAnnotation('outside-home',gen,first.id,markup,0)).status,'missing');
  w.backend.gate = (phase,out) => {
    if (phase === 'before-commit' && out?.annotation) throw new DOMException('test volume full','QuotaExceededError');
  };
  assert.equal((await save()).status, 'unavailable');
  assert.equal((await writer.store.readModelStills(projectId,gen))[0].annotation, undefined);
  w.backend.gate = null;
  const [accepted, stale] = await Promise.all([save(), peer.store.saveModelStillAnnotation(projectId,gen,first.id,{...markup,note:'舊分頁'},0)]);
  assert.equal(accepted.status,'saved');
  assert.equal(stale.status,'changed');
  const [annotated, unchanged] = await peer.store.readModelStills(projectId,gen);
  assert.equal(annotated.id,first.id);
  assert.deepEqual(annotated.annotation,{...markup, note:'拿掉深色抱枕', revision:1});
  assert.equal(unchanged.id,second.id);
  assert.equal(unchanged.annotation,undefined);
  const after = await writer.store.read(projectId);
  assert.equal(after.modelStills[1].annotation,undefined);
  assert.equal(after.gen,gen);
  assert.equal(after.rev,before.rev);
  assert.deepEqual(after.draft,before.draft);
  assert.equal(await (await writer.store.readModelStill(projectId,gen,first.id)).text(),first.id);
  assert.equal(await (await writer.store.readModelStill(projectId,gen,second.id)).text(),second.id);
  assert.equal((await save({strokes:[],note:''},1)).status,'saved');
  assert.deepEqual((await writer.store.readModelStills(projectId,gen))[0].annotation,{strokes:[],note:'',revision:2});
  assert.equal(await writer.store.removeProject(projectId),'done');
  assert.equal((await save()).status,'missing');
  assert.equal(await writer.store.readMedia(first.id),undefined);
  assert.equal(await writer.store.readMedia(second.id),undefined);
});

test('two tabs keep the newer home cover when the older one finishes last', async () => {
  const w = world(), id = 'demo-1';
  await seed(w);
  const before = w.backend.state.projects.get(id), {gen} = before;
  const clock = {now:() => before.activeAt};
  const first = tab(w, 'first', clock).store, second = tab(w, 'second', clock).store;
  const daylight = {projectId:id, gen, openedAt:10, picture:'data:image/jpeg;base64,ZGF5'};
  const night = {...daylight, openedAt:20, picture:'data:image/jpeg;base64,bmlnaHQ='};
  const queued = deferred(), release = deferred();
  w.backend.gate = async (_, result) => {
    if (result !== true) return;
    queued.release();
    await release.wait;
  };
  const newWrite = second.saveHomeCover(night);
  assert.equal(await Promise.race([queued.wait.then(() => 'pending'), newWrite]), 'pending');
  const lateWrite = first.saveHomeCover(daylight);
  release.release();
  assert.deepEqual(await Promise.all([newWrite, lateWrite]), [true, false]);
  w.backend.gate = null;
  assert.equal(await first.saveHomeCover({...daylight, openedAt:30}, () => false), false);
  w.backend.gate = where => { if (where === 'before-commit') throw Error('QuotaExceededError'); };
  assert.equal(await first.saveHomeCover({...daylight, openedAt:30}), false);
  const observer = tab(w, 'observer', clock).store;
  assert.equal(await observer.readHomeCover(id, gen), night.picture);
  assert.deepEqual(await observer.read(id), before);
});

test('home covers read the old formats until saved and never outlive their project generation', async () => {
  const w = world(), id = 'demo-1';
  await seed(w);
  const before = w.backend.state.projects.get(id);
  delete before.gen;   // an early IndexedDB project may predate generation IDs
  let now = before.activeAt;
  const writer = tab(w, 'writer', {now:() => now}).store;
  const v1 = 'data:image/png;base64,b2xk', v2 = 'data:image/jpeg;base64,b2xkZXI=';
  w.local.setItem('interior-design.thumb.v1:' + id, v1);
  assert.equal(await writer.readHomeCover(id, null), v1);
  w.local.setItem('interior-design.thumb.v2:' + id, JSON.stringify({openedAt:1, picture:v2}));
  assert.equal(await writer.readHomeCover(id, null), v2);
  w.backend.fail = true;
  assert.equal(await writer.readHomeCover(id, null), null);
  w.backend.fail = false;
  const current = {projectId:id, gen:null, openedAt:2, picture:'data:image/jpeg;base64,bmV3'};
  assert.equal(await writer.saveHomeCover(current), true);
  assert.equal(await writer.readHomeCover(id, null), current.picture);
  now += KEEP_MS;
  assert.deepEqual(await writer.expire(), [id]);
  assert.equal(w.backend.state.meta.has('home-cover|' + id), false);
  const replacement = tab(w, 'next', {now:() => now});
  replacement.edit(id, livingRoom({idea:'New home'}));
  await replacement.store.idle();
  const next = await writer.read(id);
  assert.notEqual(next.gen, before.gen);
  assert.equal(await writer.saveHomeCover({...current, openedAt:3}), false);
  assert.equal(await writer.readHomeCover(id, next.gen), null);
  w.backend.fail = true;
  assert.equal(await writer.readHomeCover(id, next.gen), null);
});

test('room capture stores the frame atomically and a stale tab cannot append to it', async () => {
  const w = world();
  const first = tab(w, 'capture-first', {now:() => 1000});
  const second = tab(w, 'capture-second', {now:() => 1000});
  const room = {id:'study', name:'書房', photos:[]};
  first.edit('house-a', livingRoom({spaces:[room, {id:'bed', name:'臥室'}]}));
  await first.store.idle();
  const {gen} = await first.store.read('house-a');
  const scope = {projectId:'house-a', gen, roomId:'study'};
  const snapshot = {projectId:'house-a', roomId:'study', version:1, revision:1, phase:'capturing', frames:[]};
  assert.equal(await first.store.commitRoomCapture(scope, {snapshot, previousRevision:0}), true);
  const blob = new Blob(['sweep photo'], {type:'image/jpeg'});
  const attachment = {id:'capture-photo', shotId:'shot-a', name:'study.jpg', blob, mime:blob.type, size:blob.size, at:2};
  const update = {...snapshot, revision:2, frames:[{shotId:attachment.shotId}]};
  w.backend.mediaQuotaFor = new Set([attachment.id]);
  assert.equal(await first.store.commitRoomCapture(scope, {snapshot:update, previousRevision:1, attachment}), false);
  assert.deepEqual(await first.store.readRoomCapture(scope), snapshot);
  assert.equal(await first.store.readProjectMedia(attachment.id, scope), undefined);
  w.backend.mediaQuotaFor.clear();
  assert.equal(await first.store.commitRoomCapture(scope, {snapshot:update, previousRevision:1, attachment}), true);
  assert.equal(await second.store.commitRoomCapture(scope, {snapshot:update, previousRevision:1, attachment}), 'conflict');
  assert.equal(await second.store.commitRoomCapture({...scope, gen:'other'}, {snapshot:{...update, revision:3}, previousRevision:2}), 'conflict');
  const {draft} = await second.store.read(scope.projectId);
  assert.deepEqual(draft.spaces.map(space => space.name), ['書房','臥室']);
  assert.deepEqual(draft.spaces[0].photos, [], '巡拍原檔不能取代原本拿來分析的照片');
  assert.deepEqual(draft.spaces[0].capturePhotos, [{mediaId:attachment.id, name:attachment.name, captureShotId:attachment.shotId}]);
  assert.equal(remapMediaRefs(draft, new Map([[attachment.id,'restored-shot']])).spaces[0].capturePhotos[0].mediaId, 'restored-shot');
  assert.equal(await second.store.readRoomCapture({...scope, roomId:'bed'}), null);
  assert.deepEqual(await second.store.readRoomCapture(scope), update);
  assert.equal(await (await second.store.readProjectMedia(attachment.id, scope)).blob.text(), 'sweep photo');
});

async function seedSharedCapture() {
  const w = world();
  const album = tab(w, 'album-page', {now:() => 1000});
  const camera = tab(w, 'capture-page', {now:() => 2000});
  const projectId = 'shared-capture';
  const draft = livingRoom({spaces:[{id:'living', name:'客廳', w:3.2, photos:[]}, {id:'study', name:'書房', photos:[]}]});
  album.edit(projectId, draft);
  await album.store.idle();
  const {rev, gen} = await album.store.read(projectId);
  const capture = async (roomId, ids) => {
    const scope = {projectId, gen, roomId};
    const frames = [];
    for (const [i, id] of ids.entries()) {
      frames.push({shotId:id});
      const blob = new Blob(['sweep ' + id], {type:'image/jpeg'});
      const snapshot = {projectId, roomId, revision:i + 1, phase:'capturing', frames:[...frames]};
      const attachment = {id, shotId:id, name:id + '.jpg', mime:blob.type, blob, size:blob.size, at:2000};
      assert.equal(await camera.store.commitRoomCapture(scope, {snapshot, previousRevision:i, attachment}), true);
    }
  };
  const rowsForAlbum = ids => ids.map(id => ({
    id, name:id + '.jpg', mime:'image/jpeg', blob:new Blob(['album ' + id], {type:'image/jpeg'}), at:1000,
  }));
  const albumSave = (opId, ids) => album.store.submit({projectId, gen, baseRev:rev, opId, name:'客廳', at:3000,
    draft:{...draft, spaces:[{...draft.spaces[0], photos:ids.map(mediaId => ({mediaId}))}, draft.spaces[1]]}},
  {media:rowsForAlbum(ids)});
  return {w, album, camera, projectId, draft, rev, gen, capture, albumSave};
}

for (const capturedRoom of ['living', 'study']) {
  test('a pending album and a sweep of ' + capturedRoom + ' keep all originals in the same project', async () => {
    const {w, album, camera, projectId, gen, capture, albumSave} = await seedSharedCapture();
    const sweepIds = ['sweep-first', 'sweep-second', 'sweep-third'];
    const albumIds = ['album-first', 'album-second', 'album-third'];
    await capture(capturedRoom, sweepIds);
    albumSave('late-album', albumIds);
    await album.store.idle();

    assert.equal(w.backend.state.projects.size, 1);
    const committed = await camera.store.read(projectId);
    assert.equal(committed.draft.spaces[0].w, 3.2);
    assert.deepEqual(committed.draft.spaces[0].photos.map(photo => photo.mediaId), albumIds);
    const captured = committed.draft.spaces.find(room => room.id === capturedRoom);
    assert.deepEqual(captured.capturePhotos.map(photo => photo.mediaId), sweepIds);
    assert.deepEqual((await album.store.resultOf('late-album')).roomCaptures,
      [{roomId:captured.id, capture:captured.capture, capturePhotos:captured.capturePhotos}]);
    for (const id of [...sweepIds, ...albumIds]) {
      const {blob} = await album.store.readProjectMedia(id, {projectId, gen});
      const prefix = sweepIds.includes(id) ? 'sweep ' : 'album ';
      assert.equal(await blob.text(), prefix + id);
    }
  });
}

test('a stale deletion that would remove a new sweep leaves the original and a conflict copy', async () => {
  const {w, album, camera, projectId, draft, gen, rev, capture} = await seedSharedCapture();
  await capture('living', ['new-sweep']);
  album.store.submit({opId:'stale-delete', projectId, gen, baseRev:rev, name:'客廳', at:3000,
    draft:{...draft, spaces:[draft.spaces[1]]}});
  await album.store.idle();

  const result = await album.store.resultOf('stale-delete');
  assert.equal(result.conflict, true);
  assert.equal(w.backend.state.projects.size, 2);
  assert.deepEqual((await album.store.read(result.projectId)).draft.spaces.map(room => room.id), ['study']);
  assert.deepEqual((await camera.store.read(projectId)).draft.spaces[0].capturePhotos.map(photo => photo.mediaId), ['new-sweep']);
  assert.equal(await (await camera.store.readProjectMedia('new-sweep', {projectId, gen})).blob.text(), 'sweep new-sweep');
});

test('a deletion can remove an already seen sweep while carrying a new sweep of another room', async () => {
  const {w, album, camera, projectId, gen, capture} = await seedSharedCapture();
  await capture('study', ['known-sweep']);
  const seen = await album.store.read(projectId);
  await capture('living', ['other-sweep']);
  album.store.submit({opId:'delete-seen-room', projectId, gen, baseRev:seen.rev, name:'客廳', at:3000,
    draft:{...seen.draft, spaces:[seen.draft.spaces[0]]}});
  await album.store.idle();

  assert.equal(w.backend.state.projects.size, 1);
  const {draft} = await camera.store.read(projectId);
  assert.deepEqual(draft.spaces.map(room => room.id), ['living']);
  assert.deepEqual(draft.spaces[0].capturePhotos.map(photo => photo.mediaId), ['other-sweep']);
});

test('capture-only writes do not hide an intervening real design conflict', async () => {
  const {w, album, camera, projectId, gen, capture, albumSave} = await seedSharedCapture();
  await capture('living', ['kept-sweep']);
  const seen = await camera.store.read(projectId);
  const living = {...seen.draft.spaces[0], w:4.1};
  camera.store.submit({opId:'change-length', projectId, gen, baseRev:seen.rev, name:'客廳', at:3000,
    draft:{...seen.draft, spaces:[living, seen.draft.spaces[1]]}});
  await camera.store.idle();
  albumSave('late-conflict-album', ['conflicting-album']);
  await album.store.idle();

  assert.equal(w.backend.state.projects.size, 2);
  const result = await album.store.resultOf('late-conflict-album');
  const originalRoom = (await camera.store.read(projectId)).draft.spaces[0];
  const copyRoom = (await camera.store.read(result.projectId)).draft.spaces[0];
  assert.equal(originalRoom.w, 4.1);
  assert.deepEqual(originalRoom.capturePhotos.map(photo => photo.mediaId), ['kept-sweep']);
  assert.equal(copyRoom.w, 3.2);
  assert.deepEqual(copyRoom.photos.map(photo => photo.mediaId), ['conflicting-album']);
});

test('an album retry gets the carried sweep receipt even after a lost commit acknowledgement', async () => {
  const {w, album, projectId, capture, albumSave} = await seedSharedCapture();
  await capture('living', ['sweep-receipt']);
  w.backend.gate = (event, result) => {
    if (event === 'after-commit' && result?.projectId === projectId) throw new Error('acknowledgement lost');
  };
  albumSave('album-receipt', ['album-photo']);
  await album.store.idle();
  assert.equal(album.store.unsaved().length, 1);
  w.backend.gate = null;
  await album.store.retry();

  assert.equal(w.backend.state.projects.size, 1);
  const result = album.committed.at(-1).result;
  assert.equal(result.repeated, true);
  assert.equal(result.roomCaptures[0].capturePhotos[0].mediaId, 'sweep-receipt');
  assert.equal((await album.store.read(projectId)).draft.spaces[0].photos[0].mediaId, 'album-photo');
});

test('rescue backup takes current sweep originals without replacing the tab’s unsaved measurements', async () => {
  const {w, album, projectId, gen, rev, capture, albumSave} = await seedSharedCapture();
  await capture('living', ['rescue-sweep']);
  albumSave('rescue-album', ['rescue-album-photo']);
  await album.store.idle();
  const record = await album.store.read(projectId);
  const {capture:ignoredCapture, capturePhotos:ignoredPhotos, ...withoutCapture} = record.draft.spaces[0];
  const dirty = {...record.draft, spaces:[{...withoutCapture, w:4.7}, record.draft.spaces[1]]};
  w.backend.gate = event => { if (event === 'before-commit') throw new Error('quota'); };
  album.store.submit({opId:'unsaved-dimensions', projectId, gen, baseRev:record.rev, name:'客廳', at:3000, draft:dirty});
  await album.store.idle();
  const {draft, media, missingMedia} = await album.store.backupMedia(dirty, {projectId, gen, rev});
  assert.equal(draft.spaces[0].w, 4.7);
  assert.deepEqual(draft.spaces[0].capturePhotos.map(photo => photo.mediaId), ['rescue-sweep']);
  assert.deepEqual(draft.spaces[0].photos.map(photo => photo.mediaId), ['rescue-album-photo']);
  assert.deepEqual(media.map(({id, data}) => [id, atob(data)]),
    [['rescue-album-photo', 'album rescue-album-photo'], ['rescue-sweep', 'sweep rescue-sweep']]);
  assert.deepEqual(missingMedia, []);
});

/* ---------- 1. two writers of the same project ---------- */
test('two tabs saving the same design with different timestamps keep one home', async () => {
  const w = world(), base = await seed(w);
  const first = tab(w, 'first'), second = tab(w, 'second');
  first.edit('demo-1', livingRoom({note:'採用暫估尺寸', editedAt:100}), base);
  second.edit('demo-1', livingRoom({note:'採用暫估尺寸', editedAt:200}), base);
  await Promise.all([first.store.idle(), second.store.idle()]);

  const saved = await first.store.readAll();
  assert.equal(saved.length, 1);
  assert.equal(saved[0].id, 'demo-1');
  assert.equal(saved[0].rev, base + 1);
  assert.equal(second.committed[0].result.projectId, 'demo-1');
});

for (const order of ['A first', 'B first']) {
  test(`two writers from the same version keep both designs (${order})`, async () => {
    const w = world(), R = await seed(w);
    const A = tab(w, 'A'), B = tab(w, 'B');
    const noTable = livingRoom({ edits: { removed: ['table'], curatedItems: [] } });
    const newSofa = livingRoom({ edits: { removed: [], curatedItems: [{ slotId: 'sofa', productId: 'mock-sofa-02' }] } });
    const [first, second] = order === 'A first' ? [A, B] : [B, A];
    first.edit('demo-1', first === A ? noTable : newSofa, R);
    second.edit('demo-1', second === A ? noTable : newSofa, R);
    await Promise.all([A.store.idle(), B.store.idle()]);

    // Both pages reopen: exactly two designs, each recognisable and correct.
    const reopened = await tab(w, 'reopened').store.readAll();
    assert.equal(reopened.length, 2);
    const main = reopened.find((p) => p.id === 'demo-1'), other = reopened.find((p) => p.id !== 'demo-1');
    assert.deepEqual(main.draft, first === A ? noTable : newSofa, 'the first writer advanced the project');
    assert.deepEqual(other.draft, second === A ? noTable : newSofa, 'the second writer is kept whole');
    assert.ok(other.name.endsWith(CONFLICT_SUFFIX) && other.origin.of === 'demo-1', 'the copy says what it is');
    assert.equal(second.committed[0].result.projectId, other.id, 'the second tab learns where its design went');

    // After the split, a change in one design leaves the other as it was.
    const before = structuredClone(main);
    second.edit(other.id, { ...other.draft, note: '只改副本' });
    await second.store.idle();
    assert.deepEqual(w.backend.state.projects.get('demo-1'), before);
    assert.equal(w.backend.state.projects.get(other.id).draft.note, '只改副本');
    assert.equal(w.backend.state.projects.size, 2, 'no further copy');
    first.edit('demo-1', { ...main.draft, note: '只改主稿' });
    await first.store.idle();
    assert.equal(w.backend.state.projects.get(other.id).draft.note, '只改副本');
    assert.equal(w.backend.state.projects.size, 2);
    assert.deepEqual(pendingKeys(w.local), [], 'committed changes leave no pending record');
  });
}

/* ---------- 2. closed page, no Web Locks, replay ---------- */
for (const locks of ['with Web Locks', 'without Web Locks']) {
  // Without Web Locks nothing can tell whether a tab is alive: the store falls back to the age of a record.
  const extra = locks === 'with Web Locks' ? { isTabAlive: async () => false } : { isTabAlive: null, now: () => 1e9, orphanAfterMs: 10 };

  test(`a change made while another transaction is waiting survives a closed page (${locks})`, async () => {
    const w = world(), R = await seed(w);
    const A = tab(w, 'A', extra), B = tab(w, 'B', extra);
    const hold = deferred();
    w.backend.gate = async (point) => { if (point === 'before-commit') await hold.wait; };
    A.edit('demo-1', livingRoom({ note: 'A' }), R);            // A's transaction is waiting
    const { stored } = B.edit('demo-1', livingRoom({ note: 'B' }), R);
    assert.equal(stored, true, 'B wrote its pending record when the change was accepted');
    // B's page goes away here. No pagehide handler runs: only what was written at edit time is left.
    w.backend.gate = null; hold.release();
    await A.store.idle();
    const later = tab(w, 'later', extra);
    for (const round of [1, 2]) {
      await later.store.replay();
      const notes = w.backend.projects().map((p) => p.draft.note).sort();
      assert.deepEqual(notes, ['A', 'B'], 'round ' + round + ': both changes can be opened');
      assert.equal(w.backend.state.projects.size, 2, 'round ' + round + ': replay adds no copy');
    }
    assert.deepEqual(pendingKeys(w.local), []);
  });

  test(`a transaction interrupted before or after its commit replays to the same result (${locks})`, async () => {
    for (const point of ['before-commit', 'after-commit']) {
      const w = world(), R = await seed(w);
      const A = tab(w, 'A', extra), B = tab(w, 'B', extra);
      A.edit('demo-1', livingRoom({ note: 'A' }), R);
      await A.store.idle();
      w.backend.gate = async (at) => { if (at === point) throw new Error('interrupted'); };
      B.edit('demo-1', livingRoom({ note: 'B' }), R);
      await B.store.idle();
      w.backend.gate = null;
      assert.equal(pendingKeys(w.local).length, 1, point + ': the pending record is still there');
      const later = tab(w, 'later', extra);
      const ids = [];
      for (const round of [1, 2]) {
        const results = await later.store.replay();
        ids.push(...results.map((entry) => entry.result.projectId));
        assert.equal(w.backend.state.projects.size, 2, point + ' round ' + round);
      }
      assert.equal(new Set(ids).size, 1, point + ': the same project id every time');
      assert.deepEqual(w.backend.projects().map((p) => p.draft.note).sort(), ['A', 'B']);
      assert.deepEqual(pendingKeys(w.local), []);
    }
  });

  test(`two changes of one tab replay in the order they were made (${locks})`, async () => {
    const w = world(), R = await seed(w);
    const A = tab(w, 'A', extra);
    w.backend.fail = true;
    A.edit('demo-1', livingRoom({ note: 'first' }), R);
    A.edit('demo-1', livingRoom({ note: 'second' }), R);       // made on the first one, before it was committed
    await A.store.idle();
    assert.equal(pendingKeys(w.local).length, 2);
    w.backend.fail = false;
    // The records are found in storage order; put the later one first to prove the order comes from the parent.
    const keys = pendingKeys(w.local), values = keys.map((key) => w.local.getItem(key));
    keys.forEach((key) => w.local.removeItem(key));
    [1, 0].forEach((i) => w.local.setItem(keys[i], values[i]));
    const later = tab(w, 'later', extra);
    await later.store.replay();
    await later.store.replay();
    assert.equal(w.backend.state.projects.size, 1, 'a tab never conflicts with itself');
    assert.equal(w.backend.state.projects.get('demo-1').draft.note, 'second');
    assert.equal(w.backend.state.projects.get('demo-1').rev, R + 2);
  });
}

test('a pending record whose parent is not committed waits while its tab is alive', async () => {
  const w = world(), R = await seed(w);
  const alive = new Set(['A']);
  const extra = { isTabAlive: async (id) => alive.has(id) };
  const A = tab(w, 'A', extra);
  w.backend.fail = true;
  w.local.refuse = (key, value) => value.includes('"note":"first"');   // the first change fits nowhere: memory only
  A.edit('demo-1', livingRoom({ note: 'first' }), R);
  A.edit('demo-1', livingRoom({ note: 'second' }), R);
  await A.store.idle();
  w.backend.fail = false;
  const other = tab(w, 'other', extra);
  await other.store.replay();
  assert.equal(w.backend.state.projects.get('demo-1').draft.note, undefined, 'the child is not committed ahead of its parent');
  await A.store.retry();
  assert.equal(w.backend.state.projects.get('demo-1').draft.note, 'second');
  assert.equal(w.backend.state.projects.size, 1);
});

/* ---------- 3. a page of the older version keeps writing ---------- */
test('older sources are imported once per content, never changed, and reopen without duplicates', async () => {
  const w = world();
  const v1 = (idea) => JSON.stringify({ v: 1, count: 1, projects: [{ id: 'demo-1', name: '舊案', page: 'idea', draft: { idea } }] });
  w.local.setItem(V1_KEY, v1('v1 原本的內容'));
  w.local.setItem(V2_PREFIX + 'demo-1', JSON.stringify({ v: 2, id: 'demo-1', name: '舊案', rev: 3, draft: { idea: 'v2 的內容' } }));
  const N1 = tab(w, 'N1'), N2 = tab(w, 'N2');

  // The new version has read v1; before its import commits, the old page saves again with other content.
  const hold = deferred();
  let paused = false;
  w.backend.gate = async (point) => { if (point === 'before-commit' && !paused) { paused = true; await hold.wait; } };
  const read = readSources(w.local);
  const importing = N1.store.importSources(read);
  w.local.setItem(V1_KEY, v1('舊頁後來改的內容'));               // the old page ignores the new version entirely
  const fromEvent = sourcesOfV1(w.local.getItem(V1_KEY));
  hold.release(); w.backend.gate = null;
  await importing;
  // Both new tabs import at once: the event's snapshot, then the current value; then the first snapshot is sent again.
  await Promise.all([N1.store.importSources(fromEvent), N2.store.importSources(readSources(w.local)), N2.store.importSources(fromEvent)]);
  await N2.store.importSources(read);                           // A -> B -> A
  for (const reopen of [1, 2]) {
    await tab(w, 'reopen' + reopen).store.importSources(readSources(w.local));
    const ideas = w.backend.projects().map((p) => p.draft.idea).sort();
    assert.deepEqual(ideas, ['v1 原本的內容', 'v2 的內容', '舊頁後來改的內容'].sort(), 'reopen ' + reopen + ': one of each version');
  }
  assert.equal(w.backend.state.projects.get('demo-1').draft.idea, 'v2 的內容', 'the original link opens the newest format');
  assert.equal(JSON.parse(w.local.getItem(V1_KEY)).projects[0].draft.idea, '舊頁後來改的內容', 'v1 still holds what the old page wrote last');
  assert.ok(w.local.getItem(V2_PREFIX + 'demo-1'), 'v2 is not removed');
});

/* ---------- 4. full storage and recovery ---------- */
test('one storage path is enough; with none the change stays in memory and a retry saves it once', async () => {
  // (a) the pending record cannot be written: the transaction saves the change
  let w = world(), R = await seed(w), A = tab(w, 'A');
  w.local.full = true;
  assert.equal(A.edit('demo-1', livingRoom({ note: 'a' }), R).stored, false);
  await A.store.idle();
  assert.deepEqual(A.store.unsaved(), []);
  assert.equal((await tab(w, 'reopen').store.read('demo-1')).draft.note, 'a');

  // (b) the transaction is not available: the pending record holds the change until it is
  w = world(); R = await seed(w); A = tab(w, 'A');
  w.backend.fail = true;
  assert.equal(A.edit('demo-1', livingRoom({ note: 'b' }), R).stored, true);
  await A.store.idle();
  assert.equal(A.store.waiting().length, 1);
  assert.deepEqual(A.store.unsaved(), []);
  const reopened = tab(w, 'reopen');
  assert.equal(reopened.store.pending()[0].draft.note, 'b', 'a reopened page can show the waiting version');
  w.backend.fail = false;
  await reopened.store.replay();
  assert.equal(w.backend.state.projects.get('demo-1').draft.note, 'b');

  // (c) both refuse: unsaved, kept in memory; after space is freed two retries save it once
  w = world(); R = await seed(w); A = tab(w, 'A');
  w.backend.fail = true; w.local.full = true;
  const { op } = A.edit('demo-1', livingRoom({ note: 'c', history: [{ label: '很長的復原歷史' }] }), R);
  await A.store.idle();
  assert.deepEqual(A.store.unsaved().map((entry) => entry.opId), [op.opId], 'the page can warn and offer the draft as a file');
  assert.equal(A.store.unsaved()[0].draft.note, 'c');
  assert.equal(w.backend.state.projects.get('demo-1').draft.note, undefined, 'the version saved before still opens');
  w.backend.fail = false; w.local.full = false;
  await A.store.retry();
  await A.store.retry();
  assert.equal(w.backend.state.projects.get('demo-1').draft.note, 'c');
  assert.equal(w.backend.state.projects.size, 1, 'no missing project and no duplicate');
  assert.deepEqual(A.store.unsaved(), []);

  // The downloaded file of (c), imported where the project has moved on, becomes its own design.
  const file = { id: 'demo-1', name: '客廳', draft: livingRoom({ note: '下載檔' }), kind: 'file' };
  const again = tab(w, 'import');
  await again.store.importSources([file]);
  await again.store.importSources([file]);
  assert.deepEqual(w.backend.projects().map((p) => p.draft.note), ['c', '下載檔']);
});

test('an older draft that cannot be imported still reads from its source, and retries add no duplicate', async () => {
  const w = world();
  w.local.setItem(V1_KEY, JSON.stringify({ v: 1, projects: [{ id: 'demo-1', name: '舊案', draft: { idea: 'v1 的內容' } }] }));
  const A = tab(w, 'A');
  A.edit('demo-1', { idea: '新版已有的不同內容' });
  await A.store.idle();
  w.backend.fail = true;
  const failed = await A.store.importSources(readSources(w.local));
  assert.equal(failed[0].failed, true);
  assert.equal(failed[0].source.draft.idea, 'v1 的內容', 'the page opens or exports this snapshot straight from the old list');
  w.backend.fail = false;
  for (const round of [1, 2]) {
    await A.store.importSources(readSources(w.local));
    assert.deepEqual(w.backend.projects().map((p) => p.draft.idea).sort(), ['v1 的內容', '新版已有的不同內容'].sort(), 'round ' + round);
  }
});

/* ---------- G3: seven days on this device without signing in ---------- */
const DAY = 24 * 60 * 60 * 1000;
function clockWorld() {
  const w = world();
  w.time = 1_000 * DAY;
  w.tab = (name) => {
    const t = tab(w, name, { now: () => w.time });
    const edit = t.edit;
    t.edit = (...args) => { const made = edit(...args); made.op.at = w.time; w.local.setItem(PENDING_PREFIX + made.op.opId, JSON.stringify(made.op)); return made; };
    return t;
  };
  return w;
}
const idsOf = (w) => w.backend.projects().map((p) => p.id);

test('G3: six days stay, eight days without sign-in go, signed-in work stays', async () => {
  assert.equal(KEEP_MS, 7 * DAY);
  const w = clockWorld(), A = w.tab('A');
  A.edit('demo-1', livingRoom());
  await A.store.idle();
  w.time += 6 * DAY;
  assert.deepEqual(await A.store.expire(), []);
  assert.deepEqual(idsOf(w), ['demo-1'], 'still there after six days');
  // Opening it is activity: the seven days start again, exactly from then.
  assert.equal(await A.store.touch('demo-1'), true);
  w.time += 7 * DAY - 1;
  assert.deepEqual(await A.store.expire(), [], 'one millisecond before seven full days it is still there');
  w.time += 1;
  assert.deepEqual(await A.store.expire(), ['demo-1'], 'at seven full days it is over');
  assert.deepEqual(idsOf(w), []);
  assert.equal(await A.store.touch('demo-1'), false, 'an expired project is not brought back by opening it');
  // The same instant, when nothing has cleaned up yet: opening or signing in does not rescue it either.
  for (const rescue of ['touch', 'claim']) {
    const late = clockWorld(), L = late.tab('L');
    L.edit('demo-9', livingRoom());
    await L.store.idle();
    late.time += 7 * DAY;
    assert.deepEqual(rescue === 'touch' ? await L.store.touch('demo-9') : await L.store.claim(), rescue === 'touch' ? false : [], rescue + ' at seven days');
    assert.deepEqual(idsOf(late), [], rescue + ': the expired project is removed, not kept');
    const early = clockWorld(), E = early.tab('E');
    E.edit('demo-9', livingRoom());
    await E.store.idle();
    early.time += 7 * DAY - 1;
    assert.deepEqual(rescue === 'touch' ? await E.store.touch('demo-9') : await E.store.claim(), rescue === 'touch' ? true : ['demo-9'], rescue + ' one millisecond earlier');
    early.time += 30 * DAY;
    assert.deepEqual(await E.store.expire(), rescue === 'touch' ? ['demo-9'] : []);
  }

  // Signed in: claimed work stays, and so does work made on this device afterwards.
  const B = w.tab('B');
  B.edit('demo-2', livingRoom());
  await B.store.idle();
  assert.deepEqual(await B.store.claim(), ['demo-2']);
  B.edit('demo-3', livingRoom(), 0);
  const C = w.tab('C');
  C.edit('demo-4', livingRoom());
  await Promise.all([B.store.idle(), C.store.idle()]);
  w.time += 8 * DAY;
  assert.deepEqual(await B.store.expire(), []);
  assert.equal(w.backend.projects().every((p) => p.claimed), true);
  assert.equal(w.backend.projects().length >= 2, true);
});

test('G3: expiry never removes what another tab just saved or signed in for', async () => {
  // (a) the other tab's change is committed before the expiry transaction reads: the project is active again
  let w = clockWorld(), A = w.tab('A'), B = w.tab('B');
  A.edit('demo-1', livingRoom());
  await A.store.idle();
  w.time += 8 * DAY;
  for (const order of ['change first', 'expiry first']) {
    const hold = deferred();
    let held = false;
    // Hold the first transaction at its commit, so the second one is certainly waiting behind it.
    w.backend.gate = async (point) => { if (point === 'before-commit' && !held) { held = true; await hold.wait; } };
    let expiring;
    if (order === 'change first') { B.edit('demo-1', livingRoom({ note: order }), 1); await Promise.resolve(); await Promise.resolve(); expiring = A.store.expire(); }
    else { expiring = A.store.expire(); B.edit('demo-1', livingRoom({ note: order }), 1); }
    hold.release(); w.backend.gate = null;
    await Promise.all([B.store.idle(), expiring]);
    // Either way the change of day eight can be opened: it kept the project alive, or it made it again.
    assert.deepEqual(await expiring, order === 'change first' ? [] : ['demo-1'], order);
    assert.equal(w.backend.state.projects.get('demo-1').draft.note, order, order);
    assert.equal(w.backend.state.projects.size, 1, order);
    w = clockWorld(); A = w.tab('A'); B = w.tab('B');
    A.edit('demo-1', livingRoom());
    await A.store.idle();
    w.time += 8 * DAY;
  }
  // (b) the same with a sign-in
  w = clockWorld(); A = w.tab('A'); B = w.tab('B');
  A.edit('demo-1', livingRoom());
  await A.store.idle();
  w.time += 6 * DAY;
  const [claimed, gone] = await Promise.all([B.store.claim(), A.store.expire()]);
  assert.deepEqual([claimed, gone], [['demo-1'], []]);
  w.time += 30 * DAY;
  assert.deepEqual(await A.store.expire(), [], 'signed in on day six: kept for good');
  // (c) a change that only reached its pending record is replayed first, and counts as activity when it was made
  w = clockWorld(); A = w.tab('A');
  A.edit('demo-1', livingRoom());
  await A.store.idle();
  w.time += 6 * DAY;
  w.backend.fail = true;
  A.edit('demo-1', livingRoom({ note: '第六天，只進暫存' }), 1);
  await A.store.idle();
  w.backend.fail = false;
  w.time += 2 * DAY;                           // day 8 since the first save, day 2 since the pending change
  const later = w.tab('later');
  await later.store.replay();
  assert.deepEqual(await later.store.expire(), []);
  assert.equal(w.backend.state.projects.get('demo-1').draft.note, '第六天，只進暫存');
});

test('G3: an expired draft does not come back from an old source or an idle old tab; a later change does', async () => {
  const w = clockWorld(), A = w.tab('A');
  const v1 = (idea) => JSON.stringify({ v: 1, projects: [{ id: 'demo-1', name: '舊案', draft: { idea } }] });
  w.local.setItem(V1_KEY, v1('舊內容'));
  await A.store.importSources(readSources(w.local));
  assert.equal(w.backend.state.projects.get('demo-1').activeAt, w.time, 'a source without a time starts its seven days when first seen');
  const idle = w.tab('idle');                  // a tab that loaded the project and never changes it
  w.time += 8 * DAY;
  assert.deepEqual(await A.store.expire(), ['demo-1']);
  for (const round of [1, 2]) {
    await idle.store.retry(); await idle.store.replay();
    await idle.store.importSources(readSources(w.local));
    assert.deepEqual(idsOf(w), [], 'round ' + round + ': neither the unchanged source nor the idle tab writes it back');
  }
  assert.equal(JSON.parse(w.local.getItem(V1_KEY)).projects[0].draft.idea, '舊內容', 'the source itself is not deleted');
  // The old page changes the draft after the expiry: that is a change nobody has seen, and it can be opened.
  w.local.setItem(V1_KEY, v1('過期後才改的內容'));
  await A.store.importSources(readSources(w.local));
  assert.deepEqual(w.backend.projects().map((p) => p.draft.idea), ['過期後才改的內容']);
});

for (const order of ['A first', 'B first']) {
  test(`G3: two tabs that still hold an expired version both keep their change (${order})`, async () => {
    const w = clockWorld(), seedTab = w.tab('seed');
    seedTab.edit('demo-1', livingRoom());
    await seedTab.store.idle();
    const R1 = w.backend.state.projects.get('demo-1').rev;
    const A = w.tab('A'), B = w.tab('B');            // both loaded revision R1 before it expired
    w.time += 8 * DAY;
    assert.deepEqual(await seedTab.store.expire(), ['demo-1']);
    const noTable = livingRoom({ note: 'A 拿掉茶几' }), newSofa = livingRoom({ note: 'B 換沙發' });
    const [first, second] = order === 'A first' ? [A, B] : [B, A];
    const made = [first.edit('demo-1', first === A ? noTable : newSofa, R1)];
    await first.store.idle();
    made.push(second.edit('demo-1', second === A ? noTable : newSofa, R1));
    await second.store.idle();
    assert.deepEqual(w.backend.projects().map((p) => p.draft.note).sort(), ['A 拿掉茶几', 'B 換沙發'], 'both changes can be opened');
    assert.ok(w.backend.state.projects.get('demo-1').rev > R1, 'the id continues above the revision that expired');
    // Replaying either change, twice, answers with where it went and adds nothing.
    for (const { op } of made) w.local.setItem(PENDING_PREFIX + op.opId, JSON.stringify(op));
    const later = w.tab('later');
    for (const round of [1, 2]) {
      const results = await later.store.replay();
      if (round === 1) assert.equal(new Set(results.map((entry) => entry.result.projectId)).size, 2, 'two different projects');
      assert.equal(w.backend.state.projects.size, 2, 'round ' + round);
    }
    // The same through a re-import: a source seen again after the expiry cannot take the old revision either.
    w.time += 8 * DAY;
    await later.store.expire();
    await later.store.importSources([{ id: 'demo-1', name: '客廳', draft: livingRoom({ note: '過期後匯入' }), kind: 'file', explicit: true }]);
    assert.ok(w.backend.state.projects.get('demo-1').rev > R1 + 1);
  });
}

test('G3: an older draft keeps its own sign-in and last-opened time; only a draft without a time starts now', async () => {
  const w = clockWorld(), A = w.tab('A');
  const v2 = (id, draft) => w.local.setItem(V2_PREFIX + id, JSON.stringify({ v: 2, id, name: id, rev: 1, draft }));
  v2('demo-signed', { idea: '登入過的舊稿', signedIn: true });
  v2('demo-opened-6', { idea: '六天前開過' });
  v2('demo-opened-8', { idea: '八天前開過' });
  v2('demo-no-time', { idea: '沒有時間的舊稿' });
  w.local.setItem('interior-design.opened.v1:demo-signed', String(w.time - 30 * DAY));
  w.local.setItem('interior-design.opened.v1:demo-opened-6', String(w.time - 6 * DAY));
  w.local.setItem('interior-design.opened.v1:demo-opened-8', String(w.time - 8 * DAY));
  await A.store.importSources(readSources(w.local));
  const get = (id) => w.backend.state.projects.get(id);
  assert.equal(get('demo-signed').claimed, true);
  assert.equal(get('demo-opened-6').activeAt, w.time - 6 * DAY);
  assert.equal(get('demo-no-time').activeAt, w.time);
  assert.equal(get('demo-opened-8'), undefined, 'a draft last opened eight days ago is never listed, also on its first sight');
  assert.deepEqual(await A.store.expire(), []);
  for (const round of [1, 2]) {   // scanning again neither lists it nor renews anything
    await A.store.importSources(readSources(w.local));
    assert.equal(get('demo-opened-8'), undefined, 'round ' + round);
    assert.equal(get('demo-opened-6').activeAt, w.time - 6 * DAY, 'a scan is not activity');
    assert.equal(get('demo-no-time').activeAt, w.time);
  }
  w.time += 2 * DAY;
  assert.deepEqual(await A.store.expire(), ['demo-opened-6']);
  w.time += 30 * DAY;
  assert.deepEqual(await A.store.expire(), ['demo-no-time']);
  assert.deepEqual(idsOf(w), ['demo-signed'], 'signed-in work never expires');
});

test('G3: a draft file the user imports again after its project expired is restored, once', async () => {
  const w = clockWorld(), A = w.tab('A');
  const file = { id: 'demo-1', name: '客廳', draft: livingRoom({ note: '備份檔' }), kind: 'file', explicit: true };
  assert.deepEqual((await A.store.importSources([file]))[0].result, { projectId: 'demo-1' });
  w.time += 8 * DAY;
  assert.deepEqual(await A.store.expire(), ['demo-1']);
  // A background scan of the same content stays quiet…
  const { explicit, ...scanned } = file;
  assert.equal((await A.store.importSources([scanned]))[0].result.repeated, true);
  assert.deepEqual(idsOf(w), []);
  // …the user's own import brings it back, and sending the file again adds nothing.
  const [again] = await A.store.importSources([file]);
  assert.equal(again.result.restored, true);
  assert.equal(w.backend.state.projects.get('demo-1').draft.note, '備份檔');
  assert.equal(w.backend.state.projects.get('demo-1').activeAt, w.time, 'its seven days start at the import');
  assert.equal((await A.store.importSources([file]))[0].result.repeated, true);
  assert.equal(w.backend.state.projects.size, 1);
});

test('G3: a later last-opened time from an older build renews the same work once; scans and old content do not', async () => {
  const w = clockWorld(), A = w.tab('A');
  w.local.setItem(V2_PREFIX + 'demo-1', JSON.stringify({ v: 2, id: 'demo-1', name: '舊案', rev: 1, draft: { idea: '舊內容' } }));
  w.local.setItem('interior-design.opened.v1:demo-1', String(w.time));
  await A.store.importSources(readSources(w.local));
  const start = w.time;
  w.time += 6 * DAY;
  // Day six: a page of the older build really opens the draft. Only its time key changes; the content is the same.
  w.local.setItem('interior-design.opened.v1:demo-1', String(w.time));
  const [again] = await A.store.importSources(readSources(w.local));
  assert.equal(again.result.repeated, true);
  assert.equal(w.backend.state.projects.get('demo-1').activeAt, start + 6 * DAY, 'the same work was opened on day six');
  w.time += 2 * DAY;                                   // day eight since the import, day two since it was opened
  await A.store.importSources(readSources(w.local));   // a scan: not activity
  assert.deepEqual(await A.store.expire(), []);
  assert.equal(w.backend.state.projects.get('demo-1').activeAt, start + 6 * DAY);
  w.time += 5 * DAY;                                   // seven full days after the day-six opening
  assert.deepEqual(await A.store.expire(), ['demo-1']);
  // Expired: the same old content stays hidden, whatever its time key says afterwards.
  w.local.setItem('interior-design.opened.v1:demo-1', String(w.time));
  for (const round of [1, 2]) {
    const [hidden] = await A.store.importSources(readSources(w.local));
    assert.equal(hidden.result.gone, true, 'round ' + round);
    assert.deepEqual(idsOf(w), []);
  }
});

test('G3: importing a backup again when its id now holds another work keeps both, once', async () => {
  const w = clockWorld(), A = w.tab('A');
  const file = { id: 'demo-1', name: '客廳', draft: livingRoom({ note: '備份 A' }), kind: 'file', explicit: true };
  await A.store.importSources([file]);
  w.time += 8 * DAY;
  assert.deepEqual(await A.store.expire(), ['demo-1']);
  const B = w.tab('B');
  B.edit('demo-1', livingRoom({ note: '新設計 B' }));  // the id is used again by another design
  await B.store.idle();
  for (const round of [1, 2]) {
    const [entry] = await A.store.importSources([file]);
    assert.equal(round === 1 ? entry.result.restored : entry.result.repeated, true, 'round ' + round);
    assert.deepEqual(w.backend.projects().map((p) => p.draft.note).sort(), ['備份 A', '新設計 B'].sort(), 'round ' + round + ': both, one each');
    assert.equal(w.backend.state.projects.get('demo-1').draft.note, '新設計 B', 'the current design keeps its id');
  }
});

test('storage full: a stored project and two different older snapshots of its id are three separate things', async () => {
  const w = world(), A = tab(w, 'A');
  A.edit('demo-1', { idea: 'v3 C' });
  await A.store.idle();
  w.local.setItem(V1_KEY, JSON.stringify({ v: 1, projects: [{ id: 'demo-1', name: '舊案', draft: { idea: 'v1 A' } }] }));
  w.local.setItem(V2_PREFIX + 'demo-1', JSON.stringify({ v: 2, id: 'demo-1', name: '舊案', rev: 2, draft: { idea: 'v2 B' } }));
  const before = [w.local.getItem(V1_KEY), w.local.getItem(V2_PREFIX + 'demo-1')];
  w.backend.fail = true;
  const failed = await A.store.importSources(readSources(w.local));
  assert.deepEqual(failed.map((entry) => [entry.failed, entry.source.draft.idea]).sort(), [[true, 'v1 A'], [true, 'v2 B']]);
  const waitingIds = failed.map((entry) => sourceCopyId(entry.source));
  assert.equal(new Set(waitingIds).size, 2, 'each snapshot has its own address while it waits');
  w.backend.fail = false;
  for (const round of [1, 2]) {
    await A.store.importSources(readSources(w.local));
    assert.deepEqual(w.backend.projects().map((p) => p.draft.idea).sort(), ['v1 A', 'v2 B', 'v3 C'], 'round ' + round);
    // The address a snapshot had while it waited resolves to the project it became.
    for (const id of waitingIds) assert.ok(w.backend.state.projects.has(await A.store.importedAs(id)), 'round ' + round + ' ' + id);
  }
  assert.deepEqual([w.local.getItem(V1_KEY), w.local.getItem(V2_PREFIX + 'demo-1')], before, 'the sources are untouched, character for character');
});

test('G3: a backup imported again never writes over another work that took its id, also a copy id', async () => {
  const w = clockWorld(), A = w.tab('A');
  A.edit('demo-1', livingRoom({ note: '正式 C' }));
  await A.store.idle();
  const file = { id: 'demo-1', name: '客廳', draft: livingRoom({ note: '備份 A' }), kind: 'file', explicit: true };
  const [first] = await A.store.importSources([file]);
  const copyId = first.result.projectId;
  assert.notEqual(copyId, 'demo-1');
  w.time += 8 * DAY;
  await A.store.touch('demo-1');                       // C stays alive, the copy expires
  w.time += 1;
  A.edit('demo-1', livingRoom({ note: '正式 C' }), 1);
  const idle = w.tab('idle');                          // a tab still open on the copy makes a new design under its id
  w.time += 8 * DAY;
  await A.store.claim().catch(() => {});
  await idle.store.expire();
  idle.edit(copyId, livingRoom({ note: '新設計 B' }), 1);
  await idle.store.idle();
  assert.equal(w.backend.state.projects.get(copyId)?.draft.note, '新設計 B');
  const bBefore = structuredClone(w.backend.state.projects.get(copyId));
  for (const round of [1, 2]) {
    await A.store.importSources([file]);
    assert.equal(w.backend.state.projects.get(copyId).draft.note, '新設計 B', 'round ' + round + ': B is untouched');
    assert.deepEqual(w.backend.state.projects.get(copyId), bBefore, 'round ' + round + ': B keeps its content, revision and times');
    assert.equal(w.backend.projects().filter((p) => p.draft.note === '備份 A').length, 1, 'round ' + round + ': one A');
  }
});

test('the address of a waiting snapshot resolves only to the same work; an old short operation id resolves when unique', async () => {
  const w = clockWorld(), A = w.tab('A');
  w.local.setItem(V2_PREFIX + 'demo-60', JSON.stringify({ v: 2, id: 'demo-60', name: '舊案', rev: 1, draft: { idea: '作品 A' } }));
  const [source] = readSources(w.local);
  await A.store.importSources([source]);
  const address = sourceCopyId(source);
  assert.equal(await A.store.importedAs(address), 'demo-60');
  w.time += 8 * DAY;
  await A.store.expire();
  const B = w.tab('B');
  B.edit('demo-60', { idea: '新案 B' });
  await B.store.idle();
  assert.equal(await A.store.importedAs(address), null, 'the id now holds another work: the old address does not open it');
  // An operation id cut to eight characters, as an earlier build wrote it.
  const C = w.tab('unique-prefix-tab');
  const made = C.edit('demo-61', { idea: '另一案' });
  await C.store.idle();
  assert.equal((await A.store.resultOf(made.op.opId.slice(0, 8), 'demo-61')).projectId, 'demo-61');
  assert.equal(await A.store.resultOf(made.op.opId.slice(0, 8), 'demo-60'), null, 'only within the project the address names');
  C.edit('demo-61', { idea: '另一案第二版' });           // a second operation with the same first eight characters
  await C.store.idle();
  assert.equal(await A.store.resultOf(made.op.opId.slice(0, 8), 'demo-61'), null, 'two matches: it does not guess');
});

/* ---------- acceptance list of the review of 68c8ace (manual backups, addresses, sign-in) ---------- */
const backup = (id, note) => ({ id, name: '客廳', draft: livingRoom({ note }), kind: 'file', explicit: true });
const notes = (w) => w.backend.projects().map((p) => p.draft.note).sort();

test('manual backup, first import: own id free, taken by C, default copy id taken by B too. One of each, also when sent again', async () => {
  const w = clockWorld(), A = w.tab('A');
  const fileC = backup('demo-71', '主案 C'), fileA = backup('demo-71', '備份 A');
  await A.store.importSources([fileC]);                                 // C takes demo-71
  assert.equal(w.backend.state.projects.get('demo-71').draft.note, '主案 C');
  // B is another backup that sits on the copy id A would get by default.
  const fileB = { ...backup(sourceCopyId(fileA), '占了副本號的 B') };
  await A.store.importSources([fileB]);
  assert.equal(w.backend.state.projects.get(sourceCopyId(fileA)).draft.note, '占了副本號的 B');
  for (const round of [1, 2, 3]) {
    const [entry] = await A.store.importSources([fileA]);
    assert.deepEqual(notes(w), ['主案 C', '備份 A', '占了副本號的 B'].sort(), 'round ' + round + ': A, B and C, one each');
    assert.equal(w.backend.state.projects.get(entry.result.projectId).draft.note, '備份 A', 'round ' + round + ': the answer names the project that is A');
    assert.equal(entry.result.repeated ?? false, round > 1);
  }
  assert.equal(w.backend.state.projects.get('demo-71').draft.note, '主案 C');
  assert.equal(w.backend.state.projects.get(sourceCopyId(fileA)).draft.note, '占了副本號的 B');
});

for (const when of ['before cleanup', 'after cleanup']) {
  test(`manual backup, imported again after eight days (${when}): A opens again, once, and stays over reloads`, async () => {
    const w = clockWorld(), A = w.tab('A');
    const fileA = backup('demo-1', '備份 A');
    await A.store.importSources([fileA]);
    w.time += 8 * DAY;
    if (when === 'after cleanup') assert.deepEqual(await A.store.expire(), ['demo-1']);
    for (const round of [1, 2]) {
      await A.store.importSources([fileA]);
      for (const reload of [1, 2]) {                                     // a reload replays, imports and expires
        const tabAgain = w.tab('reload');
        await tabAgain.store.replay(); await tabAgain.store.importSources([]); await tabAgain.store.expire();
        assert.deepEqual(notes(w), ['備份 A'], when + ' round ' + round + ' reload ' + reload);
      }
      assert.equal(w.backend.state.projects.get('demo-1').activeAt, w.time, 'its seven days started at the import');
    }
  });
}

test('addresses of waiting versions lead only to the work they were made on: same work, gone, id reused, ambiguous', async () => {
  const w = clockWorld(), A = w.tab('aabbccdd11112222');
  const { op } = A.edit('demo-61', { idea: '作品 A' });
  await A.store.idle();
  const reader = w.tab('reader');
  const short = op.opId.slice(0, 8);
  // same work
  assert.equal((await reader.store.resultOf(op.opId))?.projectId, 'demo-61');
  assert.equal((await reader.store.resultOf(short, 'demo-61'))?.projectId, 'demo-61');
  // gone
  w.time += 8 * DAY;
  await reader.store.expire();
  assert.equal(await reader.store.resultOf(op.opId), null);
  assert.equal(await reader.store.resultOf(short, 'demo-61'), null);
  // the id holds another work now
  const B = w.tab('other-writer');
  B.edit('demo-61', { idea: '另一個作品 B' });
  await B.store.idle();
  assert.equal(await reader.store.resultOf(op.opId), null, 'the full operation id must not open B');
  assert.equal(await reader.store.resultOf(short, 'demo-61'), null, 'nor the eight-character one');
  // a record of an earlier build has no generation: the expiry on record disproves it
  const old = w.backend.state.ops.get(op.opId); delete old.gen;
  assert.equal(await reader.store.resultOf(op.opId), null, 'an operation older than the recorded expiry is another work');
  // a waiting snapshot's address never is a stored project's id
  const source = { id: 'demo-61', name: '舊案', draft: { idea: '舊來源' }, kind: 'v2' };
  assert.notEqual(waitingSourceId(source), sourceCopyId(source));
  assert.equal(w.backend.state.projects.has(waitingSourceId(source)), false);
});

test('sign-in: an anonymous older draft that had expired before the sign-in is not claimed when it arrives later', async () => {
  const w = clockWorld(), A = w.tab('A');
  A.edit('demo-1', livingRoom());
  await A.store.idle();
  await A.store.claim();                                                  // the device signs in now
  const v2 = (id, idea, extra = {}) => w.local.setItem(V2_PREFIX + id, JSON.stringify({ v: 2, id, name: id, rev: 1, draft: { idea, ...extra } }));
  w.time += DAY;
  v2('demo-late-expired', '登入前就過期的匿名稿');
  w.local.setItem('interior-design.opened.v1:demo-late-expired', String(w.time - DAY - 8 * DAY));   // eight days before the sign-in
  v2('demo-late-valid', '登入時還有效的匿名稿');
  w.local.setItem('interior-design.opened.v1:demo-late-valid', String(w.time - DAY - 2 * DAY));
  v2('demo-late-own', '自己登入過的舊稿', { signedIn: true });
  w.local.setItem('interior-design.opened.v1:demo-late-own', String(w.time - 30 * DAY));
  v2('demo-late-undated', '沒有日期的舊稿');
  for (const round of [1, 2]) {
    await A.store.importSources(readSources(w.local));
    await A.store.expire();
    assert.equal(w.backend.state.projects.has('demo-late-expired'), false, 'round ' + round + ': not listed, not claimed');
    for (const id of ['demo-late-valid', 'demo-late-own', 'demo-late-undated']) assert.equal(w.backend.state.projects.get(id)?.claimed, true, 'round ' + round + ' ' + id);
  }
  // By hand it can still be brought in: that is the user's own decision.
  await A.store.importSources([{ id: 'demo-late-expired', name: '手動', draft: { idea: '登入前就過期的匿名稿' }, kind: 'file', explicit: true }]);
  assert.equal(w.backend.state.projects.get('demo-late-expired').claimed, true);
});

test('manual backup, FIRST import of a file whose project is still stored but past its seven days: brought back, stays', async () => {
  // The site's own download: the project was saved normally, the file was never imported before.
  for (const when of ['before cleanup', 'after cleanup']) {
    const w = clockWorld(), A = w.tab('A');
    A.edit('demo-1', livingRoom({ note: '下載過備份的家' }), 0, '客廳');
    await A.store.idle();
    const file = { id: 'demo-1', name: '客廳', draft: livingRoom({ note: '下載過備份的家' }), kind: 'file', explicit: true };
    w.time += 8 * DAY;
    if (when === 'after cleanup') await A.store.expire();
    const [entry] = await A.store.importSources([file]);
    assert.equal(entry.result.projectId, 'demo-1', when);
    assert.equal(w.backend.state.projects.get('demo-1').activeAt, w.time, when + ': its seven days start at the import');
    for (const reload of [1, 2]) {
      const again = w.tab('reload');
      await again.store.replay(); await again.store.importSources([]); await again.store.expire();
      assert.deepEqual(notes(w), ['下載過備份的家'], when + ' reload ' + reload);
    }
    assert.equal((await A.store.importSources([file]))[0].result.repeated, true, when + ': sending it again adds nothing');
    assert.equal(w.backend.state.projects.size, 1);
  }
  // Still valid and identical: nothing is rewritten, its time is not moved.
  const w = clockWorld(), A = w.tab('A');
  A.edit('demo-1', livingRoom({ note: '有效' }), 0, '客廳');
  await A.store.idle();
  const before = structuredClone(w.backend.state.projects.get('demo-1'));
  w.time += 2 * DAY;
  await A.store.importSources([{ id: 'demo-1', name: '客廳', draft: livingRoom({ note: '有效' }), kind: 'file', explicit: true }]);
  assert.deepEqual(w.backend.state.projects.get('demo-1'), before);
});

test('an interrupted photo save is collected, while a referenced original survives reload and replay', async () => {
  const w = world();
  const a = tab(w, 'a', {now:() => 20000});
  const blob = new Blob(['original bytes'], {type:'image/jpeg'});
  for (const id of ['kept','interrupted']) await a.store.saveMedia({id, blob, at:0});
  a.edit('A', {spaces:[{photos:[{mediaId:'kept'}]}]});
  await a.store.idle();
  const reopened = tab(w, 'b', {now:() => 20000});
  await reopened.store.replay();
  await reopened.store.expire();
  assert.equal(await (await reopened.store.readMedia('kept')).blob.text(), 'original bytes');
  assert.equal(await reopened.store.readMedia('interrupted'), undefined);
});

test('confirmation writes a photo and its project together and can retry a failed transaction', async () => {
  const w = world();
  const a = tab(w, 'a', {now:() => 20000});
  const b = tab(w, 'b', {now:() => 40000});
  const blob = new Blob(['original bytes'], {type:'image/jpeg'});
  const media = [{id:'photo', blob, at:20000}];
  const op = {opId:'upload', projectId:'A', at:20000, draft:{spaces:[{photos:[{mediaId:'photo'}]}]}};
  const next = {...op, opId:'ready', parent:op.opId, draft:{...op.draft, seen3D:true}};
  w.backend.gate = type => { if (type === 'before-commit') throw new Error('interrupted'); };
  a.store.submit(op, {media});
  a.store.submit(next);
  await a.store.idle();
  assert.equal(await b.store.read('A'), null);
  assert.equal(await b.store.readMedia('photo'), undefined);
  assert.deepEqual(b.store.pending(), []);
  assert.deepEqual(await b.store.replay(), []);
  assert.deepEqual(a.store.unsaved(), [op]);

  w.backend.gate = null;
  await Promise.all([a.store.retry(), b.store.expire()]);
  assert.deepEqual((await b.store.read('A')).draft, next.draft);
  assert.equal(await (await b.store.readMedia('photo')).blob.text(), 'original bytes');
});

test('a store that rejects Blobs keeps photo bytes, MIME type and draft through both upload paths', async () => {
  const w = world();
  const a = tab(w, 'a');
  const blob = new Blob([new Uint8Array([0,1,255])], {type:'image/jpeg'});
  await a.store.saveMedia({id:'legacy', blob, at:0});
  assert.ok(w.backend.state.media.get('legacy').blob instanceof Blob);
  w.backend.rejectBlobs = true;
  await a.store.saveMedia({id:'staged', blob, at:0});
  const draft = {spaces:[{photos:['legacy','staged','confirmed'].map(mediaId => ({mediaId}))}]};
  const op = {opId:'atomic', projectId:'A', at:20000, draft};
  a.store.submit(op, {media:[{id:'confirmed', blob, at:20000}]});
  await a.store.idle();
  const reopened = tab(w, 'b').store;
  assert.deepEqual((await reopened.read('A')).draft, draft);
  for (const id of ['legacy','staged','confirmed']) {
    const original = (await reopened.readMedia(id)).blob;
    assert.equal(original.type, 'image/jpeg');
    assert.deepEqual(await original.arrayBuffer(), await blob.arrayBuffer());
  }
  assert.ok(w.backend.state.media.get('confirmed').bytes instanceof ArrayBuffer);
  assert.deepEqual(reopened.pending(), []);
});

test('#102 photo-render identity: one per project generation, shared by two tabs, none before the project is stored', async () => {
  const w = clockWorld();
  const a = w.tab('render-a'), b = w.tab('render-b');
  const made = () => ({ secret: 'k'.repeat(43) + Math.random(), importId: 'i-' + Math.random() });
  assert.equal(await a.store.photoRenderIdentity('render-1', made), null, '還沒存好的草稿沒有身分');
  a.edit('render-1', livingRoom());
  await a.store.idle();
  const [one, two] = await Promise.all([a.store.photoRenderIdentity('render-1', made), b.store.photoRenderIdentity('render-1', made)]);
  assert.deepEqual([one.secret, one.importId], [two.secret, two.importId], '兩個分頁拿到同一把');
  const saved = await b.store.updatePhotoRenderIdentity('render-1', one.gen, () => ({ projectId: 'p_' + 'a'.repeat(22) }));
  assert.equal((await a.store.photoRenderIdentity('render-1', made)).projectId, saved.projectId);
  assert.equal(await a.store.updatePhotoRenderIdentity('render-1', 'old-gen', () => ({ projectId: 'x' })), null, '舊世代不能改');
  assert.equal(await a.store.photoRenderIdentity('render-1', made, 'old-gen'), null, '舊世代不能讀新案身分');
});

test('#102 photo-render images are referenced media: kept by expiry, required by a commit', async () => {
  const w = world();
  const a = tab(w, 'render-media', { orphanAfterMs: 0, now: () => 1000 });
  await a.store.saveMedia({ id: 'render-img', blob: new Blob(['x'], { type: 'image/jpeg' }), mime: 'image/jpeg', size: 1, at: 0 });
  a.edit('render-2', livingRoom({ spaces: [{ id: 'r1', name: '客廳', photos: [], photoRenders: [{ requestId: 'q', mediaId: 'render-img' }] }] }));
  await a.store.idle();
  assert.ok(await a.store.readMedia('render-img'), 'saved');
  assert.ok(await a.store.read('render-2'), 'committed');
  await a.store.saveMedia({ id: 'orphan-img', blob: new Blob(['y'], { type: 'image/jpeg' }), mime: 'image/jpeg', size: 1, at: 0 });
  await a.store.expire();
  assert.ok(await a.store.readMedia('render-img'), '有引用的效果圖不會被清掉');
  assert.equal(await a.store.readMedia('orphan-img'), undefined, '沒有引用的才清掉');
});

const renderSource = {id: 'source-photo', blob: new Blob(['original'], {type:'image/jpeg'}), at:0};
const finishedRender = (mediaId) => ({requestId: 'done', sourceMediaId: renderSource.id, styleId: '霧灰', createdAt: 20, mediaId});
const resultMedia = (id) => ({id, blob: new Blob(['rendered'], {type:'image/jpeg'}), at:0});
const photoDesign = (w = 4) => ({spaces:[{id:'living', w, photos:[{mediaId:renderSource.id}]}]});
async function seedPhotoDesign() {
  const w = clockWorld();
  const a = w.tab('render-A'), b = w.tab('render-B');
  await a.store.saveMedia(renderSource);
  a.edit('photo-home', photoDesign());
  await a.store.idle();
  const {gen, rev} = await a.store.read('photo-home');
  return {w, a, b, gen, rev};
}

for (const order of ['edit first', 'render first']) {
  test(`#102 photo attachment and a second tab's design edit share one project (${order})`, async () => {
    const {w, a, b, gen, rev} = await seedPhotoDesign();
    const edit = async () => { b.edit('photo-home', photoDesign(5.91), rev); await b.store.idle(); };
    const attach = () => a.store.attachPhotoRender('photo-home', gen, 'living', finishedRender('rendered'), resultMedia('rendered'));
    if (order === 'edit first') await edit();
    const attached = await attach();
    assert.equal((await b.store.read('photo-home')).rev, order === 'edit first' ? rev + 1 : rev);
    if (order === 'render first') await edit();

    assert.equal(w.backend.state.projects.size, 1);
    const committed = await b.store.read('photo-home');
    assert.equal(committed.rev, rev + 1);
    assert.deepEqual(committed.draft, photoDesign(5.91));
    assert.deepEqual(committed.photoRenders, [attached]);
    assert.equal(await (await b.store.readMedia('rendered')).blob.text(), 'rendered');
    assert.equal(await (await b.store.readMedia(renderSource.id)).blob.text(), 'original');
  });
}

test('#102 simultaneous saves of one result keep one media record and can repair its missing bytes', async () => {
  const {w, a, b, gen} = await seedPhotoDesign();
  const attach = (tab, id) => tab.store.attachPhotoRender('photo-home', gen, 'living', finishedRender(id), resultMedia(id));
  w.backend.rejectBlobs = true;
  const [one, two] = await Promise.all([attach(a, 'result-a'), attach(b, 'result-b')]);
  assert.deepEqual(two, one);
  assert.equal(w.backend.state.media.size, 2, 'original and only one generated image');
  assert.deepEqual((await b.store.read('photo-home')).photoRenders, [one]);
  await a.store.discardMedia(one.mediaId);
  assert.deepEqual(await attach(b, 'replacement'), one, 'the old reference is repaired in place');
  assert.equal(await (await b.store.readMedia(one.mediaId)).blob.text(), 'rendered');
  assert.equal(await b.store.readMedia('replacement'), undefined);
  await b.store.expire();
  assert.ok(await b.store.readMedia(one.mediaId), 'the sidecar retains its media through cleanup');
});

test('#102 the result transaction rolls back fully and can be retried after a lost acknowledgment', async () => {
  const {w, a, b, gen, rev} = await seedPhotoDesign();
  const attach = (tab, id) => tab.store.attachPhotoRender('photo-home', gen, 'living', finishedRender(id), resultMedia(id));
  w.backend.gate = event => { if (event === 'before-commit') throw new Error('no storage'); };
  await assert.rejects(attach(a, 'unsaved'), /no storage/);
  assert.equal((await b.store.read('photo-home')).photoRenders, undefined);
  assert.equal(await b.store.readMedia('unsaved'), undefined);

  w.backend.gate = event => { if (event === 'after-commit') throw new Error('lost response'); };
  await assert.rejects(attach(a, 'committed'), /lost response/);
  w.backend.gate = null;
  const retried = await attach(b, 'duplicate');
  assert.equal(retried.mediaId, 'committed');
  assert.equal((await b.store.read('photo-home')).rev, rev);
  assert.deepEqual((await b.store.read('photo-home')).photoRenders, [retried]);
  assert.equal(await b.store.readMedia('duplicate'), undefined);
});

test('#102 removed rooms and expired generations cannot receive results, and deleted credentials are not recreated', async () => {
  const {w, a, b, gen, rev} = await seedPhotoDesign();
  const make = () => ({secret: 'test-only-secret', importId:'test-import'});
  const identity = await a.store.photoRenderIdentity('photo-home', make, gen);
  const attach = (observedGen, room, entry = finishedRender('result-img')) =>
    a.store.attachPhotoRender('photo-home', observedGen, room, entry, resultMedia(entry.mediaId));

  assert.equal(await attach('wrong-gen', 'living'), null);
  assert.equal(await attach(gen, 'other-room'), null);
  assert.equal(await attach(gen, 'living', {...finishedRender('result-img'), sourceMediaId:'unrelated-photo'}), null);
  assert.equal(await attach(gen, 'living', finishedRender(renderSource.id)), null, 'a colliding media id cannot overwrite the original');
  assert.equal(await (await a.store.readMedia(renderSource.id)).blob.text(), 'original');
  assert.ok(await attach(gen, 'living'));
  b.edit('photo-home', {spaces:[]}, rev);
  await b.store.idle();
  assert.deepEqual((await a.store.read('photo-home')).photoRenders, []);
  assert.equal(await attach(gen, 'living'), null);
  await b.store.expire();
  assert.equal(await b.store.readMedia('result-img'), undefined);

  w.time += KEEP_MS;
  assert.equal(await a.store.photoRenderIdentity('photo-home', make, gen), null);
  assert.equal(await a.store.updatePhotoRenderIdentity('photo-home', gen, () => ({projectId:'not-saved'})), null);
  assert.deepEqual(await b.store.expire(), ['photo-home']);
  assert.equal(w.backend.state.meta.has(identity.key), false);
  assert.equal(await attach(gen, 'living'), null);
  const next = w.tab('render-next');
  next.edit('photo-home', photoDesign(7));
  await next.store.saveMedia(renderSource);
  await next.store.retry();
  const reloaded = await next.store.read('photo-home');
  assert.notEqual(reloaded.gen, gen);
  assert.equal(await next.store.photoRenderIdentity('photo-home', make, gen), null);
  assert.equal(await attach(gen, 'living'), null);
});

const original = (id, mime, data) => ({id, mime, blob:new Blob([new Uint8Array(data)], {type:mime}), at:20000});
const readBytes = async (store, id) => [...new Uint8Array(await (await store.readMedia(id)).blob.arrayBuffer())];
const sourcePlan = (mediaId, name = '整戶原圖.png') => ({mediaId, name, rooms:3});
const sourcePhoto = (mediaId, name = '書房.jpg') => ({mediaId, name, analysis:{room:'書房'}});
const backupSource = (id, draft, media) => ({id, name:'我的整戶空間', draft, media, kind:'file', explicit:true});

test('a restored original cannot claim another project’s missing generated image', async () => {
  const {a, b, gen} = await seedPhotoDesign();
  const generated = 'missing-result';
  assert.ok(await a.store.attachPhotoRender('photo-home', gen, 'living', finishedRender(generated), resultMedia(generated)));
  await a.store.discardMedia(generated);

  const incoming = backupSource('other-home', {spaces:[{id:'study', photos:[sourcePhoto(generated)]}]},
    [{id:generated, mime:'image/jpeg', data:'b3JpZ2luYWw='}]);
  const [{result}] = await b.store.importSources([incoming]);
  const imported = await b.store.read(result.projectId);
  const originalId = imported.draft.spaces[0].photos[0].mediaId;
  assert.notEqual(originalId, generated);
  assert.equal(await (await b.store.readMedia(originalId)).blob.text(), 'original');
  assert.equal(await b.store.readMedia(generated), undefined);

  const repaired = await a.store.attachPhotoRender('photo-home', gen, 'living', finishedRender('retry-result'), resultMedia('retry-result'));
  assert.equal(repaired.mediaId, generated);
  assert.equal(await (await a.store.readMedia(generated)).blob.text(), 'rendered');
  assert.equal(await (await b.store.readMedia(originalId)).blob.text(), 'original');
});

test('a rescue file covers queued plan bytes and stored photos, restores atomically, and supports replacing its source', async () => {
  const from = world(), author = tab(from, 'from').store;
  const photo = original('sourced-photo', 'image/jpeg', [9,0,1,254,255]);
  const floorPlan = original('sourced-plan', 'image/png', [137,80,78,71,42,255]);
  from.backend.rejectBlobs = true;
  await author.saveMedia(photo);
  const initial = livingRoom({spaces:[{photos:[sourcePhoto(photo.id)], activePhotoId:photo.id}]});
  author.submit({opId:'photo-saved', name:'整戶', projectId:'import-layout', draft:initial});
  await author.idle();
  const stored = await author.read('import-layout');
  const scope = {projectId:stored.id, gen:stored.gen, rev:stored.rev};
  const draft = {...initial, wholePlan:sourcePlan(floorPlan.id)};
  from.backend.mediaQuotaFor = new Set([floorPlan.id]);
  const op = {opId:'with-plan', name:'整戶', ...scope, baseRev:scope.rev, draft};
  author.submit(op, {media:[floorPlan]});
  await author.idle();
  assert.deepEqual(author.unsaved(), [op]);
  assert.equal(await author.readMedia(floorPlan.id), undefined);

  const {media, missingMedia} = await author.backupMedia(draft, scope);
  assert.deepEqual(missingMedia, []);
  assert.deepEqual(media.map(({id, mime}) => [id, mime]), [[floorPlan.id, 'image/png'], [photo.id, 'image/jpeg']]);
  const delivered = JSON.parse(JSON.stringify(backupSource(op.projectId, draft, media)));
  const to = world(), receiver = tab(to, 'to').store;
  to.backend.rejectBlobs = true; // Exercise the IndexedDB bytes fallback on the same rescue transaction.
  to.backend.mediaQuotaFor = new Set([photo.id]); // First file was written in the transaction, and must roll back.
  assert.equal((await receiver.importSources([delivered]))[0].failed, true);
  assert.equal(await receiver.read(op.projectId), null);
  assert.equal(await receiver.readMedia(floorPlan.id), undefined);
  assert.equal(to.backend.state.imports.size, 0);
  to.backend.mediaQuotaFor.clear();
  assert.deepEqual((await receiver.importSources([delivered]))[0].result, {projectId:op.projectId});
  const restored = await receiver.read(op.projectId);
  assert.deepEqual(restored.draft, draft);
  assert.deepEqual(await readBytes(receiver, floorPlan.id), [137,80,78,71,42,255]);
  assert.deepEqual(await readBytes(receiver, photo.id), [9,0,1,254,255]);
  assert.ok(to.backend.state.media.get(floorPlan.id).bytes instanceof ArrayBuffer);

  const replacement = original('new-plan', 'application/pdf', [37,80,68,70,0,255]);
  const edited = {...restored.draft, wholePlan:sourcePlan(replacement.id, '補傳原圖.pdf')};
  receiver.submit({opId:'replace', name:restored.name, projectId:op.projectId, baseRev:restored.rev, draft:edited}, {media:[replacement]});
  await receiver.idle();
  const reopened = tab(to, 'reopened').store;
  assert.deepEqual((await reopened.read(op.projectId)).draft.wholePlan, {mediaId:replacement.id, name:'補傳原圖.pdf', rooms:3});
  assert.deepEqual(await readBytes(reopened, replacement.id), [37,80,68,70,0,255]);
});

test('a partial rescue gives explicit filenames for unavailable or oversize media and reads all smaller originals', async () => {
  const w = world(), a = tab(w, 'a').store;
  const oversize = {id:'too-big', at:0, mime:'image/png', blob:new Blob([new Uint8Array(32 * 1024 * 1024 + 1)], {type:'image/png'})};
  const good = original('included', 'image/jpeg', [0,24,255]);
  for (const rec of [oversize, good]) await a.saveMedia(rec);
  const draft = livingRoom({wholePlan:sourcePlan(oversize.id, '大圖.png'), spaces:[{photos:[
    sourcePhoto('old-id', '遺失原圖.jpg'), sourcePhoto(good.id, '可用原圖.jpg'),
  ]}]});
  const project = backupSource('partial', draft);
  await seedLegacyBackups(w, [project]);
  const {gen, rev} = await a.read(project.id);
  const scope = {projectId:project.id, gen, rev};
  const exported = await a.backupMedia(draft, scope);
  assert.deepEqual(exported.media.map(({id}) => id), [good.id]);
  assert.deepEqual(exported.missingMedia, [
    {id:oversize.id, name:'大圖.png', kind:'plan'},
    {id:'old-id', name:'遺失原圖.jpg', kind:'photo'},
  ]);
  w.backend.fail = true;
  assert.deepEqual((await a.backupMedia(draft, scope)).missingMedia.map(({id}) => id), ['too-big','old-id','included']);
});

test('missing originals with empty names have useful labels in the backup and on import', async () => {
  const first = tab(world(), 'first').store;
  const draft = livingRoom({wholePlan:sourcePlan('missing-plan', ''), spaces:[{photos:[
    sourcePhoto('missing-photo', '   '),
  ]}]});
  const rescued = await first.backupMedia(draft, {projectId:'pending', rev:0});
  assert.deepEqual(rescued.missingMedia.map(({name}) => name), ['整戶原圖','空間照片']);
  const second = tab(world(), 'second').store;
  const [restored] = await second.importSources([backupSource('new', draft, rescued.media)]);
  assert.deepEqual(restored.result.missingMedia, rescued.missingMedia);
});

test('legacy backup warns about absent originals and a later media-bearing backup repairs the same project', async () => {
  const w = world(), a = tab(w, 'a').store;
  const draft = livingRoom({wholePlan:sourcePlan('legacy-plan'), spaces:[{photos:[sourcePhoto('legacy-photo')]}]});
  const legacy = backupSource('demo-legacy', draft);
  const [first] = await a.importSources([legacy]);
  assert.equal(first.result.projectId, legacy.id);
  assert.deepEqual(first.result.missingMedia, [
    {id:'legacy-plan', name:'整戶原圖.png', kind:'plan'},
    {id:'legacy-photo', name:'書房.jpg', kind:'photo'},
  ]);
  const repaired = {...legacy, media:[{id:'legacy-plan', mime:'image/png', data:'AP8='}]};
  const [again] = await a.importSources([repaired]);
  assert.deepEqual(again.result, {projectId:legacy.id, repeated:true, missingMedia:[{id:'legacy-photo', name:'書房.jpg', kind:'photo'}]});
  assert.equal(w.backend.state.projects.size, 1);
  assert.deepEqual(await readBytes(a, 'legacy-plan'), [0,255]);
  assert.deepEqual((await a.read(legacy.id)).draft, draft);
});

test('an incoming backup does not overwrite a colliding original, including when imported again', async () => {
  const w = world(), a = tab(w, 'a').store;
  const existing = original('collision', 'image/jpeg', [11,22,33]);
  await a.saveMedia(existing);
  const draft = livingRoom({spaces:[{photos:[sourcePhoto(existing.id)], activePhotoId:existing.id, photoApplied:{room:existing.id}}]});
  const incoming = backupSource('new-project', draft, [{id:existing.id, mime:'image/jpeg', data:'bG9jYWw='}]);
  const [first] = await a.importSources([incoming]);
  const space = (await a.read(first.result.projectId)).draft.spaces[0];
  const imported = space.photos[0].mediaId;
  assert.notEqual(imported, existing.id);
  assert.equal(space.activePhotoId, imported);
  assert.equal(space.photoApplied.room, imported);
  assert.equal(await (await a.readMedia(imported)).blob.text(), 'local');
  assert.deepEqual(await readBytes(a, existing.id), [11,22,33]);

  const [again] = await a.importSources([{...incoming, media:[{...incoming.media[0], data:'b3ZlcndyaXRl'}]}]);
  assert.equal(again.result.repeated, true);
  assert.deepEqual(await readBytes(a, existing.id), [11,22,33]);
  assert.equal(await (await a.readMedia(imported)).blob.text(), 'local');
  assert.equal(w.backend.state.projects.size, 1);
  assert.equal(w.backend.state.media.size, 2);
});

test('another backup cannot claim an id whose original is missing from a previously imported project', async () => {
  const w = world(), author = tab(w, 'a').store;
  const mediaId = 'same-photo';
  const draft = name => livingRoom({spaces:[{
    name, photos:[sourcePhoto(mediaId, name + '.jpg')], activePhotoId:mediaId, photoApplied:{room:mediaId},
  }]});
  const partial = backupSource('P1', draft('第一間'));
  assert.deepEqual((await author.importSources([partial]))[0].result, {
    projectId:partial.id, missingMedia:[{id:mediaId, name:'第一間.jpg', kind:'photo'}],
  });
  assert.equal(await author.readMedia(mediaId), undefined);

  const separate = backupSource('P2', draft('第二間'), [{id:mediaId, mime:'image/jpeg', data:'AgI='}]);
  const reopened = tab(w, 'b').store;
  assert.deepEqual((await reopened.importSources([separate]))[0].result, {projectId:separate.id});
  const project = await reopened.read(separate.id);
  const otherPhoto = project.draft.spaces[0].photos[0];
  assert.notEqual(otherPhoto.mediaId, mediaId);
  assert.equal(otherPhoto.name, '第二間.jpg');
  assert.equal(project.draft.spaces[0].photoApplied.room, otherPhoto.mediaId);
  assert.deepEqual(await readBytes(reopened, otherPhoto.mediaId), [2,2]);
  assert.equal(await reopened.readMedia(mediaId), undefined);

  const completed = {...partial, media:[{id:mediaId, mime:'image/jpeg', data:'AQE='}]};
  assert.deepEqual((await reopened.importSources([completed]))[0].result, {projectId:partial.id, repeated:true});
  assert.deepEqual(await readBytes(reopened, mediaId), [1,1]);
  assert.deepEqual(await readBytes(reopened, otherPhoto.mediaId), [2,2]);
  assert.deepEqual((await reopened.read(partial.id)).draft, partial.draft);
  const {gen,rev} = await reopened.read(partial.id);
  assert.deepEqual((await reopened.backupMedia(partial.draft, {projectId:partial.id,gen,rev})).media, completed.media);
});

test('adding a missing file from a second backup uses the alias instead of overwriting a foreign original', async () => {
  const w = world(), a = tab(w, 'a').store;
  const record = original('foreign', 'image/png', [7,7,7]);
  await a.saveMedia(record);
  const draft = livingRoom({wholePlan:sourcePlan(record.id)});
  const old = backupSource('restorable', draft);
  const [first] = await a.importSources([old]);
  const alias = (await a.read(old.id)).draft.wholePlan.mediaId;
  assert.notEqual(alias, record.id);
  assert.deepEqual(first.result.missingMedia, [{id:alias, name:'整戶原圖.png', kind:'plan'}]);
  const newer = {...old, media:[{id:record.id, mime:record.mime, data:'AAEC'}]};
  assert.deepEqual((await a.importSources([newer]))[0].result, {projectId:old.id, repeated:true});
  assert.deepEqual(await readBytes(a, alias), [0,1,2]);
  assert.deepEqual(await readBytes(a, record.id), [7,7,7]);
});

test('relinking legacy originals repairs their same references without overwriting another tab', async () => {
  const w = world(), a = tab(w, 'a').store, b = tab(w, 'b').store;
  const plan = 'relink-plan', photo = 'relink-photo';
  const draft = livingRoom({wholePlan:sourcePlan(plan, '整戶.pdf'), spaces:[{
    photos:[sourcePhoto(photo)], activePhotoId:photo, photoApplied:{room:photo},
  }]});
  const id = 'legacy-relink';
  await a.importSources([backupSource(id, draft)]);
  const old = await a.read(id);

  const pdf = new File([[37,80,68,70].map(byte => String.fromCharCode(byte)).join('')], '原圖.pdf');
  const jpg = original(photo, 'image/jpeg', [1,2,253]).blob;
  assert.equal(await a.repairMedia(id, photo, pdf), 'invalid');
  assert.equal(await a.repairMedia(id, 'unknown-id', jpg), 'invalid');
  assert.equal(await a.repairMedia('wrong-project', photo, jpg), 'invalid');
  assert.equal(await a.repairMedia(id, photo, new Blob([], {type:'image/jpeg'})), 'invalid');
  assert.equal(await a.repairMedia(id, photo, new Blob(['<svg/>'], {type:'image/svg+xml'})), 'invalid');
  assert.equal(await a.readMedia(photo), undefined);

  w.backend.mediaQuotaFor = new Set([plan]);
  assert.equal(await a.repairMedia(id, plan, pdf), 'unavailable');
  assert.equal(await a.readMedia(plan), undefined);
  w.backend.mediaQuotaFor.clear();
  assert.equal(await a.repairMedia(id, plan, pdf), 'restored');
  assert.equal((await b.readMedia(plan)).blob.type, 'application/pdf');
  assert.deepEqual(await readBytes(b, plan), [37,80,68,70]);

  w.backend.rejectBlobs = true;
  const other = original(photo, 'image/jpeg', [0,8,0]).blob;
  assert.deepEqual(await Promise.all([a.repairMedia(id, photo, jpg), b.repairMedia(id, photo, other)]), ['restored','present']);
  assert.deepEqual(await readBytes(b, photo), [1,2,253]);
  assert.ok(w.backend.state.media.get(photo).bytes instanceof ArrayBuffer);
  assert.deepEqual(await b.read(id), old);
  assert.deepEqual((await b.backupMedia(draft, {projectId:old.id,gen:old.gen,rev:old.rev})).missingMedia, []);
});

async function seedLegacyBackups(w, sources) {
  // The old importer stored references and receipts without checking media collisions or storing aliases.
  await w.backend.tx('readwrite', async tx => {
    for (const source of sources) {
      const key = importKeyOf(waitingSourceId(source));
      const gen = 'import:' + key + '@1';
      await tx.put('projects', {id:source.id, name:source.name, draft:source.draft, rev:1, gen, origin:{kind:'file'}, claimed:true});
      await tx.put('imports', {key, projectId:source.id, gen});
    }
  });
}

const sharedLegacySource = id => backupSource(id, livingRoom({
  wholePlan:sourcePlan('legacy-common-plan', id + '.png'),
  homeModel:{schema:'homemodel/1', rooms:[{id:'study', polygon:[[0,0],[3,0],[3,3],[0,3]]}]},
  spaces:[{id:'study', name:id, photos:[sourcePhoto('legacy-common-photo', id + '.jpg')],
    activePhotoId:'legacy-common-photo', photoApplied:{room:'legacy-common-photo'}}],
}));

for (const firstMethod of ['file picker', 'v2 backup']) {
  test(`after upgrade, ${firstMethod} restores only its own old attachment; another project remains missing`, async () => {
    const w = world();
    const left = sharedLegacySource('甲案'), right = sharedLegacySource('乙案');
    await seedLegacyBackups(w, [left, right]);
    const a = tab(w, 'a').store, b = tab(w, 'b').store;
    w.backend.rejectBlobs = true;
    const contents = [
      {id:'legacy-common-plan', mime:'image/png', data:'AQI='},
      {id:'legacy-common-photo', mime:'image/jpeg', data:'AQM='},
    ];
    const restoredSource = {...left, media:contents};
    const legacyBefore = await a.importSources([left]);
    assert.equal(legacyBefore[0].result.missingMedia.length, 2);

    const restoreLeft = () => firstMethod === 'file picker'
      ? a.repairMedia(left.id, 'legacy-common-plan', original('ignored', 'image/png', [1,2]).blob)
      : a.importSources([restoredSource]);
    w.backend.gate = at => { if (at === 'before-commit') throw new DOMException('Storage quota', 'QuotaExceededError'); };
    const failed = await restoreLeft();
    if (firstMethod === 'file picker') assert.equal(failed, 'unavailable');
    else assert.equal(failed[0].failed, true);
    w.backend.gate = null;
    assert.deepEqual((await a.read(left.id)).draft, left.draft);
    assert.equal(w.backend.state.media.size, 0);
    const restored = await restoreLeft();
    if (firstMethod === 'file picker') {
      assert.equal(restored, 'restored');
      // The existing-import path independently isolates the still shared, still missing photo.
      assert.deepEqual((await a.importSources([restoredSource]))[0].result, {projectId:left.id, repeated:true});
    } else {
      assert.deepEqual(restored[0].result, {projectId:left.id,repeated:true});
    }

    const stored = await a.read(left.id);
    assert.equal(stored.id, left.id);
    assert.equal(stored.gen, w.backend.state.imports.get(importKeyOf(waitingSourceId(left))).gen);
    assert.equal(stored.rev, firstMethod === 'file picker' ? 3 : 2, 'one revision for each transaction that rewrites a reference');
    assert.deepEqual(stored.draft.homeModel, left.draft.homeModel);
    assert.equal(stored.draft.wholePlan.name, left.draft.wholePlan.name);
    const storedPlan = stored.draft.wholePlan.mediaId, storedPhoto = stored.draft.spaces[0].photos[0].mediaId;
    assert.notEqual(storedPlan, 'legacy-common-plan');
    assert.notEqual(storedPhoto, 'legacy-common-photo');
    assert.equal(stored.draft.spaces[0].activePhotoId, storedPhoto);
    assert.equal(stored.draft.spaces[0].photoApplied.room, storedPhoto);
    assert.deepEqual(await readBytes(b, storedPlan), [1,2]);
    assert.deepEqual(await readBytes(b, storedPhoto), [1,3]);
    assert.equal(await b.readMedia('legacy-common-plan'), undefined);
    assert.equal(await b.readMedia('legacy-common-photo'), undefined);
    assert.deepEqual((await b.read(right.id)).draft, right.draft, 'the second project still links to its own missing originals');
    assert.equal((await b.importSources([right]))[0].result.missingMedia.length, 2);

    const completeRight = {...right, media:[{...contents[0],data:'BAI='}, {...contents[1],data:'BAM='}]};
    assert.deepEqual((await b.importSources([completeRight]))[0].result, {projectId:right.id,repeated:true});
    assert.deepEqual(await readBytes(b, 'legacy-common-plan'), [4,2]);
    assert.deepEqual(await readBytes(b, 'legacy-common-photo'), [4,3]);
    assert.deepEqual((await a.importSources([restoredSource]))[0].result, {projectId:left.id,repeated:true});
    assert.equal(await a.repairMedia(left.id, 'legacy-common-plan', original('ignored','image/png',[8,8]).blob), 'present');
    assert.deepEqual(await readBytes(b, storedPlan), [1,2]);
    assert.deepEqual((await b.read(right.id)).draft, right.draft);
    assert.equal(w.backend.state.projects.size, 2);
  });
}

test('an original backup receipt follows later repairs of an already aliased attachment', async () => {
  const w = world(), a = tab(w, 'a').store;
  const file = sharedLegacySource('receipt');
  const raw = file.draft.wholePlan.mediaId, firstAlias = 'already-aliased';
  const opened = remapMediaRefs(file.draft, new Map([[raw, firstAlias]]));
  const key = importKeyOf(waitingSourceId(file));
  await seedLegacyBackups(w, [file, {...sharedLegacySource('legacy-other'), draft:opened}]);
  await w.backend.tx('readwrite', async tx => {
    const receipt = await tx.get('imports', key);
    await tx.put('imports', {...receipt, mediaAliases:[[raw, firstAlias]]});
    const project = await tx.get('projects', file.id);
    await tx.put('projects', {...project, draft:opened});
  });

  const [completed] = await a.importSources([{...file,media:[{id:raw,mime:'image/png',data:'AP8='}]}]);
  const newRef = (await a.read(file.id)).draft.wholePlan.mediaId;
  assert.notEqual(newRef, firstAlias);
  assert.deepEqual(await readBytes(a, newRef), [0,255]);
  assert.equal(await a.readMedia(firstAlias), undefined);
  assert.equal(await a.readMedia(raw), undefined);
  assert.deepEqual(completed.result.missingMedia.map(({name}) => name), ['receipt.jpg']);
  const [sameFile] = await a.importSources([file]);
  assert.deepEqual(sameFile.result.missingMedia, completed.result.missingMedia);
  assert.equal(sameFile.result.projectId, file.id);
});

test('repair leaves valid shared originals, conflict copies and their revision readable', async () => {
  const w = world(), a = tab(w, 'a').store;
  const main = sharedLegacySource('main');
  const sibling = {...sharedLegacySource('sibling'), draft:main.draft};
  await seedLegacyBackups(w, [main, sibling]);
  await w.backend.tx('readwrite', async tx => {
    const record = await tx.get('projects', sibling.id);
    await tx.put('projects', {...record, origin:{kind:'conflict',of:main.id}});
  });
  const photo = original('legacy-common-photo','image/jpeg',[91]);
  await a.saveMedia(photo);
  assert.equal(await a.repairMedia(main.id, photo.id, original('other','image/jpeg',[92]).blob), 'present');
  assert.equal((await a.read(main.id)).rev, 1);
  assert.equal((await a.read(sibling.id)).rev, 1);
  assert.deepEqual((await a.read(sibling.id)).draft, main.draft);
  assert.deepEqual(await readBytes(a, photo.id), [91]);
});

test('queued edits from before a repaired alias keep their own original after creating a conflict copy', async () => {
  const w = world(), a = tab(w, 'a').store, b = tab(w, 'b').store;
  const left = sharedLegacySource('left');
  await seedLegacyBackups(w, [left, sharedLegacySource('right')]);
  const id = 'legacy-common-plan';
  const older = await b.read(left.id);
  assert.equal(await a.repairMedia(left.id, id, original('ignored','image/png',[8,4]).blob), 'restored');
  const repairedPlan = (await a.read(left.id)).draft.wholePlan.mediaId;
  assert.notEqual(repairedPlan, id);
  const first = {opId:'stale-1', projectId:left.id, name:left.name, at:2, baseRev:older.rev, draft:{...older.draft,note:'第一筆'}};
  const second = {...first, opId:'stale-2', parent:first.opId, draft:{...first.draft,note:'第二筆'}};
  b.submit(first);
  b.submit(second);
  await b.idle();
  const resolution = await b.resultOf(second.opId);
  assert.ok(resolution);
  assert.notEqual(resolution.projectId, left.id);
  assert.equal(remapMediaRefs(older.draft, new Map(resolution.mediaAliases)).wholePlan.mediaId, repairedPlan);
  const copy = await b.read(resolution.projectId);
  assert.equal(copy.draft.note, '第二筆');
  assert.equal(copy.draft.wholePlan.mediaId, repairedPlan);
  assert.deepEqual(await readBytes(b, repairedPlan), [8,4]);
  assert.equal(await b.readMedia(id), undefined);
});

test('an unsaved stale tab exports its own repaired original and keeps its uncommitted style, never the other project’s bytes', async () => {
  const w = world(), a = tab(w, 'stale').store, b = tab(w, 'live').store;
  const left = sharedLegacySource('甲案'), right = sharedLegacySource('乙案');
  const photoId = 'legacy-common-photo';
  await seedLegacyBackups(w, [left, right]);
  const {id, gen, rev, draft} = await a.read(left.id);
  const scope = {projectId:id, gen, rev};
  const local = {...draft, style:'霧灰'};
  const op = {opId:'stale-style', ...scope, baseRev:rev, name:left.name, draft:local};
  w.local.full = true;
  w.backend.gate = stage => { if (stage === 'before-commit') throw new DOMException('Storage quota','QuotaExceededError'); };
  a.submit(op);
  await a.idle();
  assert.deepEqual(a.unsaved(), [op]);
  w.backend.gate = null;

  assert.equal(await b.repairMedia(left.id, photoId, original('unused','image/jpeg',[1,10,1]).blob), 'restored');
  await b.importSources([{...right, media:[{id:photoId, mime:'image/jpeg', data:'AgoC'}]}]);
  assert.deepEqual(await readBytes(a, photoId), [2,10,2], 'the raw ID now belongs to the second project');

  let transactions = 0;
  const backend = {tx(mode, body) { if (mode === 'readonly') transactions++; return w.backend.tx(mode, body); }};
  const exporter = createDraftStore({backend,local:w.local});
  const backup = await exporter.backupMedia(local, scope);
  assert.equal(transactions, 1, 'the aliases, ownership, and attachment bytes come from one readonly transaction');
  assert.equal(backup.draft.style, '霧灰');
  assert.deepEqual(backup.draft.homeModel, draft.homeModel);
  const correctedId = backup.draft.spaces[0].photos[0].mediaId;
  assert.notEqual(correctedId, photoId);
  assert.equal(backup.draft.spaces[0].activePhotoId, correctedId);
  assert.equal(backup.draft.spaces[0].photoApplied.room, correctedId);
  assert.deepEqual(backup.media, [{id:correctedId,mime:'image/jpeg',data:'AQoB'}]);
  assert.deepEqual(backup.missingMedia.map(({kind}) => kind), ['plan']);
  const safe = await exporter.readProjectMedia(photoId, scope);
  assert.equal(safe.id, correctedId);
  assert.deepEqual([...new Uint8Array(await safe.blob.arrayBuffer())], [1,10,1]);
  assert.equal(transactions, 2);

  const clean = tab(world(), 'import').store;
  await clean.importSources([backupSource(left.id, backup.draft, backup.media)]);
  const opened = await clean.read(left.id);
  assert.equal(opened.draft.style,'霧灰');
  assert.equal(opened.draft.spaces[0].photos[0].name,'甲案.jpg');
  assert.deepEqual(await readBytes(clean,correctedId), [1,10,1]);
});

test('backup and photo reads require the exact generation or an exact recent revision when the generation is unknown', async () => {
  const w = world(), store = tab(w, 'a').store;
  const source = sharedLegacySource('reused');
  await seedLegacyBackups(w, [source]);
  const photoId = 'legacy-common-photo';
  await store.saveMedia(original(photoId,'image/jpeg',[7]));
  await store.saveMedia(original('unrelated-media','image/jpeg',[8]));
  const {gen, rev} = await store.read(source.id);
  const snapshots = [
    {projectId:source.id,gen:'wrong-generation',rev},
    {projectId:source.id,rev:rev - 1},
    {projectId:'unknown-project',gen,rev},
    {},
  ];
  for (const scope of snapshots) {
    assert.deepEqual((await store.backupMedia(source.draft, scope)).media, []);
    assert.equal(await store.readProjectMedia(photoId, scope), undefined);
  }
  const known = {projectId:source.id,gen,rev:rev - 1};
  assert.equal((await store.backupMedia(source.draft, known)).media[0].id, photoId);
  assert.equal((await store.backupMedia(source.draft, {projectId:source.id,rev})).media[0].id, photoId);
  const unowned = {...source.draft, spaces:[{photos:[sourcePhoto('unrelated-media')]}]};
  assert.deepEqual((await store.backupMedia(unowned, known)).media, []);
  assert.equal(await store.readProjectMedia('unrelated-media',known), undefined);
});

test('pending originals are only available to the project generation that queued them', async () => {
  const w = world(), a = tab(w, 'a').store;
  w.backend.fail = true;
  const mediaId = 'pending-photo';
  const draft = {spaces:[{photos:[sourcePhoto(mediaId)]}]};
  const older = {opId:'old',projectId:'A',gen:'A-old',baseRev:3,draft};
  const unrelated = {...older,opId:'unrelated',projectId:'B',gen:'B-current'};
  const taggedNew = {...older,opId:'known-next',gen:'A-new'};
  const noGen = {opId:'new-project',projectId:'new-project',baseRev:0,draft};
  const unrelatedRef = {...older,opId:'unexpected-attachment',draft:{spaces:[{photos:[]}]}};
  const operations = [older, unrelated, taggedNew, noGen, unrelatedRef];
  operations.forEach((op,index) => a.submit(op,{media:[original(mediaId,'image/jpeg',[index+1])]}));
  await a.idle();
  for (const [scope, expected] of [
    [{projectId:'A',gen:'A-old',rev:3},1],
    [{projectId:'B',gen:'B-current',rev:3},2],
    [{projectId:'A',gen:'A-new',rev:3},3],
    [{projectId:'new-project',rev:0},4],
    [{projectId:'A',gen:'A-unknown',rev:3},null],
    [{projectId:'A',rev:3},null],
  ]) {
    const captured = await a.backupMedia(draft, scope);
    const record = await a.readProjectMedia(mediaId, scope);
    if (expected === null) {
      assert.deepEqual(captured.media, []);
      assert.equal(record,undefined);
    } else {
      assert.equal(captured.media[0].data,btoa(String.fromCharCode(expected)));
      assert.deepEqual([...new Uint8Array(await record.blob.arrayBuffer())],[expected]);
    }
  }
});

test('queued originals move only with their own committed conflict copy', async () => {
  const w = world();
  await seed(w);
  const active = tab(w, 'active'), stale = tab(w, 'stale');
  const {id,gen,rev} = await stale.store.read('demo-1');
  active.edit(id,livingRoom({style:'靜謐橡木'}),rev);
  await active.store.idle();
  const staleEdit = {opId:'stale-room', projectId:id,gen,baseRev:rev,draft:livingRoom({style:'霧灰'})};
  const photo = original('copy-original','image/jpeg',[0,128,255]);
  const withPhoto = {...staleEdit, opId:'with-copy-original', parent:staleEdit.opId,
    draft:{...staleEdit.draft,spaces:[{photos:[sourcePhoto(photo.id)]}]}};
  w.backend.mediaQuotaFor = new Set([photo.id]);
  stale.store.submit(staleEdit);
  stale.store.submit(withPhoto,{media:[photo]});
  await stale.store.idle();
  const copy = stale.committed[0].result;
  assert.equal(copy.conflict,true);
  assert.notEqual(copy.projectId,id);
  assert.deepEqual(stale.store.unsaved(),[withPhoto]);
  const copyScope = {projectId:copy.projectId,gen:copy.gen,rev:copy.rev};
  const rescue = await stale.store.backupMedia(withPhoto.draft,copyScope);
  assert.equal(rescue.draft.style,'霧灰');
  assert.deepEqual(rescue.media,[{id:photo.id,mime:'image/jpeg',data:'AID/'}]);
  const parentScope = {projectId:id,gen,rev};
  assert.deepEqual((await stale.store.backupMedia(withPhoto.draft,parentScope)).media,[]);
  assert.equal(await stale.store.readProjectMedia(photo.id,parentScope),undefined);
  assert.ok((await stale.store.readProjectMedia(photo.id,copyScope)).blob);
});

test('files with unreferenced media, duplicate ids, invalid encoding, non-source MIME or oversized data are rejected', async () => {
  const w = world(), a = tab(w, 'a').store;
  const draft = livingRoom({spaces:[{photos:[sourcePhoto('valid')]}]});
  const media = {id:'valid', mime:'image/jpeg', data:'Zm9v'};
  for (const entries of [
    [{...media, id:'not-referenced'}],
    [media, media],
    [{...media, data:'=***'}],
    [{...media, mime:'image/svg+xml'}],
    [{...media, mime:'application/pdf'}],
    [{...media, data:'A'.repeat(4 * Math.ceil((32 * 1024 * 1024 + 1) / 3))}],
    null,
  ]) {
    const [invalid] = await a.importSources([backupSource('bad', draft, entries)]);
    assert.ok(invalid.invalidMedia);
  }
  assert.deepEqual(await a.readAll(), []);
  assert.equal(w.backend.state.media.size, 0);
  assert.equal(w.backend.state.imports.size, 0);
});
