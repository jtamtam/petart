// Run one test round. Usage: node round.mjs <round> <quality> <dog:variant> [<dog:variant> ...]
// Example: node round.mjs r1 medium A:words A:guide B:words
// Photos come from in/<dog>/, results go to out/<round>/<dog>-<variant>/ and out/<round>/sheet.jpg.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, loadPhotos, describe, generate, measure, locate, register, contactSheet, totalSpend } from './lib.mjs';

const [round, quality, ...jobs] = process.argv.slice(2);
const outRound = path.join(ROOT, 'out', round);
fs.mkdirSync(outRound, { recursive: true });
const pct = (v) => (v == null ? '-' : (v * 100).toFixed(0) + '%');

async function dogInfo(dogId) {
  const cache = path.join(ROOT, 'out', `dog-${dogId}.json`);
  const photos = await loadPhotos(path.join(ROOT, 'in', dogId));
  if (fs.existsSync(cache)) return { photos, dog: JSON.parse(fs.readFileSync(cache, 'utf8')) };
  const { dog, usd } = await describe(photos, dogId);
  fs.writeFileSync(cache, JSON.stringify(dog, null, 2));
  console.log(`[${dogId}] described: ${dog.breed} | ears ${dog.ear_type} | same_dog ${dog.same_dog} | $${usd.toFixed(4)}`);
  return { photos, dog };
}

const dogs = {};
for (const id of [...new Set(jobs.map((j) => j.split(':')[0]))]) dogs[id] = await dogInfo(id);

const results = await Promise.all(jobs.map(async (job) => {
  const [dogId, variant, tag] = job.split(':');
  const label = `${dogId}-${variant}${tag ? '-' + tag : ''}`, dir = path.join(outRound, label);
  fs.mkdirSync(dir, { recursive: true });
  try {
    const r = await generate({ ...dogs[dogId], variant, quality, label: `${round}/${label}` });
    fs.writeFileSync(path.join(dir, 'head.png'), r.png);
    fs.writeFileSync(path.join(dir, 'prompt.txt'), r.prompt);
    const m = await measure(r.png);
    fs.writeFileSync(path.join(dir, 'measure.json'), JSON.stringify({ ...m, usd: r.usd, usage: r.usage, seconds: r.seconds }, null, 2));
    console.log(`[${label}] ${r.seconds}s $${r.usd.toFixed(3)} | ${m.width}x${m.height} alpha ${m.hasAlpha} cover ${pct(m.coverage)} | top ${pct(m.top)} left ${pct(m.left)} right ${pct(m.right)} centre ${pct(m.centreX)} | bottom contact ${pct(m.bottomContact)} | usage ${JSON.stringify(r.usage)}`);
    const lm = await locate(r.png, `${round}/${label}`);
    fs.writeFileSync(path.join(dir, 'landmarks-gpt-5.5.json'), JSON.stringify(lm));
    const reg = await register(r.png, lm);
    fs.writeFileSync(path.join(dir, 'final.png'), reg.png);
    const f = await measure(reg.png);
    console.log(`[${label}] raw eyes ${pct((lm.left_pupil.y + lm.right_pupil.y) / 2 / m.height)} lips ${pct(lm.lip_line_centre.y / m.height)} -> registered: scale ${reg.scale.toFixed(2)} tilt ${reg.angle.toFixed(1)}deg, ${reg.rule}, lips at ${pct(reg.lipAt)}, width ${pct(f.right - f.left)}, gap ${reg.bottomGapPx}px`);
    return { label: `${label}\n${quality}, $${r.usd.toFixed(2)}\nwidth ${pct(f.right - f.left)}, lips ${pct(reg.lipAt)}\n${reg.rule}`, png: reg.png };
  } catch (e) {
    console.log(`[${label}] FAILED: ${e.status || ''} ${e.message}`);
    return null;
  }
}));

const ok = results.filter(Boolean);
if (ok.length) console.log('sheet:', await contactSheet(ok, path.join(outRound, 'sheet.jpg')));
console.log(`total spent so far: $${totalSpend().toFixed(3)}`);
