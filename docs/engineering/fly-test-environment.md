# Fly.io test environment (AD-104)

The test environment runs the production server (`scripts/start-server.mjs`, see
[production-server.md](production-server.md)) on Fly.io. It serves the furniture
catalogue, model files and the read-only API. It is a test environment, not production.

| Item | Value |
| --- | --- |
| App | `interior-design-test` |
| Region | `sin` (Singapore) |
| Machine | 1 × `shared-cpu-1x`, 256 MB, stops when idle (`auto_stop_machines = "stop"`) |
| Volume | `interior_data`, 1 GB, mounted at `/data` |
| Config | [`fly.toml`](../../fly.toml) at the repo root |
| Secrets | `API_ACCESS_KEYS` only (SHA-256 hashes of per-person keys, never the keys) |
| Catalogue | the **master copy** since AD-119 (2026-12-10); r5, schema 5 since 2026-12-09 (release v8) |
| Budget | US$5 a month |

## Current phase: public, key-gated (since 2026-12-09)

Public address: **https://interior-design-test.fly.dev**. Approved by the project owner
on 2026-12-09 (AD-104 proposal v3, step 3).

- Shared IPv4 and IPv6 only. Never allocate a dedicated IPv4 (US$2 a month).
- `force_https = true`. Flycast has no TLS, so `fly proxy` checks of the private address
  get a redirect now; check the public address instead.
- Every API and model request needs a per-person key (`Authorization: Bearer <key>`);
  the server stores only SHA-256 hashes in the `API_ACCESS_KEYS` secret. `/health` is exempt.
- CORS allows only the Vercel integration branch (`ALLOWED_ORIGINS` in `fly.toml`).
  Do not add local origins with `fly deploy -e`.
- Expected: `/health` 200; an API request without a key or with a wrong key 401.

Add, reissue or remove a person: they create the key on their own machine with
`node scripts/access-keys.mjs new` and send only the printed line (hash and expiry date,
90 days by default); SRE builds the full list with `access-keys.mjs update` and replaces
`API_ACCESS_KEYS` (production-server.md, "Keys: issue, list, reissue, revoke"). Never ask
for or accept the key itself, and never unset the secret: an unset gate is open.

To go private again: `fly ips release <ipv4> <ipv6>` (keep the private Flycast address)
and set `force_https = false`.

## Connect

```sh
fly proxy 15211:80 interior-design-test.flycast -a interior-design-test
curl http://127.0.0.1:15211/health          # {"ok":true}
curl -I http://127.0.0.1:15211/api/catalog-document
```

The proxy wakes a stopped machine. The first request after idle takes about 4–5 s.

## Data on the volume

| Path | Content |
| --- | --- |
| `/data/catalog.sqlite` | Catalogue database (`CATALOG_DB_PATH`) |
| `/data/models/` | Model files (`CATALOG_MODELS_DIR`) |
| `/data/request-quota.sqlite` | Request quotas (`QUOTA_DB_PATH`), created by the server |
| `/data/backups/before-migrate/` | `VACUUM INTO` copy taken by the `fly-catalog` job before each migrate (AD-119) |
| `/data/backups/before-publish/` | Copy taken before each published change set (`CATALOG_BACKUP_DIR`) |

Everything on `/data` must be owned by uid 1000 (`node`), mode 700 for directories.
Never run more than one machine: SQLite on a single volume does not replicate.

## The catalogue is the master copy (AD-119)

Since 2026-12-10 `/data/catalog.sqlite` is the one master copy of the furniture catalogue (`APP_ENV=production`,
`CATALOG_PROD_DIR=/data` in `fly.toml`). The Mac copy is no longer the master.

- **Structure** changes are catalogue migrations, `catalog/migrations/NNNN_name.sql`: numbered with no gap, additive
  only, each ending with `PRAGMA user_version = N;`. **Data** changes are change files, `catalog/changes/NNNN-name.json`
  (AD-121, dev-backend). Both go in with a pull request; they reach Fly when it is merged into `main` (AD-127).
- `scripts/check-migrations.mjs` checks the files on every pull request (`catalog-checks.yml`) and again on the push,
  against the commit before it: no number twice, no gap in catalogue migrations, no edited, renamed or deleted file
  (label `catalog-change-fix` allows editing an unpublished change file), new numbers above the highest one.
- After the push to `main` (a merge), `fly-test-deploy.yml` reads Fly (schema and published change files). When something waits, the job
  `catalog` runs in the GitHub environment **`fly-catalog`**. During early development it has no Required reviewers
  (AD-128, user decision 2026-12-11; to be reconsidered before going public, AD-026): the job starts at once and the
  person who merged or pushed (`github.actor`) is recorded on each change set and in the summary as
  「未設核准，由 gh:<login> 觸發」. If reviewers are set again (any of vic4code, mikachiu, Even-s, chrisccpai,
  cathayaids; approving your own merge allowed), the job waits for one approval and records the approver, with no
  code change. A login that is not a plain GitHub login (a bot) stops the job before anything changes. A `claude/*`
  pull request merged by `site.yml`'s automerge (with the workflow token) does not start this workflow at all, so its
  catalogue changes wait for the next merge or push to `main` by a person, and that person is recorded. Then: read Fly again → stop if Fly already runs a commit this one does not contain (an
  older or re-run job never goes back) → at least 5 × the catalogue free → back up to `/data/backups/before-migrate/`
  → deploy this commit when Fly runs another one (only if its code passed the checks in this run, or it differs from
  the running image in change files and docs only) → `catalog-migrate.mjs --allow-master` → `catalog-check.mjs` →
  `scripts/catalog/changes.mjs apply` → summary with schema, revision and the apply report.
- When this job deployed new code and the deploy or the migrate then failed, it reads the schema again: unchanged →
  it deploys the previous image back; changed → the new code stays and the run says "ask SRE". A failed apply does
  not roll the code back (files published before the failure stay published).
- While a migration waits (for an approval, when reviewers are set, or for the `catalog` job), the code deploy waits too (the new code needs the new schema). The normal
  deploy job runs only when nothing waits for a migration; it also refuses to put an older commit over a newer one.
- A push with only change files or docs skips the browser checks and the normal deploy; the `catalog` job deploys it
  (after the approval, when reviewers are set) only when Fly runs an older image whose code differs from this commit only in change files and
  docs. Such a push fails, with a message, while an earlier migration still waits, was rejected or failed: approve or
  fix that first.
- Change file names must match `NNNN-lowercase-words.json`; any other name in `catalog/changes/` stops the run.
- Each step on the machine counts as done only when the script also printed its report (`schema A → B: applied …`,
  `ok` lines from `catalog-check`, the `CATALOG_SUMMARY_END` line from `apply`), not on exit code 0 alone.
- **What the approval protects, and what not** (when reviewers are set; now there are none, so the protections are
  the backup, the free-space check, `catalog:check` and the rollback of a failed migrate). It is a "look before the catalogue changes" step for people, not a
  security wall against someone who can merge or push to `main`: before the approval, the read-only inventory
  step already runs this commit's `scripts/fly-ci.sh` and `scripts/catalog-fly-helper.mjs` on the machine, and a
  normal code push deploys new server code without approval. The run summary flags pushes that change the release
  code (workflows, `fly.toml`, `Dockerfile`, `scripts/fly-ci.sh`, `scripts/catalog*`, `server/catalog-*.js`); SRE
  should review such a pull request before it is merged (and before approving, when reviewers are set).
- The catalogue admin API stays closed: no `CATALOG_ADMIN_KEYS`, `POST /api/catalog-admin` answers 503.
- Never upload over the master or run `catalog-migrate`, `catalog-import` or `sqlite3` writes on the machine by hand.
  If it must happen (a restore), SRE backs up first and records it on the board.

Run a step on the machine the way the workflow does (as `node`, so files under `/data` stay writable by the server):

```sh
curl -fsS https://interior-design-test.fly.dev/health                     # wakes the machine
fly ssh console -a interior-design-test -q -u node -C "node --no-warnings scripts/catalog-fly-helper.mjs inventory --db /data/catalog.sqlite"
```

### Upload or replace the catalogue (restore only, SRE)

Since AD-119 this replaces the master copy: only for a restore, after a backup. The server runs as `node`, and
`fly ssh sftp` writes as root. Steps:

1. Build the catalogue locally: `node scripts/catalog-generate.mjs`.
2. Pack `catalog.sqlite` and `models/` into a tarball and record its SHA-256.
3. `fly ssh sftp shell -a interior-design-test`, then `put` the tarball to `/data/upload.tgz`.
4. `fly ssh console -a interior-design-test`, then check the hash, unpack into `/data`,
   `chown -R 1000:1000 /data`, remove the tarball.
5. `fly machine restart <id> -a interior-design-test`, then check
   `X-Catalog-Revision` on `/api/catalog-document`.

## Deploy

```sh
fly deploy -a interior-design-test     # builds the Dockerfile, rolling restart
fly status -a interior-design-test     # 1 machine, health check passing
```

Deploy only commits from `main` that passed the checks. Until PR #212 (the integration branch) is merged, `main` has
no `fly-test-deploy.yml`, so nothing deploys by itself: the AD-119 steps that must run on Fly are rehearsed with a
manual deploy of a checked `feat/3d-asset-manager` commit, and each step is approved by the user first. While a
catalogue migration is waiting (see above), do not deploy by hand: the new code expects the new schema.

Merge PR #212 (and every pull request into `main`) with **Create a merge commit**. A squash or rebase merge leaves
the commit Fly runs outside `main`, and the first `main` run then stops with "does not contain" and changes
nothing; SRE then deploys that `main` commit by hand once (with the user's approval) and later runs pass again.

Automatic (AD-118, AD-127): every push to `main` (a merged pull request, or a direct push by anyone with write
access) runs `.github/workflows/fly-test-deploy.yml`; pushes to `feat/3d-asset-manager` no longer do. It runs the
same checks as `site.yml` (unit, build, six browser shards, Postgres server tests); only when all pass does it run
`flyctl deploy --remote-only --image-label <short commit>`, then checks `/health` and that the machine runs that image.
One deploy at a time; a newer push replaces a waiting one. The token is `FLY_API_TOKEN`, a deploy token for this app
only, kept as a secret of the GitHub environments `fly-test` and `fly-catalog` (deployment branches:
`main` only; `fly-catalog` has no Required reviewers during early development, AD-128). Without it the Fly jobs are
skipped and the
run stays green. The code deploy and the catalogue job share one concurrency group, so they never touch Fly at once.

Roll back to an earlier commit (a failed deploy keeps the previous release by itself). First check the schema with the
inventory command above: if it is higher than the schema of the commit you go back to, the old code would refuse
catalogue writes; restore the before-migrate backup first (SRE).

```sh
fly releases -a interior-design-test                                         # image tag = short commit
fly deploy -a interior-design-test --image registry.fly.io/interior-design-test:<commit>
```

## Backup and restore

A daily job copies both SQLite files with `VACUUM INTO` on the machine, downloads
them, runs `PRAGMA integrity_check`, writes SHA-256 sums and keeps the latest 14 copies.
It also pulls new files from `/data/backups/before-migrate/` and `/data/backups/before-publish/` (only adds, never
deletes) and warns when the volume is more than 70% full.
The model files are not backed up: they are rebuilt from the catalogue source.

Restore:

1. Check `SHA256SUMS` and `integrity_check` of the copy.
2. Try it locally: `CATALOG_DB_PATH=<copy>/catalog.sqlite node scripts/start-server.mjs`
   and check `X-Catalog-Revision`.
3. Upload it as in "Upload or replace the catalogue".

## Cost

Fly prices for `sin`, checked 2026-12-04 at <https://fly.io/docs/about/pricing/>:

| Item | Monthly cost if always on |
| --- | --- |
| Machine, shared-cpu-1x 256 MB | US$2.78 |
| Volume, 1 GB | US$0.15 |
| Shared IPv4 and IPv6 | free |
| Egress (Asia Pacific) | US$0.04 per GB |
| **Total, before egress** | **US$2.93** |

The machine stops when idle, so the real cost is lower. A daily check estimates the
worst-case monthly cost from the app's machines, volumes and addresses. It alerts at
US$3.50 and stops the machines at US$4.50.

## Measured (2026-12-04, deploy of a8aad12)

Historical: the catalogue was r4 then. It is r5 since 2026-12-09 (release v8).

| Check | Result |
| --- | --- |
| `/health` | 200 `{"ok":true}` |
| `/api/ai-status` | `{"live":false,"projects":false}` |
| `/api/catalog-document` | 200, revision r4, 242 KB |
| Model texture | 200 |
| `POST /api/catalog-admin` | 503 (no admin keys) |
| CORS, allowed origin | echoed |
| CORS, other origin | no `Access-Control-Allow-Origin` |
| Server memory (RSS) | 74 MB of 210 MB |
| Cold start (stopped → first `/health`) | 4.4 s |
| Warm `/health` through the proxy | 0.3 s |
| Backup → local restore | integrity ok, revision r4 |
