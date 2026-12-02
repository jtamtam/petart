// The only file that calls the portrait session's generator (lib/generate.js, recipe noir-v3).
// PORTRAIT_ENGINE chooses:
//   real (default) - generateHead({ buffer, takenAt, focal35 }): one photo in, one finished
//                    black-and-white portrait out (1536 x 1024 PNG, opaque), made on Google
//   stub           - after 2 seconds, a placeholder head drawn in code on a transparent frame.
//                    No Google call, no cost.
//
// makePortrait(photo, { onStep }) returns
//   { png, width, height, promptVersion, engine, metadata, cost, photoTip }
// where cost is meta.cost.usd (null for the stub) and photoTip comes from meta.photos[0].why.
// Any error from the generator is marked err.failure = 'generation_failed'.
const sharp = require('sharp');
const { photoTipFor } = require('./photoTips');

const engineName = () => (String(process.env.PORTRAIT_ENGINE || 'real').toLowerCase() === 'stub' ? 'stub' : 'real');
const isStub = () => engineName() === 'stub';

// A simple head with two ears, sitting on the bottom edge of a 1536x1024 transparent frame.
const STUB_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1536" height="1024" viewBox="0 0 1536 1024">
  <g fill="#8C7A68">
    <path d="M520 470 C 470 360, 500 250, 560 230 C 610 300, 640 380, 640 450 Z"/>
    <path d="M1016 470 C 1066 360, 1036 250, 976 230 C 926 300, 896 380, 896 450 Z"/>
    <path d="M768 380 C 960 380, 1050 520, 1040 680 C 1032 820, 980 930, 940 1024 L 596 1024 C 556 930, 504 820, 496 680 C 486 520, 576 380, 768 380 Z"/>
  </g>
  <g fill="#B8A894"><ellipse cx="768" cy="860" rx="170" ry="130"/></g>
  <g fill="#1E1A17">
    <ellipse cx="672" cy="655" rx="30" ry="34"/>
    <ellipse cx="864" cy="655" rx="30" ry="34"/>
    <path d="M708 800 C 708 770, 828 770, 828 800 C 828 840, 790 860, 768 860 C 746 860, 708 840, 708 800 Z"/>
    <path d="M768 860 L 768 900 M 768 900 C 740 930, 712 930, 700 915 M 768 900 C 796 930, 824 930, 836 915" stroke="#1E1A17" stroke-width="10" fill="none" stroke-linecap="round"/>
  </g>
</svg>`;

async function stubPortrait() {
  await new Promise((resolve) => setTimeout(resolve, 2000));
  const png = await sharp(Buffer.from(STUB_SVG)).png().toBuffer();
  return {
    png, width: 1536, height: 1024, promptVersion: 'stub', engine: 'stub',
    metadata: { promptVersion: 'stub' }, cost: null, photoTip: null,
  };
}

async function realPortrait(photo, onStep) {
  const { generateHead } = require('./generate'); // loaded only in real mode
  try {
    const { png, width, height, meta } = await generateHead(
      { buffer: photo.buffer, takenAt: photo.takenAt || null, focal35: photo.focal35 || null },
      { onStep },
    );
    const usd = meta && meta.cost && Number(meta.cost.usd);
    return {
      png, width, height,
      promptVersion: meta.promptVersion,
      engine: 'real',
      metadata: meta,
      cost: Number.isFinite(usd) ? usd : null,
      photoTip: photoTipFor(meta),
    };
  } catch (err) {
    err.failure = 'generation_failed'; // every PortraitError, and anything else
    throw err;
  }
}

// photo: { buffer, takenAt, focal35 } (the stored JPEG and its lens data).
function makePortrait(photo, { onStep = () => {} } = {}) {
  return isStub() ? stubPortrait() : realPortrait(photo, onStep);
}

module.exports = { makePortrait, isStub, engineName };
