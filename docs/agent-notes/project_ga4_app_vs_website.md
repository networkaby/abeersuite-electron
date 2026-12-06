---
name: project_ga4_app_vs_website
description: GA4 for the shop lives in the Firebase property abeersuite-4f676, id G-5JTPF5PTKH; App vs Website = custom dimension customer_channel.
type: project
---

Set up 2026-12-07. The shop's GA4 is the Firebase project's own property `abeersuite-4f676` (account "Network Service"), not a new account. Its web stream `G-5JTPF5PTKH` (stream 15358966701, still named "abeersuiteapp" with no URL — the rename was not saved; cosmetic) serves both the website and the customer app, because the app is a WebView of the site. The two Android streams there (shop, staff) get nothing: the shells carry no Firebase Analytics SDK.

App vs Website = event-scoped custom dimension "Customer channel" ← parameter `customer_channel` (`app` when the user agent has `NSShopApp`, else `website`), set in `StorefrontTracking`.

**Why:** owner wants to know app customers vs website customers; Google advises one web stream per property.

**How to apply:** do not add a second web stream or a new property; split any GA4 report by "Customer channel". GTM / Meta / TikTok left off — GA4 + GTM together would double-count unless GA4 is removed from one of them.
