// Writes plan-scale-5bb7783.json: the whole-home plan's viewBox width at commit 5bb7783 for every case the layout
// test draws, so the test can tell how much smaller (if at all) the plan is drawn now.
//   git archive 5bb7783 prototype/fast-route | tar -x -C /tmp/base
//   node prototype/fast-route/test/fixtures/fengshui/make-plan-scale.mjs /tmp/base
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FACINGS, LONG_SAMPLES, irregularCases, longCase, presetCases } from './overlay-checks.mjs';

const lib = path.resolve(process.argv[2], 'prototype/fast-route/lib') + '/';
const {planOverlay} = await import(lib + 'fengshui/plan-overlay.js');
const {planGridPrerequisites} = await import(lib + 'fengshui/plan-grid.js');
const {wholeHomePlan} = await import(lib + 'home-plan-svg.js');

function width(home, facing) {
  const r = planGridPrerequisites({homeModel:home, facing, approx:false});
  const svg = wholeHomePlan({...home, overlay:planOverlay(r.grid, home) ?? undefined}, null, []);
  return Number(svg.match(/viewBox="([^"]+)"/)[1].trim().split(/[\s,]+/)[2]);
}

const out = {_how:'viewBox width of wholeHomePlan({...home, overlay:planOverlay(grid, home)}, null, []) at commit 5bb7783 (rooms-only view where it drew no overlay), keyed "case|facing"; regenerate with make-plan-scale.mjs'};
for (const {key, home} of [...presetCases(), ...irregularCases()]) for (const facing of FACINGS) out[`${key}|${facing}`] = width(home, facing);
for (const [length, depth, facing] of LONG_SAMPLES) { const {key, home} = longCase(length, depth); out[`${key}|${facing}`] = width(home, facing); }
fs.writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'plan-scale-5bb7783.json'), JSON.stringify(out, null, 1) + '\n');
console.log(Object.keys(out).length - 1, 'widths');
