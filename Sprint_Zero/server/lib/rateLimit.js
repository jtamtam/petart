// Database-backed rate limits (table rate_limit_events), so they survive restarts.
// Subjects: "user:<id>" for signed-in callers, "ip:<req.ip>" for guests.
const { supabase } = require('./supabase');
const { ApiError } = require('./errors');

const HOUR = 3600;
const DAY = 24 * HOUR;

const LIMITS = {
  check: {
    guest: [{ window: HOUR, max: 20 }],
    user: [{ window: HOUR, max: 20 }],
  },
  generate: {
    guest: [{ window: HOUR, max: 5 }, { window: DAY, max: 15 }],
    user: [{ window: HOUR, max: 10 }, { window: DAY, max: 30 }],
  },
};

const MESSAGES = {
  guest: "You've reached the limit for now — try again later, or sign up for more.",
  userHour: "You've reached the limit for now — try again later.",
  userDay: "You've reached today's limit — try again tomorrow.",
};

function subjectFor(req) {
  return req.caller.type === 'user' ? `user:${req.caller.id}` : `ip:${req.ip}`;
}

// Throws 429 if the caller is over any window for this kind. Otherwise records
// an event and returns its id, so a failed OpenAI call can give it back (release).
async function consume(kind, req) {
  const subject = subjectFor(req);
  const callerType = req.caller.type;
  const now = Date.now();

  for (const { window, max } of LIMITS[kind][callerType]) {
    const since = new Date(now - window * 1000).toISOString();
    const { data, count, error } = await supabase
      .from('rate_limit_events')
      .select('created_at', { count: 'exact' })
      .eq('kind', kind)
      .eq('subject', subject)
      .gte('created_at', since)
      .order('created_at', { ascending: true })
      .limit(1);
    if (error) throw error;

    if (count >= max) {
      const oldest = new Date(data[0].created_at).getTime();
      const retry = Math.min(window, Math.max(1, Math.ceil((oldest + window * 1000 - now) / 1000)));
      const message = callerType === 'guest' ? MESSAGES.guest : window === DAY ? MESSAGES.userDay : MESSAGES.userHour;
      throw new ApiError(429, 'rate_limited', message, { retry_after_seconds: retry });
    }
  }

  const { data, error } = await supabase
    .from('rate_limit_events')
    .insert({ kind, subject })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

async function release(eventId) {
  if (!eventId) return;
  const { error } = await supabase.from('rate_limit_events').delete().eq('id', eventId);
  if (error) console.error('Could not release rate limit event:', error.message);
}

module.exports = { consume, release };
