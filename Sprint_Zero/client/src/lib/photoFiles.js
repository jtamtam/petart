// Client-side pre-check for photos, mirroring the server's first two checks.
// A file that fails here is never sent. The server stays the authority.
export const MAX_BYTES = 15 * 1024 * 1024;
export const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif';

const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'];

const extension = (file) => (file.name.split('.').pop() || '').toLowerCase();

// HEIC often arrives with an empty MIME type, so the extension decides then.
export function isHeic(file) {
  return ['image/heic', 'image/heif'].includes(file.type) || ['heic', 'heif'].includes(extension(file));
}

const REFUSALS = {
  invalid_file_type: {
    message: 'Please upload a JPG, PNG, WEBP or HEIC photo.',
    tip: "Most phone photos work. Screenshots and PDFs of photos don't.",
  },
  file_too_large: {
    message: 'Photo must be under 15 MB.',
    tip: 'Try exporting the photo at a smaller size.',
  },
};

// Returns null when the file may be sent, or { message, tip } when it may not.
export function precheck(file) {
  const typeKnown = file.type && file.type !== 'application/octet-stream';
  const allowed = typeKnown ? TYPES.includes(file.type) : EXTENSIONS.includes(extension(file));
  if (!allowed) return REFUSALS.invalid_file_type;
  if (file.size > MAX_BYTES) return REFUSALS.file_too_large;
  return null;
}
