# AD-054 placement constraints

The engine evaluates placements on the server or in the browser using the same plain data and functions. This delivery contains the three high-level actions' validation stage. The integration baseline has no `/api/room-propose` handler or AD-045 catalog publisher. Its current editing flows do not call the new stage.

## Catalog contract

Add the following optional fields to canonical AD-045 item and variant records. Validate each one with [validatePlacementFields](../../prototype/fast-route/lib/placement-catalog.js) before publication. Omitted fields preserve existing catalog and save formats.

| Field | Representation |
| --- | --- |
| `clearance` | Direction map (`front`, `back`, `side`, `left`, `right`) of `{ cm, kind, shareable }`. `cm` is a nonnegative integer. Zero explicitly disables that direction. |
| `clearanceSource` | Required with a clearance map. One of `measured`, `written`, `derived`. |
| `specs` | Display metadata with optional `material`, `care`, `warranty`, `origin` and `assemblyUrl`. Each entry is `{ value, source, date }` with an `official-site`, `catalog` or `manual` source, and an ISO calendar date. |
| `needs` / `knockdown` | Unique string identifiers and a boolean respectively. Reserved for future equipment and access checks. |

`specs` has no pricing or searchable rule fields. Catalog offers remain keyed by the exact item and variant, and placement uses the variant's dimensions independently of the offer. The [additive SQL](../../db/catalog/placement-constraints.sql) extends both generated projections with nullable columns. Apply it after the AD-045 catalog tables exist, using the next migration number. Run the publisher validation before writing search projections. The SQL checks top-level spec fields and the presence of clearance provenance.

The [rule profile](../../prototype/fast-route/lib/placement-rules.js) owns category defaults and the overlap flags. Each clearance default has a required source reference and a publication state. The AD-054 §5 figures are draft. Only a profile with frozen entries activates them, after the PO approves the figures and sources. The sliding-door wardrobe is an item override, with 10 cm as AD-054's illustrative value. A directional override is resolved variant → item → frozen category, with `side` covering left and right at each level. The hinge and drawer formula also needs trusted `mechanism.doorDepthCm` or `mechanism.drawerDepthCm`. The catalog publisher must map the dining-chair and hardware-specific wardrobe and drawer categories using evidence. Generic cabinets receive no guessed hardware rules.

## Validation stage

The planned handler calls `validateRoomDesign(action, context)` from [room-design-validation.js](../../prototype/fast-route/lib/room-design-validation.js) after verifying the room and catalog versions and resolving server-owned inputs. Pass stable placement IDs and selected catalog item/variant records. Rotate each upright footprint about Y, matching the editor's radians and local +Z front. Coordinates and declared geometry are in metres. A fixed variant's dimensions override the item's base dimensions. A layout-generated piece with no catalog dimensions can pass its actual local dimensions in `size`. Pass bottom elevation in `y` for suspended and surface-mounted placements.

Pass geometry in the same frame as placements:

- `bounds` is a rectangular footprint `{ x, z, w, d, turn?, h?, source? }` or a simple room `{ polygon, h?, source? }` with pairs of X/Z coordinates. Shapes with holes need separate obstruction zones. The caller transforms HomeModel room geometry to this frame.
- `zones` contains named door, window, aisle and column boxes with `{ id, kind, x, z, w, d, turn?, y, h, source? }`. Derive their envelopes from room/opening data. Door swing may use a conservative envelope. Use `verifiedEmptyZones` to explicitly confirm a zone type is absent. Missing zones remain unknown. The aisle width awaits the AD-046 product decision.
- `walls` contains usable interior wall-face spans `{ id, segment: [[x1,z1],[x2,z2]], y, h }`. For openings, split spans by height so valid spans exist above and below the opening and no invalid span crosses it. Omitted walls mean unknown. An empty list explicitly means no usable wall.

`assemble` validates generated candidate sets, enforcing required and locked placement IDs. `alternatives` validates each replacement against the full unchanged room. `evaluate` validates the current placement set. Every path returns the same rule IDs, evidence and per-option findings. When all candidates conflict, `assemble` and `alternatives` return `no_fit` and the relevant blockers. A required, wall-bound item with no wall span long enough reports both rules and the minimum width. The engine never deletes a required placement or retries candidate generation. Future `apply-design` must run the same validation in apply mode after checking candidate and room versions.

A collision requires overlap in the oriented horizontal rectangle and in height. The underlay and tuck-under flags allow approved category pairs. Tuck-under is a box-level approximation with an explicitly eligible table/desk and a common floor level. Clearance checks consider the item's own facing, exclude the area from furniture occupancy, and allow it to share the aisle and other shareable areas as configured. Aisle checks still test solid furniture independently. Each hard geometric issue with a shortfall of 2 cm or less becomes a warning. The separate numeric contact epsilon is 0.0000001 metres.

Outputs use `verified`, `derived` and `unverified`. Measured or recorded inputs can be verified. Calculated or approximate inputs are derived. Missing inputs are unverified and create no conflict. Persist the validation's `rulesVersion` on an explicit save or apply, and optionally persist prior conflict summaries if reopening must distinguish existing red conflicts from newly found ones. For an older or unversioned room opened with `mode: 'reopen'`, new conflicts become warnings and the result includes an update notice. Candidate evaluation before apply enforces current rules. The storage hook belongs with AD-046's room lifecycle.

## Verification and release

The synthetic fixture rooms cover permissions to share clearances, geometric separation, missing metadata, clearance thresholds, wall availability and version changes. Run `node --test prototype/fast-route/test/placement-validation.test.mjs`. To compare rule revisions, change the profile version and run `node scripts/compare-placement-rules.mjs before.json after.json`. The JSON report records the fixtures whose validation results changed. Before publishing room templates or category defaults, run the same apply-mode check on the templates with the approved profile and reject candidates with conflicts. The synthetic rooms are the fixture skeleton, including deliberately failing cases.

OpenUSD provides declarative scene interchange and layered editing. UsdPhysics describes colliders for a simulator. Keep three.js for rendering and the shared box-based rules for AD-054. A mesh spatial index such as three-mesh-bvh is useful only if future evidence calls for triangle-level queries. [OpenUSD introduction](https://openusd.org/release/intro.html) · [UsdPhysics schema](https://openusd.org/release/api/usd_physics_page_front.html) · [three.js OBB](https://threejs.org/docs/pages/OBB.html) · [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh)
