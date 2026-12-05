import { CATALOG_OPS, applyCatalogCommand, validateCatalogCommand } from './catalog-commands.js';
// AD-087: v2 branch of the existing apply/validate/describe contract.
// Dependency injection keeps the legacy geometry, catalogue UI and verdict strings in one place.
import { normAngle, roomLayout, roomRuleMinimum } from './layout.js';
import { normalizeRoomStateV2 } from './room-state-v2.js';
import { convertV1ToV2 } from './room-convert.js';
import { placementCatalog, placementKeys, placementEdits, comparePlacementIds } from './placements-layout.js';
import { applyPlacementAction, placementTarget, clampPlacementGroup } from './placement-actions.js';
import { furnitureCategories, pieceRotation } from './furniture-catalog.js';

const surface = key => /^(wall|floor|ceiling|cabinet|curtain)(:[a-z0-9_-]{1,16})?$/.test(key ?? '');
const catalogOf = room => room?.catalog ?? placementCatalog();
const copy = state => structuredClone(normalizeRoomStateV2(state));
const mm = value => Math.round(value*1000);
const no = (reason, code) => ({ok:false,reason,warnings:[],...(code && {code})});
const ok = warnings => ({ok:true,reason:'',warnings:warnings ?? []});

function context(state, cmd, room, h) {
  const catalog=catalogOf(room), geometry=Number.isFinite(room?.w) && Number.isFinite(room?.d)
    ? roomLayout({...room,edits:state,catalog}) : {layout:{},instanceKeys:placementKeys(state,catalog)};
  const p=placementTarget(state,cmd?.target,catalog), key=p ? geometry.instanceKeys[p.instanceId] : cmd?.target;
  const found=p?.selection && catalog?.item(p.selection);
  const piece=h.findPiece(geometry.layout,key), space=room?.space ?? '客廳';
  const info=h.piecesFor(space)[key?.split(':')[0]] ?? h.pieceInfo(key);
  return {catalog,geometry,p,key,found,piece,info,space,label:info?.label ?? found?.name ?? h.nameOf(key,space)};
}

function finish(state, target, id, catalog) {
  const p=placementTarget(state,target,catalog);
  if (p?.custom) {
    if (!/^color\/#[0-9a-f]{6}$/i.test(id)) throw new RangeError('Own furniture needs a custom colour');
    p.custom.color=id.toLowerCase(); return;
  }
  if (p) {
    if (id==='style' || !id) { delete p.selection.finishOptionId; return; }
    const found=catalog.item({...p.selection,finishOptionId:id});
    if (!found?.finish || found.unresolved.length) throw new RangeError('Unknown finish');
    p.selection.finishOptionId=found.finish.id; return;
  }
  for (const key of target==='wall:all' ? ['wall:north','wall:west','wall:east','wall:south'] : [target]) {
    if (id==='style' || !id) delete state.surfaceFinishes[key];
    else {
      const row=catalog.finish(`materials.${key.split(':')[0]}`,id);
      if (!row) throw new RangeError('Unknown finish');
      state.surfaceFinishes[key]=row.id;
    }
  }
  if (target==='wall:all') delete state.surfaceFinishes.wall;
}

/** Nearest legal interactive size, anchored at min (import/reconciliation flooring is AD-084). */
export function snapPlacementSize(found,w,d) {
  if (found?.sizeMode!=='range' || !found.resize) return null;
  const out={};
  for (const [axis,value] of [['w',w],['d',d]]) {
    const range=found.resize[axis];
    if (!range || !Number.isFinite(value)) return null;
    out[axis]=Math.min(range.maxMm,Math.max(range.minMm,range.minMm+Math.round((mm(value)-range.minMm)/range.stepMm)*range.stepMm));
  }
  return out;
}

function nearestBedVariant(selection,w,d,catalog) {
  const width=mm(Math.min(w,d)),variants=[];
  // Explicit widths use explicit variants. Variant zero means the room-generated v1 default.
  for (let i=1,v;(v=catalog.item({...selection,variantIndex:i}));i++) if (v.sizeMm) variants.push(v);
  return variants.sort((a,b)=>Math.abs(a.sizeMm.w-width)-Math.abs(b.sizeMm.w-width) || a.sizeMm.w-b.sizeMm.w)[0];
}

function defaultState(state,room,catalog,h,scope) {
  const baseline=convertV1ToV2(room,h.empty(),catalog).state;
  const currentKeys=placementKeys(state,catalog), baseKeys=placementKeys(baseline,catalog);
  const currentByKey=new Map([...state.placements,...state.removedDefaults].map(p=>[currentKeys[p.instanceId],p]));
  let counter=state.nextInstance;
  const ids=new Map(baseline.placements.map(p=>[p.instanceId,currentByKey.get(baseKeys[p.instanceId])?.instanceId ?? `p${counter++}`]));
  const locked=new Set(state.placements.filter(p=>p.locked).map(p=>p.instanceId));
  for (const p of state.placements) if (locked.has(p.attachedTo)) locked.add(p.instanceId);
  if (scope==='positions') {
    const byKey=new Map(baseline.placements.map(p=>[baseKeys[p.instanceId],p]));
    // Free pieces have no procedural default. The editor owns their creation snapshots (AD-088/089).
    const freeBaseline=new Map((room.baselineState?.placements ?? []).map(p=>[p.instanceId,p]));
    return normalizeRoomStateV2({...state,nextInstance:counter,placements:state.placements.map(p=>{
      const b=byKey.get(currentKeys[p.instanceId]) ?? freeBaseline.get(p.instanceId);
      if (!b || locked.has(p.instanceId)) return p;
      return {...p,position:{...b.position},rotationY:b.rotationY};
    })});
  }
  const placements=baseline.placements.map(p=>{
    const {attachedTo,...fields}=p;
    return {...fields,instanceId:ids.get(p.instanceId),...(attachedTo && {attachedTo:ids.get(attachedTo)})};
  }).filter(p=>!locked.has(p.instanceId));
  placements.push(...state.placements.filter(p=>locked.has(p.instanceId)));
  const keep={};
  for (const [key,flags] of Object.entries(state.surfaceFlags ?? {})) if (flags.locked && state.surfaceFinishes[key]) keep[key]=state.surfaceFinishes[key];
  return normalizeRoomStateV2({...baseline,nextInstance:Math.max(counter,state.nextInstance),placements:placements.sort(comparePlacementIds),
    surfaceFinishes:keep,...(state.surfaceFlags && {surfaceFlags:Object.fromEntries(Object.entries(state.surfaceFlags).filter(([,flags])=>flags.locked))})});
}

function followLegacyDecor(before,after,parent,key,room,catalog) {
  const follows=(key==='bed' && room.space==='臥室') || (key==='dtable' && room.space==='餐廳') || key==='desk';
  if (!follows) return after;
  const keys=placementKeys(before,catalog), now=after.placements.find(p=>p.instanceId===parent.instanceId);
  const delta=now.rotationY-parent.rotationY,c=Math.cos(delta),s=Math.sin(delta);
  return {...after,placements:after.placements.map(p=>{
    if (!['rug','pendant'].includes(keys[p.instanceId])) return p;
    const old=before.placements.find(q=>q.instanceId===p.instanceId),x=old.position.x-parent.position.x,z=old.position.z-parent.position.z;
    return {...p,position:{x:now.position.x+c*x+s*z,z:now.position.z-s*x+c*z},rotationY:normAngle(old.rotationY+delta)};
  })};
}

// A variant change explicitly reconfigures the existing system furniture group. Use the same shared room rule
// as v1 for its companion count/offsets, but merge only this group; unrelated frozen placements stay untouched.
function applyVariantRule(state,cmd,room,h,ctx) {
  const {catalog,geometry,key,p}=ctx,legacy=placementEdits(state,geometry.instanceKeys,catalog);
  for (const row of state.placements) {
    const name=geometry.instanceKeys[row.instanceId],piece=h.findPiece(geometry.layout,name);
    if (!row.attachedTo && piece && !['rug','pendant'].includes(name)) {
      legacy.positions[name]={...row.position};
      if (piece.turn) legacy.rotations[name]=piece.turn;
    }
  }
  const edited=h.applyLegacy(legacy,{...cmd,target:key},{...room,edits:legacy});
  const converted=convertV1ToV2(room,edited,catalog), sourceKeys=placementKeys(converted.state,catalog);
  const ownKeys=placementKeys(state,catalog), byKey=new Map([...state.placements,...state.removedDefaults].map(row=>[ownKeys[row.instanceId],row]));
  const relevant=name=>name===key || (['bed','dtable','desk'].includes(key) && ['rug','pendant'].includes(name)) || (key==='vanity' && name==='toilet');
  const source=converted.state.placements.filter(row=>relevant(sourceKeys[row.instanceId]) || row.attachedTo===converted.keyMap[key]);
  let next=copy(state), counter=next.nextInstance;
  const idMap=new Map(source.map(row=>[row.instanceId,byKey.get(sourceKeys[row.instanceId])?.instanceId ?? `p${counter++}`]));
  const oldGroup=new Set(state.placements.filter(row=>row.instanceId===p.instanceId || row.attachedTo===p.instanceId || relevant(ownKeys[row.instanceId])).map(row=>row.instanceId));
  const placements=next.placements.filter(row=>!oldGroup.has(row.instanceId));
  for (const row of source) {
    const previous=byKey.get(sourceKeys[row.instanceId]),{attachedTo,...fields}=row;
    placements.push({...fields,...(previous && Math.hypot(previous.position.x-fields.position.x,previous.position.z-fields.position.z)<1e-6 && {position:{...previous.position}}),instanceId:idMap.get(row.instanceId),origin:sourceKeys[row.instanceId]===key?'user':previous?.origin ?? row.origin,
      ...(previous?.locked && {locked:true}),...(previous?.hidden && {hidden:true}),...(attachedTo && {attachedTo:idMap.get(attachedTo)})});
  }
  return normalizeRoomStateV2({...next,nextInstance:counter,placements:placements.sort(comparePlacementIds)});
}

/**
 * AD-102: v1 dropped a slot's curatedItems row when a variant of the piece was chosen (edit-commands.js), so the
 * illustrative piece came back. v2 does the same: a trial product (a placement with a receipt) standing in for the
 * sofa, coffee table or chair turns back into `piece:<slot>` facing the same way, then takes the variant as usual.
 * Null when the swap is not on such a product.
 */
function productBackToPiece(state,cmd,room,catalog) {
  if (cmd?.op!=='swap' || !catalog) return null;
  const p=placementTarget(state,cmd.target,catalog),key=p && placementKeys(state,catalog)[p.instanceId];
  if (!p?.quote || !Object.hasOwn(furnitureCategories,key) || catalog.item(p.selection)?.kind!=='furniture') return null;
  const next=copy(state),row=next.placements.find(item=>item.instanceId===p.instanceId);
  row.selection={itemId:'piece:'+key,variantIndex:0};
  row.rotationY=pieceRotation(key,row.rotationY);
  delete row.quote;delete row.sizeMm;
  // A piece sized by its room (the sofa) gets its size back: as created (room.baselineState), else the rule's minimum.
  const piece=catalog.item(row.selection);
  if (piece?.sizeMode==='room') {
    const was=room?.baselineState?.placements?.find(item=>item.instanceId===p.instanceId);
    const size=was?.selection?.itemId===row.selection.itemId && was.sizeMm ? was.sizeMm : roomRuleMinimum(piece.roomRule?.rule);
    if (size) row.sizeMm=structuredClone(size);
  }
  return normalizeRoomStateV2(next);
}

export function applyV2Command(state,cmd,room,h) {
  if (CATALOG_OPS.includes(cmd?.op)) return applyCatalogCommand(state,cmd,room,h).state;
  const back=productBackToPiece(state,cmd,room,catalogOf(room));
  if (back) return applyV2Command(back,cmd,room,h);
  const {catalog,geometry,p,key,found,piece}=context(state,cmd,room,h);
  if (!catalog) throw new RangeError('Catalogue unavailable');
  state={...state,catalogRevision:catalog.revision};
  let next=copy(state);
  if (['move','rotate','remove','restore','lock','hide'].includes(cmd.op) && p) {
    const action={...cmd,target:p.instanceId};
    if (cmd.op==='rotate') action.ry=normAngle(p.rotationY-(piece?.turn ?? 0)+cmd.ry);
    const applied=applyPlacementAction(next,action,room,catalog);
    return normalizeRoomStateV2(['move','rotate'].includes(cmd.op) ? followLegacyDecor(state,applied,p,key,room,catalog) : applied);
  }
  if ((cmd.op==='lock' || cmd.op==='hide') && surface(cmd.target)) {
    const field=cmd.op==='lock'?'locked':'hidden';
    next.surfaceFlags ??= {};
    const flags=next.surfaceFlags[cmd.target] ??= {};
    if (cmd[field]===false) delete flags[field]; else flags[field]=true;
  } else if (cmd.op==='material') {
    finish(next,p?.instanceId ?? cmd.target,cmd.color ? `color/${cmd.color.toLowerCase()}` : cmd.material,catalog);
  } else if (cmd.op==='style') {
    const before=placementEdits(state,geometry.instanceKeys,catalog);
    const after=h.applyLegacy(before,cmd,{...room,edits:before});
    next.style=after.style;
    const targets=new Set([...Object.keys(before.materials),...Object.keys(after.materials)]);
    for (const target of targets) if (before.materials[target]!==after.materials[target]) finish(next,target,after.materials[target],catalog);
  } else if (cmd.op==='swap' || cmd.op==='resize') {
    if (cmd.op==='resize' && found?.itemId==='piece:bed') {
      const selected=nearestBedVariant(p.selection,cmd.w,cmd.d,catalog);
      return applyVariantRule(state,{op:'swap',target:cmd.target,variant:selected.variantIndex},room,h,{catalog,geometry,key,p});
    }
    if (cmd.op==='swap' && found?.kind==='layout-piece') return applyVariantRule(state,cmd,room,h,{catalog,geometry,key,p});
    const row=next.placements.find(row=>row.instanceId===p.instanceId);
    if (cmd.op==='resize' && found.sizeMode==='range') row.sizeMm={...row.sizeMm,...snapPlacementSize(found,cmd.w,cmd.d)};
    else {
      let variant=cmd.variant;
      if (cmd.op==='resize') {
        const width=mm(Math.min(cmd.w,cmd.d)), variants=[];
        for (let i=0,v;(v=catalog.item({...p.selection,variantIndex:i}));i++) if (v.sizeMm) variants.push(v);
        variants.sort((a,b)=>Math.abs(a.sizeMm.w-width)-Math.abs(b.sizeMm.w-width) || b.sizeMm.w-a.sizeMm.w);
        variant=variants[0]?.variantIndex;
      }
      row.selection.variantIndex=variant;
      const resolved=catalog.item(row.selection);
      if (!resolved) throw new RangeError('Unknown variant');
      if (!['room','range'].includes(resolved.sizeMode)) delete row.sizeMm;
    }
    row.origin='user';
    const fitted=clampPlacementGroup(next,p.instanceId,room,catalog);
    if (!fitted.ok) throw new RangeError(fitted.code);
    next=fitted.state;
  } else if (cmd.op==='add' || cmd.op==='own') {
    const instanceId=`p${next.nextInstance++}`;
    let row,size;
    if (cmd.op==='own') {
      size={w:Math.round(cmd.w*10),d:Math.round(cmd.d*10),h:Math.round(cmd.h*10)};
      row={instanceId,custom:{kind:'own',sizeMm:size,...(cmd.label && {label:cmd.label})},origin:'user'};
    } else {
      const resolved=catalog.item({itemId:cmd.item,variantIndex:0});
      if (!resolved) throw new RangeError('Unknown item');
      size=resolved.sizeMm ?? resolved.footprintMm;
      row={instanceId,selection:{itemId:resolved.itemId,variantIndex:0,...(cmd.tint && {finishOptionId:`color/${cmd.tint.toLowerCase()}`})},origin:'user'};
    }
    const spot=Number.isFinite(cmd.x)&&Number.isFinite(cmd.z) ? {x:cmd.x,z:cmd.z} : h.findFreeSpot({...room,edits:state},size.w/1000,size.d/1000);
    if (!spot) throw new RangeError('No free spot');
    next.placements.push({...row,position:spot,rotationY:normAngle(cmd.ry ?? 0)});
    const fitted=clampPlacementGroup(next,instanceId,room,catalog);
    if (!fitted.ok) throw new RangeError(fitted.code);
    next=fitted.state;
  } else if (cmd.op==='reset') next=defaultState(state,room,catalog,h,cmd.scope);
  else throw new RangeError('Unknown v2 command');
  if (p && !['lock','hide'].includes(cmd.op)) {
    const changed=next.placements.find(row=>row.instanceId===p.instanceId);
    if (changed) changed.origin='user';
  }
  return normalizeRoomStateV2(next);
}

export function validateV2Command(room,cmd,pre,h) {
  if (CATALOG_OPS.includes(cmd?.op)) return validateCatalogCommand(room,cmd,h);
  try {
    const back=productBackToPiece(room.edits,cmd,room,catalogOf(room));
    if (back) return validateV2Command({...room,edits:back},cmd,pre,h);
    if (!cmd || !h.OPS.includes(cmd.op)) return no('看不懂這個修改。');
    const {catalog,geometry:before,p,key,found,piece,info,label,space}=context(room.edits,cmd,room,h);
    if (!catalog) return no('型錄需要更新。','catalogue_unavailable');
    if (p?.selection && !found) return no('型錄需要更新。','catalogue_unresolved');
    const state=room.edits, surfaceFlags=state.surfaceFlags ?? {};
    const surfaceLocked=surfaceFlags[cmd.target]?.locked || ['wall','wall:all','cabinet'].includes(cmd.target) && Object.entries(surfaceFlags).some(([k,f])=>f.locked && k.startsWith(cmd.target.split(':')[0]+':'));
    const groupLocked=p && state.placements.some(row=>(row.instanceId===p.instanceId || row.attachedTo===p.instanceId || row.instanceId===p.attachedTo) && row.locked);
    if (!['lock','hide'].includes(cmd.op) && (groupLocked || surfaceLocked)) return no(`${label ?? '這一項'}已鎖定：先解除鎖定才能改。`);
    const legacy=placementEdits(state,before.instanceKeys,catalog);
    const oldRoom={...room,edits:legacy};
    const oldCmd={...cmd,target:key};
    if (['material','style','lock','hide'].includes(cmd.op)) {
      if ((cmd.op==='lock'||cmd.op==='hide') && !p && !surface(cmd.target)) return no(`目前配置沒有${label ?? '這一項'}。`);
      if (cmd.op==='material' && p) {
        if (!piece) return no(`目前配置沒有${label}。`);
        const id=cmd.color ? `color/${String(cmd.color).toLowerCase()}` : cmd.material;
        if (p.custom) { if (!/^color\/#[0-9a-f]{6}$/i.test(id ?? '')) return no(`${label}目前沒有可換的材質。`); }
        else if (id!=='style') {
          const selected=catalog.item({...p.selection,finishOptionId:id});
          if (!found.finishes.length || !selected?.finish || selected.unresolved.length) return no(`${label}沒有「${id}」這個材質。`);
        }
      } else if (cmd.op==='material' || cmd.op==='style') {
        const verdict=h.validateLegacy(oldRoom,oldCmd,pre);
        if (!verdict.ok) return verdict;
      }
      applyV2Command(state,cmd,room,h); // confirm that the write remains representable and canonical
      return ok(cmd.op==='style' ? h.validateLegacy(oldRoom,oldCmd,pre).warnings : []);
    }
    if (cmd.op==='reset') return ok(state.placements.some(p=>p.locked) ? [`鎖定的 ${state.placements.filter(p=>p.locked).length} 件維持原樣。`] : []);
    if (cmd.op==='restore') {
      if (!p || state.placements.some(row=>row.instanceId===p.instanceId)) return no(`${label}沒有被拿掉。`);
    } else if (cmd.op==='own') {
      if (![cmd.w,cmd.d,cmd.h].every(n=>Number.isFinite(n)&&n>0)) return no('請填寬、深、高。');
      if (cmd.h/100>room.h) return no(`放不下：高度超過天花板高度（${Math.round(room.h*100)} 公分）。`);
    } else if (cmd.op==='add') {
      const selected=catalog.item({itemId:cmd.item,variantIndex:0});
      if (!selected) return no(`示意版還不能加「${cmd.item}」。`);
      if (selected.status!=='active') return no('這個品項已下架，不能新增。','item_discontinued');
      if (selected.kind==='layout-piece' || selected.kind==='furniture') return no('請用型錄家具指令加入這個品項。','catalogue_command_required');
    } else {
      if (!p || !piece) return no(`目前配置沒有${label ?? '這件家具'}。`);
      if ((found?.fixed || info?.fixed) && !['swap','resize'].includes(cmd.op)) return no(`${label}是固定設備：${cmd.op==='remove'?'拆掉':'移動'}涉及給排水，需專業評估。`);
      if (['move','rotate'].includes(cmd.op) && !info?.movable) return no(`${label}目前只能拿掉或換款，不能${cmd.op==='move'?'移動':'旋轉'}。`);
      if (cmd.op==='remove' && !info?.removable && !p.custom && found?.kind==='layout-piece') return no(`${label}是這個空間的主要家具，不能拿掉；可以換款或移動。`);
      if (cmd.op==='move' && ![cmd.x,cmd.z].every(Number.isFinite)) return no('移動需要位置。');
      if (cmd.op==='rotate' && !Number.isFinite(cmd.ry)) return no('旋轉需要角度。');
      if (cmd.op==='swap' && catalog.item({...p.selection,variantIndex:cmd.variant})?.status !== 'active' && Number.isInteger(cmd.variant) && catalog.item({...p.selection,variantIndex:cmd.variant})) return no('這個款式已下架，不能換用。','item_discontinued');
      if (cmd.op==='swap' && (!Number.isInteger(cmd.variant) || !catalog.item({...p.selection,variantIndex:cmd.variant}))) return no(`${label}沒有第 ${cmd.variant+1} 款。`);
      if (cmd.op==='resize') {
        if (found?.sizeMode!=='range' && found?.itemId!=='piece:bed') return no(`${label}不能調整尺寸。`);
        if (![cmd.w,cmd.d].every(n=>Number.isFinite(n)&&n>0)) return no('調整尺寸需要寬和深。');
        if (found.itemId==='piece:bed') {
          const selected=nearestBedVariant(p.selection,cmd.w,cmd.d,catalog);
          if (selected?.sizeMm.w===found.sizeMm.w) return no(`床已經是 ${found.sizeMm.w/10} 公分寬。`);
        }
        if (found.sizeMode==='range') {
          const odd=Math.round((piece.turn ?? 0)/(Math.PI/2))%2;
          const sx=odd?cmd.d:cmd.w,sz=odd?cmd.w:cmd.d;
          if (sx>room.w+1e-6 || sz>room.d+1e-6) return no(`放不下：${label} ${Math.round(sx*100)} × ${Math.round(sz*100)} 公分，比房間的 ${Math.round(room.w*100)} × ${Math.round(room.d*100)} 公分還大。`);
        }
        if (found.sizeMode==='range') for (const [axis,value] of [['w',cmd.w],['d',cmd.d]]) {
          const r=found.resize[axis];
          if (mm(value)<r.minMm) return no(`${label}最小 ${r.minMm/10} × ${r.minMm/10} 公分。`);
          if (mm(value)>r.maxMm) return no(`${label}最大 ${r.maxMm/10} × ${r.maxMm/10} 公分。`);
        }
      }
    }
    const next=applyV2Command(state,cmd,room,h);
    if (cmd.op==='remove') return ok();
    const after=roomLayout({...room,edits:next});
    if (p && ['swap','resize'].includes(cmd.op) && !clampPlacementGroup(next,p.instanceId,room,catalog).ok) return no('放不下：這件家具或附屬組無法放進房間。','group_does_not_fit');
    const moved=cmd.op==='add'||cmd.op==='own' ? after.instanceKeys[next.placements.at(-1).instanceId] : key;
    if (cmd.op==='restore') {
      const fit=clampPlacementGroup(next,p.instanceId,room,catalog);
      if (!fit.ok || fit.adjusted.length) return no('放不下：原本的位置已超出房間。');
    }
    const verdict=h.geometryVerdict(room,{...cmd,target:key},before,after,moved,piece,pre);
    if (cmd.op==='resize' && found?.itemId==='piece:bed' && !verdict.ok) {
      const selected=nearestBedVariant(p.selection,cmd.w,cmd.d,catalog);
      return {...verdict,reason:verdict.reason.replace(/^這個位置/,`${selected.sizeMm.w/10} 公分寬的床`)};
    }
    return verdict;
  } catch (error) {
    return no(error.message==='No free spot' ? `房間裡找不到放得下${cmd.op==='add' ? catalogOf(room)?.item({itemId:cmd.item,variantIndex:0})?.name ?? '這件家具' : '這件家具'}的位置（要留 60 公分走道）。` : '放不下：這件家具或附屬組無法放進房間。', 'invalid_placement_command');
  }
}

export function describeV2Command(cmd,room,h) {
  if (CATALOG_OPS.includes(cmd?.op)) return cmd.op==='setFurnitureFinish' ? '更換家具材質' : cmd.op==='addCatalogFurniture' ? '加入型錄家具' : '更換型錄家具';
  const ctx=context(room.edits,cmd,room,h);
  const legacy=placementEdits(room.edits,ctx.geometry.instanceKeys,ctx.catalog);
  let material=cmd.material;
  if (ctx.p && material?.startsWith('piece/')) material=material.split('/').at(-1);
  return h.describeLegacy({...cmd,target:ctx.key,material},{...room,edits:legacy});
}
