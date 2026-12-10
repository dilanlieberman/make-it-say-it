import { useEffect, useState } from 'react';
import { MascotView } from './MascotView';
import { loadStats } from './stats';
import { useMe, usePresence } from './session';
import { QR } from './QR';
import { api, type RowExtra } from './deps';
import type { LeaderboardRow } from '../types';

// Home: fits one phone screen. What it is → why care → rules → who to beat → one giant challenge button.
const RULES = [
  { ico: '×3', text: <>Land it on your <b>first clue</b> for triple points</> },
  { ico: '💎', text: <>Be <b>original</b>: rare clues score more</> },
  { ico: '✂️', text: <><b>Fewer words</b>, more points</> },
  { ico: '🚫', text: <>Never say the word. <b>False clues</b> score 0</> },
];

export function Home({ onBattle, onLive, onBoard }: { onBattle: () => void; onLive: () => void; onBoard: () => void }) {
  const stats = loadStats();
  const me = useMe();
  const online = usePresence();
  const name = me?.name || localStorage.getItem('missName');
  const [leader, setLeader] = useState<(LeaderboardRow & RowExtra) | null>(null);

  // The player to beat: current #1 on the board
  useEffect(() => {
    api.getLeaderboard(1).then((r) => setLeader((r[0] as LeaderboardRow & RowExtra) ?? null)).catch(() => {});
  }, []);
  const leaderScore = leader ? (leader.rating != null ? `🏆 ${leader.rating.toLocaleString()}` : `${leader.total.toLocaleString()} pts`) : null;
  const myScore = stats.rating != null ? `🏆 ${stats.rating.toLocaleString()}` : `${stats.total.toLocaleString()} pts`;

  return (
    <div className="home2">
      <header className="h2-top">
        <div>
          <div className="brand">Make It <span>Say It</span></div>
          {online !== null && <div className="online small">● {online} playing now</div>}
        </div>
        <div className="h2-me">
          <b>{name || 'You'}</b>
          <span>{myScore}{stats.rank ? ` · #${stats.rank}` : ''}</span>
        </div>
      </header>

      <section className="h2-hero">
        <h1>Make the AI say the word.</h1>
        <p>You give a clue. It answers in <b>one word</b>, and it <b>dodges vague clues</b> on purpose.</p>
      </section>

      <section className="h2-mascot">
        <MascotView state="idle" size={66} />
        <div className="h2-bubble">{stats.matches ? 'Back for more? I’m ready.' : 'Bet you can’t make me say it.'}</div>
      </section>

      <ul className="h2-rules">
        {RULES.map((r, i) => <li key={i}><span className="h2-ico">{r.ico}</span><span>{r.text}</span></li>)}
      </ul>

      <section className="h2-stakes">
        {leader ? <>#1 right now: <b>{leader.name}</b> {leaderScore}. <span className="g">Beat it.</span></> : <>The board is empty. <span className="g">Be #1.</span></>}
      </section>

      <button className="h2-cta" onClick={onBattle}>
        <span className="h2-cta-main">Beat the AI</span>
        <span className="h2-cta-sub">3 words · 30s each · win trophies</span>
      </button>

      <div className="h2-row">
        <button className="h2-mini" onClick={onLive}>⚔️ Live 1v1</button>
        <button className="h2-mini" onClick={onBoard}>🏆 Board</button>
        <div className="h2-qr" title="Friends scan to play"><QR size={52} /><span>Scan<br />to play</span></div>
      </div>
    </div>
  );
}
