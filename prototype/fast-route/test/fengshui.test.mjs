import { test } from 'node:test';
import assert from 'node:assert/strict';
import { furnitureBounds, roomEntry, roomLayout } from '../lib/layout.js';
import { bedFootDoor, bedHeadWindow, bedroomFindings, FORM_SOURCE, hasSpaceRules, HOME_RULES, homeFindings, orientationFindings, seatBackToDoor, sofaBacking, sofaFacingDoor, spaceFindings, toiletFacingDoor, wealthCorner } from '../lib/fengshui.js';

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

const byId = findings => Object.fromEntries(findings.map(f => [f.id, f]));

test('whole-home rules wait for answers before judging', () => {
  const findings = homeFindings();
  assert.deepEqual(findings.map(f => f.id), ['stove', 'hall', 'toilet', 'center', 'facing', 'toilet-stove', 'wealth']);
  assert.ok(findings.every(f => f.status === '待補資料' && f.source === FORM_SOURCE && !f.advice));
});

test('a bad answer flags the rule with advice; good answers to every question pass it', () => {
  const findings = byId(homeFindings({stove:true, hall:false, wealthWall:true}));
  assert.equal(findings.stove.status, '要處理');
  assert.equal(findings.stove.advice, '玄關加屏風櫃');
  assert.equal(findings.hall.status, '沒問題');
  assert.equal(findings.wealth.status, '待補資料', 'one of two questions still open');
  assert.equal(byId(homeFindings({wealthWall:true, wealthClutter:false})).wealth.status, '沒問題');
});

test('any one bad answer is enough, including a "no" where "no" is the bad answer', () => {
  assert.equal(byId(homeFindings({wealthWall:false})).wealth.status, '要處理');
  assert.equal(byId(homeFindings({toiletDoorStove:false, toiletBehindStove:true}))['toilet-stove'].status, '要處理');
});

test('the matching edit clears a rule; rules without a remedy stay flagged', () => {
  const answers = {stove:true, hall:true, toilet:true, center:true, facing:true, toiletBehindStove:true, wealthClutter:true};
  const findings = byId(homeFindings(answers, ['screen', 'curtain', 'wealth']));
  for (const id of ['stove', 'hall', 'toilet', 'facing', 'wealth']) assert.equal(findings[id].status, '沒問題', id);
  assert.equal(findings.center.status, '要處理');
  assert.equal(findings['toilet-stove'].status, '要處理');
  assert.equal(byId(homeFindings(answers, ['curtain'])).stove.status, '要處理', 'an unrelated edit does not clear it');
});

test('every whole-home rule has distinct advice text and unique question keys', () => {
  const keys = HOME_RULES.flatMap(r => r.questions.map(q => q.key));
  assert.equal(new Set(keys).size, keys.length);
  const advice = HOME_RULES.map(r => r.advice);
  assert.equal(new Set(advice).size, advice.length, 'adopt buttons are labelled by advice');
});

const space = (kind, w, d, extra = {}) => roomLayout({w, d, h:2.8, space:kind, ...extra});

test('開門見馬桶: the default small bathrooms put the toilet on the door line; a deeper room clears it', () => {
  for (const [w, d] of [[2.4, 2], [2.2, 2]]) {
    const finding = toiletFacingDoor(space('衛浴', w, d));
    assert.equal(finding.status, '要處理', `${w}×${d}`);
    assert.match(finding.advice, /門簾/);
    assert.equal(finding.move, undefined, 'fixtures cannot be moved, so no automatic fix');
  }
  assert.equal(toiletFacingDoor(space('衛浴', 3, 2.6)).status, '沒問題');
});

test('明財位 sits in the back-left corner and needs solid wall there', () => {
  const geometry = space('客廳', 4, 3.7);
  const finding = wealthCorner(geometry);
  assert.equal(finding.status, '沒問題');
  assert.ok(finding.mark.x < 0 && finding.mark.z < 0, 'marked in the back-left corner');
  const windowInCorner = {...geometry, window:{...geometry.window, x0:-2}};
  assert.equal(wealthCorner(windowInCorner).status, '要處理');
  assert.equal(wealthCorner({...windowInCorner, window:{none:true, x0:0, x1:0}}).status, '沒問題');
});

test('space findings: every finding carries a plan mark; kinds without rules give none', () => {
  for (const [kind, w, d] of [['臥室', 4, 3.7], ['衛浴', 2.4, 2], ['客廳', 5.6, 4.7]]) {
    assert.ok(hasSpaceRules(kind));
    const findings = spaceFindings(kind, space(kind, w, d));
    assert.ok(findings.length && findings.every(f => f.mark && f.source === FORM_SOURCE), kind);
  }
  assert.equal(hasSpaceRules('廚房'), false);
  assert.deepEqual(spaceFindings('廚房', space('廚房', 3.4, 2.4)), []);
});

test('the door-line marks start at the door on the right wall', () => {
  const foot = bedFootDoor(bedroom(4, 3.7, {positions:{bed:{x:-1, z:1}}}));
  assert.equal(foot.mark.from.x, 2);
  assert.equal(foot.mark.z, doorLine(3.7), 'pin sits where the door line hits the bed');
});

test('沙發正對門: flagged in the default 4 × 3.7 m living room; the suggested slide clears it', () => {
  assert.equal(sofaFacingDoor(space('客廳', 5.6, 4.7)).status, '沒問題');
  const finding = sofaFacingDoor(space('客廳', 4, 3.7));
  assert.equal(finding.status, '要處理');
  assert.match(finding.advice, /沙發往後牆移 \d+ 公分/);
  const moved = space('客廳', 4, 3.7, {positions:{sofa:{x:finding.move.x, z:finding.move.z}}});
  assert.equal(sofaFacingDoor(moved).status, '沒問題');
  assert.ok(moved.layout.sofa.z - moved.layout.sofa.sz / 2 >= -3.7 / 2, 'the sofa stays inside the room');
});

test('沙發背後無靠: pulling the sofa off the wall flags it; the fix pushes it back', () => {
  assert.equal(sofaBacking(space('客廳', 5.6, 4.7)).status, '沒問題');
  const pulled = space('客廳', 5.6, 4.7, {positions:{sofa:{x:-1.6, z:0.28}}});
  const finding = sofaBacking(pulled);
  assert.equal(finding.status, '要處理');
  assert.match(finding.detail, /離牆 \d+ 公分/);
  const back = space('客廳', 5.6, 4.7, {positions:{sofa:finding.move}});
  assert.equal(sofaBacking(back).status, '沒問題');
});

test('座位背門: moving the desk onto the door line flags it; the suggested slide clears it', () => {
  assert.equal(seatBackToDoor(space('書房', 3, 2.8)).status, '沒問題');
  const geometry = space('書房', 3, 2.8, {positions:{desk:{x:-1.16, z:0.6}}});
  const finding = seatBackToDoor(geometry);
  assert.equal(finding.status, '要處理');
  assert.equal(finding.move.key, 'desk');
  assert.ok(0.6 - finding.move.z < 0.3, 'only the seat has to clear the line, not the whole 1.5 m desk');
  assert.equal(seatBackToDoor(space('書房', 3, 2.8, {positions:{desk:finding.move}})).status, '沒問題');
});

test('a suggested move is withheld when the slid bed or desk would land on other furniture', () => {
  // Found in review: the editor allows this bed position, but sliding back hits the armchair.
  const bed = bedFootDoor(bedroom(4, 3.68, {positions:{bed:{x:-0.15, z:0.44}}}));
  assert.equal(bed.status, '要處理');
  assert.equal(bed.move, null);
  assert.match(bed.advice, /屏風/);
  // Same for the study: sliding the desk back would hit the reading chair.
  const desk = seatBackToDoor(space('書房', 4, 3.25, {positions:{desk:{x:0.5, z:0.75}}}));
  assert.equal(desk.status, '要處理');
  assert.equal(desk.move, null);
});

test('座位背門 is skipped when the desk faces the window and the door is to the side', () => {
  assert.equal(seatBackToDoor(space('書房', 3, 2, {deskByWindow:true, windowType:'全窗'})), null);
});

test('a passing door rule draws no dashed line to the piece', () => {
  assert.equal(sofaFacingDoor(space('客廳', 5.6, 4.7)).mark.from, undefined);
  assert.equal(bedFootDoor(bedroom(4, 3.7)).mark.from, undefined);
  assert.ok(sofaFacingDoor(space('客廳', 4, 3.7)).mark.from);
});

test('理氣項目：沒填朝向和年份時待補資料，填了只標待覆核', () => {
  assert.deepEqual(orientationFindings(null, null).map(f => [f.id, f.status]), [['door', '待補資料'], ['stars', '待補資料']]);
  const [door, stars] = orientationFindings(180, null);
  assert.equal(door.status, '待覆核');
  assert.match(door.detail, /坐子向午.*坎宅，屬東四宅/);
  assert.equal(stars.status, '待補資料');
  const [, chart] = orientationFindings(180, 2018);
  assert.equal(chart.status, '待覆核');
  assert.match(chart.detail, /^8運（2004–2023），坐子向午，雙星到向。當令向星（傳統上管財）飛到南/);
  assert.equal(chart.chart.period, 8);
});

test('理氣項目：空亡寫在大門方位，兼向寫在飛星', () => {
  const [door, stars] = orientationFindings(187, 2025);
  assert.match(door.detail, /小空亡/);
  assert.doesNotMatch(door.detail, /兼向/);
  assert.match(stars.detail, /兼向/);
  assert.doesNotMatch(stars.detail, /空亡/);
  assert.deepEqual(orientationFindings(183, 2025).map(f => /兼向|空亡/.test(f.detail)), [false, false]);
});
