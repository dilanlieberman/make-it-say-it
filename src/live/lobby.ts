// Live lobby (owner: live session). One shared Realtime presence channel `misi-lobby`
// for the whole tab (module singleton), read through useLobby().
//
// Flow (zero waiting): play() -> presence status 'queue' -> every presence sync, all queued
// clients compute the SAME greedy nearest-rating pairing -> the lower lobbyId of a pair
// sends 'invite' -> the other replies 'accept' -> creator starts a match via the backend,
// writes misi_live_matches (RPC) and sends 'start' -> joiner starts a match with the same
// target ids and attaches it (RPC).
// HUMANS ONLY (Dilan, 10 Dec): no bot ever. Searching lasts while the screen is open; any pairing
// failure (create/join error, start timeout) puts you straight back in the queue.
import { useSyncExternalStore } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { startMatch, supabase } from '../lib/api';
import type { Target } from '../types';
import { lobbyId, myProfile, playerId, playerName } from './identity';

const START_TIMEOUT_MS = 8000; // joiner gave 'accept' but no 'start' arrived -> back to searching (placeholder, tune live)
const REINVITE_MS = 3000;      // host re-invites the same partner if no accept by then (placeholder, tune live)

export type LobbyStatus = 'idle' | 'queue' | 'playing';
export interface LobbyPlayer { lid: string; name: string; rating: number; tier?: string; status: LobbyStatus; since: number; at: number; dev?: boolean }
export interface LiveSetup {
  liveId: string;
  matchId: string;
  targets: Target[];
  role: 'a' | 'b';
  opponent: { lid: string; name: string; rating: number; tier?: string };
}
export type Phase = 'offline' | 'idle' | 'searching' | 'pairing' | 'live';
export interface LobbyState {
  connected: boolean;
  online: number;          // distinct players in the lobby, including me
  players: LobbyPlayer[];
  me: string;              // my lobbyId
  phase: Phase;
  live: LiveSetup | null;  // set when phase === 'live'
  challenge: { lid: string; name: string; rating: number; tier?: string } | null; // someone challenged me
  challenging: string | null; // name of the player I challenged (pending)
}

let state: LobbyState = { connected: false, online: 0, players: [], me: lobbyId, phase: supabase ? 'idle' : 'offline', live: null, challenge: null, challenging: null };
const listeners = new Set<() => void>();
function set(patch: Partial<LobbyState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

let channel: RealtimeChannel | null = null;
// Test tabs (localhost, previews) are tagged dev and only ever see / pair with other dev tabs,
// so they never show up as "online" for real players or get matched with them.
const PROD_HOST = 'make-it-say-it-tau.vercel.app';
const DEV = typeof location !== 'undefined' && location.hostname !== PROD_HOST;
const meta: LobbyPlayer = { lid: lobbyId, name: playerName(), rating: 1000, status: 'idle', since: 0, at: Date.now(), dev: DEV };
// Merged view of everyone: presence is the source of who's online, but it lags ~1.5 s,
// so status changes are also broadcast ('status') and the newest `at` wins.
// seen = any sign of life (presence or broadcast); heard = last 'status' broadcast (the heartbeat).
const known = new Map<string, LobbyPlayer & { seen: number; heard: number }>();
const STALE_MS = 5000;       // broadcast-only entries not (yet) in presence are dropped after this
const HEARTBEAT_MS = 4000;   // while searching, re-broadcast my status this often (placeholder, tune live)
const FRESH_MS = 10000;      // only pair with queued players heard from within this window (placeholder, tune live)
let heartbeat: ReturnType<typeof setInterval> | undefined;
let invitedAt = 0;
let reconnectTries = 0;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let creating = false, joining = false; // in-flight guards: never start two matches for one pairing
let failStreak = 0; // consecutive pairing failures -> back off before re-queueing
let challengeUntil = 0; // while my direct challenge is pending, don't auto-pair
const CHALLENGE_MS = 15000; // a challenge waits this long for Accept (placeholder, tune live)
let startTimer: ReturnType<typeof setTimeout> | undefined;
let invitedTo: string | null = null;  // creator: who I invited
let acceptedFrom: string | null = null; // joiner: whose invite I accepted

function track() {
  meta.at = Date.now();
  upsert(meta);
  if (channel && state.connected) {
    void channel.track({ ...meta });
    send('status', { ...meta });
  }
}
function upsert(p: LobbyPlayer, viaBroadcast = false) {
  const now = Date.now();
  const cur = known.get(p.lid);
  const heard = viaBroadcast || p.lid === lobbyId ? now : cur?.heard ?? 0;
  if (!cur || p.at >= cur.at) known.set(p.lid, { ...p, seen: now, heard });
  else { cur.seen = now; cur.heard = heard; }
}
// Same world as me only (prod vs dev tabs).
const sameWorld = (p: LobbyPlayer) => !!p.dev === DEV;
function refresh() {
  const players = [...known.values()].filter(sameWorld).map(({ seen: _s, heard: _h, ...p }) => p);
  set({ players, online: players.length });
  tryPair();
}
// Pairable = same world, queued, and heard from recently (ghost/left-open tabs never match).
function pairable(): LobbyPlayer[] {
  const now = Date.now();
  return [...known.values()].filter((p) => sameWorld(p) && p.status === 'queue' && (p.lid === lobbyId || now - p.heard <= FRESH_MS));
}
function clearTimers() {
  clearTimeout(startTimer);
  clearInterval(heartbeat);
}
function send(event: string, payload: Record<string, unknown>) {
  void channel?.send({ type: 'broadcast', event, payload: { ...payload, from: lobbyId } });
}

function syncPresence() {
  if (!channel) return;
  const ps = channel.presenceState<LobbyPlayer>();
  const inPresence = new Set<string>();
  for (const metas of Object.values(ps)) {
    for (const m of metas) if (m?.lid) { inPresence.add(m.lid); upsert({ lid: m.lid, name: m.name, rating: m.rating, tier: m.tier, status: m.status, since: m.since, at: m.at ?? 0, dev: m.dev }); }
  }
  const now = Date.now();
  for (const [lid, p] of known) if (!inPresence.has(lid) && lid !== lobbyId && now - p.seen > STALE_MS) known.delete(lid);
}

// Deterministic greedy pairing: oldest queued player takes the nearest trophy rating
// (ties: older, then lower lobbyId). Every client computes the same pairs.
function partnerOf(me: string, players: LobbyPlayer[]): LobbyPlayer | null {
  const q = players.filter((p) => p.status === 'queue').sort((a, b) => a.since - b.since || a.lid.localeCompare(b.lid));
  const used = new Set<string>();
  for (const p of q) {
    if (used.has(p.lid)) continue;
    let best: LobbyPlayer | null = null;
    for (const o of q) {
      if (o.lid === p.lid || used.has(o.lid)) continue;
      if (!best || Math.abs(o.rating - p.rating) < Math.abs(best.rating - p.rating)) best = o;
    }
    if (!best) break;
    used.add(p.lid); used.add(best.lid);
    if (p.lid === me) return best;
    if (best.lid === me) return p;
  }
  return null;
}

function tryPair() {
  if (state.phase !== 'searching' || Date.now() < challengeUntil) return; // my challenge is pending
  const partner = partnerOf(lobbyId, pairable());
  if (!partner || lobbyId > partner.lid) return;
  if (invitedTo === partner.lid && Date.now() - invitedAt < REINVITE_MS) return;
  invitedTo = partner.lid;
  invitedAt = Date.now();
  send('invite', { to: partner.lid });
}

function acceptInvite(from: string) {
  clearTimers();
  acceptedFrom = from;
  meta.status = 'playing'; // out of the queue so nobody else pairs with me
  track();
  set({ phase: 'pairing', challenge: null, challenging: null });
  send('accept', { to: from });
  startTimer = setTimeout(requeue, START_TIMEOUT_MS);
}

/** Tap a searching player: challenge them directly. They see "<me> challenges you! Accept". */
function challengePlayer(lid: string) {
  if (state.phase !== 'searching') return;
  const target = state.players.find((p) => p.lid === lid);
  invitedTo = lid;
  invitedAt = Date.now();
  challengeUntil = Date.now() + CHALLENGE_MS;
  send('invite', { to: lid, challenge: true, name: meta.name, rating: meta.rating, tier: meta.tier });
  set({ challenging: target?.name ?? 'them' });
  setTimeout(() => { if (state.challenging && Date.now() >= challengeUntil) set({ challenging: null }); }, CHALLENGE_MS + 50);
}
function acceptChallenge() {
  const c = state.challenge;
  if (!c || state.phase !== 'searching') return;
  acceptInvite(c.lid);
}
function declineChallenge() {
  const c = state.challenge;
  if (!c) return;
  send('decline', { to: c.lid });
  set({ challenge: null });
}

// Pairing fell through: straight back into the queue (never a bot).
function requeue() {
  if (state.phase !== 'pairing' && state.phase !== 'searching') return;
  // Back off 2 s, 4 s, ... (max 10 s) after repeated failures so a broken backend can't spin up matches.
  failStreak += 1;
  const wait = Math.min(10000, 2000 * (failStreak - 1));
  if (!wait) { play(); return; }
  clearTimers();
  invitedTo = acceptedFrom = null;
  meta.status = 'idle';
  track();
  set({ phase: 'searching', live: null });
  startTimer = setTimeout(() => { if (state.phase === 'searching') play(); }, wait);
}

function opponentInfo(lid: string) {
  const p = state.players.find((x) => x.lid === lid);
  return { lid, name: p?.name ?? 'Opponent', rating: p?.rating ?? 1000, tier: p?.tier };
}

// Creator: the invited player accepted -> start a real match, register it as live, tell them.
async function create(opp: string) {
  // One match creation at a time, and only while this pairing is still on (no orphan matches).
  if (creating || state.phase !== 'pairing') return;
  creating = true;
  try {
    const m = await startMatch(playerName());
    const { data: liveId, error } = await supabase!.rpc('misi_live_create', { p_me: await playerId(), p_match: m.matchId });
    if (error || !liveId) throw error ?? new Error('no live id');
    if (state.phase !== 'pairing') return; // gave up meanwhile
    clearTimers();
    send('start', { to: opp, liveId, targetIds: m.targets.map((t) => t.id) });
    failStreak = 0;
    set({ phase: 'live', live: { liveId: liveId as string, matchId: m.matchId, targets: m.targets, role: 'a', opponent: opponentInfo(opp) } });
  } catch (e) {
    console.warn('[live] create failed, back to searching', e);
    if (state.phase === 'pairing') requeue();
  } finally {
    creating = false;
  }
}

// startMatch(name, targetIds): the backend gives the guest the host's targets.
const startWith = startMatch as (name: string, targetIds?: string[]) => Promise<{ matchId: string; targets: Target[] }>;

// Joiner: creator says the live match exists -> start my own match with the SAME targets and attach it.
async function join(opp: string, liveId: string, targetIds: string[]) {
  if (joining || state.phase !== 'pairing') return;
  joining = true;
  try {
    const m = await startWith(playerName(), targetIds);
    if (m.targets.map((t) => t.id).join() !== targetIds.join()) throw new Error('targets differ');
    const { error } = await supabase!.rpc('misi_live_join', { p_live: liveId, p_me: await playerId(), p_match: m.matchId });
    if (error) throw error;
    if (state.phase !== 'pairing') return;
    clearTimers();
    failStreak = 0;
    set({ phase: 'live', live: { liveId, matchId: m.matchId, targets: m.targets, role: 'b', opponent: opponentInfo(opp) } });
  } catch (e) {
    console.warn('[live] join failed, back to searching', e);
    if (state.phase === 'pairing') requeue();
  } finally {
    joining = false;
  }
}

function connect() {
  if (channel || !supabase) return;
  // supabase.channel() hands back an existing channel with the same topic (e.g. after a hot reload),
  // which can't take new callbacks once subscribed: drop it first.
  supabase.getChannels().filter((c) => c.topic === 'realtime:misi-lobby').forEach((c) => void supabase!.removeChannel(c));
  const ch = supabase.channel('misi-lobby', { config: { presence: { key: lobbyId }, broadcast: { self: false } } });
  channel = ch;
  ch
    .on('presence', { event: 'sync' }, () => { syncPresence(); refresh(); })
    .on('presence', { event: 'leave' }, ({ key }) => { if (key !== lobbyId) known.delete(key); refresh(); })
    .on('broadcast', { event: 'status' }, ({ payload }) => {
      const p = payload as LobbyPlayer;
      const isNewQueue = p.status === 'queue' && known.get(p.lid)?.status !== 'queue';
      upsert(p, true);
      // A newcomer joined the queue: tell them about me right away (presence would take ~1.5 s).
      if (isNewQueue && sameWorld(p) && meta.status === 'queue') send('status', { ...meta });
      refresh();
    })
    .on('broadcast', { event: 'invite' }, ({ payload }) => {
      if (payload.to !== lobbyId || state.phase !== 'searching') return;
      if (!pairable().some((p) => p.lid === payload.from)) return; // stale or other-world inviter
      // A direct challenge waits for my Accept; an automatic pairing invite is accepted at once.
      if (payload.challenge) {
        set({ challenge: { lid: payload.from, name: payload.name ?? 'Someone', rating: payload.rating ?? 1000, tier: payload.tier } });
        return;
      }
      acceptInvite(payload.from);
    })
    .on('broadcast', { event: 'decline' }, ({ payload }) => {
      if (payload.to !== lobbyId || invitedTo !== payload.from) return;
      challengeUntil = 0;
      invitedTo = null;
      set({ challenging: null });
    })
    .on('broadcast', { event: 'accept' }, ({ payload }) => {
      if (payload.to !== lobbyId || state.phase !== 'searching' || invitedTo !== payload.from) return;
      clearTimers();
      meta.status = 'playing';
      track();
      set({ phase: 'pairing', challenge: null, challenging: null });
      void create(payload.from);
    })
    .on('broadcast', { event: 'start' }, ({ payload }) => {
      if (payload.to !== lobbyId || state.phase !== 'pairing' || acceptedFrom !== payload.from) return;
      clearTimers(); // host delivered; join() falls back to the bot itself on error
      void join(payload.from, payload.liveId, payload.targetIds ?? []);
    })
    .subscribe((s, err) => {
      console.info('[live] lobby', s, err ?? '');
      if (channel !== ch) return; // an old channel we already replaced
      if (s === 'SUBSCRIBED') { reconnectTries = 0; set({ connected: true }); track(); refresh(); }
      if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') {
        set({ connected: false });
        // Drop it and build a fresh channel with back-off (1 s, 2 s, 4 s … max 15 s).
        channel = null;
        void supabase!.removeChannel(ch);
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(connect, Math.min(15000, 1000 * 2 ** reconnectTries++));
      }
    });

  // Name + trophy rating + tier (server-written rating). Rating drives nearest-rating pairing.
  void myProfile().then((p) => { meta.name = p.name; meta.rating = p.rating; meta.tier = p.tier; track(); });
}

/** Join the queue. Resolves to a human match or the bot within ~2 s. */
function play() {
  if (!channel) connect(); // e.g. after a dropped connection
  clearTimers();
  invitedTo = acceptedFrom = null;
  void myProfile(true).then((p) => { meta.name = p.name; meta.rating = p.rating; meta.tier = p.tier; if (state.phase === 'searching') track(); });
  // Not connected yet: still 'searching'; the SUBSCRIBED handler tracks my queue status.
  meta.status = 'queue';
  meta.since = Date.now();
  track();
  challengeUntil = 0;
  set({ phase: 'searching', live: null, challenge: null, challenging: null });
  // Every second while searching: retry pairing (re-invites), heartbeat my status every HEARTBEAT_MS.
  heartbeat = setInterval(() => {
    if (state.phase !== 'searching') return;
    if (Date.now() - meta.at >= HEARTBEAT_MS) track();
    refresh();
  }, 1000);
  tryPair();
}

/** Back to idle (still online in the lobby). */
function leave() {
  clearTimers();
  invitedTo = acceptedFrom = null;
  meta.status = 'idle';
  track();
  challengeUntil = 0;
  set({ phase: supabase ? 'idle' : 'offline', live: null, challenge: null, challenging: null });
}

function subscribe(l: () => void) {
  listeners.add(l);
  connect();
  return () => { listeners.delete(l); };
}
const snapshot = () => state;

/** Lobby hook: `online` count, players, current phase, and play()/leave(). */
export function useLobby() {
  const s = useSyncExternalStore(subscribe, snapshot, snapshot);
  return { ...s, play, leave, challengePlayer, acceptChallenge, declineChallenge };
}

// Dev-only handle for testing two tabs: window.__misiLobby.state() / .play()
if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__misiLobby = { state: () => state, play, leave };
