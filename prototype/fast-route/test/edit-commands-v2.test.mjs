import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { roomLayout } from '../lib/layout.js';
import { apply, corners, describe, emptyRoomState, findPiece, normalizeRoomState, setCatalog, validate } from '../lib/edit-commands.js';
import { effectiveMaterials, styleDefaults } from '../lib/style-library.js';
import { loadCatalog } from './catalog-env.mjs';

const { cat } = loadCatalog();
before(() => setCatalog(cat));
const living = (edits = emptyRoomState()) => ({ w: 5, d: 4.2, h: 2.8, space: '客廳', edits });
const run = (room, cmd) => { const v = validate(room, cmd); return { v, room: v.ok ? { ...room, edits: apply(room.edits, cmd, room) } : room }; };

test('each wall, the floor, ceiling and cabinet parts take library materials or a custom colour', () => {
  let { v, room } = run(living(), { op: 'material', target: 'wall:east', material: 'wall/霧藍' });
  assert.equal(v.ok, true, v.reason);
  ({ v, room } = run(room, { op: 'material', target: 'cabinet:door', material: 'door/胡桃木皮' }));
  assert.equal(v.ok, true, v.reason);
  ({ v, room } = run(room, { op: 'material', target: 'ceiling', color: '#E8E0D0' }));
  assert.equal(v.ok, true, v.reason);
  assert.deepEqual(room.edits.materials, { 'wall:east': 'wall/霧藍', 'cabinet:door': 'door/胡桃木皮', ceiling: 'color/#e8e0d0' });
  assert.equal(validate(room, { op: 'material', target: 'wall:east', material: 'floor/大理石' }).ok, false, 'a floor is not a wall finish');
  const all = run(room, { op: 'material', target: 'wall:all', material: 'wall/灰綠' }).room;
  assert.ok(['north', 'west', 'east', 'south'].every((s) => all.edits.materials[`wall:${s}`] === 'wall/灰綠'));
  assert.match(describe({ op: 'material', target: 'cabinet:door', material: 'door/胡桃木皮' }), /系統櫃門片換成胡桃木皮/);
});

test('style: 整間套用 replaces hand-picked surfaces, 只換沒改過的 keeps them', () => {
  const start = run(living(), { op: 'material', target: 'floor', material: 'floor/大理石' }).room;
  const keep = run(start, { op: 'style', style: '侘寂', mode: 'untouched' }).room;
  const m = effectiveMaterials(cat, keep.edits);
  assert.equal(m.floor, 'floor/大理石', 'hand-picked floor kept');
  assert.equal(m['wall:north'], styleDefaults(cat, '侘寂')['wall:north']);
  const all = run(start, { op: 'style', style: '侘寂', look: '灰泥茶席', mode: 'all' }).room;
  assert.equal(effectiveMaterials(cat, all.edits).floor, styleDefaults(cat, '侘寂', '灰泥茶席').floor);
  assert.equal(validate(living(), { op: 'style', style: '不存在' }).ok, false);
  assert.match(describe({ op: 'style', style: '侘寂', mode: 'untouched' }), /只換沒改過的部分「侘寂」/);
});

test('locked pieces and surfaces refuse every change until unlocked; a style leaves locked surfaces alone', () => {
  let room = run(living(), { op: 'lock', target: 'sofa', locked: true }).room;
  for (const cmd of [{ op: 'move', target: 'sofa', x: -2, z: 0.4 }, { op: 'rotate', target: 'sofa', ry: 1 }, { op: 'remove', target: 'sofa' }, { op: 'material', target: 'sofa', material: 'sofa/焦糖絨' }]) {
    const v = validate(room, cmd);
    assert.equal(v.ok, false, cmd.op);
    assert.match(v.reason, /已鎖定/);
  }
  room = run(room, { op: 'lock', target: 'sofa', locked: false }).room;
  assert.equal(validate(room, { op: 'remove', target: 'sofa' }).ok, true);
  let walls = run(living(), { op: 'style', style: '工業風', mode: 'all' }).room;
  const before = effectiveMaterials(cat, walls.edits)['wall:west'];
  walls = run(walls, { op: 'lock', target: 'wall:west', locked: true }).room;
  walls = run(walls, { op: 'style', style: '韓系奶油', mode: 'all' }).room;
  assert.equal(effectiveMaterials(cat, walls.edits)['wall:west'], before, 'locked wall kept');
  assert.notEqual(effectiveMaterials(cat, walls.edits)['wall:north'], before);
  assert.equal(findPiece(roomLayout(run(living(), { op: 'lock', target: 'chair', locked: true }).room).layout, 'chair').locked, true);
});

test('any angle: 45° turns use the real rectangle for walls and collisions', () => {
  const room = living();
  const chair = roomLayout(room).layout.chair;
  const { v, room: turned } = run(room, { op: 'rotate', target: 'chair', ry: Math.PI / 4 });
  assert.equal(v.ok, true, v.reason);
  const c = roomLayout(turned).layout.chair;
  assert.ok(Math.abs(c.turn - Math.PI / 4) < 1e-9);
  const xs = corners(c).map(([x]) => x);
  assert.ok(Math.max(...xs) - Math.min(...xs) > chair.sx + 0.2, 'the turned footprint is wider than the square one');
  assert.ok(Math.max(...xs) <= 2.5 + 1e-6, 'still inside the walls');
  assert.match(describe({ op: 'rotate', target: 'chair', ry: Math.PI / 4 }), /轉到 45°/);
  const st = normalizeRoomState(JSON.parse(JSON.stringify(turned.edits)));
  assert.ok(Math.abs(st.rotations.chair - Math.PI / 4) < 1e-9, 'exact angle survives saving');
});

test('add from the object library: the piece carries its model, size and tint; it is placed clear of everything', () => {
  const { v, room } = run(living(), { op: 'add', item: 'lib:loungeChair', tint: '#a8673b' });
  assert.equal(v.ok, true, v.reason);
  const piece = roomLayout(room).layout.added[0];
  assert.deepEqual([piece.t, piece.model, piece.tint, piece.label], ['lib', 'loungeChair', '#a8673b', '中古躺椅']);
  assert.equal(validate(living(), { op: 'add', item: 'lib:nothing' }).ok, false);
  const saved = normalizeRoomState(JSON.parse(JSON.stringify(room.edits)));
  assert.equal(saved.added[0].model, 'loungeChair');
  assert.match(describe({ op: 'add', item: 'lib:loungeChair' }), /加一個中古躺椅/);
});

test('hide is view-only and saved; lock and hide round-trip through JSON', () => {
  const room = run(run(living(), { op: 'hide', target: 'plant', hidden: true }).room, { op: 'lock', target: 'wall:north', locked: true }).room;
  const st = normalizeRoomState(JSON.parse(JSON.stringify(room.edits)));
  assert.deepEqual([st.hidden, st.locked], [['plant'], ['wall:north']]);
  assert.equal(findPiece(roomLayout(room).layout, 'plant').hidden, true, 'still in the layout, flagged hidden');
});

test('phase-1 colourways of the living-room sofa and chair still validate with the library loaded', () => {
  assert.equal(validate(living(), { op: 'material', target: 'sofa', material: 'fog' }).ok, true);
  assert.equal(validate(living(), { op: 'material', target: 'chair', material: 'green' }).ok, true);
  assert.equal(validate(living(), { op: 'material', target: 'sofa', material: 'sofa/焦糖絨' }).ok, true, 'library fabrics too');
});
