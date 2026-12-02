// Likeness check: the dog's real face (best input crops) next to generated heads.
// Usage: node likeness.mjs <out.jpg> <dog>=<headDir>[,<headDir>...] ...
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { ROOT } from './lib.mjs';
const [out, ...specs] = process.argv.slice(2);
const T = 380, pad = 8;
const layers = []; let maxCols = 0;
for (const [r, s] of specs.entries()) {
  const [dog, dirs] = s.split('=');
  const boxes = JSON.parse(fs.readFileSync(path.join(ROOT, 'out', `headbox-${dog}.json`), 'utf8'));
  const best = Object.entries(boxes).filter(([, b]) => b.head_visible).sort((a, b) => b[1].face_quality - a[1].face_quality).slice(0, 2).map(([f]) => f);
  const tiles = [];
  for (const f of best) tiles.push({ buf: await sharp(path.join(ROOT, 'in', '_crops', dog, f)).resize(T, T, { fit: 'cover' }).jpeg().toBuffer(), label: `${dog} photo` });
  while (tiles.length < 2) tiles.push(null);
  for (const dir of (dirs || '').split(',').filter(Boolean)) {
    const head = fs.readFileSync(path.join(dir, 'head.png'));
    // trim to the head and show it on mid-grey so both light and dark coats read
    const trimmed = await sharp(head).trim({ threshold: 5 }).toBuffer();
    const buf = await sharp({ create: { width: T, height: T, channels: 3, background: '#8a8a8a' } }).composite([{ input: await sharp(trimmed).resize(T, T, { fit: 'inside' }).toBuffer() }]).jpeg().toBuffer();
    tiles.push({ buf, label: path.basename(path.dirname(dir)) + '/' + path.basename(dir) });
  }
  maxCols = Math.max(maxCols, tiles.length);
  tiles.forEach((t, c) => { if (!t) return; const x = pad + c * (T + pad), y = pad + r * (T + pad);
    layers.push({ input: t.buf, left: x, top: y }, { input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${T}" height="26"><rect width="100%" height="100%" fill="#000" opacity="0.6"/><text x="6" y="18" font-family="Helvetica" font-size="14" fill="#fff">${t.label}</text></svg>`), left: x, top: y }); });
}
await sharp({ create: { width: maxCols * (T + pad) + pad, height: specs.length * (T + pad) + pad, channels: 3, background: '#333' } }).composite(layers).jpeg({ quality: 88 }).toFile(out);
console.log('wrote', out);
