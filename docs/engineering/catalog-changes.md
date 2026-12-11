# 改家具庫：migration 和資料變更檔（AD-121）

給工程師的一頁說明。家具庫的結構用 migration 改，資料用「資料變更檔」改，兩者都走 PR。合併後部署到 Fly 時自動套用，每個變更檔是一個修訂號。

```
PR：migration 和／或 catalog/changes/NNNN-說明.json
  → CI 在測試庫上試跑（fixture → 之後的 migration → 變更檔），summary 列出修改前後
  → 合併進 main（或直接推送到 main；整合分支 feat/3d-asset-manager 不會部署，AD-127）
  → 部署：前期開發不設核准人（AD-128，使用者 12-11 決定；對外開放前重新評估，AD-026），合併後自動套用，
    紀錄寫「未設核准，由 gh:<合併的人> 觸發」。以後 fly-catalog 重新設核准人，就改成等一位有寫入權限的人按核准
  → Fly：備份 → migrate → 在副本上預演並比對 → 逐檔發布，每檔 r+1
```

- 程式：
  - [scripts/catalog/changes.mjs](../../scripts/catalog/changes.mjs)：指令；
  - [scripts/catalog/change-files.mjs](../../scripts/catalog/change-files.mjs)：讀檔、哪些已發布、發布一個檔；
  - [scripts/catalog-fixture.mjs](../../scripts/catalog-fixture.mjs)：seed 和整理 fixture。
- 部署 job 和檔名規則由 SRE 負責（AD-119）：[fly-test-deploy.yml](../../.github/workflows/fly-test-deploy.yml)、`scripts/check-migrations.mjs`。

## 1. 改資料：寫一個變更檔

1. 在 `catalog/changes/` 新增 `NNNN-說明.json`，例如 `0003-sofa-prices-dec.json`。
   - 編號比目前最大的大，可以跳號；說明只用英文小寫、數字、減號。中文說明寫在 PR 裡。
   - 內容是操作的陣列，格式和[型錄管理 API](catalog-admin.md) 第 3 節一樣，最多 2000 個操作、256 KB：

   ```json
   [
     { "op": "update", "table": "offer",
       "key": { "item_id": "mock-chair-01", "variant_idx": 0, "supplier_id": "mock", "sku": "mock-chair-01" },
       "values": { "price_twd": 5200, "updated_utc": "2026-12-10T00:00:00.000Z" } },
     { "op": "insert", "table": "item_tag", "key": { "item_id": "lib:bigPlant", "tag": "綠意" } }
   ]
   ```

2. 本機試跑：`npm run catalog:changes -- check`。印出的內容和 PR 的 summary 一樣，有錯就照訊息改。
3. 開 PR。合併前的檢查和資料庫規則一樣：不能刪主表的列、不能改 id、已發布的幾何不能改、上架的品項只能用已核准的模型、尺寸公差照舊。
4. 變更檔改到測試在看的資料時，`npm run test:server` 會失敗，請在同一個 PR 一起改測試。

**合併以後，檔案就不能再改**，也不能刪或改名。要修正已發布的資料，開一個新檔。
例外：檔案合併了但在 Fly 上套用失敗、還沒發布，可以開 PR 修改它，並加上 label `catalog-change-fix`。已發布的檔就算有這個 label，部署也會停下來不發布。

## 2. 改結構：寫一個 migration

檔名 `catalog/migrations/NNNN_名稱.sql`，編號接下去，檔案裡設 `PRAGMA user_version = NNNN`。已套用過的 migration 不能改。
加欄位到有修訂紀錄的表時，要重建那張表的紀錄觸發器（見 [scripts/catalog/log-triggers.mjs](../../scripts/catalog/log-triggers.mjs) 開頭的說明）。這支腳本只產生 `CREATE TRIGGER`，前面的 `DROP TRIGGER` 要自己寫進 migration；漏了的話 `catalog-admin` 測試會失敗。

**新舊結構都要能跑。** 部署時新程式先上線，migrate 在後面才跑（設了核准人時還要等核准），中間新程式會對著舊結構。所以：
- migration 只能「加」：加表、加欄位（允許 NULL 或有預設值）、加索引；
- 讀新欄位的程式，在欄位還不存在時要退回舊的行為，不能回 500；
- 改名、刪欄位、改型別要分兩次部署：先加新的並搬資料，下一次再拿掉舊的。

同一個 PR 可以同時有 migration 和變更檔，例如加一個欄位再填值。順序一律先 migrate，再套用變更檔。

## 3. 本機指令

```sh
npm run catalog:seed                                  # fixture＋之後的 migration＋還沒收進 fixture 的變更檔 → .data/catalog/catalog.sqlite
npm run catalog:changes -- lint                       # 只檢查 catalog/changes/ 的檔名和格式，不用資料庫
npm run catalog:changes -- check                      # 和 PR 的 CI 一樣：在新的測試庫上套用，印出修改前後
npm run catalog:changes -- status --db <副本>         # 這個家具庫已發布哪些檔、還有哪些沒發布
npm run catalog:fixture-refresh                       # 整理 fixture（只在專門的 PR 用，見第 5 節）
```

`apply`（真的發布）是部署 job 在 Fly 上用的。對本機的副本也能跑；遇到正本（`prod/`）一律拒絕，除非加 `--allow-master`，那只給部署用。在本機跑 `apply` 會改寫 repo 根目錄下被 gitignore 的過渡期檔案（`catalog.js`、`library.json`、asset records）；不想動它們就加 `--no-legacy`。

## 4. 部署時發生什麼

SRE 的 job 依序：部署新映像 → 盤點 Fly → 備份 → `catalog:migrate` → 下面這個指令。

```sh
env CATALOG_APPROVER=<GitHub 帳號> CATALOG_APPROVAL=<approved 或 none> CATALOG_RUN_URL=<這次執行的網址> \
    CATALOG_CHANGES_PRS_FILE=<PR 對照表> CATALOG_COMMIT=<部署的 commit> \
    node --no-warnings scripts/catalog/changes.mjs apply --db /data/catalog.sqlite --allow-master
```

1. 找出還沒發布的檔：看變更集標題，例如 `0003-sofa-prices-dec.json sha256:0123456789ab #41 @abc1234 AD-121`（沒有 PR 的直接推送寫 `#direct`）。已發布的檔如果內容變了，整個停下來。
2. **預演和漂移檢查**：在 Fly 家具庫的暫存副本上套用這些檔，結果要等於「fixture＋所有變更檔」建出來的測試庫（不比 `introduced_in`，它是修訂號）。不一樣就停下，正本完全不寫，summary 列出差在哪幾列、哪幾欄。
3. 逐檔發布，每次發布前先備份。某個檔失敗就停在那裡，前面的已經發布；修好後重新部署會從那個檔接著跑，沿用上次留下的變更集。
4. 重新產生過渡期的 `catalog.js`、`library.json`。
5. summary（Markdown）印在 `CATALOG_SUMMARY_BEGIN` 和 `CATALOG_SUMMARY_END` 兩行之間。結束碼 0 是成功或沒事要做，1 是失敗，2 是參數不對。

每個變更集的作者記成 `catalog:changes`，核准和發布記成 `gh:<帳號>`，備註寫 PR 號碼、PR 作者（或直接推送和 commit）和執行網址。帳號是誰：

- 前期（現在，fly-catalog 沒設 Required reviewers）：`CATALOG_APPROVAL=none`，帳號是觸發這次 main 推送或合併的人，備註寫「未設核准，由 gh:<帳號> 觸發」。
- 設了核准人時：`CATALOG_APPROVAL=approved`（預設），帳號是按核准的人，備註寫 `deploy approved by gh:<帳號>`。寫變更檔的人也可以自己核准部署。

帳號不是一般 GitHub 帳號格式（例如機器人 `xxx[bot]`）時，job 在改任何東西前就停下。

## 5. fixture

`catalog/fixtures/catalog.sql` 是測試庫的資料，一般的 PR 不改它；改了 CI 會失敗。seed 會自己套用還沒收進 fixture 的變更檔，所以測試、e2e、Vercel 預覽看到的都是最新資料。

- fixture 開頭的 `-- change:` 行列出已經收進去的變更檔和它們的雜湊。
- **整理 fixture**：累積約 10 個變更檔或有新的 migration 時，一個人開專門的 PR，跑 `npm run catalog:fixture-refresh` 並提交結果，加上 label `catalog-fixture-refresh`。整理完不要再手改任何一列。不整理也不會出錯，只是 seed 每次要多套用幾個檔。
- CI 怎麼檢查整理 PR：拿目標分支（base）的 fixture，用這個 PR 的 migration 和變更檔重新整理一次，結果要和 PR 裡的 fixture 逐位元組相同（`node scripts/catalog-fixture.mjs verify-refresh --base <base 的 fixture>`）。從 base 開始，才抓得到整理後又手改的列。
- 整理時新加的修訂，發布時間是假的：從 fixture 原本的 `published` 時間起，每一步加 1 秒。所以同一個 base 和同一批檔案，整理出來一定是同一個檔。測試庫的時間本來就不是正本的時間；Fly 發布時用的是真實時間。
- 合併後 Vercel 預覽和測試會先看到新資料；Fly 在部署的 catalog job 跑完後更新（設了核准人時要等核准）。

## 6. 錯誤訊息怎麼看

| 訊息開頭 | 意思和處理 |
|---|---|
| `catalog/changes/X: number 0007 is already used by …` | 編號重複。較晚的那個改成下一個沒用過的編號 |
| `catalog/changes/X: not published (checks-failed)` 加上 `operation 3: …` | 第 3 個操作沒通過檢查（從 1 算起）。照後面的原因改檔案 |
| `catalog/changes/X: published in r8 …, but the file is now …` | 已發布的檔被改了。改回原樣，修正寫成新檔 |
| `Rehearsal on a copy (nothing was written …)` | 在副本上就失敗，Fly 沒被改到。照下面列的檔和原因改 |
| `Drift: … would differ from the fixture + change files in N rows` | 有人沒透過變更檔改了 Fly。找 SRE 確認，再用一個新的變更檔把兩邊對齊 |
| `catalog/fixtures/catalog.sql: an ordinary pull request does not edit the fixture` | 拿掉對 fixture 的修改 |
| `catalog/fixtures/catalog.sql is not what npm run catalog:fixture-refresh writes from the base branch's fixture` | 整理 PR 裡有手改的列，或整理後 base 又合併了新的變更檔。`git checkout origin/<base> -- catalog/fixtures/catalog.sql`，重跑整理再提交 |
| `not published (backup-failed)` 加上 `The file is fine` | 檔案沒問題，是發布前的備份寫不進去（空間不夠或沒權限）。找 SRE 處理備份資料夾，再重新部署，會從這個檔接著跑 |
| `not published (busy)` | 檔案沒問題，同一時間有另一個發布。等它結束再重新部署 |
| `not published (schema-not-current)` | 檔案沒問題，家具庫的結構比這個 commit 舊。先跑 `catalog:migrate`（部署會自己先跑） |
