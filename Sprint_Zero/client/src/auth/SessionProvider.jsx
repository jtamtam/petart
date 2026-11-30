// Holds the Supabase session for the whole app.
// `loading` stays true until the first session check finishes (no flicker).
import { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '../supabase.js';
import { fetchMe } from '../api/client.js';

const SessionContext = createContext(null);

export function SessionProvider({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState(null); // { id, email, is_admin } from GET /api/me

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => sub.subscription.unsubscribe();
  }, []);

  const accessToken = session?.access_token || null;

  // Ask the API who we are (used for the Admin link). A 401 means the session is dead, so end it locally.
  useEffect(() => {
    if (!accessToken) { setMe(null); return; }
    let active = true;
    fetchMe(accessToken).then((d) => active && setMe(d.user)).catch((err) => {
      if (!active) return;
      setMe(null);
      if (err?.status === 401) signOut();
    });
    return () => { active = false; };
  }, [accessToken]);

  async function signUp(email, password) {
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) throw error;
    return data;
  }

  async function signIn(email, password) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  }

  // Always ends the local session, even if the network call fails.
  async function signOut() {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    } catch {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
      Object.keys(localStorage).filter((k) => k.startsWith('sb-')).forEach((k) => localStorage.removeItem(k));
    }
    setSession(null);
    setMe(null);
  }

  const value = { session, user: session?.user || null, accessToken, me, loading, signUp, signIn, signOut };
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
