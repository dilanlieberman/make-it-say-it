// Live 1v1 (owner: live session). <LiveMatch /> = press "Play live" -> within ~2 s you are
// in a match vs a real person as soon as one is searching (same 3 targets, their progress live
// at the top). Humans only: no bot; the search screen offers the solo game instead. Every clue still goes through ask() in src/lib/api.ts.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { ask, finishMatch, logTimeout, supabase } from '../lib/api';
import { Mascot } from '../mascot/Mascot';
import { SCORING } from '../data/scoring';
import type { MascotState, Target } from '../types';
import { lobbyId, myProfile, playerId, playerName, type Profile } from './identity';
import { useLobby } from './lobby';
import './live.css';

const ROUND_SECONDS = SCORING.roundSeconds;
const ROUNDS = SCORING.targetsPerMatch;
const VS_SPLASH_MS = 2000; // Dilan: see who you're up against before round 1
const OPP_SILENT_MS = 10000; // duel: no message from the opponent at all by then -> they left, you win (placeholder, tune live)
const LEFT_GRACE_MS = 10000; // duel: opponent's presence gone this long -> they left, you win; back sooner = carry on (placeholder, tune live)

export function LiveMatch({ onExit, onSolo }: { onExit?: () => void; onSolo?: () => void }) {
  const lobby = useLobby();
  const { phase, play, leave } = lobby;
  const again = useCallback(() => { play(); }, [play]);
  const solo = onSolo ?? (() => { location.href = `${location.pathname}?play=1`; });

  // Pressing the button that mounts this = "Play live": join the queue straight away. Humans only:
  // we keep searching for as long as this screen is open.
  useEffect(() => {
    play();
    return () => leave();
  }, [play, leave]);

  // 2 s VS splash the moment a human is found, then round 1.
  const [splashDone, setSplashDone] = useState<string | null>(null);
  const [me, setMe] = useState<Profile | null>(null);
  const liveId = lobby.live?.liveId;
  useEffect(() => {
    if (!liveId) return;
    void myProfile().then(setMe);
    const t = setTimeout(() => setSplashDone(liveId), VS_SPLASH_MS);
    return () => clearTimeout(t);
  }, [liveId]);

  if (phase === 'live' && lobby.live && splashDone !== lobby.live.liveId) {
    const o = lobby.live.opponent;
    return (
      <div className="screen center live-splash">
        <div className="live-splash-side">
          <span className="live-splash-name">{me?.name ?? 'You'}</span>
          <span className="live-splash-rating">🏆 {me?.rating ?? '…'}</span>
          <span className="muted small">{me?.tier ?? ''}</span>
        </div>
        <div className="live-splash-mid"><Mascot state="talking" size={110} /><b>VS</b></div>
        <div className="live-splash-side">
          <span className="live-splash-name">{o.name}</span>
          <span className="live-splash-rating">🏆 {o.rating}</span>
          <span className="muted small">{o.tier ?? ''}</span>
        </div>
      </div>
    );
  }
  if (phase === 'live' && lobby.live) {
    const l = lobby.live;
    return <LiveGame key={l.liveId} subtitles={{ [l.opponent.lid]: `🏆 ${l.opponent.rating}${l.opponent.tier ? ` · ${l.opponent.tier}` : ''}` }} matchId={l.matchId} targets={l.targets} channel={`misi-match:${l.liveId}`} liveId={l.liveId} names={{ [l.opponent.lid]: l.opponent.name }} onAgain={again} onExit={onExit} />;
  }
  const searching = lobby.players.filter((p) => p.status === 'queue' && p.lid !== lobby.me);
  const others = Math.max(0, lobby.online - 1);
  return (
    <div className="screen center live-search">
      <Mascot state="thinking" size={130} />
      <p className="live-finding">{phase === 'pairing' ? 'Opponent found…' : 'Looking for an opponent…'}</p>
      <p className="muted small">
        {!lobby.connected ? 'connecting…' : `${searching.length} other${searching.length === 1 ? '' : 's'} searching · ${others} other${others === 1 ? '' : 's'} online`}
      </p>
      {lobby.challenge && (
        <div className="live-challenge">
          <b>{lobby.challenge.name}</b> (🏆 {lobby.challenge.rating}) challenges you!
          <div className="live-challenge-btns">
            <button className="primary" onClick={lobby.acceptChallenge}>Accept</button>
            <button className="live-link" onClick={lobby.declineChallenge}>No thanks</button>
          </div>
        </div>
      )}
      {lobby.challenging && <p className="live-tag dim">Challenge sent to {lobby.challenging}…</p>}
      {searching.length > 0 && (
        <>
          <p className="muted small">Tap someone to challenge them:</p>
          <ul className="live-members">{searching.map((p) => (
            <li key={p.lid}><button className="live-chip" onClick={() => lobby.challengePlayer(p.lid)}>{p.name} <span className="muted small">🏆 {p.rating}{p.tier ? ` · ${p.tier}` : ''}</span></button></li>
          ))}</ul>
        </>
      )}
      <p className="muted small">Live 1v1 is real people only. Send a friend the link, or host a room.</p>
      <button className="primary" onClick={solo}>Play the mascot instead</button>
      <button className="live-link" onClick={() => { leave(); onExit?.(); }}>Cancel</button>
    </div>
  );
}

// finishMatch result; rating fields arrive once the backend returns them.
type FinishResult = { total: number; rank: number; ratingBefore?: number; ratingAfter?: number; ratingTier?: string; vs?: string };
export type Progress = { lid: string; name: string; round: number; total: number; landed: boolean; tries: number };
type Attempt = { clue: string; answer: string; hit: boolean; score: number };

export function LiveGame(props: {
  matchId: string;
  targets: Target[];
  channel: string | null;          // realtime channel shared with the other player(s); null = vs the mascot bot
  liveId?: string;                 // duel: misi_live_matches id (used to record a forfeit)
  names?: Record<string, string>;  // lobbyId -> display name, when known up front
  subtitles?: Record<string, string>; // lobbyId -> e.g. "🏆 1040 · Silver" under their name
  mode?: 'duel' | 'room';
  againLabel?: string;
  onAgain: () => void;
  onExit?: () => void;
}) {
  const { matchId, channel, onAgain, onExit, mode = 'duel' } = props;
  const targets = props.targets.slice(0, ROUNDS);
  // No channel = solo vs the mascot (unused by live 1v1, which is humans only).
  const isBot = !channel;
  // Duel: the opponent never showed up or left -> match ends as a win for me (no ghost bot).
  const [oppLeft, setOppLeft] = useState(false);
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
  const [gone, setGone] = useState<Record<string, number>>({}); // lid -> when they went (0 = here)
  const [flash, setFlash] = useState(false);

  const roundRef = useRef(0);
  const matchIdRef = useRef(matchId); matchIdRef.current = matchId;
  const targetsRef = useRef(targets); targetsRef.current = targets;
  const roundStart = useRef(Date.now());
  const me = useRef<Progress>({ lid: lobbyId, name: playerName(), round: 0, total: 0, landed: false, tries: 0 });
  const chan = useRef<RealtimeChannel | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { void myProfile().then((p) => { me.current = { ...me.current, name: p.name }; }); }, []);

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
      setGone((g) => (g[p.lid] ? { ...g, [p.lid]: 0 } : g));
      setOpps((prev) => {
        const old = prev[p.lid];
        if (p.landed && !(old?.landed && old.round === p.round)) { setFlash(true); setTimeout(() => setFlash(false), 1500); }
        return { ...prev, [p.lid]: p };
      });
      if (p.round > roundRef.current) advance(p.round); // their round already ended (timer or all landed)
    })
      .on('broadcast', { event: 'hello' }, () => broadcast())
      .on('presence', { event: 'leave' }, ({ key }) => { if (key !== lobbyId) setGone((g) => (g[key] ? g : { ...g, [key]: Date.now() })); })
      .on('presence', { event: 'join' }, ({ key }) => { if (key !== lobbyId) setGone((g) => (g[key] ? { ...g, [key]: 0 } : g)); })
      .subscribe((s) => {
        if (s === 'SUBSCRIBED') {
          void c.track({ lid: lobbyId });
          broadcast();
          void c.send({ type: 'broadcast', event: 'hello', payload: {} });
        }
      });
    return () => { chan.current = null; void supabase!.removeChannel(c); };
  }, [channel, advance, broadcast]);

  // Duel: nobody heard on the channel for OPP_SILENT_MS after the start -> "Opponent left", I win.
  useEffect(() => {
    if (!channel || mode !== 'duel') return;
    const t = setTimeout(() => { if (!heard.current) setOppLeft(true); }, OPP_SILENT_MS);
    return () => clearTimeout(t);
  }, [channel, mode]);
  // Duel: opponent's presence left and they stay gone for LEFT_GRACE_MS -> "Opponent left", I win.
  const anyGone = Object.values(gone).some(Boolean);
  useEffect(() => {
    if (mode !== 'duel' || !anyGone || done) return;
    const t = setTimeout(() => setOppLeft(true), LEFT_GRACE_MS);
    return () => clearTimeout(t);
  }, [mode, anyGone, done]);
  // Record the forfeit first (server rates it as my win, their loss), then end -> finish rates my side.
  useEffect(() => {
    if (!oppLeft) return;
    let off = false;
    const end = () => { if (!off) setDone(true); };
    if (!props.liveId || !supabase) { end(); return; }
    const t = setTimeout(end, 4000); // never hang on the end screen
    void (async () => {
      try { await supabase!.rpc('misi_live_forfeit', { p_live: props.liveId, p_me: await playerId() }); }
      catch (e) { console.warn('[live] forfeit not recorded', e); }
      clearTimeout(t);
      end();
    })();
    return () => { off = true; clearTimeout(t); };
  }, [oppLeft, props.liveId]);

  // Round clock (wall time, so a background tab doesn't drift).
  useEffect(() => {
    if (done) return;
    const t = setInterval(() => {
      const left = Math.max(0, Math.ceil(ROUND_SECONDS - (Date.now() - roundStart.current) / 1000));
      setTimeLeft(left);
      if (left <= 0) {
        // My 45 s ran out without landing it: tell the backend (fire-and-forget, stats only).
        const r = roundRef.current;
        if (r < ROUNDS && !me.current.landed) logTimeout(matchIdRef.current, targetsRef.current[r].id).catch(() => {});
        advance(r + 1);
      }
    }, 250);
    return () => clearInterval(t);
  }, [done, advance]);

  const landedThisRound = (p: Progress) => p.round > round || (p.round === round && p.landed);
  // Duel: a reconnecting opponent still counts (the forfeit timer handles real leaves). Room: skip anyone gone.
  const active = Object.values(opps).filter((p) => mode === 'duel' || !gone[p.lid]);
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

  if (done) return <LiveEnd matchId={matchId} total={total} others={others.map((p) => ({ name: nameOf(p), total: p.total }))} oppLeft={oppLeft} againLabel={props.againLabel} onAgain={onAgain} onExit={onExit} />;

  const target = targets[round];
  const mult = SCORING.attemptMultiplier[Math.min(attempts.length, SCORING.attemptMultiplier.length - 1)];
  const status = (p: Progress) => gone[p.lid]
    ? <span className="live-tag gone">{mode === 'duel'
        ? `reconnecting… ${Math.max(0, Math.ceil((LEFT_GRACE_MS - (Date.now() - gone[p.lid])) / 1000))}s`
        : 'left'}</span>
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
            {!isBot && <span className="live-sub">{(one && props.subtitles?.[one.lid]) ?? Object.values(props.subtitles ?? {})[0] ?? ''}</span>}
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
                <span className="live-name">{p.lid === lobbyId ? 'You' : nameOf(p)}{p.lid !== lobbyId && props.subtitles?.[p.lid] && <span className="live-sub"> {props.subtitles[p.lid]}</span>}</span>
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

function LiveEnd({ matchId, total, others, oppLeft, againLabel, onAgain, onExit }: {
  matchId: string; total: number; others: { name: string; total: number }[]; oppLeft?: boolean; againLabel?: string; onAgain: () => void; onExit?: () => void;
}) {
  const [res, setRes] = useState<FinishResult | null>(null);
  useEffect(() => {
    // Record the match on the leaderboard under the saved name (server also moves the trophy rating).
    finishMatch(matchId, playerName()).then((r) => setRes(r as FinishResult)).catch(() => {});
  }, [matchId]);
  const delta = res?.ratingBefore != null && res.ratingAfter != null ? res.ratingAfter - res.ratingBefore : null;

  const best = Math.max(0, ...others.map((o) => o.total));
  const place = 1 + others.filter((o) => o.total > total).length;
  const verdict = oppLeft ? 'Opponent left. You win!'
    : !others.length ? 'Match over'
    : others.length === 1 ? (total > best ? 'You win!' : total < best ? 'You lose' : 'Draw')
      : place === 1 ? (others.some((o) => o.total === total) ? 'Tied for 1st!' : 'You win!') : `#${place} of ${others.length + 1}`;
  const rows = [{ name: 'You', total, me: true }, ...others.map((o) => ({ ...o, me: false }))].sort((a, b) => b.total - a.total);
  return (
    <div className="screen center">
      <Mascot state={oppLeft || (others.length && place === 1) ? 'sad' : 'smug'} size={140} />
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
