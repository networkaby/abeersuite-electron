---
name: project_3d_town_joined_0915
description: All finished 3D town work of 29-31 December 2026 is joined in the 3D repo's branch town-next as 0.9.15, tested, not online and not in main
type: project
---

2026-12-31: branch `town-next` (folder `D:/AbeerSuite/worktrees/town-next`) of the 3D repo is version **0.9.15** and holds `sound-templates` (with `sound-map`), `back-office`, `town-photos` (app 1.2.0), `main` and `town-fences`. Types, build and all tests pass; the start of the game, two fences and the first page of the fix form were looked at in the browser. **Not online, not pushed, not in `main`.** Online is still 0.9.12.

- **Beginner start:** the server moves the robbers now, so the small first incident and the gangs that grow with the points were carried over from the phone's code to `src/game/arena.ts` and `brain.ts`.
- **`town-fences`** is the work that lay unsaved in the main 3D folder since 29 December (fences, ponds, bridge, Maha Smaxan). The loose files there are the same as the branch.
- The owner's draft of the sound map (11 own places, 32 kinds) lay only in a temporary folder; a copy is in `D:/AbeerSuite/worktrees/sound-draft-saved`.

**Why:** five branches had grown next to each other and the back office alone, or the town alone, would have undone another part.

**How to apply:** new 3D work starts from `town-next`, not from `main`, until it is merged. Bring it to `main` together with a restart of the owner's sounds page (port 3209): that page reads the files of the main folder, and an old server does not go with a new page. Replace the loose files only after comparing them with `town-fences`. To put it online, on the owner's yes: the table (`live/schema.sql`), the game server, the website, in this order. The game server must come from `town-next`, else the back office loses "who is online".

**Trap:** in a covered browser window the game draws one picture a second, so it answers the server too late and no incident comes. Drive the pictures with a timer before calling it broken.
