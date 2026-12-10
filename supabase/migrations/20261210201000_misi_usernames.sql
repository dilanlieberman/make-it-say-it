-- Claimed usernames: unique (case-insensitive), tied to the player id (auth.uid() when anon sign-in is on).
alter table public.misi_players add column if not exists username text check (username is null or char_length(username) between 1 and 24);
create unique index if not exists misi_players_username_uniq on public.misi_players (lower(username));

create or replace view public.misi_leaderboard with (security_invoker = true) as
  select coalesce(p.username, p.name) as name,
         coalesce(sum(m.total), 0)::int as total,
         count(m.id)::int as matches,
         coalesce(max(m.total), 0)::int as best
  from public.misi_players p
  join public.misi_matches m on m.player_id = p.id and m.finished
  group by p.id, p.username, p.name
  order by total desc;
grant select on public.misi_leaderboard to anon, authenticated;
