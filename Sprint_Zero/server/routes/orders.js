// POST /api/orders               - confirm an order (no payment), save it, email the owner
// GET  /api/orders               - signed-in user's orders, newest first
// GET  /api/orders/:orderNumber  - one order (user or guest), for the confirmation page
const express = require('express');
const { supabase } = require('../lib/supabase');
const { requireUser, userOrGuest, ownerFields, scopeToCaller } = require('../lib/auth');
const { ApiError, notFound, UUID } = require('../lib/errors');
const { validateOrder } = require('../lib/orderValidation');
const { ORDER_SELECT, emailOrder } = require('../lib/orders');
const format = require('../lib/format');

const router = express.Router();

router.post('/orders', userOrGuest, async (req, res) => {
  const { fields, clean } = validateOrder(req.body);
  if (Object.keys(fields).length) {
    throw new ApiError(400, 'validation_error', 'Please fix the highlighted fields.', { fields });
  }

  const portraitId = req.body.portrait_id;
  if (typeof portraitId !== 'string' || !UUID.test(portraitId)) throw notFound('Portrait');
  const { data: portrait, error: findError } = await scopeToCaller(
    supabase.from('portraits').select('id, background').eq('id', portraitId), req.caller,
  ).maybeSingle();
  if (findError) throw findError;
  if (!portrait) throw notFound('Portrait');

  // Save first (status "confirmed"), then email, so an order is never lost.
  const { data: saved, error } = await supabase
    .from('orders')
    .insert({ ...clean, portrait_id: portrait.id, background: portrait.background, ...ownerFields(req.caller), status: 'confirmed' })
    .select(ORDER_SELECT)
    .single();
  if (error) {
    console.error('Order insert failed:', error.message);
    throw new ApiError(500, 'order_failed', "We couldn't save your order — please try again.");
  }

  const finalRow = await emailOrder(saved);
  res.status(201).json({ order: await format.order(finalRow) });
});

router.get('/orders', requireUser, async (req, res) => {
  const { data, error } = await supabase
    .from('orders').select(ORDER_SELECT).eq('user_id', req.caller.id).order('created_at', { ascending: false });
  if (error) throw error;
  res.json({ orders: await Promise.all(data.map((row) => format.order(row))) });
});

router.get('/orders/:orderNumber', userOrGuest, async (req, res) => {
  const number = String(req.params.orderNumber).toUpperCase();
  const { data, error } = await scopeToCaller(
    supabase.from('orders').select(ORDER_SELECT).eq('order_number', number), req.caller,
  ).maybeSingle();
  if (error) throw error;
  if (!data) throw notFound('Order');
  res.json({ order: await format.order(data) });
});

module.exports = router;
