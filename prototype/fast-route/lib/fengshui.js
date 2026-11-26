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
/** How much solid back wall the wealth corner needs before a window starts. */
const WALL_BACKING = 0.6;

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
  const foot = {x:bed.x + bed.sx / 2, z:facing ? doorLine : bed.z};
  const mark = {...foot, from:{x:room.w / 2, z:doorLine}};
  if (!facing) return {id:'bed-foot', name:'床尾對門', status:'沒問題', detail:'依平面圖上的門（示意位置），床尾沒有正對房門。', mark};

  // Slide toward the back wall (smaller z); stop at the wall, or at the wardrobe if it is behind the bed.
  const group = furnitureBounds([bed, layout.nightA, layout.nightB]);
  const shift = group.maxZ - (doorLine - DOOR_MARGIN);
  const behindBed = cabinet && !layout.noCabinet && overlaps(group.minX, group.maxX, cabinet.x0, cabinet.x1);
  const stop = -room.d / 2 + (behindBed ? cabinet.depth : 0);
  const move = group.minZ - shift >= stop ? {key:'bed', x:bed.x, z:Math.round((bed.z - shift) * 100) / 100} : null;
  return {id:'bed-foot', name:'床尾對門', status:'要處理',
    detail:'依平面圖上的門（示意位置），從房門走進來會直接對到床尾（俗稱沖床）。實際上開門的動靜和光線也會直接落在床上。',
    advice:move ? '床往後牆移 ' + Math.round(shift * 100) + ' 公分，讓床尾避開門' : '床移出門的直線，或在門和床之間加屏風',
    move, mark};
}

/**
 * 床頭靠窗: the headboard itself is always on the left wall here, so the check is whether the window
 * (or an open passage) sits right beside the pillow end of the bed.
 * @param {{room:{w:number,d:number}, window:object, layout:object}} geometry roomLayout() output
 */
export function bedHeadWindow({room, window, layout}) {
  const bed = layout.bed;
  if (!bed) return null;
  const base = {id:'bed-head', name:'床頭靠窗', mark:{x:bed.x - bed.sx / 2 + 0.3, z:bed.z - bed.sz / 2 + 0.3}};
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

/**
 * 開門見馬桶: the bathroom door is on the right wall and the toilet stands against the left wall, so the
 * toilet faces the door when the door's centre line runs into it. Fixtures are not movable in the
 * editor, so this only gives advice.
 * @param {{room:{w:number,d:number}, layout:object}} geometry roomLayout() output for 衛浴
 */
export function toiletFacingDoor({room, layout}) {
  const toilet = layout.fixtures?.find(item => item.t === 'toilet');
  if (!toilet) return null;
  const {start, end} = roomEntry(room.d);
  const doorLine = (start + end) / 2;
  const facing = doorLine > toilet.z - toilet.sz / 2 && doorLine < toilet.z + toilet.sz / 2;
  const base = {id:'toilet-door', name:'開門見馬桶',
    mark:{x:toilet.x, z:facing ? doorLine : toilet.z, from:{x:room.w / 2, z:doorLine}}};
  if (!facing) return {...base, status:'沒問題', detail:'依平面圖上的門（示意位置），一開門不會正對馬桶。'};
  return {...base, status:'要處理',
    detail:'依平面圖上的門（示意位置），一開門就正對馬桶。傳統說穢氣直衝出門。實際上門沒關好時，從外面一眼看到馬桶，隱私差。',
    advice:'門口加門簾或改拉門，平時關門；重新配管時可讓馬桶避開門的直線'};
}

/**
 * 明財位: the corner diagonal from the door. The door is near the front of the right wall, so the
 * corner is the back-left one. It needs a solid wall behind it ("靠山"); a window or opening there
 * fails. Clutter is not in the geometry, so the text reminds instead.
 * @param {{room:{w:number,d:number}, window:object}} geometry roomLayout() output
 */
export function wealthCorner({room, window}) {
  const left = -room.w / 2, back = -room.d / 2;
  const base = {id:'wealth', name:'明財位', mark:{x:left + 0.35, z:back + 0.35}};
  const opening = window.passage ? '開口' : '窗';
  if (!window.none && window.x0 < left + WALL_BACKING) return {...base, status:'要處理',
    detail:'財位在進門斜對角（左後角），但旁邊就是' + opening + '，沒有實牆當「靠山」。實際上靠窗的角落也比較難擺櫃子或大型植物。',
    advice:'財位改在' + opening + '邊加矮櫃或高櫃補出實牆，並保持整潔'};
  return {...base, status:'沒問題',
    detail:'財位在進門斜對角（左後角，圖上標示處），背後是實牆。保持整潔、不堆雜物即可。'};
}
const SPACE_RULES = {
  臥室:(geometry, options) => [bedHeadWindow(geometry), bedFootDoor(geometry, options)],
  衛浴:geometry => [toiletFacingDoor(geometry)],
  客廳:geometry => [wealthCorner(geometry)],
};
/** Whether one kind of space has geometry rules (others fall back to asking). */
export const hasSpaceRules = kind => kind in SPACE_RULES;

/** All form findings for one space, in display order. Each may carry `mark` (where to pin it on the plan). */
export function spaceFindings(kind, geometry, options) {
  return (SPACE_RULES[kind]?.(geometry, options) ?? []).filter(Boolean)
    .map(finding => ({source:FORM_SOURCE, ...finding}));
}

/** All form findings for one bedroom, in display order. */
export const bedroomFindings = (geometry, options) => spaceFindings('臥室', geometry, options);

/*
 * Whole-home layout rules (大格局). The home plan only knows room names and sizes, not where doors are
 * or which rooms touch, so each rule asks the owner yes/no questions. When plan reading can supply
 * door positions, the same rules can be fed answers from geometry instead.
 * Each question names which answer is the bad one (`bad`). A rule with a `remedy` can be cleared by
 * the matching edit; rules without one only give advice (moving a bathroom is not a design edit).
 */
export const HOME_RULES = [
  {id:'stove', name:'開門見灶', where:'大門 → 廚房', remedy:'screen', advice:'玄關加屏風櫃',
    questions:[{key:'stove', text:'站在大門口，看得到爐子嗎？', bad:true}],
    bad:'從大門看得到爐火。傳統說廚房是「財庫」，一進門就看到等於財庫外露。實際上油煙和熱氣也會直接衝向入口。',
    ok:'從大門看不到爐子。', fixed:'已加屏風櫃擋住視線。'},
  {id:'hall', name:'穿堂煞', where:'大門 → 落地窗', remedy:'screen', advice:'玄關加屏風櫃，擋住直線',
    questions:[{key:'hall', text:'從大門往裡看，能一路看到落地窗或後門，中間沒有東西擋嗎？', bad:true}],
    bad:'大門和落地窗（或後門）在一直線上。傳統說氣直進直出、聚不住。實際上從門外一眼看穿室內，隱私差，穿堂風也讓冷氣容易流失。',
    ok:'大門和落地窗之間有東西擋，不是一直線。', fixed:'已加屏風櫃擋住直線。'},
  {id:'toilet', name:'開門見廁', where:'大門 → 衛浴', remedy:'curtain', advice:'廁所門加門簾，平時關門',
    questions:[{key:'toilet', text:'站在大門口，看得到廁所門嗎？', bad:true}],
    bad:'從大門看得到廁所門。傳統說廁所是穢氣最重的地方，不宜一進門就看到。實際上異味、濕氣和沖水聲也會傳到入口。',
    ok:'從大門看不到廁所門。', fixed:'已加門簾擋住廁所門。'},
  {id:'center', name:'廁所居中', where:'全屋中心',
    advice:'保持乾燥通風、門常關。改格局成本高，通常只做維護',
    questions:[{key:'center', text:'有衛浴位在全屋的正中間嗎？', bad:true}],
    bad:'有衛浴位在全屋正中間。傳統說屋子中心（中宮）不宜放廁所。實際上中間的衛浴通常沒有對外窗，容易潮濕、有異味。',
    ok:'全屋正中間沒有衛浴。'},
  {id:'facing', name:'門對門', where:'房門之間', remedy:'curtain', advice:'加門簾錯開視線',
    questions:[{key:'facing', text:'有房門正對廁所門，或兩間房門正對嗎？', bad:true}],
    bad:'有門正對著門。傳統說門對門容易口角，對廁所門更不好。實際上開門就看進對方房間，隱私差，廁所的濕氣異味也會直接進房。',
    ok:'沒有門正對著門。', fixed:'已加門簾錯開視線。'},
  {id:'toilet-stove', name:'廁所對灶', where:'衛浴 ↔ 廚房',
    advice:'爐子換位置，或在兩者之間加隔間',
    questions:[
      {key:'toiletDoorStove', text:'廁所門正對爐子嗎？', bad:true},
      {key:'toiletBehindStove', text:'爐子背後那道牆，另一邊是廁所嗎？', bad:true},
    ],
    bad:'廁所和爐子正對或只隔一道牆。傳統說水火相沖。實際上做菜的地方離廁所太近，衛生上也比較在意。',
    ok:'廁所和爐子沒有正對，也不共用牆。'},
  {id:'wealth', name:'明財位', where:'進門斜對角', remedy:'wealth', advice:'財位放收納矮櫃當靠山，雜物收進櫃裡',
    questions:[
      {key:'wealthWall', text:'進門斜對角的角落是實牆嗎？（門偏左看右邊斜對角，門在中間則兩個角都算）', bad:false},
      {key:'wealthClutter', text:'那個角落有堆雜物嗎？', bad:true},
    ],
    bad:'財位沒有實牆當靠山，或堆了雜物。傳統說財位要穩、要乾淨。實際上進門斜對角是最先看到的角落，整理好也最顯整齊。',
    ok:'財位有實牆，也沒有堆雜物。', fixed:'已在財位放收納矮櫃當靠山。'},
];

/**
 * Judge the whole-home rules from the owner's answers.
 * @param {Record<string, boolean>} [answers] question key → yes (true) / no (false); missing = not answered
 * @param {string[]} [applied] edit keys already in the design (e.g. 'screen')
 */
export function homeFindings(answers = {}, applied = []) {
  return HOME_RULES.map(({questions, bad, ok, fixed, advice, remedy, ...rule}) => {
    const asked = questions.map(q => ({...q, answer:answers[q.key]}));
    const hit = asked.some(q => q.answer === q.bad);
    const done = asked.every(q => typeof q.answer === 'boolean');
    const base = {...rule, source:FORM_SOURCE, questions:asked, remedy};
    if (hit && remedy && applied.includes(remedy)) return {...base, status:'沒問題', detail:fixed};
    if (hit) return {...base, status:'要處理', detail:bad, advice};
    if (done) return {...base, status:'沒問題', detail:ok};
    return {...base, status:'待補資料', detail:'回答下面的問題後判斷。'};
  });
}
