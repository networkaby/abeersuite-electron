---
name: product-recheck
description: Part 4 of AbeerSuite product prep — verify a shop product WITHOUT any internet search, from the saved search and the product itself, after staff acted on the notes. Checks text, specs, brand, collections, shipping, photo order and quality, the main photo, and that every earlier note was carried out; verified → moved to Ready (staff press Publish), else to Attention with only what is pending. Works even when staff prepared the product by hand. Use when the owner says "recheck products", "verify the drafts", "did staff fix them", "part 4", or runs /product-recheck.
---

> **Talk in SKUs.** To the owner and staff, name every product by its **SKU** (and barcode where useful) plus its name — in messages, notes and reports. The product `id` is internal to the database: use it only in API calls, never in what you say or write for people. The owner gives SKUs; look them up with `sku=`. No SKU → say so and use the name.

# Product recheck (Part 4 — verify)

The last part of the product-prep loop. **No internet, no search** — the search
API is limited and the product already has what it needs. Change nothing on the
product; only decide **verified** or **pending**.

Works for any product: one that went through product-prep, or one staff made by hand
(then there is no saved search — check against the label photos only, and say so).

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

When the owner runs `/product-recheck` without mentioning a mode, **do not stop and ask** — default to **Counter** mode straight away (running in the cloud / claude.ai → always **Cloud**). If the owner names a different mode (cloud · local · smart local · office · counter), use that. This skill is Part 4 only — it never changes the product's data; it only moves it: verified → **Ready** (never Published directly yet), any problem → **Attention**. **Never send `then` on your own** — a verified product goes to Ready. Only when the owner says in this chat where it should go, send `then` (`same` · `draft` · `ready` · `waiting`) with **`thenWhy`** = the owner's own words; without `thenWhy` the server ignores it (owner, 2026-12-23). For Parts 1–3, or **Part 5 (photos — runs with Part 1, no search, no text)** when only the photos need work, say so and switch to **product-prep**. When the owner says **"part 6"**, product-prep runs this same check right after its prep parts; that is only on the owner's word — this separate run is the usual way.

## 1. Pick

Usually the Draft tab: `GET /api/agent/products?stage=draft&limit=20` (or `stage=ready`, `sku=` / `q=`; any `stage` lists every product in it, copy written or not). Tell the owner the list, then one at a time.

**"Follow next step"** (owner, 2026-11-22): check only products whose `prep.nextStep.skill` is `product-recheck` (part 4). Any other `nextStep` → skip it and name it in the report with its `text` — a staff step or a product-prep part.

## 2. Read

```bash
curl -sS -H "x-api-key: $PRODUCT_COPY_API_KEY" "$PRODUCT_COPY_READ_URL/api/agent/prep/<id>"
```

Use: the product fields, every photo (open each — `GET /api/agent/products/<id>/photos/<n>` if blocked), `prep.problems` (the one open list), `photoList.keep` (staff's Keep — correct photos, never doubt them), and `prep.pages` / `prep.labelFacts` (the saved search — the only outside source allowed).
`prep.identityChanged: true` → staff changed brand / model / barcode after the search: **pending** "Identity changed after the search — run product prep from Part 1".
`prep.runs` (last 10 runs, `{ skill, part, at, from, to, found?, fixed? }`) and `prep.changedSinceRun` (owner, 2026-11-20): the last run was a product-recheck and `changedSinceRun: false` → **skip** ("verified / checked on <date>, nothing changed since") unless the owner said **"redo"** or named the SKU. **Still in Draft after a recheck → never skip, check it again** (owner, 2026-12-23): a finished recheck ends in Ready or Attention, so Draft means it never got there — unless that run's `then.why` holds the owner's words.

**One shared open-problem list** (owner, 2026-11-20). `prep.problems` = every open problem on the product, whoever raised it: `{ text, level: stop | fix, part, source?, by?, asideAt? }`.
- Raised by a part (`part` 1–5) or by **staff** (`source: "staff"`, `by` = who) — staff write theirs as `{…}` in the product's manual note (`prep.staffNote`, Markdown; text outside `{ }` is for people, ignore it). Treat a staff problem **exactly like any other**: do it first, within what this skill may do. An open staff problem always makes `changedSinceRun: true` — never skip that product.
- **`asideAt`** = staff ticked **"temporary pass"**: it does not block and you never write it again in `staff` / `pending`, but it **stays until fixed** — if you see it is fixed now, report it fixed.
- **You fixed one** (any source, set aside or not) → report it, one call for all, before the part call:

```bash
curl -sS -X POST -H "x-api-key: $PRODUCT_COPY_API_KEY" -H "content-type: application/json"   "$PRODUCT_COPY_WRITE_URL/api/agent/prep/<id>/fixed" -d '{ "fixed": ["Must photo missing: Box back", "Add one more photo of the side ports"] }'
```
  Send each `text` exactly as in `prep.problems`. The server removes them from the list and the Attention reason, and a staff one turns into `✓ …` in the note. Could not do a staff one (needs a person) → leave it open and say why in your part's `notes`.
- A new problem you find goes in the part's `staff` / `pending` as before — the server adds it to the same list. Every run, refused ones included, leaves its one-line history record (`prep.runs`, last 10, `{ skill, part, at, from, to, found?, fixed? }`) by itself; you never send one.

**"Check the open problems that say xyz"** (the owner's words, any product): `GET $PRODUCT_COPY_READ_URL/api/agent/prep/problems?q=<words>` → `{ count, products: [{ sku, id, name, stage, problems: [{ text, level, source, aside }] }] }` — all words must match, any order; no `q` = every product with an open problem. Report by SKU; work on them only if the owner says so.

## The photo list (send it as `photoCheck`)

The server checks the photos itself (owner, 2026-11-18 — a one-photo product with our logo on the main photo got through once). Each part (Part 4 too) sends what **you see now**:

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

**Our own stamp never blocks (owner, 2026-12-02).** Our stamp = the **"NETWORK service" logo**, **our shop address** (Kalaparisad Market, Abhayapuri) and **our barcode / price label** stuck on a box or pack. On every photo **except photo 1**: never a note, never a `staff` line, never a reason to remove or suggest removing, never called a "watermark" or poor quality. On **photo 1**: if a clean sticker-free photo exists, lead with that; if every unit in stock carries our sticker and no clean photo is available, **do not block** (`mainClean: true`, no `pending` / `notes` line) — keep the non-blocking cyan `tip` notice (`"Shop sticker on main photo - replace with a clean photo when available"`). Someone else's logo or watermark is always a problem.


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
- **A photo of a similar but different model is another product's**: Part 4 cannot change photos, so send the pending line naming the photo, and `next: "part5"` — Part 5 removes it or offers staff Remove / Keep.
- **Dropping is never a reason to remove the photo.** Other sellers not showing a view does not mean we cannot. If staff already added it, look at it: keep it unless it is ugly, low quality or adds nothing (then `remove` / `suggestRemove` with the usual reason).
- The fixed floor (clean product photo; box front + back when boxed) can never be dropped. Part 1's drops are ignored.
- Staff's "Not applicable" tick is cleared by the server once that photo is dropped or is in the gallery — it only means something on a must photo still missing.

> You know the product better than Part 1 did — keep, add, or drop its must photos, each drop with a reason.

## 3D readiness (send it as `threeD` inside the photo list)

For the 3D shop only (owner, 2026-12-25). It **never blocks**: no `major`, `staff`, `pending`, `fix` or note line for a missing 3D side, size or video. The server works out what is missing and staff see it on the product's own 3D card and the phone's **3D media** list.

The product read gives `threeD`: `status`, `missing`, `rows` (each side: have / same / plain / na / missing), sizes in **mm**, `sizeConfirmedBy`, and `media` (every photo and video with `id`, `view`, `inShop`, `src`). `inShop: false` = private, for 3D only; open its `src` (good for 1 hour), and **never** add it to the shop gallery or a post.

```json
"threeD": {
  "form": "solid",
  "sides": { "box_left": "same", "box_bottom": "plain", "top": "plain" },
  "packMm": { "length": 182, "width": 96, "height": 51 },
  "productMm": { "length": 109, "width": 61, "height": 38 },
  "retag": { "<media id>": "scale" },
  "verified": true
}
```

- **`form`**: `cable` for a cable or wire (needs both plugs, the coil and the length), else `solid`.
- **`sides`**: only for a side with no photo. `same` = you can tell it matches the opposite side, `plain` = nothing printed or built there, `na` = it does not exist. Not sure → leave it out; staff will shoot it. The front, the plugs and the scale photos can never be excused.
- **`packMm` / `productMm`**: only when you **read** them: a photo beside a ruler, or a size printed on the pack. Never from the hand, a guess, or the courier parcel size. A cable needs only `length`. Staff confirm every size, and a confirmed one is never overwritten.
- **`retag`**: a photo beside a ruler or centimetre scale → `scale` (the product) or `box_scale` (the pack). A 3D-only photo under the wrong side → the right view, or `null` when it shows none.
- A `size` photo in the hand is good for buyers but does not count here.
- **`verified`**: `true` only when you **opened every** side photo and scale photo in `threeD.media`, each shows the side it says, is sharp, is this exact product, and the sizes agree with the scale photos. The server then marks **Media complete** (only if nothing is missing). Any doubt → leave it out and say why in your report to the owner, not in `pending` / `notes`.
- You cannot watch the turning video: check only that it is there, and tell the owner "video not watched".
- 3D does not change this part's result: a product with 3D gaps is still verified and goes to Ready.

## Writing notes

The server tags each line with its part ("Part 3 · …") and **a part that runs again replaces its own earlier lines** — so write the full set each run, never "as before".
- **One point per line, about 20 words.** Say **what, where, what to do**: "Photo 3 shows the 2-port model — remove it", not "Some photos may be wrong".
- **`staff`** = a human must act. **`notes`** = information staff gain from (where a fact came from, what you changed). Nothing else.
- **No "OK" / "no problem" / "looks good" lines**, no repeating what the server writes itself (photo list lines, Model No filled, EAN / UPC filled, weight source, Last run).
- Our own stamp on a non-main photo is never a note (see "The photo list").

## 3. Check

| Area | Pending when |
|---|---|
| **Earlier notes** | Each line in `prep.problems` (Remove this photo, copy model no. X, create brand Y, fix group…) — not carried out |
| **Text** | Title / description / specs say something not on the label or an accepted saved page; a spec contradicts a photo; our support period shown as the maker's warranty (warranty: see its own row). A maker's SKU code and a different model number / name for the same product (Foxin FOXCOM0033 = FGK-9991) is **not** a mismatch, and needs no saved search to pass |
| **Warranty** | Title, description and specs give **different** warranties (period or who gives it), or the box / label prints a warranty that differs from ours, or our support period is shown as the maker's warranty. A warranty **not printed on the box is never pending and never a note** (owner, 2026-11-27) — most boxes don't print it. A warranty in the title / description but missing from the specs → pending "add Warranty row to specs" |
| **EAN / UPC** | The saved number differs from the one clearly printed on the box photo. **Empty is never pending** — but when the box photo prints it clearly, save it: `POST …/api/agent/products/<id>/barcode` (product-prep "Barcode only"; a verify run needs no separate yes). Our own shop sticker is never the maker's number |
| **Brand** | Empty or wrong while the label shows a brand that is now in `masters.brands` |
| **Collections** | None, or plainly wrong for who buys it |
| **Group** | Plainly wrong (GST) — always pending until staff fix it |
| **Shipping** | **Never pending, never a note** (owner, 2026-11-23) — empty, a spec weight that differs from the box, or an old shipping line: none of them blocks. The shop readiness gate puts a product with no weight in Pending by itself. Mention a doubtful weight in the report to the owner only; an old shipping line in `prep.problems` → send it in `/fixed` |
| **Photos** | Main photo not a clean product photo without the box, or has a logo / watermark / text (our own too); another product's photo; someone else's watermark on any photo; blurry / dark; **any photo under 500 px on its short side** ("Photo n is 250×164 — too small, remove or reshoot" — measured, see below); duplicates; a `must` photo kind still missing (`photoList.missing`). Our own logo / address on a **non-main** photo is fine — never flag it. Send **`photoCheck`** (below) — the server checks the must photos and the main photo itself |
| **Photo edits** | A photo cut out, blanked, cropped, straightened or lightened by Part 3 / 5 (`prep.edits`, and the Part 5 notes: "Photo n: cut out onto white (original: …)") with a ragged edge, a part of the product missing (a crop that cut off a cable end or stand counts), a label or text damaged, a visible grey block, a straighten that left it more tilted, a `light` edit that burnt the whites (box / product edges lost in white), left it darker or greyer, or changed a colour → pending "Photo n edit is bad — restore the original" (Part 5 restores it, see product-prep `photos.md`). A no-meaning background still left on a photo with lots of empty space → a `note` for Part 5; so is one of our own photos still clearly dark or washed out ("Photo n is dark — Part 5 `light`"). Never flag a meaningful or designed background (in hand, in our shop, RGB on black), and never a blanked MRP that looks clean |

**Tips** (`level: "tip"`, cyan) in `prep.problems` never block Ready. Judge each one the same way as product-prep ("One shared open-problem list" → `tip`): done or not needed for this product → send it in `/fixed` (not needed: say why in `notes`); now a real problem → `/fixed` it and put your own line in `pending`; still worth doing → leave it. Never copy a tip into `pending` / `notes` unchanged.

**Pending** = would be wrong or embarrassing on the shop. Smaller things (wording could be nicer, a nice-to-have photo) go in `notes`. **Any line in either sends the product to Attention** (owner, 2026-11-17) — a Published product too; going off the shop is accepted. So write a line only for a real problem; nothing found → send both empty.

**Measure the photos** (owner, 2026-11-27) — looks lie: download each photo (`/photos/<n>`) and run `node photo-edit.mjs size p1.jpg p2.jpg …` (setup in product-prep `photos.md`). TOO SMALL (short side < 500) → **pending**, never verified, whatever it looks like. WEAK (500–799) → **no line** (a note here would send it to Attention too); mention it in the report to the owner only.

**Sealed in film** (owner, 2026-11-30) — staff cannot peel the film off every unit or box. Film alone is never a line: never "remove the film" / "reshoot without film". A photo that is not clear (glare, haze, blur) so the product cannot be made out, or the **box text cannot be read** → pending "Photo n: <what> not readable — reshoot at an angle that avoids the shine". An unfilmed photo of a view leads over a filmed one (product-prep `photos.md` "Sealed in film").

**Sealed blister / card pack (`card`, owner 2026-12-02)** — staff cannot break the seal to take the product out. Never send to Attention (`pending` / `notes`) asking to remove it from the pack or shoot out of the box. When the pack front is clean / cut out and shows the product clearly (or a clean out-of-box photo is used), accept it (`mainClean: true`), and keep the non-blocking `tip` notice (clear it with `/fixed` only if an out-of-box photo is now present; never raise it into `pending` / `notes`).

## 4. Send

```bash
curl -sS -X POST -H "x-api-key: $PRODUCT_COPY_API_KEY" -H "content-type: application/json" \
  "$PRODUCT_COPY_WRITE_URL/api/agent/prep/<id>/part4" -d '{ "pending": ["Photo 4 (another hub) still in the gallery — press Remove"], "notes": [], "photoCheck": { "box": "carton", "shape": "4-port USB hub", "tags": [ { "url": "…/1.jpg", "kind": "front" }, { "url": "…/2.jpg", "kind": "box_back" } ], "must": ["front", "ports", "box_front", "box_back"], "nice": [], "mainClean": true } }'
```

- `pending: []` **and** `notes: []` → `{ result: "verified", shopStatus }`: the server moves it to **Ready** (check `shopStatus` says `READY`; anything else → tell the owner) with "Part 4 · Verified — moved to Ready, press Publish". Staff publish; never Published directly yet (owner, 2026-11-19).
- Always send **`photoCheck`** (see "The photo list"). The server puts a missing must or an unclean main photo in pending on its own — the product is **never verified** with them (next: Part 5). A `drop` is not a problem: it goes to staff as a note.
  ```json
  "photoCheck": { "box": "carton", "shape": "palm-size gaming mouse", "tags": [ { "url": "…/1.jpg", "kind": "front" } ], "must": ["front", "left", "box_front", "box_back"], "nice": ["in_use"], "mainClean": false, "mainWhy": "held in hand, shop logo on it" }
  ```
- **You change no photo.** For each must photo still missing, look in the saved pages' photos (`prep.pages[].photos`). Found → send it in **`onPages`** (`[{ "kind": "box_back", "url": "<that page photo>" }]`): the server tells staff "found on a saved page — run Part 5". Not found → the server tells staff to take it or tick "Not applicable". There is no new search: after the one search, "Not applicable" means the photo stays missing.
- With any problem, also send **`next`** — the part to run after staff look: `"part5"` when only the **photos** are wrong (order, removals, an edit to make or restore, a must photo on a saved page), `"part3"` when the text, a spec row, the Model No or the weight is wrong (Part 5 writes no text), `"part1"` when the product itself is in doubt (wrong photos of another item, data badly wrong). It shows on the Last run line.
- **Products made before the skills existed** start here: Part 4 is the cheapest first look (no search, no change); its `next` tells the owner whether Part 5 or a full run is needed.
- Any line in `pending` or `notes` → `{ result: "attention" }`: parked in Attention with every line (PENDING first, then NOTE), plus a line the server adds saying where it came from ("Was Published (live on the shop) before this check — if the fix is small, publish it again") so staff can put a live product back. Staff fix, then run product-recheck again (not product-prep — unless a line says so).
- Every run leaves one **Last run** line (part, India time, result) on the product, replacing the old one — read it at the start: it shows when this product was last checked and what came of it.

## Report

| Product | Result | Pending / notes |
|---|---|---|
| SKU · name | verified / attention | the main ones |

> **Verified**: now in **Ready** — read the last note, press **Publish** when the time is right.
> **Attention**: fix the PENDING lines, then run **product-recheck** again.
