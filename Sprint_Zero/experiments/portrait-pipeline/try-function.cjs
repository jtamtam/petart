// Calls the real server function on a folder of prepared photos and writes a 5-colour sheet.
// Usage: NODE_PATH=./node_modules node try-function.cjs <dog> [<dog> ...]
// (NODE_PATH lends this folder's `sharp` to the server code until the server installs its own.)
const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '../../server/.env'), quiet: true });
const { generateHead, onColour, BACKGROUNDS } = require('../../server/lib/generate');
const sharp = require('sharp');

(async () => {
  const tiles = [];
  for (const dog of process.argv.slice(2)) {
    const dir = path.join(__dirname, 'in', dog);
    const photos = fs.readdirSync(dir).filter((f) => /\.jpe?g$/i.test(f)).sort().map((f) => fs.readFileSync(path.join(dir, f)));
    const t0 = Date.now();
    const result = await generateHead(photos, { onStep: (s) => console.log(`[${dog}] ${s}`) });
    const out = path.join(__dirname, 'out', 'function', dog);
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'head.png'), result.png);
    fs.writeFileSync(path.join(out, 'meta.json'), JSON.stringify(result.meta, null, 2));
    console.log(`[${dog}] ${Math.round((Date.now() - t0) / 1000)}s ${result.width}x${result.height}`, JSON.stringify({ framing: result.meta.framing, quality: result.meta.quality }));
    const row = [];
    for (const colour of Object.keys(BACKGROUNDS)) row.push(await sharp(await onColour(result.png, colour)).resize(760).toBuffer());
    tiles.push(row);
  }
  await sharp({ create: { width: 780, height: tiles.length * 517 + 10, channels: 3, background: '#6b6b6b' } })
    .composite(tiles.flatMap((row, r) => row.map((input, c) => ({ input, left: 10 + c * 770, top: 10 + r * 517 })))).jpeg({ quality: 88 })
    .toFile(path.join(__dirname, 'out', 'function', 'sheet.jpg'));
  console.log('sheet written');
})().catch((e) => { console.error('FAILED', e.code || '', e.message, e.extra || ''); process.exit(1); });
