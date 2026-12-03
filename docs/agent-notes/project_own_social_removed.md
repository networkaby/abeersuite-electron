---
name: project_own_social_removed
description: Our own Social network (walls, likes, comments, friends, customer social profile) was removed on purpose 2026-12-04; do not rebuild it.
type: project
---

Owner removed the in-house Social network on 2026-12-04 ("Remove it fully"):
office wall/friends, portal and shop-app Social, its APIs, and the tables
`WallPost`, `WallPostLike`, `WallPostComment`, `SocialConnection`,
`CustomerSocialProfile` (migration `20261204120000_drop_social`). Live had no
posts and 2 profiles. "Social" in Campaigns (Facebook / Instagram / Google /
WhatsApp posts) is a different thing and stays.

**Why:** unused; customer posts with no report / block / moderation are a Google
Play user-generated-content risk; customer search exposed names to other
customers; ~3,000 lines to carry.

**How to apply:** never re-propose a wall, friends or customer community. The
staff profile pieces that looked like Social (header, About, Edit Profile,
Security, Org Position, Activity Timeline) live in
`src/modules/hr/components/profile` and are HR, not Social. Old counters keep the
five tables empty on their replica — expected, not drift.
