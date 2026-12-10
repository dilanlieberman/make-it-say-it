// API layer (owner: C Backend). Signatures fixed by CONTRACT.md.
// Real calls go to Supabase (Edge Function misi-ask decides every result server-side).
// Set VITE_MOCK=1 (or leave the Supabase env vars unset) to use the offline mock below.
import { createClient } from '@supabase/supabase-js';
import type { AskResult, LeaderboardRow, Target } from '../types';

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const USE_MOCK = import.meta.env.VITE_MOCK === '1' || !URL || !KEY;

export const supabase = USE_MOCK ? null : createClient(URL!, KEY!);

// Player identity: anonymous Supabase sign-in when the project allows it,
// otherwise a random id kept in localStorage (the server accepts either).
const PID_KEY = 'misi_player_id';
let ready: Promise<string> | null = null;
function player(): Promise<string> {
  if (!ready) {
    ready = (async () => {
      const { data } = await supabase!.auth.getSession();
      if (data.session) return data.session.user.id;
      const anon = await supabase!.auth.signInAnonymously();
      if (anon.data.user) return anon.data.user.id;
      let id = localStorage.getItem(PID_KEY);
      if (!id) { id = crypto.randomUUID(); localStorage.setItem(PID_KEY, id); }
      return id;
    })();
  }
  return ready;
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const playerId = await player();
  const { data, error } = await supabase!.functions.invoke('misi-ask', { body: { ...body, playerId } });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data as T;
}

async function real_ask(input: { targetId: string; clue: string; attempt: number; matchId: string }): Promise<AskResult> {
  return call<AskResult>({ ...input });
}

async function real_startMatch(playerName: string): Promise<{ matchId: string; targets: Target[] }> {
  const r = await call<{ matchId: string; targets: Target[] }>({ action: 'start', playerName });
  return { matchId: r.matchId, targets: r.targets };
}

async function real_finishMatch(matchId: string, playerName?: string): Promise<{ total: number; rank: number }> {
  return call<{ total: number; rank: number }>({ action: 'finish', matchId, playerName });
}

async function real_getLeaderboard(limit = 20): Promise<LeaderboardRow[]> {
  const { data, error } = await supabase!.from('misi_leaderboard').select('name,total,matches,best').limit(limit);
  if (error) throw error;
  return (data ?? []) as LeaderboardRow[];
}

export const ask = USE_MOCK ? mock_ask : real_ask;
export const startMatch = USE_MOCK ? mock_startMatch : real_startMatch;
export const finishMatch = USE_MOCK ? mock_finishMatch : real_finishMatch;
export const getLeaderboard = USE_MOCK ? mock_getLeaderboard : real_getLeaderboard;

// ───────────── offline mock ─────────────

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

async function mock_ask(input: { targetId: string; clue: string; attempt: number; matchId: string }): Promise<AskResult> {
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

async function mock_startMatch(playerName: string): Promise<{ matchId: string; targets: Target[] }> {
  await sleep(200);
  const matchId = `mock-${Date.now()}`;
  mockMatches.set(matchId, { name: playerName, total: 0 });
  const targets = [...MOCK_TARGETS].sort(() => Math.random() - 0.5).slice(0, 3).map(({ hints: _h, ...t }) => t);
  return { matchId, targets };
}

async function mock_finishMatch(matchId: string, playerName?: string): Promise<{ total: number; rank: number }> {
  await sleep(200);
  const m = mockMatches.get(matchId);
  if (m && playerName) m.name = playerName;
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

async function mock_getLeaderboard(limit = 20): Promise<LeaderboardRow[]> {
  await sleep(150);
  return [...mockBoard.values()].sort((a, b) => b.total - a.total).slice(0, limit);
}
