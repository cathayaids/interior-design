// AD-084: browser/server shared catalogue reconciliation and outside-room policy.
import { normalizeRoomStateV2 } from './room-state-v2.js';
import { roomRuleMinimum } from './layout.js';
import { placementCatalog, POINT_FOOTPRINT } from './placements-layout.js';
import { clampPlacementGroup, applyPlacementAction } from './placement-actions.js';
import { pieceInfo, piecesFor } from './edit-furniture-catalog.js';
import { outsideRatio } from './furniture-fit-geometry.js';

const fail = (code, result, original) => ({...result,ok:false,code,state:original});
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);

/** Reconcile imported dimensions before strict catalogue validation. Room resize preserves frozen room sizes. */
export function reconcilePlacementSizes(raw, room, catalog = room.catalog ?? placementCatalog(), {context='import'} = {}) {
  let state=normalizeRoomStateV2(raw);
  const sizeAdjusted=[],unresolved=[],errors=[];
  if (!catalog) return {ok:false,state:raw,sizeAdjusted,unresolved,errors:[{code:'catalogue_unavailable'}]};
  const rows=(list,removed=false)=>list.map(p=>{
    if (p.custom) return p;
    const found=catalog.item(p.selection);
    if (!found) {unresolved.push({instanceId:p.instanceId,field:'item',selection:p.selection});return p;}
    for (const field of found.unresolved) unresolved.push({instanceId:p.instanceId,field,selection:p.selection});
    const from=p.sizeMm, next={...p,selection:{...p.selection,itemId:found.itemId}};
    if (found.finish) next.selection.finishOptionId=found.finish.id;
    let to=from && {...from};
    if (found.sizeMode==='fixed' || found.sizeMode==='variants') to=undefined;
    else if (found.sizeMode==='range') {
      to ??= {...found.footprintMm};
      for (const axis of ['w','d','h']) {
        if (to[axis]===undefined) continue;
        const r=found.resize?.[axis];
        if (!r) {delete to[axis];continue;}
        const bounded=Math.min(r.maxMm,Math.max(r.minMm,to[axis]));
        to[axis]=!removed && p.origin==='user' ? r.minMm+Math.floor((bounded-r.minMm)/r.stepMm)*r.stepMm : bounded;
      }
    } else if (found.sizeMode==='room' && context!=='room-resize') {
      const min={...roomRuleMinimum(found.roomRule?.rule),...found.footprintMm};
      to ??= {...min};
      to.w=Math.max(min.w,to.w);to.d=Math.max(min.d,to.d);
      // Solve the two rotated-rectangle inequalities, never shrinking below the procedural minimum.
      const c=Math.abs(Math.cos(p.rotationY)),s=Math.abs(Math.sin(p.rotationY));
      const fits=q=>c*q.w+s*q.d<=room.w*1000+1e-6 && s*q.w+c*q.d<=room.d*1000+1e-6;
      if (!fits(min)) errors.push({instanceId:p.instanceId,code:'room_minimum_does_not_fit'});
      else if (!fits(to)) {
        const dw=to.w-min.w,dd=to.d-min.d;
        let t=1;
        for (const [a,b,span] of [[c,s,room.w],[s,c,room.d]]) {
          const extra=a*dw+b*dd;
          if (extra>0) t=Math.min(t,(span*1000-a*min.w-b*min.d)/extra);
        }
        to.w=Math.floor(min.w+dw*Math.max(0,t));to.d=Math.floor(min.d+dd*Math.max(0,t));
      }
    } else if (!to) errors.push({instanceId:p.instanceId,code:'missing_frozen_size'});
    if (!same(from,to)) sizeAdjusted.push({room:room.key,instanceId:p.instanceId,from:from ?? null,to:to ?? found.sizeMm ?? found.footprintMm ?? null});
    if (to) next.sizeMm=to;else delete next.sizeMm;
    const size=next.sizeMm ?? found.sizeMm ?? found.footprintMm;
    if (!size?.w || !size?.d) unresolved.push({instanceId:p.instanceId,field:'size',selection:p.selection});
    return next;
  });
  state={...state,catalogRevision:catalog.revision,placements:rows(state.placements),removedDefaults:rows(state.removedDefaults,true)};
  state=normalizeRoomStateV2(state);
  return {ok:errors.length===0,state:errors.length?raw:state,sizeAdjusted,unresolved,errors};
}

/** Actual catalogue-frame rotated rectangle, adapted to the shared v1 polygon-area routine. */
export function placementOutsideRatio(p,room,catalog=room.catalog ?? placementCatalog()) {
  const found=p.selection && catalog?.item(p.selection);
  const size=p.custom?.sizeMm ?? p.sizeMm ?? found?.sizeMm ?? found?.footprintMm;
  if (!size || !p.custom && !found) return null;
  const point=found?.kind==='layout-piece' ? POINT_FOOTPRINT[found.itemId.slice(6)] : undefined;
  const w=point ?? size.w/1000,d=point ?? size.d/1000;
  const turn=point?0:p.rotationY,odd=Math.abs(Math.round(turn/(Math.PI/2)))%2;
  return outsideRatio({sx:odd?d:w,sz:odd?w:d,turn},p.position.x,p.position.z,room.w,room.d);
}

/** Fit explicit placements. All reports use instance IDs; a rejected operation returns its original state. */
export function fitPlacements(input, {remove=new Set(),clampAll=false,context='import',catalog=input.catalog ?? placementCatalog()} = {}) {
  const room={...input,...input.geometry,catalog};
  const original=input.state ?? input.edits;
  if (![room.w,room.d].every(v=>Number.isFinite(v)&&v>0)) throw new RangeError('Invalid room dimensions');
  const reconciled=reconcilePlacementSizes(original,room,catalog,{context});
  let state=reconciled.state;
  const result={ok:true,state,adjusted:[],sizeAdjusted:reconciled.sizeAdjusted,removed:[],outside:[],unknownRemovals:[],unresolved:reconciled.unresolved,errors:reconciled.errors};
  if (!reconciled.ok) return fail('invalid_placement_size',result,original);
  const removable=p=>{
    if(p.custom)return true;
    const found=catalog.item(p.selection);
    if(!found || found.fixed)return false;
    if(found.kind!=='layout-piece')return true;
    const key=found.itemId.slice(6),info=piecesFor(room.space)[key] ?? pieceInfo(key);
    return info?.removable===true;
  };
  // Removing an attached child removes just that child; selecting the root removes its dependants as in AD-087.
  for (const id of remove) {
    const p=state.placements.find(p=>p.instanceId===id);
    if (!p || !removable(p) || !(placementOutsideRatio(p,room,catalog)>.5+1e-9)) continue;
    const group=state.placements.filter(q=>q.instanceId===id || q.attachedTo===id);
    if (!group.every(removable)) continue;
    state=applyPlacementAction(state,{op:'remove',target:id},room,catalog);
    result.removed.push(...group.map(p=>p.instanceId));
  }
  const roots=state.placements.filter(p=>!p.attachedTo);
  for (const root of roots) {
    const group=state.placements.filter(p=>p.instanceId===root.instanceId || p.attachedTo===root.instanceId);
    const ratios=group.map(p=>placementOutsideRatio(p,room,catalog));
    if (ratios.some(r=>r===null)) continue; // preserve the entire unresolved group without inventing geometry
    const offending=group.filter((p,i)=>ratios[i]>.5+1e-9);
    if (ratios.every(r=>r<=1e-9)) continue;
    const fit=clampPlacementGroup(state,root.instanceId,room,catalog);
    if (!fit.ok || offending.length && !clampAll) {
      for (let i=0;i<group.length;i++) if (ratios[i]>1e-9) result.outside.push({room:room.key,id:group[i].instanceId,instanceId:group[i].instanceId,label:group[i].custom?.label ?? catalog.item(group[i].selection)?.name,outsideRatio:Math.round(ratios[i]*1000)/1000,removable:removable(group[i]),...(!fit.ok && {code:fit.code})});
      continue;
    }
    state=fit.state;
    result.adjusted.push(...fit.adjusted.map(p=>({room:room.key,id:p.instanceId,...p})));
  }
  result.unknownRemovals=[...remove].filter(id=>!result.removed.includes(id));
  if (result.outside.length || result.unknownRemovals.length) return fail('furniture_outside',result,original);
  return {...result,state:normalizeRoomStateV2(state)};
}
