// Turns uploaded bytes into one clean JPEG plus two facts about it, or throws a photo refusal.
//   1. type from the bytes (JPEG, PNG, WEBP, HEIC/HEIF)       -> invalid_file_type
//   2. HEIC/HEIF converted with heic-convert (first image)     -> unreadable_image
//   3. read with sharp, at most 50 megapixels                  -> unreadable_image
//   4. shortest side at least 512 px                           -> image_too_small
//   5. photoFacts() on the ORIGINAL upload (the HEIC itself for HEIC files): the capture date
//      and the 35mm-equivalent lens. Only these two values are kept. Free, nothing leaves here.
//   6. upright, sRGB, longest side at most 2048 px, JPEG q90, no metadata (EXIF and GPS gone)
// The uploaded bytes are never kept; only the returned JPEG is used from here on.
const sharp = require('sharp');
const { refusal } = require('./refusals');
const { photoFacts } = require('./generate'); // the portrait session's file; photoFacts is local and free

const MAX_BYTES = 15 * 1024 * 1024;
const MIN_SIDE = 512;
const MAX_SIDE = 2048;
const HEIF_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1']);

// 'jpeg' | 'png' | 'webp' | 'heif' | null, from the file's first bytes.
function sniff(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (buf.toString('latin1', 4, 8) === 'ftyp') {
    // ISO-BMFF: the major brand at 8..12, compatible brands from 16 to the end of the ftyp box.
    const boxEnd = Math.min(buf.readUInt32BE(0), buf.length);
    const brands = [buf.toString('latin1', 8, 12)];
    for (let i = 16; i + 4 <= boxEnd; i += 4) brands.push(buf.toString('latin1', i, i + 4));
    if (brands.some((b) => HEIF_BRANDS.has(b))) return 'heif';
  }
  return null;
}

async function heifToJpeg(buf) {
  const convert = require('heic-convert'); // loaded on first HEIC
  return Buffer.from(await convert({ buffer: buf, format: 'JPEG', quality: 0.95 }));
}

// Returns { jpeg, width, height, takenAt, focal35 } (takenAt a Date or null, focal35 a number or null).
async function intake(buf) {
  const type = sniff(buf);
  if (!type) throw refusal('invalid_file_type');
  if (buf.length > MAX_BYTES) throw refusal('file_too_large');

  let source = buf;
  if (type === 'heif') {
    try {
      source = await heifToJpeg(buf);
    } catch (err) {
      console.log('HEIC conversion failed:', err.message);
      throw refusal('unreadable_image');
    }
  }

  let meta;
  try {
    meta = await sharp(source, { limitInputPixels: 50_000_000 }).metadata();
  } catch (err) {
    console.log('Photo decode failed:', err.message);
    throw refusal('unreadable_image');
  }
  if (!meta.width || !meta.height) throw refusal('unreadable_image');
  if (Math.min(meta.width, meta.height) < MIN_SIDE) throw refusal('image_too_small');

  // Before re-encoding drops the EXIF data: read the two facts from the original bytes.
  const { takenAt, focal35 } = await photoFacts(buf);

  let output;
  try {
    output = await sharp(source, { limitInputPixels: 50_000_000 })
      .rotate() // apply EXIF orientation
      .toColourspace('srgb')
      .resize(MAX_SIDE, MAX_SIDE, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 90 }) // no withMetadata(): EXIF, GPS and ICC are dropped
      .toBuffer({ resolveWithObject: true });
  } catch (err) {
    console.log('Photo decode failed:', err.message);
    throw refusal('unreadable_image');
  }

  return {
    jpeg: output.data,
    width: output.info.width,
    height: output.info.height,
    takenAt: takenAt instanceof Date && !Number.isNaN(takenAt.getTime()) ? takenAt : null,
    focal35: Number.isInteger(focal35) && focal35 > 0 ? focal35 : null,
  };
}

module.exports = { intake, sniff, MAX_BYTES };
