// Free: re-applies saved head outlines (out/o1/<picture>/outline.json) with other margins, to tune them.
// Usage: node remask.mjs <grow> <feather> <core> <round/name> ...   (see MASK in the recipe)
// Any leftover neck areas saved in check.json are faded too.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import { ROOT } from './lib.mjs';
const require = createRequire(import.meta.url);
const spec = require('../../server/prompts/noir-v3.js');
const { steps } = require('../../server/lib/generate.js');
const [grow, feather, core, ...pictures] = process.argv.slice(2);
spec.MASK.grow = Number(grow); spec.MASK.feather = Number(feather); spec.MASK.core = Number(core);
for (const from of pictures) {
  const key = from.split('/').join('-'), dir = path.join(ROOT, 'out', 'o1', key);
  const raw = fs.readFileSync(path.join(ROOT, 'out', from, 'raw.png')), better = path.join(ROOT, 'out', 'g1', key, 'marks.json');
  const marks = JSON.parse(fs.readFileSync(fs.existsSync(better) ? better : path.join(ROOT, 'out', from, 'marks.json'), 'utf8'));
  const outline = JSON.parse(fs.readFileSync(path.join(dir, 'outline.json'), 'utf8'));
  const placed = await steps.placePicture(raw, marks), areas = fs.existsSync(path.join(dir, 'check.json')) ? steps.neckAreasOf(JSON.parse(fs.readFileSync(path.join(dir, 'check.json'), 'utf8'))) : [], png = await steps.finishFrame(placed, await steps.headMask(outline, placed, areas));
  const file = path.join(dir, `remask-${grow}-${feather}-${core}.jpg`);
  await sharp(png).jpeg({ quality: 93 }).toFile(file);
  console.log(file);
}
