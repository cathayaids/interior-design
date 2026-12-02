// AD-078 (PO decision, option A): variant.footprint_json, the footprint of a variant whose height comes from the room
// (room items) or whose size is a starting point within a range (the rug). Migration 0005 enforces the rules.
import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { FIXTURE, fixtureHeader, seedCatalog } from '../../scripts/catalog-fixture.mjs';
import { admin, openCatalogWriter } from '../../server/catalog-admin.js';
import { footprintOf, variantFootprintOps } from '../../scripts/catalog/variant-footprints.mjs';

const NEXT = `r${fixtureHeader(readFileSync(FIXTURE, 'utf8')).revision + 1}`;
let dir, db;
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'catalog-footprint-'));
  seedCatalog({ db: join(dir, 'catalog.sqlite') });
  db = openCatalogWriter({ dbPath: join(dir, 'catalog.sqlite') });
});
after(() => { db?.close(); rmSync(dir, { recursive: true, force: true }); });

const RULE = /footprint_json is \{ w_mm\?, d_mm\? \}/;
const FROZEN = /once filled, never changes/;
const set = (item, idx, value) => db.prepare('UPDATE variant SET footprint_json = ? WHERE item_id = ? AND idx = ?')
  .run(value === null ? null : JSON.stringify(value), item, idx);
const get = (item, idx) => db.prepare('SELECT footprint_json FROM variant WHERE item_id = ? AND idx = ?').get(item, idx).footprint_json;
const publish = (ops) => {
  const { id } = admin.create(db, { actor: '3D', now: 'now', title: 'footprint', ops });
  const check = admin.check(db, { actor: '3D', now: 'now', id });
  if (!check.ok) return check;
  admin.submit(db, { actor: '3D', now: 'now', id });
  admin.approve(db, { actor: 'PO', now: 'now', id });
  return admin.publish(db, { actor: 'PO', now: 'now', id });
};

describe('variant footprints (0005)', () => {
  test('the test catalogue has the four the page used to keep for itself', () => {
    const rows = db.prepare('SELECT item_id, idx, footprint_json FROM variant WHERE footprint_json IS NOT NULL ORDER BY item_id, idx').all();
    assert.deepEqual(rows.map((r) => [r.item_id, r.idx, JSON.parse(r.footprint_json)]), [
      ['piece:desk', 1, { d_mm: 800 }],
      ['piece:dtable', 1, { w_mm: 1000, d_mm: 700 }],
      ['piece:dtable', 2, { w_mm: 1800, d_mm: 900 }],
      ['piece:rug', 1, { w_mm: 1600, d_mm: 2300 }],
    ]);
  });

  test('the fill script converts the page sizes to the catalogue frame and finds nothing left to fill', () => {
    assert.deepEqual(footprintOf('dtable', { sx: 1.8, sz: 0.9 }), { w_mm: 1800, d_mm: 900 });
    assert.deepEqual(footprintOf('rug', { sx: 1.6, sz: 2.3 }), { w_mm: 1600, d_mm: 2300 });
    assert.deepEqual(footprintOf('desk', { depth: 0.8 }), { d_mm: 800 });
    assert.deepEqual(footprintOf('sofa', { sx: 0.9, sz: 2.2 }), { w_mm: 2200, d_mm: 900 });   // drawn sideways: front along z
    assert.deepEqual(variantFootprintOps(db), []);
  });

  test('only { w_mm?, d_mm? } in positive whole millimetres, at least one side', () => {
    for (const bad of [{}, [800], 800, { h_mm: 800 }, { d_mm: 0 }, { d_mm: -5 }, { d_mm: 0.8 }, { d_mm: '800' }, { w_mm: 900, depth: 800 }]) {
      assert.throws(() => set('piece:island', 0, bad), RULE, JSON.stringify(bad));
    }
    assert.equal(get('piece:island', 0), null);
  });

  test('only on variants of room or range items that have no w/d/h of their own', () => {
    assert.throws(() => set('lib:coffee', 0, { d_mm: 500 }), RULE);          // fixed item with its own size
    assert.throws(() => set('piece:bed', 1, { d_mm: 1050 }), RULE);          // variants item
    assert.throws(() => db.prepare("INSERT INTO variant (item_id, idx, name, footprint_json) VALUES ('lib:coffee', 9, 'x', '{\"d_mm\":500}')").run(), RULE);
  });

  test('on a range item, each side within its range and on its step; a side the range does not have is refused', () => {
    for (const bad of [{ w_mm: 1100 }, { w_mm: 3600 }, { w_mm: 1650 }, { d_mm: 1250 }]) {
      assert.throws(() => set('piece:rug', 0, bad), RULE, JSON.stringify(bad));
    }
    assert.equal(get('piece:rug', 0), null);
  });

  test('filled once: a change set fills an empty one and the fill is logged with its revision; after that it never changes or goes away', () => {
    const published = publish([{ op: 'update', table: 'variant', key: { item_id: 'piece:island', idx: 0 }, values: { footprint_json: { w_mm: 1800, d_mm: 900 } } }]);
    assert.equal(published.revision, NEXT);
    const log = db.prepare("SELECT revision, before_json, after_json FROM catalog_change WHERE tbl = 'variant' AND row_key = 'piece:island#0' ORDER BY id DESC LIMIT 1").get();
    assert.equal(`r${log.revision}`, NEXT);
    assert.equal(JSON.parse(log.before_json).footprint_json, null);
    assert.deepEqual(JSON.parse(JSON.parse(log.after_json).footprint_json), { w_mm: 1800, d_mm: 900 });

    assert.throws(() => set('piece:island', 0, { w_mm: 2000, d_mm: 900 }), FROZEN);
    assert.throws(() => set('piece:island', 0, null), FROZEN);
    assert.throws(() => set('piece:rug', 1, { w_mm: 2000, d_mm: 2300 }), FROZEN);
    const refused = publish([{ op: 'update', table: 'variant', key: { item_id: 'piece:desk', idx: 1 }, values: { footprint_json: { d_mm: 900 } } }]);
    assert.equal(refused.ok, false);
    assert.match(refused.problems.join('\n'), FROZEN);
    assert.equal(get('piece:desk', 1), '{"d_mm":800}');
    // Other columns of a filled variant still change as usual.
    assert.doesNotThrow(() => db.prepare("UPDATE variant SET name = name WHERE item_id = 'piece:desk' AND idx = 1").run());
  });

  test('a variant added in a publish can still be completed in that same publish', () => {
    const published = publish([
      { op: 'insert', table: 'variant', key: { item_id: 'piece:dtable', idx: 3 }, values: { name: '圓餐桌 120', footprint_json: { w_mm: 1100, d_mm: 1100 } } },
      { op: 'update', table: 'variant', key: { item_id: 'piece:dtable', idx: 3 }, values: { footprint_json: { w_mm: 1200, d_mm: 1200 } } },
    ]);
    assert.ok(published.revision, JSON.stringify(published));
    assert.equal(get('piece:dtable', 3), '{"w_mm":1200,"d_mm":1200}');
  });
});
