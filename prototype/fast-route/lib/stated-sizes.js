// #98: room sizes the owner stated in their own words, bound to one room and one axis.
// 「書房長四公尺、寬三公尺」 or 「主臥 4×3.5 公尺」 gives that room's length / width. A number that cannot be tied to a
// room and an axis is not a size: 「3房2廳」, 「寬一點」 (no unit), 「1.8×2 米的床」 (a thing in the room), 「6×7 尺」,
// a size before any room name, or two different values for one axis in one sentence. A later correction wins.
import { generativeDimensionLimits } from './generative-home.js';

const DIGITS = {零:0, 〇:0, 一:1, 二:2, 兩:2, 三:3, 四:4, 五:5, 六:6, 七:7, 八:8, 九:9};
const NUMBER = '(\\d+(?:\\.\\d+)?|[零〇一二兩三四五六七八九十]+(?:點[零〇一二三四五六七八九]+)?)';
// A length unit, with an optional tenth after it (「三米六」 = 3.6).
const UNIT = '(公尺|米|公分|cm|m(?![a-z]))([零一二三四五六七八九]|\\d(?![\\d.]))?';
// After a size: 「的」 describes a thing (「2 米的衣櫃」); 尺 / 坪 / 吋 are not metres.
const NOT_ROOM = '(?!\\s*(?:的|尺|坪|吋|公尺|米|公分|cm|m|[\\d.]))';
// A room named only to place another (「書房在客廳旁邊」) does not take the words after it.
const LINKING = /^\s*(?:的)?(?:旁|邊|隔壁|對面|附近|和|跟|與|及|到)/;
const MEASUREMENT_PREFIX = /^\s*(?:(?:的)?(?:房間|室內|空間)(?:尺寸)?)?\s*(?:改成|改為|尺寸是|為|是)?\s*/;
const AXIS = new RegExp('^[\\s，、,及和與]*(?:天花板|挑|淨)?(長|寬|深|高)度?\\s*(?:是|為|有|:)?\\s*' + NUMBER + '\\s*' + UNIT + NOT_ROOM);
const PAIR = new RegExp('^' + NUMBER + '\\s*(?:' + UNIT + ')?\\s*[×xX*乘]\\s*' + NUMBER + '\\s*(?:' + UNIT + ')?' + NOT_ROOM);
const UNCERTAIN = /大?約|左右|差不多|先估|還沒量|沒量過|未量|暫估|預估|(?:公尺|米|公分|cm|m)\s*上下/;

/** 「4.5」「四」「十二」「三點五」 → a number; anything else → NaN. */
export function readNumber(text) {
  if (/^\d/.test(text)) return Number(text);
  const [whole, fraction = ''] = text.split('點');
  let value;
  if (whole.includes('十')) {
    const [tens, ones] = whole.split('十');
    if (tens.length > 1 || ones.length > 1) return NaN;
    value = (tens ? DIGITS[tens] : 1) * 10 + (ones ? DIGITS[ones] : 0);
  } else if (whole.length === 1) value = DIGITS[whole];
  else return NaN;
  const decimals = [...fraction].map(digit => DIGITS[digit]);
  if (!Number.isFinite(value) || decimals.some(digit => digit === undefined)) return NaN;
  return decimals.length ? Number(value + '.' + decimals.join('')) : value;
}

const metres = (number, unit, tenth) => {
  const value = readNumber(number) + (tenth ? (/\d/.test(tenth) ? Number(tenth) : DIGITS[tenth]) / 10 : 0);
  return /公分|cm/.test(unit ?? '') ? value / 100 : value;
};

function collectMeasurements(text, add) {
  if (UNCERTAIN.test(text)) return;
  let rest = text.replace(MEASUREMENT_PREFIX, '');
  const pair = PAIR.exec(rest);
  if (pair) {
    const [, first, firstUnit, firstTenth, second, unit, tenth] = pair;
    add('w', metres(first, firstUnit ?? unit, firstTenth));
    add('d', metres(second, unit ?? firstUnit, tenth));
    rest = rest.slice(pair[0].length);
  }
  for (let match = AXIS.exec(rest); match; match = AXIS.exec(rest)) {
    add({長:'w', 寬:'d', 深:'d', 高:'h'}[match[1]], metres(match[2], match[3], match[4]));
    rest = rest.slice(match[0].length);
  }
}

/** Where each room is named in the text: the longest name wins at a position (「次臥 1」 before 「次臥」). */
function mentions(text, rooms) {
  const names = rooms.flatMap(room => [...new Set([room.name, room.name.replace(/\s+/g, '')])].filter(Boolean).map(name => ({room, name})))
    .sort((a, b) => b.name.length - a.name.length);
  const found = [];
  for (let at = 0; at < text.length;) {
    const hit = names.find(({name}) => text.startsWith(name, at));
    if (hit) { found.push({room:hit.room, start:at, end:at + hit.name.length}); at += hit.name.length; } else at++;
  }
  return found;
}

/** One utterance → room id → field → the values said for it. */
function valuesIn(text, rooms) {
  const words = String(text ?? '').normalize('NFKC');
  const found = mentions(words, rooms);
  const shared = new Set(rooms.filter((room, index) => rooms.findIndex(other => other.name === room.name) !== index).map(room => room.name));
  const values = new Map();
  let owner = null;
  found.forEach((mention, index) => {
    let part = words.slice(mention.end, found[index + 1]?.start ?? words.length);
    // 「書房在客廳旁邊，長 4 公尺」: the words after 客廳 still belong to 書房.
    const linking = owner && LINKING.test(part);
    if (linking) {
      const punctuation = part.search(/[，,、]/);
      if (punctuation < 0) return;
      part = part.slice(punctuation + 1);
    } else owner = shared.has(mention.room.name) ? null : mention.room;
    if (!owner) return;
    const said = values.get(owner.id) ?? {w:[], d:[], h:[]};
    const add = (field, value) => { if (Number.isFinite(value)) said[field].push(value); };
    if (!linking) {
      // The room can follow its dimensions, as in 「一間長四公尺、寬三公尺的書房」.
      const preceding = words.slice(found[index - 1]?.end ?? 0, mention.start);
      const leadingSize = preceding.match(/(?:一間|一個)\s*([^。；！？]+)的\s*$/)?.[1];
      if (leadingSize) collectMeasurements(leadingSize, add);
    }
    collectMeasurements(part, add);
    values.set(owner.id, said);
  });
  return values;
}

/**
 * @param {string|string[]} texts the owner's sentence, then each correction in order
 * @param {{id:string, name:string, kind?:string}[]} rooms
 * @returns {Map<string, {w?:number, d?:number, h?:number}>} only the axes stated for that room, in metres
 */
export function statedSizes(texts, rooms) {
  const sizes = new Map();
  for (const text of [texts].flat()) {
    for (const [id, said] of valuesIn(text, rooms)) {
      const room = rooms.find(item => item.id === id);
      const size = {...sizes.get(id)};
      for (const field of ['w', 'd', 'h']) {
        const unique = [...new Set(said[field].map(value => Math.round(value * 1000) / 1000))];
        const [low, high] = generativeDimensionLimits(field, room.kind ?? room.name);
        // One value in this utterance replaces an earlier one; two different values ask the owner instead.
        if (unique.length === 1 && unique[0] >= low && unique[0] <= high) size[field] = unique[0];
        else if (unique.length > 1) delete size[field];
      }
      if (Object.keys(size).length) sizes.set(id, size); else sizes.delete(id);
    }
  }
  return sizes;
}
