-- "How well did I do?" stats, computed on the server. Test players never count.
create index if not exists misi_attempts_target_score_idx on public.misi_attempts (target_id, score);
create index if not exists misi_attempts_player_target_idx on public.misi_attempts (player_id, target_id);
create index if not exists misi_matches_finished_idx on public.misi_matches (finished, total);

create or replace function public.misi_is_test(p_player uuid) returns boolean
language sql stable set search_path = public as $$
  select exists (select 1 from misi_players p where p.id = p_player and (
    lower(coalesce(p.username, p.name)) in ('coordtest', 'critic', 'datacheck', 'smoketest')
    or coalesce(p.username, p.name) like 'zz\_%'));
$$;

-- Per clue: this score vs every scored (score > 0) real attempt on the target, before this one is stored.
create or replace function public.misi_clue_stats(p_target_id text, p_player uuid, p_score int)
returns jsonb language sql stable set search_path = public as $$
  with real_attempts as (
    select a.player_id, a.score from misi_attempts a
    where a.target_id = p_target_id and not misi_is_test(a.player_id)
  ), scored as (select score from real_attempts where score > 0)
  select jsonb_build_object(
    'percentile', case when p_score <= 0 then 0
                       when (select count(*) from scored) = 0 then 100
                       else round(100.0 * (select count(*) from scored where score < p_score) / (select count(*) from scored))::int end,
    'targetAvg', coalesce((select round(avg(score))::int from scored), 0),
    'targetBest', coalesce((select max(score) from scored), 0),
    'targetPlays', (select count(distinct player_id) from real_attempts),
    'yourBestOnTarget', coalesce((select max(score) from misi_attempts where player_id = p_player and target_id = p_target_id), 0)
  );
$$;

-- Per match (after it is finished): vs all real finished matches and vs this player's own history.
create or replace function public.misi_match_report(p_match uuid)
returns jsonb language plpgsql stable set search_path = public as $$
declare v_player uuid; v_total int; v_targets text[]; v_prev_best int; r jsonb;
begin
  select player_id, total, target_ids into v_player, v_total, v_targets from misi_matches where id = p_match;
  select max(total) into v_prev_best from misi_matches where player_id = v_player and finished and id <> p_match;
  with real_matches as (
    select m.total from misi_matches m where m.finished and m.id <> p_match and not misi_is_test(m.player_id)
  )
  select jsonb_build_object(
    'matchPercentile', case when (select count(*) from real_matches) = 0 then 100
      else round(100.0 * (select count(*) from real_matches where total < v_total) / (select count(*) from real_matches))::int end,
    'avgMatch', coalesce((select round(avg(total))::int from real_matches), 0),
    'yourPrevBest', coalesce(v_prev_best, 0),
    'yourLast5Avg', coalesce((select round(avg(total))::int from (
        select total from misi_matches where player_id = v_player and finished and id <> p_match
        order by finished_at desc nulls last limit 5) l), 0),
    'newPersonalBest', v_total > 0 and v_total > coalesce(v_prev_best, 0),
    'perTarget', coalesce((select jsonb_agg(jsonb_build_object(
        'targetId', t.id,
        'yourScore', coalesce((select max(score) from misi_attempts where match_id = p_match and target_id = t.id), 0),
        'avg', coalesce((select round(avg(score))::int from misi_attempts a where a.target_id = t.id and a.score > 0 and not misi_is_test(a.player_id)), 0),
        'best', coalesce((select max(score) from misi_attempts a where a.target_id = t.id and a.score > 0 and not misi_is_test(a.player_id)), 0),
        'percentile', (select case when coalesce((select max(score) from misi_attempts where match_id = p_match and target_id = t.id), 0) <= 0 then 0 when count(*) = 0 then 100
            else round(100.0 * count(*) filter (where a.score < coalesce((select max(score) from misi_attempts where match_id = p_match and target_id = t.id), 0)) / count(*))::int end
          from misi_attempts a where a.target_id = t.id and a.score > 0 and a.match_id <> p_match and not misi_is_test(a.player_id))
      ) order by t.ord)
      from unnest(v_targets) with ordinality as t(id, ord)), '[]'::jsonb)
  ) into r;
  return r;
end $$;

revoke all on function public.misi_clue_stats(text, uuid, int) from public, anon, authenticated;
revoke all on function public.misi_match_report(uuid) from public, anon, authenticated;
revoke all on function public.misi_is_test(uuid) from public, anon, authenticated;
