-- Game Night: database schema for Supabase.
--
-- Run this once in the Supabase dashboard: SQL Editor -> New query -> paste
-- this whole file -> Run. It is safe to run again (it only creates what is
-- missing and replaces the functions).
--
-- What it sets up
--   rooms        one row per room: which game, the public table state, the
--                host's sealed (encrypted) game state and each player's sealed
--                hand. Nobody can read or write it directly.
--   room_hosts   the SHA-256 hash of each room's host token. Unreachable from
--                the API.
--   get_room()   read one room by its code (no way to list rooms).
--   create_room()  claim a free code (or one idle for 12+ hours).
--   save_room()  update a room; only works with the host's token.
--
-- Live play itself goes over Supabase Realtime broadcast + presence on a
-- channel per room ("gn:ABCD"); that needs no tables or settings.

-- ------------------------------------------------------------------ tables

create table if not exists public.rooms (
  code          text primary key check (code ~ '^[A-Z]{4}$'),
  game          text not null check (char_length(game) between 1 and 32),
  status        text not null default 'lobby' check (status in ('lobby', 'playing', 'over', 'closed')),
  host_name     text check (char_length(host_name) <= 32),
  host_key      jsonb,          -- host's public ECDH key (JWK); public by design
  public_state  jsonb,          -- what anyone in the room may see
  sealed        jsonb,          -- host's full state, encrypted for the host's device only
  private       jsonb,          -- {deviceId: sealed view} for each player
  seq           integer not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.room_hosts (
  code        text primary key references public.rooms (code) on delete cascade,
  token_hash  text not null
);

create index if not exists rooms_updated_at_idx on public.rooms (updated_at);

-- ------------------------------------------------------------------ row level security
--
-- RLS on, and no policies: the publishable (anon) key can neither read nor
-- write these tables directly. Everything goes through the functions below,
-- which run with the table owner's rights and do their own checks.

alter table public.rooms enable row level security;
alter table public.room_hosts enable row level security;

revoke all on public.rooms from anon, authenticated;
revoke all on public.room_hosts from anon, authenticated;

-- ------------------------------------------------------------------ functions

create or replace function public.gn_hash(p_token text)
returns text
language sql
immutable
set search_path = public, pg_catalog
as $$
  select encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
$$;

-- Read one room. Returns no row for an unknown code.
create or replace function public.get_room(p_code text)
returns setof public.rooms
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select * from public.rooms where code = upper(p_code);
$$;

-- Claim a room code. Returns false if the code is in use by a room that was
-- active in the last 12 hours (the app then picks another code).
create or replace function public.create_room(
  p_code text, p_game text, p_token text, p_host_key jsonb, p_host_name text
)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, pg_catalog
as $$
declare
  n integer;
begin
  if p_code is null or p_code !~ '^[A-Z]{4}$' then
    raise exception 'Room codes are 4 capital letters';
  end if;
  if p_token is null or char_length(p_token) < 16 or char_length(p_token) > 128 then
    raise exception 'Bad host token';
  end if;
  if p_host_key is not null and pg_column_size(p_host_key) > 1000 then
    raise exception 'Host key too large';
  end if;

  -- Housekeeping: forget rooms nobody has touched for 3 days.
  delete from public.rooms where updated_at < now() - interval '3 days';

  -- A stale room with this code can be reused.
  delete from public.rooms where code = p_code and updated_at < now() - interval '12 hours';

  insert into public.rooms (code, game, status, host_key, host_name)
  values (p_code, left(p_game, 32), 'lobby', p_host_key, left(p_host_name, 32))
  on conflict (code) do nothing;
  get diagnostics n = row_count;
  if n = 0 then
    return false;
  end if;

  insert into public.room_hosts (code, token_hash) values (p_code, public.gn_hash(p_token));
  return true;
end;
$$;

-- Save the room. Only the host (who holds the token) can. Returns false for a
-- wrong token or an unknown room.
create or replace function public.save_room(
  p_code text, p_token text, p_status text, p_game text, p_host_name text, p_host_key jsonb,
  p_public jsonb, p_sealed jsonb, p_private jsonb, p_seq integer
)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, pg_catalog
as $$
begin
  if not exists (
    select 1 from public.room_hosts where code = p_code and token_hash = public.gn_hash(coalesce(p_token, ''))
  ) then
    return false;
  end if;
  if coalesce(pg_column_size(p_public), 0) + coalesce(pg_column_size(p_sealed), 0)
     + coalesce(pg_column_size(p_private), 0) > 900000 then
    raise exception 'Room state too large';
  end if;

  update public.rooms set
    status = coalesce(p_status, status),
    game = coalesce(left(p_game, 32), game),
    host_name = coalesce(left(p_host_name, 32), host_name),
    host_key = coalesce(p_host_key, host_key),
    public_state = p_public,
    sealed = p_sealed,
    private = p_private,
    seq = coalesce(p_seq, seq),
    updated_at = now()
  where code = p_code;
  return found;
end;
$$;

-- Only these three are callable from the app, and only through the API roles.
revoke all on function public.gn_hash(text) from public, anon, authenticated;
revoke all on function public.get_room(text) from public;
revoke all on function public.create_room(text, text, text, jsonb, text) from public;
revoke all on function public.save_room(text, text, text, text, text, jsonb, jsonb, jsonb, jsonb, integer) from public;

grant execute on function public.get_room(text) to anon, authenticated;
grant execute on function public.create_room(text, text, text, jsonb, text) to anon, authenticated;
grant execute on function public.save_room(text, text, text, text, text, jsonb, jsonb, jsonb, jsonb, integer) to anon, authenticated;
