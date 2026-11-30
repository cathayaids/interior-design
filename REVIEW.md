# Review guide (follows ~/OpenBot/Shared/REVIEW-RULES.md)

## What counts as a failure (Important)
- A user flow breaks or dead-ends: entry → style deck → result card → 3D → editor → drawings → handover, or 我的空間 reopen.
- Data loss or mix-up in drafts: one room's edits, colourways or quote ticks reaching another room; an edit lost on reload or in a second tab; wrong 上次編輯 time.
- A demo sends anything out (sign-in, payment, handover) or asks for a real account.
- Horizontal overflow, or a main action off-screen or covered, at 320/375/390/768/1440/1920; console errors.
- An off-spec colour, radius or weight in `oak.css` (the unit test fails).
- Copy that contradicts the flow, or user text in a language other than Traditional Chinese.
- Missing evidence: a changed behaviour without an e2e step, or a PR without commands, results and screenshots.

## Paths that need no review
`dist/`, `node_modules/`, `.data/`, `docs/proposal/`, `prototype/wireframe/imagery/` (images only), and generated thumbnails under `catalog/`.

## High-risk paths (the product owner reads the risk note before merge)
- `.github/workflows/`, `vercel.json`, `scripts/build-site.sh`: CI and deploy.
- `db/migrations/`, `server/db.js`, `server/rooms-sql.js`: database.
- `server/design-quota.js`, `api/*`: paid AI calls, quotas and keys.
- Anything about sign-in, accounts, payment or checkout (`signupPage`, `checkoutPage`, `claimHomes` in `oak.js`).
- Code that deletes stored data (`draftStore` discard and expiry, `pruneHomeThumbs`).

## Risk levels
| Level | Examples | Needs |
|---|---|---|
| Low | Copy, styles, docs, tests | Tech Lead OK + QA PASS; the user sees the release notes |
| Medium | Features and bug fixes in `oak.js` | Tech Lead OK + QA PASS + user agrees to merge |
| High | The paths above | All of Medium, plus the user has read the risk note |

## Review shape
- Tag each finding Important / Nit / Pre-existing, with file:line and the trigger. Give the count first, or say "no issues".
- Pre-existing problems go into one issue and do not block the PR.
- At most three rounds. From round two, review only the new diff.
- Any new commit voids earlier OK and PASS. They are given again for the new head SHA.
