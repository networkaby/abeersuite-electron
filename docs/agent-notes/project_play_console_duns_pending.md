---
name: project-play-console-duns-pending
description: "Play Console org account on akramuljakir; D-U-N-S 852834694 issued 2026-12-13 — next convert Personal → Organization, then re-declare Rewards/points"
metadata:
  type: project
  modified: 2026-11-12T20:25:19.131Z
---

Owner chose the akramuljakir Google account to own the Google Play developer account (Organization), name "Network Service" (GST trade name; legal name Akramul Jakir, proprietorship, GSTIN [masked], Abhayapuri Assam 783384). Client apps go on each client's own Play account, AbeerSoft only invited as user.

D-U-N-S requested free at dnb.co.in on 2026-10-26, reason "Google Developer", reference [masked], contact info@networkservice.in (Cloudflare routing to gmail) / [masked]. Apple's D-U-N-S lookup was down that day.

Interim (2026-10-26): Personal Play account created on akramuljakir, developer name "Network Service", account ID [masked], payments profile "Akramul Jakir" (individual). Plan: convert to Organization in place (About you → Change account type) when D-U-N-S arrives; run the 12-tester/14-day closed test meanwhile.

**Rejection 2026-10-27:** in.networkservice.shop (app id 4976297337921391873) rejected, "Play Console Requirements" — Financial features was declared "Rewards, points, frequent flier miles…", which Google files under Payments and transfers → Organization-only. Owner chose (2026-10-28) to hide points in the app, not misdeclare: commits 5b0a9ae8 + bf0cc185, one switch `SHOP_APP_PLAY_REVIEW` in src/shared/lib/device/shopApp.ts (the undo list is written there). Owner then (same day) asked to hide everything alarming: wallet, checkout points, Bills' Ledger/Outstanding/balance/UPI, Social. Undo = set false + d_shop deploy, only after approval. Then answer "My app doesn't provide any financial features" and resubmit — only after the change is live on shop.networkservice.in. 

**Resubmitted 2026-10-28 ~14:35 IST** after d_shop 4a6a2336 went live (wallet/social redirect to Account verified on shop.networkservice.in): Financial features = none, 14 changes incl. closed testing Alpha 7 (2.2.1), category Shopping. Review up to 7 days.

**2026-11-12 16:12:** D&B emailed: request assigned to Relationship Manager [masked], will contact within 2 business days (~by 2026-11-16). General: serviceindia@dnb.com. Number not issued yet.

**2026-11-24:** D&B emailed a 5-business-day documents upload link. **2026-11-27 ~evening:** form filled and submitted (Claude in owner's Chrome) — Proprietorship, est. 2004, Retailer "computers, CCTV and accessories", sales ₹32,94,296 (FY 2024-25 ITR/GST), 5 employees; ZIP = GST certificate + driving licence (no shop electricity bill — D&B may ask for one). Thank-you page showed the same tracking number. The D&B session times out after ~20 min idle: fill and submit in one sitting.

**Why:** Play Organization signup is blocked until the 9-digit number arrives; declaring "none" while points show would be a misrepresentation risk to the whole account.
**How to apply:** when the number arrives, resume play.google.com/console/signup as akramuljakir, Organization; payment profile "Network Service2" or a new one matching D&B exactly. After conversion: re-declare Rewards/points in Financial features and resubmit (the app switch is already gone, 2026-12-04). Its old Cloud debt was paid 2026-10-26; an expired card left in place (cannot remove while primary on closed billing accounts). Three 2020 projects shut down same day.

**2026-11-27 ~16:11 IST:** applied for production access for in.networkservice.shop (closed test Alpha, build 2.2.3 / code 9, 25 testers, 12x14 met). **2026-11-29 night:** production access approved; promoted 9 (2.2.3) to Production (India, 100% rollout), approved and published via Managed publishing (`Available on Google Play`), plus Trader status published. `SHOP_APP_ON_PLAY = true` flipped 2026-11-30 (`public/ns-shop.apk` retired); `SHOP_APP_PLAY_REVIEW` stays `true` until D-U-N-S / Org conversion. Staff app is NOT for public release — owner wants it test-track only.

**2026-11-27 ~16:45 IST:** NS Staff (in.networkservice.staff, Play app id 4974956405661036677, draft since 2026-10-27) — internal testing live with 6 (2.3.0), testers = email list "NS staff" (7). Build: phone-app/build-apk.ps1 now also writes android/app/build/outputs/bundle/release/app-release.aab. Next staff update: bump versionCode, build, Create new release on Internal testing. Never goes to production (owner).

**2026-11-27 evening — NS Staff app content:** store listing done (icon = public/m-icon-512.png, feature graphic labelled AI-made, 2 screenshots Home + Stock); privacy policy shop.networkservice.in/privacy, no ads, not government, no financial features, no health, no Ad ID, content rating done (Everyone; "users interact" = WhatsApp Inbox), category Business, contact support@networkservice.in + shop.networkservice.in. Data safety saved as DRAFT (name/email/user ID/phone/other financial/in-app messages/photos optional/device ID; collected, not shared, encrypted, accounts via employment, deletion URL /delete-account). Still open: **Sign in details** (owner must create a reviewer staff login and type it in Play himself) → then Target audience (18+ only) → submit Data safety → send changes for review in Publishing overview. Track stays Internal testing only.

**2026-11-27 night — NS Staff sent for review:** owner wants the real name + logo on Play (internal testing is never reviewed). Closed testing "Alpha" set up: India, testers = "NS staff" list, build 7 (2.3.1), feedback support@networkservice.in; sign-in details saved by the owner (reviewer staff login; Google's automated-device toggle switched OFF so bots don't poke the live system); target audience 18+; data safety submitted. 14 changes "in review" (up to 7 days). Internal testing stays for daily updates; never production for the staff app.

**2026-11-27 late — NS Staff in review:** all app-content declarations complete (sign-in "Staff Account" entered by owner; Google's automated-device testing with it switched OFF; target 18+; data safety submitted). Closed testing "Alpha" track, release 7 (2.3.1), testers = "NS staff" list, 1 country — **In review**. Internal testing keeps serving staff meanwhile. After approval the "(unreviewed)" temporary name goes away. Never promote to production (owner).

**2026-12-04 — app hiding removed:** owner asked to show everything again now the app is public. `SHOP_APP_PLAY_REVIEW` deleted; Social, Ledger / Outstanding / balance / UPI back in the app; My Wallet and checkout points show only while loyalty is switched on (owner: "keep wallet hidden if loyalty point is off"). The website portal follows the same rule. Live on phones after the `d_shop` deploy — no app build. Risk told to the owner: if loyalty is ON while Play Financial features still says "none" on the Personal account, the listing no longer matches the app; keep loyalty off until the Organization conversion + re-declaration, or accept that risk.

**2026-12-13 17:59 — D-U-N-S issued: 852834694.** D&B record: "NETWORK SERVICE." (with full stop), Kalaparishad Market, Room No 12, Ground, Main Road, Abhayapuri, Bongaigaon, Assam 783384, India. Play must match this exactly. Next: Play Console → About you → Change account type to Organization with this number (Google may need 1–2 days to see a new number), then re-declare Rewards/points in Financial features before loyalty goes on.

**2026-12-14 — conversion started.** Website networkservice.in verified in Play (it gated "Change account type"). "Network Service2" (Google Cloud's profile, Guwahati address, contact not the owner) could not be renamed — name field has no save — so left untouched. New payments profile created from D-U-N-S 852834694 (Google pulled D&B name/address exactly). Org type company, 1–10 staff; contact = owner + info@networkservice.in + the already-verified account phone; public developer contacts unchanged. Status now "Verify organization — Action required": Google wants the GST registration certificate uploaded, then a Personal details (ID) step. Account stays Personal until approved.

**2026-12-14 later:** owner uploaded documents — Organization "Submitted", Personal details "In review". Wait for Google; then re-declare Rewards/points in Financial features.
