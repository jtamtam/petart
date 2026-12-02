// Cloudflare Turnstile: verifies the single-use token the browser got from the widget.
// Returns true only when Cloudflare says success. Network errors count as a failure.
const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

async function verifyTurnstile(token, ip) {
  const form = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY, response: token });
  if (ip) form.set('remoteip', ip);
  try {
    const res = await fetch(VERIFY_URL, { method: 'POST', body: form, signal: AbortSignal.timeout(10_000) });
    const data = await res.json();
    if (!data.success) console.log(`Turnstile refused: ${(data['error-codes'] || []).join(', ')}`);
    return data.success === true;
  } catch (err) {
    console.error('Turnstile verification failed to run:', err.message);
    return false;
  }
}

module.exports = { verifyTurnstile };
