// POST /api/photos      - screen one photo; store it (as a clean JPEG) only if it passes
// GET  /api/photos/:id  - one accepted photo, to reload the create page
const express = require('express');
const crypto = require('crypto');
const multer = require('multer');
const { supabase } = require('../lib/supabase');
const { userOrGuest, ownerFields, scopeToCaller } = require('../lib/auth');
const { ApiError, notFound, UUID } = require('../lib/errors');
const { refusal } = require('../lib/refusals');
const { intake, MAX_BYTES } = require('../lib/photoIntake');
const { checkPhoto } = require('../lib/photoCheck');
const { isStubbed } = require('../lib/openai');
const meter = require('../lib/openaiMeter');
const spendCap = require('../lib/spendCap');
const rateLimit = require('../lib/rateLimit');
const storage = require('../lib/storage');
const format = require('../lib/format');

const router = express.Router();

const missingFile = () => new ApiError(400, 'missing_file', 'Please choose a photo to upload.');

// The upload stays in memory; nothing is stored until the photo passes.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1 } }).single('photo');

function receivePhoto(req, res, next) {
  upload(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return next(refusal('file_too_large'));
    if (err instanceof multer.MulterError) return next(missingFile());
    next(err);
  });
}

router.post('/photos', userOrGuest, receivePhoto, async (req, res) => {
  // 1-6. File present, type from bytes, size, HEIC conversion, decode, minimum size,
  // capture date and lens from the original, normalise.
  if (!req.file || !req.file.buffer.length) throw missingFile();
  const { jpeg, width, height, takenAt, focal35 } = await intake(req.file.buffer);
  req.file.buffer = null; // the uploaded bytes are not used again

  // 7. Rate limit. 8. Spend gate.
  const eventIds = await rateLimit.consumePhotoCheck(req.caller, req.ip);
  let hold;
  try {
    hold = await spendCap.gate('photo_check', { stubbed: isStubbed() });
  } catch (err) {
    await rateLimit.release(eventIds);
    throw err;
  }

  // 9. The vision check, metered as a photo check.
  let result;
  try {
    result = await meter.run({ kind: 'photo_check' }, () => checkPhoto(jpeg, req.file.originalname));
  } catch (err) {
    console.error('Photo check failed:', err.message);
    await rateLimit.release(eventIds);
    throw new ApiError(502, 'check_failed', "We couldn't check your photo right now. Please try again.");
  } finally {
    await meter.settled();
    hold.release();
  }

  // 10. Refused: nothing stored. Accepted: store the JPEG and the row. taken_at and focal35 are
  // kept for the portrait and never returned (format.photo leaves them out).
  if (result.refusal) {
    console.log(`Photo refused: ${result.refusal} | ${JSON.stringify(result.verdict)}`);
    throw refusal(result.refusal);
  }

  const id = crypto.randomUUID();
  const path = `photos/${id}.jpg`;
  await storage.put(path, jpeg, 'image/jpeg');
  const check = { model: result.model, verdict: result.verdict };
  const { data: row, error } = await supabase.from('photos')
    .insert({
      id, ...ownerFields(req.caller), storage_path: path, width, height, check,
      taken_at: takenAt ? takenAt.toISOString() : null, focal35,
    })
    .select('*').single();
  if (error) {
    await storage.remove(path);
    throw new Error(error.message);
  }
  res.status(201).json({ photo: await format.photo(row) });
});

router.get('/photos/:id', userOrGuest, async (req, res) => {
  if (!UUID.test(req.params.id)) throw notFound('Photo');
  const { data, error } = await scopeToCaller(supabase.from('photos').select('*').eq('id', req.params.id), req.caller).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw notFound('Photo');
  res.json({ photo: await format.photo(data) });
});

module.exports = router;
