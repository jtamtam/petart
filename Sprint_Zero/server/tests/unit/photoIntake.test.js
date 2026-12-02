// Photo intake: the capture date and lens are read from the original, and the stored JPEG
// carries no metadata at all. Synthetic images only.
const test = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { lib } = require('./helpers');

const { intake } = lib('photoIntake');

const photo = (exif) => {
  let img = sharp({ create: { width: 1200, height: 900, channels: 3, background: '#7a6a5a' } }).jpeg();
  if (exif) img = img.withExif(exif);
  return img.toBuffer();
};

test('a photo with EXIF: takenAt and focal35 come back, and the JPEG has no EXIF left', async () => {
  const buf = await photo({
    IFD0: { Make: 'Phone' },
    IFD2: { DateTimeOriginal: '2025:06:01 10:20:30', FocalLengthIn35mmFilm: '26' },
    IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '51/1 30/1 0/1' },
  });
  const out = await intake(buf);
  assert.ok(out.takenAt instanceof Date);
  assert.equal(out.takenAt.getFullYear(), 2025);
  assert.equal(out.focal35, 26);
  assert.equal(out.width, 1200);
  assert.equal(out.height, 900);
  const meta = await sharp(out.jpeg).metadata();
  assert.equal(meta.format, 'jpeg');
  assert.equal(meta.exif, undefined);
});

test('a photo without EXIF gives nulls', async () => {
  const out = await intake(await photo(null));
  assert.equal(out.takenAt, null);
  assert.equal(out.focal35, null);
});

test('too small and unreadable photos are refused', async () => {
  const small = await sharp({ create: { width: 400, height: 300, channels: 3, background: '#888' } }).jpeg().toBuffer();
  await assert.rejects(intake(small), (err) => err.extra && err.extra.reason === 'image_too_small');
  const broken = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
  await assert.rejects(intake(broken), (err) => err.extra && err.extra.reason === 'unreadable_image');
  await assert.rejects(intake(Buffer.from('%PDF-1.4 not a photo at all')), (err) => err.extra && err.extra.reason === 'invalid_file_type');
});
