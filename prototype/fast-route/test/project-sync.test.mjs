import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canonical, importBody, importProject, linkOf, newOwnerKey, ownerKey, readLinks, readProject, roomsForImport, roomsToApply,
  stateForServer, stateText, syncedRooms, unavailable, withLocalSketches, OWNER_KEY_STORAGE } from '../lib/project-sync.js';
import { emptyRoomState } from '../lib/edit-commands.js';

const memory = () => {
  const map = new Map();
  return { getItem: (k) => map.has(k) ? map.get(k) : null, setItem: (k, v) => map.set(k, String(v)), map };
};
const KEY = 'A'.repeat(43);
const SERVER = 'p_' + 'b'.repeat(22);
const IMPORT = '123e4567-e89b-42d3-a456-426614174000';
const room = (over = {}) => ({ id: 'sabc123', name: '客廳', space: '客廳', geometry: { w: 5.6, d: 4.7, h: 2.8 }, state: emptyRoomState(), ...over });
const reply = (status, body) => ({ status, json: async () => body });
const fetchSeq = (...answers) => {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init, body: init.body ? JSON.parse(init.body) : null });
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  return Object.assign(fn, { calls });
};

test('the owner key is 43 base64url characters from 32 random bytes, made once and kept', () => {
  const key = newOwnerKey();
  assert.match(key, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(Buffer.from(key, 'base64url').length, 32);
  const storage = memory();
  const first = ownerKey(storage);
  assert.equal(ownerKey(storage), first, 'the same key on every call');
  assert.equal(storage.getItem(OWNER_KEY_STORAGE), first);
  storage.setItem(OWNER_KEY_STORAGE, 'too-short');
  assert.notEqual(ownerKey(storage), 'too-short', 'a damaged key is replaced');
  assert.equal(ownerKey({ getItem: () => { throw new Error('blocked'); }, setItem: () => {} }), null, 'no storage, no key');
});

test('each local project keeps one importId, so a retry or a second tab reuses it', () => {
  const storage = memory();
  let n = 0;
  const uuid = () => ['123e4567-e89b-42d3-a456-42661417400' + n++][0];
  const a = linkOf(storage, 'demo-1', uuid);
  assert.equal(linkOf(storage, 'demo-1', uuid).importId, a.importId);
  assert.notEqual(linkOf(storage, 'demo-2', uuid).importId, a.importId);
  assert.deepEqual(Object.keys(readLinks(storage)), ['demo-1', 'demo-2']);
});

test('rooms the server does not take stay on this device; the rest keep their id as key', () => {
  const { rooms, skipped } = roomsForImport([
    room(),
    room({ id: 'sdef456', name: '儲藏室', space: '儲藏室' }),
    room({ id: 'Bad Id!', name: '主臥室和更衣間很長的名字超過十六字', space: '臥室', geometry: { w: 3.2, d: 3.4, h: 2.8, windowType: '半窗', extra: 1 } }),
    room({ id: 'stiny', space: '書房', geometry: { w: 1, d: 3, h: 2.8 } }),
    room({ id: 'sabc123', space: '餐廳', geometry: { w: 3, d: 3, h: 2.8, windowType: '' } }),
  ]);
  assert.deepEqual(skipped, ['sdef456', 'stiny']);
  assert.deepEqual(rooms.map((r) => r.key), ['sabc123', 'room-2', 'room-4-2'], 'odd and repeated ids get a stable key of their own');
  assert.equal([...rooms[1].name].length, 16);
  assert.deepEqual(rooms[1].geometry, { w: 3.2, d: 3.4, h: 2.8, windowType: '半窗' }, 'only fields the server knows');
  assert.deepEqual(rooms[2].geometry, { w: 3, d: 3, h: 2.8 }, 'an empty window type is left out');
  assert.equal(rooms[1].localId, 'Bad Id!');
  const body = importBody({ ownerKey: KEY, importId: IMPORT, name: '', meta: { style: 0 }, rooms });
  assert.equal(body.name, '我的家');
  assert.ok(body.rooms.every((r) => !('localId' in r)), 'the local id is not sent');
});

test('own-piece drawings go along only as small image data URLs; the read-back state gets them back', () => {
  const state = { ...emptyRoomState(), own: [
    { id: '1', w: 50, d: 50, h: 50, x: 0, z: 0, sketch: 'data:image/png;base64,AAAA' },
    { id: '2', w: 50, d: 50, h: 50, x: 1, z: 0, sketch: 'https://example.test/a.png' },
    { id: '3', w: 50, d: 50, h: 50, x: 1, z: 1, sketch: 'data:image/png;base64,' + 'A'.repeat(210 * 1024) },
  ] };
  const sent = stateForServer(state);
  assert.deepEqual(sent.own.map((p) => Boolean(p.sketch)), [true, false, false]);
  assert.equal(state.own[1].sketch, 'https://example.test/a.png', 'the page state is not changed');
  const fromServer = { ...emptyRoomState(), own: state.own.map(({ sketch, ...piece }) => ({ ...piece, x: 0.5 })) };
  const merged = withLocalSketches(fromServer, state);
  assert.deepEqual(merged.own.map((p) => p.sketch), state.own.map((p) => p.sketch), 'every drawing is kept on this device');
  assert.equal(merged.own[0].x, 0.5, 'the server position is taken');
});

test('canonical text ignores key order, as jsonb reorders keys', () => {
  assert.equal(canonical({ b: 1, a: { d: [1, { y: 2, x: 1 }], c: null } }), canonical({ a: { c: null, d: [1, { x: 1, y: 2 }] }, b: 1 }));
  assert.notEqual(canonical({ a: 1 }), canonical({ a: 2 }));
});

test('import: 201 saves; the request carries the bearer key, importId and only the agreed fields', async () => {
  const { rooms } = roomsForImport([room()]);
  const body = importBody({ ownerKey: KEY, importId: IMPORT, name: '客廳', meta: { style: 0, page: 'edit' }, rooms, clientBuild: 'abc' });
  const fetchFn = fetchSeq(reply(201, { project: { id: SERVER, name: '客廳' }, rooms: [{ key: 'sabc123', version: 1 }], dropped: [], adjusted: [] }));
  const result = await importProject({ fetchFn, body, decide: () => assert.fail('no question') });
  assert.equal(result.kind, 'saved');
  assert.equal(result.project.id, SERVER);
  const [call] = fetchFn.calls;
  assert.equal(call.url, '/api/projects');
  assert.equal(call.init.method, 'POST');
  assert.equal(call.init.headers.authorization, 'Bearer ' + KEY);
  assert.deepEqual(Object.keys(call.body).sort(), ['clientBuild', 'importId', 'meta', 'name', 'ownerKey', 'rooms']);
  assert.equal(call.body.importId, IMPORT);
});

test('import: a retry of the same import (200) is saved too', async () => {
  const body = importBody({ ownerKey: KEY, importId: IMPORT, name: 'x', rooms: roomsForImport([room()]).rooms });
  const result = await importProject({ fetchFn: fetchSeq(reply(200, { project: { id: SERVER }, rooms: [] })), body, decide: () => null });
  assert.equal(result.kind, 'saved');
  assert.equal(result.created, false);
});

test('import: no database, no API, offline or a gateway error leave the page saving here only', async () => {
  const body = importBody({ ownerKey: KEY, importId: IMPORT, name: 'x', rooms: [] });
  for (const answer of [
    reply(503, { error: { code: 'db_unavailable', message: '目前無法連線至資料庫，請稍後再試。' } }),
    reply(404, null), reply(502, null), new TypeError('Failed to fetch'), reply(201, null),
  ]) {
    assert.equal((await importProject({ fetchFn: fetchSeq(answer), body, decide: () => null })).kind, 'unavailable');
  }
});

test('import: other errors carry the server message as is', async () => {
  const body = importBody({ ownerKey: KEY, importId: IMPORT, name: 'x', rooms: [] });
  const result = await importProject({ fetchFn: fetchSeq(reply(413, { error: { code: 'too_large', message: '專案資料超過大小上限。' } })), body, decide: () => null });
  assert.deepEqual(result, { kind: 'error', status: 413, code: 'too_large', message: '專案資料超過大小上限。' });
});

const outside = (pieces) => reply(422, { error: { code: 'furniture_outside', message: '有家具超過一半在房間外，請選擇刪除或移回房間內。' }, pieces });
const pieces = [
  { room: 'sabc123', id: 'sofa', label: '沙發', outsideRatio: 0.6, removable: true },
  { room: 'sabc123', id: 'own:1', label: '你自己的家具', outsideRatio: 0.8, removable: true },
  { room: 'sabc123', id: 'tv', label: '電視櫃', outsideRatio: 0.7, removable: false },
];

test('furniture outside: 刪除 sends removeOutside for removable pieces and clamps the rest', async () => {
  const body = importBody({ ownerKey: KEY, importId: IMPORT, name: 'x', rooms: roomsForImport([room()]).rooms });
  const fetchFn = fetchSeq(outside(pieces), reply(201, { project: { id: SERVER }, rooms: [], adjusted: [{ room: 'sabc123', id: 'tv', from: { x: 9, z: 0 }, to: { x: 2.5, z: 0 } }] }));
  let asked;
  const result = await importProject({ fetchFn, body, decide: async (list) => { asked = list; return 'remove'; } });
  assert.deepEqual(asked, pieces, 'the homeowner sees every piece with its label');
  assert.equal(result.kind, 'saved');
  assert.deepEqual(fetchFn.calls[1].body.removeOutside, [{ room: 'sabc123', id: 'sofa' }, { room: 'sabc123', id: 'own:1' }]);
  assert.equal(fetchFn.calls[1].body.clampOutside, true, 'a piece that cannot be removed is moved back in');
  assert.equal(fetchFn.calls[1].body.importId, IMPORT, 'the same import');
  assert.deepEqual(result.removed, [{ room: 'sabc123', id: 'sofa' }, { room: 'sabc123', id: 'own:1' }]);
  assert.equal(result.adjusted.length, 1);
});

test('furniture outside: 移回房內 sends clampOutside only; closing the question writes nothing', async () => {
  const body = importBody({ ownerKey: KEY, importId: IMPORT, name: 'x', rooms: [] });
  const fetchFn = fetchSeq(outside(pieces), reply(201, { project: { id: SERVER }, rooms: [] }));
  assert.equal((await importProject({ fetchFn, body, decide: () => 'clamp' })).kind, 'saved');
  assert.equal(fetchFn.calls[1].body.clampOutside, true);
  assert.equal(fetchFn.calls[1].body.removeOutside, undefined);
  const declined = await importProject({ fetchFn: fetchSeq(outside(pieces)), body, decide: () => null });
  assert.equal(declined.kind, 'declined');
});

test('furniture outside: the question is asked at most twice, then it is an error', async () => {
  const body = importBody({ ownerKey: KEY, importId: IMPORT, name: 'x', rooms: [] });
  const result = await importProject({ fetchFn: fetchSeq(outside(pieces), outside(pieces), outside(pieces)), body, decide: () => 'clamp' });
  assert.equal(result.kind, 'error');
  assert.equal(result.code, 'furniture_outside');
});

test('read: GET with the owner key; a wrong key or gone project is an error, not a missing backend', async () => {
  const fetchFn = fetchSeq(reply(200, { project: { id: SERVER, name: 'x' }, rooms: [{ key: 'sabc123', state: emptyRoomState(), version: 1 }] }));
  const read = await readProject({ fetchFn, id: SERVER, ownerKey: KEY });
  assert.equal(read.kind, 'read');
  assert.equal(fetchFn.calls[0].url, '/api/projects?id=' + SERVER);
  assert.equal(fetchFn.calls[0].init.headers.authorization, 'Bearer ' + KEY);
  const gone = await readProject({ fetchFn: fetchSeq(reply(404, { error: { code: 'not_found', message: '找不到這個專案。' } })), id: SERVER, ownerKey: KEY });
  assert.equal(gone.kind, 'error');
  assert.equal(gone.code, 'not_found');
  assert.equal((await readProject({ fetchFn: fetchSeq(reply(503, {})), id: SERVER, ownerKey: KEY })).kind, 'unavailable');
  assert.equal((await readProject({ fetchFn: fetchSeq(), id: 'nope', ownerKey: KEY })).kind, 'error', 'a bad id is not sent');
});

test('reading back: only rooms unchanged here since the import take the server state', () => {
  const a = { ...emptyRoomState(), positions: { sofa: { x: 1, z: 0 } } };
  const b = emptyRoomState();
  const sent = roomsForImport([room({ id: 'sa', state: a }), room({ id: 'sb', space: '臥室', state: b }), room({ id: 'sc', space: '書房', state: b })]).rooms;
  const synced = syncedRooms(sent);
  const server = sent.map((r) => ({ key: r.key, state: { ...r.state, positions: { sofa: { x: 0.9, z: 0 } } }, version: 1 }));
  const moved = { ...b, positions: { bed: { x: 0.3, z: 0 } } };
  const local = { sa: stateText(a), sb: stateText(moved) };   // sb changed here, sc is gone here
  const apply = roomsToApply(server, synced, local);
  assert.deepEqual(apply.map((r) => [r.key, r.localId]), [['sa', 'sa']]);
  assert.deepEqual(apply[0].state.positions.sofa, { x: 0.9, z: 0 });
  assert.equal(roomsToApply(server, null, local).length, 0, 'nothing imported, nothing applied');
});

test('unavailable() tells a missing backend from a real answer', () => {
  assert.equal(unavailable({ status: 404, body: { error: { code: 'not_found' } } }), false);
  assert.equal(unavailable({ status: 400, body: { error: { code: 'invalid_request' } } }), false);
  assert.equal(unavailable({ status: 0, body: null }), true);
});
