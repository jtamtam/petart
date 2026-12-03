// PetArt v2 API integration test (QA). One command, from server/:
//
//   node tests/integration.test.js
//
// What it does, at no AI cost:
//   - starts two extra API instances with the stubs forced on (AI_STUB=true, PORTRAIT_ENGINE=stub)
//     and dummy OPENAI_API_KEY and GEMINI_API_KEY values, so no OpenAI or Google call can be made:
//       A  port 3002  GUEST_IP_DAILY_LIMIT=1000, ADMIN_EMAIL = a QA admin account made by this test
//       B  port 3003  GUEST_IP_DAILY_LIMIT=4 (the network-limit test only)
//   - creates its QA accounts with the Supabase admin API (confirmed, so no email is sent)
//   - places ONE order. RESEND_API_KEY is replaced with a dummy key unless QA_REAL_EMAIL=1, so by
//     default no owner email is sent and the order comes back as "email_failed" (story 13).
//   - deletes everything it created at the end (accounts, rows, storage files, rate-limit and
//     spend rows), and prints a pass/fail table per area.
//
// Synthetic images are drawn in code. The only fixture read is one HEIC from
// qa-fixtures/dogs/C-bernese (to test HEIC conversion); it is converted locally by the API and
// stored as a clean JPEG in the project's own bucket, then deleted.
require('../env');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const sharp = require('sharp');
const { Client } = require('pg');
const { createClient } = require('@supabase/supabase-js');
const { supabase } = require('../lib/supabase');

const SERVER_DIR = path.join(__dirname, '..');
const HEIC_FIXTURE = path.join(SERVER_DIR, '..', 'qa-fixtures', 'dogs', 'C-bernese', 'IMG_4870.HEIC');
const PORT_A = Number(process.env.QA_PORT_A || 3002);
const PORT_B = Number(process.env.QA_PORT_B || 3003);
const A = `http://localhost:${PORT_A}`;
const B = `http://localhost:${PORT_B}`;
const REAL_EMAIL = process.env.QA_REAL_EMAIL === '1';
const STAMP = Date.now().toString(36);
const LOG_DIR = process.env.QA_LOG_DIR || os.tmpdir();

// ---------------------------------------------------------------------------------------------
// Results
const results = [];
let area = 'setup';
function check(name, ok, detail = '') {
  results.push({ area, name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${area}] ${name}${!ok && detail ? `  -- ${detail}` : ''}`);
  return Boolean(ok);
}
const show = (x) => JSON.stringify(x).slice(0, 400);

// ---------------------------------------------------------------------------------------------
// Things we create, so the clean-up can find them
const created = { guests: new Set(), users: [], orders: new Set(), spendIds: [], emails: new Set() };
const newGuest = () => { const g = crypto.randomUUID(); created.guests.add(g); return g; };

// ---------------------------------------------------------------------------------------------
// HTTP
async function call(base, method, p, { token, guest, json, form, headers: extra } = {}) {
  const headers = { ...(extra || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (guest) headers['X-Guest-Id'] = guest;
  let body;
  if (json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  if (form) body = form;
  let res;
  try {
    res = await fetch(base + p, { method, headers, body });
  } catch (err) {
    return { status: 0, data: null, error: err.cause ? err.cause.code || err.cause.message : err.message };
  }
  const buf = Buffer.from(await res.arrayBuffer());
  let data = null;
  if ((res.headers.get('content-type') || '').includes('json')) {
    try { data = JSON.parse(buf.toString('utf8')); } catch { /* not json */ }
  }
  return { status: res.status, data, headers: res.headers, buf };
}
const as = (who) => (who.token ? { token: who.token } : { guest: who.guest });

function upload(base, who, buf, filename, type = 'image/jpeg') {
  const form = new FormData();
  form.append('photo', new Blob([buf], { type }), filename);
  return call(base, 'POST', '/api/photos', { ...as(who), form });
}

const startPortrait = (base, who, photoId, token = 'XXXX.DUMMY.TOKEN.XXXX') =>
  call(base, 'POST', '/api/portraits', { ...as(who), json: { photo_id: photoId, turnstile_token: token } });

async function waitReady(base, who, id, ms = 40_000) {
  const until = Date.now() + ms;
  let last;
  while (Date.now() < until) {
    last = await call(base, 'GET', `/api/portraits/${id}`, as(who));
    if (last.data && last.data.portrait && last.data.portrait.status !== 'generating') return last;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return last;
}

// ---------------------------------------------------------------------------------------------
// Images drawn in code
const solidJpeg = (w, h, rgb = { r: 140, g: 122, b: 104 }, exif = false) => {
  let img = sharp({ create: { width: w, height: h, channels: 3, background: rgb } });
  if (exif) {
    img = img.withExif({
      IFD0: { Make: 'QA Camera', Model: 'GPS test', Copyright: 'GPS 51.5007 N 0.1246 W' },
      IFD2: { DateTimeOriginal: '2025:06:01 10:20:30', FocalLengthIn35mmFilm: '26' },
    });
  }
  return img.jpeg({ quality: 85 }).toBuffer();
};
const hasExifMarker = (jpeg) => jpeg.includes(Buffer.from('Exif\0\0', 'latin1'));

// ---------------------------------------------------------------------------------------------
// Instances
const children = [];
function startInstance(port, extraEnv) {
  const log = path.join(LOG_DIR, `petart-qa-${port}.log`);
  const out = fs.openSync(log, 'w');
  const child = spawn(process.execPath, ['index.js'], {
    cwd: SERVER_DIR,
    env: {
      ...process.env,
      PORT: String(port),
      AI_STUB: 'true',
      PORTRAIT_ENGINE: 'stub',
      OPENAI_API_KEY: 'sk-qa-dummy-no-paid-calls',
      GEMINI_API_KEY: 'qa-dummy-no-google-calls',
      OPENAI_ADMIN_KEY: '',
      RESEND_API_KEY: REAL_EMAIL ? process.env.RESEND_API_KEY : 're_qa_dummy_no_email',
      ...extraEnv,
    },
    stdio: ['ignore', out, out],
  });
  children.push(child);
  return { child, log };
}
async function waitHealthy(base) {
  for (let i = 0; i < 60; i++) {
    const r = await call(base, 'GET', '/api/health');
    if (r.status === 200) return true;
    await new Promise((res) => setTimeout(res, 500));
  }
  return false;
}
function stopInstances() {
  for (const c of children) { try { c.kill('SIGTERM'); } catch { /* already gone */ } }
}

// ---------------------------------------------------------------------------------------------
// Accounts (made with the admin API: confirmed, no email sent)
const publicClient = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
async function makeUser(email, password, metadata = {}) {
  const { data, error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: metadata });
  if (error) throw new Error(`createUser ${email}: ${error.message}`);
  created.users.push({ id: data.user.id, email });
  const signIn = await publicClient().auth.signInWithPassword({ email, password });
  if (signIn.error) throw new Error(`signIn ${email}: ${signIn.error.message}`);
  return { id: data.user.id, email, token: signIn.data.session.access_token };
}
const normalizeEmail = require('../lib/emailRules').normalizeEmail;

// ---------------------------------------------------------------------------------------------
let db;
const q = async (sql, params) => (await db.query(sql, params)).rows;

const REFUSAL = {
  invalid_file_type: ['Please upload a JPG, PNG, WEBP or HEIC photo.', "Most phone photos work. Screenshots and PDFs of photos don't."],
  file_too_large: ['Photo must be under 15 MB.', 'Try exporting the photo at a smaller size.'],
  unreadable_image: ["We couldn't open this photo.", 'Try exporting it as a JPEG and uploading that.'],
  image_too_small: ['This photo is too small.', 'Use a photo at least 512 pixels on its shortest side, ideally the original from your camera.'],
  dog_too_small: ['Your dog is too small in this photo.', "Use a closer photo, or crop it so your dog's head fills more of the frame."],
  not_a_dog: ['This looks like a different animal.', 'PetArt makes portraits of dogs only for now.'],
  contains_instructions: ["This photo contains written instructions, so we can't use it.", 'Use a plain photo of your dog without added text.'],
};
const isRefusal = (r, status, reason) => r.status === status && r.data && r.data.error === 'photo_refused'
  && r.data.reason === reason && r.data.message === REFUSAL[reason][0] && r.data.tip === REFUSAL[reason][1];

const UUIDV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const noOwnerIds = (data) => !/"(user_id|guest_id)"/.test(JSON.stringify(data));

// =============================================================================================
async function main() {
  db = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await db.connect();
  const testStart = (await q('select now() as t'))[0].t;

  // Rate limit headroom: 60 photo checks per hour per IP (shared with everything on this machine).
  const ipChecks = await q("select subject, count(*)::int n from rate_limit_events where kind='check' and subject like 'ip:%' and created_at > now() - interval '1 hour' group by 1");
  console.log(`Photo checks from local IPs in the last hour: ${show(ipChecks)} (limit 60)`);

  // ---- Accounts --------------------------------------------------------------------------------
  const pw = `Qa-${crypto.randomBytes(6).toString('hex')}`;
  const admin = await makeUser(`delivered+hannah.price.${STAMP}@resend.dev`, pw);
  const u1 = await makeUser(`delivered+marcus.reid.${STAMP}@resend.dev`, pw);
  const gMeta = newGuest(); // guest id saved in u2's sign-up metadata
  const u2 = await makeUser(`delivered+priya.nair.${STAMP}@resend.dev`, pw, { guest_id: gMeta });
  const disposableUser = await makeUser(`tom.fletcher.${STAMP}@mailinator.com`, pw);
  const gmailLocal = `petart.qa.${STAMP}`;
  const gmailUser = await makeUser(`${gmailLocal}@gmail.com`, pw);
  for (const u of [admin, u1, u2, disposableUser, gmailUser]) created.emails.add(normalizeEmail(u.email));

  // ---- Instances -----------------------------------------------------------------------------
  startInstance(PORT_A, { ADMIN_EMAIL: admin.email, GUEST_IP_DAILY_LIMIT: '1000' });
  startInstance(PORT_B, { ADMIN_EMAIL: admin.email, GUEST_IP_DAILY_LIMIT: '4' });
  check('instance A healthy (stubs forced, dummy OpenAI key)', await waitHealthy(A));
  check('instance B healthy (GUEST_IP_DAILY_LIMIT=4)', await waitHealthy(B));

  // ---- Health and /me --------------------------------------------------------------------------
  area = 'health+me';
  let r = await call(A, 'GET', '/api/health');
  check('GET /api/health -> 200 {ok:true}', r.status === 200 && r.data && r.data.ok === true, show(r.data));
  r = await call(A, 'GET', '/api/me');
  check('/me without token -> 401 unauthorized "Please log in."', r.status === 401 && r.data.error === 'unauthorized' && r.data.message === 'Please log in.', `${r.status} ${show(r.data)}`);
  r = await call(A, 'GET', '/api/me', { token: 'not.a.jwt' });
  check('/me with garbage token -> 401', r.status === 401 && r.data.error === 'unauthorized', `${r.status} ${show(r.data)}`);
  const tampered = u1.token.slice(0, -4) + (u1.token.endsWith('AAAA') ? 'BBBB' : 'AAAA');
  r = await call(A, 'GET', '/api/me', { token: tampered });
  check('/me with bad signature -> 401', r.status === 401 && r.data.error === 'unauthorized', `${r.status}`);
  r = await call(A, 'GET', '/api/me', { token: u1.token });
  check('/me verified user -> 200 {id,email,is_admin:false,tier:verified}', r.status === 200 && r.data.user.id === u1.id
    && r.data.user.email === u1.email && r.data.user.is_admin === false && r.data.user.tier === 'verified'
    && Object.keys(r.data.user).sort().join() === 'email,id,is_admin,tier', show(r.data));
  r = await call(A, 'GET', '/api/me', { token: admin.token });
  check('/me admin -> is_admin true', r.status === 200 && r.data.user.is_admin === true, show(r.data));
  r = await call(A, 'GET', '/api/me', { token: disposableUser.token });
  check('/me confirmed account on disposable domain -> tier guest (story 19)', r.status === 200 && r.data.user.tier === 'guest', show(r.data));
  r = await call(A, 'GET', '/api/usage');
  check('/usage with no token and no X-Guest-Id -> 400 guest_id_required', r.status === 400 && r.data.error === 'guest_id_required', `${r.status} ${show(r.data)}`);
  r = await call(A, 'GET', '/api/usage', { guest: '11111111-1111-1111-1111-111111111111' });
  check('/usage with non-v4 X-Guest-Id -> 400 guest_id_required', r.status === 400 && r.data.error === 'guest_id_required', `${r.status}`);
  r = await call(A, 'GET', '/api/usage', { token: disposableUser.token });
  check('/usage disposable-domain account -> guest limit 4', r.status === 200 && r.data.usage.tier === 'guest' && r.data.usage.daily_limit === 4, show(r.data));

  // ---- The vision check's decision order (pure function, no model call) ------------------------
  area = 'vision-decide';
  const { decide } = require('../lib/photoCheck');
  const base = { decision: 'accept', reason: 'none', dog_count: 1, is_artwork_or_object: false, contains_instructions: false, inappropriate: false, confidence: 0.95 };
  const cases = [
    [{ inappropriate: true, contains_instructions: true, is_artwork_or_object: true, dog_count: 3 }, 'inappropriate'],
    [{ contains_instructions: true, is_artwork_or_object: true, dog_count: 2 }, 'contains_instructions'],
    [{ is_artwork_or_object: true, dog_count: 2, reason: 'not_a_dog', decision: 'refuse' }, 'not_a_photo'],
    [{ dog_count: 2, reason: 'too_dark', decision: 'refuse' }, 'multiple_dogs'],
    [{ reason: 'dog_too_small', decision: 'refuse' }, 'dog_too_small'],
    [{ decision: 'refuse' }, 'unclear_photo'],
    [{ dog_count: 0 }, 'no_dog'],
    [{ confidence: 0.69 }, 'unclear_photo'],
    [{}, null],
  ];
  for (const [over, want] of cases) {
    const got = decide({ ...base, ...over });
    check(`decide(${show(over)}) -> ${want}`, got === want, `got ${got}`);
  }

  // ---- Sign-up validation (none of these sends an email) -----------------------------------------
  area = 'signup';
  r = await call(A, 'POST', '/api/auth/signup', { json: { email: 'not-an-email', password: 'long-enough-1' } });
  check('invalid email -> 400 validation_error fields.email', r.status === 400 && r.data.error === 'validation_error'
    && r.data.message === 'Please fix the highlighted fields.' && r.data.fields.email === 'Enter a valid email address', show(r.data));
  r = await call(A, 'POST', '/api/auth/signup', { json: { email: `delivered+short.${STAMP}@resend.dev`, password: 'short' } });
  check('short password -> 400 fields.password', r.status === 400 && r.data.fields && r.data.fields.password === 'Password must be at least 8 characters', show(r.data));
  const disposableMsg = "Please use a permanent email address — we don't accept temporary inboxes.";
  r = await call(A, 'POST', '/api/auth/signup', { json: { email: `oliver.grant.${STAMP}@mailinator.com`, password: 'long-enough-1' } });
  check('disposable domain -> 400 disposable_email (exact message, field email)', r.status === 400 && r.data.error === 'disposable_email' && r.data.message === disposableMsg && r.data.field === 'email', show(r.data));
  r = await call(A, 'POST', '/api/auth/signup', { json: { email: `oliver.grant.${STAMP}@x.mailinator.com`, password: 'long-enough-1' } });
  check('disposable subdomain x.mailinator.com -> 400 disposable_email', r.status === 400 && r.data.error === 'disposable_email', show(r.data));
  const aliasEmail = `PetArt.QA${STAMP}+pets@GMail.com`; // dots, case and +tag differ from petart.qa.<stamp>@gmail.com
  // Guard: never let a failing alias check send a real email to a gmail address.
  const norm = async (addr) => (await supabase.rpc('normalize_email', { addr })).data;
  const aliasSafe = (await norm(aliasEmail)) === (await norm(gmailUser.email)) && (await norm(`petartqa${STAMP}@googlemail.com`)) === (await norm(gmailUser.email));
  check('SQL normalize_email maps the aliases to the existing gmail address', aliasSafe);
  if (!aliasSafe) throw new Error('alias normalisation broken; skipping gmail sign-ups so no email is sent');
  r = await call(A, 'POST', '/api/auth/signup', { json: { email: aliasEmail, password: 'long-enough-1' } });
  check(`Gmail alias of an existing account (${aliasEmail}) -> 409 email_taken`, r.status === 409 && r.data.error === 'email_taken'
    && r.data.message === 'An account with this email already exists.' && r.data.field === 'email', `${r.status} ${show(r.data)}`);
  r = await call(A, 'POST', '/api/auth/signup', { json: { email: `petartqa${STAMP}@googlemail.com`, password: 'long-enough-1' } });
  check('googlemail.com alias of an existing gmail account -> 409', r.status === 409 && r.data.error === 'email_taken', `${r.status} ${show(r.data)}`);
  r = await call(A, 'POST', '/api/auth/signup', { json: { email: u1.email.toUpperCase(), password: 'long-enough-1' } });
  check('existing non-gmail account in upper case -> 409', r.status === 409 && r.data.error === 'email_taken', `${r.status} ${show(r.data)}`);

  // ---- Photos ----------------------------------------------------------------------------------
  area = 'photos';
  const gA = newGuest();
  const guestA = { guest: gA };
  r = await call(A, 'POST', '/api/photos', { guest: gA, form: new FormData() });
  check('no file -> 400 missing_file', r.status === 400 && r.data.error === 'missing_file' && r.data.message === 'Please choose a photo to upload.', `${r.status} ${show(r.data)}`);
  const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n'), Buffer.alloc(2000, 32)]);
  r = await upload(A, guestA, pdf, 'dog.pdf', 'application/pdf');
  check('PDF -> 422 invalid_file_type (exact message + tip)', isRefusal(r, 422, 'invalid_file_type'), `${r.status} ${show(r.data)}`);
  const gif = Buffer.concat([Buffer.from('GIF89a'), Buffer.from([0x01, 0x00, 0x01, 0x00, 0x80, 0, 0]), Buffer.alloc(800, 0)]);
  r = await upload(A, guestA, gif, 'dog.gif', 'image/gif');
  check('GIF -> 422 invalid_file_type', isRefusal(r, 422, 'invalid_file_type'), `${r.status} ${show(r.data)}`);
  const big = Buffer.alloc(16 * 1024 * 1024, 7); big[0] = 0xff; big[1] = 0xd8; big[2] = 0xff;
  r = await upload(A, guestA, big, 'huge.jpg');
  check('16 MB file -> 413 file_too_large', isRefusal(r, 413, 'file_too_large'), `${r.status} ${r.error || ''} ${show(r.data)}`);
  r = await upload(A, guestA, await solidJpeg(500, 400), 'small.jpg');
  check('500x400 -> 422 image_too_small', isRefusal(r, 422, 'image_too_small'), `${r.status} ${show(r.data)}`);
  const corrupt = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), crypto.randomBytes(4000)]);
  r = await upload(A, guestA, corrupt, 'broken.jpg');
  check('corrupt JPEG -> 422 unreadable_image', isRefusal(r, 422, 'unreadable_image'), `${r.status} ${show(r.data)}`);

  const photosBefore = (await q('select count(*)::int n from photos where guest_id = $1', [gA]))[0].n;
  for (const reason of ['dog_too_small', 'not_a_dog', 'contains_instructions']) {
    r = await upload(A, guestA, await solidJpeg(900, 900), `rex_refuse-${reason}.jpg`);
    check(`stub refusal ${reason} -> 422 with the contract's exact message + tip`, isRefusal(r, 422, reason), `${r.status} ${show(r.data)}`);
  }
  const photosAfter = (await q('select count(*)::int n from photos where guest_id = $1', [gA]))[0].n;
  check('refused photos are not stored', photosBefore === photosAfter, `${photosBefore} -> ${photosAfter}`);

  r = await upload(A, guestA, await solidJpeg(1200, 900, undefined, true), 'rex-1.jpg');
  const rex1 = r.data && r.data.photo;
  check('accepted JPEG -> 201 photo shape', r.status === 201 && rex1 && UUIDV4.test(rex1.id) && rex1.status === 'accepted'
    && rex1.width === 1200 && rex1.height === 900 && /^https:\/\/.+\/storage\/v1\/object\/sign\/petart\/photos\//.test(rex1.image_url)
    && !Number.isNaN(Date.parse(rex1.created_at)) && noOwnerIds(r.data), `${r.status} ${show(r.data)}`);
  if (rex1) {
    const stored = Buffer.from(await (await fetch(rex1.image_url)).arrayBuffer());
    const meta = await sharp(stored).metadata();
    check('stored JPEG from an EXIF-tagged upload has no EXIF', meta.format === 'jpeg' && !meta.exif && !hasExifMarker(stored), `exif=${Boolean(meta.exif)}`);
    const facts = (await q('select taken_at, focal35 from photos where id = $1', [rex1.id]))[0];
    check('capture date and lens kept in photos.taken_at / focal35 (26)', facts && facts.taken_at !== null && facts.focal35 === 26, show(facts));
    check('photo response has exactly the contract keys (no taken_at, no focal35)', Object.keys(rex1).join() === 'id,image_url,width,height,status,created_at', Object.keys(rex1).join());
  }
  r = await upload(A, guestA, await solidJpeg(1000, 1000, { r: 120, g: 100, b: 90 }), 'rex-2.jpg');
  const rex2 = r.data && r.data.photo;
  check('second photo -> 201', r.status === 201 && rex2, `${r.status}`);
  const noFacts = rex2 && (await q('select taken_at, focal35 from photos where id = $1', [rex2.id]))[0];
  check('photo without EXIF -> taken_at and focal35 null', noFacts && noFacts.taken_at === null && noFacts.focal35 === null, show(noFacts));

  if (fs.existsSync(HEIC_FIXTURE)) {
    const heic = fs.readFileSync(HEIC_FIXTURE);
    r = await upload(A, guestA, heic, 'rex-heic.HEIC', 'image/heic');
    const hp = r.data && r.data.photo;
    check('HEIC accepted -> 201', r.status === 201 && hp, `${r.status} ${show(r.data)}`);
    if (hp) {
      const stored = Buffer.from(await (await fetch(hp.image_url)).arrayBuffer());
      const meta = await sharp(stored).metadata();
      check('HEIC stored as JPEG, longest side <= 2048, no EXIF/GPS', meta.format === 'jpeg' && Math.max(meta.width, meta.height) <= 2048
        && !meta.exif && !hasExifMarker(stored) && meta.width === hp.width && meta.height === hp.height,
      `${meta.format} ${meta.width}x${meta.height} exif=${Boolean(meta.exif)}`);
    }
  } else {
    check('HEIC fixture present', false, HEIC_FIXTURE);
  }
  if (rex1) {
    r = await call(A, 'GET', `/api/photos/${rex1.id}`, guestA);
    check('GET /photos/:id (owner) -> 200', r.status === 200 && r.data.photo.id === rex1.id && noOwnerIds(r.data), `${r.status}`);
    r = await call(A, 'GET', `/api/photos/${rex1.id}`, { guest: newGuest() });
    check('GET /photos/:id (other guest) -> 404 not_found "Photo not found."', r.status === 404 && r.data.error === 'not_found' && r.data.message === 'Photo not found.', `${r.status} ${show(r.data)}`);
    r = await call(A, 'GET', '/api/photos/not-a-uuid', guestA);
    check('GET /photos/not-a-uuid -> 404', r.status === 404, `${r.status}`);
  }

  // ---- Portraits -------------------------------------------------------------------------------
  area = 'portraits';
  const choose400 = (x) => x.status === 400 && x.data.error === 'validation_error' && x.data.message === 'Choose a photo first.' && x.data.field === 'photo_id';
  r = await call(A, 'POST', '/api/portraits', { ...guestA, json: { turnstile_token: 'XXXX.DUMMY.TOKEN.XXXX' } });
  check('missing photo_id -> 400 "Choose a photo first." field photo_id', choose400(r), show(r.data));
  r = await startPortrait(A, guestA, 'not-a-uuid');
  check('photo_id not a UUID -> 400', choose400(r), show(r.data));
  r = await call(A, 'POST', '/api/portraits', { ...guestA, json: { photo_ids: [rex1.id], turnstile_token: 'XXXX.DUMMY.TOKEN.XXXX' } });
  check('old photo_ids array -> 400 "Choose a photo first."', choose400(r), show(r.data));
  r = await call(A, 'POST', '/api/portraits', { ...guestA, json: { photo_id: rex1.id, photo_ids: [rex1.id, rex2.id], turnstile_token: 'XXXX.DUMMY.TOKEN.XXXX' } });
  check('photo_id plus a photo_ids array -> 400', choose400(r), show(r.data));
  r = await call(A, 'POST', '/api/portraits', { ...guestA, json: { photo_id: rex1.id } });
  const tsFail = (x) => x.status === 400 && x.data.error === 'turnstile_failed' && x.data.message === 'Please complete the security check and try again.';
  check('missing turnstile_token -> 400 turnstile_failed', tsFail(r), show(r.data));
  r = await startPortrait(A, guestA, rex1.id, '   ');
  check('blank turnstile_token -> 400 turnstile_failed', tsFail(r), show(r.data));
  const photoMissing = (x) => x.status === 404 && x.data.error === 'photo_missing' && x.data.message === 'Your photo is no longer available. Please add it again.';
  r = await startPortrait(A, guestA, crypto.randomUUID());
  check('unknown photo id -> 404 photo_missing', photoMissing(r), `${r.status} ${show(r.data)}`);

  r = await startPortrait(A, guestA, rex1.id);
  const p1 = r.data && r.data.portrait;
  const created1 = p1 && Date.parse(p1.created_at);
  check('happy path -> 202 portrait generating + usage', r.status === 202 && p1 && p1.status === 'generating' && p1.image_url === null
    && p1.width === null && p1.height === null && p1.photo_id === rex1.id && p1.photo_available === true
    && p1.ordered === false && p1.failure === null && p1.photo_tip === null && Date.parse(p1.expires_at) - created1 === 7 * 86400 * 1000
    && Object.keys(p1).join() === 'id,status,image_url,width,height,photo_id,photo_available,ordered,failure,photo_tip,step,created_at,expires_at'
    && r.data.usage && r.data.usage.used === 1 && r.data.usage.remaining === 3 && r.data.usage.tier === 'guest' && noOwnerIds(r.data),
  `${r.status} ${show(r.data)}`);
  const p1Row = p1 && (await q('select photo_id, photo_ids from portraits where id = $1', [p1.id]))[0];
  check('portrait row: photo_id set, photo_ids not written', p1Row && p1Row.photo_id === rex1.id && p1Row.photo_ids === null, show(p1Row));
  r = await call(A, 'GET', `/api/portraits/${p1.id}/download`, guestA);
  check('download while generating -> 409 not_ready', r.status === 409 && r.data.error === 'not_ready' && r.data.message === "This portrait isn't ready yet.", `${r.status} ${show(r.data)}`);
  r = await call(A, 'POST', '/api/orders', { ...guestA, json: orderBody(p1.id) });
  check('order while generating -> 409 not_ready', r.status === 409 && r.data.error === 'not_ready', `${r.status} ${show(r.data)}`);
  r = await call(A, 'GET', '/api/portraits', guestA);
  check('GET /portraits lists the generating portrait, guest_history_days 7', r.status === 200 && r.data.guest_history_days === 7
    && r.data.portraits.some((p) => p.id === p1.id && p.status === 'generating'), show(r.data));

  r = await waitReady(A, guestA, p1.id);
  const ready = r.data && r.data.portrait;
  check('poll -> ready 1536x1024 with image_url, photo_tip null (stub)', ready && ready.status === 'ready' && ready.width === 1536 && ready.height === 1024
    && /\/sign\/petart\/heads\//.test(ready.image_url) && ready.failure === null && ready.photo_tip === null, show(r.data));
  let storedHead = null;
  if (ready && ready.image_url) {
    storedHead = Buffer.from(await (await fetch(ready.image_url)).arrayBuffer());
    const meta = await sharp(storedHead).metadata();
    check('stub portrait is a 1536x1024 PNG', meta.format === 'png' && meta.width === 1536 && meta.height === 1024, `${meta.format} ${meta.width}x${meta.height}`);
  }
  const stubSpend = (await q('select count(*)::int n from spend_events where portrait_id = $1', [p1.id]))[0].n;
  check('stub portrait writes no spend row', stubSpend === 0, `${stubSpend}`);

  area = 'download';
  const usageBefore = (await call(A, 'GET', '/api/usage', guestA)).data.usage;
  r = await call(A, 'GET', `/api/portraits/${p1.id}/download`, { ...guestA, headers: { Origin: 'http://localhost:5173' } });
  check('download -> 200 image/png, filename petart-portrait.png', r.status === 200 && r.headers.get('content-type') === 'image/png'
    && r.headers.get('content-disposition') === 'attachment; filename="petart-portrait.png"', `${r.status} ${r.headers && r.headers.get('content-disposition')}`);
  check('download is the stored PNG, byte for byte', storedHead && r.buf && r.buf.equals(storedHead), `${r.buf && r.buf.length} vs ${storedHead && storedHead.length}`);
  check('CORS exposes Content-Disposition to the client', r.headers && /content-disposition/i.test(r.headers.get('access-control-expose-headers') || ''), r.headers && r.headers.get('access-control-expose-headers'));
  const withBg = await call(A, 'GET', `/api/portraits/${p1.id}/download?background=red`, guestA);
  check('?background=red is ignored (same bytes)', withBg.status === 200 && storedHead && withBg.buf.equals(storedHead), `${withBg.status}`);
  const pre = await fetch(`${A}/api/portraits`, { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,x-guest-id,content-type' } });
  const allowed = (pre.headers.get('access-control-allow-headers') || '').toLowerCase();
  check('CORS preflight allows Authorization, X-Guest-Id, Content-Type from CLIENT_URL', pre.status < 300
    && pre.headers.get('access-control-allow-origin') === 'http://localhost:5173' && ['authorization', 'x-guest-id', 'content-type'].every((h) => allowed.includes(h)), `${pre.status} ${allowed}`);
  r = await call(A, 'GET', `/api/portraits/${p1.id}/download`, { guest: newGuest() });
  check('download by another guest -> 404', r.status === 404 && r.data.error === 'not_found', `${r.status}`);
  const usageAfter = (await call(A, 'GET', '/api/usage', guestA)).data.usage;
  check('downloads do not count against the limit', usageBefore.used === usageAfter.used, `${usageBefore.used} -> ${usageAfter.used}`);

  // ---- Orders ----------------------------------------------------------------------------------
  area = 'orders';
  r = await call(A, 'POST', '/api/orders', { ...guestA, json: {} });
  const f = (r.data && r.data.fields) || {};
  check('empty order -> 400 validation_error with every field', r.status === 400 && r.data.error === 'validation_error'
    && r.data.message === 'Please fix the highlighted fields.'
    && ['customer.full_name', 'customer.email', 'shipping.line1', 'shipping.city', 'shipping.postal_code', 'shipping.country', 'print_size'].every((k) => f[k]) && !f.background,
  show(r.data));
  check('city message is "City is required"', f['shipping.city'] === 'City is required', f['shipping.city']);
  r = await call(A, 'POST', '/api/orders', { ...guestA, json: orderBody(p1.id, { customer: { full_name: 'Amelia Hart', email: 'amelia@' } }) });
  check('bad customer email -> fields["customer.email"] "Enter a valid email address"', r.status === 400 && r.data.fields['customer.email'] === 'Enter a valid email address'
    && Object.keys(r.data.fields).length === 1, show(r.data));
  r = await call(A, 'POST', '/api/orders', { ...guestA, json: orderBody(p1.id, { print_size: '8x10', background: 'purple' }) });
  check('v1 size 8x10 -> print_size error only (background ignored)', r.status === 400 && r.data.fields.print_size && Object.keys(r.data.fields).length === 1, show(r.data));
  r = await call(A, 'POST', '/api/orders', { ...guestA, json: orderBody(crypto.randomUUID()) });
  check('unknown portrait -> 404 "Portrait not found."', r.status === 404 && r.data.error === 'not_found' && r.data.message === 'Portrait not found.', `${r.status} ${show(r.data)}`);
  const ordersBefore = (await q('select count(*)::int n from orders where guest_id = $1', [gA]))[0].n;
  check('no order row created by the failed attempts', ordersBefore === 0, `${ordersBefore}`);

  r = await call(A, 'POST', '/api/orders', { ...guestA, json: orderBody(p1.id, { background: 'green', print_size: '18x12' }) });
  const order = r.data && r.data.order;
  if (order) created.orders.add(order.order_number);
  check('happy path order -> 201 with the contract shape', r.status === 201 && order && /^PA-\d+$/.test(order.order_number)
    && order.status === (REAL_EMAIL ? 'emailed' : 'email_failed') && order.print_size === '18x12' && !('background' in order)
    && order.portrait_id === p1.id && /\/sign\/petart\/orders\/PA-\d+\.png/.test(order.file_url)
    && order.customer.full_name === 'Amelia Hart' && order.shipping.line2 === '' && !Number.isNaN(Date.parse(order.created_at))
    && Object.keys(order).join() === 'order_number,status,print_size,portrait_id,file_url,customer,shipping,created_at'
    && noOwnerIds(r.data), `${r.status} ${show(r.data)}`);
  if (order) {
    const file = Buffer.from(await (await fetch(order.file_url)).arrayBuffer());
    check('order file orders/<n>.png is the portrait PNG, unchanged', storedHead && file.equals(storedHead), `${file.length} bytes`);
    const row = (await q('select status, file_path, email_error, background from orders where order_number = $1', [order.order_number]))[0];
    check(`order row file_path orders/${order.order_number}.png, background null, status ${row.status}`, row.file_path === `orders/${order.order_number}.png` && row.background === null, show(row));
    r = await call(A, 'GET', '/api/orders', guestA);
    check('GET /orders (owner guest) lists it', r.status === 200 && r.data.orders.some((o) => o.order_number === order.order_number), `${r.status}`);
    r = await call(A, 'GET', `/api/orders/${order.order_number.toLowerCase()}`, guestA);
    check('GET /orders/:n (owner, lower case) -> 200', r.status === 200 && r.data.order.order_number === order.order_number, `${r.status}`);
    r = await call(A, 'GET', `/api/orders/${order.order_number}`, { guest: newGuest() });
    check('GET /orders/:n (other guest) -> 404 "Order not found."', r.status === 404 && r.data.message === 'Order not found.', `${r.status}`);
    r = await call(A, 'GET', `/api/portraits/${p1.id}`, guestA);
    check('ordered portrait -> ordered true, expires_at null', r.data.portrait.ordered === true && r.data.portrait.expires_at === null, show(r.data));
  }

  // ---- Admin -----------------------------------------------------------------------------------
  area = 'admin';
  r = await call(A, 'GET', '/api/admin/orders');
  check('/admin/orders without token -> 401', r.status === 401, `${r.status}`);
  r = await call(A, 'GET', '/api/admin/orders', { token: u1.token });
  check('/admin/orders non-admin -> 403 forbidden "Not authorised."', r.status === 403 && r.data.error === 'forbidden' && r.data.message === 'Not authorised.', `${r.status} ${show(r.data)}`);
  r = await call(A, 'GET', '/api/admin/orders', { token: admin.token });
  const adminOrders = (r.data && r.data.orders) || [];
  check('/admin/orders admin -> 200 newest first', r.status === 200 && adminOrders.length > 0
    && adminOrders.every((o, i) => i === 0 || Date.parse(adminOrders[i - 1].created_at) >= Date.parse(o.created_at)), `${r.status} n=${adminOrders.length}`);
  check('/admin/orders includes v1 orders (old sizes, painted file)', adminOrders.some((o) => ['8x10', '12x16', '18x24'].includes(o.print_size) && o.file_url),
    show(adminOrders.map((o) => `${o.order_number}:${o.print_size}`)));
  check('/admin/orders includes the new order with is_guest true', order && adminOrders.some((o) => o.order_number === order.order_number && o.is_guest === true), '');
  r = await call(A, 'GET', '/api/admin/spend', { token: admin.token });
  const s = r.data && r.data.spend;
  check('/admin/spend shape (Google and OpenAI split), cross_check not_configured, reported null', r.status === 200 && s && s.day === new Date().toISOString().slice(0, 10)
    && Object.keys(s).join() === 'day,cap_usd,google_usd,openai_measured_usd,openai_reported_usd,openai_reported_at,counted_usd,held_usd,cross_check'
    && s.cap_usd === 5 && typeof s.google_usd === 'number' && typeof s.openai_measured_usd === 'number'
    && s.openai_reported_usd === null && s.openai_reported_at === null
    && Math.abs(s.counted_usd - (s.google_usd + s.openai_measured_usd)) < 0.0002 && typeof s.held_usd === 'number' && s.cross_check === 'not_configured', show(r.data));
  r = await call(A, 'GET', '/api/admin/spend', { token: u1.token });
  check('/admin/spend non-admin -> 403', r.status === 403, `${r.status}`);
  if (order && !REAL_EMAIL) {
    r = await call(A, 'POST', `/api/admin/orders/${order.order_number}/resend-email`, { token: admin.token });
    check('resend-email with a bad Resend key -> 502 email_failed', r.status === 502 && r.data.error === 'email_failed'
      && r.data.message === 'The email could not be sent. Check the Resend key and try again.', `${r.status} ${show(r.data)}`);
  }
  r = await call(A, 'POST', '/api/admin/orders/PA-999999/resend-email', { token: admin.token });
  check('resend-email unknown order -> 404', r.status === 404, `${r.status}`);
  r = await call(A, 'POST', `/api/admin/orders/${order ? order.order_number : 'PA-1'}/resend-email`, { token: u1.token });
  check('resend-email non-admin -> 403', r.status === 403, `${r.status}`);

  // ---- Limits ----------------------------------------------------------------------------------
  area = 'limits';
  const gL = newGuest();
  r = await upload(A, { guest: gL }, await solidJpeg(900, 900), 'bella-1.jpg');
  const bella = r.data && r.data.photo;
  const firstL = [];
  for (let i = 0; i < 4; i++) {
    r = await startPortrait(A, { guest: gL }, bella.id);
    if (r.status === 202) firstL.push(r.data.portrait.id);
  }
  check('guest makes 4 portraits -> four 202s', firstL.length === 4, `${firstL.length}`);
  r = await call(A, 'GET', '/api/usage', { guest: gL });
  let u = r.data.usage;
  check('/usage after 4: used 4, remaining 0, limited_by daily_limit, retry ~24h', u.tier === 'guest' && u.daily_limit === 4 && u.used === 4
    && u.remaining === 0 && u.limited_by === 'daily_limit' && u.retry_after_seconds > 86000 && u.retry_after_seconds <= 86400, show(u));
  r = await startPortrait(A, { guest: gL }, bella.id);
  check('guest 5th -> 429 daily_limit_reached (tier guest, limit 4, exact message)', r.status === 429 && r.data.error === 'daily_limit_reached'
    && r.data.tier === 'guest' && r.data.limit === 4
    && r.data.message === "You've made 4 portraits today. Create a free account for 8 a day, or come back later."
    && r.data.retry_after_seconds > 86000 && r.data.retry_after_seconds <= 86400, `${r.status} ${show(r.data)}`);
  r = await startPortrait(B, { guest: gL }, bella.id);
  check('guest at both limits (instance B) -> daily_limit_reached wins', r.status === 429 && r.data.error === 'daily_limit_reached', `${r.status} ${show(r.data)}`);
  const gN = newGuest();
  r = await call(B, 'GET', '/api/usage', { guest: gN });
  u = r.data.usage;
  check('new guest id, same IP (B): /usage remaining 0, limited_by network_limit', u.used === 0 && u.remaining === 0
    && u.limited_by === 'network_limit' && u.retry_after_seconds > 0 && u.retry_after_seconds <= 86400, show(u));
  // gN needs a photo of its own (photos are scoped to the guest).
  r = await upload(B, { guest: gN }, await solidJpeg(900, 900), 'bella-2.jpg');
  const bella2 = r.data && r.data.photo;
  r = await startPortrait(B, { guest: gN }, bella2.id);
  check('new guest id, same IP -> 429 network_limit_reached (exact message)', r.status === 429 && r.data.error === 'network_limit_reached'
    && r.data.message === 'Lots of portraits have been made from this network today. Create a free account, or come back later.'
    && r.data.retry_after_seconds > 0, `${r.status} ${show(r.data)}`);
  // Wait for gL's four stub portraits, so nothing is still running at clean-up.
  for (const id of firstL) await waitReady(A, { guest: gL }, id);

  // Verified: one real (stub) portrait, then 7 more events written directly.
  r = await upload(A, u1, await solidJpeg(900, 900), 'otis-1.jpg');
  const otis = r.data && r.data.photo;
  r = await startPortrait(A, u1, otis.id);
  const pU1 = r.data && r.data.portrait;
  check('verified user portrait -> 202, usage 1 of 8 used', r.status === 202 && r.data.usage.tier === 'verified' && r.data.usage.daily_limit === 8
    && r.data.usage.used === 1 && r.data.usage.remaining === 7 && pU1.expires_at === null, `${r.status} ${show(r.data && r.data.usage)}`);
  await waitReady(A, u1, pU1.id);
  const u1Subject = `email:${normalizeEmail(u1.email)}`;
  await q("insert into rate_limit_events (kind, subject) select 'generate', $1 from generate_series(1,7)", [u1Subject]);
  r = await call(A, 'GET', '/api/usage', { token: u1.token });
  u = r.data.usage;
  check('verified /usage at 8: remaining 0, limited_by daily_limit', u.tier === 'verified' && u.used === 8 && u.remaining === 0 && u.limited_by === 'daily_limit' && u.retry_after_seconds > 86000, show(u));
  r = await startPortrait(A, u1, otis.id);
  check('verified 9th -> 429 daily_limit_reached "You\'ve made 8 portraits today. Come back later for more."', r.status === 429
    && r.data.error === 'daily_limit_reached' && r.data.tier === 'verified' && r.data.limit === 8
    && r.data.message === "You've made 8 portraits today. Come back later for more." && r.data.retry_after_seconds > 0, `${r.status} ${show(r.data)}`);

  // ---- Capacity (temporary spend row) ----------------------------------------------------------
  area = 'capacity';
  const gC = newGuest();
  r = await upload(A, { guest: gC }, await solidJpeg(900, 900), 'luna-1.jpg');
  const luna = r.data && r.data.photo;
  const today = new Date().toISOString().slice(0, 10);
  const measuredBefore = Number((await q('select coalesce(sum(usd),0) s from spend_events where day = $1', [today]))[0].s);
  const ins = await q("insert into spend_events (day, provider, kind, model, usage, usd) values ($1, 'google', 'other', 'qa-capacity-test', '{}'::jsonb, 5.01) returning id", [today]);
  created.spendIds.push(ins[0].id);
  try {
    const capOk = (x) => x.status === 503 && x.data.error === 'capacity_reached'
      && x.data.message === 'PetArt is very busy today and has paused new portraits. Please come back tomorrow.'
      && x.data.retry_after_seconds > 0 && x.data.retry_after_seconds <= 86400;
    r = await upload(A, { guest: gC }, await solidJpeg(900, 900), 'luna-2.jpg');
    check(`POST /photos with today's spend at ${(measuredBefore + 5.01).toFixed(4)} -> 503 capacity_reached`, capOk(r), `${r.status} ${show(r.data)}`);
    r = await startPortrait(A, { guest: gC }, luna.id);
    check('POST /portraits -> 503 capacity_reached', capOk(r), `${r.status} ${show(r.data)}`);
    const uC = (await call(A, 'GET', '/api/usage', { guest: gC })).data.usage;
    check('capacity refusal records no generation', uC.used === 0, show(uC));
    const sp = (await call(A, 'GET', '/api/admin/spend', { token: admin.token })).data.spend;
    check('/admin/spend counts the Google row: google_usd >= 5, counted = google + max(openai measured, reported)', sp.google_usd >= 5
      && Math.abs(sp.counted_usd - (sp.google_usd + Math.max(sp.openai_measured_usd, sp.openai_reported_usd || 0))) < 0.0002, show(sp));
  } finally {
    await q('delete from spend_events where id = any($1::bigint[])', [created.spendIds]);
    created.spendIds = [];
  }
  r = await upload(A, { guest: gC }, await solidJpeg(900, 900), 'luna-3.jpg');
  check('after the spend row is deleted, photo checks work again', r.status === 201, `${r.status}`);

  // ---- Scoping ---------------------------------------------------------------------------------
  area = 'scoping';
  r = await call(A, 'GET', `/api/portraits/${pU1.id}`, guestA);
  check("guest asks for a user's portrait -> 404", r.status === 404 && r.data.message === 'Portrait not found.', `${r.status}`);
  r = await call(A, 'GET', `/api/portraits/${pU1.id}`, { token: u2.token });
  check("another user asks for a user's portrait -> 404", r.status === 404, `${r.status}`);
  r = await call(A, 'GET', `/api/portraits/${p1.id}`, { token: u1.token });
  check("user asks for a guest's portrait -> 404", r.status === 404, `${r.status}`);
  r = await call(A, 'GET', `/api/portraits/${pU1.id}/download`, { token: u2.token });
  check("another user's download -> 404", r.status === 404, `${r.status}`);
  r = await call(A, 'GET', `/api/photos/${otis.id}`, guestA);
  check("guest asks for a user's photo -> 404", r.status === 404, `${r.status}`);
  r = await startPortrait(A, guestA, otis.id);
  check("portrait from someone else's photo -> 404 photo_missing", photoMissing(r), `${r.status} ${show(r.data)}`);
  if (order) {
    r = await call(A, 'GET', `/api/orders/${order.order_number}`, { token: u1.token });
    check("user asks for a guest's order -> 404", r.status === 404, `${r.status}`);
    r = await call(A, 'POST', '/api/orders', { token: u1.token, json: orderBody(p1.id) });
    check("user orders a guest's portrait -> 404", r.status === 404, `${r.status}`);
  }
  r = await call(A, 'GET', '/api/portraits', { token: u1.token });
  check('user list: only own portraits, guest_history_days null', r.status === 200 && r.data.guest_history_days === null
    && r.data.portraits.length === 1 && r.data.portraits[0].id === pU1.id && noOwnerIds(r.data), show(r.data && r.data.portraits.map((p) => p.id)));

  // ---- Claim -----------------------------------------------------------------------------------
  area = 'claim';
  r = await call(A, 'POST', '/api/me/claim');
  check('claim without token -> 401', r.status === 401, `${r.status}`);
  r = await upload(A, { guest: gMeta }, await solidJpeg(900, 900), 'daisy-1.jpg');
  const metaPhoto = r.data && r.data.photo;
  const gK = newGuest();
  r = await upload(A, { guest: gK }, await solidJpeg(900, 900), 'daisy-2.jpg');
  const kPhoto = r.data && r.data.photo;
  r = await startPortrait(A, { guest: gK }, kPhoto.id);
  const pK = r.data && r.data.portrait;
  await waitReady(A, { guest: gK }, pK.id);
  r = await call(A, 'POST', '/api/me/claim', { token: u2.token, guest: gK });
  check('claim (header guest + sign-up metadata guest) -> {photos:2, portraits:1, orders:0}', r.status === 200
    && show(r.data) === show({ claimed: { photos: 2, portraits: 1, orders: 0 } }), show(r.data));
  r = await call(A, 'POST', '/api/me/claim', { token: u2.token, guest: gK });
  check('claim again -> all zero (idempotent)', show(r.data) === show({ claimed: { photos: 0, portraits: 0, orders: 0 } }), show(r.data));
  const moved = await q('select user_id, guest_id from portraits where id = $1', [pK.id]);
  check('claimed portrait row: user_id set, guest_id cleared', moved[0].user_id === u2.id && moved[0].guest_id === null, show(moved));
  r = await call(A, 'GET', `/api/portraits/${pK.id}`, { token: u2.token });
  check('claimed portrait visible to the user, expires_at null', r.status === 200 && r.data.portrait.expires_at === null && r.data.portrait.photo_available === true, `${r.status} ${show(r.data)}`);
  r = await call(A, 'GET', `/api/portraits/${pK.id}`, { guest: gK });
  check('claimed portrait no longer visible to the old guest id -> 404', r.status === 404, `${r.status}`);
  r = await call(A, 'GET', `/api/photos/${metaPhoto.id}`, { token: u2.token });
  check('photo from the sign-up metadata guest id moved too', r.status === 200, `${r.status}`);
  const evMoved = await q('select count(*)::int n from rate_limit_events where subject = $1', [`email:${normalizeEmail(u2.email)}`]);
  check("rate-limit events don't move on claim", evMoved[0].n === 0, show(evMoved));

  // ---- Clean-up job ----------------------------------------------------------------------------
  area = 'cleanup';
  const gX = newGuest();
  r = await upload(A, { guest: gX }, await solidJpeg(900, 900), 'scout-1.jpg');
  const xPhoto = r.data && r.data.photo;
  r = await startPortrait(A, { guest: gX }, xPhoto.id);
  const pX = r.data && r.data.portrait;
  await waitReady(A, { guest: gX }, pX.id);
  const old = "now() - interval '8 days'";
  await q(`update portraits set created_at = ${old} where id = any($1::uuid[])`, [[pX.id, p1.id]]);
  await q(`update photos set created_at = ${old} where id = any($1::uuid[])`, [[xPhoto.id, rex1.id, rex2.id]]);
  const objects = async (names) => (await q("select name from storage.objects where bucket_id = 'petart' and name = any($1::text[])", [names])).map((o) => o.name);
  const watch = [`heads/${pX.id}.png`, `heads/${p1.id}.png`, `photos/${xPhoto.id}.jpg`, `photos/${rex1.id}.jpg`, ...(order ? [`orders/${order.order_number}.png`] : [])];
  check('before clean-up: all files exist', (await objects(watch)).length === watch.length, show(await objects(watch)));
  const { runCleanup } = require('../lib/cleanup');
  await runCleanup();
  const left = await objects(watch);
  const rowsLeft = (await q('select id from portraits where id = any($1::uuid[])', [[pX.id, p1.id]])).map((x) => x.id);
  check('back-dated unordered guest portrait: row and head file deleted', !rowsLeft.includes(pX.id) && !left.includes(`heads/${pX.id}.png`), show({ rowsLeft, left }));
  check('back-dated ORDERED guest portrait: row and head file kept', rowsLeft.includes(p1.id) && left.includes(`heads/${p1.id}.png`), show({ rowsLeft, left }));
  check('order file kept', !order || left.includes(`orders/${order.order_number}.png`), show(left));
  check('back-dated guest photos and files deleted', !left.includes(`photos/${xPhoto.id}.jpg`) && !left.includes(`photos/${rex1.id}.jpg`), show(left));

  // Claim after the portrait aged out: orders move regardless of age, portraits/photos don't.
  area = 'claim';
  if (order) {
    r = await call(A, 'POST', '/api/me/claim', { token: u2.token, guest: gA });
    check('claim old guest order (portrait > 7 days) -> orders 1, portraits 0', r.status === 200 && r.data.claimed.orders === 1 && r.data.claimed.portraits === 0, show(r.data));
    r = await call(A, 'GET', `/api/orders/${order.order_number}`, { token: u2.token });
    check('claimed order visible to the user', r.status === 200, `${r.status}`);
    r = await call(A, 'GET', `/api/orders/${order.order_number}`, guestA);
    check('claimed order gone for the old guest id -> 404', r.status === 404, `${r.status}`);
  }
}

function orderBody(portraitId, over = {}) {
  return {
    portrait_id: portraitId,
    print_size: '12x8',
    customer: { full_name: 'Amelia Hart', email: 'delivered+amelia.hart@resend.dev' },
    shipping: { line1: '14 Willow Lane', line2: '', city: 'Bristol', postal_code: 'BS1 4DJ', country: 'United Kingdom' },
    ...over,
  };
}

// =============================================================================================
// Clean-up: everything this run created.
async function cleanUp() {
  area = 'teardown';
  const guests = [...created.guests];
  const userIds = created.users.map((u) => u.id);
  const subjects = [...guests.map((g) => `guest:${g}`), ...[...created.emails].map((e) => `email:${e}`)];
  try {
    if (!db) return;
    if (created.spendIds.length) await q('delete from spend_events where id = any($1::bigint[])', [created.spendIds]);
    const orders = await q('select id, order_number, file_path from orders where order_number = any($1::text[]) or guest_id = any($2::uuid[]) or user_id = any($3::uuid[])',
      [[...created.orders], guests, userIds]);
    const portraits = await q('select id, head_path from portraits where guest_id = any($1::uuid[]) or user_id = any($2::uuid[]) or id = any($3::uuid[])',
      [guests, userIds, orders.length ? (await q('select portrait_id from orders where id = any($1::uuid[])', [orders.map((o) => o.id)])).map((x) => x.portrait_id) : []]);
    const photos = await q('select id, storage_path from photos where guest_id = any($1::uuid[]) or user_id = any($2::uuid[])', [guests, userIds]);
    const files = [
      ...orders.map((o) => o.file_path || `orders/${o.order_number}.png`),
      ...portraits.map((p) => p.head_path || `heads/${p.id}.png`),
      ...photos.map((p) => p.storage_path),
    ].filter(Boolean);
    for (let i = 0; i < files.length; i += 100) await supabase.storage.from('petart').remove(files.slice(i, i + 100));
    await q('delete from orders where id = any($1::uuid[])', [orders.map((o) => o.id)]);
    await q('delete from portraits where id = any($1::uuid[])', [portraits.map((p) => p.id)]);
    await q('delete from photos where id = any($1::uuid[])', [photos.map((p) => p.id)]);
    // The IP rows were inserted in the same statement as our subject rows, so they share created_at.
    const ipDel = await db.query("delete from rate_limit_events where subject like 'ip:%' and created_at in (select created_at from rate_limit_events where subject = any($1::text[]))", [subjects]);
    const subDel = await db.query('delete from rate_limit_events where subject = any($1::text[])', [subjects]);
    for (const u of created.users) {
      const { error } = await supabase.auth.admin.deleteUser(u.id);
      if (error) console.error(`Could not delete ${u.email}: ${error.message}`);
    }
    const leftover = {
      users: (await q('select count(*)::int n from auth.users where id = any($1::uuid[])', [userIds]))[0].n,
      photos: (await q('select count(*)::int n from photos where guest_id = any($1::uuid[]) or user_id = any($2::uuid[])', [guests, userIds]))[0].n,
      portraits: (await q('select count(*)::int n from portraits where guest_id = any($1::uuid[]) or user_id = any($2::uuid[])', [guests, userIds]))[0].n,
      orders: (await q('select count(*)::int n from orders where order_number = any($1::text[])', [[...created.orders]]))[0].n,
      events: (await q('select count(*)::int n from rate_limit_events where subject = any($1::text[])', [subjects]))[0].n,
      files: (await q("select count(*)::int n from storage.objects where bucket_id = 'petart' and name = any($1::text[])", [files]))[0].n,
      spend: (await q("select count(*)::int n from spend_events where model = 'qa-capacity-test'"))[0].n,
    };
    console.log(`Clean-up: ${orders.length} orders, ${portraits.length} portraits, ${photos.length} photos, ${files.length} files, ${ipDel.rowCount + subDel.rowCount} rate-limit rows, ${created.users.length} accounts`);
    check('teardown: nothing left behind', Object.values(leftover).every((n) => n === 0), show(leftover));
  } catch (err) {
    check('teardown ran', false, err.message);
  } finally {
    if (db) await db.end();
  }
}

function summary() {
  const byArea = new Map();
  for (const x of results) {
    const s = byArea.get(x.area) || { pass: 0, fail: 0 };
    x.ok ? s.pass++ : s.fail++;
    byArea.set(x.area, s);
  }
  console.log('\nArea           pass  fail');
  for (const [k, s] of byArea) console.log(`${k.padEnd(14)} ${String(s.pass).padStart(4)}  ${String(s.fail).padStart(4)}`);
  const failed = results.filter((x) => !x.ok);
  console.log(`\nTotal: ${results.length - failed.length}/${results.length} passed`);
  if (failed.length) {
    console.log('\nFailures:');
    for (const x of failed) console.log(`- [${x.area}] ${x.name}: ${x.detail}`);
  }
  return failed.length;
}

process.on('SIGINT', () => { stopInstances(); process.exit(130); });

main()
  .catch((err) => check('run completed', false, err.stack || err.message))
  .finally(async () => {
    stopInstances();
    await cleanUp();
    const failures = summary();
    process.exit(failures ? 1 : 0);
  });
