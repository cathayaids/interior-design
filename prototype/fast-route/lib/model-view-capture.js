// Model-view capture is local to the current 3D result. The two files travel together, independently of room photos.
import { photoDigest as sha256 } from './plan-client.js';

async function describe(blob, file) {
  return {file, mime:blob.type, bytes:blob.size, sha256:await sha256(blob)};
}

export async function captureModelView(scope, scene, {guides = false} = {}) {
  const {projectId, projectGeneration, roomId, roomName, modelVersion} = scope;
  if (!projectId || !projectGeneration || !roomId || !Number.isSafeInteger(modelVersion) || modelVersion < 1) {
    throw new Error('missing-model-scope');
  }
  const captureId = crypto.randomUUID();
  const {image, geometry, inputs, ...frame} = scene.captureFrame({guides});
  const [png, layers, modelInputSha256] = await Promise.all([image, geometry, sha256(new Blob([inputs]))]);
  const manifest = {schema:guides ? 'model-view/v2' : 'model-view/v1', captureId, projectId, projectGeneration,
    roomId, roomName, modelVersion, modelInputSha256, ...frame, image:await describe(png, captureId + '.png')};
  const material = new FormData();
  material.append('frame', png, manifest.image.file);
  if (guides) {
    if (!layers?.depth?.size || !layers?.lines?.size) throw Error('incomplete-guide-set');
    const [depth, lines] = await Promise.all(['depth','lines'].map(key => describe(layers[key], captureId+'-'+key+'.png')));
    manifest.depth = {...depth, encoding:'eye-z-linear-gray16-near-white', background:0};
    manifest.lines = {...lines, encoding:'visible-geometry-gray8-black-lines', creaseDegrees:30};
    manifest.surfacePolicy = 'opaque-and-alpha-tested-meshes';
    material.append('depth', layers.depth, depth.file);
    material.append('lines', layers.lines, lines.file);
  }
  material.append('manifest', new Blob([JSON.stringify(manifest, null, 2)], {type:'application/json'}), captureId + '.json');
  return {material, manifest};
}
