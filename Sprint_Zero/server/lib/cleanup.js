// Housekeeping. Runs on server start, every 6 hours, and with `npm run cleanup`.
// v2 portraits are the rows with photo_id set; v1 rows are never touched.
//   1. portraits still 'generating' after 10 minutes -> 'failed', their generation events deleted
//   2. guest photos older than 7 days -> rows and files deleted
//   3. guest v2 portraits older than 7 days, unless ordered -> rows and head files deleted
//   4. rate_limit_events older than 2 days -> deleted
const { supabase } = require('./supabase');
const storage = require('./storage');
const rateLimit = require('./rateLimit');
const { guestCutoff } = require('./auth');

const STALE_MINUTES = 10;
const ago = (ms) => new Date(Date.now() - ms).toISOString();

// isRunning(id) lets the server skip portraits whose job is still going in this process.
async function failStaleGenerating(isRunning = () => false) {
  const { data, error } = await supabase.from('portraits')
    .select('id, metadata').eq('status', 'generating').not('photo_id', 'is', null).lt('created_at', ago(STALE_MINUTES * 60 * 1000));
  if (error) throw new Error(error.message);
  const stale = data.filter((row) => !isRunning(row.id));
  for (const row of stale) {
    const { error: updateError } = await supabase.from('portraits')
      .update({ status: 'failed', failure: 'generation_failed', error: 'Still generating after 10 minutes (server restarted?).' })
      .eq('id', row.id).eq('status', 'generating');
    if (updateError) console.error(`Could not fail stale portrait ${row.id}:`, updateError.message);
    await rateLimit.release((row.metadata && row.metadata.rate_limit_event_ids) || []);
  }
  return stale.length;
}

async function deleteOldGuestPhotos() {
  const { data, error } = await supabase.from('photos')
    .select('id, storage_path').is('user_id', null).lt('created_at', guestCutoff()).limit(1000);
  if (error) throw new Error(error.message);
  if (!data.length) return 0;
  await storage.remove(data.map((r) => r.storage_path));
  const { error: delError } = await supabase.from('photos').delete().in('id', data.map((r) => r.id));
  if (delError) throw new Error(delError.message);
  return data.length;
}

async function deleteOldGuestPortraits() {
  const { data, error } = await supabase.from('portraits')
    .select('id, head_path').is('user_id', null).not('photo_id', 'is', null).lt('created_at', guestCutoff()).limit(1000);
  if (error) throw new Error(error.message);
  if (!data.length) return 0;
  const { data: ordered, error: orderError } = await supabase.from('orders').select('portrait_id').in('portrait_id', data.map((r) => r.id));
  if (orderError) throw new Error(orderError.message);
  const keep = new Set(ordered.map((o) => o.portrait_id));
  const doomed = data.filter((r) => !keep.has(r.id));
  if (!doomed.length) return 0;
  await storage.remove(doomed.map((r) => r.head_path));
  const { error: delError } = await supabase.from('portraits').delete().in('id', doomed.map((r) => r.id));
  if (delError) throw new Error(delError.message);
  return doomed.length;
}

async function deleteOldRateLimitEvents() {
  const { count, error } = await supabase.from('rate_limit_events')
    .delete({ count: 'exact' }).lt('created_at', ago(2 * 86400 * 1000));
  if (error) throw new Error(error.message);
  return count || 0;
}

async function runCleanup({ isRunning } = {}) {
  const steps = [
    ['stale portraits failed', () => failStaleGenerating(isRunning)],
    ['guest photos deleted', deleteOldGuestPhotos],
    ['guest portraits deleted', deleteOldGuestPortraits],
    ['old rate-limit events deleted', deleteOldRateLimitEvents],
  ];
  const report = [];
  for (const [label, step] of steps) {
    try {
      report.push(`${label}: ${await step()}`);
    } catch (err) {
      report.push(`${label}: error (${err.message})`);
    }
  }
  console.log(`Cleanup: ${report.join(', ')}`);
}

module.exports = { runCleanup, failStaleGenerating };

// `npm run cleanup` loads env.js first (node -r ./env lib/cleanup.js).
if (require.main === module) {
  runCleanup().then(() => process.exit(0));
}
