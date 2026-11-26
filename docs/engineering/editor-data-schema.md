# Editor API and database schema

Status: design record for review. The baseline is the AD-018 integration commit. The migration linked below defines the current tables. The OpenAPI draft defines planned behavior where an operation is marked `x-status: planned`. The construction records and receipt storage described here are proposals.

- [OpenAPI 3.1 contract (AD-046 draft)](editor-openapi.yaml)
- [Existing PostgreSQL migration](../../db/migrations/0001_init.sql)
- [Current room-state implementation](../../prototype/fast-route/lib/edit-commands.js)

## Where JSONB lives

Each JSON document occupies one column value in one row. A project has multiple rows across these tables, so editing one room updates its row instead of rewriting the entire project.

| Table | Key | Columns and document boundaries |
| --- | --- | --- |
| `projects` | `id` | Keep ownership, timestamps, catalog version and confirmed HomeModel version as columns. `meta JSONB` stores project settings. |
| `home_versions` | `(project_id, version)` | One `model JSONB` value per whole-home geometry revision, with status and source metadata in columns. |
| `rooms` | `(project_id, room_key)` | One `state JSONB` value per room. Separate `geometry JSONB` and optional `frame JSONB` values hold room inputs and coordinates. Keep `version` and `home_room_id` as columns. Geometry derived from HomeModel has the confirmed HomeModel as its source. |
| `layout_events` | Unique `(project_id, room_key, version)` | One `commands JSONB` array and an optional `state_after JSONB` snapshot per event. Read the current layout from `rooms.state`. |
| `room_edit_receipts` (proposed) | `(project_id, room_key, operation_id)` | Room foreign key, request digest, original response JSONB, and timestamp. Keep receipts with the project as specified by AD-046. |
| Furniture catalog | Stable item ID and variant index | AD-045 proposes versioned catalog files as the source, with database projections for search when needed. Store asset references and placement rules in the catalog. |
| `construction_revisions` (proposed) | `(project_id, version)` | See the construction section below. |

JSONB documents have documented schemas and server-side validation. The current migration caps `rooms.state` at 64 KiB and `home_versions.model` at 512 KiB, measured as JSON text bytes in PostgreSQL. GLB files, textures and drawing exports belong in asset storage. Persist stable references in structured records.

This example is one `rooms.state` value, abbreviated to the relevant v1 fields:

```json
{
  "v": 1,
  "positions": { "sofa": { "x": -1.75, "z": 0.4 } },
  "rotations": { "sofa": 1.5707963267948966 }
}
```

## Edit and render

1. Dragging and accepted AI proposals both produce edit commands. The editor validates and applies commands locally, recomputes the layout and updates the 2D drawing and Three.js scene. Drag previews can stay in the browser.
2. The planned `POST /api/room-edit` write receives `projectId`, `room`, `action`, `operationId`, `baseVersion` and `commands` for an apply operation. The browser can send this after its local update.
3. The server authorizes the request and checks for an existing receipt before checking the room version. A matching replay returns the original response. Reusing the ID with a different payload returns `409 operation_id_reused`. A new request with an old room version returns `409 version_conflict`.
4. The server validates against the current room and commits the accepted room state, history event and receipt atomically. It returns the confirmed state and version so the browser can reconcile its optimistic update.

OpenAPI's generic `EditCommand` draft currently requires `op`. A proposed refinement is a `oneOf` schema by operation. For `move`, require `op: move`, a furniture instance identifier, and numeric `x` and `z` in room-local metres. Runtime checks still validate the target, its lock and the destination. The vendored OpenAPI draft retains its existing contract until that refinement is reviewed.

## Space and furniture

- Store the full room interior polygon in HomeModel as an ordered array of whole-home `[x, z]` points in metres. Store wall segments, wall-linked openings, columns and beams with stable references. Keep the real polygon for floor generation and fit checks. Inner floor voids require a future schema revision and support in area, rendering and placement calculations.
- Normalize asset fronts to `+Z`. Asset import rotation is catalog metadata. Furniture placement rotation is room data, in radians about the vertical axis. Resolve model and texture references through their catalog release.
- Candidate additions are per-variant clearance zones, named material slots and per-instance mounting references. A fixed cabinet can reference a wall segment, keep its door facing the aisle and expose distinct door and cabinet finish slots. Sample clearance values are design inputs, subject to product and site verification.
- RoomState v1 stores overrides over default positions. For reproducible saved layouts, retain the catalog release and resolve the default layout by a fixed version, or migrate to a room snapshot of explicit furniture instances. Review legacy IDs and migration before adopting a snapshot. When a confirmed HomeModel changes its room frame, map furniture through whole-home coordinates and recheck placement.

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
