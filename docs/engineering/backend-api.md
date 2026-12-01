# Backend API contract (v1)

Status: agreed contract for the AI room-editing backend, 2026-11-25. The design rationale lives in the team's backend design note. The schema is in [`db/migrations/`](../../db/migrations), and the SQL behind the endpoints is in [`server/rooms-sql.js`](../../server/rooms-sql.js).

## Decisions this contract encodes

| Topic | Decision |
| --- | --- |
| Hosting | AD-004 runs the app and PostgreSQL locally. AD-056 tracks deployment to the team server. |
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
| 503 | `db_unavailable` | The database is not configured or not reachable. |
| 502 / 504 | `ai_failed` / `ai_timeout` | The model failed, returned a bad format, or timed out. |
| 500 | `internal` | Anything else. Logged on the server, not described in the response. |

Rate limits use the existing Upstash counter:
- 20 project creations or imports per IP per hour.
- 120 writes per project per minute.
- The AI quota is unchanged: 12 per minute and 200 per day.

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

`apply` works like the page does today (`oak.js` `runCommand`, through `server/room-edits.js`):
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
  - When no counter is available, writes are allowed: the limit protects the database, not a paid API.

### `api/room-history.js`

Status: implemented locally (AD-004, 2026-12-02). Owner only.

**`GET ?id=&room=&limit=50&cursor=`**: one room's events, newest first. `limit` is 1–100. `cursor` is the previous
page's `nextCursor`.

```json
{ "items": [ { "eventId": 882, "version": 13, "kind": "apply", "actor": "ai", "label": "沙發已移動", "createdAt": "…", "aiSentence": "…" } ],
  "nextCursor": "881" }
```

- `aiSentence` is `null` once its retention has passed.
- `nextCursor` is `null` on the last page.
- This shape follows `editor-openapi.yaml`. An earlier draft of this note used `{ events }` and `before`.

## Historical hosted deployment review (2026-11-25)

AD-056 tracks prerequisites for the current team-server deployment. The notes below describe the previous Vercel and Neon plan.

1. **Region.** Commit `vercel.json` `"regions": ["sin1"]` together with the first endpoint that uses the database, not on its own. It moves every function (`edit-room`, `design-proposal`, `read-plan`), previews included. Before that commit, check the Upstash Redis region: the quota check times out after 800 ms and fails closed, so a cross-Pacific round trip leaves less margin. The owner must confirm before it reaches `main`.
2. **Retention runs on a schedule.** `purgeExpiredSentences` needs a daily trigger, such as a Vercel Cron calling a protected endpoint, before any endpoint stores AI sentences. Otherwise sentences outlive `AI_SENTENCE_RETENTION_DAYS`. Every write in `room-edit` also calls `trimSnapshots`. Neither has a caller yet, because no endpoint writes yet.
3. **CI.** The `server` job in `.github/workflows/site.yml` runs `npm run test:server` against a Postgres 17 service. The job fails if the tests were skipped.
4. **Migrations before code.**
   - Every migration is backward compatible with the code that is live: add columns and tables, never rename or drop them in the same release.
   - Order: run `npm run db:migrate` against production with `DATABASE_URL_UNPOOLED`, then deploy the code that needs it.
   - A later release removes what is no longer used.
   - Only the project owner, or someone they name, runs production migrations, from their own machine with `vercel env pull`. CI never holds production database credentials.
5. **Restore window.** Neon Free keeps 6 hours of history. On Launch the default is 1 day and it can be raised to 7 days at $0.20/GB-month ([plans](https://neon.com/docs/introduction/plans)). Check the window in the Neon console after installing, and choose one before real homeowners' data is stored.

## Local development

AD-004 serves project creation/import and project reads through `scripts/dev-server.mjs`. It accepts RoomState v1 and pins the legacy catalog version from the local editor assets. A supplied HomeModel must also fit the request body limit and the geometry validation budget. The remaining project operations, quota and shared-server deployment are separate work.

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
