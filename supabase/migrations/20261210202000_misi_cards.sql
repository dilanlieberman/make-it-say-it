-- Storage: public bucket of result-card PNGs. Path = {player_id}/{match_id}.png.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('misi-cards', 'misi-cards', true, 2097152, array['image/png'])
on conflict (id) do nothing;

-- Signed-in users upload/overwrite only inside their own folder {uid}/ (policies scoped to this bucket only).
create policy misi_cards_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'misi-cards' and (storage.foldername(name))[1] = auth.uid()::text);
create policy misi_cards_update on storage.objects for update to authenticated
  using (bucket_id = 'misi-cards' and (storage.foldername(name))[1] = auth.uid()::text);

alter table public.misi_matches add column if not exists card_path text;

-- Leaderboard also carries the player's latest card.
create or replace view public.misi_leaderboard with (security_invoker = true) as
  select coalesce(p.username, p.name) as name,
         coalesce(sum(m.total), 0)::int as total,
         count(m.id)::int as matches,
         coalesce(max(m.total), 0)::int as best,
         (array_agg(m.card_path order by m.finished_at desc) filter (where m.card_path is not null))[1] as card_path
  from public.misi_players p
  join public.misi_matches m on m.player_id = p.id and m.finished
  group by p.id, p.username, p.name
  order by total desc;
grant select on public.misi_leaderboard to anon, authenticated;
