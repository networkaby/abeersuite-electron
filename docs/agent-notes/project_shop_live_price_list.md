---
name: project_shop_live_price_list
description: Home and /shop show live price and stock over a saved copy of words and photos; app, product pages and the 3D shop still to move (owner, 2026-12-25)
type: project
---

Owner, 2026-12-25: cut the shop's database reading, but keep price and stock live, and let visits in the same second share one read. Home page and `/shop` were done first, on their yes. Next, in this order: customer app and product pages, then the 3D shop (its sizes and box photos may be saved for a day).

**Why:** `unstable_cache` gives the expired answer to the next visitor and refreshes behind it. After a quiet hour, a "5-minute" price is an hour old. A short `revalidate` does not fix that.

**How to apply:** use `loadStorefrontProductsLive()` where a customer sees a price; `shareFor()` for anything that must never be old. Do not put price or stock into the saved copy. A new column in `LIVE_SELECT` is paid for on every visit. One saved entry may not pass 2 MB (593 KB for 252 products at the time).
