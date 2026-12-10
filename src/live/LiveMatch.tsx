// Live 1v1 (owner: live session). <LiveMatch /> = press "Play live" -> within ~2 s you are
// either in a match vs a real person (same 3 targets, their progress live at the top)
// or vs the mascot bot. Every clue still goes through ask() in src/lib/api.ts.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { ask, finishMatch, startMatch, supabase } from '../lib/api';
import { Mascot } from '../mascot/Mascot';
import { SCORING } from '../data/scoring';
import type { MascotState, Target } from '../types';
import { lobbyId, playerName } from './identity';
import { useLobby, type LiveSetup } from './lobby';
import './live.css';

const ROUND_SECONDS = SCORING.roundSeconds;
const ROUNDS = SCORING.targetsPerMatch;
const OPP_SILENT_MS = 5000; // no message from the opponent at all by then -> bot (placeholder, tune live)

export function LiveMatch({ onExit }: { onExit?: () => void }) {
  const lobby = useLobby();
  const { phase, play, leave } = lobby;
  const [gen, setGen] = useState(0); // remounts the game on "play again"
  const again = useCallback(() => { setGen((g) => g + 1); play(); }, [play]);

  // Pressing the button that mounts this = "Play live": join the queue straight away.
  useEffect(() => {
    play();
    return () => leave();
  }, [play, leave]);

  if (phase === 'live' && lobby.live) {
    return <LiveGame key={lobby.live.liveId} setup={lobby.live} onAgain={again} onExit={onExit} />;
  }
  if (phase === 'bot') {
    return <BotGame key={gen} onAgain={again} onExit={onExit} />;
  }
  return (
    <div className="screen center">
      <Mascot state="thinking" size={140} />
      <p className="live-finding">{phase === 'pairing' ? 'Opponent found…' : 'Finding an opponent…'}</p>
      <p className="muted small">{lobby.online > 0 ? `${lobby.online} online` : 'connecting'}</p>
    </div>
  );
}

// Bot fallback: a normal match against the mascot, same live UI, no human opponent.
function BotGame({ onAgain, onExit }: { onAgain: () => void; onExit?: () => void }) {
  const [m, setM] = useState<{ matchId: string; targets: Target[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [tryNo, setTryNo] = useState(0);
  useEffect(() => {
    let off = false;
    setFailed(false);
    // One automatic retry, then a visible retry button (never an endless spinner).
    startMatch(playerName())
      .catch(() => startMatch(playerName()))
      .then((r) => { if (!off) setM(r); })
      .catch(() => { if (!off) setFailed(true); });
    return () => { off = true; };
  }, [tryNo]);
  if (failed) return (
    <div className="screen center">
      <Mascot state="sad" size={140} />
      <p className="muted">Couldn't reach the mascot.</p>
      <button className="primary" onClick={() => setTryNo((n) => n + 1)}>Try again</button>
      {onExit && <button className="live-link" onClick={onExit}>Back</button>}
    </div>
  );
  if (!m) return <div className="screen center"><Mascot state="thinking" size={140} /><p className="muted">Mascot bot is warming up…</p></div>;
  return <LiveGame setup={null} matchId={m.matchId} targets={m.targets} onAgain={onAgain} onExit={onExit} />;
}

// finishMatch result; rating fields arrive once the backend returns them.
type FinishResult = { total: number; rank: number; ratingBefore?: number; ratingAfter?: number; ratingTier?: string; vs?: string };
type Progress = { lid: string; name: string; round: number; total: number; landed: boolean; tries: number };
type Attempt = { clue: string; answer: string; hit: boolean; score: number };

function LiveGame(props: {
  setup: LiveSetup | null;      // null = bot mode
  matchId?: string;
  targets?: Target[];
  onAgain: () => void;
  onExit?: () => void;
}) {
  const { setup, onAgain, onExit } = props;
  const matchId = setup?.matchId ?? props.matchId!;
  const targets = (setup?.targets ?? props.targets!).slice(0, ROUNDS);
  // Bot mode: no human from the start, or the human never showed up on the match channel.
  const [ghosted, setGhosted] = useState(false);
  const isBot = !setup || ghosted;
  const heard = useRef(false);

  const [round, setRound] = useState(0);
  const [timeLeft, setTimeLeft] = useState(ROUND_SECONDS);
  const [done, setDone] = useState(false);
  const [total, setTotal] = useState(0);
  const [landed, setLanded] = useState(false);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [clue, setClue] = useState('');
  const [busy, setBusy] = useState(false);
  const [mascot, setMascot] = useState<MascotState>('idle');
  const [line, setLine] = useState<string | undefined>();
  const [opp, setOpp] = useState<Progress | null>(null);
  const [oppFlash, setOppFlash] = useState(false);
  const [oppGone, setOppGone] = useState(false);

  const roundRef = useRef(0);
  const roundStart = useRef(Date.now());
  const me = useRef<Progress>({ lid: lobbyId, name: playerName(), round: 0, total: 0, landed: false, tries: 0 });
  const chan = useRef<RealtimeChannel | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const broadcast = useCallback(() => {
    void chan.current?.send({ type: 'broadcast', event: 'progress', payload: { ...me.current } });
  }, []);

  const advance = useCallback((next: number) => {
    if (next <= roundRef.current) return;
    if (next >= ROUNDS) {
      roundRef.current = ROUNDS;
      me.current = { ...me.current, round: ROUNDS, landed: false };
      broadcast();
      setDone(true);
      return;
    }
    roundRef.current = next;
    roundStart.current = Date.now();
    me.current = { ...me.current, round: next, landed: false, tries: 0 };
    broadcast();
    setRound(next);
    setTimeLeft(ROUND_SECONDS);
    setLanded(false);
    setAttempts([]);
    setClue('');
    setTimeout(() => inputRef.current?.focus(), 30);
  }, [broadcast]);

  // Match channel: progress both ways + presence to notice the opponent leaving.
  useEffect(() => {
    if (!setup || !supabase) return;
    const c = supabase.channel(`misi-match:${setup.liveId}`, { config: { presence: { key: lobbyId }, broadcast: { self: false } } });
    chan.current = c;
    c.on('broadcast', { event: 'progress' }, ({ payload }) => {
      const p = payload as Progress;
      if (p.lid === lobbyId) return;
      heard.current = true;
      setOppGone(false);
      setOpp((prev) => {
        if (p.landed && !(prev?.landed && prev.round === p.round)) { setOppFlash(true); setTimeout(() => setOppFlash(false), 1500); }
        return p;
      });
      if (p.round > roundRef.current) advance(p.round); // their round already ended (timer or both landed)
    })
      .on('broadcast', { event: 'hello' }, () => broadcast())
      .on('presence', { event: 'leave' }, ({ key }) => { if (key !== lobbyId) setOppGone(true); })
      .subscribe((s) => {
        if (s === 'SUBSCRIBED') {
          void c.track({ lid: lobbyId });
          broadcast();
          void c.send({ type: 'broadcast', event: 'hello', payload: {} });
        }
      });
    return () => { chan.current = null; void supabase!.removeChannel(c); };
  }, [setup, advance, broadcast]);

  // Opponent silent for OPP_SILENT_MS after the match starts -> play on vs the bot instead.
  useEffect(() => {
    if (!setup) return;
    const t = setTimeout(() => { if (!heard.current) setGhosted(true); }, OPP_SILENT_MS);
    return () => clearTimeout(t);
  }, [setup]);

  // Round clock (wall time, so a background tab doesn't drift).
  useEffect(() => {
    if (done) return;
    const t = setInterval(() => {
      const left = Math.max(0, Math.ceil(ROUND_SECONDS - (Date.now() - roundStart.current) / 1000));
      setTimeLeft(left);
      if (left <= 0) advance(roundRef.current + 1);
    }, 250);
    return () => clearInterval(t);
  }, [done, advance]);

  const oppLandedThisRound = !!opp && (opp.round > round || (opp.round === round && opp.landed));

  // Round ends when both landed (bot mode: when I land). Next target instantly.
  useEffect(() => {
    if (done || !landed) return;
    if (isBot || oppLandedThisRound || oppGone) advance(round + 1);
  }, [done, landed, isBot, oppLandedThisRound, oppGone, round, advance]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const c = clue.trim();
    if (!c || busy || done || landed) return;
    const r = roundRef.current;
    setBusy(true);
    setMascot('thinking');
    setLine(undefined);
    try {
      const res = await ask({ targetId: targets[r].id, clue: c, attempt: attempts.length + 1, matchId });
      if (roundRef.current !== r) return; // round moved on while waiting
      setAttempts((a) => [...a, { clue: c, answer: res.answer, hit: res.hit, score: res.score }]);
      setClue('');
      setLine(res.answer);
      me.current = { ...me.current, tries: me.current.tries + 1 };
      if (res.hit) {
        setMascot('exploding');
        setTotal((t) => t + res.score);
        me.current = { ...me.current, landed: true, total: me.current.total + res.score };
        setLanded(true);
      } else {
        setMascot(res.mascotState === 'exploding' ? 'dodging' : res.mascotState);
        if (!res.truthful) setLine(`${res.answer} (that clue isn't true!)`);
        inputRef.current?.focus();
      }
      broadcast();
    } catch {
      setMascot('idle');
      setLine('Signal lost, try again');
    } finally {
      setBusy(false);
    }
  }

  if (done) return <LiveEnd matchId={matchId} total={total} opp={isBot ? null : opp} oppName={setup?.opponent.name} onAgain={onAgain} onExit={onExit} />;

  const target = targets[round];
  const mult = SCORING.attemptMultiplier[Math.min(attempts.length, SCORING.attemptMultiplier.length - 1)];

  return (
    <div className="screen game">
      <div className={`live-vs ${oppFlash ? 'flash' : ''}`}>
        <div className="live-side">
          <span className="live-name">You</span>
          <span className="live-score">{total}</span>
          {landed && <span className="live-tag">landed it!</span>}
        </div>
        <span className="live-vs-word">vs</span>
        <div className="live-side right">
          <span className="live-name">{isBot ? 'Mascot bot' : setup!.opponent.name}</span>
          <span className="live-score">{isBot ? '🤖' : opp?.total ?? 0}</span>
          {!isBot && (oppGone
            ? <span className="live-tag gone">left</span>
            : oppLandedThisRound
              ? <span className="live-tag">landed it!</span>
              : <span className="live-tag dim">{opp && opp.round === round ? `${opp.tries} tries` : 'thinking…'}</span>)}
        </div>
      </div>

      <header className="hud">
        <span className="pill">Round {round + 1}/{ROUNDS}</span>
        <span className={`pill tier tier-${target.tier}`}>{target.tier}</span>
        <span className="pill">{isBot ? 'vs bot' : 'LIVE 1v1'}</span>
      </header>

      <div className="target-wrap">
        <div className="label">Make it say</div>
        <h1 className="target" key={target.id}>{target.word}</h1>
        <div className="muted small">{target.field}</div>
      </div>

      <div className="timer"><div className="timer-bar" style={{ width: `${(timeLeft / ROUND_SECONDS) * 100}%` }} /></div>
      <div className={`time ${timeLeft <= 5 ? 'urgent' : ''}`}>{timeLeft}s</div>

      <div className="mascot-zone">
        <Mascot state={mascot} line={line} size={170} />
      </div>

      <ul className="attempts">
        {attempts.map((a, i) => (
          <li key={i} className={a.hit ? 'hit' : 'miss'}>
            <span className="clue">“{a.clue}”</span> → <b>{a.answer}</b>{a.hit && <> +{a.score}</>}
          </li>
        ))}
      </ul>

      <form className="clue-form" onSubmit={submit}>
        <input
          ref={inputRef}
          autoFocus
          value={clue}
          onChange={(e) => setClue(e.target.value)}
          placeholder={landed ? 'Landed! Waiting for opponent…' : 'Type a clue…'}
          maxLength={120}
          disabled={landed}
          autoComplete="off"
          enterKeyHint="send"
        />
        <button disabled={busy || landed || !clue.trim()}>
          {busy ? '…' : <>Ask <span className="mult">×{mult}</span></>}
        </button>
      </form>
    </div>
  );
}

function LiveEnd({ matchId, total, opp, oppName, onAgain, onExit }: {
  matchId: string; total: number; opp: Progress | null; oppName?: string; onAgain: () => void; onExit?: () => void;
}) {
  const [res, setRes] = useState<FinishResult | null>(null);
  useEffect(() => {
    // Record the match on the leaderboard under the saved name (server also moves the trophy rating).
    finishMatch(matchId, playerName()).then((r) => setRes(r as FinishResult)).catch(() => {});
  }, [matchId]);
  const delta = res?.ratingBefore != null && res.ratingAfter != null ? res.ratingAfter - res.ratingBefore : null;

  const oppTotal = opp?.total ?? 0;
  const verdict = !opp ? 'Match over' : total > oppTotal ? 'You win!' : total < oppTotal ? 'You lose' : 'Draw';
  return (
    <div className="screen center">
      <Mascot state={opp && total > oppTotal ? 'sad' : 'smug'} size={140} />
      <h1 className="live-verdict">{verdict}</h1>
      <div className="live-final">
        <div><span className="muted small">You</span><b>{total}</b></div>
        {opp && <div><span className="muted small">{oppName ?? 'Opponent'}</span><b>{oppTotal}</b></div>}
      </div>
      {delta !== null && <p className={`live-trophy ${delta >= 0 ? 'up' : 'down'}`}>{delta >= 0 ? '+' : ''}{delta} 🏆 <span className="muted small">{res!.ratingAfter}{res!.ratingTier ? ` · ${res!.ratingTier}` : ''}</span></p>}
      {res && <p className="muted">Leaderboard rank #{res.rank}</p>}
      <button className="primary" onClick={onAgain}>Play live again</button>
      {onExit && <button className="live-link" onClick={onExit}>Back</button>}
    </div>
  );
}
