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

2026-12-13: owner said "archive all" — all 34 "Added in Merchant Center" items archived (archive list shows 33; the extra one, id `post-…` CP PLUS 32-ch NVR, was a Business Profile post item). All products now = 202 = feed only. Items with no feed product (CCTV kits, computer sets, iBall keyboard/speaker, headphones, car charger) must be added in the office and published to come back.

**How to apply:** open steps, in order — (1) done 2026-12-12 (see above); if "Invalid store code" persists past 48 h, check the Merchant Center ↔ Business Profile link (Settings → Access and services / Business info → Stores); (2) Verify inventory if Google asks; (3) DONE 2026-12-13 — **archive** (not delete) the 34 "Added in Merchant Center" items — list any not in the feed to the owner first. Account settings and archiving need the owner's go-ahead each time.
