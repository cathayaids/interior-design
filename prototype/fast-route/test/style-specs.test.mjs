import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { STYLE_CASES, STYLE_CATEGORIES } from '../lib/style-cases.js';
import { ROOM_PHOTOS } from '../lib/room-photos.js';
import { PALETTE_OF_INDEX, paletteFor } from '../lib/style-palettes.js';
import { cardSwatches, materialBoard, photoRoomOf, photoRoomType, ROOM_SLUGS, ROOM_TYPES, roomPhoto, roomPhotoSrc, STYLE_FAMILIES, STYLE_SPECS, stylePhotoKey, styleWall, wallRoomType } from '../lib/style-specs.js';

const ids = STYLE_CATEGORIES.map(category => category.index);
const named = list => list.map(id => STYLE_CATEGORIES.find(category => category.index === id).name);

test('style-specs covers the 21 styles 12–32, each in exactly one of five families', () => {
  assert.deepEqual(ids, Array.from({length:21}, (_, i) => 12 + i));
  assert.deepEqual(Object.keys(STYLE_SPECS).map(Number).sort((a, b) => a - b), ids);
  assert.equal(STYLE_FAMILIES.length, 5);
  const inFamilies = STYLE_FAMILIES.flatMap(family => family.styles);
  assert.deepEqual([...inFamilies].sort((a, b) => a - b), ids, 'every style in one family, none twice');
  for (const family of STYLE_FAMILIES) for (const id of family.styles) assert.equal(STYLE_SPECS[id].family, family.name);
});

test('every style has one short blurb and a fit for each of the six room types', () => {
  for (const id of ids) {
    const {blurb, rooms} = STYLE_SPECS[id];
    assert.ok(blurb && !blurb.includes('\n') && [...blurb].length <= 10, `${id}: ${blurb}`);
    assert.deepEqual(Object.keys(rooms), ROOM_TYPES);
    for (const fit of Object.values(rooms)) assert.ok([0, 1, 2].includes(fit));
  }
  assert.equal(STYLE_SPECS[13].blurb, '明亮、好整理的小家');
});

test('photos are the credited real ones per room type; every style has a material board to fall back on', () => {
  // Tech Lead's free-license photos (12/09): each one credited, stored at 800 and 1200 px, never the old AI photos.
  const credits = JSON.parse(readFileSync(new URL('../assets/rooms/credits.json', import.meta.url), 'utf8'));
  assert.deepEqual(credits.map(entry => entry.key).sort(), Object.keys(ROOM_PHOTOS).sort());
  for (const entry of credits) {
    const id = STYLE_CATEGORIES.find(category => category.name === entry.style)?.index;
    assert.equal(entry.key, `${ROOM_SLUGS[entry.room]}/${paletteFor(id)?.key}`, `${entry.room} ${entry.style}`);
    assert.ok(/^https:\/\/(www\.pexels\.com|unsplash\.com)\//.test(entry.url) && entry.photographer && /\/license\/?$/.test(entry.license), entry.key);
    for (const size of [800, 1200]) {
      const file = fileURLToPath(roomPhotoSrc(entry.key, size));
      assert.ok(existsSync(file) && statSync(file).size < (size === 800 ? 120e3 : 200e3), `${file} is there and small`);
    }
  }
  for (const id of ids) {
    const {photos} = STYLE_SPECS[id];
    for (const [room, key] of Object.entries(photos)) {
      assert.ok(ROOM_TYPES.includes(room), `${id}: ${room}`);
      assert.ok(Object.hasOwn(ROOM_PHOTOS, key), `${id} ${room}: ${key} is a room photo`);
      assert.match(roomPhotoSrc(key, 800), /\/assets\/rooms\/[a-z]+\/[a-z]+-800\.webp$/);
    }
    for (const room of ROOM_TYPES) assert.equal(roomPhoto(id, room), photos[room] ?? null);
    for (const tile of materialBoard(id).tiles) assert.ok(existsSync(fileURLToPath(tile.src)), tile.src);
  }
  // Tech Lead's final IKEA-standard pick (credits-ikea-v3, 12/10): 86 of 126 cells have a photo, the other 40 a board.
  // 客廳 現代 is a board (the Owner dropped it) and 客廳 沈穩 keeps its photo (the Owner kept it). 衛浴 清新 is cropped
  // above the washing machine's brand sticker.
  const count = room => ids.filter(id => roomPhoto(id, room)).length;
  assert.deepEqual(ROOM_TYPES.map(count), [18, 15, 14, 14, 18, 7]);
  assert.equal(roomPhoto(16, '客廳'), null);
  assert.equal(roomPhoto(26, '客廳'), 'living/moody');
  assert.equal(roomPhoto(14, '廚房'), null);
  assert.equal(roomPhoto(20, '餐廳'), 'dining/american');
  assert.equal(roomPhoto(29, '衛浴'), 'bath/fresh');
  assert.equal(roomPhoto(999, '客廳'), null);
  assert.equal(roomPhoto(12, 'toString'), null);
});

test('the wall lists ◎ first, then ○, then the rest, in family order', () => {
  const bath = styleWall('衛浴');
  assert.deepEqual(bath.map(tier => tier.fit), [2, 1, 0]);
  assert.deepEqual(named(bath[0].styles), ['侘寂', '日式', '簡約', '現代', '黑白', '輕奢', '度假', '粉色']);
  assert.deepEqual(named(bath[1].styles), ['北歐', '韓系', '清新', '工業', '歐式', '跳色']);
  for (const room of ROOM_TYPES) assert.deepEqual(styleWall(room).flatMap(tier => tier.styles).sort((a, b) => a - b), ids, room);
});

test('a whole home deals the families out in turn inside each tier, so its first six are not all one family', () => {
  const home = styleWall('客廳', {mixed:true});
  const strict = styleWall('客廳');
  assert.deepEqual(home.map(tier => tier.fit), strict.map(tier => tier.fit), 'the same tiers');
  home.forEach((tier, i) => assert.deepEqual([...tier.styles].sort((a, b) => a - b), [...strict[i].styles].sort((a, b) => a - b), 'the same styles in each tier'));
  const first = home.flatMap(tier => tier.styles).slice(0, 6);
  assert.deepEqual(named(first), ['侘寂', '簡約', '沈穩', '歐式', '波西米亞', '日式']);
  assert.equal(new Set(first.map(id => STYLE_SPECS[id].family)).size, 5);
  assert.ok(new Set(strict.flatMap(tier => tier.styles).slice(0, 6).map(id => STYLE_SPECS[id].family)).size === 1, 'without it: six light woods');
});

test('a single room ranks the wall by its type; a whole home by the living room', () => {
  assert.equal(wallRoomType([{kind:'衛浴'}]), '衛浴');
  assert.equal(wallRoomType([{kind:'衛浴'}, {kind:'臥室'}]), '客廳');
  assert.equal(wallRoomType([{kind:'儲藏室'}]), '客廳');
  assert.equal(wallRoomType([]), '客廳');
});

test('the wall and the screens after it show the photos of the same room (#175)', () => {
  assert.equal(photoRoomOf([{kind:'書房'}]), '書房');
  assert.equal(photoRoomOf([{kind:'衛浴'}, {kind:'臥室'}]), '客廳', 'a whole home: the living room, as the wall is ranked');
  assert.equal(photoRoomOf([]), '客廳');
  // A single 儲藏室, 走道 or 自訂空間 has no photos: its wall is ranked as a living room but shows boards, like the next screens.
  for (const kind of ['儲藏室', '走道', '自訂空間']) {
    assert.equal(wallRoomType([{kind}]), '客廳');
    for (const id of ids) assert.equal(roomPhoto(id, photoRoomOf([{kind}])), null, `${id} in ${kind}`);
    for (const id of ids) assert.equal(stylePhotoKey(id, photoRoomOf([{kind}])), null, `${id} in ${kind}`);
  }
  assert.equal(photoRoomOf([{}]), null, 'a room without a type: boards');
});

test('each card has five colours from its 3D palette (a board card\'s backdrop while its tiles load)', () => {
  for (const id of ids) {
    const swatches = cardSwatches(id);
    assert.equal(swatches.length, 5);
    for (const {color} of swatches) assert.match(color, /^#[0-9a-f]{6}$/i);
  }
});

test('every look, not only the wall\'s, has a material board whose tiles exist (it stands in where a look has no photo)', () => {
  for (const id of Object.keys(PALETTE_OF_INDEX).map(Number)) {
    for (const tile of materialBoard(id).tiles) assert.ok(existsSync(fileURLToPath(tile.src)), `${id}: ${tile.src}`);
  }
});

test('every case and preview photo is of the room its label or request names; else null (its board)', () => {
  const ids = Object.keys(PALETTE_OF_INDEX).map(Number);
  for (const room of ROOM_TYPES) for (const id of ids) {
    const key = stylePhotoKey(id, room), own = `${ROOM_SLUGS[room]}/${paletteFor(id).key}`;
    // The room's own photo of the look when there is one, never another room's.
    assert.equal(key, Object.hasOwn(ROOM_PHOTOS, own) ? own : null, `${id} in ${room}`);
    // A wall style shows the same photo as its wall card.
    if (STYLE_SPECS[id]) assert.equal(key, roomPhoto(id, room), `${id} in ${room}: as on the wall`);
  }
  // The 原創案例 cards (#browse): each photo is of the case's own room (客餐廳 = the living room).
  for (const item of STYLE_CASES) {
    const key = stylePhotoKey(item.index, item.space), room = photoRoomType(item.space);
    assert.ok(room, `${item.title}: ${item.space} has a photo room`);
    if (key) assert.ok(key.startsWith(ROOM_SLUGS[room] + '/'), `${item.title}・${item.space}: ${key}`);
  }
  // Only two cases have a photo of their own room; the other four (no retroteal photo, no 臥室 mono or luxe, no 餐廳
  // resort) show their boards rather than another room's photo.
  assert.deepEqual(STYLE_CASES.map(item => stylePhotoKey(item.index, item.space)),
    ['living/wabi', 'study/nordic', null, null, null, null]);
  // A caller that drops the room gets the board, never the living room's photo (#175); so does a room with no photos (陽台).
  assert.equal(stylePhotoKey(5), null);
  assert.equal(stylePhotoKey(5, '客廳'), 'living/nordic');
  assert.equal(stylePhotoKey(5, '儲藏室'), null);
  assert.equal(stylePhotoKey(5, '陽台'), null);
  assert.equal(stylePhotoKey(2), null, '墨綠復古 has no photo');
});
