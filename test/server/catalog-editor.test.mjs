import '../../prototype/fast-route/test/three-env.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { seedCatalog } from '../../scripts/catalog-fixture.mjs';
import { BASELINE, runCatalogScript } from '../../scripts/catalog/legacy-settings.mjs';
import { catalogDocument } from '../../server/catalog-document.js';
import { adaptCatalogDocument } from '../../prototype/fast-route/lib/catalog-adapter.js';
import { ADDABLE, FINISHES, RESIZE, installEditFurniture, piecesFor, variantSize } from '../../prototype/fast-route/lib/edit-furniture-catalog.js';
import { roomLayout } from '../../prototype/fast-route/lib/layout.js';
import { STYLES } from '../../prototype/fast-route/lib/taste.js';

const { sceneSpec } = await import('../../prototype/fast-route/lib/scene.js');

const plain = value => JSON.parse(JSON.stringify(value));
const cases = [['餐廳', 'dtable', 1], ['餐廳', 'dtable', 2], ['書房', 'desk', 1], ['客廳', 'rug', 1]];
const inputs = cases.map(([space, key, index]) => ({ space, w: 6, d: 6, h: 2.8, edits: { variants: { [key]: index } } }));

test('the API catalogue preserves the current editor options, measurements and rendered layout', () => {
  const dir = mkdtempSync(join(tmpdir(), 'catalog-editor-'));
  const path = join(dir, 'editor.sqlite');
  try {
    seedCatalog({ db: path });
    const db = new DatabaseSync(path, { readOnly: true });
    let document;
    try { document = catalogDocument(db); } finally { db.close(); }
    const adapted = adaptCatalogDocument(document);
    const { cat: baseline } = runCatalogScript(readFileSync(join(BASELINE, 'catalog.js'), 'utf8'));
    for (const key of Object.keys(baseline)) {
      if (typeof baseline[key] !== 'function') assert.deepEqual(adapted.catalogue[key], plain(baseline[key]), key);
    }
    assert.equal(adapted.catalogue.PART.floor, adapted.catalogue.PARTS[0]);
    assert.equal(adapted.catalogue.PART.floor.list, adapted.catalogue.FLOORS);
    for (const [i, legacy] of baseline.LOOKS.entries()) {
      const current = adapted.catalogue.LOOKS[i];
      assert.deepEqual(adapted.catalogue.designX(current), plain(baseline.designX(legacy)));
      assert.deepEqual(adapted.catalogue.lookX(current), plain(baseline.lookX(legacy)));
      assert.deepEqual(adapted.catalogue.axesOf(adapted.catalogue.lookItems(current)), plain(baseline.axesOf(baseline.lookItems(legacy))));
    }
    const baked = plain(adapted.library);
    for (const item of document.items.filter(item => item.kind === 'part-model')) {
      const model = item.id.slice('model:'.length);
      assert.equal(baked.items[model].name, item.name);
      delete baked.items[model].name;
    }
    assert.deepEqual(baked, JSON.parse(readFileSync(join(BASELINE, 'library.json'), 'utf8')));
    const legacyFurniture = { ADDABLE, FINISHES, RESIZE, pieces: inputs.map(({ space }) => piecesFor(space)) };
    const legacyLayouts = inputs.map(input => roomLayout(input).layout);
    const legacyScenes = inputs.map(input => sceneSpec(input, STYLES.muji));
    installEditFurniture(adapted.furniture);
    assert.deepEqual({ ADDABLE, FINISHES, RESIZE, pieces: inputs.map(({ space }) => piecesFor(space)) }, legacyFurniture);
    assert.deepEqual(inputs.map(input => roomLayout(input).layout), legacyLayouts);
    assert.deepEqual(inputs.map(input => sceneSpec(input, STYLES.muji)), legacyScenes);
    assert.deepEqual(cases.map(([space, key, index]) => variantSize(space, key, index)),
      [{ sx: 1, sz: .7 }, { sx: 1.8, sz: .9 }, { depth: .8 }, { sx: 1.6, sz: 2.3 }]);
    delete document.items.find(item => item.id === 'piece:desk').variants[1].footprintMm;
    assert.throws(() => adaptCatalogDocument(document), /Missing variant footprint/);
  } finally {
    installEditFurniture(null);
    rmSync(dir, { recursive: true, force: true });
  }
});
