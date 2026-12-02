// The spend rule: counted = Google + the higher of OpenAI measured and OpenAI reported.
// The database is a fake holding today's rows.
const test = require('node:test');
const assert = require('node:assert/strict');
const { stubLib, lib, fakeSupabase } = require('./helpers');

let spendRows = [];
let reported = null;
const db = fakeSupabase((call) => {
  if (call.table === 'spend_events') return { data: spendRows, error: null };
  if (call.table === 'openai_reported_spend') return { data: reported, error: null };
  return { data: null, error: null };
});
stubLib('supabase', { supabase: db.supabase });
stubLib('costsApi', { status: () => (reported ? 'ok' : 'not_configured') });
const spendCap = lib('spendCap');

test('countedFrom: Google plus the higher OpenAI figure', () => {
  assert.equal(spendCap.countedFrom({ google: 1.71, openaiMeasured: 0.13, openaiReported: 0.12 }), 1.71 + 0.13);
  assert.equal(spendCap.countedFrom({ google: 1.71, openaiMeasured: 0.10, openaiReported: 0.30 }), 1.71 + 0.30);
  assert.equal(spendCap.countedFrom({ google: 0.5, openaiMeasured: 0.2, openaiReported: null }), 0.5 + 0.2);
});

test('snapshot has the contract shape and splits the providers', async () => {
  spendRows = [
    { usd: '0.19', provider: 'google' }, { usd: '0.37', provider: 'google' },
    { usd: '0.0012', provider: 'openai' }, { usd: '0.0013', provider: 'openai' },
  ];
  reported = { usd: '0.01', fetched_at: '2026-12-02T15:40:00Z' };
  const s = await spendCap.snapshot();
  assert.deepEqual(Object.keys(s), ['day', 'cap_usd', 'google_usd', 'openai_measured_usd', 'openai_reported_usd', 'openai_reported_at', 'counted_usd', 'held_usd', 'cross_check']);
  assert.equal(s.google_usd, 0.56);
  assert.equal(s.openai_measured_usd, 0.0025);
  assert.equal(s.openai_reported_usd, 0.01);
  assert.equal(s.openai_reported_at, '2026-12-02T15:40:00.000Z');
  assert.equal(s.counted_usd, 0.57); // 0.56 + max(0.0025, 0.01)
  assert.equal(s.cross_check, 'ok');
});

test('a portrait holds $0.40, and the gate refuses once counted + holds would pass the cap', async () => {
  spendRows = [{ usd: '4.30', provider: 'google' }]; // 4.30 + 0.40 fits under $5, a second 0.40 doesn't
  reported = null;
  const first = await spendCap.gate('portrait');
  assert.equal((await spendCap.snapshot()).held_usd, 0.4);
  await assert.rejects(spendCap.gate('portrait'), (err) => err.code === 'capacity_reached' && err.status === 503);
  first.release();
  assert.equal((await spendCap.snapshot()).held_usd, 0);
});

test('a photo check holds $0.01 until 5 OpenAI checks exist, then their average', async () => {
  spendRows = [{ usd: '0', provider: 'openai' }];
  const hold = await spendCap.gate('photo_check');
  assert.equal((await spendCap.snapshot()).held_usd, 0.01);
  hold.release();
  const query = db.calls.find((c) => c.table === 'spend_events' && c.filters.some((f) => f[1] === 'kind'));
  assert.deepEqual(query.filters.filter((f) => f[0] === 'eq'), [['eq', 'kind', 'photo_check'], ['eq', 'provider', 'openai']]);
});

test('stubbed operations take no hold', async () => {
  spendRows = [];
  const hold = await spendCap.gate('portrait', { stubbed: true });
  assert.equal((await spendCap.snapshot()).held_usd, 0);
  hold.release();
});
