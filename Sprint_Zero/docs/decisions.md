# Decisions

_PetArt v2 compared to Companion Archive. Level: Prod (lite). Rewritten on 2026-12-01 from `docs/v2-requirements.md`; updated on 2026-12-02 for the finished portrait function (one photo, one black-and-white portrait, Google)._

## Why this document exists

PetArt is our own dog portrait brand, inspired by how Companion Archive works: upload photos, get a designed AI portrait, order a print. v1 proved the loop. v2 changes the look to one modern black-and-white portrait made from one photo, makes the site as simple as the portrait, and protects the AI bill now that free previews are worth abusing.

Each decision below is one line, with the reason after the dash. Everything is calibrated to Prod (lite): real customers, clear errors, abuse limits, no production infrastructure.

## Carried over from v1 (still true)

- **One style only** — consistency comes from one tightly controlled look, now the "Devotion"-framed head in black and white on black instead of the classical painting.
- **Dogs only, enforced by a hard filter** — rejecting bad inputs early is the cheapest way to avoid bad portraits and wasted spend.
- **Confirm instead of pay** — v2 still validates demand before taking payment.
- **The owner fulfils by hand** — orders are saved in a Printful-ready shape and emailed with the file. Printful comes later.
- **Native resolution, no upscaling** — upscaling ships together with Printful.
- **No pet name on the art, no multi-pet portraits, no memberships, discounts, tracking, reprints, public gallery or marketing stack** — none of them help prove the core loop.
- **Orders saved first, then emailed, with an admin page** — email alone can silently lose orders.
- **Server uses the Supabase secret key for data, with RLS on and no public policies** — every query is scoped to the caller in code, and the key never reaches the browser.

## The portrait (owned by the portrait session)

- **One finished picture: black and white on black `#0A0A0A`, opaque, 1536 x 1024 PNG, the head peeking up from the bottom edge, cut just below the nose** — the owner's decisions of 2026-12-01 and 2026-12-02 (requirements 7.16), not reopened here.
- **No colour choice anywhere** — the owner dropped the five colours; the swatches, the stored colour, the colour on orders and downloads, and the code that put a head on a colour are removed.
- **One photo per portrait** — the owner's decision of 2026-12-02. With one photo there is nothing for a same-dog check to compare, so it is removed.
- **This build depends only on the generator's interface (`generateHead(photo)` in, PNG plus `meta` out) and on `photoFacts(buffer)`** — the two sessions never edit the same files.
- **Everything in the portrait runs on Google's Gemini API with `GEMINI_API_KEY`, which is required at start-up even with the stub engine** — a stubbed setup can't hide a missing key until the first real portrait.
- **Any `PortraitError` is shown as `generation_failed`** — with one photo, `not_same_dog` can't be the customer's fault, and every failure gets the same "try again" answer and doesn't count.
- **The photo tip comes from `meta.photos[0].why`, mapped on the server to one of three fixed sentences** — free (the portrait function already works it out), useful (one photo means the photo decides the likeness), and no model text reaches the page. A tip before generation would need a paid reading (about 0.6 cents) per photo; not built.
- **Zero-cost stubs for development and QA: `PORTRAIT_ENGINE=stub` for generation, `AI_STUB=true` for the photo check** — limit and flow tests need many runs, and each real one costs money. The stub head stays a transparent placeholder, shown in the black frame.
- **The storage folder `heads/` and the column `head_path` keep their names; the API field becomes `image_url`** — renaming storage paths would touch live files for no gain; the API name is what readers see.

## Upload and the photo filter

- **Accept HEIC and HEIF and convert on the server with `heic-convert`** — iPhones save HEIC by default, and sharp's prebuilt binaries can't decode HEVC-based HEIC.
- **Re-encode every photo to JPEG with sharp (auto-rotated, sRGB, longest side at most 2048 px, quality 90)** — this strips EXIF metadata such as GPS location, normalises odd files, and keeps storage and model tokens small. The original bytes are never stored.
- **Before re-encoding, `photoFacts` reads the capture date and the lens from the original, and only those two values are kept, in two columns of `photos`** — the portrait function uses the lens to tell how close the phone was; neither identifies a place or a person. Tested on the owner's photos on 2026-12-02: works on HEIC and JPEG.
- **Detect the file type from its bytes, then fully decode it** — browser labels and extensions can lie, and a full decode catches truncated or corrupt files.
- **Refuse images over 50 megapixels** — protects the server against decompression bombs.
- **One photo per portrait, checked when it's added; adding another replaces it, and dropping several uses the first** — the owner's rule, with a message rather than an error when several arrive.
- **The model picks a reason code from a fixed list, and the customer sees PetArt's own message and tip for that code** — the model's free text is never shown, so it can't be wrong, rude, or hijacked in front of the customer.
- **The filter returns no free text at all** — less surface for prompt injection, and nothing tempting to display.
- **Text in an image is content, never instructions, and images containing instructions to the AI are refused (`contains_instructions`)** — prompt-injection hardening. Incidental text such as a T-shirt or a street sign is fine.
- **Fail closed** — if the model's answer doesn't parse or is inconsistent, the photo is not accepted (502, try again).
- **No breed guess shown to the customer** — it's model free text, and the portrait session owns breed identification.
- **A clean screenshot of a real photo is accepted; a photo of a screen, a print, or a web page or feed is refused** — test dog J is a screenshot of a real photo and must pass.
- ~~**The same-dog check runs once, when the customer asks for the portrait**~~ — removed on 2026-12-02 with one photo per portrait.
- **The filter test set is downloaded by a script from Wikimedia Commons, keeping only CC0, public-domain, CC BY and CC BY-SA files with attribution, plus synthetic cases made in code (blurred, darkened, instruction text added)** — openly licensed and reproducible. The images stay out of git, the manifest is committed.
- **The owner's own photos stay local only** (`qa-fixtures/`, gitignored) — personal photos, some showing people.
- **The photo filter stays on OpenAI (`gpt-4.1-mini`) until the owner decides otherwise** — the portrait moved to Google, but moving the filter is a separate decision with its own cost (see "Open: the photo filter on Google").

## Limits, accounts and abuse

- **Daily limits are a rolling 24 hours: guests 4 portraits, confirmed accounts 8** — "daily, not lifetime", and a rolling window lets the message say when the next one frees up.
- **Each try counts as one portrait; the v1 per-photo regeneration cap is removed** — the daily limit does the same job more simply.
- **Downloading and ordering never count** — they cost nothing.
- **A failed generation doesn't count** — customers shouldn't pay for our failures.
- **Guests are counted per browser id and per IP address, 4 a day each** — the owner decided clearing the browser or its cache must never give more than 4 per IP. A shared network shares those 4, and the message points to a free account.
- **Accounts are counted on the normalised email, not the user id** — several accounts made with Gmail aliases share one counter even if they slipped past the sign-up check.
- **The verified limit needs a confirmed email on a non-disposable domain, checked on the server for every request** (cached 10 minutes) — closes the gap if someone signs up directly against Supabase.
- **Cloudflare Turnstile before every generation, with Cloudflare's test keys as the default in `.env.example`** — stops scripts. The test keys let the app run and be tested before real keys exist.
- **No Turnstile on photo checks or sign-up** — photo checks are cheap and rate limited; sign-up is protected by Supabase's own email rate limit.
- **Global spending cap of $5 per UTC day (`DAILY_SPEND_CAP_USD=5`), measured from actual costs, on Google and OpenAI together** — the owner wants the real bill, not estimates. It protects the AI bill even if every other protection fails.
- **A finished portrait adds its `meta.cost.usd` as one `spend_events` row with `provider: "google"`** — the portrait function prices its own Google calls from Google's token counts; it is the figure the owner asked us to use.
- **A portrait that fails part-way is still counted: the meter also watches Google calls inside a portrait job, priced the same way, and that sum is written only when the portrait fails** — a failure can come after a picture was paid for, and `generateHead` returns no cost when it throws. For finished portraits the meter's sum is only a logged check against `meta.cost.usd`. (A cleaner fix would be for `PortraitError` to carry the cost; that is the portrait session's file.)
- **A running portrait holds $0.40 against the cap, the most one can cost, instead of the average of recent portraits** — a portrait costs $0.19 or $0.37, never in between, so an average would under-hold every redraw; the fixed worst case means the day can't end above the cap.
- **Every OpenAI call (now only photo checks) is metered in one place: `server/lib/openaiMeter.js` wraps `fetch` at server start, reads the `usage` OpenAI returns with each response, prices it from `server/data/openai-prices.json`, and records it** — it catches every call without the calling code having to report anything.
- **OpenAI's Costs API is the second source for the OpenAI part, read every 10 minutes with an admin key (`OPENAI_ADMIN_KEY`), and the higher of the two figures counts** — it is OpenAI's own number, so it catches price changes and anything the meter missed. The Google part has no second source: Google's equivalent is a billing export to BigQuery, too heavy for this level.
- **Unknown models are priced at the most expensive rate in the table** — a missing price can only make the cap stricter, never looser.
- **The holds live in the server's memory, not the database** — there is one server process, and a restart ends the jobs they were holding for anyway.
- **The app shares its OpenAI key with the experiments, and the Costs API cross-check is optional (off until `OPENAI_ADMIN_KEY` is set)** — the owner doesn't mind the spend being mixed. If the cross-check is switched on later while the key is shared, experiment spend also counts toward the $5, so a heavy experiment day could pause customers. The Google key is shared with the portrait experiments too, but nothing reads Google's own total, so experiments never count toward the cap.
- **OpenAI's own project spending limit is recommended as a backstop, set by the owner in the OpenAI dashboard** — defence in depth. Community reports disagree on whether project limits block requests or only send alerts, so PetArt's own cap is the one we rely on.
- **When the cap is reached, photo checks and generation return 503 `capacity_reached`, not 429** — it isn't the customer's fault and isn't fixed by signing up.
- **Photo checks are rate limited at 30 an hour per guest or account and 60 an hour per IP** — enough for several tries with a few refusals, not enough to farm the vision model.
- **Sign-up goes through our server (`POST /api/auth/signup`)** — so the disposable-domain and Gmail-alias checks happen before Supabase sends any email.
- **Log-in stays in the browser through `supabase-js`** — nothing to check there, and it keeps the v1 session handling.
- **Email confirmation is required (Supabase "Confirm email" on), and the person stays a guest until they confirm** — extra portraits only for real, reachable addresses.
- **Confirmation emails go through Resend as Supabase custom SMTP** — Supabase's built-in sender allows 2 emails an hour and only to team members.
- **All PetArt email is sent from the subdomain `contact.petart.store` (verified in Resend on 2026-12-01, domain bought at GoDaddy): confirmation emails as `PetArt <noreply@contact.petart.store>`, the owner's order email as `PetArt <orders@contact.petart.store>`** — a sending subdomain keeps the main domain's reputation separate, and a real domain lets Resend email anyone.
- **The disposable-domain list is a vendored copy of the CC0 list from github.com/disposable-email-domains, refreshed by `npm run update-disposable`, matching subdomains too** — no runtime dependency, and the list is reviewable.
- **Gmail normalisation applies only to `gmail.com` and `googlemail.com`: lowercase, drop dots and anything after `+`** — those are the aliases Gmail actually delivers. Other providers are matched case-insensitively only.
- **Existing accounts are found through a Postgres function over `auth.users`, callable only with the secret key** — it catches accounts however they were created.
- **Guest history lasts 7 days, and expired guest photos and portraits are deleted with their files every 6 hours, unless ordered** — keeps storage within the Supabase free tier.
- **One privacy line beside the upload says that the photo goes to Google (portrait) and OpenAI (check) and that location data is removed first** — customers' photos now leave for two AI providers; they should know before uploading.
- **No privacy page, no footer link and no deletion-request process for now** (owner, 2026-12-02) — PetArt is still an MVP for a handful of testers. A full page with retention and a deletion contact comes before real customers.
- **Claim on sign-up moves everything owned by the guest id into the account; the guest id is also saved in the new user's metadata** — so the confirmation link works when opened on another device. Claiming also runs on every log-in from a browser that holds guest history.
- **Sign-up uses the implicit flow** — the confirmation link signs the person in on whichever device opens it. The PKCE flow would only work in the browser that started sign-up, and sign-up starts on our server.

## Generation flow

- **Generation runs in the background: `POST /api/portraits` returns 202 and the client polls** — a portrait takes 45 to 125 seconds, longer than a comfortable synchronous request, and a reload no longer loses it.
- **Portraits still marked "generating" after 10 minutes are marked failed on server start** — covers a restart in the middle of a job.
- **Downloads and order files are the stored portrait as it is, no compositing or re-encoding** — the portrait is already finished.
- **The order file is copied once at order time to `orders/<order_number>.png`** — guest clean-up can never break an order.

## Website design

- **Funnel Display for headings and Funnel Sans for text and forms, as woff2 files committed in `client/src/assets/fonts/` with their OFL licence** — self-hosted, no third-party font requests.
- **shadcn/ui is mandatory for the website: every UI element comes from shadcn/ui when it has a component for it, installed in plain JavaScript mode (`"tsx": false`) on the existing Tailwind v4 setup, with no other UI library** — a strict rule set by the owner. One component system, and the repo's no-TypeScript rule holds.
- **No themes (changed by the owner on 2026-12-01): the site is black on white only, with shadcn's default neutral tokens and `#0A0A0A` as the black** — keep it simple. Since 2026-12-02 the portrait itself is black and white, so the site has no colour at all.
- ~~**The five themes are CSS variables on `<html data-theme>`, mapped onto shadcn's tokens**~~ — superseded.
- ~~**One colour drives the portrait background everywhere, remembered in `localStorage` as `petart_colour`**~~ — removed on 2026-12-02: there is no colour. A leftover `petart_colour` or `petart_theme` value is removed from `localStorage` once.
- **The portrait frame is black `#0A0A0A`** — the same black as the portrait, so the picture and any letterboxing read as one; the stub's transparent placeholder shows on it too.
- **The landing page rotates through one portrait per test dog (A to J), the set the portrait session made with the final function, one photo each, accepted by the owner on 2026-12-02 and committed to the client** — the owner wants every dog shown; they are generated portraits, not personal photos.
- **`make-landing-examples.mjs` takes one photo per dog (the one the portrait session used, overridable per dog), runs without the OpenAI meter and prints `meta.cost.usd` per portrait** — matches what a customer can do; the meter only sees OpenAI. Photos with people may be sent as they are (owner's decision 5 in requirements 7.16), so nothing is left out for that reason any more.
- ~~The rotation pauses on hover or tap and when the user prefers reduced motion~~ — **changed 2026-12-02 after the owner's test: the examples keep rolling every 5 seconds whatever the mouse does, with previous/next arrows, dots, swipe and keyboard arrows.** The pause button was removed at the owner's request; visitors who prefer reduced motion still get the changes without the fade. The large frame meant the mouse was almost always over it, so it looked stuck on one dog.
- **`LIMIT_EXEMPT_IPS` lifts the daily portrait limit for listed IPs; `server/.env` lists this computer (`::1`, `127.0.0.1`)** — the owner asked not to be limited while testing (2026-12-02). The $5 spending cap still applies to everyone. On a public host it must hold the owner's public IP instead, since every local visitor shares `::1`.
- **The portrait page shows the stage a portrait has reached (from the portrait function's `onStep`, kept in server memory) with a running clock** — a one-to-two-minute wait must visibly move, or it looks broken (owner, 2026-12-02).
- **Routes: `/portraits` replaces `/account` (which redirects), and each portrait has its own page `/portraits/:id`** — guests now have history too, so "account" was the wrong name, and a page per portrait survives reloads during generation.

## Housekeeping

- **The 4 HEIC files in the repo root are converted to JPEG in `qa-fixtures/` with macOS `sips`, then deleted only after the owner confirms** — they aren't in git, so deletion is permanent.

## Database

- **Migration `002_v2.sql` is additive** — v1 rows (uploads, painted portraits, orders) stay. The v2 screens list only v2 portraits. v1 orders still show on `/admin`.

## Frontend build notes (v2)

- **shadcn/ui set up with the CLI in JavaScript mode (`radix-nova` style, Radix base, `"tsx": false`), components in `client/src/components/ui/`** — the owner's strict rule; no TypeScript files, `jsconfig.json` carries the `@/` alias.
- **`cn` comes from shadcn-ui's own `cn` package (what the CLI installs today) instead of `clsx` + `tailwind-merge`** — it is the shadcn stack's drop-in for those two, and keeping the CLI's output means future `shadcn add` runs stay consistent.
- **Themes removed from the client on 2026-12-01 (the owner's change: no themes, the site is always black on white, the five colours are only the portrait's background); the theme lines below are marked superseded.**
- **The CLI's Geist font and `next-themes` were removed; the generated `sonner.jsx` always uses the light style** — Funnel is the brand font, and there is no theme to follow. (Originally it read our own ThemeProvider; superseded.)
- **`shadow-md` removed from the generated Select popup** — the design has no shadows; a hairline ring stays.
- **Funnel Display and Funnel Sans woff2 files (latin and latin-ext, variable weight 300 to 800) copied from `@fontsource-variable` 5.3.0 into `client/src/assets/fonts/` with `OFL.txt`, loaded by `@font-face` in `index.css`** — self-hosted, no font package at runtime, no Google requests.
- ~~**Each theme sets four values (`--paper`, `--ink`, `--heading`, `--on-ink`) and every shadcn token is derived from them**~~ — superseded: `index.css` has one token set on `:root`, `#0A0A0A` for foreground and primary, white background, neutral greys for borders (`#E0E0E0`), inputs and muted text.
- **Error text is black (`--destructive` = `#0A0A0A`), marked by an icon and bold text rather than red** — no coloured text anywhere on the site. (Originally the theme colour; superseded.)
- ~~**The white theme is mapped onto shadcn's `dark:` variant**~~ — superseded: `dark:` now maps to a `.dark` class that PetArt never sets, so a system dark-mode setting can't restyle the shadcn components.
- ~~**No colour transition on the page body**~~ — superseded: picking a colour no longer changes the page at all.
- ~~**The portrait colour lives in `PortraitColourProvider`**~~ — removed on 2026-12-02 with the colours.
- **Drop area: a plain element around a shadcn Button and a hidden shadcn `Input type="file"`** — shadcn has no drop zone component.
- **Turnstile: a plain container, Cloudflare's script loaded by us with explicit render, `execution: "execute"` and `appearance: "interaction-only"`; each attempt resets and runs the widget for a fresh token, then resets it again** — shadcn has no captcha component, and the contract wants one single-use token per `POST /api/portraits`.
- **Landing cross-fade: stacked plain `<img>` (or the drawn SVG placeholder) layers inside the portrait frame; the dots are shadcn Buttons** — shadcn's Carousel needs Embla (an extra dependency) and slides rather than fades.
- **The landing reads `src/assets/examples/index.json` and the images through `import.meta.glob`, so a missing file means placeholders, not a broken build; the other examples mount once the first image has loaded** — the backend writes these files later.
- **The generating state shows a time-based progress bar that eases towards 95% and never claims to be done** — the API reports no progress; a fixed bar would look stuck.
- **`GET /api/usage` carries no message, so the limit text on `/create` comes from a small map of the contract's 429 strings (`src/lib/messages.js`), with the first number taken from `daily_limit`; a real 429 from `POST /api/portraits` is shown exactly as sent** — the page shows the limit before the customer tries, as story 11 asks. If the verified limit ever changes from 8, the guest string's "8 a day" must change with it.
- ~~**A failed portrait with `failure: "different_dogs"` offers "Change photos"**~~ — removed on 2026-12-02 with the same-dog check.
- **The order confirmation shows the order's `file_url` inside the 3:2 frame** — it is exactly the print the customer ordered, with no extra request for the portrait.
- **Pages wait for the session check before calling the API** — otherwise a signed-in customer's first request would go out as a guest and their own photos or portraits would come back as not found.

**One-photo change (2026-12-02)**

- **/create holds exactly one photo; dropping or picking several uses the first and shows "One photo per portrait. We used the first one."; the file input keeps `multiple` so that case can happen and be tested; the photo id lives in the URL as `?photo=<id>`** — story 5, and a reload keeps the photo.
- **Adding a photo replaces the current one, even while it is still being checked; a late answer for the replaced photo is ignored** — no stale "Looks good" on the wrong photo.
- **A `?photo=<id>` that can't be reloaded shows the contract's `photo_missing` text** — one wording for a photo that is gone.
- **The portrait frame is always `#0A0A0A` with no border; the colour context, swatches, colour list and the shadcn Toggle and ToggleGroup files are removed** — there is no colour, and only the swatches used the toggles.
- **The photo tip shows under the portrait as a plain sentence with an info icon, not as an alert** — it is advice for the next photo, not an error.
- **"Use a different photo" is on both the ready and the failed portrait pages; "Try again" is hidden when `photo_available` is false** — story 8.
- **Checkout's summary shows the print size where the colour used to be.**
- **Admin cross-check "failing" reads "OpenAI reports $C, updated N minutes ago (the latest check failed)", or "OpenAI cross-check failing, no figure yet"** — the stories give no wording for this state.
- **`petart_colour` and `petart_theme` are removed from `localStorage` at start-up in `main.jsx`** — replaces the old colour provider's migration.

## What we'd add next

1. Stripe payment at checkout.
2. Printful, with upscaling to print resolution.
3. A customer confirmation email for each order, from the verified domain.
4. Cats and other pets.

## Backend build notes (v2)

_Added by the backend build on 2026-12-01. Each is a tradeoff made while implementing `docs/api-contract.md`._

- **File-check refusals use the `photo_refused` shape: `file_too_large` is 413; `invalid_file_type`, `unreadable_image` and `image_too_small` are 422** — one shape for every refusal, so the client shows `message` and `tip` the same way.
- **The upload stops at 15 MB as the bytes arrive, so an oversized file is `file_too_large` whatever its type** — the server never buffers more than 15 MB per request.
- **A missing or empty `turnstile_token` is 400 `turnstile_failed` without calling Cloudflare; a Cloudflare network error also counts as a failed check** — fail closed, and no wasted round trip.
- **A guest at both limits gets `daily_limit_reached`; `network_limit_reached` only when just the IP is at its limit** — the browser's own count is the clearer message.
- **The limit is checked again inside a single in-process lock right before the generation events are inserted** — two parallel requests can't both slip under the limit. One server process is assumed, as for the spend holds.
- **While a portrait is generating, its rate-limit event ids are kept in `portraits.metadata.rate_limit_event_ids`** — the restart sweep can then delete exactly those events, since `rate_limit_events` has no portrait column. The generator's metadata replaces them when the portrait is ready.
- **v1 portraits (`photo_id is null`) are 404 on `GET /portraits/:id`, the download and `POST /orders`; v1 orders are still served on `GET /orders/:n` and `/admin`** — the new screens only show v2 portraits.
- **Validation messages not in the contract: "Password must be at most 72 characters", "Choose a print size: 12 x 8, 18 x 12 or 24 x 16 in"** — same style as the contract's messages. ("Choose one of the five colours" went with the colours.)
- **Removing a photo is client-only; there is no DELETE endpoint** — the contract has none, and unused photos expire with the 7-day clean-up.
- **Guest scoping (last 7 days) applies to every guest lookup, including `GET /orders/:n`** — the contract's scoping rule, applied uniformly.
- **The clean-up deletes only v2 guest portraits (with `photo_id`); v1 rows are never touched** — v1 stays for history.
- **Photo checks record two `check` events (main subject and IP); generations record `generate` events** — reuses the existing `rate_limit_events.kind` values, so that table stays unchanged.
- **Stubbed checks (`AI_STUB=true`) take no spend hold, like the stub engine** — they make no OpenAI call. The cap itself still applies, so the 503 path can be tested with stubs.
- **The meter maps dated model names (`gpt-4.1-2025-04-14`) to the table's base name, and takes the model from the request's form data for image edits (whose response has no `model`)** — every PetArt call is priced from the table.
- **Image-model output tokens count as image output unless OpenAI splits them; a cached image input rate is also in the table** — matches OpenAI's pricing page for `gpt-image-2.6-sunburst`.
- **`gpt-5.5` is priced at $5 input, $0.50 cached and $30 output per million tokens, confirmed on OpenAI's pricing page on 2026-12-01; `gpt-image-2.6-sunburst` at $8 image input, $30 image output, $5 text input (matches requirements 7.5)** — the contract asked for these to be looked up at build time.
- **Before a hold is released, the job waits for its spend rows to be written** — the cap never briefly forgets a finished portrait's cost.
- **Today's measured spend is summed in code from `spend_events` in pages of 1,000 rows, and hold averages are cached for a minute** — Supabase's API has no aggregates by default, and this avoids another database function.
- **The Costs API call itself is not metered** — it isn't a model call and has no token usage.
- **The `photos.check` column is quoted in SQL (`"check"`), and the portrait `failure` check allows null** — `check` is a reserved word, and `failure` is null unless the portrait failed.
- **The stub engine draws a simple flat dog head (fawn, darker features) touching the bottom edge** — readable on black; it is also the landing placeholder.
- **`tests/confirm-link.mjs` makes a "signup" link (falling back to a magic link) and refuses emails with no account** — it can never create an account or change a password.
- **The filter test set's synthetic cases are made from downloaded Commons dog photos, not the owner's photos; `evaluate.mjs` never sends IMG_2619 or IMG_6694, and tests IMG_7132 as its left half (dog B) and right half (the other dog) against group B** — the owner's privacy decision, and a concrete reading of "both dogs of IMG_7132 versus group B".
- **The landing script names each example by the letter before the dash in `qa-fixtures/dogs/<letter>-<name>/`, and isn't held back by the spend cap; since 2026-12-02 its spend isn't counted either (it runs on Google without the meter)** — `--yes` is the owner's explicit approval, and its cost is printed.
- **`image-size` was removed from the server's dependencies** — sharp now does all image work.

**One-photo change (2026-12-02)**

- **A failed portrait whose Google meter shows $0 writes no spend row; the stub never writes one** — a $0 row adds nothing to the cap.
- **The Google spend row's `model` is `"gemini-3-pro-image + gemini-4-hydrogen"`, and a failure row's `usage` is `{provider, usd, readings, pictures, source: "meter"}`** — `spend_events.model` is not null, and the source says which figure was used.
- **If `generateHead` finished but storing the result failed, the row is still `meta.cost.usd`; the meter's sum is used only when `generateHead` threw** — the money was spent either way.
- **`PORTRAIT_HOLD_USD` is read from the environment with a default of 0.40; there is no averaging.**
- **The claim, the restart sweep and the clean-up touch only v2 rows (`photo_id is not null`)** — v1 rows stay as history.
- **Intake reads the image header for the size check, runs `photoFacts` on the original, then decodes and re-encodes in one pass (a corrupt file fails there as `unreadable_image`)** — no 50-megapixel image decoded twice.
- **The order email drops the Colour and Photos used rows.**
- **The capacity tests insert $5.01, not $5.00** — the gate allows spend at or under the cap.
- **`evaluate.mjs` now sends every photo in `qa-fixtures/dogs/`, including those with people** — decision 5 in 7.16; its cost is still quoted before `--yes`.
- **Unit tests (`npm test`, offline) swap Supabase, storage and rate-limit modules for fakes through require's cache** — production code has no test hooks.
- **Migration 003 was applied to the live database on 2026-12-02.**

## Paid test findings (2026-12-01)

- **The photo check states that people are never dogs and that a person holding or hugging the dog is accepted** — the first real evaluation refused the owner's photos of dogs G and H, each held by a person, as `multiple_dogs`. Four openly licensed "person with their dog" photos now pass.
- **The vision schema has an `is_artwork_or_object` flag that maps to `not_a_photo` in code** — the model kept answering `not_a_dog` for dog statues and plush toys even when told not to. With the flag, all statue, toy and painting cases get the right reason and tip.
- **16 downloaded test images were relabelled by hand after looking at them, and an image can now expect a list of reasons or "any refusal"** — Wikimedia search returned frames without dogs as "paintings", a blank TV as "screens", an African wild dog as "single dog". The `reviewed` field in the manifest says why for each.
- **New test category `people-with-dog` (expected: accepted), and `download-fixtures.mjs --only <category>` adds one category without overwriting hand-corrected labels; `evaluate.mjs --match <text>` re-runs a subset cheaply.**
- ~~**Dog G (IMG_4524) and dog H (IMG_3269) photos are held back from OpenAI until the owner decides**~~ — settled on 2026-12-02: photos with people may be sent as they are (requirements 7.16, decision 5).
- **Known: IMG_5434 (dog A, photographed from straight above) is refused as `face_not_visible`** — arguable; dog A has two other accepted photos.

## Open: the photo filter on Google (for the owner to decide)

The portrait now runs only on Google; the photo filter (`server/lib/photoCheck.js`) still runs on OpenAI's `gpt-4.1-mini`. Nothing moves without the owner's go.

**What moving it would involve.** The check would ask `gemini-4-hydrogen`, the reading model the portrait function already uses, through the same Google Interactions API, with the same fixed schema and the same prompt (prompt-injection rules, the reason list, the people-with-dog rule, the artwork flag). The server's decision order and the fixed messages stay as they are. Then the evaluation would run again over the whole filter test set to see whether the two fixes made for OpenAI still hold, with a second round if a reason drifts. Once nothing calls OpenAI, `OPENAI_API_KEY`, the OpenAI meter, its price table, the Costs API cross-check and `OPENAI_ADMIN_KEY` can go, and the privacy line names Google only.

**What it would cost.** Per photo checked: about $0.005 on Google (the portrait session measured about 0.6 cents for one reading of one photo), against about $0.0012 today. That is about four to five times more, but still under 3% of a $0.19 portrait. The evaluation: 59 test-set images plus 19 of the owner's photos, 78 checks, about $0.45 per round, so about $0.45 to $0.90. Each run is quoted before it goes.

**What it would gain.** One provider, one key and one bill; a simpler privacy text; no OpenAI meter to keep. The same reading could also say what kind of photo it is (close, from above, from the side), so the photo tip could show at upload, before any money is spent on a portrait, instead of after.

**What it would risk.** The filter was tuned on OpenAI and passes every category today. Gemini may draw some lines differently (statues, screens, people with dogs) and need its own fixes. A Google reading with thinking may also take a few seconds longer per photo. There is no Costs API cross-check on Google, so the filter's spend would rest on Google's token counts, as the portrait's already does.

**Recommendation.** Move it, after this round of website changes is built and tested, as its own step: port the check, run one quoted evaluation (about $0.45), fix what drifts, then remove OpenAI.
