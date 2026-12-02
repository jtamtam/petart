// Prints a confirmation link for an account that signed up but hasn't confirmed yet, so QA can
// confirm it without reading an inbox. Opening the link confirms the email and lands on
// {CLIENT_URL}/auth/callback signed in. No email is sent.
// Usage: node tests/confirm-link.mjs <email>
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
require('../env');
const { supabase } = require('../lib/supabase');

const email = (process.argv[2] || '').trim().toLowerCase();
if (!email) {
  console.error('Usage: node tests/confirm-link.mjs <email>');
  process.exit(1);
}
const redirectTo = `${process.env.CLIENT_URL}/auth/callback`;

// Never create an account here: the email must already have signed up.
const normalized = await supabase.rpc('normalize_email', { addr: email });
const exists = await supabase.rpc('email_account_exists', { normalized: normalized.data });
if (exists.error || exists.data !== true) {
  console.error(`No account found for ${email}. Sign up first.`);
  process.exit(1);
}

// A "signup" link confirms an unconfirmed account; a magic link also confirms it if that fails.
// No password is sent, so the account's password is never touched.
let result = await supabase.auth.admin.generateLink({ type: 'signup', email, options: { redirectTo } });
if (result.error) result = await supabase.auth.admin.generateLink({ type: 'magiclink', email, options: { redirectTo } });
if (result.error) {
  console.error(`Could not make a link for ${email}: ${result.error.message}`);
  process.exit(1);
}
console.log(result.data.properties.action_link);
