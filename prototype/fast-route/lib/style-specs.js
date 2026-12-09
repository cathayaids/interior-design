// 12/09 挑風格: what each style card says, beyond its name (Tech Lead's photo-audit.md §4, approved by the Owner).
// Pure data, keyed by the style numbers 12–32 of STYLE_CATEGORIES (stored in drafts; never renumber).
//
// - family: one of STYLE_FAMILIES, shown on the card.
// - blurb: one plain line under the picture.
// - rooms: how well the style suits each room type: 2 = ◎ 最適合, 1 = ○ 也適合, 0 = 一般. The wall lists ◎ first.
// - photos: the style's real photo for each room type, {衛浴:'bath/wabi', …}: the ROOM_PHOTOS of that room and the
//   style's palette key (room-photos.js, built from assets/rooms/credits.json: free-license photos picked by Tech Lead,
//   12/09). The card shows the photo for the job's room (a whole home: 客廳). With none it shows a material board drawn
//   from the style's own 3D finishes (assets/tex/<palette>-<role>), never the old AI-generated wall photos (user,
//   12/09: real photos only).
import { ROOM_PHOTOS } from './room-photos.js';
import { paletteFor } from './style-palettes.js';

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
  12:spec('礦物灰泥配老木，安靜得剛剛好', [2, 2, 1, 0, 2, 1]),               // 侘寂
  14:spec('淺木、紙燈、低矮家具，乾淨不冷', [2, 2, 1, 1, 2, 1]),             // 日式
  15:spec('一整片暖橡木，住起來最放鬆', [1, 1, 2, 2, 0, 1]),                 // 木質
  13:spec('白牆淺木加一點霧藍，明亮好整理', [2, 1, 1, 2, 1, 2]),             // 北歐
  22:spec('奶油白和圓弧家具，柔和又上鏡', [2, 2, 1, 0, 1, 0]),               // 韓系
  29:spec('透白、淺木、滿滿綠意，像早晨的窗邊', [2, 1, 1, 1, 1, 2]),         // 清新
  28:spec('北歐的亮加日式的木，不挑家具', [2, 1, 2, 1, 0, 1]),               // 混搭
  17:spec('留白和隱藏收納，小坪數最不壓迫', [2, 2, 1, 2, 2, 2]),             // 簡約
  16:spec('中性灰、石材、細金屬，俐落有質感', [2, 1, 1, 2, 2, 1]),           // 現代
  23:spec('只用黑、白、灰，線條就是裝飾', [1, 1, 0, 2, 2, 2]),               // 黑白
  26:spec('深木和暖灰，晚上回家最安心', [2, 2, 1, 0, 0, 2]),                 // 沈穩
  21:spec('大理石、絨布、一點黃銅，低調的貴氣', [1, 2, 1, 0, 2, 0]), // 輕奢
  18:spec('清水模、黑鐵、皮革，粗獷有個性', [2, 0, 1, 1, 1, 2]),     // 工業
  20:spec('深藍牆、白線板、焦糖皮革，經典耐看', [2, 1, 2, 0, 0, 2]), // 美式
  25:spec('線板、人字拼、柔和色，優雅不浮誇', [2, 2, 2, 0, 1, 0]),           // 歐式
  19:spec('胡桃木和芥末黃，七〇年代的溫度', [2, 0, 1, 0, 0, 1]),     // 復古
  32:spec('灰綠櫥櫃、石材地、老木樑，像郊外的廚房', [0, 1, 2, 2, 0, 0]),     // 鄉村
  27:spec('陶土、藤編、層層織物，自由又熱鬧', [2, 1, 0, 0, 0, 1]),   // 波西米亞
  24:spec('藤木、亞麻、沙色石材，在家也像度假', [1, 2, 0, 0, 2, 0]), // 度假
  30:spec('暖粉灰泥配粉色磨石，甜而不膩', [1, 2, 0, 0, 2, 0]),       // 粉色
  31:spec('一面鈷藍加磨石地，大膽又好玩', [2, 0, 1, 0, 1, 0]),       // 跳色
};

export const STYLE_SPECS = Object.freeze(Object.fromEntries(STYLE_FAMILIES.flatMap(({name, styles}) =>
  styles.map(id => [id, Object.freeze({...SPECS[id], photos:Object.freeze(photosOf(id)), family:name})]))));

/** The key of the style's photo for a room type (ROOM_PHOTOS), or null: the card then shows the material board. */
export function roomPhoto(id, roomType) {
  const photos = STYLE_SPECS[id]?.photos;
  return photos && Object.hasOwn(photos, roomType) ? photos[roomType] : null;
}

/** The room type the wall is ranked for: a single room's own type, else (a whole home) the living room. */
export function wallRoomType(rooms = []) {
  const kind = rooms.length === 1 ? rooms[0]?.kind : null;
  return ROOM_TYPES.includes(kind) ? kind : '客廳';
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
