# Interior Design Agent

English · [繁體中文](README.zh-TW.md)

[![Your ideas. Made visible.](docs/visual/readme/cover.en.svg)](https://cathay-ai.github.io/interior-design-proposal/?v=native)

**[Explore the interactive proposal →](https://cathay-ai.github.io/interior-design-proposal/?v=native)**

Describe your space with **voice or text and reference images**. Explore a **3D proposal and rough budget**, with Taiwan-aware design considerations.

**Mobile-first · Desktop-ready · Paid upgrades**

[Product plan](docs/product/mvp.md) · [Team](docs/delivery/team.md) · [Roadmap](docs/delivery/roadmap.md) · [Project board](https://github.com/orgs/Cathay-AI/projects/1/views/4)

<sub>Product concept in planning. Providers, pricing and supported checks remain to validate.</sub>

## Deployment

![Layerwise deployment component diagram with solid lines for current and dashed lines for proposed components](docs/visual/deployment/component-stack.png)

[Deployment guide](docs/engineering/deployment.md)

## AI room edits (off by default)

“Edit your home” turns one sentence into edit commands. By default a local rule-based mock does this (the page says “AI 示意模式”) and no paid API is called. Model answers are proposals: each command still goes through `validate()` and the homeowner applies them from a preview. A real model is used only when all of these are true:

1. a provider with its key: `EDIT_AI_PROVIDER` is `openrouter` (default; `OPENROUTER_API_KEY`, model `EDIT_AI_MODEL`, default `openai/gpt-6.1-terra`), `ollama` (local, free), `openai` (`OPENAI_API_KEY`) or `anthropic` (`ANTHROPIC_API_KEY`);
2. `EDIT_AI_LIVE=1`;
3. for a paid provider, the usage controls work: the shared daily quota from PR #44 (`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`, `EDIT_AI_DAILY_LIMIT` calls a day, default 200) and at most 12 calls a minute per instance. Each call is capped at `EDIT_AI_MAX_TOKENS` (default 1000, reasoning included) and `EDIT_AI_TIMEOUT_MS` (default 20000). Without the quota store no model is called (503);
4. the page is opened with `?ai=live`.

Otherwise `api/edit-room.js` answers with an error code and the page falls back to the rules, saying why. Variable names and defaults: [`.env.example`](.env.example).

**Local** (`scripts/dev-server.mjs`, port 5182; the daily quota is counted in memory there):

- variables in a `KEY=VALUE` file: `node --env-file=.env.local scripts/dev-server.mjs` (or point `--env-file` at a file outside the repo, such as `~/.config/interior-design/openrouter.env`);
- a file that holds only the key (for example an export from a password manager): `OPENROUTER_API_KEY="$(cat '<path>')" EDIT_AI_LIVE=1 node scripts/dev-server.mjs`;
- local Ollama: `EDIT_AI_LIVE=1 EDIT_AI_PROVIDER=ollama node scripts/dev-server.mjs`. `OLLAMA_KEEP_ALIVE` (an Ollama server setting, default 5 minutes) keeps the model loaded between questions.

Keep key files outside the repo or in a name `.gitignore` covers (`.env`, `.env.*`); never print a key or paste it into chat, logs or commits.

**Vercel:** set `OPENROUTER_API_KEY`, `EDIT_AI_LIVE=1`, `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (and, if needed, `EDIT_AI_PROVIDER`, `EDIT_AI_MODEL`, `EDIT_AI_DAILY_LIMIT`, `EDIT_AI_MAX_TOKENS`, `EDIT_AI_TIMEOUT_MS`) under Project → Settings → Environment Variables, for Production only.

**Cost:** once switched on, every “套用這句話” that the rules cannot answer alone is one paid call (OpenRouter `openai/gpt-6.1-terra`: US$1 per million input tokens, US$5 per million output tokens). Set a credit limit on the OpenRouter key and leave `EDIT_AI_LIVE` unset in test and preview environments. Details: [`prototype/fast-route/README.md`](prototype/fast-route/README.md).
