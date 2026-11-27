-- RoomState v1 allows a missing positions map, but every stored position must be complete.
create function room_state_v1_has_valid_positions(document jsonb)
returns boolean
language sql
immutable
as $$
  select case
    when jsonb_typeof(document) is distinct from 'object' then false
    when (document -> 'v') is distinct from '1'::jsonb then false
    when not (document ? 'positions') then true
    when jsonb_typeof(document -> 'positions') is distinct from 'object' then false
    else not exists (
      select 1
      from jsonb_each(document -> 'positions') as position(furniture_id, coordinates)
      where jsonb_typeof(position.coordinates) is distinct from 'object'
         or jsonb_typeof(position.coordinates -> 'x') is distinct from 'number'
         or jsonb_typeof(position.coordinates -> 'z') is distinct from 'number'
    )
  end;
$$;

alter table rooms add constraint room_state_v1_shape
  check (room_state_v1_has_valid_positions(state));
