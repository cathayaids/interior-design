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
