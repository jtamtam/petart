// GET  /api/health    - liveness check
// GET  /api/me        - the signed-in user, their tier, and whether to show the Admin link
// POST /api/me/claim  - move this browser's guest photos, portraits and orders into the account
// GET  /api/usage     - portraits left today, for users and guests
const express = require('express');
const { supabase } = require('../lib/supabase');
const { requireUser, userOrGuest, isAdminEmail, tierOf, guestIdFrom, guestCutoff } = require('../lib/auth');
const { UUID_V4 } = require('../lib/errors');
const rateLimit = require('../lib/rateLimit');

const router = express.Router();

router.get('/health', (req, res) => res.json({ ok: true }));

router.get('/me', requireUser, async (req, res) => {
  const { id, email } = req.caller;
  res.json({ user: { id, email, is_admin: isAdminEmail(email), tier: await tierOf(req.caller) } });
});

// v2Only: portraits move only if they are v2 rows (photo_id is not null).
async function claimTable(table, userId, guestIds, { recentOnly, v2Only = false }) {
  let query = supabase.from(table).update({ user_id: userId, guest_id: null })
    .in('guest_id', guestIds).is('user_id', null);
  if (recentOnly) query = query.gte('created_at', guestCutoff());
  if (v2Only) query = query.not('photo_id', 'is', null);
  const { data, error } = await query.select('id');
  if (error) throw new Error(error.message);
  return data.length;
}

router.post('/me/claim', requireUser, async (req, res) => {
  const { data, error } = await supabase.auth.admin.getUserById(req.caller.id);
  if (error) throw new Error(error.message);
  const fromSignup = data.user && data.user.user_metadata && data.user.user_metadata.guest_id;

  const guestIds = [...new Set([guestIdFrom(req), typeof fromSignup === 'string' ? fromSignup.toLowerCase() : null])]
    .filter((id) => id && UUID_V4.test(id));
  if (!guestIds.length) return res.json({ claimed: { photos: 0, portraits: 0, orders: 0 } });

  const userId = req.caller.id;
  const [photos, portraits, orders] = await Promise.all([
    claimTable('photos', userId, guestIds, { recentOnly: true }),
    claimTable('portraits', userId, guestIds, { recentOnly: true, v2Only: true }),
    claimTable('orders', userId, guestIds, { recentOnly: false }),
  ]);
  res.json({ claimed: { photos, portraits, orders } });
});

router.get('/usage', userOrGuest, async (req, res) => {
  const tier = await tierOf(req.caller);
  res.json({ usage: await rateLimit.usage(req.caller, tier, req.ip) });
});

module.exports = router;
