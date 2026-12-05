// AD-084: catalogue writes share the established v2 command entry points.
import {normalizeRoomStateV2} from './room-state-v2.js';
import {placementCatalog} from './placements-layout.js';
import {placementTarget} from './placement-actions.js';
import {fitPlacements} from './placement-fit.js';
import {roomLayout,roomRuleMinimum} from './layout.js';

export const CATALOG_OPS=['addCatalogFurniture','replaceCatalogFurniture','setFurnitureFinish'];
const reject=code=>{const error=new RangeError(code);error.code=code;throw error;};

export function applyCatalogCommand(state,cmd,room,h) {
  const catalog=room?.catalog ?? placementCatalog();
  if (!catalog) reject('catalogue_unavailable');
  let next=structuredClone(normalizeRoomStateV2(state));
  const p=placementTarget(next,cmd.target,catalog);
  if (cmd.op!=='addCatalogFurniture' && (!p || !next.placements.includes(p))) reject('missing_placement');
  if (p && next.placements.some(q=>(q.instanceId===p.instanceId || q.attachedTo===p.instanceId || q.instanceId===p.attachedTo)&&q.locked)) reject('placement_locked');
  if (p?.selection && !catalog.item(p.selection)) reject('catalogue_unresolved');
  if (cmd.op==='setFurnitureFinish') {
    if (!p.selection) reject('catalogue_command_requires_selection');
    const old=catalog.item(p.selection),id=cmd.finishOptionId;
    if (typeof id!=='string' || !old.finishes.length) reject('unsupported_finish');
    const found=catalog.item({...p.selection,finishOptionId:id});
    if (!found?.finish || found.unresolved.length) reject('unknown_finish');
    p.selection.finishOptionId=found.finish.id;
    next.catalogRevision=catalog.revision;
    return {state:normalizeRoomStateV2(next),adjusted:[],sizeAdjusted:[],unresolved:[]};
  }
  const selection=cmd.selection;
  if (!selection || typeof selection!=='object') reject('invalid_selection');
  const found=catalog.item(selection);
  if (!found || found.unresolved.length) reject('catalogue_unresolved');
  if (found.status!=='active') reject('item_discontinued');
  const canonical={itemId:found.itemId,variantIndex:found.variantIndex,...(found.finish&&{finishOptionId:found.finish.id})};
  const size=cmd.sizeMm ?? (found.sizeMode==='room' ? p?.sizeMm ?? roomRuleMinimum(found.roomRule?.rule) : found.footprintMm);
  let row;
  if (cmd.op==='addCatalogFurniture') {
    const rotationY=cmd.rotationY ?? 0;
    if (!Number.isFinite(rotationY)) reject('invalid_rotation');
    const dims=found.sizeMm ?? size;
    if (!dims || !Number.isFinite(dims.w) || !Number.isFinite(dims.d)) reject('missing_frozen_size');
    let position=cmd.position;
    if (!position) {
      const c=Math.abs(Math.cos(rotationY)),s=Math.abs(Math.sin(rotationY));
      position=h.findFreeSpot({...room,edits:state},(c*dims.w+s*dims.d)/1000,(s*dims.w+c*dims.d)/1000);
    }
    if (!position) reject('no_free_spot');
    row={instanceId:`p${next.nextInstance++}`,selection:canonical,position,rotationY,origin:'user'};
    next.placements.push(row);
  } else {
    row=p;row.selection=canonical;row.origin='user';delete row.custom;delete row.sizeMm;delete row.quote;
    // AD-102: a trial product faces the way the illustrative piece's drawing does, which is not always the piece's own
    // turn (the chair and the coffee table: replacementAngle). The page gives that angle; without it the pose is kept.
    if (cmd.rotationY!==undefined) {
      if (!Number.isFinite(cmd.rotationY)) reject('invalid_rotation');
      row.rotationY=cmd.rotationY;
    }
  }
  if (size && (cmd.sizeMm || ['room','range'].includes(found.sizeMode))) row.sizeMm=structuredClone(size);
  if (cmd.quote) row.quote=structuredClone(cmd.quote);
  // Reconcile only the new selection. Existing frozen geometry is not an import side effect.
  const one={...next,placements:[{...row,attachedTo:undefined}],removedDefaults:[]};
  delete one.placements[0].attachedTo;
  const sizing=fitPlacements({key:room.key,...room,state:one},{catalog,clampAll:false,context:'import'});
  if (!sizing.ok) reject(sizing.code);
  const sized=sizing.state.placements[0];
  row.selection=sized.selection;
  if (sized.sizeMm) row.sizeMm=sized.sizeMm;else delete row.sizeMm;
  // The group fit starts from the authoritative original pose, including companions.
  const rootId=row.attachedTo ?? row.instanceId;
  const subset={...next,placements:next.placements.filter(q=>q.instanceId===rootId || q.attachedTo===rootId),removedDefaults:[]};
  const fit=fitPlacements({...room,state:subset},{catalog,context:'room-resize'});
  if (!fit.ok || fit.unresolved.some(u=>u.field==='item' || u.field==='size')) reject(fit.code ?? 'catalogue_unresolved');
  const fitted=new Map(fit.state.placements.map(q=>[q.instanceId,q]));
  next.placements=next.placements.map(q=>fitted.get(q.instanceId) ?? q);
  next.catalogRevision=catalog.revision;
  next=normalizeRoomStateV2(next);
  const geometry=roomLayout({...room,edits:next,catalog});
  if (geometry.unresolved?.some(u=>u.reason==='duplicate-slot' || u.field==='duplicate-slot')) reject('duplicate_slot');
  return {state:next,adjusted:fit.adjusted,sizeAdjusted:sizing.sizeAdjusted,unresolved:fit.unresolved};
}

export function validateCatalogCommand(room,cmd,h) {
  try {
    const result=applyCatalogCommand(room.edits,cmd,room,h);
    let verdict={ok:true,reason:'',warnings:[]};
    if (cmd.op!=='setFurnitureFinish') {
      const before=roomLayout(room),after=roomLayout({...room,edits:result.state});
      const target=cmd.op==='addCatalogFurniture' ? result.state.placements.at(-1) : placementTarget(result.state,cmd.target,room.catalog ?? placementCatalog());
      const key=after.instanceKeys[target.instanceId];
      verdict=h.geometryVerdict(room,{op:cmd.op==='addCatalogFurniture'?'add':'swap',target:key},before,after,key,h.findPiece(before.layout,key));
    }
    return {...verdict,adjusted:result.adjusted,sizeAdjusted:result.sizeAdjusted,unresolved:result.unresolved};
  } catch(error) {
    return {ok:false,reason:error.code==='item_discontinued'?'這個品項已下架，不能新增或換用。':error.code==='placement_locked'?'這件家具已鎖定：先解除鎖定才能改。':error.code?.includes('catalogue')?'型錄需要更新。':'無法套用：請確認款式、材質與房間可容納的尺寸。',code:error.code ?? 'invalid_catalogue_command',warnings:[]};
  }
}
