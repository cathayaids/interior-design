// AD-085 (F-061-5): golden outputs of the test rooms — 3D scene, construction drawings, quote, compliance and feng
// shui. A change that moves any of them fails here and names the room, the output and the piece. AD-061 (RoomState
// v2) uses the same rooms and outputs to prove that converting a room changes nothing on screen.
//
// After an intended change of the outputs: GOLDEN_UPDATE=1 node --test test/golden.test.mjs, and review the diff.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { goldenRooms } from './golden/rooms.mjs';
import { diffGolden, goldenOutputs } from './golden/outputs.mjs';
import { loadCatalog } from './catalog-env.mjs';

const { STYLES } = await import('../lib/taste.js');
const { apply } = await import('../lib/edit-commands.js');
const { roomLayout } = await import('../lib/layout.js');

const FILE = new URL('./golden/rooms.golden.json', import.meta.url);
const { cat } = loadCatalog();
const look = STYLES.muji;
const rooms = goldenRooms();
const outputsOf = (set) => Object.fromEntries(Object.entries(set).map(([id, room]) => [id, goldenOutputs(room, look, { catalog: cat })]));
const current = outputsOf(rooms);

test('the golden rooms cover six room kinds in three sizes and every kind of v1 edit', () => {
  const kinds = new Set(Object.values(rooms).map((r) => r.space));
  assert.deepEqual([...kinds].sort(), ['書房', '廚房', '客廳', '臥室', '衛浴', '餐廳'].sort());
  for (const kind of ['living', 'bedroom', 'dining', 'kitchen', 'bath', 'study']) {
    for (const size of ['small', 'medium', 'large']) assert.ok(rooms[`${kind}-${size}`], `${kind}-${size}`);
  }
  assert.equal(current['living-small'].layout.chair, undefined, 'the small living room does not fit every piece');
  const edits = Object.values(rooms).map((r) => r.edits);
  const has = (f) => edits.some(f);
  assert.ok(has((e) => Object.keys(e.positions).length), 'moves');
  assert.ok(has((e) => Object.keys(e.rotations).length), 'turns');
  assert.ok(has((e) => e.removed.length), 'removed pieces');
  assert.ok(has((e) => Object.keys(e.variants).length), 'variants');
  assert.ok(has((e) => Object.keys(e.materials).length), 'materials');
  assert.ok(has((e) => e.sizes.rug), 'a resized rug');
  assert.ok(has((e) => e.own.length), 'own pieces');
  assert.ok(has((e) => e.added.length), 'added pieces');
  assert.ok(has((e) => e.curatedItems.length), 'a catalogue product');
  assert.ok(has((e) => e.locked.length) && has((e) => e.hidden.length), 'locked and hidden pieces');
  assert.ok(rooms['bedroom-edited'].edits.rotations.bed, 'a turned main piece with companions');
});

test('the outputs match the golden file', () => {
  if (process.env.GOLDEN_UPDATE) writeFileSync(FILE, JSON.stringify(current, null, 1) + '\n');
  const golden = JSON.parse(readFileSync(FILE, 'utf8'));
  const diff = diffGolden(golden, current);
  assert.deepEqual(diff, [], `golden outputs changed (GOLDEN_UPDATE=1 to accept an intended change):\n${diff.join('\n')}`);
});

test('the tool is stable: computing the outputs again gives identical JSON', () => {
  assert.equal(JSON.stringify(outputsOf(goldenRooms())), JSON.stringify(current));
});

test('moving one piece by 1 mm fails, naming the room, the output and the piece', () => {
  const room = rooms['living-large'], sofa = roomLayout(room).layout.sofa;
  const moved = { ...room, edits: apply(room.edits, { op: 'move', target: 'sofa', x: sofa.x + 0.001, z: sofa.z }, room) };
  const diff = diffGolden({ 'living-large': current['living-large'] }, { 'living-large': goldenOutputs(moved, look, { catalog: cat }) });
  assert.ok(diff.length > 0, 'a 1 mm move is a difference');
  assert.ok(diff.some((line) => line.startsWith('living-large: layout piece "sofa"')), diff.join('\n'));
  assert.ok(diff.every((line) => line.startsWith('living-large: ')), diff.join('\n'));
});
