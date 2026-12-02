// Helpers for the offline unit tests (node --test runs each file in its own process).
// No test touches the database or the network: modules that would are swapped for fakes
// through require's cache before the module under test is loaded.
const path = require('path');

const LIB = path.join(__dirname, '..', '..', 'lib');

// Put `exports` in place of lib/<name>.js for every later require().
function stubLib(name, exports) {
  const file = require.resolve(path.join(LIB, name));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
  return exports;
}

const lib = (name) => require(path.join(LIB, name));

// A tiny stand-in for the Supabase client. Every query is recorded in `calls` as
// { table, op, value, filters }, and answered by `answer(call)` (default: no rows, no error).
function fakeSupabase(answer = () => ({ data: null, error: null })) {
  const calls = [];
  const from = (table) => {
    const call = { table, op: 'select', value: null, filters: [] };
    const result = () => { if (!calls.includes(call)) calls.push(call); return Promise.resolve(answer(call)); };
    const q = {
      select(columns) { if (call.op === 'select') call.value = columns; return q; },
      insert(value) { call.op = 'insert'; call.value = value; return q; },
      update(value) { call.op = 'update'; call.value = value; return q; },
      delete() { call.op = 'delete'; return q; },
      eq(col, v) { call.filters.push(['eq', col, v]); return q; },
      neq(col, v) { call.filters.push(['neq', col, v]); return q; },
      in(col, v) { call.filters.push(['in', col, v]); return q; },
      is(col, v) { call.filters.push(['is', col, v]); return q; },
      not(col, op, v) { call.filters.push(['not', col, op, v]); return q; },
      gte(col, v) { call.filters.push(['gte', col, v]); return q; },
      lt(col, v) { call.filters.push(['lt', col, v]); return q; },
      order() { return q; },
      limit() { return q; },
      range(a, b) { call.filters.push(['range', a, b]); return q; },
      maybeSingle: result,
      single: result,
      then(resolve, reject) { return result().then(resolve, reject); },
    };
    return q;
  };
  return { supabase: { from }, calls };
}

module.exports = { stubLib, lib, fakeSupabase };
