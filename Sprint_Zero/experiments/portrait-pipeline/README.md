# Portrait pipeline experiments

Throwaway scripts from the December 2026 portrait work. They are kept here so the
learnings survive between sessions. They are not part of the app: the approved method
lives in `server/lib/generate.js` and `server/prompts/noir-v3.js`. Outputs and input
photos are personal and stay out of git (`in/`, `out/` and `node_modules/` are ignored).
What we learned is in `docs/v2-requirements.md`, section 7.

Run `npm install` in this folder first. Scripts read their keys from `server/.env` (the current ones need only `GEMINI_API_KEY`; the older rounds used OpenAI).
Every paid call is logged in `out/ledger.jsonl`.

## The peek-v1 rounds

- `lib.mjs` - shared steps: describe the dog, generate the head, locate eyes and lips, register, contact sheet.
- `round.mjs` - run one round, for example `node round.mjs r3 high D:words E:words`. Photos come from `in/<dog>/`.
- `resheet.mjs` - redo the free steps (registration and contact sheet) on heads already generated.
- `eyeline.mjs` - the same heads at several eye-line heights, for choosing the eye line.
- `grid.mjs`, `eyes.mjs` - debug views: heads on one colour with the eye line drawn, and the located eyes and lips.
- `try-function.cjs` - the first way of calling the server function, from the five-colour days; use `node noir3.mjs e2e` now.
- `headbox.mjs` - finds the dog's head in each input photo and saves tight face crops to `in/_crops/`.
- `register2.mjs` - the current placement rules (size by eye distance, nose on a fixed line), re-run free on any generated heads.
- `round4.mjs` - the peek-v3 look: top-down prompt fed with face crops, for example `node round4.mjs r5 A:peek B:peek`.
- `bw.mjs` - the previous recipe (noir-v1): black and white on black, on OpenAI or Gemini, for example `node bw.mjs b4 2 A:oscene A:gemini`. `REUSE=1` redoes only the free placement step.
- `noir3.mjs` - the current recipe (noir-v3, all on Google, `server/prompts/noir-v3.js`), run through the server's own steps. `node noir3.mjs e2e B G A:2619` runs the app's function from ONE photo to portrait (paid: about 0.20 dollars a portrait, 0.37 with a redraw). `photos A` shows how a dog's photos are rated, `round n10 3 A B` draws pictures step by step and keeps every reading, `outline n4/B-gemini` traces the head on a picture already drawn and shows what the fade removes, `compare n6/D` re-measures a picture, `likeness A n7/A-2` tries the likeness check. Scripts read `GEMINI_API_KEY` from `server/.env`.
- `landing.mjs` - free: stages the ten end-to-end portraits in `out/landing/` in the form the landing page reads. `remask.mjs` re-applies saved head outlines with other margins, `fat.mjs` lines pictures up at the same eye distance to compare face widths, `review3.mjs` and `review4.mjs` rebuild review sheets (all free).
- `noir2.mjs` - the previous recipe (noir-v2, OpenAI, `old-recipes/noir-v2.cjs`): `node noir2.mjs free` redoes the free steps on the noir-v1 pictures, `node noir2.mjs photos A` judges a dog's photos, `node noir2.mjs round n5 2 A:openai B:gemini` draws pictures. Photos come from `in/_v2/<dog>/`, JPEGs that still carry their capture date.
- `review2.mjs` - rebuilds the noir-v2 review sheets (free). `dbg.mjs` draws the inspection's points on a picture.
- `likeness.mjs`, `analyze.mjs` - the dog's real face next to its portrait, and measurements of generated heads.

## The first spike (kept for the record, model since shut down)

- `run.mjs`, `finish.mjs`, `locate.mjs`, `normalize.mjs`, `portrait-spec.json` - the "passport head, then cut in code" attempts with gpt-image-1.5.
