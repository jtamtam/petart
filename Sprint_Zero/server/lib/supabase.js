// Server-side Supabase client using the secret key.
// RLS is on with no policies, so only this key can read/write the PetArt tables and bucket.
// It never leaves the server.
const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

module.exports = { supabase };
