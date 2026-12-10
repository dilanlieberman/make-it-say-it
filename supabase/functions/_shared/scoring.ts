import type { Tier } from './types.ts';

// Every number here is a placeholder, tune live.
export const SCORING = {
  // rarity points for the clue vs everyone who played this target
  rarity: {
    unique: 100, // placeholder, tune live: nobody else used this clue
    uncommon: 60, // placeholder, tune live
    common: 10, // placeholder, tune live: lots of players used it
  },
  // multiplier by which attempt landed the word (1st, 2nd, 3rd+)
  attemptMultiplier: [3, 2, 1], // placeholder, tune live
  // precision bonus: fewer words = more points
  precision: {
    idealWords: 3, // placeholder, tune live: at or under this = max bonus
    maxBonus: 1.5, // placeholder, tune live: multiplier at idealWords or fewer
    minBonus: 1.0, // placeholder, tune live: floor for long clues
    perExtraWord: 0.05, // placeholder, tune live: bonus lost per word over idealWords
  },
  // points multiplier by the target's tier: harder words are worth more
  tierMultiplier: {
    bronze: 1, // placeholder, tune live
    silver: 1.5, // placeholder, tune live
    gold: 2, // placeholder, tune live
    diamond: 3, // placeholder, tune live
  } as Record<Tier, number>,
  truthFailScore: 0, // placeholder, tune live: false clue scores this
  roundSeconds: 45, // Dilan 10 Dec: 45s (was 30), tune live
  targetsPerMatch: 3, // placeholder, tune live
  // SUPERSEDED by ranks.ts (rank decides the tier mix). Kept so old imports still compile.
  tierWeights: {
    bronze: 4, // placeholder, tune live
    silver: 3, // placeholder, tune live
    gold: 2, // placeholder, tune live
    diamond: 1, // placeholder, tune live
  } as Record<Tier, number>,
};

export function precisionBonus(wordCount: number): number {
  const p = SCORING.precision;
  const extra = Math.max(0, wordCount - p.idealWords);
  return Math.max(p.minBonus, p.maxBonus - extra * p.perExtraWord);
}

export function attemptMultiplier(attempt: number): number {
  const m = SCORING.attemptMultiplier;
  return m[Math.min(Math.max(attempt, 1), m.length) - 1];
}

/** Points for one landed clue. attempt is 1-based. Untruthful = 0. tier omitted = x1. */
export function scoreClue(input: {
  rarity: number;
  attempt: number;
  wordCount: number;
  truthful: boolean;
  tier?: Tier;
}): number {
  if (!input.truthful) return SCORING.truthFailScore;
  const tierMult = input.tier ? SCORING.tierMultiplier[input.tier] : 1;
  return Math.round(input.rarity * attemptMultiplier(input.attempt) * precisionBonus(input.wordCount) * tierMult);
}
