// Loads server/.env into process.env. Required by index.js, migrate.js and seed.js.
// If server/.env is missing, it copies the root .env when that has the keys we need.
const fs = require('fs');
const path = require('path');

// GEMINI_API_KEY is required even with PORTRAIT_ENGINE=stub, so a stubbed setup can't hide a
// missing key until the first real portrait.
const REQUIRED = [
  'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY', 'DATABASE_URL',
  'GEMINI_API_KEY', 'OPENAI_API_KEY', 'RESEND_API_KEY', 'ORDER_NOTIFY_EMAIL', 'ADMIN_EMAIL', 'TURNSTILE_SECRET_KEY',
];

const serverEnv = path.join(__dirname, '.env');
const rootEnv = path.join(__dirname, '..', '.env');

function hasKeys(file) {
  const text = fs.readFileSync(file, 'utf8');
  return REQUIRED.every((k) => new RegExp(`^${k}=.+`, 'm').test(text));
}

if (!fs.existsSync(serverEnv)) {
  if (fs.existsSync(rootEnv) && hasKeys(rootEnv)) {
    fs.copyFileSync(rootEnv, serverEnv);
    console.log('Copied the root .env to server/.env');
  } else {
    console.error('ERROR: server/.env is missing. Copy .env.example to server/.env and fill in your Supabase credentials.');
    process.exit(1);
  }
}

process.loadEnvFile(serverEnv);

const missing = REQUIRED.filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`ERROR: server/.env is missing these keys: ${missing.join(', ')}`);
  process.exit(1);
}

process.env.SUPABASE_URL = process.env.SUPABASE_URL.replace(/\/+$/, '');
process.env.CLIENT_URL = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '');
