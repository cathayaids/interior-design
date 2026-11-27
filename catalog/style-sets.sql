PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS style_set (
  id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  style TEXT NOT NULL,
  room_type TEXT NOT NULL,
  name TEXT NOT NULL,
  min_width_mm INTEGER NOT NULL CHECK (min_width_mm > 0),
  min_depth_mm INTEGER NOT NULL CHECK (min_depth_mm > 0),
  published INTEGER NOT NULL CHECK (published IN (0, 1)),
  PRIMARY KEY (id, version)
) STRICT;
CREATE TABLE IF NOT EXISTS style_set_item (
  set_id TEXT NOT NULL,
  set_version INTEGER NOT NULL,
  slot TEXT NOT NULL CHECK (slot IN ('sofa', 'table', 'chair')),
  product_id TEXT NOT NULL REFERENCES mock_quote_product(id),
  quantity INTEGER NOT NULL CHECK (quantity = 1),
  left_mm INTEGER NOT NULL,
  center_z_mm INTEGER NOT NULL,
  rotation INTEGER NOT NULL CHECK (rotation IN (0, 90, 180, 270)),
  PRIMARY KEY (set_id, set_version, slot),
  FOREIGN KEY (set_id, set_version) REFERENCES style_set(id, version)
) STRICT;
ALTER TABLE mock_quote_product ADD COLUMN available INTEGER NOT NULL DEFAULT 1 CHECK (available IN (0, 1));
INSERT INTO style_set VALUES
  ('washitsu-standard', 1, 'muji', '客廳', '和室風・標準客廳', 3800, 3200, 1),
  ('washitsu-compact', 1, 'muji', '客廳', '和室風・小客廳', 2900, 2800, 1);
INSERT INTO style_set_item VALUES
  ('washitsu-standard', 1, 'sofa', 'mock-sofa-02', 1, 480, 150, 90),
  ('washitsu-standard', 1, 'table', 'mock-table-06', 1, 1490, 150, 0),
  ('washitsu-standard', 1, 'chair', 'mock-chair-02', 1, 2500, -650, 270),
  ('washitsu-compact', 1, 'sofa', 'mock-sofa-06', 1, 440, 200, 90),
  ('washitsu-compact', 1, 'table', 'mock-table-01', 1, 1370, 200, 90),
  ('washitsu-compact', 1, 'chair', 'mock-chair-06', 1, 2130, -430, 270);
COMMIT;
