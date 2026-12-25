---
name: project_shop_live_price_list
description: Shop and customer app show live price and stock over a saved copy of words and photos; stock will be about 1,000 SKUs in stock + 1,000 out; app screens load in parts, in stock first; website lists leave sold-out out but their own page opens (owner, 2026-12-25)
type: project
---

Owner, 2026-12-25: cut the shop's database reading, but keep price and stock live, and let visits in the same second share one read. Done the same day for the website, the customer app and the shop APIs. The 3D shop uses it too; its sizes, photos and piece counts are saved for 5 minutes, and sizes and photos may be saved for a day.

Owner, same day: *"We will have 1000 sku in stock most time now and other 1000 out of stock."* Measured with 2,016 products on the local copy: the list works, but the app Home sends 14 MB (1.5 MB zipped; 2.1 MB / 0.25 MB with 252), its product list 10 MB, its cart 5 MB. Fixed the same day for the app (40 at a time, Home 0.45 MB); the website's full catalogue, search, cart, wishlist and compare still send or download everything.

Owner, same day, on sold-out products: *"In 3d we don't need to load out of stock. In main shop website can load out of stock if direct url to avoide google seo penalty for 404 … We can avoid in normal catalogue out of stock"*. So lists use `forCatalogue()`, app lists `inStockFirst()`, a search keeps sold-out products last, and `loadShopProduct` never returns nothing just because stock is zero. The sitemap and product feeds keep them.

**Why:** `unstable_cache` gives the expired answer to the next visitor and refreshes behind it. After a quiet hour, a "5-minute" price is an hour old. A short `revalidate` does not fix that.

**How to apply:** use `loadStorefrontProductsLive()` where a customer sees a price; `shareFor()` for anything that must never be old. Do not put price or stock into the saved copy. A new column in `LIVE_SELECT` is paid for on every visit. One saved entry may not pass 2 MB; over that Next saves nothing and says so only in the log, so the words are saved by id range. Plan every shop screen for 2,000 products: a phone asks for a part (`useBrowse`) or for its own ids (`useShopProducts`), never the whole list.
