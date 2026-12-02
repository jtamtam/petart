// Test: can a vision model locate the pupils and the lip line precisely enough to register the eye line?
// Usage: node eyes.mjs <model> <head.png>...   Writes <dir>/landmarks-<model>.json and a debug overlay grid.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { openai, logSpend, W, H, EYE_LINE } from './lib.mjs';
const [model, ...files] = process.argv.slice(2);
const pt = { type: 'object', additionalProperties: false, required: ['x', 'y'], properties: { x: { type: 'integer' }, y: { type: 'integer' } } };
const SCHEMA = { type: 'object', additionalProperties: false, required: ['left_pupil', 'right_pupil', 'nose_centre', 'lip_line_centre'],
  properties: { left_pupil: pt, right_pupil: pt, nose_centre: pt, lip_line_centre: pt } };
// Prices per 1M tokens. gpt-4.1 is from the pricing page; the others are a deliberately high guess.
const PRICE = { 'gpt-4.1': [2, 8] }[model] || [10, 60];
const tiles = [];
await Promise.all(files.map(async (f, i) => {
  const grey = await sharp({ create: { width: W, height: H, channels: 3, background: '#808080' } }).composite([{ input: f }]).jpeg({ quality: 92 }).toBuffer();
  const body = {
    model,
    messages: [{ role: 'user', content: [
      { type: 'text', text: `This image is exactly ${W} pixels wide and ${H} pixels high: a dog's head on a grey background. Give pixel coordinates (x from the left edge, y from the top edge) of: the centre of the pupil of the eye on the LEFT side of the image, the centre of the pupil of the eye on the RIGHT side of the image, the centre of the nose leather, and the point where the line between the closed lips crosses the vertical centre of the muzzle.` },
      { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${grey.toString('base64')}`, detail: 'high' } }] }],
    response_format: { type: 'json_schema', json_schema: { name: 'landmarks', strict: true, schema: SCHEMA } },
  };
  if (model.startsWith('gpt-4')) body.temperature = 0; else body.reasoning_effort = 'low';
  try {
    const cacheFile = path.join(path.dirname(f), `landmarks-${model}.json`);
    const cached = fs.existsSync(cacheFile) && !process.env.FRESH;
    const r = cached ? { usage: { prompt_tokens: 0, completion_tokens: 0 } } : await openai.chat.completions.create(body);
    const lm = cached ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : JSON.parse(r.choices[0].message.content);
    const usd = (r.usage.prompt_tokens * PRICE[0] + r.usage.completion_tokens * PRICE[1]) / 1e6;
    if (!cached) logSpend({ step: 'landmarks', label: f, model, usd, priceIsGuess: !model.startsWith('gpt-4.1'), usage: { in: r.usage.prompt_tokens, out: r.usage.completion_tokens } });
    fs.writeFileSync(path.join(path.dirname(f), `landmarks-${model}.json`), JSON.stringify(lm));
    const eyeY = (lm.left_pupil.y + lm.right_pupil.y) / 2 / H;
    console.log(path.basename(path.dirname(f)).padEnd(10), `eyes y ${(eyeY * 100).toFixed(1)}% (L ${lm.left_pupil.x},${lm.left_pupil.y} R ${lm.right_pupil.x},${lm.right_pupil.y}) nose ${lm.nose_centre.x},${lm.nose_centre.y} lips y ${(lm.lip_line_centre.y / H * 100).toFixed(1)}% | tokens ${r.usage.prompt_tokens}/${r.usage.completion_tokens}`);
    const cross = (p, c) => `<line x1="${p.x - 26}" y1="${p.y}" x2="${p.x + 26}" y2="${p.y}" stroke="${c}" stroke-width="3"/><line x1="${p.x}" y1="${p.y - 26}" x2="${p.x}" y2="${p.y + 26}" stroke="${c}" stroke-width="3"/>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${cross(lm.left_pupil, '#00FF00')}${cross(lm.right_pupil, '#00FF00')}${cross(lm.nose_centre, '#FF00FF')}${cross(lm.lip_line_centre, '#FFFF00')}<text x="20" y="50" font-family="Helvetica" font-size="40" font-weight="700" fill="#fff">${path.basename(path.dirname(f))}</text></svg>`;
    // Crop to the lower part of the frame so the marks are large enough to judge by eye.
    const marked = await sharp(grey).composite([{ input: Buffer.from(svg) }]).png().toBuffer();
    tiles[i] = await sharp(marked).extract({ left: 256, top: 300, width: 1024, height: 724 }).resize(640).jpeg().toBuffer();
  } catch (e) { console.log(f, 'FAILED', e.status, e.message); }
}));
const ok = tiles.filter(Boolean), th = Math.round(640 * 724 / 1024);
const out = path.join(path.dirname(path.dirname(files[0])), `landmarks-${model}.jpg`);
await sharp({ create: { width: 3 * 648 + 8, height: Math.ceil(ok.length / 3) * (th + 8) + 8, channels: 3, background: '#333' } })
  .composite(ok.map((input, i) => ({ input, left: 8 + (i % 3) * 648, top: 8 + Math.floor(i / 3) * (th + 8) }))).jpeg({ quality: 88 }).toFile(out);
console.log('wrote', out);
