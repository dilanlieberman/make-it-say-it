import { useCallback, useEffect, useRef, useState } from 'react';
import type { MascotState, Target } from '../types';
import { api, type AskExtra, type RatingExtra } from './deps';
import { RarityBadge, rarityInfo } from './Rarity';
import { ResultCard } from './ResultCard';
import { setMyName, useMe } from './session';
import { recordMatch, recordRank, recordRating } from './stats';
import { SITE_URL } from './site';
import { recordTelemetry } from './telemetry';
import { MascotView } from './MascotView';
import { Leaderboard } from './Leaderboard';

const ROUND_SECONDS = 30;
const ROUNDS = 3;
const NAME_KEY = 'missName';

type Phase = 'loading' | 'playing' | 'between' | 'done';
type Attempt = { clue: string; answer: string; hit: boolean; score: number; rarity: number; similar?: string[] };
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
  const [krillions, setKrillions] = useState(0);
  // Teaching moments: hit/timeout banner, miss reason, round splash
  const [banner, setBanner] = useState<{ kind: 'hit' | 'timeout'; title: string; chips: string[] } | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [splash, setSplash] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const roundOver = useRef(false);
  const roundRef = useRef(0);
  const [loadError, setLoadError] = useState(false);

  const start = useCallback(async () => {
    setPhase('loading');
    setLoadError(false);
    let m;
    try {
      m = await api.startMatch(localStorage.getItem(NAME_KEY) || 'Player');
    } catch {
      setLoadError(true); // shown as a retry button
      return;
    }
    setMatchId(m.matchId);
    // Easiest first: order the server's picks bronze → diamond
    const order = { bronze: 0, silver: 1, gold: 2, diamond: 3 } as const;
    setTargets([...m.targets].sort((a, b) => order[a.tier] - order[b.tier]).slice(0, ROUNDS));
    setRound(0);
    setClockOn(false);
    roundRef.current = 0;
    setTotal(0);
    setRoundResults([]);
    setBest(null);
    setKrillions(0);
    beginRound();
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
    setTimeout(() => inputRef.current?.focus(), 50);
  }

  useEffect(() => { start(); }, [start]);

  // Countdown; on zero the round is lost
  useEffect(() => {
    if (phase !== 'playing' || !clockOn || busy) return; // paused while the mascot thinks
    if (timeLeft <= 0) { endRound(0); return; }
    const t = setTimeout(() => setTimeLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [phase, timeLeft, clockOn, busy]);

  function endRound(points: number) {
    if (roundOver.current) return;
    roundOver.current = true;
    setRoundResults((r) => [...r, points]);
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
      setPhase('playing');
      // Round splash: "Round 2 · Silver"
      setSplash(`Round ${next + 1} · ${targets[next]?.tier ?? ''}`);
      setTimeout(() => setSplash(null), 1000);
    }, points > 0 ? 2400 : 2000);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const c = clue.trim();
    if (!c || busy || phase !== 'playing') return;
    setBusy(true);
    setMascot('thinking');
    setLine(undefined);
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
        setHint('⚡ Mascot overloaded, try again. That one didn’t count.');
        return;
      }
      setAttempts((a) => [...a, { clue: c, answer: res.answer, hit: res.hit, score: res.score, rarity: res.rarity, similar: (res as AskExtra).similar }]);
      // Best clue for the share card: landed clues beat misses, then rarer wins
      if (res.hit && res.rarity >= 100) setKrillions((k) => k + 1);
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
        setBanner({ kind: 'hit', title: `Nailed it +${res.score}`, chips: [
          n === 1 ? '×3 first try' : n === 2 ? '×2 second try' : '×1',
          `${r.icon} ${r.label}`,
          `${words} word${words === 1 ? '' : 's'}`,
        ] });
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
        inputRef.current?.focus();
      }
    } catch {
      setMascot('idle');
      setLine('Signal lost, try again');
    } finally {
      setBusy(false);
    }
  }

  if (phase === 'loading' || !targets.length) {
    return <div className="screen center"><MascotView state={loadError ? 'smug' : 'thinking'} size={140} />{loadError
      ? <><p className="muted">Couldn't reach the mascot.</p><button className="primary" onClick={start}>Try again</button></>
      : <p className="muted">Loading match…</p>}</div>;
  }

  if (phase === 'done') {
    return <MatchEnd matchId={matchId} total={total} results={roundResults} best={best} krillions={krillions} onAgain={start} onHome={onHome} onLive={onLive} />;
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

      {splash && <div className="splash"><span>{splash}</span></div>}
      {banner && (
        <div className={`banner banner-${banner.kind}`}>
          <div className="banner-title">{banner.title}</div>
          <div className="banner-chips">{banner.chips.map((c) => <span key={c}>{c}</span>)}</div>
        </div>
      )}

      <div className="mascot-zone">
        <MascotView state={mascot} line={line} size={180} />
        {pop !== null && <div className="pop">+{pop}</div>}
      </div>

      {round === 0 && attempts.length === 0 && mascot === 'idle' && (
        <p className="howto">Ask one question. <b>Don't say the word.</b> Clock starts when you type.</p>
      )}

      {hint && phase === 'playing' && <div className="hint" key={attempts.length}>{hint}</div>}

      <ul className="attempts">
        {attempts.map((a, i) => (
          <li key={i} className={a.hit ? 'hit' : 'miss'}>
            <div><span className="clue">“{a.clue}”</span> → <b>{a.answer}</b></div>
            {i === attempts.length - 1 && <RarityBadge rarity={a.rarity} similar={a.similar} />}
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

function MatchEnd({ matchId, total, results, best, krillions, onAgain, onHome, onLive }: { matchId: string; total: number; results: number[]; best: BestClue; krillions: number; onAgain: () => void; onHome: () => void; onLive: () => void }) {
  // Home-screen stats: count this match once
  useEffect(() => { recordMatch(matchId, total, krillions); }, [matchId, total, krillions]);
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

  return (
    <div className="screen center end">
      <MascotView state={won >= 2 ? 'sad' : 'smug'} line={won >= 2 ? 'You got me…' : 'Is that all?'} size={150} />
      <div className="label">Final score</div>
      <div className="big-score">{total}</div>
      <div className="muted">{won}/{results.length} words landed</div>

      {result?.ratingAfter != null && result.ratingBefore != null && (
        <RatingDelta before={result.ratingBefore} after={result.ratingAfter} tier={result.ratingTier ?? result.tier} />
      )}
      {result && <div className="rank">You're <b>#{result.rank}</b></div>}

      {!claimed ? (
        <>
          <form className="clue-form" onSubmit={save}>
            <input value={name} onChange={(e) => { setName(e.target.value); setNameError(null); }} placeholder="Claim your name for the board" maxLength={20} />
            <button disabled={!name.trim() || saving}>{saving ? '…' : 'Claim'}</button>
          </form>
        </>
      ) : (
        result && <ResultCard matchId={matchId} name={name.trim() || 'Player'} total={result.total} best={best} />
      )}
      {nameError && <div className="hint">{nameError}</div>}

      <div className="row">
        <button className="primary" onClick={onAgain}>Play again</button>
        <button className="ghost" onClick={share}>Share</button>
      </div>
      {/* Session E's live 1v1 (src/live/) takes over at ?live=1 */}
      <div className="row">
        <button className="ghost" onClick={onLive}>⚔️ Live 1v1</button>
        <button className="ghost" onClick={onHome}>🏠 Home</button>
      </div>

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
