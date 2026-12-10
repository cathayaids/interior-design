// The room itself: geometry, procedural materials and lights for one style ("look").
// Shared by the live view (room3d.js, cut-away walls) and the offline photoreal stills
// (scripts/render-refs.mjs, closed room + path tracing). No downloads besides one small HDRI.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

import { ROOM as DEFAULT_ROOM, roomEntry, roomLayout } from './layout.js';
import { usesShape, frameShape, buildShell, shapeRoomId } from './home-shell.js';
import { fitModel, cloneLibraryModel } from './model-library.js';
import { trials } from './asset-records.generated.js';
import { roomRegistry } from './room-registry.js';
import { FINISHES, finishRoughness } from './style-palettes.js';

// The room being built. buildScene sets these from the requested size before it places anything
// (building is synchronous, so the helpers below can read them).
let ROOM, WINDOW, CABINET, LAYOUT;
const useRoom = (size, geometry = roomLayout(size)) => { ({ room: ROOM, window: WINDOW, cabinet: CABINET, layout: LAYOUT } = geometry); };
useRoom(DEFAULT_ROOM);

/* ---------------- deterministic noise + colour helpers ---------------- */
let seed = 1;
const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const rgb = (hex) => { const n = Number.parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const css = ([r, g, b], a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;
const jitter = (hex, amt) => { const k = 1 + (rand() - 0.5) * amt; return css(rgb(hex).map((v) => Math.min(255, v * k))); };
export const mix = (a, b, t) => '#' + new T.Color(a).lerp(new T.Color(b), t).getHexString();

/* ---------------- procedural textures ---------------- */
function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function toTexture(c, srgb = true) {
  const t = new T.CanvasTexture(c);
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
function blotches(x, s, color, count, rMin, rMax, aMax) {
  for (let i = 0; i < count; i++) {
    const cx = rand() * s, cy = rand() * s, r = rMin + rand() * (rMax - rMin);
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, css(color, rand() * aMax)); g.addColorStop(1, css(color, 0));
    x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
}

/** Wood planks: colour map + bump (gaps). One texture tile covers 1.2 m. */
function planks(base, { rows = 6, size = 1024, vary = 0.1, joints = true, seam = 0.4 } = {}) {
  const c = canvas(size), b = canvas(size), x = c.getContext('2d'), y = b.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, size, size);
  y.fillStyle = '#fff'; y.fillRect(0, 0, size, size);
  const rh = size / rows;
  for (let r = 0; r < rows; r++) {
    let px = -rand() * size;
    while (px < size) {
      const len = joints ? size * (0.5 + rand() * 0.7) : size * 2;
      for (const off of [0, size]) {
        const sx = px - off;
        x.fillStyle = jitter(base, vary); x.fillRect(sx, r * rh, len, rh);
        // grain
        for (let i = 0; i < 46; i++) {
          const gy = r * rh + rand() * rh, a = 0.03 + rand() * 0.07;
          x.strokeStyle = rand() < 0.75 ? `rgba(45,28,12,${a})` : `rgba(255,240,215,${a * 0.8})`;
          x.lineWidth = 0.6 + rand() * 1.6;
          x.beginPath(); x.moveTo(sx, gy);
          x.bezierCurveTo(sx + len * 0.33, gy + (rand() - 0.5) * 6, sx + len * 0.66, gy + (rand() - 0.5) * 6, sx + len, gy + (rand() - 0.5) * 3);
          x.stroke();
        }
        if (rand() < 0.25) { // knot
          const kx = sx + rand() * len, ky = r * rh + rh * (0.3 + rand() * 0.4);
          x.fillStyle = 'rgba(60,35,15,.28)'; x.beginPath(); x.ellipse(kx, ky, 6 + rand() * 8, 3 + rand() * 3, 0, 0, Math.PI * 2); x.fill();
        }
        if (joints) { x.fillStyle = `rgba(30,18,8,${seam})`; x.fillRect(sx + len - 1, r * rh, 1.5, rh); y.fillStyle = '#000'; y.fillRect(sx + len - 1, r * rh, 2, rh); }
      }
      px += len;
    }
    if (joints) { x.fillStyle = `rgba(30,18,8,${seam})`; x.fillRect(0, r * rh, size, 1.5); y.fillStyle = '#000'; y.fillRect(0, r * rh, size, 2); }
  }
  blotches(x, size, [255, 245, 225], 30, 40, 160, 0.06);
  return { map: toTexture(c), bump: toTexture(b, false) };
}

function concrete(base, size = 1024) {
  const c = canvas(size), x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, size, size);
  blotches(x, size, [255, 255, 255], 90, 30, 260, 0.05);
  blotches(x, size, [40, 38, 35], 90, 30, 220, 0.04);
  for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(${rand() < 0.5 ? '255,255,255' : '30,28,25'},${rand() * 0.12})`; x.fillRect(rand() * size, rand() * size, 1.4, 1.4); }
  for (let i = 0; i < 160; i++) { x.fillStyle = 'rgba(25,22,20,.25)'; x.beginPath(); x.arc(rand() * size, rand() * size, 0.6 + rand() * 1.6, 0, 7); x.fill(); }
  return toTexture(c);
}
function plaster(base, size = 512) {
  const c = canvas(size), x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, size, size);
  blotches(x, size, [255, 255, 255], 60, 20, 140, 0.035);
  blotches(x, size, [60, 50, 40], 60, 20, 140, 0.025);
  return toTexture(c);
}
function tiles(base) {
  const size = 512, c = canvas(size), x = c.getContext('2d');
  x.fillStyle = base;
  x.fillRect(0, 0, size, size);
  blotches(x, size, [255, 255, 255], 45, 15, 100, 0.07);
  x.fillStyle = 'rgba(54,45,36,.24)';
  x.fillRect(0, 0, 2, size);
  x.fillRect(0, 0, size, 2);
  x.fillRect(size / 2, 0, 2, size);
  x.fillRect(0, size / 2, size, 2);
  return toTexture(c);
}
/**
 * Grain for a floor or wall whose scan is not there (still downloading, failed, software rendering), drawn in white
 * so the material's colour carries the look's colour and a recolour still works. One set per kind for the session.
 */
const surfaces = new Map();
export function proceduralSurface(kind) {
  kind = kind === 'tile' || kind === 'concrete' ? kind : kind === 'plaster' || kind === 'carpet' ? 'plaster' : 'wood';
  if (!surfaces.has(kind)) {
    const base = '#ffffff';
    if (kind === 'tile') surfaces.set(kind, {map:tiles(base), roughness:0.58});
    else if (kind === 'concrete') surfaces.set(kind, {map:concrete(base, 512), roughness:0.5});
    else if (kind === 'plaster') surfaces.set(kind, {map:plaster(base), roughness:0.92});
    else { const p = planks(base, {rows:4, size:512}); surfaces.set(kind, {map:p.map, bumpMap:p.bump, bumpScale:0.4, roughness:0.5}); }
  }
  return surfaces.get(kind);
}
function fabric(base, kind = 'linen', size = 256) {
  const c = canvas(size), b = canvas(size), x = c.getContext('2d'), y = b.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, size, size);
  y.fillStyle = '#808080'; y.fillRect(0, 0, size, size);
  if (kind === 'leather') {
    blotches(x, size, [255, 230, 200], 40, 10, 70, 0.08);
    blotches(x, size, [20, 10, 5], 50, 10, 60, 0.12);
    for (let i = 0; i < 700; i++) { y.strokeStyle = `rgba(0,0,0,${0.15 + rand() * 0.25})`; const px = rand() * size, py = rand() * size; y.beginPath(); y.moveTo(px, py); y.lineTo(px + (rand() - 0.5) * 9, py + (rand() - 0.5) * 9); y.stroke(); }
  } else {
    const step = kind === 'velvet' ? 2 : 3;
    for (let i = 0; i < size; i += step) {
      x.fillStyle = `rgba(255,255,255,${0.008 + rand() * 0.02})`; x.fillRect(0, i, size, 1);
      x.fillStyle = `rgba(0,0,0,${0.008 + rand() * 0.02})`; x.fillRect(i, 0, 1, size);
      y.fillStyle = `rgba(255,255,255,${0.2 + rand() * 0.2})`; y.fillRect(0, i, size, 1);
      y.fillStyle = `rgba(0,0,0,${0.2 + rand() * 0.2})`; y.fillRect(i + 1, 0, 1, size);
    }
    for (let i = 0; i < 3000; i++) { x.fillStyle = `rgba(${rand() < 0.5 ? '255,255,255' : '0,0,0'},${rand() * 0.08})`; x.fillRect(rand() * size, rand() * size, 1.5, 1.5); }
    if (kind === 'velvet') blotches(x, size, [255, 255, 255], 18, 20, 80, 0.07);
  }
  return { map: toTexture(c), bump: toTexture(b, false) };
}
function marble(size = 512) {
  const c = canvas(size), x = c.getContext('2d');
  x.fillStyle = '#ecebe7'; x.fillRect(0, 0, size, size);
  blotches(x, size, [190, 188, 182], 30, 30, 160, 0.12);
  x.filter = 'blur(1.2px)';
  for (let v = 0; v < 14; v++) {
    let px = rand() * size, py = 0;
    x.strokeStyle = `rgba(110,105,98,${0.15 + rand() * 0.35})`; x.lineWidth = 0.5 + rand() * 2.2;
    x.beginPath(); x.moveTo(px, py);
    while (py < size) { px += (rand() - 0.45) * 40; py += 10 + rand() * 30; x.lineTo(px, py); }
    x.stroke();
  }
  x.filter = 'none';
  return toTexture(c);
}
// 石英石: a grey stone full of charcoal and pale grains, so it reads apart from the plain pale 人造石 at card size
// and across a room (#188). The texture is the grains on near-white and the grey is the material's colour, so a
// picked counter colour replaces the grey and keeps the grains (materials3d paint keeps a `pattern` map).
// Its own random stream, so drawing it does not shift the scene's textures.
function speckle(size = 512) {
  const c = canvas(size), x = c.getContext('2d');
  let s = 7; const r = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  x.fillStyle = '#f4f1ec'; x.fillRect(0, 0, size, size);
  for (let i = 0; i < 7000; i++) {
    const dark = r() < 0.5, d = 1.5 + r() * 3.5;
    x.fillStyle = dark ? `rgba(38,34,30,${0.55 + r() * 0.4})` : `rgba(150,144,136,${0.5 + r() * 0.4})`;
    x.fillRect(r() * size, r() * size, d, d);
  }
  return toTexture(c);
}
function rugTexture(base, accent, size = 512) {
  const c = canvas(size, Math.round(size * 1.3)), x = c.getContext('2d'), H = c.height;
  x.fillStyle = base; x.fillRect(0, 0, size, H);
  x.strokeStyle = css(rgb(accent), 0.22); x.lineWidth = 10; x.strokeRect(30, 30, size - 60, H - 60);
  for (let i = 0; i < H; i += 3) { x.fillStyle = `rgba(${rand() < 0.5 ? '255,255,255' : '60,45,30'},${0.02 + rand() * 0.05})`; x.fillRect(0, i, size, 1.5); } // flat-weave rows
  for (let i = 0; i < 16000; i++) { x.fillStyle = `rgba(${rand() < 0.5 ? '255,255,255' : '0,0,0'},${rand() * 0.1})`; x.fillRect(rand() * size, rand() * H, 1.6, 1.6); }
  return toTexture(c);
}
function artTexture(look, size = 512) {
  const c = canvas(size, Math.round(size * 0.74)), x = c.getContext('2d'), H = c.height;
  x.fillStyle = '#f2ede4'; x.fillRect(0, 0, size, H);
  const cols = [look.accent, look.sofa, look.rug ?? look.floor, mix(look.wall, '#000', 0.25)];
  x.globalAlpha = 0.92;
  x.fillStyle = cols[0]; x.beginPath(); x.arc(size * 0.36, H * 0.55, H * 0.28, 0, Math.PI * 2); x.fill();
  x.fillStyle = cols[1]; x.fillRect(size * 0.52, H * 0.18, size * 0.22, H * 0.64);
  x.fillStyle = cols[2]; x.beginPath(); x.ellipse(size * 0.7, H * 0.72, size * 0.16, H * 0.1, -0.2, 0, Math.PI * 2); x.fill();
  x.strokeStyle = cols[3]; x.lineWidth = 3; x.beginPath(); x.moveTo(size * 0.12, H * 0.2); x.bezierCurveTo(size * 0.3, H * 0.05, size * 0.5, H * 0.35, size * 0.86, H * 0.16); x.stroke();
  x.globalAlpha = 1;
  for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(${rand() < 0.5 ? '255,255,255' : '60,50,40'},${rand() * 0.06})`; x.fillRect(rand() * size, rand() * H, 1, 1); }
  return toTexture(c);
}
/** A small rounded tag ("屋主自備") floating over a piece. */
function labelTexture(text, w = 448, h = 112) {
  const c = canvas(w, h), x = c.getContext('2d');
  x.fillStyle = 'rgba(41,37,31,.82)';
  x.beginPath(); x.roundRect?.(4, 4, w - 8, h - 8, h / 2 - 4); x.fill();
  x.fillStyle = '#fff8ec'; x.font = `500 ${Math.round(h * 0.46)}px "Noto Sans TC", system-ui, sans-serif`;
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, h / 2 + 2);
  const t = toTexture(c); t.wrapS = t.wrapT = T.ClampToEdgeWrapping;
  return t;
}
/** Diagonal hatch (warm grey on paper), the drawings' mark for 屋主自備. */
function hatchTexture(size = 128) {
  const c = canvas(size), x = c.getContext('2d');
  x.fillStyle = '#e9e3d8'; x.fillRect(0, 0, size, size);
  x.strokeStyle = '#b8ad9c'; x.lineWidth = size * 0.07;
  for (let i = -size; i <= size * 2; i += size / 4) { x.beginPath(); x.moveTo(i, size); x.lineTo(i + size, 0); x.stroke(); }
  return toTexture(c);
}
/** Out-of-focus Taipei-ish view: sky, far towers, a tree line. */
function viewTexture(w = 1024, h = 600) {
  const c = canvas(w, h), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#9cc0dc'); g.addColorStop(0.55, '#dbe8ee'); g.addColorStop(1, '#eef1ea');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.filter = 'blur(5px)';
  for (let i = 0; i < 26; i++) {
    const bw = 30 + rand() * 90, bh = 60 + rand() * 260, bx = rand() * w;
    x.fillStyle = `rgba(${150 + rand() * 50},${165 + rand() * 45},${180 + rand() * 40},${0.55 + rand() * 0.35})`;
    x.fillRect(bx, h * 0.7 - bh, bw, bh + h * 0.3);
  }
  for (let i = 0; i < 70; i++) {
    x.fillStyle = `rgba(${70 + rand() * 50},${110 + rand() * 50},${70 + rand() * 30},.85)`;
    x.beginPath(); x.arc(rand() * w, h * (0.78 + rand() * 0.18), 30 + rand() * 60, 0, Math.PI * 2); x.fill();
  }
  x.filter = 'none';
  return toTexture(c);
}

/* ---------------- geometry helpers ---------------- */
function scaleUV(geo, su, sv) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return geo;
}
/** Box whose UVs are in metres / tile (so textures keep real-world scale on every face). */
function worldBox(w, h, d, tile = 1) {
  const g = new T.BoxGeometry(w, h, d);
  const uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    const [su, sv] = ax > 0.5 ? [d, h] : ay > 0.5 ? [w, d] : [w, h];
    uv.setXY(i, (uv.getX(i) * su) / tile, (uv.getY(i) * sv) / tile);
  }
  return g;
}
const soft = (w, h, d, r = 0.04, seg = 4) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
function folds(width, height, amp, freq, segX = 90) {
  const g = new T.PlaneGeometry(width, height, segX, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) / width) * Math.PI * 2 * freq) * amp);
  g.computeVertexNormals();
  return g;
}
function leafShape() {
  const s = new T.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.09, 0.03, 0.11, 0.17, 0, 0.26);
  s.bezierCurveTo(-0.11, 0.17, -0.09, 0.03, 0, 0);
  return s;
}

/* ---------------- real assets: scanned furniture + PBR materials (Poly Haven, CC0) ---------------- */
const ASSETS = new URL('../assets/', import.meta.url).href;
const cache = new Map();
const once = (key, make) => {
  if (cache.has(key)) return cache.get(key);
  const pending = make().catch(error => {
    if (cache.get(key) === pending) cache.delete(key);
    throw error;
  });
  cache.set(key, pending);
  return pending;
};
const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const loadModel = (name) => once('m:' + name, () => gltf.loadAsync(`${ASSETS}models/${name}.glb`).then((g) => g.scene));
export function loadRoomShell(ref) {
  const record = roomRegistry[ref];
  if (!record) return Promise.reject(new Error('Unknown room shell'));
  return once('room:' + ref, () => gltf.loadAsync(`${ASSETS}models/${record.path}`).then(({scene}) => scene));
}
/** The products with a fitted model (AD-074: trial products listed in asset-records.generated.js). */
export function catalogModelNames(items = []) {
  return [...new Set(items.map(item => item?.productId).filter(id => typeof id === 'string' && Object.hasOwn(trials, id)))];
}
/** One trial product's model, scaled to its record (userData.extent); a failed load is not cached. */
const loadCatalogModel = (id) => once('trial:' + id, async () => {
  const record = trials[id];
  const { scene } = await gltf.loadAsync(record.url ?? ASSETS + 'models/' + record.file);
  return fitModel(id, scene, record);
});
export async function loadCatalogModels(items = []) {
  const ids = catalogModelNames(items);
  const models = await Promise.all(ids.map(async id => {
    try { return [id, await loadCatalogModel(id)]; }
    catch { return [id, null]; }
  }));
  return Object.fromEntries(models);
}
const loadMap = (name, map, srgb) => once(`t:${name}/${map}`, () => new T.TextureLoader().loadAsync(`${ASSETS}tex/${name}/${map}.jpg`).then((t) => {
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8;
  return t;
}));
// Phones and 4-core machines (the same test as room3d's lite) skip roughness maps, which the finish's constant
// replaces, and the normal maps of fabrics, whose weave already shows in the colour map.
export const liteTextures = typeof matchMedia === 'function' && (matchMedia('(pointer: coarse)').matches || (globalThis.navigator?.hardwareConcurrency || 4) <= 4);
const FABRIC = new Set(['fabric', 'velvet', 'leather']);
const skipMap = (name, map) => liteTextures && finishRoughness(name) != null && (map === 'rough' || (map === 'nor' && FABRIC.has(FINISHES[name].kind)));
// A finish bakes only its colour map; its normal and roughness maps are its source scan's, shared by every finish of
// that scan (fetched and uploaded once).
const loadTex = (name) => once('t:' + name, () => Promise.all(['diff', 'nor', 'rough'].map(map => skipMap(name, map) ? null
  : loadMap(map === 'diff' ? name : FINISHES[name]?.source ?? name, map, map === 'diff'))).then(([diff, nor, rough]) => ({ diff, nor, rough })));
const loadManifest = () => once('manifest', async () => {
  const response = await fetch(`${ASSETS}tex/manifest.json`);
  if (!response.ok) throw new Error(`Texture manifest request failed (${response.status})`);
  return response.json();
});

/** Which models and materials a look needs. */
export function assetNames(look) {
  return {
    models: [look.chairModel, look.tableModel, look.pendantModel, 'modern_wooden_cabinet', 'potted_plant_02', 'potted_plant_04', 'ceramic_vase_01', 'side_table_01'].filter(Boolean),
    tex: [...new Set([look.floorTex, look.wallTex, look.sofaTex, look.bedTex, look.cabinetTex, look.woodTex].filter(Boolean))],
  };
}
/**
 * Fetch (once, cached for the session) everything `look` needs. Pass the result to buildScene as `assets`.
 * @returns {Promise<{models:Record<string,T.Object3D>, tex:Record<string,{diff:T.Texture,nor:T.Texture,rough:T.Texture}>, mean:Record<string,string>}>}
 */
export async function loadAssets(look) {
  const { models, tex } = assetNames(look);
  const [mean, ms, ts] = await Promise.all([loadManifest(), Promise.all(models.map(loadModel)), Promise.all(tex.map(loadTex))]);
  return { mean, models: Object.fromEntries(models.map((n, i) => [n, ms[i]])), tex: Object.fromEntries(tex.map((n, i) => [n, ts[i]])) };
}

async function loadHomeAssetBatches(names, size, load, isCurrent) {
  const entries = [];
  for (let offset = 0; offset < names.length && isCurrent(); offset += size) {
    const batch = names.slice(offset, offset + size);
    const results = await Promise.allSettled(batch.map(load));
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') entries.push([batch[index], result.value]);
    });
  }
  return Object.fromEntries(entries);
}

let homeModelLoads = Promise.resolve();

/** Fetch shared assets for all overview rooms. A missing asset leaves just that piece on its drawn fallback. */
export async function loadHomeAssets(looks, catalogModels, libraryIds, library, isCurrent) {
  const needs = looks.map(assetNames);
  // Overviews keep the floor furniture and omit hanging lamps. Load the walls and floors before upholstery.
  const lamps = new Set(looks.map(look => look.pendantModel));
  const models = [...new Set([...catalogModels, ...needs.flatMap(look => look.models)])].filter(name => !lamps.has(name));
  const textures = [...new Set([
    ...looks.flatMap(look => [look.floorTex, look.wallTex]), ...needs.flatMap(look => look.tex),
  ].filter(Boolean))];
  // One queue for overview GLBs keeps a quick close and reopen from starting a second decode batch.
  const modelBatch = homeModelLoads.then(async () => {
    // Trial products load fitted to their records (AD-074), the same as in the single-room view.
    const catalog = new Set(catalogModels);
    const foundModels = await loadHomeAssetBatches(models, 2, name => catalog.has(name) ? loadCatalogModel(name) : loadModel(name), isCurrent);
    const libraryModels = await loadHomeAssetBatches(libraryIds, 2, library.load, isCurrent);
    return {models:foundModels, library:libraryModels};
  });
  homeModelLoads = modelBatch.then(() => {}, () => {});
  const [mean, foundModels, tex] = await Promise.all([
    loadManifest().catch(() => ({})), modelBatch, loadHomeAssetBatches(textures, 4, loadTex, isCurrent),
  ]);
  return {mean, ...foundModels, tex};
}

/* ---------------- furniture keys ---------------- */
// Every piece the homeowner can point at is one Group ("pivot") named by its key, centred on its footprint
// and turned by its `turn`, so the live view can select, move, turn and hide it without rebuilding the room.
const LOOSE = ['sofa', 'table', 'chair', 'rug', 'sideboard', 'lamp', 'sidetable', 'plant', 'pendant', 'bed', 'nightA', 'nightB'];
// footprints for pieces the layout places by centre only (metres)
const POINT_SIZE = { lamp: 0.44, sidetable: 0.46, plant: 0.5, pendant: 0.44 };
const QUARTER = Math.PI / 2;
const oddTurn = (turn) => Math.abs(Math.round((turn ?? 0) / QUARTER)) % 2 === 1;

/** Keys for `layout.fixtures` when roomLayout has not tagged them: dining chairs `dchair:0…`, otherwise `t`, then `t:1`, `t:2`… */
export function fixtureKeys(fixtures = []) {
  const seen = {};
  return fixtures.map((f) => {
    if (!f) return null;
    if (f.key) return f.key;
    const n = seen[f.t] = (seen[f.t] ?? -1) + 1;
    return f.t === 'dchair' || n ? `${f.t}:${n}` : f.t;
  });
}

/**
 * Every keyed piece of a roomLayout(...) result: key → {x, z, sx, sz, turn, …}. Shared by the scene (what to
 * group) and the live view (what changed), so both agree on names and footprints. `sx`/`sz` are the footprint
 * as it stands (already swapped by an odd quarter `turn`); `hanging` and `wall` pieces cannot be picked.
 */
export function pieceItems({ layout, room }) {
  const out = {};
  const take = (key, it, extra) => {
    if (!it) return;
    const k = it.key ?? key;
    out[k] = { ...it, key: k, sx: it.sx ?? POINT_SIZE[key] ?? 0.5, sz: it.sz ?? POINT_SIZE[key] ?? 0.5, turn: it.turn ?? 0, ...extra };
  };
  for (const key of LOOSE) take(key, layout[key], key === 'pendant' ? { hanging: true } : undefined);
  const keys = fixtureKeys(layout.fixtures);
  (layout.fixtures ?? []).forEach((f, i) => take(keys[i], f, f?.t === 'upper' ? { hanging: true } : undefined));
  for (const p of [...(layout.own ?? []), ...(layout.added ?? [])]) take(p.key, p);
  const host = layout.sofa ?? (layout.bed?.bunk ? null : layout.bed);
  if (host && room) out.art = { key: 'art', x: -room.w / 2 + 0.04, z: host.z, sx: 0.06, sz: 0.98, turn: 0, wall: true };
  return out;
}

/** The same piece before its turn: builders draw every piece in its base orientation. */
const unturned = (it) => (it && oddTurn(it.turn) && it.sx != null ? { ...it, sx: it.sz, sz: it.sx } : it);

/* ---------------- the room ---------------- */
/**
 * @param {object} look one entry of STYLES (colours and material kinds)
 * @param {{closed?:boolean, pathtrace?:boolean, assets?:object, size?:{w:number,d:number,h:number}}} opts
 *   size: room size in metres (see roomSize in layout.js); furniture stays wall-anchored.
 *   closed: four walls + ceiling (camera inside, for stills); otherwise a cut-away for orbiting.
 *   pathtrace: lighting tuned for the path tracer (area lights instead of fill tricks).
 *   assets: result of loadAssets(look). Without it the room falls back to hand-built furniture and painted textures.
 *   geometry: roomLayout(size) when the caller already has it (the live view does, to diff later edits).
 *   furnitureOnly: the whole-home view already draws its own shell and only needs the keyed furniture.
 *   cut: the whole-home view's wall height (CUT_HEIGHT); wardrobes, bookshelves and shower screens are built no taller,
 *     so they do not rise above the cut walls as white blocks or cast a shower head's shadow outside the home.
 * Returns `pieces`: key → pivot Group for every piece in pieceItems(geometry).
 */
export function buildScene(look, { closed = false, pathtrace = false, assets: A = null, size = DEFAULT_ROOM, geometry, softDaylight = false, quietOak = false, windowBloom = false, furnitureOnly = false, cut = Infinity } = {}) {
  seed = 97;
  useRoom(size, geometry);
  const ITEMS = pieceItems({ layout: LAYOUT, room: ROOM });
  LAYOUT = { ...LAYOUT, ...Object.fromEntries(LOOSE.map((k) => [k, unturned(LAYOUT[k])])),
    fixtures: LAYOUT.fixtures?.map(unturned), own: LAYOUT.own?.map(unturned), added: LAYOUT.added?.map(unturned) };
  const FIXTURE_KEYS = fixtureKeys(LAYOUT.fixtures);
  const scene = new T.Scene();
  const owned = new Set();
  // Everything `build` adds to the scene becomes one pivot at the piece's footprint centre, turned by its `turn`.
  const pieces = new Map();
  const keyed = (key, build) => {
    const it = ITEMS[key], from = scene.children.length;
    const result = build();
    if (!it || pieces.has(key)) return result;
    const pivot = new T.Group();
    pivot.name = key;
    pivot.position.set(it.x, 0, it.z);
    for (const child of scene.children.slice(from)) { child.position.sub(pivot.position); pivot.add(child); }
    pivot.rotation.y = it.turn;
    pivot.userData = { key, item: it };
    scene.add(pivot);
    pieces.set(key, pivot);
    return result;
  };
  const tex = (t) => { owned.add(t); return t; };
  const std = (o) => new T.MeshStandardMaterial({ roughness: 0.8, ...o });
  const put = (parent, geo, mat, [x, y, z] = [0, 0, 0], { rot, cast = true, receive = true, scale } = {}) => {
    const m = new T.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rot) m.rotation.set(...rot);
    if (scale) m.scale.set(...scale);
    m.castShadow = cast; m.receiveShadow = receive;
    parent.add(m);
    return m;
  };
  const add = (geo, mat, pos, o) => put(scene, geo, mat, pos, o);
  const group = (x, y, z, ry = 0) => { const g = new T.Group(); g.position.set(x, y, z); g.rotation.y = ry; scene.add(g); return g; };
  const { w, d, h } = ROOM;
  // real material: scanned diffuse / normal / roughness, tinted so its average colour matches `tint`
  const pbr = (name, tint, o = {}) => {
    const t = A.tex[name], c = new T.Color('#ffffff');
    if (tint) { const want = new T.Color(tint), mean = new T.Color(A.mean[name]); c.setRGB(Math.min(2.2, want.r / Math.max(mean.r, 0.02)), Math.min(2.2, want.g / Math.max(mean.g, 0.02)), Math.min(2.2, want.b / Math.max(mean.b, 0.02))); }
    // Without its roughness map (phones) a finish takes its table constant, unless the caller sets one.
    return std({ map: t.diff, normalMap: t.nor, roughnessMap: t.rough, roughness: t.rough ? 1 : finishRoughness(name) ?? 0.8, color: c, ...o, ...(t.rough ? {} : { roughnessMap: null }) });
  };
  const has = (n) => Boolean(A && n && (A.tex[n] || A.models[n]));
  // scanned model, dropped on the floor (or at height y) with its footprint centred on x/z
  const place = (name, x, z, { ry = 0, scale = 1, y = 0, hang = false } = {}) => {
    const g = A.models[name].clone(true);
    g.scale.setScalar(scale); g.rotation.y = ry; g.position.set(0, 0, 0); g.updateMatrixWorld(true);
    const b = new T.Box3().setFromObject(g), c = b.getCenter(new T.Vector3());
    // 吊著的東西：垂到離地約 2 公尺（天花板不夠高就貼著天花），由呼叫端補上吊線
    const top = hang ? y - Math.min(1, Math.max(0, y - 2.0 - (b.max.y - b.min.y))) : 0;
    g.position.set(x - c.x, hang ? top - b.max.y : y - b.min.y, z - c.z);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.shared = true; } });
    scene.add(g);
    return b.translate(g.position);
  };

  /* materials */
  const metal = std({ color: look.metal ?? '#2b2621', roughness: 0.35, metalness: 0.85 });
  const brass = std({ color: '#b48a4e', roughness: 0.3, metalness: 1 });
  const white = std({ color: '#f3f0ea', roughness: 0.6 });
  const floorFinish = () => {
    if (quietOak && !look.proposalFloor) {
      const oak = planks('#dfc8a6', {rows:4, vary:0.042, seam:0.15});
      return std({map:tex(oak.map), bumpMap:tex(oak.bump), bumpScale:0.025, roughness:0.68});
    }
    if (has(look.floorTex)) return pbr(look.floorTex, look.floor, { envMapIntensity: 0.6 });
    if (look.floorType === 'carpet') {
      const carpet = fabric(look.floor);
      return std({map:tex(carpet.map), bumpMap:tex(carpet.bump), bumpScale:0.05, roughness:0.98});
    }
    if (look.floorType === 'tile') return std({map:tex(tiles(look.floor)), roughness:0.58});
    if (look.floorType === 'concrete') return std({ map: tex(concrete(look.floor)), roughness: 0.45, metalness: 0 });
    const p = planks(look.floor);
    return std({ map: tex(p.map), bumpMap: tex(p.bump), bumpScale: 0.6, roughness: 0.42 });
  };
  const floorMat = furnitureOnly ? null : floorFinish();
  const wallFinish = () => {
    if (quietOak && !look.proposalWall) return std({color:'#f2efe9', roughness:0.98});
    if (has(look.wallTex)) return pbr(look.wallTex, look.wall);
    const surface = look.wallType === 'tile' ? tiles(look.wall)
      : look.wallType === 'concrete' ? concrete(look.wall, 512) : plaster(look.wall);
    return std({map:tex(surface), roughness:0.92});
  };
  const wallMat = furnitureOnly ? null : wallFinish();
  const woodTone = (hex) => { const p = planks(hex, { rows: 2, size: 512, vary: 0.04, joints: false }); p.bump.dispose(); p.map.rotation = Math.PI / 2; return std({ map: tex(p.map), roughness: 0.5 }); };
  // A style palette's wood is baked in its colour, so tinting it to that colour keeps it there (ratio ≈ 1) and
  // a recolour from the editor still moves it; the classic looks keep their scans untinted.
  const palette = Boolean(look.paletteVersion);
  const cabinetMat = quietOak ? woodTone('#dcc5a5') : has(look.cabinetTex) ? pbr(look.cabinetTex, palette ? look.cabinet : null, { roughness: 0.75 }) : look.cabinetWood ? woodTone(look.cabinet) : std({ color: look.cabinet, roughness: 0.55 });
  const accentWood = quietOak ? woodTone('#c09c74') : has(look.woodTex) ? pbr(look.woodTex, palette ? look.woodAccent : null, { roughness: 0.8 }) : has(look.cabinetTex) ? cabinetMat : woodTone(look.woodAccent ?? look.cabinet);
  const upholsteryColor = quietOak && look.sofa === '#d5c7af' ? '#e8e1d5' : look.sofa;
  const fab = has(look.sofaTex) && !quietOak ? null : fabric(upholsteryColor, look.fabric ?? 'linen');
  const sofaMat = !fab ? pbr(look.sofaTex, look.sofa, look.fabric === 'leather' ? { roughness: 0.75, envMapIntensity: 0.6 } : { roughnessMap: null, roughness: 1, envMapIntensity: 0.25 }) : std({ map: tex(fab.map), bumpMap: tex(fab.bump), bumpScale: quietOak ? 0.035 : 0.4, roughness: look.fabric === 'leather' ? 0.48 : 0.95, ...(look.fabric === 'velvet' ? { sheen: 1 } : {}) });
  const pillowA = std({ map: tex(fabric(mix(look.accent, '#ffffff', 0.15)).map), roughness: 1 });
  // A palette names its second cushion colour; the classic looks derive it from the rug.
  const pillowB = std({ map: tex(fabric(look.pillow ?? mix(look.rug ?? '#e8e0d2', '#ffffff', 0.1)).map), roughness: 1 });
  // A palette's duvet is its own bed fabric; the classic looks use the second cushion.
  const duvetMat = !look.bed ? pillowB : has(look.bedTex) && !quietOak ? pbr(look.bedTex, look.bed, { roughnessMap: null, roughness: 1, envMapIntensity: 0.25 }) : std({ map: tex(fabric(look.bed).map), roughness: 1 });

  /* what a recolour acts on: a piece's fabric before its wood, metal or stone (see room3d.js materialTargets) */
  const role = (m, r) => { m.userData.role ??= r; return m; };
  role(sofaMat, 'fabric'); role(pillowA, 'pillow'); role(pillowB, 'pillow'); role(duvetMat, 'pillow'); role(accentWood, 'wood'); role(cabinetMat, 'cabinet');
  role(metal, 'metal'); role(brass, 'metal'); role(white, 'paint');
  // Surfaces the homeowner can point at carry userData.surface; each has its own material, so one wall can change alone.
  const tag = (mesh, target) => { mesh.userData.surface = target; return mesh; };
  const wallFor = wallMat ? { north: role(wallMat, 'wall'), west: wallMat.clone(), east: wallMat.clone(), south: wallMat.clone() } : null;
  const doorMat = cabinetMat.clone(), handleMat = brass.clone();
  const ceilingMat = role(std({ color: '#f4f2ee', roughness: 0.95, ...(softDaylight ? { emissive: '#e4dece', emissiveIntensity: 0.25 } : {}) }), 'paint');

  // HomeModel rooms (size.shape, not legacy) get their real walls and openings; everything else keeps this exact code
  const SHAPE = !furnitureOnly && usesShape(size) ? frameShape(size.shape, shapeRoomId(size)) : null;
  const glbShell = !furnitureOnly && Object.hasOwn(roomRegistry, size.roomRef) ? roomRegistry[size.roomRef].layout : null;
  const shellWalls = new Map();
  let shell = null, windowGlow, windowNight, glowHalo;
  const { x0, x1, y0, y1 } = WINDOW;
  if (SHAPE) {
    const frameMat = std({ color: look.frame ?? '#34312d', roughness: 0.4, metalness: 0.6 });
    const wallClone = () => { const m = wallMat.clone(); m.userData = { ...wallMat.userData, role: 'wall' }; return m; };
    shell = buildShell(scene, SHAPE, { h, closed, floorTile: A ? 2.4 : 1.2, mats: {
      wall: wallClone, floor: role(floorMat, 'floor'), ceiling: ceilingMat,
      skirt: std({ color: look.skirting ?? '#f1ede6', roughness: 0.6 }), frame: frameMat,
      sill: std({ color: look.sill ?? '#e9e5dd', roughness: 0.35 }),
      glass: pathtrace ? null : new T.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.02, transparent: true, opacity: 0.12, metalness: 0, envMapIntensity: 1.4 }),
      view: std({ color: '#000', emissive: '#ffffff', emissiveMap: tex(viewTexture()), emissiveIntensity: pathtrace ? 2.2 : 1 }),
      door: accentWood, column: wallClone,
    } });
    const mw = shell.mainWindow;
    if (mw && !LAYOUT.noCurtain) {
      // sheer curtains bunched at both sides of the main window, on a track (as on the legacy back wall)
      const sheer = std({ color: '#fbfaf6', roughness: 1, transparent: true, opacity: 0.62, side: T.DoubleSide });
      // they hang in the window wall's group, so the cut-away hides them with their wall
      const wallGroup = shell.walls.find((x) => x.id === mw.wall).group;
      const cg = new T.Group(), ch = mw.head - 0.02 + 0.2, off = mw.thickness / 2 + 0.11, side = mw.roomFace === 'left' ? -1 : 1;
      cg.position.set(mw.offset, 0, side * off);
      put(cg, folds(0.75, ch, 0.035, 7), sheer, [-mw.width / 2 + 0.18, ch / 2 + 0.02, 0], { cast: false });
      put(cg, folds(0.6, ch, 0.035, 6), sheer, [mw.width / 2 - 0.12, ch / 2 + 0.02, 0], { cast: false });
      put(cg, new T.BoxGeometry(mw.width + 0.6, 0.025, 0.04), white, [0, ch + 0.035, 0], { cast: false });
      wallGroup.add(cg);
    }
  } else if (glbShell) {
    if (A?.roomShell) {
      const model = A.roomShell.clone(true);
      model.traverse(part => {
        const id = part.userData.componentId;
        if (id) shellWalls.set(id, part);
        if (part.isMesh) { part.castShadow = id !== 'floor'; part.receiveShadow = true; part.userData.shared = true; }
      });
      scene.add(model);
    }
  } else if (!furnitureOnly) {
  /* shell: floor, walls (window opening is real so sunlight falls through it), skirting */
  tag(add(scaleUV(new T.BoxGeometry(w, 0.1, d), w / (A ? 2.4 : 1.2), d / (A ? 2.4 : 1.2)), role(floorMat, 'floor'), [0, -0.05, 0], { cast: false }), 'floor');
  const T_W = 0.12, bz = -d / 2 - T_W / 2;
  const wallPiece = (pw, ph, px, py) => tag(add(worldBox(pw, ph, T_W, 1.6), wallFor.north, [px, py, bz]), 'wall:north');
  wallPiece(x0 + w / 2, h, (-w / 2 + x0) / 2, h / 2);
  wallPiece(w / 2 - x1, h, (x1 + w / 2) / 2, h / 2);
  if (y0 > 0) wallPiece(x1 - x0, y0, (x0 + x1) / 2, y0 / 2);
  if (!WINDOW.none) wallPiece(x1 - x0, h - y1, (x0 + x1) / 2, (h + y1) / 2);
  tag(add(worldBox(T_W, h, d + T_W, 1.6), wallFor.west, [-w / 2 - T_W / 2, h / 2, -T_W / 2]), 'wall:west');
  if (size.reference && !closed) {
    const {start, end} = roomEntry(d, size.openKitchen);
    // Keep the cutaway open for viewing, with low wall sections showing the actual entry location.
    for (const [a, b] of [[-d / 2, start], [end, d / 2]]) {
      tag(add(new T.BoxGeometry(T_W, 0.12, b - a), wallFor.east, [w / 2 + T_W / 2, 0.06, (a + b) / 2]), 'wall:east');
    }
    tag(add(new T.BoxGeometry(w + T_W, 0.12, T_W), wallFor.south, [T_W / 2, 0.06, d / 2 + T_W / 2]), 'wall:south');
  }
  if (closed) {
    if (size.reference) {
      const {start, end} = roomEntry(d, size.openKitchen);
      for (const [a, b] of [[-d / 2, start], [end, d / 2]]) {
        tag(add(worldBox(T_W, h, b - a, 1.6), wallFor.east, [w / 2 + T_W / 2, h / 2, (a + b) / 2]), 'wall:east');
      }
      const header = Math.min(0.35, h - 1.7);
      tag(add(worldBox(T_W, header, end - start, 1.6), wallFor.east, [w / 2 + T_W / 2, h - header / 2, (start + end) / 2]), 'wall:east');
    } else {
      tag(add(worldBox(T_W, h, d + T_W * 2, 1.6), wallFor.east, [w / 2 + T_W / 2, h / 2, 0]), 'wall:east');
    }
    tag(add(worldBox(w, h, T_W, 1.6), wallFor.south, [0, h / 2, d / 2 + T_W / 2]), 'wall:south');
    tag(add(new T.BoxGeometry(w + 0.3, 0.1, d + 0.3), ceilingMat, [0, h + 0.05, 0], { cast: true }), 'ceiling');
    // recessed downlights
    for (const [lx, lz] of [[-1.3, -0.7], [-1.3, 1.2], [0.6, -0.7], [0.6, 1.2], [1.9, 0.3]]) {
      if (Math.abs(lx) >= w / 2 || Math.abs(lz) >= d / 2) continue;
      add(new T.CylinderGeometry(0.06, 0.06, 0.01, 24), white, [lx, h - 0.004, lz], { cast: false });
      add(new T.CircleGeometry(0.045, 24), std({ color: '#000', emissive: '#fff1d8', emissiveIntensity: pathtrace ? 3 : 2 }), [lx, h - 0.011, lz], { rot: [Math.PI / 2, 0, 0], cast: false });
    }
  }
  if (!closed && !pathtrace) {
    // the cut ceiling, shown as a thin edge along the two standing walls: what you point at to change the ceiling
    const lip = Math.min(0.32, w / 6, d / 6), thick = 0.06;
    tag(add(new T.BoxGeometry(w + T_W, thick, lip + T_W), ceilingMat, [T_W / 2 - T_W / 2, h + thick / 2, -d / 2 - T_W + (lip + T_W) / 2], { cast: false }), 'ceiling');
    tag(add(new T.BoxGeometry(lip + T_W, thick, d - lip), ceilingMat, [-w / 2 - T_W + (lip + T_W) / 2, h + thick / 2, lip / 2], { cast: false }), 'ceiling');
  }
  const skirt = std({ color: look.skirting ?? '#f1ede6', roughness: 0.6 });
  add(new T.BoxGeometry(x0 + w / 2, 0.08, 0.015), skirt, [(-w / 2 + x0) / 2, 0.04, -d / 2 + 0.0075], { cast: false });
  add(new T.BoxGeometry(w / 2 - x1, 0.08, 0.015), skirt, [(x1 + w / 2) / 2, 0.04, -d / 2 + 0.0075], { cast: false });
  add(new T.BoxGeometry(0.015, 0.08, d), skirt, [-w / 2 + 0.0075, 0.04, 0], { cast: false });

  /* window: frame, mullion, sill, glass (live only), view outside */
  const fz = -d / 2 - 0.02, fw = 0.05;
  if (!WINDOW.passage && !WINDOW.none) {
    const frame = std({ color: look.frame ?? '#34312d', roughness: 0.4, metalness: 0.6 });
    add(new T.BoxGeometry(x1 - x0, fw, 0.07), frame, [(x0 + x1) / 2, y0 + fw / 2, fz]);
    add(new T.BoxGeometry(x1 - x0, fw, 0.07), frame, [(x0 + x1) / 2, y1 - fw / 2, fz]);
    for (const fx of [x0 + fw / 2, (x0 + x1) / 2, x1 - fw / 2]) add(new T.BoxGeometry(fw, y1 - y0, 0.07), frame, [fx, (y0 + y1) / 2, fz]);
    const crossbar = Math.min(2.05, y1 - 0.15);
    add(new T.BoxGeometry(x1 - x0 - 0.1, 0.035, 0.07), frame, [(x0 + x1) / 2, crossbar, fz]);
    if (y0 > 0) add(new T.BoxGeometry(x1 - x0 + 0.08, 0.03, 0.2), std({ color: look.sill ?? '#e9e5dd', roughness: 0.35 }), [(x0 + x1) / 2, y0 - 0.015, -d / 2 - 0.02]);
    if (!pathtrace) {
      add(new T.PlaneGeometry(x1 - x0, y1 - y0), new T.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.02, transparent: true, opacity: 0.12, metalness: 0, envMapIntensity: 1.4 }),
        [(x0 + x1) / 2, (y0 + y1) / 2, fz], { cast: false, receive: false });
    }
  }
  // the view outside: in the cut-away it sits right behind the opening so it can never show past the wall
  const vw = closed ? 9 : x1 - x0, vh = closed ? 5.5 : y1 - y0;
  if (!WINDOW.passage && !WINDOW.none) {
    if (softDaylight) {
      const material = fabric('#eee9df', 'linen', 256);
      const night = canvas(64);
      const context = night.getContext('2d');
      const gradient = context.createLinearGradient(0, 0, 36, 64);
      gradient.addColorStop(0, '#2a2723');
      gradient.addColorStop(1, '#1f1d1a');
      context.fillStyle = gradient;
      context.fillRect(0, 0, 64, 64);
      windowNight = tex(toTexture(night));
      windowGlow = std({color:'#f2eee6', map:tex(material.map), bumpMap:tex(material.bump), bumpScale:0.014,
        roughness:1, emissive:'#f6ede2', emissiveIntensity:0.85});
      add(folds(x1 - x0, y1 - y0, 0.012, 15, 96), windowGlow,
        [(x0 + x1) / 2, (y0 + y1) / 2, -d / 2 + 0.055], {cast:false});
      if (windowBloom) {
        const halo = canvas(128);
        const ctx = halo.getContext('2d');
        const gradient = ctx.createRadialGradient(64, 64, 16, 64, 64, 64);
        gradient.addColorStop(0, '#fff');
        gradient.addColorStop(1, '#ffffff00');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 128, 128);
        glowHalo = new T.Mesh(new T.PlaneGeometry((x1 - x0) * 1.2, (y1 - y0) * 1.15),
          new T.MeshBasicMaterial({map:tex(toTexture(halo)), color:'#f6ede2',
            transparent:true, depthWrite:false, blending:T.AdditiveBlending}));
        glowHalo.position.set((x0 + x1) / 2, (y0 + y1) / 2, -d / 2 + 0.11);
        scene.add(glowHalo);
      }
    } else {
      add(new T.PlaneGeometry(vw, vh), std({color:'#000', emissive:'#ffffff', emissiveMap:tex(viewTexture()), emissiveIntensity:pathtrace ? 2.2 : 1}),
        [(x0 + x1) / 2, closed ? 1.6 : (y0 + y1) / 2, -d / 2 - (closed ? 1.4 : 0.1)], {cast:false, receive:false});
    }
  }

  /* sheer curtains, bunched at both sides, on a slim track (not in kitchens and bathrooms) */
  if (!LAYOUT.noCurtain && !WINDOW.passage && !WINDOW.none) {
  const sheer = std({ color: '#fbfaf6', roughness: 1, transparent: true, opacity: 0.62, side: T.DoubleSide });
  const ch = y1 - 0.02 + 0.2;
  add(folds(0.75, ch, 0.035, 7), sheer, [x0 + 0.18, ch / 2 + 0.02, -d / 2 + 0.11], { cast: false });
  add(folds(0.6, ch, 0.035, 6), sheer, [x1 - 0.12, ch / 2 + 0.02, -d / 2 + 0.11], { cast: false });
  add(new T.BoxGeometry(x1 - x0 + 0.6, 0.025, 0.04), white, [(x0 + x1) / 2, ch + 0.035, -d / 2 + 0.1], { cast: false });
  }
  }   // end of the legacy shell

  /* built-in storage wall: two full-height bays + a lit open niche */
  if (!furnitureOnly && !glbShell && !LAYOUT.noCabinet) {
    const { x0: cx0, x1: cx1, depth } = CABINET;
    const cw = cx1 - cx0, cz = -d / 2 + depth / 2, top = h;
    const bay = cw / 3, g = 0.004, front = -d / 2 + depth + 0.01, carcass = std({ color: quietOak ? '#cbb292' : mix(look.cabinet, '#000', 0.08), roughness: 0.7 });
    role(carcass, 'carcass');   // follows the doors' finish, a shade darker
    for (const i of [0, 2]) tag(add(new T.BoxGeometry(bay, top, depth - 0.02), carcass, [cx0 + bay * (i + 0.5), top / 2, cz - 0.01]), 'cabinet:door');
    tag(add(new T.BoxGeometry(bay, 0.88, depth - 0.02), carcass, [cx0 + bay * 1.5, 0.44, cz - 0.01]), 'cabinet:door');
    tag(add(new T.BoxGeometry(bay, top - 1.8, depth - 0.02), carcass, [cx0 + bay * 1.5, (top + 1.8) / 2, cz - 0.01]), 'cabinet:door');
    const door = (bx, by, bw, bh) => tag(add(has(look.cabinetTex) ? worldBox(bw - g * 2, bh - g * 2, 0.02, 1.3) : soft(bw - g * 2, bh - g * 2, 0.02, 0.004, 1), doorMat, [bx, by, front]), 'cabinet:door');
    for (const i of [0, 2]) { const bx = cx0 + bay * (i + 0.5); door(bx, 0.09 + (top - 0.18) / 2, bay, top - 0.18); }
    const mx = cx0 + bay * 1.5;
    door(mx, 0.08 + 0.4, bay, 0.8);
    door(mx, (1.8 + top) / 2 + 0.04, bay, top - 1.8 - 0.08);
    add(new T.BoxGeometry(cw, 0.08, 0.02), std({ color: '#2a2622', roughness: 0.9 }), [cx0 + cw / 2, 0.04, front - 0.03], { cast: false });
    // niche (0.88..1.8): back panel in accent wood, shelf, LED strip, books, vase
    add(new T.BoxGeometry(bay - 0.02, 0.92, 0.01), accentWood, [mx, 1.34, -d / 2 + 0.02]);
    tag(add(new T.BoxGeometry(bay - 0.02, 0.025, depth - 0.04), role(cabinetMat.clone(), 'cabinet'), [mx, 1.33, cz]), 'cabinet:top');
    add(new T.BoxGeometry(bay - 0.06, 0.008, 0.012), std({ color: '#000', emissive: '#ffd9a0', emissiveIntensity: 3 }), [mx, 1.785, front - 0.05], { cast: false });
    books(scene, add, mx - 0.12, 0.88, cz, 7, look);
    vase(add, std({ color: look.ceramic ?? '#e9e2d6', roughness: 0.35 }), mx + 0.12, 1.345, cz, 0.7);
    books(scene, add, mx - 0.05, 1.345, cz, 5, look);
    if (look.handles) for (const bx of [cx0 + bay - 0.03, cx0 + bay * 2 + 0.03]) tag(add(new T.BoxGeometry(0.012, 0.32, 0.02), handleMat, [bx, 1.05, front + 0.02]), 'cabinet:handle');
  }

  /* low sideboard under the window (left out when the window wall is too short) */
  keyed('sideboard', () => {
  if (!LAYOUT.sideboard) { /* nothing */ } else if (!size.reference && has('modern_wooden_cabinet')) {
    const L = LAYOUT.sideboard, b = place('modern_wooden_cabinet', L.x, -d / 2 + 0.24, { scale: 0.68 });
    place('ceramic_vase_01', L.x - 0.55, -d / 2 + 0.24, { y: b.max.y, scale: 0.9 });
    place('potted_plant_04', L.x + 0.5, -d / 2 + 0.24, { y: b.max.y, scale: 1.1 });
    books(scene, add, L.x + 0.05, b.max.y, -d / 2 + 0.24, 4, look, true);
  } else {
    const L = LAYOUT.sideboard, sg = group(L.x, 0, -d / 2 + 0.2);
    put(sg, soft(L.sx, 0.36, L.sz, 0.012, 2), cabinetMat, [0, 0.29, 0]);
    for (let i = -3; i <= 3; i++) put(sg, new T.BoxGeometry(0.004, 0.3, 0.004), std({ color: '#000', roughness: 1, transparent: true, opacity: 0.3 }), [i * (L.sx / 8), 0.29, L.sz / 2 + 0.001], { cast: false });
    for (const lx of [-L.sx / 2 + 0.06, L.sx / 2 - 0.06]) for (const lz of [-0.13, 0.13]) put(sg, new T.CylinderGeometry(0.014, 0.01, 0.11, 10), metal, [lx, 0.055, lz]);
    vase((g, m, p, o) => put(sg, g, m, p, o), std({ color: look.accent, roughness: 0.3 }), -0.5, 0.47, 0, 1.05);
    const stems = std({ color: '#5b4a36', roughness: 0.9 });
    for (let i = 0; i < 4; i++) put(sg, new T.CylinderGeometry(0.003, 0.004, 0.7, 5), stems, [-0.5 + (i - 1.5) * 0.02, 0.92, 0], { rot: [0, 0, (i - 1.5) * 0.18] });
    books(sg, (g, m, p, o) => put(sg, g, m, p, o), 0.35, 0.47, 0, 4, look, true);
  }
  });

  /* rug */
  if (look.rug && LAYOUT.rug) keyed('rug', () => { const R = LAYOUT.rug; add(new T.BoxGeometry(R.sx, 0.012, R.sz), std({ map: tex(rugTexture(mix(look.rug, '#d9d0c2', 0.5), look.accent)), roughness: 1 }), [R.x, 0.006, R.z], { cast: false }); });

  /* sofa against the left wall, an armchair facing it (bedroom: a bed instead, the chair turns to the window) */
  const S = LAYOUT.sofa, C = LAYOUT.chair, B = LAYOUT.bed;
  const showCatalogFurniture = (item, slot) => {
    // The keyed() pivot owns the item's world turn; keep the model local to avoid rotating twice.
    const root = group(item.x, 0, item.z);
    const model = A?.models?.[item.productId];
    const dimensions = model?.userData?.extent;
    // LAYOUT already holds the piece before its turn (`unturned`): sx is the product's own width, sz its own depth.
    const localWidth = item.sx, localDepth = item.sz;
    if (model && dimensions?.x > 0 && dimensions.y > 0 && dimensions.z > 0) {
      const clone = model.clone(true);
      clone.scale.set(localWidth / dimensions.x, item.height / dimensions.y, localDepth / dimensions.z);
      clone.traverse(part => { if (part.isMesh) { part.castShadow = part.receiveShadow = true; part.userData.shared = true; } });
      root.add(clone);
      return;
    }
    if (slot === 'sofa') sofa(root, put, {L:localWidth, D:localDepth, seats:localWidth < 1.9 ? 2 : 3, mat:sofaMat, legs:look.legs, metal, wood:accentWood, pillows:[pillowA,pillowB]});
    else if (slot === 'chair') loungeChair(root, put, localWidth, localDepth, sofaMat, accentWood);
    else {
      const topY = Math.max(0.25, item.height - 0.08);
      put(root, new T.BoxGeometry(localWidth, 0.06, localDepth), accentWood, [0, topY, 0]);
      for (const x of [-localWidth / 2 + 0.06, localWidth / 2 - 0.06]) for (const z of [-localDepth / 2 + 0.06, localDepth / 2 - 0.06])
        put(root, new T.BoxGeometry(0.04, topY, 0.04), accentWood, [x, topY / 2, z]);
    }
  };
  keyed('sofa', () => {
    if (S?.curated) { showCatalogFurniture(S, 'sofa'); return; }
    if (S && quietOak) modularSofa(group(S.x, 0, S.z, Math.PI / 2), put, S.sz, S.sx, sofaMat, pillowB);
    else if (S) sofa(group(S.x, 0, S.z, Math.PI / 2), put, { L: S.sz, D: S.sx, seats: S.sz < 1.9 ? 2 : 3, mat: sofaMat, legs: look.legs, metal, wood: accentWood, pillows: [pillowA, pillowB], uv: has(look.sofaTex) ? 2.5 : 1 });
    // throw on the sofa arm
    if (S && !quietOak) add(soft(0.5, 0.05, 0.46, 0.02), pillowB, [S.x + 0.05, 0.665, S.z + S.sz / 2 - 0.12], { rot: [0, 0.1, 0.05] });
  });
  const chairRy = B ? Math.PI - 0.5 : Math.PI / 2 + 0.35;
  keyed('chair', () => {
  if (C?.curated) { showCatalogFurniture(C, 'chair'); return; }
  if (!C) { /* no room for an armchair */ } else if (!size.reference && has(look.chairModel)) place(look.chairModel, C.x, C.z, { ry: chairRy, scale: look.chairScale ?? 1 });
  else if (quietOak) {
    const textile = fabric(look.chairFabric === '#a64c42' ? '#a8482f' : look.chairFabric ?? look.sofa, 'linen');
    const upholstery = std({map:tex(textile.map),bumpMap:tex(textile.bump),bumpScale:0.06,roughness:0.98});
    loungeChair(group(C.x, 0, C.z, chairRy - Math.PI), put, C.sz, C.sx, upholstery, accentWood);
  } else sofa(group(C.x, 0, C.z, chairRy - Math.PI), put, { L: C.sz, D: C.sx, seats: 1, mat: look.chairFabric ? std({ map: tex(fabric(look.chairFabric).map), roughness: 0.95 }) : sofaMat, legs: look.legs, metal, wood: accentWood, pillows: [pillowB] });
  });
  if (B) {
    const linen = std({ map: tex(fabric(mix(look.wall, '#ffffff', 0.55)).map), roughness: 1 });
    const buildBed = B.bunk ? bunkBed : bed;
    keyed('bed', () => buildBed(group(B.x - B.sx / 2, 0, B.z), put, {
      L: B.sx, W: B.sz, head: sofaMat, wood: accentWood, linen, duvet: duvetMat, throwMat: pillowA, legs: look.legs, metal,
    }));
    for (const [name, n] of [['nightA', LAYOUT.nightA], ['nightB', LAYOUT.nightB]]) keyed(n?.key ?? name, () => {
      if (!n) return;
      let top = 0.5;
      if (!size.reference && has('side_table_01')) top = place('side_table_01', n.x, n.z, { scale: 0.9 }).max.y;
      else { add(soft(n.sx, 0.36, n.sz, 0.015), accentWood, [n.x, 0.32, n.z]); for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(new T.CylinderGeometry(0.014, 0.01, 0.14, 8), accentWood, [n.x + dx * 0.16, 0.07, n.z + dz * 0.16]); }
      // bedside lamp
      add(new T.CylinderGeometry(0.055, 0.07, 0.16, 20), std({ color: look.ceramic ?? '#e9e2d6', roughness: 0.35 }), [n.x, top + 0.08, n.z]);
      add(new T.CylinderGeometry(0.09, 0.12, 0.17, 32, 1, true), std({ color: '#f4ecdc', roughness: 1, side: T.DoubleSide, emissive: '#ffd59a', emissiveIntensity: pathtrace ? 0.6 : 0.4 }), [n.x, top + 0.26, n.z], { cast: false });
      const glow = new T.PointLight('#ffcf8f', 0.5, 2.5, 2); glow.position.set(n.x + 0.05, 0.85, n.z); scene.add(glow);
    });
  }

  /* dining, study, kitchen and bathroom pieces: simple built forms in the look's materials */
  {
    const stone = role(std({ map: tex(marble()), roughness: 0.25 }), 'stone'), ceramic = std({ color: '#f4f2ee', roughness: 0.22 }), steel = std({ color: '#c9ccce', roughness: 0.32, metalness: 0.9 });
    const glass = std({ color: '#dfeaec', roughness: 0.05, transparent: true, opacity: 0.22 });
    const legs = (g, sx, sz, top, mat = accentWood) => { for (const lx of [-sx / 2 + 0.06, sx / 2 - 0.06]) for (const lz of [-sz / 2 + 0.06, sz / 2 - 0.06]) put(g, new T.CylinderGeometry(0.022, 0.016, top, 10), mat, [lx, top / 2, lz]); };
    (LAYOUT.fixtures ?? []).forEach((f, i) => keyed(FIXTURE_KEYS[i], () => {
      const g = group(f.x, 0, f.z, f.ry ?? 0);
      if (f.t === 'dtable') { put(g, soft(f.sx, 0.045, f.sz, 0.015), accentWood, [0, 0.74, 0]); legs(g, f.sx - 0.16, f.sz - 0.16, 0.72); vase((ge, m, p2, o) => put(g, ge, m, p2, o), std({ color: look.accent, roughness: 0.3 }), 0, 0.765, 0, 0.9); }
      else if (f.t === 'dchair') { put(g, soft(0.42, 0.05, 0.42, 0.02), sofaMat, [0, 0.46, 0]); legs(g, 0.4, 0.4, 0.44); put(g, soft(0.42, 0.42, 0.04, 0.02), accentWood, [0, 0.7, -0.2], { rot: [-0.1, 0, 0] }); }
      else if (f.t === 'desk') { const [sx, sz] = f.ry ? [f.sz, f.sx] : [f.sx, f.sz]; put(g, soft(sx, 0.04, sz, 0.012), accentWood, [0, 0.74, 0]); legs(g, sx - 0.1, sz - 0.1, 0.72, metal); put(g, new T.BoxGeometry(0.03, 0.36, 0.56), std({ color: '#1c1c1e', roughness: 0.4 }), [-0.16, 1.02, 0]); put(g, new T.BoxGeometry(0.2, 0.02, 0.2), metal, [-0.16, 0.77, 0]); books(g, (ge, m, p2, o) => put(g, ge, m, p2, o), -0.1, 0.76, sz / 2 - 0.3, 4, look, true); }
      else if (f.t === 'petPerch') {
        put(g, soft(f.sx, 0.065, f.sz, 0.024), accentWood, [0, 0.0325, 0]);
        const post = std({color:'#b6a082',roughness:1});
        put(g, new T.CylinderGeometry(0.052,0.057,f.h-0.06,20), post, [0.09,(f.h-0.06)/2,0.09]);
        put(g, new T.CylinderGeometry(0.043,0.046,0.65,18), post, [-0.10,0.325,-0.12]);
        for (const [x,y,z,sx,sz] of [[-0.08,0.43,0.08,0.34,0.33],[0.07,0.77,-0.07,0.36,0.36],[0.025,f.h-0.025,0.025,0.43,0.42]]) {
          put(g, soft(sx,0.05,sz,0.02), sofaMat, [x,y,z]);
        }
      }
      else if (f.t === 'storageWall') {
        const panel = (sx,sy,sz,x,y,z,mat = accentWood) => put(g,new T.BoxGeometry(sx,sy,sz),mat,[x,y,z]);
        const t = 0.025, rear = f.sx/2-t/2, front = -rear;
        panel(t,f.h,f.sz,rear,f.h/2,0);
        for (const z of [-f.sz/2+t/2,0,f.sz/2-t/2]) panel(f.sx,f.h,t,0,f.h/2,z);
        for (const y of [t/2,0.64,1.07,1.50,f.h-t/2]) panel(f.sx,t,f.sz,0,y,0);
        for (const side of [-1,1]) {
          panel(t,0.60,f.sz/2-0.04,front,0.32,side*f.sz/4,doorMat);
          panel(0.016,0.11,0.018,front-0.012,0.49,side*0.13,handleMat);
          books(g,(geo,mat,pos,opt) => put(g,geo,mat,pos,opt),0.035,1.085,side*f.sz/4-0.20,4,look);
        }
      }
      else if (f.t === 'counter') {
        // variant 0 人造石: one flat, even pale tone. Variant 1 石英石: grey with white and charcoal grains (#188).
        // The grains repeat about every 60 cm, so a long counter is not stretched.
        const quartz = f.variant === 1 && tex(speckle());
        if (quartz) quartz.repeat.set(Math.max(1, f.sx / 0.6), Math.max(1, f.sz / 0.6));
        const top = quartz ? role(std({ map: quartz, color: '#aaa59d', roughness: 0.18 }), 'stone') : role(std({ color: '#efede8', roughness: 0.32 }), 'stone');
        if (quartz) top.userData.pattern = true;
        tag(put(g, new T.BoxGeometry(f.sx - 0.04, 0.78, f.sz), doorMat, [-0.02, 0.49, 0]), 'cabinet:door'); put(g, new T.BoxGeometry(f.sx - 0.1, 0.1, f.sz), std({ color: '#2a2622', roughness: 0.9 }), [-0.05, 0.05, 0]);
        tag(put(g, new T.BoxGeometry(f.sx, 0.04, f.sz), top, [0, 0.9, 0]), 'cabinet:top');
        for (let z = -f.sz / 2 + 0.3; z < f.sz / 2 - 0.1; z += 0.6) tag(put(g, new T.BoxGeometry(0.02, 0.014, 0.16), handleMat, [f.sx / 2 - 0.012, 0.8, z]), 'cabinet:handle');
        put(g, new T.BoxGeometry(0.4, 0.012, 0.56), steel, [0, 0.922, -f.sz / 2 + 0.55]); put(g, new T.CylinderGeometry(0.012, 0.012, 0.24, 10), steel, [-0.2, 1.04, -f.sz / 2 + 0.55]);   // 水槽與龍頭
        put(g, new T.BoxGeometry(0.5, 0.012, 0.56), std({ color: '#141414', roughness: 0.15 }), [0, 0.922, f.sz / 2 - 0.55]);                                                    // 爐具
        for (let z = -f.sz / 2 + 0.6; z < f.sz / 2 - 0.05; z += 0.6) put(g, new T.BoxGeometry(0.006, 0.76, 0.006), std({ color: '#000', transparent: true, opacity: 0.35 }), [f.sx / 2 - 0.018, 0.49, z], { cast: false });
      } else if (f.t === 'upper') {
        tag(put(g, new T.BoxGeometry(f.sx, 0.7, f.sz), doorMat, [0, 1.85, 0]), 'cabinet:door');
        for (let z = -f.sz / 2 + 0.3; z < f.sz / 2 - 0.1; z += 0.6) tag(put(g, new T.BoxGeometry(0.02, 0.014, 0.16), handleMat, [f.sx / 2 + 0.008, 1.55, z]), 'cabinet:handle'); put(g, new T.BoxGeometry(f.sx - 0.06, 0.008, f.sz - 0.1), std({ color: '#000', emissive: '#ffe1b0', emissiveIntensity: 2.5 }), [0.02, 1.495, 0], { cast: false }); }
      else if (f.t === 'island') {
        tag(put(g, new T.BoxGeometry(f.sx - 0.05, 0.86, f.sz - 0.05), doorMat, [0, 0.43, 0]), 'cabinet:door');
        tag(put(g, soft(f.sx, 0.05, f.sz, 0.013), stone, [0, 0.885, 0]), 'cabinet:top');
      }
      else if (f.t === 'wardrobe') {
        // IKEA-style two- or three-door wardrobe (PAX-like, 2.01 m): white carcass, light-oak handles, dark door seams
        const doors = Math.max(2, Math.round(f.sz / 0.5)), dark = std({ color: '#3a352f', roughness: 0.9 });
        const bh = Math.min(1.94, cut - 0.07), less = 1.94 - bh;   // body height: capped at the whole-home cut
        put(g, new T.BoxGeometry(f.sx - 0.04, 0.07, f.sz - 0.04), dark, [0, 0.035, 0]);
        tag(put(g, soft(f.sx, bh, f.sz, 0.008), white, [0, 0.07 + bh / 2, 0]), 'cabinet:door');
        for (let i = 1; i < doors; i++) put(g, new T.BoxGeometry(0.006, bh - 0.08, 0.006), dark, [f.sx / 2 + 0.002, 1.04 - less / 2, -f.sz / 2 + i * f.sz / doors], { cast: false });
        for (let i = 0; i < doors; i++) put(g, new T.BoxGeometry(0.022, 0.32, 0.022), accentWood, [f.sx / 2 + 0.012, 1.1 - less * 0.55, -f.sz / 2 + (i + (i % 2 ? 0.12 : 0.88)) * f.sz / doors]);
      }
      else if (f.t === 'tvunit') {
        // low TV bench (BESTÅ-like) on oak legs, two light-oak drawer fronts, a 55" TV on a small foot
        put(g, new T.BoxGeometry(f.sx, 0.36, f.sz), white, [0, 0.12 + 0.18, 0]);
        for (const side of [-1, 1]) put(g, new T.BoxGeometry(0.012, 0.3, f.sz / 2 - 0.04), accentWood, [f.sx / 2 + 0.006, 0.3, side * f.sz / 4]);
        legs(g, f.sx - 0.02, f.sz - 0.04, 0.12);
        const tvW = Math.min(1.23, f.sz - 0.1), screen = std({ color: '#121314', roughness: 0.18, metalness: 0.2 });
        put(g, new T.BoxGeometry(0.035, 0.71, tvW), screen, [-0.04, 0.48 + 0.06 + 0.355, 0]);
        put(g, new T.BoxGeometry(0.16, 0.02, 0.3), screen, [-0.03, 0.49, 0]); put(g, new T.BoxGeometry(0.03, 0.08, 0.06), screen, [-0.05, 0.53, 0]);
      }
      else if (f.t === 'bookshelf') {
        // BILLY-like white shelves (2.02 m), books as one vertex-coloured mesh per shelf unit
        const units = Math.max(1, Math.round(f.sz / 0.8)), t = 0.018, H = Math.min(2.02, cut), parts = [], spines = [];
        for (let u = 0; u < units; u++) {
          const z0 = -f.sz / 2 + u * f.sz / units, uw = f.sz / units;
          parts.push(new T.BoxGeometry(f.sx, H, t).translate(0, H / 2, z0 + t / 2), new T.BoxGeometry(f.sx, H, t).translate(0, H / 2, z0 + uw - t / 2));
          for (const y of [...[0.06, 0.42, 0.78, 1.14, 1.5, 1.86].filter(y => y < H - 0.1), H - t / 2]) parts.push(new T.BoxGeometry(f.sx, t, uw - 2 * t).translate(0, y, z0 + uw / 2));
          for (const [k, y] of [0.07, 0.43, 0.79, 1.15, 1.51].filter(y => y + 0.3 < H).entries()) {
            let z = z0 + t + 0.02;
            while (z < z0 + uw - t - 0.06 && (k + Math.floor(z * 10)) % 7 !== 6) {
              const th = 0.022 + rand() * 0.02, bh = 0.2 + rand() * 0.09, depth = 0.17 + rand() * 0.05;
              const c = new T.Color(BOOK_COLOURS[Math.floor(rand() * BOOK_COLOURS.length)]);
              const b = new T.BoxGeometry(depth, bh, th).translate(-f.sx / 2 + depth / 2 + 0.02, y + t / 2 + bh / 2, z + th / 2).toNonIndexed();
              b.setAttribute('color', new T.Float32BufferAttribute(Array.from({ length: b.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
              spines.push(b); z += th + 0.003;
            }
          }
        }
        parts.push(new T.BoxGeometry(0.006, H, f.sz).translate(-f.sx / 2 + 0.003, H / 2, 0));
        put(g, mergeGeometries(parts), white, [0, 0, 0]); for (const part of parts) part.dispose();
        if (spines.length) { put(g, mergeGeometries(spines), std({ vertexColors: true, roughness: 0.85 }), [0, 0, 0]); for (const b of spines) b.dispose(); }
      }
      else if (f.t === 'fridge') { put(g, soft(f.sx, 1.82, f.sz, 0.02), steel, [0, 0.91, 0]); put(g, new T.BoxGeometry(0.01, 0.5, 0.02), metal, [f.sx / 2 + 0.006, 1.2, f.sz / 2 - 0.08]); }
      else if (f.t === 'vanity') {
        tag(put(g, new T.BoxGeometry(f.sx - 0.03, 0.5, f.sz), doorMat, [-0.015, 0.55, 0]), 'cabinet:door'); tag(put(g, new T.BoxGeometry(f.sx, 0.03, f.sz), stone, [0, 0.815, 0]), 'cabinet:top');
        put(g, new T.CylinderGeometry(0.2, 0.16, 0.12, 28), ceramic, [0.02, 0.89, 0]); put(g, new T.CylinderGeometry(0.012, 0.012, 0.2, 10), steel, [-0.19, 0.93, 0]);
        put(g, new T.BoxGeometry(0.02, 0.8, f.sz - 0.1), std({ color: '#cfd9dc', roughness: 0.05, metalness: 0.9 }), [-f.sx / 2 + 0.012, 1.55, 0], { cast: false });   // 鏡子
      } else if (f.t === 'toilet' && f.variant === 1) {
        // 壁掛: no tank, the bowl hangs off the wall with open floor under it; the cistern is in the wall behind a flush plate
        put(g, soft(0.5, 0.26, 0.36, 0.1), ceramic, [0.08, 0.3, 0]); put(g, new T.BoxGeometry(0.16, 0.2, 0.26), ceramic, [-0.25, 0.32, 0]);
        put(g, soft(0.44, 0.03, 0.36, 0.014), ceramic, [0.1, 0.445, 0]);
        put(g, new T.BoxGeometry(0.03, 0.8, 0.38), std({ color: '#d6d0c5', roughness: 0.5 }), [-0.325, 0.4, 0]);   // 牆面包覆（水箱藏在牆裡）
        put(g, new T.BoxGeometry(0.014, 0.15, 0.24), steel, [-0.303, 0.66, 0]);                                 // 沖水面板
        put(g, new T.BoxGeometry(0.006, 0.12, 0.1), ceramic, [-0.294, 0.66, -0.058]); put(g, new T.BoxGeometry(0.006, 0.12, 0.1), ceramic, [-0.294, 0.66, 0.058]);
      } else if (f.t === 'toilet') { put(g, soft(0.5, 0.38, 0.36, 0.1), ceramic, [0.08, 0.21, 0]); put(g, soft(0.18, 0.4, 0.38, 0.04), ceramic, [-0.25, 0.6, 0]); put(g, soft(0.44, 0.03, 0.36, 0.014), ceramic, [0.1, 0.41, 0]); }
      else if (f.t === 'shower') {
        // ry turns the tray into another corner; sx/sz are the world footprint, so swap them on a quarter turn
        const [sx, sz] = Math.abs(Math.round((f.ry ?? 0) / (Math.PI / 2))) % 2 ? [f.sz, f.sx] : [f.sx, f.sz];
        put(g, new T.BoxGeometry(sx, 0.04, sz), ceramic, [0, 0.02, 0]);
        const gh = Math.min(1.95, cut - 0.03), ph = Math.min(1.9, cut - 0.06);   // glass heights, capped at the whole-home cut
        if (f.variant === 1) {
          // 固定隔屏: one fixed panel from the back wall, the front left open as the way in, held by a bar to the wall
          const len = sz * 0.6;
          put(g, new T.BoxGeometry(0.012, gh, len), glass, [-sx / 2, 1.0 - (1.95 - gh) / 2, -sz / 2 + len / 2], { cast: false });
          put(g, new T.BoxGeometry(0.02, 0.03, len), steel, [-sx / 2, 0.02, -sz / 2 + len / 2]);
          put(g, new T.CylinderGeometry(0.008, 0.008, sx, 8), steel, [0, Math.min(1.95, cut - 0.03), -sz / 2 + len], { rot: [0, 0, Math.PI / 2] });
        } else {
          // 拉門: a fixed side panel and two overlapping sliding panels on a top rail
          put(g, new T.BoxGeometry(0.012, gh, sz), glass, [-sx / 2, 1.0 - (1.95 - gh) / 2, 0], { cast: false });
          const pw = sx * 0.56;
          put(g, new T.BoxGeometry(pw, ph, 0.01), glass, [-sx / 2 + pw / 2, 0.99 - (1.9 - ph) / 2, sz / 2 - 0.012], { cast: false });
          put(g, new T.BoxGeometry(pw, ph, 0.01), glass, [sx / 2 - pw / 2, 0.99 - (1.9 - ph) / 2, sz / 2 + 0.012], { cast: false });
          put(g, new T.BoxGeometry(sx + 0.02, 0.04, 0.06), steel, [0, Math.min(1.97, cut - 0.02), sz / 2]);   // 上軌
          put(g, new T.BoxGeometry(0.02, 0.3, 0.02), steel, [sx / 2 - pw + 0.04, Math.min(1.05, cut - 0.25), sz / 2 + 0.03]);     // 把手
        }
        // riser and rain head (up to 2.05 m): left out under a lower cut, where their shadow fell outside the home
        if (cut >= 2.05) { put(g, new T.CylinderGeometry(0.01, 0.01, 1.1, 8), steel, [sx / 2 - 0.08, 1.5, -sz / 2 + 0.08]); put(g, new T.CylinderGeometry(0.09, 0.09, 0.02, 20), steel, [sx / 2 - 0.2, 2.02, -sz / 2 + 0.2]); }
      }
    }));
  }

  /* coffee table */
  keyed('table', () => {
  if (LAYOUT.table?.curated) { showCatalogFurniture(LAYOUT.table, 'table'); return; }
  if (!LAYOUT.table) { /* too narrow for a coffee table */ } else if (size.reference) {
    const {x, z, sx, sz} = LAYOUT.table;
    add(new T.CylinderGeometry(0.5, 0.5, 0.04, 48), accentWood, [x, 0.4, z], {scale:[sx, 1, sz]});
    add(new T.CylinderGeometry(0.14, 0.18, 0.38, 24), metal, [x, 0.19, z]);
  } else if (has(look.tableModel)) {
    const T0 = LAYOUT.table, b = place(look.tableModel, T0.x, T0.z, { scale: look.tableScale ?? 1 });
    add(new T.BoxGeometry(0.22, 0.03, 0.28), std({ color: '#ece6db', roughness: 0.8 }), [T0.x - 0.04, b.max.y + 0.015, T0.z - 0.18], { rot: [0, 0.3, 0] });
    add(new T.BoxGeometry(0.2, 0.025, 0.26), std({ color: look.accent, roughness: 0.8 }), [T0.x - 0.04, b.max.y + 0.042, T0.z - 0.18], { rot: [0, 0.18, 0] });
    vase(add, std({ color: look.ceramic ?? '#e9e2d6', roughness: 0.3 }), T0.x + 0.06, b.max.y, T0.z + 0.2, 0.55);
  } else coffeeTable(look, add, { metal, wood: accentWood, white, marbleMat: () => std({ map: tex(marble()), roughness: 0.18 }), std });
  });

  /* side table + floor lamp + pendant: builders, so a piece the homeowner adds is drawn the same way */
  const sideTable = (st) => {
    if (has('side_table_01')) {
      const b = place('side_table_01', st.x, st.z, { scale: 0.85 });
      add(new T.CylinderGeometry(0.04, 0.035, 0.09, 20), std({ color: look.ceramic ?? '#e9e2d6', roughness: 0.3 }), [st.x + 0.06, b.max.y + 0.045, st.z + 0.05]);
    } else {
      add(new T.CylinderGeometry(0.22, 0.22, 0.025, 36), look.tableType === 'marble' ? std({ map: tex(marble()), roughness: 0.2 }) : accentWood, [st.x, 0.55, st.z]);
      add(new T.CylinderGeometry(0.012, 0.012, 0.54, 10), metal, [st.x, 0.275, st.z]);
      add(new T.CylinderGeometry(0.15, 0.17, 0.015, 28), metal, [st.x, 0.008, st.z]);
      add(new T.CylinderGeometry(0.04, 0.035, 0.09, 20), std({ color: look.ceramic ?? '#e9e2d6', roughness: 0.3 }), [st.x + 0.06, 0.61, st.z + 0.05]);
    }
  };
  const floorLamp = (lp) => {
    add(new T.CylinderGeometry(0.16, 0.17, 0.02, 32), metal, [lp.x, 0.01, lp.z]);
    add(new T.CylinderGeometry(0.01, 0.01, 1.5, 10), metal, [lp.x, 0.76, lp.z]);
    const shade = std({ color: '#f4ecdc', roughness: 1, side: T.DoubleSide, emissive: '#ffd59a', emissiveIntensity: pathtrace ? 0.6 : 0.35 });
    add(new T.CylinderGeometry(0.19, 0.22, 0.3, 40, 1, true), shade, [lp.x, 1.56, lp.z], { cast: false });
    add(new T.SphereGeometry(0.035, 12, 10), std({ color: '#000', emissive: '#ffe2b0', emissiveIntensity: 4 }), [lp.x, 1.5, lp.z], { cast: false, receive: false });
    const lamp = new T.PointLight('#ffcf8f', 0.8, 3, 2); lamp.position.set(lp.x + 0.1, 1.45, lp.z); scene.add(lamp);
  };
  if (LAYOUT.sidetable) keyed('sidetable', () => sideTable(LAYOUT.sidetable));
  if (LAYOUT.lamp) keyed('lamp', () => floorLamp(LAYOUT.lamp));
  if (LAYOUT.pendant) keyed('pendant', () => {
    if (has(look.pendantModel)) {
      const { x, z } = LAYOUT.pendant, top = place(look.pendantModel, x, z, { y: h, hang: true }).max.y;
      // 吊線與天花板上的吸頂座：看得出燈是從天花板垂下來的，不是飄在半空
      if (h - top > 0.02) add(new T.CylinderGeometry(0.004, 0.004, h - top, 6), metal, [x, (h + top) / 2, z], { cast: false });
      add(new T.CylinderGeometry(0.06, 0.06, 0.025, 24), metal, [x, h - 0.0125, z], { cast: false });
    } else pendant(look, add, { metal, brass, std, pathtrace, white });
    const warm = new T.PointLight('#ffcf8f', 1.1, 5, 2); warm.position.set(LAYOUT.pendant.x, h - 1.0, LAYOUT.pendant.z); scene.add(warm);
  });

  /* art above the sofa or the bed */
  if (!glbShell && (S || (B && !B.bunk))) keyed('art', () => {
    const ax = -w / 2 + 0.02, ay = 1.62;
    add(new T.BoxGeometry(0.035, 0.72, 0.98), std({ color: look.frameArt ?? '#2a2622', roughness: 0.5 }), [ax + 0.0175, ay, (S ?? B).z]);
    add(new T.PlaneGeometry(0.9, 0.64), std({ map: tex(artTexture(look)), roughness: 0.95 }), [ax + 0.037, ay, (S ?? B).z], { rot: [0, Math.PI / 2, 0], cast: false });
  });

  /* plant */
  const pottedPlant = (P) => {
  if (has('potted_plant_02')) place('potted_plant_02', P.x, P.z, { scale: 1.55, ry: 0.6 });
  else {
    const potMat = std({ color: look.pot ?? '#d8cfc1', roughness: 0.55 });
    const pts = [[0, 0], [0.15, 0], [0.17, 0.02], [0.19, 0.34], [0.2, 0.36], [0.18, 0.36], [0.165, 0.05], [0, 0.05]].map(([x, y]) => new T.Vector2(x, y));
    add(new T.LatheGeometry(pts, 40), potMat, [P.x, 0, P.z]);
    add(new T.CircleGeometry(0.175, 24), std({ color: '#3b2f24', roughness: 1 }), [P.x, 0.32, P.z], { rot: [-Math.PI / 2, 0, 0], cast: false });
    const trunk = std({ color: '#6a5641', roughness: 0.9 });
    const leafGeo = new T.ShapeGeometry(leafShape(), 6);
    const greens = ['#4f6b45', '#5d7a4f', '#45603d', '#68855a'].map((c) => std({ color: c, roughness: 0.55, side: T.DoubleSide }));
    for (let s = 0; s < 3; s++) {
      const lean = (s - 1) * 0.16, top = 1.15 + s * 0.22;
      add(new T.CylinderGeometry(0.008, 0.014, top, 6), trunk, [P.x + lean * top * 0.5, 0.32 + top / 2, P.z + (s - 1) * 0.04], { rot: [0, 0, -lean] });
      for (let i = 0; i < 11; i++) {
        const t = 0.35 + (i / 11) * 0.65, yy = 0.32 + top * t, a = i * 2.4 + s;
        const m = add(leafGeo, greens[(i + s) % 4], [P.x + lean * top * t + Math.cos(a) * 0.04, yy, P.z + (s - 1) * 0.04 + Math.sin(a) * 0.04], { cast: true });
        m.rotation.set(-0.5 - rand() * 0.6, a, 0, 'YXZ');
        m.scale.setScalar(0.8 + t * 0.6);
      }
    }
  }
  };
  if (LAYOUT.plant) keyed('plant', () => pottedPlant(LAYOUT.plant));

  /* pieces the homeowner brings (屋主自備) or adds: known kinds use their builder, anything else a plain block */
  for (const p of [...(LAYOUT.own ?? []), ...(LAYOUT.added ?? [])]) keyed(p.key, () => {
    const template = A?.library && Object.hasOwn(A.library, p.model) ? A.library[p.model] : null;
    if (template) {
      const piece = cloneLibraryModel(template);
      piece.position.set(p.x, 0, p.z);
      if (p.tint) for (const material of piece.userData.tint) material.color.set(p.tint);
      scene.add(piece);
      return;
    }
    if (p.t === 'lamp') return floorLamp(p);
    if (p.t === 'plant') return pottedPlant(p);
    if (p.t === 'sidetable') return sideTable(p);
    if (p.t === 'armchair') return sofa(group(p.x, 0, p.z), put, { L: p.sx, D: p.sz, seats: 1, mat: sofaMat, legs: look.legs, metal, wood: accentWood, pillows: [pillowB] });
    if (p.t === 'bookshelf') {
      // open shelving, back to the wall behind it (-z in its base orientation), a few books per shelf
      const g = group(p.x, 0, p.z), H = p.h ?? 2.0, n = Math.max(3, Math.round(H / 0.38));
      for (const sx of [-1, 1]) put(g, new T.BoxGeometry(0.025, H, p.sz), accentWood, [sx * (p.sx / 2 - 0.0125), H / 2, 0]);
      put(g, new T.BoxGeometry(p.sx, H, 0.012), accentWood, [0, H / 2, -p.sz / 2 + 0.006]);
      for (let i = 0; i <= n; i++) {
        const y = 0.06 + i * (H - 0.08) / n;
        put(g, new T.BoxGeometry(p.sx - 0.05, 0.022, p.sz - 0.015), accentWood, [0, y, 0.004]);
        if (i < n && i % 2 === 0) books(g, (ge, m, p2, o) => put(g, ge, m, p2, o), -p.sx / 2 + 0.06, y + 0.011, 0, Math.max(3, Math.round(p.sx * 8)), look);
      }
      return;
    }
    const ph = Math.max(0.05, p.h ?? 0.75);
    // the homeowner's own piece is hatched like on the drawings, so it never reads as part of the design
    const map = p.own ? tex(hatchTexture()) : null;
    if (map) map.repeat.set(Math.max(1, p.sx / 0.3), Math.max(1, ph / 0.3));
    add(soft(p.sx, ph, p.sz, Math.min(0.03, ph / 3)), std({ color: p.own ? '#ffffff' : '#cbbfae', map, roughness: 0.9 }), [p.x, ph / 2, p.z]);
    if (p.own || p.label) {
      const label = new T.Sprite(new T.SpriteMaterial({ map: tex(labelTexture(p.own ? '屋主自備' : p.label)), depthWrite: false, depthTest: false, transparent: true, toneMapped: false }));
      label.position.set(p.x, ph + 0.2, p.z); label.scale.set(0.72, 0.18, 1); label.renderOrder = 3;   // always readable, even behind a shelf
      scene.add(label);
    }
  });

  /* lights */
  const sun = new T.DirectionalLight('#fff0d6', pathtrace ? 4.2 : 3.2);
  // same sun angle whatever the room size: aimed through the window at the floor in front of it
  const aim = new T.Vector3((x0 + x1) / 2 - 1.45, 0, -d / 2 + 2.7), far = 1 + Math.max(w, d) / 8;
  sun.target.position.copy(aim);
  sun.position.set(aim.x + 3.2 * far, 4.4 * far, aim.z - 8.1 * far);
  if (shell) {
    // the same angle relative to the main window (or the room's back if it has none): 2.7 m in, 1.45 m to its left
    const b = SHAPE.bounds, mw = shell.mainWindow ?? { x: (b.x0 + b.x1) / 2, z: b.z0, ux: 1, uz: 0, inward: [0, 1] };
    const [ix, iz] = mw.inward, [lx, lz] = [-iz, ix];   // lx/lz: along the wall, the legacy "-x" side
    const ext = Math.max(b.x1 - b.x0, b.z1 - b.z0), farS = 1 + ext / 8;
    aim.set(mw.x + ix * 2.7 - lx * 1.45, 0, mw.z + iz * 2.7 - lz * 1.45);
    sun.target.position.copy(aim);
    sun.position.set(aim.x - ix * 8.1 * farS + lx * 3.2 * farS, 4.4 * farS, aim.z - iz * 8.1 * farS + lz * 3.2 * farS);
  }
  sun.castShadow = !pathtrace;
  sun.shadow.mapSize.set(2048, 2048);
  const reach = shell ? Math.max(SHAPE.bounds.x1 - SHAPE.bounds.x0, SHAPE.bounds.z1 - SHAPE.bounds.z0) * 0.9 + 1 : Math.max(ROOM.w, ROOM.d) * 0.9;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 16 * far + 12 });
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.025; sun.shadow.radius = 4;
  scene.add(sun, sun.target);
  // skylight coming through the window (an area light the path tracer samples directly)
  const sky = new T.RectAreaLight('#eef4ff', pathtrace ? 9 : 0, x1 - x0, y1 - y0);
  sky.position.set((x0 + x1) / 2, (y0 + y1) / 2, -d / 2 + 0.02);
  sky.lookAt((x0 + x1) / 2, (y0 + y1) / 2 - 0.4, 2);
  if (pathtrace) {
    scene.add(sky);
    const fill = new T.RectAreaLight('#fff4e4', 1.2, 1.2, 1.2);
    fill.position.set(-0.4, h - 0.02, 0.6); fill.lookAt(-0.4, 0, 0.6);
    scene.add(fill);
  }
  {
    if (!pathtrace) scene.add(new T.HemisphereLight('#fbf6ee', '#b9a58c', 0.5));
  }

  const dispose = () => {
    // shared meshes (cached scanned models) keep their geometry; a material cloned for one piece (recolour) is still freed
    const geometries = new Set(), materials = new Set();
    scene.traverse((o) => {
      if (o.isSprite) materials.add(o.material);
      if (!o.isMesh) return;
      if (!o.userData.shared) geometries.add(o.geometry);
      if (!o.userData.shared || o.userData.ownMaterial) for (const material of [o.material].flat()) materials.add(material);
    });
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
    owned.forEach((t) => t.dispose());
  };
  const furnitureParts = new Map();
  for (const key of ['rug','sofa','chair','bed','nightA','nightB','table','sidetable','lamp','plant']) {
    const pivot = pieces.get(key); if (pivot) furnitureParts.set(pivot, key);
  }
  (LAYOUT.fixtures ?? []).forEach((f, i) => {
    if (!['dtable','dchair','desk','fridge'].includes(f?.t)) return;
    const pivot = pieces.get(FIXTURE_KEYS[i]); if (pivot) furnitureParts.set(pivot, `fixture:${i}`);
  });
  const cutaway = position => {
    if (!glbShell || closed) return;
    const signed = glbShell.floor.reduce((sum, [x,z], i) => { const [a,b] = glbShell.floor[(i+1)%glbShell.floor.length]; return sum + x*b - a*z; }, 0);
    glbShell.walls.forEach((wall, i) => {
      const node = shellWalls.get(wall.id); if (!node) return;
      const [x,z] = glbShell.floor[i], [a,b] = glbShell.floor[(i+1)%glbShell.floor.length];
      node.visible = Math.sign(signed) * ((a-x)*(position.z-z) - (b-z)*(position.x-x)) >= 0;
    });
  };
  return { scene, dispose, sun, windowGlow, windowNight, windowBloom:glowHalo, pieces, furnitureParts, cutaway, ...(shell ? { shell, shape: SHAPE } : {}) };
}

/* ---------------- furniture ---------------- */
function sofa(g, put, { L, D, seats, mat, legs = 'wood', metal, wood, pillows, uv = 1 }) {
  const p = (geo, m, pos, o) => put(g, uv === 1 || m !== mat ? geo : scaleUV(geo, uv, uv), m, pos, o);
  const legH = legs === 'block' ? 0.06 : 0.13, legMat = legs === 'metal' ? metal : wood;
  for (const lx of [-L / 2 + 0.08, L / 2 - 0.08]) for (const lz of [-D / 2 + 0.08, D / 2 - 0.08]) {
    if (legs === 'block') p(new T.BoxGeometry(0.06, legH, 0.06), legMat, [lx, legH / 2, lz]);
    else if (legs === 'metal') p(new T.BoxGeometry(0.02, legH, 0.02), legMat, [lx, legH / 2, lz]);
    else p(new T.CylinderGeometry(0.022, 0.014, legH, 10), legMat, [lx, legH / 2, lz], { rot: [lz > 0 ? 0.12 : -0.12, 0, 0] });
  }
  const arm = 0.17, baseH = 0.2, y0 = legH;
  p(soft(L, baseH, D, 0.04), mat, [0, y0 + baseH / 2, 0]);
  for (const s of [-1, 1]) p(soft(arm, 0.42, D, 0.07), mat, [s * (L / 2 - arm / 2), y0 + baseH + 0.15, 0]);
  p(soft(L - 0.02, 0.5, 0.2, 0.06), mat, [0, y0 + baseH + 0.22, -D / 2 + 0.1]);
  const inner = L - arm * 2, cw = inner / seats;
  for (let i = 0; i < seats; i++) {
    const cx = -inner / 2 + cw * (i + 0.5);
    p(soft(cw - 0.012, 0.15, D - 0.24, 0.065), mat, [cx, y0 + baseH + 0.075, 0.1]);
    const b = p(soft(cw - 0.02, 0.44, 0.19, 0.08), mat, [cx, y0 + baseH + 0.36, -D / 2 + 0.27]);
    b.rotation.x = -0.14;
  }
  pillows.forEach((pm, i) => {
    const sx = (i === 0 ? -1 : 1) * (inner / 2 - 0.22);
    p(soft(0.4, 0.4, 0.13, 0.06), pm, [seats === 1 ? 0 : sx, y0 + baseH + 0.33, -D / 2 + 0.42], { rot: [-0.25, (i === 0 ? 1 : -1) * 0.15, (i === 0 ? 1 : -1) * 0.12] });
  });
}

function modularSofa(group, put, length, depth, textile, cushion) {
  const modules = length < 1.9 ? 2 : 3;
  const arm = 0.14;
  const seat = (length - 2 * arm) / modules;
  put(group, soft(length - 0.14, 0.11, depth - 0.14, 0.04), textile, [0, 0.08, 0]);
  for (const side of [-1, 1]) {
    put(group, soft(arm, 0.42, depth - 0.025, 0.06), textile,
      [side * (length - arm) / 2, 0.31, 0]);
  }
  for (let i = 0; i < modules; i++) {
    const x = (i + 0.5 - modules / 2) * seat;
    put(group, soft(seat - 0.008, 0.29, depth - 0.18, 0.065), textile, [x, 0.24, 0.07]);
    put(group, soft(seat - 0.014, 0.52, 0.21, 0.085), textile,
      [x, 0.47, -depth / 2 + 0.14], {rot:[-0.08, 0, 0]});
  }
  put(group, soft(0.34, 0.33, 0.12, 0.06), cushion,
    [-length / 2 + 0.32, 0.55, -depth / 2 + 0.31], {rot:[-0.24, -0.15, 0.14]});
}

function loungeChair(group, put, width, depth, textile, oak) {
  const part = (geo, material, at, rot) => put(group, geo, material, at, {rot});
  const rail = width / 2 - 0.068;
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      part(new T.CylinderGeometry(0.027, 0.016, 0.55, 12), oak,
        [side * rail, 0.275, end * (depth / 2 - 0.11)], [end * 0.12, 0, -side * 0.09]);
    }
    part(soft(0.063, 0.054, depth - 0.11, 0.023), oak, [side * rail, 0.56, 0.02], [0.045, 0, 0]);
    part(soft(0.043, 0.075, depth - 0.12, 0.012), oak, [side * rail, 0.33, 0]);
  }
  part(soft(width - 0.12, 0.09, depth - 0.15, 0.029), oak, [0, 0.345, 0]);
  part(soft(width - 0.17, 0.125, depth - 0.2, 0.053), textile, [0, 0.425, 0.045], [0.07, 0, 0]);
  part(soft(width - 0.18, 0.43, 0.125, 0.053), textile, [0, 0.615, -depth / 2 + 0.16], [0.20, 0, 0]);
}

/** A bed built from the headboard end (g sits at the wall, the bed runs along +x). L length, W width. */
function bed(g, put, { L, W, head, wood, linen, duvet, throwMat, legs = 'wood', metal }) {
  const p = (geo, m, pos, o) => put(g, geo, m, pos, o);
  const legH = legs === 'block' ? 0.05 : 0.14, legMat = legs === 'metal' ? metal : wood, base = 0.16, y0 = legH + base;
  for (const lx of [0.12, L - 0.1]) for (const lz of [-W / 2 + 0.09, W / 2 - 0.09]) p(new T.CylinderGeometry(0.024, 0.016, legH, 10), legMat, [lx, legH / 2, lz]);
  p(soft(L - 0.04, base, W + 0.04, 0.02), wood, [L / 2 + 0.02, legH + base / 2, 0]);
  p(soft(0.09, 1.02, W + 0.1, 0.035), head, [0.045, 0.51, 0]);                                   // upholstered headboard
  p(soft(L - 0.12, 0.24, W - 0.04, 0.07), linen, [L / 2 + 0.04, y0 + 0.12, 0]);                    // mattress
  const dl = (L - 0.12) * 0.66;
  p(soft(dl, 0.09, W + 0.06, 0.04), duvet, [L - 0.04 - dl / 2, y0 + 0.265, 0]);                   // duvet
  p(soft(0.2, 0.1, W + 0.07, 0.045), linen, [L - 0.04 - dl + 0.08, y0 + 0.285, 0]);               // folded-back edge
  p(soft(0.55, 0.045, W + 0.1, 0.02), throwMat, [L - 0.42, y0 + 0.325, 0], { rot: [0, 0.03, 0] });   // throw across the foot
  const n = W >= 1.3 ? 2 : 1, pw = Math.min(0.68, W / n - 0.08);
  for (let i = 0; i < n; i++) {
    const z = n === 1 ? 0 : (i === 0 ? -1 : 1) * (W / 4 - 0.01);
    p(soft(0.4, 0.15, pw, 0.07), linen, [0.36, y0 + 0.29, z], { rot: [0, 0, 0.32] });
  }
  if (n === 2) p(soft(0.3, 0.13, 0.42, 0.06), throwMat, [0.52, y0 + 0.3, 0.02], { rot: [0, 0.1, 0.38] });
}

function bunkBed(g, put, { L, W, wood, linen, duvet, throwMat }) {
  const frame = (x, y, z, sx, sy, sz) => put(g, soft(sx, sy, sz, 0.009), wood, [x, y, z]);
  const front = W / 2 - 0.125, back = -W / 2 + 0.035;
  const deckZ = (back + front) / 2, deckWidth = front - back;
  for (const x of [0.035, L - 0.035]) {
    for (const z of [back, front]) frame(x, 0.915, z, 0.07, 1.83, 0.07);
    frame(x, 1.59, deckZ, 0.05, 0.36, deckWidth);
  }
  for (const [level, height, blanket] of [[0, 0.25, throwMat], [1, 1.17, duvet]]) {
    frame(L / 2, height, deckZ, L - 0.07, 0.12, deckWidth);
    const mattress = put(g, soft(L - 0.15, 0.16, deckWidth - 0.045, 0.04), linen, [L / 2, height + 0.14, deckZ]);
    mattress.userData.bunkLevel = level;
    put(g, soft(L - 0.53, 0.055, deckWidth - 0.02, 0.024), blanket, [L / 2 + 0.17, height + 0.245, deckZ]);
    put(g, soft(0.34, 0.11, 0.48, 0.048), linen, [0.31, height + 0.263, deckZ]);
  }
  frame(L / 2, 1.65, back, L - 0.07, 0.24, 0.045);
  const ladderWidth = 0.44, ladderZ = W / 2 - 0.03;
  frame((L - ladderWidth - 0.12) / 2, 1.65, front, L - ladderWidth - 0.19, 0.24, 0.045);
  for (const x of [L - 0.08 - ladderWidth, L - 0.08]) frame(x, 0.66, ladderZ, 0.054, 1.32, 0.06);
  for (let height = 0.22; height <= 1.24; height += 0.24) {
    frame(L - 0.08 - ladderWidth / 2, height, ladderZ, ladderWidth, 0.055, 0.06).userData.bunkLadderRung = true;
  }
}

const BOOK_COLOURS = ['#e9e2d4', '#c9b79c', '#7d8b74', '#a8643d', '#3d4a52', '#d6cbb8', '#8c7a63', '#efe9df'];
function books(_parent, put, x, y, z, n, look, flat = false) {
  let off = 0;
  for (let i = 0; i < n; i++) {
    const c = i === 2 ? look.accent : BOOK_COLOURS[(i * 3 + 1) % BOOK_COLOURS.length];
    const m = new T.MeshStandardMaterial({ color: c, roughness: 0.85 });
    if (flat) { const th = 0.025 + rand() * 0.015; put(new T.BoxGeometry(0.24 - i * 0.012, th, 0.17), m, [x, y + off + th / 2, z], { rot: [0, (rand() - 0.5) * 0.3, 0] }); off += th; }
    else { const th = 0.022 + rand() * 0.02, bh = 0.2 + rand() * 0.08; put(new T.BoxGeometry(th, bh, 0.16 + rand() * 0.04), m, [x + off, y + bh / 2, z]); off += th + 0.002; }
  }
}
function vase(put, mat, x, y, z, s = 1) {
  const pts = [[0, 0], [0.05, 0], [0.075, 0.06], [0.08, 0.13], [0.05, 0.2], [0.032, 0.25], [0.04, 0.27], [0.036, 0.27], [0.026, 0.24], [0, 0.24]].map(([a, b]) => new T.Vector2(a * s, b * s));
  put(new T.LatheGeometry(pts, 36), mat, [x, y, z]);
}
function coffeeTable(look, add, { metal, wood, white, marbleMat, std }) {
  const L = LAYOUT.table, x = L.x, z = L.z;
  const type = look.tableType ?? 'round-wood';
  if (type === 'marble') {
    add(soft(0.6, 0.035, 1.05, 0.01, 2), marbleMat(), [x, 0.38, z]);
    for (const s of [-1, 1]) add(new T.BoxGeometry(0.42, 0.36, 0.03), metal, [x, 0.18, z + s * 0.36]);
  } else if (type === 'slab-steel') {
    add(new T.BoxGeometry(0.62, 0.06, 1.1), wood, [x, 0.4, z]);
    for (const s of [-1, 1]) { add(new T.BoxGeometry(0.56, 0.03, 0.03), metal, [x, 0.02, z + s * 0.48]); for (const t of [-1, 1]) add(new T.BoxGeometry(0.03, 0.37, 0.03), metal, [x + t * 0.27, 0.185, z + s * 0.48]); }
  } else if (type === 'low-wood') {
    add(soft(0.58, 0.04, 1.0, 0.008, 2), wood, [x, 0.33, z]);
    add(new T.BoxGeometry(0.5, 0.02, 0.9), wood, [x, 0.12, z]);
    for (const a of [-1, 1]) for (const b of [-1, 1]) add(new T.BoxGeometry(0.045, 0.31, 0.045), wood, [x + a * 0.25, 0.155, z + b * 0.46]);
  } else if (type === 'oval-white') {
    add(new T.CylinderGeometry(0.3, 0.3, 0.03, 48), white, [x, 0.4, z], { scale: [1, 1, 1.7] });
    for (const a of [0, 1, 2, 3]) { const ang = a * Math.PI / 2 + Math.PI / 4; add(new T.CylinderGeometry(0.018, 0.012, 0.39, 10), wood, [x + Math.cos(ang) * 0.17, 0.195, z + Math.sin(ang) * 0.32]); }
  } else {
    add(new T.CylinderGeometry(0.45, 0.45, 0.04, 56), wood, [x + 0.05, 0.4, z]);
    add(new T.CylinderGeometry(0.16, 0.2, 0.38, 32), wood, [x + 0.05, 0.19, z]);
  }
  const topY = type === 'low-wood' ? 0.35 : type === 'slab-steel' ? 0.43 : 0.415;
  add(new T.BoxGeometry(0.22, 0.03, 0.28), std({ color: '#ece6db', roughness: 0.8 }), [x - 0.04, topY + 0.015, z - 0.18], { rot: [0, 0.3, 0] });
  add(new T.BoxGeometry(0.2, 0.025, 0.26), std({ color: look.accent, roughness: 0.8 }), [x - 0.04, topY + 0.042, z - 0.18], { rot: [0, 0.18, 0] });
  vase(add, std({ color: look.ceramic ?? '#e9e2d6', roughness: 0.3 }), x + 0.06, topY, z + 0.2, 0.55);
  add(new T.CylinderGeometry(0.11, 0.11, 0.012, 32), std({ color: look.metal ?? '#2b2621', roughness: 0.3, metalness: 0.7 }), [x + 0.08, topY + 0.006, z - 0.02]);
}
function pendant(look, add, { metal, brass, std, pathtrace, white }) {
  const { x, z } = LAYOUT.pendant, h = ROOM.h, y = h - 1.0;
  add(new T.CylinderGeometry(0.003, 0.003, h - y - 0.12, 6), metal, [x, (h + y + 0.12) / 2, z], { cast: false });
  const glow = std({ color: '#000', emissive: '#ffe1ae', emissiveIntensity: 4 });
  const kind = look.pendant ?? 'dome';
  if (kind === 'globe' || kind === 'paper') {
    add(new T.SphereGeometry(kind === 'paper' ? 0.24 : 0.16, 40, 28), std({ color: '#fbf6ec', roughness: 1, emissive: '#ffe6bd', emissiveIntensity: pathtrace ? 1.6 : 0.9 }), [x, y, z], { cast: false });
  } else if (kind === 'disc') {
    add(new T.CylinderGeometry(0.3, 0.3, 0.025, 48), brass, [x, y + 0.1, z], { cast: false });
    add(new T.CircleGeometry(0.28, 48), glow, [x, y + 0.087, z], { rot: [Math.PI / 2, 0, 0], cast: false });
  } else if (kind === 'cone') {
    add(new T.CylinderGeometry(0.035, 0.2, 0.26, 40, 1, true), std({ color: look.accent, roughness: 0.4, metalness: 0.6, side: T.DoubleSide }), [x, y + 0.13, z], { cast: false });
    add(new T.SphereGeometry(0.04, 12, 10), glow, [x, y + 0.04, z], { cast: false, receive: false });
  } else {
    add(new T.SphereGeometry(0.22, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), std({ color: look.accent, roughness: 0.35, metalness: 0.5, side: T.DoubleSide }), [x, y, z], { cast: false });
    add(new T.SphereGeometry(0.045, 12, 10), glow, [x, y + 0.02, z], { cast: false, receive: false });
  }
  void white;
}

/**
 * What the scene for `size` contains, as plain data, for golden tests (import-design.md §5.2a): every mesh in build
 * order with its piece key or surface key, geometry type, world-space box (mm), material colour(s), role and
 * surfaces. Two sizes that must look the same (a legacy room and the same room through HomeModel with
 * shape.legacy) give deep-equal specs. Needs a 2D canvas (node tests: test/three-env.mjs).
 */
export function sceneSpec(size, look, opts = {}) {
  const room = buildScene(look, { size, ...opts });
  const out = [], box = new T.Box3(), mm = (v) => Math.round(v * 1000);
  room.scene.updateMatrixWorld(true);
  room.scene.traverse((o) => {
    if (!o.isMesh && !o.isSprite && !o.isLight) return;
    let piece = null;
    for (let q = o.parent; q && q !== room.scene; q = q.parent) if (q.userData?.key && q.parent === room.scene) piece = q.userData.key;
    if (o.isLight) { out.push({ light: o.type, piece, position: o.getWorldPosition(new T.Vector3()).toArray().map(mm), intensity: Math.round(o.intensity * 1000) / 1000 }); return; }
    box.setFromObject(o);
    const mats = [o.material].flat();
    out.push({
      piece, surface: o.userData.surface ?? null, faces: o.userData.faceSurfaces ?? null, geometry: o.geometry?.type ?? o.type,
      min: box.min.toArray().map(mm), max: box.max.toArray().map(mm),
      materials: mats.map((m) => ({ type: m.type, color: m.color ? '#' + m.color.getHexString() : null, role: m.userData?.role ?? null, map: Boolean(m.map), opacity: m.opacity })),
    });
  });
  room.dispose();
  return out;
}
