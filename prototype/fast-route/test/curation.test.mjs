import assert from 'node:assert/strict';
import test from 'node:test';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDemoCatalog } from '../../../catalog/demo-catalog.mjs';
import { DatabaseSync } from 'node:sqlite';
import { parseCurationInput } from '../../../api/curate-space.js';
import { curateSpace } from '../../../catalog/space-curator.mjs';
import { moveCuration, readCuration } from '../lib/curation.js';
import { roomLayout } from '../lib/layout.js';
import { designEstimate } from '../lib/estimate.js';
import { drawingSet, roomReferencePlan } from '../lib/drawings.js';
import { restore, serialize } from '../lib/persist.js';
import { STYLES } from '../lib/taste.js';

const fixture = mkdtempSync(join(tmpdir(), 'curation-catalog-'));
const dbPath = join(fixture, 'catalog.sqlite');
test.after(() => rmSync(fixture, { recursive: true, force: true }));
createDemoCatalog(dbPath);
const input = { w: 4.2, d: 3.4, h: 2.7, style: 'muji', budgetTwd: 35000, wall: '暖白', reasons: [] };
const select = (updates = {}, path = dbPath) =>
  curateSpace({ dbPath: path, request: parseCurationInput({ ...input, ...updates }) });

test('標準客廳有兩個已發布的完整套組，換牆色維持商品與價錢', () => {
  const { options } = select();
  assert.deepEqual(options.map(set => [set.styleSet.id, set.furnitureQuote.totalTwd]), [
    ['washitsu-standard', 33000], ['washitsu-compact', 29000],
  ]);
  const grey = select({ wall: '灰色' }).options;
  for (const [i, set] of options.entries()) {
    assert.ok(readCuration(set, parseCurationInput(input)));
    assert.equal(set.furnitureQuote.items.length, 3);
    assert.ok(set.wallMaterial.tags.includes('暖白'));
    assert.ok(grey[i].wallMaterial.tags.includes('灰色'));
    assert.deepEqual(set.furnitureQuote, grey[i].furnitureQuote);
  }
});

test('小客廳推薦小套組，超預算或無發布套組時說明原因', () => {
  assert.deepEqual(select({ w: 3.2, d: 3 }).options.map(set => set.styleSet.id), ['washitsu-compact']);
  assert.deepEqual(select({ budgetTwd: 29000 }).options.map(set => set.styleSet.id), ['washitsu-compact']);
  assert.match(select({ budgetTwd: 28000 }).reasons.join(), /預算/);
  assert.match(select({ w: 2.5, d: 2.5 }).reasons.join(), /放不下/);
  assert.match(select({ style: 'retro' }).reasons.join(), /尚未發布/);
  assert.equal(parseCurationInput({ ...input, w: 0 }), null);
});

test('必備品停供時排除整套，清單單價取自單品庫', t => {
  const dir = mkdtempSync(join(tmpdir(), 'style-sets-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const copy = join(dir, 'catalog.sqlite');
  copyFileSync(dbPath, copy);
  const db = new DatabaseSync(copy);
  db.exec("UPDATE mock_quote_product SET available = 0 WHERE id = 'mock-sofa-02'");
  db.exec("UPDATE mock_quote_product SET price_twd = 5000 WHERE id = 'mock-chair-06'");
  db.close();
  const { options } = select({}, copy);
  assert.deepEqual(options.map(set => [set.styleSet.id, set.furnitureQuote.totalTwd]), [['washitsu-compact', 27100]]);
});

test('採用後共用擺位、微調與估價，且草稿重開保留快照', () => {
  const [set] = select().options;
  const moved = moveCuration(set, input, 'chair', -0.1, 0);
  assert.ok(moved);
  assert.equal(moveCuration(set, input, 'chair', 3, 0), null);
  assert.equal(moveCuration(set, input, 'chair', -1, 0.8), null);
  const request = parseCurationInput(input);
  assert.equal(readCuration({ ...set, furnitureQuote: { ...set.furnitureQuote, totalTwd: 1 } }, request), null);
  assert.equal(readCuration({ ...set, furnitureQuote: { ...set.furnitureQuote, items: set.furnitureQuote.items.slice(1) } }, request), null);
  const curatedItems = moved.furnitureQuote.items;
  const { chair } = roomLayout({ ...input, curatedItems }).layout;
  assert.equal(chair.x, curatedItems[2].placement.x);
  assert.equal(chair.sx, curatedItems[2].placement.sx);
  assert.equal(roomLayout({ ...input, space: '臥室', curatedItems }).layout.sofa, null);
  const cond = { space: '客廳', age: '新成屋', len: input.w, wid: input.d, curatedItems,
    styleSetName: set.styleSet.name, styleSetPrice: moved.furnitureQuote.totalTwd };
  const est = designEstimate(cond, STYLES.muji);
  assert.deepEqual(est.items.filter(item => item.key === 'furniture').map(item => item.low), [3.3]);
  assert.match(drawingSet(cond, STYLES.muji, est, '2026-11-25').at(-1).svg, /套組家具測試價/);
  const blank = { scores: {}, cond: {} };
  const state = { ...blank, step: 3, reached: 3, swiped: 0, liked: 0, view: 'A', v: 0,
    cond: { style: 'muji' }, versions: [{ look: STYLES.muji }], docs: [], curation: { context: JSON.stringify(input), result: moved } };
  assert.deepEqual(restore(serialize(state), blank).curation, state.curation);
});

test('adopted set footprints move together across plan views and the shared layout', () => {
  const size = { w: 4.2, d: 3.4, h: 2.8, space: '客廳' };
  const curatedItems = [
    { slotId: 'sofa', placement: { x: -1.6, z: 0.35, sx: 0.78, sz: 1.62, height: 0.69, rotationDegrees: 90 } },
    { slotId: 'table', placement: { x: -0.5, z: 0.35, sx: 0.45, sz: 0.68, height: 0.38, rotationDegrees: 90 } },
    { slotId: 'chair', placement: { x: 0.65, z: -0.4, sx: 0.79, sz: 0.73, height: 0.85, rotationDegrees: 270 } },
  ];
  const look = STYLES.muji;
  const initialSize = { ...size, curatedItems };
  const initialPlan = roomReferencePlan(initialSize, look, false, true);
  const movedItems = curatedItems.map(item => item.slotId === 'chair'
    ? { ...item, placement: { ...item.placement, z: -0.35 } } : item);
  const nextSize = { ...size, curatedItems: movedItems };
  const nextPlan = roomReferencePlan(nextSize, look, false, true);
  assert.notEqual(initialPlan, nextPlan);
  assert.equal(roomLayout(nextSize).layout.chair.z, -0.35);
  for (const label of ['沙發', '茶几', '單椅']) assert.match(nextPlan, new RegExp(`>${label}</text>`));
  const conditions = { age: '新成屋', len: '4.2', wid: '3.4', height: '2.8', space: '客廳' };
  const docs = items => drawingSet({ ...conditions, curatedItems: items }, look, { ping: 4.3, items: [] }, '2026-11-25');
  assert.notEqual(docs(curatedItems)[0].svg, docs(movedItems)[0].svg);
});
