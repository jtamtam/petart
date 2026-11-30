// Auth middleware. Verifies Supabase access tokens against the project JWKS.
//   requireUser  - a valid Bearer token is required
//   userOrGuest  - a Bearer token (must be valid) or an X-Guest-Id uuid v4 header
//   requireAdmin - a valid Bearer token whose email matches ADMIN_EMAIL
// Every route then sees req.caller = { type: 'user', id, email } or { type: 'guest', guestId }.
const { createRemoteJWKSet, jwtVerify } = require('jose');
const { ApiError, UUID_V4 } = require('./errors');

const JWKS = createRemoteJWKSet(new URL(`${process.env.SUPABASE_URL}/auth/v1/.well-known/jwks.json`));
const ISSUER = `${process.env.SUPABASE_URL}/auth/v1`;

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
    return { type: 'user', id: payload.sub, email: payload.email || '' };
  } catch {
    throw unauthorized();
  }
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
  const guestId = (req.get('x-guest-id') || '').trim();
  if (!UUID_V4.test(guestId)) throw new ApiError(400, 'guest_id_required', 'Missing guest session.');
  req.caller = { type: 'guest', guestId: guestId.toLowerCase() };
  next();
}

async function requireAdmin(req, res, next) {
  await requireUser(req, res, () => {});
  if (!isAdminEmail(req.caller.email)) throw new ApiError(403, 'forbidden', 'Not authorised.');
  next();
}

// Supabase query helpers: who owns a new row, and how to filter rows to the caller.
function ownerFields(caller) {
  return caller.type === 'user'
    ? { user_id: caller.id, guest_id: null }
    : { user_id: null, guest_id: caller.guestId };
}

function scopeToCaller(query, caller) {
  return caller.type === 'user'
    ? query.eq('user_id', caller.id)
    : query.eq('guest_id', caller.guestId).is('user_id', null);
}

module.exports = { requireUser, userOrGuest, requireAdmin, isAdminEmail, ownerFields, scopeToCaller };
