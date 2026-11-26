import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePlacementFields } from '../lib/placement-catalog.js';
import { PLACEMENT_RULES, validatePlacementRules } from '../lib/placement-rules.js';
import { evaluatePlacements } from '../lib/placement-validation.js';
import { validateRoomDesign } from '../lib/room-design-validation.js';
import { comparePlacementRules } from '../../../scripts/compare-placement-rules.mjs';
import { access, baseline, fixtureRooms, placement } from './fixtures/placement-rooms.mjs';

const room = (id) => fixtureRooms.find((room) => room.id === id);
const evaluate = (id, options = {}) => evaluatePlacements({ ...room(id), profile: baseline, ...options });
const finding = (report, ruleId) => report.findings.find((entry) => entry.ruleId === ruleId);

test('acceptance 1: a bed 50 cm from a wardrobe blocks the 60 cm access rule', () => {
  const report = evaluate('wardrobe-gap-50');
  const conflict = finding(report, 'placement.access');
  assert.equal(report.applicable, false);
  assert.deepEqual(conflict.objects, ['wardrobe', 'bed']);
  assert.equal(conflict.direction, 'front');
  assert.equal(conflict.deficitCm, 10);
  assert.equal(conflict.data, 'verified');
  assert.match(conflict.suggestion, /10 公分/);
});

test('acceptance 2: a shareable dining chair clearance can overlap an open aisle', () => {
  const report = evaluate('dining-walkway');
  assert.equal(report.applicable, true);
  assert.equal(report.findings.length, 0);
  const exclusive = placement('chair', 'dchair', 0, 0, {
    item: { clearance: { front: access(75) }, clearanceSource: 'measured' },
  });
  const next = evaluate('dining-walkway', { placements: [exclusive] });
  assert.deepEqual(finding(next, 'placement.access').objects, ['chair', 'aisle-a']);
  const blocked = evaluate('dining-walkway', {
    placements: [...room('dining-walkway').placements, placement('box', 'cabinet', 0, 0.72, { w: 0.25, d: 0.25 })],
  });
  assert.equal(finding(blocked, 'placement.aisle').severity, 'conflict');
});

test('acceptance 3: rug, table support and disjoint vertical bands permit overlap', () => {
  assert.equal(evaluate('layers').findings.length, 0);
  const physicalChair = placement('chair', 'chair', 0, 0);
  const blockingCase = evaluatePlacements({ placements: [physicalChair, placement('cabinet', 'cabinet', 0, 0)] });
  assert.equal(finding(blockingCase, 'placement.collision').severity, 'conflict');
  const raisedChair = placement('chair', 'chair', 0, 0, { y: 0.2 });
  const table = placement('table', 'dtable', 0, 0);
  assert.equal(finding(evaluatePlacements({ placements: [raisedChair, table] }), 'placement.collision').severity, 'conflict');
});

test('acceptance 4: missing clearance and unapproved numbers are explicitly unverified and do not block', () => {
  const fixtures = [placement('chest', 'unknown', 0, 0), placement('wardrobe', 'hinged-wardrobe', 0, 1.1)];
  const report = evaluatePlacements({ placements: fixtures });
  assert.equal(report.applicable, true);
  for (const id of ['chest', 'wardrobe']) {
    assert.ok(report.checks.some(({ ruleId, objects, data }) =>
      ruleId === 'placement.access' && objects[0] === id && data === 'unverified'));
  }
});

test('acceptance 5: a 2 cm deficit is a warning and remains applicable', () => {
  const report = evaluate('wardrobe-gap-58');
  const result = finding(report, 'placement.access');
  assert.equal(report.applicable, true);
  assert.equal(result.severity, 'warning');
  assert.equal(result.deficitCm, 2);
});

test('acceptance 6: compare frozen rooms when thresholds change, with old and new outcomes', () => {
  const revised = structuredClone(baseline);
  revised.version = 'fixture-r2';
  revised.categories['hinged-wardrobe'].clearance.front.cm = 52;
  const report = comparePlacementRules(baseline, revised);
  assert.equal(report.roomsChecked, 5);
  assert.deepEqual(report.differences.map(({ room }) => room), ['wardrobe-gap-50', 'wardrobe-gap-58']);
  assert.equal(report.differences[0].before.applicable, false);
  assert.equal(report.differences[0].after.applicable, true);
  assert.deepEqual(comparePlacementRules(baseline, baseline).differences, []);
  assert.throws(() => comparePlacementRules(baseline, { ...revised, version: baseline.version }), /new profile version/);
});

test('acceptance 7: official specs validate separately and do not enter placement evaluation', () => {
  const specs = { care: { value: 'Wipe dry', source: 'official-site', date: '2026-11-26' } };
  assert.deepEqual(validatePlacementFields({ specs, needs: ['power'], knockdown: false }), []);
  assert.match(validatePlacementFields({ specs: { price: { value: '800', source: 'manual', date: '2026-11-26' } } })[0], /offers/);
  assert.match(validatePlacementFields({ specs: { care: { ...specs.care, date: '2026-02-30' } } })[0], /date/);
  const source = room('wardrobe-gap-50').placements;
  const withSpecs = source.map((p) => ({ ...p, item: { ...p.item, specs, needs: ['power'], knockdown: true } }));
  assert.deepEqual(evaluate('wardrobe-gap-50'), evaluate('wardrobe-gap-50', { placements: withSpecs }));
});

test('source and precedence: variant then item then category, one direction at a time', () => {
  const item = { clearance: { front: access(70), side: access(40) }, clearanceSource: 'derived' };
  const variant = { size: { w: 100, d: 60, h: 180 }, sizeSource: 'stated', clearance: { front: access(40) }, clearanceSource: 'written' };
  const original = room('wardrobe-gap-50').placements;
  const wardrobe = placement('wardrobe', 'hinged-wardrobe', 0, 0, { item, variant });
  const result = evaluate('wardrobe-gap-50', { placements: [wardrobe, original[1]] });
  assert.equal(result.applicable, true);
  const front = result.checks.find((check) => check.objects[0] === 'wardrobe' && check.direction === 'front');
  assert.equal(front.data, 'verified');
  assert.ok(result.checks.some((check) => check.objects[0] === 'wardrobe' && check.direction === 'left' && check.data === 'derived'));
  assert.deepEqual(validatePlacementFields(item), []);
  assert.notEqual(validatePlacementFields({ clearance: item.clearance }).length, 0);
  assert.deepEqual(validatePlacementRules(PLACEMENT_RULES), []);
  assert.notEqual(validatePlacementRules({ ...baseline, categories: { bed: { ...baseline.categories.bed, source: null } } }).length, 0);
});

test('hardware depth missing is unknown; a known door depth adds to the standing clearance', () => {
  const revised = {
    ...baseline, categories: {
      ...baseline.categories,
      'hinged-wardrobe': { ...PLACEMENT_RULES.categories['hinged-wardrobe'], publication: 'frozen' },
    },
  };
  const original = room('wardrobe-gap-50').placements;
  assert.equal(evaluate('wardrobe-gap-50', { profile: revised }).applicable, true);
  const [wardrobe, bed] = original;
  const result = evaluate('wardrobe-gap-50', { profile: revised, placements: [{ ...wardrobe, mechanism: { doorDepthCm: 40 } }, bed] });
  assert.equal(finding(result, 'placement.access').deficitCm, 50);
});

test('reopening promotes no new current-version conflicts to red, while applying still enforces them', () => {
  const prior = structuredClone(baseline);
  prior.version = 'fixture-pre';
  prior.categories['hinged-wardrobe'].clearance.front.cm = 35;
  const previous = evaluate('wardrobe-gap-50', { profile: prior });
  const report = evaluate('wardrobe-gap-50', { mode: 'reopen', previous });
  assert.equal(report.rulesUpdated, true);
  assert.match(report.rulesUpdateMessage, /新版/);
  assert.equal(finding(evaluate('wardrobe-gap-50', { mode: 'reopen' }), 'placement.access').severity, 'warning');
  assert.equal(finding(report, 'placement.access').severity, 'warning');
  assert.equal(finding(evaluate('wardrobe-gap-50', { previous }), 'placement.access').severity, 'conflict');
});

test('assemble, alternatives and evaluate share rule IDs and report no-fit for a required cabinet with too little wall', () => {
  const context = room('unavailable-wall-span');
  const evaluateResult = validateRoomDesign('evaluate', { ...context, current: context.placements });
  const candidate = { id: 'one', placements: context.placements, replacement: context.placements[0] };
  for (const action of ['assemble', 'alternatives']) {
    const result = validateRoomDesign(action, {
      ...context, candidates: [candidate], current: context.placements, targetId: 'cabinet',
    });
    assert.equal(result.outcome, 'no_fit');
    assert.deepEqual(result.options[0].validation, evaluateResult);
    assert.deepEqual(result.blockers[0].linkedRules, ['placement.required', 'placement.wall']);
    assert.match(result.blockers[0].suggestion, /100 公分/);
  }
  assert.deepEqual(context.placements[0].item.wall, 'require');
});

test('assembly preserves required and locked placements and rejects a replacement of a locked item', () => {
  const source = room('wardrobe-gap-50');
  const result = validateRoomDesign('assemble', { ...source, current: source.placements, lockedIds: ['bed'],
    candidates: [{ id: 'missing', placements: [] }] });
  assert.equal(result.outcome, 'no_fit');
  assert.ok(result.blockers.some((entry) => entry.ruleId === 'placement.required' && entry.objects[0] === 'wardrobe'));
  assert.ok(result.blockers.some((entry) => entry.ruleId === 'placement.locked' && entry.objects[0] === 'bed'));
  const good = validateRoomDesign('alternatives', {
    ...source, current: source.placements, targetId: 'bed',
    candidates: [{ id: 'moved', replacement: { ...source.placements[1], z: 1.5 } }],
  });
  assert.equal(good.outcome, 'ok');
});

test('rotated footprints and local-front clearance use the same Y-up convention', () => {
  const wardrobe = placement('wardrobe', 'hinged-wardrobe', 0, 0, { turn: Math.PI / 2 });
  const bed = placement('bed', 'bed', 1.1, 0, { turn: Math.PI / 2 });
  const report = evaluate('wardrobe-gap-50', { placements: [wardrobe, bed] });
  assert.equal(finding(report, 'placement.access').deficitCm, 10);
  // The bounding rectangles in world axes overlap, but these parallel rotated boxes are disjoint.
  const a = placement('a', 'unknown', 0, 0, { w: 2, d: 0.2, turn: Math.PI / 4 });
  const b = placement('b', 'unknown', 0.3, 0.3, { w: 2, d: 0.2, turn: Math.PI / 4 });
  assert.equal(evaluatePlacements({ placements: [a, b] }).findings.length, 0);
});

test('known zones use height bands; missing height is unknown; concave room cuts block a footprint', () => {
  const window = { id: 'open-window', kind: 'window', x: 0, z: 0, w: 1, d: 1, y: 1, h: 1, source: 'measured' };
  const low = placement('cabinet', 'cabinet', 0, 0, { h: 0.95 });
  assert.equal(evaluatePlacements({ placements: [low], geometry: { zones: [window] } }).findings.length, 0);
  const high = placement('cabinet', 'cabinet', 0, 0, { h: 1.2 });
  assert.equal(finding(evaluatePlacements({ placements: [high], geometry: { zones: [window] } }), 'placement.window').severity, 'conflict');
  const notMeasured = placement('art', 'decor', 0, 0, { item: { wall: 'mounted' } });
  const unknown = evaluatePlacements({ placements: [notMeasured], geometry: { zones: [window] } });
  assert.ok(unknown.checks.some(({ ruleId, data }) => ruleId === 'placement.window' && data === 'unverified'));
  const polygon = [[-2, -2], [2, -2], [2, 2], [0.2, 2], [0.2, -0.1], [-0.2, -0.1], [-0.2, 2], [-2, 2]];
  const shape = evaluatePlacements({ placements: [low], geometry: { bounds: { polygon, h: 3, source: 'measured' } } });
  assert.equal(finding(shape, 'placement.outside').severity, 'conflict');
});

test('empty candidate sets report why no option is applicable', () => {
  const report = validateRoomDesign('assemble', { current: [], candidates: [] });
  assert.equal(report.outcome, 'no_fit');
  assert.equal(report.blockers[0].ruleId, 'placement.no-candidate');
  assert.equal(report.blockers[0].data, 'unverified');
});

test('zero or reduced item access is a valid sliding wardrobe override', () => {
  for (const cm of [0, 10]) {
    const item = { clearanceSource: 'written', clearance: { front: access(cm) } };
    assert.deepEqual(validatePlacementFields(item), []);
    const wardrobe = placement('wardrobe', 'hinged-wardrobe', 0, 0, { item });
    assert.equal(evaluate('wardrobe-gap-50', { placements: [wardrobe, room('wardrobe-gap-50').placements[1]] }).applicable, true);
  }
});
