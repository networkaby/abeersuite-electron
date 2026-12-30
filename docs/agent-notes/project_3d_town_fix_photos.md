---
name: project_3d_town_fix_photos
description: "Help us fix the town" - visitors send photos of the real place, the owner checks them in a private list; built 2026-12-30 on branch town-photos of the 3D repo, nothing online
type: project
---

**Status, 2026-12-30: built and tried on this PC only**, 3D repo branch `town-photos` (cut from `town-0.9.10`, version 0.9.11; folder `D:\AbeerSuite\worktrees\town-photos-3d`). Not in `main`, nothing online. How it works, the limits and the steps to go online: the 3D repo's README, "Help us fix the town".

- **Owner's words:** "we need a page in home or game so visitor can upload screenshot and real photo so we can verify and update our game". The plan (guests may send, 5 reports a day; Accept / Reject / Done) was agreed the same day: "Yes, build it".
- Photos lie in a **new private bucket of their own** (`abhayapuri-town-photos`, not made yet), never in `abeersuite-messages`; the words in the game's database. Each online step needs the owner's yes.
- The owner's list needs the game login, so the shop's deploy (`d_shop`) and the owner's mark come first, see [project_3d_town_login](project_3d_town_login.md).
- Visitors' photos are only looked at, like the owner's street photos: never put into the town or a repo.
- Not tried: a real phone (camera, iPhone photos), the Android app's photo chooser, Cloudflare itself.

**Why:** people of the town know best what is wrong, and a photo with the view number shows us the exact spot.

**How to apply:** join `town-photos` after `town-0.9.10` is in `main`. Work through accepted reports by view number (`scripts/town/view.mts`), then press Done.
