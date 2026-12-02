// The OpenAI meter. install() wraps globalThis.fetch once, before any OpenAI client exists
// (the SDK keeps a reference to fetch when a client is created). For every JSON response from
// api.openai.com that carries a `usage` object, it prices the tokens from
// data/openai-prices.json and inserts a spend_events row (provider 'openai') for today (UTC).
// Today the only OpenAI call is the photo check; the portrait is on Google (lib/googleMeter.js).
//
// The kind comes from the caller's context:
//   meter.run({ kind: 'photo_check' }, () => checkPhoto(jpeg))
// Calls made outside any context are recorded as 'other'. Metering never breaks a request.
const { AsyncLocalStorage } = require('async_hooks');
const prices = require('../data/openai-prices.json');

const context = new AsyncLocalStorage();
const pending = new Set(); // inserts still in flight, so callers can wait for them
let installed = false;
let recordSpend = defaultRecord;

const run = (ctx, fn) => context.run(ctx, fn);

// The highest rate anywhere in the table: used for unknown models and unknown token types.
const HIGHEST = Math.max(...Object.values(prices.models).flatMap((m) => Object.values(m).filter((v) => typeof v === 'number')));

function priceEntry(model) {
  const name = String(model || '').toLowerCase();
  return prices.models[name] || prices.models[name.replace(/-\d{4}-\d{2}-\d{2}$/, '')] || null;
}

// Splits OpenAI's usage (Chat Completions, Responses or Images) into the table's token types.
function tokenCounts(usage, entry) {
  const inTotal = usage.prompt_tokens ?? usage.input_tokens ?? 0;
  const outTotal = usage.completion_tokens ?? usage.output_tokens ?? 0;
  const inDetails = usage.prompt_tokens_details || usage.input_tokens_details || {};
  const outDetails = usage.completion_tokens_details || usage.output_tokens_details || {};

  const imageIn = inDetails.image_tokens || 0;
  const textIn = inDetails.text_tokens ?? Math.max(0, inTotal - imageIn);
  const cachedText = Math.min(inDetails.cached_tokens || 0, textIn);

  const outputIsImage = entry && entry.image_output !== undefined && entry.text_output === undefined;
  const imageOut = outDetails.image_tokens ?? (outputIsImage ? outTotal : 0);

  return {
    text_input: textIn - cachedText,
    cached_text_input: cachedText,
    image_input: imageIn,
    text_output: Math.max(0, outTotal - imageOut),
    image_output: imageOut,
  };
}

function priceUsage(model, usage) {
  const entry = priceEntry(model);
  if (!entry) console.warn(`[meter] No price for model "${model}"; charging the highest rate ($${HIGHEST}/1M tokens).`);
  const counts = tokenCounts(usage, entry);
  let usd = 0;
  for (const [type, tokens] of Object.entries(counts)) {
    if (!tokens) continue;
    let rate = entry ? entry[type] : undefined;
    if (typeof rate !== 'number') {
      rate = HIGHEST;
      if (entry) console.warn(`[meter] No ${type} price for "${model}"; charging the highest rate.`);
    }
    usd += (tokens * rate) / 1e6;
  }
  return { usd, counts };
}

// The model from the response, or else from the request body (JSON, or a multipart form).
function modelFrom(json, init) {
  if (json && typeof json.model === 'string') return json.model;
  const body = init && init.body;
  try {
    if (typeof body === 'string') return JSON.parse(body).model || 'unknown';
    if (body && typeof body.get === 'function') return String(body.get('model') || 'unknown');
  } catch { /* fall through */ }
  return 'unknown';
}

const urlOf = (input) => (typeof input === 'string' ? input : input && (input.url || input.href)) || '';
const isMeteredUrl = (url) => /^https:\/\/api\.openai\.com\//.test(url) && !url.includes('/organization/');

async function meterResponse(res, init, ctx) {
  const type = res.headers.get('content-type') || '';
  if (!type.includes('application/json')) return;
  const json = await res.json();
  if (!json || typeof json.usage !== 'object' || json.usage === null) return;
  const model = modelFrom(json, init);
  const { usd, counts } = priceUsage(model, json.usage);
  await recordSpend({
    day: new Date().toISOString().slice(0, 10),
    provider: 'openai',
    kind: ctx.kind || 'other',
    portrait_id: ctx.portraitId || null,
    model,
    usage: { ...json.usage, priced: counts },
    usd: Math.round(usd * 1e6) / 1e6,
  });
}

async function defaultRecord(row) {
  const { supabase } = require('./supabase'); // required late, after the meter is installed
  const { error } = await supabase.from('spend_events').insert(row);
  if (error) throw new Error(error.message);
}

function install({ record } = {}) {
  if (record) recordSpend = record;
  if (installed) return;
  installed = true;
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async function meteredFetch(input, init) {
    const ctx = context.getStore() || {};
    const res = await originalFetch(input, init);
    try {
      if (res.ok && isMeteredUrl(urlOf(input))) {
        const job = meterResponse(res.clone(), init, ctx)
          .catch((err) => console.error('[meter] Could not record OpenAI spend:', err.message))
          .finally(() => pending.delete(job));
        pending.add(job);
      }
    } catch (err) {
      console.error('[meter] Skipped a response:', err.message);
    }
    return res;
  };
}

// Resolves once every spend row started so far has been written (or has failed).
const settled = () => Promise.allSettled([...pending]);

module.exports = { install, run, settled, priceUsage, tokenCounts };
