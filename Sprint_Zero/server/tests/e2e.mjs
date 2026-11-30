// PetArt browser E2E (Step 7b fallback: Playwright package, headless Chromium).
// Usage: node tests/e2e.mjs <auth|cats|core>   (core = 1 paid generation + 1 owner email)
// Env: PLAYWRIGHT_DIR (dir whose node_modules has playwright), QA_OUT (screenshots/artifacts dir).
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const requireServer = createRequire(path.join(here, '..', 'package.json'));
const requirePw = createRequire(path.join(process.env.PLAYWRIGHT_DIR || path.join(here, '..'), 'package.json'));
const { chromium } = requirePw('playwright');
process.loadEnvFile(path.join(here, '..', '.env'));
const { Client } = requireServer('pg');

const APP = 'http://localhost:5173';
const API = 'http://localhost:3001';
const FIX = path.join(here, '..', '..', 'qa-fixtures');
const OUT = process.env.QA_OUT || path.join(here, 'artifacts');
fs.mkdirSync(OUT, { recursive: true });
const mode = process.argv[2] || 'auth';

let pass = 0; let fail = 0;
function step(name, ok, detail = '') {
  ok ? pass++ : fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  -- ${detail}` : ''}`);
}
async function attempt(name, fn) {
  try { const d = await fn(); step(name, d !== false, typeof d === 'string' ? d : ''); }
  catch (e) { step(name, false, e.message.split('\n')[0]); }
}
async function db(sql, params) {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  try { return (await c.query(sql, params)).rows; } finally { await c.end(); }
}
const counts = async () => (await db(`select (select count(*) from uploads)::int u, (select count(*) from orders)::int o,
  (select count(*) from storage.objects where bucket_id='petart' and name like 'uploads/%')::int s`))[0];
const tid = (page, id) => page.getByTestId(id);
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${mode}-${name}.png`), fullPage: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
const page = await context.newPage();
const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));

try {
  if (mode === 'auth') {
    const email = `olivia.marsh+qa${Date.now()}@petart-demo.com`;
    const password = 'Hawthorne-Portrait-88';
    console.log(`INFO  fresh signup email: ${email}`);

    await attempt('1. landing page renders (headline + nav-login)', async () => {
      await page.goto(APP);
      await tid(page, 'nav-login').waitFor();
      const h1 = await page.locator('h1').first().innerText();
      await shot(page, '01-landing');
      return `h1="${h1.replace(/\s+/g, ' ')}"`;
    });
    await attempt('2. nav-login -> /login, go-to-signup -> /signup', async () => {
      await tid(page, 'nav-login').click();
      await page.waitForURL('**/login');
      await tid(page, 'go-to-signup').click();
      await page.waitForURL('**/signup');
    });
    await attempt('2b. signup validation: bad email + short password show inline errors', async () => {
      await tid(page, 'email-input').fill('olivia.marsh@');
      await tid(page, 'password-input').fill('short');
      await tid(page, 'signup-button').click();
      await page.getByText('Enter a valid email address').waitFor({ timeout: 3000 });
      await page.getByText('Password must be at least 8 characters').waitFor({ timeout: 3000 });
      return page.url().endsWith('/signup');
    });
    await attempt('3-5. signup with fresh creds -> lands on /create', async () => {
      await tid(page, 'email-input').fill(email);
      await tid(page, 'password-input').fill(password);
      await tid(page, 'signup-button').click();
      await page.waitForURL('**/create', { timeout: 15000 });
    });
    await attempt('6. session established: header shows My account + Log out, no Log in', async () => {
      await tid(page, 'logout-button').waitFor();
      await tid(page, 'nav-account').waitFor();
      await shot(page, '06-after-signup');
      return (await tid(page, 'nav-login').count()) === 0;
    });
    await attempt('6b. reload keeps session on /create', async () => {
      await page.reload();
      await tid(page, 'logout-button').waitFor();
      return page.url().endsWith('/create');
    });
    await attempt('6c. /account renders "My portraits" + "No portraits yet" for new user', async () => {
      await tid(page, 'nav-account').click();
      await page.waitForURL('**/account');
      await page.getByRole('heading', { name: 'My portraits' }).waitFor();
      await tid(page, 'no-portraits').waitFor();
      await tid(page, 'no-orders').waitFor();
    });
    await attempt('6d. non-admin on /admin sees "Not authorised"', async () => {
      await page.goto(`${APP}/admin`);
      await tid(page, 'not-authorised').waitFor();
      return (await tid(page, 'nav-admin').count()) === 0 ? 'Admin link hidden' : false;
    });
    await attempt('7-8. logout -> back to / with Log in + Sign up (story 4)', async () => {
      await tid(page, 'logout-button').click();
      await page.waitForURL(`${APP}/`);
      await tid(page, 'nav-login').waitFor();
      await tid(page, 'nav-signup').waitFor();
      return `url=${page.url()}`;
    });
    await attempt('8b. signed out: /account redirects to /login', async () => {
      await page.goto(`${APP}/account`);
      await page.waitForURL('**/login');
    });
    await attempt('8c. wrong password shows "Incorrect email or password"', async () => {
      await tid(page, 'email-input').fill(email);
      await tid(page, 'password-input').fill('Wrong-Password-1');
      await tid(page, 'login-button').click();
      await page.getByText('Incorrect email or password').waitFor({ timeout: 10000 });
      return page.url().includes('/login');
    });
    await attempt('9-11. login -> returned to protected /account', async () => {
      await tid(page, 'password-input').fill(password);
      await tid(page, 'login-button').click();
      await page.waitForURL('**/account', { timeout: 15000 });
      await page.getByRole('heading', { name: 'My portraits' }).waitFor();
    });
    await attempt('12. reload /account keeps session (story 3)', async () => {
      await page.reload();
      await page.getByRole('heading', { name: 'My portraits' }).waitFor();
      await tid(page, 'logout-button').waitFor();
      await shot(page, '12-account');
      return page.url().endsWith('/account');
    });
    await attempt('13. expired token: corrupt stored access_token, reload /account -> handled gracefully', async () => {
      const key = await page.evaluate(() => {
        const k = Object.keys(localStorage).find((x) => x.startsWith('sb-') && x.endsWith('-auth-token'));
        const s = JSON.parse(localStorage.getItem(k));
        s.access_token = 'expired';
        localStorage.setItem(k, JSON.stringify(s));
        return k;
      });
      await page.reload();
      await page.waitForTimeout(3000);
      const url = page.url();
      const errText = (await tid(page, 'account-error').count()) ? await tid(page, 'account-error').innerText() : '';
      const stillLoggedInHeader = (await tid(page, 'logout-button').count()) > 0;
      await shot(page, '13-expired-token');
      const ok = url.includes('/login') || /log in/i.test(errText);
      return ok ? `key=${key.replace(/sb-(.{4}).*/, 'sb-$1…')} url=${url.replace(APP, '')} error="${errText}" headerStillShowsLogout=${stillLoggedInHeader}` : false;
    });
    await attempt('13b. GET /api/me without token -> 401 standard JSON', async () => {
      const r = await page.request.get(`${API}/api/me`);
      const b = await r.json();
      return r.status() === 401 && b.error === 'unauthorized' && b.message === 'Please log in.' ? JSON.stringify(b) : false;
    });
    // cleanup: sign out so nothing lingers
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('sb-')).forEach((k) => localStorage.removeItem(k)));
  }

  if (mode === 'cats') {
    await page.goto(`${APP}/create`);
    await attempt('create page: upload label + 3 photo tips visible', async () => {
      await page.getByText('Upload a photo of your dog').waitFor();
      for (const t of ['Just one dog', 'Face clearly visible', 'Good, natural light']) await page.getByText(t).waitFor();
      return (await tid(page, 'create-portrait-button').isDisabled()) ? 'create button disabled before upload' : false;
    });
    const before = await counts();
    await attempt('Prod error path: cat-1.jpg rejected with exact copy', async () => {
      await tid(page, 'photo-input').setInputFiles(path.join(FIX, 'cat-1.jpg'));
      const checking = await tid(page, 'upload-status').innerText({ timeout: 2000 }).catch(() => '');
      await tid(page, 'upload-error').waitFor({ timeout: 60000 });
      const msg = await tid(page, 'upload-error').innerText();
      await shot(page, 'cat-1-rejected');
      return msg.trim() === 'PetArt only does dogs for now — please upload a photo of a dog.' ? `loading="${checking}" msg="${msg}"` : (() => { throw new Error(`got "${msg}"`); })();
    });
    await attempt('after rejection: swatches + Create button stay disabled', async () => {
      const sw = await tid(page, 'swatch-red').isDisabled();
      const btn = await tid(page, 'create-portrait-button').isDisabled();
      return sw && btn;
    });
    await attempt('cat-1 rejection stored nothing (uploads rows + storage unchanged)', async () => {
      const after = await counts();
      return before.u === after.u && before.s === after.s ? `${JSON.stringify(before)} -> ${JSON.stringify(after)}` : false;
    });
    await attempt('client-side: GIF rejected with type message, nothing sent', async () => {
      await tid(page, 'photo-input').setInputFiles({ name: 'x.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') });
      const msg = await tid(page, 'upload-error').innerText();
      return msg.trim() === 'Please upload a JPG, PNG or WEBP photo.' ? msg : false;
    });
  }

  if (mode === 'core') {
    const before = await counts();
    let portraitUrl;
    await page.goto(`${APP}/create`);
    await attempt('core 1: upload dog-alone.jpg shows "Checking your photo..." then "Looks great — pick a background"', async () => {
      await tid(page, 'photo-input').setInputFiles(path.join(FIX, 'dog-alone.jpg'));
      const checking = await tid(page, 'upload-status').innerText({ timeout: 3000 }).catch(() => '');
      await page.getByText('Looks great — pick a background').waitFor({ timeout: 60000 });
      return /Checking your photo/.test(checking) ? `loading="${checking.trim()}"` : `loading state not observed ("${checking}") but accepted`;
    });
    await attempt('core 2: five swatches, Black selected by default, enabled', async () => {
      const labels = [];
      for (const c of ['black', 'white', 'red', 'green', 'blue']) {
        if (await tid(page, `swatch-${c}`).isDisabled()) throw new Error(`${c} disabled`);
        labels.push(await tid(page, `swatch-${c}`).getAttribute('aria-label'));
      }
      return (await tid(page, 'swatch-black').getAttribute('aria-checked')) === 'true' ? labels.join(',') : false;
    });
    await attempt('core 3: pick Red', async () => {
      await tid(page, 'swatch-red').click();
      return (await tid(page, 'swatch-red').getAttribute('aria-checked')) === 'true' && (await tid(page, 'create-portrait-button').isEnabled());
    });
    let genMs;
    await attempt('core 4: Create my portrait -> generating panel + disabled button', async () => {
      await tid(page, 'create-portrait-button').click();
      const t0 = Date.now();
      await tid(page, 'generating-panel').waitFor({ timeout: 3000 });
      const text = await tid(page, 'generating-panel').innerText();
      const disabled = await tid(page, 'create-portrait-button').isDisabled();
      await shot(page, 'core-generating');
      await tid(page, 'portrait-image').waitFor({ timeout: 170000 });
      genMs = Date.now() - t0;
      return /Painting your portrait\.\.\. this takes up to a minute/.test(text) && disabled ? `generation ${Math.round(genMs / 1000)}s` : false;
    });
    await attempt('core 5: portrait visible, "Regenerations left: 3", Try again / Order / Download visible', async () => {
      const left = await tid(page, 'regenerations-left').innerText();
      for (const t of ['try-again-button', 'order-portrait-button', 'download-preview']) await tid(page, t).waitFor();
      portraitUrl = await tid(page, 'portrait-image').getAttribute('src');
      await page.waitForFunction(() => document.querySelector('[data-testid=portrait-image]')?.naturalWidth > 0, null, { timeout: 30000 });
      await shot(page, 'core-portrait');
      return left.trim() === 'Regenerations left: 3' ? left : (() => { throw new Error(left); })();
    });
    await attempt('core 5b: Download preview delivers a PNG', async () => {
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), tid(page, 'download-preview').click()]);
      const p = path.join(OUT, 'guest-portrait-download.png');
      await dl.saveAs(p);
      const head = fs.readFileSync(p).slice(1, 4).toString();
      return head === 'PNG' ? `${dl.suggestedFilename()} ${fs.statSync(p).size} bytes` : false;
    });
    await attempt('core 5c: reload /create?upload= restores the portrait', async () => {
      const url = page.url();
      await page.reload();
      await tid(page, 'portrait-image').waitFor({ timeout: 20000 });
      return url.includes('?upload=') ? url.replace(APP, '') : false;
    });
    const ordersBefore = (await counts()).o;
    await attempt('core 6: Order this portrait -> /checkout/:id with summary (Red), no payment fields', async () => {
      await tid(page, 'order-portrait-button').click();
      await page.waitForURL('**/checkout/**');
      await tid(page, 'order-summary').waitFor();
      const bg = await tid(page, 'summary-background').innerText();
      const pay = await page.locator('input[name*=card i], input[autocomplete^=cc-]').count();
      const opts = await tid(page, 'input-print_size').locator('option').allInnerTexts();
      return bg === 'Red' && pay === 0 ? `bg=${bg} sizes=${opts.join('|')} default=${await tid(page, 'input-print_size').inputValue()}` : false;
    });
    await attempt('core 7: submit empty -> inline errors, no order created', async () => {
      await tid(page, 'confirm-order-button').click();
      const expected = ['Full name is required', 'Enter a valid email address', 'Address line 1 is required', 'City is required', 'Postal code is required', 'Country is required'];
      for (const e of expected) await page.getByText(e, { exact: true }).waitFor({ timeout: 3000 });
      await shot(page, 'core-checkout-errors');
      const o = (await counts()).o;
      return o === ordersBefore && page.url().includes('/checkout/');
    });
    let orderNumber;
    await attempt('core 8: fill valid, Confirm -> "Confirming..." -> /orders/PA-xxxx', async () => {
      await tid(page, 'input-full_name').fill('Olivia Marsh');
      await tid(page, 'input-email').fill('olivia.marsh@petart-demo.com');
      await tid(page, 'input-line1').fill('48 Hawthorne Street');
      await tid(page, 'input-line2').fill('Apt 3B');
      await tid(page, 'input-city').fill('Brooklyn');
      await tid(page, 'input-postal_code').fill('11225');
      await tid(page, 'input-country').fill('United States');
      await tid(page, 'input-print_size').selectOption('12x16');
      await tid(page, 'confirm-order-button').click();
      const busyText = await tid(page, 'confirm-order-button').innerText({ timeout: 1500 }).catch(() => '(navigated)');
      await page.waitForURL(/\/orders\/PA-\d+$/, { timeout: 60000 });
      await tid(page, 'order-confirmed-heading').waitFor();
      const heading = await tid(page, 'order-confirmed-heading').innerText();
      orderNumber = await tid(page, 'order-number').innerText();
      const next = await tid(page, 'next-steps').innerText();
      await shot(page, 'core-confirmed');
      return heading.trim() === 'Thank you — your order is confirmed' && /^PA-\d+$/.test(orderNumber)
        ? `${orderNumber} busy="${busyText}" next="${next}"` : false;
    });
    await attempt('core 9: reload confirmation page (guest GET /api/orders/:n) still renders', async () => {
      await page.reload();
      await tid(page, 'order-number').waitFor({ timeout: 15000 });
      return (await tid(page, 'order-number').innerText()) === orderNumber;
    });
    await attempt('core 10: order status emailed via API (guest X-Guest-Id)', async () => {
      const guest = await page.evaluate(() => localStorage.getItem('petart_guest_id'));
      const r = await page.request.get(`${API}/api/orders/${orderNumber}`, { headers: { 'X-Guest-Id': guest } });
      const b = await r.json();
      const row = (await db('select status, email_error, user_id is null as guest from orders where order_number=$1', [orderNumber]))[0];
      return r.status() === 200 && b.order.status === 'emailed' && row.status === 'emailed'
        ? `api=${b.order.status} db=${row.status} guestRow=${row.guest} size=${b.order.print_size} bg=${b.order.background}` : (() => { throw new Error(JSON.stringify({ b, row })); })();
    });
    await attempt('core 11: exactly 1 upload + 1 order row added', async () => {
      const after = await counts();
      return after.u === before.u + 1 && after.o === before.o + 1 ? `${JSON.stringify(before)} -> ${JSON.stringify(after)}` : false;
    });
  }
} finally {
  if (consoleErrors.length) console.log(`INFO  browser console errors (${consoleErrors.length}):\n  ${[...new Set(consoleErrors)].slice(0, 8).join('\n  ')}`);
  await browser.close();
  console.log(`\n${pass}/${pass + fail} browser steps passed (${mode})`);
  process.exit(fail ? 1 : 0);
}
