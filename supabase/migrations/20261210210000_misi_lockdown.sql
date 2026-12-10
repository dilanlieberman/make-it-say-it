-- Security round 2: base tables readable only by their owner; the leaderboard view stays public
-- (definer view exposing only name/total/matches/best/card_path), and live leaderboard updates
-- go out as a broadcast instead of postgres_changes (which RLS would now filter).
drop policy if exists misi_players_read on public.misi_players;
create policy misi_players_read on public.misi_players for select to authenticated using (id = auth.uid());
drop policy if exists misi_matches_read on public.misi_matches;
create policy misi_matches_read on public.misi_matches for select to authenticated using (player_id = auth.uid());

alter view public.misi_leaderboard set (security_invoker = false);
grant select on public.misi_leaderboard to anon, authenticated;

create or replace function public.misi_lb_on_finish()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.finished and (tg_op = 'INSERT' or old.finished is distinct from new.finished or old.total is distinct from new.total or old.card_path is distinct from new.card_path) then
    perform realtime.send(jsonb_build_object('at', now()), 'changed', 'misi-leaderboard', false);
  end if;
  return new;
end $$;
revoke all on function public.misi_lb_on_finish() from public, anon, authenticated;
drop trigger if exists misi_lb_on_finish on public.misi_matches;
create trigger misi_lb_on_finish after insert or update on public.misi_matches
  for each row execute function public.misi_lb_on_finish();
