// #174: the 我聽懂的 concept plan, checked by what a person sees in it: the rooms they said, the entrance, windows, a
// 坪 estimate per room, and the work area only when they asked for one. Fixed briefs, no network.
import assert from 'node:assert/strict';
import test from 'node:test';
import { DESK_PLAN_PX, PHONE_PLAN_PX, conceptPlanNote, conceptPlanRooms, conceptPlanSvg, planTemplate, wantsWorkspace } from '../lib/concept-plan.js';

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

// ---- #186: labels a person can read on a phone, and never on a door swing -----------------------------------------
const FOUR_ROOM = rooms('主臥', '次臥 1', '次臥 2', '次臥 3', '客廳', '餐廳', '廚房');            // 「四房兩廳」
const THREE_LIVING = rooms('主臥', '次臥 1', '次臥 2', '客廳', '餐廳', '廚房');                   // 「三房兩廳」
const THREE_AND_STUDY = rooms('主臥', '次臥 1', '次臥 2', '客廳', '餐廳', '廚房', '書房', '衛浴'); // 「三房兩廳，其中一間當書房」
const LAYOUTS = [['套房', STUDIO], ['兩房一廳', TWO_ROOM], ['三房兩廳', THREE_LIVING], ['三房兩廳（書房、衛浴）', THREE_ROOM],
  ['四房兩廳', FOUR_ROOM], ['三房兩廳＋書房', THREE_AND_STUDY]];
const num = (tag, name) => Number(tag.match(new RegExp(`\\b${name}="([^"]*)"`))[1]);
const viewBox = svg => svg.match(/viewBox="([^"]*)"/)[1].split(' ').map(Number);
/** Every text with its font size and its box on the plan (a generous estimate: CJK 1 em, other characters .62 em). */
const textBoxes = svg => [...svg.matchAll(/<text class="([^"]*)"([^>]*)>([^<]*)<\/text>/g)].map(([, cls, attrs, text]) => {
  const size = num(attrs, 'font-size'), x = num(attrs, 'x'), y = num(attrs, 'y');
  const wide = [...text].reduce((sum, char) => sum + (/[　-鿿＀-￯]/.test(char) ? 1 : char === ' ' ? .35 : .62), 0) * size;
  const anchor = attrs.match(/text-anchor="([^"]*)"/)?.[1] ?? 'start', central = /dominant-baseline="central"/.test(attrs);
  const left = anchor === 'middle' ? x - wide / 2 : anchor === 'end' ? x - wide : x;
  const top = central ? y - size * .6 : y - size;
  return {cls, text, size, x0:left, x1:left + wide, z0:top, z1:top + size * 1.2};
});
const roomLabels = svg => textBoxes(svg).filter(box => /^cp-(name|area)/.test(box.cls));
/** Each door's swing: hinge and radius (its leaf is drawn from the hinge). */
const swings = svg => [...svg.matchAll(/<line class="cp-leaf"([^>]*)\/>/g)].map(([, attrs]) => {
  const hinge = [num(attrs, 'x1'), num(attrs, 'y1')];
  return {hinge, radius:Math.hypot(num(attrs, 'x2') - hinge[0], num(attrs, 'y2') - hinge[1])};
});
/** A label box touches a swing when it reaches into the quarter circle the door sweeps (or its leaf). */
const touchesSwing = (box, {hinge, radius}, svg) => {
  const nearest = [Math.min(Math.max(hinge[0], box.x0), box.x1), Math.min(Math.max(hinge[1], box.z0), box.z1)];
  if (Math.hypot(nearest[0] - hinge[0], nearest[1] - hinge[1]) >= radius) return false;
  // Inside the circle: only the quarter on the door's side counts. The arc's two ends bound it.
  const arcs = [...svg.matchAll(/<path class="cp-swing" d="M([\d.-]+) ([\d.-]+)A[^ ]+ [^ ]+ 0 0 [01] ([\d.-]+) ([\d.-]+)"/g)]
    .map(match => match.slice(1).map(Number))
    .filter(([lx, lz, ox, oz]) => Math.abs(Math.hypot(lx - hinge[0], lz - hinge[1]) - radius) < .02 && Math.abs(Math.hypot(ox - hinge[0], oz - hinge[1]) - radius) < .02);
  return arcs.some(([lx, lz, ox, oz]) => {
    const quad = {x0:Math.min(hinge[0], lx, ox), x1:Math.max(hinge[0], lx, ox), z0:Math.min(hinge[1], lz, oz), z1:Math.max(hinge[1], lz, oz)};
    const part = {x0:Math.max(box.x0, quad.x0), x1:Math.min(box.x1, quad.x1), z0:Math.max(box.z0, quad.z0), z1:Math.min(box.z1, quad.z1)};
    if (part.x0 >= part.x1 || part.z0 >= part.z1) return false;
    const close = [Math.min(Math.max(hinge[0], part.x0), part.x1), Math.min(Math.max(hinge[1], part.z0), part.z1)];
    return Math.hypot(close[0] - hinge[0], close[1] - hinge[1]) < radius;
  });
};
const floorsOf = svg => [...svg.matchAll(/<rect class="cp-floor[^"]*"([^>]*)\/>/g)].map(([, attrs]) => {
  const x = num(attrs, 'x'), z = num(attrs, 'y');
  return {x0:x, z0:z, x1:x + num(attrs, 'width'), z1:z + num(attrs, 'height')};
});

for (const [brief, list] of LAYOUTS) {
  test(`#186 ${brief}: in the narrowest phone and desktop columns every text is ≥ 11 px; the screen-reader list keeps every size`, () => {
    for (const [phone, px] of [[false, DESK_PLAN_PX], [true, PHONE_PLAN_PX]]) {
      const drawing = conceptPlanSvg(list, {phone, work:true}), scale = px / viewBox(drawing)[2];
      for (const box of textBoxes(drawing)) assert.ok(box.size * scale >= 11, `${phone ? 'phone' : 'desktop'} ${box.text} ${(box.size * scale).toFixed(1)} px`);
    }
    const svg = conceptPlanSvg(list, {phone:true});
    const names = roomLabels(svg).filter(box => box.cls.startsWith('cp-name')).map(box => box.text).join('・').split('・');
    for (const room of list) assert.ok(names.includes(room.name), `${room.name} 在圖上`);
    const listed = conceptPlanRooms(list);
    assert.deepEqual(listed.map(room => room.name), list.map(room => room.name));
    for (const room of listed) assert.match(room.size, /坪|公尺|初稿再排/);
  });

  for (const phone of [false, true]) {
    test(`#186 ${brief}${phone ? '（手機）' : ''}: no room label touches a door swing, another label or a wall`, () => {
      for (const work of [false, true]) {
        const svg = conceptPlanSvg(list, {phone, work}), labels = roomLabels(svg), doors = swings(svg), floors = floorsOf(svg);
        assert.ok(doors.length > 0);
        for (const box of labels) {
          for (const door of doors) assert.ok(!touchesSwing(box, door, svg), `「${box.text}」 on the swing at ${door.hinge}`);
          assert.ok(floors.some(f => box.x0 >= f.x0 + .02 && box.x1 <= f.x1 - .02 && box.z0 >= f.z0 + .02 && box.z1 <= f.z1 - .02), `「${box.text}」 stays off the walls`);
        }
        for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) {
          const [p, q] = [labels[i], labels[j]];
          assert.ok(p.x1 <= q.x0 || q.x1 <= p.x0 || p.z1 <= q.z0 || q.z1 <= p.z0, `「${p.text}」 overlaps 「${q.text}」`);
        }
      }
    });
  }
}

test('#206 the scale bar digits hang clear of the bar (≥ 3 px) and of each other, ≥ 11 px, at every home size', () => {
  const homes = [...LAYOUTS.map(([brief, list]) => [brief, list, undefined]), ['兩房 55 坪', TWO_ROOM, 55], ['兩房 8 坪', TWO_ROOM, 8], ['套房 3 坪', STUDIO, 3]];
  for (const [brief, list, areaPing] of homes) for (const [phone, px] of [[false, DESK_PLAN_PX], [true, PHONE_PLAN_PX]]) for (const work of [false, true]) {
    const svg = conceptPlanSvg(list, {areaPing, phone, work}), scale = px / viewBox(svg)[2], at = `${brief}${phone ? '（手機）' : ''}${work ? '＋工作區' : ''}`;
    const bar = svg.match(/<g class="cp-scalebar">.*?<\/g>/)[0];
    const barBottom = Math.max(...[...bar.matchAll(/<rect([^>]*)\/>/g)].map(([, attrs]) => num(attrs, 'y') + num(attrs, 'height')));
    const digits = textBoxes(bar).sort((p, q) => p.x0 - q.x0);
    assert.equal(digits.length, 3, at);
    for (const digit of digits) {
      const gap = (digit.z0 + digit.size * .28 - barBottom) * scale;   // a digit's top is about .72 em above its baseline
      assert.ok(gap >= 3, `${at}「${digit.text}」 ${gap.toFixed(1)} px under the bar`);
      assert.ok(digit.size * scale >= 11, `${at}「${digit.text}」 ${(digit.size * scale).toFixed(2)} px`);
    }
    for (let i = 1; i < digits.length; i++) assert.ok((digits[i].x0 - digits[i - 1].x1) * scale >= 3, `${at}「${digits[i - 1].text}」 runs into 「${digits[i].text}」`);
  }
});

test('#186 a wide home stands upright on a phone; wide screens keep the plan as it was', () => {
  const [, , w, h] = viewBox(conceptPlanSvg(FOUR_ROOM));
  const [, , pw, ph] = viewBox(conceptPlanSvg(FOUR_ROOM, {phone:true}));
  assert.ok(w > h && ph > pw, `${w}×${h} → ${pw}×${ph}`);
  assert.match(conceptPlanSvg(FOUR_ROOM, {phone:true}), /^<svg class="concept-plan"/);
});
