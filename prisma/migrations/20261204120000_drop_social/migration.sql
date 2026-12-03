-- Owner, 2026-12-04: "Remove it fully" — our own social network (walls, likes,
-- comments, customer friend requests, the customer Social profile) is gone from
-- the office, the portal and the shop app. Live held 0 posts, 0 likes, 0
-- comments, 0 friend links and 2 social profiles (handles only — the photo has
-- lived on Person.avatarUrl since 2026-09-07), so nothing of value is dropped.
-- The sync_touch_parent trigger on CustomerSocialProfile goes with its table.
-- Counters take this build before the d_office deploy: the new sync registry
-- stops asking for these tables. A replica never runs migrations, so on an
-- existing counter the five tables simply stay behind, empty and unread.

DROP TABLE IF EXISTS "WallPostLike";
DROP TABLE IF EXISTS "WallPostComment";
DROP TABLE IF EXISTS "WallPost";
DROP TABLE IF EXISTS "SocialConnection";
DROP TABLE IF EXISTS "CustomerSocialProfile";

DROP TYPE IF EXISTS "SocialActorKind";
DROP TYPE IF EXISTS "ConnectionStatus";
