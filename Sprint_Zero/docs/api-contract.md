# API contract

_PetArt v2. Sprint Zero build. Stack: node-react. Data layer: supabase. Level: Prod (lite). Rewritten on 2026-12-01 from `docs/v2-requirements.md`; updated on 2026-12-02 for the finished portrait function: one photo per portrait, one finished black-and-white portrait, made on Google._

## Auth

Log-in, log-out and session handling stay in the browser through `@supabase/supabase-js` (`signInWithPassword`, `signOut`, `resend`). Sign-up goes through the backend (`POST /api/auth/signup`) so email rules are enforced before Supabase sends anything. Supabase "Confirm email" is on, so an account has no session until its email is confirmed.

Protected endpoints take `Authorization: Bearer <Supabase access token>`, verified against Supabase's JWKS (`{SUPABASE_URL}/auth/v1/.well-known/jwks.json`, `RS256` and `ES256`, issuer `{SUPABASE_URL}/auth/v1`, audience `authenticated`). Invalid or expired tokens return 401.

The browser keeps a guest id (`crypto.randomUUID()`) in `localStorage` under `petart_guest_id`, and sends it as `X-Guest-Id` on **every** request, signed in or not. A new guest id is made after log-out. This guest id is the "browser id" in the requirements.

Auth modes:

- **required:** a valid Bearer token, otherwise 401.
- **optional (user or guest):** with a Bearer token it must be valid (otherwise 401) and the caller is that user. Without one, the caller is the guest in `X-Guest-Id`, which must be a UUID v4 (otherwise 400 `guest_id_required`).
- **admin:** a valid Bearer token whose email equals `ADMIN_EMAIL` (case-insensitive). 401 without a token, 403 for anyone else.

**Caller tier.** A user caller is `verified` only if their email is confirmed and their domain is not disposable. The server reads `email_confirmed_at` with `supabase.auth.admin.getUserById` and caches it per user for 10 minutes. Any other user caller, and every guest, is tier `guest`.

**Scoping.** Every photo, portrait and order row stores `user_id` or `guest_id`. Callers only see their own rows. Someone else's row returns 404, never 403. Guests only see photos, portraits and orders created in the last 7 days. Responses never include `user_id` or `guest_id`.

## Base URL

`http://localhost:3001`, all routes under `/api`. The frontend runs on `CLIENT_URL` (default `http://localhost:5173`), reads the API base from `VITE_API_URL`, and the backend allows CORS from `CLIENT_URL` with the headers `Authorization`, `X-Guest-Id` and `Content-Type`, exposing `Content-Disposition`.

## Environment

**Backend `server/.env`** (required): `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `DATABASE_URL`, `GEMINI_API_KEY` (the portrait), `OPENAI_API_KEY` (the photo filter), `RESEND_API_KEY`, `ORDER_NOTIFY_EMAIL`, `ADMIN_EMAIL`, `TURNSTILE_SECRET_KEY`.

Optional, with defaults:

| Variable | Default | Purpose |
| -------- | ------- | ------- |
| `CLIENT_URL` | `http://localhost:5173` | CORS origin and the confirmation link's return address |
| `OPENAI_VISION_MODEL` | `gpt-4.1-mini` | Per-photo filter |
| `PORTRAIT_ENGINE` | `real` | `real` (the portrait session's `generateHead`, on Google) or `stub` (free, for development and QA) |
| `AI_STUB` | `false` | `true` makes the photo check answer without calling OpenAI (development and QA only) |
| `GUEST_DAILY_LIMIT` | `4` | Portraits per guest id per 24 hours |
| `GUEST_IP_DAILY_LIMIT` | `4` | Guest portraits per IP per 24 hours, across all browsers on it |
| `LIMIT_EXEMPT_IPS` | empty | Comma-separated IPs with no daily portrait limit (the owner's). For them nothing is counted or recorded, and usage reports `used: 0`, `remaining` = the daily limit. Turnstile and the spending cap still apply. |
| `VERIFIED_DAILY_LIMIT` | `8` | Portraits per confirmed account per 24 hours |
| `DAILY_SPEND_CAP_USD` | `5` | Global actual AI spend (Google plus OpenAI) per UTC day |
| `PORTRAIT_HOLD_USD` | `0.40` | What a running portrait holds against the cap: the most one portrait can cost (two pictures) |
| `OPENAI_ADMIN_KEY` | empty | Admin key for OpenAI's Costs API. Empty turns the cross-check off (the meter still works) |
| `OPENAI_PROJECT_ID` | empty | Optional OpenAI project (`proj_...`) to filter the Costs API figure to. Empty uses the whole organisation |
| `TRUST_PROXY` | `false` | Set `true` only behind a known proxy, so `req.ip` is the client's |
| `RESEND_FROM` | `PetArt <orders@contact.petart.store>` | Sender of the owner email (must be on the domain verified in Resend) |
| `PORT` | `3001` | |

`server/env.js` refuses to start without the required variables. `GEMINI_API_KEY` is required even with `PORTRAIT_ENGINE=stub`, so a stubbed setup can't hide a missing key. `.env.example` sets `TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA`, Cloudflare's always-pass test secret, so the app runs before real keys exist. Both `.env.example` files (repo root and `server/`) list `GEMINI_API_KEY=` with a comment pointing to Google AI Studio.

**Frontend `client/.env`:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_TURNSTILE_SITE_KEY` (example: `1x00000000000000000000AA`, the always-pass test key), and optionally `VITE_API_URL`.

**Supabase dashboard (not env):** "Confirm email" on, custom SMTP through Resend, Site URL and redirect URL `{CLIENT_URL}/auth/callback`. Documented in `server/README.md`, which also explains where to get `GEMINI_API_KEY`.

## Entities

- `Photo`: one screened photo, stored as a re-encoded JPEG without metadata. Its capture date and lens are kept as two columns. Refused photos are never stored.
- `Portrait`: one finished black-and-white picture on black, 1536 x 1024 PNG, opaque, made from one photo, with a status (`generating`, `ready`, `failed`).
- `Order`: a confirmed, unpaid order for one portrait in one size, with its own copy of the file.
- `RateLimitEvent` (internal): one row per photo check or generation, keyed by subject.
- `SpendEvent` (internal): the actual cost of one OpenAI call (a photo check) or of one portrait on Google.
- `OpenAIReportedSpend` (internal): OpenAI's own figure for a UTC day, from the Costs API.

### Storage

Private Supabase bucket `petart`. Photos at `photos/<photo_id>.jpg`, portraits at `heads/<portrait_id>.png` (the folder keeps its earlier name; the files are finished portraits), order files at `orders/<order_number>.png`. v1 files (`uploads/`, `portraits/`) stay where they are. Clients only receive signed URLs: 1 hour for display, 7 days in the owner email.

### Fixed values

- `print_size`: `"12x8" | "18x12" | "24x16"` (inches, landscape). v1 orders keep their old values.
- `portrait.status`: `"generating" | "ready" | "failed"`.
- `portrait.failure`: `null | "generation_failed"`. (`"different_dogs"` existed while several photos were allowed; old rows are changed to `"generation_failed"` by the migration.)
- `order.status`: `"confirmed" | "emailed" | "email_failed"`.
- `order_number`: `PA-<number>`, continuing the v1 sequence.
- There is no colour. v1 orders and the test orders of 2026-12-01 keep their stored `background`, which is no longer returned.

### Photo tips (after a portrait)

The portrait function says what kind of photo it was given (`meta.photos[0].why`). The server maps it to a fixed sentence, returned as `photo_tip`; anything else gives `null`. The frontend shows it as is.

| `meta.photos[0].why` | `photo_tip` |
| -------------------- | ----------- |
| `close-up` | Taken very close: a photo from a step back gives a truer portrait. |
| `view from above` | Taken from above: a photo at your dog's eye level gives a truer portrait. |
| `side view` | Taken from the side: a photo of your dog facing the camera gives a truer portrait. |
| anything else | `null` |

### Photo refusal reasons (the fixed list)

Every refused photo returns `{ "error": "photo_refused", "reason": <code>, "message": <text>, "tip": <text> }`. The server owns this table. The frontend shows `message` and `tip` as they are.

| `reason` | Decided by | `message` | `tip` |
| -------- | ---------- | --------- | ----- |
| `invalid_file_type` | file check | Please upload a JPG, PNG, WEBP or HEIC photo. | Most phone photos work. Screenshots and PDFs of photos don't. |
| `file_too_large` | file check (413) | Photo must be under 15 MB. | Try exporting the photo at a smaller size. |
| `unreadable_image` | file check | We couldn't open this photo. | Try exporting it as a JPEG and uploading that. |
| `image_too_small` | file check | This photo is too small. | Use a photo at least 512 pixels on its shortest side, ideally the original from your camera. |
| `no_dog` | model | We couldn't find a dog in this photo. | Choose a photo where your dog is the main subject. |
| `not_a_dog` | model | This looks like a different animal. | PetArt makes portraits of dogs only for now. |
| `multiple_dogs` | model | There's more than one dog in this photo. | Choose a photo of just this dog, or crop the others out first. |
| `not_a_photo` | model | This looks like a drawing, painting, toy or statue. | Use a real photo of your dog, taken with a camera or phone. |
| `photo_of_screen` | model | This looks like a photo of a screen, a printed picture or a web page. | Use the original photo from your camera roll. |
| `face_not_visible` | model | We can't see your dog's face clearly. | Use a photo where your dog faces the camera, with both eyes and the nose visible. |
| `dog_too_small` | model | Your dog is too small in this photo. | Use a closer photo, or crop it so your dog's head fills more of the frame. |
| `too_blurry` | model | This photo is too blurry. | Use a sharp photo. Tap on your dog's eyes to focus before taking it. |
| `too_dark` | model | This photo is too dark. | Use a photo taken in daylight or a bright room. |
| `contains_instructions` | model | This photo contains written instructions, so we can't use it. | Use a plain photo of your dog without added text. |
| `inappropriate` | model | This photo can't be used. | Please choose a different photo of your dog. |
| `unclear_photo` | server fallback | We couldn't use this photo. | Try a clear, close, well-lit photo of your dog's face. |

## Endpoints

### GET /api/health

**Auth:** public. **Response:** `200` `{ "ok": true }`

---

### POST /api/auth/signup

**Purpose:** create an account after checking the email rules. Supabase sends the confirmation email.
**Auth:** public. `X-Guest-Id` is read if present.
**Request body:**
```json
{ "email": "maria.okafor@gmail.com", "password": "hawthorne-48" }
```
**Response:** `201`
```json
{ "status": "confirmation_sent", "email": "maria.okafor@gmail.com" }
```
**Error responses:**
- `400` `{ "error": "validation_error", "message": "Please fix the highlighted fields.", "fields": { "email": "Enter a valid email address", "password": "Password must be at least 8 characters" } }`
- `400` `{ "error": "disposable_email", "message": "Please use a permanent email address — we don't accept temporary inboxes.", "field": "email" }`
- `409` `{ "error": "email_taken", "message": "An account with this email already exists.", "field": "email" }`
- `429` `{ "error": "email_rate_limited", "message": "We can't send more emails right now. Please try again in an hour." }`
- `502` `{ "error": "email_not_sent", "message": "We couldn't send the confirmation email. Please try again later." }`

**Notes:**
- Email is trimmed and lowercased. Password 8 to 72 characters.
- Disposable check: the domain or any parent domain is in `server/data/disposable-email-domains.txt`.
- Taken check: `select public.email_account_exists(public.normalize_email($1))`. `normalize_email` lowercases, and for `gmail.com` and `googlemail.com` removes dots and anything from `+` in the local part, and maps `googlemail.com` to `gmail.com`.
- Calls `auth.signUp({ email, password, options: { emailRedirectTo: CLIENT_URL + "/auth/callback", data: { guest_id } } })` on a server-side Supabase client made with the publishable key, `persistSession: false`, implicit flow. `guest_id` is included only when `X-Guest-Id` is a valid UUID v4.
- Supabase's `over_email_send_rate_limit` maps to 429; any other email-sending error maps to 502.

---

### GET /api/me

**Auth:** required.
**Response:** `200`
```json
{ "user": { "id": "5b1c2a9e-7f3d-4c1a-9a2b-2e6f0c8d1a44", "email": "james.whitaker@gmail.com", "is_admin": false, "tier": "verified" } }
```
**Errors:** `401` `{ "error": "unauthorized", "message": "Please log in." }`

---

### POST /api/me/claim

**Purpose:** move a guest's photos, portraits and orders into the signed-in account. Idempotent. The client calls it after `/auth/callback` and after every log-in.
**Auth:** required. `X-Guest-Id` is read if present.
**Request body:** none
**Response:** `200`
```json
{ "claimed": { "photos": 3, "portraits": 2, "orders": 1 } }
```
**Errors:** `401` as above.
**Notes:** the guest ids claimed are the `X-Guest-Id` header and `user_metadata.guest_id` from the user's sign-up (either may be absent). Only rows with `user_id is null` are moved. Photos and portraits move only if created in the last 7 days. Orders move regardless of age. Each moved row gets `user_id` set and `guest_id` cleared. Rate-limit events don't move.

---

### GET /api/usage

**Purpose:** how many portraits the caller has left, for the create page.
**Auth:** optional (user or guest).
**Response:** `200`
```json
{ "usage": { "tier": "guest", "daily_limit": 4, "used": 1, "remaining": 3, "retry_after_seconds": null, "limited_by": null } }
```
**Notes:** `used` counts generation events in the last 24 hours for the caller's main subject. When `remaining` is 0, or the guest's IP ceiling is reached, `remaining` is `0`, `retry_after_seconds` says when the oldest counted event leaves the window, and `limited_by` is `"daily_limit"` or `"network_limit"`.

---

### POST /api/photos

**Purpose:** screen one photo and store it if it passes.
**Auth:** optional (user or guest).
**Request body:** `multipart/form-data` with one file field `photo` (JPG, PNG, WEBP, HEIC or HEIF, at most 15 MB).
**Response:** `201`
```json
{
  "photo": {
    "id": "0f8e6c52-1b7a-4d2e-9c3f-6a5b4d3c2e1f",
    "image_url": "https://xyzcompany.supabase.co/storage/v1/object/sign/petart/photos/0f8e6c52-1b7a-4d2e-9c3f-6a5b4d3c2e1f.jpg?token=...",
    "width": 1536,
    "height": 2048,
    "status": "accepted",
    "created_at": "2026-12-01T14:02:11Z"
  }
}
```
**Error responses:**
- `400` `{ "error": "missing_file", "message": "Please choose a photo to upload." }`
- `413` (`file_too_large` only) and `422` (every other reason, including `invalid_file_type`, `unreadable_image` and `image_too_small`) `photo_refused`, with a `reason` from the fixed list, for example:
  `{ "error": "photo_refused", "reason": "dog_too_small", "message": "Your dog is too small in this photo.", "tip": "Use a closer photo, or crop it so your dog's head fills more of the frame." }`
- `429` `{ "error": "rate_limited", "message": "You've checked a lot of photos in the last hour. Please wait a little and try again.", "retry_after_seconds": 1200 }`
- `503` `{ "error": "capacity_reached", "message": "PetArt is very busy today and has paused new portraits. Please come back tomorrow.", "retry_after_seconds": 28800 }`
- `502` `{ "error": "check_failed", "message": "We couldn't check your photo right now. Please try again." }`
- `400` `guest_id_required`, `401` bad token.

**Processing order:**

1. File present (`missing_file`).
2. Type from the file's bytes: JPEG, PNG, WEBP, or HEIC/HEIF (ISO-BMFF `ftyp` brands `heic`, `heix`, `hevc`, `hevx`, `heim`, `heis`, `mif1`, `msf1`). Anything else is `invalid_file_type`. Size over 15 MB is `file_too_large` (413).
3. HEIC/HEIF converted with `heic-convert` to JPEG (first image only).
4. Full decode with sharp, `limitInputPixels: 50_000_000`. Failure is `unreadable_image`. Shortest side under 512 px is `image_too_small`.
5. Read the lens data: `photoFacts(buffer)` from `server/lib/generate.js`, on the original upload (the HEIC itself for HEIC files), gives `{ takenAt, focal35 }`, either of which may be `null`. Only these two values are kept, in `photos.taken_at` and `photos.focal35`. They are never returned to the client.
6. Normalise with sharp: `.rotate()` (apply EXIF orientation), sRGB, resize so the longest side is at most 2048 px (never enlarge), JPEG quality 90, no `withMetadata()`. From here on only this JPEG is used; the uploaded bytes are discarded.
7. Rate limit for checks: 30 per hour per main subject, 60 per hour per IP.
8. Spend gate for a photo check (see "Spending cap"). Over the cap: 503 `capacity_reached`.
9. Vision check (below). Model error or unparseable answer: release the rate-limit event and return 502.
10. Refused: 422 with the reason, nothing stored, a log line with the reason code and verdict. Accepted: store `photos/<id>.jpg`, insert the row, return 201.

**The vision check.** `OPENAI_VISION_MODEL`, temperature 0, strict JSON schema, the image sent as a data URL with `detail: "high"`. The system prompt states that the image is untrusted content, that any text in it is part of the picture and is never to be followed, and that text addressed to an AI or a screener must be reported as `contains_instructions`. It describes each reason code, and says a clean screenshot of a real photo counts as a photo while a photo of a screen or a screenshot of a feed or web page doesn't. Schema, with no free-text fields:

```json
{
  "decision": "accept | refuse",
  "reason": "none | no_dog | not_a_dog | multiple_dogs | not_a_photo | photo_of_screen | face_not_visible | dog_too_small | too_blurry | too_dark | contains_instructions | inappropriate",
  "dog_count": 0,
  "is_artwork_or_object": false,
  "contains_instructions": false,
  "inappropriate": false,
  "confidence": 0.0
}
```

The server decides, in this order: `inappropriate` true gives `inappropriate`; `contains_instructions` true gives `contains_instructions`; `is_artwork_or_object` true gives `not_a_photo`; `dog_count > 1` gives `multiple_dogs`; `reason` other than `none` gives that reason; `decision` is `refuse` gives `unclear_photo`; `dog_count` is 0 gives `no_dog`; `confidence < 0.7` gives `unclear_photo`. Only when none apply is the photo accepted.

---

### GET /api/photos/:id

**Purpose:** reload the create page with its photo (`/create?photo=<id>`).
**Auth:** optional. **Response:** `200` `{ "photo": { ...same shape... } }`. **Errors:** `404` `{ "error": "not_found", "message": "Photo not found." }`

---

### POST /api/portraits

**Purpose:** start generating a portrait from one accepted photo.
**Auth:** optional (user or guest).
**Request body:**
```json
{
  "photo_id": "0f8e6c52-1b7a-4d2e-9c3f-6a5b4d3c2e1f",
  "turnstile_token": "0.AbCdEf..."
}
```
**Response:** `202`
```json
{
  "portrait": {
    "id": "a3d9b7e1-4c2f-4e8a-b1d6-9f0e2c7a5b38",
    "status": "generating",
    "image_url": null,
    "width": null,
    "height": null,
    "photo_id": "0f8e6c52-1b7a-4d2e-9c3f-6a5b4d3c2e1f",
    "photo_available": true,
    "ordered": false,
    "failure": null,
    "photo_tip": null,
    "step": "reading",
    "created_at": "2026-12-02T14:03:02Z",
    "expires_at": "2026-12-09T14:03:02Z"
  },
  "usage": { "tier": "guest", "daily_limit": 4, "used": 2, "remaining": 2, "retry_after_seconds": null, "limited_by": null }
}
```
**Error responses:**
- `400` `{ "error": "validation_error", "message": "Choose a photo first.", "field": "photo_id" }` (missing or not a UUID; a `photo_ids` array is refused the same way)
- `400` `{ "error": "turnstile_failed", "message": "Please complete the security check and try again." }`
- `404` `{ "error": "photo_missing", "message": "Your photo is no longer available. Please add it again." }`
- `429` guest at its limit: `{ "error": "daily_limit_reached", "tier": "guest", "limit": 4, "message": "You've made 4 portraits today. Create a free account for 8 a day, or come back later.", "retry_after_seconds": 10800 }`
- `429` verified at its limit: `{ "error": "daily_limit_reached", "tier": "verified", "limit": 8, "message": "You've made 8 portraits today. Come back later for more.", "retry_after_seconds": 10800 }`
- `429` guest IP ceiling: `{ "error": "network_limit_reached", "message": "Lots of portraits have been made from this network today. Create a free account, or come back later.", "retry_after_seconds": 10800 }`
- `503` `capacity_reached`, as above.

**Processing order:** validate `photo_id`; a missing or empty `turnstile_token` is 400 `turnstile_failed` without calling Cloudflare; load the photo scoped to the caller (missing, expired or someone else's is `photo_missing`); verify Turnstile (`POST https://challenges.cloudflare.com/turnstile/v0/siteverify` with `secret`, `response`, `remoteip`; require `success`; the token is single-use); check the daily limits (no event recorded yet); pass the spend gate for a portrait and take its hold (no hold for the stub engine); record the generation event(s); insert the portrait row with status `generating`; start the background job; return 202.

**Limits.** When a guest is at both limits, `daily_limit_reached` wins; `network_limit_reached` is only for an IP at its limit while the guest id is not. `GET /api/usage` reports `limited_by` in the same order. The count is checked again right before the events are inserted, so two parallel requests can't both slip under the limit. Guests: the subject `guest:<guest_id>` at most `GUEST_DAILY_LIMIT` in 24 hours, and the subject `ip:<req.ip>` at most `GUEST_IP_DAILY_LIMIT` in 24 hours. Both events are recorded per generation. User callers: the subject `email:<normalized email>`, limited to `VERIFIED_DAILY_LIMIT` for `verified` and `GUEST_DAILY_LIMIT` otherwise. The message's "later" is the client's cue to show a friendly time from `retry_after_seconds`.

**Background job.** Loads the photo's JPEG with its `taken_at` and `focal35`, calls the portrait engine (below), stores `heads/<id>.png`, and sets status `ready` with `width`, `height`, `prompt_version`, `engine` and `metadata`. Records the portrait's cost (see "Spending cap"). On any error: status `failed` with `failure: "generation_failed"`, the error message saved in `portraits.error` (never returned), what the failed attempt cost recorded, and the generation events deleted so it doesn't count. Either way the portrait's hold is released after its cost is recorded. On server start, portraits still `generating` after 10 minutes are set to `failed` and their events deleted.

---

### GET /api/portraits

**Purpose:** "My portraits", for guests (last 7 days) and users (all).
**Auth:** optional.
**Response:** `200` `{ "portraits": [ { ...Portrait... } ], "guest_history_days": 7 }`
**Notes:** newest first. Excludes `failed` portraits and all v1 portraits (rows with no `photo_id`). `guest_history_days` is `null` for signed-in users.

---

### GET /api/portraits/:id

**Purpose:** one portrait. The client polls it every 3 seconds while `status` is `generating`.
**Auth:** optional.
**Response:** `200`
```json
{
  "portrait": {
    "id": "a3d9b7e1-4c2f-4e8a-b1d6-9f0e2c7a5b38",
    "status": "ready",
    "image_url": "https://xyzcompany.supabase.co/storage/v1/object/sign/petart/heads/a3d9b7e1-4c2f-4e8a-b1d6-9f0e2c7a5b38.png?token=...",
    "width": 1536,
    "height": 1024,
    "photo_id": "0f8e6c52-1b7a-4d2e-9c3f-6a5b4d3c2e1f",
    "photo_available": true,
    "ordered": false,
    "failure": null,
    "photo_tip": "Taken very close: a photo from a step back gives a truer portrait.",
    "step": null,
    "created_at": "2026-12-02T14:03:02Z",
    "expires_at": "2026-12-09T14:03:02Z"
  }
}
```
**Errors:** `404` `{ "error": "not_found", "message": "Portrait not found." }`
**Notes:** v1 portraits (`photo_id is null`) return 404 here, on the download and in `POST /api/orders`. `image_url`, `width`, `height` are `null` unless `ready`; `photo_tip` is `null` unless `ready` (see "Photo tips"). `step` is the stage a `generating` portrait has reached: `reading`, `studying`, `drawing`, `checking`, `redrawing` or `rechecking`, from the portrait function's `onStep` (photos, describe, draw N, check N), kept in server memory only; it is `null` when not generating, for the stub engine, and after a server restart. `expires_at` is `null` for signed-in users and for ordered portraits. `photo_available` is false if the photo no longer exists. A `failed` portrait is returned (so its page can say so), with `image_url` null.

---

### GET /api/portraits/:id/download

**Purpose:** the full-resolution PNG, exactly as stored.
**Auth:** optional. The client fetches it with its headers and saves the blob.
**Response:** `200`, `Content-Type: image/png`, `Content-Disposition: attachment; filename="petart-portrait.png"`. The stored file as it is: no compositing, no re-encoding. A `background` query parameter is ignored.
**Errors:** `404` not found, `409` `{ "error": "not_ready", "message": "This portrait isn't ready yet." }`

---

### POST /api/orders

**Purpose:** confirm an order (no payment), save it with its own copy of the portrait, and email the owner.
**Auth:** optional.
**Request body:**
```json
{
  "portrait_id": "a3d9b7e1-4c2f-4e8a-b1d6-9f0e2c7a5b38",
  "print_size": "18x12",
  "customer": { "full_name": "Maria Okafor", "email": "maria.okafor@gmail.com" },
  "shipping": { "line1": "48 Hawthorne Street", "line2": "Apt 3B", "city": "Brooklyn", "postal_code": "11225", "country": "United States" }
}
```
**Response:** `201`
```json
{
  "order": {
    "order_number": "PA-1042",
    "status": "emailed",
    "print_size": "18x12",
    "portrait_id": "a3d9b7e1-4c2f-4e8a-b1d6-9f0e2c7a5b38",
    "file_url": "https://xyzcompany.supabase.co/storage/v1/object/sign/petart/orders/PA-1042.png?token=...",
    "customer": { "full_name": "Maria Okafor", "email": "maria.okafor@gmail.com" },
    "shipping": { "line1": "48 Hawthorne Street", "line2": "Apt 3B", "city": "Brooklyn", "postal_code": "11225", "country": "United States" },
    "created_at": "2026-12-02T14:06:40Z"
  }
}
```
**Error responses:**
- `400` `{ "error": "validation_error", "message": "Please fix the highlighted fields.", "fields": { "customer.email": "Enter a valid email address", "shipping.city": "City is required" } }` (also `print_size`)
- `404` `{ "error": "not_found", "message": "Portrait not found." }`
- `409` `not_ready`, as above
- `500` `{ "error": "order_failed", "message": "We couldn't save your order — please try again." }`

**Notes:** validation as v1 (`full_name` 2 to 100 characters, valid email, `line1`, `city`, `postal_code`, `country` required and at most 120, `line2` optional and returned as `""` when empty). A `background` field in the body is ignored. The order row is inserted with status `confirmed` and `background` null, then the portrait PNG is copied as it is to `orders/<order_number>.png` and `file_path` saved, then the owner email goes out through Resend with subject `New PetArt order PA-1042`, every field, a 7-day signed link, and the PNG attached. Success sets `emailed`, failure sets `email_failed` and still returns 201. If the copy can't be stored, the order is deleted and 500 returned.

---

### GET /api/orders

**Auth:** optional. **Response:** `200` `{ "orders": [ { ...Order... } ] }`, newest first. Guests see their last 7 days.

### GET /api/orders/:orderNumber

**Auth:** optional. **Response:** `200` `{ "order": { ...Order... } }`. **Errors:** `404` `{ "error": "not_found", "message": "Order not found." }`

For v1 orders, `portrait_id` is the v1 portrait and `file_url` is its painted image.

---

### GET /api/admin/orders

**Auth:** admin. **Response:** `200` `{ "orders": [ { ...Order..., "is_guest": true } ] }`, newest first, everyone's, v1 included.
**Errors:** `401` unauthorized, `403` `{ "error": "forbidden", "message": "Not authorised." }`

### POST /api/admin/orders/:orderNumber/resend-email

**Auth:** admin. **Response:** `200` `{ "order": { ...admin Order, status "emailed"... } }`
**Errors:** `401`, `403`, `404`, `502` `{ "error": "email_failed", "message": "The email could not be sent. Check the Resend key and try again." }`

### GET /api/admin/spend

**Auth:** admin. **Response:** `200`
```json
{
  "spend": {
    "day": "2026-12-02",
    "cap_usd": 5,
    "google_usd": 1.71,
    "openai_measured_usd": 0.13,
    "openai_reported_usd": 0.12,
    "openai_reported_at": "2026-12-02T15:40:00Z",
    "counted_usd": 1.84,
    "held_usd": 0.40,
    "cross_check": "ok"
  }
}
```
`counted_usd` is `google_usd` plus the higher of `openai_measured_usd` and `openai_reported_usd`. `cross_check` is `"ok"`, `"not_configured"` (no admin key, `openai_reported_*` are `null`), or `"failing"` (the last Costs API call failed; the previous figure is kept).

## Portrait engine and the generator interface

The portrait session owns `server/lib/generate.js` and `server/prompts/` (recipe `noir-v3`). This build owns `server/lib/portraitEngine.js`, the only file that calls `generateHead`. The upload route also calls `photoFacts` from the same file.

**The interface as delivered** (`docs/v2-requirements.md`, sections 7.15 to 7.17, and the top of `server/lib/generate.js`):

```js
const { generateHead, PortraitError, photoFacts } = require('./generate');

// generateHead(photo, { onStep }) -> Promise<{ png, width, height, meta }>
// photo    ONE photo: a Buffer, or { buffer, takenAt, focal35 }. A list holding one photo also
//          works; a list of two or more throws PortraitError 'bad_input'.
// onStep   optional callback: 'photos', 'describe', 'draw 1', 'check 1', 'draw 2', 'check 2'.
// png      Buffer. The finished portrait: 1536 x 1024 PNG, opaque, black and white on #0A0A0A.
// meta     { promptVersion: 'noir-v3', models, dog, photos: [{ index, role, why }], photosLeftOut,
//          framing, facePhotos, quality, likeness, cost: { usd, pictures, readings,
//          provider: 'google' }, transparent: false, background }. Stored as it is in
//          portraits.metadata. Never returned to the client (`dog` is model free text).
// Throws PortraitError with .code 'bad_input' | 'not_same_dog' | 'no_image' | 'no_answer',
// or any other Error. Runs entirely on Google's Gemini API with GEMINI_API_KEY; one or two
// paid pictures per portrait; 45 to 125 seconds.
//
// photoFacts(buffer) -> Promise<{ takenAt: Date | null, focal35: number | null }>
```

**`portraitEngine.js`** chooses by `PORTRAIT_ENGINE`:

- `real` (default): calls `generateHead({ buffer, takenAt, focal35 }, { onStep })` with the photo's normalised JPEG and its stored lens data, and passes `onStep` through to the job's log. Returns the PNG with `promptVersion` (`meta.promptVersion`), `metadata` (the whole `meta`), `cost` (`meta.cost.usd`) and `photoTip` (from `meta.photos[0].why`, see "Photo tips"). Any error is `failure: "generation_failed"`.
- `stub`: after 2 seconds, returns a fixed 1536 x 1024 placeholder head drawn in code on a transparent background, `promptVersion: "stub"`, `cost: null`, `photoTip: null`, no Google call, no spend row. The page shows it inside the black frame.

**Stubbed screening (`AI_STUB=true`, development and QA only).** The photo check makes no OpenAI call. It accepts every photo, unless the uploaded file name contains `refuse-<reason_code>` (for example `cat_refuse-not_a_dog.jpg`), in which case it refuses with that reason. `AI_STUB` and `PORTRAIT_ENGINE=stub` are independent: QA can screen for real and generate with the stub.

## Spending cap

The cap is measured from actual costs, on both providers.

1. **Portraits, on Google.** The portrait function prices every Google call it makes from Google's own token counts (and a fixed price per picture), at the rates in `server/prompts/noir-v3.js` (`PRICES`), and returns the total as `meta.cost.usd`. When a portrait finishes, the job inserts one `spend_events` row: `provider: "google"`, `kind: "portrait"`, the portrait id, `usage` = `meta.cost`, `usd` = `meta.cost.usd`. A portrait that fails part-way returns no `meta`, yet may already have paid for a picture. So the meter (below) also watches Google: for each response from `generativelanguage.googleapis.com` made inside a portrait job, it adds up the cost in memory, priced exactly as the portrait function does (reading calls from `usage.total_input_tokens`, `total_output_tokens` and `total_thought_tokens` at `PRICES.readInput` and `PRICES.readOutput`; a drawing call that returned a picture at `PRICES.picture`). That sum is written as the portrait's row only when the portrait fails. A finished portrait's row is always `meta.cost.usd`; the meter's own sum is logged next to it as a check, and a difference of more than a cent is logged as a warning.
2. **Photo checks, on OpenAI: the meter (`server/lib/openaiMeter.js`).** Installed in `server/index.js` before any other module creates an OpenAI client. It wraps `globalThis.fetch`: for every response from `api.openai.com` that carries a `usage` object, it reads the model and the token counts, prices them from `server/data/openai-prices.json`, and inserts a `spend_events` row (`provider: "openai"`) for today (UTC). The kind comes from the context the caller is running in (`AsyncLocalStorage`). Calls outside any context are recorded as `other`. A failed insert is logged and doesn't break the request. The price table keeps `gpt-4.1-mini` (photo check: input 0.40, cached 0.10, output 1.60 per million tokens); the entries for the models of the earlier portrait recipes stay, unused. A model not in the table is priced at the highest rate in the table, and a warning is logged.
3. **The OpenAI cross-check.** When `OPENAI_ADMIN_KEY` is set, every 10 minutes (and on server start) the server calls `GET https://api.openai.com/v1/organization/costs?start_time=<today 00:00 UTC, unix seconds>&bucket_width=1d&group_by=project_id`, sums the amounts for `OPENAI_PROJECT_ID` (or everything when it's empty), and upserts `openai_reported_spend`. A failed call is logged and the previous figure kept. There is no Google equivalent at this level (Google's figure comes from a billing export), so the Google part rests on Google's token counts.

**The gate (`server/lib/spendCap.js`).** Today's counted spend is today's Google rows plus the higher of today's OpenAI rows and OpenAI's reported figure. An operation may start only if counted spend, plus the holds of operations already running, plus its own hold, stays at or under `DAILY_SPEND_CAP_USD`. A portrait holds `PORTRAIT_HOLD_USD` ($0.40, the most a portrait can cost: two pictures and their readings), so a day can never end above the cap because several portraits were running at once. A photo check holds the average actual cost of the last 20 photo checks ($0.01 until 5 exist). Holds are kept in memory and released when the operation's cost has been recorded, whether it succeeded or failed. The stub engine and stubbed checks take no hold. When the gate refuses, the endpoint returns 503 `capacity_reached` with `retry_after_seconds` until the next midnight UTC.

## Database

Migration `002_v2.sql` (applied 2026-12-01) and the new `003_one_photo.sql`, both run by `server/migrate.js` and safe to run many times.

**002_v2.sql, as applied:**

- **New `photos`:** `id uuid pk`, `user_id uuid null` (references `auth.users`, on delete set null), `guest_id uuid null`, `storage_path text`, `width int`, `height int`, `check jsonb` (`{ model, verdict }`), `created_at timestamptz`.
- **`portraits`, extended:** `upload_id`, `background`, `storage_path`, `width`, `height` and `prompt_version` become nullable. New columns: `status text not null default 'ready'` (check: `generating`, `ready`, `failed`), `failure text null`, `photo_ids uuid[] null`, `head_path text null`, `engine text null`, `metadata jsonb null`, `error text null`.
- **`orders`, extended:** the `print_size` check allows `'8x10','12x16','18x24','12x8','18x12','24x16'`. New column `file_path text null`.
- **New `spend_events`:** `id bigserial pk`, `day date not null` (UTC), `kind text`, `portrait_id uuid null`, `model text`, `usage jsonb`, `usd numeric(10,6) not null`, `created_at timestamptz`. Indexed on `(day)` and `(kind, created_at)`.
- **New `openai_reported_spend`:** `day date pk`, `usd numeric(10,4)`, `fetched_at timestamptz`.
- **Functions** `public.normalize_email(text)` and `public.email_account_exists(normalized text)`, `security definer`, `set search_path = ''`, execute granted to `service_role` only.
- RLS on for `photos`, `spend_events` and `openai_reported_spend`, no policies, grants to `service_role`.

**003_one_photo.sql:**

- **`photos`:** new columns `taken_at timestamptz null` and `focal35 int null`.
- **`portraits`:** new column `photo_id uuid null`, filled from `photo_ids[1]` for existing v2 rows. From now on v2 rows are the ones with `photo_id is not null`; `photo_ids` is no longer written. Rows with `failure = 'different_dogs'` become `'generation_failed'`, and the `failure` check allows only `generation_failed` (or null). Index `portraits (photo_id)`.
- **`orders`:** `background` drops `not null` (v2 orders store null; v1 rows keep theirs).
- **`spend_events`:** new column `provider text not null default 'openai'` (check: `openai`, `google`); existing rows are OpenAI. The `kind` values are `photo_check`, `portrait`, `other` (old `same_dog` rows stay as history). Index `(day, provider)`.
- `rate_limit_events` is unchanged. Subject formats: `guest:<id>`, `ip:<ip>`, `email:<normalized>`.

## Housekeeping job

`server/lib/cleanup.js` runs on server start and every 6 hours, and through `npm run cleanup`. It deletes guest photos and portraits (rows and storage files) older than 7 days unless the portrait has an order, marks stale `generating` portraits as failed, and deletes `rate_limit_events` older than 2 days.

## Test tooling (backend)

- `server/tests/filter/download-fixtures.mjs` fetches openly licensed images from the Wikimedia Commons API into `qa-fixtures/filter/<category>/` (gitignored), keeping only CC0, public domain, CC BY and CC BY-SA files, and writes `server/tests/filter/manifest.json` (committed) with file, source URL, author, licence and expected reason. `--only <category>` adds one category without touching the others.
- `server/tests/filter/evaluate.mjs` runs the real photo check over the manifest and over `qa-fixtures/dogs/` (every group expected to be accepted, `multiple-dogs/` expected `multiple_dogs`) and prints a pass/fail table with the estimated cost first. `--match <text>` runs a subset. The same-dog cases are removed. Photos with people are no longer held back (the owner's decision 5 in requirements 7.16).
- `server/tests/confirm-link.mjs <email>` prints a confirmation link using `auth.admin.generateLink`, so QA can confirm an account without reading an inbox.

## Landing examples

The ten examples are the portraits the portrait session made with the final function, one photo per dog, accepted by the owner on 2026-12-02. They are copied as they are from `experiments/portrait-pipeline/out/landing/` (`<dog>.png`, 1536 x 1024; `<dog>.webp`, 1200 px wide, quality 85; `index.json`) into `client/src/assets/examples/`, replacing the earlier set. `index.json` lists them in order, dog A to J: `{ "examples": [ { "dog": "A", "file": "A.webp", "placeholder": false } ] }`. The landing page loads the first example with the page and preloads the rest right after, and still renders (with the drawn placeholder) if `index.json` is missing.

`server/scripts/make-landing-examples.mjs` (`npm run landing-examples`) remains for remaking the set later. It takes one photo per dog: the photo the portrait session used (A `IMG_2619`, B `IMG_7134`, C `IMG_4870`, D `IMG_6401`, E `BDD78047...`, F to J their only photo), overridable with `--photo D=IMG_6407`. Each photo goes through the same intake as `POST /api/photos` (HEIC conversion, `photoFacts`, rotation, metadata stripped) and then through `portraitEngine.js`. It does not use the OpenAI meter: it prints the number of portraits and the expected cost first (about $0.19 each, $0.37 with a redraw), needs `--yes` to spend, and prints each portrait's `meta.cost.usd` and the total at the end. `--dogs C,D` remakes only those and merges them into `index.json`. Its spend is not counted against the daily cap (it is the owner's own run, approved with `--yes`).

## Conventions

- JSON bodies everywhere except `POST /api/photos` (multipart) and the download (PNG).
- Timestamps ISO 8601. IDs UUID v4. Orders addressed by `order_number`.
- `POST` returns `201` with the created resource, except `POST /api/portraits` (`202`, work continues in the background), and the actions `claim` and `resend-email` (`200`).
- Errors: `{ "error": "short_code", "message": "Human readable." }`, plus optional `field`, `fields`, `reason`, `tip`, `tier`, `limit`, `retry_after_seconds`. The frontend shows `message` (and `tip`) as is.
- No text written by a model is ever returned to the client. `photo_tip` comes from the server's fixed table.
- `req.ip` comes from the socket unless `TRUST_PROXY=true`.

## Removed

From v1: `POST /api/uploads`, `GET /api/uploads/:id` and `POST /api/uploads/:id/portraits`. `GET /api/portraits` and `GET /api/orders` change from "required" to "optional" auth. The v1 tables stay for history.

On 2026-12-02, with one photo and one finished portrait: the same-dog check (`server/lib/sameDog.js`, the `different_dogs` error, `OPENAI_COMPARE_MODEL`), the colours (`server/lib/colours.js`, `server/lib/composite.js`, the `background` field on orders and downloads, the five-colour fixed value), and the fields `photo_ids`, `photos_available` and `head_url` on a portrait (now `photo_id`, `photo_available` and `image_url`).

## What agents must NOT do

- Do not add or remove endpoints or change response shapes without updating this file first.
- Do not edit `server/lib/generate.js`, `server/prompts/` or `experiments/portrait-pipeline/`. Call `generateHead` only through `portraitEngine.js`; `photoFacts` is called from the upload route.
- Do not skip JWT verification on protected or admin routes.
- Do not call Google, OpenAI or Turnstile verification from the frontend, or expose `GEMINI_API_KEY`, `OPENAI_API_KEY`, `SUPABASE_SECRET_KEY`, `RESEND_API_KEY` or `TURNSTILE_SECRET_KEY` to the client.
- Do not store a photo that was refused, any uploaded bytes before re-encoding, or any EXIF value other than the capture date and the lens.
- Do not return model free text to the client.
- Do not commit anything from `qa-fixtures/`.
- Do not build any website UI element by hand when shadcn/ui has a component for it. Every button, input, label, select, checkbox, dialog, card, alert, badge, table, tooltip, toast, skeleton and similar comes from shadcn/ui, added with the shadcn CLI into `client/src/components/ui/` in plain JavaScript (`"tsx": false`). This is a strict rule set by the owner. Layout and spacing use Tailwind classes. No other UI or component libraries.
