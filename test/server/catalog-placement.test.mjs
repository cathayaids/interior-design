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
import { placementFromLayout } from '../../prototype/fast-route/lib/catalog-frame.js';
import { roomLayout } from '../../prototype/fast-route/lib/layout.js';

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

  test('schema 2 adds the placement fields; the first import fills only the PO\'s drawer cabinets', () => {
    assert.equal(one('PRAGMA user_version'), 5);
    for (const table of ['item', 'variant']) {
      assert.equal(one(`SELECT count(*) FROM ${table} WHERE clearance_json IS NOT NULL OR specs_json IS NOT NULL
        OR needs_json IS NOT NULL OR knockdown IS NOT NULL`), 0, table);
    }
    // PO 2026-12-02: the three drawer cabinets; door cabinets stay unclassified.
    assert.deepEqual(db.prepare('SELECT id, placement_category FROM item WHERE placement_category IS NOT NULL ORDER BY id').all()
      .map((r) => [r.id, r.placement_category]),
      [['lib:commode', 'drawer-cabinet'], ['lib:drawer', 'drawer-cabinet'], ['lib:drawerCab', 'drawer-cabinet']]);
  });

  test('every catalogue variant converts to engine records; sizes go from mm to cm', () => {
    const variants = db.prepare('SELECT item_id, idx, w_mm, d_mm, h_mm FROM variant').all();
    assert.ok(variants.length > 100);
    for (const v of variants) {
      const { item, variant } = placementRecords(db, v.item_id, v.idx);
      assert.equal(item.category, one('SELECT coalesce(placement_category, category_id) FROM item WHERE id = ?', v.item_id));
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
    // A rule may exempt categories (the bed's bedside tables); they must exist too.
    for (const rule of Object.values(PLACEMENT_RULES.categories).flatMap((c) => Object.values(c.clearance ?? {}))) {
      for (const key of rule.except ?? []) assert.ok(one('SELECT count(*) FROM item WHERE category_id = ?', key) > 0, key);
    }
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
      assert.equal(one("SELECT count(*) FROM catalog_change WHERE tbl = 'item' AND row_key = 'lib:drawer' AND after_json LIKE '%clearance%'") >= 1, true);
    } finally {
      db.prepare("UPDATE item SET clearance_json = NULL, clearance_source = NULL WHERE id = 'lib:drawer'").run();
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

  // AD-069 + placement-v2: the default rooms as layout.js draws them, converted in the one place (catalog-frame.js) and
  // read from the catalogue. Before AD-069 the bed's head against its wall was a conflict and the desk by the window
  // stood outside the room.
  function defaultRoom(size) {
    const { layout } = roomLayout(size);
    const keyOf = (p) => String(p.key ?? p.t ?? '').split(':')[0];
    const boxes = [
      ...Object.entries(layout).filter(([, p]) => p && typeof p === 'object' && Number.isFinite(p.sx) && Number.isFinite(p.x)),
      ...(layout.fixtures ?? []).map((f, i) => [keyOf(f), f, `#${i}`]),
    ];
    const host = boxes.find(([k]) => k === 'dtable' || k === 'desk');
    return boxes.filter(([key]) => one('SELECT count(*) FROM item WHERE id = ?', `piece:${key}`)).map(([key, box, n = '']) => {
      const { item, variant } = placementRecords(db, `piece:${key}`);
      const { size: footprint, ...at } = placementFromLayout(key, box);
      // Height: the variant's, or the measured height of a room-sized piece (AD-070); none leaves it unverified.
      const h = key === 'rug' ? 0.01 : (variant.size?.h ?? item.height) / 100;
      const y = item.wall === 'ceiling' ? size.h - h : Number.isFinite(item.mountedAt) ? item.mountedAt / 100 : undefined;
      // The layout's own box is the placed size (room-sized pieces, chosen variants); the catalogue gives the height.
      return { id: key + n, ...at, item, variant: { ...variant, size: undefined }, size: { ...footprint, h }, y,
        hostId: key === 'dchair' && host ? host[0] + host[2] : undefined };
    });
  }
  const ROOMS = [...['客廳', '臥室', '餐廳', '書房', '廚房', '衛浴'].map((space) => ({ w: 5, d: 4.2, h: 2.8, space })),
    { w: 5, d: 4.2, h: 2.8, space: '書房', deskByWindow: true }];

  test('AD-069: every default room, converted from layout.js and read from the catalogue, has no conflict', () => {
    for (const size of ROOMS) {
      const placements = defaultRoom(size);
      assert.ok(placements.length >= 2, size.space);   // the desk by the window: desk and chair
      const bounds = { x: 0, z: 0, w: size.w, d: size.d, h: size.h, source: 'measured' };
      const report = evaluatePlacements({ profile: PLACEMENT_RULES, geometry: { bounds }, placements });
      assert.deepEqual(report.findings.filter((f) => f.severity === 'conflict'), [], `${size.space}${size.deskByWindow ? ' (desk by the window)' : ''}`);
    }
  });

  // AD-070: with the measured heights every pair of pieces is really compared. The only unverified checks left are the
  // inputs this test does not give (doors, windows, aisles, columns, wall spans, measured gaps) and pieces whose
  // category has no clearance rule.
  test('AD-070: the default rooms have no unexpected unverified check; the wall cabinet is checked against the counter', () => {
    const NOT_GIVEN = new Set(['placement.door', 'placement.window', 'placement.aisle', 'placement.column', 'placement.wall',
      'placement.aisle-width', 'placement.door-bed']);
    for (const size of ROOMS) {
      const placements = defaultRoom(size);
      const bounds = { x: 0, z: 0, w: size.w, d: size.d, h: size.h, source: 'measured' };
      const report = evaluatePlacements({ profile: PLACEMENT_RULES, geometry: { bounds }, placements });
      const noRule = (id) => !PLACEMENT_RULES.categories[placements.find((p) => p.id === id)?.item.category]?.clearance;
      const unexpected = [...report.checks, ...report.findings].filter((c) => c.data === 'unverified')
        .filter((c) => !(NOT_GIVEN.has(c.ruleId) && c.objects.at(-1) === 'room'))
        .filter((c) => !(c.ruleId === 'placement.access' && c.objects.length === 1 && noRule(c.objects[0])));
      assert.deepEqual(unexpected, [], `${size.space}${size.deskByWindow ? ' (desk by the window)' : ''}`);
    }
    const kitchen = defaultRoom({ w: 5, d: 4.2, h: 2.8, space: '廚房' });
    const upper = kitchen.find((p) => p.id.startsWith('upper')), counter = kitchen.find((p) => p.id.startsWith('counter'));
    assert.deepEqual([upper.y, upper.size.h, counter.size.h], [1.5, 0.7, 0.92]);   // 3D's AD-070 measurements
    const report = evaluatePlacements({ profile: PLACEMENT_RULES, geometry: { bounds: { x: 0, z: 0, w: 5, d: 4.2, h: 2.8 } }, placements: kitchen });
    const pair = report.checks.find((c) => c.ruleId === 'placement.collision' && c.objects.includes(upper.id) && c.objects.includes(counter.id));
    assert.ok(pair && pair.data !== 'unverified', 'the cabinet and the counter are compared');
    assert.deepEqual(report.findings.filter((f) => f.ruleId === 'placement.collision'), []);   // 920 mm top, 1500 mm underside
    // The same pair with the cabinet hanging into the counter's height would collide: the check is real.
    const low = evaluatePlacements({ profile: PLACEMENT_RULES, placements: kitchen.map((p) => (p === upper ? { ...p, y: 0.5 } : p)) });
    assert.ok(low.findings.some((f) => f.ruleId === 'placement.collision' && f.objects.includes(upper.id) && f.objects.includes(counter.id)));
  });

  test('placement-v2 with the catalogue bed: a drawer cabinet facing its long side needs 76 cm, not 76 + 60', () => {
    const size = { w: 5, d: 4.2, h: 2.8, space: '臥室' };
    const room = defaultRoom(size).filter((p) => ['bed', 'nightA', 'nightB'].includes(p.id));
    const bed = room.find((p) => p.id === 'bed');
    const longSide = bed.z + bed.size.w / 2;   // turned a quarter: the bed's width runs along z
    // Facing the bed, towards its foot so the bedside table at the head is out of the way.
    const drawerAt = (gap) => place('drawer', 'lib:drawer', bed.x + 0.5, longSide + gap + 0.34, { turn: Math.PI });
    const check = (gap) => evaluate([...room, drawerAt(gap)]).findings.filter((f) => f.severity === 'conflict')
      .map((f) => [f.ruleId, f.objects.join('→'), f.deficitCm]);
    assert.deepEqual(check(0.8), []);
    // 50 cm: short of the drawer's 76 cm and of the bed's own 60 cm walkway
    assert.deepEqual(check(0.5), [['placement.access', 'bed→drawer', 10], ['placement.access', 'drawer→bed', 26]]);
  });
});
