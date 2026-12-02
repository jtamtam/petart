// Strings copied from docs/api-contract.md and docs/user-stories.md, for places where the API sends no text.
// When the API does send a message, the page shows the API's message instead.

// GET /api/usage has no message, so the create page picks the matching 429 text here.
export function limitMessage(usage) {
  if (!usage || usage.remaining > 0) return null;
  if (usage.limited_by === 'network_limit') {
    return 'Lots of portraits have been made from this network today. Create a free account, or come back later.';
  }
  if (usage.tier === 'verified') {
    return `You've made ${usage.daily_limit} portraits today. Come back later for more.`;
  }
  return `You've made ${usage.daily_limit} portraits today. Create a free account for 8 a day, or come back later.`;
}

export const GENERATION_FAILED = 'Something went wrong creating your portrait. Please try again.';

export const TURNSTILE_FAILED = 'Please complete the security check and try again.';

// The photo_missing text from POST /api/portraits, also used when a reload can't find the photo.
export const PHOTO_MISSING = 'Your photo is no longer available. Please add it again.';

export const ONE_PHOTO = 'One photo per portrait. We used the first one.';

export const PRIVACY_LINE =
  'Your photo is sent to Google (Gemini API) to make the portrait and to OpenAI to check it. We remove location data first.';
