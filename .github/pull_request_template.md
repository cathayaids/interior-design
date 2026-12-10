<!--
PR title: <type>(<scope>): <imperative summary, ≤ 72 chars>
  e.g. feat(retrieval): add hybrid BM25 + vector reranker
  types: feat | fix | perf | refactor | docs | test | build | ci | chore | revert

Guiding principle: a reviewer with zero context should understand
WHAT changed and WHY within 2 minutes, without reading the diff.
Delete any section that does not apply — don't leave "N/A" noise.
-->

## Summary

<!-- 1–3 sentences. What does this PR do, in plain language? -->

## Motivation

<!-- Why is this change needed? What problem, incident, or user need does it address?
     Link the source of truth instead of restating it. -->

Closes #
Related: <!-- design doc / RFC / ticket / incident link -->

## Changes

<!-- Key changes, grouped logically. Focus on intent, not a file-by-file list. -->

-
-

## Design decisions & alternatives

<!-- What trade-offs did you make? What did you consider and reject, and why?
     This is the section reviewers value most — and the one most often skipped. -->

## Test plan

<!-- How did you verify this works? Be specific enough that a reviewer can reproduce it. -->

- [ ] Unit tests added / updated
- [ ] Integration / e2e tests
- [ ] Manual verification:

```
# commands run, inputs used, and observed results
```

## Furniture catalogue (only when this changes catalog/migrations or catalog/changes)

- [ ] Migrations only add (tables, nullable or defaulted columns, indexes); code that reads a new column still works before the migration runs (docs/engineering/catalog-changes.md §2)
- [ ] `npm run catalog:changes -- check` passes; the before / after in the summary is what was intended
- [ ] catalog/fixtures/catalog.sql untouched (unless this is a catalog-fixture-refresh pull request)

## Results / evidence

<!-- Benchmarks, eval metrics (before → after), screenshots, logs.
     For ML/LLM changes: dataset, metric, baseline vs. new, sample size.
     UI changes: screenshots at 390 and 1440. -->

| Metric | Before | After |
|--------|--------|-------|
|        |        |       |

## Risk & rollout

- **Risk level:** Low / Medium / High (High = auth, billing, DB migration, CI/deploy config, auto-update, data deletion; see `REVIEW.md`). For High, add the risk note the product owner must read.
- **How it was verified before the PR:** <!-- runnable proof: tests, build, screenshots vs design, real flow -->
- **How to revert:** <!-- e.g. Vercel Instant Rollback, git revert <sha>; any step that cannot be undone -->
- **Blast radius:** <!-- who/what is affected if this goes wrong -->
- **Backward compatibility:** <!-- breaking API, schema, config, or prompt changes? -->
- **Rollout:** <!-- feature flag, staged %, migration order -->
- **Rollback plan:** <!-- how to revert safely; any data migration that can't be undone? -->

## Security, privacy & compliance

<!-- Required for anything touching customer data, PII, auth, secrets, or model inputs/outputs. -->

- [ ] No secrets, credentials, or PII in code, logs, or test fixtures
- [ ] Data access follows least privilege
- [ ] Reviewed against applicable regulatory / internal governance requirements

## Reviewer notes

<!-- Where should reviewers focus? Anything intentionally out of scope or deferred to a follow-up PR? -->

Sign-off (same head SHA):
- [ ] Tech Lead: OK TO MERGE (head: )
- [ ] QA: PASS on preview (head: )
- [ ] Product owner approved

---

### Author checklist

- [ ] PR is small and focused on one logical change (split if > ~400 lines of non-generated diff)
- [ ] Self-reviewed the diff
- [ ] CI is green
- [ ] Docs / README / runbook updated where behavior changed
- [ ] Observability added (logs, metrics, alerts) for new code paths
