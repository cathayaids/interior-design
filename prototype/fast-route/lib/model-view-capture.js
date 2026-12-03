// Model-view capture is local to the current 3D result. The two files travel together, independently of room photos.
import { photoDigest as sha256 } from './plan-client.js';

export async function captureModelView(scope, scene) {
  const {projectId, projectGeneration, roomId, roomName, modelVersion} = scope;
  if (!projectId || !projectGeneration || !roomId || !Number.isSafeInteger(modelVersion) || modelVersion < 1) {
    throw new Error('missing-model-scope');
  }
  const captureId = crypto.randomUUID();
  const {image, inputs, ...frame} = scene.captureFrame();
  const png = await image;
  const [imageSha256, modelInputSha256] = await Promise.all([sha256(png), sha256(new Blob([inputs]))]);
  const manifest = {schema:'model-view/v1', captureId, projectId, projectGeneration, roomId, roomName,
    modelVersion, modelInputSha256, ...frame, image:{file:captureId + '.png', mime:png.type, bytes:png.size, sha256:imageSha256}};
  const material = new FormData();
  material.append('frame', png, manifest.image.file);
  material.append('manifest', new Blob([JSON.stringify(manifest, null, 2)], {type:'application/json'}), captureId + '.json');
  return {material, manifest};
}
