// Loads sibling modules (api, mascot, targets) if they exist yet, else falls back.
// import.meta.glob returns {} for missing files, so the build never breaks while
// the other sessions are still landing their code.
import type { ComponentType } from 'react';
import type { AskResult, LeaderboardRow, MascotState, Target } from '../types';

type Api = {
  ask(input: { targetId: string; clue: string; attempt: number; matchId: string }): Promise<AskResult>;
  startMatch(playerName: string): Promise<{ matchId: string; targets: Target[] }>;
  // playerName is an extra optional arg we pass (name is asked at the END); harmless if backend ignores it
  finishMatch(matchId: string, playerName?: string): Promise<{ total: number; rank: number } & RatingExtra>;
  getLeaderboard(limit?: number): Promise<LeaderboardRow[]>;
  // Supabase showcase (C adds these; all optional so the UI degrades gracefully)
  signIn?(): Promise<{ uid: string; name: string | null }>;
  claimName?(name: string): Promise<void>;
  setEmail?(email: string): Promise<void>;
  warmup?(): void | Promise<unknown>;
  logTimeout?(matchId: string, targetId: string): Promise<unknown>;
  uploadCard?(matchId: string, png: Blob): Promise<string>;
  subscribeLeaderboard?(onChange: () => void): () => void;
  subscribeFeed?(onEvent: (e: FeedEvent) => void): () => void;
};
export type FeedEvent = { name: string; clue: string; target: string; rarity: number };
// Fields C is adding to shared types; read defensively
export type AskExtra = { similar?: string[]; cheat?: boolean; reason?: string; degraded?: boolean; stats?: ClueStats };
// Motivation stats from the backend (all optional until it lands). percentile = % of plays you beat.
export type ClueStats = { percentile?: number; targetAvg?: number; targetBest?: number; targetPlays?: number; yourBestOnTarget?: number; personalBest?: boolean; maxPossible?: number };
export type MatchReport = { matchPercentile?: number; avgMatch?: number; yourPrevBest?: number; yourLast5Avg?: number; newPersonalBest?: boolean;
  perTarget?: { word: string; yourScore: number; avg?: number; best?: number; percentile?: number }[] };
export type RowExtra = { cardUrl?: string; rating?: number; ratingTier?: string; tier?: string };
// Trophy-style rating from session E's migration; optional until it lands
// ratingTier = display name ('Bronze'…'Diamond'); tier is the older lowercase field, kept as a fallback
export type RatingExtra = { ratingBefore?: number; ratingAfter?: number; ratingTier?: string; tier?: string; vs?: 'human' | 'bot'; report?: MatchReport };

const apiMods = import.meta.glob('../lib/api.ts', { eager: true }) as Record<string, Partial<Api>>;
const mascotMods = import.meta.glob('../mascot/Mascot.tsx', { eager: true }) as Record<string, { Mascot?: ComponentType<MascotProps> }>;
const targetMods = import.meta.glob('../data/targets.ts', { eager: true }) as Record<string, { TARGETS?: Target[] }>;

export type MascotProps = { state: MascotState; line?: string; size?: number };

const FALLBACK_TARGETS: Target[] = [
  { id: 'volcano', word: 'Volcano', accept: ['volcano'], tier: 'bronze', field: 'geography' },
  { id: 'saturn', word: 'Saturn', accept: ['saturn'], tier: 'silver', field: 'science' },
  { id: 'ouagadougou', word: 'Ouagadougou', accept: ['ouagadougou'], tier: 'gold', field: 'geography' },
];

export const TARGETS: Target[] = Object.values(targetMods)[0]?.TARGETS ?? FALLBACK_TARGETS;

// Local mock: hits if the clue has 3+ words and the target is in a lucky roll.
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const DECOYS = ['banana', 'moon', 'river', 'pizza', 'tiger', 'cloud'];
const mockScores: { name: string; total: number }[] = [
  { name: 'Bolt', total: 420 }, { name: 'Ada', total: 310 }, { name: 'Pip', total: 150 },
];
const mockMatches = new Map<string, { name: string; total: number }>();
const mock: Api = {
  async startMatch(playerName) {
    const pick = (tier: Target['tier']) => {
      const pool = TARGETS.filter((t) => t.tier === tier);
      return (pool.length ? pool : TARGETS)[Math.floor(Math.random() * (pool.length || TARGETS.length))];
    };
    const matchId = 'mock-' + Date.now();
    mockMatches.set(matchId, { name: playerName, total: 0 });
    return { matchId, targets: [pick('bronze'), pick('silver'), pick('gold')] };
  },
  async ask({ targetId, clue, attempt, matchId }) {
    await sleep(700);
    const t = TARGETS.find((x) => x.id === targetId)!;
    const hit = clue.trim().split(/\s+/).length >= 3 && Math.random() < 0.5;
    const mult = attempt === 1 ? 3 : attempt === 2 ? 2 : 1;
    const m = mockMatches.get(matchId);
    if (m && hit) m.total += 60 * mult;
    return {
      answer: hit ? t.word : DECOYS[Math.floor(Math.random() * DECOYS.length)],
      hit, truthful: true, rarity: 60,
      score: hit ? 60 * mult : 0,
      mascotState: hit ? 'exploding' : 'dodging',
    };
  },
  async finishMatch(matchId, playerName) {
    const m = mockMatches.get(matchId) ?? { name: 'Player', total: 0 };
    if (playerName) m.name = playerName;
    mockScores.push(m);
    const rank = [...mockScores].sort((a, b) => b.total - a.total).indexOf(m) + 1;
    return { total: m.total, rank };
  },
  async getLeaderboard(limit = 10) {
    return mockScores.sort((a, b) => b.total - a.total).slice(0, limit)
      .map((s) => ({ name: s.name, total: s.total, matches: 1, best: s.total }));
  },
};

const real = Object.values(apiMods)[0];
export const api: Api = real && real.ask && real.startMatch ? (real as unknown as Api) : mock;

export const MascotImpl: ComponentType<MascotProps> | null = Object.values(mascotMods)[0]?.Mascot ?? null;
