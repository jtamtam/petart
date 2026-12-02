// GET  /api/admin/orders                             - every order, newest first (v1 included)
// POST /api/admin/orders/:orderNumber/resend-email   - retry the owner email
// GET  /api/admin/spend                              - today's OpenAI spend against the cap
const express = require('express');
const { supabase } = require('../lib/supabase');
const { requireAdmin } = require('../lib/auth');
const { ApiError, notFound } = require('../lib/errors');
const { ORDER_SELECT, emailOrder } = require('../lib/orders');
const spendCap = require('../lib/spendCap');
const format = require('../lib/format');

const router = express.Router();

router.get('/admin/orders', requireAdmin, async (req, res) => {
  const { data, error } = await supabase.from('orders').select(ORDER_SELECT).order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  res.json({ orders: await Promise.all(data.map((row) => format.order(row, { admin: true }))) });
});

router.post('/admin/orders/:orderNumber/resend-email', requireAdmin, async (req, res) => {
  const number = String(req.params.orderNumber).toUpperCase();
  const { data: row, error } = await supabase.from('orders').select(ORDER_SELECT).eq('order_number', number).maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) throw notFound('Order');

  let updated;
  try {
    updated = await emailOrder(row, { throwOnFailure: true });
  } catch {
    throw new ApiError(502, 'email_failed', 'The email could not be sent. Check the Resend key and try again.');
  }
  res.json({ order: await format.order(updated, { admin: true }) });
});

router.get('/admin/spend', requireAdmin, async (req, res) => {
  res.json({ spend: await spendCap.snapshot() });
});

module.exports = router;
