-- 家具庫 SQLite schema 0001（AD-062）。SQLite 是正本，經型錄管理 API 寫入（catalog-schema-assessment.md 第 4 節）。
-- 版本由 PRAGMA user_version 記錄；遷移前先備份（local-catalog-sqlite.md 第 3 節）。
-- 這份檔案和 catalog-schema-assessment.md 2.2 的 DDL 一致；修改時兩邊一起改。
PRAGMA user_version = 1;          -- schema 版本；改 schema 就 +1

-- 資料庫正本（2026-12-02 更正，見第 4 節）：修訂號、變更集、修訂紀錄取代原本的 release／雜湊。
CREATE TABLE catalog_revision (
  revision     INTEGER PRIMARY KEY CHECK (revision >= 1),            -- 每發布一個變更集 +1，只增不減
  change_set_id INTEGER NOT NULL UNIQUE REFERENCES change_set(id),
  published_by TEXT NOT NULL,
  published_utc TEXT NOT NULL
) STRICT;
CREATE TABLE change_set (
  id           INTEGER PRIMARY KEY,
  title        TEXT NOT NULL,
  state        TEXT NOT NULL CHECK (state IN ('draft', 'in_review', 'approved', 'published', 'rejected')),
  created_by   TEXT NOT NULL,
  reviewed_by  TEXT,
  review_note  TEXT,
  pending_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(pending_json)),   -- 待套用的列（發布時才寫進正式表）
  created_utc  TEXT NOT NULL,
  updated_utc  TEXT NOT NULL,
  CHECK (reviewed_by IS NULL OR reviewed_by <> created_by)                       -- 核准的人不能是送審的人
) STRICT;
-- 只能新增的修訂紀錄：觸發器在每次 INSERT／UPDATE 時寫入（下面示範 variant 的一個）。
CREATE TABLE catalog_change (
  id           INTEGER PRIMARY KEY,
  revision     INTEGER,                                               -- 發布交易裡由程式填入
  tbl          TEXT NOT NULL, row_key TEXT NOT NULL,
  op           TEXT NOT NULL CHECK (op IN ('insert', 'update')),
  before_json  TEXT CHECK (before_json IS NULL OR json_valid(before_json)),
  after_json   TEXT NOT NULL CHECK (json_valid(after_json)),
  at_utc       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE TABLE licence (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, url TEXT NOT NULL,
  attribution_required INTEGER NOT NULL CHECK (attribution_required IN (0, 1))
) STRICT;

CREATE TABLE category (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, parent_id TEXT REFERENCES category(id)
) STRICT;

-- 3D 與材質資產。公開素材索引（原 public_asset）併進來，用 source + source_id 去重。
CREATE TABLE asset (
  id            TEXT PRIMARY KEY,                    -- asset:<…>，或公開素材的 polyhaven:<id>、ambientcg:<id>
  kind          TEXT NOT NULL CHECK (kind IN ('model', 'procedural', 'material')),
  name          TEXT NOT NULL,
  review_state  TEXT NOT NULL CHECK (review_state IN ('source_indexed', 'downloaded', 'normalised', 'approved', 'rejected')),   -- 3.4 的表
  reviewed_by   TEXT,                                -- 3.3：誰看圖確認過
  reviewed_at   TEXT,
  -- 檔案：downloaded 以後才有
  file          TEXT,
  file_sha256   TEXT CHECK (file_sha256 IS NULL OR length(file_sha256) = 64),
  bytes         INTEGER CHECK (bytes IS NULL OR bytes > 0),
  -- 正規化設定（3.3）：transform 是 { rotY（度）, scale }，fit 是 { maxW_mm, maxH_mm }
  transform_json TEXT CHECK (transform_json IS NULL OR json_valid(transform_json)),
  fit_json      TEXT CHECK (fit_json IS NULL OR json_valid(fit_json)),
  tint_json     TEXT CHECK (tint_json IS NULL OR json_valid(tint_json)),
  place_on      TEXT,
  stretchable   INTEGER NOT NULL DEFAULT 0 CHECK (stretchable IN (0, 1)),   -- 3D：可以非等比拉伸；size_mode = range 的品項，資產必須是 procedural 或 stretchable = 1
  -- 外框：正規化之後量的整數毫米，glTF 軸向（w = x、h = y、d = z）
  bbox_w_mm INTEGER, bbox_d_mm INTEGER, bbox_h_mm INTEGER,
  bbox_source   TEXT CHECK (bbox_source IN ('measured-normalised', 'source-index', 'stated')),
  -- 來源與授權
  source        TEXT NOT NULL,                       -- project, polyhaven, ambientcg, …
  source_id     TEXT,
  source_url    TEXT,
  licence_id    TEXT NOT NULL REFERENCES licence(id),
  author        TEXT,
  version_ref   TEXT,
  -- 索引原始外框：照原欄位保存，Blender 軸向（z 是高、y 是深），只用來篩選，不當品項尺寸（3.4）
  index_bounds_x_mm REAL, index_bounds_y_mm REAL, index_bounds_z_mm REAL,
  repeat_x_mm REAL, repeat_y_mm REAL,                -- 材質一塊多大；ambientCG 缺（3.4）
  repeat_source TEXT CHECK (repeat_source IS NULL OR repeat_source IN ('source-index', 'stated', 'derived')),
  preview_url TEXT, file_index_url TEXT, api_docs_url TEXT,
  source_tags_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(source_tags_json)),
  indexed_utc TEXT,
  UNIQUE (source, source_id),
  CHECK (review_state = 'source_indexed' OR kind = 'procedural' OR (file IS NOT NULL AND file_sha256 IS NOT NULL)),   -- 下載以後一定有檔案（程式產生的模型沒有檔案）
  CHECK (review_state <> 'approved' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)),
  CHECK (review_state <> 'approved' OR kind <> 'model' OR bbox_source = 'measured-normalised')
) STRICT;
CREATE TABLE asset_file (asset_id TEXT NOT NULL REFERENCES asset(id), path TEXT NOT NULL, format TEXT NOT NULL,
  sha256 TEXT NOT NULL, size_bytes INTEGER NOT NULL, PRIMARY KEY (asset_id, path)) STRICT;
CREATE TABLE asset_surface (asset_id TEXT NOT NULL REFERENCES asset(id), surface TEXT NOT NULL, PRIMARY KEY (asset_id, surface)) STRICT;
CREATE TABLE asset_tag (asset_id TEXT NOT NULL REFERENCES asset(id), tag TEXT NOT NULL, PRIMARY KEY (asset_id, tag)) STRICT;

CREATE TABLE item (
  id           TEXT PRIMARY KEY,                     -- lib:<k>, addable:<k>, piece:<k>, part:<k>, mock-…
  kind         TEXT NOT NULL CHECK (kind IN ('furniture', 'addable', 'layout-piece', 'part-model')),
  name         TEXT NOT NULL,
  category_id  TEXT NOT NULL REFERENCES category(id),
  status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'hidden', 'discontinued')),
  replaced_by  TEXT REFERENCES item(id),
  wall         TEXT NOT NULL CHECK (wall IN ('none', 'prefer', 'require', 'mounted', 'ceiling', 'on-surface')),
  wall_source  TEXT NOT NULL CHECK (wall_source IN ('stated', 'derived')),
  rooms_source TEXT NOT NULL CHECK (rooms_source IN ('stated', 'derived')),
  -- 尺寸從哪來（使用者 12-02 決定：擺放尺寸以型錄為準，只有部分品項可調）
  size_mode    TEXT NOT NULL DEFAULT 'fixed' CHECK (size_mode IN ('fixed', 'variants', 'range', 'room')),
  -- range：{ "w": { "min_mm", "max_mm", "step_mm" } | null, "d": …, "h": … }（例如地毯 w、d 各 1200–3500／100）
  -- room：{ "rule": "<layout 規則名>", "min_mm": { "w"?, "d"? } }，尺寸由 layout 依房間算，建立或轉換時凍結在擺放上
  resize_json  TEXT CHECK (resize_json IS NULL OR json_valid(resize_json)),
  asset_id     TEXT REFERENCES asset(id),            -- layout-piece 可以沒有
  price_json   TEXT NOT NULL CHECK (json_valid(price_json)),        -- AD-045 §4 的 price
  introduced_in INTEGER NOT NULL,                    -- 第一次發布時的修訂號
  data_json    TEXT NOT NULL CHECK (json_valid(data_json)),         -- 完整的來源紀錄（給前端 JSON 輸出一致）
  CHECK (replaced_by IS NULL OR status <> 'active'),
  CHECK ((size_mode IN ('range', 'room')) = (resize_json IS NOT NULL))
) STRICT;
CREATE TABLE item_room  (item_id TEXT NOT NULL REFERENCES item(id), space TEXT NOT NULL
  CHECK (space IN ('客廳', '臥室', '餐廳', '廚房', '衛浴', '書房')), PRIMARY KEY (item_id, space)) STRICT;
CREATE TABLE item_style (item_id TEXT NOT NULL REFERENCES item(id), style_id TEXT NOT NULL REFERENCES style(id), PRIMARY KEY (item_id, style_id)) STRICT;
CREATE TABLE item_tag   (item_id TEXT NOT NULL REFERENCES item(id), tag TEXT NOT NULL, PRIMARY KEY (item_id, tag)) STRICT;

-- 款式：沒有分款式的品項也有一個 idx 0（AD-045 §8.1）。尺寸 NULL 只限 layout-piece（尺寸由房間算）。
CREATE TABLE variant (
  item_id   TEXT NOT NULL REFERENCES item(id),
  idx       INTEGER NOT NULL CHECK (idx >= 0),
  name      TEXT NOT NULL,
  w_mm INTEGER CHECK (w_mm > 0), d_mm INTEGER CHECK (d_mm > 0), h_mm INTEGER CHECK (h_mm > 0),
  size_source TEXT CHECK (size_source IN ('measured', 'stated', 'derived')),
  asset_id  TEXT REFERENCES asset(id),
  price_json TEXT CHECK (price_json IS NULL OR json_valid(price_json)),
  status    TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'hidden', 'discontinued')),
  PRIMARY KEY (item_id, idx),
  CHECK ((w_mm IS NULL) = (d_mm IS NULL) AND (d_mm IS NULL) = (h_mm IS NULL))
) STRICT;

CREATE TABLE finish (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, color TEXT CHECK (color IS NULL OR color GLOB '#[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]'),
  texture_asset_id TEXT REFERENCES asset(id), model_asset_id TEXT REFERENCES asset(id),
  price_json TEXT NOT NULL CHECK (json_valid(price_json)),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'hidden', 'discontinued')),
  replaced_by TEXT REFERENCES finish(id), data_json TEXT NOT NULL CHECK (json_valid(data_json))
) STRICT;
CREATE TABLE finish_surface (finish_id TEXT NOT NULL REFERENCES finish(id), applies_to TEXT NOT NULL, PRIMARY KEY (finish_id, applies_to)) STRICT;
CREATE TABLE item_finish (item_id TEXT NOT NULL REFERENCES item(id), finish_id TEXT NOT NULL REFERENCES finish(id), PRIMARY KEY (item_id, finish_id)) STRICT;

-- 型錄層級的資料（API 規格 v2.2 的 CatalogDocument）：tagGroups、clashes、priceTiers、parts、slots，值是 JSON。
CREATE TABLE catalog_setting (key TEXT PRIMARY KEY, value_json TEXT NOT NULL CHECK (json_valid(value_json))) STRICT;
CREATE TABLE style (id TEXT PRIMARY KEY, name TEXT NOT NULL, legacy_name TEXT, data_json TEXT NOT NULL CHECK (json_valid(data_json))) STRICT;
CREATE TABLE look  (id TEXT PRIMARY KEY, style_id TEXT NOT NULL REFERENCES style(id), name TEXT NOT NULL,
  data_json TEXT NOT NULL CHECK (json_valid(data_json))) STRICT;

-- 舊 id：帶範圍。target_kind 指出要去哪張表找。
CREATE TABLE alias (
  scope TEXT NOT NULL, legacy TEXT NOT NULL,
  target_kind TEXT NOT NULL CHECK (target_kind IN ('item', 'finish', 'style', 'look', 'category')),
  target_id TEXT NOT NULL,
  PRIMARY KEY (scope, legacy)
) STRICT;

-- 報價：對到款式（AD-045 §8.1）。mock_quote_product 的價格搬到這裡。
CREATE TABLE supplier (id TEXT PRIMARY KEY, name TEXT NOT NULL, url TEXT) STRICT;
CREATE TABLE offer (
  item_id TEXT NOT NULL, variant_idx INTEGER NOT NULL,
  supplier_id TEXT NOT NULL REFERENCES supplier(id), sku TEXT NOT NULL,
  price_twd INTEGER NOT NULL CHECK (price_twd > 0),
  illustrative INTEGER NOT NULL CHECK (illustrative IN (0, 1)),
  stated_w_mm INTEGER, stated_d_mm INTEGER, stated_h_mm INTEGER,   -- 供應商標示的尺寸（只用來做容許差檢查和顯示）
  in_stock INTEGER NOT NULL DEFAULT 1 CHECK (in_stock IN (0, 1)),
  url TEXT, updated_utc TEXT NOT NULL,
  PRIMARY KEY (item_id, variant_idx, supplier_id, sku),
  FOREIGN KEY (item_id, variant_idx) REFERENCES variant(item_id, idx)
) STRICT;

-- 擺好的一整套（原 style_set／style_set_item），改指向款式。
CREATE TABLE curated_set (
  id TEXT NOT NULL, version INTEGER NOT NULL CHECK (version > 0), style_id TEXT NOT NULL,
  space TEXT NOT NULL, name TEXT NOT NULL,
  min_w_mm INTEGER NOT NULL CHECK (min_w_mm > 0), min_d_mm INTEGER NOT NULL CHECK (min_d_mm > 0),
  published INTEGER NOT NULL CHECK (published IN (0, 1)),
  PRIMARY KEY (id, version)
) STRICT;
CREATE TABLE curated_set_item (
  set_id TEXT NOT NULL, set_version INTEGER NOT NULL, slot TEXT NOT NULL,
  item_id TEXT NOT NULL, variant_idx INTEGER NOT NULL DEFAULT 0,
  quantity INTEGER NOT NULL CHECK (quantity >= 1),
  left_mm INTEGER NOT NULL, center_z_mm INTEGER NOT NULL,
  rotation INTEGER NOT NULL CHECK (rotation IN (0, 90, 180, 270)),
  PRIMARY KEY (set_id, set_version, slot),
  FOREIGN KEY (set_id, set_version) REFERENCES curated_set(id, version),
  FOREIGN KEY (item_id, variant_idx) REFERENCES variant(item_id, idx)
) STRICT;

CREATE INDEX item_category ON item (category_id, status);
CREATE INDEX variant_size  ON variant (w_mm, d_mm, h_mm);
CREATE INDEX asset_kind    ON asset (kind, review_state);
CREATE INDEX asset_surface_lookup ON asset_surface (surface, asset_id);
CREATE INDEX asset_tag_lookup     ON asset_tag (tag, asset_id);
CREATE INDEX item_tag_lookup      ON item_tag (tag, item_id);

-- 規則由資料庫強制（第 4.1 節）：不能刪除；已發布的幾何欄位不能改。其他表比照。
CREATE TRIGGER variant_no_delete BEFORE DELETE ON variant
BEGIN SELECT RAISE(ABORT, 'catalog rows are never deleted; set status instead'); END;
CREATE TRIGGER variant_geometry_frozen BEFORE UPDATE OF w_mm, d_mm, h_mm, asset_id ON variant
WHEN (SELECT introduced_in FROM item WHERE id = OLD.item_id) IS NOT NULL
  AND (OLD.w_mm IS NOT NEW.w_mm OR OLD.d_mm IS NOT NEW.d_mm OR OLD.h_mm IS NOT NEW.h_mm OR OLD.asset_id IS NOT NEW.asset_id)
BEGIN SELECT RAISE(ABORT, 'published geometry is immutable; create a new id and set replaced_by'); END;
CREATE TRIGGER variant_log_update AFTER UPDATE ON variant
BEGIN INSERT INTO catalog_change (tbl, row_key, op, before_json, after_json)
  VALUES ('variant', OLD.item_id || '#' || OLD.idx, 'update',
    json_object('name', OLD.name, 'status', OLD.status, 'price_json', OLD.price_json),
    json_object('name', NEW.name, 'status', NEW.status, 'price_json', NEW.price_json)); END;
