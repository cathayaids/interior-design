-- AD-078 (PO decision, option A): a variant of a room-sized or freely resizable item can state its footprint.
--   The catalogue stores a variant's size as w, d and h together (0001), but the height of a room-sized piece
--   (餐桌, 書桌, …) comes from the room, and a rug variant is only a starting size within its range. So these variants
--   had no size in the catalogue, and the page kept theirs in edit-furniture-catalog.js. footprint_json holds it:
--     { "w_mm"?: <int>, "d_mm"?: <int> }   catalogue frame (front faces +z, w is the front width), at least one side
--   Rules, enforced here for every way of writing:
--     - only on items whose size_mode is room or range, and only on variants without their own w/d/h;
--     - positive whole millimetres; on a range item, each side within the item's range and on its step;
--     - once filled, never changed (like published geometry): NULL may be filled in once, and the fill is logged.
--       A variant added by the revision being published can still be completed in that same publish.
PRAGMA user_version = 5;

ALTER TABLE variant ADD COLUMN footprint_json TEXT CHECK (footprint_json IS NULL OR json_valid(footprint_json));

CREATE TRIGGER variant_footprint_check_insert BEFORE INSERT ON variant
WHEN NEW.footprint_json IS NOT NULL AND (
     json_type(NEW.footprint_json) IS NOT 'object'
  OR NOT EXISTS (SELECT 1 FROM json_each(NEW.footprint_json))
  OR EXISTS (SELECT 1 FROM json_each(NEW.footprint_json) f
             WHERE f.key NOT IN ('w_mm', 'd_mm') OR f.type <> 'integer' OR f.value <= 0)
  OR NEW.w_mm IS NOT NULL
  OR NOT EXISTS (SELECT 1 FROM item i WHERE i.id = NEW.item_id AND i.size_mode IN ('room', 'range'))
  OR EXISTS (SELECT 1 FROM item i, json_each(NEW.footprint_json) f
             WHERE i.id = NEW.item_id AND i.size_mode = 'range' AND (
                   json_type(i.resize_json, '$.' || substr(f.key, 1, 1)) IS NOT 'object'
                OR f.value < json_extract(i.resize_json, '$.' || substr(f.key, 1, 1) || '.min_mm')
                OR f.value > json_extract(i.resize_json, '$.' || substr(f.key, 1, 1) || '.max_mm')
                OR (f.value - json_extract(i.resize_json, '$.' || substr(f.key, 1, 1) || '.min_mm'))
                   % json_extract(i.resize_json, '$.' || substr(f.key, 1, 1) || '.step_mm') <> 0)))
BEGIN SELECT RAISE(ABORT, 'footprint_json is { w_mm?, d_mm? } in whole mm, only on variants without w/d/h of room or range items, within the range'); END;

CREATE TRIGGER variant_footprint_check_update BEFORE UPDATE OF footprint_json, w_mm ON variant
WHEN NEW.footprint_json IS NOT NULL AND (
     json_type(NEW.footprint_json) IS NOT 'object'
  OR NOT EXISTS (SELECT 1 FROM json_each(NEW.footprint_json))
  OR EXISTS (SELECT 1 FROM json_each(NEW.footprint_json) f
             WHERE f.key NOT IN ('w_mm', 'd_mm') OR f.type <> 'integer' OR f.value <= 0)
  OR NEW.w_mm IS NOT NULL
  OR NOT EXISTS (SELECT 1 FROM item i WHERE i.id = NEW.item_id AND i.size_mode IN ('room', 'range'))
  OR EXISTS (SELECT 1 FROM item i, json_each(NEW.footprint_json) f
             WHERE i.id = NEW.item_id AND i.size_mode = 'range' AND (
                   json_type(i.resize_json, '$.' || substr(f.key, 1, 1)) IS NOT 'object'
                OR f.value < json_extract(i.resize_json, '$.' || substr(f.key, 1, 1) || '.min_mm')
                OR f.value > json_extract(i.resize_json, '$.' || substr(f.key, 1, 1) || '.max_mm')
                OR (f.value - json_extract(i.resize_json, '$.' || substr(f.key, 1, 1) || '.min_mm'))
                   % json_extract(i.resize_json, '$.' || substr(f.key, 1, 1) || '.step_mm') <> 0)))
BEGIN SELECT RAISE(ABORT, 'footprint_json is { w_mm?, d_mm? } in whole mm, only on variants without w/d/h of room or range items, within the range'); END;

-- Filled once: a footprint that is there never changes or goes away (projects froze their sizes from it).
CREATE TRIGGER variant_footprint_frozen BEFORE UPDATE OF footprint_json ON variant
WHEN OLD.footprint_json IS NOT NULL AND OLD.footprint_json IS NOT NEW.footprint_json
  AND NOT EXISTS (SELECT 1 FROM catalog_change WHERE tbl = 'variant' AND row_key = OLD.item_id || '#' || OLD.idx AND op = 'insert'
                  AND revision = (SELECT revision FROM catalog_writer WHERE id = 1))
BEGIN SELECT RAISE(ABORT, 'a variant footprint, once filled, never changes; add a new variant'); END;

-- The variant log triggers list every column (scripts/catalog/log-triggers.mjs): recreated with footprint_json.
DROP TRIGGER variant_log_insert;
DROP TRIGGER variant_log_update;
CREATE TRIGGER variant_log_insert AFTER INSERT ON "variant"
BEGIN INSERT INTO catalog_change (revision, tbl, row_key, op, before_json, after_json) VALUES ((SELECT revision FROM catalog_writer WHERE id = 1), 'variant', NEW."item_id" || '#' || NEW."idx", 'insert', NULL, json_object('item_id', NEW."item_id", 'idx', NEW."idx", 'name', NEW."name", 'w_mm', NEW."w_mm", 'd_mm', NEW."d_mm", 'h_mm', NEW."h_mm", 'size_source', NEW."size_source", 'asset_id', NEW."asset_id", 'price_json', NEW."price_json", 'status', NEW."status", 'clearance_json', NEW."clearance_json", 'clearance_source', NEW."clearance_source", 'specs_json', NEW."specs_json", 'needs_json', NEW."needs_json", 'knockdown', NEW."knockdown", 'footprint_json', NEW."footprint_json")); END;
CREATE TRIGGER variant_log_update AFTER UPDATE ON "variant"
BEGIN INSERT INTO catalog_change (revision, tbl, row_key, op, before_json, after_json) VALUES ((SELECT revision FROM catalog_writer WHERE id = 1), 'variant', OLD."item_id" || '#' || OLD."idx", 'update', json_object('item_id', OLD."item_id", 'idx', OLD."idx", 'name', OLD."name", 'w_mm', OLD."w_mm", 'd_mm', OLD."d_mm", 'h_mm', OLD."h_mm", 'size_source', OLD."size_source", 'asset_id', OLD."asset_id", 'price_json', OLD."price_json", 'status', OLD."status", 'clearance_json', OLD."clearance_json", 'clearance_source', OLD."clearance_source", 'specs_json', OLD."specs_json", 'needs_json', OLD."needs_json", 'knockdown', OLD."knockdown", 'footprint_json', OLD."footprint_json"), json_object('item_id', NEW."item_id", 'idx', NEW."idx", 'name', NEW."name", 'w_mm', NEW."w_mm", 'd_mm', NEW."d_mm", 'h_mm', NEW."h_mm", 'size_source', NEW."size_source", 'asset_id', NEW."asset_id", 'price_json', NEW."price_json", 'status', NEW."status", 'clearance_json', NEW."clearance_json", 'clearance_source', NEW."clearance_source", 'specs_json', NEW."specs_json", 'needs_json', NEW."needs_json", 'knockdown', NEW."knockdown", 'footprint_json', NEW."footprint_json")); END;
