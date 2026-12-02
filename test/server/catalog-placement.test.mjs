// AD-054 × AD-062: the placement engine reads its item records from the furniture catalogue SQLite.
import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, describe, test } from 'node:test';
import { importCatalog } from '../../scripts/catalog-import.mjs';
import { placementRecords } from '../../server/catalog-placement.js';
import { PLACEMENT_RULES } from '../../prototype/fast-route/lib/placement-rules.js';
import { evaluatePlacements } from '../../prototype/fast-route/lib/placement-validation.js';

const room = { bounds: { x: 0, z: 0, w: 6, d: 6, h: 3, source: 'measured' } };

describe('placement engine on the furniture catalogue', () => {
  let dir, db;
  before(async () => {
    dir = mkdtempSync(join(tmpdir(), 'catalog-placement-'));
    await importCatalog({ db: join(dir, 'catalog.sqlite'), now: '2026-12-02T00:00:00.000Z' });
    db = new DatabaseSync(join(dir, 'catalog.sqlite'));
  });
  after(() => { db?.close(); rmSync(dir, { recursive: true, force: true }); });
  const one = (sql, ...args) => Object.values(db.prepare(sql).get(...args))[0];
  const place = (id, itemId, x, z, extra = {}) => ({ id, x, z, ...placementRecords(db, itemId, extra.idx ?? 0), ...extra });
  const evaluate = (placements) => evaluatePlacements({ profile: PLACEMENT_RULES, geometry: room, placements });

  test('schema 2 adds the placement fields, all empty after the first import', () => {
    assert.equal(one('PRAGMA user_version'), 2);
    for (const table of ['item', 'variant']) {
      assert.equal(one(`SELECT count(*) FROM ${table} WHERE clearance_json IS NOT NULL OR specs_json IS NOT NULL
        OR needs_json IS NOT NULL OR knockdown IS NOT NULL`), 0, table);
    }
    assert.equal(one('SELECT count(*) FROM item WHERE placement_category IS NOT NULL'), 0);
  });

  test('every catalogue variant converts to engine records; sizes go from mm to cm', () => {
    const variants = db.prepare('SELECT item_id, idx, w_mm, d_mm, h_mm FROM variant').all();
    assert.ok(variants.length > 100);
    for (const v of variants) {
      const { item, variant } = placementRecords(db, v.item_id, v.idx);
      assert.equal(item.category, one('SELECT category_id FROM item WHERE id = ?', v.item_id));
      if (v.w_mm == null) assert.equal(variant.size, undefined);
      else assert.deepEqual(variant.size, { w: v.w_mm / 10, d: v.d_mm / 10, h: v.h_mm / 10 });
    }
    assert.throws(() => placementRecords(db, 'lib:nope'), RangeError);
    assert.throws(() => placementRecords(db, 'piece:bed', 99), RangeError);
  });

  test('the rule table and the catalogue use the same category keys', () => {
    // Keys only reachable through placement_category wait for the PO's item list (AD-054 handoff).
    const finer = new Set(['hinged-wardrobe', 'drawer-cabinet']);
    for (const key of Object.keys(PLACEMENT_RULES.categories).filter((k) => !finer.has(k))) {
      assert.ok(one("SELECT count(*) FROM item WHERE category_id = ? AND status = 'active'", key) > 0, key);
    }
    for (const key of finer) assert.equal(one('SELECT count(*) FROM category WHERE id = ?', key), 0, key);
    // The sofa's comfort rule is measured against the coffee table category.
    assert.equal(PLACEMENT_RULES.categories.sofa.clearance.front.against, 'table');
    assert.ok(one("SELECT count(*) FROM item WHERE category_id = 'table'") > 0);
  });

  test('§8-3 with catalogue pieces: a sofa on the rug and a dining chair tucked under the table do not collide', () => {
    const report = evaluate([
      place('rug', 'piece:rug', -1.5, -1.5, { size: { w: 2.3, d: 1.6, h: 0.01 } }),
      place('sofa', 'model:sofa02', -1.5, -1.5),
      place('table', 'piece:dtable', 1.5, 1.5, { size: { w: 1.4, d: 0.8, h: 0.75 } }),
      place('seat', 'piece:dchair', 1.5, 1.9, { turn: Math.PI, hostId: 'table' }),
    ]);
    assert.deepEqual(report.findings.filter((f) => f.ruleId === 'placement.collision'), []);
    assert.equal(report.applicable, true);
  });

  test('§8-4 with catalogue pieces: a category without clearance data is unverified and never blocks', () => {
    const report = evaluate([place('cabinet', 'lib:cnCabinet', 0, 0)]);
    assert.equal(report.applicable, true);
    assert.deepEqual(report.findings.filter((f) => f.severity === 'conflict'), []);
  });

  test('§8-1 through placement_category and an item override: the drawer front needs 76 cm, a sliding door 60 cm', () => {
    // Test data only: which catalogue items are drawer cabinets or wardrobes is the PO's call.
    db.prepare("UPDATE item SET placement_category = 'drawer-cabinet' WHERE id = 'lib:drawer'").run();
    try {
      const drawer = place('drawer', 'lib:drawer', 0, 0);
      assert.equal(drawer.item.category, 'drawer-cabinet');
      // lib:drawer is 68 cm deep, so its front is at z = 0.34; the bed starts 50 cm further. The bed is in the catalogue
      // frame (AD-069: 150 wide × 200 deep, headboard at −z), so its centre is 1.0 m past its back edge.
      const bed = place('bed', 'piece:bed', 0, 0.34 + 0.5 + 1.0, { idx: 3 });
      const conflict = evaluate([drawer, bed]).findings.find((f) => f.ruleId === 'placement.access' && f.objects[0] === 'drawer');
      assert.deepEqual([conflict.severity, conflict.objects, conflict.direction, conflict.deficitCm], ['conflict', ['drawer', 'bed'], 'front', 26]);
      assert.equal(conflict.data, 'derived');    // the frozen category default is a derived value (AD-054 §6-5)

      db.prepare(`UPDATE item SET clearance_json = '{"front":{"mm":600,"kind":"access","shareable":false}}',
        clearance_source = 'stated' WHERE id = 'lib:drawer'`).run();
      const sliding = place('drawer', 'lib:drawer', 0, 0);
      assert.deepEqual(sliding.item.clearance, { front: { cm: 60, kind: 'access', shareable: false } });
      assert.equal(sliding.item.clearanceSource, 'written');
      const again = evaluate([sliding, bed]).findings.find((f) => f.ruleId === 'placement.access' && f.objects[0] === 'drawer');
      assert.deepEqual([again.deficitCm, again.data], [10, 'verified']);   // stated by the item, measured size
      assert.equal(one("SELECT count(*) FROM catalog_change WHERE tbl = 'item' AND row_key = 'lib:drawer' AND after_json LIKE '%clearance%'") >= 2, true);
    } finally {
      db.prepare("UPDATE item SET placement_category = NULL, clearance_json = NULL, clearance_source = NULL WHERE id = 'lib:drawer'").run();
    }
  });

  test('the database refuses unpaired clearance, prices in specs and part-centimetre clearance', () => {
    assert.throws(() => db.prepare(`UPDATE item SET clearance_json = '{"front":{"mm":600,"kind":"access","shareable":false}}'
      WHERE id = 'lib:drawer'`).run(), /clearance_source/);
    assert.throws(() => db.prepare(`UPDATE variant SET specs_json = '{"price":1200}' WHERE item_id = 'lib:drawer'`).run(), /offers/);
    assert.throws(() => db.prepare("UPDATE item SET placement_category = 'Drawer Cabinet' WHERE id = 'lib:drawer'").run(), /CHECK/);
    db.prepare(`UPDATE variant SET clearance_json = '{"front":{"mm":605,"kind":"access","shareable":false}}',
      clearance_source = 'measured' WHERE item_id = 'lib:drawer'`).run();
    try {
      assert.throws(() => placementRecords(db, 'lib:drawer'), /whole centimetres/);
    } finally {
      db.prepare("UPDATE variant SET clearance_json = NULL, clearance_source = NULL WHERE item_id = 'lib:drawer'").run();
    }
  });

  // Open question for PO and 3D (AD-054 handoff): the catalogue bed is 2000 mm along x with its head at −x, the way
  // layout.js places it, but the bed rule puts its 60 cm access on the left and right, i.e. at the head and foot.
  test.todo('a bed against its headboard wall gets no access finding at the head');
});
