#!/usr/bin/env node
// Pictures of the built-in 示意款 variants for the 換一款 cards (#179), rendered at build time from each piece's own
// 3D model in scene.js, so a card shows the same piece the 3D room draws. No photo, no AI image, no network call.
//   sh scripts/build-site.sh && node scripts/dev-server.mjs &          (any served build of the site)
//   node scripts/render-piece-thumbnails.mjs http://127.0.0.1:5182/        (ONLY=toilet,shower for some pieces)
// Writes prototype/wireframe/imagery/pieces/<key>-<variant index>.webp, 360 px high and 270 to 480 px wide, cropped to
// the piece, and prints how much of each picture the piece covers. Needs Playwright's Chromium.
// The list of pieces comes from PIECE_PICTURES in edit-furniture-catalog.js; run again after a model changes.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PIECE_PICTURES, piecesFor } from '../prototype/fast-route/lib/edit-furniture-catalog.js';

const base = process.argv[2] ?? 'http://127.0.0.1:5182/';
const out = new URL('../prototype/wireframe/imagery/pieces/', import.meta.url);
mkdirSync(out, {recursive:true});
const only = process.env.ONLY?.split(',');
const jobs = Object.entries(PIECE_PICTURES).filter(([key]) => !only || only.includes(key)).map(([key, space]) => {
  const {variants} = piecesFor(space)[key];
  // Size variants (浴櫃 60 / 80 / 100, the beds, tables, rug and desk) share one scale; type variants are framed alone.
  return {key, space, names:variants.map(variant => variant.name), sized:variants.some(variant => variant.size || variant.depth)};
});

const browser = await chromium.launch();
const page = await browser.newPage({viewport:{width:800, height:600}});
page.on('pageerror', error => console.error(error.message));
await page.goto(base);
for (const job of jobs) {
  // Every variant of one piece in one call: each is drawn alone at one camera distance and then framed together.
  const result = await page.evaluate(async ({key, space, names, sized, W, H, FILL, FLOOR, SPAN}) => {
    const T = await import('three');
    const {RoomEnvironment} = await import('three/addons/environments/RoomEnvironment.js');
    const {buildScene} = await import('./fast-route/lib/scene.js');
    const {STYLES} = await import('./fast-route/lib/taste.js');
    const {emptyRoomState} = await import('./fast-route/lib/edit-commands.js');
    // A room of the piece's kind that fits every variant; the variant is chosen the way the board chooses it.
    const [w, d] = {客廳:[4.2, 3.6], 餐廳:[3.6, 3.4], 廚房:[3, 3.2], 衛浴:[2.2, 2.4], 臥室:[4.2, 3.8], 書房:[3.4, 3]}[space];
    // Drawn large on a clear background, so the piece's own outline can be found in the pixels and cropped to.
    const BIG = 4, BACK = '#EEEAE3';   // the cards' linen
    const renderer = new T.WebGLRenderer({antialias:true, alpha:true, preserveDrawingBuffer:true});
    renderer.setSize(W * BIG, H * BIG, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = T.SRGBColorSpace;
    const pmrem = new T.PMREMGenerator(renderer), environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    // One quiet look for every piece; the rug takes the warm look, whose rug stands out from the pale card background.
    const look = key === 'rug' ? STYLES.warm : STYLES.muji;
    const builds = names.map((name, index) => {
      const built = buildScene(look, {size:{w, d, h:2.7, space, edits:{...emptyRoomState(), variants:{[key]:index}}}, furnitureOnly:true});
      const object = built.pieces.get(key)?.clone(true);
      if (!object) return {built};
      object.position.set(0, 0, 0);
      object.updateMatrixWorld(true);
      // The vanity's model carries the mirror on the wall above it; the card shows the cabinet and basin only.
      // It is taken out, not hidden: a hidden mesh still counts in the piece's bounding box.
      if (key === 'vanity') {
        const above = [];
        object.traverse(o => { if (o.isMesh && new T.Box3().setFromObject(o).min.y > 1.1) above.push(o); });
        above.forEach(o => o.removeFromParent());
      }
      // Clear glass all but vanishes on a pale card, so the picture tints it a little and draws its edges.
      object.traverse(o => {
        if (!o.isMesh || !o.material.transparent) return;
        o.material = o.material.clone();
        o.material.color.set('#9fb8bf');
        o.material.opacity = 0.5;
        o.add(new T.LineSegments(new T.EdgesGeometry(o.geometry), new T.LineBasicMaterial({color:'#7d8f94'})));
      });
      return {built, object, box:new T.Box3().setFromObject(object, true)};
    });
    const most = builds.reduce((m, b) => b.box ? m.max(b.box.getSize(new T.Vector3())) : m, new T.Vector3());
    // A 3/4 front view. Pieces along the left wall face +x; the shower stands in the back-right corner and opens to -x
    // and +z; the counter runs along a wall. Flat pieces (the rug) and tables are seen from higher, so their tops show.
    const from = new T.Vector3(...({rug:[0.55, 0.8, 0.6], dtable:[0.45, 1, 0.32], desk:[0.5, 1.1, 0.25], shower:[-0.7, 0.7, 0.45], counter:[0.7, 0.55, 0.5]}[key] ?? [0.62, 0.36, 0.66])).normalize();
    const reach = Math.max(most.x, most.y, most.z) * 1.9 / (2 * Math.tan(15 * Math.PI / 180));
    // Soft, even light: a bright sky and a low key light from the camera's side, so no face of the piece goes dark.
    const lights = () => {
      const sun = new T.DirectionalLight('#FFFFFF', 1.2);
      sun.position.copy(from).multiplyScalar(4).add(new T.Vector3(0, 2, 0));
      return [new T.HemisphereLight('#FFFFFF', '#D8D1C4', 2.2), new T.AmbientLight('#FFFFFF', 0.35), sun];
    };
    const shots = builds.map(({object, box}) => {
      if (!object) return null;
      const scene = new T.Scene();
      // A faint room reflection so the glass and steel read as glass and steel, not black panes.
      scene.environment = environment;
      scene.environmentIntensity = 0.35;
      scene.add(object, ...lights());
      const centre = box.getCenter(new T.Vector3());
      const camera = new T.PerspectiveCamera(30, W / H, 0.05, 50);
      camera.position.copy(centre).addScaledVector(from, reach);
      camera.lookAt(centre);
      renderer.render(scene, camera);
      const canvas = document.createElement('canvas');
      canvas.width = W * BIG; canvas.height = H * BIG;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(renderer.domElement, 0, 0);
      const {data} = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
      for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
        if (data[(y * canvas.width + x) * 4 + 3] < 24) continue;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      if (x1 < 0) return null;   // nothing drawn: reported below, and it must not set the shared scale
      return {canvas, x0, y0, w:x1 - x0 + 1, h:y1 - y0 + 1};
    });
    // One scale for every variant of a piece, set by the one that needs the most room: the largest fills FILL of the
    // card's height (or SPAN of its width, if it is wide), so a 60 公分 cabinet comes out narrower than a 100 公分 one.
    // A much smaller variant is then enlarged up to FLOOR of the height, so no picture is a small piece on a big card;
    // the card's width mark (sizeMark in oak.js) is what tells two close sizes apart.
    // Type variants (馬桶, 淋浴間, 檯面) are not sizes, so each of them is framed on its own.
    const fit = s => Math.min(H * FILL / s.h, W * SPAN / s.w);
    const common = sized ? Math.min(...shots.filter(Boolean).map(fit)) : Infinity;
    const out = shots.map(shot => {
      if (!shot) return null;
      const scale = Math.min(fit(shot), Math.max(common, H * FLOOR / shot.h));
      const dw = shot.w * scale, dh = shot.h * scale;
      // The picture is as wide as the piece needs, from 3:4 up to 4:3: a wide card shows it at its full height either
      // way, and a tall shower or toilet is not left in a wide empty frame.
      const width = Math.round(Math.min(W, Math.max(H * 3 / 4, dw / SPAN)));
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = H;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = BACK;
      ctx.fillRect(0, 0, width, H);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(shot.canvas, shot.x0, shot.y0, shot.w, shot.h, (width - dw) / 2, (H - dh) / 2, dw, dh);
      // The share of the picture that is the piece, measured the way the e2e measures it (#179).
      const {data} = ctx.getImageData(0, 0, width, H);
      let piece = 0;
      for (let i = 0; i < data.length; i += 4) if (Math.max(Math.abs(data[i] - 238), Math.abs(data[i + 1] - 234), Math.abs(data[i + 2] - 227)) > 10) piece++;
      return {data:canvas.toDataURL('image/webp', 0.86), size:[width, H], fill:[dw / width, dh / H], cover:piece / (width * H)};
    });
    for (const {built} of builds) built.dispose();
    environment.dispose(); pmrem.dispose(); renderer.dispose();
    return out;
  }, {...job, W:480, H:360, FILL:0.85, FLOOR:0.8, SPAN:0.95});
  result.forEach((picture, index) => {
    if (!picture) { console.error(`no ${job.key} in a ${job.space} (${job.names[index]})`); process.exitCode = 1; return; }
    writeFileSync(new URL(`${job.key}-${index}.webp`, out), Buffer.from(picture.data.split(',')[1], 'base64'));
    const [wide, high] = picture.fill.map(f => Math.round(f * 100) + '%');
    console.log(`${job.key}-${index} ${job.names[index]}: ${picture.size.join(' × ')}, piece ${wide} wide and ${high} high, ${Math.round(picture.cover * 100)}% of the picture`);
  });
}
await browser.close();
