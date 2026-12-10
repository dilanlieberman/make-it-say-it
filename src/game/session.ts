// Auth + presence shared by header and end screen (tiny store, no library)
import { useEffect, useState } from 'react';
import { api } from './deps';
import { useLobby } from '../live';

type Me = { uid: string; name: string | null } | null;
let me: Me = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

let started = false;
export function startSession() {
  if (started) return;
  started = true;
  api.signIn?.().then((m) => { me = m; emit(); }).catch(() => { /* play anonymous-local */ });
}

export function setMyName(name: string) {
  me = { uid: me?.uid ?? '', name };
  emit();
}

export function useMe(): Me {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  return me;
}

// Presence comes from E's lobby (Supabase Realtime presence)
export function usePresence(): number | null {
  const lobby = useLobby();
  return lobby.connected ? lobby.online : null;
}
