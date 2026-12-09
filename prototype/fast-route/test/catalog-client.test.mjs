import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DOCUMENT_FORMAT, catalogCache, loadEditorCatalogue } from '../lib/catalog-client.js';

const makeDocument = revision => ({ revision, editor: {} });
const adapt = document => {
  if (!document.editor) throw new TypeError('Invalid document');
  return { revision: document.revision };
};

function setup(revision) {
  const rows = new Map();
  const backend = { tx: async (_mode, fn) => fn({
    get: async (_store, key) => rows.get(key),
    put: async (_store, row) => rows.set(row.key, row),
  }) };
  const origin = 'https://catalogue.example';
  const cache = catalogCache(backend, origin);
  const calls = [];
  const load = (head, document) => loadEditorCatalogue({ origin, cache, adapt, fetchImpl: async (url, options) => {
    assert.equal(options.credentials, 'omit');
    const path = new URL(url).pathname;
    calls.push(path);
    if (!head) throw new Error('offline');
    if (path === '/api/catalog') return Response.json({ revision: head });
    assert.equal(new URL(url).searchParams.get('rev'), head);
    return Response.json(document ?? makeDocument(head));
  } });
  return { cache, calls, load, ready: revision ? cache.write(makeDocument(revision)) : Promise.resolve() };
}

test('the current revision only needs the catalogue info request', async () => {
  const { calls, load, ready } = setup('r3');
  await ready;
  assert.deepEqual(await load('r3'), { revision: 'r3' });
  assert.deepEqual(calls, ['/api/catalog']);
});

test('a revised catalogue is installed and the served revision is cached', async () => {
  const { cache, calls, load, ready } = setup('r3');
  await ready;
  assert.deepEqual(await load('r4', makeDocument('r5')), { revision: 'r5' });
  assert.equal((await cache.read()).document.revision, 'r5');
  assert.deepEqual(calls, ['/api/catalog', '/api/catalog-document']);
  await cache.write(makeDocument('r4'), 'r3');
  assert.equal((await cache.read()).document.revision, 'r5', 'an older response cannot overwrite another tab’s cache');
});

test('offline uses cached data, or requests a bundled fallback if none exists', async () => {
  const cached = setup('r3');
  await cached.ready;
  assert.deepEqual(await cached.load(), { revision: 'r3' });
  const empty = setup();
  assert.equal(await empty.load(), null);
});

test('an unusable update leaves the last usable catalogue in the cache', async () => {
  const { cache, load, ready } = setup('r3');
  await ready;
  assert.deepEqual(await load('r4', { revision: 'r4' }), { revision: 'r3' });
  assert.equal((await cache.read()).document.revision, 'r3');
});

test('a cached copy in an older document format is refreshed online, but still used offline', async () => {
  const { cache, calls, load, ready } = setup('r3');
  await ready;
  delete (await cache.read()).format;   // as written by a build before DOCUMENT_FORMAT
  assert.deepEqual(await load(), { revision: 'r3' }, 'offline: the old copy still draws the editor');
  assert.deepEqual(await load('r3'), { revision: 'r3' });
  assert.deepEqual(calls, ['/api/catalog', '/api/catalog', '/api/catalog-document']);
  assert.equal((await cache.read()).format, DOCUMENT_FORMAT);
});
