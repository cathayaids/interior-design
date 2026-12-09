// AD-082 (B-061-2): createCatalogResolver over the test catalogue's CatalogDocument.
import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { seedCatalog } from '../../scripts/catalog-fixture.mjs';
import { loadLegacyCatalog } from '../../scripts/catalog/legacy-catalog.mjs';
import { admin, openCatalogWriter } from '../../server/catalog-admin.js';
import { catalogDocument } from '../../server/catalog-document.js';
import { createCatalogResolver } from '../../prototype/fast-route/lib/catalog-resolver.js';
import { catalogueFootprint } from '../../prototype/fast-route/lib/catalog-frame.js';
import { ADDABLE, piecesFor, variantSize } from '../../prototype/fast-route/lib/edit-furniture-catalog.js';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SPACES = ['客廳', '臥室', '餐廳', '廚房', '衛浴', '書房'];
const mm = (m) => Math.round(m * 1000);
const LIBRARY = JSON.parse(readFileSync(join(REPO, 'catalog/legacy/baseline/library.json'), 'utf8')).items;

let dir, path, doc, catalog, legacy;
const documentOf = (p) => {
  const db = new DatabaseSync(p, { readOnly: true });
  try { return catalogDocument(db); } finally { db.close(); }
};
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'catalog-resolver-'));
  path = join(dir, 'catalog.sqlite');
  seedCatalog({ db: path });
  doc = documentOf(path);
  catalog = createCatalogResolver(doc);
  legacy = await loadLegacyCatalog(REPO);
});
after(() => rmSync(dir, { recursive: true, force: true }));

describe('createCatalogResolver', () => {
  test('the 272 legacy ids of AD-045 (saved projects, AI prompts, e2e) all resolve, to the expected row where one is named', () => {
    assert.equal(legacy.legacyIds.length, 272);
    const wrong = legacy.legacyIds.filter(([scope, id, expected]) => {
      const got = catalog.resolveId(scope, id);
      return got === null || (expected !== undefined && got !== expected);
    });
    assert.deepEqual(wrong, []);
    // every added-item id is a placeable item with a variant 0
    for (const [scope, id] of legacy.legacyIds.filter(([s]) => s === 'added.item')) assert.ok(catalog.item({ itemId: id }), `${scope} ${id}`);
    assert.equal(catalog.item({ itemId: 'lamp' }).itemId, 'addable:lamp');
    assert.equal(catalog.style('style', 'muji').id, 'style:JP');
  });

  test('library models: the size is library.json\'s, in metres, with no difference (w = sx, d = sz, h = sy)', () => {
    let n = 0;
    for (const [key, m] of Object.entries(LIBRARY)) {
      const r = catalog.item({ itemId: `lib:${key}` });
      if (!r) continue;
      n++;
      assert.deepEqual(r.sizeMm, { w: mm(m.sx), d: mm(m.sz), h: mm(m.sy) }, key);
      assert.equal(r.sizeMode, 'fixed', key);
    }
    assert.equal(n, 49);
  });

  test('PIECES: every variant in every room resolves; the sizes the page sets are the catalogue\'s, through sizeMm or footprintMm', () => {
    const checked = new Set();
    for (const space of SPACES) {
      for (const [key, piece] of Object.entries(piecesFor(space))) {
        (piece.variants ?? [{}]).forEach((_, idx) => {
          const r = catalog.item({ itemId: `piece:${key}`, variantIndex: idx });
          assert.ok(r, `${space} ${key} ${idx}`);
          const size = variantSize(space, key, idx);
          if (!size) return;
          checked.add(`${key} ${idx}`);
          const got = r.sizeMm ? { w: r.sizeMm.w, d: r.sizeMm.d } : r.footprintMm;
          if (size.depth !== undefined) assert.equal(got.d, mm(size.depth), `${key} ${idx}`);
          else assert.deepEqual(got, catalogueFootprint(key, { w: mm(size.sx), d: mm(size.sz) }), `${key} ${idx}`);
          // a footprint gives only the sides it has: the desk keeps its room-computed width
          if (r.footprintMm && size.depth !== undefined) assert.deepEqual(Object.keys(r.footprintMm), ['d']);
        });
      }
    }
    assert.ok(['dtable 1', 'dtable 2', 'desk 1', 'rug 1', 'bed 1'].every((k) => checked.has(k)), [...checked].join(', '));
  });

  test('ADDABLE: the five addable pieces resolve from their old short ids with their sizes', () => {
    for (const [key, a] of Object.entries(ADDABLE)) {
      assert.deepEqual(catalog.item({ itemId: key }).sizeMm, { w: mm(a.size[0]), d: mm(a.size[1]), h: mm(a.h) }, key);
    }
  });

  test('size modes: the rug is a range, the counter is a fixed room-sized piece, the bed changes by variant at 2000 mm long', () => {
    const rug = catalog.item({ itemId: 'piece:rug' });
    assert.equal(rug.sizeMode, 'range');
    const axis = { minMm: 1200, maxMm: 3500, stepMm: 100 };
    assert.deepEqual(rug.resize, { w: axis, d: axis, h: null });
    assert.equal(rug.sizeMm, null);
    const counter = catalog.item({ itemId: 'piece:counter' });
    assert.equal(counter.sizeMode, 'room');
    assert.equal(counter.fixed, true);
    assert.equal(counter.roomRule.rule, 'kitchen.counter');
    assert.equal(catalog.item({ itemId: 'piece:sofa' }).fixed, false);
    const bed = doc.items.find((i) => i.id === 'piece:bed');
    assert.equal(bed.sizeMode, 'variants');
    for (const v of bed.variants.filter((x) => x.sizeMm)) assert.equal(catalog.item({ itemId: 'piece:bed', variantIndex: v.index }).sizeMm.d, 2000);
  });

  test('finishes: a legacy material id resolves in its category\'s scope and must be one of the item\'s finishes; a custom colour is a value', () => {
    const chair = catalog.item({ itemId: 'piece:chair', finishOptionId: 'brick' });
    assert.equal(chair.finish.id, 'piece/chair/brick');
    assert.ok(chair.finishes.includes('piece/chair/brick'));
    assert.deepEqual([...chair.finishes], [...chair.finishes].sort());   // by id: the same in every copy of a revision
    assert.deepEqual([...chair.unresolved], []);
    // A finish the catalogue does not know (an offline cache older than the finish), or one that is not this item's:
    // the piece still resolves and draws, without that finish, and says so (plan §8.3).
    for (const finishOptionId of ['floor/淺橡木', 'nope', 'piece/chair/new-in-r9']) {
      const r = catalog.item({ itemId: 'piece:chair', finishOptionId });
      assert.equal(r.itemId, 'piece:chair', finishOptionId);
      assert.equal(r.finish, null);
      assert.deepEqual([...r.unresolved], ['finish']);
    }
    assert.deepEqual({ ...catalog.item({ itemId: 'piece:sofa', finishOptionId: 'color/#C9D3C3' }).finish }, { id: 'color/#C9D3C3', color: '#c9d3c3' });
    assert.deepEqual({ ...catalog.finish('materials.wall:west', 'color/#c9d3c3') }, { id: 'color/#c9d3c3', color: '#c9d3c3' });
  });

  test('anything not in the catalogue is null, never an exception; homeowner variants (D6) are not supported yet', () => {
    for (const q of [{ itemId: 'lib:nope' }, { itemId: 'piece:sofa', variantIndex: 99 }, { itemId: 'piece:sofa', variantIndex: 0.5 },
      { itemId: '' }, { itemId: null }, {}, undefined, { itemId: 'piece:sofa', variantRef: 'user:abc' }]) {
      assert.equal(catalog.item(q), null, JSON.stringify(q));
    }
    assert.equal(catalog.resolveId('added.item', 'nothing'), null);
    assert.equal(catalog.resolveId('materials.chair', 'lamp'), null);   // an alias only counts in its own scope
    assert.equal(catalog.finish('materials.chair', 'nothing'), null);
    assert.throws(() => createCatalogResolver(null), TypeError);
  });

  test('reads the document without changing it', () => {
    const before_ = JSON.stringify(doc);
    catalog.item({ itemId: 'piece:chair', finishOptionId: 'brick' });
    catalog.item({ itemId: 'piece:rug' }).resize.w.minMm = 1;   // a copy, not the document's
    const finish = catalog.item({ itemId: 'piece:chair', finishOptionId: 'brick' }).finish;
    assert.ok(Object.isFrozen(finish));
    assert.throws(() => { 'use strict'; finish.name = 'x'; }, TypeError);
    assert.ok(Object.isFrozen(catalog.finish('materials.chair', 'brick')));
    assert.equal(JSON.stringify(doc), before_);
  });

  test('a discontinued item still resolves, with its size and status discontinued', () => {
    const w = openCatalogWriter({ dbPath: path });
    try {
      const { id } = admin.create(w, { actor: '3D', now: 'now', title: 'retire', ops: [{ op: 'update', table: 'item', key: { id: 'lib:rockChair' }, values: { status: 'discontinued' } }] });
      admin.submit(w, { actor: '3D', now: 'now', id });
      admin.approve(w, { actor: 'PO', now: 'now', id });
      admin.publish(w, { actor: 'PO', now: 'now', id });
    } finally { w.close(); }
    const r = createCatalogResolver(documentOf(path)).item({ itemId: 'lib:rockChair' });
    assert.equal(r.status, 'discontinued');
    assert.deepEqual(r.sizeMm, { w: 710, d: 830, h: 990 });
  });
});
