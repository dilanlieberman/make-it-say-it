// Player's own stats, kept on this device (feeds the home screen top bars)
export type Stats = { total: number; best: number; rank: number | null; matches: number; krillions: number; rating?: number; history?: number[] };
const KEY = 'misi_stats';

export function loadStats(): Stats {
  try {
    return { total: 0, best: 0, rank: null, matches: 0, krillions: 0, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { total: 0, best: 0, rank: null, matches: 0, krillions: 0 };
  }
}

function save(s: Stats) { localStorage.setItem(KEY, JSON.stringify(s)); }

const recorded = new Set<string>();
export function recordMatch(matchId: string, score: number, krillions: number) {
  if (recorded.has(matchId)) return; // StrictMode runs effects twice in dev
  recorded.add(matchId);
  const s = loadStats();
  save({ ...s, total: s.total + score, best: Math.max(s.best, score), matches: s.matches + 1, krillions: s.krillions + krillions, history: [...(s.history ?? []), score].slice(-20) });
}

export function recordRank(rank: number) {
  save({ ...loadStats(), rank });
}

export function recordRating(rating: number) {
  save({ ...loadStats(), rating });
}
