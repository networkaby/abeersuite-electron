---
name: google-ads-suspension-appeal
description: Google Ads account suspended (Unacceptable business practices); appeal waits for real shop photos
type: project
---

Google Ads account is suspended for "Unacceptable business practices". On 2026-12-15 the owner decided to appeal only once real shop photos are ready.

Red flags found on networkservice.in (repo D:\AbeerSuite\networkservice) the same day:
- About page team: three placeholder names with stock photos (only the owner is real).
- ~35 Unsplash stock photos in lib/galleries.ts / lib/images.ts presented as our storefronts.
- Contact form is static (sends nothing).
- Unprovable claims: "certified technicians", "100% genuine parts", NGO/school donations.
- Main site has empty Facebook/Instagram links and no GSTIN in the footer.
- Shop COMPANY_DETAILS: city "Bongaigaon" vs main site "Abhayapuri"; "fast metro dispatch / across India" wording.
- GST certificate (REG-06, 20/09/2017): legal name AKRAMUL JAKIR, trade name M/S. NETWORK SERVICE, proprietorship, Ground, Room No 12, Kalaparishad Market, Main Road, Abhayapuri, Bongaigaon, Assam 783384. Both sites say "Akramul Jakir, trading as Network Service" since 2026-12-15; the Ads payments profile must match.
- Business started 2004 (owner); the 2010/2018 milestones were unverified and removed.
- Fixed 2026-12-15: fake team removed, claims toned down, contact form works via the shop's /api/shop/contact, GSTIN in footer. Stock photos replaced 2026-12-20 (committed in networkservice, live only after the owner pushes).
- Site photos are real ones in networkservice public/photos; no stock or AI images. /life and /community redirect (temporary) to /visit and /services until real photos exist.
- Still needed before the appeal: the deploy (owner pushes). All three staff agreed to be shown, owner confirmed 2026-12-20. "Our team" on About (names, positions and photos copied by hand from the office user list, list in networkservice `src/lib/site.ts`; remove anyone who leaves), owner portrait and staff-at-counter photo added 2026-12-20. Missing photos show an open "Photo coming soon" tile (PhotoFiller), never stock.
- 2026-12-21: the 00:39 push (c7ba213) did NOT reach the live site; it still served stock photos, reason unknown (owner to read Vercel Deployments). /life is a real page again (not redirected), also waiting for a push. Owner's open list: networkservice `docs/pending.md`.

**Why:** Ads reviewers treat fake people/photos and inconsistent identity as misrepresentation.

**How to apply:** Do the website fixes when the owner has the photos (or says go), deploy via d_office, then draft the appeal. Do not appeal before that, and never suggest a new Ads account.
