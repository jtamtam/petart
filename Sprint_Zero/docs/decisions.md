# Decisions

_Sprint Zero build compared to Companion Archive. Level: Prod (lite)._

## Why this document exists

PetArt is our own pet portrait brand, inspired by how Companion Archive works: upload one photo, get a designed AI portrait, order a print. Companion Archive is a full e-commerce business with about 20 styles, payments, printing partners, memberships, and marketing. PetArt v1 has one job, which is to prove that a single classical dog portrait can be generated reliably and that people will confirm orders for it.

Every cut below protects that core loop (dog photo, dog-only check, portrait, confirmed order, owner notified) or defers work that only makes sense once demand is proven. This is the document to read to see what was left out on purpose and why.

## Scope decisions

### One portrait style instead of a catalogue

- **Reference does:** offers about 20 named styles, each with its own look and product page.
- **We chose to:** offer one classical oil-painting portrait, varied only by five background colors (black, white, red, green, blue).
- **Reason:** the core loop depends on getting *one* look right every time. A single, heavily tuned prompt is how we get consistency, and the scope explicitly excludes more styles.

### Dogs only, enforced by a hard filter

- **Reference does:** supports dogs, cats, and horses, and relies on its terms of service to refuse unsuitable photos.
- **We chose to:** accept only real photos of exactly one dog, checked automatically before anything is stored or generated.
- **Reason:** the scope names the dog-only filter as part of the core loop. Rejecting bad inputs early is the cheapest way to avoid bad portraits and wasted generation cost.

### Confirm instead of pay

- **Reference does:** takes card payment through Stripe at checkout.
- **We chose to:** run a full checkout form with no payment step. "Confirm order" saves the order and emails it to the owner.
- **Reason:** the scope excludes real payment. The goal is to validate demand and output quality first, and a manual order flow is enough for a handful of real customers.

### Owner fulfils by hand instead of a print partner

- **Reference does:** sends orders automatically to a US print partner for production and shipping.
- **We chose to:** email the owner the full-resolution file and order details, and keep every order on an admin page.
- **Reason:** the scope excludes Printful for v1 and names it as the next step. Orders are stored in a structured way so they can be handed to Printful later without a redesign.

### Native resolution instead of print-ready 4K

- **Reference does:** prints up to 40x60 inches, which implies high-resolution or upscaled files.
- **We chose to:** deliver the highest resolution the image model produces directly.
- **Reason:** the scope excludes upscaling for v1. Native output is enough for small prints and for judging quality, and upscaling is planned before Printful.

### Fixed print sizes, no formats or frames

- **Reference does:** offers canvas or poster or digital, framed or unframed, black or white frames, and four canvas sizes.
- **We chose to:** record one of three print sizes on the order, with no format, frame, or price choices.
- **Reason:** with no payment and manual fulfilment, extra options only add checkout complexity without testing the core loop.

### No pet name on the artwork, no multi-pet portraits

- **Reference does:** some styles print the pet's name, and some show several pets.
- **We chose to:** generate a single dog with no text.
- **Reason:** text and multiple subjects are where image models fail most often. Leaving them out keeps the one style consistent, as the core loop needs.

### No membership pricing, discount codes, or express option

- **Reference does:** gives free members 37% off, accepts discount codes, and sells a $29 express upgrade.
- **We chose to:** have none of these. Accounts exist only to keep your portraits and orders together.
- **Reason:** with no payment there's nothing to discount. These are revenue levers to add with Stripe.

### Optional account, with guest checkout kept

- **Reference does:** lets guests check out and gives accounts saved portraits and order tracking.
- **We chose to:** do the same. Guests can create and order, and signed-in users also see their past portraits and orders.
- **Reason:** the scoping answer asked for both. Making sign-up optional keeps friction low for first-time and gift buyers.

### Rate limits on everyone

- **Reference does:** has no visible limits. It absorbs the cost of free previews.
- **We chose to:** limit photo checks and generations per guest (by IP) and per account, plus at most 3 regenerations per upload.
- **Reason:** every preview costs real money, and a small v1 can't absorb abuse. The scoping answer asked for limits "in every case".

### No tracking page, status emails, or reprint guarantee

- **Reference does:** sends order-status emails, has a tracking page, and offers paid lifetime reprints.
- **We chose to:** show a confirmation page with an order number. Orders are listed in the customer's account and on the owner's admin page.
- **Reason:** fulfilment is manual in v1, so there's no carrier status to track. Reprints only matter once prints are being sold at volume.

### No save-for-later links or public archive gallery

- **Reference does:** keeps unpurchased portraits for 30 days through a link, and publishes a numbered public gallery of customer portraits.
- **We chose to:** keep portraits in the signed-in account (or the guest's browser session) and publish nothing.
- **Reason:** neither is part of the core loop, and a public gallery raises consent questions we'd rather settle deliberately later.

### No marketing stack

- **Reference does:** uses email capture popups (Klaviyo), ad tracking (Meta Pixel), and seasonal promo banners.
- **We chose to:** skip all of them.
- **Reason:** they don't affect whether the core loop works, and they'd add privacy obligations before there's anything to market.

## Technical decisions

### Stack: React + Vite frontend, Express backend, Supabase (Postgres, Auth, Storage)

- **We chose:** a React (Vite) frontend in `client/` and an Express API in `server/`. Supabase holds the database, login and sessions, and the private storage bucket for photos and portraits.
- **Reason:** the owner chose Supabase so that real customer orders live in a hosted database they can inspect from the Supabase dashboard, and so that images are stored safely outside the laptop. Sprint Zero ships from a small set of stacks so the build stays predictable.

### Image provider: OpenAI for both the dog check and generation

- **We chose:** an OpenAI vision model returns a structured verdict on whether this is a single real dog, and the OpenAI image-edit model generates the portrait from the uploaded photo using one fixed, version-controlled prompt template.
- **Reason:** one provider and one key cover both jobs. Using the photo as a reference image keeps the specific dog's markings. All AI calls happen on the server, so the key never reaches the browser.

### Orders: database first, then email through Resend, plus an admin page

- **We chose:** each order is saved before the email is attempted, and its status records whether the email went out. An owner-only `/admin` page lists all orders.
- **Reason:** email alone can silently lose orders. Saving first means nothing is lost and orders are already shaped for Printful.

### Rate limiting kept in the database

- **We chose:** count generation attempts per account or per IP in Supabase, rather than in the server's memory.
- **Reason:** the limits survive server restarts and can be inspected or reset from the dashboard.

### Testing: Playwright via MCP, plus API tests

- **We chose:** the QA sub-agent drives the real UI through Playwright MCP (sign-up, login, logout, the protected page, then the upload-to-confirm flow) and runs API integration tests against the contract.
- **Reason:** browser-driven tests catch the real customer journey, including the auth dance. At the Prod level each loop also gets one error-path test, which here is a non-dog photo being rejected.

### Build level: Prod (lite)

- **We chose:** Prod, without deployment hardening, monitoring, or scaling work.
- **Reason:** the owner wants a handful of real customers to use it, which needs validation, clear errors, loading states, and rate limits. It doesn't need production infrastructure yet.

## What we'd add next

1. **Stripe payment at checkout.** It turns confirmed orders into revenue and is the main reason for v2.
2. **Printful integration, with upscaling to print-ready resolution.** It automates fulfilment end to end. The two ship together because large prints need the extra pixels.
3. **A customer confirmation email from a verified domain.** It builds trust and needs only a DNS step plus one template.
4. **Cats and other pets.** This means widening the filter and tuning the prompt per species, reusing the whole pipeline.
5. **A second style or the pet name on the artwork.** These are the first catalogue expansions, once the classical style is proven.

## Build-time clarifications

- `regenerations_left` = `max(0, min(3, 4 - portraits))`. The first portrait is free and not counted as a regeneration, so the counter shows 3 both before and right after it. This line was added after the tech-lead review found the contract examples contradicted each other.
- Preview downloads are PNG (the native model output), not JPG. No conversion step is needed.

## Frontend build notes

- Routes follow `docs/user-stories.md` (`/create`, `/account`, `/admin` and so on) instead of mounting the product under `/app/*`. `/create`, `/checkout/:portraitId`, and `/orders/:orderNumber` are open to guests. Only `/account` and `/admin` are protected, and both send people back to where they started after login.
- Error boundaries use React Router's `errorElement` on every route (a data router via `createBrowserRouter`). That keeps the "hooks only, no class components" rule while still catching render errors per page.
- Forms check fields when the user submits, not with a disabled submit button. The stories expect clicking "Create account" or "Confirm order" to show inline messages, so the button stays clickable until the request is in flight.
- The signup button reads "Create account" (story 1 copy) rather than the generic "Sign up". Its testid is still `signup-button`.
- Checkout inputs use the API's dot paths as `name` (for example `customer.email`, `shipping.city`), so `fields` errors from a 400 map straight onto the inputs. Print size defaults to 8x10".
- `/create` keeps the accepted upload in the URL (`?upload=<id>`) and refetches it on reload. A 404 (for example, a guest who has since signed in) clears the param and asks for a new photo.
- Picking a different color after the first portrait doesn't generate on its own. The customer picks a color and then presses "Try again". This keeps every paid generation an explicit click.
- The landing page nav has "How it works" and "Features" anchors but no "Pricing" link, because PetArt v1 has no pricing.
- Client-side photo checks (type, 15 MB, 512 px shortest side via `Image()`) use the server's exact messages. If the browser can't decode the image, the server decides.

## Backend build notes

- **Image model default is retired.** OpenAI no longer serves `gpt-image-1` (the API returns "model does not exist"). The code keeps the contract's default, but `server/.env` and `server/.env.example` set `OPENAI_IMAGE_MODEL=gpt-image-1.5`, its direct successor. It supports the same `1024x1536` size, `quality: "high"`, and `input_fidelity: "high"` (used to keep the dog's markings). The contract's env default should be updated to `gpt-image-1.5`.
- **Server uses the secret key for data.** The contract enables RLS with no policies, so the publishable key can't read the tables. Route handlers therefore use the server-only secret-key client, scoping every query to the caller's `user_id` or `guest_id` in code. The key never reaches the client.
- **Rate-limit events are reserved, then given back on failure.** A check or generation event is inserted before the OpenAI call (so parallel requests can't slip past the limit), and deleted if OpenAI fails (502). Rejected photos keep their event, as the contract says.
- **429 wording.** Guests always get "You've reached the limit for now — try again later, or sign up for more." Signed-in users get "You've reached today's limit — try again tomorrow." for the daily cap, and "You've reached the limit for now — try again later." for the hourly caps (generation and photo checks), since "today's limit" would be wrong for an hourly window.
- **Undecodable files** (for example a `.jpg` that isn't really an image) return 400 `invalid_file_type`. The real type is read from the file bytes, not the browser's label.
- **`shipping.line2`** comes back as `""` when it was left empty, so the response shape is always a string.
- **Seed has no portraits or orders.** Making sample portraits would need paid OpenAI calls, so the seed only creates the demo customer and (if missing) the admin account.

## Post-QA fixes

- Logout now navigates to `/` before clearing the session, so logging out from `/account` or `/admin` lands on the home page (story 4) instead of being caught by the protected-route redirect.
- A 401 from `GET /api/me` (expired or revoked token) now ends the local session, so the user is sent to `/login` instead of seeing a "Log out" header on a broken page.
- The server's fallback image model is now `gpt-image-1.5`, matching the contract, since `gpt-image-1` was retired.
- Known quality note for the prompt's next version: background colors come out very dark and heavily vignetted, red in particular. A `classical-v2` prompt should lighten the color descriptions and soften the edge darkening.
