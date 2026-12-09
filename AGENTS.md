# 室內設計專案協作指南

## 先找到對應模組

網站首頁由 `prototype/wireframe/` 提供。`prototype/fast-route/` 也能在 `/fast-route/` 獨立運作，兩個入口共用部分領域邏輯。這份指南描述目前原型的實作。正式平台的候選方向另見 [平台架構提案](docs/engineering/architecture.md)，產品詞彙見 [Domain glossary](docs/agents/domain.md)。

| 要擴充的功能 | 從哪裡開始 |
| --- | --- |
| 首頁、專案流程、解鎖、編輯入口 | [`wireframe/oak.js`](prototype/wireframe/oak.js) 管理路由與畫面組裝，正依 AD-047 第 6 節拆分（AD-113）。DOM 小工具和圖示在 [`wireframe/ui/`](prototype/wireframe/ui/)。專案草稿只由 [`app/state/store.js`](prototype/wireframe/app/state/store.js) 寫入：其他程式讀 `draft`、`projects`、`projectId`，改的時候呼叫 `putDraft`、`setDraft`、`selectPiece`、`putProject` 等動作（邊界測試會擋直接寫入）。版面使用 [`oak.css`](prototype/wireframe/oak.css) 的共用元件與響應式規則。 |
| 文字／語音需求、風格、平面圖匯入 | [`fast-route/lib/`](prototype/fast-route/lib/) 的 `intake.js`、`voice.js`、`taste.js`、`plan.js`、`plan-client.js`。`feel.js` 算「我聽到的」標籤、看圖投票的風格百分比和「更像哪一個？」的選項。伺服端平面圖辨識在 [`api/read-plan.js`](api/read-plan.js)，憑證留在服務端。 |
| 頁面房間輸入、舊草稿 edits 與多房編輯歸屬 | [`room-inputs.js`](prototype/fast-route/lib/room-inputs.js) 的 `createRoomInputs(state)` 提供 `referenceRoom`、`focusedRoomGeometry`、`spaceSize`、`roomEdits`、`editRoom`、`placeLoose`。沒有 DOM 或 store 依賴；舊草稿遷移保留原本的原地更新，呼叫端負責存檔。AD-052 的 L 形／多邊形輸入接在這裡，輪廓模型與驗證仍在 `home-model.js`，編輯指令經過 `edit-session.js`。 |
| 房型、尺寸、門窗、家具與移動限制 | [`layout.js`](prototype/fast-route/lib/layout.js) 的 `roomSize`、`roomLayout`、`movableRoomFurniture`、`furnitureBounds`。新增房型或家具時，先在這裡定義幾何與移動規則。 |
| 環繞、走進去、光影與 3D 操作 | [`room3d.js`](prototype/fast-route/lib/room3d.js) 負責場景、相機與互動，房間幾何由 `layout.js` 提供。照片、場景素材選擇與前後對照集中在 [`room-scenes.js`](prototype/wireframe/room-scenes.js)。 |
| 平面圖、施工圖、估價、法規 | [`drawings.js`](prototype/fast-route/lib/drawings.js) 從共用幾何產圖。`estimate.js` 提供估價公式，Wireframe 的 `projectCostItems` 與 `estimate` 組裝專案報價。`rules.js` 放可獨立驗證的規則。 |
| 儲存、分享與建置 | Wireframe 的存檔格式（哪些欄位不存、Set／Map 的寫法、讀舊草稿）在 [`app/state/persist-local.js`](prototype/wireframe/app/state/persist-local.js)，多分頁與 IndexedDB 的協調仍在 `oak.js`。Fast Route 有自己的 [`persist.js`](prototype/fast-route/lib/persist.js)。[`scripts/build-site.sh`](scripts/build-site.sh) 組裝 `dist/`，改動請寫回原始檔。新增入口檔或 wireframe 子資料夾時核對建置清單。 |

## 跨模組共用的資料

- 專案草稿保留目前選取的空間，以及每個空間自己的尺寸、門窗和家具位置。切換、解鎖、返回與重載時，沿用同一專案及空間的資料。改動資料格式時，保留舊草稿和既有範例的讀取路徑。
- 編輯、平面、3D、施工圖從同一份房間幾何取值。尺寸在幾何層以公尺傳遞，由畫面或出圖層轉成顯示單位。拖曳與鍵盤共用移動及碰撞規則，成組家具一起移動。
- 編輯、3D、施工圖摘要與估價明細共用同一組工項和金額。按本案房間、門窗、材質及家具變更計算。單房案只列該空間範圍，示意金額保留標示。
- 視圖切換沿用同一個頁首和按鈕位置。風格揭曉與首次 3D 準備是各自的專案狀態，重訪既有結果可直接開啟。平面、等角及完整房間預覽按比例容納內容，縮圖取景保留家具和空間主體。

## 視覺規格

- 介面樣式照 A3 視覺規格：七個顏色（`oak.css` 的 `--ink`、`--oak`、`--red`、`--green`、`--linen`、`--paper`、`--card`，可帶透明度）、圓角 24／16／12（`--radius-lg`／`--radius-md`／`--radius-sm`）、字重 600 與 400。按鈕只有主要（`.primary`）和次要（`.secondary`），標籤只有免費、付費、待補（`.pill.green`、`.pill.red`、`.pill.linen`）。
- 新樣式引用這些變數與類別，不新增色碼或按鈕外觀。`node scripts/apply-visual-spec.mjs --check` 會列出不在規格內的值，單元測試也會擋；`node scripts/apply-visual-spec.mjs` 可以直接改寫。
- 3D 全螢幕浮層（`.focused-result` 範圍）的膠囊圓角與陰影依規格 G2：圓角是高度的一半，陰影是 `0 6px 24px rgba(0,0,0,.14)`。這個例外只給「每個選擇器、`:is()`／`:where()` 的每個分支都只會選到 `.focused-result` 裡面」的規則，檢查和改寫用同一條判斷；和一般頁面寫在一起的選擇器或分支要拆開。不想提高優先權時用 `:where(.focused-result)`。
- 七色只管用了哪些顏色，不管讀不讀得到：深色底上的字要用淺色（例如墨色側欄上的小標題），端對端的規格檢查會擋下字和底色幾乎相同的情況。照片、3D、圖面和材質色票是產品內容，不受七色限制。

## 分工與驗證

- 每個 PR 先說明主要修改的模組、共用介面或資料欄位的變更、受影響的呼叫端。多人平行時，由負責該模組的人整理介面變更，其他模組沿用那份介面。新的計算或驗證放在對應領域模組，由頁面呼叫，保持 `oak.js` 專注在流程和組裝。
- 改動共用資料時，在同一專案走完相關頁面。幾何改動比對編輯、平面、3D、施工圖，估價改動比對摘要和明細。用單房和多房案例檢查，至少涵蓋一個既有專案。
- 介面改動用手機、平板與桌機檢查實際操作。頁首連續切換三個模式，圖片確認主體完整，解鎖確認可進編輯與施工圖。視覺驗收以本次設計稿和可重現的畫面為準。
- 共用邏輯可跑 `node --test prototype/fast-route/test/*.test.mjs`。Wireframe 流程先用 `sh scripts/build-site.sh` 建置並提供本機預覽，再跑 `node prototype/wireframe/flow.e2e.mjs <預覽網址>`。PR 記錄已驗證的版本、畫面與操作步驟。
