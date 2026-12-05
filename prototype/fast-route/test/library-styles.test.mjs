// AD-110: the object library lists styles (models), not fabrics. Finishes that share a model are one card named after the
// model; the card stands for the first of them (id, colour, price tier), and every finish keeps its id, order and tier.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from './catalog-env.mjs';
import { libraryItems, material, searchLibrary, surfaceOptions } from '../lib/style-library.js';
import { models } from '../lib/asset-records.generated.js';

const { cat } = loadCatalog();
const cards = (category, measured) => searchLibrary(libraryItems(cat, measured), { category });

test('sofas and pendants: one card per model, named after the model, standing for its first finish', () => {
  for (const [category, target] of [['sofa', 'sofa'], ['lamp', 'lamp']]) {
    const options = surfaceOptions(cat, target), list = cards(category);
    const models = list.filter((c) => c.model).map((c) => c.model);
    assert.equal(new Set(models).size, models.length, `${category}: one card per model`);
    // Every finish is in exactly one card, cards in the order of their first finish, finishes in catalogue order.
    const ids = options.map((o) => o.id);
    assert.deepEqual(list.flatMap((c) => c.finishes).sort(), [...ids].sort(), `${category}: no finish lost or doubled`);
    for (const card of list) assert.deepEqual(card.finishes, [...card.finishes].sort((a, b) => ids.indexOf(a) - ids.indexOf(b)), card.name);
    assert.deepEqual(list.map((c) => ids.indexOf(c.id)), list.map((c) => ids.indexOf(c.id)).sort((a, b) => a - b), `${category}: cards in catalogue order`);
    for (const o of options) assert.equal(list.find((c) => c.finishes.includes(o.id)).model ?? null, o.model ?? null, o.id);
    for (const card of list) {
      const first = options.find((o) => o.id === card.finishes[0]);
      assert.deepEqual([card.id, card.color, card.tier], [first.id, first.color, first.tier], card.name);
      assert.ok(!card.name.includes('／'), 'no joined finish names');
    }
  }
  const glam = cards('sofa').find((c) => c.model === 'glam');
  assert.deepEqual([glam.name, glam.id, glam.tier, glam.finishes.length], ['弧形三人沙發', 'sofa/米色布', 2, 9]);
  const globe = cards('lamp').find((c) => c.model === 'globe');
  assert.deepEqual([globe.name, globe.id, globe.finishes], ['球罩吊燈', 'lamp/和紙吊燈', ['lamp/和紙吊燈', 'lamp/白色極簡']]);
  // No fabric of a shared model is a card of its own any more.
  for (const name of ['淺灰布', '焦糖絨', '墨綠絨', '深灰布', '燕麥色', '奶油毛圈', '香檳絨', '靛藍布', '米色布']) {
    assert.ok(!cards('sofa').some((c) => c.name === name), name);
  }
  assert.ok(!cards('lamp').some((c) => c.name === '白色極簡' || c.name === '和紙吊燈'));
});

test('the style name comes from library.json, else the bundled asset record; a model-less option keeps its own name', () => {
  assert.equal(models.glam.name, '弧形三人沙發', 'the bundled fallback has the name');
  assert.equal(cards('sofa', { glam: { sx: 2.19, sy: 0.79, sz: 1.02, name: '來自 library.json' } }).find((c) => c.model === 'glam').name, '來自 library.json');
  assert.equal(cards('sofa', {}).find((c) => c.model === 'glam').name, '弧形三人沙發');
  for (const card of cards('sofa').filter((c) => c.finishes.length === 1)) {
    assert.equal(card.name, models[card.model]?.name ?? surfaceOptions(cat, 'sofa').find((o) => o.id === card.id).name);
  }
});

test('a style card is found by its fabrics and by every style its fabrics fit; old finish ids still read as before', () => {
  assert.deepEqual(searchLibrary(libraryItems(cat), { category: 'sofa', text: '淺灰布' }).map((c) => c.name), ['弧形三人沙發']);
  assert.ok(searchLibrary(libraryItems(cat), { category: 'sofa', style: '地中海' }).some((c) => c.model === 'glam'), '靛藍布 fits 地中海');
  const 淺灰布 = material(cat, 'sofa/淺灰布');
  assert.deepEqual([淺灰布.name, 淺灰布.color, 淺灰布.tier], ['淺灰布', '#c9c9c4', 1], 'the finish itself is unchanged');
  assert.equal(material(cat, 'lamp/白色極簡').name, '白色極簡');
});
