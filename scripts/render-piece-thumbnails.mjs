#!/usr/bin/env node
// Pictures of the built-in 示意款 variants for the 換一款 cards (#179), rendered at build time from each piece's own
// 3D model in scene.js, so a card shows the same piece the 3D room draws. No photo, no AI image, no network call.
//   sh scripts/build-site.sh && node scripts/dev-server.mjs &          (any served build of the site)
//   node scripts/render-piece-thumbnails.mjs http://127.0.0.1:5182/
// Writes prototype/wireframe/imagery/pieces/<key>-<variant index>.webp (480 × 360). Needs Playwright's Chromium.
// The list of pieces comes from PIECE_PICTURES in edit-furniture-catalog.js; run again after a model changes.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PIECE_PICTURES, piecesFor } from '../prototype/fast-route/lib/edit-furniture-catalog.js';

const base = process.argv[2] ?? 'http://127.0.0.1:5182/';
const out = new URL('../prototype/wireframe/imagery/pieces/', import.meta.url);
mkdirSync(out, {recursive:true});
const jobs = Object.entries(PIECE_PICTURES).map(([key, space]) => ({key, space, names:piecesFor(space)[key].variants.map(variant => variant.name)}));

const browser = await chromium.launch();
const page = await browser.newPage({viewport:{width:800, height:600}});
page.on('pageerror', error => console.error(error.message));
await page.goto(base);
for (const job of jobs) {
  // Every variant of one piece in one call, drawn at the same scale, so a smaller or larger size reads as one.
  const pictures = await page.evaluate(async ({key, space, names}) => {
    const T = await import('three');
    const {RoomEnvironment} = await import('three/addons/environments/RoomEnvironment.js');
    const {buildScene} = await import('./fast-route/lib/scene.js');
    const {STYLES} = await import('./fast-route/lib/taste.js');
    const {emptyRoomState} = await import('./fast-route/lib/edit-commands.js');
    // A room of the piece's kind that fits every variant; the variant is chosen the way the board chooses it.
    const [w, d] = {客廳:[4.2, 3.6], 餐廳:[3.6, 3.4], 廚房:[3, 3.2], 衛浴:[2.2, 2.4], 臥室:[4.2, 3.8], 書房:[3.4, 3]}[space];
    const renderer = new T.WebGLRenderer({antialias:true, preserveDrawingBuffer:true});
    renderer.setSize(480, 360, false);
    renderer.outputColorSpace = T.SRGBColorSpace;
    const pmrem = new T.PMREMGenerator(renderer), environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    // One quiet look for every piece; the rug takes the warm look, whose rug stands out from the pale card background.
    const look = key === 'rug' ? STYLES.warm : STYLES.muji;
    const builds = names.map((name, index) => {
      const built = buildScene(look, {size:{w, d, h:2.7, space, edits:{...emptyRoomState(), variants:{[key]:index}}}, furnitureOnly:true});
      const pivot = built.pieces.get(key);
      const object = pivot?.clone(true);
      object?.position.set(0, 0, 0);
      return {built, object, box:object && new T.Box3().setFromObject(object)};
    });
    const most = builds.reduce((m, b) => b.box ? m.max(b.box.getSize(new T.Vector3())) : m, new T.Vector3());
    // Pieces along the left wall face +x; the shower stands in the back-right corner and opens to -x and +z.
    const from = (key === 'rug' ? new T.Vector3(0.55, 0.75, 0.6) : key === 'shower' ? new T.Vector3(-0.62, 0.5, 0.66) : key === 'counter' ? new T.Vector3(0.7, 0.62, 0.5) : new T.Vector3(0.62, 0.42, 0.66)).normalize();
    const reach = Math.max(most.x, most.y * 4 / 3, most.z) / (2 * Math.tan(15 * Math.PI / 180)) * 1.3;
    const out = builds.map(({object, box}) => {
      if (!object) return null;
      const scene = new T.Scene();
      scene.background = new T.Color('#F6F4EF');
      // A faint room reflection so the mirror and glass read as mirror and glass, not black panes.
      scene.environment = environment;
      scene.environmentIntensity = 0.3;
      scene.add(object, new T.HemisphereLight('#FFFFFF', '#C9C2B4', 1.3));
      const sun = new T.DirectionalLight('#FFFFFF', 2.1);
      sun.position.set(2.5, 4, 3);
      scene.add(sun);
      const centre = box.getCenter(new T.Vector3());
      const camera = new T.PerspectiveCamera(30, 4 / 3, 0.05, 50);
      camera.position.copy(centre).addScaledVector(from, reach);
      camera.lookAt(centre);
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL('image/webp', 0.86);
    });
    for (const {built} of builds) built.dispose();
    environment.dispose(); pmrem.dispose(); renderer.dispose();
    return out;
  }, job);
  pictures.forEach((data, index) => {
    if (!data) { console.error(`no ${job.key} in a ${job.space} (${job.names[index]})`); process.exitCode = 1; return; }
    writeFileSync(new URL(`${job.key}-${index}.webp`, out), Buffer.from(data.split(',')[1], 'base64'));
    console.log(`${job.key}-${index} ${job.names[index]}`);
  });
}
await browser.close();
