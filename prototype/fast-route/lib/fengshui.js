// Feng shui form rules (形勢) judged from the shared room geometry.
// Traditional/folk references only: never a safety or code finding. Pure functions, metres.
import { furnitureBounds, roomEntry } from './layout.js';

/** Basis shown with every finding: these rules are folk consensus, not checked classical text. */
export const FORM_SOURCE = '風水形勢・民間通說（待覆核）';

/** How deep the pillow end of the bed is (metres from the headboard). */
const PILLOW_DEPTH = 0.6;
/** How far from the window wall still counts as "next to the window". */
const WINDOW_REACH = 0.5;
/** Gap kept between the bed and the door's centre line when suggesting a move. */
const DOOR_MARGIN = 0.1;

const overlaps = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0) > 0;

/**
 * 床尾對門: in the bedroom layout the headboard is on the left wall, so the foot of the bed faces the
 * right wall, where the room's door is. The foot "faces the door" when the door's centre line runs
 * into the bed. Suggests sliding the bed (with its bedside tables) back until the line clears it.
 * @param {{room:{w:number,d:number}, layout:object}} geometry roomLayout() output
 * @param {{openKitchen?:boolean}} [options]
 */
export function bedFootDoor({room, cabinet, layout}, {openKitchen = false} = {}) {
  const bed = layout.bed;
  if (!bed) return null;
  const {start, end} = roomEntry(room.d, openKitchen);
  const doorLine = (start + end) / 2;
  const facing = doorLine > bed.z - bed.sz / 2 && doorLine < bed.z + bed.sz / 2;
  if (!facing) return {id:'bed-foot', name:'床尾對門', status:'沒問題', detail:'依平面圖上的門（示意位置），床尾沒有正對房門。'};

  // Slide toward the back wall (smaller z); stop at the wall, or at the wardrobe if it is behind the bed.
  const group = furnitureBounds([bed, layout.nightA, layout.nightB]);
  const shift = group.maxZ - (doorLine - DOOR_MARGIN);
  const behindBed = cabinet && !layout.noCabinet && overlaps(group.minX, group.maxX, cabinet.x0, cabinet.x1);
  const stop = -room.d / 2 + (behindBed ? cabinet.depth : 0);
  const move = group.minZ - shift >= stop ? {key:'bed', x:bed.x, z:Math.round((bed.z - shift) * 100) / 100} : null;
  return {id:'bed-foot', name:'床尾對門', status:'要處理',
    detail:'依平面圖上的門（示意位置），從房門走進來會直接對到床尾（俗稱沖床）。實際上開門的動靜和光線也會直接落在床上。',
    advice:move ? '床往後牆移 ' + Math.round(shift * 100) + ' 公分，讓床尾避開門' : '床移出門的直線，或在門和床之間加屏風',
    move};
}

/**
 * 床頭靠窗: the headboard itself is always on the left wall here, so the check is whether the window
 * (or an open passage) sits right beside the pillow end of the bed.
 * @param {{room:{w:number,d:number}, window:object, layout:object}} geometry roomLayout() output
 */
export function bedHeadWindow({room, window, layout}) {
  const bed = layout.bed;
  if (!bed) return null;
  const base = {id:'bed-head', name:'床頭靠窗'};
  if (window.none) return {...base, status:'沒問題', detail:'這個空間沒有窗。'};
  const opening = window.passage ? '開口' : '窗';
  const head = bed.x - bed.sx / 2;
  const back = -room.d / 2;
  // Measure from the bed together with its bedside tables: when they stand against the window wall,
  // the pillows are beside the window even though the mattress edge is ~0.5 m away.
  const group = furnitureBounds([bed, layout.nightA, layout.nightB]);
  const nearWindow = overlaps(head, head + PILLOW_DEPTH, window.x0, window.x1)
    && group.minZ < back + WINDOW_REACH;
  if (!nearWindow) return {...base, status:'沒問題', detail:'床頭旁邊沒有' + opening + '。'};
  return {...base, status:'要處理',
    detail:'床頭旁邊就是' + opening + '，傳統認為床頭要有實牆當「靠山」。實際上靠窗也容易受西曬、噪音和冷風影響。',
    advice:'床往前移，讓床頭離開' + opening + '邊；不行的話加床頭板或雙層窗簾'};
}

/** All form findings for one bedroom, in display order. */
export function bedroomFindings(geometry, options) {
  return [bedHeadWindow(geometry), bedFootDoor(geometry, options)].filter(Boolean)
    .map(finding => ({source:FORM_SOURCE, ...finding}));
}
