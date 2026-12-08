---
name: newsletter-resend-free-for-now
description: Email Newsletter sends through Resend free plan for now; SES is the chosen future provider
type: project
---

Owner, 2026-12-08: the Campaigns → Newsletter sends through Resend on the free plan (about 100 mails/day), using the existing EMAIL_FROM sender. The audience is only 5–10 customers today. Amazon SES (about ₹50 per 5,000-mail send) is the chosen future provider, together with a separate `news.` subdomain sender.

**Why:** the audience is tiny, so a paid provider or a new sender domain is not worth it yet.

**How to apply:** keep newsletter delivery behind one small send function so SES can be switched in by a setting with no page change; send in small batches within the daily free limit. Do not re-propose SES or a separate sender before the audience grows.
