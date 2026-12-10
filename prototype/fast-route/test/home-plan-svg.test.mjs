// wholeHomePlan: without an overlay the output stays byte for byte what it was before the overlay argument existed
// (the baselines in fixtures/home-plan-svg were written from that version).
//   node --test prototype/fast-route/test/home-plan-svg.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planBounds, wholeHomePlan } from '../lib/home-plan-svg.js';
import { planGridPrerequisites } from '../lib/fengshui/plan-grid.js';
import { planOverlay } from '../lib/fengshui/plan-overlay.js';
import { CASES } from './fixtures/home-plan-svg/cases.mjs';

const baseline = name => readFileSync(new URL(`./fixtures/home-plan-svg/${name}.svg`, import.meta.url), 'utf8');

test('不傳 overlay：輸出與改動前的基準逐字相同', () => {
  for (const [name, make] of Object.entries(CASES)) {
    const [home, selected, notes] = make();
    assert.equal(wholeHomePlan(home, selected, notes), baseline(name), name);
    assert.equal(wholeHomePlan({...home, overlay:undefined}, selected, notes), baseline(name), name + '（明確傳 undefined）');
  }
});

const viewBoxOf = svg => svg.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
const fontSizes = svg => [...svg.matchAll(/<text x="[^"]*" y="[^"]*" font-size="([^"]+)"/g)].map(([, size]) => size);
const pinRadii = svg => [...svg.matchAll(/class="home-plan-review-pin"><circle [^>]* r="([^"]+)"/g)].map(([, r]) => r);

test('有 overlay：房名字級與 pin 半徑和基準相同（不因擴框縮小），viewBox 包含全部 points，overlay 畫在牆底下', () => {
  const [home, selected, notes] = CASES['preset-2r1l-25']();
  const before = baseline('preset-2r1l-25');
  assert.equal(fontSizes(before).length, home.rooms.length);
  assert.equal(pinRadii(before).length, notes.length);
  for (const facing of [180, 37]) {
    const {grid} = planGridPrerequisites({homeModel:home, facing});
    const overlay = planOverlay(grid, home), svg = wholeHomePlan({...home, overlay}, selected, notes);
    assert.deepEqual(fontSizes(svg), fontSizes(before), `${facing} room names`);
    assert.deepEqual(pinRadii(svg), pinRadii(before), `${facing} pins`);
    const [vx, vz, vw, vd] = viewBoxOf(svg);
    for (const [x, z] of overlay.points) assert.ok(x >= vx && x <= vx + vw && z >= vz && z <= vz + vd, `${facing} ${x},${z}`);
    // 邊界留白照舊：房間、牆與 overlay 的點一起算。
    const points = [...home.rooms.flatMap(room => room.polygon), ...home.walls.flatMap(wall => [wall.a, wall.b]), ...overlay.points];
    assert.deepEqual(viewBoxOf(svg), planBounds(points, .55));
    assert.notDeepEqual(viewBoxOf(svg), viewBoxOf(before));
    const at = svg.indexOf('data-feng-overlay');
    assert.ok(at > svg.indexOf('<g pointer-events="none">') && at < svg.indexOf('data-wall='), `${facing} under the walls, no pointer events`);
    // 拿掉 overlay 之後其餘部分與基準只差在 viewBox。
    assert.equal(svg.replace(overlay.markup, '').replace(/viewBox="[^"]+"/, ''), before.replace(/viewBox="[^"]+"/, ''));
  }
});
