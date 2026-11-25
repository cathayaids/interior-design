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

「編輯你的家」可以用一句話改房間。預設由本機規則（mock）把這句話變成編輯指令，畫面標「AI 示意模式」，不會呼叫付費 API。模型的回答只是提議：每一條指令仍要經過 `validate()`，屋主看過預覽按「套用」才寫入。以下都成立時才會用真實模型：

1. 供應商和金鑰：`EDIT_AI_PROVIDER` 是 `openrouter`（預設；`OPENROUTER_API_KEY`，模型 `EDIT_AI_MODEL`，預設 `openai/gpt-6.1-terra`）、`ollama`（本機，免費）、`openai`（`OPENAI_API_KEY`）或 `anthropic`（`ANTHROPIC_API_KEY`）；
2. `EDIT_AI_LIVE=1`；
3. 付費供應商的用量管控要能運作：PR #44 的共用每日額度（`UPSTASH_REDIS_REST_URL`／`UPSTASH_REDIS_REST_TOKEN`，每天 `EDIT_AI_DAILY_LIMIT` 次，預設 200），加上每台每分鐘最多 12 次。每次呼叫的輸出上限是 `EDIT_AI_MAX_TOKENS`（預設 1000，含推理），逾時 `EDIT_AI_TIMEOUT_MS`（預設 20000）。額度存放處沒設好就不呼叫模型（503）；
4. 頁面網址加 `?ai=live`。

少任何一項，`api/edit-room.js` 回錯誤代碼，頁面退回本機規則並說明原因。變數名稱與預設值見 [`.env.example`](.env.example)。

**本機**（`scripts/dev-server.mjs`，埠 5182；每日額度在這裡用記憶體計數）：

- `KEY=VALUE` 格式的環境檔：`node --env-file=.env.local scripts/dev-server.mjs`（`--env-file` 也可以指向 repo 外的檔案，例如 `~/.config/interior-design/openrouter.env`）；
- 只有金鑰本身的檔案（例如從密碼管理工具匯出）：`OPENROUTER_API_KEY="$(cat '<路徑>')" EDIT_AI_LIVE=1 node scripts/dev-server.mjs`；
- 本機 Ollama：`EDIT_AI_LIVE=1 EDIT_AI_PROVIDER=ollama node scripts/dev-server.mjs`。`OLLAMA_KEEP_ALIVE`（Ollama 伺服器的設定，預設 5 分鐘）可以讓模型在兩次提問之間保持載入。

金鑰檔請放在 repo 外，或用 `.gitignore` 已排除的檔名（`.env`、`.env.*`）；不要印出金鑰，也不要貼進聊天、log 或 commit。

**Vercel：** 在 Project → Settings → Environment Variables 設定 `OPENROUTER_API_KEY`、`EDIT_AI_LIVE=1`、`UPSTASH_REDIS_REST_URL`、`UPSTASH_REDIS_REST_TOKEN`（需要時再加 `EDIT_AI_PROVIDER`、`EDIT_AI_MODEL`、`EDIT_AI_DAILY_LIMIT`、`EDIT_AI_MAX_TOKENS`、`EDIT_AI_TIMEOUT_MS`），只設在 Production。

**費用提醒：** 開啟後，每次「套用這句話」只要本機規則無法單獨處理，就呼叫一次付費模型（OpenRouter `openai/gpt-6.1-terra`：輸入每百萬 tokens 1 美元、輸出每百萬 tokens 5 美元）。請在 OpenRouter 替這把金鑰設定額度上限；測試與預覽環境不要設定 `EDIT_AI_LIVE`。細節見 [`prototype/fast-route/README.md`](prototype/fast-route/README.md)。
