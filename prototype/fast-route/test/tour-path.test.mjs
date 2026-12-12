import test from 'node:test';
import assert from 'node:assert/strict';
import { presetHome } from './fixtures/home-plan-svg/cases.mjs';
import { planTour, walkGrid, TOUR_PAUSE } from '../lib/tour-path.js';

const HOMES = [['studio', 12], ['2r1l', 25], ['3r2l', 35]];

// How far the eye sees along yaw before a wall (furniture is seen over).
const sightAlong = (grid, x, z, yaw) => {
  for (let s = 0.05; s < 6; s += 0.05) {
    const k = grid.cell([x + Math.sin(yaw) * s, z - Math.cos(yaw) * s]);
    if (k < 0 || grid.room[k] < 0 || grid.sight[k] < 0.03) return s;
  }
  return 6;
};
// Walk the tour every 20 ms and report what the eye did; `nearestView` is the least mean depth (up to 4 m) across the
// middle of the picture (±34°): a small one is a picture filled by a wall.
function follow(home, tour, obstacles = []) {
  const check = walkGrid(home, obstacles, 0.3);   // 30 cm from any wall face or piece of furniture
  let fastestTurn = 0, blocked = 0, nearestView = Infinity, previous = tour.at(0);
  for (let t = 0.02; t <= tour.duration; t += 0.02) {
    const eye = tour.at(t);
    fastestTurn = Math.max(fastestTurn, Math.abs(eye.yaw - previous.yaw) / 0.02);
    const k = check.cell([eye.x, eye.z]);
    if (k < 0 || !check.free(k)) blocked += 1;
    let view = 0;
    for (let o = -0.6; o <= 0.6001; o += 0.15) view += Math.min(4, sightAlong(check, eye.x, eye.z, eye.yaw + o)) / 9;
    nearestView = Math.min(nearestView, view);
    previous = eye;
  }
  return {fastestTurn, blocked, nearestView};
}

for (const [id, area] of HOMES) {
  test(`tour of ${id}: starts at the front door and visits every room`, () => {
    const home = presetHome(id, area);
    const tour = planTour(home);
    assert.equal(tour.ok, true);
    assert.ok(Math.hypot(tour.start[0] - tour.door[0], tour.start[1] - tour.door[1]) < 0.8, 'starts just inside the door');
    const rooms = home.rooms.filter(room => room.type !== '走道').map(room => room.id).sort();
    assert.deepEqual(tour.stops.map(stop => stop.roomId).sort(), rooms);
    assert.deepEqual(tour.skipped, []);
    const pauses = tour.timeline.filter(step => step.kind === 'pause');
    assert.equal(pauses.length, rooms.length);
    for (const pause of pauses) {
      assert.ok(Math.abs(pause.t1 - pause.t0 - TOUR_PAUSE) < 1e-9);
      assert.ok(pause.label, 'each pause shows the room name');
    }
  });

  test(`tour of ${id}: never goes through a wall and never turns sharply`, () => {
    const home = presetHome(id, area);
    const tour = planTour(home);
    const {fastestTurn, blocked, nearestView} = follow(home, tour);
    assert.equal(blocked, 0);
    // turning out of a room, or at the door, the view does not fill with the wall beside it
    assert.ok(nearestView >= 0.9, `the view came within ${nearestView.toFixed(2)} m of a wall`);
    assert.ok(fastestTurn <= 2.45, `view turned at ${fastestTurn.toFixed(2)} rad/s`);
    assert.ok(tour.duration >= 15 && tour.duration <= 40, `${tour.duration.toFixed(1)} s`);
  });
}

test('the tour walks round furniture in its way', () => {
  const home = presetHome('2r1l', 25);
  const plain = planTour(home);
  // a sofa-sized box right on the first walk
  const leg = plain.legs[0], mid = leg[Math.floor(leg.length / 2)];
  const sofa = {x0:mid[0] - 0.5, x1:mid[0] + 0.5, z0:mid[1] - 0.3, z1:mid[1] + 0.3};
  assert.ok(follow(home, plain, [sofa]).blocked > 0, 'the box is in the way of the plain tour');
  const tour = planTour(home, {obstacles:[sofa]});
  assert.equal(tour.ok, true);
  assert.equal(follow(home, tour, [sofa]).blocked, 0);
});

test('a home without a front door gets no tour', () => {
  const home = presetHome('studio', 12);
  const tour = planTour({...home, openings:(home.openings ?? []).filter(opening => opening.kind !== 'door')});
  assert.equal(tour.ok, false);
});

test('sight goes over a worktop but stops at a full-height cupboard', () => {
  const home = presetHome('2r1l', 25);
  const [x,z] = planTour(home).stops[0].at;
  const box = {x0:x-0.1, x1:x+0.1, z0:z-0.1, z1:z+0.1};
  const low = walkGrid(home, [{...box, height:0.9}]);
  const tall = walkGrid(home, [{...box, height:2}]);
  const k = low.cell([x,z]);
  assert.equal(low.free(k), false);
  assert.equal(tall.free(k), false);
  assert.ok(low.sight[k] > 0.3);
  assert.equal(tall.sight[k], 0);
});
