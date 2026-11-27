-- Space Selection catalog snapshot schema, 2026-11-26 UTC
-- Extracted from the deployed read-only SQLite snapshot.

CREATE TABLE mock_quote_product (
        id TEXT PRIMARY KEY CHECK (id GLOB 'mock-?*'),
        category TEXT NOT NULL CHECK (category IN ('sofa', 'coffee_table', 'armchair')),
        name TEXT NOT NULL,
        variant TEXT NOT NULL,
        width_mm INTEGER NOT NULL CHECK (width_mm > 0),
        depth_mm INTEGER NOT NULL CHECK (depth_mm > 0),
        height_mm INTEGER NOT NULL CHECK (height_mm > 0),
        price_twd INTEGER NOT NULL CHECK (price_twd > 0),
        style_tags TEXT NOT NULL CHECK (json_valid(style_tags))
      , available INTEGER NOT NULL DEFAULT 1 CHECK (available IN (0, 1))) STRICT;

CREATE TABLE public_asset (
 id TEXT PRIMARY KEY, source TEXT NOT NULL, source_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('model','material')), name TEXT NOT NULL,
 category TEXT NOT NULL, source_url TEXT NOT NULL, preview_url TEXT, file_index_url TEXT,
 license TEXT NOT NULL CHECK(license='CC0-1.0'), license_url TEXT NOT NULL, api_docs_url TEXT NOT NULL,
 version_ref TEXT, source_tags_json TEXT NOT NULL, authors_json TEXT NOT NULL,
 bounds_x_mm REAL, bounds_y_mm REAL, bounds_z_mm REAL, repeat_x_mm REAL, repeat_y_mm REAL,
 review_state TEXT NOT NULL CHECK(review_state='source_indexed'),
 indexed_utc TEXT NOT NULL, UNIQUE(source,source_id)
) STRICT;

CREATE TABLE public_asset_file (
 asset_id TEXT REFERENCES public_asset(id) NOT NULL, path TEXT NOT NULL,
 format TEXT NOT NULL, sha256 TEXT NOT NULL, size_bytes INTEGER NOT NULL,
 PRIMARY KEY(asset_id,path)
) STRICT;

CREATE TABLE public_asset_surface (
 asset_id TEXT REFERENCES public_asset(id) NOT NULL, surface TEXT NOT NULL,
 PRIMARY KEY(asset_id,surface)
) STRICT;

CREATE TABLE public_asset_tag (
 asset_id TEXT REFERENCES public_asset(id) NOT NULL, tag TEXT NOT NULL,
 PRIMARY KEY(asset_id,tag)
) STRICT;

CREATE TABLE style_set (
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

CREATE TABLE style_set_item (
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

CREATE INDEX mock_quote_category ON mock_quote_product(category);

CREATE INDEX public_asset_kind ON public_asset(kind,category);

CREATE INDEX public_asset_surface_lookup ON public_asset_surface(surface,asset_id);

CREATE INDEX public_asset_tag_lookup ON public_asset_tag(tag,asset_id);
