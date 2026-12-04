// AD-107: the access key rides on every request to the shared API on another server, and only there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACCESS_KEY_STORAGE, ADMIN_KEY_HEADER, OWNER_KEY_HEADER, clearAccessKey, gatedHeaders, installAccessKey, readAccessKey,
  saveAccessKey, validAccessKey } from '../lib/access-key.js';

const memory = () => { const map = new Map(); return {getItem:k => map.get(k) ?? null, setItem:(k, v) => map.set(k, String(v)),
  removeItem:k => map.delete(k), map}; };
const KEY = 'ak_test_0123456789abcdefghij';
const API = 'https://api.example.test';
const BASE = 'https://site.example.test/wireframe/';

const GATE = {error:{code:'unauthorized', message:'API access is required.'}};
const OWNER_401 = {error:{code:'unauthorized', message:'請提供專案存取憑證。'}};
function fakeFetch(status = 200, body = status === 401 ? GATE : {}) {
  const seen = [];
  const target = {fetch:async (input, init = {}) => {
    seen.push({url:String(input?.url ?? input), headers:new Headers(init.headers ?? input?.headers)});
    return new Response(JSON.stringify(body), {status, headers:{'content-type':'application/json'}});
  }};
  return {target, seen};
}

test('a key is saved trimmed, read back, cleared; anything that cannot be a key is refused', () => {
  const store = memory();
  assert.equal(readAccessKey(store), '');
  assert.equal(saveAccessKey(store, '  ' + KEY + '\n'), true);
  assert.equal(store.getItem(ACCESS_KEY_STORAGE), KEY);
  assert.equal(readAccessKey(store), KEY);
  for (const bad of ['', 'short', 'has a space inside it 123', 'x'.repeat(600), '金鑰金鑰金鑰金鑰金鑰金鑰金鑰金鑰', null]) {
    assert.equal(validAccessKey(bad), false, String(bad));
    assert.equal(saveAccessKey(store, bad), false);
  }
  assert.equal(readAccessKey(store), KEY, 'a refused key leaves the saved one');
  clearAccessKey(store);
  assert.equal(readAccessKey(store), '');
  store.setItem(ACCESS_KEY_STORAGE, 'bad key');
  assert.equal(readAccessKey(store), '', 'a broken stored value reads as none');
  assert.equal(saveAccessKey({setItem:() => { throw new Error('QuotaExceededError'); }}, KEY), false);
  assert.equal(readAccessKey({getItem:() => { throw new Error('SecurityError'); }}), '');
});

test('the access key takes Authorization; the owner key moves to X-Project-Owner-Key, the admin key to X-Catalog-Admin-Key', () => {
  const owner = 'o'.repeat(43);
  const headers = gatedHeaders({authorization:'Bearer ' + owner, 'content-type':'application/json'}, KEY, '/api/projects');
  assert.equal(headers.get('authorization'), 'Bearer ' + KEY);
  assert.equal(headers.get(OWNER_KEY_HEADER), owner);
  assert.equal(headers.get('content-type'), 'application/json');
  for (const path of ['/api/room-edit', '/api/room-history', '/api/photo-render']) {
    assert.equal(gatedHeaders({authorization:'Bearer ' + owner}, KEY, path).get(OWNER_KEY_HEADER), owner, path);
  }
  const admin = gatedHeaders({authorization:'Bearer admin-secret-value'}, KEY, '/api/catalog-admin');
  assert.equal(admin.get('authorization'), 'Bearer ' + KEY);
  assert.equal(admin.get(ADMIN_KEY_HEADER), 'admin-secret-value', 'the catalogue admin key has its own header');
  assert.equal(admin.has(OWNER_KEY_HEADER), false);
  const plain = gatedHeaders(undefined, KEY);
  assert.equal(plain.get('authorization'), 'Bearer ' + KEY);
  assert.equal(plain.has(OWNER_KEY_HEADER), false);
});

test('requests to the API origin carry the key; this site and other hosts never do', async () => {
  const store = memory(); saveAccessKey(store, KEY);
  const {target, seen} = fakeFetch();
  installAccessKey({origin:API, storage:store, target, base:BASE});
  await target.fetch(API + '/api/catalog', {cache:'no-cache'});
  await target.fetch(new URL(API + '/api/catalog-asset?model=sofa.glb'));
  await target.fetch(new Request(API + '/api/projects?id=p1', {headers:{authorization:'Bearer ' + 'o'.repeat(43)}}));
  await target.fetch('/api/curate-space', {method:'POST'});
  await target.fetch('./fast-route/assets/models/sofa.glb');
  await target.fetch('https://elsewhere.example.test/api/catalog');
  assert.deepEqual(seen.map(s => s.headers.get('authorization')), ['Bearer ' + KEY, 'Bearer ' + KEY, 'Bearer ' + KEY, null, null, null]);
  assert.equal(seen[2].headers.get(OWNER_KEY_HEADER), 'o'.repeat(43), 'a Request object keeps its own credential, moved');
  assert.ok(seen.every(s => !s.url.includes(KEY)), 'never in a URL');
});

test('no key saved, or no API on another server: requests go out exactly as before', async () => {
  const {target, seen} = fakeFetch();
  const original = target.fetch;
  installAccessKey({origin:'', storage:memory(), target, base:BASE});
  assert.equal(target.fetch, original, 'same-origin API: fetch is not even wrapped');
  installAccessKey({origin:API, storage:memory(), target, base:BASE});
  await target.fetch(API + '/api/projects', {headers:{authorization:'Bearer ' + 'o'.repeat(43)}});
  assert.equal(seen[0].headers.get('authorization'), 'Bearer ' + 'o'.repeat(43), 'without an access key the owner key stays put');
  assert.equal(seen[0].headers.has(OWNER_KEY_HEADER), false);
});

test('a 401 to a request with a key asks once and is not retried; a 401 without a key asks nothing', async () => {
  const store = memory(); saveAccessKey(store, KEY);
  const {target, seen} = fakeFetch(401);
  let asked = 0;
  const access = installAccessKey({origin:API, storage:store, target, base:BASE, onRejected:() => { asked++; }});
  assert.equal((await target.fetch(API + '/api/catalog')).status, 401);
  await target.fetch(API + '/api/catalog-document?rev=r4');
  assert.equal(seen.length, 2, 'one request each, no retry');
  assert.equal(asked, 1);
  assert.equal(access.rejected(), true);
  assert.equal(access.key(), KEY, 'the key stays until it is replaced or cleared');

  const bare = fakeFetch(401);
  let none = 0;
  const unset = installAccessKey({origin:API, storage:memory(), target:bare.target, base:BASE, onRejected:() => { none++; }});
  await bare.target.fetch(API + '/api/catalog');
  assert.equal(none, 0);
  assert.equal(unset.rejected(), false);
});

test("a handler's own 401 (wrong owner key) is not the access key being refused", async () => {
  const store = memory(); saveAccessKey(store, KEY);
  const {target} = fakeFetch(401, OWNER_401);
  let asked = 0;
  const access = installAccessKey({origin:API, storage:store, target, base:BASE, onRejected:() => { asked++; }});
  const response = await target.fetch(API + '/api/projects?id=p1', {headers:{authorization:'Bearer ' + 'o'.repeat(43)}});
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), OWNER_401, 'the caller still reads the body');
  assert.equal(asked, 0);
  assert.equal(access.rejected(), false);
});
