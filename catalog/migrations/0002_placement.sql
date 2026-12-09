-- AD-054 placement fields on the furniture catalogue (replaces db/catalog/placement-constraints.sql, which targeted
-- the PostgreSQL projection that was put on hold). Every field is optional; NULL means "no data", which the
-- placement engine reports as unverified and never blocks.
--
-- Units follow the catalogue: integer millimetres. server/catalog-placement.js converts to the engine's centimetres.
--   placement_category  finer rule category than category_id when the rule table needs it (hinged-wardrobe,
--                       drawer-cabinet); NULL = use category_id
--   clearance_json      { "<front|back|side|left|right>": { "mm": 760, "kind": "access"|"comfort", "shareable": bool } }
--   clearance_source    measured | stated | derived (catalogue vocabulary; the engine calls "stated" "written")
--   specs_json          display-only facts: material, care, warranty, origin, assemblyUrl — never prices (offers)
--   needs_json          e.g. ["power"]; knockdown 1 = ships flat / can be taken apart (P2 delivery check)
-- A variant value wins over its item, which wins over the category default.
PRAGMA user_version = 2;

ALTER TABLE item ADD COLUMN placement_category TEXT
  CHECK (placement_category IS NULL OR (placement_category <> '' AND placement_category NOT GLOB '*[^a-z-]*'));
ALTER TABLE item ADD COLUMN clearance_json TEXT
  CHECK (clearance_json IS NULL OR (json_valid(clearance_json) AND json_type(clearance_json) = 'object'));
ALTER TABLE item ADD COLUMN clearance_source TEXT
  CHECK (clearance_source IS NULL OR clearance_source IN ('measured', 'stated', 'derived'));
ALTER TABLE item ADD COLUMN specs_json TEXT
  CHECK (specs_json IS NULL OR (json_valid(specs_json) AND json_type(specs_json) = 'object'));
ALTER TABLE item ADD COLUMN needs_json TEXT
  CHECK (needs_json IS NULL OR (json_valid(needs_json) AND json_type(needs_json) = 'array'));
ALTER TABLE item ADD COLUMN knockdown INTEGER CHECK (knockdown IS NULL OR knockdown IN (0, 1));

ALTER TABLE variant ADD COLUMN clearance_json TEXT
  CHECK (clearance_json IS NULL OR (json_valid(clearance_json) AND json_type(clearance_json) = 'object'));
ALTER TABLE variant ADD COLUMN clearance_source TEXT
  CHECK (clearance_source IS NULL OR clearance_source IN ('measured', 'stated', 'derived'));
ALTER TABLE variant ADD COLUMN specs_json TEXT
  CHECK (specs_json IS NULL OR (json_valid(specs_json) AND json_type(specs_json) = 'object'));
ALTER TABLE variant ADD COLUMN needs_json TEXT
  CHECK (needs_json IS NULL OR (json_valid(needs_json) AND json_type(needs_json) = 'array'));
ALTER TABLE variant ADD COLUMN knockdown INTEGER CHECK (knockdown IS NULL OR knockdown IN (0, 1));

-- Rules that span two columns or look inside JSON (ALTER TABLE cannot add table constraints).
CREATE TRIGGER item_placement_check_insert BEFORE INSERT ON item
WHEN (NEW.clearance_json IS NULL) <> (NEW.clearance_source IS NULL)
  OR EXISTS (SELECT 1 FROM json_each(coalesce(NEW.specs_json, '{}'))
             WHERE key NOT IN ('material', 'care', 'warranty', 'origin', 'assemblyUrl'))
BEGIN SELECT RAISE(ABORT, 'clearance needs clearance_source; specs holds only material, care, warranty, origin, assemblyUrl (prices belong to offers)'); END;
CREATE TRIGGER item_placement_check_update BEFORE UPDATE OF clearance_json, clearance_source, specs_json ON item
WHEN (NEW.clearance_json IS NULL) <> (NEW.clearance_source IS NULL)
  OR EXISTS (SELECT 1 FROM json_each(coalesce(NEW.specs_json, '{}'))
             WHERE key NOT IN ('material', 'care', 'warranty', 'origin', 'assemblyUrl'))
BEGIN SELECT RAISE(ABORT, 'clearance needs clearance_source; specs holds only material, care, warranty, origin, assemblyUrl (prices belong to offers)'); END;
CREATE TRIGGER variant_placement_check_insert BEFORE INSERT ON variant
WHEN (NEW.clearance_json IS NULL) <> (NEW.clearance_source IS NULL)
  OR EXISTS (SELECT 1 FROM json_each(coalesce(NEW.specs_json, '{}'))
             WHERE key NOT IN ('material', 'care', 'warranty', 'origin', 'assemblyUrl'))
BEGIN SELECT RAISE(ABORT, 'clearance needs clearance_source; specs holds only material, care, warranty, origin, assemblyUrl (prices belong to offers)'); END;
CREATE TRIGGER variant_placement_check_update BEFORE UPDATE OF clearance_json, clearance_source, specs_json ON variant
WHEN (NEW.clearance_json IS NULL) <> (NEW.clearance_source IS NULL)
  OR EXISTS (SELECT 1 FROM json_each(coalesce(NEW.specs_json, '{}'))
             WHERE key NOT IN ('material', 'care', 'warranty', 'origin', 'assemblyUrl'))
BEGIN SELECT RAISE(ABORT, 'clearance needs clearance_source; specs holds only material, care, warranty, origin, assemblyUrl (prices belong to offers)'); END;

-- Placement data changes the validation result, so every change is logged like the other catalogue edits.
CREATE TRIGGER item_placement_log AFTER UPDATE OF placement_category, clearance_json, clearance_source, specs_json, needs_json, knockdown ON item
BEGIN INSERT INTO catalog_change (tbl, row_key, op, before_json, after_json)
  VALUES ('item', OLD.id, 'update',
    json_object('placement_category', OLD.placement_category, 'clearance_json', OLD.clearance_json,
      'clearance_source', OLD.clearance_source, 'specs_json', OLD.specs_json, 'needs_json', OLD.needs_json, 'knockdown', OLD.knockdown),
    json_object('placement_category', NEW.placement_category, 'clearance_json', NEW.clearance_json,
      'clearance_source', NEW.clearance_source, 'specs_json', NEW.specs_json, 'needs_json', NEW.needs_json, 'knockdown', NEW.knockdown)); END;
CREATE TRIGGER variant_placement_log AFTER UPDATE OF clearance_json, clearance_source, specs_json, needs_json, knockdown ON variant
BEGIN INSERT INTO catalog_change (tbl, row_key, op, before_json, after_json)
  VALUES ('variant', OLD.item_id || '#' || OLD.idx, 'update',
    json_object('clearance_json', OLD.clearance_json, 'clearance_source', OLD.clearance_source, 'specs_json', OLD.specs_json,
      'needs_json', OLD.needs_json, 'knockdown', OLD.knockdown),
    json_object('clearance_json', NEW.clearance_json, 'clearance_source', NEW.clearance_source, 'specs_json', NEW.specs_json,
      'needs_json', NEW.needs_json, 'knockdown', NEW.knockdown)); END;
