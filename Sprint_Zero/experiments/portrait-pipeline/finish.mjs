// Deterministic finishing: level the eyes (fix head tilt), cut at the bottom of the lower lip,
// place on a landscape canvas. Usage: node finish.mjs <dir1> [dir2 ...]  (dir contains head.png)
import fs from 'node:fs';
import dotenv from 'dotenv';
import OpenAI from 'openai';
import sharp from 'sharp';
dotenv.config({ path: '/Users/jtam/Documents/petart/Sprint_Zero/server/.env' });
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const spec = JSON.parse(fs.readFileSync(new URL('./portrait-spec.json', import.meta.url)));
const W = 1536, H = 1024, EYE_LINE = Math.round(H * 0.55), MAX_HEAD_W = Math.round(W * 0.75), LIP_MARGIN = 0.02, MAX_ASYM = 0.04;
const num = (d) => ({ type: 'number', description: d });
const SCHEMA = { type: 'object', additionalProperties: false,
  required: ['nose_x', 'left_eye_x', 'left_eye_y', 'right_eye_x', 'right_eye_y', 'nose_bottom_y', 'lower_lip_bottom_y'],
  properties: {
    nose_x: num('Horizontal centre of the nose, x fraction.'),
    left_eye_x: num('Centre of the pupil of the eye on the LEFT side of the image, x as fraction 0-1 of width.'),
    left_eye_y: num('Same pupil, y as fraction 0-1 of height.'),
    right_eye_x: num('Centre of the pupil of the eye on the RIGHT side of the image, x fraction.'),
    right_eye_y: num('Same pupil, y fraction.'),
    nose_bottom_y: num('Lowest point of the nose leather, y fraction.'),
    lower_lip_bottom_y: num('Lowest edge of the lower lip / bottom of the mouth at the centre (NOT the chin, NOT chest fur), y fraction.'),
  } };

async function landmarks(png) {
  const preview = await sharp(png).flatten({ background: '#bbbbbb' }).jpeg().toBuffer();
  const r = await openai.chat.completions.create({ model: 'gpt-4.1', temperature: 0,
    messages: [{ role: 'user', content: [
      { type: 'text', text: 'Dog head on grey. Give positions as fractions of image width/height (0,0 = top-left).' },
      { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${preview.toString('base64')}`, detail: 'high' } }] }],
    response_format: { type: 'json_schema', json_schema: { name: 'landmarks', strict: true, schema: SCHEMA } } });
  return { lm: JSON.parse(r.choices[0].message.content), preview };
}

const tiles = [];
for (const dir of process.argv.slice(2)) {
  const name = dir.split('/').pop();
  let head = await sharp(`${dir}/head.png`).trim({ threshold: 1 }).png().toBuffer();
  let m = await sharp(head).metadata();
  // 1. Level the eyes.
  const first = (await landmarks(head)).lm;
  const angle = Math.atan2((first.right_eye_y - first.left_eye_y) * m.height, (first.right_eye_x - first.left_eye_x) * m.width) * 180 / Math.PI;
  const fix = Math.abs(angle) > 1 && Math.abs(angle) < 15 ? -angle : 0;
  if (fix) head = await sharp(head).rotate(fix, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer().then((b) => sharp(b).trim({ threshold: 1 }).png().toBuffer());
  m = await sharp(head).metadata();
  // 2. Measure again on the levelled head and cut at the bottom of the lower lip.
  const { lm, preview } = await landmarks(head);
  const cutY = Math.min(m.height, Math.round(m.height * (lm.lower_lip_bottom_y + LIP_MARGIN)));
  const eyeY = m.height * (lm.left_eye_y + lm.right_eye_y) / 2;
  const asym = (lm.nose_x - (lm.left_eye_x + lm.right_eye_x) / 2) / (lm.right_eye_x - lm.left_eye_x);
  console.log(name, 'symmetry offset', (asym * 100).toFixed(1) + '% of eye distance', Math.abs(asym) > MAX_ASYM ? 'FAIL -> would retry' : 'pass');
  console.log(name, 'tilt', angle.toFixed(1), 'deg, corrected by', fix.toFixed(1), '| cut at', cutY, 'of', m.height, JSON.stringify(lm));
  const line = (y, c) => ({ input: { create: { width: m.width, height: 4, channels: 4, background: c } }, left: 0, top: Math.min(m.height - 4, Math.round(y * m.height)) });
  const dbg = await sharp(preview).composite([line(lm.left_eye_y, '#00ff00'), line(lm.nose_bottom_y, '#ff00ff'), line(lm.lower_lip_bottom_y + LIP_MARGIN, '#ffff00')]).jpeg().toBuffer();
  await sharp(dbg).resize({ height: 400 }).toFile(`${dir}/landmarks.jpg`);
  let cut = await sharp(head).extract({ left: 0, top: 0, width: m.width, height: cutY }).png().toBuffer();
  // 3. Scale to fit the box and sit the cut on the bottom edge, centred.
  // Eye-line rule: eyes always at EYE_LINE, mouth cut always on the bottom edge.
  let scale = (H - EYE_LINE) / (cutY - eyeY);
  if (m.width * scale > MAX_HEAD_W) scale = MAX_HEAD_W / m.width;
  cut = await sharp(cut).resize({ width: Math.round(m.width * scale) }).toBuffer();
  const cm = await sharp(cut).metadata();
  for (const [bg, hex] of Object.entries(spec.backgrounds)) {
    const img = await sharp({ create: { width: W, height: H, channels: 4, background: hex } })
      .composite([{ input: cut, left: Math.round((W - cm.width) / 2), top: H - cm.height }]).png().toBuffer();
    fs.writeFileSync(`${dir}/final-${bg}.png`, img);
    if (['black', 'red', 'blue'].includes(bg)) tiles.push(await sharp(img).resize(400).toBuffer());
  }
}
await sharp({ create: { width: 410 * 3, height: 277 * (tiles.length / 3), channels: 3, background: '#cccccc' } })
  .composite(tiles.map((input, i) => ({ input, left: (i % 3) * 410, top: Math.floor(i / 3) * 277 })))
  .jpeg({ quality: 90 }).toFile('out/v5-sheet.jpg');
