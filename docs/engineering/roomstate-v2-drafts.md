# RoomState v2: local drafts converted on opening (AD-089, F-061-4)

The editor works on v2 rooms since AD-088. AD-089 turns the rooms of an old local draft into v2 when the home is
opened, so the owner keeps the drawing and the quote while the stored data moves to placements.

## Switch: on by default (AD-102)

AD-089 shipped the conversion on opening switched off (PO 2026-12-04, option A). AD-102 turned it on once the
materials page (換一款) and trial products (換一件) drew, priced and listed the same on v2 rooms. One browser can still
keep v1 rooms, for comparing with the old path:

```js
localStorage.setItem('interior-design.roomstate-v2.convert-on-open', 'off')   // reload; removeItem(...) turns it on again
```

Whether the switch is on or not, rooms already in v2 get the catalogue revisions, an expired `v1Backup` is dropped,
and an imported draft file's v2 rooms are checked (below).

## New rooms: v2 on their first change (AD-102)

A room nobody has changed is still v1, so it keeps following the layout rules (style, room size, AI proposal).
Its first change makes it v2 inside that same step (`convertOnFirstEdit`, called by `commit` in
`prototype/wireframe/oak.js`):

- The step runs as before on v1; then the room after the step and the room before it are both converted with
  `convertV1ToV2` (the same converter and geometry as on opening). The converted "before" is the baseline (D9 a), its
  instance ids matched to the converted room by v1 key, so the change is the room's only 「你改過的」 row.
- No undo step is dropped and nothing is said: the step's `before` snapshot is the untouched v1 room, so undo gives
  it back (v1 again) and redo the edited v2 room. No `v1Backup` is written: there were no v1 edits to keep.
- A reload finds the room already v2: nothing is converted, 「你改過的」 and undo are as they were.
- Same homes as on opening (the homeowner's own; not examples, not older drafts waiting to be imported). Nothing is
  converted without a catalogue, with the switch off, or when the converter would report a loss for this change that
  the untouched room does not have: the room then stays v1 and is converted, with its backup, the next time the home
  is opened.
- A step that changes no v1 edit (a sofa colourway only) leaves the room v1, as on opening.

## When a room is converted on opening (switch on)

`openAsV2(project)` in `prototype/wireframe/oak.js` runs from `render()`, once per tab and project, the first time
the home is shown:

- Only the homeowner's own saved homes (not the built-in examples, not an older draft still waiting to be imported).
- Only rooms whose v1 edits hold something of the homeowner's (moves, turns, removals, variants, materials, sizes,
  added and own pieces, trial products, locks, hidden pieces). An untouched room stays v1 and keeps following the
  layout rules (style, room size, AI proposal). Once it is edited, the next opening converts it.
- Without a catalogue (offline and nothing cached) nothing is converted; the next opening tries again.

Rooms are converted with each room's full geometry (`focusedRoomGeometry`, or `referenceRoom` for an old single-room
draft) through `convertDraftRooms` in `prototype/fast-route/lib/draft-v2.js`, which calls the shared
`convertV1ToV2` (AD-083). The page then saves the draft as a system change: 「上次編輯」 (`editedAt`) does not move.

## What the conversion writes

| Field | Where | Meaning |
| --- | --- | --- |
| `edits` | the draft (first living room) or the space | RoomState v2 |
| `editsBaseline` | same | the converted state: 「你改過的」 compares with it (D9 a) |
| `ownSketches` | same | own pieces' sketches by `instanceId` (they are no longer inline in the state) |
| `v1Backup` | the draft | `{at, keepUntil, rooms:[{spaceId, edits, colourways?}], losses?}`, the v1 edits as they were |
| `catalogRevisionCreated` | the draft | catalogue revision at the first conversion (plan 8.3) |
| `catalogRevisionSeen` | the draft | catalogue revision the v2 rooms were last opened with (written only when it changes) |

- Colourways (D11 a): the living room's sofa／chair colourways become `finishOptionId` with `foldColourways`; the
  other living rooms' `space.colourways` is removed once their room is v2.
- `v1Backup` is kept for 30 days (plan 3.3: until the first v2 sync or 30 days, whichever is later; there is no sync
  yet). A later conversion of another room adds to it and starts the 30 days again. `expireV1Backup` drops it on the
  first opening after `keepUntil`.
- Losses reported by the converter are kept in `v1Backup.losses` and logged to the console.

## Undo (D10 a)

The conversion drops every undo and redo step of the project: an older step would put v1 edits back into a v2 room.
When there were steps, the edit page says once 「存檔已更新成新版格式，之前的復原步驟已清除。」 (`historyNotice`, not
saved, cleared by the next edit). Undo then goes back to the converted room and no further.

History snapshots of v2 rooms are saved exactly as they are; only v1 snapshots drop their inline sketches.

## Draft files

Downloading already writes the draft as it is, v2 rooms included. Importing a file (`importDraftFile`) checks every
v2 room first (`checkDraftFileRooms` → `checkImportedRoom`): the state must be valid v2 (otherwise the file is
refused with 「這個草稿檔裡的房間資料不正確，沒有匯入。」) and sizes go back into the catalogue's range with the
import context of `reconcilePlacementSizes` (B-061-6a). Each corrected room adds one sentence to the import message,
for example 「客廳：地毯已調成可用的最大尺寸 3.5 公尺。」 v1 rooms in a file are imported as they are and converted
when the home is opened.

## Verification

```sh
node --no-warnings --test test/server/draft-v2.test.mjs
node prototype/wireframe/draft-v2.e2e.mjs http://127.0.0.1:<port>/ [screenshot dir]
```

The e2e runs at 1440 and 390 px under the shared e2e lock: with the switch off the old draft opens as v1 with its
undo steps; by default, an old v1 draft with two undo steps opens converted
(same plan and quote as the shared converter's room, saved as v2 with `v1Backup`, the notice once, undo disabled,
undo after a new edit stops at the conversion, a reload converts nothing again); a v2 draft file with a 3700 mm rug
is imported at 3500 mm with the notice; a file with a duplicated placement is refused; two tabs editing one v2 room
keep both designs (AD-091); a new room becomes v2 on its first change and keeps its one 「你改過的」 row and its undo
step across a reload, undo gives the untouched v1 room back and redo the v2 one, and with the switch off it stays v1.
