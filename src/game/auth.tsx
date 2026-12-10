// Visible Supabase Auth: magic-link sign-in that upgrades the silent anonymous user (same uid, so rating/history carry over)
import { useEffect, useState } from 'react';
import { supabase } from '../lib/api';
import { SITE_URL } from './site';

export type AuthState = { uid: string | null; email: string | null; anon: boolean; pendingEmail: string | null };

const read = (u: { id: string; email?: string | null; is_anonymous?: boolean; new_email?: string | null } | null | undefined): AuthState => ({
  uid: u?.id ?? null,
  email: u?.email || null,
  anon: !u || !!u.is_anonymous || !u.email,
  pendingEmail: u?.new_email ?? null,
});

export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>({ uid: null, email: null, anon: true, pendingEmail: null });
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => setState(read(data.user)));
    // Fires on the magic-link redirect back (token in URL) and on sign-out
    const { data } = supabase.auth.onAuthStateChange((_e, session) => setState(read(session?.user)));
    return () => data.subscription.unsubscribe();
  }, []);
  return state;
}

export async function sendMagicLink(email: string): Promise<void> {
  if (!supabase) throw new Error('Sign-in is offline right now');
  const { data } = await supabase.auth.getUser();
  if (data.user?.is_anonymous) {
    // Attach the email to the current anonymous user: same uid, so trophies and history are kept
    const { error } = await supabase.auth.updateUser({ email }, { emailRedirectTo: SITE_URL });
    if (error) throw error;
  } else {
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: SITE_URL } });
    if (error) throw error;
  }
}

export async function signOut() {
  await supabase?.auth.signOut();
  location.href = location.pathname; // fresh start; a new guest session is created on load
}

export function AuthSheet({ auth, onClose }: { auth: AuthState; onClose: () => void }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(v)) { setErr('Enter a valid email'); return; }
    setBusy(true); setErr(null);
    try { await sendMagicLink(v); setSent(true); }
    catch (x) { setErr(x instanceof Error ? x.message : 'Couldn’t send the link. Try again.'); }
    finally { setBusy(false); }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        {!auth.anon ? (
          <>
            <div className="sheet-title">🔒 Signed in</div>
            <p className="sheet-p">{auth.email}<br /><span className="muted small">Your trophies are saved to this account.</span></p>
            <button className="ghost sheet-btn" onClick={signOut}>Sign out</button>
          </>
        ) : sent ? (
          <>
            <div className="sheet-title">Check your email ✉️</div>
            <p className="sheet-p">We sent a sign-in link to <b>{email}</b>. Tap it on this phone and you’re in, trophies and all.</p>
            <button className="primary sheet-btn" onClick={onClose}>Keep playing</button>
          </>
        ) : (
          <>
            <div className="sheet-title">Save your trophies</div>
            <p className="sheet-p">You’re playing as a guest. Sign in with a magic link to keep your rating on any device.</p>
            <form className="clue-form" onSubmit={submit}>
              <input type="email" inputMode="email" autoComplete="email" placeholder="you@email.com" value={email} onChange={(e) => { setEmail(e.target.value); setErr(null); }} autoFocus />
              <button disabled={busy}>{busy ? '…' : 'Send'}</button>
            </form>
            {err && <div className="hint">{err}</div>}
            <button className="link sheet-guest" onClick={onClose}>Keep playing as guest</button>
          </>
        )}
      </div>
    </div>
  );
}
