---
name: product-photo-naming
description: Product photos get a readable Cloudinary name + alt/caption/sku/brand/credit meta since 2026-12-15
type: project
---

Since 2026-12-15 every new photo uploaded into `shop/products` for a SAVED product is named
`<brand>-<product-name>-<sku>-<4 hex>` and carries Cloudinary context (alt, caption, sku, brand,
credit "Network Service, networkservice.in") and tags (product, sku-…, brand-…). Built in
`src/shared/lib/shop/photoNaming.ts`, signed in `cloudinarySignature(folder, jpg, productId)`.

**Why:** owner wanted photo meta + a naming convention for SEO / feeds. Domain left out of the
file name on purpose (no SEO gain, longer names); it lives in the credit.

**How to apply:** any new product-photo upload path must pass the product id. A new (unsaved)
product's photos and all photos before 2026-12-15 keep random names; old photos were NOT renamed
(owner chose new uploads only). EXIF/IPTC inside the file was skipped: Cloudinary strips it on
delivered transformations, so the meta lives in Cloudinary context instead.
