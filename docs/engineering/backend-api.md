# Backend API contract (v1)

## Current deployment decision (AD-096)

The backend target is now one Fly.io Machine in Singapore with a persistent catalogue/model volume; future PostgreSQL uses Neon Singapore. AD-056 is cancelled. See [Standalone API server](production-server.md) for the executable entry, configuration, persistent quotas, shutdown and local container rehearsal. The older colleague-server procedures below are historical, not the current deployment instructions.

Status: agreed contract for the AI room-editing backend, 2026-11-25. The design rationale lives in the team's backend design note. The schema is in [`db/migrations/`](../../db/migrations), and the SQL behind the endpoints is in [`server/rooms-sql.js`](../../server/rooms-sql.js).

## Decisions this contract encodes

| Topic | Decision |
| --- | --- |
| Hosting | One Fly.io Machine in Singapore with a persistent catalogue/model volume; future PostgreSQL uses Neon Singapore. See [Standalone API server](production-server.md). Existing Vercel handlers remain supported for the colleague deployment. |
| Ownership | Projects have no accounts. The browser generates an **owner key**: 32 random bytes in base64url, 43 characters. It is kept in `localStorage` and sent as `Authorization: Bearer <ownerKey>`. The server stores only `sha256(ownerKey)`. |
| Read-only sharing | A separate share token (`?t=`), which can only read. |
| Undo | Undo is **project-wide**: it reverts the newest edit in any room. It writes a new version and never rewrites history. |
| Migration | Only the current state of each local project is uploaded. The local undo history is not migrated, and Fast Route is out of scope. |
| AI sentences | Kept for 30 days (`AI_SENTENCE_RETENTION_DAYS`), then erased. Cost, token and latency rows are kept. |
| Original files | Never stored, not even imported plans. Only their SHA-256 is kept. |

## Conventions

- JSON in and out, `content-type: application/json; charset=utf-8`, `cache-control: no-store`.
- Project POST requires an `Origin` matching `Host`. Project GET may omit `Origin`, and a supplied value must match `Host`. Both reject cross-site requests.
  The project routes (`projects`, `room-edit`, `room-history`) and `ai-status` also accept the origins listed in
  `ALLOWED_ORIGINS`; see [Allowed origins](#allowed-origins-shared-api).
- Routes are flat files under `api/`, so `scripts/dev-server.mjs` serves them unchanged. Ids go in the query string or the body.
- Limits:
  - request body ≤ 256 KB
  - ≤ 30 rooms per project
  - ≤ 20 commands per apply
  - sentence ≤ 500 characters
  - RoomState ≤ 64 KB
  - sketch ≤ 200 KB
  - HomeModel ≤ 512 KB
- A wrong owner key answers **404**, the same as a project that does not exist, so ids cannot be probed.

### Errors

```json
{ "error": { "code": "version_conflict", "message": "這個房間剛在別的分頁改過，請重新整理。" }, "currentVersion": 13 }
```

`message` is safe to show the homeowner. It never contains internals.

| HTTP | `code` | When |
| --- | --- | --- |
| 400 | `invalid_request` | A field is missing or has the wrong type or format. |
| 401 | `unauthorized` | No `Authorization` header on an owner endpoint. |
| 403 | `forbidden` | The `Origin` does not match, or a share token tries to write. |
| 404 | `not_found` | Unknown project or room, or a wrong key. |
| 409 | `version_conflict` | `baseVersion` is not the current version. `currentVersion` is a hint: re-read before retrying. |
| 409 | `nothing_to_undo` / `nothing_to_redo` | There is nothing to undo or redo. |
| 409 | `already_imported` | The same `importId` was used with a different owner key. |
| 409 | `operation_id_reused` | A room-edit `operationId` was already used for a different request. |
| 413 | `too_large` | A limit above was exceeded. |
| 422 | `no_valid_commands` | No command passed validation. `results` lists the reasons. |
| 422 | `invalid_home` | `checkHome` failed. `issues` lists them. |
| 422 | `furniture_outside` | A room state places furniture more than half outside its room. `pieces` lists them (see [Furniture outside the room](#furniture-outside-the-room)). |
| 429 | `busy` | AI per-minute or daily quota, or the write rate limit. Sent with `Retry-After`. |
| 503 | `ai_unavailable` | `reason` is one of `nokey`, `off`, `unavailable`, `credits`, `unreachable`. These are the existing `edit-room` reasons, so the page's `FALLBACK_REASONS` keep working. |
| 503 | `db_unavailable` | Project storage is switched off (`PROJECT_STORAGE_ENABLED` is not `1`), the database is not configured or not reachable, or `room-edit` has no write counter. |
| 502 / 504 | `ai_failed` / `ai_timeout` | The model failed, returned a bad format, or timed out. |
| 500 | `internal` | Anything else. Logged on the server, not described in the response. |

### Project storage switch (`PROJECT_STORAGE_ENABLED`)

The project routes (`projects`, `room-edit`, `room-history`) are off unless `PROJECT_STORAGE_ENABLED` is exactly `1`, even when `DATABASE_URL` is set.
- Off: those routes answer `503 db_unavailable` after the origin check, and `GET /api/ai-status` answers `projects: false`. The page keeps its drafts in this browser and makes no project calls.
- On: `ai-status` answers `projects: true` when `DATABASE_URL` is also set.
- Keep it off in every deployment until the per-IP creation limit below is built. Without that limit, any client can create projects and sketches without bound, and `room_sketches` rows are never deleted.
- On Vercel, also configure Upstash (`UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`) before turning it on. `room-edit` counts writes on the Upstash counter there and has no PostgreSQL fallback, so without Upstash every edit answers `503 db_unavailable` (fail closed, see [`api/room-edit.js`](#apiroom-editjs-apply-undo-redo-resize)). The dev and standalone servers use their local counter instead.

Rate limits (planned, not enforced yet by `api/projects.js`):
- 20 project creations or imports per IP per hour. Required before `PROJECT_STORAGE_ENABLED=1` anywhere public.
- 120 writes per project per minute.
- The AI quota is unchanged: 12 per minute and 200 per day. It runs on the Upstash counter in `server/design-quota.js`. See [Rate limits on the team server](#rate-limits-on-the-team-server).

### Allowed origins (shared API)

Added 2026-12-02 (AD-004). A teammate's server exposes one API through a tunnel, and each teammate's local editor
(for example `http://127.0.0.1:5182`) calls it. Those pages are another origin, and often another site.

- `ALLOWED_ORIGINS` is a comma-separated list of exact origins: scheme, host and port, with no path, no trailing slash
  and no wildcard. For example: `ALLOWED_ORIGINS=http://127.0.0.1:5182,http://localhost:5182`.
  - An entry that is not exactly an `http(s)` origin is ignored and logged when the server starts.
  - Unset or empty (the default): only the same host passes, exactly as before.
- A listed `Origin` passes the origin check on GET and POST, even when `Sec-Fetch-Site` is `cross-site`. Any other
  origin keeps the strict same-host check, and is 403.
- CORS: answers to a listed origin carry `Access-Control-Allow-Origin: <that origin>` and `Vary: Origin`, and expose
  `X-Api-Version`, `X-Catalog-Version` and `Retry-After`.
  - A preflight (`OPTIONS`) from a listed origin answers 204 and allows the route's methods and the `Authorization`
    and `Content-Type` headers.
  - Any other preflight answers 403 with no CORS headers.
  - No credentials or cookies are involved: the owner key travels in `Authorization`.
- **This relaxes a security check.** A page on a listed origin can read and write any project whose owner key it holds.
  - List only origins you control. `127.0.0.1:<port>` means "whatever runs on that port on the visitor's own
    machine", so only list ports your editor really uses.
  - The owner key, the share token, the version checks and the write limits still apply.
  - The AI and other legacy routes (`edit-room`, `design-proposal`, `read-plan`, `edit-log`, `curate-space`) stay
    same-origin only.

## Endpoints

### `api/projects.js`

**`POST /api/projects`**: create a project, or import a local one.

```json
{ "ownerKey": "<43 chars>", "importId": "<uuid, imports only>", "name": "新家 3",
  "meta": { "style": 0, "page": "edit" },
  "rooms": [ { "key": "living", "space": "客廳", "name": "客廳",
               "geometry": { "w": 5.62, "d": 4.71, "h": 2.8, "windowType": "落地窗" },
               "state": { "v": 1, "positions": {} },
               "sketches": { "3": "data:image/png;base64,…" } } ],
  "home": { "schema": "homemodel/1", "…": "optional; omitted → the server stores homeFromLegacy(rooms)" },
  "clientBuild": "867bc5c" }
```

- `201 { project: { id, name, metaVersion, catalogVersion, homeVersion }, rooms: [{ key, version }], dropped: [], adjusted: [] }`
- Retrying an import with the same `importId` and the same key returns `200` with the original response body. The import receipt is written with the project and its rooms.
- `dropped` lists catalogue items that no longer exist and were removed during normalisation.
- `adjusted` lists furniture the server pulled back inside its room: `[{ room, id, from: { x, z }, to: { x, z } }]`.
- Optional body fields for furniture outside the room: `removeOutside: [{ room, id }]` and `clampOutside: true`. See below.

#### Furniture outside the room

Decided by the user on 2026-12-01 (AD-004). Every write of a room state runs `fitRoomState` (`server/furniture-fit.js`):
`POST /api/projects` and every `room-edit` action (apply, undo, redo, resize). `home-confirm` must run it too when it
ships. Each of these takes `removeOutside` and `clampOutside` and answers `adjusted` the same way.

- The footprint of each placed piece comes from the editor's own layout engine: catalogue size, variant, resize and
  rotation. It is compared with the room rectangle `geometry.w × geometry.d`, in room-centred metres.
  A piece turned by any angle is measured by its real area, not its bounding box.
- Checked pieces:
  - every `positions` key that names a piece in the room;
  - `own` and `added` pieces that carry their own `x`/`z`.
  Keys of removed pieces, or of pieces the room does not have, are ignored, as the editor ignores them.
- **No part outside**: unchanged.
- **At most half of the footprint outside** (exactly half included): the centre is clamped so the piece sits inside,
  the same clamp the editor applies when it draws. The state is written and the piece is listed in `adjusted`.
- **More than half outside**: nothing is written for the whole request. The answer is
  `422 { error: { code: 'furniture_outside', message }, pieces: [{ room, id, label, outsideRatio, removable }] }`.
  `outsideRatio` is 0–1, rounded to 0.001. The page asks the homeowner whether to delete these pieces, then sends the
  same request again with one of:
  - `removeOutside: [{ room, id }]`: these pieces are deleted (generated pieces go to `removed`; `own`/`added` entries
    and their sketches are dropped). Every other piece still follows the rule.
    - An entry that names no room in the request, no such piece, a piece that is not more than half outside, or a piece
      with `removable: false` makes the request `400 invalid_request`, without writes.
    - `removeOutside` takes `{ room, id }` pairs, not bare ids, because piece keys such as `sofa` repeat across rooms.
  - `clampOutside: true`: every piece that is more than half outside is clamped back in and listed in `adjusted`.
  Both may be sent together: the named pieces are deleted, the rest are clamped.
- A room made smaller after it was furnished keeps the old positions: the editor does not clear them, and
  `oak.js` `needsReplacing` only lists them. Such a room follows the same rule. The first save may answer 422.
  After the homeowner chooses, the save goes through.
- Positions are metres, rounded to 1 mm like the edit commands.

**`GET /api/projects?id=`**: read a project. Send `Bearer` as the owner, or `&t=<shareToken>` for read-only.

```json
{ "project": { "id": "p_…", "name": "新家 3", "meta": {}, "metaVersion": 4, "catalogVersion": "c9f1…", "homeVersion": 2, "readOnly": false },
  "rooms": [ { "key": "living", "space": "客廳", "name": "客廳", "geometry": {}, "frame": null, "state": {}, "version": 12, "updatedAt": "…" } ],
  "undo": { "eventId": 881, "room": "living", "label": "沙發已移動" }, "redo": null }
```

**`PATCH /api/projects?id=`**
- Body: `{ baseMetaVersion, name?, meta? }`.
- Answers `200 { metaVersion }` or `409 version_conflict`.

**`DELETE /api/projects?id=`**
- Deletes the project, its rooms, events, sketches and HomeModel versions.
- Its AI rows lose their `project_id` and sentence.
- Answers `204`.

**HomeModel** (`?id=&action=…`):

| Request | Body | Response |
| --- | --- | --- |
| `GET ?id=&home=draft\|confirmed\|<n>` | — | `{ version, status, model }` |
| `POST ?id=&action=home-draft` | `{ baseVersion, model }` | `{ version }`. Only the newest 5 drafts are kept. |
| `POST ?id=&action=home-confirm` | `{ draftVersion }` | `{ version, rooms: [{ key, version, replaced: [] }] }` |

Confirming a version does three things:
- Rebuilds every room's `geometry` and `frame` with `roomGeometry`.
- Bumps each room's version and records a `resize` event.
- Keeps the furniture edits. Pieces that no longer fit are listed in `replaced`.

### `api/project-share.js`

- `POST ?id=` creates a share token, or replaces it if one exists: `{ shareToken }`.
- `DELETE ?id=` revokes it: `204`.

### `api/room-propose.js`: AI proposal

Request:

```json
{ "projectId": "p_…", "room": "living", "text": "沙發往窗邊移 50 公分，牆換暖白", "mode": "hybrid", "fast": false }
```

The server reads the room from the database. It never trusts a brief sent by the browser. It then:
1. Runs `planEdits` in-process.
2. Validates every command.
3. Logs an `ai_requests` row.

```json
{ "proposalId": "<ai_requests.id>", "baseVersion": 12, "explanation": "…", "provider": "hybrid", "model": "openrouter:…",
  "items": [ { "cmd": { "op": "move", "target": "sofa", "x": 0.4, "z": -0.9 }, "label": "沙發移到新位置", "via": "both",
               "ok": true, "reason": "", "warnings": [], "pick": true } ],
  "unknown": [], "choiceNotes": [], "conflicts": [], "fallback": null }
```

### `api/room-edit.js`: apply, undo, redo, resize

Status: implemented locally (AD-004, 2026-12-02), RoomState v1. Owner only: `Authorization: Bearer <ownerKey>`, an
`Origin` matching `Host`, no share token. Every request carries a client-generated uuid `operationId`.

| `action` | Body | 200 |
| --- | --- | --- |
| `apply` | `{ projectId, room, operationId, baseVersion, commands, source: 'owner'\|'ai', proposalId? }` | `{ operationId, room, version, state, eventId, label, results: [{ ok, label, reason, warnings, clamped }], adjusted }` |
| `undo` | `{ projectId, operationId, baseVersion, room? }`, where `baseVersion` is the version of the room that undo touches | `{ operationId, room, version, state, eventId, label, adjusted }` |
| `redo` | `{ projectId, operationId, baseVersion, room? }` | `{ operationId, room, version, state, eventId, label, adjusted }`. Only allowed while that room has no newer apply or resize. |
| `resize` | `{ projectId, room, operationId, baseVersion, geometry }` | `{ operationId, room, version, state, eventId, label, geometry, replaced: [], adjusted }` |

Every action also takes `removeOutside` and `clampOutside` (see [Furniture outside the room](#furniture-outside-the-room)).

`apply` runs the same editing step as the page (`prototype/fast-route/lib/edit-session.js`: `checkEdit` and `applyEditStep`, called by `oak.js` `runCommand` and by `server/room-edits.js`, AD-113):
- Commands are validated one by one against the evolving state, and only the valid ones are applied.
  - A move the validator slid against a wall keeps the slid position.
  - A swap or material change on a removed piece puts it back.
- At least one valid command writes exactly one event. If none is valid, the answer is `422 no_valid_commands` with `results`.
- `source: 'ai'` records the event's actor as `ai`. `proposalId` must be an existing AI request, otherwise the answer is 400.
- An `own` piece's `sketch` is stored in `room_sketches`, not in the state.
- Not covered yet:
  - RoomState v2 catalogue placement commands.
  - The living room's sofa and chair `swap`/`material`. The page keeps these colourways on the draft (`meta`), so they answer `ok: false`.

Versions and undo:
- A write succeeds only while the room is at `baseVersion`: one statement updates the room and records the event.
  Otherwise the answer is `409 version_conflict` with `currentVersion`, and nothing is written.
- Undo and redo are project-wide, and each writes a new version and never rewrites history.
  - Undo restores the state before the newest apply or redo not undone yet, and marks that event reverted.
  - Redo re-applies the newest undo that is not redone yet.
  - A `room` that differs from the room the step touches answers `409 version_conflict` with `currentVersion` and `room`.
  - Nothing left answers `409 nothing_to_undo` / `nothing_to_redo`.
  - Resize and import are not undone.
  - A state restored after the room changed size goes through the furniture-outside rule.
- Resize merges `geometry` over the stored geometry and checks it like `POST /api/projects`.
  - It moves the room's furniture through the furniture-outside rule.
  - `replaced` lists the pieces that were moved or removed.
- Snapshots: each room keeps the full state of its newest 60 events. Older events keep their commands and label, and they
  can no longer be undone.

Idempotency (`operationId`):
- After authorization, the server looks up the operation before it checks `baseVersion`.
- The same id with the same request (hashed with sorted keys) answers the original 200 receipt, even if the room has
  changed since. A replay older than the room's newest 60 events has no `state`.
- The same id with a different request answers `409 operation_id_reused`.
- This holds for retries sent at the same time too. A retry that loses the race answers the winner's receipt, or
  `operation_id_reused`, never `version_conflict`. A unique index on `(project_id, operation_id)` keeps a second
  event from ever being written.
- The id, the request hash and the receipt are written in the same statement as the room (migration `0004`).

Limits:
- Body ≤ 256 KB.
- ≤ 20 commands per apply; more answers `413 too_large`.
- RoomState ≤ 64 KB.
- 120 writes per project per minute (`429 busy`, `limit: 'project-write'`, `Retry-After: 60`).
  - The counter is the shared quota counter (`server/design-quota.js`: Upstash, or the dev server's in-memory counter).
  - When no counter is available, the write is refused with `503 db_unavailable` (fail closed): nothing else limits writes to the database. This covers no counter configured and a counter that does not answer (an Upstash timeout or error): the page then keeps saving in this browser until it is reloaded.

### `GET /api/room-history` (served by `api/room-edit.js`)

Status: implemented locally (AD-004, 2026-12-02). Owner only.

AD-097 (2026-12-03): to stay within Vercel's 12 functions, `vercel.json` rewrites `/api/room-history` (with or without a
trailing slash) to `/api/room-edit?resource=history`, and `scripts/dev-server.mjs` applies the same rewrites. The handler
is `server/room-history.js`. The public path, the query, the answers and the errors are unchanged: other methods still
get `405` with `Allow: GET`, and `GET /api/room-edit` still gets `405` with `Allow: POST`.

**`GET ?id=&room=&limit=50&cursor=`**: one room's events, newest first. `limit` is 1–100. `cursor` is the previous
page's `nextCursor`.

```json
{ "items": [ { "eventId": 882, "version": 13, "kind": "apply", "actor": "ai", "label": "沙發已移動", "createdAt": "…", "aiSentence": "…" } ],
  "nextCursor": "881" }
```

- `aiSentence` is `null` once its retention has passed.
- `nextCursor` is `null` on the last page.
- This shape follows `editor-openapi.yaml`. An earlier draft of this note used `{ events }` and `before`.

### `api/photo-render.js` — room photo restyling

This route manages private illustrative images independently of room design data. It uses the saved browser project's owner key and a stable room ID. It stores generated images and their quota records in PostgreSQL. The original photo is processed in memory.

| Action | Request |
| --- | --- |
| `availability` | GET returns the feature state. |
| `register` | POST registers a room and verifies subsequent uses of the same original and prepared upload digests. |
| `status` | GET returns remaining uses, a ticket for the next action when available, and existing request summaries. |
| `generate` | POST accepts a ticket, a registered photo upload, and an existing room style. Repeating a ticket with the same input returns its known outcome. |
| `result` | GET with the result ID returns the saved image to the owner. |

Apply migration `0003_photo_renders.sql` to the environment's shared database before enabling `PHOTO_RENDER_ENABLED`. Set both daily limits and verify the configured image model, Vercel Fluid Compute, and the photo and backup retention policy before accepting live photos. Keep Preview separate from Production. The site uses its existing server-side `OPENAI_API_KEY`. Set `PHOTO_RENDER_PAUSED=1` to pause new work while retaining access to previously registered requests and results.

For an uncertain request, use its app request ID sent as `X-Client-Request-Id` and the upstream request ID when available to investigate the original operation. Keep the slot reserved until the provider can confirm the outcome. Record the reviewer and provider evidence before any manual disposition. When the approved retention policy requires removing an image, preserve the request and its counted state and record the purge time. Close expired projects while keeping their import identity so an old device cannot recreate the same quota.

## Deployment: team server (AD-056)

Decided 2026-11-29: the backend runs on a colleague's server instead of Neon plus Vercel Functions. The API process and PostgreSQL run on the same machine. The static frontend can stay where it is today.

### Shape

| Part | Rule |
| --- | --- |
| Node.js | Version 24, the same as CI and the trial server. One process, listening on `127.0.0.1` only. |
| Ingress | The server's existing HTTPS entry forwards to that process. The space-selection trial already runs this way: `scripts/serve-web01.mjs` on `127.0.0.1:18860`, behind Cloudflare Access or a trial password. Nothing listens on a public interface except that entry. |
| PostgreSQL | Version 17, the same as `docker-compose.yml` and the CI `server` job. `listen_addresses = 'localhost'`. In `pg_hba.conf`, allow only `local`, `127.0.0.1/32` and `::1/128` with `scram-sha-256`, and keep no `host all all 0.0.0.0/0` line. Do not open port 5432 in the firewall or the router. |
| Roles | `interior_owner` owns the schema and runs migrations. `interior_app` is used by the API and gets only `select, insert, update, delete` on the tables and `usage` on the sequences, plus default privileges for later tables. Neither role is a superuser. |
| Connection strings | `DATABASE_URL` is `interior_app` on `127.0.0.1`, used by the API. `DATABASE_URL_UNPOOLED` is `interior_owner`, used only by `npm run db:migrate`. No pooler is needed: the pool in `server/db.js` keeps at most 5 connections. |
| Credentials | Only in one server-side environment file outside the repository, for example `/etc/interior-design/backend.env`, owned by the service account, mode `600`. The service loads it with `node --env-file=…` or the service manager's environment-file setting. They never go into the repository, chat, the board, CI or a screenshot. |

Which entry serves `/api/projects` on the server is still open. `scripts/dev-server.mjs` serves every `api/` file but is meant for development. Its quota is in memory and it writes the AI log to a local folder. `scripts/serve-web01.mjs` on the trial branch accepts only `POST` on an allow-list and parses the body itself. Serving `GET /api/projects` there needs a code change.

### First deployment, on an empty database

1. Install PostgreSQL 17 and apply the network rules above. Check that port 5432 listens only on `127.0.0.1` or `::1`. Use `ss -ltnp | grep 5432` on Linux, or `lsof -nP -iTCP:5432 -sTCP:LISTEN` on macOS.
2. Create the two roles and the database as a superuser. Set the passwords with `\password <role>` in `psql`, never in a file or the shell history.
   ```sql
   create role interior_owner login;
   create role interior_app login;
   create database interior owner interior_owner;
   \connect interior
   revoke all on database interior from public;
   grant connect on database interior to interior_app;
   revoke create on schema public from public;
   grant usage on schema public to interior_app;
   alter default privileges for role interior_owner in schema public grant select, insert, update, delete on tables to interior_app;
   alter default privileges for role interior_owner in schema public grant usage, select on sequences to interior_app;
   ```
   Checked 2026-11-30 on local Postgres 17 with a throwaway database:
   - Migrations ran as `interior_owner`.
   - The API answered `POST 201` and `GET 200` as `interior_app`.
   - `interior_app` was refused `create table` (permission denied for schema public) and `drop table projects` (must be owner).
3. Write the environment file. Then run `npm ci` and `sh scripts/build-site.sh`, and run `node --env-file=/etc/interior-design/backend.env scripts/db-migrate.mjs` once. The first run prints `applied 0001_init.sql` through the newest file, and the second prints `database is up to date`.
4. Start the service and smoke-test through the real entry:
   - `POST /api/projects` with a matching `Origin` answers `201`.
   - `GET /api/projects?id=…` with the same Bearer key answers `200`.
   - A wrong key answers `404`.
5. From another machine, `psql -h <server> -p 5432` must fail to connect.

### Releases: migrations before code

- Every migration stays backward compatible with the code that is live. Add columns and tables, and never rename or drop them in the same release. A later release removes what is no longer used.
- Order: back up, run `db:migrate` with `DATABASE_URL_UNPOOLED`, then restart the API on the new code.
- Only the server owner, or someone they name, runs migrations on the server. CI never holds server database credentials.
- `db-migrate.mjs` stops when an applied migration file has changed. Write a new file instead.

### Backup and restore

The server keeps its own backups. There is no provider restore window anymore.

- **Backup.** Once a day, the service manager (a systemd timer or cron) runs `pg_dump -Fc` as `interior_owner` into a dated file in a folder only the service account can read. Keep 14 daily files, and run one more backup before every migration. Copy each file to a second machine or disk, encrypted. A backup kept only on the same disk is lost with that disk. Use `pg_dump` 17, the same major version as the server.
- **Restore.** Stop the API. Prepare an empty database as in step 2. Run `pg_restore --exit-on-error --no-owner -d <new db> <file>` as `interior_owner`, so the default privileges apply. Check that `interior_app` can read the tables. Run `db:migrate`, which must print `database is up to date` for a dump of the current schema. Compare row counts with the source, then point `DATABASE_URL` at the restored database and start the API.
- **Drill (2026-11-30, local Docker Postgres 17.10, throwaway databases).**
  - Setup: migrated an empty database, then created 3 projects with 2 rooms each through the real `POST /api/projects`.
  - Dump: `pg_dump -Fc` produced a 22.9 KB file with 7 table-data entries.
  - Restore: restored into a second empty database with `pg_restore --exit-on-error --no-owner`.
  - Row counts matched: projects 3, rooms 6, layout_events 6, schema_migrations 3.
  - `db:migrate` printed `database is up to date`.
  - `GET /api/projects` on the restored database returned the same body byte for byte with the original owner key, and a wrong key still answered `404`.
  - Repeat the drill on the server once it is installed, and again whenever the backup method changes.

### Scheduled jobs

- `purgeExpiredSentences` must run at least daily before any endpoint stores AI sentences in `ai_requests`. Otherwise sentences outlive `AI_SENTENCE_RETENTION_DAYS`. On the server this is a timer that runs a small script calling it, not a Vercel Cron. No endpoint stores sentences yet, so the script lands with the first endpoint that does.
- Every write in `room-edit` also calls `trimSnapshots`. It needs no schedule.

### Rate limits on the team server

- The AI quota keeps the Upstash counter in `server/design-quota.js` for now. It is already shared, counts calendar days in Taiwan and fails closed. The server already needs outbound HTTPS for the model provider. Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` in the same environment file.
- The project limits above are not built yet. With one process on one machine, a PostgreSQL counter table would remove the Upstash dependency. Decide when the first limit is built.
- Behind a proxy, a per-IP limit must read the client IP from a header that the entry overwrites, such as `CF-Connecting-IP` behind Cloudflare. A raw `X-Forwarded-For` can be forged by the client. `api/edit-room.js` reads `X-Forwarded-For` today and needs this check before it runs on the server.

### CI

The `server` job in `.github/workflows/site.yml` runs `npm run test:server` against a Postgres 17 service, and the job fails if the tests were skipped. CI never connects to the team server.

### Not decided yet

The server's Postgres version and install method, how the entry forwards requests, who holds the credentials and how they are handed over, and where the second backup copy goes. All are agreed with the colleague through the project owner.

Earlier review: the 2026-11-25 Vercel and Neon plan, covering regions, the Neon restore window and `vercel env pull`, is superseded by this section. It stays in the git history of this file.

## Local development

AD-004 serves project creation/import and project reads through `scripts/dev-server.mjs`. It accepts RoomState v1 and pins the legacy catalog version from the local editor assets. A supplied HomeModel must also fit the request body limit and the geometry validation budget. The remaining project operations and quota are separate work. Server deployment is described above.

```sh
docker compose up -d db           # Postgres 17 on 127.0.0.1:55432
npm run db:test-reset             # fresh interior_test database with every migration
npm run test:server               # integration tests (skipped when the database is not running; refused when it is not local)
DATABASE_URL_UNPOOLED=postgres://interior:interior-local-only@127.0.0.1:55432/interior_dev npm run db:migrate
```

`scripts/db-test-reset.mjs` refuses to touch anything that is not on this machine, or whose database name does not end in `_test`.

`npm run test:server` first runs `scripts/db-local-guard.mjs`. It stops with the reason, naming host and database but
never the password, when `TEST_DATABASE_URL` (or the default), an inherited `DATABASE_URL` or `DATABASE_URL_UNPOOLED`
is not local. Local means `127.0.0.1`, `localhost`, `::1`, or a unix socket (an empty host, a socket path, or `host=/path`).
The check reads the URL only and does not resolve names. Other `127.x` addresses and names that point here are refused too.
