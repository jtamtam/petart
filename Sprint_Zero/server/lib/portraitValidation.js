// Validates the POST /api/portraits body: exactly one photo, as `photo_id`.
// Missing, not a UUID, or the old `photo_ids` array -> 400 "Choose a photo first."
const { ApiError, UUID } = require('./errors');

function parsePhotoId(body) {
  const b = body || {};
  const id = b.photo_id;
  if (b.photo_ids !== undefined || typeof id !== 'string' || !UUID.test(id.trim())) {
    throw new ApiError(400, 'validation_error', 'Choose a photo first.', { field: 'photo_id' });
  }
  return id.trim().toLowerCase();
}

module.exports = { parsePhotoId };
