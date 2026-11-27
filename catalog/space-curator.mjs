import { DatabaseSync } from 'node:sqlite';
import { fitsCuration, slotLabels } from '../prototype/fast-route/lib/curation.js';

function wallCandidates(dbPath, wallTags) {
  if (!Array.isArray(wallTags) || wallTags.length > 5 ||
      wallTags.some(tag => typeof tag !== 'string' || tag.trim() !== tag || !tag.length || tag.length > 25)) {
    throw new Error('wallTags must contain up to five searchable tags');
  }
  const conditions = [...new Set(wallTags)];
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const matches = conditions.map(() => `
      AND EXISTS (SELECT 1 FROM public_asset_tag t WHERE t.asset_id=a.id AND t.tag=?)
    `).join('');
    return db.prepare(`
      SELECT a.id, a.name, a.category, a.source_url, a.preview_url, a.file_index_url, a.license,
        a.version_ref, a.repeat_x_mm, a.repeat_y_mm,
        (SELECT json_group_array(t.tag) FROM public_asset_tag t WHERE t.asset_id=a.id) AS tags
      FROM public_asset a
      JOIN public_asset_surface s ON s.asset_id=a.id AND s.surface='wall'
      WHERE a.kind='material' AND a.review_state='source_indexed' AND a.license='CC0-1.0'
      ${matches}
      ORDER BY (SELECT count(*) FROM public_asset_tag t
                WHERE t.asset_id=a.id AND t.tag IN ('霧面','石膏')) DESC, a.id
      LIMIT 8
    `).all(...conditions).map(row => ({ ...row, tags: JSON.parse(row.tags) }));
  } finally {
    db.close();
  }
}

const categories = { sofa: 'sofa', table: 'coffee_table', chair: 'armchair' };

function readSets(dbPath, request) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const sets = db.prepare(`
      SELECT * FROM style_set s
      WHERE style = ? AND room_type = '客廳' AND published = 1
        AND version = (SELECT MAX(version) FROM style_set v WHERE v.id = s.id AND v.published = 1)
      ORDER BY min_width_mm DESC, min_depth_mm DESC, id
    `).all(request.style);
    const members = db.prepare(`
      SELECT i.*, p.category, p.name, p.variant, p.price_twd, p.available,
        p.width_mm, p.depth_mm, p.height_mm
      FROM style_set_item i LEFT JOIN mock_quote_product p ON p.id = i.product_id
      WHERE i.set_id = ? AND i.set_version = ?
      ORDER BY CASE i.slot WHEN 'sofa' THEN 1 WHEN 'table' THEN 2 ELSE 3 END
    `);
    return sets.map(set => ({ set, rows: members.all(set.id, set.version) }));
  } finally {
    db.close();
  }
}

export function curateSpace({ dbPath, request }) {
  const reasons = new Set();
  const sets = readSets(dbPath, request);
  const matches = [];
  for (const { set, rows } of sets) {
    if (rows.length !== Object.keys(slotLabels).length ||
        rows.some(row => row.category !== categories[row.slot] || row.available !== 1)) {
      reasons.add('有必備商品缺貨或資料不完整');
      continue;
    }
    const items = rows.map(row => {
      const turned = row.rotation % 180 !== 0;
      const placement = {
        x: row.left_mm / 1000 - request.room.width / 2, z: row.center_z_mm / 1000,
        sx: (turned ? row.depth_mm : row.width_mm) / 1000,
        sz: (turned ? row.width_mm : row.depth_mm) / 1000,
        height: row.height_mm / 1000, rotationDegrees: row.rotation,
      };
      return { slotId: row.slot, productId: row.product_id, name: row.name, variant: row.variant,
        quantity: row.quantity, unitPriceTwd: row.price_twd, subtotalTwd: row.price_twd, placement };
    });
    const totalTwd = items.reduce((sum, item) => sum + item.subtotalTwd, 0);
    const tooSmall = request.room.width * 1000 < set.min_width_mm || request.room.depth * 1000 < set.min_depth_mm ||
      !fitsCuration(items, request);
    if (tooSmall) reasons.add('有套組放不下或碰到門口、固定物');
    if (totalTwd > request.budgetTwd) reasons.add('有套組超出家具預算');
    if (!tooSmall && totalTwd <= request.budgetTwd) matches.push({ set, items, totalTwd });
  }
  if (!matches.length) return { options: [], reasons: sets.length ? [...reasons] : ['此風格尚未發布客廳套組'] };

  const wall = wallCandidates(dbPath, request.wallTags)[0];
  return { options: matches.map(({ set, items, totalTwd }) => ({
    styleSet: { id: set.id, version: set.version, name: set.name, style: set.style },
    room: request.room, wallTags: request.wallTags,
    furnitureQuote: { mode: 'mock_quote', currency: 'TWD', items, totalTwd, budgetTwd: request.budgetTwd },
    wallMaterial: wall ? {
        assetId: wall.id, name: wall.name, tags: wall.tags, sourceUrl: wall.source_url,
        previewUrl: wall.preview_url, fileIndexUrl: wall.file_index_url,
        license: wall.license, versionRef: wall.version_ref,
        repeatMm: wall.repeat_x_mm === null ? null : { x: wall.repeat_x_mm, y: wall.repeat_y_mm },
        use: '視覺試搭', priceTwd: null,
      } : null,
  })), reasons: [] };
}
