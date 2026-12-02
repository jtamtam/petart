// The photo tip: a fixed sentence from meta.photos[0].why, anything else null.
const test = require('node:test');
const assert = require('node:assert/strict');
const { lib } = require('./helpers');

const { photoTipFor } = lib('photoTips');
const meta = (why) => ({ photos: [{ index: 0, role: 'lead', why }] });

test('close-up, view from above and side view map to the contract sentences', () => {
  assert.equal(photoTipFor(meta('close-up')), 'Taken very close: a photo from a step back gives a truer portrait.');
  assert.equal(photoTipFor(meta('view from above')), "Taken from above: a photo at your dog's eye level gives a truer portrait.");
  assert.equal(photoTipFor(meta('side view')), 'Taken from the side: a photo of your dog facing the camera gives a truer portrait.');
});

test('anything else gives null', () => {
  assert.equal(photoTipFor(meta('most trustworthy view')), null);
  assert.equal(photoTipFor(meta('whole photo')), null);
  assert.equal(photoTipFor(meta('Close-up')), null);
  assert.equal(photoTipFor(meta('toString')), null);
  assert.equal(photoTipFor({ photos: [] }), null);
  assert.equal(photoTipFor({ promptVersion: 'stub' }), null);
  assert.equal(photoTipFor({ rate_limit_event_ids: [1, 2] }), null);
  assert.equal(photoTipFor(null), null);
});
