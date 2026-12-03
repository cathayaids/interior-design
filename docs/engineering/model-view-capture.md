# D′ model-view capture

In a project result, rotate the room or enter walk mode, choose a time of day and press **拍成照片**. The two downloads are the pixels from that Three.js camera and a small JSON manifest. Closing the dialog releases its temporary URLs. This slice has no render job, photo album or paid API call.

## Material for a render job

`captureModelView(scope, scene)` returns `{manifest, material}`. The latter is a standard multipart FormData, ready for a future server adapter. Its two file fields are:

| Field | File | Contents |
| --- | --- | --- |
| frame | `<captureId>.png` | The complete drawing buffer at its actual pixel dimensions, including alpha. No crop or page controls. |
| manifest | `<captureId>.json` | UTF-8 JSON with the schema below. |

| Manifest field | Meaning |
| --- | --- |
| schema, captureId | Literal `model-view/v1` and a UUID for this shutter press. Keep this ID if retrying submission of the same pair. |
| projectId, projectGeneration, roomId, roomName | Local project ID, storage generation, stable room ID and display name at capture. The first three identify scope. The display name is only a label. |
| modelVersion, modelInputSha256 | The app's integer `layoutVersion` and SHA-256 of the renderer's serialized look and room inputs. Model versions can recur after undo, and some finish edits keep the same version number. Preserve both fields. The hash identifies inputs within this renderer implementation. It does not certify furniture or asset equality. |
| capturedAt, mode, width, height | UTC ISO timestamp, `orbit` or `walk`, drawing-buffer width and height in pixels. |
| lightTime, lightsOn | Actual renderer state. `morning`, `noon`, `evening` or `night`, plus the independent indoor lamp switch. |
| camera | Perspective camera. `world` and `projection` are 16-number Three.js column-major matrices. World coordinates use metres. Lens values are `fov` (degrees), `aspect`, `zoom`, `near`, `far` and `filmOffset`. Use the matrices when replaying, including the portrait projection shift. |
| image | File name, PNG MIME type, byte length, and SHA-256 of the PNG bytes. |

The viewer renders once with its existing render path, requests PNG encoding and copies the camera and lighting in the same JavaScript turn. Scope is bound before the first await. An unfinished replacement scene, missing generation, lost context, pending proposal or flat plan produces no downloadable frame. A room switch or page change disposes the old dialog. Source-room photos and their IDs are never inputs to this capture contract.

The consumer must authenticate the project before writing anything remotely. Local IDs, a UUID and hashes can tie the files together but confer no access rights. At ingest check scope, schema, file name, decoded dimensions, byte limit and digest before reserving a new job. Store generated images and local-edit derivatives under the capture/job, separately from the design and quote. RGB is the only render pass in v1. Depth, normal/edge passes, model comparison, and persisted access-controlled storage need separate implementation.

## Reproduce locally

Build with the repository's dependencies and Playwright browsers installed:

```sh
node scripts/seed-demo-catalog.mjs
V120_PUBLIC_DEFAULT=1 sh scripts/build-site.sh
env -i PATH="$PATH" PORT=18984 node scripts/dev-server.mjs
```

In another terminal:

```sh
node --test prototype/fast-route/test/model-view-capture.test.mjs
node prototype/wireframe/model-view-capture.e2e.mjs http://127.0.0.1:18984/ webkit 390 /tmp/model-view-phone
node prototype/wireframe/model-view-capture.e2e.mjs http://127.0.0.1:18984/ chromium 1440 /tmp/model-view-desktop
```

The test builds one synthetic project with the generation fixture, reopens a later synthetic version of that project, and intercepts API traffic. A local receiver parses a multipart request. It checks scope, PNG signature, dimensions, image variance, hash, camera matrices and the saved draft before and after capture. It never submits the image to a network service.

## D′0 / D′1 same-camera geometry inputs

The two-argument call still yields the v1 form described above. The initial result-page shutter uses it. In its dialog, **擷取同視角三份素材** takes a fresh shutter with `captureModelView(scope, scene, {guides:true})`. Use the RGB from this new set when submitting its guides. Each shutter has its own capture ID and timestamp. Calling the default method has no geometry readback, PNG worker or network dependency.

The v2 form contains `frame`, `depth`, `lines` and `manifest`. All are local files. The manifest uses `schema: "model-view/v2"` and keeps the v1 scope, camera, light and image fields. `depth` and `lines` each have `file`, `mime`, `bytes`, `sha256` and `encoding`. The file names use the same UUID plus `-depth.png` or `-lines.png`. An incomplete set rejects as a unit. There is no database write. Original room photos, the quote and the model have no capture fields added to them.

| Input | Raster contract | Use |
| --- | --- | --- |
| RGB | Existing Three.js output, native drawing-buffer size and alpha. Includes the effects of lighting, shadows, transparency and visible overlays. | Material, composition and light reference. |
| Depth | Lossless 16-bit grayscale PNG, top-left origin. 0 = no participating surface. For an unsigned sample q from 1 through 65535, **metres = far − (q − 1) × (far − near) / 65534**. Decode native samples without display gamma, rescaling or 8-bit conversion. | Axial distance along the camera's forward axis to the nearest included mesh sample. Nearer pixels are brighter. This measures the rendered model geometry. |
| Lines | Lossless 8-bit grayscale PNG, same origin and grid. Black = visible geometry edge, white = no line. Four-connected neighbours detect silhouettes, triangle-face normal changes of at least about 30°, and foreground depth breaks exceeding the larger of 2 cm and three quantization steps measured against the local face plane. | Condition the image around visible form and occlusion. This is a raster edge guide with pixel/angle thresholds. It provides no furniture identity, hidden edges, material seams, or CAD curves. |

The room renderer applies its normal cutaway and RGB path, snapshots its canvas, then rasterizes the **same room scene with the same camera** into one single-sample RGBA8 target before yielding to the event loop. RG holds the two depth bytes. BA holds an octahedral encoding of the camera-space triangle normal for the edge detector. A short-lived worker flips the row order and produces the two PNGs. The original renderer draws between gestures on demand. The extra geometry pass only runs on explicit v2 capture. GPU work/readback can still pause the main thread briefly. The 8,388,608-pixel limit bounds its temporary working set. The RGB path has its previous limit. If WebGL, readback, a worker or deflate is unavailable, the v2 UI reports failure and keeps the original RGB downloads.

`surfacePolicy: "opaque-and-alpha-tested-meshes"` means visible, colour- and depth-writing meshes, with source face culling, clipping and opaque-material alpha cutouts. Blended or transmissive materials (including glass and sheers), labels, additive halo sprites and separate edit overlays do not contribute a surface. An opaque window backdrop is a model surface. An occluded object does not produce a hidden line. Texture, bump, shadows, material colour and AO do not create edges. Shadows in RGB use the existing shadow map and, where enabled, the normal GTAO composer. The guide pass neither uses the light's depth map as camera depth nor updates it. RGB antialiasing and transparency can soften or colour boundary pixels differently from the single-sample guides.

To reconstruct a pixel in the camera frame, use its centre, the full stored projection, and its decoded axial distance; then transform by the stored camera world matrix. Reuse the camera's portrait film shift. Any crop or resize downstream must apply the same transform to all three inputs; interpolating depth across background or object boundaries creates spurious distances.

### Reproduce

With the loopback server running as above, run:

```sh
node --test prototype/fast-route/test/model-view-capture.test.mjs prototype/fast-route/test/model-guide-encoder.test.mjs
node prototype/wireframe/model-guide-geometry.e2e.mjs http://127.0.0.1:18984/ chromium
node prototype/wireframe/model-guide-geometry.e2e.mjs http://127.0.0.1:18984/ webkit
node prototype/wireframe/model-view-capture.e2e.mjs http://127.0.0.1:18984/ chromium 320 /tmp/views-320 --guides
node prototype/wireframe/model-view-capture.e2e.mjs http://127.0.0.1:18984/ webkit 390 /tmp/views-390 --guides
node prototype/wireframe/model-view-capture.e2e.mjs http://127.0.0.1:18984/ chromium 1440 /tmp/views-1440 --guides
```

The calibrated fixture has opaque planes at 2 and 4 metres, glass at 1.5 metres, a fully occluded patch at 3 metres and an opaque-material alpha cutout at 1 metre. It samples native 16-bit values and checks four visible edges at their exact pixels. It also tests WebGL context loss and restores renderer state on a readback exception. The project flow uses fixture responses, runs the legacy RGB path every time, and inspects the v2 files without sending them anywhere.

A future render service needs a tested adapter for its accepted depth/line convention, authenticated project and version binding, idempotent jobs, quotas, private storage and a retention decision. Its results and local edits belong in a gallery. Furniture consistency, a completed AI image, model pricing and a render time guarantee cannot be inferred from these three guides.
