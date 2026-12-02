// noir-v3 experiments: Nano Banana Pro, run through the server's own steps (server/lib/generate.js),
// so what is tested here is the code the app runs.
//   node noir3.mjs photos A B                 free once judged: how each photo of a dog is rated and which role it gets
//   node noir3.mjs round <name> <cols> <job> ...   paid: one picture per job, then a contact sheet
//        job = dog[:option,option]   options: lead=IMG_2619  tag=anything
//   REUSE=1 redoes only the free steps (placement and shadow) on pictures already drawn.
// Photos come from in/_v2/<dog>/ (JPEGs that still carry their EXIF data). Costs go to out/ledger.jsonl.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import { ROOT, logSpend, totalSpend } from './lib.mjs'; // also loads the keys from server/.env
import { sheet, W, H } from './noir2.mjs';

// Every paid call is logged from its reply, the way the server's meter does it.
const realFetch = globalThis.fetch;
let label = '';
const PRICE = { input: 1.5, output: 7.5, picture: 0.134 }; // Google's price list, read 2026-12-01
globalThis.fetch = async (url, init) => {
  const res = await realFetch(url, init), where = String(url.url || url);
  try {
    if (where.includes('/interactions') && res.ok) {
      const u = (await res.clone().json()).usage || {};
      logSpend({ step: 'read', label, model: 'gemini-4-hydrogen', provider: 'google', usd: ((u.total_input_tokens || 0) * PRICE.input + ((u.total_output_tokens || 0) + (u.total_thought_tokens || 0)) * PRICE.output) / 1e6, usage: u });
    }
    if (where.includes(':generateContent') && res.ok) logSpend({ step: 'generate', label, model: 'gemini-3-pro-image', usd: PRICE.picture, provider: 'google', priceFromDocs: true, usage: (await res.clone().json()).usageMetadata });
  } catch { /* logging never breaks a call */ }
  return res;
};
const require = createRequire(import.meta.url);
const spec = require('../../server/prompts/noir-v3.js');
const { steps, generateHead } = require('../../server/lib/generate.js');
const OUT = (...p) => path.join(ROOT, 'out', ...p);

// The photos of a dog, judged (cached in out/photos3-<dog>.json) and with their EXIF facts.
async function photosOf(dog) {
  const dir = path.join(ROOT, 'in', '_v2', dog), cacheFile = OUT(`photos3-${dog}.json`);
  const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : {};
  const photos = await Promise.all(fs.readdirSync(dir).filter((f) => /\.jpe?g$/i.test(f)).sort().map(async (f) => {
    const name = f.replace(/\.jpe?g$/i, ''), prepared = await steps.prepare(fs.readFileSync(path.join(dir, f)));
    if (!cache[name]) { label = `${dog}/${name}`; const { jpeg, width, height, takenAt, focal35, ...answer } = await steps.judgePhoto(prepared); cache[name] = answer; }
    return { name, ...prepared, ...cache[name] };
  }));
  fs.writeFileSync(cacheFile, JSON.stringify(cache, null, 2));
  return photos;
}

async function describe(key, jpegs) {
  const cacheFile = OUT(`dog5-${key}.json`); // dog5 = described by Google's reading model from the face crops
  if (!fs.existsSync(cacheFile)) fs.writeFileSync(cacheFile, JSON.stringify(await steps.describeDog(jpegs), null, 2));
  return JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
}

async function make(round, job) {
  const [dogId, optText = ''] = job.split(':'), opt = Object.fromEntries(optText.split(',').filter(Boolean).map((o) => o.split('=')));
  const name = `${dogId}${opt.tag ? '-' + opt.tag : ''}`, dir = OUT(round, name), t0 = Date.now();
  fs.mkdirSync(dir, { recursive: true });
  try {
    const rawFile = path.join(dir, 'raw.png'), marksFile = path.join(dir, 'marks.json'), checkFile = path.join(dir, 'check.json');
    let raw, marks, check, note;
    if (process.env.REUSE && fs.existsSync(marksFile)) { // the drawing and its readings are kept; the check is made again (a few cents)
      raw = fs.readFileSync(rawFile); marks = JSON.parse(fs.readFileSync(marksFile, 'utf8')); note = fs.readFileSync(path.join(dir, 'photos.txt'), 'utf8');
    } else {
      const photos = await photosOf(dogId);
      const { chosen, leftOut } = spec.choosePhotos(photos, { lead: opt.lead ? photos.findIndex((p) => p.name === opt.lead) : null });
      const used = chosen.map((c) => photos[c.index]);
      note = chosen.map((c) => `${photos[c.index].name} ${c.role}`).join(', ') + (leftOut.length ? ` | left out: ${leftOut.map((l) => `${photos[l.index].name} (${l.why})`).join(', ')}` : '');
      label = `${round}/${name}`;
      const faces = await Promise.all(used.map(steps.faceCrop));
      const dog = await describe(`${dogId}-${used.map((p) => p.name.slice(-4)).sort().join('')}`, faces);
      fs.writeFileSync(path.join(dir, 'prompt.txt'), spec.buildPrompt(dog, chosen));
      fs.writeFileSync(path.join(dir, 'photos.txt'), note);
      label = `${round}/${name}`;
      raw = await steps.drawPortrait(dog, chosen, faces);
      fs.writeFileSync(rawFile, raw);
      label = `${round}/${name}`;
      marks = await steps.findMarks(raw);
      fs.writeFileSync(marksFile, JSON.stringify(marks));
    }
    const outlineFile = path.join(dir, 'outline.json');
    label = `${round}/${name}`;
    const known = { marks, outline: fs.existsSync(outlineFile) ? JSON.parse(fs.readFileSync(outlineFile, 'utf8')) : undefined };
    const done = await steps.finishPicture(raw, [], known), placed = done.placed, failed = done.failed;
    check = done.check;
    fs.writeFileSync(outlineFile, JSON.stringify(done.outline));
    fs.writeFileSync(checkFile, JSON.stringify(check));
    fs.writeFileSync(path.join(dir, 'final.jpg'), await sharp(done.png).jpeg({ quality: 93 }).toBuffer());
    fs.writeFileSync(path.join(dir, 'final-no-outline.jpg'), await sharp(await steps.finishFrame(placed)).jpeg({ quality: 93 }).toBuffer());
    const f = placed.framing;
    console.log(`[${name}] ${Math.round((Date.now() - t0) / 1000)}s | ${note}\n   model put the nose at ${Math.round(f.drawnNoseAt * 100)}% of its picture | tilt ${f.tilt}° turn ${Math.round(f.turn * 100)}%${f.straightened ? ' (corrected)' : ''} | enlarged x${f.enlarged} (${f.rule}) head ${Math.round(f.headWidth * 100)}%w eyes ${Math.round(f.eyeAt * 100)}% | outline ${done.framing.outlined ? 'traced' : 'MISSING'}${done.framing.neckFaded ? ', leftover neck faded' : ''} | check: ${failed.length ? failed.join(', ') : 'pass'}`);
    return { jpg: fs.readFileSync(path.join(dir, 'final.jpg')), raw: await sharp(raw).resize(1536, 1024, { fit: 'contain', background: '#5a5a5a' }).jpeg().toBuffer(),
      label: `${name}\n${note.split(' | ')[0]}\n${failed.length ? 'CHECK FAILS: ' + failed.join(', ') : 'check passes'}`, rawLabel: `${name}  as Nano Banana Pro drew it\nnose at ${Math.round(f.drawnNoseAt * 100)}% of the height` };
  } catch (e) { console.log(`[${name}] FAILED ${e.message} ${JSON.stringify(e.extra || '')}`); return null; }
}

const mode = process.argv[1].endsWith('noir3.mjs') ? process.argv[2] : null;
// compare: pictures already drawn are measured and checked again by Google's reading model, and
// its eyes and nose are set against the ones saved from the earlier (OpenAI) run.
if (mode === 'compare') {
  const rows = [];
  for (const from of process.argv.slice(3)) {
    const raw = fs.readFileSync(OUT(from, 'raw.png')), old = JSON.parse(fs.readFileSync(OUT(from, 'marks.json'), 'utf8')), dir = OUT('g1', from.split('/').join('-'));
    fs.mkdirSync(dir, { recursive: true });
    label = `g1/${from}`;
    try {
      const marks = await steps.findMarks(raw), placed = await steps.placePicture(raw, marks), png = await steps.finishFrame(placed), check = await steps.checkFrame(png);
      fs.writeFileSync(path.join(dir, 'marks.json'), JSON.stringify(marks));
      fs.writeFileSync(path.join(dir, 'check.json'), JSON.stringify(check));
      const apart = Math.hypot(old.right_pupil.x - old.left_pupil.x, old.right_pupil.y - old.left_pupil.y);
      const off = (a, b) => Math.round(100 * Math.hypot(a.x - b.x, a.y - b.y) / apart);
      const before = await steps.placePicture(raw, old), failed = spec.problems(check, placed.pose, placed.framing), f = placed.framing, g = before.framing;
      console.log(`[${from}] apart from the earlier reading, in % of the eye distance: left eye ${off(marks.left_pupil, old.left_pupil)}, right eye ${off(marks.right_pupil, old.right_pupil)}, nose ${off(marks.nose_centre, old.nose_centre)} | tilt ${f.tilt} (was ${g.tilt}) turn ${Math.round(f.turn * 100)}% (was ${Math.round(g.turn * 100)}%) head ${Math.round(f.headWidth * 100)}%w (was ${Math.round(g.headWidth * 100)}%w) | check: ${failed.length ? failed.join(', ') : 'pass'}`);
      rows.push([{ jpg: await sharp(await steps.finishFrame(before)).jpeg().toBuffer(), label: `${from}\nmeasured by OpenAI (before)` }, { jpg: await sharp(png).jpeg().toBuffer(), label: `${from}\nmeasured by Google: ${failed.length ? 'CHECK FAILS: ' + failed.join(', ') : 'check passes'}` }]);
    } catch (e) { console.log(`[${from}] FAILED ${e.message} ${JSON.stringify(e.extra || '')}`); }
  }
  if (rows.length) console.log('sheet:', await sheet(rows, OUT('g1', 'sheet.jpg')));
  console.log('total logged spend $' + totalSpend().toFixed(2));
}
// outline: on pictures already drawn, the head's outline is traced and what lies outside it is
// faded. Three tiles a picture: without the outline, with it, and the outline drawn on the picture.
//   node noir3.mjs outline n4/B-gemini n4/C-gemini
if (mode === 'outline') {
  const rows = [];
  for (const from of process.argv.slice(3)) {
    const raw = fs.readFileSync(OUT(from, 'raw.png')), dir = OUT('o1', from.split('/').join('-'));
    const better = OUT('g1', from.split('/').join('-'), 'marks.json'); // Google's own reading of the eyes and nose, where we have it
    const marks = JSON.parse(fs.readFileSync(fs.existsSync(better) ? better : OUT(from, 'marks.json'), 'utf8'));
    fs.mkdirSync(dir, { recursive: true });
    label = `o1/${from}`;
    try {
      const saved = path.join(dir, 'outline.json');
      const done = await steps.finishPicture(raw, [], { marks, outline: fs.existsSync(saved) ? JSON.parse(fs.readFileSync(saved, 'utf8')) : undefined }), placed = done.placed;
      if (!done.outline) { console.log(`[${from}] the reading model gave no outline`); continue; }
      fs.writeFileSync(saved, JSON.stringify(done.outline));
      fs.writeFileSync(path.join(dir, 'final.jpg'), await sharp(done.png).jpeg({ quality: 93 }).toBuffer());
      fs.writeFileSync(path.join(dir, 'check.json'), JSON.stringify(done.check));
      const without = await steps.finishFrame(placed);
      const line = (pts, colour) => `<polygon points="${pts.map((pt) => `${pt.x.toFixed(0)},${pt.y.toFixed(0)}`).join(' ')}" fill="none" stroke="${colour}" stroke-width="4"/>`;
      const lines = line(done.outline.map((pt) => placed.toFrame(pt)), '#ff3b3b') + done.neckAreas.map((area) => line(area, '#ffd400')).join('');
      const traced = await sharp(without).linear(1.4, 20).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${lines}</svg>`) }]).jpeg().toBuffer();
      console.log(`[${from}] outline of ${done.outline.length} points${done.neckAreas.length ? `, then ${done.neckAreas.length} leftover area(s) of neck faded` : ''} | check: ${done.failed.length ? done.failed.join(', ') : 'pass'}`);
      rows.push([{ jpg: await sharp(without).jpeg().toBuffer(), label: `${from}\nas drawn and cropped, nothing removed` }, { jpg: await sharp(done.png).jpeg().toBuffer(), label: `${from}\nfinished: ${done.failed.length ? 'CHECK FAILS: ' + done.failed.join(', ') : 'check passes'}` }, { jpg: traced, label: `${from}\nred = head outline, yellow = leftover neck traced (picture brightened)` }]);
    } catch (e) { console.log(`[${from}] FAILED ${e.message} ${JSON.stringify(e.extra || '')}`); }
  }
  if (rows.length) console.log('sheet:', await sheet(rows, OUT('o1', 'sheet.jpg')));
  console.log('total logged spend $' + totalSpend().toFixed(2));
}
// e2e: the app's own function, start to finish, on ONE photo of a dog, as in the app.
//   node noir3.mjs e2e F G A:2619     (the name after the colon picks the photo; without it, the
//   photo the ranking puts first is used, from the cached judgements, or else the first file)
if (mode === 'e2e') {
  const cells = [];
  for (const job of process.argv.slice(3)) {
    const [d, only] = job.split(':'), dir = path.join(ROOT, 'in', '_v2', d), t0 = Date.now();
    let files = fs.readdirSync(dir).filter((f) => /\.jpe?g$/i.test(f) && (!only || f.includes(only))).sort();
    const judged = OUT(`photos3-${d}.json`); // which photo the ranking would lead with, if this dog's photos were judged before
    if (!only && files.length > 1 && fs.existsSync(judged)) {
      const cache = JSON.parse(fs.readFileSync(judged, 'utf8')), all = await photosOf(d);
      if (all.every((p) => cache[p.name])) { const top = spec.choosePhotos(all, {}).chosen[0]; files = [`${all[top.index].name}.jpg`]; }
    }
    files = files.slice(0, 1);
    label = `e2e/${d}`;
    try {
      const { png, meta } = await generateHead(files.map((f) => fs.readFileSync(path.join(dir, f))), { onStep: (step) => console.log(`[${d}] ${step}`) });
      const seconds = Math.round((Date.now() - t0) / 1000), names = files.map((f) => f.split('.')[0]);
      fs.mkdirSync(OUT('e2e', d), { recursive: true });
      fs.writeFileSync(OUT('e2e', d, 'portrait.png'), png);
      fs.writeFileSync(OUT('e2e', d, 'meta.json'), JSON.stringify(meta, null, 2));
      console.log(`[${d}] ${seconds}s | photos: ${meta.photos.map((p) => `${names[p.index]} ${p.role}`).join(', ')}${meta.photosLeftOut.length ? ` | left out: ${meta.photosLeftOut.map((p) => `${names[p.index]} (${p.why})`).join(', ')}` : ''}\n   quality ${JSON.stringify(meta.quality)}\n   framing ${JSON.stringify(meta.framing)}\n   cost ${JSON.stringify(meta.cost)}`);
      cells.push({ jpg: await sharp(png).jpeg().toBuffer(), label: `Dog ${d}  the app's own function, start to finish\n${meta.quality.passed ? 'check passes' : 'CHECK FAILS: ' + meta.quality.problems.join(', ')} | ${meta.cost.pictures} picture(s), $${meta.cost.usd.toFixed(2)}, ${seconds}s` });
    } catch (e) { console.log(`[${d}] FAILED ${e.code || ''} ${e.message} ${JSON.stringify(e.extra || '')}`); }
  }
  const rows = [];
  for (let i = 0; i < cells.length; i += 2) rows.push(cells.slice(i, i + 2));
  if (cells.length) console.log('sheet:', await sheet(rows, OUT('e2e', `sheet-${process.argv.slice(3).join('-').split(':').join('_')}.jpg`)));
  console.log('total logged spend $' + totalSpend().toFixed(2));
}
// likeness: the likeness check on portraits already made, against a dog's photos.
//   node noir3.mjs likeness A n7/A-2 n6/A      (face crops come from the earlier head boxes in out/photos2-<dog>.json)
if (mode === 'likeness') {
  const [d, ...pictures] = process.argv.slice(3), boxes = JSON.parse(fs.readFileSync(OUT(`photos2-${d}.json`), 'utf8'));
  const dir = path.join(ROOT, 'in', '_v2', d);
  const photos = await Promise.all(Object.keys(boxes).map(async (name) => ({ name, ...(await steps.prepare(fs.readFileSync(path.join(dir, `${name}.jpg`)))), ...boxes[name] })));
  const faces = await Promise.all(spec.choosePhotos(photos).chosen.map((c) => steps.faceCrop(photos[c.index])));
  for (const from of pictures) {
    const file = fs.existsSync(OUT(from, 'final.jpg')) ? OUT(from, 'final.jpg') : OUT(from, 'portrait.png');
    label = `likeness/${from}`;
    const seen = await steps.compareWithPhotos(fs.readFileSync(file), faces);
    console.log(`[${d} vs ${from}] likeness ${seen.likeness}/10, same dog: ${seen.same_dog} -> ${seen.same_dog && seen.likeness >= spec.MIN_LIKENESS ? 'pass' : 'DRAW AGAIN'}\n   ${seen.differences.join('\n   ') || 'no differences seen'}`);
  }
  console.log('total logged spend $' + totalSpend().toFixed(2));
}
if (mode === 'describe') { // paid, a few cents a dog: the description the image model will be given
  for (const d of process.argv.slice(3)) {
    const photos = await photosOf(d), used = spec.choosePhotos(photos).chosen.map((c) => photos[c.index]);
    label = `describe/${d}`;
    console.log(d, JSON.stringify(await describe(`${d}-${used.map((p) => p.name.slice(-4)).sort().join('')}`, await Promise.all(used.map(steps.faceCrop))), null, 1));
  }
}
if (mode === 'photos') {
  for (const d of process.argv.slice(3)) {
    const photos = await photosOf(d), { chosen, leftOut } = spec.choosePhotos(photos);
    for (const p of photos) { const dist = spec.distanceOf(p); console.log(`${d}/${p.name}: ${p.takenAt ? p.takenAt.toISOString().slice(0, 10) : 'no date'} | lens ${p.focal35 || '?'}mm, camera ${dist ? dist.toFixed(1) + ' head-widths away' : 'distance unknown'} -> ${spec.shotOf(p)} | ${p.view}, ${p.life_stage}${p.portrait_mode ? ', portrait mode' : ''} | trust ${spec.trustOf(p)}`); }
    console.log(`  chosen: ${chosen.map((c) => `${photos[c.index].name} = ${c.role} (${c.why})`).join('; ')}\n  left out: ${leftOut.map((l) => `${photos[l.index].name} (${l.why})`).join('; ') || 'none'}`);
  }
}
if (mode === 'round') {
  const [round, colsArg, ...jobs] = process.argv.slice(3), cols = Number(colsArg);
  const done = (await Promise.all(jobs.map((j) => make(round, j)))).filter(Boolean), rows = [], raws = [];
  for (let i = 0; i < done.length; i += cols) { rows.push(done.slice(i, i + cols)); raws.push(done.slice(i, i + cols).map((r) => ({ jpg: r.raw, label: r.rawLabel }))); }
  console.log('sheet:', await sheet(rows, OUT(round, 'sheet.jpg')), '\nas drawn:', await sheet(raws, OUT(round, 'as-drawn.jpg')), '\ntotal logged spend $' + totalSpend().toFixed(2));
}
