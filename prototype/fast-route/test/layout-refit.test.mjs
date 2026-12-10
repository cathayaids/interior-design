// #183 spike: the whole-home 3D drops any piece fitToShape flags, so a living room lost its sofa and a bath its
// shower when the template put them in a door's swing. The whole-home layout (size.dress) now refits both in shaped
// rooms and dresses rooms with a wardrobe, TV unit, bookshelf or fridge. The single-room editor keeps its template.
//   node --test prototype/fast-route/test/layout-refit.test.mjs
import './three-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAYOUTS, layoutAnalysis } from '../lib/entry-presets.js';
import { planResponseFromAnalysis } from '../lib/plan.js';
import { roomGeometry, fitToShape } from '../lib/home-model.js';
import { roomLayout, fromFrame } from '../lib/layout.js';
// scene.js needs three, which three-env.mjs resolves only for later (dynamic) imports
const { pieceItems } = await import('../lib/scene.js');

const homes = LAYOUTS.flatMap(layout => layout.pings.map(ping => ({
  name: `${layout.name}/${ping}`, home: planResponseFromAnalysis(layoutAnalysis(layout.id, ping)).homeModel })));
const rooms = homes.flatMap(({name, home}) => home.rooms.map(room => ({name: `${name}/${room.name}`, room, geometry: roomGeometry(home, room.id)})))
  .filter(item => item.geometry?.shape && !item.geometry.shape.legacy);

/** A piece's floor corners (frame metres) in home coordinates; `sx`/`sz` are its footprint as it stands. */
const cornersOf = (piece, frame) => [[-1, -1], [1, -1], [1, 1], [-1, 1]]
  .map(([a, b]) => fromFrame([piece.x + a * piece.sx / 2, piece.z + b * piece.sz / 2], frame));
const onWall = ([x, z], wall) => {
  const L = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]), ux = (wall.b[0] - wall.a[0]) / L, uz = (wall.b[1] - wall.a[1]) / L;
  return {t: (x - wall.a[0]) * ux + (z - wall.a[1]) * uz, n: Math.abs((x - wall.a[0]) * -uz + (z - wall.a[1]) * ux), L};
};

test('整戶 3D：每個範例戶型的客廳都放得下沙發（不再擋門而被拿掉）', () => {
  const living = rooms.filter(item => item.room.type === '客廳');
  assert.ok(living.length >= 20);   // 5 layouts with a living room × 4 sizes
  for (const {name, geometry} of living) {
    const result = roomLayout({...geometry, dress: true});
    assert.ok(result.layout.sofa, name + ' has a sofa');
    assert.deepEqual(fitToShape(geometry, result).filter(issue => ['sofa', 'table'].includes(issue.key)), [], name);
  }
});

test('整戶 3D：淋浴間避開門的開關範圍：只剩 8 坪套房的小浴室真的放不下', () => {
  const baths = rooms.filter(item => item.room.type === '衛浴');
  assert.ok(baths.length >= 20);
  const misfit = baths.filter(({geometry}) => fitToShape(geometry, roomLayout({...geometry, dress: true})).some(issue => issue.key === 'shower'));
  assert.deepEqual(misfit.map(item => item.name), ['套房/8/衛浴']);
});

test('整戶 3D：沙發換到對面牆時轉向朝房間，茶几跟著', () => {
  const {geometry} = rooms.find(item => item.name === '2房1廳/20/客廳');
  const {layout: living} = roomLayout({...geometry, dress: true});
  assert.ok(living.sofa.x > 0 && Math.abs(living.sofa.turn - Math.PI) < 1e-9);
  assert.ok(living.table.x > 0 && living.table.x < living.sofa.x);
});

test('單間編輯器維持原本的擺法：沙發不搬牆、淋浴間在右後角、不加衣櫃電視書櫃、畫掛在左牆', () => {
  let living = 0, baths = 0;
  for (const {name, room, geometry} of rooms) {
    const result = roomLayout(geometry), {layout} = result, {w, d} = result.room;
    assert.ok(!(layout.fixtures ?? []).some(f => ['wardrobe', 'tvunit', 'bookshelf'].includes(f.t)), name + ': no dressing pieces');
    if (room.type === '客廳' && layout.sofa) {
      living++;
      assert.ok(!layout.sofa.turn && layout.sofa.x < 0, name + ': the sofa stays on the left wall, facing the room');
      const art = pieceItems(result).art;
      assert.ok(art && art.x < 0 && !art.turn, name + ': the art hangs on the left wall above the sofa');
    }
    const shower = (layout.fixtures ?? []).find(f => f.t === 'shower');
    if (shower) {
      baths++;
      assert.equal(shower.ry, undefined, name + ': the tray is not turned');
      assert.ok(Math.abs(shower.x + shower.sx / 2 + 0.02 - w / 2) < 1e-9 && Math.abs(shower.z - shower.sz / 2 - 0.02 + d / 2) < 1e-9,
        name + ': the shower is in the back-right corner');
    }
  }
  assert.ok(living >= 20 && baths >= 20);
});

test('整戶 3D：電視櫃不擋窗、淋浴盤靠牆、搬動或新加的家具都不站在門的開關範圍', () => {
  const placed = ['sofa', 'table', 'bed', 'lamp', 'shower', 'tvunit', 'wardrobe', 'bookshelf', 'fridge'];
  let tvs = 0, showers = 0;
  for (const {name, geometry} of rooms) {
    const result = roomLayout({...geometry, dress: true}), {shape} = geometry, {w, d} = result.room;
    const issues = fitToShape(geometry, result).filter(issue => issue.reason === 'door' && placed.includes(issue.key));
    assert.deepEqual(issues.map(issue => issue.key), name === '套房/8/衛浴' ? ['shower'] : [], name + ': nothing placed in a door path');
    for (const piece of result.layout.fixtures ?? []) {
      if (piece.t === 'tvunit') {
        tvs++;
        // no corner of the unit is within 60 cm of a wall, inside a window's span on that wall
        const windows = shape.openings.filter(o => o.kind === 'window');
        for (const corner of cornersOf(piece, shape.frame)) for (const o of windows) {
          const wall = shape.walls.find(item => item.id === o.wall), {t, n} = onWall(corner, wall);
          assert.ok(!(n < wall.thickness / 2 + 0.6 && Math.abs(t - o.offset) < o.width / 2 - 0.02), name + ': the TV unit stands clear of the window');
        }
      }
      if (piece.t === 'shower' && name !== '套房/8/衛浴') {
        showers++;
        const [sx, sz] = [piece.sx, piece.sz], edges = [Math.abs(piece.x - sx / 2 + w / 2), Math.abs(piece.x + sx / 2 - w / 2),
          Math.abs(piece.z - sz / 2 + d / 2), Math.abs(piece.z + sz / 2 - d / 2)];
        assert.ok(edges.some(gap => gap < 0.05), name + ': the shower tray stands against a wall');
        assert.ok(!fitToShape(geometry, result).some(issue => issue.key === 'shower'), name + ': with a real wall behind it');
      }
    }
  }
  assert.ok(tvs >= 15 && showers >= 20, `checked ${tvs} TV units and ${showers} showers`);
});
