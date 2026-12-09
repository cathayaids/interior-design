// AD-081 (B-061-1): RoomState v2 and normalizeRoomStateV2 (AD-061 plan §3, decisions §9).
import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, describe, test } from 'node:test';
import { seedCatalog } from '../../scripts/catalog-fixture.mjs';
import { catalogDocument } from '../../server/catalog-document.js';
import { createCatalogResolver } from '../../prototype/fast-route/lib/catalog-resolver.js';
import { emptyRoomState } from '../../prototype/fast-route/lib/edit-commands.js';
import { ROOM_STATE_V2_BYTES, RoomStateError, V1_FIELD_MAP, normalizeRoomStateV2 } from '../../prototype/fast-route/lib/room-state-v2.js';

let dir, catalog;
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'room-state-v2-'));
  seedCatalog({ db: join(dir, 'catalog.sqlite') });
  const db = new DatabaseSync(join(dir, 'catalog.sqlite'), { readOnly: true });
  try { catalog = createCatalogResolver(catalogDocument(db)); } finally { db.close(); }
});
after(() => rmSync(dir, { recursive: true, force: true }));

const room = () => ({
  v: 2, catalogRevision: 'r4', layoutRev: 'layout-2026-12-02',
  placements: [
    { instanceId: 'p1', selection: { itemId: 'piece:sofa', variantIndex: 0, finishOptionId: 'color/#C9D3C3' }, position: { x: -2.02, z: 0.25 },
      rotationY: Math.PI / 2, sizeMm: { w: 2300, d: 960, h: 780 }, origin: 'default' },
    { instanceId: 'p2', selection: { itemId: 'piece:sidetable', variantIndex: 0 }, position: { x: -2.1, z: 1.6 }, rotationY: 0, attachedTo: 'p1', origin: 'default' },
    { instanceId: 'p3', selection: { itemId: 'piece:rug', variantIndex: 1 }, position: { x: 0, z: 0 }, rotationY: 0, sizeMm: { w: 1600, d: 2300 }, origin: 'user', locked: true },
    { instanceId: 'p4', selection: { itemId: 'mock-chair-01', variantIndex: 0 }, position: { x: 1, z: 1 }, rotationY: -Math.PI / 2,
      quote: { unitPriceTwd: 4980, name: '試用單椅', variant: '灰' }, origin: 'user' },
    { instanceId: 'p5', custom: { kind: 'own', sizeMm: { w: 900, d: 450, h: 750 }, label: '舊書櫃', color: 'color/#AA8844' }, position: { x: 1.5, z: -1.8 },
      rotationY: 0, origin: 'user', hidden: true },
    { instanceId: 'p6', selection: { itemId: 'piece:counter', variantIndex: 0 }, position: { x: 0, z: -2 }, rotationY: 0, sizeMm: { w: 3200, d: 600, h: 880 }, origin: 'default' },
  ],
  removedDefaults: [{ instanceId: 'p7', selection: { itemId: 'piece:plant', variantIndex: 0 }, position: { x: 2, z: 2 }, rotationY: 0 }],
  surfaceFinishes: { floor: 'floor/淺橡木', wall: 'color/#C9D3C3' },
  style: { name: '無印日式' },
});
const issues = (raw, options) => {
  try { normalizeRoomStateV2(raw, options); } catch (e) { assert.ok(e instanceof RoomStateError, e.message); return e; }
  assert.fail('expected a RoomStateError');
};
const paths = (e) => e.issues.map((i) => i.path);

describe('normalizeRoomStateV2', () => {
  test('a valid room normalises, with and without the catalogue; defaults are dropped and the counter is above every p<N>', () => {
    const out = normalizeRoomStateV2(room(), { catalog });
    assert.deepEqual(normalizeRoomStateV2(room()), out);
    assert.equal(out.nextInstance, 8);
    assert.equal(out.placements[0].locked, undefined);
    assert.equal(out.placements[2].locked, true);
    assert.equal(out.placements[4].custom.color, 'color/#aa8844');
    assert.equal(out.placements[3].rotationY, 1.5 * Math.PI);           // angles in [0, 2π)
    assert.deepEqual(out.surfaceFinishes, { floor: 'floor/淺橡木', wall: 'color/#c9d3c3' });
    assert.deepEqual(Object.keys(out), ['v', 'catalogRevision', 'layoutRev', 'nextInstance', 'placements', 'removedDefaults', 'surfaceFinishes', 'style']);
  });

  test('normalising twice gives the same bytes', () => {
    const once = normalizeRoomStateV2(room(), { catalog });
    const twice = normalizeRoomStateV2(JSON.parse(JSON.stringify(once)), { catalog });
    assert.equal(JSON.stringify(twice), JSON.stringify(once));
    // keys in another order, explicit false flags and an angle past 2π give the same document
    const shuffled = room();
    shuffled.placements[0] = { origin: 'default', rotationY: Math.PI / 2 + 2 * Math.PI, sizeMm: { h: 780, d: 960, w: 2300 }, position: { z: 0.25, x: -2.02 },
      selection: { finishOptionId: 'color/#C9D3C3', variantIndex: 0, itemId: 'piece:sofa' }, instanceId: 'p1', locked: false, hidden: false };
    assert.equal(JSON.stringify(normalizeRoomStateV2(shuffled, { catalog })), JSON.stringify(once));
  });

  test('a repeated instanceId (also between placements and removedDefaults), a missing selection or catalogRevision: validation error', () => {
    const twice = room();
    twice.placements[1].instanceId = 'p1';
    assert.deepEqual(paths(issues(twice)), ['.placements[1].instanceId']);
    const removed = room();
    removed.removedDefaults[0].instanceId = 'p3';
    assert.deepEqual(paths(issues(removed)), ['.removedDefaults[0].instanceId']);
    const noSelection = room();
    delete noSelection.placements[1].selection;
    assert.deepEqual(paths(issues(noSelection)), ['.placements[1].selection']);
    const noRevision = room();
    delete noRevision.catalogRevision;
    const e = issues(noRevision);
    assert.equal(e.status, 400);
    assert.equal(e.code, 'invalid_room_state');
    assert.deepEqual(paths(e), ['.catalogRevision']);
    for (const field of ['layoutRev', 'origin']) {
      const r = room();
      if (field === 'origin') delete r.placements[0].origin; else delete r[field];
      assert.ok(issues(r).issues.length, field);
    }
  });

  test('a fixed-size item with sizeMm, or a user: variant: validation error', () => {
    const fixed = room();
    fixed.placements[3].sizeMm = { w: 600, d: 600, h: 800 };
    assert.deepEqual(paths(issues(fixed, { catalog })), ['.placements[3].sizeMm']);
    const user = room();
    user.placements[0].selection.variantRef = 'user:abc';
    assert.match(issues(user).issues[0].message, /D6/);
    // range: within the rug's range and on its step
    const rug = room();
    rug.placements[2].sizeMm = { w: 1650, d: 3600 };
    assert.deepEqual(paths(issues(rug, { catalog })), ['.placements[2].sizeMm.w', '.placements[2].sizeMm.d']);
    // a size the layout computed (origin default, and removed defaults) only has to be in range (PO 2026-12-03)
    rug.placements[2].origin = 'default';
    assert.deepEqual(paths(issues(rug, { catalog })), ['.placements[2].sizeMm.d']);
    rug.placements[2].sizeMm = { w: 1650, d: 1950 };
    assert.deepEqual(normalizeRoomStateV2(rug, { catalog }).placements[2].sizeMm, { w: 1650, d: 1950 });
    const removedRug = room();
    removedRug.removedDefaults.push({ instanceId: 'p8', selection: { itemId: 'piece:rug', variantIndex: 0 }, position: { x: 0, z: 0 }, rotationY: 0, sizeMm: { w: 2350, d: 2400 } });
    assert.deepEqual(normalizeRoomStateV2(removedRug, { catalog }).removedDefaults[1].sizeMm, { w: 2350, d: 2400 });
  });

  test('catalogue checks: unknown items, finishes that are not the item\'s, unknown surface finishes', () => {
    const r = room();
    r.placements[1].selection.itemId = 'lib:nope';
    r.placements[3].selection.finishOptionId = 'floor/淺橡木';
    r.surfaceFinishes.floor = 'floor/nope';
    assert.deepEqual(paths(issues(r, { catalog })), ['.placements[1].selection', '.placements[3].selection.finishOptionId', '.surfaceFinishes.floor']);
  });

  test('attachedTo (D4 a): another placement of the room that follows nobody', () => {
    const self = room();
    self.placements[1].attachedTo = 'p2';
    assert.deepEqual(paths(issues(self)), ['.placements[1].attachedTo']);
    const missing = room();
    missing.placements[1].attachedTo = 'p9';
    assert.deepEqual(paths(issues(missing)), ['.placements[1].attachedTo']);
    const chain = room();
    chain.placements[3].attachedTo = 'p2';
    assert.deepEqual(paths(issues(chain)), ['.placements[3].attachedTo']);
  });

  test('removed defaults keep whom they followed (D4 a with D5 a): a placed or removed main piece; a placed companion follows a placed one', () => {
    const r = room();
    r.removedDefaults.push({ instanceId: 'p8', selection: { itemId: 'piece:nightA', variantIndex: 0 }, position: { x: 1, z: 2 }, rotationY: 0, attachedTo: 'p9' },
      { instanceId: 'p9', selection: { itemId: 'piece:bed', variantIndex: 0 }, position: { x: 1, z: 1 }, rotationY: 0 },
      { instanceId: 'p10', selection: { itemId: 'piece:lamp', variantIndex: 0 }, position: { x: -2, z: 2 }, rotationY: 0, attachedTo: 'p1' });
    const out = normalizeRoomStateV2(r, { catalog });
    assert.equal(out.removedDefaults[1].attachedTo, 'p9');
    assert.equal(out.removedDefaults[3].attachedTo, 'p1');
    const chain = structuredClone(r);
    chain.removedDefaults[2].attachedTo = 'p1';                 // p8 → p9 → p1
    assert.deepEqual(paths(issues(chain)), ['.removedDefaults[1].attachedTo']);
    const placedOnRemoved = room();
    placedOnRemoved.placements[1].attachedTo = 'p7';            // p7 is a removed default
    assert.deepEqual(paths(issues(placedOnRemoved)), ['.placements[1].attachedTo']);
  });

  test('with the catalogue, legacy short ids are stored as canonical ids, so the same piece is always written the same way', () => {
    const r = room();
    r.placements.push({ instanceId: 'p11', selection: { itemId: 'lamp', variantIndex: 0 }, position: { x: 0, z: 1 }, rotationY: 0, origin: 'user' },
      { instanceId: 'p12', selection: { itemId: 'piece:chair', variantIndex: 0, finishOptionId: 'brick' }, position: { x: 1, z: 0 }, rotationY: 0, origin: 'default' });
    const out = normalizeRoomStateV2(r, { catalog });
    assert.equal(out.placements[6].selection.itemId, 'addable:lamp');
    assert.equal(out.placements[7].selection.finishOptionId, 'piece/chair/brick');
    assert.equal(out.placements[0].selection.finishOptionId, 'color/#c9d3c3');
    assert.equal(JSON.stringify(normalizeRoomStateV2(out, { catalog })), JSON.stringify(out));
    // without a catalogue the ids stay as given (only colours are lower-cased)
    assert.equal(normalizeRoomStateV2(r).placements[6].selection.itemId, 'lamp');
    assert.equal(r.placements[6].selection.itemId, 'lamp');      // the input is not changed
  });

  test('shape: unknown fields, bad units and custom pieces are refused with every problem listed', () => {
    const r = room();
    r.placements[0].sizes = { w: 1 };                  // a v1 field
    r.placements[1].position = { x: 0.5 };
    r.placements[2].sizeMm = { w: 1.6, d: 2300 };      // metres where millimetres belong
    r.placements[4].custom.sizeMm = { w: 900, d: 450 }; // an own piece needs its height
    r.placements[4].selection = { itemId: 'lib:coffee', variantIndex: 0 };
    r.extra = 1;
    const e = issues(r);
    assert.deepEqual(paths(e).sort(), ['.extra', '.placements[0].sizes', '.placements[1].position', '.placements[2].sizeMm',
      '.placements[4].custom.sizeMm.h', '.placements[4].selection'].sort());
    assert.equal(issues({ v: 1 }).issues[0].path, '.v');
    assert.equal(issues(null).status, 400);
  });

  test('larger than 64 KiB: 413', () => {
    const r = room();
    r.placements = Array.from({ length: 400 }, (_, i) => ({ instanceId: `p${i + 1}`, selection: { itemId: 'piece:plant', variantIndex: 0 },
      position: { x: 0.123456789, z: 0.987654321 }, rotationY: 0.5, origin: 'user', quote: { unitPriceTwd: 1, name: 'x'.repeat(100) } }));
    assert.ok(JSON.stringify(r).length > ROOM_STATE_V2_BYTES);
    const e = issues(r);
    assert.equal(e.status, 413);
    assert.equal(e.code, 'room_state_too_large');
  });

  test('every v1 field has a place in v2 (plan §3); the exceptions are D1 a\'s custom', () => {
    assert.deepEqual(Object.keys(V1_FIELD_MAP).sort(), Object.keys(emptyRoomState()).sort());
    const v2Fields = new Set(['v', 'catalogRevision', 'layoutRev', 'nextInstance', 'placements', 'removedDefaults', 'surfaceFinishes', 'style']);
    for (const [v1, where] of Object.entries(V1_FIELD_MAP)) assert.ok(v2Fields.has(where.split(/[[.\s]/)[0]), `${v1} → ${where}`);
    const out = normalizeRoomStateV2(room(), { catalog });
    // the four kinds of v1 content that need D1 a land in custom (own) or as values (colours), nothing is dropped
    assert.equal(out.placements[4].custom.kind, 'own');
    assert.equal(out.placements[0].selection.finishOptionId, 'color/#c9d3c3');
    assert.deepEqual(out.placements[2].sizeMm, { w: 1600, d: 2300 });
    assert.deepEqual(out.placements[0].sizeMm, { w: 2300, d: 960, h: 780 });
  });
});
