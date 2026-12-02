// POST /api/auth/signup - check the email rules, then let Supabase create the account and send
// the confirmation email. Log-in, log-out and sessions stay in the browser (supabase-js).
const express = require('express');
const { createClient } = require('@supabase/supabase-js');
const { supabase } = require('../lib/supabase');
const { ApiError } = require('../lib/errors');
const { guestIdFrom } = require('../lib/auth');
const { isValidEmail, isDisposable } = require('../lib/emailRules');

const router = express.Router();

// A publishable-key client for sign-up only: no stored session, implicit flow, so the
// confirmation link signs the person in on whichever device opens it.
const publicAuth = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, flowType: 'implicit' },
});

const taken = () => new ApiError(409, 'email_taken', 'An account with this email already exists.', { field: 'email' });

function validate(body) {
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const fields = {};
  if (!isValidEmail(email)) fields.email = 'Enter a valid email address';
  if (password.length < 8) fields.password = 'Password must be at least 8 characters';
  else if (password.length > 72) fields.password = 'Password must be at most 72 characters';
  if (Object.keys(fields).length) throw new ApiError(400, 'validation_error', 'Please fix the highlighted fields.', { fields });
  return { email, password };
}

async function accountExists(email) {
  const normalised = await supabase.rpc('normalize_email', { addr: email });
  if (normalised.error) throw new Error(normalised.error.message);
  const exists = await supabase.rpc('email_account_exists', { normalized: normalised.data });
  if (exists.error) throw new Error(exists.error.message);
  return exists.data === true;
}

router.post('/auth/signup', async (req, res) => {
  const { email, password } = validate(req.body || {});

  if (isDisposable(email)) {
    throw new ApiError(400, 'disposable_email', "Please use a permanent email address — we don't accept temporary inboxes.", { field: 'email' });
  }
  if (await accountExists(email)) throw taken();

  const guestId = guestIdFrom(req);
  const { data, error } = await publicAuth.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${process.env.CLIENT_URL}/auth/callback`,
      data: guestId ? { guest_id: guestId } : {},
    },
  });

  if (error) {
    console.error(`Sign-up failed (${error.code || error.status}):`, error.message);
    if (error.code === 'over_email_send_rate_limit' || error.status === 429) {
      throw new ApiError(429, 'email_rate_limited', "We can't send more emails right now. Please try again in an hour.");
    }
    if (error.code === 'user_already_exists' || error.code === 'email_exists') throw taken();
    throw new ApiError(502, 'email_not_sent', "We couldn't send the confirmation email. Please try again later.");
  }
  // Supabase answers an existing confirmed address with a user that has no identities.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) throw taken();

  res.status(201).json({ status: 'confirmation_sent', email });
});

module.exports = router;
