// AD-089 (F-061-4): local drafts converted to RoomState v2 when opened (lib/draft-v2.js).
import '../../prototype/fast-route/test/three-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { seedCatalog } from '../../scripts/catalog-fixture.mjs';
import { catalogDocument } from '../../server/catalog-document.js';
import { createCatalogResolver } from '../../prototype/fast-route/lib/catalog-resolver.js';
import { adaptCatalogDocument } from '../../prototype/fast-route/lib/catalog-adapter.js';
import { installEditFurniture } from '../../prototype/fast-route/lib/edit-furniture-catalog.js';
import { apply, setCatalog, emptyRoomState } from '../../prototype/fast-route/lib/edit-commands.js';
import { convertV1ToV2 } from '../../prototype/fast-route/lib/room-convert.js';
import { placementKeys, setPlacementCatalog } from '../../prototype/fast-route/lib/placements-layout.js';
import { colourwaysOf, sizeAdjustedNotice } from '../../prototype/fast-route/lib/editor-v2.js';
import { V1_BACKUP_MS, checkImportedRoom, convertDraftRooms, expireV1Backup, noteCatalogRevision }
  from '../../prototype/fast-route/lib/draft-v2.js';

const folder = mkdtempSync(join(tmpdir(), 'ad089-'));
let doc;
try { seedCatalog({db:join(folder, 'catalog.sqlite')}); const db = new DatabaseSync(join(folder, 'catalog.sqlite')); try { doc = catalogDocument(db); } finally { db.close(); } }
finally { rmSync(folder, {recursive:true, force:true}); }
const catalog = createCatalogResolver(doc), adapted = adaptCatalogDocument(doc);
installEditFurniture(adapted.furniture); setCatalog(adapted.catalogue, adapted.library.items); setPlacementCatalog(catalog);

const living = {w:5.6, d:4.7, h:2.8, space:'客廳'};
const bedroom = {w:4.2, d:3.6, h:2.8, space:'臥室'};
const at = (state, key) => state.placements.find(p => placementKeys(state, catalog)[p.instanceId] === key);
const NOW = Date.UTC(2026, 11, 4);
const v1Moved = () => apply(emptyRoomState(), {op:'move', target:'chair', x:1.2, z:0.4}, {...living, edits:emptyRoomState()});

test('an edited v1 room becomes v2 as converted, with its v1 edits backed up and the undo steps dropped', () => {
  const edits = v1Moved(), space = {id:'s-bed', edits:apply(emptyRoomState(), {op:'remove', target:'nightA'}, {...bedroom, edits:emptyRoomState()})};
  const state = {style:0, edits, spaces:[space], history:[{label:'單椅已移動'}], future:[{label:'x'}]};
  const result = convertDraftRooms(state, [
    {target:state, spaceId:null, room:living, edits, colourways:{sofa:false, chair:false}},
    {target:space, spaceId:'s-bed', room:bedroom, edits:space.edits},
  ], catalog, {now:NOW});
  assert.equal(result.converted, 2);
  assert.equal(result.historyCleared, true);
  assert.deepEqual([state.history, state.future], [[], []], 'D10 (a): undo stops at the conversion');
  assert.deepEqual(state.edits, convertV1ToV2(living, edits, catalog).state, 'the same placements as the converter draws');
  assert.deepEqual(state.editsBaseline, state.edits, 'D9 (a): the baseline is the converted room');
  assert.equal(space.edits.v, 2);
  assert.ok(!space.edits.placements.some(p => placementKeys(space.edits, catalog)[p.instanceId] === 'nightA'));
  assert.deepEqual(state.v1Backup.rooms.map(room => [room.spaceId, room.edits.v ?? 1]), [[null, 1], ['s-bed', 1]]);
  assert.deepEqual(state.v1Backup.rooms[0].edits, edits);
  assert.equal(state.v1Backup.keepUntil, NOW + V1_BACKUP_MS);
  assert.equal(state.catalogRevisionCreated, catalog.revision);
});

test('nothing to convert: v2 rooms and a draft without v1 rooms keep their history', () => {
  const v2 = convertV1ToV2(living, v1Moved(), catalog).state;
  const state = {style:0, edits:v2, history:[{label:'a'}], future:[]};
  const result = convertDraftRooms(state, [{target:state, spaceId:null, room:living, edits:v2}], catalog, {now:NOW});
  assert.deepEqual(result, {converted:0, losses:[], historyCleared:false});
  assert.equal(state.history.length, 1);
  assert.equal(state.v1Backup, undefined);
  // A conversion without any undo step says nothing about undo.
  const quiet = {style:0, edits:v1Moved(), history:[], future:[]};
  assert.equal(convertDraftRooms(quiet, [{target:quiet, spaceId:null, room:living, edits:quiet.edits}], catalog, {now:NOW}).historyCleared, false);
});

test('D11 (a): the living room colourways become finishes; the style default needs none', () => {
  const edits = v1Moved(), state = {style:1, edits, history:[], future:[]};
  convertDraftRooms(state, [{target:state, spaceId:null, room:living, edits, colourways:{sofa:true, chair:true}}], catalog, {now:NOW});
  assert.equal(at(state.edits, 'sofa').selection.finishOptionId, undefined, 'fog is style 1\'s own sofa');
  assert.equal(at(state.edits, 'chair').selection.finishOptionId, 'piece/chair/green');
  assert.deepEqual(colourwaysOf(state.edits, 1, catalog), {sofa:true, chair:true});
  assert.deepEqual(state.v1Backup.rooms[0].colourways, {sofa:true, chair:true});
});

test('own sketches are re-keyed by instance id, out of the v2 state', () => {
  const edits = apply(emptyRoomState(), {op:'own', w:80, d:60, h:75, x:0.5, z:0.5, sketch:'data:image/png;base64,AAAA'}, {...living, edits:emptyRoomState()});
  const state = {style:0, edits, history:[], future:[]};
  convertDraftRooms(state, [{target:state, spaceId:null, room:living, edits}], catalog, {now:NOW});
  const own = state.edits.placements.find(p => p.custom);
  assert.deepEqual(state.ownSketches, {[own.instanceId]:'data:image/png;base64,AAAA'});
  assert.ok(!JSON.stringify(state.edits).includes('base64'));
  assert.equal(state.v1Backup.rooms[0].edits.own[0].sketch, 'data:image/png;base64,AAAA', 'the backup keeps it too');
});

test('a second conversion adds to the backup and starts its 30 days again; the backup ends after them', () => {
  const state = {style:0, edits:v1Moved(), history:[], future:[], spaces:[{id:'s2', edits:v1Moved()}]};
  convertDraftRooms(state, [{target:state, spaceId:null, room:living, edits:state.edits}], catalog, {now:NOW});
  const later = NOW + 86400000;
  convertDraftRooms(state, [{target:state.spaces[0], spaceId:'s2', room:living, edits:state.spaces[0].edits}], catalog, {now:later});
  assert.equal(state.v1Backup.at, NOW);
  assert.equal(state.v1Backup.keepUntil, later + V1_BACKUP_MS);
  assert.deepEqual(state.v1Backup.rooms.map(room => room.spaceId), [null, 's2']);
  assert.equal(expireV1Backup(state, later + V1_BACKUP_MS - 1), false);
  assert.equal(expireV1Backup(state, later + V1_BACKUP_MS), true);
  assert.equal(state.v1Backup, undefined);
  assert.equal(expireV1Backup(state, later + V1_BACKUP_MS), false);
});

test('plan 8.3: catalogue revisions are recorded only for a project with v2 rooms, and only when they change', () => {
  const state = {};
  assert.equal(noteCatalogRevision(state, catalog, false), false);
  assert.deepEqual(state, {});
  assert.equal(noteCatalogRevision(state, catalog, true), true);
  assert.deepEqual(state, {catalogRevisionCreated:catalog.revision, catalogRevisionSeen:catalog.revision});
  assert.equal(noteCatalogRevision(state, catalog, true), false, 'opening again writes nothing');
  assert.equal(noteCatalogRevision(state, {revision:catalog.revision + 1}, true), true);
  assert.deepEqual(state, {catalogRevisionCreated:catalog.revision, catalogRevisionSeen:catalog.revision + 1});
});

test('a v2 draft file: an edited size comes back into the catalogue range with a notice; a broken state is refused', () => {
  const state = convertV1ToV2(living, emptyRoomState(), catalog).state;
  Object.assign(at(state, 'rug'), {sizeMm:{w:3700, d:1950}, origin:'user'});
  const room = {...living, key:'room', catalog};
  const checked = checkImportedRoom(state, room, catalog);
  assert.equal(checked.ok, true);
  assert.deepEqual(at(checked.state, 'rug').sizeMm, {w:3500, d:1900});
  assert.equal(sizeAdjustedNotice(checked.sizeAdjusted, checked.state, () => '地毯', catalog), '地毯已調成可用的最大尺寸 3.5 公尺。');
  assert.deepEqual(checkImportedRoom(checked.state, room, catalog).sizeAdjusted, [], 'a checked room checks clean');
  assert.throws(() => checkImportedRoom({...state, placements:[...state.placements, state.placements[0]]}, room, catalog));
});
