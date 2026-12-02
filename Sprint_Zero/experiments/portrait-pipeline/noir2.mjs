// noir-v2 experiments (OpenAI, superseded by noir-v3): the recipe in old-recipes/noir-v2.cjs, tried on the test dogs.
//   node noir2.mjs free                      free: new straightening, size cap and shadow on the ten noir-v1 pictures
//   node noir2.mjs photos A B                paid (about 2-3 cents a photo): judge each photo of a dog, print the roles
//   node noir2.mjs round <name> <cols> <job> ...   paid: one picture per job, then a contact sheet
//        job = dog:engine[:option,option]    engine = openai | gemini
//        options: lead=IMG_2619  drop=IMG_2601+IMG_8470  lens=35|50|85  tag=anything
//   REUSE=1 redoes only the free steps (placement and shadow) on pictures already generated.
// Photos are read from in/_v2/<dog>/ (JPEGs that still carry their capture date).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import { toFile } from 'openai';
import { ROOT, openai, IMAGE_MODEL, logSpend, totalSpend } from './lib.mjs';

const spec = createRequire(import.meta.url)('./old-recipes/noir-v2.cjs');
export const W = spec.IMAGE.width, H = spec.IMAGE.height;
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3-pro-image'; // "Nano Banana Pro"
const OUT = (...p) => path.join(ROOT, 'out', ...p);
const dataUrl = (jpeg) => `data:image/jpeg;base64,${jpeg.toString('base64')}`;
const visionUsd = (u) => (u.prompt_tokens * 5 + u.completion_tokens * 30) / 1e6;

// ---------- free steps: straighten, size, place, shadow ----------

// One move of the whole picture: rotate the eyes level, slide the nose under the eyes, scale, and
// put the nose on its line. Returns the placed picture (raw greys, W x H) and `toFrame`, which
// maps a point of the generated picture into the frame.
export async function place2(img, mk) {
  const pose = spec.poseOf(mk);
  const rad = -pose.rotate * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad), k = pose.slide;
  const A = [[cos + k * sin, -sin + k * cos], [sin, cos]]; // rotation, then the sideways slide
  const lin = (p, m = A) => ({ x: m[0][0] * p.x + m[0][1] * p.y, y: m[1][0] * p.x + m[1][1] * p.y });
  const nose = lin(mk.nose_centre), headW = mk.head_right_x - mk.head_left_x;
  const { scale, noseLine, rule } = spec.placementFor({
    ipdPx: pose.ipd, headWidthPx: headW, noseY: nose.y, topY: lin({ x: mk.nose_centre.x, y: mk.head_top_y }).y,
    bottomY: Math.min(lin({ x: mk.head_left_x, y: mk.height }).y, lin({ x: mk.head_right_x, y: mk.height }).y) - 2,
  }, { width: W, height: H });
  const M = A.map((r) => r.map((v) => v * scale));
  // sharp puts the top-left corner of the moved picture's bounding box at 0,0
  const corners = [{ x: 0, y: 0 }, { x: mk.width, y: 0 }, { x: 0, y: mk.height }, { x: mk.width, y: mk.height }].map((c) => lin(c, M));
  const minX = Math.min(...corners.map((c) => c.x)), minY = Math.min(...corners.map((c) => c.y));
  const n = lin(mk.nose_centre, M);
  const shift = { x: W / 2 - (n.x - minX), y: noseLine * H - (n.y - minY) };
  const toFrame = (p) => { const q = lin(p, M); return { x: q.x - minX + shift.x, y: q.y - minY + shift.y }; };

  const { data: c } = await sharp(img).greyscale().extract({ left: 0, top: 0, width: 40, height: 40 }).raw().toBuffer({ resolveWithObject: true });
  const black = [...c].sort((a, b) => a - b)[c.length >> 1]; // the backdrop the model drew
  const fill = { r: black, g: black, b: black, alpha: 1 };
  // fade the picture's own top and side edges into its black, so no seam shows after the move
  const { data: px, info } = await sharp(img).flatten({ background: fill }).greyscale().raw().toBuffer({ resolveWithObject: true });
  for (let yy = 0; yy < info.height; yy++) for (let xx = 0; xx < info.width; xx++) {
    const keep = spec.edgeKeep(xx / info.width, yy / info.height), i = yy * info.width + xx;
    if (keep < 1) px[i] = Math.round(black + (px[i] - black) * keep);
  }
  const faded = await sharp(px, { raw: { width: info.width, height: info.height, channels: 1 } }).png().toBuffer();
  const moved = await sharp(faded).affine([M[0][0], M[0][1], M[1][0], M[1][1]], { background: fill, interpolator: sharp.interpolators.bicubic }).png().toBuffer();
  const mm = await sharp(moved).metadata(), x = Math.round(shift.x), y = Math.round(shift.y);
  const cut = { left: Math.max(0, -x), top: Math.max(0, -y) };
  cut.width = Math.min(mm.width - cut.left, W - Math.max(0, x)); cut.height = Math.min(mm.height - cut.top, H - Math.max(0, y));
  const visible = await sharp(moved).extract(cut).toBuffer();
  const grey = await sharp({ create: { width: W, height: H, channels: 3, background: fill } }).composite([{ input: visible, left: Math.max(0, x), top: Math.max(0, y) }]).greyscale().raw().toBuffer();
  const eye = toFrame({ x: (mk.left_pupil.x + mk.right_pupil.x) / 2, y: (mk.left_pupil.y + mk.right_pupil.y) / 2 });
  const neck = {};
  for (const s of ['left', 'right']) if (mk[`${s}_neck_visible`]) neck[s] = { top: toFrame(mk[`${s}_cheek_top`]), jaw: toFrame(mk[`${s}_jaw_exit`]), earBottom: toFrame(mk[`${s}_ear_bottom`] || mk[`${s}_cheek_top`]) };
  return { grey, black, toFrame, pose, neck, framing: { scale, rule, noseAt: noseLine, eyeAt: eye.y / H, headWidth: headW * scale / W } };
}

// The shadow and the neck burn-out, applied around the picture's own black, which is then lifted
// to PetArt's #0A0A0A.
export async function finish(grey, black, neck = {}) {
  const out = Buffer.alloc(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, keep = spec.shadowAt(x / W, y / H) * spec.neckKeep(x, y, neck);
    out[i] = Math.round(Math.max(0, grey[i] - black) * keep * ((255 - spec.BLACK_LEVEL) / (255 - black)) + spec.BLACK_LEVEL);
  }
  return sharp(out, { raw: { width: W, height: H, channels: 1 } }).toColourspace('b-w').jpeg({ quality: 93 }).toBuffer();
}

export async function sheet(rows, file, { tw = 700 } = {}) {
  const th = Math.round(tw * H / W), pad = 10, cols = Math.max(...rows.map((r) => r.length)), layers = [];
  for (const [r, row] of rows.entries()) for (const [c, cell] of row.entries()) {
    const x = pad + c * (tw + pad), y = pad + r * (th + pad), lines = String(cell.label).split('\n');
    layers.push({ input: await sharp(cell.jpg).resize(tw, th, { fit: 'contain', background: '#5a5a5a' }).toBuffer(), left: x, top: y });
    layers.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="${10 + lines.length * 22}">${lines.map((l, i) => `<text x="10" y="${22 + i * 21}" font-family="Helvetica" font-size="${i ? 14 : 17}" font-weight="${i ? 400 : 700}" fill="#fff">${l.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`).join('')}</svg>`), left: x, top: y });
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await sharp({ create: { width: cols * (tw + pad) + pad, height: rows.length * (th + pad) + pad, channels: 3, background: '#5a5a5a' } }).composite(layers).jpeg({ quality: 90 }).toFile(file);
  return file;
}

const poseText = (p) => `tilt ${p.pose.tilt.toFixed(1)}°${p.pose.rotate ? ' fixed' : ''}, nose ${Math.round(p.pose.turn * 100)}% off-centre${p.pose.slide ? ' fixed' : ''}, size x${p.framing.scale.toFixed(2)} (${p.framing.rule})`;

// ---------- paid steps ----------

// The photos of a dog, upright, at most 1536 px, with the capture date read before it is stripped.
export async function photosOf(dog) {
  const dir = path.join(ROOT, 'in', '_v2', dog);
  return Promise.all(fs.readdirSync(dir).filter((f) => /\.jpe?g$/i.test(f)).sort().map(async (f) => {
    const file = fs.readFileSync(path.join(dir, f)), meta = await sharp(file).metadata();
    const stamp = meta.exif ? [...meta.exif.toString('latin1').matchAll(/(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/g)].map((m) => m[0]).sort()[0] : null;
    const takenAt = stamp ? new Date(stamp.replace(/^(\d{4}):(\d{2}):(\d{2}) /, '$1-$2-$3T')) : null;
    const jpeg = await sharp(file).rotate().resize(1536, 1536, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
    const m = await sharp(jpeg).metadata();
    return { name: f.replace(/\.jpe?g$/i, ''), jpeg, takenAt, width: m.width, height: m.height };
  }));
}

// One vision call per photo (cached): where the head is and how far the photo can be trusted.
export async function judgePhotos(dog) {
  const cacheFile = OUT(`photos2-${dog}.json`), cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : {};
  const photos = await photosOf(dog);
  await Promise.all(photos.map(async (p) => {
    if (!cache[p.name]) {
      const r = await openai.chat.completions.create({ model: spec.MODELS.inspect, reasoning_effort: 'low',
        messages: [{ role: 'user', content: [{ type: 'text', text: spec.photoQuestion(p.width, p.height) }, { type: 'image_url', image_url: { url: dataUrl(p.jpeg), detail: 'high' } }] }],
        response_format: { type: 'json_schema', json_schema: { name: 'photo', strict: true, schema: spec.PHOTO_SCHEMA } } });
      logSpend({ step: 'photo', label: `${dog}/${p.name}`, model: spec.MODELS.inspect, usd: visionUsd(r.usage) });
      cache[p.name] = JSON.parse(r.choices[0].message.content);
    }
    Object.assign(p, cache[p.name]);
  }));
  fs.writeFileSync(cacheFile, JSON.stringify(cache, null, 2));
  return photos;
}

// Tight square crop of the head, as the image model sees it.
const faceCrop = (p) => {
  const side = Math.round(Math.max(p.x1 - p.x0, p.y1 - p.y0) * 1.6);
  const left = Math.max(0, Math.round((p.x0 + p.x1) / 2 - side / 2)), top = Math.max(0, Math.round((p.y0 + p.y1) / 2 - side / 2));
  return sharp(p.jpeg).extract({ left, top, width: Math.min(p.width - left, side), height: Math.min(p.height - top, side) }).resize(1024, 1024, { fit: 'inside', kernel: 'lanczos3' }).jpeg({ quality: 92 }).toBuffer();
};

async function describe(key, jpegs) {
  const cacheFile = OUT(`dog3-${key}.json`);
  if (fs.existsSync(cacheFile)) return JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
  const r = await openai.chat.completions.create({ model: spec.MODELS.describe, temperature: 0,
    messages: [{ role: 'system', content: spec.DESCRIBE_INSTRUCTIONS }, { role: 'user', content: [{ type: 'text', text: 'Describe this dog.' }, ...jpegs.map((j) => ({ type: 'image_url', image_url: { url: dataUrl(j) } }))] }],
    response_format: { type: 'json_schema', json_schema: { name: 'dog', strict: true, schema: spec.DESCRIBE_SCHEMA } } });
  logSpend({ step: 'describe3', label: key, model: spec.MODELS.describe, usd: (r.usage.prompt_tokens * 2 + r.usage.completion_tokens * 8) / 1e6 });
  fs.writeFileSync(cacheFile, r.choices[0].message.content);
  return JSON.parse(r.choices[0].message.content);
}

async function drawOpenAI(prompt, crops, label) {
  const res = await openai.images.edit({ model: IMAGE_MODEL, prompt, size: `${W}x${H}`, quality: spec.IMAGE.quality, background: 'opaque', output_format: 'png', n: 1,
    image: await Promise.all(crops.map((b, i) => toFile(b, `dog${i + 1}.jpg`, { type: 'image/jpeg' }))) });
  const u = res.usage || {}, d = u.input_tokens_details || {};
  logSpend({ step: 'generate', label, model: IMAGE_MODEL, usd: ((d.text_tokens || 0) * 5 + (d.image_tokens || 0) * 8 + (u.output_tokens || 0) * 30) / 1e6, usage: u });
  return Buffer.from(res.data[0].b64_json, 'base64');
}

// Nano Banana Pro tends to keep the pose of the reference photos, so the straightness rule is
// stated first and again at the end.
const GEMINI_FIRST = 'MOST IMPORTANT RULE, ABOVE ALL OTHERS: this is a NEW photograph in which the dog faces the camera perfectly straight. Its head is not turned to either side and not tilted: both eyes at the same height, the nose exactly below the midpoint between the eyes, both ears at the same height, the face symmetrical left to right. The reference photos show the dog from other angles; take the dog from them and ignore their angles completely.\n\n';
const GEMINI_LAST = '\n\nBefore finishing, check the pose once more: head square to the camera, eyes level, nose centred under the eyes. No neck or body visible.';
async function drawGemini(prompt, crops, label) {
  const parts = [{ text: GEMINI_FIRST + prompt + GEMINI_LAST }, ...crops.map((b) => ({ inline_data: { mime_type: 'image/jpeg', data: b.toString('base64') } }))];
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '3:2', imageSize: '2K' } } }) });
  const json = await res.json();
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${JSON.stringify(json).slice(0, 400)}`);
  const img = (json.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData || p.inline_data);
  if (!img) throw new Error(`Gemini returned no image: ${JSON.stringify(json).slice(0, 400)}`);
  logSpend({ step: 'generate', label, model: GEMINI_MODEL, usd: 0.134, provider: 'google', priceFromDocs: true, usage: json.usageMetadata });
  return Buffer.from((img.inlineData || img.inline_data).data, 'base64');
}

export async function inspect2(img, label) {
  const m = await sharp(img).metadata(), jpeg = await sharp(img).jpeg({ quality: 92 }).toBuffer();
  const r = await openai.chat.completions.create({ model: spec.MODELS.inspect, reasoning_effort: 'low',
    messages: [{ role: 'user', content: [{ type: 'text', text: spec.inspectQuestion(m.width, m.height) }, { type: 'image_url', image_url: { url: dataUrl(jpeg), detail: 'high' } }] }],
    response_format: { type: 'json_schema', json_schema: { name: 'inspection', strict: true, schema: spec.INSPECT_SCHEMA } } });
  logSpend({ step: 'inspect2', label, model: spec.MODELS.inspect, usd: visionUsd(r.usage) });
  return { ...JSON.parse(r.choices[0].message.content), width: m.width, height: m.height };
}

// The closer look at the eyes: an enlarged strip around them, pupils located again.
export async function refineEyes(img, mk, label) {
  const L = mk.left_pupil, R = mk.right_pupil, ipd = Math.hypot(R.x - L.x, R.y - L.y), cy = (L.y + R.y) / 2;
  const left = Math.max(0, Math.round(L.x - 0.5 * ipd)), top = Math.max(0, Math.round(cy - 0.4 * ipd));
  const width = Math.min(mk.width - left, Math.round(2 * ipd)), height = Math.min(mk.height - top, Math.round(0.8 * ipd));
  const zoom = 1536 / width, strip = await sharp(img).extract({ left, top, width, height }).resize(1536, Math.round(height * zoom), { kernel: 'lanczos3' }).jpeg({ quality: 92 }).toBuffer();
  const r = await openai.chat.completions.create({ model: spec.MODELS.inspect, reasoning_effort: 'low',
    messages: [{ role: 'user', content: [{ type: 'text', text: spec.eyesQuestion(1536, Math.round(height * zoom)) }, { type: 'image_url', image_url: { url: dataUrl(strip), detail: 'high' } }] }],
    response_format: { type: 'json_schema', json_schema: { name: 'eyes', strict: true, schema: spec.EYES_SCHEMA } } });
  logSpend({ step: 'eyes', label, model: spec.MODELS.inspect, usd: visionUsd(r.usage) });
  const e = JSON.parse(r.choices[0].message.content), back = (p) => ({ x: Math.round(left + p.x / zoom), y: Math.round(top + p.y / zoom) });
  return { ...mk, first_look: { left_pupil: L, right_pupil: R }, left_pupil: back(e.left_pupil), right_pupil: back(e.right_pupil) };
}

const LENS = {
  35: '35mm lens about 40 cm from the dog: the nose a little enlarged, the ears a little further back.', // noir-v1
  50: '50mm lens about 80 cm from the dog: natural proportions. The nose and the muzzle are neither enlarged nor flattened against the eyes and the skull.',
  85: spec.CAMERA,
};

async function make(round, job) {
  const [dogId, engine, optText = ''] = job.split(':');
  const opt = Object.fromEntries(optText.split(',').filter(Boolean).map((o) => o.split('=')));
  const label = `${dogId}-${engine}${opt.tag ? '-' + opt.tag : ''}`, dir = OUT(round, label), t0 = Date.now();
  fs.mkdirSync(dir, { recursive: true });
  try {
    const rawFile = path.join(dir, 'raw.png'), marksFile = path.join(dir, 'marks.json');
    const reuse = (process.env.REUSE || process.env.REINSPECT) && fs.existsSync(rawFile) && fs.existsSync(marksFile); // REINSPECT also repeats the (paid) inspection
    let raw, mk, note = '';
    if (reuse) {
      raw = fs.readFileSync(rawFile); note = fs.readFileSync(path.join(dir, 'photos.txt'), 'utf8');
      mk = process.env.REINSPECT ? await refineEyes(raw, await inspect2(raw, `${round}/${label}`), `${round}/${label}`) : JSON.parse(fs.readFileSync(marksFile, 'utf8'));
      if (process.env.REFINE) mk = await refineEyes(raw, { ...mk, ...(mk.first_look || {}) }, `${round}/${label}`);
      fs.writeFileSync(marksFile, JSON.stringify(mk));
    } else {
      const dropped = (opt.drop || '').split('+').filter(Boolean);
      const photos = (await judgePhotos(dogId)).filter((p) => !dropped.includes(p.name));
      const { chosen, leftOut } = spec.choosePhotos(photos, { lead: opt.lead ? photos.findIndex((p) => p.name === opt.lead) : null });
      note = chosen.map((c) => `${photos[c.index].name} ${c.role}`).join(', ');
      const used = chosen.map((c) => photos[c.index]);
      const dog = await describe(`${dogId}-${used.map((p) => p.name.slice(-4)).sort().join('')}`, used.map((p) => p.jpeg));
      const prompt = spec.buildPrompt(dog, chosen, { camera: LENS[opt.lens || 85] });
      fs.writeFileSync(path.join(dir, 'prompt.txt'), prompt);
      fs.writeFileSync(path.join(dir, 'photos.txt'), note);
      const crops = await Promise.all(used.map(faceCrop));
      crops.forEach((c, i) => fs.writeFileSync(path.join(dir, `crop${i + 1}-${used[i].name}.jpg`), c));
      raw = engine === 'gemini' ? await drawGemini(prompt, crops, `${round}/${label}`) : await drawOpenAI(prompt, crops, `${round}/${label}`);
      fs.writeFileSync(rawFile, raw);
      mk = await refineEyes(raw, await inspect2(raw, `${round}/${label}`), `${round}/${label}`);
      fs.writeFileSync(marksFile, JSON.stringify(mk));
      if (leftOut.length) note += ` | left out: ${leftOut.map((l) => `${photos[l.index].name} (${l.why})`).join(', ')}`;
      fs.writeFileSync(path.join(dir, 'photos.txt'), note);
    }
    const p = await place2(raw, mk), final = await finish(p.grey, p.black, p.neck);
    const failed = spec.problems(mk, p.pose, p.framing);
    fs.writeFileSync(path.join(dir, 'final.jpg'), final);
    console.log(`[${label}] ${Math.round((Date.now() - t0) / 1000)}s | ${note}\n   ${poseText(p)} | head ${Math.round(p.framing.headWidth * 100)}%w eyes ${Math.round(p.framing.eyeAt * 100)}% nose ${Math.round(p.framing.noseAt * 100)}% | neck L ${mk.left_neck_visible ? 'seen' : 'none'} R ${mk.right_neck_visible ? 'seen' : 'none'} | check: ${failed.length ? failed.join(', ') : 'pass'}`);
    return { label, jpg: final, text: `${opt.lens ? 'lens ' + opt.lens + 'mm | ' : ''}${note.split(' | ')[0]}\n${failed.length ? 'CHECK FAILS: ' + failed.join(', ') : 'check passes'}${Object.keys(p.neck).length ? ', neck seen: burnt out below the ears' : ''}` };
  } catch (e) { console.log(`[${label}] FAILED ${e.status || ''} ${e.message}`); return null; }
}

// The ten noir-v1 pictures, and where the neck starts on dogs B and D (marked by eye for the free
// test; in the pipeline the inspection returns these points).
export const V1 = { A: 'b1/A-oscene', B: 'b2/B-oscene', C: 'b1/C-oscene', D: 'b2/D-oscene', E: 'b1/E-oscene', F: 'b2/F-oscene', G: 'b2/G-oscene', H: 'b1/H-oscene', I: 'b2/I-oscene', J: 'b2/J-oscene' };
const NECK_BY_EYE = {
  B: { left_neck_visible: true, left_cheek_top: { x: 335, y: 800 }, left_jaw_exit: { x: 395, y: 1024 }, left_ear_bottom: { x: 265, y: 835 }, right_ear_bottom: { x: 1240, y: 795 }, right_neck_visible: true, right_cheek_top: { x: 1205, y: 790 }, right_jaw_exit: { x: 1150, y: 1024 } },
  D: { left_neck_visible: true, left_cheek_top: { x: 452, y: 715 }, left_jaw_exit: { x: 585, y: 1024 }, left_ear_bottom: { x: 330, y: 770 }, right_ear_bottom: { x: 1200, y: 760 }, right_neck_visible: true, right_cheek_top: { x: 1085, y: 690 }, right_jaw_exit: { x: 985, y: 1024 } },
};

const mode = process.argv[1].endsWith('noir2.mjs') ? process.argv[2] : null;
if (mode === 'free') {
  const rows = [];
  fs.mkdirSync(OUT('free'), { recursive: true });
  for (const d of process.argv.slice(3).length ? process.argv.slice(3) : Object.keys(V1)) {
    const dir = OUT(V1[d]), raw = fs.readFileSync(path.join(dir, 'raw.png')), mk = { ...JSON.parse(fs.readFileSync(path.join(dir, 'marks.json'), 'utf8')), ...NECK_BY_EYE[d] };
    const p = await place2(raw, mk), after = await finish(p.grey, p.black, p.neck);
    fs.writeFileSync(OUT('free', `${d}.jpg`), after);
    console.log(`[${d}] ${poseText(p)} | head ${Math.round(p.framing.headWidth * 100)}%w eyes ${Math.round(p.framing.eyeAt * 100)}% nose ${Math.round(p.framing.noseAt * 100)}%`);
    rows.push([{ jpg: fs.readFileSync(path.join(dir, 'final.jpg')), label: `Dog ${d}  before (noir-v1)` }, { jpg: after, label: `Dog ${d}  after, same picture, free fixes\n${poseText(p)}${NECK_BY_EYE[d] ? ', neck burnt out' : ''}` }]);
  }
  console.log('sheet:', await sheet(rows, OUT('review', '9-free-tests.jpg')));
}
if (mode === 'photos') {
  for (const d of process.argv.slice(3)) {
    const photos = await judgePhotos(d), { chosen, leftOut } = spec.choosePhotos(photos);
    for (const p of photos) console.log(`${d}/${p.name}: ${p.takenAt ? p.takenAt.toISOString().slice(0, 10) : 'no date'} | ${p.view}, ${p.shot}, ${p.life_stage}${p.portrait_mode ? ', portrait mode' : ''}${p.eyes_visible ? '' : ', eyes hidden'} | head ${Math.min(p.x1 - p.x0, p.y1 - p.y0)}px, sharpness ${p.face_quality} | trust ${spec.trustOf(p)}`);
    console.log(`  chosen: ${chosen.map((c) => `${photos[c.index].name} = ${c.role} (${c.why})`).join('; ')}`);
    console.log(`  left out: ${leftOut.map((l) => `${photos[l.index].name} (${l.why})`).join('; ') || 'none'}`);
  }
  console.log('total logged spend $' + totalSpend().toFixed(2));
}
if (mode === 'round') {
  const [round, colsArg, ...jobs] = process.argv.slice(3), cols = Number(colsArg);
  const done = (await Promise.all(jobs.map((j) => make(round, j)))).filter(Boolean);
  const rows = []; for (let i = 0; i < done.length; i += cols) rows.push(done.slice(i, i + cols).map((r) => ({ jpg: r.jpg, label: `${r.label}\n${r.text}` })));
  console.log('sheet:', await sheet(rows, OUT(round, 'sheet.jpg')), '| total logged spend $' + totalSpend().toFixed(2));
}
