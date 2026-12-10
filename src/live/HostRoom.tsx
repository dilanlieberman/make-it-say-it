// Private rooms (owner: live session). <HostRoom /> with no code = host a room: short code,
// QR for ?room=CODE, who has joined, Start. With a code = join that room.
// Realtime: presence on `misi-room:CODE` for the member list, broadcast 'start' with the
// host's target ids; everyone then plays the same 3 targets via LiveGame on a per-game channel.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import QRCode from 'qrcode';
import { startMatch, supabase } from '../lib/api';
import { Mascot } from '../mascot/Mascot';
import { SITE_URL } from '../game/site';
import type { Target } from '../types';
import { lobbyId, myProfile, playerName } from './identity';
import { LiveGame } from './LiveMatch';
import './live.css';

const CODE_LEN = 4;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I/O, easy to read out loud
const newCode = () => Array.from({ length: CODE_LEN }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');

type Member = { lid: string; name: string; host: boolean; at: number; rating?: number; tier?: string };
type Game = { id: string; matchId: string; targets: Target[] };

// startMatch(name, targetIds): the backend gives every guest the host's targets.
const startWith = startMatch as (name: string, targetIds?: string[]) => Promise<{ matchId: string; targets: Target[] }>;

export function HostRoom({ code: given, onExit }: { code?: string; onExit: () => void }) {
  const isHost = !given;
  const code = useMemo(() => (given ?? newCode()).toUpperCase().slice(0, 8), [given]);
  const link = `${SITE_URL}/?room=${code}`;

  const [members, setMembers] = useState<Member[]>([]);
  const [connected, setConnected] = useState(false);
  const [game, setGame] = useState<Game | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const [qr, setQr] = useState('');
  const chan = useRef<RealtimeChannel | null>(null);
  const gameRef = useRef<Game | null>(null);
  gameRef.current = game;

  useEffect(() => {
    QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0f0f0f', light: '#ffffff' } })
      .then(setQr).catch(() => setQr(''));
  }, [link]);

  useEffect(() => {
    if (!supabase) return;
    const c = supabase.channel(`misi-room:${code}`, { config: { presence: { key: lobbyId }, broadcast: { self: false } } });
    chan.current = c;
    const me: Member = { lid: lobbyId, name: playerName(), host: isHost, at: Date.now() };
    c.on('presence', { event: 'sync' }, () => {
      const list = Object.values(c.presenceState<Member>()).map((m) => m[m.length - 1]).filter((m) => m?.lid);
      setMembers(list.sort((a, b) => Number(b.host) - Number(a.host) || a.at - b.at));
    })
      .on('broadcast', { event: 'start' }, async ({ payload }) => {
        if (isHost || gameRef.current?.id === payload.id) return;
        try {
          const m = await startWith(playerName(), payload.targetIds);
          if (m.targets.map((t) => t.id).join() !== (payload.targetIds as string[]).join()) throw new Error('targets differ');
          setGame({ id: payload.id, matchId: m.matchId, targets: m.targets });
        } catch {
          setError("Couldn't join that game. Wait for the next one.");
        }
      })
      .subscribe((s) => {
        if (s === 'SUBSCRIBED') {
          setConnected(true);
          void c.track(me);
          // Then again with my claimed name + trophies once known.
          void myProfile().then((p) => { me.name = p.name; me.rating = p.rating; me.tier = p.tier; void c.track(me); });
        }
        if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') setConnected(false);
      });
    return () => { chan.current = null; void supabase!.removeChannel(c); };
  }, [code, isHost]);

  async function start() {
    if (starting) return;
    setStarting(true);
    setError('');
    try {
      const m = await startMatch(playerName());
      const id = crypto.randomUUID();
      await chan.current?.send({ type: 'broadcast', event: 'start', payload: { id, targetIds: m.targets.map((t) => t.id) } });
      setGame({ id, matchId: m.matchId, targets: m.targets });
    } catch {
      setError("Couldn't start. Try again.");
    } finally {
      setStarting(false);
    }
  }

  if (game) {
    const others = members.filter((m) => m.lid !== lobbyId);
    const names = Object.fromEntries(others.map((m) => [m.lid, m.name]));
    const subtitles = Object.fromEntries(others.filter((m) => m.rating != null).map((m) => [m.lid, `🏆 ${m.rating}`]));
    return (
      <LiveGame
        key={game.id}
        matchId={game.matchId}
        targets={game.targets}
        channel={`misi-room:${code}:${game.id}`}
        names={names}
        subtitles={subtitles}
        mode="room"
        againLabel="Back to room"
        onAgain={() => setGame(null)}
        onExit={onExit}
      />
    );
  }

  const others = members.filter((m) => m.lid !== lobbyId);
  return (
    <div className="screen center live-room">
      <div className="label">{isHost ? 'Your room' : 'Room'}</div>
      <div className="live-code">{code}</div>
      {qr && <div className="qr live-qr" dangerouslySetInnerHTML={{ __html: qr /* generated from our own URL */ }} />}
      <p className="muted small">{SITE_URL.replace(/^https?:\/\//, '')}/?room={code}</p>

      <ul className="live-members">
        {members.map((m) => (
          <li key={m.lid}>{m.lid === lobbyId ? 'You' : m.name}{m.rating != null && <span className="muted small"> 🏆 {m.rating}</span>}{m.host && <span className="live-tag dim"> host</span>}</li>
        ))}
        {!connected && <li className="muted">connecting…</li>}
      </ul>

      {error && <p className="live-tag gone">{error}</p>}
      {isHost ? (
        <button className="primary" disabled={!others.length || starting} onClick={start}>
          {starting ? 'Starting…' : others.length ? `Start (${members.length} players)` : 'Waiting for friends…'}
        </button>
      ) : (
        <div className="center"><Mascot state="idle" size={90} /><p className="muted">Waiting for the host to start…</p></div>
      )}
      <button className="live-link" onClick={onExit}>Leave room</button>
    </div>
  );
}
