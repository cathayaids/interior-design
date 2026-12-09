// AD-040: the living room's sofa and chair have one shape and two fabrics each. 換一款 is for other shapes, the fabrics are
// 換材質 only, and every fabric name the model is offered (or answers with) is one of those, each a catalogue finish.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadCatalog } from './catalog-env.mjs';
import { editableItems, emptyRoomState, setCatalog } from '../lib/edit-commands.js';
import { mockPlan, normalizeModelPlan, roomBrief } from '../lib/edit-ai.js';

const { cat } = loadCatalog();
before(() => setCatalog(cat));
const living = () => ({ w: 5, d: 4.2, h: 2.8, space: '客廳', edits: emptyRoomState(), baseStyle: '無印日式' });
const study = () => ({ w: 3.4, d: 3, h: 2.8, space: '書房', edits: emptyRoomState(), baseStyle: '無印日式' });
const strip = ({ said, via, ...c }) => c;
const pieceOf = (room, key) => editableItems(room).find((i) => i.key === key);

test('the living room sofa and chair are marked as one shape with their own fabrics; other rooms are not', () => {
  for (const key of ['sofa', 'chair']) assert.equal(pieceOf(living(), key).legacy, true, key);
  const reading = pieceOf(study(), 'chair');
  if (reading) assert.equal(reading.legacy, undefined, 'the study chair has the library upholstery');
  assert.equal(pieceOf(living(), 'table').legacy, undefined);
});

test('the model is told only the two fabrics of the living room sofa, and no fabric as a 款式', () => {
  const brief = roomBrief(living());
  assert.equal(brief.surfaces.sofa, undefined, 'no library sofa fabrics (淺灰布 …) in the living room');
  assert.equal(brief.current.sofa, undefined);
  const sofa = brief.items.find((i) => i.key === 'sofa'), chair = brief.items.find((i) => i.key === 'chair');
  assert.deepEqual(sofa.materials, ['米白布', '霧灰布']);
  assert.deepEqual(chair.materials, ['磚紅絨布', '墨綠絨布']);
  assert.equal(sofa.variants, undefined, 'the colourways are not shapes');
  assert.equal(chair.variants, undefined);
  assert.ok(brief.surfaces.wall.length > 0 && brief.surfaces.rug.length > 0, 'the other surfaces keep their library');
});

test('a fabric the living room sofa does not have is asked, never applied as something else', () => {
  const plan = normalizeModelPlan({ commands: [{ op: 'material', target: 'sofa', material: '淺灰布' }], unknown: [] }, living(), '沙發換成淺灰布');
  assert.deepEqual(plan.commands, []);
  assert.equal(plan.choices.length, 1);
  assert.equal(plan.choices[0].reason, '沙發可以換的布料只有米白布、霧灰布，請選一個。');
  assert.deepEqual(plan.choices[0].options, [
    { label: '米白布', cmd: { op: 'material', target: 'sofa', material: 'linen' } },
    { label: '霧灰布', cmd: { op: 'material', target: 'sofa', material: 'fog' } }]);
  const fog = normalizeModelPlan({ commands: [{ op: 'material', target: 'sofa', material: '霧灰布' }], unknown: [] }, living(), '沙發換成霧灰布');
  assert.deepEqual(fog.commands.map(strip), [{ op: 'material', target: 'sofa', material: 'fog' }]);
  const green = normalizeModelPlan({ commands: [{ op: 'material', target: 'chair', material: '墨綠絨布' }], unknown: [] }, living(), '單椅換墨綠絨布');
  assert.deepEqual(green.commands.map(strip), [{ op: 'material', target: 'chair', material: 'green' }]);
});

test('換一款 on the living room sofa or chair says there is no other shape (rules and model alike)', () => {
  for (const [text, reason] of [['沙發換一款', '沙發目前沒有其他款式。可以換布料（米白布、霧灰布），或到物件庫挑別的沙發。'],
    ['單椅換一款', '單椅目前沒有其他款式。可以換布料（磚紅絨布、墨綠絨布），或到物件庫挑別的單椅。']]) {
    const plan = mockPlan(text, living());
    assert.deepEqual(plan.commands, [], text);
    assert.equal(plan.unknown[0].reason, reason);
  }
  const model = normalizeModelPlan({ commands: [{ op: 'swap', target: 'sofa', variant: 1 }], unknown: [] }, living(), '沙發換一款');
  assert.deepEqual(model.commands, []);
  assert.match(model.unknown[0].reason, /^沙發目前沒有其他款式/);
  // The fabrics still go by name.
  assert.deepEqual(mockPlan('沙發換霧灰布', living()).commands.map(strip), [{ op: 'material', target: 'sofa', material: 'fog' }]);
  assert.deepEqual(mockPlan('單椅換墨綠', living()).commands.map(strip), [{ op: 'material', target: 'chair', material: 'green' }]);
});

test('every fabric of the living room sofa and chair is a catalogue finish of the same name; 淺灰布 is another finish', () => {
  const sql = readFileSync(new URL('../../../catalog/fixtures/catalog.sql', import.meta.url), 'utf8');
  const finishes = new Map([...sql.matchAll(/INSERT INTO finish \(id, name, color[^)]*\) VALUES \('([^']+)', '([^']+)', '([^']+)'/g)].map((m) => [m[1], {name:m[2], color:m[3]}]));
  for (const key of ['sofa', 'chair']) {
    for (const fabric of pieceOf(living(), key).materials) {
      assert.deepEqual(finishes.get(`piece/${key}/${fabric.id}`), {name:fabric.name, color:fabric.color}, `${key} ${fabric.name}`);
    }
  }
  // The model's 淺灰布 is the library fabric sofa/淺灰布, not 霧灰布: a different finish and colour.
  assert.equal(finishes.get('sofa/淺灰布')?.name, '淺灰布');
  assert.notEqual(finishes.get('sofa/淺灰布').color, finishes.get('piece/sofa/fog').color);
});
