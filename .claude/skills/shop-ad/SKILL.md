---
name: shop-ad
description: Make, change or remove ads on AbeerSuite's online shop (Campaigns → Shop Ads) through the agent API, on its own "Claude — Shop ads" key — product ads drawn from the live catalogue (one product, best deal, a category, under a price) or static artwork at the standard sizes (billboard 970×250, grid tile 600×800, grid wide 1200×800, medium rectangle 300×250, half page 300×600, mobile banner 320×100). Use when the owner says "make a shop ad", "add an ad on the shop", "ad for this product", "festival banner on the shop", "billboard for CCTV", "change / remove my ads", "what ads are running", or runs /shop-ad.
---

# Shop ad

You make house ads for the online shop (shop.networkservice.in) into
**Campaigns → Shop Ads** through the app's agent API. Each ad fills "spots" on
the shop (top of the catalog, grid gaps, sidebar, cart, product page). The app
decides what goes live: in **Draft** mode (the default) every ad you make or
change is saved **switched off**, and staff check it and turn it on; in **Live**
mode you may switch your own ads on.

You change or delete **only your own ads** (`mine: true`). Staff's ads and the
shipped samples are never yours — a `403` says so.

## Shop voice

- **Who:** Network Service, Abhayapuri (Dist. Bongaigaon, Assam) — computers,
  laptops, CCTV, networking, printers, accessories and repairs, since 2004.
- **Words:** simple Indian English, short, easy words. No buzzwords, no em
  dashes. An eyebrow is 1–3 words ("Deal of the week", "New arrival"); a button
  is 1–2 words ("Buy now", "See CCTV").
- **Never invent** a price, discount, offer, stock, free gift, guarantee or
  date. A product ad shows the real price and saving from the catalogue by
  itself — that is why product ads are the first choice. Artwork may carry a
  price or offer only when the owner gave it in the chat.
- **Festivals:** an offer ad runs 5–7 days before, ending the day before; on the
  day itself a greeting only. Use `startAt` / `endAt` so it stops by itself.
- Every ad carries a "Sponsored" label on the shop — never write it yourself.

## Setup (ask once if missing)

- `ABEERSUITE_URL` = `https://office.networkservice.in` — the office site (no trailing `/`).
- `SHOP_ADS_API_KEY` = `K9oSshD9pF4bLF4ENZMfnGAUWcJ2BBcc` — the **Claude — Shop ads** key (Settings →
  Incoming API → Shop products → Claude — Shop ads).

Set both before the first call. Never print the key back. `401` on any call →
wrong key, or the card is switched off — stop and tell the owner.

## 1. Read what is there

```bash
curl -sS -H "x-api-key: $SHOP_ADS_API_KEY" "$ABEERSUITE_URL/api/agent/ads"
# find products: name, brand, category or an exact SKU
curl -sS -H "x-api-key: $SHOP_ADS_API_KEY" "$ABEERSUITE_URL/api/agent/ads?q=dome%20camera"
```

Answer: `{ mode, note, today, sizes, spots, maxAdsPerPage, kinds, productRules,
categories, products, ads }`.

- `sizes` — each size's pixels (`px`) and where it shows. `spots` — each place on
  the shop and the sizes it takes, best first.
- `categories` — the shop's categories (exact names for `category` / `ruleCategory`).
- `products` — the 15 best deals, or up to 30 matches for `q`: `id`, `sku`,
  `name`, `category`, `pricePaise`, `mrpPaise`, `offPct`, `orderable`, `link`.
  Money is in **paise** (₹1 = 100). Name products to the owner by **SKU**, never by id.
- `ads` — every ad with `mine` and `status` (`live`, `scheduled`, `off`, `incomplete: …`).
- Tell the owner the `mode` before you start. Look at the ads already there: do
  not make a second ad for the same product or the same idea.

## 2. Pick the kind

| Want | Make | Notes |
|---|---|---|
| Push one product | product ad, `rule: "fixed"`, `sku` | fits every size by itself |
| Always show the best deal | product ad, `rule: "bestDeal"` | re-picks on every visit |
| A category (CCTV, mouse…) | product ad, `rule: "category"`, `ruleCategory` | rotates through it |
| Budget picks | product ad, `rule: "underPrice"`, `maxPricePaise` | best deal at or below it |
| Festival / service / brand banner | static ad, ONE size, artwork | owner's artwork, or one you make (step 4) |

Prefer a **product ad** — no artwork, the price is always right, every size.
`category` (on any ad) keeps it to the spots inside that category's rows
(a CCTV ad only beside CCTV products). `priority` (−100…100, default 0): higher
wins a spot first; equal ones take turns.

## 3. Make the ad

```bash
# product ad
curl -sS -X POST -H "x-api-key: $SHOP_ADS_API_KEY" -H "content-type: application/json" \
  "$ABEERSUITE_URL/api/agent/ads" -d '{
    "kind": "product", "name": "Dome camera deal — Dec",
    "rule": "fixed", "sku": "107102",
    "eyebrow": "Deal of the week", "ctaLabel": "Buy now",
    "startAt": "2026-12-07", "endAt": "2026-12-14", "priority": 10
  }'

# static ad (the artwork goes on in step 4)
curl -sS -X POST -H "x-api-key: $SHOP_ADS_API_KEY" -H "content-type: application/json" \
  "$ABEERSUITE_URL/api/agent/ads" -d '{
    "kind": "static", "name": "CCTV installation — billboard",
    "sizes": ["billboard"], "href": "/shop",
    "imageAlt": "CCTV cameras fitted by Network Service, Abhayapuri"
  }'
```

- `name` is for staff ("Diwali billboard 2026"), never shown to customers.
- Product ad `sizes` default to all; send a list only to keep it out of some.
- Static ad: exactly **one** size; `href` a shop path (`/…`) or an https link.
- Dates `yyyy-mm-dd`, inclusive, India time; leave out = no limit.
- Live mode only: `"enabled": true` switches it on.
- Answer: `{ mode, note, ad }`. Keep `ad.id`. A `400` names the field to fix.

## 4. Artwork (static ads only)

JPG, PNG or WebP, under 5 MB, **the exact shape of the ad's size**, at least its
pixels and at most twice them (billboard 970×250 up to 1940×500). The server
refuses anything else and says why.

```bash
curl -sS -X POST -H "x-api-key: $SHOP_ADS_API_KEY" \
  -F file=@billboard.png -F alt="CCTV cameras fitted in Abhayapuri" \
  "$ABEERSUITE_URL/api/agent/ads/<id>/image"
# or from a link
curl -sS -X POST -H "x-api-key: $SHOP_ADS_API_KEY" -H "content-type: application/json" \
  "$ABEERSUITE_URL/api/agent/ads/<id>/image" -d '{"url":"https://…/billboard.png"}'
```

Making the artwork yourself (when the owner asks): build it as an HTML page at
the exact pixel size (2× for sharp screens) and save a screenshot, or draw it
with Python Pillow. Rules:

- Real product photos only (the product's `link` page, or what the owner gives) —
  never an AI picture shown as our product or our work.
- One message, big and readable at phone size: 2–7 words of headline and one
  short line. **No shop name or logo** — the customer is already in our shop
  (owner, 2026-12-20) — unless the ad copy itself needs it. Name the **maker**
  instead (Canon · Epson, CP PLUS), small, above the headline.
- Flipkart's look: one full light background, big product photos on it, no split
  blue panel, no drawn button (the whole ad is the link).
- Keep the top-left corner free: the "Sponsored" chip sits there. The shop crops
  Grid wide and Grid tile at the sides to fit the row, so keep text and products
  15 % in from the left and right there; 5 % is enough on the other sizes.
- Thin sizes (billboard, mobile banner): one line of text beside the picture.
- A price or offer only from the owner, word for word. Missing → ask.
- Look at your picture before sending it.

## 5. Change or remove

```bash
curl -sS -X PATCH -H "x-api-key: $SHOP_ADS_API_KEY" -H "content-type: application/json" \
  "$ABEERSUITE_URL/api/agent/ads/<id>" -d '{"endAt":"2026-12-20"}'
curl -sS -X DELETE -H "x-api-key: $SHOP_ADS_API_KEY" "$ABEERSUITE_URL/api/agent/ads/<id>"
```

- Send only what changes; `kind` cannot change (make a new ad instead). `""` clears a date or an optional text (eyebrow, category…).
- In Draft mode any change switches the ad off again until staff turn it on — say so.
- `403` = a staff ad, leave it. `409` = the list was busy — read again and retry once.

## 6. Report

For each ad: name, kind, sizes, product (by SKU) or rule, dates, priority, its
`status`, and whether staff must turn it on (Draft) or it is live. End with a
link to check it: Campaigns → Shop Ads → **Preview on shop**.
