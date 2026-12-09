# RoomState v2 rendering (AD-086)

`roomLayout({ ...room, edits: stateV2, catalog })` dispatches to
`layoutFromPlacements(room, catalog)`. `catalog` is an AD-082 resolver. The browser
installs the resolver from AD-075's API/cached document before rendering; explicit
per-room resolvers remain available to tests and server callers.

The existing layout shape is retained. The procedural layout supplies the room
shell and fixture drawing frames, while placements supply furniture positions,
rotations and frozen dimensions. Room resizing does not clamp or recompute them.
No conversion `keyMap` or v1 edits are required by the renderer. System pieces keep
existing drawing slots; free pieces use `own:<instanceId>` / `added:<instanceId>`.
`geometry.instanceKeys` maps placement identity to drawing keys. Drawn pieces also
expose non-enumerable `instanceId` and `attachedTo` metadata.

Unknown items, variants, finishes, missing dimensions and surface finishes appear
in `geometry.unresolved`. An unknown finish keeps the item visible. Rendering never
rewrites or removes the saved placement. The editor uses the existing storage
notice style for `型錄需要更新`.

Material and quote adapters expose the legacy read fields expected by the current
consumers. `placementReadView` exposes these fields non-enumerably: serializing the
view still produces exactly the original v2 JSON. This is a read adapter, not a
conversion back to v1 and not the v2 command implementation.

`transformPlacementGroup(state, instanceId, {position, rotationY})` returns a new
state with the main piece and its directly attached companions transformed rigidly.
AD-087 must validate commands, detach independent moves, enforce fixed/locked
constraints and keep `nextInstance` monotonic across undo. This helper does not
perform those command responsibilities. Existing drafts are not automatically
converted by AD-086; editor commands and draft conversion follow in AD-087–089.

## Verification

Run the normal catalogue generation, then:

```sh
node --no-warnings --test test/server/placements-layout.test.mjs test/server/room-convert.test.mjs
```

All 25 AD-085 rooms pass through the production `roomLayout` dispatcher, including
sceneSpec, construction drawings, quote, compliance, feng shui and material
adapters. Free-piece names are canonicalized before hashing; coordinates, meshes,
materials and prices are not normalized away. A curated product's explicitly
reported size loss is applied only to that reference product, while an independent
raw scene assertion requires differences to name exactly the converter's size
losses. The golden file is never rewritten by these tests.

`prototype/wireframe/catalog.e2e.mjs` checks the browser-installed v2 resolver on
first load, cached reload, revision change and offline reload. It also checks that
an unknown item is reported without mutating state. The existing AD-083 helper now
calls the production renderer and only translates test piece names.
