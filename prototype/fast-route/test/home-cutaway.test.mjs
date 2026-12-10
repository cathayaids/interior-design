import './three-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const T = await import('three');
const { cutFactor, joinWalls, outwardNormal } = await import('../lib/home-cutaway.js');

test('外牆高度隨視角平滑變化：背面全高、正面剖低、沒有鏡頭時全部剖低', () => {
  const view = new T.Vector3(0, 1, 1);
  assert.equal(cutFactor(0, -1, view), 1, 'a wall whose outside faces away stands full height');
  assert.equal(cutFactor(0, 1, view), 0, 'a wall whose outside faces the camera is cut');
  assert.equal(cutFactor(1, 0, view), 1, 'a side wall seen edge-on stays up');
  const half = cutFactor(Math.cos(0.17), Math.sin(0.17), view);
  assert.ok(half > 0 && half < 1, 'turning walls move between the two heights');
  assert.equal(cutFactor(0, -1, null), 0);
});

test('同一直線上的外牆段接成一面，讓畫作能掛在跨接縫的床上方', () => {
  const base = {n: [-1, 0], thickness: 0.12, tall: 2.6};
  const walls = [
    {...base, a: [0, 2.5], u: [0, 1], length: 2.5, cuts: [{start: 0.5, end: 1.5, sill: 0.9, head: 2.1}]},
    {...base, a: [0, 2.5], u: [0, -1], length: 2.5, cuts: []},
    {...base, n: [0, -1], a: [0, 0], u: [1, 0], length: 4, cuts: []},
  ];
  const joined = joinWalls(walls);
  assert.equal(joined.length, 2);
  const left = joined.find(w => w.n[0] === -1);
  assert.ok(Math.abs(left.length - 5) < 1e-9);
  assert.deepEqual(left.a, [0, 0]);
  assert.ok(Math.abs(left.cuts[0].start - 3) < 1e-9 && Math.abs(left.cuts[0].end - 4) < 1e-9, 'openings keep their place along the joined wall');
});

test('外牆的朝外方向指向沒有房間的一側', () => {
  const room = {id: 'r', polygon: [[0, 0], [4, 0], [4, 3], [0, 3]]};
  const rooms = new Map([['r', room]]);
  assert.deepEqual(outwardNormal({a: [0, 0], b: [4, 0], left: null, right: 'r'}, rooms).map(v => Math.round(v) + 0), [0, -1]);
  assert.deepEqual(outwardNormal({a: [4, 0], b: [4, 3], left: 'r', right: null}, rooms).map(v => Math.round(v) + 0), [1, 0]);
  assert.equal(outwardNormal({a: [0, 0], b: [0, 3], left: 'r', right: 'q'}, rooms), null, 'a partition has no outside');
});
