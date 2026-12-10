// Shared types. Owned by the coordinator: ask before changing.

export type Tier = 'bronze' | 'silver' | 'gold' | 'diamond';

export interface Target {
  id: string;            // slug, e.g. "ouagadougou"
  word: string;          // display word, e.g. "Ouagadougou"
  accept: string[];      // lowercase spellings that count as a hit
  tier: Tier;
  field: string;         // "geography" | "science" | "history" | "pop culture" | ...
}

export type MascotState =
  | 'idle'      // waiting for a clue
  | 'thinking'  // request in flight
  | 'talking'   // saying its one-word answer (mouth moves)
  | 'dodging'   // clue was vague, it gave another valid answer
  | 'smug'      // player failed the round
  | 'exploding' // player landed the word
  | 'sad';      // player beat it on the match

export interface AskResult {
  answer: string;        // the mascot's one word
  hit: boolean;          // answer matched target.accept
  truthful: boolean;     // truth check on the clue
  rarity: number;        // 10 | 60 | 100 style rarity points (placeholder)
  score: number;         // points for this attempt (0 if miss or untruthful)
  mascotState: MascotState;
  similar?: string[];    // up to 3 past clues for this target that mean nearly the same (pgvector)
}

export interface LeaderboardRow {
  name: string;
  total: number;
  matches: number;
  best: number;
  cardUrl?: string;      // public URL of the latest result card in Storage
  rating?: number;       // trophy-style rating (Elo), placeholder start 1000
  ratingTier?: string;   // 'Bronze' | 'Silver' | 'Gold' | 'Diamond', computed server-side
}
