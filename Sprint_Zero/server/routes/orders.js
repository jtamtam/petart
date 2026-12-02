// POST /api/orders               - confirm an order (no payment), copy its print file, email the owner
// GET  /api/orders               - the caller's orders, newest first (guests: last 7 days)
// GET  /api/orders/:orderNumber  - one order, for the confirmation page
const express = require('express');
const { supabase } = require('../lib/supabase');
const { userOrGuest, ownerFields, scopeToCaller } = require('../lib/auth');
const { ApiError, notFound, UUID } = require('../lib/errors');
const { validateOrder } = require('../lib/orderValidation');
const { ORDER_SELECT, emailOrder } = require('../lib/orders');
const storage = require('../lib/storage');
const format = require('../lib/format');

const router = express.Router();

const orderFailed = () => new ApiError(500, 'order_failed', "We couldn't save your order — please try again.");

async function loadReadyPortrait(id, caller) {
  if (typeof id !== 'string' || !UUID.test(id)) throw notFound('Portrait');
  const { data, error } = await scopeToCaller(
    supabase.from('portraits').select('id, status, head_path').eq('id', id).not('photo_id', 'is', null), caller,
  ).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw notFound('Portrait');
  if (data.status !== 'ready' || !data.head_path) throw new ApiError(409, 'not_ready', "This portrait isn't ready yet.");
  return data;
}

// Copies the portrait PNG, unchanged, to orders/<number>.png (so guest clean-up can never break
// an order) and saves file_path. Returns the updated row.
async function storeOrderFile(order, headPath) {
  const png = await storage.get(headPath);
  const filePath = `orders/${order.order_number}.png`;
  await storage.put(filePath, png, 'image/png', { upsert: true });
  const { data, error } = await supabase.from('orders').update({ file_path: filePath }).eq('id', order.id).select(ORDER_SELECT).single();
  if (error) {
    await storage.remove(filePath);
    throw new Error(error.message);
  }
  return data;
}

router.post('/orders', userOrGuest, async (req, res) => {
  const { fields, clean } = validateOrder(req.body);
  if (Object.keys(fields).length) {
    throw new ApiError(400, 'validation_error', 'Please fix the highlighted fields.', { fields });
  }
  const portrait = await loadReadyPortrait(req.body.portrait_id, req.caller);

  // 1. Save the order (status "confirmed"), so it is never lost.
  const { data: saved, error } = await supabase.from('orders')
    .insert({ ...clean, portrait_id: portrait.id, ...ownerFields(req.caller), status: 'confirmed' })
    .select(ORDER_SELECT).single();
  if (error) {
    console.error('Order insert failed:', error.message);
    throw orderFailed();
  }

  // 2. Store the print file. Without it the order can't be fulfilled, so undo it.
  let withFile;
  try {
    withFile = await storeOrderFile(saved, portrait.head_path);
  } catch (err) {
    console.error(`Order file failed for ${saved.order_number}:`, err.message);
    await supabase.from('orders').delete().eq('id', saved.id);
    throw orderFailed();
  }

  // 3. Email the owner. A failed email still confirms the order (status email_failed).
  const finalRow = await emailOrder(withFile);
  res.status(201).json({ order: await format.order(finalRow) });
});

router.get('/orders', userOrGuest, async (req, res) => {
  const { data, error } = await scopeToCaller(supabase.from('orders').select(ORDER_SELECT), req.caller)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  res.json({ orders: await Promise.all(data.map((row) => format.order(row))) });
});

router.get('/orders/:orderNumber', userOrGuest, async (req, res) => {
  const number = String(req.params.orderNumber).toUpperCase();
  const { data, error } = await scopeToCaller(
    supabase.from('orders').select(ORDER_SELECT).eq('order_number', number), req.caller,
  ).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw notFound('Order');
  res.json({ order: await format.order(data) });
});

module.exports = router;
