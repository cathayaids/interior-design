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

Add or remove a person: they create the key on their own machine and send only the
hash (production-server.md); update `API_ACCESS_KEYS` with the full list. Never ask for
or accept the key itself.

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

Everything on `/data` must be owned by uid 1000 (`node`), mode 700 for directories.
Never run more than one machine: SQLite on a single volume does not replicate.

### Upload or replace the catalogue

The server runs as `node`, and `fly ssh sftp` writes as root. Steps:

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

Deploy only commits from `feat/3d-asset-manager` that passed the integration checks.

Automatic (AD-118): every push to `feat/3d-asset-manager` runs `.github/workflows/fly-test-deploy.yml`. It runs the
same checks as `site.yml` (unit, build, six browser shards, Postgres server tests); only when all pass does it run
`flyctl deploy --remote-only --image-label <short commit>`, then checks `/health` and that the machine runs that image.
One deploy at a time; a newer push replaces a waiting one. The token is `FLY_API_TOKEN`, a deploy token for this app
only, kept as a secret of the GitHub environment `fly-test` (deployment branches: `feat/3d-asset-manager` only).
Without it the deploy step is skipped and the run stays green.

Roll back to an earlier commit (a failed deploy keeps the previous release by itself):

```sh
fly releases -a interior-design-test                                         # image tag = short commit
fly deploy -a interior-design-test --image registry.fly.io/interior-design-test:<commit>
```

## Backup and restore

A daily job copies both SQLite files with `VACUUM INTO` on the machine, downloads
them, runs `PRAGMA integrity_check`, writes SHA-256 sums and keeps the latest 14 copies.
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
