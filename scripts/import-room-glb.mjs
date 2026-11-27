import { readFile, writeFile, copyFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { isRoomShell } from '../prototype/fast-route/lib/room-shell.js';
const source = process.argv[2];
if (!source) throw new Error('Usage: node scripts/import-room-glb.mjs ROOM.glb');
const bytes = await readFile(source);
assert.ok(bytes.length >= 28 && bytes.length <= 30 * 1024 * 1024, 'Invalid GLB size');
assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
assert.equal(bytes.readUInt32LE(4), 2);
assert.equal(bytes.readUInt32LE(8), bytes.length);
const jsonLength = bytes.readUInt32LE(12);
assert.equal(bytes.toString('ascii', 16, 20), 'JSON');
assert.ok(jsonLength > 0 && jsonLength % 4 === 0 && jsonLength + 28 <= bytes.length);
assert.equal(bytes.toString('ascii', jsonLength + 24, jsonLength + 28), 'BIN\0');
assert.equal(bytes.readUInt32LE(jsonLength + 20) + jsonLength + 28, bytes.length);
const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength));
assert.ok(gltf.buffers?.length === 1 && !gltf.buffers[0].uri && (gltf.images ?? []).every(image => !image.uri),
  'Room GLB must be self-contained');
const roots = gltf.scenes[gltf.scene ?? 0]?.nodes ?? [];
assert.equal(roots.length, 1, 'Expected a single room root node');
const root = gltf.nodes[roots[0]];
assert.ok(!root.matrix && !root.translation && !root.rotation && !root.scale,
  'Room root must use the GLB coordinate origin without transforms');
const layout = root.extras?.roomLayout;
assert.ok(isRoomShell(layout), 'Invalid extras.roomLayout');
const ids = new Set();
const visited = new Set();
function collect(index) {
  assert.ok(Number.isSafeInteger(index) && gltf.nodes[index] && !visited.has(index), 'Invalid node hierarchy');
  visited.add(index);
  const node = gltf.nodes[index];
  if (node.extras?.componentId) {
    assert.ok(!ids.has(node.extras.componentId), 'Duplicate component ID');
    ids.add(node.extras.componentId);
  }
  for (const child of node.children ?? []) collect(child);
}
collect(roots[0]);
for (const id of ['floor', ...layout.walls.map(wall => wall.id),
  ...layout.obstacles.filter(item => item.kind === 'column').map(item => item.id)]) {
  assert.ok(ids.has(id), 'Missing corresponding geometry node: ' + id);
}
const checksum = createHash('sha256').update(bytes).digest('hex');
const key = layout.roomId + '@' + layout.version;
const path = 'rooms/' + layout.roomId + '-v' + layout.version + '.glb';
const target = new URL('../prototype/fast-route/assets/' + path, import.meta.url);
const registryUrl = new URL('../prototype/fast-route/lib/room-registry.js', import.meta.url);
const { roomRegistry = {} } = await import(registryUrl.href).catch(error => {
  if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
  return {};
});
assert.ok(!roomRegistry[key] || roomRegistry[key].checksum === checksum, 'Use a new version for changed geometry');
await mkdir(new URL('.', target), { recursive: true });
await copyFile(source, target);
roomRegistry[key] = { layout, path, checksum };
await writeFile(registryUrl, 'export const roomRegistry = ' + JSON.stringify(roomRegistry, null, 2) + ';\n');
console.log('Registered room ' + key);
