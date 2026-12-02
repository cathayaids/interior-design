// catalog:check — what the product uses is asset.file; asset_file source download records never fail the check.
import { strict as assert } from 'node:assert';
import { appendFileSync, mkdtempSync, readdirSync, rmSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { importCatalog } from '../../scripts/catalog-import.mjs';
import { checkCatalog } from '../../scripts/catalog-check.mjs';

describe('catalog:check', () => {
  let dir, db, models;
  before(async () => {
    dir = mkdtempSync(join(tmpdir(), 'catalog-check-'));
    db = join(dir, 'catalog.sqlite');
    models = join(dir, 'models');
    await importCatalog({ db, modelsDir: models, now: '2026-12-02T00:00:00.000Z' });
  });
  after(() => rmSync(dir, { recursive: true, force: true }));
  const failed = (r) => r.checks.filter((c) => !c.ok).map((c) => c.name);

  test('a fresh import passes; the two snapshot source downloads are listed, not failed', () => {
    const r = checkCatalog({ db, modelsDir: models });
    assert.deepEqual(failed(r), []);
    assert.deepEqual(r.sourceRecords, [
      { assetId: 'ambientcg:Tatami001', path: 'files/Tatami001_1K-JPG.zip' },
      { assetId: 'asset:leatherChair', path: 'files/modern_arm_chair_01.glb' },
    ]);
    assert.ok(r.checks.find((c) => c.name === 'asset.file present in the model folder').detail.startsWith('88 '));
  });

  test('a changed or missing product model fails', () => {
    const [first, second] = readdirSync(models).sort();
    appendFileSync(join(models, first), 'x');
    unlinkSync(join(models, second));
    assert.deepEqual(failed(checkCatalog({ db, modelsDir: models })), ['asset.file present in the model folder', 'asset.file hash matches']);
    assert.deepEqual(failed(checkCatalog({ db })), []);   // without a model folder only the database is checked
  });
});
