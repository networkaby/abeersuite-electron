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
- Legal name: PAN is an individual's, so the GST legal name is probably the proprietor's name; Ads payments profile must match it.

**Why:** Ads reviewers treat fake people/photos and inconsistent identity as misrepresentation.

**How to apply:** Do the website fixes when the owner has the photos (or says go), deploy via d_office, then draft the appeal. Do not appeal before that, and never suggest a new Ads account.
