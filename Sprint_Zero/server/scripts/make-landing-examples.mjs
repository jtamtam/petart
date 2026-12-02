// Remakes the landing page examples: one portrait per test dog (A to J) from qa-fixtures/dogs/,
// each from ONE photo, as a customer's would be. Written to client/src/assets/examples/:
//   <dog>.png   1536 x 1024, the portrait as the engine made it
//   <dog>.webp  1200 px wide, quality 85 (what the landing page shows)
//   index.json  { "examples": [ { "dog": "A", "file": "A.webp", "placeholder": false } ] }
//
// The photo per dog is the one the portrait session used (A IMG_2619, B IMG_7134, C IMG_4870,
// D IMG_6401, E BDD78047..., F to J their only photo). Each goes through the same intake as
// POST /api/photos (HEIC conversion, photoFacts, rotation, metadata stripped), then through
// lib/portraitEngine.js. Its spend is not counted against the daily cap: it is the owner's own
// run, approved with --yes, and it prints what each portrait cost.
//
//   npm run landing-examples                          prints the plan and the cost; writes and spends NOTHING
//   npm run landing-examples -- --yes                 makes the set (PORTRAIT_ENGINE=real spends money on Google)
//   ... -- --yes --dogs C,D                           makes only those dogs, keeps the others in index.json
//   ... -- --photo D=IMG_6407                         uses another photo for one dog (repeatable)
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
require('../env');
const sharp = require('sharp');
const engine = require('../lib/portraitEngine');
const { intake } = require('../lib/photoIntake');

const here = path.dirname(fileURLToPath(import.meta.url));
const DOGS = path.join(here, '..', '..', 'qa-fixtures', 'dogs');
const OUT = path.join(here, '..', '..', 'client', 'src', 'assets', 'examples');
const IMAGE = /\.(jpe?g|png|webp|heic|heif)$/i;
// The photo the portrait session used for each dog with more than one. F to J have only one.
const CHOSEN = { A: 'IMG_2619', B: 'IMG_7134', C: 'IMG_4870', D: 'IMG_6401', E: 'BDD78047' };
const COST = { usual: 0.19, redraw: 0.37 }; // dollars on Google: one picture, or two

const args = process.argv.slice(2);
const yes = args.includes('--yes');
const onlyDogs = args.includes('--dogs') ? String(args[args.indexOf('--dogs') + 1] || '').toUpperCase().split(',').filter(Boolean) : null;

// --photo D=IMG_6407 (may be given more than once)
function overrides() {
  const chosen = { ...CHOSEN };
  args.forEach((arg, i) => {
    if (arg !== '--photo') return;
    const [dog, name] = String(args[i + 1] || '').split('=');
    if (!/^[A-J]$/i.test(dog || '') || !name) throw new Error(`--photo needs a dog letter and a photo name, like --photo D=IMG_6407 (got "${args[i + 1]}")`);
    chosen[dog.toUpperCase()] = name;
  });
  return chosen;
}

// The one photo for a dog: the chosen name (matched without its extension, case-insensitive,
// "BDD78047" matches "BDD78047-7D69-....JPG"), or the dog's only photo.
function photoFor(dog, dir, chosen) {
  const files = fs.readdirSync(path.join(DOGS, dir)).filter((f) => IMAGE.test(f)).sort();
  const want = chosen[dog];
  if (want) {
    const match = files.find((f) => path.parse(f).name.toUpperCase().startsWith(want.toUpperCase()));
    if (!match) throw new Error(`Dog ${dog}: no photo named ${want} in ${dir} (has: ${files.join(', ')})`);
    return match;
  }
  if (files.length !== 1) throw new Error(`Dog ${dog} has ${files.length} photos; choose one with --photo ${dog}=<name>`);
  return files[0];
}

function plan() {
  if (!fs.existsSync(DOGS)) throw new Error(`No test dogs found at ${DOGS}`);
  const chosen = overrides();
  return fs.readdirSync(DOGS)
    .map((dir) => ({ dir, dog: (dir.match(/^([A-J])-/) || [])[1] }))
    .filter((g) => g.dog && (!onlyDogs || onlyDogs.includes(g.dog)))
    .sort((a, b) => a.dog.localeCompare(b.dog))
    .map((g) => ({ ...g, photo: photoFor(g.dog, g.dir, chosen) }));
}

async function makeOne(group) {
  const { jpeg, takenAt, focal35 } = await intake(fs.readFileSync(path.join(DOGS, group.dir, group.photo)));
  const made = await engine.makePortrait({ buffer: jpeg, takenAt, focal35 }, { onStep: (s) => console.log(`  ${group.dog}: ${s}`) });
  fs.writeFileSync(path.join(OUT, `${group.dog}.png`), made.png);
  await sharp(made.png).resize({ width: 1200 }).webp({ quality: 85 }).toFile(path.join(OUT, `${group.dog}.webp`));
  return { entry: { dog: group.dog, file: `${group.dog}.webp`, placeholder: engine.isStub() }, cost: made.cost };
}

async function main() {
  const groups = plan();
  const real = !engine.isStub();
  console.log(`Landing examples: ${groups.length} portraits, one photo each, engine "${engine.engineName()}".`);
  for (const g of groups) console.log(`  ${g.dog}: ${g.dir}/${g.photo}`);
  console.log(real
    ? `Expected Google cost: about $${(groups.length * COST.usual).toFixed(2)} (about $${COST.usual.toFixed(2)} each, $${COST.redraw.toFixed(2)} with a redraw; at most $${(groups.length * COST.redraw).toFixed(2)}).`
    : 'Expected cost: $0 (stub placeholders).');
  if (!yes) {
    console.log('Nothing was spent and nothing was written. Run again with --yes to make the set: npm run landing-examples -- --yes');
    return;
  }

  fs.mkdirSync(OUT, { recursive: true });
  const examples = [];
  let total = 0;
  for (const g of groups) {
    try {
      const { entry, cost } = await makeOne(g);
      examples.push(entry);
      if (cost != null) total += cost;
      console.log(`  ${g.dog}: written${cost != null ? `, cost $${cost.toFixed(4)} (meta.cost.usd)` : ''}`);
    } catch (err) {
      console.error(`  ${g.dog}: failed (${err.extra && err.extra.reason ? err.extra.reason : err.message})`);
    }
  }
  // With --dogs, keep the existing entries for every other dog (in A to J order).
  const indexFile = path.join(OUT, 'index.json');
  if (onlyDogs && fs.existsSync(indexFile)) {
    const kept = JSON.parse(fs.readFileSync(indexFile, 'utf8')).examples.filter((e) => !examples.some((x) => x.dog === e.dog));
    examples.push(...kept);
    examples.sort((a, b) => a.dog.localeCompare(b.dog));
  }
  fs.writeFileSync(indexFile, `${JSON.stringify({ examples }, null, 2)}\n`);
  console.log(`Wrote ${examples.length} examples and index.json to client/src/assets/examples/.`);
  if (real) console.log(`Total Google cost of this run: $${total.toFixed(4)} (sum of meta.cost.usd; failed portraits not included).`);
}

main().then(() => process.exit(0)).catch((err) => {
  console.error('Landing examples failed:', err.message);
  process.exit(1);
});
