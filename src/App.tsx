import { Game } from './game/Game';
import { Leaderboard } from './game/Leaderboard';
import { useEffect, useState } from 'react';
import { LiveMatch } from './live';
import { startSession, useMe, usePresence } from './game/session';

// ?screen=1 → full-screen leaderboard for the projector; ?board=1 → leaderboard page
const params = new URLSearchParams(location.search);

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

export default function App() {
  useEffect(() => { startSession(); }, []); // Auth: anonymous sign-in on load
  const [view, setView] = useState<'game' | 'board'>(params.get('board') ? 'board' : 'game');
  if (params.get('live')) {
    return <LiveMatch onExit={() => { location.href = location.pathname; }} />;
  }
  if (params.get('screen')) {
    return (
      <div className="projector">
        <div className="brand big">Make It <span>Say It</span></div>
        <HeaderStatus />
        <Leaderboard big limit={10} />
        <div className="muted cta">Play on your phone: {location.host}</div>
      </div>
    );
  }
  return (
    <div className="app">
      <nav className="top">
        <div>
          <div className="brand" onClick={() => setView('game')}>Make It <span>Say It</span></div>
          <HeaderStatus />
        </div>
        <button className="link" onClick={() => setView(view === 'game' ? 'board' : 'game')}>
          {view === 'game' ? '🏆 Board' : '▶ Play'}
        </button>
      </nav>
      {/* Game stays mounted so peeking at the board doesn't reset the match */}
      <div style={{ display: view === 'game' ? 'contents' : 'none' }}><Game /></div>
      {view === 'board' && <div className="screen"><Leaderboard /></div>}
    </div>
  );
}
