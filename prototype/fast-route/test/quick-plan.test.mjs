// #119 B2／B3: what a read plan says, the plan in a look's colours, the white model and the bundled sample.
import { paletteFor } from '../lib/style-palettes.js';
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { planResponseFromAnalysis } from '../lib/plan.js';
import { generatedRoomLook, styleSwatches } from '../lib/design-proposal.js';
import { normalizeDesignStyles, STYLE_LABELS } from '../lib/generative-design.js';
import { STYLE_CASES } from '../lib/style-cases.js';
import { fitToShape, roomGeometry, shapePieces } from '../lib/home-model.js';
import { roomLayout } from '../lib/layout.js';
import { factsText, planFacts, planSvg, roomPing, SAMPLE_PLAN_ANALYSIS, swatchSvg, whiteModelSvg } from '../lib/quick-plan.js';

const KINDS = {客廳:'客廳', 廚房:'廚房', 衛浴:'衛浴', 主臥:'臥室', 次臥:'臥室'};
const sample = planResponseFromAnalysis(SAMPLE_PLAN_ANALYSIS);
const rooms = sample.rooms.map(room => ({id:room.id, name:room.name, kind:KINDS[room.name], w:room.len, d:room.wid}));

test('the bundled sample parses like an upload, with a measured outline for every room', () => {
  assert.ok(sample.homeModel, 'geometry accepted');
  assert.deepEqual(sample.homeModel.rooms.map(room => room.name), ['客廳', '廚房', '衛浴', '主臥', '次臥']);
  assert.equal(sample.homeModel.source.kind, 'plan');
});

test('the bundled sample fits the principal furniture in every room without blocking its openings', () => {
  const home = sample.homeModel;
  const principal = {客廳:['sofa', 'table'], 廚房:['counter', 'upper'], 衛浴:['vanity', 'toilet', 'shower'], 主臥:['bed'], 次臥:['bed']};
  assert.equal(home.openings.filter(opening => opening.kind === 'door').length, 5);
  for (const room of home.rooms) {
    const size = roomGeometry(home, room.id);
    const layout = roomLayout(size);
    const excluded = new Set(fitToShape(size, layout).map(issue => issue.key));
    const fitted = new Set(shapePieces(layout).filter(piece => !excluded.has(piece.key)).map(piece => piece.key));
    for (const key of principal[room.name]) assert.ok(fitted.has(key), room.name + ' ' + key);
  }
});

test('the reading is said once: rooms, 坪, windows and the entrance', () => {
  const facts = planFacts(sample.homeModel, rooms);
  assert.deepEqual({bedrooms:facts.bedrooms, livings:facts.livings, windows:facts.windows, entrances:facts.entrances}, {bedrooms:2, livings:1, windows:6, entrances:1});
  assert.equal(facts.ping, 19);   // 62.3 m² / 3.3058
  assert.equal(factsText(facts), '2 房 1 廳・約 19 坪・6 扇窗・1 個大門');
});

test('a reading without a plan outline counts the rooms by their sides and leaves out what it could not read', () => {
  const facts = planFacts(null, [{id:'a', kind:'書房', w:'3.2', d:'2.8'}]);
  assert.equal(factsText(facts), '1 個空間・約 2.7 坪');
  assert.equal(roomPing(null, {id:'a', w:'', d:''}), null);
});

test('each room is given in 坪 from its outline (A7 #11), not in millimetres', () => {
  assert.equal(roomPing(sample.homeModel, {id:sample.homeModel.rooms[3].id}), 4.5);   // 主臥 4.4 × 3.4 m
});

test('the plan takes the floor and wall colours of the look picked', () => {
  const kinds = new Map(rooms.map(room => [room.id, room.kind]));
  const oak = planSvg(sample.homeModel, {kinds, floor:'#aaaaaa', wall:'#bbbbbb'});
  assert.match(oak, /data-plan-room="r1"[^>]*fill="#aaaaaa"/);
  assert.match(oak, /data-plan-room="r2"[^>]*fill="#bbbbbb"/, 'the kitchen takes the wall colour');
  assert.match(oak, /role="img" aria-label="讀到的平面圖"/);
  assert.match(oak, />主臥</);
});

test('the white model includes each room and its walls while the design is being prepared', () => {
  const model = whiteModelSvg(sample.homeModel);
  assert.match(model, /data-model-room="r1"[^>]*fill="#f6f4ef"/);
  assert.match(model, /data-model-room="r4"[^>]*fill="#f6f4ef"/);
  assert.equal((model.match(/<polygon/g) ?? []).length, sample.homeModel.rooms.length + sample.homeModel.walls.length);
});

test('every look has four swatches drawn from the colours its rooms use', () => {
  for (let index = 0; index < STYLE_LABELS.length; index++) {
    const swatches = styleSwatches(index);
    assert.deepEqual(swatches.map(item => item.label), ['地板', '牆面', '布料', '木作']);
    assert.ok(swatches.every(item => /^#[0-9a-f]{6}$/i.test(item.color)), 'look ' + index);
  }
  assert.deepEqual(styleSwatches(STYLE_LABELS.length), []);
  assert.match(swatchSvg(styleSwatches(0)), /aria-label="地板、牆面、布料、木作"/);
});

test('original case IDs append to saved styles and are accepted by the design service', () => {
  assert.deepEqual(STYLE_LABELS.slice(0, 6), ['靜謐橡木', '霧灰極簡', '墨綠復古', '暖光木質', '日式無印', '書牆收納']);
  for (const {index, name} of STYLE_CASES) {
    assert.equal(STYLE_LABELS[index], name);
    assert.deepEqual(normalizeDesignStyles([{index, weight:70}, {index:0, weight:30}]), [
      {index, weight:.7}, {index:0, weight:.3},
    ]);
  }
  assert.equal(normalizeDesignStyles([{index:STYLE_LABELS.length, weight:100}]), null);
});

test('case swatches are the actual finishes even when generation suggests a general palette', () => {
  const proposedFinishes = {palette:'sage', floor:'oak', desk:'window'};
  const finishes = STYLE_CASES.map(({index}) => {
    const look = generatedRoomLook({}, proposedFinishes, [{index, weight:100}]);
    assert.deepEqual(styleSwatches(index).slice(0, 3).map(item => item.color), [look.floor, look.wall, look.sofa]);
    return look.floor + look.wall + look.sofa;
  });
  assert.equal(new Set(finishes).size, STYLE_CASES.length);
  // The first generative looks (0–5) have palettes too; a proposed palette or floor no longer repaints them.
  const legacy = generatedRoomLook({}, proposedFinishes, [{index:0, weight:100}]);
  assert.deepEqual([legacy.floor, legacy.wall], [paletteFor(0).floor[1], paletteFor(0).wall[1]]);
});
