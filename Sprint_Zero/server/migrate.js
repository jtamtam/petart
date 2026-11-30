// Creates the PetArt tables (over DATABASE_URL) and the private "petart" storage bucket.
// Run directly with `node migrate.js`; seed.js also calls migrate() first.
require('./env');
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const { supabase } = require('./lib/supabase');

const BUCKET = 'petart';

async function migrate() {
  const sql = fs.readFileSync(path.join(__dirname, 'migrations', '001_init.sql'), 'utf8');
  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    await client.query(sql);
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
