import './three-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import vm from 'node:vm';

const T = await import('three');
const { fitScale, fitModel, createModelLibrary, thumbnailStyle, loadLibraryData, footprintOf } = await import('../lib/model-library.js');

const box = (x, y, z, name = 'wood') => { const m = new T.Mesh(new T.BoxGeometry(x, y, z), new T.MeshStandardMaterial({ name })); return m; };

test('比例：公分做的模型除以 100；maxH、maxW 限制高度和佔地較長邊', () => {
  assert.equal(fitScale({ x: 200, y: 80, z: 90 }), 0.01);
  assert.equal(fitScale({ x: 1, y: 2, z: 1 }, { maxH: 1 }), 0.5);
  assert.equal(fitScale({ x: 2, y: 0.5, z: 1 }, { maxW: 1 }), 0.5);
  assert.equal(fitScale({ x: 1, y: 1, z: 1 }), 1);
});

test('fitModel：轉向、縮放、佔地置中、落地，並量出公分精度的尺寸', () => {
  const g = new T.Group(); const m = box(200, 80, 90); m.position.set(500, 40, -30); g.add(m);
  const fitted = fitModel('sofa', g, { rotY: 90 });
  const b = new T.Box3().setFromObject(fitted), c = b.getCenter(new T.Vector3());
  assert.ok(Math.abs(c.x) < 1e-6 && Math.abs(c.z) < 1e-6 && Math.abs(b.min.y) < 1e-6);
  assert.deepEqual(fitted.userData.size, { sx: 0.9, sy: 0.8, sz: 2 });
  assert.deepEqual(footprintOf({ x: 1.234, y: 0.5, z: 0.996 }), { sx: 1.23, sy: 0.5, sz: 1 });
});

test('按需載入並快取：同一個模型只下載一次；每份可以各自換色，幾何共用', async () => {
  let calls = 0;
  const loader = { loadAsync: async () => { calls++; const g = new T.Group(); g.add(box(1, 0.8, 0.9, 'Fabric'), box(0.1, 0.1, 0.1, 'legs')); return { scene: g }; } };
  const lib = createModelLibrary({ models: { glam: { file: 'sofa.glb', tint: 'fabric' }, cloud: { file: 'proc:cloud' } }, base: '/x/', loader });
  assert.equal(lib.has('glam'), true); assert.equal(lib.has('cloud'), false); assert.equal(lib.has('nope'), false);
  const [a, b] = await Promise.all([lib.instance('glam'), lib.instance('glam')]);
  assert.equal(calls, 1);
  assert.equal(a.userData.tint.length, 1);
  assert.notEqual(a.userData.tint[0], b.userData.tint[0], 'tint materials are per copy');
  const geo = (o) => { let g; o.traverse((x) => { if (x.isMesh && !g) g = x.geometry; }); return g; };
  assert.equal(geo(a), geo(b), 'geometry is shared');
  let disposed = 0; geo(a).addEventListener('dispose', () => disposed++);
  lib.dispose();
  assert.equal(disposed, 1);
  await assert.rejects(lib.load('cloud'));
});

test('下載失敗可以重試', async () => {
  let n = 0;
  const loader = { loadAsync: async () => { if (n++ === 0) throw new Error('offline'); const g = new T.Group(); g.add(box(1, 1, 1)); return { scene: g }; } };
  const lib = createModelLibrary({ models: { a: { file: 'a.glb' } }, loader });
  await assert.rejects(lib.load('a'));
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(await lib.load('a'));
});

test('烘焙的物件庫：每個家具庫 GLB 都有尺寸和縮圖，首次打開只要下載 library.json＋縮圖圖集（< 400 KB）', async () => {
  const sandbox = { window: {} };
  vm.runInNewContext(readFileSync(new URL('../../../docs/proposal/product-design/prototype/catalog.js', import.meta.url), 'utf8'), sandbox);
  const MODELS = sandbox.window.HB_CATALOG.MODELS;
  const data = JSON.parse(readFileSync(new URL('../assets/library/library.json', import.meta.url), 'utf8'));
  const glbs = Object.entries(MODELS).filter(([, m]) => !m.file.startsWith('proc:'));
  for (const [id, m] of glbs) {
    const it = data.items[id];
    assert.ok(it, `missing ${id}`);
    assert.equal(it.file, m.file);
    assert.ok(it.sx > 0.05 && it.sx < 3.5 && it.sz > 0.05 && it.sz < 3.5 && it.sy > 0.05 && it.sy < 2.6, `${id} size ${it.sx}×${it.sz}×${it.sy}`);
  }
  const bytes = statSync(new URL('../assets/library/library-thumbs.webp', import.meta.url)).size + statSync(new URL('../assets/library/library.json', import.meta.url)).size;
  assert.ok(bytes < 400 * 1024, `${bytes} bytes`);
  const style = thumbnailStyle({ ...data, atlasUrl: 'a.webp' }, 'sofa02', 80);
  assert.equal(style.backgroundPosition, '-80px -0px');
  const fetched = await loadLibraryData('/lib/', async (url) => ({ ok: true, json: async () => ({ ...data, url }) }));
  assert.equal(fetched.atlasUrl, '/lib/library-thumbs.webp');
});
