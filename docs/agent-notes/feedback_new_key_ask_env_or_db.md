---
name: feedback-new-key-ask-env-or-db
description: .env.office_vercel and .env.shop_vercel are the master env of the two Vercel sites; tell the owner about every new key so they pick env or DB
type: feedback
---
`.env.office_vercel` and `.env.shop_vercel` (git-ignored, project root) are the master copies of the two Vercel deployments' env. A key is never added in Vercel directly: it goes into these files first, and the owner uploads the file to Vercel. Some values are saved in the DB instead (Settings → App Settings), so a key blank or missing in a file is not proof that it is missing on the site.

**Why:** owner, 2026-12-25: one file upload moves a deployment quickly, with no "env missing" error.

**How to apply:** when work adds, renames or removes a key, tell the owner its name, what it is for, which site needs it (office / shop / both) and whether App Settings can hold it (`APP_SETTING_DEFS`) or it is env-only. The owner decides env or DB. If env, update the right file(s) in the same work. Never print values.

Seen 2026-12-25, reported, owner said both sites work and left it: in the shop file `FIREBASE_SERVICE_ACCOUNT_JSON` is cut to `{`, `PAYU_MERCHANT_KEY` is joined into `RAZORPAY_WEBHOOK_SECRET`, and `R2_MESSAGES_BUCKET` is absent. The first two come from `scripts/make-shop-env.mjs` misreading blank and many-line values. Check these before that file is uploaded again.

Related: [feedback_secrets_vercel_ids_db](feedback_secrets_vercel_ids_db.md).
