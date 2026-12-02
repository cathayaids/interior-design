// AD-073: the text test catalogue (catalog/fixtures/catalog.sql, catalog:seed) and the public read API
// (GET /api/catalog, GET /api/catalog-document; editor-openapi-v2.yaml v2.2).
import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { FIXTURE, exportFixture, fixtureHeader, seedCatalog } from '../../scripts/catalog-fixture.mjs';
import { admin, openCatalogWriter } from '../../server/catalog-admin.js';
import { catalogDocumentHandler, catalogInfoHandler } from '../../server/catalog-http.js';
import { catalogAssetHandler } from '../../server/catalog-asset.js';
import { TEST_CATALOG, catalogReadConfig } from '../../server/catalog-db.js';
import catalogRoute from '../../api/catalog.js';
import { assetPath } from '../../server/catalog-document.js';

const REV = `r${fixtureHeader(readFileSync(FIXTURE, 'utf8')).revision}`;   // the test catalogue's revision
const NEXT = `r${fixtureHeader(readFileSync(FIXTURE, 'utf8')).revision + 1}`;
let dir, dbPath;
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'catalog-read-'));
  dbPath = join(dir, 'catalog.sqlite');
  seedCatalog({ db: dbPath });
});
after(() => rmSync(dir, { recursive: true, force: true }));

describe('the test catalogue (catalog/fixtures/catalog.sql)', () => {
  test('is a copy of one revision at the current schema; re-export the fixture after adding a migration', () => {
    const header = fixtureHeader(readFileSync(FIXTURE, 'utf8'));
    const migrations = readdirSync(new URL('../../catalog/migrations/', import.meta.url)).filter((f) => /^\d{4}_.*\.sql$/.test(f)).length;
    assert.equal(header.schema, migrations);
    assert.equal(header.revision, 4);   // r3: AD-078 filled four variant footprints; r4: AD-077 approved the 24 trial models
  });

  test('seeding and exporting again gives the same text, so the file only changes when the catalogue does', () => {
    assert.equal(exportFixture(dbPath), readFileSync(FIXTURE, 'utf8'));
  });
});

describe('the read API with no catalogue configured', () => {
  test('reads the test catalogue that catalog:generate keeps (the old demo seed has no revisions)', async () => {
    assert.deepEqual(catalogReadConfig({ dbPath: '/x/asset-catalog.sqlite', modelsDir: null, source: 'repo-seed' }),
      { dbPath: TEST_CATALOG, modelsDir: null, source: 'test-catalogue' });
    const env = { dbPath: '/srv/preview/catalog.sqlite', modelsDir: '/srv/preview/models', source: 'env' };
    assert.equal(catalogReadConfig(env), env);
  });

  test('the deployed function (api/catalog.js, default settings): the public paths, with or without a trailing slash, and the Vercel rewrite form all answer 200', { skip: process.env.CATALOG_DB_PATH && 'CATALOG_DB_PATH is set' }, async () => {
    const server = createServer(catalogRoute);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
      const info = await fetch(`${base}/api/catalog/`);
      assert.equal(info.status, 200);
      const rev = (await info.json()).revision;
      for (const path of [`/api/catalog-document?rev=${rev}`, `/api/catalog-document/?rev=${rev}`, `/api/catalog?resource=document&rev=${rev}`]) {
        assert.equal((await fetch(base + path)).status, 200, path);
      }
      const doc = await (await fetch(`${base}/api/catalog-document/?rev=${rev}`)).json();
      const model = doc.assets.find((a) => a.file).file;
      const texture = doc.finishes.find((f) => f.appearance?.baseColorTexture).appearance.baseColorTexture;
      for (const rel of [model, texture]) {
        // The final document URL may carry a trailing slash (Vercel): a root path resolves the same either way.
        const a = new URL(rel, `${base}/api/catalog-document/`), b = new URL(rel, `${base}/api/catalog-document`);
        assert.equal(a.href, b.href);
        assert.equal(a.pathname, '/api/catalog-asset');
        assert.equal((await fetch(a)).status, 200, rel);
        assert.equal((await fetch(`${base}/api/catalog-asset/${a.search}`)).status, 200, `${rel} with a trailing slash`);
        assert.equal((await fetch(`${base}/api/catalog?resource=asset&${a.search.slice(1)}`)).status, 200, `${rel} as rewritten`);
      }
      assert.equal((await fetch(`${base}/api/catalog?resource=nope`)).status, 404);
    } finally { await new Promise((r) => server.close(r)); }
  });

  test('on Vercel (trailingSlash: true) asset URLs use the deployment\'s canonical path, so no redirect', () => {
    assert.equal(assetPath({ VERCEL: '1' }), '/api/catalog-asset/');
    assert.equal(assetPath({}), '/api/catalog-asset');
    assert.equal(assetPath({ VERCEL: '1', CATALOG_ASSET_PATH: 'https://cdn.example/api/catalog-asset' }), 'https://cdn.example/api/catalog-asset');
  });
});

describe('GET /api/catalog and /api/catalog-document', () => {
  let server, base;
  before(async () => {
    const config = () => ({ dbPath });
    const routes = { '/api/catalog': catalogInfoHandler({ config }), '/api/catalog-document': catalogDocumentHandler({ config }),
      '/api/catalog-asset': catalogAssetHandler({ config }) };
    server = createServer((req, res) => routes[new URL(req.url, 'http://x').pathname](req, res));
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(() => new Promise((r) => server.close(r)));
  const get = async (path, { method = 'GET', headers = {} } = {}) => {
    const r = await fetch(base + path, { method, headers });
    if (/^(model|image)\//.test(r.headers.get('content-type') ?? '')) return { status: r.status, headers: r.headers, bytes: Buffer.from(await r.arrayBuffer()) };
    const text = await r.text();
    return { status: r.status, headers: r.headers, body: text ? JSON.parse(text) : null };
  };
  const cors = (r) => {
    assert.equal(r.headers.get('access-control-allow-origin'), '*');
    assert.equal(r.headers.get('access-control-expose-headers'), 'ETag, X-Catalog-Revision, X-Api-Version');
    assert.equal(r.headers.get('x-api-version'), '1');
  };

  test('info: the revision, the schema version and counts, cacheable, with CORS', async () => {
    const r = await get('/api/catalog');
    assert.equal(r.status, 200);
    cors(r);
    assert.equal(r.headers.get('x-catalog-revision'), REV);
    assert.equal(r.headers.get('cache-control'), 'public, max-age=60, stale-while-revalidate=600');
    assert.deepEqual(Object.keys(r.body), ['revision', 'publishedAt', 'schemaVersion', 'counts']);
    assert.equal(r.body.revision, REV);
    assert.deepEqual(r.body.counts, { items: 115, variants: 132, finishes: 115, styles: 20, looks: 80, assets: 96, aliases: 44 });
  });

  test('document: every part of the catalogue in the v2.2 shapes', async () => {
    const r = await get(`/api/catalog-document?rev=${REV}`);
    assert.equal(r.status, 200);
    cors(r);
    assert.equal(r.headers.get('etag'), `"${REV}"`);
    const doc = r.body;
    for (const key of ['revision', 'publishedAt', 'items', 'finishes', 'styles', 'assets', 'aliases', 'tagGroups', 'clashes', 'priceTiers', 'parts', 'slots']) {
      assert.ok(key in doc, key);
    }
    assert.equal(doc.items.length, 115);
    assert.ok(doc.items.every((i) => i.variants.length >= 1 && i.variants[0].index === 0 && /^r\d+$/.test(i.introducedIn)));
    const rug = doc.items.find((i) => i.sizeMode === 'range');
    assert.deepEqual(rug.resize, { w: { minMm: 1200, maxMm: 3500, stepMm: 100 }, d: { minMm: 1200, maxMm: 3500, stepMm: 100 }, h: null });
    // AD-078: variants whose height comes from the room state only their footprint (catalogue frame, mm).
    const footprints = Object.fromEntries(doc.items.flatMap((i) => i.variants.filter((v) => v.footprintMm).map((v) => [`${i.id} ${v.index}`, v.footprintMm])));
    assert.deepEqual(footprints, { 'piece:desk 1': { d: 800 }, 'piece:dtable 1': { w: 1000, d: 700 }, 'piece:dtable 2': { w: 1800, d: 900 }, 'piece:rug 1': { w: 1600, d: 2300 } });
    assert.ok(doc.items.every((i) => i.variants.every((v) => !v.footprintMm || (v.sizeMm === null && ['room', 'range'].includes(i.sizeMode)))));
    assert.ok(doc.items.filter((i) => i.sizeMode === 'room').every((i) => typeof i.roomRule.rule === 'string' && Object.keys(i.roomRule).every((k) => ['rule', 'minMm'].includes(k))));
    assert.ok(doc.assets.every((a) => a.kind === 'procedural' || /^\/api\/catalog-asset\?model=.+-[0-9a-f]{12}\.glb$/.test(a.file)));
    // Textures the page drew from catalog.js (tex, rep, fab) are in the finishes' appearance.
    const floor = doc.finishes.find((f) => f.id === 'floor/原木地板');
    assert.equal(floor.textureAssetId, 'polyhaven:oak_wood_planks');
    assert.deepEqual(floor.appearance, { baseColor: '#a77b4f', baseColorTexture: '/api/catalog-asset?texture=oak_wood_planks&map=diff',
      normalTexture: '/api/catalog-asset?texture=oak_wood_planks&map=nor', roughnessTexture: '/api/catalog-asset?texture=oak_wood_planks&map=rough', textureRepeat: 3 });
    assert.deepEqual(doc.finishes.find((f) => f.id === 'sofa/米色布').appearance, { baseColor: '#e2d6c2',
      normalTexture: '/api/catalog-asset?texture=rough_linen&map=nor', roughnessTexture: '/api/catalog-asset?texture=rough_linen&map=rough' });
    assert.equal(doc.finishes.filter((f) => f.appearance?.baseColorTexture).length, 11);
    assert.equal(doc.styles.reduce((n, s) => n + s.looks.length, 0), 80);
    assert.ok(doc.styles.every((s) => s.looks.every((l) => [0, 1, 2].includes(l.camera))));
    assert.deepEqual(doc.priceTiers.floor, [24000, 40000, 64000]);
  });

  test('every model and texture the document points to loads from its URL (resolved against the document URL), with CORS', async () => {
    const docUrl = new URL('/api/catalog-document', base);
    const doc = (await get('/api/catalog-document')).body;
    const urls = [...new Set([...doc.assets.filter((a) => a.file).map((a) => a.file),
      ...doc.finishes.flatMap((f) => ['baseColorTexture', 'normalTexture', 'roughnessTexture'].map((k) => f.appearance?.[k]).filter(Boolean))])];
    assert.equal(doc.assets.filter((a) => a.file).length, 88);
    for (const rel of urls) {
      const url = new URL(rel, docUrl);
      const r = await get(url.pathname + url.search);
      assert.equal(r.status, 200, rel);
      cors(r);
      assert.ok(r.bytes.length > 100, rel);
      if (rel.includes('model=')) {
        assert.equal(r.bytes.subarray(0, 4).toString(), 'glTF', rel);
        assert.equal(r.headers.get('cache-control'), 'public, max-age=31536000, immutable');
      }
    }
    for (const bad of ['/api/catalog-asset?model=nope-000000000000.glb', '/api/catalog-asset?texture=nope&map=diff']) assert.equal((await get(bad)).status, 404, bad);
    for (const bad of ['/api/catalog-asset', '/api/catalog-asset?model=../x.glb', '/api/catalog-asset?texture=oak_wood_planks&map=x',
      '/api/catalog-asset?model=a-000000000000.glb&texture=b&map=diff']) {
      const r = await get(bad);
      assert.equal(r.status, 400, bad);
      cors(r);
    }
  });

  test('If-None-Match with the current revision: 304, still with CORS; any rev is served the newest', async () => {
    const r = await get('/api/catalog-document', { headers: { 'if-none-match': `"${REV}"` } });
    assert.equal(r.status, 304);
    cors(r);
    assert.equal(r.headers.get('etag'), `"${REV}"`);
    assert.equal((await get('/api/catalog-document?rev=r99')).body.revision, REV);
  });

  test('bad query: 400 with CORS; preflight: 204 allowing GET and If-None-Match; other methods: 405', async () => {
    for (const path of ['/api/catalog-document?rev=1', '/api/catalog-document?rev=r0', '/api/catalog-document?x=1']) {
      const r = await get(path);
      assert.equal(r.status, 400, path);
      cors(r);
      assert.equal(r.body.error.code, 'invalid_request');
    }
    const pre = await get('/api/catalog-document', { method: 'OPTIONS' });
    assert.equal(pre.status, 204);
    cors(pre);
    assert.equal(pre.headers.get('access-control-allow-methods'), 'GET');
    assert.equal(pre.headers.get('access-control-allow-headers'), 'If-None-Match');
    assert.equal((await get('/api/catalog', { method: 'POST' })).status, 405);
  });

  test('after a publish the newest revision is served at once, hidden rows included; old ETags no longer match', async () => {
    const db = openCatalogWriter({ dbPath });
    try {
      const { id } = admin.create(db, { actor: '3D', now: 'now', title: 'rename', ops: [
        { op: 'update', table: 'item', key: { id: 'lib:coffee' }, values: { name: '長方茶几' } },
        { op: 'update', table: 'item', key: { id: 'lib:bust' }, values: { status: 'hidden' } },
      ] });
      admin.submit(db, { actor: '3D', now: 'now', id });
      admin.approve(db, { actor: 'PO', now: 'now', id });
      admin.publish(db, { actor: 'PO', now: '2026-12-02T13:00:00.000Z', id });
    } finally { db.close(); }
    const r = await get('/api/catalog-document', { headers: { 'if-none-match': `"${REV}"` } });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('x-catalog-revision'), NEXT);
    assert.equal(r.body.items.find((i) => i.id === 'lib:coffee').name, '長方茶几');
    assert.equal(r.body.items.find((i) => i.id === 'lib:bust').status, 'hidden');   // hidden rows stay: old rooms still render them
    assert.equal((await get('/api/catalog')).body.revision, NEXT);
  });

  test('a database that cannot be read: 503 with CORS, no details', async () => {
    const handler = catalogInfoHandler({ config: () => ({ dbPath: join(dir, 'missing.sqlite') }) });
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body) { this.body = body; } };
    const quiet = console.error;
    console.error = () => {};
    try { await handler({ method: 'GET', url: '/api/catalog', headers: {} }, res); } finally { console.error = quiet; }
    assert.equal(res.statusCode, 503);
    assert.equal(res.headers['access-control-allow-origin'], '*');
    assert.deepEqual(JSON.parse(res.body), { error: { code: 'catalog_unavailable', message: 'the catalogue cannot be read right now' } });
  });
});
