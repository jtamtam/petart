# PetArt API (server)

Express API for PetArt: dog-only photo check, classical portrait generation, and unpaid order confirmation emailed to the owner. Data, login, and images live in Supabase. OpenAI does the dog check and the painting. Resend sends the order email.

## Before you start

1. Create a Supabase project and keep email/password auth enabled. Under Authentication -> Sign In / Providers, turn **Confirm email** off so sign-up logs people in straight away.
2. Fill in `server/.env` (copy `server/.env.example`). If `server/.env` is missing, the server copies the root `.env` automatically when it has all the keys.
   - `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`: Project Settings -> API Keys.
   - `DATABASE_URL`: Settings -> Database -> Connection string -> URI, **Session mode, port 5432**.
   - `OPENAI_API_KEY`, `RESEND_API_KEY`.
   - `ORDER_NOTIFY_EMAIL`: where orders are emailed. With Resend's test sender this must be your Resend account address.
   - `ADMIN_EMAIL`: the account allowed on `/admin`.
   - Optional: `OPENAI_VISION_MODEL` (default `gpt-4.1-mini`), `OPENAI_IMAGE_MODEL` (set to `gpt-image-1.5`; the old default `gpt-image-1` is retired), `RESEND_FROM`, `PORT`.

## Run it

```bash
cd server
npm install
node seed.js      # creates tables + the private "petart" bucket, then the demo accounts
node index.js     # http://localhost:3001  (check: curl localhost:3001/api/health)
```

`node seed.js` runs the migration for you (`node migrate.js` runs it on its own). Both are safe to run again. The seed prints the demo credentials:

- Customer: `james.whitaker@petart-demo.com` / `Biscuit-Portrait-2026`
- Admin: your `ADMIN_EMAIL`. If the account didn't exist, the seed creates it and prints a one-time password. If it already existed, its password is left alone.

The seed never calls OpenAI, so it costs nothing. Portraits and orders come from using the app.

## How it fits together

- `index.js`: app setup, CORS for `http://localhost:5173`, and the error handler.
- `routes/`: one file per area (`me` and health, `uploads`, `portraits`, `orders`, `admin`).
- `lib/auth.js`: verifies Supabase tokens against the project JWKS, with three modes: signed-in, user-or-guest (`X-Guest-Id`), and admin.
- `lib/dogCheck.js`: the dog-only gate. A photo is stored only after it passes.
- `prompts/classical-v1.js`: **the portrait prompt.** Only the background colour varies. To change the look, make a `classical-v2.js` so old portraits keep their version.
- `lib/rateLimit.js`: limits are counted in the `rate_limit_events` table, so they survive restarts.
- `migrations/001_init.sql`: the schema. RLS is on with no policies, so only the server's secret key can read it.

Generating a portrait takes 30 to 90 seconds. The server allows up to 3 minutes per request.
