// PetArt API integration tests (QA). Plain fetch against http://localhost:3001.
// Usage:
//   node tests/integration.test.js            cheap checks only (dog checks, auth, validation, scoping)
//   node tests/integration.test.js --paid     also: 1 generation + 1 order as the signed-in demo user
// Fixtures are read from ../qa-fixtures (personal photos, not committed).
require('../env');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { Client } = require('pg');

const API = 'http://localhost:3001';
const FIX = path.join(__dirname, '..', '..', 'qa-fixtures');
const DEMO = { email: 'james.whitaker@petart-demo.com', password: 'Biscuit-Portrait-2026' };
const PAID = process.argv.includes('--paid');
const STATE = process.env.QA_STATE || path.join(__dirname, '.qa-state.json');

let passed = 0;
let failed = 0;
const results = [];
function check(name, ok, detail = '') {
  if (ok) passed++; else failed++;
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  -- ${detail}` : ''}`);
  console.log(results[results.length - 1]);
}

async function call(method, p, { token, guest, json, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (guest) headers['X-Guest-Id'] = guest;
  let body;
  if (json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  if (form) body = form;
  const t0 = Date.now();
  const res = await fetch(API + p, { method, headers, body });
  const data = await res.json().catch(() => null);
  return { status: res.status, data, ms: Date.now() - t0 };
}

function photoForm(file, name = 'photo', type = 'image/jpeg', filename = 'photo.jpg') {
  const fd = new FormData();
  const buf = Buffer.isBuffer(file) ? file : fs.readFileSync(path.join(FIX, file));
  fd.append(name, new Blob([buf], { type }), filename);
  return fd;
}

// A tiny valid 200x200 PNG built in memory (for image_too_small).
function smallPng(w = 200, h = 200) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h, 0x80); for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

async function login() {
  const res = await fetch(`${process.env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(DEMO),
  });
  const d = await res.json();
  if (!d.access_token) throw new Error(`login failed: ${res.status}`);
  return d.access_token;
}

async function db(sql, params) {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  try { return (await c.query(sql, params)).rows; } finally { await c.end(); }
}
const counts = async () => (await db(`select (select count(*) from uploads)::int u,
  (select count(*) from storage.objects where bucket_id='petart' and name like 'uploads/%')::int s`))[0];

const isErr = (r, status, code) => r.status === status && r.data && r.data.error === code && typeof r.data.message === 'string';
const noOwnerIds = (obj) => !JSON.stringify(obj).match(/"(user_id|guest_id)"/);
const PORTRAIT_KEYS = ['id', 'upload_id', 'background', 'image_url', 'download_url', 'width', 'height', 'prompt_version', 'created_at'];
const ORDER_KEYS = ['order_number', 'status', 'print_size', 'background', 'portrait', 'customer', 'shipping', 'created_at'];
const hasKeys = (o, keys) => o && keys.every((k) => k in o) && Object.keys(o).every((k) => keys.includes(k));

async function main() {
  const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : {};
  const token = await login();
  const guestA = crypto.randomUUID();
  const guestB = crypto.randomUUID();

  if (!PAID) {
    // --- health + auth ---
    let r = await call('GET', '/api/health');
    check('GET /api/health -> 200 {ok:true}', r.status === 200 && r.data.ok === true);

    r = await call('GET', '/api/me');
    check('GET /api/me no token -> 401 unauthorized', isErr(r, 401, 'unauthorized') && r.data.message === 'Please log in.', JSON.stringify(r.data));
    const parts = token.split('.');
    const tampered = `${parts[0]}.${Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(parts[1], 'base64url')), email: 'evil@example.com' })).toString('base64url')}.${parts[2]}`;
    r = await call('GET', '/api/me', { token: tampered });
    check('GET /api/me tampered token -> 401', isErr(r, 401, 'unauthorized'));
    r = await call('GET', '/api/me', { token: 'expired' });
    check('GET /api/me garbage token "expired" -> 401', isErr(r, 401, 'unauthorized'));
    r = await call('GET', '/api/me', { token });
    check('GET /api/me valid -> 200 user shape, is_admin false', r.status === 200 && hasKeys(r.data.user, ['id', 'email', 'is_admin']) && r.data.user.email === DEMO.email && r.data.user.is_admin === false, JSON.stringify(r.data));

    // --- admin ---
    r = await call('GET', '/api/admin/orders');
    check('GET /api/admin/orders no token -> 401', isErr(r, 401, 'unauthorized'));
    r = await call('GET', '/api/admin/orders', { token });
    check('GET /api/admin/orders non-admin -> 403 forbidden', isErr(r, 403, 'forbidden') && r.data.message === 'Not authorised.', JSON.stringify(r.data));
    r = await call('POST', '/api/admin/orders/PA-1001/resend-email', { token });
    check('POST resend-email non-admin -> 403', isErr(r, 403, 'forbidden'));
    r = await call('GET', '/api/admin/orders', { guest: guestA });
    check('GET /api/admin/orders guest header only -> 401', isErr(r, 401, 'unauthorized'));

    // --- required-auth lists ---
    for (const p of ['/api/portraits', '/api/orders']) {
      r = await call('GET', p);
      check(`GET ${p} no token -> 401`, isErr(r, 401, 'unauthorized'));
      r = await call('GET', p, { guest: guestA });
      check(`GET ${p} guest only -> 401`, isErr(r, 401, 'unauthorized'));
    }
    r = await call('GET', '/api/portraits', { token });
    check('GET /api/portraits signed in -> 200 array', r.status === 200 && Array.isArray(r.data.portraits) && noOwnerIds(r.data), `count=${r.data?.portraits?.length}`);
    r = await call('GET', '/api/orders', { token });
    check('GET /api/orders signed in -> 200 array', r.status === 200 && Array.isArray(r.data.orders) && noOwnerIds(r.data), `count=${r.data?.orders?.length}`);

    // --- upload validation (no OpenAI calls) ---
    r = await call('POST', '/api/uploads', { form: photoForm('cat-2.jpg') });
    check('POST /api/uploads no token/no guest -> 400 guest_id_required', isErr(r, 400, 'guest_id_required') && r.data.message === 'Missing guest session.');
    r = await call('POST', '/api/uploads', { guest: 'not-a-uuid', form: photoForm('cat-2.jpg') });
    check('POST /api/uploads bad guest id -> 400 guest_id_required', isErr(r, 400, 'guest_id_required'));
    r = await call('POST', '/api/uploads', { token: tampered, form: photoForm('cat-2.jpg') });
    check('POST /api/uploads tampered token -> 401', isErr(r, 401, 'unauthorized'));
    r = await call('POST', '/api/uploads', { guest: guestA, form: new FormData() });
    check('POST /api/uploads missing file -> 400 missing_file', isErr(r, 400, 'missing_file'), JSON.stringify(r.data));
    r = await call('POST', '/api/uploads', { guest: guestA, form: photoForm(Buffer.from('%PDF-1.4 hello'), 'photo', 'application/pdf', 'x.pdf') });
    check('POST /api/uploads pdf -> 400 invalid_file_type', isErr(r, 400, 'invalid_file_type'), JSON.stringify(r.data));
    r = await call('POST', '/api/uploads', { guest: guestA, form: photoForm(Buffer.from('not an image'), 'photo', 'image/jpeg', 'fake.jpg') });
    check('POST /api/uploads fake .jpg -> 400 invalid_file_type', isErr(r, 400, 'invalid_file_type'), JSON.stringify(r.data));
    r = await call('POST', '/api/uploads', { guest: guestA, form: photoForm(smallPng(), 'photo', 'image/png', 'small.png') });
    check('POST /api/uploads 200x200 -> 422 image_too_small', isErr(r, 422, 'image_too_small') && r.data.message === 'This photo is too small — please use a larger one.', JSON.stringify(r.data));
    r = await call('POST', '/api/uploads', { guest: guestA, form: photoForm(Buffer.alloc(16 * 1024 * 1024, 1), 'photo', 'image/jpeg', 'big.jpg') });
    check('POST /api/uploads 16 MB -> 413 file_too_large', isErr(r, 413, 'file_too_large'), JSON.stringify(r.data));

    // --- dog check: cat-2 as guest (error path) ---
    const before = await counts();
    r = await call('POST', '/api/uploads', { guest: guestA, form: photoForm('cat-2.jpg') });
    const after = await counts();
    check('POST /api/uploads cat-2.jpg -> 422 not_a_dog with exact copy',
      isErr(r, 422, 'not_a_dog') && r.data.message === 'PetArt only does dogs for now — please upload a photo of a dog.', `${r.status} ${JSON.stringify(r.data)} ${r.ms}ms`);
    check('cat-2 rejection stored nothing (uploads rows + storage objects unchanged)', before.u === after.u && before.s === after.s, `${JSON.stringify(before)} -> ${JSON.stringify(after)}`);

    // --- dog check: dog-with-person as the signed-in user ---
    r = await call('POST', '/api/uploads', { token, form: photoForm('dog-with-person.jpg') });
    state.dogWithPerson = { status: r.status, body: r.data, ms: r.ms };
    console.log(`INFO  dog-with-person verdict: ${r.status} ${JSON.stringify(r.data?.upload?.dog_check || r.data)} (${r.ms}ms)`);
    if (r.status === 201) {
      const u = r.data.upload;
      check('POST /api/uploads 201 shape', hasKeys(u, ['id', 'image_url', 'dog_check', 'regenerations_left', 'portraits', 'created_at']) && u.regenerations_left === 3 && Array.isArray(u.portraits) && u.portraits.length === 0 && noOwnerIds(r.data)
        && hasKeys(u.dog_check, ['is_dog', 'dog_count', 'is_real_photo', 'confidence', 'breed_guess']), JSON.stringify(Object.keys(u)));
      state.userUploadId = u.id;
      const row = await db('select storage_path from uploads where id=$1', [u.id]);
      check('accepted upload stored at uploads/<id>.jpg', row[0]?.storage_path === `uploads/${u.id}.jpg`, row[0]?.storage_path);
    }

    // --- scoping: another owner's upload -> 404 ---
    const uid = state.userUploadId;
    if (uid) {
      r = await call('GET', `/api/uploads/${uid}`, { token });
      check('GET /api/uploads/:id owner -> 200, regenerations_left 3', r.status === 200 && r.data.upload.regenerations_left === 3);
      r = await call('GET', `/api/uploads/${uid}`, { guest: guestB });
      check("GET /api/uploads/:id another owner's (guest) -> 404 not_found", isErr(r, 404, 'not_found') && r.data.message === 'Upload not found.');
      r = await call('POST', `/api/uploads/${uid}/portraits`, { guest: guestB, json: { background: 'red' } });
      check("POST portraits on another owner's upload -> 404 (no generation)", isErr(r, 404, 'not_found') && r.ms < 10000, `${r.ms}ms`);
      r = await call('POST', `/api/uploads/${uid}/portraits`, { token, json: { background: 'purple' } });
      check('POST portraits background "purple" -> 400 validation_error field background',
        isErr(r, 400, 'validation_error') && r.data.field === 'background' && r.data.message === 'Background must be one of black, white, red, green, blue.');
      r = await call('POST', `/api/uploads/${uid}/portraits`, { token, json: {} });
      check('POST portraits missing background -> 400 validation_error', isErr(r, 400, 'validation_error'));
    }
    r = await call('GET', `/api/uploads/${crypto.randomUUID()}`, { guest: guestA });
    check('GET /api/uploads/:random -> 404', isErr(r, 404, 'not_found'));
    r = await call('GET', '/api/uploads/not-a-uuid', { guest: guestA });
    check('GET /api/uploads/not-a-uuid -> 404', isErr(r, 404, 'not_found'));
    r = await call('POST', `/api/uploads/${crypto.randomUUID()}/portraits`, { guest: guestA });
    check('POST portraits no body -> 400 validation_error (validated before lookup)', isErr(r, 400, 'validation_error'));

    // --- portraits / orders lookups ---
    r = await call('GET', `/api/portraits/${crypto.randomUUID()}`, { guest: guestA });
    check('GET /api/portraits/:random -> 404 "Portrait not found."', isErr(r, 404, 'not_found') && r.data.message === 'Portrait not found.');
    r = await call('GET', '/api/orders/PA-999999', { guest: guestA });
    check('GET /api/orders/PA-999999 -> 404 "Order not found."', isErr(r, 404, 'not_found') && r.data.message === 'Order not found.');
    const existingOrder = (await db('select order_number from orders order by created_at limit 1'))[0];
    if (existingOrder) {
      r = await call('GET', `/api/orders/${existingOrder.order_number}`, { guest: guestB });
      check(`GET /api/orders/${existingOrder.order_number} as unrelated guest -> 404`, isErr(r, 404, 'not_found'));
    }

    // --- order validation ---
    r = await call('POST', '/api/orders', { token, json: {} });
    const f = r.data?.fields || {};
    check('POST /api/orders empty -> 400 validation_error with dot-path fields',
      isErr(r, 400, 'validation_error') && r.data.message === 'Please fix the highlighted fields.'
      && ['customer.full_name', 'customer.email', 'shipping.line1', 'shipping.city', 'shipping.postal_code', 'shipping.country', 'print_size'].every((k) => f[k]), JSON.stringify(f));
    r = await call('POST', '/api/orders', { token, json: {
      portrait_id: crypto.randomUUID(), print_size: '20x30',
      customer: { full_name: 'M', email: 'maria@' },
      shipping: { line1: 'x'.repeat(121), city: '', postal_code: '11225', country: 'United States' } } });
    check('POST /api/orders bad values -> fields for name/email/line1/city/print_size',
      isErr(r, 400, 'validation_error') && ['customer.full_name', 'customer.email', 'shipping.line1', 'shipping.city', 'print_size'].every((k) => r.data.fields[k]) && !r.data.fields['shipping.postal_code'], JSON.stringify(r.data.fields));
    r = await call('POST', '/api/orders', { guest: guestA, json: {
      portrait_id: crypto.randomUUID(), print_size: '12x16',
      customer: { full_name: 'Maria Okafor', email: 'maria.okafor@outlook.com' },
      shipping: { line1: '48 Hawthorne Street', line2: '', city: 'Brooklyn', postal_code: '11225', country: 'United States' } } });
    check('POST /api/orders valid body, unknown portrait -> 404 "Portrait not found."', isErr(r, 404, 'not_found') && r.data.message === 'Portrait not found.');
    r = await call('POST', '/api/orders', { json: {} });
    check('POST /api/orders no auth -> 400 guest_id_required', isErr(r, 400, 'guest_id_required'));

    // --- unknown route / CORS ---
    r = await call('GET', '/api/nope');
    check('unknown route -> 404 JSON', isErr(r, 404, 'not_found'));
    const pre = await fetch(`${API}/api/uploads`, { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'x-guest-id' } });
    check('CORS preflight allows http://localhost:5173 + X-Guest-Id', pre.headers.get('access-control-allow-origin') === 'http://localhost:5173' && /x-guest-id/i.test(pre.headers.get('access-control-allow-headers') || ''));
  } else {
    // ===== PAID: 1 generation + 1 order (1 owner email) as the signed-in user =====
    const uid = state.userUploadId;
    if (!uid) throw new Error('no userUploadId in state; run the cheap phase first');
    let r = await call('POST', `/api/uploads/${uid}/portraits`, { token, json: { background: 'blue' } });
    console.log(`INFO  generation took ${r.ms}ms status ${r.status}`);
    const p = r.data?.portrait;
    check('POST /api/uploads/:id/portraits -> 201 portrait shape, regenerations_left 3',
      r.status === 201 && hasKeys(p, PORTRAIT_KEYS) && p.background === 'blue' && p.width === 1024 && p.height === 1536 && p.prompt_version === 'classical-v1' && r.data.regenerations_left === 3 && noOwnerIds(r.data),
      JSON.stringify(r.status === 201 ? { keys: Object.keys(p), left: r.data.regenerations_left } : r.data));
    if (r.status !== 201) return;
    state.userPortraitId = p.id;
    const img = await fetch(p.image_url);
    const buf = Buffer.from(await img.arrayBuffer());
    const out = process.env.QA_IMG_OUT;
    if (out) fs.writeFileSync(out, buf);
    check('portrait image_url downloads a PNG', img.ok && buf.slice(1, 4).toString() === 'PNG', `${buf.length} bytes`);
    const dl = await fetch(p.download_url, { method: 'HEAD' });
    check('portrait download_url has attachment disposition', /attachment/i.test(dl.headers.get('content-disposition') || ''), dl.headers.get('content-disposition'));

    r = await call('GET', `/api/uploads/${uid}`, { token });
    check('GET /api/uploads/:id after 1 portrait -> regenerations_left 3, 1 portrait', r.status === 200 && r.data.upload.regenerations_left === 3 && r.data.upload.portraits.length === 1);
    r = await call('GET', `/api/portraits/${p.id}`, { token });
    check('GET /api/portraits/:id owner -> 200', r.status === 200 && hasKeys(r.data.portrait, PORTRAIT_KEYS));
    r = await call('GET', `/api/portraits/${p.id}`, { guest: guestB });
    check("GET /api/portraits/:id another owner's -> 404", isErr(r, 404, 'not_found'));
    r = await call('GET', '/api/portraits', { token });
    check('GET /api/portraits includes new portrait first (newest first)', r.status === 200 && r.data.portraits[0]?.id === p.id);

    r = await call('POST', '/api/orders', { guest: guestB, json: { portrait_id: p.id, print_size: '12x16', customer: { full_name: 'James Whitaker', email: DEMO.email }, shipping: { line1: '12 Elm Row', city: 'Edinburgh', postal_code: 'EH7 4AA', country: 'United Kingdom' } } });
    check("POST /api/orders for another owner's portrait -> 404", isErr(r, 404, 'not_found'));

    r = await call('POST', '/api/orders', { token, json: {
      portrait_id: p.id, print_size: '12x16',
      customer: { full_name: 'James Whitaker', email: DEMO.email },
      shipping: { line1: '12 Elm Row', city: 'Edinburgh', postal_code: 'EH7 4AA', country: 'United Kingdom' } } });
    const o = r.data?.order;
    check('POST /api/orders -> 201, status emailed, contract shape, line2 ""',
      r.status === 201 && hasKeys(o, ORDER_KEYS) && /^PA-\d+$/.test(o.order_number) && o.status === 'emailed' && o.background === 'blue' && o.shipping.line2 === '' && hasKeys(o.portrait, ['id', 'image_url']) && noOwnerIds(r.data),
      JSON.stringify(r.status === 201 ? { n: o.order_number, status: o.status, keys: Object.keys(o) } : r.data));
    if (r.status !== 201) return;
    state.userOrder = o.order_number;
    r = await call('GET', `/api/orders/${o.order_number}`, { token });
    check(`GET /api/orders/${o.order_number} owner -> 200 emailed`, r.status === 200 && r.data.order.status === 'emailed' && hasKeys(r.data.order, ORDER_KEYS));
    r = await call('GET', `/api/orders/${o.order_number.toLowerCase()}`, { token });
    check('GET /api/orders/:orderNumber is case-insensitive', r.status === 200);
    r = await call('GET', `/api/orders/${o.order_number}`, { guest: guestB });
    check("GET /api/orders/:orderNumber another owner's -> 404", isErr(r, 404, 'not_found'));
    r = await call('GET', '/api/orders', { token });
    check('GET /api/orders includes the new order first', r.status === 200 && r.data.orders[0]?.order_number === o.order_number);
    const row = (await db('select status, email_error from orders where order_number=$1', [o.order_number]))[0];
    check('DB orders.status = emailed', row?.status === 'emailed', JSON.stringify(row));
  }

  fs.writeFileSync(STATE, JSON.stringify(state, null, 1));
}

main()
  .catch((e) => { failed++; console.error('FATAL', e.message); })
  .finally(() => { console.log(`\n${passed}/${passed + failed} passed`); process.exit(failed ? 1 : 0); });
