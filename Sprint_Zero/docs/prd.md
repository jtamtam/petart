# PetArt — PRD

_Built with Sprint Zero. Reference: Companion Archive. Level: Prod (lite)._

## 1. Problem statement

Dog owners love having beautiful portraits of their dogs. A hand-painted commission is expensive and slow, though, and generic AI tools give inconsistent, often uncanny results that need prompting skill. PetArt fills that gap with one carefully designed product: a classical oil-painting portrait of *your* dog on a background color you pick, generated in under a minute from a single photo.

The owner, a solo founder, needs to validate demand and output quality before taking on payment and print fulfilment. So v1 collects real, confirmed orders without charging. Each confirmed order goes straight to the owner with the full-resolution file and all the details, so the owner can fulfil it by hand and learn from it.

## 2. Goals

- Enable a dog owner to go from landing page to a finished portrait preview in under 2 minutes, including upload and generation.
- Accept a photo only if it shows a real dog. 100% of non-dog uploads in the test set get rejected before generation runs.
- Keep each generated portrait recognisably the customer's dog, with the right breed, coat, and markings, in at least 4 out of 5 generations (judged by the owner on a sample of 20).
- Deliver every confirmed order to the owner by email within 1 minute, with the order also saved so none is lost.
- Cap API spend per visitor with rate limits so one person can't trigger more than a set number of generations per hour or day.

## 3. Non-goals

- More than one portrait style, or any style picker beyond the five background colors (black, white, red, green, blue).
- Real payment of any kind. No Stripe or card collection.
- Pets other than dogs. Cats, horses, and others are planned, but not in v1.
- Print-on-demand integration such as Printful. That comes after v1.
- True 4K upscaling. v1 delivers the model's highest native resolution.
- These reference features are out of scope for this level: multi-pet styles, the pet name printed on the art, member discounts, discount codes, express production, shipping tracking, the lifetime reprint guarantee, the public archive gallery, save-for-later links, marketing email capture, and ad tracking pixels.

## 4. Users & use cases

**A guest who's buying a gift.** Maria wants a present for her brother, whose golden retriever is called Biscuit. She lands on PetArt from a link, uploads a phone photo of Biscuit without making an account, picks a deep red background, and gets a regal oil-painting portrait 40 seconds later. She regenerates once because she prefers the second pose, then goes to checkout. There she enters her name, email, the shipping address, and a print size, and confirms. The confirmation page tells her the PetArt team will be in touch by email.

**A signed-in repeat customer.** James signed up last week and made a portrait of his border collie. He comes back, logs in, and sees his earlier portrait under "My portraits". He uploads a new photo of his second dog, tries the black and then the green background, confirms an order for the green one, and sees both orders listed in his account.

**The owner fulfilling orders.** The owner gets an email titled "New PetArt order #1042". It has the full-resolution portrait attached, the customer's contact and shipping details, the chosen size, and the background color. Later the owner opens PetArt's `/admin` page to check that every order from the week is there, including one whose email failed to send.

A fourth case covers what happens when the upload isn't a dog. Someone uploads a photo of their cat, a cartoon dog, or a selfie. PetArt refuses it with a friendly message explaining that only real photos of a single dog work right now. Nothing is stored and no portrait is generated.

## 5. User stories

### Must-have

1. As a new user, I want to sign up with email and password so that I can access the product.
2. As a returning user, I want to log in so that I can see my own data.
3. As a signed-in user, I want my session to persist across reloads so that I don't have to log in every time.
4. As a signed-in user, I want to log out so that my session ends.
5. As a visitor (guest or signed in), I want to upload a photo of my dog so that PetArt can make a portrait of it.
6. As a visitor, I want photos that aren't of a single real dog to be rejected with a clear reason so that I know what to upload instead.
7. As a visitor, I want to choose a background color (black, white, red, green, or blue) so that the portrait fits my taste and my room.
8. As a visitor, I want to see a generated classical portrait of my dog so that I can decide whether I like it.
9. As a visitor, I want to regenerate the portrait or switch the background color a limited number of times so that I can get one I'm happy with.
10. As a visitor, I want to go through checkout and confirm my order without paying so that the PetArt team can fulfil it.
11. As the owner, I want every confirmed order emailed to me with the full-resolution portrait and all order details so that I can fulfil it.
12. As the owner, I want generation and uploads to be rate limited per user and per guest so that API costs can't run away.

### Should-have

13. As a signed-in user, I want to see my past portraits and orders so that I can come back to them.
14. As the owner, I want an admin page listing every order with its status so that no order is lost if an email fails.
15. As a visitor, I want clear guidance on what makes a good photo (one dog, face visible, good light) so that my first generation succeeds.
16. As a visitor, I want to download a preview of my portrait so that I can share it before ordering.

### Nice-to-have

17. As a visitor, I want to pay at checkout so that my order is processed automatically. (This comes in a later phase with Stripe.)
18. As the owner, I want confirmed orders sent automatically to Printful so that prints ship without manual work. (Later phase.)
19. As a cat or other pet owner, I want to make a portrait of my pet. (Later phase.)
20. As a visitor, I want more styles and the pet's name on the artwork. (Later phase.)
21. As the owner, I want a true 4K, print-ready file for large sizes. (This comes later through upscaling.)

## 6. Acceptance criteria

**1. Sign up**
- Given I'm on the sign-up page, when I enter a valid email and a password of at least 8 characters and submit, then my account is created, I'm signed in, and I land on the create-portrait page.
- *Error:* Given an email that's already registered, an invalid email, or a short password, when I submit, then I see an inline message saying what's wrong, and no account is created.

**2. Log in**
- Given I have an account, when I enter the correct email and password, then I'm signed in and see my portraits page.
- *Error:* Given a wrong password, when I submit, then I see "Incorrect email or password" and stay on the login page.

**3. Session persistence**
- Given I'm signed in, when I reload the page or reopen the tab, then I'm still signed in.
- *Error:* Given my session has expired or is invalid, when I open a signed-in-only page, then I'm redirected to log in. Any request to a signed-in-only API returns 401.

**4. Log out**
- Given I'm signed in, when I click "Log out", then my session ends and I'm returned to the home page. Opening "My portraits" then redirects to log in.
- *Error:* Given the log-out request fails on the network, when I click "Log out", then the local session is still cleared and I'm treated as logged out.

**5. Upload a dog photo**
- Given I'm on the create page, when I choose a JPG, PNG, or WEBP photo under 15 MB, then I see a preview of the photo and a "Checking your photo..." loading state while it's analysed.
- *Error:* Given a file that's the wrong type, larger than 15 MB, or smaller than 512 px on its shortest side, when I choose it, then I see a specific message and it's never sent to the server for generation.

**6. Dog-only filter**
- Given I upload a real photo with exactly one dog clearly visible, when the check finishes, then the photo is accepted and I can pick a background color.
- *Error:* Given a photo with no dog, a non-dog animal, several dogs, a drawing or cartoon or toy dog, only people, or inappropriate content, when the check finishes, then the photo is rejected with a reason ("We couldn't find a dog in this photo", "Please use a photo with just one dog", and so on). The photo isn't stored, and no portrait is generated.

**7. Choose a background color**
- Given my photo was accepted, when I look at the color options, then I see exactly five swatches (black, white, red, green, and blue) with one selected by default, and I can select any of them.
- *Error:* Given a request that names any other color, when the server receives it, then it rejects the request with a validation error.

**8. Generate the portrait**
- Given an accepted photo and a chosen color, when I click "Create my portrait", then I see a progress state (taking up to about 60 seconds), followed by a classical oil-painting portrait of my dog on that background, shown large on screen.
- *Error:* Given the image service fails or times out, when generation ends, then I see "Something went wrong creating your portrait. Please try again", and the failed attempt doesn't count against my limit.

**9. Regenerate or change color**
- Given I have a portrait, when I click "Try again" or pick a different color and regenerate, then a new portrait is created and I can pick which version to order. Each upload allows up to 3 regenerations after the first portrait.
- *Error:* Given I've used all the regenerations for this photo, when I try again, then the button is disabled and I see a message saying I've reached the limit and can upload a new photo instead.

**10. Checkout and confirm**
- Given I've chosen a portrait, when I click "Order this portrait", then I see a checkout form for full name, email (prefilled if I'm signed in), shipping address (street, city, postal code, country), and print size (8x10", 12x16", or 18x24"), with an order summary showing the portrait thumbnail, color, and size. When I click "Confirm order", the order is saved with status "confirmed" and I see a confirmation page with an order number. No payment details are asked for.
- *Error:* Given a required field is empty or the email is invalid, when I click "Confirm order", then the invalid fields are highlighted with messages and no order is created. If saving fails, I see an error and can retry without losing what I entered.

**11. Owner email**
- Given an order was confirmed, when it's saved, then an email goes to the owner's address within 1 minute. It has the order number, customer name and email, shipping address, print size, background color, order date, and the full-resolution portrait attached plus a download link. The order status becomes "emailed".
- *Error:* Given the email service fails, when the order is saved, then the customer still sees their confirmation, the order status becomes "email_failed", and the order appears flagged on the admin page.

**12. Rate limits**
- Given I'm a guest, when I make photo checks or generations, then I'm limited per IP address (default: 5 generations per hour and 15 per day). Signed-in users are limited per account (default: 10 per hour and 30 per day).
- *Error:* Given I've hit a limit, when I try again, then I get a clear message ("You've reached today's limit — try again tomorrow" or "Sign up for more") and no API call is made.

## 7. Risks & assumptions

**Risks**
- *Model consistency.* The OpenAI image model may sometimes distort anatomy (extra legs, wrong markings) or drift from the specific dog. This is mitigated by a fixed, carefully tuned prompt, a strict input filter, and regeneration.
- *False rejections or acceptances by the filter.* Unusual breeds, puppies, or partial views might be rejected, and well-drawn illustrations might get through. This is mitigated by a structured verdict with a confidence threshold, and by logging rejections so the owner can tune them.
- *API cost.* Every preview costs money even when nobody orders. Rate limits and the regeneration cap bound the cost.
- *Latency.* Image generation can take 20–60 seconds. Good loading states are essential.
- *Email deliverability.* Resend's test sender only delivers to the Resend account owner's address. That's fine for v1, but a verified domain will be needed before any customer-facing email.
- *Supabase free tier.* Storage is 1 GB, and the database pauses after a week of inactivity. Full-resolution portraits are about 2–4 MB each, so a few hundred fit.
- *OpenAI organization verification.* The image-edit model may need a verified OpenAI organization before it works.
- *Resolution.* Native output (about 1024–1536 px) prints well only at small sizes. Upscaling is needed before larger prints or Printful.

**Assumptions**
- [ASSUMPTION] Resend sends the owner email, and the owner's address is the Resend account address.
- [ASSUMPTION] Print sizes (8x10", 12x16", and 18x24") are recorded but not priced.
- [ASSUMPTION] Guest orders and portraits are tied to a guest session in the browser. Guests can't see past portraits after clearing their browser.
- [ASSUMPTION] Uploads that fail the dog check are discarded immediately. Accepted photos and portraits that are never ordered can be cleaned up after 30 days, though that cleanup isn't part of v1.
- [ASSUMPTION] The admin page is gated to a single owner account, identified by `ADMIN_EMAIL`.

## 8. Open questions

- Should a customer get a confirmation email too, once a verified sending domain exists?
- What should the order confirmation page promise about next steps and timelines, given that fulfilment is manual?
- Which exact print sizes and formats will the Printful phase offer? The answer may change the checkout options.

## 9. Success metrics

- **Leading:** the share of uploads that pass the dog filter and reach a generated portrait, and the share of generated portraits that lead to a confirmed order.
- **Leading:** the average number of regenerations per confirmed order, where lower means the prompt is landing first time.
- **Lagging:** confirmed orders per week during the validation period.
- **Lagging:** the share of confirmed orders the owner judges fulfillable without regenerating by hand (target 80% or more).
