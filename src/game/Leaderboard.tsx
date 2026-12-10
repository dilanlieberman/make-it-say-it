import { useEffect, useState } from 'react';
import type { LeaderboardRow } from '../types';
import { api, type FeedEvent, type RowExtra } from './deps';
import { rarityInfo } from './Rarity';

type Row = LeaderboardRow & RowExtra;

export function Leaderboard({ highlight, highlightRank, big, limit = 10 }: { highlight?: string; highlightRank?: number; big?: boolean; limit?: number }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [flash, setFlash] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = () => api.getLeaderboard(limit).then((r) => alive && setRows(r as Row[])).catch(() => alive && setRows([]));
    load();
    // Realtime: reload on every change; fall back to polling if not wired yet
    const unsub = api.subscribeLeaderboard?.(() => { load(); setFlash((f) => f + 1); });
    const id = !unsub && big ? setInterval(load, 5000) : undefined;
    return () => { alive = false; unsub?.(); if (id) clearInterval(id); };
  }, [big, limit]);

  return (
    <div className={`board ${big ? 'board-big' : ''}`}>
      <h2>Leaderboard {api.subscribeLeaderboard && <span className="live-dot" key={flash}>● live</span>}</h2>
      {!rows ? <p className="muted">Loading…</p> : rows.length === 0 ? <p className="muted">No scores yet. Be first.</p> : (
        <ol>
          {rows.map((r, i) => (
            <li key={i} className={r.name === highlight || i + 1 === highlightRank ? 'me' : ''}>
              <span className="pos">{i + 1}</span>
              {r.cardUrl ? <img className="thumb" src={r.cardUrl} alt="" loading="lazy" /> : <span className="thumb" />}
              <span className="name">{r.name}{(r.ratingTier ?? r.tier) && <small className={`row-tier tier-${(r.ratingTier ?? r.tier)!.toLowerCase()}`}>{r.ratingTier ?? r.tier}</small>}</span>
              <span className="pts">{r.rating != null ? `🏆 ${r.rating.toLocaleString()}` : r.total}</span>
            </li>
          ))}
        </ol>
      )}
      <LiveFeed big={big} />
    </div>
  );
}

// Realtime feed of clues landing right now
export function LiveFeed({ big }: { big?: boolean }) {
  const [events, setEvents] = useState<(FeedEvent & { k: number })[]>([]);
  useEffect(() => {
    let k = 0;
    return api.subscribeFeed?.((e) => setEvents((ev) => [{ ...e, k: k++ }, ...ev].slice(0, big ? 6 : 4)));
  }, [big]);
  if (!api.subscribeFeed) return null;
  return (
    <div className="feed">
      <h2>Landing now</h2>
      {events.length === 0 ? <p className="muted small">Waiting for the next hit…</p> : (
        <ul>
          {events.map((e) => (
            <li key={e.k}><b>{e.name}</b> made it say <span className="g">{e.target}</span> with “{e.clue}” <span className="small">{rarityInfo(e.rarity).icon}</span></li>
          ))}
        </ul>
      )}
    </div>
  );
}
