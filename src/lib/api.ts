// API layer (owner: C Backend). Signatures fixed by CONTRACT.md.
// Real calls go to Supabase (Edge Function misi-ask decides every result server-side).
// Set VITE_MOCK=1 (or leave the Supabase env vars unset) to use the offline mock below.
import { createClient } from '@supabase/supabase-js';
import type { AskResult, LeaderboardRow, Target } from '../types';
import { TARGETS } from '../data/targets';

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
  if (error) {
    // Non-2xx: read the server's { error } text (e.g. 'name taken') instead of the generic message.
    const ctx = (error as { context?: Response }).context;
    const msg = ctx && typeof ctx.json === 'function' ? (await ctx.json().catch(() => null))?.error : null;
    throw new Error(msg || error.message);
  }
  if (data?.error) throw new Error(data.error);
  return data as T;
}

const ASK_TIMEOUT_MS = 12000;
// 12 s cap: past that, the round shows the mascot as overloaded instead of hanging.
async function real_ask(input: { targetId: string; clue: string; attempt: number; matchId: string }): Promise<AskResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<AskResult>((resolve) => {
    timer = setTimeout(() => resolve({
      answer: '...', hit: false, truthful: true, rarity: 0, score: 0, mascotState: 'thinking',
      degraded: true, reason: 'Mascot overloaded, try again',
    } as AskResult), ASK_TIMEOUT_MS);
  });
  try {
    return await Promise.race([call<AskResult>({ ...input }), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function real_startMatch(playerName: string, targetIds?: string[]): Promise<{ matchId: string; targets: Target[] }> {
  const r = await call<{ matchId: string; targets: Target[] }>({ action: 'start', playerName, targetIds });
  return { matchId: r.matchId, targets: r.targets };
}

async function real_finishMatch(matchId: string, playerName?: string): Promise<{ total: number; rank: number }> {
  // Also returns ratingBefore / ratingAfter / ratingTier (trophy rating), passed through as-is.
  return call<{ total: number; rank: number }>({ action: 'finish', matchId, playerName });
}

async function real_getLeaderboard(limit = 20): Promise<LeaderboardRow[]> {
  const { data, error } = await supabase!.from('misi_leaderboard').select('name,total,matches,best,card_path,rating,ratingTier').limit(limit);
  if (error) throw error;
  return (data ?? []).map(({ card_path, ...r }) => ({
    ...r,
    cardUrl: card_path ? supabase!.storage.from('misi-cards').getPublicUrl(card_path).data.publicUrl : undefined,
  })) as LeaderboardRow[];
}

// ───────────── auth: anon sign-in + username ─────────────
async function real_signIn(): Promise<{ uid: string; name: string | null }> {
  await player();
  const r = await call<{ uid: string; name: string | null }>({ action: 'whoami' });
  return { uid: r.uid, name: r.name };
}

// Throws Error('name taken') if another player has it.
async function real_claimName(name: string): Promise<void> {
  await call<{ ok: boolean }>({ action: 'claim', name });
}

// Store the player's email on their own row (needs a real anon-auth session). Throws Error('email taken' | 'invalid email').
async function real_setEmail(email: string): Promise<void> {
  await call<{ ok: boolean }>({ action: 'email', email });
}
async function mock_setEmail(_email: string) {}
export const setEmail = USE_MOCK ? mock_setEmail : real_setEmail;

// Log that a round ran out of time (analysis only; no score, no attempt used). Fire-and-forget is fine.
async function real_logTimeout(matchId: string, targetId: string): Promise<void> {
  await call<{ ok: boolean }>({ action: 'timeout', matchId, targetId });
}
async function mock_logTimeout(_matchId: string, _targetId: string) {}
export const logTimeout = USE_MOCK ? mock_logTimeout : real_logTimeout;

// Fire on page load: wakes the Edge Function (cold start) and the anon sign-in before the first match.
// Fire-and-forget; never throws.
export function warmup(): void {
  if (USE_MOCK || !supabase) return;
  supabase.functions.invoke('misi-ask', { body: { action: 'ping' } }).catch(() => {});
  player().catch(() => {});
}

let mockName: string | null = null;
async function mock_signIn() { return { uid: 'mock-uid', name: mockName }; }
async function mock_claimName(name: string) { mockName = name; }

// ───────────── storage: result cards ─────────────
// Uploads via the Edge Function (works with or without a real auth session); returns the public URL.
async function real_uploadCard(matchId: string, png: Blob): Promise<string> {
  const buf = new Uint8Array(await png.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  const r = await call<{ url: string }>({ action: 'card', matchId, png: btoa(bin) });
  return r.url;
}
async function mock_uploadCard(_matchId: string, png: Blob) { return URL_create(png); }
const URL_create = (b: Blob) => globalThis.URL.createObjectURL(b);
export const uploadCard = USE_MOCK ? mock_uploadCard : real_uploadCard;

// ───────────── realtime: live leaderboard + clue feed ─────────────
// One shared channel per topic: joined on the first listener, removed when the last one leaves,
// so several components can subscribe without two joins of the same topic fighting each other.
type Listener = (payload: unknown) => void;
const topics = new Map<string, { listeners: Set<Listener>; ch: ReturnType<NonNullable<typeof supabase>['channel']> }>();

function listen(topic: string, event: string, fn: Listener): () => void {
  if (USE_MOCK || !supabase) return () => {};
  let t = topics.get(topic);
  if (!t) {
    const listeners = new Set<Listener>();
    const ch = supabase.channel(topic)
      .on('broadcast', { event }, ({ payload }) => listeners.forEach((l) => { try { l(payload); } catch (e) { console.error(e); } }))
      .subscribe();
    t = { listeners, ch };
    topics.set(topic, t);
  }
  t.listeners.add(fn);
  return () => {
    const cur = topics.get(topic);
    if (!cur) return;
    cur.listeners.delete(fn);
    if (cur.listeners.size === 0) {
      topics.delete(topic);
      supabase!.removeChannel(cur.ch);
    }
  };
}

// Fires onChange whenever a match finishes (a DB trigger broadcasts on 'misi-leaderboard').
export function subscribeLeaderboard(onChange: () => void): () => void {
  return listen('misi-leaderboard', 'changed', () => onChange());
}

export type FeedEvent = { name: string; clue: string; target: string; rarity: number };
// Every landed clue, from a DB trigger broadcasting on topic 'misi-feed'. target = display word.
export function subscribeFeed(onEvent: (e: FeedEvent) => void): () => void {
  return listen('misi-feed', 'clue', (payload) => {
    const p = payload as FeedEvent;
    onEvent({ ...p, target: TARGETS.find((t) => t.id === p.target)?.word ?? p.target });
  });
}

export const signIn = USE_MOCK ? mock_signIn : real_signIn;
export const claimName = USE_MOCK ? mock_claimName : real_claimName;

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
