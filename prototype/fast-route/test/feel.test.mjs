import test from 'node:test';
import assert from 'node:assert/strict';
import { heardTags, lookShares, guessMark, feelChoices } from '../lib/feel.js';

test('我聽到的：房間在前，接著是句子裡說到的詞', () => {
  assert.deepEqual(heardTags('我想把客廳弄得安靜一點，白色和木頭，留一張紅色的椅子', ['客廳']),
    ['客廳', '安靜', '白色', '木頭', '紅色單椅']);
  assert.deepEqual(heardTags('我想把辦公室弄得安靜一點', ['辦公室']), ['辦公室', '安靜']);
});

test('每多說一句，至少多一個標籤', () => {
  const first = heardTags('客廳要安靜，白色和木頭', ['客廳']);
  // A new word.
  assert.deepEqual(heardTags('客廳要安靜，白色和木頭。保留自然光', ['客廳']), [...first, '自然光']);
  // Only words that were already heard: the sentence itself is kept.
  assert.deepEqual(heardTags('客廳要安靜，白色和木頭。多一點木頭', ['客廳']), [...first, '多一點木頭']);
  // Something to leave out is kept as said, not turned into a liked word.
  assert.deepEqual(heardTags('客廳要安靜，白色和木頭。電視牆不要木頭', ['客廳']), [...first, '電視牆不要木頭']);
  // A long sentence with no known word is shortened.
  assert.deepEqual(heardTags('幫我弄得像飯店大廳那樣氣派又不會太誇張'), ['幫我弄得像飯店大廳那樣氣…']);
});

test('沒有說出口的房間（例如從照片讀到的）排在最前面', () => {
  assert.deepEqual(heardTags('要安靜', ['書房']), ['書房', '安靜']);
  assert.deepEqual(heardTags('', []), []);
});

test('風格百分比加起來是 100，沒有喜歡的不給數字', () => {
  assert.equal(lookShares([0, 0, 0]), null);
  assert.equal(lookShares([-1, 0, -2]), null);
  assert.deepEqual(lookShares([4, 0, 0]), [100, 0, 0]);
  assert.deepEqual(lookShares([4, -1, 2]), [67, 0, 33]);
  const thirds = lookShares([1, 1, 1]);
  assert.deepEqual(thirds, [34, 33, 33]);
  assert.equal(thirds.reduce((sum, share) => sum + share, 0), 100);
});

test('猜測的把握：只喜歡 ✓、只不喜歡 ✕、兩種都有 ?', () => {
  assert.equal(guessMark(2, 0), '✓');
  assert.equal(guessMark(0, 1), '✕');
  assert.equal(guessMark(1, 1), '?');
  assert.equal(guessMark(0, 0), null);
});

test('更像哪一個：這個、灰一點、暖一點', () => {
  assert.deepEqual(feelChoices(0).map(choice => [choice.label, choice.look, choice.warm]),
    [['這個', 0, false], ['灰一點', 1, false], ['暖一點', 0, true]]);
  assert.deepEqual(feelChoices(2).map(choice => [choice.label, choice.look, choice.warm]),
    [['這個', 2, false], ['灰一點', 1, false], ['暖一點', 2, true]]);
  // The fog look is already the grey one.
  assert.deepEqual(feelChoices(1).map(choice => choice.label), ['這個', '暖一點']);
});
