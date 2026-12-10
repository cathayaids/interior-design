// #183 spike: the whole-home 3D drops any piece fitToShape flags, so a living room lost its sofa and a bath its
// shower when the template put them in a door's swing. The layout now refits both in shaped rooms.
//   node --test prototype/fast-route/test/layout-refit.test.mjs
import './three-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAYOUTS, layoutAnalysis } from '../lib/entry-presets.js';
import { planResponseFromAnalysis } from '../lib/plan.js';
import { roomGeometry, fitToShape } from '../lib/home-model.js';
import { roomLayout } from '../lib/layout.js';

const misfits = [];
const placed = {sofa:0, shower:0};
for (const layout of LAYOUTS) for (const ping of layout.pings) {
  const { homeModel: home } = planResponseFromAnalysis(layoutAnalysis(layout.id, ping));
  for (const room of home.rooms.filter(room => room.type === '客廳' || room.type === '衛浴')) {
    const geometry = roomGeometry(home, room.id), result = roomLayout(geometry);
    if (result.layout.sofa) placed.sofa++;
    if (result.layout.fixtures?.some(f => f.t === 'shower')) placed.shower++;
    for (const issue of fitToShape(geometry, result)) misfits.push(`${layout.name}/${ping}/${room.name}:${issue.key}`);
  }
}

test('每個範例戶型的客廳都放得下沙發（不再擋門而被整戶 3D 拿掉）', () => {
  assert.ok(placed.sofa >= 20);   // 5 layouts with a living room × 4 sizes
  assert.deepEqual(misfits.filter(m => m.endsWith(':sofa') || m.endsWith(':table')), []);
});

test('衛浴的淋浴間避開門的開關範圍：只剩 8 坪套房的小浴室真的放不下', () => {
  assert.ok(placed.shower >= 20);
  assert.deepEqual(misfits.filter(m => m.endsWith(':shower')), ['套房/8/衛浴:shower']);
});

test('沙發換到對面牆時轉向朝房間，茶几跟著', () => {
  const layout = LAYOUTS.find(l => l.name === '2房1廳');
  const { homeModel: home } = planResponseFromAnalysis(layoutAnalysis(layout.id, 20));
  const room = home.rooms.find(r => r.type === '客廳'), geometry = roomGeometry(home, room.id);
  const { layout: living } = roomLayout(geometry);
  assert.ok(living.sofa.x > 0 && Math.abs(living.sofa.turn - Math.PI) < 1e-9);
  assert.ok(living.table.x > 0 && living.table.x < living.sofa.x);
});
