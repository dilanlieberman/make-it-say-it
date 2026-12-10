-- Rating tier as a display name for the API: ratingTier = 'Bronze' | 'Silver' | 'Gold' | 'Diamond' (owner: live session).
-- Bands still come from misi_rating_config() (placeholders, tune live).
drop function if exists public.misi_rate_match(uuid);
create or replace function public.misi_rate_match(p_match uuid)
returns table (rating_before integer, rating_after integer, vs text, tier text, rating_tier text)
language plpgsql security definer set search_path = public as $$
declare
  c jsonb := misi_rating_config();
  v_player uuid; v_before int; v_mine int; v_opp_match uuid; v_opp_player uuid;
  v_opp_pts int; v_opp_rating int; v_vs text; v_k int; v_s real; v_e real; v_after int; v_tier text;
  v_ev misi_rating_events;
begin
  select * into v_ev from misi_rating_events e where e.match_id = p_match;
  if found then
    return query select v_ev.rating_before, v_ev.rating_after, v_ev.vs, misi_tier(v_ev.rating_after), initcap(misi_tier(v_ev.rating_after)); return;
  end if;

  select m.player_id into v_player from misi_matches m where m.id = p_match;
  if v_player is null then raise exception 'no such match'; end if;
  select p.rating into v_before from misi_players p where p.id = v_player for update;
  select coalesce(sum(a.score), 0)::int into v_mine from misi_attempts a where a.match_id = p_match;

  select case when l.match_a = p_match then l.match_b else l.match_a end,
         case when l.match_a = p_match then l.player_b else l.player_a end
    into v_opp_match, v_opp_player
    from misi_live_matches l where (l.match_a = p_match or l.match_b = p_match) and l.match_b is not null;

  if v_opp_match is not null then
    v_vs := 'human'; v_k := (c->>'k_human')::int;
    select coalesce(sum(a.score), 0)::int into v_opp_pts from misi_attempts a where a.match_id = v_opp_match;
    select p.rating into v_opp_rating from misi_players p where p.id = v_opp_player;
  else
    v_vs := 'bot'; v_k := (c->>'k_bot')::int;
    v_tier := misi_tier(v_before);
    v_opp_pts := (c->'bot_score'->>v_tier)::int;
    v_opp_rating := (c->'bot_rating'->>v_tier)::int;
  end if;

  v_s := case when v_mine > v_opp_pts then 1 when v_mine < v_opp_pts then 0 else 0.5 end;
  v_e := 1 / (1 + power(10, (v_opp_rating - v_before) / 400.0));
  v_after := greatest((c->>'floor')::int, v_before + round(v_k * (v_s - v_e))::int);

  update misi_players set rating = v_after where id = v_player;
  insert into misi_rating_events (match_id, player_id, vs, my_points, opp_points, opp_rating, result, rating_before, rating_after)
  values (p_match, v_player, v_vs, v_mine, v_opp_pts, v_opp_rating, v_s, v_before, v_after);
  return query select v_before, v_after, v_vs, misi_tier(v_after), initcap(misi_tier(v_after));
end $$;
revoke all on function public.misi_rate_match(uuid) from public, anon, authenticated;
grant execute on function public.misi_rate_match(uuid) to service_role;

drop view if exists public.misi_leaderboard;
create view public.misi_leaderboard with (security_invoker = true) as
  select coalesce(p.username, p.name) as name,          -- claimName (username) renames the row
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
  order by p.rating desc, total desc;
grant select on public.misi_leaderboard to anon, authenticated;
