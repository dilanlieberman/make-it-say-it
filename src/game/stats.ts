// Player's own stats, kept on this device (feeds the home screen top bars)
export type Stats = { total: number; best: number; rank: number | null; matches: number; uniques: number; rating?: number; history?: number[] };
const KEY = 'misi_stats';

export function loadStats(): Stats {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    // uniques was stored as "krillions" before the rename: keep reading it so stats don't reset
    return { total: 0, best: 0, rank: null, matches: 0, ...saved, uniques: saved.uniques ?? saved.krillions ?? 0 };
  } catch {
    return { total: 0, best: 0, rank: null, matches: 0, uniques: 0 };
  }
}

function save(s: Stats) { localStorage.setItem(KEY, JSON.stringify(s)); }

const recorded = new Set<string>();
export function recordMatch(matchId: string, score: number, uniques: number) {
  if (recorded.has(matchId)) return; // StrictMode runs effects twice in dev
  recorded.add(matchId);
  const { krillions: _old, ...s } = loadStats() as Stats & { krillions?: number }; void _old;
  save({ ...s, total: s.total + score, best: Math.max(s.best, score), matches: s.matches + 1, uniques: s.uniques + uniques, history: [...(s.history ?? []), score].slice(-20) });
}

export function recordRank(rank: number) {
  save({ ...loadStats(), rank });
}

export function recordRating(rating: number) {
  save({ ...loadStats(), rating });
}
