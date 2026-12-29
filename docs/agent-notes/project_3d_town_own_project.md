---
name: project_3d_town_own_project
description: Trial built on localhost 2026-12-28, nothing online - the 3D town as its own website and deployment, other shops join it (simple WhatsApp shop or full shop), one shared login asked only at checkout
type: project
---

**Status, 2026-12-28 evening: the owner said "start building the /3d town and welcome page in localhost , is in the 3d repo and make a game app for android". Welcome page, `/3d` without login and a trial Android app are built in `abhayapuri-3d` (`site/`, `app/`, `scripts/site.mjs`; how: its README), seen on this PC only. Nothing is online. Going online, the Play upload, other shops, town login and the game each still need the owner's yes. The game is planned in a chat of its own.**

## What the owner wants

- The 3D town as a separate project with its own deployment, where shops are onboarded; Network Service is one of them.
- The town may have its own login, shared with the shops.
- Login or sign-up asked **at checkout**, not at the shop door: "so visitor have free access to all shop like real life".
- A small shop can have some fixed products and phone / WhatsApp ordering instead of a real e-commerce system: "it encourage more shopkeeper to onboard".

## How it is today

- The 3D code is already its own repo with its own files online, but has no website; it opens only inside the shop website (`/3d`).
- `Shop3DOptions` takes one product list, one cart and one sign-in. Our shop is fixed at the centre of the town and its name is written in several files (`decor.ts`, `hoarding.ts`, `rooms.ts`, `street.ts`, `town/lines.ts`, `town/map.ts`, `town/notices.ts`).
- AbeerSuite data has no "which shop" mark (no organisation / tenant id in the schema), so a full second shop needs its own copy and database, or another system.

## Suggested by Claude, not yet agreed

- **Two kinds of shop.** Simple: 20-30 fixed products, "Available" or "Ask the shop", Call and Order on WhatsApp (the customer's own WhatsApp opens with the list written; no WhatsApp API, no charge to us), paid directly to the shopkeeper, no login. Full: live products, cart, bill and payment from its own system. A simple shop can become a full one later.
- **Login.** Before login the cart stays on the device, one per shop, and must survive sign-in. The town gives the shop a short-lived signed pass, never a password. Only the shop being bought from gets name and phone. Match an old customer only by a phone number checked by OTP. Public mode still needs login and photo; private walking is free.
- **Money.** One cart per shop, paid directly to that shop. No single town cart at first: it means collecting other shops' money, with GST and legal work.
- **Simple shop care.** "Price confirmed by the shop" with the last-updated date; a small phone page for the shopkeeper (change price, hide a product, mark closed); say clearly that the order is with that shop; count visits and WhatsApp presses.
- **Order of work.** 1. Our shop becomes "shop number 1" in the 3D code, no change for customers. 2. The town gets its own address; the old `/3d` link keeps working. 3. One simple shop as a trial. 4. Town login. 5. A form for new shops.

## Town website and game (owner, 2026-12-28, later the same day)

Owner's words: "do add separate town website , with a sub domain  so we can access simply . same experience . may be commercial activity restricted in shop becuase no login". And about `/3d`: "old stay same. so real people can do shopping. its additional".

- **Two doors, one town.** `shop.networkservice.in/3d` stays as it is, with real shopping. The town website is additional, on its own subdomain, and must open when the shop website is down. Same 3D build for both.
- **No login there, so no buying there.** Products can be seen; no cart, bill or checkout.
- **No shop redeploy for town changes** is wanted. Built 2026-12-29 for the shop: `shop.json` on Cloudflare names its version (see [project_3d_shop_plan](project_3d_shop_plan.md)); the town website has its own `data/town.json`. Sounds already need no deploy.
- **Found in the code:** the shop website gives the town its products, texts, live prices and the list of sound files (`/api/shop/town-sounds`); the town website needs its own saved copy of these. The online 3D files answer only `https://shop.networkservice.in` (CORS), so the new address must be allowed or serve the files itself. Hosting on Cloudflare needs the owner's sign-in (wrangler).
- **Game idea "Protector of Abhayapuri"** (online since 2026-12-29, see [project_3d_town_game](project_3d_town_game.md)). Owner: "it may be a custom zombie look like 4 foot animal, and criminals. you are the protector . gun can be found different places or from death caret". Suggested by Claude: started by a button, apart from shopping; creatures turn to smoke, criminals surrender, no blood; townspeople cannot be shot; no fighting near prayer places, schools, hospital, statues; single player first; its files download only when the game starts.
- **Size, measured on 0.9.6:** all files 13 MB (code 0.6 MB compressed, songs 4, azaan 5.7, voices 1). The app's install size does not grow, only its cache. Each version is its own folder, so a new one downloads again; a common folder for unchanged files would save that.

## Addresses and Android app (2026-12-28)

Owner: "town. domain will let down load the android app. and real game town.domain/3d".

- `town.<domain>` = light welcome page: pictures, "Play now", "Get the Android app". `town.<domain>/3d` = the town at once, no login. `shop.networkservice.in/3d` stays, with real shopping. `town.networkservice.in` confirmed by the owner 2026-12-29.
- Suggested by Claude: a separate Android app, built like the customer app (opens `/3d` full screen, so town changes need no app update); the button opens Google Play, not an APK; hidden until Google approves. A bare website in a frame may be refused by Google, and a gun game means answering the age-rating form again; keep it apart from the shopping app.
- In our shop there: look, open the box, details, saved price marked "Check today's price in the shop"; no cart. "Buy in our shop" opens the product in the shop website.
- Order: `/3d` and welcome page on this PC, then online, then the app after real use.

## Bots, spam and scams without login (2026-12-28, suggested by Claude, not yet agreed)

- **Leave nothing to steal:** no accounts, bills, payments or customer records there, and no call to the shop website or database on a visit (saved lists only). Check Cloudflare's limits and charges before going live; billing alert if any part is paid.
- **Spam:** ready-made greetings only, never free text between visitors. Without login, ready names ("Visitor 24"), or strict rules: short, no numbers, links or bad words.
- **Scam:** never ask OTP, password, card or payment there, and say so on the welcome page. "Buy" opens only the real shop address. Each new shop and its WhatsApp number is approved by the owner; the shopkeeper edits after OTP login.
- **Visitors seeing each other (`live/`, not online yet):** has 20 per hall, 2,000 in all, message size and speed limits, silent ones out after a minute, nothing stored. Missing: a limit per internet address (not too tight, many Jio / Airtel customers share one), a hidden bot check before joining (the `Origin` check can be faked), a check on impossible speed, an off switch. One bot could fill all 2,000 places today. So open for single visitors first.
- **Rewards:** play free; claiming needs phone OTP, once per number, score checked on the server, best collected at the counter.

## Cloudflare and app download (2026-12-29)

Owner: "yes , use town and confider cloud flare too to make it ready. and let another subsession create android app browser downloadable".

- **The app is downloaded from the welcome page (APK), not from Google Play for now.** This replaces the earlier suggestion.
- **ONLINE since 2026-12-29 on the owner's word: https://town.networkservice.in now with 3D 0.9.8 (quieter street talks), the game and the Android app's download, all 581 files read back the same.** 0.9.8 is frozen there (browsers keep its files for a year): any later change to the 3D needs a new version number before it is sent. Not sent: the "help us correct the town" part with the phone number (3D repo 5cf5272), the owner has not said yes to it; it is in the 3D repo's `main`, so a send from `main` would publish it (0.9.8 went from a clean copy with the older `site/index.html`). Made with `cloud/`, `scripts/site-online.mjs` (`npm run site:online`, `-- --try`, `-- --send`). Tried with Cloudflare's own program on this PC. Plain files only, free without a visit limit on Cloudflare's free plan (read in their docs 2026-12-29: 20,000 files, 25 MB each).
- To send again: the owner's yes, then `npm run site:online -- --version <v> --send` (signed in with `npx wrangler@4 login`). The town carries its own copy of the 3D version, kept in `dist/town/`; the shop's one on 3d.networkservice.in stays apart (0.9.6 is there since 2026-12-29, without the game). Build a new version from saved code, not from a folder with unsaved lines. **No shop deploy is needed:** the list is read from the website on this PC when sending. So prices and sounds stay as on the day of the last sending, until a daily refresh is made.

## To decide

- Yes or no to the separate project, and when.
- The Android app's name ("Abhayapuri 3D" suggested).
- Which friendly shop is the first trial (a shop only with its owner's agreement).

See [project_3d_shop_plan](project_3d_shop_plan.md) for the town itself.
