// The furniture list (board D1) shows a trial product with the picture of its own 3D model.
// Every product the catalogue can offer for a sofa, a coffee table or a chair has that picture and that model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';

const root = new URL('../../../', import.meta.url);
const products = [...JSON.parse(readFileSync(new URL('catalog/mock-quote.json', root), 'utf8')).products ?? [],
  ...JSON.parse(readFileSync(new URL('catalog/mock-quote-extra.json', root), 'utf8')).products ?? []]
  .filter(product => ['sofa', 'coffee_table', 'armchair'].includes(product.category));

test('每一件試用商品都有自己模型算出來的圖', () => {
  assert.ok(products.length >= 24, 'the catalogue lists the trial products: ' + products.length);
  for (const {id} of products) {
    const picture = new URL('prototype/wireframe/imagery/catalog/' + id + '.webp', root);
    assert.ok(existsSync(picture), id + ' has no picture; run scripts/render-catalog-thumbnails.mjs');
    assert.ok(statSync(picture).size > 1500, id + ' picture is empty');
    assert.ok(existsSync(new URL('prototype/fast-route/assets/models/' + id + '.glb', root)), id + ' has no model');
  }
});
