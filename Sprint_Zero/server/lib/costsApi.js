// Optional cross-check against OpenAI's own Costs API. Runs only when OPENAI_ADMIN_KEY is set:
// on server start and every 10 minutes, it reads today's cost (UTC), sums it for
// OPENAI_PROJECT_ID (or the whole organisation), and upserts openai_reported_spend.
// We group by project and filter here, because the `project_ids` filter has a reported bug.
const EVERY = 10 * 60 * 1000;
let lastCallOk = null; // null until the first call finishes

function status() {
  if (!process.env.OPENAI_ADMIN_KEY) return 'not_configured';
  return lastCallOk === false ? 'failing' : 'ok';
}

async function fetchTodayUsd() {
  const now = new Date();
  const start = Math.floor(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 1000);
  const project = (process.env.OPENAI_PROJECT_ID || '').trim();
  let total = 0;
  let page = null;
  do {
    const url = new URL('https://api.openai.com/v1/organization/costs');
    url.searchParams.set('start_time', String(start));
    url.searchParams.set('bucket_width', '1d');
    url.searchParams.set('group_by', 'project_id');
    if (page) url.searchParams.set('page', page);
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${process.env.OPENAI_ADMIN_KEY}` },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    for (const bucket of body.data || []) {
      for (const result of bucket.results || []) {
        if (project && result.project_id !== project) continue;
        total += Number((result.amount && result.amount.value) || 0);
      }
    }
    page = body.has_more ? body.next_page : null;
  } while (page);
  return total;
}

async function pollOnce() {
  try {
    const usd = await fetchTodayUsd();
    const { supabase } = require('./supabase');
    const { error } = await supabase.from('openai_reported_spend')
      .upsert({ day: new Date().toISOString().slice(0, 10), usd, fetched_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
    lastCallOk = true;
  } catch (err) {
    lastCallOk = false;
    console.error('OpenAI Costs API check failed (keeping the previous figure):', err.message);
  }
}

function start() {
  if (!process.env.OPENAI_ADMIN_KEY) return;
  pollOnce();
  setInterval(pollOnce, EVERY).unref();
}

module.exports = { start, status, pollOnce };
