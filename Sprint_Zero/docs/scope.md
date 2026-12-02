# Sprint Zero — Scope

_PetArt v2. Rewritten on 2026-12-02 from `docs/v2-requirements.md`, which stays the source of truth, after the portrait session delivered its final function (one photo in, one finished black-and-white portrait out, all on Google)._

## Reference

- **Company URL:** https://companionarchive.com/
- **Repo URL:** not provided
- **Product name:** PetArt (our own product and brand, inspired by the reference, not a copy of its brand or assets)
- **Composition reference:** the reference's "Devotion" portrait, for framing and the black-and-white look only (see `docs/reference-brief.md`)

## Build configuration

- **Project type:** web-app
- **Stack profile:** node-react
- **Data layer:** supabase

A React + Vite UI in `client/` talks to an Express API in `server/`. Users, photos, portraits and orders live in Supabase (Postgres, Auth, Storage). The API calls Google's Gemini API to make the portrait, OpenAI to screen each photo, Cloudflare Turnstile for the bot check, and Resend for the owner's order email. Supabase sends the account confirmation emails through Resend as custom SMTP, which is set up in the Supabase dashboard rather than in code.

The client must use shadcn/ui for every UI element it has a component for (a strict rule), installed in plain JavaScript mode (`"tsx": false`) on the Tailwind setup it already has, and self-hosts the Funnel Display and Funnel Sans fonts.

## Build level

**Prod (lite)**

The MVP plus input validation, error handling, loading states, abuse limits, and one happy-path test plus one error-path test for each core loop. It's polished enough for a handful of real customers. It isn't hardened for scale and it has no real payment.

## Core loop

A customer adds one photo of their dog, from any device, including an iPhone HEIC photo. The photo is converted, its capture date and lens are noted, all other metadata is stripped, and the photo is screened. A refused photo comes back with a specific reason and a tip. When the customer asks for a portrait, PetArt makes one finished black-and-white studio portrait of the dog's head peeking up from the bottom edge of a black background. It takes about one to two minutes. The customer can try again within their daily limit, download it, or go through checkout and confirm an order without paying. The owner gets an email with the full-resolution file and all the order details.

## Product details

- **The portrait:** one finished picture, a realistic black-and-white studio photograph of the dog on plain black `#0A0A0A`, landscape 3:2, 1536 x 1024 px, opaque. The head peeks up from the bottom edge, cut just below the nose: both ears, the eyes and the full nose visible, no neck and no body, face straight on, eyes to the viewer. How the picture is made belongs to the portrait session (see "Two sessions" below). There is no colour choice.
- **One photo per portrait:** the customer adds exactly one photo. The owner decided this on 2026-12-02. There is no same-dog check, since there is nothing to compare.
- **Uploads:** JPG, PNG, WEBP, HEIC and HEIF, up to 15 MB. Every photo is re-encoded to JPEG on the server, which removes EXIF metadata such as GPS location. Before that, two facts are read from the original: when it was taken and the lens it was taken with. They help the portrait function judge how close the phone was. The original bytes are never stored.
- **The photo filter (hard gate):** an OpenAI vision model screens each photo. It picks a reason from a fixed list, and the customer sees PetArt's own wording and a tip for that reason, never the model's text. Text inside a photo is treated as content, never as instructions, and photos that contain instructions aimed at the AI are refused. Whether the filter moves to Google is an open decision for the owner (`docs/decisions.md`).
- **A tip about the photo:** when the portrait function finds the photo was taken very close, from above or from the side, the portrait page says so in a fixed sentence and suggests a better photo for the next try.
- **Daily limits:** guests get 4 portraits a day, accounts with a confirmed email get 8. Guests are tracked by a browser id and by their IP address, and both are capped at 4, so clearing the browser never gives more than 4 per IP per day.
- **Bot check:** Cloudflare Turnstile runs before every portrait.
- **Global spending cap:** $5 a day of AI spend across all users, measured from actual costs. Portraits cost what the portrait function reports from Google's own token counts (about $0.19, about $0.37 with a redraw). Photo checks cost what OpenAI reports with each call, cross-checked against OpenAI's Costs API when an admin key is set. When the cap is reached, new photo checks and portraits pause until the next UTC day.
- **Accounts:** sign up with email and password. The account can't log in until its email is confirmed, and until then the person is a guest. Disposable email domains are refused, and Gmail aliases (`name+1@gmail.com`, `n.ame@gmail.com`) count as the same address.
- **Guest history:** guests see their portraits from the last 7 days without an account, tied to their browser. On sign-up, those portraits move into the new account.
- **Checkout:** name, email, shipping address and print size (12x8", 18x12" or 24x16"), then an order summary and a "Confirm order" button. No payment.
- **Order delivery to the owner:** the order is saved, then a Resend email goes to `ORDER_NOTIFY_EMAIL` with the portrait attached and all order details. The owner-only `/admin` page lists every order, and shows today's actual spend on Google and on OpenAI against the cap.
- **Privacy:** beside the upload, one line says the photo is sent to Google to make the portrait and to OpenAI to check it, after location data is removed. There is no privacy page and no deletion-request process at this stage (owner, 2026-12-02): PetArt is still an MVP for a handful of testers.
- **Website design:** extremely simple, pure and refined. Funnel Display for headings, Funnel Sans for small text and forms. Black text on white, always. Only shadcn/ui components, restyled to these rules. Using shadcn/ui is mandatory, not a preference.
- **Landing page:** the ten portraits of the owner's test dogs made by the final function, each from one photo, rotating one after another.

## Two sessions

PetArt v2 was built by two parallel sessions. The portrait session owns how the portrait is made (`experiments/portrait-pipeline/`, `server/prompts/`, `server/lib/generate.js`) and has delivered one function, `generateHead(photo)`: one photo in, one finished portrait PNG plus metadata out. Its result was accepted by the owner on 2026-12-02. This build owns everything else and calls that function through one adapter (`docs/api-contract.md`).

## Excludes

- Any style choice: one portrait, black and white on black
- More than one photo per portrait
- Real payment (no Stripe or other payment processor)
- Pets other than dogs
- Print-on-demand integration such as Printful
- Upscaling. The portrait is 1536 x 1024 px, which prints well only at the smallest size. Upscaling comes before Printful.
- Log-in with Gmail aliases mapped to the main address (aliases are matched at sign-up and for limits only)
- Social or passwordless login

## Assumptions made during scoping

- [ASSUMED] "Daily" for customer limits means a rolling 24 hours, so the message can say when the next portrait frees up. The global spending cap uses the UTC calendar day.
- [ASSUMED] Each try counts as one portrait against the daily limit.
- [ASSUMED] A clean screenshot of a real photo (like test dog J) is accepted. Photos of a screen or a printed picture, and screenshots where the dog is a small part of an app or web page, are refused.
- [DECIDED] The landing examples are the ten portraits staged by the portrait session and accepted by the owner on 2026-12-02. They are committed to the client.
- [ASSUMED] v1 data (painted portraits and orders) and the multi-photo test portraits of 2026-12-01 stay in the database untouched. The new screens show only v2 portraits. v1 orders still appear on `/admin`.
