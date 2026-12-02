// The single Supabase browser client. Uses the publishable key only.
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const supabaseConfigured = Boolean(url && key);

// Captured before the client reads and clears the confirmation link's hash,
// so /auth/callback can still see an error such as otp_expired.
export const landingUrl = { path: window.location.pathname, search: window.location.search, hash: window.location.hash };

// Implicit flow: the confirmation link signs the person in on whichever device opens it.
export const supabase = supabaseConfigured
  ? createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' },
    })
  : null;

export const callbackUrl = () => `${window.location.origin}/auth/callback`;
