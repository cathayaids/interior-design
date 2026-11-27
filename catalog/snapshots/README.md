# 試用素材資料庫快照

`asset-catalog-20261126.sqlite` 是 2026-11-26 的唯讀 SQLite 快照，包含 24 件測試家具、2 套風格套組及 1,611 筆公開 CC0 素材索引。家具價格和商品均為試用資料；素材索引不代表素材檔已下載或驗證。資料庫不含屋主草稿、登入憑證或服務金鑰。

此檔不是正式站即時資料庫，也不會自動同步。正式服務應使用自己的資料庫檔，不要把正式站的資料檔或帳密提交到 GitHub。`schema-20261126.sql` 是該快照的建表語句。

SHA-256：`dc134cfbdb5b331f76f19c170b53791fa8ba3bc40a4e3b596c5e1ed1dbbc89ef`。可用 `sqlite3 catalog/snapshots/asset-catalog-20261126.sqlite 'PRAGMA quick_check;'` 驗證。
