// Builds the review sheet of the Nano Banana Pro rounds (noir-v3) from pictures already made (free).
//   out/review/14-nano-banana-v3.jpg
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib.mjs';
import { sheet } from './noir2.mjs';
const out = (...p) => path.join(ROOT, 'out', ...p), pic = (p, f = 'final.jpg') => fs.readFileSync(out(p, f));
console.log(await sheet([
  [{ jpg: pic('n4/B-gemini'), label: 'Dog B  BEFORE (sheet 13)\nshoulders beside the jowls' }, { jpg: pic('n5/B-words-only'), label: 'Dog B  new prompt, picture 1\nno neck, check passes' }, { jpg: pic('n6/B-1'), label: 'Dog B  new prompt, picture 2\nno neck, check passes' }, { jpg: pic('n6/B-2'), label: 'Dog B  new prompt, picture 3\nno neck, check passes' }],
  [{ jpg: pic('n5/G'), label: 'Dog G  the check sees a neck (right side)' }, { jpg: pic('n6/G-n5-picture-edited'), label: 'Dog G  same picture after the body-hiding edit\ncheck passes' }, { jpg: pic('n6/D'), label: 'Dog D  new prompt\ncheck passes' }, { jpg: pic('n6/A'), label: 'Dog A  option-2 photo rule\nNOT RIGHT YET: mottled nose, hanging ears (see notes)' }],
], out('review', '14-nano-banana-v3.jpg'), { tw: 640 }));
