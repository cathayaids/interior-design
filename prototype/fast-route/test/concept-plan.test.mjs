// #174: the 我聽懂的 concept plan, checked by what a person sees in it: the rooms they said, the entrance, windows, a
// 坪 estimate per room, and the work area only when they asked for one. Fixed briefs, no network.
import assert from 'node:assert/strict';
import test from 'node:test';
import { conceptPlanNote, conceptPlanRooms, conceptPlanSvg, planTemplate, wantsWorkspace } from '../lib/concept-plan.js';

const rooms = (...names) => names.map(name => ({name}));
const TWO_ROOM = rooms('主臥', '次臥', '客廳', '廚房', '衛浴');
const STUDIO = rooms('套房', '衛浴');
const THREE_ROOM = rooms('主臥', '次臥', '書房', '客廳', '餐廳', '廚房', '衛浴');

/** The words a person can read on the plan, in drawing order. */
const words = (svg, cls) => [...svg.matchAll(new RegExp(`<text class="${cls}[^"]*"[^>]*>([^<]*)</text>`, 'g'))].map(match => match[1]);
const count = (svg, cls) => (svg.match(new RegExp(`class="${cls}"`, 'g')) ?? []).length;

for (const [brief, list] of [['兩房一廳', TWO_ROOM], ['套房', STUDIO], ['三房兩廳', THREE_ROOM]]) {
  test(`${brief}: every room said is named on the plan, with an entrance, windows and a 坪 estimate`, () => {
    const svg = conceptPlanSvg(list);
    assert.match(svg, /^<svg class="concept-plan"/);
    const names = words(svg, 'cp-name').join('・').split('・');
    for (const room of list) assert.ok(names.includes(room.name), `${room.name} 在圖上`);
    assert.deepEqual(words(svg, 'cp-entry'), ['入口']);
    assert.equal(count(svg, 'cp-arrow'), 1, '入口有箭頭');
    assert.ok(count(svg, 'cp-window') >= 1, '有窗');
    const areas = words(svg, 'cp-area');
    assert.equal(areas.length, words(svg, 'cp-name').length - words(svg, 'cp-name cp-unheard').length, '說過的每間都有大小');
    for (const area of areas) assert.match(area, /^(約 )?\d+(\.5)? 坪$/);
    assert.ok(areas.some(area => area.startsWith('約 ')), '大小標明是估算');
    assert.match(svg, /aria-label="示意平面圖。尺寸為估算。"/);
  });
}

test('the work area (desk, chair, 工作區) shows only when the owner asked for one', () => {
  const without = conceptPlanSvg(TWO_ROOM);
  assert.doesNotMatch(without, /工作區|cp-desk|cp-zone/);
  for (const list of [TWO_ROOM, STUDIO, THREE_ROOM]) {
    const svg = conceptPlanSvg(list, {work:true});
    assert.deepEqual(words(svg, 'cp-work'), ['工作區']);
    const desk = svg.match(/<g class="cp-desk">(.*?)<\/g>/)?.[1] ?? '';
    assert.equal((desk.match(/<rect /g) ?? []).length, 4, '椅面、椅背、桌面、筆電');
    assert.equal(count(svg, 'cp-zone'), 1);
    assert.match(svg, /aria-label="示意平面圖，含工作區。尺寸為估算。"/);
  }
});

test('a size the owner gave (both sides) shows as said; one side alone stays an estimate', () => {
  const list = [{name:'主臥', w:4}, {name:'次臥'}, {name:'書房', w:4, d:3}, {name:'客廳'}, {name:'廚房'}];
  const svg = conceptPlanSvg(list);
  assert.ok(words(svg, 'cp-area').includes('4 × 3 公尺'));
  const said = conceptPlanRooms(list);
  assert.deepEqual(said.map(room => room.name), ['主臥', '次臥', '書房', '客廳', '廚房']);
  assert.equal(said[2].size, '4 × 3 公尺');
  assert.match(said[0].size, /^約 \d+(\.5)? 坪$/);
});

test('the room list for screen readers keeps the brief order and says when rooms share a space or wait', () => {
  // 1r1l has no separate kitchen: the kitchen is drawn with the living room.
  const shared = conceptPlanRooms(rooms('客廳', '主臥', '廚房'));
  assert.deepEqual(shared.map(room => room.name), ['客廳', '主臥', '廚房']);
  assert.match(shared[2].size, /^客廳・廚房 (約 )?\d+(\.5)? 坪$/);
  // A room the layout has no place for waits for the draft, and the note under the plan names it.
  const extra = rooms('主臥', '客廳', '廚房', '衛浴', '儲藏室');
  assert.equal(conceptPlanRooms(extra).at(-1).size, '初稿再排');
  assert.match(conceptPlanNote(extra), /另有儲藏室，初稿再排。/);
  assert.equal(conceptPlanNote(TWO_ROOM), '尺寸依常見格局估算，看到初稿後可以改。');
});

test('the 坪 the owner gave grows the plan', () => {
  const ping = svg => words(svg, 'cp-area').map(text => Number(text.match(/[\d.]+/)[0])).reduce((sum, value) => sum + value, 0);
  assert.ok(ping(conceptPlanSvg(TWO_ROOM, {areaPing:40})) > ping(conceptPlanSvg(TWO_ROOM, {areaPing:20})));
});

test('one room is drawn on its own, with a door, a window and its 坪', () => {
  const svg = conceptPlanSvg(rooms('主臥'), {areaPing:5});
  assert.deepEqual(words(svg, 'cp-name'), ['主臥']);
  assert.match(words(svg, 'cp-area')[0], /^(約 )?5 坪$/);
  assert.deepEqual(words(svg, 'cp-entry'), ['入口']);
  assert.equal(count(svg, 'cp-window'), 1);
});

test('a room the owner did not mention is muted and shows no size', () => {
  const svg = conceptPlanSvg(rooms('主臥', '次臥'));
  const unheard = words(svg, 'cp-name cp-unheard');
  assert.ok(unheard.includes('客廳'), '版型裡的客廳淡淡標出');
  assert.equal(words(svg, 'cp-area').length, 2, '只有說過的兩間有大小');
});

test('a small bathroom keeps its door inside the wall and gets no desk', () => {
  for (const areaPing of [undefined, 1.5]) {
    const svg = conceptPlanSvg(rooms('衛浴'), {areaPing, work:true});
    const width = Number(svg.match(/<rect class="cp-floor[^"]*" x="0" y="0" width="([\d.]+)"/)[1]);
    for (const [, x] of svg.matchAll(/<line class="cp-leaf" x1="([\d.-]+)"/g)) assert.ok(Number(x) <= width, `門在牆內 (${x} ≤ ${width})`);
    assert.doesNotMatch(svg, /工作區|cp-desk/);
  }
});

test('odd names: no name falls back to the kind, repeated names are not doubled', () => {
  assert.equal(conceptPlanRooms([{kind:'臥室'}])[0].name, '臥室');
  assert.match(conceptPlanSvg([{}]), />空間</);
  assert.doesNotMatch(conceptPlanSvg(rooms('客廳', '主臥', '客廳')), /客廳・客廳/);
});

test('the layout follows the rooms heard', () => {
  assert.equal(planTemplate(STUDIO), 'studio');
  assert.equal(planTemplate(rooms('主臥', '客廳', '廚房')), '1r1l');
  assert.equal(planTemplate(TWO_ROOM), '2r1l');
  assert.equal(planTemplate(rooms('主臥', '次臥', '客廳', '餐廳')), '2r2l');
  assert.equal(planTemplate(THREE_ROOM), '3r2l');
  assert.equal(planTemplate(rooms('主臥')), null);
});

test('asking to work from home is heard in plain words', () => {
  assert.ok(wantsWorkspace(['我想設計兩房一廳的房子，要有在家工作的位置']));
  assert.ok(wantsWorkspace(['', '需要一張書桌']));
  assert.ok(wantsWorkspace([null, 'WFH']));
  assert.ok(!wantsWorkspace(['三房兩廳，其中一間當書房']));
  assert.ok(!wantsWorkspace([]));
});

test('no rooms, no plan', () => {
  assert.equal(conceptPlanSvg([]), '');
  assert.equal(conceptPlanSvg(undefined), '');
  assert.deepEqual(conceptPlanRooms([]), []);
});
