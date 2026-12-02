// peek-v2 registration, tested for free on heads already generated.
// Size is set by inter-pupil distance (stable across breeds), not by muzzle length.
// The frame is cropped just below the nose, so the mouth, jaw and neck never appear.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { COLOURS, W, H } from './lib.mjs';
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

async function outline(png) {
  const { data, info } = await sharp(png).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
  let top = info.height, left = info.width, right = -1, bottom = -1;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (data[y * info.width + x] > 128) { if (y < top) top = y; if (x < left) left = x; if (x > right) right = x; if (y > bottom) bottom = y; }
  return { top, left, right, bottom, width: info.width, height: info.height };
}

// mode 'nose': nose sits at noseLine, size by IPD. mode 'eye': eye midpoint at eyeLine, size by IPD.
export async function register2(png, lm, { targetIPD = Number(process.env.IPD || 0.27), band = (process.env.BAND || '0.56,0.80').split(',').map(Number), noseLine = 0.86, eyeLine = null, mode = 'nose' } = {}) {
  const src = await outline(png);
  const eye = { x: (lm.left_pupil.x + lm.right_pupil.x) / 2, y: (lm.left_pupil.y + lm.right_pupil.y) / 2 };
  const ipd = Math.hypot(lm.right_pupil.x - lm.left_pupil.x, lm.right_pupil.y - lm.left_pupil.y);
  // straighten a clear tilt (same rule as v1)
  const byEyes = Math.atan2(lm.right_pupil.y - lm.left_pupil.y, lm.right_pupil.x - lm.left_pupil.x) * 180 / Math.PI;
  const byMid = -Math.atan2(lm.lip_line_centre.x - eye.x, lm.lip_line_centre.y - eye.y) * 180 / Math.PI;
  const tilt = (Math.sign(byEyes) === Math.sign(byMid) && Math.min(Math.abs(byEyes), Math.abs(byMid)) > 2) ? Math.sign(byEyes) * Math.min(Math.abs(byEyes), Math.abs(byMid)) : 0;
  let image = png, turn = (p) => p;
  if (tilt !== 0) {
    image = await sharp(png).rotate(-tilt, { background: CLEAR }).png().toBuffer();
    const now = await sharp(image).metadata(), rad = -tilt * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
    turn = (p) => ({ x: (p.x - src.width / 2) * cos - (p.y - src.height / 2) * sin + now.width / 2, y: (p.x - src.width / 2) * sin + (p.y - src.height / 2) * cos + now.height / 2 });
  }
  // Size from inter-pupil distance, but clamped so a wide-eyed flat face (frenchie) is not shrunk to
  // nothing and a narrow-eyed dog is not blown up. The clamp is on head WIDTH, measured from the alpha.
  let scale = (targetIPD * W) / ipd;
  const nativeWidth = (src.right - src.left) / src.width; // head width at native scale, as a fraction of its own canvas (approx frame)
  const wantW = Math.max(band[0], Math.min(band[1], nativeWidth * scale)); // keep final head width in a sensible band
  scale = wantW / nativeWidth;
  if (mode === 'nose') {
    const nose = turn(lm.nose_centre);
    // Upright ears keep a margin of empty colour above them.
    const topY = turn({ x: lm.nose_centre.x, y: src.top }).y;
    const maxScale = ((noseLine - 0.06) * H) / (nose.y - topY);
    if (scale > maxScale) scale = maxScale;
    // The drawn head must run past the frame's bottom edge, or its own lower edge would show (this wins).
    const bottomY = Math.min(turn({ x: src.left, y: src.bottom }).y, turn({ x: src.right, y: src.bottom }).y);
    const minScale = ((1 - noseLine) * H + 6) / (bottomY - nose.y);
    if (scale < minScale) scale = minScale;
  }
  const anchor = mode === 'nose' ? turn(lm.nose_centre) : turn(eye);
  const anchorY = (mode === 'nose' ? noseLine : eyeLine) * H;
  const size = await sharp(image).metadata();
  const w = Math.round(size.width * scale), h = Math.round(size.height * scale);
  const scaled = await sharp(image).resize(w, h, { fit: 'fill', kernel: 'lanczos3' }).png().toBuffer();
  const noseX = turn(lm.nose_centre).x;
  const x = Math.round(W / 2 - noseX * scale), y = Math.round(anchorY - anchor.y * scale);
  const cut = { left: Math.max(0, -x), top: Math.max(0, -y) };
  cut.width = Math.min(w - cut.left, W - Math.max(0, x)); cut.height = Math.min(h - cut.top, H - Math.max(0, y));
  const visible = await sharp(scaled).extract(cut).toBuffer();
  const placed = await sharp({ create: { width: W, height: H, channels: 4, background: CLEAR } }).composite([{ input: visible, left: Math.max(0, x), top: Math.max(0, y) }]).raw().toBuffer();
  for (let i = 3; i < placed.length; i += 4) if (placed[i] < 10) placed[i] = 0;
  const final = await sharp(placed, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();
  const box = await outline(final);
  return { png: final, scale, tilt, eyeAt: (y + turn(eye).y * scale) / H, noseAt: (y + anchor.y * scale) / H, headWidth: (box.right - box.left) / W, headTop: box.top / H, reachesBottom: box.bottom >= H - 2 };
}

if (process.argv[1].endsWith('register2.mjs') && process.argv[2]) {
  const [sheet, modeArg, param, ...dirs] = process.argv.slice(2);
  const tw = 440, th = Math.round(tw * H / W), pad = 10, labelW = 150, names = Object.keys(COLOURS);
  const layers = [];
  for (const [r, dir] of dirs.entries()) {
    const lm = JSON.parse(fs.readFileSync(path.join(dir, 'landmarks-gpt-5.5.json'), 'utf8'));
    const opts = modeArg === 'nose' ? { mode: 'nose', noseLine: Number(param) } : { mode: 'eye', eyeLine: Number(param) };
    const reg = await register2(fs.readFileSync(path.join(dir, 'head.png')), lm, opts);
    const y = pad + r * (th + pad);
    const note = `${path.basename(dir).split('-')[0]}\nsize ${Math.round(reg.headWidth * 100)}%w\neyes ${Math.round(reg.eyeAt * 100)}%\nnose ${Math.round(reg.noseAt * 100)}%${reg.reachesBottom ? '' : '\nFLOATS'}`;
    const lines = note.split('\n');
    layers.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${labelW}" height="${th}">${lines.map((l, i) => `<text x="8" y="${26 + i * 22}" font-family="Helvetica" font-size="${i ? 13 : 18}" font-weight="${i ? 400 : 700}" fill="#fff">${l}</text>`).join('')}</svg>`), left: 0, top: y });
    for (const [c, name] of names.entries()) {
      const small = await sharp(reg.png).resize(tw, th).toBuffer();
      const tile = await sharp({ create: { width: tw, height: th, channels: 3, background: COLOURS[name] } }).composite([{ input: small }]).jpeg({ quality: 88 }).toBuffer();
      layers.push({ input: tile, left: labelW + pad + c * (tw + pad), top: y });
    }
    console.log(`${path.basename(dir).padEnd(12)} size ${Math.round(reg.headWidth*100)}%w eyes ${Math.round(reg.eyeAt*100)}% nose ${Math.round(reg.noseAt*100)}% ${reg.reachesBottom?'':'FLOATS'}`);
  }
  await sharp({ create: { width: labelW + names.length * (tw + pad) + pad, height: dirs.length * (th + pad) + pad, channels: 3, background: '#6b6b6b' } }).composite(layers).jpeg({ quality: 88 }).toFile(sheet);
  console.log('wrote', sheet);
}
