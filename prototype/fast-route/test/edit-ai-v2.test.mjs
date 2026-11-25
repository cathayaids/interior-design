import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from './catalog-env.mjs';
import { apply, emptyRoomState, setCatalog, validate } from '../lib/edit-commands.js';
import { mockPlan } from '../lib/edit-ai.js';

const { cat } = loadCatalog();
before(() => setCatalog(cat));
const living = (edits = emptyRoomState()) => ({ w: 5, d: 4.2, h: 2.8, space: '客廳', edits, baseStyle: '無印日式' });
const plan = (text, room = living()) => mockPlan(text, room);
const strip = ({ said, ...c }) => c;

test('surfaces, cabinet parts and the ceiling by name', () => {
  assert.deepEqual(plan('客廳牆換灰泥壁紙').commands.map(strip), [{ op: 'material', target: 'wall:all', material: 'wall/藝術灰泥' }]);
  assert.deepEqual(plan('系統櫃門片換胡桃木').commands.map(strip), [{ op: 'material', target: 'cabinet:door', material: 'door/胡桃木皮' }]);
  assert.deepEqual(plan('左牆換清水模').commands.map(strip), [{ op: 'material', target: 'wall:west', material: 'wall/清水模' }]);
  assert.deepEqual(plan('檯面換大理石').commands.map(strip), [{ op: 'material', target: 'cabinet:top', material: 'top/大理石紋' }]);
  assert.deepEqual(plan('把手換黃銅').commands.map(strip), [{ op: 'material', target: 'cabinet:handle', material: 'handle/黃銅把手' }]);
  assert.deepEqual(plan('天花板換木格柵').commands.map(strip), [{ op: 'material', target: 'ceiling', material: 'ceiling/木格柵' }]);
  assert.deepEqual(plan('地板換水磨石').commands.map(strip), [{ op: 'material', target: 'floor', material: 'floor/水磨石' }]);
  for (const c of plan('客廳牆換灰泥壁紙，系統櫃門片換胡桃木，地板換水磨石').commands) assert.equal(validate(living(), c).ok, true, JSON.stringify(c));
});

test('styles and mood words', () => {
  assert.deepEqual(plan('客廳換成侘寂風').commands.map(strip), [{ op: 'style', style: '侘寂', mode: 'all' }]);
  const keepSofa = plan('改成日式但保留沙發').commands.map(strip);
  assert.equal(keepSofa.at(-1).mode, 'untouched');
  assert.equal(keepSofa.at(-1).style, '無印日式');
  assert.deepEqual(plan('套用灰泥茶席').commands.map(strip), [{ op: 'style', style: '侘寂', look: '灰泥茶席', mode: 'all' }]);
  const cool = { ...living(), baseStyle: '現代簡約' };
  const warmer = plan('再溫暖一點', cool).commands;
  assert.ok(warmer.length > 0 && warmer.every((c) => c.op === 'material'));
  assert.ok(plan('深一點', cool).commands.length > 0);
  assert.match(plan('再溫暖一點').unknown[0]?.reason ?? '', /已經最接近/, 'a warm room says so instead of pretending');
});

test('library pieces with place words, any-angle turns, and locks respected', () => {
  const add = strip(plan('窗邊加一張中古躺椅').commands[0]);
  assert.equal(add.item, 'lib:loungeChair');
  assert.ok(add.z < -1.05, 'on the window side');
  const lamp = strip(plan('窗邊加一盞立燈').commands[0]);
  assert.equal(lamp.item, 'lamp');
  assert.ok(lamp.z < -1.05);
  assert.equal(validate(living(), lamp).ok, true);
  const turn = strip(plan('沙發轉 45 度').commands[0]);
  assert.ok(Math.abs(turn.ry - Math.PI / 4) < 1e-9);
  const locked = living(apply(emptyRoomState(), { op: 'lock', target: 'sofa', locked: true }));
  assert.match(validate(locked, plan('沙發轉 45 度', locked).commands[0]).reason, /已鎖定/);
});

test('phase-1 sentences still mean what they meant', () => {
  assert.deepEqual(strip(plan('牆換暖白').commands[0]), { op: 'material', target: 'wall', material: 'warm' });
  assert.deepEqual(strip(plan('地板換深色').commands[0]), { op: 'material', target: 'floor', material: 'dark' });
  assert.deepEqual(strip(plan('沙發換霧灰').commands[0]), { op: 'material', target: 'sofa', material: 'fog' });
  assert.equal(strip(plan('沙發往窗邊移 50 公分').commands[0]).op, 'move');
});
