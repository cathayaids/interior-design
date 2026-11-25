# Interior Design Agent

[English](README.md) · 繁體中文

[![說出想像，看見家的樣子](docs/visual/readme/cover.zh-TW.svg)](https://cathay-ai.github.io/interior-design-proposal/?v=native)

**[開啟互動提案 →](https://cathay-ai.github.io/interior-design-proposal/?v=native)**

用**語音／文字與參考圖片**描述需求，探索 **3D 提案與粗略報價**，同時考量台灣裝修條件。

**手機優先 · 電腦可用 · 進階功能付費解鎖**

[產品規劃](docs/product/mvp.md) · [團隊分工](docs/delivery/team.md) · [Roadmap](docs/delivery/roadmap.md) · [專案看板](https://github.com/orgs/Cathay-AI/projects/1/views/4)

<sub>目前為產品構想；供應商、價格與實際支援的檢查仍待驗證。</sub>

## 部署架構

![由上到下的部署元件圖，實線表示現行，虛線表示提案](docs/visual/deployment/component-stack.png)

[部署架構與操作文件](docs/engineering/deployment.zh-TW.md)

## AI 改房間（預設關閉）

「編輯你的家」可以用一句話改房間。預設由本機規則（mock）把這句話變成編輯指令，畫面標「AI 示意模式」，不會呼叫付費 API。三項都成立時才會用真實模型：

1. 伺服器有 `OPENAI_API_KEY`（可用 `OPENAI_MODEL` 換模型）或 `ANTHROPIC_API_KEY`，和 `api/read-plan.js` 相同；
2. 伺服器設定 `EDIT_AI_LIVE=1`；
3. 頁面網址加 `?ai=live`。

少任何一項，`api/edit-room.js` 回 503，頁面退回 mock。模型的回答只是提議：每一條指令仍要經過 `validate()`，屋主看過預覽按「套用」才寫入。

**費用提醒：** 開啟後，每按一次「套用這句話」就呼叫一次付費模型。正式開放前請先設定供應商的用量上限與帳單警示；測試與預覽環境不要設定 `EDIT_AI_LIVE`。細節見 [`prototype/fast-route/README.md`](prototype/fast-route/README.md)。
