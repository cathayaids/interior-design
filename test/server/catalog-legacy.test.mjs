// AD-073: the transitional catalog.js and library.json generated from the furniture catalogue
// (server/catalog-legacy.js) against the files as they were before the switch, kept unchanged in
// catalog/legacy/baseline/ (never compared with a generated file). Change the baseline only together with the test
// catalogue, in a commit that says why.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, describe, test } from 'node:test';
import vm from 'node:vm';
import { adminKeys, createCatalogAdminHandler } from '../../api/catalog-admin.js';
import { FIXTURE, fixtureHeader, seedCatalog } from '../../scripts/catalog-fixture.mjs';
import { admin, openCatalogWriter } from '../../server/catalog-admin.js';
import { LEGACY_FILES, legacyCatalogJs, libraryJson, writeLegacyFiles } from '../../server/catalog-legacy.js';
import { renderAssetRecords } from '../../server/catalog-asset-records.js';
import { catalogDocument } from '../../server/catalog-document.js';
import { catalogueFootprint } from '../../prototype/fast-route/lib/catalog-frame.js';
import { ADDABLE, RESIZE, piecesFor, variantSize } from '../../prototype/fast-route/lib/edit-furniture-catalog.js';

const at = (p) => new URL(`../../${p}`, import.meta.url);
const read = (p) => readFileSync(at(p), 'utf8');
const BASELINE = { js: read('catalog/legacy/baseline/catalog.js'), lib: read('catalog/legacy/baseline/library.json') };
const RECO = read('docs/proposal/product-design/prototype/reco.js');
const SPACES = ['客廳', '臥室', '餐廳', '廚房', '衛浴', '書房'];
const mm = (m) => Math.round(m * 1000);
// The test catalogue's revision; publishes here make the next ones.
const BASE = fixtureHeader(readFileSync(FIXTURE, 'utf8')).revision;
const rev = (n = 0) => `r${BASE + n}`;

/** HB_CATALOG and HB_RECO of a catalog.js text, loaded the way the page loads them; any failed check throws. */
function load(js) {
  const window = {};
  const context = vm.createContext({ window, console: { assert: (ok, msg) => { if (!ok) throw new Error(msg); }, log() {} } });
  vm.runInContext(js, context);
  vm.runInContext(RECO, context);
  return { cat: window.HB_CATALOG, reco: window.HB_RECO };
}
// Values from another vm context, as this realm's plain data (functions are compared by source separately).
const plain = (v) => structuredClone(v);
/** Every object reached more than once, as "path → first path", so shared references can be compared across files. */
function sharing(root) {
  const first = new Map(), shared = [];
  const walk = (v, path) => {
    if (!v || typeof v !== 'object') return;
    if (first.has(v)) return shared.push(`${path} → ${first.get(v)}`);
    first.set(v, path);
    for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
  };
  for (const [k, v] of Object.entries(root)) if (typeof v !== 'function') walk(v, k);
  return shared;
}

let dir, dbPath, db, generated, before_, after_;
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'catalog-legacy-'));
  dbPath = join(dir, 'catalog.sqlite');
  seedCatalog({ db: dbPath });
  db = new DatabaseSync(dbPath, { readOnly: true });
  generated = { js: legacyCatalogJs(db), lib: libraryJson(db) };
  before_ = load(BASELINE.js);
  after_ = load(generated.js);
});
after(() => { db?.close(); rmSync(dir, { recursive: true, force: true }); });

describe('catalog.js generated from the test catalogue equals the file before the switch', () => {
  test('the same HB_CATALOG keys in the same order; every value equal, including the order of every list and object', () => {
    const [a, b] = [before_.cat, after_.cat];
    assert.deepEqual(Object.keys(b), Object.keys(a));
    for (const k of Object.keys(a)) {
      if (typeof a[k] === 'function') {
        assert.equal(typeof b[k], 'function', k);
        assert.equal(String(b[k]), String(a[k]), `${k}: the function is the same source`);
        continue;
      }
      assert.deepStrictEqual(plain(b[k]), plain(a[k]), k);
      assert.equal(JSON.stringify(b[k]), JSON.stringify(a[k]), `${k}: same order`);
    }
  });

  test('the same shared references (PARTS[i].list is FLOORS…, PART.x is PARTS[i])', () => {
    const shared = sharing(before_.cat);
    assert.ok(shared.includes('PARTS.0.list → FLOORS') && shared.includes('PART.floor → PARTS.0'), 'the baseline has them');
    assert.deepEqual(sharing(after_.cat), shared);
  });

  test('every look gives the same designX, lookX, lookItems and axesOf', () => {
    const [a, b] = [before_.cat, after_.cat];
    assert.equal(b.LOOKS.length, 80);
    a.LOOKS.forEach((lk, i) => {
      const lb = b.LOOKS[i];
      assert.deepStrictEqual(plain(b.designX(lb)), plain(a.designX(lk)), `designX ${lk.name}`);
      assert.deepStrictEqual(plain(b.lookX(lb)), plain(a.lookX(lk)), `lookX ${lk.name}`);
      assert.deepStrictEqual(plain(b.lookItems(lb)), plain(a.lookItems(lk)), `lookItems ${lk.name}`);
      assert.deepStrictEqual(plain(b.axesOf(b.lookItems(lb))), plain(a.axesOf(a.lookItems(lk))), `axesOf ${lk.name}`);
    });
  });

  test('the preference model (reco.js) on top of it: the same tags, indices, groups, features and a learnt state', () => {
    const [a, b] = [before_, after_];
    for (const k of ['TAGS', 'IDX', 'GROUP']) assert.equal(JSON.stringify(b.reco[k]), JSON.stringify(a.reco[k]), k);
    a.cat.LOOKS.forEach((lk, i) => assert.deepStrictEqual(plain(b.reco.feat(b.cat.lookItems(b.cat.LOOKS[i]))), plain(a.reco.feat(a.cat.lookItems(lk))), lk.name));
    const learn = ({ cat, reco }) => {
      const P = reco.fresh(), items = (i) => cat.lookItems(cat.LOOKS[i]);
      reco.pair(P, items(0), items(5));
      reco.pair(P, items(12), items(41), 0.5);
      reco.single(P, items(77), 1);
      return plain(P);
    };
    assert.deepStrictEqual(learn(b), learn(a));
  });
});

describe('library.json', () => {
  test('keeps every baked value, adding only independent style names', () => {
    const actual = JSON.parse(generated.lib);
    const names = db.prepare("SELECT asset_id, name FROM item WHERE kind = 'part-model'").all();
    for (const { asset_id, name } of names) {
      const item = actual.items[asset_id.slice('asset:'.length)];
      assert.equal(item.name, name);
      delete item.name;
    }
    assert.deepEqual(actual, JSON.parse(BASELINE.lib));
  });

  test('is refused when library-thumbs.webp is not the atlas it was baked with', () => {
    const other = join(dir, 'atlas');
    mkdirSync(other, { recursive: true });
    writeFileSync(join(other, 'library-thumbs.webp'), 'another bake');
    assert.throws(() => libraryJson(db, { atlasDir: other }), /not the atlas libraryAtlas was baked with/);
    const atlas = JSON.parse(db.prepare("SELECT value_json FROM catalog_setting WHERE key = 'libraryAtlas'").get().value_json);
    const webp = readFileSync(at('prototype/fast-route/assets/library/library-thumbs.webp'));
    assert.equal(atlas.atlasSha256, createHash('sha256').update(webp).digest('hex'));
  });
});

describe('sizes the page keeps in edit-furniture-catalog.js agree with the catalogue', () => {
  const variant = (item, idx) => db.prepare('SELECT * FROM variant WHERE item_id = ? AND idx = ?').get(item, idx);
  const item = (id) => db.prepare('SELECT * FROM item WHERE id = ?').get(id);

  test('RESIZE.rug is the rug\'s range (w and d, no height)', () => {
    const r = item('piece:rug');
    assert.equal(r.size_mode, 'range');
    const axis = { min_mm: mm(RESIZE.rug.min), max_mm: mm(RESIZE.rug.max), step_mm: mm(RESIZE.rug.step) };
    assert.deepEqual(JSON.parse(r.resize_json), { w: axis, d: axis, h: null });
  });

  test('RESIZE.bed: every snap width is its variant\'s footprint (catalogue frame); variant 0 is the drawn bed, not a snap', () => {
    assert.equal(item('piece:bed').size_mode, 'variants');
    for (const [width, idx] of RESIZE.bed.widths) {
      const v = variant('piece:bed', idx);
      assert.deepEqual({ w: v.w_mm, d: v.d_mm }, catalogueFootprint('bed', { w: mm(RESIZE.bed.length), d: mm(width) }), `bed ${idx}`);
      assert.deepEqual(variantSize('臥室', 'bed', idx), { sx: RESIZE.bed.length, sz: width });
    }
    assert.ok(!RESIZE.bed.widths.some(([, idx]) => idx === 0));
    assert.equal(variantSize('臥室', 'bed', 0), null);
  });

  // A variant's size is w, d and h together, or, for room-sized pieces and the rug (their height comes from the room),
  // only its footprint (footprint_json, AD-078). Every size the page sets is one or the other: none is page-only.
  const footprint = (v) => {
    if (v?.w_mm != null) return { w: v.w_mm, d: v.d_mm };
    const f = v?.footprint_json && JSON.parse(v.footprint_json);
    return f && { ...(f.w_mm != null && { w: f.w_mm }), ...(f.d_mm != null && { d: f.d_mm }) };
  };

  test('PIECES: names, and every variant size override in every room, are the catalogue\'s', () => {
    const gaps = new Set();
    const viaFootprint = new Set();
    for (const space of SPACES) {
      for (const [key, p] of Object.entries(piecesFor(space))) {
        const row = item(`piece:${key}`);
        assert.ok(row, `piece:${key}`);
        (p.variants ?? []).forEach((pv, idx) => {
          const v = variant(`piece:${key}`, idx);
          if (key !== 'chair' || space === '客廳') assert.equal(v?.name, pv.name, `${key} ${idx}`);
          const size = variantSize(space, key, idx);
          const fp = footprint(v);
          if (!size) return assert.equal(v?.footprint_json ?? null, null, `${key} ${idx}: a footprint the page does not use`);
          if (!fp) return gaps.add(`${key} ${idx} ${JSON.stringify(size)}`);
          if (v.footprint_json) viaFootprint.add(`${key} ${idx}`);
          // The page's { depth } override is the piece's front-to-back size: the catalogue's d, whichever way it is drawn.
          if (size.depth !== undefined) assert.deepEqual(fp, { ...(v.w_mm != null && { w: v.w_mm }), d: mm(size.depth) }, `${key} ${idx} depth`);
          else assert.deepEqual(fp, catalogueFootprint(key, { w: mm(size.sx), d: mm(size.sz) }), `${key} ${idx}`);
        });
      }
    }
    assert.deepEqual([...gaps], [], 'variant sizes only the page has');
    assert.deepEqual([...viaFootprint].sort(), ['desk 1', 'dtable 1', 'dtable 2', 'rug 1']);
  });

  test('ADDABLE: every piece is an addable item of the same name and size', () => {
    for (const [key, a] of Object.entries(ADDABLE)) {
      assert.equal(item(`addable:${key}`)?.name, a.label, key);
      const v = variant(`addable:${key}`, 0);
      assert.deepEqual({ w: v.w_mm, d: v.d_mm, h: v.h_mm }, { w: mm(a.size[0]), d: mm(a.size[1]), h: mm(a.h) }, key);
    }
  });
});

describe('after a publish', () => {
  let copy;
  before(() => {
    copy = join(dir, 'copy.sqlite');
    seedCatalog({ db: copy });
  });

  test('a new option goes to the end of its list and a hidden one stays, so no saved index moves', () => {
    const w = openCatalogWriter({ dbPath: copy });
    try {
      const { id } = admin.create(w, { actor: '3D', now: 'now', title: 'one more floor', ops: [
        { op: 'insert', table: 'finish', key: { id: 'floor/竹地板' }, values: { name: '竹地板', color: '#c8b27a',
          price_json: { currency: 'TWD', illustrative: true, kind: 'tier', tier: 2 },
          data_json: { fabric: null, source: 'catalogue', texture: null, styles: ['style:JP'], tags: ['暖調', '淺色', '木', '直線', '素面', '自然'] } } },
        { op: 'insert', table: 'finish_surface', key: { finish_id: 'floor/竹地板', applies_to: 'floor' } },
        { op: 'update', table: 'finish', key: { id: 'floor/大理石' }, values: { status: 'hidden' } },
      ] });
      admin.submit(w, { actor: '3D', now: 'now', id });
      admin.approve(w, { actor: 'PO', now: 'now', id });
      admin.publish(w, { actor: 'PO', now: '2026-12-02T14:00:00.000Z', id });
    } finally { w.close(); }
    const r = new DatabaseSync(copy, { readOnly: true });
    try {
      const { cat } = load(legacyCatalogJs(r));
      assert.deepStrictEqual(plain(cat.FLOORS.slice(0, -1).map((o) => o.n)), plain(before_.cat.FLOORS.map((o) => o.n)));
      assert.deepEqual(plain(cat.FLOORS.at(-1)), { n: '竹地板', c: '#c8b27a', p: 2, s: ['無印日式'], tags: ['暖調', '淺色', '木', '直線', '素面', '自然'] });
      assert.deepStrictEqual(plain(cat.LOOKS), plain(before_.cat.LOOKS));
      assert.ok(legacyCatalogJs(r).split('\n').includes(`// Catalogue ${rev(1)} (published 2026-12-02T14:00:00.000Z).`));
    } finally { r.close(); }
  });

  test('both files are written into the repo paths, and into dist/ only where a built site is', () => {
    const root = join(dir, 'root');
    mkdirSync(join(root, 'dist/style-studio/prototype'), { recursive: true });
    writeFileSync(join(root, 'dist/style-studio/prototype/index.html'), '');
    const written = writeLegacyFiles(db, { root });
    assert.deepEqual(written, [LEGACY_FILES.catalogJs, LEGACY_FILES.records, LEGACY_FILES.studioRecords, LEGACY_FILES.libraryJson, 'dist/style-studio/prototype/asset-records.generated.js', 'dist/style-studio/prototype/catalog.js']);
    assert.equal(readFileSync(join(root, LEGACY_FILES.catalogJs), 'utf8'), generated.js);
    assert.equal(readFileSync(join(root, LEGACY_FILES.libraryJson), 'utf8'), generated.lib);
    assert.ok(!existsSync(join(root, 'dist/fast-route/assets/library/library.json')));
  });

  test('the management API generates them after a publish; a failure there does not fail the publish', async () => {
    const key = 'k'.repeat(40), hash = createHash('sha256').update(key).digest('hex');
    const keys = JSON.stringify({ '3D': hash, PO: createHash('sha256').update('p'.repeat(40)).digest('hex') });
    const calls = [];
    const handler = createCatalogAdminHandler({ keys: () => adminKeys(keys), config: () => ({ dbPath: copy }),
      afterPublish: (_db, result) => { calls.push(result.revision); throw new Error('disk full'); } });
    const server = createServer(handler);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const call = (body, k) => fetch(`http://127.0.0.1:${server.address().port}/`, { method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${k}` }, body: JSON.stringify(body) }).then((r) => r.json());
    const quiet = console.error;
    console.error = () => {};
    try {
      const { result: { id } } = await call({ action: 'create', title: 'rename', ops: [{ op: 'update', table: 'item', key: { id: 'lib:coffee' }, values: { name: '茶几' } }] }, key);
      await call({ action: 'submit', id }, key);
      await call({ action: 'approve', id }, 'p'.repeat(40));
      const published = await call({ action: 'publish', id }, 'p'.repeat(40));
      assert.equal(published.result.revision, rev(2));
      assert.deepEqual(calls, [rev(2)]);
    } finally {
      console.error = quiet;
      await new Promise((r) => server.close(r));
    }
  });
});

describe('new looks published one after another', () => {
  test('keep their place: catalog.js indices 80, 81 and the document order (first revision, then id) never change', () => {
    const copy = join(dir, 'looks.sqlite');
    seedCatalog({ db: copy });
    const look = (name) => ({ op: 'insert', table: 'look', key: { id: `look:JP/${name}` }, values: { style_id: 'style:JP', name,
      data_json: { picks: { floor: 'floor/淺橡木', wall: 'wall/暖白', sofa: 'sofa/米色布', rug: 'rug/燕麥圈絨', curtain: 'curtain/亞麻', lamp: 'lamp/和紙吊燈' }, light: 'day', camera: 1 } } });
    const publish = (name, when) => {
      const w = openCatalogWriter({ dbPath: copy });
      try {
        const { id } = admin.create(w, { actor: '3D', now: 'now', title: name, ops: [look(name)] });
        admin.submit(w, { actor: '3D', now: 'now', id });
        admin.approve(w, { actor: 'PO', now: 'now', id });
        return admin.publish(w, { actor: 'PO', now: when, id }).revision;
      } finally { w.close(); }
    };
    const read = () => {
      const r = new DatabaseSync(copy, { readOnly: true });
      try {
        const names = load(legacyCatalogJs(r)).cat.LOOKS.map((lk) => lk.name);
        const jp = catalogDocument(r).styles.find((s) => s.id === 'style:JP').looks.map((l) => l.name);
        return { names: [...names], jp };
      } finally { r.close(); }
    };
    const start = read();
    assert.equal(publish('zzz', '2026-12-02T15:00:00.000Z'), rev(1));
    const afterOne = read();
    assert.equal(publish('000', '2026-12-02T16:00:00.000Z'), rev(2));
    const afterTwo = read();
    assert.deepEqual(afterTwo.names.slice(0, 80), start.names);
    assert.equal(afterOne.names.indexOf('zzz'), 80);
    assert.equal(afterTwo.names.indexOf('zzz'), 80);
    assert.equal(afterTwo.names.indexOf('000'), 81);
    assert.deepEqual(afterTwo.jp, [...start.jp, 'zzz', '000']);
  });
});

test('render records follow catalogue transforms, product asset links and the baked cells', () => {
  const atlas = JSON.parse(generated.lib);
  const { models, trials } = renderAssetRecords(db, atlas);
  assert.deepEqual(Object.keys(models).sort(), Object.keys(before_.cat.MODELS).sort());
  for (const [key, old] of Object.entries(before_.cat.MODELS)) {
    const record = models[key];
    for (const field of ['file', 'tint', 'at', 'maxW', 'maxH']) assert.equal(record[field], old[field], key + '.' + field);
    assert.equal(record.scale, old.scale ?? 1);
    assert.equal(record.rotY, old.rotY ?? 0);
  }
  assert.equal(Object.keys(trials).length, 24);
  assert.equal(trials['mock-chair-01'].file, 'mock-chair-01.glb');
});

test('a product is a furniture item with an offer: a new item without one is not a trial product', () => {
  const path = join(dir, 'products.sqlite');
  seedCatalog({ db: path });
  const w = new DatabaseSync(path);
  try {
    const atlas = JSON.parse(libraryJson(w));
    const before = renderAssetRecords(w, atlas);
    w.prepare(`INSERT INTO item (id, kind, name, category_id, wall, wall_source, rooms_source, asset_id, price_json, introduced_in, data_json)
      VALUES ('oak-stool', 'furniture', '橡木凳', 'chair', 'none', 'stated', 'stated', 'asset:mock-chair-01', ?, 1, '{}')`)
      .run(JSON.stringify({ currency: 'TWD', illustrative: true, kind: 'list', amount: 1 }));
    const added = renderAssetRecords(w, atlas);
    assert.ok(!('oak-stool' in added.trials), 'no offer, so not a product');
    assert.deepEqual(added, before, 'nothing else moves');
    w.prepare(`INSERT INTO variant SELECT 'oak-stool', idx, name, w_mm, d_mm, h_mm, size_source, asset_id, price_json, status, clearance_json, clearance_source, specs_json, needs_json, knockdown, footprint_json FROM variant WHERE item_id = 'mock-chair-01' AND idx = 0`).run();
    w.prepare(`INSERT INTO offer (item_id, variant_idx, supplier_id, sku, price_twd, illustrative, updated_utc) VALUES ('oak-stool', 0, 'mock', 'oak-stool', 1, 1, 'now')`).run();
    assert.equal(renderAssetRecords(w, atlas).trials['oak-stool'].file, 'mock-chair-01.glb', 'with an offer it is placed by its product id');
  } finally { w.close(); }
});
