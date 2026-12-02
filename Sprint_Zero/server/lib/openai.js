// One OpenAI client for the photo check, created on first use, so
// it always picks up the metered fetch installed by lib/openaiMeter.js.
let instance = null;

function openai() {
  if (!instance) {
    const OpenAI = require('openai');
    instance = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 60_000, maxRetries: 1 });
  }
  return instance;
}

const isStubbed = () => String(process.env.AI_STUB || '').toLowerCase() === 'true';

module.exports = { openai, isStubbed };
