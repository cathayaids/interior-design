// AD-063: asset bbox measured as the live view normalises it, and the catalogue's tolerance check.
import './three-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { glbJson, sceneBox, normalisedSize, toleranceProblems, toleranceFor, TOLERANCE_MM } = await import('../lib/asset-measure.js');
const { measureAll, toleranceReport } = await import('../../../scripts/measure-assets.mjs');

/** A GLB with one box mesh per node: nodes [{ min, max, translation?, scale?, rotation?, children? }]. */
function glb(nodes, { normalized = false } = {}) {
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], accessors: [] };
  const add = (n) => {
    const i = json.nodes.length, node = {};
    json.nodes.push(node);
    if (n.min) {
      json.accessors.push({ min: n.min, max: n.max, componentType: normalized ? 5122 : 5126, normalized, type: 'VEC3', count: 8 });
      json.meshes.push({ primitives: [{ attributes: { POSITION: json.accessors.length - 1 } }] });
      node.mesh = json.meshes.length - 1;
    }
    for (const k of ['translation', 'scale', 'rotation']) if (n[k]) node[k] = n[k];
    if (n.children) node.children = n.children.map(add);
    return i;
  };
  json.scenes[0].nodes = nodes.map(add);
  const text = new TextEncoder().encode(JSON.stringify(json)), pad = (4 - (text.length % 4)) % 4;
  const out = new Uint8Array(20 + text.length + pad).fill(0x20, 20 + text.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x46546c67, true); v.setUint32(4, 2, true); v.setUint32(8, out.length, true);
  v.setUint32(12, text.length + pad, true); v.setUint32(16, 0x4e4f534a, true);
  out.set(text, 20);
  return out;
}
const sizeOf = (box) => box.getSize(new (box.min.constructor)()).toArray().map((x) => Math.round(x * 1000));

test('量測：讀 POSITION 的 min／max 加節點變換，和 three.js 的外框相同（平移、縮放、子節點、量化）', () => {
  const j = glbJson(glb([{ min: [-1, 0, -0.5], max: [1, 0.8, 0.5], translation: [5, 0, 0], children: [{ min: [0, 0, 0], max: [0.1, 1.2, 0.1], scale: [2, 1, 1] }] }]));
  const box = sceneBox(j);
  assert.deepEqual(box.min.toArray(), [4, 0, -0.5]);
  assert.deepEqual(box.max.toArray(), [6, 1.2, 0.5]);
  const q = glbJson(glb([{ min: [-16384, 0, -32767], max: [16384, 32767, 32767], scale: [2, 2, 2] }], { normalized: true }));
  assert.deepEqual(sizeOf(sceneBox(q)), [2000, 2000, 4000]);
});

test('正規化：rotY 90 寬深對調；公分建模的檔案 ÷100；maxH、maxW 等比縮小；scale 先乘', () => {
  const j = glbJson(glb([{ min: [-0.3, 0, -0.6], max: [0.3, 0.39, 0.6] }]));
  assert.deepEqual(normalisedSize(j, {}).bboxMm, { w: 600, d: 1200, h: 390 });
  assert.deepEqual(normalisedSize(j, { rotY: 90 }).bboxMm, { w: 1200, d: 600, h: 390 });
  assert.deepEqual(normalisedSize(j, { scale: 2 }).bboxMm, { w: 1200, d: 2400, h: 780 });
  assert.deepEqual(normalisedSize(j, { maxW: 0.9 }).bboxMm, { w: 450, d: 900, h: 293 });
  assert.deepEqual(normalisedSize(j, { maxH: 0.3 }).bboxMm, { w: 462, d: 923, h: 300 });
  const cm = glbJson(glb([{ min: [-100, 0, -45], max: [100, 85, 45] }]));
  assert.deepEqual(normalisedSize(cm, {}).bboxMm, { w: 2000, d: 900, h: 850 });
  assert.deepEqual(normalisedSize(cm, {}).raw, { x: 200, y: 85, z: 90 });
});

test('公差：一般家具每邊 ±30 mm、靠牆或掛牆 ±10 mm；每邊各自比，不能互相抵銷；非整數一律不過', () => {
  assert.equal(toleranceFor('none'), TOLERANCE_MM.loose);
  assert.equal(toleranceFor('prefer'), 30);
  assert.equal(toleranceFor('require'), 10);
  assert.equal(toleranceFor('mounted'), 10);
  const bbox = { w: 2140, d: 900, h: 660 };
  assert.deepEqual(toleranceProblems({ w: 2170, d: 870, h: 660 }, bbox, 'none'), []);
  assert.deepEqual(toleranceProblems({ w: 2171, d: 900, h: 660 }, bbox, 'none').map((p) => [p.side, p.diff]), [['w', 31]]);
  assert.deepEqual(toleranceProblems({ w: 2150, d: 890, h: 660 }, bbox, 'require'), []);
  assert.deepEqual(toleranceProblems({ w: 2151, d: 889, h: 671 }, bbox, 'mounted').map((p) => p.side), ['w', 'd', 'h']);
  assert.deepEqual(toleranceProblems({ w: 2140.5, d: 900, h: 660 }, bbox).map((p) => p.side), ['w']);
});

const data = measureAll();

test('現有 64 個物件庫模型、2 個程式畫的沙發和 24 件試用商品都量得到外框（整數毫米）', () => {
  const by = (origin, kind) => data.assets.filter((a) => a.origin === origin && a.kind === kind).length;
  assert.equal(by('library', 'model'), 64);
  assert.equal(by('library', 'procedural'), 2);
  assert.equal(by('trial', 'model'), 24);
  for (const a of data.assets) for (const k of ['w_mm', 'd_mm', 'h_mm']) assert.ok(Number.isSafeInteger(a.bbox[k]) && a.bbox[k] > 0, `${a.id} ${k}`);
  const sofa = (k) => data.assets.find((a) => a.key === k).bbox;
  assert.deepEqual(sofa('blockSofa'), { w_mm: 2140, d_mm: 900, h_mm: 660 });
  assert.deepEqual(sofa('cloudSofa'), { w_mm: 2200, d_mm: 1000, h_mm: 850 });
});

test('CI 公差檢查：今天記下的尺寸（library.json、render-assets.json）和實測外框都在 ±10 mm 內', () => {
  assert.equal(data.assets.filter((a) => a.recorded).length, 88);
  assert.deepEqual(toleranceReport(data), []);
});

test('CI 公差檢查會失敗：把一件的尺寸改錯 11 mm（靠牆）或 31 mm（一般），就被抓出來', () => {
  const broken = structuredClone(data);
  const coffee = broken.assets.find((a) => a.key === 'coffee');
  coffee.recorded.w_mm = coffee.bbox.w_mm + 11;
  const chair = broken.assets.find((a) => a.key === 'mock-chair-04');
  chair.recorded.d_mm = chair.bbox.d_mm - 31;
  assert.deepEqual(toleranceReport(broken).map((r) => [r.id, r.problems.map((p) => p.side)]), [['asset:coffee', ['w']], ['asset:mock-chair-04', ['d']]]);
});

test('catalog/measured-assets.json 是重跑量測的結果（模型或設定改了卻沒重跑，就失敗）', () => {
  const committed = readFileSync(new URL('../../../catalog/measured-assets.json', import.meta.url), 'utf8');
  assert.equal(committed, JSON.stringify(data, null, 1) + '\n', 'run: node scripts/measure-assets.mjs');
});
