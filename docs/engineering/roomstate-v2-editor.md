# RoomState v2 in the editor (AD-088, F-061-3)

The editor page (`prototype/wireframe/oak.js`) now edits a room saved as RoomState v2 directly. Rooms saved as v1
keep the v1 path unchanged. Draft conversion on load is AD-089 (F-061-4); until then a room is v2 only when its
saved edits already are (tests seed one with `convertV1ToV2`).

Pure helpers live in `prototype/fast-route/lib/editor-v2.js`; the page keeps history, baselines and notices.

## Edits, history and undo

- `roomEdits(space)` returns the AD-086 read view of a v2 room; the saved object stays the v2 document.
- Every write still goes through `runCommand` → `edit-session.js` (`checkEdit` → `validate`, `applyEditStep` → `apply`; AD-087/AD-084 dispatch on `v`). The rules around a command (clamped moves, restore on swap, the living room's sofa and chair, reset colourways, own sketches), the history list, snapshots and a new room's first conversion are in `edit-session.js` (AD-113); `oak.js` writes the result to the draft.
- History snapshots hold the v2 document. Undo/redo restore it with `restorePlacementSnapshot`, so `nextInstance`
  never goes back.
- A v2 room is not sent to room-edit and not included in a project import until the server stores v2
  (AD-061 B-061-6b). It stays on this device.

## 「你改過的」 (D9 a)

The list compares the room with its **baseline**: the state when it was converted or created, kept on the page next
to the edits (`editsBaseline` on the draft for its first living room, on the space for every other room). A v2 room
opened without one takes the state at that moment. `editedChanges(baseline, current)` gives one row per field
(moved, turned, removed, restored, variant, finish, size, product, lock, hide, added, own, surfaces, style).
Companions carried by their main piece, and the rug/pendant that follow a bed, dining table or desk, are not rows of
their own; a group removed together is one row. Each row's undo (`undoChange`) puts back only that field, as one
history step. The per-piece 「還原這件的位置」 and 「還原原本的尺寸」 buttons use the same rows.

The quote total is computed exactly as before from the read view; only the list uses the baseline.

`reset {scope:'positions'}` receives `room.baselineState`: the baseline plus the creation pose of every piece added
later (`editsCreated`, recorded when a step adds a placement).

## Living-room colourways (D11 a)

The sofa's and chair's colourway is their `finishOptionId` (`piece/sofa/linen|fog`, `piece/chair/brick|green`);
absent means the style's default, as a fresh v1 room. `colourwaysOf` feeds the existing colourway readers;
for the draft's living room the v1 fields `changedRooms`/`chairChanged` are kept in step (`mirrorColourways`) because
quotes and photos read them. A new style clears both finishes (`withoutColourways`), as v1 cleared the room's
colourways. Picking a colourway on a removed sofa/chair brings it back; on a trial product it goes back to the
illustrative piece with its baseline size, as v1 dropped the `curatedItems` row. `foldColourways` is for AD-089 to
fold a v1 draft's colourway booleans into the converted state.

Trial products (換一件, and 換一款 on the materials page) on a v2 room use `replaceCatalogFurniture` with the product's
receipt (D7 a). AD-102 made them draw, price and list as on v1:

- **Angle.** A product faces the way v1 put it (`replacementAngle` in `furniture-catalog.js`, which
  `catalogPlacement` carries). The illustrative chair and coffee table are drawn in another frame than the products
  (90° / 270° apart), so the page sends that angle as the command's optional `rotationY`; without it the command keeps
  the placement's pose. `pieceRotation` / `productRotation` convert between the two frames.
- **Back to the room's own piece.** Picking one of the piece's variants on a product (the coffee table's shapes,
  the sofa's or chair's 換回這件) turns the placement back into `piece:<slot>` facing the same way, then applies the
  variant: v1 dropped the `curatedItems` row the same way. A room-sized piece (the sofa) gets its size back from the
  baseline (`room.baselineState`), else the room rule's minimum.
- **Fabric.** The sofa's or chair's colourway is the piece's finish, which a product does not have. While a product
  stands in, the fabric chosen for the room's own piece is kept beside the state (`productColourways` on the draft or
  the space, as `ownSketches`), so 換回這件 brings the piece back in it, as v1 kept it on the draft.
- **「你改過的」.** A product and the piece it replaced are compared in the piece's frame: replacing is one 「換成試用商品」
  row, not also a turn; the row's undo puts the piece back facing as it does now.

## Room size (D8 a) and catalogue size check (6.1)

`syncV2Room(space)` runs before the editor draws a v2 room, whenever the saved state or the room size changed since it
last ran (not a history step, as v1 recomputed the layout):

1. `reconcilePlacementSizes(..., {context:'room-resize'})`: user range sizes floor to a legal step, fixed overrides go,
   frozen room-mode sizes stay. Corrections are applied and told once with `sizeAdjustedNotice`, e.g.
   「地毯已調成可用的最大尺寸 3.5 公尺。」 (storage-notice style, cleared by the next edit).
2. `fitPlacements(..., {context:'room-resize'})`: nothing is recomputed or resized. Groups at most half outside are
   pulled back with 「房間尺寸變了，已把…移回房間內。」; groups more than half outside wait for the owner in a banner
   with 「全部拉回房間內」 and, when removable, 「拿掉這幾件」 (one history step each).

## Verification

```sh
node --no-warnings scripts/catalog-generate.mjs --no-dist
node --no-warnings --test test/server/editor-v2.test.mjs
node prototype/wireframe/editor-v2.e2e.mjs http://127.0.0.1:<port>/ [screenshot dir]
```

The e2e runs at 1440 and 390 px: the same steps on a v1 draft and its v2 conversion (colourways, remove, undo,
redo, move, variant) must draw the same plan and quote after every step; one moved chair is the only row of
「你改過的」; a 3700 mm rug gets the size notice; a smaller room pulls pieces back without recomputing them.
Run it under the shared e2e lock.
