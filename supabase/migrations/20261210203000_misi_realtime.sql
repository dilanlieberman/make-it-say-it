-- Live leaderboard: match rows (public-read) stream via postgres_changes.
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'misi_matches') then
    alter publication supabase_realtime add table public.misi_matches;
  end if;
end $$;

-- Live "clues landing now" feed: broadcast only safe fields on public topic 'misi-feed' when a clue hits.
create or replace function public.misi_feed_on_hit()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if new.hit and new.truthful then
    select coalesce(username, name) into v_name from misi_players where id = new.player_id;
    perform realtime.send(
      jsonb_build_object('name', coalesce(v_name, 'Player'), 'clue', new.clue, 'target', new.target_id, 'rarity', new.rarity),
      'clue', 'misi-feed', false);
  end if;
  return new;
end $$;
revoke all on function public.misi_feed_on_hit() from public, anon, authenticated;

drop trigger if exists misi_feed_on_hit on public.misi_attempts;
create trigger misi_feed_on_hit after insert on public.misi_attempts
  for each row execute function public.misi_feed_on_hit();
