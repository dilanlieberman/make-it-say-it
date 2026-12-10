import { useEffect, useState } from 'react';
import { MascotView } from './MascotView';
import { loadStats } from './stats';
import { useMe, usePresence } from './session';
import { QR } from './QR';
import { AuthSheet, useAuth } from './auth';
import { SupabasePanel } from './SupabasePanel';
import { api, type RowExtra } from './deps';
import type { LeaderboardRow } from '../types';

// Clash-style home that fills exactly one phone screen: stat bars → pitch → big mascot (flexes) → rule tiles → #1 banner → giant button
const RULES = [
  { ico: '×3', title: 'First try', sub: 'triple points' },
  { ico: '💎', title: 'Be rare', sub: 'nobody else said it' },
  { ico: '✂️', title: 'Be short', sub: 'fewer words win' },
  { ico: '🚫', title: 'Don’t say it', sub: 'false clue = 0' },
];

// Mascot grows to use spare screen height (small phones ~90px, tall phones ~190px)
function useMascotSize() {
  const calc = () => Math.round(Math.max(76, Math.min(180, window.innerHeight * 0.145)));
  const [size, setSize] = useState(calc);
  useEffect(() => {
    const on = () => setSize(calc());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return size;
}

export function Home({ onBattle, onLive, onBoard, onRoom }: { onBattle: () => void; onLive: () => void; onBoard: () => void; onRoom?: () => void }) {
  const stats = loadStats();
  const me = useMe();
  const online = usePresence();
  const mascotSize = useMascotSize();
  const name = me?.name || localStorage.getItem('missName');
  const auth = useAuth();
  const [sheet, setSheet] = useState(false);
  const [stack, setStack] = useState(false);
  const [leader, setLeader] = useState<(LeaderboardRow & RowExtra) | null>(null);

  // The player to beat: current #1 on the board
  useEffect(() => {
    api.getLeaderboard(1).then((r) => setLeader((r[0] as LeaderboardRow & RowExtra) ?? null)).catch(() => {});
  }, []);
  const leaderScore = leader ? (leader.rating != null ? `🏆 ${leader.rating.toLocaleString()}` : `${leader.total.toLocaleString()}`) : null;

  return (
    <div className="home3">
      {sheet && <AuthSheet auth={auth} onClose={() => setSheet(false)} />}
      {stack && <div className="sheet-backdrop" onClick={() => setStack(false)}><div className="sheet" onClick={(e) => e.stopPropagation()}><SupabasePanel /><button className="primary sheet-btn" onClick={() => setStack(false)}>Back to the game</button></div></div>}
      <div className="h3-bars">
        <div className="stat"><span className="stat-ico">🏆</span><b>{(stats.rating ?? stats.total).toLocaleString()}</b></div>
        <div className="stat"><span className="stat-ico">⚡</span><b>{stats.best}</b><small>best</small></div>
        <div className="stat"><span className="stat-ico">#</span><b>{stats.rank ?? '–'}</b><small>rank</small></div>
      </div>

      <div className="h3-id">
        <div>
          <div className="h3-name">{!auth.anon && <span className="lock" title="Signed in">🔒</span>}{name || (!auth.anon && auth.email?.split('@')[0]) || 'New player'}</div>
          {online !== null && <div className="online small">● {online} playing now</div>}
        </div>
        <div className="h3-actions">
          <button className={`h3-auth ${auth.anon ? '' : 'in'}`} onClick={() => setSheet(true)}>{auth.anon ? 'Sign in' : '🔒 Account'}</button>
          <button className="h3-board" onClick={onBoard} aria-label="Leaderboard">🏆</button>
        </div>
      </div>

      <div className="h3-hero">
        <h1>Make the AI <span>say the word</span></h1>
        <p>Give a clue. It answers in one word. <b>Vague? It dodges.</b></p>
      </div>

      <div className="h3-arena" onClick={onBattle}>
        <div className="h3-bubble">{stats.matches ? 'Back for more?' : 'Bet you can’t make me say it.'}</div>
        <MascotView state="idle" size={mascotSize} />
      </div>

      <div className="h3-rules">
        {RULES.map((r) => (
          <div key={r.title} className="h3-rule">
            <span className="h3-ico">{r.ico}</span>
            <span><b>{r.title}</b><small>{r.sub}</small></span>
          </div>
        ))}
      </div>

      <div className="h3-ribbon">
        {leader ? <>#1 <b>{leader.name}</b> {leaderScore} · <span>beat them</span></> : <>Board’s empty · <span>be #1</span></>}
      </div>

      <button className="h3-cta" onClick={onBattle}>
        Beat the AI
        <small>3 words · 30s each · win trophies</small>
      </button>

      <div className="h3-foot">
        <button className="h3-live" onClick={onLive}>⚔️ Live 1v1</button>
        {onRoom && <button className="h3-room" onClick={onRoom}>🏠 Host a room</button>}
        <div className="h3-qr" title="Friends scan to play"><QR size={46} /></div>
      </div>
      <button className="h3-stack" onClick={() => setStack(true)}>⚡ Built on Supabase · <span>●</span> Postgres · Auth · Storage · Edge · Vector · Realtime</button>
    </div>
  );
}
