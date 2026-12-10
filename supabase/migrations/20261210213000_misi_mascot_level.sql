-- Mascot difficulty for the match, fixed at start from the player's rank (ranks.ts).
alter table public.misi_matches add column if not exists mascot_level text;
