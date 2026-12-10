import { Game } from './game/Game';
import { Leaderboard } from './game/Leaderboard';
import { useState } from 'react';

// ?screen=1 → full-screen leaderboard for the projector; ?board=1 → leaderboard page
const params = new URLSearchParams(location.search);

export default function App() {
  const [view, setView] = useState<'game' | 'board'>(params.get('board') ? 'board' : 'game');
  if (params.get('screen')) {
    return (
      <div className="projector">
        <div className="brand big">Make It <span>Say It</span></div>
        <Leaderboard big limit={10} />
        <div className="muted cta">Play on your phone: {location.host}</div>
      </div>
    );
  }
  return (
    <div className="app">
      <nav className="top">
        <div className="brand" onClick={() => setView('game')}>Make It <span>Say It</span></div>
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
