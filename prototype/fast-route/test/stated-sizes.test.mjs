import test from 'node:test';
import assert from 'node:assert/strict';
import { legacyStatedSizes, readNumber, statedSizes } from '../lib/stated-sizes.js';

const rooms = [{id:'master', name:'主臥', kind:'臥室'}, {id:'study', name:'書房', kind:'書房'}, {id:'living', name:'客廳', kind:'客廳'},
  {id:'kid', name:'小孩房', kind:'臥室'}];
const of = (text, list = rooms) => Object.fromEntries(statedSizes(text, list));

test('Chinese and Arabic numbers', () => {
  assert.deepEqual(['4', '4.5', '四', '兩', '十', '十二', '二十', '三點五'].map(readNumber), [4, 4.5, 4, 2, 10, 12, 20, 3.5]);
  assert.ok(Number.isNaN(readNumber('一百二十三')));
});

test('a size is bound to its room and axis, in words or digits', () => {
  assert.deepEqual(of('想要書房長四公尺、寬三公尺，客廳安靜'), {study:{w:4, d:3}});
  assert.deepEqual(of('書房長 4 公尺、寬 3 公尺'), {study:{w:4, d:3}});
  assert.deepEqual(of('主臥 4.5×3.8 公尺，書房 3 x 2.8'), {master:{w:4.5, d:3.8}, study:{w:3, d:2.8}});
  assert.deepEqual(of('客廳寬 350 公分，天花板高 2.8 米'), {living:{d:3.5, h:2.8}});
});

test('two rooms with the same numbers, or swapped axes, keep their own', () => {
  assert.deepEqual(of('主臥長4米寬3米，書房寬4米長3米'), {master:{w:4, d:3}, study:{w:3, d:4}});
  assert.deepEqual(of('主臥 4×3，書房 4×3'), {master:{w:4, d:3}, study:{w:4, d:3}});
});

test('numbers that are not one room\'s size are not taken', () => {
  assert.deepEqual(of('我想設計一個3房2廳，要有安靜的書房'), {});
  assert.deepEqual(of('長4公尺寬3公尺，有主臥和書房'), {}, 'a size before any room name');
  assert.deepEqual(of('書房長4公尺，後來想想書房長5公尺'), {}, 'two values for one axis');
  assert.deepEqual(of('主臥和書房 4×3 公尺'), {}, 'a shared number without a specific room');
  assert.deepEqual(of('次臥長4公尺', [{id:'a', name:'次臥'}, {id:'b', name:'次臥'}]), {}, 'a name two rooms share');
  assert.deepEqual(of('次臥 1 長 4 公尺，次臥長 5 公尺', [{id:'a', name:'次臥 1'}, {id:'b', name:'次臥'}]), {a:{w:4}, b:{w:5}});
});

test('furniture, vague words, other units and grades are not room sizes', () => {
  assert.deepEqual(of('客廳寬一點，書房要寬 1.2 米的書桌'), {});
  assert.deepEqual(of('主臥放 1.8×2 米的床，主臥要長 2 米的衣櫃'), {});
  assert.deepEqual(of('主臥 6×7 尺的床，書房長3坪'), {});
  assert.deepEqual(of('小孩房給讀高二的兒子'), {});
  assert.deepEqual(of('客廳挑高三米六'), {living:{h:3.6}});
  assert.deepEqual(of('主臥 14×3 公尺'), {master:{w:14, d:3}});
});

test('a room named only to place another does not take the size', () => {
  assert.deepEqual(of('書房在客廳旁邊，長 4 公尺寬 3 公尺'), {study:{w:4, d:3}});
  assert.deepEqual(of('主臥長4米。書房旁的桌剛送到，長3米左右'), {master:{w:4}});
  assert.deepEqual(of('書房在客廳旁有一張桌，長3米左右'), {});
});

test('attributed room numbers become suggestions even when the wording is approximate', () => {
  assert.deepEqual(of('書房的會議桌長三公尺、寬兩公尺，房間尺寸還沒量。'), {});
  assert.deepEqual(of('客廳的沙發長二點四公尺'), {});
  assert.deepEqual(of('主臥長2.4公尺左右的沙發'), {});
  assert.deepEqual(of('書房長大約四公尺，麻煩先估，還沒量過'), {study:{w:4}});
  assert.deepEqual(of('書房先估長4米、寬3米左右'), {study:{w:4,d:3}});
  assert.deepEqual(of('書房尺寸大約 4×3 公尺，還沒量過'), {study:{w:4,d:3}});
  assert.deepEqual(of('想要一間長四公尺、寬三公尺的書房'), {study:{w:4,d:3}});
  assert.deepEqual(of('想設計一間長四公尺、寬三公尺的書房，這是暫估，還沒量過。'), {study:{w:4,d:3}});
  assert.deepEqual(of('書房長四公尺、寬三公尺，已經量過。另買一張大約兩公尺的桌子。'), {study:{w:4,d:3}});
  assert.deepEqual(of('小孩房長四公尺、寬三公尺，也要上下舖'), {kid:{w:4,d:3}});
});

test('alternative dimensions do not suggest one side of the choice', () => {
  assert.deepEqual(of('書房 4×3 或 5×4 公尺'), {});
  assert.deepEqual(of('主臥長四公尺到五公尺'), {});
  assert.deepEqual(of('書房長四公尺、寬三公尺，或是寬四公尺'), {study:{w:4}});
  assert.deepEqual(of(['書房長4公尺寬3公尺', '書房長4公尺或5公尺']), {study:{d:3}});
});

test('a later correction replaces the size instead of erasing it', () => {
  assert.deepEqual(Object.fromEntries(statedSizes(['書房長4米', '書房改成長5米'], rooms)), {study:{w:5}});
  assert.deepEqual(Object.fromEntries(statedSizes(['書房長4米寬3米', '客廳安靜一點'], rooms)), {study:{w:4, d:3}});
});

test('migration can identify sizes attached by the original preview parser', () => {
  const legacy = text => Object.fromEntries(legacyStatedSizes(text, rooms));
  const locative = '書房就在客廳旁，長 4 公尺寬 3 公尺';
  const coordinated = '書房和主臥 4×3 公尺';
  const approximate = '書房長大約四公尺、寬三公尺，還沒量過';

  assert.deepEqual(legacy(locative), {study:{w:4,d:3}});
  assert.deepEqual(legacy(coordinated), {master:{w:4,d:3}});
  assert.deepEqual(legacy(approximate), {});
  assert.deepEqual(of(locative), {});
  assert.deepEqual(of(coordinated), {});
  assert.deepEqual(of(approximate), {study:{w:4,d:3}});
  assert.deepEqual(legacy(['書房長4米寬3米', '書房改成長5米']), {study:{w:5,d:3}});
});
