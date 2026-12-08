# RoomState v2 commands (AD-087)

The existing `edit-commands.js` entry points dispatch on `state.v`:

- `apply(state, cmd, room)` returns a new normalized RoomState. As with v1, call
  `validate` first. Geometry operations require the current room and its resolver;
  non-geometric writes keep the optional room argument and can use the browser's
  installed resolver. Each v2 write records the resolver revision actually used.
- `validate(room, cmd, pre)` returns the existing `{ok,reason,warnings,...}` shape.
  It never mutates input. The collision, doorway and walkway verdict implementation
  is shared with v1; existing drag caching and `findFreeSpot` reuse it.
- `describe(cmd, room)` keeps the existing display language and descriptions.

Targets can be placement instance IDs. Legacy drawing keys remain accepted while
AD-088 migrates the page. Legacy `rotate.ry` retains its drawing-frame meaning;
the core converts it to the catalogue-frame placement rotation. Positions are
metres; persisted sizes are integer millimetres. Interactive range resize uses
catalogue limits and the nearest step, anchored at its minimum.

## Identity, attachments and removal

`placement-actions.js` provides pure atomic furniture actions and group bounds.
Moving/rotating a main piece rigidly transforms attached companions; independent
companion moves/turns detach. Legacy decorative followers (rug/pendant of the bed,
dining table or desk) keep their established behavior. A variant change uses the
shared room rule to reconfigure only that group, merging by identity and leaving
unrelated frozen placements untouched.

System removal records the actual saved selection, pose, size and attachment in
`removedDefaults`. Removing a sofa leaves its lamp and side table standing (detached, as v1); they rejoin the sofa on its restore unless moved on their own since. Bedside tables go with the bed (AD-088, PO 2026-12-04). Restore uses that pose, not a regenerated default. A restored
child follows its original main piece only when that main piece is present. Added
and own pieces have no system default to restore.

Stable instance ordering, including removed defaults, keeps drawing slots from
silently renaming peer chairs. `restorePlacementSnapshot(current,snapshot)` keeps
the maximum `nextInstance` across undo so sketch/receipt identities are not reused.

## User-approved changes

Optional `surfaceFlags` stores surface `locked`/`hidden` flags. Normalization omits
false flags and empty records. Conversion preserves v1 surface flags; the page's
non-persisted read view exposes them to existing consumers. Furniture flags remain
on placements.

Switching to a smaller variant after a wall clamp keeps the actual visible
position. v1 could jump back to its old unclamped request. A dedicated regression
proves this approved difference; other command comparisons retain their assertions.

## AD-084 and editor integration boundary

`clampPlacementGroup(state,instanceId,room,catalog)` returns
`{ok,state,adjusted:[{instanceId,from,to}],code?}`. It retains frozen dimensions and
rejects oversized or unresolved groups. It is a clamp primitive, not the complete
outside-ratio/import policy. AD-084 applies its 50-percent/remove/clampAll rules
before invoking it and report size corrections separately from position corrections.

AD-084 provides `addCatalogFurniture`, `replaceCatalogFurniture`, `setFurnitureFinish`, whole
state catalogue reconciliation, room-rule lower-bound validation and server
`fitRoomState` v2. Default/removed off-step exceptions remain; user dimensions floor
on import/reconciliation, rather than using interactive nearest-step sizing. Both cards require joint acceptance before editor wiring.

`apply` performs structural normalization without globally rejecting old unresolved
placements; commands depending on an unresolved item are refused. The whole-state
strict catalogue/reconciliation boundary remains AD-084. Old-data custom colours
remain readable; new unsupported finish operations are refused.

Own sketches remain outside RoomState JSON. AD-088/089 must retain the command's
sketch externally against the new instance ID. They also own page/history wiring
and automatic draft conversion. For positions reset of free pieces, the caller supplies
`room.baselineState` with their creation poses; these pieces have no procedural
default, and the core does not invent a lost pose. AD-087 does not migrate existing drafts.

## Verification

```sh
node --no-warnings scripts/catalog-generate.mjs --no-dist
node --no-warnings --test test/server/edit-commands-v2.test.mjs
node prototype/wireframe/commands-v2.e2e.mjs http://127.0.0.1:5186/
```

Run browser tests under the shared e2e lock. The new module contract checks 1440px
and 390px. AD-088 wires the editor page to these commands for rooms saved as v2 (see roomstate-v2-editor.md).

## Catalogue commands and fit (AD-084)

The same `apply`/`validate`/`describe` entry points now accept:

```js
{op:'addCatalogFurniture', selection:{itemId,variantIndex,finishOptionId?}, position?:{x,z}, rotationY?:0, sizeMm?, quote?}
{op:'replaceCatalogFurniture', target:instanceId, selection:{itemId,variantIndex,finishOptionId?}, rotationY?, sizeMm?, quote?}
{op:'setFurnitureFinish', target:instanceId, finishOptionId}
```

Dimensions use integer millimetres in the catalogue frame. Replacement retains
identity, actual pose (unless `rotationY` is given: AD-102, a trial product takes `replacementAngle`), flags and attachments. Room-mode replacement preserves the
existing frozen dimensions unless the caller explicitly supplies new dimensions;
new room-mode placements without dimensions start at the shared layout-rule minimum.
Fixed/variant items always use catalogue dimensions. Replacing a product clears its
old quote; the caller may supply the new receipt. New writes reject discontinued
selections and invalid finishes, while old placements remain readable. A finish is
allowed only on a product with selectable finishes. The validator also applies the
existing collision, doorway and walkway checks; callers must validate before apply.
Successful catalogue verdicts include `adjusted`, `sizeAdjusted` and `unresolved`.
The internal `applyCatalogCommand` dispatcher produces these reports alongside
`state`; callers continue using the public `validate` and state-only `apply` contract.

`placement-fit.js` is browser-safe. `reconcilePlacementSizes(state, room, catalog,
{context})` normalizes the structure, repairs catalogue dimensions, and reports
`sizeAdjusted: [{room,instanceId,from,to}]` in millimetres. Fixed overrides are removed
and report the resolved catalogue dimensions (`from: null` means absent). User range
sizes floor from the minimum after bounding; default/removed range sizes are bounded
without snapping. Invalid document structure is rejected before repair. Unknown
items/finishes are preserved and reported as `unresolved`, never converted to zero
size or deleted. Room-rule minima come from `layout.js`; an impossible minimum is
an error. Island length has no procedural minimum other than a positive stored mm.

`fitPlacements({key,w,d,catalog,state}, {remove?,clampAll?,context?})` also accepts
`geometry: {w,d}` or browser `edits` and returns:

```js
{ok,state,adjusted,sizeAdjusted,removed,outside,unknownRemovals,unresolved,errors,code?}
```

`context: 'import'` (default) repairs room-mode dimensions to their rule minima and
rotated room bounds. `context: 'room-resize'` preserves frozen room dimensions and
only tests/translates groups. No write is committed when `ok` is false: `state` is
the original input; reports describe proposed corrections or unresolved problems.
Unknown groups remain intact and are reported for a catalogue-update notice.
An unresolved size is never treated as an empty footprint.

Outside share uses actual rotated polygon area. At most 50% outside is clamped;
more than 50% requires explicit `remove: Set<instanceId>` or `clampAll: true`.
Oversized groups reject even with clampAll. Attachments translate rigidly, and
removing only a child leaves the parent intact. Explicit removals must name an
eligible piece more than half outside. Removed defaults are not room occupants.
All position reports use instance IDs, metres, and the legacy `room/id` aliases.
`server/furniture-fit.js:fitRoomState` dispatches v2 to this exact function; existing
v1 behavior is unchanged. PostgreSQL/API v2 persistence remains AD-061 B-061-6b;
the page/draft integration remains AD-088/089.

## Group move (AD-099)

Several pieces can be moved by one shift as one step. It is a page-level step, not a new RoomState command: `lib/group-move.js`
`planGroupMove(room, keys, dx, dz)` writes ordinary `move` commands for each member, so the state, the v1/v2 dispatch and the
room-edit write (`commands:[…]`) are the ones a single move uses. Nothing in v1/v2 command handling changed.

- **Who joins:** two or more pieces the owner picked (Shift-click, or the editor's 「多選」 tool, in the plan and in 3D). A fixed fitting,
  a locked piece and a removed piece cannot join; the reason is the one a single move gives.
- **How it is checked:** the group is written first, farthest in the direction of travel first, and then every member is validated
  where it ends up in the finished room. Checking one by one against the room as it was would call two pieces that move together a
  collision. A piece a bedside table follows with its bed is not shifted twice.
- **All or nothing:** a member that would leave the room, slide along a wall (a `clamped` verdict), hit something or break the walkway
  refuses the whole group, with that member's reason. Nothing is written.
- **One step:** the page records one history row 「N 件家具已一起移動」 (one undo), and sends all the commands in one room-edit write.
- **3D:** `createEditor` keeps the group (`group()`, `setGroup()`, `setMulti()`), draws feet frames for each member and, while dragging,
  a ghost of every member (`ghostPoses` with `{op:'moveGroup', targets, dx, dz}`). The page answers with `validateGroup`.
- A single piece's drag, key and menu paths are untouched; choosing a piece on its own ends a group.
