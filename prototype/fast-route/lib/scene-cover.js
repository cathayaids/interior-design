import * as T from 'three';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const COVER_WIDTH = 768;
const COVER_HEIGHT = 512;
export const COVER_ASPECT = COVER_WIDTH / COVER_HEIGHT;

/** Project the model bounds onto the camera axes, then center and fit them to the current viewport. */
export function fitHomeOverview(camera, bounds, aspect, direction = new T.Vector3(0.85, 1.75, 1.25), padding = 1.18) {
  const center = bounds.getCenter(new T.Vector3());
  const distance = Math.max(bounds.getSize(new T.Vector3()).length(), 1) * 2;
  camera.position.copy(direction).normalize().multiplyScalar(distance).add(center);
  camera.lookAt(center);
  camera.updateMatrixWorld();
  const point = new T.Vector3();
  let halfWidth = 0, halfHeight = 0;
  for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) {
    for (const z of [bounds.min.z, bounds.max.z]) {
      point.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
      halfWidth = Math.max(halfWidth, Math.abs(point.x));
      halfHeight = Math.max(halfHeight, Math.abs(point.y));
    }
  }
  halfHeight = Math.max(halfHeight, halfWidth / aspect) * padding;
  camera.left = -halfHeight * aspect;
  camera.right = halfHeight * aspect;
  camera.top = halfHeight;
  camera.bottom = -halfHeight;
  camera.near = 0.01;
  camera.far = distance * 3;
  camera.updateProjectionMatrix();
  return center;
}

// Use the mounted renderer and a separate camera. The visible canvas and controls keep their size and pose.
export function renderSceneCover(renderer, scene, camera) {
  return renderSceneImage(renderer, scene, camera, COVER_WIDTH, COVER_HEIGHT, 4);
}

export function renderSceneImage(renderer, scene, camera, width, height, samples = 0) {
  const image = document.createElement('canvas');
  image.width = width;
  image.height = height;
  const context = image.getContext('2d');
  if (!context) return null;
  const source = new T.WebGLRenderTarget(width, height, {type:T.HalfFloatType, samples});
  const output = new T.WebGLRenderTarget(width, height, {depthBuffer:false});
  const color = new OutputPass();
  const prior = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(source);
    renderer.render(scene, camera);
    color.render(renderer, output, source);
    const pixels = new Uint8Array(width * height * 4);
    renderer.readRenderTargetPixels(output, 0, 0, width, height, pixels);
    const rowSize = width * 4;
    const rgba = context.createImageData(width, height);
    for (let y = 0; y < height; y++) {
      const offset = (height - 1 - y) * rowSize;
      rgba.data.set(pixels.subarray(offset, offset + rowSize), y * rowSize);
    }
    // Do not replace a working cover if the GPU returns an empty buffer.
    if (!rgba.data.some((value, index) => index % 4 === 3 && value === 255)) return null;
    context.putImageData(rgba, 0, 0);
    context.globalCompositeOperation = 'destination-over';
    context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--stage').trim() || '#eee9e2';
    context.fillRect(0, 0, width, height);
    return image;
  } finally {
    renderer.setRenderTarget(prior);
    color.dispose();
    output.dispose();
    source.dispose();
  }
}

// Allow the settled scene to paint and avoid running the optional capture during the initial interaction.
export function scheduleSceneCover(container, take, save) {
  return setTimeout(() => {
    if (!container.isConnected) return;
    try {
      const image = take();
      if (!image) return;
      image.toBlob(blob => {
        if (!blob || !container.isConnected) return;
        const reader = new FileReader();
        reader.onload = () => { if (container.isConnected) save(reader.result); };
        reader.readAsDataURL(blob);
      }, 'image/jpeg', 0.82);
    } catch { /* Leave the previous cover when capture is unavailable. */ }
  }, 180);
}
