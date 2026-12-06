// 12/06 B1 選格局: every common layout at every 「大約幾坪」 choice reads like an uploaded plan, with a measured outline,
// the floor area picked, a door into every room and one entrance; every single room is its own size.
//   node --test prototype/fast-route/test/entry-presets.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { LAYOUTS, SINGLE_ROOMS, layoutAnalysis, singleRoomAnalysis, pingLabel } from '../lib/entry-presets.js';
import { planResponseFromAnalysis } from '../lib/plan.js';
import { checkHome } from '../lib/home-model.js';
import { planFacts, SAMPLE_PLAN_ANALYSIS } from '../lib/quick-plan.js';

const bedroomsOf = {studio:1, '1r1l':1, '2r1l':2, '2r2l':2, '3r2l':3, '4r+':4};

test('the six layouts are the ones on the board, in its order', () => {
  assert.deepEqual(LAYOUTS.map(layout => layout.name), ['套房', '1房1廳', '2房1廳', '2房2廳', '3房2廳', '4房以上']);
  assert.deepEqual(LAYOUTS[2].pings.map(ping => pingLabel(LAYOUTS[2].pings, ping)), ['20 坪', '25 坪', '30 坪', '35+']);
  assert.deepEqual(SINGLE_ROOMS.map(room => room.name), ['客廳', '臥室', '廚房', '衛浴', '書房', '陽台']);
  assert.deepEqual(SINGLE_ROOMS[3].pings.map(ping => pingLabel(SINGLE_ROOMS[3].pings, ping)), ['1.5 坪', '2 坪', '3+']);
});

for (const layout of LAYOUTS) {
  for (const ping of layout.pings) {
    test(`${layout.name}・${ping} 坪 reads as a measured plan`, () => {
      const rejected = [];
      const result = planResponseFromAnalysis(layoutAnalysis(layout.id, ping), reason => rejected.push(reason));
      assert.deepEqual(rejected, []);
      assert.ok(result.homeModel, 'has an outline');
      assert.deepEqual(result.rooms.map(room => room.name), layout.rooms.map(([name]) => name));
      assert.ok(result.rooms.every(room => !room.unsure), 'every size is as labelled');
      const facts = planFacts(result.homeModel, result.rooms.map(room => ({id:room.id, kind:/臥/.test(room.name) ? '臥室' : room.name, w:room.len, d:room.wid})));
      assert.equal(facts.bedrooms, bedroomsOf[layout.id]);
      assert.ok(Math.abs(facts.ping - ping) <= 0.5, `about ${ping} 坪, got ${facts.ping}`);
      assert.equal(facts.entrances, 1, 'one entrance');
      const {errors, warnings} = checkHome(result.homeModel);
      assert.deepEqual(errors, []);
      assert.deepEqual(warnings.filter(item => item.code === 'H6').map(item => item.message), [], 'every room has a door');
    });
  }
}

test('2房1廳 keeps the sample plan\'s rooms, so it looks like the board\'s plan', () => {
  assert.deepEqual(layoutAnalysis('2r1l', 25).rooms.map(room => room.name), SAMPLE_PLAN_ANALYSIS.rooms.map(room => room.name));
});

test('a choice that is not offered gives nothing', () => {
  assert.equal(layoutAnalysis('2r1l', 22), null);
  assert.equal(layoutAnalysis('5r', 25), null);
  assert.equal(singleRoomAnalysis('衛浴', 9), null);
});

for (const room of SINGLE_ROOMS) {
  test(`只做一間：${room.name} at each size is one room of about that size`, () => {
    for (const ping of room.pings) {
      const result = planResponseFromAnalysis(singleRoomAnalysis(room.name, ping));
      assert.equal(result.rooms.length, 1);
      assert.equal(result.rooms[0].name, room.name);
      assert.equal(result.homeModel, undefined, 'one room has no whole-floor outline');
      const area = Number(result.rooms[0].len) * Number(result.rooms[0].wid) / 3.305785;
      assert.equal(Math.round(area * 10) / 10, ping, `${ping} 坪 → ${area.toFixed(2)}`);
    }
  });
}

test('every door is a real door, and rooms open off the living or dining room wherever they touch it', () => {
  for (const layout of LAYOUTS) for (const ping of layout.pings) {
    const home = planResponseFromAnalysis(layoutAnalysis(layout.id, ping)).homeModel;
    const doors = home.openings.filter(opening => opening.kind === 'door');
    assert.ok(doors.every(door => door.width >= .7), `${layout.name} ${ping}: doors ${doors.map(door => door.width.toFixed(2))}`);
    const walls = new Map(home.walls.map(wall => [wall.id, wall]));
    const byId = new Map(home.rooms.map(room => [room.id, room]));
    const shared = new Set(home.rooms.filter(room => /客廳|餐廳/.test(room.name)).map(room => room.id));
    for (const room of home.rooms.filter(room => !shared.has(room.id))) {
      const touchesShared = home.walls.some(wall => [wall.left, wall.right].includes(room.id) && shared.has(wall.left === room.id ? wall.right : wall.left)
        && Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]) >= 1.2);
      if (!touchesShared) continue;
      const opensOnShared = doors.some(door => { const wall = walls.get(door.wall); return wall && [wall.left, wall.right].includes(room.id) && shared.has(wall.left === room.id ? wall.right : wall.left); });
      assert.ok(opensOnShared, `${layout.name} ${ping}: ${byId.get(room.id).name} opens off the living or dining room`);
    }
  }
});
