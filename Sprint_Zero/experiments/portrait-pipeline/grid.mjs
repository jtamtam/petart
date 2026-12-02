// Debug grid: one colour, any head.png files, optional guide line at the eye-line height.
// Usage: node grid.mjs <out.jpg> <colour> <cols> <tileW> <line|noline> <head.png>...
import sharp from 'sharp';
import path from 'node:path';
import { COLOURS, onColour, EYE_LINE, W, H } from './lib.mjs';
const [out, colour, colsArg, tileArg, lineArg, ...files] = process.argv.slice(2);
const cols = Number(colsArg), tw = Number(tileArg), th = Math.round(tw * H / W), pad = 8;
const layers = [];
for (const [i, f] of files.entries()) {
  const x = pad + (i % cols) * (tw + pad), y = pad + Math.floor(i / cols) * (th + pad);
  const name = path.basename(path.dirname(f));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="${th}">${lineArg === 'line' ? `<line x1="0" y1="${th * EYE_LINE}" x2="${tw}" y2="${th * EYE_LINE}" stroke="#FFE600" stroke-width="1.5"/>` : ''}<text x="8" y="22" font-family="Helvetica" font-size="16" font-weight="700" fill="#fff" stroke="#000" stroke-width="0.4">${name}</text></svg>`;
  layers.push({ input: await onColour(f, COLOURS[colour], tw, th), left: x, top: y }, { input: Buffer.from(svg), left: x, top: y });
}
const rows = Math.ceil(files.length / cols);
await sharp({ create: { width: cols * (tw + pad) + pad, height: rows * (th + pad) + pad, channels: 3, background: '#6b6b6b' } }).composite(layers).jpeg({ quality: 90 }).toFile(out);
console.log('wrote', out);
