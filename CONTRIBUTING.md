# How the Interior Design team works

Every change starts from a GitHub issue and ends in a reviewed, tested pull request.

## Roles
| Role | Owns |
|---|---|
| Lead Developer | Turns product-owner feedback into issues and specs, assigns work, owns the integration branch, merges. |
| Frontend Developer | Builds and fixes screens, proven on the real flow. |
| Tech Lead | Architecture, code and security review of every PR head before merge. |
| QA Engineer | Acceptance on the preview of the same head, then on production. |

## 1. Issues
- Before assigning a round, the Lead Developer defines a feasible scope, the user outcome, who owns each part, and how the team will verify acceptance.
- One issue per user-visible problem or feature, with the product owner's words, acceptance items as checkboxes, and an `owner:*` label.
- Larger rounds get an `[Epic]` issue with sub-issues and a milestone (for example `M6 · UX 回饋 2026-11-30`).
- Labels: `type:*` (ux, bug), `area:*` (navigation, onboarding, 3d-page), `priority:P1`, `source:user-feedback`.
- Status labels move in order: `status:in-progress` → `status:in-review` → `status:in-qa` → closed by the merge.
- Defects found in production but not caused by the current PR go to a new issue, not into the open PR.

## 2. Branches and commits
- `main` is production (Vercel). Nobody pushes to it outside a merged PR.
- One integration branch per round (`redesign/v2`), one PR into `main`. Feature branches (`redesign/v2-<topic>`) merge into the integration branch.
- Commit author `cathayaids` (Vercel Hobby deploys only that author). Messages say what users get and end with `Refs #<issue>`.
- No force-push or history rewrite on shared branches.

### Lint and the pre-commit hook
- Linter: [Biome](https://biomejs.dev), pinned in `package.json`, rules in `biome.jsonc` (the recommended set; each turned-off rule has its reason there). The formatter is off until a separate reformat PR.
- `npm run lint` checks the whole repo; `npm run lint:fix` applies the safe fixes. Errors fail; warnings are printed only.
- `npm ci` / `npm install` installs the hook: it sets `git config core.hooksPath .githooks`. Check with `git config core.hooksPath`.
- The hook `.githooks/pre-commit` lints the staged content of the staged files (not unstaged edits) and blocks the commit on any error. Skip it once on purpose with `git commit --no-verify`; the `lint` CI job still runs on every PR to `main` and `dev`.
- Python: the few `*.py` scripts must pass isort and black (settings in `pyproject.toml`, versions pinned in `requirements-dev.txt`). Install them into a repo-local `.venv` (`python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt`; the hook prefers it, and it is git-ignored) or with `python3 -m pip install -r requirements-dev.txt`; fix with `isort <file> && black <file>`. The hook checks staged `*.py` files, and the `python-format` CI job checks all of them.
- `core.hooksPath` is shared by every worktree of a clone. In a checkout without Biome or isort/black installed, the hook only prints a warning for those files and lets the commit through; the CI jobs stay the gate.

## 3. Pull requests
- Use the PR template (`.github/pull_request_template.md`). Title: `<type>(<scope>): <imperative summary, ≤ 72 chars>`, type one of feat | fix | perf | refactor | docs | test | build | ci | chore | revert. A reviewer with zero context must understand what changed and why within 2 minutes without reading the diff. Fill Summary, Motivation (`Closes #n`), Changes, Design decisions & alternatives, Test plan, Results (before → after; screenshots at 390 and 1440 for UI), Risk & rollout, Security, Reviewer notes (same-head sign-off) and the Author checklist; delete other sections that do not apply, but never the sign-off block.
- Required before merge, all on the same head SHA:
  1. CI green (unit, browser shards, database integration tests), plus the hand-off test. If GitHub cannot start jobs, run the same checks locally and add commands, results, and the GitHub error to the PR.
  2. Tech Lead: OK TO MERGE.
  3. QA: PASS on the Vercel preview of that SHA.
  4. Product owner approval.
- A new commit after a sign-off needs the sign-off again (the Tech Lead may review only the diff).

## 4. Definition of done
- Every acceptance box ticked with evidence (test name, screenshot or log).
- New behaviour covered by an e2e step; changed copy updated in tests.
- No horizontal overflow at 320/375/390/1440/1920; no console errors.
- After merge: production assets match the merge commit, short release notes to the product owner, issues closed.
- The Lead Developer owns the whole round through production verification. Resolve every in-scope issue and review finding before closing the round. Record any real access or approval blocker and continue independent work.
