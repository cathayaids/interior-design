-- Apply after AD-045 creates the read-only catalog_items and catalog_variants
-- projections. Move into db/migrations with the next sequence number at integration.
-- Canonical records still live in the versioned catalog source.
alter table catalog_items
  add column clearance jsonb check (jsonb_typeof(clearance) = 'object'),
  add column clearance_source text check (clearance_source in ('measured', 'written', 'derived')),
  add column specs jsonb check (case when jsonb_typeof(specs) = 'object'
    then specs - array['material', 'care', 'warranty', 'origin', 'assemblyUrl'] = '{}'::jsonb
    else specs is null end),
  add column needs text[],
  add column knockdown boolean,
  add constraint catalog_items_clearance_source_pair check ((clearance is null) = (clearance_source is null));

alter table catalog_variants
  add column clearance jsonb check (jsonb_typeof(clearance) = 'object'),
  add column clearance_source text check (clearance_source in ('measured', 'written', 'derived')),
  add column specs jsonb check (case when jsonb_typeof(specs) = 'object'
    then specs - array['material', 'care', 'warranty', 'origin', 'assemblyUrl'] = '{}'::jsonb
    else specs is null end),
  add column needs text[],
  add column knockdown boolean,
  add constraint catalog_variants_clearance_source_pair check ((clearance is null) = (clearance_source is null));
