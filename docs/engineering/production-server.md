# Standalone API server (AD-096)

The selected target is one Fly.io Machine in Singapore (`sin`) with one persistent volume for the catalogue SQLite file, model files and request quotas. PostgreSQL, when enabled later, uses Neon in Singapore. This replaces AD-056's colleague-server deployment. This change creates no cloud resources and does not deploy anything.

`npm start` runs `scripts/start-server.mjs`. The same HTTP adapter as the development server dispatches every `api/*.js` handler, including aliases in `vercel.json` (`catalog-document`, `catalog-asset`, `room-history`) and trailing slashes. The handlers, Vercel configuration and function count remain compatible with the existing Vercel deployment. Static files are served from `dist/` on the same origin; the API's existing CORS rules still apply to separate frontend origins.

## Configuration

| Variable | Standalone behavior |
| --- | --- |
| `CATALOG_DB_PATH` | Required absolute path to an existing SQLite catalogue; no seed fallback. Mount the volume here. |
| `CATALOG_MODELS_DIR` | Catalogue model directory; defaults to `models` beside the database. Set explicitly on Fly. |
| `APP_ENV` | Defaults to `production`; `preview` can read a preview copy but cannot read the master path. |
| `QUOTA_DB_PATH` | Absolute writable SQLite path; defaults to `request-quota.sqlite` beside the catalogue. Must be separate from the catalogue and on the persistent volume. |
| `PORT` / `HOST` | Defaults `8080` / `0.0.0.0`; port `0` chooses a free port for local tests. |
| `STATIC_DIR` | Defaults to `dist`, relative to the working directory. |
| `MAX_BODY_BYTES` | Legacy JSON buffering limit, default 20 MiB. Stream-reading handlers retain their existing bounded body readers. |
| `SHUTDOWN_TIMEOUT_MS` | Graceful drain deadline, default 30000; set Fly's kill timeout longer than this. |
| `TRUST_FLY_PROXY` | Set `1` only behind Fly Proxy, with no directly exposed app port: replace `X-Forwarded-For` with Fly's `Fly-Client-IP`. Otherwise use the socket address and ignore forwarded headers. |
| `DATABASE_URL` | Optional. Absent: `ai-status.projects=false`, project API unavailable, local drafts continue. Present: projects enabled, existing handlers report database errors normally. No automatic migration at startup. |
| `ALLOWED_ORIGINS` | Existing API CORS allowlist, required for a frontend on another origin. |

Do not set `VERCEL` or `VERCEL_ENV` on this server: startup rejects them, avoiding Vercel lifecycle hooks and the preview-only in-memory generative quota path. Existing AI feature/provider environment variables still apply. No provider keys are built into the image. AI report logs use the existing sentence-free stdout backend, rather than the development JSONL files. Supply secrets at runtime; never put them in the repo, image build arguments or deployment examples.

## Quotas and shutdown

The standalone entry installs a SQLite quota backend for all `reserveAiRequest`/`reserveWithCount` calls. A single upsert atomically checks and increments each counter. Rolling windows retain their first-request expiry, and calendar-day counters use Taiwan dates. Expired rows are purged at most hourly. Storage failures fail closed (`unavailable`); counters survive process/container restarts. The file is mode 0600, uses WAL, and is separate from the read-only catalogue. The application must have write access to the directory for SQLite journal files.

Existing short per-instance minute burst windows remain in memory. This is acceptable only as an additional burst guard: the durable per-client hourly and global daily quotas still bound paid use after cold starts. Startup rejects the preview environment that would bypass durable generative quotas. This implementation is for the agreed **single machine and volume**; do not scale to multiple machines with independent volumes. A distributed deployment requires shared quota storage instead.

On SIGTERM/SIGINT the server stops accepting new connections, drains active HTTP responses, then closes the PostgreSQL pool and quota database. At the deadline it closes remaining connections and exits with failure, so stalled requests cannot prevent a machine from stopping. Long model calls may be interrupted at that deadline; configure the grace/kill timeouts accordingly. `/health` returns a no-store JSON `{ok:true}` only while serving and able to open the catalogue read-only; it is a liveness/catalogue check, not a PostgreSQL/provider availability guarantee.

## Local container rehearsal

Use a consistent backup of the preview catalogue (SQLite backup API or CLI), not a plain copy of a live WAL database. Copy model files into a new rehearsal directory. Never mount the master catalogue for a rehearsal. Example paths below are placeholders; create a rehearsal copy first.

```sh
docker build -t interior-design-api:local .
docker run --rm --name interior-api-local -p 127.0.0.1:5188:8080 \
  --mount type=bind,src=/absolute/rehearsal-data,dst=/data \
  -e APP_ENV=preview \
  interior-design-api:local
curl --fail http://127.0.0.1:5188/health
curl --fail http://127.0.0.1:5188/api/ai-status
curl --fail http://127.0.0.1:5188/api/catalog-document
docker stop --time 35 interior-api-local
```

The directory must contain `catalog.sqlite` and `models/` and be writable by the image's `node` user (uid 1000); do not run as root to hide volume permission problems. The image defaults to `/data/catalog.sqlite`, `/data/models`, and `/data/request-quota.sqlite`. It builds the static site from source, runs Node 22 as a non-root user and includes a health check and SIGTERM stop signal. The build context excludes local databases, environment files, logs, dependencies and git metadata. No volume is provisioned by the Dockerfile.

Fly deployment, TLS/domain setup, catalogue/model transfer, volume backups and a real cold-start rehearsal belong to the SRE deployment card. Keep one machine, mount `/data`, set the region to `sin`, enable automatic stop/start and set minimum running machines to zero there. Do not configure cloud resources from this preparation card.

## Verification

`test/server/production-server.test.mjs` compares every API filename and public rewrite against the development server (GET, OPTIONS, malformed POST and parsed JSON POST), checks alias query handling, tests missing/defined `DATABASE_URL`, durable quota expiry/reopen, fail-closed behavior, a process restart, forwarding/body limits and SIGTERM during an active response. Existing API/server tests keep their expectations. Run the full server suite against a disposable local PostgreSQL instance, unit tests and the browser suites against this entry before handoff.

Node HTTP lifecycle reference: https://nodejs.org/docs/latest-v22.x/api/http.html#serverclosecallback
SQLite API reference: https://nodejs.org/docs/latest-v22.x/api/sqlite.html
