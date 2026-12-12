// #235 對照原圖: where the uploaded drawing sits under the model, what the reading found, and the rooms that disagree.
// The plan is the project's own drawn house-A; the room sizes below are synthetic.
import test from 'node:test';
import assert from 'node:assert/strict';
import { planMismatches, readSummary, sourceImageFrame } from '../lib/plan-compare.js';
import { planResponseFromAnalysis } from '../lib/plan.js';
import { PING } from '../lib/quick-plan.js';
import { houseAAnalysis } from './fixtures/plan/house-a.mjs';

const read = planResponseFromAnalysis(houseAAnalysis);
const spaces = read.rooms.map(room => ({id:room.id, name:room.name, kind:{客廳:'客廳', 書房:'書房', 廚房:'廚房'}[room.name],
  w:Number(room.len), d:Number(room.wid), source:'plan'}));

test('the drawing is placed in metres from the read scale, so its walls fall on the model walls', () => {
  const frame = sourceImageFrame(read.homeModel);
  // house-a.png is 1120 × 530 px at 100 px a metre.
  assert.ok(Math.abs(frame.width - 11.2) < 0.01 && Math.abs(frame.height - 5.3) < 0.01, JSON.stringify(frame));
  // Its outer wall at 60 px is the model's west wall.
  const west = Math.min(...read.homeModel.walls.flatMap(wall => [wall.a[0], wall.b[0]]));
  assert.ok(Math.abs(west - 0.6) < 0.01, 'west wall at ' + west);
});

test('the summary knows a master bath by the shared MASTER_BATH rule, so 主臥衛浴 + 衛浴 is 1 主衛 and 1 客衛', () => {
  const home = names => names.map(([name, kind], index) => ({id:'r' + index, name, kind, source:'plan'}));
  const bedrooms = [['主臥', '臥室'], ['次臥', '臥室']];
  assert.deepEqual(readSummary(home([...bedrooms, ['主臥衛浴', '衛浴'], ['衛浴', '衛浴']]), undefined).baths, {master:1, guest:1});
  // a guest bath next to the master bedroom is still a guest bath
  assert.equal(readSummary(home([...bedrooms, ['主臥旁客衛', '衛浴'], ['衛浴', '衛浴']]), undefined).baths, null);
});

test('a home not read from an image has no drawing to compare', () => {
  assert.equal(sourceImageFrame({...read.homeModel, source:{kind:'brief'}}), null);
  assert.equal(sourceImageFrame(undefined), null);
  assert.equal(sourceImageFrame({...read.homeModel, scale:{...read.homeModel.scale, metres:0}}), null);
});

test('the summary counts what was read, keeps 主衛 and 客衛, and says where each number came from', () => {
  const home = [['客廳', '客廳'], ['主臥', '臥室'], ['次臥', '臥室'], ['廚房', '廚房'], ['主衛', '衛浴'], ['客衛', '衛浴'], ['走道', '走道']]
    .map(([name, kind], index) => ({id:'r' + index, name, kind, source:'plan'}));
  const printed = readSummary(home, {ping:30, source:'printed', basis:'deed'});
  assert.deepEqual(printed.counts.map(({label, n, source}) => [n, label, source]), [[2, '房', 'plan'], [1, '廳', 'plan'], [2, '衛', 'plan']]);
  assert.deepEqual(printed.baths, {master:1, guest:1});
  assert.deepEqual(printed.deed, {ping:30, source:'plan'});
  assert.deepEqual(printed.indoor, {ping:21, source:'estimate'});
  const indoor = readSummary(home, {ping:28, source:'confirmed', basis:'indoor'});
  assert.deepEqual([indoor.deed, indoor.indoor], [{ping:40, source:'estimate'}, {ping:28, source:'owner'}]);
  // A bath the owner named on 讀到的格局 is theirs, not the reading's.
  home[4].roomChosenByOwner = true;
  assert.equal(readSummary(home, undefined).counts[2].source, 'owner');
  assert.equal(readSummary(home, undefined).deed, null);
  assert.deepEqual(readSummary(home, {ping:25, source:'guessed'}).indoor, {ping:25, source:'estimate'});
  // No total on the drawing: the model's own floor area, never shown as printed.
  assert.deepEqual(readSummary(home, undefined, 21).indoor, {ping:21, source:'estimate'});
  assert.deepEqual(readSummary(home, undefined, 21).deed, {ping:30, source:'estimate'});
});

test('a room drawn larger than its printed size, or not drawn at all, is flagged; an exact plan is not', () => {
  assert.deepEqual(planMismatches(read.homeModel, spaces), []);
  const wrong = spaces.map(space => space.name === '書房' ? {...space, w:4.5} : space);
  wrong.push({id:'extra', name:'儲藏室', kind:'儲藏室', w:2, d:1.5, source:'plan'}, {id:'mine', name:'陽台', kind:'自訂空間', w:2, d:1, source:'manual'});
  assert.deepEqual(planMismatches(read.homeModel, wrong), [
    {id:spaces[1].id, name:'書房', kind:'area', read:Math.round(13.5 / PING * 10) / 10, model:Math.round(9 / PING * 10) / 10, from:'plan'},
    {id:'extra', name:'儲藏室', kind:'missing'},
  ]);
  // A size the owner typed is flagged as theirs.
  const typed = spaces.map(space => space.name === '書房' ? {...space, w:4.5, manualDimensions:new Set(['w'])} : space);
  assert.equal(planMismatches(read.homeModel, typed)[0].from, 'owner');
  // Within 15 % is the same room.
  assert.deepEqual(planMismatches(read.homeModel, spaces.map(space => space.name === '書房' ? {...space, w:3.4} : space)), []);
});
