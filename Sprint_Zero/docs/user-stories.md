# User stories

_Level: Prod (lite). Expanded from `docs/prd.md`._

The routes used below are `/` (home), `/signup`, `/login`, `/create` (upload and generate, open to guests and signed-in users), `/checkout/:portraitId`, `/orders/:orderNumber` (confirmation), `/account` (signed-in only: my portraits and orders), and `/admin` (owner only).

## Must-have

### Story 1 — Sign up

**Story:** As a new user, I want to sign up with email and password so that I can access the product.

**Acceptance criteria:**

- Given I'm on `/signup`, when I enter a valid email and a password of 8 or more characters and click "Create account", then a session is created, I'm redirected to `/create`, and the header shows "My account" and "Log out" instead of "Log in".
- Given I'm on `/signup`, when I submit an invalid email, then the message "Enter a valid email address" appears under the email field and no account is created.
- Given I'm on `/signup`, when I submit a password shorter than 8 characters, then the message "Password must be at least 8 characters" appears and no account is created.
- Given the email is already registered, when I submit, then I see "An account with this email already exists" with a link to `/login`.
- Given the request is in flight, when I look at the button, then it reads "Creating account..." and is disabled.

**Priority:** Must-have
**Effort:** Small

### Story 2 — Log in

**Story:** As a returning user, I want to log in so that I can see my own data.

**Acceptance criteria:**

- Given I have an account and I'm on `/login`, when I enter the correct email and password and click "Log in", then I'm redirected to `/account` and see the heading "My portraits".
- Given I enter a wrong password, when I click "Log in", then I see "Incorrect email or password" and stay on `/login`.
- Given I was sent to `/login` from a protected page, when I log in, then I'm returned to that page.

**Priority:** Must-have
**Effort:** Small

### Story 3 — Session persists across reloads

**Story:** As a signed-in user, I want my session to persist across reloads so that I don't have to log in every time.

**Acceptance criteria:**

- Given I'm signed in on `/account`, when I reload the page, then I'm still on `/account` and the header still shows "Log out".
- Given I'm not signed in, when I open `/account` directly, then I'm redirected to `/login`.
- Given I call `GET /api/me` with no token or an invalid one, when the server responds, then the status is 401 with the standard error JSON.

**Priority:** Must-have
**Effort:** Small

### Story 4 — Log out

**Story:** As a signed-in user, I want to log out so that my session ends.

**Acceptance criteria:**

- Given I'm signed in, when I click "Log out" in the header, then I'm redirected to `/` and the header shows "Log in" and "Sign up".
- Given I just logged out, when I open `/account`, then I'm redirected to `/login`.

**Priority:** Must-have
**Effort:** Small

### Story 5 — Upload a dog photo

**Story:** As a visitor (guest or signed in), I want to upload a photo of my dog so that PetArt can make a portrait of it.

**Acceptance criteria:**

- Given I'm on `/create`, when I look at the page, then I see an upload area labelled "Upload a photo of your dog" and photo tips (one dog, face visible, good light).
- Given I select a JPG, PNG, or WEBP file under 15 MB, when it's selected, then a thumbnail preview appears and the status "Checking your photo..." is shown while the server analyses it.
- Given I select a file of another type (for example a PDF or GIF), when it's selected, then I see "Please upload a JPG, PNG or WEBP photo" and nothing is sent to the server.
- Given I select a file over 15 MB, when it's selected, then I see "Photo must be under 15 MB" and nothing is sent.
- Given the server finds the image smaller than 512 px on its shortest side, when it responds, then I see "This photo is too small — please use a larger one".

**Priority:** Must-have
**Effort:** Medium

### Story 6 — Dog-only filter

**Story:** As a visitor, I want photos that aren't of a single real dog to be rejected with a clear reason so that I know what to upload instead.

**Acceptance criteria:**

- Given I upload a real photo of one dog, when the check finishes, then I see "Looks great — pick a background" and the five color swatches become active.
- Given I upload a photo with no animal, only people, or an object, when the check finishes, then I see "We couldn't find a dog in this photo" and the swatches stay disabled.
- Given I upload a photo of a cat or another non-dog animal, when the check finishes, then I see "PetArt only does dogs for now — please upload a photo of a dog".
- Given I upload a photo with two or more dogs, when the check finishes, then I see "Please use a photo with just one dog".
- Given I upload a drawing, cartoon, toy, or statue of a dog, or a screenshot of a painting, when the check finishes, then I see "Please upload a real photo of your dog, not a drawing or toy".
- Given I upload inappropriate content, when the check finishes, then I see "This photo can't be used" and nothing is stored.
- Given any rejection, when I check storage and the `uploads` table, then no file or accepted record exists for that photo.

**Priority:** Must-have
**Effort:** Medium

### Story 7 — Choose a background color

**Story:** As a visitor, I want to choose a background color so that the portrait fits my taste and my room.

**Acceptance criteria:**

- Given my photo was accepted, when I look at the color picker, then I see exactly five swatches labelled "Black", "White", "Red", "Green", and "Blue", with "Black" selected by default.
- Given I click a swatch, when it's selected, then it shows a selected outline and the "Create my portrait" button stays enabled.
- Given the API receives a background value other than `black`, `white`, `red`, `green`, or `blue`, when it validates the request, then it responds 400 `validation_error`.

**Priority:** Must-have
**Effort:** Small

### Story 8 — Generate the portrait

**Story:** As a visitor, I want to see a generated classical portrait of my dog so that I can decide whether I like it.

**Acceptance criteria:**

- Given an accepted photo and a selected color, when I click "Create my portrait", then the button is disabled and a progress panel reads "Painting your portrait... this takes up to a minute".
- Given generation succeeds, when it finishes, then a large image of the portrait (classical oil-painting style, the dog on the chosen solid background) appears, with the buttons "Try again", "Order this portrait", and "Download preview".
- Given the image service fails or times out, when generation ends, then I see "Something went wrong creating your portrait. Please try again" and the remaining regeneration count is unchanged.

**Priority:** Must-have
**Effort:** Large

### Story 9 — Regenerate or change color

**Story:** As a visitor, I want to regenerate the portrait or switch the background color a limited number of times so that I can get one I'm happy with.

**Acceptance criteria:**

- Given I have a portrait, when I look below it, then I see "Regenerations left: 3".
- Given I pick a different color or click "Try again", when the new portrait finishes, then it appears as the main image. Earlier versions appear as thumbnails I can click to select, and the counter drops by one.
- Given I've used all 3 regenerations for this upload, when I look at "Try again", then it's disabled and I see "You've used all retries for this photo — upload a new photo to start again".

**Priority:** Must-have
**Effort:** Medium

### Story 10 — Checkout and confirm the order

**Story:** As a visitor, I want to go through checkout and confirm my order without paying so that the PetArt team can fulfil it.

**Acceptance criteria:**

- Given I selected a portrait, when I click "Order this portrait", then I'm taken to `/checkout/:portraitId` with an order summary (thumbnail, background color) and a form with "Full name", "Email", "Address line 1", "Address line 2 (optional)", "City", "Postal code", and "Country", plus a "Print size" select (8x10", 12x16", 18x24").
- Given I'm signed in, when the form loads, then "Email" is prefilled with my account email.
- Given I submit with a required field empty or an invalid email, when I click "Confirm order", then each invalid field shows an inline message and no order is created.
- Given all fields are valid, when I click "Confirm order", then the button shows "Confirming..." and I'm redirected to `/orders/:orderNumber` showing "Thank you — your order is confirmed", the order number (for example "PA-1042"), and a note that the PetArt team will email you about next steps.
- Given the server fails to save, when I click "Confirm order", then I see "We couldn't save your order — please try again" and the form keeps everything I entered.
- No field on the page asks for card or payment details.

**Priority:** Must-have
**Effort:** Medium

### Story 11 — Owner receives the order by email

**Story:** As the owner, I want every confirmed order emailed to me with the full-resolution portrait and all order details so that I can fulfil it.

**Acceptance criteria:**

- Given an order is confirmed, when it's saved, then an email is sent to `ORDER_NOTIFY_EMAIL` with the subject "New PetArt order PA-xxxx". The body includes the customer's name, email, shipping address, print size, background color, order date, and a signed download link, and the full-resolution portrait is attached.
- Given the email was sent, when I read the order in the database, then its status is `emailed`.
- Given the email service fails, when the order is saved, then the customer still sees the confirmation page and the order status is `email_failed`.

**Priority:** Must-have
**Effort:** Medium

### Story 12 — Rate limits

**Story:** As the owner, I want generation and uploads to be rate limited per user and per guest so that API costs can't run away.

**Acceptance criteria:**

- Given I'm a guest, when I make more than 5 generations in an hour or 15 in a day from one IP, then the API responds 429 `rate_limited` and the page shows "You've reached the limit for now — try again later, or sign up for more".
- Given I'm signed in, when I exceed 10 generations an hour or 30 a day, then the API responds 429 `rate_limited` and the page shows "You've reached today's limit — try again tomorrow".
- Given photo checks, when more than 20 are made in an hour from one guest IP or account, then the API responds 429.
- Given a rate-limited request, when it's rejected, then no call is made to the image service.

**Priority:** Must-have
**Effort:** Medium

## Should-have

### Story 13 — My portraits and orders

**Story:** As a signed-in user, I want to see my past portraits and orders so that I can come back to them.

**Acceptance criteria:**

- Given I'm signed in, when I open `/account`, then I see a "My portraits" grid of thumbnails, newest first, and a "My orders" list showing order number, date, size, and status.
- Given I have no portraits yet, when I open `/account`, then I see "No portraits yet" and a "Create your first portrait" button linking to `/create`.
- Given I click a portrait thumbnail, when it opens, then I can click "Order this portrait" to go to checkout.

**Priority:** Should-have
**Effort:** Small

### Story 14 — Admin order list

**Story:** As the owner, I want an admin page listing every order with its status so that no order is lost if an email fails.

**Acceptance criteria:**

- Given I'm signed in as `ADMIN_EMAIL`, when I open `/admin`, then I see a table of all orders (number, date, customer name, email, size, color, status, and a link to the full-resolution portrait), newest first.
- Given an order has status `email_failed`, when I view the table, then that row is highlighted and has a "Resend email" button. Clicking it retries the email and updates the status.
- Given I'm signed in as anyone else, when I open `/admin`, then I see "Not authorised", and `GET /api/admin/orders` returns 403.
- Given I'm not signed in, when I open `/admin`, then I'm redirected to `/login`.

**Priority:** Should-have
**Effort:** Small

### Story 15 — Photo guidance

**Story:** As a visitor, I want clear guidance on what makes a good photo so that my first generation succeeds.

**Acceptance criteria:**

- Given I'm on `/create`, when I look beside the upload area, then I see three tips: "Just one dog", "Face clearly visible", and "Good, natural light".

**Priority:** Should-have
**Effort:** Small

### Story 16 — Download a preview

**Story:** As a visitor, I want to download a preview of my portrait so that I can share it before ordering.

**Acceptance criteria:**

- Given a portrait is shown, when I click "Download preview", then a PNG of the portrait downloads to my device.

**Priority:** Should-have
**Effort:** Small

## Nice-to-have

- As a visitor, I want to pay at checkout so that my order is processed automatically (with Stripe).
- As the owner, I want confirmed orders sent to Printful automatically.
- As a cat or other pet owner, I want a portrait of my pet.
- As a visitor, I want more styles and my pet's name on the artwork.
- As the owner, I want a print-ready file upscaled to 4K.

## Edge cases to discuss

- **Sign up and log in:** the user signs up while email confirmation is enabled in Supabase. The build assumes confirmation is off so sign-up signs you in immediately. If it's on, the UI must show "Check your email to confirm".
- **Upload:** an iPhone HEIC photo. Browsers often can't preview it, so v1 accepts only JPG, PNG, and WEBP and tells the user how to export.
- **Dog filter:** a dog that's only partly visible, very small in the frame, or a breed the model is unsure of. We reject below a confidence threshold with "We couldn't clearly see a dog". Rejections are logged so the threshold can be tuned.
- **Generation:** the customer leaves or reloads during the up-to-60-second generation. The portrait is still saved, and on return (or in `/account`) it appears once finished.
- **Regenerations:** a failed generation doesn't consume a regeneration. A rate-limited request never reaches the image service.
- **Checkout:** a guest confirms an order and then clears their browser. The order is still safe in the database and on `/admin`, but the guest can no longer see it.
- **Owner email:** the attachment is too large for the email service (over about 40 MB). Unlikely at native resolution, but the signed link is always included as a fallback.
- **Rate limits:** many guests share one IP (an office network). This is accepted for v1, with the message encouraging sign-up.

## Questions for the team

1. Should Supabase email confirmation be turned off for v1, so sign-up logs the user in straight away? (The build assumes yes. The owner should switch "Confirm email" off in Supabase Authentication settings.)
2. How long should signed download links in the owner email stay valid? (Assumed 7 days. The admin page can always create a fresh one.)
