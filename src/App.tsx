import { Game } from './game/Game';
import { Home } from './game/Home';
import { Leaderboard } from './game/Leaderboard';
import { useEffect, useState } from 'react';
import { LiveMatch } from './live';
import { startSession, useMe, usePresence } from './game/session';
import { SITE_HOST } from './game/site';
import { QR } from './game/QR';

// ?screen=1 → projector leaderboard; ?board=1 → board tab; ?live=1 → live 1v1; ?play=1 → straight into a battle
const params = new URLSearchParams(location.search);
type View = 'home' | 'game' | 'board' | 'live';

function HeaderStatus() {
  const me = useMe();
  const online = usePresence();
  return (
    <div className="status">
      {online !== null && <span className="online">● {online} playing now</span>}
      {me?.name && <span className="me-name">Signed in as <b>{me.name}</b></span>}
    </div>
  );
}

const initialView: View = params.get('live') ? 'live' : params.get('board') ? 'board' : params.get('play') ? 'game' : 'home';

export default function App() {
  useEffect(() => { startSession(); }, []); // Auth: anonymous sign-in on load
  const [view, setView] = useState<View>(initialView);
  const [matchKey, setMatchKey] = useState(0); // bump = fresh match

  if (params.get('screen')) {
    return (
      <div className="projector">
        <div className="brand big">Make It <span>Say It</span></div>
        <HeaderStatus />
        <div className="projector-grid">
          <Leaderboard big limit={10} />
          <div className="projector-qr">
            <QR size={360} />
            <div className="qr-caption">Scan to play now</div>
          </div>
        </div>
        <div className="cta">Play at <b>{SITE_HOST}</b></div>
      </div>
    );
  }

  const battle = () => { setMatchKey((k) => k + 1); setView('game'); };
  const home = () => setView('home');

  return (
    <div className="app">
      <nav className="top">
        <div>
          <div className="brand" onClick={home}>Make It <span>Say It</span></div>
          <HeaderStatus />
        </div>
        {view === 'game' && <button className="link" onClick={home} aria-label="Quit to home">✕</button>}
      </nav>
      {view === 'home' && <Home onBattle={battle} onLive={() => setView('live')} />}
      {view === 'game' && <Game key={matchKey} onHome={home} onLive={() => setView('live')} />}
      {view === 'board' && <div className="screen"><Leaderboard /></div>}
      {view === 'live' && <LiveMatch onExit={home} />}
      {view !== 'game' && view !== 'live' && (
        <nav className="tabs">
          <button className={view === 'board' ? 'on' : ''} onClick={() => setView('board')}><span>🏆</span>Board</button>
          <button className={`tab-battle ${view === 'home' ? 'on' : ''}`} onClick={view === 'home' ? battle : home}><span>⚔️</span>Battle</button>
          <button onClick={() => setView('live')}><span>🔴</span>Live</button>
        </nav>
      )}
    </div>
  );
}
