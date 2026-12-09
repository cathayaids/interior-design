-- Keep the original create response even after project metadata or room versions change.
-- AD-115: was 0003_project_import_receipt.sql, which shared its number with main's 0003_photo_renders.sql. Databases
-- that ran the old name already have the column, so this file only adds what is missing.
alter table projects add column if not exists import_receipt jsonb;
