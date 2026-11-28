// Furniture library models for the live view: the style studio's scanned GLBs (catalog MODELS), loaded only when a
// piece is shown, fitted to real-world size by the same rules as the studio, measured, and cached for the session.
// The library panel never needs a model to show a piece: library.json (sizes) and library-thumbs.webp (baked
// thumbnails) are enough, so opening the library downloads a few hundred kilobytes instead of 21 MB of models.
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/** Where the site build puts the style studio (dist/style-studio/prototype/), relative to this file in dist/fast-route/lib/. */
export const STUDIO_BASE = new URL('../../style-studio/prototype/', import.meta.url).href;
/** Baked library data (sizes + thumbnail atlas), shipped with the live view. */
export const LIBRARY_DATA = new URL('../assets/library/', import.meta.url).href;

/**
 * Scale that brings a model to real-world size, given its measured size after `cfg.rotY` and `cfg.scale`:
 * models authored in centimetres are divided by 100, then `maxH` / `maxW` cap the height / the larger footprint side.
 * Same rules as the studio (docs/proposal/product-design/prototype/room3d.js fit()).
 * @param {{x:number, y:number, z:number}} size
 * @param {{maxH?:number, maxW?:number}} cfg
 */
export function fitScale(size, cfg = {}) {
  let k = 1;
  if (Math.max(size.x, size.y, size.z) > 10) k = 1 / 100;
  if (cfg.maxH && size.y * k > cfg.maxH) k = Math.min(k, cfg.maxH / size.y);
  if (cfg.maxW && Math.max(size.x, size.z) * k > cfg.maxW) k = Math.min(k, cfg.maxW / Math.max(size.x, size.z));
  return k;
}

/** Footprint and height in metres, rounded to whole centimetres (what collision checks and the panel use). */
export const footprintOf = (size) => ({ sx: Math.round(size.x * 100) / 100, sy: Math.round(size.y * 100) / 100, sz: Math.round(size.z * 100) / 100 });

/**
 * Normalise a loaded model: turn by rotY, scale to real size, centre its footprint on the origin and stand it on y = 0.
 * Returns a Group holding the model, with userData {id, size:{sx,sy,sz}, tint:[materials]}.
 */
export function fitModel(id, model, cfg = {}) {
  const g = new T.Group(), box = new T.Box3(), size = new T.Vector3(), centre = new T.Vector3();
  g.add(model);
  if (cfg.rotY) model.rotation.y = T.MathUtils.degToRad(cfg.rotY);
  if (cfg.scale) model.scale.multiplyScalar(cfg.scale);
  const measure = () => { g.updateMatrixWorld(true); box.setFromObject(model); box.getSize(size); box.getCenter(centre); };
  measure();
  const k = fitScale(size, cfg);
  if (k !== 1) { model.scale.multiplyScalar(k); measure(); }
  model.position.x -= centre.x; model.position.z -= centre.z; model.position.y -= box.min.y;
  g.updateMatrixWorld(true);
  const tint = [];
  const re = cfg.tint ? new RegExp(cfg.tint, 'i') : null;
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    if (re && re.test(o.material?.name ?? '')) tint.push(o.material);
  });
  g.name = `library:${id}`;
  g.userData = { id, size: footprintOf(size), tint };
  return g;
}

/**
 * @param {{models?:Record<string,{file:string, slot?:string, maxH?:number, maxW?:number, scale?:number, rotY?:number, tint?:string}>,
 *   base?:string, loader?:{loadAsync:(url:string)=>Promise<{scene:T.Object3D}>}}} opts
 *   models: the catalog's MODELS (window.HB_CATALOG.MODELS on the site). base: folder holding models/.
 */
export function createModelLibrary({ models = globalThis.HB_CATALOG?.MODELS ?? {}, base = STUDIO_BASE, loader } = {}) {
  const gltf = loader ?? new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const templates = new Map();   // id → Promise<Group>
  let disposed = false;
  const owned = new Set();

  const template = (id) => {
    const cfg = models[id];
    if (!cfg || !cfg.file || cfg.file.startsWith('proc:')) return Promise.reject(new Error(`No library model "${id}"`));
    if (!templates.has(id)) {
      const job = gltf.loadAsync(`${base}models/${cfg.file}`).then(({ scene }) => {
        const fitted = fitModel(id, scene, cfg);
        fitted.traverse((o) => {
          if (!o.isMesh) return;
          owned.add(o.geometry);
          for (const m of [o.material].flat()) { owned.add(m); for (const v of Object.values(m)) if (v?.isTexture) owned.add(v); }
        });
        if (disposed) release();
        return fitted;
      });
      job.catch(() => templates.delete(id));   // a failed download can be retried
      templates.set(id, job);
    }
    return templates.get(id);
  };
  const release = () => { owned.forEach((r) => r.dispose()); owned.clear(); };

  return {
    /** Is there a GLB for this id (procedural sofas are drawn by the scene itself)? */
    has: (id) => Boolean(models[id]?.file && !models[id].file.startsWith('proc:')),
    /** Download (once) and fit a model; resolves to the shared template. */
    load: template,
    /**
     * A placeable copy: geometry and textures are shared with the template; tintable materials are cloned per copy
     * so one sofa can be recoloured without the others. Its origin is the footprint centre on the floor.
     */
    async instance(id) {
      const t = await template(id);
      const copy = t.clone(true);
      const tint = [];
      copy.traverse((o) => {
        if (!o.isMesh) return;
        o.userData.shared = true;   // the scene's dispose() must leave library geometry alone
        if (t.userData.tint.includes(o.material)) { o.material = o.material.clone(); o.material.userData.libraryClone = true; o.userData.ownMaterial = true; tint.push(o.material); }
      });
      copy.userData = { ...t.userData, tint };
      return copy;
    },
    /** Ids already downloaded (for tests and the perf check). */
    loaded: () => [...templates.keys()],
    dispose() { disposed = true; release(); templates.clear(); },
  };
}

/* ---------------- baked library data ---------------- */
let dataJob = null;
/**
 * library.json from the bake: { cell, cols, atlas:'library-thumbs.webp', items: { id: {sx, sy, sz, slot, cell} } }.
 * Fetched once; resolves to null when the bake is not shipped.
 */
export function loadLibraryData(base = LIBRARY_DATA, fetchImpl = globalThis.fetch) {
  dataJob ??= fetchImpl(`${base}library.json`).then((r) => (r.ok ? r.json() : null)).then((data) => data && { ...data, atlasUrl: `${base}${data.atlas}` }).catch(() => null);
  return dataJob;
}
/** CSS background for one baked thumbnail, drawn at `px` pixels. */
export function thumbnailStyle(data, id, px = 96) {
  const item = data?.items?.[id];
  if (!item) return null;
  const rows = Math.ceil(Object.keys(data.items).length / data.cols);
  const col = item.cell % data.cols, row = Math.floor(item.cell / data.cols);
  return {
    backgroundImage: `url("${data.atlasUrl}")`,
    backgroundSize: `${data.cols * px}px ${rows * px}px`,
    backgroundPosition: `-${col * px}px -${row * px}px`,
    width: `${px}px`, height: `${px}px`,
  };
}
