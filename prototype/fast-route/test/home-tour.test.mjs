import './three-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const T = await import('three');
const { videoFormat, furnitureObstacles } = await import('../lib/home-tour.js');

test('the video is H.264 MP4 where the browser can, else WebM, and a bare MP4 only as a last resort', async () => {
  const offering = list => type => list.includes(type);
  assert.deepEqual(videoFormat(offering(['video/mp4;codecs=avc1', 'video/mp4', 'video/webm'])), {type:'video/mp4;codecs=avc1', extension:'mp4'});
  // a Chromium without H.264 says yes to a bare video/mp4 but records VP9 in it
  assert.deepEqual(videoFormat(offering(['video/mp4', 'video/webm;codecs=vp9', 'video/webm'])), {type:'video/webm;codecs=vp9', extension:'webm'});
  assert.deepEqual(videoFormat(offering(['video/mp4'])), {type:'video/mp4', extension:'mp4'});
  assert.equal(videoFormat(offering([])), null);
});

test('the walk keeps clear of furniture on the floor, not of rugs, ceiling lamps or the merged draw meshes', () => {
  const piece = (name, size, at) => {
    const holder = new T.Group();
    holder.name = name;
    const mesh = new T.Mesh(new T.BoxGeometry(...size));
    mesh.position.set(...at);
    holder.add(mesh);
    return holder;
  };
  const room = new T.Group();
  room.name = 'furniture:living';
  room.add(piece('sofa', [2, 0.8, 0.9], [1, 0.4, 2]));
  room.add(piece('rug', [2, 0.02, 1.5], [1, 0.01, 1]));
  room.add(piece('pendant', [0.5, 0.3, 0.5], [1, 2.4, 1]));
  room.add(piece('merged:wood', [8, 1, 6], [0, 0.5, 0]));
  const model = new T.Group();
  model.add(room, piece('walls', [10, 3, 0.1], [0, 1.5, 0]));
  const obstacles = furnitureObstacles(model);
  assert.equal(obstacles.length, 1);
  const [sofa] = obstacles;
  for (const [key, value] of Object.entries({x0:0, x1:2, z0:1.55, z1:2.45})) assert.ok(Math.abs(sofa[key] - value) < 1e-6, key);
});
