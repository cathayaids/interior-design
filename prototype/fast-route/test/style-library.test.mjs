import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { loadCatalog } from './catalog-env.mjs';
import { CATEGORIES, LICENCES, SURFACES, effectiveMaterials, fits, libraryItems, libraryLook, material, materialCost, materialSpecs,
  searchLibrary, styleDefaults, styleNames, surfaceOptions, touchedTargets } from '../lib/style-library.js';

const { cat } = loadCatalog();
const models = new URL('../../../docs/proposal/product-design/prototype/models/', import.meta.url);

test('the catalogue has 20 styles and every style fills every surface', () => {
  assert.equal(styleNames(cat).length, 20);
  for (const style of styleNames(cat)) {
    const d = styleDefaults(cat, style);
    for (const t of [...SURFACES, 'sofa', 'rug', 'curtain', 'lamp']) assert.ok(material(cat, d[t]), `${style} ${t}: ${d[t]}`);
  }
  assert.equal(styleDefaults(cat, '無印日式', '灰綠和紙')['wall:north'], 'wall/灰綠');
});

test('the object library covers every category, with models that exist and a licence for CC BY ones', () => {
  const items = libraryItems(cat);
  for (const [key] of CATEGORIES) assert.ok(items.some((i) => i.category === key), key);
  const furniture = items.filter((i) => i.kind === 'furniture');
  assert.ok(furniture.length >= 40);
  for (const it of furniture) if (it.file && !it.file.startsWith('proc:')) assert.ok(existsSync(new URL(it.file, models)), it.file);
  const credits = readFileSync(new URL('CREDITS.md', models), 'utf8');
  for (const l of LICENCES) assert.ok(credits.includes('`' + l.file + '`') && credits.includes(l.licence), l.file);
  assert.ok(searchLibrary(items, { category: 'chair', style: '侘寂' }).every((i) => i.category === 'chair' && i.styles.includes('侘寂')));
  assert.ok(searchLibrary(items, { text: '黃銅' }).length > 0, 'search by tag');
  const measured = libraryItems(cat, { loungeChair: { sx: 0.8, sy: 0.9, sz: 0.85 } }).find((i) => i.model === 'loungeChair');
  assert.deepEqual([measured.sx, measured.sz, measured.h, measured.sizeKnown], [0.8, 0.85, 0.9, true]);
});

test('each wall, the floor, ceiling and cabinet parts take their own options; custom colours work', () => {
  assert.ok(fits(cat, 'wall:east', 'wall/清水模'));
  assert.ok(!fits(cat, 'wall:east', 'floor/淺橡木'));
  assert.ok(fits(cat, 'cabinet:door', 'door/胡桃木皮'));
  assert.ok(fits(cat, 'ceiling', 'color/#aabbcc'));
  assert.equal(material(cat, 'color/#zzzzzz'), null);
  assert.equal(surfaceOptions(cat, 'floor').find((o) => o.name === '水泥粉光').tex, 'smooth_concrete_floor');
});

test('hand-picked materials win over the style; 「只換沒改過的」 keeps them', () => {
  const edits = { style: { name: '無印日式' }, materials: { 'wall:east': 'wall/霧藍', floor: 'floor/大理石' } };
  const m = effectiveMaterials(cat, edits);
  assert.equal(m['wall:east'], 'wall/霧藍');
  assert.equal(m['wall:north'], styleDefaults(cat, '無印日式')['wall:north']);
  assert.deepEqual(touchedTargets(edits).sort(), ['floor', 'wall:east']);
  const legacy = effectiveMaterials(cat, { style: { name: '工業風' }, materials: { wall: 'wall/灰綠' } });
  assert.equal(legacy['wall:south'], 'wall/灰綠', 'the phase-1 all-walls key still applies to every wall');
});

test('prices follow the material tier (示意); the look and the 3D specs carry colours and textures', () => {
  const plain = { style: { name: '現代簡約' }, materials: {} };
  assert.equal(materialCost(cat, plain, 8).size, 0, 'the style itself is the baseline');
  const marble = materialCost(cat, { ...plain, materials: { floor: 'floor/大理石' } }, 8);
  assert.ok(marble.get('floor')[0] > 0);
  const cheaper = materialCost(cat, { ...plain, materials: { floor: 'floor/灰色超耐磨' } }, 8);
  assert.equal(cheaper.size, 0, 'same tier as the default');
  const look = libraryLook(cat, { ...plain, materials: { 'wall:north': 'wall/靛藍' } });
  assert.equal(look.wall, '#39547a');
  const specs = materialSpecs(cat, { style: { name: '侘寂' }, materials: {} }, '/style-studio/prototype/textures/');
  assert.equal(specs['wall:north'].tex, 'clay_plaster');
  assert.equal(specs['wall:north'].url, '/style-studio/prototype/textures/clay_plaster/');
});
