// Portrait generation. One function does the whole job:
//
//   const { png, width, height, meta } = await generateHead(photo);
//
// One photo of the dog in (a JPEG, PNG or WebP buffer; a list holding that one photo is accepted
// too, so earlier callers keep working), one finished portrait out: a
// black-and-white photograph of the dog peeking up out of a black background, landscape 3:2,
// as a PNG, plus metadata. The recipe is prompts/noir-v3.js; the steps are:
//   1. judge the photo: where the head is, and what kind of photo it is (a phone held close,
//      a view from above, a profile), so the image model can be told
//   2. cut a tight crop of the face
//   3. describe the dog from that crop
//   4. Nano Banana Pro draws the whole picture from the same face crops
//   5. the reading model finds the eyes and the nose on the result, and traces the outline of
//      the head
//   6. code straightens the head, sizes it by its eye distance, puts the nose on the same line
//      in every portrait, fades to black whatever lies outside the head's outline below the
//      eyes (a neck, shoulders), and lays the shadow. Not one hair of the head is redrawn.
//   7. the reading model checks the finished frame, the picture the customer will see. If it
//      still finds a piece of neck, it traces it, code fades it, and the frame is checked again.
//      (A further check, the portrait compared with the photos, is built but still switched off.)
// If the check fails, steps 4 to 7 run a second time. A portrait therefore costs one paid
// picture, or two.
//
// Everything runs on Google's Gemini API and needs one key, GEMINI_API_KEY. What the portrait
// cost is returned in `meta.cost`.
//
// The photo may be given as a buffer or as { buffer, takenAt, focal35 }. The lens (35mm-equivalent
// focal length) tells how near the camera was. It is read from the photo's EXIF data when it
// still carries it; if the upload step strips EXIF, call photoFacts(buffer) there first and pass
// the values along. (The capture date only mattered for choosing among several photos.)
//
// The picture is finished: it is NOT transparent and has no colour. (The function keeps the name
// generateHead and the `png` key from the five-colour version so callers do not have to change.)
const { AsyncLocalStorage } = require('node:async_hooks');
const spec = require('../prompts/noir-v3');

const sharp = (...args) => require('sharp')(...args); // loaded on first use
const FRAME = { width: spec.IMAGE.width, height: spec.IMAGE.height };
const GOOGLE = 'https://generativelanguage.googleapis.com/v1beta';

class PortraitError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.code = code; // 'bad_input' | 'not_same_dog' | 'no_image' | 'no_answer'
    this.extra = extra;
  }
}

const round = (n) => Math.round(n * 1000) / 1000;
const toJpeg = (picture, quality = 92) => sharp(picture).jpeg({ quality }).toBuffer();

// What the portrait being made has cost so far. Each call to generateHead has its own tally,
// so two portraits made at the same time do not mix.
const tally = new AsyncLocalStorage();
const charge = (usd, what) => { const t = tally.getStore(); if (t) { t.usd += usd; t[what] += 1; } };

function googleKey() {
  if (!process.env.GEMINI_API_KEY) throw new PortraitError('no_image', 'GEMINI_API_KEY is not set.');
  return process.env.GEMINI_API_KEY;
}

// One question to the reading model about one or more images; the answer comes back as JSON in
// the shape of `schema`. `store: false` asks Google not to keep the photos. One retry.
async function read(schema, question, jpegs, { resolution = 'high' } = {}) {
  const body = JSON.stringify({
    model: spec.MODELS.read,
    input: [{ type: 'text', text: question }, ...jpegs.map((jpeg) => ({ type: 'image', data: jpeg.toString('base64'), mime_type: 'image/jpeg', resolution }))],
    response_format: { type: 'text', mime_type: 'application/json', schema },
    generation_config: { thinking_level: 'low' },
    store: false,
  });
  let problem = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await fetch(`${GOOGLE}/interactions`, {
      method: 'POST', body, signal: AbortSignal.timeout(120_000),
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': googleKey(), 'Api-Revision': '2026-05-20' },
    });
    const json = await res.json().catch(() => ({}));
    const use = json.usage || {};
    charge(((use.total_input_tokens || 0) * spec.PRICES.readInput + ((use.total_output_tokens || 0) + (use.total_thought_tokens || 0)) * spec.PRICES.readOutput) / 1e6, 'readings');
    const said = (json.steps || []).filter((step) => step.type === 'model_output').flatMap((step) => step.content || []).filter((part) => part.type === 'text').map((part) => part.text).join('');
    try { if (res.ok && said) return JSON.parse(said); } catch { /* not JSON: try again */ }
    problem = { status: res.status, reply: JSON.stringify(json).slice(0, 300) };
  }
  throw new PortraitError('no_answer', 'The reading model gave no usable answer.', problem);
}

// One call to Nano Banana Pro: a prompt and some images in, one picture out.
async function nanoBanana(prompt, jpegs) {
  const res = await fetch(`${GOOGLE}/models/${spec.MODELS.image}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': googleKey() },
    signal: AbortSignal.timeout(180_000),
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }, ...jpegs.map((jpeg) => ({ inline_data: { mime_type: 'image/jpeg', data: jpeg.toString('base64') } }))] }],
      generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: spec.IMAGE.aspectRatio, imageSize: spec.IMAGE.imageSize } },
    }),
  });
  const json = await res.json().catch(() => ({}));
  const parts = (json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts) || [];
  const drawn = parts.map((p) => p.inlineData || p.inline_data).find(Boolean);
  if (!res.ok || !drawn) throw new PortraitError('no_image', 'The image model returned no image.', { status: res.status, reply: JSON.stringify(json).slice(0, 300) });
  charge(spec.PRICES.picture, 'pictures');
  return Buffer.from(drawn.data, 'base64');
}

// What the camera wrote into the photo: when it was taken and with which lens. Either may be null.
// EXIF is a small table of numbered entries; we read two of them (0x9003 = the capture date,
// 0xA405 = the focal length as a 35mm equivalent), both kept in the sub-table 0x8769 points to.
async function photoFacts(buffer) {
  try {
    const { exif } = await sharp(buffer).metadata();
    const table = exif.subarray(exif.toString('latin1', 0, 4) === 'Exif' ? 6 : 0);
    const little = table.toString('latin1', 0, 2) === 'II';
    const u16 = (at) => (little ? table.readUInt16LE(at) : table.readUInt16BE(at));
    const u32 = (at) => (little ? table.readUInt32LE(at) : table.readUInt32BE(at));
    const entries = {}; // entry number -> where its value is stored
    const list = (at) => { for (let i = 0, count = u16(at); i < count; i++) entries[u16(at + 2 + i * 12)] = at + 10 + i * 12; };
    list(u32(4));
    if (entries[0x8769]) list(u32(entries[0x8769]));
    const stamp = entries[0x9003] ? table.toString('latin1', u32(entries[0x9003]), u32(entries[0x9003]) + 19) : '';
    const date = new Date(stamp.replace(/^(\d{4}):(\d{2}):(\d{2}) /, '$1-$2-$3T'));
    return { takenAt: Number.isNaN(date.getTime()) ? null : date, focal35: (entries[0xA405] && u16(entries[0xA405])) || null };
  } catch {
    return { takenAt: null, focal35: null }; // no EXIF data, or not readable
  }
}

// Upright, at most 1536 px, re-encoded as JPEG. Re-encoding also drops EXIF data such as GPS,
// so the capture date and the lens are read first.
async function prepare(photo) {
  const given = Buffer.isBuffer(photo) ? { buffer: photo } : photo;
  const facts = await photoFacts(given.buffer);
  const jpeg = await sharp(given.buffer).rotate().resize(1536, 1536, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
  const { width, height } = await sharp(jpeg).metadata();
  return { jpeg, width, height, takenAt: given.takenAt ? new Date(given.takenAt) : facts.takenAt, focal35: given.focal35 || facts.focal35 };
}

// Step 1: one look per photo.
async function judgePhoto(photo) {
  const answer = await read(spec.PHOTO_SCHEMA, spec.PHOTO_QUESTION, [photo.jpeg]);
  const box = Array.isArray(answer.head_box) && answer.head_box.length === 4 ? answer.head_box : [0, 0, 0, 0];
  return { ...photo, ...spec.toPixels({ ...answer, head_box: box, head_visible: answer.head_visible && box[2] > box[0] }, photo.width, photo.height) };
}

// Step 3: from the face crops, where the head is large enough to tell a lip from a nose.
const describeDog = (faces) => read(spec.DESCRIBE_SCHEMA, `${spec.DESCRIBE_INSTRUCTIONS}\n\nDescribe this dog.`, faces);

// A tight square crop of the face. A dog that is small in its photo reaches the image model
// with far more detail this way, and people in the photo are mostly cut away.
function faceCrop(photo) {
  const side = Math.round(Math.max(photo.x1 - photo.x0, photo.y1 - photo.y0) * 1.6);
  const left = Math.max(0, Math.round((photo.x0 + photo.x1) / 2 - side / 2)), top = Math.max(0, Math.round((photo.y0 + photo.y1) / 2 - side / 2));
  return sharp(photo.jpeg).extract({ left, top, width: Math.min(photo.width - left, side), height: Math.min(photo.height - top, side) })
    .resize(1024, 1024, { fit: 'inside', kernel: 'lanczos3' }).jpeg({ quality: 92 }).toBuffer();
}

// Step 4: the portrait, from the dog's face crops in the order the prompt names them.
const drawPortrait = (dog, roles, faces) => nanoBanana(spec.buildPrompt(dog, roles), faces);

// Step 5: the whole picture first, then a closer look at an enlarged strip around the eyes,
// because the tilt of the head is measured from them.
async function findMarks(picture) {
  const { width, height } = await sharp(picture).metadata();
  const marks = spec.toPixels(await read(spec.MARKS_SCHEMA, spec.MARKS_QUESTION, [await toJpeg(picture)], { resolution: 'ultra_high' }), width, height);

  const L = marks.left_pupil, R = marks.right_pupil, apart = Math.hypot(R.x - L.x, R.y - L.y);
  const left = Math.max(0, Math.round(L.x - apart / 2)), top = Math.max(0, Math.round((L.y + R.y) / 2 - 0.4 * apart));
  const strip = { left, top, width: Math.min(width - left, Math.round(2 * apart)), height: Math.min(height - top, Math.round(0.8 * apart)) };
  if (strip.width > 40 && strip.height > 20) {
    const enlarged = await sharp(picture).extract(strip).resize(1536, null, { kernel: 'lanczos3' }).jpeg({ quality: 92 }).toBuffer();
    const eyes = spec.toPixels(await read(spec.EYES_SCHEMA, spec.EYES_QUESTION, [enlarged]), strip.width, strip.height);
    marks.left_pupil = { x: strip.left + eyes.left_pupil.x, y: strip.top + eyes.left_pupil.y };
    marks.right_pupil = { x: strip.left + eyes.right_pupil.x, y: strip.top + eyes.right_pupil.y };
  }
  return { ...marks, width, height };
}

// Step 5, second half: the outline of the head, as points in pixels of the drawn picture.
// Null if the reading model gives none: the portrait is then finished without it.
async function findOutline(picture) {
  const { width, height } = await sharp(picture).metadata();
  const answer = await read(spec.OUTLINE_SCHEMA, spec.OUTLINE_QUESTION, [await toJpeg(picture)], { resolution: 'ultra_high' }).catch(() => null);
  const points = answer && Array.isArray(answer.outline) ? answer.outline.filter((pt) => pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) : [];
  return points.length >= 8 ? points.map((pt) => ({ x: pt.x * width / 1000, y: pt.y * height / 1000 })) : null;
}

// Step 6, first half: one move of the whole picture (rotate the eyes level, slide the nose back
// under the eyes, scale, shift). Nothing is redrawn; the areas the move uncovers are filled with
// the picture's own black. Returns the frame as plain grey values, not yet shadowed.
async function placePicture(picture, marks) {
  const pose = spec.poseOf(marks);
  const rad = -pose.rotate * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad), k = pose.slide;
  const straight = [[cos + k * sin, -sin + k * cos], [sin, cos]]; // the rotation, then the sideways slide
  const apply = (m, p) => ({ x: m[0][0] * p.x + m[0][1] * p.y, y: m[1][0] * p.x + m[1][1] * p.y });
  const nose = apply(straight, marks.nose_centre);
  const headWidthPx = marks.head_right_x - marks.head_left_x;
  const fit = FRAME.width / marks.width; // the picture arrives larger than the frame
  const { scale: enlarge, noseLine, rule } = spec.placementFor({
    ipdPx: pose.ipd * fit, headWidthPx: headWidthPx * fit, noseY: nose.y * fit,
    topY: apply(straight, { x: marks.nose_centre.x, y: marks.head_top_y }).y * fit,
    bottomY: (Math.min(apply(straight, { x: marks.head_left_x, y: marks.height }).y, apply(straight, { x: marks.head_right_x, y: marks.height }).y) - 2) * fit,
  }, FRAME);
  const scale = enlarge * fit;
  const move = straight.map((row) => row.map((v) => v * scale));
  // sharp puts the top-left corner of the moved picture's bounding box at 0,0
  const corners = [{ x: 0, y: 0 }, { x: marks.width, y: 0 }, { x: 0, y: marks.height }, { x: marks.width, y: marks.height }].map((c) => apply(move, c));
  const minX = Math.min(...corners.map((c) => c.x)), minY = Math.min(...corners.map((c) => c.y));
  const movedNose = apply(move, marks.nose_centre);
  const shift = { x: FRAME.width / 2 - (movedNose.x - minX), y: noseLine * FRAME.height - (movedNose.y - minY) };
  const toFrame = (p) => { const q = apply(move, p); return { x: q.x - minX + shift.x, y: q.y - minY + shift.y }; };

  // The backdrop the model drew, measured in a top corner.
  const corner = await sharp(picture).greyscale().extract({ left: 0, top: 0, width: 40, height: 40 }).raw().toBuffer();
  const black = [...corner].sort((a, b) => a - b)[corner.length >> 1];
  const fill = { r: black, g: black, b: black, alpha: 1 };

  // The picture's own top and side edges fade into its black, so no seam can show after the move.
  const { data: grey, info } = await sharp(picture).flatten({ background: fill }).greyscale().raw().toBuffer({ resolveWithObject: true });
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    const keep = spec.edgeKeep(x / info.width, y / info.height);
    if (keep < 1) grey[y * info.width + x] = Math.round(black + (grey[y * info.width + x] - black) * keep);
  }
  const moved = await sharp(grey, { raw: { width: info.width, height: info.height, channels: 1 } })
    .affine([move[0][0], move[0][1], move[1][0], move[1][1]], { background: fill, interpolator: require('sharp').interpolators.bicubic }).png().toBuffer();
  const size = await sharp(moved).metadata();
  const x = Math.round(shift.x), y = Math.round(shift.y);
  const cut = { left: Math.max(0, -x), top: Math.max(0, -y) };
  cut.width = Math.min(size.width - cut.left, FRAME.width - Math.max(0, x));
  cut.height = Math.min(size.height - cut.top, FRAME.height - Math.max(0, y));
  const visible = await sharp(moved).extract(cut).toBuffer();
  const frame = await sharp({ create: { ...FRAME, channels: 3, background: fill } })
    .composite([{ input: visible, left: Math.max(0, x), top: Math.max(0, y) }]).greyscale().raw().toBuffer();

  const eye = toFrame({ x: (marks.left_pupil.x + marks.right_pupil.x) / 2, y: (marks.left_pupil.y + marks.right_pupil.y) / 2 });
  const noseInFrame = toFrame(marks.nose_centre);
  return {
    frame, black, pose, toFrame,
    face: { centreX: noseInFrame.x, eyeY: eye.y, noseY: noseInFrame.y, eyeDistance: pose.ipd * scale }, // in pixels of the frame

    framing: {
      noseAt: round(noseLine),
      eyeAt: round(eye.y / FRAME.height),
      headWidth: round(headWidthPx * scale / FRAME.width),
      enlarged: round(enlarge), rule,
      tilt: round(pose.tilt), turn: round(pose.turn),
      straightened: pose.rotate !== 0 || pose.slide !== 0,
      drawnNoseAt: round(marks.nose_centre.y / marks.height), // where the image model itself put the nose: near the bottom means it composed the peek
    },
  };
}

// A drawing of polygons, white on black, widened by `grow` pixels and softened: 255 inside.
function polygons(list, grow, feather) {
  const { width: W, height: H } = FRAME;
  const shapes = list.map((pts) => `<polygon points="${pts.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ')}" fill="#fff" stroke="#fff" stroke-width="${2 * grow}" stroke-linejoin="round"/>`).join('');
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#000"/>${shapes}</svg>`)).greyscale().blur(Math.max(1, feather)).raw().toBuffer();
}

// How much of each pixel of the frame is kept (0 to 255). What lies outside the head's outline
// fades to black: a neck, shoulders, the dog's back behind its head, an uneven backdrop. The
// margin is narrow below the eyes, where a neck sits right against the jowls, and wide above
// them, where the fine hairs of the skull and the ears must stay. Every area of neck or body the
// last look has traced (`bodyAreas`, in pixels of the frame) fades too. The middle of the face is
// never touched, so a badly traced line can dim a neck but cannot cut into the eyes or the muzzle.
async function headMask(outline, placed, bodyAreas = []) {
  const { width: W, height: H } = FRAME, m = spec.MASK, f = placed.face;
  const head = outline ? [outline.map((pt) => placed.toFrame(pt))] : null;
  const tight = head ? await polygons(head, m.grow * W, m.feather * W) : null;
  const loose = head ? await polygons(head, m.growAbove * W, 2 * m.feather * W) : null;
  const body = bodyAreas.length ? await polygons(bodyAreas, m.areaGrow * W, m.feather * W) : null;
  const bodyLoose = bodyAreas.length ? await polygons(bodyAreas, m.growAbove * W, 2 * m.feather * W) : null; // above the eyes an area is widened more, so no rim of it is left
  const smooth = (from, to, v) => { const t = Math.min(1, Math.max(0, (v - from) / (to - from))); return t * t * (3 - 2 * t); };
  const keep = Buffer.alloc(W * H);
  for (let y = 0; y < H; y++) {
    const below = smooth(f.eyeY + m.fromEyes[0] * H, f.eyeY + m.fromEyes[1] * H, y); // 0 above the eyes, 1 below
    const inCoreRows = smooth(f.eyeY - (m.coreTop + 0.2) * f.eyeDistance, f.eyeY - m.coreTop * f.eyeDistance, y);
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const core = inCoreRows * (1 - smooth(m.core * f.eyeDistance, (m.core + 0.25) * f.eyeDistance, Math.abs(x - f.centreX))); // 1 in the middle of the face
      const outsideHead = head ? below * (1 - tight[i] / 255) + (1 - below) * (1 - loose[i] / 255) : 0;
      const outside = Math.max(outsideHead, body ? (below * body[i] + (1 - below) * bodyLoose[i]) / 255 : 0);
      keep[i] = Math.round(255 * (1 - (1 - core) * outside));
    }
  }
  return keep;
}

// Step 6, second half: the fade outside the head, the shadow, and the black lifted to PetArt's
// background so every portrait shares it.
async function finishFrame({ frame, black }, mask = null) {
  const lift = (255 - spec.BLACK_LEVEL) / (255 - black);
  const out = Buffer.alloc(FRAME.width * FRAME.height);
  for (let y = 0; y < FRAME.height; y++) for (let x = 0; x < FRAME.width; x++) {
    const i = y * FRAME.width + x;
    const keep = spec.shadowAt(x / FRAME.width, y / FRAME.height) * (mask ? mask[i] / 255 : 1);
    out[i] = Math.round(Math.max(0, frame[i] - black) * keep * lift + spec.BLACK_LEVEL);
  }
  return sharp(out, { raw: { ...FRAME, channels: 1 } }).toColourspace('srgb').png().toBuffer();
}

// Step 7: the last look, at the finished frame.
const checkFrame = async (png) => spec.toPixels(await read(spec.CHECK_SCHEMA, spec.CHECK_QUESTION, [await toJpeg(png)]), FRAME.width, FRAME.height);
const neckShows = (check) => check.left_neck_visible || check.right_neck_visible;
const neckAreasOf = (check) => (neckShows(check) && Array.isArray(check.neck_areas) ? check.neck_areas.filter((area) => Array.isArray(area) && area.length >= 3) : []);

// Step 7, second half: the finished portrait next to the face crops it was made from.
const compareWithPhotos = async (png, faces) => read(spec.LIKENESS_SCHEMA, spec.LIKENESS_QUESTION, [await toJpeg(png), ...faces]);

// Steps 5 to 7 on one drawn picture. `known` may hold readings already made of this picture
// (`marks`, `outline`); the experiments use it to repeat the free steps without paying again.
async function finishPicture(picture, faces, known = {}) {
  const [marks, outline] = await Promise.all([known.marks || findMarks(picture), known.outline !== undefined ? known.outline : findOutline(picture)]);
  const placed = await placePicture(picture, marks);
  let png = await finishFrame(placed, outline ? await headMask(outline, placed) : null);
  let check = await checkFrame(png);
  // A piece of neck is still there: fade the areas the last look traced, and look again.
  const neckAreas = neckAreasOf(check);
  if (neckAreas.length) {
    png = await finishFrame(placed, await headMask(outline, placed, neckAreas));
    check = await checkFrame(png);
  }
  const likeness = spec.CHECK_LIKENESS ? await compareWithPhotos(png, faces) : null; // off until tested, see the recipe
  return {
    png, marks, outline, placed, neckAreas, check, likeness,
    framing: { ...placed.framing, outlined: Boolean(outline), neckFaded: neckAreas.length > 0 },
    failed: spec.problems(check, placed.pose, placed.framing, likeness),
  };
}

async function makePortrait(photos, onStep) {
  const prepared = await Promise.all(photos.map(prepare));

  onStep('photos');
  const judged = await Promise.all(prepared.map(judgePhoto));
  let { chosen, leftOut } = spec.choosePhotos(judged);
  const headFound = chosen.length > 0;
  // No head found in any photo: show the image model the whole photos, as they are.
  if (!headFound) { chosen = judged.map((_, index) => ({ index, role: index === 0 ? 'lead' : 'shape', why: 'whole photo' })); leftOut = []; }
  const used = chosen.map((c) => judged[c.index]);
  const faces = headFound ? await Promise.all(used.map(faceCrop)) : used.map((p) => p.jpeg);

  onStep('describe');
  const dog = await describeDog(faces);
  if (!dog.same_dog) throw new PortraitError('not_same_dog', 'The photos do not all show the same dog.', { dog });

  let best = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    onStep(`draw ${attempt}`);
    const raw = await drawPortrait(dog, chosen, faces);
    onStep(`check ${attempt}`);
    const result = await finishPicture(raw, faces);
    if (!best || result.failed.length < best.failed.length) best = { ...result, attempt };
    if (result.failed.length === 0) break;
  }
  const png = best.png;
  const cost = tally.getStore();

  return {
    png, // the finished portrait: black and white on black, not transparent
    width: FRAME.width,
    height: FRAME.height,
    meta: {
      promptVersion: spec.PROMPT_VERSION,
      models: spec.MODELS,
      dog, // breed, markings, ear type, expression: the description used for the picture
      photos: chosen.map(({ index, role, why }) => ({ index, role, why })), // which uploaded photos were used, and for what
      photosLeftOut: leftOut, // and which were not, with the reason
      framing: best.framing,
      facePhotos: faces.length, // how many photos the image model was shown
      quality: { passed: best.failed.length === 0, problems: best.failed, attempts: best.attempt },
      likeness: best.likeness, // how close the portrait is to the photos (0-10), and the differences seen
      cost: { usd: round(cost.usd), pictures: cost.pictures, readings: cost.readings, provider: 'google' }, // what this portrait cost, for the spending cap
      transparent: false,
      background: spec.BACKGROUND,
      backgrounds: { black: spec.BACKGROUND }, // the only one now; kept for callers written for five colours
    },
  };
}

function generateHead(photos, { onStep = () => {} } = {}) {
  const list = Array.isArray(photos) ? photos : [photos];
  if (list.length !== 1 || !list[0]) return Promise.reject(new PortraitError('bad_input', 'Give one photo of the dog.'));
  return tally.run({ usd: 0, pictures: 0, readings: 0 }, () => makePortrait(list, onStep));
}

// The portrait as a JPEG. The colour argument is ignored: there is one background, black.
const onColour = (png) => toJpeg(png);

// photoFacts is for the upload step (see the top of this file). `steps` and `withTally` are for
// the experiments in experiments/portrait-pipeline, which run these same steps one at a time.
module.exports = {
  generateHead, onColour, PortraitError, BACKGROUNDS: { black: spec.BACKGROUND }, photoFacts,
  steps: { prepare, judgePhoto, describeDog, faceCrop, drawPortrait, findMarks, findOutline, placePicture, headMask, finishFrame, checkFrame, neckAreasOf, compareWithPhotos, finishPicture },
  withTally: (work) => { const cost = { usd: 0, pictures: 0, readings: 0 }; return tally.run(cost, work).then((result) => ({ result, cost })); },
};
