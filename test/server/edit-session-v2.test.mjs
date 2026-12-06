// AD-113 step 3: one editing step (prototype/fast-route/lib/edit-session.js) on RoomState v2 rooms, a new room's first
// change (AD-102) and reading older drafts' history; and the server running the same step as the page.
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
import { apply, emptyRoomState, setCatalog, validate } from '../../prototype/fast-route/lib/edit-commands.js';
import { roomLayout } from '../../prototype/fast-route/lib/layout.js';
import { convertV1ToV2 } from '../../prototype/fast-route/lib/room-convert.js';
import { placementKeys, setPlacementCatalog } from '../../prototype/fast-route/lib/placements-layout.js';
import { colourwaysOf, editedChanges, resetBaseline } from '../../prototype/fast-route/lib/editor-v2.js';
import { pieceRotation, replacementAngle } from '../../prototype/fast-route/lib/furniture-catalog.js';
import { applyEditStep, checkEdit, convertFirstEdit, recordStep, restoredEdits, snapshotOf, undoStep } from '../../prototype/fast-route/lib/edit-session.js';
import { runCommands } from '../../server/room-edits.js';

const folder = mkdtempSync(join(tmpdir(), 'ad113-'));
let doc;
try { seedCatalog({db:join(folder, 'catalog.sqlite')}); const db = new DatabaseSync(join(folder, 'catalog.sqlite')); try { doc = catalogDocument(db); } finally { db.close(); } }
finally { rmSync(folder, {recursive:true, force:true}); }
const catalog = createCatalogResolver(doc), adapted = adaptCatalogDocument(doc);
const useCatalog = () => { installEditFurniture(adapted.furniture); setCatalog(adapted.catalogue, adapted.library.items); setPlacementCatalog(catalog); };
useCatalog();

const living = {w:5.6, d:4.7, h:2.8, space:'客廳', key:'room', catalog};
const start = () => convertV1ToV2(living, emptyRoomState(), catalog).state;
const at = (state, key) => state.placements.find(p => placementKeys(state, catalog)[p.instanceId] === key);
const roomOf = (edits, baseline = start()) => ({...living, edits, baselineState:resetBaseline(baseline)});
/** The page's step: check, then apply (runCommand without the draft writes). */
function step(edits, cmd, extra = {}, baseline = start()) {
  const room = roomOf(edits, baseline);
  const verdict = checkEdit(room, cmd, extra);
  assert.ok(verdict.ok, JSON.stringify(cmd) + ': ' + verdict.reason);
  return applyEditStep({room, edits, cmd, final:verdict.final, baseline, ...extra});
}
/** The sofa with a trial product, as D1 換一款 or 換一件 put it (AD-102). */
function withProduct(state = start()) {
  const anchor = roomLayout({...living, edits:state}).layout.sofa;
  return step(state, {op:'replaceCatalogFurniture', target:at(state, 'sofa').instanceId, selection:{itemId:'mock-sofa-05', variantIndex:0},
    rotationY:replacementAngle('sofa', anchor) * Math.PI / 180, quote:{unitPriceTwd:1000, name:'試用', variant:'試用'}}).edits;
}

test('rule 3, v2: a fabric is the placement\'s finish (D11 a), not a draft field', () => {
  const base = start();
  const result = step(base, {op:'material', target:'sofa', material:'fog'}, {legacy:true});
  assert.equal(result.kind, 'edits');
  assert.equal(colourwaysOf(result.edits, 0).sofa, true);
  assert.equal(colourwaysOf(step(result.edits, {op:'swap', target:'sofa', variant:0}, {legacy:true}).edits, 0).sofa, false);
  // A library fabric is refused (on v2 the validator already says why, before the two-fabric rule).
  assert.equal(checkEdit(roomOf(base), {op:'material', target:'sofa', material:'sofa/淺灰布'}, {legacy:true}).ok, false);
});

test('rule 3, v2: choosing the sofa\'s own colourway on a trial product brings the illustrative sofa back at its created size', () => {
  const base = start(), product = withProduct(base);
  assert.ok(at(product, 'sofa').quote);
  const back = step(product, {op:'swap', target:'sofa', variant:1}, {legacy:true}, base).edits;
  const sofa = at(back, 'sofa');
  assert.deepEqual(sofa.selection.itemId, 'piece:sofa');
  assert.equal(sofa.quote, undefined);
  assert.deepEqual(sofa.sizeMm, at(base, 'sofa').sizeMm);
  assert.equal(sofa.rotationY, pieceRotation('sofa', at(product, 'sofa').rotationY));
  assert.equal(colourwaysOf(back, 0).sofa, true, 'variant 1 is the fog colourway');
});

test('rule 2, v2: a fabric on a removed sofa brings it back', () => {
  const base = start();
  const removed = step(base, {op:'remove', target:'sofa'}).edits;
  assert.ok(removed.removedDefaults.some(row => row.instanceId === at(base, 'sofa').instanceId));
  const sofa = at(base, 'sofa').instanceId;
  // The validator may refuse a removed piece; the step still restores it when the command gets through.
  const back = applyEditStep({room:roomOf(removed, base), edits:removed, cmd:{op:'material', target:'sofa', material:'fog'}, final:{op:'material', target:'sofa', material:'fog'}, legacy:true, baseline:base}).edits;
  assert.equal(back.removedDefaults.some(row => row.instanceId === sofa), false);
  assert.ok(back.placements.some(row => row.instanceId === sofa));
});

test('rule 5, v2: a new own piece\'s sketch is kept under its new instance id', () => {
  const base = start(), sketch = {lines:[[0, 0, 1, 1]]};
  const room = roomOf(base);
  const cmd = {op:'own', w:60, d:60, h:70, sketch};
  const verdict = checkEdit(room, cmd);
  assert.ok(verdict.ok, verdict.reason);
  const result = applyEditStep({room, edits:base, cmd, final:verdict.final});
  assert.ok(result.sketch, 'a sketch to keep');
  assert.equal(result.sketch.sketch, sketch);
  assert.ok(result.edits.placements.some(p => p.instanceId === result.sketch.id), 'under the piece just added');
  assert.equal(base.placements.some(p => p.instanceId === result.sketch.id), false, 'an id never used before');
});

test('a new room\'s first change converts it: the step\'s before is the baseline, the change its only row (AD-102)', () => {
  useCatalog();
  const before = emptyRoomState();
  const sofa = roomLayout({...living, edits:before}).layout.sofa;
  const move = {op:'move', target:'sofa', x:sofa.x, z:sofa.z + 0.1};
  assert.ok(validate({...living, edits:before}, move).ok);
  const after = apply(before, move, {...living, edits:before});
  const {catalog:_, key:__, ...room} = living;
  const converted = convertFirstEdit({room, edits:after, beforeEdits:before, colours:{sofa:false, chair:false}, beforeColours:{sofa:false, chair:false}, style:0, catalog});
  assert.ok(converted.ok, converted.reason);
  assert.equal(converted.edits.v, 2);
  assert.equal(converted.baseline.v, 2);
  assert.equal(converted.baseline.nextInstance, converted.edits.nextInstance, 'ids made after the conversion are never reused');
  const rows = editedChanges(converted.baseline, converted.edits, catalog);
  assert.deepEqual(rows.map(row => row.kind + ':' + row.key), ['moved:sofa']);
  assert.deepEqual(converted.losses, []);
  // Without the change there is nothing to tell apart: the same room both ways.
  const same = convertFirstEdit({room, edits:before, beforeEdits:before, colours:{sofa:false, chair:false}, beforeColours:{sofa:false, chair:false}, style:0, catalog});
  assert.deepEqual(editedChanges(same.baseline, same.edits, catalog), []);
});

test('v2 snapshots: content goes back, the instance counter never does', () => {
  const base = start(), snap = snapshotOf(base, {sofa:false, chair:false}, 'base');
  const added = step(base, {op:'own', w:60, d:60, h:70}).edits;
  assert.ok(added.nextInstance > base.nextInstance);
  const back = restoredEdits(added, snap);
  assert.deepEqual(back.placements, base.placements);
  assert.equal(back.nextInstance, added.nextInstance);
  assert.deepEqual(restoredEdits(emptyRoomState(), snap), base, 'onto a v1 room (undo across the first change): the v2 state as it was');
});

test('reading an older v2 draft\'s history: its steps undo and redo after a save and reload', () => {
  const base = start(), moved = withProduct(base);
  const entry = {label:'沙發換成試用商品', space:null, before:snapshotOf(base, {sofa:false, chair:false}, 'base'), after:snapshotOf(moved, {sofa:false, chair:false}, 'base'), at:1};
  const saved = JSON.parse(JSON.stringify(recordStep([], entry)));
  const undone = undoStep(saved.history, saved.future);
  assert.equal(undone.entry.label, '沙發換成試用商品');
  const back = restoredEdits(moved, undone.entry.before);
  assert.equal(at(back, 'sofa').quote, undefined);
  assert.deepEqual(back.placements, base.placements);
  const redone = undoStep(undone.history, undone.future, true);
  assert.ok(at(restoredEdits(back, redone.entry.after), 'sofa').quote);
});

test('the server runs the same step as the page (clamped moves, refusals), step by step', () => {
  const room = {space:'客廳', geometry:{w:5, d:4.2, h:2.8}};
  const layout = roomLayout({...room.geometry, space:room.space, edits:emptyRoomState()}).layout;
  const commands = [
    {op:'move', target:'chair', x:9, z:layout.chair.z},
    {op:'remove', target:'table'},
    {op:'move', target:'sofa', x:layout.table.x, z:layout.table.z},
    {op:'rotate', target:'chair', ry:Math.PI / 2},
  ];
  const server = runCommands(room, emptyRoomState(), commands);
  // The page's step over the same catalogue the server loaded.
  let edits = emptyRoomState();
  const results = [];
  for (const cmd of commands) {
    const target = {...room.geometry, space:room.space, edits};
    const verdict = checkEdit(target, cmd);
    if (!verdict.ok) { results.push({ok:false, reason:verdict.reason}); continue; }
    edits = applyEditStep({room:target, edits, cmd, final:verdict.final}).edits;
    results.push({ok:true, clamped:verdict.clamped});
  }
  assert.deepEqual(server.results.map(r => r.ok ? {ok:true, clamped:r.clamped} : {ok:false, reason:r.reason}), results);
  assert.ok(server.results[0].clamped, 'the chair slid against the wall');
  assert.deepEqual(server.state, edits);
  useCatalog();
});
