# 過渡期的 catalog.js 和 library.json（AD-073）

這兩個檔案從家具庫產生，不再存在 git 裡。等頁面改讀 `GET /api/catalog-document`（AD-075），就不再需要它們。

| 檔案 | 給誰用 |
|---|---|
| `docs/proposal/product-design/prototype/catalog.js` | 風格工作室頁面、`window.HB_CATALOG`、`reco.js`、`server/project-catalog.js`、fast-route 的單元測試 |
| `prototype/fast-route/assets/library/library.json` | `scripts/measure-assets.mjs`、單元測試 |
| `prototype/fast-route/lib/asset-records.generated.js` | 編輯器的模型、試用商品與圖集資料 |
| `docs/proposal/product-design/prototype/asset-records.generated.js` | 獨立風格工作室的模型資料 |

## 1. 怎麼產生

```sh
npm run catalog:generate                        # 從測試型錄（catalog/fixtures/catalog.sql）
npm run catalog:generate -- --db <家具庫>        # 從指定的家具庫，唯讀
CATALOG_GENERATE_DB=<家具庫> sh scripts/build-site.sh   # 建置網站時從指定的家具庫產生（例如預覽伺服器的副本）
```

- 程式在 [server/catalog-legacy.js](../../server/catalog-legacy.js)。
- 不帶 `--db` 時，會把測試型錄存成 `catalog/test-catalog.sqlite`（不進 git）。
  - 伺服器沒設 `CATALOG_DB_PATH` 時，讀取 API（`/api/catalog`、`/api/catalog-document`、`/api/catalog-asset`）就讀這一份，CI、Vercel 和本機預設都一樣。
  - 三支 API 是同一個函式 `api/catalog.js`。`vercel.json` 用 rewrite 保留公開路徑，dev-server 也照同一份 rewrite 處理。`test/server/deploy-limits.test.mjs` 會檢查 Vercel 函式不超過 12 個。
  - 檔案是整個換掉的，正在讀舊檔的請求不受影響。
- 來源一定要明講：殼層裡留著的 `CATALOG_DB_PATH` 不會改變測試和建置產生的內容。
- 檔案會寫進 repo 的原位置。如果 `dist/` 裡有建好的網站，也會一起更新。
- 下面這些都會先自動產生：
  - `scripts/build-site.sh`，所以 CI 和 Vercel 建置都會產生；
  - fast-route 的 `npm test`（pretest）和 `npm run dev`（predev）；
  - `npm run test:server`；
  - 管理 API 發布成功之後（[catalog-admin.md](catalog-admin.md) 第 5 節）。
- 直接用瀏覽器打開原型資料夾前，要先跑一次 `npm run catalog:generate`。

## 2. 資料從哪裡來

能編輯的內容都來自家具庫的欄位：

- 名稱、顏色、價格等級、材質圖、模型、風格、標籤；
- 模型的正規化設定；
- 風格的預設值、造型和造型的家具；
- 標籤群組、衝突組合、各部位報價、部位和擺放位置。

欄位放不下的，存在 `catalog_setting` 的兩列。它們由 [scripts/catalog/legacy-settings.mjs](../../scripts/catalog/legacy-settings.mjs) 從切換前的檔案算出來：

| key | 內容 | 誰維護 |
|---|---|---|
| `legacyCatalog` | 風格代碼的順序、每個部位選項的順序和標籤位置、地毯的 `round`、FURN／MODELS／LOOKS 的順序、每件家具風格的書寫順序、程式產生模型的 `slot` | 過渡期用，AD-075 之後移除 |
| `libraryAtlas` | 3D 烘焙的 `library.json` 原樣，加上 `atlasSha256` | 3D |

- 新增的列如果不在 `legacyCatalog` 的清單裡，排在最後：先依第一次發布的修訂號，再依 id。所以既有的索引不會移動，連續發布好幾次也一樣：造型、風格預設值、存檔的專案都靠這些索引。公開文件的造型也用同樣的順序。
- 下架或隱藏的列照樣輸出，因為舊專案用索引指到它們。
- 頁面上的函式照切換前的原文保留在 [catalog/legacy/catalog.template.js](../../catalog/legacy/catalog.template.js)，例如 `designX`、`lookX`、`axesOf`、`lookItems` 和各項檢查。
- `library.json` 產生時會比對 `library-thumbs.webp` 的雜湊和 `atlasSha256`，不同就拒絕產生。
  - 重新烘焙後，圖集和 `libraryAtlas` 要在同一個變更集一起更新。
  - 烘焙工具改成寫變更集的部分，留給 AD-074 或另一張卡。

## 3. 比對

`test/server/catalog-legacy.test.mjs` 拿從測試型錄產生的檔案，和 [catalog/legacy/baseline/](../../catalog/legacy/baseline/) 比對。那裡存的是切換前的原檔，固定不變，所以不會拿新產生的檔案和自己比。比對的範圍：

- `HB_CATALOG` 的每個鍵：值、清單和物件的順序、共用的參照、函式原文。
- 80 個造型在 `designX`、`lookX`、`lookItems`、`axesOf` 的結果。
- `HB_RECO`：`TAGS`、`IDX`、`GROUP`、每個造型的 `feat`，以及一段學習後的狀態。
- `library.json` 逐位元組相同。
- `edit-furniture-catalog.js` 和家具庫的尺寸：
  - `RESIZE.rug` 等於地毯的可調範圍；
  - `RESIZE.bed` 的每個寬度，轉到型錄座標後等於對應款式；
  - `PIECES` 在每個房間的名稱和款式尺寸。版面家具和地毯的款式只有佔地、沒有高度（高度由房間決定），比對的是款式的 `footprint_json`（AD-078）：餐桌第 1、2 款、書桌第 1 款（只有深）、地毯第 1 款；
  - `ADDABLE` 的名稱和尺寸。

只有頁面有、家具庫沒有的款式尺寸是 0 筆。多出一筆時，測試會失敗。

要刻意改型錄時，請在同一個提交裡一起更新三樣東西，並寫明原因：

- 測試型錄：`npm run catalog:export-fixture -- --db <副本>`；
- 基準檔；
- 測試裡的預期值。

## 4. 正本上線步驟（SRE，需使用者同意）

正本目前是 r1，還沒有這兩個設定。在正本上加入前，從正本產生會失敗，並說明缺哪一列。

1. 照團隊共用的 local-catalog-sqlite.md 第 8 節先備份。
2. 在副本上預演：

   ```sh
   node scripts/catalog/legacy-settings.mjs --db <副本> --apply --by <建立者> --reviewer <核准者>
   npm run catalog:generate -- --db <副本>
   ```

   產生的兩個檔案要和基準相同。
3. 在正本上執行同一個指令，加上 `CATALOG_ALLOW_MASTER=1`。
4. 跑 `catalog:check`，然後再備份一次，並更新副本。
5. 想讓測試型錄和正本的發布時間一致，可以從正本副本重新匯出測試型錄。

### 重新烘焙物件庫縮圖

先用要烘焙的家具庫副本執行 `npm run catalog:generate -- --db <副本>`，再執行 `node prototype/fast-route/tools/bake-library.mjs`。若有模型僅存在資產 API，在烘焙指令設定 `CATALOG_ASSET_ORIGIN` 指向同一版預覽服務。工具會印出新的暫存目錄，內含 WebP 圖集和更新 `libraryAtlas` 的 `changeset.json`。兩者一起送審，由 SRE 備份後依發布程序套用。

## AD-110: independent style-model names

`catalog/model-style-names.json` supplies display names for imported `part-model`
items and their default variants. Import rejects a model without an explicit name;
adding a finish must never rename its model by concatenating material names.
Existing finish IDs, their order, colors (`c`) and price tiers remain unchanged.

At runtime the catalogue's `item.name` is authoritative. Both `library.json` and
`CatalogDocument.editor.library.items` add that name to the existing baked model
metadata. Generated `models[model].name` provides the same fallback for the editor.
Atlas cells, measured bounds, model files and material identities do not change.
A cached library document without this optional field remains readable.

For the reviewed rename, run
`scripts/catalog/name-style-models.mjs --db <preview-copy>` to inspect the four
operations. Apply only after a separate naming reviewer approves them, using
`--apply --by <author> --reviewer <reviewer>`. The script rejects the master path
with the same message as before ("the master is never changed by this script"),
unless SRE sets `CATALOG_ALLOW_MASTER=1` (AD-117, as in `approve-trial-models.mjs`
and `legacy-settings.mjs`). With the switch, SRE first runs it without `--apply`
against the master to see the same four operations as on the preview, then:

```sh
CATALOG_ALLOW_MASTER=1 node scripts/catalog/name-style-models.mjs \
  --db ~/.local/share/interior-design/prod/catalog.sqlite \
  --apply --by <author> --reviewer <reviewer>
npm run catalog:check -- --db ~/.local/share/interior-design/prod/catalog.sqlite \
  --models-dir ~/.local/share/interior-design/prod/models
```

Use the preview's author and reviewer (`dev-backend`, `UX-researcher`) so the
master's r5 change set matches the preview's. The publish backs the master up first
into `backups/before-publish/` next to `prod/` (`catalog-<date>-publish-r<N>.sqlite`)
and publishes nothing when that backup fails. A second run prints "Names are
already current" and publishes nothing.
Publish through the change-set workflow, then export the fixture; do not edit SQL
by hand. AD-110 changes only `model:glam` and `model:globe` item/default-variant
names. Their material selections and quotes retain the original finish IDs.
