import { DatabaseSync } from 'node:sqlite';
import { furnitureCategories } from '../prototype/fast-route/lib/furniture-catalog.js';
import { curateSpace } from '../catalog/space-curator.mjs';
import { curationRequest } from '../prototype/fast-route/lib/curation.js';
import { roomRegistry } from '../prototype/fast-route/lib/room-registry.js';
import { shellSize } from '../prototype/fast-route/lib/room-shell.js';
import { STYLES } from '../prototype/fast-route/lib/taste.js';
import { catalogDb } from '../server/catalog-db.js';

const send = (res, status, body) => {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
};

export function parseCurationInput(body) {
  const { w, d, h, style, budgetTwd, wall, reasons, roomRef } = body ?? {};
  if (![w, d].every(n => Number.isFinite(n) && n >= 2 && n <= 20) ||
      !Number.isFinite(h) || h < 2 || h > 6 ||
      !Object.hasOwn(STYLES, style) || !['自然搭配', '暖白', '灰色'].includes(wall) ||
      !Number.isSafeInteger(budgetTwd) || budgetTwd < 1 || budgetTwd > 1_000_000 ||
      !Array.isArray(reasons) || reasons.length > 20 ||
      reasons.some(reason => typeof reason !== 'string' || reason.length > 50)) return null;
  if (roomRef !== undefined) {
    if (typeof roomRef !== 'string' || !Object.hasOwn(roomRegistry, roomRef)) return null;
    const size = shellSize(roomRegistry[roomRef].layout);
    if (size.w !== w || size.d !== d || size.h !== h) return null;
  }
  return curationRequest({ w, d, h, style, budgetTwd, wall, roomRef });
}

export function listFurniture(dbPath, slotId) {
  if (!Object.hasOwn(furnitureCategories, slotId)) return null;
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    return db.prepare(`
      SELECT id, category, name, variant, width_mm, depth_mm, height_mm, price_twd
      FROM mock_quote_product
      WHERE category = ? AND available = 1
      ORDER BY price_twd, id
      LIMIT 50
    `).all(furnitureCategories[slotId]).map(row => ({
      id: row.id, category: row.category, name: row.name, variant: row.variant, priceTwd: row.price_twd,
      dimensionsMm: { width: row.width_mm, depth: row.depth_mm, height: row.height_mm },
    }));
  } finally {
    db.close();
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('allow', 'POST');
    return send(res, 405, { error: 'method' });
  }
  if (process.env.SPACE_CURATION_ENABLED !== '1') {
    return send(res, 503, { error: 'unavailable' });
  }
  let dbPath;
  try {
    ({ dbPath } = catalogDb());   // AD-071: CATALOG_DB_PATH, checked once (server/catalog-db.js)
  } catch {
    return send(res, 500, { error: 'catalog-unavailable' });
  }
  if (req.body?.action === 'list-furniture') {
    try {
      const products = listFurniture(dbPath, req.body.slotId);
      return products ? send(res, 200, { products }) : send(res, 400, { error: 'invalid-category' });
    } catch {
      return send(res, 500, { error: 'catalog-unavailable' });
    }
  }
  const request = parseCurationInput(req.body);
  if (!request) return send(res, 400, { error: 'invalid-input' });
  try {
    const result = curateSpace({ dbPath, request });
    return send(res, 200, result);
  } catch {
    return send(res, 500, { error: 'selection-failed' });
  }
}
