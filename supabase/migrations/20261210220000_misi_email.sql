-- Player email (set via misi-ask 'email' action with the user's own JWT). Never in misi_leaderboard.
alter table public.misi_players add column if not exists email text
  check (email is null or (char_length(email) <= 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'));
create unique index if not exists misi_players_email_uniq on public.misi_players (lower(email));
-- Clients can't write it directly (only the Edge Function, service role). A column revoke doesn't beat
-- Supabase's table-level grant, so a trigger enforces it.
create or replace function public.misi_players_guard_email()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.email is distinct from (case when tg_op = 'UPDATE' then old.email else null end)
     and coalesce(auth.role(), '') <> 'service_role' and current_user not in ('postgres', 'service_role') then
    raise exception 'email can only be set via misi-ask';
  end if;
  return new;
end $$;
drop trigger if exists misi_players_guard_email on public.misi_players;
create trigger misi_players_guard_email before insert or update on public.misi_players
  for each row execute function public.misi_players_guard_email();
