// AD-087: atomic furniture actions used by the v2 command dispatcher.
// The public validator owns permissions/collision verdicts; these helpers never mutate their inputs.
import { normalizeRoomStateV2 } from './room-state-v2.js';
import { POINT_FOOTPRINT, placementCatalog, placementKeys, comparePlacementIds, transformPlacementGroup } from './placements-layout.js';

const clone = state => structuredClone(normalizeRoomStateV2(state));
const angle = a => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
const round = n => Math.round(n * 1000) / 1000;
/** Companions removed together with their main piece (v1 drew no bedside table without the bed). */
const WITH_LEADER = new Set(['nightA', 'nightB']);
/** Companions that stay when their main piece is removed, and the main piece they rejoin on its restore. */
const REJOIN = { lamp: 'sofa', sidetable: 'sofa' };

/** Accept instance identity, or an existing drawing key while the editor is being migrated. */
export function placementTarget(state, target, catalog = placementCatalog()) {
  const rows = [...state.placements, ...state.removedDefaults];
  const direct = rows.find(p => p.instanceId === target);
  if (direct) return direct;
  const keys = placementKeys(state, catalog);
  return rows.find(p => keys[p.instanceId] === target) ?? null;
}

/** Undo restores content, but allocation is a high-water mark across every snapshot. */
export function restorePlacementSnapshot(current, snapshot) {
  return normalizeRoomStateV2({ ...snapshot, nextInstance: Math.max(current.nextInstance, snapshot.nextInstance) });
}

/** Bounds of a placement's actual catalogue rectangle at its stored rotation. */
export function placementBounds(p, catalog = placementCatalog()) {
  const found = p.selection && catalog?.item(p.selection);
  const size = p.custom?.sizeMm ?? p.sizeMm ?? found?.sizeMm ?? found?.footprintMm;
  if (!p.custom && (!found || !size)) return null;
  if (!size) return null;
  const span = found?.kind === 'layout-piece' && POINT_FOOTPRINT[found.itemId.slice(6)];
  if (span) return {minX:p.position.x-span/2,maxX:p.position.x+span/2,minZ:p.position.z-span/2,maxZ:p.position.z+span/2};
  const c = Math.abs(Math.cos(p.rotationY)), s = Math.abs(Math.sin(p.rotationY));
  const hx = (c * size.w + s * size.d) / 2000, hz = (s * size.w + c * size.d) / 2000;
  return { minX:p.position.x-hx, maxX:p.position.x+hx, minZ:p.position.z-hz, maxZ:p.position.z+hz };
}

/** Pull an attached group inside the room without changing any frozen dimension.
 * AD-084 will use its outside-ratio policy before requesting this clamp; oversized groups are never accepted.
 */
export function clampPlacementGroup(state, instanceId, room, catalog = placementCatalog()) {
  const group = state.placements.filter(p => p.instanceId === instanceId || p.attachedTo === instanceId);
  if (!group.some(p => p.instanceId === instanceId)) return { ok:false, state, adjusted:[], code:'missing_placement' };
  const boxes = group.map(p => placementBounds(p,catalog));
  if (boxes.some(b => !b)) return { ok:false, state, adjusted:[], code:'catalogue_unresolved' };
  const minX=Math.min(...boxes.map(b=>b.minX)), maxX=Math.max(...boxes.map(b=>b.maxX));
  const minZ=Math.min(...boxes.map(b=>b.minZ)), maxZ=Math.max(...boxes.map(b=>b.maxZ));
  if (maxX-minX>room.w+1e-9 || maxZ-minZ>room.d+1e-9) return { ok:false, state, adjusted:[], code:'group_does_not_fit' };
  const dx=Math.max(-room.w/2-minX, Math.min(0,room.w/2-maxX));
  const dz=Math.max(-room.d/2-minZ, Math.min(0,room.d/2-maxZ));
  if (Math.abs(dx)+Math.abs(dz)<1e-9) return { ok:true, state, adjusted:[] };
  const ids=new Set(group.map(p=>p.instanceId)), adjusted=[];
  const placements=state.placements.map(p=>{
    if (!ids.has(p.instanceId)) return p;
    const position={x:p.position.x+dx,z:p.position.z+dz};
    adjusted.push({instanceId:p.instanceId,from:{...p.position},to:{...position}});
    return {...p,position};
  });
  return {ok:true,state:{...state,placements},adjusted};
}

/** Low-level furniture actions. Call the public validate() before applying user commands. */
export function applyPlacementAction(state, cmd, room, catalog = placementCatalog()) {
  let next=clone(state);
  const p=placementTarget(next,cmd.target,catalog);
  const placed=p && next.placements.some(row=>row.instanceId===p.instanceId);
  if (!p) throw new RangeError('Unknown placement');
  switch(cmd.op) {
    case 'move':
    case 'rotate': {
      if (!placed) throw new RangeError('Placement is removed');
      // An independent drag/turn detaches a companion. Its own dependants would be invalid by D4.
      if (p.attachedTo) delete p.attachedTo;
      next=transformPlacementGroup(next,p.instanceId,cmd.op==='move'
        ? {position:{x:round(cmd.x),z:round(cmd.z)}} : {rotationY:angle(cmd.ry)});
      const moved=next.placements.find(row=>row.instanceId===p.instanceId);
      moved.origin='user';
      const fit=clampPlacementGroup(next,p.instanceId,room,catalog);
      if (!fit.ok) throw new RangeError(fit.code);
      next=fit.state;
      break;
    }
    case 'remove': {
      if (!placed) throw new RangeError('Placement is removed');
      // As v1 (AD-088 parity): the bedside tables go with the bed; other companions (the sofa's lamp and side table)
      // stay where they are, detached, and rejoin their main piece when it is restored.
      const keys=placementKeys(next,catalog);
      const goes=row=>row.instanceId===p.instanceId || row.attachedTo===p.instanceId && WITH_LEADER.has(keys[row.instanceId]);
      for (const row of next.placements) if (row.attachedTo===p.instanceId && !goes(row)) delete row.attachedTo;
      const ids=new Set(next.placements.filter(goes).map(row=>row.instanceId));
      for (const row of next.placements.filter(row=>ids.has(row.instanceId))) {
        const found=row.selection && catalog?.item(row.selection);
        // Own/added pieces have no default to restore. System pieces retain their actual last placement.
        if (found?.kind==='layout-piece' || found?.kind==='furniture') {
          const {instanceId,selection,position,rotationY,sizeMm,attachedTo}=row;
          next.removedDefaults.push({instanceId,selection,position,rotationY,...(sizeMm && {sizeMm}),...(attachedTo && {attachedTo})});
        }
      }
      next.placements=next.placements.filter(row=>!ids.has(row.instanceId));
      break;
    }
    case 'restore': {
      if (placed) throw new RangeError('Placement is not removed');
      const rows=next.removedDefaults.filter(row=>row.instanceId===p.instanceId || row.attachedTo===p.instanceId);
      const restored=new Set(rows.map(row=>row.instanceId));
      for (const row of rows) {
        if (row.attachedTo && !restored.has(row.attachedTo) && !next.placements.some(main=>main.instanceId===row.attachedTo)) delete row.attachedTo;
        next.placements.push({...row,origin:'user'});
      }
      next.removedDefaults=next.removedDefaults.filter(row=>!restored.has(row.instanceId));
      // Companions left standing at the removal follow the main piece again, unless moved on their own since.
      const keys=placementKeys(next,catalog), main=keys[p.instanceId];
      for (const row of next.placements) {
        if (!row.attachedTo && row.origin!=='user' && REJOIN[keys[row.instanceId]]===main && main) row.attachedTo=p.instanceId;
      }
      next.placements.sort(comparePlacementIds);
      // A restore is at its saved position, not at a newly generated or silently clamped one.
      break;
    }
    case 'lock':
    case 'hide': {
      if (!placed) throw new RangeError('Placement is removed');
      const field=cmd.op==='lock'?'locked':'hidden';
      if (cmd[field]===false) delete p[field]; else p[field]=true;
      break;
    }
    default: throw new RangeError('Not an atomic furniture action');
  }
  return normalizeRoomStateV2(next);
}
