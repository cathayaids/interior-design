// #98 stand-in for POST /api/generate-space while the server is built (tests and local replays only).
// It follows the agreed contract and answers from the request itself: the rooms, sizes and needs it is sent
// shape the home it returns (through the real wholeHomeFromBrief), so two different inputs give two layouts.
import { wholeHomeFromBrief } from '../../fast-route/lib/whole-home-brief.js';

const USUAL = {主臥:[4.2, 3.6], 臥室:[3.6, 3.1], 客廳:[5.2, 4.2], 餐廳:[3.6, 3.0], 廚房:[3.0, 2.4], 書房:[3.2, 2.8], 衛浴:[2.4, 1.8]};
const numbers = {一:1, 兩:2, 二:2, 三:3, 四:4, 五:5, 1:1, 2:2, 3:3, 4:4, 5:5};

export function fakeUnderstand(idea = '') {
  const rooms = [];
  const add = (name, kind) => rooms.push({id:'r' + (rooms.length + 1), name, kind});
  const layout = idea.match(/([一兩二三四五1-5])房([一兩二三1-3])廳/);
  if (layout) {
    const bedrooms = numbers[layout[1]], livings = numbers[layout[2]];
    add('主臥', '臥室');
    for (let i = 1; i < bedrooms; i++) add(bedrooms > 2 ? '次臥 ' + i : '次臥', '臥室');
    add('客廳', '客廳');
    if (livings > 1) add('餐廳', '餐廳');
    add('廚房', '廚房');
  }
  if (/書房/.test(idea)) add('書房', '書房');
  if (/廚房/.test(idea) && !rooms.some(room => room.kind === '廚房')) add('廚房', '廚房');
  if (!layout && /衛浴|浴室/.test(idea)) add('衛浴', '衛浴');
  if (!rooms.length && /客廳/.test(idea)) add('客廳', '客廳');
  const needs = [/安靜/.test(idea) && '書房要安靜', /開放(?:式)?廚房/.test(idea) && '開放廚房', /走道/.test(idea) && '房間都接到走道',
    /白色|白/.test(idea) && '白色', /木/.test(idea) && '木頭'].filter(Boolean);
  const bedrooms = rooms.filter(room => room.kind === '臥室').length;
  return {brief:{scope:rooms.length > 1 ? 'home' : rooms.length ? 'room' : 'unknown',
    summary:rooms.length ? rooms.map(room => room.name).join('、') : '還不知道要設計哪些空間',
    rooms, needs, questions:[bedrooms && '主臥要不要附衛浴？', !rooms.length && '想設計哪些空間？'].filter(Boolean)}};
}

export function fakeGenerate(body) {
  const asked = body?.conditions?.rooms ?? [];
  const sizeHints = new Map((body?.conditions?.sizeHints ?? []).map(hint => [hint.id, hint]));
  const prefs = [...(body?.conditions?.preferences ?? []), ...(body?.brief?.needs ?? [])].join('、');
  const quietStudy = /安靜/.test(prefs);
  const openKitchen = /開放/.test(prefs) || (body?.conditions?.requiredDoors ?? []).some(door => door.kind === 'opening');
  const work = /在家工作|工作/.test(prefs), pets = /寵物/.test(prefs), dining = /大餐桌/.test(prefs);
  const scale = body?.conditions?.areaPing ? Math.sqrt(Number(body.conditions.areaPing) / 28) : 1;
  const palette = ['warm', 'grey', 'green', 'warm', 'warm', 'warm'][body?.styleIndex ?? 0];
  const rooms = asked.map(room => {
    const usual = USUAL[room.name] ?? USUAL[room.kind] ?? [3.6, 3.0];
    const hint = sizeHints.get(room.id);
    const grow = room.kind === '書房' && quietStudy ? 0.4 : 0;
    const finishes = {palette, floor:'oak', desk:room.kind === '書房' || (work && room.kind === '客廳') ? 'window' : 'none',
      ...(room.kind === '廚房' ? {kitchenIsland:openKitchen} : {}), ...(room.kind === '餐廳' && dining ? {tableSeats:6} : {}),
      ...(room.kind === '客廳' && pets ? {petPerch:true} : {}), ...(room.name === '主臥' && /收納/.test(prefs) ? {storageWall:true} : {})};
    return {id:room.id, name:room.name, kind:room.kind, w:Number(room.w) || hint?.w || Math.round((usual[0] + grow) * scale * 10) / 10,
      d:Number(room.d) || hint?.d || Math.round(usual[1] * scale * 10) / 10, h:Number(room.h) || hint?.h || 2.8, finishes, ...(room.window ? {window:room.window} : {})};
  });
  const order = quietStudy ? [...rooms.filter(room => room.kind !== '書房'), ...rooms.filter(room => room.kind === '書房')] : rooms;
  const text = '我想設計整戶' + (body?.conditions?.allowCorridor !== false && order.length > 3 ? '，房間都接到走道' : '');
  const home = order.length > 1 ? wholeHomeFromBrief(order.map(room => ({...room, defaults:[room.w, room.d]})), text) : null;
  const notes = [quietStudy && '書房放在最裡面，遠離客廳', openKitchen && '廚房開放到客餐廳，放雙人料理中島', work && '書房靠窗放工作桌',
    pets && '玄關旁留寵物角', dining && '餐廳放六人大餐桌'].filter(Boolean);
  return {homeModel:home, rooms:order, notes};
}
