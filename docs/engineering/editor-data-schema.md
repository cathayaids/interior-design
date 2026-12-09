# Editor API and database schema

Status: design record for review. The baseline is the AD-018 integration commit. The migrations linked below define the current tables and the new RoomState write constraint. The OpenAPI draft defines planned behavior where an operation is marked `x-status: planned`. The construction records and receipt storage described here are proposals.

- [OpenAPI 3.1 contract v2.2 (current draft)](editor-openapi-v2.yaml), [what changed from v1](api-v2-changes.md)
- [OpenAPI 3.1 contract v1 (AD-046, old version)](editor-openapi.yaml)
- [Shared conventions for every module](module-conventions.md), [furniture catalogue tables](catalog-tables.md), [catalogue management API](catalog-admin.md)
- [Base PostgreSQL tables](../../db/migrations/0001_init.sql)
- [RoomState validation migration](../../db/migrations/0002_room_state_shape.sql)
- [Current room-state implementation](../../prototype/fast-route/lib/edit-commands.js)

## Where JSONB lives

Each JSON document occupies one column value in one row. A project has multiple rows across these tables, so editing one room updates its row instead of rewriting the entire project.

| Table | Key | Columns and document boundaries |
| --- | --- | --- |
| `projects` | `id` | Keep ownership, timestamps, catalog version and confirmed HomeModel version as columns. `meta JSONB` stores project settings. |
| `home_versions` | `(project_id, version)` | One `model JSONB` value per whole-home geometry revision, with status and source metadata in columns. |
| `rooms` | `(project_id, room_key)` | One `state JSONB` value per room. Separate `geometry JSONB` and optional `frame JSONB` values hold room inputs and coordinates. Keep `version` and `home_room_id` as columns. Geometry derived from HomeModel has the confirmed HomeModel as its source. |
| `layout_events` | Unique `(project_id, room_key, version)` | One `commands JSONB` array and an optional `state_after JSONB` snapshot per event. Read the current layout from `rooms.state`. |
| `layout_events` receipt columns (`0006_room_edit_receipts.sql`) | Partial unique `(project_id, operation_id)` where `operation_id` is not null | Not a separate table: the migration adds `operation_id`, `request_sha256` and `receipt` to `layout_events`, so a resent operation returns the stored receipt instead of writing again (AD-046). |
| Furniture catalog | Stable item ID and variant index | AD-045 proposes versioned catalog files as the source, with database projections for search when needed. Store asset references and placement rules in the catalog. |
| `construction_revisions` (proposed) | `(project_id, version)` | See the construction section below. |

The RoomState constraint requires a JSON object with numeric version 1. The positions map may be omitted; when present it must be an object and every entry must contain numeric x and z. The new migration checks existing room rows before it succeeds. Normalize invalid legacy rows through an explicit data migration before retrying; the constraint does not rewrite them. The current migration caps `rooms.state` at 64 KiB and `home_versions.model` at 512 KiB, measured as JSON text bytes in PostgreSQL. GLB files, textures and drawing exports belong in asset storage. Persist stable references in structured records.

This example is one `rooms.state` value, abbreviated to the relevant v1 fields:

```json
{
  "v": 1,
  "positions": { "sofa": { "x": -1.75, "z": 0.4 } },
  "rotations": { "sofa": 1.5707963267948966 }
}
```

## Entity relationships

Solid identifying lines show child records whose keys include the parent key. Dashed lines show non-identifying relationships. This diagram covers the existing project tables:

```mermaid
erDiagram
    PROJECTS ||--o{ ROOMS : contains
    PROJECTS ||--o{ HOME_VERSIONS : versions
    PROJECTS |o..o{ AI_REQUESTS : logs
    ROOMS ||--o{ ROOM_SKETCHES : stores
    ROOMS ||..o{ LAYOUT_EVENTS : records
    AI_REQUESTS |o..o{ LAYOUT_EVENTS : may_explain
```

- `rooms` uses `(project_id, room_key)` as its identity. A URL or API can carry the two IDs without adding a second room identifier. `home_room_id` refers to a room inside the confirmed HomeModel JSON document. Validate that reference in the application.
- Furniture state stays in `rooms.state`. The room owns its furniture instance identifiers. A new relational furniture table is useful once the product requires independent writes to placements or frequent cross-project queries.
- Keep status on the entity it describes. `home_versions.status` already tracks draft or confirmed. Project archival and drawing issuance, if added, have separate statuses. The browser owns pending sync and preview states.
- The current owner-key flow uses `projects.owner_key_hash`. If accounts are introduced, store `projects.owner_user_id` as a foreign key to `users.id`. Resolve the user from authenticated request context and authorize writes through the project. Do not copy the owner ID into each room or furniture state. Retain a migration path for existing owner-key projects.

Proposed tables by trigger:

| When needed | Tables and keys |
| --- | --- |
| Room-edit retry guarantees | Implemented by `0006_room_edit_receipts.sql`: `operation_id`, `request_sha256` and `receipt` columns on `layout_events` with a partial unique index on `(project_id, operation_id)`; no separate `room_edit_receipts` table. |
| Introduce account ownership | `users(id)` and `projects.owner_user_id`. A project-owner index supports listing owned projects. |
| Introduce editable collaboration | `project_members(project_id, user_id, role)` with a composite primary key and foreign keys to both parents. |
| Issue reviewed construction drawings | `site_surveys(project_id, version)`, `construction_revisions(project_id, version)`, and revision-scoped `construction_elements`, `service_points`, `finish_specs` and `drawing_issues`. |

```mermaid
erDiagram
    USERS |o..o{ PROJECTS : owns
    USERS ||--o{ PROJECT_MEMBERS : joins
    PROJECTS ||--o{ PROJECT_MEMBERS : grants_role
    ROOMS ||--o{ ROOM_EDIT_RECEIPTS : records
    PROJECTS ||--o{ SITE_SURVEYS : measures
    PROJECTS ||--o{ CONSTRUCTION_REVISIONS : issues
    SITE_SURVEYS ||..o{ CONSTRUCTION_REVISIONS : informs
    HOME_VERSIONS ||..o{ CONSTRUCTION_REVISIONS : supplies_geometry
    CONSTRUCTION_REVISIONS ||--o{ CONSTRUCTION_ELEMENTS : specifies
    CONSTRUCTION_REVISIONS ||--o{ SERVICE_POINTS : locates
    CONSTRUCTION_REVISIONS ||--o{ FINISH_SPECS : specifies
    CONSTRUCTION_REVISIONS ||--o{ DRAWING_ISSUES : publishes
```

## Edit and render

1. Dragging and accepted AI proposals both produce edit commands. The editor validates and applies commands locally, recomputes the layout and updates the 2D drawing and Three.js scene. Drag previews can stay in the browser.
2. The planned `POST /api/room-edit` write receives `projectId`, `room`, `action`, `operationId`, `baseVersion` and `commands` for an apply operation. The browser can send this after its local update.
3. The server authorizes the request and checks for an existing receipt before checking the room version. A matching replay returns the original response. Reusing the ID with a different payload returns `409 operation_id_reused`. A new request with an old room version returns `409 version_conflict`.
4. The server validates against the current room and commits the accepted room state, history event and receipt atomically. It returns the confirmed state and version so the browser can reconcile its optimistic update.

The planned OpenAPI write contract requires `target` and numeric room-local `x` and `z` on a `move` command. Position entries in `RoomState` use the same coordinate shape. The legacy model endpoint retains its relative move response. Runtime handlers must still verify that the target exists, is unlocked and can fit at the destination. The new constraint covers persisted position shape; it does not introduce the planned HTTP write handler.

## Space and furniture

- Store the full room interior polygon in HomeModel as an ordered array of whole-home `[x, z]` points in metres. Store wall segments, wall-linked openings, columns and beams with stable references. Keep the real polygon for floor generation and fit checks. Inner floor voids require a future schema revision and support in area, rendering and placement calculations.
- Normalize asset fronts to `+Z`. Asset import rotation is catalog metadata. Furniture placement rotation is room data, in radians about the vertical axis. Resolve model and texture references through their catalog release.
- Candidate additions are per-variant clearance zones, named material slots and per-instance mounting references. A fixed cabinet can reference a wall segment, keep its door facing the aisle and expose distinct door and cabinet finish slots. Sample clearance values are design inputs, subject to product and site verification.
- RoomState v1 stores overrides over default positions. For reproducible saved layouts, retain the catalog release and resolve the default layout by a fixed version, or migrate to a room snapshot of explicit furniture instances. Review legacy IDs and migration before adopting a snapshot. When a confirmed HomeModel changes its room frame, map furniture through whole-home coordinates and recheck placement.

## Catalog-backed furniture contract (proposed)

The OpenAPI contract separates catalog definitions from room placements. One catalog variant supplies physical dimensions in metres, a shared asset ID, editable material slots, and curated finish options. Each option maps slot IDs to shared finish IDs. The published release contains the referenced assets and finishes and stays available by version. Imported asset rotation is in degrees; placed rotation is in room-local radians.

RoomState v2 references the project catalog version. Each placement contains a room-unique instance ID, an item ID and stable variant index, optional finish option, position and orientation. Omitting the finish option selects the pinned release's default, or the asset materials if no default is declared. Sizes are the catalogue's, except that range items (the rug) and room-sized pieces keep their own `sizeMm`, and the homeowner's own pieces are `custom` placements with their measured size (AD-081, decisions D1, D3, D15). Floors and walls keep a separate map of catalog finish IDs. The normaliser is `normalizeRoomStateV2` in `prototype/fast-route/lib/room-state-v2.js`; the schema is `RoomStateV2` in `editor-openapi-v2.yaml`. A v1 room becomes v2 through `convertV1ToV2(room, stateV1, catalog)` in `prototype/fast-route/lib/room-convert.js` (AD-083): every placement is computed with today's `roomLayout()`, so the converted room draws where v1 drew it, and everything v2 cannot keep as it was (an item not in the catalogue, a finish the item does not have, a size the catalogue corrects, a rug the homeowner resized off the size step, a piece the room was too small for or its shell did not fit, an edit that belongs to no piece) comes back in `losses` instead of disappearing.

```json
{
  "v": 2,
  "placements": [
    {
      "instanceId": "chair-01",
      "selection": { "itemId": "lib:chair-a", "variantIndex": 0 },
      "position": { "x": -1, "z": 0.8 },
      "rotationY": 0
    },
    {
      "instanceId": "chair-02",
      "selection": { "itemId": "lib:chair-a", "variantIndex": 0, "finishOptionId": "olive-oak" },
      "position": { "x": 1.2, "z": 0.8 },
      "rotationY": 1.5707963267948966
    }
  ],
  "surfaceFinishes": { "floor": "floor/oak" }
}
```

Both instances resolve to the same model and dimensions. The selected finish is a per-instance override of the catalog default. The planned `addCatalogFurniture`, `setFurnitureFinish` and `replaceCatalogFurniture` commands use the existing room-edit route and version checks. Use null to reset a finish selection. A replacement keeps the same instance ID and pose and is checked using the new size. Keep room layout alternatives and OpenUSD export independent of catalog furniture variants.

The schema checks document shapes. The catalog publisher checks unique variant and option IDs, default membership, slot mappings and references. The server checks that selections resolve in the pinned release, the selected option belongs to the selected variant, and historical items remain resolvable. Check availability before accepting a new placement. Resolve actual dimensions before checking placement constraints.

RoomState v1 remains readable. Its JSONB constraint is still v1-only. Before enabling v2 writes, implement the resolver and readers, extend database validation in a new migration and define migration handling for legacy custom furniture and dimensions. Keep v1 if conversion would lose information. This is an API contract update; it does not activate v2 persistence or modify the running editor.

## Construction data (proposed)

Keep construction records separate from editable furniture state. Use stable element IDs to connect a source room or wall to scope, dimensions, specifications and drawings. A revision should reference the measured survey, HomeModel version, and the layout snapshot used for issue.

| Record | Minimum design inputs |
| --- | --- |
| Site survey | Measurement date and source, datum, measured dimensions and elevations, existing service points and unresolved measurements. |
| Construction element | Keep, remove or add; room/wall reference; set-out dimensions and elevations; material and fixing/detail references. |
| Service point | Type, position and elevation, equipment or circuit reference where applicable, and verification status. |
| Finish specification | Surface reference, material, thickness, substrate and edge treatment. |
| Drawing issue | Drawing number, scale, revision, immutable file and input references, issue date and reviewer. |

Generate draft plans, elevations, sections and schedules from those records. Issue a frozen revision only after the required measurements and specifications have been reviewed. The current prototype generates drawing drafts with some illustrative service and height values. This proposal does not add construction endpoints, deploy migrations, or change current save behavior.


## OpenUSD concepts and their product equivalents

[OpenUSD properties](https://openusd.org/release/intro.html) distinguish typed attributes, such as transforms, from relationships to other scene objects. In the application, a property such as `rotationY` is a typed JSON field in `FurniturePlacement`. `selection.itemId` and `assetId` link catalog records. OpenAPI describes the shape and units crossing HTTP; the database defines keys and storage constraints. The exporter would map those fields and references to USD attributes and relationships.

| USD concept | Product equivalent | Status |
| --- | --- | --- |
| Reference | Placement selects an item and variant. The variant references a shared catalog asset. | Shared GLB loading exists; the cleaner v2 reference shape is defined in the API draft. |
| Layer | HomeModel geometry, saved layout and transient AI preview have separate lifetimes. A drawing issue pins its inputs. | These are scoped data boundaries, not a general USD layer stack. Drawing issuance remains proposed. |
| VariantSet | Catalog size variants and curated material sets select alternatives independently. Room A/B layouts would save separate snapshots against a fixed HomeModel version. | Catalog options are typed here. Room A/B persistence and USD VariantSet export remain proposals. |
| Payload | A placeholder can render while the chosen GLB loads on demand. | The web editor has a similar loading strategy. No USD payload is authored or required by this API. |

## OpenUSD scene exchange (proposed)

[OpenUSD](https://openusd.org/release/intro.html) can compose a scene from layered geometry, furniture assets and material overrides. Treat it as an optional export for a confirmed external 3D workflow. HomeModel and RoomState remain the inputs for editing, permissions, collision checks, and drawing generation. The browser continues to load catalog GLB assets for its interactive editor.

Start with one room and one-way export. Map stable room and furniture IDs, units, vertical axis, asset transforms and named material overrides. Test the resulting scene in the actual target tool before promising a round trip. If the product needs export history, add `scene_exports` with project ID, pinned HomeModel and room versions, export format and asset reference. This is a design option, not an implemented exporter.
