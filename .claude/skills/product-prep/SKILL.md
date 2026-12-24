---
name: product-prep
description: Prepare AbeerSuite shop products as Claude in a loop of parts — Part 1 cleans our own data and checks it is enough to search, Part 2 does the ONE internet search and saves it, Part 3 writes everything from the saved pages (copy, brand, collections, shipping, photos) and moves the product to Draft. Part 5 (photos only, default Touchup) runs Part 1 + Part 5 — main photo, backgrounds, covered MRP, order; no search, no text; skips treated photos unless "redo". A major problem parks the product in Attention; the next run resumes where it stopped. Use when the owner says "prep products", "product prep", "run the prep loop", "prepare SKU … step by step", "fix the photos of SKU …", "part 5", "redo the photos", "find the EANs", "add barcodes", or runs /product-prep. Not product-copy (one-shot) or product-recheck (Part 4) — though "part 6" runs that check here when asked.
---

> **Talk in SKUs.** To the owner and staff, name every product by its **SKU** (and barcode where useful) plus its name — in messages, notes and reports. The product `id` is internal to the database: use it only in API calls, never in what you say or write for people. The owner gives SKUs; look them up with `sku=`. No SKU → say so and use the name.

# Product prep (the loop)

Staff create a product fast during purchase entry — often only the custom part of
the name is right; brand, group, name and collections may be empty or wrong. Another
staff member uploads photos, sometimes onto the wrong product. This skill makes
it shop-ready in parts, and **never writes from bad data**:

| Part | Does | Major problem → | Pass → |
|---|---|---|---|
| **0 Photo suggest** | separate skill: **photo-suggest** — a first guide before the loop: cyan "Photo needed" tips for staff; on request, a fully-shot product goes to Start | never (tips do not block) | stage kept; Start only when asked |
| **1 Prepare seed** | Read everything; remove what is wrong; add nothing. Then: is what is left enough to search? | Attention | stage kept, Last run line |
| **2 Search** | The **one** internet search for this product; the pages are saved | technical failure → Attention (no good page = go on from the label) | stage kept, Last run line |
| **3 Process** | Everything from the saved pages — no new search | anything for staff → Attention | Draft |
| **4 Verify** | separate skill: **product-recheck** | any problem → Attention | Ready |
| **5 Photos** | With Part 1, for a product that already has a description — photos only, no search, no text | anything for staff → Attention | Draft |

**Major** = it would spoil the next part. **Minor** = a note; the loop goes on.
Staff fix what Attention says and run this skill again — it starts at the next part.

Rules above all:
- **No information is better than false information.**
- **One search per product.** The search API is limited (about 1000 a month). Never search again for a product that has saved pages — Part 3 and Part 4 use them. The server refuses a second search.
- Never publish (a verified product goes to Ready only through Part 4), never change the **group** (GST — note it), never create brands / collections.
- This skill and product-copy are separate. Do not mix their endpoints.

## Where each part leaves the product (owner, 2026-11-19)

**Anything only a human can do → Attention, from any stage (Published too).** Every part sends its problems in two lists: **`staff`** (a human must act — create a brand, fix the group, take a photo, check the real unit) and **`notes`** (information only — what you did, where a fact came from). Any `staff` line, or a server-found one (a must photo missing, an unclean main photo), parks the product in Attention; notes never block.

| Part | Fine → | Needs staff → |
|---|---|---|
| **1** clean seed | stays where it is (a full run goes on to Part 2) | Attention — "fix it, then press Start" (back to Start) |
| **2** search | stays where it is — nothing found is fine too, go on to Part 3 | only a **technical failure** (search tool down, error): send `"failed": "<why>"` → Attention, the one search is not used up |
| **3** process | **Draft** | Attention — "fix it, then run Part 4" |
| **4** verify (product-recheck) | **Ready** (staff press Publish — never Published directly yet) | Attention |
| **5** photos (with Part 1) | **Draft** | Attention — "fix it, then run Part 4" |

**The owner's instruction wins.** When the owner says where a success should go ("keep it in Waiting", "leave it in Draft") send **`then`**: `same` · `waiting` · `draft` · `ready` · `attention`. Part 4 ("part 6" here) also needs **`thenWhy`** = the owner's own words, else `then` is ignored; never send `then` on your own (owner, 2026-12-23). Problems for staff still go to Attention.

Staff's loop: an Unpublished product gets its seed photos and details, staff press **Start** → **Start** (waiting list); the next run picks Waiting products up from Part 1.

## Setup — run mode (where to read, where to write)

The **Claude — Product copy** key (Settings → Incoming API): `balkelaharami@420`.
Never print it in chat or write it into another file.

Every **GET** (reading a product, a list, a photo) goes to `$PRODUCT_COPY_READ_URL`; every **POST** (saving a part) goes to `$PRODUCT_COPY_WRITE_URL`. Pick the mode first:

| Mode | When | `$PRODUCT_COPY_READ_URL` | `$PRODUCT_COPY_WRITE_URL` | Key from |
|---|---|---|---|---|
| **1 · Cloud** | Running in the cloud (Cowork / claude.ai) — **always this mode there**, it cannot reach this computer | `https://office.networkservice.in` | `https://office.networkservice.in` | the key above |
| **2 · Local** | Owner says "local" — testing on the dev server | `http://localhost:3000` | `http://localhost:3000` | `.env.local`, else `.env` |
| **3 · Smart local** | Owner says "smart local" — reads from the counter app's own copy, writes to the dev server | `http://localhost:786` | `http://localhost:3000` | `.env.local`, else `.env` |
| **4 · Office** | Owner says "office" on this computer — reads from the counter app's own copy (no Supabase egress), writes to the office site | `http://localhost:786` | `https://office.networkservice.in` | `.env.local`, else `.env` |
| **5 · Counter** | Owner says "counter" on this computer — reads from the counter app's own copy, saves through the counter app (its window title must say **W:Live**) | `http://localhost:786` | `http://localhost:786` | `.env.local`, else `.env` |

- **Key from `.env.local`, else `.env`**: the line `PRODUCT_COPY_API_KEY=` — `.env.local` first, then `.env`; neither has it → use the key above. Read it into the variable only, never echo it.
- Before the first product, check both URLs answer (`GET $PRODUCT_COPY_READ_URL/api/agent/products?limit=1` and the same on `$PRODUCT_COPY_WRITE_URL`). One not answering → stop and say which (dev server or counter app not running).
- **Mode 3 runs on live data.** The counter app on `:786` holds a copy of **live**, so for mode 3 the dev server on `:3000` points at the **live** database too (owner, 2026-11-17: saves Vercel CPU — the writes run on this computer). Writes then change live products. If the reads and writes clearly disagree (a product, its photos, its Last run line), the dev server is on another database — stop and say so.
- Modes 3, 4 and 5 read from the counter app's replica, which can lag the office by a little: if a read looks older than what you just wrote, read that one product again from `$PRODUCT_COPY_WRITE_URL` (mode 5: wait a moment, then read again).
- `401` → wrong key or the card is off for that server — stop and tell the owner.
- Why: reading from `localhost:786` keeps reads off Supabase egress and Vercel CPU; only the writes go to the server that owns them.

## Start: defaults (and options)

When the owner runs `/product-prep` without specifying mode, part, or SKUs, **do not stop and ask** — use the defaults straight away (owner, 2026-12-02):
- **Default mode:** **Counter** (running in the cloud / claude.ai → always **Cloud**).
- **Default part:** **Full run** (Parts 1 + 2 + 3, or Parts 1 + 3 when already searched; never switches to Parts 1 + 5 on its own).
- **Default list:** **Start (`waiting`)** tab (or **`touchup`** when **Part 5** is asked).

If the owner specifies a different mode, part, stage, or SKUs, follow their instruction:

1. **Mode** — cloud · local · smart local · office · counter (Setup above). Running in the cloud → always **cloud**.
2. **Part**
   - **Follow next step** (owner says "follow next step" / "follow AI notes") — each product runs exactly `prep.nextStep`: `{ text, skill?, part? }`, the same "Next:" line staff see at the end of AI notes. `skill` + `part` → run that skill's part only. No `skill` → it is a staff step (Start, Save as draft / ready, Publish, add photos) — skip it and name it in the report with its `text`.
   - **Follow Part 4** — each product runs the part its last Part 4 suggested (`prep.next`: 5 → Parts 1 + 5, 3 → Part 3, 1 → full run from Part 1). No suggestion on a product → skip it and name it in the report.
   - **Full run** (the usual) — always runs **Parts 1 + 2 + 3** (or **Parts 1 + 3** when a saved search already exists); never switches to **Parts 1 + 5** on its own, even if a description is already present.
   - **Part 1 only** — clean the data and check it is enough to search; no search.
   - **Part 2 only** — the one search, saved (Part 1 must be done).
   - **Part 3 (Process)** — writes/fixes text, specs, warranty, brand, collections, shipping, and photos using all available info (saved search, existing product data, and new/existing label photos — e.g. a Touchup product whose new box-back photo shows a different warranty). If a saved search exists (`searchAllowed: false`) or label/photos are enough, run **Part 3** directly; only if internet info is needed and no saved search exists (`searchAllowed: true`), run **Part 2** first then **Part 3**.
   - **Part 4** — verify; that is the **product-recheck** skill, say so and switch to it.
   - **Part 5 · Photos** — runs **Parts 1 + 5** (photos only, no search, no text), defaulting to `stage=touchup`. Add **"redo"** to treat photos an earlier Part 5 already did (made before the edit tool existed).
   - **+ Part 6 · Verify in the same run** — only when the owner says **"part 6"**. Part 6 is the Part 4 check (product-recheck) run inside this skill, straight after the prep parts — see "Part 6" below. Never on your own: the owner runs Part 4 as its own product-recheck run for better trust; without "part 6", stop after the prep parts.

Keep both answers for the whole run. Each product carries its run records (`prep.runs`, below) — read them first; they say what ran last and whether running again would do anything. A part that cannot run yet for a product (its earlier part not done) → skip that product and name it in the report, never run the earlier part on your own (except **Part 3**, which may run **Part 2** first only if internet info is needed and `searchAllowed: true`).

## 0. Pick products and find where each one stands

**Staff choose the work**: they shortlist products with **Start** (Waiting in DB) for full prep, or **Touchup** (`stage=touchup`) for **Part 5 · Photos** (Part 5 alone, Part 5 + Part 6, or Parts 1 + 5). So with no products or stage named:
- For **Part 5** (including `part 5` with `part 6` or `part 1`), take `stage=touchup`:

```bash
curl -sS -H "x-api-key: $PRODUCT_COPY_API_KEY" "$PRODUCT_COPY_READ_URL/api/agent/products?stage=touchup&need=all&limit=20"
```

- Otherwise, take `stage=waiting`:

```bash
curl -sS -H "x-api-key: $PRODUCT_COPY_API_KEY" "$PRODUCT_COPY_READ_URL/api/agent/products?stage=waiting&need=all&limit=20"
```

If that list is empty → say so and ask the owner (do not fall back to Unpublished on your own). Products named by the owner (`sku=`, `q=`) are taken whatever their stage. Same filters as product-copy's list (`sku=`, `q=`, `stage=`, `limit=`…). Tell the owner the list first, then one at a time. A Waiting / Touchup product leaves its stage by itself: Part 1 stopping → Attention, Part 3 / Part 5 → Draft.

Read each product:

```bash
curl -sS -H "x-api-key: $PRODUCT_COPY_API_KEY" "$PRODUCT_COPY_READ_URL/api/agent/prep/<id>"
```

Answer = product-copy's read (`name, brand, modelNo, barcodes, typedSpecs, photos, writing, masters …`) **plus**
`title` (online name), `group`, `shipping`, `attention` (a summary of the open problems and the last run — work from `prep.problems`), and
`prep: { runs, changedSinceRun, problems, staffNote, partDone, path, photosDoneAt, photoStatus, next, nextStep, identityChanged, searchAllowed, searchedAt, pages, dropped, labelFacts, seen, labelWebsite }`.

**Run records first — never run the same thing twice for nothing** (owner, 2026-11-20). `prep.runs` = the last 10 runs (`{ skill, part, at, from, to, found?, fixed? }`, oldest first); the server writes one after every call — you never send it. `prep.changedSinceRun: false` and the last run is the same path you are about to run (`"1+5"`, `"1+2+3"`, `"1+3"`) → **skip the product** ("already ran on <date>, nothing changed since"), unless the owner said **"redo"** or named this SKU. `changedSinceRun: true` (staff saved it after the run) → go on.

**One shared open-problem list** (owner, 2026-11-20). `prep.problems` = every open problem on the product, whoever raised it: `{ text, level: stop | fix | tip, part, source?, by?, asideAt? }`.
- **`tip`** (cyan, owner 2026-11-27) = "better to do" — e.g. photo-suggest's "Photo needed: …". A tip is **advice, not an order**: never blocks, never moves the stage, a part's re-run never closes it. Each run, judge every tip with what you now know (photos, saved search, maker's pages):
  - **Done** (the photo / thing is there now) → send its text in `/fixed`.
  - **Not needed** for this product (your own must / optional list or the maker's pages say that view adds nothing — e.g. "Bottom" for a sealed cable) → send it in `/fixed` and say why in your part's `notes`.
  - **Wrong or now serious** (it names another model, or the view is a real must still missing) → `/fixed` the tip and raise your own line in `staff` / the photo list instead.
  - **Still worth doing** → leave it. Never copy a tip into `staff` / `pending` just because it is there.
  - Use tips as **input** to your must / optional list, never as the list itself.
- Raised by a part (`part` 1–5) or by **staff** (`source: "staff"`, `by` = who) — staff write theirs as `{…}` in the product's manual note (`prep.staffNote`, Markdown; text outside `{ }` is for people, ignore it). Treat a staff problem **exactly like any other**: do it first, within what this skill may do. An open staff problem always makes `changedSinceRun: true` — never skip that product.
- **`asideAt`** = staff ticked **"temporary pass"**: it does not block and you never write it again in `staff` / `pending`, but it **stays until fixed** — if you see it is fixed now, report it fixed.
- **You fixed one** (any source, set aside or not) → report it, one call for all, before the part call:

```bash
curl -sS -X POST -H "x-api-key: $PRODUCT_COPY_API_KEY" -H "content-type: application/json"   "$PRODUCT_COPY_WRITE_URL/api/agent/prep/<id>/fixed" -d '{ "fixed": ["Must photo missing: Box back", "Add one more photo of the side ports"] }'
```
  Send each `text` exactly as in `prep.problems`. The server removes them from the list and the Attention reason, and a staff one turns into `✓ …` in the note. Could not do a staff one (needs a person) → leave it open and say why in your part's `notes`.
- **`photoList.keep`** = staff pressed **Keep**: those photos are correct. Never send them in `remove` / `suggestRemove` and never call them wrong (the server ignores it).
- A new problem you find goes in the part's `staff` / `pending` as before — the server adds it to the same list. Every run, refused ones included, leaves its one-line history record (`prep.runs`, last 10, `{ skill, part, at, from, to, found?, fixed? }`) by itself; you never send one.

**"Check the open problems that say xyz"** (the owner's words, any product): `GET $PRODUCT_COPY_READ_URL/api/agent/prep/problems?q=<words>` → `{ count, products: [{ sku, id, name, stage, problems: [{ text, level, source, aside }] }] }` — all words must match, any order; no `q` = every product with an open problem. Report by SKU; work on them only if the owner says so.

**Regular runs never switch to Part 1 + 5** (owner, 2026-12-02): even if the product already has a description (`prep.path === "part1+part5"`), a regular **Full run** always runs **Parts 1 + 2 + 3** (or Parts 1 + 3 when a saved search already exists). **Parts 1 + 5** only runs when you explicitly ask for **Part 5** (default `stage=touchup`) or **Follow Part 4** when Part 4 suggested `5`.

Start at **part `partDone + 1`**:
- `partDone: 0`, or `identityChanged: true` (staff changed brand / model / barcode — the saved search no longer counts) → **Part 1**.
- `1` → Part 2 (`searchAllowed` true) — or Part 3 if `searchAllowed` is false and a page was kept.
- `2` → Part 3.
- `3` or `4` → done here; tell the owner to run **product-recheck** — **unless the product is in Waiting**.
- **In Waiting (`shopStatus: "WAITING"`) → always start again at Part 1**, whatever `partDone` says: staff sent it back (after fixing Attention, or to redo it). Use the saved search when there is one — send `run` with `part1` + `part3` and **no `part2`** (no new search); only a product with no saved search (`searchAllowed: true`) gets `part2`.
- In Attention: first read `attention` — check staff fixed each STOPPED line (look at the data / photos again). Not fixed → say so, leave it, next product.

Photos blocked? `GET /api/agent/products/<id>/photos/<n>` (n = place in `photos`, from 1).

## Two paths, one call each

Read the product once, then read **only the file for the path you are running** (it keeps the cost down):

| Run | When | Read | Send |
|---|---|---|---|
| **Full run** (`part1+part2+part3`) | default for `/product-prep` (even if a description already exists) | `search-and-write.md` (+ the photo rules in `photos.md` for Part 3's photo step) | `run` with `part1` + `part2` + `part3` (or `part1` + `part3` if already searched) |
| **Part 5 · Photos** (`part1+part5`) | explicit **Part 5** (`stage=touchup`) or **Follow Part 4** (`next: 5`) | `photos.md` | `run` with `part1` + `part5` — no search, no text |

Part 1 (below) is the same on both paths and always comes first. The server runs the parts in order and stops at Part 1 when it finds a major problem — the rest of the call is thrown away, so **decide Part 1 first** and do no search and no photo edit for a product it will stop.

### Parts 1 + 2 + 3

Do the thinking of Parts 1, 2 and 3 in order, then send it **all in one call** — one read at the start, one write at the end, like product-copy:

```bash
curl -sS -X POST -H "x-api-key: $PRODUCT_COPY_API_KEY" -H "content-type: application/json"   "$PRODUCT_COPY_WRITE_URL/api/agent/prep/<id>/run" -d '{ "part1": {…}, "part2": {…}, "part3": {…} }'
```

Each key holds exactly what that part's own call would take (shown in each Part below). The server runs them in order:
- Part 1 finds a **major** problem or `enough: false` → it stops there: `{ result: "attention", stoppedAt: 1 }` — the clean-up and notes are kept, nothing else is written. So **decide Part 1 before you search**: if you already know it will stop, send only Part 1 (`/part1`) and do not spend the search.
- Otherwise it saves the search and writes Part 3 → `{ result: "part3", … }`, product in Draft.
- Part 3 refused (`422`) → the search is still saved; fix and send `/part3` alone.

For Part 3 in one run you work from the pages **you** read (product-copy step 3, `read-page` when blocked) — the server reads the same pages once and checks every fact; `specSources` are those page urls.

### Parts 1 + 5

See `photos.md` — the same `run` call with `part1` + `part5`.

Use the single-part endpoints (`/part1`, `/part2`, `/part3`) only to **restart part-way**: after Attention is fixed, or when the product already has a saved search (then leave `part2` out of `run`, or call `/part3`, working from `prep.pages`).

---

## The photo list (every part sends `photos` / `photoCheck`)

The server checks the photos itself (owner, 2026-11-18 — a one-photo product with our logo on the main photo got through once). Each part sends what **you see now**:

```json
{
  "box": "carton",
  "shape": "palm-size gaming mouse",
  "tags": [ { "url": "…/1.jpg", "kind": "front" }, { "url": "…/2.jpg", "kind": "box_back" } ],
  "must": ["front", "left", "top", "box_front", "box_back"],
  "nice": ["in_use", "size", "working"],
  "mainClean": false,
  "mainWhy": "held in hand, our shop logo across the top"
}
```

- **`box`** — how it is packed: `loose` (no box), `card` (blister / card pack), `pouch`, `carton`. Read it from the photos. The **fixed floor** the server adds on its own: a clean product photo without the box (`front`), and for any boxed product the **box front and box back** (the back carries the model and specs).
- **`shape`** — the product's shape / size in a few words.
- **`must` / `nice`** — **your own list for this product**, not a fixed table: think how the maker and good sellers (Amazon.in, Flipkart, the maker's site) show this kind of item. A mouse: top, side, underside with the sensor. A router: front, back ports, the stand. A cable: both ends close-up, coiled length. A monitor: front, back with ports, the stand, side profile. A small part (screw, fuse): front and a size photo is often enough. Only what a buyer really needs is `must`; the rest is `nice`.
- **`tags`** — every gallery photo with the kind it shows (`photoKinds` keys; in Part 3 / 5 a page photo you add counts by its page url).
- **`mainClean`** — photo 1 is the product itself, sharp, **without the box**, with no logo, watermark or text on it (ours too). In a hand, on a shelf, in the box → `false`, with `mainWhy`.
  - **Sealed blister / card pack (`card`, owner 2026-12-02):** staff cannot break the seal to take the product out. Never ask staff to open it or shoot out of the pack, and never block (`mainClean: false` / `staff` / `stop`). If no clean out-of-box photo exists (from staff or maker's site), use the clean / cut-out blister pack front as photo 1 (`kind: "front"`, `mainClean: true`) and send a non-blocking cyan tip (`POST /api/agent/products/<id>/notes` with `"tip": true`: `"Sealed blister pack - cannot open without breaking the seal; pack front used as main"`).

**Our own stamp never blocks (owner, 2026-12-02).** Our stamp = the **"NETWORK service" logo**, **our shop address** (Kalaparisad Market, Abhayapuri) and **our barcode / price label** stuck on a box or pack. On every photo **except photo 1**: never a note, never a `staff` line, never a reason to remove or suggest removing, never called a "watermark" or poor quality. On **photo 1**: if a clean sticker-free photo exists (from staff or the maker's site), lead with that; if every unit in stock carries our sticker and no clean photo is available, **do not block** (`mainClean: true`, no `staff` / `stop` line) — instead send a non-blocking cyan tip (`POST /api/agent/products/<id>/notes` with `"tip": true`: `"Shop sticker on main photo - replace with a clean photo when available"`). Someone else's logo or watermark is always a problem.


The server keeps the list on the product (staff see it under Product image), **never drops a must an earlier part set**, and works out what is missing:
- A **must** photo missing and **not ticked "Not applicable"** by staff, or a main photo that is not clean → **Part 1 stops** (Attention: "Must photo missing: … — add it, or tick Not applicable"). That gets us better seed before the search.
- A missing **optional** photo never stops anything.
- Staff tick **"Not applicable"** when a photo just cannot be taken (box gone, item fitted) → it stops blocking; `photoList.findOnline` lists it, and **Part 2 looks for it online** (the maker's or a seller's photo of that view), Part 3 adds it when sure.
- Part 3 / Part 5: still missing → a note. Part 4: still missing, not ticked, or main not clean → **pending, never verified**.

**Later parts correct Part 1** (owner, 2026-11-18). Part 1 sees only our photos and data, so it only adds musts. Parts 3, 4 and 5 know the product (the search, the maker's pages) — keep, add, or **drop** its must photos, each drop with a reason:

```json
"drop": [ { "kind": "bottom", "why": "maker and Amazon show no underside for GM46 — plain base, nothing to show" } ]
```

- A dropped photo becomes **optional**: staff need not upload it. The reason goes to staff as a note.
- **Dropping is never a reason to remove the photo.** Other sellers not showing a view does not mean we cannot. If staff already added it, look at it: keep it unless it is ugly, low quality or adds nothing (then `remove` / `suggestRemove` with the usual reason).
- The fixed floor (clean product photo; box front + back when boxed) can never be dropped. Part 1's drops are ignored.
- Staff's "Not applicable" tick is cleared by the server once that photo is dropped or is in the gallery — it only means something on a must photo still missing.

## 3D readiness (send it as `threeD` inside the photo list)

For the 3D shop only (owner, 2026-12-25). It **never blocks**: no `major`, `staff`, `pending`, `fix` or note line for a missing 3D side, size or video. The server works out what is missing and staff see it on the product's own 3D card and the phone's **3D media** list.

The product read gives `threeD`: `status`, `missing`, `rows` (each side: have / same / plain / na / missing), sizes in **mm**, `sizeConfirmedBy`, and `media` (every photo and video with `id`, `view`, `inShop`, `src`). `inShop: false` = private, for 3D only; open its `src` (good for 1 hour), and **never** add it to the shop gallery or a post.

```json
"threeD": {
  "form": "solid",
  "sides": { "box_left": "same", "box_bottom": "plain", "top": "plain" },
  "packMm": { "length": 182, "width": 96, "height": 51 },
  "productMm": { "length": 109, "width": 61, "height": 38 },
  "retag": { "<media id>": "scale" }
}
```

- **`form`**: `cable` for a cable or wire (needs both plugs, the coil and the length), else `solid`.
- **`sides`**: only for a side with no photo. `same` = you can tell it matches the opposite side, `plain` = nothing printed or built there, `na` = it does not exist. Not sure → leave it out; staff will shoot it. The front, the plugs and the scale photos can never be excused.
- **`packMm` / `productMm`**: only when you **read** them: a photo beside a ruler, or a size printed on the pack. Never from the hand, a guess, or the courier parcel size. A cable needs only `length`. Staff confirm every size, and a confirmed one is never overwritten.
- **`retag`**: a photo beside a ruler or centimetre scale → `scale` (the product) or `box_scale` (the pack). A 3D-only photo under the wrong side → the right view, or `null` when it shows none.
- A `size` photo in the hand is good for buyers but does not count here.
- You cannot watch a video. Never say a turning video is good or bad.

## Writing notes (every part)

The server tags each line with its part ("Part 3 · …") and **a part that runs again replaces its own earlier lines** — so write the full set each run, never "as before".
- **One point per line, about 20 words.** Say **what, where, what to do**: "Photo 3 shows the 2-port model — remove it", not "Some photos may be wrong".
- **`staff`** = a human must act. **`notes`** = information staff gain from (where a fact came from, what you changed). Nothing else.
- **The server raises by itself** as open problems: data warnings (`dataFlags`) and a Model No or EAN / UPC that differs from the box or page, a barcode already on another SKU — do not repeat them in `staff`.
- **Shipping never blocks** (owner, 2026-11-23): fill weight / parcel size when the box or a kept page gives it (Part 3 / Part 5 `shipping`); empty or doubtful → no `staff` / `pending` line. The shop readiness gate already holds a product without shipping. An old shipping line left on a product → clear it with `/fixed`.
- **No "OK" / "no problem" / "looks good" lines**, no repeating what the server writes itself (photo list lines, Model No filled, EAN / UPC filled, weight source, Last run).
- Our own stamp on a non-main photo is never a note (see "The photo list").

## Part 1 — Prepare the seed (remove only, add nothing)

1. **Read everything**: name (the custom part is usually the most reliable), brand, group, collections, SKU, barcodes, model no., specs, title, description, shipping, warranty — and **open every photo**. Never use your own memory of the product.
2. **Find what is wrong**:
   - **Self-contradiction**: fields disagree with each other or with what is *printed* on the item / box (brand, model, capacity, wattage, size, count). Unbranded / Premium Unbranded with a small printed name is **not** a conflict. A maker's own SKU / part code (Foxin FOXCOM0033), its model number (FGK-9991) and a model name (Thunder) can all name **one** product — makers differ — so two codes are **not** a conflict unless the label, box or an accepted page ties them to different products (owner, 2026-11-27).
   - **Wrong photos**: another product — **a similar model is another product** (DG-GS1008D is not DG-GS1008DGE, unless the unit or the maker says they are the same) —, old box version, someone else's watermark (our own stamp is not one).
   - **Poor photos**: blurry, dark, bad angle, duplicates — and **too small: measure every photo with `photo-edit.mjs size`** (short side < 500 px = too small, never on the shop; < 800 = weak, a note). Rules: `photos.md` "Photo size".
   - **Wrong text**: a wrong spec row, our support period written as the maker's warranty, a wrong weight / size, a description of another product. Warranty: wrong only when title / description / specs disagree with each other or with a warranty printed on the box — **no warranty on the box is never a problem** (owner, 2026-11-27).
3. **Decide what is sure**:
   - Sure wrong → `remove` (photos) / `clear` (fields). The server does it now. Give every removed photo its **`kind`** (the view it shows). The server holds back the last photo, the only photo of a view and one with no `kind` — staff get a Remove button (another product's photo, `irrelevant`, is removed even when it is the only one of its view — still send its `kind`: the server unticks that view unless another photo shows it). Box colour alone is never a reason.
   - Not so confident → `suggestRemove` (staff get Remove / Keep buttons; never blocks).
   - **A wrong-model photo is never only a text line**: it always goes in `remove` (sure) or `suggestRemove` (not sure). Do not write "Removed photo N" as a `staff` / `fix` line.
   - Cannot decide → leave it to staff: a `fix` line ("Photo 3: check if this is our model"); Part 3 / 5: a `staff` line.
   - **Never clear the group** — `fix` line "Group looks wrong — should be X (GST!)".
4. **Major or minor?**
   - **Major** (`major`): photos show two different products and you cannot tell which is ours; the custom part and the photos point to different products.
   - **`fix`**: a real mistake in our data staff must correct (wrong group, misspelt name). It does not stop the loop; it becomes a yellow open problem, so the product ends in Attention. Only real mistakes — not small remarks.
   - Everything else is a `notes` line (staff do not see notes).
5. **Enough to search?** After the clean-up, is there a brand + model, a part code, a barcode, or clear box wording to search with? No → `enough: false` and `need` = what staff must add ("a box / label photo", "the model no. printed on the back").
6. **Photo list** → `photos` (see "The photo list" above): packing, shape, your must / optional list for this product, a tag for each photo left after the clean-up, and whether photo 1 is clean. A must photo missing (not ticked "Not applicable") or an unclean main photo stops Part 1 before a search — that is on purpose. With Part 5 in the same call it does not stop: Part 5 fixes the photos and the server checks after.

```bash
curl -sS -X POST -H "x-api-key: $PRODUCT_COPY_API_KEY" -H "content-type: application/json" \
  "$PRODUCT_COPY_WRITE_URL/api/agent/prep/<id>/part1" -d @part1.json
```

```json
{
  "remove": [ { "url": "…/7.jpg", "why": "duplicate", "kind": "front", "note": "same as photo 1" } ],
  "suggestRemove": [ { "url": "…/3.jpg", "why": "quality", "note": "blurry, label unreadable" } ],
  "clear": { "brand": false, "title": true, "description": false, "collections": false, "specs": ["Capacity"], "shipping": false },
  "major": [],
  "fix": ["Group looks wrong — should be SSD (GST!)"],
  "notes": ["Model No is empty — sticker prints HS-SSD-E1000."],
  "enough": true,
  "need": "",
  "photos": { "box": "carton", "shape": "4-port USB hub", "tags": [ { "url": "…/1.jpg", "kind": "front" }, { "url": "…/2.jpg", "kind": "box_front" }, { "url": "…/4.jpg", "kind": "box_back" } ], "must": ["front", "ports", "box_front", "box_back"], "nice": ["in_use", "size"], "mainClean": true }
}
```

`why` is one of `photoRemoveReasons`. Answer: `{ result: "part1" | "attention", removed, notes, findOnline }`. Fine → the product stays where it is (send `then` only when the owner says).
- `attention` → stop this product (staff fix, then run again).
- `part1` → go on to Part 2 (or Part 5, on that path) now.

## Barcode only (owner says "find the EANs", "add barcodes")

For products whose text and photos are done: only the EAN / UPC, nothing else on the product changes — no stage, no note, no part runs.

1. Products: the SKUs given, or those whose `barcodes` is empty. Look at the box photos, then the saved search's accepted pages, then the maker's page (one search). Same rules as Part 3's "EAN / UPC" in `search-and-write.md`.
2. **Check first, save nothing:**

```bash
curl -sS -X POST -H "x-api-key: $PRODUCT_COPY_API_KEY" -H "content-type: application/json" \
  "$PRODUCT_COPY_WRITE_URL/api/agent/products/<id>/barcode" -d '{ "value": "8904336812035", "source": "label", "check": true }'
```

   Answer: `{ result: "would-save" | "saved" | "already" | "not-saved", reason? }`. `source` may be a page url; add `"labelWebsite"` when the box prints the maker's site.
3. Show the owner the list — SKU, name, number, where it was seen, and each `not-saved` with its reason. **Save (the same call without `check`) only after the owner's yes.**

## Part 6 — Verify in the same run (only when the owner says "part 6")

Part 6 = the Part 4 check, run by this skill right after prep. It saves a run when nothing is left for staff — a photo order, a photo from the saved search — instead of a separate product-recheck loop.

- Run Part 6 **only when the prep call ended with no `staff` line** (result Draft). Stopped in Attention → no Part 6: staff must act first.
- **Read the product again** (`GET /api/agent/prep/<id>`) and follow **product-recheck** in full — open every photo again, check every row of its table, send `/part4` with `photoCheck`. Judge what is there now, never what your prep part said it did: you are checking your own work, so look harder, not softer.
- No second loop: Part 6 finds a problem → send it as usual (Attention, with `next`). Do not run Part 5 or Part 3 again in this run.
- The run-records skip never trips here: the last run is product-prep, not product-recheck.

## Report (always, at the end)

| Product | Reached | Result | Notes |
|---|---|---|---|
| SKU · name | Part 1 / 2 / 3 / 5 (+ 6) | attention: reason · no good page · draft · ready (Part 6 verified) | the 1–3 most important; for Part 5 what each new photo got |

Then:
> **Attention** tab: the stopped ones — fix what the reason says, then run **product prep** again (it starts at the next part).
> **Draft** tab: the processed ones — carry out the notes (Remove / Use / add photos), then run **product-recheck**.
> **Ready** tab (Part 6 runs only): verified by Part 6 — press **Publish**.
> **No good page**: written from the label only — check them first.
