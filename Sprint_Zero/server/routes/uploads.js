// POST /api/uploads                 - upload + dog check (stored only if it passes)
// GET  /api/uploads/:id             - one upload with its portraits
// POST /api/uploads/:id/portraits   - generate a portrait (first or regeneration)
const express = require('express');
const crypto = require('crypto');
const multer = require('multer');
const { imageSize } = require('image-size');
const { supabase } = require('../lib/supabase');
const { userOrGuest, ownerFields, scopeToCaller } = require('../lib/auth');
const { ApiError, notFound, UUID } = require('../lib/errors');
const rateLimit = require('../lib/rateLimit');
const storage = require('../lib/storage');
const format = require('../lib/format');
const dogCheck = require('../lib/dogCheck');
const { generatePortrait } = require('../lib/generate');
const { BACKGROUNDS } = require('../prompts/classical-v1');

const router = express.Router();

const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const DETECTED = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const MIN_SIDE = 512;

const invalidType = () => new ApiError(400, 'invalid_file_type', 'Please upload a JPG, PNG or WEBP photo.');
const missingFile = () => new ApiError(400, 'missing_file', 'Please choose a photo to upload.');

// Photos stay in memory; nothing touches storage until the dog check passes.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (file.fieldname !== 'photo') return cb(null, false);
    if (!TYPES[file.mimetype]) {
      req.badFileType = true;
      return cb(null, false);
    }
    cb(null, true);
  },
}).single('photo');

function receivePhoto(req, res, next) {
  upload(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return next(new ApiError(413, 'file_too_large', 'Photo must be under 15 MB.'));
    if (err instanceof multer.MulterError) return next(missingFile());
    next(err);
  });
}

async function loadUpload(id, caller) {
  if (!UUID.test(id)) throw notFound('Upload');
  const { data, error } = await scopeToCaller(supabase.from('uploads').select('*').eq('id', id), caller).maybeSingle();
  if (error) throw error;
  if (!data) throw notFound('Upload');
  return data;
}

async function portraitsFor(uploadId) {
  const { data, error } = await supabase
    .from('portraits').select('*').eq('upload_id', uploadId).order('created_at', { ascending: true });
  if (error) throw error;
  return data;
}

router.post('/uploads', userOrGuest, receivePhoto, async (req, res) => {
  // 1. file present  2. type  3. size (multer)  4. decode + minimum dimension
  if (req.badFileType) throw invalidType();
  if (!req.file || !req.file.buffer.length) throw missingFile();

  let dims;
  try {
    dims = imageSize(req.file.buffer);
  } catch {
    throw invalidType();
  }
  const mimetype = DETECTED[dims.type];
  if (!mimetype) throw invalidType();
  if (Math.min(dims.width, dims.height) < MIN_SIDE) {
    throw new ApiError(422, 'image_too_small', 'This photo is too small — please use a larger one.');
  }

  // 5. rate limit (a rejected photo still counts as a check)
  const eventId = await rateLimit.consume('check', req);

  // 6. OpenAI vision check
  let verdict;
  try {
    verdict = await dogCheck.checkPhoto(req.file.buffer, mimetype);
  } catch (err) {
    console.error('Dog check failed:', err.message);
    await rateLimit.release(eventId);
    throw new ApiError(502, 'check_failed', "We couldn't check your photo right now. Please try again.");
  }

  const reason = dogCheck.rejection(verdict);
  if (reason) {
    console.log(`Photo rejected: ${reason} | ${JSON.stringify(verdict)}`);
    throw new ApiError(422, reason, dogCheck.MESSAGES[reason]);
  }

  // Passed: now (and only now) store the original.
  const id = crypto.randomUUID();
  const path = `uploads/${id}.${TYPES[mimetype]}`;
  await storage.put(path, req.file.buffer, mimetype);
  const { data: row, error } = await supabase
    .from('uploads')
    .insert({ id, ...ownerFields(req.caller), storage_path: path, dog_check: verdict })
    .select('*')
    .single();
  if (error) {
    await storage.remove(path);
    throw error;
  }

  res.status(201).json({ upload: await format.upload(row, []) });
});

router.get('/uploads/:id', userOrGuest, async (req, res) => {
  const row = await loadUpload(req.params.id, req.caller);
  res.json({ upload: await format.upload(row, await portraitsFor(row.id)) });
});

router.post('/uploads/:id/portraits', userOrGuest, async (req, res) => {
  req.setTimeout(150_000);
  res.setTimeout(150_000);

  const background = req.body && req.body.background;
  if (typeof background !== 'string' || !BACKGROUNDS[background]) {
    throw new ApiError(400, 'validation_error', 'Background must be one of black, white, red, green, blue.', { field: 'background' });
  }

  const uploadRow = await loadUpload(req.params.id, req.caller);
  const existing = await portraitsFor(uploadRow.id);
  if (existing.length >= format.MAX_PORTRAITS) {
    throw new ApiError(409, 'regeneration_limit_reached', "You've used all retries for this photo — upload a new photo to start again.");
  }

  // Rate limit is checked before OpenAI; a failed generation gives the event back.
  const eventId = await rateLimit.consume('generate', req);

  let result;
  try {
    const photo = await storage.get(uploadRow.storage_path);
    const ext = uploadRow.storage_path.split('.').pop();
    result = await generatePortrait(photo, DETECTED[ext], background);
  } catch (err) {
    console.error('Generation failed:', err.message);
    await rateLimit.release(eventId);
    throw new ApiError(502, 'generation_failed', 'Something went wrong creating your portrait. Please try again.');
  }

  const id = crypto.randomUUID();
  const path = `portraits/${id}.png`;
  await storage.put(path, result.png, 'image/png');
  const { data: row, error } = await supabase
    .from('portraits')
    .insert({
      id,
      upload_id: uploadRow.id,
      ...ownerFields(req.caller),
      background,
      storage_path: path,
      width: result.width,
      height: result.height,
      prompt_version: result.promptVersion,
    })
    .select('*')
    .single();
  if (error) throw error;

  res.status(201).json({
    portrait: await format.portrait(row),
    regenerations_left: format.regenerationsLeft(existing.length + 1),
  });
});

module.exports = router;
