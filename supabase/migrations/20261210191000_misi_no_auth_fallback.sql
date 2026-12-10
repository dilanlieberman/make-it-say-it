-- Players may be anonymous-auth users OR server-issued ids (when anon sign-in is off).
-- All game writes go through the misi-ask Edge Function (service role).
alter table public.misi_players drop constraint if exists misi_players_id_fkey;
