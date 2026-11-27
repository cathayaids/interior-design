import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from './catalog-env.mjs';
import { apply, emptyRoomState, setCatalog, validate } from '../lib/edit-commands.js';
import { effectiveMaterials } from '../lib/style-library.js';

const { cat } = loadCatalog();
before(() => setCatalog(cat));
const living = (edits = emptyRoomState()) => ({ w: 5, d: 4.2, h: 2.8, space: '客廳', edits });
const bedroom = (edits = emptyRoomState()) => ({ w: 5, d: 4.2, h: 2.8, space: '臥室', edits });
const run = (room, cmd) => { const v = validate(room, cmd); assert.equal(v.ok, true, `${cmd.op}: ${v.reason}`); return { ...room, edits: apply(room.edits, cmd, room) }; };

test('還原家具位置 keeps locked pieces where they are (locked pieces refuse every other command)', () => {
  let room = run(living(), { op: 'move', target: 'sofa', x: -2.02, z: 0.35 });
  room = run(room, { op: 'move', target: 'chair', x: 1.0, z: -0.4 });
  room = run(room, { op: 'rotate', target: 'chair', ry: Math.PI / 2 });
  room = run(room, { op: 'lock', target: 'chair', locked: true });
  const v = validate(room, { op: 'reset', scope: 'positions' });
  assert.equal(v.ok, true);
  assert.deepEqual(v.warnings, ['鎖定的 1 件維持原樣。']);
  const next = apply(room.edits, { op: 'reset', scope: 'positions' });
  assert.deepEqual(next.positions, { chair: { x: 1, z: -0.4 } }, 'unlocked sofa goes back, locked chair stays');
  assert.deepEqual(Object.keys(next.rotations), ['chair']);
  assert.deepEqual(next.locked, ['chair']);
});

test('全部回到系統配置 keeps locked pieces and surfaces as they are and resets the rest', () => {
  let room = run(bedroom(), { op: 'swap', target: 'bed', variant: 2 });
  room = run(room, { op: 'rotate', target: 'chair', ry: Math.PI / 2 });
  room = run(room, { op: 'style', style: '工業風', mode: 'all' });
  room = run(room, { op: 'material', target: 'wall:east', material: 'wall/霧藍' });
  room = run(room, { op: 'add', item: 'plant' });
  const added = `added:${room.edits.added[0].id}`;
  const westShown = effectiveMaterials(cat, room.edits)['wall:west'];
  for (const target of ['bed', 'wall:west', added]) room = run(room, { op: 'lock', target, locked: true });
  const v = validate(room, { op: 'reset', scope: 'room' });
  assert.deepEqual(v.warnings, ['鎖定的 3 件維持原樣。']);
  const next = apply(room.edits, { op: 'reset', scope: 'room' });
  assert.equal(next.variants.bed, 2, 'locked bed keeps its variant');
  assert.equal(next.rotations.chair, undefined, 'unlocked chair goes back');
  assert.equal(next.style, null, 'the style goes back');
  assert.equal(next.materials['wall:east'], undefined, 'unlocked wall goes back');
  assert.equal(effectiveMaterials(cat, next)['wall:west'], westShown, 'locked wall keeps what it shows, even a style material');
  assert.deepEqual(next.added.map((a) => `added:${a.id}`), [added], 'locked added piece stays');
  assert.deepEqual(next.locked.sort(), [added, 'bed', 'wall:west'].sort());
  assert.ok(next.nextId > room.edits.added[0].id, 'ids are not reused');
});

test('with nothing locked, both resets behave as before', () => {
  const room = run(run(living(), { op: 'move', target: 'sofa', x: -2.02, z: 0.35 }), { op: 'material', target: 'wall:north', material: 'wall/霧藍' });
  assert.deepEqual(validate(room, { op: 'reset', scope: 'room' }).warnings, []);
  assert.deepEqual(apply(room.edits, { op: 'reset', scope: 'room' }), emptyRoomState());
  const positions = apply(room.edits, { op: 'reset', scope: 'positions' });
  assert.deepEqual(positions.positions, {});
  assert.deepEqual(positions.materials, { 'wall:north': 'wall/霧藍' });
});

test("phase-1 targets 'wall' and 'cabinet' cannot change a locked wall or cabinet part", () => {
  let room = run(living(), { op: 'lock', target: 'wall:west', locked: true });
  const wall = validate(room, { op: 'material', target: 'wall', material: 'warm' });
  assert.equal(wall.ok, false);
  assert.match(wall.reason, /有一面牆已鎖定/);
  assert.equal(validate(room, { op: 'material', target: 'wall:all', material: 'wall/霧藍' }).ok, false);
  assert.equal(validate(room, { op: 'material', target: 'wall:north', material: 'wall/霧藍' }).ok, true, 'other walls still change');
  room = run(living(), { op: 'lock', target: 'cabinet:door', locked: true });
  const cabinet = validate(room, { op: 'material', target: 'cabinet', material: 'oak' });
  assert.equal(cabinet.ok, false);
  assert.match(cabinet.reason, /櫃體有一部分已鎖定/);
});
