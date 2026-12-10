// misi-ask: the only place game results are decided. Never trusts the client for hit/score.
// Actions: start (create match), ask (mascot answer + truth check + score), finish (total + rank).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { TARGETS } from '../_shared/targets.ts';
import { SCORING, scoreClue } from '../_shared/scoring.ts';
import type { AskResult, Target, Tier } from '../_shared/types.ts';

const MODEL = 'claude-sonnet-5-5';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

// Player id: the signed-in user if there is one, else the client's random id (anon sign-in may be off).
async function playerId(req: Request, fallback?: string): Promise<string | null> {
  const token = req.headers.get('Authorization')?.replace('Bearer ', '');
  if (token) {
    const { data } = await db.auth.getUser(token);
    if (data.user) return data.user.id;
  }
  return fallback && UUID.test(fallback) ? fallback : null;
}

// Workspace header only when the ANTHROPIC_WORKSPACE_ID secret is set.
function anthropicHeaders(): Record<string, string> {
  const h: Record<string, string> = {
    'x-api-key': Deno.env.get('ANTHROPIC_API_KEY') ?? '',
    'anthropic-version': '2023-06-01',
    'content-type': 'application/json',
  };
  const ws = Deno.env.get('ANTHROPIC_WORKSPACE_ID');
  if (ws) h['anthropic-workspace-id'] = ws;
  return h;
}

// Fallback when the AI call fails: the round keeps going with a random wrong word.
const FALLBACK_WORDS = ['banana', 'jupiter', 'paris', 'caesar', 'oxygen', 'everest', 'mars', 'london', 'penguin', 'volcano'];
const fallbackWord = () => FALLBACK_WORDS[Math.floor(Math.random() * FALLBACK_WORDS.length)];

async function claude(system: string, user: string, maxTokens: number): Promise<string> {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: anthropicHeaders(),
    // Sonnet 5.5 thinks by default and the thinking eats a small max_tokens; 'between_tools' = answer directly.
    body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, thinking: { type: 'between_tools' }, system, messages: [{ role: 'user', content: user }] }),
  });
  if (!r.ok) {
    const body = await r.text();
    console.error('anthropic error', r.status, body.slice(0, 500));
    throw new Error(`anthropic ${r.status}: ${body.slice(0, 200)}`);
  }
  const d = await r.json();
  const text = (d.content ?? []).filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('').trim();
  if (!text) {
    console.error('empty claude reply', JSON.stringify(d).slice(0, 500));
    throw new Error('empty claude reply');
  }
  return text;
}

// The mascot never sees the target: it only reads the clue, so it can't cheat either way.
const MASCOT_SYSTEM = `You are the mascot in a word game. The player writes a clue; you reply with EXACTLY ONE word (or one proper name, e.g. "Burkina Faso" counts as one name) that the clue describes.
Rules:
- You fight back. If the clue fits more than one answer, deliberately give a DIFFERENT valid answer than the most obvious one.
- Only give the obvious answer when the clue truly fits nothing else.
- Never say anything that isn't a real, correct answer to the clue.
- Output only the word. No punctuation, no explanation.`;

const TRUTH_SYSTEM = `You are a strict fact checker for a word game. Given a target and a clue, decide whether the clue is factually true about the target. Reply with only "true" or "false".`;

async function mascotAnswer(clue: string): Promise<string> {
  const raw = await claude(MASCOT_SYSTEM, `Clue: ${clue}`, 40);
  return raw.split('\n')[0].replace(/[."'!?]/g, '').trim().slice(0, 60);
}

const SAME_SYSTEM = `You judge a word game. Does the ANSWER name the same thing as the TARGET (alternate spelling, transliteration, nickname, or synonym for the exact same entity)? A related or broader/narrower thing does NOT count. Reply only "yes" or "no".`;

// Hit by meaning: accept list is the fast path; otherwise ask the model (e.g. "Ulan Bator" = Ulaanbaatar).
async function sameThing(target: Target, answer: string): Promise<boolean> {
  const a = norm(answer);
  if (target.accept.includes(a) || a === norm(target.word)) return true;
  const raw = await claude(SAME_SYSTEM, `TARGET: ${target.word}\nANSWER: ${answer}`, 10);
  return raw.toLowerCase().startsWith('yes');
}

async function truthCheck(target: Target, clue: string): Promise<boolean> {
  const raw = await claude(TRUTH_SYSTEM, `Target: ${target.word}\nClue: ${clue}`, 10);
  return raw.toLowerCase().startsWith('true');
}

// Vector rarity: embed the clue with the Edge runtime's built-in gte-small (no extra key),
// then count previous clues for this target with cosine similarity > 0.85 (pgvector).
declare const Supabase: { ai: { Session: new (model: string) => { run: (input: string, opts: Record<string, unknown>) => Promise<number[]> } } };
const embedder = new Supabase.ai.Session('gte-small');

async function embed(text: string): Promise<number[]> {
  return await embedder.run(text, { mean_pool: true, normalize: true });
}

// 0 similar = unique, 1-2 = uncommon, else common. Values from SCORING.
async function rarityOf(targetId: string, embedding: number[]): Promise<{ rarity: number; similar: string[] }> {
  const { data, error } = await db.rpc('misi_similar_clues', {
    p_target_id: targetId,
    p_embedding: JSON.stringify(embedding),
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  const n = row?.similar_count ?? 0;
  const similar: string[] = row?.nearest ?? [];
  const rarity = n === 0 ? SCORING.rarity.unique : n <= 2 ? SCORING.rarity.uncommon : SCORING.rarity.common;
  return { rarity, similar };
}

// One target per tier, easy -> hard: bronze, silver, gold.
function pickTargets(): Target[] {
  const tiers: Tier[] = ['bronze', 'silver', 'gold'];
  return tiers.map((tier) => {
    const pool = TARGETS.filter((t) => t.tier === tier);
    return pool[Math.floor(Math.random() * pool.length)];
  }).filter(Boolean);
}

async function start(req: Request, body: { playerName?: string; playerId?: string; targetIds?: string[] }) {
  const pid = await playerId(req, body.playerId);
  if (!pid) return json({ error: 'no player' }, 400);
  const name = (body.playerName ?? 'Player').trim().slice(0, 32) || 'Player';
  const up = await db.from('misi_players').upsert({ id: pid, name }, { onConflict: 'id', ignoreDuplicates: true });
  if (up.error) throw up.error;
  // 1v1: the guest plays the host's targets (ids must be real targets).
  const given = (body.targetIds ?? []).map((id) => TARGETS.find((t) => t.id === id)).filter(Boolean) as Target[];
  const targets = given.length === 3 ? given : pickTargets();
  const { data, error } = await db
    .from('misi_matches')
    .insert({ player_id: pid, target_ids: targets.map((t) => t.id) })
    .select('id')
    .single();
  if (error) throw error;
  return json({ matchId: data.id, targets, playerId: pid });
}

async function ask(req: Request, body: { targetId: string; clue: string; matchId: string; playerId?: string }) {
  const pid = await playerId(req, body.playerId);
  const clue = (body.clue ?? '').trim().slice(0, 200);
  if (!pid || !clue || !UUID.test(body.matchId ?? '')) return json({ error: 'bad input' }, 400);

  const { data: match } = await db.from('misi_matches').select('player_id, target_ids, finished').eq('id', body.matchId).single();
  if (!match || match.player_id !== pid) return json({ error: 'not your match' }, 403);
  if (match.finished) return json({ error: 'match finished' }, 409);
  if (!match.target_ids.includes(body.targetId)) return json({ error: 'target not in match' }, 400);
  const target = TARGETS.find((t) => t.id === body.targetId);
  if (!target) return json({ error: 'unknown target' }, 400);

  // Attempt number is counted on the server; client's `attempt` is ignored.
  const prior = await db.from('misi_attempts').select('hit').eq('match_id', body.matchId).eq('target_id', target.id);
  if (prior.data?.some((a) => a.hit)) return json({ error: 'already solved' }, 409);
  const attemptNo = (prior.data?.length ?? 0) + 1;

  const clueNorm = norm(clue);
  // Core rule: make it say it WITHOUT saying it. Clue containing the target (or a variant) = no cheating.
  const padded = ` ${clueNorm} `;
  const squashed = clueNorm.replace(/ /g, '');
  const cheat = [target.word, ...target.accept].map(norm).filter(Boolean)
    .some((v) => padded.includes(` ${v} `) || (v.length >= 5 && squashed.includes(v.replace(/ /g, ''))));
  if (cheat) {
    const r: AskResult = { answer: 'Cheater', hit: false, truthful: false, rarity: 0, score: 0, mascotState: 'smug' };
    return json({ ...r, cheat: true });
  }
  // Embedding + rarity runs alongside the AI calls; if it fails we still play (rarity falls back to unique).
  const rarityP = embed(clue)
    .then(async (embedding) => ({ embedding, ...(await rarityOf(target.id, embedding)) }))
    .catch((e) => { console.error('vector rarity failed', e); return { embedding: null as number[] | null, rarity: SCORING.rarity.unique, similar: [] as string[] }; });
  let answer: string, truthful: boolean, rarity: number, similar: string[], embedding: number[] | null;
  try {
    let rr;
    [answer, truthful, rr] = await Promise.all([mascotAnswer(clue), truthCheck(target, clue), rarityP]);
    ({ rarity, similar, embedding } = rr);
  } catch (e) {
    // AI (or DB) down: answer with a wrong word, score nothing, and don't use up the attempt.
    console.error('misi-ask AI fallback:', e);
    let word = fallbackWord();
    while (target.accept.includes(word)) word = fallbackWord();
    const r: AskResult = { answer: word, hit: false, truthful: true, rarity: 0, score: 0, mascotState: 'dodging' };
    return json(r);
  }
  let hit = false;
  try { hit = await sameThing(target, answer); } catch (e) { console.error('same-thing check failed', e); hit = target.accept.includes(norm(answer)); }
  const wordCount = clueNorm.split(' ').filter(Boolean).length || 1;
  const score = hit ? scoreClue({ rarity, attempt: attemptNo, wordCount, truthful, tier: target.tier }) : 0;

  const ins = await db.from('misi_attempts').insert({
    match_id: body.matchId, player_id: pid, target_id: target.id, clue, clue_norm: clueNorm,
    answer, hit, truthful, rarity, score, attempt_no: attemptNo,
    embedding: embedding ? JSON.stringify(embedding) : null,
  });
  if (ins.error) throw ins.error;

  const result: AskResult = { answer, hit, truthful, rarity, score, mascotState: hit ? 'exploding' : 'dodging', similar };
  return json(result);
}

// Claim a unique username for this player. Returns 409 if someone else has it.
async function setUsername(pid: string, raw: string): Promise<'ok' | 'taken' | 'invalid'> {
  const username = raw.trim().replace(/\s+/g, ' ').slice(0, 24);
  if (!username) return 'invalid';
  await db.from('misi_players').upsert({ id: pid, name: 'Player' }, { onConflict: 'id', ignoreDuplicates: true });
  const { error } = await db.from('misi_players').update({ username }).eq('id', pid);
  if (error) return error.code === '23505' ? 'taken' : (() => { throw error; })();
  return 'ok';
}

async function claim(req: Request, body: { name?: string; playerId?: string }) {
  const pid = await playerId(req, body.playerId);
  if (!pid) return json({ error: 'no player' }, 400);
  const r = await setUsername(pid, body.name ?? '');
  if (r === 'taken') return json({ error: 'name taken' }, 409);
  if (r === 'invalid') return json({ error: 'invalid name' }, 400);
  return json({ ok: true });
}

async function whoami(req: Request, body: { playerId?: string }) {
  const pid = await playerId(req, body.playerId);
  if (!pid) return json({ uid: null, name: null });
  const { data } = await db.from('misi_players').select('username').eq('id', pid).maybeSingle();
  return json({ uid: pid, name: data?.username ?? null });
}

// Store a result card PNG (base64) at misi-cards/{player}/{match}.png. Used when the client isn't signed in.
async function card(req: Request, body: { matchId: string; playerId?: string; png?: string }) {
  const pid = await playerId(req, body.playerId);
  if (!pid || !UUID.test(body.matchId ?? '') || !body.png) return json({ error: 'bad input' }, 400);
  const { data: match } = await db.from('misi_matches').select('player_id').eq('id', body.matchId).single();
  if (!match || match.player_id !== pid) return json({ error: 'not your match' }, 403);
  const bytes = Uint8Array.from(atob(body.png.replace(/^data:image\/png;base64,/, '')), (c) => c.charCodeAt(0));
  if (bytes.length > 2_000_000) return json({ error: 'too big' }, 413);
  const path = `${pid}/${body.matchId}.png`;
  const up = await db.storage.from('misi-cards').upload(path, bytes, { contentType: 'image/png', upsert: true });
  if (up.error) throw up.error;
  await db.from('misi_matches').update({ card_path: path }).eq('id', body.matchId);
  return json({ path, url: db.storage.from('misi-cards').getPublicUrl(path).data.publicUrl });
}

async function finish(req: Request, body: { matchId: string; playerId?: string; playerName?: string }) {
  const pid = await playerId(req, body.playerId);
  if (!pid || !UUID.test(body.matchId ?? '')) return json({ error: 'bad input' }, 400);
  const { data: match } = await db.from('misi_matches').select('player_id').eq('id', body.matchId).single();
  if (!match || match.player_id !== pid) return json({ error: 'not your match' }, 403);
  if (body.playerName?.trim()) await setUsername(pid, body.playerName).catch((e) => console.error('username', e));
  const { data: rows } = await db.from('misi_attempts').select('score').eq('match_id', body.matchId);
  const total = (rows ?? []).reduce((s, r) => s + r.score, 0);
  await db.from('misi_matches').update({ total, finished: true, finished_at: new Date().toISOString() }).eq('id', body.matchId);
  // Rank = 1 + players whose all-time total beats this player's.
  const { data: board } = await db.from('misi_leaderboard').select('name, total');
  const { data: me } = await db.from('misi_players').select('name, username').eq('id', pid).single();
  const mine = board?.find((r) => r.name === (me?.username ?? me?.name))?.total ?? total;
  const rank = 1 + (board ?? []).filter((r) => r.total > mine).length;
  return json({ total, rank });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const body = await req.json();
    if (body.action === 'start') return await start(req, body);
    if (body.action === 'card') return await card(req, body);
    if (body.action === 'claim') return await claim(req, body);
    if (body.action === 'whoami') return await whoami(req, body);
    if (body.action === 'finish') return await finish(req, body);
    return await ask(req, body);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
