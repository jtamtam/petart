// Seeds PetArt: runs the migration, then makes sure two confirmed accounts exist.
//   - a demo customer (password is reset to the demo password every run)
//   - the ADMIN_EMAIL owner account (created only if missing; never reset)
// It calls neither Google nor OpenAI, so it costs nothing. Portraits and orders come from real use.
require('./env');
const crypto = require('crypto');
const { migrate } = require('./migrate');
const { supabase } = require('./lib/supabase');

const DEMO = { email: 'james.whitaker@petart-demo.com', password: 'Biscuit-Portrait-2026', name: 'James Whitaker' };

async function findUser(email) {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find((u) => (u.email || '').toLowerCase() === email.toLowerCase());
    if (hit || data.users.length < 200) return hit || null;
  }
  return null;
}

async function ensureDemoCustomer() {
  const existing = await findUser(DEMO.email);
  if (existing) {
    const { error } = await supabase.auth.admin.updateUserById(existing.id, { password: DEMO.password, email_confirm: true });
    if (error) throw error;
    console.log('Demo customer already existed; password reset to the demo password.');
    return;
  }
  const { error } = await supabase.auth.admin.createUser({
    email: DEMO.email, password: DEMO.password, email_confirm: true, user_metadata: { full_name: DEMO.name },
  });
  if (error) throw error;
  console.log('Created demo customer.');
}

async function ensureAdmin() {
  const email = process.env.ADMIN_EMAIL.trim();
  if (await findUser(email)) {
    console.log(`Admin account ${email} already exists (password left unchanged).`);
    return null;
  }
  const password = `PetArt-${crypto.randomBytes(6).toString('base64url')}`;
  const { error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  console.log(`Created admin account ${email}.`);
  return password;
}

async function main() {
  await migrate();
  await ensureDemoCustomer();
  const adminPassword = await ensureAdmin();

  console.log('\n--- PetArt demo credentials ---');
  console.log(`Customer: ${DEMO.email} / ${DEMO.password}`);
  if (adminPassword) console.log(`Admin:    ${process.env.ADMIN_EMAIL.trim()} / ${adminPassword}  (save this, it is shown once)`);
  else console.log(`Admin:    ${process.env.ADMIN_EMAIL.trim()} (existing account, use your own password)`);
}

main().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});
