import type { Target, Tier } from './types.ts';
import { TARGETS } from './targets.ts';

// Rank decides which tiers your 3 targets come from.
// First game: two you should get + one stretch you have a real shot at. Rank up = harder mix.
// Rank is based on career points (sum of all your match totals).
export interface Rank {
  name: string;
  minPoints: number; // placeholder, tune live
  match: [Tier, Tier, Tier]; // tiers of the 3 targets in a match
}

export const RANKS: Rank[] = [
  { name: 'Spark', minPoints: 0, match: ['bronze', 'bronze', 'silver'] }, // placeholder, tune live
  { name: 'Bolt', minPoints: 1000, match: ['bronze', 'silver', 'gold'] }, // placeholder, tune live
  { name: 'Surge', minPoints: 3000, match: ['silver', 'gold', 'gold'] }, // placeholder, tune live
  { name: 'Storm', minPoints: 6000, match: ['gold', 'gold', 'diamond'] }, // placeholder, tune live
  { name: 'Lightning', minPoints: 10000, match: ['gold', 'diamond', 'diamond'] }, // placeholder, tune live
];

export function rankFor(careerPoints: number): Rank {
  let r = RANKS[0];
  for (const rank of RANKS) if (careerPoints >= rank.minPoints) r = rank;
  return r;
}

/** Points still needed for the next rank, or null at the top. */
export function nextRank(careerPoints: number): { rank: Rank; pointsToGo: number } | null {
  const next = RANKS.find((r) => r.minPoints > careerPoints);
  return next ? { rank: next, pointsToGo: next.minPoints - careerPoints } : null;
}

/** 3 random targets for a player's rank, avoiding `avoidIds` (e.g. recently played) when possible. */
export function pickTargetsFor(careerPoints: number, avoidIds: string[] = []): Target[] {
  const picked: Target[] = [];
  for (const tier of rankFor(careerPoints).match) {
    const all = TARGETS.filter((t) => t.tier === tier && !picked.includes(t));
    const fresh = all.filter((t) => !avoidIds.includes(t.id));
    const pool = fresh.length ? fresh : all;
    picked.push(pool[Math.floor(Math.random() * pool.length)]);
  }
  return picked;
}
