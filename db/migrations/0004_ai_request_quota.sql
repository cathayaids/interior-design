-- Each opted-in feature has one row. The next request after expiry resets it in place.
create table ai_request_quota (
  key text primary key,
  used integer not null check (used > 0),
  expires_at timestamptz not null
);
