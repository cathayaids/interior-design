-- Backend phase 1: projects, rooms, edit history, AI request log and HomeModel versions.
-- Design: OpenBot Shared/interior-design/backend-design.md sections 2 and 8; contract: docs/engineering/backend-api.md.
-- Every write the API makes is a single statement (CTEs), so this schema works through transaction-mode poolers.

create extension if not exists pgcrypto;   -- gen_random_uuid()

create table projects (
  id                 text primary key check (id ~ '^p_[A-Za-z0-9_-]{22}$'),
  name               text not null check (char_length(name) between 1 and 60),
  owner_key_hash     bytea not null check (octet_length(owner_key_hash) = 32),   -- sha256(ownerKey); the key is never stored
  share_token_hash   bytea unique check (share_token_hash is null or octet_length(share_token_hash) = 32),
  import_id          uuid unique,                                                -- localStorage migration idempotency
  meta               jsonb not null default '{}'::jsonb check (octet_length(meta::text) <= 262144),
  meta_version       integer not null default 1 check (meta_version >= 1),
  catalog_version    text not null check (char_length(catalog_version) between 1 and 64),
  home_version       integer,                                                    -- confirmed HomeModel version the rooms are built from
  home_draft_version integer,                                                    -- latest draft on 確認你家
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table rooms (
  project_id   text not null references projects(id) on delete cascade,
  room_key     text not null check (room_key ~ '^[a-z0-9-]{1,16}$'),
  position     smallint not null check (position between 0 and 29),
  space        text not null check (char_length(space) between 1 and 8),
  name         text check (char_length(name) <= 16),
  geometry     jsonb not null check (octet_length(geometry::text) <= 65536),
  state        jsonb not null check (octet_length(state::text) <= 65536),        -- RoomState without sketches
  version      integer not null default 1 check (version >= 1),
  home_room_id text,
  frame        jsonb,
  updated_at   timestamptz not null default now(),
  primary key (project_id, room_key),
  unique (project_id, position) deferrable initially deferred
);

create table room_sketches (
  project_id text not null,
  room_key   text not null,
  piece_id   text not null check (char_length(piece_id) between 1 and 16),
  data_url   text not null check (octet_length(data_url) <= 204800),
  primary key (project_id, room_key, piece_id),
  foreign key (project_id, room_key) references rooms(project_id, room_key) on delete cascade
);

create table ai_requests (
  id                  uuid primary key default gen_random_uuid(),
  project_id          text references projects(id) on delete set null,
  room_key            text,
  room_version        integer,
  mode                text not null check (mode in ('hybrid', 'live')),
  provider            text check (char_length(provider) <= 120),
  outcome             text not null check (outcome in ('ok', 'blocked', 'unknown', 'failed')),
  error_code          text check (char_length(error_code) <= 32),
  prompt_tokens       integer, completion_tokens integer, reasoning_tokens integer, cached_tokens integer,
  cost_usd            numeric(12, 6),
  latency_ms          integer not null check (latency_ms >= 0),
  proposed            jsonb not null default '[]'::jsonb,
  sentence            text check (char_length(sentence) <= 500),
  sentence_expires_at timestamptz,
  created_at          timestamptz not null default now(),
  check (sentence is null or sentence_expires_at is not null)   -- a stored sentence always has an expiry
);
create index ai_requests_created_at on ai_requests (created_at);
create index ai_requests_sentence_expiry on ai_requests (sentence_expires_at) where sentence is not null;
create index ai_requests_project on ai_requests (project_id) where project_id is not null;

create table layout_events (
  id               bigint generated always as identity primary key,
  project_id       text not null,
  room_key         text not null,
  version          integer not null,                     -- room version after this event
  kind             text not null check (kind in ('apply', 'undo', 'redo', 'resize', 'import')),
  actor            text not null check (actor in ('owner', 'ai', 'system')),
  commands         jsonb not null default '[]'::jsonb,
  label            text check (char_length(label) <= 200),
  state_after      jsonb,                                -- full snapshot; trimmed to null beyond the newest 60 per room
  reverts_event_id bigint references layout_events(id) on delete set null,
  reverted         boolean not null default false,
  ai_request_id    uuid references ai_requests(id) on delete set null,
  created_at       timestamptz not null default now(),
  foreign key (project_id, room_key) references rooms(project_id, room_key) on delete cascade,
  unique (project_id, room_key, version)
);
create index layout_events_project_latest on layout_events (project_id, id desc);

create table home_versions (
  project_id    text not null references projects(id) on delete cascade,
  version       integer not null check (version >= 1),
  status        text not null check (status in ('draft', 'confirmed')),
  model         jsonb not null check (octet_length(model::text) <= 524288),
  schema        text not null default 'homemodel/1',
  source_kind   text not null check (source_kind in ('legacy', 'manual', 'image', 'pdf', 'dxf', 'roomplan', 'ifc', 'glb', 'obj')),
  source_sha256 bytea check (source_sha256 is null or octet_length(source_sha256) = 32),
  actor         text not null check (actor in ('owner', 'system')),
  created_at    timestamptz not null default now(),
  primary key (project_id, version)
);
