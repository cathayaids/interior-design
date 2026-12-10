## Issues
Closes #

## What users get
-

## Risk level
Low / Medium / High: why (see REVIEW.md). For High, add the risk note the product owner must read.

## How it was verified before opening (commands and results)
- [ ] Unit tests:
- [ ] Visual spec check:
- [ ] flow.e2e, all five shards:
- [ ] s5-handover:
- [ ] Screenshots 390 / 1440:
- [ ] Fresh-context diff read:
CI unavailable? Say so and paste the local results of the same commands.

## Furniture catalogue (only when this changes catalog/migrations or catalog/changes)
- [ ] Migrations only add (tables, nullable or defaulted columns, indexes); code that reads a new column still works before the migration runs (docs/engineering/catalog-changes.md §2)
- [ ] `npm run catalog:changes -- check` passes; the before / after in the summary is what was intended
- [ ] catalog/fixtures/catalog.sql untouched (unless this is a catalog-fixture-refresh pull request)

## How to roll back
Revert this merge commit, or use Vercel Instant Rollback to the previous production deployment.

## Sign-off (same head SHA)
- [ ] Tech Lead: OK TO MERGE (head: )
- [ ] QA: PASS on preview (head: )
- [ ] Product owner approved
