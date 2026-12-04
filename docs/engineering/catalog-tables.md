# 家具庫資料表欄位說明（AD-076）

家具庫是一個 SQLite 檔，也是正本：團隊直接改它，不從 repo 的檔案產生。表的定義在 [catalog/migrations/](../../catalog/migrations/)，這一頁是導讀；欄位的確切限制以 SQL 檔為準。共用的單位、方向、id 規則見 [module-conventions.md](module-conventions.md)。

| migration | 內容 | 卡 |
|---|---|---|
| [0001_catalog.sql](../../catalog/migrations/0001_catalog.sql) | 所有表、索引，以及款式的不刪除、幾何不可變觸發器 | AD-062 |
| [0002_placement.sql](../../catalog/migrations/0002_placement.sql) | 擺位欄位（淨空、規格說明、需求、可拆）和它們的檢查、修訂紀錄觸發器 | AD-054 |
| [0003_compat_views.sql](../../catalog/migrations/0003_compat_views.sql) | 舊示範資料庫表名的唯讀視圖，讓舊程式照常運作 | AD-071 |
| [0004_catalog_rules.sql](../../catalog/migrations/0004_catalog_rules.sql) | 所有表的不刪除、id 不變、已發布幾何不變、全表修訂紀錄的觸發器；`catalog_writer`；`catalog_change` 加上刪除操作 | AD-072 |
| [0005_variant_footprint.sql](../../catalog/migrations/0005_variant_footprint.sql) | 款式 footprint：`size_mode` 是 room 或 range、款式本身沒有尺寸的品項，可在款式上登記平面尺寸 `footprint_json`（`w_mm`／`d_mm`，正整數毫米；range 品項要落在範圍與步距內；填入後視同已發布幾何，不可再改） | AD-078 |

- `PRAGMA user_version` 等於已套用的 migration 數，目前是 5。
- 現有資料庫用 `npm run catalog:migrate -- --db <檔案>` 升級，用 `npm run catalog:check -- --db <檔案> --models-dir <資料夾>` 檢查。
- 表都是 `STRICT`；尺寸一律是整數毫米，欄位名以 `_mm` 結尾；JSON 欄位都有 `json_valid` 檢查。
- 2026-12-02 正本 r1 的筆數：品項 115、款式 132、資產 1659、材質 115、風格 20、造型 80、報價 24、套組 2、舊 id 對照 44。

## 修訂與變更

| 表 | 用途 | 重要欄位 |
|---|---|---|
| `catalog_revision` | 每發布一次加一列，修訂號 `r<N>` | `revision`（≥ 1，只增）、`change_set_id`、`published_by`、`published_utc` |
| `change_set` | 一批改動：草稿 → 送審 → 核准 → 發布 | `state`（draft、in_review、approved、published、rejected）、`pending_json`（待寫入的列）、`created_by`、`reviewed_by`（不能等於 `created_by`） |
| `catalog_change` | 只新增的修訂紀錄，由觸發器寫入，不能改也不能刪 | `tbl`、`row_key`（主鍵以 `#` 串起來，例如款式是 `<品項 id>#<索引>`）、`op`（insert、update、delete）、`before_json`、`after_json`（整列）、`revision`（不是發布寫入的是空的） |
| `catalog_writer` | 一列：正在發布的修訂號，只在發布的交易裡有值，觸發器用它填 `catalog_change.revision` | `revision` |

送審、核准、發布的流程見 [catalog-admin.md](catalog-admin.md)。

## 品項與款式

**`item`**：一件可擺的東西。

| 欄位 | 意思 |
|---|---|
| `id` | 規則見規範頁第 6 節 |
| `kind` | `furniture`（家具）、`addable`（小物）、`layout-piece`（依房間計算的版面家具）、`part-model`（零件模型） |
| `category_id` | → `category`。分類鍵和擺位規則共用，例如 `bed`、`dtable`、`nightA` |
| `status`、`replaced_by` | `active`、`hidden`、`discontinued`；被取代時指到新品項，此時不能是 `active` |
| `wall`、`wall_source` | 靠牆方式：`none`、`prefer`、`require`、`mounted`、`ceiling`、`on-surface`；以及這個值的來源 |
| `size_mode`、`resize_json` | 尺寸怎麼決定：`fixed`、`variants`、`range`、`room`。`range` 和 `room` 一定要有 `resize_json`，其他一定沒有 |
| `asset_id` | → `asset`，模型；版面家具可以沒有 |
| `price_json` | 參考價格（AD-045 §4）；實際報價在 `offer` |
| `introduced_in` | 第一次發布時的修訂號 |
| `data_json` | 完整的來源紀錄，用來輸出和今天前端一樣的 JSON。版面家具的實際高度在 `heightMm`，吊掛家具的離地高度在 `mountedAtMm` |
| `placement_category` | 擺位規則用的更細分類，例如 `drawer-cabinet`；NULL 就用 `category_id`（0002） |
| `clearance_json`、`clearance_source` | 前後左右要留的淨空：`{ "front": { "mm": 760, "kind": "access", "shareable": true } }`；兩個欄位要同時有值或同時是 NULL（0002） |
| `specs_json` | 只給人看的說明，只能有 material、care、warranty、origin、assemblyUrl，不放價格（0002） |
| `needs_json`、`knockdown` | 需求，例如 `["power"]`；可拆或扁平包裝（0002） |

**`variant`**：品項的一個款式，主鍵是 `(item_id, idx)`。沒分款式的品項也有 `idx = 0`。

| 欄位 | 意思 |
|---|---|
| `w_mm`、`d_mm`、`h_mm` | **擺放尺寸**（正面寬、深、高）。三個要同時有值或同時是 NULL；只有版面家具是 NULL，尺寸由房間算 |
| `footprint_json` | **款式的佔地**（0005，AD-078）：`{ "w_mm"?, "d_mm"? }`，型錄座標（正面朝 +z，w 是正面寬），沒有高度。只給 `w_mm` 是 NULL、而且品項的 `size_mode` 是 `room` 或 `range` 的款式，例如餐桌「小餐桌 100×70」、書桌「加寬書桌 80 深」（只有深）、地毯「小地毯 160×230」。只給一邊時，另一邊照房間算。整數毫米；`range` 的品項要落在可調範圍和格距上。API 回 `footprintMm: { w?, d? }` |
| `size_source` | `measured`、`stated`、`derived` |
| `asset_id`、`price_json`、`status` | 這個款式自己的模型、價格、狀態；`asset_id`、`price_json` 是 NULL 時沿用品項的。r1 的款式全部沒有自己的 `asset_id` |
| `clearance_json`、`specs_json`、`needs_json`、`knockdown` | 同品項；款式的值優先於品項，品項優先於分類預設（0002） |

- 觸發器：款式不能刪除；發布過的款式不能改 `w_mm`、`d_mm`、`h_mm`、`asset_id`；品項不能改 `size_mode`、`resize_json`、`asset_id`（0004）；`footprint_json` 空的可以補一次，補了就不能改或清掉（0005，同一次發布新增的款式除外）；每次修改都寫進 `catalog_change`。
- 相關表：
  - `item_room`：可以放在哪些空間（客廳、臥室、餐廳、廚房、衛浴、書房）；
  - `item_style`：屬於哪些風格；
  - `item_tag`：標籤；
  - `item_finish`：可選的材質。

## 資產（模型、材質圖、公開素材）

**`asset`**：一個 3D 模型、程式產生的模型或材質。公開素材（Poly Haven、ambientCG）的索引也在這裡。

| 欄位 | 意思 |
|---|---|
| `kind` | `model`、`procedural`、`material` |
| `review_state` | `source_indexed` → `downloaded` → `normalised` → `approved`（或 `rejected`）。`approved` 要有 `reviewed_by`、`reviewed_at`；模型要有量過的外框 |
| `file`、`file_sha256`、`bytes` | **產品實際用的模型檔**。檔名帶雜湊前 12 碼（`<鍵>-<雜湊>.glb`），放在模型資料夾，只新增不覆寫 |
| `transform_json`、`fit_json`、`stretchable` | 正規化設定：轉成正面 +z、縮放、能不能非等比拉伸 |
| `bbox_w_mm`、`bbox_d_mm`、`bbox_h_mm`、`bbox_source` | 正規化後量的外框，glTF 軸向（w = x、h = y、d = z）。這不是擺放尺寸，擺放尺寸看 `variant` |
| `source`、`source_id`、`source_url`、`licence_id`、`author` | 來源和授權；`(source, source_id)` 不重複 |
| `index_bounds_*_mm`、`repeat_*_mm` | 公開素材索引的原始外框（Blender 軸向，只用來篩選）和材質圖一塊的大小 |

相關表：
- `asset_file`：每個已知檔案的紀錄，包含 2 筆從未複製進模型資料夾的上游原始下載檔。產品用的檔案以 `asset.file` 為準；
- `asset_surface`：可以用在哪些表面；
- `asset_tag`：標籤。`category:<名稱>` 是索引用的分類，不算一般標籤；
- `licence`：授權，`attribution_required = 1` 的要標示作者。

## 材質、風格、型錄設定

- `finish`：牆、地板、天花板、家具表面的材質，id 是 `<表面>/<名稱>`。`color` 是小寫 `#rrggbb`，可以指到材質圖（`texture_asset_id`）或模型（`model_asset_id`），有價格和狀態。`finish_surface` 記可以用在哪些表面。
- `style`、`look`：風格和造型，id 是 `style:<代碼>`、`look:<代碼>/<名稱>`。`style.legacy_name` 是舊名稱。
- `category`：分類，可以有上層分類（`parent_id`）。
- `catalog_setting`：型錄層級的設定，值是 JSON。
  - `tagGroups`、`clashes`、`priceTiers`、`parts`、`slots` 對應規格裡的 `CatalogDocument`。
  - `legacyCatalog`、`libraryAtlas` 只給過渡期的 `catalog.js`、`library.json` 用，不在 API 文件裡（AD-073，見 [catalog-legacy-files.md](catalog-legacy-files.md)）。
- `alias`：舊 id 對照，主鍵是 `(scope, legacy)`，`target_kind` 指出要去哪張表找。

## 報價與套組

- `supplier`、`offer`：報價對到款式 `(item_id, variant_idx)`。
  - `price_twd` 是正整數；`illustrative = 1` 表示示意價；`in_stock` 是否有貨。
  - `stated_*_mm` 是供應商標示的尺寸，只用來顯示和比對差多少。
- `curated_set`、`curated_set_item`：擺好的一整套，主鍵是 `(id, version)`。每一件指到款式，位置是 `left_mm`、`center_z_mm`，`rotation` 是 0、90、180、270 度。

## 相容視圖（0003，唯讀）

這些視圖讓還沒改寫的舊程式，照舊的表名讀家具庫。它們不複製資料，也不能寫入。新程式請直接讀上面的表，不要讀視圖。

| 視圖 | 來源 | 用這個表名查詢的程式（2026-12-02） |
|---|---|---|
| `mock_quote_product` | `mock-*` 品項 + 款式 0 + 報價 | `api/curate-space.js`、`catalog/space-curator.mjs`、`catalog/quote-pilot.mjs`、`scripts/product-model-api.mjs` |
| `style_set`、`style_set_item` | `curated_set`、`curated_set_item` | `catalog/space-curator.mjs` |
| `public_asset`、`public_asset_tag`、`public_asset_surface` | `asset`、`asset_tag`、`asset_surface` | `catalog/space-curator.mjs` |

最後一個讀它的程式改寫之後，用新的 migration 把視圖拿掉。
