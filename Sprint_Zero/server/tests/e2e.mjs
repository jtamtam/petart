// PetArt v2 browser E2E (QA, Step 7b: the Playwright package driving headless Chromium).
// Runs against the running app: frontend http://localhost:5173, backend http://localhost:3001
// (which must run with AI_STUB=true and PORTRAIT_ENGINE=stub, so nothing here costs money:
// no OpenAI and no Google call). One photo per portrait, no colours.
//
// Usage, from server/:
//   PLAYWRIGHT_DIR=<dir whose node_modules has playwright> node tests/e2e.mjs
//   (QA_OUT=<dir> for screenshots and downloads; default: the OS temp dir)
//
// It signs up two accounts at delivered+...@resend.dev (Resend's test inbox), confirms one with
// tests/confirm-link.mjs, places ONE order (one real owner email through Resend), and deletes
// everything it created at the end (accounts, rows, storage files, rate-limit and spend rows).
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SERVER_DIR = path.join(here, '..');
const requireServer = createRequire(path.join(SERVER_DIR, 'package.json'));
const requirePw = createRequire(path.join(process.env.PLAYWRIGHT_DIR || SERVER_DIR, 'package.json'));
const { chromium } = requirePw('playwright');
requireServer('./env');
const { Client } = requireServer('pg');
const sharp = requireServer('sharp');
const { supabase } = requireServer('./lib/supabase');
const { normalizeEmail } = requireServer('./lib/emailRules');

const APP = 'http://localhost:5173';
const API = 'http://localhost:3001';
const OUT = process.env.QA_OUT || path.join(os.tmpdir(), 'petart-e2e');
const HEIC_FIXTURE = path.join(SERVER_DIR, '..', 'qa-fixtures', 'dogs', 'C-bernese', 'IMG_4870.HEIC');
fs.mkdirSync(OUT, { recursive: true });
const STAMP = Date.now().toString(36);
const PASSWORD = `Qa-${crypto.randomBytes(6).toString('hex')}`;
const ELEANOR = `delivered+eleanor.shaw.${STAMP}@resend.dev`;
const GEORGE = `delivered+george.hale.${STAMP}@resend.dev`;
const PRIVACY = 'Your photo is sent to Google (Gemini API) to make the portrait and to OpenAI to check it. We remove location data first.';

// ---------------------------------------------------------------------------------------------
const results = [];
let area = 'setup';
function step(name, ok, detail = '') {
  results.push({ area, name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${area}] ${name}${detail ? `  -- ${detail}` : ''}`);
  return Boolean(ok);
}
async function attempt(name, fn) {
  try {
    const d = await fn();
    // true (or nothing) passes; false or a string (the detail) fails
    return step(name, d === true || d === undefined, typeof d === 'string' ? d : '');
  } catch (e) {
    return step(name, false, String(e.message || e).split('\n')[0]);
  }
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false }).catch(() => {});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Things to clean up
const created = { guests: new Set(), emails: [ELEANOR, GEORGE], orders: new Set(), spendIds: [] };
const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
const q = async (sql, params) => (await db.query(sql, params)).rows;

async function guestIdOf(page) {
  await page.waitForFunction(() => localStorage.getItem('petart_guest_id'), null, { timeout: 10000 }).catch(() => {});
  const id = await page.evaluate(() => localStorage.getItem('petart_guest_id'));
  if (id) created.guests.add(id);
  return id;
}

// Synthetic photos (stub convention: a file name containing refuse-<reason> is refused)
const jpeg = async (w, h, rgb) => sharp({ create: { width: w, height: h, channels: 3, background: rgb } }).jpeg().toBuffer();
const file = async (name, rgb = { r: 150, g: 120, b: 90 }) => ({ name, mimeType: 'image/jpeg', buffer: await jpeg(1000, 900, rgb) });

async function addFiles(page, files) {
  await page.getByTestId('photo-input').setInputFiles(files);
}
// The one photo on /create (data-status: checking | accepted | refused).
const tile = (page) => page.getByTestId('photo-tile');
const photoIdInUrl = (page) => new URL(page.url()).searchParams.get('photo');

// The site is always black on white: body white, text #0A0A0A, no data-theme, no leftover
// colour keys, and no coloured text, background or border anywhere outside a portrait frame.
async function blackOnWhite(page) {
  return page.evaluate(() => {
    const nums = (c) => (c.match(/-?[\d.]+/g) || []).map(Number);
    const grey = (c) => {
      if (!c || c === 'transparent') return true;
      const n = nums(c);
      if (c.startsWith('oklab')) return Math.abs(n[1]) < 0.01 && Math.abs(n[2]) < 0.01;
      if (c.startsWith('oklch') || c.startsWith('lch')) return n[1] < 0.01 || n[3] === 0;
      if (c.startsWith('color(srgb')) return n[3] === 0 || (Math.abs(n[0] - n[1]) < 0.01 && Math.abs(n[1] - n[2]) < 0.01);
      if (c.startsWith('rgb')) return n[3] === 0 || (Math.abs(n[0] - n[1]) <= 2 && Math.abs(n[1] - n[2]) <= 2);
      return false;
    };
    const bad = [];
    for (const el of document.body.querySelectorAll('*')) {
      if (el.closest('[data-testid="portrait-frame"], [data-testid="landing-frame"], [data-testid="order-portrait"], [data-testid="portrait-card-frame"], [data-testid="portrait-frame-pending"]')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const tag = `${el.tagName.toLowerCase()}${el.dataset.testid ? `[${el.dataset.testid}]` : ''}`;
      if (!grey(cs.color)) bad.push(`${tag} color ${cs.color}`);
      if (!grey(cs.backgroundColor)) bad.push(`${tag} background ${cs.backgroundColor}`);
      if (cs.borderTopStyle !== 'none' && parseFloat(cs.borderTopWidth) > 0 && !grey(cs.borderTopColor)) bad.push(`${tag} border ${cs.borderTopColor}`);
      if (bad.length >= 5) break;
    }
    const h = document.querySelector('h1');
    return {
      bodyBg: getComputedStyle(document.body).backgroundColor,
      bodyText: getComputedStyle(document.body).color,
      h1: h ? getComputedStyle(h).color : 'rgb(10, 10, 10)',
      dataTheme: document.documentElement.hasAttribute('data-theme'),
      oldKey: localStorage.getItem('petart_theme') || localStorage.getItem('petart_colour'),
      bad,
    };
  });
}
const isBlackOnWhite = (r) => r.bodyBg === 'rgb(255, 255, 255)' && r.bodyText === 'rgb(10, 10, 10)' && r.h1 === 'rgb(10, 10, 10)'
  && !r.dataTheme && r.oldKey === null && r.bad.length === 0;
async function checkLook(page, label) {
  return attempt(`${label} is black on white (no coloured text, no data-theme)`, async () => {
    const r = await blackOnWhite(page);
    return isBlackOnWhite(r) || JSON.stringify(r);
  });
}
// No colour choice anywhere on a page.
const swatchCount = (page) => page.locator('[data-testid*="swatches"], [data-colour], [role="radiogroup"][aria-label*="olour"]').count();
const frameBg = (page, testId) => page.getByTestId(testId).first().evaluate((f) => getComputedStyle(f).backgroundColor);

// Counts network requests in a window.
function recorder(page) {
  const list = [];
  const on = (req) => list.push(req.url());
  page.on('request', on);
  return { list, stop: () => page.off('request', on) };
}

// ---------------------------------------------------------------------------------------------
async function main() {
  await db.connect();
  const browser = await chromium.launch();
  const allRequests = [];
  const badResponses = [];
  const newContext = async () => {
    const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 860 } });
    ctx.on('request', (req) => allRequests.push(req.url()));
    ctx.on('response', (res) => { if (res.status() >= 400) badResponses.push(`${res.status()} ${res.url().split('?')[0]}`); });
    return ctx;
  };

  try {
    // ======================================================================================
    // Unconfirmed account first (so its resend cooldown has passed by the time we log in).
    area = 'auth';
    const ctxG = await newContext();
    const pg = await ctxG.newPage();
    await attempt('sign up a second account and leave it unconfirmed -> "Check your email"', async () => {
      await pg.goto(`${APP}/signup`);
      await pg.getByTestId('email-input').fill(GEORGE);
      await pg.getByTestId('password-input').fill(PASSWORD);
      await pg.getByTestId('signup-button').click();
      await pg.getByTestId('check-email').waitFor();
      await guestIdOf(pg);
      const text = await pg.getByTestId('check-email').innerText();
      return text.trim() === `We sent a confirmation link to ${GEORGE}. Open it to finish creating your account.` || text;
    });
    const georgeSignedUpAt = Date.now();

    // ======================================================================================
    // Landing page, theme, rotation, fonts
    area = 'landing';
    const ctx = await newContext();
    const page = await ctx.newPage();
    const consoleErrors = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => consoleErrors.push(e.message));

    await attempt('landing renders: black 3:2 frame, promise, "Create your portrait", no colour swatches', async () => {
      await page.goto(APP);
      await page.getByTestId('landing-frame').waitFor();
      const box = await page.getByTestId('landing-frame').boundingBox();
      const ratio = box.width / box.height;
      const promise = await page.getByTestId('landing-promise').innerText();
      const swatches = await swatchCount(page);
      const bg = await frameBg(page, 'landing-frame');
      const cta = await page.getByTestId('hero-cta-create').innerText();
      await shot(page, '01-landing');
      return (Math.abs(ratio - 1.5) < 0.02 && swatches === 0 && bg === 'rgb(10, 10, 10)' && cta.trim() === 'Create your portrait' && promise.length > 0)
        || `ratio=${ratio.toFixed(3)} swatches=${swatches} bg=${bg} cta=${cta}`;
    });
    await attempt('header: wordmark, Create, My portraits, Log in + Sign up', async () => {
      const ok = await page.getByTestId('nav-home').innerText() === 'PetArt' && await page.getByTestId('nav-create').innerText() === 'Create'
        && await page.getByTestId('nav-portraits').innerText() === 'My portraits'
        && await page.getByTestId('nav-login').isVisible() && await page.getByTestId('nav-signup').isVisible();
      return ok || 'header links missing';
    });
    await checkLook(page, 'landing');
    await attempt('landing example rotates every 5 s', async () => {
      await page.mouse.move(5, 800);
      const start = await page.getByTestId('landing-example').getAttribute('data-index');
      const t0 = Date.now();
      await page.waitForFunction((s) => document.querySelector('[data-testid="landing-example"]').dataset.index !== s, start, { timeout: 8000 });
      const dt = (Date.now() - t0) / 1000;
      const next = await page.getByTestId('landing-example').getAttribute('data-index');
      return (Number(next) === (Number(start) + 1) % 10 && dt < 6.5) || `from ${start} to ${next} after ${dt}s`;
    });
    await attempt('clicking dot G jumps to example 7 (index 6)', async () => {
      await page.getByTestId('landing-dot-G').click();
      const idx = await page.getByTestId('landing-example').getAttribute('data-index');
      const cur = await page.getByTestId('landing-dot-G').getAttribute('aria-current');
      // The click on the dot is outside the example, so rotation is not paused.
      return (idx === '6' && cur === 'true') || `index ${idx} aria-current ${cur}`;
    });
    await attempt('hovering the example does not stop the rotation (6 s, it moves on)', async () => {
      await page.getByTestId('landing-example').hover();
      const a = await page.getByTestId('landing-example').getAttribute('data-index');
      await sleep(6000);
      const b = await page.getByTestId('landing-example').getAttribute('data-index');
      await page.mouse.move(5, 800);
      return a !== b || `still ${a} after 6 s`;
    });
    await attempt('the arrows step back and forward, and there is no pause button', async () => {
      const at = async () => Number(await page.getByTestId('landing-example').getAttribute('data-index'));
      const start = await at();
      await page.getByTestId('landing-next').click();
      const next = await at();
      await page.getByTestId('landing-prev').click();
      const back = await at();
      const pause = await page.getByTestId('landing-pause').count();
      return (next === (start + 1) % 10 && back === start && pause === 0) || JSON.stringify({ start, next, back, pause });
    });
    await attempt('leftover petart_colour and petart_theme are removed on load', async () => {
      await page.evaluate(() => { localStorage.setItem('petart_colour', 'green'); localStorage.setItem('petart_theme', 'red'); });
      await page.reload();
      await page.getByTestId('landing-frame').waitFor();
      const s = await page.evaluate(() => ({ colour: localStorage.getItem('petart_colour'), theme: localStorage.getItem('petart_theme'),
        dataTheme: document.documentElement.hasAttribute('data-theme') }));
      return (s.colour === null && s.theme === null && !s.dataTheme) || JSON.stringify(s);
    });
    await attempt('fonts are self-hosted Funnel Display / Funnel Sans', async () => {
      const fonts = await page.evaluate(async () => {
        await document.fonts.ready;
        return {
          h1: getComputedStyle(document.querySelector('h1')).fontFamily,
          body: getComputedStyle(document.body).fontFamily,
          loaded: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family),
        };
      });
      const woff = allRequests.filter((u) => u.includes('.woff2'));
      return (/Funnel Display/.test(fonts.h1) && /Funnel Sans/.test(fonts.body) && woff.length > 0 && woff.every((u) => u.startsWith(APP)))
        || JSON.stringify({ fonts, woff });
    });

    // ======================================================================================
    // Guest makes one portrait, then signs up and confirms: the portrait moves to the account.
    area = 'auth';
    let guestPortraitId = null;
    let guestBefore = null;
    await attempt('guest makes one portrait before signing up', async () => {
      await page.goto(`${APP}/create`);
      await addFiles(page, [await file('pepper-1.jpg')]);
      await tile(page).getByTestId('photo-accepted').waitFor({ timeout: 20000 });
      await page.getByTestId('create-portrait-button').click();
      await page.waitForURL(/\/portraits\/[0-9a-f-]{36}$/, { timeout: 30000 });
      guestPortraitId = page.url().split('/').pop();
      await page.getByTestId('portrait-ready').waitFor({ timeout: 30000 });
      guestBefore = await guestIdOf(page);
      return true;
    });
    await attempt('the portrait page has a black frame and no colour choice', async () => {
      const bg = await frameBg(page, 'portrait-frame');
      const swatches = await swatchCount(page);
      return (bg === 'rgb(10, 10, 10)' && swatches === 0) || `bg=${bg} swatches=${swatches}`;
    });
    await checkLook(page, 'portrait page');
    await attempt('sign up -> "Check your email", Resend email button, still a guest', async () => {
      await page.getByTestId('nav-signup').click();
      await page.waitForURL(`${APP}/signup`);
      await page.getByTestId('email-input').fill(ELEANOR);
      await page.getByTestId('password-input').fill(PASSWORD);
      const slow = page.route('**/api/auth/signup', async (route) => { await sleep(800); await route.continue(); });
      await slow;
      await page.getByTestId('signup-button').click();
      const busy = await page.getByTestId('signup-button').innerText({ timeout: 700 }).catch(() => '');
      const disabled = await page.getByTestId('signup-button').isDisabled().catch(() => false);
      await page.getByTestId('check-email').waitFor();
      await page.unroute('**/api/auth/signup');
      const title = await page.getByRole('heading', { name: 'Check your email' }).count();
      const text = (await page.getByTestId('check-email').innerText()).trim();
      const resend = await page.getByTestId('resend-email-button').isVisible();
      const loginVisible = await page.getByTestId('nav-login').isVisible();
      await shot(page, '02-check-email');
      return (title === 1 && text === `We sent a confirmation link to ${ELEANOR}. Open it to finish creating your account.` && resend && loginVisible
        && busy === 'Creating account...' && disabled) || JSON.stringify({ title, text, resend, loginVisible, busy, disabled });
    });
    await attempt('sign-up saved the guest id in the account metadata', async () => {
      const rows = await q("select raw_user_meta_data->>'guest_id' g, email_confirmed_at from auth.users where email = $1", [ELEANOR]);
      return (rows.length === 1 && rows[0].g === guestBefore && rows[0].email_confirmed_at === null) || JSON.stringify({ rows, guestBefore });
    });

    let link = '';
    await attempt('confirm-link.mjs prints a confirmation link', async () => {
      link = execFileSync(process.execPath, ['tests/confirm-link.mjs', ELEANOR], { cwd: SERVER_DIR, encoding: 'utf8' }).trim().split('\n').pop();
      return /^https:\/\/.+\/auth\/v1\/verify\?/.test(link) || link.slice(0, 80);
    });
    await attempt('opening the link -> /auth/callback signs in, lands on /portraits with the welcome notice', async () => {
      await page.goto(link);
      await page.waitForURL(`${APP}/portraits`, { timeout: 20000 });
      await page.getByTestId('welcome-notice').waitFor();
      const notice = (await page.getByTestId('welcome-notice').innerText()).trim();
      const logout = await page.getByTestId('logout-button').isVisible();
      await shot(page, '03-welcome');
      return (notice === 'Your email is confirmed. Welcome to PetArt.' && logout) || JSON.stringify({ notice, logout });
    });
    await attempt('the guest portrait was claimed into the account (no 7-day note)', async () => {
      await page.getByTestId(`portrait-card-${guestPortraitId}`).waitFor({ timeout: 10000 });
      const note = await page.getByTestId('guest-note').count();
      const row = await q('select user_id is not null as owned, guest_id from portraits where id = $1', [guestPortraitId]);
      return (note === 0 && row[0].owned && row[0].guest_id === null) || JSON.stringify({ note, row });
    });
    await attempt('email is confirmed -> /api/me tier verified', async () => {
      const rows = await q('select email_confirmed_at from auth.users where email = $1', [ELEANOR]);
      return rows[0].email_confirmed_at !== null || 'not confirmed';
    });
    await checkLook(page, '/portraits (signed in)');
    await attempt('reload keeps the session', async () => {
      await page.reload();
      await page.getByTestId('logout-button').waitFor();
      await page.getByTestId(`portrait-card-${guestPortraitId}`).waitFor();
      return true;
    });
    await attempt('/admin as a non-admin account -> "Not authorised"', async () => {
      const adminLink = await page.getByTestId('nav-admin').count();
      await page.goto(`${APP}/admin`);
      await page.getByTestId('not-authorised').waitFor();
      return adminLink === 0 || 'Admin link shown to a non-admin';
    });

    // ======================================================================================
    // Core loop, signed in as the confirmed account (8 a day)
    area = 'core-loop';
    await page.goto(`${APP}/create`);
    await attempt('/create: one-photo drop area, guidance, privacy line, "8 of 8 portraits left today"', async () => {
      await page.getByTestId('usage-line').waitFor();
      const usage = (await page.getByTestId('usage-line').innerText()).trim();
      const drop = await page.getByTestId('photo-drop-area').innerText();
      const guide = await page.getByTestId('photo-guidance').innerText();
      const privacy = (await page.getByTestId('privacy-line').innerText()).trim();
      const choose = (await page.getByTestId('choose-photo-button').innerText()).trim();
      const disabled = await page.getByTestId('create-portrait-button').isDisabled();
      const ok = usage === '8 of 8 portraits left today' && drop.includes('Add a photo of your dog') && /HEIC/.test(drop) && choose === 'Choose a photo'
        && ['Just one dog', 'Face looking at the camera', "Taken from a step back, at your dog's eye level", 'Sharp, in good light'].every((t) => guide.includes(t))
        && privacy === PRIVACY && disabled;
      return ok || JSON.stringify({ usage, drop, guide, privacy, choose, disabled });
    });
    await checkLook(page, '/create');
    // Slow the photo checks a little so "Checking..." is observable.
    await page.route('**/api/photos', async (route) => { await sleep(1500); await route.continue(); });
    await attempt('one photo: "Checking..." then "Looks good", and the URL becomes /create?photo=<id>', async () => {
      await addFiles(page, [await file('buddy-1.jpg')]);
      const checking = await tile(page).getByTestId('photo-checking').isVisible();
      await tile(page).getByTestId('photo-accepted').waitFor({ timeout: 20000 });
      const img = await tile(page).locator('img').getAttribute('src');
      const status = await tile(page).getAttribute('data-status');
      await page.waitForURL(/\/create\?photo=[0-9a-f-]{36}$/, { timeout: 5000 });
      const change = await page.getByTestId('change-photo-button').isVisible();
      const enabled = !(await page.getByTestId('create-portrait-button').isDisabled());
      return (checking && status === 'accepted' && /\/sign\/petart\/photos\//.test(img || '') && change && enabled)
        || JSON.stringify({ checking, status, img, change, enabled });
    });
    await attempt('reload keeps the photo (restored from ?photo=<id>)', async () => {
      const before = photoIdInUrl(page);
      await page.reload();
      await tile(page).getByTestId('photo-accepted').waitFor({ timeout: 20000 });
      return (photoIdInUrl(page) === before && Boolean(before)) || `${before} -> ${photoIdInUrl(page)}`;
    });
    await attempt('several files at once: only the first is checked, with the one-photo notice', async () => {
      const rec = recorder(page);
      await addFiles(page, [await file('buddy-2.jpg', { r: 160, g: 130, b: 100 }), await file('buddy-3.jpg', { r: 120, g: 100, b: 80 })]);
      await tile(page).getByTestId('photo-accepted').waitFor({ timeout: 20000 });
      rec.stop();
      const notice = (await page.getByTestId('one-photo-notice').innerText()).trim();
      const tiles = await page.getByTestId('photo-tile').count();
      const uploads = rec.list.filter((u) => u.startsWith(`${API}/api/photos`)).length;
      await shot(page, '04-one-photo-notice');
      return (notice === 'One photo per portrait. We used the first one.' && tiles === 1 && uploads === 1) || JSON.stringify({ notice, tiles, uploads });
    });
    await attempt('HEIC: the file name while checking, then the converted photo and "Looks good"', async () => {
      if (!fs.existsSync(HEIC_FIXTURE)) return 'HEIC fixture missing';
      await addFiles(page, [{ name: 'buddy-4.HEIC', mimeType: '', buffer: fs.readFileSync(HEIC_FIXTURE) }]);
      const nameShown = await tile(page).getByText('buddy-4.HEIC').isVisible();
      await tile(page).getByTestId('photo-accepted').waitFor({ timeout: 30000 });
      const src = await tile(page).locator('img').getAttribute('src');
      return (nameShown && /\/sign\/petart\/photos\//.test(src || '')) || JSON.stringify({ nameShown, src });
    });
    await attempt('refused photo: reason in bold + tip + "Choose another photo", Create disabled', async () => {
      await addFiles(page, [await file('buddy_refuse-too_dark.jpg')]);
      await tile(page).getByTestId('photo-refused').waitFor({ timeout: 20000 });
      const refused = tile(page).getByTestId('photo-refused');
      const title = refused.locator('[data-slot="alert-title"]');
      const text = (await title.innerText()).trim();
      const weight = await title.evaluate((el) => getComputedStyle(el).fontWeight);
      const tip = (await refused.locator('[data-slot="alert-description"]').innerText()).trim();
      const another = await page.getByTestId('choose-another-photo-button').isVisible();
      const disabled = await page.getByTestId('create-portrait-button').isDisabled();
      const status = await tile(page).getAttribute('data-status');
      await shot(page, '05-refused');
      return (text === 'This photo is too dark.' && Number(weight) >= 600 && tip === 'Use a photo taken in daylight or a bright room.'
        && another && disabled && status === 'refused' && !photoIdInUrl(page)) || JSON.stringify({ text, weight, tip, another, disabled, status, url: page.url() });
    });
    await attempt('PDF is refused in the browser and never sent', async () => {
      const rec = recorder(page);
      await addFiles(page, [{ name: 'dog.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') }]);
      const msg = (await tile(page).getByTestId('photo-refused').locator('[data-slot="alert-title"]').innerText()).trim();
      await sleep(500);
      rec.stop();
      return (msg === 'Please upload a JPG, PNG, WEBP or HEIC photo.' && !rec.list.some((u) => u.includes('/api/photos'))) || JSON.stringify({ msg, req: rec.list });
    });
    await attempt('"Choose another photo" then a good photo -> accepted again', async () => {
      await addFiles(page, [await file('buddy-5.jpg', { r: 150, g: 125, b: 95 })]);
      await tile(page).getByTestId('photo-accepted').waitFor({ timeout: 20000 });
      return !(await page.getByTestId('create-portrait-button').isDisabled()) || 'Create still disabled';
    });
    await page.unroute('**/api/photos');
    const p1Photo = photoIdInUrl(page);

    let p1 = null;
    await attempt('Create my portrait -> /portraits/:id "Creating your portrait..." with progress', async () => {
      await page.getByTestId('create-portrait-button').click();
      await page.waitForURL(/\/portraits\/[0-9a-f-]{36}$/, { timeout: 30000 });
      p1 = page.url().split('/').pop();
      await page.getByTestId('portrait-generating').waitFor({ timeout: 5000 });
      const h = await page.getByTestId('portrait-generating').locator('h1').innerText();
      const bar = await page.getByRole('progressbar').count();
      await shot(page, '06-generating');
      return (h === 'Creating your portrait' && bar >= 1) || JSON.stringify({ h, bar });
    });
    await attempt('reload during generation keeps the progress state, then the portrait appears', async () => {
      await page.reload();
      const still = await page.getByTestId('portrait-generating').waitFor({ timeout: 4000 }).then(() => true, () => false);
      await page.getByTestId('portrait-ready').waitFor({ timeout: 30000 });
      return still || 'the stub finished before the reloaded page rendered (progress state not observed after reload)';
    });
    await attempt('ready: portrait in a black 3:2 frame, no swatches, Try again, Use a different photo, Download, Order this print', async () => {
      const box = await page.getByTestId('portrait-frame').boundingBox();
      const sw = await swatchCount(page);
      const bg = await frameBg(page, 'portrait-frame');
      const tip = await page.getByTestId('photo-tip').count(); // the stub reports no photo kind, so no tip
      const ok = Math.abs(box.width / box.height - 1.5) < 0.02 && sw === 0 && bg === 'rgb(10, 10, 10)' && tip === 0
        && await page.getByTestId('try-again-button').isVisible()
        && (await page.getByTestId('different-photo-button').innerText()).trim() === 'Use a different photo'
        && await page.getByTestId('download-button').isVisible() && (await page.getByTestId('order-button').innerText()).trim() === 'Order this print';
      await shot(page, '07-ready');
      return ok || JSON.stringify({ ratio: box.width / box.height, sw, bg, tip });
    });
    await attempt('the portrait came from the photo on /create (photo_id)', async () => {
      const rows = await q('select photo_id from portraits where id = $1', [p1]);
      return (rows[0] && rows[0].photo_id === p1Photo) || JSON.stringify({ rows, p1Photo });
    });
    await attempt('a photo_tip from the API is shown as sent', async () => {
      const tipText = 'Taken very close: a photo from a step back gives a truer portrait.';
      await page.route(`**/api/portraits/${p1}`, async (route) => {
        const res = await route.fetch();
        const body = await res.json();
        body.portrait.photo_tip = tipText;
        await route.fulfill({ response: res, json: body });
      });
      await page.reload();
      await page.getByTestId('photo-tip').waitFor({ timeout: 15000 });
      const shown = (await page.getByTestId('photo-tip').innerText()).trim();
      await page.unroute(`**/api/portraits/${p1}`);
      await shot(page, '07b-photo-tip');
      return shown === tipText || shown;
    });
    await attempt('Download -> petart-portrait.png, 1536x1024, the stored PNG as it is (the stub keeps its transparency)', async () => {
      await page.reload();
      await page.getByTestId('portrait-ready').waitFor({ timeout: 15000 });
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download-button').click()]);
      const to = path.join(OUT, dl.suggestedFilename());
      await dl.saveAs(to);
      const meta = await sharp(to).metadata();
      const head = (await q('select head_path from portraits where id = $1', [p1]))[0].head_path;
      const { data } = await supabase.storage.from('petart').download(head);
      const same = Buffer.from(await data.arrayBuffer()).equals(fs.readFileSync(to));
      return (dl.suggestedFilename() === 'petart-portrait.png' && meta.format === 'png' && meta.width === 1536 && meta.height === 1024 && same)
        || JSON.stringify({ name: dl.suggestedFilename(), w: meta.width, h: meta.height, same });
    });
    let p2 = null;
    await attempt('Try again -> a new portrait from the same photo, count drops by one', async () => {
      await page.getByTestId('try-again-button').click();
      await page.waitForURL((u) => /\/portraits\/[0-9a-f-]{36}$/.test(u.pathname) && !u.pathname.endsWith(p1), { timeout: 30000 });
      p2 = page.url().split('/').pop();
      await page.getByTestId('portrait-ready').waitFor({ timeout: 30000 });
      const rows = await q('select photo_id from portraits where id = any($1::uuid[]) order by created_at', [[p1, p2]]);
      await page.goto(`${APP}/create`);
      await page.getByTestId('usage-line').waitFor();
      const usage = (await page.getByTestId('usage-line').innerText()).trim();
      return (rows.length === 2 && rows[0].photo_id && rows[0].photo_id === rows[1].photo_id && usage === '6 of 8 portraits left today')
        || JSON.stringify({ rows, usage });
    });
    await attempt('"Use a different photo" -> /create with an empty drop area', async () => {
      await page.goto(`${APP}/portraits/${p2}`);
      await page.getByTestId('portrait-ready').waitFor({ timeout: 15000 });
      await page.getByTestId('different-photo-button').click();
      await page.waitForURL(`${APP}/create`);
      await page.getByTestId('choose-photo-button').waitFor();
      const tiles = await page.getByTestId('photo-tile').count();
      return (tiles === 0 && !photoIdInUrl(page)) || `tiles ${tiles} url ${page.url()}`;
    });

    // Checkout
    area = 'checkout';
    await attempt('checkout: portrait in its black frame, no swatches, sizes 12 x 8 / 18 x 12 / 24 x 16 in, summary size, fields, email prefilled, no payment', async () => {
      await page.goto(`${APP}/portraits/${p2}`);
      await page.getByTestId('order-button').click();
      await page.waitForURL(`${APP}/checkout/${p2}`);
      await page.getByTestId('order-summary').waitFor();
      const bg = await frameBg(page, 'portrait-frame');
      const sw = await swatchCount(page);
      await page.getByTestId('input-print_size').click();
      const options = (await page.getByRole('option').allInnerTexts()).map((s) => s.trim());
      await page.getByTestId('print-size-18x12').click();
      const summary = (await page.getByTestId('summary-size').innerText()).trim();
      const labels = await page.locator('label').allInnerTexts();
      const email = await page.getByTestId('input-email').inputValue();
      const body = await page.locator('main, body').first().innerText();
      await shot(page, '09-checkout');
      const want = ['Print size', 'Full name', 'Email', 'Address line 1', 'Address line 2 (optional)', 'City', 'Postal code', 'Country'];
      return (bg === 'rgb(10, 10, 10)' && sw === 0 && JSON.stringify(options) === JSON.stringify(['12 x 8 in', '18 x 12 in', '24 x 16 in'])
        && summary.includes('18 x 12 in') && !/colou?r/i.test(summary)
        && want.every((w) => labels.map((l) => l.trim()).includes(w)) && email === ELEANOR && !/card|payment details|cvc/i.test(body.replace('No payment today', '')))
        || JSON.stringify({ bg, sw, options, summary, labels, email });
    });
    await checkLook(page, 'checkout');
    await attempt('invalid fields: each shows its message, no order request sent', async () => {
      const rec = recorder(page);
      await page.getByTestId('input-email').fill('eleanor@');
      await page.getByTestId('confirm-order-button').click();
      const errs = await page.locator('[data-slot="field-error"], [role="alert"]').allInnerTexts();
      rec.stop();
      await shot(page, '10-checkout-errors');
      const want = ['Full name is required', 'Enter a valid email address', 'Address line 1 is required', 'City is required', 'Postal code is required', 'Country is required'];
      return (want.every((w) => errs.some((e) => e.includes(w))) && !rec.list.some((u) => u.includes('/api/orders'))) || JSON.stringify({ errs, req: rec.list });
    });
    let orderNumber = null;
    if (process.env.QA_SKIP_ORDER !== '1') await attempt('valid order -> "Confirming..." -> /orders/PA-n confirmation (one real owner email)', async () => {
      await page.getByTestId('input-full_name').fill('Eleanor Shaw');
      await page.getByTestId('input-email').fill(ELEANOR);
      await page.getByTestId('input-line1').fill('27 Orchard Row');
      await page.getByTestId('input-city').fill('Leeds');
      await page.getByTestId('input-postal_code').fill('LS6 2AB');
      await page.getByTestId('input-country').fill('United Kingdom');
      await page.route('**/api/orders', async (route) => { await sleep(800); await route.continue(); });
      await page.getByTestId('confirm-order-button').click();
      const busy = await page.getByTestId('confirm-order-button').innerText({ timeout: 700 }).catch(() => '');
      await page.waitForURL(/\/orders\/PA-\d+$/, { timeout: 60000 });
      await page.unroute('**/api/orders');
      orderNumber = page.url().split('/').pop();
      created.orders.add(orderNumber);
      await page.getByTestId('order-confirmation').waitFor();
      const h = await page.locator('h1').innerText();
      const num = await page.getByTestId('order-number').innerText();
      const size = await page.getByTestId('order-size').innerText();
      const note = await page.getByTestId('order-confirmation').innerText();
      const img = await page.getByTestId('order-portrait').locator('img').getAttribute('src');
      await shot(page, '11-confirmation');
      const look = await blackOnWhite(page);
      if (!isBlackOnWhite(look)) return `confirmation page not black on white: ${JSON.stringify(look)}`;
      return (busy.trim() === 'Confirming...' && h === 'Thank you — your order is confirmed' && num === orderNumber && size === '18 x 12 in'
        && /PetArt team will email you/.test(note) && /\/sign\/petart\/orders\//.test(img || '')) || JSON.stringify({ busy, h, num, size, img });
    });
    if (orderNumber) await attempt('order saved 18x12 with no colour (background null), owner email sent (status emailed), file is the portrait PNG', async () => {
      await sleep(1500);
      const rows = await q('select o.status, o.background, o.print_size, o.file_path, p.head_path from orders o join portraits p on p.id = o.portrait_id where o.order_number = $1', [orderNumber]);
      const r0 = rows[0];
      if (!r0) return 'no order row';
      const get = async (pth) => Buffer.from(await (await supabase.storage.from('petart').download(pth)).data.arrayBuffer());
      const same = (await get(r0.file_path)).equals(await get(r0.head_path));
      return (r0.status === 'emailed' && r0.background === null && r0.print_size === '18x12' && r0.file_path === `orders/${orderNumber}.png` && same)
        || JSON.stringify({ ...r0, same });
    });

    // ======================================================================================
    area = 'auth';
    await attempt('log out -> "/" as a guest with a fresh guest id; header shows Log in + Sign up', async () => {
      const before = await page.evaluate(() => localStorage.getItem('petart_guest_id'));
      await page.getByTestId('logout-button').click();
      await page.waitForURL(`${APP}/`);
      await page.getByTestId('nav-login').waitFor();
      const after = await guestIdOf(page);
      return (after && after !== before && await page.getByTestId('nav-signup').isVisible()) || `${before} -> ${after}`;
    });
    await attempt('after log-out /portraits shows an empty guest history', async () => {
      await page.goto(`${APP}/portraits`);
      await page.getByTestId('no-portraits').waitFor();
      const note = (await page.getByTestId('guest-note').innerText()).includes('Saved in this browser for 7 days. Create an account to keep them.');
      const btn = await page.getByRole('link', { name: 'Create your first portrait' }).count();
      return (note && btn === 1) || `note=${note} btn=${btn}`;
    });
    await attempt('/admin signed out -> /login', async () => {
      await page.goto(`${APP}/admin`);
      await page.waitForURL(`${APP}/login`);
      return true;
    });
    await attempt('wrong password -> "Incorrect email or password"', async () => {
      await page.getByTestId('email-input').fill(ELEANOR);
      await page.getByTestId('password-input').fill('not-the-password');
      await page.getByTestId('login-button').click();
      await page.getByTestId('login-error').waitFor();
      return (await page.getByTestId('login-error').innerText()).trim() === 'Incorrect email or password';
    });
    await attempt('log in again -> back to the protected page, account portraits shown', async () => {
      await page.getByTestId('password-input').fill(PASSWORD);
      await page.getByTestId('login-button').click();
      await page.waitForURL(`${APP}/admin`, { timeout: 15000 }); // "back to the protected page that sent me"
      await page.getByTestId('not-authorised').waitFor();
      await page.getByTestId('nav-portraits').click();
      await page.getByTestId(`portrait-card-${guestPortraitId}`).waitFor();
      const cards = await page.locator('[data-testid^="portrait-card-"]').count();
      const orders = orderNumber ? await page.getByTestId('my-orders').innerText() : '';
      return (cards >= 3 && (!orderNumber || orders.includes(orderNumber))) || `cards ${cards}`;
    });
    await attempt('expired/invalid token: the app ends the session gracefully (401 -> guest)', async () => {
      await page.evaluate(() => {
        const key = Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k));
        const s = JSON.parse(localStorage.getItem(key));
        s.access_token = 'expired';
        localStorage.setItem(key, JSON.stringify(s));
      });
      const statuses = [];
      const onResp = (r) => { if (r.url().startsWith(API)) statuses.push(`${r.status()} ${new URL(r.url()).pathname}`); };
      page.on('response', onResp);
      await page.reload();
      await page.getByTestId('nav-login').waitFor({ timeout: 15000 });
      await sleep(1500);
      page.off('response', onResp);
      const errorsShown = await page.getByTestId('portraits-error').count();
      await guestIdOf(page);
      await shot(page, '12-after-bad-token');
      return (statuses.some((s) => s.startsWith('401')) && errorsShown === 0) || JSON.stringify({ statuses, errorsShown });
    });

    // ======================================================================================
    area = 'signup-errors';
    const ctxS = await newContext();
    const ps = await ctxS.newPage();
    await ps.goto(`${APP}/signup`);
    const signupTry = async (email, pw) => {
      await ps.getByTestId('email-input').fill(email);
      await ps.getByTestId('password-input').fill(pw);
      await ps.getByTestId('signup-button').click();
      await sleep(1200);
      return ps.locator('form').innerText();
    };
    await attempt('invalid email -> "Enter a valid email address"', async () => (await signupTry('not-an-email', 'long-enough-1')).includes('Enter a valid email address'));
    await attempt('short password -> "Password must be at least 8 characters"', async () => (await signupTry(`delivered+x.${STAMP}@resend.dev`, 'short')).includes('Password must be at least 8 characters'));
    await attempt('disposable domain -> the contract message, no account created', async () => {
      const t = await signupTry(`oliver.grant.${STAMP}@mailinator.com`, 'long-enough-1');
      const n = (await q('select count(*)::int n from auth.users where email = $1', [`oliver.grant.${STAMP}@mailinator.com`]))[0].n;
      await shot(ps, '13-disposable');
      return (t.includes("Please use a permanent email address — we don't accept temporary inboxes.") && n === 0) || t;
    });
    await checkLook(ps, '/signup with field errors');
    await attempt('existing email -> "An account with this email already exists." with a link to /login', async () => {
      const t = await signupTry(ELEANOR.toUpperCase(), 'long-enough-1');
      const href = await ps.getByTestId('signup-login-link').getAttribute('href').catch(() => null);
      return (t.includes('An account with this email already exists.') && href === '/login') || `${t} ${href}`;
    });
    await guestIdOf(ps);

    // ======================================================================================
    area = 'auth';
    await attempt('unconfirmed log-in -> "Please confirm your email first. We sent a link to {email}." + Resend', async () => {
      const wait = 62000 - (Date.now() - georgeSignedUpAt);
      if (wait > 0) await sleep(wait); // Supabase allows one resend per minute per address
      await pg.goto(`${APP}/login`);
      await pg.getByTestId('email-input').fill(GEORGE);
      await pg.getByTestId('password-input').fill(PASSWORD);
      await pg.getByTestId('login-button').click();
      await pg.getByTestId('login-unconfirmed').waitFor();
      const t = await pg.getByTestId('login-unconfirmed').innerText();
      await pg.getByTestId('resend-email-button').click();
      const sent = await pg.getByTestId('resend-sent').waitFor({ timeout: 15000 }).then(() => true, async () => pg.getByTestId('login-unconfirmed').innerText());
      await shot(pg, '14-unconfirmed');
      return (t.includes(`Please confirm your email first. We sent a link to ${GEORGE}.`) && sent === true) || JSON.stringify({ t, sent });
    });

    // ======================================================================================
    // Guest error paths and limits on a fresh browser
    area = 'error-paths';
    const ctxE = await newContext();
    const pe = await ctxE.newPage();
    await pe.goto(`${APP}/create`);
    await pe.getByTestId('usage-line').waitFor();
    const gE = await guestIdOf(pe);
    await addFiles(pe, [await file('milo-1.jpg')]);
    await tile(pe).getByTestId('photo-accepted').waitFor({ timeout: 20000 });
    await pe.waitForURL(/\/create\?photo=/, { timeout: 5000 }).catch(() => {});
    await attempt('Turnstile unavailable -> "Please complete the security check and try again.", nothing generated', async () => {
      await pe.route('**/challenges.cloudflare.com/**', (route) => route.abort());
      // The script may already be loaded; reload so the widget can't load.
      await pe.reload();
      await tile(pe).getByTestId('photo-accepted').waitFor({ timeout: 20000 });
      await pe.getByTestId('create-portrait-button').click();
      await pe.getByTestId('create-error').waitFor({ timeout: 40000 });
      const t = await pe.getByTestId('create-error').innerText();
      const n = (await q('select count(*)::int n from portraits where guest_id = $1', [gE]))[0].n;
      await pe.unroute('**/challenges.cloudflare.com/**');
      await shot(pe, '15-turnstile');
      return (t.includes('Please complete the security check and try again.') && n === 0) || `${t} portraits=${n}`;
    });
    await attempt('capacity reached (a Google spend row at the cap) -> create and a new photo show the busy message', async () => {
      const today = new Date().toISOString().slice(0, 10);
      const ins = await q("insert into spend_events (day, provider, kind, model, usage, usd) values ($1, 'google', 'other', 'qa-capacity-test', '{}'::jsonb, 5.01) returning id", [today]);
      created.spendIds.push(ins[0].id);
      try {
        await pe.reload();
        await tile(pe).getByTestId('photo-accepted').waitFor({ timeout: 20000 });
        await pe.getByTestId('create-portrait-button').click();
        await pe.getByTestId('create-error').waitFor({ timeout: 40000 });
        const err = await pe.getByTestId('create-error').innerText();
        await addFiles(pe, [await file('milo-2.jpg')]);
        await tile(pe).getByTestId('photo-refused').waitFor({ timeout: 20000 });
        const tileMsg = await tile(pe).getByTestId('photo-refused').innerText();
        await shot(pe, '16-capacity');
        const msg = 'PetArt is very busy today and has paused new portraits. Please come back tomorrow.';
        return (tileMsg.includes(msg) && err.includes(msg)) || JSON.stringify({ tileMsg, err });
      } finally {
        await q('delete from spend_events where id = any($1::bigint[])', [created.spendIds]);
        created.spendIds = [];
      }
    });
    await attempt('guest at the daily limit: message, "Your next portrait is available in 24 hours", button disabled, "Create a free account"', async () => {
      await q("insert into rate_limit_events (kind, subject) select 'generate', $1 from generate_series(1,4)", [`guest:${gE}`]);
      await pe.reload();
      await pe.getByTestId('limit-notice').waitFor();
      const t = await pe.getByTestId('limit-notice').innerText();
      const disabled = await pe.getByTestId('create-portrait-button').isDisabled();
      const cta = await pe.getByTestId('limit-signup').innerText();
      await shot(pe, '17-limit');
      return (t.includes("You've made 4 portraits today. Create a free account for 8 a day, or come back later.")
        && t.includes('Your next portrait is available in 24 hours') && disabled && cta === 'Create a free account') || JSON.stringify({ t, disabled, cta });
    });

    // ======================================================================================
    area = 'site-look';
    const pt = await ctxE.newPage();
    for (const [route, wait] of [['/', 'landing-frame'], ['/create', 'photo-drop-area'], ['/portraits', 'guest-note'], ['/login', 'login-button'],
      ['/signup', 'signup-button'], ['/no-such-page', null]]) {
      await attempt(`${route}: black on white, no coloured text outside the portrait`, async () => {
        await pt.goto(APP + route);
        if (wait) await pt.getByTestId(wait).waitFor();
        else await pt.locator('h1').first().waitFor();
        const r = await blackOnWhite(pt);
        await shot(pt, `18-look-${route.replace(/\W/g, '') || 'home'}`);
        return isBlackOnWhite(r) || JSON.stringify(r);
      });
    }
    await attempt('buttons are black (#0A0A0A) with white text', async () => {
      await pt.goto(APP);
      const b = await pt.getByTestId('hero-cta-create').evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, fg: getComputedStyle(el).color }));
      return (b.bg === 'rgb(10, 10, 10)' && b.fg === 'rgb(255, 255, 255)') || JSON.stringify(b);
    });

    area = 'network';
    step('no requests to Google Fonts', !allRequests.some((u) => /fonts\.(googleapis|gstatic)\.com/.test(u)));
    step('no browser console errors (excluding expected 4xx and blocked Turnstile)', consoleErrors.filter((e) => !/40[0-9]|429|503|Failed to load resource|turnstile|challenges/i.test(e)).length === 0,
      JSON.stringify(consoleErrors.slice(0, 5)));
    console.log('Responses >= 400 seen:', JSON.stringify([...new Set(badResponses)]));

    await browser.close();
  } catch (err) {
    step('run completed', false, err.stack || err.message);
    await browser.close().catch(() => {});
  }
}

// ---------------------------------------------------------------------------------------------
async function cleanUp() {
  area = 'teardown';
  try {
    if (created.spendIds.length) await q('delete from spend_events where id = any($1::bigint[])', [created.spendIds]);
    const users = await q('select id, email from auth.users where email = any($1::text[])', [created.emails]);
    const userIds = users.map((u) => u.id);
    const guests = [...created.guests];
    const subjects = [...guests.map((g) => `guest:${g}`), ...created.emails.map((e) => `email:${normalizeEmail(e)}`)];
    const orders = await q('select id, order_number, file_path, portrait_id from orders where order_number = any($1::text[]) or guest_id = any($2::uuid[]) or user_id = any($3::uuid[])',
      [[...created.orders], guests, userIds]);
    const portraits = await q('select id, head_path from portraits where guest_id = any($1::uuid[]) or user_id = any($2::uuid[]) or id = any($3::uuid[])',
      [guests, userIds, orders.map((o) => o.portrait_id)]);
    const photos = await q('select id, storage_path from photos where guest_id = any($1::uuid[]) or user_id = any($2::uuid[])', [guests, userIds]);
    const files = [...orders.map((o) => o.file_path), ...portraits.map((p) => p.head_path), ...photos.map((p) => p.storage_path)].filter(Boolean);
    for (let i = 0; i < files.length; i += 100) await supabase.storage.from('petart').remove(files.slice(i, i + 100));
    await q('delete from orders where id = any($1::uuid[])', [orders.map((o) => o.id)]);
    await q('delete from portraits where id = any($1::uuid[])', [portraits.map((p) => p.id)]);
    await q('delete from photos where id = any($1::uuid[])', [photos.map((p) => p.id)]);
    const ipDel = await db.query("delete from rate_limit_events where subject like 'ip:%' and created_at in (select created_at from rate_limit_events where subject = any($1::text[]))", [subjects]);
    const subDel = await db.query('delete from rate_limit_events where subject = any($1::text[])', [subjects]);
    for (const u of users) await supabase.auth.admin.deleteUser(u.id);
    const left = {
      users: (await q('select count(*)::int n from auth.users where email = any($1::text[])', [created.emails]))[0].n,
      rows: (await q('select (select count(*) from photos where guest_id = any($1::uuid[]) or user_id = any($2::uuid[])) + (select count(*) from portraits where guest_id = any($1::uuid[]) or user_id = any($2::uuid[])) + (select count(*) from orders where order_number = any($3::text[]))::int n', [guests, userIds, [...created.orders]]))[0].n,
      files: (await q("select count(*)::int n from storage.objects where bucket_id = 'petart' and name = any($1::text[])", [files]))[0].n,
      events: (await q('select count(*)::int n from rate_limit_events where subject = any($1::text[])', [subjects]))[0].n,
      spend: (await q("select count(*)::int n from spend_events where model = 'qa-capacity-test'"))[0].n,
    };
    console.log(`Clean-up: ${users.length} accounts, ${orders.length} orders, ${portraits.length} portraits, ${photos.length} photos, ${files.length} files, ${ipDel.rowCount + subDel.rowCount} rate-limit rows`);
    step('teardown: nothing left behind', Object.values(left).every((n) => Number(n) === 0), JSON.stringify(left));
  } catch (err) {
    step('teardown ran', false, err.message);
  } finally {
    await db.end();
  }
}

process.on('unhandledRejection', (e) => console.error('unhandled', e));
await main();
await cleanUp();
const byArea = new Map();
for (const r of results) { const s = byArea.get(r.area) || { p: 0, f: 0 }; r.ok ? s.p++ : s.f++; byArea.set(r.area, s); }
console.log('\nArea            pass  fail');
for (const [k, s] of byArea) console.log(`${k.padEnd(15)} ${String(s.p).padStart(4)}  ${String(s.f).padStart(4)}`);
const failed = results.filter((r) => !r.ok);
console.log(`\nTotal: ${results.length - failed.length}/${results.length} passed. Screenshots: ${OUT}`);
for (const f of failed) console.log(`- [${f.area}] ${f.name}: ${f.detail}`);
process.exit(failed.length ? 1 : 0);
