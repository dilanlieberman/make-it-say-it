// API layer (owner: C Backend). MOCK for now: same signatures as CONTRACT.md.
// Real Supabase calls replace these; the mock stays behind VITE_MOCK=1.
import type { AskResult, LeaderboardRow, Target } from '../types';

// Small local target list so the mock works before src/data/targets.ts lands.
const MOCK_TARGETS: (Target & { hints: string[] })[] = [
  { id: 'ouagadougou', word: 'Ouagadougou', accept: ['ouagadougou'], tier: 'diamond', field: 'geography', hints: ['burkina', 'faso'] },
  { id: 'photosynthesis', word: 'Photosynthesis', accept: ['photosynthesis'], tier: 'silver', field: 'science', hints: ['chlorophyll', 'sunlight', 'plants'] },
  { id: 'napoleon', word: 'Napoleon', accept: ['napoleon', 'napoleon bonaparte'], tier: 'bronze', field: 'history', hints: ['waterloo', 'corsica', 'elba'] },
  { id: 'saturn', word: 'Saturn', accept: ['saturn'], tier: 'bronze', field: 'science', hints: ['rings', 'titan', 'sixth'] },
  { id: 'kilimanjaro', word: 'Kilimanjaro', accept: ['kilimanjaro'], tier: 'gold', field: 'geography', hints: ['tanzania', 'tallest', 'africa'] },
];
const WRONG = ['banana', 'jupiter', 'paris', 'caesar', 'oxygen', 'everest', 'mars', 'london'];

const mockMatches = new Map<string, { name: string; total: number }>();
const mockBoard = new Map<string, LeaderboardRow>();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function ask(input: { targetId: string; clue: string; attempt: number; matchId: string }): Promise<AskResult> {
  await sleep(600);
  const t = MOCK_TARGETS.find((x) => x.id === input.targetId);
  const clue = input.clue.toLowerCase();
  const hit = !!t && t.hints.some((h) => clue.includes(h));
  const answer = hit && t ? t.word : WRONG[Math.floor(Math.random() * WRONG.length)];
  const words = clue.trim().split(/\s+/).filter(Boolean).length || 1;
  const rarity = 100;
  const mult = input.attempt <= 1 ? 3 : input.attempt === 2 ? 2 : 1;
  const score = hit ? Math.round((rarity * mult) / words) : 0;
  const m = mockMatches.get(input.matchId);
  if (m) m.total += score;
  return { answer, hit, truthful: true, rarity, score, mascotState: hit ? 'exploding' : 'dodging' };
}

export async function startMatch(playerName: string): Promise<{ matchId: string; targets: Target[] }> {
  await sleep(200);
  const matchId = `mock-${Date.now()}`;
  mockMatches.set(matchId, { name: playerName, total: 0 });
  const targets = [...MOCK_TARGETS].sort(() => Math.random() - 0.5).slice(0, 3).map(({ hints: _h, ...t }) => t);
  return { matchId, targets };
}

export async function finishMatch(matchId: string): Promise<{ total: number; rank: number }> {
  await sleep(200);
  const m = mockMatches.get(matchId);
  const total = m?.total ?? 0;
  if (m) {
    const row = mockBoard.get(m.name) ?? { name: m.name, total: 0, matches: 0, best: 0 };
    row.total += total; row.matches += 1; row.best = Math.max(row.best, total);
    mockBoard.set(m.name, row);
  }
  const rows = [...mockBoard.values()].sort((a, b) => b.total - a.total);
  const rank = Math.max(1, rows.findIndex((r) => r.name === m?.name) + 1);
  return { total, rank };
}

export async function getLeaderboard(limit = 20): Promise<LeaderboardRow[]> {
  await sleep(150);
  return [...mockBoard.values()].sort((a, b) => b.total - a.total).slice(0, limit);
}
