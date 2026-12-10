import { useEffect, useState } from 'react';
import type { LeaderboardRow } from '../types';
import { api } from './deps';

export function Leaderboard({ highlight, highlightRank, big, limit = 10 }: { highlight?: string; highlightRank?: number; big?: boolean; limit?: number }) {
  const [rows, setRows] = useState<LeaderboardRow[] | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => api.getLeaderboard(limit).then((r) => alive && setRows(r)).catch(() => alive && setRows([]));
    load();
    // Big screen refreshes itself every 5 s for the projector
    const id = big ? setInterval(load, 5000) : undefined;
    return () => { alive = false; if (id) clearInterval(id); };
  }, [big, limit]);

  return (
    <div className={`board ${big ? 'board-big' : ''}`}>
      <h2>Leaderboard</h2>
      {!rows ? <p className="muted">Loading…</p> : rows.length === 0 ? <p className="muted">No scores yet. Be first.</p> : (
        <ol>
          {rows.map((r, i) => (
            <li key={r.name + i} className={r.name === highlight || i + 1 === highlightRank ? 'me' : ''}>
              <span className="pos">{i + 1}</span>
              <span className="name">{r.name}</span>
              <span className="pts">{r.total}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
