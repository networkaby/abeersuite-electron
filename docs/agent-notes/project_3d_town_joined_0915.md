---
name: project_3d_town_joined_0915
description: 3D town 0.9.15 (all work of 29-31 December 2026 joined) is online since 2026-12-31 and in the 3D repo's main, not pushed
type: project
---

2026-12-31: branch `town-next` (folder `D:/AbeerSuite/worktrees/town-next`) of the 3D repo is version **0.9.15** and holds `sound-templates` (with `sound-map`), `back-office`, `town-photos` (app 1.2.0), `main` and `town-fences`. Types, build and all tests pass; the start of the game, two fences and the first page of the fix form were looked at in the browser. **ONLINE since 2026-12-31** (owner: "Yes, put it online"): table `fix_more`, game server (version 3f286bcf, the one before is ae0c3cdd), town website. `main` of the 3D repo stands on it (6aa604a), not pushed. Android app 1.2.0 (code 3, camera in the fix form) is online since the same day, signed by the owner, not tried on a real phone; 1.1.0 is kept in `dist/app/1.1.0`.

- **Beginner start:** the server moves the robbers now, so the small first incident and the gangs that grow with the points were carried over from the phone's code to `src/game/arena.ts` and `brain.ts`.
- **`town-fences`** is the work that lay unsaved in the main 3D folder since 29 December (fences, ponds, bridge, Maha Smaxan). The loose files there are the same as the branch.
- The owner's draft of the sound map (11 own places, 32 kinds) lay only in a temporary folder; a copy is in `D:/AbeerSuite/worktrees/sound-draft-saved`.

**Why:** five branches had grown next to each other and the back office alone, or the town alone, would have undone another part.

**How to apply:** new 3D work starts from `main` again; the next town version is above 0.9.15. The owner's sounds page (port 3209) runs the new code from the main folder since 2026-12-31 and sent the sounds to the town in pieces. The sound map draft waits there (`town-sounds/map-draft.json`) until the owner presses "Send map to internet"; it is not in the town yet. A new version goes online in this order: table, game server, website.

**Trap:** in a covered browser window the game draws one picture a second, so it answers the server too late and no incident comes. Drive the pictures with a timer before calling it broken.
