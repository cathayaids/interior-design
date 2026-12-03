// The guide pass uses the room's current cut-away and camera. It never draws on the visible canvas.
import * as T from 'three';

function guideMaterial(source, camera) {
  const material = new T.MeshDepthMaterial();
  material.visible = source.visible && !source.transparent && !source.transmission && source.depthWrite && source.colorWrite;
  if (!material.visible) return material;
  material.side = source.side;
  material.alphaTest = source.alphaTest;
  material.opacity = source.opacity;
  if (source.alphaTest) {
    material.map = source.map;
    material.alphaMap = source.alphaMap;
  }
  material.displacementMap = source.displacementMap;
  material.displacementScale = source.displacementScale;
  material.displacementBias = source.displacementBias;
  material.clippingPlanes = source.clippingPlanes;
  material.clipIntersection = source.clipIntersection;
  material.onBeforeCompile = shader => {
    shader.uniforms.clipRange = {value:new T.Vector2(camera.near, camera.far)};
    shader.vertexShader = 'varying vec3 eyePosition;\n' + shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n eyePosition = mvPosition.xyz;');
    // Keep the stock clipping and cutout tests. Store metric depth and the rasterized triangle's normal.
    const end = shader.fragmentShader.indexOf('#ifdef USE_REVERSED_DEPTH_BUFFER');
    shader.fragmentShader = 'varying vec3 eyePosition;\nuniform vec2 clipRange;\n' + shader.fragmentShader.slice(0, end) + `
      float z = clamp((clipRange.y + eyePosition.z) / (clipRange.y - clipRange.x), 0.0, 1.0);
      float code = 1.0 + floor(z * 65534.0 + 0.5);
      vec3 n = normalize(cross(dFdx(eyePosition), dFdy(eyePosition)));
      vec2 oct = n.xy / (abs(n.x) + abs(n.y) + abs(n.z));
      if (n.z < 0.0) oct = (1.0 - abs(oct.yx)) * mix(vec2(-1.0), vec2(1.0), step(vec2(0.0), oct));
      gl_FragColor = vec4(floor(code / 256.0), mod(code, 256.0), floor((oct * 0.5 + 0.5) * 255.0 + 0.5)) / 255.0;
    }`;
  };
  return material;
}

export function readGuidePixels(renderer, scene, camera, width, height) {
  const gl = renderer.getContext();
  if (gl.isContextLost() || width !== gl.drawingBufferWidth || height !== gl.drawingBufferHeight ||
      width * height > 8388608) throw Error('guide-buffer-unavailable');
  const target = new T.WebGLRenderTarget(width, height, {minFilter:T.NearestFilter, magFilter:T.NearestFilter});
  const originalTarget = renderer.getRenderTarget();
  const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
  const hidden = new T.Material();
  hidden.visible = false;
  const clearColor = renderer.getClearColor(new T.Color()), clearAlpha = renderer.getClearAlpha();
  const background = scene.background, originalAutoClear = renderer.autoClear;
  const shadowUpdate = renderer.shadowMap.needsUpdate, shadowAutoUpdate = renderer.shadowMap.autoUpdate;
  const info = renderer.info.render;
  const counts = {calls:info.calls, triangles:info.triangles, lines:info.lines, points:info.points};
  const originals = [], replacements = new Map();
  function substitute(source) {
    if (!replacements.has(source)) replacements.set(source, guideMaterial(source, camera));
    return replacements.get(source);
  }
  try {
    scene.traverseVisible(object => {
      if (!object.material) return;
      originals.push([object, object.material]);
      if (object.isMesh) {
        object.material = Array.isArray(object.material) ? object.material.map(substitute) : substitute(object.material);
      } else {
        object.material = hidden;
      }
    });
    scene.background = null;
    renderer.autoClear = true;
    renderer.shadowMap.needsUpdate = renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.render(scene, camera);
    const pixels = new Uint8Array(width * height * 4);
    renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
    if (gl.isContextLost()) throw Error('guide-context-lost');
    return pixels;
  } finally {
    for (const [object, material] of originals) object.material = material;
    scene.background = background;
    renderer.shadowMap.needsUpdate = shadowUpdate;
    renderer.shadowMap.autoUpdate = shadowAutoUpdate;
    renderer.autoClear = originalAutoClear;
    renderer.setRenderTarget(originalTarget, face, mip);
    renderer.setClearColor(clearColor, clearAlpha);
    Object.assign(info, counts);
    target.dispose();
    hidden.dispose();
    for (const material of replacements.values()) material.dispose();
  }
}
export function encodeGuides(pixels, options) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./model-guide-worker.js', import.meta.url), {type:'module'});
    worker.onmessage = ({data}) => {
      worker.terminate();
      if (data.error) reject(Error(data.error)); else resolve(data);
    };
    worker.onerror = () => { worker.terminate(); reject(Error('guide-encoder-unavailable')); };
    worker.postMessage({pixels, ...options}, [pixels.buffer]);
  });
}
