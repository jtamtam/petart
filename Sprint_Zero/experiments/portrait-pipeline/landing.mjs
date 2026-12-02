// Free: stages the ten end-to-end portraits (out/e2e/<dog>/portrait.png) in the form the landing
// page reads, without touching the website's own folder:
//   out/landing/<dog>.png    full size, the source
//   out/landing/<dog>.webp   1200 px wide, quality 85 (what the landing page shows)
//   out/landing/index.json   { "examples": [ { "dog": "A", "file": "A.webp", "placeholder": false } ] }
//   out/landing/sheet.jpg    all ten on one sheet, with what each cost and whether it passed
// To publish them, copy the folder's .png, .webp and index.json into client/src/assets/examples/.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { ROOT } from './lib.mjs';
import { sheet } from './noir2.mjs';

const out = (...p) => path.join(ROOT, 'out', ...p);
fs.mkdirSync(out('landing'), { recursive: true });
const examples = [], cells = [];
let total = 0;
for (const dog of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']) {
  const file = out('e2e', dog, 'portrait.png');
  if (!fs.existsSync(file)) { console.log(`Dog ${dog}: no portrait yet`); continue; }
  const meta = JSON.parse(fs.readFileSync(out('e2e', dog, 'meta.json'), 'utf8'));
  fs.copyFileSync(file, out('landing', `${dog}.png`));
  await sharp(file).resize(1200).webp({ quality: 85 }).toFile(out('landing', `${dog}.webp`));
  examples.push({ dog, file: `${dog}.webp`, placeholder: false });
  total += meta.cost.usd;
  const f = meta.framing;
  console.log(`Dog ${dog}: ${meta.quality.passed ? 'passes' : 'FAILS (' + meta.quality.problems.join(', ') + ')'} | ${meta.cost.pictures} picture(s), $${meta.cost.usd.toFixed(2)} | tilt ${f.tilt}°, turn ${Math.round(f.turn * 100)}%, head ${Math.round(f.headWidth * 100)}% wide, eyes at ${Math.round(f.eyeAt * 100)}%${f.neckFaded ? ', leftover neck faded' : ''}${f.outlined ? '' : ', NO OUTLINE'}`);
  cells.push({ jpg: await sharp(file).jpeg().toBuffer(), label: `Dog ${dog}\n${meta.quality.passed ? 'check passes' : 'CHECK FAILS: ' + meta.quality.problems.join(', ')} | ${meta.cost.pictures} picture(s), $${meta.cost.usd.toFixed(2)}` });
}
fs.writeFileSync(out('landing', 'index.json'), JSON.stringify({ examples }, null, 2));
const rows = [];
for (let i = 0; i < cells.length; i += 2) rows.push(cells.slice(i, i + 2));
if (cells.length) console.log('sheet:', await sheet(rows, out('landing', 'sheet.jpg')));
console.log(`${examples.length} portraits staged in ${out('landing')} | they cost $${total.toFixed(2)} together`);
