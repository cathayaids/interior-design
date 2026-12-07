-- Keep the original create response even after project metadata or room versions change.
alter table projects add column import_receipt jsonb;
