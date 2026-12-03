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
