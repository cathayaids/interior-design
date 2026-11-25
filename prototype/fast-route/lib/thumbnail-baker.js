// Library thumbnails rendered from the real scanned models: one small offscreen renderer, a soft three-quarter studio
// view, transparent background. Used offline (tools/bake-library.html) to bake the atlas the library panel shows, and
// at runtime for a model that is not in the baked atlas yet.
import * as T from 'three';

/** Camera distance that fits a bounding sphere of `radius` in a vertical field of view `fov` (degrees), with a margin. */
export const fitDistance = (radius, fov, margin = 1.12) => (radius * margin) / Math.sin(T.MathUtils.degToRad(fov) / 2);

/**
 * @param {{size?:number}} opts size: thumbnail edge in pixels
 */
export function createThumbnailBaker({ size = 160 } = {}) {
  const canvas = document.createElement('canvas');
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new T.Scene();
  scene.add(new T.HemisphereLight('#fffaf2', '#b9a58c', 2.1));
  const key = new T.DirectionalLight('#fff1dc', 2.4); key.position.set(2.5, 4, 3.5); scene.add(key);
  const rim = new T.DirectionalLight('#dfe8ff', 0.8); rim.position.set(-3, 2, -2); scene.add(rim);
  const camera = new T.PerspectiveCamera(28, 1, 0.01, 100);
  const sphere = new T.Sphere(), box = new T.Box3();

  /** Render `object` (footprint centred, standing on y = 0, front facing +z) and return the renderer's canvas. */
  const render = (object) => {
    scene.add(object);
    object.updateMatrixWorld(true);
    box.setFromObject(object); box.getBoundingSphere(sphere);
    const d = fitDistance(sphere.radius, camera.fov);
    // three-quarter view from the front right, a little above: how a piece reads in a catalogue
    const dir = new T.Vector3(0.62, 0.42, 1).normalize();
    camera.position.copy(sphere.center).addScaledVector(dir, d);
    camera.near = d / 50; camera.far = d * 4; camera.updateProjectionMatrix();
    camera.lookAt(sphere.center);
    renderer.render(scene, camera);
    scene.remove(object);
    return canvas;
  };
  return {
    size,
    /** One thumbnail as a new canvas. */
    bake(object) {
      const out = document.createElement('canvas'); out.width = out.height = size;
      out.getContext('2d').drawImage(render(object), 0, 0);
      return out;
    },
    /** Many thumbnails into one atlas canvas, row by row, `cols` per row. Returns {canvas, cells:{id: index}}. */
    atlas(entries, cols = 8) {
      const rows = Math.ceil(entries.length / cols);
      const out = document.createElement('canvas'); out.width = cols * size; out.height = rows * size;
      const ctx = out.getContext('2d'), cells = {};
      entries.forEach(([id, object], i) => {
        ctx.drawImage(render(object), (i % cols) * size, Math.floor(i / cols) * size);
        cells[id] = i;
      });
      return { canvas: out, cells, cols, rows };
    },
    dispose() { renderer.dispose(); renderer.forceContextLoss(); },
  };
}
