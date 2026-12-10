-- Vector rarity: every clue is embedded (gte-small, 384 dims) in misi-ask.
create extension if not exists vector with schema extensions;

alter table public.misi_attempts add column if not exists embedding extensions.vector(384);
create index if not exists misi_attempts_embedding_idx on public.misi_attempts
  using hnsw (embedding extensions.vector_cosine_ops);

-- How many previous clues for this target mean nearly the same (cosine similarity > threshold),
-- plus the 3 nearest clue texts. Called only by the misi-ask Edge Function (service role).
create or replace function public.misi_similar_clues(p_target_id text, p_embedding extensions.vector(384), p_threshold float default 0.85)
returns table (similar_count int, nearest text[])
language sql stable set search_path = public, extensions as $$
  with sims as (
    select a.clue, 1 - (a.embedding <=> p_embedding) as sim
    from misi_attempts a
    where a.target_id = p_target_id and a.embedding is not null
  )
  select
    (select count(*)::int from sims where sim > p_threshold),
    coalesce((select array_agg(clue order by sim desc) from (
      select clue, max(sim) as sim from sims where sim > p_threshold
      group by clue order by max(sim) desc limit 3) d), '{}'::text[]);
$$;
revoke all on function public.misi_similar_clues(text, extensions.vector, float) from public, anon, authenticated;
