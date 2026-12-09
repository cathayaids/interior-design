-- room-edit idempotency (AD-004): the client sends a uuid operationId with every apply, undo, redo and resize.
-- The event that commits the operation keeps the id, a hash of the validated request and the 200 receipt, so a retry
-- returns the same receipt and a reused id with another request is refused. Written in the same statement as the room.
-- AD-115: was 0004_room_edit_receipts.sql, which shared its number with main's 0004_ai_request_quota.sql. Databases
-- that ran the old name already have these columns and the index, so this file only adds what is missing.
alter table layout_events
  add column if not exists operation_id   uuid,
  add column if not exists request_sha256 bytea check (request_sha256 is null or octet_length(request_sha256) = 32),
  add column if not exists receipt        jsonb check (receipt is null or octet_length(receipt::text) <= 131072);

create unique index if not exists layout_events_operation on layout_events (project_id, operation_id) where operation_id is not null;
