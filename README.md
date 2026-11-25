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

“Edit your home” turns one sentence into edit commands. By default a local rule-based mock does this (the page says “AI 示意模式”) and no paid API is called. A real model is used only when all three are true:

1. the server has `OPENAI_API_KEY` (optionally `OPENAI_MODEL`) or `ANTHROPIC_API_KEY`, as for `api/read-plan.js`;
2. the server has `EDIT_AI_LIVE=1`;
3. the page is opened with `?ai=live`.

Otherwise `api/edit-room.js` answers 503 and the page falls back to the mock. Model answers are proposals: each command still goes through `validate()` and the homeowner applies them from a preview.

**Cost:** once switched on, every “套用這句話” is one paid model call. Set provider usage limits and billing alerts first, and leave `EDIT_AI_LIVE` unset in test and preview environments. Details: [`prototype/fast-route/README.md`](prototype/fast-route/README.md).
