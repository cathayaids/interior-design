# 素材來源

`models/`、`tex/` 與 `env/apartment.exr` 來自 [Poly Haven](https://polyhaven.com)，授權為 CC0（公眾領域，可商用、不需標註）。
這裡的檔案已縮小以便在網頁載入：模型壓成單一 GLB（meshopt 幾何壓縮、512px WebP 貼圖），材質貼圖 512–1024px。重新下載：`python3 tools/fetch_assets.py`。

- 家具與擺件：modern_arm_chair_01、mid_century_lounge_chair、modern_coffee_table_01、modern_coffee_table_02、coffee_table_round_01、industrial_coffee_table、modern_wooden_cabinet、side_table_01、modern_ceiling_lamp_01、hanging_industrial_lamp、potted_plant_02、potted_plant_04、ceramic_vase_01
- 材質：laminate_floor_02、wood_floor、oak_wood_planks、herringbone_parquet、plastered_wall、concrete_wall_008、poly_wool_herringbone、velour_velvet、brown_leather、oak_veneer_01、walnut_veneer、black_oak_veneer、ash_veneer、plank_flooring_04、smooth_concrete_floor、terrazzo_tiles、clay_plaster、rough_linen（後五種同樣來自 Poly Haven、CC0，取自 `docs/proposal/product-design/prototype/textures`）
- 風格材質 `tex/<風格>-<地板|牆|木作|沙發|床>/`（2026-12-07 風格要美）：由上面的掃描材質重新烘焙，只保留掃描的明暗紋理，顏色換成 `lib/style-palettes.js` 的調色盤；授權同原掃描（CC0）。重新產生：`node scripts/build-finish-textures.mjs --all`。
- 材質板小圖 `tex/<風格>-<角色>/thumb.webp`（2026-12-09）：同一張貼圖縮成 256 px，只給挑風格牆的材質板用；3D 照用 `diff.jpg`。重新產生：`node scripts/build-board-thumbs.mjs`。

## 挑風格牆的空間照片 `rooms/<空間>/<風格>-800.webp`、`-1200.webp`

- 2026-12-10 由 Tech Lead 依 IKEA 的標準定案（白天光、有生活感、一般公寓尺度，Owner 校準）：6 個空間 × 21 種風格共 126 格，86 格用真實攝影，其餘 40 格用材質板。照片全部來自 [Pexels](https://www.pexels.com)（[Pexels License](https://www.pexels.com/license/)），授權逐張在照片頁確認；沒有生成圖，也沒有 IKEA 的圖。每張的原頁、攝影者、授權在 [`rooms/credits.json`](rooms/credits.json)。
- 只當風格示意：不做下載按鈕或圖庫（授權禁止原樣重新散布），也不直接連到對方的 CDN。
- 裁成 16:10；`credits.json` 的 `crop` 是避開品牌貼紙或電視的裁切框。換圖：改 `credits.json` 那一筆，再跑 `node scripts/build-room-photos.mjs`。
