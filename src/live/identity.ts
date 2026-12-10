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
