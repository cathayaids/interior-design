import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomLayout } from '../lib/layout.js';
import { aisleWidth, apply, emptyRoomState } from '../lib/edit-commands.js';
import { editedLook, FINISHES } from '../lib/edit-furniture-catalog.js';
import { layoutFindings } from '../lib/rules.js';
import { changeNote } from '../lib/summary.js';
import { STYLES } from '../lib/taste.js';

const findings = (room) => { const g = roomLayout(room); return layoutFindings(g, { space: room.space, aisle: aisleWidth(g) }); };

test('removing the rug removes the 防焰地毯 item; a tall piece adds a sprinkler-clearance reminder', () => {
  const room = { w: 4.4, d: 3.8, h: 2.7, space: '客廳', edits: emptyRoomState() };
  assert.ok(findings(room).some((f) => f.title === '防焰地毯'));
  const noRug = { ...room, edits: apply(room.edits, { op: 'remove', target: 'rug' }) };
  assert.ok(!findings(noRug).some((f) => f.title === '防焰地毯'));
  assert.ok(!findings(room).some((f) => f.id === 'sprinkler-tall'));
  const shelf = { ...room, edits: apply(room.edits, { op: 'add', item: 'bookshelf' }, room) };
  const tall = findings(shelf).find((f) => f.id === 'sprinkler-tall');
  assert.ok(tall && tall.state === 'review' && /高書櫃高 240 公分/.test(tall.detail));
  const own = { ...room, edits: apply(room.edits, { op: 'own', w: 60, d: 40, h: 250 }, room) };
  assert.ok(findings(own).some((f) => f.id === 'sprinkler-tall'));
  assert.ok(findings({ ...room, space: '衛浴', w: 2.2, d: 2.2 }).every((f) => f.title !== '防焰地毯'), 'no rug in a bathroom');
});

test('the walkway item follows the furniture', () => {
  const room = { w: 4.2, d: 3.8, h: 2.7, space: '臥室', edits: emptyRoomState() };
  assert.equal(findings(room).find((f) => f.id === 'aisle').state, 'ok');
  const blocked = { ...room, edits: apply(room.edits, { op: 'move', target: 'bed', x: 0.4, z: 0.2 }) };
  const aisle = findings(blocked).find((f) => f.id === 'aisle');
  assert.notEqual(aisle.state, 'ok', aisle.detail);
});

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

test('every edit answers with the money and the rules that changed', () => {
  assert.equal(changeNote({ before: [25, 45], after: [26, 47], rulesBefore: [{ title: '防焰地毯', status: '待補資料' }], rulesAfter: [] }),
    '報價 ＋1–2 萬（26–47 萬）；少了「防焰地毯」。');
  assert.equal(changeNote({ before: [25, 45], after: [25, 45], rulesBefore: [], rulesAfter: [{ title: '撒水頭淨空（高家具）', status: '待覆核' }] }),
    '報價不變（25–45 萬）；法規多了「撒水頭淨空（高家具）」。');
  assert.equal(changeNote({ before: [25, 45], after: [24, 44] }), '報價 －1 萬（24–44 萬）；法規沒有變化。');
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
