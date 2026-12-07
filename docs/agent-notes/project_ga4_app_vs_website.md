---
name: project_ga4_app_vs_website
description: GA4 for the shop lives in the Firebase property abeersuite-4f676, id G-5JTPF5PTKH; App vs Website = custom dimension customer_channel; login/sign_up/app_first_open/app_install_click events; installs from Play Console.
type: project
---

Set up 2026-12-07. The shop's GA4 is the Firebase project's own property `abeersuite-4f676` (account "Network Service"), not a new account. Its web stream `G-5JTPF5PTKH` (stream 15358966701, still named "abeersuiteapp" with no URL — the rename was not saved; cosmetic) serves both the website and the customer app, because the app is a WebView of the site. The two Android streams there (shop, staff) get nothing: the shells carry no Firebase Analytics SDK.

App vs Website = event-scoped custom dimension "Customer channel" ← parameter `customer_channel` (`app` when the user agent has `NSShopApp`, else `website`), set in `StorefrontTracking`.

Events (2026-12-07): `login` / `sign_up` (method), `app_first_open` (app_build), `app_install_click` (link_page), `purchase`; GA4 User ID = customer number (localStorage `ga-uid`, cleared by signOutTo). Enhanced measurement turned ON that day — before it, Next.js client navigation sent no page views. Installs, uninstalls and active devices: Play Console, not GA4. Privacy policy (/privacy) did not mention Google Analytics as of 2026-12-07 — owner to decide wording; Play Data safety may need "App activity" + "Device or other IDs" declared.

**Why:** owner wants to know app customers vs website customers; Google advises one web stream per property.

**How to apply:** do not add a second web stream or a new property; split any GA4 report by "Customer channel". GTM / Meta / TikTok left off — GA4 + GTM together would double-count unless GA4 is removed from one of them.
