#!/usr/bin/env node
// Pictures of the trial catalogue products for the furniture list (board D1), rendered from each product's own 3D
// model (prototype/fast-route/assets/models/mock-*.glb), so a product is never shown with a photo of something else.
//   sh scripts/build-site.sh && node scripts/dev-server.mjs &          (any served build of the site)
//   node scripts/render-catalog-thumbnails.mjs http://127.0.0.1:5182/
// Writes prototype/wireframe/imagery/catalog/<product id>.webp (640 × 480). Needs Playwright's Chromium.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://127.0.0.1:5182/';
const out = new URL('../prototype/wireframe/imagery/catalog/', import.meta.url);
mkdirSync(out, {recursive:true});
const ids = JSON.parse(readFileSync(new URL('../catalog/render-assets.json', import.meta.url), 'utf8')).furniture
  .map(product => product.id).filter(id => /^mock-(sofa|table|chair)-0[1-8]$/.test(id));

const browser = await chromium.launch();
const page = await browser.newPage({viewport:{width:800, height:600}});
page.on('pageerror', error => console.error(error.message));
await page.goto(base);
for (const id of ids) {
  const data = await page.evaluate(async productId => {
    const T = await import('three');
    const {loadCatalogModels} = await import('./fast-route/lib/scene.js');
    const model = (await loadCatalogModels([{productId}]))[productId];
    if (!model) return null;
    const object = model.clone(true);
    const scene = new T.Scene();
    scene.background = new T.Color('#F6F4EF');
    scene.add(object, new T.HemisphereLight('#FFFFFF', '#C9C2B4', 1.5));
    const sun = new T.DirectionalLight('#FFFFFF', 2.2);
    sun.position.set(2.5, 4, 3);
    scene.add(sun);
    const box = new T.Box3().setFromObject(object), size = box.getSize(new T.Vector3()), centre = box.getCenter(new T.Vector3());
    // A three-quarter view from the front, far enough for the whole piece with a margin.
    const camera = new T.PerspectiveCamera(30, 4 / 3, 0.05, 50);
    const reach = Math.max(size.x, size.y * 4 / 3, size.z) / (2 * Math.tan(15 * Math.PI / 180)) * 1.35;
    camera.position.copy(centre).add(new T.Vector3(0.62, 0.42, 0.66).normalize().multiplyScalar(reach));
    camera.lookAt(centre);
    const renderer = new T.WebGLRenderer({antialias:true, preserveDrawingBuffer:true});
    renderer.setSize(640, 480, false);
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL('image/webp', 0.86);
    renderer.dispose();
    return url;
  }, id);
  if (!data) { console.error('no model for ' + id); process.exitCode = 1; continue; }
  writeFileSync(new URL(id + '.webp', out), Buffer.from(data.split(',')[1], 'base64'));
  console.log(id);
}
await browser.close();
