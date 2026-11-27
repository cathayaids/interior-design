import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDemoCatalog } from '../../../catalog/demo-catalog.mjs';
import test from 'node:test';
import { listFurniture } from '../../../api/curate-space.js';
import { curationRequest } from '../lib/curation.js';
import { catalogPlacement, readCatalogChoices } from '../lib/furniture-catalog.js';
import { roomLayout } from '../lib/layout.js';

const fixture = mkdtempSync(join(tmpdir(), 'furniture-catalog-'));
const dbPath = join(fixture, 'catalog.sqlite');
test.after(() => rmSync(fixture, { recursive: true, force: true }));
createDemoCatalog(dbPath);

test('單品查詢使用 SQLite，分類、擺位與存檔還原皆有驗證', () => {
  assert.equal(listFurniture(dbPath, 'unknown'), null);
  const products = listFurniture(dbPath, 'table');
  assert.ok(products.length > 1);
  assert.ok(products.every(product => product.category === 'coffee_table'));
  const size = { w: 5.6, d: 4.7, h: 2.8 };
  const { layout } = roomLayout(size);
  const request = curationRequest({ ...size, style: 'nordic', budgetTwd: 30000, wall: '自然搭配' });
  const product = products[0];
  const place = candidate => catalogPlacement(candidate, 'table', layout.table, [layout.sofa, layout.chair], request);
  const row = place(product);
  assert.equal(row.productId, product.id);
  assert.equal(row.unitPriceTwd, product.priceTwd);
  assert.equal(place({ ...product, category: 'sofa' }), null);
  assert.equal(place({ ...product, dimensionsMm: { ...product.dimensionsMm, width: 99000 } }), null);
  assert.equal(roomLayout({ ...size, curatedItems: [row] }).layout.table.sx, row.placement.sx);
  const saved = { r1: { sizeKey: '[5.6,4.7,2.8]', rows: [{ slotId: 'table', product }] } };
  assert.deepEqual(readCatalogChoices(JSON.parse(JSON.stringify(saved))), saved);
  assert.deepEqual(readCatalogChoices({ r1: { sizeKey: '', rows: [{ slotId: 'bad', product }] } }), {});
});
