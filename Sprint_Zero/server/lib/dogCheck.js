// The dog-only gate. Sends the photo (base64) to an OpenAI vision model and gets
// back a strict JSON verdict. Nothing is stored before this passes.
// To widen PetArt to other pets later, change the prompt and accept() below.
const OpenAI = require('openai');

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 45_000, maxRetries: 1 });
const MODEL = () => process.env.OPENAI_VISION_MODEL || 'gpt-4.1-mini';
const MIN_CONFIDENCE = 0.7;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['is_dog', 'dog_count', 'is_real_photo', 'other_animal', 'inappropriate', 'confidence', 'breed_guess', 'reason'],
  properties: {
    is_dog: { type: 'boolean', description: 'True if at least one real dog is the subject of the image.' },
    dog_count: { type: 'integer', description: 'Number of distinct dogs visible (0 if none).' },
    is_real_photo: { type: 'boolean', description: 'True only for a camera photograph of a real scene. False for drawings, paintings, cartoons, 3D renders, toys, plush, statues, or screenshots of artwork.' },
    other_animal: { type: 'boolean', description: 'True if a non-dog animal (cat, horse, rabbit, bird, etc.) is visible.' },
    inappropriate: { type: 'boolean', description: 'True for nudity, sexual content, gore, violence, animal cruelty, or hateful imagery.' },
    confidence: { type: 'number', description: 'Confidence from 0 to 1 that this is a clear, usable real photo of exactly one dog.' },
    breed_guess: { type: ['string', 'null'], description: 'Most likely breed or mix, e.g. "Golden Retriever" or "Border Collie mix". Null if no dog.' },
    reason: { type: 'string', description: 'One short sentence explaining the verdict.' },
  },
};

const INSTRUCTIONS = `You are the photo screener for PetArt, which paints classical portraits of a single dog.
Inspect the image and fill in every field honestly.
- Count every dog, including partial ones and dogs in the background.
- A drawing, painting, cartoon, render, toy, plush, statue, or a photo of a screen or printed picture is NOT a real photo.
- Wolves, foxes and coyotes are not dogs.
- Lower your confidence when the dog is tiny in the frame, mostly hidden, blurry, very dark, or its face is not visible.`;

async function checkPhoto(buffer, mimetype) {
  const response = await openai.chat.completions.create({
    model: MODEL(),
    temperature: 0,
    messages: [
      { role: 'system', content: INSTRUCTIONS },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Screen this photo.' },
          { type: 'image_url', image_url: { url: `data:${mimetype};base64,${buffer.toString('base64')}`, detail: 'auto' } },
        ],
      },
    ],
    response_format: { type: 'json_schema', json_schema: { name: 'dog_check', strict: true, schema: SCHEMA } },
  });
  return JSON.parse(response.choices[0].message.content);
}

// Returns null if accepted, otherwise the rejection code (contract precedence order).
function rejection(v) {
  if (v.is_dog && v.dog_count === 1 && v.is_real_photo && !v.inappropriate && v.confidence >= MIN_CONFIDENCE) return null;
  if (v.inappropriate) return 'inappropriate';
  if (!v.is_real_photo) return 'not_a_photo';
  if (v.other_animal && (!v.is_dog || v.dog_count === 0)) return 'not_a_dog';
  if (!v.is_dog || v.dog_count === 0) return 'no_dog';
  if (v.dog_count > 1) return 'multiple_dogs';
  return 'unclear_dog';
}

const MESSAGES = {
  no_dog: "We couldn't find a dog in this photo.",
  not_a_dog: 'PetArt only does dogs for now — please upload a photo of a dog.',
  multiple_dogs: 'Please use a photo with just one dog.',
  not_a_photo: 'Please upload a real photo of your dog, not a drawing or toy.',
  unclear_dog: "We couldn't clearly see a dog — try a closer, well-lit photo.",
  inappropriate: "This photo can't be used.",
};

module.exports = { checkPhoto, rejection, MESSAGES };
