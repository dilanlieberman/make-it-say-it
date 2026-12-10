import { useEffect, useState } from 'react';
import { supabase } from '../lib/api';
import { api, type FeedEvent } from './deps';
import { useAuth } from './auth';
import { useMe, usePresence } from './session';
import { loadTelemetry } from './telemetry';
import { rarityInfo } from './Rarity';

// Judge-facing proof that every Supabase piece is live right now
export function SupabasePanel({ big }: { big?: boolean }) {
  const auth = useAuth();
  const me = useMe();
  const online = usePresence();
  const t = loadTelemetry();
  const [players, setPlayers] = useState<number | null>(null);
  const [feed, setFeed] = useState<FeedEvent | null>(null);

  useEffect(() => {
    // Postgres: live row count from the leaderboard view
    supabase?.from('misi_leaderboard').select('name', { count: 'exact', head: true })
      .then(({ count }) => setPlayers(count ?? null), () => {});
    return api.subscribeFeed?.((e) => setFeed(e));
  }, []);

  const rows: { name: string; ok: boolean; value: React.ReactNode }[] = [
    { name: 'Postgres', ok: players != null, value: players != null ? `${players} players ranked` : 'connecting…' },
    { name: 'Auth', ok: !!auth.uid, value: auth.uid ? `Signed in as ${auth.email || me?.name || 'guest'}` : 'connecting…' },
    { name: 'Storage', ok: !!t.cardUrl, value: t.cardUrl ? <span className="sp-card"><img src={t.cardUrl} alt="" />your latest card</span> : 'finish a match to save a card' },
    { name: 'Edge Functions', ok: t.askMs != null, value: t.askMs != null ? `mascot replied in ${t.askMs} ms` : 'ask a clue to see it' },
    { name: 'Vector', ok: t.rarity != null, value: t.rarity != null ? `last clue: ${rarityInfo(t.rarity).label}${t.similar != null ? ` · ${t.similar} similar` : ''}` : 'ask a clue to see it' },
    { name: 'Realtime', ok: online != null, value: online != null ? <>{online} online{feed && <> · {feed.name} just landed {feed.target}</>}</> : 'connecting…' },
  ];

  return (
    <div className={`sp ${big ? 'sp-big' : ''}`}>
      <div className="sp-title">⚡ Built on <span>Supabase</span></div>
      {rows.map((r) => (
        <div key={r.name} className="sp-row">
          <span className={`sp-dot ${r.ok ? 'on' : ''}`} />
          <b>{r.name}</b>
          <span className="sp-val">{r.value}</span>
        </div>
      ))}
    </div>
  );
}
