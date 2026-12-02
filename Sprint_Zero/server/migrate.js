// Creates the PetArt tables (over DATABASE_URL) and the private "petart" storage bucket.
// Runs every .sql file in migrations/ in name order (001, 002, 003, ...), all of them every time,
// so each file must be safe to run many times.
// Run directly with `npm run migrate`; seed.js also calls migrate() first.
require('./env');
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const { supabase } = require('./lib/supabase');

const BUCKET = 'petart';

async function migrate() {
  const dir = path.join(__dirname, 'migrations');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    for (const file of files) {
      await client.query(fs.readFileSync(path.join(dir, file), 'utf8'));
      console.log(`Applied ${file}.`);
    }
    console.log('Database tables are ready.');
  } finally {
    await client.end();
  }

  const { data: bucket } = await supabase.storage.getBucket(BUCKET);
  if (bucket) {
    console.log(`Storage bucket "${BUCKET}" already exists.`);
  } else {
    const { error } = await supabase.storage.createBucket(BUCKET, { public: false });
    if (error) throw new Error(`Could not create storage bucket: ${error.message}`);
    console.log(`Created private storage bucket "${BUCKET}".`);
  }
}

module.exports = { migrate };

if (require.main === module) {
  migrate()
    .then(() => console.log('Migration complete.'))
    .catch((err) => {
      console.error('Migration failed:', err.message);
      process.exit(1);
    });
}
