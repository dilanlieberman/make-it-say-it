// "How well did I do?" feedback after every clue and at match end.
// Backend computes the percentiles; frontend renders the chips; this file owns the words.
// Every line is <= 40 chars so it fits a phone. {p} = a percentage, filled by fill().

export type BandId = 'genius' | 'elite' | 'sharp' | 'solid' | 'warmup';

export interface Band {
  id: BandId;
  minPercentile: number; // "better than X% of players" needed for this band. placeholder, tune live
  label: string;
  emoji: string;
  color: string;
  clueLines: string[]; // per-clue chip, after a hit
  matchLines: string[]; // end-screen headline
}

// Ordered best first. percentile = % of players you beat (0-100).
export const BANDS: Band[] = [
  {
    id: 'genius', minPercentile: 99, label: 'Genius', emoji: '🧠', color: '#a855f7', // placeholder, tune live
    clueLines: ['Top 1%. Big brain clue.', 'Genius move. Nobody saw that.', 'Top 1% of all players!'],
    matchLines: ['Better than {p}% of players', 'Genius tier. Top 1%.', 'The room bows to you.'],
  },
  {
    id: 'elite', minPercentile: 90, label: 'Elite', emoji: '🔥', color: '#f59e0b', // placeholder, tune live
    clueLines: ['Top 10%. Elite clue.', 'Sharp as a tack. Top 10%.', 'Better than {p}% of players'],
    matchLines: ['Better than {p}% of players', 'Elite. Top 10% tonight.', 'That was a serious run.'],
  },
  {
    id: 'sharp', minPercentile: 75, label: 'Sharp', emoji: '⚡', color: '#3ecf8e', // placeholder, tune live
    clueLines: ['Top 25%. Nice and sharp.', 'Better than {p}% of players', 'Sharp clue. Keep going.'],
    matchLines: ['Better than {p}% of players', 'Sharp. Top 25%.', 'Close to elite. One more?'],
  },
  {
    id: 'solid', minPercentile: 50, label: 'Solid', emoji: '👍', color: '#38bdf8', // placeholder, tune live
    clueLines: ['Above average. Solid.', 'Better than {p}% of players', 'Solid. Go rarer for more.'],
    matchLines: ['Better than {p}% of players', 'Solid game. Top half.', 'Top half. Top 25% next?'],
  },
  {
    id: 'warmup', minPercentile: 0, label: 'Warm-up', emoji: '🌱', color: '#94a3b8', // placeholder, tune live
    clueLines: ['Landed it! Go rarer next.', 'Got it. Fewer words = more.', 'Nice. First try = triple.'],
    matchLines: ['Warm-up done. Now go again.', 'You know the trick now.', 'Next one is yours.'],
  },
];

export const LINES = {
  // personal bests
  personalBestClue: ['New personal best!', 'Your best clue yet!'],
  personalBestMatch: ['New personal best: {p} pts!', 'Best match ever! {p} pts'],
  vsLastMatch: ['+{p} pts on your last match', '{p} pts better than last time'],
  // specific wins
  firstTry: ['First try: triple points!', 'One shot. ×3.'],
  rareClue: ['Nobody asked it like that', 'Unique clue: max rarity!'],
  commonClue: ['Common clue. Find a rarer one'],
  shortClue: ['Short and deadly.', 'Few words, big points.'],
  // misses
  missNudge: ['{p}% of players landed this', '{p}% got this one. You can too.'],
  missNoData: ['It dodged. Be more specific.', 'Too vague. Narrow it down.'],
  untruthful: ['False clue: 0 points', "That's not true! 0 points"],
} as const;

export function bandFor(percentile: number): Band {
  return BANDS.find((b) => percentile >= b.minPercentile) ?? BANDS[BANDS.length - 1];
}

/** Replace {p} with a rounded number. */
export function fill(line: string, p: number): string {
  return line.replace('{p}', String(Math.round(p)));
}

const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];

export interface Chip {
  text: string;
  emoji?: string;
  color?: string;
  kind: 'band' | 'personal' | 'detail' | 'nudge' | 'warning';
}

/** Per-clue result. Fill only what the backend gives you; missing fields are skipped. */
export interface ClueStats {
  kind: 'clue';
  hit: boolean;
  truthful: boolean;
  attempt: number; // 1-based
  wordCount?: number;
  rarity?: 'unique' | 'uncommon' | 'common';
  percentile?: number; // % of players whose score on this target you beat
  landedPct?: number; // % of players who landed this target (for miss nudges)
  personalBest?: boolean; // best clue score you have ever had
}

/** End-of-match result. */
export interface MatchStats {
  kind: 'match';
  total: number;
  percentile?: number; // % of match totals you beat
  personalBest?: boolean;
  lastMatchTotal?: number; // your previous match, for "vs yourself"
}

const SHORT_CLUE_WORDS = 3; // placeholder, tune live (matches SCORING.precision.idealWords)

/** Ordered chips to show: most important first. Show the first 2-3 on a phone. */
export function describe(stats: ClueStats | MatchStats): Chip[] {
  const chips: Chip[] = [];
  if (stats.kind === 'clue') {
    if (!stats.truthful) return [{ text: pick(LINES.untruthful), emoji: '🚫', color: '#ef4444', kind: 'warning' }];
    if (!stats.hit) {
      chips.push(stats.landedPct != null
        ? { text: fill(pick(LINES.missNudge), stats.landedPct), emoji: '🎯', kind: 'nudge' }
        : { text: pick(LINES.missNoData), emoji: '🎯', kind: 'nudge' });
      return chips;
    }
    if (stats.percentile != null) {
      const b = bandFor(stats.percentile);
      chips.push({ text: fill(pick(b.clueLines), stats.percentile), emoji: b.emoji, color: b.color, kind: 'band' });
    }
    if (stats.personalBest) chips.push({ text: pick(LINES.personalBestClue), emoji: '🏅', kind: 'personal' });
    if (stats.attempt === 1) chips.push({ text: pick(LINES.firstTry), emoji: '🎯', kind: 'detail' });
    if (stats.rarity === 'unique') chips.push({ text: pick(LINES.rareClue), emoji: '💎', kind: 'detail' });
    if (stats.rarity === 'common') chips.push({ text: pick(LINES.commonClue), emoji: '💡', kind: 'nudge' });
    if (stats.wordCount != null && stats.wordCount <= SHORT_CLUE_WORDS) chips.push({ text: pick(LINES.shortClue), emoji: '✂️', kind: 'detail' });
    return chips;
  }
  if (stats.percentile != null) {
    const b = bandFor(stats.percentile);
    chips.push({ text: fill(pick(b.matchLines), stats.percentile), emoji: b.emoji, color: b.color, kind: 'band' });
  }
  if (stats.personalBest) chips.push({ text: fill(pick(LINES.personalBestMatch), stats.total), emoji: '🏅', kind: 'personal' });
  else if (stats.lastMatchTotal != null && stats.total > stats.lastMatchTotal)
    chips.push({ text: fill(pick(LINES.vsLastMatch), stats.total - stats.lastMatchTotal), emoji: '📈', kind: 'personal' });
  return chips;
}
