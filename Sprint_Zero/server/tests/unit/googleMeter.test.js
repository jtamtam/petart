// The Google meter: priced exactly as lib/generate.js prices its calls, only inside a job,
// and never consuming the caller's response body. Every response comes from a fake fetch.
const test = require('node:test');
const assert = require('node:assert/strict');
const { lib } = require('./helpers');
const { PRICES } = require('../../prompts/noir-v3');

const GOOGLE = 'https://generativelanguage.googleapis.com/v1beta';
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// The fake network, installed before the meter wraps fetch.
const answers = [];
globalThis.fetch = async () => answers.shift();
const meter = lib('googleMeter');
meter.install();

const close = (a, b) => Math.abs(a - b) < 1e-9;

test('callType recognises readings and pictures, and nothing else', () => {
  assert.equal(meter.callType(`${GOOGLE}/interactions`), 'reading');
  assert.equal(meter.callType(`${GOOGLE}/models/gemini-3-pro-image:generateContent`), 'picture');
  assert.equal(meter.callType(`${GOOGLE}/models/gemini-3-pro-image:generateContent?alt=json`), 'picture');
  assert.equal(meter.callType(`${GOOGLE}/models`), null);
  assert.equal(meter.callType('https://api.openai.com/v1/responses'), null);
  assert.equal(meter.callType('https://example.com/v1beta/interactions'), null);
});

test('a reading is priced from input, output and thought tokens', () => {
  const usd = meter.priceReading({ usage: { total_input_tokens: 1000, total_output_tokens: 200, total_thought_tokens: 300 } });
  assert.ok(close(usd, (1000 * PRICES.readInput + 500 * PRICES.readOutput) / 1e6));
  assert.equal(meter.priceReading({}), 0);
});

test('a picture is paid only when ok and a part holds inlineData or inline_data', () => {
  const withPicture = (key) => ({ candidates: [{ content: { parts: [{ text: 'x' }, { [key]: { data: 'AAAA' } }] } }] });
  assert.equal(meter.pricePicture(true, withPicture('inlineData')), PRICES.picture);
  assert.equal(meter.pricePicture(true, withPicture('inline_data')), PRICES.picture);
  assert.equal(meter.pricePicture(false, withPicture('inlineData')), 0);
  assert.equal(meter.pricePicture(true, { candidates: [{ content: { parts: [{ text: 'refused' }] } }] }), 0);
  assert.equal(meter.pricePicture(true, {}), 0);
});

test('inside a job: every call is added up, failed readings too, and the body stays readable', async () => {
  const tally = meter.newTally();
  await meter.run(tally, async () => {
    answers.push(json({ usage: { total_input_tokens: 1000, total_output_tokens: 200, total_thought_tokens: 300 } }));
    const first = await fetch(`${GOOGLE}/interactions`, { method: 'POST' });
    assert.equal((await first.json()).usage.total_input_tokens, 1000); // the caller still gets its body

    answers.push(json({ usage: { total_input_tokens: 2000 } }, 500)); // not ok, still charged
    await (await fetch(`${GOOGLE}/interactions`, { method: 'POST' })).json();

    answers.push(json({ candidates: [{ content: { parts: [{ inlineData: { data: 'AAAA' } }] } }] }));
    await (await fetch(`${GOOGLE}/models/gemini-3-pro-image:generateContent`, { method: 'POST' })).json();

    answers.push(json({ error: { message: 'quota' } }, 429)); // no picture, no charge
    await (await fetch(`${GOOGLE}/models/gemini-3-pro-image:generateContent`, { method: 'POST' })).json();
  });
  const expected = (1000 * PRICES.readInput + 500 * PRICES.readOutput) / 1e6 + (2000 * PRICES.readInput) / 1e6 + PRICES.picture;
  assert.ok(close(await meter.total(tally), Math.round(expected * 1e6) / 1e6));
  assert.equal(tally.readings, 2);
  assert.equal(tally.pictures, 1);
});

test('outside a job, Google calls are not metered', async () => {
  const tally = meter.newTally();
  answers.push(json({ usage: { total_input_tokens: 5000 } }));
  const res = await fetch(`${GOOGLE}/interactions`, { method: 'POST' });
  assert.equal((await res.json()).usage.total_input_tokens, 5000);
  assert.equal(await meter.total(tally), 0);
});

test('two jobs at once keep separate totals', async () => {
  const a = meter.newTally();
  const b = meter.newTally();
  const picture = () => json({ candidates: [{ content: { parts: [{ inline_data: { data: 'AAAA' } }] } }] });
  await Promise.all([
    meter.run(a, async () => { answers.push(picture()); await fetch(`${GOOGLE}/models/x:generateContent`); }),
    meter.run(b, async () => { answers.push(json({ usage: { total_output_tokens: 1000 } })); await fetch(`${GOOGLE}/interactions`); }),
  ]);
  assert.equal(await meter.total(a), PRICES.picture);
  assert.ok(close(await meter.total(b), (1000 * PRICES.readOutput) / 1e6));
});
