// AD-053: dragValidator must give exactly the verdicts of validate(), only faster, and must be replaced
// whenever the room changes. The drop path (room3d endDrag → send) keeps calling plain validate().
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomLayout } from '../lib/layout.js';
import { AISLE, apply, doorZone, dragValidator, emptyRoomState, validate } from '../lib/edit-commands.js';

const living = (edits = emptyRoomState()) => ({ w: 5, d: 4.2, h: 2.8, space: '客廳', edits });
const bedroom = (edits = emptyRoomState()) => ({ w: 4.2, d: 3.8, h: 2.7, space: '臥室', edits });
const layoutOf = (room) => roomLayout(room).layout;

test('拖曳預覽和完整驗證給一樣的結果：合法、重疊、擋門、走道、貼牆案例', () => {
  const room = living();
  const l = layoutOf(room);
  const door = doorZone(roomLayout(room));
  const cases = [
    { op: 'move', target: 'sofa', x: l.sofa.x, z: l.sofa.z + 0.1 },          // legal small move
    { op: 'move', target: 'sofa', x: l.table.x, z: l.table.z },              // onto the table
    { op: 'move', target: 'sofa', x: door.x, z: door.z },                    // into the door strip
    { op: 'move', target: 'chair', x: 9, z: l.chair.z },                     // clamped to the wall
    { op: 'move', target: 'sofa', x: 0, z: 0 },                              // middle of the room
  ];
  const preview = dragValidator(room);
  const reasons = [];
  for (const cmd of cases) {
    const full = validate(room, cmd);
    assert.deepEqual(preview(cmd), full, JSON.stringify(cmd));
    reasons.push(full.ok ? 'ok' : full.reason);
  }
  assert.equal(reasons[0], 'ok');
  assert.match(reasons[1], /重疊/);
  assert.match(reasons[2], /擋到門口|重疊/);
  assert.ok(reasons[3] === 'ok');
});

test('拖曳預覽涵蓋走道不足和 60–75 公分警告，走道數字和完整驗證一致', () => {
  const room = bedroom();
  const l = layoutOf(room);
  const preview = dragValidator(room);
  let blocked = null, tight = null;
  for (let x = l.bed.x; x <= 2.1; x += 0.05) {
    const cmd = { op: 'move', target: 'bed', x, z: l.bed.z };
    const fast = preview(cmd), full = validate(room, cmd);
    assert.deepEqual(fast, full, `x=${x}`);
    if (!fast.ok && /走道不足/.test(fast.reason)) blocked ??= fast;
    if (fast.ok && fast.warnings.some((w) => /有點擠/.test(w))) tight ??= fast;
  }
  assert.ok(blocked, 'some bed position leaves less than 60 cm');
  assert.ok(tight, 'some bed position leaves 60–75 cm');
  assert.ok(blocked.aisle < AISLE.min);
});

test('整個房間掃過一遍（沙發每 30 公分一個候選），預覽結果都等於完整驗證', () => {
  const room = living();
  const preview = dragValidator(room);
  let n = 0, okCount = 0;
  for (let x = -2.3; x <= 2.3; x += 0.3) for (let z = -1.9; z <= 1.9; z += 0.3) {
    const cmd = { op: 'move', target: 'sofa', x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 };
    const fast = preview(cmd), full = validate(room, cmd);
    assert.deepEqual(fast, full, JSON.stringify(cmd));
    n++; if (full.ok) okCount++;
  }
  assert.ok(n > 100 && okCount > 0 && okCount < n, `swept ${n} spots, ${okCount} legal`);
});

test('同一個吸附候選第二次直接拿快取（同一個物件），結果不變', () => {
  const room = living();
  const preview = dragValidator(room);
  const cmd = { op: 'move', target: 'sofa', x: 0.5, z: 0.3 };
  const first = preview(cmd);
  assert.equal(preview({ ...cmd }), first, 'the cached verdict object itself comes back');
  assert.deepEqual(first, validate(room, cmd));
});

test('房間變了就要換新的驗證器：舊的照舊房間回答，新的照新房間回答', () => {
  const room = living();
  const l = layoutOf(room);
  const onTable = { op: 'move', target: 'sofa', x: l.table.x, z: l.table.z };
  const stale = dragValidator(room);
  assert.equal(stale(onTable).ok, false);
  const without = { ...room, edits: apply(room.edits, { op: 'remove', target: 'table' }, room) };
  const fresh = dragValidator(without);
  assert.deepEqual(fresh(onTable), validate(without, onTable));
  assert.equal(stale(onTable).ok, false, 'the old validator still answers for the old room: callers must replace it');
});

test('走道寬度快取以完整輸入為鍵：加一件家具後的候選不會誤用加家具前的寬度', () => {
  const room = bedroom();
  // Two rooms that differ by one added plant: the same validator never serves them, but the signature
  // must also tell their layouts apart (an inexact key would collide).
  const planted = { ...room, edits: apply(room.edits, { op: 'add', item: 'plant', x: 0.8, z: 0.6 }, room) };
  const cmd = { op: 'move', target: 'bed', x: layoutOf(room).bed.x + 0.3, z: layoutOf(room).bed.z };
  const plain = dragValidator(room)(cmd), withPlant = dragValidator(planted)(cmd);
  assert.deepEqual(plain, validate(room, cmd));
  assert.deepEqual(withPlant, validate(planted, cmd));
});
