# PetArt API (server)

Express API for PetArt v2. A customer adds one photo of their dog. The photo is converted (HEIC is fine), its capture date and lens are noted, every other bit of metadata is stripped, and it is screened. PetArt then makes one finished black-and-white portrait on black in the background, and the customer downloads it or confirms an unpaid order. Data, accounts and images live in Supabase. Google's Gemini API makes the portrait, OpenAI screens the photo, and Resend emails the owner each order.

The API contract is `docs/api-contract.md`. The server runs on **http://localhost:3001**.

## Run it

```bash
cd server
npm install
npm run migrate   # runs every file in migrations/ (001, 002, 003) and makes the private "petart" bucket; safe to repeat
npm run seed      # optional: the demo customer and the admin account (runs the migration too)
npm start         # http://localhost:3001  (check: curl localhost:3001/api/health)
npm test          # offline unit tests: no database, no network, no cost
```

`npm start` never migrates the database; run `npm run migrate` after pulling a new migration. On start it logs one line with the portrait engine (stub or real) and whether `AI_STUB` is on.

The seed prints the demo credentials. It never calls Google or OpenAI, so it costs nothing:

- Customer: `james.whitaker@petart-demo.com` / `Biscuit-Portrait-2026`
- Admin: your `ADMIN_EMAIL`. If the account didn't exist, the seed creates it and prints a one-time password.

## Setup, once

### 1. `server/.env`

Copy `server/.env.example` to `server/.env`. If `server/.env` is missing, the server copies the root `.env` when it has every required key, and otherwise stops with an error.

- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`: Project Settings -> API Keys.
- `DATABASE_URL`: Settings -> Database -> Connection string -> URI, **Session mode, port 5432**.
- `GEMINI_API_KEY`: makes the portrait. Create it at Google AI Studio (aistudio.google.com -> Get API key), on a Google Cloud project with billing switched on. It is required even with `PORTRAIT_ENGINE=stub`, so a stubbed setup can't hide a missing key.
- `OPENAI_API_KEY` (the photo check), `RESEND_API_KEY`, `ORDER_NOTIFY_EMAIL` (where orders go), `ADMIN_EMAIL` (who can open `/admin`).
- `TURNSTILE_SECRET_KEY`: the example file has Cloudflare's always-pass test secret, so everything works before real keys exist.
- Everything else is optional and listed with its default in `server/.env.example`.

**`PORTRAIT_ENGINE=stub` and `AI_STUB=true` are for development and QA only.** The first makes free placeholder portraits instead of calling Google, the second answers the photo check without OpenAI. With `AI_STUB=true`, a file named `cat_refuse-not_a_dog.jpg` is refused with that reason. Remove both settings (or set `PORTRAIT_ENGINE=real` and `AI_STUB=false`) before real customers use the site.

### 2. Supabase dashboard (done for the owner's project already)

1. Authentication -> Sign In / Providers -> Email: **Confirm email on**.
2. Authentication -> Emails -> SMTP Settings: custom SMTP through Resend. The simplest way is the Resend integration (Supabase dashboard -> Integrations -> Resend), which fills in the host, port, user and key. Sender `PetArt <noreply@contact.petart.store>` (the domain verified in Resend).
3. Authentication -> URL Configuration: Site URL `http://localhost:5173`, and add the redirect URL `http://localhost:5173/auth/callback`. Add the production versions when you deploy.
4. Authentication -> Rate Limits: raise "emails sent per hour" from the default to what you expect (for example 30). Over the limit, sign-up answers "We can't send more emails right now".
5. Authentication -> Emails -> Templates -> Confirm signup: paste the template below.

```html
<div style="font-family:Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;padding:32px 24px;color:#0A0A0A">
  <p style="font-size:22px;font-weight:700;margin:0 0 24px">PetArt</p>
  <h1 style="font-size:20px;font-weight:600;margin:0 0 12px">Confirm your email</h1>
  <p style="font-size:15px;line-height:1.5;margin:0 0 24px">
    Thanks for signing up. Confirm your email to get 8 portraits a day and keep every portrait in your account.
  </p>
  <p style="margin:0 0 24px">
    <a href="{{ .ConfirmationURL }}" style="display:inline-block;background:#0A0A0A;color:#FFFFFF;text-decoration:none;padding:12px 20px;border-radius:6px;font-size:15px">Confirm my email</a>
  </p>
  <p style="font-size:13px;line-height:1.5;color:#555;margin:0">
    If you didn't sign up for PetArt, you can ignore this email.
  </p>
</div>
```

Subject: `Confirm your PetArt account`.

### 3. Cloudflare Turnstile (when you go live)

In the Cloudflare dashboard, open Turnstile -> Add widget. Name it PetArt, add your hostnames (`localhost` for development), and choose the "Managed" mode. Put the **site key** in `client/.env` as `VITE_TURNSTILE_SITE_KEY` and the **secret key** in `server/.env` as `TURNSTILE_SECRET_KEY`. Until then the test keys (`1x00000000000000000000AA` and `1x0000000000000000000000000000000AA`) always pass.

### 4. AI spending (optional, recommended)

The server stops new photo checks and portraits for the rest of the UTC day once today's actual AI spend reaches `DAILY_SPEND_CAP_USD` (default $5). It counts both providers:

- **Google (portraits).** Each finished portrait adds what the portrait function reports (`meta.cost.usd`, about $0.19, or $0.37 with a redraw). A portrait that fails part-way is counted from the Google meter, which prices each Google call the job made at the rates in `prompts/noir-v3.js`. A running portrait holds `PORTRAIT_HOLD_USD` ($0.40) against the cap.
- **OpenAI (photo checks).** Every call is metered from its returned token usage. Prices live in `data/openai-prices.json`; update them if OpenAI changes its prices.

`/admin` shows both figures. Set a budget alert on the Google Cloud project too, as a backstop.

To cross-check against OpenAI's own figure, create an admin key (platform.openai.com -> Organization -> Admin keys) and set `OPENAI_ADMIN_KEY` (and `OPENAI_PROJECT_ID` to count one project only). The server then reads the Costs API every 10 minutes and counts whichever figure is higher. Also set a monthly budget on the OpenAI project as a backstop.

## Scripts

| Command | What it does |
| ------- | ------------ |
| `npm start` | The API on port 3001. On start it runs the clean-up and, with an admin key, the Costs API check. |
| `npm run migrate` | Applies `migrations/*.sql` in order and makes the storage bucket. Safe to repeat. |
| `npm run seed` | Demo customer and admin account. |
| `npm run cleanup` | Deletes guest photos and portraits older than 7 days (unless ordered), fails portraits stuck "generating", deletes old rate-limit rows. Also runs every 6 hours. |
| `npm test` | Offline unit tests (photo tips, the Google meter, the spend rule, the portrait job's cost row, validation, intake). No database, no network. |
| `npm run landing-examples` | Prints the plan for the landing examples (one photo per test dog in `qa-fixtures/dogs/`) and the expected Google cost, and writes nothing. With `-- --yes` it makes them into `client/src/assets/examples/` (free placeholders with `PORTRAIT_ENGINE=stub`, real portraits on Google with `PORTRAIT_ENGINE=real`) and prints each portrait's cost. `--dogs C,D` remakes only those; `--photo D=IMG_6407` picks another photo for one dog. |
| `npm run update-disposable` | Refreshes `data/disposable-email-domains.txt` from the CC0 list on GitHub. |
| `node tests/confirm-link.mjs <email>` | Prints a confirmation link for an account that signed up, so QA can confirm it without an inbox. |
| `node tests/filter/download-fixtures.mjs` | Downloads the openly licensed filter test set into `qa-fixtures/filter/` and lists it in `tests/filter/manifest.json`. Free. |
| `node tests/filter/evaluate.mjs` | Runs the real photo check over the test sets. Prints the cost first and needs `--yes` to spend it. |

## How it fits together

- `index.js`: loads the environment, installs the OpenAI and Google meters, then sets up CORS for `CLIENT_URL`, the routes and the error handler.
- `routes/`: `auth` (sign-up), `me` (account, claim, usage, health), `photos`, `portraits`, `orders`, `admin`.
- `lib/auth.js`: verifies Supabase tokens against the project JWKS; works out the caller's tier.
- `lib/photoIntake.js`, `lib/photoCheck.js`, `lib/refusals.js`: file checks, the capture date and lens (`photoFacts`), the vision check, and the fixed refusal messages.
- `lib/portraitValidation.js`, `lib/turnstile.js`, `lib/rateLimit.js`: the checks before a portrait starts.
- `lib/portraitEngine.js`: the only file that calls the portrait session's generator (`lib/generate.js`, recipe `prompts/noir-v3.js`). `lib/portraitJob.js` runs it in the background and records its cost. `lib/photoTips.js` turns `meta.photos[0].why` into the fixed photo tip.
- `lib/openaiMeter.js`, `lib/googleMeter.js`, `lib/spendCap.js`, `lib/costsApi.js`: the spending cap.
- `lib/cleanup.js`: the housekeeping job.
- `migrations/`: the schema. RLS is on with no policies, so only the server's secret key can read the tables.
