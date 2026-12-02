// AD-083 (B-061-4): convertV1ToV2 and its loss report.
// Every room is checked twice against v1: each placement, projected back to the layout's frame, stands where v1 drew
// the piece (position, turn, footprint); and the whole 3D scene drawn from the v2 state alone (helpers/draw-v2.mjs,
// the room plus placements and the catalogue) equals v1's sceneSpec piece by piece. The only pieces allowed to differ
// are the ones a size loss names.
import '../../prototype/fast-route/test/three-env.mjs';
import { strict as assert } from 'node:assert';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { seedCatalog } from '../../scripts/catalog-fixture.mjs';
import { catalogDocument } from '../../server/catalog-document.js';
import { createCatalogResolver } from '../../prototype/fast-route/lib/catalog-resolver.js';
import { frameTurn } from '../../prototype/fast-route/lib/catalog-frame.js';
import { apply, emptyRoomState, findFreeSpot, normalizeRoomState, validate } from '../../prototype/fast-route/lib/edit-commands.js';
import { normAngle, quarter, roomLayout, roomSize } from '../../prototype/fast-route/lib/layout.js';
import { V1_LAYOUT_REV, convertV1ToV2 } from '../../prototype/fast-route/lib/room-convert.js';
import { normalizeRoomStateV2 } from '../../prototype/fast-route/lib/room-state-v2.js';
import { drawV2 } from './helpers/draw-v2.mjs';

const { sceneSpec } = await import('../../prototype/fast-route/lib/scene.js');
const { STYLES } = await import('../../prototype/fast-route/lib/taste.js');

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const GOLDEN = join(REPO, 'prototype/fast-route/test/golden/rooms.mjs');   // AD-085; used once it is on the branch
const H = 2.8;
const SIZES = {
  客廳: [[3.0, 2.6], [3.6, 3.2], [5.6, 4.7]], 臥室: [[2.6, 2.8], [3.4, 3.6], [4.2, 3.8]], 餐廳: [[2.4, 2.4], [3.4, 3.0], [4.5, 4.0]],
  廚房: [[2.0, 2.2], [3.0, 3.0], [4.2, 3.6]], 衛浴: [[1.5, 2.0], [2.0, 2.4], [2.8, 3.0]], 書房: [[2.2, 2.4], [3.0, 3.2], [4.0, 3.6]],
};

let dir, catalog;
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'room-convert-'));
  seedCatalog({ db: join(dir, 'catalog.sqlite') });
  const db = new DatabaseSync(join(dir, 'catalog.sqlite'), { readOnly: true });
  try { catalog = createCatalogResolver(catalogDocument(db)); } finally { db.close(); }
});
after(() => rmSync(dir, { recursive: true, force: true }));

const plain = (space, [w, d], extra = {}) => ({ w, d, h: H, space, ...extra, edits: emptyRoomState() });
const piece = (room, key) => roomLayout(room).layout[key];
function edited(room, commands) {
  let current = room;
  for (const make of commands) {
    const cmd = typeof make === 'function' ? make(current) : make;
    const verdict = validate(current, cmd);
    assert.ok(verdict.ok, `${room.space} ${JSON.stringify(cmd)}: ${verdict.reason}`);
    current = { ...current, edits: apply(current.edits, cmd, current) };
  }
  return current;
}
const SKETCH = 'data:image/png;base64,AAAA';

/** Plain rooms of every kind and size, plus rooms with every kind of v1 edit (built once; tests only read them). */
let built;
function rooms() {
  if (built) return built;
  const out = built = {};
  for (const [space, sizes] of Object.entries(SIZES)) sizes.forEach((wd, i) => { out[`${space}-${i}`] = plain(space, wd); });
  out.openKitchen = plain('廚房', [3.0, 3.0], { openKitchen: true });
  const living = plain('客廳', [5.6, 4.7]);
  const table = piece(living, 'table');
  out.livingEdited = edited({ ...living, edits: normalizeRoomState({ ...emptyRoomState(), curatedItems: [{
    slotId: 'table', productId: 'mock-table-03', name: '測試商品', variant: '合成', unitPriceTwd: 23800,
    dimensionsMm: { width: 560, depth: 560, height: 400 }, placement: { x: table.x, z: table.z, sx: 0.56, sz: 0.56, height: 0.4, rotationDegrees: 0 } }] }) }, [
    (r) => ({ op: 'move', target: 'sofa', x: piece(r, 'sofa').x + 0.12, z: piece(r, 'sofa').z }),
    { op: 'rotate', target: 'chair', ry: Math.PI / 2 },
    { op: 'remove', target: 'plant' },
    { op: 'resize', target: 'rug', w: 2.4, d: 3.0 },
    { op: 'material', target: 'sofa', material: 'linen' },
    { op: 'add', item: 'bookshelf' },
    (r) => ({ op: 'own', w: 60, d: 40, h: 45, label: '舊矮櫃', sketch: SKETCH, ...findFreeSpot(r, 0.6, 0.4) }),
    { op: 'lock', target: 'sofa' },
    { op: 'hide', target: 'lamp' },
  ]);
  // room surfaces as saved v1 rooms have them (the editor sets them through the style library, not loaded here)
  out.livingEdited.edits.materials = { ...out.livingEdited.edits.materials, floor: 'light', 'wall:north': 'color/#c9d3c3', 'wall:west': 'color/#c9d3c3' };
  out.bedroomEdited = edited(plain('臥室', [4.2, 3.8]), [
    { op: 'swap', target: 'bed', variant: 1 },
    (r) => ({ op: 'move', target: 'bed', x: piece(r, 'bed').x + 0.15, z: piece(r, 'bed').z }),
    { op: 'rotate', target: 'bed', ry: Math.PI / 2 },
    { op: 'material', target: 'bed', material: 'velvet' },
  ]);
  out.bedRemoved = edited(plain('臥室', [4.2, 3.8]), [{ op: 'remove', target: 'bed' }]);
  out.diningEdited = edited(plain('餐廳', [4.5, 4.0]), [(r) => ({ op: 'move', target: 'dtable', x: piece(r, 'anchor').x + 0.1, z: piece(r, 'anchor').z })]);
  out.bathEdited = edited(plain('衛浴', [2.8, 3.0]), [{ op: 'swap', target: 'vanity', variant: 2 }, { op: 'material', target: 'vanity', material: 'stone' }]);
  out.kitchenEdited = edited(plain('廚房', [4.2, 3.6]), [{ op: 'material', target: 'counter', material: 'veneer' }]);
  return out;
}

/** v1's pieces by key, with the drawing's own turn (fixtures' ry) and its frame. */
function v1Pieces(room) {
  const { layout } = roomLayout(room);
  const out = new Map();
  for (const k of ['sofa', 'table', 'chair', 'rug', 'sideboard', 'lamp', 'sidetable', 'plant', 'pendant', 'bed', 'nightA', 'nightB']) if (layout[k]) out.set(k, { ...layout[k], frame: layout[k].curated ? 'product' : k });
  for (const f of layout.fixtures ?? []) out.set(f.key, { ...f, frame: f.t });
  for (const p of [...(layout.own ?? []), ...(layout.added ?? [])]) out.set(p.key, { ...p, frame: 'free' });
  return out;
}
const sameAngle = (a, b) => Math.abs(normAngle(a - b)) < 1e-6 || Math.abs(normAngle(a - b) - 2 * Math.PI) < 1e-6;

/** Every placement stands where v1 drew its piece; returns the keys checked. */
function assertDrawsLikeV1(id, room, { state, losses, keyMap }) {
  const v1 = v1Pieces(room);
  const byId = Object.fromEntries(Object.entries(keyMap).map(([k, i]) => [i, k]));
  const sized = new Set(losses.filter((l) => l.kind.startsWith('size_')).map((l) => l.key));
  for (const p of state.placements) {
    const key = byId[p.instanceId];
    const was = v1.get(key);
    assert.ok(was, `${id} ${key}: placed but v1 did not draw it`);
    assert.ok(Math.abs(p.position.x - was.x) < 1e-6 && Math.abs(p.position.z - was.z) < 1e-6, `${id} ${key} position`);
    const own = was.frame === 'free' ? 0 : frameTurn(was.frame) + (was.ry ?? 0);
    assert.ok(sameAngle(p.rotationY - own, was.turn ?? 0), `${id} ${key} turn ${p.rotationY} vs ${was.turn ?? 0}`);
    if (was.sx == null || sized.has(key)) continue;
    const found = p.selection && catalog.item(p.selection);
    const size = p.custom?.sizeMm ?? p.sizeMm ?? found.sizeMm ?? found.footprintMm;
    // the footprint as it stands in the room: the catalogue's w × d turned by rotationY
    const [sx, sz] = quarter(p.rotationY) % 2 ? [size.d, size.w] : [size.w, size.d];
    if (sx !== undefined) assert.ok(Math.abs(sx - was.sx * 1000) <= 1, `${id} ${key} sx ${sx} vs ${was.sx * 1000}`);
    if (sz !== undefined) assert.ok(Math.abs(sz - was.sz * 1000) <= 1, `${id} ${key} sz ${sz} vs ${was.sz * 1000}`);
  }
  // every piece v1 drew is placed or reported
  const lost = new Set(losses.map((l) => l.key));
  for (const key of v1.keys()) assert.ok(keyMap[key] || lost.has(key), `${id} ${key}: drawn in v1, missing in v2 without a loss`);
}

const convert = (room) => { const { edits, ...bare } = room; return convertV1ToV2(bare, edits, catalog); };

/** Pieces whose sceneSpec nodes differ between v1 and the v2 state drawn on its own. */
function sceneDiff(room, out) {
  const byPiece = (spec) => {
    const groups = {};
    for (const node of spec) (groups[node.piece ?? '(room)'] ??= []).push(node);
    return groups;
  };
  const v1 = byPiece(sceneSpec(room, STYLES.muji)), v2 = byPiece(sceneSpec(room, STYLES.muji, { geometry: drawV2(room, out, catalog) }));
  return [...new Set([...Object.keys(v1), ...Object.keys(v2)])].filter((k) => JSON.stringify(v1[k]) !== JSON.stringify(v2[k])).sort();
}
const sizeLosses = (losses) => [...new Set(losses.filter((l) => l.kind.startsWith('size_')).map((l) => l.key))].sort();

describe('convertV1ToV2', () => {
  test('every test room converts to a valid v2 state that draws like v1', () => {
    for (const [id, room] of Object.entries(rooms())) {
      const out = convert(room);
      assert.deepEqual(normalizeRoomStateV2(out.state, { catalog }), out.state, id);   // already canonical
      assert.equal(out.state.catalogRevision, catalog.revision);
      assert.equal(out.state.layoutRev, V1_LAYOUT_REV);
      assertDrawsLikeV1(id, room, out);
      assert.deepEqual(out.losses.filter((l) => l.kind === 'size_snapped'), [], id);   // no default size moves
    }
  });

  test('AC1: the 3D scene drawn from the v2 state equals v1\'s, except exactly the pieces a size loss names', () => {
    for (const [id, room] of Object.entries(rooms())) {
      const out = convert(room);
      assert.deepEqual(sceneDiff(room, out), sizeLosses(out.losses), id);
    }
  });

  test('AD-085 golden rooms draw like v1 too', { skip: !existsSync(GOLDEN) && 'AD-085 is not on this branch yet' }, async () => {
    const { goldenRooms } = await import(pathToFileURL(GOLDEN));
    for (const [id, room] of Object.entries(goldenRooms())) {
      const out = convert(room);
      assertDrawsLikeV1(id, room, out);
      assert.deepEqual(out.losses.filter((l) => l.kind === 'size_snapped'), [], id);
      assert.deepEqual(sceneDiff(room, out), sizeLosses(out.losses), `${id} sceneSpec`);
    }
  });

  test('edits carry over: selections, finishes, sizes, flags, companions, quote, own pieces, surfaces', () => {
    const room = rooms().livingEdited;
    const { state, losses, keyMap, sketches } = convert(room);
    const at = (key) => state.placements.find((p) => p.instanceId === keyMap[key]);
    assert.deepEqual(at('sofa').selection, { itemId: 'piece:sofa', variantIndex: 0, finishOptionId: 'piece/sofa/linen' });
    assert.equal(at('sofa').origin, 'user');
    assert.equal(at('sofa').locked, true);
    assert.deepEqual(at('sofa').sizeMm, { w: mm(piece(room, 'sofa').sz), d: mm(piece(room, 'sofa').sx) });   // room item: today's size (D15 d)
    assert.equal(at('lamp').hidden, true);
    assert.equal(at('lamp').attachedTo, keyMap.sofa);
    assert.equal(at('sidetable').attachedTo, keyMap.sofa);
    assert.equal(at('sideboard').origin, 'default');
    assert.deepEqual(at('rug').sizeMm, { w: 2400, d: 3000 });
    assert.deepEqual(at('table').selection, { itemId: 'mock-table-03', variantIndex: 0 });
    assert.deepEqual(at('table').quote, { unitPriceTwd: 23800, name: '測試商品', variant: '合成' });
    assert.deepEqual(at('added:' + room.edits.added[0].id).selection, { itemId: 'addable:bookshelf', variantIndex: 0 });
    const own = at('own:' + room.edits.own[0].id);
    assert.deepEqual(own.custom, { kind: 'own', sizeMm: { w: 600, d: 400, h: 450 }, label: '舊矮櫃' });
    assert.deepEqual(sketches, { [own.instanceId]: SKETCH });
    assert.equal(state.style, null);
    assert.equal(state.surfaceFinishes.floor, 'phase1/floor/light');
    assert.equal(state.surfaceFinishes['wall:north'], 'color/#c9d3c3');
    // the removed plant is a removed default; instance ids are unique and the counter is above them all
    assert.deepEqual(state.removedDefaults.map((p) => p.instanceId), [keyMap.plant]);
    assert.equal(state.removedDefaults[0].selection.itemId, 'piece:plant');
    const ids = [...state.placements, ...state.removedDefaults].map((p) => p.instanceId);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(state.nextInstance, ids.length + 1);
    assert.deepEqual(losses, []);
  });

  test('a removed bed takes its bedside tables with it, as removed defaults that still follow it', () => {
    const { state, keyMap } = convert(rooms().bedRemoved);
    assert.deepEqual(state.removedDefaults.map((p) => p.instanceId).sort(), [keyMap.bed, keyMap.nightA, keyMap.nightB].sort());
    for (const k of ['nightA', 'nightB']) assert.equal(state.removedDefaults.find((p) => p.instanceId === keyMap[k]).attachedTo, keyMap.bed);
    assert.ok(state.placements.every((p) => !p.attachedTo || state.placements.some((q) => q.instanceId === p.attachedTo)));
  });

  test('dining chairs follow the table; fixtures keep variant and finish', () => {
    const dining = convert(rooms().diningEdited);
    const chairs = Object.entries(dining.keyMap).filter(([k]) => k.startsWith('dchair:'));
    assert.ok(chairs.length >= 2);
    for (const [, id] of chairs) assert.equal(dining.state.placements.find((p) => p.instanceId === id).attachedTo, dining.keyMap.dtable);
    const bath = convert(rooms().bathEdited);
    assert.deepEqual(bath.state.placements.find((p) => p.instanceId === bath.keyMap.vanity).selection,
      { itemId: 'piece:vanity', variantIndex: 2, finishOptionId: 'piece/vanity/stone' });
  });

  test('a single bed that v1 sized by the room becomes the catalogue variant of that size, not a bigger bed', () => {
    const room = plain('臥室', [2.6, 2.8]);
    const { state, keyMap, losses } = convert(room);
    const bed = state.placements.find((p) => p.instanceId === keyMap.bed);
    assert.equal(catalog.item(bed.selection).sizeMm.w, mm(piece(room, 'bed').sz));
    assert.ok(!losses.some((l) => l.key === 'bed'), JSON.stringify(losses));
  });

  test('a default rug keeps the size the room gave it, off the catalogue step; a resized one goes onto the step (PO 2026-12-03)', () => {
    const room = plain('臥室', [2.6, 2.8]);
    const { state, keyMap, losses } = convert(room);
    const rug = state.placements.find((p) => p.instanceId === keyMap.rug);
    const was = piece(room, 'rug');
    assert.equal(rug.origin, 'default');
    assert.deepEqual(rug.sizeMm, { w: mm(was.sx), d: mm(was.sz) });
    assert.ok(rug.sizeMm.w % 100 !== 0 || rug.sizeMm.d % 100 !== 0, 'this room\'s rug is off the step');
    assert.deepEqual(sizeLosses(losses), []);
  });

  test('AC2: a piece this kind of room has but v1 left out (the room is too small) is reported', () => {
    const small = { space: '客廳', w: 3, d: 2.6, h: H };
    assert.equal(roomLayout({ ...small, edits: emptyRoomState() }).layout.chair, null);
    const { losses } = convertV1ToV2(small, emptyRoomState(), catalog);
    assert.deepEqual(losses.map((l) => `${l.kind} ${l.key} ${l.reason}`).sort(),
      ['chair', 'lamp', 'plant', 'sideboard', 'sidetable'].map((k) => `not_drawn ${k} room_size`));
    // only the room kind's own pieces: a bathroom too small for a shower misses the shower, not a sofa
    assert.deepEqual(convertV1ToV2({ space: '衛浴', w: 1.5, d: 2, h: H }, emptyRoomState(), catalog).losses,
      [{ kind: 'not_drawn', key: 'shower', reason: 'room_size' }]);
    // a removed piece is not reported again
    assert.ok(!convertV1ToV2(small, { ...emptyRoomState(), removed: ['chair'] }, catalog).losses.some((l) => l.reason === 'room_size' && l.key === 'chair'));
  });

  test('a catalogue product whose saved size is not the catalogue\'s (height too) is reported, and only it draws differently', () => {
    const living = plain('客廳', [5.6, 4.7]);
    const at = piece(living, 'table');
    const product = (width, depth, height) => ({ ...living, edits: normalizeRoomState({ ...emptyRoomState(), curatedItems: [{
      slotId: 'table', productId: 'mock-table-03', name: '測試商品', variant: '合成', unitPriceTwd: 23800, dimensionsMm: { width, depth, height },
      placement: { x: at.x, z: at.z, sx: width / 1000, sz: depth / 1000, height: height / 1000, rotationDegrees: 0 } }] }) });
    const cases = [
      [560, 560, 400, []],                                                   // the catalogue's own size
      [560, 560, 450, [{ w: 560, d: 560, h: 450 }, { w: 560, d: 560, h: 400 }]],   // only the height differs
      [600, 600, 450, [{ w: 600, d: 600, h: 450 }, { w: 560, d: 560, h: 400 }]],   // AD-085's first synthetic size
    ];
    for (const [w, d, h, change] of cases) {
      const room = product(w, d, h);
      const out = convert(room);
      const lost = out.losses.filter((l) => l.kind === 'size_changed');
      assert.deepEqual(lost.map(({ key, itemId, from, to }) => ({ key, itemId, from, to })),
        change.length ? [{ key: 'table', itemId: 'mock-table-03', from: change[0], to: change[1] }] : [], `${w}×${d}×${h}`);
      assert.deepEqual(sceneDiff(room, out), change.length ? ['table'] : [], `${w}×${d}×${h} sceneSpec`);
    }
  });

  test('losses: nothing disappears silently', () => {
    const living = plain('客廳', [5.6, 4.7]);
    const edits = normalizeRoomState({ ...emptyRoomState(),
      added: [
        { id: '1', item: 'lib:nope', model: 'nope', sx: 1, sz: 1, h: 1, x: 2, z: 1 },             // not in the catalogue
        { id: '2', item: 'lib:caneChair', model: 'caneChair', sx: 0.7, sz: 0.6, h: 1.03, x: 2, z: -1, tint: '#ABCDEF' },  // other size
      ],
      materials: { chair: 'no-such-finish', ghost: 'brick', 'wall:north': 'no-such-wall' },
      positions: { ghost: { x: 0, z: 0 } },
      sizes: { rug: { w: 2.35, d: 2.6 } },
      nextId: 3 });
    const { state, losses, keyMap } = convertV1ToV2(living, edits, catalog);
    const kinds = losses.map((l) => `${l.kind} ${l.key}`).sort();
    assert.deepEqual(kinds, ['edit_dropped ghost', 'edit_dropped ghost', 'finish_unresolved chair', 'finish_unresolved wall:north',
      'size_changed added:2', 'size_snapped rug', 'unresolved added:1'].sort());
    assert.equal(keyMap['added:1'], undefined);
    assert.equal(state.placements.find((p) => p.instanceId === keyMap.chair).selection.finishOptionId, undefined);
    assert.equal(state.placements.find((p) => p.instanceId === keyMap['added:2']).selection.finishOptionId, 'color/#abcdef');
    assert.deepEqual(losses.find((l) => l.kind === 'size_snapped').to, { w: 2300, d: 2600 });
    assert.deepEqual(losses.find((l) => l.key === 'added:2').to, { w: 580, d: 600, h: 1030 });
  });

  test('pieces the room shell does not fit (v1 left them out) are reported, not dropped silently', () => {
    const size = roomSize({ space: '客廳', roomRef: 'l-living@1' }, 10);
    const room = { ...size, space: '客廳', edits: emptyRoomState() };
    const out = convert(room);
    assert.deepEqual(out.losses.map((l) => `${l.kind} ${l.key} ${l.reason}`).sort(),
      ['not_drawn chair shell', 'not_drawn plant shell', 'not_drawn sideboard shell']);
    assertDrawsLikeV1('l-living', room, out);
  });

  test('idempotent: a v2 room comes out equal to the input', () => {
    const once = convert(rooms().livingEdited).state;
    const twice = convertV1ToV2({ w: 5.6, d: 4.7, h: H, space: '客廳' }, once, catalog);
    assert.deepEqual(twice.state, once);
    assert.deepEqual(twice.losses, []);
  });

  test('deterministic: the same room converts to the same JSON', () => {
    const room = rooms().livingEdited;
    assert.equal(JSON.stringify(convert(room)), JSON.stringify(convert(room)));
  });
});

function mm(m) { return Math.round(m * 1000); }
