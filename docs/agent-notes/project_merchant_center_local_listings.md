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

**How to apply:** open steps, in order — (1) after the d_office deploy, Merchant Center → Free local listings → India → Add inventory → link `https://shop.networkservice.in/feeds/google-local.xml`, daily; (2) Verify inventory if Google asks; (3) once feed products show on the profile, **archive** (not delete) the 34 "Added in Merchant Center" items — list any not in the feed to the owner first. Account settings and archiving need the owner's go-ahead each time.
