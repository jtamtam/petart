// Deterministic placement for the peek crop: trim, straighten the bottom cut,
// scale to a fixed width, centre horizontally, sit the cut on the bottom edge.
import sharp from 'sharp';
import fs from 'node:fs';
const spec = JSON.parse(fs.readFileSync(new URL('./portrait-spec.json', import.meta.url)));
const W = spec.canvas.width, H = spec.canvas.height, HEAD_W = Math.round(W * 0.70);
const rows = [];
for (const dog of ['dogA', 'dogB', 'dogC']) {
  const trimmed = await sharp(`out/${dog}/head.png`).trim({ threshold: 1 }).toBuffer();
  const m = await sharp(trimmed).metadata();
  const straight = await sharp(trimmed).extract({ left: 0, top: 0, width: m.width, height: m.height - 3 }).toBuffer();
  let head = await sharp(straight).resize({ width: HEAD_W }).toBuffer();
  let hm = await sharp(head).metadata();
  if (hm.height > H * 0.8) { head = await sharp(straight).resize({ height: Math.round(H * 0.8) }).toBuffer(); hm = await sharp(head).metadata(); }
  const tiles = [];
  for (const [name, hex] of Object.entries(spec.backgrounds)) {
    const img = await sharp({ create: { width: W, height: H, channels: 4, background: hex } })
      .composite([{ input: head, left: Math.round((W - hm.width) / 2), top: H - hm.height }]).png().toBuffer();
    fs.writeFileSync(`out/${dog}/final-${name}.png`, img);
    tiles.push(await sharp(img).resize(300).toBuffer());
  }
  rows.push(tiles);
}
await sharp({ create: { width: 310 * 5, height: 210 * 3, channels: 3, background: '#cccccc' } })
  .composite(rows.flatMap((t, r) => t.map((input, c) => ({ input, left: c * 310, top: r * 210 }))))
  .jpeg({ quality: 90 }).toFile('out/v2-sheet.jpg');
