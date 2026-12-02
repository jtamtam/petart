// Round 4: the look. Compares the current prompt with a true top-down "peek" prompt, both fed with
// tight face crops of the dog. Usage: node round4.mjs <round> <dog:style[:tag]> ...   style = level | peek
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { toFile } from 'openai';
import { ROOT, openai, IMAGE_MODEL, W, H, buildPrompt, locate, logSpend, totalSpend, COLOURS } from './lib.mjs';
import { register2 } from './register2.mjs';

export function peekPrompt(dog) {
  const dropEars = /drop/.test(dog.ear_type);
  const { same_dog: _x, ...description } = dog;
  return `Create a real studio photograph of the dog in the reference photos, on a fully transparent background.

SUBJECT
This exact individual dog, not a generic dog of its breed. Keep its true age, its true face shape and every marking in its true place:
${JSON.stringify(description, null, 2)}
The reference photos are the truth about this dog: where the description and the photos disagree, follow the photos. No collar, harness, leash or tag.

THE PICTURE: THE DOG LOOKS UP AT US
The photographer stands over the dog and the dog looks up. The camera looks down on the dog from above its head, at about 30 degrees, from close by. The dog keeps its chin low and rolls its eyes up to the lens. We see the top of the skull as a broad dome, the brow, both eyes looking up from under the brow with a thin crescent of white beneath each iris, and the nose large and close to the lens in the lower part of the picture. The mouth and chin are mostly hidden beneath the nose.
- Landscape frame, 3:2. The head is centred left to right. The top quarter of the frame is empty.
- The eyes sit about 50% of the way down the frame, both at the same height. The centre of the nose sits about 70% of the way down, no lower.
- Below the nose the picture keeps going: the front of the muzzle and the lips continue for the whole bottom quarter of the frame and run off the bottom edge, which crops them. Draw real fur all the way down to the bottom edge, with no hard straight cut and no floating chin.
- No neck, no throat, no chest, no shoulders, no body, no paws anywhere: beside the head there is only transparency.
- With its ears the head spans about 60% of the frame width. ${dropEars ? 'The hanging ears may run off the bottom edge.' : 'Both ears are complete inside the frame.'}

CAMERA
- 35mm lens about 40 cm from the dog: the gentle wide-angle look of a close portrait, the nose a little enlarged, the ears a little further back.
- Shallow depth of field: both eyes tack sharp, the tip of the nose and the ears falling very slightly soft.
- The head is square to the camera: not turned left or right, not tilted, symmetrical, the nose on the vertical centre line of the frame.
- Both eyes look straight into the lens with this dog's own expression: ${dog.eye_expression}

LIGHT AND FINISH
- One large soft light from above and slightly to the left, with a gentle fill from the right. The face has depth and shape: soft shadow under the brow and down one side, nothing burnt out, nothing lost in black. A bright round catchlight in each eye.
- Rich, true colour with deep blacks and clean whites. Every hair, every whisker and the wet texture of the nose are visible.
- It looks like the work of a top pet portrait photographer on a medium-format camera. Not a painting, illustration or 3D render. No smoothing, no plastic retouched look.

BACKGROUND
Fully transparent everywhere around the head. No backdrop, no floor, no shadow, no glow, no halo. A clean natural fur edge against transparency.`;
}

// The best face crops of a dog: sharp, large enough, best first.
export function pickCrops(dog) {
  const boxes = JSON.parse(fs.readFileSync(path.join(ROOT, 'out', `headbox-${dog}.json`), 'utf8'));
  const ranked = Object.entries(boxes).filter(([, b]) => b.head_visible).sort((a, b) => b[1].face_quality - a[1].face_quality);
  const good = ranked.filter(([, b]) => b.face_quality >= 6 && Math.min(b.x1 - b.x0, b.y1 - b.y0) >= 250);
  return (good.length ? good : ranked.slice(0, 1)).map(([f]) => fs.readFileSync(path.join(ROOT, 'in', '_crops', dog, f)));
}

if (process.argv[1].endsWith('round4.mjs') && process.argv[2]) {
  const [round, ...jobs] = process.argv.slice(2);
  const outRound = path.join(ROOT, 'out', round); fs.mkdirSync(outRound, { recursive: true });
  const rows = await Promise.all(jobs.map(async (job) => {
    const [dogId, style, tag] = job.split(':'), label = `${dogId}-${style}${tag ? '-' + tag : ''}`, dir = path.join(outRound, label);
    fs.mkdirSync(dir, { recursive: true });
    try {
      const dog = JSON.parse(fs.readFileSync(path.join(ROOT, 'out', `dog-${dogId}.json`), 'utf8'));
      const crops = pickCrops(dogId);
      const prompt = style === 'peek' ? peekPrompt(dog) : buildPrompt(dog, 'words', crops.length);
      const t0 = Date.now();
      const res = await openai.images.edit({ model: IMAGE_MODEL, prompt, size: `${W}x${H}`, quality: process.env.QUALITY || 'high', background: 'transparent', output_format: 'png', n: 1,
        image: await Promise.all(crops.map((b, i) => toFile(b, `dog${i + 1}.jpg`, { type: 'image/jpeg' }))) });
      const u = res.usage || {}, d = u.input_tokens_details || {};
      const usd = ((d.text_tokens || 0) * 5 + (d.image_tokens || 0) * 8 + (u.output_tokens || 0) * 30) / 1e6;
      logSpend({ step: 'generate', label: `${round}/${label}`, model: IMAGE_MODEL, usd, usage: u });
      const png = Buffer.from(res.data[0].b64_json, 'base64');
      fs.writeFileSync(path.join(dir, 'head.png'), png); fs.writeFileSync(path.join(dir, 'prompt.txt'), prompt);
      const lm = await locate(png, `${round}/${label}`);
      fs.writeFileSync(path.join(dir, 'landmarks-gpt-5.5.json'), JSON.stringify(lm));
      const reg = await register2(png, lm, { mode: 'nose', noseLine: 0.86 });
      fs.writeFileSync(path.join(dir, 'final.png'), reg.png);
      console.log(`[${label}] ${Math.round((Date.now() - t0) / 1000)}s $${usd.toFixed(3)} crops ${crops.length} | size ${Math.round(reg.headWidth * 100)}%w eyes ${Math.round(reg.eyeAt * 100)}% tilt ${reg.tilt.toFixed(1)} ${reg.reachesBottom ? '' : 'FLOATS'}`);
      return { label, png: reg.png };
    } catch (e) { console.log(`[${label}] FAILED ${e.status || ''} ${e.message}`); return null; }
  }));
  const ok = rows.filter(Boolean), tw = 440, th = Math.round(tw * H / W), pad = 10, labelW = 130, names = Object.keys(COLOURS), layers = [];
  for (const [r, row] of ok.entries()) {
    const y = pad + r * (th + pad);
    layers.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${labelW}" height="${th}"><text x="8" y="26" font-family="Helvetica" font-size="17" font-weight="700" fill="#fff">${row.label}</text></svg>`), left: 0, top: y });
    const small = await sharp(row.png).resize(tw, th).toBuffer();
    for (const [c, name] of names.entries()) layers.push({ input: await sharp({ create: { width: tw, height: th, channels: 3, background: COLOURS[name] } }).composite([{ input: small }]).jpeg({ quality: 88 }).toBuffer(), left: labelW + pad + c * (tw + pad), top: y });
  }
  await sharp({ create: { width: labelW + names.length * (tw + pad) + pad, height: ok.length * (th + pad) + pad, channels: 3, background: '#6b6b6b' } }).composite(layers).jpeg({ quality: 88 }).toFile(path.join(outRound, 'sheet.jpg'));
  console.log('sheet:', path.join(outRound, 'sheet.jpg'), '| total spent so far $' + totalSpend().toFixed(2));
}
