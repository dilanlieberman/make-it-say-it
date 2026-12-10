-- Make It Say It: all objects prefixed misi_. Touches nothing else in this shared project.

create table if not exists public.misi_players (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 32),
  created_at timestamptz not null default now()
);

create table if not exists public.misi_matches (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null default auth.uid() references public.misi_players(id) on delete cascade,
  target_ids text[] not null,
  total integer not null default 0,
  finished boolean not null default false,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create table if not exists public.misi_attempts (
  id bigint generated always as identity primary key,
  match_id uuid not null references public.misi_matches(id) on delete cascade,
  player_id uuid not null references public.misi_players(id) on delete cascade,
  target_id text not null,
  clue text not null,
  clue_norm text not null,
  answer text not null,
  hit boolean not null,
  truthful boolean not null,
  rarity integer not null,
  score integer not null,
  attempt_no integer not null,
  created_at timestamptz not null default now()
);
create index if not exists misi_attempts_target_clue_idx on public.misi_attempts (target_id, clue_norm);
create index if not exists misi_attempts_match_idx on public.misi_attempts (match_id, target_id);

alter table public.misi_players  enable row level security;
alter table public.misi_matches  enable row level security;
alter table public.misi_attempts enable row level security;

-- Players: names are public (leaderboard); you write only your own row.
create policy misi_players_read  on public.misi_players for select using (true);
create policy misi_players_ins   on public.misi_players for insert to authenticated with check (id = auth.uid());
create policy misi_players_upd   on public.misi_players for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Matches: public read (leaderboard totals); you create only your own. Totals are set by the server only.
create policy misi_matches_read  on public.misi_matches for select using (true);
create policy misi_matches_ins   on public.misi_matches for insert to authenticated
  with check (player_id = auth.uid() and total = 0 and finished = false);

-- Attempts: you read your own. Inserts only from the misi-ask Edge Function (service role), so scores can't be forged.
create policy misi_attempts_read on public.misi_attempts for select to authenticated using (player_id = auth.uid());

-- Leaderboard view (security_invoker so RLS above applies; players + matches are public-read).
create or replace view public.misi_leaderboard with (security_invoker = true) as
  select p.name,
         coalesce(sum(m.total), 0)::int as total,
         count(m.id)::int as matches,
         coalesce(max(m.total), 0)::int as best
  from public.misi_players p
  join public.misi_matches m on m.player_id = p.id and m.finished
  group by p.id, p.name
  order by total desc;

grant select on public.misi_leaderboard to anon, authenticated;

-- Finish a match: total is summed from server-written attempts; returns total + rank.
create or replace function public.misi_finish_match(p_match_id uuid)
returns table (total int, rank int)
language plpgsql security definer set search_path = public as $$
declare v_total int; v_player uuid; v_rank int;
begin
  select m.player_id into v_player from misi_matches m where m.id = p_match_id;
  if v_player is null or v_player <> auth.uid() then raise exception 'not your match'; end if;
  select coalesce(sum(a.score), 0)::int into v_total from misi_attempts a where a.match_id = p_match_id;
  update misi_matches set total = v_total, finished = true, finished_at = coalesce(finished_at, now()) where id = p_match_id;
  select 1 + count(*)::int into v_rank from (
    select sum(m2.total) s from misi_matches m2 where m2.finished group by m2.player_id
  ) x where x.s > (select coalesce(sum(m3.total),0) from misi_matches m3 where m3.player_id = v_player and m3.finished);
  return query select v_total, v_rank;
end $$;
revoke all on function public.misi_finish_match(uuid) from public, anon;
grant execute on function public.misi_finish_match(uuid) to authenticated;
