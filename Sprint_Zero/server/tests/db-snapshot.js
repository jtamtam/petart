// QA helper: prints row counts and recent rate-limit events (no secrets).
// Usage: node tests/db-snapshot.js [sql]
require('../env');
const { Client } = require('pg');
(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  if (process.argv[2]) {
    const r = await c.query(process.argv[2]);
    console.log(JSON.stringify(r.rows, null, 1));
  } else {
    const q = async (s) => (await c.query(s)).rows;
    console.log('uploads', (await q('select count(*) from uploads'))[0].count,
      'portraits', (await q('select count(*) from portraits'))[0].count,
      'orders', (await q('select count(*) from orders'))[0].count,
      'storage uploads/', (await q("select count(*) from storage.objects where bucket_id='petart' and name like 'uploads/%'"))[0].count,
      'storage portraits/', (await q("select count(*) from storage.objects where bucket_id='petart' and name like 'portraits/%'"))[0].count);
    console.log(await q("select kind, subject like 'ip:%' as guest, count(*) from rate_limit_events where created_at > now() - interval '1 hour' group by 1,2"));
  }
  await c.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
