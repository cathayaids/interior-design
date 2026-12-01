import { test } from 'node:test';
import assert from 'node:assert/strict';
import { photoFinish } from '../lib/photo-finish.js';

test('painted walls the photo reader names as 塗裝牆面 map to the paint finishes', () => {
  assert.equal(photoFinish('wallMaterial', '米白色塗裝牆面')?.proposalWall, true);
  assert.deepEqual(photoFinish('wallMaterial', '米白色塗裝牆面'), photoFinish('wallMaterial', '米白色漆面牆'));
  assert.deepEqual(photoFinish('wallMaterial', '淺灰色塗裝牆面'), photoFinish('wallMaterial', '淺灰色乳膠漆'));
});

test('mixed or unknown surfaces stay observations', () => {
  assert.equal(photoFinish('wallMaterial', '玻璃隔間、深色漆面牆'), null);
  assert.equal(photoFinish('wallMaterial', '木皮牆板'), null);
  assert.equal(photoFinish('floorMaterial', '米色石紋磁磚')?.floorType, 'tile');
  assert.equal(photoFinish('wallMaterial', '米色石紋磁磚')?.wallType, 'tile');
});
