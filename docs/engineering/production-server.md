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
| `DATABASE_URL` | Optional. Absent: `ai-status.projects=false`, project API unavailable, local drafts continue. Present: projects are enabled only with `PROJECT_STORAGE_ENABLED=1`; existing handlers report database errors normally. No automatic migration at startup. |
| `PROJECT_STORAGE_ENABLED` | Off unless exactly `1`. Off: the project routes answer `503 db_unavailable` and `ai-status.projects=false`, even with `DATABASE_URL`. Turn-on checklist: the per-IP project creation limit exists, and a write counter is configured. This server counts `room-edit` writes in the quota file (`QUOTA_DB_PATH`); on Vercel, Upstash must be configured (`UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`), or every `room-edit` write answers `503 db_unavailable` because its 120-per-minute counter fails closed ([backend API](backend-api.md#project-storage-switch-project_storage_enabled)). |
| `ALLOWED_ORIGINS` | Existing API CORS allowlist; with the gate on, exact browser origins allowed on every API, including catalogue/model responses. |
| `API_ACCESS_KEYS` | Optional standalone gate: runtime JSON of per-person SHA-256 hashes. Unset preserves current behavior; invalid settings fail startup. See below. |

Do not set `VERCEL` or `VERCEL_ENV` on this server: startup rejects them, avoiding Vercel lifecycle hooks and the preview-only in-memory generative quota path. Existing AI feature/provider environment variables still apply. No provider keys are built into the image. AI report logs use the existing sentence-free stdout backend, rather than the development JSONL files. Supply secrets at runtime; never put them in the repo, image build arguments or deployment examples.

## Optional per-person API access gate (AD-106)

Only the standalone `npm start` entry installs this gate. Set `API_ACCESS_KEYS` to a JSON object of operator labels and **lowercase SHA-256 hex hashes**, in the same format as `CATALOG_ADMIN_KEYS`:

```text
API_ACCESS_KEYS={"person-a":"<64 lowercase hex characters>","person-b":"<another unique SHA-256 hash>"}
```

Unset means the existing behavior, including public catalogue CORS, is unchanged. A present empty/malformed setting, non-hash value or duplicate hash stops startup with a generic configuration error; it never silently disables protection or echoes the setting. The development entry (including 5181) and individual Vercel functions do not install the gate, even if that variable exists in their environment. Do not put actual keys, hashes identifying real people, or secret settings in this public repo, image build arguments or frontend builds.

Each person runs the existing catalogue-admin key-generation command **on their own computer**:

```sh
node -e "const k=require('crypto').randomBytes(32).toString('base64url');console.log(k, require('crypto').createHash('sha256').update(k).digest('hex'))"
```

The first output is their private key; keep it locally and enter it only into the approved frontend. Send **only the second output, the hash**, and an agreed operator label to SRE. SRE supplies the hash mapping through the deployment's runtime secret configuration; this implementation task does not set any real secret or create cloud resources. Generate a different key per person. To revoke one person, remove only their entry and restart/redeploy the process with the changed environment. There are no server-side access sessions to invalidate: subsequent requests require a currently configured hash. Rotate a key by replacing its hash and restarting.

All `/api/*` requests, including aliases, catalogue documents, textures, models, unknown API routes and trailing slashes, require:

```http
Authorization: Bearer <personal access key>
```

Keys use 32–128 base64url characters. The server hashes the supplied key, compares the fixed-size digest against every configured digest with `timingSafeEqual`, and never logs the key or returns the matching label. Missing, malformed and incorrect keys get the same `401`, `WWW-Authenticate: Bearer` and JSON body:

```json
{"error":{"code":"unauthorized","message":"API access is required."}}
```

`/health` remains unauthenticated. Static files outside `/api/*` are outside this gate. Authorized calls retain the underlying API's own validation, owner/admin permissions and disabled-feature responses; a gate key does not grant catalogue administration or project ownership.

With the gate enabled, `ALLOWED_ORIGINS` is an exact browser-origin allowlist for **every** API, including the three catalogue routes that otherwise return `*`. An allowed origin receives that exact origin; an unlisted origin is rejected, and a non-browser client without Origin can use a valid key. An empty allowlist enables only clients without Origin. All gated API responses use `Cache-Control: private, no-store` and `Vary: Origin, Authorization`, overriding catalogue/model public or immutable cache directives, including errors and 304 responses. This avoids a shared cache serving protected bytes to a different visitor.

Browsers omit credentials on CORS preflight. The sole API authentication exception is a well-formed OPTIONS request from an allowed origin, with a supported requested method and `authorization` in its requested headers. It receives an empty `204`, never catalogue data; the following real request still needs a valid key. Unsupported origins/methods/headers receive `403`; bare OPTIONS without a preflight request remains authenticated. Allowed request headers include authorization, content-type, if-none-match, x-project-owner-key and x-catalog-admin-key. No cookies or credentialed CORS are enabled.

### Independent owner and administration credentials

When the gate is enabled, `Authorization` contains **only** the personal gate key. Existing inner permissions remain separate:

| Route | Inner credential header (raw key, without `Bearer`) |
| --- | --- |
| `/api/projects`, `/api/room-edit`, `/api/room-history`, `/api/photo-render` | `X-Project-Owner-Key` |
| `/api/catalog-admin` | `X-Catalog-Admin-Key` |

After gate authentication, the standalone entry removes the gate Bearer and both inner headers, then forwards only the appropriate inner key as the original Bearer to that route. An omitted inner key stays omitted, preserving the handler's existing missing-credential policy (including project share-link behavior); an invalid inner key receives the handler's original rejection. Other routes receive neither credential. A configured gate key, including a different person's gate key, is rejected if reused as an inner key. Project creation still takes its original `ownerKey` body field, and also rejects a configured gate key there. A gate key must never become project ownership or admin authority.

When the gate is unset, the original Bearer and body contracts are untouched. Photo rendering continues to use the same project-owner credential as before, and its existing feature flags and origin restrictions still apply. AD-107 supplies these distinct headers only for a backend whose gate is enabled. OPTIONS permits both new header names. No additional photo-render credential type is introduced.

## Catalogue read contention

Read-only connections opened through `server/catalog-db.js`'s `openCatalog()` set `PRAGMA busy_timeout = 2000`. Separate processes may briefly contend while opening/closing the same WAL database or checkpointing it, even when the request itself only reads. Readers wait up to two seconds for a transient lock instead of immediately returning `SQLITE_BUSY`/503. Longer contention still fails through the existing API error handling. This does not change the schema, write the catalogue or retry a whole API operation. The PRAGMA works with the container's Node 22 SQLite API.

`test/server/catalog-concurrency.test.mjs` verifies a short externally held lock and four independent processes opening, reading and closing the same disposable WAL catalogue 3,000 times each. It uses no production catalogue.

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

`test/server/production-server.test.mjs` compares every API filename and public rewrite against the development server (GET, OPTIONS, malformed POST and parsed JSON POST), checks alias query handling, tests missing/defined `DATABASE_URL`, durable quota expiry/reopen, fail-closed behavior, a process restart, forwarding/body limits and SIGTERM during an active response. `test/server/api-access.test.mjs` additionally covers every protected route and alias, uniform denials, hash-only configuration and revocation, credential-free preflight, catalogue/model CORS and private caching, owner/admin credential separation (including real PostgreSQL project reads), and refusal to reuse a gate key as an inner credential. Existing API/server tests keep their expectations. Run the full server suite against a disposable local PostgreSQL instance, unit tests and the browser suites against this entry before handoff.

Node HTTP lifecycle reference: https://nodejs.org/docs/latest-v22.x/api/http.html#serverclosecallback
SQLite API reference: https://nodejs.org/docs/latest-v22.x/api/sqlite.html
