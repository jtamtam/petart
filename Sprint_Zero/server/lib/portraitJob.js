// The background job behind POST /api/portraits.
//   1. load the photo's JPEG with its capture date and lens (photos.taken_at, photos.focal35)
//   2. make the portrait (lib/portraitEngine.js), store heads/<id>.png, set status 'ready'
//   On any error: status 'failed' with failure 'generation_failed', the error saved (never
//   returned), and the generation events deleted so it doesn't count.
//
// What it cost on Google is recorded as ONE spend_events row (provider 'google', kind 'portrait'):
//   - when the generator finished: meta.cost.usd, even if storing the result failed afterwards
//   - when the generator threw: the Google meter's sum for this job (lib/googleMeter.js)
//   - the stub engine costs nothing and writes no row
// The spend hold is released only after that row is written, success or failure.
const { supabase } = require('./supabase');
const storage = require('./storage');
const googleMeter = require('./googleMeter');
const engine = require('./portraitEngine');
const rateLimit = require('./rateLimit');
const { MODELS } = require('../prompts/noir-v3');

// Portrait ids with a job in this process, and the stage each one has reached. The stage is
// shown on the portrait page while it waits (GET /api/portraits/:id `step`); it lives only in
// memory, since a restart fails every portrait that was still generating anyway.
const running = new Map();
const STEPS = { photos: 'reading', describe: 'studying', 'draw 1': 'drawing', 'check 1': 'checking', 'draw 2': 'redrawing', 'check 2': 'rechecking' };
const today = () => new Date().toISOString().slice(0, 10);
const log = (portrait, text) => console.log(`[portrait ${portrait.id}] ${text}`);

async function loadPhoto(photoId) {
  const { data, error } = await supabase.from('photos').select('storage_path, taken_at, focal35').eq('id', photoId).maybeSingle();
  if (error) throw new Error(`Could not load the photo: ${error.message}`);
  if (!data) throw new Error('The photo no longer exists.');
  return {
    buffer: await storage.get(data.storage_path),
    takenAt: data.taken_at ? new Date(data.taken_at) : null,
    focal35: data.focal35 ?? null,
  };
}

// `outcome.made` keeps the engine's result as soon as there is one, so its cost is known even
// if a later step fails.
async function work(portrait, photoId, outcome) {
  const photo = await loadPhoto(photoId);
  const made = await engine.makePortrait(photo, {
    onStep: (step) => {
      log(portrait, step);
      if (STEPS[step] && running.has(portrait.id)) running.set(portrait.id, STEPS[step]);
    },
  });
  outcome.made = made;
  const headPath = `heads/${portrait.id}.png`;
  await storage.put(headPath, made.png, 'image/png', { upsert: true });
  const { error } = await supabase.from('portraits').update({
    status: 'ready', head_path: headPath, width: made.width, height: made.height,
    prompt_version: made.promptVersion, engine: made.engine, metadata: made.metadata,
  }).eq('id', portrait.id);
  if (error) throw new Error(`Could not save the portrait: ${error.message}`);
}

async function fail(portrait, eventIds, err) {
  console.error(`[portrait ${portrait.id}] failed (generation_failed):`, err.message);
  const { error } = await supabase.from('portraits')
    .update({ status: 'failed', failure: 'generation_failed', error: String(err.message || err).slice(0, 2000) })
    .eq('id', portrait.id);
  if (error) console.error(`[portrait ${portrait.id}] could not mark it failed:`, error.message);
  await rateLimit.release(eventIds);
}

async function insertSpend(portrait, usd, usage) {
  const { error } = await supabase.from('spend_events').insert({
    day: today(),
    provider: 'google',
    kind: 'portrait',
    portrait_id: portrait.id,
    model: `${MODELS.image} + ${MODELS.read}`,
    usage,
    usd,
  });
  if (error) console.error(`[portrait ${portrait.id}] could not record its cost:`, error.message);
}

// Writes the portrait's one Google spend row (see the top of this file).
async function recordCost(portrait, outcome, tally) {
  const metered = await googleMeter.total(tally);
  if (portrait.engine === 'stub') return;
  const made = outcome.made;

  if (made && made.cost != null) {
    log(portrait, `cost $${made.cost.toFixed(4)} (Google meter: $${metered.toFixed(4)})`);
    if (Math.abs(made.cost - metered) > 0.01) {
      console.warn(`[portrait ${portrait.id}] WARNING: meta.cost.usd $${made.cost.toFixed(4)} and the Google meter $${metered.toFixed(4)} differ by more than a cent.`);
    }
    await insertSpend(portrait, made.cost, made.metadata.cost);
    return;
  }

  // The generator threw: meta is lost, so the meter's sum is what this attempt cost.
  log(portrait, `failed attempt cost $${metered.toFixed(4)} (Google meter)`);
  if (metered > 0) {
    await insertSpend(portrait, metered, {
      provider: 'google', usd: metered, readings: tally.readings, pictures: tally.pictures, source: 'meter',
    });
  }
}

// Starts the job and returns its promise at once (the route doesn't wait; tests do).
// photoId: the portrait's photo. hold: the spend hold from spendCap.gate (null for the stub).
function start({ portrait, photoId, eventIds, hold }) {
  running.set(portrait.id, 'reading');
  const tally = googleMeter.newTally();
  const outcome = { made: null };
  const t0 = Date.now();
  return googleMeter.run(tally, async () => {
    try {
      await work(portrait, photoId, outcome);
      log(portrait, `ready in ${Math.round((Date.now() - t0) / 1000)}s`);
    } catch (err) {
      await fail(portrait, eventIds, err);
    } finally {
      try {
        await recordCost(portrait, outcome, tally); // the real cost is recorded before the hold goes
      } catch (err) {
        console.error(`[portrait ${portrait.id}] could not work out its cost:`, err.message);
      }
      if (hold) hold.release();
      running.delete(portrait.id);
    }
  });
}

const isRunning = (id) => running.has(id);
const stepOf = (id) => running.get(id) || null;

module.exports = { start, isRunning, stepOf };
