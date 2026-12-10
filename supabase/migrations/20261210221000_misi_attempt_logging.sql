-- Analysis logging: cheats, latency and round timeouts are stored as attempts too.
-- Cheat/timeout rows never use up an attempt number and score 0 (embedding null, so rarity ignores them).
alter table public.misi_attempts add column if not exists cheat boolean not null default false;
alter table public.misi_attempts add column if not exists timed_out boolean not null default false;
alter table public.misi_attempts add column if not exists ms integer;
