import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePlacementFields } from '../lib/placement-catalog.js';
import { PLACEMENT_RULES, validatePlacementRules } from '../lib/placement-rules.js';
import { evaluatePlacements } from '../lib/placement-validation.js';
import { validateRoomDesign } from '../lib/room-design-validation.js';
import { placementFromLayout } from '../lib/catalog-frame.js';
import { roomLayout } from '../lib/layout.js';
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

test('acceptance 4: missing clearance is explicitly unverified and does not block', () => {
  const fixtures = [placement('chest', 'unknown', 0, 0), placement('wardrobe', 'cabinet', 0, 1.1)];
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
  assert.equal(report.roomsChecked, 7);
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
  assert.notEqual(validatePlacementRules({ ...PLACEMENT_RULES, categories: { bed: { ...PLACEMENT_RULES.categories.bed, source: null } } }).length, 0);
});

test('cabinet defaults are fixed at 76 cm and retain sources', () => {
  for (const category of ['hinged-wardrobe', 'drawer-cabinet']) {
    const cabinet = placement('cabinet', category, 0, 0, { mechanism: { doorDepthCm: 45, drawerDepthCm: 50 } });
    const blocker = placement('blocker', 'cabinet', 0, 1.3);
    const report = evaluatePlacements({ placements: [cabinet, blocker] });
    assert.equal(report.rulesVersion, 'placement-v2');
    assert.equal(finding(report, 'placement.access').deficitCm, 6);
    assert.equal(finding(report, 'placement.access').severity, 'conflict');
    assert.equal(finding(report, 'placement.access').data, 'derived');
    assert.ok(PLACEMENT_RULES.categories[category].source.links.length);
  }
});

test('v2 bed access: the long sides, bedside tables beside the head do not block it (default bedroom layout)', () => {
  const size = { w: 5, d: 4.2, h: 2.8, space: '臥室' };
  const { layout } = roomLayout(size);
  const piece = (key, h) => {
    const { size: s, ...at } = placementFromLayout(key, layout[key]);
    return { id: key, ...at, item: { id: `sample:${key}`, category: key, size: { w: s.w * 100, d: s.d * 100, h: h * 100 }, sizeSource: 'measured' } };
  };
  const bed = piece('bed', 1.02), nightA = piece('nightA', 0.5), nightB = piece('nightB', 0.5);
  const room = { bounds: { x: 0, z: 0, w: size.w, d: size.d, h: size.h, source: 'measured' } };
  assert.deepEqual(evaluatePlacements({ geometry: room, placements: [bed, nightA, nightB] }).findings
    .filter((f) => f.objects[0] === 'bed'), []);
  // A cabinet 30 cm from the long side (towards +z) blocks it; nothing is checked at the head against the wall.
  const edge = bed.z + bed.item.size.w / 200;
  const cabinet = placement('cabinet', 'cabinet', bed.x + 0.3, edge + 0.3 + 0.2, { w: 0.6, d: 0.4 });
  const blocked = evaluatePlacements({ geometry: room, placements: [bed, cabinet] }).findings.filter((f) => f.ruleId === 'placement.access');
  assert.deepEqual(blocked.map((f) => [f.objects, f.direction, f.deficitCm, f.severity]), [[['bed', 'cabinet'], 'left', 30, 'conflict']]);
});

test('v2 shared walkway: a bed whose long side faces a wardrobe needs 76 cm, not 76 + 60 (5 × 5 m frozen room)', () => {
  const room = { bounds: { x: 0, z: 0, w: 5, d: 5, h: 3, source: 'measured' } };
  const wardrobe = placement('wardrobe', 'hinged-wardrobe', 0, -2.2, { h: 2 });   // against the back wall, front +z
  // A 1.5 × 2 m bed turned like layout.js (foot towards +x): its long side faces the wardrobe, 80 cm from its front.
  const bedAt = (z) => placement('bed', 'bed', 0, z, { w: 1.5, d: 2, turn: Math.PI / 2 });
  const candidate = { id: 'facing', replacement: bedAt(-1.9 + 0.8 + 0.75) };
  const run = (profile) => validateRoomDesign('alternatives', { geometry: room, profile, current: [wardrobe, bedAt(1.5)],
    targetId: 'bed', candidates: [candidate] });
  const v1 = { ...PLACEMENT_RULES, version: 'placement-v1-bed', categories: { ...PLACEMENT_RULES.categories,
    bed: { ...PLACEMENT_RULES.categories.bed, clearance: { side: { ...PLACEMENT_RULES.categories.bed.clearance.side, shareable: false } } } } };
  assert.equal(run(v1).outcome, 'no_fit');
  assert.equal(run(PLACEMENT_RULES).outcome, 'ok');
});

test('v2: only dining chairs tuck under a table; an armchair overlapping it collides', () => {
  const table = placement('table', 'dtable', 0, 0, { w: 1.4, d: 0.8, h: 0.75 });
  const at = (category) => evaluatePlacements({ placements: [table, placement('seat', category, 0, 0.3, { w: 0.5, d: 0.5, h: 0.9 })] })
    .findings.filter((f) => f.ruleId === 'placement.collision').length;
  assert.equal(at('dchair'), 0);
  assert.equal(at('chair'), 1);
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

test('zero or the v1 60 cm item access overrides the cabinet default', () => {
  for (const cm of [0, 60]) {
    const item = { clearanceSource: 'written', clearance: { front: access(cm) } };
    assert.deepEqual(validatePlacementFields(item), []);
    const wardrobe = placement('wardrobe', 'hinged-wardrobe', 0, 0, { item });
    const obstacle = placement('blocker', 'cabinet', 0, 1.22);
    assert.equal(evaluatePlacements({ placements: [wardrobe, obstacle] }).applicable, true);
  }
});

test('bedside access and comfort use both sides, and an item override replaces both defaults on that side', () => {
  const bed = placement('bed', 'bed', 0, 0);
  const left = placement('left', 'cabinet', -1.7, 0);
  const right = placement('right', 'cabinet', 1.54, 0);
  const report = evaluatePlacements({ placements: [bed, left, right] });
  assert.deepEqual(report.findings.map(({ ruleId, direction, severity }) => [ruleId, direction, severity]), [
    ['placement.comfort', 'left', 'warning'],
    ['placement.access', 'right', 'conflict'],
    ['placement.comfort', 'right', 'warning'],
  ]);
  const custom = { ...bed, item: { ...bed.item, clearance: { right: access(50) }, clearanceSource: 'measured' } };
  const revised = evaluatePlacements({ placements: [custom, left, right] });
  assert.equal(revised.applicable, true);
  assert.deepEqual(revised.findings.map(({ direction }) => direction), ['left']);
});

test('table, desk and sofa clearances keep the published distances and scope', () => {
  const seat = placement('seat', 'dchair', 0, 0.7, { d: 0.35 });
  const table = placement('table', 'dtable', 0, 0);
  const aisle = { id: 'aisle', kind: 'aisle', x: 0, z: 1.02, w: 1, d: 0.18, y: 0, h: 2 };
  assert.equal(evaluatePlacements({ placements: [table, { ...seat, hostId: table.id }], geometry: { zones: [aisle] } }).applicable, true);
  const tableResult = evaluatePlacements({ placements: [table, seat] });
  assert.match(finding(tableResult, 'placement.access').suggestion, /75 公分/);
  const desk = placement('desk', 'desk', 0, 0);
  const deskResult = evaluatePlacements({ placements: [desk, seat, { ...seat, id: 'rear', z: -1.25 }] });
  assert.match(finding(deskResult, 'placement.access').suggestion, /75 公分/);
  assert.match(finding(deskResult, 'placement.comfort').suggestion, /107 公分/);
  // v2: the 107 cm is behind the chair, in front of the desk; nothing is checked behind the desk.
  assert.deepEqual(deskResult.findings.filter((f) => f.objects.includes('rear')), []);
  assert.equal(finding(deskResult, 'placement.comfort').direction, 'front');
  const sofa = placement('sofa', 'sofa', 0, 0);
  const coffeeTable = placement('coffee-table', 'table', 0, 0.88);
  const sofaResult = evaluatePlacements({ placements: [sofa, coffeeTable] });
  assert.equal(finding(sofaResult, 'placement.comfort').severity, 'warning');
  assert.match(finding(sofaResult, 'placement.comfort').suggestion, /40 公分/);
  assert.equal(finding(evaluatePlacements({ placements: [sofa, { ...coffeeTable, item: { category: 'cabinet' },
    size: { w: 1, d: 0.6, h: 1 } }] }), 'placement.comfort'), undefined);
});

test('v1 aisle width distinguishes recommendation, minimum, tolerance and missing measurements', () => {
  for (const [widthCm, ruleId, severity] of [
    [76, undefined, undefined],
    [60, 'placement.aisle-comfort', 'warning'],
    [58, 'placement.aisle-width', 'warning'],
    [57.9, 'placement.aisle-width', 'conflict'],
    [undefined, undefined, undefined],
  ]) {
    const report = evaluatePlacements({ placements: [], geometry: {
      measurements: { aisleWidths: [{ aisleId: 'aisle-1', blockerId: 'chair-1', widthCm, source: 'measured' }] },
    } });
    assert.equal(report.findings[0]?.ruleId, ruleId);
    assert.equal(report.findings[0]?.severity, severity);
    if (widthCm === undefined) assert.equal(report.checks[0].data, 'unverified');
    if (ruleId) assert.deepEqual(report.findings[0].objects, ['aisle-1', 'chair-1']);
    if (widthCm === 58) assert.equal(report.findings[0].deficitCm, 2);
  }
});

test('v1 door-to-bed distance is a 91 cm recommendation independent of door swing', () => {
  const bed = placement('bed', 'bed', 0, 0);
  const door = { id: 'door-1', kind: 'door', x: 0, z: 0, w: 1, d: 0.6, y: 0, h: 2 };
  const gap = (gapCm) => ({ measurements: { doorBedGaps: [{ doorId: 'door-1', bedId: bed.id, gapCm, source: 'measured' }] } });
  const report = evaluatePlacements({ placements: [bed], geometry: gap(90) });
  assert.equal(finding(report, 'placement.door-bed').severity, 'warning');
  assert.deepEqual(finding(report, 'placement.door-bed').objects, ['door-1', 'bed']);
  assert.equal(evaluatePlacements({ placements: [bed], geometry: gap(91) }).findings.length, 0);
  const swing = evaluatePlacements({ placements: [bed], geometry: { ...gap(90), zones: [door] } });
  assert.equal(finding(swing, 'placement.door').severity, 'conflict');
});

test('candidate validation uses candidate measurements and never reuses a prior layout measurement', () => {
  const geometry = { measurements: { aisleWidths: [{ aisleId: 'aisle', widthCm: 52 }] } };
  const context = { current: [], geometry };
  assert.equal(validateRoomDesign('evaluate', context).applicable, false);
  const result = validateRoomDesign('assemble', { ...context, candidates: [
    { id: 'unchecked', placements: [] },
    { id: 'blocked', placements: [], measurements: { aisleWidths: [{ aisleId: 'aisle', widthCm: 52 }] } },
    { id: 'ready', placements: [], measurements: { aisleWidths: [{ aisleId: 'aisle', widthCm: 80 }] } },
  ] });
  assert.deepEqual(result.options.map(({ validation }) => validation.applicable), [true, false, true]);
  assert.equal(result.options[0].validation.checks[0].data, 'unverified');
});
