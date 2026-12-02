// Evaluates the REAL photo check (paid OpenAI calls) over every file in
// tests/filter/manifest.json and over qa-fixtures/dogs/ (every group expected to be accepted;
// multiple-dogs/ expected multiple_dogs). Prints the plan and the estimated cost first, and
// spends nothing without --yes. Photos with people in them are sent as they are (the owner's
// decision 5 in requirements 7.16). The same-dog cases went with one photo per portrait.
//
// Usage: node tests/filter/evaluate.mjs [--yes] [--match <text>]
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
require('../../env');
process.env.AI_STUB = 'false'; // always the real checks here
require('../../lib/openaiMeter').install();
const meter = require('../../lib/openaiMeter');
const { intake } = require('../../lib/photoIntake');
const { checkPhoto } = require('../../lib/photoCheck');

const here = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(here, '..', '..', '..', 'qa-fixtures');
const DOGS = path.join(FIX, 'dogs');
const IMAGE = /\.(jpe?g|png|webp|heic|heif)$/i;
const args = process.argv.slice(2);
// --match <text>: only the photo cases whose label contains the text (for cheap re-runs)
const match = args.includes('--match') ? args[args.indexOf('--match') + 1] : null;
// Rough estimates from the price table: a 2048 px photo is ~1,100 image tokens plus the prompt.
const EST = { photo: 0.0012 };

const groupDirs = () => (fs.existsSync(DOGS) ? fs.readdirSync(DOGS).filter((d) => fs.statSync(path.join(DOGS, d)).isDirectory()).sort() : []);
const photosIn = (dir) => fs.readdirSync(path.join(DOGS, dir)).filter((f) => IMAGE.test(f)).sort();

function photoCases() {
  const manifest = JSON.parse(fs.readFileSync(path.join(here, 'manifest.json'), 'utf8'));
  const cases = manifest.files
    .filter((f) => fs.existsSync(path.join(FIX, f.file)))
    .map((f) => ({ label: f.file, file: path.join(FIX, f.file), expected: f.expected }));
  for (const dir of groupDirs()) {
    for (const f of photosIn(dir)) {
      cases.push({ label: `dogs/${dir}/${f}`, file: path.join(DOGS, dir, f), expected: dir === 'multiple-dogs' ? 'multiple_dogs' : 'accept' });
    }
  }
  return cases;
}

async function load(photo) {
  return (await intake(fs.readFileSync(photo.file))).jpeg;
}

async function runPhotos(cases) {
  const rows = [];
  for (const c of cases) {
    let got;
    try {
      const result = await meter.run({ kind: 'photo_check' }, async () => checkPhoto(await load(c), path.basename(c.file)));
      got = result.refusal || 'accept';
    } catch (err) {
      got = err.extra && err.extra.reason ? err.extra.reason : `error: ${err.message}`;
    }
    rows.push({ case: c.label, expected: c.expected, got, result: matches(c.expected, got) ? 'PASS' : 'FAIL' });
    console.log(`${rows.at(-1).result}  ${c.label}  expected ${c.expected}, got ${got}`);
  }
  return rows;
}

// expected is one outcome, a list of acceptable outcomes, or "refuse" (any refusal reason).
function matches(expected, got) {
  if (Array.isArray(expected)) return expected.includes(got);
  if (expected === 'refuse') return got !== 'accept' && !got.startsWith('error');
  return got === expected;
}

async function main() {
  const photos = photoCases().filter((c) => !match || c.label.includes(match));
  const estimate = photos.length * EST.photo;
  console.log(`Plan: ${photos.length} photo checks (${process.env.OPENAI_VISION_MODEL || 'gpt-4.1-mini'}).`);
  console.log(`Estimated OpenAI cost: about $${estimate.toFixed(2)}.`);
  if (!args.includes('--yes')) {
    console.log('Nothing was sent. Run again with --yes to spend it.');
    return;
  }

  const started = new Date().toISOString();
  const rows = await runPhotos(photos);
  console.log('');
  console.table(rows);
  const failed = rows.filter((r) => r.result === 'FAIL').length;
  console.log(`${rows.length - failed} passed, ${failed} failed.`);

  await meter.settled();
  const { supabase } = require('../../lib/supabase');
  const { data } = await supabase.from('spend_events').select('usd').eq('kind', 'photo_check').gte('created_at', started);
  console.log(`Measured OpenAI cost: $${(data || []).reduce((s, r) => s + Number(r.usd), 0).toFixed(4)}`);
}

main().then(() => process.exit(0)).catch((err) => {
  console.error('Evaluation failed:', err.message);
  process.exit(1);
});
