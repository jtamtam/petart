# Reference brief — Companion Archive

**Company URL:** https://companionarchive.com/
**Repo URL:** not provided
**Language(s):** n/a

_Updated for PetArt v2 on 2026-12-01: the "Devotion" framing is now PetArt's composition reference (see the section near the end)._

---

## What it does

Companion Archive turns an ordinary pet photo into an AI-generated piece of wall art in a fixed "house" style, then prints and ships it to the customer. It sells to pet owners who want an affordable portrait that looks designed rather than snapshot-like, often as a gift or a memorial. A big part of the hook is that the customer sees their own pet's portrait for free before paying anything.

## Core user flow

1. The customer browses the catalogue by animal (dogs, cats, horses) and picks one named style, for example "Adoration", "The Noir", or "The Classic Portrait".
2. They click "Upload a photo" on that style's page and upload a picture of their pet.
3. The site sends the photo to an AI image model (Google Gemini, per its privacy policy) and shows the generated portrait as a free preview. They can save it for later, and the link expires after 30 days.
4. The customer chooses a format and size (framed or unframed canvas, poster, or a digital download) and goes to checkout, either as a guest or as a free member who gets 37% off prints.
5. They pay through Stripe. The order is made to order (5 business days of production plus 2–3 days of shipping), and status emails go out as the order moves from Placed to Processing, Shipped, and Delivered.
6. Purchased portraits stay in the customer's account so they can download them again. Physical prints are covered by a paid "Lifetime Reprint Guarantee".

## How it works (high level)

- One upload-and-generate pipeline sits behind many styles. Each style is in effect a fixed, carefully designed prompt or recipe applied to the customer's photo, so every customer gets a consistent look for that style.
- Generation is delegated to a third-party model (Google Gemini). The site stores the upload and the result, deletes unpurchased portraits after 30 days, and keeps purchased ones indefinitely.
- Commerce runs on standard parts: Stripe for payment, a print partner for production and fulfilment in the USA, Klaviyo for email marketing, and a Meta Pixel for ads tracking.
- Accounts are optional. Guest checkout works, while membership unlocks member pricing, saved portraits, and order tracking.

## Feature inventory

| Feature | What it does |
|---------|--------------|
| Style catalogue | About 20 named, distinct portrait styles (Adoration, The Noir, Old Soul, The Classic Portrait, The Heritage Portrait, Cocktail Night, and others), each on its own product page |
| Animal categories | Separate dog, cat, and horse versions of styles |
| Photo upload | The customer uploads one pet photo per portrait from the product page |
| AI portrait generation | Turns the uploaded photo into the chosen style using Google Gemini |
| Free preview before payment | The customer sees their generated portrait before paying ("See yours free before you pay") |
| Multi-pet styles | Some styles ("Three Little Things", "Three Takes") show several pets or poses |
| Pet name on artwork | Some styles print the pet's name in small capitals on the art |
| Save for later | Keeps a generated portrait for 30 days through a link |
| Content moderation | Refuses photos that are inappropriate or that violate the terms. The terms also require consent for any people in the photo |
| Format choice | Framed or unframed gallery canvas, rolled or framed poster, or a digital download |
| Size choice | Canvas sizes from 12x18 to 40x60 inches |
| Frame colour | Black or white frames |
| Free membership | A free account that gives 37% off prints and canvas, plus early access to new styles |
| Guest checkout | The customer can buy without an account |
| Stripe payments | Card payment at checkout |
| Discount codes | Promo codes applied at checkout, combinable with member pricing in some cases |
| Express production | A $29 upgrade that speeds up production |
| Print fulfilment | Made to order by a US print partner, with free standard shipping to about 19 countries |
| Order status emails and tracking | A tracking page and emails for each order status |
| Account area | Saved portraits, order history, and re-downloads of purchased digital files |
| Lifetime Reprint Guarantee | Flat-fee reprints ($30, $60, or $120 by tier), up to two per account |
| Refund and cancel policy | Cancel freely before printing. Damaged or defective items are replaced. Faulty digital files are regenerated |
| Public "Archive" | A numbered public gallery of customer portraits with the pet's name and years, including memorial entries |
| Customer feedback | A sign-in-gated feedback page |
| Seasonal promotions | A banner promotion, for example "Order early for Christmas, save 37%" |
| Marketing stack | Klaviyo email capture popup and Meta Pixel tracking |

## Who it's for

The person setting it up is a small, design-led e-commerce brand that runs the style catalogue, AI pipeline, and print partners. The end user is a pet owner buying a portrait of their own pet for their home, as a gift, or as a memorial.

## Things worth flagging

- **AI is the whole product, and quality control is the hard part.** The terms disclaim exact likeness, and public reviews mention a portrait that came back with "three arms". For PetArt that means a strict input filter (dogs only, one dog, a real photo) plus a refined, fixed prompt are the main levers for consistent output, and a regenerate option is the safety valve.
- **One style is a fixed recipe, not a free-form prompt.** Companion Archive gets consistency by giving customers no prompt control at all, only "pick a style, upload a photo". PetArt's single black-and-white portrait, with no choice at all, follows the same pattern in its simplest form.
- **Preview before payment is the conversion hook.** Generation happens before checkout, so the business pays for every preview, including ones that never convert. That's why rate limits and the account or guest split matter for PetArt's API cost.
- **Fulfilment is outsourced.** Physical production goes to a print partner, which is exactly the slot where PetArt plans to plug in Printful later. Orders need enough structure (format, size, address, file) to hand off automatically.
- **Print resolution matters for large sizes.** Companion Archive prints up to 40x60 inches, which needs far more pixels than an image model outputs natively. PetArt stays at native resolution in v2 as well, so upscaling will be needed before real print fulfilment.

## Composition reference: the "Devotion" framing

PetArt v2 drops the classical painting and adopts a framing in the spirit of the reference's "Devotion" style. Since 2026-12-01 it also follows that portrait's black-and-white look on black (the owner dropped the five colours). PetArt keeps its own name and brand, and copies no artwork, wording or brand assets. The reference's images are never used as inputs or assets.

What we take from it:

- **The head peeks up from the bottom edge.** The frame cuts the dog off just below the nose, so there is no mouth, no neck and no chest. Both ears are complete (long hanging ears may run off the bottom edge), and the eyes and the full nose are visible.
- **Lots of empty black above.** The head sits low in a landscape frame and the upper part of the picture is plain black. The emptiness is what makes it look designed rather than cropped.
- **Eye contact.** The dog looks straight at the viewer, with a straight, level face.
- **A solid black background** (`#0A0A0A`), the same in every portrait, with one fixed soft shadow laid over every portrait.

How the reference achieves this look technically isn't public. The portrait session investigates it from public information and owns the generation method (see `docs/v2-requirements.md`, sections 1 and 7). For the rest of PetArt, the consequence is simple: the portrait arrives as one finished, opaque landscape picture, made on Google's Gemini API.

## What v2 changes about the comparison

- **One photo, like the reference.** PetArt briefly took up to four photos of the same dog; the owner went back to one on 2026-12-02. Instead, PetArt tells the customer when their photo was taken very close, from above or from the side, and suggests a better one.
- **Clearer refusals.** The reference refuses unsuitable photos under its terms. PetArt tells the customer exactly why a photo was refused and how to fix it, using a fixed list of reasons.
- **Free previews need guarding.** Like the reference, PetArt generates before anyone pays. v2 adds daily limits, a bot check and a global spending cap so free previews can't run up the bill.
- **Saved previews.** The reference keeps unpurchased portraits for 30 days through a link. PetArt keeps guest portraits for 7 days in the browser, and moves them into an account at sign-up.
