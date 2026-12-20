---
name: project-merchant-center-local-listings
description: "Business Profile products move from 34 hand-entered Merchant Center items to the feed via Free local listings — set up 2026-12-11, inventory link + archive still open"
metadata:
  type: project
---

Owner 2026-12-11: *"remove all older listing from business profile and add from the real feed"*.

State on 2026-12-11:
- Merchant Center 5928959047 has two sources: our feed (PRODUCTS SOURCE 1, ~198) and **"Added in Merchant Center"** (34 typed one by one, Oct 2026, "In store" only, no link or price → "Missing product page" / "Missing product price"). Those 34 are what the Business Profile showed.
- Free local listings add-on added for India; store (Abhayapuri profile) already linked; in-store availability = "what I have in stock in my individual stores"; product page = **"without in-store availability"** (Google-hosted page — our product pages have no per-store stock, so the other two would fail).
- No "Found by Google → Automated local feed" on the account, so in-store stock comes from `/feeds/google-local.xml`. Store code = the listing's Google-assigned 20-digit code. The shop server has no Google keys, so it reads Settings → App Settings → Store code (`GOOGLE_STORE_CODE`); the Business Profile API lookup is only the fallback.

**Why:** the old items are duplicates with errors; the feed is the one source of truth.

2026-12-12: deployed (79429f6c1); Store code saved in App Settings on live; local inventory source "PRODUCTS_INVENTORY_FULL SOURCE 1" (feed id 409359986) added, daily 12:00 AM. First fetch: 202 items, all rejected "[Business Profile] Invalid store code" — yet Business Profile Manager → Businesses shows exactly `05082888351184292708`. Suspect store-link sync lag after the 2026-12-11 setup; recheck after the next daily fetch before changing anything.

2026-12-13: owner said "archive all" — all 34 "Added in Merchant Center" items archived (archive dialog counted 33 — which one is missing is unchecked; the main list has none left). All products now = 202 = feed only. Items with no feed product (CCTV kits, computer sets, iBall keyboard/speaker, headphones, car charger) must be added in the office and published to come back.

2026-12-13 fetch (00:00 IST): local inventory source fixed itself — 202 updated, 202 matched, no file issues; the "Invalid store code" was link sync lag. Products → Sales channels still showed the empty "Show what's in store / Add products to stores" page the same day — that button is for typing stock by hand; do not use it, the feed fills the store.

**How to apply:** open steps, in order — (1) DONE — inventory matched 2026-12-13; (2) Verify inventory if Google asks; (3) DONE 2026-12-13 — **archive** (not delete) the 34 "Added in Merchant Center" items — list any not in the feed to the owner first. Account settings and archiving need the owner's go-ahead each time.

2026-12-20 check: 229 feed products, all approved for online Free listings. Free **local** listings: 0 approved, 229 under review since ~13 Dec, 34 not approved (same count as the archived items). Setup page (Add-ons → Your add-ons → Free local listings → India): Add inventory = "Data validation in progress", **Verify inventory = Not started** — needs a contact name + email, Save, confirm the email, then "Request inventory verification". Owner's go-ahead needed; "Needs attention" shows empty and does not reveal this.

2026-12-20, later: verification contact saved and email confirmed; Verify inventory now = **Under review** (requested). Wait for Google; next check: local listings count moving from "under review" to "approved".

2026-12-20, shipping: Merchant Center has one policy — flat ₹149, free over ₹2,000, 3–19 business days; returns 7 days, customer pays. Checkout never gave free delivery (courier rate by weight + place), so the site text was removed and the feed sends `shipping_weight`. **After the d_shop deploy and the next daily fetch:** change the policy to by-weight charges and drop "free over" — owner's go-ahead needed. Cheapest live rates seen, Delhi/Kochi: ≤150 g ₹68, ≤1 kg ₹136, 2.5 kg ₹174, 4 kg ₹250, 5.6 kg ₹288. Never advertise free delivery unless the checkout really gives it.

2026-12-20, survey: Google's inventory verification lists 100 products and needs shelf photos, due 2027-01-02; owner found it too heavy. Alternative not started: product pages that show in-store availability, which Google's help page says need no verification.

2026-12-20, why customers hardly see us: 30 free clicks in 28 days (0.2% CTR); Overview shows all 229 as "Limited". We show for rare items (Coconut CF 01), not for boAt / Epson / Portronics. Feed had 0 barcodes: added (feed v4, after the d_shop deploy); 102 products still need an EAN / UPC scanned. Price and delivery charge are the other likely reasons. Do not press the Business Profile's Merchant Center "Get started" — it is for networkservice.in and may start a second account.
