// AD-053 drag-preview benchmark: per-candidate validate() cost, plain vs dragValidator, in Node.
// Run from prototype/fast-route:  node tools/drag-bench.mjs
// Two scenes: the default 5×4.2 m living room, and an 18×12 m room stressed with 36 added pieces.
// Each "drag" feeds the snapped candidates in path order, every candidate hit 3 frames in a row
// (a pointer rests on the same snap across frames), and both runs see the identical sequence.
// The two runs' verdicts are compared one by one; any difference aborts the benchmark.
import { performance } from 'node:perf_hooks';
import { apply, dragValidator, emptyRoomState, validate } from '../lib/edit-commands.js';

const quantile = (xs, q) => { const s = [...xs].sort((a, b) => a - b); return s[Math.max(0, Math.min(s.length - 1, Math.ceil(q * s.length) - 1))]; };
const fmt = (ms) => `${ms.toFixed(2)} ms`;

function candidates(room, target, step) {
  const out = [];
  for (let x = -room.w / 2 + 0.3; x <= room.w / 2 - 0.3; x += step) {
    for (let z = -room.d / 2 + 0.3; z <= room.d / 2 - 0.3; z += step) {
      out.push({ op: 'move', target, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 });
    }
  }
  return out;
}

function run(label, room, target, step) {
  const snaps = candidates(room, target, step);
  const cmds = snaps.flatMap((c) => [c, c, c]);
  const exec = (check) => {
    const times = [], verdicts = [];
    for (const cmd of cmds) { const t0 = performance.now(); verdicts.push(check(cmd)); times.push(performance.now() - t0); }
    return { times, verdicts };
  };
  const plain = exec((cmd) => validate(room, cmd));
  const cached = exec(dragValidator(room));
  for (let i = 0; i < cmds.length; i++) {
    if (JSON.stringify(plain.verdicts[i]) !== JSON.stringify(cached.verdicts[i])) {
      throw new Error(`verdict mismatch at ${JSON.stringify(cmds[i])}`);
    }
  }
  const legal = cmds.map((_, i) => i).filter((i) => plain.verdicts[i].ok);
  const line = (name, t) => console.log(`  ${name}: p50 ${fmt(quantile(t, 0.5))}  p95 ${fmt(quantile(t, 0.95))}  max ${fmt(Math.max(...t))}  total ${fmt(t.reduce((s, x) => s + x, 0))}`);
  console.log(`${label} — ${snaps.length} snap candidates ×3 frames, ${legal.length / 3} legal`);
  line('validate()     ', plain.times);
  line('dragValidator()', cached.times);
  const pick = (t) => legal.map((i) => t[i]);
  console.log(`  legal-only p95: validate ${fmt(quantile(pick(plain.times), 0.95))} → dragValidator ${fmt(quantile(pick(cached.times), 0.95))}`);
}

const living = { w: 5, d: 4.2, h: 2.8, space: '客廳', edits: emptyRoomState() };
run('客廳 5×4.2 m（預設配置，拖沙發）', living, 'sofa', 0.3);

let edits = emptyRoomState();
const big = { w: 18, d: 12, h: 2.8, space: '客廳', edits };
const items = ['plant', 'lamp', 'sidetable', 'bookshelf', 'armchair', 'plant'];
let placed = 0;
for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
  const cmd = { op: 'add', item: items[(i + j) % items.length], x: -7 + i * 2.6, z: -4.5 + j * 1.8 };
  const next = apply(edits, cmd, { ...big, edits });
  if (next !== edits) placed++;
  edits = next;
}
big.edits = edits;
run(`壓力案 18×12 m（另加 ${placed} 件家具，拖沙發）`, big, 'sofa', 1.2);
