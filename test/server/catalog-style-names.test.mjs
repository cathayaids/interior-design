// AD-110: names survive added materials; display changes preserve every saved identity and price.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { seedCatalog } from '../../scripts/catalog-fixture.mjs';
import { loadLegacyCatalog } from '../../scripts/catalog/legacy-catalog.mjs';
import { styleNameOps } from '../../scripts/catalog/name-style-models.mjs';
import { admin, openCatalogWriter } from '../../server/catalog-admin.js';
import { legacyCatalogJs, libraryJson } from '../../server/catalog-legacy.js';
import { catalogDocument } from '../../server/catalog-document.js';
import { renderAssetRecords } from '../../server/catalog-asset-records.js';
const repo = fileURLToPath(new URL('../../', import.meta.url));

test('an extra finish using a model does not change that model name or variant', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'style-import-'));
  try {
    mkdirSync(join(dir, 'catalog/legacy/baseline'), { recursive: true });
    for (const path of ['prototype', 'docs', 'catalog/model-style-names.json', 'catalog/measured-pieces.json']) {
      symlinkSync(resolve(repo, path), join(dir, path));
    }
    symlinkSync(resolve(repo, 'catalog/legacy/baseline/library.json'), join(dir, 'catalog/legacy/baseline/library.json'));
    const source = readFileSync(join(repo, 'catalog/legacy/baseline/catalog.js'), 'utf8');
    writeFileSync(join(dir, 'catalog/legacy/baseline/catalog.js'), source);
    const before = await loadLegacyCatalog(dir);
    writeFileSync(join(dir, 'catalog/legacy/baseline/catalog.js'), source + `\nwindow.HB_CATALOG.SOFAS.push({...window.HB_CATALOG.SOFAS.find(x => x.m === 'glam'), n: 'Regression extra fabric'});\n`);
    const after = await loadLegacyCatalog(dir);
    const a = before.items['model:glam'];
    const b = after.items['model:glam'];
    assert.equal(a.name, '弧形三人沙發');
    assert.equal(b.name, a.name);
    assert.deepEqual(b.variants, a.variants);
    assert.equal(b.data.usedByFinishes.length, a.data.usedByFinishes.length + 1);
    assert.equal(after.items['model:globe'].name, '球罩吊燈');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('reviewed name operations change four fields only; all old finishes, prices and atlas data survive', () => {
  const dir = mkdtempSync(join(tmpdir(), 'style-names-')), path = join(dir, 'catalog.sqlite');
  let db;
  try {
    seedCatalog({ db: path });
    db = openCatalogWriter({ dbPath: path });
    // Exercise the original r4 names even after the fixture advances to r5.
    const legacyNames = { glam: '米色布／淺灰布', globe: '和紙吊燈／白色極簡' };
    const initial = Object.entries(legacyNames).flatMap(([model, name]) => [
      { op: 'update', table: 'item', key: { id: `model:${model}` }, values: { name } },
      { op: 'update', table: 'variant', key: { item_id: `model:${model}`, idx: 0 }, values: { name } },
    ]);
    const publish = ops => {
      const { id } = admin.create(db, { actor: 'test-author', now: 'now', title: 'test names', ops });
      admin.submit(db, { actor: 'test-author', now: 'now', id });
      admin.approve(db, { actor: 'test-reviewer', now: 'now', id });
      return admin.publish(db, { actor: 'test-reviewer', now: 'now', id });
    };
    publish(initial);
    const tables = ['item', 'variant', 'finish', 'alias', 'asset', 'offer', 'item_finish'];
    const rows = () => Object.fromEntries(tables.map(t => [t, db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all()]));
    const before = rows(), js = legacyCatalogJs(db);
    const atlasBefore = JSON.parse(libraryJson(db));
    const ops = styleNameOps(db);
    assert.equal(ops.length, 4);
    assert.ok(ops.every(x => Object.keys(x.values).join() === 'name'));
    publish(ops);
    const after = rows();
    for (const op of ops) {
      const row = after[op.table].find(r => Object.entries(op.key).every(([k, v]) => r[k] === v));
      assert.equal(row.name, op.values.name);
      row.name = before[op.table].find(r => Object.entries(op.key).every(([k, v]) => r[k] === v)).name;
    }
    assert.deepEqual(after, before, 'all non-name columns, prices, aliases and material order are unchanged');
    assert.equal(legacyCatalogJs(db).replace(/^\/\/ Catalogue .*$/m, ''), js.replace(/^\/\/ Catalogue .*$/m, ''), 'legacy saved selections and quote inputs unchanged');
    assert.deepEqual(styleNameOps(db), [], 'idempotent');
    const atlas = JSON.parse(libraryJson(db));
    const document = catalogDocument(db);
    const { models } = renderAssetRecords(db, atlas);
    for (const [model, name] of [['glam', '弧形三人沙發'], ['globe', '球罩吊燈']]) {
      assert.equal(atlas.items[model].name, name);
      assert.equal(document.editor.library.items[model].name, name);
      assert.equal(models[model].name, name);
      atlasBefore.items[model].name = name;
    }
    assert.deepEqual(atlas, atlasBefore, 'no baked geometry, cell or file changes');
  } finally { db?.close(); rmSync(dir, { recursive: true, force: true }); }
});
