// Owner order email through Resend's HTTP API (no SDK needed).
// Attaches the order's PNG (orders/<number>.png; v1 orders: the painted image) and includes a
// 7-day signed link and every order field. There is no colour: the portrait is black and white.
const storage = require('./storage');

const DEFAULT_FROM = 'PetArt <orders@contact.petart.store>';
const SIZE_LABELS = { '12x8': '12 x 8 in', '18x12': '18 x 12 in', '24x16': '24 x 16 in' };

const escape = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function html(order, link) {
  const rows = [
    ['Order number', order.order_number],
    ['Order date', new Date(order.created_at).toUTCString()],
    ['Customer name', order.customer_name],
    ['Customer email', order.customer_email],
    ['Address line 1', order.ship_line1],
    ['Address line 2', order.ship_line2 || '—'],
    ['City', order.ship_city],
    ['Postal code', order.ship_postal_code],
    ['Country', order.ship_country],
    ['Print size', SIZE_LABELS[order.print_size] || `${order.print_size}"`],
    ['Account', order.user_id ? 'Signed-in customer' : 'Guest'],
    ['Portrait id', order.portrait_id],
  ];
  const table = rows.map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#666">${escape(k)}</td><td style="padding:4px 0"><strong>${escape(v)}</strong></td></tr>`).join('');
  return `<div style="font-family:Helvetica,Arial,sans-serif;font-size:15px;color:#0A0A0A">
<h2>New PetArt order ${escape(order.order_number)}</h2>
<table>${table}</table>
<p><a href="${escape(link)}">Download the full-resolution print file (PNG)</a> — link valid for 7 days. The file is also attached.</p>
</div>`;
}

// Throws on failure. `order` is an orders row joined with its portrait (ORDER_SELECT).
async function sendOrderEmail(order) {
  const filePath = order.file_path || (order.portraits && order.portraits.storage_path);
  if (!filePath) throw new Error('The order has no file.');

  const [png, link] = await Promise.all([
    storage.get(filePath),
    storage.signedUrl(filePath, storage.SEVEN_DAYS, `${order.order_number}.png`),
  ]);

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.RESEND_FROM || DEFAULT_FROM,
      to: [process.env.ORDER_NOTIFY_EMAIL],
      subject: `New PetArt order ${order.order_number}`,
      html: html(order, link),
      attachments: [{ filename: `${order.order_number}.png`, content: png.toString('base64') }],
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Resend ${res.status}: ${body.slice(0, 300)}`);
  }
}

module.exports = { sendOrderEmail };
