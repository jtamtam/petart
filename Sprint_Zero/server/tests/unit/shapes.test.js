// Request validation and response shapes for one photo per portrait and no colours.
const test = require('node:test');
const assert = require('node:assert/strict');
const { stubLib, lib, fakeSupabase } = require('./helpers');

stubLib('supabase', fakeSupabase().supabase);
stubLib('storage', { async signedUrl(p) { return `https://signed/${p}`; } });
stubLib('auth', { GUEST_DAYS: 7, scopeToCaller: (q) => q });

const { parsePhotoId } = lib('portraitValidation');
const { validateOrder } = lib('orderValidation');
const format = lib('format');

const PHOTO = '0f8e6c52-1b7a-4d2e-9c3f-6a5b4d3c2e1f';
const choosePhoto = (err) => err.status === 400 && err.code === 'validation_error'
  && err.message === 'Choose a photo first.' && err.extra.field === 'photo_id';

test('POST /api/portraits takes one photo_id', () => {
  assert.equal(parsePhotoId({ photo_id: PHOTO, turnstile_token: 'x' }), PHOTO);
  assert.equal(parsePhotoId({ photo_id: PHOTO.toUpperCase() }), PHOTO);
  assert.throws(() => parsePhotoId({}), choosePhoto);
  assert.throws(() => parsePhotoId(null), choosePhoto);
  assert.throws(() => parsePhotoId({ photo_id: 'not-a-uuid' }), choosePhoto);
  assert.throws(() => parsePhotoId({ photo_id: 42 }), choosePhoto);
  assert.throws(() => parsePhotoId({ photo_ids: [PHOTO] }), choosePhoto);
  assert.throws(() => parsePhotoId({ photo_id: PHOTO, photo_ids: [PHOTO] }), choosePhoto);
});

test('orders ignore any background field and store null', () => {
  const body = {
    portrait_id: PHOTO, print_size: '18x12', background: 'purple',
    customer: { full_name: 'Maria Okafor', email: 'maria.okafor@gmail.com' },
    shipping: { line1: '48 Hawthorne Street', city: 'Brooklyn', postal_code: '11225', country: 'United States' },
  };
  const { fields, clean } = validateOrder(body);
  assert.deepEqual(fields, {});
  assert.equal(clean.background, null);
  assert.equal(validateOrder({ ...body, background: undefined }).clean.background, null);
});

const row = (over = {}) => ({
  id: 'a3d9b7e1-4c2f-4e8a-b1d6-9f0e2c7a5b38', status: 'ready', head_path: 'heads/a3d9.png', width: 1536, height: 1024,
  photo_id: PHOTO, photo_ids: [PHOTO], failure: null, created_at: '2026-12-02T14:03:02Z',
  metadata: { photos: [{ index: 0, role: 'lead', why: 'close-up' }], dog: 'model free text' },
  user_id: null, guest_id: 'g', ...over,
});
const facts = (available = true, ordered = false) => ({
  availablePhotos: new Set(available ? [PHOTO] : []),
  orderedPortraits: new Set(ordered ? ['a3d9b7e1-4c2f-4e8a-b1d6-9f0e2c7a5b38'] : []),
});
const guest = { type: 'guest', guestId: 'g' };

test('a ready portrait has the contract shape, with its photo tip', async () => {
  const p = await format.portrait(row(), guest, facts());
  assert.deepEqual(Object.keys(p), ['id', 'status', 'image_url', 'width', 'height', 'photo_id', 'photo_available', 'ordered', 'failure', 'photo_tip', 'step', 'created_at', 'expires_at']);
  assert.equal(p.image_url, 'https://signed/heads/a3d9.png');
  assert.equal(p.photo_id, PHOTO);
  assert.equal(p.photo_available, true);
  assert.equal(p.failure, null);
  assert.equal(p.photo_tip, 'Taken very close: a photo from a step back gives a truer portrait.');
  assert.equal(p.expires_at, '2026-12-09T14:03:02.000Z');
});

test('generating and failed portraits have no image and no tip; failed is generation_failed', async () => {
  const gen = await format.portrait(row({ status: 'generating', head_path: null, metadata: { rate_limit_event_ids: [1] } }), guest, facts());
  assert.equal(gen.image_url, null);
  assert.equal(gen.width, null);
  assert.equal(gen.photo_tip, null);
  assert.equal(gen.failure, null);
  const failed = await format.portrait(row({ status: 'failed', head_path: null, failure: 'generation_failed' }), guest, facts(false));
  assert.equal(failed.failure, 'generation_failed');
  assert.equal(failed.photo_available, false);
  assert.equal(failed.photo_tip, null);
});

test('signed-in users and ordered portraits have no expiry', async () => {
  assert.equal((await format.portrait(row(), { type: 'user', id: 'u' }, facts())).expires_at, null);
  assert.equal((await format.portrait(row(), guest, facts(true, true))).expires_at, null);
});

test('an order no longer returns background', async () => {
  const o = await format.order({
    order_number: 'PA-1042', status: 'emailed', print_size: '18x12', background: 'green', portrait_id: 'p', file_path: 'orders/PA-1042.png',
    customer_name: 'Maria Okafor', customer_email: 'maria.okafor@gmail.com', ship_line1: '48 Hawthorne Street', ship_line2: null,
    ship_city: 'Brooklyn', ship_postal_code: '11225', ship_country: 'United States', created_at: '2026-12-02T14:06:40Z', user_id: null,
  });
  assert.deepEqual(Object.keys(o), ['order_number', 'status', 'print_size', 'portrait_id', 'file_url', 'customer', 'shipping', 'created_at']);
  assert.equal(o.shipping.line2, '');
});
