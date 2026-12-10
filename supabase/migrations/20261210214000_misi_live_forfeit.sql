-- Live 1v1 forfeits (owner: live session): a player who leaves a live match loses it, regardless of points.
-- The player who stayed reports it via misi_live_forfeit(); the server checks they are one of the two
-- players and that neither side's match is finished yet, then marks the leaver's match finished and
-- rates it as a loss straight away (the leaver never calls finish themselves).

alter table public.misi_live_matches add column if not exists forfeit_by uuid references public.misi_players(id) on delete set null;
alter table public.misi_live_matches add column if not exists forfeit_at timestamptz;

create or replace function public.misi_rate_match(p_match uuid)
returns table (rating_before integer, rating_after integer, vs text, tier text, rating_tier text)
language plpgsql security definer set search_path = public as $$
declare
  c jsonb := misi_rating_config();
  v_player uuid; v_before int; v_mine int; v_opp_match uuid; v_opp_player uuid;
  v_opp_pts int; v_opp_rating int; v_vs text; v_k int; v_s real; v_e real; v_after int; v_tier text;
  v_ev misi_rating_events; v_forfeit uuid;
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
         case when l.match_a = p_match then l.player_b else l.player_a end,
         l.forfeit_by
    into v_opp_match, v_opp_player, v_forfeit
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
  -- Forfeit beats points: the leaver loses, the one who stayed wins.
  if v_vs = 'human' and v_forfeit is not null then
    v_s := case when v_forfeit = v_player then 0 else 1 end;
  end if;
  v_e := 1 / (1 + power(10, (v_opp_rating - v_before) / 400.0));
  v_after := greatest((c->>'floor')::int, v_before + round(v_k * (v_s - v_e))::int);

  update misi_players set rating = v_after where id = v_player;
  insert into misi_rating_events (match_id, player_id, vs, my_points, opp_points, opp_rating, result, rating_before, rating_after)
  values (p_match, v_player, v_vs, v_mine, v_opp_pts, v_opp_rating, v_s, v_before, v_after);
  return query select v_before, v_after, v_vs, misi_tier(v_after), initcap(misi_tier(v_after));
end $$;
revoke all on function public.misi_rate_match(uuid) from public, anon, authenticated;
grant execute on function public.misi_rate_match(uuid) to service_role;

create or replace function public.misi_live_forfeit(p_live uuid, p_me uuid)
returns boolean
language plpgsql security definer set search_path = public as $$
declare v_live misi_live_matches; v_leaver uuid; v_my_match uuid; v_their_match uuid; v_total int;
begin
  if auth.uid() is not null and auth.uid() <> p_me then raise exception 'not you'; end if;
  select * into v_live from misi_live_matches where id = p_live for update;
  if v_live.id is null or v_live.match_b is null then raise exception 'no such live match'; end if;
  if v_live.forfeit_by is not null then return false; end if;            -- already decided
  if p_me = v_live.player_a then v_leaver := v_live.player_b; v_my_match := v_live.match_a; v_their_match := v_live.match_b;
  elsif p_me = v_live.player_b then v_leaver := v_live.player_a; v_my_match := v_live.match_b; v_their_match := v_live.match_a;
  else raise exception 'not your match'; end if;
  if exists (select 1 from misi_matches m where m.id in (v_my_match, v_their_match) and m.finished) then
    return false;                                                        -- match already over: no forfeit
  end if;
  update misi_live_matches set forfeit_by = v_leaver, forfeit_at = now() where id = p_live;
  -- Close and rate the leaver's side now (they won't come back to call finish).
  select coalesce(sum(a.score), 0)::int into v_total from misi_attempts a where a.match_id = v_their_match;
  update misi_matches set total = v_total, finished = true, finished_at = now() where id = v_their_match;
  perform misi_rate_match(v_their_match);
  return true;
end $$;
revoke all on function public.misi_live_forfeit(uuid, uuid) from public;
grant execute on function public.misi_live_forfeit(uuid, uuid) to anon, authenticated;
