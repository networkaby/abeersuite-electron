---
name: project_shop_ads_agent_api
description: Claude's shop-ad API (SHOP_ADS key) and the ads list's version check — two writers share one JSON
type: project
---

Since 2026-12-06 Claude makes storefront ads through `/api/agent/ads` on its own
Incoming API key `SHOP_ADS` (skill `/shop-ad`). Ad mode Draft (default) saves
Claude's ads switched off; Live lets it switch its own on. Claude may change only
ads with `byClaude: true`.

The whole ad list is ONE JSON value (`OrgDefaults.storefrontAdsJson`). Every write
must go through `changeShopAds()` in `src/shared/lib/shop/shopAdsStore.ts` (compare-
and-swap on the stored JSON); the office PUT sends the `version` it loaded and gets
409 when the list moved.

**Why:** before this, the Ads screen saved the whole list blind, so an open screen
would silently wipe an ad Claude added meanwhile (owner approved the fix with the API).

**How to apply:** never write `storefrontAdsJson` with a plain `update`. A new writer
uses `changeShopAds`. Key made 2026-12-20 and kept in the
skill's Setup on purpose (see feedback_skill_secrets_stay); a read call worked, no
ad has been made through it yet.
