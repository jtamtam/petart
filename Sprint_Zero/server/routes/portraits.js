// POST /api/portraits               - start a portrait from one photo (202, the client polls)
// GET  /api/portraits               - "My portraits" (guests: last 7 days)
// GET  /api/portraits/:id           - one portrait
// GET  /api/portraits/:id/download  - the stored PNG, exactly as it is
// v1 portraits (photo_id is null) are invisible here: 404.
const express = require('express');
const { supabase } = require('../lib/supabase');
const { userOrGuest, ownerFields, scopeToCaller, tierOf } = require('../lib/auth');
const { ApiError, notFound, UUID } = require('../lib/errors');
const { verifyTurnstile } = require('../lib/turnstile');
const { parsePhotoId } = require('../lib/portraitValidation');
const engine = require('../lib/portraitEngine');
const portraitJob = require('../lib/portraitJob');
const spendCap = require('../lib/spendCap');
const rateLimit = require('../lib/rateLimit');
const storage = require('../lib/storage');
const format = require('../lib/format');

const router = express.Router();

// The caller's photo. Missing, expired or someone else's -> 404 photo_missing.
async function loadPhoto(id, caller) {
  const { data, error } = await scopeToCaller(supabase.from('photos').select('id').eq('id', id), caller).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new ApiError(404, 'photo_missing', 'Your photo is no longer available. Please add it again.');
  return data;
}

router.post('/portraits', userOrGuest, async (req, res) => {
  const body = req.body || {};
  const photoId = parsePhotoId(body);
  const token = typeof body.turnstile_token === 'string' ? body.turnstile_token.trim() : '';
  const turnstileFailed = () => new ApiError(400, 'turnstile_failed', 'Please complete the security check and try again.');
  if (!token) throw turnstileFailed();

  const photo = await loadPhoto(photoId, req.caller);
  if (!(await verifyTurnstile(token, req.ip))) throw turnstileFailed();

  const tier = await tierOf(req.caller);
  await rateLimit.assertCanGenerate(req.caller, tier, req.ip);

  // From here the hold and the events are ours until the background job takes them over.
  const hold = await spendCap.gate('portrait', { stubbed: engine.isStub() });
  let eventIds = [];
  let row;
  try {
    eventIds = await rateLimit.recordGeneration(req.caller, tier, req.ip); // checks the limits again
    const inserted = await supabase.from('portraits').insert({
      ...ownerFields(req.caller),
      status: 'generating',
      photo_id: photo.id,
      engine: engine.engineName(),
      metadata: { rate_limit_event_ids: eventIds }, // replaced by the generator's metadata when ready
    }).select('*').single();
    if (inserted.error) throw new Error(inserted.error.message);
    row = inserted.data;
  } catch (err) {
    hold.release();
    await rateLimit.release(eventIds);
    throw err;
  }

  hold.attach(row.id);
  portraitJob.start({ portrait: row, photoId: photo.id, eventIds, hold });

  const [portrait, usage] = await Promise.all([
    format.portrait(row, req.caller),
    rateLimit.usage(req.caller, tier, req.ip),
  ]);
  res.status(202).json({ portrait, usage });
});

router.get('/portraits', userOrGuest, async (req, res) => {
  const { data, error } = await scopeToCaller(
    supabase.from('portraits').select('*').not('photo_id', 'is', null).neq('status', 'failed'), req.caller,
  ).order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  res.json({
    portraits: await format.portraits(data, req.caller),
    guest_history_days: req.caller.type === 'guest' ? 7 : null,
  });
});

async function loadPortrait(id, caller) {
  if (!UUID.test(id)) throw notFound('Portrait');
  const { data, error } = await scopeToCaller(
    supabase.from('portraits').select('*').eq('id', id).not('photo_id', 'is', null), caller,
  ).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw notFound('Portrait');
  return data;
}

router.get('/portraits/:id', userOrGuest, async (req, res) => {
  const row = await loadPortrait(req.params.id, req.caller);
  res.json({ portrait: await format.portrait(row, req.caller) });
});

// The stored file as it is: no compositing, no re-encoding. A ?background= parameter is ignored.
router.get('/portraits/:id/download', userOrGuest, async (req, res) => {
  const row = await loadPortrait(req.params.id, req.caller);
  if (row.status !== 'ready' || !row.head_path) throw new ApiError(409, 'not_ready', "This portrait isn't ready yet.");

  const png = await storage.get(row.head_path);
  res.set({
    'Content-Type': 'image/png',
    'Content-Disposition': 'attachment; filename="petart-portrait.png"',
    'Cache-Control': 'no-store',
  });
  res.send(png);
});

module.exports = router;
