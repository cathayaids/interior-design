// #188: a room saved in the new format (v2) keeps the toilet, shower and counter style in 3D, and every size card of
// 換一款 measures its own size. Both used to work only in v1 rooms (catalogue off).
import '../../prototype/fast-route/test/three-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { seedCatalog } from '../../scripts/catalog-fixture.mjs';
import { catalogDocument } from '../../server/catalog-document.js';
import { createCatalogResolver } from '../../prototype/fast-route/lib/catalog-resolver.js';
import { adaptCatalogDocument } from '../../prototype/fast-route/lib/catalog-adapter.js';
import { installEditFurniture } from '../../prototype/fast-route/lib/edit-furniture-catalog.js';
import { apply, emptyRoomState, setCatalog } from '../../prototype/fast-route/lib/edit-commands.js';
import { roomLayout } from '../../prototype/fast-route/lib/layout.js';
import { convertV1ToV2 } from '../../prototype/fast-route/lib/room-convert.js';
import { setPlacementCatalog } from '../../prototype/fast-route/lib/placements-layout.js';
// three.js resolves through three-env's hook, which only applies to imports made after it ran.
const { pieceItems } = await import('../../prototype/fast-route/lib/scene.js');
const { diffPieces } = await import('../../prototype/fast-route/lib/room3d.js');

const folder = mkdtempSync(join(tmpdir(), 'i188-'));
let doc;
try { seedCatalog({db:join(folder, 'catalog.sqlite')}); const db = new DatabaseSync(join(folder, 'catalog.sqlite')); try { doc = catalogDocument(db); } finally { db.close(); } }
finally { rmSync(folder, {recursive:true, force:true}); }
const catalog = createCatalogResolver(doc), adapted = adaptCatalogDocument(doc);
installEditFurniture(adapted.furniture); setCatalog(adapted.catalogue, adapted.library.items); setPlacementCatalog(catalog);

const bath = {w:2.2, d:2.4, h:2.6, space:'衛浴', key:'bath', catalog};
const kitchen = {w:3, d:3.2, h:2.6, space:'廚房', key:'kitchen', catalog};
const v1 = (variants = {}) => ({...emptyRoomState(), variants});
const v2 = (room, variants = {}) => convertV1ToV2(room, v1(variants), catalog).state;
const layoutOf = (room, edits) => roomLayout({...room, edits});
const fixture = (room, edits, t) => layoutOf(room, edits).layout.fixtures.find(f => f.t === t);

test('a v2 room keeps each fixture style that v1 had (壁掛馬桶, 固定淋浴隔屏, 石英石)', () => {
  const hung = v2(bath, {toilet:1, shower:1});
  assert.equal(hung.v, 2);
  assert.equal(pieceItems(layoutOf(bath, hung)).toilet.variant, 1);
  assert.equal(pieceItems(layoutOf(bath, hung)).shower.variant, 1);
  assert.equal(fixture(kitchen, v2(kitchen, {counter:1}), 'counter').variant, 1);
  // Style 0 stays absent, so a plain v2 room still matches the v1 drawing.
  assert.equal(pieceItems(layoutOf(bath, v2(bath))).toilet.variant, undefined);
});

test('picking a fixture style in a v2 room changes the 3D model', () => {
  const room = {...bath, edits:v2(bath)};
  const before = layoutOf(bath, room.edits);
  for (const target of ['toilet', 'shower']) {
    const after = layoutOf(bath, apply(room.edits, {op:'swap', target, variant:1}, room));
    assert.equal(pieceItems(after)[target].variant, 1, target);
    assert.equal(diffPieces(before, pieceItems(before), after).rebuild, true, target + ' is rebuilt');
  }
  const k = {...kitchen, edits:v2(kitchen)};
  assert.equal(fixture(kitchen, apply(k.edits, {op:'swap', target:'counter', variant:1}, k), 'counter').variant, 1);
});

test('each 浴櫃 size card measures its own width in a v2 room, as in v1', () => {
  // The page's sizeMark: the room as the swap would leave it.
  const width = (edits, index) => {
    const room = {...bath, edits};
    const vanity = layoutOf(bath, apply(edits, {op:'swap', target:'vanity', variant:index}, room)).layout.fixtures.find(f => f.t === 'vanity');
    return Math.round(Math.max(vanity.sx, vanity.sz) * 100);
  };
  const widths = edits => [0, 1, 2].map(index => width(edits, index));
  const old = widths(v1()), now = widths(v2(bath));
  assert.equal(new Set(old).size, 3, 'three different widths: ' + old);
  assert.deepEqual(now, old);
  // Also when the room already has a different 浴櫃 than the first card.
  assert.deepEqual(widths(v2(bath, {vanity:2})), old);
});
