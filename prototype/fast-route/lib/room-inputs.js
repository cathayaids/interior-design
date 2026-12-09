// AD-114: room inputs shared by previews, editing, drawings and quotes.
// Each adapter reads the supplied draft. Legacy migration deliberately updates that draft/space in place,
// exactly as the original page did; callers own persistence and store notifications.
import { roomSize } from './layout.js';
import { roomGeometry } from './home-model.js';
import { generativeDimensionLimits } from './generative-home.js';
import { findFreeSpot, normalizeRoomState } from './edit-commands.js';
import { placementReadView } from './placements-layout.js';
import { placementTarget } from './placement-actions.js';
import { colourwaysOf, pickedColourwaysOf, resetBaseline, withColourway, withoutColourways } from './editor-v2.js';
import { STARTER_STYLES } from './style-advisor.js';

export const newSpaceId = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const spaceKey = space => space.id ??= newSpaceId();
/** The colourway the style itself gives the living room's sofa (style 1: fog) or chair (style 2: green). */
export const styleColourway = (key, state) => key === 'chair' ? state.style === 2 : state.style === 1;

export function createRoomInputs(draft) {
  const activeSpace = (state = draft) => state.spaces?.[state.activeSpace];
  // The living room whose furniture edits and sofa／chair colourways live on the draft: the first living room of the
  // project, fixed once chosen. Older projects kept one set of living-room edits for the whole project; it stays with
  // that room. Every other room, a second living room included, has its own.
  function draftRoomId(state = draft) {
    if (state.livingRoomId === undefined) {
      const first = state.spaces?.find(space => space?.name && space.kind === '客廳');
      if (first) state.livingRoomId = spaceKey(first);
    }
    return state.livingRoomId;
  }
  const onDraft = (space, state = draft) => !space || !state.spaces || spaceKey(space) === draftRoomId(state);
  // The sofa and chair colourways of a living room: on the draft for that first room, on the room for any other. A
  // colourway the homeowner picked stays through a style change (保留我的修改, or picking the current style, #76); the
  // others follow the style, as in a fresh room. Picks: state.pickedColourways for the first room, the keys of
  // space.colourways for any other; a v2 room's are the sofa's and chair's finishOptionId (D11 a).
  function colourways(space, state = draft) {
    // D11 (a): a v2 room keeps them as the sofa's and chair's finishOptionId (absent: the style's default).
    const target = editsTarget(space, state);
    if (target.edits?.v === 2) return v2Colourways(target, state.style);
    if (onDraft(space, state)) return {sofa:state.changedRooms.has(0), chair:state.chairChanged};
    return {sofa:styleColourway('sofa', state), chair:styleColourway('chair', state), ...space.colourways};
  }
  function pickedColourways(space, state = draft) {
    const target = editsTarget(space, state);
    if (target.edits?.v === 2) return pickedColourwaysOf(target.edits);
    return onDraft(space, state) ? [...(state.pickedColourways ?? [])] : Object.keys(space.colourways ?? {});
  }
  /** The object that holds a space's edits: the draft for its first living room, the space for every other. */
  const editsTarget = (space, state = draft) => onDraft(space, state) ? state : space;
  /**
   * A v2 room's colourways. While a trial product stands in for the sofa or chair, the fabric chosen for the room's own
   * piece is kept beside the state (`productColourways`, AD-102): v1 kept it on the draft, so 換回這件 brings the piece
   * back in it.
   */
  /** After a conversion: the fabrics of a sofa or chair that a trial product stands in for (folded nowhere else). */
  function keepProductColourways(target, colours) {
    const kept = Object.fromEntries(['sofa', 'chair'].filter(key => placementTarget(target.edits, key)?.quote).map(key => [key, Boolean(colours[key])]));
    if (Object.keys(kept).length) target.productColourways = {...target.productColourways, ...kept};
  }
  function v2Colourways(target, style) {
    const out = colourwaysOf(target.edits, style);
    for (const key of ['sofa', 'chair']) {
      if (target.productColourways?.[key] !== undefined && placementTarget(target.edits, key)?.quote) out[key] = target.productColourways[key];
    }
    return out;
  }
  /** A v2 room on the draft: keep the draft's v1 colourway fields (read by quotes and photos) in step with its placements. */
  function mirrorColourways(state = draft) {
    if (state.edits?.v !== 2 || !(state.changedRooms instanceof Set)) return;
    const {sofa, chair} = v2Colourways(state, state.style);
    if (sofa) state.changedRooms.add(0); else state.changedRooms.delete(0);
    state.chairChanged = chair;
  }
  /** `changed` true／false is the homeowner's pick; null puts the piece back on the style's colourway (a reset, #76). */
  function setColourway(space, key, changed, state = draft) {
    const target = editsTarget(space, state);
    if (target.edits?.v === 2) {
      const piece = key === 'chair' ? 'chair' : 'sofa';
      target.edits = changed == null ? withoutColourways(target.edits, [piece]) : withColourway(target.edits, piece, changed);
      if (onDraft(space, state)) mirrorColourways(state);
      return;
    }
    const value = changed ?? styleColourway(key, state);
    if (onDraft(space, state)) {
      if (key === 'chair') state.chairChanged = value;
      else if (value) state.changedRooms.add(0);
      else state.changedRooms.delete(0);
      const picked = (state.pickedColourways ?? []).filter(item => item !== key);
      state.pickedColourways = changed == null ? picked : [...picked, key];
    } else {
      const {[key]:_, ...others} = space.colourways ?? {};
      space.colourways = changed == null ? others : {...others, [key]:changed};
      if (!Object.keys(space.colourways).length) delete space.colourways;
    }
  }

  /** The saved edits of a space, migrating older drafts (positions on the space, removed Set and own pieces on the draft). */
  function roomEdits(space = activeSpace(), state = draft) {
    const mineOnDraft = onDraft(space, state);
    const target = mineOnDraft ? state : space;
    if (!target.edits) {
      const mine = (state.own ?? []).filter(piece => piece.space ? piece.space === space || (mineOnDraft && onDraft(piece.space, state)) : mineOnDraft);
      target.edits = normalizeRoomState(null, {
        positions:target.positions, removed:mineOnDraft ? [...(state.removed ?? [])] : [],
        own:mine.map(({w, d, h, sketch}) => ({w, d, h, sketch})),
      });
      if (mine.length) state.own = state.own.filter(piece => !mine.includes(piece));
    } else if (target.edits.v !== 2 && !Array.isArray(target.edits.removed)) {
      target.edits = normalizeRoomState(target.edits);
    }
    if (target.edits.v === 2) {
      // D9 (a): 「你改過的」 compares with the room as converted or created. A v2 room without one starts its baseline now.
      target.editsBaseline ??= JSON.parse(JSON.stringify(target.edits));
      if (mineOnDraft) mirrorColourways(state);
      // Own pieces' sketches are kept on the room by instance id (AD-089), out of the v2 state and its snapshots.
      const view = placementReadView(target.edits);
      if (target.ownSketches) for (const piece of view.own) if (target.ownSketches[piece.id]) piece.sketch = target.ownSketches[piece.id];
      return view;
    }
    return placementReadView(target.edits);
  }
  /** Give older own pieces (saved without a position) a free spot once the room size is known. */
  function placeLoose(room) {
    const edits = room.edits;
    for (const list of [edits.own, edits.added]) for (const piece of list) {
      if (piece.x != null && piece.z != null) continue;
      const spot = findFreeSpot({...room, edits:{...edits, own:edits.own.filter(p => p.x != null), added:edits.added.filter(p => p.x != null)}},
        (piece.sx ?? piece.w / 100), (piece.sz ?? piece.d / 100));
      Object.assign(piece, spot ?? {x:0, z:0});
    }
    return room;
  }

  function referenceRoom(condition) {
    const space = draft.spaces?.[draft.activeSpace];
    if (space) return focusedRoomGeometry(space);
    return placeLoose({...roomSize(condition, condition.ping), space:condition.space, windowType:condition.windowType,
      edits:condition.edits, openKitchen:condition.space === '廚房' && draft.appliedLayout, reference:true});
  }

  function focusedRoomGeometry(space, proposal = space.aiProposal) {
    const living = space.kind === '客廳';
    const home = draft.homeModel;
    // The manual preview uses the room's saved sizes. Only an uploaded plan still supplies its actual outline.
    const geometry = draft.manualLayout === 'ready' && home?.source?.kind !== 'plan' ? null : home;
    const modeled = geometry?.rooms.find(room => room.id === space.id && room.type !== '走道');
    const size = modeled ? roomGeometry(geometry, modeled.id, {space:space.kind}) : spaceSize(space);
    // C1 accepts millimetres and small rooms. A generic room preset may round or clamp those axes.
    if (draft.manualLayout === 'ready' && !modeled) {
      for (const axis of ['w', 'd', 'h']) {
        const value = Number(space[axis]);
        const [min, max] = generativeDimensionLimits(axis, space.kind);
        if (value >= min && value <= max) size[axis] = value;
      }
    }
    // #98: a generated room's own finishes choose its kitchen island and desk; other rooms keep their rules.
    const generated = space.generatedFinishes;
    return placeLoose({...size, space:space.kind, h:Number(space.h) || size.h,
      windowType:modeled ? size.windowType : space.window || undefined,
      deskByWindow:generated && space.kind === '書房' ? generated.desk === 'window' : space.deskByWindow,
      ...(generated && space.kind === '廚房' && typeof generated.kitchenIsland === 'boolean' ? {openKitchen:generated.kitchenIsland} : {}),
      ...(generated ? {designFurniture:generated} : {}),
      photoReference:space.source === 'photo',
      proposalDesk:living ? proposal?.desk ?? (generated?.desk && generated.desk !== 'none' ? generated.desk : undefined) : undefined, reference:true,
      // The catalogue products chosen in the editor are part of the edits (edits.curatedItems) and only there, so every
      // page, and every simulated edit that passes new edits, builds the room from the same list.
      edits:roomEdits(space)});
  }

  const editRoom = (space = activeSpace(), condition) => {
    const target = editsTarget(space);
    const room = {...(space ? focusedRoomGeometry(space) : referenceRoom(condition)), baseStyle:roomEdits(space).style?.name ?? STARTER_STYLES[draft.style] ?? '無印日式'};
    // v2: reset {scope:'positions'} returns free pieces to their creation poses, which only the page knows.
    if (target.edits?.v === 2) room.baselineState = resetBaseline(target.editsBaseline ?? target.edits, target.editsCreated);
    return room;
  };

  function spaceSize(space) {
    return {...roomSize({len:space.w || space.defaults[0], wid:space.d || space.defaults[1], height:space.h || 2.8}, 5),
      ...(space.roomRef ? {roomRef:space.roomRef} : {})};
  }

  return {draftRoomId, onDraft, colourways, pickedColourways, editsTarget, keepProductColourways, v2Colourways, mirrorColourways, setColourway, roomEdits, placeLoose, referenceRoom, focusedRoomGeometry, editRoom, spaceSize};
}
