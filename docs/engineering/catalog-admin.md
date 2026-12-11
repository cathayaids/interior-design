# 型錄管理 API：變更集、審查、修訂號（AD-072）

家具庫是正本，團隊直接改它，但一律經過這支 API：先建變更集，送審、由另一個人核准後發布，修訂號加 1。這支 API 只給團隊用，不在公開規格 [editor-openapi-v2.yaml](editor-openapi-v2.yaml) 裡；屋主和分享連結都不能寫家具庫。

- 程式：
  - [api/catalog-admin.js](../../api/catalog-admin.js)：HTTP 和金鑰；
  - [server/catalog-admin.js](../../server/catalog-admin.js)：流程和檢查；
  - [catalog/migrations/0004_catalog_rules.sql](../../catalog/migrations/0004_catalog_rules.sql)：資料庫規則。
- 相關文件：表的欄位見 [catalog-tables.md](catalog-tables.md)，共用規則見 [module-conventions.md](module-conventions.md)。
- **AD-121 起，工程團隊改資料用 PR 裡的資料變更檔**（[catalog-changes.md](catalog-changes.md)），部署時在 Fly 的機器上用同一套流程發布，不經過這支 API，也不用管理金鑰。每個變更檔的作者記成 `catalog:changes`，核准和發布記成 `gh:<按核准的人>`。Fly 上的這支 API 平常關閉，只在演練時打開。

## 1. 開啟和金鑰

- 每個人一把金鑰。伺服器只存金鑰的 SHA-256：

  ```sh
  # 產生一把金鑰和它的雜湊：金鑰交給本人，雜湊放進伺服器設定
  node -e "const c=require('crypto');const k=c.randomBytes(32).toString('base64url');console.log(k, c.createHash('sha256').update(k).digest('hex'))"
  CATALOG_ADMIN_KEYS='{"3D":"<雜湊>","PO":"<雜湊>"}'
  ```

- 呼叫時帶 `Authorization: Bearer <金鑰>`。金鑰決定「誰」，所以「核准的人不是作者」是兩個真的人。
- 回應狀態：
  - 沒帶金鑰或金鑰不對：**401**；
  - 伺服器沒設 `CATALOG_ADMIN_KEYS`：**503** `admin-disabled`，API 是關的。預覽（5181）和公開網站都不設，所以預覽不可能改到資料；
  - 寫的是 `server/catalog-db.js` 選定的那個資料庫。不是正式環境時，它不會是正本（`prod/`），見 [catalog-for-modules.md](catalog-for-modules.md) 第 2 節；
  - 資料庫的 schema 不是最新：**503** `schema-not-current`，先跑 `npm run catalog:migrate`。

## 2. 流程

```
create → draft ──submit──▶ in_review ──approve──▶ approved ──publish──▶ published（r<N+1>）
           ▲                    │                     │
           └──── update ◀── rejected ◀──reject────────┘
```

| action | 誰 | 欄位 | 做什麼 |
|---|---|---|---|
| `create` | 任何人 | `title`、`ops` | 建草稿 |
| `update` | 作者 | `id`、`ops`、`title`（可省略） | 換掉草稿的操作；被退回的變更集改完回到草稿 |
| `check` | 任何人 | `id` | 跑一次所有檢查，什麼都不寫，回傳 `problems` |
| `submit` | 作者 | `id` | 檢查全過才進入審查，內容從此凍結 |
| `approve` | 作者以外的人 | `id`、`note`（可省略） | 核准 |
| `reject` | 作者以外的人 | `id`、`note`（必填） | 退回，附理由 |
| `publish` | 任何人 | `id` | 再檢查一次；在一個交易裡套用全部操作，修訂號加 1 |
| `get`、`list` | 任何人 | `id`；`state`、`limit` | 查變更集 |
| `changes` | 任何人 | `revision`（`r2`） | 這次修訂的每一筆修改，含修改前後的值 |

請求一律是 `POST /api/catalog-admin`，內容是 `{ "action": "…", …欄位 }`。成功回 `{ "result": … }`。失敗回 `{ "error": { "code", "message" }, "problems": [...] }`：

| 狀態 | code | 意思 |
|---|---|---|
| 400 | `invalid-input`、`invalid-ops` | 欄位或操作的格式不對 |
| 403 | `not-author` | 只有作者能改草稿和送審 |
| 404 | `not-found` | 沒有這個變更集或修訂 |
| 409 | `wrong-state`、`same-reviewer` | 狀態不對，或作者想審自己的變更集 |
| 422 | `checks-failed` | 檢查沒過，`problems` 列出全部問題 |
| 503 | `busy` | 另一個發布等了 5 秒還沒完成，稍後再試 |

## 3. 操作的格式

變更集存的是「操作」，不是資料列。所以草稿不會出現在家具庫裡，屋主和讀取 API 都看不到。

```json
[
  { "op": "insert", "table": "item", "key": { "id": "lib:oakStool" },
    "values": { "kind": "furniture", "name": "橡木凳", "category_id": "table", "wall": "none", "wall_source": "stated",
                "rooms_source": "stated", "size_mode": "fixed", "asset_id": "asset:oakStool",
                "price_json": { "twd": 3200 }, "data_json": { "source": "3D" } } },
  { "op": "insert", "table": "variant", "key": { "item_id": "lib:oakStool", "idx": 0 },
    "values": { "name": "原木", "w_mm": 420, "d_mm": 420, "h_mm": 450, "size_source": "measured" } },
  { "op": "insert", "table": "item_room", "key": { "item_id": "lib:oakStool", "space": "客廳" } },
  { "op": "update", "table": "item", "key": { "id": "lib:coffee" }, "values": { "status": "discontinued", "replaced_by": "lib:coffeeLong" } },
  { "op": "delete", "table": "item_tag", "key": { "item_id": "lib:coffee", "tag": "舊標籤" } }
]
```

- `key` 要剛好是那張表的主鍵；`values` 是其他欄位。`update` 只改給的欄位。
- 名稱以 `_json` 結尾的欄位直接給 JSON 值，例如物件或陣列。
- 新增品項的 `introduced_in` 由發布自動填成新的修訂號。
- `delete` 只能用在連結表：`item_room`、`item_style`、`item_tag`、`item_finish`、`asset_tag`、`asset_surface`、`finish_surface`。其他表改 `status`，報價改 `in_stock = 0`。
- 一個變更集最多 2000 個操作，請求內容最多 256 KB。

## 4. 擋下什麼

**資料庫本身擋下的**：0001、0004 的觸發器，任何寫入方式都擋，包括直接用 sqlite3 改。
- 刪除家具庫的資料列（連結表除外）。
- 改 id，也就是任何表的主鍵。
- 改已發布的幾何：
  - 款式的 `w_mm`、`d_mm`、`h_mm`、`asset_id`；
  - 品項的 `size_mode`、`resize_json`、`asset_id`；
  - 已核准資產的檔案、雜湊、正規化設定、外框。
- 改別名（`alias`）。
- 改或刪修訂紀錄（`catalog_change`）、修訂（`catalog_revision`）、已發布的變更集。
- 同一次發布裡剛新增的列，還可以在同一次發布裡補資料。

**送審和發布時檢查的**：
- 外鍵都對得到；別名指到存在的列。
- 每個品項都有款式 0，款式索引只能往後加。
- 款式尺寸和模型量到的外框，各邊相差不超過 **±30 mm**；必須靠牆或掛牆的（`wall` 是 `require`、`mounted`）是 **±10 mm**。只比 `fixed`、`variants` 的品項，可拉伸或程式產生的模型不比。
- 供應商標示的尺寸（`offer.stated_*`）和款式也用同樣的公差。超過就要另建款式。
- `size_mode = range` 的品項，模型必須是程式產生的，或標了可拉伸。
- **上架中**（`active`）的品項和款式，只能用 `approved` 的資產。隱藏或下架的不受限。

發布時會針對當下的家具庫再檢查一次。所以兩個都核准、但彼此衝突的變更集（例如新增同一個 id），後發布的那個會失敗，並維持 `approved`。

## 5. 修訂號和修訂紀錄

- 每次發布，`catalog_revision` 多一列，`r<N>` 加 1。這一次的每一筆新增、修改、刪除，都以 `revision = N` 記在 `catalog_change`，包含修改前後的整列資料。
- 不是透過發布寫入的修改，例如 migration 或手動修正，也會記錄，但 `revision` 是空的。`npm run catalog:check` 會列出有幾筆（只列資訊，不算失敗）。
- 發布後才發現錯誤：建一個新的變更集改回來。不提供「刪掉某次發布」，因為專案可能已經用了那次的新品項。
- **發布到正本前一定先備份**（使用者 2026-12-02 決定）：
  - 在 `backups/before-publish/` 存一份完整副本，檔名是 `catalog-<日期>-<時間>-publish-r<N>.sqlite`，用 `VACUUM INTO` 做，並跑 `integrity_check`。
  - 每次備份都有自己的檔案：同一分鐘有兩個發布時，第二份檔名加 `-2`。檔案用硬連結落地，不會覆蓋別人的備份。
  - 備份失敗就不發布，回 503 `backup-failed`，變更集維持 `approved`。發布被檢查擋下，或備份後被另一個發布搶先（回 503 `busy`）時，只刪自己的那份備份，因為沒有改到東西。
  - 放在子資料夾，是為了不讓 `catalog-backup.sh --refresh-preview` 誤把它當成最新狀態。這些備份不會被自動清掉。
  - 副本預設不備份；設 `CATALOG_BACKUP_DIR` 可以指定資料夾，副本也會備份。
  - 模型檔不另外複製，因為它們只新增、不覆寫。
- 發布成功後，伺服器會從同一個家具庫重新產生過渡期的 `catalog.js` 和 `library.json`（AD-073，見 [catalog-legacy-files.md](catalog-legacy-files.md)）。
  - 產生失敗只會寫進日誌，不會撤回發布。
  - 補產生的指令：`npm run catalog:generate -- --db <家具庫>`。

## 6. 同時寫入

- 一次只有一個寫入者：WAL 模式、`BEGIN IMMEDIATE`、`busy_timeout` 5 秒。兩個發布同時進來時，後到的會等前一個完成，各自拿到自己的修訂號。
- 讀取不會被寫入擋住。測試涵蓋這件事：兩個程序同時發布，同時有一個讀取程序一直讀（`test/server/catalog-admin.test.mjs`）。
- `node:sqlite` 仍是實驗功能。升級 Node 前要先跑 `npm run test:server`，備案是 `better-sqlite3`。

## 7. 還沒做的

- 管理後台介面：目前要直接呼叫 API。
- 命令列版本：批次匯入仍用 `scripts/catalog-import.mjs`，它只建新資料庫，寫成 r1。發布既有家具庫的資料改用資料變更檔（`npm run catalog:changes`，AD-121）。
- 每次發布後自動備份（SRE 的 `catalog-backup.sh`）。
