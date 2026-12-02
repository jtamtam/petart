// Shared order helpers used by the customer and admin routes.
const { supabase } = require('./supabase');
const { sendOrderEmail } = require('./email');

// Orders always come back with their portrait joined in (v1 painted image path, v2 photo id).
const ORDER_SELECT = '*, portraits(id, storage_path, photo_id)';

// Sends the owner email and records the result. Returns the updated row.
// Throws only if `throwOnFailure` is set (used by the admin resend route).
async function emailOrder(row, { throwOnFailure = false } = {}) {
  let status = 'emailed';
  let emailError = null;
  try {
    await sendOrderEmail(row);
  } catch (err) {
    console.error(`Order email failed for ${row.order_number}:`, err.message);
    if (throwOnFailure) throw err;
    status = 'email_failed';
    emailError = String(err.message).slice(0, 1000);
  }
  const { data, error } = await supabase
    .from('orders').update({ status, email_error: emailError }).eq('id', row.id).select(ORDER_SELECT).single();
  if (error) {
    console.error(`Could not update status for ${row.order_number}:`, error.message);
    return { ...row, status, email_error: emailError };
  }
  return data;
}

module.exports = { ORDER_SELECT, emailOrder };
