// Holds the Supabase session for the whole app.
// `loading` stays true until the first session check finishes (no flicker).
// Sign-up goes through our API; log-in, log-out and resend go through supabase-js.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { callbackUrl, supabase } from '@/supabase.js';
import { createApi, resetGuestId } from '@/api/client.js';

const SessionContext = createContext(null);

// Moves this browser's guest portraits into the account. Failing is fine: it runs again next log-in.
export async function claimGuestHistory(token) {
  try {
    await createApi(token).claim();
  } catch {
    // Stay signed in quietly.
  }
}

export function SessionProvider({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState(null); // { id, email, is_admin, tier } from GET /api/me

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => sub.subscription.unsubscribe();
  }, []);

  const accessToken = session?.access_token || null;

  const signOut = useCallback(async () => {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    } catch {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    }
    resetGuestId();
    setSession(null);
    setMe(null);
  }, []);

  // Who we are, for the Admin link. A 401 means the session is dead, so end it locally.
  useEffect(() => {
    if (!accessToken) {
      setMe(null);
      return undefined;
    }
    let active = true;
    createApi(accessToken)
      .me()
      .then((d) => active && setMe(d.user))
      .catch((err) => {
        if (!active) return;
        setMe(null);
        if (err.status === 401) signOut();
      });
    return () => {
      active = false;
    };
  }, [accessToken, signOut]);

  // Throws the Supabase error so the page can word it.
  const signIn = useCallback(async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    await claimGuestHistory(data.session.access_token);
    return data;
  }, []);

  // Our API checks the email rules, then Supabase sends the confirmation email.
  const signUp = useCallback((email, password) => createApi(null).signup(email, password), []);

  const resendConfirmation = useCallback(async (email) => {
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: callbackUrl() },
    });
    if (error) throw error;
  }, []);

  const value = useMemo(
    () => ({ session, user: session?.user || null, accessToken, me, loading, signUp, signIn, signOut, resendConfirmation }),
    [session, accessToken, me, loading, signUp, signIn, signOut, resendConfirmation],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
