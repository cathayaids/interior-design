// AD-113 (AD-047 §2, §6 step 3): one editing step, the same on the page (oak.js runCommand) and on the server
// (server/room-edits.js). Pure: the caller passes the room, its edits and what only it knows (whether a piece is the
// living room's photo-backed sofa or chair, the locked pieces, the style), and writes the result where it keeps it.
//   The commands themselves are edit-commands.js (v1) and edit-commands-v2.js (v2, AD-087), reached through validate and
//   apply; nothing here re-implements them. What this adds are the rules around a command that were only in runCommand:
//     1. a move the validator slid against a wall keeps the slid position (verdict.clamped);
//     2. a swap or a new material on a removed piece puts it back;
//     3. the living room's sofa and chair: only their own two fabrics; their colourway is the draft's (v1) or the
//        placement's finish (v2, D11 a), and on v2 a trial product on them goes back to the illustrative piece;
//     4. reset (not positions) gives the sofa and chair the style's colourway unless they are locked;
//     5. v2: the sketch of a new own piece is kept beside the state, under the new instance id (never reused).
//   Plus the history list (60 steps), snapshots and the conversion of a new room on its first change (AD-102).
import { apply, describe, nameOf, validate } from './edit-commands.js';
import { piecesFor } from './edit-furniture-catalog.js';
import { normAngle } from './layout.js';
import { pieceRotation } from './furniture-catalog.js';
import { comparePlacementIds } from './placements-layout.js';
import { placementTarget, restorePlacementSnapshot } from './placement-actions.js';
import { foldColourways, newPlacementPoses, withColourway } from './editor-v2.js';
import { convertV1ToV2 } from './room-convert.js';

/** Steps kept for undo. */
export const HISTORY_LIMIT = 60;
const cloneEdits = edits => JSON.parse(JSON.stringify(edits));
const colourwayKey = key => key === 'chair' ? 'chair' : 'sofa';

/**
 * In a v2 room a library piece is a catalogue item, added with the catalogue command (AD-084): the same piece, spot,
 * turn and tint as v1's `add` (AD-102). Other commands go as they are.
 */
export function toV2Command(cmd, edits, catalog) {
  if (cmd.op !== 'add' || edits?.v !== 2 || !catalog) return cmd;
  const found = catalog.item({itemId:cmd.item, variantIndex:0});
  if (found?.kind !== 'furniture') return cmd;
  return {op:'addCatalogFurniture', selection:{itemId:found.itemId, variantIndex:0, ...(cmd.tint && {finishOptionId:'color/' + cmd.tint.toLowerCase()})},
    ...(Number.isFinite(cmd.x) && Number.isFinite(cmd.z) && {position:{x:cmd.x, z:cmd.z}}), rotationY:normAngle(cmd.ry ?? 0)};
}

/**
 * Whether the command may run, and the command that runs (rule 1). `legacy`: the target is the living room's sofa or
 * chair with photo-backed colourways (rule 3: a material outside its own two fabrics is refused, not dropped silently).
 * @returns {{ok:false, reason:string} | {ok:true, final:object, warnings:string[], clamped:object|null}}
 */
export function checkEdit(room, cmd, {legacy = false} = {}) {
  const verdict = validate(room, cmd);
  if (!verdict.ok) return {ok:false, reason:verdict.reason, warnings:verdict.warnings ?? []};
  if (cmd.op === 'material' && legacy) {
    const fabrics = piecesFor('客廳')[cmd.target].materials;
    if (!fabrics.some(option => option.id === cmd.material)) return {ok:false, reason:nameOf(cmd.target, room.space) + '可以換的布料只有' + fabrics.map(option => option.name).join('、') + '。', warnings:[]};
  }
  const final = cmd.op === 'move' && verdict.clamped ? {...cmd, ...verdict.clamped} : cmd;
  return {ok:true, final, warnings:verdict.warnings ?? [], clamped:verdict.clamped ?? null};
}

/** The step's name in 「你改過的」 and the history: a move is 「…已移動」, others as edit-commands describes them. */
export const editLabel = (asked, cmd, room) => cmd.op === 'move' ? nameOf(cmd.target, room.space) + '已移動' : describe(asked, room);

/**
 * Apply one checked command to a room's edits (rules 2–5). Nothing is written: the result says what to write.
 * @param {object} p
 * @param {object} p.room        the room as validate saw it ({…geometry, space, baselineState?})
 * @param {object} p.edits       the room's edits (v1 RoomState or v2)
 * @param {object} p.cmd         the command asked for (after toV2Command)
 * @param {object} p.final       checkEdit's final command
 * @param {boolean} [p.legacy]   the target is the living room's photo-backed sofa or chair
 * @param {boolean} [p.living]   the room is a living room (rule 4)
 * @param {string[]} [p.locked]  locked pieces (rule 4)
 * @param {number} [p.style]     the project's style index (rule 4: style 1 = fog sofa, style 2 = green chair)
 * @param {object} [p.baseline]  v2: the room's editsBaseline (a product goes back to the piece at its created size)
 * @returns {{kind:'colourway', key:'sofa'|'chair', changed:boolean, patch:object}            v1 sofa/chair: set the colourway, patch the edits in place
 *         | {kind:'edits', edits:object, colourways?:{sofa?:null, chair?:null}, sketch?:{id:string, sketch:object}}}   (null: the style's colourway)
 */
export function applyEditStep({room, edits, cmd, final, legacy = false, living = false, locked = [], style = 0, baseline = null}) {
  if (legacy && (cmd.op === 'swap' || cmd.op === 'material')) {
    const options = piecesFor('客廳')[cmd.target].materials;
    const changed = cmd.op === 'swap' ? Boolean(cmd.variant) : options.findIndex(option => option.id === cmd.material) === 1;
    if (edits.v === 2) {
      // D11 (a): the colourway is the placement's finish. A removed piece comes back; a trial product on it goes back
      // to the illustrative piece (with its baseline size), as v1 dropped the curatedItems row.
      let next = edits;
      const p = placementTarget(next, cmd.target);
      if (p && next.removedDefaults.some(row => row.instanceId === p.instanceId)) next = apply(next, {op:'restore', target:p.instanceId}, room);
      const now = placementTarget(next, p?.instanceId ?? cmd.target);
      if (cmd.op === 'swap' && now && now.selection?.itemId !== 'piece:' + cmd.target) {
        const was = baseline && placementTarget(baseline, now.instanceId);
        next = structuredClone(next);
        const row = next.placements.find(item => item.instanceId === now.instanceId);
        row.selection = {itemId:'piece:' + cmd.target, variantIndex:0};
        // Facing the way the product did (AD-102): the inverse of the angle the product took over.
        if (now.quote) row.rotationY = pieceRotation(cmd.target, row.rotationY);
        delete row.quote;
        if (was?.selection?.itemId === 'piece:' + cmd.target && was.sizeMm) row.sizeMm = {...was.sizeMm}; else delete row.sizeMm;
      }
      return {kind:'edits', edits:withColourway(next, cmd.target, changed)};
    }
    // v1: the colourway (and its price) lives on the draft. The piece comes back; picking an illustrative colourway
    // replaces the catalogue product on it.
    const patch = {removed:edits.removed.filter(key => key !== cmd.target)};
    if (cmd.op === 'swap') patch.curatedItems = (edits.curatedItems ?? []).filter(row => row.slotId !== cmd.target);
    return {kind:'colourway', key:colourwayKey(cmd.target), changed, patch};
  }
  let colourways;
  if (cmd.op === 'reset' && cmd.scope !== 'positions' && living) {
    // Locked pieces keep what they show.
    colourways = {};
    // null: back on the style's colourway, no longer a pick (#76).
    if (!locked.includes('sofa')) colourways.sofa = null;
    if (!locked.includes('chair')) colourways.chair = null;
  }
  let next = apply(edits, final, room);
  if (next.v !== 2 && (cmd.op === 'swap' || cmd.op === 'material') && next.removed.includes(cmd.target)) next = apply(next, {op:'restore', target:cmd.target});
  let sketch;
  if (next.v === 2 && cmd.op === 'own' && cmd.sketch) {
    const id = Object.keys(newPlacementPoses(edits, next))[0];
    if (id) sketch = {id, sketch:cmd.sketch};
  }
  return {kind:'edits', edits:next, ...(colourways && {colourways}), ...(sketch && {sketch})};
}

/* ---------- history ---------- */
/** A room's state for undo: its edits (copied) and the living room's colourways and price tier at that moment. */
export const snapshotOf = (edits, {sofa, chair} = {}, tier, picked) => ({edits:cloneEdits(edits), sofa, chair, ...(picked && {picked}), tier});

/** The edits a snapshot puts back. v2: content goes back, the instance counter never does (ids are not reused). */
export function restoredEdits(current, snap) {
  if (snap.edits?.v === 2) return current?.v === 2 ? restorePlacementSnapshot(current, snap.edits) : cloneEdits(snap.edits);
  return cloneEdits(snap.edits);
}

/** The history with one more step (the last HISTORY_LIMIT kept); a new step clears what could be redone. */
export const recordStep = (history = [], entry) => ({history:[...history, entry].slice(-HISTORY_LIMIT), future:[]});

/**
 * Undo (or redo) one step: the entry and the lists after it. null when there is nothing to undo or redo.
 * @returns {{entry:object, history:object[], future:object[]} | null}
 */
export function undoStep(history = [], future = [], redo = false) {
  const from = redo ? future : history;
  const entry = from?.at(-1);
  if (!entry) return null;
  return redo ? {entry, history:[...history, entry], future:future.slice(0, -1)}
    : {entry, history:history.slice(0, -1), future:[...(future ?? []), entry]};
}

/* ---------- a new room's first change (AD-102) ---------- */
/**
 * Convert a v1 room to v2 on its first change: the step's `before` becomes the baseline (D9 a), so the change is the
 * room's only row in 「你改過的」, and undo puts the untouched v1 room back. Who may convert (the homeowner's own home,
 * the switch) is the page's to decide.
 * @param {object} p
 * @param {object} p.room            the room's geometry and space (no edits)
 * @param {object} p.edits           the edits after the change (v1)
 * @param {object} p.beforeEdits     the edits before it (v1)
 * @param {object} p.colours         colourways after ({sofa, chair})
 * @param {object} p.beforeColours   colourways before
 * @param {number} p.style
 * @param {object} p.catalog         the placement catalogue
 * @returns {{ok:true, edits:object, baseline:object, sketches:object, losses:string[]} | {ok:false, reason:string, detail?:any}}
 */
export function convertFirstEdit({room, edits, beforeEdits, colours, beforeColours, style, catalog}) {
  const living = room.space === '客廳';
  const convert = (stateV1, c) => {
    const result = convertV1ToV2(room, stateV1, catalog);
    return {...result, state:living ? foldColourways(result.state, c, style, catalog) : result.state};
  };
  let after, base;
  try {
    after = convert(edits, colours);
    base = convert(beforeEdits, beforeColours);
  } catch (error) { return {ok:false, reason:'error', detail:error}; }
  if (after.losses.length > base.losses.length) return {ok:false, reason:'losses', detail:after.losses};
  // Both conversions number pieces in the layout's order; the baseline takes the edited room's ids by v1 key.
  const ids = new Map(Object.entries(base.keyMap).map(([key, id]) => [id, after.keyMap[key]]));
  if ([...ids.values()].some(id => !id) || new Set(ids.values()).size !== ids.size) return {ok:false, reason:'pieces differ'};
  const rekey = row => ({...row, instanceId:ids.get(row.instanceId), ...(row.attachedTo && {attachedTo:ids.get(row.attachedTo)})});
  const baseline = {...base.state, nextInstance:after.state.nextInstance,
    placements:base.state.placements.map(rekey).sort(comparePlacementIds), removedDefaults:base.state.removedDefaults.map(rekey).sort(comparePlacementIds)};
  return {ok:true, edits:after.state, baseline, sketches:after.sketches, losses:after.losses};
}
