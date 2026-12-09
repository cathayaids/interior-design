// AD-113 step 3: one editing step (lib/edit-session.js), the rules runCommand had around the shared commands, on v1
// rooms. v2 rooms (D11 a colourways, trial products, own sketches, a new room's first change) are in
// test/server/edit-session-v2.test.mjs, which has the full catalogue.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { roomLayout } from '../lib/layout.js';
import { apply, emptyRoomState, setCatalog, validate } from '../lib/edit-commands.js';
import { applyEditStep, checkEdit, editLabel, HISTORY_LIMIT, recordStep, restoredEdits, snapshotOf, toV2Command, undoStep } from '../lib/edit-session.js';
import { loadCatalog } from './catalog-env.mjs';

const { cat } = loadCatalog();
before(() => setCatalog(cat));
const living = (edits = emptyRoomState()) => ({ w: 5, d: 4.2, h: 2.8, space: '客廳', edits });
const layoutOf = room => roomLayout(room).layout;
/** The step as the page runs it: check, then apply. */
const step = (room, cmd, extra = {}) => {
  const verdict = checkEdit(room, cmd, extra);
  assert.ok(verdict.ok, JSON.stringify(cmd) + ': ' + verdict.reason);
  return applyEditStep({ room, edits: room.edits, cmd, final: verdict.final, ...extra });
};

test('rule 1: a move the validator slid against a wall keeps the slid position', () => {
  const room = living();
  const cmd = { op: 'move', target: 'chair', x: 9, z: layoutOf(room).chair.z };
  const verdict = checkEdit(room, cmd);
  const raw = validate(room, cmd);
  assert.ok(raw.clamped, 'the fixture slides the chair');
  assert.deepEqual(verdict.final, { ...cmd, ...raw.clamped });
  assert.deepEqual(verdict.clamped, raw.clamped);
  assert.deepEqual(verdict.warnings, raw.warnings);
  const next = applyEditStep({ room, edits: room.edits, cmd, final: verdict.final }).edits;
  assert.ok(Math.abs(layoutOf(living(next)).chair.x - raw.clamped.x) < 1e-9);
});

test('a refused command gives the validator\'s reason and runs nothing', () => {
  const room = living(), table = layoutOf(room).table;
  const verdict = checkEdit(room, { op: 'move', target: 'sofa', x: table.x, z: table.z });
  assert.equal(verdict.ok, false);
  assert.match(verdict.reason, /重疊/);
});

test('rule 2: a swap or a material that reaches a removed piece puts it back', () => {
  // The validator refuses these on a removed piece today; the step still restores it when one gets through (as runCommand did).
  const removed = living(apply(emptyRoomState(), { op: 'remove', target: 'table' }));
  assert.ok(removed.edits.removed.includes('table'));
  const cmd = { op: 'swap', target: 'table', variant: 1 };
  const result = applyEditStep({ room: removed, edits: removed.edits, cmd, final: cmd });
  assert.equal(result.kind, 'edits');
  assert.equal(result.edits.removed.includes('table'), false);
  const kept = applyEditStep({ room: removed, edits: removed.edits, cmd: { op: 'remove', target: 'lamp' }, final: { op: 'remove', target: 'lamp' } });
  assert.ok(kept.edits.removed.includes('table'), 'other commands leave it removed');
});

test('rule 3, v1: the living room\'s sofa and chair take only their own fabrics; the colourway is the draft\'s', () => {
  const room = living();
  const library = checkEdit(room, { op: 'material', target: 'sofa', material: 'sofa/淺灰布' }, { legacy: true });
  assert.equal(library.ok, false);
  assert.equal(library.reason, '沙發可以換的布料只有米白布、霧灰布。');
  // Not the living room's photo-backed piece (legacy false): the same command is the validator's to judge.
  assert.notEqual(checkEdit(room, { op: 'material', target: 'sofa', material: 'sofa/淺灰布' }).reason, library.reason);
  const fog = step(room, { op: 'material', target: 'sofa', material: 'fog' }, { legacy: true });
  assert.deepEqual(fog, { kind: 'colourway', key: 'sofa', changed: true, patch: { removed: [] } });
  // A swap back to an illustrative colourway takes the catalogue product off the piece and brings a removed piece back.
  const withProduct = living({ ...emptyRoomState(), removed: ['chair'], curatedItems: [{ slotId: 'chair', productId: 'p' }, { slotId: 'table', productId: 't' }] });
  const back = { op: 'swap', target: 'chair', variant: 0 };
  const swap = applyEditStep({ room: withProduct, edits: withProduct.edits, cmd: back, final: back, legacy: true });
  assert.deepEqual(swap, { kind: 'colourway', key: 'chair', changed: false, patch: { removed: [], curatedItems: [{ slotId: 'table', productId: 't' }] } });
});

test('rule 4: reset puts the sofa and chair back on the style\'s colourway (null, no longer a pick, #76), except locked ones; positions-only reset does not', () => {
  const room = living();
  assert.deepEqual(step(room, { op: 'reset' }, { living: true, style: 1 }).colourways, { sofa: null, chair: null });
  assert.deepEqual(step(room, { op: 'reset' }, { living: true, style: 2, locked: ['sofa'] }).colourways, { chair: null });
  assert.equal(step(room, { op: 'reset', scope: 'positions' }, { living: true, style: 1 }).colourways, undefined);
  assert.equal(step(room, { op: 'reset' }, { living: false, style: 1 }).colourways, undefined, 'only the living room');
});

test('labels: a move is 「…已移動」, others as the commands describe them', () => {
  const room = living();
  assert.equal(editLabel({ op: 'move', target: 'sofa', x: 0, z: 0 }, { op: 'move', target: 'sofa', x: 0, z: 0 }, room), '沙發已移動');
  assert.match(editLabel({ op: 'remove', target: 'lamp' }, { op: 'remove', target: 'lamp' }, room), /落地燈|燈/);
});

test('toV2Command leaves v1 rooms and other commands alone', () => {
  const cmd = { op: 'add', item: 'chair', x: 1, z: 1 };
  assert.equal(toV2Command(cmd, emptyRoomState(), {}), cmd, 'v1');
  assert.equal(toV2Command(cmd, { v: 2 }, null), cmd, 'no catalogue');
  const move = { op: 'move', target: 'sofa', x: 0, z: 0 };
  assert.equal(toV2Command(move, { v: 2 }, { item: () => ({ kind: 'furniture', itemId: 'x' }) }), move);
  assert.deepEqual(toV2Command({ op: 'add', item: 'chair', x: 1, z: 2, ry: -Math.PI / 2, tint: 'FFAA00' }, { v: 2 }, { item: () => ({ kind: 'furniture', itemId: 'cat-chair' }) }),
    { op: 'addCatalogFurniture', selection: { itemId: 'cat-chair', variantIndex: 0, finishOptionId: 'color/ffaa00' }, position: { x: 1, z: 2 }, rotationY: 3 * Math.PI / 2 });
});

test('history: 60 steps kept, a new step clears redo; undo and redo move one entry between the lists', () => {
  let lists = { history: [], future: [{ label: 'old redo' }] };
  for (let n = 0; n < HISTORY_LIMIT + 5; n++) lists = recordStep(lists.history, { label: 'step ' + n });
  assert.equal(lists.history.length, HISTORY_LIMIT);
  assert.equal(lists.history[0].label, 'step 5');
  assert.deepEqual(lists.future, []);
  const undone = undoStep(lists.history, lists.future);
  assert.equal(undone.entry.label, 'step ' + (HISTORY_LIMIT + 4));
  assert.equal(undone.history.length, HISTORY_LIMIT - 1);
  assert.deepEqual(undone.future, [undone.entry]);
  const redone = undoStep(undone.history, undone.future, true);
  assert.equal(redone.entry, undone.entry);
  assert.deepEqual([redone.history.length, redone.future.length], [HISTORY_LIMIT, 0]);
  assert.equal(undoStep([], []), null);
  assert.equal(undoStep([{}], [], true), null, 'nothing to redo');
  assert.equal(undoStep(undefined, undefined), null, 'a draft saved before history existed');
});

test('snapshots copy the edits; a v1 snapshot puts its own copy back', () => {
  const edits = apply(emptyRoomState(), { op: 'remove', target: 'lamp' });
  const snap = snapshotOf(edits, { sofa: true, chair: false }, 'better');
  assert.deepEqual(snap, { edits, sofa: true, chair: false, tier: 'better' });
  assert.notEqual(snap.edits, edits);
  const back = restoredEdits(emptyRoomState(), snap);
  assert.deepEqual(back, edits);
  assert.notEqual(back, snap.edits, 'undoing twice never shares one object');
});

test('reading an older v1 draft\'s history: a step saved before tiers and before the lists existed still undoes', () => {
  // As an earlier version saved it: removed as an array, no `tier`, no `future` list on the draft.
  const saved = JSON.parse(JSON.stringify({ history: [{ label: '已拿掉落地燈', space: null, before: { edits: { ...emptyRoomState(), removed: [] }, sofa: false, chair: false },
    after: { edits: { ...emptyRoomState(), removed: ['lamp'] }, sofa: false, chair: false } }] }));
  const undone = undoStep(saved.history, saved.future);
  assert.equal(undone.entry.label, '已拿掉落地燈');
  assert.deepEqual(undone.future, [undone.entry]);
  const edits = restoredEdits({ ...emptyRoomState(), removed: ['lamp'] }, undone.entry.before);
  assert.deepEqual(edits.removed, []);
  assert.equal(undone.entry.before.tier, undefined, 'the page keeps the current tier for such a step');
  assert.deepEqual(restoredEdits(edits, undoStep(undone.history, undone.future, true).entry.after).removed, ['lamp']);
});
