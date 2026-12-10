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
import { useLobby } from './lobby';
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
    const l = lobby.live;
    return <LiveGame key={l.liveId} matchId={l.matchId} targets={l.targets} channel={`misi-match:${l.liveId}`} names={{ [l.opponent.lid]: l.opponent.name }} onAgain={again} onExit={onExit} />;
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
  return <LiveGame matchId={m.matchId} targets={m.targets} channel={null} onAgain={onAgain} onExit={onExit} />;
}

// finishMatch result; rating fields arrive once the backend returns them.
type FinishResult = { total: number; rank: number; ratingBefore?: number; ratingAfter?: number; ratingTier?: string; vs?: string };
export type Progress = { lid: string; name: string; round: number; total: number; landed: boolean; tries: number };
type Attempt = { clue: string; answer: string; hit: boolean; score: number };

export function LiveGame(props: {
  matchId: string;
  targets: Target[];
  channel: string | null;          // realtime channel shared with the other player(s); null = vs the mascot bot
  names?: Record<string, string>;  // lobbyId -> display name, when known up front
  mode?: 'duel' | 'room';
  againLabel?: string;
  onAgain: () => void;
  onExit?: () => void;
}) {
  const { matchId, channel, onAgain, onExit, mode = 'duel' } = props;
  const targets = props.targets.slice(0, ROUNDS);
  // Bot mode: no humans from the start, or nobody ever showed up on the match channel.
  const [ghosted, setGhosted] = useState(false);
  const isBot = !channel || ghosted;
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
  const [opps, setOpps] = useState<Record<string, Progress>>({});
  const [gone, setGone] = useState<Record<string, boolean>>({});
  const [flash, setFlash] = useState(false);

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

  // Match channel: progress both ways + presence to notice players leaving.
  useEffect(() => {
    if (!channel || !supabase) return;
    const c = supabase.channel(channel, { config: { presence: { key: lobbyId }, broadcast: { self: false } } });
    chan.current = c;
    c.on('broadcast', { event: 'progress' }, ({ payload }) => {
      const p = payload as Progress;
      if (p.lid === lobbyId) return;
      heard.current = true;
      setGone((g) => (g[p.lid] ? { ...g, [p.lid]: false } : g));
      setOpps((prev) => {
        const old = prev[p.lid];
        if (p.landed && !(old?.landed && old.round === p.round)) { setFlash(true); setTimeout(() => setFlash(false), 1500); }
        return { ...prev, [p.lid]: p };
      });
      if (p.round > roundRef.current) advance(p.round); // their round already ended (timer or all landed)
    })
      .on('broadcast', { event: 'hello' }, () => broadcast())
      .on('presence', { event: 'leave' }, ({ key }) => { if (key !== lobbyId) setGone((g) => ({ ...g, [key]: true })); })
      .subscribe((s) => {
        if (s === 'SUBSCRIBED') {
          void c.track({ lid: lobbyId });
          broadcast();
          void c.send({ type: 'broadcast', event: 'hello', payload: {} });
        }
      });
    return () => { chan.current = null; void supabase!.removeChannel(c); };
  }, [channel, advance, broadcast]);

  // Nobody heard on the channel for OPP_SILENT_MS after the match starts -> play on vs the bot instead.
  useEffect(() => {
    if (!channel) return;
    const t = setTimeout(() => { if (!heard.current) setGhosted(true); }, OPP_SILENT_MS);
    return () => clearTimeout(t);
  }, [channel]);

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

  const landedThisRound = (p: Progress) => p.round > round || (p.round === round && p.landed);
  const active = Object.values(opps).filter((p) => !gone[p.lid]);
  const allOthersLanded = active.every(landedThisRound); // true when everyone else left too

  // Round ends when everyone landed (bot mode: when I land). Next target instantly.
  useEffect(() => {
    if (done || !landed) return;
    if (isBot || allOthersLanded) advance(round + 1);
  }, [done, landed, isBot, allOthersLanded, round, advance]);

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

  const nameOf = (p: Progress) => props.names?.[p.lid] ?? p.name ?? 'Player';
  const others = isBot ? [] : Object.values(opps);

  if (done) return <LiveEnd matchId={matchId} total={total} others={others.map((p) => ({ name: nameOf(p), total: p.total }))} againLabel={props.againLabel} onAgain={onAgain} onExit={onExit} />;

  const target = targets[round];
  const mult = SCORING.attemptMultiplier[Math.min(attempts.length, SCORING.attemptMultiplier.length - 1)];
  const status = (p: Progress) => gone[p.lid]
    ? <span className="live-tag gone">left</span>
    : landedThisRound(p)
      ? <span className="live-tag">landed it!</span>
      : <span className="live-tag dim">{p.round === round ? `${p.tries} tries` : 'thinking…'}</span>;
  const one = others.length <= 1 ? others[0] : undefined;

  return (
    <div className="screen game">
      {others.length <= 1 ? (
        <div className={`live-vs ${flash ? 'flash' : ''}`}>
          <div className="live-side">
            <span className="live-name">You</span>
            <span className="live-score">{total}</span>
            {landed && <span className="live-tag">landed it!</span>}
          </div>
          <span className="live-vs-word">vs</span>
          <div className="live-side right">
            <span className="live-name">{isBot ? 'Mascot bot' : one ? nameOf(one) : Object.values(props.names ?? {})[0] ?? 'Opponent'}</span>
            <span className="live-score">{isBot ? '🤖' : one?.total ?? 0}</span>
            {!isBot && (one ? status(one) : <span className="live-tag dim">joining…</span>)}
          </div>
        </div>
      ) : (
        <ol className={`live-board ${flash ? 'flash' : ''}`}>
          {[{ ...me.current, total, landed, lid: lobbyId }, ...others]
            .sort((a, b) => b.total - a.total)
            .map((p) => (
              <li key={p.lid} className={p.lid === lobbyId ? 'me' : ''}>
                <span className="live-name">{p.lid === lobbyId ? 'You' : nameOf(p)}</span>
                {p.lid === lobbyId ? (landed ? <span className="live-tag">landed it!</span> : <span />) : status(p)}
                <b>{p.total}</b>
              </li>
            ))}
        </ol>
      )}

      <header className="hud">
        <span className="pill">Round {round + 1}/{ROUNDS}</span>
        <span className={`pill tier tier-${target.tier}`}>{target.tier}</span>
        <span className="pill">{isBot ? 'vs bot' : mode === 'room' ? `ROOM · ${others.length + 1}` : 'LIVE 1v1'}</span>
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
          placeholder={landed ? 'Landed! Waiting for the others…' : 'Type a clue…'}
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

function LiveEnd({ matchId, total, others, againLabel, onAgain, onExit }: {
  matchId: string; total: number; others: { name: string; total: number }[]; againLabel?: string; onAgain: () => void; onExit?: () => void;
}) {
  const [res, setRes] = useState<FinishResult | null>(null);
  useEffect(() => {
    // Record the match on the leaderboard under the saved name (server also moves the trophy rating).
    finishMatch(matchId, playerName()).then((r) => setRes(r as FinishResult)).catch(() => {});
  }, [matchId]);
  const delta = res?.ratingBefore != null && res.ratingAfter != null ? res.ratingAfter - res.ratingBefore : null;

  const best = Math.max(0, ...others.map((o) => o.total));
  const place = 1 + others.filter((o) => o.total > total).length;
  const verdict = !others.length ? 'Match over'
    : others.length === 1 ? (total > best ? 'You win!' : total < best ? 'You lose' : 'Draw')
      : place === 1 ? (others.some((o) => o.total === total) ? 'Tied for 1st!' : 'You win!') : `#${place} of ${others.length + 1}`;
  const rows = [{ name: 'You', total, me: true }, ...others.map((o) => ({ ...o, me: false }))].sort((a, b) => b.total - a.total);
  return (
    <div className="screen center">
      <Mascot state={others.length && place === 1 ? 'sad' : 'smug'} size={140} />
      <h1 className="live-verdict">{verdict}</h1>
      <div className="live-final">
        {rows.map((r, i) => <div key={i} className={r.me ? 'me' : ''}><span className="muted small">{r.name}</span><b>{r.total}</b></div>)}
      </div>
      {delta !== null && <p className={`live-trophy ${delta >= 0 ? 'up' : 'down'}`}>{delta >= 0 ? '+' : ''}{delta} 🏆 <span className="muted small">{res!.ratingAfter}{res!.ratingTier ? ` · ${res!.ratingTier}` : ''}</span></p>}
      {res && <p className="muted">Leaderboard rank #{res.rank}</p>}
      <button className="primary" onClick={onAgain}>{againLabel ?? 'Play live again'}</button>
      {onExit && <button className="live-link" onClick={onExit}>Back</button>}
    </div>
  );
}
