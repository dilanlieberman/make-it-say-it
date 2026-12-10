import { SHOW_LIVE } from './Home';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { MascotState, Target } from '../types';
import { api, type AskExtra, type ClueStats, type RatingExtra } from './deps';
import { RarityBadge, rarityInfo } from './Rarity';
import { ResultCard } from './ResultCard';
import { setMyName, useMe } from './session';
import { loadStats, recordMatch, recordRank, recordRating } from './stats';
import { SITE_URL } from './site';
import { recordTelemetry } from './telemetry';
import { bandFor, describe } from '../data/feedback';
import { SCORING } from '../data/scoring';
import { MascotView } from './MascotView';
import { Leaderboard } from './Leaderboard';

const ROUND_SECONDS = SCORING.roundSeconds; // single source of truth (src/data/scoring.ts)
const ROUNDS = 3;
const NAME_KEY = 'missName';

type Phase = 'loading' | 'playing' | 'between' | 'done';
type Attempt = { clue: string; answer: string; hit: boolean; score: number; rarity: number; similar?: string[] };
// startMatch attaches per-target stats to each target (backend); use them for the ghost from second 0
const ghostOf = (t?: Target): ClueStats | null => {
  const g = t as (Target & ClueStats) | undefined;
  return g && (g.targetAvg != null || g.targetBest != null) ? { targetAvg: g.targetAvg, targetBest: g.targetBest, targetPlays: g.targetPlays, yourBestOnTarget: g.yourBestOnTarget } : null;
};
export type BestClue = { clue: string; target: string; rarity: number } | null;

export function Game({ onHome, onLive }: { onHome: () => void; onLive: () => void }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [matchId, setMatchId] = useState('');
  const [targets, setTargets] = useState<Target[]>([]);
  const [round, setRound] = useState(0);
  const [timeLeft, setTimeLeft] = useState(ROUND_SECONDS);
  const [clue, setClue] = useState('');
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [busy, setBusy] = useState(false);
  const [clockOn, setClockOn] = useState(false); // round 1 clock waits for the first keystroke
  const [mascot, setMascot] = useState<MascotState>('idle');
  const [line, setLine] = useState<string | undefined>();
  const [total, setTotal] = useState(0);
  const [pop, setPop] = useState<number | null>(null);
  const [roundResults, setRoundResults] = useState<number[]>([]);
  const [best, setBest] = useState<BestClue>(null);
  const [uniques, setUniques] = useState(0);
  // Teaching moments: hit/timeout banner, miss reason, round splash
  const [banner, setBanner] = useState<{ kind: 'hit' | 'timeout'; title: string; chips: string[]; meter?: { you: number; max: number; avg?: number; best?: number } } | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [splash, setSplash] = useState<string | null>(null);
  // Motivation: ghost of the room's average/record for this word, and the real score per round
  const [ghost, setGhost] = useState<ClueStats | null>(null);
  const [roundScores, setRoundScores] = useState<{ word: string; score: number }[]>([]);
  const [nudge, setNudge] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const roundOver = useRef(false);
  const roundRef = useRef(0);
  const realScore = useRef(0);
  const extraHold = useRef(0); // longer pause when there are more reward chips to read // this round's actual points (endRound gets 1 for a 0-pt landed clue)
  const [loadError, setLoadError] = useState(false);

  const starting = useRef(false); // re-entry guard: one startMatch per match (StrictMode, double taps, remounts)
  const started = useRef(false);
  const start = useCallback(async () => {
    if (starting.current) return;
    starting.current = true;
    setPhase('loading');
    setLoadError(false);
    let m;
    try {
      m = await api.startMatch(localStorage.getItem(NAME_KEY) || 'Player');
    } catch {
      setLoadError(true); // shown as a retry button
      starting.current = false;
      return;
    }
    starting.current = false;
    setMatchId(m.matchId);
    // Easiest first: order the server's picks bronze → diamond
    const order = { bronze: 0, silver: 1, gold: 2, diamond: 3 } as const;
    const ordered = [...m.targets].sort((a, b) => order[a.tier] - order[b.tier]).slice(0, ROUNDS);
    setTargets(ordered);
    setRound(0);
    setClockOn(false);
    roundRef.current = 0;
    setTotal(0);
    setRoundResults([]);
    setRoundScores([]);
    setBest(null);
    setUniques(0);
    beginRound();
    setGhost(ghostOf(ordered[0]));
    setPhase('playing');
  }, []);

  function beginRound() {
    roundOver.current = false;
    setTimeLeft(ROUND_SECONDS);
    setAttempts([]);
    setClue('');
    setMascot('idle');
    setLine(undefined);
    setBanner(null);
    setHint(null);
    setNudge(null);
    setGhost(null);
    setTimeout(() => inputRef.current?.focus(), 50);
  }

  // Exactly one match per mount; refs survive StrictMode's simulated remount, so this can't double-start
  useEffect(() => { if (!started.current) { started.current = true; start(); } }, [start]);

  // Countdown; on zero the round is lost
  useEffect(() => {
    if (phase !== 'playing' || !clockOn || busy) return; // paused while the mascot thinks
    if (timeLeft <= 0) {
      api.logTimeout?.(matchId, targets[roundRef.current]?.id ?? '')?.catch(() => {}); // fire-and-forget: record the lost round
      endRound(0);
      return;
    }
    const t = setTimeout(() => setTimeLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [phase, timeLeft, clockOn, busy]);

  function endRound(points: number) {
    if (roundOver.current) return;
    roundOver.current = true;
    setRoundResults((r) => [...r, points]);
    const scored = { word: targets[roundRef.current]?.word ?? '', score: realScore.current }; // read before reset
    realScore.current = 0;
    setRoundScores((r) => [...r, scored]);
    if (points === 0) {
      setMascot('smug');
      setLine("Time's up. Too easy.");
      setBanner({ kind: 'timeout', title: 'Time!', chips: [`The word was ${targets[roundRef.current]?.word ?? ''}`] });
    }
    setPhase('between');
    setTimeout(() => {
      const next = roundRef.current + 1;
      if (next >= ROUNDS) { setPhase('done'); return; }
      roundRef.current = next;
      setRound(next);
      setClockOn(true); // later rounds start instantly
      beginRound();
      setGhost(ghostOf(targets[next]));
      setPhase('playing');
      // Round splash: "Round 2 · Silver"
      setSplash(`Round ${next + 1} · ${targets[next]?.tier ?? ''}`);
      setTimeout(() => setSplash(null), 1000);
    }, points > 0 ? 2400 + extraHold.current : 2000);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const c = clue.trim();
    if (!c || busy || phase !== 'playing') return;
    setBusy(true);
    setMascot('thinking');
    // Instant reaction on Enter (Dilan: "hit enter and then you get a reaction"):
    // clear the box, echo the clue in the mascot's bubble and buzz while the answer is in flight
    setLine(`“${c}”… 🤔`);
    setClue('');
    navigator.vibrate?.(15);
    try {
      const t0 = performance.now();
      const res = await api.ask({ targetId: targets[round].id, clue: c, attempt: attempts.length + 1, matchId });
      // Live proof for the Supabase panel: Edge Function round trip + vector rarity
      recordTelemetry({ askMs: Math.round(performance.now() - t0), rarity: res.rarity, similar: (res as AskExtra).similar?.length });
      if (roundOver.current) return; // timer ran out mid-request
      if ((res as AskExtra).degraded) {
        // Model overloaded: not the player's fault, so the attempt doesn't count
        setMascot('idle');
        setLine(undefined);
        setClue(c); // give the clue back so they can resend it in one tap
        setHint('⚡ Mascot overloaded, try again. That one didn’t count.');
        return;
      }
      const stats = (res as AskExtra).stats;
      if (stats) setGhost((g) => ({ ...g, ...stats }));
      setAttempts((a) => [...a, { clue: c, answer: res.answer, hit: res.hit, score: res.score, rarity: res.rarity, similar: (res as AskExtra).similar }]);
      // Best clue for the share card: landed clues beat misses, then rarer wins
      if (res.hit && res.rarity >= 100) setUniques((k) => k + 1);
      if (res.hit) setBest((b) => (!b || res.rarity > b.rarity ? { clue: c, target: targets[round].word, rarity: res.rarity } : b));
      setMascot('talking');
      setLine(res.answer);
      setClue('');
      if (res.hit && !res.truthful) {
        // Landed the word, but the clue was false: no explosion, explain the 0
        setTimeout(() => setMascot('smug'), 500);
        setBanner({ kind: 'timeout', title: 'Landed, but…', chips: [(res as AskExtra).reason || 'That fact isn’t true: 0 pts'] });
        endRound(1);
      } else if (res.hit) {
        setTimeout(() => setMascot('exploding'), 500);
        setTotal((t) => t + res.score);
        setPop(res.score);
        setTimeout(() => setPop(null), 1400);
        // Break the score down so players learn what earns points
        const n = attempts.length + 1;
        const words = c.split(/\s+/).length;
        const r = rarityInfo(res.rarity);
        const word = targets[round].word;
        // Chips from the data session's copy (src/data/feedback.ts), most important first; multiplier kept to teach scoring
        // Fewer than 3 players on this word: a percentile would mislead ("better than 100%"), so celebrate being early instead
        const fewPlays = stats?.targetPlays != null && stats.targetPlays < 3;
        const fb = describe({ kind: 'clue', hit: true, truthful: true, attempt: n, wordCount: words,
          rarity: res.rarity >= 100 ? 'unique' : res.rarity >= 60 ? 'uncommon' : 'common',
          percentile: fewPlays ? undefined : stats?.percentile, personalBest: stats?.personalBest });
        const chips = [n === 1 ? '×3 first try' : n === 2 ? '×2 second try' : '×1',
          ...(fewPlays ? [stats!.targetPlays! <= 1 ? `👑 First to score on ${word}!` : `Only ${stats!.targetPlays} have played ${word}`] : []),
          ...fb.filter((c) => !(n === 1 && /first try|×3/i.test(c.text))).slice(0, fewPlays ? 2 : 3).map((c) => `${c.emoji ? c.emoji + ' ' : ''}${c.text}`)];
        if (!fewPlays && stats?.targetBest && res.score > stats.targetBest) chips.push('👑 New record on this word!');
        void r;
        extraHold.current = Math.max(0, chips.length - 3) * 300 + (stats?.maxPossible ? 600 : 0);
        chips.forEach((_, i) => setTimeout(() => navigator.vibrate?.(18), 150 + i * 300)); // tick per chip
        setBanner({ kind: 'hit', title: `Nailed it +${res.score}`, chips, meter: stats?.maxPossible ? { you: res.score, max: stats.maxPossible, avg: stats.targetAvg || undefined, best: stats.targetBest || undefined } : undefined });
        realScore.current = res.score;
        endRound(res.score || 1);
      } else {
        setTimeout(() => { if (!roundOver.current) setMascot(res.mascotState === 'exploding' ? 'dodging' : res.mascotState); }, 700);
        if (!res.truthful && !(res as AskExtra).cheat) setTimeout(() => setLine(`${res.answer} (that clue isn't true!)`), 700);
        const extra = res as AskExtra;
        setHint(extra.cheat
          ? '🚫 You can’t use the word itself! Describe it instead.'
          : extra.reason
            ? `✗ ${extra.reason}`
            : !res.truthful
          ? '✗ That clue isn’t true, so it scores 0. Keep it factual.'
          : res.mascotState === 'dodging'
            ? '😏 Too vague: it picked another answer. Be more specific.'
            : '✗ Not it. Try a sharper clue.');
        if (res.truthful && !extra.cheat) {
          const [chip] = describe({ kind: 'clue', hit: false, truthful: true, attempt: attempts.length + 1, percentile: stats?.percentile });
          const avgLine = stats?.targetAvg != null && stats.targetPlays ? ` · ${stats.targetPlays} players, avg ${Math.round(stats.targetAvg)} pts` : '';
          if (chip) setNudge(`${chip.emoji ?? ''} ${chip.text}${avgLine}`.trim());
        }
        // Keep them firing: refocus and show what the next clue is worth
        const nextN = attempts.length + 2;
        setNudge((prev) => `👉 Try a sharper clue (×${nextN === 2 ? 2 : 1} left)${prev ? ' · ' + prev : ''}`);
        setTimeout(() => inputRef.current?.focus(), 0);
      }
    } catch {
      setMascot('idle');
      setLine('Signal lost, try again');
      setClue(c); // give the clue back so they can resend it
    } finally {
      setBusy(false);
    }
  }

  if (loadError) {
    return <div className="screen center"><MascotView state="smug" size={140} /><p className="muted">Couldn't reach the mascot.</p><button className="primary" onClick={start}>Try again</button></div>;
  }
  if (phase === 'loading' || !targets.length) {
    // Round 1 screen straight away while the match loads (the clock waits for the first keystroke anyway)
    return (
      <div className="screen game">
        <header className="hud"><span className="pill">Round 1/{ROUNDS}</span><span className="pill skel">…</span><span className="pill score">0 pts</span></header>
        <div className="target-wrap"><div className="label">Make it say</div><h1 className="target skel-word">· · ·</h1><div className="muted small">picking your word</div></div>
        <div className="timer"><div className="timer-bar" style={{ width: '100%' }} /></div>
        <div className="time">{ROUND_SECONDS}s</div>
        <div className="mascot-zone"><MascotView state="thinking" size={180} /></div>
        <form className="clue-form" onSubmit={(e) => e.preventDefault()}><input placeholder="Type a clue…" disabled /><button disabled>Ask <span className="mult">×3</span></button></form>
      </div>
    );
  }

  if (phase === 'done') {
    return <MatchEnd matchId={matchId} total={total} results={roundResults} roundScores={roundScores} best={best} uniques={uniques} onAgain={start} onHome={onHome} onLive={onLive} />;
  }

  const target = targets[round];
  const nextAttempt = attempts.length + 1;
  const mult = nextAttempt === 1 ? 3 : nextAttempt === 2 ? 2 : 1;

  return (
    <div className="screen game">
      <header className="hud">
        <span className="pill">Round {round + 1}/{ROUNDS}</span>
        <span className={`pill tier tier-${target.tier}`}>{target.tier}</span>
        <span className="pill score">{total} pts</span>
      </header>

      <div className="target-wrap">
        <div className="label">Make it say</div>
        <h1 className="target" key={target.id}>{target.word}</h1>
        <div className="muted small">{target.field}</div>
      </div>

      <div className="timer"><div className="timer-bar" style={{ width: `${(timeLeft / ROUND_SECONDS) * 100}%` }} /></div>
      <div className={`time ${timeLeft <= 5 ? 'urgent' : ''}`}>{timeLeft}s</div>
      {ghost && (ghost.targetAvg || ghost.targetBest || ghost.yourBestOnTarget) ? (
        <div className="ghost">
          {!!ghost.targetAvg && <span>👻 Room avg <b>{Math.round(ghost.targetAvg)}</b></span>}
          {!!ghost.targetBest && <span>👑 Record <b>{Math.round(ghost.targetBest)}</b></span>}
          {!!ghost.yourBestOnTarget && <span>Your best <b>{Math.round(ghost.yourBestOnTarget)}</b></span>}
        </div>
      ) : ghost ? <div className="ghost"><span>👑 Nobody has scored on this word yet</span></div> : null}

      {splash && <div className="splash"><span>{splash}</span></div>}
      {banner && (
        <div className={`banner banner-${banner.kind}`}>
          <div className="banner-title">{banner.title}</div>
          <div className="banner-chips">{banner.chips.map((c, i) => <span key={c} style={{ animationDelay: `${i * 0.3}s` }}>{c}</span>)}</div>
          {banner.meter && <ScoreMeter {...banner.meter} delay={banner.chips.length * 0.3} />}
        </div>
      )}

      <div className="mascot-zone">
        <MascotView state={mascot} line={line} size={180} />
        {pop !== null && <div className="pop">+{pop}</div>}
      </div>

      {round === 0 && attempts.length === 0 && mascot === 'idle' && (
        <p className="howto">Ask one question. <b>Don't say the word.</b> Clock starts when you type.</p>
      )}

      {hint && phase === 'playing' && <div className="hint" key={attempts.length}>{hint}{nudge && <div className="nudge">{nudge}</div>}</div>}

      <ul className="attempts">
        {attempts.map((a, i) => (
          <li key={i} className={a.hit ? 'hit' : 'miss'}>
            <div><span className="clue">“{a.clue}”</span> → <b>{a.answer}</b></div>
            {i === attempts.length - 1 && a.hit && <RarityBadge rarity={a.rarity} similar={a.similar} />}
          </li>
        ))}
      </ul>

      <form className="clue-form" onSubmit={submit}>
        <input
          ref={inputRef}
          value={clue}
          onChange={(e) => { setClue(e.target.value); if (!clockOn) setClockOn(true); }}
          placeholder="Type a clue…"
          maxLength={120}
          disabled={phase !== 'playing'}
          autoComplete="off"
          enterKeyHint="send"
        />
        <button disabled={busy || !clue.trim() || phase !== 'playing'}>
          {busy ? '…' : phase !== 'playing' ? 'Next…' : <>Ask <span className="mult">×{mult}</span></>}
        </button>
      </form>
    </div>
  );
}

function MatchEnd({ matchId, total, results, roundScores, best, uniques, onAgain, onHome, onLive }: { matchId: string; total: number; results: number[]; roundScores: { word: string; score: number }[]; best: BestClue; uniques: number; onAgain: () => void; onHome: () => void; onLive: () => void }) {
  // Snapshot of the player's history BEFORE this match is recorded (useState init runs before effects)
  const [prior] = useState(() => loadStats());
  // Home-screen stats: count this match once
  useEffect(() => { recordMatch(matchId, total, uniques); }, [matchId, total, uniques]);
  const me = useMe();
  const knownName = me?.name || localStorage.getItem(NAME_KEY) || '';
  const [name, setName] = useState(knownName);
  const [result, setResult] = useState<({ total: number; rank: number } & RatingExtra) | null>(null);
  const [claimed, setClaimed] = useState(!!knownName);
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [lbKey, setLbKey] = useState(0);
  const won = results.filter((r) => r > 0).length;

  // Submit the result the moment the match ends: rating moves win or lose, no dodging by skipping the name
  useEffect(() => {
    let alive = true;
    finishOnce(matchId, knownName || undefined)
      .then((r) => {
        if (!alive) return;
        setResult({ ...r, total: r.total || total });
        recordRank(r.rank);
        if (r.ratingAfter != null) recordRating(r.ratingAfter);
        setLbKey((k) => k + 1);
      })
      .catch(() => alive && setNameError('Couldn’t save your score. Check your connection.'));
    return () => { alive = false; };
  }, [matchId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Claim only names the player; the score is already in
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const n = name.trim().slice(0, 20);
    if (!n || saving) return;
    setSaving(true);
    try {
      await api.claimName?.(n);
      localStorage.setItem(NAME_KEY, n);
      setMyName(n);
      setClaimed(true);
      setLbKey((k) => k + 1);
    } catch (err) {
      setNameError(err instanceof Error && /taken/i.test(err.message) ? 'Name taken, pick another.' : 'Couldn’t save your name. Try again.');
    } finally {
      setSaving(false);
    }
  }

  async function share() {
    const text = `I scored ${total} on Make It Say It. Can you make the mascot say it?`;
    const url = SITE_URL;
    if (navigator.share) { try { await navigator.share({ text, url }); } catch { /* cancelled */ } }
    else { await navigator.clipboard?.writeText(`${text} ${url}`); alert('Link copied!'); }
  }

  // Report: backend numbers when present, else the player's own history on this device
  const rep = result?.report;
  const hist = prior.history ?? [];
  const last5 = hist.slice(-5);
  const prevBest = rep?.yourPrevBest ?? (prior.matches ? prior.best : undefined);
  const last5Avg = rep?.yourLast5Avg ?? (last5.length ? Math.round(last5.reduce((a, b) => a + b, 0) / last5.length) : undefined);
  const newPB = rep?.newPersonalBest ?? (prevBest != null && total > prevBest);
  const rows = rep?.perTarget?.length ? rep.perTarget : roundScores.map((r) => ({ ...r, yourScore: r.score, avg: undefined as number | undefined, best: undefined as number | undefined, percentile: undefined as number | undefined }));
  const arrow = (a: number, b: number) => (a > b ? <span className="up">↑ {a - b}</span> : a < b ? <span className="down">↓ {b - a}</span> : <span>=</span>);

  useEffect(() => { if (newPB) navigator.vibrate?.([30, 60, 30]); }, [newPB]);

  return (
    <div className="screen end report">
      <div className="rp-head">
        <MascotView state={won >= 2 ? 'sad' : 'smug'} size={64} />
        <div className="rp-headline">
          {rep?.matchPercentile != null && rep.matchPercentile >= 100 && !rep.avgMatch
            ? <><span className="rp-band" style={{ color: 'var(--gold)' }}>👑 First on the board</span>You’re <b>setting the bar</b> tonight</>
            : rep?.matchPercentile != null
            ? <><span className="rp-band" style={{ color: bandFor(rep.matchPercentile).color }}>{bandFor(rep.matchPercentile).emoji} {bandFor(rep.matchPercentile).label}</span>Better than <b>{Math.round(rep.matchPercentile)}%</b> of players tonight</>
            : won === results.length ? <>You beat the AI on <b>every word</b></> : <>You landed <b>{won}/{results.length}</b> words</>}
        </div>
      </div>

      <div className="rp-score">
        <div className="big-score">{total}</div>
        {newPB && <div className="rp-pb">🎉 NEW PERSONAL BEST</div>}
      </div>

      <div className="rp-table">
        <div className="rp-row rp-th"><span>Word</span><span>You</span>{rep?.perTarget && <><span>Avg</span><span>Best</span></>}</div>
        {rows.map((r, i) => (
          <div key={i} className="rp-row" style={{ animationDelay: `${0.15 + i * 0.15}s` }}>
            <span className="rp-word">{r.word}</span>
            <span className={r.yourScore > 0 ? 'g' : 'muted'}>{r.yourScore}</span>
            {rep?.perTarget && <><span className="muted">{r.avg != null ? Math.round(r.avg) : '–'}</span><span className="muted">{r.best != null ? Math.round(r.best) : '–'}</span></>}
            {r.percentile != null && !!r.avg && r.percentile < 100 && <span className="rp-pct">top {Math.max(1, 100 - Math.round(r.percentile))}%</span>}
          </div>
        ))}
      </div>

      <div className="rp-you">
        {prevBest == null
          ? <span>First match. <b>That’s the bar to beat.</b></span>
          : <>
              <span>vs your best <b>{prevBest}</b> {arrow(total, prevBest)}</span>
              {last5Avg != null && <span>vs last {Math.min(5, hist.length)} avg <b>{last5Avg}</b> {arrow(total, last5Avg)}</span>}
            </>}
        {rep?.avgMatch != null && <span>vs everyone’s avg <b>{Math.round(rep.avgMatch)}</b> {arrow(total, Math.round(rep.avgMatch))}</span>}
      </div>

      {result?.ratingAfter != null && result.ratingBefore != null && (
        <RatingDelta before={result.ratingBefore} after={result.ratingAfter} tier={result.ratingTier ?? result.tier} />
      )}

      <div className="row">
        <button className="primary rp-again" onClick={onAgain}>Play again</button>
      </div>
      <div className="row">
        <button className="ghost" onClick={share}>Share</button>
        <button className="ghost" onClick={onHome}>🏠 Home</button>
      </div>

      {result && <div className="rank">You're <b>#{result.rank}</b> on the board</div>}
      {!claimed ? (
        <form className="clue-form" onSubmit={save}>
          <input value={name} onChange={(e) => { setName(e.target.value); setNameError(null); }} placeholder="Claim your name for the board" maxLength={20} />
          <button disabled={!name.trim() || saving}>{saving ? '…' : 'Claim'}</button>
        </form>
      ) : (
        result && <ResultCard matchId={matchId} name={name.trim() || 'Player'} total={result.total} best={best} />
      )}
      {nameError && <div className="hint">{nameError}</div>}
      {SHOW_LIVE && <button className="ghost" onClick={onLive}>⚔️ Live 1v1</button>}

      <Leaderboard key={lbKey} highlightRank={result?.rank} />
    </div>
  );
}

// "+24 🏆" / "-18 🏆" with the rating counting up/down to its new value
function RatingDelta({ before, after, tier }: { before: number; after: number; tier?: string }) {
  const delta = after - before;
  const [shown, setShown] = useState(before);
  useEffect(() => {
    const start = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / 1200);
      setShown(Math.round(before + delta * (1 - Math.pow(1 - k, 3)))); // ease-out
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [before, delta]);
  return (
    <div className={`rating-delta ${delta >= 0 ? 'up' : 'down'}`}>
      <div className="rd-change">{delta >= 0 ? '+' : '−'}{Math.abs(delta)} 🏆</div>
      <div className="rd-now">{shown.toLocaleString()}{tier && <span className="rd-tier">{tier}</span>}</div>
    </div>
  );
}

// One finishMatch per match, even when React StrictMode mounts the end screen twice
const finishing = new Map<string, ReturnType<typeof api.finishMatch>>();
function finishOnce(matchId: string, name?: string) {
  if (!finishing.has(matchId)) finishing.set(matchId, api.finishMatch(matchId, name));
  return finishing.get(matchId)!;
}

// "Your score 320 ▮▮▮▮▯ best possible 450", with the room's average and record marked
function ScoreMeter({ you, max, avg, best, delay = 0 }: { you: number; max: number; avg?: number; best?: number; delay?: number }) {
  const pct = (v: number) => `${Math.min(100, Math.max(0, (v / max) * 100))}%`;
  return (
    <div className="meter" style={{ animationDelay: `${delay}s` }}>
      <div className="meter-bar">
        <div className="meter-fill" style={{ width: pct(you), animationDelay: `${delay}s` }} />
        {avg != null && <i className="meter-mark avg" style={{ left: pct(avg) }} title="average" />}
        {best != null && <i className="meter-mark best" style={{ left: pct(best) }} title="record" />}
      </div>
      <div className="meter-legend"><span>You <b>{you}</b></span>{avg != null && <span>avg {Math.round(avg)}</span>}<span>max {max}</span></div>
    </div>
  );
}
