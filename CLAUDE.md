# Interior Design: project notes for agents

**What it is:** a homeowner says or swipes what they like, then gets their own room in 3D with a rough quote (Taiwan rules and prices, demo data). Production is https://interior-design-gules-pi.vercel.app/ (Vercel Hobby, deploys `main`).

**Stack:**
- `prototype/wireframe/oak.js` + `oak.css`: the main app. It is plain JS with no framework: `el()` builds the DOM, routes are hash routes (`#entry`, `#refine`, `#result`, …), and drafts are stored in the browser through `draftStore`.
- `api/`: Vercel functions for AI plan/photo reading, edits and proposals.
- `server/`, `db/`: quota, AI log and the catalogue (SQLite/Postgres).
- `prototype/fast-route/`: shared logic and the unit tests.
- `scripts/build-site.sh` assembles `dist/`. Edit the source files, never `dist/`.

**Conventions:**
- Commit author is `cathayaids`; Vercel Hobby deploys only that author.
- One integration branch and one PR per round of feedback. Work starts from an issue (see `CONTRIBUTING.md`).
- UI copy is Traditional Chinese, plain and short, with no jargon such as "畫 3D".
- CSS stays on the visual spec: seven colours, radii 12/16/24, weights 400/600. `node scripts/apply-visual-spec.mjs` fixes it.
- No horizontal overflow at 320/375/390/768/1440/1920.

**Out of scope:**
- No real sign-in or payment: these are demos and must not send anything out.
- No changes to Vercel or production settings from a PR.

**How to verify before opening or updating a PR** (paste the results into the PR):
```sh
(cd prototype/fast-route && npm test)                 # unit
node scripts/apply-visual-spec.mjs --check            # visual spec
sh scripts/build-site.sh && node scripts/seed-demo-catalog.mjs
SPACE_CURATION_ENABLED=1 PORT=5173 node scripts/dev-server.mjs &
for s in overflow desktop-journey phone-journey desktop-scenarios phone-scenarios; do
  node prototype/wireframe/flow.e2e.mjs http://127.0.0.1:5173/ $s; done
node prototype/wireframe/s5-handover.e2e.mjs http://127.0.0.1:5173/
```
Add screenshots at 390 and 1440 of every changed screen. Then have a fresh subagent read the diff once.
