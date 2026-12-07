-- room-edit idempotency (AD-004): the client sends a uuid operationId with every apply, undo, redo and resize.
-- The event that commits the operation keeps the id, a hash of the validated request and the 200 receipt, so a retry
-- returns the same receipt and a reused id with another request is refused. Written in the same statement as the room.
alter table layout_events
  add column operation_id   uuid,
  add column request_sha256 bytea check (request_sha256 is null or octet_length(request_sha256) = 32),
  add column receipt        jsonb check (receipt is null or octet_length(receipt::text) <= 131072);

create unique index layout_events_operation on layout_events (project_id, operation_id) where operation_id is not null;
