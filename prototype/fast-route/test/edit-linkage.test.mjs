import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, emptyRoomState } from '../lib/edit-commands.js';
import { editedLook, FINISHES } from '../lib/furniture-catalog.js';
import { changeNote } from '../lib/summary.js';
import { STYLES } from '../lib/taste.js';

test('finishes and materials change the look the 3D view and the estimate read', () => {
  const look = { ...STYLES.muji };
  const edits = { ...emptyRoomState(), materials: { wall: 'mineral', floor: 'dark', cabinet: 'white', bed: 'leather' } };
  const out = editedLook(look, edits, '臥室');
  assert.equal(out.wallType, 'concrete');
  assert.equal(out.floor, FINISHES.floor.options.find((o) => o.id === 'dark').look.floor);
  assert.equal(out.cabinetWood, false);
  assert.ok(!('cabinetTex' in out), 'texture dropped so the colour shows');
  assert.equal(out.fabric, 'leather');
  assert.equal(look.wallType, undefined, 'input not mutated');
});

test('edit notes show the estimated price change', () => {
  assert.equal(changeNote({ before: [25, 45], after: [26, 47] }), '報價 ＋1–2 萬（26–47 萬）。');
  assert.equal(changeNote({ before: [25, 45], after: [25, 45] }), '報價不變（25–45 萬）。');
  assert.equal(changeNote({ before: [25, 45], after: [24, 44] }), '報價 －1 萬（24–44 萬）。');
});

test('drawings show turned, owner and added pieces', async () => {
  const { wireframeDrawingSet, roomReferencePlan } = await import('../lib/drawings.js');
  const room = { w: 4.4, d: 3.8, h: 2.7, space: '臥室', edits: emptyRoomState() };
  let edits = apply(room.edits, { op: 'own', w: 90, d: 45, h: 200 }, room);
  edits = apply(edits, { op: 'add', item: 'lamp' }, { ...room, edits });
  edits = apply(edits, { op: 'rotate', target: 'chair', ry: Math.PI / 2 });
  const sheets = wireframeDrawingSet({ ...room, edits, name: '主臥' }, STYLES.muji, '2026-11-25');
  const plan = sheets.find((s) => s.no === 'A-01').svg;
  assert.match(plan, /屋主自備 90×45（不計入報價）/);
  assert.match(plan, /立燈（加的・示意）/);
  assert.match(plan, /class="own-piece"/);
  const ref = roomReferencePlan({ ...room, edits }, STYLES.muji, true, false, 'own:1');
  assert.match(ref, /data-piece="own:1"[^>]*data-turn="0"/);
  assert.match(ref, /move-piece selected/);
});
