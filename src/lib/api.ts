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
// Fires onChange whenever a match finishes (that's what moves the leaderboard).
export function subscribeLeaderboard(onChange: () => void): () => void {
  if (USE_MOCK || !supabase) return () => {};
  // A DB trigger broadcasts on 'misi-leaderboard' whenever a match finishes (base tables are private now).
  const ch = supabase
    .channel('misi-leaderboard')
    .on('broadcast', { event: 'changed' }, () => onChange())
    .subscribe();
  return () => { supabase!.removeChannel(ch); };
}

export type FeedEvent = { name: string; clue: string; target: string; rarity: number };
// Every landed clue, from a DB trigger broadcasting on topic 'misi-feed'. target = display word.
export function subscribeFeed(onEvent: (e: FeedEvent) => void): () => void {
  if (USE_MOCK || !supabase) return () => {};
  const ch = supabase
    .channel('misi-feed')
    .on('broadcast', { event: 'clue' }, ({ payload }) => {
      const p = payload as FeedEvent;
      onEvent({ ...p, target: TARGETS.find((t) => t.id === p.target)?.word ?? p.target });
    })
    .subscribe();
  return () => { supabase!.removeChannel(ch); };
}

export const signIn = USE_MOCK ? mock_signIn : real_signIn;
export const claimName = USE_MOCK ? mock_claimName : real_claimName;

export const ask = USE_MOCK ? mock_ask : real_ask;
export const startMatch = USE_MOCK ? mock_startMatch : real_startMatch;
export const finishMatch = USE_MOCK ? mock_finishMatch : real_finishMatch;
export const getLeaderboard = USE_MOCK ? mock_getLeaderboard : real_getLeaderboard;

// ───────────── phase 2: live 1v1 (Realtime presence + broadcast) ─────────────
// findMatch joins a lobby, pairs you with the searching player whose leaderboard total is
// nearest yours, and falls back to a bot after BOT_FALLBACK_MS. Both players get the same targets.
export interface Opponent { id: string; name: string; bot: boolean }
export interface DuelProgress { round: number; score: number; hit: boolean; done?: boolean }
export interface Duel { matchId: string; targets: Target[]; opponent: Opponent; room: string }

const BOT_FALLBACK_MS = 2000;
const ACCEPT_GRACE_MS = 3000;
const BOT_NAMES = ['Bolt Bot', 'Sparky', 'Zap'];

function botDuel(m: { matchId: string; targets: Target[] }): Duel {
  const name = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
  return { ...m, opponent: { id: 'bot', name, bot: true }, room: `bot:${m.matchId}` };
}

async function myTotal(name: string): Promise<number> {
  if (!supabase) return 0;
  const { data } = await supabase.from('misi_leaderboard').select('total').eq('name', name).limit(1);
  return data?.[0]?.total ?? 0;
}

export async function findMatch(playerName: string): Promise<Duel> {
  if (USE_MOCK || !supabase) return botDuel(await startMatch(playerName));
  const me = await player();
  const total = await myTotal(playerName);
  const lobby = supabase.channel('misi-lobby', { config: { presence: { key: me }, broadcast: { self: false } } });
  type Peer = { id: string; name: string; total: number; searching: boolean };

  return new Promise<Duel>((resolve) => {
    let settled = false;
    const finish = async (d: Duel | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      await lobby.untrack();
      supabase!.removeChannel(lobby);
      resolve(d ?? botDuel(await startMatch(playerName)));
    };
    // Bot after BOT_FALLBACK_MS with nobody to pair; once an offer is out, a short grace window replaces it.
    let timer = setTimeout(() => finish(null), BOT_FALLBACK_MS);
    let offered = false;

    const peers = (): Peer[] =>
      Object.values(lobby.presenceState<Peer>()).map((v) => v[0]).filter((p) => p && p.id !== me && p.searching);

    // Host = lower id of the pair. Host creates the match and offers its targets to the guest.
    lobby.on('presence', { event: 'sync' }, async () => {
      if (settled || offered) return;
      const nearest = peers().sort((a, b) => Math.abs(a.total - total) - Math.abs(b.total - total))[0];
      if (!nearest || me > nearest.id) return;
      offered = true;
      clearTimeout(timer);
      timer = setTimeout(() => finish(null), ACCEPT_GRACE_MS);
      const m = await real_startMatch(playerName).catch(() => null);
      if (!m) return finish(null);
      const room = `misi-duel-${m.matchId}`;
      lobby.send({ type: 'broadcast', event: 'offer', payload: { to: nearest.id, from: me, name: playerName, targetIds: m.targets.map((t) => t.id), room } });
      // Wait for the guest's accept (listener below); if it went elsewhere, the timer gives us a bot.
      pending = { m, room, id: nearest.id };
    });

    let pending: { m: { matchId: string; targets: Target[] }; room: string; id: string } | null = null;
    lobby.on('broadcast', { event: 'accept' }, ({ payload }) => {
      if (pending && payload.to === me && payload.room === pending.room)
        finish({ ...pending.m, room: pending.room, opponent: { id: pending.id, name: payload.name, bot: false } });
    });

    lobby.on('broadcast', { event: 'offer' }, async ({ payload }) => {
      if (settled || offered || payload.to !== me) return;
      offered = true;
      clearTimeout(timer); // committed to this human opponent
      lobby.send({ type: 'broadcast', event: 'accept', payload: { to: payload.from, name: playerName, room: payload.room } });
      try {
        const m = await real_startMatch(playerName, payload.targetIds);
        finish({ ...m, room: payload.room, opponent: { id: payload.from, name: payload.name, bot: false } });
      } catch { finish(null); }
    });

    lobby.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') await lobby.track({ id: me, name: playerName, total, searching: true });
    });
  });
}

// Live progress between the two duel players. For a bot room, the bot plays itself.
export function sendProgress(room: string, p: DuelProgress): void {
  if (room.startsWith('bot:') || !supabase) return;
  duelChannel(room).send({ type: 'broadcast', event: 'progress', payload: p });
}

export function onOpponentProgress(room: string, cb: (p: DuelProgress) => void): () => void {
  if (room.startsWith('bot:') || !supabase) {
    // Bot: lands a word every 8-20 s, 3 rounds.
    let round = 0, score = 0, alive = true;
    const tick = () => {
      if (!alive || round >= 3) return;
      setTimeout(() => {
        if (!alive) return;
        const hit = Math.random() < 0.6;
        if (hit) score += [150, 300, 450][Math.floor(Math.random() * 3)];
        round += 1;
        cb({ round, score, hit, done: round >= 3 });
        tick();
      }, 8000 + Math.random() * 12000);
    };
    tick();
    return () => { alive = false; };
  }
  const ch = duelChannel(room, (c) => c.on('broadcast', { event: 'progress' }, ({ payload }) => cb(payload as DuelProgress)));
  return () => { supabase!.removeChannel(ch); duelChannels.delete(room); };
}

type Chan = ReturnType<NonNullable<typeof supabase>['channel']>;
const duelChannels = new Map<string, Chan>();
// Call onOpponentProgress before sendProgress so the listener is bound before subscribe().
function duelChannel(room: string, bind?: (c: Chan) => void) {
  let ch = duelChannels.get(room);
  if (!ch) {
    ch = supabase!.channel(room, { config: { broadcast: { self: false } } });
    bind?.(ch);
    ch.subscribe();
    duelChannels.set(room, ch);
  } else bind?.(ch);
  return ch;
}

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
