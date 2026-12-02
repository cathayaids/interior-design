// Measure 3D assets the way the live view normalises them, without decoding a mesh (AD-063, catalog-schema-assessment.md 3.3).
// A GLB's JSON already carries every POSITION accessor's min / max; with the node transforms that gives the same box
// three.js's Box3.setFromObject() takes from the loaded model. Then rotY, scale and the fit rules of model-library.js
// (fitScale) are applied, so the result is the asset's bbox after normalisation: metres, +y up, front +z.
// Pure: give it the GLB bytes; works in Node (scripts, tests) and in the browser.
import * as T from 'three';
import { fitScale } from './model-library.js';
import { mToMm } from './units.js';

/** Catalogue tolerance between an item's size and its asset's bbox, per side (AD-045 8.1, in millimetres). */
export const TOLERANCE_MM = { loose: 30, strict: 10 };
/** Pieces that must stand against or hang on a wall get the strict tolerance (AD-045 §4 `wall`). */
export const toleranceFor = (wall) => (wall === 'require' || wall === 'mounted' ? TOLERANCE_MM.strict : TOLERANCE_MM.loose);

const NORMALISED_SCALE = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

/** The JSON chunk of a GLB (Uint8Array / Buffer / ArrayBuffer). */
export function glbJson(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (view.getUint32(0, true) !== 0x46546c67) throw new Error('not a GLB file');
  const length = view.getUint32(12, true);
  if (view.getUint32(16, true) !== 0x4e4f534a) throw new Error('GLB: first chunk is not JSON');
  return JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + length)));
}

/**
 * Box of the default scene of a glTF `json`, with `root` (a Matrix4, e.g. the rotY / scale of normalisation) applied
 * on top. Same box as Box3.setFromObject (non-precise): each primitive's local box, its 8 corners in world space.
 */
export function sceneBox(json, root = new T.Matrix4()) {
  const box = new T.Box3(), corner = new T.Vector3();
  const visit = (index, parent) => {
    const n = json.nodes[index], local = new T.Matrix4();
    if (n.matrix) local.fromArray(n.matrix);
    else local.compose(new T.Vector3(...(n.translation ?? [0, 0, 0])), new T.Quaternion(...(n.rotation ?? [0, 0, 0, 1])), new T.Vector3(...(n.scale ?? [1, 1, 1])));
    const world = parent.clone().multiply(local);
    if (n.mesh != null) for (const p of json.meshes[n.mesh].primitives) {
      const a = json.accessors[p.attributes.POSITION];
      if (!a?.min || !a?.max) throw new Error(`mesh ${n.mesh}: POSITION has no min / max`);
      const k = a.normalized ? 1 / NORMALISED_SCALE[a.componentType] : 1;
      const lo = a.min.map((v) => v * k), hi = a.max.map((v) => v * k);
      for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) box.expandByPoint(corner.set(x, y, z).applyMatrix4(world));
    }
    for (const c of n.children ?? []) visit(c, world);
  };
  for (const r of json.scenes[json.scene ?? 0].nodes) visit(r, root);
  if (box.isEmpty()) throw new Error('no meshes in the default scene');
  return box;
}

/**
 * Normalised size of a model, as model-library.js fitModel() makes it: turn by cfg.rotY (degrees), multiply by
 * cfg.scale, then fitScale (centimetre models ÷ 100, maxH / maxW caps). Returns metres and whole millimetres:
 *   { m: {x, y, z}, bboxMm: {w, d, h}, raw: {x, y, z} (the file as authored, metres), k (the fit scale) }
 */
export function normalisedSize(json, cfg = {}) {
  const root = new T.Matrix4().makeRotationY(T.MathUtils.degToRad(cfg.rotY ?? 0)).multiply(new T.Matrix4().makeScale(cfg.scale ?? 1, cfg.scale ?? 1, cfg.scale ?? 1));
  const size = sceneBox(json, root).getSize(new T.Vector3());
  const k = fitScale(size, cfg);
  const m = { x: size.x * k, y: size.y * k, z: size.z * k };
  const raw = sceneBox(json).getSize(new T.Vector3());
  return { m, bboxMm: { w: mToMm(m.x), d: mToMm(m.z), h: mToMm(m.y) }, raw: { x: raw.x, y: raw.y, z: raw.z }, k };
}

/** Same for an already-built three.js object (procedural assets): its box after normalisation, in whole millimetres. */
export function objectSize(object) {
  object.updateMatrixWorld(true);
  const s = new T.Box3().setFromObject(object).getSize(new T.Vector3());
  return { m: { x: s.x, y: s.y, z: s.z }, bboxMm: { w: mToMm(s.x), d: mToMm(s.z), h: mToMm(s.y) } };
}

/**
 * The catalogue's tolerance check (CI now, the server's submit / publish check later, assessment 4.3): an item's size
 * against its asset's measured bbox, each side on its own (no trading width for depth). Whole millimetres.
 * Returns [] when it fits, else one entry per side that is off: { side, size, bbox, diff, tolerance }.
 */
export function toleranceProblems(sizeMm, bboxMm, wall = 'none') {
  const tolerance = toleranceFor(wall), out = [];
  for (const side of ['w', 'd', 'h']) {
    const diff = sizeMm[side] - bboxMm[side];
    if (!Number.isSafeInteger(sizeMm[side]) || !Number.isSafeInteger(bboxMm[side])) out.push({ side, size: sizeMm[side], bbox: bboxMm[side], diff: NaN, tolerance });
    else if (Math.abs(diff) > tolerance) out.push({ side, size: sizeMm[side], bbox: bboxMm[side], diff, tolerance });
  }
  return out;
}
