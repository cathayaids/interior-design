// #179: the toilet, shower and counter variants look different in 3D, so the 換一款 picture of each (baked from the
// same model) shows the piece the homeowner gets. Checks what is drawn, not how.
import './three-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const { sceneSpec, pieceItems } = await import('../lib/scene.js');
const { roomLayout } = await import('../lib/layout.js');
const { diffPieces } = await import('../lib/room3d.js');
const { emptyRoomState } = await import('../lib/edit-commands.js');
const { STYLES } = await import('../lib/taste.js');
const { PIECE_PICTURES, piecePicture, piecesFor } = await import('../lib/edit-furniture-catalog.js');

const bath = (variants = {}) => ({ w: 2.2, d: 2.4, h: 2.6, space: '衛浴', edits: { ...emptyRoomState(), variants } });
const kitchen = (variants = {}) => ({ w: 3, d: 3.2, h: 2.6, space: '廚房', edits: { ...emptyRoomState(), variants } });
const meshes = (size, piece) => sceneSpec(size, STYLES.muji).filter((n) => n.piece === piece && n.min);
const m = (v) => v / 1000;
const isGlass = (n) => n.materials.some((x) => x.opacity < 1 && x.opacity > 0.1);

test('單體馬桶 sits on the floor with a tank; 壁掛 hangs with a gap under the bowl and a flush plate', () => {
  const floor = bath(), hung = bath({ toilet: 1 });
  const base = pieceItems(roomLayout(floor)).toilet, wall = base.x - base.sx / 2;
  const standing = meshes(floor, 'toilet'), hanging = meshes(hung, 'toilet');
  // away from the wall (the bowl), the floor model reaches the floor and the wall-hung one leaves a gap
  const bowl = (list) => list.filter((n) => m(n.min[0]) > wall + 0.08);
  assert.ok(Math.min(...bowl(standing).map((n) => n.min[1])) <= 30, 'the 單體 bowl stands on the floor');
  assert.ok(Math.min(...bowl(hanging).map((n) => n.min[1])) >= 150, 'the 壁掛 bowl leaves 15 cm of floor under it');
  // the 單體 tank rises above the seat; the 壁掛 has none, only a plate on the wall
  const tank = (n) => n.max[1] >= 600 && n.max[0] - n.min[0] >= 100;   // a box above the seat, deeper than a wall finish
  assert.ok(standing.some(tank), 'a tank behind the seat');
  assert.ok(!hanging.some(tank), 'no tank on the wall-hung toilet: only a thin wall finish');
  assert.ok(hanging.some((n) => n.materials.some((x) => x.type === 'MeshStandardMaterial') && n.max[0] - n.min[0] <= 15 && n.max[1] - n.min[1] >= 100 && m(n.min[0]) < wall + 0.1),
    'a flush plate flat on the wall');
});

test('淋浴拉門 has two overlapping glass panels on a top rail; 固定隔屏 is one panel with an open way in', () => {
  const sliding = meshes(bath(), 'shower'), fixed = meshes(bath({ shower: 1 }), 'shower');
  const front = (list) => list.filter((n) => isGlass(n) && n.max[2] - n.min[2] <= 20);
  const [a, b] = front(sliding);
  assert.equal(front(sliding).length, 2, 'two sliding panels across the front');
  assert.ok(Math.min(a.max[0], b.max[0]) > Math.max(a.min[0], b.min[0]), 'the panels overlap');
  assert.notEqual(a.min[2], b.min[2], 'on two tracks');
  assert.ok(sliding.some((n) => !isGlass(n) && n.min[1] >= 1900 && n.max[0] - n.min[0] >= a.max[0] - a.min[0]), 'a rail across the top');

  const glass = fixed.filter(isGlass);
  assert.equal(glass.length, 1, 'one fixed panel');
  assert.equal(front(fixed).length, 0, 'nothing across the front');
  const tray = fixed.find((n) => n.max[1] <= 50);
  assert.ok(glass[0].max[2] - glass[0].min[2] < (tray.max[2] - tray.min[2]) * 0.7, 'the panel leaves the entry open');
});

test('人造石 is one flat even tone; 石英石 has a speckled surface in a different tone', () => {
  const top = (variants) => meshes(kitchen(variants), 'counter').find((n) => n.surface === 'cabinet:top' || (n.materials[0].role === 'stone' && n.min[1] >= 880));
  const solid = top({}), quartz = top({ counter: 1 });
  assert.equal(solid.materials[0].map, false, '人造石 has no pattern');
  assert.equal(quartz.materials[0].map, true, '石英石 carries the speckle texture');
  assert.notEqual(solid.materials[0].color, null);
});

test('a style variant reaches the layout and rebuilds the piece in 3D (the board shows the card)', () => {
  const before = roomLayout(bath()), after = roomLayout(bath({ toilet: 1, shower: 1 }));
  assert.equal(pieceItems(after).toilet.variant, 1);
  assert.equal(pieceItems(after).shower.variant, 1);
  assert.equal(pieceItems(before).toilet.variant, undefined, 'the first variant stays the plain layout');
  assert.equal(diffPieces(before, pieceItems(before), after).rebuild, true);
  assert.equal(roomLayout(kitchen({ counter: 1 })).layout.anchor.variant, 1);
  // the same size, only the look: no move, no resize
  const [t0, t1] = [pieceItems(before).toilet, pieceItems(after).toilet];
  assert.deepEqual([t0.x, t0.z, t0.sx, t0.sz], [t1.x, t1.z, t1.sx, t1.sz]);
});

test('#179 every built-in variant has its baked picture on disk', () => {
  for (const [key, kind] of Object.entries(PIECE_PICTURES)) {
    piecesFor(kind)[key].variants.forEach((variant, index) => {
      const path = piecePicture(key, index);
      assert.ok(path && existsSync(new URL('../../wireframe/' + path.slice(2), import.meta.url)), key + ' ' + index + ' ' + variant.name + ' → ' + path);
    });
    assert.equal(piecePicture(key, piecesFor(kind)[key].variants.length), null, key + ': no picture past the last variant');
  }
});
