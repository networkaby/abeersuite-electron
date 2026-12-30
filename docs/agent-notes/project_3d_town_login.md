---
name: project_3d_town_login
description: Login, score board, mute and report for the town game - built 2026-12-29 on branch game-login of both repos, database made, the rest not online; steps to go online
type: project
---

**Online 2026-12-30 (owner: "final check and upload make it live"): town 0.9.10 and the game server, with lobby, training, tourist, crouch, new settings and 40 lanes. Sent from the 3D repo's branch `town-0.9.10` (`game-login` + main; not in main yet): the next upload must contain it and be 0.9.11 or higher. Voice stays off. The Login button was NOT there on that day: `site.mjs` adds it only when the shop's `/town-login` is really live; then run `site-online.mjs --send` again, no new version needed.** Before that, 2026-12-29: ** shop part is on main; 3D part waits on branch `game-login` (it holds `game-moves` and main). The empty database `abhayapuri-game` is on Cloudflare since 2026-12-29 (owner: "continue all make it ready"; key in Vercel settings). The key is made and in Vercel, and the game server is online with login since 2026-12-30 (from branch `game-login`, c0d4fc7: deploy `live/` only from a branch that holds it). Not yet: the shop's deploy (`d_shop`, the owner pushes), the town upload, the owner's mark.** How it works and the steps in order: the 3D repo's README, "Login, score board and reports".

- **Owner's words:** "i need login to bring voice chat, save avatar gender, score, home (so abhayapuri people start from own home, other from public transport centre like stations but now in front of network service if has no home) (home can be done later)".
- **The game has its own small Cloudflare database**, never the shop's: player number, name, figure, points, best duty, reports, blocks. Never a phone number.
- The shop only checks the phone (`/town-login`, purpose `town` in `/api/portal/otp/send`) and signs a pass (`townPass.ts`, `/api/town/pass`). No Person or Account is made: a player is not a customer.
- **New key `TOWN_LOGIN_KEY`**, only for the shop's website. It is kept in Vercel settings. The owner makes it with `node scripts/login-key.mjs` in the 3D repo; an agent never sees it. Never change it: every player would become a new one.
- Told to the owner and built so, not objected to: playing without login stays open; at most 200 codes a day for the game; WhatsApp first (about Rs 0.115), SMS when it fails (Rs 0.30 to 0.35).
- The 200 a day counts only codes asked for the game. The shop's own login codes have a limit per phone, none in all, as before.
- **Guests play for now, voice only with login** (owner, 2026-12-30: "we keep it open for now , like login and guest , login will have p2p conversation.  and we may restrict guest if need"). Built on `game-login`; voice is still only on this PC. A switch for "login only" is not built.
- **Lobby** (owner, 2026-12-30: "since it going toward a game it should have lobby like things where user do setting and learnings"; "make it like a game remove exit 3d button and list, product group etc in side shop only"). Built on `game-login`, only for the town website: login or guest, figure, name, language, settings, scores and a practice must come before the town; no "Exit 3D"; product list and groups only inside our shop. Guests have 2 of 8 figures, login opens all (owner, 2026-12-30: "Keep 2"). The shop's own `/3d` is unchanged. Not online, not tried on a real phone.
- **Tourist** (owner agreed in a side chat, 2026-12-30): at each entry and after being killed "Play game" or "Enjoy the city". A tourist sees all, nobody attacks them, no game signs on their screen, a "Tourist" tag; training starts by itself only the first time and has "Exit training". Who is logged in speaks and is heard by everybody near; guests only listen. Built on `game-login`, tried on this PC only. The town website and the game server must go online together. Left out for now: "Quiet city" switch, "Tell police" button.
- **Home, later:** store a place near the home (a road or para), not the exact house: with the name it would tell strangers where somebody lives. Others start at a station or bus stand; without a home in front of our shop, as now.
- **Before voice goes online:** `microphone=()` in the 3D repo's `cloud/_headers` blocks it on the town website, and a relay server is needed.
- Not tried: a real code to a real phone, a real phone, the Android app's way back from the login.

**Why:** login first, so that a bad player can be reported and kept out before voice opens.

**How to apply:** the 3D branch already holds `game-moves` (joined and tried 2026-12-29); merge it after `game-moves` is in main, then go online in the README's order.
