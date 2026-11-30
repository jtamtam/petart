# API contract

_Sprint Zero build. Stack: node-react. Data layer: supabase. Level: Prod (lite)._

## Auth

All user-facing auth (sign up, log in, log out) is handled client-side through `@supabase/supabase-js`: `supabase.auth.signUp()`, `signInWithPassword()`, and `signOut()`. The backend doesn't expose `/auth/*` routes. Protected endpoints require an `Authorization: Bearer <token>` header carrying the Supabase session access token. The backend verifies it against Supabase's JWKS (`{SUPABASE_URL}/auth/v1/.well-known/jwks.json`, algorithms `RS256` and `ES256`).

Invalid or expired tokens return `401 Unauthorized`.

PetArt also supports **guests**, so endpoints fall into three auth modes:

- **required:** a valid Bearer token must be present, otherwise the response is 401.
- **optional (user or guest):** if a Bearer token is present it must be valid (otherwise 401) and the caller is that user. If no token is sent, the caller must send an `X-Guest-Id: <uuid v4>` header and is treated as that guest. If there's neither, the response is 400 `guest_id_required`. The frontend generates the guest id once with `crypto.randomUUID()` and keeps it in `localStorage` under `petart_guest_id`.
- **admin:** a valid Bearer token whose email equals `ADMIN_EMAIL` (case-insensitive). Otherwise the response is 401 with no or a bad token, or 403 for any other user.

**Scoping:** every upload, portrait, and order row stores either `user_id` (signed in) or `guest_id` (guest). Reads and writes check that the caller owns the record. A record owned by someone else returns `404 not_found`, never 403, so that ids can't be probed. The backend never returns `user_id` or `guest_id` in response bodies.

## Base URL

`http://localhost:3001`. All routes are under `/api`. The frontend runs on `http://localhost:5173` and calls the backend directly, and the backend enables CORS for that origin. The frontend reads the base URL from `VITE_API_URL` and defaults to `http://localhost:3001`.

## Environment (backend `server/.env`, copied from the root `.env`)

`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `DATABASE_URL`, `OPENAI_API_KEY`, `RESEND_API_KEY`, `ORDER_NOTIFY_EMAIL`, and `ADMIN_EMAIL`. The optional ones are `OPENAI_VISION_MODEL` (default `gpt-4.1-mini`), `OPENAI_IMAGE_MODEL` (default `gpt-image-1.5`; `gpt-image-1` was retired), `RESEND_FROM` (default `PetArt <onboarding@resend.dev>`), and `PORT` (default `3001`).

The frontend `client/.env` gets `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, and optionally `VITE_API_URL`.

## Entities

- `Upload`: one customer photo that passed the dog check. It holds the stored original and the check verdict, and allows 1 portrait plus 3 regenerations. Rejected photos never become an Upload row.
- `Portrait`: one generated classical portrait for an upload, with its background color. It's stored in full resolution in Supabase Storage.
- `Order`: a confirmed (unpaid) order for one portrait, with customer, shipping, print size, and email status.
- `RateLimitEvent` (internal, no endpoints): one row per photo check or generation attempt, keyed by user id or IP, used to enforce limits.

### Storage

Supabase Storage has a private bucket called `petart`. Originals are stored at `uploads/<upload_id>.<ext>` and portraits at `portraits/<portrait_id>.png`. Clients only ever receive signed URLs. Display URLs expire after 1 hour, and owner-email links after 7 days.

### Fixed values

- `background`: `"black" | "white" | "red" | "green" | "blue"`
- `print_size`: `"8x10" | "12x16" | "18x24"`
- `order.status`: `"confirmed" | "emailed" | "email_failed"`
- `order_number`: the format is `PA-<number>`, starting at `PA-1001`.

## Endpoints

### GET /api/health

**Purpose:** liveness check.
**Auth:** public
**Request body:** none
**Response:** `200`
```json
{ "ok": true }
```
**Notes:** used by the launcher and QA.

---

### GET /api/me

**Purpose:** returns the signed-in user, and tells the frontend whether to show the Admin link.
**Auth:** required
**Request body:** none
**Response:** `200`
```json
{ "user": { "id": "5b1c2a9e-7f3d-4c1a-9a2b-2e6f0c8d1a44", "email": "james.whitaker@gmail.com", "is_admin": false } }
```
**Error responses:**
- `401` `{ "error": "unauthorized", "message": "Please log in." }`

---

### POST /api/uploads

**Purpose:** upload a dog photo, run the dog-only check, and store the photo only if it passes.
**Auth:** optional (user or guest)
**Request body:** `multipart/form-data` with one file field, `photo` (JPG, PNG, or WEBP, at most 15 MB).
**Response:** `201`
```json
{
  "upload": {
    "id": "0f8e6c52-1b7a-4d2e-9c3f-6a5b4d3c2e1f",
    "image_url": "https://xyzcompany.supabase.co/storage/v1/object/sign/petart/uploads/0f8e6c52.jpg?token=...",
    "dog_check": { "is_dog": true, "dog_count": 1, "is_real_photo": true, "confidence": 0.97, "breed_guess": "Golden Retriever" },
    "regenerations_left": 3,
    "portraits": [],
    "created_at": "2026-11-29T14:02:11Z"
  }
}
```
**Error responses:**
- `400` `{ "error": "invalid_file_type", "message": "Please upload a JPG, PNG or WEBP photo." }`
- `400` `{ "error": "missing_file", "message": "Please choose a photo to upload." }`
- `400` `{ "error": "guest_id_required", "message": "Missing guest session." }`
- `401` `{ "error": "unauthorized", "message": "Please log in." }` (when a bad token is sent)
- `413` `{ "error": "file_too_large", "message": "Photo must be under 15 MB." }`
- `422` `{ "error": "image_too_small", "message": "This photo is too small — please use a larger one." }` (when the shortest side is under 512 px)
- `422` `{ "error": "no_dog", "message": "We couldn't find a dog in this photo." }`
- `422` `{ "error": "not_a_dog", "message": "PetArt only does dogs for now — please upload a photo of a dog." }`
- `422` `{ "error": "multiple_dogs", "message": "Please use a photo with just one dog." }`
- `422` `{ "error": "not_a_photo", "message": "Please upload a real photo of your dog, not a drawing or toy." }`
- `422` `{ "error": "unclear_dog", "message": "We couldn't clearly see a dog — try a closer, well-lit photo." }`
- `422` `{ "error": "inappropriate", "message": "This photo can't be used." }`
- `429` `{ "error": "rate_limited", "message": "You've reached the limit for now — try again later, or sign up for more.", "retry_after_seconds": 1800 }`
- `502` `{ "error": "check_failed", "message": "We couldn't check your photo right now. Please try again." }`

**Notes:**
- Validation order: file present, type, size, decode and minimum dimension, rate limit, then the OpenAI vision check. The photo goes to OpenAI as base64 and isn't written to storage until the check passes. Rejected photos are discarded, and only a rate-limit event plus a rejection log line are kept.
- The vision call must return strict JSON: `{ is_dog, dog_count, is_real_photo, other_animal, inappropriate, confidence, breed_guess, reason }`. It's accepted only if `is_dog && dog_count === 1 && is_real_photo && !inappropriate && confidence >= 0.7`. Anything else maps to the error codes above, in this precedence: `inappropriate`, `not_a_photo`, `not_a_dog`, `no_dog`, `multiple_dogs`, `unclear_dog`.
- Rate limit for photo checks: 20 per hour per account (signed in) or per IP (guest).

---

### GET /api/uploads/:id

**Purpose:** fetch one upload with all its portraits, so the create page survives a reload.
**Auth:** optional (user or guest)
**Request body:** none
**Response:** `200`
```json
{
  "upload": {
    "id": "0f8e6c52-1b7a-4d2e-9c3f-6a5b4d3c2e1f",
    "image_url": "https://xyzcompany.supabase.co/storage/v1/object/sign/petart/uploads/0f8e6c52.jpg?token=...",
    "dog_check": { "is_dog": true, "dog_count": 1, "is_real_photo": true, "confidence": 0.97, "breed_guess": "Golden Retriever" },
    "regenerations_left": 3,
    "portraits": [
      {
        "id": "a3d9b7e1-4c2f-4e8a-b1d6-9f0e2c7a5b38",
        "upload_id": "0f8e6c52-1b7a-4d2e-9c3f-6a5b4d3c2e1f",
        "background": "red",
        "image_url": "https://xyzcompany.supabase.co/storage/v1/object/sign/petart/portraits/a3d9b7e1.png?token=...",
        "download_url": "https://xyzcompany.supabase.co/storage/v1/object/sign/petart/portraits/a3d9b7e1.png?token=...&download=petart-portrait.png",
        "width": 1024,
        "height": 1536,
        "prompt_version": "classical-v1",
        "created_at": "2026-11-29T14:03:02Z"
      }
    ],
    "created_at": "2026-11-29T14:02:11Z"
  }
}
```
**Error responses:**
- `404` `{ "error": "not_found", "message": "Upload not found." }`
- `401` (bad token) and `400` `guest_id_required`, as above.

**Notes:** portraits are listed oldest first. `regenerations_left = max(0, min(3, 4 - number_of_portraits))`. It is 3 before the first portrait and still 3 after the first portrait, because the first portrait isn't a regeneration. After that it drops by one per portrait, and the 409 applies once 4 portraits exist.

---

### POST /api/uploads/:id/portraits

**Purpose:** generate a classical portrait (the first one or a regeneration) for an accepted upload.
**Auth:** optional (user or guest)
**Request body:**
```json
{ "background": "red" }
```
**Response:** `201`
```json
{
  "portrait": {
    "id": "a3d9b7e1-4c2f-4e8a-b1d6-9f0e2c7a5b38",
    "upload_id": "0f8e6c52-1b7a-4d2e-9c3f-6a5b4d3c2e1f",
    "background": "red",
    "image_url": "https://xyzcompany.supabase.co/storage/v1/object/sign/petart/portraits/a3d9b7e1.png?token=...",
    "download_url": "https://xyzcompany.supabase.co/storage/v1/object/sign/petart/portraits/a3d9b7e1.png?token=...&download=petart-portrait.png",
    "width": 1024,
    "height": 1536,
    "prompt_version": "classical-v1",
    "created_at": "2026-11-29T14:03:02Z"
  },
  "regenerations_left": 3
}
```
**Error responses:**
- `400` `{ "error": "validation_error", "message": "Background must be one of black, white, red, green, blue.", "field": "background" }`
- `404` `{ "error": "not_found", "message": "Upload not found." }`
- `409` `{ "error": "regeneration_limit_reached", "message": "You've used all retries for this photo — upload a new photo to start again." }`
- `429` `{ "error": "rate_limited", "message": "You've reached today's limit — try again tomorrow.", "retry_after_seconds": 36000 }`
- `502` `{ "error": "generation_failed", "message": "Something went wrong creating your portrait. Please try again." }`

**Notes:**
- The request is synchronous and can take up to about 90 seconds. The server timeout for this route must be at least 120 seconds.
- It uses the OpenAI image-edit endpoint (`gpt-image-1.5` by default) with the stored original as the input image, size `1024x1536` (portrait orientation), and the highest available quality. The prompt comes from one versioned template file in the server (`prompt_version: "classical-v1"`). Only the background color varies. The template must ask for a classical Renaissance or Baroque oil painting of *this exact dog* (same breed, coat color, markings, and eye color), one dog with correct anatomy (four legs, two ears), a dignified seated or bust pose, warm painterly lighting, visible brush texture, and a smooth solid background in the chosen color with a subtle vignette. It must ask for no text, no frame, no extra animals, no people, and no props.
- Limits per upload: 4 portraits in total (1 plus 3 regenerations). Generation rate limits are 5 per hour and 15 per day per IP for guests, and 10 per hour and 30 per day per account for signed-in users. The rate limit is checked before calling OpenAI. A failed generation (502) doesn't count against the per-upload limit or the rate limit.

---

### GET /api/portraits

**Purpose:** list the signed-in user's portraits for `/account`.
**Auth:** required
**Request body:** none
**Response:** `200`
```json
{
  "portraits": [
    {
      "id": "a3d9b7e1-4c2f-4e8a-b1d6-9f0e2c7a5b38",
      "upload_id": "0f8e6c52-1b7a-4d2e-9c3f-6a5b4d3c2e1f",
      "background": "red",
      "image_url": "https://xyzcompany.supabase.co/storage/v1/object/sign/petart/portraits/a3d9b7e1.png?token=...",
      "download_url": "https://xyzcompany.supabase.co/storage/v1/object/sign/petart/portraits/a3d9b7e1.png?token=...&download=petart-portrait.png",
      "width": 1024,
      "height": 1536,
      "prompt_version": "classical-v1",
      "created_at": "2026-11-29T14:03:02Z"
    }
  ]
}
```
**Error responses:**
- `401` `{ "error": "unauthorized", "message": "Please log in." }`

**Notes:** newest first. An empty list returns `{ "portraits": [] }`.

---

### GET /api/portraits/:id

**Purpose:** fetch one portrait, for the checkout summary.
**Auth:** optional (user or guest)
**Request body:** none
**Response:** `200` `{ "portrait": { ...same Portrait shape as above... } }`
**Error responses:**
- `404` `{ "error": "not_found", "message": "Portrait not found." }`

---

### POST /api/orders

**Purpose:** confirm an order for a portrait (no payment), save it, and email the owner.
**Auth:** optional (user or guest)
**Request body:**
```json
{
  "portrait_id": "a3d9b7e1-4c2f-4e8a-b1d6-9f0e2c7a5b38",
  "print_size": "12x16",
  "customer": { "full_name": "Maria Okafor", "email": "maria.okafor@outlook.com" },
  "shipping": {
    "line1": "48 Hawthorne Street",
    "line2": "Apt 3B",
    "city": "Brooklyn",
    "postal_code": "11225",
    "country": "United States"
  }
}
```
**Response:** `201`
```json
{
  "order": {
    "order_number": "PA-1042",
    "status": "emailed",
    "print_size": "12x16",
    "background": "red",
    "portrait": { "id": "a3d9b7e1-4c2f-4e8a-b1d6-9f0e2c7a5b38", "image_url": "https://xyzcompany.supabase.co/storage/v1/object/sign/petart/portraits/a3d9b7e1.png?token=..." },
    "customer": { "full_name": "Maria Okafor", "email": "maria.okafor@outlook.com" },
    "shipping": { "line1": "48 Hawthorne Street", "line2": "Apt 3B", "city": "Brooklyn", "postal_code": "11225", "country": "United States" },
    "created_at": "2026-11-29T14:06:40Z"
  }
}
```
**Error responses:**
- `400` `{ "error": "validation_error", "message": "Please fix the highlighted fields.", "fields": { "customer.email": "Enter a valid email address", "shipping.city": "City is required" } }`
- `404` `{ "error": "not_found", "message": "Portrait not found." }`
- `500` `{ "error": "order_failed", "message": "We couldn't save your order — please try again." }`

**Notes:**
- Validation: `full_name` 2–100 characters; `email` must be a valid email; `line1`, `city`, `postal_code`, and `country` are required, each at most 120 characters; `line2` is optional; `print_size` must be in the fixed list. `fields` keys use dot paths matching the request body.
- The order is inserted with status `confirmed` **before** the email is sent. The server then sends the owner email through Resend to `ORDER_NOTIFY_EMAIL`, with the subject `New PetArt order PA-1042`, an HTML body containing every order field plus a 7-day signed download link, and the full-resolution PNG attached. On success the status becomes `emailed`. On failure it becomes `email_failed`, the error is logged, and the endpoint **still returns 201**.
- Ordering the same portrait twice is allowed and creates two orders.

---

### GET /api/orders

**Purpose:** list the signed-in user's orders for `/account`.
**Auth:** required
**Request body:** none
**Response:** `200` `{ "orders": [ { ...same Order shape as above... } ] }`, newest first.
**Error responses:**
- `401` `{ "error": "unauthorized", "message": "Please log in." }`

---

### GET /api/orders/:orderNumber

**Purpose:** fetch one order, for the confirmation page `/orders/PA-1042`.
**Auth:** optional (user or guest)
**Request body:** none
**Response:** `200` `{ "order": { ...same Order shape as above... } }`
**Error responses:**
- `404` `{ "error": "not_found", "message": "Order not found." }`

---

### GET /api/admin/orders

**Purpose:** owner view of every order.
**Auth:** admin
**Request body:** none
**Response:** `200`
```json
{
  "orders": [
    {
      "order_number": "PA-1042",
      "status": "email_failed",
      "print_size": "12x16",
      "background": "red",
      "portrait": { "id": "a3d9b7e1-4c2f-4e8a-b1d6-9f0e2c7a5b38", "image_url": "https://xyzcompany.supabase.co/storage/v1/object/sign/petart/portraits/a3d9b7e1.png?token=..." },
      "customer": { "full_name": "Maria Okafor", "email": "maria.okafor@outlook.com" },
      "shipping": { "line1": "48 Hawthorne Street", "line2": "Apt 3B", "city": "Brooklyn", "postal_code": "11225", "country": "United States" },
      "is_guest": true,
      "created_at": "2026-11-29T14:06:40Z"
    }
  ]
}
```
**Error responses:**
- `401` `{ "error": "unauthorized", "message": "Please log in." }`
- `403` `{ "error": "forbidden", "message": "Not authorised." }`

**Notes:** newest first, all users and guests. `is_guest` is only present on admin responses.

---

### POST /api/admin/orders/:orderNumber/resend-email

**Purpose:** retry the owner email for an order, typically one in `email_failed`.
**Auth:** admin
**Request body:** none
**Response:** `200` `{ "order": { ...admin Order shape, status now "emailed"... } }`
**Error responses:**
- `401`, `403` as above.
- `404` `{ "error": "not_found", "message": "Order not found." }`
- `502` `{ "error": "email_failed", "message": "The email could not be sent. Check the Resend key and try again." }` (the status stays `email_failed`)

## Database schema (created by `server/migrate.js` over `DATABASE_URL`)

- `uploads`: `id uuid pk`, `user_id uuid null` (references `auth.users`), `guest_id uuid null`, `storage_path text`, `dog_check jsonb`, `created_at timestamptz`
- `portraits`: `id uuid pk`, `upload_id uuid` (references `uploads`), `user_id uuid null`, `guest_id uuid null`, `background text` (check constraint on the 5 values), `storage_path text`, `width int`, `height int`, `prompt_version text`, `created_at timestamptz`
- `orders`: `id uuid pk`, `order_number text unique` (from a sequence starting at 1001), `portrait_id uuid` (references `portraits`), `user_id uuid null`, `guest_id uuid null`, `print_size text`, `background text`, `customer_name text`, `customer_email text`, `ship_line1`, `ship_line2`, `ship_city`, `ship_postal_code`, `ship_country text`, `status text`, `email_error text null`, `created_at timestamptz`
- `rate_limit_events`: `id bigserial pk`, `kind text` (`check` or `generate`), `subject text` (`user:<id>` or `ip:<ip>`), `created_at timestamptz`, indexed on `(kind, subject, created_at)`

The backend reaches the database only through the Supabase secret key or `DATABASE_URL`, both server-side. Enable row-level security on all tables with no public policies, so the publishable key alone can't read them. The migration also creates the private `petart` storage bucket if it doesn't exist.

## Conventions

- All request and response bodies are JSON, except `POST /api/uploads`, which takes `multipart/form-data`.
- Timestamps are ISO 8601 strings (for example `"2026-11-29T14:06:40Z"`).
- IDs are UUID v4 strings. Orders are addressed by `order_number`.
- The backend never returns `user_id` or `guest_id` in response bodies. It's implicit from the session or guest header.
- `POST` returns `201 Created` with the created resource. The exception is `resend-email`, which is an action and returns `200`.
- There are no update or delete endpoints in v1. Portraits and orders are immutable from the customer's side, and no user story calls for editing or deleting them.
- Error responses use the shape `{ "error": "short_code", "message": "Human readable." }`, plus an optional `field`, `fields`, or `retry_after_seconds`. The frontend shows `message` to the user as is.
- The client IP for guest rate limiting comes from `req.ip`, with Express `trust proxy` off locally.

## What agents must NOT do

- Do not add or remove endpoints without updating this file first.
- Do not change response shapes. The frontend and backend engineers build against this document in parallel, and shape drift breaks the build.
- Do not skip JWT middleware on protected or admin routes.
- Do not call OpenAI from the frontend, or expose `OPENAI_API_KEY`, `SUPABASE_SECRET_KEY`, or `RESEND_API_KEY` to the client.
- Do not store a photo that failed the dog check.
