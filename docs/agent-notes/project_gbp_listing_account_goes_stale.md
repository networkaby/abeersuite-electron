---
name: project-gbp-listing-account-goes-stale
description: Google Business v4 "Requested entity was not found" = stale saved account id; googleListingApi self-heals since 2026-12-01
metadata:
  type: project
---

On 2026-12-01 CRM → Reviews → Refresh failed on office and counter with "Google: Requested entity was not found." The listing id (locations/8685773152905762984) was still right; the saved `GoogleBusinessLink.accountName` was not what Google uses now (accounts/105619586259994950367). Re-saving the listing (PUT /api/campaigns/google) fixed it at once. Google posts with the old address had worked on 4 Nov.

**Why:** v4 addresses a listing as account + location; the account part can change on Google's side while the location id stays.

**How to apply:** `googleListingApi(path)` in googleBusiness.ts now re-reads the account from Google on a 404 and retries once; reviews match by review id (last part of the name). If a 404 still shows after that, the listing itself is gone or no longer managed by the connected Google login — reconnect / re-pick on Campaigns → Channels. The DB row's accountName is not visible in any UI; direct DB reads from Bash are blocked by the classifier.
