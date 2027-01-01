---
name: project_3d_town_sound_map
description: Sounds page has a tab "Map" - own places with three layers and time slots; built 2026-12-31 on branch sound-map (3D repo), not online
type: project
---

Built 2026-12-31 on branch `sound-map` of the 3D repo (worktree `D:/AbeerSuite/worktrees/sound-map-3d`), on top of `quick-sounds`, which is on top of `voice-online`. **Not online.** How it works: README of the 3D repo, "The map of the sounds page".

**Owner's rules (2026-12-31):** the general list "Places and times" stays as it is; a customised place either uses only its own sounds or keeps both. Time slots belong to each layer, with no overlap in the same layer. Background sounds play together, main sounds one after another. One drop-down "Copy from" at each place, with the general list and the own places. Sound gets softer with distance and is zero at the line of the circle.

**Decided while building:** a school does not silence an own place, because JNMG Girls School stands right behind the park where the owner wants a flute always. No music at the Zubeen Garg statue until there is a written permission.

**How to apply:** the owner's page on port 3209 runs from the main 3D checkout, so the tab shows there only after this branch is in it and the page is restarted. Test only on a copy of the sounds folder. Going online needs a new town version; older ones skip the map. Open: which places teach singing (Jyoti Sanskritik Anusthan, Kala Parishad?), and files for singing, restaurants, showrooms and marriage halls.

A trial page for the owner runs on port 3219 with a copy of the sounds in `D:/AbeerSuite/worktrees/sound-page-try` (never online); places saved there lie in its `town-sounds/map-draft.json` and are to be carried over to the real folder.

2026-12-31: branch `sound-templates` (da574bb, folder `D:/AbeerSuite/worktrees/quick-sounds-3d`, contains `sound-map` with the sticky top menu): size and loudness for each layer, one design for all places of a kind, "Make this one special". Order: own place, template, general list. Not online. Trial page on port 3220 with its own copy `D:/AbeerSuite/worktrees/sound-page-try-2`; the older trial page 3219 is left running until the owner has saved there. An old page and a new server do not go together: always swap both.

Joined with all other town work in `town-next` (0.9.15): see [project_3d_town_joined_0915](project_3d_town_joined_0915.md).


**2027-01-01:** branches `sound-templates` and the Antigravity work (Draw area, search, Sound sources / Sound kinds / Place kinds) are joined in the main of the 3D repo (5bb02e3, not pushed) and run on port 3209. The Map is the only place to set sounds and people; "Places and times" is a report of it. 40 changes still wait for "Send map to internet". Sound kinds and sources are empty on the real page: their first lists are only in the `sounds.json` of the repo, not in the owner's table. Copy of the table and the waiting draft from before: `D:\AbeerSuite\worktrees\sounds-backup-2027-01-01`.
