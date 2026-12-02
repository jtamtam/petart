// Free comparison: the same generated heads registered at several eye-line heights.
// Usage: node eyeline.mjs <out.jpg> <colour> <eyeLines comma> <lipLine> <dir>...   (dir has head.png + landmarks-gpt-5.5.json)
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { register, measure, onColour, COLOURS, W, H } from './lib.mjs';
const [out, colour, eyesArg, lipArg, ...dirs] = process.argv.slice(2);
const eyeLines = eyesArg.split(',').map(Number), lipLine = Number(lipArg), tw = 600, th = Math.round(tw * H / W), pad = 8;
const layers = [];
for (const [r, e] of eyeLines.entries()) for (const [c, dir] of dirs.entries()) {
  const lm = JSON.parse(fs.readFileSync(path.join(dir, 'landmarks-gpt-5.5.json'), 'utf8'));
  const reg = await register(fs.readFileSync(path.join(dir, 'head.png')), lm, { eyeLine: e, lipLine });
  const m = await measure(reg.png);
  const x = pad + c * (tw + pad), y = pad + r * (th + pad);
  const note = `${path.basename(dir)}  eyes ${Math.round(e * 100)}%  width ${Math.round((m.right - m.left) * 100)}%  lips ${Math.round(reg.lipAt * 100)}%${reg.bottomGapPx ? '  GAP ' + reg.bottomGapPx + 'px' : ''}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="${th}"><text x="8" y="22" font-family="Helvetica" font-size="15" font-weight="700" fill="#fff" stroke="#000" stroke-width="0.3">${note}</text></svg>`;
  layers.push({ input: await onColour(reg.png, COLOURS[colour], tw, th), left: x, top: y }, { input: Buffer.from(svg), left: x, top: y });
  console.log(note, `tilt ${reg.angle.toFixed(1)}deg`);
}
await sharp({ create: { width: dirs.length * (tw + pad) + pad, height: eyeLines.length * (th + pad) + pad, channels: 3, background: '#6b6b6b' } }).composite(layers).jpeg({ quality: 90 }).toFile(out);
console.log('wrote', out);
