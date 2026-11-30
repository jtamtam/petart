// Portrait generation with the OpenAI image-edit endpoint.
// The stored original photo is the reference image; the prompt is fixed (prompts/classical-v1.js).
const OpenAI = require('openai');
const { toFile } = require('openai');
const { PROMPT_VERSION, buildPrompt } = require('../prompts/classical-v1');

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 115_000, maxRetries: 0 });
const MODEL = () => process.env.OPENAI_IMAGE_MODEL || 'gpt-image-1.5';
const WIDTH = 1024;
const HEIGHT = 1536;

// input_fidelity "high" keeps the dog's markings and face; only some models accept it.
const supportsFidelity = (model) => /^gpt-image-1(\.5)?(-|$)/.test(model) && !model.includes('mini');

async function generatePortrait(photoBuffer, mimetype, background) {
  const model = MODEL();
  const ext = mimetype.split('/')[1] || 'png';
  const params = {
    model,
    image: await toFile(photoBuffer, `dog.${ext}`, { type: mimetype }),
    prompt: buildPrompt(background),
    size: `${WIDTH}x${HEIGHT}`,
    quality: 'high',
    output_format: 'png',
    n: 1,
  };
  if (supportsFidelity(model)) params.input_fidelity = 'high';

  const result = await openai.images.edit(params);
  const b64 = result.data && result.data[0] && result.data[0].b64_json;
  if (!b64) throw new Error('OpenAI returned no image');
  return { png: Buffer.from(b64, 'base64'), width: WIDTH, height: HEIGHT, promptVersion: PROMPT_VERSION };
}

module.exports = { generatePortrait };
