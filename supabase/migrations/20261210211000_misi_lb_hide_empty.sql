-- Same view as 20261210205000 (E's rating columns + order), plus: hide unnamed 'Player' rows with 0 points.
create or replace view public.misi_leaderboard with (security_invoker = false) as
  select coalesce(p.username, p.name) as name,
         p.rating,
         initcap(misi_tier(p.rating)) as "ratingTier",
         misi_tier(p.rating) as tier,
         coalesce(sum(m.total), 0)::int as total,
         count(m.id)::int as matches,
         coalesce(max(m.total), 0) as best,
         (array_agg(m.card_path order by m.finished_at desc) filter (where m.card_path is not null))[1] as card_path
  from public.misi_players p
  join public.misi_matches m on m.player_id = p.id and m.finished
  group by p.id, p.username, p.name, p.rating
  having not (coalesce(p.username, p.name) = 'Player' and coalesce(sum(m.total), 0) = 0)
  order by p.rating desc, coalesce(sum(m.total), 0)::int desc;
grant select on public.misi_leaderboard to anon, authenticated;
