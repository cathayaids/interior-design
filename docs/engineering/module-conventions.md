# 各模組共用規範（AD-076）

風水、合規、家具庫、擺位、報價等模組由不同的人開發，交換資料時都照這一頁。各條後面附上依據：程式、規格或資料表。這一頁和它們不一致時，以程式和資料表為準，並回頭修這一頁。

相關文件：
- API 規格：[editor-openapi-v2.yaml](editor-openapi-v2.yaml)（v2.2），改了什麼見 [api-v2-changes.md](api-v2-changes.md)。[editor-openapi.yaml](editor-openapi.yaml) 是舊版 v1，不要再加東西。
- 家具庫資料表：[catalog-tables.md](catalog-tables.md)，定義在 [catalog/migrations/](../../catalog/migrations/)。
- 新模組怎麼接家具庫：[catalog-for-modules.md](catalog-for-modules.md)。

## 1. 單位：存毫米整數、執行用公尺、顯示用公分

| 用在哪裡 | 單位 | 例子 |
|---|---|---|
| 存起來的尺寸：家具庫的 `*_mm` 欄位、存檔裡的 `dimensionsMm`、API 裡名稱以 `Mm` 結尾的欄位 | **毫米整數** | `w_mm = 2140` |
| 程式執行時：3D、版面、擺位檢查、HomeModel、RoomState 的位置 | **公尺**（小數） | `2.14` |
| 畫面上給人看 | **公分**，只在顯示時換算，不存 | `214`、`98.7` |

- 換算一律用 [prototype/fast-route/lib/units.js](../../prototype/fast-route/lib/units.js)：`mmToM`、`mToMm`（四捨五入到整數毫米）、`formatCm`。不要自己乘除，避免同一個值被捨入兩次。
- 只在跨越邊界時換算：讀家具庫進程式、寫回家具庫、顯示。
- 擺位引擎內部用公分（`server/catalog-placement.js` 負責從毫米轉換），這是引擎自己的事，對外仍照上表。
- 角度：RoomState 的 `rotationY` 是房間座標下繞 Y 軸的弧度，0 代表朝房間的 +Z（規格 `FurniturePlacement`）。套組（`curated_set_item.rotation`）存 0、90、180、270 度。

## 2. 正面方向：正面朝 +z，寬度是正面寬

- 在家具庫、擺位引擎、所有正規化過的模型裡，每件家具**正面朝 +z**。
- **`w` 是正面寬**（左右），**`d` 是從正面到背面的深度**，`h` 是高。資產外框照 glTF 軸向存：`bbox_w_mm` = x、`bbox_h_mm` = y、`bbox_d_mm` = z。
- 例外只有一個地方：`layout.js` 畫的 8 種程式家具（床、沙發、書桌、流理台、吊櫃、冰箱、洗手台、馬桶）在畫面裡正面朝 +x。兩種座標之間只能用 [prototype/fast-route/lib/catalog-frame.js](../../prototype/fast-route/lib/catalog-frame.js) 轉換（`catalogueFootprint`、`placementFromLayout`），不要在別處自己轉。
- 新模組（例如風水判斷床頭朝向、合規判斷門前淨空）讀到的家具一律已經是「正面 +z」，用擺放的 `rotationY` 算出它在房間裡朝哪裡。

## 3. 擺放尺寸以型錄為準

- 家具放進房間時的尺寸，以家具庫款式（`variant`）的 `w_mm`、`d_mm`、`h_mm` 為準，不以模型檔量出來的大小、供應商標示的尺寸或畫面上的外框為準。
- 供應商標示的尺寸（`offer.stated_*_mm`）只用來顯示，和檢查跟型錄差多少。
- 只有部分品項能調大小，由品項的 `size_mode` 決定：
  - `fixed`：固定；
  - `variants`：選款式；
  - `range`：在 `resize_json` 的範圍和級距內調，例如地毯；
  - `room`：依房間計算，建立時凍結在擺放上，例如流理台。
- 擺放上的尺寸凍結以後，型錄怎麼改都不會變（見第 4 條），所以舊專案永遠畫得出來。

## 4. 只下架，不刪除

- 品項、款式、材質、資產都**不刪除**，只改 `status`：`active` → `hidden` → `discontinued`。
- **發布過的幾何不改**：款式的 `w_mm`、`d_mm`、`h_mm`、`asset_id`，品項的 `size_mode`、`resize_json`、`asset_id`，以及資產的正規化設定和檔案雜湊，都屬於幾何。要改就建一個新 id，舊的設 `discontinued`，並用 `replaced_by` 指到新的。
- 名稱、價格、狀態可以改，畫面顯示最新值。
- 這些規則由資料庫觸發器強制，任何寫入方式都擋：0001 管款式，0004（AD-072）管其他所有表、id、已核准的資產和別名。只有連結表（標籤、空間、風格、可選材質）可以刪一列，而且會記錄。
- 依據：`catalog/migrations/0001_catalog.sql`、`0004_catalog_rules.sql`；設計說明在團隊共用資料夾的 catalog-schema-assessment.md §4.1。

## 5. 修訂號 `r<N>`

- 家具庫每發布一個變更集，修訂號加 1。修訂號是整數，只增不減，寫成 `r1`、`r42`，格式 `^r[1-9][0-9]*$`。資料存在 `catalog_revision` 表。
- 用途：
  - 前端快取的鍵（`GET /api/catalog?rev=`、回應標頭 `X-Catalog-Revision`）；
  - 專案記下建立時的修訂號，用來判斷「價格已更新」。
- 修訂號只是記錄，不用來查舊值。幾何不會變（第 4 條），所以一律讀目前的家具庫就好。
- 寫入流程是：草稿 → 送審 → 核准 → 發布。送審和核准不能是同一個人。用法見 [catalog-admin.md](catalog-admin.md)。

## 6. id 規則

**id 一旦發布就不改**，也不重複使用。改名只改 `name`；要改幾何就建新 id（第 4 條）。

| 東西 | 格式 | 例子 |
|---|---|---|
| 編輯器型錄的家具 | `lib:<鍵>` | `lib:bigPlant` |
| 可加入的小物 | `addable:<鍵>` | `addable:lamp` |
| 依房間計算的版面家具 | `piece:<鍵>` | `piece:sofa` |
| 零件模型 | `model:<鍵>` | `model:glam`（0001 的註解寫 `part:`，實際資料是 `model:`，以資料為準） |
| 試用商品 | `mock-<類>-<兩位數>`，只限現有 24 件 | `mock-sofa-01`（已存進使用者的 RoomState，所以保留；新品項不要再用 `mock-`） |
| 款式 | 品項 id 加索引，索引從 0 開始，沒分款式的也有 `0` | `lib:bigPlant#0` |
| 材質 | `<表面>/<名稱>` | `ceiling/暖白平頂` |
| 風格、造型 | `style:<代碼>`、`look:<風格代碼>/<名稱>` | `style:JP`、`look:AD/炭黑黃銅` |
| 資產 | `asset:<鍵>`；公開素材用 `<來源>:<來源 id>` | `asset:addable-armchair`、`polyhaven:grey_plaster` |
| 分類 | 小寫英文鍵，和擺位規則用同一組 | `bed`、`dtable`、`nightA` |
| 套組 | `<名稱>` 加版本號 | `washitsu-compact` v1 |
| 擺放的那一件（房間裡） | `FurnitureInstanceId`：`^[A-Za-z0-9][A-Za-z0-9:_-]{0,79}$` | |
| 專案 | `p_` 加 22 個字元 | |

- 舊 id 不刪，用 `alias` 表對到新 id。對照有範圍（`scope`），例如 `materials.wall` 範圍的 `warm` 對到 `phase1/wall/warm`。新程式收到舊 id 時，先查 alias 再查本表。
- 所有參照家具庫的欄位（規格的 `CatalogRef`）長度 1–80。存不存在由伺服器查家具庫確認，規格只檢查格式。

## 7. 其他共用約定

- **空間名稱**用中文：客廳、臥室、餐廳、廚房、衛浴、書房（`item_room.space` 的檢查）。
- **資料來源要標**：尺寸、淨空等數字都帶來源，寫在 `*_source` 欄位：`measured` 量測、`stated` 型錄或供應商標示、`derived` 推算。沒有資料就存 NULL，不要猜一個值。擺位引擎把 NULL 當成「無法確認」，不會擋使用者。
- **價格**只放在報價（`offer`），不放在說明欄位（`specs_json` 只能放 material、care、warranty、origin、assemblyUrl）。
- **授權**：每個資產都有 `licence_id`。需要標示作者的（`attribution_required = 1`），畫面上要顯示來源。
