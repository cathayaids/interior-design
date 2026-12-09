import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { STYLE_CATEGORIES } from '../lib/style-cases.js';
import { STYLE_PHOTOS } from '../lib/style-photos.js';
import { cardSwatches, materialBoard, ROOM_TYPES, STYLE_FAMILIES, STYLE_SPECS, styleWall, wallRoomType } from '../lib/style-specs.js';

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

test('every style has one short blurb, a fit for each of the six room types, and a picture', () => {
  for (const id of ids) {
    const {blurb, rooms, picture} = STYLE_SPECS[id];
    assert.ok(blurb && !blurb.includes('\n') && [...blurb].length <= 20, `${id}: ${blurb}`);
    assert.deepEqual(Object.keys(rooms), ROOM_TYPES);
    for (const fit of Object.values(rooms)) assert.ok([0, 1, 2].includes(fit));
    assert.ok(['photo', 'board'].includes(picture));
  }
  assert.equal(STYLE_SPECS[24].blurb, '藤木、亞麻、沙色石材，在家也像度假');
});

test('13 styles keep their daylight photo; the other 8 show a material board of their own finishes', () => {
  const boards = ids.filter(id => STYLE_SPECS[id].picture === 'board');
  assert.deepEqual(named(boards).sort(), ['工業', '跳色', '復古', '美式', '輕奢', '度假', '波西米亞', '粉色'].sort());
  for (const id of ids) {
    const photo = STYLE_CATEGORIES.find(category => category.index === id).photo;
    if (STYLE_SPECS[id].picture === 'photo') assert.ok(STYLE_PHOTOS[photo], `${id} has its photo`);
    else for (const tile of materialBoard(id).tiles) assert.ok(existsSync(fileURLToPath(tile.src)), tile.src);
  }
});

test('the wall lists ◎ first, then ○, then the rest, in family order', () => {
  const bath = styleWall('衛浴');
  assert.deepEqual(bath.map(tier => tier.fit), [2, 1, 0]);
  assert.deepEqual(named(bath[0].styles), ['侘寂', '日式', '簡約', '現代', '黑白', '輕奢', '度假', '粉色']);
  assert.deepEqual(named(bath[1].styles), ['北歐', '韓系', '清新', '工業', '歐式', '跳色']);
  for (const room of ROOM_TYPES) assert.deepEqual(styleWall(room).flatMap(tier => tier.styles).sort((a, b) => a - b), ids, room);
});

test('a single room ranks the wall by its type; a whole home by the living room', () => {
  assert.equal(wallRoomType([{kind:'衛浴'}]), '衛浴');
  assert.equal(wallRoomType([{kind:'衛浴'}, {kind:'臥室'}]), '客廳');
  assert.equal(wallRoomType([{kind:'儲藏室'}]), '客廳');
  assert.equal(wallRoomType([]), '客廳');
});

test('each card has a five-colour strip from its 3D palette', () => {
  for (const id of ids) {
    const swatches = cardSwatches(id);
    assert.equal(swatches.length, 5);
    for (const {color} of swatches) assert.match(color, /^#[0-9a-f]{6}$/i);
  }
});
