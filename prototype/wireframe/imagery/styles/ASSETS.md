# 挑風格牆的照片：來源與授權

- 21 張都是 2026-12-07 為這個專案自產的生成圖，沒有使用任何圖庫或第三方照片；圖裡沒有人物、文字、浮水印或品牌。
- 工具：本機已登入的 Codex CLI（`codex exec -m gpt-6.1-terra`，內建圖片生成），一張圖一次呼叫。OpenAI 使用條款載明輸出內容歸使用者所有（上線前請再確認條款仍適用）。
- 色調一致的做法：先生成「侘寂」一張，之後 20 張都附這張當色調參考（只參考自然光與暖調去飽和的調色，不複製房間），並用同一段相機描述：眼睛高度約 1.2 m、35mm、垂直線拉正、柔和日光。
- 原始 PNG（1024×1536 或 1024×1024）不放進 repo；`node scripts/build-style-photos.mjs <原圖資料夾>` 會轉出這個資料夾的 `<key>-600.webp`、`<key>-1000.webp`，並寫入 `prototype/fast-route/lib/style-photos.js`（寬高比、平均色、16 px 模糊小圖、主色）。

## 共同提示

```
Editorial interior photograph of <主題>, in a Taiwanese apartment. Soft daylight from a window, gentle soft shadows.
Eye-level camera about 1.2 m high, 35mm lens, straight verticals, realistic materials and textures, calm high-end
interior magazine look. No people, no text, no logos, no watermark, no brand names.
（侘寂以外另附：The attached reference is only for photographic tone and grading … do not copy its room, layout or furniture.）
```

## 每張的主題

| 風格 | 檔名 | 原圖尺寸 | 主題（英文提示原文） |
|---|---|---|---|
| 侘寂 | `wabi` | 1024×1536 | a wabi-sabi living room: limewash mineral plaster walls in warm greige, smoked oak low coffee table and low sideboard, oatmeal linen sofa, handmade stoneware ceramics, a single dried branch in a vase, textured jute rug, pale oak floor, sheer linen curtains |
| 北歐 | `nordic` | 1024×1536 | a Scandinavian living room with a reading corner: soft white walls, pale ash wood floor, light mist-blue linen sofa, cream wool throw, simple pale wood lounge chair, white oak shelf, a green fiddle-leaf plant, airy and bright |
| 日式 | `japanese` | 1024×1024 | a Japanese minimal living room: warm white walls, pale hinoki and light oak timber, low platform sofa in natural cotton, shoji paper sliding screen, tatami area, low wooden tea table, a small bonsai, very uncluttered |
| 木質 | `oak` | 1024×1536 | a warm wood dining area: warm white walls, golden oak floor, golden oak built-in cabinetry and open shelves, solid oak dining table with oak chairs with woven paper-cord seats, natural linen, paper pendant lamp |
| 現代 | `modern` | 1024×1024 | a contemporary modern living room: warm light-gray walls, large-format light concrete floor, low charcoal-gray sofa, slim black metal floor lamp, travertine round coffee table, a large abstract neutral canvas, clean lines |
| 簡約 | `minimal` | 1024×1536 | a calm minimalist living room: misty pale-gray and white walls, light gray microcement floor, low light-gray modular sofa, hidden flush storage wall, one small olive tree, almost empty, serene |
| 工業 | `industrial` | 1024×1536 | an industrial loft living room: exposed raw concrete walls and ceiling, black steel-framed windows, aged cognac leather sofa, dark smoked wood floor, reclaimed wood and black iron coffee table, black metal pendant with warm bulb |
| 復古 | `retro` | 1024×1024 | a mid-century retro living and dining room: sage-teal painted walls, deep warm walnut floor, rust-orange velvet sofa, teak sideboard, mustard cushion, tulip pendant lamp, vintage record player |
| 美式 | `american` | 1024×1536 | an American classic living room: warm cream walls with white wainscoting panels, dark walnut floor, cognac leather Chesterfield-style sofa, brass table lamp, navy and cream rug, white crown moulding |
| 輕奢 | `luxe` | 1024×1536 | a quiet-luxury bedroom: warm taupe walls, dark walnut headboard wall panels, dusty mauve velvet bench, brushed brass bedside lamp, cream and taupe bedding, a slab of veined marble on the nightstand |
| 韓系 | `korean` | 1024×1024 | a Korean-style cozy living room: cream white walls, blonde light oak floor, rounded ivory boucle sofa, arched floor mirror, soft beige linen curtains, round cream ceramic side table, a small vase of white flowers |
| 黑白 | `mono` | 1024×1536 | a monochrome modern bedroom: soft white walls, mineral-gray floor, crisp white bedding with charcoal throw, thin black metal trim and black framed glass partition, black reading lamp, graphic and calm |
| 度假 | `resort` | 1024×1024 | a tropical resort-style dining area: sand-colored stone tile floor, soft gray-green walls, woven rattan chairs, warm teak dining table, natural linen curtains, large palm plant, relaxed holiday mood |
| 歐式 | `european` | 1024×1536 | a European classic living room: soft warm-white plaster walls with classical panel mouldings, herringbone oak parquet floor, cream curved sofa, marble fireplace, gilded antique mirror, restrained and elegant |
| 沈穩 | `moody` | 1024×1024 | a moody dark living room: deep warm taupe walls, dark smoked oak floor and cabinetry, muted mushroom-gray sofa, warm brushed bronze floor lamp, low warm light, sophisticated and calm |
| 波西米亞 | `boho` | 1024×1536 | a bohemian living room: warm sand walls, terracotta and rust textiles, rattan armchair, layered kilim rugs, macrame wall hanging, many green plants, low wooden table, warm and lived-in |
| 混搭 | `eclectic` | 1024×1024 | an eclectic Nordic-Japanese mix living room: pale warm walls, warm oak floor, sage gray-green linen sofa, a vintage wood armchair, paper lantern, mixed ceramics on a low oak bench |
| 清新 | `fresh` | 1024×1536 | a fresh light living room: airy warm white walls, pale oak floor, soft muted green linen sofa, white sheer curtains, many leafy plants, light wood coffee table, bright morning light |
| 粉色 | `pink` | 1024×1024 | a soft pink living room: soft plaster-pink walls, pale wood floor, dusty rose velvet sofa, cream boucle armchair, round pale oak coffee table, brass accents, tender and calm |
| 跳色 | `colorpop` | 1024×1536 | a color-block living room: warm white walls with one deep teal-blue wall, warm timber floor, brick-red sofa, mustard rug, walnut sideboard, playful yet refined |
| 鄉村 | `country` | 1024×1024 | a modern farmhouse living room: matte white walls, exposed natural wood ceiling beams, wide-plank natural oak floor, slipcovered soft linen sofa, wooden bench, woven baskets, wildflowers in a jug |
