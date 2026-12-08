---
name: project_post_platform_delete_untested
description: Deleting a sent Campaigns post from Facebook / Instagram / Google is untested; owner will test on live after the release.
type: project
---

Since 46f8a66d0 (2026-12-08), deleting a Sent post on Compose → Posts also deletes it on Facebook, Instagram, Google and the blog when the share has a `PostShare.remoteId`. Only the by-hand path was tested (dev DB has no page / listing connected). Instagram media delete through the Graph API is unproven.

**Why:** owner chose "test on live later" over connecting channels on dev.

**How to apply:** after the release carrying `20261208120000_post_share_remote_id` is deployed, send one throwaway post to each channel on live, then delete it from Sent and check that it is gone on each platform. Old shares have no remoteId, so they will always say "delete it by hand".
