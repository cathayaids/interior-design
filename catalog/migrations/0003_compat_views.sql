-- AD-071 (B4): read-only views with the table names and columns of the old trial database (catalog/demo-catalog.mjs,
-- the 2026-11-26 snapshot), so api/curate-space.js, catalog/space-curator.mjs and scripts/product-model-api.mjs
-- run unchanged on the furniture catalogue. Views only: nothing is copied, and they are not writable.
-- Remove a view when its last reader moves to the catalogue tables.
PRAGMA user_version = 3;

-- Trial products (mock-*). Sizes are the supplier-stated ones (offer.stated_*), exactly what the old table held;
-- the variant's own size is the measured model and stays in variant. available = the item is active and in stock.
CREATE VIEW mock_quote_product AS
SELECT i.id AS id,
       json_extract(i.data_json, '$.legacyCategory') AS category,
       i.name AS name,
       v.name AS variant,
       o.stated_w_mm AS width_mm, o.stated_d_mm AS depth_mm, o.stated_h_mm AS height_mm,
       o.price_twd AS price_twd,
       (SELECT json_group_array(t.tag) FROM item_tag t WHERE t.item_id = i.id) AS style_tags,
       CASE WHEN i.status = 'active' AND v.status = 'active' AND o.in_stock = 1 THEN 1 ELSE 0 END AS available
FROM item i
JOIN variant v ON v.item_id = i.id AND v.idx = 0
JOIN offer o ON o.item_id = i.id AND o.variant_idx = 0 AND o.supplier_id = 'mock'
WHERE i.id GLOB 'mock-*';

-- Curated sets. style is the old style key (alias 'style' scope, e.g. muji → style:JP), room_type the space.
CREATE VIEW style_set AS
SELECT s.id AS id, s.version AS version,
       coalesce((SELECT a.legacy FROM alias a WHERE a.scope = 'style' AND a.target_kind = 'style' AND a.target_id = s.style_id
                 ORDER BY a.legacy LIMIT 1), s.style_id) AS style,
       s.space AS room_type, s.name AS name, s.min_w_mm AS min_width_mm, s.min_d_mm AS min_depth_mm, s.published AS published
FROM curated_set s;

CREATE VIEW style_set_item AS
SELECT set_id, set_version, slot, item_id AS product_id, quantity, left_mm, center_z_mm, rotation
FROM curated_set_item;

-- Public assets. category comes from the index tag category:<name>; that tag is not one of the searchable tags.
CREATE VIEW public_asset AS
SELECT a.id AS id, a.name AS name,
       (SELECT substr(t.tag, 10) FROM asset_tag t WHERE t.asset_id = a.id AND t.tag GLOB 'category:*' LIMIT 1) AS category,
       a.source_url AS source_url, a.preview_url AS preview_url, a.file_index_url AS file_index_url,
       a.licence_id AS license, a.version_ref AS version_ref, a.repeat_x_mm AS repeat_x_mm, a.repeat_y_mm AS repeat_y_mm,
       a.kind AS kind, a.review_state AS review_state
FROM asset a;

CREATE VIEW public_asset_tag AS
SELECT asset_id, tag FROM asset_tag WHERE tag NOT GLOB 'category:*';

CREATE VIEW public_asset_surface AS
SELECT asset_id, surface FROM asset_surface;
