// Live 1v1 identity (owner: live session).
// lobbyId = public, per-tab id used for presence + invites (never the real player id,
// because the backend accepts the player id as proof of identity when anon auth is off).
// playerId() mirrors api.ts: anon Supabase user if available, else the localStorage uuid.
import { supabase } from '../lib/api';

const PID_KEY = 'misi_player_id'; // same key api.ts uses
export const NAME_KEY = 'missName'; // same key the solo game uses

export const lobbyId: string = crypto.randomUUID();

export function playerName(): string {
  return localStorage.getItem(NAME_KEY) || 'Player';
}

let ready: Promise<string> | null = null;
export function playerId(): Promise<string> {
  if (!ready) {
    ready = (async () => {
      if (supabase) {
        const { data } = await supabase.auth.getSession();
        if (data.session) return data.session.user.id;
        const anon = await supabase.auth.signInAnonymously();
        if (anon.data.user) return anon.data.user.id;
      }
      let id = localStorage.getItem(PID_KEY);
      if (!id) { id = crypto.randomUUID(); localStorage.setItem(PID_KEY, id); }
      return id;
    })();
  }
  return ready;
}

// My profile for live screens: claimed username (else saved name), trophy rating and tier.
export interface Profile { name: string; rating: number; tier: string }
let profileP: Promise<Profile> | null = null;
export function myProfile(refresh = false): Promise<Profile> {
  if (!profileP || refresh) {
    profileP = (async () => {
      const fallback: Profile = { name: playerName(), rating: 1000, tier: 'Bronze' };
      if (!supabase) return fallback;
      const { data } = await supabase.from('misi_players').select('name, username, rating').eq('id', await playerId()).maybeSingle();
      const rating = typeof data?.rating === 'number' ? data.rating : fallback.rating;
      const { data: tier } = await supabase.rpc('misi_tier', { p_rating: rating });
      const t = typeof tier === 'string' ? tier : 'bronze';
      return { name: data?.username || (data?.name && data.name !== 'Player' ? data.name : '') || fallback.name, rating, tier: t[0].toUpperCase() + t.slice(1) };
    })().catch(() => ({ name: playerName(), rating: 1000, tier: 'Bronze' }));
  }
  return profileP;
}
