# 素材來源

`models/`、`tex/` 與 `env/apartment.exr` 來自 [Poly Haven](https://polyhaven.com)，授權為 CC0（公眾領域，可商用、不需標註）。
這裡的檔案已縮小以便在網頁載入：模型壓成單一 GLB（meshopt 幾何壓縮、512px WebP 貼圖），材質貼圖 512–1024px。重新下載：`python3 tools/fetch_assets.py`。

- 家具與擺件：modern_arm_chair_01、mid_century_lounge_chair、modern_coffee_table_01、modern_coffee_table_02、coffee_table_round_01、industrial_coffee_table、modern_wooden_cabinet、side_table_01、modern_ceiling_lamp_01、hanging_industrial_lamp、potted_plant_02、potted_plant_04、ceramic_vase_01
- 材質：laminate_floor_02、wood_floor、oak_wood_planks、herringbone_parquet、plastered_wall、concrete_wall_008、poly_wool_herringbone、velour_velvet、brown_leather、oak_veneer_01、walnut_veneer、black_oak_veneer、ash_veneer、plank_flooring_04、smooth_concrete_floor、terrazzo_tiles、clay_plaster、rough_linen（後五種同樣來自 Poly Haven、CC0，取自 `docs/proposal/product-design/prototype/textures`）
- 風格材質 `tex/<風格>-<地板|牆|木作|沙發|床>/`（2026-12-07 風格要美）：由上面的掃描材質重新烘焙，只保留掃描的明暗紋理，顏色換成 `lib/style-palettes.js` 的調色盤；授權同原掃描（CC0）。重新產生：`node scripts/build-finish-textures.mjs --all`。
