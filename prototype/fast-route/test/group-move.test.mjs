// AD-099: several pieces moved by one shift, checked together (lib/group-move.js).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { roomLayout } from '../lib/layout.js';
import { apply, emptyRoomState, setCatalog, validate } from '../lib/edit-commands.js';
import { planGroupMove } from '../lib/group-move.js';
import { loadCatalog } from './catalog-env.mjs';

const { cat } = loadCatalog();
before(() => setCatalog(cat));
const living = (edits = emptyRoomState()) => ({ w: 5, d: 4.2, h: 2.8, space: '客廳', edits });
const bedroom = (edits = emptyRoomState()) => ({ w: 4.2, d: 3.8, h: 2.7, space: '臥室', edits });
const layoutOf = (room) => roomLayout(room).layout;

test('two pieces move by the same shift and keep their distance; one command each', () => {
  const room = living();
  const l = layoutOf(room);
  const plan = planGroupMove(room, ['sofa', 'table'], 0, 0.1);
  assert.equal(plan.ok, true, plan.reason);
  assert.equal(plan.cmds.length, 2);
  const after = layoutOf({ ...room, edits: plan.edits });
  assert.ok(Math.abs(after.sofa.z - (l.sofa.z + 0.1)) < 1e-6);
  assert.ok(Math.abs(after.table.z - (l.table.z + 0.1)) < 1e-6);
  assert.ok(Math.abs((after.table.x - after.sofa.x) - (l.table.x - l.sofa.x)) < 1e-6);
});

test('pieces that touch each other move together although one alone would hit the other', () => {
  const room = living();
  const l = layoutOf(room);
  // the sofa alone onto the table is a collision ...
  assert.equal(validate(room, { op: 'move', target: 'sofa', x: l.table.x, z: l.table.z }).ok, false);
  // ... but both shifted by the same amount keep their gap
  const plan = planGroupMove(room, ['table', 'sofa'], 0.05, 0);
  assert.equal(plan.ok, true, plan.reason);
});

test('a piece against a wall refuses the whole group; nothing is written', () => {
  const room = living();
  const plan = planGroupMove(room, ['sofa', 'table'], 20, 0);
  assert.equal(plan.ok, false);
  assert.equal(plan.edits, undefined);
  assert.equal(room.edits.positions && Object.keys(room.edits.positions).length, 0, 'the room is not touched');
});

test('a locked piece, a fixed fitting and a removed piece cannot join', () => {
  const room = living();
  const locked = { ...room, edits: apply(room.edits, { op: 'lock', target: 'sofa', locked: true }, room) };
  const a = planGroupMove(locked, ['sofa', 'table'], 0, 0.05);
  assert.equal(a.ok, false);
  assert.match(a.reason, /鎖定/);
  const gone = { ...room, edits: apply(room.edits, { op: 'remove', target: 'chair' }, room) };
  assert.equal(planGroupMove(gone, ['chair', 'table'], 0, 0.05).ok, false);
  const bath = { w: 2.6, d: 2.4, h: 2.6, space: '衛浴', edits: emptyRoomState() };
  const fixed = planGroupMove(bath, ['toilet', 'vanity'], 0, 0.02);
  assert.equal(fixed.ok, false);
});

test('a bed and its bedside table moving together are not shifted twice', () => {
  const room = bedroom();
  const l = layoutOf(room);
  const night = l.nightA ? 'nightA' : null;
  assert.ok(night, 'the bedroom has a bedside table');
  const plan = planGroupMove(room, ['bed', night], 0, 0.05);
  assert.equal(plan.ok, true, plan.reason);
  const after = layoutOf({ ...room, edits: plan.edits });
  assert.ok(Math.abs(after[night].z - (l[night].z + 0.05)) < 1e-6);
  assert.ok(Math.abs(after.bed.z - (l.bed.z + 0.05)) < 1e-6);
});

test('fewer than two pieces is not a group; the single path stays as it was', () => {
  assert.equal(planGroupMove(living(), ['sofa'], 0, 0.05).ok, false);
  assert.equal(planGroupMove(living(), ['sofa', 'sofa'], 0, 0.05).ok, false);
});
