# 新模組怎麼接家具庫（AD-076）

給要讀家具資料的新模組，例如風水、合規、報價、擺位。先讀 [module-conventions.md](module-conventions.md)：單位、正面方向、尺寸以型錄為準、只下架不刪、修訂號、id 規則。表的欄位見 [catalog-tables.md](catalog-tables.md)。

## 1. 先決定在哪裡讀

| 模組跑在哪裡 | 現在怎麼讀 | 之後 |
|---|---|---|
| **伺服器**（`api/`、`server/`、`scripts/`） | 用 [server/catalog-db.js](../../server/catalog-db.js) 的 `openCatalog()` 開唯讀連線，直接查表 | 同左 |
| **瀏覽器**（`prototype/fast-route/`） | 讀 `window.HB_CATALOG`，由 `catalog.js` 載入；瀏覽器不讀 SQLite | 改用 `GET /api/catalog`，規格是 [editor-openapi-v2.yaml](editor-openapi-v2.yaml) 裡的 `x-status: planned`，AD-073 起陸續實作 |
| **查品項、款式、材質、舊 id**（兩邊都能用） | [prototype/fast-route/lib/catalog-resolver.js](../../prototype/fast-route/lib/catalog-resolver.js) 的 `createCatalogResolver(doc)`（AD-082）：輸入一份 `CatalogDocument`，提供 `resolveId(scope, id)`、`item({ itemId, variantIndex, finishOptionId, variantRef })`、`finish(scope, id)`。找不到一律回 `null`，不丟例外；下架的照常解析。尺寸是型錄座標的整數毫米 | 瀏覽器由 AD-075 載入文件後建立；伺服器用 `catalogDocument(db)` |
| **擺位檢查** | `server/catalog-placement.js` 的 `placementRecords(db, itemId, idx)`，取得擺位引擎要的品項和款式資料 | 同左 |

- 規格裡標 `planned` 的端點還不存在，標 `deferred` 的要等加上 PostgreSQL 才做。不要先寫程式去呼叫它們。
- 瀏覽器模組需要新欄位時，先在規格加欄位（`docs/engineering/editor-openapi-v2.yaml`），再請後端從家具庫輸出。

## 2. 伺服器端：怎麼開資料庫

```js
import { openCatalog } from '../server/catalog-db.js';

const db = openCatalog();           // 唯讀；路徑由 CATALOG_DB_PATH 決定
try {
  const beds = db.prepare(`SELECT i.id, v.idx, v.w_mm, v.d_mm, v.h_mm
    FROM item i JOIN variant v ON v.item_id = i.id
    WHERE i.category_id = 'bed' AND i.status = 'active' AND v.status = 'active'`).all();
} finally {
  db.close();
}
```

- **不要自己寫資料庫的路徑**。一律透過 `server/catalog-db.js`，它處理這些事：
  - `CATALOG_DB_PATH`：要讀的資料庫檔；
  - `CATALOG_MODELS_DIR`：模型資料夾；
  - `APP_ENV=production`：正式環境沒設路徑就拒絕啟動；
  - 非正式環境的程式指到正本資料夾 `prod/` 時拒絕啟動。

  有測試會掃描 `api/`、`server/`、`scripts/`、`catalog/`，發現有程式自己寫資料庫檔名就失敗。
- 伺服器啟動時呼叫 `assertCatalogConfig()`，設定錯了會直接停下，不會跑到一半才出錯。
- 本機開發不設 `CATALOG_DB_PATH` 時，會讀 repo 的示範資料庫 `catalog/asset-catalog.sqlite`（由 `node scripts/seed-demo-catalog.mjs` 產生）。它只有舊的試用表和視圖，所以要讀完整家具庫時，請用下一節的方法建一份副本。
- 讀出來的尺寸是毫米整數。進程式前用 `prototype/fast-route/lib/units.js` 的 `mmToM` 換成公尺。

## 3. 開發和測試用副本，不碰正本

- 正本在 `~/.local/share/interior-design/prod/`，只有 SRE 動它。開發、預覽、測試一律用副本。
- **測試**：用匯入程式建一份暫存的家具庫，和現有測試一樣（例如 `test/server/catalog-db.test.mjs`）：

  ```js
  import { importCatalog } from '../../scripts/catalog-import.mjs';
  await importCatalog({ db: join(tmpDir, 'catalog.sqlite'), now: '2026-12-02T00:00:00.000Z' });
  ```

  匯入不需要網路或正本，每次結果相同。
- **含最新變更檔的測試庫**：`npm run catalog:seed`（fixture＋之後的 migration＋還沒收進 fixture 的變更檔），測試裡用 `seedCatalog({ db })`（`scripts/catalog-fixture.mjs`）。
- **本機手動試**：`node scripts/catalog-import.mjs --db /tmp/<資料夾>/catalog.sqlite`，再設 `CATALOG_DB_PATH=/tmp/<資料夾>/catalog.sqlite` 啟動 `scripts/dev-server.mjs`。
- **預覽 5181** 讀 `preview/` 的副本，由 SRE 從備份更新，方向只有「正本 → 副本」。

## 4. 模組需要家具庫沒有的資料時

例如風水需要「床頭板高度」，合規需要「門片開啟半徑」。

1. **先查有沒有現成欄位**：`clearance_json`（前後左右要留的淨空）、`placement_category`、`specs_json`、`needs_json`、`data_json`。
2. **沒有就開卡**，寫清楚：要什麼欄位、單位（毫米整數）、資料從哪來（`measured`、`stated`、`derived`）、缺資料時模組怎麼處理。
3. **加新的 migration**，檔名 `catalog/migrations/NNNN_<名稱>.sql`，編號接下去，`PRAGMA user_version` 加 1。
   - 不改已經套用過的 migration；
   - 新欄位要允許 NULL，NULL 代表「沒有資料」；
   - 有變更就寫修訂紀錄，比照 0002 的觸發器；
   - 只能「加」，新舊結構都要能跑，見 [catalog-changes.md](catalog-changes.md) 第 2 節。
4. **資料寫進家具庫用資料變更檔**：在同一個或之後的 PR 加 `catalog/changes/NNNN-說明.json`，部署到 Fly 時自動發布，修訂號加 1，見 [catalog-changes.md](catalog-changes.md)。發布前會檢查尺寸公差、資產是否核准等規則，和[型錄管理 API](catalog-admin.md) 一樣。
5. **沒有資料時不擋使用者**：模組回報「無法確認」，不要自己假設一個數字。擺位引擎就是這樣處理 NULL 的。

## 5. 送審前檢查

- [ ] 沒有自己寫資料庫路徑，透過 `server/catalog-db.js` 讀；只讀，要寫就經過型錄管理 API。
- [ ] 尺寸存毫米整數，執行時用公尺，顯示用公分，換算用 `units.js`。
- [ ] 把家具當成正面 +z、`w` 是正面寬；用擺放的 `rotationY` 算出它在房間裡的朝向。
- [ ] 擺放尺寸取自 `variant`，不是模型外框或供應商標示的尺寸。
- [ ] 處理 `hidden`、`discontinued` 的品項：不出現在可選清單，但舊房間裡已經擺的要照常顯示。
- [ ] 用 id 參照家具，不用名稱；遇到舊 id 先查 `alias`。
- [ ] 測試用暫存副本，`npm run test:server` 和單元測試都過。
- [ ] 改到 API 的地方，先更新 `editor-openapi-v2.yaml`，用 redocly lint 確認 0 錯誤。
