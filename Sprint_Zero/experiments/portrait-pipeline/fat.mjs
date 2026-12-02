// Free: puts drawn pictures side by side at the same eye distance, eyes on the same line, so the
// width of the face can be compared. Usage: node fat.mjs <sheet-name> <round/name[=label]> ...
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { ROOT } from './lib.mjs';
const [name, ...jobs] = process.argv.slice(2), T = 760, cells = [];
for (const job of jobs) {
  const [from, label = from] = job.split('='), dir = path.join(ROOT, 'out', from);
  const m = JSON.parse(fs.readFileSync(path.join(dir, 'marks.json'), 'utf8')), raw = path.join(dir, 'raw.png');
  const L = m.left_pupil, R = m.right_pupil, apart = Math.hypot(R.x - L.x, R.y - L.y), s = (0.27 * T) / apart; // eyes 27% of the tile apart
  const w = Math.round(m.width * s), h = Math.round(m.height * s), cx = ((L.x + R.x) / 2) * s, cy = ((L.y + R.y) / 2) * s;
  const scaled = await sharp(raw).resize(w, h).toBuffer();
  const left = Math.round(T / 2 - cx), top = Math.round(T * 0.42 - cy);
  const cut = { left: Math.max(0, -left), top: Math.max(0, -top) };
  cut.width = Math.min(w - cut.left, T - Math.max(0, left)); cut.height = Math.min(h - cut.top, T - Math.max(0, top));
  const tile = await sharp({ create: { width: T, height: T, channels: 3, background: '#000' } }).composite([{ input: await sharp(scaled).extract(cut).toBuffer(), left: Math.max(0, left), top: Math.max(0, top) },
    { input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${T}" height="60"><text x="10" y="24" font-family="Helvetica" font-size="18" font-weight="700" fill="#fff">${label}</text><text x="10" y="46" font-family="Helvetica" font-size="14" fill="#fff">head ${((m.head_right_x - m.head_left_x) / apart).toFixed(2)} eye-distances wide, eyes to nose ${((m.nose_centre.y - (L.y + R.y) / 2) / apart).toFixed(2)}</text></svg>`), left: 0, top: 0 }]).jpeg().toBuffer();
  cells.push({ input: tile, left: cells.length * (T + 8), top: 0 });
  console.log(label, 'head width / eye distance', ((m.head_right_x - m.head_left_x) / apart).toFixed(2), '| eyes-to-nose / eye distance', ((m.nose_centre.y - (L.y + R.y) / 2) / apart).toFixed(2));
}
const file = path.join(ROOT, 'out', 'review', `${name}.jpg`);
await sharp({ create: { width: cells.length * (T + 8) - 8, height: T, channels: 3, background: '#666' } }).composite(cells).jpeg({ quality: 88 }).toFile(file);
console.log(file);
