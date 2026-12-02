// Free: dogs A to E made from several photos (before) next to the same dogs made from ONE photo.
//   out/review/16-one-photo-vs-several.jpg
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { ROOT } from './lib.mjs';
import { sheet } from './noir2.mjs';

const out = (...p) => path.join(ROOT, 'out', ...p);
const USED = { A: 'IMG_2619', B: 'IMG_7134', C: 'IMG_4870', D: 'IMG_6401', E: 'BDD78047' };
const rows = [];
for (const dog of Object.keys(USED)) {
  const before = JSON.parse(fs.readFileSync(out('e2e-multi-photo', dog, 'meta.json'), 'utf8')), now = JSON.parse(fs.readFileSync(out('e2e', dog, 'meta.json'), 'utf8'));
  rows.push([
    { jpg: await sharp(out('e2e-multi-photo', dog, 'portrait.png')).jpeg().toBuffer(), label: `Dog ${dog}  from ${before.photos.length} photos (before)` },
    { jpg: await sharp(out('e2e', dog, 'portrait.png')).jpeg().toBuffer(), label: `Dog ${dog}  from ONE photo, ${USED[dog]}\nthe function read it as: ${now.photos[0].why}` },
  ]);
}
console.log(await sheet(rows, out('review', '16-one-photo-vs-several.jpg'), { tw: 760 }));
