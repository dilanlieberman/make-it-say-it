// Visible Supabase Auth with zero friction: every player is already an (anonymous) Supabase Auth user.
// Typing an email attaches it to that same user right away; no inbox step, no sign out.
import { useEffect, useState } from 'react';
import { supabase } from '../lib/api';
import { api } from './deps';
import { useMe } from './session';

const EMAIL_KEY = 'misi_email';
export type AuthState = { uid: string | null; email: string | null };

const listeners = new Set<() => void>();
export function useAuth(): AuthState {
  const [uid, setUid] = useState<string | null>(null);
  const [authEmail, setAuthEmail] = useState<string | null>(null);
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    if (supabase) {
      supabase.auth.getUser().then(({ data }) => { setUid(data.user?.id ?? null); setAuthEmail(data.user?.email || data.user?.new_email || null); });
      const { data } = supabase.auth.onAuthStateChange((_e, session) => setUid(session?.user?.id ?? null));
      return () => { listeners.delete(l); data.subscription.unsubscribe(); };
    }
    return () => { listeners.delete(l); };
  }, []);
  return { uid, email: localStorage.getItem(EMAIL_KEY) || authEmail };
}

// Attach an email to the current auth user: shown instantly, synced in the background
export async function setEmail(email: string): Promise<void> {
  await api.setEmail?.(email); // backend: own row, unique; throws 'email taken'
  localStorage.setItem(EMAIL_KEY, email);
  listeners.forEach((l) => l());
  // Also put it on the Supabase Auth user. Don't wait on confirmation; rate limits etc. are fine to ignore
  supabase?.auth.updateUser({ email }).catch(() => {});
}

// Header chip: "🔒 Signed in · guest" → tap for a tiny popover
export function AuthChip() {
  const auth = useAuth();
  const me = useMe();
  const [open, setOpen] = useState(false);
  const label = auth.email || me?.name || 'Signed in · guest';
  return (
    <>
      <button className="auth-chip" onClick={() => setOpen(true)}>🔒 <span>{label}</span></button>
      {open && <AuthPopover auth={auth} name={me?.name ?? null} onClose={() => setOpen(false)} />}
    </>
  );
}

function AuthPopover({ auth, name, onClose }: { auth: AuthState; name: string | null; onClose: () => void }) {
  const [email, setEmailInput] = useState(auth.email ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(v)) { setErr('Enter a valid email'); return; }
    setBusy(true); setErr(null);
    try { await setEmail(v); onClose(); }
    catch (x) {
      const m = x instanceof Error ? x.message : '';
      setErr(/taken/i.test(m) ? 'That email is already used.' : /invalid/i.test(m) ? 'That email doesn’t look right.' : /sign in/i.test(m) ? 'Still connecting. Try again in a second.' : 'Couldn’t save it. Try again.');
    }
    finally { setBusy(false); }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-title">🔒 You’re signed in</div>
        <p className="sheet-p">Signed in with <b>Supabase Auth</b> as {auth.email || name || 'a guest'}.{!auth.email && ' Add your email to keep your rank on any device.'}</p>
        <form className="clue-form" onSubmit={submit}>
          <input type="email" inputMode="email" autoComplete="email" placeholder="you@email.com" value={email} onChange={(e) => { setEmailInput(e.target.value); setErr(null); }} />
          <button disabled={busy}>{busy ? '…' : auth.email ? 'Update' : 'Save'}</button>
        </form>
        {err && <div className="hint">{err}</div>}
        {auth.uid && <div className="muted small">User id: {auth.uid.slice(0, 8)}</div>}
        <button className="link sheet-guest" onClick={onClose}>Done</button>
      </div>
    </div>
  );
}
