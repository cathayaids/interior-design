// AD-088 (F-061-3): editor helpers for RoomState v2 rooms (lib/editor-v2.js).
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
import { apply, validate, setCatalog, emptyRoomState } from '../../prototype/fast-route/lib/edit-commands.js';
import { convertV1ToV2 } from '../../prototype/fast-route/lib/room-convert.js';
import { placementKeys, setPlacementCatalog } from '../../prototype/fast-route/lib/placements-layout.js';
import { reconcilePlacementSizes } from '../../prototype/fast-route/lib/placement-fit.js';
import { colourwaysOf, editedChanges, foldColourways, newPlacementPoses, resetBaseline, sizeAdjustedNotice, undoChange,
  withColourway, withoutColourways } from '../../prototype/fast-route/lib/editor-v2.js';

const folder = mkdtempSync(join(tmpdir(), 'ad088-'));
let doc;
try { seedCatalog({db:join(folder, 'catalog.sqlite')}); const db = new DatabaseSync(join(folder, 'catalog.sqlite')); try { doc = catalogDocument(db); } finally { db.close(); } }
finally { rmSync(folder, {recursive:true, force:true}); }
const catalog = createCatalogResolver(doc), adapted = adaptCatalogDocument(doc);
installEditFurniture(adapted.furniture); setCatalog(adapted.catalogue, adapted.library.items); setPlacementCatalog(catalog);

const living = {w:5.6, d:4.7, h:2.8, space:'客廳', catalog};
const bedroom = {w:4.2, d:3.6, h:2.8, space:'臥室', catalog};
const start = (room = living) => convertV1ToV2(room, emptyRoomState(), catalog).state;
const run = (room, state, cmd) => {
  const verdict = validate({...room, edits:state}, cmd);
  assert.ok(verdict.ok, JSON.stringify(cmd) + ': ' + verdict.reason);
  return apply(state, cmd, {...room, edits:state});
};
const at = (state, key) => state.placements.find(p => placementKeys(state, catalog)[p.instanceId] === key);
const kinds = changes => changes.map(change => change.kind + ':' + change.key);

test('D9 (a): a converted room lists nothing; one moved chair is the only row and its undo puts it back', () => {
  const baseline = start();
  assert.deepEqual(editedChanges(baseline, baseline, catalog), []);
  const chair = at(baseline, 'chair');
  const moved = run(living, baseline, {op:'move', target:'chair', x:chair.position.x + 0.05, z:chair.position.z});
  const changes = editedChanges(baseline, moved, catalog);
  assert.deepEqual(kinds(changes), ['moved:chair']);
  const back = undoChange(moved, baseline, changes[0]);
  assert.deepEqual(editedChanges(baseline, back, catalog), []);
  assert.deepEqual(at(back, 'chair').position, chair.position);
});

test('D9 (a): companions carried by their main piece and decor following the bed are not rows of their own', () => {
  const baseline = start();
  const sofa = at(baseline, 'sofa');
  const moved = run(living, baseline, {op:'move', target:'sofa', x:sofa.position.x + 0.1, z:sofa.position.z});
  assert.deepEqual(kinds(editedChanges(baseline, moved, catalog)), ['moved:sofa']);
  const bedBase = start(bedroom), bed = at(bedBase, 'bed');
  const bedMoved = run(bedroom, bedBase, {op:'move', target:'bed', x:bed.position.x + 0.1, z:bed.position.z});
  assert.deepEqual(kinds(editedChanges(bedBase, bedMoved, catalog)), ['moved:bed']);
  const back = undoChange(moved, baseline, editedChanges(baseline, moved, catalog)[0]);
  assert.deepEqual(editedChanges(baseline, back, catalog), [], 'the companions come back with the sofa');
});

test('D9 (a): remove, variant, added piece and surface rows, each undone on its own', () => {
  const baseline = start();
  let state = run(living, baseline, {op:'remove', target:'sofa'});
  state = run(living, state, {op:'swap', target:'table', variant:2});
  state = run(living, state, {op:'add', item:'lamp'});
  state = run(living, state, {op:'material', target:'floor', material:'dark'});
  const changes = editedChanges(baseline, state, catalog);
  assert.deepEqual(changes.map(change => change.kind).sort(), ['added', 'removed', 'surface', 'variant']);
  for (const change of changes) {
    const one = undoChange(state, baseline, change);
    assert.equal(editedChanges(baseline, one, catalog).length, changes.length - 1, change.kind + ' undoes only itself');
  }
});

test('D11 (a): colourways are the placement finishes, the style default when absent', () => {
  const state = start();
  assert.deepEqual(colourwaysOf(state, 0, catalog), {sofa:false, chair:false});
  assert.deepEqual(colourwaysOf(state, 1, catalog), {sofa:true, chair:false});
  assert.deepEqual(colourwaysOf(state, 2, catalog), {sofa:false, chair:true});
  const fog = withColourway(state, 'sofa', true, catalog);
  assert.equal(at(fog, 'sofa').selection.finishOptionId, 'piece/sofa/fog');
  assert.deepEqual(colourwaysOf(fog, 0, catalog), {sofa:true, chair:false});
  const brick = withColourway(state, 'chair', false, catalog);
  assert.deepEqual(colourwaysOf(brick, 2, catalog), {sofa:false, chair:false}, 'an explicit first colourway beats the style default');
  assert.deepEqual(colourwaysOf(withoutColourways(fog), 0, catalog), {sofa:false, chair:false});
  const folded = foldColourways(state, {sofa:true, chair:true}, 1, catalog);
  assert.equal(at(folded, 'sofa').selection.finishOptionId, undefined, 'the style default needs no finish');
  assert.equal(at(folded, 'chair').selection.finishOptionId, 'piece/chair/green');
  assert.deepEqual(colourwaysOf(folded, 1, catalog), {sofa:true, chair:true});
  assert.deepEqual(kinds(editedChanges(state, fog, catalog)), ['finish:sofa']);
});

test('reset positions: free pieces return to their creation pose', () => {
  const baseline = start();
  const added = run(living, baseline, {op:'add', item:'lamp'});
  const created = newPlacementPoses(baseline, added);
  const id = Object.keys(created)[0];
  const lamp = added.placements.find(p => p.instanceId === id);
  const moved = run(living, added, {op:'move', target:id, x:lamp.position.x - 0.3, z:lamp.position.z});
  const reset = apply(moved, {op:'reset', scope:'positions'}, {...living, edits:moved, baselineState:resetBaseline(baseline, created)});
  assert.deepEqual(reset.placements.find(p => p.instanceId === id).position, lamp.position);
});

test('6.1: a rug cut to the catalogue maximum gets the short notice', () => {
  const state = start(), rug = at(state, 'rug');
  Object.assign(rug, {sizeMm:{w:3700, d:1950}, origin:'user'});
  const checked = reconcilePlacementSizes(state, living, catalog, {context:'room-resize'});
  assert.equal(checked.ok, true);
  assert.deepEqual(checked.sizeAdjusted.map(change => change.to), [{w:3500, d:1900}]);
  assert.equal(sizeAdjustedNotice(checked.sizeAdjusted, checked.state, () => '地毯', catalog), '地毯已調成可用的最大尺寸 3.5 公尺。');
  assert.equal(sizeAdjustedNotice([], checked.state, () => '地毯', catalog), null);
});

test('removal as v1: the sofa leaves its lamp and side table standing, the bed takes its bedside tables', () => {
  const baseline = start();
  const removed = run(living, baseline, {op:'remove', target:'sofa'});
  const keys = state => state.placements.map(p => placementKeys(state, catalog)[p.instanceId]);
  assert.ok(keys(removed).includes('lamp') && keys(removed).includes('sidetable'));
  assert.equal(at(removed, 'lamp').attachedTo, undefined);
  const back = run(living, removed, {op:'restore', target:'sofa'});
  assert.equal(at(back, 'lamp').attachedTo, at(back, 'sofa').instanceId, 'the lamp follows the sofa again');
  assert.deepEqual(back.placements.map(({origin, ...p}) => p), baseline.placements.map(({origin, ...p}) => p));
  const bed = run(bedroom, start(bedroom), {op:'remove', target:'bed'});
  assert.ok(!keys(bed).includes('nightA') && !keys(bed).includes('nightB'));
  assert.deepEqual(kinds(editedChanges(start(bedroom), bed, catalog)), ['removed:bed']);
});
