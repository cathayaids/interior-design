import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDemoCatalog } from '../../../catalog/demo-catalog.mjs';
import test from 'node:test';
import { parseCurationInput } from '../../../api/curate-space.js';
import { curateSpace } from '../../../catalog/space-curator.mjs';
import { fitsCuration, moveCuration } from '../lib/curation.js';
import { drawingSet } from '../lib/drawings.js';
import { designEstimate } from '../lib/estimate.js';
import { canDropObject, roomLayout, roomSize } from '../lib/layout.js';
import { roomRegistry } from '../lib/room-registry.js';
import { fitsRoomShell, isRoomShell } from '../lib/room-shell.js';
import { STYLES } from '../lib/taste.js';

const roomRef = 'l-living@1';
const entry = roomRegistry[roomRef];
const payload = { w:5, d:4, h:2.8, roomRef, style:'muji', budgetTwd:35000, wall:'自然搭配', reasons:[] };

test('embedded layout and server registry describe the exact same version', () => {
  const bytes = readFileSync(new URL('../assets/' + entry.path, import.meta.url));
  const gltf = JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  const root = gltf.nodes[gltf.scenes[gltf.scene ?? 0].nodes[0]];
  assert.deepEqual(root.extras.roomLayout, entry.layout);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.checksum);
  assert.ok(isRoomShell(entry.layout));
  const malformed = structuredClone(entry.layout);
  malformed.floor[2] = malformed.floor[5];
  assert.equal(isRoomShell(malformed), false);
});

test('notch, columns and the door swing are excluded from drops and quote placements', () => {
  const request = parseCurationInput(payload);
  const geometry = roomLayout(payload);
  for (const [x,z] of [[1.7,-1.2],[-1.7,-1.45],[2,0],[2.22,1.66]]) {
    const placement = {x,z,sx:0.2,sz:0.2,height:0.6,rotationDegrees:0};
    assert.equal(fitsRoomShell(entry.layout,placement),false);
    assert.equal(fitsCuration([{placement}],request),false);
    assert.equal(canDropObject(geometry,'table',{x,z}),false);
  }
  assert.equal(canDropObject(geometry,'table',{x:0.45,z:1.1}),true);
});

test('API uses the registered geometry and rejects unknown versions or mismatched dimensions', t => {
  assert.equal(parseCurationInput({...payload,roomRef:'l-living@2'}),null);
  assert.equal(parseCurationInput({...payload,w:5.1}),null);
  const request = parseCurationInput(payload);
  const fixture = mkdtempSync(join(tmpdir(), 'room-shell-catalog-'));
  const dbPath = join(fixture, 'catalog.sqlite');
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  createDemoCatalog(dbPath);
  const { options } = curateSpace({dbPath,request});
  assert.ok(options.length > 0);
  const [suite] = options;
  assert.equal(suite.room.roomRef,roomRef);
  assert.ok(fitsCuration(suite.furnitureQuote.items,request));
  assert.equal(moveCuration(suite,payload,'chair',1.7,-0.55),null);
});

test('bound room floorplan and estimate use model geometry; legacy project retains standard sheets', () => {
  const cond = {space:'客廳',age:'新成屋',roomRef};
  const look = STYLES.muji;
  const est = designEstimate(cond,look);
  assert.equal(est.ping,5.3);
  assert.equal(roomSize(cond,est.ping).w,5);
  assert.equal(est.items.some(item => item.key==='cabinet'),false);
  const sheets = drawingSet(cond,look,est,'2026-11-26');
  assert.equal(sheets.length,1);
  for (const id of ['column-a','column-b','swing-a']) assert.match(sheets[0].svg,new RegExp(id));
  assert.equal(drawingSet({...cond,roomRef:undefined},look,est,'2026-11-26').length,6);
});
