// wholeHomePlan: without an overlay the output stays byte for byte what it was before the overlay existed
// (the baselines in fixtures/home-plan-svg were written from that version).
//   node --test prototype/fast-route/test/home-plan-svg.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planBounds, wholeHomePlan } from '../lib/home-plan-svg.js';
import { planGridPrerequisites } from '../lib/fengshui/plan-grid.js';
import { planOverlay, OVERLAY_FONT } from '../lib/fengshui/plan-overlay.js';
import { PLAN_FONT } from '../lib/plan-font.js';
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

test('有 overlay：手機上房名不因擴框縮小（≥ 方位字字級、≥ 11px）、pin 畫面大小不變，房名帶底色描邊，房名與 pin 用方位字的無襯線字；viewBox 包含全部 points，overlay 畫在牆底下', () => {
  const [home, selected, notes] = CASES['preset-2r1l-25']();
  const before = baseline('preset-2r1l-25'), [, , beforeWidth] = viewBoxOf(before);
  assert.equal(fontSizes(before).length, home.rooms.length);
  assert.equal(pinRadii(before).length, notes.length);
  const floor = room => room.id === selected ? '#d9dfcf' : room.type === '走道' ? '#eee9df' : '#f8f3e8';
  for (const facing of [180, 37]) {
    const {grid} = planGridPrerequisites({homeModel:home, facing});
    const overlay = planOverlay(grid, home), svg = wholeHomePlan({...home, overlay}, selected, notes);
    const [vx, vz, vw, vd] = viewBoxOf(svg);
    // 390 寬時整張圖約 318px 寬：房名的畫面字高 = 字級 × 318 / viewBox 寬。
    for (const size of fontSizes(svg).map(Number)) {
      assert.ok(size >= overlay.font, `${facing} room name ${size} < direction ${overlay.font}`);
      assert.ok(size * 318 / vw >= 11 - 1e-9, `${facing} room name ${size * 318 / vw}px`);
    }
    pinRadii(svg).forEach((r, i) => assert.ok(Math.abs(r / vw - pinRadii(before)[i] / beforeWidth) < 1e-12, `${facing} pin ${i}`));
    const halos = [...svg.matchAll(/<text x="[^"]*" y="[^"]*" font-size="([^"]+)" [^>]*fill="#302b24" stroke="([^"]+)" stroke-width="([^"]+)" stroke-linejoin="round" paint-order="stroke">([^<]+)</g)];
    assert.deepEqual(halos.map(m => m[4]), home.rooms.map(room => room.name), `${facing} every room name has a halo`);
    halos.forEach((m, i) => { assert.equal(m[2], floor(home.rooms[i]), `${facing} halo colour ${m[4]}`); assert.equal(Number(m[3]), Number(m[1]) / 4); });
    for (const [x, z] of overlay.points) assert.ok(x >= vx && x <= vx + vw && z >= vz && z <= vz + vd, `${facing} ${x},${z}`);
    // 邊界留白照舊：房間、牆與 overlay 的點一起算。
    const points = [...home.rooms.flatMap(room => room.polygon), ...home.walls.flatMap(wall => [wall.a, wall.b]), ...overlay.points];
    assert.deepEqual(viewBoxOf(svg), planBounds(points, .55));
    assert.notDeepEqual(viewBoxOf(svg), viewBoxOf(before));
    const group = '<g pointer-events="none">', at = svg.indexOf('data-feng-overlay');
    assert.ok(svg.indexOf(group) > 0 && at > svg.indexOf(group) && at < svg.indexOf('data-wall='), `${facing} under the walls, no pointer events`);
    // 房名與 pin 數字沒有自己的 font-family，跟著根 <svg> 的 PLAN_FONT；方位字的 <g> 自帶同一套字（OVERLAY_FONT 就是 PLAN_FONT），
    // 所以三者同一套無襯線字（AESTHETIC-BAR：2D 標示用無襯線）。整張圖只有這兩處設字型。
    assert.ok(svg.startsWith(`<svg xmlns="http://www.w3.org/2000/svg" class="whole-home-plan" viewBox="${vx} ${vz} ${vw} ${vd}" font-family="${PLAN_FONT}"`), `${facing} root font`);
    assert.equal(svg.split('font-family=').length - 1, 2, `${facing} only the root and the overlay set a font`);
    assert.equal(OVERLAY_FONT, PLAN_FONT);
    assert.ok(svg.includes(`data-feng-overlay="" font-family="${PLAN_FONT}"`));
    const labelsAndPins = svg.slice(svg.indexOf(group));
    assert.ok(home.rooms.every(room => labelsAndPins.includes(`>${room.name}</text>`)) && notes.every(({n}) => labelsAndPins.includes(`>${n}</text>`)));
    // 房間與牆和基準逐字相同；只有 viewBox、房名與 pin 的大小、房名描邊與字型跟著 overlay 變。
    const shapes = text => [...text.matchAll(/<polygon [^>]*\/>|<g data-wall=.*?<\/g>/g)].map(([part]) => part);
    assert.equal(shapes(before).length, home.rooms.length + home.walls.length);
    assert.deepEqual(shapes(svg), shapes(before));
  }
});
