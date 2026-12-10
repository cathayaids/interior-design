// 12/09 挑風格: what each style card says, beyond its name (Tech Lead's photo-audit.md §4, approved by the Owner).
// Pure data, keyed by the style numbers 12–32 of STYLE_CATEGORIES (stored in drafts; never renumber).
//
// - family: one of STYLE_FAMILIES, shown on the card.
// - blurb: one short line under the name: the life it suits, not its materials (user 12/09, IKEA's room pages:
//   「北歐｜明亮、好整理的小家」). At most 10 characters so it stays one line on a two-column phone.
// - rooms: how well the style suits each room type: 2 = ◎ 最適合, 1 = ○ 也適合, 0 = 一般. The wall lists ◎ first.
// - photos: the style's real photo for each room type, {衛浴:'bath/wabi', …}: the ROOM_PHOTOS of that room and the
//   style's palette key (room-photos.js, built from assets/rooms/credits.json: free-license photos picked by Tech Lead,
//   12/09). The card shows the photo for the job's room (a whole home: 客廳). With none it shows a material board drawn
//   from the style's own 3D finishes (assets/tex/<palette>-<role>), never the old AI-generated wall photos (user,
//   12/09: real photos only).
import { ROOM_PHOTOS } from './room-photos.js';
import { PALETTE_OF_INDEX, paletteFor } from './style-palettes.js';

export const ROOM_TYPES = ['客廳', '臥室', '餐廳', '廚房', '衛浴', '書房'];
// The folder of each room type's photos in assets/rooms.
export const ROOM_SLUGS = {客廳:'living', 臥室:'bedroom', 餐廳:'dining', 廚房:'kitchen', 衛浴:'bath', 書房:'study'};

// The order here is the order on the wall, inside each tier of fit.
export const STYLE_FAMILIES = [
  {name:'自然木質', line:'淺木、亞麻、自然光', styles:[12, 14, 15, 13, 22, 29, 28]},
  {name:'簡約現代', line:'留白、俐落線條、中性色', styles:[17, 16, 23]},
  {name:'沈穩質感', line:'深色、皮革、金屬', styles:[26, 21, 18, 20]},
  {name:'經典復古', line:'線板、老木、懷舊的顏色', styles:[25, 19, 32]},
  {name:'繽紛度假', line:'大膽的顏色、編織、植物', styles:[27, 24, 30, 31]},
];

// [客廳, 臥室, 餐廳, 廚房, 衛浴, 書房]
const spec = (blurb, fit) => ({blurb, rooms:Object.fromEntries(ROOM_TYPES.map((room, i) => [room, fit[i]]))});
const photosOf = id => Object.fromEntries(ROOM_TYPES.map(room => [room, `${ROOM_SLUGS[room]}/${paletteFor(id)?.key}`])
  .filter(([, key]) => Object.hasOwn(ROOM_PHOTOS, key)));

const SPECS = {
  12:spec('安靜、慢下來的家', [2, 2, 1, 0, 2, 1]),               // 侘寂
  14:spec('乾淨不冷的淺木小家', [2, 2, 1, 1, 2, 1]),             // 日式
  15:spec('一整片暖木，最放鬆', [1, 1, 2, 2, 0, 1]),                 // 木質
  13:spec('明亮、好整理的小家', [2, 1, 1, 2, 1, 2]),             // 北歐
  22:spec('柔和上鏡的奶油色家', [2, 2, 1, 0, 1, 0]),               // 韓系
  29:spec('綠意滿滿的早晨窗邊', [2, 1, 1, 1, 1, 2]),         // 清新
  28:spec('不挑家具、好搭配', [2, 1, 2, 1, 0, 1]),               // 混搭
  17:spec('小坪數也不壓迫', [2, 2, 1, 2, 2, 2]),             // 簡約
  16:spec('俐落、好打理的家', [2, 1, 1, 2, 2, 1]),           // 現代
  23:spec('黑白灰，線條就是裝飾', [1, 1, 0, 2, 2, 2]),               // 黑白
  26:spec('晚上回家最安心', [2, 2, 1, 0, 0, 2]),                 // 沈穩
  21:spec('低調有質感的家', [1, 2, 1, 0, 2, 0]), // 輕奢
  18:spec('粗獷有個性的家', [2, 0, 1, 1, 1, 2]),     // 工業
  20:spec('經典耐看的一家人', [2, 1, 2, 0, 0, 2]), // 美式
  25:spec('優雅不浮誇的家', [2, 2, 2, 0, 1, 0]),           // 歐式
  19:spec('有溫度的老味道', [2, 0, 1, 0, 0, 1]),     // 復古
  32:spec('像郊外小屋的溫暖', [0, 1, 2, 2, 0, 0]),     // 鄉村
  27:spec('自由又熱鬧的家', [2, 1, 0, 0, 0, 1]),   // 波西米亞
  24:spec('在家也像度假', [1, 2, 0, 0, 2, 0]), // 度假
  30:spec('甜而不膩的小窩', [1, 2, 0, 0, 2, 0]),       // 粉色
  31:spec('大膽好玩的一面牆', [2, 0, 1, 0, 1, 0]),       // 跳色
};

export const STYLE_SPECS = Object.freeze(Object.fromEntries(STYLE_FAMILIES.flatMap(({name, styles}) =>
  styles.map(id => [id, Object.freeze({...SPECS[id], photos:Object.freeze(photosOf(id)), family:name})]))));

/** The key of the style's photo for a room type (ROOM_PHOTOS), or null: the card then shows the material board. */
export function roomPhoto(id, roomType) {
  const photos = STYLE_SPECS[id]?.photos;
  return photos && Object.hasOwn(photos, roomType) ? photos[roomType] : null;
}

/** The room type of a label or a request (客餐廳 counts as the living room); null for a room with no photos (陽台). */
export const photoRoomType = label => ROOM_TYPES.includes(label) ? label : label === '客餐廳' ? '客廳' : null;

/**
 * A real photo for any style number (0–32) away from the wall: always of the room the label or request names, so a
 * 臥室 case never shows a bathroom (QA #161). Off the wall a photo may repeat (靜謐橡木, 暖光木質 and the wall's 木質
 * are all oak); only the wall itself keeps one photo per card. Null when that room has no photo of the look: show its
 * material board. (#161, user 12/09: no generated style picture anywhere.) No room, or an unknown one, is null too: a
 * caller that drops the room shows the board, never the living room (#175).
 */
export function stylePhotoKey(id, roomType) {
  const key = paletteFor(id)?.key, room = photoRoomType(roomType);
  const photo = key && room && `${ROOM_SLUGS[room]}/${key}`;
  return photo && Object.hasOwn(ROOM_PHOTOS, photo) ? photo : null;
}

/** The room type the wall is ranked for: a single room's own type, else (a whole home) the living room. */
export function wallRoomType(rooms = []) {
  const kind = rooms.length === 1 ? rooms[0]?.kind : null;
  return ROOM_TYPES.includes(kind) ? kind : '客廳';
}

/**
 * The room type whose photos a request shows, on the wall and on every later screen alike (#175): a single room's own
 * type, even one with no photos (儲藏室, 走道, 自訂空間: their boards), else (a whole home) the living room.
 */
export function photoRoomOf(rooms = []) {
  return rooms.length === 1 ? rooms[0]?.kind ?? null : '客廳';
}

/**
 * The wall for a room type: ◎, then ○, then the rest. Empty tiers are left out.
 * A room keeps family order inside each tier. A whole home (`mixed`) deals the families out in turn, one style from
 * each, so its first screen mixes light, dark and colour instead of six light woods (Owner 12/09, QA 52fbcdb P2).
 */
export function styleWall(roomType = '客廳', {mixed = false} = {}) {
  return [2, 1, 0].map(fit => {
    const byFamily = STYLE_FAMILIES.map(family => family.styles.filter(id => STYLE_SPECS[id].rooms[roomType] === fit));
    const styles = mixed
      ? Array.from({length:Math.max(...byFamily.map(list => list.length))}, (_, i) => byFamily.map(list => list[i])).flat().filter(id => id !== undefined)
      : byFamily.flat();
    return {fit, styles};
  }).filter(tier => tier.styles.length);
}

/** Five colours of a style, from its 3D palette: the strip under each card. */
export function cardSwatches(id) {
  const palette = paletteFor(id);
  if (!palette) return [];
  return [['地板', palette.floor[1]], ['牆面', palette.wall[1]], ['木作', palette.wood[1]], ['布料', palette.sofa[1]],
    ['點綴', palette.pillows[0]]].map(([label, color]) => ({label, color}));
}

const ROOM_PHOTO_DIR = new URL('../assets/rooms/', import.meta.url).href;
/** The address of a room photo (a ROOM_PHOTOS key) at 800 or 1200 px wide, 16:10. */
export const roomPhotoSrc = (key, size) => `${ROOM_PHOTO_DIR}${key}-${size}.webp`;

export const BOARD_ROLES = ['wall', 'floor', 'wood', 'sofa', 'bed'];
const TEXTURES = new URL('../assets/tex/', import.meta.url).href;
/** A material board: the style's own finish textures (wall, floor, wood, two fabrics) plus metal and ceramic colours. */
export function materialBoard(id) {
  const palette = paletteFor(id);
  if (!palette) return null;
  // thumb.webp: a 256 px copy of the 3D texture (scripts/build-board-thumbs.mjs).
  const tile = role => ({role, src:`${TEXTURES}${palette.key}-${role}/thumb.webp`, color:palette[role][1]});
  return {tiles:BOARD_ROLES.map(tile), metal:palette.metal, ceramic:palette.ceramic};
}
