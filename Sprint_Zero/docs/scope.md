# Sprint Zero — Scope

## Reference

- **Company URL:** https://companionarchive.com/
- **Repo URL:** not provided
- **Product name:** PetArt (our own product, inspired by the reference — not a copy of its brand or assets)

## Build configuration

- **Project type:** web-app
- **Stack profile:** node-react
- **Data layer:** supabase

A React+Vite UI talking to an Express API, with users, orders, and portrait files stored in Supabase (Postgres, Auth, Storage). The Express API also calls OpenAI for dog detection and portrait generation, and Resend for the order email. Beyond the four standard Supabase keys, the backend `.env` needs `OPENAI_API_KEY`, `RESEND_API_KEY`, `ORDER_NOTIFY_EMAIL` (the owner's address), and `ADMIN_EMAIL` (the account allowed on `/admin`).

## Build level

**Prod (lite)**

The MVP plus input validation, error handling, loading states, rate limits, and one happy-path test plus one error-path test for the core loop. It's polished enough for a handful of real customers, but it isn't hardened for scale and it has no real payment.

## Core loop

A customer uploads a photo of their dog. The backend first checks that the photo really contains a dog and rejects anything else before it's stored. It then generates one classical oil-painting style portrait of that specific dog on a solid background the customer picked (black, white, red, green, or blue). The customer reviews the portrait, can regenerate it or change the color, and then goes through checkout and confirms the order. They don't pay. On confirmation the order is saved, and the owner gets an email with the full-resolution portrait and the order details.

## Product details

- **Single product:** a classical portrait (Renaissance/Baroque oil-painting style, dog in a dignified pose, painterly lighting) on a solid background color. The background choices are black, white, red, green, and blue. No other styles exist in v1.
- **Dog-only filter (hard gate):** the uploaded photo goes to an OpenAI vision model before anything else. The image is rejected with a clear message, and never stored or sent to generation, if it has no dog, more than one dog, a cartoon or drawing of a dog, a non-dog animal, a human-only photo, an unreadable or too-small image, or NSFW content. The check returns a structured verdict (is_dog, count, confidence, reason). Only accepted photos continue. Other pets are out of scope for v1, but the filter should be easy to widen later.
- **Generation:** the OpenAI image-edit model uses the uploaded photo as reference, with one carefully engineered, version-controlled prompt template so the output is consistent every time. Only the background color varies. The prompt must keep the specific dog's breed, coat color, markings, and eye color.
- **Resolution:** the highest native resolution the model offers. There's no upscaling in v1, so the output is below true 4K.
- **Checkout:** collects the customer's name, email, shipping address, and print size or format (display only, nothing charged), then shows an order summary and a "Confirm order" button. There's no payment step.
- **Order delivery to the owner:** the order is saved to Supabase, then a Resend email goes to `ORDER_NOTIFY_EMAIL` with the full-resolution portrait (attached, plus a signed link) and all the order details. A simple owner-only `/admin` page lists every order and its status, so nothing is lost if an email fails.
- **Accounts:** customers can sign up or log in, or check out as a guest. Signed-in customers can see their past portraits and orders. Guests give their email at checkout.
- **Rate limits (everyone):** generation and upload are rate limited per user and per IP for guests, for example a few generations per hour and a daily cap. When a customer hits the limit they get a clear message.

## Excludes

- More than one portrait style, or any style picker beyond the five background colors
- Real payment (no Stripe or other payment processor)
- Pets other than dogs in v1
- Print-on-demand integration such as Printful (planned as the next step after v1)
- Upscaling to true 4K (planned before the Printful integration)

## Assumptions made during scoping

- [ASSUMED] "Prod but not full prod-ready" maps to the Prod level, minus deployment hardening, monitoring, and scaling work.
- [ASSUMED] Resend sends the email, since it's simple and has a free tier. The sending domain can start as Resend's test sender, which only delivers to the account owner's own address. That's fine here because the only recipient is the owner.
- [ASSUMED] Uploads and generated portraits live in Supabase Storage (private bucket, signed URLs).
- [ASSUMED] The print sizes offered at checkout are a fixed display list (for example 8x10", 12x16", 18x24"). They're recorded on the order but nothing is priced or charged.
- [ASSUMED] Each upload allows up to 3 regenerations to control API cost. The exact limits are configurable.
- [ASSUMED] An order moves through the statuses `confirmed` → `emailed` (or `email_failed`), so a later Printful integration can add `sent_to_printer` and so on.
