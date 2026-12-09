// AD-054 × AD-062: the placement engine's item and variant records, read from the furniture catalogue SQLite.
//
// The catalogue stores integer millimetres (catalog/migrations/0002_placement.sql). The engine's catalogue records use
// centimetres: sizes as numbers, clearance as whole centimetres (placement-catalog.js), so a clearance that is not a
// whole number of centimetres is rejected here instead of being rounded.
// Rule category: item.placement_category when set (finer than the catalogue category, e.g. drawer-cabinet),
// otherwise item.category_id — the catalogue categories use the same keys as the rule table (bed, sofa, dtable, …).
// A NULL size (room-sized layout pieces) leaves the footprint to the caller's placement.size, as the engine expects;
// item.height (cm) gives their measured height (AD-070). item.mountedAt (cm) is the underside of a wall-hung piece:
// pass it as the placement's y (metres).
import { validatePlacementFields } from '../prototype/fast-route/lib/placement-catalog.js';

const ENGINE_SOURCE = { measured: 'measured', stated: 'written', derived: 'derived' };

function placementFields(row, where) {
  const fields = {};
  if (row.clearance_json != null) {
    fields.clearance = {};
    for (const [direction, { mm, ...rule }] of Object.entries(JSON.parse(row.clearance_json))) {
      if (!Number.isSafeInteger(mm) || mm % 10 !== 0) {
        throw new RangeError(`${where}: clearance.${direction}.mm must be whole centimetres in millimetres`);
      }
      fields.clearance[direction] = { cm: mm / 10, ...rule };
    }
    fields.clearanceSource = ENGINE_SOURCE[row.clearance_source];
  }
  if (row.specs_json != null) fields.specs = JSON.parse(row.specs_json);
  if (row.needs_json != null) fields.needs = JSON.parse(row.needs_json);
  if (row.knockdown != null) fields.knockdown = row.knockdown === 1;
  const problems = validatePlacementFields(fields);
  if (problems.length) throw new RangeError(`${where}: ${problems.join('; ')}`);
  return fields;
}

/**
 * `{ item, variant }` for one catalogue variant, ready for a placement passed to evaluatePlacements or
 * validateRoomDesign. Throws RangeError for an unknown id or invalid placement data.
 */
export function placementRecords(db, itemId, idx = 0) {
  const item = db.prepare('SELECT * FROM item WHERE id = ?').get(itemId);
  if (!item) throw new RangeError(`unknown catalogue item ${itemId}`);
  const variant = db.prepare('SELECT * FROM variant WHERE item_id = ? AND idx = ?').get(itemId, idx);
  if (!variant) throw new RangeError(`unknown catalogue variant ${itemId}#${idx}`);
  const where = `${itemId}#${idx}`;
  const data = JSON.parse(item.data_json);
  return {
    item: { id: item.id, category: item.placement_category ?? item.category_id, wall: item.wall,
      ...(Number.isFinite(data.heightMm) && { height: data.heightMm / 10 }),
      ...(Number.isFinite(data.mountedAtMm) && { mountedAt: data.mountedAtMm / 10 }),
      ...placementFields(item, item.id) },
    variant: {
      id: where, index: idx,
      ...(variant.w_mm != null && {
        size: { w: variant.w_mm / 10, d: variant.d_mm / 10, h: variant.h_mm / 10 }, sizeSource: variant.size_source,
      }),
      ...placementFields(variant, where),
    },
  };
}
