// AD-089 (F-061-4): a saved local draft whose rooms are still RoomState v1 becomes v2 when it is opened.
//   - Each edited v1 room is converted with convertV1ToV2 (the drawing does not change: AD-083 golden rooms). The
//     living room's sofa／chair colourways become finishOptionId (D11 a); own sketches are re-keyed by instanceId.
//   - The v1 edits stay in draft.v1Backup for 30 days (plan 3.3: until the first v2 sync or 30 days, whichever is
//     later; there is no sync yet).
//   - D10 (a): undo stops at the conversion. Earlier steps are dropped and the owner is told once.
//   - Plan 8.3: the project records catalogRevisionCreated (converted or created as v2) and catalogRevisionSeen.
// The page prepares each room (its geometry and colourways); this module only changes the draft objects it is given.
import { convertV1ToV2 } from './room-convert.js';
import { normalizeRoomStateV2 } from './room-state-v2.js';
import { foldColourways } from './editor-v2.js';
import { reconcilePlacementSizes } from './placement-fit.js';

export const V1_BACKUP_MS = 30 * 24 * 60 * 60 * 1000;
export const HISTORY_CLEARED = '存檔已更新成新版格式，之前的復原步驟已清除。';
const copy = value => JSON.parse(JSON.stringify(value));

/**
 * @param {object} state the project's draft (history, future and the backup live here)
 * @param {{target:object, spaceId:string|null, room:object, edits:object, colourways?:{sofa:boolean, chair:boolean}}[]} rooms
 *   target: the object holding the room's edits (the draft or the space); room: roomLayout()'s input without edits;
 *   edits: the room's RoomState v1; colourways: only for a living room
 * @returns {{converted:number, losses:object[], historyCleared:boolean}}
 */
export function convertDraftRooms(state, rooms, catalog, { now = Date.now() } = {}) {
  const backup = [], losses = [];
  for (const { target, spaceId, room, edits, colourways } of rooms) {
    if (!edits || edits.v === 2) continue;
    const result = convertV1ToV2(room, edits, catalog);
    let v2 = result.state;
    if (colourways) v2 = foldColourways(v2, colourways, state.style, catalog);
    backup.push({ spaceId, edits: copy(edits), ...(colourways && { colourways: { ...colourways } }) });
    for (const loss of result.losses) losses.push({ spaceId, ...loss });
    target.edits = v2;
    // D9 (a): 「你改過的」 compares with the room as converted.
    target.editsBaseline = copy(v2);
    delete target.editsCreated;
    if (Object.keys(result.sketches).length) target.ownSketches = { ...target.ownSketches, ...result.sketches };
  }
  if (!backup.length) return { converted: 0, losses, historyCleared: false };
  const before = state.v1Backup;
  state.v1Backup = { at: before?.at ?? now, keepUntil: now + V1_BACKUP_MS, rooms: [...(before?.rooms ?? []), ...backup],
    ...(losses.length || before?.losses?.length ? { losses: [...(before?.losses ?? []), ...losses] } : {}) };
  // D10 (a): a step from before the conversion would put v1 edits back into a v2 room.
  const historyCleared = Boolean(state.history?.length || state.future?.length);
  state.history = [];
  state.future = [];
  state.catalogRevisionCreated ??= catalog.revision;
  return { converted: backup.length, losses, historyCleared };
}

/** Drop a backup whose time is over. True when the draft changed. */
export function expireV1Backup(state, now = Date.now()) {
  if (!state.v1Backup || !(now >= state.v1Backup.keepUntil)) return false;
  delete state.v1Backup;
  return true;
}

/** Plan 8.3: the revision a project's v2 rooms were last opened with (and created with, when not known). */
export function noteCatalogRevision(state, catalog, hasV2) {
  if (!hasV2 || catalog?.revision == null) return false;
  let changed = false;
  if (state.catalogRevisionCreated == null) { state.catalogRevisionCreated = catalog.revision; changed = true; }
  if (state.catalogRevisionSeen !== catalog.revision) { state.catalogRevisionSeen = catalog.revision; changed = true; }
  return changed;
}

/**
 * A v2 room in an imported draft file: the same check as a room the server receives (B-061-6a, context 'import'):
 * sizes back into the catalogue's range, room-mode sizes to their minimum. Throws when the state is not valid v2.
 * @returns {{state:object, sizeAdjusted:object[], ok:boolean}}
 */
export function checkImportedRoom(edits, room, catalog) {
  const state = normalizeRoomStateV2(edits);
  const checked = reconcilePlacementSizes(state, room, catalog, { context: 'import' });
  return { ok: checked.ok, state: checked.ok ? checked.state : state, sizeAdjusted: checked.ok ? checked.sizeAdjusted : [] };
}
