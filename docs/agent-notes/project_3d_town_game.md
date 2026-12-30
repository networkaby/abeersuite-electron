---
name: project_3d_town_game
description: Game "Protector of Abhayapuri" in the 3D town - ONLINE for all on town.networkservice.in since 2026-12-29 (3D repo 0.9.7); waves only for events; prizes need the owner's yes
type: project
---

**Status: the first small trial is built (owner, 2026-12-29: "Yes, start building"), 3D repo version 0.9.7, and online on the town website since 2026-12-29 (owner: "Yes, put it online"). Prizes and the bigger game each need the owner's yes. Points stay in the visitor's browser and can be changed there.**

## The regular game (owner, 2026-12-29), built the same day, this PC only

- Owner: "remove three waves. it don't match the theme. the game is about a real town real experience. those will be ok for events not reguler". So the three waves of smoke beasts are **for events only** (`/3d?game=event`); the parts below about waves, computer parts and hidden people describe that event game.
- Owner's wish for the regular game: people who do anti-social things, seen any time and anywhere; kill points are added to a sum total, of exp points (long survival) only the highest is kept; not saved in the DB yet, "for now dummy".
- Owner, same day, after playing: enemies do not come in a swarm. They rob a house, which may be on fire, seen while riding or walking; or they wait in random places; the player clears them. They follow who leaves them, but each gang has a **fixed number**. The control room sends a **wireless message** about a new incident, seen on the map. All built.
- Owner, on surrender: killing is allowed; or call the police and hand over **alive for large points**, only where it is safe to wait: who leaves him gets fired at again. Built: alive is 3 times the points (our number); a policeman on duty nearby comes by himself.
- "robbing some house in fire" was read as a house on fire; the owner was told.
- Owner: "pick up should work": bullets are taken also without a gun (kept for the first gun), health kits also in full health (3 at most, used by themselves under 40).
- Owner, 2026-12-29, on this PC only as 0.9.9 (0.9.8 is what is online): guns look real (no make, no name), fire buttons at both thumbs like PUBG, one call brings a police van with several policemen for all in the place, each killed one leaves a gun, bullets or a kit, and they surrender only if the player has the better weapon AND the better health.
- Owner: "change view like pubg in game too": the game starts over the shoulder (`SHOULDER` in `behind.ts`), button View / key V changes to the eyes; kept apart from the choice in the town (`protector:view`).
- Owner, 2026-12-29: "do it so we can place control as we like": menu, "Change buttons": drag and size the two fire buttons, Change gun, Reload and the walking stick; kept on that phone, upright and sideways apart. In 0.9.9.
- Owner, 2026-12-29: "no pause since it multiplayer game. each player see same incident and go there to protect. more rubber in the group". Built in 0.9.9: one town for up to 20 players, the same robbers with the same health, 5 to 9 at a robbery and 4 to 8 waiting gangs; the menu and the map stop nothing.
- Owner, 2026-12-29: "let select Avater, Gender once and keep saved. other will see same". Built in 0.9.9: name (may stay empty), man or woman, one of four figures each; asked once before the first game, kept on that device, changed under "?" with "Change my figure".
- Owner, 2026-12-29: "in incident place no normal movement, scary cry, people watching from far in group and discussing (sound will be added, make game sound in sound page)". Built in 0.9.9: nobody walks or drives within about 30 m, groups of 3 or 4 watch from 31 m on, cries from the robbed house. Sounds page has a part "Game" with 8 kinds; until the owner adds files the browser makes simple sounds. The sounds page must be closed and opened again once to show it.
- Owner, 2026-12-29: "display score like pubg, dont let turn the toto when new message received, in desktop esc to exit, ask replay exit on killed, start from in front of network service, right click to aim, scroll to change gun, gun on hand will decrease movement speed, scroll to hide gun, opposite scroll to gun and stronger gun, see what in bag like pubg". Built in 0.9.9: kills, points, exp, on duty at the top left and who took whom out; Esc asks, Esc again leaves; wheel up = stronger gun, down = only the stick; pistol 12% and rifle 24% slower; bag with Tab, B or its button. This replaces the earlier "no score board" and "right click frees the mouse" in the game.
- Owner, 2026-12-29: "not possible to know the short cut for new one, the esc key should give one more button setting". Built in 0.9.9: Stay / Settings / Exit game on Esc; Settings has microphone, sound, view, bag, speed and the list of keys; keys are written on the screen. Any new key must be put into that list, too.
- Owner, 2026-12-29: "one more option go off duty and do shopping from network service and feel the beauty of the town, so we dont need to ask play or not". Built in 0.9.9: on the town website everybody is on duty by themselves (first time after name, figure, rules); "Go off duty" brings them into our shop and is remembered till "Go on duty". Our choice, told to the owner: on the shop website nobody is put on duty, only the button "Play Protector"; the old message "Play our game?" is gone on both.
- Owner, 2026-12-29: "make wider in computer, make the bag like pubg, in off duty esc should pop up with relevant settings and go on duty, scroll should allow to put off weapon too". Built in 0.9.9: wide windows, bag with weapon places and pictures, empty hands at the end of the wheel or with X (Fire takes the weapon again), Esc window off duty and in our shop. Not in the bag: throwing things away.
- **Sit and hide** (owner, 2026-12-29: "let player hid himself after wall etc."): key C or the Sit button on the phone. Behind a low wall robbers do not see or shoot who sits; firing brings one up for a moment. Built in 0.9.9, this PC only, not tried on a real phone.
- **One key, one meaning** (owner, 2026-12-29: "P for setting again p for place?"): on a toto L = Where to, K = Talk; P, T and B belong to the game. Check for a clash before giving any new key.
- **Small start, tougher with skill** (owner, 2026-12-30: "first incident should happen near by new player in small scale to warm up", "toughness increase as per player skill grows"). New = no kill points yet: about 7 s after the start two thieves without guns, no fire, at one of the nearest houses (28 to 130 m); big calls wait till it is over. Level 1 to 6 by total kill points (0, 100, 300, 700, 1500, 3000), never goes back: each level one robber more (4 at a robbery on level 1, before 5), 10% more health and points, harder and quicker blows, a leader from level 3. A gang has the level of the player it was made near. Points come from the device, so a level only decides toughness, never a prize. Built in 0.9.9, needs the new game server; not online.
- **The small server is online since 2026-12-29** (owner: "steps 1 to 3 can run on Cloudflare. do it now"): Worker `abhayapuri-3d-live`, `wss://3d-live.networkservice.in`, free plan, about 100 player-hours a day. Only the shop and town websites may connect. **The town website uses it since 0.9.9, online 2026-12-29** (owner: "Yes, put it online"), without voice; checked live with one pretend second player. `cloud/_headers` must name the server in `connect-src`, else browsers block it; `site-online.mjs` checks that. 0.9.9 was sent from branch `game-moves`, not from `main`: any later upload must contain that branch and be 0.9.10 or higher. Other players are seen about 0.4 s late from this PC; not measured on mobile data. Any change of the rules in `src/game/` or `live/` needs `npx wrangler@4 deploy -c live/wrangler.jsonc` again.
- **Points come from the server** and are shared by who hit how much; impossible hits hurt nobody.
- **The server moves the robbers** (owner, 2026-12-29: "if we do in mobile it may not match position to each other"): built 2026-12-29 on branch `game-moves` of the 3D repo; all players see them in the same place, nobody's internet stops them. A player's device only sends the server a small map of the place first. Checked online with two pretend players.
- **Moves like the known gun game** (owner: "can we match, we keep toto ride , sit"): jump, climb a low wall, lie down, come up from cover to shoot, a sign "Covered" / "They see you". Nobody drives. Keys Space, Z, C, J. Tried in the browser on this PC (also phone sizes), not on a real phone or with two real people.
- **Down, a friend lifts one up** (owner, 2026-12-29: "Friend lifts you up"): 20 s ring (then 15, 10), hold 4 s, up with 40 % health, helper 15 points; nobody comes = our shop door, points kept; alone 3 s; all down = robbers win. Replaces the "You were killed" card. 3D repo `87bff05`, tried in the browser with a pretend friend, not with two real people or a real phone.
- **Login, score board, mute, report** (owner, 2026-12-29: "i need login to bring voice chat, save avatar gender, score, home"): built on branch `game-login` of both repos, this PC only, nothing online. See [project_3d_town_login](project_3d_town_login.md). **Voice goes online only after login** (owner, 2026-12-29), with a relay server, mute and report; prizes after that, too.
- Our choices, told to the owner: a kill counts for who did it, a handover for all who stand near, things lying about are each player's own, no player can hurt another. A player in a toto is only a mark on the map for the others.
- Only plain houses without a name are robbed, never a named shop or place.
- The town stays as it is: real hour, people, traffic. Town people run from the fight and cannot be hurt. Bad people are invented, with cap and mask: bag snatcher, lock breaker, gunman, gang leader; the last two fire.
- No end but one's own; health finished = points shown, play again.
- The total and the best exp are kept in the browser, where anybody can change them: no prize before login and a server score.
- A robot player with the real rules cleared 2 gangs in 4 minutes. Same things untested as below: a real phone, the mouse held by the browser, sounds by ear.

## The trial as built (now the event game)

- Open to all on the town website (`game` in `site/town.ts`); the waves for events (`?game=event`) only at localhost or 192.168.x (`AT_HOME`). The code is in `src/game/`, explained in the 3D repo's README.
- Extra download 13 KB, only after "Play Protector".
- A robot player with the real rules won whole rounds in 2 to 2.5 minutes; a slow one fell to 21 of 100 health. A round is shorter than the 8 minutes planned for five waves.
- Differences from the plan: no torch, it is evening light; after winning one can only play again; the last beasts must be beaten too before one wins.
- Owner tried it 2026-12-29: "its ok". Asked for and added: a message "Play now / Not now" for 10 seconds, once in a visit (`src/invite.ts`); in the game a right click opens no card, it only frees the arrow and the game waits; "Exit 3D" reads "Exit game" while playing and leaves only the game.
- Owner's wish, same day: crates, guns, bullets and health kits are picked up by themselves; only the computer part needs Enter or the orange button.
- No time limit: a round ends when all is won or health is finished.
- Closed to the game besides the 60 m places: inside every building except our shop, and the plot of Kala Parishad.
- **Not tested:** a real phone (speed, feel of the thumbs), a real mouse held by the browser, how the sounds are to the ear, a person playing.

## The owner's own words (2026-12-27 and 2026-12-28)

- "we can have gun game fun too. the longest survivor will get reward every hour"; "find things in random places in the town and in our shop to , and come to our shop and claim reword game".
- "suppose we add a wild animal and visitor kill them with gun to protect public ?"
- "animal mean not normal animal it may be a custom zombie look like 4 foot animal, and criminals. you are the protector . gun can be found different places or from death caret" (a crate dropped by a beaten enemy, as in PUBG).

"4 foot animal" is read as **four-legged**, about 1 m high. The owner was told this and did not correct it.

## Agreed plan (suggested by Claude, accepted by the owner)

**The four choices**

1. People and traffic go away during the game, so nobody innocent can be shot and the phone has less work.
2. The trial has smoke beasts only; criminals come later.
3. Prizes, after the trial: a "Protector of the Hour" name on a board every hour, and one real prize a day. This replaces the owner's first wish of a reward every hour (up to 24 a day).
4. It opens on the town website. **Changed by the owner, 2026-12-29:** also in the shop website's 3D ("no problem if the game is available in shop site to . in shop auto be come normal and normal to shopping and check out (if login exist)"): inside our shop the game rests, outside it goes on. Not in the shopping app: a gun game can change the age rating on Google Play.

**One round, about 8 minutes**

- "Play Protector" button, siren, people go inside, traffic stops. The player starts at our shop with a torch and a stick.
- Five waves, each harder. One lost computer part is hidden near in each wave; the player brings the parts to our repair counter. With all five the big light comes on, the smoke clears, the town is saved.
- Then the player may go on as long as possible (the longest survivor). Health finished = score and "Play again", no death scene.

**Enemies**

- Smoke beasts: invented, four legs, glowing eyes, like no real animal; three kinds (normal, fast, big and slow); hit, they turn to smoke.
- Later, criminals: masked, invented, no community, language or real person shown; beaten, they drop the weapon, raise their hands, the police take them. They never rob a real named shop.
- No blood.

**Guns and crates**

- Small gun, fast gun, strong gun with few bullets; invented names and shapes. Guns, bullets and health kits lie in new places each round.
- About one enemy in four drops a crate, the big beast always.

**Controls**

- Walking and looking as now. Phone: shoots by itself when the cross is on an enemy, or a fire button; orange button picks up; two small buttons for change gun and fill bullets. Computer: left click shoots, Enter picks up, 1 2 3 and R. Right click and Esc already free the mouse arrow, so never use them for aiming.
- The small map shows enemies as red dots.

**Safe places**

- No enemy and no shooting within 60 m of prayer places, schools, hospitals and statues.
- Our shop gives health and bullets, for only 20 seconds each time, else a player hides there and wins.

**Score and rewards**

- Points from waves, enemies and parts brought back, not from time alone.
- Always free, never a purchase needed. A prize needs phone OTP, a score checked on the server, and is collected at our counter. No prizes in the trial.

## Screen and audio chat (owner, 2026-12-29)

- Screen like the known gun game: no score board or Exit while playing, compass, the phone's back button asks before leaving, speed of the view to choose. 3D repo `6d9f7dd`.
- Audio chat is a trial on this PC and Wi-Fi only; the owner wants a login before it goes online. Also needed then: mute and report a player, and a relay server. How to try it: 3D repo README, `scripts/phone.mjs`.
- Benches, chairs and the four park swings can be used on duty since 2026-12-29 (owner: "let player seat", "let sit and play"); the people on benches change by the clock because the owner did not want the same two always there. 3D repo `7bf08df`, only on this PC; not tried on a real phone or with two real players.

## First small trial

- **In:** one player, Main Road near our shop, smoke beasts only, two guns, crates, three waves, three hidden parts.
- **Later, in this order:** criminals and police, five waves, more roads, score board, prizes, playing together last.
- First only on this PC, then on the town website.
- At most 8 enemies at once, 5 on a slow phone. Target under 1 MB extra, downloaded only after pressing Play; a target, not measured. Try it on a real cheap phone before adding more.

## Found in the 3D code (3D repo `main`, 2026-12-28)

- **Gandhi Maidan does not fit:** on our map JNMG Girls School and Durga Mandir stand at its edges, and children play there (`src/town/players.ts`).
- **Main Road near our shop fits:** the nearest school or mandir is about 116 m from our door, the park statue about 142 m. With 60 m kept quiet, 58 % of the road length within 250 m of the shop stays free, 69 % within 400 m. Measured in a straight line from the points in `places.json`, so check again when places move.
- Kala Parishad, with its place of honour for Zubeen Garg, is about 28 m from our shop: enemies never enter buildings, and check its front when building.
- Walking is 1.9 m/s, running three times that: beasts must be slower than a runner.

**Why:** the owner wants fun that brings people to the town and to our shop, without hurting anybody's feelings or the shopping app.

**How to apply:** the trial is there to be tried by the owner first; ask before each next step. See [project_3d_town_own_project](project_3d_town_own_project.md) for the town website, and [project_3d_shop_plan](project_3d_shop_plan.md) for the town's rules on prayer, tribute and sounds.
