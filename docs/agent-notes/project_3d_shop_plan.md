---
name: project_3d_shop_plan
description: 3D walk-in shop / virtual Abhayapuri bazar - what the owner asked for (2026-12-25); media table, 3D readiness and stage 1 (one customer, hidden trial) built 2026-12-25
type: project
---

Owner, 2026-12-25, still at the talking stage:

- Add a 3D version with real products; the current shop experience must not change.
- Keep the 3D resources separate and manageable.
- Grow to about half a km around the shop: real buildings, trees, road, matching the real look.
- Other shops are shown but do not sell until onboarded (not planned now).
- Two customer modes: private (no identity, no communication) and public (login and photo
  mandatory; identity shows on tap when close).
- Social features may return for this, see project_own_social_removed.md.
- Build order (owner, 2026-12-25): 1) single customer, 2) many customers together with no
  communication, so no Social, 3) communication.

Confirmed by the owner ("yes, create the repo and start stage 1", then "continue with our 3d
shop"): separate `abhayapuri-3d` repo (`D:\AbeerSuite\abhayapuri-3d`) publishing versioned files, a
thin `/3d` page here using the existing cart, no database of its own, hidden trial first.

**Why:** the owner wants to settle the design before coding.

**How to apply:** confirm the proposed points before building. Base demo: "Network Service 3D
shop demo version 2" (owner's claude.ai artifact).

Confirmed 2026-12-25: product media gets its own table first, 3D shop after. The main photo
stays on the product row (`imageUrl`) so a catalogue reads one table. Readers and the old
`galleryJson` column move in later releases, once `pnpm media:check` stays clean. The owner
also said yes to creating the 3D repo and starting stage 1, then paused it for this work.
Still open: may a 3D copy cover the maker's printed MRP; the owner's scale photos.

Stage 1 built 2026-12-25, trial only on the owner's PC so far (address in `.env.local`). Repo:
`devloperakramul/abhayapuri-3d`, private, `origin` only. Next: the owner's look, a public place for the files (the R2 bucket we
have is private), a real phone, then the 3D models, then many customers together.

## 3D form filled by AI, once (owner, 2026-12-25)

- 3D stays optional and never blocks. AI fills the form from the photos we already have; staff change it only if they want. An AI-read size counts without staff confirming it.
- **Never do the work twice.** Each filled form is a file, `product-forms/<SKU>.json` in the 3D repo (owner, 2026-12-25: not in this repo, not core code; not on R2, which is public), naming photos by link (media ids differ in every database). `node scripts/send-3d-forms.mjs local|live` sends them; live only after the release that carries `20261225120000` and `20261225180000`, and only on the owner's word. Local was restored from live on 2026-12-24, 10:30 pm.
- `product_media.corners` = the four corners of a pack side in its photo, so the 3D shop can straighten it. Hang tab / open lid is the back: tab on the viewer's left = that is the **left** side, on the right = the **right** side.
- Saving media rows moves `InvProduct.updatedAt` (trigger `sync_touch_parent`, so counters get them), so prep's `changedSinceRun` turns true after a 3D fill.
- **No false product in the 3D shop** (owner, 2026-12-25): only products with a filled 3D form and a front photo stand there, in their own box, and only as many pieces as `InvProduct.stock` (at most 24; out of stock = not there). The other shelves stay empty; no filler cartons. The offers table takes its piece from that same count. Big boxes low, best savings near the eyes, one brand together, cheaper to dearer.
- **No forced 3D: not enough photos = flat 2D** (owner, 2026-12-25). A box is 3D only with photos of all four sides round it (front, back, left, right: `isBox` in the 3D repo's `pack.ts`); else a flat picture that turns over only if the back is there. It never turns towards a side without a photo. The product itself has one usable photo today, so it is always a flat cut-out.
- **Pouch, card and loose products stand as flat photos** (owner, 2026-12-25; 3D version 0.1.1): the pack front, or the product when loose, never piled up. Corners marked = straightened; no corners = cut out of its plain background, so a photo on a table needs corners. 0.1.0 does not know this (`corners: null`, `pack.box`): publish 0.1.1 first, then deploy AbeerSuite and change `SHOP_3D_URL` right after.
- **Open piece and unboxing** (owner, 2026-12-25): with two pieces or more left on the shelf and a clean cut-out, one stands open beside its boxes, counted in the stock. Customers can open a box, or ask to see the box of an open piece; "In the box" comes from our specs and is hidden when not written.
- **Skill `product-3d`** (2026-12-25) fills the 3D form of products already in the shop, from their own photos: contact sheet, side per photo, corners, straightened check by eye, kept in `product-forms/`, sent by `scripts/send-3d-forms.mjs`. All in-stock Gaming and CCTV products were done on the local copy. Corners follow how the box stands, not how the print reads. A side whose place cannot be proven is left out.
- **Names and ways in** (owner, 2026-12-25): the present shop stays the landing page; 3D is an extra door, "Walk-in Shop". The button inside 3D says "Back to old version" (owner's words); never call the present shop "old version" on its own pages. Step 1 (words, banner, menu link) is built and on by default (owner, 2026-12-25: "nothing to keep off"): it shows by itself once the 3D files folder (`SHOP_3D_URL`) is set, so set that LAST. "Show it to customers" = off is the emergency stop. networkservice.in shows the same banner from `walkInUrl` in `/api/shop/site-info`; no switch or env key of its own. Step 2 is built too: the way out returns to the page they came from, and browser Back finds the same spot in 3D (`visit.ts`; a new click on the banner starts at the door on purpose). Step 3 is built: "See it in the Walk-in Shop" on the product pages of products that stand in 3D (owner, 2026-12-25: a customer can go to 3D any time and come back to the old version). Left: 4) count visits, carts and sales. The banner photo must never show a readable price.
- Private 3D-only photos (R2) are not shown in the 3D shop yet: only shop photos are.

## Where the 3D files live (owner, 2026-12-25)

Public Cloudflare R2 bucket `abhayapuri-3d` at `https://3d.networkservice.in/<version>/`; CORS allows
the live shop and `http://localhost:3000`. Version 0.1.0 is up (by hand in the dashboard) and must
not be changed. Next versions: `npm run publish:r2` in the 3D repo; it needs a token for that bucket
only in the repo's `.env`, made by the owner; the upload itself is untested until then. The private
bucket `abeersuite-messages` stays private.

Live order: counters, `d_office` + `d_shop`, `scripts/send-3d-forms.mjs live`, then App Settings,
3D files folder = `https://3d.networkservice.in/0.1.1` (publish 0.1.1 first; 0.1.0 cannot read the flat photos).

## Live since 2026-12-25 evening

3D 0.1.1 is on R2 (uploaded by hand in the dashboard; `npm run publish:r2` still has no token) and
all 34 forms were sent to live. `/3d` opened with 33 products; pick up, open the box, add to cart, Back
to the same spot and "See it in the Walk-in Shop" were tried in Chrome on a computer, not on a phone.

**Traps:** `dist/<version>` may hold the heavy dev-server build (3.8 MB, the real one is about 0.5 MB):
run `node scripts/publish.mjs --check`, which rebuilds it, before uploading by hand. A hand upload through Chrome stores `shop3d.js` as `application/octet-stream`, which a browser
refuses to run: give the file its type before the page takes it (`text/javascript`, fonts `font/woff2`), then
read back type, CORS and bytes. 0.2.0 went up on 2026-12-25 this way (replaced once, before any page used it). Cloudflare keeps a
separate saved copy per calling site for 4 hours: after replacing a file, purge by prefix `3d.networkservice.in/<version>`
and test with `import()` from the live shop page, not with curl alone. After sending forms
the first visit still gets the old saved list (5 minutes), so load `/3d` twice before calling it broken.
The cart showing "Product #id" at Rs 0 was fixed the same evening (deploys with `d_shop`).
- **3D actions and buying are kept apart** (owner, 2026-12-25; 3D 0.2.0): Open the box, More details and the photo strip float over the product; the white panel holds only price, Login / My account and Add to cart ("in this point fun is secondary"). No "Put back": a tap outside does it. "Full details" was replaced by Login / My account; the product page is a link at the end of More details.
- **Two sessions wrote in the 3D repo at once** on 2026-12-25 and one commit took both. Look at `git status` there before `git add`.
- **The 3D version is named in code** (owner, 2026-12-25: "why not in code since code and the url change together"): `SHOP_3D_FILES` in `constants/shop3d.ts`. Upload the version first, then change it in the same commit as the website part. App Settings, 3D files folder is blank except in an emergency; the env key `SHOP_3D_URL` is read only by `next dev`, so older lines here telling to set it on Vercel no longer apply.
- **Every published product in stock stands in 3D** (owner, 2026-12-25; 3D 0.2.0). Sold-out ones do not. The room grows by itself (`makePlan` in the 3D repo): two aisles, middle shelves; 233 products = 24 units. On localhost `NEXT_PUBLIC_DB_PRIMARY` must name the live primary to see the newest 3D details; `/3d` is a 404 when no product has a 3D form.
- **Bigger shop with departments** (owner, 2026-12-25: "need not to be limited to store front wide"): service / repair, accounts, sales counter, help desk or reception, so it looks bigger and more professional. Built 2026-12-25 as 3D 0.3.0 in `abhayapuri-3d`, uploaded to R2 2026-12-26; customers get it with the next `d_shop` deploy. Owner, 2026-12-26: sale, bill and refund happen at counter 1 near the entrance; the back right room is the business office (B2B, corporate, management), never billing. Checkout is at the quick counter (owner, 2026-12-26): its screen shows the bill and is the real checkout close up (`CounterBill.tsx`); "Checkout in old version" stays; what the other counters do will be decided later, keep their buttons. That website code calls `setBill`, which 0.2.0 does not have: never point `SHOP_3D_FILES` (or App Settings) back to 0.2.0 without also undoing that code. Settled with the owner over six maps: T shape; the shop front stays exactly as it is (fixed glass left, door right, opens outside); inside a little wider (8.6 m), not many more shelves; Service / repair (back left) and Accounts (back right) are open rooms a customer walks into; quick counter as in the real shop, from the front glass inwards beside the door, staff on its left, glass display in the window; sales / help desk on the right facing the door.
- **Loads near first, like streaming** (owner, 2026-12-26: "Not loading a street where customer not going or not seeing"; "this way we can add the whole town"): 3D 0.4.0. `src/stream.ts` in the 3D repo decides what to load next by distance and direction; it knows only places, so buildings and streets must use it too: a plain shape first, the detail when near. For a whole town, parts left far behind must also be freed again (not built yet; the shop does not need it). The website part is safe with 0.3.0 too.
- **Measuring the 3D shop:** a hidden Browser pane draws one frame a second and Chrome on the shop PC has animations off (places are jumped to, not walked). Reading a picture back from the graphics card while 3D draws costs 100 to 200 ms: use `paper()` for every canvas whose pixels are read.
- **Tribute wall for Zubeen Garg** (owner, 2026-12-26: "with respect", "use English with Assamese, death never, or forever"): 3D 0.4.0, in place of the big name board left of Electrical. Never write a year of death (it says 1972 – Forever), never a price, offer or logo on that wall. Photo from Wikimedia Commons (CC BY-SA 4.0): the credit on the plate must stay. The owner also liked a colour studio photo from Instagram; that needs written permission first.
- **Buddha, brand posters, women promoters** (owner, 2026-12-26: "a lord buddha statue", "beautiful women model promoting products and brands in different places like pillar, gap"): 3D 0.4.0. The owner picked museum scan number 8 (Cleveland 1973.85, CC0); he is at the end of the middle hall, raised, nothing for sale beside him, and the sofa moved to the open corner left of the door. Posters only for brands in stock (Dell appears by itself once a Dell product is), names in our own letters, our own photos, never "authorised dealer". Promoters are invented figures; real models or a brand's campaign photos need written permission.
- **Mouse = the customer's eye** (owner, 2026-12-26, in 0.5.0): held inside the shop with a cross in the middle, no turning by itself near the window's side; right click or Esc frees the arrow. Do not bring back the turning at the edges.
- **Traffic** (3D 0.5.0) and **customers see each other** (3D 0.6.0), owner's yes 2026-12-26, localhost only so far. First step = everybody private: figures without name, photo, cart or product; no fake customers in the count. Public mode (login, photo, talking) comes later, with report / block. The live server is separate from our database (`abhayapuri-3d/live`, `npm run live`, port 3206); the Cloudflare part is written and tested on this PC (`live/cloud.ts`, free plan is enough, address `3d-live.networkservice.in`), not deployed: owner logs in with wrangler, deploy, then set `SHOP_3D_LIVE`. Commercial vehicles opposite stop for a while and drive on; customers step over the divider and may walk on the other side (owner 2026-12-26). The office PCs have Windows "less animation" on: traffic must run anyway.
- **The street outside** (owner said "Start building" to the plan, 2026-12-26): 3D 0.5.0, branch `street`, about 50 m each side from the owner's photos (kept on their PC in `D:\AbeerSuite\3d-street-photos`, never in a repo). Other shops only as houses with plain names; the computer shop opposite is not named; the owner should tell those shop owners before it goes live. Still to come from the owner: front width, footpath width, footpath to divider, better photos and a video. Not built yet: walking on the other side, night.
- **Full town, names, greetings, hoardings** (owner said "start doing", 2026-12-27; localhost only, 3D branch `street`): visitors pick a name and one of 8 figures, wave and send ready-made greetings only (no free text; names filtered, on the device only; hide a person). This changes the earlier "figures without name" step; login, photo and free talking are still later. Our own hoardings: no price, phone or other brand, never near school, temple, mosque, church, clinic, statue or the tribute wall. The town of the municipal area is a draft (`drafts/town`, opens at `/draft-town/index.html` of the 3D files): roads OpenStreetMap, houses Google Open Buildings through Overture, credit line must stay. Google Maps, Earth, Street View and internet photos are only looked at, never copied or traced (their terms, copyright), so most house fronts are invented until we have our own photos.
- **The town is part of the shop** (owner, 2026-12-27: "now shop in the town so customer can walk around the town or come to shop and do real transaction"): 3D 0.7.0 on branch `street`, localhost only, not uploaded, not pushed. The town is a separate file loaded after the shop (`src/town/`); buttons Our shop / Places / Town map outdoors, Cart from anywhere goes to our counter, Shift or the stick pushed past its ring runs. The draft page `dist/draft-town` is retired; its code is gone from `drafts/`.
- **Games wanted** (owner, 2026-12-27): find hidden things in the town and shop and claim the reward at our shop; a "gun game" where the longest survivor gets a reward every hour; more ideas for visitors and sales. Design proposed in chat (treasure hunt first, colour / water-balloon game on the Maidan instead of guns); not built, waits for the owner's choice. Rewards need a server check and a budget; no loyalty points in the Play app until the Financial-features declaration.
- **Public places one can walk into** (owner, 2026-12-27: "get real building front of public places and let visitor enter their"): nine built on branch `street`, localhost only: CDC office, Town Hall, treasury (veranda only), court, IB, Jyoti Sanskritik, college, police station (front desk only), hospital. Use the new name "Office of the Co-District Commissioner". The owner's rule for the street: CDC office and Town Hall face the north road, open ground before the CDC office, one street between them to treasury and court. Inside only one simple invented hall: no real rooms, cash area or lock-up. Temples, mosques, church: yards only until their committees agree. What was seen on photos, what is a guess and what to ask is in `abhayapuri-3d/scripts/town/looks.md`; Municipal Board, Rajbari, schools, Kala Parishad, Cosmos Club, children's park are next. The owner films slow videos into `D:\AbeerSuite\3d-street-photos`, one folder per place.
- **Told by the owner for the town, 2026-12-27** (all built, localhost only): Town Committee Office was made the Municipal Board, one office; ASTC Complex on Main Road, right of DTDC, is being pulled down; Sub-Divisional Welfare Office at 26.34335, 90.65643; Old Cinema Hall and Janti Talkies are one closed building opposite our shop; a road runs from 26.339754, 90.659533 (north road) to 26.340687, 90.659994 (Main Road). 18 far places stand on guessed lanes (`scripts/town/lanes.json`): ask the owner where the real lanes run. About 60 more places wait in `scripts/town/found-places.md` for the owner's OK.
- **Toto ride and policemen** (owner, 2026-12-27: "we need to give visitor real feel"; built on branch `street`, localhost only): free ride, alone; rows of three totos wait at 14 places (yellow T on the map); an empty running toto stops when called, a full one waves; the visitor picks a place or tells the driver Left, Straight, Right, Stop, Turn back. Agreed: no "Call a toto" button. Nine policemen: police station, Chilarai junction, Rajiv Bhavan corner, CDC office, court, SBI, hospital, Roumari T, crossing near our Kujia bridge; a tap opens Places. Exact spots of the last two were read from the owner's words, ask if they look wrong.
