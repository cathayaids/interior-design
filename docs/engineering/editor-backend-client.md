# Editor ↔ backend (AD-004, front end)

How the wireframe editor (`prototype/wireframe/oak.js`) uses the project API in [`backend-api.md`](backend-api.md).
The protocol code is in `prototype/fast-route/lib/project-sync.js` (unit tests: `prototype/fast-route/test/project-sync.test.mjs`).

## What happens

- This device stays the first place a project is saved (`draft-store.js`, IndexedDB and localStorage). The backend is
  extra: without it the editor works exactly as before.
- On load the page asks `GET /api/ai-status`. Only `projects: true` (the server has `DATABASE_URL`) turns the backend on,
  so a server without a database never gets a project request and the console shows no failed request.
- **Import.** At the first save after a project's 3D was drawn (its rooms and sizes are chosen by then), the project is
  imported once with `POST /api/projects`.
  - The owner key is 32 random bytes in base64url, kept in localStorage (`interior-design.owner-key.v1`), sent as
    `Authorization: Bearer`.
  - Each local project keeps one `importId` (`interior-design.server-projects.v1`), so a retry or a second tab is the
    same import.
  - Rooms of a kind the server does not have (儲藏室, a custom name) stay on this device only.
- **Writes.** After the import, every change made with an edit command (panel, plan, keyboard, 3D, AI) is sent as
  `room-edit` `apply`, its undo and redo as `undo`/`redo`, and a room size change as `resize`. They go one at a time per
  project, each from the version the previous one left, with a fresh `operationId` per attempt.
- **Reading back.** Each time a project is opened it is read with `GET /api/projects`. A room unchanged here since it was
  last in step with the server takes the server copy (another tab may have changed it). Own-piece drawings stay on this
  device; the server keeps its own copy.
- **Furniture outside the room** (`422 furniture_outside`, on import and on every room-edit): a dialog lists the pieces
  and asks 刪除 or 移回房內, then the request is sent again with `removeOutside` (and `clampOutside` for pieces that
  cannot be removed) or `clampOutside`. Pieces the server moved or removed are shown here too, with a short note.
- **Errors.** `message` from the answer is shown as is. `version_conflict` rereads the room: if it already has this
  change, nothing more is sent; if it is still at the state before it, the apply is sent once more; otherwise the room
  keeps its edits here. `429 busy` waits `Retry-After` (at most 60 s) once.

### When a room stops writing

A room keeps its edits on this device and stops writing when a change could not be written in order:

- the database was down when it was made;
- it was made outside the edit commands (a trial product, a row undo in 「你改過的」);
- the server refused it (the living room's sofa and chair colourways, v2 catalogue commands);
- another tab or device changed the same room first.

The page says so once (「…有修改沒寫回資料庫，先存在這台裝置。」). It writes again when the page is next opened and the
room is the same as the server copy. There is no request that replaces a whole room state yet, so an edit made while
the database was down is not uploaded later.

### Database down, 403, offline

Saves stay on this device and the page says 「目前用本機存檔（資料庫暫時連不上）。」 once. It asks again on the next page
load. An editor without the backend never breaks: every request runs beside the local saves, never in front of them.

## Configuration

The API is this site's own `/api` by default. To use a shared API on another server, set its origin locally. It never
goes in the repo, the board or chat.

- At build time: `API_BASE=https://<api-origin> sh scripts/build-site.sh` writes `<meta name="api-base">` into
  `dist/index.html`.
- In one browser, without rebuilding: `localStorage.setItem('interior-design.api-base', 'https://<api-origin>')` in the
  console, then reload. This wins over the build setting. `localStorage.removeItem(…)` goes back.

The API server must list the page's origin in `ALLOWED_ORIGINS` (see backend-api.md). Requests carry `Authorization` and
`content-type` and no cookies (`credentials: 'omit'`).

### Access key (AD-107, with the server gate AD-106)

A shared API on another server lets in only requests with an access key: `Authorization: Bearer <access key>`, 401
without it or when it is wrong or revoked. `/health` is open.

- When `API_BASE` is set and this browser has no key, the page shows a field for it above the content. The key is kept
  in this browser's localStorage, `interior-design.access-key.v1`, and the page reloads.
- `fast-route/lib/access-key.js` wraps `fetch` once, before the first request. Every request to the API origin carries
  the key: the catalogue, the catalogue document, project sync, and three.js loaders if they read from that server.
  Requests to this site itself, or to any other host, never carry it.
- Two layers (PO final decision for AD-106 and AD-107). On that origin an API's own credential moves out of
  `Authorization` into its own header, as the raw value without `Bearer`:
  - the owner key for projects, room-edit, room-history and photo-render goes in `X-Project-Owner-Key`;
  - the catalogue admin key (`/api/catalog-admin`) goes in `X-Catalog-Admin-Key`. The site has no admin page today.

  The server checks the access key, then hands that credential to the route as its Bearer. The access key is never
  accepted as an owner or admin key. Preflight must allow `authorization, content-type, if-none-match,
  x-project-owner-key, x-catalog-admin-key`.
- When the gate refuses a request that carried a key, the page shows 「金鑰無效或已撤銷，請重新輸入。」 and the field
  again. Nothing is retried, and the page keeps working on this device.
  - Only the gate's own 401 counts: `{"error":{"code":"unauthorized","message":"API access is required."}}`.
  - A handler behind the gate can also answer 401 for its own credential, for example a wrong owner key. That is
    handled as before and does not ask for the access key.
- The key can be cleared from the field or from the account menu (清除存取金鑰).
- The key is never put in a URL, logged, or sent in an error report.
- Without `API_BASE`, as on local 5181 and Vercel, nothing changes: no field, no wrapper, the owner key stays in
  `Authorization`.
- Test: `prototype/wireframe/access-key.e2e.mjs`, run against a fake gated server at 1440 and 390.

## Checking it locally

```sh
npm run db:migrate          # with DATABASE_URL pointing at your own local database, not someone else's
sh scripts/build-site.sh
DATABASE_URL=postgres://…/<your_db> SPACE_CURATION_ENABLED=1 PORT=5182 node scripts/dev-server.mjs
```

1. Open the site, describe a space, draw it in 3D. The project is imported: `document.body.dataset.backend` is `saved`.
2. Open the editor (試玩進階), move a piece, undo it: each step is a `POST /api/room-edit` in the network panel.
3. Reload: the note 「已從資料庫載入這個家。」 shows, and the pieces are where they were.
4. Stop the server and start it without `DATABASE_URL`, or with a database that is down: the editor still works, and
   with a database set but down the note 「目前用本機存檔（資料庫暫時連不上）。」 shows.

`document.body.dataset.backend` tells the last outcome: `saved` (imported), `restored` / `local` (read on open, the
server copy taken or not), `written`, `diverged`, `off`.

## Where each `draft` field goes (AD-004 migration map)

Read from `oak.js`, `draft-store.js` and `project-sync.js` at `2f85028` (feat/api-db-schema). team/integration
(redesign/v1) has the same fields. "Uncertain" means the code does not settle it; nothing here is a guess.

Destinations:
- `rooms.state`, `rooms.geometry`, `rooms.name/space/position`: written today (import, room-edit).
- `projects.meta`: proposed. Today only `{ style, page }` are sent, at import only. `PATCH /api/projects` is in the
  contract but not in `api/projects.js` yet, so meta cannot change after the import.
- `tab`: view state of one browser tab (`VIEW_FIELDS`: sessionStorage, plus a localStorage default). Not design.
- `none`: not stored on the server (transient, derived, dead, or originals the contract never stores).
- `no design`: needs to be kept, but nothing in the backend design holds it yet.

What is sent today: each room's `id`, `name`, `kind`, `w/d/h` (with defaults applied), `window`, `deskByWindow`,
`aiProposal.desk`, and its `edits` (own-piece sketches go to `room_sketches`), plus project `name`, `style`, `page`.
Rooms of a kind other than 客廳／臥室／餐廳／廚房／衛浴／書房 (儲藏室, a custom name) are not sent at all.

### Sizes

A one-room project after six edits is 5.5 KB of saved draft; 3.7 KB of it is undo history (about 600 B a step, the
saved copy keeps 20). Every field proposed for `meta` together is a few KB in normal use. The ones without a bound:
`note` and `conditions` (textareas with no `maxlength`), `idea` (≤ 800 characters), and the per-photo `analysis` on
spaces (not measured: uncertain, an estimated 1–3 KB each). `meta` is capped at 256 KB, but the import request body
(256 KB, rooms included) is the tighter limit. Neither is near in normal use.

### Room level (`draft.spaces[i]`)

| Field | What it is | Quote / 3D | Goes to | Lost on a new device |
| --- | --- | --- | --- | --- |
| `id` | Stable room id | — | `rooms.room_key` ✓ | — |
| `name`, `kind` | Room name and type | both | `rooms.name`, `rooms.space` ✓ (6 kinds only) | Rooms of other kinds are gone |
| `w`, `d`, `h`, `defaults` | Size typed or read; `''` means the default | both | `rooms.geometry` ✓ (numbers after defaults) | Whether a size was typed or a default: the page then shows it as typed |
| `window`, `deskByWindow` | Window type, desk by the window | 3D, rules | `rooms.geometry` ✓ | — |
| `aiProposal` | AI design proposal picked on the 3D page | 3D | `desk` → `rooms.geometry.proposalDesk` ✓; the rest: no design | The rest of the accepted proposal (uncertain which parts still show) |
| `edits` | RoomState: positions, rotations, removed, variants, materials, added, own, sizes, style, locked, hidden, curatedItems | both | `rooms.state` ✓ | — |
| `colourways` | Sofa / chair colourway of a living room other than the first | both | RoomState (spec pending, dev-backend) | The colourway, and its price difference |
| `photos[]` (`mediaId`, `name`, `analysis`), `photoApplied`, `activePhotoId`, `observations`, `source`, `file` | Room photos and what was read from them; `photoApplied` puts the read floor/wall finishes on the room | 3D yes (`photoFinishLook`); quote uncertain | Photos: never stored (contract). Readings: no design | The photo, and the floor/wall finishes taken from it in 3D |
| `roomRef`, `room` | Which built-in room shell / reference room the space uses | 3D (`roomSize` uses a registered shell) | no design (uncertain whether `geometry` should carry `roomRef`) | Possibly a different room shell in 3D (uncertain) |
| `manualDimensions`, `roomChosenByOwner`, `windowChosenByOwner`, `suggestedWindow`, `assumed`, `fromBrief`, `unsure`, `planRoomName` | Where each value came from (typed, plan, photo, sentence) | — | no design | Later photo or plan reads may overwrite values the homeowner typed |
| `positions` (legacy) | Pre-RoomState positions | — | folded into `edits` before saving | — |

### Project level: what the design and the price depend on

| Field | What it is | Quote / 3D | Goes to | Lost on a new device |
| --- | --- | --- | --- | --- |
| `spaces` (order) | The project's rooms | both | `rooms` rows, `position` ✓ | — |
| `edits`, `positions`, `removed`, `own` (top level) | Legacy copies of the first living room's state | both | folded into that room's `rooms.state` ✓ | — |
| `livingRoomId` | Which living room owns the draft-level colourways | both | none (derived; not needed once colourways are in RoomState) | — |
| `style` | Starter style 0–2 | both | `meta.style` (import only) | Style changed after the import: wrong look and price |
| `changedRooms` (index 0), `chairChanged` | First living room's sofa / chair colourway | both | RoomState (spec pending) | Colourway and its price difference |
| `changedRooms` (other indexes) | 換一款 of the eight example rooms (no-`spaces` flow) | both, example flow only | none for projects with `spaces` | — |
| `materialTier` | Living-room furniture price step (省一點／現在這款／…) | quote | `meta` proposed (uncertain: it only applies to the living room, so RoomState is an option) | Price step |
| `changes` | Adopted suggestions (玄關加屏風櫃, 不動天花板, 落地燈, 地毯, 玄關收納櫃, 主臥床轉向) | quote, plan, review results | `meta` proposed | Adopted items and their prices. Not history: PO's draft had it under "not migrated" |
| `excludedQuoteKeys`, `quoteKeysById` | Quote lines the homeowner unticked (by room id); migration flag | quote | `meta` (keys use room ids = `room_key`); flag: none | Unticked lines come back: the total changes |
| `houseAge` | 新成屋／中古屋 | quote (estimate condition `age`) | `meta` proposed | Estimate computed for 新成屋 |
| `floor` (`floorInput` is the input box) | Floor number | compliance result | `meta` (`floor` only) | Compliance item goes back to 待補資料 |
| `facing`, `facingApprox`, `moveInYear`, `fengAnswers`, `fengOn`, `dismissed` | Feng shui answers, on/off, findings marked 不處理 | review results and counts | `meta` proposed | Answers and 不處理 marks: counts of 要處理 change |
| `wholePlan` | A read whole-home plan (`{name, rooms}`) | routes to the plan check page | uncertain (`meta` or HomeModel) | The plan check step is skipped or shown again (uncertain) |

### Project level: brief, taste, flow and handover

| Field | What it is | Quote / 3D | Goes to | Lost on a new device |
| --- | --- | --- | --- | --- |
| `idea`, `lastBrief`, `tags`, `note`, `conditions`, `refs` | The opening sentence, tags, notes, file names of reference images | — | `meta` (`refs` are file names only) | The brief and notes |
| `impressionStyle`, `feel`, `feelBase`, `seenSketch`, `seen3D` | Sketch-page choices and how far the flow got | `seen3D` gates the import and routes 3D links | `meta` proposed | Links lead back to the generating page (uncertain whether it then redraws) |
| `referenceVotes`, `referenceSeen`, `referenceChosen`, `referenceHistory` | Style deck swipes | style suggestion | `meta` proposed (Map/Set must be encoded) | Swipes and the chosen style hint |
| `referenceRound` | — | — | none (no reader in the code) | — |
| `quizStep`, `quizAnswers`, `prefsShared` | Life quiz and whether its preferences go to the editor | editor suggestions | `meta` proposed | Quiz result and the suggestions taken from it |
| `prefs`, `lookVotes`, `sliders`, `styleMode` | Style advisor learning, 喜歡／不要, tuning sliders, 套用方式 | recommendations | `meta` (`prefs`, `lookVotes`); `sliders`, `styleMode`: uncertain (UI choices saved with the design) | Recommendations start from scratch |
| `teamType`, `teams`, `sentTeams`, `sentSnapshot`, `sent`, `slotPicked` | Handover demo: teams picked, what was sent, booked slot | — | no design (a handover record, not meta; `sentSnapshot` ~1 KB) | 已送出 status, the frozen snapshot, the booked slot |
| `unlocked`, `previewTier`, `planTier`, `planCycle` | Demo payment: unlocked, plan chosen | gates the editor | no design (an entitlement belongs on the server, not in meta) | Editor locked again |
| `signedIn` | Demo sign-in on this project | — | no design (accounts) | Shown as not signed in |
| `daylight`, `lightsOn` | 3D time of day and lamps | 3D look only | uncertain (`meta` or `tab`) | 3D opens at noon, lamps off |

### Not stored

| Field | Why |
| --- | --- |
| `history`, `future` | Local undo. `layout_events` keep each room's states, but not colourways or the price step, and local history is not migrated (contract). |
| `layoutVersion` | Local 「第 N 版」 counter and AI-plan staleness check. Server versions are per room. |
| `editedAt` | `projects.updated_at` holds the same. |
| `photos`, `supplementalPhotos`, `pendingSource`, `source`, `mepFile` | File names and pending reads of the old upload flow. Originals are never stored (contract). |
| `scan`, `windowType`, `roomSizes` | Only read when a project has no `spaces` (the eight-room example flow, `knownRoomSize`); projects with `spaces` use the room's own size. Not `rooms.geometry`, as PO's draft had it. |
| `appliedLayout` | Never set to true in this code (dead). |
| `ownDraft` | Read-only default for the own-furniture form; never written. |
| `resultSaved`, `resultView`, `reviewFollow`, `menuAllWalls`, `libFilter`, `quoteOpen`, `aiFast`, `dragItem` | UI state that is saved with the design today because it is not in `VIEW_FIELDS`; should be `tab` or dropped. |
| `VIEW_FIELDS` (`room`, `activeSpace`, zoom, panels, `payMethod`, `payInvoice`, `paidFrom`, `resumeAt`, …) | `tab`. `payMethod`, `payInvoice`, `paidFrom` are here, not "no design" as PO's draft had them. |
| `TRANSIENT` (`aiPlan`, `aiText`, `menu`, `toast`, …) | Never saved. |

Outside `draft`, the draft-store record has `name` (→ `projects.name` ✓), `page` (→ `meta.page`, import only),
`number`, `rev`, `origin`, `activeAt`, `claimed`, `gen` (device bookkeeping: seven-day expiry, conflict copies). The
device also keeps the owner key, the server links (`interior-design.server-projects.v1`) and photo blobs (IndexedDB
`media`).

### What a homeowner loses on a new device or after clearing this browser, most serious first

0. **Everything, today.** The owner key lives only in this browser's localStorage and there is no account, so a
   new device cannot read the server copy at all. The page also has no way to open a project from the server when the
   local draft is missing. Moving fields to `meta` only helps once one of these exists.
1. **The design and its price** (if the key were carried over): rooms of other kinds; colourways and their price
   difference; adopted suggestions (`changes`); unticked quote lines; `houseAge`; `materialTier`; a style changed
   after the import; photo-read floor and wall finishes; edits that stayed on the device ("When a room stops writing").
2. **Status**: unlocked (editor locked again), sent to teams and the booked slot, signed in.
3. **Review inputs**: floor, feng shui answers and 不處理 marks, the whole-home plan read.
4. **Brief and taste**: opening sentence, tags, notes, swipes, quiz, recommendation learning; where the flow got to.
5. **Comfort**: photos themselves, 3D lighting, undo history, which room and tab were open.

### Suggested next steps (for PO)

- A way to open the server copy without local data: carrying the owner key (account or a link), and a page that
  rebuilds a project from `GET /api/projects`.
- `PATCH /api/projects` for `meta`, then send the `meta` fields above on import and on change.
- Settle the uncertain rows: `materialTier` (meta or RoomState), `roomRef`, photo readings, `wholePlan`,
  `daylight`/`lightsOn`, `sliders`/`styleMode`.
