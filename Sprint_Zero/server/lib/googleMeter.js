// The Google meter: what a portrait job has spent on Google so far, kept in memory.
//
// Why it exists: generateHead() reports its own cost in meta.cost, but only when it finishes.
// A portrait that fails part-way returns nothing, yet may already have paid for a picture.
// (generateHead keeps its own tally inside lib/generate.js; a tally opened out here can't see it.)
// So install() wraps globalThis.fetch once, and every response from
// generativelanguage.googleapis.com made INSIDE a portrait job is priced exactly as
// lib/generate.js prices it, from the rates in prompts/noir-v3.js (PRICES):
//   .../interactions        a reading: (input tokens x readInput + (output + thought tokens)
//                           x readOutput) / 1e6, charged even when the response is not ok
//   ...:generateContent     a picture: PRICES.picture, only when the response is ok and holds one
// Calls outside a job are ignored. Nothing is written per call: the portrait job reads the total
// at the end (lib/portraitJob.js). The response is cloned, so the caller's body is never consumed.
//
//   const tally = googleMeter.newTally();
//   await googleMeter.run(tally, () => engine.makePortrait(photo));
//   const usd = await googleMeter.total(tally);
const { AsyncLocalStorage } = require('node:async_hooks');
const { PRICES } = require('../prompts/noir-v3');

const context = new AsyncLocalStorage();
let installed = false;

const GOOGLE = /^https:\/\/generativelanguage\.googleapis\.com\//;

// 'reading' | 'picture' | null, from the request URL.
function callType(url) {
  if (!GOOGLE.test(url)) return null;
  const pathname = url.split('?')[0];
  if (pathname.endsWith('/interactions')) return 'reading';
  if (pathname.endsWith(':generateContent')) return 'picture';
  return null;
}

// A reading, priced from Google's token counts (same formula as read() in lib/generate.js).
function priceReading(json) {
  const use = (json && json.usage) || {};
  return ((use.total_input_tokens || 0) * PRICES.readInput
    + ((use.total_output_tokens || 0) + (use.total_thought_tokens || 0)) * PRICES.readOutput) / 1e6;
}

// A picture is paid only when the call worked and a picture came back (as in nanoBanana()).
function pricePicture(ok, json) {
  const candidate = json && json.candidates && json.candidates[0];
  const parts = (candidate && candidate.content && candidate.content.parts) || [];
  const drawn = parts.some((p) => p && (p.inlineData || p.inline_data));
  return ok && drawn ? PRICES.picture : 0;
}

const newTally = () => ({ usd: 0, readings: 0, pictures: 0, pending: new Set() });
const run = (tally, fn) => context.run(tally, fn);

async function measure(type, res, tally) {
  const json = await res.json().catch(() => ({}));
  if (type === 'reading') {
    tally.usd += priceReading(json);
    tally.readings += 1;
  } else {
    const usd = pricePicture(res.ok, json);
    tally.usd += usd;
    if (usd > 0) tally.pictures += 1;
  }
}

const urlOf = (input) => String((typeof input === 'string' ? input : input && (input.url || input.href)) || '');

function install() {
  if (installed) return;
  installed = true;
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async function googleMeteredFetch(input, init) {
    const res = await originalFetch(input, init);
    const tally = context.getStore();
    if (!tally) return res; // not inside a portrait job
    try {
      const type = callType(urlOf(input));
      if (type) {
        const job = measure(type, res.clone(), tally)
          .catch((err) => console.error('[google meter] Could not price a response:', err.message))
          .finally(() => tally.pending.delete(job));
        tally.pending.add(job);
      }
    } catch (err) {
      console.error('[google meter] Skipped a response:', err.message);
    }
    return res;
  };
}

// Waits for every response still being priced, then returns the total in dollars.
async function total(tally) {
  await Promise.allSettled([...tally.pending]);
  return Math.round(tally.usd * 1e6) / 1e6;
}

module.exports = { install, run, newTally, total, callType, priceReading, pricePicture };
