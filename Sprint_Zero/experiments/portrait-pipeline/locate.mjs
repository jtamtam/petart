// Locate nose bottom and chin on a generated head, then cut deterministically between them.
// Usage: node locate.mjs <cutFraction> <dir1> [dir2 ...]   (dir contains head.png)
import fs from 'node:fs';
import dotenv from 'dotenv';
import OpenAI from 'openai';
import sharp from 'sharp';
dotenv.config({ path: '/Users/jtam/Documents/petart/Sprint_Zero/server/.env' });
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const spec = JSON.parse(fs.readFileSync(new URL('./portrait-spec.json', import.meta.url)));
const [fracArg, ...dirs] = process.argv.slice(2);
const FRAC = Number(fracArg);
const W = 1536, H = 1024, HEAD_W = Math.round(W * 0.62);

const SCHEMA = { type: 'object', additionalProperties: false, required: ['nose_bottom_y', 'mouth_line_y', 'chin_bottom_y'],
  properties: {
    nose_bottom_y: { type: 'number', description: 'Fraction 0-1 of image height: lowest point of the nose leather (nostrils), where it meets the upper lip.' },
    mouth_line_y: { type: 'number', description: 'Fraction 0-1: the line where upper and lower lips meet, at the centre.' },
    chin_bottom_y: { type: 'number', description: 'Fraction 0-1: lowest point of the chin / lower jaw.' } } };

const tiles = [];
for (const dir of dirs) {
  // Trim first so the model sees the head filling the frame (better precision).
  const trimmed = await sharp(`${dir}/head.png`).trim({ threshold: 1 }).png().toBuffer();
  const m = await sharp(trimmed).metadata();
  const preview = await sharp(trimmed).flatten({ background: '#bbbbbb' }).jpeg().toBuffer();
  const r = await openai.chat.completions.create({ model: 'gpt-4.1', temperature: 0,
    messages: [{ role: 'user', content: [
      { type: 'text', text: 'This is a dog head on a grey background. Give vertical positions as fractions of the image height (0 = top edge, 1 = bottom edge).' },
      { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${preview.toString('base64')}`, detail: 'high' } }] }],
    response_format: { type: 'json_schema', json_schema: { name: 'landmarks', strict: true, schema: SCHEMA } } });
  const lm = JSON.parse(r.choices[0].message.content);
  const cutY = Math.round(m.height * (lm.nose_bottom_y + FRAC * (lm.chin_bottom_y - lm.nose_bottom_y)));
  console.log(dir.split('/').pop(), JSON.stringify(lm), 'cut at', cutY, 'of', m.height);
  // Draw guide lines on a debug copy so we can check the landmark accuracy by eye.
  const line = (y, c) => ({ input: { create: { width: m.width, height: 4, channels: 4, background: c } }, left: 0, top: Math.round(y * m.height) });
  await sharp(preview).composite([line(lm.nose_bottom_y, '#ff00ff'), line(lm.mouth_line_y, '#00ffff'), line(lm.chin_bottom_y, '#ffff00')])
    .jpeg().toBuffer().then((b) => sharp(b).resize({ height: 400 }).toFile(`${dir}/landmarks.jpg`));
  let head = await sharp(trimmed).extract({ left: 0, top: 0, width: m.width, height: cutY }).resize({ width: HEAD_W }).toBuffer();
  let hm = await sharp(head).metadata();
  if (hm.height > H * 0.78) { head = await sharp(head).resize({ height: Math.round(H * 0.78) }).toBuffer(); hm = await sharp(head).metadata(); }
  for (const [name, hex] of Object.entries(spec.backgrounds)) {
    const img = await sharp({ create: { width: W, height: H, channels: 4, background: hex } })
      .composite([{ input: head, left: Math.round((W - hm.width) / 2), top: H - hm.height }]).png().toBuffer();
    fs.writeFileSync(`${dir}/cut-${name}.png`, img);
    if (name === 'red' || name === 'blue' || name === 'black') tiles.push(await sharp(img).resize(400).toBuffer());
  }
}
await sharp({ create: { width: 410 * 3, height: 277 * dirs.length, channels: 3, background: '#cccccc' } })
  .composite(tiles.map((input, i) => ({ input, left: (i % 3) * 410, top: Math.floor(i / 3) * 277 })))
  .jpeg({ quality: 90 }).toFile(`out/cut-sheet-${FRAC}.jpg`);
