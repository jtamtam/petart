// QA helper (v2): row counts, today's spend and recent rate-limit events. Prints no secrets and
// no personal data. Usage, from server/:  node tests/db-snapshot.js ["<read-only sql>"]
require('../env');
const { Client } = require('pg');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  const q = async (s) => (await c.query(s)).rows;
  if (process.argv[2]) {
    console.log(JSON.stringify(await q(process.argv[2]), null, 1));
  } else {
    const [counts] = await q(`select
      (select count(*) from photos) photos,
      (select count(*) from portraits where photo_id is not null) v2_portraits,
      (select count(*) from portraits where photo_id is null) v1_portraits,
      (select count(*) from portraits where status = 'generating') generating,
      (select count(*) from orders) orders,
      (select count(*) from storage.objects where bucket_id = 'petart' and name like 'photos/%') photo_files,
      (select count(*) from storage.objects where bucket_id = 'petart' and name like 'heads/%') head_files,
      (select count(*) from storage.objects where bucket_id = 'petart' and name like 'orders/%') order_files`);
    console.log(counts);
    console.log('spend today (UTC):', await q("select provider, kind, count(*)::int calls, round(sum(usd)::numeric, 4) usd from spend_events where day = (now() at time zone 'utc')::date group by 1, 2 order by 1, 2"));
    console.log('rate-limit events, last 24 h:', await q("select kind, split_part(subject, ':', 1) subject_type, count(*)::int n from rate_limit_events where created_at > now() - interval '24 hours' group by 1, 2 order by 1, 2"));
  }
  await c.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
