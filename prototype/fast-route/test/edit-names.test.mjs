import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describe, nameOf } from '../lib/edit-commands.js';

// AD-032: no raw keys in anything the homeowner reads (「curtain→亞麻」 was shown in the style tune preview).
test('style parts get a Chinese name in every room, never the raw key', () => {
  for (const space of ['客廳', '臥室', '書房', '餐廳', '廚房', '衛浴']) {
    for (const key of ['sofa', 'rug', 'curtain', 'lamp', 'floor', 'ceiling', 'wall:north', 'cabinet:door']) {
      const name = nameOf(key, space);
      assert.doesNotMatch(name, /[a-z]/i, `${space} ${key} → ${name}`);
    }
  }
});

test('a material edit on a part the room has no piece for reads in Chinese', () => {
  assert.equal(describe({ op: 'material', target: 'curtain', material: '亞麻' }, { space: '臥室' }), '窗簾換成亞麻');
  assert.doesNotMatch(describe({ op: 'material', target: 'rug', material: '羊毛' }, { space: '書房' }), /rug/);
});
