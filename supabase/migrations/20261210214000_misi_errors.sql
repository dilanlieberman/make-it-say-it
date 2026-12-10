-- Upstream AI failures, so the rate is visible (function logs aren't queryable). Server-only (RLS on, no policies).
create table if not exists public.misi_errors (
  id bigint generated always as identity primary key,
  ts timestamptz not null default now(),
  kind text not null,       -- candidates | truth | same | ask
  status int,               -- upstream HTTP status (null = network/parse/empty)
  model text,
  message text,
  recovered boolean not null default false  -- true if a retry/fallback then succeeded
);
alter table public.misi_errors enable row level security;
