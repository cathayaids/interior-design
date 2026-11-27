// Feng shui form rules (形勢) judged from the shared room geometry.
// Traditional/folk references only: never a safety or code finding. Pure functions, metres.
import { furnitureBounds, roomEntry } from './layout.js';
import { eightMansions, flyingStars } from './fengshui/liqi.js';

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
const doorCentre = (d, openKitchen = false) => { const {start, end} = roomEntry(d, openKitchen); return (start + end) / 2; };
/** How far a sofa's back may stand off the left wall before it counts as having nothing behind it. */
const BACK_GAP = 0.15;

/**
 * Slide a piece (with the items that move with it) toward the back wall until `clear` (the part that
 * must leave the line, by default the whole group) stops short of the door's centre line. Stops at the
 * wall, at the wardrobe when it is behind the group, and gives no move when the slid group would land
 * on other furniture (the edit page refuses that move, so it must not be offered).
 * @returns {{shift:number, move:{key:string,x:number,z:number}|null}}
 */
function slideClearOfDoor({room, cabinet, layout}, key, piece, group, doorLine, clear = group) {
  const members = group.filter(Boolean);
  const bounds = furnitureBounds(members);
  const shift = furnitureBounds(clear).maxZ - (doorLine - DOOR_MARGIN);
  const behind = cabinet && !layout.noCabinet && overlaps(bounds.minX, bounds.maxX, cabinet.x0, cabinet.x1);
  const stop = -room.d / 2 + (behind ? cabinet.depth : 0);
  // Same pieces the edit page checks when moving furniture.
  const others = [layout.sofa, layout.chair, layout.table, layout.sideboard, layout.bed, layout.nightA, layout.nightB,
    ...(layout.fixtures ?? [])].filter(item => item && !members.includes(item));
  const lands = members.some(member => others.some(item =>
    Math.abs(member.x - item.x) < (member.sx + item.sx) / 2 && Math.abs(member.z - shift - item.z) < (member.sz + item.sz) / 2));
  const move = bounds.minZ - shift >= stop && !lands ? {key, x:piece.x, z:Math.round((piece.z - shift) * 100) / 100} : null;
  return {shift, move};
}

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
  const doorLine = doorCentre(room.d, openKitchen);
  const facing = doorLine > bed.z - bed.sz / 2 && doorLine < bed.z + bed.sz / 2;
  // The dashed door line is drawn only when it actually reaches the piece.
  const mark = {x:bed.x + bed.sx / 2, z:facing ? doorLine : bed.z, ...(facing && {from:{x:room.w / 2, z:doorLine}})};
  if (!facing) return {id:'bed-foot', name:'床尾對門', status:'沒問題', detail:'依平面圖上的門（示意位置），床尾沒有正對房門。', mark};

  const {shift, move} = slideClearOfDoor({room, cabinet, layout}, 'bed', bed, [bed, layout.nightA, layout.nightB], doorLine);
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
  const doorLine = doorCentre(room.d);
  const facing = doorLine > toilet.z - toilet.sz / 2 && doorLine < toilet.z + toilet.sz / 2;
  const base = {id:'toilet-door', name:'開門見馬桶',
    mark:{x:toilet.x, z:facing ? doorLine : toilet.z, ...(facing && {from:{x:room.w / 2, z:doorLine}})}};
  if (!facing) return {...base, status:'沒問題', detail:'依平面圖上的門（示意位置），一開門不會正對馬桶。'};
  return {...base, status:'要處理',
    detail:'依平面圖上的門（示意位置），一開門就正對馬桶。傳統說穢氣直衝出門。實際上門沒關好時，從外面一眼看到馬桶，隱私差。',
    advice:'門口加門簾或改拉門，平時關門；重新配管時可讓馬桶避開門的直線'};
}

/**
 * 明財位: the corner diagonal from the door. The door is near the front of the right wall, so the
 * corner is the back-left one. It needs a solid wall behind it ("靠山"); a window or opening there
 * fails. Clutter is not in the geometry, so the text reminds instead. Note: roomLayout always keeps the
 * window more than WALL_BACKING away from that corner today, so the 要處理 branch only fires once
 * window placement becomes editable.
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
/**
 * 沙發正對門: the sofa backs onto the left wall and faces the right wall, where the door is. It is hit
 * when the door's centre line runs into it. Suggests sliding it toward the back wall, like the bed.
 */
export function sofaFacingDoor({room, cabinet, layout}) {
  const sofa = layout.sofa;
  if (!sofa) return null;
  const doorLine = doorCentre(room.d);
  const facing = doorLine > sofa.z - sofa.sz / 2 && doorLine < sofa.z + sofa.sz / 2;
  const base = {id:'sofa-door', name:'沙發正對門',
    mark:{x:sofa.x + sofa.sx / 2, z:facing ? doorLine : sofa.z, ...(facing && {from:{x:room.w / 2, z:doorLine}})}};
  if (!facing) return {...base, status:'沒問題', detail:'依平面圖上的門（示意位置），沙發沒有正對門口。'};
  const {shift, move} = slideClearOfDoor({room, cabinet, layout}, 'sofa', sofa, [sofa], doorLine);
  return {...base, status:'要處理',
    detail:'依平面圖上的門（示意位置），門的直線正對沙發（俗稱門沖）。實際上坐著時正對進出的人，比較難放鬆。',
    advice:move ? '沙發往後牆移 ' + Math.round(shift * 100) + ' 公分，避開門的直線' : '沙發移出門的直線，或在門口加屏風',
    move};
}

/**
 * 沙發背後無靠: the sofa should back onto solid wall (the left wall here). Pulled into the room, the
 * back is open. Suggests pushing it back against the wall.
 */
export function sofaBacking({room, layout}) {
  const sofa = layout.sofa;
  if (!sofa) return null;
  const wall = -room.w / 2;
  const gap = sofa.x - sofa.sx / 2 - wall;
  const base = {id:'sofa-back', name:'沙發背後無靠', mark:{x:sofa.x - sofa.sx / 2, z:sofa.z}};
  if (gap <= BACK_GAP) return {...base, status:'沒問題', detail:'沙發背後貼著實牆。'};
  return {...base, status:'要處理',
    detail:'沙發離牆 ' + Math.round(gap * 100) + ' 公分，背後是空的。傳統說沙發要有「靠山」。實際上背後有人走動，坐著也比較沒安全感。',
    advice:'沙發推回貼牆', move:{key:'sofa', x:Math.round((wall + sofa.sx / 2) * 100) / 100, z:sofa.z}};
}

/**
 * 座位背門 (書房): the desk is on the left wall and the person faces it, so their back is to the right
 * wall, where the door is. It is flagged when the door's centre line runs into the seat. Suggests
 * sliding the desk and chair toward the back wall.
 */
export function seatBackToDoor({room, cabinet, layout}) {
  const desk = layout.fixtures?.find(item => item.t === 'desk');
  const seat = layout.fixtures?.find(item => item.t === 'dchair');
  // Under the window (deskByWindow) the desk turns to face the back wall, so the door is to the side.
  if (!desk || !seat || desk.ry) return null;
  const doorLine = doorCentre(room.d);
  const hit = doorLine > seat.z - seat.sz / 2 && doorLine < seat.z + seat.sz / 2;
  const base = {id:'seat-door', name:'座位背門',
    mark:{x:seat.x, z:hit ? doorLine : seat.z, ...(hit && {from:{x:room.w / 2, z:doorLine}})}};
  if (!hit) return {...base, status:'沒問題', detail:'依平面圖上的門（示意位置），坐在書桌前時門在側後方，不是正後方。'};
  const {shift, move} = slideClearOfDoor({room, cabinet, layout}, 'desk', desk, [desk, seat], doorLine, [seat]);
  return {...base, status:'要處理',
    detail:'依平面圖上的門（示意位置），坐在書桌前背對房門。傳統說座位背後要有實牆當「靠山」。實際上有人進門時看不到，專心時容易被嚇到。',
    advice:move ? '書桌往後牆移 ' + Math.round(shift * 100) + ' 公分，讓門不在正後方' : '書桌移出門的直線，或在門和座位之間加屏風',
    move};
}

const SPACE_RULES = {
  臥室:(geometry, options) => [bedHeadWindow(geometry), bedFootDoor(geometry, options)],
  衛浴:geometry => [toiletFacingDoor(geometry)],
  客廳:geometry => [sofaFacingDoor(geometry), sofaBacking(geometry), wealthCorner(geometry)],
  書房:geometry => [seatBackToDoor(geometry)],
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

// 理氣（大門朝向、入住年份）→ 清單項目。計算在 fengshui/liqi.js；這裡只排成清單的格式。
// 結論各派不一，一律標「待覆核」，不判要處理。

// 空亡是朝向要複測，放在大門方位；兼向關係到替卦，放在飛星。
const warningText = (o, code) => o.warnings.filter(w => w.code === code).map(w => w.text).join('');
const starList = list => list.map(d => d.direction + d.star).join('、');

/**
 * facing：大門朝向度數（站在門內往外看，北 0、順時針），null 表示還沒填。
 * year：入住或大修完工那年（以立春計年），null 表示還沒填。
 * approx：朝向是選八個大約方位得來的。宅卦只看 45° 的方位所以照算；
 * 飛星要分到 15° 的山，改回待補資料，請屋主量到度數。
 */
export function orientationFindings(facing, year, {approx = false} = {}) {
  if (facing == null) return [
    {id:'door', name:'大門方位（八宅）', where:'大門', source:'八宅派（待覆核）', status:'待補資料',
      detail:'填大門朝向後，算出宅卦和八個方位的吉凶。'},
    {id:'stars', name:'玄空飛星', where:'全室', source:'玄空飛星・沈氏玄空（待覆核）', status:'待補資料',
      detail:'填大門朝向和入住（或大修完工）年份後，排出飛星盤。'},
  ];
  const house = eightMansions(facing);
  const o = house.orientation;
  const good = house.directions.filter(d => d.good), bad = house.directions.filter(d => !d.good);
  const door = {id:'door', name:'大門方位（八宅）', where:'大門', source:'八宅派（待覆核）', status:'待覆核',
    detail:(approx ? `依大約方位（大門朝${o.facing.direction}）估算，` + `${house.name}，屬${house.group}。` :
      `坐${o.sitting.name}向${o.facing.name}（大門朝${o.facing.direction}，${+o.degrees.toFixed(1)}°），` +
      `${house.name}，屬${house.group}。`) + `吉方：${starList(good)}；凶方：${starList(bad)}。${approx ? '' : warningText(o, 'kongwang')}`,
    house};
  if (approx) return [door,
    {id:'stars', name:'玄空飛星', where:'全室', source:'玄空飛星・沈氏玄空（待覆核）', status:'待補資料',
      detail:'大約方位只能確定宅卦。飛星要分到 15° 的山，請用手機量或輸入度數。'}];
  if (year == null) return [door,
    {id:'stars', name:'玄空飛星', where:'全室', source:'玄空飛星・沈氏玄空（待覆核）', status:'待補資料',
      detail:'再填入住（或大修完工）年份，就能排出飛星盤。'}];
  const chart = flyingStars(facing, {year});
  const at = list => list.length ? list.join('、') : '中宮';
  return [door,
    {id:'stars', name:'玄空飛星', where:'全室', source:'玄空飛星・沈氏玄空（待覆核）', status:'待覆核',
      detail:`${chart.periodName}（${chart.years.from}–${chart.years.to}），坐${o.sitting.name}向${o.facing.name}` +
        `${chart.pattern ? '，' + chart.pattern : ''}。當令向星（傳統上管財）飛到${at(chart.prosperousFacing)}，` +
        `宜有門或開闊處；當令山星（管人丁）飛到${at(chart.prosperousMountain)}，宜有實牆或高櫃。` +
        `未計替卦。${warningText(o, 'jianxiang')}`,
      chart}];
}
