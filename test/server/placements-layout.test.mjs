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
import { roomLayout, setPlacementCatalog } from '../../prototype/fast-route/lib/layout.js';
import { placementEdits, placementReadView } from '../../prototype/fast-route/lib/placements-layout.js';
import { convertV1ToV2 } from '../../prototype/fast-route/lib/room-convert.js';
import { goldenRooms } from '../../prototype/fast-route/test/golden/rooms.mjs';
import { goldenOutputs, diffGolden } from '../../prototype/fast-route/test/golden/outputs.mjs';
const { sceneSpec } = await import('../../prototype/fast-route/lib/scene.js');
import { STYLES } from '../../prototype/fast-route/lib/taste.js';
import { editedLook, piecesFor } from '../../prototype/fast-route/lib/edit-furniture-catalog.js';
import { loadCatalog } from '../../prototype/fast-route/test/catalog-env.mjs';
const dir = mkdtempSync(join(tmpdir(), 'ad086-'));
let doc;
try { seedCatalog({db:join(dir,'catalog.sqlite')}); const db = new DatabaseSync(join(dir,'catalog.sqlite')); try { doc = catalogDocument(db); } finally { db.close(); } }
finally { rmSync(dir, {recursive:true, force:true}); }
const catalog = createCatalogResolver(doc);
const {cat} = loadCatalog();
setPlacementCatalog(catalog);
const rooms = goldenRooms();
const converted = room => ({ ...room, catalog, edits: convertV1ToV2(room, room.edits, catalog).state });

for (const [name, room] of Object.entries(rooms)) test(`${name}: real v2 renderer matches v1 golden outputs`, () => {
  const out = convertV1ToV2(room, room.edits, catalog);
  const v2 = { ...room, catalog, edits: out.state };
  const geom = roomLayout(v2);
  assert.deepEqual(geom.unresolved, []);
  // Only names change for free pieces. Canonicalize the v1 names before hashing, never geometry/materials.
  const names = Object.fromEntries(Object.entries(out.keyMap).map(([key,id]) => [key, geom.instanceKeys[id]]));
  const rename = value => JSON.parse(JSON.stringify(value).replace(/own:\d+|added:\d+/g, k => names[k] ?? k));
  const a = rename(sceneSpec(room, STYLES.muji));
  const b = sceneSpec(v2, STYLES.muji);
  const groups = spec => Object.groupBy(spec, n => n.piece ?? '(room)');
  const ga = groups(a), gb = groups(b);
  const changed = [...new Set([...Object.keys(ga),...Object.keys(gb)])].filter(k => JSON.stringify(ga[k]) !== JSON.stringify(gb[k])).sort();
  assert.deepEqual(changed, [...new Set(out.losses.filter(l => l.kind.startsWith('size_')).map(l => l.key))].sort(), 'scene differences must be exactly reported size losses');
  // Golden outputs use the same unchanged drawing/report/quote consumers.
  const expectedRoom = structuredClone(room);
  for (const loss of out.losses.filter(l => l.kind === 'size_changed')) {
    // Apply only the converter's explicit, independently checked catalogue-size loss to the v1 reference.
    const row = expectedRoom.edits.curatedItems.find(p => p.slotId === loss.key);
    assert.ok(row, 'the golden set only has a curated size exception');
    row.dimensionsMm = { width:loss.to.w, depth:loss.to.d, height:loss.to.h };
    Object.assign(row.placement, {sx:loss.to.w/1000, sz:loss.to.d/1000, height:loss.to.h/1000});
  }
  const expected = goldenOutputs(expectedRoom, STYLES.muji, {catalog:cat, canonicalize:rename});
  const actual = goldenOutputs(v2, STYLES.muji, {catalog:cat});
  const diff = diffGolden({[name]:expected}, {[name]:actual});
  assert.deepEqual(diff, [], diff.join('\n'));
});

// #195: the golden rooms hold default pieces; a swap is an edit, and v2 rounds an edited rug to the catalogue's step.
test('every swapped variant draws the same scene in v1 and v2, with no size snapped', () => {
  let swaps = 0;
  for (const [name, source] of Object.entries(rooms)) {
    const {layout} = roomLayout(source), keys = new Set([...Object.keys(layout).filter(k => layout[k]?.sx), ...(layout.fixtures ?? []).map(f => f.key)]);
    for (const [key, info] of Object.entries(piecesFor(source.space))) {
      if (!keys.has(key) || source.edits.curatedItems?.some(row => row.slotId === key)) continue;
      for (let variant = 1; variant < (info.variants?.length ?? 0); variant++) {
        const room = structuredClone(source);
        room.edits.variants = {...room.edits.variants, [key]:variant};
        const out = convertV1ToV2(room, room.edits, catalog), v2 = {...room, catalog, edits:out.state};
        const geom = roomLayout(v2);
        const names = Object.fromEntries(Object.entries(out.keyMap).map(([k, id]) => [k, geom.instanceKeys[id]]));
        const rename = value => JSON.parse(JSON.stringify(value).replace(/own:\d+|added:\d+/g, k => names[k] ?? k));
        const groups = spec => Object.groupBy(spec, n => n.piece ?? '(room)');
        const ga = groups(rename(sceneSpec(room, STYLES.muji))), gb = groups(sceneSpec(v2, STYLES.muji));
        const changed = [...new Set([...Object.keys(ga), ...Object.keys(gb)])].filter(k => JSON.stringify(ga[k]) !== JSON.stringify(gb[k]));
        // A catalogue product whose size the catalogue corrects (size_changed) is the only allowed difference.
        assert.deepEqual(out.losses.filter(l => l.kind === 'size_snapped'), [], `${name} ${key} #${variant}`);
        assert.deepEqual(changed.sort(), [...new Set(out.losses.filter(l => l.kind === 'size_changed').map(l => l.key))].sort(), `${name} ${key} #${variant}`);
        swaps++;
      }
    }
  }
  assert.ok(swaps >= 24, `${swaps} swaps`);
});

test('materials resolve from v2 selections and surfaces without changing the saved state', async () => {
  const { libraryLook, materialSpecs } = await import('../../prototype/fast-route/lib/style-library.js');
  for (const [name, source] of Object.entries(rooms)) {
    const room = structuredClone(source);
    const finishes = name.startsWith('bedroom') ? { bed:'velvet' } : name.startsWith('kitchen') ? {counter:'veneer'} : {};
    Object.assign(room.edits.materials, finishes, {floor:'light', 'wall:north':'color/#c9d3c3'});
    const out = converted(room), before = JSON.stringify(out.edits);
    assert.deepEqual(editedLook(STYLES.muji, placementReadView(out.edits,catalog), room.space), editedLook(STYLES.muji, room.edits, room.space), name);
    assert.deepEqual(libraryLook(cat, placementReadView(out.edits,catalog)), libraryLook(cat, room.edits), name);
    assert.deepEqual(materialSpecs(cat, placementReadView(out.edits,catalog), '/textures/'), materialSpecs(cat, room.edits, '/textures/'), name);
    assert.equal(JSON.stringify(out.edits), before);
  }
});

test('missing item/finish/surface is reported and the saved placements stay intact', () => {
  const room = converted(rooms['living-large']);
  const p = room.edits.placements.find(p => p.selection.itemId === 'piece:sofa');
  p.selection.finishOptionId = 'missing-finish';
  room.edits.surfaceFinishes.floor = 'missing-floor';
  room.edits.placements.push({instanceId:'p999', selection:{itemId:'future:item',variantIndex:0},position:{x:0,z:0},rotationY:0,origin:'user'});
  const before = JSON.stringify(room.edits);
  const actual = roomLayout(room);
  assert.ok(actual.layout.sofa, 'missing finish never hides the whole sofa');
  assert.deepEqual(actual.unresolved.map(p => p.field).sort(), ['finish','item','surface']);
  assert.equal(JSON.stringify(room.edits), before);
});

test('v2 positions and frozen sizes survive room resize without procedural clamping', () => {
  const room = converted(rooms['living-large']);
  const sofa = roomLayout(room).layout.sofa;
  assert.deepEqual(roomLayout({...room,w:2,d:2}).layout.sofa, sofa);
});

test('a main piece translates and rotates its attached companions as a rigid group', async () => {
  const { transformPlacementGroup } = await import('../../prototype/fast-route/lib/placements-layout.js');
  for (const name of ['living-large','bedroom-large','dining-large']) {
    const room = converted(rooms[name]);
    const child = room.edits.placements.find(p => p.attachedTo);
    assert.ok(child, name);
    const parent = room.edits.placements.find(p => p.instanceId === child.attachedTo);
    const before = JSON.stringify(room.edits), dx = child.position.x-parent.position.x, dz=child.position.z-parent.position.z;
    const state = transformPlacementGroup(room.edits, parent.instanceId, {position:{x:parent.position.x+.2,z:parent.position.z+.3},rotationY:parent.rotationY+Math.PI/2});
    const now = state.placements.find(p=>p.instanceId===child.instanceId);
    assert.ok(Math.abs(now.position.x-(parent.position.x+.2+dz))<1e-8);
    assert.ok(Math.abs(now.position.z-(parent.position.z+.3-dx))<1e-8);
    assert.ok(Math.abs(Math.hypot(dx,dz)-Math.hypot(now.position.x-parent.position.x-.2,now.position.z-parent.position.z-.3))<1e-8);
    assert.equal(JSON.stringify(room.edits),before);
    const drawn=roomLayout({...room,edits:state});
    const key=drawn.instanceKeys[child.instanceId];
    const piece=drawn.layout[key]??drawn.layout.fixtures.find(f=>f.key===key);
    assert.equal(piece.x,now.position.x); assert.equal(piece.z,now.position.z);
  }
});

test('the real renderer detects a deliberate 2 mm placement mutation', () => {
  const room=converted(rooms['living-large']);
  const before=sceneSpec(room,STYLES.muji);
  room.edits.placements.find(p=>p.selection.itemId==='piece:sofa').position.x+=.002;
  assert.notDeepEqual(sceneSpec(room,STYLES.muji),before);
});

test('the page read view exposes legacy lists without changing v2 JSON or the saved object', async () => {
  const { placementReadView } = await import('../../prototype/fast-route/lib/placements-layout.js');
  const { normalizeRoomStateV2 } = await import('../../prototype/fast-route/lib/room-state-v2.js');
  const state=converted(rooms['living-edited']).edits, before=JSON.stringify(state);
  const view=placementReadView(state,catalog);
  assert.equal(view.v,2);
  for (const list of ['own','added','removed','curatedItems','locked','hidden']) assert.ok(Array.isArray(view[list]),list);
  assert.equal(JSON.stringify(view),before);
  assert.deepEqual(normalizeRoomStateV2(view),state);
  view.removed.push('test');
  assert.equal(JSON.stringify(state),before);
});

test('removed defaults are not drawn or silently put back, and free pieces retain instance metadata', () => {
  const room=structuredClone(rooms['bedroom-large']);
  room.edits.removed=['bed'];
  const v2=converted(room), before=JSON.stringify(v2.edits), geometry=roomLayout(v2);
  for (const key of ['bed','nightA','nightB']) assert.equal(geometry.layout[key],null,key);
  assert.equal(JSON.stringify(v2.edits),before);
  const free=roomLayout(converted(rooms['living-edited']));
  for (const p of [...free.layout.own,...free.layout.added]) {
    assert.equal(free.instanceKeys[p.instanceId],p.key);
    assert.equal(Object.keys(p).includes('instanceId'),false);
  }
});

test('an offline catalogue missing the pendant still renders the room shell and reports it', () => {
  const room=converted(rooms['living-large']);
  const thin=createCatalogResolver({...doc,items:doc.items.filter(i=>i.id!=='piece:pendant')});
  const geometry=roomLayout({...room,catalog:thin});
  assert.equal(geometry.layout.pendant,null);
  assert.ok(geometry.unresolved.some(p=>p.selection?.itemId==='piece:pendant'));
  assert.doesNotThrow(()=>sceneSpec({...room,catalog:thin},STYLES.muji));
});


test('a catalogue furniture selection renders by item kind even without an optional price snapshot', () => {
  const room=converted(rooms['living-edited']);
  delete room.edits.placements.find(p=>p.selection?.itemId==='mock-table-03').quote;
  const geometry=roomLayout(room);
  assert.equal(geometry.layout.table.productId,'mock-table-03');
  assert.deepEqual(geometry.unresolved,[]);
  assert.ok(sceneSpec(room,STYLES.muji).some(n=>n.piece==='table'));
});
