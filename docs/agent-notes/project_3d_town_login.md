---
name: project_3d_town_login
description: Login, score board, mute and report for the town game - built 2026-12-29 on branch game-login of both repos, nothing online; steps to go online and what the owner still decides
type: project
---

**Status, 2026-12-29: built and tried on this PC with two test players; branch `game-login` in this repo and in `abhayapuri-3d`. No database, key or deploy online. Each online step needs the owner's own yes.** How it works and the steps in order: the 3D repo's README, "Login, score board and reports".

- **Owner's words:** "i need login to bring voice chat, save avatar gender, score, home (so abhayapuri people start from own home, other from public transport centre like stations but now in front of network service if has no home) (home can be done later)".
- **The game has its own small Cloudflare database**, never the shop's: player number, name, figure, points, best duty, reports, blocks. Never a phone number.
- The shop only checks the phone (`/town-login`, purpose `town` in `/api/portal/otp/send`) and signs a pass (`townPass.ts`, `/api/town/pass`). No Person or Account is made: a player is not a customer.
- **New key `TOWN_LOGIN_KEY`**, only for the shop's website. The owner picks env or DB; the code reads env. Never change it: every player would become a new one.
- Told to the owner and built so, not objected to: playing without login stays open; at most 200 codes a day for the game; WhatsApp first (about Rs 0.115), SMS when it fails (Rs 0.30 to 0.35).
- The 200 a day counts only codes asked for the game. The shop's own login codes have a limit per phone, none in all, as before.
- **Home, later:** store a place near the home (a road or para), not the exact house: with the name it would tell strangers where somebody lives. Others start at a station or bus stand; without a home in front of our shop, as now.
- **Before voice goes online:** `microphone=()` in the 3D repo's `cloud/_headers` blocks it on the town website, and a relay server is needed.
- Not tried: a real code to a real phone, a real phone, the Android app's way back from the login.

**Why:** login first, so that a bad player can be reported and kept out before voice opens.

**How to apply:** the 3D branch already holds `game-moves` (joined and tried 2026-12-29); merge it after `game-moves` is in main, then go online in the README's order.
