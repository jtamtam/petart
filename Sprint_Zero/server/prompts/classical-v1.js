// PetArt portrait prompt, version "classical-v1".
// This is the product: one fixed template, used for every portrait.
// Only the background colour changes. To change the look, copy this file to
// classical-v2.js, edit it, and point lib/generate.js at the new version, so
// every stored portrait keeps a record of the prompt that made it.

const PROMPT_VERSION = 'classical-v1';

// Each colour is described the way an old-master painter would mix it,
// so the model produces a rich, deep tone instead of a flat digital fill.
const BACKGROUNDS = {
  black: 'a deep, warm near-black (lamp black softened with burnt umber), glowing very slightly brighter just behind the dog',
  white: 'a soft warm ivory white (lead white with a breath of raw umber), never pure digital white, with gentle pearl-grey shading toward the corners',
  red: 'a rich deep crimson (madder lake over a warm red ground), like an old-master drapery red, deepening toward the edges',
  green: 'a deep muted emerald green (viridian glazed with umber), like a Baroque portrait backdrop, deepening toward the edges',
  blue: 'a deep regal blue (ultramarine glazed over a dark ground), like a royal portrait backdrop, deepening toward the edges',
};

function buildPrompt(background) {
  const bg = BACKGROUNDS[background];
  return `Transform the reference photo into a museum-quality classical oil painting portrait of THIS EXACT DOG, in the manner of a 17th-century Baroque or late Renaissance court portrait painter (think Rembrandt, Van Dyck, Velázquez).

LIKENESS IS THE TOP PRIORITY. This must be unmistakably the same individual dog as in the photo, not a generic dog of the breed:
- the same breed or mix, the same build and proportions, and the same head shape and muzzle length;
- exactly the same coat colours, coat length and texture, and every distinctive marking, patch, spot, blaze, mask, brindle or ticking in the same place and shape;
- the same eye colour and eye shape, the same nose colour, and the same ear shape and ear carriage (upright, folded or floppy, exactly as in the photo);
- keep any visible collar only if it is plain; do not add accessories.

ANATOMY: exactly one dog, with correct, natural canine anatomy — four legs where legs are visible, two ears, two eyes, one nose, a natural mouth, and paws with a normal number of toes. No merged, duplicated or missing body parts.

POSE AND COMPOSITION: a dignified, noble pose — either seated upright facing slightly to one side, or a head-and-chest bust portrait — calm and composed, looking toward or just past the viewer. Vertical portrait composition with the dog centred, the head in the upper third, and comfortable space around the ears; frame from mid-body or chest up so the face is large and detailed.

PAINTING STYLE: authentic oil on canvas. Warm, directional painterly light from the upper left (chiaroscuro), with soft glowing highlights on the fur, the eyes catching a small bright reflection, and gentle shadows falling away into the background. Visible, confident brushwork and impasto texture in the fur, softer blended strokes in the shadows, subtle canvas grain, and a rich, slightly aged varnish glow. Rich but natural colour harmony. Painted, not photographic, not digital, not cartoon or illustration.

BACKGROUND: a smooth, solid, plain backdrop in ${bg}, filling the entire background evenly, with a subtle darker vignette toward the corners and a soft tonal glow behind the dog. No pattern, no scenery, no curtains, no furniture, no cushion, no floor details.

STRICTLY EXCLUDE: any text, letters, signature, watermark, or name; any frame, border or mat; any other animals; any people or hands; any props, clothing, costumes, crowns, ruffs, jewellery or toys; any added objects. Only the one dog on the plain painted background.`;
}

module.exports = { PROMPT_VERSION, BACKGROUNDS, buildPrompt };
