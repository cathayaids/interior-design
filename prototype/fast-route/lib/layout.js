import { fitsRoomShell, shellSize } from './room-shell.js';
import { fitToShape } from './home-model.js';
import { roomRegistry } from './room-registry.js';
// Room and furniture dimensions (metres, origin at the floor centre; x = left→right, z = back→front).
// Pure data: the 3D scene and the construction drawings are both drawn from it.
import { placementsLayout, setPlacementCatalog } from './placements-layout.js';
export { setPlacementCatalog };
import { RESIZE, variantSize } from './edit-furniture-catalog.js';

export const ROOM = { w: 5.0, d: 4.2, h: 2.8 };
/** Window opening in the back wall (x range, sill and head height, metres). */
export const WINDOW = { x0: -0.35, x1: 2.05, y0: 0.45, y1: 2.55 };
/** Built-in storage on the back wall. */
export const CABINET = { x0: -2.5, x1: -0.75, depth: 0.42 };
/** Furniture footprint used by the drawings too (centre x/z, size along x/z). */
export const LAYOUT = {
  sofa: { x: -2.5 + 0.48, z: 0.25, sx: 0.96, sz: 2.3 },
  table: { x: -0.85, z: 0.25, sx: 0.62, sz: 1.05 },
  chair: { x: 0.85, z: -0.55, sx: 0.85, sz: 0.85 },
  rug: { x: -0.7, z: 0.25, sx: 2.0, sz: 2.6 },
  sideboard: { x: 0.85, z: -2.1 + 0.2, sx: 1.6, sz: 0.4 },
  lamp: { x: -2.15, z: 1.75 },
  sidetable: { x: -2.2, z: -1.25 },
  plant: { x: 2.1, z: -1.55 },
  pendant: { x: -0.85, z: 0.25 },
};

/* ---------- a room of any size ---------- */
const PING_M2 = 3.3058;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const pos = (v) => { const n = Number.parseFloat(v); return Number.isFinite(n) && n > 0 ? n : null; };
/**
 * Sizes the 3D room accepts (metres). There is no practical upper limit: a 100 坪 home is drawn as 100 坪.
 * The lower bound is physical: below it not even a two-seat sofa fits.
 */
export const LIMITS = { w: [2, 60], d: [2, 60], h: [2, 12] };

/**
 * Room size for the 3D view. Uses the homeowner's length / width / height when given;
 * otherwise keeps the default proportions and scales them to the 坪數.
 * @param {{len?:string|number, wid?:string|number, height?:string|number}} cond
 * @param {number} ping
 * @returns {{w:number, d:number, h:number, clamped:boolean}} w = 長 (left-right), d = 寬 (back-front)
 */
export function roomSize(cond, ping) {
  const registered = cond.space === '客廳' && Object.hasOwn(roomRegistry, cond.roomRef) && roomRegistry[cond.roomRef];
  if (registered) return { ...shellSize(registered.layout), roomRef: cond.roomRef, clamped: false };
  const k = Math.sqrt((ping * PING_M2) / (ROOM.w * ROOM.d));
  const want = { w: pos(cond.len) ?? ROOM.w * k, d: pos(cond.wid) ?? ROOM.d * k, h: pos(cond.height) ?? ROOM.h };
  const out = { w: clamp(want.w, ...LIMITS.w), d: clamp(want.d, ...LIMITS.d), h: clamp(want.h, ...LIMITS.h) };
  const r2 = (v) => Math.round(v * 100) / 100;
  return { w: r2(out.w), d: r2(out.d), h: r2(out.h), clamped: out.w !== want.w || out.d !== want.d || out.h !== want.h };
}

/**
 * Where everything goes in a room of this size. Furniture keeps its own size and stays anchored to the
 * walls it belongs to, so a bigger room gains floor space instead of bigger furniture; in a small room
 * the sofa shortens and pieces that would not fit are left out (their entry is null).
 * roomLayout(ROOM) reproduces the default constants above.
 * space '臥室' swaps the seating group for a bed, bedside tables and a chair by the window; entries that do not apply are null.
 * 餐廳／書房／廚房／衛浴 put their own pieces in `fixtures` (axis-aligned boxes: t = dtable, dchair, desk, counter, upper, fridge, vanity, toilet, shower),
 * name the main piece as `anchor`, and may set noCabinet / noCurtain; rug is null where a rug makes no sense.
 */
// AD-084: the existing procedural lower bounds, shared with import reconciliation.
const ROOM_MIN = { sofa: 1.5, desk: 1.0, counter: 1.2, shower: .75 };
export function roomRuleMinimum(rule) {
  switch (rule) {
    case 'living.sofa': return {w:ROOM_MIN.sofa*1000,d:960};
    case 'study.desk': return {w:ROOM_MIN.desk*1000,d:640};
    case 'dining.table': return {w:1000,d:700};
    case 'kitchen.counter': return {w:ROOM_MIN.counter*1000,d:620};
    case 'kitchen.upper': return {w:ROOM_MIN.counter*1000,d:360};
    case 'kitchen.island': return {w:620,d:1}; // no longitudinal lower bound in the procedural rule
    case 'bath.shower': return {w:ROOM_MIN.shower*1000,d:ROOM_MIN.shower*1000};
    default: throw new RangeError('Unknown room size rule');
  }
}

function roomLayoutBase({ w, d, h, space = '客廳', openKitchen = false, windowType, deskByWindow = false, proposalDesk, designFurniture, dress = false, shape, removed = [], positions = {}, edits = null, curatedItems: curatedSet }) {
  // A list passed with the room is a whole curated set (fast-route). Products in the room's edits each replace one
  // piece, whether or not a draft saved them with the `individual` flag.
  const curatedItems = curatedSet ?? edits?.curatedItems ?? [];
  const L = -w / 2, R = w / 2, B = -d / 2, F = d / 2;
  const st = layoutEdits(edits, removed, positions);
  const gone = (key) => st.removed.has(key);
  // Variant size: keep whichever edge touches a wall, so a bigger bed still sits against the headboard wall.
  // A variant that changes how a fixture looks, not its size (馬桶、淋浴間、流理台檯面): scene.js draws `variant`.
  const styled = (key, item) => (item && st.variants[key] ? { ...item, variant: st.variants[key] } : item);
  const sized = (key, item) => {
    const size = variantSize(space, key, st.variants[key]);
    if (!item || !size || item.curated) return item;   // a catalogue product keeps its own size
    const next = size.depth ? (item.sx <= item.sz ? { sx: size.depth, sz: item.sz } : { sx: item.sx, sz: size.depth }) : size;
    const keep = (c, s, n, lo, hi) => (Math.abs(c - s / 2 - lo) < 0.03 ? lo + n / 2 : Math.abs(c + s / 2 - hi) < 0.03 ? hi - n / 2 : c);
    return { ...item, x: keep(item.x, item.sx, next.sx, L, R), z: keep(item.z, item.sz, next.sz, B, F), sx: next.sx, sz: next.sz };
  };
  // Move, turn and resize one piece with the pieces that belong to it (companions are clamped inside the room
  // with it; followers such as the rug or the pendant move along but may overhang).
  const place = (key, item, companions = [], followers = [], {prepared = false, ignorePose = false} = {}) => {
    if (!item || gone(key)) return { item: null, companions: companions.map(() => null), followers };
    const base = prepared ? item : sized(key, item);
    const a = ignorePose ? 0 : st.rotations[key] ?? 0;
    const turn = (p) => (p && a ? turnBy(p, base, a) : p);
    let main = a ? { ...turnBy(base, base, a) } : base, comps = companions.map(turn), fols = followers.map(turn);
    const position = ignorePose ? null : st.positions[key];
    const { minX, maxX, minZ, maxZ } = furnitureBounds([main, ...comps]);
    const tx = position ? position.x - main.x : 0, tz = position ? position.z - main.z : 0;
    const dx = clamp(tx, L - minX, R - maxX), dz = clamp(tz, B - minZ, F - maxZ);
    const shift = (p) => p && (dx || dz ? { ...p, x: p.x + dx, z: p.z + dz } : p);
    main = shift(main); comps = comps.map(shift); fols = fols.map(shift);
    return { item: main, companions: comps, followers: fols };
  };
  const placed = (key, item, companions = []) => place(key, item, companions).item;
  const keep = (key, item) => (gone(key) ? null : item);
  const cabinet = { x0: L, x1: L + Math.min(1.75, w * 0.36), depth: 0.42 };
  const x1 = R - 0.45, x0 = Math.max(cabinet.x1 + 0.3, x1 - Math.min(8, 2.4 * Math.max(1, w / ROOM.w)));
  const head = Math.min(2.55 + (h - ROOM.h) * 0.8, h - 0.25);
  const window = windowType === '無窗' ? {x0:0, x1:0, y0:0, y1:h, none:true} : { x0, x1, y0: windowType === '半窗' ? 0.95 : windowType ? 0 : 0.45, y1: head, passage: windowType === '開放通道' };
  const sofaLen = Math.max(ROOM_MIN.sofa, Math.min(2.3, d - 0.5));  // two-seater when the room is short
  const sz = d >= 3.4 ? 0.06 * d : 0.15;                  // seating group sits a little forward of centre
  const sofa = { x: L + 0.48, z: Math.min(sz, F - sofaLen / 2 - 0.1), sx: 0.96, sz: sofaLen };
  const table = w >= 2.8 ? { x: L + 1.65, z: sofa.z, sx: 0.62, sz: Math.min(1.05, sofaLen - 0.4) } : null;
  const chairX = Math.min(L + 3.35, R - 0.75);
  const chair = w >= 3.6 && d >= 3 ? { x: chairX, z: Math.max(sofa.z - 0.8, B + 0.95), sx: 0.85, sz: 0.85 } : null;
  const plantAt = (chair) => (w >= 3.2 && (!chair || Math.hypot(R - 0.4 - chair.x, B + 0.55 - chair.z) >= 1.25) ? { x: R - 0.4, z: B + 0.55 } : null);
  const baseSideboard = x1 - x0 >= 1.8 && (!windowType || windowType === '半窗') ? { x: (x0 + x1) / 2, z: B + 0.2, sx: 1.6, sz: 0.4 } : null;
  const sideboardAt = () => placed('sideboard', baseSideboard);
  const empty = { sofa: null, table: null, lamp: null, sidetable: null, bed: null, nightA: null, nightB: null, chair: null };
  const box = (t, x, z, sx, sz, o = {}) => ({ t, x, z, sx, sz, ...o });
  const follow = (item, from, to) => item && (from === to ? item : {...item, x:item.x + (to.x - from.x), z:item.z + (to.z - from.z)});
  const done = (layout) => finish({ room: { w, d, h }, window, cabinet, layout }, st, space);
  const geometry = {w,d,h,shape,openKitchen};
  const hasPose = key => st.positions[key] != null || st.rotations[key] != null;
  if (space === '餐廳') {
    const count = designFurniture?.tableSeats;
    if ([4,6].includes(count)) {
      const variant = variantSize(space, 'dtable', st.variants.dtable);
      const renderGroup = group => done({ ...diningPieces(group, sideboardAt()),
        rug:keep('rug', {x:group.item.x,z:group.item.z,sx:Math.min(2.9,w-0.3),sz:Math.min(2.6,d-0.5)}),
      });
      for (const seats of count === 6 ? [6,4] : [4]) {
        const meal = diningGroup(seats, 0, 0, variant);
        if (!meal) continue;
        for (const angle of [0,Math.PI/2]) for (const [x,z] of diningCentres(w,d,meal,angle)) {
          const set = ({x:dx,z:dz,...piece}) => ({...piece,x:x+dx,z:z+dz});
          const groupAt = (turn, ignorePose) => {
            const at = piece => set(turn ? turnBy(piece,meal.table,turn) : piece);
            return place('dtable',at(meal.table),meal.chairs.map(at),[{x,z}],{prepared:true,ignorePose});
          };
          const group = groupAt(angle,true);
          if (!group.item) break;
          const proposal = renderGroup(group);
          if (optionFits(geometry, proposal, proposal.layout.fixtures, [], 0.50)) {
            return hasPose('dtable') ? renderGroup(groupAt(st.rotations.dtable == null ? angle : 0,false)) : proposal;
          }
        }
      }
    }
    // 餐桌在中間，長邊各兩張椅子；餐櫃用後牆的高櫃，窗下是備餐的低櫃
    const big = w >= 2.8 && d >= 2.6, tw = big ? 1.5 : 1.0, td = big ? 0.85 : 0.7, tz = Math.min(0.06 * d, F - td / 2 - 0.75), tx = Math.max(L + tw / 2 + 0.5, Math.min(0, R - tw / 2 - 0.5));
    const size = variantSize(space, 'dtable', st.variants.dtable) ?? { sx: tw, sz: td };
    const seatsFor = (sx, sz) => (sx >= 1.3 ? [-0.38, 0.38] : [0]).flatMap((dx) => [box('dchair', tx + dx, tz - sz / 2 - 0.2, 0.44, 0.46, { ry: 0 }), box('dchair', tx + dx, tz + sz / 2 + 0.2, 0.44, 0.46, { ry: Math.PI })])
      .filter((c) => c.z - 0.23 >= B + cabinet.depth + 0.05 && c.z + 0.23 <= F - 0.02);
    const baseTable = box('dtable', tx, tz, size.sx, size.sz);
    const rug = { x: tx, z: tz, sx: Math.min(size.sx + 0.9, w - 0.3), sz: Math.min(size.sz + 1.5, d - 0.5) };
    const g = place('dtable', baseTable, seatsFor(size.sx, size.sz), [rug, { x: tx, z: tz }]);
    const anchor = g.item;
    return done({ ...empty, sideboard: sideboardAt(), plant: keep('plant', plantAt(null)), pendant: g.followers[1], anchor, fixtures: [anchor, ...g.companions].filter(Boolean),
      rug: keep('rug', g.followers[0]) });
  }
  if (space === '儲藏室' || space === '自訂空間') {
    return done({ ...empty,
      noCabinet: space === '自訂空間', noCurtain: true, pendant: { x: 0, z: 0 },
    });
  }
  if (space === '書房') {
    const byWindow = deskByWindow && !window.none && !window.passage;
    const usualLength = byWindow ? Math.min(2.2, w - 0.5) : Math.max(ROOM_MIN.desk, Math.min(1.5, d - 1.2));
    const reading = w >= 3.8 && d >= 3.2 ? { x: Math.min(L + 3.2, R - 0.75), z: B + 1.15, sx: 0.85, sz: 0.85 } : null;
    const background = byWindow ? {...empty, noCabinet:true, noCurtain:true}
      : {...empty, chair:placed('chair', reading), sideboard:sideboardAt(), plant:keep('plant', plantAt(reading))};
    const drawStudy = (length, ignorePose = false) => {
      const x = byWindow ? clamp((x0 + x1) / 2, L + length / 2 + 0.15, R - length / 2 - 0.15) : L + 0.34;
      const z = byWindow ? B + 0.43 : Math.min(Math.max(B + cabinet.depth + 0.4 + length / 2, 0.08 * d), F - length / 2 - 0.1);
      const desk = byWindow ? box('desk', x, z, length, 0.64, {ry:-Math.PI / 2}) : box('desk', x, z, 0.64, length);
      const seat = byWindow ? box('dchair', x, z + 0.68, 0.46, 0.44, {ry:Math.PI})
        : box('dchair', L + 0.95, z, 0.46, 0.44, {ry:Math.PI / 2});
      const pendant = byWindow ? {x,z:0} : {x:Math.min(0, R - 0.6),z};
      const rug = {x:L + 0.7 + Math.min(1.8, w - 0.9) / 2, z, sx:Math.min(1.8, w - 0.9), sz:Math.min(length + 0.6, d - 0.5)};
      const group = place('desk', desk, [seat], [pendant, rug], {ignorePose});
      return done({...background, pendant:group.followers[0], anchor:group.item,
        fixtures:[group.item, ...group.companions].filter(Boolean), ...(!byWindow ? {rug:keep('rug', group.followers[1])} : {})});
    };
    // Size the generated desk at its initial position, then apply the owner's move or rotation to that same size.
    const automatic = ['window', 'side'].includes(designFurniture?.desk) && st.variants.desk == null && !gone('desk');
    if (!automatic) return drawStudy(usualLength);
    const usual = drawStudy(usualLength, true);
    for (const length of usualLength > 0.8 ? [usualLength, 0.8] : [usualLength]) {
      const result = length === usualLength ? usual : drawStudy(length, true);
      const {layout} = result;
      const [, seat] = layout.fixtures;
      const pullBack = byWindow ? {x:seat.x,z:seat.z + seat.sz / 2 + 0.15,sx:seat.sx,sz:0.3}
        : {x:seat.x + seat.sx / 2 + 0.15,z:seat.z,sx:0.3,sz:seat.sz};
      const existing = occupiedRoomFurniture({...layout, fixtures:[]});
      if (optionFits(geometry, result, layout.fixtures, [pullBack], 0.018, existing)) {
        return hasPose('desk') ? drawStudy(length) : result;
      }
    }
    if (hasPose('desk')) return drawStudy(usualLength);
    return {...usual, layout:{...usual.layout, anchor:null, fixtures:[]}};
  }
  if (space === '廚房') {
    // 一字型：流理台沿左牆，上面是吊櫃，前端放冰箱。不放地毯和窗簾
    const fridge = d >= 2.6, cl = Math.max(ROOM_MIN.counter, d - 0.1 - (fridge ? 0.78 : 0)), cz = B + 0.05 + cl / 2;
    const anchor = styled('counter', box('counter', L + 0.31, cz, 0.62, cl));
    const island = openKitchen && w >= 3 ? box('island', R - 0.7, 0, 0.62, Math.min(d - 0.8, 1.5)) : null;
    const result = done({ ...empty, sideboard: null, plant: null, rug: null, pendant: { x: Math.min(L + 1.5, R - 0.5), z: 0 }, anchor, noCabinet: true, noCurtain: true,
      fixtures: [anchor, box('upper', L + 0.18, cz, 0.36, cl), ...(island && !designFurniture ? [island] : []),
        ...(fridge ? [box('fridge', L + 0.36, F - 0.41, 0.72, 0.7)] : [])] });
    if (!island || !designFurniture) return result;
    const options = [[R-.8,0],[R-1.05,-d*.18],[0,0],[0,d*.2],[0,-d*.2]];
    for (const [x,z] of options) {
      const piece = {...island,key:'island',x,z};
      const fixtures = [...result.layout.fixtures,piece];
      if (optionFits({w,d,h,shape,openKitchen}, {...result,layout:{...result.layout,fixtures}},
        [piece],[{...piece,x:x-.6,sx:.58}],.22,result.layout.fixtures)) {
        result.layout.fixtures = fixtures;
        break;
      }
    }
    return result;
  }
  if (space === '衛浴') {
    // 乾濕分離：洗手台與馬桶沿左牆，淋浴間在右後角。不放地毯和窗簾
    const vz = B + 0.25 + 0.4, anchor = sized('vanity', box('vanity', L + 0.26, vz, 0.52, 0.8)), toilet = styled('toilet', box('toilet', L + 0.36, Math.min(anchor.z + anchor.sz / 2 + 0.2 + 0.2, F - 0.25), 0.7, 0.4));
    const ss = Math.min(0.95, w - 0.9, d - 0.3);
    let shower = ss >= ROOM_MIN.shower ? styled('shower', box('shower', R - ss / 2 - 0.02, B + ss / 2 + 0.02, ss, ss)) : null;
    // whole-home 3D only (dress): the single-room editor keeps the template corner, as it always has
    if (dress && shower && shape && !shape.legacy && !hasPose('fixture:2')) shower = fitShower(geometry, {room:{w, d, h}, window, cabinet,
      layout:{...empty, noCabinet:true, fixtures:[anchor, toilet]}}, shower, [anchor, toilet]);
    return done({ ...empty, sideboard: null, plant: null, rug: null, pendant: { x: 0, z: 0.1 * d }, anchor, noCabinet: true, noCurtain: true,
      fixtures: [anchor, toilet, ...(shower ? [shower] : [])] });
  }
  if (space === '臥室') {
    if (designFurniture?.bunkBed === true && st.variants.bed == null && h >= 2.45) {
      for (const z of [0.1,-d*0.16,d*0.15]) {
        const bunk = { x:L + 1.05, z, sx:2.04, sz:1.12, h:1.83, bunk:true };
        const ladder = {x:bunk.x + bunk.sx/2 - 0.30,z:bunk.z + bunk.sz/2 + 0.275,sx:0.56,sz:0.55};
        const placeBunk = ignorePose => place('bed',bunk,[ladder],[{x:bunk.x,z:bunk.z}],{ignorePose});
        const renderBunk = group => done({...empty,bed:group.item,pendant:group.followers[0],sideboard:sideboardAt(),rug:null});
        const placed = placeBunk(true);
        if (!placed.item) break;
        const proposal = renderBunk(placed);
        if (optionFits(geometry, proposal, [proposal.layout.bed], placed.companions, 0)) {
          return hasPose('bed') ? renderBunk(placeBunk(false)) : proposal;
        }
      }
    }
    // 床頭靠左牆（和客廳的沙發同一面），衣櫃在後牆左側，窗下是斗櫃。房間短就改單人床；床頭櫃放得下才放。
    const bw = d >= 3 ? 1.5 : 1.05, bl = Math.min(2.0, w - 0.02);
    const bz = Math.min(Math.max(B + cabinet.depth + 0.5 + bw / 2, 0.06 * d), F - bw / 2 - 0.05);
    const baseBed = sized('bed', { x: L + bl / 2, z: bz, sx: bl, sz: bw });
    const night = (z) => (z - 0.21 >= B + cabinet.depth + 0.03 && z + 0.21 <= F - 0.02 && w >= 2.4 ? { x: L + 0.24, z, sx: 0.42, sz: 0.42 } : null);
    // A bedside table follows the bed until the homeowner moves or turns it on its own; then it keeps its own spot.
    const bedside = (key, p, ignorePose) => {
      if (!p || gone(key)) return null;
      if (ignorePose) return p;
      const at = st.positions[key], a = st.rotations[key];
      if (!at && a == null) return p;
      const q = a != null ? turnBy(p, p, a - (p.turn ?? 0)) : p;
      const [hx, hz] = halfExtents(q);
      return { ...q, x: clamp(at?.x ?? q.x, L + hx, R - hx), z: clamp(at?.z ?? q.z, B + hz, F - hz), detached: true };
    };
    const seat = w >= 4 && d >= 3.4 ? { x: Math.min(L + 3.3, R - 0.75), z: B + 1.1, sx: 0.85, sz: 0.85 } : null;
    const bedPlacement = (offset = 0) => {
      const bed = {...baseBed, z:baseBed.z + offset};
      const nightA = night(bed.z - bed.sz / 2 - 0.27), nightB = night(bed.z + bed.sz / 2 + 0.27);
      const rug = {x:L + 0.9 + Math.min(2.0, w - 0.95) / 2, z:Math.min(bz + offset, F - Math.min(bw + 0.9, d - 0.5) / 2 - 0.05), sx:Math.min(2.0, w - 0.95), sz:Math.min(bw + 0.9, d - 0.5)};
      return [bed, [nightA, nightB], [{x:bed.x,z:bed.z}, rug]];
    };
    const bedroom = ({item, companions, followers}, ignoreBedsidePose = false) => done({
      sofa:null, table:null, lamp:null, sidetable:null,
      bed:item, nightA:bedside('nightA', companions[0], ignoreBedsidePose), nightB:bedside('nightB', companions[1], ignoreBedsidePose),
      pendant:followers[0], rug:keep('rug', followers[1]),
      chair:placed('chair', seat), sideboard:sideboardAt(), plant:keep('plant', plantAt(seat)),
    });
    const standard = bedPlacement();
    const usual = bedroom(place('bed', ...standard));
    // the whole-home 3D (dress) fits the bed too: a bed in a door swing is dropped there and the bedroom reads empty
    const automatic = (designFurniture || dress) && shape && !shape.legacy && usual.layout.bed;
    if (!automatic) return usual;

    // Fit the initial bed before replaying any move or rotation. Locking only changes a flag on the fitted piece.
    const posed = hasPose('bed');
    const bedsideKeys = ['nightA','nightB'];
    const initial = posed || bedsideKeys.some(hasPose) ? bedroom(place('bed', ...standard, {ignorePose:true}), true) : usual;
    if (!fitToShape(geometry, initial).some(issue => issue.key === 'bed')) return usual;
    // Saved furniture edits must not change the bed's starting position. Validate edits against the fitted layout instead.
    const background = {sideboard:baseSideboard, chair:seat, plant:plantAt(seat)};
    const obstacles = occupiedRoomFurniture(background);
    for (const offset of [-0.15, 0.15, -0.30, 0.30, -0.45, 0.45, -0.60, 0.60]) {
      const fitted = place('bed', ...bedPlacement(offset), {ignorePose:true});
      const candidate = bedroom(fitted, true);
      const {layout} = candidate;
      const checking = {...candidate, layout:{...background, bed:layout.bed}};
      if (!optionFits(geometry, checking, [layout.bed], [], 0, obstacles)) continue;
      const misfit = new Set(fitToShape(geometry, candidate).map(issue => issue.key));
      // A bedside table that still blocks an opening does not return when the bed is edited.
      const companions = bedsideKeys.map((key, i) => misfit.has(key) ? null : fitted.companions[i]);
      const attached = companions.map((piece, i) => st.positions[bedsideKeys[i]] ? null : piece);
      const edited = posed ? place('bed', fitted.item, attached, fitted.followers, {prepared:true}) : {...fitted, companions:attached};
      for (const [i, key] of bedsideKeys.entries()) {
        const at = st.positions[key];
        if (at) edited.companions[i] = companions[i] ?? {...at, sx:0.42, sz:0.42};
      }
      return bedroom(edited);
    }
    return usual;
  }
  const rug = { x: L + 0.8 + Math.min(2.0, w - 0.9) / 2, z: sofa.z, sx: Math.min(2.0, w - 0.9), sz: Math.min(2.6, d - 0.5) };
  const fullCuratedSet = space === '客廳' && curatedSet != null && curatedItems.length > 0 && curatedItems.every(item => !item.individual);
  const curated = space === '客廳' ? Object.fromEntries(curatedItems.map(({ slotId, productId, placement, dimensionsMm }) => {
    const item = { ...placement, turn: (placement.rotationDegrees ?? 0) * Math.PI / 180,
      productId, ...(dimensionsMm ? { dimensionsMm } : {}), curated: true };
    const placedItem = placed(slotId, item);
    return [slotId, placedItem && { ...placedItem, rotationDegrees: Math.round(placedItem.turn * 180 / Math.PI) % 360,
      productId, ...(dimensionsMm ? { dimensionsMm } : {}), curated: true }];
  })) : {};
  // The floor lamp and the side table stand at the sofa's ends and move with it.
  const lampAt = d >= 3.2 ? { x: L + 0.35, z: Math.min(sofa.z + 1.5, F - 0.3), sx: 0.4, sz: 0.4 } : null;
  const sideAt = d >= 3.6 ? { x: L + 0.3, z: Math.max(sofa.z - 1.5, B + 0.8), sx: 0.44, sz: 0.44 } : null;
  const seating = place('sofa', sofa, [lampAt, sideAt]);
  const point = (p) => p && { x: p.x, z: p.z, ...(p.turn ? { turn: p.turn } : {}) };
  const current = {
    room: { w, d, h }, window, cabinet,
    layout: {
      bed: null, nightA: null, nightB: null,
      sofa: curated.sofa ?? seating.item, table: curated.table ?? placed('table', table), pendant: { x: Math.min(L + 1.65, R - 0.5), z: sofa.z },
      rug: placed('rug', rug),
      chair: curated.chair ?? placed('chair', chair),
      sideboard: sideboardAt(),
      lamp: fullCuratedSet ? null : keep('lamp', point(seating.item ? seating.companions[0] : lampAt)),
      sidetable: fullCuratedSet ? null : keep('sidetable', point(seating.item ? seating.companions[1] : sideAt)),
      plant: fullCuratedSet ? null : keep('plant', plantAt(curated.chair ?? chair)),   // 盆栽放窗邊角落；會和單椅擠在一起就不放（另一個角落是門）
    },
  };
  // AI living-room proposal (#44): a desk by the window or on the side wall, only where it fits; it moves and turns like other desks.
  if (proposalDesk === 'window' || proposalDesk === 'side') {
    const generated = designFurniture?.desk === proposalDesk;
    const edited = hasPose('desk') || st.variants.desk != null;
    const widths = generated ? [1.1, 0.8] : [1.1];
    for (const width of widths) {
      const desk = livingDesk(current, proposalDesk, windowType, openKitchen, width);
      // Choose the generated size at its initial position, then apply the owner's edits to it.
      const item = desk && (generated ? place('desk', desk, [], [], {prepared:true, ignorePose:true}).item : placed('desk', desk));
      if (!item) continue;
      if (generated && shape && !shape.legacy) {
        const candidate = {...item, key:'fixture:desk'};
        const checking = {...current, layout:{...current.layout, fixtures:[candidate]}};
        if (!optionFits(geometry, checking, [candidate], [], 0.018)) continue;
      }
      current.layout.fixtures = [generated && edited ? placed('desk', desk) : item];
      break;
    }
  }
  // whole-home 3D only (dress): in the single-room editor the sofa stays on its template wall, as it always has
  if (dress && space === '客廳' && shape && !shape.legacy) refitSeating(geometry, current, curated, hasPose);
  const result = finish(current, st, space);
  if (space === '客廳' && [4,6].includes(designFurniture?.tableSeats)) {
    addOpenDining(geometry, result, designFurniture.tableSeats, place, st);
  }
  return result;
}

/**
 * A shaped living room whose template sofa stands in a door's swing (fitToShape → 'door') would lose the sofa: the
 * whole-home 3D drops misfits and the room reads empty. Slide the seating group (sofa, table, lamp, side table, rug,
 * pendant) along its wall, then try the same on the opposite wall (sofa turned to face the room), and keep the first
 * arrangement where the sofa and table fit. Pieces the owner moved, curated sets and rectangle rooms are left alone.
 * On the opposite wall the armchair and plant swap sides too; any companion that still misfits is left out.
 */
function refitSeating(geometry, current, curated, hasPose) {
  const {layout} = current;
  const group = ['sofa','table','lamp','sidetable','rug','pendant'];
  if (!layout.sofa || curated.sofa || curated.table || group.some(hasPose)) return;
  const misfits = result => new Set(fitToShape(geometry, result).map(issue => issue.key));
  if (!fitToShape(geometry, current).some(issue => issue.key === 'sofa' && issue.reason === 'door')) return;
  const {d} = geometry, sofa = layout.sofa, reach = d / 2 - sofa.sz / 2 - 0.05;
  const edge = d / 2 - 0.05;
  const shift = (p, dz, mirror) => p && {...p, x:mirror ? -p.x : p.x, z:Math.max(-edge, Math.min(edge, p.z + dz))};
  const offsets = [0, ...Array.from({length:10}, (_, i) => (i + 1) * 0.15).flatMap(v => [-v, v])];
  for (const mirror of [false, true]) for (const dz of offsets) {
    if ((!mirror && dz === 0) || Math.abs(sofa.z + dz) > reach) continue;
    const moved = Object.fromEntries(group.map(key => [key, shift(layout[key], dz, mirror)]));
    if (mirror) {
      moved.sofa = {...moved.sofa, turn:Math.PI};
      moved.chair = layout.chair && {...layout.chair, x:-layout.chair.x};
      moved.plant = layout.plant && {...layout.plant, x:-layout.plant.x};
    }
    const candidate = {...current, layout:{...layout, ...moved}};
    if (!optionFits(geometry, candidate, [moved.sofa, moved.table].filter(Boolean), [], 0)) continue;
    const bad = misfits(candidate);
    if (bad.has('sofa') || bad.has('table')) continue;
    for (const key of ['lamp','sidetable','chair','plant']) if (bad.has(key)) candidate.layout[key] = null;
    current.layout = candidate.layout;
    return;
  }
}

/**
 * The template shower stands in the back-right corner; in a shaped bath whose door opens near that corner the shower
 * is a 'door' misfit and the whole-home 3D drops it. Try the other free corners (glass turned to face the room) and
 * then smaller trays down to ROOM_MIN.shower; keep the template when nothing fits.
 */
function fitShower(geometry, base, shower, others) {
  const {w, d} = geometry, L = -w / 2, R = w / 2, B = -d / 2, F = d / 2;
  const fits = piece => !others.some(other => floorOverlap(piece, other))
    && !fitToShape(geometry, {...base, layout:{...base.layout, fixtures:[...base.layout.fixtures, piece]}}).some(issue => issue.key === piece.key);
  const keyed = piece => ({...piece, key:'fixture:2'});
  if (fits(keyed(shower))) return shower;
  // world footprints [sx, sz]: square trays first, then 100×75 / 100×70 cm trays that clear a door in the middle of a wall
  const s0 = shower.sx, squares = [s0, 0.85, 0.8, ROOM_MIN.shower].filter((s, i, all) => s <= s0 && all.indexOf(s) === i);
  const trays = [...squares.map(s => [s, s]), [1.0, 0.75], [0.75, 1.0], [1.0, 0.7], [0.7, 1.0]];
  for (const [sx, sz] of trays) {
    const hx = sx / 2 + 0.02, hz = sz / 2 + 0.02;
    // the four corners, then walk-in trays slid along the back and front walls (the glass still faces the room)
    const slides = Array.from({length:Math.max(0, Math.floor((w - 2 * hx) / 0.1))}, (_, i) => R - hx - (i + 1) * 0.1)
      .flatMap(x => [[x, B + hz, 0], [x, F - hz, -Math.PI / 2]]);
    for (const [x, z, ry] of [[R - hx, B + hz, 0], [R - hx, F - hz, -Math.PI / 2], [L + hx, F - hz, Math.PI], [L + hx, B + hz, Math.PI / 2], ...slides]) {
      const piece = {...shower, x, z, sx, sz, ...(ry ? {ry} : {})};
      if (fits(keyed(piece))) return piece;
    }
  }
  return shower;
}

function diningGroup(count, x, z, variant) {
  const width = variant?.sx ?? (count === 6 ? 1.86 : 1.5), depth = variant?.sz ?? 0.9;
  if (width < (count === 6 ? 1.72 : 1.3)) return null;
  const table = {t:'dtable',x,z,sx:width,sz:depth};
  const gaps = count === 6 ? [-0.56,0,0.56] : [-0.37,0.37];
  const chairs = gaps.flatMap(offset => [-1,1].map(side => ({
    t:'dchair', diningSeat:true, x:x+offset, z:z+side*(depth/2+0.25), sx:0.44, sz:0.46,
    ry:side < 0 ? 0 : Math.PI,
  })));
  return {table,chairs};
}

function diningCentres(w,d,{table,chairs},angle) {
  const at = piece => angle ? turnBy(piece,table,angle) : piece;
  const group = furnitureBounds([table,...chairs].map(at));
  const x = (w - (group.maxX-group.minX))/2 - 0.5;
  const z = (d - (group.maxZ-group.minZ))/2 - 0.5;
  if (x < 0 || z < 0) return [];
  const xs = x > 0.011 ? [0,-(x-0.01),x-0.01] : [0];
  const zs = z > 0.011 ? [0,z-0.01,-(z-0.01)] : [0];
  return zs.flatMap(offset => xs.map(x => [x,offset]));
}

function diningPieces({item,companions,followers}, sideboard) {
  return {sofa:null,table:null,chair:null,bed:null,nightA:null,nightB:null,
    lamp:null,sidetable:null,plant:null,sideboard,anchor:item,fixtures:[item,...companions],pendant:followers[0]};
}

function floorOverlap(a,b) {
  const p = furnitureBounds([a]), q = furnitureBounds([b]), epsilon = 1e-6;
  return p.minX < q.maxX-epsilon && p.maxX > q.minX+epsilon && p.minZ < q.maxZ-epsilon && p.maxZ > q.minZ+epsilon;
}

function optionFits({w,d,h,shape,openKitchen}, result, pieces, accessAreas, margin, extra = []) {
  const all = [...pieces,...accessAreas];
  const bounds = furnitureBounds(all);
  if (bounds.minX < -w/2+margin || bounds.maxX > w/2-margin ||
      bounds.minZ < -d/2+margin || bounds.maxZ > d/2-margin) return false;
  const {cabinet,layout,window} = result;
  const {start,end} = roomEntry(d,openKitchen);
  const blockers = [layout.sideboard,...(layout.own ?? []),...(layout.added ?? []),...extra].filter(Boolean);
  if (!layout.noCabinet) blockers.push({x:(cabinet.x0+cabinet.x1)/2,z:-d/2+cabinet.depth/2,sx:cabinet.x1-cabinet.x0,sz:cabinet.depth});
  if (!shape || shape.legacy) {
    blockers.push({x:w/2-0.45,z:(start+end)/2,sx:0.9,sz:end-start});
    if (window.passage) blockers.push({x:(window.x0+window.x1)/2,z:-d/2+0.45,sx:window.x1-window.x0,sz:0.9});
    if (!window.none) for (const piece of pieces) if (piece.h > window.y0 &&
      floorOverlap(piece,{x:(window.x0+window.x1)/2,z:-d/2+0.12,sx:window.x1-window.x0,sz:0.24})) return false;
  }
  if (all.some(item => blockers.some(blocker => floorOverlap(item,blocker)))) return false;
  if (shape && !shape.legacy) {
    const targets = new Set(pieces.map(piece => piece.key));
    const checking = accessAreas.length ? {...result, layout:{...layout,fixtures:[...(layout.fixtures ?? []),
      ...accessAreas.map((area,index) => ({...area,t:'access',key:'access:'+index,h:0}))]}} : result;
    for (let index = 0; index < accessAreas.length; index++) targets.add('access:'+index);
    return fitToShape({w,d,h,shape},checking).every(issue => !targets.has(issue.key));
  }
  return true;
}

function occupiedRoomFurniture(layout) {
  return [layout.sofa, layout.table, layout.chair, layout.bed, ...(layout.fixtures ?? []),
    ...[layout.lamp,layout.sidetable,layout.plant].filter(Boolean).map(piece => ({...piece,sx:0.5,sz:0.5}))].filter(Boolean);
}

function addStorageWall(size, result) {
  const {w,d,h} = size, {layout} = result;
  if (h < 2.18) return;
  const occupied = occupiedRoomFurniture(layout);
  const locations = [
    [w/2-.24,-d/2+.82,0], [w/2-.24,0,0], [-w/2+.24,d/2-.82,Math.PI],
    [-w/2+.86,-d/2+.24,Math.PI/2], [0,-d/2+.24,Math.PI/2], [w/2-.86,d/2-.24,-Math.PI/2],
  ];
  for (const [x,z,turn] of locations) {
    const base = {t:'storageWall',key:'storageWall',x,z,sx:0.42,sz:1.5,h:1.94};
    const storage = turnBy(base,base,turn);
    const front = turnBy({...base,x:x-.51,sx:0.60},base,turn);
    const fixtures = [...(layout.fixtures ?? []),storage];
    if (optionFits(size,{...result,layout:{...layout,fixtures}},[storage],[front],0.018,occupied)) {
      layout.fixtures = fixtures;
      return;
    }
  }
}

function addPetPerch(size, result) {
  const {w,d} = size, {layout} = result;
  const nearWindow = {x:w/2-0.35,z:-d/2+0.55};
  const occupied = occupiedRoomFurniture({...layout,plant:null});
  const plant = layout.plant;
  for (const [at, replacing] of [[plant,true],[nearWindow,false],[{x:-0.10,z:d/2-0.36},false]]) {
    if (!at) continue;
    const perch = {t:'petPerch',key:'petPerch',x:at.x,z:at.z,sx:0.53,sz:0.53,h:1.24};
    const fixtures = [...(layout.fixtures ?? []),perch];
    const blockers = plant && !replacing ? [...occupied,{...plant,sx:0.5,sz:0.5}] : occupied;
    if (optionFits(size,{...result,layout:{...layout,fixtures}},[perch],[],0.06,blockers)) {
      layout.fixtures = fixtures;
      if (replacing) layout.plant = null;
      return;
    }
  }
}

function addOpenDining(size, result, count, place, state) {
  const {w,d} = size, layout = result.layout;
  const existing = layout.fixtures ?? [];
  const variant = state.variants.dtable;
  const centre = diningGroup(count,0,0,variant);
  if (!centre) return;
  // An explicitly requested dining group outranks untweaked sample accents. Keep pieces the owner has edited.
  const removable = ['chair','table','plant','sidetable'].filter(key =>
    layout[key] && !layout[key].curated && !state.positions[key] && state.rotations[key] == null && state.variants[key] == null);
  for (const cleared of [[],removable]) {
    const background = {...layout,...Object.fromEntries(cleared.map(key => [key,null]))};
    const occupied = occupiedRoomFurniture(background);
    for (const angle of [0, Math.PI / 2]) {
      const locations = [[w*.18,d*.2],[w*.15,-d*.1],[0,d*.25],...diningCentres(w,d,centre,angle)];
      for (const [x,z] of locations) {
        const meal = diningGroup(count,x,z,variant);
        const align = piece => angle ? turnBy(piece,meal.table,angle) : piece;
        const placement = ignorePose => place('dtable',align(meal.table),meal.chairs.map(align),[],{prepared:true,ignorePose});
        const groupFrom = ({item,companions}) => [item,...companions].map((piece,i) => ({
          ...piece,key:i ? 'dchair:'+(i-1) : 'dtable',
        }));
        const placed = placement(true);
        if (!placed.item) return;
        const group = groupFrom(placed);
        const proposed = {...result,layout:{...background,fixtures:[...existing,...group]}};
        if (optionFits(size,proposed,group,[],0.48,occupied)) {
          const edited = groupFrom(placement(false));
          for (const key of cleared) layout[key] = null;
          layout.fixtures = [...existing,...edited];
          layout.anchor = edited[0];
          return;
        }
      }
    }
    if (!removable.length) return;
  }
}

/** Draw frozen v2 placements; only the room shell uses the procedural layout. */
export function layoutFromPlacements(size, catalog) {
  const { edits, dragPositions, curatedItems, positions, removed, ...bare } = size;
  const shell = roomLayout({ ...bare, edits: null });
  return placementsLayout(size, shell, catalog);
}

/**
 * #183 room dressing for the whole-home 3D (shaped rooms, size.dress): the template leaves bedrooms
 * without a wardrobe, living rooms without a TV, studies without shelves and short kitchens without a fridge, so the
 * home reads empty. Each piece takes a free stretch of real wall (IKEA sizes) where fitToShape and the room's other
 * pieces allow; nothing is added when no wall is free. Pieces are drawn facing +x with their back on the left wall,
 * and `turn` puts them on the other walls (R: π, B: −π/2, F: π/2), so sx/sz below are the footprint as it stands.
 */
const DRESSING = {
  臥室: [{t:'wardrobe', depth:0.6, widths:[1.5, 1.0], walls:['R','F','B'], clear:0.7}],
  客廳: [{t:'tvunit', depth:0.42, widths:[1.8, 1.2], walls:'facing', clear:0.9}],
  書房: [{t:'bookshelf', depth:0.3, widths:[1.6, 0.8], walls:['B','F','R','L'], clear:0.6}],
  廚房: [{t:'fridge', depth:0.72, widths:[0.7], walls:['B','F','R'], clear:0.7, near:'L', unless:'fridge'}],
};
function dressRoom(size, result) {
  const plan = DRESSING[size.space];
  if (!plan) return;
  const {w, d} = result.room, geometry = {w, d, h:result.room.h, shape:size.shape};
  const {layout} = result;
  for (const item of plan) {
    if (item.unless && (layout.fixtures ?? []).some(f => f.t === item.unless)) continue;
    const sofa = layout.sofa;
    const walls = item.walls === 'facing' ? (!sofa ? ['R','L','F','B'] : Math.abs(sofa.turn ?? 0) > 1 ? ['L','R'] : ['R','L']) : item.walls;
    const target = item.walls === 'facing' && sofa ? sofa.z : null;
    const piece = wallSpot(geometry, result, item, walls, target);
    if (piece) layout.fixtures = [...(layout.fixtures ?? []), piece];
  }
  if (size.space === '客廳') lampBySofa(geometry, result);
}
/** A living room whose floor lamp was left out (or stands in a door's swing) gets one beside an end of the sofa. */
function lampBySofa(geometry, result) {
  const {layout} = result, sofa = layout.sofa;
  const bad = r => new Set(fitToShape(geometry, r).map(issue => issue.key));
  if (!sofa || (layout.lamp && !bad(result).has('lamp'))) return;
  const size = POINT_SIZE_LAMP, others = [...occupiedRoomFurniture({...layout, lamp:null}), ...(layout.fixtures ?? [])]
    .filter(p => p && !p.hanging && p.t !== 'upper' && p.t !== 'access');
  const back = Math.abs(sofa.turn ?? 0) > 1 ? 1 : -1, ends = [0, 0.3, 0.6].flatMap(gap => [1, -1].map(s => sofa.z + s * (sofa.sz / 2 + size / 2 + 0.04 + gap)));
  for (const z of ends) for (const dx of [0, 0.25, 0.5]) {
    const lamp = {x:sofa.x - back * (dx - (sofa.sx / 2 - size / 2 - 0.02)), z, sx:size, sz:size};
    if (others.some(p => floorOverlap(lamp, p))) continue;
    const candidate = {...result, layout:{...layout, lamp}};
    if (bad(candidate).has('lamp')) continue;
    layout.lamp = lamp;
    return;
  }
  if (layout.lamp) layout.lamp = null;
}
const POINT_SIZE_LAMP = 0.44;
function wallSpot(geometry, result, {t, depth, widths, clear, near}, walls, target) {
  const {w, d} = geometry, {layout, cabinet} = result;
  const occupied = [...occupiedRoomFurniture(layout), layout.sideboard, layout.nightA, layout.nightB,
    !layout.noCabinet && cabinet && {x:(cabinet.x0 + cabinet.x1) / 2, z:-d / 2 + cabinet.depth / 2, sx:cabinet.x1 - cabinet.x0, sz:cabinet.depth}]
    .filter(Boolean).filter(p => !p.hanging && p.t !== 'upper');
  const key = `${t}:dress`;
  for (const width of widths) for (const wall of walls) {
    const side = wall === 'L' || wall === 'R', along = side ? d : w;
    if (width > along - 0.2) continue;
    const limit = along / 2 - width / 2 - 0.05, steps = [];
    for (let v = -limit; v <= limit + 1e-9; v += 0.1) steps.push(v);
    // try the spot nearest the goal first: the sofa's z for a TV, the counter's end for a fridge, else mid-wall
    const goal = side ? target ?? 0 : near === 'L' ? -w / 2 : near === 'R' ? w / 2 : 0;
    steps.sort((a, b) => Math.abs(a - goal) - Math.abs(b - goal));
    for (const v of steps) {
      const piece = wall === 'L' ? {x:-w / 2 + depth / 2 + 0.01, z:v, sx:depth, sz:width, turn:0}
        : wall === 'R' ? {x:w / 2 - depth / 2 - 0.01, z:v, sx:depth, sz:width, turn:Math.PI}
        : wall === 'B' ? {x:v, z:-d / 2 + depth / 2 + 0.01, sx:width, sz:depth, turn:-Math.PI / 2}
        : {x:v, z:d / 2 - depth / 2 - 0.01, sx:width, sz:depth, turn:Math.PI / 2};
      const front = wall === 'L' ? {x:piece.x + depth / 2 + clear / 2, z:v, sx:clear, sz:width}
        : wall === 'R' ? {x:piece.x - depth / 2 - clear / 2, z:v, sx:clear, sz:width}
        : wall === 'B' ? {x:v, z:piece.z + depth / 2 + clear / 2, sx:width, sz:clear}
        : {x:v, z:piece.z - depth / 2 - clear / 2, sx:width, sz:clear};
      if (occupied.some(p => floorOverlap(piece, p) || floorOverlap(front, p))) continue;
      const candidate = {t, ...piece, key};
      const checking = {...result, layout:{...layout, fixtures:[...(layout.fixtures ?? []), candidate,
        {...front, t:'access', key:'access:dress', h:0}]}};
      // the piece must fit the real walls; the space in front of it only has to be inside the room (a door may open into it)
      if (fitToShape(geometry, checking).some(issue => issue.key === key || (issue.key === 'access:dress' && issue.reason !== 'door'))) continue;
      return {t, ...piece, key:t};
    }
  }
  return null;
}

export function roomLayout(size) {
  if (size.edits?.v === 2) return layoutFromPlacements(size, size.catalog);
  const geometry = roomLayoutBase(size);
  const options = size.designFurniture;
  if (options?.storageWall === true && ['客廳','書房','儲藏室'].includes(size.space)) addStorageWall(size,geometry);
  if (options?.petPerch === true && size.space === '客廳') addPetPerch(size,geometry);
  // the whole-home 3D asks for it (size.dress); the single-room editor keeps its own pieces until the owner adds more
  if (size.dress && size.shape && !size.shape.legacy && !size.roomRef) dressRoom(size, geometry);
  const registered = Object.hasOwn(roomRegistry, size.roomRef) && roomRegistry[size.roomRef];
  if (registered) {
    geometry.shell = registered.layout;
    const layout = geometry.layout;
    layout.noCabinet = layout.noCurtain = true;
    layout.sideboard = null;
    for (const [key, { item }] of movableObjects(layout)) {
      if (!item.curated && !fitsRoomShell(geometry.shell, item, key === 'rug') && !size.dragPositions?.[key]) layout[key] = null;
    }
  }
  if (size.dragPositions) {
    const { layout } = geometry;
    for (const [key] of movableObjects(layout)) {
      const position = size.dragPositions[key];
      if (!position) continue;
      const item = movableObjects(layout).get(key)?.item;
      if (item) {
        if (key.startsWith('fixture:')) {
          const index = Number(key.slice('fixture:'.length)), fixture = layout.fixtures[index];
          layout.fixtures[index] = { ...fixture, x: position.x, z: position.z };
          if (layout.anchor === fixture) layout.anchor = layout.fixtures[index];
        } else layout[key] = { ...item, x: position.x, z: position.z };
      }
    }
  }
  return geometry;
}

function livingDesk({room:{w,d}, window, cabinet, layout}, placement, windowType, openKitchen, width) {
  const byWindow = placement === 'window';
  if (byWindow && (!windowType || window.none || window.passage || window.x1 - window.x0 < width)) return null;
  const desk = byWindow
    ? {t:'desk', x:(window.x0 + window.x1) / 2, z:-d / 2 + 0.76, sx:width, sz:0.54}
    : {t:'desk', x:w / 2 - 0.52, z:-d / 2 + 0.91, sx:0.54, sz:width};
  const occupied = byWindow ? {...desk,z:desk.z + .14,sz:desk.sz + .28}
    : {...desk,x:desk.x - .26,sx:desk.sx + .52};
  const {start,end} = roomEntry(d, openKitchen);
  const passageClearance = 0.9;
  const passage = window.passage && {x:(window.x0+window.x1)/2,z:-d/2+passageClearance/2,
    sx:window.x1-window.x0,sz:passageClearance};
  const blockers = [
    passage,layout.sofa,layout.table,layout.chair,layout.sideboard,
    ...[layout.lamp,layout.sidetable,layout.plant].filter(Boolean).map(piece => ({...piece,sx:.44,sz:.44})),
    {x:(cabinet.x0+cabinet.x1)/2,z:-d/2+cabinet.depth/2,sx:cabinet.x1-cabinet.x0,sz:cabinet.depth},
    {x:w/2-.55,z:(start+end)/2,sx:1.1,sz:end-start+.28},
  ].filter(Boolean);
  const {minX,maxX,minZ,maxZ} = furnitureBounds([occupied]);
  if (minX < -w/2+.1 || maxX > w/2-.1 || minZ < -d/2+.1 || maxZ > d/2-.1) return null;
  return blockers.some(piece => Math.abs(piece.x-occupied.x) < (piece.sx+occupied.sx)/2+.08
    && Math.abs(piece.z-occupied.z) < (piece.sz+occupied.sz)/2+.08) ? null : desk;
}

const QUARTER = Math.PI / 2;
/** Absolute rotation (radians) → number of quarter turns 0..3. */
export function quarter(ry) {
  const q = Math.round((Number(ry) || 0) / QUARTER);
  return ((q % 4) + 4) % 4;
}
/**
 * Turn `p` about `centre` by q quarter turns, using the same convention as three.js `rotation.y`
 * (x' = x cos + z sin, z' = -x sin + z cos). The footprint swaps on odd turns; `turn` accumulates radians.
 */
export function turnAbout(p, centre, q) {
  const a = q * QUARTER, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a));
  const dx = p.x - centre.x, dz = p.z - centre.z;
  const out = { ...p, x: centre.x + dx * c + dz * s, z: centre.z - dx * s + dz * c, turn: ((p.turn ?? 0) + a) % (2 * Math.PI) };
  if (q % 2 && p.sx != null) { out.sx = p.sz; out.sz = p.sx; }
  return out;
}
/** Any angle in [0, 2π). */
export const normAngle = (a) => { const t = (Number(a) || 0) % (2 * Math.PI); const n = t < 0 ? t + 2 * Math.PI : t; return Math.abs(n - 2 * Math.PI) < 1e-9 ? 0 : n; };
/** True when an angle is (close to) a multiple of 90°. */
export const isQuarter = (a) => Math.abs(normAngle(a) / QUARTER - Math.round(normAngle(a) / QUARTER)) < 1e-6;
/**
 * Turn `p` about `centre` by any angle (radians, three.js rotation.y sense). `turn` keeps the exact angle; sx/sz stay
 * the base footprint swapped for the nearest quarter turn, so models are built from them and collisions use the rotated rectangle.
 */
export function turnBy(p, centre, a) {
  const c = Math.cos(a), s = Math.sin(a), dx = p.x - centre.x, dz = p.z - centre.z;
  const was = p.turn ?? 0, now = normAngle(was + a);
  const out = { ...p, x: centre.x + dx * c + dz * s, z: centre.z - dx * s + dz * c, turn: now };
  if ((quarter(was) - quarter(now)) % 2 && p.sx != null) { out.sx = p.sz; out.sz = p.sx; }
  return out;
}
/** Half extents along x and z of a piece as it actually stands (rotated rectangle's bounding box). */
export function halfExtents(p) {
  if (!p.turn || isQuarter(p.turn)) return [p.sx / 2, p.sz / 2];
  const odd = quarter(p.turn) % 2, bx = odd ? p.sz : p.sx, bz = odd ? p.sx : p.sz, c = Math.abs(Math.cos(p.turn)), s = Math.abs(Math.sin(p.turn));
  return [(bx * c + bz * s) / 2, (bx * s + bz * c) / 2];
}

/** Normalised edit state that roomLayout understands. Accepts the legacy removed/positions arguments too. */
function layoutEdits(edits, removed, positions) {
  const e = edits ?? {};
  return {
    removed: new Set([...(removed ?? []), ...(e.removed ?? [])]),
    positions: { ...(positions ?? {}), ...(e.positions ?? {}) },
    rotations: { ...(e.rotations ?? {}) },
    variants: { ...(e.variants ?? {}) },
    materials: { ...(e.materials ?? {}) },
    own: e.own ?? [],
    added: e.added ?? [],
    locked: new Set(e.locked ?? []),
    hidden: new Set(e.hidden ?? []),
    sizes: { ...(e.sizes ?? {}) },
  };
}

/** Tag every piece with its edit key and append the homeowner's own and added pieces. */
function finish(result, st, space) {
  const { layout, room } = result;
  const L = -room.w / 2, R = room.w / 2, B = -room.d / 2, F = room.d / 2;
  // Resized loose pieces (the rug): keep the centre, slide back inside the walls. The bed's sizes are variants (sized()).
  for (const [key, size] of Object.entries(st.sizes)) {
    const p = layout[key];
    if (!p || p.curated || key === 'bed' || !(size?.w > 0 && size?.d > 0)) continue;   // a catalogue product keeps its own size
    const odd = quarter(p.turn ?? 0) % 2, sx = odd ? size.d : size.w, sz = odd ? size.w : size.d;
    const fit = (c, s, lo, hi) => (s >= hi - lo ? (lo + hi) / 2 : clamp(c, lo + s / 2, hi - s / 2));
    layout[key] = { ...p, sx, sz, x: fit(p.x, sx, L, R), z: fit(p.z, sz, B, F) };
  }
  // A rug the homeowner moved, turned, swapped or recoloured but did not size keeps the size its group gave it, rounded
  // down to the catalogue's step, as v2 stores an edited rug (room-convert.js sizeFor): both formats draw the same rug
  // (#195). A size the homeowner set stays as set; converting reports its rounding (size_snapped).
  const rug = layout.rug, range = RESIZE.rug;
  if (rug && !rug.curated && range && !Object.hasOwn(st.sizes, 'rug') && [st.positions, st.rotations, st.variants, st.materials].some((o) => Object.hasOwn(o, 'rug'))) {
    const mm = (m) => Math.round(m * 1000), lo = mm(range.min), hi = mm(range.max), step = mm(range.step);
    const down = (m) => (lo + Math.floor((Math.min(hi, Math.max(lo, mm(m))) - lo) / step) * step) / 1000;
    layout.rug = { ...rug, sx: down(rug.sx), sz: down(rug.sz) };
  }
  const flags = (key) => ({ ...(st.locked.has(key) ? { locked: true } : {}), ...(st.hidden.has(key) ? { hidden: true } : {}) });
  for (const key of ['sofa', 'table', 'chair', 'rug', 'sideboard', 'lamp', 'sidetable', 'plant', 'pendant', 'bed', 'nightA', 'nightB']) {
    if (layout[key] && !layout[key].curated) layout[key] = { ...layout[key], key, ...flags(key) };
  }
  const seen = {};
  if (layout.fixtures) layout.fixtures = layout.fixtures.map((f) => {
    const n = seen[f.t] = (seen[f.t] ?? -1) + 1;
    const key = f.t === 'dchair' || n ? `${f.t}:${n}` : f.t;
    return { ...f, key, ...flags(key) };
  });
  if (layout.anchor) layout.anchor = layout.fixtures?.find((f) => f.t === layout.anchor.t) ?? layout.anchor;
  const free = (key, piece) => {
    if (st.removed.has(key)) return null;
    const a = st.rotations[key] ?? 0;
    let p = a ? turnBy(piece, piece, a) : piece;
    const at = st.positions[key];
    const [hx, hz] = halfExtents(p);
    const x = clamp(at?.x ?? p.x, L + hx, R - hx), z = clamp(at?.z ?? p.z, B + hz, F - hz);
    return { ...p, x, z, key, ...(st.locked.has(key) ? { locked: true } : {}), ...(st.hidden.has(key) ? { hidden: true } : {}) };
  };
  const own = st.own.map((o) => free(`own:${o.id}`, { t: 'own', id: o.id, x: o.x ?? 0, z: o.z ?? 0, sx: o.w / 100, sz: o.d / 100, h: o.h / 100, own: true, label: o.label ?? '屋主自備' })).filter(Boolean);
  const added = st.added.map((a) => free(`added:${a.id}`, { t: a.model ? 'lib' : a.item, id: a.id, x: a.x ?? 0, z: a.z ?? 0, sx: a.sx, sz: a.sz, h: a.h, label: a.label,
    ...(a.model ? { model: a.model } : {}), ...(a.tint ? { tint: a.tint } : {}), ...(a.material ? { material: a.material } : {}) })).filter(Boolean);
  // Only present when there is something in them, so code that walks every layout entry keeps working.
  if (own.length) layout.own = own;
  if (added.length) layout.added = added;
  result.space = space;
  return result;
}


const movableLabels = { sofa: '沙發', table: '茶几', chair: '單椅', bed: '床', nightA: '床頭櫃', nightB: '床頭櫃', rug: '地毯', lamp: '立燈', sidetable: '邊几', plant: '盆栽' };
const movableFixtures = { dtable: '餐桌', dchair: '椅子', desk: '書桌', fridge: '冰箱' };
const smallFootprints = { lamp: 0.44, sidetable: 0.46, plant: 0.5 };
export function movableObjects(layout) {
  const objects = new Map();
  for (const [key, label] of Object.entries(movableLabels)) {
    const item = layout[key]; if (!item) continue;
    const span = smallFootprints[key]; objects.set(key, { label, item: span ? { ...item, sx: span, sz: span } : item });
  }
  (layout.fixtures ?? []).forEach((item, index) => {
    const key = `fixture:${index}`;
    const label = movableFixtures[item.t]; if (label) objects.set(key, { label, item });
  });
  (layout.own ?? []).forEach(item => objects.set(item.key, { label: item.label ?? '屋主自備', item }));
  (layout.added ?? []).forEach(item => objects.set(item.key, { label: item.label ?? '新增家具', item }));
  return objects;
}
export function canDropObject(geometry, key, position) {
  const { room, layout, cabinet } = geometry, objects = movableObjects(layout), object = objects.get(key);
  if (!object || !Number.isFinite(position.x) || !Number.isFinite(position.z)) return false;
  const target = { ...object.item, x: position.x, z: position.z }, margin = 1e-8;
  if (Math.abs(target.x) + target.sx / 2 > room.w / 2 + margin || Math.abs(target.z) + target.sz / 2 > room.d / 2 + margin) return false;
  if (geometry.shell && !fitsRoomShell(geometry.shell, target, key === 'rug')) return false;
  if (key === 'rug') return true;
  const entry = roomEntry(room.d);
  const fixed = [geometry.shell ? null : { x: room.w / 2 - 0.45, z: (entry.start + entry.end) / 2, sx: 0.9, sz: entry.end - entry.start }, layout.sideboard,
    ...(layout.fixtures ?? []).filter(item => item.t !== 'upper' && !Object.hasOwn(movableFixtures, item.t))];
  if (!layout.noCabinet) fixed.push({ x: (cabinet.x0 + cabinet.x1) / 2, z: -room.d / 2 + cabinet.depth / 2, sx: cabinet.x1 - cabinet.x0, sz: cabinet.depth });
  const others = [...objects].filter(([id]) => id !== key && id !== 'rug').map(([, other]) => other.item);
  return ![...fixed, ...others].filter(Boolean).some(item => Math.abs(item.x - target.x) < (item.sx + target.sx) / 2 - margin && Math.abs(item.z - target.z) < (item.sz + target.sz) / 2 - margin);
}

export function movableRoomFurniture(layout) {
  const anchor = (t) => (layout.anchor?.t === t ? layout.anchor : t === 'desk' ? layout.fixtures?.find((f) => f.t === 'desk') ?? null : null);
  const chairs = layout.fixtures?.filter(item => item.t === 'dchair');
  return [
    ['sofa', '沙發', layout.sofa],
    ['chair', '單椅', layout.chair],
    ['table', '茶几', layout.table],
    ['bed', layout.bed?.bunk ? '上下舖' : '床', layout.bed, [layout.nightA, layout.nightB].filter(Boolean)],
    ['desk', '書桌', anchor('desk'), chairs?.filter(item => !item.diningSeat)],
    ['dtable', '餐桌', anchor('dtable'), chairs?.filter(item => item.diningSeat || !anchor('desk'))],
    ['sideboard', '低櫃', layout.sideboard],
    ...(layout.own ?? []).map((piece) => [piece.key, piece.label ?? '屋主自備', piece]),
    ...(layout.added ?? []).map((piece) => [piece.key, piece.label, piece]),
  ].filter(([, , item]) => item);
}

export function furnitureBounds(items) {
  const pieces = items.filter(Boolean).map((item) => [item, item.sx == null ? [0, 0] : halfExtents(item)]);
  return {
    minX:Math.min(...pieces.map(([item, [hx]]) => item.x - hx)), maxX:Math.max(...pieces.map(([item, [hx]]) => item.x + hx)),
    minZ:Math.min(...pieces.map(([item, [, hz]]) => item.z - hz)), maxZ:Math.max(...pieces.map(([item, [, hz]]) => item.z + hz)),
  };
}

// Position along the right wall, in metres from the room centre.
export function roomEntry(d, openKitchen = false) {
  const end = d / 2 - 0.24;
  return openKitchen ? {start:-d * 0.22, end:d * 0.38} : {start:end - 0.9, end};
}

/* ---------- the frame of a HomeModel room (import-design.md §5.2a; shared with the 3D view) ---------- */
// A shaped room is laid out in its frame: a rectangle inside the room polygon, centred at `origin` (HomeModel global
// [x, z]), turned by `rotation` (radians, the same sense as three.js rotation.y and turnBy: x' = x·cos a + z·sin a,
// z' = −x·sin a + z·cos a) and, with `mirror`, reflected in the frame (x → −x). Furniture positions and angles in a
// RoomState are frame values, so the edit commands do not change.

/** HomeModel global [x, z] → frame [x, z]: subtract origin, turn by −rotation, then mirror. */
export function toFrame([x, z], { origin = [0, 0], rotation = 0, mirror = false } = {}) {
  const dx = x - origin[0], dz = z - origin[1], c = Math.cos(-rotation), s = Math.sin(-rotation);
  const fx = dx * c + dz * s, fz = -dx * s + dz * c;
  return [mirror ? -fx : fx, fz];
}
/** Frame [x, z] → HomeModel global [x, z]: mirror, turn by +rotation, then add origin. */
export function fromFrame([x, z], { origin = [0, 0], rotation = 0, mirror = false } = {}) {
  const fx = mirror ? -x : x, c = Math.cos(rotation), s = Math.sin(rotation);
  return [fx * c + z * s + origin[0], -fx * s + z * c + origin[1]];
}
/** A piece's angle: global ry → frame ry, and back (mirroring reverses the turn). */
export const ryToFrame = (ry, { rotation = 0, mirror = false } = {}) => (mirror ? -(ry - rotation) : ry - rotation);
export const ryFromFrame = (ry, { rotation = 0, mirror = false } = {}) => (mirror ? -ry : ry) + rotation;
