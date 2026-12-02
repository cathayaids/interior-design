import test from 'node:test';
import assert from 'node:assert/strict';
import { roomPhotosAnswer, readRoomPhotos } from '../lib/plan-client.js';

const photo = {room:'書房', floorMaterial:'淺色木地板', wallMaterial:'白牆', largeFurniture:[{label:'書桌', confidence:'high'}],
  confidence:{room:'high', windowType:'medium', floorMaterial:'high', wallMaterial:'medium'}, observations:['窗在右側']};

test('an album answer keeps the reading and a checked estimate', () => {
  const answer = roomPhotosAnswer({photo, estimate:{lengthM:3.62, widthM:2.9, basis:'參考照片中的門', sources:[3, 1, 3]}}, 4);
  assert.equal(answer.photo.room, '書房');
  assert.deepEqual(answer.estimate, {lengthM:3.62, widthM:2.9, basis:'參考照片中的門', sources:[1, 3]});
});

test('a low-confidence or malformed estimate becomes null; the clues stay', () => {
  for (const estimate of [null, {lengthM:0.4, widthM:3, basis:'x', sources:[1]}, {lengthM:3, widthM:3, basis:'', sources:[1]},
    {lengthM:3, widthM:3, basis:'門高', sources:[1, 7]}, {lengthM:3, widthM:3, basis:'門高', sources:[2]}, {lengthM:'3', widthM:3, basis:'門高', sources:[1, 2]}]) {
    const answer = roomPhotosAnswer({photo, estimate}, 3);
    assert.equal(answer.estimate, null);
    assert.equal(answer.photo.floorMaterial, '淺色木地板');
  }
});

test('errors pass through; a missing reading is a failure', () => {
  assert.deepEqual(roomPhotosAnswer({error:'busy'}, 3, false), {error:'busy'});
  assert.deepEqual(roomPhotosAnswer({estimate:{lengthM:3, widthM:3, basis:'門高', sources:[1]}}, 3), {error:'failed'});
});

test('the request sends mode room-photos with every compressed photo', async () => {
  let sent;
  const fetchImpl = async (url, init) => { sent = {url, body:JSON.parse(init.body)}; return new Response(JSON.stringify({photo, estimate:null})); };
  const compress = async file => new Blob([file.name], {type:'image/jpeg'});
  const files = ['a', 'b', 'c'].map(name => new File(['x'], name, {type:'image/png'}));
  const answer = await readRoomPhotos(files, new AbortController().signal, {fetchImpl, compress});
  assert.equal(sent.url, '/api/read-plan');
  assert.equal(sent.body.mode, 'room-photos');
  assert.deepEqual(sent.body.photos.map(item => [item.media, atob(item.data)]), [['image/jpeg', 'a'], ['image/jpeg', 'b'], ['image/jpeg', 'c']]);
  assert.equal(answer.estimate, null);
});

test('length and width are the screen axes: a length shorter than the width keeps its order', () => {
  const answer = roomPhotosAnswer({photo, estimate:{lengthM:3.2, widthM:5.1, basis:'參考照片中的固定設備', sources:[2, 1]}}, 3);
  assert.deepEqual([answer.estimate.lengthM, answer.estimate.widthM, answer.estimate.sources], [3.2, 5.1, [1, 2]]);
});
