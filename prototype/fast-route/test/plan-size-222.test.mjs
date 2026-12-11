// #222: the size printed on a plan, the master bath, and guessed sizes spread so the quote follows the confirmed total.
// All plans here are synthetic.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAN_PROMPT, PLAN_SCHEMA, planResponseFromAnalysis, printedPing, roomsFromPlan } from '../lib/plan.js';
import { fitPlanSizes, PING } from '../lib/quick-plan.js';

const room = (name, length_m, width_m, size_source = 'guessed') => ({ name, length_m, width_m, size_source });
const box = (room_number, x0, z0, x1, z1) => ({ room_number, polygon: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]] });

test('the total printed on the plan is read in 坪, and a missing or odd total gives nothing', () => {
  assert.ok(PLAN_SCHEMA.required.includes('total_area'));
  assert.match(PLAN_PROMPT, /total_area/);
  assert.equal(printedPing({ total_area: { value: 48, unit: '坪' } }), 48);
  assert.equal(printedPing({ total_area: { value: 158.7, unit: 'm2' } }), 48);
  for (const total_area of [null, undefined, { value: 0.5, unit: '坪' }, { value: 48, unit: 'ft2' }, { value: 'x', unit: '坪' }]) {
    assert.equal(printedPing({ total_area }), null);
  }
  const plan = planResponseFromAnalysis({ is_floor_plan: true, total_area: { value: 48, unit: '坪' }, rooms: [room('客廳', 5, 4)], geometry: null });
  assert.equal(plan.printedPing, 48);
  assert.equal('printedPing' in planResponseFromAnalysis({ is_floor_plan: true, total_area: null, rooms: [room('客廳', 5, 4)], geometry: null }), false);
});

test('with two baths, the one in or against the master bedroom is 主衛 and the other 客衛', () => {
  const rooms = [room('客廳', 6, 4), room('主臥', 4, 3.6), room('次臥', 3.4, 3), room('衛浴', 2.2, 1.6), room('衛浴', 2.2, 1.6)];
  const geometry = { rooms: [box(1, 0, 0, 500, 400), box(2, 500, 0, 900, 360), box(3, 0, 400, 340, 700),
    box(4, 340, 400, 560, 560), box(5, 900, 0, 1000, 220)] };
  assert.deepEqual(roomsFromPlan({ is_floor_plan: true, rooms, geometry }).map(r => r.name), ['客廳', '主臥', '次臥', '客衛', '主衛']);
  // inside the master bedroom wins over a bath that merely touches a corner of it
  const inside = { rooms: [...geometry.rooms.slice(0, 3), box(4, 500, 360, 700, 520), box(5, 760, 200, 900, 360)] };
  assert.deepEqual(roomsFromPlan({ is_floor_plan: true, rooms, geometry: inside }).map(r => r.name).slice(3), ['客衛', '主衛']);
  // names the plan already gives are kept; without a drawing nothing is renamed
  const named = [...rooms.slice(0, 3), room('主衛', 2, 1.6), room('客衛', 2, 1.6)];
  assert.deepEqual(roomsFromPlan({ is_floor_plan: true, rooms: named, geometry }).map(r => r.name).slice(3), ['主衛', '客衛']);
  assert.deepEqual(roomsFromPlan({ is_floor_plan: true, rooms, geometry: null }).map(r => r.name).slice(3), ['衛浴', '衛浴 2']);
  // 主浴 or 主臥衛浴 already names it; a bath named after the master bedroom is not the bedroom
  for (const master of ['主浴', '主臥衛浴']) {
    const own = [...rooms.slice(0, 3), room('衛浴', 2, 1.6), room(master, 2, 1.6)];
    assert.deepEqual(roomsFromPlan({ is_floor_plan: true, rooms: own, geometry }).map(r => r.name).slice(3), ['衛浴', master]);
  }
  // no master bedroom, or broken outlines: nothing is renamed
  const noMaster = [room('客廳', 6, 4), room('臥室', 4, 3.6), ...rooms.slice(2)];
  assert.deepEqual(roomsFromPlan({ is_floor_plan: true, rooms: noMaster, geometry }).map(r => r.name).slice(3), ['衛浴', '衛浴 2']);
  const broken = { rooms: [geometry.rooms[0], { room_number: 2, polygon: [[0, 0]] }, ...geometry.rooms.slice(2)] };
  assert.deepEqual(roomsFromPlan({ is_floor_plan: true, rooms, geometry: broken }).map(r => r.name).slice(3), ['衛浴', '衛浴 2']);
});

test('guessed rooms are sized to the confirmed total; read and typed sizes stay', () => {
  const spaces = [
    { name: '客廳', kind: '客廳', w: '5', d: '4' },
    { name: '主臥', kind: '臥室', w: '3', d: '3', unsure: true },
    { name: '次臥', kind: '臥室', w: '3', d: '3', unsure: true },
    { name: '書房', kind: '書房', w: '3.3', d: '3', unsure: true, manualDimensions: { size: true } },
    { name: '衛浴', kind: '衛浴', w: '2', d: '2', unsure: true },
  ];
  const fitted = fitPlanSizes(spaces, 30);
  assert.equal(fitted[0], spaces[0]);
  assert.equal(fitted[3], spaces[3]);
  const total = fitted.reduce((sum, space) => sum + space.w * space.d, 0) / PING;
  assert.ok(Math.abs(total - 30) < 0.6, `rooms come to ${total} 坪`);
  assert.ok(fitted[1].w * fitted[1].d > fitted[2].w * fitted[2].d, 'the master bedroom is larger');
  assert.ok(fitted.every(space => Number(space.w) >= Number(space.d)));
  // a second read that guessed differently gives the same sizes once the same total is confirmed
  const again = fitPlanSizes(spaces.map(space => space.unsure && !space.manualDimensions ? { ...space, w: '4.4', d: '2.1' } : space), 30);
  assert.deepEqual(again, fitted);
  // nothing guessed, or no total: unchanged
  assert.equal(fitPlanSizes(spaces, 0), spaces);
  assert.equal(fitPlanSizes([spaces[0]], 30)[0], spaces[0]);
});
