-- Make It Say It: live 1v1 matches (owner: live session). Prefixed misi_, touches nothing else.
-- One row per human-vs-human match. Each player still has their own misi_matches row
-- (so ask()/scoring/leaderboard work unchanged); both rows hold the same target_ids.

create table if not exists public.misi_live_matches (
  id uuid primary key default gen_random_uuid(),
  player_a uuid not null references public.misi_players(id) on delete cascade, -- creator (lower lobby id)
  player_b uuid references public.misi_players(id) on delete cascade,          -- joiner, set on join
  match_a uuid not null references public.misi_matches(id) on delete cascade,
  match_b uuid references public.misi_matches(id) on delete cascade,
  target_ids text[] not null,
  created_at timestamptz not null default now(),
  joined_at timestamptz
);
create index if not exists misi_live_matches_a_idx on public.misi_live_matches (player_a);
create index if not exists misi_live_matches_b_idx on public.misi_live_matches (player_b);

alter table public.misi_live_matches enable row level security;

-- Only the two players can read the row (signed-in / anonymous-auth players).
drop policy if exists misi_live_read on public.misi_live_matches;
create policy misi_live_read on public.misi_live_matches for select to authenticated
  using (auth.uid() = player_a or auth.uid() = player_b);
-- No direct insert/update/delete: writes only through the two functions below, which check
-- the caller owns the misi_matches row it links (works with or without an auth session,
-- since the game also supports local-uuid players when anonymous sign-in is off).

-- Creator: register a live match from my own freshly started match. Returns the live id.
create or replace function public.misi_live_create(p_me uuid, p_match uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_targets text[]; v_id uuid;
begin
  if auth.uid() is not null and auth.uid() <> p_me then raise exception 'not you'; end if;
  select m.target_ids into v_targets from misi_matches m
   where m.id = p_match and m.player_id = p_me and not m.finished;
  if v_targets is null then raise exception 'not your match'; end if;
  insert into misi_live_matches (player_a, match_a, target_ids)
  values (p_me, p_match, v_targets) returning id into v_id;
  return v_id;
end $$;

-- Joiner: attach my own match (started with the same targets) as player B. First join wins.
create or replace function public.misi_live_join(p_live uuid, p_me uuid, p_match uuid)
returns text[]
language plpgsql security definer set search_path = public as $$
declare v_live misi_live_matches; v_targets text[];
begin
  if auth.uid() is not null and auth.uid() <> p_me then raise exception 'not you'; end if;
  select * into v_live from misi_live_matches where id = p_live for update;
  if v_live.id is null then raise exception 'no such live match'; end if;
  if v_live.player_b is not null and v_live.player_b <> p_me then raise exception 'match full'; end if;
  if v_live.created_at < now() - interval '2 minutes' then raise exception 'too late'; end if;
  select m.target_ids into v_targets from misi_matches m
   where m.id = p_match and m.player_id = p_me and not m.finished;
  if v_targets is null then raise exception 'not your match'; end if;
  if v_targets <> v_live.target_ids then raise exception 'targets differ'; end if;
  update misi_live_matches set player_b = p_me, match_b = p_match, joined_at = now() where id = p_live;
  return v_live.target_ids;
end $$;

revoke all on function public.misi_live_create(uuid, uuid) from public;
revoke all on function public.misi_live_join(uuid, uuid, uuid) from public;
grant execute on function public.misi_live_create(uuid, uuid) to anon, authenticated;
grant execute on function public.misi_live_join(uuid, uuid, uuid) to anon, authenticated;
