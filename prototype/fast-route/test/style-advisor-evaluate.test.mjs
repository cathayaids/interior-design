import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from './catalog-env.mjs';
import { roomLayout } from '../lib/layout.js';
import { aisleWidth, apply, emptyRoomState, setCatalog, validate } from '../lib/edit-commands.js';
import { alternatives, clashes, learn, learnFromCommand, preferenceFit, recommendLooks, roomItems, styleFit, tune, uncertainGroups } from '../lib/style-advisor.js';
import { effectiveMaterials } from '../lib/style-library.js';
import { evaluate, pinsOf } from '../lib/evaluate.js';

const { cat, reco } = loadCatalog();
before(() => setCatalog(cat));
const living = (edits = emptyRoomState()) => ({ w: 5, d: 4.2, h: 2.8, space: '客廳', edits });
const bedroom = (edits = emptyRoomState()) => ({ w: 4.2, d: 3.8, h: 2.7, space: '臥室', edits });

test('recommended looks: 3–5 cards with fit, a reason and commands; learning moves them toward what was liked', () => {
  const plain = recommendLooks(cat, reco, reco.fresh(), emptyRoomState(), '無印日式', 4);
  assert.equal(plain.length, 4);
  for (const card of plain) {
    assert.ok(card.fit === null && card.why && card.commands[0].op === 'style', 'no fit number before anything is learned');
    assert.equal(validate(living(), card.commands[0]).ok, true);
  }
  assert.ok(plain.some((c) => c.style === '無印日式'), 'close to the current style while nothing is learned');
  let prefs = reco.fresh();
  const industrial = cat.lookItems(cat.LOOKS.find((lk) => lk.style === '工業風'));
  for (let i = 0; i < 6; i++) prefs = learn(reco, prefs, industrial, true);
  const learned = recommendLooks(cat, reco, prefs, emptyRoomState(), '無印日式', 4);
  assert.ok(learned.slice(0, 2).some((c) => ['工業風', '現代簡約'].includes(c.style)), learned.map((c) => c.style).join());
  assert.match(learned[0].why, /你偏好/);
  assert.ok(learned[0].fit > 50 && learned[0].fit <= 100);
  assert.equal(preferenceFit(cat, reco, reco.fresh(), emptyRoomState(), '工業風'), null, 'nothing learned: no number');
  assert.ok(preferenceFit(cat, reco, prefs, emptyRoomState(), '工業風') > preferenceFit(cat, reco, prefs, emptyRoomState(), '韓系奶油'), 'liked industrial rooms fit better');
  assert.equal(JSON.parse(JSON.stringify(prefs)).mu.length, reco.TAGS.length, 'preferences save as plain JSON');
  assert.ok(uncertainGroups(reco, prefs).length === 2);
  assert.ok(learnFromCommand(cat, reco, reco.fresh(), { op: 'material', target: 'floor', material: 'floor/胡桃木' }).n === 1);
});

test('tuning sliders pick the closest catalogue options and never pick a clashing pair', () => {
  const warmDark = tune(cat, emptyRoomState(), '日光北歐', { warmth: 1, depth: 1, era: 'retro' });
  assert.ok(warmDark.length > 0 && warmDark.every((c) => c.op === 'material'));
  let edits = emptyRoomState();
  for (const c of warmDark) edits = apply(edits, c);
  const m = effectiveMaterials(cat, { ...edits, style: { name: '日光北歐' } });
  const floor = cat.FLOORS.find((o) => `floor/${o.n}` === m.floor);
  assert.ok(floor.tags.includes('深色') || floor.tags.includes('暖調'), floor.n);
  assert.equal(clashes(cat, edits, '日光北歐').length, 0);
  const kept = tune(cat, { ...emptyRoomState(), materials: { floor: 'floor/大理石' } }, '日光北歐', { warmth: 1, depth: 1 });
  assert.ok(!kept.some((c) => c.target === 'floor'), 'hand-picked floor left alone');
});

test('alternatives fit the style; clashes are reported; fit drops when parts leave the style', () => {
  const alts = alternatives(cat, emptyRoomState(), '侘寂', 'wall:east');
  assert.ok(alts.length >= 2 && alts.every((a) => cat.WALLS.find((w) => w.n === a.name).s.includes('侘寂')));
  const clash = { ...emptyRoomState(), materials: { 'wall:north': 'wall/陶土', sofa: 'sofa/墨綠絨' } };
  assert.equal(clashes(cat, clash, '暖調復古').length, 1);
  assert.ok(styleFit(cat, emptyRoomState(), '侘寂') === 100);
  assert.ok(styleFit(cat, { ...emptyRoomState(), materials: { floor: 'floor/大理石', sofa: 'sofa/香檳絨' } }, '侘寂') < 100);
  assert.ok(roomItems(cat, emptyRoomState(), '侘寂').length >= 6);
});

test('evaluate: one findings format; feng shui follows the bed; suggestions are valid commands', () => {
  const room = bedroom();
  const g = roomLayout(room);
  const all = evaluate(g, { costs: [30, 50], baseline: [22, 42], expensive: [{ command: { op: 'material', target: 'floor', material: 'floor/灰色超耐磨' } }], space: '臥室', aisle: aisleWidth(g) });
  for (const f of all) {
    assert.ok(['budget', 'compliance', 'fengshui'].includes(f.module) && f.severity && f.message && f.source && Array.isArray(f.suggestions), JSON.stringify(f));
  }
  assert.equal(all.find((f) => f.id === 'budget-over').severity, '提醒');
  assert.ok(all.filter((f) => f.module === 'fengshui').every((f) => f.source === '風水規則示例'));
  assert.equal(all.find((f) => f.id === 'bed-window').severity, '沒問題', 'default bed head is on the solid left wall');
  // Turn the bed so its head is against the window wall: the item appears, and its suggestion turns it back.
  const wide = { w: 5, d: 4.6, h: 2.8, space: '臥室', edits: emptyRoomState() };
  const turned = { ...wide, edits: apply(apply(wide.edits, { op: 'move', target: 'bed', x: 0.4, z: -0.95 }), { op: 'rotate', target: 'bed', ry: -Math.PI / 2 }) };
  const fs = evaluate(roomLayout(turned), { on: { budget: false, compliance: false } });
  const byWindow = fs.find((f) => f.id === 'bed-window');
  assert.equal(byWindow.severity, '提醒', JSON.stringify(roomLayout(turned).layout.bed));
  assert.ok(pinsOf(fs).some((p) => p.id === 'bed-window'));
  assert.deepEqual(byWindow.suggestions, [{ op: 'rotate', target: 'bed', ry: 0 }]);
  assert.equal(evaluate(g, { on: { fengshui: false } }).some((f) => f.module === 'fengshui'), false, 'module switch');
});
