import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluatePlacements } from '../lib/placement-validation.js';

const geometry = {
  bounds: { x: 0, z: 0, w: 5, d: 5, h: 2.8, source: 'measured' },
  measurements: [],
  zones: [],
  walls: [],
};

const nightstand = {
  id: 'nightstand-1',
  item: { id: 'nightstand', category: 'nightstand', size: { w: 40, d: 40, h: 50 }, sizeSource: 'measured' },
  x: 0,
  z: 0,
  y: 0,
  turn: 0,
};

test('support width: 2 m sofa cannot be placed on a 0.4 m nightstand', () => {
  const sofa = {
    id: 'sofa-1',
    item: { id: 'sofa', category: 'sofa', size: { w: 200, d: 90, h: 80 }, sizeSource: 'measured' },
    x: 0,
    z: 0,
    y: 0.5,
    turn: 0,
  };
  const report = evaluatePlacements({ placements: [nightstand, sofa], geometry });
  assert.equal(report.applicable, false);
  const finding = report.findings.find((f) => f.ruleId === 'placement.support');
  assert.ok(finding, 'expected placement.support finding');
  assert.equal(finding.severity, 'conflict');
  assert.deepEqual(finding.objects, ['sofa-1', 'nightstand-1']);
});

test('support edge: table lamp fits on nightstand when inside bounds, conflicts when slid off edge', () => {
  const lampOn = {
    id: 'lamp-1',
    item: { id: 'lamp', category: 'lamp', wall: 'on-surface', size: { w: 20, d: 20, h: 40 }, sizeSource: 'measured' },
    x: 0,
    z: 0,
    y: 0.5,
    turn: 0,
  };
  const okReport = evaluatePlacements({ placements: [nightstand, lampOn], geometry });
  assert.equal(okReport.applicable, true);
  assert.equal(okReport.findings.some((f) => f.ruleId === 'placement.support'), false);

  const lampSlidOff = { ...lampOn, x: 0.25 };
  const badReport = evaluatePlacements({ placements: [nightstand, lampSlidOff], geometry });
  assert.equal(badReport.applicable, false);
  const finding = badReport.findings.find((f) => f.ruleId === 'placement.support');
  assert.ok(finding, 'expected placement.support finding when lamp slides off edge');
  assert.equal(finding.severity, 'conflict');
});
