-- The photo editor uses local drafts. These records provide only the authority to
-- render a registered room photo and the durable quota and result for that room.
create table photo_render_projects (
  id text primary key check (id ~ '^p_[A-Za-z0-9_-]{22}$'),
  import_id uuid not null unique,
  owner_key_hash bytea not null check (octet_length(owner_key_hash) = 32),
  created_at timestamptz not null default clock_timestamp(),
  closed_at timestamptz
);

create table photo_render_rooms (
  project_id text not null references photo_render_projects(id) on delete restrict,
  room_id text not null check (room_id ~ '^[A-Za-z0-9_-]{1,128}$'),
  action_token uuid not null,
  primary key (project_id, room_id)
);

create table photo_render_sources (
  project_id text not null,
  room_id text not null,
  media_id text not null check (media_id ~ '^[A-Za-z0-9_-]{1,128}$'),
  source_sha256 text not null check (source_sha256 ~ '^[0-9a-f]{64}$'),
  primary key (project_id, room_id, media_id),
  foreign key (project_id, room_id) references photo_render_rooms(project_id, room_id) on delete restrict
);

-- A browser may send a smaller copy of the original. Keep the immutable
-- original identity and approve the exact transmitted bytes independently.
create table photo_render_source_payloads (
  project_id text not null,
  room_id text not null,
  media_id text not null,
  upload_sha256 text not null check (upload_sha256 ~ '^[0-9a-f]{64}$'),
  primary key (project_id, room_id, media_id, upload_sha256),
  foreign key (project_id, room_id, media_id)
    references photo_render_sources(project_id, room_id, media_id) on delete restrict
);

create table photo_render_requests (
  id uuid primary key,
  project_id text not null,
  room_id text not null,
  media_id text not null,
  action_token uuid not null,
  input_sha256 text not null check (input_sha256 ~ '^[0-9a-f]{64}$'),
  style_id text not null check (char_length(style_id) between 1 and 64),
  model text not null check (char_length(model) between 1 and 128),
  prompt_version text not null check (char_length(prompt_version) between 1 and 64),
  state text not null check (state in ('dispatching', 'uncertain', 'succeeded', 'failed_no_image')),
  image_bytes bytea check (octet_length(image_bytes) between 1 and 2097152),
  image_sha256 text check (image_sha256 ~ '^[0-9a-f]{64}$'),
  content_type text check (content_type in ('image/jpeg', 'image/webp')),
  image_purged_at timestamptz,
  provider_request_id text check (provider_request_id ~ '^[A-Za-z0-9_-]{1,128}$'),
  created_at timestamptz not null default clock_timestamp(),
  unique (project_id, room_id, action_token),
  foreign key (project_id, room_id, media_id)
    references photo_render_sources(project_id, room_id, media_id) on delete restrict,
  check (
    (state = 'succeeded' and image_sha256 is not null and content_type is not null
      and ((image_bytes is null) <> (image_purged_at is null)))
    or (state <> 'succeeded' and image_bytes is null and image_sha256 is null and content_type is null and image_purged_at is null)
  )
);

create unique index photo_render_one_active_request
  on photo_render_requests(project_id, room_id) where state in ('dispatching', 'uncertain');
create index photo_render_room_requests
  on photo_render_requests(project_id, room_id, state, created_at desc, id desc);

create table photo_render_daily_quota (
  taipei_day date not null,
  kind text not null check (kind in ('registration', 'dispatch')),
  used integer not null check (used > 0),
  primary key (taipei_day, kind)
);
