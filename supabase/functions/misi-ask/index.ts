// misi-ask: the only place game results are decided. Never trusts the client for hit/score.
// Actions: start (create match), ask (mascot answer + truth check + score), finish (total + rank).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { TARGETS } from '../_shared/targets.ts';
import { SCORING, scoreClue } from '../_shared/scoring.ts';
import { MASCOT_LEVELS, pickTargetsFor, rankFor, type MascotLevel } from '../_shared/ranks.ts';
import type { AskResult, Target, Tier } from '../_shared/types.ts';

// Haiku for speed (Dilan: the mascot must answer almost instantly). MISI_MODEL secret overrides.
const MODEL = Deno.env.get('MISI_MODEL') ?? 'claude-haiku-5-5';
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

// Read a JWT's role claim locally (no network). The project anon key has role 'anon'.
function jwtRole(token: string): string | null {
  try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role ?? null; } catch { return null; }
}

// Player id: the signed-in user if there is one, else the client's random id (anon sign-in may be off).
async function playerId(req: Request, fallback?: string): Promise<string | null> {
  const token = req.headers.get('Authorization')?.replace('Bearer ', '');
  if (token && jwtRole(token) === 'authenticated') {
    const { data } = await db.auth.getUser(token);
    if (data.user) return data.user.id;
  }
  // Fallback (no user JWT): a client-made id. Never accept the id of a real auth user that way,
  // since uids are visible in public card URLs; those players must send their own JWT.
  if (!fallback || !UUID.test(fallback)) return null;
  const { data } = await db.auth.admin.getUserById(fallback);
  return data?.user ? null : fallback;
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


// Sonnet/Opus 5.5 think by default (eats max_tokens): 'between_tools' turns that off. Haiku needs 'disabled'.
const thinkingFor = (model: string) => (/sonnet|opus/.test(model) ? { thinking: { type: 'between_tools' } } : { thinking: { type: 'disabled' } });
const BACKUP_MODEL = 'claude-sonnet-5-5';
const AI_BUDGET_MS = 7000; // stay well inside the client's 12 s timeout

// Record an AI failure in misi_errors (never throws).
async function logError(kind: string, e: unknown, model: string, recovered: boolean) {
  const err = e as { status?: number; message?: string };
  console.error('ai error', kind, model, err.status ?? '', String(err.message ?? e).slice(0, 300));
  await db.from('misi_errors').insert({ kind, status: err.status ?? null, model, message: String(err.message ?? e).slice(0, 500), recovered })
    .then(() => {}, () => {});
}

// Transient failures (429 / 5xx / 529 overloaded / network / empty reply): retry the main model once after 250 ms,
// then try the backup model once if there is still time. Every failure is logged.
async function claude(system: string, user: string, maxTokens: number, kind = 'ai'): Promise<string> {
  const t0 = Date.now();
  const tries: [string, number][] = [[MODEL, 0], [MODEL, 250], [BACKUP_MODEL, 0]];
  let last: unknown;
  for (let i = 0; i < tries.length; i++) {
    const [model, wait] = tries[i];
    if (i > 0 && Date.now() - t0 + wait > AI_BUDGET_MS) break;
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      const out = await claudeOnce(system, user, maxTokens, model);
      return out;
    } catch (e) {
      last = e;
      // Logged as recovered=true; a 'final' row follows if every try fails.
      if (i < tries.length - 1) logError(kind, e, model, true).catch(() => {});
      // Non-transient error (e.g. 400/404): retrying the same model won't help; jump to the backup model.
      if ((e as { permanent?: boolean }).permanent && tries[i + 1]?.[0] === model) i++;
    }
  }
  await logError(kind, last, 'final', false);
  throw last;
}

async function claudeOnce(system: string, user: string, maxTokens: number, model: string): Promise<string> {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: anthropicHeaders(),
    // Sonnet 5.5 thinks by default and the thinking eats a small max_tokens; 'between_tools' = answer directly.
    body: JSON.stringify({ model, max_tokens: maxTokens, ...thinkingFor(model), system, messages: [{ role: 'user', content: user }] }),
  });
  if (!r.ok) {
    const body = await r.text();
    console.error('anthropic error', r.status, body.slice(0, 500));
    const err = Object.assign(new Error(`anthropic ${r.status}: ${body.slice(0, 200)}`), { status: r.status });
    // 4xx other than 429 won't fix itself on retry.
    if (r.status >= 400 && r.status < 500 && r.status !== 429) Object.assign(err, { permanent: true });
    throw err;
  }
  const d = await r.json();
  const text = (d.content ?? []).filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('').trim();
  if (!text) {
    console.error('empty claude reply', JSON.stringify(d).slice(0, 500));
    throw new Error('empty claude reply');
  }
  return text;
}

// The mascot never sees the target: it lists the answers the clue fits; the SERVER decides what it says.
const CANDIDATES_SYSTEM = `Word game. List answers (one word or one proper name each) that satisfy EVERY detail of the clue. Drop any answer that fails even one detail.
Only real, current, everyday answers a normal person would say; no extinct, rare, technical or niche alternatives unless the clue asks for them.
For each, p = how likely (0-100) a typical person giving this clue means it; p values sum to about 100. Most likely first, max 5.
JSON only: {"candidates":[{"a":"...","p":0}]}`;

// Dodge thresholds: an alternative must be roughly as likely as the target to be a fair dodge.
const DODGE_MIN_P: Record<MascotLevel, number> = { friendly: 101, fair: 101, tough: 20, ruthless: 5 };

type Cand = { a: string; p: number };

function parseJson<T>(raw: string): T | null {
  const m = raw.match(/\{[\s\S]*\}/);
  try { return m ? JSON.parse(m[0]) as T : null; } catch { return null; }
}

type Turn = { clue: string; answer: string };

// The user message: the new clue alone, or (attempt 2+) the earlier missed clues + answers so context builds up.
function cluePrompt(clue: string, history: Turn[]): string {
  if (!history.length) return `Clue: ${clue}`;
  const lines = history.map((h, i) => `${i + 1}. "${h.clue}" -> you said "${h.answer}"`).join('\n');
  return `Earlier clues for this SAME word, all missed:\n${lines}\nNew clue: ${clue}\nThe new clue adds to the earlier ones. Answer what ALL the clues together point to. Never repeat an answer you already gave.`;
}

async function candidatesFor(clue: string, level: MascotLevel, history: Turn[] = [], retry = true): Promise<Cand[]> {
  // The rank's mascot level shapes which answers come first (friendly = everyday word first).
  const raw = await claude(`${CANDIDATES_SYSTEM}\nOrdering rule: ${MASCOT_LEVELS[level]}`, cluePrompt(clue, history), 110, 'candidates');
  const list = parseJson<{ candidates?: unknown }>(raw)?.candidates;
  // Valid JSON with no candidates = clue too vague to answer: a normal miss, not an outage.
  if (Array.isArray(list) && list.length === 0) return [];
  const out: Cand[] = (Array.isArray(list) ? list : []).map((c) =>
    typeof c === 'string' ? { a: c, p: 0 } : { a: String((c as Cand)?.a ?? ''), p: Number((c as Cand)?.p) || 0 })
    .map((c) => ({ ...c, a: c.a.replace(/[."!?]/g, '').trim().slice(0, 60) }))
    .filter((c) => c.a !== '');
  if (!out.length) {
    if (retry) return candidatesFor(clue, level, history, false); // Haiku occasionally replies in prose
    throw new Error(`no candidates: ${raw.slice(0, 200)}`);
  }
  // Never repeat an answer already given for this target (server-side guarantee, not just the prompt).
  const said = new Set(history.map((h) => squash(h.answer)));
  const fresh = out.filter((c) => !said.has(squash(c.a)));
  return (fresh.length ? fresh : out).slice(0, 5);
}

const squash = (s: string) => norm(s).replace(/ /g, '');
// Hit if the answer IS the target, or contains it as a whole word ("Rainbow's end" for Rainbow, "Bengal tiger" for Tiger).
const isTargetFast = (t: Target, a: string) => [t.word, ...t.accept].some((v) =>
  squash(v) === squash(a) || (norm(v).length >= 3 && ` ${norm(a)} `.includes(` ${norm(v)} `)));

const SAME_SYSTEM = `Do any CANDIDATES name exactly the same thing as TARGET (spelling variant, transliteration, nickname)? Related/broader/narrower = no.
JSON only: {"same":[0-based indexes]}`;

// Which candidates are the target, by meaning (e.g. "Ulan Bator" = Ulaanbaatar). Accept list is the fast path.
// Cheap gate for the meaning check: only ask the model when the answer could be a variant of the target
// (shared start, containment, or similar letter pairs), e.g. "Ulan Bator"/Ulaanbaatar, "Boadicea"/Boudica.
function couldBeVariant(target: Target, answer: string): boolean {
  const a = squash(answer);
  return [target.word, ...target.accept].map(squash).some((t) => {
    if (!a || !t) return false;
    if (a.includes(t) || t.includes(a) || a.slice(0, 3) === t.slice(0, 3)) return true;
    const pairs = (x: string) => new Set(Array.from({ length: x.length - 1 }, (_, i) => x.slice(i, i + 2)));
    const pa = pairs(a), pt = pairs(t);
    const shared = [...pa].filter((x) => pt.has(x)).length;
    return (2 * shared) / (pa.size + pt.size || 1) >= 0.4;
  });
}

async function targetIndexes(target: Target, cands: string[], firstDecides = false): Promise<Set<number>> {
  const fast = new Set(cands.map((c, i) => (isTargetFast(target, c) ? i : -1)).filter((i) => i >= 0));
  // Speed: the meaning check (a 2nd, sequential call) only runs when the answer it would say could be a hit:
  // a lone candidate, or the first one when the level says the most likely answer (friendly / fair).
  if (fast.size || (cands.length !== 1 && !firstDecides)) return fast;
  if (firstDecides && cands.length > 1) {
    const first = await targetIndexes(target, [cands[0]]);
    return first.has(0) ? new Set([0]) : fast;
  }
  if (!couldBeVariant(target, cands[0])) return fast; // clearly a different thing: skip the ~0.7 s call
  try {
    const raw = await claude(SAME_SYSTEM, `TARGET: ${target.word}\nCANDIDATES: ${JSON.stringify(cands)}`, 20, 'same');
    const same = parseJson<{ same?: unknown }>(raw)?.same;
    return new Set((Array.isArray(same) ? same : []).filter((i): i is number => Number.isInteger(i) && i >= 0 && i < cands.length));
  } catch (e) {
    console.error('same-thing check failed', e);
    return fast;
  }
}

// Fight back, decided on the server: several answers fit and the target is one of them ->
// say the most likely OTHER one. Exactly one fits -> say it (a hit if it's the target).
function decide(cands: Cand[], targetIdx: Set<number>, level: MascotLevel): { answer: string; hit: boolean } {
  if (cands.length === 0) return { answer: 'Huh?', hit: false };
  const tIdx = cands.findIndex((_, i) => targetIdx.has(i));
  // Target not among the answers: say the most likely one (a miss).
  if (tIdx < 0) return { answer: cands[0].a, hit: false };
  // Fair dodge only: an alternative that is roughly as likely as the target (threshold by level).
  // friendly / fair never dodge away from a fitting target; tough needs p >= 20; ruthless p >= 5 (least obvious one).
  // Also dodge when the target isn't dominant (p < 50, e.g. "A river") and an alternative has a real share (p >= 8).
  const targetP = cands[tIdx].p;
  const alts = cands.map((c, i) => ({ ...c, i })).filter((c) => !targetIdx.has(c.i) &&
    (c.p >= DODGE_MIN_P[level] || (level !== 'friendly' && level !== 'fair' && targetP < 50 && c.p >= Math.min(8, DODGE_MIN_P[level]))));
  if (!alts.length || level === 'friendly' || level === 'fair') {
    // friendly/fair: say the top answer; that's a hit only if the target is the top answer.
    if ((level === 'friendly' || level === 'fair') && tIdx !== 0) return { answer: cands[0].a, hit: false };
    return { answer: cands[tIdx].a, hit: true };
  }
  const pick = level === 'ruthless' ? alts[alts.length - 1] : alts[0];
  return { answer: pick.a, hit: false };
}

const TRUTH_SYSTEM = `Fact-check a word-game clue about a target. false ONLY if clearly factually wrong; true if true, partly true, vague, or unsure.
JSON only: {"truthful":true} or {"truthful":false,"reason":"short"}`;

async function truthCheck(target: Target, clue: string): Promise<{ truthful: boolean; reason?: string }> {
  const raw = await claude(TRUTH_SYSTEM, `Target: ${target.word}\nClue: ${clue}`, 50, 'truth');
  const r = parseJson<{ truthful?: unknown; reason?: unknown }>(raw);
  if (!r || r.truthful !== false) return { truthful: true };
  return { truthful: false, reason: typeof r.reason === 'string' ? r.reason.slice(0, 160) : 'That clue is not true.' };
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

async function start(req: Request, body: { playerName?: string; playerId?: string; targetIds?: string[] }) {
  const pid = await playerId(req, body.playerId);
  if (!pid) return json({ error: 'no player' }, 400);
  const name = (body.playerName ?? 'Player').trim().slice(0, 32) || 'Player';
  // 1v1: the guest plays the host's targets (ids must be real targets).
  const given = (body.targetIds ?? []).map((id) => TARGETS.find((t) => t.id === id)).filter(Boolean) as Target[];
  // Speed: player upsert and match history load in parallel.
  const [up, hist] = await Promise.all([
    db.from('misi_players').upsert({ id: pid, name }, { onConflict: 'id', ignoreDuplicates: true }),
    given.length === 3 ? Promise.resolve({ data: [] as { total: number; finished: boolean; target_ids: string[] }[] })
      : db.from('misi_matches').select('total, finished, target_ids').eq('player_id', pid).order('created_at', { ascending: false }).limit(200),
  ]);
  if (up.error) throw up.error;
  let targets = given;
  let mascotLevel: MascotLevel = 'tough'; // 1v1 (given targets) keeps today's behaviour
  if (given.length !== 3) {
    // Rank (career points = sum of finished match totals) decides the tier mix; avoid recently played targets.
    const past = hist.data ?? [];
    const career = past.filter((m) => m.finished).reduce((sum, m) => sum + (m.total ?? 0), 0);
    const recent = past.slice(0, 5).flatMap((m) => m.target_ids ?? []);
    targets = pickTargetsFor(career, recent);
    mascotLevel = rankFor(career).mascot;
  }
  // Speed: match insert and the ghost-line stats in parallel.
  const [ins, withStats] = await Promise.all([
    db.from('misi_matches').insert({ player_id: pid, target_ids: targets.map((t) => t.id), mascot_level: mascotLevel }).select('id').single(),
    // Ghost line from second 0: each target carries how others (and you) have done on it.
    Promise.all(targets.map(async (t) => {
      const { data: st } = await db.rpc('misi_clue_stats', { p_target_id: t.id, p_player: pid, p_score: 0 });
      if (!st) return t;
      const { targetAvg, targetBest, targetPlays, yourBestOnTarget } = st as Record<string, number>;
      return { ...t, targetAvg, targetBest, targetPlays, yourBestOnTarget };
    })),
  ]);
  if (ins.error) throw ins.error;
  return json({ matchId: ins.data.id, targets: withStats, playerId: pid });
}

async function ask(req: Request, body: { targetId: string; clue: string; matchId: string; playerId?: string }) {
  const t0 = Date.now();
  const clue = (body.clue ?? '').trim().slice(0, 200);
  const target = TARGETS.find((t) => t.id === body.targetId);
  if (!clue || !target || !UUID.test(body.matchId ?? '')) return json({ error: 'bad input' }, 400);

  const clueNorm = norm(clue);
  // Player + match checks (shared by the cheat path and the normal path).
  const validate = async () => {
    const pid = await playerId(req, body.playerId);
    if (!pid) return { error: json({ error: 'bad input' }, 400) };
    const [{ data: match }, prior] = await Promise.all([
      db.from('misi_matches').select('player_id, target_ids, finished').eq('id', body.matchId).single(),
      db.from('misi_attempts').select('hit, cheat, timed_out, clue, answer, created_at').eq('match_id', body.matchId).eq('target_id', target.id).order('created_at', { ascending: true }),
    ]);
    if (!match || match.player_id !== pid) return { error: json({ error: 'not your match' }, 403) };
    if (match.finished) return { error: json({ error: 'match finished' }, 409) };
    if (!match.target_ids.includes(target.id)) return { error: json({ error: 'target not in match' }, 400) };
    if (prior.data?.some((a) => a.hit)) return { error: json({ error: 'already solved' }, 409) };
    // Attempt number is counted on the server (cheats/timeouts don't count); client's `attempt` is ignored.
    const real = (prior.data ?? []).filter((a) => !a.cheat && !a.timed_out);
    // Earlier missed clues on this same target: the mascot builds context from them.
    const history = real.map((a) => ({ clue: a.clue as string, answer: a.answer as string }));
    return { pid, attemptNo: real.length + 1, history };
  };

  // Core rule: make it say it WITHOUT saying it. Only the target word itself (ignoring spaces/punctuation) is cheating;
  // synonyms from the accept list are fine ("water bear" for Tardigrade).
  const w = norm(target.word);
  const cheat = w.length >= 4 ? squash(clue).includes(w.replace(/ /g, '')) : ` ${clueNorm} `.includes(` ${w} `);
  if (cheat) {
    const v = await validate();
    if ('error' in v) return v.error!;
    // Logged for analysis; score 0, doesn't use up an attempt.
    await db.from('misi_attempts').insert({
      match_id: body.matchId, player_id: v.pid, target_id: target.id, clue, clue_norm: clueNorm,
      answer: 'Cheater', hit: false, truthful: false, rarity: 0, score: 0, attempt_no: v.attemptNo,
      cheat: true, ms: Date.now() - t0,
    }).then(({ error }) => { if (error) console.error('cheat log failed', error); });
    const r: AskResult = { answer: 'Cheater', hit: false, truthful: false, rarity: 0, score: 0, mascotState: 'smug' };
    return json({ ...r, cheat: true, reason: `Your clue says "${target.word}". Make it say it without saying it!` });
  }

  // Speed: AI calls, embedding + rarity and the DB checks all start NOW, in parallel.
  const ms: Record<string, number> = {};
  const timed = <T>(k: string, p: Promise<T>) => p.finally(() => { ms[k] = Date.now() - t0; });
  const levelP = db.from('misi_matches').select('mascot_level').eq('id', body.matchId).maybeSingle()
    .then(({ data }) => ((data?.mascot_level ?? 'tough') as MascotLevel)).catch(() => 'tough' as MascotLevel);
  // Candidates need the earlier clues (from validate) and the mascot level; truth + rarity start right away.
  const checkP = timed('db_checks', validate());
  const candsP = timed('model', Promise.all([levelP, checkP]).then(([level, v]) =>
    candidatesFor(clue, level, 'history' in v ? v.history : [])));
  // A failed truth check must not sink the answer: treat it as truthful.
  const truthP = timed('truth', truthCheck(target, clue).catch(() => ({ truthful: true, reason: undefined as string | undefined })));
  const rarityP = timed('embed_rarity', embed(clue)
    .then(async (embedding) => ({ embedding, ...(await rarityOf(target.id, embedding)) }))
    .catch((e) => { console.error('vector rarity failed', e); return { embedding: null as number[] | null, rarity: SCORING.rarity.unique, similar: [] as string[] }; }));
  candsP.catch(() => {}); truthP.catch(() => {});
  const check = await checkP;
  if ('error' in check) return check.error!;
  const { pid, attemptNo } = check as { pid: string; attemptNo: number };

  let answer: string, hit: boolean, truthful: boolean, reason: string | undefined, rarity: number, similar: string[], embedding: number[] | null;
  try {
    const [cands, truth, rr] = await Promise.all([candsP, truthP, rarityP]);
    const t1 = Date.now();
    const level = await levelP;
    ({ answer, hit } = decide(cands, await targetIndexes(target, cands.map((c) => c.a), level === 'friendly' || level === 'fair'), level));
    ms.same = Date.now() - t1;
    ({ truthful, reason } = truth);
    ({ rarity, similar, embedding } = rr);
  } catch (e) {
    // AI down: answer with a wrong word, score nothing, and don't use up the attempt.
    console.error('misi-ask AI fallback:', e);
    await logError('ask', e, 'degraded', false);
    // No fake answer: '...' + degraded so the UI shows "try again" (attempt not counted).
    const r: AskResult = { answer: '...', hit: false, truthful: true, rarity: 0, score: 0, mascotState: 'thinking' };
    // degraded = the AI failed; UI should say so and let the player retry.
    return json({ ...r, degraded: true, reason: 'Mascot overloaded, try again', cause: String((e as Error).message ?? e).slice(0, 80) });
  }
  const wordCount = clueNorm.split(' ').filter(Boolean).length || 1;
  const score = hit ? scoreClue({ rarity, attempt: attemptNo, wordCount, truthful, tier: target.tier }) : 0;

  // Awaited (~50 ms): finish sums these rows, so the score must be stored before the reply.
  const write = db.from('misi_attempts').insert({
    match_id: body.matchId, player_id: pid, target_id: target.id, clue, clue_norm: clueNorm,
    answer, hit, truthful, rarity, score, attempt_no: attemptNo,
    embedding: embedding ? JSON.stringify(embedding) : null,
    ms: Date.now() - t0,
  }).then(({ error }) => { if (error) console.error('attempt insert failed', error); });
  // Stats vs everyone (and you) on this target, computed before this attempt is stored; runs alongside the write.
  const statsP = db.rpc('misi_clue_stats', { p_target_id: target.id, p_player: pid, p_score: score })
    .then(({ data, error }) => { if (error) throw error; return data as Record<string, number>; })
    .catch((e) => { console.error('clue stats failed', e); return null; });
  const [, st] = await Promise.all([write, statsP]);
  const stats = st && {
    ...st,
    personalBest: score > 0 && score > (st.yourBestOnTarget ?? 0),
    // Best achievable on this target at this attempt: unique clue, 1 word, truthful.
    maxPossible: scoreClue({ rarity: SCORING.rarity.unique, attempt: attemptNo, wordCount: 1, truthful: true, tier: target.tier }),
  };

  ms.total = Date.now() - t0;
  console.log(JSON.stringify({ timing: ms, model: MODEL }));
  const result: AskResult = { answer, hit, truthful, rarity, score, mascotState: hit ? 'exploding' : 'dodging', similar };
  return json({ ...(truthful ? result : { ...result, reason }), ...(stats ? { stats } : {}), timing: ms });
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

// Attach an email to the signed-in player's own row. Requires the user's JWT (no client-made ids).
async function setEmailAction(req: Request, body: { email?: string }) {
  const token = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
  if (jwtRole(token) !== 'authenticated') return json({ error: 'sign in first' }, 401);
  const { data: u } = await db.auth.getUser(token);
  if (!u.user) return json({ error: 'sign in first' }, 401);
  const email = (body.email ?? '').trim().toLowerCase();
  if (email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'invalid email' }, 400);
  await db.from('misi_players').upsert({ id: u.user.id, name: 'Player' }, { onConflict: 'id', ignoreDuplicates: true });
  const { error } = await db.from('misi_players').update({ email }).eq('id', u.user.id);
  if (error) return error.code === '23505' ? json({ error: 'email taken' }, 409) : (() => { throw error; })();
  return json({ ok: true });
}

// A round ran out of time: log it (score 0, no attempt number used).
async function timeoutAction(req: Request, body: { matchId: string; targetId: string; playerId?: string }) {
  const pid = await playerId(req, body.playerId);
  const target = TARGETS.find((t) => t.id === body.targetId);
  if (!pid || !target || !UUID.test(body.matchId ?? '')) return json({ error: 'bad input' }, 400);
  const { data: match } = await db.from('misi_matches').select('player_id, target_ids').eq('id', body.matchId).single();
  if (!match || match.player_id !== pid || !match.target_ids.includes(target.id)) return json({ error: 'not your match' }, 403);
  const { count } = await db.from('misi_attempts').select('id', { count: 'exact', head: true })
    .eq('match_id', body.matchId).eq('target_id', target.id).eq('cheat', false).eq('timed_out', false);
  const { error } = await db.from('misi_attempts').insert({
    match_id: body.matchId, player_id: pid, target_id: target.id, clue: '', clue_norm: '',
    answer: '', hit: false, truthful: true, rarity: 0, score: 0, attempt_no: (count ?? 0) + 1, timed_out: true,
  });
  if (error) throw error;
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
  // Trophy rating (E's misi_rate_match: idempotent, one rating event per match).
  const { data: r, error: rErr } = await db.rpc('misi_rate_match', { p_match: body.matchId });
  if (rErr) console.error('rate match failed', rErr);
  const rt = Array.isArray(r) ? r[0] : r;
  // Rank by rating = 1 + leaderboard rows with a higher rating.
  const myRating = rt?.rating_after ?? (await db.from('misi_players').select('rating').eq('id', pid).single()).data?.rating ?? 0;
  const { count } = await db.from('misi_leaderboard').select('name', { count: 'exact', head: true }).gt('rating', myRating);
  const rank = 1 + (count ?? 0);
  // Match report vs all real finished matches and vs your own history.
  const { data: rep, error: repErr } = await db.rpc('misi_match_report', { p_match: body.matchId });
  if (repErr) console.error('match report failed', repErr);
  const report = rep && {
    ...rep,
    perTarget: (rep.perTarget ?? []).map((t: { targetId: string }) => ({ word: TARGETS.find((x) => x.id === t.targetId)?.word ?? t.targetId, ...t })),
  };
  return json({ total, rank, ratingBefore: rt?.rating_before, ratingAfter: rt?.rating_after, ratingTier: rt?.rating_tier, ...(report ? { report } : {}) });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const body = await req.json();
    // Warm-up: no DB, no AI. Frontend fires it on page load so the first real call skips the cold start.
    if (body.action === 'ping') return json({ ok: true });
    if (body.action === 'start') return await start(req, body);
    if (body.action === 'card') return await card(req, body);
    if (body.action === 'claim') return await claim(req, body);
    if (body.action === 'email') return await setEmailAction(req, body);
    if (body.action === 'timeout') return await timeoutAction(req, body);
    if (body.action === 'whoami') return await whoami(req, body);
    if (body.action === 'finish') return await finish(req, body);
    return await ask(req, body);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
