---
name: 3d-town-moves-and-light-tests
description: 3D town map work - "123-456" means move the building or view at 123 to 456; small changes get no deep test, they are listed as untested and tested together later
type: feedback
---

Owner, 2026-12-29, for the 3D town (repo `abhayapuri-3d`):

1. **`123-456` is a move order.** The building or view at place 123 goes to place 456. The first is always "from", the second "to". Each number is a view number, the 8 digits above "Exit 3D"; read both with `node scripts/town/view.mts "6001 8387"` in the 3D repo (see [the plan note](project_3d_shop_plan.md)). If it is not clear what stands at 123, ask in one line.
2. **No deep test for a small map change.** Make the change, build it so the owner can see it, add one line to the list below. No full test groups, no browser walk, no separate copy just for testing.
   The same for every simple change of the game: a word, a colour, a button (owner, 2026-12-30: "no test for simple changes"). Only types and build.
3. **Test once for many.** When the change is big, or enough small ones are waiting, run everything once: all test groups, types, build, one walk through all listed places. Then empty the list.

**Why:** the full round for every small move costs much time and money.

**How to apply:** tell the owner plainly that a change is untested. Never upload or push a version while the list has lines: run the full round first.

## Untested changes

Full round done 2026-12-30 for 0.9.10 (all test groups, types, build, browser walk; every road checked every 3 m, no new lane has anything standing on it). Not covered there, still open:

- Lobby, Settings, result card and tour were seen as a guest on a PC and at 568x320 and 360x740; not as a guest on a real phone, nor customizing upright as a tourist, leaving while on a toto, or crouching with a gun as seen by others.
- 0.9.12 (`voice-online`): all test groups and a walk with two invented players on one PC; not a real microphone, a real phone, or the helper servers.
- `roads.py` was not run again to see that it gives the same `roads.json`; the sound of Tengnamari Kali Mandir was not listened to; the house at the old school spot is missing.
