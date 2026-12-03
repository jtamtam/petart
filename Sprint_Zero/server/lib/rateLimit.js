// Database-backed limits (table rate_limit_events), so they survive restarts.
// Photo checks (kind 'check'): 30 an hour per main subject, 60 an hour per IP.
// Portraits (kind 'generate'), rolling 24 hours:
//   guests: guest:<id> up to GUEST_DAILY_LIMIT and ip:<ip> up to GUEST_IP_DAILY_LIMIT
//   users:  email:<normalised> up to VERIFIED_DAILY_LIMIT (verified) or GUEST_DAILY_LIMIT
// IPs listed in LIMIT_EXEMPT_IPS (comma-separated, e.g. the owner's) have no daily portrait limit:
// nothing is counted or recorded for them. Turnstile and the global spending cap still apply.
const { supabase } = require('./supabase');
const { ApiError } = require('./errors');

const HOUR = 3600;
const DAY = 24 * HOUR;
const num = (name, fallback) => Number(process.env[name] || fallback);

const plainIp = (ip) => String(ip || '').replace(/^::ffff:/, '');
function isExempt(ip) {
  const list = String(process.env.LIMIT_EXEMPT_IPS || '').split(',').map((x) => plainIp(x.trim())).filter(Boolean);
  return list.includes(plainIp(ip));
}

async function countSince(kind, subject, windowSeconds) {
  const now = Date.now();
  const { data, count, error } = await supabase.from('rate_limit_events')
    .select('created_at', { count: 'exact' })
    .eq('kind', kind).eq('subject', subject)
    .gte('created_at', new Date(now - windowSeconds * 1000).toISOString())
    .order('created_at', { ascending: true }).limit(1);
  if (error) throw new Error(error.message);
  // When the oldest counted event leaves the window.
  const retry = data.length
    ? Math.min(windowSeconds, Math.max(1, Math.ceil((new Date(data[0].created_at).getTime() + windowSeconds * 1000 - now) / 1000)))
    : null;
  return { count, retry };
}

async function insertEvents(kind, subjects) {
  const { data, error } = await supabase.from('rate_limit_events')
    .insert(subjects.map((subject) => ({ kind, subject }))).select('id');
  if (error) throw new Error(error.message);
  return data.map((row) => row.id);
}

async function release(ids) {
  const list = (Array.isArray(ids) ? ids : [ids]).filter(Boolean);
  if (!list.length) return;
  const { error } = await supabase.from('rate_limit_events').delete().in('id', list);
  if (error) console.error('Could not release rate limit events:', error.message);
}

// --- Photo checks ------------------------------------------------------------------------------
async function consumePhotoCheck(caller, ip) {
  const checks = [
    { subject: caller.subject, max: 30 },
    { subject: `ip:${ip}`, max: 60 },
  ];
  for (const { subject, max } of checks) {
    const { count, retry } = await countSince('check', subject, HOUR);
    if (count >= max) {
      throw new ApiError(429, 'rate_limited',
        "You've checked a lot of photos in the last hour. Please wait a little and try again.",
        { retry_after_seconds: retry });
    }
  }
  return insertEvents('check', checks.map((c) => c.subject));
}

// --- Portraits ---------------------------------------------------------------------------------
// The usage object for GET /api/usage and POST /api/portraits.
async function usage(caller, tier, ip) {
  const limit = caller.type === 'user' && tier === 'verified' ? num('VERIFIED_DAILY_LIMIT', 8) : num('GUEST_DAILY_LIMIT', 4);
  if (isExempt(ip)) {
    return { tier, daily_limit: limit, used: 0, remaining: limit, retry_after_seconds: null, limited_by: null };
  }
  const main = await countSince('generate', caller.subject, DAY);
  const result = { tier, daily_limit: limit, used: main.count, remaining: Math.max(0, limit - main.count), retry_after_seconds: null, limited_by: null };

  if (main.count >= limit) {
    return { ...result, remaining: 0, retry_after_seconds: main.retry, limited_by: 'daily_limit' };
  }
  if (caller.type === 'guest') {
    const net = await countSince('generate', `ip:${ip}`, DAY);
    if (net.count >= num('GUEST_IP_DAILY_LIMIT', 4)) {
      return { ...result, remaining: 0, retry_after_seconds: net.retry, limited_by: 'network_limit' };
    }
  }
  return result;
}

function limitError(u) {
  if (u.limited_by === 'network_limit') {
    return new ApiError(429, 'network_limit_reached',
      'Lots of portraits have been made from this network today. Create a free account, or come back later.',
      { retry_after_seconds: u.retry_after_seconds });
  }
  const message = u.tier === 'verified'
    ? `You've made ${u.daily_limit} portraits today. Come back later for more.`
    : `You've made ${u.daily_limit} portraits today. Create a free account for ${num('VERIFIED_DAILY_LIMIT', 8)} a day, or come back later.`;
  return new ApiError(429, 'daily_limit_reached', message, { tier: u.tier, limit: u.daily_limit, retry_after_seconds: u.retry_after_seconds });
}

// Throws 429 if the caller can't start a portrait now. Records nothing.
async function assertCanGenerate(caller, tier, ip) {
  const u = await usage(caller, tier, ip);
  if (u.limited_by) throw limitError(u);
  return u;
}

// One lock for "check again, then record", so parallel requests can't both slip under a limit.
let lock = Promise.resolve();
function exclusively(fn) {
  const result = lock.then(fn, fn);
  lock = result.catch(() => {});
  return result;
}

// Checks the limits once more and records the generation event(s). Returns their ids.
function recordGeneration(caller, tier, ip) {
  return exclusively(async () => {
    await assertCanGenerate(caller, tier, ip);
    if (isExempt(ip)) return [];
    const subjects = caller.type === 'guest' ? [caller.subject, `ip:${ip}`] : [caller.subject];
    return insertEvents('generate', subjects);
  });
}

module.exports = { consumePhotoCheck, isExempt, usage, assertCanGenerate, recordGeneration, release };
