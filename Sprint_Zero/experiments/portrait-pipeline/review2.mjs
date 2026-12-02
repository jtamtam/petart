// Builds the review sheets of the noir-v2 rounds from pictures already made (free).
//   out/review/11-dog-A-options.jpg   dog A: his real photos, the old picture, and the new options
//   out/review/12-fixes.jpg           dogs B, C, D, G: before (noir-v1) and after (noir-v2)
//   out/review/13-nano-banana-pro.jpg OpenAI and Nano Banana Pro side by side, same recipe
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { ROOT } from './lib.mjs';
import { sheet, photosOf, V1, W, H } from './noir2.mjs';
const out = (...p) => path.join(ROOT, 'out', ...p), pic = (p) => fs.readFileSync(out(p, 'final.jpg'));

// A tight crop of the dog's head from a real photo, on a 3:2 tile.
async function realFace(dog, name) {
  const photo = (await photosOf(dog)).find((p) => p.name === name), box = JSON.parse(fs.readFileSync(out(`photos2-${dog}.json`), 'utf8'))[name];
  const side = Math.round(Math.max(box.x1 - box.x0, box.y1 - box.y0) * 1.15), left = Math.max(0, Math.round((box.x0 + box.x1) / 2 - side / 2)), top = Math.max(0, Math.round((box.y0 + box.y1) / 2 - side / 2));
  const face = await sharp(photo.jpeg).extract({ left, top, width: Math.min(photo.width - left, side), height: Math.min(photo.height - top, side) }).resize(H, H, { fit: 'contain', background: '#5a5a5a' }).toBuffer();
  return sharp({ create: { width: W, height: H, channels: 3, background: '#5a5a5a' } }).composite([{ input: face }]).jpeg().toBuffer();
}

console.log(await sheet([
  [{ jpg: await realFace('A', 'IMG_6694'), label: 'Real photo IMG_6694\nOctober 2026, the newest' }, { jpg: await realFace('A', 'IMG_2619'), label: 'Real photo IMG_2619\nDecember 2025' }, { jpg: await realFace('A', 'IMG_2601'), label: 'Real photo IMG_2601\nclose-up: detail only' }],
  [{ jpg: pic('n2/A-openai-1-newest-leads'), label: 'OPTION 1\nnewest photo leads, 4 photos' }, { jpg: pic('n2/A-openai-2-sofa-photo-leads'), label: 'OPTION 2\nsofa photo (IMG_2619) leads, 4 photos' }, { jpg: pic('n2/A-openai-3-two-photos-only'), label: 'OPTION 3\nonly the two trusted photos' }],
  [{ jpg: pic('n4/A-gemini'), label: 'OPTION 4\nNano Banana Pro, same photos as option 1' }, { jpg: pic(V1.A), label: 'BEFORE (noir-v1)\nled by the puppy photo and the close-up' }],
], out('review', '11-dog-A-options.jpg'), { tw: 760 }));

console.log(await sheet([
  [{ jpg: pic(V1.B), label: 'Dog B  before\nneck beside the jowls' }, { jpg: pic('n3/B-openai'), label: 'Dog B  after (noir-v2)' }],
  [{ jpg: pic(V1.D), label: 'Dog D  before\nneck under the ears' }, { jpg: pic('n3/D-openai'), label: 'Dog D  after (noir-v2)' }],
  [{ jpg: pic(V1.C), label: 'Dog C  before\nlower face too fat (35mm lens, enlarged x1.29)' }, { jpg: pic('n1/C-openai-85mm'), label: 'Dog C  after (noir-v2)\n85mm lens, enlarged x1.10 at most' }],
  [{ jpg: pic(V1.G), label: 'Dog G  before\nnose 10% off-centre' }, { jpg: pic('n3/G-openai'), label: 'Dog G  after (noir-v2)\nnew picture, nose slid back under the eyes' }],
], out('review', '12-fixes.jpg'), { tw: 760 }));

console.log(await sheet([
  [{ jpg: pic('n2/A-openai-1-newest-leads'), label: 'Dog A  OpenAI' }, { jpg: pic('n4/A-gemini'), label: 'Dog A  Nano Banana Pro' }],
  [{ jpg: pic('n3/B-openai'), label: 'Dog B  OpenAI' }, { jpg: pic('n4/B-gemini'), label: 'Dog B  Nano Banana Pro' }],
  [{ jpg: pic('n1/C-openai-85mm'), label: 'Dog C  OpenAI' }, { jpg: pic('n4/C-gemini'), label: 'Dog C  Nano Banana Pro' }],
  [{ jpg: fs.readFileSync(out('free', 'E.jpg')), label: 'Dog E  OpenAI (approved picture, new shadow)' }, { jpg: pic('n4/E-gemini'), label: 'Dog E  Nano Banana Pro' }],
], out('review', '13-nano-banana-pro.jpg'), { tw: 760 }));
