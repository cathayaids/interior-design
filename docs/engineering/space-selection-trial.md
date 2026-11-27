# 空間選物試用版

本機使用 Node.js 24。執行以下指令後，開啟 `http://127.0.0.1:18860/fast-route/?space-selection=1`。

```sh
npm ci
node scripts/seed-demo-catalog.mjs
sh scripts/build-site.sh
LOCAL_SMOKE=1 SPACE_CURATION_ENABLED=1 node scripts/serve-web01.mjs
```

選單一客廳與「無印日式」。4.2 × 3.4 公尺、家具預算 NT$35,000 時，可套用 NT$33,000 或 NT$29,000 的測試套組。點 3D 家具可換同類商品，拖放後可核對平面圖、估價與重開的草稿。24 件家具模型及圖片依測試商品的尺寸與描述製作，家具價格為虛構測試價。牆面預覽使用附來源的 CC0 素材索引。

本機建立的 SQLite 只含試用種子資料。服務以唯讀模式查詢，種子指令保留已有的資料庫。部署可沿用服務端已有的素材資料庫與登入設定；本機試跑旗標只適用於隔離預覽。Vercel 建置會產生試用目錄，`SPACE_CURATION_ENABLED=1` 才啟用選品 API。
