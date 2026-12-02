# PetArt v2 requirements

The single list of everything agreed for v2, so nothing depends on one chat session.
Every new session on v2 starts by reading this file. When an item is decided or done,
update it here first. Spec files (`scope.md`, `prd.md`, `decisions.md`,
`user-stories.md`, `api-contract.md`) are rewritten from this list once the portrait
method is settled, and the user reviews them before any code is written.

Status legend: **agreed** (decided, not built), **open** (needs a decision), **done**.

---

## 1. The portrait

| # | Requirement | Status |
| - | ----------- | ------ |
| 1.1 | Realistic studio photograph of the dog, not a painting. Since 2026-12-01: in black and white. The user's first rule (2026-12-01): the portrait stays as close to the real dog as the photos allow, with every other constraint in this table kept. | agreed |
| 1.2 | Background: plain black `#0A0A0A`, the same in every portrait. (Replaces "flat vivid colour" on 2026-12-01.) | agreed (noir-v1) |
| 1.3 | ~~Five colours.~~ Dropped by the user on 2026-12-01: there is one portrait, black and white on black, in the manner of the reference's "Devotion". No colour choice. | dropped |
| 1.4 | Landscape, 3:2. Print sizes at checkout: 12x8", 18x12", 24x16". | agreed |
| 1.5 | Composition: the head peeks up from the bottom edge, in the spirit of the reference "Devotion" framing. Both ears complete, eyes and the full nose visible. No neck, no chest. Lots of empty colour above. Two changes agreed 2026-12-01 after the first sheets: long hanging ears (Bernese, Cavalier, hound) may run off the bottom edge, as in the reference; and the frame is cut just below the nose, so the **mouth is no longer shown** (peek-v2, section 7.9). Cutting at the nose is what removed the neck on dog B and the "cut jaw" on dog A. | agreed (peek-v2) |
| 1.6 | Face perfectly straight: square to the camera, no turn, no tilt, symmetrical. Agreed 2026-12-01: the lens sits slightly above the dog and the dog looks up into it, because that is what makes the peek. | agreed |
| 1.7 | Eyes look directly at the viewer, with this dog's own expression when it looks at its owner. | agreed |
| 1.8 | Eye line. Superseded by peek-v2 (section 7.9): holding the eye line fixed while also showing a consistent amount of face below forced head size to vary with muzzle length (flat-faced dogs came out larger). In peek-v2 the **nose** is the fixed anchor and head **size** is set by the distance between the eyes; the eye line now floats a little by breed (62-78% of the frame), because a flat-faced dog's eyes sit closer to its nose. The noses line up in every portrait. | changed (nose is now the anchor) |
| 1.9 | ~~Generate the dog once and composite onto colours in code.~~ No longer needed: with one black background the whole finished picture is generated in one pass, backdrop included, which is the reference's own method. `generateHead` now returns the finished, opaque picture. | superseded (noir-v1) |
| 1.10 | ~~Customers can upload several photos of the same dog (up to 4).~~ Changed by the user on 2026-12-02: ONE photo per portrait, no multiple upload. `generateHead` takes one photo and refuses more (section 7.17). | changed: one photo; portrait function done, upload side to follow |
| 1.11 | Identify the breed and describe the dog precisely (markings, eyes, ears, expression) from all photos before generating. | done (in `generateHead`, returned as `meta.dog`) |
| 1.12 | ~~Same-dog check across photos.~~ No longer needed with one photo per portrait (2026-12-02). The check that the photo shows exactly one dog stays with the upload filter. | dropped with 1.10 |
| 1.13 | Automatic quality check after generation, on the finished frame (nose visible, no extra objects, ears matching, eyes to the viewer, no neck or body anywhere around the head), plus straightness measured in code: a head turned to one side fails (nose more than 14% of the eye distance off-centre), smaller turns and tilts are corrected. A piece of neck the check still finds is traced, faded and the frame checked again; any failure after that means one redraw. | done (all ten test dogs pass, nine on the first picture) |
| 1.14 | **The generation method itself.** Recipe noir-v3 (sections 7.14 to 7.16), all on Google's Gemini API: each photo is judged for how far its geometry can be trusted (view, camera distance worked out from the lens and the size of the head, portrait mode, the dog's age) and given a role; the dog is described from tight face crops; Nano Banana Pro draws the dog naturally in black and white from those crops; the reading model finds eyes and nose and traces the outline of the head; code straightens the head, sizes it by the distance between the eyes, crops just below the nose with the nose on a fixed line, fades to black whatever lies outside the head's outline (neck, shoulders, the back behind the head) and lays the same shadow over every portrait; the finished frame is checked. Nothing of the head is ever redrawn after the drawing. Built as `generateHead` in `server/lib/generate.js`, spec in `server/prompts/noir-v3.js`. | done: all ten test dogs made end to end and passing; the user accepted the result on 2026-12-02 ("it's good enough") |
| 1.15 | Models: everything runs on Google with one key, `GEMINI_API_KEY`. Nano Banana Pro (`gemini-3-pro-image`; the two names are the same model) draws the portrait, and `gemini-4-hydrogen` does the reading: judging photos, describing the dog, finding eyes and nose, checking the result. Decided by the user on 2026-12-01 ("let's go full nanobanana", then "we drop openai"). History: OpenAI shut down `gpt-image-1.5` on 2026-12-01; noir-v1 and noir-v2 ran on `gpt-image-2.6-sunburst` with `gpt-5.5` reading. | done; `generateHead` uses no OpenAI |

## 2. Upload and the photo filter

| # | Requirement | Status |
| - | ----------- | ------ |
| 2.1 | Accept HEIC/HEIF uploads and convert server-side. Every photo is re-encoded to JPEG, which also strips EXIF metadata (GPS location). Built and tested 2026-12-01 (HEIC from iPhone converts; stored JPEG has no EXIF). Added 2026-12-02: before re-encoding, `photoFacts(buffer)` reads the capture date and the lens (35mm equivalent) from the original upload; those two values are kept with the photo (nothing else from EXIF, never GPS) and passed to the portrait function as `{ buffer, takenAt, focal35 }`. Checked on the owner's photos: HEIC and JPEG both give the lens when the camera wrote it. | done (lens data built 2026-12-02) |
| 2.2 | When a photo is refused, tell the user why with a specific reason and a tip. The model picks from a fixed list of reasons; we show our own wording, never the model's free text. Built 2026-12-01: 16 fixed reasons with tips (`server/lib/refusals.js`); the model returns no free text. | done |
| 2.3 | Prompt-injection hardening: text inside an image is content, never instructions; images containing instructions are flagged and rejected. Built 2026-12-01; the instruction-text test images are refused as `contains_instructions`. | done |
| 2.4 | Review and harden all upload checks (type by content, size, minimum dimension, decode, rate limit, vision check). Built 2026-12-01 (`server/lib/photoIntake.js`). | done |
| 2.5 | Filter test set: openly licensed images fetched by a download script (other animals, toys, statues, paintings and cartoons of dogs, wolves and foxes, multiple dogs, humans only, blurry, dark, screenshots, images with injected text), plus the user's own photos kept local only. Built 2026-12-01: `server/tests/filter/` (download script, hand-checked manifest, evaluation). Last runs: all categories pass after two prompt fixes; known miss IMG_5434 (dog A from above) refused as face_not_visible. | done |
| 2.6 | The user's 10 dog groups (section 6) are the test set for the photo filter and the likeness evaluation. ~~Same-dog check~~ dropped on 2026-12-02 with one photo per portrait (row 1.12): `sameDog.js`, its error `different_dogs` and its evaluation cases go. Photos with people may be sent as they are (decision 5 in 7.16), so G and H are no longer held back. | dropped; same-dog check removed 2026-12-02 |
| 2.7 | One photo per portrait (row 1.10, 2026-12-02): the create page takes one photo, `POST /api/portraits` takes one `photo_id`, the stories and the migration go back to one photo. | done |
| 2.8 | The photo filter (`server/lib/photoCheck.js`) still runs on OpenAI (`gpt-4.1-mini`). Moving it to Google too is the owner's decision; options and cost are in `docs/decisions.md` ("Open: the photo filter on Google"). Not moved without his go. | open |
| 2.9 | Tip from the kind of photo (optional, free): the portrait function reports `meta.photos[0].why` (`close-up`, `view from above`, `side view` or `most trustworthy view`). The portrait page turns the first three into a fixed tip such as "Taken very close: a photo from a step back gives a truer portrait." The code is mapped on the server to a fixed value; no model text reaches the page. | done |

## 3. Limits, accounts and abuse

| # | Requirement | Status |
| - | ----------- | ------ |
| 3.1 | Daily limits (not lifetime): guests 4 portraits per day, verified accounts 8 per day. Built and tested 2026-12-01. | done |
| 3.2 | Guests are tracked by IP plus a browser id, not IP alone. Both are capped at 4 a day: clearing the browser or its cache never gives more than 4 per IP per day (decided 2026-12-01; a shared network shares those 4). Built and tested 2026-12-01. | done |
| 3.3 | Cloudflare Turnstile bot check before generation. Built 2026-12-01 with Cloudflare test keys; real keys deferred by the user (not in production). | done |
| 3.4 | Global daily spending cap across all users, to protect the AI bill. $5 per day to start. Measured from actual costs, not estimates (decided 2026-12-01). Built and tested 2026-12-01 for OpenAI: meter + gate, Costs API cross-check off until an admin key is added. Changed 2026-12-02: portraits now run on Google, which the OpenAI meter does not see. Each finished portrait adds its `meta.cost.usd` (Google's own token counts, priced by the portrait function) to the day's total and to the admin totals; a portrait that fails part-way adds what its Google calls cost up to the failure, priced the same way. Photo checks stay metered on OpenAI. | done; checked with one real portrait on 2026-12-02: Google reported $0.183, the meter measured $0.1825, one row written |
| 3.11 | Privacy note: customers are told, in one line beside the upload, that their photo is sent to Google (Gemini API) to make the portrait and to OpenAI to check it, and that location data is removed first. No privacy page and no deletion-request process at the MVP stage (owner, 2026-12-02). | done |
| 3.5 | Email confirmation required. An account cannot log in until confirmed; until then the person is a guest. Extra portraits only after confirmation. Built and tested 2026-12-01. | done |
| 3.6 | Confirmation emails sent through Resend as Supabase custom SMTP (built-in sender allows only 2 emails per hour and only to team members). Sending domain `contact.petart.store` verified in Resend; Supabase SMTP connected and a test email received on 2026-12-01 (it landed in junk; a DMARC record is suggested). | done |
| 3.7 | Block disposable email domains. Built and tested 2026-12-01. | done |
| 3.8 | Treat Gmail aliases (`name+1@gmail.com`, dots) as the same address. Built and tested 2026-12-01. | done |
| 3.9 | Guests see their previous portraits without an account, tied to the browser id. Guest history expires after 7 days. Built and tested 2026-12-01. | done |
| 3.10 | On signup, the guest's portraits move into the new account. Built and tested 2026-12-01. | done |

## 4. Website design

| # | Requirement | Status |
| - | ----------- | ------ |
| 4.1 | Fonts: Funnel Display for headings and Funnel Sans for small text and forms, self-hosted in the client (font files added to the repo). Built 2026-12-01 (woff2 + OFL in `client/src/assets/fonts/`). | done |
| 4.2 | Extremely simple, pure and refined. Built 2026-12-01. | done |
| 4.3 | ~~Visible theme switcher with the five colours.~~ Changed by the user on 2026-12-01: no theme switcher. The website is always black text on white. The five colours are only the portrait's background. Built and tested 2026-12-01 (QA: every page black on white). | done |
| 4.4 | ~~Green text uses `#00A651` for headings and `#007A3D` for body text.~~ Dropped on 2026-12-01 with 4.3 (no coloured text). | dropped |
| 4.5 | ~~Picking a background changes only the portrait, never the site.~~ Dropped 2026-12-02 with row 1.3: there is no colour choice. The swatches, the stored colour (`petart_colour`), the colour on orders and downloads, and the code that composes a head onto a colour are removed. | dropped; colour code removed 2026-12-02 |
| 4.6 | Landing page shows real example portraits of the user's dogs. Built 2026-12-01 with colour switching; changed 2026-12-02: the portraits are finished black-and-white pictures, so the landing page rotates through them with no swatches. | done |
| 4.7 | Which of the user's dogs is the landing example: all of them, committed to git (agreed 2026-12-01). The example rotates through one portrait per dog (A to J), each made from ONE photo of that dog, as a customer's would be (2026-12-02). New set made on 2026-12-02 by the final function, all ten dogs, staged in `experiments/portrait-pipeline/out/landing/` in the form the page reads (`<dog>.png`, `<dog>.webp`, `index.json`); the website side copies them into `client/src/assets/examples/` once the user approves them. The older set in that folder is from earlier recipes. | done; set copied and script changed 2026-12-02 |
| 4.8 | **Strict rule (MUST):** use only shadcn/ui components for the website UI, whenever shadcn has a component for the job. Install in plain JavaScript mode (`"tsx": false` in `components.json`) to respect the repo's no-TypeScript rule; it sits on the Tailwind setup the client already uses. Restyle the components to the theme rules above rather than adding other UI libraries. Built 2026-12-01; QA audit passed (only shadcn components, `"tsx": false`). | done |

## 5. Housekeeping

| # | Requirement | Status |
| - | ----------- | ------ |
| 5.1 | Convert the 4 HEIC files in the repo root to JPEG in `qa-fixtures/`, then delete the originals (they are not in git, so deletion is permanent). Converted to `qa-fixtures/IMG_2261.jpg`, `IMG_6378.jpg`, `IMG_6694.jpg`, `IMG_7119.jpg`; originals deleted with the user's OK on 2026-12-01. | done |
| 5.2 | Personal photos never go into git. | done (gitignored) |
| 5.3 | `GEMINI_API_KEY` is required: in `REQUIRED` in `server/env.js`, in both `.env.example` files and in `server/README.md`. `OPENAI_API_KEY` stays required while the photo filter runs on OpenAI (row 2.8). | done |
| 5.4 | Stale leftovers of the colour version go: comments in `server/lib/portraitEngine.js` ("peek-v1, transparent head"), `composite.js`, `colours.js`, the colour lists in the client. The stub engine still returns a placeholder head. | done |

## 6. The user's test dogs

Photos live in `qa-fixtures/dogs/<group>/` inside the project folder (originals, HEIC included). That folder is gitignored: personal photos, some showing people, never go into git. The groups were confirmed by the user. IMG_7132 is in `qa-fixtures/dogs/multiple-dogs/`.

| Dog | Photos |
| --- | ------ |
| A. Black-and-white bulldog type, white blaze | IMG_2601, IMG_2619, IMG_5401, IMG_5434, IMG_6694, IMG_8470 (puppy) |
| B. Fawn bulldog, black mask | IMG_7131, IMG_7134, IMG_0289, left dog in IMG_7132 |
| C. Bernese Mountain Dog | IMG_4870, IMG_4872 |
| D. Brindle shepherd mix | IMG_6401, IMG_6407 |
| E. Black mastiff type | IMG_8509, BDD78047 |
| F. Cavalier King Charles Spaniel | IMG_7133 |
| G. Jack Russell Terrier | IMG_4524 |
| H. French Bulldog | IMG_3269 |
| I. Black-and-white pointer type | IMG_1390 |
| J. Black-and-tan hound | IMG_2934.PNG (screenshot) |

IMG_7132 shows two dogs of the same breed in different colours (the right one appears nowhere else): use it as a "multiple dogs" rejection test.

## 7. Portrait method

Scripts are in `experiments/portrait-pipeline/`.

### 7.1 What the first spike taught us

What works:
- gpt-image-1.5 with several reference photos and `background: transparent` gave realistic heads with clean fur edges. That model was shut down by OpenAI on 2026-12-01; its replacement is gpt-image-2.6 (see 7.4).
- A first step that describes the dog (breed, markings, eye expression) as JSON improves likeness and the gaze.
- A strict "passport photo" pose instruction gives straight faces most of the time.
- Compositing onto flat colours in code makes the five colours pixel-identical.

What does not work:
- Asking the model to crop at a precise point (inconsistent).
- Generating a full head and cutting it in code: it looks like a random crop of a photo rather than a composed portrait.
- Measuring landmarks (eyes, nose, mouth) with gpt-4.1: too imprecise (identical nose positions returned for different dogs).

### 7.2 How the reference most likely makes "Devotion" (investigated 2026-12-01)

What they say publicly. Their terms describe the service as "AI-powered portrait generation" and state that uploaded photos "are transmitted to third-party AI providers (including Google Gemini)". The product page says the portrait is "made from one photo, down to every marking" and "lit like a studio photograph", and the customer sees the result free before paying.

What the site does. A customer uploads one photo, watches a short waiting screen with fixed messages ("Dimming the studio lights", "Setting the black backdrop", "Waiting for the peek", "Finding the catchlight in their eyes", "Developing the print"), and gets a finished picture in under a minute, with a retry button and a daily free limit. The page code their site sends to every browser shows one request per portrait: the photo and the name of the style go in, the finished picture comes back. Older styles on the site also send a fixed reference picture for the style; Devotion sends none, so its recipe is held on their server.

What the pictures show. I studied 13 published images; three are full-size 3:2 examples and could be measured. Percentages are of the frame height from the top, or of the frame width.

| Example | Top of head | Eye line | Head width | Where the bottom edge crosses the face |
| ------- | ----------- | -------- | ---------- | -------------------------------------- |
| Labrador type, drop ears | 49% | 68% | 75% | just under the nose, mouth not visible |
| Golden Retriever, drop ears | 55% | 77% | 61% | through the middle of the nose |
| Tabby cat, erect ears | 44% (ear tips) | 77% | 60% | under the mouth |

In the framed product shots a French Bulldog and a Boxer are cut under the mouth, a Corgi, a Border Collie and a Cavalier just under the nose. Erect ears are complete; drop ears always run off the bottom edge. No neck is ever visible.

The camera is slightly above the dog and close to it, which makes the nose large and the forehead a dome. The head is square to the camera with no turn and no tilt, and the dog looks up into the lens from under its brow, often with a sliver of white under the iris. That upward look is the peek. The light is one soft source from the upper left, the far side of the face falls into shadow, each eye carries a small catchlight in the same place, and the eyes are sharp while the nose and ears are slightly soft. The backdrop is near-black (grey level 16 to 24 out of 255) with a soft vignette, and the lower part of the head sinks into that darkness.

Conclusion. They generate the whole finished picture in one pass with a Gemini image model: one customer photo plus a fixed recipe per style (a prompt, plausibly with a fixed reference picture), output directly at 3:2 with the backdrop included. There is no cut-out, no compositing and no measured placement. That it is AI and that Gemini is involved is their own statement; the single pass is near-certain from the flow and the timing; the fixed reference picture is an inference from how their older styles work; the exact model version is unknown.

Their consistency has four sources. The recipe never changes. A dog peeking over the bottom of the frame is a classic studio-photography picture that image models know well. Black and white on a black backdrop hides differences: the shadow swallows the place where the head meets the frame. And the examples on the site are chosen. Even so, the measurements above show the framing is a consistent type, not a fixed template: the eye line moves by 9 points and the bottom edge lands anywhere from mid-nose to under the mouth.

Limits of this investigation. Their terms forbid automated collection of their content and any attempt to obtain the prompts or settings behind their styles. Nothing here comes from calling their generation service, and we will not do that. The copies of their pages and example pictures used for this study were deleted afterwards. None of their images is used as an input or an asset, and PetArt keeps its own colours and brand.

### 7.3 Why our attempts looked like a random crop

We asked for a different photograph. The first spike specified a passport photo: camera level with the face, 85mm lens, flat light, everything sharp. A passport photo cut at the mouth is a passport photo with the bottom missing. In the reference the peek is in the pose and the camera (lens slightly above and close, dog looking up from under its brow); the frame edge simply lands where that picture ends.

The model never saw the final frame. It drew a floating head on a tall canvas and code moved it into a landscape frame afterwards, so the perspective, the light and the size of the head were chosen for a different picture.

PetArt is also harder than the reference in three ways. A vivid flat colour hides nothing, where their black backdrop hides the bottom edge. We require the full nose and the mouth every time, where they often cut at the nose. And we want the same eye line in every portrait, which they do not achieve.

### 7.4 Proposed method: compose in frame, then register ("peek-v1")

The principle is taken from the reference and the precision is added by us: the model composes the peek inside the final 3:2 frame, and code then measures the result and corrects only its size and position.

1. Prepare (code, free). Convert HEIC, apply rotation, shrink to 1536 px on the long side, strip metadata.
2. Describe (one vision call). From all photos: breed, coat, every marking, eyes, ear type, expression, and the same-dog check. This step already works.
3. Generate in frame (one image call). Model `gpt-image-2.6-sunburst`, landscape 3:2, transparent background. The inputs are the dog photos plus PetArt's own layout guide, a plain 3:2 canvas we draw ourselves that marks the zone for the head, the eye line and the bottom edge. The prompt describes a photograph, not a cut-out: lens slightly above and close, head square to the camera, the dog looking up into the lens with its own expression, soft studio light with a gentle direction, and a frame whose bottom edge ends just under the lower lip. The model draws the head already sitting on the bottom edge, so nothing is cut afterwards.
4. Register (code, free). The transparent cut-out is measured exactly: centre line, width, where it touches the bottom edge. The head is then scaled around the bottom-centre point until the eye line sits on the fixed height. Scaling around that point keeps the model's own edge on the bottom of the frame, so registration can never produce a visible cut. The five colours are composited in code.
5. Check (one vision call) and one silent retry: nose and mouth visible, no neck, collar or objects, face square, eyes to the viewer, measurements within tolerance.

Two parts are unproven and are what the first rounds test. The first is how to hand the layout to the new model: in words only, as a guide image among the inputs, or as the model's `markup` overlay on a blank canvas. The second is finding the eyes precisely enough to register the eye line, since gpt-4.1 could not. I will compare a newer vision model reading against a ruler grid with plain image analysis of the cut-out, both checked against positions marked by eye. If neither is accurate to about 1.5% of the height, the layout guide alone holds the eye line and the check rejects outliers.

If gpt-image-2.6 cannot hold the layout, the fallback is the model family the reference uses (Gemini). It has no transparent output, so it would need a background-removal step, plus a Google key and the user's consent to send photos to Google. It is not part of this plan.

### 7.5 Test plan and cost

OpenAI charges gpt-image-2.6 at 30 dollars per million image output tokens, 8 dollars per million image input tokens and 5 dollars per million text tokens. The number of tokens per picture is not published for 2.6 where I could read it, so the figures below are estimates from the previous model family (about 0.05 dollars for a medium 1536x1024 picture and 0.19 for a high one, plus one to three cents per input photo). The first call of each round reports the real usage, and I stop and report if a round is heading more than 50% over its estimate.

| Round | What it answers | Calls | Estimate | Ceiling |
| ----- | --------------- | ----- | -------- | ------- |
| 0 | Does 2.6 give a clean transparent head, and what does one picture really cost? | 1 medium picture, dog A | 0.10 | 0.15 |
| 1 | Which way of giving the layout holds the framing? | 3 variants x dogs A, B, C at medium quality, 3 descriptions | 1.00 | 1.50 |
| 2 | Is the look right at full quality? Also the eye-line comparison sheet (free). | Best variant x dogs A, B, C at high quality | 0.90 | 1.20 |
| 3 | Does it generalise and repeat? | Dogs D to J at high quality, plus dog A three more times | 2.90 | 3.60 |

Total about 5 dollars, ceiling 6.50. Every round ends with a contact sheet showing each portrait on all five colours.

### 7.6 Decisions taken by the user (2026-12-01)

1. Sending photos to OpenAI: yes. The two photos that show people's faces (IMG_2619, IMG_6694) are left out.
2. The pose: yes, the lens sits slightly above the dog and the dog looks up (row 1.6 updated).
3. Drop ears: yes, long hanging ears may run off the bottom edge (row 1.5 updated).
4. Budget: up to 10 dollars for the test rounds, each round announced first. Spend is logged in `experiments/portrait-pipeline/out/ledger.jsonl`.
5. Image model: move to the latest OpenAI image model (row 1.15).
6. Studying the reference's public pages is fine with the user (the project is for an online course). We still never use their images as inputs or assets.

### 7.7 Notes for the other session

- `generateHead` sets its own models from `server/prompts/peek-v2.js` (`gpt-image-2.6-sunburst`, `gpt-4.1`, `gpt-5.5`), so it does not read `OPENAI_IMAGE_MODEL`. But the **legacy** `generatePortrait` still does, and `server/.env` still names the shut-down `gpt-image-1.5`: change it to `gpt-image-2.6-sunburst` until the routes move to `generateHead`.
- `sharp` is already in `server/package.json` (^0.35.6) and installed. Done.
- Print size (online only for now, per the user 2026-12-01): 1536x1024 is only 64 dpi at 24x16". gpt-image-2.6 accepts custom sizes up to 3840 px on the long side; a larger size is untested and raises the cost per portrait. Not needed while the image stays on screen.

### 7.8 Results and the method as built (2026-12-01)

What the rounds showed. The new model composes the peek inside the 3:2 frame from words alone: the layout guide image and the `markup` overlay gave no better framing than the plain prompt, so the simplest variant was kept. `gpt-5.5` finds the pupils and the lip line to within a few pixels, which gpt-4.1 could not, so the registration step works. Across the ten test dogs the eyes land on the same line, and repeat runs of dogs A, B and C give the same framing with small differences in head size.

The interface. `generateHead(photos)` in `server/lib/generate.js` takes 1 to 4 photo buffers and returns `{ png, width, height, meta }`: a 1536x1024 PNG with a transparent background, and metadata holding the prompt version, the models, the description of the dog, the framing numbers and the quality result. It throws a `PortraitError` with code `bad_input`, `not_same_dog` or `no_image`. `onColour(png, colour)` gives the head on one of the five colours for print files; in the browser the PNG can simply sit on a coloured box. The v1 `generatePortrait` export is kept unchanged until the routes switch over.

The framing rules, now in `server/prompts/peek-v3.js` (see 7.9 for why v1's rules were replaced). The nose sits on a fixed line at 86% of the height, so the frame ends just below it. Head size is set so the distance between the pupils is 27% of the frame width, held within a 56-80% head-width band so a flat face is not shrunk away and a narrow-eyed dog is not blown up. Upright ears keep 6% of empty colour above them, and the drawn head must always run past the bottom edge. A clear head tilt of more than 2 degrees is straightened; more than 6 degrees fails the check.

### 7.9 peek-v2: the fix after the first review (2026-12-01)

The user reviewed the peek-v1 sheets and flagged two things. Head size varied by breed in the wrong direction (the French bulldog H came out larger than the English bulldog B); and dog A's lower jaw looked "cut", while dog B showed a sliver of neck.

Both came from the same cause. peek-v1 held the eyes on one line and the lips on another. The distance from the eyes to the lips is the muzzle, which is short on a flat-faced dog and long on a hound, so forcing both lines made the model's head scale with muzzle length: short muzzle, big head. And cutting at the mouth meant the frame passed through the jowls and, on some dogs, the top of the neck, which reads as a hard edge on a flat vivid colour (the reference hides this edge in a black backdrop; we cannot).

peek-v2 changes two things, both free (same generated heads, only the placement step changed):

1. **Size is set by the distance between the eyes**, not the muzzle. Eye spacing tracks the skull, not the muzzle, so every breed comes out a similar size. Measured on the ten test dogs, inter-pupil distance ran from 18% to 29% of the frame before this; after, head widths sit in a 50-74% band. H is no longer the biggest.
2. **The frame is cut just below the nose**, not the mouth. The jaw and the neck are above the cut, so neither can appear. The nose is a stable landmark and lines up in every portrait. The cost is that the mouth is no longer shown (row 1.5) and the eye line now floats a little by breed (row 1.8).

This was confirmed end-to-end through `generateHead` on dogs H, A and B: all three pass, with no neck, no cut jaw, and consistent size. The free comparison across all ten dogs is `experiments/portrait-pipeline/out/review/v2-nose.jpg`.

What is still short of the reference, and is a generation-quality matter rather than framing: likeness from a single small photo is weaker (H's eyes can look glassy), and some heads read a little generic. That depends on the image model (we are on OpenAI by the user's choice; the reference uses Gemini) and on the prompt, and is the next thing to push on if the user wants.

Cost and time. One portrait costs about 0.06 to 0.10 dollars for the picture (more photos cost more), about one cent for the description, and one vision call for the check whose price was not verified (logged with a deliberately high guess of two to three cents). A portrait takes 35 to 40 seconds, or twice that when the silent retry fires. The test rounds cost about 2.75 dollars in total against the 10 dollar budget, including that guess.

Known weak points. Dogs with a very flat face (B, H) show a little of the neck beside the jowls. Head width varies with the breed, from 53% to 76% of the frame, because the eyes and the mouth are what is held constant. Likeness from a single small photo is weaker (H's eyes came out glassy). Whether the look is right is the user's call: the sheets are in `experiments/portrait-pipeline/out/review/`.

### 7.10 peek-v3: the look (2026-12-01)

After approving the v2 framing the user asked for the quality of the reference. Side-by-side sheets of each dog's real face against its portrait showed that likeness was already fair; the gap was the photograph. Ours were level, evenly lit mugshots. The reference is shot from above with the dog rolling its eyes up to the lens, which is the whole emotion of the picture.

peek-v3 changes three things in `server/prompts/peek-v3.js` and `server/lib/generate.js`:

1. The prompt describes that photograph: camera about 30 degrees above and close (35mm), chin low, eyes up with a crescent of white, nose large in the lower part of the frame, one soft light from above-left with a gentle fill, shallow depth of field. The nose is asked for at 70% of the frame, higher than its final 86%, so the model always draws enough muzzle below the nose to crop into; when it was asked for at 86% the model stopped drawing there and two heads floated.
2. The image model is shown tight face crops instead of whole photos. One `gpt-5.5` call per photo finds the head and rates the face; crops with a rating of 6 or more and a face of at least 250 px are used, best first, otherwise the single best one. A dog that is small in its photo now arrives with detail (dog D's dark muzzle came out right only after this).
3. Heads are larger (pupil distance 27% of the width, band 56-80%), with the two safety rules above.

Checked on all ten dogs (`out/review/5-all-dogs-peek-v3.jpg`, likeness in `likeness-v3-1.jpg` and `-2.jpg`) and end-to-end through `generateHead` on dogs D, F and B (`6-production-function-v3.jpg`): all passed, B after one silent retry. A portrait now costs about 0.06 to 0.07 dollars for the picture plus about one cent per uploaded photo for the face crop, one cent for the description and one to two cents for the check, and takes about 40 seconds (80 with a retry). Total spent on tests so far: about 5.20 dollars of the 10 dollar budget; the early vision calls were logged at twice their real price, so the true figure is lower.

Gemini (Nano Banana Pro, `gemini-3-pro-image`), which the reference uses, was offered by the user and has not been tried: no Google key is configured. It costs about 0.13 dollars per picture, has no free tier for image models, and has no transparent output, so it would need a background-removal step that the OpenAI model does not. It is worth a side-by-side only if the v3 look still falls short.

### 7.11 noir-v1: one black-and-white portrait on black (2026-12-01)

The user rejected the colour version (dog E came out with one ear folded back) and decided the product is a single portrait: black and white on a black background, in the manner of the reference's "Devotion". The five colours, the transparent head and the instant colour switch are dropped (rows 1.2, 1.3, 1.9).

This removes our hardest problem. On a vivid colour the place where the head meets the frame is exposed; on black the shadow side and the bottom of the head melt into the backdrop, which is exactly how the reference hides it. So the whole picture is now drawn in one pass, backdrop included. Everything learned earlier is kept: the top-down "peek" photograph, face crops as inputs, head size from the eye distance, the nose on a fixed line (88% of the height), the ear margin, the quality check and the silent retry.

The folded ear had a precise cause: the description step had written "the left ear sometimes folds back, as seen in the first photo", and the image model copied it. The description now records only what is permanent (ears in their natural resting carriage, the same on both sides; no open mouths, squints or tilts), the prompt repeats the rule, and the quality check fails a picture whose ears do not match.

Two placement details changed for a whole picture. Areas uncovered by the move are filled with the picture's own black, and the black is then lifted to exactly `#0A0A0A` so every portrait shares one background. And when the model draws the nose too low to leave room beneath it, the nose is allowed to sit lower (down to 94%, the frame cutting through it as the reference often does) before the head is enlarged; this fixed a head that had been blown up to 109% of the frame.

Results. All ten dogs: `experiments/portrait-pipeline/out/review/7-noir-all-dogs.jpg`. Through `generateHead` on dogs E, G and H: all passed first time, E with matching ears. A portrait costs about 0.08 to 0.10 dollars all in and takes 30 to 45 seconds.

OpenAI against Gemini (Nano Banana Pro, `gemini-3-pro-image`), same prompt, dogs A, C, E, H, one picture each: `8-noir-openai-vs-gemini.jpg`. Gemini's tones are rich, but it ignored "square to the camera" on two of four (A tilted and turned, E turned), gave H the breed's usual round ears instead of its own pointed ones, costs 0.13 dollars per picture against about 0.06, and needs a second provider. On this small sample it is not better, so noir-v1 stays on OpenAI. The Gemini call is kept in `experiments/portrait-pipeline/bw.mjs` for a rematch.

For the other session. `generateHead` keeps its name and its `{ png, width, height, meta }` shape, but `png` is now the finished opaque picture (`meta.transparent` is false, `meta.background` is `#0A0A0A`). Compositing it onto any colour returns the same picture, so nothing breaks, but the colour choice in the site, the stored `background` per order and the five-colour theme rules in section 4 no longer have a portrait to match and need a decision from the user. The stub head in `portraitEngine.js` is still a transparent placeholder.

Spend on tests so far: about 6.65 dollars on OpenAI (logged, of the 10 dollar budget) and about 0.55 dollars on Google.

### 7.12 Open problems and next steps (handoff, 2026-12-01)

The user's review of noir-v1 (`out/review/7-noir-all-dogs.jpg`): dogs E, H, I and J are right, and F is fine. Dog A's head is wrong. Dogs B and D still show the neck. Dog C is "very weird": the bottom of the face looks extremely fat. Dog G is acceptable but not fully straight. The user also wants shadow used to our advantage, the way the reference uses it.

Problem 1, the wrong photos lead (dog A). The face-crop step ranks photos by sharpness and size only. For dog A it put first IMG_8470, a blurred-background portrait-mode shot from June 2024 when the dog was a puppy, 18 months older than the rest, and second IMG_2601, a close-up in which the head fills the frame and the wide lens enlarges the nose and shrinks the skull. The image model took its proportions from those two. Nothing in the recipe yet asks whether a photo can be trusted for the shape of the face. The two photos held back because a person is in them (IMG_2619, IMG_6694) include an ordinary-distance view of the adult dog.

Next steps for problem 1, in order:
1. Judge every photo for trust in its geometry, not only its quality: add to the per-photo check whether it is a close-up with lens distortion (head filling more than about half the short side), a portrait-mode or depth-effect shot, the dog's apparent age, and the view (frontal, three-quarter, profile, from above).
2. Read the capture date before the metadata is stripped; prefer the newest photos and leave out one that is much older when the dog was visibly younger.
3. Give the photos roles in the prompt: proportions from the most trustworthy photo, markings and coat from all of them, and a distorted close-up marked as "detail only".
4. Use the photos that contain people too. The user confirmed on 2026-12-01 that they may be sent as they are, with no cropping first (this replaces the earlier rule of leaving them out). The face-crop step still cuts each photo down to the dog's head before the image model sees it.
5. Test on dog A with different sets of photos, a few cents each, and let the user say which result is his dog: he is the only ground truth for likeness.

Problem 2, the neck (dogs B and D). The model draws the body behind a broad head even when told not to, and in a whole picture there is no cut-out to remove it from.

Next steps for problem 2, cheapest first:
1. Light, not anatomy: describe the lighting so that only the face is lit and everything behind the cheeks is in complete darkness, which is how a real low-key photograph hides the neck.
2. Burn it out in code: ask the check for the points where the cheeks end on each side, and fade everything below and outside that line to the background black. Free to try on the existing pictures of B and D.
3. Check and retry: add "neck or shoulders visible" to the quality check on the finished frame.
All three can be combined. The first changes the picture, the second guarantees the result, the third catches what is left.

Problem 3, the fat muzzle (dog C). Two things added up. The prompt asks for a 35mm lens at 40 cm, which enlarges whatever is nearest the camera, and on a big long-muzzled dog that is the whole lower face. And dog C's eyes are close together for the size of its head, so sizing by eye distance enlarged the picture by 1.29, the most of any dog. Next steps: ask for a longer lens from further away (around 85mm), so the muzzle keeps its true proportion; and cap how much the eye-distance rule may enlarge a picture, falling back to head width for dogs with narrow-set eyes.

Problem 4, not fully straight (dog G). The tilt rule only looks at the line through the pupils and leaves anything under 2.5 degrees alone, and nothing measures a head turned slightly to one side. Next steps: also measure the turn (how far the nose sits from the midpoint of the eyes) and the line from between the eyes to the nose, correct smaller tilts, and retry when the head is turned, since a turn cannot be fixed by rotating the picture.

Shadow as a tool (user's request). In the reference one soft light comes from the upper left, the far side of the face falls into shadow, the lower part of the head sinks into the black, and the backdrop is very slightly lighter behind the head (grey 16 to 24 of 255) with darker corners. noir-v1 lights the face more evenly and asks for a perfectly even black. Next steps: write the shadow into the prompt as the thing that hides the neck, the jaw and the bottom edge; then finish in code with the same shadow in every portrait (a fixed darkening toward the bottom and the far side, and the faint lift behind the head), so the look is consistent whatever the model returns. This is the same work as steps 1 and 2 of the neck problem.

All four problems and the shadow were worked on the same day: see 7.13.

### 7.13 noir-v2: the fixes (2026-12-01)

The recipe is `server/prompts/noir-v2.js`, carried out by `generateHead` in `server/lib/generate.js`. The experiments are `experiments/portrait-pipeline/noir2.mjs` (rounds) and `review2.mjs` (sheets). Sheets for the user: `out/review/9-free-tests.jpg` (code fixes on the old pictures), `11-dog-A-options.jpg`, `12-fixes.jpg` (B, C, D, G before and after) and `13-nano-banana-pro.jpg`.

Photo selection (dog A). One vision call per photo now also answers how the photo was taken: the view (frontal, three-quarter, profile, from above, from below), whether it is a close-up, whether it is a portrait-mode shot, how old the dog looks, and whether both eyes show. The capture date is read from the photo before it is stripped. Code turns this into a trust score for the shape of the head, leaves out a photo taken more than a year before the newest when the dog was visibly younger, and gives each remaining photo a role that is written into the prompt: the head's shape from the most trusted photo, markings and coat from the others, a close-up marked "never for proportions". On dog A this left out the puppy photo, put the two ordinary-distance adult photos first (the two with a person in them, now allowed) and demoted the close-up to detail. All three new pictures show the adult dog's broad skull and heavy muzzle; which one is him is the user's choice (sheet 11).

The fat lower face (dog C). The camera is now an 85mm lens at 1.5 metres instead of 35mm at 40 cm. Measured roughly by eye on dog C, the nose is about 0.61 of the eye distance wide, against about 0.58 in the real photo and 0.68 in noir-v1 (50mm gave about 0.64). Sizing also changed: the picture is never enlarged by more than 1.25, and the head with its ears is never wider than 75% of the frame (it was 82%), which is what stops a dog with close-set eyes from filling the frame.

The neck (dogs B and D). Three layers. The prompt lights only the face and says in words that everything behind the cheeks receives no light. The same shadow is laid over every finished portrait in code (below). And the inspection reports, per side, whether neck shows and three points (where the ear meets the cheek, where the outer edge of the face leaves the frame, the lowest point of the ear); code fades what lies outside the cheek to black, only below the ear, so hanging ears are never touched. The burn is deliberately gentle because the inspection places the jaw point too far inside a broad jowl: an early, sharper version cut dog B's jowl and erased dog C's ears. With the new prompt and the shadow, the burn changed little on OpenAI pictures; it earned its place on a Nano Banana Pro picture of dog B that showed the shoulders.

Straightness (dog G). The tilt is measured on an enlarged strip around the eyes with a second small vision call, at the centre of the iris: the first look could be 10 pixels out, which is 2 degrees. Every tilt from 1.5 degrees is rotated out (it was 2.5). The turn of the head is now measured too: how far the nose sits to the side of the middle of the eyes, as a share of the eye distance. Up to 14% it is corrected by slanting the picture so the nose slides back under the eyes (dog G was 10% off in both the old and the new picture); beyond that the check fails with "head turned" and the picture is drawn again.

Shadow. In code, the same on every portrait: the bottom corners sink into black, the last strip above the bottom edge dims, the side away from the light is a little darker. The generated picture's own top and side edges are faded into its black before it is moved, so no seam can show. The approved dogs (E, H, I, J, F) keep their pictures apart from this shadow, and F is slightly smaller (75% of the frame instead of 79%).

Nano Banana Pro (`gemini-3-pro-image`, the same model under its two names). The user finds its pictures better looking, and the earlier objection was that it ignored "square to the camera" on two of four dogs. With the noir-v2 prompt, the straightness rule stated first and repeated last, and the photo roles, all four test pictures (A, B, C, E) came back straight: tilt at most 1.2 degrees, nose at most 2% off-centre, all passing the check first time. Its backdrop is not an even black (lighter behind the head); the edge fade turns that into a soft lift behind the head. It costs 0.134 dollars per picture against about 0.06 on OpenAI and needs Google as a second provider for customers' photos. Four pictures is a small sample; the choice of engine is the user's. `generateHead` still draws with OpenAI; the Gemini call lives in `noir2.mjs`.

Cost and time. A portrait on OpenAI now costs about 0.12 dollars with one photo and about 0.19 with four (about 1.6 cents per photo judged, 1 cent for the description, 6 to 7 cents for the picture, 2 to 3 cents for the inspection, 1.5 cents for the closer look at the eyes), up from 0.08 to 0.10, and twice the picture and inspection when the silent retry fires. With Nano Banana Pro add about 7 cents. Spent on these rounds: 1.39 dollars on OpenAI and 0.54 on Google. Totals: 8.13 of the 10 dollar OpenAI budget, 1.07 dollars on Google.

Not done yet. The whole `generateHead` has not been run end to end since the port (only its free step 6 was checked against the experiment pictures, on five pictures: a mean difference under one grey level); that is one paid round of about 0.30 dollars for two dogs. The approved dogs have not been redrawn with the new prompt, so whether the longer lens keeps their look is untested. The neck points come from the vision model and were right on some pictures and too far inside on others.

For the other session. `generateHead` keeps its name and return shape. New in `meta`: `photos` (which uploaded photos were used and in what role), `photosLeftOut` (with the reason), and `framing.tilt`, `framing.turn`, `framing.neckBurnt`. A photo may now be passed as `{ buffer, takenAt }`: the upload step strips EXIF before `generateHead` sees the photo, so the capture date has to be read at intake and passed along, otherwise the "much older puppy photo" rule cannot work. The same-dog check inside `generateHead` now covers only the photos that are used. The daily spending cap buys fewer portraits at the new cost.

### 7.14 noir-v3: Nano Banana Pro (2026-12-01)

The user's review of 7.13. Dog A: option 2 (the sofa photo leads), with the reminder that a choice only counts once it is a rule for every dog. The code fixes shown on the old OpenAI pictures (sheet 9) were no improvement in his eyes. Nano Banana Pro is much better and becomes the engine, with two caveats: its dog A looked too much like the puppy, and its dog B still showed the neck. He asked for the cause of the neck and a robust fix.

The rule behind option 2. What sets the sofa photo apart is that it was taken from further away. The camera's distance is now worked out from the lens (the 35mm-equivalent focal length in the photo's EXIF data) and the size of the head in the photo, counted in widths of the dog's own head so it works for any size of dog: the sofa photo was 4.9 head-widths away, the newest photo (a phone's wide lens held close) 1.6, the close-up 1.1. Under 1.5 a photo is a close-up and gives detail only; under 2.5 it scores lower; and of two equally trusted photos the one from further away leads, not the newer one. A face under 140 pixels is too small to lead. With no hand-picking this reproduces option 2 on dog A exactly, and it changes nothing on dogs B, C, D, E and G. A correction to the user's reading: the Nano Banana picture he saw (option 4) was never given the puppy photo; it was led by the phone-held-close photo, which narrows the face in the same way.

The cause of dog B's neck. Nano Banana Pro does not compose the peek. On every dog it draws a whole head with chin, and often chest, filling the frame (`out/n4/raws.jpg`); the peek is made by our crop just below the nose. The crop removes whatever is under the chin. It cannot remove a lit body beside the cheeks, and dog B's shoulders are wider than its head. The noir-v2 prompt had also called the pose "as strict as a passport photograph", which invites exactly that level head-and-shoulders picture (the mistake section 7.3 had already recorded).

What was tried, in order (sheets `out/n5/sheet.jpg`, `out/n6/sheet.jpg`, each with an `as-drawn.jpg` showing the uncropped pictures; summary in `out/review/14-nano-banana-v3.jpg`):

1. Showing Nano Banana two finished portraits of other dogs as examples of the composition. Dropped. It did not change the framing (the nose still sat at 56 to 73% of the height), and it mixed the example dogs into the portrait: two of three dog B pictures were no longer dog B, and dog A came out white.
2. A rewritten prompt, words only: the two rules that matter (the peek, and straight to the camera) first and repeated last, the body "behind and below the head, out of the frame", "beside the cheeks there is only black", no passport wording. Dog B drawn three times: no neck in any, all pass. Dogs D and A pass too. Nano Banana still draws the chin (nose at 65 to 83% of its own picture), so the crop still makes the peek.
3. A check on the finished frame, the picture the customer sees, instead of on the uncropped picture, where a chest under the chin is normal and harmless. Over the 14 pictures of these two rounds it flagged a neck on two (the old dog B picture, where it is still faintly there after its edit, and one dog G, where it is slight) and passed the others, none of which shows one.
4. A repair instead of a redraw: when the only failure is a neck or body, Nano Banana is given its own picture back and asked to turn everything that is not the head black, leaving the head untouched. Tried on the two flagged pictures: dog G came back clean and passes; the old dog B picture came back much darker but was still flagged. The code burn-out from noir-v2 remains as the last resort after that.

So the neck is handled in four layers (prompt, check, edit, burn), each tested, and the prompt alone already held on dog B three times out of three. That is a small sample; nothing here is proof that a neck can never appear.

Dog A is not right yet. With the option-2 photos Nano Banana drew a broad adult head but with a mottled nose, a greyish face and hanging ears. The cause is the written description, not the photos: `gpt-4.1`, reading whole photos, wrote "black nose with pink and black mottling" (the mottling is on the lips), "white patch over the right eye and cheek" and "drop ears hanging close to the head", and the image model followed the text. The fix is built but not yet run: the description is now written by `gpt-5.5` from the tight face crops, the instructions tell it to keep nose, lips and muzzle skin apart, to describe the ears as they are in the photos and never to guess, and the prompt says the photos win wherever the description disagrees.

Straightness. Of the 16 pictures Nano Banana Pro has drawn since the straightness rule was put first in the prompt, 15 came back straight; one dog G was tilted 8 degrees and turned, and failed the check as it should (in the app that triggers the redraw).

Cost and time. A portrait is now about 0.24 dollars with one photo and about 0.29 with four: 0.134 for the picture (Google), about 1.6 cents per photo judged, about 4 cents for the description (an estimate: the new description step has not been run yet), about 5 cents for the three looks at the result (eyes and nose, the closer look at the eyes, the check). A body-hiding edit or a redraw adds 0.134 plus 5 cents each; three pictures is the most a portrait can use. About 35 to 45 seconds per picture. Spent this evening on noir-v3: 1.88 dollars on Google and 0.76 on OpenAI. Totals: 8.89 of the 10 dollar OpenAI budget (1.11 left), 2.95 dollars on Google.

Not done at that point (see 7.15 for what followed): the new description step had not been run, `generateHead` had not been run end to end, and dogs C, E, F, H, I and J had not been drawn with the final noir-v3 prompt.

For the other session (superseded by the list in 7.15). (1) `generateHead` now needs `GEMINI_API_KEY` next to `OPENAI_API_KEY`; both `.env.example` files need the line. (2) The spending meter only sees OpenAI calls. The main cost, the Google picture, is invisible to it: `meta.picturesDrawn` says how many paid pictures a portrait used (0.134 dollars each), and the daily cap has to count them. (3) Customers' photos now go to Google as well as OpenAI, which the privacy text and terms must say. (4) Capture date and lens: the upload step strips EXIF before `generateHead` sees a photo, so call `photoFacts(buffer)` (exported from `server/lib/generate.js`) at intake and pass `{ buffer, takenAt, focal35 }`; without them the puppy-photo rule and the distance rule fall back to the vision model's guess. (5) `meta` has `photos`, `photosLeftOut`, `picturesDrawn`, and in `framing`: `tilt`, `turn`, `bodyHidden`, `neckBurnt`, `drawnNoseAt`. (6) `portraitEngine.js` still describes the generator as "peek-v1, transparent head".

### 7.15 Google only, and ready to build on (2026-12-01)

The user's answer to 7.14: stay on Nano Banana, drop OpenAI altogether, keep the portrait as close to reality as the photos allow, and make the code ready to commit so the website can be built around it.

Dog A. Drawn twice with the option-2 photo rule and the new description (written from the face crops, nose and lips kept apart, photos declared the truth): a solid black nose, mottled lips, black coat with the white blaze, a broad adult head, both pass the check (`out/n7/sheet.jpg`). The small dark spot at the top of the blaze, which the description names, is missing in both. Whether this is him is the user's call.

Dropping OpenAI. The reading steps moved from `gpt-5.5` to Google's `gemini-4-hydrogen`, through Google's Interactions API with a JSON schema, positions on a 0 to 1000 scale and `store: false` so Google does not keep the photos. On seven pictures already measured by OpenAI, Google put the eyes within 0 to 4% of the eye distance of the earlier reading and the nose within 0 to 8%; tilts differ by under 0.6 degrees; the placed pictures are the same to the eye (`out/g1/sheet.jpg`). It failed the turned dog G and flagged the neck on the old dog B picture, as it should, and passed the dog G picture where OpenAI had seen a slight neck. Three readings of a picture cost about 2.5 cents, against about 5 on OpenAI.

End to end. `generateHead` was run from photos to finished portrait on dogs B and G (`out/e2e/sheet-B-G.jpg`, metadata beside each picture). Dog B: passed on the first picture, 50 seconds, 0.19 dollars. Dog G: the first picture failed, the second showed a neck, the body-hiding edit fixed it and it passed: three pictures, 123 seconds, 0.49 dollars, which is the worst case and exercised the whole repair chain in a real run.

Cost, measured. One portrait is about 0.18 to 0.20 dollars when the first picture passes (0.134 for the picture, about 0.6 cents per photo judged, about 1.3 cents for the description, about 2.5 cents for the three looks at the result) and at most about 0.50. `meta.cost` reports the real figure for each portrait.

(The body-hiding edit described in 7.14 and used in the dog G run below was dropped the next day, with the burn: see 7.16.)

Built but switched off: the likeness check. A last reading that puts the finished portrait next to the photos, lists the differences (coat, markings, nose, ears, head shape, age) and scores the likeness 0 to 10; under 6 the portrait would be drawn again. It is the direct guard for the user's first rule and would have caught the white dog A and the mottled nose. It has not been run once, so `CHECK_LIKENESS` in the recipe is `false` and the function the app uses is exactly the one that was tested. To switch it on: run `node noir3.mjs likeness A n7/A-2 n6/A n5/A` and the same for dog B (about 10 cents), confirm it passes the good portraits and fails the bad ones, then set the flag.

Not done. Dogs C, E, F, H, I and J have not been drawn with the final recipe, and none of the ten has a portrait made by the final Google-only function except B and G. The landing-page examples (row 4.7) are still the old ones. Nano Banana Pro still turns a head now and then (1 picture in 16 in the step-by-step rounds); the check catches it and the redraw costs a second picture. Dog G's first end-to-end picture also failed the check; which rule it failed was not recorded, because `meta` keeps only the best attempt.

What is ready to commit from the portrait side: `server/lib/generate.js`, `server/prompts/noir-v3.js`, `experiments/portrait-pipeline/` (scripts only; `in/` and `out/` are ignored and hold the personal photos), this file. `server/prompts/classical-v1.js` (the v1 painting recipe) is no longer used by any code. The two superseded recipes are kept in `experiments/portrait-pipeline/old-recipes/`.

For the website side, in order of importance:

1. Key. `generateHead` needs `GEMINI_API_KEY` and nothing else. `server/env.js` loads it today because it reads the whole `server/.env`, but it is not in the `REQUIRED` list nor in either `.env.example`.
2. Spending cap. The OpenAI meter sees none of a portrait's cost any more. Every portrait returns `meta.cost = { usd, pictures, readings, provider: 'google' }`, priced from Google's own token counts; the daily cap and the admin totals have to add it. `server/lib/portraitJob.js` is where the meter context is today.
3. Privacy text. Customers' photos go to Google (Gemini API) for the portrait. The reading calls ask Google not to store them (`store: false`); the drawing call uses the standard API terms.
4. Capture date and lens. The upload step strips EXIF before `generateHead` sees a photo. Call `photoFacts(buffer)` (exported from `server/lib/generate.js`) on the original upload and pass each photo as `{ buffer, takenAt, focal35 }`. Without them the rules for an old puppy photo and for a phone held close fall back to what the reading model sees.
5. Interface, unchanged: `generateHead(photos, { onStep })` returns `{ png, width, height, meta }`, a finished opaque 1536x1024 PNG. It throws a `PortraitError` with code `bad_input`, `not_same_dog`, `no_image` or (new) `no_answer`. `onStep` now also reports `photos` and `hide body N`. A portrait takes 45 to 125 seconds.
6. `meta` now holds: `promptVersion` (`noir-v3`), `models`, `dog`, `photos`, `photosLeftOut`, `framing` (with `tilt`, `turn`, `bodyHidden`, `neckBurnt`, `drawnNoseAt`), `quality`, `likeness` (null while the check is off), `cost`, `transparent: false`, `background`.
7. The rest of the server still uses OpenAI: the photo filter (`photoCheck.js`), the same-dog check (`sameDog.js`), the meter, the Costs API cross-check and `env.js`. "We drop OpenAI" was decided for the portrait; whether those move to Google too is a decision for the website side.
8. The v1 `generatePortrait` export is gone (nothing called it). `portraitEngine.js` still describes the generator as "peek-v1, transparent head" in its comments.

Spend. This last stretch: 1.12 dollars on Google and 0.19 on OpenAI (dog A's two pictures were checked by OpenAI before the switch). Totals for the whole portrait work: 9.09 dollars on OpenAI, which is now finished with, and 4.07 dollars on Google.

### 7.16 The neck without the fat face, the ten portraits, and the decisions (2026-12-02)

The user's review of 7.15. In the dog B pictures made with the noir-v3 prompt, "the neck of the dog gets integrated into its face": the head is fatter and less recognisable than in the earlier Nano Banana picture (sheet 13), which showed the neck but was clearly him. What he wants is that recognisable head without the neck.

It was systematic. All three dog B pictures drawn with the prompt that forbade the neck have the same fault: the lower face as wide as the head at the ears, where the recognisable picture tapers to the jaw (`out/review/fat-B.jpg`). The cause was the prompt. Told that no neck may appear anywhere, Nano Banana Pro grows cheek and jowl over the place where the neck was.

The fix has three parts.

1. The prompt went back to the wording that drew the recognisable pictures, with one sentence added: the head keeps the shape it has in the photos, the neck is not part of the face, and where it would show it is left there, dark. The prompt no longer tries to remove the neck.
2. The neck is removed after the drawing, without redrawing anything. The reading model traces the outline of the head (skull, ears, cheeks, jowls, muzzle) as a polygon; code fades to black whatever lies outside it, with a narrow margin below the eyes, where a neck sits against the jowls, and a wide one above, where fine hairs must stay. The middle of the face is never touched, so a badly traced line cannot cut into the eyes or the muzzle.
3. The check on the finished frame now also traces any piece of neck or body it still sees, anywhere around the head; code fades those areas and the frame is checked once more. Only if it still fails is the picture drawn again.

Dropped for good: the body-hiding edit by Nano Banana Pro (it redraws the head as well, against the user's first rule) and the cheek-line burn of noir-v2 (the outline replaces it).

Evidence. On the very picture the user called recognisable, the outline removed the right shoulder and the traced leftover removed the strip on the left, with the head untouched (`out/review/15-dog-B-neck-fix.jpg`). The outline was traced on six existing pictures and followed every head, hanging ears and fluffy coats included (`out/o1/sheet.jpg`). Fresh drawings with the reverted prompt: dog B twice, dog H and dog A, all natural, straight, without neck, passing (`out/n8/sheet.jpg`). The new dog B pictures have a shorter muzzle and heavier jowls than the sheet-13 one; whether they are closer to the real dog is for the user to say.

The ten portraits. All ten test dogs were made by `generateHead` from their photos (dog A from the four photos the app would accept): all ten pass the check, nine on the first picture and dog C on the second, every head straight (tilt at most 1.2 degrees, nose at most 3% off-centre), no neck. They cost 2.11 dollars together, 0.19 to 0.21 each and 0.37 for dog C. Sheet: `experiments/portrait-pipeline/out/landing/sheet.jpg`. One flaw was found and fixed on the way: dog F's first portrait showed the dog's back as a blurred shape behind the top of its head, because the fade only acted below the eyes and the check only asked about the neck beside the cheeks. Both were widened and dog F was made again. The other nine portraits were made just before that last change; they do not show the flaw, and their black above the head is within 9 grey levels of the background.

For the website side, in addition to the list in 7.15: the ten portraits are staged in `experiments/portrait-pipeline/out/landing/` as `<dog>.png` (1536x1024), `<dog>.webp` (1200 px wide, quality 85) and `index.json`, the form `client/src/marketing/examples.js` reads. Copying them into `client/src/assets/examples/` replaces the old set. The portraits are opaque black-and-white pictures, not transparent heads, so anything on the page that still composes a head onto a colour has nothing to do. `server/scripts/make-landing-examples.mjs` still leaves out the photos with people and calls the OpenAI meter; the staged set was made with `node noir3.mjs e2e` instead. `meta.framing` no longer has `bodyHidden` or `neckBurnt`; it has `outlined` and `neckFaded`. A portrait costs one picture or two, never three.

Cost. One portrait is about 0.19 to 0.21 dollars when the first picture passes (ten of ten test dogs needed one picture except dog C) and about 0.37 with a redraw. This stretch cost 3.68 dollars on Google: 0.19 for the outline tests, 0.81 for the four fresh drawings, 2.68 for the ten dogs including three extra runs of dog F. Totals at that point: 9.09 dollars on OpenAI (finished with) and 7.76 on Google. After the single-photo portraits of 7.17: 8.91 on Google.

Still open. The likeness check is still switched off and untested (see 7.15). (The ten portraits were accepted by the user on 2026-12-02, after 7.17.) Print size is still 1536x1024 (row 1.4 and section 7.7): Nano Banana Pro draws at 2528x1696, so a larger finished portrait is possible but not built.

#### The decisions of this session, for the next one

These were decided by the user on 2026-12-01 and 2026-12-02 unless marked as the portrait session's own. Do not reopen them without him.

1. The product is one portrait: black and white, on black `#0A0A0A`, landscape 3:2, the head peeking up from the bottom edge, cut just below the nose, no neck, no body, face straight to the camera, eyes to the viewer.
2. The first rule is likeness: the portrait stays as close to the real dog as the photos allow, with every constraint above kept. When likeness and a constraint pull apart, solve it without redrawing the head.
3. Everything in the portrait function runs on Google with one key. Nano Banana Pro (`gemini-3-pro-image`) draws; `gemini-4-hydrogen` reads. OpenAI is dropped for the portrait.
4. A choice he makes on one test dog must become a rule for every dog, stated back to him so he can correct it. His choice of option 2 for dog A became: the photo taken from furthest away leads.
5. Photos with people in them may be sent as they are. (While several photos were allowed, an old puppy photo was left out and a phone held close gave detail only; with one photo, see decision 12, the function instead tells the image model what kind of photo it has.)
6. The neck is never fought in the prompt (it fattens the face). It is removed after the drawing by the head outline.
7. Nano Banana Pro is never shown finished portraits of other dogs (it mixes them in), and is never asked to edit a finished picture (it redraws the head).
8. The written description of the dog must not contradict the photos: it is made from face crops, told not to guess, and the prompt says the photos win.
9. The code fixes shown on the old OpenAI pictures (sheet 9) were no improvement in his eyes. Code may place, crop, fade what is outside the head and lay the shadow; it does not repair a bad drawing.
10. Every paid round is quoted before it runs, with the number of calls and the cost, and he approves it. Google has no fixed budget. (Portrait session's observation: an unquoted paid call is blocked.)
12. One photo per portrait; no multiple upload (2026-12-02, section 7.17).
11. The portrait session's own choices, open to his correction: 85mm lens wording; head size from the eye distance (27% of the width), enlarged by 1.25 at most, head with ears 56 to 75% of the frame wide; nose on the 88% line; tilt corrected from 1.5 degrees, a nose up to 14% off-centre slid back, beyond that a redraw; one fixed shadow on every portrait; at most two pictures per portrait.

### 7.17 One photo per portrait (2026-12-02)

The user's decision after seeing the ten portraits: only one upload is possible, not several (row 1.10).

In the portrait function. `generateHead(photo)` takes one photo; a list holding one photo is still accepted, a list of two or more is refused with `bad_input`. The limit is `FRAMING.maxPhotos = 1` in the recipe. The rules that ranked several photos are kept, because they now do a second job: they say what kind of photo the single one is. `meta.photos[0].why` is `most trustworthy view`, `close-up`, `view from above` or `side view`, and for the last three the prompt tells the image model so: a close-up is drawn with the proportions the head has from 1.5 metres, a view from above or from the side has its front worked out. That extra sentence ran once, on dog B's close-up (see below). The capture date no longer matters (it only chose among photos); the lens still does, so the upload step should still pass `focal35`.

What it means for likeness. With several photos the image model took the head's shape from the best one and the markings from all. With one photo, the portrait can only be as good as that photo: a phone held close, a photo from above or a puppy photo now leads because there is nothing else. The website can use what the function already works out to help the customer pick: `meta.photos[0].why`, and before any money is spent the same facts are available from `steps.judgePhoto` (one reading, about 0.6 cents), for a tip such as "taken very close: a photo from a step back gives a truer portrait".

The ten landing portraits. Dogs F, G, H, I and J were made from one photo and stand. Dogs A, B, C, D and E had been made from two to four photos, which a customer can no longer do, so with the user's go they were made again from one photo each, the one the ranking puts first (A from IMG_2619, B from IMG_7134, C from IMG_4870, D from IMG_6401, E from BDD78047). All five pass the check, four on the first picture and dog E on the second, for 1.12 dollars. The staged set in `experiments/portrait-pipeline/out/landing/` now holds ten single-photo portraits; the earlier multi-photo versions of A to E are kept in `out/e2e-multi-photo/`, and the two are side by side in `out/review/16-one-photo-vs-several.jpg`.

What one photo costs in likeness, seen on those five. The faces and markings hold. The ears do not always: dog A's and dog D's ears come out long and hanging where the multi-photo portraits had them smaller and folded, and dog E's stand out sideways. One photo shows the ears in one position from one angle, and the image model has nothing to correct it with. Dog B's only photo is a close-up; the function recognised it and told the image model, and the head came out smaller and lighter than before. Whether these are close enough to the real dogs is for the user to say; if not, the lever is which photo is used (dog D's frontal photo IMG_6407 instead of the one taken from above), not the recipe.

For the website side: the upload step, the API contract, the migration and the stories written for several photos (rows 2.6, 3.x where they mention photos, section 8) go back to one photo; the same-dog check has nothing left to compare; `make-landing-examples.mjs` should pass one photo per dog.

Added to the decisions of this session (see the list in 7.16): 12. One photo per portrait; no multiple upload.

How to start the next conversation: read this file first (sections 1, 6, 7.16 and 7.17, then 7.14 and 7.15 for the history), then `server/prompts/noir-v3.js`, `server/lib/generate.js` and `experiments/portrait-pipeline/noir3.mjs`.

## 8. Files that change because of v2

Updated 2026-12-02 for the finished portrait function (one photo, black and white, Google).

| File | What changes |
| ---- | ------------ |
| `docs/scope.md`, `docs/prd.md`, `docs/decisions.md`, `docs/user-stories.md`, `docs/api-contract.md` | Rewritten from this file: one finished black-and-white portrait, one photo, no colours, no same-dog check, Google cost in the cap, privacy note. Reviewed by the user before any code. |
| `docs/reference-brief.md` | No change needed beyond what it says about colours (the "Devotion" reference is now followed in colour too: black). |
| `server/migrations/003_one_photo.sql` | New: `portraits.photo_id`, the colour no longer required on orders, `different_dogs` retired, `photos.facts` (capture date and lens), `spend_events.provider`. |
| `server/env.js`, `.env.example`, `server/.env.example`, `server/README.md` | `GEMINI_API_KEY` required. |
| `server/lib/` | `portraitJob.js` and `spendCap.js` count Google cost; `portraitEngine.js` passes one photo with its lens data; `sameDog.js`, `composite.js`, `colours.js` removed. |
| `server/routes/` | `photos.js` keeps the lens data; `portraits.js` takes one photo and has no colour on the download; `orders.js` stores the portrait as it is; `admin.js` spend split by provider. |
| `server/scripts/make-landing-examples.mjs` | One photo per dog, no OpenAI meter. |
| `client/` | One-photo create page, no swatches or colour provider, landing set replaced, privacy note, admin spend by provider, photo tip on the portrait page. |
| `CLAUDE.md` / `.claude/stacks.md` | No change. |

## 9. How the work is split

Two sessions run in parallel. To avoid editing the same files:

- **Portrait session** owns sections 1 and 7, `experiments/portrait-pipeline/`, `server/prompts/` and `server/lib/generate.js`. It delivers one function: photos in, a finished black-and-white portrait PNG (landscape 3:2) plus metadata out.
- **Everything-else session** owns sections 2 to 6 and all other files. It builds against that function's interface and keeps the current generator working until the portrait session hands over.
- Both sessions update their own rows in this file only.
