// The photo tip shown under a finished portrait (docs/api-contract.md, "Photo tips").
// The portrait function says what kind of photo it was given, in meta.photos[0].why. The server
// maps that to one fixed sentence; anything else gives null. No model text ever reaches the page.
const PHOTO_TIPS = {
  'close-up': 'Taken very close: a photo from a step back gives a truer portrait.',
  'view from above': "Taken from above: a photo at your dog's eye level gives a truer portrait.",
  'side view': 'Taken from the side: a photo of your dog facing the camera gives a truer portrait.',
};

// `metadata` is portraits.metadata (the generator's meta), or null.
function photoTipFor(metadata) {
  const photos = metadata && Array.isArray(metadata.photos) ? metadata.photos : [];
  const why = photos[0] && photos[0].why;
  return typeof why === 'string' && Object.hasOwn(PHOTO_TIPS, why) ? PHOTO_TIPS[why] : null;
}

module.exports = { photoTipFor, PHOTO_TIPS };
