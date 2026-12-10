import type { Target, Tier } from './types.ts';
import { TARGETS } from './targets.ts';

// Rank decides which tiers your 3 targets come from.
// First game: two you should get + one stretch you have a real shot at. Rank up = harder mix.
// Rank is based on career points (sum of all your match totals).
// How hard the mascot fights back. Low ranks get a generous mascot so a first game feels winnable.
export type MascotLevel = 'friendly' | 'fair' | 'tough' | 'ruthless';

// Text the backend adds to the mascot's system prompt for each level.
export const MASCOT_LEVELS: Record<MascotLevel, string> = {
  friendly:
    'Be generous. Answer with the most common, everyday word a casual player would mean. Prefer the familiar word over a technical or scientific one (say "Dinosaur", not "Archosaur"). Only give a different answer if the clue clearly points to it more than the obvious one.',
  fair:
    'Answer with the word that best fits the clue. Prefer familiar words over technical ones. If two answers fit equally well, you may pick the other one.',
  tough:
    'If the clue fits more than one answer, deliberately give a different valid answer. Only say the obvious word when the clue leaves no real alternative.',
  ruthless:
    'Whenever the clue leaves any room, give the most technical, narrow or obscure valid answer instead of the obvious one. Only a clue that points to exactly one thing should get it.',
};

export interface Rank {
  name: string;
  minPoints: number; // placeholder, tune live
  match: [Tier, Tier, Tier]; // tiers of the 3 targets in a match
  mascot: MascotLevel; // placeholder, tune live
}

export const RANKS: Rank[] = [
  { name: 'Spark', minPoints: 0, match: ['bronze', 'bronze', 'silver'], mascot: 'friendly' }, // placeholder, tune live
  { name: 'Bolt', minPoints: 1000, match: ['bronze', 'silver', 'gold'], mascot: 'fair' }, // placeholder, tune live
  { name: 'Surge', minPoints: 3000, match: ['silver', 'gold', 'gold'], mascot: 'tough' }, // placeholder, tune live
  { name: 'Storm', minPoints: 6000, match: ['gold', 'gold', 'diamond'], mascot: 'tough' }, // placeholder, tune live
  { name: 'Lightning', minPoints: 10000, match: ['gold', 'diamond', 'diamond'], mascot: 'ruthless' }, // placeholder, tune live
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

/** Mascot prompt add-on for a player's career points. */
export function mascotRuleFor(careerPoints: number): string {
  return MASCOT_LEVELS[rankFor(careerPoints).mascot];
}
