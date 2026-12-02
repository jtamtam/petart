// The portrait job's cost row and hold, with a fake engine, fake storage and a fake database.
// The failure path makes its Google calls through a fake fetch, so the Google meter is exercised
// exactly as in production. Nothing leaves this process.
const test = require('node:test');
const assert = require('node:assert/strict');
const { stubLib, lib, fakeSupabase } = require('./helpers');
const { PRICES } = require('../../prompts/noir-v3');

const GOOGLE = 'https://generativelanguage.googleapis.com/v1beta';
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// --- fakes ---------------------------------------------------------------------------------------
const events = []; // the order things happen in: 'spend', 'hold released', ...
const photoRow = { storage_path: 'photos/p1.jpg', taken_at: '2025-06-01T08:20:30.000Z', focal35: 26 };
const db = fakeSupabase((call) => {
  if (call.table === 'photos') return { data: photoRow, error: null };
  if (call.table === 'spend_events') events.push('spend');
  return { data: null, error: null };
});
stubLib('supabase', { supabase: db.supabase });

const storage = stubLib('storage', {
  failPut: false,
  async get() { return Buffer.from('jpeg bytes'); },
  async put() { if (storage.failPut) throw new Error('storage is down'); },
  async remove() {},
  async signedUrl(p) { return `https://signed/${p}`; },
});
const released = [];
stubLib('rateLimit', { async release(ids) { released.push(...ids); } });

let makePortrait = async () => { throw new Error('not set'); };
let lastPhoto = null;
stubLib('portraitEngine', {
  makePortrait: (photo, opts) => { lastPhoto = photo; return makePortrait(photo, opts); },
  isStub: () => false,
  engineName: () => 'real',
});

const answers = [];
globalThis.fetch = async () => answers.shift();
lib('googleMeter').install();
const portraitJob = lib('portraitJob');

// --- helpers -------------------------------------------------------------------------------------
let n = 0;
function run({ engine = 'real' } = {}) {
  db.calls.length = 0;
  events.length = 0;
  released.length = 0;
  storage.failPut = false;
  const portrait = { id: `00000000-0000-4000-8000-00000000000${++n}`, engine };
  const hold = { release() { events.push('hold released'); } };
  return { portrait, start: () => portraitJob.start({ portrait, photoId: 'photo-1', eventIds: [11, 12], hold }) };
}
const spendRows = () => db.calls.filter((c) => c.table === 'spend_events' && c.op === 'insert').map((c) => c.value);
const portraitUpdates = () => db.calls.filter((c) => c.table === 'portraits' && c.op === 'update').map((c) => c.value);

const finished = (usd) => ({
  png: Buffer.from('png'), width: 1536, height: 1024, promptVersion: 'noir-v3', engine: 'real',
  metadata: { promptVersion: 'noir-v3', photos: [{ index: 0, role: 'lead', why: 'close-up' }], cost: { usd, pictures: 1, readings: 6, provider: 'google' } },
  cost: usd, photoTip: 'x',
});

// --- tests ---------------------------------------------------------------------------------------
test('a finished portrait writes one google row with meta.cost.usd, then releases the hold', async () => {
  const { portrait, start } = run();
  makePortrait = async () => finished(0.19);
  await start();

  assert.ok(Buffer.isBuffer(lastPhoto.buffer));
  assert.ok(lastPhoto.takenAt instanceof Date);
  assert.equal(lastPhoto.focal35, 26);

  const rows = spendRows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].provider, 'google');
  assert.equal(rows[0].kind, 'portrait');
  assert.equal(rows[0].portrait_id, portrait.id);
  assert.equal(rows[0].usd, 0.19);
  assert.deepEqual(rows[0].usage, { usd: 0.19, pictures: 1, readings: 6, provider: 'google' });
  assert.deepEqual(events, ['spend', 'hold released']);
  assert.equal(portraitUpdates()[0].status, 'ready');
  assert.deepEqual(released, []);
});

test('the generator throws after paying: the Google meter sum is written as the row', async () => {
  const { start } = run();
  makePortrait = async () => {
    answers.push(json({ usage: { total_input_tokens: 4000, total_output_tokens: 300, total_thought_tokens: 700 } }));
    await (await fetch(`${GOOGLE}/interactions`, { method: 'POST' })).json();
    answers.push(json({ candidates: [{ content: { parts: [{ inlineData: { data: 'AAAA' } }] } }] }));
    await (await fetch(`${GOOGLE}/models/gemini-3-pro-image:generateContent`, { method: 'POST' })).json();
    answers.push(json({ error: { message: 'busy' } }, 503));
    await (await fetch(`${GOOGLE}/interactions`, { method: 'POST' })).json();
    const err = new Error('The reading model gave no usable answer.');
    err.code = 'no_answer';
    err.failure = 'generation_failed';
    throw err;
  };
  await start();

  const expected = Math.round(((4000 * PRICES.readInput + 1000 * PRICES.readOutput) / 1e6 + PRICES.picture) * 1e6) / 1e6;
  const rows = spendRows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].provider, 'google');
  assert.equal(rows[0].kind, 'portrait');
  assert.ok(Math.abs(rows[0].usd - expected) < 1e-9, `${rows[0].usd} vs ${expected}`);
  assert.equal(rows[0].usage.source, 'meter');
  assert.equal(rows[0].usage.pictures, 1);
  const failed = portraitUpdates().find((u) => u.status === 'failed');
  assert.equal(failed.failure, 'generation_failed');
  assert.deepEqual(released, [11, 12]);
  assert.deepEqual(events, ['spend', 'hold released']);
});

test('the generator finished but storing failed: meta.cost.usd is still written', async () => {
  const { start } = run();
  makePortrait = async () => finished(0.37);
  storage.failPut = true;
  await start();
  const rows = spendRows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].usd, 0.37);
  assert.equal(portraitUpdates().find((u) => u.status === 'failed').failure, 'generation_failed');
  assert.deepEqual(released, [11, 12]);
  assert.deepEqual(events, ['spend', 'hold released']);
});

test('a failure before any Google call writes no row and still releases the hold', async () => {
  const { start } = run();
  makePortrait = async () => { throw new Error('no photo'); };
  await start();
  assert.equal(spendRows().length, 0);
  assert.deepEqual(events, ['hold released']);
});

test('the stub engine writes no spend row', async () => {
  const { start } = run({ engine: 'stub' });
  makePortrait = async () => ({ ...finished(0), engine: 'stub', promptVersion: 'stub', metadata: { promptVersion: 'stub' }, cost: null, photoTip: null });
  await start();
  assert.equal(spendRows().length, 0);
  assert.equal(portraitUpdates()[0].status, 'ready');
});

test('success: a meter total more than a cent away from meta.cost.usd is logged as a warning', async () => {
  const { start } = run();
  makePortrait = async () => finished(0.19); // no Google calls, so the meter says $0
  const warnings = [];
  const original = console.warn;
  console.warn = (...args) => warnings.push(args.join(' '));
  try { await start(); } finally { console.warn = original; }
  assert.equal(spendRows()[0].usd, 0.19);
  assert.ok(warnings.some((w) => w.includes('differ by more than a cent')));
});
