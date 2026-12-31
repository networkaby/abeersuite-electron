---
name: project_3d_town_fix_photos
description: "Help us fix the town" - visitors send photos of the real place, the owner checks them in a private list; online since 2026-12-30 (0.9.11), built from branch town-photos of the 3D repo
type: project
---

**Status, 2026-12-30: online on town.networkservice.in as 0.9.11** (owner: "do it"; bucket, table, game server and website done, checked live with one test report, which was deleted), 3D repo branch `town-photos` (cut from `town-0.9.10`, version 0.9.11; folder `D:\AbeerSuite\worktrees\town-photos-3d`). Not in `main` yet: any later upload of the town or of `live/` must contain this branch and be 0.9.12 or higher. How it works, the limits and the steps to go online: the 3D repo's README, "Help us fix the town".

- **Owner's words:** "we need a page in home or game so visitor can upload screenshot and real photo so we can verify and update our game". The plan (guests may send, 5 reports a day; Accept / Reject / Done) was agreed the same day: "Yes, build it".
- Photos lie in a **new private bucket of their own** (`abhayapuri-town-photos`), never in `abeersuite-messages`; the words in the game's database.
- The owner's list needs the game login, so until the shop's login page is live, the town is sent again and the owner is marked, reports only wait there, see [project_3d_town_login](project_3d_town_login.md).
- Visitors' photos are only looked at, like the owner's street photos: never put into the town or a repo.
- Not tried: a real phone (camera, iPhone photos), the Android app's photo chooser.
- Offered, not answered (2026-12-30): with a tick, also send the photo's GPS and date, and a button "I am at this place now".
- **"Take photo" (2026-12-30, owner: photo part first, location later):** built as 0.9.13 on branch `town-photos` (which now holds 0.9.12), not online, no real phone tried. The website needs an upload; the Android app needs 1.2.0 (camera permission), built and signed with the owner. Also in it: large phone photos open with little memory (the live 0.9.11/0.9.12 said "One photo could not be opened" on the owner's phone, cause not proven), HEIC changed on the device (libheif-js, LGPL), a button for each camera and zoom. "I am here" (live location puts them at that spot in the town) comes later.
- **Question first (owner, 2026-12-31):** "we can ask at first, what's wrong then we proceed as per answer"; for a road "take the nearest correct road so we connect, if possible take the end of the road". Built as 0.9.14 on `town-photos`: one question per screen, game picture beside the real look (faint over the camera, too), old thing moved / dropped / not known, wrong roads drawn on a map (dots can be dragged, added and removed; the road curves through them). Not online; needs the owner's yes for table, game server and website, in that order (README of the 3D repo). 0.9.13 is in it, so only 0.9.14 needs to go up.

**Why:** people of the town know best what is wrong, and a photo with the view number shows us the exact spot.

**All lenses (2026-12-31, owner: "I have 3 different cameras to select but I see only one"):** in app 1.2.0 the owner's phone showed only Front and Back. A page must ask for `zoom: true`, and many phones hide the extra lenses from pages anyway, so 0.9.16 also has "Phone's camera" (the phone's own camera app); inside our app only from 1.3.0. ONLINE since 2026-12-31 (town 0.9.16, app 1.3.0, code 4); waits for the owner's try on the real phone.

**Gaps closed (2026-12-31, owner: "fix it and find more gap like this"):** 0.9.17 on the 3D repo main, NOT online (needs the owner yes: game server first, then website; no new table). Back office shows map, answers and the number of the road itself; the two name boxes looked alike, so "The name is wrong" is now an answer of its own; a marked place gets a game picture with a pin. Also in 0.9.17, by the owner on the trial: his own moving arrow on the maps; a press takes only the part of a road between two crossings, more presses add parts; each answer says what it means, and "Something is missing" (unclear to him) became "Add a new place". The owner then took the explanations under the answers away again (short names are enough), wanted "Does it stand here?" live (turn and walk, `src/fix-view.ts`) and no needless question: our building is asked about only when one stands at the marked place. The Places list and the big map close with x and the Back button of a phone. Checked in the browser on trial data.

**How to apply:** join `town-photos` after `town-0.9.10` is in `main`. Work through accepted reports by view number (`scripts/town/view.mts`), then press Done.
