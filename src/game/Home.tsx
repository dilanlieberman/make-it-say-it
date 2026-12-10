import { MascotView } from './MascotView';
import { loadStats } from './stats';
import { useMe } from './session';
import { QR } from './QR';

// One-tap home: stat bars, how-to-win tips, giant Battle button
const TIPS = [
  { big: '×3', text: 'First try', sub: 'Land it on clue 1. Then ×2, then ×1' },
  { big: '💎', text: 'Be rare', sub: 'Say what nobody else said' },
  { big: '✂️', text: 'Be short', sub: 'Fewer words, more points' },
  { big: '✅', text: 'Be true', sub: 'A false clue scores 0' },
];

export function Home({ onBattle, onLive }: { onBattle: () => void; onLive: () => void }) {
  const stats = loadStats();
  const me = useMe();
  const name = me?.name || localStorage.getItem('missName');

  return (
    <div className="screen home">
      <div className="statbar">
        {/* Rating once the trophy system lands, total points until then */}
        <div className="stat"><span className="stat-ico">🏆</span><b>{(stats.rating ?? stats.total).toLocaleString()}</b>{stats.rating == null && <small>pts</small>}</div>
        <div className="stat"><span className="stat-ico">⚡</span><b>{stats.best}</b><small>best</small></div>
        <div className="stat"><span className="stat-ico">#</span><b>{stats.rank ?? '–'}</b><small>rank</small></div>
      </div>

      <div className="player">
        <div>
          <div className="player-name">{name || 'New player'}</div>
          <div className="muted small">{stats.matches ? `${stats.matches} matches · ${stats.krillions} 💎` : 'Beat the mascot. Make it say the word.'}</div>
        </div>
      </div>

      <div className="home-mascot" onClick={onBattle}>
        <MascotView state="idle" line={stats.matches ? 'Back for more?' : 'Bet you can’t make me say it.'} size={130} />
      </div>

      <div className="tips">
        <div className="label">How to win big</div>
        <div className="tip-grid">{TIPS.map((t, i) => (
          <div key={i} className="tip">
            <span className="tip-big">{t.big}</span>
            <span className="tip-text">{t.text}<small>{t.sub}</small></span>
          </div>
        ))}</div>
      </div>

      <div className="friend-qr">
        <QR size={84} />
        <div><b>Challenge a friend</b><div className="muted small">Let them scan this to play</div></div>
      </div>

      <div className="battle-dock">
        <button className="battle" onClick={onBattle}>Battle</button>
        <button className="battle-sub" onClick={onLive}>⚔️ Live 1v1</button>
      </div>
    </div>
  );
}
