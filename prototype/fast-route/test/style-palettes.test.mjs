import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { FINISHES, PALETTES, PALETTE_OF_INDEX, paletteColors, paletteFor, paletteLook } from '../lib/style-palettes.js';
import { STYLE_LABELS } from '../lib/generative-design.js';
import { STYLE_CATEGORIES } from '../lib/style-cases.js';
import { generatedRoomLook } from '../lib/design-proposal.js';
import { STYLES } from '../lib/taste.js';

const tex = new URL('../assets/tex/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', tex), 'utf8'));
const COLOR_FIELDS = ['wall', 'floor', 'woodAccent', 'cabinet', 'sofa', 'bed', 'chairFabric', 'rug', 'accent', 'pillow', 'metal', 'ceramic', 'frame', 'pot'];
// Colours of the old looks that leaked into the 3D (salmon cushions and duvets, 磚紅 chairs): none may come back.
const OLD = new Set(['#a64c42', '#b5653a', '#8f4c2a', ...Object.values(STYLES).flatMap(look => [look.rug, look.accent, look.chairFabric])]
  .filter(color => !Object.values(PALETTES).some(palette => paletteColors(palette).includes(color))));

test('every stored style number 0–32 has a palette, and the numbers keep their styles', () => {
  for (let index = 0; index <= 32; index++) assert.ok(paletteFor(index), 'index ' + index);
  assert.equal(Object.keys(PALETTE_OF_INDEX).length, STYLE_LABELS.length);
  for (const category of STYLE_CATEGORIES) assert.equal(paletteFor(category.index).label, category.name);
  assert.equal(new Set(STYLE_CATEGORIES.map(category => PALETTE_OF_INDEX[category.index])).size, 21);
});

test('a. each look takes every colour from its palette (fabrics from the second style), no old colour', () => {
  for (let lead = 0; lead <= 32; lead++) {
    for (const second of [null, (lead + 7) % 33]) {
      const styles = [{index:lead, weight:60}, ...(second == null || second === lead ? [] : [{index:second, weight:40}])];
      const look = generatedRoomLook({rug:'#b5653a', accent:'#8f4c2a', chairFabric:'#a64c42'}, {floor:'tile'}, styles);
      const allowed = new Set([...paletteColors(paletteFor(lead)), ...(styles[1] ? paletteColors(paletteFor(styles[1].index)) : [])]);
      for (const field of COLOR_FIELDS) {
        assert.ok(allowed.has(look[field]), `index ${lead}+${second} ${field} ${look[field]} is not a palette colour`);
        assert.ok(!OLD.has(look[field]), `index ${lead} ${field} is an old colour`);
      }
      for (const field of ['floorTex', 'wallTex', 'woodTex', 'sofaTex', 'bedTex']) assert.ok(look[field], `index ${lead} ${field}`);
    }
  }
});

test('b. every finish is baked, listed in the manifest, and tinted within 0.6–1.6 of its texture', () => {
  const linear = hex => [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  for (const [name, finish] of Object.entries(FINISHES)) {
    assert.ok(existsSync(new URL(name + '/diff.jpg', tex)), name + ' diff');
    // One normal and roughness map per scan, not a copy per finish (the 3D reads them from the scan's folder).
    for (const map of ['nor', 'rough']) {
      assert.ok(existsSync(new URL(finish.source + '/' + map + '.jpg', tex)), name + ' ' + map + ' from ' + finish.source);
      assert.ok(!existsSync(new URL(name + '/' + map + '.jpg', tex)), name + ' keeps no copy of its ' + map);
    }
    assert.match(manifest[name] ?? '', /^#[0-9a-f]{6}$/, name + ' in manifest');
    const [want, mean] = [linear(finish.color), linear(manifest[name])];
    want.forEach((value, channel) => {
      const ratio = value / Math.max(mean[channel], 0.02);
      assert.ok(ratio >= 0.6 && ratio <= 1.6, `${name} channel ${channel} tint ${ratio.toFixed(2)}`);
    });
  }
  // Five texture sets per style at most (floor, wall, wood, two fabrics).
  for (const palette of Object.values(PALETTES)) {
    const look = paletteLook(Object.entries(PALETTE_OF_INDEX).find(([, key]) => key === palette.key)[0]);
    assert.ok(new Set([look.floorTex, look.wallTex, look.woodTex, look.cabinetTex, look.sofaTex, look.bedTex].filter(Boolean)).size <= 5, palette.key);
  }
});

test('a look keeps its own furniture sizes, never the base style\'s', () => {
  for (const base of Object.values(STYLES)) {
    const look = generatedRoomLook(base, null, [{index:15, weight:100}]);
    assert.equal(look.chairScale, paletteLook(15).chairScale);
    assert.equal(look.tableScale, paletteLook(15).tableScale);
    assert.equal(look.handles, paletteLook(15).handles);
  }
  assert.deepEqual([paletteLook(15).tableScale, paletteLook(15).handles], [1, false]);
});
