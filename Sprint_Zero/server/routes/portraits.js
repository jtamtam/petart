// GET /api/portraits      - signed-in user's portraits, newest first
// GET /api/portraits/:id  - one portrait (user or guest), for checkout
const express = require('express');
const { supabase } = require('../lib/supabase');
const { requireUser, userOrGuest, scopeToCaller } = require('../lib/auth');
const { notFound, UUID } = require('../lib/errors');
const format = require('../lib/format');

const router = express.Router();

router.get('/portraits', requireUser, async (req, res) => {
  const { data, error } = await supabase
    .from('portraits').select('*').eq('user_id', req.caller.id).order('created_at', { ascending: false });
  if (error) throw error;
  res.json({ portraits: await Promise.all(data.map(format.portrait)) });
});

router.get('/portraits/:id', userOrGuest, async (req, res) => {
  if (!UUID.test(req.params.id)) throw notFound('Portrait');
  const { data, error } = await scopeToCaller(
    supabase.from('portraits').select('*').eq('id', req.params.id), req.caller,
  ).maybeSingle();
  if (error) throw error;
  if (!data) throw notFound('Portrait');
  res.json({ portrait: await format.portrait(data) });
});

module.exports = router;
