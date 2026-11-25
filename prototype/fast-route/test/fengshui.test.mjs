import { test } from 'node:test';
import assert from 'node:assert/strict';
import { furnitureBounds, roomEntry, roomLayout } from '../lib/layout.js';
import { bedFootDoor, bedHeadWindow, bedroomFindings, FORM_SOURCE } from '../lib/fengshui.js';

const bedroom = (w, d, extra = {}) => roomLayout({w, d, h:2.8, space:'臥室', ...extra});
const doorLine = d => { const {start, end} = roomEntry(d); return (start + end) / 2; };

test('the default 4 × 3.7 m bedroom passes both bed checks', () => {
  const findings = bedroomFindings(bedroom(4, 3.7));
  assert.deepEqual(findings.map(f => [f.id, f.status]), [['bed-head', '沒問題'], ['bed-foot', '沒問題']]);
  assert.ok(findings.every(f => f.source === FORM_SOURCE && !f.advice));
});

test('床尾對門 is flagged when the door centre line runs into the bed, and the suggested move clears it', () => {
  const geometry = bedroom(4, 3.7, {positions:{bed:{x:-1, z:1}}});
  const finding = bedFootDoor(geometry);
  assert.equal(finding.status, '要處理');
  assert.match(finding.advice, /床往後牆移 \d+ 公分/);

  const moved = bedroom(4, 3.7, {positions:{bed:{x:finding.move.x, z:finding.move.z}}});
  assert.equal(bedFootDoor(moved).status, '沒問題');
  const bed = moved.layout.bed;
  assert.ok(bed.z + bed.sz / 2 < doorLine(3.7), 'the bed ends before the door line');
  const group = furnitureBounds([bed, moved.layout.nightA, moved.layout.nightB]);
  assert.ok(group.minZ >= -3.7 / 2 - 1e-9, 'the bed and its bedside tables stay inside the room');
});

test('床尾對門 gives advice without a move when the room has no space to slide the bed', () => {
  for (const [w, d] of [[3, 3], [2.4, 2.6]]) {
    const finding = bedFootDoor(bedroom(w, d));
    assert.equal(finding.status, '要處理', `${w}×${d}`);
    assert.equal(finding.move, null);
    assert.match(finding.advice, /屏風/);
  }
});

test('the suggested move never pushes the bed into the wardrobe behind it', () => {
  for (const d of [3.2, 3.4, 3.7, 4.2, 5]) for (const z of [0.4, 0.8, 1.2]) {
    const geometry = bedroom(4, d, {positions:{bed:{x:-1, z}}});
    const finding = bedFootDoor(geometry);
    if (!finding.move) continue;
    const moved = bedroom(4, d, {positions:{bed:finding.move}});
    const group = furnitureBounds([moved.layout.bed, moved.layout.nightA, moved.layout.nightB]);
    const behind = group.minX < geometry.cabinet.x1 && group.maxX > geometry.cabinet.x0;
    assert.ok(!behind || group.minZ >= -d / 2 + geometry.cabinet.depth - 1e-9, `d=${d} z=${z}`);
  }
});

test('床頭靠窗 is flagged when the pillow end sits beside the window, not before', () => {
  assert.equal(bedHeadWindow(bedroom(4, 3.7)).status, '沒問題');
  const byWindow = bedHeadWindow(bedroom(4, 3.7, {positions:{bed:{x:0.3, z:-2}}}));
  assert.equal(byWindow.status, '要處理');
  assert.match(byWindow.detail, /窗/);
  assert.equal(byWindow.move, undefined, 'no automatic move for this rule');
});

// The edit page refuses a move when any piece of the moved group overlaps other furniture or the wardrobe.
const collides = ({room, cabinet, layout}) => {
  const hit = (a, b) => Math.abs(a.x - b.x) < (a.sx + b.sx) / 2 && Math.abs(a.z - b.z) < (a.sz + b.sz) / 2;
  const group = [layout.bed, layout.nightA, layout.nightB].filter(Boolean);
  const others = [layout.chair, layout.sideboard,
    {x:(cabinet.x0 + cabinet.x1) / 2, z:-room.d / 2 + cabinet.depth / 2, sx:cabinet.x1 - cabinet.x0, sz:cabinet.depth}].filter(Boolean);
  return group.some(piece => others.some(other => hit(piece, other)));
};

test('床頭靠窗 can be reached through the editor: bedside tables against the window wall count', () => {
  // 3.6 × 3.4 m has no armchair; the bedside table stops just past the wardrobe, 0.43 m from the window wall.
  const geometry = bedroom(3.6, 3.4, {positions:{bed:{x:0.2, z:-0.04}}});
  assert.equal(collides(geometry), false, 'the editor allows this position');
  const bed = geometry.layout.bed;
  assert.ok(bed.z - bed.sz / 2 + 3.4 / 2 > 0.5, 'the mattress itself is more than 0.5 m from the wall');
  assert.equal(bedHeadWindow(geometry).status, '要處理');
});

test('床頭靠窗 follows the window type: no window passes, an open passage is named as an opening', () => {
  const moved = {positions:{bed:{x:0.3, z:-2}}};
  assert.equal(bedHeadWindow(bedroom(4, 3.7, {...moved, windowType:'無窗'})).status, '沒問題');
  const passage = bedHeadWindow(bedroom(4, 3.7, {...moved, windowType:'開放通道'}));
  assert.equal(passage.status, '要處理');
  assert.match(passage.detail, /開口/);
});

test('rooms without a bed give no bed findings', () => {
  assert.deepEqual(bedroomFindings(roomLayout({w:4, d:3.7, h:2.8, space:'客廳'})), []);
});
