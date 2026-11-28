// A catalogue product turned to a free angle is drawn on the plans as it stands: its own width × depth about its
// centre, turned by the same angle as the 3D model. The editor's selection frame follows; labels stay level.
import assert from 'node:assert/strict';
import test from 'node:test';
import { curationRequest } from '../lib/curation.js';
import { catalogPlacement } from '../lib/furniture-catalog.js';
import { roomDims, roomReferencePlan, wireframeDrawingSet } from '../lib/drawings.js';
import { halfExtents, roomLayout } from '../lib/layout.js';

const size = { w: 5.6, d: 4.7, h: 2.8, space: '客廳', name: '客廳' };
const LOOK = { name: '測試' };
const chair = { id: 'mock-chair-05', category: 'armchair', name: '無扶手休閒椅', variant: '米白細織布', priceTwd: 3900,
  dimensionsMm: { width: 520, depth: 590, height: 740 } };
const sofa = { id: 'mock-sofa-05', category: 'sofa', name: '小沙發', variant: '布', priceTwd: 9000,
  dimensionsMm: { width: 1260, depth: 710, height: 780 } };
const request = curationRequest({ ...size, style: 'nordic', budgetTwd: Number.MAX_SAFE_INTEGER, wall: '自然搭配' });
const base = roomLayout(size).layout;
const withProduct = (product, slot, rotationDegrees, at = {}) => {
  const row = catalogPlacement(product, slot, { ...base[slot], ...at, rotationDegrees }, [], request);
  assert.ok(row, 'the product has a placement');
  return { ...size, edits: { curatedItems: [{ ...row, dimensionsMm: product.dimensionsMm, individual: true }] } };
};
const number = (markup, name) => Number(markup.match(new RegExp('\\b' + name + '="(-?[\\d.]+)"'))?.[1]);
/** The rectangle of the first <rect> in `markup`, with the rotation that applies to it: spans along the room's axes in metres. */
const spans = (markup, scale, wrapper = '') => {
  const rect = markup.match(/<rect[^>]*>/)[0];
  const degrees = Number((wrapper + rect).match(/rotate\((-?[\d.]+)/)?.[1] ?? 0);
  const w = number(rect, 'width') / scale, h = number(rect, 'height') / scale, a = degrees * Math.PI / 180;
  return { degrees, w, h, x: Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a)), z: Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a)) };
};
const near = (a, b) => Math.abs(a - b) < 0.002;

test('編輯平面：轉 285° 的試用單椅，選取框是商品自己的寬深轉同一個角度，文字保持水平', () => {
  const room = withProduct(chair, 'chair', 285);
  const svg = roomReferencePlan(room, LOOK, true, false, 'chair');
  const scale = number(svg, 'data-scale');
  const marker = svg.match(/<g class="move-piece selected" data-piece="chair"[\s\S]*?<\/g>/)[0];
  const frame = spans(marker, scale);
  assert.deepEqual([frame.w, frame.h].map(v => Math.round(v * 1000)), [520, 590], 'the frame is the product: 520 wide, 590 deep');
  assert.equal(frame.degrees, -285, 'turned like the 3D model (SVG turns the other way round)');
  assert.ok(near(frame.x, 0.704) && near(frame.z, 0.655), `spans ${frame.x.toFixed(3)} × ${frame.z.toFixed(3)} m along the room`);
  const [hx, hz] = halfExtents(roomLayout(room).layout.chair);
  assert.ok(near(frame.x, hx * 2) && near(frame.z, hz * 2), 'the same outline the collision test uses');
  assert.doesNotMatch(marker.match(/<text[^>]*>/)[0], /rotate/, 'the label is level');
  assert.doesNotMatch(marker.match(/<g [^>]*>/)[0], /rotate/, 'the group keeps its plain translate (dragging moves it)');
});

test('平面與 A-01：轉 285° 的試用單椅畫成轉過的矩形，不是平放的 590 × 520', () => {
  const room = withProduct(chair, 'chair', 285);
  const item = roomLayout(room).layout.chair;
  for (const [name, svg, scale] of [
    ['平面', roomReferencePlan(room, LOOK, true), null],
    ['A-01', wireframeDrawingSet(room, LOOK, '2026-11-28').find(sheet => sheet.no === 'A-01').svg, null],
  ]) {
    const outline = svg.match(/<g data-product="mock-chair-05"[^>]*>[\s\S]*?<\/g>/)?.[0];
    assert.ok(outline, name + ': the product has its own outline');
    const group = outline.match(/<g [^>]*>/)[0];
    const [, degrees, cx, cz] = group.match(/rotate\((-?[\d.]+) (-?[\d.]+) (-?[\d.]+)\)/).map(Number);
    assert.equal(degrees, -285, name);
    const rect = outline.match(/<rect[^>]*>/)[0];
    const w = number(rect, 'width'), h = number(rect, 'height');
    // Width : depth is the product's, and the rectangle is centred on the point it turns about.
    assert.ok(Math.abs(w / h - 520 / 590) < 0.01, `${name}: ${w} × ${h}`);
    assert.ok(Math.abs(number(rect, 'x') + w / 2 - cx) < 0.6 && Math.abs(number(rect, 'y') + h / 2 - cz) < 0.6, name + ': centred');
    assert.ok(item.x && item.z);
  }
});

test('四個正向的試用商品照原樣畫：沒有旋轉，佔地就是矩形', () => {
  for (const degrees of [0, 90, 180, 270]) {
    const room = withProduct(chair, 'chair', degrees);
    const item = roomLayout(room).layout.chair;
    const svg = roomReferencePlan(room, LOOK, true, false, 'chair');
    const scale = number(svg, 'data-scale');
    const marker = svg.match(/<g class="move-piece selected" data-piece="chair"[\s\S]*?<\/g>/)[0];
    const frame = spans(marker, scale);
    assert.equal(frame.degrees, 0, degrees + '°');
    assert.ok(near(frame.w, item.sx) && near(frame.h, item.sz), `${degrees}°: ${frame.w} × ${frame.h}`);
    assert.doesNotMatch(svg.match(/<g data-product="mock-chair-05"[^>]*>/)?.[0] ?? '', /rotate/);
  }
});

test('A-01 的尺寸線量的是家具實際站的範圍：轉了 15° 的試用沙發', () => {
  const turned = withProduct(sofa, 'sofa', 105, { x: base.sofa.x + 0.4 });   // a little off the wall, so the turned corner clears it
  const item = roomLayout(turned).layout.sofa;
  const [, hz] = halfExtents(item);
  const sheet = wireframeDrawingSet(turned, LOOK, '2026-11-28').find(sheet => sheet.no === 'A-01').svg;
  const { mm } = roomDims(turned);
  const along = mm(hz * 2), square = mm(item.sz);
  assert.equal(along, 1400);
  assert.equal(square, 1260);
  assert.ok(sheet.includes('>' + along + '<'), `the sofa spans ${along} mm along the wall as it stands`);
  assert.ok(!sheet.includes('>' + square + '<'), 'not the length it has when it is square to the wall');
  assert.doesNotMatch(sheet, />-\d+</, 'no negative distance between the sofa and the table');
});
