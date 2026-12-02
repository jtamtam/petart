// Auth middleware. Verifies Supabase access tokens against the project JWKS.
//   requireUser  - a valid Bearer token is required
//   userOrGuest  - a Bearer token (must be valid) or an X-Guest-Id uuid v4 header
//   requireAdmin - a valid Bearer token whose email matches ADMIN_EMAIL
// Every route then sees req.caller:
//   { type: 'user', id, email, subject: 'email:<normalised>' }  or  { type: 'guest', guestId, subject: 'guest:<id>' }
const { createRemoteJWKSet, jwtVerify } = require('jose');
const { supabase } = require('./supabase');
const { ApiError, UUID_V4 } = require('./errors');
const { isDisposable, normalizeEmail } = require('./emailRules');

const JWKS = createRemoteJWKSet(new URL(`${process.env.SUPABASE_URL}/auth/v1/.well-known/jwks.json`));
const ISSUER = `${process.env.SUPABASE_URL}/auth/v1`;
const GUEST_DAYS = 7;

const unauthorized = () => new ApiError(401, 'unauthorized', 'Please log in.');

function bearerToken(req) {
  const header = req.get('authorization');
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

async function verify(token) {
  if (!token) throw unauthorized();
  try {
    const { payload } = await jwtVerify(token, JWKS, {
      algorithms: ['RS256', 'ES256'],
      issuer: ISSUER,
      audience: 'authenticated',
    });
    if (!payload.sub) throw new Error('no sub');
    const email = payload.email || '';
    return { type: 'user', id: payload.sub, email, subject: `email:${normalizeEmail(email)}` };
  } catch {
    throw unauthorized();
  }
}

// The X-Guest-Id header, if it is a valid uuid v4 (lowercased), else null.
function guestIdFrom(req) {
  const value = (req.get('x-guest-id') || '').trim();
  return UUID_V4.test(value) ? value.toLowerCase() : null;
}

const isAdminEmail = (email) =>
  !!email && email.toLowerCase() === process.env.ADMIN_EMAIL.trim().toLowerCase();

async function requireUser(req, res, next) {
  const token = bearerToken(req);
  if (token === null) throw unauthorized();
  req.caller = await verify(token);
  next();
}

async function userOrGuest(req, res, next) {
  const token = bearerToken(req);
  if (token !== null) {
    req.caller = await verify(token);
    return next();
  }
  const guestId = guestIdFrom(req);
  if (!guestId) throw new ApiError(400, 'guest_id_required', 'Missing guest session.');
  req.caller = { type: 'guest', guestId, subject: `guest:${guestId}` };
  next();
}

async function requireAdmin(req, res, next) {
  await requireUser(req, res, () => {});
  if (!isAdminEmail(req.caller.email)) throw new ApiError(403, 'forbidden', 'Not authorised.');
  next();
}

// --- Tier: 'verified' needs a confirmed email on a non-disposable domain ---------------------
const TIER_CACHE_MS = 10 * 60 * 1000;
const tierCache = new Map(); // user id -> { tier, at }

async function tierOf(caller) {
  if (caller.type !== 'user') return 'guest';
  const hit = tierCache.get(caller.id);
  if (hit && Date.now() - hit.at < TIER_CACHE_MS) return hit.tier;
  const { data, error } = await supabase.auth.admin.getUserById(caller.id);
  if (error) throw new Error(`Could not read the account: ${error.message}`);
  const user = data.user;
  const tier = user && user.email_confirmed_at && !isDisposable(user.email) ? 'verified' : 'guest';
  tierCache.set(caller.id, { tier, at: Date.now() });
  return tier;
}

// --- Supabase query helpers: who owns a new row, and how to filter rows to the caller ---------
function ownerFields(caller) {
  return caller.type === 'user'
    ? { user_id: caller.id, guest_id: null }
    : { user_id: null, guest_id: caller.guestId };
}

const guestCutoff = () => new Date(Date.now() - GUEST_DAYS * 86400 * 1000).toISOString();

// Users see all their rows; guests see their rows from the last 7 days.
function scopeToCaller(query, caller) {
  return caller.type === 'user'
    ? query.eq('user_id', caller.id)
    : query.eq('guest_id', caller.guestId).is('user_id', null).gte('created_at', guestCutoff());
}

module.exports = {
  requireUser, userOrGuest, requireAdmin, isAdminEmail, guestIdFrom, tierOf,
  ownerFields, scopeToCaller, guestCutoff, GUEST_DAYS,
};
