// Free: the review sheet of the neck fix on dog B, from pictures already made.
//   out/review/15-dog-B-neck-fix.jpg
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { ROOT } from './lib.mjs';
import { sheet, W, H } from './noir2.mjs';

const out = (...p) => path.join(ROOT, 'out', ...p), pic = (...p) => fs.readFileSync(out(...p));
// One of the dog's real photos, on a tile of the portrait's shape.
const real = async (file) => sharp({ create: { width: W, height: H, channels: 3, background: '#5a5a5a' } })
  .composite([{ input: await sharp(path.join(ROOT, 'in', '_v2', file)).rotate().resize(W, H, { fit: 'contain', background: '#5a5a5a' }).toBuffer() }]).jpeg().toBuffer();

console.log(await sheet([
  [{ jpg: await real('B/IMG_7134.jpg'), label: 'Dog B  real photo IMG_7134' }, { jpg: await real('B/IMG_7131.jpg'), label: 'Dog B  real photo IMG_7131' }],
  [{ jpg: pic('n4/B-gemini', 'final.jpg'), label: 'The picture you found recognisable (sheet 13)\nneck and shoulders beside the jowls' }, { jpg: pic('o1/n4-B-gemini', 'remask-0.003-0.006-0.55.jpg'), label: 'THE SAME PICTURE, neck removed by the head outline\nnot one pixel of the head redrawn' }],
  [{ jpg: pic('n6/B-1', 'final.jpg'), label: 'The fattened one (n6/B-1)\nprompt forbade the neck: the face grew over it' }, { jpg: pic('n8/B-1', 'final.jpg'), label: 'New drawing with the fixed recipe, 1\nnatural head, neck removed afterwards' }],
  [{ jpg: pic('n8/B-2', 'final.jpg'), label: 'New drawing with the fixed recipe, 2' }, { jpg: pic('e2e/B', 'portrait.png'), label: "Dog B from the app's own function (ten-dog run)" }],
], out('review', '15-dog-B-neck-fix.jpg'), { tw: 760 }));
