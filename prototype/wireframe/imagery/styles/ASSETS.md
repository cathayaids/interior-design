# 挑風格牆的照片：來源與授權

- 21 張都是 2026-12-07 為這個專案自產的生成圖，沒有使用任何圖庫或第三方照片；圖裡沒有人物、文字、浮水印或品牌。
- 工具：本機已登入的 Codex CLI（`codex exec -m gpt-6.1-terra`，內建圖片生成），一張圖一次呼叫。OpenAI 使用條款載明輸出內容歸使用者所有（上線前請再確認條款仍適用）。
- 色調一致的做法：先生成「侘寂」一張，之後 20 張都附這張當色調參考（只參考自然光與暖調去飽和的調色，不複製房間），並用同一段相機描述：眼睛高度約 1.2 m、35mm、垂直線拉正、柔和日光。
- 原始 PNG（1024×1536 或 1024×1024）不放進 repo；`node scripts/build-style-photos.mjs <原圖資料夾>` 會轉出這個資料夾的 `<key>-600.webp`、`<key>-1000.webp`，並寫入 `prototype/fast-route/lib/style-photos.js`（寬高比、平均色、16 px 模糊小圖、主色）。

- 第二輪（QA 回報牆面太米色）：工業、美式、復古、黑白、輕奢、跳色、粉色、波西米亞、鄉村、度假重新生成，**不附色調參考**，每張各自指定光線（陰天冷光、藍色黃昏、夜燈、正午硬光、夕陽）、主色與材質，避開「大窗＋白紗簾＋午後暖光」；提示用下方第二段。其餘 11 張不變。

## 共同提示

```
Editorial interior photograph of <主題>, in a Taiwanese apartment. Soft daylight from a window, gentle soft shadows.
Eye-level camera about 1.2 m high, 35mm lens, straight verticals, realistic materials and textures, calm high-end
interior magazine look. No people, no text, no logos, no watermark, no brand names.
（侘寂以外另附：The attached reference is only for photographic tone and grading … do not copy its room, layout or furniture.）
```

第二輪（不附參考圖）：

```
Editorial interior photograph of <主題>, in a Taiwanese apartment. Realistic materials and textures, straight verticals,
high-end interior magazine photography with a strong distinct mood. Avoid the cliché of a big window with white sheer
curtains and warm beige afternoon light. No people, no text, no logos, no watermark, no brand names.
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
| 工業 | `industrial` | 1024×1536 | （12/07 第二輪）an industrial loft at blue dusk: exposed raw concrete walls and ceiling, visible black ductwork, black steel-framed factory windows showing deep blue twilight outside, aged cognac leather sofa, dark smoked wood floor, reclaimed wood and black iron coffee table, bare filament bulbs casting warm pools of light against cool blue shadows, moody and dramatic |
| 復古 | `retro` | 1024×1024 | （12/07 第二輪）a 1970s retro living room at golden hour: walnut wood wall paneling, mustard yellow and burnt orange velvet modular sofa, olive green shag rug, smoked glass coffee table, white globe pendant lights, record player on a teak sideboard, strong low sun casting long stripes of light across the room, saturated warm film colours |
| 美式 | `american` | 1024×1536 | （12/07 第二輪）an American classic living room in evening lamplight: deep navy blue painted wainscoting and walls, crisp white trim and crown moulding, dark walnut floor, cognac leather Chesterfield sofa, red and navy plaid throw, brass table lamps glowing, framed botanical prints, a fireplace with white mantel, rich saturated colours |
| 輕奢 | `luxe` | 1024×1536 | （12/07 第二輪）a quiet-luxury bedroom at night: dark smoky charcoal walls, book-matched black and white veined marble headboard wall, oxblood velvet bench, brushed brass wall sconces glowing, glossy dark walnut nightstands, ivory silk bedding, dramatic low-key lighting with reflections, deep and opulent |
| 韓系 | `korean` | 1024×1024 | a Korean-style cozy living room: cream white walls, blonde light oak floor, rounded ivory boucle sofa, arched floor mirror, soft beige linen curtains, round cream ceramic side table, a small vase of white flowers |
| 黑白 | `mono` | 1024×1536 | （12/07 第二輪）a high-contrast black, white and gray living room: pure bright white walls, matte black steel shelving and black-framed steel windows, charcoal honed basalt stone floor, black leather lounge chair, white marble side table, gray wool rug, a black graphic floor lamp. Cool neutral overcast daylight, crisp shadows, strictly black, white and gray with no beige, no wood tones, no warm tint |
| 度假 | `resort` | 1024×1024 | （12/07 第二輪）a tropical resort-style living pavilion: wide open sliding walls onto a turquoise pool and lush green palms, white lime-washed walls, polished teak floor, low teak daybed with white cushions, woven rattan pendant, bright tropical noon sun with strong contrast, vivid blue and green |
| 歐式 | `european` | 1024×1536 | a European classic living room: soft warm-white plaster walls with classical panel mouldings, herringbone oak parquet floor, cream curved sofa, marble fireplace, gilded antique mirror, restrained and elegant |
| 沈穩 | `moody` | 1024×1024 | a moody dark living room: deep warm taupe walls, dark smoked oak floor and cabinetry, muted mushroom-gray sofa, warm brushed bronze floor lamp, low warm light, sophisticated and calm |
| 波西米亞 | `boho` | 1024×1536 | （12/07 第二輪）a vivid bohemian reading corner: terracotta clay tile floor, layered indigo blue and saffron patterned kilim rugs, rattan peacock chair, macrame hanging, embroidered cushions in cobalt, mustard and magenta, dense green hanging plants, a woven pendant lamp throwing patterned shadows, warm late-afternoon backlight |
| 混搭 | `eclectic` | 1024×1024 | an eclectic Nordic-Japanese mix living room: pale warm walls, warm oak floor, sage gray-green linen sofa, a vintage wood armchair, paper lantern, mixed ceramics on a low oak bench |
| 清新 | `fresh` | 1024×1536 | a fresh light living room: airy warm white walls, pale oak floor, soft muted green linen sofa, white sheer curtains, many leafy plants, light wood coffee table, bright morning light |
| 粉色 | `pink` | 1024×1024 | （12/07 第二輪）a tonal pink living room at sunset: rose-pink plaster walls and ceiling, raspberry pink velvet curved sofa, blush terrazzo floor, sculptural pink travertine coffee table, arched doorway, a pink glass pendant, warm rosy sunset glow filling the room, everything in shades of pink and red |
| 跳色 | `colorpop` | 1024×1536 | （12/07 第二輪）a bold colour-block living room in bright midday light: one cobalt blue wall and one sunflower yellow arch, white terrazzo floor with coloured chips, tomato red curved sofa, emerald green armchair, chunky pink side table, crisp hard shadows, playful Memphis-inspired, highly saturated primary colours |
| 鄉村 | `country` | 1024×1024 | （12/07 第二輪）a European country farmhouse kitchen-dining room on a cool misty morning: sage green painted shaker cabinets, rough limestone floor, dark exposed oak ceiling beams, long scrubbed pine table with mismatched wooden chairs, red gingham cushions, copper pots hanging, wildflowers in an enamel jug, soft cool gray-blue morning light |
