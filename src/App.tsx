import { SHOW_LIVE } from './game/Home';
import { Game } from './game/Game';
import { api } from './game/deps';
import { Home } from './game/Home';
import { RulesCard, rulesSeen } from './game/RulesCard';
import { Leaderboard } from './game/Leaderboard';
import { useEffect, useState } from 'react';
import * as Live from './live';
import type { ComponentType } from 'react';
import { startSession, useMe, usePresence } from './game/session';
import { SITE_HOST } from './game/site';
import { QR } from './game/QR';
import { SupabasePanel } from './game/SupabasePanel';

// ?screen=1 → projector leaderboard; ?board=1 → board tab; ?live=1 → live 1v1; ?play=1 → straight into a battle
const params = new URLSearchParams(location.search);
type View = 'home' | 'rules' | 'game' | 'board' | 'live' | 'room';

// Private rooms come from session E (src/live). Until it exports HostRoom, the button shows a placeholder.
const HostRoom = (Live as unknown as { HostRoom?: ComponentType<{ code?: string; onExit: () => void }> }).HostRoom;
const roomCode = params.get('room') ?? undefined; // ?room=CODE joins a friend's room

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

const initialView: View = roomCode ? 'room' : params.get('live') ? (SHOW_LIVE ? 'live' : (rulesSeen() ? 'game' : 'rules')) : params.get('board') ? 'board' : params.get('play') ? (rulesSeen() ? 'game' : 'rules') : 'home';

export default function App() {
  useEffect(() => {
    startSession(); // Auth: anonymous sign-in in the background
    // Wake the Edge Function so the first clue is fast. warmup() returns void (fire-and-forget), so no .catch here
    try { void api.warmup?.(); } catch { /* never block the app */ }
  }, []);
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
            <SupabasePanel big />
          </div>
        </div>
        <div className="cta">Play at <b>{SITE_HOST}</b></div>
      </div>
    );
  }

  // First game ever → one-tap rules card first
  const battle = () => { setMatchKey((k) => k + 1); setView(rulesSeen() ? 'game' : 'rules'); };
  // Back home also drops ?room= / ?play= so a reload doesn't pull the player back in
  const home = () => {
    if (location.search && !params.get('screen')) history.replaceState(null, '', location.pathname);
    setView('home');
  };

  return (
    <div className="app">
      {view !== 'home' && view !== 'rules' && view !== 'room' && <nav className="top">
        <div>
          <div className="brand" onClick={home}>Make It <span>Say It</span></div>
          <HeaderStatus />
        </div>
        {view === 'game' && <button className="link" onClick={home} aria-label="Quit to home">✕</button>}
        {view === 'board' && <button className="link" onClick={home}>← Home</button>}
      </nav>}
      {view === 'home' && <Home onBattle={battle} onLive={() => setView('live')} onBoard={() => setView('board')} onRoom={HostRoom ? () => setView('room') : undefined} />}
      {view === 'room' && (HostRoom
        ? <HostRoom code={roomCode} onExit={home} />
        : <div className="screen center"><h2 className="h3-name">Private rooms are landing shortly</h2><p className="muted">Host a room, share the code, play your friends.</p><button className="primary" onClick={home}>Back</button></div>)}
      {view === 'rules' && <RulesCard onGo={() => setView('game')} />}
      {view === 'game' && <Game key={matchKey} onHome={home} onLive={() => setView('live')} />}
      {view === 'board' && <div className="screen"><Leaderboard /></div>}
      {view === 'live' && <Live.LiveMatch onExit={home} onSolo={battle} />}
    </div>
  );
}
