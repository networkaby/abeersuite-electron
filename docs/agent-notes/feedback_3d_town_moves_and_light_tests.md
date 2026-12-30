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

- 2026-12-30 (branch `game-login`): same keys in the game and on a tour (owner): P = settings, Esc = asks to exit and Esc again leaves (tour: to the lobby), T, V, M as before; "All keys" lists them first. Settings: Sound and Microphone are on/off switches, View is TPP | FPP with the current one filled. Seen logged in at 568x320 and the lobby at 1024x768; Esc while the mouse is caught by the view, a guest (Login button) and the rest in the shop not tried; only `keys-twice` test run. The Sound row comes in the lobby only when the town is loaded.
- 2026-12-30 (branch `game-login`), replaces the line below about short settings: one window (`settings1` in `src/card.ts`) in the lobby, the game and the city: two speeds, then sound, view, microphone; Customize controls in all three; "Exit game" in the game, "Exit tour" in the city. Seen logged in at 568x320 (all three) and 320x568 (game); not seen as a guest, on a computer, or while the game rests in the shop; test groups not run. Mute and report still needs a new place before voice goes online.
- 2026-12-30 (branch `game-login`): settings in the game and in "Enjoy the city" hold only speed, Customize controls and Exit game (owner). So mute and report ("Players", `account.rows`) has no button on the town site now: it needs a new place BEFORE voice goes online. Seen at 740x360 and 1024x768; test groups not run; not looked at while the game rests in the shop.
- 2026-12-30 (branch `game-login`): "Your result" after Exit game (Play again / Enjoy the city), the tourist button "Play game" opens the lobby, "Customize controls" (now with the bag) also for tourists: their stick and view button follow it. Seen at 740x360, 320x568, 1024x768; `places` and `lobby` tests pass, the other groups not run. Not looked at: the result with real points, leaving while on a toto or while down, customizing upright as a tourist, leaving from inside the shop.
- 2026-12-30 (branch `game-login`): settings in the game are one page (no More; microphone, view, bag and, on a phone, sound are gone from it, each has its own button). Seen logged in at 568x320, 320x568, 1024x768; not as a guest; test groups not run.
- 2026-12-30 (branch `game-login`), after the owner's picture of the known gun game: settings, speaker, microphone beside the map; icons (`src/game/icons.ts`); bag under the stick; Sprint / Cancel; crouch instead of sit (`limbs` in `src/guests.ts`). Seen at 360x740, 740x360, 568x320, 320x568, 1024x768. Not looked at: crouching with a gun, a woman in a long dress, another player crouching or down, the Change buttons screen; test groups not run. At 568x320 the lie and crouch buttons touch each other (as before).
- 2026-12-30 (branch `game-login`): Town map, ?, + and - hidden on the town site only; seen at 1024x768, 740x360, 360x740, big map opens from the small one; test groups not run; look inside the shop with a product in hand. Owner's idea for later, only if zoom is missed: binoculars.
- 2026-12-30 (branch `game-login`): microphone (T) and speaker stand beside the map, for tourist and game; seen at 1024x768, 740x360, 360x740; test groups not run; press the microphone with a real one, look at it with the big map and in a toto.
- 2026-12-30 (branch `game-login`): the round view button of the game also for tourists, named TPP / FPP: seen on phone and PC sizes before the new words; test groups not run; look at it on a toto and beside "Sit down".
- 2026-12-29: Shiva Mandir board now in Assamese (view 4102 1312): see that the words fit and read well.
- 2026-12-29: "Kali Mandir near AbeerSoft" is now "Tengnamari Kali Mandir" (`places.json`, `sounds.json`); not built, not tested; look at its board and listen for its prayer sound.
- 2026-12-29: road straight south past Tengnamari Kali Mandir to 4 No LP School (moved there from -300.7, 1184.8), temple turned to the road, big tree at -79.7, 1032.7: walk the road to the school door, run all groups; `buildings.py` + `keep_looks.py` + `boards.mjs` not run, the data was changed by hand, so the house at the old school spot is missing.
- 2026-12-29: 4 No LP School is a whole ground now (`src/town/lp4.ts`), the road ends at its gate; `public.test.ts` passed, the way on foot from the road to the veranda is not walked in the browser.
- 2026-12-29: the roads that meet at view 3535 4815 are 2x wide and straight (`lay` in `scripts/town/roads.py`, `roads.json` changed by hand): run `roads.py` and see that it gives the same; walk and ride a toto over the crossings; hoardings and poles beside them.
- 2026-12-29: one browser tab froze for minutes after a jump to -300, 1048 while other test runs filled all four cores; a fresh tab did the same jump in 1 s. Cause not known: jump there a few times on a quiet computer.
- 2026-12-29: Lal Bahadur Shastri Path 4.2 m -> 12.6 m (view 3561 5301), one house moved 3 m and one cut 1.85 m by hand in `buildings.json`: walk it, look at crossings, poles and trees at its edge.
- 2026-12-29: road at view 3453 5919 (Lal Bahadur Shastri Path to the Kali Mandir junction) 3.8 m -> 7.6 m, with the new `scripts/town/widen.py "<view>" <times> [--do]`: walk it; see that `roads.py` gives the same `roads.json`.
- 2026-12-29: the red road of the owner on the map, (92,632.6) to (84,978), is straight and 12.6 m (was 4.2 m with bends), seven houses set back (one by 14.8 m): walk it, look at the ends of Lal Bahadur Shastri Path and of the lane beside the Eid Gah, and at poles and trees.
- 2026-12-29: Mohammad Ali Rd 13.2 m only from (92,634) to its turn at (187,549), west of that 4.4 m as before (owner: "1x"); Abul Hussain Sk Memorial Road to the gate of 4 No LP School 10.5 m (view 3725 8454); houses set back or cut by `widen.py`: walk them, look at the turn, the school gate, the joint at (92,634), name boards, poles and trees.
- 2026-12-29: 40 missing lanes (4.2 km) from the owner's map picture, laid by `scripts/town/add_streets.py` (`"seen"` in `streets-way.json`), 127 houses set back or cut: not looked at in the browser yet. Left out, something stands there: north of MG Road at Dentocity, west of Shantipara Rd, north of the highway at JK Automobiles, south of Anajori (river), one west lane off MG Road.
