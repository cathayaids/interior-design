# API 規格 v2：改了什麼（AD-046 → v2 草稿）

- **作者**：dev-backend
- **日期**：2026-12-02（v2.1：同日併入 dev-frontend 和 QA 的審查意見，見第 7 節）
- **檔案**：[editor-openapi-v2.yaml](editor-openapi-v2.yaml)（版本 2.2.0-draft），由 repo 的 `docs/engineering/editor-openapi.yaml`（v1）改出。
- **放在哪裡**（AD-076，2026-12-02）：規格檔和這份說明已放進 repo 的 `docs/engineering/`，以後改 repo 那一份。團隊共用資料夾裡的同名檔只是副本。v1 的 `editor-openapi.yaml` 留在 repo，標為舊版。
- 文中沒有連結的設計文件（catalog-schema-assessment.md、backend-design.md、storage-old-vs-new.md、AD-045 等）在團隊共用資料夾 `interior-design/`，不在 repo。
- **檢查**：`npx @redocly/cli@2 lint` 0 錯誤；3 個警告和 v1 相同，是既有的。
- **依據**：使用者 2026-12-02 的三個決定（PO 轉達）：
  - 現階段不用 PostgreSQL。
  - 家具庫的 SQLite 是正本，團隊直接改。
  - 尺寸用毫米整數，擺放尺寸以型錄為準，只有部分品項可以調整大小。
- 沒有寫程式、沒有開分支、沒有推送。

---

## 1. 問題 1：現有 API 有沒有「讀取家具庫」的端點？

- **有一個，但只是規劃，沒有實作**：v1 規格的 `GET /api/catalog`（x-status planned），`api/` 底下沒有對應的程式。它的設計是舊的：12 碼雜湊當版本、公分、靜態的 `/catalog/<version>.json`。
- **前端今天怎麼拿家具資料**：
  - 同步載入全域腳本 `style-studio/prototype/catalog.js`（`window.HB_CATALOG`，`prototype/wireframe/index.html` 第 54 行）。
  - 加上 `library.json`，以及 JS 模組 `edit-furniture-catalog.js`（PIECES、ADDABLE、RESIZE）。
  - 都不經過 API。
- **curate-space 讀哪一份 SQLite**：repo 的 `catalog/asset-catalog.sqlite`（`api/curate-space.js` 第 10 行）。
  - 那是 `seed-demo-catalog.mjs` 產生的，沒進 git，素材索引只有 16 筆。
  - 不是 `catalog/snapshots/` 裡 1,611 筆的那份。

## 2. 改了哪些端點

| 端點 | v1 | v2 |
| --- | --- | --- |
| `GET /api/catalog` | 規劃：版本、單一品項、列表混在同一支 | 規劃：只回目前的修訂號和數量（`CatalogInfo`），頁面拿它判斷快取能不能沿用 |
| `GET /api/catalog-document` | 原本是靜態檔 `/catalog/<version>.json` | **新增**：整份型錄（品項、款式、材質、風格、資產、alias），含已隱藏和已下架的，給頁面載入；取代 `catalog.js`（過渡期伺服器在發布時照樣寫出 `catalog.js`） |
| `GET /api/catalog-items` | — | **新增**：`id=` 取單一品項，不論狀態，可接舊 id，帶 `replacedBy`；或依房間、風格、分類、標籤、文字、最大尺寸（mm）、尺寸模式篩選並分頁；預設只回 active，`status=all` 包含其他 |
| `GET /api/catalog-finishes` | — | **新增**：材質和表面，用 id 或依套用位置（`appliesTo`）、風格篩選 |
| `GET /api/catalog-styles` | — | **新增**：風格加造型（looks） |
| `/catalog/{version}.json` | 規劃 | **刪除**：資料庫是正本，沒有固定的發布檔；由 `catalog-document` 取代 |
| 專案、房間、編輯、歷史、分享、HomeModel、AI 提案寫房間、`cron-purge`（12 處） | local 或 planned | **`x-status: deferred`：加入 PostgreSQL 時才啟用**，內容不變、不刪除 |
| `edit-room`、`edit-log`、`design-proposal`、`read-plan`、`ai-status` | existing | 不變 |

- 新增的伺服器位置：`https://{catalogHost}`，是同事的伺服器（AD-056），這個階段只提供型錄 API。
- 型錄 API 全部唯讀、公開、可以快取，不需要憑證。寫入走型錄管理 API（catalog-schema-assessment 4.2），只給團隊用，**不在這份公開規格裡**。

## 3. 格式

- **單位**：型錄的尺寸一律是**毫米整數**，欄位名稱以 `Mm` 結尾（`sizeMm`、`maxWMm`、`bboxMm`、`fit.maxWMm`）。
  - v1 的 `dimensionsM`（公尺）、`maxW`（公分）都已改掉。
  - 房間裡的位置（RoomState）仍是公尺，不變。
- **主要的 schema**：
  - `CatalogItem`：id、種類、名稱、分類、狀態、`replacedBy`、`sizeMode`、`resize`、`roomRule`、`fixed`、可放的房間、靠牆、風格、標籤、資產、價格、舊 id、`introducedIn`、款式。
  - `CatalogFurnitureVariant`：`index`、名稱、`sizeMm`、狀態、資產；`sizeMode: room` 的品項，`sizeMm` 可以是 null。
  - `CatalogFinish`、`CatalogStyle`（含 looks）、`CatalogAsset`。資產加了 `bboxMm`、`stretchable`、`fit`、授權欄位。
- **錯誤**：格式照舊（`{ error: { code, message } }`），新增兩個錯誤碼：
  - `revision_gone`（410，附 `currentRevision`）。
  - `catalog_unavailable`（503）。
- **v2 擺放**（`FurniturePlacement`）：多一個可選的 `sizeMm`，只有 `range` 和 `room` 的品項能帶；其他品項帶了會被忽略，並回報 `sizeAdjusted`。

## 4. 問題 3：版本機制

- **修訂號取代雜湊**：`r<N>`，每發布一個變更集加 1。回應帶 `X-Catalog-Revision`，ETag 也是它。
- **舊專案怎麼對得上當時的品項**：靠資料庫強制的兩條規則：
  - 列永遠不刪，只改狀態。
  - 已發布的幾何欄位不可變，要改就發新 id，舊的指向它（`replacedBy`）。
  - 所以**目前的型錄就能解析任何舊專案的擺放**，不必保留舊版本的檔案（catalog-schema-assessment 4.1）。
- **API 怎麼配合**：
  - 頁面帶它快取的修訂號呼叫 `catalog-document?rev=`。修訂號相同就回 304。
  - 帶的是舊修訂號：回 410 `revision_gone` 和最新的修訂號，頁面改抓最新版。因為只增不刪，新版一定解析得到舊擺放。
  - `catalog-items?id=` 不論狀態都回，讓已下架的照樣畫得出來。
- **現階段沒有伺服器專案資料**：IndexedDB 的專案記兩個修訂號：
  - `catalogRevisionCreated`：建立或轉成 v2 時的修訂號，用來判斷「價格已更新」。
  - `catalogRevisionSeen`：最後一次載入時的修訂號。
  - 離線時用快取的型錄文件，只可能缺新品項，不會有錯的尺寸。
  - 加入 PostgreSQL 後，同一個修訂號存進 `projects.catalog_version`（欄位的 pattern 已改成 `r<N>`），不必遷移。
  - 詳見 AD-061 計畫第 8.3 節。
- **價格和名稱**：顯示目前的值。「當時長什麼樣」只為稽核，由修訂紀錄回答，不開放 API。

## 5. 問題 4：哪些品項可以調大小、範圍怎麼表示

- **`sizeMode`** 放在每個 `CatalogItem` 上，有四種：

| `sizeMode` | 意思 | 今天的品項 | API 裡怎麼表示 |
| --- | --- | --- | --- |
| `fixed` | 用款式尺寸 | 多數品項，例如物件庫、ADDABLE、試用商品 | 款式的 `sizeMm` |
| `variants` | 只能換款 | 床：105／150／180／190 公分寬，長固定 2000 mm | 多個款式，各自有 `sizeMm` |
| `range` | 屋主可以在範圍內調 | **只有地毯**：寬、深各 1200–3500 mm，每格 100 | `resize: { w: { minMm, maxMm, stepMm }, d: …, h: null }` |
| `room` | 由 layout 規則依房間算出來，屋主不能調 | 系統配置的沙發（1500–2300 mm）、地毯預設大小、書桌、中島、淋浴間、流理台、吊櫃 | `roomRule: { rule, minMm }`；尺寸在擺放時凍結在 placement 的 `sizeMm` |

- 盤點和 3D 一致：前端所有調整大小的入口都經過 `RESIZE`，沒有別的入口。各系統家具的範圍見 AD-061 計畫 6.1。
- `range` 只能用在程式產生的資產，或標了 `stretchable` 的資產上（3D 的限制，型錄送審時檢查）。
- 核對規則（以型錄為準、不符就修正並回 `sizeAdjusted`）見 AD-045 8.2。現階段沒有伺服器專案資料，這個核對由共用函式在瀏覽器執行（AD-061 B-061-6a）。

## 6. 沒做、待確認

- **型錄管理 API（寫入端）的規格**：只給團隊用，另外寫。形狀見 catalog-schema-assessment 4.2、4.3。
- **v1 schema 的處理**：`CatalogEntry`、`CatalogRelease` 已經拿掉，改用上面新的 schema。repo 的 `editor-openapi.yaml` 要不要換成這一版，等 dev-frontend 和 QA 審完、PO 決定。
- **`catalog-items` 的分頁大小、篩選怎麼組合**：沿用 v1 的 `Cursor`、`Limit`。實際查詢效能沒有實測（品項只有一百多件）。

---

## 7. v2.1 修訂：dev-frontend 和 QA 的審查（2026-12-02）

lint 仍是 0 錯誤、3 個既有警告。

### 必改

| 來源 | 意見 | 怎麼改 |
| --- | --- | --- |
| dev-frontend 1 | `CatalogDocument` 缺前端今天從 `window.HB_CATALOG` 讀的資料 | **團隊會改的內容放進文件**：`tagGroups`（TAG_GROUPS）、`clashes`（CLASH）、`priceTiers`（COST，改成新台幣整數）、`parts`（PARTS／PART 的名稱）、`slots`（SLOT_N）；風格的預設家具（STYLES.furn）放在 `CatalogStyle.defaults.furniture`；造型的家具覆蓋（`lk.furn`，80 組裡有 60 組）和光線（`light`）放在 `looks[]`。<br>**前端常數，不放**：計算函式 designX、lookX、axesOf、lookItems；它們的參數 AX_SCALE、AX_CURVE、AX_NATURE、LOOK_LIGHT；縮圖鏡頭 LOOK_CAMS；兩碼風格縮寫（JP、NO…）。分類依據：資料會隨型錄審查流程改動，常數只跟畫面和計算有關。**請 dev-frontend 確認這個分法** |
| dev-frontend 2 | 沒寫 CORS | 五支型錄 GET 都回 `Access-Control-Allow-Origin: *`（公開資料、不帶憑證），並公開 `ETag`、`X-Catalog-Revision`、`X-Api-Version`。預檢 `OPTIONS` 回 204，允許 `GET` 和 `If-None-Match`。GLB 和貼圖檔也從同一台主機提供，帶同樣的標頭 |
| QA 1 | 410 `revision_gone` 沒有規則強制附 `currentRevision` | **不需要了**：採用 dev-frontend 的建議 (b)，舊修訂號改成直接回 200 加最新版，410 和 `revision_gone` 已經拿掉 |
| QA 2 | `catalog-items` 同時帶 `id=` 和篩選條件時沒定義 | 明定回 **400 `invalid_request`**，讓呼叫端不用猜篩選有沒有生效 |

### 可選建議：採用與否

| 來源 | 建議 | 結論 |
| --- | --- | --- |
| PO (a) | 修訂號記在 RoomState v2 的每個房間 | **採用**：`RoomStateV2.catalogRevision`（必填），房間單獨匯出、匯入、同步時帶得到；專案層的兩個修訂號保留。AD-061 8.3 已同步 |
| PO (b) | `catalog-document` 帶舊修訂號時回 200 加最新版 | **採用**：前端本來就先打 `GET /api/catalog` 比對，410 只會多一趟。`rev` 只當快取鍵，實際版本看回應裡的 `revision` 和 `X-Catalog-Revision` |
| QA | `ResizeAxis` 加 `multipleOf` | **不採用**：步距是每個品項自己的 `stepMm`，JSON schema 的 `multipleOf` 引用不到別的欄位；改在說明裡寫明「合法值 = minMm + k × stepMm」，由共用的尺寸檢查函式驗證 |
| QA | `X-Catalog-Version` 和 `X-Catalog-Revision` 是不是故意分開 | **是**：前者是「專案建立時」的修訂號（延後啟用的專案端點），後者是「這次回應所用」的型錄修訂號；格式都是 `r<N>`，規格已寫明 |
| QA | `rev` 比目前還新時怎麼辦 | **當作最新**：和 (b) 一致，一律回最新版 |
| QA | `CatalogItem` 是不是故意不設 `additionalProperties: false` | **是**：讀取方容忍未知欄位，型錄加欄位不用升 API 版本（契約的版本規則）；規格已寫明 |

### 沒有寫進規格的

- ~~mock-* 的授權來源、`available = 0` 的意思、`muji` 對到哪個風格：使用者還沒決定~~ → **使用者 2026-12-02 已決定，已寫進規格**：
  - mock-* 是自製示意模型：`CatalogAsset.licence` 記 `self-made-illustrative`，素材來源頁標「示意用、自製」。
  - `available = 0` 就是下架：對應 `status: discontinued`。
  - `muji` 對到「無印日式」：alias `style` 範圍 `muji → style:JP`。

**dev-frontend 確認 v2.1（2026-12-02）**：同意 HB_CATALOG 的分法、CORS 做法、每個房間的 `catalogRevision`，以及舊修訂號改回 200。兩個小地方，不擋：

1. `LOOK_CAMS` 是依造型在 `LOOKS` 裡的**順序**挑相機（`LOOK_CAMS[i % 3]`，catalog.js 第 430–432 行）。資料庫一新增或重排造型，既有造型的相機角度就會換。建議 `looks[]` 依穩定的鍵排序（例如 `introducedIn`，再依 id），或在造型上直接存 `camera: 0|1|2`。
2. `AX_CURVE`、`AX_NATURE` 是用標籤文字當鍵（第 440–441 行）。資料庫新增的標籤不會算進風格軸，`AX_SCALE` 也會隨造型增加而變，推薦分數會跟著微調。這是可以接受的行為，但新增標籤時要記得同步更新這兩個常數。可以在型錄送審時加一條檢查：tagGroups 裡出現、兩個常數裡卻沒有的標籤，就提出警告。

---

## 8. v2.2 修訂（2026-12-02）

lint 仍是 0 錯誤、3 個既有警告。

| 來源 | 意見 | 怎麼改 |
| --- | --- | --- |
| QA 複審（必改；和 dev-frontend 的可選 1 是同一件事） | 型錄端點的錯誤回應（400、404、429、503）指到共用的 `Error`、`RateLimited`，沒有 CORS 標頭；跨來源時瀏覽器讓 fetch 直接失敗，頁面讀不到錯誤碼 | 另外新增 **`CatalogError`、`CatalogRateLimited`** 兩個回應元件，帶 `Access-Control-Allow-Origin: *` 和 `Access-Control-Expose-Headers`（限流的版本公開 `Retry-After`）。五支型錄端點的 13 個錯誤回應改用它們；專案等其他端點照舊用共用元件 |
| dev-frontend 可選 2 | `LOOK_CAMS` 依造型在 `LOOKS` 裡的順序挑相機（`i % 3`），資料庫新增或重排造型，既有造型的縮圖角度就會變 | 每個造型存 **`camera`（0–2，必填）**，第一次匯入時照今天的 `LOOKS` 索引 % 3 填，所以縮圖不變；`looks[]` 也明定依 `introducedIn`、再依 id 排序。相機的位置參數仍是前端常數 `LOOK_CAMS` |
| dev-frontend 審 AD-073（必改） | 文件丟了貼圖；`models/<file>` 依文件網址解析成 `/api/models/<file>`，平面路由下 404 | 新增 **`GET /api/catalog-asset`**（`?model=`、`?texture=&map=`），`CatalogAsset.file` 改成根路徑 `/api/catalog-asset?model=<檔名>`（文件網址有沒有尾斜線都解析到同一處；Vercel 的 `trailingSlash` 部署直接給 `/api/catalog-asset/?…`，不經轉址）。三支型錄 GET 由同一個函式 `api/catalog.js` 提供，靠 rewrite 保留公開路徑，Vercel 函式數維持在 12 以內；材質回 `textureAssetId`（`polyhaven:<id>`）和 `appearance`（顏色、三張貼圖網址），`CatalogMaterialAppearance` 加 **`textureRepeat`**（舊 `rep`） |
| 使用者決定（PO 正式通知） | mock-* 授權、`available = 0`、`muji` | `CatalogAsset.licence` 加 `self-made-illustrative`；`available = 0` 就是 `discontinued`；alias `style` 範圍 `muji → style:JP`（第 7 節最後一點）。catalog-schema-assessment 1.2、2.3、3.4、6 也同步了 |
| AD-078（PO 決定方案 A） | 餐桌第 1、2 款、書桌第 1 款、地毯第 1 款的尺寸只在前端 `edit-furniture-catalog.js` 裡：家具庫的款式尺寸要寬、深、高一起有，但它們的高由房間決定 | `CatalogFurnitureVariant` 加選填的 **`footprintMm: { w?, d? }`**（型錄座標，整數毫米，不含高度）。只出現在 `sizeMm` 是 null 的款式，也就是 `sizeMode` 為 `room` 或 `range` 的品項；少給的一邊照房間算（書桌只給深）。`range` 的品項落在可調範圍內。補了就不再改。`sizeMm: null` 的說明也補上 `range`（地毯）。資料庫是 migration 0005 的 `variant.footprint_json` |
| AD-082（型錄解析器） | 解析器要檢查屋主選的材質是不是這個品項可以選的，但文件沒有品項和材質的對應（`item_finish`） | `CatalogItem` 加選填的 **`finishIds`**：這個品項可選的材質 id，依 id 排序（是集合，不是顯示順序；依寫入順序的話，測試型錄和正本會不同）；沒有材質可選的品項不帶這個欄位 |
| AD-081（RoomState v2 格式，D1–D15 已決定） | v2 的擺放格式還是草稿：沒有自備家具、拿掉的預設家具、companion、價格快照、`origin`／`layoutRev`，`sizeMm` 一定要有高度 | `RoomStateV2` 定案：必填 `layoutRev`，加 `nextInstance`、`removedDefaults`（D5）、`style`。`FurniturePlacement` 加 `custom: { kind: own, sizeMm, label?, color? }`（D1，和 `selection` 二選一）、`attachedTo`（D4）、`quote`（D7）、必填 `origin`；`rotationY` 規定在 [0, 2π)；`sizeMm` 改用 **`PlacementSizeMm`**（高度選填），只有 `range`、`room` 品項能帶，其他品項帶了就拒絕（原本寫「忽略並回報」）。`selection.variantRef`（`user:`）預留但第一版拒絕（D6）。`finishOptionId` 可以是 `color/#rrggbb`（D1）。新增 **`SizeAdjusted`**，`EditResult.sizeAdjusted` 用 `instanceId` 當鍵。正規化程式是 `prototype/fast-route/lib/room-state-v2.js` 的 `normalizeRoomStateV2` |
| AD-083（v1→v2 轉換，B-061-4） | 舊房間要能換成 v2，而且畫出來和 v1 一樣；換不過去的東西不能悄悄消失 | 新增 `prototype/fast-route/lib/room-convert.js` 的 `convertV1ToV2(room, stateV1, catalog)`，回傳 `{ state, losses, keyMap, sketches }`。每件家具用今天的 `roomLayout()` 算位置、轉向、尺寸；`range`、`room` 品項帶 `sizeMm`（D15 d）；床依房間選的寬度對應到同尺寸的款式；companion 填 `attachedTo`；拿掉的預設家具（含跟著床一起拿掉的床頭櫃）進 `removedDefaults`；`curatedItems` 的價格進 `quote`；自備家具改成 `custom`，手繪圖依 `keyMap`（`own:<id>` → `instanceId`）換鍵；`layoutRev` 是 `layout-v1`。`losses` 的種類：`unresolved`、`finish_unresolved`、`size_changed`（型錄尺寸為準）、`size_snapped`（超出地毯範圍，或屋主調過、不在 100 mm 級距上的地毯，往小取；系統算的預設地毯保留原尺寸，PO 2026-12-03 選 A，`normalizeRoomStateV2` 只對 `origin: user` 檢查級距）、`variant_changed`、`label_shortened`、`not_drawn`（這種房間有、但這間太小沒畫的家具 `room_size`；房型外殼放不下 `shell`）。`size_changed` 也比高度（精選商品的 `dimensionsMm.height`）。驗收：v2 狀態單獨畫出來的 sceneSpec 和 v1 逐件相同，只有尺寸損失點名的家具例外（`test/server/helpers/draw-v2.mjs`，F-061-1 的 `layoutFromPlacements` 完成前的測試替身）、`edit_dropped`（對不到任何家具的修改）。v2 的房間原樣回傳 |
