// The global daily spending cap (docs/api-contract.md, "Spending cap").
// Counted spend today = today's Google rows (portraits)
//                     + the higher of today's OpenAI rows (photo checks) and OpenAI's own figure.
// An operation may start only if counted + holds already running + its own hold <= the cap.
// Holds live in memory and are released once the operation's cost has been recorded.
//   portrait     PORTRAIT_HOLD_USD (default $0.40: the most one portrait can cost, two pictures)
//   photo_check  the average of the last 20 OpenAI photo checks ($0.01 until 5 exist)
const crypto = require('crypto');
const { supabase } = require('./supabase');
const { ApiError } = require('./errors');
const costsApi = require('./costsApi');

const PHOTO_CHECK_STARTING_HOLD = 0.01;
const AVERAGE_OF = 20;
const MIN_FINISHED = 5;

const holds = new Map(); // id -> { kind, usd, portraitId }
let photoCheckAverage = null; // { usd, at }, cached for a minute

const capUsd = () => Number(process.env.DAILY_SPEND_CAP_USD || 5);
const portraitHoldUsd = () => Number(process.env.PORTRAIT_HOLD_USD || 0.4);
const today = () => new Date().toISOString().slice(0, 10);
const round = (n) => Math.round(n * 10000) / 10000;

function secondsToMidnightUtc() {
  const now = new Date();
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.max(1, Math.ceil((next - now.getTime()) / 1000));
}

// Today's spend_events, summed per provider, read in pages (there can be thousands of cheap
// photo checks). Rows from before the provider column existed are OpenAI's.
async function measuredToday() {
  const sums = { google: 0, openai: 0 };
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('spend_events').select('usd, provider').eq('day', today()).range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const row of data) sums[row.provider === 'google' ? 'google' : 'openai'] += Number(row.usd);
    if (data.length < 1000) return sums;
  }
}

async function reportedToday() {
  const { data, error } = await supabase.from('openai_reported_spend').select('usd, fetched_at').eq('day', today()).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? { usd: Number(data.usd), at: data.fetched_at } : null;
}

// The rule itself: Google as measured, plus the higher of OpenAI measured and OpenAI reported.
function countedFrom({ google, openaiMeasured, openaiReported }) {
  return google + Math.max(openaiMeasured, openaiReported == null ? 0 : openaiReported);
}

async function countedToday() {
  const [measured, reported] = await Promise.all([measuredToday(), reportedToday()]);
  const parts = { google: measured.google, openaiMeasured: measured.openai, openaiReported: reported ? reported.usd : null };
  return { ...parts, reportedAt: reported ? reported.at : null, counted: countedFrom(parts) };
}

const heldTotal = () => [...holds.values()].reduce((sum, h) => sum + h.usd, 0);

// What an operation holds against the cap while it runs.
async function holdFor(kind) {
  if (kind === 'portrait') return portraitHoldUsd();
  if (photoCheckAverage && Date.now() - photoCheckAverage.at < 60_000) return photoCheckAverage.usd;

  const { data, error } = await supabase.from('spend_events')
    .select('usd').eq('kind', 'photo_check').eq('provider', 'openai')
    .order('created_at', { ascending: false }).limit(AVERAGE_OF);
  if (error) throw new Error(error.message);
  const usd = data.length >= MIN_FINISHED
    ? data.reduce((sum, row) => sum + Number(row.usd), 0) / data.length
    : PHOTO_CHECK_STARTING_HOLD;
  photoCheckAverage = { usd, at: Date.now() };
  return usd;
}

const capacityReached = () => new ApiError(503, 'capacity_reached',
  'PetArt is very busy today and has paused new portraits. Please come back tomorrow.',
  { retry_after_seconds: secondsToMidnightUtc() });

// Lets an operation start, or throws 503. Returns { id, release() }.
// `stubbed` operations (stub engine, AI_STUB checks) make no paid call, so they take no hold.
async function gate(kind, { stubbed = false } = {}) {
  const [{ counted }, ownHold] = await Promise.all([countedToday(), stubbed ? 0 : holdFor(kind)]);
  // No await between the check and taking the hold, so two requests can't both slip through.
  if (counted + heldTotal() + ownHold > capUsd()) throw capacityReached();
  const id = crypto.randomUUID();
  if (ownHold > 0) holds.set(id, { kind, usd: ownHold, portraitId: null });
  return {
    id,
    attach(portraitId) { const h = holds.get(id); if (h) h.portraitId = portraitId; },
    release() { holds.delete(id); },
  };
}

// For GET /api/admin/spend.
async function snapshot() {
  const { google, openaiMeasured, openaiReported, reportedAt, counted } = await countedToday();
  return {
    day: today(),
    cap_usd: capUsd(),
    google_usd: round(google),
    openai_measured_usd: round(openaiMeasured),
    openai_reported_usd: openaiReported == null ? null : round(openaiReported),
    openai_reported_at: reportedAt ? new Date(reportedAt).toISOString() : null,
    counted_usd: round(counted),
    held_usd: round(heldTotal()),
    cross_check: costsApi.status(),
  };
}

module.exports = { gate, snapshot, secondsToMidnightUtc, countedFrom };
