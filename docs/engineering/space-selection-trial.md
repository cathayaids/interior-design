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

## 商品模型 API

web01 服務提供 `GET /api/v1/products/{productId}/model`，例如 `mock-chair-06`。以現有試用登入或已設定的唯讀合作夥伴憑證呼叫。回應包含尺寸（毫米）、GLB 格式、SHA-256 及有效期五分鐘的 `modelUrl`。在有效期內用 GET 下載，或用 HEAD 檢查資產。前端可將網址交給 Three.js 的 GLTFLoader。

部署時透過 `MODEL_URL_SIGNING_KEY_FILE` 指向服務端的 32 位元組十六進位簽章金鑰檔。若有合作夥伴，`MODEL_PARTNERS_FILE` 指向服務端 JSON，個別記錄 `id`、憑證的 `sha256`、權限 `catalog:model:read` 及 HTTPS `origins`。`MODEL_PUBLIC_BASE_URL` 設定模型網址使用的 HTTPS 網域。隔離試跑自動使用臨時金鑰。合作夥伴憑證和允許來源須由部署端另行設定。此路由由 web01 的 Node 服務提供。
